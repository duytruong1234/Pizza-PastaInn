import axios from 'axios';
import { useAuthStore } from '../store/authStore';
import { API_BASE } from './config';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor: Gắn token vào mỗi request
api.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Interceptor: Tự thử lại 1 lần cho request GET khi mất tín hiệu mạng thoáng qua + xử lý 401/403
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config as (typeof error.config & { _retried?: boolean }) | undefined;
    const isGet = (config?.method || '').toLowerCase() === 'get';
    if (config && isGet && !error.response && !config._retried) {
      config._retried = true;
      await new Promise((r) => setTimeout(r, 500));
      return api.request(config);
    }

    const status = error.response?.status;
    const msg = String(error.response?.data?.message || '').toLowerCase();
    const isAccountLocked = status === 403 && (msg.includes('bị khoá') || msg.includes('bị khóa'));

    // Nếu token hết hạn, không hợp lệ hoặc tài khoản vừa bị quản trị viên khóa -> tự động đăng xuất
    if (status === 401 || isAccountLocked) {
      useAuthStore.getState().clearAuth();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
