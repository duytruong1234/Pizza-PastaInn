// Trang quản lý gợi ý kết hợp món ăn
"use client";

import { api, getApiErrorMessage } from "@/lib/api";
import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import {
  BarChart3,
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const getImageUrl = (img: string | null) => {
  if (!img) return null;
  if (img.startsWith("http")) return img;
  return `${API_BASE}${img.startsWith("/") ? "" : "/"}${img}`;
};

interface Dish {
  dish_id: number;
  dish_name: string;
  image: string | null;
  dish_type: string;
  category: {
    category_name: string;
  };
}

interface DishPairingItem {
  dish_id: number;
  dish: Dish;
}

interface DishPairing {
  pairing_id: number;
  reason: string | null;
  created_at: string;
  items: DishPairingItem[];
}

function DishThumb({
  image,
  name,
  sizeClass = "size-9",
}: {
  image: string | null | undefined;
  name: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = getImageUrl(image ?? null);

  if (!url || failed) {
    return (
      <div
        className={`${sizeClass} flex shrink-0 items-center justify-center rounded-lg border border-stroke bg-gray-50 text-gray-400 dark:border-dark-3 dark:bg-dark-2`}
      >
        <Utensils className="size-4" />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={name}
      onError={() => setFailed(true)}
      className={`${sizeClass} shrink-0 rounded-lg border border-stroke bg-gray-50 object-cover dark:border-dark-3 dark:bg-dark-2`}
    />
  );
}

export default function DishPairingPage() {
  const router = useRouter();
  const [pairings, setPairings] = useState<DishPairing[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<{
    totalAllGroups: number;
    uniqueDishes: number;
    avgItemsPerGroup: number;
  } | null>(null);
  const [search, setSearch] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [selectedDishIds, setSelectedDishIds] = useState<number[]>([]);
  const [modalSearch, setModalSearch] = useState("");
  const [modalCategory, setModalCategory] = useState("");

  const [deletingId, setDeletingId] = useState<number | null>(null);

  const fetchPairings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get("/api/admin/dish-pairings", {
        params: { page, limit, search: search.trim() || undefined },
      });
      if (res.data?.data) {
        setPairings(res.data.data.pairings || []);
        setTotal(res.data.data.total || 0);
        if (res.data.data.summary) {
          setSummary(res.data.data.summary);
        }
      }
    } catch (error) {
      toast.error("Không thể tải danh sách kết hợp món");
      console.warn(getApiErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [page, limit, search]);

  useEffect(() => {
    fetchPairings();
  }, [fetchPairings]);

  useEffect(() => {
    const fetchDishes = async () => {
      try {
        const res = await api.get("/api/admin/dishes-list");
        if (res.data?.data) {
          setDishes(res.data.data);
        }
      } catch (error) {
        toast.error("Không thể tải danh sách món ăn");
        console.warn(getApiErrorMessage(error));
      }
    };
    fetchDishes();
  }, []);

  const openCreateModal = () => {
    setEditingId(null);
    setReason("");
    setSelectedDishIds([]);
    setModalSearch("");
    setModalCategory("");
    setIsModalOpen(true);
  };

  const openEditModal = (pairing: DishPairing) => {
    setEditingId(pairing.pairing_id);
    setReason(pairing.reason || "");
    setSelectedDishIds((pairing.items || []).map((item) => item.dish_id));
    setModalSearch("");
    setModalCategory("");
    setIsModalOpen(true);
  };

  const confirmDelete = (id: number) => {
    setDeletingId(id);
    setIsDeleteModalOpen(true);
  };

  const handleSave = async () => {
    if (selectedDishIds.length < 2) {
      toast.error("Vui lòng chọn ít nhất 2 món ăn để tạo nhóm kết hợp");
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/api/admin/dish-pairings/${editingId}`, {
          reason: reason.trim(),
          dish_ids: selectedDishIds,
        });
        toast.success("Cập nhật nhóm kết hợp thành công");
      } else {
        await api.post("/api/admin/dish-pairings", {
          reason: reason.trim(),
          dish_ids: selectedDishIds,
        });
        toast.success("Thêm nhóm kết hợp thành công");
      }
      setIsModalOpen(false);
      fetchPairings();
    } catch (error) {
      toast.error("Có lỗi xảy ra khi lưu nhóm kết hợp");
      console.warn(getApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await api.delete(`/api/admin/dish-pairings/${deletingId}`);
      toast.success("Đã xóa nhóm kết hợp");
      setIsDeleteModalOpen(false);
      setDeletingId(null);
      fetchPairings();
    } catch (error) {
      toast.error("Có lỗi xảy ra khi xóa nhóm kết hợp");
      console.warn(getApiErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const toggleDishSelection = (dishId: number) => {
    setSelectedDishIds((prev) =>
      prev.includes(dishId)
        ? prev.filter((id) => id !== dishId)
        : [...prev, dishId]
    );
  };

  const allCategories = useMemo(() => {
    const names = new Set<string>();
    dishes.forEach((d) => {
      if (d.category?.category_name) names.add(d.category.category_name);
    });
    return Array.from(names);
  }, [dishes]);

  const filteredDishesByCategory = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    const grouped: Record<string, Dish[]> = {};

    dishes.forEach((dish) => {
      const cat = dish.category?.category_name || "Khác";
      if (modalCategory && cat !== modalCategory) return;
      if (
        q &&
        !dish.dish_name.toLowerCase().includes(q) &&
        !cat.toLowerCase().includes(q)
      ) {
        return;
      }
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(dish);
    });

    return grouped;
  }, [dishes, modalSearch, modalCategory]);

  const selectedDishes = useMemo(() => {
    const map = new Map(dishes.map((d) => [d.dish_id, d]));
    return selectedDishIds
      .map((id) => map.get(id))
      .filter((d): d is Dish => Boolean(d));
  }, [dishes, selectedDishIds]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      {/* Tiêu đề trang */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-dark sm:text-2xl dark:text-white">
            GỢI Ý VÀ KẾT HỢP MÓN ĂN
          </h1>
          <p className="mt-0.5 text-sm text-gray-500">
            Quản lý các nhóm món ăn kèm hiển thị trên giao diện đặt món của khách hàng
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => router.push("/basket-analysis")}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-stroke bg-white px-3.5 py-2 text-sm font-medium text-dark transition hover:bg-gray-50 dark:border-dark-3 dark:bg-gray-dark dark:text-white dark:hover:bg-dark-2"
          >
            <BarChart3 className="size-4 text-gray-500" />
            Phân tích & gợi ý kết hợp
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition hover:bg-opacity-90"
          >
            <Plus className="size-4" />
            Thêm nhóm kết hợp
          </button>
        </div>
      </div>

      {/* Khung danh sách */}
      <div className="rounded-xl border border-stroke bg-white p-5 sm:p-6 dark:border-dark-3 dark:bg-gray-dark">
        {/* Thanh tìm kiếm & bộ điều khiển */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Tìm theo tên món ăn hoặc ghi chú..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-stroke bg-transparent py-2 pl-9 pr-9 text-sm text-dark outline-none transition placeholder:text-gray-400 focus:border-primary dark:border-dark-3 dark:text-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-dark dark:hover:text-white"
                title="Xóa tìm kiếm"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-500">
            <span>
              Tổng cộng:{" "}
              <strong className="font-semibold text-dark dark:text-white">
                {summary?.totalAllGroups ?? total}
              </strong>{" "}
              nhóm
              {summary?.uniqueDishes !== undefined && (
                <>
                  {" "}
                  ·{" "}
                  <strong className="font-semibold text-dark dark:text-white">
                    {summary.uniqueDishes}
                  </strong>{" "}
                  món tham gia
                </>
              )}
            </span>

            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">Hiển thị:</span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="cursor-pointer rounded-lg border border-stroke bg-transparent py-1.5 pl-2.5 pr-7 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>
        </div>

        {/* Bảng dữ liệu */}
        <div className="overflow-hidden rounded-lg border border-stroke dark:border-dark-3">
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[780px] text-left">
              <thead className="border-b border-stroke bg-gray-50 text-xs font-semibold uppercase text-gray-600 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300">
                <tr>
                  <th className="w-14 px-4 py-3.5">STT</th>
                  <th className="px-4 py-3.5">Các món trong nhóm</th>
                  <th className="w-24 px-4 py-3.5 text-center">Số món</th>
                  <th className="w-72 px-4 py-3.5">Ghi chú gợi ý</th>
                  <th className="w-32 px-4 py-3.5">Ngày tạo</th>
                  <th className="w-28 px-4 py-3.5 text-center">Thao tác</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-stroke dark:divide-dark-3">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-14 text-center">
                      <Loader2 className="mx-auto size-6 animate-spin text-primary" />
                    </td>
                  </tr>
                ) : pairings.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center text-sm text-gray-400"
                    >
                      {search.trim()
                        ? "Không tìm thấy nhóm kết hợp nào phù hợp."
                        : "Chưa có nhóm kết hợp món ăn nào."}
                    </td>
                  </tr>
                ) : (
                  pairings.map((pairing, index) => {
                    const items = pairing.items || [];
                    return (
                      <tr
                        key={pairing.pairing_id}
                        className="hover:bg-gray-50/60 dark:hover:bg-dark-2/40"
                      >
                        <td className="px-4 py-3.5 align-top tabular-nums text-sm text-gray-500 dark:text-gray-400">
                          {(page - 1) * limit + index + 1}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div
                            className={
                              items.length > 2
                                ? "grid grid-cols-1 gap-2.5 lg:grid-cols-2"
                                : "space-y-2"
                            }
                          >
                            {items.map((item) => (
                              <div
                                key={item.dish_id}
                                className="flex items-center gap-2.5 min-w-0"
                              >
                                <DishThumb
                                  image={item.dish?.image}
                                  name={
                                    item.dish?.dish_name ||
                                    `Món #${item.dish_id}`
                                  }
                                  sizeClass="size-9"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-dark dark:text-white">
                                    {item.dish?.dish_name ||
                                      `Món #${item.dish_id}`}
                                  </p>
                                  {item.dish?.category?.category_name && (
                                    <p className="truncate text-xs text-gray-500">
                                      {item.dish.category.category_name}
                                    </p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-center align-top tabular-nums text-sm text-gray-700 dark:text-gray-300">
                          {items.length} món
                        </td>

                        <td className="px-4 py-3.5 align-top text-sm text-gray-700 dark:text-gray-300">
                          {pairing.reason?.trim() ? (
                            <p className="leading-relaxed">{pairing.reason}</p>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 align-top tabular-nums text-sm text-gray-500 dark:text-gray-400">
                          {new Date(pairing.created_at).toLocaleDateString(
                            "vi-VN"
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(pairing)}
                              title="Chỉnh sửa"
                              className="cursor-pointer rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-dark dark:text-gray-400 dark:hover:bg-dark-2 dark:hover:text-white"
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmDelete(pairing.pairing_id)}
                              title="Xóa"
                              className="cursor-pointer rounded-md p-1.5 text-gray-500 transition hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            >
                              <Trash2 className="size-4" />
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

        {/* Phân trang */}
        {!loading && total > 0 && (
          <div className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row">
            <Pagination
              totalPages={totalPages}
              currentPage={page}
              onPageChange={setPage}
            />
            <div className="text-xs text-gray-500">
              Trang {page} / {totalPages} ({total} kết quả)
            </div>
          </div>
        )}
      </div>

      {/* Modal Thêm / Sửa nhóm kết hợp */}
      <Modal
        isOpen={isModalOpen}
        setIsOpen={setIsModalOpen}
        title={editingId ? "Cập nhật nhóm kết hợp" : "Thêm nhóm kết hợp mới"}
        className="max-w-3xl"
      >
        <div className="space-y-4">
          {/* Ghi chú gợi ý */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-dark dark:text-white">
              Ghi chú gợi ý (tùy chọn)
            </label>
            <textarea
              placeholder="Nhập ghi chú mô tả cho nhóm món kết hợp..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-stroke bg-transparent px-3.5 py-2.5 text-sm text-dark outline-none transition placeholder:text-gray-400 focus:border-primary dark:border-dark-3 dark:text-white"
            />
          </div>

          {/* Danh sách món đã chọn */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-medium text-dark dark:text-white">
                Món đã chọn ({selectedDishIds.length})
              </span>
              {selectedDishIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDishIds([])}
                  className="cursor-pointer text-xs text-gray-500 hover:text-red-600"
                >
                  Bỏ chọn tất cả
                </button>
              )}
            </div>

            {selectedDishes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-stroke px-3.5 py-2.5 text-xs text-gray-400 dark:border-dark-3">
                Chọn ít nhất 2 món ăn bên dưới để tạo nhóm kết hợp.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 rounded-lg border border-stroke bg-gray-50/60 p-2.5 dark:border-dark-3 dark:bg-dark-2/40">
                {selectedDishes.map((d) => (
                  <div
                    key={d.dish_id}
                    className="inline-flex items-center gap-2 rounded-md border border-stroke bg-white px-2.5 py-1 text-xs text-dark dark:border-dark-3 dark:bg-gray-dark dark:text-white"
                  >
                    <span className="font-medium">{d.dish_name}</span>
                    <button
                      type="button"
                      onClick={() => toggleDishSelection(d.dish_id)}
                      className="cursor-pointer text-gray-400 hover:text-red-600"
                      title="Gỡ món"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bộ lọc tìm món trong modal */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm món ăn..."
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  className="w-full rounded-lg border border-stroke bg-transparent py-2 pl-9 pr-3 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:text-white"
                />
              </div>

              <select
                value={modalCategory}
                onChange={(e) => setModalCategory(e.target.value)}
                className="cursor-pointer rounded-lg border border-stroke bg-transparent px-3 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
              >
                <option value="">Tất cả danh mục</option>
                {allCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Danh sách chọn món */}
            <div className="max-h-80 space-y-4 overflow-y-auto rounded-lg border border-stroke p-3.5 dark:border-dark-3">
              {Object.keys(filteredDishesByCategory).length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-400">
                  Không tìm thấy món ăn phù hợp.
                </p>
              ) : (
                Object.keys(filteredDishesByCategory).map((category) => (
                  <div key={category} className="space-y-2">
                    <h4 className="border-b border-stroke pb-1 text-xs font-semibold uppercase text-gray-500 dark:border-dark-3">
                      {category} ({filteredDishesByCategory[category].length})
                    </h4>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {filteredDishesByCategory[category].map((dish) => {
                        const isSelected = selectedDishIds.includes(
                          dish.dish_id
                        );
                        return (
                          <button
                            key={dish.dish_id}
                            type="button"
                            onClick={() => toggleDishSelection(dish.dish_id)}
                            className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border p-2 text-left transition ${
                              isSelected
                                ? "border-primary bg-primary/5 dark:bg-primary/10"
                                : "border-stroke bg-white hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:hover:bg-dark-3"
                            }`}
                          >
                            <DishThumb
                              image={dish.image}
                              name={dish.dish_name}
                              sizeClass="size-9"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-dark dark:text-white">
                                {dish.dish_name}
                              </p>
                              <p className="truncate text-xs text-gray-500">
                                {dish.category?.category_name}
                              </p>
                            </div>
                            <span
                              className={`flex size-4.5 shrink-0 items-center justify-center rounded border transition ${
                                isSelected
                                  ? "border-primary bg-primary text-white"
                                  : "border-gray-300 dark:border-gray-600"
                              }`}
                            >
                              {isSelected && <Check className="size-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-stroke pt-4 dark:border-dark-3">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="cursor-pointer rounded-lg border border-stroke px-4 py-2 text-sm font-medium text-dark transition hover:bg-gray-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving || selectedDishIds.length < 2}
              onClick={handleSave}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              {editingId ? "Lưu thay đổi" : "Tạo nhóm kết hợp"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal xác nhận xóa */}
      <Modal
        isOpen={isDeleteModalOpen}
        setIsOpen={setIsDeleteModalOpen}
        title="Xóa nhóm kết hợp"
        className="max-w-md"
      >
        <div className="space-y-5">
          <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            Bạn có chắc chắn muốn xóa nhóm gợi ý kết hợp này? Nhóm sau khi xóa
            sẽ ngừng hiển thị ở phần gợi ý món ăn kèm của khách hàng.
          </p>

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setIsDeleteModalOpen(false)}
              className="cursor-pointer rounded-lg border border-stroke px-4 py-2 text-sm font-medium text-dark transition hover:bg-gray-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
            >
              {deleting && <Loader2 className="size-4 animate-spin" />}
              Xóa nhóm
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
