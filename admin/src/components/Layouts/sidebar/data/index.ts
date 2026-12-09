// Sidebar menu data — các mục quản lý Pizza&PastaInn
import * as Icons from "../icons";

export const NAV_DATA = [
  {
    label: "TỔNG QUAN",
    items: [
      {
        title: "Bảng điều khiển",
        icon: Icons.HomeIcon,
        items: [
          {
            title: "Phân tích",
            url: "/",
          },
          {
            title: "Thống kê món lẻ",
            url: "/dish-sales",
          },
        ],
      },
    ],
  },
  {
    label: "QUẢN LÝ",
    items: [
      {
        title: "Đơn hàng",
        url: "/orders",
        icon: Icons.Table,
        items: [],
      },
      {
        title: "Thực đơn",
        icon: Icons.Alphabet,
        items: [
          {
            title: "Danh mục",
            url: "/menu/categories",
          },
          {
            title: "Món ăn",
            url: "/menu/dishes",
          },
          {
            title: "Combo",
            url: "/combos",
          },
          {
            title: "Kích thước",
            url: "/menu/sizes",
          },
          {
            title: "Đế bánh",
            url: "/menu/crusts",
          },
          {
            title: "Topping",
            url: "/menu/toppings",
          },
        ],
      },

      {
        title: "Chi nhánh",
        url: "/stores",
        icon: Icons.HomeIcon,
        items: [],
      },
      {
        title: "Khách hàng",
        url: "/customers",
        icon: Icons.User,
        items: [],
      },
      {
        title: "Mã giảm giá",
        url: "/vouchers",
        icon: Icons.TicketIcon,
        items: [],
      },
      {
        title: "Đánh giá",
        url: "/reviews",
        icon: Icons.StarIcon,
        items: [],
      },
    ],
  },
  {
    label: "HỖ TRỢ",
    items: [
      {
        title: "Tin nhắn",
        url: "/messages",
        icon: Icons.ChatIcon,
        items: [],
      },
    ],
  },
  {
    label: "GỢI Ý MÓN ĂN",
    items: [
      {
        title: "Gợi ý và kết hợp món ăn",
        url: "/dish-pairings",
        icon: Icons.FourCircle,
        items: [],
      },
    ],
  },
  {
    label: "KHÁC",
    items: [
      {
        title: "Chính sách",
        url: "/policies",
        icon: Icons.Alphabet,
        items: [],
      },
      {
        title: "Cài đặt",
        url: "/pages/settings",
        icon: Icons.Alphabet,
        items: [],
      },
    ],
  },
];
