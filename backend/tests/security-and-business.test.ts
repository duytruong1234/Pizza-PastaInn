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
import { extractOrderIdFromContent, normalizeSepayPayload } from '../src/routes/webhook';
import { parseCoordinatePair } from '../src/routes/shipping';
import { buildBuckets } from '../src/services/dashboardAnalyticsService';
import { parseValidatedItemRatings } from '../src/controllers/reviewController';
import { isValidChatImageUrl } from '../src/routes/chat';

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

test('SePay Webhook does not hardcode isDevMode = true and handles idempotent atomic updates', () => {
  const webhookSrc = fs.readFileSync(path.resolve(__dirname, '../src/routes/webhook.ts'), 'utf8');
  assert.equal(/const\s+isDevMode\s*=\s*true/.test(webhookSrc), false);
  assert.ok(webhookSrc.includes('tx.order.updateMany'), 'Webhook must conditionally update payment_status atomically');
  assert.ok(webhookSrc.includes('payment_status: { not: \'paid\' }'), 'Webhook must guard against double-paying');
});

test('SePay Payload Normalizer & Order ID Extractor handle case-insensitive transfer types, aliases, and outbound ignores', () => {
  const inUpper = normalizeSepayPayload({
    transferType: 'IN',
    transferAmount: 250000,
    content: 'Thanh toan PIZZA GENIE 104681',
    referenceCode: 'FT26001',
  });
  assert.equal(inUpper.isIncoming, true);
  assert.equal(inUpper.amount, 250000);
  assert.equal(inUpper.amountIn, 250000);
  assert.equal(inUpper.amountOut, 0);
  assert.equal(inUpper.referenceNumber, 'FT26001');
  assert.equal(extractOrderIdFromContent(inUpper.content), 104681);

  const snakeAlias = normalizeSepayPayload({
    transfer_type: 'In',
    amountIn: '185000',
    description: 'DH9988',
    reference_number: 'REF-9988',
  });
  assert.equal(snakeAlias.isIncoming, true);
  assert.equal(snakeAlias.amount, 185000);
  assert.equal(snakeAlias.referenceNumber, 'REF-9988');
  assert.equal(extractOrderIdFromContent(snakeAlias.content), 9988);

  const omittedType = normalizeSepayPayload({
    amount: 99000,
    transactionContent: 'PIZZA_GENIE_77',
  });
  assert.equal(omittedType.isIncoming, true);
  assert.equal(extractOrderIdFromContent(omittedType.content), 77);

  const outgoing = normalizeSepayPayload({
    transferType: 'OUT',
    transferAmount: 50000,
    content: 'PIZZA GENIE 12',
  });
  assert.equal(outgoing.isIncoming, false);
  assert.equal(outgoing.amountOut, 50000);

  const emptyAmount = normalizeSepayPayload({
    transferType: 'in',
    transferAmount: '',
    content: 'PIZZA GENIE 12',
  });
  assert.equal(Number.isNaN(emptyAmount.amount), true);
  assert.equal(extractOrderIdFromContent('Chuyen tien an trua'), null);
});

test('Shipping Coordinate Parser rejects empty strings, NaN, and out-of-range coordinates', () => {
  assert.equal(parseCoordinatePair('', ''), null);
  assert.equal(parseCoordinatePair('   ', '106.7'), null);
  assert.equal(parseCoordinatePair(null, undefined), null);
  assert.equal(parseCoordinatePair('abc', '106.7'), null);
  assert.equal(parseCoordinatePair(95, 106.7), null);
  assert.equal(parseCoordinatePair(10.77, 185), null);
  assert.deepEqual(parseCoordinatePair('10.7769', '106.7009'), { lat: 10.7769, lon: 106.7009 });
  assert.deepEqual(parseCoordinatePair(0, 0), { lat: 0, lon: 0 });
});

test('Policy HTML Sanitizer blocks slash event handlers, nested tags, srcdoc, dangerous style, and entity-encoded URIs', () => {
  const payloads = [
    '<img/onerror=alert(1) src=x>',
    '<scr<script></script>ipt>alert(1)</scr</script>ipt>',
    '<iframe srcdoc="<script>alert(2)</script>"></iframe>',
    '<a formaction="javascript:alert(3)" href="&#106;avascript:alert(4)">Click</a>',
    '<a href="java&#x09;script&#58;alert(5)">Tab</a>',
    '<a href="data:image/svg+xml,<svg onload=alert(6)>">Svg</a>',
    '<span style="background:url(javascript:alert(7))">Styled</span>',
  ].join('');

  const cleaned = sanitizePolicyHtml(payloads);
  assert.ok(!/<script/i.test(cleaned));
  assert.ok(!/<iframe/i.test(cleaned));
  assert.ok(!/onerror\s*=/i.test(cleaned));
  assert.ok(!/srcdoc\s*=/i.test(cleaned));
  assert.ok(!/formaction\s*=/i.test(cleaned));
  assert.ok(!/javascript:/i.test(cleaned));
  assert.ok(!/&#106;avascript:/i.test(cleaned));
  assert.ok(!/data:image\/svg/i.test(cleaned));
  assert.ok(!/url\s*\(/i.test(cleaned));
});

test('OTP Service isolates verify and reset purposes and does not grant registration verification from reset OTP', () => {
  __resetOtpStoresForTests();
  const resetOtp = createOtp('user@example.com', 'reset');
  assert.ok(resetOtp && /^\d{6}$/.test(resetOtp));

  // Reset OTP must NOT verify under 'verify' purpose
  assert.equal(verifyOtp('user@example.com', resetOtp!, 'verify'), false);
  // Reset OTP verifies under 'reset' purpose
  assert.equal(verifyOtp('user@example.com', resetOtp!, 'reset'), true);
  // Reset OTP must NOT populate verifiedEmailStore for registration/checkout
  assert.equal(consumeVerifiedEmail('user@example.com'), false);

  // Separate 'verify' OTP still works independently
  const verifyCode = createOtp('user@example.com', 'verify');
  assert.ok(verifyCode && /^\d{6}$/.test(verifyCode));
  assert.equal(verifyOtp('user@example.com', verifyCode!, 'verify'), true);
  assert.equal(consumeVerifiedEmail('user@example.com'), true);
});

test('Dashboard Analytics buildBuckets(yesterday) ends strictly before today midnight VN time', () => {
  // 2026-06-15 14:30:00+07:00 = 2026-06-15T07:30:00.000Z
  const now = new Date('2026-06-15T07:30:00.000Z');
  const yesterday = buildBuckets('yesterday', now);
  const today = buildBuckets('today', now);

  assert.equal(yesterday.buckets.length, 24);
  assert.equal(yesterday.start.toISOString(), '2026-06-13T17:00:00.000Z');
  assert.equal(yesterday.end.toISOString(), '2026-06-14T16:59:59.999Z');
  assert.ok(yesterday.end.getTime() < today.start.getTime(), 'Yesterday range must not overlap today');
});

test('Review item ratings validator rejects malformed stars and prevents string concatenation bugs', () => {
  const stringStars = parseValidatedItemRatings([
    { dish_name: 'Texas Pizza', rating_star: '5' },
    { dish_name: 'Pepsi', rating_star: '4' },
  ]);
  assert.equal(stringStars.valid, true);
  if (stringStars.valid) {
    assert.equal(stringStars.avgRating, 5);
    assert.equal(stringStars.items[0].rating_star, 5);
  }

  assert.equal(parseValidatedItemRatings([]).valid, false);
  assert.equal(parseValidatedItemRatings([{ dish_name: 'Pizza', rating_star: 'abc' }]).valid, false);
  assert.equal(parseValidatedItemRatings([{ dish_name: 'Pizza', rating_star: 0 }]).valid, false);
  assert.equal(parseValidatedItemRatings([{ dish_name: 'Pizza', rating_star: 6 }]).valid, false);
  assert.equal(parseValidatedItemRatings([{ dish_name: 'Pizza', rating_star: 4.5 }]).valid, false);
  assert.equal(parseValidatedItemRatings([{ dish_name: '   ', rating_star: 5 }]).valid, false);
});

test('Voucher Discount Evaluator enforces VN timezone start/end date boundaries accurately', () => {
  const futureVoucher: VoucherItem = {
    voucher_id: 2,
    code: 'FUTURE10',
    title: 'Future promo',
    description: '',
    discount_type: 'fixed',
    discount_value: 30000,
    min_order_value: 0,
    max_discount: null,
    start_date: '2026-06-20',
    end_date: '2026-06-25',
    usage_limit: 0,
    used_count: 999,
    is_active: true,
  };

  // 2026-06-19 23:30 VN = 2026-06-19T16:30:00Z -> not started yet
  assert.equal(
    evaluateVoucherDiscount(futureVoucher, 200000, 0, new Date('2026-06-19T16:30:00.000Z')).valid,
    false
  );
  // 2026-06-20 00:30 VN = 2026-06-19T17:30:00Z -> already started in VN (even though UTC date is still June 19!)
  assert.equal(
    evaluateVoucherDiscount(futureVoucher, 200000, 0, new Date('2026-06-19T17:30:00.000Z')).valid,
    true
  );
  // 2026-06-25 23:30 VN = 2026-06-25T16:30:00Z -> still valid in VN
  assert.equal(
    evaluateVoucherDiscount(futureVoucher, 200000, 0, new Date('2026-06-25T16:30:00.000Z')).valid,
    true
  );
  // 2026-06-26 00:30 VN = 2026-06-25T17:30:00Z -> expired in VN
  assert.equal(
    evaluateVoucherDiscount(futureVoucher, 200000, 0, new Date('2026-06-25T17:30:00.000Z')).valid,
    false
  );
});

test('Chat image URL validator accepts safe HTTP(S)/uploads URLs and blocks javascript/data/XSS URLs', () => {
  assert.equal(isValidChatImageUrl('/uploads/chat-123.jpg'), true);
  assert.equal(isValidChatImageUrl('https://cdn.example.com/a.png'), true);
  assert.equal(isValidChatImageUrl('javascript:alert(1)'), false);
  assert.equal(isValidChatImageUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isValidChatImageUrl('https://evil.com/x y.png'), false);
  assert.equal(isValidChatImageUrl(''), false);
});

test('Critical backend invariants: auto-complete skips pending orders, email does not double-multiply order_price, admin mutations enforce admin role', () => {
  const autoCompleteSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/jobs/autoCompleteOrders.ts'),
    'utf8'
  );
  assert.equal(/notIn:\s*\['completed',\s*'cancelled'\]/.test(autoCompleteSrc), false);
  const inClauseMatch = autoCompleteSrc.match(/in:\s*\[([^\]]+)\]/);
  assert.ok(inClauseMatch, 'autoCompleteOrders must filter by explicit status allowlist');
  assert.ok(inClauseMatch[1].includes("'confirmed'"));
  assert.equal(inClauseMatch[1].includes("'pending'"), false);

  const emailSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/services/emailService.ts'),
    'utf8'
  );
  assert.equal(/unitPrice\s*\*\s*qty/.test(emailSrc), false);
  assert.ok(emailSrc.includes('Math.round(lineTotal / qty)'));

  const adminSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/routes/admin.ts'),
    'utf8'
  );
  assert.ok(adminSrc.includes("const requireAdmin = checkRole('admin')"));
  assert.ok(adminSrc.includes("router.delete('/dishes/:id', requireAdmin"));
  assert.ok(adminSrc.includes("router.post('/dish-sales/seed', requireAdmin"));
});

test('Shipping voucher FREESHIP requires positive shipping fee and caps discount to shipping_fee', () => {
  const freeship: VoucherItem = {
    voucher_id: 3,
    code: 'FREESHIP',
    title: 'Hỗ trợ 20.000đ phí giao hàng',
    description: 'Giảm ngay 20.000đ cho đơn giao tận nơi từ 180.000đ',
    discount_type: 'fixed',
    discount_value: 20000,
    min_order_value: 180000,
    max_discount: 20000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 1000,
    used_count: 10,
    is_active: true,
  };

  // Pickup or <= 4km (shippingFee = 0) -> must reject, never subtract food subtotal
  const zeroShip = evaluateVoucherDiscount(freeship, 300000, 0, new Date('2026-06-01'));
  assert.equal(zeroShip.valid, false);
  assert.equal(zeroShip.discount_amount, 0);

  // Delivery with 15k shipping fee -> caps at 15k (not 20k)
  const cap15k = evaluateVoucherDiscount(freeship, 300000, 15000, new Date('2026-06-01'));
  assert.equal(cap15k.valid, true);
  assert.equal(cap15k.discount_amount, 15000);

  // Delivery with 20k shipping fee -> full 20k discount
  const full20k = evaluateVoucherDiscount(freeship, 300000, 20000, new Date('2026-06-01'));
  assert.equal(full20k.valid, true);
  assert.equal(full20k.discount_amount, 20000);
});
