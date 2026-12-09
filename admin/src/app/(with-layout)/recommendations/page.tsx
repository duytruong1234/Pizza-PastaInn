"use client";

import { api } from "@/lib/api";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Network,
  TrendingUp,
  RotateCcw,
  ShoppingCart,
  Star,
  CheckCircle2,
  PackageCheck,
  ArrowRight,
} from "lucide-react";

interface ItemStats {
  dish_id: number;
  dish_name: string;
  category: string;
  image: string;
  ingredient: string;
  total_ordered?: number;
  avg_rating?: number;
  review_count?: number;
  type?: string;
  prices?: any[];
}

interface RecommendationOverview {
  coreAlgorithmsCount: number;
  utilityFeaturesCount: number;
  totalTransactions: number;
  frequentItemsL1Count: number;
  qualifiedItemsetsCount: number;
  qualifiedRulesCount: number;
  pairingGroupsCount: number;
  activeCombosCount: number;
}

interface RecommendationStats {
  popular: ItemStats[];
  topRated: ItemStats[];
  overview?: RecommendationOverview;
}

export default function RecommendationsPage() {
  const router = useRouter();
  const [stats, setStats] = useState<RecommendationStats | null>(null);
  const [loading, setLoading] = useState(true);

  const API_URL = process.env.NEXT_PUBLIC_API_URL?.replace("/api", "") || "http://localhost:4000";

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/admin/recommendations/stats");
      if (res.data.success && res.data.data) {
        setStats(res.data.data);
      }
    } catch {
      toast.error("Lỗi khi tải dữ liệu thống kê gợi ý");
    } finally {
      setLoading(false);
    }
  };

  const parseImage = (imgUrl: string) => {
    if (!imgUrl) return "/images/placeholder.jpg";
    if (imgUrl.startsWith("http")) return imgUrl;
    return `${API_URL}${imgUrl}`;
  };

  const overview = stats?.overview;

  const utilityFeatures = [
    {
      id: "popular",
      title: "Món bán chạy",
      method: "Truy vấn tổng sản lượng bán SUM(quantity) từ đơn hoàn tất",
      icon: <TrendingUp className="text-orange-500" size={20} />,
      bg: "bg-orange-100 dark:bg-orange-900/30",
    },
    {
      id: "top_rated",
      title: "Xếp hạng đánh giá cao",
      method: "Thống kê điểm trung bình AVG(rating_star) ≥ 4.0 sao",
      icon: <Star className="text-amber-500" size={20} />,
      bg: "bg-amber-100 dark:bg-amber-900/30",
    },
    {
      id: "similar",
      title: "Gợi ý tương tự (% nguyên liệu)",
      method: "Tính độ tương đồng nguyên liệu từ cột dishes.ingredient cùng danh mục",
      icon: <RotateCcw className="text-teal-600" size={20} />,
      bg: "bg-teal-100 dark:bg-teal-900/30",
    },
    {
      id: "pairing",
      title: "Gợi ý món ăn kết hợp",
      method: `Hiển thị ${overview?.pairingGroupsCount ?? 0} cặp món kết hợp đã được Quản lý phê duyệt trong dish_pairings`,
      icon: <ShoppingCart className="text-indigo-500" size={20} />,
      bg: "bg-indigo-100 dark:bg-indigo-900/30",
    },
    {
      id: "combo_upsell",
      title: "Đề xuất & Nâng cấp Combo",
      method: `Đề xuất tạo Combo từ Apriori và đối chiếu ${overview?.activeCombosCount ?? 0} gói Combo đang hoạt động`,
      icon: <PackageCheck className="text-rose-500" size={20} />,
      bg: "bg-rose-100 dark:bg-rose-900/30",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-wide text-dark dark:text-white">
            THỐNG KÊ HỆ THỐNG GỢI Ý MÓN ĂN
          </h1>
          <p className="mt-1 text-xs font-semibold text-gray-500 dark:text-zinc-400">
            Kiến trúc khép kín: Khai phá Luật kết hợp Apriori tại Admin → Kiểm duyệt &amp; Xuất bản sang giao diện Khách hàng.
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push("/basket-analysis")}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-sky-700"
        >
          <span>Mở trang Khai phá Apriori</span>
          <ArrowRight size={14} />
        </button>
      </div>

      {/* 1. Chỉ số tổng quan */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Thuật toán cốt lõi</p>
          <p className="mt-2 text-2xl font-black text-dark dark:text-white">Apriori</p>
          <p className="mt-1 text-xs text-gray-400">Support · Confidence · Lift &gt; 1</p>
        </div>
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-sky-600">Dữ liệu khai phá (N)</p>
          <p className="mt-2 text-2xl font-black text-sky-600">
            {(overview?.totalTransactions || 0).toLocaleString("vi-VN")} đơn
          </p>
          <p className="mt-1 text-xs text-gray-400">
            {(overview?.qualifiedRulesCount || 0).toLocaleString("vi-VN")} luật kết hợp đạt chuẩn
          </p>
        </div>
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Đã duyệt ra Khách hàng</p>
          <p className="mt-2 text-2xl font-black text-emerald-600">
            {overview?.pairingGroupsCount ?? 0} nhóm · {overview?.activeCombosCount ?? 0} combo
          </p>
          <p className="mt-1 text-xs text-gray-400">Bảng dish_pairings &amp; combos</p>
        </div>
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Món bán chạy dẫn đầu</p>
          <p className="mt-2 text-2xl font-black text-primary">
            {(stats?.popular?.[0]?.total_ordered || 0).toLocaleString("vi-VN")} lượt đặt
          </p>
          <p className="mt-1 truncate text-xs text-gray-400">
            {stats?.popular?.[0]?.dish_name || "Đang tổng hợp dữ liệu"}
          </p>
        </div>
      </div>

      {/* 2. Mô hình cốt lõi Apriori */}
      <div className="rounded-[24px] border border-stroke bg-white p-6 shadow-sm dark:border-dark-3 dark:bg-gray-dark">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-sky-50 p-3 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400">
              <Network size={24} />
            </div>
            <div>
              <h2 className="text-base font-bold text-dark dark:text-white">
                Thuật Toán Khai Phá Luật Kết Hợp Apriori (Association Rule Mining)
              </h2>
              <p className="text-xs font-medium text-gray-500 dark:text-zinc-400">
                Agrawal, Imieliński &amp; Swami (1993) · Agrawal &amp; Srikant (VLDB, 1994) · Brin et al. (SIGMOD, 1997)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
            <CheckCircle2 size={13} />
            Vận hành khép kín Admin → Khách hàng
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 dark:border-dark-3 dark:bg-dark-2">
            <p className="text-[11px] font-bold uppercase text-sky-700 dark:text-sky-400">1. Support(X ∪ Y)</p>
            <p className="mt-1 font-mono text-xs font-bold text-slate-800 dark:text-slate-100">count(X ∪ Y) / N</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 dark:border-dark-3 dark:bg-dark-2">
            <p className="text-[11px] font-bold uppercase text-sky-700 dark:text-sky-400">2. Confidence(X ⇒ Y)</p>
            <p className="mt-1 font-mono text-xs font-bold text-slate-800 dark:text-slate-100">count(X ∪ Y) / count(X)</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 dark:border-dark-3 dark:bg-dark-2">
            <p className="text-[11px] font-bold uppercase text-sky-700 dark:text-sky-400">3. Lift(X ⇒ Y)</p>
            <p className="mt-1 font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
              Confidence(X ⇒ Y) / Support(Y) &gt; 1
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-gray-600 dark:text-zinc-300">
          Hệ thống cắt tỉa theo tính chất đóng xuống Apriori qua 3 cấp độ (<strong>L1 → L2 → L3</strong>) trên{" "}
          <strong>{(overview?.totalTransactions || 0).toLocaleString("vi-VN")} hóa đơn hoàn tất</strong>. Thuật toán Apriori chỉ tính toán
          và đề xuất sẵn ở trang Quản trị để người quản lý xem xét; chỉ những cặp món kết hợp đã được Quản lý bấm duyệt lưu vào bảng{" "}
          <code className="font-semibold">dish_pairings</code> hoặc đóng gói thành gói mới trong bảng{" "}
          <code className="font-semibold">combos</code> mới được hiển thị sang giao diện Khách hàng tại{" "}
          <strong>Popup Chi tiết món (&ldquo;Gợi ý kết hợp&rdquo;)</strong>,{" "}
          <strong>Giỏ hàng trượt (&ldquo;Món ngon hay gọi kèm&rdquo; &amp; &ldquo;Nhắc nâng cấp Combo&rdquo;)</strong> và{" "}
          <strong>Mục Combo</strong>. Riêng gợi ý món tương tự sử dụng tỷ lệ tương đồng nguyên liệu từ cột{" "}
          <code className="font-semibold">dishes.ingredient</code>.
        </p>
      </div>

      {/* 3. Tiện ích thống kê CSDL & Nghiệp vụ bán kèm */}
      <div className="space-y-4">
        <div className="border-b border-stroke pb-2 dark:border-dark-3">
          <h2 className="text-sm font-black uppercase text-dark dark:text-white">
            Các Vị Trí Phục Vụ Khách Hàng &amp; Thống Kê Bán Hàng
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {utilityFeatures.map((item) => (
            <div
              key={item.id}
              className="flex flex-col rounded-2xl border border-stroke bg-white p-4 shadow-xs dark:border-dark-3 dark:bg-gray-dark"
            >
              <div className="flex items-center justify-between">
                <div className={`rounded-xl p-2.5 ${item.bg}`}>{item.icon}</div>
              </div>
              <h3 className="mt-3 text-sm font-bold text-dark dark:text-white">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-zinc-400">{item.method}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Bảng thống kê sản lượng & đánh giá thực tế */}
      <div className="space-y-4">
        <h2 className="border-b border-stroke pb-2 text-sm font-black uppercase text-dark dark:text-white dark:border-dark-3">
          Top Món Bán Chạy &amp; Đánh Giá Thực Tế
        </h2>

        {loading ? (
          <div className="py-12 text-center text-sm font-semibold text-gray-500">Đang tải dữ liệu...</div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="overflow-hidden rounded-[24px] border border-stroke bg-white shadow-sm dark:border-dark-3 dark:bg-gray-dark">
              <div className="border-b border-stroke bg-gray-50 p-4 dark:border-dark-3 dark:bg-zinc-800">
                <h3 className="text-sm font-bold text-dark dark:text-white">Top 10 Món Phổ Biến Nhất</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stroke bg-white font-bold uppercase text-gray-500 dark:border-dark-3 dark:bg-gray-dark dark:text-zinc-400">
                    <tr>
                      <th className="w-16 px-4 py-3 text-center">Hạng</th>
                      <th className="px-4 py-3">Món ăn</th>
                      <th className="px-4 py-3 text-right">Đã bán</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stroke dark:divide-dark-3">
                    {(stats?.popular || []).map((item, index) => (
                      <tr key={`${item.type || "dish"}_${item.dish_id}`} className="hover:bg-gray-50 dark:hover:bg-zinc-800/50">
                        <td className="px-4 py-3 text-center font-bold text-gray-600 dark:text-zinc-300">#{index + 1}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <img
                              src={parseImage(item.image)}
                              alt={item.dish_name}
                              className="h-9 w-9 shrink-0 rounded-lg object-cover"
                            />
                            <span className="font-bold text-dark dark:text-white">{item.dish_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-primary">
                          {(item.total_ordered || 0).toLocaleString("vi-VN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-stroke bg-white shadow-sm dark:border-dark-3 dark:bg-gray-dark">
              <div className="border-b border-stroke bg-gray-50 p-4 dark:border-dark-3 dark:bg-zinc-800">
                <h3 className="text-sm font-bold text-dark dark:text-white">Top 10 Món Đánh Giá Cao Nhất</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stroke bg-white font-bold uppercase text-gray-500 dark:border-dark-3 dark:bg-gray-dark dark:text-zinc-400">
                    <tr>
                      <th className="w-16 px-4 py-3 text-center">Hạng</th>
                      <th className="px-4 py-3">Món ăn</th>
                      <th className="px-4 py-3 text-right">Điểm TB</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stroke dark:divide-dark-3">
                    {(stats?.topRated || []).map((item, index) => (
                      <tr key={`${item.type || "dish"}_${item.dish_id}`} className="hover:bg-gray-50 dark:hover:bg-zinc-800/50">
                        <td className="px-4 py-3 text-center font-bold text-gray-600 dark:text-zinc-300">#{index + 1}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <img
                              src={parseImage(item.image)}
                              alt={item.dish_name}
                              className="h-9 w-9 shrink-0 rounded-lg object-cover"
                            />
                            <span className="font-bold text-dark dark:text-white">{item.dish_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-amber-600">
                          <span className="inline-flex items-center justify-end gap-1">
                            <span>{Number(item.avg_rating || 0).toFixed(1)}</span>
                            <Star className="size-3.5 fill-amber-400 text-amber-400" />
                            <span>({item.review_count || 0})</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
