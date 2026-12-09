'use client';

import React from 'react';
import Link from 'next/link';
import { Pizza, RotateCcw } from 'lucide-react';
import { useUI } from '@/components/UIProvider';

export function SearchResultsBanner({ query, count }: { query: string; count: number }) {
  const { theme, lang } = useUI();
  const isLight = theme === 'light';
  const isEn = lang === 'en';

  return (
    <div className="mb-6 text-center">
      <div
        className={`inline-flex items-center gap-2 backdrop-blur-sm px-6 py-3 rounded-full border transition-colors ${
          isLight
            ? 'bg-white/90 text-zinc-900 border-stone-300 shadow-sm'
            : 'bg-white/10 text-white border-white/20'
        }`}
      >
        <span className="text-sm">
          {isEn ? 'Search results for:' : 'Kết quả tìm kiếm cho:'} <strong>&ldquo;{query}&rdquo;</strong>
        </span>
        <span className={`text-xs ${isLight ? 'text-zinc-600' : 'text-gray-300'}`}>
          ({count} {isEn ? 'results' : 'kết quả'})
        </span>
      </div>
    </div>
  );
}

export function EmptyState() {
  const { theme, lang } = useUI();
  const isLight = theme === 'light';
  const isEn = lang === 'en';

  return (
    <div className="py-12 px-4">
      <div
        className={`flex flex-col items-center justify-center py-14 px-6 sm:px-10 text-center max-w-lg mx-auto rounded-3xl border backdrop-blur-md transition-colors ${
          isLight
            ? 'bg-white/94 border-[#e2d6c3] shadow-[0_12px_32px_rgba(28,18,8,0.08)]'
            : 'bg-[#161311]/88 border-white/10 shadow-xl'
        }`}
      >
        <Pizza className={`w-16 h-16 mx-auto mb-4 ${isLight ? 'text-[#9f280a]/85' : 'text-white/60'}`} />
        <h3 className={`text-xl font-bold mb-2 ${isLight ? 'text-[#1c1208]' : 'text-white'}`}>
          {isEn ? 'No matching dishes found' : 'Chưa tìm thấy món phù hợp'}
        </h3>
        <p className={`text-sm mb-5 font-medium ${isLight ? 'text-[#4a3e30]' : 'text-gray-400'}`}>
          {isEn
            ? 'Try searching with a different keyword or return to explore the full menu.'
            : 'Bạn thử tìm bằng từ khóa khác hoặc quay lại khám phá toàn bộ thực đơn nhé.'}
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ee2828] hover:bg-[#d41f1f] text-white text-xs sm:text-sm font-extrabold shadow-md transition-all active:scale-95 cursor-pointer"
        >
          <RotateCcw size={15} />
          <span>{isEn ? 'Back to Full Menu' : 'Xem toàn bộ thực đơn'}</span>
        </Link>
      </div>
    </div>
  );
}
