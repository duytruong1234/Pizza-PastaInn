# Pizza Genie — Website Khách hàng (Frontend)

Phân hệ giao diện đặt Pizza trực tuyến dành cho khách hàng, xây dựng trên **Next.js 16**, **React 19**, **TypeScript**, **Tailwind CSS 4** và **Zustand**.

## Chức năng chính
- Duyệt thực đơn đa danh mục, lọc nhanh món chay / món mặn, tùy biến cỡ bánh, loại đế, topping và ghép Pizza Nửa-Nửa.
- Khảo sát 6 câu hỏi khẩu vị và lọc dị ứng hai tầng (loại trừ 10 nhóm nguyên liệu dị ứng), gợi ý món tương tự (Jaccard) và món ăn kèm (Apriori).
- Giỏ hàng tích hợp gợi ý nâng cấp gói Combo tiết kiệm, định tuyến chi nhánh gần nhất qua OSRM, áp dụng mã giảm giá.
- Thanh toán tiền mặt (COD) hoặc chuyển khoản VietQR đối soát tự động qua SePay Webhook, theo dõi tiến độ đơn hàng 5 bước (Pizza Tracker), đánh giá món và nhắn tin hỗ trợ trực tuyến.

## Khởi chạy cục bộ
1. Sao chép `.env.example` thành `.env.local` (nếu cần thay đổi địa chỉ API Backend).
2. Cài đặt gói phụ thuộc và chạy phát triển:
   ```bash
   npm install
   npm run dev
   ```
3. Truy cập ứng dụng tại `http://localhost:3000`.
