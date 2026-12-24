import { Router } from 'express';
import { register, login, googleLogin, getMe, logout, updateProfile, changePassword, uploadAvatar, deleteAvatar } from '../controllers/authController';
import { verifyToken } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { isValidImageBuffer } from '../utils/sanitizeHtml';
import { createOtp, verifyOtp } from '../services/otpService';
import { sendOtpEmail } from '../services/emailService';
import prisma from '../lib/prisma';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

const router = Router();

const authLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: 'auth-login',
  message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.',
});

const authRegisterLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'auth-register',
  message: 'Quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau 15 phút.',
});

const authOtpLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyPrefix: 'auth-otp',
  message: 'Quá nhiều yêu cầu xác thực OTP. Vui lòng thử lại sau 10 phút.',
});

// Cấu hình lưu trữ ảnh đại diện (Avatar)
const avatarsDir = path.join(__dirname, '..', '..', 'uploads', 'avatars');
if (!fs.existsSync(avatarsDir)) {
  fs.mkdirSync(avatarsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, avatarsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const name = `avatar_${Date.now()}${ext}`;
    cb(null, name);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB max
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|gif|webp)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ chấp nhận file ảnh (jpg, png, gif, webp)'));
    }
  },
});

// POST /api/auth/send-otp — Gửi mã OTP xác thực email
router.post('/send-otp', authOtpLimiter, async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, message: 'Email không hợp lệ' });
    }

    const trimmedEmail = email.trim().toLowerCase();
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({ success: false, message: 'Định dạng email không hợp lệ' });
    }

    const otp = createOtp(trimmedEmail, 'verify');
    if (!otp) {
      return res.status(429).json({ success: false, message: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 10 phút.' });
    }

    // Gửi email OTP
    const sent = await sendOtpEmail(trimmedEmail, otp);
    if (!sent) {
      return res.status(500).json({ success: false, message: 'Không thể gửi email OTP. Vui lòng thử lại.' });
    }

    return res.json({ success: true, message: 'Mã OTP đã được gửi đến email của bạn' });
  } catch (err) {
    console.error('Send OTP error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// POST /api/auth/verify-otp — Xác thực mã OTP
router.post('/verify-otp', authOtpLimiter, (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP' });
    }

    const isValid = verifyOtp(String(email).trim().toLowerCase(), String(otp).trim(), 'verify');
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Mã OTP không đúng hoặc đã hết hạn' });
    }

    return res.json({ success: true, verified: true, message: 'Xác thực email thành công' });
  } catch (err) {
    console.error('Verify OTP error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// POST /api/auth/forgot-password/send-otp — Gửi mã OTP đặt lại mật khẩu
router.post('/forgot-password/send-otp', authOtpLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập địa chỉ email hợp lệ' });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: trimmedEmail, mode: 'insensitive' } },
      select: { user_id: true, email: true, user_status: true },
    });

    if (!existingUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản nào đăng ký với email này' });
    }

    if (existingUser.user_status === false) {
      return res.status(403).json({ success: false, message: 'Tài khoản này đang bị khóa, vui lòng liên hệ hỗ trợ' });
    }

    const otp = createOtp(trimmedEmail, 'reset');
    if (!otp) {
      return res.status(429).json({ success: false, message: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 10 phút.' });
    }

    const sent = await sendOtpEmail(trimmedEmail, otp);
    if (!sent) {
      return res.status(500).json({ success: false, message: 'Không thể gửi email OTP lúc này. Vui lòng thử lại.' });
    }

    return res.json({ success: true, message: 'Mã xác thực 6 số đã được gửi đến email của bạn' });
  } catch (err) {
    console.error('Forgot password send OTP error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// POST /api/auth/forgot-password/reset — Xác thực OTP và đặt mật khẩu mới
router.post('/forgot-password/reset', authOtpLimiter, async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ email, mã OTP và mật khẩu mới' });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới phải có ít nhất 6 ký tự' });
    }

    const trimmedEmail = String(email).trim().toLowerCase();
    const isValid = verifyOtp(trimmedEmail, String(otp).trim(), 'reset');
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Mã OTP không chính xác hoặc đã hết hạn' });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: trimmedEmail, mode: 'insensitive' } },
      select: { user_id: true, user_status: true },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    }

    if (user.user_status === false) {
      return res.status(403).json({ success: false, message: 'Tài khoản này đang bị khóa, vui lòng liên hệ hỗ trợ' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await prisma.user.update({
      where: { user_id: user.user_id },
      data: { password: hashedPassword },
    });

    return res.json({ success: true, message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay.' });
  } catch (err) {
    console.error('Forgot password reset error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi hệ thống khi đặt lại mật khẩu' });
  }
});

// POST /api/auth/register — Đăng ký tài khoản mới
router.post('/register', authRegisterLimiter, register);

// POST /api/auth/login — Đăng nhập → trả JWT
router.post('/login', authLoginLimiter, login);

// POST /api/auth/google-login — Đăng nhập bằng Google
router.post('/google-login', authLoginLimiter, googleLogin);

// GET /api/auth/me — Thông tin user hiện tại (cần login)
router.get('/me', verifyToken, getMe);

// POST /api/auth/logout — Đăng xuất (blacklist token Redis)
router.post('/logout', verifyToken, logout);

// PUT /api/auth/profile — Cập nhật thông tin cá nhân
router.put('/profile', verifyToken, updateProfile);

// PUT /api/auth/profile/password — Đổi mật khẩu
router.put('/profile/password', verifyToken, changePassword);

// POST /api/auth/profile/avatar — Upload ảnh đại diện (có kiểm tra magic bytes)
router.post('/profile/avatar', verifyToken, upload.single('avatar'), (req, res, next) => {
  if (req.file) {
    try {
      const fd = fs.openSync(req.file.path, 'r');
      const headerBuf = Buffer.alloc(16);
      fs.readSync(fd, headerBuf, 0, 16, 0);
      fs.closeSync(fd);
      if (!isValidImageBuffer(headerBuf)) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ success: false, message: 'Nội dung file ảnh không hợp lệ' });
      }
    } catch {
      return res.status(400).json({ success: false, message: 'Không thể kiểm tra file ảnh tải lên' });
    }
  }
  next();
}, uploadAvatar);

// DELETE /api/auth/profile/avatar — Xóa ảnh đại diện
router.delete('/profile/avatar', verifyToken, deleteAvatar);

export default router;
