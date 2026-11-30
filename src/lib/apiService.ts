import type {
  Article,
  FaqItem,
  GalleryItem,
  Inquiry,
  InquiryStatus,
  MapPoint,
  SiteSettings,
  Unit,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types';

export type Unsubscribe = () => void;

export type SyncState = 'idle' | 'synced' | 'degraded' | 'error';

export interface SyncStatus {
  state: SyncState;
  source: 'database' | 'fallback' | 'unknown';
  message: string | null;
  lastCheckedAt: number | null;
  authExpired: boolean;
}

type TopicKey =
  | 'units'
  | 'gallery'
  | 'articles'
  | 'faqs'
  | 'mapPoints'
  | 'settings'
  | 'inquiries'
  | 'users';

interface TopicChannel<T = unknown> {
  endpoint: string;
  epoch: number;
  lastPayloadText: string | null;
  lastData: T | undefined;
  listeners: Set<(data: T) => void>;
  timer: ReturnType<typeof setInterval> | null;
}

interface TopicHealth {
  ok: boolean;
  source: 'database' | 'fallback' | 'unknown';
  error: string | null;
}

const POLL_INTERVAL_MS = 4000;

const topicRegistry: Record<TopicKey, TopicChannel<any>> = {
  units: {
    endpoint: '/api/units',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  gallery: {
    endpoint: '/api/gallery',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  articles: {
    endpoint: '/api/articles',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  faqs: {
    endpoint: '/api/faqs',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  mapPoints: {
    endpoint: '/api/mapPoints',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  settings: {
    endpoint: '/api/settings',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  inquiries: {
    endpoint: '/api/inquiries',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
  users: {
    endpoint: '/api/users',
    epoch: 0,
    lastPayloadText: null,
    lastData: undefined,
    listeners: new Set(),
    timer: null,
  },
};

const topicHealth: Partial<Record<TopicKey, TopicHealth>> = {};
const syncListeners = new Set<(status: SyncStatus) => void>();

let currentSyncStatus: SyncStatus = {
  state: 'idle',
  source: 'unknown',
  message: null,
  lastCheckedAt: null,
  authExpired: false,
};

function emitSyncStatus(next: SyncStatus): void {
  const unchanged =
    currentSyncStatus.state === next.state &&
    currentSyncStatus.source === next.source &&
    currentSyncStatus.message === next.message &&
    currentSyncStatus.authExpired === next.authExpired;
  currentSyncStatus = next;
  if (!unchanged) {
    syncListeners.forEach((listener) => {
      listener(currentSyncStatus);
    });
  }
}

function recomputeSyncStatus(authExpired = currentSyncStatus.authExpired): void {
  const entries = (Object.keys(topicHealth) as TopicKey[])
    .filter((key) => topicRegistry[key].listeners.size > 0 && topicHealth[key])
    .map((key) => topicHealth[key]!);

  if (entries.length === 0) {
    emitSyncStatus({
      state: 'idle',
      source: 'unknown',
      message: null,
      lastCheckedAt: Date.now(),
      authExpired,
    });
    return;
  }

  const errored = entries.find((e) => !e.ok && e.error);
  if (errored) {
    emitSyncStatus({
      state: 'error',
      source: 'fallback',
      message: errored.error,
      lastCheckedAt: Date.now(),
      authExpired,
    });
    return;
  }

  const fallback = entries.find((e) => e.source === 'fallback');
  if (fallback) {
    emitSyncStatus({
      state: 'degraded',
      source: 'fallback',
      message:
        fallback.error ||
        'Koneksi ke database NeonDB terputus. Menampilkan data cadangan (perubahan tidak dapat disimpan hingga koneksi pulih).',
      lastCheckedAt: Date.now(),
      authExpired,
    });
    return;
  }

  const hasDatabase = entries.some((e) => e.source === 'database');
  emitSyncStatus({
    state: hasDatabase ? 'synced' : 'idle',
    source: hasDatabase ? 'database' : 'unknown',
    message: null,
    lastCheckedAt: Date.now(),
    authExpired,
  });
}

export function subscribeSyncStatus(listener: (status: SyncStatus) => void): Unsubscribe {
  syncListeners.add(listener);
  listener(currentSyncStatus);
  return () => {
    syncListeners.delete(listener);
  };
}

export function clearAuthExpiredFlag(): void {
  if (currentSyncStatus.authExpired) {
    recomputeSyncStatus(false);
  }
}

// In-memory Bearer session token (never stored in localStorage/sessionStorage;
// HttpOnly cookie carries persistent sessions across page refreshes)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

function buildHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Respons server tidak valid (${res.status}).`);
  }
  return (await res.json()) as T;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      cache: 'no-store',
      credentials: 'include',
      headers: {
        ...buildHeaders(Boolean(options?.body)),
        ...(options?.headers || {}),
      },
    });
  } catch {
    emitSyncStatus({
      ...currentSyncStatus,
      state: 'error',
      message: 'Gagal terhubung ke server API. Periksa jaringan atau status server.',
      lastCheckedAt: Date.now(),
    });
    throw new Error('Gagal terhubung ke server API. Periksa koneksi Anda dan coba lagi.');
  }

  const data = await parseJsonSafe<T & { error?: string }>(res);
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/auth/setup')) {
      setAuthToken(null);
      recomputeSyncStatus(true);
    } else if (res.status === 503) {
      emitSyncStatus({
        ...currentSyncStatus,
        state: 'error',
        source: 'fallback',
        message: data.error || 'Database NeonDB belum terhubung.',
        lastCheckedAt: Date.now(),
      });
    }
    throw new Error(data.error || `Permintaan gagal (${res.status}).`);
  }
  return data;
}

function beginTopicMutation(topic: TopicKey): void {
  topicRegistry[topic].epoch += 1;
}

function clearTopicCache(topic: TopicKey): void {
  const channel = topicRegistry[topic];
  channel.epoch += 1;
  channel.lastPayloadText = null;
  channel.lastData = undefined;
  delete topicHealth[topic];
}

async function fetchTopic(topic: TopicKey, isPostMutation = false): Promise<void> {
  const channel = topicRegistry[topic];
  if (isPostMutation) {
    channel.epoch += 1;
  }
  const requestEpoch = channel.epoch;

  try {
    const res = await fetch(channel.endpoint, {
      method: 'GET',
      headers: buildHeaders(false),
      cache: 'no-store',
      credentials: 'include',
    });

    if (requestEpoch !== channel.epoch) {
      return;
    }

    const contentType = res.headers.get('content-type') || '';

    if (res.status === 401 && (topic === 'inquiries' || topic === 'users')) {
      setAuthToken(null);
      clearTopicCache('inquiries');
      clearTopicCache('users');
      recomputeSyncStatus(true);
      return;
    }

    if (!res.ok) {
      let errorMsg = `Gagal menyinkronkan data (${res.status}).`;
      if (contentType.includes('application/json')) {
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) errorMsg = errJson.error;
        } catch {
          // keep default message
        }
      }
      topicHealth[topic] = {
        ok: false,
        source: 'fallback',
        error: errorMsg,
      };
      recomputeSyncStatus();
      return;
    }

    if (!contentType.includes('application/json')) {
      topicHealth[topic] = {
        ok: false,
        source: 'unknown',
        error: 'Respons server tidak berbentuk JSON.',
      };
      recomputeSyncStatus();
      return;
    }

    const headerSource = res.headers.get('x-data-source');
    const source: 'database' | 'fallback' | 'unknown' =
      headerSource === 'database'
        ? 'database'
        : headerSource === 'fallback'
          ? 'fallback'
          : 'database';
    const rawReason = res.headers.get('x-db-reason');
    let decodedReason: string | null = null;
    if (rawReason) {
      try {
        decodedReason = decodeURIComponent(rawReason);
      } catch {
        decodedReason = rawReason;
      }
    }

    const text = await res.text();
    if (requestEpoch !== channel.epoch) {
      return;
    }

    topicHealth[topic] = {
      ok: true,
      source,
      error:
        source === 'fallback'
          ? decodedReason ||
            'Koneksi ke database NeonDB terputus. Menampilkan data cadangan (perubahan tidak tersimpan).'
          : null,
    };
    recomputeSyncStatus();

    if (!isPostMutation && channel.lastPayloadText === text) {
      return;
    }

    const parsed = JSON.parse(text);
    if (requestEpoch !== channel.epoch) {
      return;
    }

    const changed = channel.lastPayloadText !== text;
    channel.lastPayloadText = text;
    channel.lastData = parsed;
    if (changed) {
      channel.listeners.forEach((listener) => {
        listener(parsed);
      });
    }
  } catch {
    if (requestEpoch !== channel.epoch) {
      return;
    }
    topicHealth[topic] = {
      ok: false,
      source: 'unknown',
      error: 'Gagal terhubung ke server API. Memeriksa ulang koneksi sinkronisasi...',
    };
    recomputeSyncStatus();
  }
}

export async function refreshTopic(topic: TopicKey): Promise<void> {
  await fetchTopic(topic, true);
}

export async function refreshAllTopics(): Promise<void> {
  const activeTopics = (Object.keys(topicRegistry) as TopicKey[]).filter(
    (key) => topicRegistry[key].listeners.size > 0,
  );
  const targets: TopicKey[] =
    activeTopics.length > 0
      ? activeTopics
      : ['units', 'gallery', 'articles', 'faqs', 'mapPoints', 'settings'];
  await Promise.all(targets.map((t) => refreshTopic(t)));
}

export async function retrySyncConnection(): Promise<SyncStatus> {
  try {
    const res = await fetch('/api/health?retry=1', {
      method: 'GET',
      headers: buildHeaders(false),
      cache: 'no-store',
      credentials: 'include',
    });
    const contentType = res.headers.get('content-type') || '';
    const health = contentType.includes('application/json')
      ? ((await res.json()) as { dbReady?: boolean; reason?: string })
      : null;

    await refreshAllTopics();

    if (!res.ok || health?.dbReady === false) {
      emitSyncStatus({
        state: 'error',
        source: 'fallback',
        message: health?.reason || 'Database NeonDB masih belum terjangkau.',
        lastCheckedAt: Date.now(),
        authExpired: currentSyncStatus.authExpired,
      });
    }
  } catch {
    emitSyncStatus({
      state: 'error',
      source: 'unknown',
      message: 'Gagal menghubungi server saat mencoba ulang koneksi.',
      lastCheckedAt: Date.now(),
      authExpired: currentSyncStatus.authExpired,
    });
  }
  return currentSyncStatus;
}

function subscribeTopic<T>(
  topic: TopicKey,
  onData: (data: T) => void,
  options?: { forceFetchOnSubscribe?: boolean },
): Unsubscribe {
  const channel = topicRegistry[topic];
  channel.listeners.add(onData);

  if (channel.lastData !== undefined) {
    onData(channel.lastData as T);
  }

  void fetchTopic(topic, Boolean(options?.forceFetchOnSubscribe));

  if (channel.timer === null) {
    channel.timer = setInterval(() => {
      void fetchTopic(topic, false);
    }, POLL_INTERVAL_MS);
  }

  return () => {
    channel.listeners.delete(onData);
    if (channel.listeners.size === 0) {
      if (channel.timer !== null) {
        clearInterval(channel.timer);
        channel.timer = null;
      }
      delete topicHealth[topic];
      recomputeSyncStatus();
    }
  };
}

export function subscribeUnits(onData: (units: Unit[]) => void): Unsubscribe {
  return subscribeTopic<Unit[]>('units', onData);
}

export function subscribeGallery(onData: (items: GalleryItem[]) => void): Unsubscribe {
  return subscribeTopic<GalleryItem[]>('gallery', onData);
}

export function subscribeArticles(
  includeDrafts: boolean,
  onData: (articles: Article[]) => void,
): Unsubscribe {
  return subscribeTopic<Article[]>('articles', onData, {
    forceFetchOnSubscribe: includeDrafts,
  });
}

export function subscribeFaqs(
  includeDrafts: boolean,
  onData: (faqs: FaqItem[]) => void,
): Unsubscribe {
  return subscribeTopic<FaqItem[]>('faqs', onData, {
    forceFetchOnSubscribe: includeDrafts,
  });
}

export function subscribeMapPoints(onData: (points: MapPoint[]) => void): Unsubscribe {
  return subscribeTopic<MapPoint[]>('mapPoints', onData);
}

export function subscribeSiteSettings(onData: (settings: SiteSettings | null) => void): Unsubscribe {
  return subscribeTopic<SiteSettings | null>('settings', onData);
}

export function subscribeInquiries(onData: (inquiries: Inquiry[]) => void): Unsubscribe {
  return subscribeTopic<Inquiry[]>('inquiries', onData, { forceFetchOnSubscribe: true });
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  return subscribeTopic<UserProfile[]>('users', (users) => {
    const found = users.find((u) => u.uid === uid) || null;
    if (found) onData(found);
  });
}

export function subscribeAllUserProfiles(onData: (users: UserProfile[]) => void): Unsubscribe {
  return subscribeTopic<UserProfile[]>('users', onData, { forceFetchOnSubscribe: true });
}

export async function getAuthStatus(): Promise<{
  dbReady: boolean;
  needsInitialSetup: boolean;
  reason?: string;
}> {
  return requestJson('/api/auth/status');
}

export async function restoreSession(): Promise<UserProfile | null> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      headers: buildHeaders(false),
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) {
      return null;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return null;
    }
    clearAuthExpiredFlag();
    return (await res.json()) as UserProfile;
  } catch {
    return null;
  }
}

export async function setupInitialAdmin(payload: {
  email: string;
  password: string;
  displayName: string;
}): Promise<{ user: UserProfile; token: string }> {
  const result = await requestJson<{ user: UserProfile; token: string }>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(result.token);
  clearAuthExpiredFlag();
  clearTopicCache('articles');
  clearTopicCache('faqs');
  void Promise.all([refreshTopic('articles'), refreshTopic('faqs')]);
  return result;
}

export async function loginUser(
  email: string,
  password: string,
): Promise<{ user: UserProfile; token: string }> {
  const result = await requestJson<{ user: UserProfile; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAuthToken(result.token);
  clearAuthExpiredFlag();
  clearTopicCache('articles');
  clearTopicCache('faqs');
  void Promise.all([refreshTopic('articles'), refreshTopic('faqs')]);
  return result;
}

export async function logoutUser(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: buildHeaders(false),
      cache: 'no-store',
      credentials: 'include',
    });
  } catch {
    // Ignore transient network errors when clearing client session
  } finally {
    setAuthToken(null);
    clearAuthExpiredFlag();
    clearTopicCache('inquiries');
    clearTopicCache('users');
    clearTopicCache('articles');
    clearTopicCache('faqs');
    void Promise.all([refreshTopic('articles'), refreshTopic('faqs')]);
  }
}

export async function registerUser(payload: {
  email: string;
  password: string;
  displayName: string;
  role?: UserRole;
  status?: UserStatus;
  department?: string;
}): Promise<UserProfile> {
  beginTopicMutation('users');
  const created = await requestJson<UserProfile>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  await refreshTopic('users');
  return created;
}

export async function updateUserProfileByAdmin(
  uid: string,
  updates: {
    displayName: string;
    role: UserRole;
    status: UserStatus;
    department?: string;
  },
): Promise<UserProfile> {
  beginTopicMutation('users');
  const updated = await requestJson<UserProfile>(`/api/users/${encodeURIComponent(uid)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  await refreshTopic('users');
  return updated;
}

export async function createUserProfileByAdmin(profile: {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
}): Promise<UserProfile> {
  return registerUser({
    email: profile.email,
    password: profile.password,
    displayName: profile.displayName,
    role: profile.role,
    status: profile.status,
    department: profile.department,
  });
}

export async function deleteUserProfileByAdmin(uid: string): Promise<void> {
  beginTopicMutation('users');
  await requestJson(`/api/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
  await refreshTopic('users');
}

export async function saveUnit(unit: Unit, isNew: boolean): Promise<Unit> {
  beginTopicMutation('units');
  const saved = await requestJson<Unit>(
    isNew ? '/api/units' : `/api/units/${encodeURIComponent(unit.id)}`,
    {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(unit),
    },
  );
  await refreshTopic('units');
  return saved;
}

export async function deleteUnit(unitId: string): Promise<void> {
  beginTopicMutation('units');
  await requestJson(`/api/units/${encodeURIComponent(unitId)}`, { method: 'DELETE' });
  await refreshTopic('units');
}

export async function saveGalleryItem(item: GalleryItem, isNew: boolean): Promise<GalleryItem> {
  beginTopicMutation('gallery');
  const saved = await requestJson<GalleryItem>(
    isNew ? '/api/gallery' : `/api/gallery/${encodeURIComponent(item.id)}`,
    {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(item),
    },
  );
  await refreshTopic('gallery');
  return saved;
}

export async function deleteGalleryItem(itemId: string): Promise<void> {
  beginTopicMutation('gallery');
  await requestJson(`/api/gallery/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
  await refreshTopic('gallery');
}

export async function saveArticle(article: Article, isNew: boolean): Promise<Article> {
  beginTopicMutation('articles');
  const saved = await requestJson<Article>(
    isNew ? '/api/articles' : `/api/articles/${encodeURIComponent(article.id)}`,
    {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(article),
    },
  );
  await refreshTopic('articles');
  return saved;
}

export async function deleteArticle(articleId: string): Promise<void> {
  beginTopicMutation('articles');
  await requestJson(`/api/articles/${encodeURIComponent(articleId)}`, { method: 'DELETE' });
  await refreshTopic('articles');
}

export async function saveFaq(faq: FaqItem, isNew: boolean): Promise<FaqItem> {
  beginTopicMutation('faqs');
  const saved = await requestJson<FaqItem>(
    isNew ? '/api/faqs' : `/api/faqs/${encodeURIComponent(faq.id)}`,
    {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(faq),
    },
  );
  await refreshTopic('faqs');
  return saved;
}

export async function deleteFaq(faqId: string): Promise<void> {
  beginTopicMutation('faqs');
  await requestJson(`/api/faqs/${encodeURIComponent(faqId)}`, { method: 'DELETE' });
  await refreshTopic('faqs');
}

export async function saveMapPoint(point: MapPoint, isNew: boolean): Promise<MapPoint> {
  beginTopicMutation('mapPoints');
  const saved = await requestJson<MapPoint>(
    isNew ? '/api/mapPoints' : `/api/mapPoints/${encodeURIComponent(point.id)}`,
    {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(point),
    },
  );
  await refreshTopic('mapPoints');
  return saved;
}

export async function deleteMapPoint(pointId: string): Promise<void> {
  beginTopicMutation('mapPoints');
  await requestJson(`/api/mapPoints/${encodeURIComponent(pointId)}`, { method: 'DELETE' });
  await refreshTopic('mapPoints');
}

export async function submitInquiry(payload: {
  fullName: string;
  phone: string;
  email: string;
  interestedUnit: string;
  preferredDate?: string;
  message: string;
}): Promise<string> {
  beginTopicMutation('inquiries');
  const result = await requestJson<{ id: string }>('/api/inquiries', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (topicRegistry.inquiries.listeners.size > 0) {
    await refreshTopic('inquiries');
  }
  return result.id;
}

export async function updateInquiryStatus(
  inquiryId: string,
  status: InquiryStatus,
): Promise<Inquiry> {
  beginTopicMutation('inquiries');
  const updated = await requestJson<Inquiry>(`/api/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
  await refreshTopic('inquiries');
  return updated;
}

export async function deleteInquiry(inquiryId: string): Promise<void> {
  beginTopicMutation('inquiries');
  await requestJson(`/api/inquiries/${encodeURIComponent(inquiryId)}`, { method: 'DELETE' });
  await refreshTopic('inquiries');
}

export async function saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  beginTopicMutation('settings');
  const saved = await requestJson<SiteSettings>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  await refreshTopic('settings');
  return saved;
}

export async function seedInitialDatabase(): Promise<{ seededCount: number }> {
  (['units', 'gallery', 'articles', 'faqs', 'mapPoints', 'settings'] as TopicKey[]).forEach(
    beginTopicMutation,
  );
  const result = await requestJson<{ seededCount: number }>('/api/seed', { method: 'POST' });
  await refreshAllTopics();
  return result;
}

export async function applySalatigaBrandSync(): Promise<{
  updatedCount: number;
  settings?: SiteSettings;
}> {
  beginTopicMutation('settings');
  beginTopicMutation('mapPoints');
  const result = await requestJson<{ updatedCount: number; settings?: SiteSettings }>(
    '/api/brand-sync',
    { method: 'POST' },
  );
  await Promise.all([refreshTopic('settings'), refreshTopic('mapPoints')]);
  return result;
}
