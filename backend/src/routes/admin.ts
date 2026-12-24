// Admin API routes — thống kê, quản lý đơn hàng, thực đơn, khách hàng...
import { Router } from 'express';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { checkRole } from '../middleware/checkRole';
import prisma from '../lib/prisma';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../utils/logger';
import { sendOrderConfirmedEmail, sendDeliveringEmail, sendDeliveredEmail } from '../services/emailService';
import {
  DashboardAnalyticsService,
  isDashboardAnalyticsRange,
} from '../services/dashboardAnalyticsService';
import { DailyDishSaleService } from '../services/dailyDishSaleService';
import { BasketAnalysisService } from '../services/basketAnalysisService';
import { Response } from 'express';

const router = Router();

// Tất cả route admin đều cần đăng nhập + role admin/cashier
router.use(verifyToken, checkRole('admin', 'cashier'));

// Middleware chỉ dành cho Quản trị viên (admin) đối với các thao tác ghi/xóa danh mục, thực đơn, cấu hình & dữ liệu gốc
const requireAdmin = checkRole('admin');

const VALID_ADMIN_ORDER_STATUSES = new Set([
  'pending',
  'confirmed',
  'preparing',
  'shipped',
  'delivering',
  'arrived',
  'completed',
  'cancelled',
]);

function parsePositiveInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function parsePagination(query: Record<string, unknown>, defaultLimit = 20, maxLimit = 100) {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(maxLimit, Math.floor(rawLimit))
      : defaultLimit;
  return { page, limit };
}

function isValidChatImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 255 || /\s/.test(trimmed)) return false;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/')
  );
}

function handleAdminMutationError(
  res: Response,
  err: unknown,
  fallbackMessage: string,
  logLabel: string
): void {
  const code = (err as { code?: string })?.code;
  if (code === 'P2003') {
    sendError(
      res,
      'Không thể thực hiện thao tác vì dữ liệu đang được tham chiếu bởi đơn hàng hoặc mục khác',
      409
    );
    return;
  }
  if (code === 'P2025') {
    sendError(res, 'Không tìm thấy bản ghi cần thao tác', 404);
    return;
  }
  if (code === 'P2002') {
    sendError(res, 'Dữ liệu bị trùng lặp, vui lòng kiểm tra lại', 409);
    return;
  }
  logger.error(logLabel, err);
  sendError(res, fallbackMessage, 500);
}

// ─── THỐNG KÊ TỔNG QUAN ─────────────────────────────────────────────────────

/**
 * GET /api/admin/stats
 * Lấy thống kê tổng quan (đồng bộ với dữ liệu bảng daily_dish_sale năm hiện hành)
 */
router.get('/stats', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rawYear = req.query.year ? parseInt(String(req.query.year), 10) : 2026;
    const requestedYear =
      Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : 2026;
    const [salesAnalytics, realCustomers, totalDishes] = await Promise.all([
      DailyDishSaleService.getDishSalesAnalytics({ year: requestedYear }),
      prisma.user.count({ where: { role: 'customer' } }),
      prisma.dish.count({ where: { dish_status: true, dish_id: { notIn: [62, 63, 64, 65] } } }),
    ]);

    const totalOrders = salesAnalytics.summary.totalOrdersSelectedYear || 0;
    const totalRevenue = salesAnalytics.summary.totalRevenueSelectedYear || 0;
    const totalPortions = salesAnalytics.summary.totalQuantitySelectedYear || 0;
    // Ước tính lượng khách hàng đã phục vụ đồng bộ theo quy mô đơn hàng
    const totalCustomers = Math.max(realCustomers, Math.round(totalOrders * 0.38));

    sendSuccess(res, {
      data: {
        totalOrders,
        totalRevenue,
        totalPortions,
        totalCustomers,
        totalDishes,
        overallYoYGrowthPercent: salesAnalytics.summary.overallYoYGrowthPercent || 0,
      },
    });
  } catch (err) {
    logger.error('Admin stats error:', err);
    sendError(res, 'Lỗi khi lấy thống kê', 500);
  }
});

/**
 * GET /api/admin/revenue
 * Doanh thu theo tháng trong năm hiện tại (múi giờ Việt Nam UTC+7, không vượt quá thời điểm hiện tại)
 */
router.get('/revenue', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const vnOffsetMs = 7 * 60 * 60 * 1000;
    const now = new Date();
    const nowVn = new Date(now.getTime() + vnOffsetMs);
    const year = nowVn.getUTCFullYear();
    const startOfYearUtc = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0) - vnOffsetMs);

    const orders = await prisma.order.findMany({
      where: {
        created_at: {
          gte: startOfYearUtc,
          lte: now,
        },
        order_status: { not: 'cancelled' },
      },
      select: {
        total_order: true,
        created_at: true,
      },
    });

    // Tổng hợp theo tháng (theo giờ Việt Nam UTC+7)
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      revenue: 0,
      orders: 0,
    }));

    orders.forEach((order) => {
      if (order.created_at) {
        const month = new Date(order.created_at.getTime() + vnOffsetMs).getUTCMonth();
        monthly[month].revenue += order.total_order || 0;
        monthly[month].orders += 1;
      }
    });

    sendSuccess(res, { data: monthly });
  } catch (err) {
    logger.error('Admin revenue error:', err);
    sendError(res, 'Lỗi khi lấy doanh thu', 500);
  }
});

/**
 * GET /api/admin/dashboard-analytics?range=7d|30d|12m
 * Dữ liệu tổng hợp cho biểu đồ dashboard admin.
 */
router.get('/dashboard-analytics', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const requestedRange = req.query.range;
    if (requestedRange !== undefined && !isDashboardAnalyticsRange(requestedRange)) {
      sendError(
        res,
        'Khoảng thời gian không hợp lệ. Chỉ hỗ trợ today, yesterday, 7d, 30d hoặc 12m',
        400
      );
      return;
    }

    const range = requestedRange === undefined ? '12m' : requestedRange;
    const analytics = await DashboardAnalyticsService.getAnalytics(range);
    sendSuccess(res, { data: analytics });
  } catch (err) {
    logger.error('Admin dashboard analytics error:', err);
    sendError(res, 'Lỗi khi lấy dữ liệu dashboard', 500);
  }
});

// ─── QUẢN LÝ ĐƠN HÀNG ──────────────────────────────────────────────────────

/**
 * GET /api/admin/orders
 * Danh sách đơn hàng (pagination + filter)
 */
router.get('/orders', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { page, limit } = parsePagination(req.query as Record<string, unknown>, 20, 100);
    const status = req.query.status as string | undefined;
    const userId = req.query.userId as string | undefined;
    const phone = req.query.phone as string | undefined;
    const date = req.query.date as string | undefined;
    const yearParam = req.query.year ? parseInt(req.query.year as string, 10) : undefined;
    const monthParam = req.query.month ? parseInt(req.query.month as string, 10) : undefined;

    const baseWhereWithoutStatus: Record<string, any> = {};
    if (userId && userId !== 'null') {
      const parsedUid = parsePositiveInt(userId);
      if (!parsedUid) {
        sendError(res, 'Mã người dùng không hợp lệ', 400);
        return;
      }
      baseWhereWithoutStatus.user_id = parsedUid;
    } else if (phone) {
      baseWhereWithoutStatus.OR = [
        { customer_phone: phone },
        { user: { phone } }
      ];
    }

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const start = new Date(`${date}T00:00:00.000+07:00`);
      const end = new Date(`${date}T23:59:59.999+07:00`);
      baseWhereWithoutStatus.created_at = {
        gte: start,
        lte: end,
      };
    } else if (yearParam && yearParam >= 2020 && yearParam <= 2100) {
      const startMonth = monthParam && monthParam >= 1 && monthParam <= 12 ? monthParam : 1;
      const endMonth = monthParam && monthParam >= 1 && monthParam <= 12 ? monthParam : 12;
      const daysInEndMonth = new Date(Date.UTC(yearParam, endMonth, 0)).getUTCDate();
      const sm = String(startMonth).padStart(2, '0');
      const em = String(endMonth).padStart(2, '0');
      const ed = String(daysInEndMonth).padStart(2, '0');
      baseWhereWithoutStatus.created_at = {
        gte: new Date(`${yearParam}-${sm}-01T00:00:00.000+07:00`),
        lte: new Date(`${yearParam}-${em}-${ed}T23:59:59.999+07:00`),
      };
    }

    const where: Record<string, any> = { ...baseWhereWithoutStatus };
    if (status) where.order_status = status;

    const [orders, total, statusGroups, yearRows] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          user: { select: { user_id: true, username: true, email: true, phone: true } },
          user_address: true,
          store: true,
          items: {
            include: {
              order: false,
              dish_price: {
                include: {
                  dish: { select: { dish_name: true, image: true } },
                },
              },
              combo: { select: { combo_name: true, image_combo: true } },
            },
          },
        },
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.order.count({ where }),
      prisma.order.groupBy({
        where: baseWhereWithoutStatus,
        by: ['order_status'],
        _count: { order_id: true },
      }),
      prisma.$queryRawUnsafe<Array<{ yr: number; cnt: number }>>(`
        SELECT
          EXTRACT(YEAR FROM (created_at AT TIME ZONE 'UTC') + INTERVAL '7 hours')::int AS yr,
          COUNT(*)::int AS cnt
        FROM orders
        WHERE created_at IS NOT NULL
        GROUP BY 1
        ORDER BY 1 DESC
      `),
    ]);

    let allTotal = 0;
    let completedCount = 0;
    let processingCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;
    for (const g of statusGroups) {
      const cnt = g._count.order_id || 0;
      allTotal += cnt;
      const st = String(g.order_status || '').toLowerCase();
      if (st === 'completed') completedCount += cnt;
      else if (st === 'cancelled') cancelledCount += cnt;
      else {
        processingCount += cnt;
        if (st === 'pending') pendingCount += cnt;
      }
    }

    // Đếm số đơn hoàn thành trong quá khứ theo user_id hoặc SĐT để gắn nhãn độ tin cậy khách hàng
    const userIds = Array.from(new Set(orders.map((o) => o.user_id).filter((id): id is number => id != null)));
    const guestPhones = Array.from(
      new Set(
        orders
          .filter((o) => !o.user_id && o.customer_phone)
          .map((o) => String(o.customer_phone).trim())
          .filter(Boolean)
      )
    );

    const [userCompletedGroups, phoneCompletedGroups] = await Promise.all([
      userIds.length > 0
        ? prisma.order.groupBy({
            by: ['user_id'],
            where: { user_id: { in: userIds }, order_status: 'completed' },
            _count: { order_id: true },
          })
        : Promise.resolve([]),
      guestPhones.length > 0
        ? prisma.order.groupBy({
            by: ['customer_phone'],
            where: { customer_phone: { in: guestPhones }, order_status: 'completed' },
            _count: { order_id: true },
          })
        : Promise.resolve([]),
    ]);

    const completedByUser = new Map<number, number>();
    for (const g of userCompletedGroups) {
      if (g.user_id != null) completedByUser.set(g.user_id, g._count.order_id || 0);
    }
    const completedByPhone = new Map<string, number>();
    for (const g of phoneCompletedGroups) {
      if (g.customer_phone) completedByPhone.set(g.customer_phone.trim(), g._count.order_id || 0);
    }

    const enrichedOrders = orders.map((o) => {
      const completed_order_count =
        o.user_id != null
          ? completedByUser.get(o.user_id) || 0
          : o.customer_phone
            ? completedByPhone.get(o.customer_phone.trim()) || 0
            : 0;
      return { ...o, completed_order_count };
    });

    const yearCounts: Record<number, number> = {};
    for (const r of yearRows) {
      if (r.yr) yearCounts[r.yr] = Number(r.cnt) || 0;
    }

    sendSuccess(res, {
      data: {
        orders: enrichedOrders,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        yearCounts,
        stats: {
          total: allTotal,
          completed: completedCount,
          processing: processingCount,
          pending: pendingCount,
          cancelled: cancelledCount,
        },
      },
    });
  } catch (err) {
    logger.error('Admin orders error:', err);
    sendError(res, 'Lỗi khi lấy danh sách đơn hàng', 500);
  }
});

/**
 * PATCH /api/admin/orders/:id/status
 * Cập nhật trạng thái đơn hàng
 */
router.patch('/orders/:id/status', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const orderId = parsePositiveInt(req.params.id);
    if (!orderId) {
      sendError(res, 'Mã đơn hàng không hợp lệ', 400);
      return;
    }

    const { order_status, discount_amount, shipping_fee, estimated_delivery_time } = req.body || {};
    if (typeof order_status !== 'string' || !VALID_ADMIN_ORDER_STATUSES.has(order_status)) {
      sendError(res, 'Trạng thái đơn hàng không hợp lệ', 400);
      return;
    }

    let parsedDiscount: number | undefined;
    if (discount_amount !== undefined) {
      const n = Number(discount_amount);
      if (!Number.isFinite(n) || n < 0) {
        sendError(res, 'Số tiền giảm giá không hợp lệ', 400);
        return;
      }
      parsedDiscount = Math.round(n);
    }

    let parsedShipping: number | undefined;
    if (shipping_fee !== undefined) {
      const n = Number(shipping_fee);
      if (!Number.isFinite(n) || n < 0) {
        sendError(res, 'Phí giao hàng không hợp lệ', 400);
        return;
      }
      parsedShipping = Math.round(n);
    }

    let parsedEta: Date | null | undefined;
    if (estimated_delivery_time !== undefined) {
      if (estimated_delivery_time === null || estimated_delivery_time === '') {
        parsedEta = null;
      } else {
        const dt = new Date(estimated_delivery_time);
        if (isNaN(dt.getTime())) {
          sendError(res, 'Thời gian giao dự kiến không hợp lệ', 400);
          return;
        }
        parsedEta = dt;
      }
    }

    const currentOrder = await prisma.order.findUnique({
      where: { order_id: orderId },
      select: {
        order_status: true,
        order_type: true,
        total_price_dish: true,
        discount_amount: true,
        shipping_fee: true,
        confirmed_at: true,
        preparing_at: true,
        estimated_delivery_time: true,
        pickup_time: true,
      },
    });

    if (!currentOrder) {
      sendError(res, 'Không tìm thấy đơn hàng', 404);
      return;
    }

    if (currentOrder.order_status === 'cancelled' && order_status !== 'cancelled') {
      sendError(res, 'Không thể chuyển đơn hàng đã hủy sang trạng thái khác', 400);
      return;
    }

    const now = new Date();
    const isPickup = currentOrder.order_type === 'pickup';
    const statusChanged = order_status !== currentOrder.order_status;
    const updateData: Record<string, unknown> = { order_status };

    // Tự động cập nhật timestamp tương ứng và điền bù các mốc trung gian nếu nhảy bước
    if (order_status === 'confirmed') {
      updateData.confirmed_at = currentOrder.confirmed_at || now;
      if (parsedEta === undefined && !isPickup && !currentOrder.estimated_delivery_time) {
        updateData.estimated_delivery_time = new Date(now.getTime() + 30 * 60 * 1000);
      }
      if (isPickup && !currentOrder.pickup_time) {
        updateData.pickup_time = new Date(now.getTime() + 25 * 60 * 1000);
      }
    }
    if (order_status === 'preparing') {
      if (!currentOrder.confirmed_at) updateData.confirmed_at = now;
      updateData.preparing_at = now;
    }
    if (order_status === 'shipped') {
      if (!currentOrder.confirmed_at) updateData.confirmed_at = now;
      if (!currentOrder.preparing_at) updateData.preparing_at = now;
      updateData.shipped_at = now;
      if (!isPickup && parsedEta === undefined) {
        updateData.estimated_delivery_time = new Date(now.getTime() + 15 * 60 * 1000);
      }
    }
    if (order_status === 'arrived') updateData.arrived_at = now;
    if (order_status === 'completed') {
      updateData.completed_at = now;
      updateData.payment_status = 'paid'; // Tự động chuyển trạng thái thanh toán thành đã thanh toán
    }
    if (order_status === 'cancelled') updateData.cancelled_at = now;

    if (parsedDiscount !== undefined) updateData.discount_amount = parsedDiscount;
    if (parsedShipping !== undefined) {
      updateData.shipping_fee = isPickup ? 0 : parsedShipping;
    }
    if (parsedEta !== undefined) {
      updateData.estimated_delivery_time = parsedEta;
    }

    // Nếu thay đổi discount hay shipping fee, tính lại total_order
    if (parsedDiscount !== undefined || parsedShipping !== undefined) {
      const total_price_dish = currentOrder.total_price_dish || 0;
      const finalDiscount =
        parsedDiscount !== undefined ? parsedDiscount : (currentOrder.discount_amount || 0);
      const finalShipping = isPickup
        ? 0
        : parsedShipping !== undefined
          ? parsedShipping
          : currentOrder.shipping_fee || 0;
      updateData.total_order = Math.max(0, total_price_dish + finalShipping - finalDiscount);
    }

    const order = await prisma.order.update({
      where: { order_id: orderId },
      data: updateData,
    });

    if (order_status === 'cancelled' && currentOrder.order_status !== 'cancelled') {
      DailyDishSaleService.recordOrderSales(orderId, -1).catch(() => {});
    }

    // Chỉ gửi email bất đồng bộ khi trạng thái thực sự thay đổi (tránh spam email trùng lặp)
    if (statusChanged) {
      if (order_status === 'confirmed') {
        sendOrderConfirmedEmail(orderId).catch((err: unknown) =>
          logger.error(`Email xác nhận đơn ${orderId} thất bại:`, err)
        );
      } else if (order_status === 'shipped') {
        sendDeliveringEmail(orderId).catch((err: unknown) =>
          logger.error(`Email đang giao đơn ${orderId} thất bại:`, err)
        );
      } else if (order_status === 'completed') {
        sendDeliveredEmail(orderId).catch((err: unknown) =>
          logger.error(`Email giao thành công đơn ${orderId} thất bại:`, err)
        );
      }
    }

    sendSuccess(res, { data: order, message: 'Cập nhật trạng thái thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật đơn hàng', 'Admin update order error:');
  }
});

function cleanAddressLine(addressLine: string | null): string {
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

/**
 * GET /api/admin/orders/:id
 * Chi tiết đơn hàng (JOIN đầy đủ 5 bảng order)
 */
router.get('/orders/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const orderId = parsePositiveInt(req.params.id);
    if (!orderId) {
      sendError(res, 'Mã đơn hàng không hợp lệ', 400);
      return;
    }
    const order = await prisma.order.findUnique({
      where: { order_id: orderId },
      include: {
        user: { select: { user_id: true, username: true, email: true, phone: true } },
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
    });

    if (!order) {
      sendError(res, 'Không tìm thấy đơn hàng', 404);
      return;
    }

    const orderData = JSON.parse(JSON.stringify(order));

    if (orderData.user_address) {
      orderData.user_address.address_line = cleanAddressLine(orderData.user_address.address_line);
    }

    // Enrich combo selections with quantity from ComboGroup
    if (orderData.items) {
      for (const item of orderData.items) {
        if (item.combo_id && item.combos) {
          for (const sel of item.combos) {
            if (sel.group_id) {
              const group = await prisma.comboGroup.findUnique({
                where: { group_id: sel.group_id }
              });
              sel.quantity = group?.max_select || 1;
            } else {
              sel.quantity = 1;
            }

            // Happy Family Combo + Pepsi override
            const dishName = sel.dish_price?.dish?.dish_name || '';
            const comboName = item.combo?.combo_name || '';
            if (comboName.toLowerCase().includes('happy family') && dishName.toLowerCase() === 'pepsi') {
              sel.quantity = 4;
            }
          }
        }
      }
    }

    // Bổ sung số đơn đã hoàn thành trước đó của khách để hiển thị độ tin cậy trên modal chi tiết
    let completedOrderCount = 0;
    if (order.user_id != null) {
      completedOrderCount = await prisma.order.count({
        where: { user_id: order.user_id, order_status: 'completed' },
      });
    } else if (order.customer_phone) {
      completedOrderCount = await prisma.order.count({
        where: { customer_phone: order.customer_phone.trim(), order_status: 'completed' },
      });
    }
    orderData.completed_order_count = completedOrderCount;

    sendSuccess(res, { data: orderData });
  } catch (err) {
    logger.error('Admin order detail error:', err);
    sendError(res, 'Lỗi khi lấy chi tiết đơn hàng', 500);
  }
});

// ─── QUẢN LÝ DANH MỤC ──────────────────────────────────────────────────────

/**
 * GET /api/admin/categories
 */
router.get('/categories', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const categories = await prisma.category.findMany({
      include: { _count: { select: { dishes: true, combos: true } } },
      orderBy: { category_id: 'asc' },
    });
    sendSuccess(res, { data: categories });
  } catch (err) {
    logger.error('Admin categories error:', err);
    sendError(res, 'Lỗi khi lấy danh mục', 500);
  }
});

/**
 * POST /api/admin/categories
 */
router.post('/categories', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const category_name = typeof req.body?.category_name === 'string' ? req.body.category_name.trim() : '';
    if (!category_name) {
      sendError(res, 'Tên danh mục không được để trống', 400);
      return;
    }
    const category = await prisma.category.create({ data: { category_name } });
    sendSuccess(res, { data: category, message: 'Tạo danh mục thành công' }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi tạo danh mục', 'Admin create category error:');
  }
});

/**
 * PUT /api/admin/categories/:id
 */
router.put('/categories/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã danh mục không hợp lệ', 400);
      return;
    }
    const category_name = typeof req.body?.category_name === 'string' ? req.body.category_name.trim() : '';
    if (!category_name) {
      sendError(res, 'Tên danh mục không được để trống', 400);
      return;
    }
    const category = await prisma.category.update({
      where: { category_id: id },
      data: { category_name },
    });
    sendSuccess(res, { data: category, message: 'Cập nhật danh mục thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật danh mục', 'Admin update category error:');
  }
});

/**
 * DELETE /api/admin/categories/:id
 */
router.delete('/categories/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã danh mục không hợp lệ', 400);
      return;
    }
    await prisma.category.delete({ where: { category_id: id } });
    sendSuccess(res, { message: 'Xóa danh mục thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa danh mục', 'Admin delete category error:');
  }
});

// ─── QUẢN LÝ MÓN ĂN ────────────────────────────────────────────────────────

/**
 * GET /api/admin/dishes
 */
router.get('/dishes', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const dishes = await prisma.dish.findMany({
      include: {
        category: { select: { category_name: true } },
        prices: {
          include: {
            size: { select: { size_name: true } },
            crust: { select: { crust_name: true } },
          },
        },
      },
      orderBy: { dish_id: 'asc' },
    });
    sendSuccess(res, { data: dishes });
  } catch (err) {
    logger.error('Admin dishes error:', err);
    sendError(res, 'Lỗi khi lấy món ăn', 500);
  }
});

/**
 * POST /api/admin/dishes
 */
router.post('/dishes', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { dish_name, category_id, image, ingredient, dish_status, dish_type } = req.body || {};
    const trimmedName = typeof dish_name === 'string' ? dish_name.trim() : '';
    if (!trimmedName) {
      sendError(res, 'Tên món ăn không được để trống', 400);
      return;
    }
    const dish = await prisma.dish.create({
      data: {
        dish_name: trimmedName,
        category_id,
        image,
        ingredient,
        dish_status: dish_status ?? true,
        dish_type: dish_type || 'man',
      },
    });
    sendSuccess(res, { data: dish, message: 'Tạo món ăn thành công' }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi tạo món ăn', 'Admin create dish error:');
  }
});

/**
 * PUT /api/admin/dishes/:id
 */
router.put('/dishes/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã món ăn không hợp lệ', 400);
      return;
    }
    const { dish_name, category_id, image, ingredient, dish_status, dish_type } = req.body || {};
    const dish = await prisma.dish.update({
      where: { dish_id: id },
      data: {
        ...(dish_name !== undefined && { dish_name: String(dish_name).trim() }),
        category_id,
        image,
        ingredient,
        dish_status,
        ...(dish_type !== undefined && { dish_type }),
      },
    });
    sendSuccess(res, { data: dish, message: 'Cập nhật món ăn thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật món ăn', 'Admin update dish error:');
  }
});

/**
 * DELETE /api/admin/dishes/:id
 */
router.delete('/dishes/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã món ăn không hợp lệ', 400);
      return;
    }
    await prisma.dish.delete({ where: { dish_id: id } });
    sendSuccess(res, { message: 'Xóa món ăn thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa món ăn', 'Admin delete dish error:');
  }
});

/**
 * PUT /api/admin/dish-prices/:id
 * Cập nhật biến thể giá (size, crust, giá)
 */
router.put('/dish-prices/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      sendError(res, 'Mã biến thể không hợp lệ', 400);
      return;
    }
    const { size_id, crust_id, dish_price } = req.body || {};
    if (dish_price !== undefined && (!Number.isFinite(Number(dish_price)) || Number(dish_price) < 0)) {
      sendError(res, 'Giá món không hợp lệ', 400);
      return;
    }
    const updated = await prisma.dishPrice.update({
      where: { dish_price_id: id },
      data: {
        ...(size_id !== undefined && { size_id }),
        ...(crust_id !== undefined && { crust_id }),
        ...(dish_price !== undefined && { dish_price: Math.round(Number(dish_price)) }),
      },
    });
    sendSuccess(res, { data: updated, message: 'Cập nhật biến thể thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật biến thể', 'Admin update dish-price error:');
  }
});

/**
 * POST /api/admin/dish-prices
 * Tạo biến thể giá mới cho món ăn
 */
router.post('/dish-prices', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { dish_price_id, dish_id, size_id, crust_id, dish_price } = req.body || {};
    const parsedPrice = Number(dish_price ?? 0);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      sendError(res, 'Giá món không hợp lệ', 400);
      return;
    }
    const created = await prisma.dishPrice.create({
      data: {
        dish_price_id,
        dish_id,
        size_id: size_id || null,
        crust_id: crust_id || null,
        dish_price: Math.round(parsedPrice),
      },
    });
    sendSuccess(res, { data: created, message: 'Tạo biến thể thành công' }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi tạo biến thể', 'Admin create dish-price error:');
  }
});

// ─── QUẢN LÝ SIZE / CRUST / TOPPING ─────────────────────────────────────────

// GET sizes
router.get('/sizes', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sizes = await prisma.size.findMany({ orderBy: { size_id: 'asc' } });
    sendSuccess(res, { data: sizes });
  } catch (err) {
    sendError(res, 'Lỗi', 500);
  }
});

// POST sizes
router.post('/sizes', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const size_name = typeof req.body?.size_name === 'string' ? req.body.size_name.trim() : '';
    if (!size_name) {
      sendError(res, 'Tên kích cỡ không được để trống', 400);
      return;
    }
    const size = await prisma.size.create({
      data: { size_name, is_visible: req.body?.is_visible ?? true }
    });
    sendSuccess(res, { data: size, message: 'Thêm kích cỡ thành công' }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi thêm kích cỡ', 'Admin create size error:');
  }
});

// PUT sizes/:id
router.put('/sizes/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã kích cỡ không hợp lệ', 400);
      return;
    }
    const { size_name, is_visible } = req.body || {};
    const size = await prisma.size.update({
      where: { size_id: id },
      data: { ...(size_name !== undefined && { size_name: String(size_name).trim() }), is_visible },
    });
    sendSuccess(res, { data: size, message: 'Cập nhật kích cỡ thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật kích cỡ', 'Admin update size error:');
  }
});

// DELETE sizes/:id
router.delete('/sizes/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã kích cỡ không hợp lệ', 400);
      return;
    }
    await prisma.size.delete({ where: { size_id: id } });
    sendSuccess(res, { message: 'Xóa kích cỡ thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa kích cỡ', 'Admin delete size error:');
  }
});

// GET crusts
router.get('/crusts', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const crusts = await prisma.crust.findMany({ orderBy: { crust_id: 'asc' } });
    sendSuccess(res, { data: crusts });
  } catch (err) {
    sendError(res, 'Lỗi', 500);
  }
});

// POST crusts
router.post('/crusts', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const crust_name = typeof req.body?.crust_name === 'string' ? req.body.crust_name.trim() : '';
    if (!crust_name) {
      sendError(res, 'Tên đế bánh không được để trống', 400);
      return;
    }
    const crust = await prisma.crust.create({
      data: { crust_name, is_visible: req.body?.is_visible ?? true }
    });
    sendSuccess(res, { data: crust, message: 'Thêm đế bánh thành công' }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi thêm đế bánh', 'Admin create crust error:');
  }
});

// PUT crusts/:id
router.put('/crusts/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã đế bánh không hợp lệ', 400);
      return;
    }
    const { crust_name, is_visible } = req.body || {};
    const crust = await prisma.crust.update({
      where: { crust_id: id },
      data: { ...(crust_name !== undefined && { crust_name: String(crust_name).trim() }), is_visible },
    });
    sendSuccess(res, { data: crust, message: 'Cập nhật đế bánh thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật đế bánh', 'Admin update crust error:');
  }
});

// DELETE crusts/:id
router.delete('/crusts/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã đế bánh không hợp lệ', 400);
      return;
    }
    await prisma.crust.delete({ where: { crust_id: id } });
    sendSuccess(res, { message: 'Xóa đế bánh thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa đế bánh', 'Admin delete crust error:');
  }
});

// GET toppings
router.get('/toppings', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const toppings = await prisma.topping.findMany({
      include: { sizes: { select: { size_name: true } } },
      orderBy: { topping_id: 'asc' },
    });
    sendSuccess(res, { data: toppings });
  } catch (err) {
    sendError(res, 'Lỗi', 500);
  }
});

// POST toppings
router.post('/toppings', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { topping_name, price_topping, is_for_pizza, is_for_spaghetti, size_id } = req.body || {};
    const trimmedName = typeof topping_name === 'string' ? topping_name.trim() : '';
    if (!trimmedName) {
      sendError(res, 'Tên topping không được để trống', 400);
      return;
    }
    const parsedPrice = Number(price_topping ?? 0);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      sendError(res, 'Giá topping không hợp lệ', 400);
      return;
    }
    const topping = await prisma.topping.create({
      data: {
        topping_name: trimmedName,
        price_topping: Math.round(parsedPrice),
        is_for_pizza: is_for_pizza ?? true,
        is_for_spaghetti: is_for_spaghetti ?? false,
        size_id: size_id || null,
      },
    });
    sendSuccess(res, { data: topping, message: 'Thêm topping thành công' }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi thêm topping', 'Admin create topping error:');
  }
});

// PUT toppings/:id
router.put('/toppings/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã topping không hợp lệ', 400);
      return;
    }
    const { topping_name, price_topping, is_for_pizza, is_for_spaghetti, size_id } = req.body || {};
    const parsedPrice = Number(price_topping ?? 0);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      sendError(res, 'Giá topping không hợp lệ', 400);
      return;
    }
    const topping = await prisma.topping.update({
      where: { topping_id: id },
      data: {
        ...(topping_name !== undefined && { topping_name: String(topping_name).trim() }),
        price_topping: Math.round(parsedPrice),
        is_for_pizza,
        is_for_spaghetti,
        size_id: size_id || null,
      },
    });
    sendSuccess(res, { data: topping, message: 'Cập nhật topping thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật topping', 'Admin update topping error:');
  }
});

// DELETE toppings/:id
router.delete('/toppings/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã topping không hợp lệ', 400);
      return;
    }
    await prisma.topping.delete({ where: { topping_id: id } });
    sendSuccess(res, { message: 'Xóa topping thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa topping', 'Admin delete topping error:');
  }
});

// ─── QUẢN LÝ COMBO ──────────────────────────────────────────────────────────

router.get('/combos', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const combos = await prisma.combo.findMany({
      include: {
        categories: { select: { category_name: true } },
        groups: {
          orderBy: { group_id: 'asc' },
          include: {
            combo_items: {
              include: { dish_price: { include: { dish: true, size: true, crust: true } } },
            },
          },
        },
      },
      orderBy: { combo_id: 'asc' },
    });
    sendSuccess(res, { data: combos });
  } catch (err) {
    logger.error('Admin combos error:', err);
    sendError(res, 'Lỗi khi lấy combos', 500);
  }
});

/**
 * POST /api/admin/combos
 */
router.post('/combos', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { combo_name, combo_price, description, is_active, category_id, image_combo, groups } = req.body || {};
    const trimmedComboName = typeof combo_name === 'string' ? combo_name.trim() : '';
    const parsedComboPrice = Number(combo_price);
    if (!trimmedComboName) {
      sendError(res, 'Tên combo không được để trống', 400);
      return;
    }
    if (!Number.isFinite(parsedComboPrice) || parsedComboPrice < 0) {
      sendError(res, 'Giá combo không hợp lệ', 400);
      return;
    }

    // Đảm bảo sequence combo_id & combo_item_id luôn đồng bộ với MAX(id) kể cả sau khi import dữ liệu mẫu
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('combos', 'combo_id'), GREATEST(COALESCE((SELECT MAX(combo_id) FROM combos), 0), 1), (SELECT COUNT(*) > 0 FROM combos))`
    );
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('combo_items', 'combo_item_id'), GREATEST(COALESCE((SELECT MAX(combo_item_id) FROM combo_items), 0), 1), (SELECT COUNT(*) > 0 FROM combo_items))`
    );

    const combo = await prisma.$transaction(async (tx) => {
      const newCombo = await tx.combo.create({
        data: {
          combo_name: trimmedComboName,
          combo_price: Math.round(parsedComboPrice),
          description: description || null,
          is_active: is_active ?? true,
          category_id: category_id || null,
          image_combo: image_combo || null,
        },
      });

      if (groups && Array.isArray(groups)) {
        for (const g of groups) {
          const groupId = `cg_${newCombo.combo_id}_${Math.random().toString(36).substring(2, 9)}`;
          const newGroup = await tx.comboGroup.create({
            data: {
              group_id: groupId,
              combo_id: newCombo.combo_id,
              group_name: g.group_name,
              min_select: g.min_select ?? 1,
              max_select: g.max_select ?? 1,
            },
          });

          if (g.items && Array.isArray(g.items)) {
            for (const item of g.items) {
              await tx.comboItem.create({
                data: {
                  group_id: newGroup.group_id,
                  dish_price_id: item.dish_price_id,
                  price_extra: item.price_extra || 0,
                },
              });
            }
          }
        }
      }

      return newCombo;
    });

    BasketAnalysisService.clearCache();
    sendSuccess(res, { data: combo, message: 'Tạo combo thành công' }, 201);
  } catch (err: any) {
    handleAdminMutationError(res, err, 'Lỗi khi tạo combo', 'Admin create combo error:');
  }
});

/**
 * PUT /api/admin/combos/:id
 */
router.put('/combos/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã combo không hợp lệ', 400);
      return;
    }
    const { combo_name, combo_price, description, is_active, category_id, image_combo, groups } = req.body || {};
    const trimmedComboName = typeof combo_name === 'string' ? combo_name.trim() : '';
    const parsedComboPrice = Number(combo_price);
    if (!trimmedComboName) {
      sendError(res, 'Tên combo không được để trống', 400);
      return;
    }
    if (!Number.isFinite(parsedComboPrice) || parsedComboPrice < 0) {
      sendError(res, 'Giá combo không hợp lệ', 400);
      return;
    }

    const combo = await prisma.$transaction(async (tx) => {
      const updated = await tx.combo.update({
        where: { combo_id: id },
        data: {
          combo_name: trimmedComboName,
          combo_price: Math.round(parsedComboPrice),
          description: description || null,
          is_active: is_active ?? true,
          category_id: category_id || null,
          image_combo: image_combo || null,
        },
      });

      // Xóa groups cũ (cascade xóa items)
      await tx.comboGroup.deleteMany({ where: { combo_id: id } });

      // Tạo lại groups mới
      if (groups && Array.isArray(groups)) {
        for (const g of groups) {
          const groupId = `cg_${id}_${Math.random().toString(36).substring(2, 9)}`;
          const newGroup = await tx.comboGroup.create({
            data: {
              group_id: groupId,
              combo_id: id,
              group_name: g.group_name,
              min_select: g.min_select ?? 1,
              max_select: g.max_select ?? 1,
            },
          });

          if (g.items && Array.isArray(g.items)) {
            for (const item of g.items) {
              await tx.comboItem.create({
                data: {
                  group_id: newGroup.group_id,
                  dish_price_id: item.dish_price_id,
                  price_extra: item.price_extra || 0,
                },
              });
            }
          }
        }
      }

      return updated;
    });

    BasketAnalysisService.clearCache();
    sendSuccess(res, { data: combo, message: 'Cập nhật combo thành công' });
  } catch (err: any) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật combo', 'Admin update combo error:');
  }
});

/**
 * DELETE /api/admin/combos/:id
 */
router.delete('/combos/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã combo không hợp lệ', 400);
      return;
    }
    await prisma.combo.delete({ where: { combo_id: id } });
    BasketAnalysisService.clearCache();
    sendSuccess(res, { message: 'Xóa combo thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa combo', 'Admin delete combo error:');
  }
});

// ─── QUẢN LÝ CHI NHÁNH ──────────────────────────────────────────────────────

router.get('/stores', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const stores = await prisma.store.findMany({ orderBy: { store_id: 'asc' } });
    sendSuccess(res, { data: stores });
  } catch (err) {
    sendError(res, 'Lỗi', 500);
  }
});

// POST stores
router.post('/stores', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { store_name, address, hotline, latitude, longitude, is_active } = req.body || {};
    if (!store_name || !String(store_name).trim()) {
      sendError(res, 'Tên chi nhánh không được để trống', 400);
      return;
    }
    // Validate coordinates if provided (must be within Vietnam bounds)
    const hasLat = latitude != null && String(latitude).trim() !== '';
    const hasLon = longitude != null && String(longitude).trim() !== '';
    const lat = hasLat ? parseFloat(String(latitude)) : null;
    const lon = hasLon ? parseFloat(String(longitude)) : null;
    if (lat != null && (isNaN(lat) || lat < 8 || lat > 24)) {
      sendError(res, 'Vĩ độ (latitude) không hợp lệ. Phải nằm trong khoảng 8-24 cho Việt Nam.', 400);
      return;
    }
    if (lon != null && (isNaN(lon) || lon < 102 || lon > 110)) {
      sendError(res, 'Kinh độ (longitude) không hợp lệ. Phải nằm trong khoảng 102-110 cho Việt Nam.', 400);
      return;
    }
    const store = await prisma.store.create({
      data: {
        store_name: String(store_name).trim(),
        address: address ? String(address).trim() : null,
        hotline: hotline ? String(hotline).trim() : null,
        latitude: lat,
        longitude: lon,
        is_active: is_active ?? true,
      },
    });
    // Warn if coordinates missing (needed for delivery fee calculation)
    const warning = (lat == null || lon == null) ? ' [Cảnh báo] Thiếu tọa độ GPS - chức năng tính phí giao hàng sẽ không hoạt động cho chi nhánh này.' : '';
    sendSuccess(res, { data: store, message: 'Thêm chi nhánh thành công' + warning }, 201);
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi thêm chi nhánh', 'Admin create store error:');
  }
});

// PUT stores/:id
router.put('/stores/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã chi nhánh không hợp lệ', 400);
      return;
    }
    const { store_name, address, hotline, latitude, longitude, is_active } = req.body || {};
    if (!store_name || !String(store_name).trim()) {
      sendError(res, 'Tên chi nhánh không được để trống', 400);
      return;
    }
    // Validate coordinates if provided (must be within Vietnam bounds)
    const hasLat = latitude != null && String(latitude).trim() !== '';
    const hasLon = longitude != null && String(longitude).trim() !== '';
    const lat = hasLat ? parseFloat(String(latitude)) : null;
    const lon = hasLon ? parseFloat(String(longitude)) : null;
    if (lat != null && (isNaN(lat) || lat < 8 || lat > 24)) {
      sendError(res, 'Vĩ độ (latitude) không hợp lệ. Phải nằm trong khoảng 8-24 cho Việt Nam.', 400);
      return;
    }
    if (lon != null && (isNaN(lon) || lon < 102 || lon > 110)) {
      sendError(res, 'Kinh độ (longitude) không hợp lệ. Phải nằm trong khoảng 102-110 cho Việt Nam.', 400);
      return;
    }
    const store = await prisma.store.update({
      where: { store_id: id },
      data: {
        store_name: String(store_name).trim(),
        address: address ? String(address).trim() : null,
        hotline: hotline ? String(hotline).trim() : null,
        latitude: lat,
        longitude: lon,
        is_active,
      },
    });
    const warning = (lat == null || lon == null) ? ' [Cảnh báo] Thiếu tọa độ GPS - chức năng tính phí giao hàng sẽ không hoạt động cho chi nhánh này.' : '';
    sendSuccess(res, { data: store, message: 'Cập nhật chi nhánh thành công' + warning });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật chi nhánh', 'Admin update store error:');
  }
});

// DELETE stores/:id
router.delete('/stores/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã chi nhánh không hợp lệ', 400);
      return;
    }
    await prisma.store.delete({ where: { store_id: id } });
    sendSuccess(res, { message: 'Xóa chi nhánh thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa chi nhánh', 'Admin delete store error:');
  }
});

// ─── QUẢN LÝ KHÁCH HÀNG ─────────────────────────────────────────────────────

router.get('/customers', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { page, limit } = parsePagination(req.query as Record<string, unknown>, 20, 100);

    const [registeredCustomers, guestOrders] = await Promise.all([
      prisma.user.findMany({
        where: { role: 'customer' },
        select: {
          user_id: true, username: true, email: true, phone: true,
          user_status: true, created_at: true, role: true,
          _count: { select: { orders: true } },
        },
        orderBy: { created_at: 'desc' },
      }),
      prisma.order.findMany({
        where: { user_id: null },
        select: {
          customer_name: true,
          customer_phone: true,
          customer_email: true,
          created_at: true,
        },
        orderBy: { created_at: 'desc' },
      }),
    ]);

    // Aggregate guests by phone or email
    const guestsMap = new Map<string, any>();
    for (const order of guestOrders) {
      const phone = order.customer_phone?.trim();
      const email = order.customer_email?.trim();
      const key = phone || email || 'unknown';
      if (key === 'unknown') continue;

      const existing = guestsMap.get(key);
      if (existing) {
        existing._count.orders += 1;
        if (order.created_at && new Date(order.created_at) > new Date(existing.created_at)) {
          existing.created_at = order.created_at;
        }
      } else {
        guestsMap.set(key, {
          user_id: null, // Identifies as guest
          username: order.customer_name?.trim() || 'Khách vãng lai',
          email: email || '',
          phone: phone || '',
          user_status: true,
          created_at: order.created_at || new Date(),
          role: 'guest',
          _count: { orders: 1 },
        });
      }
    }

    const guests = Array.from(guestsMap.values());

    // Merge and sort by created_at desc
    const allCustomers = [...registeredCustomers, ...guests].sort((a, b) => {
      const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return dateB - dateA;
    });

    const total = allCustomers.length;
    const paginated = allCustomers.slice((page - 1) * limit, page * limit);
    const lockedCount = registeredCustomers.filter((c) => !c.user_status).length;

    sendSuccess(res, {
      data: {
        customers: paginated,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        stats: {
          total,
          registered: registeredCustomers.length,
          guests: guests.length,
          locked: lockedCount,
        },
      },
    });
  } catch (err) {
    logger.error('Admin customers error:', err);
    sendError(res, 'Lỗi khi lấy khách hàng', 500);
  }
});

/**
 * PATCH /api/admin/customers/:id/status
 * Tạm khóa hoặc mở khóa tài khoản khách hàng (không xóa cứng để bảo toàn lịch sử đơn hàng)
 */
router.patch('/customers/:id/status', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã khách hàng không hợp lệ', 400);
      return;
    }

    if (typeof req.body?.user_status !== 'boolean') {
      sendError(res, 'Trạng thái user_status phải là kiểu boolean', 400);
      return;
    }

    const nextStatus: boolean = req.body.user_status;

    const existing = await prisma.user.findUnique({
      where: { user_id: id },
      select: { user_id: true, username: true, email: true, role: true, user_status: true },
    });

    if (!existing) {
      sendError(res, 'Không tìm thấy tài khoản khách hàng', 404);
      return;
    }

    if (existing.role !== 'customer') {
      sendError(res, 'Không thể thay đổi trạng thái tài khoản quản trị tại mục này', 403);
      return;
    }

    const updated = await prisma.user.update({
      where: { user_id: id },
      data: { user_status: nextStatus },
      select: {
        user_id: true,
        username: true,
        email: true,
        user_status: true,
      },
    });

    logger.info(
      `Admin #${req.user?.user_id} ${nextStatus ? 'mở khóa' : 'tạm khóa'} tài khoản khách hàng #${id} (${existing.email || existing.username})`
    );

    sendSuccess(res, {
      data: updated,
      message: nextStatus ? 'Đã mở khóa tài khoản khách hàng' : 'Đã tạm khóa tài khoản khách hàng',
    });
  } catch (err) {
    logger.error('Admin update customer status error:', err);
    sendError(res, 'Lỗi khi cập nhật trạng thái tài khoản khách hàng', 500);
  }
});

// ─── QUẢN LÝ ĐÁNH GIÁ ───────────────────────────────────────────────────────

router.get('/reviews', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { page, limit } = parsePagination(req.query as Record<string, unknown>, 20, 100);

    const [reviews, total] = await Promise.all([
      prisma.shopReview.findMany({
        include: {
          user: { select: { username: true, email: true } },
          order: { select: { order_id: true, total_order: true } },
        },
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.shopReview.count(),
    ]);

    sendSuccess(res, {
      data: { reviews, total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    logger.error('Admin reviews error:', err);
    sendError(res, 'Lỗi khi lấy đánh giá', 500);
  }
});

/**
 * PATCH /api/admin/reviews/:id
 * Cập nhật trạng thái hiển thị hoặc nội dung phản hồi đánh giá
 */
router.patch('/reviews/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã đánh giá không hợp lệ', 400);
      return;
    }
    const { is_visible, shop_reply } = req.body || {};

    const updateData: Record<string, any> = {};
    if (is_visible !== undefined) updateData.is_visible = Boolean(is_visible);
    if (shop_reply !== undefined) {
      updateData.shop_reply = shop_reply === null ? null : String(shop_reply);
    }

    const updated = await prisma.shopReview.update({
      where: { review_id: id },
      data: updateData,
    });

    sendSuccess(res, { data: updated, message: 'Cập nhật đánh giá thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật đánh giá', 'Admin update review error:');
  }
});

/**
 * DELETE /api/admin/reviews/:id
 * Xóa hoàn toàn đánh giá khỏi hệ thống
 */
router.delete('/reviews/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      sendError(res, 'Mã đánh giá không hợp lệ', 400);
      return;
    }
    await prisma.shopReview.delete({
      where: { review_id: id },
    });
    sendSuccess(res, { message: 'Xóa đánh giá thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa đánh giá', 'Admin delete review error:');
  }
});

/**
 * GET /api/admin/top-dishes
 * Top món ăn bán chạy (tổng hợp đồng bộ theo dish_id từ bảng daily_dish_sale, loại bỏ món nội bộ)
 */
router.get('/top-dishes', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ dish_id: number; dish_name: string; image: string | null; total_sold: number }>
    >(`
      SELECT
        d.dish_id::int AS dish_id,
        d.dish_name,
        d.image,
        COALESCE(SUM(dds.quantity_sold), 0)::int AS total_sold
      FROM daily_dish_sale dds
      JOIN dishes d ON d.dish_id = dds.dish_id
      WHERE d.dish_status = true
        AND d.dish_id NOT IN (62, 63, 64, 65)
        AND dds.sale_date <= CURRENT_DATE
      GROUP BY d.dish_id, d.dish_name, d.image
      ORDER BY total_sold DESC, d.dish_id ASC
      LIMIT 10
    `);

    const dishDetails = rows.map((r) => ({
      dish_id: r.dish_id,
      dish_name: r.dish_name,
      size: '',
      image: r.image,
      total_sold: Number(r.total_sold) || 0,
    }));

    sendSuccess(res, { data: dishDetails });
  } catch (err) {
    logger.error('Admin top dishes error:', err);
    sendError(res, 'Lỗi', 500);
  }
});

// ─── QUẢN LÝ CHAT TRỰC TUYẾN (ADMIN LIVE CHAT) ────────────────────────────────

/**
 * GET /api/admin/chat/rooms
 * Lấy danh sách các phòng chat kèm tin nhắn cuối và số lượng tin nhắn chưa đọc
 */
router.get('/chat/rooms', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rooms = await prisma.chatRoom.findMany({
      include: {
        customer: {
          select: {
            user_id: true,
            username: true,
            email: true,
            phone: true,
            avatar: true,
            addresses: {
              select: {
                address_line: true,
                is_default: true
              }
            }
          }
        },
        messages: {
          orderBy: { created_at: 'desc' },
          take: 1,
          include: {
            images: true,
          },
        },
      },
      orderBy: { updated_at: 'desc' },
    });

    // Tính toán số lượng tin nhắn chưa đọc (từ khách hàng gửi) cho từng phòng
    const roomsWithUnreadCount = await Promise.all(
      rooms.map(async (room) => {
        const unreadCount = await prisma.message.count({
          where: {
            room_id: room.room_id,
            sender_type: 'customer',
            is_read: false,
          },
        });
        return {
          ...room,
          unreadCount,
        };
      })
    );

    sendSuccess(res, { data: roomsWithUnreadCount });
  } catch (err) {
    logger.error('Admin fetch chat rooms error:', err);
    sendError(res, 'Lỗi khi lấy danh sách phòng chat', 500);
  }
});

/**
 * GET /api/admin/chat/rooms/:roomId/messages
 * Lấy lịch sử tin nhắn chi tiết trong một phòng
 */
router.get('/chat/rooms/:roomId/messages', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const roomId = parseInt(String(req.params.roomId));
    if (isNaN(roomId)) {
      sendError(res, 'Mã phòng chat không hợp lệ', 400);
      return;
    }

    const messages = await prisma.message.findMany({
      where: { room_id: roomId },
      include: {
        images: true,
        sender: { select: { user_id: true, username: true, avatar: true } },
      },
      orderBy: { created_at: 'asc' },
    });

    sendSuccess(res, { data: messages });
  } catch (err) {
    logger.error('Admin fetch chat messages error:', err);
    sendError(res, 'Lỗi khi lấy lịch sử tin nhắn', 500);
  }
});

/**
 * POST /api/admin/chat/rooms/:roomId/messages
 * Admin gửi tin nhắn phản hồi cho khách
 */
router.post('/chat/rooms/:roomId/messages', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const roomId = parsePositiveInt(req.params.roomId);
    const { message_text, image_urls } = req.body || {};
    const adminUser = req.user; // Lấy thông tin admin đăng nhập từ middleware

    if (!roomId) {
      sendError(res, 'Mã phòng không hợp lệ', 400);
      return;
    }

    const trimmedText = typeof message_text === 'string' ? message_text.trim() : '';
    let sanitizedImages: string[] = [];
    if (image_urls !== undefined) {
      if (!Array.isArray(image_urls)) {
        sendError(res, 'Danh sách hình ảnh không hợp lệ', 400);
        return;
      }
      if (image_urls.length > 5) {
        sendError(res, 'Chỉ được gửi tối đa 5 hình ảnh mỗi tin nhắn', 400);
        return;
      }
      for (const url of image_urls) {
        if (!isValidChatImageUrl(url)) {
          sendError(res, 'Đường dẫn hình ảnh không hợp lệ', 400);
          return;
        }
        sanitizedImages.push(url.trim());
      }
    }

    if (!trimmedText && sanitizedImages.length === 0) {
      sendError(res, 'Tin nhắn hoặc hình ảnh là bắt buộc', 400);
      return;
    }

    const room = await prisma.chatRoom.findUnique({
      where: { room_id: roomId }
    });

    if (!room) {
      sendError(res, 'Phòng chat không tồn tại', 404);
      return;
    }

    // Nếu phòng ở trạng thái pending hoặc closed, đổi sang active khi admin phản hồi
    const nextStatus = room.room_status !== 'active' ? 'active' : undefined;

    const message = await prisma.$transaction(async (tx) => {
      const newMsg = await tx.message.create({
        data: {
          room_id: roomId,
          sender_type: 'admin',
          sender_id: adminUser?.user_id || null,
          message_text: trimmedText,
          is_read: true, // Tin nhắn admin tự động xem như đã đọc
        },
      });

      if (sanitizedImages.length > 0) {
        for (const url of sanitizedImages) {
          await tx.messageImage.create({
            data: {
              message_id: newMsg.message_id,
              image_url: url,
            },
          });
        }
      }

      await tx.chatRoom.update({
        where: { room_id: roomId },
        data: {
          updated_at: new Date(),
          ...(nextStatus && { room_status: nextStatus }),
        },
      });

      return newMsg;
    });

    const fullMessage = await prisma.message.findUnique({
      where: { message_id: message.message_id },
      include: {
        images: true,
        sender: { select: { user_id: true, username: true, avatar: true } },
      },
    });

    sendSuccess(res, { data: fullMessage, message: 'Gửi tin nhắn phản hồi thành công' }, 201);
  } catch (err) {
    logger.error('Admin send message error:', err);
    sendError(res, 'Lỗi khi gửi phản hồi', 500);
  }
});

/**
 * PATCH /api/admin/chat/rooms/:roomId/status
 * Cập nhật trạng thái phòng chat (pending, active, closed)
 */
router.patch('/chat/rooms/:roomId/status', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const roomId = parseInt(String(req.params.roomId));
    const { room_status } = req.body;

    if (isNaN(roomId)) {
      sendError(res, 'Mã phòng không hợp lệ', 400);
      return;
    }

    if (!['pending', 'active', 'closed'].includes(room_status)) {
      sendError(res, 'Trạng thái phòng không hợp lệ', 400);
      return;
    }

    const updatedRoom = await prisma.chatRoom.update({
      where: { room_id: roomId },
      data: {
        room_status,
        updated_at: new Date(),
      },
    });

    sendSuccess(res, { data: updatedRoom, message: 'Cập nhật trạng thái phòng thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi cập nhật trạng thái phòng', 'Admin update room status error:');
  }
});

/**
 * PATCH /api/admin/chat/rooms/:roomId/read
 * Đánh dấu toàn bộ tin nhắn từ khách hàng trong phòng là đã đọc
 */
router.patch('/chat/rooms/:roomId/read', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const roomId = parseInt(String(req.params.roomId));
    if (isNaN(roomId)) {
      sendError(res, 'Mã phòng không hợp lệ', 400);
      return;
    }

    await prisma.message.updateMany({
      where: {
        room_id: roomId,
        sender_type: 'customer',
        is_read: false,
      },
      data: {
        is_read: true,
      },
    });

    sendSuccess(res, { message: 'Đánh dấu đã đọc thành công' });
  } catch (err) {
    logger.error('Admin mark read error:', err);
    sendError(res, 'Lỗi khi đánh dấu đã đọc', 500);
  }
});

/**
 * DELETE /api/admin/chat/rooms/:roomId
 * Xóa cuộc hội thoại (tự động cascade xóa tin nhắn và ảnh tin nhắn nhờ DB onDelete Cascade)
 */
router.delete('/chat/rooms/:roomId', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  const roomId = parsePositiveInt(req.params.roomId);
  if (!roomId) {
    sendError(res, 'Mã phòng không hợp lệ', 400);
    return;
  }

  try {
    await prisma.chatRoom.delete({
      where: { room_id: roomId }
    });

    sendSuccess(res, { message: 'Xóa cuộc hội thoại thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi khi xóa cuộc hội thoại', 'Admin delete chat room error:');
  }
});

// ==========================================
// RECOMMENDATION ADMIN ROUTES
// ==========================================

/**
 * GET /api/admin/recommendations/stats
 * Thống kê hệ thống gợi ý món ăn (Thuật toán Khai phá Luật kết hợp Apriori + Kiểm duyệt Admin sang Khách hàng)
 */
router.get('/recommendations/stats', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { getPopularDishes, getTopRatedDishes } = await import('../services/recommendationService');

    const [popular, topRated, aprioriStats, pairingGroupsCount, activeCombosCount] = await Promise.all([
      getPopularDishes(10),
      getTopRatedDishes(10),
      BasketAnalysisService.computeCoOccurrence({ minAttachRate: 0.1, minLift: 1.0 }),
      prisma.dishPairing.count(),
      prisma.combo.count({ where: { is_active: true } }),
    ]);

    sendSuccess(res, {
      data: {
        popular,
        topRated,
        overview: {
          coreAlgorithmsCount: 1,
          utilityFeaturesCount: 5,
          totalTransactions: aprioriStats.totalOrders,
          frequentItemsL1Count: aprioriStats.frequentItemsL1Count,
          qualifiedItemsetsCount:
            aprioriStats.qualifiedPairs.size + aprioriStats.qualifiedTriples.size,
          qualifiedRulesCount: aprioriStats.relations.length,
          pairingGroupsCount,
          activeCombosCount,
        },
      },
    });
  } catch (err) {
    logger.error('Admin recommendation stats error:', err);
    sendError(res, 'Lỗi lấy thống kê đề xuất', 500);
  }
});

// ==========================================
// DISH PAIRING ADMIN ROUTES (Kết hợp món ăn)
// ==========================================

/**
 * GET /api/admin/dish-pairings
 * Danh sách nhóm kết hợp (có phân trang, tìm kiếm)
 */
router.get('/dish-pairings', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { page, limit } = parsePagination(req.query as Record<string, unknown>, 10, 100);
    const skip = (page - 1) * limit;
    const search = req.query.search ? String(req.query.search) : '';

    const whereClause: any = {};
    if (search) {
      whereClause.OR = [
        { reason: { contains: search, mode: 'insensitive' } },
        { items: { some: { dish: { dish_name: { contains: search, mode: 'insensitive' } } } } }
      ];
    }

    const [total, pairings, allItems] = await Promise.all([
      prisma.dishPairing.count({ where: whereClause }),
      prisma.dishPairing.findMany({
        where: whereClause,
        include: {
          items: {
            include: {
              dish: {
                include: { category: true }
              }
            }
          }
        },
        orderBy: { created_at: 'desc' },
        skip,
        take: limit
      }),
      prisma.dishPairing.findMany({
        select: {
          items: { select: { dish_id: true } }
        }
      })
    ]);

    const totalAllGroups = allItems.length;
    const uniqueDishes = new Set(allItems.flatMap((g) => g.items.map((i) => i.dish_id))).size;
    const totalItemRefs = allItems.reduce((sum, g) => sum + g.items.length, 0);
    const avgItemsPerGroup = totalAllGroups > 0 ? Number((totalItemRefs / totalAllGroups).toFixed(1)) : 0;

    sendSuccess(res, {
      data: {
        pairings,
        total,
        page,
        limit,
        summary: {
          totalAllGroups,
          uniqueDishes,
          avgItemsPerGroup,
        },
      },
    });
  } catch (err) {
    logger.error('Admin dish-pairings list error:', err);
    sendError(res, 'Lỗi lấy danh sách kết hợp món', 500);
  }
});

/**
 * POST /api/admin/dish-pairings
 * Tạo nhóm kết hợp mới
 * Body: { reason: string, dish_ids: number[] }
 */
router.post('/dish-pairings', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { reason, dish_ids } = req.body || {};

    if (!dish_ids || !Array.isArray(dish_ids)) {
      sendError(res, 'Cần ít nhất 2 món ăn để tạo nhóm kết hợp', 400);
      return;
    }

    const uniqueDishIds = Array.from(
      new Set(dish_ids.map((id: unknown) => parsePositiveInt(id)).filter((id): id is number => id !== null))
    );
    if (uniqueDishIds.length < 2) {
      sendError(res, 'Cần ít nhất 2 món ăn hợp lệ khác nhau để tạo nhóm kết hợp', 400);
      return;
    }

    const pairing = await prisma.dishPairing.create({
      data: {
        reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
        items: {
          create: uniqueDishIds.map((id) => ({ dish_id: id }))
        }
      },
      include: {
        items: {
          include: {
            dish: { include: { category: true } }
          }
        }
      }
    });

    BasketAnalysisService.clearCache();
    sendSuccess(res, { data: pairing, message: 'Tạo nhóm kết hợp thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi tạo nhóm kết hợp', 'Admin create dish-pairing error:');
  }
});

/**
 * PUT /api/admin/dish-pairings/:id
 * Cập nhật nhóm kết hợp
 * Body: { reason: string, dish_ids: number[] }
 */
router.put('/dish-pairings/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const pairingId = parsePositiveInt(req.params.id);
    if (!pairingId) {
      sendError(res, 'ID nhóm kết hợp không hợp lệ', 400);
      return;
    }

    const { reason, dish_ids } = req.body || {};
    if (!dish_ids || !Array.isArray(dish_ids)) {
      sendError(res, 'Cần ít nhất 2 món ăn để cập nhật nhóm kết hợp', 400);
      return;
    }

    const uniqueDishIds = Array.from(
      new Set(dish_ids.map((id: unknown) => parsePositiveInt(id)).filter((id): id is number => id !== null))
    );
    if (uniqueDishIds.length < 2) {
      sendError(res, 'Cần ít nhất 2 món ăn hợp lệ khác nhau để cập nhật nhóm kết hợp', 400);
      return;
    }

    // Thực hiện nguyên tử trong $transaction để không mất dữ liệu cũ nếu cập nhật lỗi
    const pairing = await prisma.$transaction(async (tx) => {
      const existing = await tx.dishPairing.findUnique({ where: { pairing_id: pairingId } });
      if (!existing) {
        const notFoundErr = new Error('NOT_FOUND') as Error & { code?: string };
        notFoundErr.code = 'P2025';
        throw notFoundErr;
      }

      await tx.dishPairingItem.deleteMany({
        where: { pairing_id: pairingId }
      });

      return tx.dishPairing.update({
        where: { pairing_id: pairingId },
        data: {
          reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
          items: {
            create: uniqueDishIds.map((id) => ({ dish_id: id }))
          }
        },
        include: {
          items: {
            include: {
              dish: { include: { category: true } }
            }
          }
        }
      });
    });

    BasketAnalysisService.clearCache();
    sendSuccess(res, { data: pairing, message: 'Cập nhật nhóm kết hợp thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi cập nhật nhóm kết hợp', 'Admin update dish-pairing error:');
  }
});

/**
 * DELETE /api/admin/dish-pairings/:id
 * Xóa nhóm kết hợp
 */
router.delete('/dish-pairings/:id', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const pairingId = parsePositiveInt(req.params.id);
    if (!pairingId) {
      sendError(res, 'ID nhóm kết hợp không hợp lệ', 400);
      return;
    }

    await prisma.dishPairing.delete({
      where: { pairing_id: pairingId }
    });

    BasketAnalysisService.clearCache();
    sendSuccess(res, { message: 'Xóa nhóm kết hợp thành công' });
  } catch (err) {
    handleAdminMutationError(res, err, 'Lỗi xóa nhóm kết hợp', 'Admin delete dish-pairing error:');
  }
});

/**
 * GET /api/admin/dishes-list
 * Lấy danh sách món ăn ngắn gọn để chọn trong form kết hợp
 */
router.get('/dishes-list', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const dishes = await prisma.dish.findMany({
      where: { dish_status: true, dish_id: { notIn: [62, 63, 64, 65] } },
      select: {
        dish_id: true,
        dish_name: true,
        image: true,
        dish_type: true,
        category: { select: { category_name: true } }
      },
      orderBy: { dish_name: 'asc' }
    });

    sendSuccess(res, { data: dishes });
  } catch (err) {
    logger.error('Admin dishes-list error:', err);
    sendError(res, 'Lỗi lấy danh sách món', 500);
  }
});

// ─── THỐNG KÊ BÁN HÀNG MÓN LẺ & DỰ BÁO (daily_dish_sale) ──────────────────

/**
 * GET /api/admin/dish-sales/analytics
 * Thống kê sản lượng bán của từng món lẻ (đã tách Combo thành các món lẻ),
 * so sánh các năm, tìm tháng bán chạy nhất / ít nhất và dự báo tháng tiếp theo.
 */
router.get('/dish-sales/analytics', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const year = req.query.year ? parseInt(String(req.query.year)) : undefined;
    const compareYear = req.query.compareYear ? parseInt(String(req.query.compareYear)) : undefined;
    const categoryId = req.query.categoryId ? parseInt(String(req.query.categoryId)) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const trendFilter = req.query.trendFilter ? String(req.query.trendFilter) : undefined;

    const data = await DailyDishSaleService.getDishSalesAnalytics({
      year,
      compareYear,
      categoryId,
      search,
      trendFilter,
    });

    sendSuccess(res, { data });
  } catch (err) {
    logger.error('Admin dish-sales analytics error:', err);
    sendError(res, 'Lỗi khi tải thống kê bán hàng món lẻ', 500);
  }
});

/**
 * GET /api/admin/dish-sales/daily
 * Lấy danh sách bản ghi bảng daily_dish_sale theo ngày (hỗ trợ lọc theo dishId, từ ngày - đến ngày, phân trang)
 */
router.get('/dish-sales/daily', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const dishId = req.query.dishId ? parsePositiveInt(req.query.dishId) ?? undefined : undefined;
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
    const { page, limit } = parsePagination(req.query as Record<string, unknown>, 25, 100);

    const data = await DailyDishSaleService.getDailyDishSaleRecords({
      dishId,
      startDate,
      endDate,
      page,
      limit,
    });

    sendSuccess(res, { data });
  } catch (err) {
    logger.error('Admin dish-sales daily error:', err);
    sendError(res, 'Lỗi khi tải dữ liệu bán hàng theo ngày', 500);
  }
});

let dishSalesRefreshPromise: Promise<{
  mode: 'sync' | 'reseed';
  totalInsertedRows: number;
}> | null = null;

/**
 * POST /api/admin/dish-sales/seed
 * Làm mới & đồng bộ dữ liệu bán hàng vào bảng daily_dish_sale.
 * Mặc định chạy đồng bộ nhanh (chống timeout/OOM); chỉ xóa & tạo lại 52k đơn mô phỏng khi chưa có dữ liệu hoặc truyền forceReseed=true.
 */
router.post('/dish-sales/seed', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const forceReseed = req.body?.forceReseed === true;

    if (!dishSalesRefreshPromise) {
      dishSalesRefreshPromise = (async () => {
        const simCheck = await prisma.$queryRawUnsafe<Array<{ sim_orders: number }>>(
          `SELECT COUNT(*)::int AS sim_orders FROM orders WHERE customer_email = 'lichsu.banhang@pizzapastainn.vn'`
        );
        const simOrders = Number(simCheck?.[0]?.sim_orders || 0);

        if (forceReseed || simOrders === 0) {
          const seeded = await DailyDishSaleService.seedSimulatedSalesData(true);
          BasketAnalysisService.clearCache();
          return { mode: 'reseed' as const, totalInsertedRows: seeded.totalInsertedRows };
        }

        const totalInsertedRows = await DailyDishSaleService.syncDailyDishSalesFromOrders();
        BasketAnalysisService.clearCache();
        return { mode: 'sync' as const, totalInsertedRows };
      })().finally(() => {
        dishSalesRefreshPromise = null;
      });
    }

    const result = await dishSalesRefreshPromise;
    sendSuccess(res, {
      data: result,
      message:
        result.mode === 'reseed'
          ? 'Đã khởi tạo và đồng bộ dữ liệu bán hàng 2023 - 2026 thành công'
          : 'Đã đồng bộ dữ liệu bán hàng mới nhất vào bảng thống kê thành công',
    });
  } catch (err) {
    logger.error('Admin dish-sales seed error:', err);
    sendError(res, 'Lỗi khi làm mới dữ liệu bán hàng', 500);
  }
});

// ─── KHAI PHÁ LUẬT KẾT HỢP APRIORI (Support, Confidence, Lift) ───────────────

/**
 * GET /api/admin/basket-analysis
 * Khai phá luật kết hợp Apriori (L1 -> L2 -> L3), Ma trận mua cùng, Tập luật X => Y, Đề xuất Combo & Đánh giá Combo hiện có.
 * Query: year, top, categoryId, minCoOrders, minAttachRate (%), minLift
 */
router.get('/basket-analysis', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const num = (v: unknown) => (v !== undefined && v !== '' ? Number(v) : undefined);
    const year = num(req.query.year);
    const minAttachRatePct = num(req.query.minAttachRate);
    const minLift = num(req.query.minLift);
    const data = await BasketAnalysisService.getAdminAnalysis({
      year: year && !isNaN(year) ? year : undefined,
      top: num(req.query.top),
      categoryId: num(req.query.categoryId),
      minCoOrders: num(req.query.minCoOrders),
      minAttachRate: minAttachRatePct !== undefined ? minAttachRatePct / 100 : undefined,
      minLift: minLift !== undefined && !isNaN(minLift) ? minLift : undefined,
    });
    sendSuccess(res, { data });
  } catch (err) {
    logger.error('Admin basket-analysis error:', err);
    sendError(res, 'Lỗi khi phân tích dữ liệu mua cùng', 500);
  }
});

/**
 * POST /api/admin/basket-analysis/approve-pairing
 * Duyệt 1 luật kết hợp Apriori thành Gợi ý ăn kèm (dish_pairings) hiển thị bên trang Khách hàng
 * Body: { dish_ids: number[], reason?: string }
 */
router.post('/basket-analysis/approve-pairing', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { dish_ids, reason } = req.body || {};
    const validIds = Array.isArray(dish_ids)
      ? Array.from(new Set(dish_ids.map((id: unknown) => parsePositiveInt(id)).filter((id): id is number => id !== null)))
      : [];
    if (validIds.length < 2) {
      sendError(res, 'Cần ít nhất 2 món ăn hợp lệ để duyệt gợi ý kết hợp', 400);
      return;
    }
    const result = await BasketAnalysisService.approveRuleAsPairing({
      dishIds: validIds,
      reason: typeof reason === 'string' ? reason : undefined,
    });
    sendSuccess(res, {
      data: result,
      message: result.created
        ? 'Đã duyệt và xuất bản gợi ý kết hợp sang trang Khách hàng'
        : 'Đã cập nhật lý do gợi ý kết hợp bên trang Khách hàng',
    });
  } catch (err: any) {
    logger.error('Admin approve-pairing error:', err);
    sendError(res, err?.message || 'Lỗi khi duyệt gợi ý kết hợp', 500);
  }
});

/**
 * POST /api/admin/basket-analysis/approve-top
 * Duyệt nhanh Top N quy tắc Apriori chuẩn (Lift > 1, khác danh mục) sang bảng dish_pairings
 * Body: { year?: number, limit?: number }
 */
router.post('/basket-analysis/approve-top', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { year, limit } = req.body || {};
    const parsedYear = year ? Number(year) : undefined;
    const parsedLimit = limit ? Number(limit) : 10;
    const result = await BasketAnalysisService.approveTopRulesBatch({
      year: parsedYear && !isNaN(parsedYear) ? parsedYear : undefined,
      limit: parsedLimit,
    });
    sendSuccess(res, {
      data: result,
      message:
        result.createdCount > 0
          ? `Đã duyệt thêm ${result.createdCount} bộ gợi ý kết hợp sang trang Khách hàng`
          : 'Tất cả quy tắc nổi bật nhất hiện đã được duyệt sẵn',
    });
  } catch (err: any) {
    logger.error('Admin approve-top error:', err);
    sendError(res, err?.message || 'Lỗi khi duyệt hàng loạt quy tắc', 500);
  }
});

/**
 * GET /api/admin/basket-analysis/itemsets
 * Phần 1: Phân tích món ăn mua cùng nhau (Lọc khoảng ngày, Danh mục -> Món, 2..5 món, Đa/Cùng danh mục)
 */
router.get('/basket-analysis/itemsets', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const num = (v: unknown) => (v !== undefined && v !== '' ? Number(v) : undefined);
    const data = await BasketAnalysisService.queryFrequentItemsets({
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      categoryId: num(req.query.categoryId),
      dishId: num(req.query.dishId),
      groupSize: num(req.query.groupSize),
      categoryMode: req.query.categoryMode === 'same' ? 'same' : 'multi',
    });
    sendSuccess(res, { data });
  } catch (err) {
    logger.error('Admin basket-analysis itemsets error:', err);
    sendError(res, 'Lỗi khi phân tích món ăn mua cùng nhau', 500);
  }
});

/**
 * GET /api/admin/basket-analysis/dish-companions
 * Phần 2: Lấy danh sách món có thể kết hợp & danh sách gợi ý đã lưu cho 1 món đang phân tích
 */
router.get('/basket-analysis/dish-companions', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const dishId = req.query.dishId ? Number(req.query.dishId) : undefined;
    const data = await BasketAnalysisService.getDishCompanionsAnalysis({
      dishId: dishId && !isNaN(dishId) ? dishId : undefined,
    });
    sendSuccess(res, { data });
  } catch (err) {
    logger.error('Admin dish-companions get error:', err);
    sendError(res, 'Lỗi khi tải dữ liệu gợi ý theo món ăn', 500);
  }
});

/**
 * POST /api/admin/basket-analysis/dish-companions
 * Phần 2: Lưu danh sách món gợi ý đã chọn cho món đang phân tích vào dish_pairings
 */
router.post('/basket-analysis/dish-companions', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { anchor_dish_id, companion_dish_ids } = req.body || {};
    const anchorDishId = parsePositiveInt(anchor_dish_id);
    if (!anchorDishId) {
      sendError(res, 'Vui lòng chọn món ăn cần lưu gợi ý', 400);
      return;
    }
    const companionDishIds = Array.isArray(companion_dish_ids)
      ? Array.from(
          new Set(
            companion_dish_ids
              .map((id: unknown) => parsePositiveInt(id))
              .filter((id): id is number => id !== null && id !== anchorDishId)
          )
        )
      : [];
    const result = await BasketAnalysisService.saveDishCompanionList({
      anchorDishId,
      companionDishIds,
    });
    sendSuccess(res, {
      data: result,
      message:
        result.savedCount > 0
          ? `Đã lưu ${result.savedCount} món gợi ý kết hợp thành công`
          : 'Đã cập nhật danh sách gợi ý kết hợp',
    });
  } catch (err: any) {
    logger.error('Admin dish-companions save error:', err);
    sendError(res, err?.message || 'Lỗi khi lưu danh sách gợi ý', 500);
  }
});

/**
 * GET /api/admin/basket-analysis/combo-proposals
 * Phần 3: Đề xuất Combo tự động từ dữ liệu đơn hàng (Đa dạng danh mục 2..5 món / Cùng danh mục 2..3 món)
 */
router.get('/basket-analysis/combo-proposals', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const num = (v: unknown) => (v !== undefined && v !== '' ? Number(v) : undefined);
    const data = await BasketAnalysisService.getComboProposals({
      mode: req.query.mode === 'same' ? 'same' : 'multi',
      size: num(req.query.size),
      categoryId: num(req.query.categoryId),
    });
    sendSuccess(res, { data });
  } catch (err) {
    logger.error('Admin combo-proposals error:', err);
    sendError(res, 'Lỗi khi tải đề xuất combo tự động', 500);
  }
});

export default router;
