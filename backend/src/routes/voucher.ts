import { Router, Request, Response } from 'express';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { checkRole } from '../middleware/checkRole';
import { VoucherService } from '../services/voucherService';

const router = Router();

/**
 * GET /api/vouchers
 * Lấy danh sách mã giảm giá đang hoạt động cho trang Checkout
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const data = await VoucherService.listActiveVouchers();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Lỗi tải danh sách mã giảm giá' });
  }
});

/**
 * POST /api/vouchers/apply
 * Kiểm tra và tính số tiền giảm giá cho đơn hàng
 */
router.post('/apply', async (req: Request, res: Response) => {
  try {
    const { code, subtotal, shipping_fee } = req.body || {};
    const result = await VoucherService.validateVoucher(
      String(code || ''),
      Number(subtotal) || 0,
      Number(shipping_fee) || 0
    );
    if (!result.valid) {
      return res.status(400).json({
        success: false,
        message: result.message,
        data: { discount_amount: 0 },
      });
    }
    return res.json({
      success: true,
      message: result.message,
      data: {
        voucher: result.voucher,
        discount_amount: result.discount_amount,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Lỗi áp dụng mã giảm giá' });
  }
});

/**
 * Bảo vệ toàn bộ endpoint quản trị Voucher:
 * Yêu cầu JWT hợp lệ và quyền admin / cashier (tạo/sửa/xóa chỉ admin).
 */
router.use('/admin', verifyToken, checkRole('admin', 'cashier'));

/**
 * GET /api/vouchers/admin
 * Lấy toàn bộ danh sách mã giảm giá cho trang Admin
 */
router.get('/admin', async (_req: AuthRequest, res: Response) => {
  try {
    const data = await VoucherService.loadVouchers();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Lỗi tải danh sách mã giảm giá' });
  }
});

/**
 * POST /api/vouchers/admin
 * Tạo mã giảm giá mới
 */
router.post('/admin', checkRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const created = await VoucherService.createVoucher(req.body || {});
    res.status(201).json({ success: true, message: 'Tạo mã giảm giá thành công', data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || 'Không thể tạo mã giảm giá' });
  }
});

/**
 * PUT /api/vouchers/admin/:id
 * Cập nhật mã giảm giá
 */
router.put('/admin/:id', checkRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const updated = await VoucherService.updateVoucher(id, req.body || {});
    res.json({ success: true, message: 'Cập nhật mã giảm giá thành công', data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || 'Không thể cập nhật mã giảm giá' });
  }
});

/**
 * DELETE /api/vouchers/admin/:id
 * Xóa mã giảm giá
 */
router.delete('/admin/:id', checkRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    await VoucherService.deleteVoucher(id);
    res.json({ success: true, message: 'Đã xóa mã giảm giá' });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || 'Không thể xóa mã giảm giá' });
  }
});

export default router;
