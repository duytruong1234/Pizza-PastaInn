// Auth controller — xử lý đăng ký, đăng nhập, thông tin user, đăng xuất
import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { sendSuccess, sendError } from '../utils/response';
import { blacklistToken } from '../utils/redis';
import { registerSchema, loginSchema } from '../validators/authValidator';
import { AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { consumeVerifiedEmail } from '../services/otpService';

/**
 * POST /api/auth/register
 * Đăng ký tài khoản mới — role mặc định là "customer"
 */
export async function register(req: Request, res: Response): Promise<void> {
  try {
    // Validate input
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      sendError(res, 'Dữ liệu không hợp lệ', 400, errors);
      return;
    }

    const { username, phone, password } = parsed.data;
    const email = parsed.data.email.trim().toLowerCase();

    // Bắt buộc email đã vượt qua bước xác thực OTP phía server
    if (!consumeVerifiedEmail(email)) {
      sendError(res, 'Vui lòng xác thực mã OTP email trước khi hoàn tất đăng ký', 400);
      return;
    }

    // Kiểm tra email đã tồn tại chưa (không phân biệt hoa/thường)
    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (existingUser) {
      sendError(res, 'Email đã được đăng ký, vui lòng sử dụng email khác', 409);
      return;
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Tạo user mới
    const user = await prisma.user.create({
      data: {
        username,
        email,
        phone: phone || null,
        password: hashedPassword,
        role: 'customer',
        user_status: true,
        created_at: new Date(),
      },
      select: {
        user_id: true,
        username: true,
        email: true,
        phone: true,
        role: true,
      },
    });

    // Tạo JWT token
    const token = generateToken(user.user_id, user.email!, user.role!);

    logger.info(`Đăng ký thành công: ${email}`);

    sendSuccess(
      res,
      {
        data: { user, token },
        message: 'Đăng ký thành công',
      },
      201
    );
  } catch (err) {
    logger.error('Register error:', err);
    sendError(res, 'Lỗi hệ thống khi đăng ký', 500);
  }
}

/**
 * POST /api/auth/login
 * Đăng nhập — trả về JWT token (7 ngày)
 */
export async function login(req: Request, res: Response): Promise<void> {
  try {
    // Validate input
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      sendError(res, 'Dữ liệu không hợp lệ', 400, errors);
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;

    // Tìm user theo email (không phân biệt hoa/thường)
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (!user || !user.password) {
      sendError(res, 'Email hoặc mật khẩu không đúng', 401);
      return;
    }

    // Kiểm tra tài khoản bị khoá
    if (user.user_status === false) {
      sendError(res, 'Tài khoản đã bị khoá, vui lòng liên hệ admin', 403);
      return;
    }

    // Kiểm tra password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      sendError(res, 'Email hoặc mật khẩu không đúng', 401);
      return;
    }

    // Tạo JWT token
    const token = generateToken(user.user_id, user.email!, user.role!);

    logger.info(`Đăng nhập thành công: ${email}`);

    sendSuccess(res, {
      data: {
        user: {
          user_id: user.user_id,
          username: user.username,
          email: user.email,
          phone: user.phone,
          avatar: user.avatar,
          role: user.role,
        },
        token,
      },
      message: 'Đăng nhập thành công',
    });
  } catch (err) {
    logger.error('Login error:', err);
    sendError(res, 'Lỗi hệ thống khi đăng nhập', 500);
  }
}

/**
 * GET /api/auth/me
 * Lấy thông tin user hiện tại từ token
 */
export async function getMe(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      sendError(res, 'Chưa đăng nhập', 401);
      return;
    }

    const user = await prisma.user.findUnique({
      where: { user_id: req.user.user_id },
      select: {
        user_id: true,
        username: true,
        email: true,
        phone: true,
        avatar: true,
        role: true,
        user_status: true,
        created_at: true,
      },
    });

    if (!user) {
      sendError(res, 'Không tìm thấy tài khoản', 404);
      return;
    }

    sendSuccess(res, { data: user });
  } catch (err) {
    logger.error('GetMe error:', err);
    sendError(res, 'Lỗi hệ thống', 500);
  }
}

/**
 * POST /api/auth/logout
 * Đăng xuất — lưu token vào Redis blacklist
 */
export async function logout(req: AuthRequest, res: Response): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      sendError(res, 'Không tìm thấy token', 400);
      return;
    }

    const token = authHeader.split(' ')[1];

    // Tính thời gian còn lại của token để set TTL cho blacklist
    try {
      const decoded = jwt.decode(token) as { exp?: number } | null;
      if (decoded?.exp) {
        const now = Math.floor(Date.now() / 1000);
        const ttl = decoded.exp - now;
        if (ttl > 0) {
          await blacklistToken(token, ttl);
        }
      }
    } catch {
      // Token decode fail — vẫn coi như logout thành công
    }

    logger.info(`Đăng xuất: user_id=${req.user?.user_id}`);

    sendSuccess(res, { message: 'Đăng xuất thành công' });
  } catch (err) {
    logger.error('Logout error:', err);
    sendError(res, 'Lỗi hệ thống khi đăng xuất', 500);
  }
}

/**
 * PUT /api/auth/profile
 * Cập nhật thông tin cá nhân (username, phone, email, avatar)
 */
export async function updateProfile(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      sendError(res, 'Chưa đăng nhập', 401);
      return;
    }

    const { username, email, phone, avatar } = req.body || {};

    let normalizedEmail: string | undefined = undefined;
    if (email !== undefined) {
      const trimmedEmail = String(email).trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(trimmedEmail) || trimmedEmail.length > 100) {
        sendError(res, 'Định dạng email không hợp lệ', 400);
        return;
      }
      normalizedEmail = trimmedEmail;

      if (normalizedEmail !== (req.user.email || '').trim().toLowerCase()) {
        const existingUser = await prisma.user.findFirst({
          where: {
            email: { equals: normalizedEmail, mode: 'insensitive' },
            NOT: { user_id: req.user.user_id },
          },
        });

        if (existingUser) {
          sendError(res, 'Email đã được đăng ký bởi tài khoản khác', 409);
          return;
        }
      }
    }

    let normalizedPhone: string | null | undefined = undefined;
    if (phone !== undefined) {
      const trimmedPhone = phone === null ? '' : String(phone).replace(/\s+/g, '').trim();
      if (trimmedPhone && !/^[0-9]{10,11}$/.test(trimmedPhone)) {
        sendError(res, 'Số điện thoại phải có 10-11 chữ số', 400);
        return;
      }
      normalizedPhone = trimmedPhone || null;
    }

    const updatedUser = await prisma.user.update({
      where: { user_id: req.user.user_id },
      data: {
        username: username !== undefined ? String(username).trim() : undefined,
        email: normalizedEmail,
        phone: normalizedPhone,
        avatar: avatar !== undefined ? avatar : undefined,
      },
      select: {
        user_id: true,
        username: true,
        email: true,
        phone: true,
        avatar: true,
        role: true,
      }
    });

    sendSuccess(res, {
      data: updatedUser,
      message: 'Cập nhật thông tin cá nhân thành công'
    });
  } catch (err) {
    logger.error('UpdateProfile error:', err);
    sendError(res, 'Lỗi hệ thống khi cập nhật profile', 500);
  }
}

/**
 * PUT /api/auth/profile/password
 * Thay đổi mật khẩu người dùng
 */
export async function changePassword(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      sendError(res, 'Chưa đăng nhập', 401);
      return;
    }

    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
      sendError(res, 'Vui lòng điền đầy đủ mật khẩu cũ và mới', 400);
      return;
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      sendError(res, 'Mật khẩu mới phải có ít nhất 6 ký tự', 400);
      return;
    }

    // Tìm mật khẩu hiện tại
    const user = await prisma.user.findUnique({
      where: { user_id: req.user.user_id },
      select: { password: true }
    });

    if (!user || !user.password) {
      sendError(res, 'Không tìm thấy tài khoản', 404);
      return;
    }

    // Kiểm tra mật khẩu cũ
    const isMatch = await bcrypt.compare(oldPassword, user.password);
    if (!isMatch) {
      sendError(res, 'Mật khẩu cũ không chính xác', 400);
      return;
    }

    // Mã hóa mật khẩu mới
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Cập nhật mật khẩu mới
    await prisma.user.update({
      where: { user_id: req.user.user_id },
      data: { password: hashedPassword }
    });

    sendSuccess(res, { message: 'Đổi mật khẩu thành công' });
  } catch (err) {
    logger.error('ChangePassword error:', err);
    sendError(res, 'Lỗi hệ thống khi đổi mật khẩu', 500);
  }
}

/**
 * POST /api/auth/profile/avatar
 * Upload ảnh đại diện
 */
export async function uploadAvatar(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      sendError(res, 'Chưa đăng nhập', 401);
      return;
    }

    if (!req.file) {
      sendError(res, 'Không có file nào được tải lên', 400);
      return;
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;

    // Cập nhật avatar trong DB
    const updatedUser = await prisma.user.update({
      where: { user_id: req.user.user_id },
      data: { avatar: avatarUrl },
      select: {
        user_id: true,
        username: true,
        email: true,
        phone: true,
        avatar: true,
        role: true,
      }
    });

    sendSuccess(res, {
      data: updatedUser,
      message: 'Tải lên ảnh đại diện thành công'
    });
  } catch (err) {
    logger.error('UploadAvatar error:', err);
    sendError(res, 'Lỗi hệ thống khi tải ảnh đại diện', 500);
  }
}

/**
 * DELETE /api/auth/profile/avatar
 * Xóa ảnh đại diện
 */
export async function deleteAvatar(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      sendError(res, 'Chưa đăng nhập', 401);
      return;
    }

    // Cập nhật database xóa avatar
    const updatedUser = await prisma.user.update({
      where: { user_id: req.user.user_id },
      data: { avatar: null },
      select: {
        user_id: true,
        username: true,
        email: true,
        phone: true,
        avatar: true,
        role: true,
      }
    });

    sendSuccess(res, {
      data: updatedUser,
      message: 'Đã xóa ảnh đại diện thành công'
    });
  } catch (err) {
    logger.error('DeleteAvatar error:', err);
    sendError(res, 'Lỗi hệ thống khi xóa ảnh đại diện', 500);
  }
}

/**
 * POST /api/auth/google-login
 * Đăng nhập/Đăng ký qua Google (Simulated/Real)
 */
export async function googleLogin(req: Request, res: Response): Promise<void> {
  try {
    const { accessToken } = req.body;
    if (!accessToken) {
      sendError(res, 'Thiếu access token Google', 400);
      return;
    }

    // Gọi API của Google qua Authorization header (không đưa accessToken vào URL query)
    const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!googleRes.ok) {
      const errMsg = await googleRes.text();
      logger.error('Google token verification failed:', errMsg);
      sendError(res, 'Xác thực tài khoản Google thất bại', 401);
      return;
    }

    const googleUser = await googleRes.json() as {
      sub: string;
      email: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    const email = googleUser.email ? googleUser.email.trim().toLowerCase() : '';
    const username = googleUser.name || email.split('@')[0];
    const google_id = googleUser.sub;
    const avatar = googleUser.picture;

    if (!email) {
      sendError(res, 'Không lấy được thông tin email từ Google', 400);
      return;
    }

    if (googleUser.email_verified === false) {
      sendError(res, 'Email Google chưa được xác minh, không thể đăng nhập', 403);
      return;
    }

    const conditions: any[] = [{ email: { equals: email, mode: 'insensitive' } }];
    if (google_id) {
      conditions.push({ google_id: String(google_id) });
    }

    // Tìm user theo google_id hoặc email
    let user = await prisma.user.findFirst({
      where: {
        OR: conditions,
      },
    });

    if (!user) {
      // Đăng ký user mới
      user = await prisma.user.create({
        data: {
          email,
          username: username || email.split('@')[0],
          google_id: google_id ? String(google_id) : null,
          avatar: avatar || null,
          role: 'customer',
          user_status: true,
          created_at: new Date(),
          auth_provider: 'google',
        },
      });
    } else {
      // Cập nhật thông tin nếu chưa có google_id hoặc auth_provider
      const updateData: Record<string, any> = {};
      if (!user.google_id && google_id) {
        updateData.google_id = String(google_id);
      }
      if (user.auth_provider !== 'google') {
        updateData.auth_provider = 'google';
      }
      if (!user.avatar && avatar) {
        updateData.avatar = avatar;
      }
      
      if (Object.keys(updateData).length > 0) {
        user = await prisma.user.update({
          where: { user_id: user.user_id },
          data: updateData,
        });
      }
    }

    // Kiểm tra tài khoản bị khoá
    if (user.user_status === false) {
      sendError(res, 'Tài khoản đã bị khoá, vui lòng liên hệ admin', 403);
      return;
    }

    // Tạo JWT token
    const token = generateToken(user.user_id, user.email!, user.role!);

    logger.info(`Đăng nhập Google thành công: ${email}`);

    sendSuccess(res, {
      data: {
        user: {
          user_id: user.user_id,
          username: user.username,
          email: user.email,
          phone: user.phone,
          avatar: user.avatar,
          role: user.role,
        },
        token,
      },
      message: 'Đăng nhập Google thành công',
    });
  } catch (err) {
    logger.error('Google login error:', err);
    sendError(res, 'Lỗi hệ thống khi đăng nhập bằng Google', 500);
  }
}

// Helper

function generateToken(userId: number, email: string, role: string): string {
  const secret = process.env.JWT_SECRET!;
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';

  return jwt.sign(
    { user_id: userId, email, role },
    secret,
    { expiresIn } as jwt.SignOptions
  );
}
