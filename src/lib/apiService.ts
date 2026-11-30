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

type Unsubscribe = () => void;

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
  const res = await fetch(url, {
    ...options,
    cache: 'no-store',
    credentials: 'include',
    headers: {
      ...buildHeaders(Boolean(options?.body)),
      ...(options?.headers || {}),
    },
  });
  const data = await parseJsonSafe<T & { error?: string }>(res);
  if (!res.ok) {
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
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return;
    }
    const text = await res.text();
    // Discard stale responses if a mutation or newer refresh started while in flight
    if (requestEpoch !== channel.epoch) {
      return;
    }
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
    // Transient polling errors are ignored silently to avoid interrupting active UI
  }
}

export async function refreshTopic(topic: TopicKey): Promise<void> {
  await fetchTopic(topic, true);
}

export async function refreshAllTopics(): Promise<void> {
  await Promise.all([
    refreshTopic('units'),
    refreshTopic('gallery'),
    refreshTopic('articles'),
    refreshTopic('faqs'),
    refreshTopic('mapPoints'),
    refreshTopic('settings'),
  ]);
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
    if (channel.listeners.size === 0 && channel.timer !== null) {
      clearInterval(channel.timer);
      channel.timer = null;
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

export async function getAuthStatus(): Promise<{ dbReady: boolean; needsInitialSetup: boolean }> {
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
): Promise<void> {
  beginTopicMutation('users');
  await requestJson(`/api/users/${encodeURIComponent(uid)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  await refreshTopic('users');
}

export async function createUserProfileByAdmin(profile: {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
}): Promise<void> {
  await registerUser({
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

export async function saveUnit(unit: Unit, _isNew: boolean): Promise<void> {
  beginTopicMutation('units');
  await requestJson('/api/units', {
    method: 'POST',
    body: JSON.stringify(unit),
  });
  await refreshTopic('units');
}

export async function deleteUnit(unitId: string): Promise<void> {
  beginTopicMutation('units');
  await requestJson(`/api/units/${encodeURIComponent(unitId)}`, { method: 'DELETE' });
  await refreshTopic('units');
}

export async function saveGalleryItem(item: GalleryItem, _isNew: boolean): Promise<void> {
  beginTopicMutation('gallery');
  await requestJson('/api/gallery', {
    method: 'POST',
    body: JSON.stringify(item),
  });
  await refreshTopic('gallery');
}

export async function deleteGalleryItem(itemId: string): Promise<void> {
  beginTopicMutation('gallery');
  await requestJson(`/api/gallery/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
  await refreshTopic('gallery');
}

export async function saveArticle(article: Article, _isNew: boolean): Promise<void> {
  beginTopicMutation('articles');
  await requestJson('/api/articles', {
    method: 'POST',
    body: JSON.stringify(article),
  });
  await refreshTopic('articles');
}

export async function deleteArticle(articleId: string): Promise<void> {
  beginTopicMutation('articles');
  await requestJson(`/api/articles/${encodeURIComponent(articleId)}`, { method: 'DELETE' });
  await refreshTopic('articles');
}

export async function saveFaq(faq: FaqItem, _isNew: boolean): Promise<void> {
  beginTopicMutation('faqs');
  await requestJson('/api/faqs', {
    method: 'POST',
    body: JSON.stringify(faq),
  });
  await refreshTopic('faqs');
}

export async function deleteFaq(faqId: string): Promise<void> {
  beginTopicMutation('faqs');
  await requestJson(`/api/faqs/${encodeURIComponent(faqId)}`, { method: 'DELETE' });
  await refreshTopic('faqs');
}

export async function saveMapPoint(point: MapPoint, _isNew: boolean): Promise<void> {
  beginTopicMutation('mapPoints');
  await requestJson('/api/mapPoints', {
    method: 'POST',
    body: JSON.stringify(point),
  });
  await refreshTopic('mapPoints');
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
): Promise<void> {
  beginTopicMutation('inquiries');
  await requestJson(`/api/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
  await refreshTopic('inquiries');
}

export async function deleteInquiry(inquiryId: string): Promise<void> {
  beginTopicMutation('inquiries');
  await requestJson(`/api/inquiries/${encodeURIComponent(inquiryId)}`, { method: 'DELETE' });
  await refreshTopic('inquiries');
}

export async function saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  beginTopicMutation('settings');
  const saved = await requestJson<SiteSettings>('/api/settings', {
    method: 'POST',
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

export async function applySalatigaBrandSyncToFirestore(): Promise<{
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
