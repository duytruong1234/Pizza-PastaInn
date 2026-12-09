"use client";

import { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { api, getApiErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui-elements/button";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Switch } from "@/components/FormElements/switch";
import InputGroup from "@/components/FormElements/InputGroup";

interface VoucherItem {
  voucher_id: number;
  code: string;
  title: string;
  description: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_value: number;
  max_discount: number | null;
  start_date: string;
  end_date: string;
  usage_limit: number;
  used_count: number;
  is_active: boolean;
}

const EMPTY_VOUCHER_FORM = {
  code: "",
  title: "",
  description: "",
  discount_type: "percent" as "percent" | "fixed",
  discount_value: 20,
  min_order_value: 150000,
  max_discount: 50000 as number | null,
  start_date: dayjs().format("YYYY-MM-DD"),
  end_date: dayjs().add(1, "year").format("YYYY-MM-DD"),
  usage_limit: 500,
  is_active: true,
};

function formatCurrency(val: number | null | undefined) {
  return `${Number(val || 0).toLocaleString("vi-VN")} đ`;
}

export default function VouchersAdminPage() {
  // ── Vouchers State ──────────────────────────────────────────────────────────
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [vouchersLoading, setVouchersLoading] = useState(true);
  const [voucherSearch, setVoucherSearch] = useState("");
  const [voucherStatusFilter, setVoucherStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [voucherTypeFilter, setVoucherTypeFilter] = useState<"all" | "percent" | "fixed">("all");
  const [voucherPage, setVoucherPage] = useState(1);
  const [voucherPerPage, setVoucherPerPage] = useState(10);

  // Add / Edit / Delete Voucher Modals
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<VoucherItem | null>(null);
  const [voucherForm, setVoucherForm] = useState(EMPTY_VOUCHER_FORM);
  const [voucherErrors, setVoucherErrors] = useState<Record<string, string>>({});
  const [voucherSaving, setVoucherSaving] = useState(false);
  const [deletingVoucher, setDeletingVoucher] = useState<VoucherItem | null>(null);

  // ── Data Fetching ───────────────────────────────────────────────────────────
  const fetchVouchers = async () => {
    setVouchersLoading(true);
    try {
      const res = await api.get("/api/vouchers/admin");
      setVouchers(res.data?.data || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không thể tải danh sách mã giảm giá"));
    } finally {
      setVouchersLoading(false);
    }
  };

  useEffect(() => {
    fetchVouchers();
  }, []);

  // ── Vouchers Computed & Handlers ────────────────────────────────────────────
  const isVoucherExpired = (v: VoucherItem) => {
    if (!v.end_date) return false;
    const end = new Date(`${v.end_date}T23:59:59`);
    return !isNaN(end.getTime()) && end < new Date();
  };

  const isVoucherExhausted = (v: VoucherItem) => {
    return v.usage_limit > 0 && v.used_count >= v.usage_limit;
  };

  const voucherStats = useMemo(() => {
    const total = vouchers.length;
    const active = vouchers.filter((v) => v.is_active && !isVoucherExpired(v) && !isVoucherExhausted(v)).length;
    const totalUsed = vouchers.reduce((sum, v) => sum + (v.used_count || 0), 0);
    const inactiveOrExpired = total - active;
    return { total, active, totalUsed, inactiveOrExpired };
  }, [vouchers]);

  const filteredVouchers = useMemo(() => {
    return vouchers.filter((v) => {
      if (voucherSearch.trim()) {
        const q = voucherSearch.toLowerCase();
        const match =
          v.code.toLowerCase().includes(q) ||
          v.title.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (voucherTypeFilter !== "all" && v.discount_type !== voucherTypeFilter) {
        return false;
      }
      const effectivelyActive = v.is_active && !isVoucherExpired(v) && !isVoucherExhausted(v);
      if (voucherStatusFilter === "active" && !effectivelyActive) return false;
      if (voucherStatusFilter === "inactive" && effectivelyActive) return false;
      return true;
    });
  }, [vouchers, voucherSearch, voucherTypeFilter, voucherStatusFilter]);

  const voucherTotalPages = Math.max(1, Math.ceil(filteredVouchers.length / voucherPerPage));
  const paginatedVouchers = filteredVouchers.slice(
    (voucherPage - 1) * voucherPerPage,
    voucherPage * voucherPerPage
  );

  const openCreateVoucher = () => {
    setEditingVoucher(null);
    setVoucherForm(EMPTY_VOUCHER_FORM);
    setVoucherErrors({});
    setShowVoucherModal(true);
  };

  const openEditVoucher = (v: VoucherItem) => {
    setEditingVoucher(v);
    setVoucherForm({
      code: v.code,
      title: v.title,
      description: v.description,
      discount_type: v.discount_type,
      discount_value: v.discount_value,
      min_order_value: v.min_order_value,
      max_discount: v.max_discount,
      start_date: v.start_date,
      end_date: v.end_date,
      usage_limit: v.usage_limit,
      is_active: v.is_active,
    });
    setVoucherErrors({});
    setShowVoucherModal(true);
  };

  const handleSaveVoucher = async () => {
    const errors: Record<string, string> = {};
    const cleanCode = voucherForm.code.trim().toUpperCase();
    if (!cleanCode) errors.code = "Vui lòng nhập mã giảm giá (VD: WELCOME20)";
    if (!voucherForm.title.trim()) errors.title = "Vui lòng nhập tiêu đề ưu đãi";
    if (!voucherForm.discount_value || voucherForm.discount_value <= 0) {
      errors.discount_value = "Giá trị giảm phải lớn hơn 0";
    }
    if (voucherForm.discount_type === "percent" && voucherForm.discount_value > 100) {
      errors.discount_value = "Phần trăm giảm không được vượt quá 100%";
    }
    if (voucherForm.min_order_value < 0) {
      errors.min_order_value = "Đơn tối thiểu không hợp lệ";
    }
    if (!voucherForm.start_date || !voucherForm.end_date) {
      errors.end_date = "Vui lòng chọn ngày bắt đầu và kết thúc";
    } else if (voucherForm.end_date < voucherForm.start_date) {
      errors.end_date = "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu";
    }

    setVoucherErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setVoucherSaving(true);
    try {
      const payload = {
        ...voucherForm,
        code: cleanCode,
        title: voucherForm.title.trim(),
        description: voucherForm.description.trim(),
        max_discount:
          voucherForm.discount_type === "percent"
            ? voucherForm.max_discount && voucherForm.max_discount > 0
              ? Number(voucherForm.max_discount)
              : null
            : Number(voucherForm.discount_value),
      };

      if (editingVoucher) {
        await api.put(`/api/vouchers/admin/${editingVoucher.voucher_id}`, payload);
        toast.success(`Đã cập nhật mã giảm giá ${cleanCode}`);
      } else {
        await api.post("/api/vouchers/admin", payload);
        toast.success(`Đã tạo mã giảm giá ${cleanCode}`);
      }
      setShowVoucherModal(false);
      fetchVouchers();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Lỗi lưu mã giảm giá"));
    } finally {
      setVoucherSaving(false);
    }
  };

  const handleToggleVoucherActive = async (v: VoucherItem, nextActive: boolean) => {
    try {
      await api.put(`/api/vouchers/admin/${v.voucher_id}`, { is_active: nextActive });
      setVouchers((prev) =>
        prev.map((item) => (item.voucher_id === v.voucher_id ? { ...item, is_active: nextActive } : item))
      );
      toast.success(
        nextActive ? `Đã kích hoạt mã ${v.code}` : `Đã tạm ngưng mã ${v.code}`
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không thể cập nhật trạng thái mã"));
    }
  };

  const handleDeleteVoucher = async () => {
    if (!deletingVoucher) return;
    try {
      await api.delete(`/api/vouchers/admin/${deletingVoucher.voucher_id}`);
      toast.success(`Đã xóa mã giảm giá ${deletingVoucher.code}`);
      setDeletingVoucher(null);
      fetchVouchers();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không thể xóa mã giảm giá"));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-dark dark:text-white">
            QUẢN LÝ MÃ GIẢM GIÁ (VOUCHER)
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Đồng bộ trực tiếp với mục &ldquo;Kho mã giảm giá&rdquo; tại trang tài khoản và trang thanh toán của khách hàng
          </p>
        </div>
      </div>

      {/* =====================================================================
          QUẢN LÝ MÃ GIẢM GIÁ (VOUCHERS)
         ===================================================================== */}
      <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Tổng mã ưu đãi</p>
              <p className="mt-2 text-2xl font-black text-dark dark:text-white">{voucherStats.total} mã</p>
              <p className="mt-1 text-xs text-gray-400">Hiển thị trong kho voucher hệ thống</p>
            </div>

            <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Đang hoạt động</p>
              <p className="mt-2 text-2xl font-black text-emerald-600">{voucherStats.active} mã</p>
              <p className="mt-1 text-xs text-gray-400">Khách hàng có thể sao chép &amp; áp dụng ngay</p>
            </div>

            <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
              <p className="text-xs font-bold uppercase tracking-wider text-primary">Tổng lượt đã dùng</p>
              <p className="mt-2 text-2xl font-black text-primary">{voucherStats.totalUsed} lượt</p>
              <p className="mt-1 text-xs text-gray-400">Tính trên các đơn hàng áp mã thành công</p>
            </div>

            <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Tạm ngưng / Hết hạn</p>
              <p className="mt-2 text-2xl font-black text-amber-600">{voucherStats.inactiveOrExpired} mã</p>
              <p className="mt-1 text-xs text-gray-400">Đã tắt hoặc hết lượt / quá ngày kết thúc</p>
            </div>
          </div>

          {/* Main Voucher Card */}
          <div className="rounded-2xl border border-stroke bg-white px-5 pb-6 pt-6 shadow-sm sm:px-7.5 dark:border-dark-3 dark:bg-gray-dark">
            {/* Toolbar */}
            <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <div className="flex w-full max-w-xs items-center">
                  <input
                    type="text"
                    placeholder="Tìm mã code, tiêu đề, mô tả..."
                    value={voucherSearch}
                    onChange={(e) => {
                      setVoucherSearch(e.target.value);
                      setVoucherPage(1);
                    }}
                    className="w-full rounded-l-lg border border-r-0 border-stroke bg-transparent py-2.5 pl-4 pr-3 text-sm outline-none focus:border-primary dark:border-dark-3"
                  />
                  <button
                    type="button"
                    className="flex items-center justify-center rounded-r-lg bg-primary px-4 py-2.5 text-white"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-5">
                      <path
                        fillRule="evenodd"
                        d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>
                </div>

                <select
                  value={voucherStatusFilter}
                  onChange={(e) => {
                    setVoucherStatusFilter(e.target.value as any);
                    setVoucherPage(1);
                  }}
                  className="rounded-lg border border-stroke bg-transparent px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-dark-3 dark:bg-gray-dark"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="inactive">Tạm ngưng / Hết hạn</option>
                </select>

                <select
                  value={voucherTypeFilter}
                  onChange={(e) => {
                    setVoucherTypeFilter(e.target.value as any);
                    setVoucherPage(1);
                  }}
                  className="rounded-lg border border-stroke bg-transparent px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-dark-3 dark:bg-gray-dark"
                >
                  <option value="all">Tất cả loại giảm</option>
                  <option value="percent">Giảm theo phần trăm (%)</option>
                  <option value="fixed">Giảm số tiền cố định (đ)</option>
                </select>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  onClick={openCreateVoucher}
                  variant="primary"
                  size="small"
                  shape="rounded"
                  label="Thêm mã giảm giá"
                  icon={
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-5">
                      <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
                    </svg>
                  }
                />
              </div>
            </div>

            {/* Table */}
            <div className="overflow-hidden rounded-xl border border-stroke dark:border-dark-3">
              <div className="max-w-full overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-primary text-white">
                    <tr>
                      <th className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wide">Mã Code</th>
                      <th className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wide">Chương trình ưu đãi</th>
                      <th className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wide">Mức giảm</th>
                      <th className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wide">Đơn tối thiểu</th>
                      <th className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wide">Thời hạn</th>
                      <th className="px-4 py-3.5 text-center text-xs font-semibold uppercase tracking-wide">Lượt dùng</th>
                      <th className="px-4 py-3.5 text-center text-xs font-semibold uppercase tracking-wide">Kích hoạt</th>
                      <th className="px-4 py-3.5 text-center text-xs font-semibold uppercase tracking-wide">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vouchersLoading ? (
                      <tr>
                        <td colSpan={8} className="px-6 py-12 text-center">
                          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
                        </td>
                      </tr>
                    ) : paginatedVouchers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-6 py-12 text-center text-gray-400">
                          Không tìm thấy mã giảm giá nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      paginatedVouchers.map((v, idx) => {
                        const expired = isVoucherExpired(v);
                        const exhausted = isVoucherExhausted(v);
                        const usagePercent =
                          v.usage_limit > 0
                            ? Math.min(100, Math.round(((v.used_count || 0) / v.usage_limit) * 100))
                            : 0;
                        return (
                          <tr
                            key={v.voucher_id}
                            className="border-b border-stroke last:border-0 hover:bg-gray-50/60 dark:border-dark-3 dark:hover:bg-dark-2/40"
                          >
                            <td className="whitespace-nowrap px-4 py-4">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-mono text-xs font-extrabold tracking-wider text-white shadow-xs ${
                                  idx % 2 === 0 ? "bg-[#ee2828]" : "bg-[#007a3f]"
                                }`}
                              >
                                {v.code}
                              </span>
                            </td>

                            <td className="px-4 py-4">
                              <div className="font-bold text-dark dark:text-white">{v.title}</div>
                              <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 line-clamp-1">
                                {v.description}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-4">
                              {v.discount_type === "percent" ? (
                                <div>
                                  <span className="font-bold text-primary">Giảm {v.discount_value}%</span>
                                  {v.max_discount ? (
                                    <span className="block text-xs text-gray-500">
                                      Tối đa {formatCurrency(v.max_discount)}
                                    </span>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                  -{formatCurrency(v.discount_value)}
                                </span>
                              )}
                            </td>

                            <td className="whitespace-nowrap px-4 py-4 font-medium text-dark dark:text-white">
                              {formatCurrency(v.min_order_value)}
                            </td>

                            <td className="whitespace-nowrap px-4 py-4 text-xs">
                              <div className="text-dark dark:text-white">
                                {dayjs(v.start_date).format("DD/MM/YYYY")} &rarr;{" "}
                                {dayjs(v.end_date).format("DD/MM/YYYY")}
                              </div>
                              {expired ? (
                                <span className="mt-0.5 inline-block font-semibold text-red-500">
                                  Đã hết hạn
                                </span>
                              ) : exhausted ? (
                                <span className="mt-0.5 inline-block font-semibold text-amber-500">
                                  Hết lượt dùng
                                </span>
                              ) : (
                                <span className="mt-0.5 inline-block text-emerald-600 dark:text-emerald-400">
                                  Còn hiệu lực
                                </span>
                              )}
                            </td>

                            <td className="whitespace-nowrap px-4 py-4 text-center">
                              <div className="mx-auto w-28">
                                <div className="flex justify-between text-xs font-semibold text-dark dark:text-white">
                                  <span>{v.used_count}</span>
                                  <span className="text-gray-400">/ {v.usage_limit}</span>
                                </div>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-3">
                                  <div
                                    className="h-full rounded-full bg-primary transition-all"
                                    style={{ width: `${usagePercent}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-4 text-center">
                              <div className="inline-flex justify-center">
                                <Switch
                                  checked={v.is_active}
                                  onChange={(checked) => handleToggleVoucherActive(v, checked)}
                                />
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-4 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditVoucher(v)}
                                  title="Chỉnh sửa mã giảm giá"
                                  className="rounded p-1.5 text-amber-600 transition hover:bg-amber-50 dark:hover:bg-amber-900/20 cursor-pointer"
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-4.5">
                                    <path d="M5.433 13.917l1.262-3.155A4 4 0 0 1 7.58 9.42l6.92-6.918a2.121 2.121 0 0 1 3 3l-6.92 6.918c-.383.383-.84.685-1.343.886l-3.154 1.262a.5.5 0 0 1-.65-.65Z" />
                                    <path d="M3.5 5.75c0-.69.56-1.25 1.25-1.25H10A.75.75 0 0 0 10 3H4.75A2.75 2.75 0 0 0 2 5.75v9.5A2.75 2.75 0 0 0 4.75 18h9.5A2.75 2.75 0 0 0 17 15.25V10a.75.75 0 0 0-1.5 0v5.25c0 .69-.56 1.25-1.25 1.25h-9.5c-.69 0-1.25-.56-1.25-1.25v-9.5Z" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingVoucher(v)}
                                  title="Xóa mã giảm giá"
                                  className="rounded p-1.5 text-red-600 transition hover:bg-red-50 dark:hover:bg-red-900/20 cursor-pointer"
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-4.5">
                                    <path
                                      fillRule="evenodd"
                                      d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482A41.03 41.03 0 0 0 14 4.193V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4Z"
                                      clipRule="evenodd"
                                    />
                                  </svg>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {!vouchersLoading && (
              <div className="mt-6 flex flex-col items-center justify-between gap-4 sm:flex-row">
                <Pagination
                  currentPage={voucherPage}
                  totalPages={voucherTotalPages}
                  onPageChange={setVoucherPage}
                />
                <div className="flex items-center gap-3 text-sm text-gray-500">
                  <span>Hiển thị:</span>
                  <select
                    value={voucherPerPage}
                    onChange={(e) => {
                      setVoucherPerPage(Number(e.target.value));
                      setVoucherPage(1);
                    }}
                    className="rounded-lg border border-stroke bg-transparent px-2.5 py-1.5 text-sm outline-none dark:border-dark-3"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                  </select>
                  <span>
                    Trang {voucherPage} / {voucherTotalPages}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

      {/* =====================================================================
          MODAL THÊM / SỬA MÃ GIẢM GIÁ + XEM TRƯỚC THẺ VOUCHER
         ===================================================================== */}
      <Modal
        isOpen={showVoucherModal}
        setIsOpen={setShowVoucherModal}
        title={editingVoucher ? `CẬP NHẬT MÃ GIẢM GIÁ: ${editingVoucher.code}` : "THÊM MÃ GIẢM GIÁ MỚI"}
        className="max-w-2xl"
      >
        <div className="space-y-5 p-2 max-h-[80vh] overflow-y-auto">
          {/* Live Preview giống hệt giao diện Kho ưu đãi của khách hàng */}
          <div className="rounded-2xl border border-dashed border-stroke bg-gray-50 p-4 dark:border-dark-3 dark:bg-dark-2">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Xem trước hiển thị tại trang khách hàng:
            </span>
            <div className="flex overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-[#151210]">
              <div className="relative flex w-1/3 flex-col items-center justify-center border-r-2 border-dashed border-white/20 bg-[#ee2828] p-4 text-center text-white">
                <span className="text-sm font-extrabold leading-tight">
                  {voucherForm.discount_type === "percent"
                    ? `GIẢM ${voucherForm.discount_value || 0}%`
                    : `GIẢM ${Math.round((Number(voucherForm.discount_value) || 0) / 1000)}K`}
                </span>
                <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-white/85">
                  ĐƠN TỪ {Math.round((Number(voucherForm.min_order_value) || 0) / 1000)}K
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h4 className="text-sm font-extrabold uppercase text-zinc-900 dark:text-white">
                    {voucherForm.title || "TIÊU ĐỀ MÃ GIẢM GIÁ"}
                  </h4>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {voucherForm.description || "Mô tả điều kiện áp dụng mã ưu đãi..."}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-2.5 text-xs dark:border-white/10">
                  <span className="font-mono font-extrabold text-[#ee2828]">
                    {(voucherForm.code || "MAUUDAI").toUpperCase()}
                  </span>
                  <span className="rounded-lg bg-[#007a3f]/10 px-2.5 py-1 text-[11px] font-extrabold text-[#007a3f] dark:bg-[#f5c043]/15 dark:text-[#f5c043]">
                    Sao chép mã
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputGroup
              label="MÃ CODE (*)"
              type="text"
              placeholder="VD: WELCOME20, PIZZA50K..."
              value={voucherForm.code}
              handleChange={(e) => {
                setVoucherForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }));
                setVoucherErrors((prev) => ({ ...prev, code: "" }));
              }}
              error={voucherErrors.code}
            />

            <div>
              <label className="mb-2.5 block text-sm font-medium text-dark dark:text-white">
                LOẠI GIẢM GIÁ (*)
              </label>
              <select
                value={voucherForm.discount_type}
                onChange={(e) =>
                  setVoucherForm((prev) => ({
                    ...prev,
                    discount_type: e.target.value as "percent" | "fixed",
                  }))
                }
                className="w-full rounded-lg border border-stroke bg-transparent px-4 py-3 text-sm outline-none focus:border-primary dark:border-dark-3 dark:bg-gray-dark"
              >
                <option value="percent">Giảm theo phần trăm (%)</option>
                <option value="fixed">Giảm số tiền cố định (VNĐ)</option>
              </select>
            </div>
          </div>

          <InputGroup
            label="TIÊU ĐỀ CHƯƠNG TRÌNH (*)"
            type="text"
            placeholder="VD: Giảm 20% đơn hàng"
            value={voucherForm.title}
            handleChange={(e) => {
              setVoucherForm((prev) => ({ ...prev, title: e.target.value }));
              setVoucherErrors((prev) => ({ ...prev, title: "" }));
            }}
            error={voucherErrors.title}
          />

          <div>
            <label className="mb-2 block text-sm font-medium text-dark dark:text-white">
              MÔ TẢ CHI TIẾT
            </label>
            <textarea
              rows={2}
              placeholder="VD: Giảm 20% tối đa 50.000đ cho đơn từ 150.000đ"
              value={voucherForm.description}
              onChange={(e) => setVoucherForm((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full rounded-lg border border-stroke bg-transparent px-4 py-2.5 text-sm outline-none focus:border-primary dark:border-dark-3"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <InputGroup
              label={voucherForm.discount_type === "percent" ? "MỨC GIẢM (%) (*)" : "SỐ TIỀN GIẢM (đ) (*)"}
              type="number"
              placeholder="20"
              value={voucherForm.discount_value || ""}
              handleChange={(e) => {
                setVoucherForm((prev) => ({ ...prev, discount_value: Number(e.target.value) }));
                setVoucherErrors((prev) => ({ ...prev, discount_value: "" }));
              }}
              error={voucherErrors.discount_value}
            />

            <InputGroup
              label="ĐƠN TỐI THIỂU (đ) (*)"
              type="number"
              placeholder="150000"
              value={voucherForm.min_order_value}
              handleChange={(e) =>
                setVoucherForm((prev) => ({ ...prev, min_order_value: Number(e.target.value) }))
              }
              error={voucherErrors.min_order_value}
            />

            {voucherForm.discount_type === "percent" ? (
              <InputGroup
                label="GIẢM TỐI ĐA (đ)"
                type="number"
                placeholder="50000"
                value={voucherForm.max_discount ?? ""}
                handleChange={(e) =>
                  setVoucherForm((prev) => ({
                    ...prev,
                    max_discount: e.target.value ? Number(e.target.value) : null,
                  }))
                }
              />
            ) : (
              <InputGroup
                label="GIỚI HẠN LƯỢT DÙNG (*)"
                type="number"
                placeholder="500"
                value={voucherForm.usage_limit}
                handleChange={(e) =>
                  setVoucherForm((prev) => ({ ...prev, usage_limit: Number(e.target.value) }))
                }
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <InputGroup
              label="NGÀY BẮT ĐẦU (*)"
              type="date"
              value={voucherForm.start_date}
              handleChange={(e) =>
                setVoucherForm((prev) => ({ ...prev, start_date: e.target.value }))
              }
            />

            <InputGroup
              label="NGÀY KẾT THÚC (*)"
              type="date"
              value={voucherForm.end_date}
              handleChange={(e) => {
                setVoucherForm((prev) => ({ ...prev, end_date: e.target.value }));
                setVoucherErrors((prev) => ({ ...prev, end_date: "" }));
              }}
              error={voucherErrors.end_date}
            />

            {voucherForm.discount_type === "percent" && (
              <InputGroup
                label="GIỚI HẠN LƯỢT DÙNG (*)"
                type="number"
                placeholder="500"
                value={voucherForm.usage_limit}
                handleChange={(e) =>
                  setVoucherForm((prev) => ({ ...prev, usage_limit: Number(e.target.value) }))
                }
              />
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-stroke p-3.5 dark:border-dark-3">
            <div>
              <p className="text-sm font-semibold text-dark dark:text-white">
                Kích hoạt mã giảm giá ngay
              </p>
              <p className="text-xs text-gray-500">
                Cho phép hiển thị trong Kho ưu đãi của khách hàng và áp dụng khi thanh toán
              </p>
            </div>
            <Switch
              checked={voucherForm.is_active}
              onChange={(checked) => setVoucherForm((prev) => ({ ...prev, is_active: checked }))}
            />
          </div>

          <div className="mt-6 flex justify-end gap-3 border-t border-stroke pt-4 dark:border-dark-3">
            <Button
              onClick={() => setShowVoucherModal(false)}
              variant="outlineDark"
              label="Hủy bỏ"
              shape="rounded"
            />
            <Button
              onClick={handleSaveVoucher}
              variant="primary"
              label={voucherSaving ? "Đang lưu..." : editingVoucher ? "Lưu thay đổi" : "Tạo mã giảm giá"}
              disabled={voucherSaving}
              shape="rounded"
            />
          </div>
        </div>
      </Modal>

      {/* =====================================================================
          MODAL XÁC NHẬN XÓA MÃ GIẢM GIÁ
         ===================================================================== */}
      <Modal
        isOpen={!!deletingVoucher}
        setIsOpen={() => setDeletingVoucher(null)}
        className="relative max-w-[400px] p-8"
      >
        {deletingVoucher && (
          <div className="flex flex-col items-center text-center">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-[#d34053] dark:bg-red-500/10">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-8">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
                />
              </svg>
            </div>
            <h3 className="mb-2 text-xl font-bold text-dark dark:text-white">Xóa Mã Giảm Giá</h3>
            <p className="mb-8 text-sm text-gray-500 dark:text-gray-400">
              Bạn có chắc chắn muốn xóa mã{" "}
              <span className="font-mono font-bold text-dark dark:text-white">
                {deletingVoucher.code}
              </span>
              ? Hành động này không thể hoàn tác.
            </p>
            <div className="flex w-full gap-4">
              <button
                type="button"
                onClick={() => setDeletingVoucher(null)}
                className="flex-1 rounded-xl bg-gray-100 py-3 font-medium text-dark transition hover:bg-gray-200 dark:bg-dark-3 dark:text-white cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleDeleteVoucher}
                className="flex-1 rounded-xl bg-[#d34053] py-3 font-medium text-white transition hover:bg-[#ba3849] cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
