import fs from 'fs';
import path from 'path';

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
    used_count: 13,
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
    used_count: 22,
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
    used_count: 31,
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
    used_count: 46,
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
    used_count: 18,
    is_active: true,
  },
];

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

  const start = new Date(`${voucher.start_date}T00:00:00+07:00`);
  const end = new Date(`${voucher.end_date}T23:59:59+07:00`);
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

  const isShippingVoucher =
    voucher.code.toUpperCase().includes('FREESHIP') ||
    /phí\s*giao\s*hàng|miễn\s*phí\s*ship|freeship/i.test(voucher.title || '');

  if (isShippingVoucher && shippingFee <= 0) {
    return {
      valid: false,
      message: `Mã ${voucher.code} chỉ áp dụng cho đơn giao tận nơi có phát sinh phí giao hàng`,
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

  const maxAllowed = isShippingVoucher ? Math.max(0, shippingFee) : Math.max(0, subtotal + shippingFee);
  discount = Math.max(0, Math.min(discount, maxAllowed));

  return {
    valid: true,
    message: `Áp dụng mã ${voucher.code} thành công (-${discount.toLocaleString('vi-VN')}đ)`,
    voucher,
    discount_amount: discount,
  };
}

// Hàng đợi tuần tự hóa thao tác ghi file JSON để tránh race condition khi nhiều đơn áp mã cùng lúc
let writeQueue: Promise<unknown> = Promise.resolve();

function withFileLock<T>(task: () => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function normalizeVoucher(row: any, fallbackId: number): VoucherItem {
  return {
    voucher_id: Number(row?.voucher_id) || fallbackId,
    code: String(row?.code || '').trim().toUpperCase(),
    title: String(row?.title || ''),
    description: String(row?.description || ''),
    discount_type: row?.discount_type === 'percent' ? 'percent' : 'fixed',
    discount_value: Number(row?.discount_value) || 0,
    min_order_value: Number(row?.min_order_value) || 0,
    max_discount: row?.max_discount != null ? Number(row.max_discount) : null,
    start_date: String(row?.start_date || '2025-01-01'),
    end_date: String(row?.end_date || '2027-12-31'),
    usage_limit: Number(row?.usage_limit) || 0,
    used_count: Number(row?.used_count) || 0,
    is_active: row?.is_active !== false,
  };
}

function writeVouchersAtomic(list: VoucherItem[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${VOUCHERS_FILE}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpFile, `${JSON.stringify(list, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmpFile, VOUCHERS_FILE);
}

function readVouchersFromDisk(): VoucherItem[] {
  if (!fs.existsSync(VOUCHERS_FILE)) {
    const initial = DEFAULT_VOUCHERS.map((v, idx) => normalizeVoucher(v, idx + 1));
    writeVouchersAtomic(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(VOUCHERS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((v, idx) => normalizeVoucher(v, idx + 1));
    }
  } catch {
    // Khôi phục danh sách mặc định nếu tệp cấu hình bị hỏng
  }
  const fallback = DEFAULT_VOUCHERS.map((v, idx) => normalizeVoucher(v, idx + 1));
  writeVouchersAtomic(fallback);
  return fallback;
}

export class VoucherService {
  /**
   * Đảm bảo tệp cấu hình mã giảm giá backend/data/vouchers.json tồn tại và sẵn sàng.
   * Giữ lược đồ PostgreSQL đúng 34 bảng theo Prisma Schema.
   */
  static async ensureInitialized(): Promise<void> {
    await withFileLock(() => {
      readVouchersFromDisk();
    });
  }

  static async loadVouchers(): Promise<VoucherItem[]> {
    const list = await withFileLock(() => readVouchersFromDisk());
    return [...list].sort((a, b) => b.voucher_id - a.voucher_id);
  }

  static async listActiveVouchers(now = new Date()): Promise<VoucherItem[]> {
    const vouchers = await this.loadVouchers();
    return vouchers.filter((v) => {
      if (!v.is_active) return false;
      if (v.usage_limit > 0 && v.used_count >= v.usage_limit) return false;
      const start = new Date(`${v.start_date}T00:00:00+07:00`);
      if (!isNaN(start.getTime()) && start > now) return false;
      const end = new Date(`${v.end_date}T23:59:59+07:00`);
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

    const vouchers = await withFileLock(() => readVouchersFromDisk());
    const voucher = vouchers.find((v) => v.code.toUpperCase() === cleanCode) || null;
    return evaluateVoucherDiscount(voucher, subtotal, shippingFee);
  }

  /**
   * Tăng lượt sử dụng voucher tuần tự (chống race condition vượt usage_limit).
   */
  static async incrementVoucherUsage(code: string): Promise<boolean> {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) return false;

    return withFileLock(() => {
      const list = readVouchersFromDisk();
      const target = list.find((v) => v.code.toUpperCase() === cleanCode);
      if (!target || !target.is_active) return false;
      if (target.usage_limit > 0 && target.used_count >= target.usage_limit) return false;

      target.used_count += 1;
      writeVouchersAtomic(list);
      return true;
    });
  }

  /**
   * Hoàn lại lượt sử dụng voucher nếu transaction tạo đơn thất bại sau khi đã giữ chỗ.
   */
  static async decrementVoucherUsage(code: string): Promise<void> {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) return;

    await withFileLock(() => {
      const list = readVouchersFromDisk();
      const target = list.find((v) => v.code.toUpperCase() === cleanCode);
      if (!target) return;

      target.used_count = Math.max(0, target.used_count - 1);
      writeVouchersAtomic(list);
    });
  }

  /**
   * Đồng bộ số lượt sử dụng (phục vụ script seed dữ liệu mẫu).
   */
  static async setVoucherUsedCount(voucherId: number, usedCount: number): Promise<void> {
    await withFileLock(() => {
      const list = readVouchersFromDisk();
      const target = list.find((v) => v.voucher_id === voucherId);
      if (!target) return;

      target.used_count = Math.max(0, Math.floor(Number(usedCount) || 0));
      writeVouchersAtomic(list);
    });
  }

  static async createVoucher(payload: Partial<VoucherItem>): Promise<VoucherItem> {
    const code = (payload.code || '').trim().toUpperCase();
    if (!code) {
      throw new Error('Mã giảm giá không được để trống');
    }

    const discountType = payload.discount_type === 'percent' ? 'percent' : 'fixed';
    const rawDiscountVal = Number(payload.discount_value);
    if (!Number.isFinite(rawDiscountVal) || rawDiscountVal <= 0) {
      throw new Error('Giá trị giảm phải lớn hơn 0');
    }
    if (discountType === 'percent' && rawDiscountVal > 100) {
      throw new Error('Phần trăm giảm giá không được vượt quá 100%');
    }

    const startDate = payload.start_date || new Date().toISOString().slice(0, 10);
    const endDate = payload.end_date || '2027-12-31';
    if (endDate < startDate) {
      throw new Error('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu');
    }

    const parsedUsageLimit =
      payload.usage_limit !== undefined &&
      payload.usage_limit !== null &&
      String(payload.usage_limit).trim() !== ''
        ? Math.max(0, Math.floor(Number(payload.usage_limit) || 0))
        : 100;

    return withFileLock(() => {
      const list = readVouchersFromDisk();
      if (list.some((v) => v.code.toUpperCase() === code)) {
        throw new Error(`Mã ${code} đã tồn tại`);
      }

      const nextId = list.reduce((maxId, v) => Math.max(maxId, v.voucher_id), 0) + 1;
      const created: VoucherItem = {
        voucher_id: nextId,
        code,
        title: payload.title || `Ưu đãi ${code}`,
        description: payload.description || '',
        discount_type: discountType,
        discount_value: Math.round(rawDiscountVal),
        min_order_value: Math.max(0, Math.round(Number(payload.min_order_value) || 0)),
        max_discount: payload.max_discount != null ? Math.max(0, Math.round(Number(payload.max_discount))) : null,
        start_date: startDate,
        end_date: endDate,
        usage_limit: parsedUsageLimit,
        used_count: 0,
        is_active: payload.is_active !== false,
      };

      list.push(created);
      writeVouchersAtomic(list);
      return created;
    });
  }

  static async updateVoucher(voucherId: number, payload: Partial<VoucherItem>): Promise<VoucherItem> {
    return withFileLock(() => {
      const list = readVouchersFromDisk();
      const idx = list.findIndex((v) => v.voucher_id === voucherId);
      if (idx === -1) {
        throw new Error('Không tìm thấy mã giảm giá');
      }

      const current = list[idx];
      const updatedCode = payload.code ? payload.code.trim().toUpperCase() : current.code;

      const nextDiscountType =
        payload.discount_type !== undefined
          ? payload.discount_type === 'percent'
            ? 'percent'
            : 'fixed'
          : current.discount_type;
      const nextDiscountVal =
        payload.discount_value !== undefined ? Number(payload.discount_value) : current.discount_value;
      if (!Number.isFinite(nextDiscountVal) || nextDiscountVal <= 0) {
        throw new Error('Giá trị giảm phải lớn hơn 0');
      }
      if (nextDiscountType === 'percent' && nextDiscountVal > 100) {
        throw new Error('Phần trăm giảm giá không được vượt quá 100%');
      }

      const nextStartDate = payload.start_date !== undefined ? payload.start_date : current.start_date;
      const nextEndDate = payload.end_date !== undefined ? payload.end_date : current.end_date;
      if (nextEndDate < nextStartDate) {
        throw new Error('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu');
      }

      if (updatedCode !== current.code && list.some((v) => v.voucher_id !== voucherId && v.code.toUpperCase() === updatedCode)) {
        throw new Error(`Mã ${updatedCode} đã tồn tại`);
      }

      const updated: VoucherItem = {
        ...current,
        code: updatedCode,
        title: payload.title !== undefined ? payload.title : current.title,
        description: payload.description !== undefined ? payload.description : current.description,
        discount_type: nextDiscountType,
        discount_value: Math.round(nextDiscountVal),
        min_order_value:
          payload.min_order_value !== undefined
            ? Math.max(0, Math.round(Number(payload.min_order_value)))
            : current.min_order_value,
        max_discount:
          payload.max_discount !== undefined
            ? payload.max_discount != null
              ? Math.max(0, Math.round(Number(payload.max_discount)))
              : null
            : current.max_discount,
        start_date: nextStartDate,
        end_date: nextEndDate,
        usage_limit:
          payload.usage_limit !== undefined
            ? Math.max(0, Math.floor(Number(payload.usage_limit) || 0))
            : current.usage_limit,
        is_active: payload.is_active !== undefined ? Boolean(payload.is_active) : current.is_active,
      };

      list[idx] = updated;
      writeVouchersAtomic(list);
      return updated;
    });
  }

  static async deleteVoucher(voucherId: number): Promise<void> {
    await withFileLock(() => {
      const list = readVouchersFromDisk();
      const filtered = list.filter((v) => v.voucher_id !== voucherId);
      if (filtered.length !== list.length) {
        writeVouchersAtomic(filtered);
      }
    });
  }
}
