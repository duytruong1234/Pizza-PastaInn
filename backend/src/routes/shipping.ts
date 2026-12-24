import { Router, Request, Response } from 'express';
import { ShippingService } from '../services/shippingService';
import { sendSuccess, sendError } from '../utils/response';

const router = Router();

/**
 * GET /api/shipping/geocode?q=...
 * Tìm kiếm tọa độ từ địa chỉ văn bản
 */
router.get('/geocode', async (req: Request, res: Response) => {
  const { q } = req.query;
  if (!q || typeof q !== 'string') {
    return sendError(res, 'Vui lòng cung cấp chuỗi địa chỉ cần tìm', 400);
  }

  try {
    const features = await ShippingService.geocodeAddress(q);
    sendSuccess(res, { data: features });
  } catch (error: any) {
    console.error('[ShippingRouter] Geocoding error:', error);
    sendError(res, error.message || 'Lỗi xác định tọa độ địa chỉ', 500);
  }
});

export function parseCoordinatePair(
  latitude: unknown,
  longitude: unknown
): { lat: number; lon: number } | null {
  const parseOne = (val: unknown): number | null => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return null;
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };
  const lat = parseOne(latitude);
  const lon = parseOne(longitude);
  if (lat === null || lon === null) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/**
 * POST /api/shipping/calculate (và alias /api/shipping/quote)
 * Tính chi nhánh gần nhất, khoảng cách (mét/km) và phí giao hàng (<= 4km: 0đ, > 4km: 20.000đ)
 */
router.post(['/calculate', '/quote'], async (req: Request, res: Response) => {
  const { latitude, longitude, address } = req.body || {};

  const parsedCoords = parseCoordinatePair(latitude, longitude);
  const hasCoords = parsedCoords !== null;
  const hasAddress = typeof address === 'string' && address.trim().length > 0;

  if (!hasCoords && !hasAddress) {
    return sendError(res, 'Vui lòng cung cấp tọa độ hoặc địa chỉ giao hàng', 400);
  }

  try {
    const result = await ShippingService.calculateShipping(
      parsedCoords ? parsedCoords.lat : null,
      parsedCoords ? parsedCoords.lon : null,
      hasAddress ? address.trim() : null
    );
    sendSuccess(res, { data: result });
  } catch (error: any) {
    console.error('[ShippingRouter] Calculate shipping error:', error);
    sendError(res, error.message || 'Lỗi tính toán phí giao hàng', 500);
  }
});

export default router;
