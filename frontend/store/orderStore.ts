import { create } from 'zustand';
import { useCartStore, CartItem } from './cartStore';
import { useAuthStore } from './authStore';
// Đã loại bỏ getRecGuestKey
import { API_BASE } from '../lib/config';

// ── Kiểu dữ liệu cho Order ─────────────────────────────────────────────────

export type OrderType = 'delivery' | 'pickup';
export type PaymentMethod = 'cod' | 'vietqr';

export type OrderFormData = {
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  // Delivery
  customer_address: string;
  customer_lat?: number | null;
  customer_lon?: number | null;
  shipping_fee?: number;
  distance?: number;
  nearest_store_name?: string;
  // Pickup
  store_id: number | null;
  user_address_id?: number | null;
  // Type
  order_type: OrderType;
  // Schedule
  deliver_now: boolean;
  scheduled_date: string;
  scheduled_time: string;
  // Note
  order_note: string;
  // Payment
  payment_method: PaymentMethod;
  // Voucher
  voucher_code?: string;
  voucher_discount?: number;
};

export type CheckoutStep = 'info' | 'payment' | 'success' | 'failure';

export type OrderResult = {
  order_id: number;
  order_status: string;
  payment_status?: string;
  shipping_fee?: number;
  discount_amount?: number;
  total_order: number;
  payment_method: string;
  order_type: string;
  store_id?: number | null;
  created_at: string;
  order_access_token?: string;
};

type OrderStore = {
  step: CheckoutStep;
  formData: OrderFormData;
  orderResult: OrderResult | null;
  isSubmitting: boolean;
  error: string | null;
  vietqrAttempt: number;
  cartBackup: CartItem[] | null;
  emailVerified: boolean;

  setStep: (step: CheckoutStep) => void;
  updateFormData: (data: Partial<OrderFormData>) => void;
  setEmailVerified: (verified: boolean) => void;
  resetForm: () => void;
  submitOrder: (bypassVietQRStep?: boolean) => Promise<boolean>;
  cancelActiveOrder: () => Promise<boolean>;
  switchActiveOrderToCod: () => Promise<boolean>;
};

const initialFormData: OrderFormData = {
  customer_name: '',
  customer_phone: '',
  customer_email: '',
  customer_address: '',
  customer_lat: null,
  customer_lon: null,
  shipping_fee: 0,
  distance: 0,
  nearest_store_name: '',
  store_id: null,
  user_address_id: null,
  order_type: 'delivery',
  deliver_now: true,
  scheduled_date: '',
  scheduled_time: '',
  order_note: '',
  payment_method: 'cod',
  voucher_code: '',
  voucher_discount: 0,
};

const API_URL = `${API_BASE}/orders`;

export const useOrderStore = create<OrderStore>()((set, get) => ({
  step: 'info',
  formData: { ...initialFormData },
  orderResult: null,
  isSubmitting: false,
  error: null,
  vietqrAttempt: 0,
  cartBackup: null,
  emailVerified: false,

  setStep: (step) => set({ step }),

  updateFormData: (data) => {
      const state = get();
      // Bail out if nothing actually changed
      const keys = Object.keys(data) as (keyof OrderFormData)[];
      const formChanged = keys.some((key) => (data as any)[key] !== (state.formData as any)[key]);
      if (!formChanged) return;

      const emailChanged = data.customer_email !== undefined && data.customer_email !== state.formData.customer_email;
      const isLoggedIn = !!useAuthStore.getState().user;
      set({
        formData: { ...state.formData, ...data },
        error: null,
        ...(emailChanged ? { emailVerified: isLoggedIn } : {}),
      });
    },

  setEmailVerified: (verified) => set({ emailVerified: verified }),

  resetForm: () =>
    set({
      step: 'info',
      formData: { ...initialFormData },
      orderResult: null,
      isSubmitting: false,
      error: null,
      vietqrAttempt: 0,
      cartBackup: null,
    }),

  // ── Submit đơn hàng ─────────────────────────────────────────────────────
  submitOrder: async (bypassVietQRStep = false) => {
    const { formData, vietqrAttempt } = get();
    const cartStore = useCartStore.getState();
    const authStore = useAuthStore.getState();

    // Validate
    if (!formData.customer_name) {
      set({ error: 'Vui lòng nhập họ tên người nhận' });
      return false;
    }
    if (!formData.customer_phone) {
      set({ error: 'Vui lòng nhập số điện thoại' });
      return false;
    }
    if (formData.order_type === 'delivery' && !formData.customer_address) {
      set({ error: 'Vui lòng nhập địa chỉ giao hàng' });
      return false;
    }
    if (cartStore.items.length === 0) {
      set({ error: 'Giỏ hàng trống' });
      return false;
    }

    const effectiveEmail = (formData.customer_email || authStore.user?.email || '').trim();

    // Chỉ bắt buộc xác thực OTP email cho khách vãng lai chưa đăng nhập
    if (!authStore.user) {
      if (!effectiveEmail) {
        set({ error: 'Vui lòng nhập và xác thực email' });
        return false;
      }
      if (!get().emailVerified) {
        set({ error: 'Vui lòng xác thực email trước khi đặt hàng' });
        return false;
      }
    }

    set({ isSubmitting: true, error: null });

    // Tạo đơn hàng trực tiếp trong DB trước để lấy order_id độc nhất trước khi hiển thị mã QR

    try {
      // Chuyển đổi CartItem → OrderItemInput
      const items = cartStore.items.map((item: CartItem) => ({
        type: item.type,
        dish_price_id: item.dish_price_id || undefined,
        combo_id: item.combo_id || undefined,
        quantity: item.quantity,
        order_price: item.price * item.quantity,
        order_item_note: item.options?.notes || '',
        toppings: (item.options?.toppings || []).map((t) => ({
          topping_id: t.topping_id,
          quantity: t.quantity || 1,
          topping_price: t.price || 0,
        })),
        halves: (item.halves || []).map((h) => ({
          dish_id: h.dish_id,
          toppings: (h.toppings || []).map((t) => ({
            topping_id: t.topping_id,
            quantity: t.quantity || 1,
            topping_price: t.price || 0,
          })),
        })),
        combo_selections: (item.combo_selections || []).map((s) => ({
          group_id: s.group_id,
          dish_price_id: s.dish_price_id,
          is_half_half: s.is_half_half || false,
          halves: (s.halves || []).map((h) => ({
            dish_id: h.dish_id,
            toppings: (h.toppings || []).map((t) => ({
              topping_id: t.topping_id,
              quantity: t.quantity || 1,
              topping_price: t.price || 0,
            })),
          })),
          toppings: (s.toppings || []).map((t) => ({
            topping_id: t.topping_id,
            quantity: t.quantity || 1,
            topping_price: t.price || 0,
          })),
        })),
      }));

      const totalPrice = cartStore.totalPrice();
      const shippingFee = formData.order_type === 'delivery' ? (formData.shipping_fee || 0) : 0;
      const discountAmount = Math.min(
        totalPrice + shippingFee,
        formData.voucher_discount || 0
      );

      // Xử lý pickup_time
      let pickup_time: string | undefined;
      if (!formData.deliver_now && formData.scheduled_date && formData.scheduled_time) {
        pickup_time = new Date(
          `${formData.scheduled_date}T${formData.scheduled_time}`
        ).toISOString();
      }

      const body = {
        user_id: authStore.user?.user_id || null,
        user_address_id: formData.user_address_id || null,
        cart_id: cartStore.cart_id,
        payment_method: formData.payment_method,
        total_price_dish: totalPrice,
        shipping_fee: shippingFee,
        discount_amount: discountAmount,
        total_order: Math.max(0, totalPrice + shippingFee - discountAmount),
        order_note: formData.order_note || '',
        order_type: formData.order_type,
        pickup_time,
        customer_name: formData.customer_name,
        customer_phone: formData.customer_phone,
        customer_email: effectiveEmail,
        customer_address: formData.customer_address,
        store_id: formData.store_id,
        customer_latitude: formData.customer_lat || null,
        customer_longitude: formData.customer_lon || null,
        shipping_distance_meters: formData.order_type === 'delivery' ? (formData.distance || null) : null,
        voucher_code: formData.voucher_code || null,
        items,
      };

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authStore.token) {
        headers.Authorization = `Bearer ${authStore.token}`;
      }
      if (cartStore.cart_token) {
        headers['X-Cart-Token'] = cartStore.cart_token;
      }

      const res = await fetch(API_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        // Sao lưu giỏ hàng trước khi xoá
        const backupItems = [...cartStore.items];

        // Xóa giỏ hàng local
        await cartStore.clearCart();

        // Nếu chọn VietQR: Mở ngay màn hình quét mã QR trên web ('payment')
        // Nếu chọn COD: Chuyển sang màn hình theo dõi đơn hàng ('success')
        const nextStep: CheckoutStep =
          formData.payment_method === 'vietqr' && !bypassVietQRStep ? 'payment' : 'success';

        set({
          orderResult: {
            order_id: data.data.order_id,
            order_status: data.data.order_status,
            payment_status: data.data.payment_status || 'pending',
            shipping_fee: data.data.shipping_fee ?? shippingFee,
            discount_amount: data.data.discount_amount ?? discountAmount,
            total_order: data.data.total_order,
            payment_method: data.data.payment_method,
            order_type: data.data.order_type,
            store_id: data.data.store_id ?? formData.store_id,
            created_at: data.data.created_at,
            order_access_token: data.data.order_access_token,
          },
          cartBackup: backupItems,
          step: nextStep,
          isSubmitting: false,
        });
        return true;
      } else {
        set({
          error: data.message || 'Đặt hàng thất bại',
          isSubmitting: false,
        });
        return false;
      }
    } catch (error) {
      console.error('Submit order error:', error);
      set({ error: 'Lỗi kết nối server', isSubmitting: false });
      return false;
    }
  },

  cancelActiveOrder: async () => {
    const { orderResult, cartBackup } = get();
    if (!orderResult?.order_id) return false;

    try {
      const token = useAuthStore.getState().token;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (orderResult.order_access_token) headers['X-Order-Token'] = orderResult.order_access_token;

      // 1. Gọi API Backend để hủy đơn hàng
      const res = await fetch(`${API_BASE}/orders/${orderResult.order_id}/cancel`, {
        method: 'POST',
        headers,
      });

      if (res.ok) {
        // 2. Khôi phục lại giỏ hàng local và đặt cart_id về null để sinh giỏ mới trên DB sau đó
        if (cartBackup && cartBackup.length > 0) {
          useCartStore.setState({
            items: cartBackup,
            cart_id: null,
            cart_token: null,
          });
        }

        // 3. Reset các thông tin liên quan và quay lại bước nhập thông tin
        set({
          orderResult: null,
          cartBackup: null,
          step: 'info',
        });
        return true;
      }
      return false;
    } catch (err) {
      console.error('Cancel active order error:', err);
      return false;
    }
  },

  switchActiveOrderToCod: async () => {
    const { orderResult, formData } = get();
    if (!orderResult?.order_id) return false;

    try {
      const token = useAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (orderResult.order_access_token) headers['X-Order-Token'] = orderResult.order_access_token;

      const res = await fetch(`${API_BASE}/orders/${orderResult.order_id}/payment-method`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ payment_method: 'cod' }),
      });

      if (res.ok) {
        set({
          formData: { ...formData, payment_method: 'cod' },
          orderResult: {
            ...orderResult,
            payment_method: 'cod',
          },
          step: 'success',
        });
        return true;
      }
      return false;
    } catch (err) {
      console.error('Switch payment method to COD error:', err);
      return false;
    }
  },
}));
