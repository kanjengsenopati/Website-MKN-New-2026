import { AlertTriangle, ArrowRight, Compass, MessageCircle, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { BlogSection } from './components/BlogSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FaqSection } from './components/FaqSection';
import { GalleryAndUnitsSection } from './components/GalleryAndUnitsSection';
import { InteractiveMapSection } from './components/InteractiveMapSection';
import { Navbar } from './components/Navbar';
import { QuickContactSection } from './components/QuickContactSection';
import { ResilientImage } from './components/ResilientImage';
import { VirtualTour360Viewer } from './components/VirtualTour360Viewer';
import {
  DEFAULT_ARTICLES,
  DEFAULT_FAQS,
  DEFAULT_GALLERY_ITEMS,
  DEFAULT_MAP_POINTS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_UNITS,
  IMG_HERO,
} from './data/seedData';
import {
  clearAuthExpiredFlag,
  logoutUser,
  restoreSession,
  retrySyncConnection,
  subscribeAllUserProfiles,
  subscribeArticles,
  subscribeFaqs,
  subscribeGallery,
  subscribeInquiries,
  subscribeMapPoints,
  subscribeSiteSettings,
  subscribeSyncStatus,
  subscribeUnits,
  type SyncStatus,
} from './lib/apiService';
import { normalizeKprSettings } from './lib/formatters';
import type {
  Article,
  FaqItem,
  GalleryItem,
  Inquiry,
  MapPoint,
  SiteSettings,
  Unit,
  UserProfile,
} from './types';

function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return path === '/admin' || path === '/admin/' || hash === '#admin' || hash === '#/admin';
}

function MainApplication() {
  const [activeView, setActiveView] = useState<'public' | 'admin'>(() =>
    isAdminRoute() ? 'admin' : 'public',
  );

  // Auth & Role State (restored via HttpOnly signed cookie on reload)
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);

  // Database Sync Health State
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    state: 'idle',
    source: 'unknown',
    message: null,
    errorCode: null,
    httpStatus: null,
    lastCheckedAt: null,
    authExpired: false,
    publicStatus: {
      state: 'idle',
      source: 'unknown',
      message: null,
      errorCode: null,
      httpStatus: null,
      failedTopics: [],
      lastCheckedAt: null,
    },
    adminStatus: {
      state: 'idle',
      source: 'unknown',
      message: null,
      errorCode: null,
      httpStatus: null,
      failedTopics: [],
      lastCheckedAt: null,
    },
  });
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  // Database Collections State (null = loading initial fetch; [] = intentionally emptied in DB)
  const [fsUnits, setFsUnits] = useState<Unit[] | null>(null);
  const [fsGallery, setFsGallery] = useState<GalleryItem[] | null>(null);
  const [fsArticles, setFsArticles] = useState<Article[] | null>(null);
  const [fsFaqs, setFsFaqs] = useState<FaqItem[] | null>(null);
  const [fsMapPoints, setFsMapPoints] = useState<MapPoint[] | null>(null);
  const [fsSettings, setFsSettings] = useState<SiteSettings | null>(null);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  // Interactive UI State
  const [inlineTourUnitId, setInlineTourUnitId] = useState<string>(DEFAULT_UNITS[0].id);
  const [modalTourState, setModalTourState] = useState<{
    unitId: string;
    roomId?: string;
  } | null>(null);
  const [preselectedContactUnit, setPreselectedContactUnit] = useState<string | undefined>(
    undefined,
  );

  useEffect(() => {
    const syncRoute = () => {
      setActiveView(isAdminRoute() ? 'admin' : 'public');
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Subscribe to global database sync status
  useEffect(() => {
    return subscribeSyncStatus(setSyncStatus);
  }, []);

  // Automatically clear stale client session if protected API poll reports 401
  useEffect(() => {
    if (syncStatus.authExpired && userProfile) {
      setUserProfile(null);
      setInquiries([]);
      setAllUsers([]);
      setSessionExpiredNotice(
        'Sesi login Anda telah berakhir atau dicabut. Silakan masuk kembali.',
      );
      void logoutUser();
    }
  }, [syncStatus.authExpired, userProfile]);

  // Restore signed HttpOnly cookie session on browser refresh
  useEffect(() => {
    let mounted = true;
    restoreSession()
      .then((profile) => {
        if (mounted && profile) {
          setUserProfile(profile);
          setSessionExpiredNotice(null);
        }
      })
      .finally(() => {
        if (mounted) {
          setAuthReady(true);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const isAdminVerified = useMemo(() => {
    return Boolean(userProfile && userProfile.status === 'aktif' && userProfile.role === 'admin');
  }, [userProfile]);

  const effectiveRole: 'admin' | 'staf' | null = useMemo(() => {
    if (!userProfile || userProfile.status !== 'aktif') return null;
    if (userProfile.role === 'admin' || userProfile.role === 'staf') {
      return userProfile.role;
    }
    return null;
  }, [userProfile]);

  const isStaffOrAdmin = effectiveRole === 'admin' || effectiveRole === 'staf';

  // Public real-time subscriptions
  useEffect(() => {
    const unsubUnits = subscribeUnits(setFsUnits);
    const unsubGallery = subscribeGallery(setFsGallery);
    const unsubMap = subscribeMapPoints(setFsMapPoints);
    const unsubSettings = subscribeSiteSettings(setFsSettings);
    return () => {
      unsubUnits();
      unsubGallery();
      unsubMap();
      unsubSettings();
    };
  }, []);

  // Articles & FAQs subscription (drafts included for both authenticated admin and staf)
  useEffect(() => {
    const unsubArticles = subscribeArticles(isStaffOrAdmin, setFsArticles);
    const unsubFaqs = subscribeFaqs(isStaffOrAdmin, setFsFaqs);
    return () => {
      unsubArticles();
      unsubFaqs();
    };
  }, [isStaffOrAdmin]);

  // Protected Admin-only list subscriptions (active ONLY when viewing Admin portal)
  useEffect(() => {
    if (!isAdminVerified || activeView !== 'admin') {
      setInquiries([]);
      setAllUsers([]);
      return;
    }
    const unsubInquiries = subscribeInquiries(setInquiries);
    const unsubUsers = subscribeAllUserProfiles(setAllUsers);
    return () => {
      unsubInquiries();
      unsubUsers();
    };
  }, [isAdminVerified, activeView]);

  // Use DB data once loaded (preserving empty arrays if admin intentionally cleared a list)
  const units = useMemo(() => fsUnits ?? DEFAULT_UNITS, [fsUnits]);
  const galleryItems = useMemo(() => fsGallery ?? DEFAULT_GALLERY_ITEMS, [fsGallery]);
  const articles = useMemo(() => fsArticles ?? DEFAULT_ARTICLES, [fsArticles]);
  const faqs = useMemo(() => fsFaqs ?? DEFAULT_FAQS, [fsFaqs]);
  const mapPoints = useMemo(() => fsMapPoints ?? DEFAULT_MAP_POINTS, [fsMapPoints]);
  const settings = useMemo(() => {
    if (!fsSettings) {
      return {
        ...DEFAULT_SITE_SETTINGS,
        kprSettings: normalizeKprSettings(DEFAULT_SITE_SETTINGS.kprSettings),
      };
    }
    return {
      ...DEFAULT_SITE_SETTINGS,
      ...fsSettings,
      marketingContacts:
        fsSettings.marketingContacts !== undefined
          ? fsSettings.marketingContacts
          : DEFAULT_SITE_SETTINGS.marketingContacts,
      kprSettings: normalizeKprSettings(
        fsSettings.kprSettings ?? DEFAULT_SITE_SETTINGS.kprSettings,
      ),
    };
  }, [fsSettings]);

  // Keep inline 360 tour tab selection synchronized if units are updated or deleted
  useEffect(() => {
    if (units.length > 0 && !units.some((u) => u.id === inlineTourUnitId)) {
      setInlineTourUnitId(units[0].id);
    }
  }, [units, inlineTourUnitId]);

  const isDatabaseSeeded = fsSettings === null ? true : Boolean(fsSettings.initialSeedDone);

  const activeModalTourUnit = useMemo(() => {
    if (!modalTourState) return null;
    return units.find((u) => u.id === modalTourState.unitId) || null;
  }, [units, modalTourState]);

  const inlineTourUnit = useMemo(() => {
    return units.find((u) => u.id === inlineTourUnitId) || units[0];
  }, [units, inlineTourUnitId]);

  const scrollToSection = (sectionId: string) => {
    if (activeView !== 'public') {
      setActiveView('public');
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    if (sectionId === 'hero') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleScheduleUnit = (unitName: string) => {
    setPreselectedContactUnit(unitName);
    scrollToSection('kontak');
  };

  const exitAdminToPublic = () => {
    setActiveView('public');
    if (isAdminRoute()) {
      window.history.pushState(null, '', '/');
    }
  };

  const handleRetrySync = async () => {
    setIsRetryingSync(true);
    try {
      await retrySyncConnection();
    } finally {
      setIsRetryingSync(false);
    }
  };

  const hasPublicSyncIssue =
    syncStatus.publicStatus.state === 'error' || syncStatus.publicStatus.state === 'degraded';

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1C1B18] flex flex-col">
      {activeView === 'public' && (
        <Navbar
          brandName={settings.developerName}
          logoUrl={settings.logoUrl}
          onNavigateSection={scrollToSection}
          onQuickSchedule={() => scrollToSection('kontak')}
        />
      )}

      {activeView === 'public' && hasPublicSyncIssue && (
        <div
          role="alert"
          className="bg-[#FCECEB] border-b border-[#F2C6C2] text-[#B42318] px-5 md:px-8 py-2.5"
        >
          <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="font-medium">
                {syncStatus.publicStatus.message ||
                  'Koneksi ke database sedang bermasalah. Menampilkan data katalog sementara.'}
              </span>
            </div>
            <button
              type="button"
              disabled={isRetryingSync}
              onClick={handleRetrySync}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#F2C6C2] rounded-lg font-semibold text-[#B42318] hover:bg-[#FAF8F4] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isRetryingSync ? 'Menghubungkan...' : 'Coba Muat Ulang'}</span>
            </button>
          </div>
        </div>
      )}

      {activeView === 'admin' ? (
        <AdminPanel
          user={userProfile}
          authReady={authReady}
          userProfile={userProfile}
          allUsers={allUsers}
          effectiveRole={effectiveRole}
          isDatabaseSeeded={isDatabaseSeeded}
          syncStatus={syncStatus}
          isRetryingSync={isRetryingSync}
          onRetrySync={handleRetrySync}
          sessionExpiredNotice={sessionExpiredNotice}
          units={units}
          galleryItems={galleryItems}
          articles={articles}
          faqs={faqs}
          mapPoints={mapPoints}
          inquiries={inquiries}
          settings={settings}
          onExitAdmin={exitAdminToPublic}
          onProfileSynced={(profile) => {
            clearAuthExpiredFlag();
            setSessionExpiredNotice(null);
            setUserProfile(profile);
          }}
          onLogout={() => {
            void logoutUser();
            setSessionExpiredNotice(null);
            setUserProfile(null);
            setInquiries([]);
            setAllUsers([]);
          }}
        />
      ) : (
        <main className="flex-1">
          {/* HERO SECTION */}
          <section id="hero" className="pt-10 pb-16 md:pt-14 md:pb-20">
            <div className="max-w-[1280px] mx-auto px-5 md:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                {/* Left Column: Architectural Editorial Typography */}
                <div className="lg:col-span-6 flex flex-col justify-center py-2 md:py-6">
                  <p className="text-xs font-mono text-[#9A6B3F] mb-4">
                    {settings.tagline}
                  </p>
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold tracking-tight text-[#1C1B18] leading-[1.08] text-balance">
                    {settings.heroHeadline}
                  </h1>
                  <p className="mt-5 text-base md:text-lg text-[#666159] leading-relaxed max-w-xl">
                    {settings.heroSubheadline}
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => scrollToSection('hunian')}
                      className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#9A6B3F] text-white text-sm font-semibold rounded-xl hover:bg-[#7D5530] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Jelajahi Koleksi Unit</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToSection('tur-360')}
                      className="inline-flex items-center gap-2 px-5 py-3.5 bg-[#F2EFE9] text-[#1C1B18] border border-[#E3DDD3] text-sm font-semibold rounded-xl hover:bg-[#EAE4D8] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Compass className="w-4 h-4 text-[#9A6B3F]" />
                      <span>Coba Tur 360°</span>
                    </button>
                  </div>
                </div>

                {/* Right Column: Dominant 16:9 Architectural Focal Image */}
                <div className="lg:col-span-6">
                  <div className="h-full min-h-[320px] md:min-h-[420px] rounded-2xl overflow-hidden border border-[#E3DDD3] bg-[#EFECE6]">
                    <ResilientImage
                      src={IMG_HERO}
                      alt={`Kawasan hunian ${settings.developerName}`}
                      fallbackTitle={settings.developerName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Full-Width Proof Metric Strip Below Hero Split */}
              <div className="mt-12 pt-8 border-t border-[#E3DDD3] grid grid-cols-1 sm:grid-cols-3 gap-6">
                <div>
                  <span className="block text-xs text-[#666159]">Rekam Jejak Pengembang</span>
                  <span className="font-mono text-2xl md:text-3xl font-semibold text-[#1C1B18] mt-1 block">
                    {settings.unitsDeliveredLabel}
                  </span>
                  <span className="text-xs text-[#666159] mt-1 block">
                    Diserahterimakan tepat waktu dengan legalitas SHM terpecah
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-[#666159]">Skala Rencana Induk</span>
                  <span className="font-mono text-2xl md:text-3xl font-semibold text-[#1C1B18] mt-1 block">
                    {settings.masterplanAreaLabel}
                  </span>
                  <span className="text-xs text-[#666159] mt-1 block">
                    Tiga klaster privat dengan jaringan utilitas kabel bawah tanah
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-[#666159]">Komitmen Ekologi Tapak</span>
                  <span className="font-mono text-2xl md:text-3xl font-semibold text-[#1C1B18] mt-1 block">
                    {settings.greenSpaceLabel}
                  </span>
                  <span className="text-xs text-[#666159] mt-1 block">
                    Koridor taman botani, jalur pedestrian, dan sumur resapan terpadu
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 01. UNIT RESIDENSIAL & GALERI INTERAKTIF */}
          <GalleryAndUnitsSection
            units={units}
            galleryItems={galleryItems}
            marketingContacts={settings.marketingContacts ?? []}
            developerName={settings.developerName}
            kprSettings={settings.kprSettings}
            showUnitAvailability={settings.showUnitAvailability !== false}
            onLaunchTour={(unit, roomId) => setModalTourState({ unitId: unit.id, roomId })}
            onScheduleUnit={handleScheduleUnit}
          />

          {/* 02. TUR VIRTUAL 360° INTERAKTIF MULTI-RUANGAN */}
          <section id="tur-360" className="py-20 md:py-24 border-t border-[#E3DDD3]">
            <div className="max-w-[1280px] mx-auto px-5 md:px-8">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
                <div className="max-w-2xl">
                  <p className="text-xs font-mono text-[#9A6B3F] mb-2">
                    02. Inspeksi Ruang Virtual 360°
                  </p>
                  <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[#1C1B18] text-balance">
                    Jelajahi Setiap Sudut Ruangan Secara Menyeluruh
                  </h2>
                  <p className="mt-3 text-base text-[#666159] leading-relaxed">
                    Pilih tipe unit di bawah, seret layar untuk menoleh 360°, dan klik
                    penanda arah di dalam ruangan untuk berpindah antar-ruang secara mulus.
                  </p>
                </div>

                {/* Unit Selector Tabs for 360° Tour */}
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl self-start">
                  {units.map((u) => {
                    const active = inlineTourUnit?.id === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setInlineTourUnitId(u.id)}
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#1C1B18] text-[#FAF8F4]'
                            : 'text-[#666159] hover:text-[#1C1B18]'
                        }`}
                      >
                        {u.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {inlineTourUnit && (
                <VirtualTour360Viewer
                  unit={inlineTourUnit}
                  onToggleFullscreen={() => setModalTourState({ unitId: inlineTourUnit.id })}
                  onRequestSchedule={handleScheduleUnit}
                />
              )}
            </div>
          </section>

          {/* 03. PETA LOKASI & MASTERPLAN INTERAKTIF */}
          <InteractiveMapSection
            points={mapPoints}
            officeAddress={settings.officeAddress}
            mapsExternalUrl={settings.mapsExternalUrl}
          />

          {/* 04. BLOG BERITA & EDUKASI PROPERTI */}
          <BlogSection articles={articles} />

          {/* 05. PERTANYAAN UMUM CALON PEMBELI (FAQ) */}
          <FaqSection
            faqs={faqs}
            developerName={settings.developerName}
            whatsappNumber={settings.whatsappNumber}
            onJumpSection={(sectionId, preselectedTopic) => {
              if (preselectedTopic) {
                setPreselectedContactUnit(preselectedTopic);
              }
              scrollToSection(sectionId);
            }}
          />

          {/* 06. KONTAK CEPAT & PENJADWALAN */}
          <QuickContactSection
            settings={settings}
            units={units}
            preselectedUnit={preselectedContactUnit}
          />
        </main>
      )}

      {/* Quiet Editorial Footer (Public view only) */}
      {activeView === 'public' && (
        <footer className="border-t border-[#E3DDD3] bg-[#FAF8F4] py-10">
          <div className="max-w-[1280px] mx-auto px-5 md:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-[#666159]">
            <div>
              <p className="font-display text-xl font-semibold text-[#1C1B18]">
                {settings.developerName}
              </p>
              <p className="mt-1">{settings.officeAddress}</p>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={() => scrollToSection('hunian')}
                className="hover:text-[#1C1B18] cursor-pointer"
              >
                Koleksi Hunian
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('tur-360')}
                className="hover:text-[#1C1B18] cursor-pointer"
              >
                Tur 360°
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('lokasi')}
                className="hover:text-[#1C1B18] cursor-pointer"
              >
                Peta Lokasi
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('berita')}
                className="hover:text-[#1C1B18] cursor-pointer"
              >
                Berita Properti
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('faq')}
                className="hover:text-[#1C1B18] cursor-pointer"
              >
                FAQ Pembeli
              </button>
            </div>
            <p className="font-mono">
              © {new Date().getFullYear()} {settings.developerName}
            </p>
          </div>
        </footer>
      )}

      {/* Floating Quick WhatsApp Action (Public view only, compact <15% height) */}
      {activeView === 'public' && (
        <a
          href={`https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(
            `Halo tim ${settings.developerName}, saya ingin informasi ketersediaan unit terbaru.`,
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Konsultasi cepat via WhatsApp"
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 bg-[#1C1B18] text-[#FAF8F4] text-xs font-semibold rounded-xl shadow-lg border border-white/10 hover:bg-[#9A6B3F] transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          <span className="hidden sm:inline">Konsultasi Cepat</span>
        </a>
      )}

      {/* Fullscreen 360° Tour Modal */}
      {activeModalTourUnit && modalTourState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Tur 360 ${activeModalTourUnit.name}`}
          className="fixed inset-0 z-50 bg-[#1C1B18]"
        >
          <VirtualTour360Viewer
            unit={activeModalTourUnit}
            initialRoomId={modalTourState.roomId}
            isFullscreenModal
            onCloseModal={() => setModalTourState(null)}
            onRequestSchedule={(unitName) => {
              setModalTourState(null);
              handleScheduleUnit(unitName);
            }}
          />
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApplication />
    </ErrorBoundary>
  );
}
