import { Router } from 'express';
import { sendSuccess, sendError } from '../utils/response';
import { verifyToken, AuthRequest } from '../middleware/auth';
import * as recommendationService from '../services/recommendationService';
import { BasketAnalysisService } from '../services/basketAnalysisService';
import {
  getSimilarDishesByIngredient,
  getVegetarianDishes,
  getCandidateIngredientsForSurvey,
  evaluateSuitableDishes,
} from '../services/menuRecommendationEngine';

const router = Router();

function parseSafeLimit(raw: unknown, fallback: number, max = 50): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.min(max, Math.floor(num));
}

function parsePositiveInt(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

// Lấy danh sách món phổ biến nhất (Thống kê sản lượng đơn hoàn tất)
// GET /api/recommendations/popular
router.get('/popular', async (_req, res) => {
  try {
    const data = await recommendationService.getPopularDishes();
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Lấy danh sách món hay đặt lại của người dùng (bắt buộc JWT, lấy từ req.user)
// GET /api/recommendations/reorder
router.get('/reorder', verifyToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) {
      return sendError(res, 'Vui lòng đăng nhập để xem lịch sử món yêu thích', 401);
    }
    const data = await recommendationService.getReorderFavorites(userId);
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 4 (Giỏ hàng): Chỉ hiển thị các món kết hợp đã được Quản lý xác nhận trong bảng dish_pairings
// GET /api/recommendations/together?dish_ids=1,2,3
router.get('/together', async (req, res) => {
  try {
    const dishIdsStr = req.query.dish_ids as string;
    if (!dishIdsStr) {
      return sendError(res, 'Vui lòng cung cấp dish_ids', 400);
    }
    const dishIds = dishIdsStr
      .split(',')
      .map((id) => parseInt(id.trim(), 10))
      .filter((id) => Number.isInteger(id) && id > 0);

    if (dishIds.length === 0) {
      return sendSuccess(res, { data: [] });
    }

    const limit = parseSafeLimit(req.query.limit, 4, 50);
    const data = await BasketAnalysisService.getHybridCartRecommendations(dishIds, limit);
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Lấy danh sách món được đánh giá cao nhất (AVG >= 4.0 sao)
// GET /api/recommendations/top-rated
router.get('/top-rated', async (_req, res) => {
  try {
    const data = await recommendationService.getTopRatedDishes();
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Gợi ý món kết hợp & Combo từ lịch sử đặt món của khách hàng (bắt buộc JWT)
// GET /api/recommendations/history-suggestions
router.get('/history-suggestions', verifyToken, async (req: AuthRequest, res) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) {
      return sendError(res, 'Vui lòng đăng nhập để xem gợi ý cá nhân hóa', 401);
    }
    const limit = parseSafeLimit(req.query.limit, 6, 50);
    const data = await recommendationService.getHistoryBasedSuggestions(userId, limit);
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 2: Gợi ý Combo phù hợp dựa trên các món khách hàng thêm vào giỏ hàng
// POST /api/recommendations/combo-upsell
router.post('/combo-upsell', async (req, res) => {
  try {
    const { dish_ids } = req.body || {};
    if (!dish_ids || !Array.isArray(dish_ids) || dish_ids.length === 0) {
      return sendError(res, 'Vui lòng cung cấp dish_ids', 400);
    }
    const validIds = dish_ids
      .map((id: unknown) => parsePositiveInt(id))
      .filter((id): id is number => id !== null);
    if (validIds.length === 0) {
      return sendSuccess(res, { data: [] });
    }
    const data = await recommendationService.suggestCombosForCart(validIds);
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 4 (Xem chi tiết món): Chỉ hiển thị các món kết hợp đã được Quản lý xác nhận trong dish_pairings
// GET /api/recommendations/pairings/:dishId
router.get('/pairings/:dishId', async (req, res) => {
  try {
    const dishId = parsePositiveInt(req.params.dishId);
    if (!dishId) {
      return sendError(res, 'dishId không hợp lệ', 400);
    }
    const limit = parseSafeLimit(req.query.limit, 4, 50);
    const data = await BasketAnalysisService.getHybridDishPairings(dishId, limit);
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 1: Gợi ý món ăn tương tự dựa trên categories và dishes.ingredient
// GET /api/recommendations/similar/:dishId
router.get('/similar/:dishId', async (req, res) => {
  try {
    const dishId = parsePositiveInt(req.params.dishId);
    if (!dishId) {
      return sendError(res, 'dishId không hợp lệ', 400);
      }
    const limit = parseSafeLimit(req.query.limit, 4, 50);
    const data = await getSimilarDishesByIngredient(dishId, limit);
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 3: Gợi ý món ăn chay (truy vấn các món có dishes.dish_type = 'chay')
// GET /api/recommendations/vegetarian
router.get('/vegetarian', async (_req, res) => {
  try {
    const data = await getVegetarianDishes();
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 5 (Câu 6): Lấy danh sách nguyên liệu đối chiếu theo danh mục đã chọn ở Câu 5 và ẩn dị ứng ở Câu 2
// POST /api/recommendations/suitable/ingredients
router.post('/suitable/ingredients', async (req, res) => {
  try {
    const {
      diet = 'all',
      allergies = [],
      canEatSpicy = 'yes',
      partySize = '3_4',
      categories = ['any'],
    } = req.body || {};

    const data = await getCandidateIngredientsForSurvey({
      diet,
      allergies: Array.isArray(allergies) ? allergies : [],
      canEatSpicy,
      partySize,
      categories: Array.isArray(categories) ? categories : ['any'],
    });
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

// Chức năng 5: Gợi ý món ăn phù hợp (Lọc theo Câu 1..5 và chấm điểm thang 100 ở Câu 6)
// POST /api/recommendations/suitable
router.post('/suitable', async (req, res) => {
  try {
    const {
      diet = 'all',
      allergies = [],
      canEatSpicy = 'yes',
      partySize = '3_4',
      categories = ['any'],
      favoriteIngredients = [],
    } = req.body || {};

    const data = await evaluateSuitableDishes({
      diet,
      allergies: Array.isArray(allergies) ? allergies : [],
      canEatSpicy,
      partySize,
      categories: Array.isArray(categories) ? categories : ['any'],
      favoriteIngredients: Array.isArray(favoriteIngredients) ? favoriteIngredients : [],
    });
    sendSuccess(res, { data });
  } catch (error: any) {
    sendError(res, error.message, 500);
  }
});

export default router;
