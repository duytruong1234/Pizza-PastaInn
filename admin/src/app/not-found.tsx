import Link from "next/link";

export default function AdminNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-2 px-4 py-12 dark:bg-[#020d1a]">
      <div className="w-full max-w-md rounded-2xl border border-stroke bg-white p-8 text-center shadow-lg dark:border-dark-3 dark:bg-gray-dark">
        <p className="text-xs font-bold uppercase tracking-widest text-primary">404</p>
        <h1 className="mt-1 text-2xl font-bold text-dark dark:text-white">
          Không tìm thấy trang quản trị
        </h1>
        <p className="mt-2 text-sm text-dark-5 dark:text-dark-6">
          Đường dẫn không tồn tại hoặc đã bị thay đổi.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-opacity-90"
        >
          Quay về Dashboard
        </Link>
      </div>
    </div>
  );
}
