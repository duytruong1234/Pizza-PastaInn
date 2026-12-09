'use client';

import React, { useState, useEffect, useCallback } from 'react';
import HeaderClient from '@/components/HeaderClient';
import Footer from '@/components/Footer';
import { useUI } from '@/components/UIProvider';
import { useDialog } from '@/components/ui/dialog-provider';
import { useAuthStore } from '@/store/authStore';
import { API_BASE, BACKEND_URL } from '@/lib/config';

// Helper Icon Components for Review Section
const StarIcon = ({
  filled,
  size = 18,
  onClick,
  emptyColor = '#c5b7a3',
}: {
  filled: boolean;
  size?: number;
  onClick?: () => void;
  emptyColor?: string;
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? '#d99b1e' : 'none'}
    stroke={filled ? '#d99b1e' : emptyColor}
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`transition-all duration-150 ${onClick ? 'cursor-pointer hover:scale-110 active:scale-95' : ''}`}
    onClick={onClick}
  >
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

const CameraIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
    <circle cx="12" cy="13" r="3" />
  </svg>
);

interface ReviewItemRating {
  id?: number;
  dish_name: string;
  dish_image: string | null;
  rating_star: number;
}

interface ReviewItem {
  id: number | string;
  name: string;
  userId?: number | null;
  orderId: string;
  rating: number;
  comment: string;
  images: string[];
  time: string;
  shopReply?: string | null;
  itemRatings: ReviewItemRating[];
}

interface OrderCheckItem {
  name: string;
  image: string | null;
  quantity: number;
}

export default function ReviewsPage() {
  const { theme, lang, td } = useUI();
  const { showAlert, showDanger } = useDialog();
  const isDark = theme === 'dark';
  const isEn = lang === 'en';
  const { user } = useAuthStore();
  const [orderId, setOrderId] = useState<string | null>(null);

  // Review form states
  const [userComment, setUserComment] = useState('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [editingReviewId, setEditingReviewId] = useState<number | string | null>(null);

  // Order check states
  const [canReview, setCanReview] = useState(false);
  const [orderItems, setOrderItems] = useState<OrderCheckItem[]>([]);
  const [itemRatings, setItemRatings] = useState<{ [key: string]: number }>({});
  const [, setOrderCheckLoading] = useState(false);
  const [, setOrderCheckReason] = useState<string | null>(null);

  // Reviews list & filter
  const [reviewsList, setReviewsList] = useState<ReviewItem[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'all' | '5' | '4' | '3' | '2' | '1' | 'photos'>('all');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  // Show form only when we have a valid order to review OR editing
  const showForm = Boolean((canReview && orderId && user) || editingReviewId);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const orderIdParam = params.get('order_id');
      if (orderIdParam) {
        setOrderId(orderIdParam);
      }
    }
  }, []);

  // Check order eligibility when orderId or user changes
  useEffect(() => {
    if (!orderId || !user) {
      setCanReview(false);
      setOrderItems([]);
      setOrderCheckReason(null);
      return;
    }

    const checkOrder = async () => {
      setOrderCheckLoading(true);
      try {
        const token = useAuthStore.getState().token;
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(`${API_BASE}/reviews/order-check/${orderId}`, { headers });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            setCanReview(json.data.canReview);
            if (json.data.canReview && json.data.items) {
              setOrderItems(json.data.items);
              const ratings: { [key: string]: number } = {};
              json.data.items.forEach((item: OrderCheckItem) => {
                ratings[item.name] = 0;
              });
              setItemRatings(ratings);
            } else {
              setOrderCheckReason(json.data.reason || null);
            }
          }
        }
      } catch (error) {
        console.error('Error checking order eligibility:', error);
      } finally {
        setOrderCheckLoading(false);
      }
    };

    checkOrder();
  }, [orderId, user]);

  const fetchReviews = useCallback(async () => {
    setReviewsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/reviews?limit=50`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data && json.data.reviews) {
          const mapped: ReviewItem[] = json.data.reviews.map((r: any) => {
            let imgs: string[] = [];
            if (r.image_url) {
              try {
                if (r.image_url.startsWith('[')) {
                  imgs = JSON.parse(r.image_url);
                } else {
                  imgs = [r.image_url];
                }
              } catch {
                imgs = [r.image_url];
              }
            }

            let formattedTime = 'Vừa xong';
            if (r.created_at) {
              const date = new Date(r.created_at);
              const day = String(date.getDate()).padStart(2, '0');
              const month = String(date.getMonth() + 1).padStart(2, '0');
              const year = date.getFullYear();
              const hours = String(date.getHours()).padStart(2, '0');
              const minutes = String(date.getMinutes()).padStart(2, '0');
              formattedTime = `${hours}:${minutes} • ${day}/${month}/${year}`;
            }

            return {
              id: r.review_id,
              name: r.user?.username?.toUpperCase() || 'KHÁCH HÀNG THÂN THIẾT',
              userId: r.user_id || null,
              orderId: r.order_id ? `${r.order_id}` : 'ONLINE',
              rating: r.rating_star || 5,
              comment: r.comment || '',
              images: imgs,
              time: formattedTime,
              shopReply: r.shop_reply || null,
              itemRatings: r.item_ratings || [],
            };
          });

          setReviewsList(mapped);
        } else {
          setReviewsList([]);
        }
      }
    } catch (error) {
      console.error('Error fetching reviews:', error);
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const handleTriggerFileInput = () => {
    if (reviewImages.length >= 5) return;
    fileInputRef.current?.click();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      await showAlert(
        isEn ? 'Only image formats (jpg, png, gif, webp) are accepted.' : 'Chỉ chấp nhận định dạng ảnh (jpg, png, gif, webp).'
      );
      return;
    }

    setIsUploading(true);
    const formData = new FormData();
    formData.append('image', file);

    try {
      const token = useAuthStore.getState().token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.url) {
          const fullUrl = json.data.url.startsWith('http')
            ? json.data.url
            : `${BACKEND_URL}${json.data.url}`;
          setReviewImages((prev) => [...prev, fullUrl]);
        }
      } else {
        await showAlert(isEn ? 'Image upload failed, please try again.' : 'Tải ảnh lên thất bại, vui lòng thử lại.');
      }
    } catch (err) {
      console.error('Image upload error:', err);
      await showAlert(isEn ? 'Server connection error while uploading image.' : 'Lỗi kết nối máy chủ khi tải ảnh lên.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setReviewImages(reviewImages.filter((_, i) => i !== idx));
  };

  const handleStartEdit = (review: ReviewItem) => {
    setEditingReviewId(review.id);
    setUserComment(review.comment);
    setReviewImages(review.images);
    if (review.itemRatings && review.itemRatings.length > 0) {
      setOrderItems(review.itemRatings.map(ir => ({
        name: ir.dish_name,
        image: ir.dish_image,
        quantity: 1,
      })));
      const ratings: { [key: string]: number } = {};
      review.itemRatings.forEach(ir => {
        ratings[ir.dish_name] = ir.rating_star;
      });
      setItemRatings(ratings);
    }
    window.scrollTo({ top: 120, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingReviewId(null);
    setUserComment('');
    setReviewImages([]);
    setOrderItems([]);
    setItemRatings({});
  };

  const handleDeleteReview = async (reviewId: number | string) => {
    const confirmed = await showDanger(
      isEn ? 'Are you sure you want to delete this review?' : 'Bạn có chắc chắn muốn xóa đánh giá này?',
      isEn ? 'Delete Review' : 'Xóa đánh giá'
    );
    if (!confirmed) return;

    try {
      const token = useAuthStore.getState().token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const response = await fetch(`${API_BASE}/reviews/${reviewId}`, {
        method: 'DELETE',
        headers,
      });

      if (response.ok) {
        if (editingReviewId === reviewId) {
          handleCancelEdit();
        }
        fetchReviews();
      } else {
        await showAlert(isEn ? 'Could not delete review, please try again.' : 'Không thể xóa đánh giá, vui lòng thử lại.');
      }
    } catch (err) {
      console.error('Error deleting review:', err);
      await showAlert(isEn ? 'Could not connect to server.' : 'Không thể kết nối đến máy chủ.');
    }
  };

  const handleSubmitReview = async () => {
    if (!user) {
      await showAlert(isEn ? 'Please sign in to submit a review.' : 'Vui lòng đăng nhập để gửi đánh giá!');
      window.location.href = '/login?redirect=/reviews';
      return;
    }

    const ratedItems = Object.entries(itemRatings).filter(([, rating]) => rating > 0);
    if (ratedItems.length === 0) {
      await showAlert(isEn ? 'Please rate at least one dish.' : 'Vui lòng chấm sao cho ít nhất một món ăn!');
      return;
    }

    const unratedItems = Object.entries(itemRatings).filter(([, rating]) => rating === 0);
    if (unratedItems.length > 0) {
      await showAlert(
        isEn
          ? `Please rate all dishes! Missing: ${unratedItems.map(([name]) => name).join(', ')}`
          : `Vui lòng chấm sao đầy đủ các món ăn! Còn thiếu: ${unratedItems.map(([name]) => name).join(', ')}`
      );
      return;
    }

    const commentText = userComment || 'Chất lượng món ăn và dịch vụ tại quán rất tuyệt vời!';

    const itemRatingsPayload = orderItems.map(item => ({
      dish_name: item.name,
      dish_image: item.image,
      rating_star: itemRatings[item.name] || 5,
    }));

    try {
      const token = useAuthStore.getState().token;
      const authHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      let response;
      if (editingReviewId) {
        response = await fetch(`${API_BASE}/reviews/${editingReviewId}`, {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            comment: commentText,
            image_url: reviewImages,
            item_ratings: itemRatingsPayload,
          }),
        });
      } else {
        response = await fetch(`${API_BASE}/reviews`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            comment: commentText,
            image_url: reviewImages,
            order_id: orderId ? parseInt(orderId) : undefined,
            item_ratings: itemRatingsPayload,
          }),
        });
      }

      if (response.ok) {
        setUserComment('');
        setReviewImages([]);
        setEditingReviewId(null);
        setOrderId(null);
        setCanReview(false);
        setOrderItems([]);
        setItemRatings({});
        setSubmitted(true);

        setTimeout(() => {
          setSubmitted(false);
          window.location.href = '/reviews';
        }, 1200);
      } else {
        const errorJson = await response.json().catch(() => null);
        await showAlert(
          errorJson?.message || (isEn ? 'An error occurred while submitting your review, please try again.' : 'Đã xảy ra lỗi khi gửi đánh giá, vui lòng thử lại.')
        );
      }
    } catch (err) {
      console.error('Error submitting review:', err);
      await showAlert(isEn ? 'Could not connect to server. Please try again later.' : 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
    }
  };

  // Calculate average rating & star distribution
  const avgRating = reviewsList.length > 0
    ? (reviewsList.reduce((sum, r) => sum + r.rating, 0) / reviewsList.length).toFixed(1)
    : '5.0';

  const starCounts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  reviewsList.forEach((r) => {
    const rounded = Math.min(5, Math.max(1, Math.round(r.rating)));
    starCounts[rounded] = (starCounts[rounded] || 0) + 1;
  });
  const photoCount = reviewsList.filter((r) => r.images && r.images.length > 0).length;

  const filteredReviews = reviewsList.filter((r) => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'photos') return r.images && r.images.length > 0;
    return Math.round(r.rating) === Number(activeFilter);
  });

  const emptyStarColor = isDark ? '#52525b' : '#cbbca6';

  return (
    <div className={`min-h-screen font-sans flex flex-col transition-colors duration-300 bg-transparent ${isDark ? 'text-white' : 'text-[#1c1208]'}`}>
      <HeaderClient storeName="Pizza Genie" />

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-10 md:py-14 w-full">

        {/* Page Header */}
        <div className="text-center mb-8">
          <h1 className={`text-3xl sm:text-4xl md:text-[40px] font-black tracking-tight uppercase leading-tight ${isDark ? 'text-white' : 'text-[#1c1208] drop-shadow-[0_1px_0_rgba(255,255,255,0.85)]'}`}>
            {isEn ? 'Customer Reviews' : 'Đánh giá & Phản hồi'}
          </h1>
        </div>

        {/* Rating Overview + Distribution + Filter Strip */}
        {!reviewsLoading && reviewsList.length > 0 && (
          <section
            className={`border rounded-2xl mb-8 overflow-hidden backdrop-blur-md transition-colors ${
              isDark
                ? 'bg-[#171310]/92 border-white/[0.1] shadow-[0_18px_45px_rgba(0,0,0,0.45)]'
                : 'bg-[#fffdf9]/94 border-[#e2d6c3] shadow-[0_12px_34px_rgba(28,18,8,0.08)]'
            }`}
          >
            <div className="p-6 md:p-7 grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-center">
              {/* Left: Editorial Average Score */}
              <div className={`md:col-span-5 flex items-center gap-5 md:pr-6 md:border-r ${isDark ? 'md:border-white/10' : 'md:border-[#ebe1d2]'}`}>
                <div className="text-center shrink-0">
                  <div className="flex items-baseline justify-center gap-1">
                    <span className={`text-5xl font-black leading-none tracking-tight ${isDark ? 'text-[#f5c043]' : 'text-[#9f280a]'}`}>
                      {avgRating}
                    </span>
                    <span className={`text-sm font-bold ${isDark ? 'text-zinc-400' : 'text-[#847563]'}`}>
                      / 5
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-1 mt-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <StarIcon
                        key={star}
                        filled={star <= Math.round(Number(avgRating))}
                        size={15}
                        emptyColor={emptyStarColor}
                      />
                    ))}
                  </div>
                </div>

                <div className="text-left space-y-1 min-w-0">
                  <p className={`text-sm md:text-[15px] font-extrabold leading-snug ${isDark ? 'text-white' : 'text-[#1c1208]'}`}>
                    {isEn
                      ? `${reviewsList.length} verified reviews`
                      : `${reviewsList.length} đánh giá xác thực`}
                  </p>
                  <p className={`text-xs leading-relaxed ${isDark ? 'text-zinc-400' : 'text-[#6e6050]'}`}>
                    {isEn
                      ? '100% written by customers with completed orders.'
                      : '100% nhận xét được gửi từ đơn hàng đã hoàn tất.'}
                  </p>
                </div>
              </div>

              {/* Right: 5 -> 1 Star Distribution Bars */}
              <div className="md:col-span-7 space-y-2">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = starCounts[star] || 0;
                  const pct = reviewsList.length > 0 ? Math.round((count / reviewsList.length) * 100) : 0;
                  const isSelected = activeFilter === String(star);
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setActiveFilter(isSelected ? 'all' : (String(star) as '5' | '4' | '3' | '2' | '1'))}
                      className={`w-full flex items-center gap-3 group cursor-pointer rounded-lg px-2 py-0.5 transition-colors ${
                        isSelected
                          ? isDark
                            ? 'bg-white/[0.07]'
                            : 'bg-[#f5eee1]'
                          : isDark
                            ? 'hover:bg-white/[0.04]'
                            : 'hover:bg-[#faf5ec]'
                      }`}
                    >
                      <span className={`w-11 text-left text-xs font-bold shrink-0 ${isDark ? 'text-zinc-300' : 'text-[#4a3e30]'}`}>
                        {star} {isEn ? '★' : 'sao'}
                      </span>
                      <div className={`flex-1 h-2 rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-[#ede4d6]'}`}>
                        <div
                          className="h-full rounded-full transition-all duration-500 bg-[#d99b1e]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className={`w-8 text-right text-xs font-bold tabular-nums shrink-0 ${isDark ? 'text-zinc-400' : 'text-[#6e6050]'}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Filter Strip */}
            <div className={`px-6 md:px-7 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 ${
              isDark ? 'bg-black/25 border-white/[0.08]' : 'bg-[#f8f3ea]/80 border-[#ebe1d2]'
            }`}>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: isEn ? `All (${reviewsList.length})` : `Tất cả (${reviewsList.length})` },
                  { id: '5', label: isEn ? `5 Stars (${starCounts[5]})` : `5 Sao (${starCounts[5]})` },
                  { id: '4', label: isEn ? `4 Stars (${starCounts[4]})` : `4 Sao (${starCounts[4]})` },
                  { id: '3', label: isEn ? `3 Stars (${starCounts[3]})` : `3 Sao (${starCounts[3]})` },
                  ...(starCounts[2] > 0 ? [{ id: '2', label: isEn ? `2 Stars (${starCounts[2]})` : `2 Sao (${starCounts[2]})` }] : []),
                  ...(starCounts[1] > 0 ? [{ id: '1', label: isEn ? `1 Star (${starCounts[1]})` : `1 Sao (${starCounts[1]})` }] : []),
                  { id: 'photos', label: isEn ? `With Photos (${photoCount})` : `Có hình ảnh (${photoCount})` },
                ].map((tab) => {
                  const active = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id as any)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                        active
                          ? isDark
                            ? 'bg-[#f5c043] text-zinc-950 border-[#f5c043] shadow-sm'
                            : 'bg-[#1c1208] text-[#fffdf9] border-[#1c1208] shadow-sm'
                          : isDark
                            ? 'bg-transparent border-white/15 text-zinc-300 hover:border-white/30 hover:text-white'
                            : 'bg-white/80 border-[#dfd3bf] text-[#4a3e30] hover:border-[#b9a78e] hover:text-[#1c1208]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setActiveFilter('all')}
                  className={`text-xs font-bold underline underline-offset-2 cursor-pointer ${
                    isDark ? 'text-[#f5c043] hover:text-amber-300' : 'text-[#9f280a] hover:text-[#7c1d06]'
                  }`}
                >
                  {isEn ? 'Clear filter' : 'Xem tất cả'}
                </button>
              )}
            </div>
          </section>
        )}

        {/* LAYOUT: Conditional grid */}
        <div className={`grid grid-cols-1 ${showForm ? 'lg:grid-cols-12' : ''} gap-7 items-start`}>

          {/* LEFT COLUMN: REVIEW FORM (only when showForm is true) */}
          {showForm && (
            <div className={`lg:col-span-5 border rounded-2xl p-6 md:p-7 space-y-5 backdrop-blur-md flex flex-col text-left transition-all duration-300 ${
              isDark
                ? 'bg-[#171310]/94 border-white/[0.1] shadow-2xl'
                : 'bg-[#fffdf9]/95 border-[#e2d6c3] shadow-[0_12px_34px_rgba(28,18,8,0.08)]'
            }`}>
              {orderId && !editingReviewId && (
                <div>
                  <span className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-sm border ${
                    isDark
                      ? 'border-[#f5c043]/40 text-[#f5c043]'
                      : 'border-[#235328]/40 text-[#235328]'
                  }`}>
                    {isEn ? `Order #${orderId}` : `Đơn hàng #${orderId}`}
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <h3 className={`text-xl font-black uppercase tracking-wide leading-tight ${isDark ? 'text-white' : 'text-[#1c1208]'}`}>
                  {editingReviewId
                    ? isEn
                      ? 'Edit Review'
                      : 'Chỉnh sửa đánh giá'
                    : isEn
                      ? 'Rate Your Dishes'
                      : 'Đánh giá món ăn'}
                </h3>
                <p className={`text-xs font-medium leading-relaxed ${isDark ? 'text-zinc-400' : 'text-[#6e6050]'}`}>
                  {editingReviewId
                    ? isEn
                      ? 'Update your rating and experience at Pizza Genie.'
                      : 'Cập nhật lại đánh giá và trải nghiệm của bạn tại Pizza Genie.'
                    : isEn
                      ? 'Please rate each dish in your order and share your experience.'
                      : 'Hãy chấm sao cho từng món ăn trong đơn hàng và chia sẻ cảm nhận của bạn.'}
                </p>
              </div>

              {/* Per-Item Ratings */}
              {orderItems.length > 0 && (
                <div className="space-y-2.5">
                  <span className={`text-[11px] font-extrabold tracking-wider uppercase block ${isDark ? 'text-zinc-400' : 'text-[#5c4d3c]'}`}>
                    {isEn ? 'Rate Each Dish (*)' : 'Chấm sao từng món (*)'}
                  </span>
                  <div className="space-y-2.5">
                    {orderItems.map((item, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center flex-wrap sm:flex-nowrap gap-3 p-3 rounded-xl border transition-all ${
                          isDark
                            ? 'bg-white/[0.03] border-white/[0.08]'
                            : 'bg-[#f8f3ea] border-[#e6dbc8]'
                        }`}
                      >
                        {item.image ? (
                          <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-black/10 shadow-sm">
                            <img
                              src={item.image.startsWith('http') ? item.image : `${BACKEND_URL}${item.image}`}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className={`w-11 h-11 rounded-lg shrink-0 flex items-center justify-center ${isDark ? 'bg-zinc-800 text-zinc-500' : 'bg-[#ede4d6] text-[#7c6c59]'}`}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 2l1.578 4.657A2 2 0 0 0 6.484 8H21" /><path d="M6 8v13" /><path d="M13 8v13" /><path d="M6 15h7" /><path d="M6 11h7" /></svg>
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <span className={`text-xs font-bold block truncate ${isDark ? 'text-white' : 'text-[#1c1208]'}`}>
                            {td(item.name)}
                          </span>
                          {item.quantity > 1 && (
                            <span className={`text-[10.5px] font-medium ${isDark ? 'text-zinc-400' : 'text-[#7c6c59]'}`}>
                              {isEn ? `Qty: x${item.quantity}` : `Số lượng: x${item.quantity}`}
                            </span>
                          )}
                        </div>

                        <div className="flex gap-1 shrink-0">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <StarIcon
                              key={star}
                              filled={star <= (itemRatings[item.name] || 0)}
                              size={20}
                              emptyColor={emptyStarColor}
                              onClick={() => setItemRatings(prev => ({ ...prev, [item.name]: star }))}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Review Text */}
              <div className="space-y-2">
                <span className={`text-[11px] font-extrabold tracking-wider uppercase block ${isDark ? 'text-zinc-400' : 'text-[#5c4d3c]'}`}>
                  {isEn ? 'Your Comment' : 'Nhận xét của bạn'}
                </span>
                <textarea
                  className={`w-full border rounded-xl p-3.5 text-sm focus:outline-none transition-colors ${
                    isDark
                      ? 'bg-white/[0.04] border-white/10 focus:border-[#f5c043] text-white placeholder-zinc-500'
                      : 'bg-white border-[#dfd3bf] focus:border-[#9f280a] text-[#1c1208] placeholder-[#9a8b78]'
                  }`}
                  placeholder={
                    isEn
                      ? 'Share your thoughts on the flavor and service...'
                      : 'Chia sẻ cảm nhận của bạn về hương vị món ăn và dịch vụ...'
                  }
                  rows={4}
                  value={userComment}
                  onChange={e => setUserComment(e.target.value)}
                />
              </div>

              {/* Attached Images */}
              <div className="space-y-2">
                <span className={`text-[11px] font-extrabold tracking-wider uppercase block ${isDark ? 'text-zinc-400' : 'text-[#5c4d3c]'}`}>
                  {isEn ? 'Photos (Max 5)' : 'Hình ảnh thực tế (Tối đa 5 ảnh)'}
                </span>

                <div className="flex flex-wrap gap-3 items-center">
                  {reviewImages.map((img, idx) => (
                    <div key={idx} className="relative w-16 h-16 rounded-xl overflow-hidden border border-black/10 group shadow-sm shrink-0 select-none">
                      <img src={img} alt="Review photo" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(idx)}
                        className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity font-bold text-xs cursor-pointer"
                      >
                        {isEn ? 'Remove' : 'Xóa'}
                      </button>
                    </div>
                  ))}

                  {reviewImages.length < 5 && (
                    <button
                      type="button"
                      onClick={handleTriggerFileInput}
                      disabled={isUploading}
                      className={`w-16 h-16 rounded-xl border-2 border-dashed flex flex-col items-center justify-center transition-all select-none focus:outline-none cursor-pointer ${
                        isDark
                          ? 'border-white/15 hover:border-[#f5c043]/50 bg-white/[0.02] text-zinc-400 hover:text-white'
                          : 'border-[#d4c6b1] hover:border-[#9f280a]/60 bg-[#faf5ec] text-[#7c6c59] hover:text-[#1c1208]'
                      } ${isUploading ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <CameraIcon size={18} />
                      <span className="text-[8.5px] font-extrabold mt-1 tracking-wider uppercase">
                        {isUploading ? (isEn ? 'Uploading...' : 'Đang tải...') : (isEn ? 'Add Photo' : 'Thêm ảnh')}
                      </span>
                    </button>
                  )}
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImageUpload}
                    accept="image/*"
                    className="hidden"
                  />
                </div>
              </div>

              {/* Submit & Cancel Buttons */}
              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={handleSubmitReview}
                  className={`w-full font-extrabold text-xs tracking-wider uppercase py-3.5 rounded-xl shadow-md active:scale-[0.99] transition-all cursor-pointer ${
                    isDark
                      ? 'bg-[#f5c043] hover:bg-[#eab308] text-zinc-950'
                      : 'bg-[#235328] hover:bg-[#1a3f1e] text-white'
                  }`}
                >
                  {editingReviewId
                    ? isEn
                      ? 'Update Review'
                      : 'Cập nhật đánh giá'
                    : isEn
                      ? 'Submit Review'
                      : 'Gửi đánh giá'}
                </button>
                {editingReviewId && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className={`w-full font-bold text-xs tracking-wider uppercase py-3 rounded-xl border transition-all cursor-pointer ${
                      isDark
                        ? 'border-white/10 hover:border-white/20 text-zinc-400 hover:text-white'
                        : 'border-[#dfd3bf] hover:border-[#b9a78e] text-[#5c4d3c] hover:text-[#1c1208]'
                    }`}
                  >
                    {isEn ? 'Cancel Edit' : 'Hủy chỉnh sửa'}
                  </button>
                )}
                {submitted && (
                  <p className={`text-center text-xs font-bold mt-2 animate-fadeIn ${isDark ? 'text-emerald-400' : 'text-[#235328]'}`}>
                    {isEn ? 'Thank you! Your review has been submitted.' : 'Cảm ơn bạn! Đánh giá đã được gửi thành công.'}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* RIGHT COLUMN: REVIEWS LIST */}
          <div className={`${showForm ? 'lg:col-span-7' : ''} flex flex-col text-left`}>

            {/* Loading State */}
            {reviewsLoading && (
              <div className={`border rounded-2xl p-12 text-center backdrop-blur-md ${
                isDark ? 'bg-[#171310]/92 border-white/[0.1]' : 'bg-[#fffdf9]/94 border-[#e2d6c3]'
              }`}>
                <div className="animate-spin w-8 h-8 border-2 border-[#d99b1e] border-t-transparent rounded-full mx-auto mb-4" />
                <p className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-zinc-400' : 'text-[#6e6050]'}`}>
                  {isEn ? 'Loading customer reviews...' : 'Đang tải danh sách đánh giá...'}
                </p>
              </div>
            )}

            {/* Empty State */}
            {!reviewsLoading && filteredReviews.length === 0 && (
              <div className={`border rounded-2xl p-12 text-center backdrop-blur-md space-y-3 ${
                isDark ? 'bg-[#171310]/92 border-white/[0.1]' : 'bg-[#fffdf9]/94 border-[#e2d6c3]'
              }`}>
                <div className={`w-12 h-12 rounded-xl mx-auto flex items-center justify-center ${
                  isDark ? 'bg-white/[0.05] text-zinc-400' : 'bg-[#f4ede1] text-[#7c6c59]'
                }`}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                </div>
                <div className="space-y-1">
                  <h4 className={`text-base font-extrabold uppercase ${isDark ? 'text-white' : 'text-[#1c1208]'}`}>
                    {isEn ? 'No matching reviews found' : 'Chưa có đánh giá phù hợp'}
                  </h4>
                  <p className={`text-xs font-medium leading-relaxed max-w-sm mx-auto ${isDark ? 'text-zinc-400' : 'text-[#6e6050]'}`}>
                    {isEn
                      ? 'Try selecting another filter or place an order to share your experience.'
                      : 'Hãy thử chọn bộ lọc khác hoặc đặt món ngay để chia sẻ cảm nhận của bạn.'}
                  </p>
                </div>
              </div>
            )}

            {/* Reviews Grid: 2 balanced columns when browsing, 1 column beside form */}
            {!reviewsLoading && filteredReviews.length > 0 && (
              <div className={`grid grid-cols-1 ${showForm ? '' : 'md:grid-cols-2'} gap-5`}>
                {filteredReviews.map((review) => (
                  <article
                    key={review.id}
                    className={`border rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 backdrop-blur-md transition-all duration-200 animate-fadeIn ${
                      isDark
                        ? 'bg-[#171310]/92 border-white/[0.1] hover:border-white/20 shadow-[0_12px_30px_rgba(0,0,0,0.4)]'
                        : 'bg-[#fffdf9]/95 border-[#e2d6c3] hover:border-[#cbbba3] shadow-[0_8px_24px_rgba(28,18,8,0.06)]'
                    }`}
                  >
                    <div className="space-y-4">
                      {/* Header: Monogram + Name + Order meta vs Stars */}
                      <div className={`flex items-start justify-between gap-3 pb-3.5 border-b ${
                        isDark ? 'border-white/[0.08]' : 'border-[#efe7da]'
                      }`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0 uppercase ${
                            isDark
                              ? 'bg-[#f5c043]/15 text-[#f5c043] border border-[#f5c043]/30'
                              : 'bg-[#2a1f16] text-[#f9f1e2]'
                          }`}>
                            {review.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <h3 className={`font-extrabold text-sm sm:text-[15px] uppercase tracking-wide truncate ${
                              isDark ? 'text-white' : 'text-[#1c1208]'
                            }`}>
                              {review.name}
                            </h3>
                            <div className={`flex items-center gap-1.5 flex-wrap text-[11.5px] mt-0.5 ${
                              isDark ? 'text-zinc-400' : 'text-[#776857]'
                            }`}>
                              <span>{review.time}</span>
                              {review.orderId && review.orderId !== 'ONLINE' && (
                                <>
                                  <span>·</span>
                                  <span className={`font-semibold ${isDark ? 'text-emerald-400/90' : 'text-[#235328]'}`}>
                                    {isEn ? `Order #${review.orderId}` : `Đơn #${review.orderId}`}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <StarIcon
                                key={star}
                                filled={star <= review.rating}
                                size={14}
                                emptyColor={emptyStarColor}
                              />
                            ))}
                          </div>
                          <span className={`text-xs font-extrabold tabular-nums ${
                            isDark ? 'text-[#f5c043]' : 'text-[#57493a]'
                          }`}>
                            {Number(review.rating).toFixed(1)}
                          </span>
                        </div>
                      </div>

                      {/* Comment Text */}
                      {review.comment && (
                        <p className={`text-[15px] leading-relaxed ${
                          isDark ? 'text-zinc-200' : 'text-[#2b2117]'
                        }`}>
                          &ldquo;{review.comment}&rdquo;
                        </p>
                      )}

                      {/* Per-Item Ratings */}
                      {review.itemRatings && review.itemRatings.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {review.itemRatings.map((ir, idx) => (
                            <div
                              key={idx}
                              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                                isDark
                                  ? 'bg-white/[0.04] border-white/[0.08]'
                                  : 'bg-[#f8f3ea] border-[#e8decb]'
                              }`}
                            >
                              {ir.dish_image ? (
                                <div className="w-6 h-6 rounded-full overflow-hidden shrink-0 border border-black/10">
                                  <img
                                    src={ir.dish_image.startsWith('http') ? ir.dish_image : `${BACKEND_URL}${ir.dish_image}`}
                                    alt={ir.dish_name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ) : null}
                              <span className={`text-xs font-bold ${isDark ? 'text-zinc-200' : 'text-[#2b2117]'}`}>
                                {td(ir.dish_name)}
                              </span>
                              <div className="flex gap-0.5 shrink-0">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <StarIcon
                                    key={star}
                                    filled={star <= ir.rating_star}
                                    size={11}
                                    emptyColor={emptyStarColor}
                                  />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Attached Images (click to zoom) */}
                      {review.images.length > 0 && (
                        <div className="flex flex-wrap gap-2.5">
                          {review.images.map((img, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setLightboxImage(img)}
                              className={`relative w-20 h-20 sm:w-22 sm:h-22 rounded-xl overflow-hidden border shadow-sm cursor-pointer group ${
                                isDark ? 'border-white/10' : 'border-[#e2d6c3]'
                              }`}
                              title={isEn ? 'View full image' : 'Xem ảnh lớn'}
                            >
                              <img
                                src={img}
                                alt="Customer review photo"
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Footer of card: Shop Reply & Edit/Delete */}
                    <div className="space-y-3">
                      {review.shopReply && (
                        <div className={`rounded-r-xl border-l-[3px] px-4 py-3 text-left ${
                          isDark
                            ? 'bg-white/[0.04] border-[#f5c043]'
                            : 'bg-[#f6f1e7] border-[#235328]'
                        }`}>
                          <span className={`block text-[11px] font-extrabold uppercase tracking-wider mb-1 ${
                            isDark ? 'text-[#f5c043]' : 'text-[#235328]'
                          }`}>
                            {isEn ? 'Reply from Pizza Genie' : 'Phản hồi từ Pizza Genie'}
                          </span>
                          <p className={`text-xs sm:text-[13.5px] leading-relaxed ${
                            isDark ? 'text-zinc-200' : 'text-[#3f3326]'
                          }`}>
                            {review.shopReply}
                          </p>
                        </div>
                      )}

                      {user && review.userId === user.user_id && (
                        <div className={`flex items-center justify-end gap-3 pt-2.5 border-t ${
                          isDark ? 'border-white/[0.07]' : 'border-[#efe7da]'
                        }`}>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(review)}
                            className={`text-xs font-bold transition-colors cursor-pointer ${
                              isDark
                                ? 'text-zinc-300 hover:text-[#f5c043]'
                                : 'text-[#5c4d3c] hover:text-[#1c1208]'
                            }`}
                          >
                            {isEn ? 'Edit' : 'Chỉnh sửa'}
                          </button>
                          <span className={isDark ? 'text-white/15' : 'text-[#d8ccb8]'}>|</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteReview(review.id)}
                            className={`text-xs font-bold transition-colors cursor-pointer ${
                              isDark
                                ? 'text-rose-400 hover:text-rose-300'
                                : 'text-[#b42318] hover:text-[#8a1911]'
                            }`}
                          >
                            {isEn ? 'Delete' : 'Xóa'}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}

          </div>

        </div>

      </main>

      {/* Lightbox xem ảnh đánh giá phóng to */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[1300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150 cursor-zoom-out"
        >
          <div className="relative max-w-3xl max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxImage}
              alt="Review photo full size"
              className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl border border-white/15"
            />
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label={isEn ? 'Close image' : 'Đóng ảnh'}
              className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-black/80 hover:bg-black text-white border border-white/20 flex items-center justify-center text-lg font-bold cursor-pointer shadow-lg"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
