import React, { useState, useMemo } from 'react';
import { Search, SlidersHorizontal, X, ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { t, tr, translateCategory } from '../i18n.ts';
import { ProductCard } from './ProductCard.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import { calculateExactDiscount } from '../utils/pricing.ts';

interface ShopCatalogViewProps {
  initialFilter?: string;
  initialCategoryId?: number;
  initialSearch?: string;
}

const CATALOG_PAGE_SIZE = 24;

export function ShopCatalogView({
  initialFilter = 'all',
  initialCategoryId,
  initialSearch = '',
}: ShopCatalogViewProps) {
  const { products, categories, toBaseUsd, language, navigate } = useStore();
  const [filter, setFilter] = useState(initialFilter || 'all');
  const [categoryId, setCategoryId] = useState<number | 'all'>(initialCategoryId ?? 'all');
  const [search, setSearch] = useState(initialSearch);
  const [sortBy, setSortBy] = useState<'newest' | 'price-asc' | 'price-desc' | 'discount'>('newest');
  const [page, setPage] = useState(1);

  React.useEffect(() => {
    setFilter(initialFilter || 'all');
  }, [initialFilter]);

  React.useEffect(() => {
    setCategoryId(initialCategoryId ?? 'all');
  }, [initialCategoryId]);

  React.useEffect(() => {
    setSearch(initialSearch || '');
  }, [initialSearch]);

  React.useEffect(() => {
    setPage(1);
  }, [filter, categoryId, search, sortBy]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (filter === 'own' && p.product_type !== 'own') return false;
      if (filter === 'affiliate' && p.product_type !== 'affiliate') return false;
      if (filter === 'discount') {
        const disc = calculateExactDiscount(p.original_price, p.selling_price, p.sale_price);
        if (!disc.hasDiscount && !p.is_special_offer) return false;
      }
      if (filter === 'new' && !p.is_new_arrival) return false;
      if (filter === 'featured' && !p.is_featured) return false;
      if (categoryId !== 'all' && p.category_id !== categoryId) return false;
      if (q) {
        const loc = p.translations?.[language] || (language === 'bn' ? p.bn_translation : null);
        const hay = `${p.name} ${loc?.name || ''} ${p.bn_translation?.name || ''} ${p.brand} ${p.sku} ${p.product_code} ${p.category_name || ''} ${p.subcategory || ''} ${loc?.subcategory || ''} ${p.collection_tag || ''} ${loc?.collection_tag || ''} ${p.short_description} ${loc?.short_description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const priceA = toBaseUsd(a.sale_price > 0 ? a.sale_price : a.selling_price, a.currency || 'USD');
      const priceB = toBaseUsd(b.sale_price > 0 ? b.sale_price : b.selling_price, b.currency || 'USD');
      if (sortBy === 'price-asc') return priceA - priceB;
      if (sortBy === 'price-desc') return priceB - priceA;
      if (sortBy === 'discount') {
        const discA = calculateExactDiscount(a.original_price, a.selling_price, a.sale_price).discountPercent;
        const discB = calculateExactDiscount(b.original_price, b.selling_price, b.sale_price).discountPercent;
        return discB - discA;
      }
      return b.id - a.id;
    });
  }, [products, filter, categoryId, search, sortBy, toBaseUsd, language]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / CATALOG_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * CATALOG_PAGE_SIZE;
  const paginated = useMemo(
    () => filtered.slice(startIdx, startIdx + CATALOG_PAGE_SIZE),
    [filtered, startIdx]
  );

  const changePage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setPage(clamped);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const filterTabs = [
    { id: 'all', label: t(language, 'allProducts') },
    { id: 'own', label: tr(language, 'Own Products', 'নিজস্ব পণ্য') },
    { id: 'affiliate', label: t(language, 'affiliateProducts') },
    { id: 'discount', label: t(language, 'discountProducts') },
    { id: 'new', label: t(language, 'newCollections') },
    { id: 'featured', label: t(language, 'featuredCollections') },
  ];

  const activeCategoryName =
    categoryId !== 'all'
      ? translateCategory(categories.find((c) => c.id === categoryId)?.name, language) || tr(language, 'Category', 'ক্যাটাগরি')
      : filterTabs.find((f) => f.id === filter)?.label || t(language, 'allProducts');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 text-white">
      <div className="border-b border-white/15 pb-6 mb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.16em] uppercase'}`}>
            <BrandWordmark text={tr(language, 'SHOPNEXA MERIDIAN STORE CATALOG', 'SHOPNEXA MERIDIAN STORE পণ্যের ক্যাটালগ')} surface="dark" />
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
            {activeCategoryName}
          </h1>
          <p className="text-xs sm:text-[13px] text-[#E4EAF5] mt-1 font-mono tabular-nums">
            {filtered.length === 0
              ? tr(language, 'Showing 0 products', '০টি পণ্য পাওয়া গেছে')
              : tr(
                  language,
                  `Showing ${startIdx + 1}–${Math.min(startIdx + paginated.length, filtered.length)} of ${filtered.length} product${filtered.length === 1 ? '' : 's'}`,
                  `মোট ${filtered.length}টি পণ্যের মধ্যে ${startIdx + 1}–${Math.min(startIdx + paginated.length, filtered.length)} দেখানো হচ্ছে`
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#CFD9EC] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(language, 'Filter by keyword, brand, SKU...', 'নাম, ব্র্যান্ড বা পণ্য কোড দিয়ে খুঁজুন...')}
              className="rounded-xl bg-[#203255] border border-white/25 text-white placeholder:text-[#B0BED6] pl-9 pr-3 py-2 text-xs w-60 focus:border-white/50 focus:outline-none"
            />
          </div>

          <select
            value={categoryId === 'all' ? 'all' : String(categoryId)}
            onChange={(e) => setCategoryId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="rounded-xl border border-white/25 px-3 py-2 text-xs bg-[#203255] text-white focus:border-white/50 focus:outline-none"
          >
            <option value="all" className="bg-[#182948] text-white">
              {tr(language, `All Categories (${categories.length})`, `সকল ক্যাটাগরি (${categories.length})`)}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id} className="bg-[#182948] text-white">
                {translateCategory(c.name, language)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => navigate({ page: 'categories' })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#343D5A]/75 px-3 py-2 text-xs font-semibold text-white hover:bg-white hover:text-[#132441] transition-colors whitespace-nowrap shrink-0"
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>{tr(language, `${categories.length} Categories`, `${categories.length}টি ক্যাটাগরি`)}</span>
          </button>

          <div className="flex items-center gap-1.5 rounded-xl border border-white/25 px-3 py-2 bg-[#203255]">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFD230]" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="text-xs bg-transparent text-white focus:outline-none"
            >
              <option value="newest" className="bg-[#182948] text-white">
                {tr(language, 'Newest First', 'সর্বশেষ আপলোড আগে')}
              </option>
              <option value="price-asc" className="bg-[#182948] text-white">
                {tr(language, 'Price: Low to High', 'দাম: কম থেকে বেশি')}
              </option>
              <option value="price-desc" className="bg-[#182948] text-white">
                {tr(language, 'Price: High to Low', 'দাম: বেশি থেকে কম')}
              </option>
              <option value="discount" className="bg-[#182948] text-white">
                {tr(language, 'Highest Discount', 'সর্বোচ্চ ছাড়')}
              </option>
            </select>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 mb-8">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === tab.id
                ? 'bg-white text-[#132441]'
                : 'bg-[#203255] border border-white/18 text-[#E4EAF5] hover:border-white/40 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}

        {(categoryId !== 'all' || search) && (
          <button
            type="button"
            onClick={() => {
              setCategoryId('all');
              setSearch('');
              setFilter('all');
            }}
            className="px-3 py-2 text-xs font-medium text-[#E4EAF5] hover:text-white flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>{tr(language, 'Reset Filters', 'ফিল্টার রিসেট করুন')}</span>
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="border border-white/18 bg-[#203255] rounded-2xl p-12 text-center space-y-3">
          <p className="text-sm sm:text-base font-semibold text-white">
            {tr(language, 'No matching products found', 'কোনো মিল থাকা পণ্য পাওয়া যায়নি')}
          </p>
          <p className="text-xs sm:text-sm text-[#E4EAF5]">
            {tr(language, 'Try clearing your search query or switching to All Categories.', 'সার্চ বক্স খালি করুন বা সকল ক্যাটাগরি নির্বাচন করুন।')}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {paginated.map((prod) => (
              <ProductCard key={prod.id} product={prod} />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-10 pt-6 border-t border-white/15 flex flex-wrap items-center justify-between gap-4 text-xs">
              <span className="text-[#E4EAF5] font-mono tabular-nums">
                {tr(language, `Page ${safePage} of ${totalPages}`, `পৃষ্ঠা ${safePage} / ${totalPages}`)}
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => changePage(safePage - 1)}
                  className="px-3 py-2 rounded-lg border border-white/25 bg-[#203255] text-white hover:border-white/50 disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Prev', 'আগে')}</span>
                </button>

                {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                  .reduce<Array<number | 'dots'>>((acc, p, idx, arr) => {
                    if (idx > 0 && p - arr[idx - 1] > 1) acc.push('dots');
                    acc.push(p);
                    return acc;
                  }, [])
                  .map((item, idx) =>
                    item === 'dots' ? (
                      <span key={`dots-${idx}`} className="px-2 text-[#CFD9EC]">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => changePage(item)}
                        className={`px-3 py-2 rounded-lg font-mono tabular-nums border transition-colors ${
                          item === safePage
                            ? 'bg-white border-white text-[#132441] font-bold'
                            : 'bg-[#203255] border-white/20 text-[#E4EAF5] hover:border-white/50'
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => changePage(safePage + 1)}
                  className="px-3 py-2 rounded-lg border border-white/25 bg-[#203255] text-white hover:border-white/50 disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
                >
                  <span>{tr(language, 'Next', 'পরের')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

