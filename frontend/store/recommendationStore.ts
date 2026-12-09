// Lưu lịch sử các món khách vừa xem gần nhất để phục vụ gợi ý món dùng kèm (Phương án A)
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAuthStore } from './authStore';

/** Header có token nếu khách đã đăng nhập */
export function recHeaders(): Record<string, string> {
  const token = useAuthStore.getState().token;
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export interface RecentViewedDish {
  dish_id: number;
  dish_name: string;
  category?: string;
  viewedAt: number;
}

type RecommendationStore = {
  recentViewedDishes: RecentViewedDish[];
  addRecentViewedDish: (dish: Omit<RecentViewedDish, 'viewedAt'>) => void;
};

export const useRecommendationStore = create<RecommendationStore>()(
  persist(
    (set, get) => ({
      recentViewedDishes: [],
      addRecentViewedDish: (dish) => {
        if (!dish.dish_id || dish.dish_name?.toLowerCase().includes('half')) return;
        const filtered = get().recentViewedDishes.filter((d) => d.dish_id !== dish.dish_id);
        set({
          recentViewedDishes: [
            { ...dish, viewedAt: Date.now() },
            ...filtered,
          ].slice(0, 5),
        });
      },
    }),
    {
      name: 'pizza-genie-recommendation-storage',
      partialize: (state) => ({
        recentViewedDishes: state.recentViewedDishes,
      }),
    }
  )
);
