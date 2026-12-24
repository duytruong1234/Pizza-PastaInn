import { Response } from 'express';
import { sendSuccess, sendError } from '../utils/response';
import { OrderService, CreateOrderInput } from '../services/orderService';
import { CartService } from '../services/cartService';
import prisma from '../lib/prisma';
import {
  AuthRequest,
  signGuestOrderToken,
  verifyGuestOrderToken,
  verifyGuestCartToken,
} from '../middleware/auth';

function isStaff(req: AuthRequest): boolean {
  return req.user?.role === 'admin' || req.user?.role === 'cashier';
}

function getOrderToken(req: AuthRequest): string | undefined {
  const fromHeader = req.headers['x-order-token'];
  if (typeof fromHeader === 'string' && fromHeader.trim()) return fromHeader.trim();
  const fromQuery = req.query.order_token;
  if (typeof fromQuery === 'string' && fromQuery.trim()) return fromQuery.trim();
  const fromBody = req.body?.order_token;
  if (typeof fromBody === 'string' && fromBody.trim()) return fromBody.trim();
  return undefined;
}

function canAccessOrder(
  req: AuthRequest,
  order: { order_id: number; user_id: number | null }
): boolean {
  if (isStaff(req)) return true;
  if (order.user_id && req.user && req.user.user_id === order.user_id) return true;
  if (verifyGuestOrderToken(getOrderToken(req), order.order_id)) return true;
  return false;
}

function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const name = parts[0];
  const visible = name.length <= 2 ? name[0] || '*' : name.slice(0, 2);
  return `${visible}***@${parts[1]}`;
}

export class OrderController {

  /**
   * Tạo đơn hàng mới từ giỏ hàng.
   * POST /api/orders
   */
  static async createOrder(req: AuthRequest, res: Response) {
    try {
      const rawInput: CreateOrderInput = req.body;

      // Validate required fields
      if (!rawInput.items || !Array.isArray(rawInput.items) || rawInput.items.length === 0) {
        return sendError(res, 'Giỏ hàng trống, không thể đặt hàng', 400);
      }

      if (rawInput.payment_method !== 'cod' && rawInput.payment_method !== 'vietqr') {
        return sendError(res, 'Phương thức thanh toán không hợp lệ (chỉ hỗ trợ COD hoặc VietQR)', 400);
      }

      if (rawInput.order_type !== 'delivery' && rawInput.order_type !== 'pickup') {
        return sendError(res, 'Hình thức nhận hàng không hợp lệ', 400);
      }

      // Luôn lấy user_id từ JWT đã xác thực, không tin user_id giả mạo trong body
      const verifiedUserId = req.user?.user_id ?? null;

      // Validate delivery info
      if (rawInput.order_type === 'delivery') {
        if (!rawInput.customer_address && !rawInput.user_address_id) {
          return sendError(res, 'Vui lòng nhập địa chỉ giao hàng', 400);
        }
      }

      // Validate customer info cho khách vãng lai & đảm bảo thành viên có SĐT khi giao hàng
      if (!verifiedUserId) {
        if (!rawInput.customer_name || !String(rawInput.customer_name).trim()) {
          return sendError(res, 'Vui lòng nhập tên người nhận', 400);
        }
        if (!rawInput.customer_phone || !String(rawInput.customer_phone).trim()) {
          return sendError(res, 'Vui lòng nhập số điện thoại', 400);
        }
      } else if (!rawInput.customer_phone || !String(rawInput.customer_phone).trim()) {
        const member = await prisma.user.findUnique({
          where: { user_id: verifiedUserId },
          select: { phone: true },
        });
        if (!member?.phone || !member.phone.trim()) {
          return sendError(res, 'Vui lòng nhập số điện thoại người nhận', 400);
        }
      }

      const input: CreateOrderInput = {
        ...rawInput,
        user_id: verifiedUserId,
        user_address_id: verifiedUserId ? rawInput.user_address_id : null,
      };

      const order = await OrderService.createOrder(input);

      // Chỉ xóa giỏ hàng nếu thuộc về người gọi
      const { cart_id } = req.body;
      if (cart_id) {
        try {
          const parsedCartId = Number(cart_id);
          if (!isNaN(parsedCartId)) {
            const cart = await prisma.cart.findUnique({
              where: { cart_id: parsedCartId },
              select: { cart_id: true, user_id: true },
            });
            const cartToken = typeof req.headers['x-cart-token'] === 'string' ? req.headers['x-cart-token'] : undefined;
            if (
              cart &&
              ((verifiedUserId && cart.user_id === verifiedUserId) ||
                verifyGuestCartToken(cartToken, cart.cart_id))
            ) {
              await CartService.clearCart(parsedCartId);
            }
          }
        } catch (e) {
          console.error('Lỗi xóa giỏ hàng sau checkout:', e);
        }
      }

      const order_access_token = signGuestOrderToken(order.order_id);

      return sendSuccess(res, {
        data: { ...order, order_access_token },
        message: 'Đặt hàng thành công!'
      }, 201);
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      if (statusCode >= 500) {
        console.error('Order create error:', error);
      }
      return sendError(res, error?.message || 'Lỗi khi tạo đơn hàng', statusCode);
    }
  }

  /**
   * Lấy chi tiết đơn hàng (yêu cầu chính chủ JWT / nhân viên / X-Order-Token).
   * GET /api/orders/:id
   */
  static async getOrder(req: AuthRequest, res: Response) {
    try {
      const order_id = parseInt(String(req.params.id));
      if (!order_id || isNaN(order_id)) {
        return sendError(res, 'order_id không hợp lệ', 400);
      }

      const order = await OrderService.getOrderById(order_id);
      if (!order) {
        return sendError(res, 'Không tìm thấy đơn hàng', 404);
      }

      if (!canAccessOrder(req, order)) {
        return sendError(res, 'Bạn không có quyền xem đơn hàng này', 403);
      }

      return sendSuccess(res, { data: order });
    } catch (error) {
      console.error('Order get error:', error);
      return sendError(res, 'Lỗi lấy đơn hàng', 500);
    }
  }

  /**
   * Lấy danh sách đơn hàng theo user (bắt buộc JWT chính chủ hoặc nhân viên).
   * GET /api/orders/user/:user_id
   */
  static async getOrdersByUser(req: AuthRequest, res: Response) {
    try {
      const user_id = parseInt(String(req.params.user_id));
      if (!user_id || isNaN(user_id)) {
        return sendError(res, 'user_id không hợp lệ', 400);
      }

      if (!req.user || (!isStaff(req) && req.user.user_id !== user_id)) {
        return sendError(res, 'Bạn không có quyền xem đơn hàng của người dùng khác', 403);
      }

      const orders = await OrderService.getOrdersByUserId(user_id);
      return sendSuccess(res, { data: orders });
    } catch (error) {
      console.error('Orders by user error:', error);
      return sendError(res, 'Lỗi lấy đơn hàng', 500);
    }
  }

  /**
   * Lấy danh sách đơn hàng theo số điện thoại (trang Tra cứu đơn hàng).
   * GET /api/orders/phone/:phone
   */
  static async getOrdersByPhone(req: AuthRequest, res: Response) {
    try {
      const phone = String(req.params.phone).trim();
      if (!/^0\d{9,10}$/.test(phone)) {
        return sendError(res, 'Số điện thoại không hợp lệ (cần 10–11 chữ số bắt đầu bằng 0)', 400);
      }

      const orders = await OrderService.getOrdersByPhone(phone);
      const safeOrders = orders.map((order) => {
        const isOwnerOrStaff =
          isStaff(req) || Boolean(order.user_id && req.user && req.user.user_id === order.user_id);
        // Chỉ cấp order_access_token cho đơn khách vãng lai (user_id === null) hoặc đúng chính chủ / nhân viên
        // Ngăn người lạ biết SĐT có thể hủy/sửa đơn hàng của tài khoản thành viên
        const canIssueOrderToken = !order.user_id || isOwnerOrStaff;
        return {
          ...order,
          customer_email: isOwnerOrStaff
            ? order.customer_email
            : maskEmail(order.customer_email),
          ...(canIssueOrderToken
            ? { order_access_token: signGuestOrderToken(order.order_id) }
            : {}),
        };
      });

      return sendSuccess(res, { data: safeOrders });
    } catch (error) {
      console.error('Orders by phone error:', error);
      return sendError(res, 'Lỗi lấy đơn hàng theo số điện thoại', 500);
    }
  }

  /**
   * Hủy đơn hàng (yêu cầu chính chủ JWT / nhân viên / X-Order-Token).
   * POST /api/orders/:id/cancel
   */
  static async cancelOrder(req: AuthRequest, res: Response) {
    try {
      const order_id = parseInt(String(req.params.id));
      if (!order_id || isNaN(order_id)) {
        return sendError(res, 'order_id không hợp lệ', 400);
      }

      const existing = await prisma.order.findUnique({
        where: { order_id },
        select: { order_id: true, user_id: true },
      });

      if (!existing) {
        return sendError(res, 'Không tìm thấy đơn hàng', 404);
      }

      if (!canAccessOrder(req, existing)) {
        return sendError(res, 'Bạn không có quyền hủy đơn hàng này', 403);
      }

      const order = await OrderService.cancelOrder(order_id);
      return sendSuccess(res, { data: order, message: 'Hủy đơn hàng thành công.' });
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      if (statusCode >= 500) {
        console.error('Order cancel error:', error);
      }
      return sendError(res, error.message || 'Lỗi khi hủy đơn hàng', statusCode);
    }
  }

  /**
   * Đổi phương thức thanh toán cho đơn hàng (yêu cầu chính chủ JWT / nhân viên / X-Order-Token).
   * PATCH /api/orders/:id/payment-method
   */
  static async switchPaymentMethod(req: AuthRequest, res: Response) {
    try {
      const order_id = parseInt(String(req.params.id));
      if (!order_id || isNaN(order_id)) {
        return sendError(res, 'order_id không hợp lệ', 400);
      }

      const { payment_method } = req.body;
      if (payment_method !== 'cod' && payment_method !== 'vietqr') {
        return sendError(res, 'Phương thức thanh toán không hợp lệ', 400);
      }

      const existing = await prisma.order.findUnique({
        where: { order_id },
        select: { order_id: true, user_id: true },
      });

      if (!existing) {
        return sendError(res, 'Không tìm thấy đơn hàng', 404);
      }

      if (!canAccessOrder(req, existing)) {
        return sendError(res, 'Bạn không có quyền thay đổi phương thức thanh toán của đơn hàng này', 403);
      }

      const order = await OrderService.switchPaymentMethod(order_id, payment_method);
      return sendSuccess(res, {
        data: order,
        message: 'Đã cập nhật phương thức thanh toán thành công.',
      });
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      if (statusCode >= 500) {
        console.error('Order switch payment method error:', error);
      }
      return sendError(res, error.message || 'Lỗi khi đổi phương thức thanh toán', statusCode);
    }
  }
}

