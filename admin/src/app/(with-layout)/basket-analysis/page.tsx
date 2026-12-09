"use client";

import { api } from "@/lib/api";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Utensils,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface DishPayload {
  dish_id: number;
  code: string;
  dish_name: string;
  image: string | null;
  category_id: number | null;
  category_name: string;
  role: string;
  unitPrice: number;
  dish_price_id: string | null;
  orderCount: number;
  support: number;
}

interface FrequentItemsetRow {
  key: string;
  size: number;
  primaryDish: DishPayload;
  companionDishes: DishPayload[];
  dishes: DishPayload[];
  count: number;
  support: number;
  confidence: number;
  lift: number;
  originalPrice: number;
  suggestedPrice: number;
  discountPercent: number;
  suggestedComboName: string;
  isApprovedPairing?: boolean;
}

interface CompanionCandidate extends DishPayload {
  count: number;
  support: number;
  confidence: number;
  lift: number;
}

interface CategoryItem {
  category_id: number;
  category_name: string;
}

type DatePreset = "3m" | "6m" | "1y" | "2y" | null;
type SortKey = "lift" | "confidence" | "support" | "count";

// ─── HELPERS ─────────────────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const getImageUrl = (img: string | null | undefined) => {
  if (!img) return null;
  if (img.startsWith("http")) return img;
  return `${API_BASE}${img.startsWith("/") ? "" : "/"}${img}`;
};

const formatCount = (v: number) => new Intl.NumberFormat("vi-VN").format(Math.round(v || 0));
const formatPct = (v: number) => `${((v || 0) * 100).toFixed(1)}%`;
const formatPrice = (v: number) => `${new Intl.NumberFormat("vi-VN").format(Math.round(v || 0))} đ`;

const toInputDate = (d: Date) => {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const computePresetRange = (preset: Exclude<DatePreset, null>) => {
  const end = new Date();
  const start = new Date(end);
  if (preset === "3m") start.setMonth(start.getMonth() - 3);
  if (preset === "6m") start.setMonth(start.getMonth() - 6);
  if (preset === "1y") start.setFullYear(start.getFullYear() - 1);
  if (preset === "2y") start.setFullYear(start.getFullYear() - 2);
  return { from: toInputDate(start), to: toInputDate(end) };
};

function DishThumb({
  image,
  name,
  sizeClass = "h-10 w-10",
}: {
  image: string | null | undefined;
  name: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = getImageUrl(image);

  if (!url || failed) {
    return (
      <div
        className={`${sizeClass} flex shrink-0 items-center justify-center rounded-lg border border-stroke bg-gray-100 text-gray-400 dark:border-dark-3 dark:bg-dark-2`}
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
      className={`${sizeClass} shrink-0 rounded-lg border border-stroke object-cover dark:border-dark-3`}
    />
  );
}

// ─── MAIN PAGE ───────────────────────────────────────────────────────────────

export default function BasketAnalysisPage() {
  const router = useRouter();

  // Navigation & scroll mode
  const [activeTab, setActiveTab] = useState<1 | 2 | 3>(1);
  const [scrollMode, setScrollMode] = useState<boolean>(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sec1Ref = useRef<HTMLDivElement | null>(null);
  const sec2Ref = useRef<HTMLDivElement | null>(null);
  const sec3Ref = useRef<HTMLDivElement | null>(null);
  const programmaticScrollUntilRef = useRef<number>(0);

  // Shared metadata
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [comboCategoryId, setComboCategoryId] = useState<number>(7);
  const [allDishes, setAllDishes] = useState<DishPayload[]>([]);

  // ── SECTION 1 STATE ────────────────────────────────────────────────────────
  const initialRange = useMemo(() => computePresetRange("6m"), []);
  const [sec1Preset, setSec1Preset] = useState<DatePreset>("6m");
  const [sec1FromDate, setSec1FromDate] = useState<string>(initialRange.from);
  const [sec1ToDate, setSec1ToDate] = useState<string>(initialRange.to);
  const [sec1CatId, setSec1CatId] = useState<string>("");
  const [sec1DishId, setSec1DishId] = useState<string>("");
  const [sec1GroupSize, setSec1GroupSize] = useState<number>(3);
  const [sec1CatMode, setSec1CatMode] = useState<"multi" | "same">("multi");

  const [sec1Loading, setSec1Loading] = useState<boolean>(true);
  const [sec1TotalOrders, setSec1TotalOrders] = useState<number>(0);
  const [sec1AppliedSize, setSec1AppliedSize] = useState<number>(3);
  const [sec1Items, setSec1Items] = useState<FrequentItemsetRow[]>([]);
  const [sec1SortBy, setSec1SortBy] = useState<SortKey>("lift");
  const [sec1Page, setSec1Page] = useState<number>(1);
  const [approvingRowKey, setApprovingRowKey] = useState<string | null>(null);
  const SEC1_PAGE_SIZE = 5;

  // ── SECTION 2 STATE ────────────────────────────────────────────────────────
  const [sec2Search, setSec2Search] = useState<string>("");
  const [sec2CatId, setSec2CatId] = useState<string>("");
  const [sec2DishId, setSec2DishId] = useState<number | null>(null);
  const [sec2Loading, setSec2Loading] = useState<boolean>(true);
  const [sec2TargetDish, setSec2TargetDish] = useState<DishPayload | null>(null);
  const [sec2Candidates, setSec2Candidates] = useState<CompanionCandidate[]>([]);
  const [sec2SelectedList, setSec2SelectedList] = useState<DishPayload[]>([]);
  const [sec2SavedIds, setSec2SavedIds] = useState<number[]>([]);
  const [sec2Saving, setSec2Saving] = useState<boolean>(false);

  // ── SECTION 3 STATE ────────────────────────────────────────────────────────
  const [sec3Collapsed, setSec3Collapsed] = useState<boolean>(false);
  const [sec3Mode, setSec3Mode] = useState<"multi" | "same">("multi");
  const [sec3Size, setSec3Size] = useState<number>(2);
  const [sec3CatId, setSec3CatId] = useState<string>("");
  const [sec3CatDropdownOpen, setSec3CatDropdownOpen] = useState<boolean>(false);
  const sec3CatDropdownRef = useRef<HTMLDivElement | null>(null);
  const [sec3Loading, setSec3Loading] = useState<boolean>(true);
  const [sec3Proposals, setSec3Proposals] = useState<FrequentItemsetRow[]>([]);

  // ─── LOAD CATEGORIES & LIGHTWEIGHT DISH LIST ───────────────────────────────
  useEffect(() => {
    api
      .get("/api/admin/categories")
      .then((r) => {
        const rawList: CategoryItem[] = r.data?.data || [];
        const comboCat = rawList.find((c) =>
          String(c.category_name).toLowerCase().includes("combo")
        );
        if (comboCat) {
          setComboCategoryId(comboCat.category_id);
        }
        const list = rawList
          .filter((c) => !String(c.category_name).toLowerCase().includes("combo"))
          .sort((a, b) => a.category_id - b.category_id);
        setCategories(list);
      })
      .catch(() => {});

    api
      .get("/api/admin/dishes", { params: { limit: 200 } })
      .then((r) => {
        const rows = r.data?.data?.dishes || r.data?.data || [];
        if (Array.isArray(rows) && rows.length > 0) {
          setAllDishes((prev) =>
            prev.length > 0
              ? prev
              : rows
                  .filter((d: any) => d.dish_status !== false && ![62, 63, 64, 65].includes(d.dish_id))
                  .map((d: any) => ({
                    dish_id: d.dish_id,
                    code: `MA${String(d.dish_id).padStart(3, "0")}`,
                    dish_name: d.dish_name,
                    image: d.image || null,
                    category_id: d.category_id ?? null,
                    category_name: d.category?.category_name || "Khác",
                    role: "side",
                    unitPrice: Number(d.prices?.[0]?.dish_price || 0),
                    dish_price_id: d.prices?.[0]?.dish_price_id || null,
                    orderCount: 0,
                    support: 0,
                  }))
          );
        }
      })
      .catch(() => {});
  }, []);

  // ─── SECTION 1 FETCH ───────────────────────────────────────────────────────
  const fetchSection1 = useCallback(
    async (override?: {
      fromDate?: string;
      toDate?: string;
      catId?: string;
      dishId?: string;
      groupSize?: number;
      catMode?: "multi" | "same";
    }) => {
      const fFrom = override?.fromDate ?? sec1FromDate;
      const fTo = override?.toDate ?? sec1ToDate;
      const fCat = override?.catId ?? sec1CatId;
      const fDish = override?.dishId ?? sec1DishId;
      const fSize = override?.groupSize ?? sec1GroupSize;
      const fMode = override?.catMode ?? sec1CatMode;

      if (fFrom && fTo && fFrom > fTo) {
        toast.warning("Ngày bắt đầu không được lớn hơn ngày kết thúc");
        return;
      }

      setSec1Loading(true);
      try {
        const res = await api.get("/api/admin/basket-analysis/itemsets", {
          params: {
            startDate: fFrom || undefined,
            endDate: fTo || undefined,
            categoryId: fCat || undefined,
            dishId: fDish || undefined,
            groupSize: fSize,
            categoryMode: fMode,
          },
        });
        const payload = res.data?.data;
        setSec1TotalOrders(payload?.totalOrders || 0);
        setSec1AppliedSize(payload?.groupSize || fSize);
        setSec1Items(payload?.items || []);
        setSec1Page(1);
      } catch {
        toast.error("Không thể tải danh sách phân tích mua cùng nhau");
      } finally {
        setSec1Loading(false);
      }
    },
    [sec1FromDate, sec1ToDate, sec1CatId, sec1DishId, sec1GroupSize, sec1CatMode]
  );

  useEffect(() => {
    fetchSection1();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPreset = (p: Exclude<DatePreset, null>) => {
    const r = computePresetRange(p);
    setSec1Preset(p);
    setSec1FromDate(r.from);
    setSec1ToDate(r.to);
  };

  const handleResetSection1 = () => {
    const r = computePresetRange("6m");
    setSec1Preset("6m");
    setSec1FromDate(r.from);
    setSec1ToDate(r.to);
    setSec1CatId("");
    setSec1DishId("");
    setSec1GroupSize(3);
    setSec1CatMode("multi");
    fetchSection1({
      fromDate: r.from,
      toDate: r.to,
      catId: "",
      dishId: "",
      groupSize: 3,
      catMode: "multi",
    });
  };

  const sec1CategoryDishes = useMemo(() => {
    if (!sec1CatId) return [];
    const cid = Number(sec1CatId);
    return allDishes.filter((d) => d.category_id === cid);
  }, [allDishes, sec1CatId]);

  const sortedSec1Items = useMemo(() => {
    const arr = [...sec1Items];
    arr.sort((a, b) => {
      if (sec1SortBy === "lift") return b.lift - a.lift || b.count - a.count;
      if (sec1SortBy === "confidence") return b.confidence - a.confidence || b.count - a.count;
      if (sec1SortBy === "support") return b.support - a.support || b.count - a.count;
      return b.count - a.count || b.lift - a.lift;
    });
    return arr;
  }, [sec1Items, sec1SortBy]);

  const sec1TotalPages = Math.max(1, Math.ceil(sortedSec1Items.length / SEC1_PAGE_SIZE));
  const sec1PageItems = useMemo(() => {
    const start = (sec1Page - 1) * SEC1_PAGE_SIZE;
    return sortedSec1Items.slice(start, start + SEC1_PAGE_SIZE);
  }, [sortedSec1Items, sec1Page]);

  // ─── SECTION 2 FETCH & ACTIONS ─────────────────────────────────────────────
  const fetchSection2 = useCallback(async (targetId?: number | null) => {
    setSec2Loading(true);
    try {
      const res = await api.get("/api/admin/basket-analysis/dish-companions", {
        params: { dishId: targetId || undefined },
      });
      const payload = res.data?.data;
      if (payload?.allDishes?.length) {
        setAllDishes(payload.allDishes);
      }
      if (payload?.targetDish) {
        setSec2TargetDish(payload.targetDish);
        setSec2DishId(payload.targetDish.dish_id);
      }
      const savedCompanions: DishPayload[] = payload?.selectedCompanions || [];
      setSec2Candidates(payload?.candidates || []);
      setSec2SelectedList(savedCompanions);
      setSec2SavedIds(savedCompanions.map((d) => d.dish_id));
    } catch {
      toast.error("Không thể tải dữ liệu gợi ý theo món ăn");
    } finally {
      setSec2Loading(false);
    }
  }, []);

  const sec2LoadedRef = useRef(false);
  const sec3LoadedRef = useRef(false);

  useEffect(() => {
    if ((activeTab === 2 || scrollMode) && !sec2LoadedRef.current) {
      sec2LoadedRef.current = true;
      fetchSection2(null);
    }
  }, [activeTab, scrollMode, fetchSection2]);

  const sec2FilteredDishes = useMemo(() => {
    const q = sec2Search.trim().toLowerCase();
    return allDishes.filter((d) => {
      if (sec2CatId && d.category_id !== Number(sec2CatId)) return false;
      if (q && !d.dish_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allDishes, sec2CatId, sec2Search]);

  useEffect(() => {
    if (!allDishes.length) return;
    if (
      sec2FilteredDishes.length > 0 &&
      sec2DishId &&
      !sec2FilteredDishes.some((d) => d.dish_id === sec2DishId)
    ) {
      const first = sec2FilteredDishes[0];
      setSec2DishId(first.dish_id);
      fetchSection2(first.dish_id);
    }
  }, [sec2FilteredDishes, sec2DishId, allDishes.length, fetchSection2]);

  const sec2SelectedIdsSet = useMemo(
    () => new Set(sec2SelectedList.map((d) => d.dish_id)),
    [sec2SelectedList]
  );

  const sec2IsDirty = useMemo(() => {
    if (sec2SelectedList.length !== sec2SavedIds.length) return true;
    return sec2SelectedList.some((d, i) => d.dish_id !== sec2SavedIds[i]);
  }, [sec2SelectedList, sec2SavedIds]);

  const toggleCompanionItem = (dish: DishPayload) => {
    setSec2SelectedList((prev) => {
      if (prev.some((x) => x.dish_id === dish.dish_id)) {
        return prev.filter((x) => x.dish_id !== dish.dish_id);
      }
      return [...prev, dish];
    });
  };

  const handleSaveSection2 = async () => {
    if (!sec2TargetDish) return;
    setSec2Saving(true);
    try {
      const res = await api.post("/api/admin/basket-analysis/dish-companions", {
        anchor_dish_id: sec2TargetDish.dish_id,
        companion_dish_ids: sec2SelectedList.map((d) => d.dish_id),
      });
      toast.success(res.data?.message || "Đã lưu danh sách gợi ý kết hợp");
      await Promise.all([fetchSection2(sec2TargetDish.dish_id), fetchSection1()]);
    } catch {
      toast.error("Không thể lưu danh sách gợi ý");
    } finally {
      setSec2Saving(false);
    }
  };

  // ─── SECTION 3 FETCH & ACTIONS ─────────────────────────────────────────────
  const fetchSection3 = useCallback(async () => {
    setSec3Loading(true);
    try {
      const res = await api.get("/api/admin/basket-analysis/combo-proposals", {
        params: {
          mode: sec3Mode,
          size: sec3Size,
          categoryId: sec3Mode === "same" && sec3CatId ? Number(sec3CatId) : undefined,
        },
      });
      setSec3Proposals(res.data?.data?.proposals || []);
    } catch {
      toast.error("Không thể tải đề xuất combo tự động");
    } finally {
      setSec3Loading(false);
    }
  }, [sec3Mode, sec3Size, sec3CatId]);

  useEffect(() => {
    if (activeTab === 3 || scrollMode || sec3LoadedRef.current) {
      sec3LoadedRef.current = true;
      fetchSection3();
    }
  }, [activeTab, scrollMode, fetchSection3]);

  const handleSwitchSec3Mode = (nextMode: "multi" | "same") => {
    setSec3Mode(nextMode);
    setSec3CatDropdownOpen(false);
    if (nextMode === "multi") {
      setSec3CatId("");
    }
  };

  useEffect(() => {
    if (!sec3CatDropdownOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (sec3CatDropdownRef.current && !sec3CatDropdownRef.current.contains(e.target as Node)) {
        setSec3CatDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [sec3CatDropdownOpen]);

  // ─── SHARED ACTIONS (CREATE COMBO DRAFT & APPROVE PAIRING) ─────────────────
  const handleCreateComboFromGroup = (item: FrequentItemsetRow) => {
    const missing = item.dishes.filter((d) => !d.dish_price_id);
    if (missing.length > 0) {
      toast.error("Một số món chưa có đơn giá bán lẻ để tạo combo");
      return;
    }
    const draft = {
      combo_name: item.suggestedComboName,
      combo_price: item.suggestedPrice,
      is_active: true,
      category_id: comboCategoryId,
      image_combo: item.primaryDish.image || item.dishes.find((d) => d.image)?.image || null,
      description: `Đề xuất từ phân tích đơn hàng (${formatCount(item.count)} đơn mua chung, Support ${formatPct(item.support)}, Confidence ${formatPct(item.confidence)}, Lift ${item.lift.toFixed(2)}x).`,
      groups: item.dishes.map((d) => ({
        group_name: d.dish_name,
        min_select: 1,
        max_select: 1,
        items: [{ dish_price_id: d.dish_price_id as string, price_extra: 0 }],
      })),
    };
    sessionStorage.setItem("comboDraft", JSON.stringify(draft));
    router.push("/combos");
  };

  const handleQuickApproveFromSection1 = async (item: FrequentItemsetRow) => {
    if (item.isApprovedPairing) {
      setSec2Search("");
      setSec2CatId("");
      setSec2DishId(item.primaryDish.dish_id);
      fetchSection2(item.primaryDish.dish_id);
      handleSelectNavTab(2);
      toast.info(`Đang mở danh sách gợi ý của "${item.primaryDish.dish_name}" tại Mục 2`);
      return;
    }

    setApprovingRowKey(item.key);
    try {
      const dishIds = item.dishes.map((d) => d.dish_id);
      const pct = Math.round(item.confidence * 100);
      const reason =
        pct >= 10
          ? `${pct}% thực khách gọi ${item.primaryDish.dish_name} thường chọn dùng kèm món này`
          : `Món ăn kèm hợp vị khi dùng chung với ${item.primaryDish.dish_name}`;

      await api.post("/api/admin/basket-analysis/approve-pairing", {
        dish_ids: dishIds,
        reason,
      });
      toast.success("Đã lưu vào danh sách gợi ý kết hợp bên trang Khách hàng");

      await Promise.all([
        fetchSection1(),
        sec2TargetDish && dishIds.includes(sec2TargetDish.dish_id)
          ? fetchSection2(sec2TargetDish.dish_id)
          : Promise.resolve(),
      ]);
    } catch {
      toast.error("Không thể lưu gợi ý kết hợp");
    } finally {
      setApprovingRowKey(null);
    }
  };

  // ─── NAVIGATION JUMP / SCROLL SPY ──────────────────────────────────────────
  const handleSelectNavTab = (tab: 1 | 2 | 3) => {
    setActiveTab(tab);
    const mainEl = rootRef.current?.closest("main");
    if (scrollMode) {
      const target = tab === 1 ? sec1Ref.current : tab === 2 ? sec2Ref.current : sec3Ref.current;
      if (target) {
        programmaticScrollUntilRef.current = Date.now() + 650;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } else if (mainEl) {
      mainEl.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleToggleScrollMode = (checked: boolean) => {
    setScrollMode(checked);
    if (checked && activeTab !== 1) {
      requestAnimationFrame(() => {
        const target = activeTab === 2 ? sec2Ref.current : sec3Ref.current;
        if (target) {
          programmaticScrollUntilRef.current = Date.now() + 650;
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
  };

  useEffect(() => {
    if (!scrollMode) return;
    const mainEl = rootRef.current?.closest("main");
    if (!mainEl) return;

    const onScroll = () => {
      if (Date.now() < programmaticScrollUntilRef.current) return;
      const mainTop = mainEl.getBoundingClientRect().top;
      const threshold = mainTop + 160;
      const top2 = sec2Ref.current?.getBoundingClientRect().top ?? Infinity;
      const top3 = sec3Ref.current?.getBoundingClientRect().top ?? Infinity;
      if (top3 <= threshold) setActiveTab(3);
      else if (top2 <= threshold) setActiveTab(2);
      else setActiveTab(1);
    };

    mainEl.addEventListener("scroll", onScroll, { passive: true });
    return () => mainEl.removeEventListener("scroll", onScroll);
  }, [scrollMode]);

  const companionHeaderLabel =
    sec1AppliedSize === 2
      ? "Món ăn 2"
      : sec1AppliedSize === 3
        ? "Món ăn 2 & 3"
        : sec1AppliedSize === 4
          ? "Món ăn 2, 3 & 4"
          : "Món ăn 2 - 5";

  const showStart = sortedSec1Items.length === 0 ? 0 : (sec1Page - 1) * SEC1_PAGE_SIZE + 1;
  const showEnd = Math.min(sortedSec1Items.length, sec1Page * SEC1_PAGE_SIZE);

  return (
    <div ref={rootRef} className="p-4 sm:p-6 space-y-6">
      {/* Header trang */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-dark dark:text-white">
            PHÂN TÍCH VÀ GỢI Ý MÓN KẾT HỢP
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Khai phá luật kết hợp Apriori từ đơn hàng hoàn tất để thiết lập gợi ý ăn kèm và gói combo
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push("/dish-pairings")}
          className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-lg border border-stroke bg-white px-3.5 py-2 text-sm font-medium text-dark transition hover:border-primary hover:text-primary sm:self-auto dark:border-dark-3 dark:bg-gray-dark dark:text-white"
        >
          <ArrowLeft className="size-4" />
          Quay lại Gợi ý kết hợp
        </button>
      </div>

      {/* Thanh chuyển mục 1 - 2 - 3 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stroke bg-white px-4 rounded-t-xl dark:border-dark-3 dark:bg-gray-dark">
        <div className="flex flex-wrap items-center gap-6">
          {[
            { id: 1 as const, label: "1. Phân tích mua cùng nhau" },
            { id: 2 as const, label: "2. Gợi ý theo món ăn" },
            { id: 3 as const, label: "3. Đề xuất combo tự động" },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectNavTab(tab.id)}
                className={`cursor-pointer border-b-2 py-3.5 text-sm font-semibold transition ${
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-gray-500 hover:text-dark dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label className="inline-flex cursor-pointer select-none items-center gap-2 py-2 text-sm text-gray-600 dark:text-gray-300">
          <input
            type="checkbox"
            checked={scrollMode}
            onChange={(e) => handleToggleScrollMode(e.target.checked)}
            className="size-4 cursor-pointer rounded border-gray-300 accent-primary"
          />
          <span>Cuộn dọc</span>
        </label>
      </div>

      {/* PHẦN 1: PHÂN TÍCH MÓN ĂN MUA CÙNG NHAU */}
      {(scrollMode || activeTab === 1) && (
        <section ref={sec1Ref} className="space-y-5">
          {/* Bộ lọc */}
          <div className="rounded-xl border border-stroke bg-white p-5 sm:p-6 dark:border-dark-3 dark:bg-gray-dark">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-stroke pb-4 dark:border-dark-3">
              <div>
                <h2 className="text-base font-bold text-dark dark:text-white">
                  Phân tích món ăn mua cùng nhau
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  Số đơn hoàn tất trong khoảng lọc:{" "}
                  <strong className="text-dark dark:text-white">
                    {formatCount(sec1TotalOrders)} đơn
                  </strong>
                </p>
              </div>

              <button
                type="button"
                onClick={handleResetSection1}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stroke px-3 py-1.5 text-xs font-medium text-gray-600 transition hover:bg-gray-50 dark:border-dark-3 dark:text-gray-300 dark:hover:bg-dark-2"
              >
                <RotateCcw className="size-3.5" />
                Đặt lại
              </button>
            </div>

            <div className="space-y-4">
              {/* Hàng 1: Thời gian */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    Khoảng thời gian nhanh
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { key: "3m", label: "3 tháng" },
                        { key: "6m", label: "6 tháng" },
                        { key: "1y", label: "1 năm" },
                        { key: "2y", label: "2 năm" },
                      ] as const
                    ).map((opt) => {
                      const active = sec1Preset === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => handleSelectPreset(opt.key)}
                          className={`cursor-pointer rounded-lg border py-2 text-xs font-medium transition ${
                            active
                              ? "border-primary bg-primary text-white"
                              : "border-stroke bg-white text-dark hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    Từ ngày - Đến ngày
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="flex items-center gap-2 rounded-lg border border-stroke bg-transparent px-3 py-2 focus-within:border-primary dark:border-dark-3">
                      <span className="text-xs text-gray-400">Từ:</span>
                      <input
                        type="date"
                        value={sec1FromDate}
                        onChange={(e) => {
                          setSec1FromDate(e.target.value);
                          setSec1Preset(null);
                        }}
                        className="w-full bg-transparent text-xs font-medium text-dark outline-none dark:text-white"
                      />
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-stroke bg-transparent px-3 py-2 focus-within:border-primary dark:border-dark-3">
                      <span className="text-xs text-gray-400">Đến:</span>
                      <input
                        type="date"
                        value={sec1ToDate}
                        onChange={(e) => {
                          setSec1ToDate(e.target.value);
                          setSec1Preset(null);
                        }}
                        className="w-full bg-transparent text-xs font-medium text-dark outline-none dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Hàng 2: Danh mục -> Món ăn */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    1. Danh mục món ăn
                  </label>
                  <select
                    value={sec1CatId}
                    onChange={(e) => {
                      setSec1CatId(e.target.value);
                      setSec1DishId("");
                    }}
                    className="w-full cursor-pointer rounded-lg border border-stroke bg-transparent px-3.5 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
                  >
                    <option value="">Tất cả danh mục [1 - 5]</option>
                    {categories.map((c) => (
                      <option key={c.category_id} value={String(c.category_id)}>
                        [{c.category_id}] {c.category_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    2. Món ăn cụ thể
                  </label>
                  <select
                    value={sec1DishId}
                    disabled={!sec1CatId}
                    onChange={(e) => setSec1DishId(e.target.value)}
                    className="w-full cursor-pointer rounded-lg border border-stroke bg-transparent px-3.5 py-2 text-sm text-dark outline-none focus:border-primary disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 dark:border-dark-3 dark:bg-dark-2 dark:text-white dark:disabled:bg-dark-3"
                  >
                    <option value="">
                      {!sec1CatId
                        ? "Chọn danh mục ở mục 1 trước..."
                        : `Tất cả món trong danh mục (${sec1CategoryDishes.length} món)`}
                    </option>
                    {sec1CategoryDishes.map((d) => (
                      <option key={d.dish_id} value={String(d.dish_id)}>
                        {d.dish_name} ({formatCount(d.orderCount)} đơn)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Hàng 3: Số lượng món & Phân loại danh mục */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    Số lượng món trong nhóm
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[2, 3, 4, 5].map((n) => {
                      const active = sec1GroupSize === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setSec1GroupSize(n)}
                          className={`cursor-pointer rounded-lg border py-2 text-xs font-medium transition ${
                            active
                              ? "border-primary bg-primary text-white"
                              : "border-stroke bg-white text-dark hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                          }`}
                        >
                          {n} món
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    Phân loại danh mục
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSec1CatMode("multi")}
                      className={`cursor-pointer rounded-lg border py-2 text-xs font-medium transition ${
                        sec1CatMode === "multi"
                          ? "border-primary bg-primary text-white"
                          : "border-stroke bg-white text-dark hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                      }`}
                    >
                      Đa danh mục
                    </button>
                    <button
                      type="button"
                      onClick={() => setSec1CatMode("same")}
                      className={`cursor-pointer rounded-lg border py-2 text-xs font-medium transition ${
                        sec1CatMode === "same"
                          ? "border-primary bg-primary text-white"
                          : "border-stroke bg-white text-dark hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                      }`}
                    >
                      Cùng danh mục
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => fetchSection1()}
                  disabled={sec1Loading}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60"
                >
                  {sec1Loading && <Loader2 className="size-4 animate-spin" />}
                  Lọc kết quả
                </button>
              </div>
            </div>
          </div>

          {/* Bảng kết quả Phần 1 */}
          <div className="rounded-xl border border-stroke bg-white p-5 sm:p-6 dark:border-dark-3 dark:bg-gray-dark">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-dark dark:text-white">
                  Danh sách nhóm món thường xuất hiện cùng nhau
                </h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Tổng cộng: {sortedSec1Items.length} nhóm kết hợp
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Sắp xếp:</span>
                <select
                  value={sec1SortBy}
                  onChange={(e) => {
                    setSec1SortBy(e.target.value as SortKey);
                    setSec1Page(1);
                  }}
                  className="cursor-pointer rounded-lg border border-stroke bg-transparent px-3 py-1.5 text-xs font-medium text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
                >
                  <option value="lift">Lift giảm dần</option>
                  <option value="confidence">Confidence giảm dần</option>
                  <option value="support">Support giảm dần</option>
                  <option value="count">Số đơn hàng giảm dần</option>
                </select>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-stroke dark:border-dark-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left">
                  <thead className="border-b border-stroke bg-gray-50 text-xs font-semibold uppercase text-gray-600 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300">
                    <tr>
                      <th className="px-4 py-3.5">Món ăn 1</th>
                      <th className="px-4 py-3.5">{companionHeaderLabel}</th>
                      <th className="px-4 py-3.5 text-right">Số đơn</th>
                      <th className="px-4 py-3.5 text-right">Support</th>
                      <th className="px-4 py-3.5 text-right">Confidence</th>
                      <th className="px-4 py-3.5 text-right">Lift</th>
                      <th className="px-4 py-3.5 text-center">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stroke dark:divide-dark-3">
                    {sec1Loading ? (
                      <tr>
                        <td colSpan={7} className="py-14 text-center">
                          <Loader2 className="mx-auto size-6 animate-spin text-primary" />
                        </td>
                      </tr>
                    ) : sec1PageItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-sm text-gray-400">
                          Không có nhóm kết hợp nào khớp với bộ lọc hiện tại.
                        </td>
                      </tr>
                    ) : (
                      sec1PageItems.map((row) => {
                        const isSaving = approvingRowKey === row.key;
                        return (
                          <tr
                            key={row.key}
                            className="hover:bg-gray-50/60 dark:hover:bg-dark-2/40"
                          >
                            <td className="px-4 py-3.5 align-middle">
                              <div className="flex items-center gap-3">
                                <DishThumb
                                  image={row.primaryDish.image}
                                  name={row.primaryDish.dish_name}
                                  sizeClass="size-10"
                                />
                                <div>
                                  <p className="text-sm font-medium text-dark dark:text-white">
                                    {row.primaryDish.dish_name}
                                  </p>
                                  <p className="text-xs text-gray-500">
                                    [{row.primaryDish.category_id}] {row.primaryDish.category_name}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5 align-middle">
                              <div className="space-y-2">
                                {row.companionDishes.map((comp) => (
                                  <div key={comp.dish_id} className="flex items-center gap-2.5">
                                    <DishThumb
                                      image={comp.image}
                                      name={comp.dish_name}
                                      sizeClass="size-8"
                                    />
                                    <div>
                                      <p className="text-xs font-medium text-dark dark:text-white">
                                        {comp.dish_name}
                                      </p>
                                      <p className="text-[11px] text-gray-500">
                                        [{comp.category_id}] {comp.category_name}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-right align-middle tabular-nums text-sm font-semibold text-dark dark:text-white">
                              {formatCount(row.count)}
                            </td>

                            <td className="px-4 py-3.5 text-right align-middle tabular-nums text-sm text-gray-700 dark:text-gray-300">
                              {formatPct(row.support)}
                            </td>

                            <td className="px-4 py-3.5 text-right align-middle tabular-nums text-sm font-medium text-emerald-700 dark:text-emerald-400">
                              {formatPct(row.confidence)}
                            </td>

                            <td className="px-4 py-3.5 text-right align-middle tabular-nums text-sm font-semibold text-primary">
                              {row.lift.toFixed(2)}x
                            </td>

                            <td className="px-4 py-3.5 align-middle">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCreateComboFromGroup(row)}
                                  className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white transition hover:bg-opacity-90"
                                >
                                  Tạo combo
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleQuickApproveFromSection1(row)}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                                    row.isApprovedPairing
                                      ? "border-emerald-300 bg-emerald-50/70 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
                                      : "border-stroke bg-white text-dark hover:border-primary hover:text-primary dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                                  }`}
                                >
                                  {isSaving ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : row.isApprovedPairing ? (
                                    <Check className="size-3.5" />
                                  ) : null}
                                  {row.isApprovedPairing ? "Đã lưu gợi ý" : "Gợi ý kết hợp"}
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

            {/* Phân trang Phần 1 */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-gray-500">
                Hiển thị {showStart} - {showEnd} / {sortedSec1Items.length} nhóm
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={sec1Page <= 1}
                  onClick={() => setSec1Page((p) => Math.max(1, p - 1))}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-stroke bg-white text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300"
                >
                  <ChevronLeft className="size-4" />
                </button>
                {Array.from({ length: Math.min(5, sec1TotalPages) }, (_, idx) => {
                  const startPage = Math.max(
                    1,
                    Math.min(sec1Page - 2, Math.max(1, sec1TotalPages - 4))
                  );
                  const pageNum = startPage + idx;
                  const active = pageNum === sec1Page;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setSec1Page(pageNum)}
                      className={`flex size-8 cursor-pointer items-center justify-center rounded-lg text-xs font-medium transition ${
                        active
                          ? "bg-primary text-white"
                          : "border border-stroke bg-white text-gray-600 hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300"
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={sec1Page >= sec1TotalPages}
                  onClick={() => setSec1Page((p) => Math.min(sec1TotalPages, p + 1))}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-stroke bg-white text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* PHẦN 2: GỢI Ý MÓN ĂN KẾT HỢP THEO MÓN ĂN */}
      {(scrollMode || activeTab === 2) && (
        <section ref={sec2Ref} className="space-y-5">
          <div className="rounded-xl border border-stroke bg-white p-5 sm:p-6 dark:border-dark-3 dark:bg-gray-dark">
            <div className="mb-4 border-b border-stroke pb-3.5 dark:border-dark-3">
              <h2 className="text-base font-bold text-dark dark:text-white">
                Gợi ý món ăn kết hợp theo món
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                Chọn một món ăn để xem các món thường gọi kèm và lưu danh sách gợi ý hiển thị bên trang Khách hàng
              </p>
            </div>

            {/* Bộ chọn món */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                  Tìm kiếm tên món
                </label>
                <div className="flex items-center gap-2 rounded-lg border border-stroke bg-transparent px-3 py-2 focus-within:border-primary dark:border-dark-3">
                  <Search className="size-4 text-gray-400" />
                  <input
                    type="text"
                    value={sec2Search}
                    onChange={(e) => setSec2Search(e.target.value)}
                    placeholder="Nhập tên món ăn..."
                    className="w-full bg-transparent text-sm text-dark outline-none placeholder:text-gray-400 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                  1. Lọc danh mục
                </label>
                <select
                  value={sec2CatId}
                  onChange={(e) => setSec2CatId(e.target.value)}
                  className="w-full cursor-pointer rounded-lg border border-stroke bg-transparent px-3.5 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
                >
                  <option value="">Tất cả danh mục [1 - 5]</option>
                  {categories.map((c) => (
                    <option key={c.category_id} value={String(c.category_id)}>
                      [{c.category_id}] {c.category_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">
                  2. Món ăn phân tích
                </label>
                <select
                  value={sec2DishId ? String(sec2DishId) : ""}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    if (nextId) {
                      setSec2DishId(nextId);
                      fetchSection2(nextId);
                    }
                  }}
                  className="w-full cursor-pointer rounded-lg border border-stroke bg-transparent px-3.5 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
                >
                  {sec2FilteredDishes.length === 0 ? (
                    <option value="">Không có món phù hợp</option>
                  ) : (
                    sec2FilteredDishes.map((d) => (
                      <option key={d.dish_id} value={String(d.dish_id)}>
                        [{d.category_name}] {d.dish_name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* Thông tin món đang chọn */}
            {sec2TargetDish && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-stroke bg-gray-50/70 px-4 py-3.5 dark:border-dark-3 dark:bg-dark-2/50">
                <div className="flex items-center gap-3.5">
                  <DishThumb
                    image={sec2TargetDish.image}
                    name={sec2TargetDish.dish_name}
                    sizeClass="size-12"
                  />
                  <div>
                    <p className="text-xs text-gray-500">
                      Danh mục: {sec2TargetDish.category_name}
                    </p>
                    <h3 className="text-base font-bold text-dark dark:text-white">
                      {sec2TargetDish.dish_name}
                    </h3>
                    <p className="text-xs font-semibold text-primary">
                      {formatPrice(sec2TargetDish.unitPrice)}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs text-gray-500">Số đơn chứa món này</p>
                  <p className="mt-0.5 text-sm font-bold text-dark dark:text-white">
                    {formatCount(sec2TargetDish.orderCount)} đơn ({formatPct(sec2TargetDish.support)})
                  </p>
                </div>
              </div>
            )}

            {/* 2 cột: Bảng ứng viên bên trái - Danh sách đã chọn bên phải */}
            <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-dark dark:text-white">
                    Các món có thể kết hợp
                  </h4>
                  <span className="text-xs text-gray-500">
                    Hiển thị tối đa 12 món có tương quan cao nhất
                  </span>
                </div>

                <div className="overflow-hidden rounded-lg border border-stroke dark:border-dark-3">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left">
                      <thead className="border-b border-stroke bg-gray-50 text-xs font-semibold uppercase text-gray-600 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300">
                        <tr>
                          <th className="px-4 py-3">Tên món ăn</th>
                          <th className="px-3 py-3 text-right">Số đơn</th>
                          <th className="px-3 py-3 text-right">Support</th>
                          <th className="px-3 py-3 text-right">Confidence</th>
                          <th className="px-3 py-3 text-right">Lift</th>
                          <th className="px-4 py-3 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stroke dark:divide-dark-3">
                        {sec2Loading ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center">
                              <Loader2 className="mx-auto size-5 animate-spin text-primary" />
                            </td>
                          </tr>
                        ) : sec2Candidates.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-xs text-gray-400">
                              Chưa có món kết hợp phù hợp cho món này.
                            </td>
                          </tr>
                        ) : (
                          sec2Candidates.slice(0, 12).map((cand) => {
                            const isAdded = sec2SelectedIdsSet.has(cand.dish_id);
                            return (
                              <tr
                                key={cand.dish_id}
                                className="hover:bg-gray-50/60 dark:hover:bg-dark-2/40"
                              >
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    <DishThumb
                                      image={cand.image}
                                      name={cand.dish_name}
                                      sizeClass="size-9"
                                    />
                                    <div>
                                      <p className="text-xs font-medium text-dark dark:text-white">
                                        {cand.dish_name}
                                      </p>
                                      <p className="text-[11px] text-gray-500">
                                        {cand.category_name} - {formatPrice(cand.unitPrice)}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right tabular-nums text-xs font-semibold text-dark dark:text-white">
                                  {formatCount(cand.count)}
                                </td>
                                <td className="px-3 py-3 text-right tabular-nums text-xs text-gray-600 dark:text-gray-300">
                                  {formatPct(cand.support)}
                                </td>
                                <td className="px-3 py-3 text-right tabular-nums text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                  {formatPct(cand.confidence)}
                                </td>
                                <td className="px-3 py-3 text-right tabular-nums text-xs font-semibold text-primary">
                                  {cand.lift.toFixed(2)}x
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => toggleCompanionItem(cand)}
                                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                      isAdded
                                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                        : "border border-stroke bg-white text-dark hover:border-primary hover:text-primary dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                                    }`}
                                  >
                                    {isAdded ? (
                                      <>
                                        <Check className="size-3.5" />
                                        <span>Đã thêm</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="size-3.5" />
                                        <span>Thêm vào gợi ý</span>
                                      </>
                                    )}
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Cột phải: Danh sách gợi ý đã chọn */}
              <div className="xl:col-span-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-dark dark:text-white">
                    Danh sách gợi ý đã chọn
                  </h4>
                  <span className="text-xs text-gray-500">
                    {sec2SelectedList.length} món{sec2IsDirty ? " (Chưa lưu)" : ""}
                  </span>
                </div>

                <div className="flex min-h-[400px] flex-col justify-between rounded-lg border border-stroke p-4 dark:border-dark-3">
                  <div className="space-y-2">
                    {sec2SelectedList.length === 0 ? (
                      <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-stroke px-4 text-center text-xs text-gray-400 dark:border-dark-3">
                        Chưa chọn món gợi ý nào. Bấm &ldquo;Thêm vào gợi ý&rdquo; ở bảng bên trái để thiết lập.
                      </div>
                    ) : (
                      sec2SelectedList.map((item, idx) => (
                        <div
                          key={item.dish_id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-stroke bg-gray-50/50 px-3 py-2 dark:border-dark-3 dark:bg-dark-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-5 text-xs font-medium text-gray-400">
                              #{idx + 1}
                            </span>
                            <DishThumb
                              image={item.image}
                              name={item.dish_name}
                              sizeClass="size-9"
                            />
                            <div>
                              <p className="text-xs font-medium text-dark dark:text-white">
                                {item.dish_name}
                              </p>
                              <p className="text-[11px] text-gray-500">{item.category_name}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSec2SelectedList((prev) =>
                                prev.filter((x) => x.dish_id !== item.dish_id)
                              )
                            }
                            title="Gỡ khỏi danh sách"
                            className="cursor-pointer rounded p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="mt-4 space-y-2 border-t border-stroke pt-3.5 dark:border-dark-3">
                    <button
                      type="button"
                      disabled={sec2Saving || !sec2TargetDish}
                      onClick={handleSaveSection2}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60"
                    >
                      {sec2Saving ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Check className="size-4" />
                      )}
                      Lưu danh sách gợi ý
                    </button>
                    <button
                      type="button"
                      disabled={sec2SelectedList.length === 0}
                      onClick={() => {
                        setSec2SelectedList([]);
                        toast.info(
                          "Đã xóa tạm danh sách chọn — nhấn 'Lưu danh sách gợi ý' để áp dụng"
                        );
                      }}
                      className="w-full cursor-pointer rounded-lg border border-stroke py-2 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-dark-3 dark:text-gray-300 dark:hover:bg-dark-2"
                    >
                      Xóa danh sách đã chọn
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* PHẦN 3: ĐỀ XUẤT COMBO TỪ DỮ LIỆU ĐƠN HÀNG */}
      {(scrollMode || activeTab === 3) && (
        <section ref={sec3Ref} className="space-y-5">
          <div className="rounded-xl border border-stroke bg-white p-5 sm:p-6 dark:border-dark-3 dark:bg-gray-dark">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-dark dark:text-white">
                  Đề xuất combo từ dữ liệu đơn hàng
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  Các tổ hợp món được khách đặt chung thường xuyên và chưa mở bán thành gói combo cố định
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSec3Collapsed((v) => !v)}
                title={sec3Collapsed ? "Mở rộng" : "Thu gọn"}
                className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-stroke text-gray-600 transition hover:bg-gray-50 dark:border-dark-3 dark:text-gray-300 dark:hover:bg-dark-2"
              >
                {sec3Collapsed ? <Plus className="size-4" /> : <Minus className="size-4" />}
              </button>
            </div>

            {!sec3Collapsed && (
              <div className="mt-4 space-y-5">
                {/* Thanh chế độ Combo & Phân vùng */}
                <div className="border-t border-stroke pt-4 dark:border-dark-3">
                  <div className="flex flex-wrap gap-6 border-b border-stroke dark:border-dark-3">
                    <button
                      type="button"
                      onClick={() => handleSwitchSec3Mode("multi")}
                      className={`cursor-pointer border-b-2 pb-3 text-sm font-semibold transition ${
                        sec3Mode === "multi"
                          ? "border-primary text-primary"
                          : "border-transparent text-gray-500 hover:text-dark dark:text-gray-400 dark:hover:text-white"
                      }`}
                    >
                      Combo đa dạng danh mục
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchSec3Mode("same")}
                      className={`cursor-pointer border-b-2 pb-3 text-sm font-semibold transition ${
                        sec3Mode === "same"
                          ? "border-primary text-primary"
                          : "border-transparent text-gray-500 hover:text-dark dark:text-gray-400 dark:hover:text-white"
                      }`}
                    >
                      Combo cùng danh mục
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mr-1 text-xs font-medium text-gray-500">Số món:</span>
                      {[2, 3, 4, 5].map((sz) => {
                        const active = sec3Size === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setSec3Size(sz)}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                              active
                                ? "bg-primary text-white"
                                : "border border-stroke bg-white text-dark hover:bg-gray-50 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                            }`}
                          >
                            <Plus className="size-3.5" />
                            <span>{sz} món kết hợp</span>
                          </button>
                        );
                      })}
                    </div>

                    {sec3Mode === "same" && (
                      <div ref={sec3CatDropdownRef} className="relative flex items-center gap-2">
                        <span className="text-xs text-gray-500">Lọc danh mục:</span>
                        <button
                          type="button"
                          onClick={() => setSec3CatDropdownOpen((v) => !v)}
                          className="inline-flex min-w-[205px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-stroke bg-white px-3 py-1.5 text-xs font-medium text-dark transition hover:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
                        >
                          <span>
                            {sec3CatId
                              ? (() => {
                                  const found = categories.find(
                                    (c) => String(c.category_id) === sec3CatId
                                  );
                                  return found
                                    ? `[${found.category_id}] ${found.category_name}`
                                    : "Tất cả danh mục [1 - 5]";
                                })()
                              : "Tất cả danh mục [1 - 5]"}
                          </span>
                          <ChevronDown
                            className={`size-4 text-gray-400 transition-transform ${
                              sec3CatDropdownOpen ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {sec3CatDropdownOpen && (
                          <div className="absolute right-0 top-full z-30 mt-1.5 w-[215px] rounded-lg border border-stroke bg-white p-1 shadow-md dark:border-dark-3 dark:bg-gray-dark">
                            <button
                              type="button"
                              onClick={() => {
                                setSec3CatId("");
                                setSec3CatDropdownOpen(false);
                              }}
                              className={`flex w-full cursor-pointer items-center rounded-md px-3 py-2 text-left text-xs font-medium transition ${
                                sec3CatId === ""
                                  ? "bg-primary text-white"
                                  : "text-dark hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-dark-2"
                              }`}
                            >
                              Tất cả danh mục [1 - 5]
                            </button>
                            {categories.map((c) => {
                              const val = String(c.category_id);
                              const selected = sec3CatId === val;
                              return (
                                <button
                                  key={c.category_id}
                                  type="button"
                                  onClick={() => {
                                    setSec3CatId(val);
                                    setSec3CatDropdownOpen(false);
                                  }}
                                  className={`mt-0.5 flex w-full cursor-pointer items-center rounded-md px-3 py-2 text-left text-xs font-medium transition ${
                                    selected
                                      ? "bg-primary text-white"
                                      : "text-dark hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-dark-2"
                                  }`}
                                >
                                  [{c.category_id}] {c.category_name}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Danh sách thẻ đề xuất Combo */}
                {sec3Loading ? (
                  <div className="flex justify-center py-14">
                    <Loader2 className="size-6 animate-spin text-primary" />
                  </div>
                ) : sec3Proposals.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-stroke py-12 text-center text-sm text-gray-400 dark:border-dark-3">
                    Chưa có tổ hợp đề xuất combo phù hợp cho phân vùng này.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {sec3Proposals.map((card) => (
                      <div
                        key={card.key}
                        className="flex flex-col justify-between rounded-xl border border-stroke bg-white p-4 transition hover:border-gray-300 dark:border-dark-3 dark:bg-dark-2/40"
                      >
                        <div className="space-y-2">
                          {card.dishes.map((dish, dIdx) => (
                            <div
                              key={dish.dish_id}
                              className="flex items-center gap-2.5 rounded-lg border border-stroke bg-gray-50/50 px-3 py-2 dark:border-dark-3 dark:bg-dark-2"
                            >
                              <span className="shrink-0 text-xs text-gray-500">
                                Món {dIdx + 1}:
                              </span>
                              <DishThumb
                                image={dish.image}
                                name={dish.dish_name}
                                sizeClass="size-8"
                              />
                              <p className="line-clamp-1 text-xs font-medium text-dark dark:text-white">
                                {dish.dish_name}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="mt-4">
                          <div className="grid grid-cols-2 gap-y-2 sm:grid-cols-4 sm:divide-x divide-stroke rounded-lg border border-stroke bg-gray-50/40 py-2.5 text-center dark:divide-dark-3 dark:border-dark-3 dark:bg-dark-2">
                            <div>
                              <p className="text-[10px] uppercase text-gray-500">Số đơn</p>
                              <p className="mt-0.5 tabular-nums text-xs font-bold text-dark dark:text-white">
                                {formatCount(card.count)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase text-gray-500">Support</p>
                              <p className="mt-0.5 tabular-nums text-xs font-semibold text-dark dark:text-white">
                                {formatPct(card.support)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase text-gray-500">Confidence</p>
                              <p className="mt-0.5 tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                {formatPct(card.confidence)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase text-gray-500">Lift</p>
                              <p className="mt-0.5 tabular-nums text-xs font-bold text-primary">
                                {card.lift.toFixed(2)}x
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCreateComboFromGroup(card)}
                            className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary py-2.5 text-xs font-medium text-white transition hover:bg-opacity-90"
                          >
                            <Plus className="size-3.5" />
                            Tạo combo mới
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
