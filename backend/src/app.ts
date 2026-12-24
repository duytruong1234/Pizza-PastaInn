// Express app entry — khởi tạo server
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { logger } from './utils/logger';
import { connectRedis } from './utils/redis';
import { globalErrorHandler } from './middleware/errorHandler';
import { optionalVerifyToken, AuthRequest } from './middleware/auth';
import { createRateLimiter } from './middleware/rateLimit';
import { isValidImageBuffer } from './utils/sanitizeHtml';
import prisma from './lib/prisma';
import authRoutes from './routes/auth';
import { autoCompleteOldOrders } from './jobs/autoCompleteOrders';

// Load biến môi trường (override: true để nodemon reload .env khi khởi động lại)
dotenv.config({ override: true });

const app = express();
const PORT = process.env.PORT || 4000;
const isProduction = process.env.NODE_ENV === 'production';

// ─── Security Headers ────────────────────────────────────────────────────────
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
  next();
});

// ─── Middleware ───────────────────────────────────────────────────────────────

// CORS — chỉ cho phép whitelist origin (production) hoặc localhost/127.0.0.1 (dev)
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
  process.env.ADMIN_URL || 'http://localhost:3001',
  ...(process.env.EXTRA_CORS_ORIGINS ? process.env.EXTRA_CORS_ORIGINS.split(',').map((s) => s.trim()) : []),
].filter(Boolean);

const isLocalDevOrigin = (origin: string) =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

app.use(
  cors({
    origin: function (origin, callback) {
      // Cho phép server-to-server / webhook / curl không có Origin header
      if (!origin || allowedOrigins.includes(origin) || (!isProduction && isLocalDevOrigin(origin))) {
        callback(null, true);
      } else {
        callback(new Error(`Origin không được phép truy cập: ${origin}`));
      }
    },
    credentials: true,
  })
);

// Parse JSON body và lưu rawBody để xác thực chữ ký webhook SePay
app.use(express.json({
  limit: '10mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));

// Parse URL-encoded body (form data)
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files
import path from 'path';
import multer from 'multer';
import fs from 'fs';

const uploadsRootDir = fs.existsSync(path.resolve(process.cwd(), 'uploads'))
  ? path.resolve(process.cwd(), 'uploads')
  : path.join(__dirname, '..', 'uploads');
app.use('/uploads', express.static(uploadsRootDir));

// ─── Upload route ────────────────────────────────────────────────────────────
const uploadsDir = path.join(uploadsRootDir, 'dishes');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const name = `dish_${Date.now()}${ext}`;
    cb(null, name);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|gif|webp)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ chấp nhận file ảnh (jpg, png, gif, webp)'));
    }
  },
});

const uploadLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyPrefix: 'upload',
  message: 'Bạn tải ảnh lên quá nhiều lần. Vui lòng thử lại sau 10 phút.',
});

async function authorizeUpload(req: AuthRequest, res: express.Response, next: express.NextFunction) {
  // 1. Người dùng / Admin đã đăng nhập JWT
  if (req.user) {
    next();
    return;
  }
  // 2. Khách vãng lai có phiên chat hợp lệ đang hoạt động
  const guestSessionId =
    typeof req.headers['x-guest-session-id'] === 'string'
      ? req.headers['x-guest-session-id'].trim()
      : '';
  if (guestSessionId.length >= 12) {
    const room = await prisma.chatRoom.findFirst({
      where: { guest_session_id: guestSessionId, room_status: { in: ['pending', 'active'] } },
      select: { room_id: true },
    });
    if (room) {
      next();
      return;
    }
  }
  return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tải ảnh lên' });
}

app.post(
  '/api/upload',
  uploadLimiter,
  optionalVerifyToken,
  authorizeUpload,
  upload.single('image'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Không có file nào được tải lên' });
    }
    try {
      const fd = fs.openSync(req.file.path, 'r');
      const headerBuf = Buffer.alloc(16);
      fs.readSync(fd, headerBuf, 0, 16, 0);
      fs.closeSync(fd);
      if (!isValidImageBuffer(headerBuf)) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ success: false, message: 'Nội dung file không phải định dạng ảnh hợp lệ' });
      }
    } catch {
      return res.status(400).json({ success: false, message: 'Không thể kiểm tra file tải lên' });
    }
    const imageUrl = `/uploads/dishes/${req.file.filename}`;
    res.json({ success: true, data: { url: imageUrl } });
  }
);

// ─── Routes ──────────────────────────────────────────────────────────────────

// Health check (kiểm tra đồng thời tiến trình Node.js và kết nối PostgreSQL)
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      db: 'ok',
      message: 'Pizza Genie API is running!',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    logger.error('Health check DB error:', err?.message || err);
    res.status(503).json({
      success: false,
      db: 'error',
      message: 'Database connection degraded',
      timestamp: new Date().toISOString(),
    });
  }
});

// Auth routes
app.use('/api/auth', authRoutes);

// Menu routes
import menuRoutes from './routes/menu';
app.use('/api/menu', menuRoutes);

// Policy routes
import policyRoutes from './routes/policy';
app.use('/api/policies', policyRoutes);

// Store routes
import storeRoutes from './routes/store';
app.use('/api/stores', storeRoutes);

// Shipping routes (tính khoảng cách & phí giao hàng tự động)
import shippingRoutes from './routes/shipping';
app.use('/api/shipping', shippingRoutes);

// Voucher routes (mã giảm giá)
import voucherRoutes from './routes/voucher';
app.use('/api/vouchers', voucherRoutes);

// Cart routes
import cartRoutes from './routes/cart';
app.use('/api/cart', cartRoutes);

// Order routes
import orderRoutes from './routes/order';
app.use('/api/orders', orderRoutes);

// User address routes
import addressRoutes from './routes/address';
app.use('/api/addresses', addressRoutes);


// Customer review routes
import reviewRoutes from './routes/review';
app.use('/api/reviews', reviewRoutes);

// Recommendation routes (gợi ý món ăn)
import recommendationRoutes from './routes/recommendation';
app.use('/api/recommendations', recommendationRoutes);

// Chat routes
import chatRoutes from './routes/chat';
app.use('/api/chat', chatRoutes);

// Admin routes (dashboard quản trị)
import adminRoutes from './routes/admin';
app.use('/api/admin', adminRoutes);

// Webhook routes (tiếp nhận thanh toán SePay)
import webhookRoutes from './routes/webhook';
app.use('/api/webhooks', webhookRoutes);
app.use('/', webhookRoutes); // Fallback cho trường hợp cấu hình thiếu subpath ở cổng thanh toán SePay

// ─── Global Error Handler ────────────────────────────────────────────────────

app.use(globalErrorHandler);

// ─── Process Crash Guards (chống sập tiến trình đột ngột khi lỗi mạng/SMTP/async) ───
process.on('unhandledRejection', (reason) => {
  logger.error('[Process] Unhandled Promise Rejection (đã chặn crash):', reason);
});

process.on('uncaughtException', (err) => {
  logger.error('[Process] Uncaught Exception (đã chặn crash):', err);
});

// ─── Start Server ────────────────────────────────────────────────────────────

async function runAutoCompleteSafe() {
  try {
    await autoCompleteOldOrders();
  } catch (err) {
    logger.warn('[Job] autoCompleteOldOrders tạm lỗi, sẽ tự thử lại chu kỳ sau:', err);
  }
}

async function startServer() {
  // Kết nối Redis (không bắt buộc — app vẫn chạy nếu Redis down)
  await connectRedis();

  // Khởi chạy job tự động hoàn thành đơn hàng cũ (bọc an toàn, không làm sập server)
  await runAutoCompleteSafe();
  setInterval(runAutoCompleteSafe, 30 * 60 * 1000);

  const server = app.listen(PORT, () => {
    logger.info(`Pizza Genie API running at http://localhost:${PORT}`);
    logger.info(`Health check: http://localhost:${PORT}/api/health`);
  });

  // Giữ kết nối TCP ổn định trên Windows localhost, tránh lỗi reset socket ngẫu nhiên
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.on('error', (err: NodeJS.ErrnoException) => {
    logger.error('[Server] HTTP server error:', err.message);
    if (err.code === 'EADDRINUSE') {
      logger.error(`Port ${PORT} đang được sử dụng bởi tiến trình khác.`);
      process.exit(1);
    }
  });
}

startServer().catch((err) => {
  logger.error('Không thể khởi động server:', err);
  process.exit(1);
});

export default app;
