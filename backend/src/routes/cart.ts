import { Router } from 'express';
import { CartController } from '../controllers/cartController';
import { verifyToken, optionalVerifyToken } from '../middleware/auth';

const router = Router();

// Thêm sản phẩm vào giỏ hàng (hỗ trợ: regular, half_half, combo)
router.post('/items', optionalVerifyToken, CartController.addItem);

// Lấy giỏ hàng theo user_id (bắt buộc JWT chính chủ)
router.get('/user/:user_id', verifyToken, CartController.getCartByUser);

// Lấy chi tiết giỏ hàng (chính chủ JWT hoặc X-Cart-Token)
router.get('/:id', optionalVerifyToken, CartController.getCart);

// Xóa 1 mục khỏi giỏ hàng (chính chủ JWT hoặc X-Cart-Token)
router.delete('/items/:cart_item_id', optionalVerifyToken, CartController.removeItem);

// Cập nhật số lượng 1 mục (chính chủ JWT hoặc X-Cart-Token)
router.put('/items/:cart_item_id', optionalVerifyToken, CartController.updateQuantity);

// Xóa toàn bộ giỏ hàng (chính chủ JWT hoặc X-Cart-Token)
router.delete('/:id', optionalVerifyToken, CartController.clearCart);

export default router;
