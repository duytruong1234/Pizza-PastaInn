import fs from 'fs';
import path from 'path';
import prisma from '../lib/prisma';

export interface VoucherItem {
  voucher_id: number;
  code: string;
  title: string;
  description: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_order_value: number;
  max_discount: number | null;
  start_date: string;
  end_date: string;
  usage_limit: number;
  used_count: number;
  is_active: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VOUCHERS_FILE = path.join(DATA_DIR, 'vouchers.json');

const DEFAULT_VOUCHERS: VoucherItem[] = [
  {
    voucher_id: 1,
    code: 'WELCOME20',
    title: 'Giảm 20% đơn hàng',
    description: 'Giảm 20% tối đa 50.000đ cho đơn từ 150.000đ',
    discount_type: 'percent',
    discount_value: 20,
    min_order_value: 150000,
    max_discount: 50000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 500,
    used_count: 24,
    is_active: true,
  },
  {
    voucher_id: 2,
    code: 'PIZZA30K',
    title: 'Giảm 30.000đ',
    description: 'Giảm trực tiếp 30.000đ cho đơn hàng từ 200.000đ',
    discount_type: 'fixed',
    discount_value: 30000,
    min_order_value: 200000,
    max_discount: 30000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 500,
    used_count: 41,
    is_active: true,
  },
  {
    voucher_id: 3,
    code: 'FREESHIP',
    title: 'Hỗ trợ 20.000đ phí giao hàng',
    description: 'Giảm ngay 20.000đ cho đơn giao tận nơi từ 180.000đ',
    discount_type: 'fixed',
    discount_value: 20000,
    min_order_value: 180000,
    max_discount: 20000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 1000,
    used_count: 68,
    is_active: true,
  },
  {
    voucher_id: 4,
    code: 'PARTY50K',
    title: 'Ưu đãi tiệc 50.000đ',
    description: 'Giảm 50.000đ cho đơn hàng nhóm từ 350.000đ',
    discount_type: 'fixed',
    discount_value: 50000,
    min_order_value: 350000,
    max_discount: 50000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 300,
    used_count: 15,
    is_active: true,
  },
  {
    voucher_id: 5,
    code: 'VIP80K',
    title: 'Đại tiệc giảm 80.000đ',
    description: 'Giảm ngay 80.000đ cho đơn hàng từ 500.000đ',
    discount_type: 'fixed',
    discount_value: 80000,
    min_order_value: 500000,
    max_discount: 80000,
    start_date: '2025-01-01',
    end_date: '2027-12-31',
    usage_limit: 200,
    used_count: 9,
    is_active: true,
  },
];

function readLegacyJson<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    }
  } catch {
    // Bỏ qua file JSON cũ hỏng
  }
  return fallback;
}

/**
 * Pure helper tính giảm giá từ voucher (dùng chung cho runtime và unit tests).
 */
export function evaluateVoucherDiscount(
  voucher: VoucherItem | null | undefined,
  subtotal: number,
  shippingFee = 0,
  now = new Date()
): {
  valid: boolean;
  message: string;
  voucher?: VoucherItem;
  discount_amount: number;
} {
  if (!voucher || !voucher.is_active) {
    return { valid: false, message: 'Mã giảm giá không tồn tại hoặc đã ngừng áp dụng', discount_amount: 0 };
  }

  const start = new Date(`${voucher.start_date}T00:00:00`);
  const end = new Date(`${voucher.end_date}T23:59:59`);
  if (!isNaN(start.getTime()) && now < start) {
    return { valid: false, message: 'Mã giảm giá chưa đến thời gian áp dụng', discount_amount: 0 };
  }
  if (!isNaN(end.getTime()) && now > end) {
    return { valid: false, message: 'Mã giảm giá đã hết hạn', discount_amount: 0 };
  }
  if (voucher.usage_limit > 0 && voucher.used_count >= voucher.usage_limit) {
    return { valid: false, message: 'Mã giảm giá đã hết lượt sử dụng', discount_amount: 0 };
  }
  if (subtotal < voucher.min_order_value) {
    return {
      valid: false,
      message: `Đơn hàng tối thiểu ${voucher.min_order_value.toLocaleString('vi-VN')}đ để dùng mã ${voucher.code}`,
      discount_amount: 0,
    };
  }

  let discount = 0;
  if (voucher.discount_type === 'percent') {
    discount = Math.round((subtotal * voucher.discount_value) / 100);
    if (voucher.max_discount && voucher.max_discount > 0) {
      discount = Math.min(discount, voucher.max_discount);
    }
  } else {
    discount = voucher.discount_value;
  }

  const maxAllowed = Math.max(0, subtotal + shippingFee);
  discount = Math.max(0, Math.min(discount, maxAllowed));

  return {
    valid: true,
    message: `Áp dụng mã ${voucher.code} thành công (-${discount.toLocaleString('vi-VN')}đ)`,
    voucher,
    discount_amount: discount,
  };
}

let initPromise: Promise<void> | null = null;
let initialized = false;

export class VoucherService {
  /**
   * Khởi tạo bảng PostgreSQL cho Voucher một lần duy nhất
   * và tự động di trú dữ liệu từ file backend/data/vouchers.json cũ (nếu bảng còn trống).
   */
  static async ensureInitialized(): Promise<void> {
    if (initialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS vouchers (
          voucher_id SERIAL PRIMARY KEY,
          code VARCHAR(50) UNIQUE NOT NULL,
          title VARCHAR(200) NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          discount_type VARCHAR(20) NOT NULL DEFAULT 'fixed',
          discount_value INTEGER NOT NULL DEFAULT 0,
          min_order_value INTEGER NOT NULL DEFAULT 0,
          max_discount INTEGER,
          start_date VARCHAR(20) NOT NULL DEFAULT '2025-01-01',
          end_date VARCHAR(20) NOT NULL DEFAULT '2027-12-31',
          usage_limit INTEGER NOT NULL DEFAULT 100,
          used_count INTEGER NOT NULL DEFAULT 0,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);

      // Di trú Vouchers từ file JSON cũ nếu bảng còn trống
      const vCount = await prisma.$queryRawUnsafe<Array<{ cnt: number }>>(
        `SELECT COUNT(*)::int AS cnt FROM vouchers`
      );
      if (Number(vCount?.[0]?.cnt || 0) === 0) {
        const legacyVouchers = readLegacyJson<VoucherItem[]>(VOUCHERS_FILE, DEFAULT_VOUCHERS);
        const seedList = Array.isArray(legacyVouchers) && legacyVouchers.length > 0 ? legacyVouchers : DEFAULT_VOUCHERS;
        for (const v of seedList) {
          await prisma.$executeRawUnsafe(
            `
            INSERT INTO vouchers (
              code, title, description, discount_type, discount_value,
              min_order_value, max_discount, start_date, end_date,
              usage_limit, used_count, is_active
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            ON CONFLICT (code) DO NOTHING
            `,
            String(v.code || '').trim().toUpperCase(),
            String(v.title || ''),
            String(v.description || ''),
            v.discount_type === 'percent' ? 'percent' : 'fixed',
            Number(v.discount_value) || 0,
            Number(v.min_order_value) || 0,
            v.max_discount != null ? Number(v.max_discount) : null,
            String(v.start_date || '2025-01-01'),
            String(v.end_date || '2027-12-31'),
            Number(v.usage_limit) || 100,
            Number(v.used_count) || 0,
            v.is_active !== false
          );
        }
      }

      initialized = true;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });

    return initPromise;
  }

  private static mapVoucherRow(row: any): VoucherItem {
    return {
      voucher_id: Number(row.voucher_id),
      code: String(row.code),
      title: String(row.title || ''),
      description: String(row.description || ''),
      discount_type: row.discount_type === 'percent' ? 'percent' : 'fixed',
      discount_value: Number(row.discount_value) || 0,
      min_order_value: Number(row.min_order_value) || 0,
      max_discount: row.max_discount != null ? Number(row.max_discount) : null,
      start_date: String(row.start_date || '2025-01-01'),
      end_date: String(row.end_date || '2027-12-31'),
      usage_limit: Number(row.usage_limit) || 0,
      used_count: Number(row.used_count) || 0,
      is_active: Boolean(row.is_active),
    };
  }

  static async loadVouchers(): Promise<VoucherItem[]> {
    await this.ensureInitialized();
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM vouchers ORDER BY voucher_id DESC`
    );
    return rows.map((r) => this.mapVoucherRow(r));
  }

  static async listActiveVouchers(): Promise<VoucherItem[]> {
    const vouchers = await this.loadVouchers();
    const now = new Date();
    return vouchers.filter((v) => {
      if (!v.is_active) return false;
      if (v.usage_limit > 0 && v.used_count >= v.usage_limit) return false;
      const end = new Date(`${v.end_date}T23:59:59`);
      if (!isNaN(end.getTime()) && end < now) return false;
      return true;
    });
  }

  static async validateVoucher(
    code: string,
    subtotal: number,
    shippingFee = 0
  ): Promise<{
    valid: boolean;
    message: string;
    voucher?: VoucherItem;
    discount_amount: number;
  }> {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) {
      return { valid: false, message: 'Vui lòng nhập mã giảm giá', discount_amount: 0 };
    }

    await this.ensureInitialized();
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM vouchers WHERE UPPER(code) = $1 LIMIT 1`,
      cleanCode
    );
    const voucher = rows[0] ? this.mapVoucherRow(rows[0]) : null;
    return evaluateVoucherDiscount(voucher, subtotal, shippingFee);
  }

  /**
   * Tăng lượt sử dụng voucher nguyên tử trong PostgreSQL (chống race condition vượt usage_limit).
   */
  static async incrementVoucherUsage(code: string): Promise<boolean> {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) return false;
    await this.ensureInitialized();
    const affected = await prisma.$executeRawUnsafe(
      `
      UPDATE vouchers
      SET used_count = used_count + 1
      WHERE UPPER(code) = $1
        AND is_active = true
        AND (usage_limit <= 0 OR used_count < usage_limit)
      `,
      cleanCode
    );
    return Number(affected) > 0;
  }

  static async createVoucher(payload: Partial<VoucherItem>): Promise<VoucherItem> {
    await this.ensureInitialized();
    const code = (payload.code || '').trim().toUpperCase();
    if (!code) {
      throw new Error('Mã giảm giá không được để trống');
    }

    const existing = await prisma.$queryRawUnsafe<Array<{ voucher_id: number }>>(
      `SELECT voucher_id FROM vouchers WHERE UPPER(code) = $1 LIMIT 1`,
      code
    );
    if (existing.length > 0) {
      throw new Error(`Mã ${code} đã tồn tại`);
    }

    const rows = await prisma.$queryRawUnsafe<any[]>(
      `
      INSERT INTO vouchers (
        code, title, description, discount_type, discount_value,
        min_order_value, max_discount, start_date, end_date,
        usage_limit, used_count, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, $11)
      RETURNING *
      `,
      code,
      payload.title || `Ưu đãi ${code}`,
      payload.description || '',
      payload.discount_type === 'percent' ? 'percent' : 'fixed',
      Math.max(0, Number(payload.discount_value) || 0),
      Math.max(0, Number(payload.min_order_value) || 0),
      payload.max_discount != null ? Math.max(0, Number(payload.max_discount)) : null,
      payload.start_date || new Date().toISOString().slice(0, 10),
      payload.end_date || '2027-12-31',
      Math.max(0, Number(payload.usage_limit) || 100),
      payload.is_active !== false
    );
    return this.mapVoucherRow(rows[0]);
  }

  static async updateVoucher(voucherId: number, payload: Partial<VoucherItem>): Promise<VoucherItem> {
    await this.ensureInitialized();
    const currentRows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM vouchers WHERE voucher_id = $1 LIMIT 1`,
      voucherId
    );
    if (!currentRows[0]) {
      throw new Error('Không tìm thấy mã giảm giá');
    }
    const current = this.mapVoucherRow(currentRows[0]);
    const updatedCode = payload.code ? payload.code.trim().toUpperCase() : current.code;

    if (updatedCode !== current.code) {
      const dup = await prisma.$queryRawUnsafe<Array<{ voucher_id: number }>>(
        `SELECT voucher_id FROM vouchers WHERE UPPER(code) = $1 AND voucher_id <> $2 LIMIT 1`,
        updatedCode,
        voucherId
      );
      if (dup.length > 0) {
        throw new Error(`Mã ${updatedCode} đã tồn tại`);
      }
    }

    const updatedRows = await prisma.$queryRawUnsafe<any[]>(
      `
      UPDATE vouchers
      SET
        code = $1,
        title = $2,
        description = $3,
        discount_type = $4,
        discount_value = $5,
        min_order_value = $6,
        max_discount = $7,
        start_date = $8,
        end_date = $9,
        usage_limit = $10,
        is_active = $11
      WHERE voucher_id = $12
      RETURNING *
      `,
      updatedCode,
      payload.title !== undefined ? payload.title : current.title,
      payload.description !== undefined ? payload.description : current.description,
      payload.discount_type !== undefined
        ? payload.discount_type === 'percent'
          ? 'percent'
          : 'fixed'
        : current.discount_type,
      payload.discount_value !== undefined ? Math.max(0, Number(payload.discount_value)) : current.discount_value,
      payload.min_order_value !== undefined ? Math.max(0, Number(payload.min_order_value)) : current.min_order_value,
      payload.max_discount !== undefined
        ? payload.max_discount != null
          ? Math.max(0, Number(payload.max_discount))
          : null
        : current.max_discount,
      payload.start_date !== undefined ? payload.start_date : current.start_date,
      payload.end_date !== undefined ? payload.end_date : current.end_date,
      payload.usage_limit !== undefined ? Math.max(0, Number(payload.usage_limit)) : current.usage_limit,
      payload.is_active !== undefined ? Boolean(payload.is_active) : current.is_active,
      voucherId
    );
    return this.mapVoucherRow(updatedRows[0]);
  }

  static async deleteVoucher(voucherId: number): Promise<void> {
    await this.ensureInitialized();
    await prisma.$executeRawUnsafe(`DELETE FROM vouchers WHERE voucher_id = $1`, voucherId);
  }
}
