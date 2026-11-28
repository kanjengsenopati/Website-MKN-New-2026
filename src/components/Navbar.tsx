import { Menu, X } from 'lucide-react';
import { useState } from 'react';

interface NavbarProps {
  brandName: string;
  logoUrl?: string;
  onNavigateSection: (sectionId: string) => void;
  onQuickSchedule: () => void;
}

export function Navbar({
  brandName,
  logoUrl,
  onNavigateSection,
  onQuickSchedule,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id: string) => {
    setMobileOpen(false);
    onNavigateSection(id);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F4]/95 border-b border-[#E3DDD3] backdrop-blur-sm">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Logo image (optional) + Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('hero')}
          className="inline-flex items-center gap-2.5 font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1B18] whitespace-nowrap shrink-0 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#9A6B3F]"
        >
          {logoUrl?.trim() && (
            <img
              src={logoUrl}
              alt={`Logo ${brandName}`}
              referrerPolicy="no-referrer"
              className="h-8 w-auto max-w-[140px] object-contain shrink-0"
            />
          )}
          <span className="truncate max-w-[230px] sm:max-w-none">{brandName}</span>
        </button>

        {/* Zone 2: 4 concise single-line public navigation links (no Admin link) */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#666159]"
        >
          <button
            type="button"
            onClick={() => handleNav('hunian')}
            className="hover:text-[#1C1B18] hover:underline underline-offset-8 decoration-[#9A6B3F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Hunian
          </button>
          <button
            type="button"
            onClick={() => handleNav('tur-360')}
            className="hover:text-[#1C1B18] hover:underline underline-offset-8 decoration-[#9A6B3F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tur 360°
          </button>
          <button
            type="button"
            onClick={() => handleNav('lokasi')}
            className="hover:text-[#1C1B18] hover:underline underline-offset-8 decoration-[#9A6B3F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Lokasi
          </button>
          <button
            type="button"
            onClick={() => handleNav('berita')}
            className="hover:text-[#1C1B18] hover:underline underline-offset-8 decoration-[#9A6B3F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Berita
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onQuickSchedule();
            }}
            className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 text-xs font-semibold text-white bg-[#9A6B3F] rounded-lg hover:bg-[#7D5530] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Jadwalkan Kunjungan
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#E3DDD3] text-[#1C1B18] hover:bg-[#F2EFE9] cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer (public links only) */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E3DDD3] bg-[#FAF8F4] px-5 py-4 space-y-2">
          {[
            { id: 'hunian', label: 'Hunian & Galeri' },
            { id: 'tur-360', label: 'Tur Virtual 360°' },
            { id: 'lokasi', label: 'Peta Lokasi' },
            { id: 'berita', label: 'Berita & Edukasi' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className="w-full text-left px-3 py-3 text-sm font-medium text-[#1C1B18] rounded-lg hover:bg-[#F2EFE9] transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onQuickSchedule();
            }}
            className="w-full mt-2 px-4 py-3 text-sm font-semibold text-white bg-[#9A6B3F] rounded-lg hover:bg-[#7D5530] transition-colors cursor-pointer"
          >
            Jadwalkan Kunjungan
          </button>
        </div>
      )}
    </header>
  );
}
