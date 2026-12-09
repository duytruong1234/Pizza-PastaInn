'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Frontend runtime error:', error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf6f0] dark:bg-[#120e0c] px-4 py-12">
      <div className="max-w-md w-full rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1b1613] p-8 text-center shadow-xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 dark:bg-red-500/15 text-[#ee2828]">
          <AlertTriangle size={28} />
        </div>
        <h1 className="text-xl font-black uppercase tracking-wide text-zinc-900 dark:text-white">
          Đã xảy ra sự cố tạm thời
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Trang web gặp lỗi ngoài ý muốn. Bạn vui lòng thử tải lại hoặc quay về trang thực đơn chính.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#ee2828] hover:bg-[#d61f1f] text-white px-5 py-2.5 text-sm font-bold transition-colors cursor-pointer"
          >
            <RotateCcw size={16} />
            Thử lại
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-white/5 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-800 dark:text-zinc-100 px-5 py-2.5 text-sm font-bold transition-colors"
          >
            <Home size={16} />
            Về trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
