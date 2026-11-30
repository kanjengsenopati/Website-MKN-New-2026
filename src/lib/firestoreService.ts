import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_ARTICLES,
  DEFAULT_FAQS,
  DEFAULT_GALLERY_ITEMS,
  DEFAULT_MAP_POINTS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_UNITS,
} from '../data/seedData';
import {
  isBootstrapAdminEmail,
  MAX_MARKETING_CONTACTS,
  type AdminUser,
  type Article,
  type FaqItem,
  type GalleryItem,
  type Inquiry,
  type InquiryStatus,
  type MapPoint,
  type MarketingContact,
  type SiteSettings,
  type Unit,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { normalizeWhatsAppNumber } from './formatters';
import {
  estimatePayloadBytes,
  formatBytesLabel,
  MAX_FIRESTORE_DOC_BYTES,
  MAX_IMAGE_STRING_LENGTH,
} from './imageUpload';

export function subscribeUnits(onData: (units: Unit[]) => void): Unsubscribe {
  const path = 'units';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ ...(d.data() as Unit), id: d.id }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeGallery(onData: (items: GalleryItem[]) => void): Unsubscribe {
  const path = 'gallery';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ ...(d.data() as GalleryItem), id: d.id }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeArticles(
  includeDrafts: boolean,
  onData: (articles: Article[]) => void,
): Unsubscribe {
  const path = 'articles';
  const ref = includeDrafts
    ? collection(db, path)
    : query(collection(db, path), where('published', '==', true));

  return onSnapshot(
    ref,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ ...(d.data() as Article), id: d.id }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeFaqs(
  includeDrafts: boolean,
  onData: (faqs: FaqItem[]) => void,
): Unsubscribe {
  const path = 'faqs';
  const ref = includeDrafts
    ? collection(db, path)
    : query(collection(db, path), where('published', '==', true));

  return onSnapshot(
    ref,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ ...(d.data() as FaqItem), id: d.id }))
        .sort((a, b) => (a.order ?? 1) - (b.order ?? 1));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMapPoints(onData: (points: MapPoint[]) => void): Unsubscribe {
  const path = 'mapPoints';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ ...(d.data() as MapPoint), id: d.id }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeSiteSettings(onData: (settings: SiteSettings | null) => void): Unsubscribe {
  const path = 'settings/siteConfig';
  return onSnapshot(
    doc(db, 'settings', 'siteConfig'),
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as SiteSettings);
      } else {
        onData(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeInquiries(onData: (inquiries: Inquiry[]) => void): Unsubscribe {
  const path = 'inquiries';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ ...(d.data() as Inquiry), id: d.id }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function syncOrCreateUserProfile(
  firebaseUser: User,
  preferredDisplayName?: string,
  preferredDepartment?: string,
): Promise<UserProfile> {
  const path = `users/${firebaseUser.uid}`;
  const docRef = doc(db, 'users', firebaseUser.uid);
  try {
    const email = (firebaseUser.email || 'user@kemalanawasena.id').trim().slice(0, 120);
    const isBootstrap = isBootstrapAdminEmail(email) && firebaseUser.emailVerified;

    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const existingProfile = { ...(snap.data() as UserProfile), uid: snap.id };
      if (isBootstrap && (existingProfile.role !== 'admin' || existingProfile.status !== 'aktif')) {
        await updateDoc(docRef, {
          role: 'admin',
          status: 'aktif',
          updatedAt: serverTimestamp(),
        });
        return { ...existingProfile, role: 'admin', status: 'aktif' };
      }
      return existingProfile;
    }

    if (isBootstrapAdminEmail(email) && !firebaseUser.emailVerified) {
      return {
        uid: firebaseUser.uid,
        email,
        displayName: (preferredDisplayName || firebaseUser.displayName || 'Administrator')
          .trim()
          .slice(0, 100),
        role: 'pengguna',
        status: 'aktif',
        department: 'Manajemen Utama',
      };
    }

    const fallbackName = email.split('@')[0] || 'Pengguna';
    const rawName = (preferredDisplayName || firebaseUser.displayName || fallbackName).trim();
    const displayName = rawName.length >= 2 ? rawName.slice(0, 100) : `${rawName} User`;

    const newProfile: UserProfile = {
      uid: firebaseUser.uid,
      email,
      displayName,
      role: isBootstrap ? 'admin' : 'pengguna',
      status: 'aktif',
      department: preferredDepartment?.trim() || (isBootstrap ? 'Manajemen Utama' : 'Umum'),
    };

    await setDoc(docRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (snapshot.exists()) {
        onData({ ...(snapshot.data() as UserProfile), uid: snapshot.id });
      } else {
        onData(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeAllUserProfiles(onData: (users: UserProfile[]) => void): Unsubscribe {
  const path = 'users';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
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
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    displayName: updates.displayName.trim().slice(0, 100),
    role: updates.role,
    status: updates.status,
    department: (updates.department || '').trim().slice(0, 80),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createUserProfileByAdmin(profile: {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
}): Promise<void> {
  const uid = profile.uid.trim();
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      email: profile.email.trim().slice(0, 120),
      displayName: profile.displayName.trim().slice(0, 100),
      role: profile.role,
      status: profile.status,
      department: (profile.department || 'Umum').trim().slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserProfileByAdmin(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function checkIsLegacyAdminDoc(uid: string): Promise<boolean> {
  if (!uid) return false;
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeAdmins(onData: (admins: AdminUser[]) => void): Unsubscribe {
  const path = 'admins';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      onData(snapshot.docs.map((d) => ({ ...(d.data() as AdminUser), uid: d.id })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function saveUnit(unit: Unit, isNew: boolean): Promise<void> {
  const path = `units/${unit.id}`;
  const docRef = doc(db, 'units', unit.id);
  const mutablePayload = {
    name: unit.name.trim().slice(0, 120),
    cluster: unit.cluster.trim().slice(0, 80),
    typeLabel: unit.typeLabel.trim().slice(0, 60),
    priceIdr: Number(unit.priceIdr),
    landAreaSqm: Number(unit.landAreaSqm),
    buildingAreaSqm: Number(unit.buildingAreaSqm),
    bedrooms: Number(unit.bedrooms),
    bathrooms: Number(unit.bathrooms),
    carports: Number(unit.carports),
    status: unit.status,
    heroImage: unit.heroImage.trim().slice(0, MAX_IMAGE_STRING_LENGTH),
    galleryImages: unit.galleryImages
      .map((imgUrl) => (imgUrl || '').trim().slice(0, MAX_IMAGE_STRING_LENGTH))
      .filter(Boolean)
      .slice(0, 16),
    description: (unit.description || '').trim().slice(0, 2500),
    highlights: unit.highlights.slice(0, 12),
    virtualTourRooms: unit.virtualTourRooms.slice(0, 10).map((room) => ({
      ...room,
      panoramaUrl: (room.panoramaUrl || '').trim().slice(0, MAX_IMAGE_STRING_LENGTH),
    })),
    featured: Boolean(unit.featured),
    updatedAt: serverTimestamp(),
  };

  const payloadBytes = estimatePayloadBytes({ id: unit.id, ...mutablePayload, updatedAt: '' });
  if (payloadBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(
      `Total ukuran gambar dan data unit (${formatBytesLabel(payloadBytes)}) melebihi batas aman Firestore (${formatBytesLabel(MAX_FIRESTORE_DOC_BYTES)}). Kurangi jumlah foto unggahan atau gunakan URL gambar.`,
    );
  }

  try {
    if (isNew) {
      await setDoc(docRef, {
        id: unit.id,
        ...mutablePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, mutablePayload);
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteUnit(unitId: string): Promise<void> {
  const path = `units/${unitId}`;
  try {
    await deleteDoc(doc(db, 'units', unitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveGalleryItem(item: GalleryItem, isNew: boolean): Promise<void> {
  const path = `gallery/${item.id}`;
  const docRef = doc(db, 'gallery', item.id);
  const mutablePayload: Record<string, unknown> = {
    title: item.title.trim().slice(0, 120),
    category: item.category,
    imageUrl: item.imageUrl.trim().slice(0, MAX_IMAGE_STRING_LENGTH),
    caption: item.caption.trim().slice(0, 300),
    order: Number(item.order) || 1,
  };
  if (item.unitRefId && item.unitRefId.trim()) {
    mutablePayload.unitRefId = item.unitRefId.trim().slice(0, 128);
  }

  const payloadBytes = estimatePayloadBytes({ id: item.id, ...mutablePayload });
  if (payloadBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(
      `Ukuran gambar galeri (${formatBytesLabel(payloadBytes)}) melebihi batas aman penyimpanan Firestore.`,
    );
  }

  try {
    if (isNew) {
      await setDoc(docRef, {
        id: item.id,
        ...mutablePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, mutablePayload);
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteGalleryItem(itemId: string): Promise<void> {
  const path = `gallery/${itemId}`;
  try {
    await deleteDoc(doc(db, 'gallery', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveArticle(article: Article, isNew: boolean): Promise<void> {
  const path = `articles/${article.id}`;
  const docRef = doc(db, 'articles', article.id);
  const mutablePayload = {
    title: article.title.trim().slice(0, 160),
    category: article.category,
    excerpt: article.excerpt.trim().slice(0, 360),
    content: article.content.trim().slice(0, 12000),
    coverImage: article.coverImage.trim().slice(0, MAX_IMAGE_STRING_LENGTH),
    authorName: article.authorName.trim().slice(0, 80),
    readTimeMinutes: Math.max(1, Math.min(60, Number(article.readTimeMinutes) || 3)),
    published: Boolean(article.published),
    updatedAt: serverTimestamp(),
  };

  const payloadBytes = estimatePayloadBytes({ id: article.id, ...mutablePayload, updatedAt: '' });
  if (payloadBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(
      `Ukuran konten dan gambar sampul artikel (${formatBytesLabel(payloadBytes)}) melebihi batas aman Firestore.`,
    );
  }

  try {
    if (isNew) {
      await setDoc(docRef, {
        id: article.id,
        ...mutablePayload,
        publishedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, mutablePayload);
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteArticle(articleId: string): Promise<void> {
  const path = `articles/${articleId}`;
  try {
    await deleteDoc(doc(db, 'articles', articleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveFaq(faq: FaqItem, isNew: boolean): Promise<void> {
  const path = `faqs/${faq.id}`;
  const docRef = doc(db, 'faqs', faq.id);
  const mutablePayload = {
    question: faq.question.trim().slice(0, 200),
    answer: faq.answer.trim().slice(0, 2000),
    category: faq.category,
    ctaType: faq.ctaType,
    ctaLabel: (faq.ctaLabel || '').trim().slice(0, 80),
    order: Math.max(1, Math.round(Number(faq.order) || 1)),
    published: Boolean(faq.published),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(docRef, {
        id: faq.id,
        ...mutablePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, mutablePayload);
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteFaq(faqId: string): Promise<void> {
  const path = `faqs/${faqId}`;
  try {
    await deleteDoc(doc(db, 'faqs', faqId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMapPoint(point: MapPoint, isNew: boolean): Promise<void> {
  const path = `mapPoints/${point.id}`;
  const docRef = doc(db, 'mapPoints', point.id);
  const mutablePayload = {
    name: point.name.trim().slice(0, 100),
    category: point.category,
    mapLayer: point.mapLayer,
    xPercent: Math.max(0, Math.min(100, Number(point.xPercent))),
    yPercent: Math.max(0, Math.min(100, Number(point.yPercent))),
    distanceLabel: point.distanceLabel.trim().slice(0, 40),
    travelMinutes: Math.max(0, Number(point.travelMinutes) || 0),
    description: point.description.trim().slice(0, 300),
  };

  try {
    if (isNew) {
      await setDoc(docRef, {
        id: point.id,
        ...mutablePayload,
      });
    } else {
      await updateDoc(docRef, mutablePayload);
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteMapPoint(pointId: string): Promise<void> {
  const path = `mapPoints/${pointId}`;
  try {
    await deleteDoc(doc(db, 'mapPoints', pointId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function submitInquiry(payload: {
  fullName: string;
  phone: string;
  email: string;
  interestedUnit: string;
  preferredDate?: string;
  message: string;
}): Promise<string> {
  const id = `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `inquiries/${id}`;
  const docPayload: Record<string, unknown> = {
    id,
    fullName: payload.fullName.trim().slice(0, 100),
    phone: payload.phone.trim().slice(0, 24),
    email: payload.email.trim().slice(0, 120),
    interestedUnit: payload.interestedUnit.trim().slice(0, 120),
    message: payload.message.trim().slice(0, 1200),
    status: 'Baru',
    createdAt: serverTimestamp(),
  };
  if (payload.preferredDate && payload.preferredDate.trim()) {
    docPayload.preferredDate = payload.preferredDate.trim().slice(0, 40);
  }

  try {
    await setDoc(doc(db, 'inquiries', id), docPayload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateInquiryStatus(
  inquiryId: string,
  status: InquiryStatus,
): Promise<void> {
  const path = `inquiries/${inquiryId}`;
  try {
    await updateDoc(doc(db, 'inquiries', inquiryId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInquiry(inquiryId: string): Promise<void> {
  const path = `inquiries/${inquiryId}`;
  try {
    await deleteDoc(doc(db, 'inquiries', inquiryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  const path = 'settings/siteConfig';
  const docRef = doc(db, 'settings', 'siteConfig');

  const rawContacts = (settings.marketingContacts ?? []).slice(0, MAX_MARKETING_CONTACTS);
  const sanitizedContacts: MarketingContact[] = rawContacts.map((contact, idx) => {
    const cleanName = (contact.name || '').trim().slice(0, 80);
    const normalizedWa = normalizeWhatsAppNumber(contact.whatsappNumber || '');
    if (cleanName.length < 2) {
      throw new Error(`Nama kontak marketing #${idx + 1} minimal 2 karakter.`);
    }
    if (!/^[0-9]{8,20}$/.test(normalizedWa)) {
      throw new Error(
        `Nomor WhatsApp kontak marketing "${cleanName}" harus berisi 8–20 digit angka yang valid.`,
      );
    }
    const cleanId =
      (contact.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `mkt-${idx + 1}`;
    return {
      id: cleanId,
      name: cleanName,
      whatsappNumber: normalizedWa,
    };
  });

  const mainWhatsapp = normalizeWhatsAppNumber(settings.whatsappNumber || '');
  if (!/^[0-9]{8,20}$/.test(mainWhatsapp)) {
    throw new Error('Nomor WhatsApp utama pengembang harus berisi 8–20 digit angka yang valid.');
  }

  const payload = {
    developerName: settings.developerName.trim().slice(0, 80),
    logoUrl: (settings.logoUrl || '').trim().slice(0, MAX_IMAGE_STRING_LENGTH),
    tagline: settings.tagline.trim().slice(0, 180),
    heroHeadline: settings.heroHeadline.trim().slice(0, 160),
    heroSubheadline: settings.heroSubheadline.trim().slice(0, 400),
    officeAddress: settings.officeAddress.trim().slice(0, 240),
    whatsappNumber: mainWhatsapp,
    marketingContacts: sanitizedContacts,
    contactEmail: settings.contactEmail.trim().slice(0, 120),
    operatingHours: settings.operatingHours.trim().slice(0, 100),
    mapsExternalUrl: settings.mapsExternalUrl.trim().slice(0, 300),
    unitsDeliveredLabel: settings.unitsDeliveredLabel.trim().slice(0, 40),
    masterplanAreaLabel: settings.masterplanAreaLabel.trim().slice(0, 40),
    greenSpaceLabel: settings.greenSpaceLabel.trim().slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  const payloadBytes = estimatePayloadBytes({ ...payload, updatedAt: '' });
  if (payloadBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(
      `Ukuran pengaturan situs dan logo (${formatBytesLabel(payloadBytes)}) melebihi batas aman Firestore.`,
    );
  }

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      await updateDoc(docRef, payload);
    } else {
      await setDoc(docRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addAdminUser(admin: Omit<AdminUser, 'createdAt'>): Promise<void> {
  const path = `admins/${admin.uid}`;
  try {
    await setDoc(doc(db, 'admins', admin.uid), {
      uid: admin.uid.trim(),
      email: admin.email.trim().slice(0, 120),
      displayName: admin.displayName.trim().slice(0, 100),
      role: 'admin',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAdminUser(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedInitialDatabase(): Promise<{ seededCount: number }> {
  const batch = writeBatch(db);
  let seededCount = 0;

  const existingUnits = await getDocs(collection(db, 'units'));
  if (existingUnits.empty) {
    for (const unit of DEFAULT_UNITS) {
      batch.set(doc(db, 'units', unit.id), {
        ...unit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      seededCount += 1;
    }
  }

  const existingGallery = await getDocs(collection(db, 'gallery'));
  if (existingGallery.empty) {
    for (const item of DEFAULT_GALLERY_ITEMS) {
      batch.set(doc(db, 'gallery', item.id), {
        ...item,
        createdAt: serverTimestamp(),
      });
      seededCount += 1;
    }
  }

  const existingArticles = await getDocs(collection(db, 'articles'));
  if (existingArticles.empty) {
    for (const article of DEFAULT_ARTICLES) {
      batch.set(doc(db, 'articles', article.id), {
        ...article,
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      seededCount += 1;
    }
  }

  const existingFaqs = await getDocs(collection(db, 'faqs'));
  if (existingFaqs.empty) {
    for (const faq of DEFAULT_FAQS) {
      batch.set(doc(db, 'faqs', faq.id), {
        ...faq,
        ctaLabel: faq.ctaLabel || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      seededCount += 1;
    }
  }

  const existingMapPoints = await getDocs(collection(db, 'mapPoints'));
  if (existingMapPoints.empty) {
    for (const point of DEFAULT_MAP_POINTS) {
      batch.set(doc(db, 'mapPoints', point.id), point);
      seededCount += 1;
    }
  }

  const existingSettings = await getDoc(doc(db, 'settings', 'siteConfig'));
  if (!existingSettings.exists()) {
    batch.set(doc(db, 'settings', 'siteConfig'), {
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    seededCount += 1;
  }

  if (seededCount > 0) {
    await batch.commit();
  }
  return { seededCount };
}

export async function applySalatigaBrandSyncToFirestore(): Promise<{ updatedCount: number }> {
  let updatedCount = 0;

  await saveSiteSettings(DEFAULT_SITE_SETTINGS);
  updatedCount += 1;

  for (const point of DEFAULT_MAP_POINTS) {
    const snap = await getDoc(doc(db, 'mapPoints', point.id));
    await saveMapPoint(point, !snap.exists());
    updatedCount += 1;
  }

  for (const article of DEFAULT_ARTICLES) {
    const snap = await getDoc(doc(db, 'articles', article.id));
    await saveArticle(article, !snap.exists());
    updatedCount += 1;
  }

  for (const faq of DEFAULT_FAQS) {
    const snap = await getDoc(doc(db, 'faqs', faq.id));
    await saveFaq(faq, !snap.exists());
    updatedCount += 1;
  }

  return { updatedCount };
}
