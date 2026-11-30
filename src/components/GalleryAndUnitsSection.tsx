import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Bath,
  Calculator,
  Car,
  Compass,
  Maximize2,
  MessageCircle,
  RotateCcw,
  Ruler,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildUnitWhatsAppUrl,
  calculateLoanPrincipal,
  calculateMonthlyKpr,
  formatIdr,
  formatIdrFull,
  formatWhatsAppDisplay,
  normalizeKprSettings,
} from '../lib/formatters';
import type {
  GalleryCategory,
  GalleryItem,
  KprSettings,
  MarketingContact,
  Unit,
  UnitStatus,
} from '../types';
import { MarketingAvatar } from './MarketingAvatar';
import { ResilientImage } from './ResilientImage';

interface GalleryAndUnitsSectionProps {
  units: Unit[];
  galleryItems: GalleryItem[];
  marketingContacts: MarketingContact[];
  developerName: string;
  kprSettings?: KprSettings;
  showUnitAvailability?: boolean;
  onLaunchTour: (unit: Unit, roomId?: string) => void;
  onScheduleUnit: (unitName: string) => void;
}

const STATUS_FILTERS: Array<'Semua' | UnitStatus> = ['Semua', 'Tersedia', 'Terbatas', 'Terjual'];
const GALLERY_FILTERS: Array<'Semua' | GalleryCategory> = [
  'Semua',
  'Eksterior',
  'Interior',
  'Fasilitas',
  'Progres',
];

const STATUS_TEXT_COLORS: Record<UnitStatus, string> = {
  Tersedia: 'text-[#2E6F40]',
  Terbatas: 'text-[#B4690E]',
  Terjual: 'text-[#B42318]',
};

export function GalleryAndUnitsSection({
  units,
  galleryItems,
  marketingContacts,
  developerName,
  kprSettings,
  showUnitAvailability = true,
  onLaunchTour,
  onScheduleUnit,
}: GalleryAndUnitsSectionProps) {
  const effectiveKpr = useMemo(() => normalizeKprSettings(kprSettings), [kprSettings]);

  const [statusFilter, setStatusFilter] = useState<'Semua' | UnitStatus>('Semua');
  const [clusterFilter, setClusterFilter] = useState<string>('Semua');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [activeUnitPhotoIdx, setActiveUnitPhotoIdx] = useState<number>(0);

  const selectedUnit = useMemo(() => {
    if (!selectedUnitId) return null;
    return units.find((u) => u.id === selectedUnitId) ?? null;
  }, [units, selectedUnitId]);

  // KPR Simulator state inside detail modal (seeded & synced with admin settings)
  const [dpPercent, setDpPercent] = useState<number>(() => effectiveKpr.defaultDpPercent);
  const [tenorYears, setTenorYears] = useState<number>(() => effectiveKpr.defaultTenorYears);
  const [interestRatePercent, setInterestRatePercent] = useState<number>(
    () => effectiveKpr.annualInterestRatePercent,
  );

  useEffect(() => {
    setDpPercent(effectiveKpr.defaultDpPercent);
    setTenorYears(effectiveKpr.defaultTenorYears);
    setInterestRatePercent(effectiveKpr.annualInterestRatePercent);
  }, [
    effectiveKpr.defaultDpPercent,
    effectiveKpr.defaultTenorYears,
    effectiveKpr.annualInterestRatePercent,
    selectedUnit?.id,
  ]);

  useEffect(() => {
    if (!selectedUnit) return;
    const maxIdx = Math.max(0, selectedUnit.galleryImages.length - 1);
    if (activeUnitPhotoIdx > maxIdx) {
      setActiveUnitPhotoIdx(maxIdx);
    }
  }, [selectedUnit, activeUnitPhotoIdx]);

  // Gallery state
  const [galleryCategory, setGalleryCategory] = useState<'Semua' | GalleryCategory>('Semua');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const clusterOptions = useMemo(() => {
    const unique = Array.from(new Set(units.map((u) => u.cluster)));
    return ['Semua', ...unique];
  }, [units]);

  useEffect(() => {
    if (!showUnitAvailability && statusFilter !== 'Semua') {
      setStatusFilter('Semua');
    }
  }, [showUnitAvailability, statusFilter]);

  const filteredUnits = useMemo(() => {
    return units.filter((u) => {
      if (showUnitAvailability && statusFilter !== 'Semua' && u.status !== statusFilter) return false;
      if (clusterFilter !== 'Semua' && u.cluster !== clusterFilter) return false;
      return true;
    });
  }, [units, statusFilter, clusterFilter, showUnitAvailability]);

  const filteredGallery = useMemo(() => {
    return galleryItems.filter(
      (item) => galleryCategory === 'Semua' || item.category === galleryCategory,
    );
  }, [galleryItems, galleryCategory]);

  // Keyboard support for modals & lightbox
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedUnitId(null);
        setLightboxIndex(null);
      } else if (lightboxIndex !== null && filteredGallery.length > 0) {
        if (e.key === 'ArrowRight') {
          setLightboxIndex((prev) =>
            prev === null ? null : (prev + 1) % filteredGallery.length,
          );
        } else if (e.key === 'ArrowLeft') {
          setLightboxIndex((prev) =>
            prev === null
              ? null
              : (prev - 1 + filteredGallery.length) % filteredGallery.length,
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, filteredGallery.length]);

  const activeLightboxItem =
    lightboxIndex !== null ? filteredGallery[lightboxIndex] || null : null;

  return (
    <>
      {/* 01. Katalog Unit Perumahan */}
      <section id="hunian" className="py-20 md:py-24 border-t border-[#E3DDD3]">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-mono text-[#9A6B3F] mb-2">
                01. Koleksi Unit & Klaster Hunian
              </p>
              <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[#1C1B18] text-balance">
                Pilihan Tipe Hunian Tropis Modern
              </h2>
              <p className="mt-3 text-base text-[#666159] leading-relaxed">
                Setiap tipe unit dilengkapi dokumen legalitas lengkap serta akses Tur Virtual 360°
                multi-ruangan untuk inspeksi detail tata ruang dari mana saja.
              </p>
            </div>

            {/* Interactive Filters */}
            <div className="flex flex-wrap items-center gap-3">
              {showUnitAvailability && (
                <div className="inline-flex items-center gap-1 p-1 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                  {STATUS_FILTERS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === st
                          ? 'bg-[#1C1B18] text-[#FAF8F4]'
                          : 'text-[#666159] hover:text-[#1C1B18]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}

              <select
                aria-label="Filter klaster"
                value={clusterFilter}
                onChange={(e) => setClusterFilter(e.target.value)}
                className="px-3.5 py-2 text-xs font-medium bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
              >
                {clusterOptions.map((cl) => (
                  <option key={cl} value={cl}>
                    {cl === 'Semua' ? 'Semua Klaster' : cl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredUnits.length === 0 ? (
            <div className="p-12 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl text-center">
              <p className="text-base font-medium text-[#1C1B18] mb-2">
                Tidak ada unit yang sesuai dengan filter saat ini
              </p>
              <p className="text-sm text-[#666159] mb-4">
                Coba ubah filter status atau pilih semua klaster untuk melihat koleksi lengkap.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Semua');
                  setClusterFilter('Semua');
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg hover:bg-[#7D5530] cursor-pointer"
              >
                Tampilkan Semua Unit
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {filteredUnits.map((unit) => (
                <article
                  key={unit.id}
                  className="bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl overflow-hidden flex flex-col justify-between transition-colors hover:border-[#C7BCAA]"
                >
                  <div>
                    <div
                      onClick={() => {
                        setSelectedUnitId(unit.id);
                        setActiveUnitPhotoIdx(0);
                      }}
                      className="relative aspect-[4/3] bg-[#EFECE6] overflow-hidden cursor-pointer group"
                    >
                      <ResilientImage
                        src={unit.heroImage}
                        alt={unit.name}
                        fallbackTitle={unit.name}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>

                    <div className="p-6 md:p-7">
                      {/* Unboxed Metadata with Typographic Separators (Zero-Pill Discipline) */}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#666159] mb-2">
                        <span>{unit.cluster}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{unit.typeLabel}</span>
                        {showUnitAvailability && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${STATUS_TEXT_COLORS[unit.status]}`}>
                              {unit.status}
                            </span>
                          </>
                        )}
                      </div>

                      {(() => {
                        const trimmedDescription = unit.description?.trim();
                        return (
                          <>
                            <div
                              className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 ${
                                trimmedDescription ? 'mb-3' : 'mb-5'
                              }`}
                            >
                              <h3 className="font-display text-2xl md:text-3xl font-semibold text-[#1C1B18]">
                                {unit.name}
                              </h3>
                              <span className="font-mono tabular-nums text-base md:text-lg font-medium text-[#9A6B3F] whitespace-nowrap">
                                {formatIdr(unit.priceIdr)}
                              </span>
                            </div>

                            {trimmedDescription && (
                              <p className="text-sm text-[#666159] leading-relaxed line-clamp-2 mb-5">
                                {trimmedDescription}
                              </p>
                            )}
                          </>
                        );
                      })()}

                      {/* Clean Tabular Spec Strip */}
                      <div className="grid grid-cols-4 gap-3 pt-4 border-t border-[#E3DDD3] text-xs">
                        <div>
                          <span className="block text-[#666159]">Luas Tanah</span>
                          <span className="font-mono font-medium text-[#1C1B18] mt-0.5 block">
                            {unit.landAreaSqm} m²
                          </span>
                        </div>
                        <div>
                          <span className="block text-[#666159]">Bangunan</span>
                          <span className="font-mono font-medium text-[#1C1B18] mt-0.5 block">
                            {unit.buildingAreaSqm} m²
                          </span>
                        </div>
                        <div>
                          <span className="block text-[#666159]">Kamar</span>
                          <span className="font-mono font-medium text-[#1C1B18] mt-0.5 block">
                            {unit.bedrooms} KT · {unit.bathrooms} KM
                          </span>
                        </div>
                        <div>
                          <span className="block text-[#666159]">Tur 360°</span>
                          <span className="font-mono font-medium text-[#1C1B18] mt-0.5 block">
                            {unit.virtualTourRooms.length} Ruang
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Multi-Marketing Contacts on Each Hunian Card */}
                  {marketingContacts.length > 0 && (
                    <div className="px-6 md:px-7 pb-4 pt-3.5 border-t border-[#E3DDD3]">
                      <p className="text-[11px] font-mono text-[#666159] mb-2">
                        Hubungi Marketing Unit
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {marketingContacts.map((contact) => (
                          <a
                            key={contact.id}
                            href={buildUnitWhatsAppUrl(
                              contact.whatsappNumber,
                              contact.name,
                              unit,
                              developerName,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 px-3 py-2 bg-[#F2EFE9]/75 border border-[#E3DDD3] rounded-lg hover:border-[#9A6B3F] hover:bg-white transition-colors group"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <MarketingAvatar
                                name={contact.name}
                                photoUrl={contact.photoUrl}
                                size="sm"
                              />
                              <span className="text-xs font-medium text-[#1C1B18] truncate">
                                {contact.name}
                              </span>
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#666159] group-hover:text-[#9A6B3F] whitespace-nowrap shrink-0">
                              {formatWhatsAppDisplay(contact.whatsappNumber)}
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Card Footer Actions */}
                  <div className="px-6 md:px-7 pb-6 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onLaunchTour(unit)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Compass className="w-4 h-4" />
                      <span>Mulai Tur 360°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUnitId(unit.id);
                        setActiveUnitPhotoIdx(0);
                      }}
                      className="px-4 py-2.5 bg-[#F2EFE9] text-[#1C1B18] border border-[#E3DDD3] text-xs font-semibold rounded-lg hover:bg-[#EAE4D8] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Detail & KPR
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Galeri Kawasan Interaktif */}
      <section id="galeri" className="py-20 md:py-24 border-t border-[#E3DDD3] bg-[#F2EFE9]/55">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-xs font-mono text-[#9A6B3F] mb-2">
                Galeri Visual Kawasan
              </p>
              <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-[#1C1B18] text-balance">
                Kurasi Arsitektur, Interior & Progres Lapangan
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl self-start">
              {GALLERY_FILTERS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGalleryCategory(cat)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    galleryCategory === cat
                      ? 'bg-[#9A6B3F] text-white'
                      : 'text-[#666159] hover:text-[#1C1B18]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredGallery.length === 0 ? (
            <div className="p-10 bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl text-center">
              <p className="text-sm text-[#666159]">
                Belum ada foto galeri pada kategori {galleryCategory}.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {filteredGallery.map((item, idx) => {
                const isLead = idx === 0 && filteredGallery.length >= 4;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className={`group relative overflow-hidden rounded-2xl border border-[#E3DDD3] bg-[#FAF8F4] text-left cursor-pointer ${
                      isLead ? 'sm:col-span-2 sm:row-span-2 aspect-[4/3] sm:aspect-auto sm:min-h-[420px]' : 'aspect-[4/3]'
                    }`}
                  >
                    <ResilientImage
                      src={item.imageUrl}
                      alt={item.title}
                      fallbackTitle={item.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent p-5 flex flex-col justify-end">
                      <span className="text-[11px] font-mono text-[#E8D5BD] mb-1">
                        {item.category}
                      </span>
                      <span className="font-display text-xl text-white font-semibold leading-snug">
                        {item.title}
                      </span>
                      <span className="text-xs text-white/80 mt-1 line-clamp-1">
                        {item.caption}
                      </span>
                    </div>
                    <span className="absolute top-3.5 right-3.5 w-8 h-8 rounded-lg bg-[#1C1B18]/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="w-4 h-4" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Unit Detail & KPR Simulator Modal */}
      {selectedUnit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detail unit ${selectedUnit.name}`}
          className="fixed inset-0 z-50 bg-[#1C1B18]/75 flex items-center justify-center p-4 md:p-6 overflow-y-auto"
          onClick={() => setSelectedUnitId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl overflow-hidden shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#E3DDD3] flex items-center justify-between gap-4 sticky top-0 bg-[#FAF8F4] z-10">
              <div>
                <p className="text-xs text-[#666159]">
                  {selectedUnit.cluster} · <span className="font-mono">{selectedUnit.typeLabel}</span>
                  {showUnitAvailability && (
                    <>
                      {' '}·{' '}
                      <span className={`font-semibold ${STATUS_TEXT_COLORS[selectedUnit.status]}`}>
                        {selectedUnit.status}
                      </span>
                    </>
                  )}
                </p>
                <h3 className="font-display text-2xl font-semibold text-[#1C1B18]">
                  {selectedUnit.name}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup detail unit"
                onClick={() => setSelectedUnitId(null)}
                className="w-10 h-10 rounded-lg border border-[#E3DDD3] flex items-center justify-center text-[#1C1B18] hover:bg-[#F2EFE9] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-8">
              {/* Interactive Photo Strip */}
              <div>
                <div className="aspect-[16/9] rounded-xl overflow-hidden bg-[#EFECE6] border border-[#E3DDD3] mb-3">
                  <ResilientImage
                    src={
                      selectedUnit.galleryImages[activeUnitPhotoIdx] || selectedUnit.heroImage
                    }
                    alt={selectedUnit.name}
                    fallbackTitle={selectedUnit.name}
                  />
                </div>
                <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                  {selectedUnit.galleryImages.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => setActiveUnitPhotoIdx(idx)}
                      className={`w-24 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                        activeUnitPhotoIdx === idx ? 'border-[#9A6B3F]' : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <ResilientImage src={imgUrl} alt={`${selectedUnit.name} foto ${idx + 1}`} />
                    </button>
                  ))}
                </div>
              </div>

              {/* Specs & Description */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
                <div className="md:col-span-7 space-y-5">
                  <div>
                    <p className="text-xs font-mono text-[#9A6B3F] mb-1">Harga Penawaran Resmi</p>
                    <p className="font-mono text-2xl md:text-3xl font-semibold text-[#1C1B18]">
                      {formatIdrFull(selectedUnit.priceIdr)}
                    </p>
                  </div>

                  {selectedUnit.description?.trim() && (
                    <p className="text-sm text-[#666159] leading-relaxed">
                      {selectedUnit.description.trim()}
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
                    <div className="flex items-center gap-2.5">
                      <Ruler className="w-4 h-4 text-[#9A6B3F]" />
                      <div>
                        <span className="block text-[11px] text-[#666159]">LT / LB</span>
                        <span className="font-mono text-xs font-semibold">
                          {selectedUnit.landAreaSqm}/{selectedUnit.buildingAreaSqm} m²
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <BedDouble className="w-4 h-4 text-[#9A6B3F]" />
                      <div>
                        <span className="block text-[11px] text-[#666159]">Kamar Tidur</span>
                        <span className="font-mono text-xs font-semibold">
                          {selectedUnit.bedrooms} Ruang
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Bath className="w-4 h-4 text-[#9A6B3F]" />
                      <div>
                        <span className="block text-[11px] text-[#666159]">Kamar Mandi</span>
                        <span className="font-mono text-xs font-semibold">
                          {selectedUnit.bathrooms} Ruang
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Car className="w-4 h-4 text-[#9A6B3F]" />
                      <div>
                        <span className="block text-[11px] text-[#666159]">Carport</span>
                        <span className="font-mono text-xs font-semibold">
                          {selectedUnit.carports} Mobil
                        </span>
                      </div>
                    </div>
                  </div>

                  {selectedUnit.highlights.length > 0 && (
                    <div>
                      <h4 className="text-sm font-semibold text-[#1C1B18] mb-2.5">
                        Keunggulan & Spesifikasi Teknis
                      </h4>
                      <ul className="space-y-2 text-sm text-[#666159]">
                        {selectedUnit.highlights.map((hl, i) => (
                          <li key={i} className="flex items-start gap-2.5">
                            <span className="font-mono text-xs text-[#9A6B3F] mt-0.5 tabular-nums">
                              {String(i + 1).padStart(2, '0')}.
                            </span>
                            <span>{hl}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Interactive KPR Calculator */}
                <div className="md:col-span-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl p-5 flex flex-col justify-between space-y-5">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-[#9A6B3F]" />
                        <h4 className="text-sm font-semibold text-[#1C1B18]">
                          Simulasi Cicilan KPR
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[#666159]">
                        Acuan {effectiveKpr.annualInterestRatePercent.toFixed(2).replace('.', ',')}% p.a.
                      </span>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs mb-1.5">
                          <span className="text-[#666159]">Uang Muka (DP)</span>
                          <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                            {dpPercent}% ({formatIdr(selectedUnit.priceIdr * (dpPercent / 100))})
                          </span>
                        </div>
                        <input
                          type="range"
                          min={effectiveKpr.minDpPercent}
                          max={effectiveKpr.maxDpPercent}
                          step={
                            effectiveKpr.minDpPercent % 5 === 0 &&
                            effectiveKpr.maxDpPercent % 5 === 0
                              ? 5
                              : 1
                          }
                          disabled={effectiveKpr.minDpPercent >= effectiveKpr.maxDpPercent}
                          value={dpPercent}
                          onChange={(e) => setDpPercent(Number(e.target.value))}
                          className="w-full accent-[#9A6B3F] cursor-pointer disabled:opacity-60"
                        />
                        <div className="flex justify-between text-[10px] font-mono tabular-nums text-[#666159] mt-0.5">
                          <span>Min {effectiveKpr.minDpPercent}%</span>
                          <span>Maks {effectiveKpr.maxDpPercent}%</span>
                        </div>
                      </div>

                      <div>
                        {(() => {
                          const rateMin = Math.min(2, effectiveKpr.annualInterestRatePercent);
                          const rateMax = Math.max(15, effectiveKpr.annualInterestRatePercent);
                          const isOfficialRate =
                            Math.abs(interestRatePercent - effectiveKpr.annualInterestRatePercent) <
                            0.005;
                          return (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                                <span className="text-[#666159]">Suku Bunga (% p.a.)</span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                                    {interestRatePercent.toFixed(2).replace('.', ',')}% p.a.
                                  </span>
                                  {!isOfficialRate && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInterestRatePercent(
                                          effectiveKpr.annualInterestRatePercent,
                                        )
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9A6B3F] hover:text-[#7D5530] underline underline-offset-2 whitespace-nowrap cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Reset</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                              <input
                                type="range"
                                min={rateMin}
                                max={rateMax}
                                step={0.1}
                                value={interestRatePercent}
                                onChange={(e) => setInterestRatePercent(Number(e.target.value))}
                                className="w-full accent-[#9A6B3F] cursor-pointer"
                              />
                              <div className="flex justify-between text-[10px] font-mono tabular-nums text-[#666159] mt-0.5">
                                <span>{rateMin.toFixed(1).replace('.', ',')}%</span>
                                <span>
                                  {isOfficialRate ? 'Menggunakan suku bunga resmi' : 'Simulasi kustom'}
                                </span>
                                <span>{rateMax.toFixed(1).replace('.', ',')}%</span>
                              </div>
                            </>
                          );
                        })()}
                      </div>

                      <div>
                        <span className="block text-xs text-[#666159] mb-1.5">
                          Jangka Waktu (Tenor)
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {effectiveKpr.tenorOptionsYears.map((yr) => (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => setTenorYears(yr)}
                              className={`py-2 text-xs font-mono tabular-nums font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                                tenorYears === yr
                                  ? 'bg-[#1C1B18] text-white border-[#1C1B18]'
                                  : 'bg-[#FAF8F4] text-[#1C1B18] border-[#E3DDD3] hover:border-[#9A6B3F]'
                              }`}
                            >
                              {yr} Tahun
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-4 border-t border-[#E3DDD3] space-y-2">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-[#666159]">Pokok Pinjaman</span>
                          <span className="font-mono tabular-nums font-semibold text-[#1C1B18]">
                            {formatIdrFull(calculateLoanPrincipal(selectedUnit.priceIdr, dpPercent))}
                          </span>
                        </div>
                        <div>
                          <span className="block text-xs text-[#666159]">
                            Estimasi Angsuran / Bulan ({interestRatePercent.toFixed(2).replace('.', ',')}%
                            p.a. · {tenorYears} thn)
                          </span>
                          <span className="font-mono tabular-nums text-2xl font-semibold text-[#9A6B3F] mt-1 block">
                            {formatIdrFull(
                              calculateMonthlyKpr(
                                selectedUnit.priceIdr,
                                dpPercent,
                                interestRatePercent,
                                tenorYears,
                              ),
                            )}
                          </span>
                        </div>
                        {effectiveKpr.rateNote && (
                          <p className="text-[11px] text-[#666159] leading-relaxed">
                            {effectiveKpr.rateNote}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedUnit;
                        setSelectedUnitId(null);
                        onLaunchTour(target);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] transition-colors cursor-pointer"
                    >
                      <Compass className="w-4 h-4" />
                      <span>Buka Tur Virtual 360° Unit Ini</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const unitName = selectedUnit.name;
                        setSelectedUnitId(null);
                        onScheduleUnit(unitName);
                      }}
                      className="w-full px-4 py-3 bg-[#FAF8F4] text-[#1C1B18] border border-[#E3DDD3] text-xs font-semibold rounded-lg hover:bg-[#EAE4D8] transition-colors cursor-pointer"
                    >
                      Jadwalkan Kunjungan Lokasi
                    </button>
                  </div>
                </div>
              </div>

              {/* Multi-Marketing Contacts inside Unit Detail Modal */}
              {marketingContacts.length > 0 && (
                <div className="pt-6 border-t border-[#E3DDD3]">
                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 mb-3">
                    <h4 className="text-sm font-semibold text-[#1C1B18]">
                      Kontak Marketing Unit {selectedUnit.name}
                    </h4>
                    <span className="text-xs text-[#666159]">
                      Konsultasi langsung via WhatsApp dengan tim pemasaran resmi
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {marketingContacts.map((contact) => (
                      <a
                        key={contact.id}
                        href={buildUnitWhatsAppUrl(
                          contact.whatsappNumber,
                          contact.name,
                          selectedUnit,
                          developerName,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 p-3.5 bg-[#F2EFE9]/75 border border-[#E3DDD3] rounded-xl hover:border-[#9A6B3F] hover:bg-white transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <MarketingAvatar
                            name={contact.name}
                            photoUrl={contact.photoUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <span className="block text-sm font-semibold text-[#1C1B18] truncate">
                              {contact.name}
                            </span>
                            <span className="block text-xs font-mono tabular-nums text-[#666159] mt-0.5">
                              {formatWhatsAppDisplay(contact.whatsappNumber)}
                            </span>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C1B18] text-[#FAF8F4] text-[11px] font-semibold rounded-lg group-hover:bg-[#9A6B3F] transition-colors whitespace-nowrap shrink-0">
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox for Gallery */}
      {activeLightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxItem.title}
          className="fixed inset-0 z-50 bg-[#1C1B18]/92 flex items-center justify-center p-4 md:p-8"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full flex flex-col gap-4"
          >
            <div className="flex items-center justify-between text-[#FAF8F4]">
              <div>
                <p className="text-xs font-mono text-[#D6C2A8]">
                  {activeLightboxItem.category} · {(lightboxIndex ?? 0) + 1} / {filteredGallery.length}
                </p>
                <h3 className="font-display text-2xl font-semibold">
                  {activeLightboxItem.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup galeri"
                onClick={() => setLightboxIndex(null)}
                className="w-10 h-10 rounded-lg bg-white/10 text-white hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative aspect-[16/10] bg-black rounded-xl overflow-hidden border border-white/10">
              <ResilientImage
                src={activeLightboxItem.imageUrl}
                alt={activeLightboxItem.title}
                className="w-full h-full object-contain"
              />
              {filteredGallery.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Foto sebelumnya"
                    onClick={() =>
                      setLightboxIndex((prev) =>
                        prev === null
                          ? 0
                          : (prev - 1 + filteredGallery.length) % filteredGallery.length,
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg bg-[#1C1B18]/80 text-white hover:bg-[#9A6B3F] flex items-center justify-center cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Foto berikutnya"
                    onClick={() =>
                      setLightboxIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % filteredGallery.length,
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg bg-[#1C1B18]/80 text-white hover:bg-[#9A6B3F] flex items-center justify-center cursor-pointer"
                  >
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <p className="text-sm text-[#E5DFD5] max-w-2xl">{activeLightboxItem.caption}</p>
          </div>
        </div>
      )}
    </>
  );
}
