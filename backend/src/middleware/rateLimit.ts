import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyPrefix?: string;
}

const allStores: Map<string, RateLimitBucket>[] = [];

setInterval(() => {
  const now = Date.now();
  for (const store of allStores) {
    for (const [k, bucket] of store.entries()) {
      if (now >= bucket.resetAt) {
        store.delete(k);
      }
    }
  }
}, 5 * 60 * 1000).unref();

export function createRateLimiter(options: RateLimitOptions) {
  const store = new Map<string, RateLimitBucket>();
  allStores.push(store);

  const {
    windowMs,
    max,
    message = 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
    keyPrefix = 'rl',
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = store.get(key);

    if (!bucket || now >= bucket.resetAt) {
      store.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (bucket.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      sendError(res, message, 429);
      return;
    }

    bucket.count += 1;
    next();
  };
}
