import { ArrowRight, ChevronDown, MessageCircle, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FaqCategory, FaqCtaType, FaqItem } from '../types';

interface FaqSectionProps {
  faqs: FaqItem[];
  developerName: string;
  whatsappNumber: string;
  onJumpSection: (sectionId: string, preselectedTopic?: string) => void;
}

const FAQ_CATEGORIES: Array<'Semua' | FaqCategory> = [
  'Semua',
  'Simulasi KPR',
  'Booking Fee',
  'Kunjungan Lokasi',
];

export function FaqSection({
  faqs,
  developerName,
  whatsappNumber,
  onJumpSection,
}: FaqSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | FaqCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  const publishedFaqs = useMemo(
    () =>
      faqs
        .filter((item) => item.published)
        .slice()
        .sort((a, b) => (a.order ?? 1) - (b.order ?? 1)),
    [faqs],
  );

  const categoryCounts = useMemo(() => {
    return {
      Semua: publishedFaqs.length,
      'Simulasi KPR': publishedFaqs.filter((f) => f.category === 'Simulasi KPR').length,
      'Booking Fee': publishedFaqs.filter((f) => f.category === 'Booking Fee').length,
      'Kunjungan Lokasi': publishedFaqs.filter((f) => f.category === 'Kunjungan Lokasi').length,
    };
  }, [publishedFaqs]);

  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publishedFaqs.filter((item) => {
      if (selectedCategory !== 'Semua' && item.category !== selectedCategory) return false;
      if (q) {
        const hay = `${item.question} ${item.answer} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publishedFaqs, selectedCategory, searchQuery]);

  // Keep first visible FAQ open by default when filter changes and current open item disappears
  useEffect(() => {
    if (filteredFaqs.length === 0) {
      setOpenFaqId(null);
      return;
    }
    if (!openFaqId || !filteredFaqs.some((f) => f.id === openFaqId)) {
      setOpenFaqId(filteredFaqs[0].id);
    }
  }, [filteredFaqs, openFaqId]);

  const handleFaqAction = (ctaType: FaqCtaType) => {
    if (ctaType === 'kpr') {
      onJumpSection('hunian');
    } else if (ctaType === 'tour360') {
      onJumpSection('tur-360');
    } else if (ctaType === 'kontak') {
      onJumpSection('kontak', 'Konsultasi Umum Kawasan');
    }
  };

  const waHref = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `Halo tim ${developerName}, saya ingin bertanya mengenai simulasi KPR, booking fee, atau jadwal kunjungan lokasi.`,
  )}`;

  return (
    <section id="faq" className="py-20 md:py-24 border-t border-[#E3DDD3] bg-[#FAF8F4]">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left Column: Editorial Lead & Direct Support Callout */}
          <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
            <div>
              <p className="text-xs font-mono text-[#9A6B3F] mb-2">
                05. Pertanyaan Umum Calon Pembeli
              </p>
              <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[#1C1B18] leading-[1.1] text-balance">
                Panduan KPR, Booking Fee & Kunjungan
              </h2>
              <p className="mt-3 text-base text-[#666159] leading-relaxed">
                Rangkuman jawaban transparan seputar penghitungan cicilan KPR, mekanisme tanda jadi,
                hingga prosedur survei langsung unit contoh di {developerName}.
              </p>
            </div>

            {/* Topic Summary Counts */}
            <div className="pt-5 border-t border-[#E3DDD3] space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-[#666159]">
                <span>Simulasi KPR & Legalitas</span>
                <span className="font-mono tabular-nums text-[#1C1B18]">
                  {categoryCounts['Simulasi KPR']} topik
                </span>
              </div>
              <div className="flex items-center justify-between text-[#666159]">
                <span>Booking Fee & Pembayaran</span>
                <span className="font-mono tabular-nums text-[#1C1B18]">
                  {categoryCounts['Booking Fee']} topik
                </span>
              </div>
              <div className="flex items-center justify-between text-[#666159]">
                <span>Kunjungan Lokasi & Tur 360°</span>
                <span className="font-mono tabular-nums text-[#1C1B18]">
                  {categoryCounts['Kunjungan Lokasi']} topik
                </span>
              </div>
            </div>

            {/* Quiet Consultant Fallback Box */}
            <div className="p-5 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl space-y-3">
              <p className="text-sm font-semibold text-[#1C1B18]">
                Butuh perhitungan KPR khusus?
              </p>
              <p className="text-xs text-[#666159] leading-relaxed">
                Tim konsultan kami siap membantu menyusun simulasi angsuran sesuai bank pilihan atau
                mengatur survei privat akhir pekan.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onJumpSection('kontak', 'Konsultasi Umum Kawasan')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Jadwalkan Survei</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E3DDD3] text-[#1C1B18] text-xs font-semibold rounded-lg hover:bg-[#FAF8F4] transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#9A6B3F]" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>
          </div>

          {/* Right Column: Topic Filter Tabs, Search & Hairline Accordion */}
          <div className="lg:col-span-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Filter kategori FAQ"
                className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl"
              >
                {FAQ_CATEGORIES.map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#1C1B18] text-[#FAF8F4]'
                          : 'text-[#666159] hover:text-[#1C1B18]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full md:w-64">
                <Search className="w-4 h-4 text-[#666159] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari KPR, DP, booking..."
                  aria-label="Cari pertanyaan umum"
                  className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18] placeholder:text-[#8B857B] focus:outline-none focus:border-[#9A6B3F]"
                />
              </div>
            </div>

            {filteredFaqs.length === 0 ? (
              <div className="p-10 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl text-center space-y-3">
                <p className="text-base font-medium text-[#1C1B18]">
                  Pertanyaan yang cocok belum ditemukan
                </p>
                <p className="text-xs text-[#666159]">
                  Coba kata kunci lain atau pilih kategori Semua untuk melihat seluruh panduan
                  calon pembeli.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('Semua');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-lg hover:bg-[#7D5530] cursor-pointer"
                >
                  Tampilkan Semua Pertanyaan
                </button>
              </div>
            ) : (
              <div className="border-t border-[#E3DDD3] divide-y divide-[#E3DDD3]">
                {filteredFaqs.map((item, idx) => {
                  const isOpen = openFaqId === item.id;
                  const panelId = `faq-panel-${item.id}`;
                  const buttonId = `faq-trigger-${item.id}`;
                  const displayIndex = String(idx + 1).padStart(2, '0');

                  return (
                    <div key={item.id} className="py-1">
                      <h3>
                        <button
                          id={buttonId}
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                          className="w-full py-5 px-2 flex items-start justify-between gap-4 text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-[#9A6B3F] rounded-lg"
                        >
                          <div className="space-y-1.5 pr-2">
                            <div className="flex items-center gap-2 text-xs text-[#666159]">
                              <span className="font-mono tabular-nums text-[#9A6B3F]">
                                {displayIndex}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{item.category}</span>
                            </div>
                            <span
                              className={`block font-display text-xl md:text-2xl font-semibold leading-snug transition-colors ${
                                isOpen
                                  ? 'text-[#1C1B18]'
                                  : 'text-[#1C1B18] group-hover:text-[#9A6B3F]'
                              }`}
                            >
                              {item.question}
                            </span>
                          </div>
                          <ChevronDown
                            className={`w-5 h-5 text-[#666159] shrink-0 mt-6 transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[#9A6B3F]' : ''
                            }`}
                          />
                        </button>
                      </h3>

                      {isOpen && (
                        <div
                          id={panelId}
                          role="region"
                          aria-labelledby={buttonId}
                          className="px-2 pb-6 pt-1 space-y-4"
                        >
                          <p className="text-sm md:text-[15px] text-[#4C4841] leading-relaxed max-w-[68ch]">
                            {item.answer}
                          </p>

                          {item.ctaType !== 'none' && (
                            <div>
                              <button
                                type="button"
                                onClick={() => handleFaqAction(item.ctaType)}
                                className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A6B3F] hover:text-[#7D5530] hover:underline underline-offset-4 cursor-pointer"
                              >
                                <span>
                                  {item.ctaLabel ||
                                    (item.ctaType === 'kpr'
                                      ? 'Buka Kalkulator KPR Unit'
                                      : item.ctaType === 'tour360'
                                        ? 'Buka Tur Virtual 360°'
                                        : 'Konsultasi & Jadwalkan Kunjungan')}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
