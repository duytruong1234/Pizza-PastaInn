import { Response } from 'express';
import { sendSuccess, sendError } from '../utils/response';
import { CartService } from '../services/cartService';
import prisma from '../lib/prisma';
import {
  AuthRequest,
  signGuestCartToken,
  verifyGuestCartToken,
} from '../middleware/auth';

function isStaff(req: AuthRequest): boolean {
  return req.user?.role === 'admin' || req.user?.role === 'cashier';
}

function getCartToken(req: AuthRequest): string | undefined {
  const h = req.headers['x-cart-token'];
  return typeof h === 'string' && h.trim() ? h.trim() : undefined;
}

function canAccessCart(
  req: AuthRequest,
  cart: { cart_id: number; user_id: number | null }
): boolean {
  if (isStaff(req)) return true;
  if (cart.user_id && req.user && req.user.user_id === cart.user_id) return true;
  if (verifyGuestCartToken(getCartToken(req), cart.cart_id)) return true;
  return false;
}

export class CartController {

  /**
   * Thêm sản phẩm vào giỏ hàng (hỗ trợ 3 loại: regular, half_half, combo).
   * POST /api/cart/items
   */
  static async addItem(req: AuthRequest, res: Response) {
    try {
      const { type, quantity, price_cart } = req.body || {};

      if (!type || !['regular', 'half_half', 'combo'].includes(type)) {
        return sendError(res, 'Loại sản phẩm không hợp lệ. Hỗ trợ: regular, half_half, combo', 400);
      }

      const parsedQty = Number(quantity);
      if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 100) {
        return sendError(res, 'Số lượng sản phẩm không hợp lệ (1–100)', 400);
      }

      const parsedPrice = Number(price_cart);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return sendError(res, 'Giá sản phẩm không hợp lệ', 400);
      }

      if (type === 'regular' && !req.body.dish_price_id) {
        return sendError(res, 'Thiếu mã biến thể món ăn (dish_price_id)', 400);
      }
      if (type === 'half_half' && (!Array.isArray(req.body.halves) || req.body.halves.length !== 2)) {
        return sendError(res, 'Pizza Nửa-Nửa cần chọn đủ 2 nửa pizza', 400);
      }
      if (type === 'combo' && (!req.body.combo_id || !Array.isArray(req.body.combo_selections))) {
        return sendError(res, 'Thiếu thông tin combo hoặc danh sách món trong combo', 400);
      }

      // Luôn lấy user_id từ JWT đã xác thực (không tin user_id giả mạo trong body)
      const verifiedUserId = req.user?.user_id ?? null;
      let safeCartId: number | undefined = req.body.cart_id ? Number(req.body.cart_id) : undefined;

      // Nếu client truyền cart_id, xác minh quyền sở hữu trước khi dùng lại
      if (safeCartId && !isNaN(safeCartId)) {
        const existingCart = await prisma.cart.findUnique({
          where: { cart_id: safeCartId },
          select: { cart_id: true, user_id: true },
        });
        if (!existingCart || !canAccessCart(req, existingCart)) {
          safeCartId = undefined;
        }
      } else {
        safeCartId = undefined;
      }

      const result = await CartService.addItemToCart({
        ...req.body,
        quantity: parsedQty,
        price_cart: Math.round(parsedPrice),
        user_id: verifiedUserId,
        cart_id: safeCartId,
      });

      const cart_token = signGuestCartToken(result.cart_id);

      return sendSuccess(res, {
        data: { ...result, cart_token },
        message: 'Đã thêm vào giỏ hàng thành công'
      });
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      if (statusCode >= 500) console.error('Cart add error:', error);
      return sendError(res, error?.message || 'Lỗi thêm vào giỏ hàng', statusCode);
    }
  }

  /**
   * Lấy chi tiết giỏ hàng (JOIN đầy đủ 5 bảng).
   * GET /api/cart/:id
   */
  static async getCart(req: AuthRequest, res: Response) {
    try {
      const cart_id = parseInt(req.params.id as string);

      if (!cart_id || isNaN(cart_id)) {
        return sendError(res, 'cart_id không hợp lệ', 400);
      }

      const cart = await CartService.getCartById(cart_id);

      if (!cart) {
        return sendError(res, 'Không tìm thấy giỏ hàng', 404);
      }

      if (!canAccessCart(req, cart)) {
        return sendError(res, 'Bạn không có quyền truy cập giỏ hàng này', 403);
      }

      return sendSuccess(res, {
        data: cart,
        message: 'Lấy giỏ hàng thành công'
      });
    } catch (error) {
      console.error('Cart get error:', error);
      return sendError(res, 'Lỗi lấy giỏ hàng', 500);
    }
  }

  /**
   * Lấy giỏ hàng theo user_id (đồng bộ khi mở trang).
   * GET /api/cart/user/:user_id
   */
  static async getCartByUser(req: AuthRequest, res: Response) {
    try {
      const user_id = parseInt(req.params.user_id as string);

      if (!user_id || isNaN(user_id)) {
        return sendError(res, 'user_id không hợp lệ', 400);
      }

      if (!req.user || (!isStaff(req) && req.user.user_id !== user_id)) {
        return sendError(res, 'Bạn không có quyền xem giỏ hàng của người dùng khác', 403);
      }

      const cart = await CartService.getCartByUserId(user_id);

      if (!cart) {
        return sendSuccess(res, { data: null, message: 'Chưa có giỏ hàng' });
      }

      // Cập nhật lại tổng tiền cho chính xác trước khi trả về
      const freshTotal = await CartService.recalculateCartTotal(cart.cart_id);

      return sendSuccess(res, {
        data: { ...cart, total_price_cart: freshTotal, cart_token: signGuestCartToken(cart.cart_id) },
        message: 'Lấy giỏ hàng thành công'
      });
    } catch (error) {
      console.error('Cart get by user error:', error);
      return sendError(res, 'Lỗi lấy giỏ hàng', 500);
    }
  }

  /**
   * Xóa 1 mục khỏi giỏ hàng (cascade xóa topping, combo, half).
   * DELETE /api/cart/items/:cart_item_id
   */
  static async removeItem(req: AuthRequest, res: Response) {
    try {
      const cart_item_id = parseInt(req.params.cart_item_id as string);

      if (!cart_item_id || isNaN(cart_item_id)) {
        return sendError(res, 'cart_item_id không hợp lệ', 400);
      }

      // Lấy cart_id & owner để xác minh quyền và recalculate total
      const cartItem = await prisma.cartItem.findUnique({
        where: { cart_item_id },
        select: {
          cart_id: true,
          cart: { select: { cart_id: true, user_id: true } },
        },
      });

      if (!cartItem || !cartItem.cart) {
        return sendError(res, 'Không tìm thấy mục trong giỏ hàng', 404);
      }

      if (!canAccessCart(req, cartItem.cart)) {
        return sendError(res, 'Bạn không có quyền chỉnh sửa giỏ hàng này', 403);
      }

      await CartService.removeItemFromCart(cart_item_id);

      // Cập nhật lại tổng tiền
      if (cartItem.cart_id) {
        await CartService.recalculateCartTotal(cartItem.cart_id);
      }

      return sendSuccess(res, { message: 'Đã xóa khỏi giỏ hàng' });
    } catch (error) {
      console.error('Cart delete error:', error);
      return sendError(res, 'Lỗi xóa khỏi giỏ hàng', 500);
    }
  }

  /**
   * Cập nhật số lượng 1 mục trong giỏ hàng.
   * PUT /api/cart/items/:cart_item_id
   */
  static async updateQuantity(req: AuthRequest, res: Response) {
    try {
      const cart_item_id = parseInt(req.params.cart_item_id as string);
      const { quantity } = req.body;

      if (!cart_item_id || isNaN(cart_item_id)) {
        return sendError(res, 'cart_item_id không hợp lệ', 400);
      }

      if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0 || quantity > 100) {
        return sendError(res, 'Số lượng không hợp lệ', 400);
      }

      // Lấy cart_id & owner để xác minh quyền và recalculate total
      const cartItem = await prisma.cartItem.findUnique({
        where: { cart_item_id },
        select: {
          cart_id: true,
          cart: { select: { cart_id: true, user_id: true } },
        },
      });

      if (!cartItem || !cartItem.cart) {
        return sendError(res, 'Không tìm thấy mục trong giỏ hàng', 404);
      }

      if (!canAccessCart(req, cartItem.cart)) {
        return sendError(res, 'Bạn không có quyền chỉnh sửa giỏ hàng này', 403);
      }

      await CartService.updateItemQuantity(cart_item_id, quantity);

      // Cập nhật lại tổng tiền
      if (cartItem.cart_id) {
        await CartService.recalculateCartTotal(cartItem.cart_id);
      }

      return sendSuccess(res, { message: 'Đã cập nhật số lượng' });
    } catch (error) {
      console.error('Cart update error:', error);
      return sendError(res, 'Lỗi cập nhật giỏ hàng', 500);
    }
  }

  /**
   * Xóa toàn bộ giỏ hàng.
   * DELETE /api/cart/:id
   */
  static async clearCart(req: AuthRequest, res: Response) {
    try {
      const cart_id = parseInt(req.params.id as string);

      if (!cart_id || isNaN(cart_id)) {
        return sendError(res, 'cart_id không hợp lệ', 400);
      }

      const cart = await prisma.cart.findUnique({
        where: { cart_id },
        select: { cart_id: true, user_id: true },
      });

      if (!cart) {
        return sendSuccess(res, { message: 'Đã xóa toàn bộ giỏ hàng' });
      }

      if (!canAccessCart(req, cart)) {
        return sendError(res, 'Bạn không có quyền xóa giỏ hàng này', 403);
      }

      await CartService.clearCart(cart_id);

      return sendSuccess(res, { message: 'Đã xóa toàn bộ giỏ hàng' });
    } catch (error) {
      console.error('Cart clear error:', error);
      return sendError(res, 'Lỗi xóa giỏ hàng', 500);
    }
  }
}
