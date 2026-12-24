import { Request, Response } from 'express';
import { sendSuccess, sendError } from '../utils/response';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth';

export function parseValidatedItemRatings(
  rawItems: unknown
): { valid: true; items: Array<{ dish_name: string; dish_image: string | null; rating_star: number }>; avgRating: number } | { valid: false; message: string } {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { valid: false, message: 'Please rate at least one dish' };
  }
  const normalized: Array<{ dish_name: string; dish_image: string | null; rating_star: number }> = [];
  for (const item of rawItems) {
    const dishName = typeof item?.dish_name === 'string' ? item.dish_name.trim() : '';
    const starNum = Number(item?.rating_star);
    if (!dishName || !Number.isInteger(starNum) || starNum < 1 || starNum > 5) {
      return { valid: false, message: 'Each dish rating must have a name and integer rating between 1-5' };
    }
    normalized.push({
      dish_name: dishName.slice(0, 200),
      dish_image: item?.dish_image ? String(item.dish_image) : null,
      rating_star: starNum,
    });
  }
  const avgRating = Math.round(
    normalized.reduce((sum, item) => sum + item.rating_star, 0) / normalized.length
  );
  return { valid: true, items: normalized, avgRating };
}

export class ReviewController {
  /**
   * Tạo đánh giá mới (POST /api/reviews)
   * Yêu cầu JWT — user_id lấy từ req.user.user_id
   */
  static async createReview(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return sendError(res, 'Vui lòng đăng nhập để gửi đánh giá', 401);
      }

      const { comment, image_url, order_id, item_ratings } = req.body || {};

      if (!order_id) {
        return sendError(res, 'Order ID is required to submit a review', 400);
      }

      const parsedOrderId = Number(order_id);
      if (!Number.isInteger(parsedOrderId) || parsedOrderId <= 0) {
        return sendError(res, 'Invalid order ID', 400);
      }

      const parsedRatings = parseValidatedItemRatings(item_ratings);
      if (!parsedRatings.valid) {
        return sendError(res, parsedRatings.message, 400);
      }

      const parsedUserId = req.user.user_id;

      // Verify order exists, is completed, and belongs to the user
      const order = await prisma.order.findUnique({
        where: { order_id: parsedOrderId },
      });

      if (!order) {
        return sendError(res, 'Order not found', 404);
      }

      if (order.order_status !== 'completed') {
        return sendError(res, 'You can only review completed orders', 400);
      }

      if (order.user_id !== parsedUserId) {
        return sendError(res, 'This order does not belong to you', 403);
      }

      // Convert image_url array or string to a single string
      let dbImageUrl = '';
      if (image_url) {
        if (Array.isArray(image_url)) {
          dbImageUrl = JSON.stringify(image_url);
        } else {
          dbImageUrl = String(image_url);
        }
      }

      // Create review with item ratings atomically (prevent duplicate review race)
      const review = await prisma.$transaction(async (tx) => {
        const existingReview = await tx.shopReview.findFirst({
          where: { order_id: parsedOrderId },
        });
        if (existingReview) {
          throw Object.assign(new Error('This order has already been reviewed'), { statusCode: 400 });
        }

        const newReview = await tx.shopReview.create({
          data: {
            rating_star: parsedRatings.avgRating,
            comment: comment ? String(comment) : '',
            image_url: dbImageUrl || null,
            is_visible: true,
            created_at: new Date(),
            order_id: parsedOrderId,
            user_id: parsedUserId,
          },
        });

        await tx.reviewItemRating.createMany({
          data: parsedRatings.items.map((item) => ({
            review_id: newReview.review_id,
            dish_name: item.dish_name,
            dish_image: item.dish_image,
            rating_star: item.rating_star,
          })),
        });

        return newReview;
      });

      return sendSuccess(res, {
        data: review,
        message: 'Review submitted successfully!'
      }, 201);
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      if (statusCode >= 500) console.error('Create review error:', error);
      return sendError(res, error?.message || 'Error submitting review', statusCode);
    }
  }

  /**
   * Lấy danh sách đánh giá công khai (GET /api/reviews)
   */
  static async getPublicReviews(req: Request, res: Response) {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 15));

      const [reviews, total] = await Promise.all([
        prisma.shopReview.findMany({
          where: { is_visible: true },
          include: {
            user: { select: { username: true } },
            item_ratings: {
              select: {
                id: true,
                dish_name: true,
                dish_image: true,
                rating_star: true,
              },
            },
          },
          orderBy: { created_at: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.shopReview.count({
          where: { is_visible: true },
        }),
      ]);

      return sendSuccess(res, {
        data: {
          reviews,
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        }
      });
    } catch (error) {
      console.error('Get public reviews error:', error);
      return sendError(res, 'Error fetching reviews', 500);
    }
  }

  /**
   * Kiểm tra xem order có thể review được không (GET /api/reviews/order-check/:orderId)
   */
  static async checkOrderReviewEligibility(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return sendError(res, 'Vui lòng đăng nhập để kiểm tra đơn hàng', 401);
      }

      const orderId = parseInt(String(req.params.orderId));
      const userId = req.user.user_id;

      if (isNaN(orderId)) {
        return sendError(res, 'Invalid order ID', 400);
      }

      // Fetch order with items (including half-half pizzas)
      const order = await prisma.order.findUnique({
        where: { order_id: orderId },
        include: {
          items: {
            include: {
              dish_price: {
                include: {
                  dish: { select: { dish_name: true, image: true } },
                },
              },
              combo: { select: { combo_name: true, image_combo: true } },
              halves: {
                include: {
                  dish: { select: { dish_name: true, image: true } },
                },
              },
            },
          },
        },
      });

      if (!order) {
        return sendSuccess(res, { data: { canReview: false, reason: 'Order not found' } });
      }

      if (order.user_id !== userId) {
        return sendSuccess(res, { data: { canReview: false, reason: 'Order does not belong to you' } });
      }

      if (order.order_status !== 'completed') {
        return sendSuccess(res, { data: { canReview: false, reason: 'Order is not yet completed' } });
      }

      // Check for existing review
      const existingReview = await prisma.shopReview.findFirst({
        where: { order_id: orderId },
        include: { item_ratings: true },
      });

      if (existingReview) {
        return sendSuccess(res, { data: { canReview: false, reason: 'Order already reviewed', existingReview } });
      }

      // Build items list for the form
      const orderItems = order.items.map((item) => {
        if (item.combo) {
          return {
            name: item.combo.combo_name || 'Combo',
            image: item.combo.image_combo || null,
            quantity: item.quantity || 1,
          };
        }
        if (item.is_half_half && item.halves && item.halves.length > 0) {
          const halfNames = item.halves
            .map((h) => h.dish?.dish_name)
            .filter(Boolean)
            .join(' / ');
          return {
            name: halfNames ? `Pizza Half & Half (${halfNames})` : 'Pizza Half & Half',
            image: item.halves[0]?.dish?.image || item.dish_price?.dish?.image || null,
            quantity: item.quantity || 1,
          };
        }
        return {
          name: item.dish_price?.dish?.dish_name || 'Unknown dish',
          image: item.dish_price?.dish?.image || null,
          quantity: item.quantity || 1,
        };
      });

      // Deduplicate by dish name (combine quantities)
      const uniqueItems: { name: string; image: string | null; quantity: number }[] = [];
      for (const item of orderItems) {
        const existing = uniqueItems.find(u => u.name === item.name);
        if (existing) {
          existing.quantity += item.quantity;
        } else {
          uniqueItems.push({ ...item });
        }
      }

      return sendSuccess(res, {
        data: {
          canReview: true,
          order: {
            order_id: order.order_id,
            order_status: order.order_status,
            created_at: order.created_at,
            total_order: order.total_order,
          },
          items: uniqueItems,
        }
      });
    } catch (error) {
      console.error('Check order review eligibility error:', error);
      return sendError(res, 'Error checking order review eligibility', 500);
    }
  }

  /**
   * Cập nhật đánh giá (PATCH /api/reviews/:id)
   */
  static async updateReview(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return sendError(res, 'Vui lòng đăng nhập để sửa đánh giá', 401);
      }

      const reviewId = parseInt(String(req.params.id));
      const { comment, image_url, item_ratings } = req.body;

      if (isNaN(reviewId)) {
        return sendError(res, 'Invalid review ID', 400);
      }

      // Check review exists
      const existingReview = await prisma.shopReview.findUnique({
        where: { review_id: reviewId }
      });

      if (!existingReview) {
        return sendError(res, 'Review not found', 404);
      }

      // Check ownership strictly via verified JWT user
      const isAdmin = req.user.role === 'admin';
      if (!isAdmin && existingReview.user_id !== req.user.user_id) {
        return sendError(res, 'You do not have permission to edit this review', 403);
      }

      let dbImageUrl = undefined;
      if (image_url) {
        if (Array.isArray(image_url)) {
          dbImageUrl = JSON.stringify(image_url);
        } else {
          dbImageUrl = String(image_url);
        }
      }

      // Validate and calculate new average rating if item_ratings provided
      let avgRating: number | undefined = undefined;
      let validatedRatings: Array<{ dish_name: string; dish_image: string | null; rating_star: number }> | null = null;
      if (item_ratings !== undefined) {
        const parsedRatings = parseValidatedItemRatings(item_ratings);
        if (!parsedRatings.valid) {
          return sendError(res, parsedRatings.message, 400);
        }
        avgRating = parsedRatings.avgRating;
        validatedRatings = parsedRatings.items;
      }

      const updated = await prisma.$transaction(async (tx) => {
        const updatedReview = await tx.shopReview.update({
          where: { review_id: reviewId },
          data: {
            ...(avgRating !== undefined && { rating_star: avgRating }),
            ...(comment !== undefined && { comment: comment || '' }),
            ...(dbImageUrl !== undefined && { image_url: dbImageUrl }),
          }
        });

        // If item_ratings provided, replace them
        if (validatedRatings && validatedRatings.length > 0) {
          await tx.reviewItemRating.deleteMany({
            where: { review_id: reviewId },
          });

          await tx.reviewItemRating.createMany({
            data: validatedRatings.map((item) => ({
              review_id: reviewId,
              dish_name: item.dish_name,
              dish_image: item.dish_image,
              rating_star: item.rating_star,
            })),
          });
        }

        return updatedReview;
      });

      return sendSuccess(res, { data: updated, message: 'Review updated successfully!' });
    } catch (error) {
      console.error('Update review error:', error);
      return sendError(res, 'Error updating review', 500);
    }
  }

  /**
   * Xóa đánh giá (DELETE /api/reviews/:id)
   * Item ratings are auto-deleted via onDelete: Cascade
   */
  static async deleteReview(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return sendError(res, 'Vui lòng đăng nhập để xóa đánh giá', 401);
      }

      const reviewId = parseInt(String(req.params.id));

      if (isNaN(reviewId)) {
        return sendError(res, 'Invalid review ID', 400);
      }

      const existingReview = await prisma.shopReview.findUnique({
        where: { review_id: reviewId }
      });

      if (!existingReview) {
        return sendError(res, 'Review not found', 404);
      }

      // Check ownership strictly via verified JWT user
      const isAdmin = req.user.role === 'admin';
      if (!isAdmin && existingReview.user_id !== req.user.user_id) {
        return sendError(res, 'You do not have permission to delete this review', 403);
      }

      await prisma.shopReview.delete({
        where: { review_id: reviewId }
      });

      return sendSuccess(res, { message: 'Review deleted successfully!' });
    } catch (error) {
      console.error('Delete review error:', error);
      return sendError(res, 'Error deleting review', 500);
    }
  }
}
