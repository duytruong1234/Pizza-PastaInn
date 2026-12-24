import crypto from 'crypto';

/**
 * OTP Service — Tạo, lưu, xác thực OTP qua email an toàn.
 * - Dùng crypto.randomInt() thay vì Math.random()
 * - Giới hạn tối đa 5 lần nhập sai / mã OTP (chống brute-force)
 * - Rate limit gửi OTP: tối đa 5 lần / email / 10 phút
 * - Ghi nhận trạng thái email đã xác thực OTP trong 15 phút để backend kiểm tra khi đăng ký
 * - Không ghi mã OTP plaintext ra console log
 */

interface OtpEntry {
  otp: string;
  expiresAt: number;
  failedAttempts: number;
}

interface RateLimitEntry {
  count: number;
  windowStart: number;
}

const otpStore = new Map<string, OtpEntry>();
const rateLimitStore = new Map<string, RateLimitEntry>();
const verifiedEmailStore = new Map<string, number>();

const OTP_TTL = 5 * 60 * 1000; // 5 phút
const VERIFIED_EMAIL_TTL = 15 * 60 * 1000; // 15 phút
const MAX_VERIFY_ATTEMPTS = 5;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW = 10 * 60 * 1000; // 10 phút

// Cleanup expired entries mỗi 5 phút
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of otpStore.entries()) {
    if (now > entry.expiresAt) otpStore.delete(key);
  }
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW) rateLimitStore.delete(key);
  }
  for (const [key, expiresAt] of verifiedEmailStore.entries()) {
    if (now > expiresAt) verifiedEmailStore.delete(key);
  }
}, 5 * 60 * 1000).unref();

function generateOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function checkRateLimit(emailKey: string): boolean {
  const now = Date.now();
  const entry = rateLimitStore.get(emailKey);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW) {
    rateLimitStore.set(emailKey, { count: 1, windowStart: now });
    return true;
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }

  entry.count += 1;
  return true;
}

function maskEmailForLog(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return '***';
  const head = name.length <= 2 ? name[0] || '*' : name.slice(0, 2);
  return `${head}***@${domain}`;
}

export type OtpPurpose = 'verify' | 'reset';

function buildOtpKey(email: string, purpose: OtpPurpose = 'verify'): string {
  const normalizedEmail = email.trim().toLowerCase();
  return purpose === 'verify' ? normalizedEmail : `${purpose}:${normalizedEmail}`;
}

/**
 * Tạo và lưu OTP 6 chữ số an toàn cho email.
 * @returns Mã OTP hoặc null nếu vượt quá giới hạn gửi.
 */
export function createOtp(email: string, purpose: OtpPurpose = 'verify'): string | null {
  const normalizedEmail = email.trim().toLowerCase();
  const key = buildOtpKey(normalizedEmail, purpose);

  if (!checkRateLimit(key)) {
    return null;
  }

  const otp = generateOtp();
  otpStore.set(key, {
    otp,
    expiresAt: Date.now() + OTP_TTL,
    failedAttempts: 0,
  });

  console.info(`[OTP:${purpose}] Đã khởi tạo mã xác thực cho ${maskEmailForLog(normalizedEmail)} (hết hạn sau 5 phút)`);
  return otp;
}

/**
 * Xác thực OTP (chống brute-force tối đa 5 lần thử sai) và đánh dấu email đã xác thực (chỉ cho purpose='verify').
 */
export function verifyOtp(email: string, otp: string, purpose: OtpPurpose = 'verify'): boolean {
  const normalizedEmail = email.trim().toLowerCase();
  const key = buildOtpKey(normalizedEmail, purpose);
  const entry = otpStore.get(key);

  if (!entry) {
    return false;
  }

  if (Date.now() > entry.expiresAt) {
    otpStore.delete(key);
    return false;
  }

  const provided = String(otp).trim();
  const expectedBuf = Buffer.from(entry.otp, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  const isMatch =
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!isMatch) {
    entry.failedAttempts += 1;
    if (entry.failedAttempts >= MAX_VERIFY_ATTEMPTS) {
      otpStore.delete(key);
    }
    return false;
  }

  // OTP đúng — xóa mã OTP để chống tái sử dụng; chỉ đánh dấu verifiedEmailStore cho mục đích xác thực đăng ký/checkout
  otpStore.delete(key);
  if (purpose === 'verify') {
    verifiedEmailStore.set(normalizedEmail, Date.now() + VERIFIED_EMAIL_TTL);
  }
  return true;
}

/**
 * Kiểm tra và tiêu thụ trạng thái xác thực OTP email trước khi đăng ký tài khoản.
 */
export function consumeVerifiedEmail(email: string): boolean {
  const key = email.trim().toLowerCase();
  const expiresAt = verifiedEmailStore.get(key);
  if (!expiresAt) return false;
  verifiedEmailStore.delete(key);
  return Date.now() <= expiresAt;
}

/**
 * Kiểm tra email còn mã OTP đang chờ hay không.
 */
export function hasPendingOtp(email: string, purpose: OtpPurpose = 'verify'): boolean {
  const key = buildOtpKey(email, purpose);
  const entry = otpStore.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    otpStore.delete(key);
    return false;
  }
  return true;
}

/**
 * Helper reset bộ nhớ phục vụ unit test.
 */
export function __resetOtpStoresForTests(): void {
  otpStore.clear();
  rateLimitStore.clear();
  verifiedEmailStore.clear();
}
