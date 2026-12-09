'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, ChevronDown, Check } from 'lucide-react';
import ProductCard from './ProductCard';
import { EmptyState } from './PageComponents';
import { analyzeProductTaste } from '@/lib/tasteTags';
import { useUI } from './UIProvider';
import SuitableDishWizardModal from './SuitableDishWizardModal';

type QuickFilterKey = 'all' | 'vegetarian' | 'no_spicy' | 'no_seafood' | 'extra_cheese';
type SortKey = 'default' | 'price_asc' | 'price_desc';

interface MenuCatalogClientProps {
  products: any[];
  categories: any[];
  activeCategory?: any;
  isFeaturedPage: boolean;
  isVegetarianPage?: boolean;
  searchQuery: string;
}

const QUICK_FILTERS: {
  key: QuickFilterKey;
  labelVi: string;
  labelEn: string;
}[] = [
  { key: 'all', labelVi: 'Tất cả', labelEn: 'All' },
  { key: 'vegetarian', labelVi: 'Món chay', labelEn: 'Vegetarian' },
  { key: 'no_spicy', labelVi: 'Không cay', labelEn: 'Non-Spicy' },
  { key: 'no_seafood', labelVi: 'Không hải sản', labelEn: 'No Seafood' },
  { key: 'extra_cheese', labelVi: 'Nhiều phô mai', labelEn: 'Extra Cheese' },
];

const SORT_OPTIONS: {
  key: SortKey;
  labelVi: string;
  labelEn: string;
}[] = [
  { key: 'default', labelVi: 'Sắp xếp: Mặc định', labelEn: 'Sort: Default' },
  { key: 'price_asc', labelVi: 'Giá: Thấp đến Cao', labelEn: 'Price: Low to High' },
  { key: 'price_desc', labelVi: 'Giá: Cao đến Thấp', labelEn: 'Price: High to Low' },
];

export default function MenuCatalogClient({
  products,
  categories,
  activeCategory,
  isFeaturedPage,
  isVegetarianPage = false,
  searchQuery,
}: MenuCatalogClientProps) {
  const router = useRouter();
  const { theme, lang, td } = useUI();
  const isLight = theme === 'light';
  const isEn = lang === 'en';

  const [activeFilter, setActiveFilter] = useState<QuickFilterKey>('all');
  const [sortBy, setSortBy] = useState<SortKey>('default');
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [isSuitableWizardOpen, setIsSuitableWizardOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isSortOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setIsSortOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSortOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isSortOpen]);

  const currentSortOption =
    SORT_OPTIONS.find((opt) => opt.key === sortBy) || SORT_OPTIONS[0];

  const isComboTab = activeCategory?.category_name?.toLowerCase() === 'combo';

  const handleSelectQuickFilter = (key: QuickFilterKey) => {
    if (key === 'vegetarian' && isComboTab) {
      // Nếu đang ở danh mục Combo, chuyển sang truy vấn danh sách món chay từ bảng dishes (dishes.dish_type = 'chay')
      router.push('/?diet=chay');
      return;
    }
    setActiveFilter(key);
  };

  const filteredAndSortedProducts = useMemo(() => {
    let list = products.filter((item) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'vegetarian') {
        return !item.isCombo && item.dish_type === 'chay';
      }

      const taste = analyzeProductTaste({
        name: item.name,
        ingredients: item.ingredients,
        dish_type: item.dish_type,
      });

      if (activeFilter === 'no_spicy') return !taste.isSpicy;
      if (activeFilter === 'no_seafood') return !taste.isSeafood;
      if (activeFilter === 'extra_cheese') return taste.isCheesy;
      return true;
    });

    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (sortBy === 'price_desc') {
      list = [...list].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    }

    return list;
  }, [products, activeFilter, sortBy]);

  const hasCustomFilter = activeFilter !== 'all' || sortBy !== 'default';

  return (
    <>
      <div
        id="menu-catalog-section"
        className="w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 mt-2 mb-2 scroll-mt-24"
      >
        <div
          className={`flex flex-col md:flex-row md:items-center md:justify-between gap-3 ${
            isFeaturedPage && !searchQuery ? 'border-t menu-section-divider pt-5' : ''
          }`}
        >
          {!searchQuery ? (
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-lg md:text-xl font-extrabold menu-section-heading tracking-wide uppercase">
                {isVegetarianPage
                  ? isEn
                    ? 'Vegetarian Dishes'
                    : 'Danh sách món ăn chay'
                  : isFeaturedPage
                    ? isEn
                      ? 'Full Menu'
                      : 'Toàn bộ thực đơn'
                    : td(activeCategory?.category_name) || (isEn ? 'Menu' : 'Thực đơn')}
              </h2>
            </div>
          ) : (
            <div />
          )}

          {/* Bộ lọc nhanh theo khẩu vị, Gợi ý món phù hợp & Sắp xếp giá */}
          {products.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsSuitableWizardOpen(true)}
                className="inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer shrink-0 bg-[#ee2828] hover:bg-[#d42020] text-white shadow-sm"
              >
                <span>{isEn ? 'Find Suitable Dish' : 'Gợi ý món ăn phù hợp'}</span>
              </button>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {QUICK_FILTERS.map((f) => {
                  const selected =
                    f.key === 'vegetarian' && isVegetarianPage
                      ? true
                      : activeFilter === f.key && !(f.key === 'all' && isVegetarianPage);
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => {
                        if (isVegetarianPage && f.key === 'all') {
                          router.push('/');
                          return;
                        }
                        handleSelectQuickFilter(f.key);
                      }}
                      className={`inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 border ${
                        selected
                          ? 'bg-[#f5c043] text-zinc-950 border-[#f5c043] shadow-sm'
                          : isLight
                            ? 'bg-white/85 text-[#4a3e30] border-[#e2d8c9] hover:border-[#c9bba6] hover:bg-white'
                            : 'bg-zinc-900/75 text-zinc-300 border-white/10 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <span>{isEn ? f.labelEn : f.labelVi}</span>
                    </button>
                  );
                })}
              </div>

              <div ref={sortMenuRef} className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => setIsSortOpen((open) => !open)}
                  aria-haspopup="listbox"
                  aria-expanded={isSortOpen}
                  aria-label={isEn ? 'Sort by price' : 'Sắp xếp theo giá'}
                  className={`inline-flex items-center justify-between gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border outline-none transition-all cursor-pointer shrink-0 ${
                    sortBy !== 'default'
                      ? isLight
                        ? 'bg-[#fff9eb] text-[#1c1208] border-[#e2b444] shadow-sm'
                        : 'bg-[#f5c043]/15 text-[#f5c043] border-[#f5c043]/40'
                      : isLight
                        ? 'bg-white/90 text-[#2e2418] border-[#e2d8c9] hover:border-[#c9bba6] hover:bg-white'
                        : 'bg-zinc-900/85 text-zinc-200 border-white/10 hover:border-white/25'
                  }`}
                >
                  <span>{isEn ? currentSortOption.labelEn : currentSortOption.labelVi}</span>
                  <ChevronDown
                    size={14}
                    strokeWidth={2.2}
                    className={`transition-transform duration-200 ${
                      isSortOpen ? 'rotate-180' : ''
                    } ${isLight ? 'text-[#6e6254]' : 'text-zinc-400'}`}
                  />
                </button>

                {isSortOpen && (
                  <div
                    role="listbox"
                    aria-label={isEn ? 'Sort options' : 'Tùy chọn sắp xếp'}
                    className={`absolute right-0 top-[calc(100%+6px)] z-50 min-w-[188px] rounded-2xl border p-1.5 backdrop-blur-md transition-all animate-in fade-in zoom-in-95 duration-150 ${
                      isLight
                        ? 'bg-[#fffdf9]/98 border-[#dfd3bf] shadow-[0_12px_30px_rgba(28,18,8,0.14)]'
                        : 'bg-[#1c1815]/98 border-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.55)]'
                    }`}
                  >
                    {SORT_OPTIONS.map((opt) => {
                      const isSelected = sortBy === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setSortBy(opt.key);
                            setIsSortOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                            isSelected
                              ? isLight
                                ? 'bg-[#f5c043]/25 text-[#1c1208] font-extrabold'
                                : 'bg-[#f5c043]/15 text-[#f5c043] font-extrabold'
                              : isLight
                                ? 'text-[#4a3e30] font-semibold hover:bg-[#f4ede2] hover:text-[#1c1208]'
                                : 'text-zinc-300 font-semibold hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <span>{isEn ? opt.labelEn : opt.labelVi}</span>
                          {isSelected && (
                            <Check
                              size={13}
                              strokeWidth={2.6}
                              className={isLight ? 'text-[#9f280a]' : 'text-[#f5c043]'}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {(hasCustomFilter || isVegetarianPage) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('all');
                    setSortBy('default');
                    if (isVegetarianPage) {
                      router.push('/');
                    }
                  }}
                  className={`inline-flex items-center px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                    isLight
                      ? 'bg-white/92 border-red-200 text-[#b42318] hover:bg-red-50 shadow-xs'
                      : 'bg-white/[0.06] border-white/15 text-amber-300 hover:bg-white/10'
                  }`}
                  title={isEn ? 'Reset filters' : 'Đặt lại bộ lọc'}
                >
                  <span>{isEn ? 'Reset' : 'Đặt lại'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Trạng thái rỗng */}
      {filteredAndSortedProducts.length === 0 ? (
        <div className="w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8">
          {products.length === 0 ? (
            <EmptyState />
          ) : (
            <div
              className={`my-8 rounded-2xl border p-8 text-center ${
                isLight
                  ? 'bg-white/85 border-[#e2d8c9] text-[#2e2418]'
                  : 'bg-zinc-900/60 border-white/10 text-white'
              }`}
            >
              <p className="text-base font-bold mb-1">
                {isEn
                  ? 'No dishes match your current filter'
                  : 'Chưa có món nào phù hợp với bộ lọc đang chọn'}
              </p>
              <p
                className={`text-xs mb-4 ${
                  isLight ? 'text-[#6e6254]' : 'text-zinc-400'
                }`}
              >
                {isEn
                  ? 'Try switching to another taste filter or reset to view the full menu.'
                  : 'Bạn có thể đổi sang bộ lọc khẩu vị khác hoặc xem lại toàn bộ thực đơn nhé.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('all');
                    setSortBy('default');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#f5c043] text-zinc-950 text-xs font-extrabold hover:bg-[#e5b034] transition-colors cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>
                    {isEn ? `View all ${products.length} items` : `Xem toàn bộ ${products.length} món`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 lg:gap-x-10 xl:gap-x-12 gap-y-12 md:gap-y-10 lg:gap-y-12 justify-items-center w-full max-w-[1380px] mx-auto px-4 sm:px-8 md:px-11 lg:px-14 xl:px-16 py-4">
          {filteredAndSortedProducts.map((p, index) => {
            const itemCategory = categories.find(
              (c: any) => c.category_id === p.categoryId
            );
            return (
              <ProductCard
                key={`${p.isCombo ? 'combo' : 'dish'}-${p.id}`}
                id={p.id}
                name={p.name}
                ingredients={p.ingredients}
                price={p.price}
                dish_price_id={p.dish_price_id}
                prices={p.prices}
                theme={index % 2 === 0 ? 'green' : 'red'}
                layout={index % 2 === 0 ? 'image-left' : 'image-right'}
                imageUrl={p.imageUrl}
                isCombo={p.isCombo || false}
                isHalfHalf={p.isHalfHalf || false}
                categoryName={
                  itemCategory?.category_name ||
                  activeCategory?.category_name ||
                  ''
                }
                dish_type={p.dish_type}
              />
            );
          })}
        </div>
      )}

      {isSuitableWizardOpen && (
        <SuitableDishWizardModal
          isOpen={isSuitableWizardOpen}
          onClose={() => setIsSuitableWizardOpen(false)}
        />
      )}
    </>
  );
}
