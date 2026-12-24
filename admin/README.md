# Pizza Genie — Website Quản trị (Admin)

Phân hệ giao diện quản trị cửa hàng Pizza trực tuyến, xây dựng trên **Next.js 16**, **React 19**, **TypeScript**, **Tailwind CSS 4** và **ApexCharts**.

## Chức năng chính
- Bảng điều khiển thống kê doanh thu, đơn hàng, so sánh sản lượng đa năm và sản lượng tiêu thụ từng món lẻ.
- Điều phối và cập nhật tiến độ đơn hàng 5 bước kèm gửi email tự động; hỗ trợ nhắn tin trực tuyến với khách hàng và quản lý đánh giá.
- Quản lý toàn bộ thực đơn (danh mục, món ăn, kích thước, đế bánh, topping, gói Combo), chi nhánh, mã giảm giá, khách hàng và chính sách cửa hàng.
- Khai phá luật kết hợp Apriori (`Support`, `Confidence`, `Lift > 1`, xếp hạng `S_rule`), phê duyệt cặp món ăn kèm và xem đề xuất tạo gói Combo ưu đãi mới.

## Khởi chạy cục bộ
1. Sao chép `.env.example` thành `.env.local` (nếu cần thay đổi địa chỉ API Backend).
2. Cài đặt gói phụ thuộc và chạy phát triển:
   ```bash
   npm install
   npm run dev
   ```
3. Truy cập trang quản trị tại `http://localhost:3001`.
