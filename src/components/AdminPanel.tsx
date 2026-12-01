import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  Calculator,
  ChevronDown,
  ChevronRight,
  Compass,
  Database,
  ExternalLink,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SITE_SETTINGS,
  IMG_CLUBHOUSE,
  IMG_PANO_KITCHEN,
  IMG_PANO_LIVING,
  IMG_UNIT_ARSA,
} from '../data/seedData';
import { useProtectedEditor } from '../hooks/useProtectedEditor';
import {
  applySalatigaBrandSync,
  deleteArticle,
  deleteFaq,
  deleteGalleryItem,
  deleteInquiry,
  deleteMapPoint,
  deleteUnit,
  saveArticle,
  saveFaq,
  saveGalleryItem,
  saveMapPoint,
  saveSiteSettings,
  saveUnit,
  seedInitialDatabase,
  TOPIC_DISPLAY_LABELS,
  updateInquiryStatus,
  type SyncStatus,
} from '../lib/apiService';
import {
  calculateLoanPrincipal,
  calculateMonthlyKpr,
  DEFAULT_KPR_SETTINGS,
  formatDateDdMmmYyyy,
  formatFirestoreDate,
  formatIdr,
  formatIdrFull,
  formatWhatsAppDisplay,
  normalizeKprSettings,
  normalizeWhatsAppNumber,
  slugifyId,
} from '../lib/formatters';
import { AdminMarketingContactRow } from './AdminMarketingContactRow';
import {
  AdminNoticeModal,
  type AdminNoticeItem,
  type PendingDeleteAction,
} from './AdminNoticeModal';
import { NominalInput } from './NominalInput';
import {
  estimateUnitPayloadBytes,
  formatBytesLabel,
  isSafeImageSrc,
  MAX_FIRESTORE_DOC_BYTES,
} from '../lib/imageUpload';
import {
  MAX_MARKETING_CONTACTS,
  type Article,
  type ArticleCategory,
  type FaqCategory,
  type FaqCtaType,
  type FaqItem,
  type GalleryCategory,
  type GalleryItem,
  type Inquiry,
  type InquiryStatus,
  type KprSettings,
  type MapCategory,
  type MapLayer,
  type MapPoint,
  type MarketingContact,
  type SiteSettings,
  type TourHotspot,
  type Unit,
  type UnitStatus,
  type UserProfile,
  type VirtualTourRoom,
} from '../types';
import { AdminAuthView } from './AdminAuthView';
import { AdminImageField } from './AdminImageField';
import { ResilientImage } from './ResilientImage';
import { UserManagementTab } from './UserManagementTab';

interface AdminPanelProps {
  user: UserProfile | null;
  authReady: boolean;
  userProfile: UserProfile | null;
  allUsers: UserProfile[];
  effectiveRole: 'admin' | 'staf' | null;
  isDatabaseSeeded: boolean;
  syncStatus: SyncStatus;
  isRetryingSync: boolean;
  onRetrySync: () => void;
  sessionExpiredNotice?: string | null;
  units: Unit[];
  galleryItems: GalleryItem[];
  articles: Article[];
  faqs: FaqItem[];
  mapPoints: MapPoint[];
  inquiries: Inquiry[];
  settings: SiteSettings;
  onExitAdmin: () => void;
  onProfileSynced: (profile: UserProfile) => void;
  onLogout: () => void;
}

type AdminTab =
  | 'overview'
  | 'inquiries'
  | 'units'
  | 'gallery'
  | 'articles'
  | 'faqs'
  | 'users'
  | 'settings';

const TAB_LABELS: Record<AdminTab, string> = {
  overview: 'Ringkasan',
  inquiries: 'Prospek Masuk',
  units: 'Unit & Tur 360°',
  gallery: 'Galeri Kawasan',
  articles: 'Blog & Berita',
  faqs: 'FAQ Pembeli',
  users: 'Manajemen Pengguna',
  settings: 'Peta & Pengaturan',
};

const SIDEBAR_PREFS_KEY = 'kn_admin_sidebar_prefs_v1';

interface SidebarPrefs {
  collapsed: boolean;
  collapsedGroups: Record<string, boolean>;
}

function readSidebarPrefs(): SidebarPrefs {
  if (typeof window === 'undefined') {
    return { collapsed: false, collapsedGroups: {} };
  }
  try {
    const raw = window.localStorage.getItem(SIDEBAR_PREFS_KEY);
    if (!raw) return { collapsed: false, collapsedGroups: {} };
    const parsed = JSON.parse(raw) as Partial<SidebarPrefs>;
    return {
      collapsed: Boolean(parsed?.collapsed),
      collapsedGroups:
        parsed?.collapsedGroups && typeof parsed.collapsedGroups === 'object'
          ? parsed.collapsedGroups
          : {},
    };
  } catch {
    return { collapsed: false, collapsedGroups: {} };
  }
}

function writeSidebarPrefs(prefs: SidebarPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

function normalizeSettingsForForm(s: SiteSettings): SiteSettings {
  return {
    developerName: s.developerName ?? '',
    logoUrl: s.logoUrl ?? '',
    tagline: s.tagline ?? '',
    heroHeadline: s.heroHeadline ?? '',
    heroSubheadline: s.heroSubheadline ?? '',
    officeAddress: s.officeAddress ?? '',
    whatsappNumber: s.whatsappNumber ?? '',
    marketingContacts: (s.marketingContacts ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      whatsappNumber: c.whatsappNumber,
      photoUrl: c.photoUrl ?? '',
    })),
    kprSettings: normalizeKprSettings(s.kprSettings),
    showUnitAvailability: s.showUnitAvailability !== false,
    contactEmail: s.contactEmail ?? '',
    operatingHours: s.operatingHours ?? '',
    mapsExternalUrl: s.mapsExternalUrl ?? '',
    unitsDeliveredLabel: s.unitsDeliveredLabel ?? '',
    masterplanAreaLabel: s.masterplanAreaLabel ?? '',
    greenSpaceLabel: s.greenSpaceLabel ?? '',
  };
}

function serializeSettingsDraft(s: SiteSettings): string {
  return JSON.stringify(normalizeSettingsForForm(s));
}

function cloneUnitForEdit(u: Unit): Unit {
  return {
    ...u,
    description: u.description ?? '',
    galleryImages: [...(u.galleryImages ?? [])],
    highlights: [...(u.highlights ?? [])],
    virtualTourRooms: (u.virtualTourRooms ?? []).map((r) => ({
      ...r,
      hotspots: (r.hotspots ?? []).map((h) => ({ ...h })),
    })),
  };
}

function normalizeGalleryForEdit(g: GalleryItem): GalleryItem {
  return {
    id: g.id,
    title: g.title,
    category: g.category,
    imageUrl: g.imageUrl,
    caption: g.caption,
    unitRefId: g.unitRefId ?? '',
    order: g.order,
  };
}

function normalizeArticleForEdit(a: Article): Article {
  return {
    id: a.id,
    title: a.title,
    category: a.category,
    excerpt: a.excerpt,
    content: a.content,
    coverImage: a.coverImage,
    authorName: a.authorName,
    readTimeMinutes: a.readTimeMinutes,
    published: Boolean(a.published),
    publishedAt: a.publishedAt,
  };
}

function normalizeFaqForEdit(f: FaqItem): FaqItem {
  return {
    id: f.id,
    question: f.question,
    answer: f.answer,
    category: f.category,
    ctaType: f.ctaType,
    ctaLabel: f.ctaLabel ?? '',
    order: f.order,
    published: Boolean(f.published),
  };
}

function normalizeMapPointForEdit(m: MapPoint): MapPoint {
  return {
    id: m.id,
    name: m.name,
    category: m.category,
    mapLayer: m.mapLayer,
    xPercent: m.xPercent,
    yPercent: m.yPercent,
    distanceLabel: m.distanceLabel,
    travelMinutes: m.travelMinutes,
    description: m.description,
  };
}

export function AdminPanel({
  user,
  authReady,
  userProfile,
  allUsers,
  effectiveRole,
  isDatabaseSeeded,
  syncStatus,
  isRetryingSync,
  onRetrySync,
  sessionExpiredNotice,
  units,
  galleryItems,
  articles,
  faqs,
  mapPoints,
  inquiries,
  settings,
  onExitAdmin,
  onProfileSynced,
  onLogout,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarPrefs, setSidebarPrefs] = useState<SidebarPrefs>(() => readSidebarPrefs());
  const sidebarCollapsed = sidebarPrefs.collapsed;
  const collapsedGroups = sidebarPrefs.collapsedGroups;

  const toggleSidebarCollapsed = () => {
    setSidebarPrefs((prev) => {
      const next: SidebarPrefs = { ...prev, collapsed: !prev.collapsed };
      writeSidebarPrefs(next);
      return next;
    });
  };

  const toggleNavGroup = (groupKey: string) => {
    setSidebarPrefs((prev) => {
      const next: SidebarPrefs = {
        ...prev,
        collapsedGroups: {
          ...prev.collapsedGroups,
          [groupKey]: !prev.collapsedGroups[groupKey],
        },
      };
      writeSidebarPrefs(next);
      return next;
    });
  };

  const [statusNotice, setStatusNotice] = useState<AdminNoticeItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [imageProcessingCount, setImageProcessingCount] = useState(0);
  const isImageProcessing = imageProcessingCount > 0;
  const handleImageProcessing = (busy: boolean) => {
    setImageProcessingCount((prev) => Math.max(0, prev + (busy ? 1 : -1)));
  };

  // Inquiries filter
  const [inquiryFilter, setInquiryFilter] = useState<'Semua' | InquiryStatus>('Semua');

  // Protected CRUD Editors (immune to background polling overwrites while dirty)
  const unitEditor = useProtectedEditor({
    collection: units,
    normalize: cloneUnitForEdit,
  });
  const editingUnit = unitEditor.draft;
  const setEditingUnit = unitEditor.setDraft;
  const isNewUnit = unitEditor.isNew;

  const galleryEditor = useProtectedEditor({
    collection: galleryItems,
    normalize: normalizeGalleryForEdit,
  });
  const editingGallery = galleryEditor.draft;
  const setEditingGallery = galleryEditor.setDraft;
  const isNewGallery = galleryEditor.isNew;

  const articleEditor = useProtectedEditor({
    collection: articles,
    normalize: normalizeArticleForEdit,
  });
  const editingArticle = articleEditor.draft;
  const setEditingArticle = articleEditor.setDraft;
  const isNewArticle = articleEditor.isNew;

  const faqEditor = useProtectedEditor({
    collection: faqs,
    normalize: normalizeFaqForEdit,
  });
  const editingFaq = faqEditor.draft;
  const setEditingFaq = faqEditor.setDraft;
  const isNewFaq = faqEditor.isNew;

  const mapPointEditor = useProtectedEditor({
    collection: mapPoints,
    normalize: normalizeMapPointForEdit,
  });
  const editingMapPoint = mapPointEditor.draft;
  const setEditingMapPoint = mapPointEditor.setDraft;
  const isNewMapPoint = mapPointEditor.isNew;

  // Site Settings Form State (protected from background polling while dirty)
  const normalizedIncomingSettings = useMemo(
    () => normalizeSettingsForForm(settings),
    [settings],
  );
  const incomingSettingsJson = useMemo(
    () => JSON.stringify(normalizedIncomingSettings),
    [normalizedIncomingSettings],
  );

  const [settingsForm, setSettingsForm] = useState<SiteSettings>(() =>
    normalizeSettingsForForm(settings),
  );
  const [lastSyncedSettingsJson, setLastSyncedSettingsJson] = useState<string>(() =>
    serializeSettingsDraft(settings),
  );
  const [hasRemoteSettingsUpdate, setHasRemoteSettingsUpdate] = useState(false);

  const isSettingsDirty = useMemo(
    () => serializeSettingsDraft(settingsForm) !== lastSyncedSettingsJson,
    [settingsForm, lastSyncedSettingsJson],
  );

  useEffect(() => {
    if (incomingSettingsJson === lastSyncedSettingsJson) {
      setHasRemoteSettingsUpdate(false);
      return;
    }
    if (!isSettingsDirty) {
      setSettingsForm(normalizedIncomingSettings);
      setLastSyncedSettingsJson(incomingSettingsJson);
      setHasRemoteSettingsUpdate(false);
    } else {
      setHasRemoteSettingsUpdate(true);
    }
  }, [incomingSettingsJson, normalizedIncomingSettings, lastSyncedSettingsJson, isSettingsDirty]);

  const marketingContactsList: MarketingContact[] = settingsForm.marketingContacts ?? [];
  const kprForm: KprSettings = settingsForm.kprSettings ?? DEFAULT_KPR_SETTINGS;
  const updateKprForm = (patch: Partial<KprSettings>) => {
    setSettingsForm((prev) => ({
      ...prev,
      kprSettings: {
        ...(prev.kprSettings ?? DEFAULT_KPR_SETTINGS),
        ...patch,
      },
    }));
  };

  const handleAddMarketingContact = () => {
    if (marketingContactsList.length >= MAX_MARKETING_CONTACTS) {
      notify('err', `Maksimal ${MAX_MARKETING_CONTACTS} kontak marketing.`);
      return;
    }
    setSettingsForm((prev) => ({
      ...prev,
      marketingContacts: [
        ...(prev.marketingContacts ?? []),
        {
          id: slugifyId('mkt', 'marketing'),
          name: '',
          whatsappNumber: '',
          photoUrl: '',
        },
      ],
    }));
  };

  const handleUpdateMarketingContact = (
    index: number,
    field: 'name' | 'whatsappNumber' | 'photoUrl',
    value: string,
  ) => {
    setSettingsForm((prev) => {
      const next = [...(prev.marketingContacts ?? [])];
      if (!next[index]) return prev;
      next[index] = { ...next[index], [field]: value };
      return { ...prev, marketingContacts: next };
    });
  };

  const handleMoveMarketingContact = (index: number, direction: -1 | 1) => {
    setSettingsForm((prev) => {
      const next = [...(prev.marketingContacts ?? [])];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return { ...prev, marketingContacts: next };
    });
  };

  const handleRemoveMarketingContact = (index: number) => {
    setSettingsForm((prev) => {
      const next = [...(prev.marketingContacts ?? [])];
      next.splice(index, 1);
      return { ...prev, marketingContacts: next };
    });
  };

  const [settingsSubTab, setSettingsSubTab] = useState<'profile' | 'marketing' | 'kpr' | 'mapPoints'>('profile');

  const lastSyncedObj = useMemo(() => {
    try {
      return JSON.parse(lastSyncedSettingsJson) as Partial<SiteSettings>;
    } catch {
      return {};
    }
  }, [lastSyncedSettingsJson]);

  const isProfileDirty = useMemo(() => {
    if (!lastSyncedObj) return false;
    return (
      settingsForm.developerName !== (lastSyncedObj.developerName ?? '') ||
      settingsForm.logoUrl !== (lastSyncedObj.logoUrl ?? '') ||
      settingsForm.tagline !== (lastSyncedObj.tagline ?? '') ||
      settingsForm.heroHeadline !== (lastSyncedObj.heroHeadline ?? '') ||
      settingsForm.heroSubheadline !== (lastSyncedObj.heroSubheadline ?? '') ||
      settingsForm.officeAddress !== (lastSyncedObj.officeAddress ?? '') ||
      settingsForm.whatsappNumber !== (lastSyncedObj.whatsappNumber ?? '') ||
      settingsForm.contactEmail !== (lastSyncedObj.contactEmail ?? '') ||
      settingsForm.operatingHours !== (lastSyncedObj.operatingHours ?? '') ||
      settingsForm.mapsExternalUrl !== (lastSyncedObj.mapsExternalUrl ?? '') ||
      settingsForm.unitsDeliveredLabel !== (lastSyncedObj.unitsDeliveredLabel ?? '') ||
      settingsForm.masterplanAreaLabel !== (lastSyncedObj.masterplanAreaLabel ?? '') ||
      settingsForm.greenSpaceLabel !== (lastSyncedObj.greenSpaceLabel ?? '') ||
      (settingsForm.showUnitAvailability !== false) !== (lastSyncedObj.showUnitAvailability !== false)
    );
  }, [settingsForm, lastSyncedObj]);

  const isMarketingDirty = useMemo(() => {
    return (
      JSON.stringify(settingsForm.marketingContacts ?? []) !==
      JSON.stringify(lastSyncedObj?.marketingContacts ?? [])
    );
  }, [settingsForm.marketingContacts, lastSyncedObj]);

  const isKprDirty = useMemo(() => {
    return (
      JSON.stringify(normalizeKprSettings(settingsForm.kprSettings)) !==
      JSON.stringify(normalizeKprSettings(lastSyncedObj?.kprSettings))
    );
  }, [settingsForm.kprSettings, lastSyncedObj]);

  const handleSaveSettings = async () => {
    for (let i = 0; i < marketingContactsList.length; i += 1) {
      const entry = marketingContactsList[i];
      if (entry.name.trim().length < 2) {
        notify('err', `Nama marketing #${i + 1} wajib diisi minimal 2 karakter.`);
        return;
      }
      const normalized = normalizeWhatsAppNumber(entry.whatsappNumber);
      if (!/^[0-9]{8,20}$/.test(normalized)) {
        notify(
          'err',
          `Nomor WhatsApp untuk "${entry.name.trim()}" belum valid (minimal 8 digit angka).`,
        );
        return;
      }
      const trimmedPhoto = (entry.photoUrl ?? '').trim();
      if (trimmedPhoto && !isSafeImageSrc(trimmedPhoto)) {
        notify(
          'err',
          `URL foto untuk "${entry.name.trim()}" tidak valid. Gunakan https://, jalur lokal, atau unggahan gambar.`,
        );
        return;
      }
    }

    if (
      !Number.isFinite(kprForm.annualInterestRatePercent) ||
      kprForm.annualInterestRatePercent < 0.5 ||
      kprForm.annualInterestRatePercent > 25
    ) {
      notify('err', 'Suku bunga KPR harus berada di antara 0,5% hingga 25% p.a.');
      return;
    }
    if (
      !Number.isFinite(kprForm.minDpPercent) ||
      !Number.isFinite(kprForm.defaultDpPercent) ||
      !Number.isFinite(kprForm.maxDpPercent) ||
      kprForm.minDpPercent < 5 ||
      kprForm.maxDpPercent > 80 ||
      kprForm.minDpPercent > kprForm.defaultDpPercent ||
      kprForm.defaultDpPercent > kprForm.maxDpPercent
    ) {
      notify(
        'err',
        'Batas DP tidak valid. Pastikan 5% ≤ DP Minimal ≤ DP Default ≤ DP Maksimal ≤ 80%.',
      );
      return;
    }
    if (kprForm.tenorOptionsYears.length === 0) {
      notify('err', 'Pilih minimal 1 opsi tenor KPR.');
      return;
    }

    const payloadToSave: SiteSettings = {
      ...normalizeSettingsForForm(settingsForm),
      kprSettings: normalizeKprSettings(kprForm),
    };

    setIsBusy(true);
    try {
      const saved = await saveSiteSettings(payloadToSave);
      const normalizedSaved = normalizeSettingsForForm(saved);
      setSettingsForm(normalizedSaved);
      setLastSyncedSettingsJson(JSON.stringify(normalizedSaved));
      setHasRemoteSettingsUpdate(false);
      notify(
        'ok',
        'Pengaturan situs, kontak marketing, dan suku bunga KPR berhasil disimpan.',
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setIsBusy(false);
    }
  };

  const isAdminRole = effectiveRole === 'admin';

  useEffect(() => {
    if (!isAdminRole && (activeTab === 'inquiries' || activeTab === 'users' || activeTab === 'settings')) {
      setActiveTab('overview');
    }
  }, [isAdminRole, activeTab]);

  const notify = (type: 'ok' | 'err', text: string, title?: string) => {
    setStatusNotice({ id: Date.now() + Math.floor(Math.random() * 1000), type, title, text });
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || isDeletingItem) return;
    setIsDeletingItem(true);
    setIsBusy(true);
    try {
      await pendingDelete.onConfirm();
      setPendingDelete(null);
    } finally {
      setIsDeletingItem(false);
      setIsBusy(false);
    }
  };

  const handleSeedDatabase = async () => {
    setIsBusy(true);
    try {
      const { seededCount } = await seedInitialDatabase();
      notify(
        'ok',
        seededCount > 0
          ? `Berhasil menyinkronkan ${seededCount} data awal.`
          : 'Data awal sudah tersedia dan tersinkron.',
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal mengisi data awal.');
    } finally {
      setIsBusy(false);
    }
  };

  const filteredInquiries = useMemo(() => {
    return inquiries.filter(
      (inq) => inquiryFilter === 'Semua' || inq.status === inquiryFilter,
    );
  }, [inquiries, inquiryFilter]);

  const inquiryStats = useMemo(() => {
    return {
      total: inquiries.length,
      baru: inquiries.filter((i) => i.status === 'Baru').length,
      survei: inquiries.filter((i) => i.status === 'Jadwal Survei').length,
      selesai: inquiries.filter((i) => i.status === 'Selesai').length,
    };
  }, [inquiries]);

  const overviewMetrics = useMemo(() => {
    const availableUnits = units.filter((u) => u.status === 'Tersedia').length;
    const totalTourRooms = units.reduce((sum, u) => sum + u.virtualTourRooms.length, 0);
    const publishedArticles = articles.filter((a) => a.published).length;
    const publishedFaqs = faqs.filter((f) => f.published).length;
    return {
      availableUnits,
      limitedOrSoldUnits: units.length - availableUnits,
      totalTourRooms,
      publishedArticles,
      draftArticles: articles.length - publishedArticles,
      publishedFaqs,
    };
  }, [units, articles, faqs]);

  const openNewUnitEditor = () => {
    setActiveTab('units');
    unitEditor.openNew({
      id: slugifyId('unit', 'hunian-baru'),
      name: '',
      cluster: 'Klaster Arsa',
      typeLabel: 'Tipe 120/144',
      priceIdr: 2200000000,
      landAreaSqm: 120,
      buildingAreaSqm: 144,
      bedrooms: 3,
      bathrooms: 3,
      carports: 2,
      status: 'Tersedia',
      heroImage: IMG_UNIT_ARSA,
      galleryImages: [IMG_UNIT_ARSA, IMG_PANO_LIVING],
      description: '',
      highlights: ['Sertifikat Hak Milik (SHM)', 'Plafon tinggi 3,6 meter'],
      virtualTourRooms: [
        {
          roomId: `room-${Date.now()}-1`,
          roomName: 'Ruang Tamu Utama',
          panoramaUrl: IMG_PANO_LIVING,
          description: 'Ruang keluarga terbuka menghadap taman samping.',
          initialYawDeg: 0,
          hotspots: [],
        },
      ],
      featured: true,
    });
  };

  const openNewGalleryEditor = () => {
    setActiveTab('gallery');
    galleryEditor.openNew({
      id: slugifyId('gal', 'foto'),
      title: '',
      category: 'Eksterior',
      imageUrl: IMG_CLUBHOUSE,
      caption: '',
      order: galleryItems.length + 1,
    });
  };

  const openNewArticleEditor = () => {
    setActiveTab('articles');
    articleEditor.openNew({
      id: slugifyId('art', 'berita'),
      title: '',
      category: 'Pembaruan Proyek',
      excerpt: '',
      content: '',
      coverImage: IMG_CLUBHOUSE,
      authorName: 'Tim Editorial Kemala Nawasena',
      readTimeMinutes: 4,
      published: true,
    });
  };

  // Auth Loading Gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF8F4]">
        <p className="text-sm font-mono text-[#666159]">Memeriksa sesi pengelola...</p>
      </div>
    );
  }

  // Dedicated 2-Column Auth & Role/Verification Gate
  if (!user || !effectiveRole) {
    return (
      <AdminAuthView
        settings={settings}
        user={user}
        userProfile={userProfile}
        isAuthorizedStaffOrAdmin={false}
        syncStatus={syncStatus}
        sessionExpiredNotice={sessionExpiredNotice}
        onRetrySync={onRetrySync}
        onExitAdmin={onExitAdmin}
        onProfileSynced={onProfileSynced}
        onLogout={onLogout}
      />
    );
  }

  const navGroups: Array<{
    key: string;
    groupLabel: string;
    items: Array<{
      id: AdminTab;
      icon: typeof Inbox;
      label: string;
      count?: number;
    }>;
  }> = [
    {
      key: 'utama',
      groupLabel: 'Utama',
      items: [
        { id: 'overview', icon: LayoutDashboard, label: 'Ringkasan' },
        ...(isAdminRole
          ? [
              {
                id: 'inquiries' as const,
                icon: Inbox,
                label: 'Prospek Masuk',
                count: inquiryStats.baru,
              },
            ]
          : []),
      ],
    },
    {
      key: 'konten',
      groupLabel: 'Katalog & Konten',
      items: [
        { id: 'units', icon: Building2, label: 'Unit & Tur 360°', count: units.length },
        { id: 'gallery', icon: ImageIcon, label: 'Galeri Kawasan', count: galleryItems.length },
        { id: 'articles', icon: FileText, label: 'Blog & Berita', count: articles.length },
        { id: 'faqs', icon: HelpCircle, label: 'FAQ Pembeli', count: faqs.length },
      ],
    },
    ...(isAdminRole
      ? [
          {
            key: 'sistem',
            groupLabel: 'Sistem & Akses',
            items: [
              {
                id: 'users' as const,
                icon: Users,
                label: 'Pengguna',
                count: allUsers.length > 0 ? allUsers.length : undefined,
              },
              { id: 'settings' as const, icon: Settings, label: 'Peta & Pengaturan' },
            ],
          },
        ]
      : []),
  ];

  const handleSelectTab = (tabId: AdminTab) => {
    setActiveTab(tabId);
    setMobileNavOpen(false);
  };

  const renderSidebarInner = (isCollapsedRail: boolean) => {
    const displayUserLabel = userProfile?.displayName || user.displayName || user.email;
    return (
      <>
        <div className={isCollapsedRail ? 'space-y-4' : 'space-y-6'}>
          {/* Dedicated Admin Portal Brand Lockup + Corner Collapse/Expand Control */}
          <div
            className={`pb-4 border-b border-[#E3DDD3] flex ${
              isCollapsedRail
                ? 'flex-col items-center gap-3'
                : 'items-center justify-between gap-2'
            }`}
          >
            <div
              className={`flex items-center ${isCollapsedRail ? 'justify-center' : 'gap-3 min-w-0'}`}
              title={isCollapsedRail ? `${settings.developerName} · Portal Pengelola` : undefined}
            >
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.developerName}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover border border-[#E3DDD3] shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-[#1C1B18] text-[#FAF8F4] flex items-center justify-center font-display text-base font-semibold shrink-0">
                  {settings.developerName.slice(0, 1).toUpperCase()}
                </div>
              )}
              {!isCollapsedRail && (
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-[#1C1B18] truncate leading-tight">
                    {settings.developerName}
                  </p>
                  <p className="text-[11px] font-mono text-[#9A6B3F] mt-0.5">Portal Pengelola</p>
                </div>
              )}
            </div>

            {/* Desktop Corner Toggle */}
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={isCollapsedRail ? 'Perlebar sidebar menu' : 'Ciutkan sidebar menu'}
              title={isCollapsedRail ? 'Perlebar sidebar menu' : 'Ciutkan sidebar menu'}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#666159] hover:text-[#1C1B18] hover:bg-[#EAE4D8] transition-colors shrink-0 cursor-pointer"
            >
              {isCollapsedRail ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            {/* Mobile Drawer Close */}
            <button
              type="button"
              aria-label="Tutup menu navigasi"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-[#666159] hover:text-[#1C1B18] hover:bg-[#EAE4D8] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Grouped Accordion Navigation (or Compact Icon Rail when collapsed) */}
          <nav
            aria-label="Navigasi Portal Admin"
            className={isCollapsedRail ? 'space-y-3' : 'space-y-4'}
          >
            {navGroups.map((group, groupIndex) => {
              const isGroupClosed = Boolean(collapsedGroups[group.key]);
              const showGroupItems = isCollapsedRail || !isGroupClosed;
              return (
                <div
                  key={group.key}
                  className={
                    isCollapsedRail && groupIndex > 0 ? 'pt-3 border-t border-[#E3DDD3]' : ''
                  }
                >
                  {!isCollapsedRail && (
                    <button
                      type="button"
                      onClick={() => toggleNavGroup(group.key)}
                      aria-expanded={!isGroupClosed}
                      className="w-full px-3 py-1 mb-1 flex items-center justify-between gap-2 text-[11px] font-medium text-[#666159] hover:text-[#1C1B18] rounded-lg transition-colors cursor-pointer"
                    >
                      <span className="truncate">{group.groupLabel}</span>
                      {isGroupClosed ? (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>
                  )}

                  {showGroupItems && (
                    <div className="space-y-1">
                      {group.items.map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        const tooltipText =
                          typeof tab.count === 'number'
                            ? `${tab.label} (${tab.count})`
                            : tab.label;

                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => handleSelectTab(tab.id)}
                            aria-label={tab.label}
                            title={isCollapsedRail ? tooltipText : undefined}
                            className={`w-full flex items-center rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isCollapsedRail
                                ? 'justify-center h-10 px-0'
                                : 'justify-between gap-2.5 px-3 py-2.5'
                            } ${
                              active
                                ? 'bg-[#1C1B18] text-[#FAF8F4]'
                                : 'text-[#524E46] hover:bg-[#EAE4D8] hover:text-[#1C1B18]'
                            }`}
                          >
                            <span
                              className={`flex items-center ${
                                isCollapsedRail ? 'justify-center' : 'gap-2.5 min-w-0'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              {!isCollapsedRail && <span className="truncate">{tab.label}</span>}
                            </span>
                            {!isCollapsedRail && typeof tab.count === 'number' && (
                              <span
                                className={`font-mono text-[11px] tabular-nums ${
                                  active ? 'text-[#D6C2A8]' : 'text-[#666159]'
                                }`}
                              >
                                {tab.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile & Session Controls */}
        <div className="pt-4 mt-6 border-t border-[#E3DDD3] space-y-3">
          {isCollapsedRail ? (
            <div
              className="mx-auto w-9 h-9 rounded-full bg-[#EAE4D8] border border-[#E3DDD3] flex items-center justify-center text-xs font-semibold text-[#1C1B18]"
              title={`${displayUserLabel} (${
                effectiveRole === 'admin' ? 'Administrator' : 'Staf Konten'
              } · ${user.email})`}
            >
              {displayUserLabel.slice(0, 1).toUpperCase()}
            </div>
          ) : (
            <div className="px-1">
              <p className="text-xs font-semibold text-[#1C1B18] truncate">{displayUserLabel}</p>
              <p className="text-[11px] text-[#666159] truncate mt-0.5">
                {effectiveRole === 'admin' ? 'Administrator' : 'Staf Konten'} · {user.email}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onExitAdmin();
              }}
              aria-label="Lihat Situs"
              title={isCollapsedRail ? 'Lihat Situs' : undefined}
              className={`w-full inline-flex items-center text-xs font-medium text-[#1C1B18] bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl hover:bg-white transition-colors whitespace-nowrap cursor-pointer ${
                isCollapsedRail ? 'justify-center h-10 px-0' : 'justify-between gap-2 px-3 py-2'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <ExternalLink className="w-3.5 h-3.5 text-[#9A6B3F] shrink-0" />
                {!isCollapsedRail && <span>Lihat Situs</span>}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onLogout();
              }}
              aria-label="Keluar Sesi Admin"
              title={isCollapsedRail ? 'Keluar Sesi Admin' : undefined}
              className={`w-full inline-flex items-center text-xs font-medium text-[#B42318] hover:bg-[#FCECEB] rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                isCollapsedRail ? 'justify-center h-10 px-0' : 'gap-2 px-3 py-2'
              }`}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!isCollapsedRail && <span>Keluar Sesi Admin</span>}
            </button>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] flex flex-col lg:flex-row">
      {/* Desktop Collapsible Light Warm Sidebar */}
      <aside
        className={`hidden lg:flex lg:sticky lg:top-0 lg:h-screen bg-[#F2EFE9] border-r border-[#E3DDD3] flex-col justify-between shrink-0 overflow-y-auto transition-[width] duration-150 ease-out ${
          sidebarCollapsed ? 'lg:w-[76px] px-3 py-5' : 'lg:w-[260px] p-5'
        }`}
      >
        {renderSidebarInner(sidebarCollapsed)}
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Admin"
        >
          <div
            className="fixed inset-0 bg-[#1C1B18]/45"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#F2EFE9] border-r border-[#E3DDD3] p-5 flex flex-col justify-between overflow-y-auto">
            {renderSidebarInner(false)}
          </aside>
        </div>
      )}

      {/* Main Dedicated Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Dedicated Admin Top Header */}
        <header className="sticky top-0 z-20 h-16 bg-[#FAF8F4]/95 backdrop-blur-sm border-b border-[#E3DDD3] px-5 md:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi admin"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg bg-[#F2EFE9] border border-[#E3DDD3] flex items-center justify-center text-[#1C1B18] shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Perlebar sidebar menu' : 'Ciutkan sidebar menu'}
              title={sidebarCollapsed ? 'Perlebar sidebar menu' : 'Ciutkan sidebar menu'}
              className="hidden lg:inline-flex w-9 h-9 rounded-lg bg-[#F2EFE9] border border-[#E3DDD3] items-center justify-center text-[#1C1B18] hover:bg-[#EAE4D8] transition-colors shrink-0 cursor-pointer"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="font-mono text-[#666159] hidden sm:inline whitespace-nowrap">
                Portal Admin
              </span>
              <span className="text-[#C7BCAA] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#1C1B18] truncate">
                {TAB_LABELS[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isDatabaseSeeded && (
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSeedDatabase}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sinkronkan Data Awal</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F2EFE9] border border-[#E3DDD3] text-[#1C1B18] text-xs font-medium rounded-lg hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#9A6B3F]" />
              <span>Lihat Situs</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main
          className={`flex-1 p-5 md:p-8 w-full ${
            sidebarCollapsed ? 'max-w-7xl' : 'max-w-6xl'
          }`}
        >
          {/* Page Title Strip */}
          <div className="pb-5 mb-6 border-b border-[#E3DDD3] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-3xl font-semibold text-[#1C1B18] text-balance">
                {activeTab === 'overview'
                  ? `Ringkasan Operasional`
                  : TAB_LABELS[activeTab]}
              </h1>
              <p className="text-xs text-[#666159] mt-1">
                {effectiveRole === 'admin' ? 'Administrator Utama' : 'Staf Pemasaran & Konten'}
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span>{settings.developerName}</span>
              </p>
            </div>
          </div>

          {(syncStatus.state === 'error' || syncStatus.state === 'degraded') && (() => {
            const adminHasIssue =
              syncStatus.adminStatus.state === 'error' ||
              syncStatus.adminStatus.state === 'degraded';
            const primaryScope = adminHasIssue ? syncStatus.adminStatus : syncStatus.publicStatus;
            const affectedTopicLabels = [
              ...syncStatus.adminStatus.failedTopics,
              ...syncStatus.publicStatus.failedTopics,
            ].map((t) => TOPIC_DISPLAY_LABELS[t]);
            const checkedTimeLabel = primaryScope.lastCheckedAt
              ? new Date(primaryScope.lastCheckedAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : '-';

            return (
              <div
                role="alert"
                className="mb-6 p-4 rounded-xl border bg-[#FCECEB] border-[#F2C6C2] text-[#B42318] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {adminHasIssue
                        ? 'Sinkronisasi Data Admin (Prospek / Pengguna) Bermasalah'
                        : 'Sinkronisasi Katalog Publik Bermasalah'}
                    </p>
                    <p className="mt-0.5">
                      {primaryScope.message ||
                        syncStatus.message ||
                        'Koneksi ke database terputus. Perubahan data mungkin gagal disimpan sampai koneksi pulih.'}
                    </p>
                    <p className="mt-1.5 font-mono tabular-nums text-[11px] text-[#8E1C13]">
                      Kode: {primaryScope.errorCode || syncStatus.errorCode || 'DB_UNREACHABLE'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      HTTP: {primaryScope.httpStatus ?? syncStatus.httpStatus ?? '-'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      Terdampak:{' '}
                      {affectedTopicLabels.length > 0 ? affectedTopicLabels.join(', ') : 'Database'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      Cek: {checkedTimeLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isRetryingSync}
                  onClick={onRetrySync}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#F2C6C2] rounded-lg font-semibold text-[#B42318] hover:bg-[#FAF8F4] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isRetryingSync ? 'Menghubungkan...' : 'Coba Sinkronkan Ulang'}</span>
                </button>
              </div>
            );
          })()}

          {/* TAB 0: OVERVIEW / RINGKASAN */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* 4-Column KPI Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="p-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                  <span className="block text-xs text-[#666159]">Koleksi Unit Hunian</span>
                  <span className="font-mono tabular-nums text-2xl font-semibold text-[#1C1B18] mt-1.5 block">
                    {units.length} Unit
                  </span>
                  <span className="text-xs text-[#666159] mt-1 block">
                    {overviewMetrics.availableUnits} Tersedia · {overviewMetrics.limitedOrSoldUnits}{' '}
                    Terbatas/Terjual
                  </span>
                </div>

                {isAdminRole ? (
                  <div className="p-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                    <span className="block text-xs text-[#666159]">Prospek Kunjungan</span>
                    <span className="font-mono tabular-nums text-2xl font-semibold text-[#1C1B18] mt-1.5 block">
                      {inquiryStats.total} Pesan
                    </span>
                    <span className="text-xs text-[#666159] mt-1 block">
                      {inquiryStats.baru} Baru · {inquiryStats.survei} Jadwal Survei
                    </span>
                  </div>
                ) : (
                  <div className="p-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                    <span className="block text-xs text-[#666159]">Tur Virtual 360°</span>
                    <span className="font-mono tabular-nums text-2xl font-semibold text-[#1C1B18] mt-1.5 block">
                      {overviewMetrics.totalTourRooms} Ruang
                    </span>
                    <span className="text-xs text-[#666159] mt-1 block">
                      Panorama aktif di {units.length} tipe unit
                    </span>
                  </div>
                )}

                <div className="p-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                  <span className="block text-xs text-[#666159]">Jurnal & Artikel</span>
                  <span className="font-mono tabular-nums text-2xl font-semibold text-[#1C1B18] mt-1.5 block">
                    {articles.length} Artikel
                  </span>
                  <span className="text-xs text-[#666159] mt-1 block">
                    {overviewMetrics.publishedArticles} Terbit · {overviewMetrics.draftArticles} Draf
                  </span>
                </div>

                <div className="p-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                  <span className="block text-xs text-[#666159]">Galeri & Panduan</span>
                  <span className="font-mono tabular-nums text-2xl font-semibold text-[#1C1B18] mt-1.5 block">
                    {galleryItems.length} Foto
                  </span>
                  <span className="text-xs text-[#666159] mt-1 block">
                    {overviewMetrics.publishedFaqs} FAQ Aktif · {mapPoints.length} Titik Peta
                  </span>
                </div>
              </div>

              {/* Quick Actions Bar */}
              <div className="space-y-3">
                <h2 className="font-display text-xl font-semibold text-[#1C1B18]">Aksi Cepat</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={openNewUnitEditor}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-xl hover:bg-[#7D5530] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Unit Baru</span>
                  </button>
                  <button
                    type="button"
                    onClick={openNewArticleEditor}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E3DDD3] text-[#1C1B18] text-xs font-semibold rounded-xl hover:bg-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#9A6B3F]" />
                    <span>Tulis Artikel Baru</span>
                  </button>
                  <button
                    type="button"
                    onClick={openNewGalleryEditor}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E3DDD3] text-[#1C1B18] text-xs font-semibold rounded-xl hover:bg-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-[#9A6B3F]" />
                    <span>Tambah Foto Galeri</span>
                  </button>
                  {isAdminRole && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('inquiries')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E3DDD3] text-[#1C1B18] text-xs font-semibold rounded-xl hover:bg-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Inbox className="w-4 h-4 text-[#9A6B3F]" />
                      <span>Tinjau Prospek ({inquiryStats.baru})</span>
                    </button>
                  )}
                  {isAdminRole && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E3DDD3] text-[#1C1B18] text-xs font-semibold rounded-xl hover:bg-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-[#9A6B3F]" />
                      <span>Pengaturan Situs</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Database Sync Diagnostic Strip */}
              <div className="p-4 bg-white border border-[#E3DDD3] rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1C1B18]">
                    Diagnostik Sinkronisasi Basis Data
                  </p>
                  <p className="mt-1 text-xs font-mono tabular-nums text-[#666159]">
                    Status:{' '}
                    <span
                      className={
                        syncStatus.state === 'synced'
                          ? 'text-[#1E4F2C] font-semibold'
                          : syncStatus.state === 'idle'
                            ? 'text-[#666159] font-semibold'
                            : 'text-[#B42318] font-semibold'
                      }
                    >
                      {syncStatus.state === 'synced'
                        ? 'Tersambung'
                        : syncStatus.state === 'degraded'
                          ? 'Mode Cadangan'
                          : syncStatus.state === 'error'
                            ? 'Gangguan Koneksi'
                            : 'Menunggu Sinkronisasi'}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Kode: {syncStatus.errorCode || 'OK'}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Publik: {syncStatus.publicStatus.errorCode || syncStatus.publicStatus.state}
                    {isAdminRole && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        Admin: {syncStatus.adminStatus.errorCode || syncStatus.adminStatus.state}
                      </>
                    )}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Cek:{' '}
                    {syncStatus.lastCheckedAt
                      ? new Date(syncStatus.lastCheckedAt).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })
                      : '-'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isRetryingSync}
                  onClick={onRetrySync}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F2EFE9] border border-[#E3DDD3] text-[#1C1B18] text-xs font-semibold rounded-xl hover:bg-[#FAF8F4] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  <span>{isRetryingSync ? 'Memeriksa...' : 'Uji Koneksi DB'}</span>
                </button>
              </div>

              {/* Two-Column Operational Overview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Latest Inquiries (Admin) or Units Snapshot (Staff) */}
                <div className="lg:col-span-7 bg-white border border-[#E3DDD3] rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E3DDD3] flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-[#1C1B18]">
                        {isAdminRole
                          ? 'Prospek Kunjungan Terbaru'
                          : 'Ringkasan Ketersediaan Unit'}
                      </h2>
                      <p className="text-xs text-[#666159] mt-0.5">
                        {isAdminRole
                          ? 'Permintaan survei dan konsultasi terbaru dari situs publik.'
                          : 'Daftar harga resmi dan jumlah ruang tur virtual per unit.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab(isAdminRole ? 'inquiries' : 'units')}
                      className="text-xs font-semibold text-[#9A6B3F] hover:text-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Lihat Semua
                    </button>
                  </div>

                  {isAdminRole ? (
                    inquiries.length === 0 ? (
                      <div className="p-8 text-center">
                        <p className="text-sm font-medium text-[#1C1B18]">
                          Belum ada prospek kunjungan masuk
                        </p>
                        <p className="text-xs text-[#666159] mt-1">
                          Pengajuan jadwal kunjungan dari formulir publik akan muncul otomatis di
                          sini.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                              <th className="py-2.5 px-4">Calon Pembeli</th>
                              <th className="py-2.5 px-4">Minat Unit</th>
                              <th className="py-2.5 px-4">Tanggal</th>
                              <th className="py-2.5 px-4">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E3DDD3] text-xs">
                            {inquiries.slice(0, 5).map((inq) => (
                              <tr key={inq.id} className="hover:bg-[#FAF8F4]">
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#1C1B18]">{inq.fullName}</p>
                                  <p className="font-mono text-[11px] text-[#666159]">
                                    {inq.phone}
                                  </p>
                                </td>
                                <td className="py-3 px-4 text-[#1C1B18]">
                                  <p className="font-medium">{inq.interestedUnit}</p>
                                  {inq.preferredDate && (
                                    <p className="font-mono text-[11px] text-[#9A6B3F]">
                                      Survei: {formatDateDdMmmYyyy(inq.preferredDate, inq.preferredDate)}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3 px-4 font-mono tabular-nums text-[#666159] whitespace-nowrap">
                                  {formatFirestoreDate(inq.createdAt)}
                                </td>
                                <td className="py-3 px-4 font-medium text-[#1C1B18] whitespace-nowrap">
                                  {inq.status}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                            <th className="py-2.5 px-4">Unit</th>
                            <th className="py-2.5 px-4">Harga</th>
                            <th className="py-2.5 px-4">Status</th>
                            <th className="py-2.5 px-4 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3DDD3] text-xs">
                          {units.slice(0, 5).map((u) => (
                            <tr key={u.id} className="hover:bg-[#FAF8F4]">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#1C1B18]">{u.name}</p>
                                <p className="text-[11px] text-[#666159]">
                                  {u.cluster} · {u.virtualTourRooms.length} Ruang 360°
                                </p>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-[#1C1B18] whitespace-nowrap">
                                {formatIdr(u.priceIdr)}
                              </td>
                              <td className="py-3 px-4 font-medium text-[#1C1B18] whitespace-nowrap">
                                {u.status}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    unitEditor.openEdit(u);
                                    setActiveTab('units');
                                  }}
                                  className="px-2.5 py-1 bg-[#F2EFE9] hover:bg-[#EAE4D8] rounded-lg font-medium cursor-pointer"
                                >
                                  Edit
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Right Column: Clean Hairline Portal Summary */}
                <div className="lg:col-span-5 bg-white border border-[#E3DDD3] rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E3DDD3]">
                    <h2 className="font-display text-xl font-semibold text-[#1C1B18]">
                      Kelengkapan Konten & Layanan
                    </h2>
                    <p className="text-xs text-[#666159] mt-0.5">
                      Ikhtisar data aktif yang tampil di halaman publik.
                    </p>
                  </div>

                  <div className="divide-y divide-[#E3DDD3] text-xs">
                    <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <span className="text-[#666159]">Unit Tersedia</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                        {overviewMetrics.availableUnits} / {units.length} Unit
                      </span>
                    </div>
                    <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <span className="text-[#666159]">Total Panorama Tur 360°</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                        {overviewMetrics.totalTourRooms} Ruang
                      </span>
                    </div>
                    <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <span className="text-[#666159]">Konsultan Marketing Unit</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                        {(settings.marketingContacts ?? []).length} Kontak
                      </span>
                    </div>
                    <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <span className="text-[#666159]">FAQ Terbit & Titik Peta</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                        {overviewMetrics.publishedFaqs} FAQ · {mapPoints.length} Titik
                      </span>
                    </div>
                    {isAdminRole && (
                      <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                        <span className="text-[#666159]">Akun Tim Pengelola</span>
                        <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                          {allUsers.length} Pengguna
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="px-5 py-4 bg-[#F2EFE9]/60 border-t border-[#E3DDD3] flex items-center justify-between gap-3">
                    <span className="text-xs text-[#666159]">
                      Perubahan tersimpan langsung ke situs.
                    </span>
                    <button
                      type="button"
                      onClick={onExitAdmin}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A6B3F] hover:text-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Lihat Situs</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        {/* TAB 1: INQUIRIES */}
        {activeTab === 'inquiries' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total Pesan Masuk', value: inquiryStats.total },
                { label: 'Menunggu Tindak Lanjut', value: inquiryStats.baru },
                { label: 'Jadwal Survei', value: inquiryStats.survei },
                { label: 'Selesai Ditangani', value: inquiryStats.selesai },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl"
                >
                  <span className="block text-xs text-[#666159]">{stat.label}</span>
                  <span className="font-mono text-2xl font-semibold text-[#1C1B18] mt-1 block">
                    {stat.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['Semua', 'Baru', 'Dihubungi', 'Jadwal Survei', 'Selesai'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setInquiryFilter(st)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    inquiryFilter === st
                      ? 'bg-[#1C1B18] text-white border-[#1C1B18]'
                      : 'bg-white text-[#666159] border-[#E3DDD3]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {filteredInquiries.length === 0 ? (
              <div className="p-10 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl text-center">
                <p className="text-sm font-medium text-[#1C1B18]">
                  Belum ada pesan kontak pada status {inquiryFilter}.
                </p>
                <p className="text-xs text-[#666159] mt-1">
                  Setiap pengisian formulir kontak cepat oleh pengunjung akan muncul otomatis di
                  sini.
                </p>
              </div>
            ) : (
              <div className="bg-white border border-[#E3DDD3] rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                      <th className="py-3 px-4">Calon Pembeli</th>
                      <th className="py-3 px-4">Kontak</th>
                      <th className="py-3 px-4">Minat Unit</th>
                      <th className="py-3 px-4">Tanggal</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3DDD3] text-xs">
                    {filteredInquiries.map((inq) => (
                      <tr key={inq.id} className="hover:bg-[#FAF8F4]">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#1C1B18]">{inq.fullName}</p>
                          <p className="text-[#666159] mt-0.5 max-w-xs line-clamp-2">
                            {inq.message}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono">
                          <p className="text-[#1C1B18]">{inq.phone}</p>
                          <p className="text-[#666159]">{inq.email}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-[#1C1B18]">{inq.interestedUnit}</p>
                          {inq.preferredDate && (
                            <p className="font-mono text-[11px] text-[#9A6B3F] mt-0.5">
                              Survei: {formatDateDdMmmYyyy(inq.preferredDate, inq.preferredDate)}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[#666159] whitespace-nowrap">
                          {formatFirestoreDate(inq.createdAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            aria-label={`Ubah status ${inq.fullName}`}
                            disabled={isBusy}
                            value={inq.status}
                            onChange={async (e) => {
                              setIsBusy(true);
                              try {
                                await updateInquiryStatus(
                                  inq.id,
                                  e.target.value as InquiryStatus,
                                );
                                notify('ok', `Status prospek ${inq.fullName} diperbarui.`);
                              } catch (err) {
                                notify(
                                  'err',
                                  err instanceof Error ? err.message : 'Gagal memperbarui status.',
                                );
                              } finally {
                                setIsBusy(false);
                              }
                            }}
                            className="px-2.5 py-1.5 bg-[#FAF8F4] border border-[#E3DDD3] rounded-lg text-xs font-medium disabled:opacity-50"
                          >
                            {(['Baru', 'Dihubungi', 'Jadwal Survei', 'Selesai'] as const).map(
                              (opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ),
                            )}
                          </select>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setPendingDelete({
                                title: 'Hapus Pesan Prospek?',
                                itemName: `${inq.fullName} · ${inq.interestedUnit}`,
                                description:
                                  'Data pesan prospek dan catatan ketertarikan kunjungan ini akan dihapus permanen.',
                                onConfirm: async () => {
                                  try {
                                    await deleteInquiry(inq.id);
                                    notify('ok', `Data pesan dari ${inq.fullName} berhasil dihapus.`);
                                  } catch (err) {
                                    notify(
                                      'err',
                                      err instanceof Error ? err.message : 'Gagal menghapus pesan.',
                                    );
                                  }
                                },
                              })
                            }
                            aria-label="Hapus pesan"
                            className="p-2 text-[#B42318] hover:bg-[#FCECEB] rounded-lg disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: UNITS & 360 TOUR */}
        {activeTab === 'units' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#666159]">
                Kelola tipe unit, harga, ketersediaan, serta daftar ruangan panorama 360° per unit.
              </p>
              <button
                type="button"
                onClick={openNewUnitEditor}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Unit Baru</span>
              </button>
            </div>

            {/* Quick Availability Status Visibility Banner */}
            <div className="p-4 bg-white border border-[#E3DDD3] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    settingsForm.showUnitAvailability !== false ? 'bg-[#2E6F40]' : 'bg-[#B4690E]'
                  }`}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#1C1B18]">
                      Status Ketersediaan Unit di Halaman Publik
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        settingsForm.showUnitAvailability !== false
                          ? 'bg-[#E9F3EC] text-[#1E4F2C]'
                          : 'bg-[#FCECEB] text-[#B42318]'
                      }`}
                    >
                      {settingsForm.showUnitAvailability !== false ? 'Tampil (On)' : 'Tersembunyi (Off)'}
                    </span>
                  </div>
                  <span className="block text-[11px] text-[#666159] mt-0.5">
                    {settingsForm.showUnitAvailability !== false
                      ? "Status 'Tersedia', 'Terbatas', dan 'Terjual' aktif di kartu, modal, dan filter katalog publik."
                      : 'Status unit disembunyikan dari pengunjung publik di seluruh halaman katalog dan formulir.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  const nextVal = settingsForm.showUnitAvailability === false;
                  const updated: SiteSettings = {
                    ...settingsForm,
                    showUnitAvailability: nextVal,
                  };
                  setSettingsForm(updated);
                  setIsBusy(true);
                  try {
                    const saved = await saveSiteSettings(updated);
                    const normalizedSaved = normalizeSettingsForForm(saved);
                    setSettingsForm(normalizedSaved);
                    setLastSyncedSettingsJson(JSON.stringify(normalizedSaved));
                    notify(
                      'ok',
                      `Status ketersediaan unit di publik sekarang: ${
                        nextVal ? 'Tampil (On)' : 'Tersembunyi (Off)'
                      }.`,
                    );
                  } catch (err) {
                    notify(
                      'err',
                      err instanceof Error ? err.message : 'Gagal memperbarui status ketersediaan.',
                    );
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                  settingsForm.showUnitAvailability !== false
                    ? 'bg-[#FAF8F4] text-[#1C1B18] border-[#D6CFC4] hover:bg-[#EAE4D8]'
                    : 'bg-[#1C1B18] text-white border-[#1C1B18] hover:bg-[#33302B]'
                }`}
              >
                <span>
                  {settingsForm.showUnitAvailability !== false
                    ? 'Ubah ke Tersembunyi (Off)'
                    : 'Ubah ke Tampil (On)'}
                </span>
              </button>
            </div>

            {/* Unit Editor Form */}
            {editingUnit && (
              <div className="bg-white border border-[#9A6B3F] rounded-2xl p-6 space-y-6">
                <div className="flex items-center justify-between pb-4 border-b border-[#E3DDD3]">
                  <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                    {isNewUnit ? 'Tambah Unit Perumahan' : `Edit Unit: ${editingUnit.name}`}
                  </h2>
                  <button
                    type="button"
                    onClick={() => unitEditor.close()}
                    className="text-xs font-medium text-[#666159] hover:text-[#1C1B18] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>

                {unitEditor.hasRemoteUpdate && (
                  <div className="p-3.5 bg-[#FFF8EB] border border-[#E7C68E] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6B4A12]">
                    <span>
                      Data unit ini telah diperbarui di server saat Anda mengedit. Simpan untuk
                      menimpa atau muat versi terbaru.
                    </span>
                    <button
                      type="button"
                      onClick={() => unitEditor.acceptRemoteUpdate()}
                      className="px-3 py-1.5 bg-white border border-[#D8B474] rounded-lg font-semibold text-[#1C1B18] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Muat Data Terbaru
                    </button>
                  </div>
                )}

                {unitEditor.wasDeletedRemotely && (
                  <div className="p-3.5 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#B42318]">
                    <span>
                      Unit ini telah dihapus dari database di sesi lain. Anda dapat menyimpannya
                      kembali sebagai unit baru atau menutup editor.
                    </span>
                    <button
                      type="button"
                      onClick={() => unitEditor.switchToCreateCopy()}
                      className="px-3 py-1.5 bg-white border border-[#F2C6C2] rounded-lg font-semibold text-[#B42318] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Simpan sebagai Unit Baru
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Nama Unit *</label>
                    <input
                      type="text"
                      value={editingUnit.name}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, name: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Klaster *</label>
                    <input
                      type="text"
                      value={editingUnit.cluster}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, cluster: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Label Tipe *</label>
                    <input
                      type="text"
                      value={editingUnit.typeLabel}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, typeLabel: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Harga (IDR) *</label>
                    <NominalInput
                      ariaLabel="Harga unit dalam Rupiah"
                      value={editingUnit.priceIdr}
                      onChange={(nextPrice) =>
                        setEditingUnit({ ...editingUnit, priceIdr: nextPrice })
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Luas Tanah (m²)</label>
                    <input
                      type="number"
                      min={0}
                      value={editingUnit.landAreaSqm}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, landAreaSqm: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Luas Bangunan (m²)</label>
                    <input
                      type="number"
                      min={0}
                      value={editingUnit.buildingAreaSqm}
                      onChange={(e) =>
                        setEditingUnit({
                          ...editingUnit,
                          buildingAreaSqm: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Kamar Tidur</label>
                    <input
                      type="number"
                      min={0}
                      value={editingUnit.bedrooms}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, bedrooms: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Kamar Mandi</label>
                    <input
                      type="number"
                      min={0}
                      value={editingUnit.bathrooms}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, bathrooms: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Kapasitas Carport (Mobil)</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={editingUnit.carports}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, carports: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Status Ketersediaan</label>
                    <select
                      value={editingUnit.status}
                      onChange={(e) =>
                        setEditingUnit({ ...editingUnit, status: e.target.value as UnitStatus })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="Tersedia">Tersedia</option>
                      <option value="Terbatas">Terbatas</option>
                      <option value="Terjual">Terjual</option>
                    </select>
                  </div>
                  <div className="md:col-span-2 flex items-end pb-1">
                    <label className="inline-flex items-center gap-2.5 px-3.5 py-2 bg-[#FAF8F4] border border-[#E3DDD3] rounded-lg text-xs font-medium text-[#1C1B18] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(editingUnit.featured)}
                        onChange={(e) =>
                          setEditingUnit({ ...editingUnit, featured: e.target.checked })
                        }
                        className="accent-[#9A6B3F] w-4 h-4 rounded"
                      />
                      <span>Tampilkan sebagai Unit Unggulan di halaman utama</span>
                    </label>
                  </div>
                </div>

                <AdminImageField
                  label="Foto Utama Unit"
                  value={editingUnit.heroImage}
                  onChange={(nextUrl) => setEditingUnit({ ...editingUnit, heroImage: nextUrl })}
                  fallbackUrl={IMG_UNIT_ARSA}
                  helperText="Otomatis dioptimalkan ke WebP/JPEG ringan sebelum disimpan."
                  onProcessingChange={handleImageProcessing}
                  onFeedback={notify}
                />

                {/* Unit Gallery Photos Manager */}
                <div className="pt-4 border-t border-[#E3DDD3] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-[#9A6B3F]" />
                      <h3 className="text-sm font-semibold text-[#1C1B18]">
                        Galeri Foto Detail Unit ({editingUnit.galleryImages.length})
                      </h3>
                    </div>
                    {editingUnit.galleryImages.length < 16 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUnit({
                            ...editingUnit,
                            galleryImages: [...editingUnit.galleryImages, IMG_UNIT_ARSA],
                          })
                        }
                        className="px-3 py-1.5 text-xs font-semibold bg-[#F2EFE9] border border-[#E3DDD3] rounded-lg hover:bg-[#EAE4D8] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        + Tambah Foto Unit
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {editingUnit.galleryImages.map((imgUrl, gIdx) => (
                      <div
                        key={`unit-gal-${gIdx}`}
                        className="p-3 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-[#666159]">
                            Foto Galeri #{gIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = editingUnit.galleryImages.filter(
                                (_, idx) => idx !== gIdx,
                              );
                              setEditingUnit({ ...editingUnit, galleryImages: next });
                            }}
                            aria-label={`Hapus foto galeri ${gIdx + 1}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#B42318] hover:bg-[#FCECEB] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                        <AdminImageField
                          label={`Slot Galeri #${gIdx + 1}`}
                          value={imgUrl}
                          compact
                          fallbackUrl={IMG_UNIT_ARSA}
                          onChange={(nextUrl) => {
                            const next = [...editingUnit.galleryImages];
                            next[gIdx] = nextUrl;
                            setEditingUnit({ ...editingUnit, galleryImages: next });
                          }}
                          onProcessingChange={handleImageProcessing}
                          onFeedback={notify}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">
                    Deskripsi Arsitektur{' '}
                    <span className="text-[#666159] font-normal">(Opsional)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={editingUnit.description ?? ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, description: e.target.value })
                    }
                    placeholder="Tambahkan deskripsi arsitektur unit (opsional — kosongkan jika tidak diperlukan)..."
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>

                {/* Unit Highlights / Technical Specifications Editor */}
                <div className="pt-4 border-t border-[#E3DDD3] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1C1B18]">
                        Keunggulan & Spesifikasi Teknis ({editingUnit.highlights.length})
                      </h3>
                      <p className="text-[11px] text-[#666159]">
                        Tampil sebagai daftar poin bernomor pada modal detail unit publik.
                      </p>
                    </div>
                    {editingUnit.highlights.length < 24 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUnit({
                            ...editingUnit,
                            highlights: [...editingUnit.highlights, ''],
                          })
                        }
                        className="px-3 py-1.5 text-xs font-semibold bg-[#F2EFE9] border border-[#E3DDD3] rounded-lg hover:bg-[#EAE4D8] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        + Tambah Keunggulan
                      </button>
                    )}
                  </div>

                  {editingUnit.highlights.length === 0 ? (
                    <p className="text-xs text-[#666159] italic">
                      Belum ada poin keunggulan ditambahkan. Bagian ini akan disembunyikan otomatis
                      di halaman publik jika kosong.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {editingUnit.highlights.map((hl, hIdx) => (
                        <div key={`hl-${hIdx}`} className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-xs text-[#9A6B3F] w-6 shrink-0">
                            {String(hIdx + 1).padStart(2, '0')}.
                          </span>
                          <input
                            type="text"
                            value={hl}
                            placeholder="Contoh: Sertifikat Hak Milik (SHM) terpecah per kavling"
                            onChange={(e) => {
                              const next = [...editingUnit.highlights];
                              next[hIdx] = e.target.value;
                              setEditingUnit({ ...editingUnit, highlights: next });
                            }}
                            className="flex-1 px-3 py-1.5 text-xs border border-[#E3DDD3] rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={hIdx === 0}
                            aria-label={`Naikkan keunggulan ${hIdx + 1}`}
                            onClick={() => {
                              const next = [...editingUnit.highlights];
                              const [moved] = next.splice(hIdx, 1);
                              next.splice(hIdx - 1, 0, moved);
                              setEditingUnit({ ...editingUnit, highlights: next });
                            }}
                            className="p-1.5 border border-[#E3DDD3] rounded-lg text-[#666159] hover:text-[#1C1B18] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={hIdx === editingUnit.highlights.length - 1}
                            aria-label={`Turunkan keunggulan ${hIdx + 1}`}
                            onClick={() => {
                              const next = [...editingUnit.highlights];
                              const [moved] = next.splice(hIdx, 1);
                              next.splice(hIdx + 1, 0, moved);
                              setEditingUnit({ ...editingUnit, highlights: next });
                            }}
                            className="p-1.5 border border-[#E3DDD3] rounded-lg text-[#666159] hover:text-[#1C1B18] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus keunggulan ${hIdx + 1}`}
                            onClick={() => {
                              const next = editingUnit.highlights.filter((_, i) => i !== hIdx);
                              setEditingUnit({ ...editingUnit, highlights: next });
                            }}
                            className="p-1.5 text-[#B42318] hover:bg-[#FCECEB] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 360 Virtual Tour Rooms Builder */}
                <div className="pt-4 border-t border-[#E3DDD3] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Compass className="w-4 h-4 text-[#9A6B3F]" />
                      <h3 className="text-sm font-semibold text-[#1C1B18]">
                        Daftar Ruangan Tur Virtual 360° ({editingUnit.virtualTourRooms.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const newRoom: VirtualTourRoom = {
                          roomId: `room-${Date.now()}`,
                          roomName: `Ruangan ${editingUnit.virtualTourRooms.length + 1}`,
                          panoramaUrl: IMG_PANO_KITCHEN,
                          description: 'Deskripsi sudut pandang ruangan 360 derajat.',
                          initialYawDeg: 0,
                          hotspots: [],
                        };
                        setEditingUnit({
                          ...editingUnit,
                          virtualTourRooms: [...editingUnit.virtualTourRooms, newRoom],
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#F2EFE9] border border-[#E3DDD3] rounded-lg hover:bg-[#EAE4D8] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      + Tambah Ruangan 360°
                    </button>
                  </div>

                  <div className="space-y-3">
                    {editingUnit.virtualTourRooms.map((room, rIdx) => {
                      const otherRooms = editingUnit.virtualTourRooms.filter(
                        (other) => other.roomId !== room.roomId,
                      );
                      return (
                        <div
                          key={room.roomId}
                          className="p-4 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl space-y-3"
                        >
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                            <div className="md:col-span-5">
                              <label className="block text-[11px] text-[#666159] mb-1">
                                Nama Ruangan
                              </label>
                              <input
                                type="text"
                                value={room.roomName}
                                onChange={(e) => {
                                  const next = [...editingUnit.virtualTourRooms];
                                  next[rIdx] = { ...room, roomName: e.target.value };
                                  setEditingUnit({ ...editingUnit, virtualTourRooms: next });
                                }}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E3DDD3] rounded-lg"
                              />
                            </div>
                            <div className="md:col-span-4">
                              <label className="block text-[11px] text-[#666159] mb-1">
                                Deskripsi Sudut Pandang
                              </label>
                              <input
                                type="text"
                                value={room.description}
                                onChange={(e) => {
                                  const next = [...editingUnit.virtualTourRooms];
                                  next[rIdx] = { ...room, description: e.target.value };
                                  setEditingUnit({ ...editingUnit, virtualTourRooms: next });
                                }}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E3DDD3] rounded-lg"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="block text-[11px] text-[#666159] mb-1">
                                Arah Awal (°)
                              </label>
                              <input
                                type="number"
                                value={room.initialYawDeg}
                                onChange={(e) => {
                                  const next = [...editingUnit.virtualTourRooms];
                                  next[rIdx] = { ...room, initialYawDeg: Number(e.target.value) };
                                  setEditingUnit({ ...editingUnit, virtualTourRooms: next });
                                }}
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg"
                              />
                            </div>
                            <div className="md:col-span-1 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  const removedId = room.roomId;
                                  const next = editingUnit.virtualTourRooms
                                    .filter((_, idx) => idx !== rIdx)
                                    .map((r) => ({
                                      ...r,
                                      hotspots: r.hotspots.filter(
                                        (h) => h.targetRoomId !== removedId,
                                      ),
                                    }));
                                  setEditingUnit({ ...editingUnit, virtualTourRooms: next });
                                }}
                                aria-label="Hapus ruangan"
                                className="p-2 text-[#B42318] hover:bg-[#FCECEB] rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <AdminImageField
                            label={`Tekstur Panorama 360° — ${room.roomName || `Ruangan ${rIdx + 1}`}`}
                            value={room.panoramaUrl}
                            profile="panorama"
                            compact
                            fallbackUrl={IMG_PANO_LIVING}
                            helperText="Disarankan gambar panorama rasio 2:1 (otomatis dikompresi maks. 1600px)."
                            onChange={(nextUrl) => {
                              const next = [...editingUnit.virtualTourRooms];
                              next[rIdx] = { ...room, panoramaUrl: nextUrl };
                              setEditingUnit({ ...editingUnit, virtualTourRooms: next });
                            }}
                            onProcessingChange={handleImageProcessing}
                            onFeedback={notify}
                          />

                          {/* Room Navigation Hotspots */}
                          <div className="pt-2 border-t border-[#E3DDD3] space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-[#666159]">
                                Titik Navigasi Antar-Ruang ({room.hotspots.length})
                              </span>
                              {otherRooms.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const target = otherRooms[0];
                                    const nextHs: TourHotspot = {
                                      id: `hs-${Date.now()}-${room.hotspots.length + 1}`,
                                      label: `Ke ${target.roomName}`,
                                      targetRoomId: target.roomId,
                                      yawDeg: 0,
                                      pitchDeg: -8,
                                    };
                                    const nextRooms = [...editingUnit.virtualTourRooms];
                                    nextRooms[rIdx] = {
                                      ...room,
                                      hotspots: [...room.hotspots, nextHs],
                                    };
                                    setEditingUnit({ ...editingUnit, virtualTourRooms: nextRooms });
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#E3DDD3] rounded-md hover:bg-[#F2EFE9] cursor-pointer"
                                >
                                  + Tambah Hotspot
                                </button>
                              )}
                            </div>

                            {otherRooms.length === 0 ? (
                              <p className="text-[11px] text-[#8B857B]">
                                Tambahkan minimal 2 ruangan untuk menautkan navigasi hotspot.
                              </p>
                            ) : (
                              room.hotspots.length > 0 && (
                                <div className="space-y-2">
                                  {room.hotspots.map((hs, hsIdx) => (
                                    <div
                                      key={hs.id}
                                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border border-[#E3DDD3]"
                                    >
                                      <input
                                        type="text"
                                        value={hs.label}
                                        placeholder="Label arah"
                                        onChange={(e) => {
                                          const nextRooms = [...editingUnit.virtualTourRooms];
                                          const nextHs = [...room.hotspots];
                                          nextHs[hsIdx] = { ...hs, label: e.target.value };
                                          nextRooms[rIdx] = { ...room, hotspots: nextHs };
                                          setEditingUnit({
                                            ...editingUnit,
                                            virtualTourRooms: nextRooms,
                                          });
                                        }}
                                        className="sm:col-span-4 px-2 py-1 text-xs border border-[#E3DDD3] rounded"
                                      />
                                      <select
                                        aria-label="Ruangan tujuan hotspot"
                                        value={hs.targetRoomId}
                                        onChange={(e) => {
                                          const nextRooms = [...editingUnit.virtualTourRooms];
                                          const nextHs = [...room.hotspots];
                                          nextHs[hsIdx] = { ...hs, targetRoomId: e.target.value };
                                          nextRooms[rIdx] = { ...room, hotspots: nextHs };
                                          setEditingUnit({
                                            ...editingUnit,
                                            virtualTourRooms: nextRooms,
                                          });
                                        }}
                                        className="sm:col-span-4 px-2 py-1 text-xs border border-[#E3DDD3] rounded"
                                      >
                                        {otherRooms.map((opt) => (
                                          <option key={opt.roomId} value={opt.roomId}>
                                            → {opt.roomName}
                                          </option>
                                        ))}
                                      </select>
                                      <input
                                        type="number"
                                        min={-180}
                                        max={180}
                                        title="Yaw (°)"
                                        placeholder="Yaw"
                                        value={hs.yawDeg}
                                        onChange={(e) => {
                                          const nextRooms = [...editingUnit.virtualTourRooms];
                                          const nextHs = [...room.hotspots];
                                          nextHs[hsIdx] = { ...hs, yawDeg: Number(e.target.value) };
                                          nextRooms[rIdx] = { ...room, hotspots: nextHs };
                                          setEditingUnit({
                                            ...editingUnit,
                                            virtualTourRooms: nextRooms,
                                          });
                                        }}
                                        className="sm:col-span-1 px-2 py-1 text-xs font-mono border border-[#E3DDD3] rounded"
                                      />
                                      <input
                                        type="number"
                                        min={-60}
                                        max={60}
                                        title="Pitch (°)"
                                        placeholder="Pitch"
                                        value={hs.pitchDeg}
                                        onChange={(e) => {
                                          const nextRooms = [...editingUnit.virtualTourRooms];
                                          const nextHs = [...room.hotspots];
                                          nextHs[hsIdx] = {
                                            ...hs,
                                            pitchDeg: Number(e.target.value),
                                          };
                                          nextRooms[rIdx] = { ...room, hotspots: nextHs };
                                          setEditingUnit({
                                            ...editingUnit,
                                            virtualTourRooms: nextRooms,
                                          });
                                        }}
                                        className="sm:col-span-2 px-2 py-1 text-xs font-mono border border-[#E3DDD3] rounded"
                                      />
                                      <div className="sm:col-span-1 text-right">
                                        <button
                                          type="button"
                                          aria-label="Hapus hotspot"
                                          onClick={() => {
                                            const nextRooms = [...editingUnit.virtualTourRooms];
                                            nextRooms[rIdx] = {
                                              ...room,
                                              hotspots: room.hotspots.filter(
                                                (_, idx) => idx !== hsIdx,
                                              ),
                                            };
                                            setEditingUnit({
                                              ...editingUnit,
                                              virtualTourRooms: nextRooms,
                                            });
                                          }}
                                          className="p-1 text-[#B42318] hover:bg-[#FCECEB] rounded cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {(() => {
                  const unitBytes = estimateUnitPayloadBytes(editingUnit);
                  const isNearLimit = unitBytes > MAX_FIRESTORE_DOC_BYTES * 0.85;
                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E3DDD3]">
                      <p
                        className={`text-[11px] font-mono tabular-nums ${
                          unitBytes > MAX_FIRESTORE_DOC_BYTES
                            ? 'text-[#B42318] font-semibold'
                            : isNearLimit
                              ? 'text-[#B4690E]'
                              : 'text-[#666159]'
                        }`}
                      >
                        Estimasi ukuran payload data: {formatBytesLabel(unitBytes)} /{' '}
                        {formatBytesLabel(MAX_FIRESTORE_DOC_BYTES)}
                      </p>
                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => unitEditor.close()}
                          className="px-4 py-2 text-xs font-semibold bg-[#F2EFE9] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || isImageProcessing}
                          onClick={async () => {
                            if (
                              editingUnit.name.trim().length < 2 ||
                              editingUnit.cluster.trim().length < 2 ||
                              editingUnit.typeLabel.trim().length < 2
                            ) {
                              notify(
                                'err',
                                'Nama unit, klaster, dan label tipe wajib diisi (minimal 2 karakter).',
                              );
                              return;
                            }
                            if (
                              !Number.isFinite(editingUnit.priceIdr) ||
                              editingUnit.priceIdr < 0 ||
                              !Number.isFinite(editingUnit.carports) ||
                              editingUnit.carports < 0
                            ) {
                              notify('err', 'Harga unit dan kapasitas carport harus bernilai valid.');
                              return;
                            }
                            const cleanedUnit: Unit = {
                              ...editingUnit,
                              highlights: editingUnit.highlights
                                .map((h) => h.trim())
                                .filter((h) => h.length > 0),
                            };
                            setIsBusy(true);
                            try {
                              const saved = await saveUnit(cleanedUnit, isNewUnit);
                              notify(
                                'ok',
                                isNewUnit
                                  ? `Unit ${saved.name} berhasil ditambahkan.`
                                  : `Perubahan unit ${saved.name} berhasil disimpan.`,
                              );
                              unitEditor.close();
                            } catch (err) {
                              notify(
                                'err',
                                err instanceof Error ? err.message : 'Gagal menyimpan unit.',
                              );
                            } finally {
                              setIsBusy(false);
                            }
                          }}
                          className="px-5 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg hover:bg-[#7D5530] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isImageProcessing ? 'Mengoptimalkan Gambar...' : 'Simpan Unit'}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Units Table */}
            <div className="bg-white border border-[#E3DDD3] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                    <th className="py-3 px-4">Unit</th>
                    <th className="py-3 px-4">Klaster & Tipe</th>
                    <th className="py-3 px-4">Harga</th>
                    <th className="py-3 px-4">Ruang 360°</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3DDD3] text-xs">
                  {units.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 flex items-center gap-3">
                        <div className="w-12 h-9 rounded-lg overflow-hidden bg-[#F2EFE9] shrink-0">
                          <ResilientImage src={u.heroImage} alt={u.name} />
                        </div>
                        <span className="font-semibold text-[#1C1B18]">{u.name}</span>
                      </td>
                      <td className="py-3 px-4 text-[#666159]">
                        {u.cluster} · <span className="font-mono">{u.typeLabel}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#1C1B18]">
                        {formatIdr(u.priceIdr)}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#666159]">
                        {u.virtualTourRooms.length} Ruang
                      </td>
                      <td className="py-3 px-4 font-medium">{u.status}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => unitEditor.openEdit(u)}
                          className="px-3 py-1.5 bg-[#F2EFE9] hover:bg-[#EAE4D8] rounded-lg font-medium cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setPendingDelete({
                              title: 'Hapus Unit Hunian?',
                              itemName: `${u.name} (${u.cluster})`,
                              description:
                                'Seluruh data unit, foto galeri unit, dan daftar ruangan tur 360° terkait akan dihapus permanen.',
                              onConfirm: async () => {
                                try {
                                  await deleteUnit(u.id);
                                  if (editingUnit?.id === u.id) {
                                    setEditingUnit(null);
                                  }
                                  notify('ok', `Unit ${u.name} berhasil dihapus.`);
                                } catch (err) {
                                  notify(
                                    'err',
                                    err instanceof Error ? err.message : 'Gagal menghapus unit.',
                                  );
                                }
                              },
                            })
                          }
                          className="p-1.5 text-[#B42318] hover:bg-[#FCECEB] rounded-lg disabled:opacity-50 cursor-pointer inline-flex align-middle"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: GALLERY */}
        {activeTab === 'gallery' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#666159]">
                Atur foto arsitektur, interior, fasilitas clubhouse, dan dokumentasi progres.
              </p>
              <button
                type="button"
                onClick={openNewGalleryEditor}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Foto Galeri</span>
              </button>
            </div>

            {editingGallery && (
              <div className="bg-white border border-[#9A6B3F] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold">
                  {isNewGallery ? 'Tambah Item Galeri' : `Edit Foto: ${editingGallery.title}`}
                </h2>
                {galleryEditor.hasRemoteUpdate && (
                  <div className="p-3.5 bg-[#FFF8EB] border border-[#E7C68E] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6B4A12]">
                    <span>
                      Foto galeri ini diperbarui di server saat Anda mengedit. Simpan untuk menimpa
                      atau muat versi terbaru.
                    </span>
                    <button
                      type="button"
                      onClick={() => galleryEditor.acceptRemoteUpdate()}
                      className="px-3 py-1.5 bg-white border border-[#D8B474] rounded-lg font-semibold text-[#1C1B18] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Muat Data Terbaru
                    </button>
                  </div>
                )}
                {galleryEditor.wasDeletedRemotely && (
                  <div className="p-3.5 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#B42318]">
                    <span>
                      Item galeri ini telah dihapus di server. Simpan sebagai entri baru atau tutup
                      editor.
                    </span>
                    <button
                      type="button"
                      onClick={() => galleryEditor.switchToCreateCopy()}
                      className="px-3 py-1.5 bg-white border border-[#F2C6C2] rounded-lg font-semibold text-[#B42318] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Simpan sebagai Foto Baru
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Judul Foto *</label>
                    <input
                      type="text"
                      value={editingGallery.title}
                      onChange={(e) =>
                        setEditingGallery({ ...editingGallery, title: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Kategori</label>
                    <select
                      value={editingGallery.category}
                      onChange={(e) =>
                        setEditingGallery({
                          ...editingGallery,
                          category: e.target.value as GalleryCategory,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="Eksterior">Eksterior</option>
                      <option value="Interior">Interior</option>
                      <option value="Fasilitas">Fasilitas</option>
                      <option value="Progres">Progres</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Urutan Tampil</label>
                    <input
                      type="number"
                      value={editingGallery.order}
                      onChange={(e) =>
                        setEditingGallery({ ...editingGallery, order: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                </div>
                <AdminImageField
                  label="Foto Galeri Kawasan *"
                  value={editingGallery.imageUrl}
                  fallbackUrl={IMG_CLUBHOUSE}
                  helperText="Unggah foto arsitektur, interior, fasilitas, atau progres dari perangkat maupun URL."
                  onChange={(nextUrl) =>
                    setEditingGallery({ ...editingGallery, imageUrl: nextUrl })
                  }
                  onProcessingChange={handleImageProcessing}
                  onFeedback={notify}
                />
                <div>
                  <label className="block text-xs font-medium mb-1">Keterangan Foto *</label>
                  <input
                    type="text"
                    value={editingGallery.caption}
                    onChange={(e) =>
                      setEditingGallery({ ...editingGallery, caption: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => galleryEditor.close()}
                    className="px-4 py-2 text-xs font-semibold bg-[#F2EFE9] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || isImageProcessing}
                    onClick={async () => {
                      if (!editingGallery.title.trim() || !editingGallery.caption.trim()) {
                        notify('err', 'Judul dan keterangan wajib diisi.');
                        return;
                      }
                      setIsBusy(true);
                      try {
                        await saveGalleryItem(editingGallery, isNewGallery);
                        notify(
                          'ok',
                          isNewGallery
                            ? `Foto "${editingGallery.title}" berhasil ditambahkan ke galeri.`
                            : `Perubahan item galeri "${editingGallery.title}" berhasil disimpan.`,
                        );
                        galleryEditor.close();
                      } catch (err) {
                        notify('err', err instanceof Error ? err.message : 'Gagal menyimpan.');
                      } finally {
                        setIsBusy(false);
                      }
                    }}
                    className="px-5 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg hover:bg-[#7D5530] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isImageProcessing ? 'Mengoptimalkan Gambar...' : 'Simpan Galeri'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {galleryItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-[#E3DDD3] rounded-2xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] bg-[#EFECE6]">
                      <ResilientImage src={item.imageUrl} alt={item.title} />
                    </div>
                    <div className="p-4">
                      <p className="text-[11px] font-mono text-[#9A6B3F]">
                        {item.category} · Urutan #{item.order}
                      </p>
                      <h3 className="font-semibold text-sm text-[#1C1B18] mt-1">{item.title}</h3>
                      <p className="text-xs text-[#666159] mt-1 line-clamp-2">{item.caption}</p>
                    </div>
                  </div>
                  <div className="px-4 pb-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => galleryEditor.openEdit(item)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#F2EFE9] rounded-lg cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setPendingDelete({
                          title: 'Hapus Foto Galeri?',
                          itemName: item.title,
                          description:
                            'Foto ini akan dihapus dari daftar galeri visual kawasan di halaman publik.',
                          onConfirm: async () => {
                            try {
                              await deleteGalleryItem(item.id);
                              if (editingGallery?.id === item.id) {
                                galleryEditor.close();
                              }
                              notify('ok', `Foto galeri "${item.title}" berhasil dihapus.`);
                            } catch (err) {
                              notify(
                                'err',
                                err instanceof Error ? err.message : 'Gagal menghapus foto galeri.',
                              );
                            }
                          },
                        })
                      }
                      className="p-1.5 text-[#B42318] hover:bg-[#FCECEB] rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BLOG & ARTIKEL */}
        {activeTab === 'articles' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#666159]">
                Publikasikan pembaruan konstruksi kawasan dan artikel edukasi properti.
              </p>
              <button
                type="button"
                onClick={openNewArticleEditor}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tulis Artikel Baru</span>
              </button>
            </div>

            {editingArticle && (
              <div className="bg-white border border-[#9A6B3F] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold">
                  {isNewArticle ? 'Artikel Baru' : `Edit Artikel: ${editingArticle.title}`}
                </h2>
                {articleEditor.hasRemoteUpdate && (
                  <div className="p-3.5 bg-[#FFF8EB] border border-[#E7C68E] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6B4A12]">
                    <span>
                      Artikel ini diperbarui di server saat Anda mengedit. Simpan untuk menimpa atau
                      muat versi terbaru.
                    </span>
                    <button
                      type="button"
                      onClick={() => articleEditor.acceptRemoteUpdate()}
                      className="px-3 py-1.5 bg-white border border-[#D8B474] rounded-lg font-semibold text-[#1C1B18] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Muat Data Terbaru
                    </button>
                  </div>
                )}
                {articleEditor.wasDeletedRemotely && (
                  <div className="p-3.5 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#B42318]">
                    <span>
                      Artikel ini telah dihapus di server. Simpan sebagai artikel baru atau tutup
                      editor.
                    </span>
                    <button
                      type="button"
                      onClick={() => articleEditor.switchToCreateCopy()}
                      className="px-3 py-1.5 bg-white border border-[#F2C6C2] rounded-lg font-semibold text-[#B42318] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Simpan sebagai Artikel Baru
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium mb-1">Judul Artikel *</label>
                    <input
                      type="text"
                      value={editingArticle.title}
                      onChange={(e) =>
                        setEditingArticle({ ...editingArticle, title: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Kategori</label>
                    <select
                      value={editingArticle.category}
                      onChange={(e) =>
                        setEditingArticle({
                          ...editingArticle,
                          category: e.target.value as ArticleCategory,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="Pembaruan Proyek">Pembaruan Proyek</option>
                      <option value="Edukasi Properti">Edukasi Properti</option>
                      <option value="Tips KPR & Legalitas">Tips KPR & Legalitas</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Penulis</label>
                    <input
                      type="text"
                      value={editingArticle.authorName}
                      onChange={(e) =>
                        setEditingArticle({ ...editingArticle, authorName: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Estimasi Baca (Menit)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={editingArticle.readTimeMinutes}
                      onChange={(e) =>
                        setEditingArticle({
                          ...editingArticle,
                          readTimeMinutes: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Status Terbit</label>
                    <select
                      value={editingArticle.published ? 'published' : 'draft'}
                      onChange={(e) =>
                        setEditingArticle({
                          ...editingArticle,
                          published: e.target.value === 'published',
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="published">Terbit (Tampil di Publik)</option>
                      <option value="draft">Draf (Disimpan Internal)</option>
                    </select>
                  </div>
                </div>

                <AdminImageField
                  label="Gambar Sampul Artikel"
                  value={editingArticle.coverImage}
                  fallbackUrl={IMG_CLUBHOUSE}
                  helperText="Pilih foto dari perangkat, pustaka aset bawaan, atau tempel URL gambar eksternal."
                  onChange={(nextUrl) =>
                    setEditingArticle({ ...editingArticle, coverImage: nextUrl })
                  }
                  onProcessingChange={handleImageProcessing}
                  onFeedback={notify}
                />

                <div>
                  <label className="block text-xs font-medium mb-1">Ringkasan Singkat *</label>
                  <textarea
                    rows={2}
                    value={editingArticle.excerpt}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, excerpt: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Isi Artikel Lengkap *</label>
                  <textarea
                    rows={6}
                    value={editingArticle.content}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, content: e.target.value })
                    }
                    placeholder="Pisahkan antar-paragraf dengan baris kosong..."
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => articleEditor.close()}
                    className="px-4 py-2 text-xs font-semibold bg-[#F2EFE9] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || isImageProcessing}
                    onClick={async () => {
                      if (
                        editingArticle.title.trim().length < 4 ||
                        editingArticle.excerpt.trim().length < 10 ||
                        editingArticle.content.trim().length < 20
                      ) {
                        notify(
                          'err',
                          'Judul (min 4), ringkasan (min 10), dan isi artikel (min 20) harus diisi.',
                        );
                        return;
                      }
                      setIsBusy(true);
                      try {
                        await saveArticle(editingArticle, isNewArticle);
                        notify(
                          'ok',
                          isNewArticle
                            ? `Artikel "${editingArticle.title}" berhasil ditambahkan.`
                            : `Perubahan artikel "${editingArticle.title}" berhasil disimpan.`,
                        );
                        articleEditor.close();
                      } catch (err) {
                        notify('err', err instanceof Error ? err.message : 'Gagal menyimpan.');
                      } finally {
                        setIsBusy(false);
                      }
                    }}
                    className="px-5 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg hover:bg-[#7D5530] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isImageProcessing ? 'Mengoptimalkan Gambar...' : 'Simpan Artikel'}
                  </button>
                </div>
              </div>
            )}

            <div className="bg-white border border-[#E3DDD3] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                    <th className="py-3 px-4">Judul Artikel</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3DDD3] text-xs">
                  {articles.map((art) => (
                    <tr key={art.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 font-semibold text-[#1C1B18] max-w-md">
                        {art.title}
                      </td>
                      <td className="py-3 px-4 text-[#666159]">{art.category}</td>
                      <td className="py-3 px-4 font-medium">
                        <span className={art.published ? 'text-[#2E6F40]' : 'text-[#B4690E]'}>
                          {art.published ? 'Terbit' : 'Draf'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#666159]">
                        {formatFirestoreDate(art.publishedAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => articleEditor.openEdit(art)}
                          className="px-3 py-1.5 bg-[#F2EFE9] rounded-lg font-medium cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setPendingDelete({
                              title: 'Hapus Artikel?',
                              itemName: art.title,
                              description:
                                'Artikel beserta seluruh konten pembahasannya akan dihapus permanen dari situs.',
                              onConfirm: async () => {
                                try {
                                  await deleteArticle(art.id);
                                  if (editingArticle?.id === art.id) {
                                    articleEditor.close();
                                  }
                                  notify('ok', `Artikel "${art.title}" berhasil dihapus.`);
                                } catch (err) {
                                  notify(
                                    'err',
                                    err instanceof Error ? err.message : 'Gagal menghapus artikel.',
                                  );
                                }
                              },
                            })
                          }
                          className="p-1.5 text-[#B42318] hover:bg-[#FCECEB] rounded-lg disabled:opacity-50 cursor-pointer inline-flex align-middle"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: FAQ PEMBELI */}
        {activeTab === 'faqs' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-[#666159]">
                Kelola pertanyaan umum calon pembeli seputar simulasi KPR, booking fee, dan
                kunjungan lokasi.
              </p>
              <button
                type="button"
                onClick={() =>
                  faqEditor.openNew({
                    id: slugifyId('faq', 'pertanyaan'),
                    question: '',
                    answer: '',
                    category: 'Simulasi KPR',
                    ctaType: 'none',
                    ctaLabel: '',
                    order: faqs.length + 1,
                    published: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Pertanyaan FAQ</span>
              </button>
            </div>

            {editingFaq && (
              <div className="bg-white border border-[#9A6B3F] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                  {isNewFaq ? 'Tambah FAQ Baru' : 'Edit Pertanyaan FAQ'}
                </h2>
                {faqEditor.hasRemoteUpdate && (
                  <div className="p-3.5 bg-[#FFF8EB] border border-[#E7C68E] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6B4A12]">
                    <span>
                      FAQ ini diperbarui di server saat Anda mengedit. Simpan untuk menimpa atau
                      muat versi terbaru.
                    </span>
                    <button
                      type="button"
                      onClick={() => faqEditor.acceptRemoteUpdate()}
                      className="px-3 py-1.5 bg-white border border-[#D8B474] rounded-lg font-semibold text-[#1C1B18] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Muat Data Terbaru
                    </button>
                  </div>
                )}
                {faqEditor.wasDeletedRemotely && (
                  <div className="p-3.5 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#B42318]">
                    <span>
                      Item FAQ ini telah dihapus di server. Simpan sebagai entri baru atau tutup
                      editor.
                    </span>
                    <button
                      type="button"
                      onClick={() => faqEditor.switchToCreateCopy()}
                      className="px-3 py-1.5 bg-white border border-[#F2C6C2] rounded-lg font-semibold text-[#B42318] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Simpan sebagai FAQ Baru
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Kategori Topik</label>
                    <select
                      value={editingFaq.category}
                      onChange={(e) =>
                        setEditingFaq({
                          ...editingFaq,
                          category: e.target.value as FaqCategory,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="Simulasi KPR">Simulasi KPR</option>
                      <option value="Booking Fee">Booking Fee</option>
                      <option value="Kunjungan Lokasi">Kunjungan Lokasi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Urutan Tampil</label>
                    <input
                      type="number"
                      min={1}
                      value={editingFaq.order}
                      onChange={(e) =>
                        setEditingFaq({ ...editingFaq, order: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Status Terbit</label>
                    <select
                      value={editingFaq.published ? 'published' : 'draft'}
                      onChange={(e) =>
                        setEditingFaq({
                          ...editingFaq,
                          published: e.target.value === 'published',
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="published">Terbit (Tampil di Publik)</option>
                      <option value="draft">Draf (Disimpan Internal)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Pertanyaan *</label>
                  <input
                    type="text"
                    value={editingFaq.question}
                    onChange={(e) => setEditingFaq({ ...editingFaq, question: e.target.value })}
                    placeholder="Contoh: Berapa minimal DP untuk skema KPR bank rekanan?"
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Jawaban Lengkap *</label>
                  <textarea
                    rows={4}
                    value={editingFaq.answer}
                    onChange={(e) => setEditingFaq({ ...editingFaq, answer: e.target.value })}
                    placeholder="Tuliskan penjelasan yang jelas, ringkas, dan transparan bagi calon pembeli..."
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Tautan Aksi Cepat</label>
                    <select
                      value={editingFaq.ctaType}
                      onChange={(e) =>
                        setEditingFaq({
                          ...editingFaq,
                          ctaType: e.target.value as FaqCtaType,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="none">Tanpa Tombol Aksi</option>
                      <option value="kpr">Arahkan ke Katalog & Simulasi KPR</option>
                      <option value="tour360">Arahkan ke Tur Virtual 360°</option>
                      <option value="kontak">Arahkan ke Formulir Jadwal Kunjungan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Label Tombol Aksi (Opsional)
                    </label>
                    <input
                      type="text"
                      disabled={editingFaq.ctaType === 'none'}
                      value={editingFaq.ctaLabel || ''}
                      onChange={(e) => setEditingFaq({ ...editingFaq, ctaLabel: e.target.value })}
                      placeholder="Contoh: Buka Simulasi KPR"
                      className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg disabled:bg-[#F2EFE9]"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => faqEditor.close()}
                    className="px-4 py-2 text-xs font-semibold bg-[#F2EFE9] rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      if (
                        editingFaq.question.trim().length < 6 ||
                        editingFaq.answer.trim().length < 15
                      ) {
                        notify(
                          'err',
                          'Pertanyaan (min 6 karakter) dan jawaban (min 15 karakter) wajib diisi.',
                        );
                        return;
                      }
                      setIsBusy(true);
                      try {
                        await saveFaq(editingFaq, isNewFaq);
                        notify(
                          'ok',
                          isNewFaq
                            ? 'Item FAQ berhasil ditambahkan.'
                            : 'Perubahan item FAQ berhasil disimpan.',
                        );
                        faqEditor.close();
                      } catch (err) {
                        notify('err', err instanceof Error ? err.message : 'Gagal menyimpan FAQ.');
                      } finally {
                        setIsBusy(false);
                      }
                    }}
                    className="px-5 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg cursor-pointer"
                  >
                    Simpan FAQ
                  </button>
                </div>
              </div>
            )}

            <div className="bg-white border border-[#E3DDD3] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                    <th className="py-3 px-4">No.</th>
                    <th className="py-3 px-4">Pertanyaan</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3DDD3] text-xs">
                  {faqs.map((faqItem) => (
                    <tr key={faqItem.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 font-mono tabular-nums text-[#666159]">
                        #{faqItem.order}
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <p className="font-semibold text-[#1C1B18]">{faqItem.question}</p>
                        <p className="text-[#666159] mt-0.5 line-clamp-1">{faqItem.answer}</p>
                      </td>
                      <td className="py-3 px-4 text-[#666159] whitespace-nowrap">
                        {faqItem.category}
                      </td>
                      <td className="py-3 px-4 font-medium whitespace-nowrap">
                        <span className={faqItem.published ? 'text-[#2E6F40]' : 'text-[#B4690E]'}>
                          {faqItem.published ? 'Terbit' : 'Draf'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => faqEditor.openEdit(faqItem)}
                          className="px-3 py-1.5 bg-[#F2EFE9] hover:bg-[#EAE4D8] rounded-lg font-medium cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Hapus ${faqItem.question}`}
                          onClick={() =>
                            setPendingDelete({
                              title: 'Hapus Pertanyaan FAQ?',
                              itemName: faqItem.question,
                              description:
                                'Pertanyaan dan jawaban panduan ini akan dihapus permanen dari halaman publik.',
                              onConfirm: async () => {
                                try {
                                  await deleteFaq(faqItem.id);
                                  if (editingFaq?.id === faqItem.id) {
                                    faqEditor.close();
                                  }
                                  notify('ok', 'Pertanyaan FAQ berhasil dihapus.');
                                } catch (err) {
                                  notify(
                                    'err',
                                    err instanceof Error ? err.message : 'Gagal menghapus FAQ.',
                                  );
                                }
                              },
                            })
                          }
                          className="p-1.5 text-[#B42318] hover:bg-[#FCECEB] rounded-lg disabled:opacity-50 cursor-pointer inline-flex align-middle"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: USER MANAGEMENT (Admin Only) */}
        {activeTab === 'users' && isAdminRole && (
          <div className="space-y-4">
            <UserManagementTab users={allUsers} currentUserUid={user.uid} onNotify={notify} />
          </div>
        )}

        {/* TAB 6: MAP POINTS & SITE SETTINGS (Admin Only) */}
        {activeTab === 'settings' && isAdminRole && (
          <div className="space-y-6">
            {/* Horizontal Sub-tabs Navigation Bar */}
            <div className="flex flex-wrap items-center gap-2 p-1.5 bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl">
              <button
                type="button"
                role="tab"
                aria-selected={settingsSubTab === 'profile'}
                onClick={() => setSettingsSubTab('profile')}
                className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  settingsSubTab === 'profile'
                    ? 'bg-[#1C1B18] text-[#FAF8F4] shadow-sm'
                    : 'text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Profil & Tampilan</span>
                {isProfileDirty && (
                  <span
                    aria-label="Ada perubahan belum disimpan"
                    className="w-2 h-2 rounded-full bg-[#B4690E] shrink-0"
                  />
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={settingsSubTab === 'marketing'}
                onClick={() => setSettingsSubTab('marketing')}
                className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  settingsSubTab === 'marketing'
                    ? 'bg-[#1C1B18] text-[#FAF8F4] shadow-sm'
                    : 'text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Multi Marketing</span>
                <span
                  className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                    settingsSubTab === 'marketing'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#EAE4D8] text-[#666159]'
                  }`}
                >
                  {marketingContactsList.length}
                </span>
                {isMarketingDirty && (
                  <span
                    aria-label="Ada perubahan belum disimpan"
                    className="w-2 h-2 rounded-full bg-[#B4690E] shrink-0"
                  />
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={settingsSubTab === 'kpr'}
                onClick={() => setSettingsSubTab('kpr')}
                className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  settingsSubTab === 'kpr'
                    ? 'bg-[#1C1B18] text-[#FAF8F4] shadow-sm'
                    : 'text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9]'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Suku Bunga & KPR</span>
                <span
                  className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                    settingsSubTab === 'kpr'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#EAE4D8] text-[#666159]'
                  }`}
                >
                  {kprForm.annualInterestRatePercent}%
                </span>
                {isKprDirty && (
                  <span
                    aria-label="Ada perubahan belum disimpan"
                    className="w-2 h-2 rounded-full bg-[#B4690E] shrink-0"
                  />
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={settingsSubTab === 'mapPoints'}
                onClick={() => setSettingsSubTab('mapPoints')}
                className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  settingsSubTab === 'mapPoints'
                    ? 'bg-[#1C1B18] text-[#FAF8F4] shadow-sm'
                    : 'text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Titik Peta Lokasi & Fasilitas</span>
                <span
                  className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                    settingsSubTab === 'mapPoints'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#EAE4D8] text-[#666159]'
                  }`}
                >
                  {mapPoints.length}
                </span>
                {mapPointEditor.isDirty && (
                  <span
                    aria-label="Ada perubahan belum disimpan"
                    className="w-2 h-2 rounded-full bg-[#B4690E] shrink-0"
                  />
                )}
              </button>
            </div>

            {/* SUB-TAB 1: PROFIL & TAMPILAN */}
            {settingsSubTab === 'profile' && (
              <section className="bg-white border border-[#E3DDD3] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E3DDD3]">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                    Profil Pengembang & Pengaturan Kontak Cepat
                  </h2>
                  <p className="text-xs text-[#666159]">
                    Perubahan pada form ini langsung memperbarui halaman depan dan nomor WhatsApp.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setIsBusy(true);
                      try {
                        const result = await applySalatigaBrandSync();
                        const syncedSettings = normalizeSettingsForForm(
                          result.settings ?? DEFAULT_SITE_SETTINGS,
                        );
                        setSettingsForm(syncedSettings);
                        setLastSyncedSettingsJson(JSON.stringify(syncedSettings));
                        setHasRemoteSettingsUpdate(false);
                        notify(
                          'ok',
                          `Berhasil menyinkronkan ${result.updatedCount} data profil Kemala Nawasena Residence & titik peta Salatiga ke database.`,
                        );
                      } catch (err) {
                        notify(
                          'err',
                          err instanceof Error ? err.message : 'Gagal menyinkronkan data Salatiga.',
                        );
                      } finally {
                        setIsBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg hover:bg-[#7D5530] disabled:opacity-50 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>Sinkronkan Data Salatiga ke Database</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsForm(normalizeSettingsForForm(DEFAULT_SITE_SETTINGS));
                      notify(
                        'ok',
                        'Nilai bawaan dimuat ke form. Klik Simpan Pengaturan Situs untuk menyimpan ke database.',
                      );
                    }}
                    className="px-3 py-2 text-xs font-medium text-[#666159] hover:text-[#1C1B18] bg-[#F2EFE9] rounded-lg cursor-pointer"
                  >
                    Reset Default
                  </button>
                </div>
              </div>

              {hasRemoteSettingsUpdate && (
                <div className="p-3.5 bg-[#FFF8EB] border border-[#E7C68E] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6B4A12]">
                  <span>
                    Ada perubahan pengaturan terbaru di server. Simpan perubahan Anda untuk menimpa,
                    atau muat ulang versi server.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsForm(normalizedIncomingSettings);
                      setLastSyncedSettingsJson(incomingSettingsJson);
                      setHasRemoteSettingsUpdate(false);
                    }}
                    className="px-3 py-1.5 bg-white border border-[#D8B474] rounded-lg font-semibold text-[#1C1B18] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Muat Data Terbaru
                  </button>
                </div>
              )}

              <AdminImageField
                label="Logo Header Website (Opsional)"
                value={settingsForm.logoUrl || ''}
                profile="logo"
                allowClear
                helperText="Logo tampil di sebelah nama merek pada header website. Disarankan PNG atau WebP dengan latar belakang transparan."
                onChange={(nextUrl) =>
                  setSettingsForm({ ...settingsForm, logoUrl: nextUrl })
                }
                onProcessingChange={handleImageProcessing}
                onFeedback={notify}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Nama Merek Pengembang</label>
                  <input
                    type="text"
                    value={settingsForm.developerName}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, developerName: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tagline Singkat</label>
                  <input
                    type="text"
                    value={settingsForm.tagline}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, tagline: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium mb-1">Judul Utama Hero</label>
                  <input
                    type="text"
                    value={settingsForm.heroHeadline}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, heroHeadline: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium mb-1">Subjudul Hero</label>
                  <textarea
                    rows={2}
                    value={settingsForm.heroSubheadline}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, heroSubheadline: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Nomor WhatsApp (Format 628xxx)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.whatsappNumber}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, whatsappNumber: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Email Resmi</label>
                  <input
                    type="email"
                    value={settingsForm.contactEmail}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, contactEmail: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Alamat Galeri Pemasaran</label>
                  <input
                    type="text"
                    value={settingsForm.officeAddress}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, officeAddress: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Jam Operasional</label>
                  <input
                    type="text"
                    value={settingsForm.operatingHours}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, operatingHours: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tautan Google Maps Rute</label>
                  <input
                    type="url"
                    value={settingsForm.mapsExternalUrl}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, mapsExternalUrl: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E3DDD3] rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Metrik Unit</label>
                    <input
                      type="text"
                      value={settingsForm.unitsDeliveredLabel}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, unitsDeliveredLabel: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-xs font-mono border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Luas Kawasan</label>
                    <input
                      type="text"
                      value={settingsForm.masterplanAreaLabel}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, masterplanAreaLabel: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-xs font-mono border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Area Hijau</label>
                    <input
                      type="text"
                      value={settingsForm.greenSpaceLabel}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, greenSpaceLabel: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-xs font-mono border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Unit Availability Status Visibility Toggle */}
              <div className="p-4 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        settingsForm.showUnitAvailability !== false ? 'bg-[#2E6F40]' : 'bg-[#B4690E]'
                      }`}
                    />
                    <h3 className="text-xs font-semibold text-[#1C1B18]">
                      Status Ketersediaan Unit di Halaman Publik
                    </h3>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        settingsForm.showUnitAvailability !== false
                          ? 'bg-[#E9F3EC] text-[#1E4F2C]'
                          : 'bg-[#FCECEB] text-[#B42318]'
                      }`}
                    >
                      {settingsForm.showUnitAvailability !== false ? 'Tampil (On)' : 'Tersembunyi (Off)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#666159]">
                    {settingsForm.showUnitAvailability !== false
                      ? "Status 'Tersedia', 'Terbatas', dan 'Terjual' ditampilkan pada kartu unit, modal detail, dan filter katalog."
                      : 'Status ketersediaan disembunyikan dari pengunjung publik di seluruh halaman katalog dan formulir (filter status dinonaktifkan).'}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settingsForm.showUnitAvailability !== false}
                  onClick={() =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      showUnitAvailability: prev.showUnitAvailability === false,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-[#9A6B3F] focus:ring-offset-2 ${
                    settingsForm.showUnitAvailability !== false ? 'bg-[#9A6B3F]' : 'bg-[#D6CFC4]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      settingsForm.showUnitAvailability !== false ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Form Action Footer for Profile Tab */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E3DDD3]">
                <div className="text-xs">
                  {isSettingsDirty ? (
                    <span className="font-medium text-[#B4690E]">
                      Perubahan belum disimpan — pengisian Anda dilindungi dari sinkronisasi latar belakang.
                    </span>
                  ) : (
                    <span className="text-[#666159]">Pengaturan tersinkron dengan database.</span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isBusy || isImageProcessing}
                  onClick={handleSaveSettings}
                  className="px-5 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-auto"
                >
                  {isImageProcessing ? 'Mengoptimalkan Gambar...' : 'Simpan Pengaturan Situs'}
                </button>
              </div>
            </section>
          )}

          {/* SUB-TAB 2: MULTI MARKETING */}
          {settingsSubTab === 'marketing' && (
            <section className="bg-white border border-[#E3DDD3] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E3DDD3]">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#9A6B3F]" />
                    <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                      Kontak Multi-Marketing Hunian ({marketingContactsList.length}/{MAX_MARKETING_CONTACTS})
                    </h2>
                  </div>
                  <p className="text-xs text-[#666159] mt-0.5">
                    Semua kontak marketing beserta foto profilnya otomatis tampil di kartu Unit,
                    modal Detail Unit, dan seksi Kontak Cepat publik.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={marketingContactsList.length >= MAX_MARKETING_CONTACTS}
                  onClick={handleAddMarketingContact}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1C1B18] text-white text-xs font-semibold rounded-lg hover:bg-[#33302B] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Marketing</span>
                </button>
              </div>

              {marketingContactsList.length === 0 ? (
                  <div className="p-5 bg-[#FAF8F4] border border-dashed border-[#D6CFC4] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[#666159]">
                      Belum ada kontak marketing ditambahkan. Tambahkan kontak agar calon pembeli
                      dapat menghubungi tim marketing langsung dari setiap Hunian.
                    </p>
                    <button
                      type="button"
                      onClick={handleAddMarketingContact}
                      className="px-3.5 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tambah Kontak Pertama
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {marketingContactsList.map((contact, idx) => (
                      <AdminMarketingContactRow
                        key={contact.id}
                        contact={contact}
                        index={idx}
                        total={marketingContactsList.length}
                        onUpdate={handleUpdateMarketingContact}
                        onMove={handleMoveMarketingContact}
                        onRemove={handleRemoveMarketingContact}
                        onProcessingChange={handleImageProcessing}
                        onFeedback={notify}
                      />
                    ))}
                  </div>
                )}

                {/* Form Action Footer for Marketing Tab */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E3DDD3]">
                  <div className="text-xs">
                    {isSettingsDirty ? (
                      <span className="font-medium text-[#B4690E]">
                        Perubahan belum disimpan — pengisian Anda dilindungi dari sinkronisasi latar belakang.
                      </span>
                    ) : (
                      <span className="text-[#666159]">Pengaturan tersinkron dengan database.</span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isBusy || isImageProcessing}
                    onClick={handleSaveSettings}
                    className="px-5 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-auto"
                  >
                    {isImageProcessing ? 'Mengoptimalkan Gambar...' : 'Simpan Pengaturan Situs'}
                  </button>
                </div>
              </section>
            )}

            {/* SUB-TAB 3: SUKU BUNGA & KPR */}
            {settingsSubTab === 'kpr' && (
              <section className="bg-white border border-[#E3DDD3] rounded-2xl p-6 space-y-5">
                <div className="pb-4 border-b border-[#E3DDD3]">
                  <div className="flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-[#9A6B3F]" />
                    <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                      Pengaturan Suku Bunga & Kebijakan Simulasi KPR
                    </h2>
                  </div>
                  <p className="text-xs text-[#666159] mt-0.5">
                    Suku bunga resmi, batas uang muka (DP), dan pilihan tenor di sini menjadi nilai
                    acuan awal pada kalkulator KPR publik di setiap modal Detail Unit.
                  </p>
                </div>

                <div className="p-4 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[#666159] mb-1">
                        Suku Bunga Resmi (% p.a.)
                      </label>
                      <input
                        type="number"
                        min={0.5}
                        max={25}
                        step={0.1}
                        value={kprForm.annualInterestRatePercent}
                        onChange={(e) =>
                          updateKprForm({
                            annualInterestRatePercent: Number(e.target.value),
                          })
                        }
                        onBlur={() =>
                          updateKprForm({
                            annualInterestRatePercent: normalizeKprSettings(kprForm)
                              .annualInterestRatePercent,
                          })
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#666159] mb-1">
                        DP Minimal (%)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={60}
                        step={1}
                        value={kprForm.minDpPercent}
                        onChange={(e) =>
                          updateKprForm({ minDpPercent: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#666159] mb-1">
                        DP Default (%)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={80}
                        step={1}
                        value={kprForm.defaultDpPercent}
                        onChange={(e) =>
                          updateKprForm({ defaultDpPercent: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#666159] mb-1">
                        DP Maksimal (%)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={80}
                        step={1}
                        value={kprForm.maxDpPercent}
                        onChange={(e) =>
                          updateKprForm({ maxDpPercent: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                    <div className="md:col-span-6">
                      <label className="block text-[11px] font-medium text-[#666159] mb-1.5">
                        Pilihan Tenor Tersedia (Tahun)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {[5, 10, 15, 20, 25, 30].map((yr) => {
                          const selected = kprForm.tenorOptionsYears.includes(yr);
                          return (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => {
                                if (selected) {
                                  if (kprForm.tenorOptionsYears.length <= 1) {
                                    notify('err', 'Minimal 1 pilihan tenor harus aktif.');
                                    return;
                                  }
                                  const nextTenors = kprForm.tenorOptionsYears.filter(
                                    (t) => t !== yr,
                                  );
                                  updateKprForm({
                                    tenorOptionsYears: nextTenors,
                                    defaultTenorYears: nextTenors.includes(
                                      kprForm.defaultTenorYears,
                                    )
                                      ? kprForm.defaultTenorYears
                                      : nextTenors[0],
                                  });
                                } else {
                                  const nextTenors = [...kprForm.tenorOptionsYears, yr].sort(
                                    (a, b) => a - b,
                                  );
                                  updateKprForm({ tenorOptionsYears: nextTenors });
                                }
                              }}
                              className={`px-3 py-1.5 text-xs font-mono tabular-nums font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                                selected
                                  ? 'bg-[#1C1B18] text-white border-[#1C1B18]'
                                  : 'bg-white text-[#666159] border-[#E3DDD3] hover:text-[#1C1B18]'
                              }`}
                            >
                              {yr} Thn
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-[#666159] mb-1.5">
                        Tenor Default
                      </label>
                      <select
                        value={kprForm.defaultTenorYears}
                        onChange={(e) =>
                          updateKprForm({ defaultTenorYears: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
                      >
                        {kprForm.tenorOptionsYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr} Tahun
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-[#666159] mb-1.5">
                        Catatan Suku Bunga (Opsional)
                      </label>
                      <input
                        type="text"
                        value={kprForm.rateNote ?? ''}
                        onChange={(e) => updateKprForm({ rateNote: e.target.value })}
                        placeholder="Suku bunga acuan bank rekanan"
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                  </div>

                  {(() => {
                    const previewKpr = normalizeKprSettings(kprForm);
                    const sampleUnit = units[0];
                    const samplePrice = sampleUnit?.priceIdr || 2000000000;
                    const sampleLabel = sampleUnit
                      ? `${sampleUnit.name} (${formatIdrFull(samplePrice)})`
                      : `Unit Contoh (${formatIdrFull(samplePrice)})`;
                    const principal = calculateLoanPrincipal(
                      samplePrice,
                      previewKpr.defaultDpPercent,
                    );
                    const monthly = calculateMonthlyKpr(
                      samplePrice,
                      previewKpr.defaultDpPercent,
                      previewKpr.annualInterestRatePercent,
                      previewKpr.defaultTenorYears,
                    );
                    return (
                      <div className="pt-3 border-t border-[#E3DDD3] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="text-[#666159]">
                          Pratinjau Kalkulator ({sampleLabel}):{' '}
                          <span className="font-mono tabular-nums text-[#1C1B18]">
                            DP {previewKpr.defaultDpPercent}% · Pokok {formatIdrFull(principal)} ·{' '}
                            {previewKpr.annualInterestRatePercent.toFixed(2).replace('.', ',')}% p.a. ·{' '}
                            {previewKpr.defaultTenorYears} thn
                          </span>
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-[#9A6B3F] whitespace-nowrap">
                          {formatIdrFull(monthly)} / bln
                        </div>
                      </div>
                    );
                  })()}
                </div>
                {/* Form Action Footer for KPR Tab */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E3DDD3]">
                  <div className="text-xs">
                    {isSettingsDirty ? (
                      <span className="font-medium text-[#B4690E]">
                        Perubahan belum disimpan — pengisian Anda dilindungi dari sinkronisasi latar belakang.
                      </span>
                    ) : (
                      <span className="text-[#666159]">Pengaturan tersinkron dengan database.</span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isBusy || isImageProcessing}
                    onClick={handleSaveSettings}
                    className="px-5 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-auto"
                  >
                    {isImageProcessing ? 'Mengoptimalkan Gambar...' : 'Simpan Pengaturan Situs'}
                  </button>
                </div>
              </section>
            )}

            {/* SUB-TAB 4: TITIK PETA LOKASI & FASILITAS */}
            {settingsSubTab === 'mapPoints' && (
              <section className="bg-white border border-[#E3DDD3] rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#9A6B3F]" />
                  <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                    Titik Peta Lokasi & Fasilitas ({mapPoints.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    mapPointEditor.openNew({
                      id: slugifyId('mp', 'lokasi'),
                      name: '',
                      category: 'Komersial',
                      mapLayer: 'regional',
                      xPercent: 50,
                      yPercent: 50,
                      distanceLabel: '2,0 km',
                      travelMinutes: 5,
                      description: '',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1C1B18] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Titik Peta</span>
                </button>
              </div>

              {editingMapPoint && (
                <div className="p-4 bg-[#FAF8F4] border border-[#9A6B3F] rounded-xl space-y-3">
                  {mapPointEditor.hasRemoteUpdate && (
                    <div className="p-3 bg-[#FFF8EB] border border-[#E7C68E] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#6B4A12]">
                      <span>
                        Titik peta ini diperbarui di server saat Anda mengedit. Simpan untuk menimpa
                        atau muat versi terbaru.
                      </span>
                      <button
                        type="button"
                        onClick={() => mapPointEditor.acceptRemoteUpdate()}
                        className="px-2.5 py-1 bg-white border border-[#D8B474] rounded-md font-semibold text-[#1C1B18] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Muat Data Terbaru
                      </button>
                    </div>
                  )}
                  {mapPointEditor.wasDeletedRemotely && (
                    <div className="p-3 bg-[#FCECEB] border border-[#F2C6C2] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#B42318]">
                      <span>
                        Titik peta ini telah dihapus di server. Simpan sebagai titik baru atau
                        tutup editor.
                      </span>
                      <button
                        type="button"
                        onClick={() => mapPointEditor.switchToCreateCopy()}
                        className="px-2.5 py-1 bg-white border border-[#F2C6C2] rounded-md font-semibold text-[#B42318] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Simpan sebagai Titik Baru
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <input
                      type="text"
                      placeholder="Nama Lokasi"
                      value={editingMapPoint.name}
                      onChange={(e) =>
                        setEditingMapPoint({ ...editingMapPoint, name: e.target.value })
                      }
                      className="px-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-lg"
                    />
                    <select
                      value={editingMapPoint.category}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          category: e.target.value as MapCategory,
                        })
                      }
                      className="px-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="Klaster">Klaster</option>
                      <option value="Transportasi">Transportasi</option>
                      <option value="Kesehatan">Kesehatan</option>
                      <option value="Pendidikan">Pendidikan</option>
                      <option value="Komersial">Komersial</option>
                    </select>
                    <select
                      value={editingMapPoint.mapLayer}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          mapLayer: e.target.value as MapLayer,
                        })
                      }
                      className="px-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-lg"
                    >
                      <option value="regional">Peta Kawasan</option>
                      <option value="masterplan">Masterplan Klaster</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Jarak (cth: 2,4 km)"
                      value={editingMapPoint.distanceLabel}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          distanceLabel: e.target.value,
                        })
                      }
                      className="px-3 py-2 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder="Koordinat X (0-100)"
                      value={editingMapPoint.xPercent}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          xPercent: Number(e.target.value),
                        })
                      }
                      className="px-3 py-2 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder="Koordinat Y (0-100)"
                      value={editingMapPoint.yPercent}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          yPercent: Number(e.target.value),
                        })
                      }
                      className="px-3 py-2 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Waktu (menit)"
                      value={editingMapPoint.travelMinutes}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          travelMinutes: Number(e.target.value),
                        })
                      }
                      className="px-3 py-2 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Deskripsi singkat"
                      value={editingMapPoint.description}
                      onChange={(e) =>
                        setEditingMapPoint({
                          ...editingMapPoint,
                          description: e.target.value,
                        })
                      }
                      className="px-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-lg"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => mapPointEditor.close()}
                      className="px-3 py-1.5 text-xs bg-[#F2EFE9] rounded-lg cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        if (!editingMapPoint.name.trim() || !editingMapPoint.description.trim()) {
                          notify('err', 'Nama lokasi dan deskripsi wajib diisi.');
                          return;
                        }
                        setIsBusy(true);
                        try {
                          await saveMapPoint(editingMapPoint, isNewMapPoint);
                          notify(
                            'ok',
                            isNewMapPoint
                              ? `Titik peta "${editingMapPoint.name}" berhasil ditambahkan.`
                              : `Perubahan titik peta "${editingMapPoint.name}" berhasil disimpan.`,
                          );
                          mapPointEditor.close();
                        } catch (err) {
                          notify(
                            'err',
                            err instanceof Error ? err.message : 'Gagal menyimpan titik peta.',
                          );
                        } finally {
                          setIsBusy(false);
                        }
                      }}
                      className="px-4 py-1.5 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      Simpan Titik
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E3DDD3] text-[11px] font-mono text-[#666159]">
                      <th className="py-2.5 px-3">Nama Lokasi</th>
                      <th className="py-2.5 px-3">Layer</th>
                      <th className="py-2.5 px-3">Kategori</th>
                      <th className="py-2.5 px-3">Jarak / Koordinat</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3DDD3]">
                    {mapPoints.map((mp) => (
                      <tr key={mp.id}>
                        <td className="py-2.5 px-3 font-medium text-[#1C1B18]">{mp.name}</td>
                        <td className="py-2.5 px-3 text-[#666159]">
                          {mp.mapLayer === 'regional' ? 'Kawasan' : 'Masterplan'}
                        </td>
                        <td className="py-2.5 px-3 text-[#666159]">{mp.category}</td>
                        <td className="py-2.5 px-3 font-mono text-[#666159]">
                          {mp.distanceLabel} ({mp.xPercent}%, {mp.yPercent}%)
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => mapPointEditor.openEdit(mp)}
                            className="px-2.5 py-1 bg-[#F2EFE9] rounded-md cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setPendingDelete({
                                title: 'Hapus Titik Peta Lokasi?',
                                itemName: `${mp.name} (${mp.category})`,
                                description:
                                  'Titik penanda lokasi dan fasilitas ini akan dihapus dari peta interaktif.',
                                onConfirm: async () => {
                                  try {
                                    await deleteMapPoint(mp.id);
                                    if (editingMapPoint?.id === mp.id) {
                                      mapPointEditor.close();
                                    }
                                    notify('ok', `Titik peta "${mp.name}" berhasil dihapus.`);
                                  } catch (err) {
                                    notify(
                                      'err',
                                      err instanceof Error
                                        ? err.message
                                        : 'Gagal menghapus titik peta.',
                                    );
                                  }
                                },
                              })
                            }
                            className="p-1 text-[#B42318] hover:bg-[#FCECEB] rounded-md disabled:opacity-50 cursor-pointer inline-flex align-middle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
        </main>
      </div>

      <AdminNoticeModal
        notice={statusNotice}
        onDismissNotice={() => setStatusNotice(null)}
        pendingDelete={pendingDelete}
        isDeleting={isDeletingItem}
        onConfirmDelete={handleConfirmDelete}
        onCancelDelete={() => {
          if (!isDeletingItem) setPendingDelete(null);
        }}
      />
    </div>
  );
}

