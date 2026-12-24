import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import prisma from '../lib/prisma';
import { sendPaymentSuccessEmail } from '../services/emailService';

// Mở rộng interface Request của Express để hỗ trợ rawBody
interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

const router = Router();

export function extractOrderIdFromContent(content: string): number | null {
  const patterns = [
    /PIZZA[^a-z0-9]*GENIE[^0-9]*(\d+)/i,
    /PIZZA[^a-z0-9]*PASTA[^a-z0-9]*INN[^0-9]*(\d+)/i,
    /PIZZA[^a-z0-9]*INN[^0-9]*(\d+)/i,
    /(?:^|[^a-z0-9])(?:DH|DON\s*HANG|ORDER|ORD|MA\s*DON)[^0-9]*(\d+)/i,
  ];

  for (const pattern of patterns) {
    const match = content.match(pattern);
    const orderId = match ? parseInt(match[1], 10) : NaN;
    if (Number.isInteger(orderId) && orderId > 0) {
      return orderId;
    }
  }

  return null;
}

export function normalizeSepayPayload(body: Record<string, any> = {}) {
  const rawTransferType = body.transferType ?? body.transfer_type;
  const transferType =
    rawTransferType !== undefined && rawTransferType !== null
      ? String(rawTransferType).trim().toLowerCase()
      : 'in';
  const rawAmount = body.transferAmount ?? body.amount ?? body.amountIn;
  const amount =
    rawAmount !== undefined && rawAmount !== null && String(rawAmount).trim() !== ''
      ? Number(rawAmount)
      : NaN;
  const content = String(
    body.content ?? body.description ?? body.transferContent ?? body.transactionContent ?? ''
  ).trim();
  const referenceNumberRaw =
    body.referenceCode ?? body.referenceNumber ?? body.reference_number ?? null;
  const referenceNumber =
    referenceNumberRaw !== null && String(referenceNumberRaw).trim()
      ? String(referenceNumberRaw).trim()
      : null;

  return {
    transferType,
    isIncoming: transferType === 'in',
    amount: Number.isFinite(amount) ? amount : NaN,
    amountIn: transferType === 'in' && Number.isFinite(amount) ? amount : 0,
    amountOut: transferType === 'out' && Number.isFinite(amount) ? amount : 0,
    content,
    referenceNumber,
  };
}

/**
 * POST /api/webhooks/sepay
 * Nhận thông báo giao dịch chuyển khoản từ SePay Webhook và cập nhật trạng thái đơn hàng trong PostgreSQL.
 */
router.post(['/sepay', '/'], async (req: RequestWithRawBody, res: Response) => {
  try {
    const signature = req.headers['x-sepay-signature'] as string;
    const timestamp = req.headers['x-sepay-timestamp'] as string;
    const rawBody = req.rawBody;
    const webhookSecret = process.env.SEPAY_WEBHOOK_SECRET;

    console.log('[SePay Webhook] Nhận được thông báo giao dịch mới.');
    console.log('[SePay Webhook] Headers:', JSON.stringify({
      'x-sepay-signature': req.headers['x-sepay-signature'] || 'KHÔNG CÓ',
      'x-sepay-timestamp': req.headers['x-sepay-timestamp'] || 'KHÔNG CÓ',
      'content-type': req.headers['content-type'],
    }));
    console.log('[SePay Webhook] Body:', JSON.stringify(req.body));

    // 1. Kiểm tra cấu hình và sự tồn tại của chữ ký
    if (!webhookSecret) {
      console.error('[SePay Webhook] LỖI: Chưa cấu hình SEPAY_WEBHOOK_SECRET trong file .env');
      return res.status(200).json({
        success: false,
        message: 'Server has not configured webhook secret'
      });
    }

    if (!signature || !rawBody || !timestamp) {
      console.warn('[SePay Webhook] Cảnh báo: Thiếu chữ ký, timestamp hoặc body rỗng.');
      return res.status(200).json({
        success: false,
        message: 'Missing signature, timestamp or payload body'
      });
    }

    // 2. Chống replay attack: kiểm tra timestamp hợp lệ và không quá 5 phút
    const currentTime = Math.floor(Date.now() / 1000);
    const webhookTime = Number(timestamp);
    if (!Number.isFinite(webhookTime) || Math.abs(currentTime - webhookTime) > 300) {
      console.warn('[SePay Webhook] Cảnh báo: Webhook timestamp không hợp lệ hoặc đã quá hạn.');
      return res.status(200).json({
        success: false,
        message: 'Invalid or expired webhook timestamp'
      });
    }

    // 3. Xác thực chữ ký HMAC SHA256 theo tài liệu SePay
    // Chuỗi ký = "{timestamp}.{rawBody}"
    const dataToSign = `${timestamp}.${rawBody.toString()}`;
    const computedSignature = crypto.createHmac('sha256', webhookSecret).update(dataToSign).digest('hex');

    // SePay gửi chữ ký dạng "sha256=<hex>", cần bỏ prefix "sha256=" trước khi so sánh
    const receivedSig = signature.startsWith('sha256=') ? signature.slice(7) : signature;

    // Chuyển đổi sang Buffer để so sánh an toàn chống timing attack
    const sigBuffer = Buffer.from(receivedSig, 'hex');
    const compBuffer = Buffer.from(computedSignature, 'hex');

    let isVerified = false;
    try {
      isVerified = sigBuffer.length === compBuffer.length && crypto.timingSafeEqual(sigBuffer, compBuffer);
    } catch {
      isVerified = false;
    }

    if (!isVerified) {
      console.error('[SePay Webhook] Xác thực chữ ký thất bại. Giao dịch giả mạo!');
      return res.status(200).json({
        success: false,
        message: 'Invalid signature verification'
      });
    }

    console.log('[SePay Webhook] Xác thực chữ ký thành công.');

    // Chỉ xử lý giao dịch tiền vào (transferType = 'in') nếu trường này được SePay cung cấp
    const normalized = normalizeSepayPayload(req.body || {});
    if (!normalized.isIncoming) {
      console.log(`[SePay Webhook] Bỏ qua giao dịch không phải tiền vào (transferType=${normalized.transferType}).`);
      return res.status(200).json({
        success: false,
        message: 'Ignored non-incoming transfer'
      });
    }

    // 3. Phân tích nội dung thanh toán từ SePay
    const amountTransferred = normalized.amount;
    const content = normalized.content;

    if (!content) {
      console.warn('[SePay Webhook] Giao dịch không chứa nội dung chuyển khoản.');
      return res.status(200).json({
        success: false,
        message: 'Transaction content is empty'
      });
    }

    console.log(`[SePay Webhook] Nội dung chuyển khoản nhận được: "${content}" | Số tiền: ${amountTransferred} VND`);

    // 4. Trích xuất order_id từ nội dung chuyển khoản bằng Regex.
    // Hỗ trợ các dạng: "Thanh toan PizzaGenie DH 22", "PIZZA_GENIE_22", "PIZZAGENIE22", "DH22".
    const orderId = extractOrderIdFromContent(content);
    if (!orderId) {
      console.log(`[SePay Webhook] Không tìm thấy mã đơn hàng trong nội dung: "${content}"`);
      return res.status(200).json({
        success: false,
        message: 'No matching order ID found in content'
      });
    }

    console.log(`[SePay Webhook] Trích xuất thành công mã đơn hàng ID: ${orderId}`);

    // 5. Đối chiếu đơn hàng trong cơ sở dữ liệu PostgreSQL qua Prisma
    const order = await prisma.order.findUnique({
      where: { order_id: orderId }
    });

    if (!order) {
      console.warn(`[SePay Webhook] Không tìm thấy đơn hàng ID ${orderId} trong cơ sở dữ liệu.`);
      return res.status(200).json({
        success: false,
        message: `Order ID ${orderId} not found`
      });
    }

    // Không xử lý thanh toán cho đơn đã bị hủy
    if (order.order_status === 'cancelled') {
      console.warn(`[SePay Webhook] Đơn hàng ID ${orderId} đã bị hủy, bỏ qua cập nhật thanh toán.`);
      return res.status(200).json({
        success: false,
        message: `Order ID ${orderId} was cancelled`
      });
    }

    // Nếu đơn hàng đã được cập nhật thanh toán từ trước
    if (order.payment_status === 'paid') {
      console.log(`[SePay Webhook] Đơn hàng ID ${orderId} đã được đánh dấu thanh toán từ trước.`);
      return res.status(200).json({
        success: true,
        message: `Order ID ${orderId} was already paid`
      });
    }

    // Kiểm tra số tiền chuyển khoản thực tế có đủ không
    const amountRequired = Number(order.total_order);

    // Mặc định luôn kiểm tra đủ số tiền. Chỉ bỏ qua khi bật cờ môi trường rõ ràng ngoài production.
    const skipAmountCheck =
      process.env.SEPAY_SKIP_AMOUNT_CHECK === 'true' && process.env.NODE_ENV !== 'production';
    if (!Number.isFinite(amountTransferred) || (amountTransferred < amountRequired && !skipAmountCheck)) {
      console.warn(`[SePay Webhook] Đơn hàng ID ${orderId} chuyển khoản thiếu tiền. Yêu cầu: ${amountRequired} VND, Thực nhận: ${amountTransferred} VND.`);
      return res.status(200).json({
        success: false,
        message: `Amount ${amountTransferred} is less than required ${amountRequired}`
      });
    }

    // 6. Cập nhật trạng thái đơn hàng nguyên tử (atomic) chống race-condition / duplicate webhook
    const now = new Date();
    const shouldAutoConfirm = !order.order_status || order.order_status === 'pending';
    const isPickupOrder = order.order_type === 'pickup';
    const txDateRaw = req.body.transactionDate ? new Date(req.body.transactionDate) : now;
    const transactionDate = Number.isNaN(txDateRaw.getTime()) ? now : txDateRaw;

    const txResult = await prisma.$transaction(async (tx) => {
      if (normalized.referenceNumber) {
        const dupTx = await tx.transaction.findFirst({
          where: { reference_number: normalized.referenceNumber, order_id: orderId },
          select: { id: true },
        });
        if (dupTx) {
          return { status: 'already_paid' as const };
        }
      }

      const updated = await tx.order.updateMany({
        where: {
          order_id: orderId,
          payment_status: { not: 'paid' },
          OR: [{ order_status: null }, { order_status: { not: 'cancelled' } }],
        },
        data: {
          payment_status: 'paid',
          ...(shouldAutoConfirm
            ? {
                order_status: 'confirmed',
                confirmed_at: order.confirmed_at || now,
              }
            : {}),
          ...(!isPickupOrder && !order.estimated_delivery_time
            ? { estimated_delivery_time: new Date(now.getTime() + 35 * 60 * 1000) }
            : {}),
          ...(isPickupOrder && !order.pickup_time
            ? { pickup_time: new Date(now.getTime() + 25 * 60 * 1000) }
            : {}),
        },
      });

      if (updated.count === 0) {
        const latest = await tx.order.findUnique({
          where: { order_id: orderId },
          select: { payment_status: true, order_status: true },
        });
        if (latest?.order_status === 'cancelled') {
          return { status: 'cancelled' as const };
        }
        return { status: 'already_paid' as const };
      }

      // Tạo giao dịch trong bảng tb_transactions với số liệu đã chuẩn hóa
      await tx.transaction.create({
        data: {
          gateway: req.body.gateway || 'Unknown',
          transaction_date: transactionDate,
          account_number: req.body.accountNumber || req.body.account_number || null,
          sub_account: req.body.subAccount || req.body.sub_account || null,
          amount_in: normalized.amountIn,
          amount_out: normalized.amountOut,
          accumulated: Number.isFinite(Number(req.body.accumulated)) ? Number(req.body.accumulated) : 0,
          code: req.body.code || null,
          transaction_content: content || null,
          reference_number: normalized.referenceNumber,
          body: JSON.stringify(req.body),
          order_id: orderId,
        },
      });

      return { status: 'updated' as const };
    });

    if (txResult.status === 'cancelled') {
      console.warn(`[SePay Webhook] Đơn hàng ID ${orderId} đã bị hủy trong lúc xử lý, bỏ qua.`);
      return res.status(200).json({
        success: false,
        message: `Order ID ${orderId} was cancelled`,
      });
    }

    if (txResult.status === 'already_paid') {
      console.log(`[SePay Webhook] Đơn hàng ID ${orderId} đã được xử lý thanh toán trước đó (idempotent).`);
      return res.status(200).json({
        success: true,
        message: `Order ID ${orderId} was already paid`,
      });
    }

    console.log(`[SePay Webhook] THANH TOÁN THÀNH CÔNG: Đơn hàng ID ${orderId} đã được xác nhận thanh toán và ghi nhận lịch sử giao dịch thành công lúc ${now.toISOString()}`);

    // Gửi email thông báo thanh toán thành công (bất đồng bộ)
    sendPaymentSuccessEmail(orderId).catch((err) =>
      console.error(`[SePay Webhook] Lỗi gửi email thanh toán cho đơn ${orderId}:`, err)
    );

    return res.status(200).json({
      success: true,
      message: `Order ID ${orderId} marked as paid and transaction logged successfully`
    });

  } catch (error: any) {
    console.error('[SePay Webhook] Lỗi khi xử lý thông tin webhook:', error);
    return res.status(200).json({
      success: false,
      message: 'Server error occurred but webhook accepted'
    });
  }
});

export default router;
