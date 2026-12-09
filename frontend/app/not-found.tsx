import Link from 'next/link';
import { Home, UtensilsCrossed } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf6f0] dark:bg-[#120e0c] px-4 py-12">
      <div className="max-w-md w-full rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1b1613] p-8 text-center shadow-xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 dark:bg-[#f5c043]/15 text-amber-600 dark:text-[#f5c043]">
          <UtensilsCrossed size={28} />
        </div>
        <p className="text-xs font-black uppercase tracking-widest text-[#ee2828]">Lỗi 404</p>
        <h1 className="mt-1 text-2xl font-black uppercase tracking-wide text-zinc-900 dark:text-white">
          Không tìm thấy trang
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Đường dẫn bạn đang tìm không tồn tại hoặc đã được thay đổi. Hãy quay về thực đơn Pizza Genie để chọn món ngon nhé!
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-[#f5c043] hover:bg-[#e5b030] text-zinc-950 px-6 py-3 text-sm font-black uppercase tracking-wide shadow transition-colors"
        >
          <Home size={16} />
          Xem thực đơn
        </Link>
      </div>
    </div>
  );
}
