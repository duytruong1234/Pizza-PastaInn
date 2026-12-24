import prisma from '../lib/prisma';

/**
 * THUẬT TOÁN KHAI PHÁ LUẬT KẾT HỢP APRIORI (Association Rule Mining)
 * Cơ sở lý thuyết:
 *   - Agrawal, Imieliński & Swami (1993), ACM SIGMOD
 *   - Agrawal & Srikant (1994), VLDB — Thuật toán Apriori cắt tỉa theo tính chất đóng xuống
 *   - Brin, Motwani, Ullman & Tsur (1997), ACM SIGMOD — Độ đo Lift
 *
 * Quy ước giỏ giao dịch (Transaction T):
 *   - 1 giao dịch = 1 đơn hàng hợp lệ (order_status <> 'cancelled'), chỉ xét các MÓN LẺ (combo_id IS NULL).
 *   - Bánh Pizza Nửa-Nửa (order_item_half) được tách thành 2 món thành phần trong giỏ.
 *   - Khử trùng (order_id, dish_id) để mỗi món xuất hiện tối đa 1 lần / hóa đơn (nhị phân 0/1).
 *
 * Ba độ đo chuẩn cho luật kết hợp X => Y trên tổng N giao dịch:
 *   1. Support(X ∪ Y)    = count(X ∪ Y) / N
 *   2. Confidence(X => Y) = count(X ∪ Y) / count(X)
 *   3. Lift(X => Y)       = Confidence(X => Y) / Support(Y) = [count(X ∪ Y) * N] / [count(X) * count(Y)]
 *      Chỉ giữ các luật có mối tương quan dương thực sự: Lift(X => Y) > 1.
 */

const EXCLUDED_DISH_IDS = [62, 63, 64, 65];
const MAIN_ROLES = new Set(['pizza', 'spaghetti', 'gratin']);

// Giả định dùng cho ước tính doanh thu khi thiết lập gói Combo ưu đãi từ tập phổ biến Apriori
const COMBO_ASSUMPTIONS = {
  pairDiscount: 0.1, // Giảm 10% với combo 2 món
  tripleDiscount: 0.12, // Giảm 12% với combo 3 món
  conversionRate: 0.1, // 10% đơn chỉ gọi một phần của bộ món sẽ nâng lên combo
  cannibalizationRate: 0.6, // 60% đơn vốn đã gọi đủ bộ món sẽ chuyển sang giá combo
};

type DishRole = 'pizza' | 'spaghetti' | 'gratin' | 'side' | 'drink';

interface DishMeta {
  dish_id: number;
  code: string;
  dish_name: string;
  ingredient: string;
  image: string | null;
  category_id: number | null;
  category_name: string;
  role: DishRole;
  dish_type: string;
  unitPrice: number;
  dish_price_id: string | null;
  prices: {
    dish_price_id: string;
    size_id: number | null;
    crust_id: number | null;
    size_name: string;
    crust_name: string;
    dish_price: number;
  }[];
}

export interface CoOccurrenceParams {
  year?: number;
  minCoOrders?: number; // Ngưỡng số đơn đồng xuất hiện tối thiểu (min_sup_count)
  minAttachRate?: number; // Ngưỡng độ tin cậy tối thiểu min_conf (0..1)
  minLift?: number; // Ngưỡng độ nâng tối thiểu (mặc định 1.0 — bắt buộc Lift > 1)
}

interface SummaryStep {
  step: number;
  title: string;
  fromLabel: string;
  fromValue: number;
  toLabel: string;
  toValue: number;
  desc: string;
}

export interface CoPurchasedRelation {
  antecedent: number[];
  consequent: number;
  count: number;
  support: number; // Support(X ∪ Y)
  confidence: number; // Confidence(X => Y)
  supportY: number; // Support(Y)
  lift: number; // Lift(X => Y) = Confidence(X => Y) / Support(Y)
  // Alias tương thích giao diện
  orderShare: number;
  attachRate: number;
}

interface CoOccurrenceResult {
  year: number | null;
  totalOrders: number;
  minCoOrders: number;
  minSupport: number;
  minAttachRate: number;
  minLift: number;
  frequentItemsL1Count: number;
  aprioriCandidatePairsCount: number;
  aprioriCandidateTriplesCount: number;
  itemCounts: Map<number, number>;
  pairCounts: Map<string, number>;
  qualifiedPairs: Map<string, number>;
  qualifiedTriples: Map<string, number>;
  steps: SummaryStep[];
  relations: CoPurchasedRelation[];
  dishMeta: Map<number, DishMeta>;
  computedAt: string;
}

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const tripleKey = (ids: number[]) => [...ids].sort((x, y) => x - y).join('-');
const sortedSetKey = (ids: number[]) => [...new Set(ids)].sort((x, y) => x - y).join('-');
const round = (v: number, d = 4) => Number(v.toFixed(d));
const formatDishCode = (id: number) => `MA${String(id).padStart(3, '0')}`;

const roleFromCategory = (name: string): DishRole => {
  const cat = name.toLowerCase();
  if (cat.includes('pizza')) return 'pizza';
  if (cat.includes('spaghetti')) return 'spaghetti';
  if (cat.includes('gratin') || cat.includes('risotto') || cat.includes('forno')) return 'gratin';
  if (cat.includes('drink') || cat.includes('uống')) return 'drink';
  return 'side';
};

const buildCustomerFriendlyReason = (antNames: string[], confidence: number): string => {
  const pct = Math.round(confidence * 100);
  if (antNames.length > 0 && pct >= 10) {
    return `${pct}% thực khách gọi ${antNames.join(' + ')} thường chọn dùng kèm món này`;
  }
  if (antNames.length > 0) {
    return `Món ăn kèm hợp vị khi dùng chung với ${antNames.join(' + ')}`;
  }
  return 'Món ăn kèm hợp vị được nhiều thực khách lựa chọn';
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: CoOccurrenceResult }>();
const inFlightCoOccurrence = new Map<string, Promise<CoOccurrenceResult>>();

interface RangeCountsCacheEntry {
  totalOrders: number;
  countsByK: Record<number, Map<string, number>>;
  dishMeta: Map<number, DishMeta>;
}
const rangeCache = new Map<string, { at: number; value: RangeCountsCacheEntry }>();
const inFlightRange = new Map<string, Promise<RangeCountsCacheEntry>>();

export class BasketAnalysisService {
  static clearCache() {
    cache.clear();
    rangeCache.clear();
  }

  /** Thông tin món lẻ đang kinh doanh (mã, danh mục, đơn giá đại diện) */
  private static async loadDishMeta(): Promise<Map<number, DishMeta>> {
    const dishes = await prisma.dish.findMany({
      where: { dish_status: true, dish_id: { notIn: EXCLUDED_DISH_IDS } },
      include: { category: true, prices: { include: { size: true, crust: true } } },
      orderBy: { dish_id: 'asc' },
    });
    const map = new Map<number, DishMeta>();
    for (const d of dishes) {
      const catName = d.category?.category_name || 'Khác';
      const sortedValidPrices = [...d.prices]
        .filter((p) => (p.dish_price || 0) > 0)
        .sort((a, b) => Number(a.dish_price) - Number(b.dish_price));
      const rep =
        sortedValidPrices.find((p) => (p.size?.size_name || '').toLowerCase() === 'regular') ||
        sortedValidPrices[0] ||
        null;
      map.set(d.dish_id, {
        dish_id: d.dish_id,
        code: formatDishCode(d.dish_id),
        dish_name: d.dish_name,
        ingredient: d.ingredient || '',
        image: d.image || null,
        category_id: d.category_id,
        category_name: catName,
        role: roleFromCategory(catName),
        dish_type: d.dish_type || 'man',
        unitPrice: rep?.dish_price || 0,
        dish_price_id: rep?.dish_price_id || null,
        prices: sortedValidPrices.map((p) => ({
          dish_price_id: p.dish_price_id,
          size_id: p.size_id ?? null,
          crust_id: p.crust_id ?? null,
          size_name: p.size?.size_name || '',
          crust_name: p.crust?.crust_name || '',
          dish_price: Number(p.dish_price),
        })),
      });
    }
    return map;
  }

  /**
   * Đọc toàn bộ giỏ giao dịch món lẻ từ CSDL:
   * - Không lấy dòng thuộc combo (combo_id IS NULL)
   * - Gộp cả 2 nửa của pizza nửa-nửa (order_item_half)
   * - Khử trùng (order_id, dish_id) để mỗi món chỉ tính 1 lần / đơn
   */
  private static async loadTransactions(year?: number): Promise<number[][]> {
    const validYear =
      typeof year === 'number' && Number.isInteger(year) && year >= 2000 && year <= 2100
        ? year
        : undefined;
    const yearFilter = validYear
      ? `AND o.created_at >= '${validYear}-01-01 00:00:00+07'::timestamptz AND o.created_at < '${validYear + 1}-01-01 00:00:00+07'::timestamptz`
      : '';
    const rows = await prisma.$queryRawUnsafe<Array<{ order_id: number; dish_id: number }>>(`
      SELECT DISTINCT order_id, dish_id FROM (
        SELECT o.order_id, dp.dish_id
        FROM orders o
        JOIN order_items oi ON oi.order_id = o.order_id
        JOIN dish_prices dp ON dp.dish_price_id = oi.dish_price_id
        WHERE o.order_status = 'completed'
          AND oi.combo_id IS NULL
          AND COALESCE(oi.is_half_half, false) = false
          AND dp.dish_id IS NOT NULL
          ${yearFilter}
        UNION ALL
        SELECT o.order_id, h.dish_id
        FROM orders o
        JOIN order_items oi ON oi.order_id = o.order_id
        JOIN order_item_half h ON h.order_item_id = oi.order_item_id
        WHERE o.order_status = 'completed'
          AND oi.combo_id IS NULL
          AND h.dish_id IS NOT NULL
          ${yearFilter}
      ) x
      WHERE x.dish_id NOT IN (${EXCLUDED_DISH_IDS.join(',')})
      ORDER BY x.order_id
    `);

    const transactions: number[][] = [];
    let currentId: number | null = null;
    let current: number[] = [];
    for (const r of rows) {
      const oid = Number(r.order_id);
      if (oid !== currentId) {
        if (current.length) transactions.push(current.sort((a, b) => a - b));
        currentId = oid;
        current = [];
      }
      current.push(Number(r.dish_id));
    }
    if (current.length) transactions.push(current.sort((a, b) => a - b));
    return transactions;
  }

  /** Đọc danh sách các nhóm dish_pairings đã được Admin phê duyệt */
  private static async loadApprovedPairings() {
    const pairings = await prisma.dishPairing.findMany({
      include: {
        items: {
          select: { dish_id: true },
        },
      },
      orderBy: { pairing_id: 'desc' },
    });

    return pairings.map((p) => {
      const dishIds = [...new Set(p.items.map((it) => it.dish_id))].sort((a, b) => a - b);
      return {
        pairing_id: p.pairing_id,
        reason: p.reason || '',
        dishIds,
        setKey: dishIds.join('-'),
      };
    });
  }

  /**
   * Thực thi Thuật toán Apriori theo từng mức (Level-wise Pruning: L1 -> C2 -> L2 -> C3 -> L3)
   * và sinh tập luật kết hợp X => Y thỏa ngưỡng Support, Confidence và Lift > minLift.
   */
  static async computeCoOccurrence(params: CoOccurrenceParams = {}): Promise<CoOccurrenceResult> {
    const minAttachRate = params.minAttachRate ?? 0.1;
    const minLift = params.minLift ?? 1.0;
    const rawMinOrders = params.minCoOrders;
    const cacheKey = JSON.stringify({
      y: params.year ?? null,
      minCoOrders: rawMinOrders ?? 'auto',
      minAttachRate,
      minLift,
    });
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

    const pending = inFlightCoOccurrence.get(cacheKey);
    if (pending) return pending;

    const job = this.computeCoOccurrenceInternal(params, cacheKey).finally(() => {
      inFlightCoOccurrence.delete(cacheKey);
    });
    inFlightCoOccurrence.set(cacheKey, job);
    return job;
  }

  private static async computeCoOccurrenceInternal(
    params: CoOccurrenceParams,
    cacheKey: string
  ): Promise<CoOccurrenceResult> {
    const minAttachRate = params.minAttachRate ?? 0.1;
    const minLift = params.minLift ?? 1.0;
    const rawMinOrders = params.minCoOrders;

    const [dishMeta, transactions] = await Promise.all([
      this.loadDishMeta(),
      this.loadTransactions(params.year),
    ]);
    const N = transactions.length;
    const minCoOrders =
      rawMinOrders !== undefined && rawMinOrders > 0
        ? Math.round(rawMinOrders)
        : Math.max(2, Math.ceil(0.003 * N));
    const minSupport = N > 0 ? round(minCoOrders / N, 6) : 0;

    // ── PHA 1 (C1 -> L1): Quét giao dịch đếm tần suất 1-itemset và lọc tập phổ biến L1 ──
    const itemCounts = new Map<number, number>();
    for (const t of transactions) {
      for (const id of t) {
        itemCounts.set(id, (itemCounts.get(id) || 0) + 1);
      }
    }
    const frequentL1 = new Set<number>();
    for (const [id, count] of itemCounts) {
      if (count >= minCoOrders) {
        frequentL1.add(id);
      }
    }

    // ── PHA 2 (C2 -> L2): Đếm cặp 2 món & cắt tỉa Apriori từ các phần tử thuộc L1 ──
    // Lưu pairCounts đầy đủ phục vụ hiển thị Ma trận 2 chiều, đồng thời lọc L2 từ ứng viên C2 (a, b ∈ L1)
    const pairCounts = new Map<string, number>();
    const aprioriC2Keys = new Set<string>();
    for (const t of transactions) {
      for (let i = 0; i < t.length; i++) {
        const a = t[i];
        const aInL1 = frequentL1.has(a);
        for (let j = i + 1; j < t.length; j++) {
          const b = t[j];
          const pk = `${a}-${b}`;
          pairCounts.set(pk, (pairCounts.get(pk) || 0) + 1);
          if (aInL1 && frequentL1.has(b)) {
            aprioriC2Keys.add(pk);
          }
        }
      }
    }

    const qualifiedPairs = new Map<string, number>(); // Tập phổ biến L2
    for (const pk of aprioriC2Keys) {
      const c = pairCounts.get(pk) || 0;
      if (c >= minCoOrders) {
        qualifiedPairs.set(pk, c);
      }
    }

    // ── PHA 3 (C3 -> L3): Cắt tỉa Apriori Downward-Closure cho bộ 3 món ──
    // Một bộ ba {a, b, c} chỉ được đưa vào C3 khi CẢ 3 tập con 2 phần tử {a,b}, {a,c}, {b,c} đều thuộc L2!
    const tripleCounts = new Map<string, number>();
    for (const t of transactions) {
      if (t.length < 3 || t.length > 12) continue;
      // Chỉ giữ các món trong đơn thuộc L1
      const freqItems = t.filter((id) => frequentL1.has(id));
      if (freqItems.length < 3) continue;

      for (let i = 0; i < freqItems.length; i++) {
        const a = freqItems[i];
        for (let j = i + 1; j < freqItems.length; j++) {
          const b = freqItems[j];
          if (!qualifiedPairs.has(`${a}-${b}`)) continue; // Cắt tỉa sớm ngay nếu (a, b) ∉ L2
          for (let k = j + 1; k < freqItems.length; k++) {
            const c = freqItems[k];
            // Kiểm tra tính chất đóng xuống Apriori: (a, c) ∈ L2 và (b, c) ∈ L2
            if (!qualifiedPairs.has(`${a}-${c}`) || !qualifiedPairs.has(`${b}-${c}`)) continue;
            const tk = `${a}-${b}-${c}`;
            tripleCounts.set(tk, (tripleCounts.get(tk) || 0) + 1);
          }
        }
      }
    }

    const qualifiedTriples = new Map<string, number>(); // Tập phổ biến L3
    for (const [tk, c] of tripleCounts) {
      if (c >= minCoOrders) {
        qualifiedTriples.set(tk, c);
      }
    }

    // ── PHA 4: Sinh luật kết hợp X => Y từ L2, L3 và lọc theo Confidence & Lift ──
    const relations: CoPurchasedRelation[] = [];
    let candidateDirections = 0;

    const evaluateRule = (
      antecedent: number[],
      consequent: number,
      coCount: number,
      antCount: number
    ) => {
      const consCount = itemCounts.get(consequent) || 0;
      if (N <= 0 || antCount <= 0 || consCount <= 0) return;
      candidateDirections++;

      const support = coCount / N;
      const confidence = coCount / antCount;
      const supportY = consCount / N;
      const lift = confidence / supportY;

      // Luật hợp lệ phải đạt ngưỡng Confidence tối thiểu VÀ có độ nâng dương thực chất (Lift > minLift)
      const passesLift = minLift <= 1 ? lift > 1.0001 : lift >= minLift;
      if (confidence >= minAttachRate && passesLift) {
        const rSupport = round(support);
        const rConf = round(confidence);
        relations.push({
          antecedent,
          consequent,
          count: coCount,
          support: rSupport,
          confidence: rConf,
          supportY: round(supportY),
          lift: round(lift, 2),
          orderShare: rSupport,
          attachRate: rConf,
        });
      }
    };

    for (const [k, c] of qualifiedPairs) {
      const [a, b] = k.split('-').map(Number);
      evaluateRule([a], b, c, itemCounts.get(a) || 0);
      evaluateRule([b], a, c, itemCounts.get(b) || 0);
    }
    for (const [k, c] of qualifiedTriples) {
      const ids = k.split('-').map(Number);
      for (let i = 0; i < 3; i++) {
        const cons = ids[i];
        const ant = ids.filter((_, idx) => idx !== i);
        evaluateRule(ant, cons, c, pairCounts.get(pairKey(ant[0], ant[1])) || 0);
      }
    }

    // Xếp hạng luật: kết hợp hài hòa giữa Confidence, Lift và quy mô đơn thực tế ln(1 + count)
    relations.sort(
      (x, y) =>
        y.confidence * Math.min(3, y.lift) * Math.log1p(y.count) -
          x.confidence * Math.min(3, x.lift) * Math.log1p(x.count) ||
        y.lift - x.lift ||
        y.count - x.count
    );

    const steps: SummaryStep[] = [
      {
        step: 1,
        title: 'Bước 1 · Lọc tập phổ biến L1',
        fromLabel: 'Đơn hợp lệ (N)',
        fromValue: N,
        toLabel: 'Món đạt L1',
        toValue: frequentL1.size,
        desc: `Quét ${itemCounts.size} món lẻ trên ${N.toLocaleString('vi-VN')} đơn, giữ các món có Support ≥ ${(minSupport * 100).toFixed(2)}% (≥ ${minCoOrders} đơn).`,
      },
      {
        step: 2,
        title: 'Bước 2 · Cắt tỉa Apriori L2 & L3',
        fromLabel: 'Ứng viên C2/C3',
        fromValue: aprioriC2Keys.size + tripleCounts.size,
        toLabel: 'Tập phổ biến L2+L3',
        toValue: qualifiedPairs.size + qualifiedTriples.size,
        desc: `Áp dụng tính chất đóng xuống Apriori: giữ ${qualifiedPairs.size} cặp L2 và ${qualifiedTriples.size} bộ ba L3 đủ ngưỡng đơn chung.`,
      },
      {
        step: 3,
        title: 'Bước 3 · Sinh luật Confidence & Lift',
        fromLabel: 'Luật ứng viên',
        fromValue: candidateDirections,
        toLabel: 'Luật đạt chuẩn',
        toValue: relations.length,
        desc: `Giữ các luật X ⇒ Y thỏa Confidence ≥ ${Math.round(minAttachRate * 100)}% và Lift > ${minLift.toFixed(1)} (tương quan mua kèm thực chất).`,
      },
    ];

    const result: CoOccurrenceResult = {
      year: params.year ?? null,
      totalOrders: N,
      minCoOrders,
      minSupport,
      minAttachRate,
      minLift,
      frequentItemsL1Count: frequentL1.size,
      aprioriCandidatePairsCount: aprioriC2Keys.size,
      aprioriCandidateTriplesCount: tripleCounts.size,
      itemCounts,
      pairCounts,
      qualifiedPairs,
      qualifiedTriples,
      steps,
      relations,
      dishMeta,
      computedAt: new Date().toISOString(),
    };
    cache.set(cacheKey, { at: Date.now(), value: result });
    return result;
  }

  /** Các combo cố định đang bán (dùng để tránh gợi ý trùng & đánh giá combo hiện có) */
  private static async loadActiveCombos() {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ combo_id: number; combo_name: string; combo_price: number; dishes: number[] | null }>
    >(`
      SELECT c.combo_id, c.combo_name, c.combo_price,
             ARRAY_AGG(DISTINCT dp.dish_id) FILTER (WHERE dp.dish_id IS NOT NULL) AS dishes
      FROM combos c
      LEFT JOIN combo_groups g ON g.combo_id = c.combo_id
      LEFT JOIN combo_items ci ON ci.group_id = g.group_id
      LEFT JOIN dish_prices dp ON dp.dish_price_id = ci.dish_price_id
      WHERE COALESCE(c.is_active, true) = true
      GROUP BY c.combo_id
      ORDER BY c.combo_id
    `);
    return rows.map((r) => ({
      combo_id: Number(r.combo_id),
      combo_name: r.combo_name,
      combo_price: Number(r.combo_price) || 0,
      dishes: (r.dishes || []).map(Number),
    }));
  }

  /**
   * API tổng hợp cho trang Admin "Khai phá Luật kết hợp (Apriori)"
   */
  static async getAdminAnalysis(params: CoOccurrenceParams & { top?: number; categoryId?: number }) {
    const [stats, approvedPairings, combos] = await Promise.all([
      this.computeCoOccurrence(params),
      this.loadApprovedPairings(),
      this.loadActiveCombos(),
    ]);
    const N = stats.totalOrders;
    const meta = stats.dishMeta;
    const top = Math.min(30, Math.max(5, params.top ?? 15));

    // Tra cứu nhanh trạng thái duyệt dish_pairings theo tập món
    const exactApprovedMap = new Map<string, { pairing_id: number; reason: string }>();
    for (const ap of approvedPairings) {
      if (!exactApprovedMap.has(ap.setKey)) {
        exactApprovedMap.set(ap.setKey, { pairing_id: ap.pairing_id, reason: ap.reason });
      }
    }
    const findApproval = (dishIds: number[]) => {
      const key = sortedSetKey(dishIds);
      const exact = exactApprovedMap.get(key);
      if (exact) return exact;
      const covered = approvedPairings.find((ap) => dishIds.every((id) => ap.dishIds.includes(id)));
      return covered ? { pairing_id: covered.pairing_id, reason: covered.reason } : null;
    };

    const dishInfo = (id: number) => {
      const m = meta.get(id);
      const count = stats.itemCounts.get(id) || 0;
      const sup = N > 0 ? round(count / N) : 0;
      return {
        dish_id: id,
        code: formatDishCode(id),
        dish_name: m?.dish_name || `Món #${id}`,
        image: m?.image || null,
        category_name: m?.category_name || 'Khác',
        role: m?.role || 'side',
        unitPrice: m?.unitPrice || 0,
        dish_price_id: m?.dish_price_id || null,
        orderCount: count,
        support: sup,
        orderShare: sup,
      };
    };

    const pairStats = (a: number, b: number) => {
      const count = stats.pairCounts.get(pairKey(a, b)) || 0;
      const cA = stats.itemCounts.get(a) || 0;
      const cB = stats.itemCounts.get(b) || 0;
      const attachRateAB = cA > 0 ? count / cA : 0;
      const attachRateBA = cB > 0 ? count / cB : 0;
      const lift = N > 0 && cA > 0 && cB > 0 ? (count * N) / (cA * cB) : 0;
      const sup = N > 0 ? round(count / N) : 0;
      return {
        count,
        support: sup,
        orderShare: sup,
        attachRateAB: round(attachRateAB),
        attachRateBA: round(attachRateBA),
        lift: round(lift, 2),
      };
    };

    // ── Ma trận mua cùng: Top N món phổ biến nhất (có thể lọc theo danh mục) ──
    let matrixIds = [...stats.itemCounts.entries()]
      .filter(([id]) => meta.has(id))
      .filter(([id]) => !params.categoryId || meta.get(id)?.category_id === params.categoryId)
      .sort((a, b) => b[1] - a[1])
      .slice(0, top)
      .map(([id]) => id);

    const roleOrder: Record<string, number> = { pizza: 0, spaghetti: 1, gratin: 2, side: 3, drink: 4 };
    matrixIds = matrixIds.sort(
      (a, b) =>
        (roleOrder[meta.get(a)?.role || 'side'] ?? 9) - (roleOrder[meta.get(b)?.role || 'side'] ?? 9) ||
        (stats.itemCounts.get(b) || 0) - (stats.itemCounts.get(a) || 0)
    );

    const matrixCells: Array<{ a: number; b: number } & ReturnType<typeof pairStats>> = [];
    let maxCount = 0;
    let maxAttachRate = 0;
    for (let i = 0; i < matrixIds.length; i++) {
      for (let j = i + 1; j < matrixIds.length; j++) {
        const s = pairStats(matrixIds[i], matrixIds[j]);
        maxCount = Math.max(maxCount, s.count);
        maxAttachRate = Math.max(maxAttachRate, s.attachRateAB, s.attachRateBA);
        matrixCells.push({ a: matrixIds[i], b: matrixIds[j], ...s });
      }
    }

    // ── Bảng tập luật kết hợp Apriori X => Y (kèm trạng thái duyệt dish_pairings) ──
    const activeRelations = stats.relations.filter(
      (r) => meta.has(r.consequent) && r.antecedent.every((id) => meta.has(id))
    );
    const topRelations = activeRelations.slice(0, 50).map((r) => {
      const antDishes = r.antecedent.map(dishInfo);
      const consDish = dishInfo(r.consequent);
      const allIds = [...r.antecedent, r.consequent];
      const approval = findApproval(allIds);
      const suggestedReason = buildCustomerFriendlyReason(
        antDishes.map((d) => d.dish_name),
        r.confidence
      );
      return {
        ...r,
        antecedentDishes: antDishes,
        consequentDish: consDish,
        pairingDishIds: [...new Set(allIds)].sort((a, b) => a - b),
        isApprovedPairing: !!approval,
        approvedPairingId: approval?.pairing_id ?? null,
        approvedReason: approval?.reason ?? null,
        suggestedReason,
      };
    });

    // ── Gợi ý thiết lập Combo từ tập phổ biến L2 & L3 ──
    const fixedCombos = combos.filter((c) => c.dishes.length > 0 && c.dishes.length <= 6);
    const flexibleCombos = combos.filter((c) => c.dishes.length > 6);
    const coveredByFixed = (ids: number[]) =>
      fixedCombos.find((c) => ids.every((id) => c.dishes.includes(id)));

    type ComboSuggestion = {
      key: string;
      size: number;
      dishes: ReturnType<typeof dishInfo>[];
      count: number;
      support: number;
      orderShare: number;
      confidence: number;
      attachRate: number;
      lift: number;
      bestPairText: string;
      originalPrice: number;
      suggestedPrice: number;
      discountPercent: number;
      opportunityOrders: number;
      estimatedNetGain: number;
      estimatedUpliftPercent: number;
      flexibleComboNames: string[];
      suggestedName: string;
    };
    const suggestions: ComboSuggestion[] = [];
    const comboMinAttachRate = Math.max(0.12, stats.minAttachRate);

    const buildSuggestion = (ids: number[], count: number): ComboSuggestion | null => {
      const metas = ids.map((id) => meta.get(id));
      if (metas.some((m) => !m)) return null;
      const roles = new Set(metas.map((m) => m!.role));
      const cats = new Set(metas.map((m) => m!.category_name));
      if (cats.size < 2) return null; // phải khác danh mục
      if (!metas.some((m) => MAIN_ROLES.has(m!.role))) return null; // phải có món chính
      if (coveredByFixed(ids)) return null; // đã có combo cố định

      // Chọn chiều đại diện "món chính => món gọi kèm" có Confidence & Lift tốt nhất
      let best: { ant: number[]; cons: number; attachRate: number; lift: number; antCount: number } | null = null;
      let bestRank = -1;
      for (const cons of ids) {
        const ant = ids.filter((x) => x !== cons);
        const antCount =
          ant.length === 1
            ? stats.itemCounts.get(ant[0]) || 0
            : stats.pairCounts.get(pairKey(ant[0], ant[1])) || 0;
        const consCount = stats.itemCounts.get(cons) || 0;
        if (antCount <= 0 || consCount <= 0 || N <= 0) continue;
        const attachRate = count / antCount;
        const lift = (attachRate * N) / consCount;
        if (lift <= 1.0) continue;
        const consIsAddon = !MAIN_ROLES.has(meta.get(cons)?.role || 'side');
        const antHasMain = ant.some((id) => MAIN_ROLES.has(meta.get(id)?.role || 'side'));
        const rank = (consIsAddon && antHasMain ? 10 : 0) + attachRate * Math.min(2.5, lift);
        if (rank > bestRank) {
          bestRank = rank;
          best = { ant, cons, attachRate, lift, antCount };
        }
      }
      if (!best || best.attachRate < comboMinAttachRate) return null;

      if (ids.length === 3) {
        for (let i = 0; i < 3; i++) {
          for (let j = i + 1; j < 3; j++) {
            const sub = pairStats(ids[i], ids[j]);
            if (sub.count < stats.minCoOrders || Math.max(sub.attachRateAB, sub.attachRateBA) < 0.05) {
              return null;
            }
          }
        }
      }

      const originalPrice = metas.reduce((s, m) => s + (m!.unitPrice || 0), 0);
      const discount = ids.length === 2 ? COMBO_ASSUMPTIONS.pairDiscount : COMBO_ASSUMPTIONS.tripleDiscount;
      const suggestedPrice = Math.round((originalPrice * (1 - discount)) / 1000) * 1000;

      let opportunityGain = 0;
      let opportunityOrders = 0;
      if (ids.length === 2) {
        const [a, b] = ids;
        const onlyA = (stats.itemCounts.get(a) || 0) - count;
        const onlyB = (stats.itemCounts.get(b) || 0) - count;
        opportunityOrders = onlyA + onlyB;
        opportunityGain =
          onlyA * Math.max(0, suggestedPrice - (meta.get(a)?.unitPrice || 0)) +
          onlyB * Math.max(0, suggestedPrice - (meta.get(b)?.unitPrice || 0));
      } else {
        const antPrice = best.ant.reduce((s, id) => s + (meta.get(id)?.unitPrice || 0), 0);
        opportunityOrders = best.antCount - count;
        opportunityGain = opportunityOrders * Math.max(0, suggestedPrice - antPrice);
      }
      const cannibalization =
        count * COMBO_ASSUMPTIONS.cannibalizationRate * Math.max(0, originalPrice - suggestedPrice);
      const estimatedNetGain = Math.round(opportunityGain * COMBO_ASSUMPTIONS.conversionRate - cannibalization);
      const currentRevenue = ids.reduce(
        (s, id) => s + (stats.itemCounts.get(id) || 0) * (meta.get(id)?.unitPrice || 0),
        0
      );

      const names = metas.map((m) => m!.dish_name);
      const consName = meta.get(best.cons)?.dish_name || '';
      const antNames = best.ant.map((id) => meta.get(id)?.dish_name || '').join(' + ');
      const roleLabel = roles.has('drink') ? 'Bữa Chính & Nước' : roles.has('side') ? 'Bữa Chính & Món Phụ' : 'Bữa Đôi';
      const sup = N > 0 ? round(count / N) : 0;
      const conf = round(best.attachRate);

      return {
        key: tripleKey(ids),
        size: ids.length,
        dishes: ids.map(dishInfo),
        count,
        support: sup,
        orderShare: sup,
        confidence: conf,
        attachRate: conf,
        lift: round(best.lift, 2),
        bestPairText: `${Math.round(best.attachRate * 100)}% đơn có ${antNames} đã gọi thêm ${consName} (Lift ${best.lift.toFixed(2)}×)`,
        originalPrice,
        suggestedPrice,
        discountPercent: Math.round(discount * 100),
        opportunityOrders,
        estimatedNetGain,
        estimatedUpliftPercent: currentRevenue > 0 ? round((estimatedNetGain / currentRevenue) * 100, 1) : 0,
        flexibleComboNames: flexibleCombos
          .filter((c) => ids.every((id) => c.dishes.includes(id)))
          .map((c) => c.combo_name),
        suggestedName: `Combo ${names[0].replace(/\s*\(.*?\)\s*/g, '').trim()} · ${roleLabel}`,
      };
    };

    for (const [k, c] of stats.qualifiedPairs) {
      const s = buildSuggestion(k.split('-').map(Number), c);
      if (s) suggestions.push(s);
    }
    for (const [k, c] of stats.qualifiedTriples) {
      const s = buildSuggestion(k.split('-').map(Number), c);
      if (s) suggestions.push(s);
    }
    suggestions.sort(
      (x, y) => y.count * y.confidence * Math.min(2.5, y.lift) - x.count * x.confidence * Math.min(2.5, x.lift)
    );
    const pairSuggestions = suggestions.filter((s) => s.size === 2).slice(0, 6);
    const tripleSuggestions = suggestions.filter((s) => s.size === 3).slice(0, 3);

    // ── Đánh giá combo cố định hiện có ──
    const comboHealth = fixedCombos.map((c) => {
      const ids = c.dishes.filter((id) => meta.has(id));
      const pairs: Array<{ a: number; b: number; count: number; attachRate: number; lift: number }> = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const s = pairStats(ids[i], ids[j]);
          pairs.push({
            a: ids[i],
            b: ids[j],
            count: s.count,
            attachRate: round(Math.max(s.attachRateAB, s.attachRateBA)),
            lift: s.lift,
          });
        }
      }
      const valid = pairs.filter((p) => p.count > 0);
      const avgAttachRate = valid.length ? valid.reduce((s, p) => s + p.attachRate, 0) / valid.length : 0;
      const avgLift = valid.length ? valid.reduce((s, p) => s + p.lift, 0) / valid.length : 0;
      const totalCoOrders = valid.reduce((s, p) => s + p.count, 0);
      const verdict =
        valid.length === 0
          ? 'insufficient'
          : avgAttachRate >= 0.12 && avgLift >= 1.0
            ? 'good'
            : avgAttachRate >= 0.05
              ? 'neutral'
              : 'weak';
      return {
        combo_id: c.combo_id,
        combo_name: c.combo_name,
        combo_price: c.combo_price,
        dishes: ids.map(dishInfo),
        avgAttachRate: round(avgAttachRate),
        avgLift: round(avgLift, 2),
        totalCoOrders,
        pairs: pairs.map((p) => ({ ...p, aName: meta.get(p.a)?.dish_name, bName: meta.get(p.b)?.dish_name })),
        verdict,
      };
    });

    // ── Ví dụ tính tay 3 chỉ số Support, Confidence, Lift từ cặp món thực tế (ưu tiên chiều Món chính => Món kèm) ──
    const exampleRel =
      activeRelations.find(
        (r) =>
          r.antecedent.length === 1 &&
          MAIN_ROLES.has(meta.get(r.antecedent[0])?.role || '') &&
          !MAIN_ROLES.has(meta.get(r.consequent)?.role || '')
      ) ||
      activeRelations.find((r) => r.antecedent.length === 1) ||
      null;
    const workedExample = exampleRel
      ? {
          antecedent: dishInfo(exampleRel.antecedent[0]),
          consequent: dishInfo(exampleRel.consequent),
          N,
          countA: stats.itemCounts.get(exampleRel.antecedent[0]) || 0,
          countB: stats.itemCounts.get(exampleRel.consequent) || 0,
          countAB: exampleRel.count,
          support: exampleRel.support,
          supportB: exampleRel.supportY,
          confidence: exampleRel.confidence,
          lift: exampleRel.lift,
          orderShare: exampleRel.orderShare,
          attachRate: exampleRel.attachRate,
        }
      : null;

    const avgBasketSize =
      N > 0 ? round([...stats.itemCounts.values()].reduce((s, c) => s + c, 0) / N, 2) : 0;

    return {
      meta: {
        year: stats.year,
        totalOrders: N,
        avgBasketSize,
        distinctPairs: stats.pairCounts.size,
        frequentItemsL1Count: stats.frequentItemsL1Count,
        qualifiedPairsCount: stats.qualifiedPairs.size,
        qualifiedTriplesCount: stats.qualifiedTriples.size,
        approvedPairingsCount: approvedPairings.length,
        activeCombosCount: combos.length,
        minCoOrders: stats.minCoOrders,
        minSupport: stats.minSupport,
        minAttachRate: stats.minAttachRate,
        minLift: stats.minLift,
        comboMinAttachRate,
        computedAt: stats.computedAt,
        assumptions: COMBO_ASSUMPTIONS,
      },
      approvedPairingSets: approvedPairings.map((ap) => ap.dishIds),
      summary: {
        steps: stats.steps,
        totalRelations: activeRelations.length,
        approvedRelationsCount: topRelations.filter((r) => r.isApprovedPairing).length,
      },
      matrix: {
        dishes: matrixIds.map(dishInfo),
        cells: matrixCells,
        maxCount,
        maxAttachRate: round(maxAttachRate),
      },
      relations: topRelations,
      comboSuggestions: [...pairSuggestions, ...tripleSuggestions],
      comboHealth,
      workedExample,
    };
  }

  /**
   * Admin bấm "Duyệt Gợi Ý Ăn Kèm" cho 1 luật kết hợp X => Y:
   * - Nếu bộ món đã tồn tại chính xác trong dish_pairings thì cập nhật lý do (tránh tạo bản ghi trùng lặp).
   * - Nếu chưa có thì tạo bản ghi mới trong dish_pairings + dish_pairing_item.
   */
  static async approveRuleAsPairing(input: { dishIds: number[]; reason?: string }) {
    const cleanIds = [...new Set((input.dishIds || []).map(Number).filter((id) => id > 0 && !EXCLUDED_DISH_IDS.includes(id)))].sort(
      (a, b) => a - b
    );
    if (cleanIds.length < 2) {
      throw new Error('Cần tối thiểu 2 món ăn hợp lệ để duyệt gợi ý kết hợp');
    }

    const existingList = await this.loadApprovedPairings();
    const key = cleanIds.join('-');
    const matched = existingList.find((p) => p.setKey === key);

    let finalReason = (input.reason || '').trim();
    if (!finalReason) {
      const dishes = await prisma.dish.findMany({
        where: { dish_id: { in: cleanIds } },
        select: { dish_id: true, dish_name: true },
      });
      const names = cleanIds.map((id) => dishes.find((d) => d.dish_id === id)?.dish_name || `Món #${id}`);
      finalReason = `Gợi ý kết hợp tròn vị: ${names.join(' + ')}`;
    }

    if (matched) {
      const updated = await prisma.dishPairing.update({
        where: { pairing_id: matched.pairing_id },
        data: { reason: finalReason },
        include: { items: { include: { dish: { include: { category: true } } } } },
      });
      this.clearCache();
      return { pairing: updated, created: false };
    }

    const created = await prisma.dishPairing.create({
      data: {
        reason: finalReason,
        items: {
          create: cleanIds.map((dish_id) => ({ dish_id })),
        },
      },
      include: { items: { include: { dish: { include: { category: true } } } } },
    });
    this.clearCache();
    return { pairing: created, created: true };
  }

  /**
   * Admin bấm "Duyệt nhanh Top quy tắc chuẩn" để xuất bản hàng loạt các luật Apriori có Lift > 1 tốt nhất
   * sang bảng dish_pairings phục vụ trang Khách hàng.
   */
  static async approveTopRulesBatch(options: { year?: number; limit?: number } = {}) {
    const limit = Math.min(25, Math.max(1, options.limit ?? 10));
    const [stats, approvedPairings] = await Promise.all([
      this.computeCoOccurrence({ year: options.year, minAttachRate: 0.1, minLift: 1.05 }),
      this.loadApprovedPairings(),
    ]);

    const existingKeys = new Set(approvedPairings.map((p) => p.setKey));
    const meta = stats.dishMeta;

    // Ưu tiên các luật khác danh mục (món chính + món phụ/nước uống) chưa được duyệt
    const candidates = stats.relations
      .filter((r) => meta.has(r.consequent) && r.antecedent.every((id) => meta.has(id)))
      .sort((a, b) => {
        const aCross = a.antecedent.some((id) => meta.get(id)?.category_id !== meta.get(a.consequent)?.category_id) ? 1 : 0;
        const bCross = b.antecedent.some((id) => meta.get(id)?.category_id !== meta.get(b.consequent)?.category_id) ? 1 : 0;
        if (bCross !== aCross) return bCross - aCross;
        return b.confidence * b.lift - a.confidence * a.lift;
      });

    let createdCount = 0;
    for (const r of candidates) {
      if (createdCount >= limit) break;
      const allIds = [...new Set([...r.antecedent, r.consequent])].sort((a, b) => a - b);
      const key = allIds.join('-');
      if (existingKeys.has(key)) continue;

      const antNames = r.antecedent.map((id) => meta.get(id)?.dish_name || '').filter(Boolean);
      const reason = buildCustomerFriendlyReason(antNames, r.confidence);

      await prisma.dishPairing.create({
        data: {
          reason,
          items: {
            create: allIds.map((dish_id) => ({ dish_id })),
          },
        },
      });
      existingKeys.add(key);
      createdCount++;
    }

    this.clearCache();
    return {
      createdCount,
      totalApproved: existingKeys.size,
    };
  }

  /**
   * Thuật toán dự phòng tự động từ tập luật Apriori (Lift > 1) cho Khách hàng
   * Xếp hạng theo Confidence × min(3, Lift) × ln(1 + count), kiểm soát món chay & số lượng đồ uống.
   */
  static async getCustomerRecommendations(cartDishIds: number[], limit = 4) {
    const stats = await this.computeCoOccurrence({ minAttachRate: 0.05, minLift: 1.0 });
    if (stats.totalOrders === 0 || stats.relations.length === 0) return null;
    const cart = new Set(cartDishIds);
    const minPairCount = stats.totalOrders >= 200 ? 15 : 1;

    // Nếu toàn bộ món ăn (trừ nước uống) trong giỏ là món chay thì chỉ gợi ý món chay hoặc đồ uống
    const cartFoodMetas = cartDishIds
      .map((id) => stats.dishMeta.get(id))
      .filter((m): m is DishMeta => !!m && m.role !== 'drink');
    const isStrictlyVegetarianCart =
      cartFoodMetas.length > 0 && cartFoodMetas.every((m) => m.dish_type === 'chay');

    const scores = new Map<
      number,
      { score: number; best: { from: number[]; confidence: number; lift: number; count: number } }
    >();

    for (const r of stats.relations) {
      if (cart.has(r.consequent) || r.count < minPairCount || r.lift <= 1.0) continue;
      if (!r.antecedent.every((id) => cart.has(id))) continue;
      const consMeta = stats.dishMeta.get(r.consequent);
      if (!consMeta || consMeta.unitPrice <= 0) continue;
      if (isStrictlyVegetarianCart && consMeta.role !== 'drink' && consMeta.dish_type !== 'chay') {
        continue;
      }

      const s =
        r.confidence *
        Math.min(3, r.lift) *
        Math.log1p(r.count) *
        (r.antecedent.length === 2 ? 1.2 : 1);
      const cur = scores.get(r.consequent);
      if (!cur) {
        scores.set(r.consequent, {
          score: s,
          best: { from: r.antecedent, confidence: r.confidence, lift: r.lift, count: r.count },
        });
      } else {
        cur.score += s;
        if (r.confidence * r.lift > cur.best.confidence * cur.best.lift) {
          cur.best = { from: r.antecedent, confidence: r.confidence, lift: r.lift, count: r.count };
        }
      }
    }
    if (scores.size === 0) return null;

    const ranked = [...scores.entries()].sort((a, b) => b[1].score - a[1].score);
    const picked: typeof ranked = [];
    let drinks = 0;
    for (const entry of ranked) {
      const m = stats.dishMeta.get(entry[0]);
      if (!m) continue;
      if (m.role === 'drink') {
        if (drinks >= 2) continue;
        drinks++;
      }
      picked.push(entry);
      if (picked.length >= limit) break;
    }

    return picked.map(([dishId, info]) => {
      const m = stats.dishMeta.get(dishId)!;
      const reasonNames = info.best.from
        .map((id) => stats.dishMeta.get(id)?.dish_name || '')
        .filter(Boolean);
      return {
        dish_id: dishId,
        dish_name: m.dish_name,
        category: m.category_name,
        ingredient: m.ingredient,
        dish_type: m.dish_type,
        image: m.image || '',
        price: m.unitPrice,
        dish_price_id: m.dish_price_id,
        prices: m.prices,
        co_order_count: info.best.count,
        attach_rate: info.best.confidence,
        confidence: info.best.confidence,
        lift: info.best.lift,
        score: round(info.score),
        source: 'apriori_fallback' as const,
        reason: buildCustomerFriendlyReason(reasonNames, info.best.confidence),
        reason_dish_ids: info.best.from,
        reason_dish_names: reasonNames,
      };
    });
  }

  /**
   * PHƯƠNG ÁN A — Cho Popup Chi tiết món & Gợi ý theo món lẻ:
   *   Tầng 1: Ưu tiên tuyệt đối các cặp đã được Admin phê duyệt trong bảng dish_pairings.
   *   Tầng 2: Nếu chưa đủ số lượng (limit), tự động bù từ tập luật Apriori (Lift > 1) để không món nào bị trống gợi ý.
   */
  static async getHybridDishPairings(dishId: number, limit = 3) {
    const [pairingLinks, anchorDish] = await Promise.all([
      prisma.dishPairingItem.findMany({
        where: { dish_id: dishId },
        select: { pairing_id: true },
      }),
      prisma.dish.findUnique({
        where: { dish_id: dishId },
        select: { dish_name: true, dish_type: true, category: { select: { category_name: true } } },
      }),
    ]);

    const excludedIds = new Set<number>([dishId, ...EXCLUDED_DISH_IDS]);
    const results: any[] = [];
    const anchorIsVegFood =
      anchorDish?.dish_type === 'chay' &&
      roleFromCategory(anchorDish?.category?.category_name || '') !== 'drink';

    // 1. Lấy các cặp Admin đã duyệt trong dish_pairings
    if (pairingLinks.length > 0) {
      const pairingIds = pairingLinks.map((p) => p.pairing_id);
      const pairings = await prisma.dishPairing.findMany({
        where: { pairing_id: { in: pairingIds } },
        include: {
          items: {
            include: {
              dish: {
                include: {
                  prices: { include: { size: true, crust: true } },
                  category: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: 'desc' },
      });

      for (const pairing of pairings) {
        for (const item of pairing.items) {
          const d = item.dish;
          if (!d || !d.dish_status || excludedIds.has(d.dish_id)) continue;
          if (d.dish_name?.toLowerCase().includes('half')) continue;
          const itemRole = roleFromCategory(d.category?.category_name || '');
          if (anchorIsVegFood && itemRole !== 'drink' && d.dish_type !== 'chay') continue;

          const sortedPrices = [...(d.prices || [])]
            .filter((p) => Number(p.dish_price) > 0)
            .sort((a, b) => Number(a.dish_price) - Number(b.dish_price))
            .map((p) => ({
              dish_price_id: p.dish_price_id,
              size_id: p.size_id ?? null,
              crust_id: p.crust_id ?? null,
              size_name: p.size?.size_name || '',
              crust_name: p.crust?.crust_name || '',
              dish_price: Number(p.dish_price),
            }));
          if (sortedPrices.length === 0) continue;

          excludedIds.add(d.dish_id);
          const rawReason = (pairing.reason || '').trim();
          const mentionsCandidateAsCaller =
            rawReason &&
            rawReason.toLowerCase().includes(`gọi ${d.dish_name.toLowerCase()}`);
          const displayReason =
            !rawReason
              ? 'Gợi ý kết hợp tròn vị từ cửa hàng'
              : mentionsCandidateAsCaller && anchorDish?.dish_name
                ? `Thường được thực khách chọn dùng chung với ${anchorDish.dish_name}`
                : rawReason;

          results.push({
            dish_id: d.dish_id,
            dish_name: d.dish_name,
            image: d.image,
            ingredient: d.ingredient || '',
            dish_type: d.dish_type || 'man',
            category: d.category?.category_name || '',
            price: sortedPrices[0].dish_price,
            dish_price_id: sortedPrices[0].dish_price_id,
            reason: displayReason,
            source: 'admin_curated' as const,
            prices: sortedPrices,
          });
          if (results.length >= limit) return results;
        }
      }
    }

    return results;
  }

  /**
   * Cho Giỏ hàng trượt:
   * Chỉ hiển thị các món kết hợp đã được Quản lý xác nhận trong bảng dish_pairings khớp với món trong giỏ.
   */
  static async getHybridCartRecommendations(cartDishIds: number[], limit = 4) {
    const cleanCartIds = [...new Set(cartDishIds.filter((id) => id > 0 && !EXCLUDED_DISH_IDS.includes(id)))];
    if (cleanCartIds.length === 0) return [];

    const cartSet = new Set<number>([...cleanCartIds, ...EXCLUDED_DISH_IDS]);
    const results: any[] = [];

    // Kiểm tra giỏ hàng thuần chay
    const cartDishes = await prisma.dish.findMany({
      where: { dish_id: { in: cleanCartIds } },
      include: { category: true },
    });
    const dishNameById = new Map(cartDishes.map((d) => [d.dish_id, d.dish_name]));
    const cartFoods = cartDishes.filter(
      (d) => roleFromCategory(d.category?.category_name || '') !== 'drink'
    );
    const isStrictlyVegCart = cartFoods.length > 0 && cartFoods.every((d) => d.dish_type === 'chay');

    // 1. Lấy các cặp Admin đã duyệt trong dish_pairings có chứa món trong giỏ
    const pairingLinks = await prisma.dishPairingItem.findMany({
      where: { dish_id: { in: cleanCartIds } },
      select: { pairing_id: true, dish_id: true },
    });

    if (pairingLinks.length > 0) {
      const pairingIds = [...new Set(pairingLinks.map((l) => l.pairing_id))];
      const pairings = await prisma.dishPairing.findMany({
        where: { pairing_id: { in: pairingIds } },
        include: {
          items: {
            include: {
              dish: {
                include: {
                  prices: { include: { size: true, crust: true } },
                  category: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: 'desc' },
      });

      for (const pairing of pairings) {
        const matchedCartNames = pairing.items
          .filter((it) => cleanCartIds.includes(it.dish_id))
          .map((it) => dishNameById.get(it.dish_id) || it.dish?.dish_name || '')
          .filter(Boolean);

        for (const item of pairing.items) {
          const d = item.dish;
          if (!d || !d.dish_status || cartSet.has(d.dish_id)) continue;
          if (d.dish_name?.toLowerCase().includes('half')) continue;
          const itemRole = roleFromCategory(d.category?.category_name || '');
          if (isStrictlyVegCart && itemRole !== 'drink' && d.dish_type !== 'chay') continue;

          const sortedPrices = [...(d.prices || [])]
            .filter((p) => Number(p.dish_price) > 0)
            .sort((a, b) => Number(a.dish_price) - Number(b.dish_price))
            .map((p) => ({
              dish_price_id: p.dish_price_id,
              size_id: p.size_id ?? null,
              crust_id: p.crust_id ?? null,
              size_name: p.size?.size_name || '',
              crust_name: p.crust?.crust_name || '',
              dish_price: Number(p.dish_price),
            }));
          if (sortedPrices.length === 0) continue;
          const rep =
            sortedPrices.find((p) => (p.size_name || '').toLowerCase() === 'regular') || sortedPrices[0];

          cartSet.add(d.dish_id);
          const rawReason = (pairing.reason || '').trim();
          const mentionsCandidateAsCaller =
            rawReason && rawReason.toLowerCase().includes(`gọi ${d.dish_name.toLowerCase()}`);
          const displayReason = !rawReason
            ? matchedCartNames.length
              ? `Gợi ý kết hợp tròn vị với ${matchedCartNames.join(', ')}`
              : 'Gợi ý kết hợp tròn vị từ cửa hàng'
            : mentionsCandidateAsCaller && matchedCartNames.length
              ? `Thường được thực khách chọn dùng chung với ${matchedCartNames.join(', ')}`
              : rawReason;

          results.push({
            dish_id: d.dish_id,
            dish_name: d.dish_name,
            category: d.category?.category_name || '',
            ingredient: d.ingredient || '',
            dish_type: d.dish_type || 'man',
            image: d.image || '',
            price: rep.dish_price,
            dish_price_id: rep.dish_price_id,
            prices: sortedPrices,
            source: 'admin_curated' as const,
            reason: displayReason,
            reason_dish_names: matchedCartNames,
          });
          if (results.length >= limit) return results;
        }
      }
    }

    return results;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // GIAO DIỆN MỚI PHÂN TÍCH & GỢI Ý MÓN KẾT HỢP (3 PHẦN TỪ TRÊN XUỐNG)
  //   1. Phân tích món ăn mua cùng nhau (Lọc khoảng ngày, Danh mục -> Món, 2..5 món, Đa/Cùng danh mục)
  //   2. Gợi ý món ăn kết hợp theo từng món ăn (Chọn món -> Thêm/Xóa gợi ý -> Lưu dish_pairings)
  //   3. Đề xuất Combo tự động từ dữ liệu đơn hàng (Đa danh mục 2..5 món & Cùng danh mục 2..3 món)
  // ═══════════════════════════════════════════════════════════════════════════

  private static enumerateKCombos(arr: number[], k: number, start = 0, cur: number[] = [], out: string[] = []): string[] {
    if (cur.length === k) {
      out.push(cur.join('-'));
      return out;
    }
    const limit = arr.length - (k - cur.length);
    for (let i = start; i <= limit; i++) {
      cur.push(arr[i]);
      this.enumerateKCombos(arr, k, i + 1, cur, out);
      cur.pop();
    }
    return out;
  }

  private static async loadRangeCounts(startDate?: string, endDate?: string): Promise<RangeCountsCacheEntry> {
    const validStart = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : undefined;
    const validEnd = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : undefined;
    const key = `${validStart || 'ALL'}__${validEnd || 'ALL'}`;
    const hit = rangeCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

    // Gộp các request song song cùng khóa để tránh quét DB & bùng nổ RAM đồng thời
    const pending = inFlightRange.get(key);
    if (pending) return pending;

    const job = (async (): Promise<RangeCountsCacheEntry> => {
      const clauses: string[] = [];
      if (validStart) clauses.push(`AND o.created_at >= '${validStart} 00:00:00+07'::timestamptz`);
      if (validEnd) clauses.push(`AND o.created_at < ('${validEnd} 00:00:00+07'::timestamptz + INTERVAL '1 day')`);
      const dateFilter = clauses.join(' ');

      const [dishMeta, rows] = await Promise.all([
        this.loadDishMeta(),
        prisma.$queryRawUnsafe<Array<{ order_id: number; dish_id: number }>>(`
          SELECT DISTINCT order_id, dish_id FROM (
            SELECT o.order_id, dp.dish_id
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.order_id
            JOIN dish_prices dp ON dp.dish_price_id = oi.dish_price_id
            WHERE o.order_status = 'completed'
              AND oi.combo_id IS NULL
              AND COALESCE(oi.is_half_half, false) = false
              AND dp.dish_id IS NOT NULL
              ${dateFilter}
            UNION ALL
            SELECT o.order_id, h.dish_id
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.order_id
            JOIN order_item_half h ON h.order_item_id = oi.order_item_id
            WHERE o.order_status = 'completed'
              AND oi.combo_id IS NULL
              AND h.dish_id IS NOT NULL
              ${dateFilter}
          ) x
          WHERE x.dish_id NOT IN (${EXCLUDED_DISH_IDS.join(',')})
          ORDER BY x.order_id, x.dish_id
        `),
      ]);

      const txs: number[][] = [];
      let currentId: number | null = null;
      let current: number[] = [];
      for (const r of rows) {
        const oid = Number(r.order_id);
        const did = Number(r.dish_id);
        if (!dishMeta.has(did)) continue;
        if (oid !== currentId) {
          if (current.length) txs.push(current);
          currentId = oid;
          current = [];
        }
        current.push(did);
      }
      if (current.length) txs.push(current);

      const countsByK: Record<number, Map<string, number>> = {
        1: new Map(),
        2: new Map(),
        3: new Map(),
        4: new Map(),
        5: new Map(),
      };

      for (const t of txs) {
        for (const id of t) {
          const k1 = String(id);
          countsByK[1].set(k1, (countsByK[1].get(k1) || 0) + 1);
        }
        if (t.length > 10) continue;
        const maxK = t.length > 8 ? 3 : Math.min(5, t.length);
        for (let k = 2; k <= maxK; k++) {
          const keys = this.enumerateKCombos(t, k);
          const mapK = countsByK[k];
          for (const ck of keys) {
            mapK.set(ck, (mapK.get(ck) || 0) + 1);
          }
        }
      }

      const entry: RangeCountsCacheEntry = {
        totalOrders: txs.length,
        countsByK,
        dishMeta,
      };
      rangeCache.set(key, { at: Date.now(), value: entry });
      return entry;
    })().finally(() => {
      inFlightRange.delete(key);
    });

    inFlightRange.set(key, job);
    return job;
  }

  private static formatDishPayload(id: number, dishMeta: Map<number, DishMeta>, counts1: Map<string, number>, N: number) {
    const m = dishMeta.get(id);
    const cnt = counts1.get(String(id)) || 0;
    const sup = N > 0 ? round(cnt / N, 4) : 0;
    return {
      dish_id: id,
      code: formatDishCode(id),
      dish_name: m?.dish_name || `Món #${id}`,
      image: m?.image || null,
      category_id: m?.category_id ?? null,
      category_name: m?.category_name || 'Khác',
      role: m?.role || 'side',
      unitPrice: m?.unitPrice || 0,
      dish_price_id: m?.dish_price_id || null,
      orderCount: cnt,
      support: sup,
    };
  }

  private static evaluateKItemset(params: {
    ids: number[];
    count: number;
    countsByK: Record<number, Map<string, number>>;
    N: number;
    dishMeta: Map<number, DishMeta>;
    focusDishId?: number;
    focusCategoryId?: number;
    minLift?: number;
  }) {
    const { ids, count, countsByK, N, dishMeta, focusDishId, focusCategoryId, minLift = 1.0 } = params;
    if (N <= 0 || count <= 0) return null;

    const catPriority = (id: number) => {
      const cid = dishMeta.get(id)?.category_id ?? 99;
      // [1] Pizza -> [3] Spaghetti -> [2] Gratin -> [4] Side -> [5] Drink
      if (cid === 1) return 1;
      if (cid === 3) return 2;
      if (cid === 2) return 3;
      if (cid === 4) return 4;
      if (cid === 5) return 5;
      return cid;
    };

    const orderedIds = [...ids].sort((a, b) => {
      if (focusDishId) {
        if (a === focusDishId) return -1;
        if (b === focusDishId) return 1;
      } else if (focusCategoryId) {
        const aMatch = dishMeta.get(a)?.category_id === focusCategoryId ? 0 : 1;
        const bMatch = dishMeta.get(b)?.category_id === focusCategoryId ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
      }
      const pa = catPriority(a);
      const pb = catPriority(b);
      if (pa !== pb) return pa - pb;
      return (countsByK[1].get(String(b)) || 0) - (countsByK[1].get(String(a)) || 0);
    });

    const k = orderedIds.length;
    const support = round(count / N, 4);

    let bestConfidence = 0;
    let bestLift = 0;
    let bestScore = -1;

    if (k === 2) {
      const [d1, d2] = orderedIds;
      const c1 = countsByK[1].get(String(d1)) || 0;
      const c2 = countsByK[1].get(String(d2)) || 0;
      if (c1 <= 0 || c2 <= 0) return null;
      bestConfidence = count / c1;
      bestLift = (count * N) / (c1 * c2);
    } else {
      for (const cons of orderedIds) {
        const ant = orderedIds.filter((x) => x !== cons).sort((a, b) => a - b);
        const antCount = countsByK[k - 1]?.get(ant.join('-')) || 0;
        const consCount = countsByK[1].get(String(cons)) || 0;
        if (antCount <= 0 || consCount <= 0) continue;
        const conf = count / antCount;
        const lift = (conf * N) / consCount;
        const consRole = dishMeta.get(cons)?.role || 'side';
        const addonBonus = !MAIN_ROLES.has(consRole) ? 1.5 : 1.0;
        const score = addonBonus * conf * Math.min(4, lift);
        if (score > bestScore) {
          bestScore = score;
          bestConfidence = conf;
          bestLift = lift;
        }
      }
    }

    if (bestLift <= minLift) return null;

    const discountMap: Record<number, number> = { 2: 0.1, 3: 0.12, 4: 0.15, 5: 0.18 };
    const discount = discountMap[k] ?? 0.12;
    const allDishes = orderedIds.map((id) => this.formatDishPayload(id, dishMeta, countsByK[1], N));
    const originalPrice = allDishes.reduce((s, d) => s + (d.unitPrice || 0), 0);
    const suggestedPrice = Math.max(1000, Math.round((originalPrice * (1 - discount)) / 1000) * 1000);
    const firstClean = allDishes[0].dish_name.replace(/\s*\(.*?\)\s*/g, '').trim();
    const suggestedComboName = `Combo ${firstClean} (${k} món)`;

    return {
      key: [...ids].sort((a, b) => a - b).join('-'),
      size: k,
      primaryDish: allDishes[0],
      companionDishes: allDishes.slice(1),
      dishes: allDishes,
      count,
      support,
      confidence: round(bestConfidence, 4),
      lift: round(bestLift, 2),
      originalPrice,
      suggestedPrice,
      discountPercent: Math.round(discount * 100),
      suggestedComboName,
    };
  }

  /**
   * PHẦN 1: Phân tích món ăn mua cùng nhau (hỗ trợ khoảng ngày, Danh mục -> Món, 2..5 món, Đa/Cùng danh mục)
   */
  static async queryFrequentItemsets(params: {
    startDate?: string;
    endDate?: string;
    categoryId?: number;
    dishId?: number;
    groupSize?: number;
    categoryMode?: 'multi' | 'same';
  }) {
    const groupSize = Math.min(5, Math.max(2, params.groupSize || 3));
    const categoryMode = params.categoryMode === 'same' ? 'same' : 'multi';

    const [rangeData, approvedPairings] = await Promise.all([
      this.loadRangeCounts(params.startDate, params.endDate),
      this.loadApprovedPairings(),
    ]);

    const { totalOrders: N, countsByK, dishMeta } = rangeData;
    const mapK = countsByK[groupSize] || new Map<string, number>();

    // Ngưỡng số đơn tối thiểu linh hoạt theo bậc k và quy mô N để vừa chặt chẽ vừa có kết quả thực tế cho k=4,5
    const baseThresholdByK: Record<number, number> = {
      2: Math.max(3, Math.ceil(0.002 * N)),
      3: Math.max(3, Math.ceil(0.0012 * N)),
      4: 2,
      5: 1,
    };
    const strictMinCount =
      categoryMode === 'same' ? (groupSize >= 3 ? 2 : Math.max(2, Math.ceil(0.0005 * N))) : baseThresholdByK[groupSize] || 2;

    const pairedWithDish = new Map<number, Set<number>>();
    for (const ap of approvedPairings) {
      for (const id1 of ap.dishIds) {
        let s = pairedWithDish.get(id1);
        if (!s) {
          s = new Set<number>();
          pairedWithDish.set(id1, s);
        }
        for (const id2 of ap.dishIds) {
          if (id2 !== id1) s.add(id2);
        }
      }
    }

    const collectPass = (minCnt: number, minLiftVal: number) => {
      const list: Array<NonNullable<ReturnType<typeof BasketAnalysisService.evaluateKItemset>> & { isApprovedPairing: boolean }> = [];
      for (const [ck, cnt] of mapK) {
        if (cnt < minCnt) continue;
        const ids = ck.split('-').map(Number);
        if (params.dishId && !ids.includes(params.dishId)) continue;
        if (params.categoryId && !ids.some((id) => dishMeta.get(id)?.category_id === params.categoryId)) continue;

        const catSet = new Set(ids.map((id) => dishMeta.get(id)?.category_id));
        if (categoryMode === 'multi' && catSet.size < 2) continue;
        if (categoryMode === 'same' && catSet.size !== 1) continue;

        const ev = this.evaluateKItemset({
          ids,
          count: cnt,
          countsByK,
          N,
          dishMeta,
          focusDishId: params.dishId,
          focusCategoryId: params.categoryId,
          minLift: minLiftVal,
        });
        if (!ev) continue;

        const pairedSet = pairedWithDish.get(ev.primaryDish.dish_id);
        const isApproved =
          !!pairedSet &&
          ev.companionDishes.length > 0 &&
          ev.companionDishes.every((c) => pairedSet.has(c.dish_id));
        list.push({ ...ev, isApprovedPairing: isApproved });
      }
      return list;
    };

    const initialLift = categoryMode === 'same' ? 0.3 : 1.0;
    let matched = collectPass(strictMinCount, initialLift);
    if (matched.length < 2 && strictMinCount > 1) {
      matched = collectPass(1, categoryMode === 'same' ? 0.1 : 1.0);
    }

    matched.sort((a, b) => b.lift - a.lift || b.count - a.count);

    return {
      totalOrders: N,
      groupSize,
      categoryMode,
      items: matched.slice(0, 120),
    };
  }

  /**
   * PHẦN 2 (GET): Gợi ý món ăn kết hợp theo từng món ăn đang phân tích
   */
  static async getDishCompanionsAnalysis(params: { dishId?: number }) {
    const [rangeData, pairings] = await Promise.all([
      this.loadRangeCounts(),
      prisma.dishPairing.findMany({
        include: { items: { select: { dish_id: true } } },
        orderBy: { created_at: 'desc' },
      }),
    ]);

    const { totalOrders: N, countsByK, dishMeta } = rangeData;
    const allDishes = [...dishMeta.keys()]
      .map((id) => this.formatDishPayload(id, dishMeta, countsByK[1], N))
      .sort((a, b) => (a.category_id || 99) - (b.category_id || 99) || b.orderCount - a.orderCount);

    const targetDish =
      (params.dishId ? allDishes.find((d) => d.dish_id === params.dishId) : null) ||
      allDishes.find((d) => d.category_id === 1) ||
      allDishes[0] ||
      null;

    if (!targetDish) {
      return { totalOrders: N, allDishes, targetDish: null, candidates: [], selectedCompanions: [] };
    }

    const a = targetDish.dish_id;
    const countA = countsByK[1].get(String(a)) || 0;
    const candidates: Array<
      ReturnType<typeof BasketAnalysisService.formatDishPayload> & {
        count: number;
        support: number;
        confidence: number;
        lift: number;
      }
    > = [];

    const collectCompanions = (minLiftVal: number, minCo: number) => {
      const list: typeof candidates = [];
      for (const b of dishMeta.keys()) {
        if (b === a) continue;
        const pk = pairKey(a, b);
        const coCount = countsByK[2].get(pk) || 0;
        const countB = countsByK[1].get(String(b)) || 0;
        if (coCount < minCo || countA <= 0 || countB <= 0 || N <= 0) continue;

        const support = round(coCount / N, 4);
        const confidence = round(coCount / countA, 4);
        const lift = round((coCount * N) / (countA * countB), 2);
        if (lift <= minLiftVal) continue;

        list.push({
          ...this.formatDishPayload(b, dishMeta, countsByK[1], N),
          count: coCount,
          support,
          confidence,
          lift,
        });
      }
      return list;
    };

    candidates.push(...collectCompanions(1.0, 2));
    if (candidates.length < 5) {
      const seen = new Set(candidates.map((c) => c.dish_id));
      for (const extra of collectCompanions(0.0, 1)) {
        if (!seen.has(extra.dish_id)) {
          seen.add(extra.dish_id);
          candidates.push(extra);
        }
      }
    }

    candidates.sort((x, y) => y.count - x.count || y.lift - x.lift);

    // Đọc danh sách các món đã được lưu kèm với targetDish trong bảng dish_pairings
    const selectedIds: number[] = [];
    for (const p of pairings) {
      const pIds = p.items.map((it) => it.dish_id);
      if (!pIds.includes(a)) continue;
      for (const otherId of pIds) {
        if (otherId !== a && dishMeta.has(otherId) && !selectedIds.includes(otherId)) {
          selectedIds.push(otherId);
        }
      }
    }

    const selectedCompanions = selectedIds.map((id) => this.formatDishPayload(id, dishMeta, countsByK[1], N));

    return {
      totalOrders: N,
      allDishes,
      targetDish,
      candidates: candidates.slice(0, 40),
      selectedCompanions,
    };
  }

  /**
   * PHẦN 2 (POST): Lưu danh sách món gợi ý đã chọn cho 1 món gốc (anchorDishId) vào bảng dish_pairings
   */
  static async saveDishCompanionList(input: { anchorDishId: number; companionDishIds: number[] }) {
    const anchorId = Number(input.anchorDishId);
    if (!anchorId || EXCLUDED_DISH_IDS.includes(anchorId)) {
      throw new Error('Món ăn đang phân tích không hợp lệ');
    }

    const cleanCompanions = [
      ...new Set(
        (input.companionDishIds || [])
          .map(Number)
          .filter((id) => id > 0 && id !== anchorId && !EXCLUDED_DISH_IDS.includes(id))
      ),
    ];

    const [rangeData, existingPairings] = await Promise.all([
      this.loadRangeCounts(),
      prisma.dishPairing.findMany({
        where: { items: { some: { dish_id: anchorId } } },
        include: { items: { select: { dish_id: true } } },
      }),
    ]);

    const { countsByK, dishMeta } = rangeData;
    const anchorMeta = dishMeta.get(anchorId);
    const anchorName = anchorMeta?.dish_name || `Món #${anchorId}`;
    const countA = countsByK[1].get(String(anchorId)) || 0;

    // 1. Xóa các cặp 2 món {anchorId, X} cũ mà X không còn nằm trong danh sách chọn mới
    const desiredSet = new Set(cleanCompanions);
    for (const p of existingPairings) {
      const pIds = p.items.map((i) => i.dish_id);
      if (pIds.length === 2) {
        const otherId = pIds.find((id) => id !== anchorId);
        if (otherId && !desiredSet.has(otherId)) {
          await prisma.dishPairing.delete({ where: { pairing_id: p.pairing_id } });
        }
      } else if (pIds.length > 2) {
        // Nếu bất kỳ món nào trong nhóm nhiều món cũ đã bị Admin gỡ khỏi danh sách gợi ý của anchorId,
        // tách anchorId khỏi nhóm cũ đó để các cặp {anchorId, compId} bên dưới lưu chính xác 100% những món đã giữ lại
        const othersInGroup = pIds.filter((id) => id !== anchorId);
        const anyRemoved = othersInGroup.some((id) => !desiredSet.has(id));
        if (anyRemoved) {
          if (pIds.length - 1 >= 2) {
            await prisma.dishPairingItem.delete({
              where: { pairing_id_dish_id: { pairing_id: p.pairing_id, dish_id: anchorId } },
            });
          } else {
            await prisma.dishPairing.delete({ where: { pairing_id: p.pairing_id } });
          }
        }
      }
    }

    // 2. Tạo/Cập nhật từng cặp {anchorId, compId} theo thứ tự ưu tiên (#1 có created_at mới nhất để hiển thị đầu tiên)
    const reversedForTimestamp = [...cleanCompanions].reverse();
    let savedCount = 0;
    for (let idx = 0; idx < reversedForTimestamp.length; idx++) {
      const compId = reversedForTimestamp[idx];
      const coCount = countsByK[2].get(pairKey(anchorId, compId)) || 0;
      const conf = countA > 0 ? coCount / countA : 0;
      const reason = buildCustomerFriendlyReason([anchorName], conf);
      const pairIds = [anchorId, compId].sort((x, y) => x - y);

      const allAfterDelete = await prisma.dishPairing.findMany({
        where: { items: { some: { dish_id: anchorId } } },
        include: { items: { select: { dish_id: true } } },
      });
      const exactPair = allAfterDelete.find((p) => {
        const sorted = p.items.map((i) => i.dish_id).sort((x, y) => x - y);
        return sorted.length === 2 && sorted[0] === pairIds[0] && sorted[1] === pairIds[1];
      });

      const createdAt = new Date(Date.now() - (reversedForTimestamp.length - idx) * 100);
      if (exactPair) {
        await prisma.dishPairing.update({
          where: { pairing_id: exactPair.pairing_id },
          data: { reason, created_at: createdAt },
        });
      } else {
        await prisma.dishPairing.create({
          data: {
            reason,
            created_at: createdAt,
            items: { create: pairIds.map((dish_id) => ({ dish_id })) },
          },
        });
      }
      savedCount++;
    }

    this.clearCache();
    return { anchorDishId: anchorId, savedCount };
  }

  /**
   * PHẦN 3: Đề xuất Combo tự động từ dữ liệu đơn hàng đã hoàn thành
   * - mode = 'multi': Combo đa danh mục (size = 2, 3, 4, 5)
   * - mode = 'same':  Combo cùng danh mục (size = 2, 3, 4, 5 + lọc theo categoryId 1..5)
   */
  static async getComboProposals(params: {
    mode?: 'multi' | 'same';
    size?: number;
    categoryId?: number;
  }) {
    const mode = params.mode === 'same' ? 'same' : 'multi';
    const maxAllowedSize = 5;
    const size = Math.min(maxAllowedSize, Math.max(2, params.size || 2));

    const [rangeData, activeCombos] = await Promise.all([
      this.loadRangeCounts(),
      this.loadActiveCombos(),
    ]);

    const { totalOrders: N, countsByK, dishMeta } = rangeData;
    const mapK = countsByK[size] || new Map<string, number>();

    const fixedComboKeys = new Set(
      activeCombos
        .filter((c) => c.dishes.length === size)
        .map((c) => [...new Set(c.dishes)].sort((a, b) => a - b).join('-'))
    );

    const minCntBySize: Record<number, number> =
      mode === 'same'
        ? { 2: 10, 3: 2, 4: 1, 5: 1 }
        : { 2: Math.max(15, Math.ceil(0.002 * N)), 3: Math.max(10, Math.ceil(0.0005 * N)), 4: 4, 5: 2 };

    const collectProposals = (minCnt: number, minLiftVal: number) => {
      const list: Array<NonNullable<ReturnType<typeof BasketAnalysisService.evaluateKItemset>>> = [];
      for (const [ck, cnt] of mapK) {
        if (cnt < minCnt) continue;
        if (fixedComboKeys.has(ck)) continue;
        const ids = ck.split('-').map(Number);
        if (ids.some((id) => !dishMeta.get(id)?.dish_price_id)) continue;

        const catSet = new Set(ids.map((id) => dishMeta.get(id)?.category_id));
        if (mode === 'multi') {
          if (catSet.size < 2) continue;
          // Với combo đa danh mục, ưu tiên có ít nhất 1 món chính (Pizza / Mì Ý / Gratin)
          if (!ids.some((id) => MAIN_ROLES.has(dishMeta.get(id)?.role || 'side'))) continue;
        } else {
          if (catSet.size !== 1) continue;
          const onlyCat = [...catSet][0];
          if (params.categoryId && onlyCat !== params.categoryId) continue;
        }

        const ev = this.evaluateKItemset({
          ids,
          count: cnt,
          countsByK,
          N,
          dishMeta,
          minLift: minLiftVal,
        });
        if (!ev) continue;
        list.push(ev);
      }
      return list;
    };

    const strictLift = mode === 'same' ? 1.0 : 1.0;
    let proposals = collectProposals(minCntBySize[size] || 2, strictLift);
    if (proposals.length < 3 && mode === 'same') {
      proposals = collectProposals(minCntBySize[size] || 2, 0.3);
    }
    if (proposals.length < 3) {
      proposals = collectProposals(1, mode === 'same' ? 0.1 : 1.0);
    }

    proposals.sort(
      (a, b) =>
        b.count * b.confidence * Math.min(3, b.lift) - a.count * a.confidence * Math.min(3, a.lift) ||
        b.count - a.count
    );

    return {
      totalOrders: N,
      mode,
      size,
      categoryId: params.categoryId ?? null,
      proposals: proposals.slice(0, 12),
    };
  }
}
