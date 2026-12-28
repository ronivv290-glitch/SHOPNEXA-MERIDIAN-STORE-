import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, LayoutGrid, Search, Tag } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { t, tr, translateCategory } from '../i18n.ts';
import { SmartImage } from './SmartImage.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';

export function CategoriesView() {
  const { categories, products, navigate, language } = useStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyWithProducts, setOnlyWithProducts] = useState(false);

  const enrichedCategories = useMemo(() => {
    return categories.map((cat) => {
      const catProducts = products.filter((p) => p.category_id === cat.id);
      const count = catProducts.length > 0 ? catProducts.length : cat.product_count ?? 0;
      const uploadedImg = catProducts.find((p) => p.images?.[0])?.images?.[0] || '';
      const customImg =
        cat.image_url &&
        !cat.image_url.includes('/src/assets/images/prod_') &&
        !cat.image_url.includes('/src/assets/images/hero_shopnexa')
          ? cat.image_url
          : '';
      return {
        ...cat,
        displayCount: count,
        tileImg: uploadedImg || customImg,
        translatedName: translateCategory(cat.name, language),
      };
    });
  }, [categories, products, language]);

  const withProductsCount = useMemo(
    () => enrichedCategories.filter((c) => c.displayCount > 0).length,
    [enrichedCategories]
  );

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedCategories.filter((c) => {
      if (onlyWithProducts && c.displayCount <= 0) return false;
      if (!q) return true;
      return `${c.name} ${c.translatedName} ${c.slug}`.toLowerCase().includes(q);
    });
  }, [enrichedCategories, onlyWithProducts, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 text-white">
      <div className="border-b border-white/15 pb-6 mb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E4EAF5] hover:text-white transition-colors mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{tr(language, 'Back to Home', 'হোমপেজে ফিরুন')}</span>
          </button>
          <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.16em] uppercase'}`}>
            <BrandWordmark text={tr(language, 'CURATED DEPARTMENTS DIRECTORY', 'সকল বিভাগ ও ক্যাটাগরি ডিরেক্টরি')} surface="dark" />
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white text-balance">
            {tr(language, `All ${categories.length} Categories`, `সকল ${categories.length}টি ক্যাটাগরি`)}
          </h1>
          <p className="text-xs sm:text-sm text-[#E4EAF5] leading-relaxed">
            {tr(
              language,
              'Select any category below to view all matching products.',
              'যেকোনো ক্যাটাগরিতে ক্লিক করে ওই বিভাগের সব পণ্য দেখুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-[#CFD9EC] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(language, 'Search categories...', 'ক্যাটাগরি খুঁজুন...')}
              className="w-full sm:w-56 rounded-xl bg-[#002BA8] border border-white/25 text-white placeholder:text-[#B0BED6] pl-9 pr-3 py-2 text-xs focus:border-white/50 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => navigate({ page: 'shop', filter: 'all' })}
            className="px-4 py-2 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#001D7A] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>{t(language, 'allProducts')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
        <div className="flex items-center gap-1 bg-[#002BA8] border border-white/18 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setOnlyWithProducts(false)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              !onlyWithProducts ? 'bg-white text-[#001D7A]' : 'text-[#E4EAF5] hover:text-white'
            }`}
          >
            {tr(language, `All Categories (${categories.length})`, `সবগুলো ক্যাটাগরি (${categories.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setOnlyWithProducts(true)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              onlyWithProducts ? 'bg-white text-[#001D7A]' : 'text-[#E4EAF5] hover:text-white'
            }`}
          >
            {tr(language, `With Products (${withProductsCount})`, `পণ্য আছে (${withProductsCount})`)}
          </button>
        </div>

        <span className="text-xs font-mono tabular-nums text-[#E4EAF5]">
          {tr(
            language,
            `Showing ${filteredCategories.length} of ${categories.length}`,
            `${categories.length}টির মধ্যে ${filteredCategories.length}টি দেখানো হচ্ছে`
          )}
        </span>
      </div>

      {filteredCategories.length === 0 ? (
        <div className="border border-white/18 bg-[#002BA8] rounded-2xl p-10 text-center space-y-3">
          <LayoutGrid className="w-7 h-7 text-[#FF2A2A] mx-auto" />
          <p className="text-sm sm:text-base font-semibold text-white">
            {tr(language, 'No matching categories found', 'কোনো মিল থাকা ক্যাটাগরি পাওয়া যায়নি')}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setOnlyWithProducts(false);
            }}
            className="px-4 py-2 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#001D7A] text-xs font-bold transition-colors"
          >
            {tr(language, 'Show All Categories', 'সব ক্যাটাগরি দেখুন')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
          {filteredCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => navigate({ page: 'shop', categoryId: cat.id, filter: 'all' })}
              className="group text-left rounded-2xl border border-white/18 hover:border-white/40 bg-[#002BA8] transition-all duration-200 hover:-translate-y-0.5 flex flex-col overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 shadow-lg shadow-black/20"
            >
              {cat.tileImg ? (
                <div className="aspect-[4/3] bg-[#001F85] overflow-hidden">
                  <SmartImage
                    src={cat.tileImg}
                    alt={cat.translatedName}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] bg-[#001F85] border-b border-white/12 flex items-center justify-center">
                  <Tag className="w-7 h-7 text-[#FF2A2A]/85 group-hover:text-[#FF2A2A] transition-colors" />
                </div>
              )}

              <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-[15px] font-semibold text-white group-hover:text-[#EEF2FB] transition-colors line-clamp-2">
                    {cat.translatedName}
                  </h2>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/12 text-xs">
                  <span className="font-mono tabular-nums text-[#E4EAF5]">
                    {cat.displayCount} {tr(language, 'items', 'টি পণ্য')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-white font-semibold whitespace-nowrap shrink-0">
                    <span>{tr(language, 'Open', 'দেখুন')}</span>
                    <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
