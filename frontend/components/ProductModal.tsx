'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { formatPrice } from '@/lib/utils';
import { shouldBypassNextImageOptimization } from '@/lib/image';
import {
  X,
  ShoppingCart,
  Check,
  Minus,
  Plus,
  Utensils,
  Layers,
  ChefHat,
  ChevronRight,
} from 'lucide-react';
import { useCartStore, CartItem } from '@/store/cartStore';
import { useRecommendationStore } from '@/store/recommendationStore';
import { useUI } from '@/components/UIProvider';
import { API_BASE, BACKEND_URL } from '@/lib/config';
import HalfHalfModal from './HalfHalfModal';

const SuitableDishWizardModal = dynamic(() => import('./SuitableDishWizardModal'), {
  ssr: false,
});

interface ProductPriceItem {
  dish_price_id?: string;
  size_id?: number | null;
  crust_id?: number | null;
  dish_price: number;
  size_name?: string;
  crust_name?: string;
}

interface SizeOption {
  size_id: number;
  size_name: string;
}

interface CrustOption {
  crust_id: number;
  crust_name: string;
}

interface ToppingOption {
  topping_id: number;
  topping_name: string;
  price_topping: number;
}

interface RecommendedDish {
  dish_id: number;
  dish_name: string;
  category?: string;
  ingredient?: string;
  image?: string | null;
  dish_type?: string;
  price?: number;
  dish_price_id?: string | null;
  prices?: ProductPriceItem[];
  similarity_score?: number;
  similarity_percent?: number;
  same_category?: boolean;
  shared_ingredients_vi?: string[];
  shared_ingredients_en?: string[];
  confidence?: number;
  match_reasons?: string[];
  reason?: string;
}

const getMinItemPrice = (item: RecommendedDish): number => {
  if (typeof item.price === 'number' && item.price > 0) return item.price;
  const pos = (item.prices || [])
    .map((p) => Number(p.dish_price))
    .filter((v) => !isNaN(v) && v > 0);
  return pos.length > 0 ? Math.min(...pos) : 0;
};

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: {
    id: number;
    name: string;
    ingredients: string;
    basePrice: number;
    prices?: ProductPriceItem[];
    imageUrl: string;
    dish_type?: string;
  };
  categoryName?: string;
  editCartItem?: CartItem | null;
  hideSuitableButton?: boolean;
}

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=600&auto=format&fit=crop';

const resolveDishImage = (img?: string | null) => {
  if (!img) return FALLBACK_IMAGE;
  if (img.startsWith('http')) return img;
  return `${BACKEND_URL}${img}`;
};

export default function ProductModal({
  isOpen,
  onClose,
  product,
  categoryName,
  editCartItem,
  hideSuitableButton = false,
}: ProductModalProps) {
  const { addToCart, removeFromCart } = useCartStore();
  const addRecentViewedDish = useRecommendationStore((s) => s.addRecentViewedDish);
  const { theme, lang, td, ti } = useUI();
  const isLight = theme === 'light';
  const isEn = lang === 'en';

  const [activeProduct, setActiveProduct] = useState(product);
  const [activeCategoryName, setActiveCategoryName] = useState(categoryName);
  const [pairingDishes, setPairingDishes] = useState<RecommendedDish[]>([]);
  const [similarDishes, setSimilarDishes] = useState<RecommendedDish[]>([]);
  const [addedPairingIds, setAddedPairingIds] = useState<Record<number, boolean>>({});

  const [sizes, setSizes] = useState<SizeOption[]>([]);
  const [crusts, setCrusts] = useState<CrustOption[]>([]);
  const [toppings, setToppings] = useState<ToppingOption[]>([]);

  const [selectedSize, setSelectedSize] = useState<SizeOption | null>(null);
  const [selectedCrust, setSelectedCrust] = useState<CrustOption | null>(null);
  const [selectedToppings, setSelectedToppings] = useState<ToppingOption[]>([]);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [isSuitableOpen, setIsSuitableOpen] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const prevOpenRef = useRef(false);
  const prevPropIdRef = useRef(product.id);

  // Chỉ đồng bộ activeProduct từ prop khi modal vừa được mở hoặc prop product.id thay đổi thực sự.
  // Tránh trường hợp component cha re-render (vd: ReorderFavorites khi recentViewedDishes đổi)
  // tạo object `product` mới và ghi đè lại món người dùng vừa bấm "Xem món".
  useEffect(() => {
    const justOpened = isOpen && !prevOpenRef.current;
    const propDishChanged = product.id !== prevPropIdRef.current;
    if (justOpened || propDishChanged) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveProduct(product);
      setActiveCategoryName(categoryName);
    }
    if (!isOpen) {
      setIsSuitableOpen(false);
    }
    prevOpenRef.current = isOpen;
    prevPropIdRef.current = product.id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, product.id, categoryName]);

  // Đóng bằng phím Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSuitableOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSuitableOpen, onClose]);

  const isEditingOriginalCartItem = Boolean(editCartItem && activeProduct.id === product.id);

  useEffect(() => {
    let cancelled = false;
    const mainContainer = document.getElementById('main-scroll-container');

    const loadDishData = async (prod: typeof activeProduct) => {
      try {
        let pricesToUse = prod.prices || [];
        // Nếu món được chuyển từ danh sách gợi ý nhưng thiếu mảng giá, tải đầy đủ từ API
        if (pricesToUse.length === 0) {
          try {
            const pricesRes = await fetch(`${API_BASE}/menu/dishes/${prod.id}/prices`);
            if (pricesRes.ok) {
              const pricesJson = await pricesRes.json();
              const fetchedPrices = pricesJson?.data;
              if (!cancelled && Array.isArray(fetchedPrices) && fetchedPrices.length > 0) {
                pricesToUse = fetchedPrices;
                setActiveProduct((prev) =>
                  prev.id === prod.id ? { ...prev, prices: fetchedPrices } : prev
                );
              }
            }
          } catch {
            // Giữ fallback basePrice
          }
        }

        const [sizesRes, crustsRes] = await Promise.all([
          fetch(`${API_BASE}/menu/sizes`),
          fetch(`${API_BASE}/menu/crusts`),
        ]);
        const sizesData = await sizesRes.json();
        const crustsData = await crustsRes.json();
        if (cancelled) return;

        if (sizesData.success) {
          const availableSizeIds = new Set(
            pricesToUse.map((p) => p.size_id).filter((id) => id !== null && id !== undefined)
          );
          const availableSizeNames = new Set(
            pricesToUse
              .map((p) => p.size_name)
              .filter((n): n is string => !!n && n !== 'Standard')
          );
          const availableSizes = (sizesData.data as SizeOption[]).filter(
            (s) =>
              availableSizeIds.has(s.size_id) ||
              (availableSizeIds.size === 0 && availableSizeNames.has(s.size_name))
          );
          setSizes(availableSizes);
          if (isEditingOriginalCartItem && editCartItem?.options?.size) {
            const match = availableSizes.find((s) => s.size_name === editCartItem.options?.size);
            setSelectedSize(match || availableSizes[0] || null);
          } else if (availableSizes.length > 0) {
            setSelectedSize(availableSizes[0]);
          } else {
            setSelectedSize(null);
          }
        }
        if (crustsData.success) {
          const availableCrustIds = new Set(
            pricesToUse.map((p) => p.crust_id).filter((id) => id !== null && id !== undefined)
          );
          const availableCrustNames = new Set(
            pricesToUse
              .map((p) => p.crust_name)
              .filter((n): n is string => !!n && n !== 'None')
          );
          const availableCrusts = (crustsData.data as CrustOption[]).filter(
            (c) =>
              availableCrustIds.has(c.crust_id) ||
              (availableCrustIds.size === 0 && availableCrustNames.has(c.crust_name))
          );
          setCrusts(availableCrusts);
          if (isEditingOriginalCartItem && editCartItem?.options?.crust) {
            const match = availableCrusts.find((c) => c.crust_name === editCartItem.options?.crust);
            setSelectedCrust(match || availableCrusts[0] || null);
          } else if (availableCrusts.length > 0) {
            setSelectedCrust(availableCrusts[0]);
          } else {
            setSelectedCrust(null);
          }
        }
      } catch (error) {
        console.error('Error fetching options:', error);
      }
    };

    const loadPairings = async (dishId: number) => {
      try {
        const res = await fetch(`${API_BASE}/recommendations/pairings/${dishId}?limit=4`);
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (cancelled) return;
        if (json?.success && Array.isArray(json.data)) {
          const filtered = (json.data as RecommendedDish[]).filter(
            (p) => p?.dish_id && p.dish_id !== dishId && !p.dish_name?.toLowerCase().includes('half')
          );
          setPairingDishes(filtered.slice(0, 4));
        } else {
          setPairingDishes([]);
        }
      } catch (e) {
        if (!cancelled) console.warn('Error fetching pairing dishes:', e);
      }
    };

    const loadSimilar = async (dishId: number) => {
      try {
        const res = await fetch(`${API_BASE}/recommendations/similar/${dishId}?limit=4`);
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (cancelled) return;
        if (json?.success && Array.isArray(json.data)) {
          const filtered = (json.data as RecommendedDish[]).filter(
            (p) => p?.dish_id && p.dish_id !== dishId && !p.dish_name?.toLowerCase().includes('half')
          );
          setSimilarDishes(filtered.slice(0, 4));
        } else {
          setSimilarDishes([]);
        }
      } catch (e) {
        if (!cancelled) console.warn('Error fetching similar dishes:', e);
      }
    };

    if (isOpen) {
      if (mainContainer) mainContainer.style.overflow = 'hidden';
      addRecentViewedDish({
        dish_id: activeProduct.id,
        dish_name: activeProduct.name,
        category: activeCategoryName,
      });
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadDishData(activeProduct);
      loadPairings(activeProduct.id);
      loadSimilar(activeProduct.id);
      setAddedPairingIds({});
      if (isEditingOriginalCartItem && editCartItem) {
        setQuantity(editCartItem.quantity);
        setNote(editCartItem.options?.notes || '');
      } else {
        setQuantity(1);
        setSelectedToppings([]);
        setNote('');
      }
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      if (mainContainer) mainContainer.style.overflow = '';
      setPairingDishes([]);
      setSimilarDishes([]);
    }

    return () => {
      cancelled = true;
      if (mainContainer) mainContainer.style.overflow = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeProduct.id]);

  const handleQuickAddPairing = async (e: React.MouseEvent, item: RecommendedDish) => {
    e.stopPropagation();
    const firstPrice = item.prices?.[0];
    const unitPrice = item.price || firstPrice?.dish_price || 0;
    const priceId =
      item.dish_price_id || firstPrice?.dish_price_id || `${item.dish_id}_default`;

    await addToCart({
      type: 'regular',
      dish_id: item.dish_id,
      dish_price_id: priceId,
      name: item.dish_name,
      price: unitPrice,
      quantity: 1,
      imageUrl: resolveDishImage(item.image),
      options: {
        size:
          firstPrice?.size_name && firstPrice.size_name !== 'Standard'
            ? firstPrice.size_name
            : undefined,
        crust:
          firstPrice?.crust_name && firstPrice.crust_name !== 'None'
            ? firstPrice.crust_name
            : undefined,
      },
    });

    setAddedPairingIds((prev) => ({ ...prev, [item.dish_id]: true }));
    setTimeout(() => {
      setAddedPairingIds((prev) => ({ ...prev, [item.dish_id]: false }));
    }, 1800);
  };

  const handleSwitchProduct = (item: RecommendedDish) => {
    setActiveProduct({
      id: item.dish_id,
      name: item.dish_name,
      ingredients: item.ingredient || '',
      basePrice: getMinItemPrice(item),
      prices: item.prices || [],
      imageUrl: resolveDishImage(item.image),
      dish_type: item.dish_type || 'man',
    });
    setActiveCategoryName(item.category || '');
    setSizes([]);
    setCrusts([]);
    setSelectedSize(null);
    setSelectedCrust(null);
    setSelectedToppings([]);
    setNote('');
    setQuantity(1);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toppingType =
    activeCategoryName?.toLowerCase().includes('spaghetti') ||
    activeCategoryName?.toLowerCase().includes('gratin') ||
    activeCategoryName?.toLowerCase().includes('risotto')
      ? 'spaghetti'
      : 'pizza';
  const isSimpleProduct =
    activeCategoryName?.toLowerCase().includes('salad') ||
    activeCategoryName?.toLowerCase().includes('drink');

  const fetchToppings = async (size_id: number | null) => {
    try {
      const url = size_id
        ? `${API_BASE}/menu/toppings?size_id=${size_id}&type=${toppingType}`
        : `${API_BASE}/menu/toppings?type=${toppingType}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        const sortedToppings = (data.data as ToppingOption[]).sort(
          (a, b) => a.topping_id - b.topping_id
        );
        setToppings(sortedToppings);
        if (isEditingOriginalCartItem && editCartItem?.options?.toppings) {
          const matchedToppings = sortedToppings.filter((t) =>
            editCartItem.options?.toppings?.some((et) => et.topping_id === t.topping_id)
          );
          setSelectedToppings(matchedToppings);
        } else {
          // Khi đổi kích cỡ bánh, lọc bỏ topping không còn tồn tại trong kích cỡ mới
          const allowedIds = new Set(sortedToppings.map((t) => t.topping_id));
          setSelectedToppings((prev) => prev.filter((t) => allowedIds.has(t.topping_id)));
        }
      }
    } catch (error) {
      console.error('Error fetching toppings:', error);
    }
  };

  useEffect(() => {
    if (isSimpleProduct) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setToppings([]);
      return;
    }

    if (selectedSize) {
      fetchToppings(selectedSize.size_id);
    } else if (sizes.length === 0) {
      fetchToppings(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSize, sizes.length, toppingType, isSimpleProduct]);

  if (
    isOpen &&
    (activeProduct?.name?.toLowerCase().includes('half') ||
      (isEditingOriginalCartItem && editCartItem?.type === 'half_half'))
  ) {
    return <HalfHalfModal isOpen={isOpen} onClose={onClose} editCartItem={editCartItem} />;
  }

  if (!isOpen) return null;

  const productImageSrc = activeProduct.imageUrl || FALLBACK_IMAGE;

  const handleToppingToggle = (topping: ToppingOption) => {
    setSelectedToppings((prev) =>
      prev.some((t) => t.topping_id === topping.topping_id)
        ? prev.filter((t) => t.topping_id !== topping.topping_id)
        : [...prev, topping]
    );
  };

  let exactDishPriceObj: ProductPriceItem | undefined;
  if (selectedSize || selectedCrust) {
    exactDishPriceObj = activeProduct.prices?.find((p) => {
      const matchSize = !selectedSize
        ? true
        : p.size_id != null
          ? p.size_id === selectedSize.size_id
          : p.size_name === selectedSize.size_name;
      const matchCrust = !selectedCrust
        ? true
        : p.crust_id != null
          ? p.crust_id === selectedCrust.crust_id
          : p.crust_name === selectedCrust.crust_name;
      return matchSize && matchCrust;
    });
  }
  if (!exactDishPriceObj && activeProduct.prices && activeProduct.prices.length > 0) {
    exactDishPriceObj = activeProduct.prices[0];
  }

  const currentBasePrice = exactDishPriceObj
    ? exactDishPriceObj.dish_price
    : activeProduct.basePrice;
  const extraToppingsPrice = selectedToppings.reduce(
    (sum, t) => sum + (t.price_topping || 0),
    0
  );
  const totalPrice = (currentBasePrice + extraToppingsPrice) * quantity;

  const handleAddToCart = async () => {
    const dish_price_id = exactDishPriceObj?.dish_price_id || `${activeProduct.id}_default`;

    if (isEditingOriginalCartItem && editCartItem) {
      await removeFromCart(editCartItem.id);
    }

    addToCart({
      type: 'regular',
      dish_id: activeProduct.id,
      dish_price_id,
      name: activeProduct.name,
      price: currentBasePrice + extraToppingsPrice,
      quantity,
      imageUrl: activeProduct.imageUrl,
      options: {
        size: selectedSize?.size_name,
        crust: selectedCrust?.crust_name,
        toppings: selectedToppings.map((t) => ({
          topping_id: t.topping_id,
          name: t.topping_name,
          price: t.price_topping || 0,
        })),
        notes: note,
      },
    });

    onClose();
  };

  return createPortal(
    <>
      <div
        data-modal-portal="true"
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-[1200] flex items-center justify-center p-2.5 sm:p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200"
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[560px] md:max-w-[940px] lg:max-w-[1040px] max-h-[88dvh] md:h-[min(580px,84dvh)] lg:h-[min(600px,84dvh)] rounded-2xl overflow-hidden flex flex-col md:flex-row shadow-[0_24px_60px_rgba(0,0,0,0.65)] relative transition-colors ${
          isLight
            ? 'bg-[#fbf8f2] text-[#1c1208] border border-[#dfd3bf]'
            : 'bg-[#9f280a] text-white'
        }`}
      >
        {/* Cột trái: Hình ảnh món ăn */}
        <div className="w-full md:w-[50%] lg:w-[52%] relative h-[210px] sm:h-[240px] md:h-full shrink-0 overflow-hidden">
          <Image
            src={productImageSrc}
            alt={activeProduct.name}
            fill
            sizes="(max-width: 768px) 100vw, 52vw"
            unoptimized={shouldBypassNextImageOptimization(productImageSrc)}
            className="object-cover"
          />
        </div>

        {/* Cột phải: Header cố định + Nội dung cuộn + Footer cố định */}
        <div className="w-full md:w-[50%] lg:w-[48%] flex-1 md:h-full flex flex-col min-h-0 overflow-hidden relative bg-transparent">
          {/* 1. Header cố định (Nút X không bao giờ đè lên nội dung khi cuộn) */}
          <div
            className={`px-4 sm:px-6 pt-4 pb-2.5 border-b flex items-start justify-between gap-3 shrink-0 ${
              isLight ? 'border-[#e6dccb]' : 'border-white/20'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="product-modal-title"
                  className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug"
                >
                  {td(activeProduct.name?.normalize('NFC'))}
                </h2>
                {activeProduct.dish_type && (
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-sm font-semibold uppercase tracking-wider border bg-transparent ${
                      activeProduct.dish_type === 'chay'
                        ? isLight
                          ? 'text-[#235328] border-[#235328]/40'
                          : 'text-white/90 border-white/35'
                        : isLight
                          ? 'text-[#6e6254] border-[#cfc3b0]'
                          : 'text-white/75 border-white/25'
                    }`}
                  >
                    {activeProduct.dish_type === 'chay'
                      ? isEn
                        ? 'Vegetarian'
                        : 'Món chay'
                      : isEn
                        ? 'Savory'
                        : 'Món mặn'}
                  </span>
                )}
              </div>
              {activeProduct.ingredients && (
                <p
                  className={`text-xs sm:text-sm mt-1 leading-relaxed ${
                    isLight ? 'text-[#5c4d3c]' : 'text-white/85'
                  }`}
                >
                  {ti(activeProduct.ingredients?.normalize('NFC'))}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại"
              title="Đóng (Esc)"
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-95 ${
                isLight
                  ? 'bg-black/[0.06] hover:bg-black/[0.12] text-[#1c1208]'
                  : 'bg-black/30 hover:bg-black/50 text-white'
              }`}
            >
              <X size={18} strokeWidth={2.3} />
            </button>
          </div>

          {/* 2. Vùng cuộn Tùy chọn & Gợi ý */}
          <div
            ref={scrollContainerRef}
            className="px-4 sm:px-6 py-3.5 overflow-y-auto overscroll-contain custom-scrollbar flex-1 min-h-0 space-y-4"
          >
            {/* Chọn Cỡ bánh */}
            {sizes.length > 0 && (
              <div>
                <h3
                  className={`font-bold text-base mb-2.5 border-b pb-1.5 ${
                    isLight ? 'border-[#e6dccb]' : 'border-white/20'
                  }`}
                >
                  {isEn ? 'Size:' : 'Kích cỡ:'}
                </h3>
                <div className="flex flex-wrap gap-2.5">
                  {sizes.map((size) => {
                    const isSelected = selectedSize?.size_id === size.size_id;
                    return (
                      <button
                        key={size.size_id}
                        type="button"
                        onClick={() => setSelectedSize(size)}
                        className={`px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                          isSelected
                            ? isLight
                              ? 'bg-[#ee2828] text-white shadow-sm'
                              : 'bg-white text-[#9f280a] shadow-sm'
                            : isLight
                              ? 'bg-black/[0.06] hover:bg-black/[0.12] text-[#1c1208]'
                              : 'bg-black/25 hover:bg-black/35 text-white'
                        }`}
                      >
                        {td(size.size_name)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Chọn Đế bánh (Không có khung nền đỏ đậm bên ngoài, không có dấu chấm đen khi chọn) */}
            {crusts.length > 0 && (
              <div>
                <h3
                  className={`font-bold text-base mb-2.5 border-b pb-1.5 ${
                    isLight ? 'border-[#e6dccb]' : 'border-white/20'
                  }`}
                >
                  {isEn ? 'Crust:' : 'Đế bánh:'}
                </h3>
                <div className="space-y-2.5">
                  {crusts.map((crust) => {
                    const isSelected = selectedCrust?.crust_id === crust.crust_id;
                    const crustPrice = activeProduct.prices?.find((p) => {
                      const matchSize = !selectedSize
                        ? true
                        : p.size_id != null
                          ? p.size_id === selectedSize.size_id
                          : p.size_name === selectedSize.size_name;
                      const matchCrust =
                        p.crust_id != null
                          ? p.crust_id === crust.crust_id
                          : p.crust_name === crust.crust_name;
                      return matchSize && matchCrust;
                    });
                    return (
                      <label
                        key={crust.crust_id}
                        onClick={() => setSelectedCrust(crust)}
                        className="flex items-center justify-between py-1 cursor-pointer select-none group"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center transition-colors ${
                              isSelected
                                ? isLight
                                  ? 'border-[#ee2828] bg-[#ee2828] text-white'
                                  : 'border-white bg-white text-[#9f280a]'
                                : isLight
                                  ? 'border-stone-400 group-hover:border-stone-600'
                                  : 'border-white/55 group-hover:border-white'
                            }`}
                          >
                            {isSelected && <Check size={11} strokeWidth={3.2} />}
                          </div>
                          <span
                            className={`text-sm transition-colors ${
                              isSelected ? 'font-bold' : 'font-medium opacity-90 group-hover:opacity-100'
                            }`}
                          >
                            {td(crust.crust_name)}
                          </span>
                        </div>
                        {crustPrice && (
                          <span
                            className={`text-sm font-bold ${
                              isSelected
                                ? isLight
                                  ? 'text-[#ee2828]'
                                  : 'text-[#f5c043]'
                                : ''
                            }`}
                          >
                            {formatPrice(crustPrice.dish_price)}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Thêm Topping (Không có khung nền đỏ đậm bên ngoài) */}
            {toppings.length > 0 && (
              <div>
                <h3
                  className={`font-bold text-base mb-2.5 border-b pb-1.5 ${
                    isLight ? 'border-[#e6dccb]' : 'border-white/20'
                  }`}
                >
                  {isEn ? 'Extra Toppings:' : 'Thêm nhân bánh:'}
                </h3>
                <div className="space-y-2.5">
                  {toppings.map((topping) => {
                    const isSelected = selectedToppings.some(
                      (t) => t.topping_id === topping.topping_id
                    );
                    return (
                      <label
                        key={topping.topping_id}
                        onClick={() => handleToppingToggle(topping)}
                        className="flex items-center justify-between py-1 cursor-pointer select-none group"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-4.5 h-4.5 rounded border-2 flex items-center justify-center transition-colors ${
                              isSelected
                                ? isLight
                                  ? 'border-[#ee2828] bg-[#ee2828] text-white'
                                  : 'border-white bg-white text-[#9f280a]'
                                : isLight
                                  ? 'border-stone-400 group-hover:border-stone-600'
                                  : 'border-white/55 group-hover:border-white'
                            }`}
                          >
                            {isSelected && <Check size={11} strokeWidth={3.2} />}
                          </div>
                          <span
                            className={`text-sm transition-colors ${
                              isSelected ? 'font-bold' : 'font-medium opacity-90 group-hover:opacity-100'
                            }`}
                          >
                            {td(topping.topping_name)}
                          </span>
                        </div>
                        <span
                          className={`text-sm font-bold ${
                            isSelected
                              ? isLight
                                ? 'text-[#ee2828]'
                                : 'text-[#f5c043]'
                              : ''
                          }`}
                        >
                          {formatPrice(topping.price_topping)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Chức năng 4: Gợi ý món ăn kết hợp (Chỉ hiển thị món đã được Quản lý xác nhận) */}
            {pairingDishes.length > 0 && (
              <div
                className={`rounded-2xl border p-3.5 ${
                  isLight
                    ? 'bg-white border-[#e2d7c5]'
                    : 'bg-black/20 border-white/15'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-2.5">
                  <Utensils
                    size={14}
                    className={isLight ? 'text-[#a82e10]' : 'text-white/80'}
                  />
                  <h3 className="font-bold text-xs sm:text-sm uppercase tracking-wider">
                    {isEn ? 'Recommended Pairings' : 'Gợi ý món ăn kết hợp'}
                  </h3>
                </div>

                <div className="flex flex-col gap-2">
                  {pairingDishes.map((item) => {
                    const displayPrice = getMinItemPrice(item);
                    const isAdded = !!addedPairingIds[item.dish_id];
                    return (
                      <div
                        key={item.dish_id}
                        onClick={() => handleSwitchProduct(item)}
                        className={`p-2 rounded-xl border flex items-center gap-2.5 transition-colors cursor-pointer group ${
                          isLight
                            ? 'bg-[#faf7f2] hover:bg-[#f3ede2] border-[#e6dccb]'
                            : 'bg-black/25 hover:bg-black/35 border-white/10'
                        }`}
                      >
                        <div className="w-12 h-12 relative rounded-lg overflow-hidden shrink-0 border border-white/10">
                          <Image
                            src={resolveDishImage(item.image)}
                            alt={item.dish_name}
                            fill
                            sizes="48px"
                            className="object-cover"
                            unoptimized={shouldBypassNextImageOptimization(item.image || '')}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold leading-snug truncate">
                            {td(item.dish_name)}
                          </p>
                          {item.reason && (
                            <p
                              className={`text-[11px] truncate ${
                                isLight ? 'text-stone-500' : 'text-white/65'
                              }`}
                            >
                              {item.reason}
                            </p>
                          )}
                          <p
                            className={`text-xs font-extrabold mt-0.5 ${
                              isLight ? 'text-[#a82e10]' : 'text-[#f5c043]'
                            }`}
                          >
                            +{formatPrice(displayPrice)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleQuickAddPairing(e, item)}
                          className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                            isAdded
                              ? 'bg-[#235328] text-white'
                              : 'bg-[#007a3f] hover:bg-[#006232] text-white'
                          }`}
                        >
                          {isAdded ? <Check size={12} /> : <Plus size={12} strokeWidth={2.5} />}
                          <span>
                            {isAdded
                              ? isEn
                                ? 'Added'
                                : 'Đã thêm'
                              : isEn
                                ? 'Add Side'
                                : 'Chọn kèm'}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Chức năng 1: Gợi ý món ăn tương tự (Dựa vào danh mục và thành phần nguyên liệu dishes.ingredient) */}
            {similarDishes.length > 0 && (
              <div
                className={`rounded-2xl border p-3.5 ${
                  isLight
                    ? 'bg-white border-[#e2d7c5]'
                    : 'bg-black/20 border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-1.5">
                    <Layers
                      size={14}
                      className={isLight ? 'text-[#235328]' : 'text-[#f5c043]'}
                    />
                    <h3 className="font-bold text-xs sm:text-sm uppercase tracking-wider">
                      {isEn ? 'Similar Dishes' : 'Gợi ý món ăn tương tự'}
                    </h3>
                  </div>
                  <span
                    className={`text-[10.5px] font-semibold ${
                      isLight ? 'text-stone-500' : 'text-white/60'
                    }`}
                  >
                    {isEn ? 'By ingredients & category' : 'Tương đồng nguyên liệu'}
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {similarDishes.map((item) => {
                    const displayPrice = getMinItemPrice(item);
                    const sharedList = isEn
                      ? item.shared_ingredients_en
                      : item.shared_ingredients_vi;
                    return (
                      <div
                        key={`similar-${item.dish_id}`}
                        onClick={() => handleSwitchProduct(item)}
                        className={`p-2 rounded-xl border flex items-center gap-2.5 transition-colors cursor-pointer group ${
                          isLight
                            ? 'bg-[#faf7f2] hover:bg-[#f3ede2] border-[#e6dccb]'
                            : 'bg-black/25 hover:bg-black/35 border-white/10'
                        }`}
                      >
                        <div className="w-12 h-12 relative rounded-lg overflow-hidden shrink-0 border border-white/10">
                          <Image
                            src={resolveDishImage(item.image)}
                            alt={item.dish_name}
                            fill
                            sizes="48px"
                            className="object-cover"
                            unoptimized={shouldBypassNextImageOptimization(item.image || '')}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-bold leading-snug truncate">
                              {td(item.dish_name)}
                            </p>
                            {typeof item.similarity_percent === 'number' && (
                              <span
                                className={`shrink-0 text-[11px] font-semibold ${
                                  isLight ? 'text-[#6e6254]' : 'text-white/65'
                                }`}
                              >
                                ·{' '}
                                {isEn
                                  ? `${item.similarity_percent}% match`
                                  : `Tương đồng ${item.similarity_percent}%`}
                              </span>
                            )}
                          </div>
                          {sharedList && sharedList.length > 0 && (
                            <p
                              className={`text-[11px] truncate mt-0.5 ${
                                isLight ? 'text-stone-500' : 'text-white/65'
                              }`}
                            >
                              {isEn ? 'Shared: ' : 'Cùng có: '}
                              {sharedList.slice(0, 3).join(', ')}
                            </p>
                          )}
                          <p
                            className={`text-xs font-extrabold mt-0.5 ${
                              isLight ? 'text-[#a82e10]' : 'text-[#f5c043]'
                            }`}
                          >
                            {formatPrice(displayPrice)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSwitchProduct(item);
                          }}
                          className={`shrink-0 text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isLight
                              ? 'bg-white border-[#d6c8b2] text-[#235328] hover:bg-[#235328] hover:text-white hover:border-[#235328] group-hover:bg-[#235328] group-hover:text-white group-hover:border-[#235328]'
                              : 'bg-white/10 border-white/20 text-white hover:bg-[#f5c043] hover:text-zinc-950 hover:border-[#f5c043] group-hover:bg-[#f5c043] group-hover:text-zinc-950 group-hover:border-[#f5c043]'
                          }`}
                        >
                          {isEn ? 'View' : 'Xem món'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Ghi chú món ăn */}
            <div>
              <label
                htmlFor="product-modal-note"
                className={`block font-bold text-base mb-2.5 border-b pb-1.5 ${
                  isLight ? 'border-[#e6dccb]' : 'border-white/20'
                }`}
              >
                {isEn ? 'Special Instructions:' : 'Ghi chú món ăn:'}
              </label>
              <input
                id="product-modal-note"
                type="text"
                placeholder={
                  isEn
                    ? 'E.g., less onion, well done, cut into 6 slices...'
                    : 'Ví dụ: ít hành, nướng kỹ, cắt 6 miếng...'
                }
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-sm outline-none border transition-all ${
                  isLight
                    ? 'bg-white border-[#dcd0bc] text-[#1c1208] placeholder:text-stone-400 focus:border-[#a82e10]'
                    : 'bg-white text-zinc-900 border-white/20 placeholder:text-zinc-400 focus:ring-2 focus:ring-[#f5c043]'
                }`}
              />
            </div>

            {/* Nút Gợi ý món ăn phù hợp (đặt ở dưới cùng vùng tùy chọn, mở khảo sát 6 bước) */}
            {!hideSuitableButton && !editCartItem && (
              <button
                type="button"
                onClick={() => setIsSuitableOpen(true)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] group ${
                  isLight
                    ? 'bg-white hover:bg-[#f5efe4] border-[#dfd3bf] text-[#1c1208]'
                    : 'bg-black/25 hover:bg-black/35 border-white/20 text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#007a3f] border border-[#004d27] flex items-center justify-center text-white shrink-0 shadow-xs">
                    <ChefHat size={16} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-[13px] font-extrabold leading-tight truncate">
                      {isEn ? 'Find Suitable Dish' : 'Gợi ý món ăn phù hợp'}
                    </p>
                    <p
                      className={`text-[11px] leading-snug truncate mt-0.5 ${
                        isLight ? 'text-[#6e6254]' : 'text-white/75'
                      }`}
                    >
                      {isEn
                        ? '6-step survey for taste & allergy preferences'
                        : 'Khảo sát 6 bước chọn món hợp khẩu vị'}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  size={16}
                  className={`shrink-0 transition-transform group-hover:translate-x-0.5 ${
                    isLight ? 'text-[#007a3f]' : 'text-[#f5c043]'
                  }`}
                />
              </button>
            )}
          </div>

          {/* 3. Footer cố định ở đáy: Tổng tiền tách riêng rõ ràng, Số lượng + nút Thêm vào giỏ vừa khít */}
          <div
            className={`px-4 sm:px-6 py-3 border-t space-y-2.5 shrink-0 ${
              isLight ? 'border-[#e6dccb]' : 'border-white/20'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isLight ? 'text-[#6e6254]' : 'text-white/75'
                }`}
              >
                {isEn ? 'Total' : 'Tổng cộng'}
              </span>
              <span
                className={`text-lg sm:text-xl font-black tracking-tight whitespace-nowrap ${
                  isLight ? 'text-[#a82e10]' : 'text-[#f5c043]'
                }`}
              >
                {formatPrice(totalPrice)}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Bộ tăng giảm số lượng */}
              <div
                className={`flex items-center justify-between rounded-xl font-bold h-11 px-1 bg-white text-zinc-900 shadow-sm shrink-0 border ${
                  isLight ? 'border-[#e2d7c5]' : 'border-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Giảm số lượng"
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-stone-100 transition-colors cursor-pointer"
                >
                  <Minus size={15} strokeWidth={2.5} />
                </button>
                <span className="w-7 text-center text-base font-extrabold select-none">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="Tăng số lượng"
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-stone-100 transition-colors cursor-pointer"
                >
                  <Plus size={15} strokeWidth={2.5} />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                className="flex-1 min-w-0 h-11 bg-[#f0c14b] hover:bg-[#e2b036] active:scale-[0.99] text-zinc-950 font-extrabold px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-2 text-sm sm:text-[15px] cursor-pointer whitespace-nowrap"
              >
                <ShoppingCart size={17} strokeWidth={2.4} className="shrink-0" />
                <span className="truncate">
                  {editCartItem
                    ? isEn
                      ? 'Update Cart'
                      : 'Cập nhật giỏ'
                    : isEn
                      ? 'Add to Cart'
                      : 'Thêm vào giỏ'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
      </div>

      {isSuitableOpen && (
        <SuitableDishWizardModal
          isOpen={isSuitableOpen}
          onClose={() => setIsSuitableOpen(false)}
          zIndexClass="z-[1250]"
          onSelectDish={(item) => {
            handleSwitchProduct({
              dish_id: item.id,
              dish_name: item.name,
              category: item.category_name,
              ingredient: item.ingredient,
              image: item.image,
              dish_type: item.dish_type,
              price: item.price,
              dish_price_id: item.dish_price_id,
              prices: item.prices,
            });
            setIsSuitableOpen(false);
          }}
        />
      )}
    </>,
    document.body
  );
}
