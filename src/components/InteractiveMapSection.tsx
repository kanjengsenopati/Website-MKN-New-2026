import { Compass, ExternalLink, MapPin, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useState } from 'react';
import { GOOGLE_MAPS_EMBED_URL } from '../data/seedData';
import type { MapCategory, MapLayer, MapPoint } from '../types';

type MapTabMode = 'google' | MapLayer;

interface InteractiveMapSectionProps {
  points: MapPoint[];
  officeAddress: string;
  mapsExternalUrl: string;
}

const CATEGORY_OPTIONS: Array<'Semua' | MapCategory> = [
  'Semua',
  'Klaster',
  'Transportasi',
  'Kesehatan',
  'Pendidikan',
  'Komersial',
];

const CATEGORY_COLORS: Record<MapCategory, string> = {
  Klaster: '#9A6B3F',
  Transportasi: '#1E40AF',
  Kesehatan: '#2E6F40',
  Pendidikan: '#7C3AED',
  Komersial: '#B4690E',
};

export function InteractiveMapSection({
  points,
  officeAddress,
  mapsExternalUrl,
}: InteractiveMapSectionProps) {
  const [activeLayer, setActiveLayer] = useState<MapTabMode>('google');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | MapCategory>('Semua');
  const [selectedPointId, setSelectedPointId] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const layerPoints = useMemo(() => {
    const targetLayer: MapLayer = activeLayer === 'masterplan' ? 'masterplan' : 'regional';
    return points.filter((p) => {
      if (p.mapLayer !== targetLayer) return false;
      if (activeLayer !== 'google' && selectedCategory !== 'Semua' && p.category !== selectedCategory) {
        return false;
      }
      return true;
    });
  }, [points, activeLayer, selectedCategory]);

  const activePoint = useMemo(() => {
    return layerPoints.find((p) => p.id === selectedPointId) || layerPoints[0] || null;
  }, [layerPoints, selectedPointId]);

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <section id="lokasi" className="py-20 md:py-24 border-t border-[#E3DDD3]">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-mono text-[#9A6B3F] mb-2">
              03. Lokasi & Aksesibilitas Kawasan
            </p>
            <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[#1C1B18] text-balance">
              Peta Kawasan Terpadu & Masterplan Klaster
            </h2>
            <p className="mt-3 text-base text-[#666159] leading-relaxed">
              Lihat posisi langsung Perumahan Kemala Nawasena Residence di Google Maps serta
              telusuri konektivitas koridor Lingkar Selatan Salatiga dan rencana tapak klaster
              secara interaktif.
            </p>
          </div>

          {/* Layer Mode Switcher */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl self-start">
            <button
              type="button"
              onClick={() => {
                setActiveLayer('google');
                setSelectedCategory('Semua');
                handleReset();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeLayer === 'google'
                  ? 'bg-[#1C1B18] text-[#FAF8F4]'
                  : 'text-[#666159] hover:text-[#1C1B18]'
              }`}
            >
              Google Maps
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveLayer('regional');
                setSelectedCategory('Semua');
                handleReset();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeLayer === 'regional'
                  ? 'bg-[#1C1B18] text-[#FAF8F4]'
                  : 'text-[#666159] hover:text-[#1C1B18]'
              }`}
            >
              Peta Akses Kawasan
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveLayer('masterplan');
                setSelectedCategory('Semua');
                handleReset();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeLayer === 'masterplan'
                  ? 'bg-[#1C1B18] text-[#FAF8F4]'
                  : 'text-[#666159] hover:text-[#1C1B18]'
              }`}
            >
              Masterplan Klaster
            </button>
          </div>
        </div>

        {/* Category Filter Tabs (shown for vector pin modes) */}
        {activeLayer !== 'google' && (
          <div className="flex flex-wrap items-center gap-2 mb-6">
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#9A6B3F] text-white border-[#9A6B3F]'
                    : 'bg-[#FAF8F4] text-[#666159] border-[#E3DDD3] hover:border-[#9A6B3F] hover:text-[#1C1B18]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Interactive Map + Adjacent Directory */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Map Viewport Container */}
          {activeLayer === 'google' ? (
            <div className="lg:col-span-8 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl overflow-hidden flex flex-col min-h-[440px] md:min-h-[520px]">
              <iframe
                src={GOOGLE_MAPS_EMBED_URL}
                title="Peta Lokasi Perumahan Kemala Nawasena Residence Salatiga"
                className="w-full flex-1 min-h-[380px] md:min-h-[440px] border-0"
                allowFullScreen
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
              />
              <div className="bg-[#FAF8F4] border-t border-[#E3DDD3] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#666159] mb-1">
                    <span className="font-semibold text-[#9A6B3F]">Google Maps Resmi</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">-7.333132, 110.4801682</span>
                  </div>
                  <h3 className="font-semibold text-sm text-[#1C1B18]">
                    Perumahan Kemala Nawasena Residence Salatiga
                  </h3>
                  <p className="text-xs text-[#666159] mt-0.5">{officeAddress}</p>
                </div>

                <a
                  href={mapsExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Buka Rute Google Maps</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : (
            <div className="lg:col-span-8 relative bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl overflow-hidden min-h-[440px] md:min-h-[520px]">
              {/* Map Controls */}
              <div className="absolute top-4 right-4 z-20 flex flex-col gap-1.5 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl p-1.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
                  aria-label="Perbesar peta"
                  className="p-2 rounded-lg hover:bg-[#F2EFE9] text-[#1C1B18] cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.25).toFixed(2))))}
                  aria-label="Perkecil peta"
                  className="p-2 rounded-lg hover:bg-[#F2EFE9] text-[#1C1B18] cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Atur ulang posisi peta"
                  className="p-2 rounded-lg hover:bg-[#F2EFE9] text-[#1C1B18] cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              {/* Compass & Legend */}
              <div className="absolute top-4 left-4 z-20 flex items-center gap-2 bg-[#FAF8F4]/95 border border-[#E3DDD3] rounded-lg px-3 py-1.5 text-xs text-[#666159]">
                <Compass className="w-3.5 h-3.5 text-[#9A6B3F]" />
                <span className="font-mono">
                  {activeLayer === 'regional'
                    ? 'Radius 5 km · Skala Interaktif'
                    : 'Siteplan 24 Hektar'}
                </span>
              </div>

              {/* Pannable & Zoomable Canvas */}
              <div
                className={`w-full h-full min-h-[440px] md:min-h-[520px] ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                onMouseDown={() => setIsDragging(true)}
                onMouseUp={() => setIsDragging(false)}
                onMouseLeave={() => setIsDragging(false)}
                onMouseMove={(e) => {
                  if (!isDragging) return;
                  setPan((prev) => ({
                    x: Math.max(-180, Math.min(180, prev.x + e.movementX)),
                    y: Math.max(-140, Math.min(140, prev.y + e.movementY)),
                  }));
                }}
              >
                <div
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  }}
                  className="relative w-full h-full min-h-[440px] md:min-h-[520px] transition-transform duration-150 origin-center"
                >
                  {/* Architectural Map Vector Layer */}
                  <svg
                    viewBox="0 0 1000 620"
                    preserveAspectRatio="xMidYMid slice"
                    className="w-full h-full min-h-[440px] md:min-h-[520px]"
                  >
                    <rect width="1000" height="620" fill="#F2EFE9" />

                    {/* Subtle architectural grid */}
                    {Array.from({ length: 12 }).map((_, i) => (
                      <line
                        key={`v-${i}`}
                        x1={(i + 1) * 80}
                        y1="0"
                        x2={(i + 1) * 80}
                        y2="620"
                        stroke="#E5DFD4"
                        strokeWidth="1"
                      />
                    ))}
                    {Array.from({ length: 7 }).map((_, i) => (
                      <line
                        key={`h-${i}`}
                        x1="0"
                        y1={(i + 1) * 80}
                        x2="1000"
                        y2={(i + 1) * 80}
                        stroke="#E5DFD4"
                        strokeWidth="1"
                      />
                    ))}

                    {activeLayer === 'regional' ? (
                      <>
                        {/* Greenbelt & River */}
                        <path
                          d="M 0 470 Q 260 410 520 460 T 1000 390 L 1000 620 L 0 620 Z"
                          fill="#E5ECE2"
                        />
                        <path
                          d="M 0 510 Q 320 460 640 500 T 1000 450"
                          fill="none"
                          stroke="#C4D6C0"
                          strokeWidth="12"
                        />

                        {/* Toll Highway & Arterial Corridors */}
                        <path
                          d="M 70 110 C 310 170 670 120 940 190"
                          fill="none"
                          stroke="#D8CFC0"
                          strokeWidth="18"
                        />
                        <path
                          d="M 70 110 C 310 170 670 120 940 190"
                          fill="none"
                          stroke="#FAF8F4"
                          strokeWidth="2"
                          strokeDasharray="10 8"
                        />
                        <path
                          d="M 500 40 L 500 580"
                          fill="none"
                          stroke="#DDD5C7"
                          strokeWidth="12"
                        />
                        <path
                          d="M 120 340 L 890 310"
                          fill="none"
                          stroke="#DDD5C7"
                          strokeWidth="10"
                        />

                        {/* Estate Boundary Footprint */}
                        <circle
                          cx="500"
                          cy="322"
                          r="86"
                          fill="#9A6B3F"
                          fillOpacity="0.1"
                          stroke="#9A6B3F"
                          strokeDasharray="5 5"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx="500"
                          cy="322"
                          r="165"
                          fill="none"
                          stroke="#9A6B3F"
                          strokeOpacity="0.22"
                          strokeWidth="1"
                        />
                      </>
                    ) : (
                      <>
                        {/* Masterplan 24 Ha Layout */}
                        <rect
                          x="130"
                          y="80"
                          width="740"
                          height="460"
                          rx="28"
                          fill="#EAE4D8"
                          stroke="#C9BFA9"
                          strokeWidth="2"
                        />
                        {/* Central Botanical Park */}
                        <rect
                          x="420"
                          y="220"
                          width="230"
                          height="180"
                          rx="24"
                          fill="#DFE9DC"
                          stroke="#B4C7AE"
                          strokeWidth="2"
                        />
                        {/* Cluster Zones */}
                        <rect
                          x="175"
                          y="125"
                          width="210"
                          height="190"
                          rx="16"
                          fill="#FAF8F4"
                          stroke="#C9BFA9"
                          strokeWidth="1.5"
                        />
                        <rect
                          x="600"
                          y="115"
                          width="220"
                          height="165"
                          rx="16"
                          fill="#FAF8F4"
                          stroke="#C9BFA9"
                          strokeWidth="1.5"
                        />
                        <rect
                          x="195"
                          y="365"
                          width="230"
                          height="140"
                          rx="16"
                          fill="#FAF8F4"
                          stroke="#C9BFA9"
                          strokeWidth="1.5"
                        />
                        {/* Boulevard Spine */}
                        <path
                          d="M 150 340 L 850 340 M 495 95 L 495 525"
                          stroke="#D4C9B6"
                          strokeWidth="16"
                          strokeLinecap="round"
                        />
                      </>
                    )}
                  </svg>

                  {/* Interactive HTML Pin Overlay */}
                  {layerPoints.map((pt) => {
                    const isSelected = activePoint?.id === pt.id;
                    const pinColor = CATEGORY_COLORS[pt.category] || '#9A6B3F';
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPointId(pt.id);
                        }}
                        style={{
                          left: `${pt.xPercent}%`,
                          top: `${pt.yPercent}%`,
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-transform cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#1C1B18] text-[#FAF8F4] border-[#1C1B18] scale-110 shadow-lg z-20'
                            : 'bg-[#FAF8F4]/95 text-[#1C1B18] border-[#D6CEC0] hover:border-[#9A6B3F] shadow-sm'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: pinColor }}
                        />
                        <span>{pt.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Pin Summary Strip */}
              {activePoint && (
                <div className="absolute bottom-4 left-4 right-4 z-20 bg-[#FAF8F4]/95 border border-[#E3DDD3] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#666159] mb-1">
                      <span className="font-semibold text-[#9A6B3F]">{activePoint.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{activePoint.distanceLabel}</span>
                      {activePoint.travelMinutes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {activePoint.travelMinutes} menit berkendara
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-semibold text-sm text-[#1C1B18]">{activePoint.name}</h3>
                    <p className="text-xs text-[#666159] mt-0.5 line-clamp-2">
                      {activePoint.description}
                    </p>
                  </div>

                  <a
                    href={mapsExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Buka Rute Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Adjacent Directory & Travel Time Matrix */}
          <div className="lg:col-span-4 bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="pb-4 border-b border-[#E3DDD3]">
                <p className="text-xs font-mono text-[#666159]">Alamat Galeri Pemasaran</p>
                <p className="text-sm font-medium text-[#1C1B18] mt-1 leading-relaxed">
                  {officeAddress}
                </p>
              </div>

              <div className="mt-4 space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {layerPoints.length === 0 ? (
                  <p className="text-xs text-[#666159] py-6 text-center">
                    Tidak ada titik lokasi pada kategori ini.
                  </p>
                ) : (
                  layerPoints.map((pt) => {
                    const isSelected = activeLayer !== 'google' && activePoint?.id === pt.id;
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => {
                          if (activeLayer === 'google') {
                            setActiveLayer('regional');
                            setSelectedCategory('Semua');
                          }
                          setSelectedPointId(pt.id);
                        }}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#F2EFE9] border-[#9A6B3F]'
                            : 'bg-white/60 border-[#E3DDD3] hover:bg-[#F2EFE9]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin className="w-4 h-4 text-[#9A6B3F] shrink-0" />
                            <span className="text-sm font-semibold text-[#1C1B18] truncate">
                              {pt.name}
                            </span>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-[#666159] whitespace-nowrap shrink-0">
                            {pt.distanceLabel}
                          </span>
                        </div>
                        <p className="text-xs text-[#666159] mt-1.5 line-clamp-2">
                          {pt.description}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E3DDD3] flex items-center justify-between text-xs text-[#666159]">
              <span>
                {activeLayer === 'google' ? 'Akses sekitar terdata' : 'Total titik terdata'}
              </span>
              <span className="font-mono tabular-nums font-medium text-[#1C1B18]">
                {layerPoints.length} Lokasi
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
