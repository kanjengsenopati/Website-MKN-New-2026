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

// In-memory Bearer session token (never stored in localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

function buildHeaders(includeJson = false): HeadersInit {
  const headers: Record<string, string> = {};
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

// Helper to poll REST endpoints for live updates without JSON parse crashes
function createPoller<T>(
  endpoint: string,
  onData: (data: T) => void,
  intervalMs = 4000,
): Unsubscribe {
  let active = true;
  const fetchData = async () => {
    if (!active) return;
    try {
      const res = await fetch(endpoint, { headers: buildHeaders(false) });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const json = (await res.json()) as T;
        if (active) onData(json);
      }
    } catch {
      // Transient polling errors are ignored silently to preserve showcase defaults
    }
  };

  void fetchData();
  const timer = setInterval(() => void fetchData(), intervalMs);

  return () => {
    active = false;
    clearInterval(timer);
  };
}

export function subscribeUnits(onData: (units: Unit[]) => void): Unsubscribe {
  return createPoller('/api/units', onData);
}

export function subscribeGallery(onData: (items: GalleryItem[]) => void): Unsubscribe {
  return createPoller('/api/gallery', onData);
}

export function subscribeArticles(
  _includeDrafts: boolean,
  onData: (articles: Article[]) => void,
): Unsubscribe {
  return createPoller('/api/articles', onData);
}

export function subscribeFaqs(
  _includeDrafts: boolean,
  onData: (faqs: FaqItem[]) => void,
): Unsubscribe {
  return createPoller('/api/faqs', onData);
}

export function subscribeMapPoints(onData: (points: MapPoint[]) => void): Unsubscribe {
  return createPoller('/api/mapPoints', onData);
}

export function subscribeSiteSettings(onData: (settings: SiteSettings | null) => void): Unsubscribe {
  return createPoller('/api/settings', onData);
}

export function subscribeInquiries(onData: (inquiries: Inquiry[]) => void): Unsubscribe {
  return createPoller('/api/inquiries', onData);
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  return createPoller<UserProfile[]>('/api/users', (users) => {
    const found = users.find((u) => u.uid === uid) || null;
    if (found) onData(found);
  });
}

export function subscribeAllUserProfiles(onData: (users: UserProfile[]) => void): Unsubscribe {
  return createPoller('/api/users', onData);
}

export async function getAuthStatus(): Promise<{ dbReady: boolean; needsInitialSetup: boolean }> {
  return requestJson('/api/auth/status');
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
  return result;
}

export async function registerUser(payload: {
  email: string;
  password: string;
  displayName: string;
  role?: UserRole;
  status?: UserStatus;
  department?: string;
}): Promise<UserProfile> {
  return requestJson<UserProfile>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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
  await requestJson(`/api/users/${encodeURIComponent(uid)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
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
  await requestJson(`/api/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
}

export async function saveUnit(unit: Unit, _isNew: boolean): Promise<void> {
  await requestJson('/api/units', {
    method: 'POST',
    body: JSON.stringify(unit),
  });
}

export async function deleteUnit(unitId: string): Promise<void> {
  await requestJson(`/api/units/${encodeURIComponent(unitId)}`, { method: 'DELETE' });
}

export async function saveGalleryItem(item: GalleryItem, _isNew: boolean): Promise<void> {
  await requestJson('/api/gallery', {
    method: 'POST',
    body: JSON.stringify(item),
  });
}

export async function deleteGalleryItem(itemId: string): Promise<void> {
  await requestJson(`/api/gallery/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
}

export async function saveArticle(article: Article, _isNew: boolean): Promise<void> {
  await requestJson('/api/articles', {
    method: 'POST',
    body: JSON.stringify(article),
  });
}

export async function deleteArticle(articleId: string): Promise<void> {
  await requestJson(`/api/articles/${encodeURIComponent(articleId)}`, { method: 'DELETE' });
}

export async function saveFaq(faq: FaqItem, _isNew: boolean): Promise<void> {
  await requestJson('/api/faqs', {
    method: 'POST',
    body: JSON.stringify(faq),
  });
}

export async function deleteFaq(faqId: string): Promise<void> {
  await requestJson(`/api/faqs/${encodeURIComponent(faqId)}`, { method: 'DELETE' });
}

export async function saveMapPoint(point: MapPoint, _isNew: boolean): Promise<void> {
  await requestJson('/api/mapPoints', {
    method: 'POST',
    body: JSON.stringify(point),
  });
}

export async function deleteMapPoint(pointId: string): Promise<void> {
  await requestJson(`/api/mapPoints/${encodeURIComponent(pointId)}`, { method: 'DELETE' });
}

export async function submitInquiry(payload: {
  fullName: string;
  phone: string;
  email: string;
  interestedUnit: string;
  preferredDate?: string;
  message: string;
}): Promise<string> {
  const result = await requestJson<{ id: string }>('/api/inquiries', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return result.id;
}

export async function updateInquiryStatus(
  inquiryId: string,
  status: InquiryStatus,
): Promise<void> {
  await requestJson(`/api/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
}

export async function deleteInquiry(inquiryId: string): Promise<void> {
  await requestJson(`/api/inquiries/${encodeURIComponent(inquiryId)}`, { method: 'DELETE' });
}

export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  await requestJson('/api/settings', {
    method: 'POST',
    body: JSON.stringify(settings),
  });
}

export async function seedInitialDatabase(): Promise<{ seededCount: number }> {
  return requestJson<{ seededCount: number }>('/api/seed', { method: 'POST' });
}

export async function applySalatigaBrandSyncToFirestore(): Promise<{ updatedCount: number }> {
  return { updatedCount: 1 };
}
