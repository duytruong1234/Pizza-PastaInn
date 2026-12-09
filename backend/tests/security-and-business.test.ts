import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Ensure JWT_SECRET exists for token tests
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-qa-suite';

import {
  createOtp,
  verifyOtp,
  consumeVerifiedEmail,
  __resetOtpStoresForTests,
} from '../src/services/otpService';
import { sanitizePolicyHtml, isValidImageBuffer } from '../src/utils/sanitizeHtml';
import { evaluateVoucherDiscount, VoucherItem } from '../src/services/voucherService';
import {
  signGuestOrderToken,
  verifyGuestOrderToken,
  signGuestCartToken,
  verifyGuestCartToken,
} from '../src/middleware/auth';
import { createRateLimiter } from '../src/middleware/rateLimit';

test('OTP Service: generates 6-digit OTP, verifies once, tracks verified email, and prevents reuse', () => {
  __resetOtpStoresForTests();
  const otp = createOtp('Customer@Example.com');
  assert.ok(otp && /^\d{6}$/.test(otp), 'OTP must be 6 digits');

  assert.equal(verifyOtp('customer@example.com', otp!), true);
  // Cannot reuse OTP
  assert.equal(verifyOtp('customer@example.com', otp!), false);
  // Email verification flag can be consumed exactly once
  assert.equal(consumeVerifiedEmail('CUSTOMER@example.com'), true);
  assert.equal(consumeVerifiedEmail('customer@example.com'), false);
});

test('OTP Service: locks out OTP after 5 failed brute-force attempts', () => {
  __resetOtpStoresForTests();
  const otp = createOtp('victim@example.com')!;
  const wrongOtp = otp === '000000' ? '999999' : '000000';

  for (let i = 0; i < 5; i++) {
    assert.equal(verifyOtp('victim@example.com', wrongOtp), false);
  }
  // Even the real OTP must now fail because OTP was invalidated
  assert.equal(verifyOtp('victim@example.com', otp), false);
});

test('OTP Service: rate limits after 5 OTP requests per email', () => {
  __resetOtpStoresForTests();
  for (let i = 0; i < 5; i++) {
    assert.ok(createOtp('spam@example.com'));
  }
  assert.equal(createOtp('spam@example.com'), null);
});

test('Policy HTML Sanitizer strips XSS payloads while keeping safe formatting', () => {
  const dirty =
    '<p>Chính sách <strong>giao hàng</strong></p><script>alert(1)</script><img src=x onerror="fetch(1)"><a href="javascript:alert(2)">Click</a><iframe src="https://evil.com"></iframe>';
  const clean = sanitizePolicyHtml(dirty);
  assert.ok(clean.includes('<p>Chính sách <strong>giao hàng</strong></p>'));
  assert.ok(!/<script/i.test(clean));
  assert.ok(!/<iframe/i.test(clean));
  assert.ok(!/onerror\s*=/i.test(clean));
  assert.ok(!/javascript:/i.test(clean));
});

test('Image Magic-Byte Validator accepts real image headers and rejects spoofed text/scripts', () => {
  const fakeJpg = Buffer.from('<script>alert("xss")</script>');
  assert.equal(isValidImageBuffer(fakeJpg), false);

  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(isValidImageBuffer(validJpeg), true);

  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(isValidImageBuffer(validPng), true);

  const validWebp = Buffer.from('RIFF1234WEBPxxxx', 'ascii');
  assert.equal(isValidImageBuffer(validWebp), true);
});

test('Voucher Discount Evaluator enforces caps, thresholds, usage limits, and expiry', () => {
  const samplePercent: VoucherItem = {
    voucher_id: 1,
    code: 'WELCOME20',
    title: '20% off',
    description: '',
    discount_type: 'percent',
    discount_value: 20,
    min_order_value: 150000,
    max_discount: 50000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 100,
    used_count: 10,
    is_active: true,
  };

  // Below min order
  const below = evaluateVoucherDiscount(samplePercent, 100000, 20000, new Date('2026-06-01'));
  assert.equal(below.valid, false);
  assert.equal(below.discount_amount, 0);

  // Valid and capped at 50k
  const capped = evaluateVoucherDiscount(samplePercent, 500000, 20000, new Date('2026-06-01'));
  assert.equal(capped.valid, true);
  assert.equal(capped.discount_amount, 50000);

  // Usage limit exhausted
  const exhausted = evaluateVoucherDiscount(
    { ...samplePercent, used_count: 100 },
    300000,
    0,
    new Date('2026-06-01')
  );
  assert.equal(exhausted.valid, false);

  // Expired
  const expired = evaluateVoucherDiscount(samplePercent, 300000, 0, new Date('2028-01-01'));
  assert.equal(expired.valid, false);
});

test('Signed Guest Order & Cart Tokens isolate scope and prevent cross-ID access', () => {
  const orderToken = signGuestOrderToken(104681);
  assert.equal(verifyGuestOrderToken(orderToken, 104681), true);
  assert.equal(verifyGuestOrderToken(orderToken, 104682), false);
  // Order token must NOT be accepted as a Cart token
  assert.equal(verifyGuestCartToken(orderToken, 104681), false);

  const cartToken = signGuestCartToken(55);
  assert.equal(verifyGuestCartToken(cartToken, 55), true);
  assert.equal(verifyGuestCartToken(cartToken, 56), false);
  assert.equal(verifyGuestOrderToken(cartToken, 55), false);
});

test('Rate Limiter blocks requests exceeding max threshold with HTTP 429', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'unit-test' });
  let nextCount = 0;
  let lastStatus = 200;
  let retryAfter = '';

  const req: any = { ip: '127.0.0.1', headers: {} };
  const res: any = {
    setHeader: (k: string, v: string) => {
      if (k === 'Retry-After') retryAfter = v;
    },
    status: (code: number) => {
      lastStatus = code;
      return { json: () => {} };
    },
  };

  limiter(req, res, () => { nextCount++; });
  limiter(req, res, () => { nextCount++; });
  limiter(req, res, () => { nextCount++; });

  assert.equal(nextCount, 2);
  assert.equal(lastStatus, 429);
  assert.ok(Number(retryAfter) >= 1);
});

test('SePay Webhook does not hardcode isDevMode = true', () => {
  const webhookSrc = fs.readFileSync(path.resolve(__dirname, '../src/routes/webhook.ts'), 'utf8');
  assert.equal(/const\s+isDevMode\s*=\s*true/.test(webhookSrc), false);
});
