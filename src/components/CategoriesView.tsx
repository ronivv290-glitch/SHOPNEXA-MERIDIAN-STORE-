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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 text-zinc-800">
      <div className="border-b border-zinc-200 pb-6 mb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-[#0B1A44] transition-colors mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{tr(language, 'Back to Home', 'হোমপেজে ফিরুন')}</span>
          </button>
          <p className="text-xs font-semibold tracking-[0.18em] text-[#11245C]">
            <BrandWordmark text={tr(language, 'CURATED DEPARTMENTS DIRECTORY', 'সকল বিভাগ ও ক্যাটাগরি ডিরেক্টরি')} />
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900 text-balance">
            {tr(language, `All ${categories.length} Categories`, `সকল ${categories.length}টি ক্যাটাগরি`)}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
            {tr(
              language,
              'Select any category below to view all matching products.',
              'যেকোনো ক্যাটাগরিতে ক্লিক করে ওই বিভাগের সব পণ্য দেখুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(language, 'Search categories...', 'ক্যাটাগরি খুঁজুন...')}
              className="w-full sm:w-56 bg-white border border-zinc-300 text-zinc-900 placeholder:text-zinc-400 pl-9 pr-3 py-2 text-xs focus:border-[#11245C] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => navigate({ page: 'shop', filter: 'all' })}
            className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>{t(language, 'allProducts')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
        <div className="flex items-center gap-1 bg-white border border-zinc-200 p-1">
          <button
            type="button"
            onClick={() => setOnlyWithProducts(false)}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              !onlyWithProducts ? 'bg-[#11245C] text-white' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            {tr(language, `All Categories (${categories.length})`, `সবগুলো ক্যাটাগরি (${categories.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setOnlyWithProducts(true)}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              onlyWithProducts ? 'bg-[#11245C] text-white' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            {tr(language, `With Products (${withProductsCount})`, `পণ্য আছে (${withProductsCount})`)}
          </button>
        </div>

        <span className="text-xs font-mono tabular-nums text-zinc-500">
          {tr(
            language,
            `Showing ${filteredCategories.length} of ${categories.length}`,
            `${categories.length}টির মধ্যে ${filteredCategories.length}টি দেখানো হচ্ছে`
          )}
        </span>
      </div>

      {filteredCategories.length === 0 ? (
        <div className="border border-zinc-200 bg-white p-10 text-center space-y-3">
          <LayoutGrid className="w-7 h-7 text-[#11245C]/75 mx-auto" />
          <p className="text-sm sm:text-base font-semibold text-zinc-900">
            {tr(language, 'No matching categories found', 'কোনো মিল থাকা ক্যাটাগরি পাওয়া যায়নি')}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setOnlyWithProducts(false);
            }}
            className="px-4 py-2 border border-[#11245C] text-[#11245C] hover:bg-[#11245C] hover:text-white text-xs font-semibold transition-colors"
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
              className="group text-left border border-zinc-200 hover:border-[#11245C] bg-white transition-all duration-200 hover:-translate-y-0.5 flex flex-col overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#11245C]"
            >
              {cat.tileImg ? (
                <div className="aspect-[4/3] bg-white overflow-hidden">
                  <SmartImage
                    src={cat.tileImg}
                    alt={cat.translatedName}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] bg-[#F5F7FA] border-b border-zinc-200 flex items-center justify-center">
                  <Tag className="w-7 h-7 text-[#11245C]/80 group-hover:text-[#11245C] transition-colors" />
                </div>
              )}

              <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-[15px] font-semibold text-zinc-900 group-hover:text-[#11245C] transition-colors line-clamp-2">
                    {cat.translatedName}
                  </h2>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200 text-xs">
                  <span className="font-mono tabular-nums text-zinc-600">
                    {cat.displayCount} {tr(language, 'items', 'টি পণ্য')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#11245C] font-semibold whitespace-nowrap shrink-0">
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
