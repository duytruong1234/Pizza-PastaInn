'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import {
  X,
  Check,
  SlidersHorizontal,
  ArrowLeft,
  RotateCcw,
  Loader2,
  ShoppingCart,
  Utensils,
} from 'lucide-react';
import { API_BASE, BACKEND_URL } from '@/lib/config';
import { formatPrice } from '@/lib/utils';
import { shouldBypassNextImageOptimization } from '@/lib/image';
import { useUI } from '@/components/UIProvider';
import ProductModal from './ProductModal';
import ComboModal from './ComboModal';

type DietOption = 'chay' | 'man' | 'all';
type SpicyOption = 'yes' | 'no';
type PartySizeOption = '1' | '2' | '3_4' | '5_6' | '7_plus';
type MenuGroupOption = 'pizza' | 'spaghetti' | 'gratin' | 'salad' | 'combo' | 'any';
type AllergenOption =
  | 'seafood'
  | 'beef'
  | 'chicken'
  | 'sausage'
  | 'sweet_potato'
  | 'potato'
  | 'olive'
  | 'mushroom'
  | 'green_pepper'
  | 'tomato';

interface CandidateIngredientOption {
  key: string;
  labelVi: string;
  labelEn: string;
}

export interface SuitableResultItem {
  item_type: 'dish' | 'combo';
  id: number;
  name: string;
  category_id: number | null;
  category_name: string;
  dish_type: string;
  ingredient: string;
  image: string | null;
  price: number;
  dish_price_id: string | null;
  prices: {
    dish_price_id?: string;
    size_id?: number | null;
    crust_id?: number | null;
    size_name?: string;
    crust_name?: string;
    dish_price: number;
  }[];
  applied_size_badge: string | null;
  matched_count: number;
  total_criteria_count: number;
  matched_ingredients_vi: string[];
  matched_ingredients_en: string[];
  suitability_score: number | null;
  skipped_favorite_scoring: boolean;
}

interface SuitableDishWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  zIndexClass?: string;
  onSelectDish?: (item: SuitableResultItem) => void;
}

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=400&auto=format&fit=crop';

const resolveImg = (img?: string | null) => {
  if (!img) return FALLBACK_IMAGE;
  if (img.startsWith('http')) return img;
  return `${BACKEND_URL}${img}`;
};

const DIET_CHOICES: { value: DietOption; labelVi: string; labelEn: string }[] = [
  { value: 'chay', labelVi: 'Ăn chay', labelEn: 'Vegetarian' },
  { value: 'man', labelVi: 'Ăn mặn', labelEn: 'Non-vegetarian' },
  { value: 'all', labelVi: 'Cả hai đều được', labelEn: 'Either is fine' },
];

const ALLERGEN_CHOICES: { value: AllergenOption; labelVi: string; labelEn: string }[] = [
  { value: 'seafood', labelVi: 'Hải sản (Shrimp, Squid)', labelEn: 'Seafood (Shrimp, Squid)' },
  { value: 'beef', labelVi: 'Thịt bò (Beef, Beefsteak)', labelEn: 'Beef (Beef, Beefsteak)' },
  { value: 'chicken', labelVi: 'Thịt gà (Chicken)', labelEn: 'Chicken' },
  { value: 'sausage', labelVi: 'Xúc xích (Pepperoni, Sausage)', labelEn: 'Sausage (Pepperoni, Sausage)' },
  { value: 'sweet_potato', labelVi: 'Khoai lang (Sweet potato)', labelEn: 'Sweet potato' },
  { value: 'potato', labelVi: 'Khoai tây (Potato)', labelEn: 'Potato' },
  { value: 'olive', labelVi: 'Olive', labelEn: 'Olive' },
  { value: 'mushroom', labelVi: 'Nấm (Mushroom)', labelEn: 'Mushroom' },
  { value: 'green_pepper', labelVi: 'Ớt chuông xanh (Green pepper)', labelEn: 'Green pepper' },
  { value: 'tomato', labelVi: 'Cà chua (Tomato)', labelEn: 'Tomato' },
];

const SPICY_CHOICES: { value: SpicyOption; labelVi: string; labelEn: string }[] = [
  { value: 'yes', labelVi: 'Có', labelEn: 'Yes' },
  { value: 'no', labelVi: 'Không', labelEn: 'No' },
];

const PARTY_CHOICES: {
  value: PartySizeOption;
  labelVi: string;
  labelEn: string;
  ruleVi: string;
  ruleEn: string;
}[] = [
  {
    value: '1',
    labelVi: 'Một mình',
    labelEn: '1 person',
    ruleVi: 'Loại pizza size L và các Combo có lựa chọn pizza size L.',
    ruleEn: 'Excludes Large pizzas and Combos with Large pizza options.',
  },
  {
    value: '2',
    labelVi: '2 người',
    labelEn: '2 people',
    ruleVi: 'Loại pizza size L và các Combo có lựa chọn pizza size L.',
    ruleEn: 'Excludes Large pizzas and Combos with Large pizza options.',
  },
  {
    value: '3_4',
    labelVi: '3–4 người',
    labelEn: '3–4 people',
    ruleVi: 'Không loại món theo kích thước pizza.',
    ruleEn: 'All pizza sizes included.',
  },
  {
    value: '5_6',
    labelVi: '5–6 người',
    labelEn: '5–6 people',
    ruleVi: 'Loại pizza size R (chỉ gợi ý pizza size L cho nhóm đông).',
    ruleEn: 'Excludes Regular pizzas (suggests Large size for groups).',
  },
  {
    value: '7_plus',
    labelVi: 'Từ 7 người trở lên',
    labelEn: '7+ people',
    ruleVi: 'Loại pizza size R (chỉ gợi ý pizza size L cho nhóm đông).',
    ruleEn: 'Excludes Regular pizzas (suggests Large size for groups).',
  },
];

const MENU_GROUP_CHOICES: { value: MenuGroupOption; labelVi: string; labelEn: string }[] = [
  { value: 'pizza', labelVi: 'Pizza', labelEn: 'Pizza' },
  { value: 'spaghetti', labelVi: 'Mì Ý', labelEn: 'Spaghetti' },
  { value: 'gratin', labelVi: 'Cơm Ý đút lò', labelEn: 'Gratin / Risotto' },
  { value: 'salad', labelVi: 'Salad', labelEn: 'Salad' },
  { value: 'combo', labelVi: 'Combo', labelEn: 'Combo' },
  { value: 'any', labelVi: 'Không có lựa chọn cụ thể', labelEn: 'No specific preference' },
];

export default function SuitableDishWizardModal({
  isOpen,
  onClose,
  zIndexClass = 'z-[1200]',
  onSelectDish,
}: SuitableDishWizardModalProps) {
  const { theme, lang, td, ti, tc } = useUI();
  const isLight = theme === 'light';
  const isEn = lang === 'en';

  const [mounted, setMounted] = useState(false);
  const [viewMode, setViewMode] = useState<'form' | 'results'>('form');

  // Trạng thái 6 câu hỏi
  const [diet, setDiet] = useState<DietOption>('all');
  const [allergies, setAllergies] = useState<AllergenOption[]>([]);
  const [canEatSpicy, setCanEatSpicy] = useState<SpicyOption>('yes');
  const [partySize, setPartySize] = useState<PartySizeOption>('3_4');
  const [categories, setCategories] = useState<MenuGroupOption[]>(['any']);
  const [favoriteIngredients, setFavoriteIngredients] = useState<string[]>([]);

  // Danh sách nguyên liệu hiển thị động ở Câu 6
  const [candidateIngredients, setCandidateIngredients] = useState<CandidateIngredientOption[]>([]);
  const [loadingIngredients, setLoadingIngredients] = useState(false);

  // Kết quả gợi ý
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<SuitableResultItem[]>([]);
  const [totalCriteriaCount, setTotalCriteriaCount] = useState(0);
  const [skippedFavoriteScoring, setSkippedFavoriteScoring] = useState(true);

  // Modal xem/chọn món từ danh sách kết quả
  const [selectedDishForModal, setSelectedDishForModal] = useState<SuitableResultItem | null>(null);
  const [selectedComboForModal, setSelectedComboForModal] = useState<SuitableResultItem | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !selectedDishForModal && !selectedComboForModal) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, selectedDishForModal, selectedComboForModal]);

  const fetchAvailableIngredients = useCallback(async () => {
    if (!isOpen) return;
    setLoadingIngredients(true);
    try {
      const res = await fetch(`${API_BASE}/recommendations/suitable/ingredients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diet,
          allergies,
          canEatSpicy,
          partySize,
          categories,
        }),
      });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && Array.isArray(json.data)) {
        const opts: CandidateIngredientOption[] = json.data;
        setCandidateIngredients(opts);
        const validSet = new Set(opts.map((o) => o.key));
        setFavoriteIngredients((prev) => prev.filter((k) => validSet.has(k)));
      }
    } catch (err) {
      console.error('Error loading survey ingredients:', err);
    } finally {
      setLoadingIngredients(false);
    }
  }, [isOpen, diet, allergies, canEatSpicy, partySize, categories]);

  useEffect(() => {
    fetchAvailableIngredients();
  }, [fetchAvailableIngredients]);

  const toggleAllergen = (val: AllergenOption) => {
    setAllergies((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
    );
  };

  const toggleCategory = (val: MenuGroupOption) => {
    if (val === 'any') {
      setCategories(['any']);
      return;
    }
    setCategories((prev) => {
      const withoutAny = prev.filter((c) => c !== 'any');
      const next = withoutAny.includes(val)
        ? withoutAny.filter((c) => c !== val)
        : [...withoutAny, val];
      return next.length === 0 ? ['any'] : next;
    });
  };

  const toggleFavoriteIngredient = (key: string) => {
    setFavoriteIngredients((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleResetAll = () => {
    setDiet('all');
    setAllergies([]);
    setCanEatSpicy('yes');
    setPartySize('3_4');
    setCategories(['any']);
    setFavoriteIngredients([]);
    setViewMode('form');
  };

  const handleSubmitSurvey = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/recommendations/suitable`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diet,
          allergies,
          canEatSpicy,
          partySize,
          categories,
          favoriteIngredients,
        }),
      });
      const json = await res.json();
      if (json?.success && json.data) {
        setResults(json.data.items || []);
        setTotalCriteriaCount(json.data.total_criteria_count || 0);
        setSkippedFavoriteScoring(Boolean(json.data.skipped_favorite_scoring));
        setViewMode('results');
      }
    } catch (err) {
      console.error('Error evaluating suitable dishes:', err);
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted || !isOpen) return null;

  const activePartyRule = PARTY_CHOICES.find((p) => p.value === partySize);

  const optionPillClass = (selected: boolean, variant: 'gold' | 'red' = 'gold') => {
    if (selected) {
      if (variant === 'red') {
        return 'bg-[#ee2828] text-white border-[#ee2828] font-bold shadow-sm';
      }
      return 'bg-[#f5c043] text-zinc-950 border-[#f5c043] font-bold shadow-sm';
    }
    return isLight
      ? 'bg-white text-zinc-800 border-[#ddd2c0] hover:border-[#b9a88e] hover:bg-[#faf6ef]'
      : 'bg-white/[0.05] text-zinc-200 border-white/15 hover:border-white/30 hover:bg-white/[0.1]';
  };

  return createPortal(
    <>
      <div
        data-modal-portal="true"
        className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-sm animate-fadeIn`}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Find Suitable Dishes' : 'Gợi ý món ăn phù hợp'}
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${
            isLight
              ? 'bg-[#faf7f2] text-zinc-900 border-[#ded2be]'
              : 'bg-[#181411] text-white border-white/15'
          }`}
        >
          {/* Header */}
          <div
            className={`px-5 sm:px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
              isLight ? 'bg-white border-[#e5dac8]' : 'bg-[#211b17] border-white/10'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {viewMode === 'results' ? (
                <button
                  type="button"
                  onClick={() => setViewMode('form')}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                    isLight
                      ? 'border-[#ddd2c0] hover:bg-stone-100 text-zinc-700'
                      : 'border-white/15 hover:bg-white/10 text-zinc-200'
                  }`}
                  title={isEn ? 'Back to questions' : 'Quay lại câu hỏi'}
                >
                  <ArrowLeft size={16} />
                </button>
              ) : (
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isLight
                      ? 'bg-[#235328] text-white'
                      : 'bg-[#f5c043]/20 text-[#f5c043]'
                  }`}
                >
                  <SlidersHorizontal size={17} />
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-wide truncate">
                  {viewMode === 'form'
                    ? isEn
                      ? 'Find Suitable Dishes'
                      : 'Gợi ý món ăn phù hợp'
                    : isEn
                      ? `Recommended Results (${results.length})`
                      : `Kết quả món ăn phù hợp (${results.length} món)`}
                </h2>
                <p className={`text-xs truncate ${isLight ? 'text-stone-500' : 'text-zinc-400'}`}>
                  {viewMode === 'form'
                    ? isEn
                      ? 'Answer 6 quick questions to filter and rank dishes by suitability score'
                      : 'Trả lời 6 câu hỏi về sở thích và điều kiện ăn uống để lọc & chấm điểm món phù hợp'
                    : skippedFavoriteScoring
                      ? isEn
                        ? 'Filtered by Questions 1–5 (no score deduction when skipping Question 6)'
                        : 'Đã lọc theo Câu 1 đến Câu 5 (không trừ điểm do bỏ qua chọn nguyên liệu yêu thích)'
                      : isEn
                        ? `Sorted by suitability score out of 100 (${totalCriteriaCount} reference ingredients)`
                        : `Sắp xếp theo Điểm phù hợp thang 100 (đối chiếu trên ${totalCriteriaCount} nguyên liệu)`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetAll}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  isLight
                    ? 'border-[#ddd2c0] text-zinc-700 hover:bg-stone-100'
                    : 'border-white/15 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <RotateCcw size={13} />
                <span className="hidden sm:inline">{isEn ? 'Reset' : 'Làm mới'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  isLight ? 'hover:bg-stone-100 text-zinc-600' : 'hover:bg-white/10 text-zinc-300'
                }`}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Nội dung chính */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 custom-scrollbar">
            {viewMode === 'form' ? (
              <>
                {/* Câu 1 */}
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                  }`}
                >
                  <h3 className="text-sm font-extrabold mb-2.5">
                    {isEn
                      ? 'Question 1. Do you prefer vegetarian or non-vegetarian dishes?'
                      : 'Câu 1. Bạn ăn chay hay ăn mặn?'}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {DIET_CHOICES.map((opt) => {
                      const active = diet === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDiet(opt.value)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs border transition-all cursor-pointer ${optionPillClass(
                            active
                          )}`}
                        >
                          {active && <Check size={13} strokeWidth={2.8} />}
                          <span>{isEn ? opt.labelEn : opt.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Câu 2 */}
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                    <h3 className="text-sm font-extrabold">
                      {isEn
                        ? 'Question 2. Are you allergic to any of the ingredients below?'
                        : 'Câu 2. Bạn có dị ứng với nguyên liệu nào dưới đây không?'}
                    </h3>
                    <span className={`text-[11px] ${isLight ? 'text-stone-500' : 'text-zinc-400'}`}>
                      {isEn ? 'Select multiple if applicable' : 'Có thể chọn nhiều nguyên liệu hoặc bỏ trống'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGEN_CHOICES.map((opt) => {
                      const active = allergies.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => toggleAllergen(opt.value)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs border transition-all cursor-pointer ${optionPillClass(
                            active,
                            'red'
                          )}`}
                        >
                          {active && <Check size={13} strokeWidth={2.8} />}
                          <span>{isEn ? opt.labelEn : opt.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                  {allergies.length > 0 && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className={isLight ? 'text-[#b42318] font-semibold' : 'text-red-300 font-semibold'}>
                        {isEn
                          ? `Excluding dishes containing ${allergies.length} selected allergen group(s).`
                          : `Hệ thống sẽ loại bỏ mọi món chứa ${allergies.length} nhóm nguyên liệu dị ứng đã chọn.`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAllergies([])}
                        className="underline font-bold cursor-pointer shrink-0"
                      >
                        {isEn ? 'Clear allergies' : 'Bỏ chọn dị ứng'}
                      </button>
                    </div>
                  )}
                </section>

                {/* Câu 3 */}
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                  }`}
                >
                  <h3 className="text-sm font-extrabold mb-2.5">
                    {isEn ? 'Question 3. Can you eat spicy food?' : 'Câu 3. Bạn có ăn được cay không?'}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {SPICY_CHOICES.map((opt) => {
                      const active = canEatSpicy === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCanEatSpicy(opt.value)}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs border transition-all cursor-pointer ${optionPillClass(
                            active
                          )}`}
                        >
                          {active && <Check size={13} strokeWidth={2.8} />}
                          <span>{isEn ? opt.labelEn : opt.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                  {canEatSpicy === 'no' && (
                    <p className={`mt-2 text-xs ${isLight ? 'text-stone-500' : 'text-zinc-400'}`}>
                      {isEn
                        ? 'Excludes dishes containing Chili, Dry Chilli, Chilli Powder, Tabasco Sauce, or Kimchi.'
                        : 'Loại bỏ các món có thành phần cay như Chili, Dry Chilli, Chilli Powder, Tabasco Sauce hoặc Kim chi.'}
                    </p>
                  )}
                </section>

                {/* Câu 4 */}
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                  }`}
                >
                  <h3 className="text-sm font-extrabold mb-2.5">
                    {isEn
                      ? 'Question 4. How many people are dining?'
                      : 'Câu 4. Bạn dự định dùng bữa với bao nhiêu người?'}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {PARTY_CHOICES.map((opt) => {
                      const active = partySize === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setPartySize(opt.value)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs border transition-all cursor-pointer ${optionPillClass(
                            active
                          )}`}
                        >
                          {active && <Check size={13} strokeWidth={2.8} />}
                          <span>{isEn ? opt.labelEn : opt.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                  {activePartyRule && (
                    <p className={`mt-2 text-xs ${isLight ? 'text-stone-600' : 'text-zinc-400'}`}>
                      {isEn ? activePartyRule.ruleEn : activePartyRule.ruleVi}
                    </p>
                  )}
                </section>

                {/* Câu 5 */}
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                    <h3 className="text-sm font-extrabold">
                      {isEn
                        ? 'Question 5. Which menu categories would you like to choose?'
                        : 'Câu 5. Bạn muốn lựa chọn nhóm món ăn nào?'}
                    </h3>
                    <span className={`text-[11px] ${isLight ? 'text-stone-500' : 'text-zinc-400'}`}>
                      {isEn ? 'Select one or multiple categories' : 'Có thể chọn nhiều phương án'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {MENU_GROUP_CHOICES.map((opt) => {
                      const active = categories.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => toggleCategory(opt.value)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs border transition-all cursor-pointer ${optionPillClass(
                            active
                          )}`}
                        >
                          {active && <Check size={13} strokeWidth={2.8} />}
                          <span>{isEn ? opt.labelEn : opt.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Câu 6 */}
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
                    <h3 className="text-sm font-extrabold">
                      {isEn
                        ? 'Question 6. Which ingredients do you like?'
                        : 'Câu 6. Bạn yêu thích nguyên liệu nào?'}
                    </h3>
                    <span className={`text-[11px] font-semibold ${isLight ? 'text-[#235328]' : 'text-[#f5c043]'}`}>
                      {isEn
                        ? `${candidateIngredients.length} reference ingredients`
                        : `${candidateIngredients.length} nguyên liệu đối chiếu`}
                    </span>
                  </div>
                  <p className={`text-xs mb-3 ${isLight ? 'text-stone-500' : 'text-zinc-400'}`}>
                    {isEn
                      ? 'Only ingredients from your selected categories (excluding reported allergens) are shown. You may skip this question.'
                      : 'Chỉ hiển thị nguyên liệu thuộc nhóm món đã chọn ở Câu 5 và tự động ẩn các nguyên liệu đã báo dị ứng ở Câu 2. Bạn có thể bỏ qua câu hỏi này.'}
                  </p>

                  {loadingIngredients ? (
                    <div className="flex items-center gap-2 py-4 text-xs opacity-70">
                      <Loader2 size={15} className="animate-spin" />
                      <span>{isEn ? 'Updating ingredients...' : 'Đang tải nguyên liệu phù hợp...'}</span>
                    </div>
                  ) : candidateIngredients.length === 0 ? (
                    <p className="text-xs italic opacity-75 py-2">
                      {isEn
                        ? 'No additional selectable ingredients for the current filter combination.'
                        : 'Không còn nguyên liệu đối chiếu nào trong tổ hợp lọc hiện tại.'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {candidateIngredients.map((ing) => {
                        const active = favoriteIngredients.includes(ing.key);
                        return (
                          <button
                            key={ing.key}
                            type="button"
                            onClick={() => toggleFavoriteIngredient(ing.key)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer ${optionPillClass(
                              active
                            )}`}
                          >
                            {active && <Check size={13} strokeWidth={2.8} />}
                            <span>{isEn ? ing.labelEn : ing.labelVi}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            ) : (
              /* Màn hình Kết quả gợi ý */
              <div className="space-y-4">
                {!skippedFavoriteScoring && totalCriteriaCount > 0 && (
                  <div
                    className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                      isLight
                        ? 'bg-[#f4efe4] border-[#ded2be] text-zinc-800'
                        : 'bg-white/[0.04] border-white/10 text-zinc-200'
                    }`}
                  >
                    <span>
                      <strong>{isEn ? 'Scoring Formula:' : 'Công thức chấm điểm:'}</strong>{' '}
                      {isEn
                        ? `(Matched favorite ingredients in dish / ${totalCriteriaCount} reference ingredients) × 100`
                        : `(Số nguyên liệu yêu thích có trong món / ${totalCriteriaCount} nguyên liệu được xét) × 100`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewMode('form')}
                      className="font-bold underline cursor-pointer"
                    >
                      {isEn ? 'Edit answers' : 'Sửa câu trả lời'}
                    </button>
                  </div>
                )}

                {results.length === 0 ? (
                  <div
                    className={`rounded-2xl border p-10 text-center ${
                      isLight ? 'bg-white border-[#e6dccb]' : 'bg-[#211c18] border-white/10'
                    }`}
                  >
                    <Utensils className="mx-auto mb-3 opacity-50" size={28} />
                    <p className="text-base font-extrabold mb-1">
                      {isEn
                        ? 'No dishes match all selected conditions'
                        : 'Không tìm thấy món ăn nào thỏa mãn đồng thời các điều kiện đã chọn'}
                    </p>
                    <p className={`text-xs mb-4 ${isLight ? 'text-stone-500' : 'text-zinc-400'}`}>
                      {isEn
                        ? 'Please adjust your dietary or allergy filters to see more options.'
                        : 'Bạn có thể quay lại điều chỉnh bớt điều kiện lọc để xem thêm gợi ý.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setViewMode('form')}
                      className="px-4 py-2 rounded-xl bg-[#f5c043] text-zinc-950 text-xs font-extrabold cursor-pointer"
                    >
                      {isEn ? 'Back to Questions' : 'Quay lại chỉnh tiêu chí'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {results.map((item) => {
                      const imgUrl = resolveImg(item.image);
                      const matchedLabels = isEn
                        ? item.matched_ingredients_en
                        : item.matched_ingredients_vi;
                      return (
                        <div
                          key={`${item.item_type}-${item.id}`}
                          className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                            isLight
                              ? 'bg-white border-[#e4d8c5] hover:border-[#c8b79c]'
                              : 'bg-[#211c18] border-white/12 hover:border-white/25'
                          }`}
                        >
                          <div className="flex gap-3">
                            <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-white/10 bg-black/10">
                              <Image
                                src={imgUrl}
                                alt={item.name}
                                fill
                                sizes="80px"
                                className="object-cover"
                                unoptimized={shouldBypassNextImageOptimization(imgUrl)}
                              />
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="font-extrabold text-sm leading-snug line-clamp-1">
                                  {item.item_type === 'combo' ? item.name : td(item.name)}
                                </h4>
                                {item.suitability_score !== null ? (
                                  <span
                                    className={`shrink-0 text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${
                                      item.suitability_score > 0
                                        ? isLight
                                          ? 'bg-emerald-50 text-[#235328] border-emerald-200'
                                          : 'bg-[#f5c043]/20 text-[#f5c043] border-[#f5c043]/40'
                                        : isLight
                                          ? 'bg-stone-100 text-stone-600 border-stone-200'
                                          : 'bg-white/10 text-zinc-300 border-white/15'
                                    }`}
                                  >
                                    {isEn
                                      ? `${item.suitability_score} pts`
                                      : `${item.suitability_score} điểm`}
                                  </span>
                                ) : (
                                  <span
                                    className={`shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-md border ${
                                      isLight
                                        ? 'bg-emerald-50 text-[#235328] border-emerald-200'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    }`}
                                  >
                                    {isEn ? 'Matched' : 'Phù hợp'}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    isLight
                                      ? 'bg-stone-100 text-stone-700'
                                      : 'bg-white/10 text-zinc-300'
                                  }`}
                                >
                                  {td(item.category_name)}
                                </span>
                                {item.dish_type === 'chay' && item.item_type === 'dish' && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#235328] text-white">
                                    {isEn ? 'Vegetarian' : 'Món chay'}
                                  </span>
                                )}
                                {item.applied_size_badge && (
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      isLight
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                                    }`}
                                  >
                                    {item.applied_size_badge}
                                  </span>
                                )}
                              </div>

                              {item.ingredient && (
                                <p
                                  className={`text-[11px] line-clamp-2 mt-1 leading-snug ${
                                    isLight ? 'text-stone-600' : 'text-zinc-400'
                                  }`}
                                >
                                  {item.item_type === 'combo'
                                    ? tc(item.ingredient)
                                    : ti(item.ingredient)}
                                </p>
                              )}

                              {!item.skipped_favorite_scoring && (
                                <p
                                  className={`text-[11px] mt-1 font-medium truncate ${
                                    isLight ? 'text-[#235328]' : 'text-[#f5c043]'
                                  }`}
                                >
                                  {item.matched_count > 0
                                    ? isEn
                                      ? `Matched ${item.matched_count}/${item.total_criteria_count}: ${matchedLabels.join(', ')}`
                                      : `Trùng ${item.matched_count}/${item.total_criteria_count} nguyên liệu: ${matchedLabels.join(', ')}`
                                    : isEn
                                      ? `Matched 0/${item.total_criteria_count} favorite ingredients`
                                      : `Trùng 0/${item.total_criteria_count} nguyên liệu yêu thích`}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-dashed border-current/10">
                            <span
                              className={`text-sm font-black ${
                                isLight ? 'text-[#a82e10]' : 'text-[#f5c043]'
                              }`}
                            >
                              {formatPrice(item.price)}
                            </span>

                            <button
                              type="button"
                              onClick={() => {
                                if (item.item_type === 'combo') {
                                  setSelectedComboForModal(item);
                                } else if (onSelectDish) {
                                  onSelectDish(item);
                                } else {
                                  setSelectedDishForModal(item);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#ee2828] hover:bg-[#d42020] text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              <ShoppingCart size={13} />
                              <span>{isEn ? 'Select Dish' : 'Chọn món'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div
            className={`px-5 sm:px-6 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 ${
              isLight ? 'bg-white border-[#e5dac8]' : 'bg-[#211b17] border-white/10'
            }`}
          >
            {viewMode === 'form' ? (
              <>
                <span className={`text-xs ${isLight ? 'text-stone-600' : 'text-zinc-400'}`}>
                  {favoriteIngredients.length > 0
                    ? isEn
                      ? `Selected ${favoriteIngredients.length} favorite ingredient(s)`
                      : `Đã chọn ${favoriteIngredients.length} nguyên liệu yêu thích`
                    : isEn
                      ? 'Optional Question 6: Leave blank to filter by Questions 1–5 only'
                      : 'Câu 6 không bắt buộc: Để trống nếu chỉ lọc theo Câu 1 đến Câu 5'}
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmitSurvey}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ee2828] hover:bg-[#d42020] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  <span>{isEn ? 'Find Suitable Dishes' : 'Xem món ăn phù hợp'}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('form')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    isLight
                      ? 'border-[#d6c8b2] text-zinc-800 hover:bg-stone-100'
                      : 'border-white/15 text-white hover:bg-white/10'
                  }`}
                >
                  <ArrowLeft size={14} />
                  <span>{isEn ? 'Modify Answers' : 'Chỉnh lại câu trả lời'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-[#235328] hover:bg-[#1b411f] text-white text-xs font-extrabold transition-colors cursor-pointer"
                >
                  {isEn ? 'Done' : 'Hoàn tất'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mở chi tiết món hoặc Combo ngay từ danh sách gợi ý */}
      {selectedDishForModal && (
        <ProductModal
          isOpen={true}
          onClose={() => setSelectedDishForModal(null)}
          hideSuitableButton={true}
          product={{
            id: selectedDishForModal.id,
            name: selectedDishForModal.name,
            ingredients: selectedDishForModal.ingredient || '',
            basePrice: selectedDishForModal.price,
            prices: selectedDishForModal.prices || [],
            imageUrl: resolveImg(selectedDishForModal.image),
            dish_type: selectedDishForModal.dish_type,
          }}
          categoryName={selectedDishForModal.category_name}
        />
      )}

      {selectedComboForModal && (
        <ComboModal
          isOpen={true}
          onClose={() => setSelectedComboForModal(null)}
          zIndexClass="z-[1300]"
          comboId={selectedComboForModal.id}
          comboName={selectedComboForModal.name}
          comboPrice={selectedComboForModal.price}
          comboDescription={selectedComboForModal.ingredient || ''}
          imageUrl={resolveImg(selectedComboForModal.image)}
        />
      )}
    </>,
    document.body
  );
}
