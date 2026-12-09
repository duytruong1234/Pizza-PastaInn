import { Router } from 'express';
import { ReviewController } from '../controllers/reviewController';
import { verifyToken } from '../middleware/auth';

const router = Router();

// Lấy danh sách đánh giá công khai
router.get('/', ReviewController.getPublicReviews);

// Kiểm tra order có thể review được không (bắt buộc đăng nhập)
router.get('/order-check/:orderId', verifyToken, ReviewController.checkOrderReviewEligibility);

// Gửi đánh giá mới (bắt buộc đăng nhập)
router.post('/', verifyToken, ReviewController.createReview);

// Cập nhật đánh giá (chỉ chủ sở hữu hoặc admin)
router.patch('/:id', verifyToken, ReviewController.updateReview);

// Xóa đánh giá (chỉ chủ sở hữu hoặc admin)
router.delete('/:id', verifyToken, ReviewController.deleteReview);

export default router;
