"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin runtime error:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-2 px-4 py-12 dark:bg-[#020d1a]">
      <div className="w-full max-w-md rounded-2xl border border-stroke bg-white p-8 text-center shadow-lg dark:border-dark-3 dark:bg-gray-dark">
        <h1 className="text-xl font-bold text-dark dark:text-white">
          Đã xảy ra lỗi trong trang quản trị
        </h1>
        <p className="mt-2 text-sm text-dark-5 dark:text-dark-6">
          Vui lòng thử tải lại trang hoặc quay về bảng điều khiển chính.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="cursor-pointer rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-opacity-90"
          >
            Thử lại
          </button>
          <Link
            href="/"
            className="rounded-lg border border-stroke px-5 py-2.5 text-sm font-semibold text-dark hover:bg-gray-1 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
          >
            Về Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
