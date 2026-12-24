// Trang quản lý đơn hàng — với modal chi tiết đơn hàng
"use client";

import { api, API_URL } from "@/lib/api";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dayjs from "dayjs";
import { Badge } from "@/components/ui/badge";
import { useDialog } from "@/components/ui/dialog-provider";

interface Order {
  order_id: number;
  user_id?: number | null;
  user?: { username: string; email: string; phone: string };
  user_address?: { address_line: string };
  order_status: string;
  payment_method: string;
  payment_status: string;
  total_price_dish: number;
  shipping_fee: number;
  discount_amount: number;
  total_order: number;
  order_note: string;
  created_at: string;
  order_type: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  store_id?: number;
  store?: { store_id: number; store_name: string; address: string; hotline?: string };
  customer_latitude?: number;
  customer_longitude?: number;
  shipping_distance_meters?: number;
  items?: any[];
  confirmed_at?: string;
  preparing_at?: string;
  shipped_at?: string;
  arrived_at?: string;
  completed_at?: string;
  cancelled_at?: string;
  estimated_delivery_time?: string;
  pickup_time?: string;
  completed_order_count?: number;
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  preparing: "Đang nướng bánh",
  shipped: "Đang giao hàng",
  completed: "Đã hoàn thành",
  cancelled: "Đã hủy",
};

function renderStatusBadge(status: string, orderType?: string) {
  const statusLower = (status || "").toLowerCase();
  const isPickup = orderType === "pickup";
  const label =
    (statusLower === "shipped" || statusLower === "delivering") && isPickup
      ? "Sẵn sàng tại quầy"
      : STATUS_LABELS[statusLower] || status;

  switch (statusLower) {
    case "pending":
      return <Badge className="bg-[#FF8C00] hover:bg-[#E07B00] text-white">{label}</Badge>;
    case "confirmed":
      return <Badge className="bg-indigo-600 hover:bg-indigo-700 text-white">{label}</Badge>;
    case "preparing":
      return <Badge className="bg-amber-500 hover:bg-amber-600 text-white">{label}</Badge>;
    case "shipped":
    case "delivering":
      return <Badge className="bg-[#1E90FF] hover:bg-[#1C86EE] text-white">{label}</Badge>;
    case "completed":
      return <Badge variant="success">{label}</Badge>;
    case "cancelled":
      return <Badge variant="danger">{label}</Badge>;
    default:
      return <Badge variant="dark">{label}</Badge>;
  }
}

const FALLBACK_ORDER_ITEM_IMAGE = "https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=100&auto=format&fit=crop";
const FALLBACK_COMBO_IMAGE = "https://images.unsplash.com/photo-1579751626657-72bc17010498?q=80&w=100&auto=format&fit=crop";

const getOrderItemImageUrl = (imagePath?: string | null, fallback = FALLBACK_ORDER_ITEM_IMAGE) => {
  const src = imagePath?.trim();
  if (!src) return fallback;
  if (/^(https?:)?\/\//.test(src) || src.startsWith("data:") || src.startsWith("blob:")) {
    return src;
  }

  if (src.startsWith("/uploads/") || src.startsWith("uploads/")) {
    const backendBase = API_URL.replace(/\/$/, "");
    return `${backendBase}/${src.replace(/^\/+/, "")}`;
  }

  return src;
};

const PAYMENT_LABELS: Record<string, string> = {
  cod: "Thanh toán khi nhận hàng (COD)",
  vietqr: "Chuyển khoản VietQR",
};

const ORDER_TYPE_LABELS: Record<string, string> = {
  delivery: "Giao hàng",
  pickup: "Nhận tại cửa hàng",
};

// ── Modal chi tiết đơn hàng ──────────────────────────────────────────────────
function OrderDetailModal({
  order,
  onClose,
  onUpdateStatus,
}: {
  order: Order | null;
  onClose: () => void;
  onUpdateStatus: (orderId: number, newStatus: string, extraData?: any) => Promise<void>;
}) {
  const [showConfirmForm, setShowConfirmForm] = useState(false);
  const [shippingFee, setShippingFee] = useState(order?.shipping_fee || 0);
  const [discountAmount, setDiscountAmount] = useState(order?.discount_amount || 0);
  const [deliveryDuration, setDeliveryDuration] = useState("30"); // "30", "45", "60", "90", "custom"
  const [customTime, setCustomTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { showAlert, showDanger } = useDialog();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (order) {
      setShippingFee(order.shipping_fee || 0);
      setDiscountAmount(order.discount_amount || 0);
    }
  }, [order]);

  if (!order) return null;
  if (!mounted) return null;

  const escapeHtml = (value: unknown): string =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const handlePrintInvoice = (o: Order) => {
    const itemsHtml = (o.items || []).map((item: any) => {
      const isCombo = !!item.combo_id;
      const isHalfHalf = !!item.is_half_half;
      let name = 'Món ăn';
      const subDetails: string[] = [];

      if (isCombo) {
        name = item.combo?.combo_name || `Combo #${item.combo_id}`;
      } else if (isHalfHalf) {
        name = 'Pizza Half & Half';
        if (Array.isArray(item.halves)) {
          item.halves.forEach((h: any, idx: number) => {
            if (h.dish?.dish_name) subDetails.push(`Nửa ${idx + 1}: ${h.dish.dish_name}`);
          });
        }
      } else {
        name = item.dish_price?.dish?.dish_name || 'Món ăn';
        const sizeName = item.dish_price?.size?.size_name;
        const crustName = item.dish_price?.crust?.crust_name;
        if (sizeName || crustName) {
          subDetails.push([sizeName ? `Cỡ ${sizeName}` : '', crustName ? `Đế ${crustName}` : ''].filter(Boolean).join(' • '));
        }
      }

      if (Array.isArray(item.toppings) && item.toppings.length > 0) {
        subDetails.push('Topping: ' + item.toppings.map((t: any) => t.topping?.topping_name || '').filter(Boolean).join(', '));
      }
      if (item.order_item_note) {
        subDetails.push(`Ghi chú món: ${item.order_item_note}`);
      }

      const lineTotal = Number(item.order_price || 0);
      const qty = Math.max(1, Number(item.quantity || 1));
      return `<tr>
        <td style="padding:6px 8px;border-bottom:1px dashed #ddd;text-align:left">
          <div style="font-weight:700">${escapeHtml(name)}</div>
          ${subDetails.map((d) => `<div style="font-size:11px;color:#555;margin-top:2px">- ${escapeHtml(d)}</div>`).join('')}
        </td>
        <td style="padding:6px 8px;border-bottom:1px dashed #ddd;text-align:center;font-weight:700">x${qty}</td>
        <td style="padding:6px 8px;border-bottom:1px dashed #ddd;text-align:right;font-weight:700">${lineTotal.toLocaleString()} đ</td>
      </tr>`;
    }).join('');

    const safeOrderId = escapeHtml(o.order_id);
    const safeCustomerName = escapeHtml(o.customer_name || 'Khách vãng lai');
    const safeCustomerPhone = escapeHtml(o.customer_phone || 'N/A');
    const safeAddress = escapeHtml(o.user_address?.address_line || '');
    const safeStoreName = escapeHtml(o.store?.store_name || '');
    const safeOrderType = escapeHtml(ORDER_TYPE_LABELS[o.order_type] || o.order_type);
    const safePaymentLabel = escapeHtml(PAYMENT_LABELS[o.payment_method] || o.payment_method);
    const safeCreatedAt = escapeHtml(o.created_at ? dayjs(o.created_at).format('DD/MM/YYYY HH:mm') : 'N/A');
    const safeOrderNote = escapeHtml(o.order_note || '');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Hóa đơn #${safeOrderId}</title>
    <style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Segoe UI',Tahoma,sans-serif;padding:20px;max-width:380px;margin:0 auto;color:#111}
      .header{text-align:center;padding-bottom:12px;margin-bottom:12px;border-bottom:2px dashed #111}
      .header h1{font-size:20px;font-weight:900;margin-bottom:2px}
      .header p{font-size:11px;color:#555;font-weight:700}
      .info{margin-bottom:12px;font-size:12.5px;line-height:1.7;border-bottom:1px dashed #ccc;padding-bottom:10px}
      .info strong{color:#111}
      .note-box{background:#fff8eb;border:1px solid #f5c043;border-radius:8px;padding:8px 10px;font-size:12px;margin-bottom:12px}
      table{width:100%;border-collapse:collapse;font-size:12.5px;margin:8px 0}
      th{background:#f5f5f5;padding:7px 8px;text-align:left;font-weight:800;border-bottom:2px solid #111}
      .totals{padding-top:10px;margin-top:10px;font-size:13px}
      .totals .row{display:flex;justify-content:space-between;padding:3px 0}
      .totals .grand{font-size:16px;font-weight:900;color:#d91f1f;border-top:2px solid #111;padding-top:8px;margin-top:6px}
      .footer{text-align:center;margin-top:16px;padding-top:12px;font-size:11px;color:#666;border-top:1px dashed #ccc}
      @media print{body{padding:0;max-width:100%}button{display:none!important}}
    </style></head><body>
    <div class="header">
      <h1>PIZZA GENIE</h1>
      <p>PHIẾU BẾP & HÓA ĐƠN GIAO HÀNG #${safeOrderId}</p>
    </div>
    <div class="info">
      <div><strong>Khách hàng:</strong> ${safeCustomerName}</div>
      <div><strong>SĐT:</strong> ${safeCustomerPhone}</div>
      ${o.user_address?.address_line ? `<div><strong>Địa chỉ giao:</strong> ${safeAddress}</div>` : ''}
      ${o.store?.store_name ? `<div><strong>Chi nhánh:</strong> ${safeStoreName}</div>` : ''}
      <div><strong>Loại đơn:</strong> ${safeOrderType}</div>
      <div><strong>Thanh toán:</strong> ${safePaymentLabel} (${o.payment_status === 'paid' ? 'ĐÃ THANH TOÁN' : 'CHƯA THANH TOÁN'})</div>
      <div><strong>Ngày đặt:</strong> ${safeCreatedAt}</div>
    </div>
    ${o.order_note ? `<div class="note-box"><strong>Ghi chú / Gia vị / Dụng cụ:</strong><br/>${safeOrderNote}</div>` : ''}
    <table>
      <thead><tr><th>Món ăn / Chi tiết</th><th style="text-align:center">SL</th><th style="text-align:right">Thành tiền</th></tr></thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div class="totals">
      <div class="row"><span>Tạm tính:</span><span>${(o.total_price_dish || 0).toLocaleString()} đ</span></div>
      <div class="row"><span>Phí giao hàng:</span><span>${(o.shipping_fee || 0).toLocaleString()} đ</span></div>
      ${(o.discount_amount || 0) > 0 ? `<div class="row" style="color:#007a3f;font-weight:700"><span>Giảm giá (Voucher/Điểm):</span><span>-${(o.discount_amount || 0).toLocaleString()} đ</span></div>` : ''}
      <div class="row grand"><span>TỔNG THU:</span><span>${(o.total_order || 0).toLocaleString()} đ</span></div>
    </div>
    <div class="footer">
      <p>Cảm ơn quý khách đã sử dụng dịch vụ!</p>
      <p>Pizza Genie • Hotline: 028 3924 0343</p>
    </div>
    <button onclick="window.print()" style="display:block;width:100%;margin-top:16px;padding:10px;background:#5750F1;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer">In hóa đơn / Phiếu bếp (K80)</button>
    </body></html>`;

    const printWindow = window.open('', '_blank', 'width=440,height=680');
    if (printWindow) {
      printWindow.document.write(html);
      printWindow.document.close();
    } else {
      // Dự phòng khi trình duyệt chặn popup: in qua iframe ẩn
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      }
      setTimeout(() => document.body.removeChild(iframe), 2000);
    }
  };

  const isPickupOrder = order.order_type === "pickup";

  const handleQuickConfirm = async () => {
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {};
      if (!isPickupOrder) {
        payload.estimated_delivery_time = dayjs().add(30, "minute").toISOString();
      }
      await onUpdateStatus(order.order_id, "confirmed", payload);
    } catch {
      await showAlert("Lỗi khi duyệt nhanh đơn hàng");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmOrder = async () => {
    setSubmitting(true);
    try {
      let estimatedTimeStr = null;
      if (deliveryDuration !== "custom") {
        estimatedTimeStr = dayjs().add(parseInt(deliveryDuration), "minute").toISOString();
      } else if (customTime) {
        // customTime is "HH:mm" today, let's construct the full ISO date
        const [hours, minutes] = customTime.split(":");
        estimatedTimeStr = dayjs()
          .set("hour", parseInt(hours))
          .set("minute", parseInt(minutes))
          .set("second", 0)
          .toISOString();
      }

      await onUpdateStatus(order.order_id, "confirmed", {
        shipping_fee: isPickupOrder ? 0 : shippingFee,
        discount_amount: discountAmount,
        ...(isPickupOrder ? {} : { estimated_delivery_time: estimatedTimeStr }),
      });
      setShowConfirmForm(false);
    } catch {
      await showAlert("Lỗi khi duyệt đơn hàng");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      data-modal-portal="true"
      onClick={onClose}
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/55 p-3 sm:p-5 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết đơn hàng #${order.order_id}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-stroke bg-white shadow-2xl dark:border-dark-3 dark:bg-gray-dark"
      >
        {/* Sticky Compact Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-stroke px-5 py-3.5 dark:border-dark-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base sm:text-lg font-bold text-dark dark:text-white">
              CHI TIẾT ĐƠN HÀNG #{order.order_id}
            </h2>
            {renderStatusBadge(order.order_status, order.order_type)}
            <Badge variant={order.payment_status === "paid" ? "success" : "warning"}>
              {order.payment_status === "paid" ? "Đã thanh toán" : "Chưa thanh toán"}
            </Badge>
            <span className="text-xs text-gray-400">
              • {order.created_at ? dayjs(order.created_at).format("DD/MM/YYYY HH:mm:ss") : "Chưa xác định"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handlePrintInvoice(order)}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-white"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              In hóa đơn
            </button>
            <button
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-stroke text-gray-500 transition hover:bg-gray-100 dark:border-dark-3 dark:hover:bg-dark-2"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Landscape 2-Column Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* LEFT PANE: Khách hàng, Đơn hàng, Giao hàng, Ghi chú, Lịch sử & Gợi ý */}
          <div className="space-y-3.5 p-4 sm:p-5 lg:col-span-5 lg:overflow-y-auto lg:border-r lg:border-stroke lg:overscroll-contain dark:lg:border-dark-3">
            {/* Customer Details */}
            <div className="rounded-xl border border-stroke p-3.5 dark:border-dark-3">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-dark dark:text-white">
                Thông tin khách hàng
              </h3>
              <div className="space-y-1.5 text-xs sm:text-[13px]">
                <div className="flex justify-between gap-3">
                  <span className="shrink-0 text-gray-400">Tên:</span>
                  <span className="text-right font-semibold text-dark dark:text-white">
                    {order.customer_name || "Chưa cập nhật"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="shrink-0 text-gray-400">Số điện thoại:</span>
                  <span className="text-right font-semibold text-dark dark:text-white">
                    {order.customer_phone || "Chưa cập nhật"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="shrink-0 text-gray-400">Email:</span>
                  <span className="truncate text-right font-medium text-dark dark:text-white">
                    {order.customer_email || "Chưa cập nhật"}
                  </span>
                </div>
                {order.user_address?.address_line && (
                  <div className="flex justify-between gap-3">
                    <span className="shrink-0 text-gray-400">Địa chỉ:</span>
                    <span className="text-right font-medium text-dark dark:text-white">
                      {order.user_address.address_line}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Order + Shipping Info */}
            <div className="rounded-xl border border-stroke p-3.5 dark:border-dark-3">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-dark dark:text-white">
                Thông tin đơn hàng &amp; giao nhận
              </h3>
              <div className="space-y-1.5 text-xs sm:text-[13px]">
                <div className="flex justify-between gap-3">
                  <span className="shrink-0 text-gray-400">Loại đơn hàng:</span>
                  <span className="text-right font-semibold text-dark dark:text-white">
                    {ORDER_TYPE_LABELS[order.order_type] || order.order_type}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="shrink-0 text-gray-400">Thanh toán:</span>
                  <span className="text-right font-medium text-dark dark:text-white">
                    {PAYMENT_LABELS[order.payment_method] || order.payment_method}
                  </span>
                </div>
                {order.pickup_time && (
                  <div className="flex justify-between gap-3">
                    <span className="shrink-0 text-gray-400">Thời gian nhận hàng:</span>
                    <span className="text-right font-extrabold text-[#d4a017]">
                      {dayjs(order.pickup_time).format("HH:mm - DD/MM/YYYY")}
                    </span>
                  </div>
                )}
                {order.estimated_delivery_time && (
                  <div className="flex justify-between gap-3">
                    <span className="shrink-0 text-gray-400">Giao hàng dự kiến:</span>
                    <span className="text-right font-extrabold text-[#d4a017]">
                      {dayjs(order.estimated_delivery_time).format("HH:mm - DD/MM/YYYY")}
                    </span>
                  </div>
                )}
                {(order.store || order.shipping_distance_meters || order.customer_latitude) && (
                  <div className="mt-2 space-y-1.5 rounded-lg border border-blue-200/80 bg-blue-50/50 p-2.5 dark:border-blue-800/30 dark:bg-blue-950/20">
                    {order.store && (
                      <div className="flex justify-between gap-2">
                        <span className="shrink-0 text-gray-500 dark:text-gray-400">
                          {order.order_type === "pickup" ? "Cửa hàng nhận:" : "Cửa hàng xử lý:"}
                        </span>
                        <span className="text-right font-bold text-primary">
                          {order.store.store_name}
                        </span>
                      </div>
                    )}
                    {order.store?.address && (
                      <div className="flex justify-between gap-2">
                        <span className="shrink-0 text-gray-500 dark:text-gray-400">Địa chỉ quán:</span>
                        <span className="text-right font-medium text-dark dark:text-white">
                          {order.store.address}
                        </span>
                      </div>
                    )}
                    {order.order_type === "pickup" && order.store?.hotline && (
                      <div className="flex justify-between gap-2">
                        <span className="shrink-0 text-gray-500 dark:text-gray-400">Hotline:</span>
                        <span className="font-medium text-dark dark:text-white">{order.store.hotline}</span>
                      </div>
                    )}
                    {order.shipping_distance_meters != null && order.shipping_distance_meters > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="shrink-0 text-gray-500 dark:text-gray-400">Khoảng cách:</span>
                        <span className="font-bold text-dark dark:text-white">
                          {(Number(order.shipping_distance_meters) / 1000).toFixed(2)} km
                        </span>
                      </div>
                    )}
                    {order.customer_latitude != null && order.customer_longitude != null && (
                      <div className="flex justify-between gap-2">
                        <span className="shrink-0 text-gray-500 dark:text-gray-400">Tọa độ:</span>
                        <span className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
                          {Number(order.customer_latitude).toFixed(6)}, {Number(order.customer_longitude).toFixed(6)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Order Note */}
            {order.order_note && (
              <div className="rounded-xl border border-red-400 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/20">
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-red-600 dark:text-red-400">
                  Ghi chú đơn hàng
                </h3>
                <p className="text-xs sm:text-[13px] font-semibold italic text-red-600 dark:text-red-300">
                  &quot;{order.order_note}&quot;
                </p>
              </div>
            )}

            {/* Đánh giá độ tin cậy & Gợi ý duyệt đơn (khi pending) */}
            {order.order_status === "pending" && (
              <div>
                {order.payment_method === "vietqr" && order.payment_status !== "paid" ? (
                  <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-600/40 dark:bg-amber-950/30 dark:text-amber-200">
                    <p className="font-bold uppercase tracking-wide">Chưa ghi nhận chuyển khoản VietQR</p>
                    <p className="mt-1 opacity-90">
                      SePay sẽ tự xác nhận khi khách quét mã. Chỉ duyệt thủ công nếu đã kiểm tra sao kê hoặc khách đổi sang tiền mặt.
                    </p>
                  </div>
                ) : order.payment_method === "cod" && (order.total_order || 0) >= 500000 ? (
                  <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-600/40 dark:bg-amber-950/30 dark:text-amber-200">
                    <p className="font-bold uppercase tracking-wide">
                      Đơn COD giá trị cao ({(order.total_order || 0).toLocaleString()} đ) — Nên gọi xác nhận
                    </p>
                    <p className="mt-1 opacity-90">
                      Kiểm tra nhanh SĐT {order.customer_phone || ""} và địa chỉ trước khi chuyển xuống bếp.
                    </p>
                  </div>
                ) : (order.completed_order_count || 0) >= 1 ? (
                  <div className="rounded-xl border border-emerald-400 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-600/40 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <p className="font-bold uppercase tracking-wide">
                      Khách hàng uy tín (Đã hoàn thành {order.completed_order_count} đơn)
                    </p>
                    <p className="mt-1 opacity-90">
                      Phí vận chuyển &amp; chi nhánh gần nhất đã tính tự động. Có thể bấm Duyệt nhanh ngay.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 dark:border-blue-700/40 dark:bg-blue-950/30 dark:text-blue-200">
                    <p className="font-bold uppercase tracking-wide">Khách mới / Đặt lần đầu</p>
                    <p className="mt-1 opacity-90">
                      Kiểm tra nhanh SĐT, địa chỉ nhận bánh và ghi chú món ăn trước khi xác nhận đơn.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Cột mốc thời gian */}
            {(() => {
              const milestones = [
                { label: "Đã đặt hàng", time: order.created_at },
                { label: "Đã xác nhận", time: order.confirmed_at },
                { label: "Đang nướng bánh", time: order.preparing_at },
                { label: isPickupOrder ? "Sẵn sàng tại quầy" : "Đang giao hàng", time: order.shipped_at },
                { label: "Đã hoàn thành", time: order.completed_at },
                { label: "Đã hủy", time: order.cancelled_at },
              ].filter((m) => m.time);

              if (milestones.length === 0) return null;

              return (
                <div className="rounded-xl border border-stroke bg-gray-50/50 p-3 dark:border-dark-3 dark:bg-dark-2/50">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-dark dark:text-white">
                    Tiến trình đơn hàng
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {milestones.map((m, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <span className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
                          {m.label}
                        </span>
                        <span className="text-[11px] font-semibold text-gray-500">
                          {dayjs(m.time).format("HH:mm DD/MM")}
                        </span>
                        {idx < milestones.length - 1 && (
                          <span className="font-bold text-gray-300 dark:text-gray-600">&rarr;</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* RIGHT PANE: Danh sách món ăn cuộn độc lập + Tổng thanh toán ghim đáy */}
          <div className="flex min-h-0 flex-col bg-gray-50/35 lg:col-span-7 dark:bg-dark-2/20">
            <div className="flex shrink-0 items-center justify-between border-b border-stroke px-5 py-3 dark:border-dark-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-dark dark:text-white">
                Danh sách món ăn ({order.items?.length || 0} món)
              </h3>
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                Tổng SL: {(order.items || []).reduce((s: number, it: any) => s + (Number(it.quantity) || 1), 0)} phần
              </span>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-stroke px-5 py-2 lg:overflow-y-auto lg:overscroll-contain dark:divide-dark-3">
              {(order.items || []).map((item: any, idx: number) => {
                let dishName = '';
                let imageSrc = FALLBACK_ORDER_ITEM_IMAGE;
                let itemSpec = '';

                const isCombo = !!item.combo_id;
                const isHalfHalf = !!item.is_half_half;

                if (isCombo) {
                  dishName = item.combo?.combo_name || `Combo #${item.combo_id}`;
                  imageSrc = getOrderItemImageUrl(item.combo?.image_combo, FALLBACK_COMBO_IMAGE);
                } else if (isHalfHalf) {
                  dishName = 'PIZZA HALF & HALF';
                  imageSrc = 'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?q=80&w=100&auto=format&fit=crop';
                  const size = item.dish_price?.size?.size_name;
                  const crust = item.dish_price?.crust?.crust_name;
                  itemSpec = `${size ? `SIZE: ${size.toUpperCase()}` : ''}${crust && crust.toLowerCase() !== 'none' ? ` - CRUST: ${crust.toUpperCase()}` : ''}`;
                } else {
                  dishName = item.dish_price?.dish?.dish_name || 'Món ăn';
                  imageSrc = getOrderItemImageUrl(item.dish_price?.dish?.image, imageSrc);
                  const isPizza = dishName.toLowerCase().includes('pizza');
                  if (isPizza) {
                    const size = item.dish_price?.size?.size_name;
                    const crust = item.dish_price?.crust?.crust_name;
                    itemSpec = `${size ? `SIZE: ${size.toUpperCase()}` : ''}${crust && crust.toLowerCase() !== 'none' ? ` - CRUST: ${crust.toUpperCase()}` : ''}`;
                  }
                }

                return (
                  <div key={idx} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex flex-1 items-start gap-3">
                      <img
                        src={imageSrc}
                        alt={dishName}
                        onError={(event) => {
                          const img = event.currentTarget;
                          if (!img.dataset.fallbackApplied) {
                            img.dataset.fallbackApplied = "true";
                            img.src = FALLBACK_ORDER_ITEM_IMAGE;
                          }
                        }}
                        className="h-12 w-12 shrink-0 rounded-full border border-stroke object-cover shadow-sm dark:border-dark-3"
                      />
                      <div className="min-w-0 flex-1 text-left">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-extrabold leading-snug text-dark dark:text-white">
                            {dishName}
                          </h4>
                          <span className="rounded-md bg-gray-200/80 px-1.5 py-0.5 text-[11px] font-bold text-dark dark:bg-dark-3 dark:text-gray-200">
                            x{item.quantity}
                          </span>
                        </div>
                        {itemSpec && (
                          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-gray-400">
                            {itemSpec}
                          </p>
                        )}

                        {/* Render combo details */}
                        {isCombo && item.combos && item.combos.length > 0 && (
                          <div className="mt-1.5 space-y-1.5 border-l-2 border-primary/25 pl-2.5 text-xs text-gray-500 dark:text-gray-400">
                            {item.combos.map((sel: any, cIdx: number) => {
                              const selDishName = sel.dish_price?.dish?.dish_name || sel.dish_price_id || "Combo item";
                              const selSizeName = sel.dish_price?.size?.size_name;
                              const selCrustName = sel.dish_price?.crust?.crust_name;
                              const isPizza = selDishName.toLowerCase().includes("pizza");
                              const selQtyPrefix = sel.quantity && sel.quantity > 1 ? `${sel.quantity} x ` : "";
                              const selSpec = isPizza && (selSizeName || selCrustName)
                                ? `${selSizeName ? `SIZE: ${selSizeName.toUpperCase()}` : ''}${selCrustName && selCrustName.toLowerCase() !== 'none' ? ` - CRUST: ${selCrustName.toUpperCase()}` : ''}`
                                : '';

                              return (
                                <div key={cIdx} className="space-y-0.5">
                                  <p className="font-bold text-dark dark:text-white">
                                    {cIdx + 1}. {selQtyPrefix}{sel.is_half_half ? 'Pizza Half & Half' : selDishName}
                                  </p>
                                  <div className="space-y-0.5 pl-2.5 text-[10px] text-gray-400">
                                    {selSpec && <p className="font-bold uppercase tracking-wider text-gray-400">{selSpec}</p>}
                                    {sel.toppings && sel.toppings.length > 0 && (
                                      <p className="italic">
                                        + Topping: {sel.toppings.map((t: any) => `${t.topping?.topping_name} (x${t.quantity || 1}) (${(t.topping_price || t.topping?.price_topping || 0).toLocaleString()} đ)`).join(", ")}
                                      </p>
                                    )}
                                    {sel.is_half_half && sel.halves && sel.halves.length > 0 && (
                                      <div className="space-y-0.5 border-l border-blue-400/30 py-0.5 pl-2">
                                        {sel.halves.map((h: any, hIdx: number) => (
                                          <div key={hIdx} className="text-[11px]">
                                            <span className="font-medium text-gray-400">Nửa {hIdx + 1}: </span>
                                            <span className="font-bold text-dark dark:text-white">{h.dish?.dish_name}</span>
                                            {h.order_item_toppings && h.order_item_toppings.length > 0 && (
                                              <span className="block pl-2.5 text-[10px] italic text-gray-400">
                                                + Topping: {h.order_item_toppings.map((t: any) => `${t.topping?.topping_name} (${(t.topping_price || t.topping?.price_topping || 0).toLocaleString()} đ)`).join(", ")}
                                              </span>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {sel.order_combo_note && (
                                      <p className="text-[11px] italic text-red-500">Ghi chú: {sel.order_combo_note}</p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Render half-half details */}
                        {isCombo ? null : (isHalfHalf && item.halves && item.halves.length > 0 && (
                          <div className="mt-1.5 space-y-1 border-l-2 border-blue-500/25 pl-2.5 text-xs text-gray-500 dark:text-gray-400">
                            {item.halves.map((h: any, hIdx: number) => (
                              <div key={hIdx} className="text-xs">
                                <span className="font-semibold">• Nửa {hIdx + 1}: </span>
                                <span className="font-bold text-dark dark:text-white">{h.dish?.dish_name}</span>
                                {h.order_item_toppings && h.order_item_toppings.length > 0 && (
                                  <span className="ml-3 block italic text-gray-400">
                                    + Topping tự chọn: {h.order_item_toppings.map((t: any) => `${t.topping?.topping_name} (${(t.topping_price || t.topping?.price_topping || 0).toLocaleString()} đ)`).join(", ")}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        ))}

                        {/* Render regular & half-half toppings */}
                        {!isCombo && item.toppings && item.toppings.length > 0 && (
                          <p className="pt-0.5 text-[11px] font-medium text-gray-400">
                            + Topping: {item.toppings.map((t: any) => `${t.topping?.topping_name} (x${t.quantity || 1}) (${(t.topping_price || t.topping?.price_topping || 0).toLocaleString()} đ)`).join(", ")}
                          </p>
                        )}

                        {item.order_item_note && (
                          <p className="mt-1 inline-block rounded bg-red-50 px-2 py-0.5 text-xs font-bold text-red-500 dark:bg-red-950/30">
                            Ghi chú món: {item.order_item_note}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="mt-0.5 whitespace-nowrap text-sm font-bold text-dark dark:text-white">
                      {(item.order_price || 0).toLocaleString()} đ
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Pinned Totals Summary Strip */}
            <div className="shrink-0 border-t border-stroke bg-white px-5 py-3 dark:border-dark-3 dark:bg-gray-dark">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <div>
                    <span className="text-gray-400">Tạm tính: </span>
                    <span className="font-semibold text-dark dark:text-white">
                      {(order.total_price_dish || 0).toLocaleString()} đ
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400">Phí ship: </span>
                    <span className="font-semibold text-green-600 dark:text-green-400">
                      {order.shipping_fee ? `${order.shipping_fee.toLocaleString()} đ` : "0 đ"}
                    </span>
                  </div>
                  {(order.discount_amount || 0) > 0 && (
                    <div>
                      <span className="text-gray-400">Giảm giá: </span>
                      <span className="font-semibold text-red-500">
                        -{(order.discount_amount || 0).toLocaleString()} đ
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400">Tổng cộng:</span>
                  <span className="text-lg font-extrabold text-primary">
                    {(order.total_order || 0).toLocaleString()} đ
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer — Nút duyệt & cập nhật tiến trình luôn hiển thị */}
        <div className="shrink-0 border-t border-stroke bg-white px-5 py-3 dark:border-dark-3 dark:bg-gray-dark">
          {!showConfirmForm ? (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {order.order_status === "pending" && (
                <>
                  {(order.payment_method === "cod" || order.payment_status === "paid") && (
                    <button
                      onClick={handleQuickConfirm}
                      disabled={submitting}
                      className="cursor-pointer rounded-xl bg-green-600 px-4 py-2.5 text-sm font-bold text-white shadow transition hover:bg-green-700 active:scale-95 disabled:opacity-50"
                    >
                      {submitting
                        ? "Đang duyệt..."
                        : isPickupOrder
                          ? "Duyệt nhanh (Hẹn 25p)"
                          : "Duyệt nhanh (Giao 30p)"}
                    </button>
                  )}
                  <button
                    onClick={() => setShowConfirmForm(true)}
                    className="cursor-pointer rounded-xl border border-primary bg-primary/10 px-4 py-2.5 text-sm font-bold text-primary transition hover:bg-primary hover:text-white active:scale-95"
                  >
                    {order.payment_method === "vietqr" && order.payment_status !== "paid"
                      ? "Duyệt thủ công"
                      : isPickupOrder
                        ? "Tùy chỉnh giảm giá / giờ"
                        : "Tùy chỉnh phí / giờ hẹn"}
                  </button>
                  <button
                    onClick={async () => {
                      if (await showDanger("Bạn có chắc muốn hủy đơn hàng này không?", "Hủy đơn hàng")) {
                        await onUpdateStatus(order.order_id, "cancelled");
                      }
                    }}
                    className="cursor-pointer rounded-xl bg-red-500 px-4 py-2.5 text-sm font-bold text-white shadow transition hover:bg-red-600 active:scale-95"
                  >
                    Hủy đơn hàng
                  </button>
                </>
              )}

              {order.order_status === "confirmed" && (
                <>
                  <button
                    onClick={() => onUpdateStatus(order.order_id, "preparing")}
                    className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-amber-600 active:scale-95"
                  >
                    Bắt đầu nướng bánh
                  </button>
                  <button
                    onClick={() => onUpdateStatus(order.order_id, "shipped")}
                    className="cursor-pointer rounded-xl border border-stroke bg-gray-100 px-4 py-2.5 text-sm font-bold text-gray-700 transition hover:bg-gray-200 active:scale-95 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-200"
                  >
                    {isPickupOrder ? "Báo sẵn sàng tại quầy" : "Chuyển giao ngay"}
                  </button>
                  <button
                    onClick={async () => {
                      if (await showDanger("Đơn hàng đã xác nhận. Bạn có chắc muốn hủy đơn này không?", "Hủy đơn hàng")) {
                        await onUpdateStatus(order.order_id, "cancelled");
                      }
                    }}
                    className="cursor-pointer rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-600 transition hover:bg-red-500 hover:text-white active:scale-95 dark:border-red-800/50 dark:bg-red-950/30 dark:text-red-400"
                  >
                    Hủy đơn
                  </button>
                </>
              )}

              {order.order_status === "preparing" && (
                <>
                  <button
                    onClick={() => onUpdateStatus(order.order_id, "shipped")}
                    className="cursor-pointer rounded-xl bg-blue px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-opacity-90 active:scale-95"
                  >
                    {isPickupOrder ? "Báo khách ra quầy nhận" : "Giao cho tài xế"}
                  </button>
                  <button
                    onClick={async () => {
                      if (await showDanger("Bếp đang chế biến đơn này. Bạn có chắc muốn hủy không?", "Hủy đơn hàng")) {
                        await onUpdateStatus(order.order_id, "cancelled");
                      }
                    }}
                    className="cursor-pointer rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-600 transition hover:bg-red-500 hover:text-white active:scale-95 dark:border-red-800/50 dark:bg-red-950/30 dark:text-red-400"
                  >
                    Hủy đơn
                  </button>
                </>
              )}

              {order.order_status === "shipped" && (
                <button
                  onClick={async () => {
                    await onUpdateStatus(order.order_id, "completed");
                    onClose();
                  }}
                  className="cursor-pointer rounded-xl bg-green px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-opacity-90 active:scale-95"
                >
                  {isPickupOrder ? "Khách đã nhận tại quầy (Hoàn tất)" : "Giao thành công (Hoàn tất)"}
                </button>
              )}

              {order.order_status === "completed" && (
                <p className="flex items-center gap-1.5 text-sm font-bold text-green-500">
                  <span>&#x2713;</span> Đơn hàng đã hoàn thành thành công!
                </p>
              )}

              {order.order_status === "cancelled" && (
                <p className="flex items-center gap-1.5 text-sm font-bold text-red-500">
                  <span>&times;</span> Đơn hàng này đã bị hủy!
                </p>
              )}
            </div>
          ) : (
            // Popup overlay for confirm form
            createPortal(
              <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                <div className="mx-4 w-full max-w-lg animate-fadeIn rounded-2xl border border-stroke bg-white shadow-2xl dark:border-dark-3 dark:bg-gray-dark">
                  {/* Popup Header */}
                  <div className="flex items-center justify-between border-b border-stroke px-6 py-4 dark:border-dark-3">
                    <h4 className="text-base font-bold uppercase tracking-wide text-dark dark:text-white">
                      Duyệt đơn hàng #{order.order_id}
                    </h4>
                    <button
                      onClick={() => setShowConfirmForm(false)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-stroke text-gray-500 transition hover:bg-gray-100 dark:border-dark-3 dark:hover:bg-dark-2"
                    >
                      &times;
                    </button>
                  </div>

                  {/* Popup Body */}
                  <div className="space-y-4 p-6">
                    <div className={`grid grid-cols-1 ${isPickupOrder ? "" : "md:grid-cols-2"} gap-4`}>
                      {/* Nhập phí ship (chỉ hiện với đơn giao tận nơi) */}
                      {!isPickupOrder && (
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold uppercase text-gray-500">
                            Phí giao hàng (VNĐ)
                          </label>
                          <input
                            type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={shippingFee === 0 ? '' : shippingFee}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '');
                                setShippingFee(val === '' ? 0 : parseInt(val, 10));
                              }}
                              className="w-full rounded-lg border border-stroke bg-white px-3 py-2.5 text-sm dark:border-dark-3 dark:bg-gray-dark font-medium [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              placeholder="0"
                            />
                          </div>
                        )}

                        {/* Nhập giảm giá */}
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">
                            Giảm giá (VNĐ)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={discountAmount === 0 ? '' : discountAmount}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '');
                              setDiscountAmount(val === '' ? 0 : parseInt(val, 10));
                            }}
                            className="w-full rounded-lg border border-stroke bg-white px-3 py-2.5 text-sm dark:border-dark-3 dark:bg-gray-dark font-medium text-red-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            placeholder="0"
                          />
                        </div>
                      </div>

                      {/* Chọn thời gian giao (với đơn giao hàng) */}
                      {!isPickupOrder && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">
                              Thời gian giao dự kiến
                            </label>
                            <select
                              value={deliveryDuration}
                              onChange={(e) => setDeliveryDuration(e.target.value)}
                              className="w-full rounded-lg border border-stroke bg-white px-3 py-2.5 text-sm dark:border-dark-3 dark:bg-gray-dark font-medium"
                            >
                              <option value="30">30 phút (Hôm nay)</option>
                              <option value="45">45 phút (Hôm nay)</option>
                              <option value="60">60 phút (Hôm nay)</option>
                              <option value="90">90 phút (Hôm nay)</option>
                              <option value="custom">Chọn giờ cụ thể</option>
                            </select>
                          </div>

                          {deliveryDuration === "custom" && (
                            <div>
                              <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">
                                Chọn giờ giao hàng
                              </label>
                              <input
                                type="time"
                                value={customTime}
                                onChange={(e) => setCustomTime(e.target.value)}
                                className="w-full rounded-lg border border-stroke bg-white px-3 py-2.5 text-sm dark:border-dark-3 dark:bg-gray-dark font-medium text-primary"
                              />
                            </div>
                          )}
                        </>
                      )}

                      {/* Sub-total review */}
                      <div className="bg-gray-50 dark:bg-dark-2 p-3 rounded-lg flex justify-between items-center text-sm border border-stroke dark:border-dark-3 font-semibold">
                        <span className="text-gray-500">Tổng thanh toán sau điều chỉnh:</span>
                        <span className="text-primary text-base font-extrabold">
                          {Math.max(0, (order.total_price_dish || 0) + (isPickupOrder ? 0 : shippingFee) - discountAmount).toLocaleString()} đ
                        </span>
                      </div>

                      <div className="flex justify-end gap-3 pt-2">
                        <button
                          onClick={handleConfirmOrder}
                          disabled={submitting}
                          className="rounded-lg bg-green-500 px-5 py-2.5 font-bold text-white hover:bg-green-600 transition shadow active:scale-95 disabled:opacity-50"
                        >
                          {submitting ? "Đang xử lý..." : "Xác nhận duyệt đơn"}
                        </button>
                        <button
                          onClick={() => setShowConfirmForm(false)}
                          className="rounded-lg bg-gray-200 px-5 py-2.5 font-bold text-gray-700 hover:bg-gray-300 transition dark:bg-dark-3 dark:text-gray-300 dark:hover:bg-dark-1 active:scale-95"
                        >
                          Quay lại
                        </button>
                      </div>
                    </div>
                  </div>
                </div>,
                document.body
              )
            )}
          </div>
      </div>
    </div>,
    document.body
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [orderStats, setOrderStats] = useState({
    total: 0,
    completed: 0,
    processing: 0,
    pending: 0,
    cancelled: 0,
  });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [yearCounts, setYearCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const { showAlert } = useDialog();

  const buildOrderQueryParams = useCallback(() => {
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    if (dateFilter) {
      params.date = dateFilter;
    } else if (yearFilter) {
      params.year = yearFilter;
      if (monthFilter) params.month = monthFilter;
    }
    return params;
  }, [page, statusFilter, yearFilter, monthFilter, dateFilter]);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/admin/orders", { params: buildOrderQueryParams() });
      setOrders(res.data.data.orders);
      setTotal(res.data.data.total);
      setTotalPages(res.data.data.totalPages);
      if (res.data.data.yearCounts) {
        setYearCounts(res.data.data.yearCounts);
      }
      if (res.data.data.stats) {
        setOrderStats((prev) => ({ ...prev, ...res.data.data.stats }));
      }
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [buildOrderQueryParams]);

  const silentFetchOrders = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.get("/api/admin/orders", { params: buildOrderQueryParams() });
      if (res.data?.data) {
        setOrders(res.data.data.orders || []);
        setTotal(res.data.data.total || 0);
        setTotalPages(res.data.data.totalPages || 1);
        if (res.data.data.yearCounts) {
          setYearCounts(res.data.data.yearCounts);
        }
        if (res.data.data.stats) {
          setOrderStats((prev) => ({ ...prev, ...res.data.data.stats }));
        }
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời khi làm mới nền
    } finally {
      setRefreshing(false);
    }
  }, [buildOrderQueryParams]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Tự động làm mới danh sách đơn hàng mỗi 12 giây ở trang đầu (cập nhật đơn mới & Webhook VietQR trực tiếp)
  useEffect(() => {
    if (page !== 1) return;
    const interval = setInterval(() => {
      silentFetchOrders();
    }, 12000);
    return () => clearInterval(interval);
  }, [page, silentFetchOrders]);

  // Nếu đang mở modal chi tiết của một đơn đang xử lý (ví dụ chờ khách quét VietQR), tự đồng bộ lại
  useEffect(() => {
    if (!detailOrder) return;
    const st = (detailOrder.order_status || "").toLowerCase();
    if (st === "completed" || st === "cancelled") return;
    const detailTimer = setInterval(async () => {
      try {
        const res = await api.get(`/api/admin/orders/${detailOrder.order_id}`);
        if (res.data?.data) {
          setDetailOrder(res.data.data);
        }
      } catch {
        // Bỏ qua lỗi nền
      }
    }, 12000);
    return () => clearInterval(detailTimer);
  }, [detailOrder?.order_id, detailOrder?.order_status]);

  const updateStatus = async (orderId: number, newStatus: string, extraData?: any) => {
    try {
      await api.patch(`/api/admin/orders/${orderId}/status`, {
        order_status: newStatus,
        ...extraData,
      });
      silentFetchOrders();
      // Nếu đang xem chi tiết, cập nhật lại ngay
      if (detailOrder && detailOrder.order_id === orderId) {
        viewDetail(orderId);
      }
    } catch {
      await showAlert("Lỗi khi cập nhật trạng thái");
    }
  };

  const viewDetail = async (orderId: number) => {
    setLoadingDetail(true);
    try {
      const res = await api.get(`/api/admin/orders/${orderId}`);
      setDetailOrder(res.data.data);
    } catch {
      await showAlert("Lỗi khi lấy chi tiết đơn hàng");
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-dark dark:text-white">
            QUẢN LÝ ĐƠN HÀNG
          </h1>
          {orderStats.pending > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF8C00]/15 border border-[#FF8C00]/40 px-3 py-1 text-xs font-bold text-[#FF8C00]">
              <span className="h-2 w-2 rounded-full bg-[#FF8C00] animate-pulse" />
              {orderStats.pending} đơn chờ xác nhận
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => silentFetchOrders()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stroke bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-dark-3 dark:bg-gray-dark dark:text-gray-200 dark:hover:bg-dark-2 transition"
          >
            <span className={refreshing ? "inline-block animate-spin" : ""}>&#x21bb;</span>
            {refreshing ? "Đang đồng bộ..." : "Làm mới"}
          </button>
          <span className="text-sm text-gray-500">Tổng cộng: {total} đơn hàng</span>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Tổng đơn hàng</p>
          <p className="mt-2 text-2xl font-black text-dark dark:text-white">{(orderStats.total || total).toLocaleString("vi-VN")} đơn</p>
          <p className="mt-1 text-xs text-gray-400">Toàn bộ đơn hàng ghi nhận trên hệ thống</p>
        </div>
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Đã hoàn thành</p>
          <p className="mt-2 text-2xl font-black text-emerald-600">{orderStats.completed.toLocaleString("vi-VN")} đơn</p>
          <p className="mt-1 text-xs text-gray-400">Đơn hàng giao thành công & thanh toán xong</p>
        </div>
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Đang xử lý / Giao</p>
          <p className="mt-2 text-2xl font-black text-primary">{orderStats.processing.toLocaleString("vi-VN")} đơn</p>
          <p className="mt-1 text-xs text-gray-400">
            Chờ xác nhận: {orderStats.pending} • Đang nướng / giao: {Math.max(0, orderStats.processing - orderStats.pending)}
          </p>
        </div>
        <div className="rounded-2xl border border-stroke bg-white p-5 shadow-xs dark:border-dark-3 dark:bg-gray-dark">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Đã hủy</p>
          <p className="mt-2 text-2xl font-black text-amber-600">{orderStats.cancelled.toLocaleString("vi-VN")} đơn</p>
          <p className="mt-1 text-xs text-gray-400">Đơn hàng bị hủy bởi khách hoặc cửa hàng</p>
        </div>
      </div>

      {/* Filter */}
      <div className="mb-4 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          <button
            onClick={() => { setStatusFilter(""); setPage(1); }}
            className={`rounded-lg px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-medium transition ${!statusFilter ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-dark-2 dark:text-gray-300"}`}
          >
            Tất cả
          </button>
          {Object.entries(STATUS_LABELS).map(([key, label]) => (
            <button
              key={key}
              onClick={() => { setStatusFilter(key); setPage(1); }}
              className={`rounded-lg px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-medium transition flex items-center gap-1.5 ${statusFilter === key ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-dark-2 dark:text-gray-300"}`}
            >
              <span>{label}</span>
              {key === "pending" && orderStats.pending > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                    statusFilter === "pending"
                      ? "bg-white text-primary"
                      : "bg-[#FF8C00] text-white"
                  }`}
                >
                  {orderStats.pending}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Year / Month / Date Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              if (!e.target.value) setMonthFilter("");
              setDateFilter("");
              setPage(1);
            }}
            className="rounded-lg border border-stroke bg-white px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium outline-none dark:border-dark-3 dark:bg-gray-dark dark:text-white focus:border-primary"
          >
            <option value="">Tất cả năm (2023 – 2026)</option>
            {[2026, 2025, 2024, 2023].map((yr) => (
              <option key={yr} value={String(yr)}>
                Năm {yr}{yearCounts[yr] ? ` (${yearCounts[yr].toLocaleString("vi-VN")} đơn)` : ""}
              </option>
            ))}
          </select>

          {yearFilter && (
            <select
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setDateFilter("");
                setPage(1);
              }}
              className="rounded-lg border border-stroke bg-white px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium outline-none dark:border-dark-3 dark:bg-gray-dark dark:text-white focus:border-primary"
            >
              <option value="">Cả năm {yearFilter}</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={String(m)}>
                  Tháng {m}/{yearFilter}
                </option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              if (e.target.value) {
                setYearFilter("");
                setMonthFilter("");
              }
              setPage(1);
            }}
            className="rounded-lg border border-stroke bg-white px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium outline-none dark:border-dark-3 dark:bg-gray-dark dark:text-white focus:border-primary"
          />
          {(dateFilter || yearFilter || monthFilter) && (
            <button
              onClick={() => {
                setDateFilter("");
                setYearFilter("");
                setMonthFilter("");
                setPage(1);
              }}
              className="rounded-lg border border-stroke bg-gray-100 px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium hover:bg-gray-200 dark:border-dark-3 dark:bg-dark-2 dark:text-gray-300 transition"
            >
              Xóa lọc
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-stroke bg-white shadow-sm dark:border-dark-3 dark:bg-gray-dark">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs sm:text-sm">
            <thead className="bg-primary text-white">
              <tr className="border-b border-stroke dark:border-dark-3">
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Mã đơn
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Khách hàng
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Loại đơn
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Tổng tiền
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Thanh toán
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Trạng thái
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Ngày đặt
                </th>
                <th className="px-2.5 py-3 2xl:px-4 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                  Ngày nhận
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-gray-400">
                    <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-gray-400">
                    Không tìm thấy đơn hàng
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr
                    key={order.order_id}
                    className="border-b border-stroke last:border-0 dark:border-dark-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-2 transition"
                    onClick={() => viewDetail(order.order_id)}
                  >
                    <td className="px-2.5 py-3 2xl:px-4 font-semibold text-dark dark:text-white whitespace-nowrap">
                      #{order.order_id}
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 min-w-[140px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs sm:text-sm text-dark dark:text-white font-medium">
                          {order.customer_name || "N/A"}
                        </span>
                        {(order.completed_order_count || 0) >= 1 && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            Khách quen ({order.completed_order_count})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {order.customer_phone || ""}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 text-xs whitespace-nowrap">
                      {ORDER_TYPE_LABELS[order.order_type] || order.order_type || "delivery"}
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 font-semibold text-dark dark:text-white whitespace-nowrap">
                      <div>{(order.total_order || 0).toLocaleString()} đ</div>
                      {order.order_status === "pending" && order.payment_method === "cod" && (order.total_order || 0) >= 500000 && (
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          Đơn giá trị cao
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 text-xs min-w-[145px]">
                      <div className="leading-snug">{PAYMENT_LABELS[order.payment_method] || order.payment_method || "N/A"}</div>
                      <div className="mt-0.5">
                        {order.payment_status === "paid" ? (
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            Đã thanh toán
                          </span>
                        ) : order.payment_method === "vietqr" ? (
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            Chờ quét QR
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-gray-400">
                            Thu khi giao
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 whitespace-nowrap">
                      {renderStatusBadge(order.order_status, order.order_type)}
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 text-xs text-gray-500 whitespace-nowrap tabular-nums">
                      {order.created_at ? dayjs(order.created_at).format("DD/MM/YYYY HH:mm") : "N/A"}
                    </td>
                    <td className="px-2.5 py-3 2xl:px-4 text-xs text-gray-500 font-medium whitespace-nowrap tabular-nums">
                      {order.pickup_time
                        ? dayjs(order.pickup_time).format("DD/MM/YYYY HH:mm")
                        : order.estimated_delivery_time
                          ? dayjs(order.estimated_delivery_time).format("DD/MM/YYYY HH:mm")
                          : "Chưa xác định"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stroke px-4 py-3.5 sm:px-6 dark:border-dark-3">
            <span className="text-sm text-gray-500">
              Trang {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50 dark:border-dark-3"
              >
                Trước
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50 dark:border-dark-3"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {detailOrder && (
        <OrderDetailModal
          order={detailOrder}
          onClose={() => setDetailOrder(null)}
          onUpdateStatus={updateStatus}
        />
      )}
    </div>
  );
}
