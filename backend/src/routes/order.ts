import { Router } from 'express';
import { OrderController } from '../controllers/orderController';
import { verifyToken, optionalVerifyToken } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const phoneLookupLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 60,
  keyPrefix: 'order-phone-lookup',
  message: 'Bạn tra cứu quá nhanh. Vui lòng thử lại sau ít phút.',
});

// Tạo đơn hàng mới (hỗ trợ cả thành viên JWT & khách vãng lai)
router.post('/', optionalVerifyToken, OrderController.createOrder);

// Lấy danh sách đơn hàng theo user_id (bắt buộc JWT chính chủ hoặc nhân viên)
router.get('/user/:user_id', verifyToken, OrderController.getOrdersByUser);

// Lấy danh sách đơn hàng theo số điện thoại (khách tra cứu, có giới hạn tốc độ)
router.get('/phone/:phone', phoneLookupLimiter, optionalVerifyToken, OrderController.getOrdersByPhone);

// Lấy chi tiết 1 đơn hàng (chính chủ JWT / nhân viên / X-Order-Token)
router.get('/:id', optionalVerifyToken, OrderController.getOrder);

// Hủy đơn hàng (chính chủ JWT / nhân viên / X-Order-Token)
router.post('/:id/cancel', optionalVerifyToken, OrderController.cancelOrder);

// Đổi phương thức thanh toán (chính chủ JWT / nhân viên / X-Order-Token)
router.patch('/:id/payment-method', optionalVerifyToken, OrderController.switchPaymentMethod);

export default router;
