'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useUI } from '@/components/UIProvider';
import { useOrderStore } from '@/store/orderStore';

interface PromoVoucher {
  code: string;
  title?: string;
  description?: string;
  discount_type?: 'percent' | 'fixed';
  discount_value?: number;
  min_order_value?: number;
  max_discount?: number | null;
}

interface PromoPopupModalProps {
  vouchers?: PromoVoucher[];
  pizzaCategoryId?: number | null;
}

const DAILY_KEY = 'pg_promo_popup_hide_date';
const REAL_PIZZA_PHOTO =
  'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=85&w=1000&auto=format&fit=crop';

// Biến cấp module: tự reset về false mỗi lần refresh trang (F5),
// giữ true trong quá trình điều hướng SPA để không lặp lại khi đổi danh mục.
let hasShownInCurrentPageLoad = false;

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function PromoPopupModal({
  vouchers = [],
  pizzaCategoryId = null,
}: PromoPopupModalProps) {
  const { theme, lang } = useUI();
  const updateFormData = useOrderStore((s) => s.updateFormData);
  const router = useRouter();
  const isLight = theme === 'light';
  const isEn = lang === 'en';

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [dontShowToday, setDontShowToday] = useState(false);
  const [copied, setCopied] = useState(false);

  const featuredVoucher = useMemo<PromoVoucher>(() => {
    const welcome = vouchers.find((v) => v.code?.toUpperCase() === 'WELCOME20');
    if (welcome) return welcome;
    if (vouchers.length > 0) return vouchers[0];
    return {
      code: 'WELCOME20',
      title: 'Giảm 20% đơn hàng',
      description: 'Giảm 20% tối đa 50.000đ cho đơn từ 150.000đ',
      discount_type: 'percent',
      discount_value: 20,
      min_order_value: 150000,
      max_discount: 50000,
    };
  }, [vouchers]);

  const headlineText = useMemo(() => {
    if (featuredVoucher.discount_type === 'percent' && featuredVoucher.discount_value) {
      return isEn
        ? `${featuredVoucher.discount_value}% off your order today`
        : `Giảm ${featuredVoucher.discount_value}% đơn hàng hôm nay`;
    }
    if (featuredVoucher.discount_value && featuredVoucher.discount_value >= 1000) {
      const formatted = featuredVoucher.discount_value.toLocaleString('vi-VN');
      return isEn
        ? `Save ${formatted}đ on your order`
        : `Giảm ngay ${formatted}đ cho đơn hàng`;
    }
    return isEn ? 'Special offer from Pizza Genie' : 'Ưu đãi dành cho đơn hàng hôm nay';
  }, [featuredVoucher, isEn]);

  useEffect(() => {
    setMounted(true);
    try {
      const hiddenDate = localStorage.getItem(DAILY_KEY);
      if (hiddenDate === getTodayKey()) return;
    } catch {
      // ignore storage restrictions
    }

    if (hasShownInCurrentPageLoad) return;

    const timer = setTimeout(() => {
      hasShownInCurrentPageLoad = true;
      setIsOpen(true);
    }, 350);

    return () => clearTimeout(timer);
  }, []);

  const handleClose = () => {
    setIsOpen(false);
    try {
      if (dontShowToday) {
        localStorage.setItem(DAILY_KEY, getTodayKey());
      }
    } catch {
      // ignore storage restrictions
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(featuredVoucher.code);
    } catch {
      // ignore clipboard errors
    }
    updateFormData({ voucher_code: featuredVoucher.code });
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleOrderNow = () => {
    updateFormData({ voucher_code: featuredVoucher.code });
    handleClose();
    if (pizzaCategoryId) {
      router.push(`/?category=${pizzaCategoryId}`);
    } else {
      const container = document.getElementById('main-scroll-container');
      if (container) {
        container.scrollTo({ top: 420, behavior: 'smooth' });
      }
    }
  };

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      data-modal-portal="true"
      onClick={handleClose}
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] animate-fadeIn"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Pizza Genie Promotion' : 'Ưu đãi Pizza Genie'}
        onClick={(e) => e.stopPropagation()}
        className={`relative flex w-full max-w-[720px] max-h-[90vh] flex-col md:flex-row overflow-hidden rounded-xl border shadow-2xl ${
          isLight
            ? 'bg-[#fcfbf8] border-stone-200 text-stone-900'
            : 'bg-[#171412] border-stone-800 text-stone-100'
        }`}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={handleClose}
          aria-label={isEn ? 'Close' : 'Đóng'}
          className={`absolute right-3.5 top-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-lg leading-none transition-colors ${
            isLight
              ? 'bg-white/90 md:bg-transparent text-stone-500 hover:bg-stone-100 hover:text-stone-900'
              : 'bg-black/60 md:bg-transparent text-stone-400 hover:bg-white/10 hover:text-white'
          }`}
        >
          &times;
        </button>

        {/* Left: Clean Real Pizza Photograph (Zero overlays) */}
        <div className="relative h-52 sm:h-60 md:h-auto md:w-[46%] shrink-0 overflow-hidden bg-stone-900">
          <img
            src={REAL_PIZZA_PHOTO}
            alt="Pizza Genie"
            className="h-full w-full object-cover object-center"
          />
        </div>

        {/* Right: Clean Editorial Typography */}
        <div className="flex flex-1 flex-col justify-between overflow-y-auto p-6 sm:p-8">
          <div>
            <p
              className={`text-[11px] font-semibold uppercase tracking-[0.22em] ${
                isLight ? 'text-stone-500' : 'text-stone-400'
              }`}
            >
              Pizza Genie
            </p>

            <h2
              className={`mt-2.5 text-2xl sm:text-[26px] font-bold leading-snug tracking-tight ${
                isLight ? 'text-stone-900' : 'text-stone-50'
              }`}
            >
              {headlineText}
            </h2>

            <div className="mt-3.5 h-[2px] w-10 bg-[#b91c1c]" />

            <p
              className={`mt-4 text-sm leading-relaxed ${
                isLight ? 'text-stone-600' : 'text-stone-300'
              }`}
            >
              {isEn
                ? `Apply code ${featuredVoucher.code} at checkout. Free delivery within 4km and fresh oven-baked pizzas made to order.`
                : `${featuredVoucher.description || `Nhập mã ${featuredVoucher.code} khi thanh toán`}. Miễn phí giao hàng trong bán kính 4km.`}
            </p>

            {/* Minimalist Promo Code Row */}
            <div
              className={`mt-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
                isLight
                  ? 'border-stone-200 bg-stone-50'
                  : 'border-stone-800 bg-white/[0.03]'
              }`}
            >
              <div className="min-w-0">
                <span
                  className={`block text-[11px] font-medium ${
                    isLight ? 'text-stone-500' : 'text-stone-400'
                  }`}
                >
                  {isEn ? 'Promo code' : 'Mã ưu đãi'}
                </span>
                <span
                  className={`mt-0.5 block truncate font-mono text-base font-bold tracking-[0.14em] ${
                    isLight ? 'text-stone-900' : 'text-stone-100'
                  }`}
                >
                  {featuredVoucher.code}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className={`shrink-0 cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  copied
                    ? isLight
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-emerald-500 bg-emerald-600 text-white'
                    : isLight
                      ? 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
                      : 'border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800'
                }`}
              >
                {copied ? (isEn ? 'Copied' : 'Đã sao chép') : isEn ? 'Copy' : 'Sao chép'}
              </button>
            </div>
          </div>

          {/* Primary Action & Quiet Footer */}
          <div className="mt-6 space-y-3.5">
            <button
              type="button"
              onClick={handleOrderNow}
              className="w-full cursor-pointer rounded-lg bg-[#b91c1c] px-5 py-3 text-sm font-semibold tracking-wide text-white transition-colors hover:bg-[#991b1b] active:scale-[0.99]"
            >
              {isEn ? 'Order now' : 'Đặt món ngay'}
            </button>

            <div className="flex items-center justify-between gap-3 text-xs">
              <label
                className={`flex cursor-pointer items-center gap-2 select-none ${
                  isLight ? 'text-stone-500 hover:text-stone-700' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <input
                  type="checkbox"
                  checked={dontShowToday}
                  onChange={(e) => setDontShowToday(e.target.checked)}
                  className="h-3.5 w-3.5 cursor-pointer accent-[#b91c1c]"
                />
                <span>{isEn ? "Don't show again today" : 'Không hiện lại hôm nay'}</span>
              </label>

              <button
                type="button"
                onClick={handleClose}
                className={`cursor-pointer font-medium transition-colors ${
                  isLight ? 'text-stone-500 hover:text-stone-900' : 'text-stone-400 hover:text-stone-100'
                }`}
              >
                {isEn ? 'Close' : 'Đóng'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
