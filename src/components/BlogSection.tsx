import { ArrowRight, BookOpen, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatFirestoreDate } from '../lib/formatters';
import type { Article, ArticleCategory } from '../types';
import { ResilientImage } from './ResilientImage';

interface BlogSectionProps {
  articles: Article[];
}

const BLOG_CATEGORIES: Array<'Semua' | ArticleCategory> = [
  'Semua',
  'Pembaruan Proyek',
  'Edukasi Properti',
  'Tips KPR & Legalitas',
];

export function BlogSection({ articles }: BlogSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ArticleCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeArticleId, setActiveArticleId] = useState<string | null>(null);

  const activeArticle = useMemo(() => {
    if (!activeArticleId) return null;
    return articles.find((a) => a.id === activeArticleId && a.published) ?? null;
  }, [articles, activeArticleId]);

  const publishedArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      if (!a.published) return false;
      if (selectedCategory !== 'Semua' && a.category !== selectedCategory) return false;
      if (q) {
        const haystack = `${a.title} ${a.excerpt} ${a.category} ${a.authorName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [articles, selectedCategory, searchQuery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveArticleId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const leadArticle = publishedArticles[0] || null;
  const secondaryArticles = publishedArticles.slice(1);

  return (
    <section id="berita" className="py-20 md:py-24 border-t border-[#E3DDD3]">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-mono text-[#9A6B3F] mb-2">
              04. Jurnal Proyek & Edukasi Properti
            </p>
            <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[#1C1B18] text-balance">
              Pembaruan Konstruksi & Wawasan Hunian
            </h2>
            <p className="mt-3 text-base text-[#666159] leading-relaxed">
              Ikuti laporan perkembangan pembangunan tiap klaster secara berkala serta panduan
              praktis arsitektur tropis, legalitas SHM/PBG, dan pembiayaan KPR.
            </p>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#666159] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari artikel atau topik..."
              aria-label="Cari artikel berita"
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl text-[#1C1B18] placeholder:text-[#8B857B] focus:outline-none focus:border-[#9A6B3F]"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-10">
          {BLOG_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#1C1B18] text-[#FAF8F4] border-[#1C1B18]'
                  : 'bg-[#FAF8F4] text-[#666159] border-[#E3DDD3] hover:border-[#9A6B3F] hover:text-[#1C1B18]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {publishedArticles.length === 0 ? (
          <div className="p-12 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl text-center">
            <BookOpen className="w-7 h-7 text-[#9A6B3F] mx-auto mb-2" />
            <p className="text-sm font-medium text-[#1C1B18]">
              Tidak ditemukan artikel untuk kata kunci atau kategori ini.
            </p>
          </div>
        ) : (
          <div className="space-y-10">
            {/* Featured Lead Article */}
            {leadArticle && (
              <article
                onClick={() => setActiveArticleId(leadArticle.id)}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[#F2EFE9]/70 border border-[#E3DDD3] rounded-2xl overflow-hidden cursor-pointer group hover:border-[#C7BCAA] transition-colors items-stretch"
              >
                <div className="lg:col-span-6 aspect-[4/3] lg:aspect-auto lg:min-h-[340px] bg-[#EFECE6] overflow-hidden">
                  <ResilientImage
                    src={leadArticle.coverImage}
                    alt={leadArticle.title}
                    fallbackTitle={leadArticle.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="lg:col-span-6 p-6 md:p-9 flex flex-col justify-center">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#666159] mb-3">
                    <span className="font-semibold text-[#9A6B3F]">{leadArticle.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{leadArticle.readTimeMinutes} menit baca</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatFirestoreDate(leadArticle.publishedAt)}</span>
                  </div>
                  <h3 className="font-display text-2xl md:text-4xl font-semibold text-[#1C1B18] leading-tight text-balance mb-3">
                    {leadArticle.title}
                  </h3>
                  <p className="text-sm md:text-base text-[#666159] leading-relaxed mb-6">
                    {leadArticle.excerpt}
                  </p>
                  <div className="flex items-center justify-between pt-4 border-t border-[#E3DDD3]">
                    <span className="text-xs text-[#666159]">Ditulis oleh {leadArticle.authorName}</span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A6B3F] group-hover:translate-x-1 transition-transform">
                      <span>Baca Artikel</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </article>
            )}

            {/* Secondary Articles Grid */}
            {secondaryArticles.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                {secondaryArticles.map((article) => (
                  <article
                    key={article.id}
                    onClick={() => setActiveArticleId(article.id)}
                    className="bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl overflow-hidden flex flex-col justify-between cursor-pointer group hover:border-[#C7BCAA] transition-colors"
                  >
                    <div>
                      <div className="aspect-[4/3] bg-[#EFECE6] overflow-hidden">
                        <ResilientImage
                          src={article.coverImage}
                          alt={article.title}
                          fallbackTitle={article.title}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="p-5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#666159] mb-2">
                          <span className="font-semibold text-[#9A6B3F]">{article.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{article.readTimeMinutes} mnt</span>
                        </div>
                        <h3 className="font-display text-xl font-semibold text-[#1C1B18] leading-snug mb-2 group-hover:text-[#9A6B3F] transition-colors">
                          {article.title}
                        </h3>
                        <p className="text-xs text-[#666159] leading-relaxed line-clamp-3">
                          {article.excerpt}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-3 border-t border-[#E3DDD3] flex items-center justify-between text-xs text-[#666159]">
                      <span>{article.authorName}</span>
                      <span>{formatFirestoreDate(article.publishedAt)}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Article Reader Modal */}
      {activeArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeArticle.title}
          className="fixed inset-0 z-50 bg-[#1C1B18]/75 flex items-center justify-center p-4 md:p-6 overflow-y-auto"
          onClick={() => setActiveArticleId(null)}
        >
          <article
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl overflow-hidden shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="px-6 py-4 border-b border-[#E3DDD3] flex items-center justify-between sticky top-0 bg-[#FAF8F4] z-10">
              <div className="flex items-center gap-2 text-xs text-[#666159]">
                <span className="font-semibold text-[#9A6B3F]">{activeArticle.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{activeArticle.readTimeMinutes} menit baca</span>
              </div>
              <button
                type="button"
                aria-label="Tutup artikel"
                onClick={() => setActiveArticleId(null)}
                className="w-9 h-9 rounded-lg border border-[#E3DDD3] flex items-center justify-center text-[#1C1B18] hover:bg-[#F2EFE9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 md:p-10">
              <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#1C1B18] leading-tight text-balance mb-3">
                {activeArticle.title}
              </h2>
              <p className="text-xs text-[#666159] mb-6">
                Oleh {activeArticle.authorName} · Diterbitkan {formatFirestoreDate(activeArticle.publishedAt)}
              </p>

              <div className="aspect-[16/9] rounded-xl overflow-hidden bg-[#EFECE6] border border-[#E3DDD3] mb-8">
                <ResilientImage
                  src={activeArticle.coverImage}
                  alt={activeArticle.title}
                  fallbackTitle={activeArticle.title}
                />
              </div>

              <div className="max-w-[65ch] space-y-5 text-base text-[#2E2C27] leading-[1.75]">
                {activeArticle.content.split('\n\n').map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
