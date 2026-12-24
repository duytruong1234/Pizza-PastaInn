import prisma from '../lib/prisma';
// Dịch vụ quản lý đơn hàng
import { DailyDishSaleService } from './dailyDishSaleService';
import { ShippingService } from './shippingService';
import { VoucherService } from './voucherService';
// ── Kiểu dữ liệu cho request body tạo đơn hàng ─────────────────────────────

interface ToppingInput {
  topping_id: number;
  quantity?: number;
  topping_price?: number;
}

interface HalfInput {
  dish_id: number;
  order_half_note?: string;
  toppings?: ToppingInput[];
}

interface ComboSelectionInput {
  group_id: string;
  dish_price_id: string;
  is_half_half?: boolean;
  order_combo_note?: string;
  halves?: HalfInput[];
  toppings?: ToppingInput[];
}

interface OrderItemInput {
  type: 'regular' | 'half_half' | 'combo';
  dish_price_id?: string;
  combo_id?: number;
  quantity: number;
  order_price: number;
  order_item_note?: string;
  toppings?: ToppingInput[];
  halves?: HalfInput[];
  combo_selections?: ComboSelectionInput[];
}

export interface CreateOrderInput {
  user_id?: number | null;
  user_address_id?: number | null;
  payment_method: string;      // 'cod' | 'vietqr'
  total_price_dish: number;     // Tạm tính (giá món)
  shipping_fee?: number;
  discount_amount?: number;
  total_order: number;          // Tổng cộng
  order_note?: string;
  order_type: string;           // 'delivery' | 'pickup'
  pickup_time?: string;         // ISO string
  estimated_delivery_time?: string;
  // Thông tin khách hàng (cho khách chưa đăng nhập)
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  customer_address?: string;
  // Thông tin cửa hàng và vị trí giao hàng
  store_id?: number;
  customer_latitude?: number;
  customer_longitude?: number;
  shipping_distance_meters?: number;
  // Items
  items: OrderItemInput[];
  // Mã giảm giá
  voucher_code?: string | null;
  // GĐ2 — mã khách vãng lai của hệ gợi ý (localStorage) để gán đơn cho phiên gợi ý
  rec_guest_key?: string;
}

export class OrderService {

  // ── Tạo đơn hàng mới ────────────────────────────────────────────────────────

  /**
   * Tính lại toàn bộ giá đơn hàng từ cơ sở dữ liệu PostgreSQL (chống client sửa giá/số lượng).
   */
  static async verifyAndPriceOrderItems(items: OrderItemInput[]): Promise<{
    verifiedItems: OrderItemInput[];
    verifiedTotalPriceDish: number;
  }> {
    if (!Array.isArray(items) || items.length === 0) {
      throw Object.assign(new Error('Giỏ hàng trống, không thể đặt hàng'), { statusCode: 400 });
    }

    const dishPriceIds = new Set<string>();
    const comboIds = new Set<number>();
    const toppingIds = new Set<number>();
    const halfDishIds = new Set<number>();

    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
        throw Object.assign(new Error('Số lượng món không hợp lệ (từ 1 đến 100)'), { statusCode: 400 });
      }
      if (item.dish_price_id) dishPriceIds.add(String(item.dish_price_id));
      if (item.combo_id) comboIds.add(Number(item.combo_id));
      for (const t of item.toppings || []) toppingIds.add(Number(t.topping_id));
      for (const h of item.halves || []) {
        if (h.dish_id) halfDishIds.add(Number(h.dish_id));
        for (const t of h.toppings || []) toppingIds.add(Number(t.topping_id));
      }
      for (const sel of item.combo_selections || []) {
        if (sel.dish_price_id) dishPriceIds.add(String(sel.dish_price_id));
        for (const t of sel.toppings || []) toppingIds.add(Number(t.topping_id));
        for (const h of sel.halves || []) {
          if (h.dish_id) halfDishIds.add(Number(h.dish_id));
          for (const t of h.toppings || []) toppingIds.add(Number(t.topping_id));
        }
      }
    }

    const [dishPrices, toppings, combos, halfDishPrices] = await Promise.all([
      dishPriceIds.size > 0
        ? prisma.dishPrice.findMany({
            where: { dish_price_id: { in: [...dishPriceIds] } },
            include: { dish: { select: { dish_id: true, dish_status: true } } },
          })
        : Promise.resolve([]),
      toppingIds.size > 0
        ? prisma.topping.findMany({ where: { topping_id: { in: [...toppingIds] } } })
        : Promise.resolve([]),
      comboIds.size > 0
        ? prisma.combo.findMany({
            where: { combo_id: { in: [...comboIds] } },
            include: {
              groups: {
                include: {
                  combo_items: {
                    include: {
                      dish_price: {
                        include: { dish: { select: { dish_id: true, dish_status: true } } },
                      },
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      halfDishIds.size > 0
        ? prisma.dishPrice.findMany({
            where: { dish_id: { in: [...halfDishIds] } },
            include: { dish: { select: { dish_id: true, dish_status: true } } },
          })
        : Promise.resolve([]),
    ]);

    const dishPriceMap = new Map(dishPrices.map((dp) => [dp.dish_price_id, dp]));
    const toppingMap = new Map(toppings.map((t) => [t.topping_id, Math.max(0, Number(t.price_topping || 0))]));
    const comboMap = new Map(combos.map((c) => [c.combo_id, c]));

    const resolveToppings = (list?: ToppingInput[]): { sanitized: ToppingInput[]; total: number } => {
      if (!Array.isArray(list) || list.length === 0) return { sanitized: [], total: 0 };
      let total = 0;
      const sanitized: ToppingInput[] = [];
      for (const t of list) {
        const tid = Number(t.topping_id);
        if (!toppingMap.has(tid)) {
          throw Object.assign(new Error(`Topping #${tid} không tồn tại`), { statusCode: 400 });
        }
        const qty = Number.isInteger(Number(t.quantity)) && Number(t.quantity) > 0 ? Number(t.quantity) : 1;
        const unitPrice = toppingMap.get(tid)!;
        total += unitPrice * qty;
        sanitized.push({ topping_id: tid, quantity: qty, topping_price: unitPrice });
      }
      return { sanitized, total };
    };

    const findHalfDishPrice = (dishId: number, sizeId: number | null, crustId: number | null): number => {
      const candidates = halfDishPrices.filter((p) => p.dish_id === dishId);
      if (candidates.length === 0) {
        throw Object.assign(new Error(`Không tìm thấy bảng giá cho món nửa-nửa #${dishId}`), { statusCode: 400 });
      }
      if (candidates[0].dish?.dish_status === false) {
        throw Object.assign(new Error(`Món #${dishId} hiện đã ngừng phục vụ`), { statusCode: 400 });
      }
      const exact = candidates.find((p) => p.size_id === sizeId && p.crust_id === crustId);
      if (exact) return Math.max(0, Number(exact.dish_price || 0));
      const sameSize = sizeId ? candidates.find((p) => p.size_id === sizeId) : undefined;
      if (sameSize) return Math.max(0, Number(sameSize.dish_price || 0));
      return Math.max(0, Number(candidates[0].dish_price || 0));
    };

    let verifiedTotalPriceDish = 0;
    const verifiedItems: OrderItemInput[] = [];

    for (const item of items) {
      const quantity = Number(item.quantity);
      const itemToppings = resolveToppings(item.toppings);
      let unitPrice = 0;
      let verifiedHalves = item.halves;
      let verifiedComboSelections = item.combo_selections;

      if (item.type === 'regular') {
        const dp = item.dish_price_id ? dishPriceMap.get(String(item.dish_price_id)) : undefined;
        if (!dp) {
          throw Object.assign(new Error('Biến thể món ăn không hợp lệ hoặc không tồn tại'), { statusCode: 400 });
        }
        if (dp.dish?.dish_status === false) {
          throw Object.assign(new Error('Món ăn trong giỏ hàng hiện đã ngừng phục vụ'), { statusCode: 400 });
        }
        unitPrice = Math.max(0, Number(dp.dish_price || 0)) + itemToppings.total;
      } else if (item.type === 'half_half') {
        if (!item.halves || item.halves.length !== 2) {
          throw Object.assign(new Error('Pizza Nửa-Nửa cần chọn đủ 2 vị pizza'), { statusCode: 400 });
        }
        const baseDp = item.dish_price_id ? dishPriceMap.get(String(item.dish_price_id)) : undefined;
        const sizeId = baseDp?.size_id ?? null;
        const crustId = baseDp?.crust_id ?? null;
        const p1 = findHalfDishPrice(Number(item.halves[0].dish_id), sizeId, crustId);
        const p2 = findHalfDishPrice(Number(item.halves[1].dish_id), sizeId, crustId);

        let halvesToppingsTotal = 0;
        verifiedHalves = item.halves.map((h) => {
          const ht = resolveToppings(h.toppings);
          halvesToppingsTotal += ht.total;
          return { ...h, dish_id: Number(h.dish_id), toppings: ht.sanitized };
        });

        unitPrice = Math.round((p1 + p2) / 2) + itemToppings.total + halvesToppingsTotal;
      } else if (item.type === 'combo') {
        const combo = item.combo_id ? comboMap.get(Number(item.combo_id)) : undefined;
        if (!combo || combo.is_active === false) {
          throw Object.assign(new Error('Combo không tồn tại hoặc đã ngừng phục vụ'), { statusCode: 400 });
        }
        let extraItemsTotal = 0;
        let comboToppingsTotal = 0;
        const groupSelectionCounts = new Map<string, number>();

        verifiedComboSelections = (item.combo_selections || []).map((sel) => {
          const group = combo.groups.find((g) => g.group_id === sel.group_id);
          if (!group) {
            throw Object.assign(new Error('Nhóm món trong combo không hợp lệ'), { statusCode: 400 });
          }

          const nextCount = (groupSelectionCounts.get(group.group_id) || 0) + 1;
          const maxAllowed = Math.max(1, Number(group.max_select) || 1);
          if (nextCount > maxAllowed) {
            throw Object.assign(
              new Error(`Nhóm "${group.group_name}" chỉ cho phép chọn tối đa ${maxAllowed} món`),
              { statusCode: 400 }
            );
          }
          groupSelectionCounts.set(group.group_id, nextCount);

          if (sel.is_half_half) {
            if (!sel.halves || sel.halves.length !== 2) {
              throw Object.assign(new Error('Pizza Nửa-Nửa trong combo cần chọn đủ 2 vị pizza'), { statusCode: 400 });
            }
            const baseHhDp = sel.dish_price_id ? dishPriceMap.get(String(sel.dish_price_id)) : undefined;
            const h1Id = Number(sel.halves[0].dish_id);
            const h2Id = Number(sel.halves[1].dish_id);
            const findComboHalfItem = (dishId: number) =>
              group.combo_items.find(
                (ci) =>
                  ci.dish_price?.dish_id === dishId &&
                  (!baseHhDp?.size_id || ci.dish_price?.size_id === baseHhDp.size_id) &&
                  (!baseHhDp?.crust_id || ci.dish_price?.crust_id === baseHhDp.crust_id)
              ) || group.combo_items.find((ci) => ci.dish_price?.dish_id === dishId);

            const matched1 = findComboHalfItem(h1Id);
            const matched2 = findComboHalfItem(h2Id);
            if (!matched1 || !matched2) {
              throw Object.assign(
                new Error(`Món nửa-nửa được chọn không thuộc nhóm "${group.group_name}" của combo`),
                { statusCode: 400 }
              );
            }
            if (
              matched1.dish_price?.dish?.dish_status === false ||
              matched2.dish_price?.dish?.dish_status === false
            ) {
              throw Object.assign(new Error('Món trong combo hiện đã ngừng phục vụ'), { statusCode: 400 });
            }
            const item1Extra = Math.max(0, Number(matched1.price_extra || 0));
            const item2Extra = Math.max(0, Number(matched2.price_extra || 0));
            extraItemsTotal += Math.max(item1Extra, item2Extra);
          } else {
            const matchedItem = group.combo_items.find((ci) => ci.dish_price_id === sel.dish_price_id);
            if (!matchedItem) {
              throw Object.assign(
                new Error(`Món được chọn không thuộc nhóm "${group.group_name}" của combo`),
                { statusCode: 400 }
              );
            }
            if (matchedItem.dish_price?.dish?.dish_status === false) {
              throw Object.assign(new Error('Món trong combo hiện đã ngừng phục vụ'), { statusCode: 400 });
            }
            extraItemsTotal += Math.max(0, Number(matchedItem.price_extra || 0));
          }

          const selToppings = resolveToppings(sel.toppings);
          comboToppingsTotal += selToppings.total;

          const selHalves = (sel.halves || []).map((h) => {
            const ht = resolveToppings(h.toppings);
            comboToppingsTotal += ht.total;
            return { ...h, dish_id: Number(h.dish_id), toppings: ht.sanitized };
          });

          return {
            ...sel,
            toppings: selToppings.sanitized,
            halves: selHalves,
          };
        });

        unitPrice = Math.max(0, Number(combo.combo_price || 0)) + extraItemsTotal + itemToppings.total + comboToppingsTotal;
      } else {
        throw Object.assign(new Error('Loại sản phẩm trong đơn hàng không hợp lệ'), { statusCode: 400 });
      }

      const lineTotal = unitPrice * quantity;
      verifiedTotalPriceDish += lineTotal;

      verifiedItems.push({
        ...item,
        quantity,
        order_price: lineTotal,
        toppings: itemToppings.sanitized,
        halves: verifiedHalves,
        combo_selections: verifiedComboSelections,
      });
    }

    return { verifiedItems, verifiedTotalPriceDish };
  }

  /**
   * Tạo đơn hàng đầy đủ trong 1 transaction:
   * orders → order_items → order_item_toppings / order_item_combos / order_item_half
   */
  static async createOrder(input: CreateOrderInput) {
    // 0. Kiểm tra phương thức thanh toán và hình thức nhận hàng chặt chẽ
    if (input.payment_method !== 'cod' && input.payment_method !== 'vietqr') {
      throw Object.assign(new Error('Phương thức thanh toán không hợp lệ'), { statusCode: 400 });
    }
    if (input.order_type !== 'delivery' && input.order_type !== 'pickup') {
      throw Object.assign(new Error('Hình thức nhận hàng không hợp lệ'), { statusCode: 400 });
    }

    // 1. Xác minh địa chỉ đã lưu thuộc về đúng user_id đang đăng nhập
    if (input.user_address_id) {
      if (!input.user_id) {
        throw Object.assign(new Error('Không thể sử dụng sổ địa chỉ khi chưa đăng nhập'), { statusCode: 403 });
      }
      const savedAddr = await prisma.userAddress.findUnique({
        where: { user_address_id: Number(input.user_address_id) },
      });
      if (!savedAddr || savedAddr.user_id !== input.user_id) {
        throw Object.assign(new Error('Địa chỉ giao hàng không thuộc về tài khoản của bạn'), { statusCode: 403 });
      }
      if (!input.customer_address && savedAddr.address_line) {
        input.customer_address = savedAddr.address_line;
      }
    }

    // 2. Tính lại 100% giá món/topping/combo từ PostgreSQL (chống giả mạo giá từ client)
    const { verifiedItems, verifiedTotalPriceDish } = await OrderService.verifyAndPriceOrderItems(input.items);
    input.items = verifiedItems;
    input.total_price_dish = verifiedTotalPriceDish;

    // 3. Tự động tính và xác thực chi nhánh gần nhất + phí giao hàng trước khi mở transaction DB
    if (input.order_type === 'delivery') {
      try {
        const calc = await ShippingService.calculateShipping(
          input.customer_latitude ?? null,
          input.customer_longitude ?? null,
          input.customer_address ?? null
        );
        input.store_id = calc.store_id ?? input.store_id;
        input.shipping_fee = calc.shipping_fee;
        input.shipping_distance_meters = calc.distance_meters;
        if (calc.customer_latitude != null && calc.customer_longitude != null) {
          input.customer_latitude = calc.customer_latitude;
          input.customer_longitude = calc.customer_longitude;
        }
      } catch (err: any) {
        console.warn('[OrderService] Shipping geocode fallback to standard fee:', err?.message);
        input.shipping_fee = 20000;
      }
    } else {
      input.shipping_fee = 0;
      input.shipping_distance_meters = undefined;
    }

    // 4. Xác thực Voucher để tính discount_amount (KHÔNG tin discount_amount từ client, báo lỗi rõ nếu mã không hợp lệ)
    let voucherDiscount = 0;
    let validVoucherCode: string | null = null;
    if (input.voucher_code && input.voucher_code.trim()) {
      const vCheck = await VoucherService.validateVoucher(
        input.voucher_code,
        input.total_price_dish,
        input.shipping_fee || 0
      );
      if (!vCheck.valid) {
        throw Object.assign(new Error(vCheck.message || 'Mã giảm giá không hợp lệ'), { statusCode: 400 });
      }
      voucherDiscount = vCheck.discount_amount;
      validVoucherCode = vCheck.voucher?.code || input.voucher_code.trim().toUpperCase();
    }

    const totalDiscount = Math.max(0, voucherDiscount);
    input.discount_amount = Math.min(
      totalDiscount,
      input.total_price_dish + (input.shipping_fee || 0)
    );
    input.total_order = Math.max(0, input.total_price_dish + (input.shipping_fee || 0) - input.discount_amount);

    // Giữ chỗ lượt sử dụng voucher nguyên tử trước khi tạo đơn, hoàn trả nếu transaction lỗi
    let voucherReserved = false;
    if (validVoucherCode) {
      voucherReserved = await VoucherService.incrementVoucherUsage(validVoucherCode);
      if (!voucherReserved) {
        throw Object.assign(new Error('Mã giảm giá vừa hết lượt sử dụng hoặc đã ngừng áp dụng'), { statusCode: 400 });
      }
    }

    let order;
    try {
      order = await OrderService.createOrderTx(input);
    } catch (err) {
      if (voucherReserved && validVoucherCode) {
        await VoucherService.decrementVoucherUsage(validVoucherCode).catch(() => {});
      }
      throw err;
    }

    DailyDishSaleService.recordOrderSales(order.order_id, 1).catch(() => {});
    return order;
  }

  private static async createOrderTx(input: CreateOrderInput) {
    return prisma.$transaction(async (tx) => {
      // 1. Xử lý user_address nếu có address mới
      let userAddressId = input.user_address_id;

      if (!userAddressId && input.customer_address && input.user_id) {
        const addr = await tx.userAddress.create({
          data: {
            user_id: input.user_id,
            address_line: input.customer_address,
            is_default: false,
          },
        });
        userAddressId = addr.user_address_id;
      }

      // 2. Nếu chưa có user, không tạo guest user nữa, chỉ tạo address với user_id = null
      let userId = input.user_id || null;
      if (!userId) {
        // Tạo address cho guest nếu là delivery
        if (input.customer_address && !userAddressId) {
          const addr = await tx.userAddress.create({
            data: {
              user_id: null,
              address_line: input.customer_address,
              is_default: true,
            },
          });
          userAddressId = addr.user_address_id;
        }
      }

      // 3. (Bỏ tính năng kiểm tra & trừ tồn kho món ăn/topping)

      // Resolve customer details for orders table columns
      let customerName = input.customer_name;
      let customerPhone = input.customer_phone;
      let customerEmail = input.customer_email;

      if (userId && (!customerName || !customerPhone || !customerEmail)) {
        const u = await tx.user.findUnique({
          where: { user_id: userId },
          select: { username: true, phone: true, email: true }
        });
        if (u) {
          if (!customerName) customerName = u.username || 'Khách';
          if (!customerPhone) customerPhone = u.phone || '';
          if (!customerEmail) customerEmail = u.email || '';
        }
      }

      // Sử dụng thông tin chi nhánh, khoảng cách và phí giao hàng đã được tính tự động
      const storeId = input.store_id || null;
      const shippingFee = input.order_type === 'delivery' ? (input.shipping_fee || 0) : 0;
      const distanceMeters = input.order_type === 'delivery' ? (input.shipping_distance_meters ?? null) : null;

      // 4. Tạo đơn hàng
      const order = await tx.order.create({
        data: {
          user_id: userId || null,
          user_address_id: userAddressId || null,
          payment_method: input.payment_method,
          payment_status: 'pending',
          total_price_dish: input.total_price_dish,
          shipping_fee: shippingFee,
          discount_amount: input.discount_amount || 0,
          total_order: Math.max(0, input.total_price_dish + shippingFee - (input.discount_amount || 0)),
          order_note: input.order_note || null,
          order_status: 'pending',
          order_type: input.order_type,
          created_at: new Date(),
          estimated_delivery_time: input.estimated_delivery_time
            ? new Date(input.estimated_delivery_time)
            : null,
          pickup_time: input.pickup_time ? new Date(input.pickup_time) : null,
          customer_name: customerName || null,
          customer_phone: customerPhone || null,
          customer_email: customerEmail || null,
          store_id: storeId,
          customer_latitude: input.customer_latitude || null,
          customer_longitude: input.customer_longitude || null,
          shipping_distance_meters: distanceMeters,
        },
      });

      // 4. Tạo order items
      for (const item of input.items) {
        const orderItem = await tx.orderItem.create({
          data: {
            order_id: order.order_id,
            dish_price_id: item.dish_price_id || null,
            combo_id: item.combo_id || null,
            quantity: item.quantity,
            is_half_half: item.type === 'half_half',
            order_price: item.order_price,
            order_item_note: item.order_item_note || null,
          },
        });

        // 4a. Toppings cho order_item (món thường hoặc topping chung half-half)
        if (item.toppings && item.toppings.length > 0) {
          await tx.orderItemTopping.createMany({
            data: item.toppings.map((t) => ({
              order_item_id: orderItem.order_item_id,
              topping_id: t.topping_id,
              quantity: (t.quantity || 1) * item.quantity,
              topping_price: t.topping_price || 0,
              order_item_combo_id: null,
              order_item_half_id: null,
            })),
          });
        }

        // 4b. Half-half (pizza nửa nửa)
        if (item.type === 'half_half' && item.halves && item.halves.length > 0) {
          for (const half of item.halves) {
            const orderHalf = await tx.orderItemHalf.create({
              data: {
                order_item_id: orderItem.order_item_id,
                order_item_combo_id: null,
                dish_id: half.dish_id,
                order_half_note: half.order_half_note || null,
              },
            });

            // Topping cho nửa pizza
            if (half.toppings && half.toppings.length > 0) {
              await tx.orderItemTopping.createMany({
                data: half.toppings.map((t) => ({
                  order_item_id: null,
                  order_item_combo_id: null,
                  order_item_half_id: orderHalf.order_item_half_id,
                  topping_id: t.topping_id,
                  quantity: (t.quantity || 1) * item.quantity,
                  topping_price: t.topping_price || 0,
                })),
              });
            }
          }
        }

        // 4c. Combo selections
        if (item.type === 'combo' && item.combo_selections && item.combo_selections.length > 0) {
          for (const sel of item.combo_selections) {
            const orderCombo = await tx.orderItemCombo.create({
              data: {
                order_item_id: orderItem.order_item_id,
                group_id: sel.group_id,
                dish_price_id: sel.dish_price_id,
                is_half_half: sel.is_half_half || false,
                order_combo_note: sel.order_combo_note || null,
              },
            });

            // Half-half trong combo
            if (sel.is_half_half && sel.halves && sel.halves.length > 0) {
              for (const half of sel.halves) {
                const comboHalf = await tx.orderItemHalf.create({
                  data: {
                    order_item_id: null,
                    order_item_combo_id: orderCombo.order_item_combo_id,
                    dish_id: half.dish_id,
                    order_half_note: half.order_half_note || null,
                  },
                });

                if (half.toppings && half.toppings.length > 0) {
                  await tx.orderItemTopping.createMany({
                    data: half.toppings.map((t) => ({
                      order_item_id: null,
                      order_item_combo_id: null,
                      order_item_half_id: comboHalf.order_item_half_id,
                      topping_id: t.topping_id,
                      quantity: (t.quantity || 1) * item.quantity,
                      topping_price: t.topping_price || 0,
                    })),
                  });
                }
              }
            }

            // Topping cho lựa chọn combo
            if (sel.toppings && sel.toppings.length > 0) {
              await tx.orderItemTopping.createMany({
                data: sel.toppings.map((t) => ({
                  order_item_id: null,
                  order_item_combo_id: orderCombo.order_item_combo_id,
                  order_item_half_id: null,
                  topping_id: t.topping_id,
                  quantity: (t.quantity || 1) * item.quantity,
                  topping_price: t.topping_price || 0,
                })),
              });
            }
          }
        }
      }

      return order;
    });
  }

  /**
   * Khách hàng tự hủy đơn hàng (chỉ cho phép khi đơn còn đang chờ xác nhận và chưa thanh toán).
   */
  static async cancelOrder(order_id: number) {
    let wasCancelledNow = false;
    const updatedOrder = await prisma.$transaction(async (tx) => {
      // 1. Lấy chi tiết đơn hàng
      const order = await tx.order.findUnique({
        where: { order_id },
      });

      if (!order) {
        const notFoundErr: any = new Error('Không tìm thấy đơn hàng');
        notFoundErr.statusCode = 404;
        throw notFoundErr;
      }

      // Nếu đơn hàng đã bị hủy rồi, không làm gì thêm
      if (order.order_status === 'cancelled') {
        return order;
      }

      // Không cho phép khách tự hủy khi đã thanh toán thành công
      if (order.payment_status === 'paid') {
        const paidErr: any = new Error(
          'Đơn hàng đã thanh toán thành công, không thể tự hủy. Vui lòng liên hệ hotline cửa hàng để được hỗ trợ.'
        );
        paidErr.statusCode = 400;
        throw paidErr;
      }

      // Không cho phép khách tự hủy khi cửa hàng đã xác nhận / đang nướng bánh / đang giao
      const currentStatus = (order.order_status || 'pending').toLowerCase();
      if (currentStatus !== 'pending') {
        const statusErr: any = new Error(
          'Cửa hàng đã xác nhận và bắt đầu chế biến đơn hàng này. Vui lòng liên hệ hotline nếu cần hỗ trợ.'
        );
        statusErr.statusCode = 400;
        throw statusErr;
      }

      // Cập nhật trạng thái hủy đơn
      const cancelled = await tx.order.update({
        where: { order_id },
        data: {
          order_status: 'cancelled',
          cancelled_at: new Date()
        }
      });
      wasCancelledNow = true;
      return cancelled;
    });

    if (wasCancelledNow) {
      DailyDishSaleService.recordOrderSales(order_id, -1).catch(() => {});
    }
    return updatedOrder;
  }

  // ── Lấy chi tiết đơn hàng (JOIN đầy đủ 5 bảng) ──────────────────────────

  static cleanAddressLine(addressLine: string | null): string {
    if (!addressLine) return '';
    try {
      if (addressLine.startsWith('{') && addressLine.endsWith('}')) {
        const parsed = JSON.parse(addressLine);
        if (parsed && typeof parsed === 'object') {
          return parsed.address || '';
        }
      }
    } catch (e) {
      // Return original
    }
    return addressLine;
  }

  static async getOrderById(order_id: number) {
    const order = await prisma.order.findUnique({
      where: { order_id },
      include: {
        user: {
          select: {
            user_id: true,
            username: true,
            email: true,
            phone: true,
          },
        },
        user_address: true,
        store: true,
        items: {
          include: {
            toppings: true,
            combos: {
              include: {
                toppings: true,
                halves: {
                  include: {
                    order_item_toppings: true,
                  },
                },
              },
            },
            halves: {
              include: {
                order_item_toppings: true,
              },
            },
          },
        },
      },
    });

    if (order && order.user_address) {
      order.user_address.address_line = this.cleanAddressLine(order.user_address.address_line);
    }
    return order;
  }

  // ── Lấy danh sách đơn hàng theo user ──────────────────────────────────────

  static async getOrdersByUserId(user_id: number) {
    const orders = await prisma.order.findMany({
      where: { user_id },
      include: {
        user_address: true,
        store: true,
        items: {
          include: {
            dish_price: {
              include: {
                dish: true,
                size: true,
                crust: true,
              },
            },
            combo: true,
            toppings: {
              include: {
                topping: true,
              },
            },
            combos: {
              include: {
                dish_price: {
                  include: {
                    dish: true,
                    size: true,
                    crust: true,
                  },
                },
                toppings: {
                  include: {
                    topping: true,
                  },
                },
                halves: {
                  include: {
                    dish: true,
                    order_item_toppings: {
                      include: {
                        topping: true,
                      },
                    },
                  },
                },
              },
            },
            halves: {
              include: {
                dish: true,
                order_item_toppings: {
                  include: {
                    topping: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    for (const order of orders) {
      if (order.user_address) {
        order.user_address.address_line = this.cleanAddressLine(order.user_address.address_line);
      }
    }

    return orders;
  }

  // ── Lấy danh sách đơn hàng theo số điện thoại ────────────────────────────────

  static async getOrdersByPhone(phone: string) {
    const orders = await prisma.order.findMany({
      where: {
        OR: [
          { customer_phone: phone },
          {
            user: {
              phone: phone,
            },
          },
        ],
      },
      include: {
        user_address: true,
        store: true,
        items: {
          include: {
            dish_price: {
              include: {
                dish: true,
                size: true,
                crust: true,
              },
            },
            combo: true,
            toppings: {
              include: {
                topping: true,
              },
            },
            combos: {
              include: {
                dish_price: {
                  include: {
                    dish: true,
                    size: true,
                    crust: true,
                  },
                },
                toppings: {
                  include: {
                    topping: true,
                  },
                },
                halves: {
                  include: {
                    dish: true,
                    order_item_toppings: {
                      include: {
                        topping: true,
                      },
                    },
                  },
                },
              },
            },
            halves: {
              include: {
                dish: true,
                order_item_toppings: {
                  include: {
                    topping: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    for (const order of orders) {
      if (order.user_address) {
        order.user_address.address_line = this.cleanAddressLine(order.user_address.address_line);
      }
    }

    return orders;
  }

  // ── Cập nhật trạng thái ────────────────────────────────────────────────────

  static async updateOrderStatus(order_id: number, status: string) {
    const updateData: Record<string, unknown> = { order_status: status };

    if (status === 'shipped') updateData.shipped_at = new Date();
    if (status === 'arrived') updateData.arrived_at = new Date();
    if (status === 'completed') updateData.completed_at = new Date();

    return prisma.order.update({
      where: { order_id },
      data: updateData,
    });
  }

  /**
   * Đổi phương thức thanh toán cho đơn hàng đang chờ xử lý (ví dụ: đổi từ VietQR sang COD)
   */
  static async switchPaymentMethod(order_id: number, payment_method: 'cod' | 'vietqr') {
    const existing = await prisma.order.findUnique({
      where: { order_id },
    });
    if (!existing) {
      const err: any = new Error('Không tìm thấy đơn hàng');
      err.statusCode = 404;
      throw err;
    }
    if (existing.order_status === 'cancelled') {
      const err: any = new Error('Đơn hàng đã bị hủy, không thể đổi phương thức thanh toán');
      err.statusCode = 400;
      throw err;
    }
    if (existing.payment_status === 'paid') {
      const err: any = new Error('Đơn hàng đã thanh toán, không thể đổi phương thức thanh toán');
      err.statusCode = 400;
      throw err;
    }
    if ((existing.order_status || 'pending').toLowerCase() !== 'pending') {
      const err: any = new Error('Đơn hàng đã được cửa hàng xác nhận xử lý, không thể đổi phương thức thanh toán');
      err.statusCode = 400;
      throw err;
    }
    return prisma.order.update({
      where: { order_id },
      data: { payment_method },
    });
  }
}
