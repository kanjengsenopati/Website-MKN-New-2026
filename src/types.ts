export type UnitStatus = 'Tersedia' | 'Terbatas' | 'Terjual';
export type GalleryCategory = 'Eksterior' | 'Interior' | 'Fasilitas' | 'Progres';
export type ArticleCategory = 'Pembaruan Proyek' | 'Edukasi Properti' | 'Tips KPR & Legalitas';
export type MapCategory = 'Klaster' | 'Transportasi' | 'Kesehatan' | 'Pendidikan' | 'Komersial';
export type MapLayer = 'regional' | 'masterplan';
export type InquiryStatus = 'Baru' | 'Dihubungi' | 'Jadwal Survei' | 'Selesai';
export type FaqCategory = 'Simulasi KPR' | 'Booking Fee' | 'Kunjungan Lokasi';
export type FaqCtaType = 'none' | 'kpr' | 'tour360' | 'kontak';

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: FaqCategory;
  ctaType: FaqCtaType;
  ctaLabel?: string;
  order: number;
  published: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type UserRole = 'admin' | 'staf' | 'pengguna';
export type UserStatus = 'aktif' | 'nonaktif';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TourHotspot {
  id: string;
  label: string;
  targetRoomId: string;
  yawDeg: number;
  pitchDeg: number;
}

export interface VirtualTourRoom {
  roomId: string;
  roomName: string;
  panoramaUrl: string;
  description: string;
  initialYawDeg: number;
  hotspots: TourHotspot[];
}

export interface Unit {
  id: string;
  name: string;
  cluster: string;
  typeLabel: string;
  priceIdr: number;
  landAreaSqm: number;
  buildingAreaSqm: number;
  bedrooms: number;
  bathrooms: number;
  carports: number;
  status: UnitStatus;
  heroImage: string;
  galleryImages: string[];
  description?: string;
  highlights: string[];
  virtualTourRooms: VirtualTourRoom[];
  featured: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  title: string;
  category: GalleryCategory;
  imageUrl: string;
  caption: string;
  unitRefId?: string;
  order: number;
  createdAt?: unknown;
}

export interface Article {
  id: string;
  title: string;
  category: ArticleCategory;
  excerpt: string;
  content: string;
  coverImage: string;
  authorName: string;
  readTimeMinutes: number;
  published: boolean;
  publishedAt?: unknown;
  updatedAt?: unknown;
}

export interface MapPoint {
  id: string;
  name: string;
  category: MapCategory;
  mapLayer: MapLayer;
  xPercent: number;
  yPercent: number;
  distanceLabel: string;
  travelMinutes: number;
  description: string;
}

export interface Inquiry {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  interestedUnit: string;
  preferredDate?: string;
  message: string;
  status: InquiryStatus;
  createdAt?: unknown;
}

export interface MarketingContact {
  id: string;
  name: string;
  whatsappNumber: string;
  photoUrl?: string;
}

export const MAX_MARKETING_CONTACTS = 15;

export interface KprSettings {
  annualInterestRatePercent: number;
  minDpPercent: number;
  defaultDpPercent: number;
  maxDpPercent: number;
  tenorOptionsYears: number[];
  defaultTenorYears: number;
  rateNote?: string;
}

export interface SiteSettings {
  developerName: string;
  logoUrl?: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  officeAddress: string;
  whatsappNumber: string;
  marketingContacts?: MarketingContact[];
  kprSettings?: KprSettings;
  showUnitAvailability?: boolean;
  contactEmail: string;
  operatingHours: string;
  mapsExternalUrl: string;
  unitsDeliveredLabel: string;
  masterplanAreaLabel: string;
  greenSpaceLabel: string;
  initialSeedDone?: boolean;
  updatedAt?: unknown;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin';
  createdAt?: unknown;
}

export const PRIMARY_ADMIN_EMAIL = 'admin-mkn@gmail.com';
export const BOOTSTRAP_ADMIN_EMAILS = [
  'syswebcosmg@gmail.com',
  'admin-mkn@gmail.com',
] as const;

export function isBootstrapAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return BOOTSTRAP_ADMIN_EMAILS.some((adminEmail) => adminEmail === normalized);
}

export const ASSET_IMAGE_LIBRARY = [
  {
    label: 'Kawasan Utama — Kemala Nawasena Residence',
    url: '/src/assets/images/hero_nusa_karya_estate_1795779354472.jpg',
    type: 'eksterior',
  },
  {
    label: 'Fasad Unit — Arsa Residence 120',
    url: '/src/assets/images/unit_arsa_120_1795779353360.jpg',
    type: 'eksterior',
  },
  {
    label: 'Fasad Unit — Kirana Corner 165',
    url: '/src/assets/images/unit_kirana_165_1795779354588.jpg',
    type: 'eksterior',
  },
  {
    label: 'Fasad Unit — Senja Courtyard 90',
    url: '/src/assets/images/unit_senja_90_1795779353511.jpg',
    type: 'eksterior',
  },
  {
    label: 'Panorama 360° — Ruang Tamu Tropis',
    url: '/src/assets/images/pano_living_room_1795779354081.jpg',
    type: 'panorama',
  },
  {
    label: 'Panorama 360° — Dapur & Ruang Makan',
    url: '/src/assets/images/pano_kitchen_dining_1795779354409.jpg',
    type: 'panorama',
  },
  {
    label: 'Panorama 360° — Kamar Tidur Utama',
    url: '/src/assets/images/pano_master_bedroom_1795779354403.jpg',
    type: 'panorama',
  },
  {
    label: 'Panorama 360° — Teras Taman & Kolam',
    url: '/src/assets/images/pano_garden_terrace_1795779354961.jpg',
    type: 'panorama',
  },
  {
    label: 'Fasilitas — Paviliun Clubhouse',
    url: '/src/assets/images/blog_clubhouse_architecture_1795779355431.jpg',
    type: 'fasilitas',
  },
] as const;
