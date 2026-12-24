// Client API routes — chat trực tiếp với Admin
import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../utils/logger';
import { AuthRequest, optionalVerifyToken } from '../middleware/auth';

const router = Router();

export function isValidChatImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 255 || /\s/.test(trimmed)) return false;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/')
  );
}

function getGuestSessionId(req: AuthRequest): string | null {
  const fromHeader = req.headers['x-guest-session-id'];
  if (typeof fromHeader === 'string' && fromHeader.trim()) return fromHeader.trim();
  const fromQuery = req.query.guest_session_id;
  if (typeof fromQuery === 'string' && fromQuery.trim()) return fromQuery.trim();
  const fromBody = req.body?.guest_session_id;
  if (typeof fromBody === 'string' && fromBody.trim()) return fromBody.trim();
  return null;
}

function canAccessChatRoom(
  req: AuthRequest,
  room: { customer_id: number | null; guest_session_id: string | null }
): boolean {
  if (req.user && (req.user.role === 'admin' || req.user.role === 'cashier')) {
    return true;
  }
  if (room.customer_id && req.user && req.user.user_id === room.customer_id) {
    return true;
  }
  const guestSessionId = getGuestSessionId(req);
  if (room.guest_session_id && guestSessionId && room.guest_session_id === guestSessionId) {
    return true;
  }
  return false;
}

/**
 * POST /api/chat/rooms/init
 * Khởi tạo hoặc tìm phòng chat hoạt động cho khách hàng/khách vãng lai
 */
router.post('/rooms/init', optionalVerifyToken, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { customer_id, guest_session_id, guest_name, guest_phone, guest_address } = req.body;

    // 1. Phía khách hàng đã đăng nhập (bắt buộc xác thực JWT, không tin customer_id từ body)
    if (req.user || customer_id !== undefined) {
      if (!req.user) {
        sendError(res, 'Vui lòng đăng nhập để sử dụng chat thành viên', 401);
        return;
      }

      const customerIdInt = req.user.user_id;
      const customer = await prisma.user.findUnique({
        where: { user_id: customerIdInt },
        select: { user_id: true },
      });

      if (!customer) {
        sendError(res, 'Không tìm thấy khách hàng', 404);
        return;
      }

      // Tìm phòng chat đang chờ hoặc đang hoạt động
      let room = await prisma.chatRoom.findFirst({
        where: {
          customer_id: customerIdInt,
          room_status: { in: ['pending', 'active'] },
        },
        include: {
          customer: { select: { user_id: true, username: true, email: true, phone: true } },
        },
      });

      // Nếu chưa có, tạo phòng mới
      if (!room) {
        room = await prisma.chatRoom.create({
          data: {
            customer_id: customerIdInt,
            room_status: 'pending',
          },
          include: {
            customer: { select: { user_id: true, username: true, email: true, phone: true } },
          },
        });
      }

      sendSuccess(res, { data: room, message: 'Khởi tạo phòng chat thành công' });
      return;
    }

    // 2. Phía khách vãng lai (guest) — bắt buộc guest_session_id đủ dài không dễ đoán
    if (guest_session_id) {
      const normalizedSession = String(guest_session_id).trim();
      if (normalizedSession.length < 12) {
        sendError(res, 'Phiên khách vãng lai không hợp lệ', 400);
        return;
      }

      // Tìm phòng chat của session đang chờ hoặc đang hoạt động
      let room = await prisma.chatRoom.findFirst({
        where: {
          guest_session_id: normalizedSession,
          room_status: { in: ['pending', 'active'] },
        },
      });

      // Nếu tìm thấy, trả về ngay
      if (room) {
        sendSuccess(res, { data: room, message: 'Lấy phòng chat hiện có thành công' });
        return;
      }

      // Nếu chưa có phòng và có thông tin đăng ký -> Tạo mới
      if (guest_name && guest_phone && guest_address) {
        room = await prisma.chatRoom.create({
          data: {
            guest_session_id: normalizedSession,
            guest_name: String(guest_name).trim(),
            guest_phone: String(guest_phone).trim(),
            guest_address: String(guest_address).trim(),
            room_status: 'pending',
          },
        });
        sendSuccess(res, { data: room, message: 'Khởi tạo phòng chat khách vãng lai thành công' });
        return;
      }

      // Chưa có phòng và thiếu thông tin -> Yêu cầu nhập form
      sendSuccess(res, {
        data: null,
        message: 'Yêu cầu điền thông tin để bắt đầu trò chuyện',
        meta: { require_info: true }
      });
      return;
    }

    sendError(res, 'Thiếu thông tin khách hàng hoặc guest_session_id', 400);
  } catch (err) {
    logger.error('Chat rooms init error:', err);
    sendError(res, 'Lỗi khi khởi tạo phòng chat', 500);
  }
});

/**
 * GET /api/chat/rooms/:roomId/messages
 * Lấy danh sách tin nhắn của một phòng chat (yêu cầu chính chủ / admin / khớp guest_session_id)
 */
router.get('/rooms/:roomId/messages', optionalVerifyToken, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const roomId = Number(req.params.roomId);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      sendError(res, 'Mã phòng chat không hợp lệ', 400);
      return;
    }

    const room = await prisma.chatRoom.findUnique({
      where: { room_id: roomId },
      select: { room_id: true, customer_id: true, guest_session_id: true },
    });

    if (!room) {
      sendError(res, 'Phòng chat không tồn tại', 404);
      return;
    }

    if (!canAccessChatRoom(req, room)) {
      sendError(res, 'Bạn không có quyền truy cập phòng chat này', 403);
      return;
    }

    const messages = await prisma.message.findMany({
      where: { room_id: roomId },
      include: {
        images: true,
        sender: { select: { user_id: true, username: true, avatar: true } },
      },
      orderBy: { created_at: 'asc' },
    });

    sendSuccess(res, { data: messages });
  } catch (err) {
    logger.error('Fetch messages error:', err);
    sendError(res, 'Lỗi khi lấy tin nhắn', 500);
  }
});

/**
 * POST /api/chat/rooms/:roomId/messages
 * Gửi tin nhắn mới (Khách hàng hoặc Khách vãng lai gửi)
 */
router.post('/rooms/:roomId/messages', optionalVerifyToken, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const roomId = Number(req.params.roomId);
    const { message_text, image_urls } = req.body || {};

    if (!Number.isInteger(roomId) || roomId <= 0) {
      sendError(res, 'Mã phòng chat không hợp lệ', 400);
      return;
    }

    const trimmedText = typeof message_text === 'string' ? message_text.trim() : '';
    const sanitizedImages: string[] = [];
    if (image_urls !== undefined) {
      if (!Array.isArray(image_urls)) {
        sendError(res, 'Danh sách hình ảnh không hợp lệ', 400);
        return;
      }
      if (image_urls.length > 5) {
        sendError(res, 'Chỉ được gửi tối đa 5 hình ảnh mỗi tin nhắn', 400);
        return;
      }
      for (const url of image_urls) {
        if (!isValidChatImageUrl(url)) {
          sendError(res, 'Đường dẫn hình ảnh không hợp lệ', 400);
          return;
        }
        sanitizedImages.push(url.trim());
      }
    }

    if (!trimmedText && sanitizedImages.length === 0) {
      sendError(res, 'Nội dung tin nhắn hoặc hình ảnh là bắt buộc', 400);
      return;
    }

    // 1. Kiểm tra sự tồn tại và quyền truy cập của phòng
    const room = await prisma.chatRoom.findUnique({
      where: { room_id: roomId }
    });

    if (!room) {
      sendError(res, 'Phòng chat không tồn tại', 404);
      return;
    }

    if (!canAccessChatRoom(req, room)) {
      sendError(res, 'Bạn không có quyền gửi tin nhắn vào phòng chat này', 403);
      return;
    }

    // 2. Nếu phòng đã đóng -> Tự động mở lại ở trạng thái pending
    const statusUpdate = room.room_status === 'closed' ? 'pending' : undefined;
    const verifiedSenderId = req.user ? req.user.user_id : null;

    // 3. Tạo tin nhắn mới bằng Transaction
    const message = await prisma.$transaction(async (tx) => {
      const newMsg = await tx.message.create({
        data: {
          room_id: roomId,
          sender_type: 'customer', // API này dành riêng cho Client gửi tin
          sender_id: verifiedSenderId,
          message_text: trimmedText,
          is_read: false,
        },
      });

      // Tạo các MessageImage đính kèm nếu có
      if (sanitizedImages.length > 0) {
        for (const url of sanitizedImages) {
          await tx.messageImage.create({
            data: {
              message_id: newMsg.message_id,
              image_url: url,
            },
          });
        }
      }

      // Cập nhật trạng thái phòng chat và thời gian cập nhật
      await tx.chatRoom.update({
        where: { room_id: roomId },
        data: {
          updated_at: new Date(),
          ...(statusUpdate && { room_status: statusUpdate }),
        },
      });

      return newMsg;
    });

    // Lấy thông tin tin nhắn đầy đủ kèm hình ảnh để trả về
    const fullMessage = await prisma.message.findUnique({
      where: { message_id: message.message_id },
      include: {
        images: true,
        sender: { select: { user_id: true, username: true, avatar: true } },
      },
    });

    sendSuccess(res, { data: fullMessage, message: 'Gửi tin nhắn thành công' }, 201);
  } catch (err) {
    logger.error('Send message error:', err);
    sendError(res, 'Lỗi khi gửi tin nhắn', 500);
  }
});

export default router;
