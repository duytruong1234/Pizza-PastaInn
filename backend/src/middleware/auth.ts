// Middleware xác thực JWT — verify token từ header Authorization
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { sendError } from '../utils/response';
import { isTokenBlacklisted } from '../utils/redis';
import prisma from '../lib/prisma';

// Mở rộng Request để có user info
export interface AuthRequest extends Request {
  user?: {
    user_id: number;
    email: string;
    role: string;
  };
}

/**
 * Middleware verifyToken — kiểm tra JWT từ header Authorization: Bearer <token>
 * Nếu token hợp lệ → gắn user info vào req.user
 */
export async function verifyToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendError(res, 'Vui lòng đăng nhập để tiếp tục', 401);
      return;
    }

    const token = authHeader.split(' ')[1];

    // Kiểm tra token có bị blacklist không (user đã logout)
    const blacklisted = await isTokenBlacklisted(token);
    if (blacklisted) {
      sendError(res, 'Token đã hết hạn, vui lòng đăng nhập lại', 401);
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      sendError(res, 'Lỗi cấu hình server', 500);
      return;
    }

    const decoded = jwt.verify(token, secret) as {
      user_id: number;
      email: string;
      role: string;
    };

    if (decoded.role === 'customer') {
      const dbUser = await prisma.user.findUnique({
        where: { user_id: decoded.user_id },
        select: { user_status: true },
      });
      if (!dbUser || dbUser.user_status === false) {
        sendError(res, 'Tài khoản đã bị khoá, vui lòng liên hệ admin', 403);
        return;
      }
    }

    req.user = {
      user_id: decoded.user_id,
      email: decoded.email,
      role: decoded.role,
    };

    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      sendError(res, 'Token đã hết hạn, vui lòng đăng nhập lại', 401);
      return;
    }
    if (err instanceof jwt.JsonWebTokenError) {
      sendError(res, 'Token không hợp lệ', 401);
      return;
    }
    sendError(res, 'Lỗi xác thực', 500);
  }
}

/**
 * Middleware optionalVerifyToken — nếu có Bearer token hợp lệ thì gắn req.user,
 * nếu không có (khách vãng lai) vẫn cho đi tiếp.
 */
export async function optionalVerifyToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      next();
      return;
    }

    const blacklisted = await isTokenBlacklisted(token);
    if (blacklisted) {
      next();
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      next();
      return;
    }

    const decoded = jwt.verify(token, secret) as {
      user_id?: number;
      email?: string;
      role?: string;
    };

    if (decoded && typeof decoded.user_id === 'number' && decoded.role) {
      if (decoded.role === 'customer') {
        const dbUser = await prisma.user.findUnique({
          where: { user_id: decoded.user_id },
          select: { user_status: true },
        });
        if (!dbUser || dbUser.user_status === false) {
          sendError(res, 'Tài khoản đã bị khoá, vui lòng liên hệ admin', 403);
          return;
        }
      }
      req.user = {
        user_id: decoded.user_id,
        email: decoded.email || '',
        role: decoded.role,
      };
    }
  } catch {
    // Bỏ qua token hết hạn/không hợp lệ ở chế độ optional
  }
  next();
}

export function signGuestOrderToken(orderId: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET chưa được cấu hình');
  return jwt.sign({ purpose: 'guest_order', order_id: orderId }, secret, { expiresIn: '24h' });
}

export function verifyGuestOrderToken(token: string | undefined, expectedOrderId: number): boolean {
  if (!token) return false;
  const secret = process.env.JWT_SECRET;
  if (!secret) return false;
  try {
    const decoded = jwt.verify(token, secret) as { purpose?: string; order_id?: number };
    return decoded?.purpose === 'guest_order' && Number(decoded?.order_id) === expectedOrderId;
  } catch {
    return false;
  }
}

export function signGuestCartToken(cartId: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET chưa được cấu hình');
  return jwt.sign({ purpose: 'guest_cart', cart_id: cartId }, secret, { expiresIn: '7d' });
}

export function verifyGuestCartToken(token: string | undefined, expectedCartId: number): boolean {
  if (!token) return false;
  const secret = process.env.JWT_SECRET;
  if (!secret) return false;
  try {
    const decoded = jwt.verify(token, secret) as { purpose?: string; cart_id?: number };
    return decoded?.purpose === 'guest_cart' && Number(decoded?.cart_id) === expectedCartId;
  } catch {
    return false;
  }
}
