import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import prisma from '../src/lib/prisma';
import { DailyDishSaleService } from '../src/services/dailyDishSaleService';
import { BasketAnalysisService } from '../src/services/basketAnalysisService';
import { VoucherService } from '../src/services/voucherService';

const API_PUBLIC_BASE = process.env.PUBLIC_BACKEND_URL || 'http://localhost:4000';
const SEED_EMAIL_SUFFIX = '@khachhang.pizzapastainn.vn';
const SIMULATED_EMAIL_TAG = 'lichsu.banhang@pizzapastainn.vn';
const EXCLUDED_DISH_IDS = new Set<number>([62, 63, 64, 65]);

interface SeedCustomerSpec {
  username: string;
  email: string;
  phone: string;
  diet: 'man' | 'chay';
  targetOrderCount: number;
  addresses: Array<{
    address_line: string;
    lat: number;
    lng: number;
    store_id: number;
    distance_m: number;
    shipping_fee: number;
  }>;
}

const CUSTOMER_SPECS: SeedCustomerSpec[] = [
  {
    username: 'Vũ Đức Anh',
    email: `vuducanh${SEED_EMAIL_SUFFIX}`,
    phone: '0974512890',
    diet: 'man',
    targetOrderCount: 24,
    addresses: [
      {
        address_line: '128 Nguyễn Đức Cảnh, Phường Tân Phong, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7254,
        lng: 106.7089,
        store_id: 1,
        distance_m: 950,
        shipping_fee: 20000,
      },
      {
        address_line: 'Tòa nhà Phú Mỹ Hưng Tower, 8 Hoàng Văn Thái, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7295,
        lng: 106.7218,
        store_id: 1,
        distance_m: 1450,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Phạm Khánh Linh',
    email: `phamkhanhlinh${SEED_EMAIL_SUFFIX}`,
    phone: '0938765412',
    diet: 'man',
    targetOrderCount: 22,
    addresses: [
      {
        address_line: '45 Nguyễn Tri Phương, Phường 6, Quận 5, TP. Hồ Chí Minh',
        lat: 10.7548,
        lng: 106.6698,
        store_id: 2,
        distance_m: 850,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Đặng Ngọc Mai',
    email: `dangngocmai${SEED_EMAIL_SUFFIX}`,
    phone: '0909334812',
    diet: 'chay',
    targetOrderCount: 18,
    addresses: [
      {
        address_line: '214 Trần Hưng Đạo, Phường Nguyễn Cư Trinh, Quận 1, TP. Hồ Chí Minh',
        lat: 10.7612,
        lng: 106.6885,
        store_id: 2,
        distance_m: 2100,
        shipping_fee: 25000,
      },
    ],
  },
  {
    username: 'Ngô Gia Bảo',
    email: `ngogiabao${SEED_EMAIL_SUFFIX}`,
    phone: '0943218765',
    diet: 'man',
    targetOrderCount: 22,
    addresses: [
      {
        address_line: '86 Lê Văn Lương, Phường Tân Hưng, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7368,
        lng: 106.7014,
        store_id: 1,
        distance_m: 1600,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Lý Quốc Khánh',
    email: `lyquockhanh${SEED_EMAIL_SUFFIX}`,
    phone: '0908761234',
    diet: 'man',
    targetOrderCount: 20,
    addresses: [
      {
        address_line: '192 Hùng Vương, Phường 12, Quận 5, TP. Hồ Chí Minh',
        lat: 10.7559,
        lng: 106.6632,
        store_id: 2,
        distance_m: 1500,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Trần Thu Hà',
    email: `tranthuha${SEED_EMAIL_SUFFIX}`,
    phone: '0918456231',
    diet: 'man',
    targetOrderCount: 19,
    addresses: [
      {
        address_line: '310 Nguyễn Thị Thập, Phường Tân Quy, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7392,
        lng: 106.7164,
        store_id: 1,
        distance_m: 1750,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Nguyễn Minh Tuấn',
    email: `nguyenminhtuan${SEED_EMAIL_SUFFIX}`,
    phone: '0903124568',
    diet: 'man',
    targetOrderCount: 21,
    addresses: [
      {
        address_line: '58 Võ Văn Tần, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh',
        lat: 10.7762,
        lng: 106.6904,
        store_id: 2,
        distance_m: 3400,
        shipping_fee: 25000,
      },
    ],
  },
  {
    username: 'Hoàng Thanh Trúc',
    email: `hoangthanhtruc${SEED_EMAIL_SUFFIX}`,
    phone: '0965432198',
    diet: 'man',
    targetOrderCount: 18,
    addresses: [
      {
        address_line: '15 Đường số 10, Khu dân cư Him Lam, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7428,
        lng: 106.6975,
        store_id: 1,
        distance_m: 2250,
        shipping_fee: 25000,
      },
    ],
  },
  {
    username: 'Bùi Quang Huy',
    email: `buiquanghuy${SEED_EMAIL_SUFFIX}`,
    phone: '0912887643',
    diet: 'man',
    targetOrderCount: 18,
    addresses: [
      {
        address_line: '104 Bến Vân Đồn, Phường 9, Quận 4, TP. Hồ Chí Minh',
        lat: 10.7625,
        lng: 106.6992,
        store_id: 2,
        distance_m: 3100,
        shipping_fee: 25000,
      },
    ],
  },
  {
    username: 'Lê Hoàng Nam',
    email: `lehoangnam${SEED_EMAIL_SUFFIX}`,
    phone: '0987234119',
    diet: 'man',
    targetOrderCount: 17,
    addresses: [
      {
        address_line: '275 Sư Vạn Hạnh, Phường 10, Quận 10, TP. Hồ Chí Minh',
        lat: 10.7705,
        lng: 106.6704,
        store_id: 2,
        distance_m: 2400,
        shipping_fee: 25000,
      },
    ],
  },
  {
    username: 'Phan Thanh Tâm',
    email: `phanthanhtam${SEED_EMAIL_SUFFIX}`,
    phone: '0978123904',
    diet: 'chay',
    targetOrderCount: 15,
    addresses: [
      {
        address_line: '62 Nguyễn Văn Cừ, Phường Cầu Kho, Quận 1, TP. Hồ Chí Minh',
        lat: 10.7586,
        lng: 106.6842,
        store_id: 2,
        distance_m: 1350,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Đỗ Phương Thảo',
    email: `dophuongthao${SEED_EMAIL_SUFFIX}`,
    phone: '0932145698',
    diet: 'man',
    targetOrderCount: 16,
    addresses: [
      {
        address_line: '79 Tôn Dật Tiên, Phường Tân Phú, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7248,
        lng: 106.7185,
        store_id: 1,
        distance_m: 1100,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Võ Minh Khôi',
    email: `vominhkhoi${SEED_EMAIL_SUFFIX}`,
    phone: '0907612489',
    diet: 'man',
    targetOrderCount: 16,
    addresses: [
      {
        address_line: '412 Phạm Hùng, Phường 5, Quận 8, TP. Hồ Chí Minh',
        lat: 10.7398,
        lng: 106.6689,
        store_id: 2,
        distance_m: 1850,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Lâm Bảo Ngọc',
    email: `lambaongoc${SEED_EMAIL_SUFFIX}`,
    phone: '0934821567',
    diet: 'chay',
    targetOrderCount: 13,
    addresses: [
      {
        address_line: '19 Hà Huy Tập, Khu Nam Thiên, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7269,
        lng: 106.7062,
        store_id: 1,
        distance_m: 700,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Huỳnh Gia Hân',
    email: `huynhgiahan${SEED_EMAIL_SUFFIX}`,
    phone: '0983541209',
    diet: 'man',
    targetOrderCount: 15,
    addresses: [
      {
        address_line: '140 Châu Văn Liêm, Phường 11, Quận 5, TP. Hồ Chí Minh',
        lat: 10.7519,
        lng: 106.6608,
        store_id: 2,
        distance_m: 1700,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Trịnh Tuấn Kiệt',
    email: `trinhtuankiet${SEED_EMAIL_SUFFIX}`,
    phone: '0916723845',
    diet: 'man',
    targetOrderCount: 14,
    addresses: [
      {
        address_line: '925 Lê Văn Lương, Xã Phước Kiển, Huyện Nhà Bè, TP. Hồ Chí Minh',
        lat: 10.7115,
        lng: 106.7042,
        store_id: 1,
        distance_m: 2600,
        shipping_fee: 25000,
      },
    ],
  },
  {
    username: 'Đinh Thảo Vy',
    email: `dinhthaovy${SEED_EMAIL_SUFFIX}`,
    phone: '0904582136',
    diet: 'man',
    targetOrderCount: 10,
    addresses: [
      {
        address_line: '33 Nguyễn Hữu Thọ, Phường Tân Hưng, Quận 7, TP. Hồ Chí Minh',
        lat: 10.7341,
        lng: 106.7019,
        store_id: 1,
        distance_m: 1300,
        shipping_fee: 20000,
      },
    ],
  },
  {
    username: 'Cao Minh Quân',
    email: `caominhquan${SEED_EMAIL_SUFFIX}`,
    phone: '0939184725',
    diet: 'man',
    targetOrderCount: 8,
    addresses: [
      {
        address_line: '88 An Dương Vương, Phường 9, Quận 5, TP. Hồ Chí Minh',
        lat: 10.7568,
        lng: 106.6731,
        store_id: 2,
        distance_m: 900,
        shipping_fee: 20000,
      },
    ],
  },
];

function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function checkUploadExists(relPath: string | null | undefined): boolean {
  if (!relPath || !relPath.startsWith('/uploads/')) return false;
  const fullPath = path.join(__dirname, '..', relPath.replace(/^\//, ''));
  return fs.existsSync(fullPath);
}

function buildComment5Star(idx: number, dishNames: string[], categories: string[]): string {
  const mainDish = dishNames[0] || 'món chính';
  const secondDish = dishNames[1];
  const isCombo = categories.some((c) => c === 'Combo');
  const hasPizza = categories.some((c) => c.toLowerCase().includes('pizza'));
  const hasPasta = categories.some((c) => c.toLowerCase().includes('spaghetti'));
  const hasGratin = categories.some(
    (c) => c.toLowerCase().includes('gratin') || c.toLowerCase().includes('risotto')
  );

  if (isCombo) {
    const comboTemplates = [
      `Đặt gói ${mainDish}${secondDish ? ` kèm thêm ${secondDish}` : ''} cho gia đình ăn tối rất tiết kiệm. Các món trong gói đều nóng hổi, đế bánh giòn xốp và giao hàng đúng giờ hẹn.`,
      `Phần ${mainDish} khẩu phần đầy đặn cho nhóm 3-4 người ăn no nê. Pizza nướng thơm phô mai, mì Ý và món khai vị nêm nếm hài hòa, đóng gói chỉn chu.`,
      `Lần thứ ba gọi ${mainDish} ở Pizza & Pasta Inn, chất lượng các món trong combo giữ rất đồng đều. Bánh mì bơ tỏi giòn thơm, nước uống ướp lạnh mát.`,
    ];
    return comboTemplates[idx % comboTemplates.length];
  }

  const templates = [
    secondDish
      ? `Đặt ${mainDish} kèm ${secondDish} cho bữa tối gia đình, giao đến nơi bánh vẫn còn nóng hổi. Đế nướng giòn vừa tới, nhân đầy đặn và vị phô mai rất thơm béo.`
      : `Món ${mainDish} làm rất chỉn chu, hương vị đậm đà đúng kiểu nhà hàng Ý. Đóng gói cẩn thận, giao hàng đúng giờ hẹn nên cả nhà rất ưng ý.`,
    hasPizza
      ? `Đế bánh của ${mainDish} giòn xốp, viền không bị khô cứng, phô mai kéo sợi thơm lừng. Đặt trực tuyến nhiều lần ở Pizza & Pasta Inn nhưng lần nào chất lượng cũng đồng đều.`
      : `Phần ${mainDish} nóng sốt, nêm nếm vừa miệng, không bị ngấy dầu. Khẩu phần đầy đặn, ăn no và trình bày hộp mang về rất sạch sẽ.`,
    hasPasta
      ? `Sợi mì của ${mainDish} luộc chín tới giữ được độ dai, sốt áo đều và thơm mùi thảo mộc. Giao hàng nhanh nên khi mở hộp ra mì vẫn nóng và không hề bị trương.`
      : secondDish
        ? `Kết hợp ${mainDish} với ${secondDish} ăn rất hợp vị, món khai vị giòn ngon còn món chính đậm đà. Nhân viên xác nhận đơn nhanh và giao sớm hơn dự kiến 10 phút.`
        : `${mainDish} có nguyên liệu tươi, sốt béo thơm nhưng ăn không ngán. Hộp đựng chắc chắn, có kèm đầy đủ tương ớt, tương cà và giấy ăn.`,
    hasGratin
      ? `Lớp phô mai đút lò trên bề mặt ${mainDish} cháy cạnh nhẹ cực kỳ bắt mắt, bên trong mềm quyện sốt kem béo ngậy. Rất đáng thử cho ai thích món đút lò kiểu Âu.`
      : `Chất lượng món ${mainDish} vượt mong đợi so với mức giá. Nhân bánh tươi ngon, vị sốt hài hòa, nhân viên giao hàng lịch sự và giữ hộp ngay ngắn.`,
    secondDish
      ? `Nhóm mình gọi ${mainDish} và ${secondDish} ăn trưa ở văn phòng, ai cũng khen ngon. Món ăn giữ nhiệt tốt, phần nhân nhiều, chắc chắn sẽ tiếp tục ủng hộ quán.`
      : `Đã thử nhiều vị tại quán và ${mainDish} hiện là món quen thuộc của mình. Hương vị ổn định, nguyên liệu tươi rõ rệt, đặt trên web thao tác nhanh và dễ theo dõi đơn.`,
    `Giao hàng từ chi nhánh gần nhà nên khoảng 30 phút là nhận được. ${mainDish}${secondDish ? ` cùng ${secondDish}` : ''} còn nóng nguyên, mùi thơm hấp dẫn ngay từ lúc mở hộp.`,
  ];

  return templates[idx % templates.length];
}

function buildComment4Star(idx: number, dishNames: string[]): string {
  const mainDish = dishNames[0] || 'món chính';
  const secondDish = dishNames[1];
  const templates = [
    `${mainDish}${secondDish ? ` và ${secondDish}` : ''} hương vị rất ổn, nguyên liệu tươi và nêm nếm vừa vặn. Đặt vào khung giờ tối cuối tuần nên đợi giao hơi lâu một chút nhưng món vẫn còn ấm.`,
    `Phần ${mainDish} ngon, phô mai nhiều và thơm. Theo khẩu vị cá nhân mình thích sốt đậm vị hơn một chút nữa, bù lại đóng gói rất sạch sẽ và đầy đủ gia vị kèm theo.`,
    secondDish
      ? `Món ${mainDish} rất ngon, còn ${secondDish} ở mức khá ổn. Tổng thể bữa ăn chất lượng, mức giá hợp lý khi đặt chung cho 2-3 người.`
      : `Chất lượng ${mainDish} tốt, khẩu phần nhiều hơn mình nghĩ. Nếu quán có thêm tùy chọn ghi chú cắt nhỏ sẵn trên hộp thì sẽ trọn vẹn 5 sao.`,
    `Đặt giao buổi trưa trời hơi mưa nhẹ nên giao tới trễ khoảng 10 phút, tuy nhiên ${mainDish} bên trong bọc giữ nhiệt kỹ nên ăn vẫn ngon miệng.`,
  ];
  return templates[idx % templates.length];
}

function buildComment3Star(idx: number, dishNames: string[]): string {
  const mainDish = dishNames[0] || 'món ăn';
  const templates = [
    `Hương vị ${mainDish} ăn ổn nhưng hôm nay giao tới nơi hơi nguội hơn mọi khi nên phô mai không còn kéo sợi nhiều. Mong quán cải thiện khâu giữ nhiệt khi giao xa.`,
    `Món ${mainDish} nguyên liệu tươi nhưng phần sốt hôm nay hơi đậm vị mặn so với khẩu vị gia đình mình. Giao hàng đúng giờ, đóng gói lịch sự.`,
    `Đơn giao vào giờ cao điểm tối thứ Bảy nên chờ hơn 45 phút mới nhận được ${mainDish}. Đồ ăn vẫn ổn nhưng hy vọng quán điều phối nhanh hơn vào cuối tuần.`,
  ];
  return templates[idx % templates.length];
}

function buildComment2Star(idx: number, dishNames: string[]): string {
  const mainDish = dishNames[0] || 'món ăn';
  const templates = [
    `Hôm nay đặt ${mainDish} nhưng giao thiếu gói tương ớt và lá thơm đi kèm, bánh tới nơi chỉ còn hơi ấm nhẹ. Mong cửa hàng kiểm tra kỹ đơn trước khi giao.`,
    `Thời gian giao đơn khá trễ so với dự kiến hiển thị trên hệ thống khiến bữa trưa của mình bị ảnh hưởng, dù vị món ${mainDish} vẫn tạm ổn.`,
  ];
  return templates[idx % templates.length];
}

const SHOP_REPLIES_POSITIVE = [
  'Pizza & Pasta Inn chân thành cảm ơn bạn đã tin tưởng và dành lời khen cho món ăn của quán. Hẹn sớm được phục vụ bạn trong những bữa ăn tiếp theo!',
  'Cảm ơn bạn đã chia sẻ trải nghiệm chi tiết. Đội ngũ bếp rất vui khi biết món ăn hợp khẩu vị gia đình bạn. Chúc bạn luôn nhiều niềm vui!',
  'Dạ cảm ơn bạn rất nhiều vì đã ủng hộ Pizza & Pasta Inn. Quán sẽ luôn giữ vững chất lượng nguyên liệu và độ nóng sốt trên từng đơn hàng.',
  'Cảm ơn phản hồi tích cực từ bạn. Rất mong tiếp tục được đồng hành cùng những bữa trưa, bữa tối ngon miệng của bạn và người thân.',
  'Pizza & Pasta Inn rất vui khi bạn hài lòng với hương vị món ăn và tốc độ giao hàng. Cảm ơn bạn đã dành thời gian đánh giá cho quán!',
];

const SHOP_REPLIES_4STAR = [
  'Cảm ơn bạn đã đánh giá và góp ý chân thành. Khung giờ cao điểm cuối tuần lượng đơn tăng cao nên quán xin ghi nhận để tối ưu khâu điều phối giao nhanh hơn ở lần tới.',
  'Dạ Pizza & Pasta Inn cảm ơn phản hồi của bạn. Lần đặt tiếp theo bạn có thể ghi chú mức độ cay hoặc đậm vị ở phần ghi chú món để bếp điều chỉnh chuẩn khẩu vị nhất.',
];

const SHOP_REPLIES_CONSTRUCTIVE = [
  'Pizza & Pasta Inn thành thật xin lỗi bạn vì trải nghiệm chưa trọn vẹn trong đơn hàng này. Quán đã làm việc lại với bộ phận đóng gói và giao nhận để kiểm soát kỹ lưỡng hơn. Rất mong có cơ hội phục vụ bạn tốt hơn ở lần tới.',
  'Dạ cửa hàng rất tiếc về sự bất tiện bạn gặp phải và xin tiếp thu toàn bộ góp ý để chấn chỉnh quy trình kiểm đơn trước khi xuất bếp. Cảm ơn bạn đã phản hồi giúp quán hoàn thiện hơn.',
];

async function deleteOrdersSafely(orderIds: number[]) {
  if (orderIds.length === 0) return;
  const idList = orderIds.map((id) => Number(id)).filter((id) => id > 0);
  if (idList.length === 0) return;

  const CHUNK = 2000;
  for (let i = 0; i < idList.length; i += CHUNK) {
    const slice = idList.slice(i, i + CHUNK);
    const inClause = slice.join(',');

    // Xóa giao dịch mô phỏng gắn với các đơn này (không đụng tới giao dịch thật id = 1, 2)
    await prisma.$executeRawUnsafe(`
      DELETE FROM tb_transactions
      WHERE order_id IN (${inClause})
        AND id NOT IN (1, 2)
    `);

    // Xóa đánh giá gắn với các đơn này (trừ đánh giá thật review_id = 1, 2)
    await prisma.$executeRawUnsafe(`
      DELETE FROM shop_reviews
      WHERE order_id IN (${inClause})
        AND review_id NOT IN (1, 2)
    `);

    // Tách riêng từng lệnh DELETE theo từng cột khóa ngoại để PostgreSQL dùng Index/Hash Join thay vì OR scan
    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_toppings
      WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id IN (${inClause}))
    `);
    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_toppings
      WHERE order_item_combo_id IN (
        SELECT oic.order_item_combo_id
        FROM order_item_combos oic
        JOIN order_items oi ON oi.order_item_id = oic.order_item_id
        WHERE oi.order_id IN (${inClause})
      )
    `);
    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_toppings
      WHERE order_item_half_id IN (
        SELECT oih.order_item_half_id
        FROM order_item_half oih
        JOIN order_items oi ON oi.order_item_id = oih.order_item_id
        WHERE oi.order_id IN (${inClause})
      )
    `);
    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_toppings
      WHERE order_item_half_id IN (
        SELECT oih.order_item_half_id
        FROM order_item_half oih
        JOIN order_item_combos oic ON oic.order_item_combo_id = oih.order_item_combo_id
        JOIN order_items oi ON oi.order_item_id = oic.order_item_id
        WHERE oi.order_id IN (${inClause})
      )
    `);

    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_half
      WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id IN (${inClause}))
    `);
    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_half
      WHERE order_item_combo_id IN (
        SELECT oic.order_item_combo_id
        FROM order_item_combos oic
        JOIN order_items oi ON oi.order_item_id = oic.order_item_id
        WHERE oi.order_id IN (${inClause})
      )
    `);

    await prisma.$executeRawUnsafe(`
      DELETE FROM order_item_combos
      WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id IN (${inClause}))
    `);

    await prisma.$executeRawUnsafe(`
      DELETE FROM order_items
      WHERE order_id IN (${inClause})
    `);

    await prisma.$executeRawUnsafe(`
      DELETE FROM orders
      WHERE order_id IN (${inClause})
    `);
  }
}

async function syncAllSerialSequences() {
  const pairs: Array<[string, string]> = [
    ['users', 'user_id'],
    ['user_address', 'user_address_id'],
    ['orders', 'order_id'],
    ['order_items', 'order_item_id'],
    ['order_item_combos', 'order_item_combo_id'],
    ['order_item_half', 'order_item_half_id'],
    ['order_item_toppings', 'order_item_topping_id'],
    ['shop_reviews', 'review_id'],
    ['review_item_ratings', 'id'],
    ['dish_pairings', 'pairing_id'],
    ['daily_dish_sale', 'daily_dish_sale_id'],
    ['tb_transactions', 'id'],
  ];

  for (const [table, pk] of pairs) {
    await prisma.$executeRawUnsafe(`
      SELECT setval(
        pg_get_serial_sequence('${table}', '${pk}'),
        COALESCE((SELECT MAX(${pk}) FROM ${table}), 1),
        true
      );
    `);
  }
}

async function main() {
  const NOW_UTC = new Date();
  console.log(`=== DONG BO HOA TOAN DIEN DU LIEU HE THONG (${NOW_UTC.toISOString()}) ===`);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);
  `);

  // ---------------------------------------------------------------------------
  // BUOC 1: Lam sach du lieu rac test & chuan hoa don hang / cua hang that
  // ---------------------------------------------------------------------------
  console.log('1. Lam sach du lieu test E2E va chuan hoa don hang / chi nhanh that...');

  // Xoa don rac E2E (order_id = 16 hoac email test_e2e@example.com)
  const junkE2eOrders = await prisma.order.findMany({
    where: {
      OR: [{ order_id: 16 }, { customer_email: 'test_e2e@example.com' }],
    },
    select: { order_id: true, user_address_id: true },
  });
  const junkAddrIds = junkE2eOrders
    .map((o) => o.user_address_id)
    .filter((id): id is number => id != null);
  await deleteOrdersSafely(junkE2eOrders.map((o) => o.order_id));

  if (junkAddrIds.length > 0) {
    await prisma.userAddress.deleteMany({
      where: {
        user_address_id: { in: junkAddrIds },
        user_id: null,
        orders: { none: {} },
      },
    });
  }

  // Chuan hoa trang thai thanh toan va ten khach tren cac don hang that (order_id < 1000)
  await prisma.order.updateMany({
    where: {
      order_id: { lt: 1000 },
      order_status: 'completed',
      payment_status: 'pending',
    },
    data: { payment_status: 'paid' },
  });

  await prisma.order.updateMany({
    where: { order_id: 5 },
    data: { customer_name: 'Nguyễn Duy Trường', customer_phone: '0944368230' },
  });
  await prisma.order.updateMany({
    where: { order_id: 9 },
    data: { customer_name: 'Nguyễn Thanh Nhân' },
  });
  await prisma.order.updateMany({
    where: { order_id: 4 },
    data: { customer_name: 'Nguyễn Tú Cầu' },
  });

  // Bo sung moc thoi gian xu ly cho cac don that da completed nhung thieu confirmed_at / preparing_at
  const earlyRealOrders = await prisma.order.findMany({
    where: { order_id: { lt: 1000 }, order_status: 'completed' },
  });
  for (const ro of earlyRealOrders) {
    if (!ro.created_at) continue;
    const baseMs = ro.created_at.getTime();
    const compMs = ro.completed_at ? ro.completed_at.getTime() : baseMs + 36 * 60 * 1000;
    const span = Math.max(10 * 60 * 1000, compMs - baseMs);
    await prisma.order.update({
      where: { order_id: ro.order_id },
      data: {
        confirmed_at: ro.confirmed_at || new Date(baseMs + Math.round(span * 0.1)),
        preparing_at: ro.preparing_at || new Date(baseMs + Math.round(span * 0.25)),
        shipped_at:
          ro.order_type === 'pickup'
            ? ro.shipped_at
            : ro.shipped_at || new Date(baseMs + Math.round(span * 0.6)),
        arrived_at:
          ro.order_type === 'pickup'
            ? ro.arrived_at
            : ro.arrived_at || new Date(baseMs + Math.round(span * 0.88)),
        completed_at: ro.completed_at || new Date(compMs),
        store_id: ro.store_id || 1,
      },
    });
  }

  // Cap nhat ten 2 chi nhanh ro rang, dong nhat thuong hieu Pizza & Pasta Inn
  await prisma.store.updateMany({
    where: { store_id: 1 },
    data: { store_name: 'Pizza & Pasta Inn - Phú Mỹ Hưng' },
  });
  await prisma.store.updateMany({
    where: { store_id: 2 },
    data: { store_name: 'Pizza & Pasta Inn - An Đông' },
  });

  // Xoa tai khoan guest rong du thua khong co bat ky don hang / danh gia / phong chat nao
  await prisma.user.deleteMany({
    where: {
      is_guest: true,
      orders: { none: {} },
      reviews: { none: {} },
      cart: { none: {} },
      chat_rooms: { none: {} },
      addresses: { none: {} },
    },
  });

  // ---------------------------------------------------------------------------
  // BUOC 2: Xoa sach du lieu seed cu (@khachhang & lichsu.banhang) de chay idempotent
  // ---------------------------------------------------------------------------
  console.log('2. Don dep du lieu seed cu de tai tao dong bo 100%...');

  // Dam bao cac chi muc tang toc truy van don hang / chi tiet don hang luon ton tai
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);
  `);

  const existingSeededUsers = await prisma.user.findMany({
    where: { email: { endsWith: SEED_EMAIL_SUFFIX } },
    select: { user_id: true },
  });
  const oldSeededUserIds = existingSeededUsers.map((u) => u.user_id);

  await prisma.$executeRawUnsafe(`DELETE FROM tb_transactions WHERE code LIKE 'SEED_TX_%'`);

  if (oldSeededUserIds.length > 0) {
    await prisma.shopReview.deleteMany({
      where: { user_id: { in: oldSeededUserIds } },
    });
  }

  // Xoa sieu toc toan bo don mo phong khach vang lai bang Hash Join truc tiep
  await prisma.$executeRawUnsafe(
    `DELETE FROM order_items USING orders WHERE order_items.order_id = orders.order_id AND orders.customer_email = $1`,
    SIMULATED_EMAIL_TAG
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM orders WHERE customer_email = $1`,
    SIMULATED_EMAIL_TAG
  );

  const oldSeedOrders = await prisma.order.findMany({
    where: {
      OR: [
        ...(oldSeededUserIds.length > 0 ? [{ user_id: { in: oldSeededUserIds } }] : []),
        { customer_email: { endsWith: SEED_EMAIL_SUFFIX } },
      ],
    },
    select: { order_id: true },
  });
  await deleteOrdersSafely(oldSeedOrders.map((o) => o.order_id));

  if (oldSeededUserIds.length > 0) {
    await prisma.userAddress.deleteMany({
      where: { user_id: { in: oldSeededUserIds }, orders: { none: {} } },
    });
  }

  await syncAllSerialSequences();

  // ---------------------------------------------------------------------------
  // BUOC 3: Khoi tao 18 khach hang dang ky + so dia chi giao hang TP.HCM
  // ---------------------------------------------------------------------------
  console.log('3. Khoi tao 18 tai khoan khach hang & dia chi giao hang thuc te...');

  const defaultPasswordHash = await bcrypt.hash('Customer@123', 10);
  const seededCustomers: Array<
    SeedCustomerSpec & {
      user_id: number;
      addressRows: Array<{
        user_address_id: number;
        address_line: string;
        lat: number;
        lng: number;
        store_id: number;
        distance_m: number;
        shipping_fee: number;
      }>;
    }
  > = [];

  for (let i = 0; i < CUSTOMER_SPECS.length; i++) {
    const spec = CUSTOMER_SPECS[i];
    const createdAccountTime = new Date(Date.UTC(2024, 11, 10 + i, 9, 15, 0));
    let user = await prisma.user.findFirst({ where: { email: spec.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          username: spec.username,
          email: spec.email,
          phone: spec.phone,
          password: defaultPasswordHash,
          role: 'customer',
          user_status: true,
          is_guest: false,
          auth_provider: 'local',
          created_at: createdAccountTime,
        },
      });
    } else {
      user = await prisma.user.update({
        where: { user_id: user.user_id },
        data: {
          username: spec.username,
          phone: spec.phone,
          role: 'customer',
          user_status: true,
          is_guest: false,
        },
      });
    }

    const addressRows: Array<{
      user_address_id: number;
      address_line: string;
      lat: number;
      lng: number;
      store_id: number;
      distance_m: number;
      shipping_fee: number;
    }> = [];

    for (let aIdx = 0; aIdx < spec.addresses.length; aIdx++) {
      const aSpec = spec.addresses[aIdx];
      const createdAddr = await prisma.userAddress.create({
        data: {
          user_id: user.user_id,
          address_line: aSpec.address_line,
          is_default: aIdx === 0,
        },
      });
      addressRows.push({
        user_address_id: createdAddr.user_address_id,
        ...aSpec,
      });
    }

    seededCustomers.push({
      ...spec,
      user_id: user.user_id,
      addressRows,
    });
  }

  // ---------------------------------------------------------------------------
  // BUOC 4: Tai danh muc mon an, bang gia, combo, half-half, topping tu CSDL
  // ---------------------------------------------------------------------------
  const [allDishes, activeCombos, halfHalfPrices, allToppings] = await Promise.all([
    prisma.dish.findMany({
      where: { dish_status: true, dish_id: { notIn: [62, 63, 64, 65] } },
      include: { category: true, prices: { include: { size: true, crust: true } } },
      orderBy: { dish_id: 'asc' },
    }),
    prisma.combo.findMany({
      where: { is_active: true },
      include: {
        groups: {
          include: {
            combo_items: {
              include: {
                dish_price: {
                  include: {
                    dish: { include: { category: true } },
                    size: true,
                    crust: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { combo_id: 'asc' },
    }),
    prisma.dishPrice.findMany({
      where: { dish_id: 65 },
      include: { size: true, crust: true },
    }),
    prisma.topping.findMany({
      orderBy: { topping_id: 'asc' },
    }),
  ]);

  const dishById = new Map(allDishes.map((d) => [d.dish_id, d]));
  const meatPizzas = allDishes.filter((d) => d.category_id === 1 && d.dish_type !== 'chay');
  const vegPizzas = allDishes.filter((d) => d.category_id === 1 && d.dish_type === 'chay');
  const meatPastas = allDishes.filter((d) => d.category_id === 3 && d.dish_type !== 'chay');
  const vegPastas = allDishes.filter((d) => d.category_id === 3 && d.dish_type === 'chay');
  const meatGratins = allDishes.filter((d) => d.category_id === 2 && d.dish_type !== 'chay');
  const vegGratins = allDishes.filter((d) => d.category_id === 2 && d.dish_type === 'chay');
  const meatSides = allDishes.filter((d) => d.category_id === 4 && d.dish_type !== 'chay');
  const vegSides = allDishes.filter((d) => d.category_id === 4 && d.dish_type === 'chay');
  const allDrinks = allDishes.filter((d) => d.category_id === 5);
  const vegFriendlyDrinks = allDrinks.filter((d) => d.dish_id !== 58); // Khong chon bia cho khach thuan chay
  const foodDishes = allDishes.filter((d) => d.category_id !== 5);

  const pizzaToppingsBySize = new Map<number, typeof allToppings>();
  for (const sz of [1, 2]) {
    pizzaToppingsBySize.set(
      sz,
      allToppings.filter((t) => t.is_for_pizza && t.size_id === sz)
    );
  }
  const spaghettiToppings = allToppings.filter((t) => t.is_for_spaghetti);

  const pickValidPrice = (dish: (typeof allDishes)[number], preferLarge = false) => {
    const valid = [...dish.prices]
      .filter((p) => (p.dish_price || 0) > 0)
      .sort((a, b) => (a.dish_price || 0) - (b.dish_price || 0));
    if (valid.length === 0) return null;
    if (dish.category_id === 1) {
      const targetSize = preferLarge ? 2 : 1;
      const bySize = valid.filter((p) => p.size_id === targetSize);
      if (bySize.length > 0) return bySize[0];
    }
    return valid[0];
  };

  const getHalfHalfUnitPrice = (
    shellPrice: (typeof halfHalfPrices)[number],
    d1: (typeof allDishes)[number],
    d2: (typeof allDishes)[number]
  ): number => {
    const findMatch = (d: (typeof allDishes)[number]) => {
      const exact = d.prices.find(
        (p) =>
          p.size_id === shellPrice.size_id &&
          p.crust_id === shellPrice.crust_id &&
          (p.dish_price || 0) > 0
      );
      if (exact?.dish_price) return exact.dish_price;
      const sameSize = d.prices.find(
        (p) => p.size_id === shellPrice.size_id && (p.dish_price || 0) > 0
      );
      if (sameSize?.dish_price) return sameSize.dish_price;
      return pickValidPrice(d, shellPrice.size_id === 2)?.dish_price || 225000;
    };
    const p1 = findMatch(d1);
    const p2 = findMatch(d2);
    return Math.round((p1 + p2) / 2);
  };

  type BuiltOrderItem = {
    type: 'regular' | 'half_half' | 'combo';
    dish_price_id: string | null;
    combo_id: number | null;
    quantity: number;
    is_half_half: boolean;
    order_price: number;
    order_item_note: string | null;
    toppings: Array<{ topping_id: number; quantity: number; topping_price: number }>;
    halves: Array<{ dish_id: number; order_half_note: string | null }>;
    combo_selections: Array<{
      group_id: string;
      dish_price_id: string;
      is_half_half: boolean;
      order_combo_note: string | null;
    }>;
  };

  const buildComboOrderItem = (
    combo: (typeof activeCombos)[number],
    diet: 'man' | 'chay',
    rng: () => number,
    qty = 1
  ): BuiltOrderItem | null => {
    const selections: BuiltOrderItem['combo_selections'] = [];
    let extraSum = 0;

    for (const grp of combo.groups) {
      if (!grp.combo_items || grp.combo_items.length === 0) continue;
      const needed = Math.max(1, grp.min_select || 1);
      const validChoices = grp.combo_items.filter((ci) => {
        const d = ci.dish_price?.dish;
        if (!d || d.dish_id === 65) return false;
        if ([62, 63, 64].includes(d.dish_id)) return true;
        if (!d.dish_status) return false;
        const isDrink = d.category_id === 5;
        if (diet === 'chay' && !isDrink && d.dish_type !== 'chay') return false;
        return true;
      });
      if (validChoices.length === 0) return null;

      for (let s = 0; s < needed; s++) {
        const chosen = validChoices[Math.floor(rng() * validChoices.length)];
        if (!chosen.dish_price_id) continue;
        selections.push({
          group_id: grp.group_id,
          dish_price_id: chosen.dish_price_id,
          is_half_half: false,
          order_combo_note: null,
        });
        extraSum += Number(chosen.price_extra || 0);
      }
    }

    const unitPrice = combo.combo_price + extraSum;
    return {
      type: 'combo',
      dish_price_id: null,
      combo_id: combo.combo_id,
      quantity: qty,
      is_half_half: false,
      order_price: unitPrice * qty,
      order_item_note: null,
      toppings: [],
      halves: [],
      combo_selections: selections,
    };
  };

  const buildHalfHalfOrderItem = (
    diet: 'man' | 'chay',
    rng: () => number,
    qty = 1
  ): BuiltOrderItem | null => {
    const pool = diet === 'chay' ? vegPizzas : meatPizzas;
    if (pool.length < 2 || halfHalfPrices.length === 0) return null;
    const shell = halfHalfPrices[Math.floor(rng() * halfHalfPrices.length)];
    const idx1 = Math.floor(rng() * pool.length);
    let idx2 = Math.floor(rng() * pool.length);
    if (idx2 === idx1) idx2 = (idx1 + 1) % pool.length;
    const d1 = pool[idx1];
    const d2 = pool[idx2];
    const baseUnit = getHalfHalfUnitPrice(shell, d1, d2);

    const toppings: BuiltOrderItem['toppings'] = [];
    let unitToppingSum = 0;
    if (rng() < 0.3) {
      const szToppings = (pizzaToppingsBySize.get(shell.size_id || 1) || []).filter((t) =>
        diet === 'chay' ? !t.topping_name.toLowerCase().includes('beef') : true
      );
      if (szToppings.length > 0) {
        const top = szToppings[Math.floor(rng() * szToppings.length)];
        const tp = Number(top.price_topping || 0);
        toppings.push({ topping_id: top.topping_id, quantity: qty, topping_price: tp });
        unitToppingSum += tp;
      }
    }

    return {
      type: 'half_half',
      dish_price_id: shell.dish_price_id,
      combo_id: null,
      quantity: qty,
      is_half_half: true,
      order_price: (baseUnit + unitToppingSum) * qty,
      order_item_note: 'Nướng giòn viền vừa tới',
      toppings,
      halves: [
        { dish_id: d1.dish_id, order_half_note: null },
        { dish_id: d2.dish_id, order_half_note: null },
      ],
      combo_selections: [],
    };
  };

  const buildRegularOrderItem = (
    dish: (typeof allDishes)[number],
    diet: 'man' | 'chay',
    rng: () => number,
    qty = 1
  ): BuiltOrderItem | null => {
    const preferLarge = dish.category_id === 1 && rng() < 0.42;
    const dp = pickValidPrice(dish, preferLarge);
    if (!dp || !dp.dish_price) return null;

    const toppings: BuiltOrderItem['toppings'] = [];
    let unitToppingSum = 0;

    if (dish.category_id === 1 && rng() < 0.28) {
      const szToppings = (pizzaToppingsBySize.get(dp.size_id || 1) || []).filter((t) =>
        diet === 'chay' ? !t.topping_name.toLowerCase().includes('beef') : true
      );
      if (szToppings.length > 0) {
        const top = szToppings[Math.floor(rng() * szToppings.length)];
        const tp = Number(top.price_topping || 0);
        toppings.push({ topping_id: top.topping_id, quantity: qty, topping_price: tp });
        unitToppingSum += tp;
      }
    } else if (dish.category_id === 3 && rng() < 0.25 && spaghettiToppings.length > 0) {
      const top = spaghettiToppings[Math.floor(rng() * spaghettiToppings.length)];
      const tp = Number(top.price_topping || 0);
      toppings.push({ topping_id: top.topping_id, quantity: qty, topping_price: tp });
      unitToppingSum += tp;
    }

    return {
      type: 'regular',
      dish_price_id: dp.dish_price_id,
      combo_id: null,
      quantity: qty,
      is_half_half: false,
      order_price: (Number(dp.dish_price) + unitToppingSum) * qty,
      order_item_note: null,
      toppings,
      halves: [],
      combo_selections: [],
    };
  };

  // ---------------------------------------------------------------------------
  // BUOC 5: Sinh ~308 don hang lich su cua khach dang ky (2025-01 -> 2026-11-12 sang)
  // ---------------------------------------------------------------------------
  console.log('4. Tao lich su don hang da dang (Combo, Half-Half, Topping, Chay, Voucher)...');

  const rng = makeRng(20261112);
  const historicalStartMs = Date.UTC(2025, 0, 5, 4, 0, 0);
  const historicalEndMs = NOW_UTC.getTime() - 3 * 3600 * 1000; // Truoc thoi diem hien tai it nhat 3 tieng

  interface PlannedCustomerOrder {
    customer: (typeof seededCustomers)[number];
    addr: (typeof seededCustomers)[number]['addressRows'][number];
    createdAt: Date;
    orderType: 'delivery' | 'pickup';
    paymentMethod: 'cod' | 'vietqr';
    status: 'completed' | 'cancelled';
    items: BuiltOrderItem[];
    voucherCode: string | null;
    orderNote: string | null;
  }

  const plannedOrders: PlannedCustomerOrder[] = [];
  const vegCombo = activeCombos.find((c) => c.combo_name.toLowerCase().includes('happy meal')) || activeCombos[0];

  // Hang doi bao phu 100% 49 mon an (dish_id 1..49) de dam bao mon nao cung co don hang & danh gia
  let foodCoverCursor = 0;
  let comboCoverCursor = 0;

  let globalPlanIdx = 0;
  for (const customer of seededCustomers) {
    for (let k = 0; k < customer.targetOrderCount; k++) {
      globalPlanIdx++;
      // Phan bo ngay tang dan tu 2025 -> 2026-11-12 (tap trung day hon trong 5 thang gan day)
      const progress = (k + rng() * 0.85) / customer.targetOrderCount;
      const skewed = Math.pow(progress, 0.72);
      const rawMs = historicalStartMs + Math.floor(skewed * (historicalEndMs - historicalStartMs));
      const dUtc = new Date(rawMs);
      // Gio an trua (11h-13h VN) hoac an toi (17h-20h VN)
      const vnHour = rng() < 0.45 ? 11 + Math.floor(rng() * 3) : 17 + Math.floor(rng() * 4);
      const createdAt = new Date(
        Date.UTC(
          dUtc.getUTCFullYear(),
          dUtc.getUTCMonth(),
          dUtc.getUTCDate(),
          vnHour - 7,
          Math.floor(rng() * 58),
          Math.floor(rng() * 58)
        )
      );
      if (createdAt.getTime() > historicalEndMs) {
        createdAt.setTime(historicalEndMs - (globalPlanIdx % 40) * 180000);
      }

      const addr = customer.addressRows[k % customer.addressRows.length];
      const orderType: 'delivery' | 'pickup' = rng() < 0.82 ? 'delivery' : 'pickup';
      const paymentMethod: 'cod' | 'vietqr' = rng() < 0.56 ? 'cod' : 'vietqr';
      const isCancelled = globalPlanIdx % 26 === 0 && createdAt.getTime() < historicalEndMs - 86400000;

      const items: BuiltOrderItem[] = [];
      const modeRoll = globalPlanIdx % 10;

      if (modeRoll <= 3) {
        // 40% don Combo (phu deu ca 5 Combo)
        const chosenCombo =
          customer.diet === 'chay'
            ? vegCombo
            : activeCombos[comboCoverCursor++ % activeCombos.length];
        const comboItem = buildComboOrderItem(chosenCombo, customer.diet, rng, 1);
        if (comboItem) items.push(comboItem);

        // 35% don Combo goi them 1 mon phu hoac do uong le
        if (rng() < 0.35) {
          const sidePool = customer.diet === 'chay' ? vegSides : [...vegSides, ...meatSides];
          const extraDish = sidePool[Math.floor(rng() * sidePool.length)];
          const reg = buildRegularOrderItem(extraDish, customer.diet, rng, 1);
          if (reg) items.push(reg);
        }
      } else if (modeRoll === 4 || (modeRoll === 5 && rng() < 0.5)) {
        // ~15% don Pizza Half-Half kem mon phu va nuoc uong
        const hhItem = buildHalfHalfOrderItem(customer.diet, rng, 1);
        if (hhItem) items.push(hhItem);

        const sidePool = customer.diet === 'chay' ? vegSides : [...vegSides, ...meatSides];
        const drinkPool = customer.diet === 'chay' ? vegFriendlyDrinks : allDrinks;
        const sideItem = buildRegularOrderItem(
          sidePool[Math.floor(rng() * sidePool.length)],
          customer.diet,
          rng,
          1
        );
        const drinkItem = buildRegularOrderItem(
          drinkPool[Math.floor(rng() * drinkPool.length)],
          customer.diet,
          rng,
          2
        );
        if (sideItem) items.push(sideItem);
        if (drinkItem) items.push(drinkItem);
      } else {
        // ~45% don goi mon le da danh muc (bao phu toan bo 49 mon an trong thuc don)
        if (customer.diet === 'chay') {
          const vegMains = [...vegPizzas, ...vegPastas, ...vegGratins];
          const m1 = vegMains[Math.floor(rng() * vegMains.length)];
          const i1 = buildRegularOrderItem(m1, 'chay', rng, 1);
          if (i1) items.push(i1);

          if (rng() < 0.65) {
            const s1 = vegSides[Math.floor(rng() * vegSides.length)];
            const is1 = buildRegularOrderItem(s1, 'chay', rng, 1);
            if (is1) items.push(is1);
          }
          const dr = vegFriendlyDrinks[Math.floor(rng() * vegFriendlyDrinks.length)];
          const idr = buildRegularOrderItem(dr, 'chay', rng, rng() < 0.4 ? 2 : 1);
          if (idr) items.push(idr);
        } else {
          // Dam bao xoay vong qua tat ca 49 mon an de 100% thuc don deu co don hang thuc
          const guaranteedDish = foodDishes[foodCoverCursor++ % foodDishes.length];
          const firstItem = buildRegularOrderItem(guaranteedDish, 'man', rng, 1);
          if (firstItem) items.push(firstItem);

          if (guaranteedDish.category_id === 4) {
            // Neu mon xoay vong la Side dish -> ghep them 1 Pizza hoac Spaghetti chinh
            const mainPool = [...meatPizzas, ...meatPastas, ...meatGratins];
            const mainDish = mainPool[Math.floor(rng() * mainPool.length)];
            const mainItem = buildRegularOrderItem(mainDish, 'man', rng, 1);
            if (mainItem) items.unshift(mainItem);
          } else if (rng() < 0.62) {
            const sidePool = [...vegSides, ...meatSides];
            const sideDish = sidePool[Math.floor(rng() * sidePool.length)];
            if (sideDish.dish_id !== guaranteedDish.dish_id) {
              const sideItem = buildRegularOrderItem(sideDish, 'man', rng, 1);
              if (sideItem) items.push(sideItem);
            }
          }

          if (rng() < 0.72) {
            const drinkDish = allDrinks[Math.floor(rng() * allDrinks.length)];
            const drinkItem = buildRegularOrderItem(
              drinkDish,
              'man',
              rng,
              rng() < 0.45 ? 2 : 1
            );
            if (drinkItem) items.push(drinkItem);
          }
        }
      }

      if (items.length === 0) {
        const fallback = buildRegularOrderItem(meatPizzas[0], 'man', rng, 1);
        if (fallback) items.push(fallback);
      }

      const subtotal = items.reduce((s, it) => s + it.order_price, 0);
      let voucherCode: string | null = null;
      if (!isCancelled && globalPlanIdx % 5 === 0) {
        if (subtotal >= 500000) voucherCode = 'VIP80K';
        else if (subtotal >= 350000) voucherCode = 'PARTY50K';
        else if (subtotal >= 220000) voucherCode = 'PIZZA30K';
        else if (subtotal >= 180000 && orderType === 'delivery') voucherCode = 'FREESHIP';
        else if (subtotal >= 150000) voucherCode = 'WELCOME20';
      }

      const cancelNotes = [
        'Khách báo bận đột xuất nên xin hủy đơn trước khi bếp nướng bánh',
        'Khách đặt nhầm chi nhánh nhận hàng nên hủy để đặt lại đơn mới',
        'Khách muốn đổi sang gói Combo gia đình nên nhờ hủy đơn lẻ',
      ];
      const normalNotes = [
        null,
        null,
        null,
        'Giao tới sảnh lễ tân gọi điện mình xuống nhận nhé',
        'Cho mình xin thêm tương ớt và giấy ăn',
        'Cắt bánh làm 8 miếng đều giúp gia đình mình',
      ];

      plannedOrders.push({
        customer,
        addr,
        createdAt,
        orderType,
        paymentMethod,
        status: isCancelled ? 'cancelled' : 'completed',
        items,
        voucherCode,
        orderNote: isCancelled
          ? cancelNotes[globalPlanIdx % cancelNotes.length]
          : normalNotes[globalPlanIdx % normalNotes.length],
      });
    }
  }

  // Bo sung them 4 don hang da hoan tat trong buoi sang/trua hom nay (2026-11-12) de doanh thu hom nay sinh dong
  for (let tIdx = 0; tIdx < 4; tIdx++) {
    const cust = seededCustomers[tIdx];
    const addr = cust.addressRows[0];
    const minsAgo = 165 + tIdx * 32; // ~2.7h den 4.3h truoc NOW_UTC
    const createdAt = new Date(NOW_UTC.getTime() - minsAgo * 60 * 1000);
    const items: BuiltOrderItem[] = [];
    if (tIdx % 2 === 0) {
      const targetCombo =
        cust.diet === 'chay' ? vegCombo : activeCombos[tIdx % activeCombos.length];
      const cItem = buildComboOrderItem(targetCombo, cust.diet, rng, 1);
      if (cItem) items.push(cItem);
    } else {
      const pItem = buildHalfHalfOrderItem(cust.diet, rng, 1);
      const dPool = cust.diet === 'chay' ? vegFriendlyDrinks : allDrinks;
      const dItem = buildRegularOrderItem(dPool[tIdx % dPool.length], cust.diet, rng, 2);
      if (pItem) items.push(pItem);
      if (dItem) items.push(dItem);
    }
    if (items.length === 0) {
      const fallbackPool = cust.diet === 'chay' ? vegPizzas : meatPizzas;
      const fb = buildRegularOrderItem(fallbackPool[0], cust.diet, rng, 1);
      if (fb) items.push(fb);
    }
    plannedOrders.push({
      customer: cust,
      addr,
      createdAt,
      orderType: 'delivery',
      paymentMethod: tIdx % 2 === 0 ? 'vietqr' : 'cod',
      status: 'completed',
      items,
      voucherCode: tIdx === 0 ? 'PARTY50K' : null,
      orderNote: 'Giao giờ nghỉ trưa đúng hẹn giúp mình',
    });
  }

  // Sap xep toan bo don lich su tang dan theo created_at
  plannedOrders.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  // Theo doi luot dung voucher de dong bo 100%
  const voucherUsageCounts: Record<string, number> = {
    WELCOME20: 12,
    PIZZA30K: 18,
    FREESHIP: 24,
    PARTY50K: 8,
    VIP80K: 4,
  };
  const recentVietQrCompletedOrders: Array<{
    order_id: number;
    total_order: number;
    confirmed_at: Date;
    customer_name: string;
  }> = [];

  const insertSinglePlannedOrder = async (
    plan: PlannedCustomerOrder & {
      liveStatus?: 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'arrived';
    }
  ) => {
    const subtotal = plan.items.reduce((s, it) => s + it.order_price, 0);
    const shippingFee = plan.orderType === 'delivery' ? plan.addr.shipping_fee : 0;

    let discountAmount = 0;
    if (plan.voucherCode && plan.status === 'completed') {
      const check = await VoucherService.validateVoucher(plan.voucherCode, subtotal, shippingFee);
      if (check.valid && check.discount_amount > 0) {
        discountAmount += check.discount_amount;
        voucherUsageCounts[plan.voucherCode] = (voucherUsageCounts[plan.voucherCode] || 0) + 1;
      }
    }

    discountAmount = Math.min(discountAmount, subtotal + shippingFee);
    const totalOrder = Math.max(0, subtotal + shippingFee - discountAmount);

    const cMs = plan.createdAt.getTime();
    const effectiveStatus = plan.liveStatus || plan.status;

    let paymentStatus = 'paid';
    let confirmedAt: Date | null = null;
    let preparingAt: Date | null = null;
    let shippedAt: Date | null = null;
    let arrivedAt: Date | null = null;
    let completedAt: Date | null = null;
    let cancelledAt: Date | null = null;
    const estDelivery =
      plan.orderType === 'delivery' ? new Date(cMs + 38 * 60 * 1000) : null;
    const pickupTime =
      plan.orderType === 'pickup' ? new Date(cMs + 22 * 60 * 1000) : null;

    if (effectiveStatus === 'completed') {
      paymentStatus = 'paid';
      confirmedAt = new Date(cMs + 3 * 60 * 1000);
      preparingAt = new Date(cMs + 8 * 60 * 1000);
      shippedAt = plan.orderType === 'delivery' ? new Date(cMs + 21 * 60 * 1000) : null;
      arrivedAt = plan.orderType === 'delivery' ? new Date(cMs + 33 * 60 * 1000) : null;
      completedAt = new Date(
        Math.min(cMs + 37 * 60 * 1000, NOW_UTC.getTime() - 60 * 1000)
      );
    } else if (effectiveStatus === 'cancelled') {
      paymentStatus = plan.paymentMethod === 'vietqr' ? 'refunded' : 'pending';
      cancelledAt = new Date(Math.min(cMs + 9 * 60 * 1000, NOW_UTC.getTime() - 60 * 1000));
    } else if (effectiveStatus === 'pending') {
      paymentStatus = plan.paymentMethod === 'vietqr' ? 'paid' : 'pending';
    } else if (effectiveStatus === 'confirmed') {
      paymentStatus = plan.paymentMethod === 'vietqr' ? 'paid' : 'pending';
      confirmedAt = new Date(Math.min(cMs + 3 * 60 * 1000, NOW_UTC.getTime() - 30 * 1000));
    } else if (effectiveStatus === 'preparing') {
      paymentStatus = plan.paymentMethod === 'vietqr' ? 'paid' : 'pending';
      confirmedAt = new Date(cMs + 3 * 60 * 1000);
      preparingAt = new Date(Math.min(cMs + 8 * 60 * 1000, NOW_UTC.getTime() - 30 * 1000));
    } else if (effectiveStatus === 'shipped') {
      paymentStatus = plan.paymentMethod === 'vietqr' ? 'paid' : 'pending';
      confirmedAt = new Date(cMs + 3 * 60 * 1000);
      preparingAt = new Date(cMs + 8 * 60 * 1000);
      shippedAt = new Date(Math.min(cMs + 20 * 60 * 1000, NOW_UTC.getTime() - 30 * 1000));
    } else if (effectiveStatus === 'arrived') {
      paymentStatus = plan.paymentMethod === 'vietqr' ? 'paid' : 'pending';
      confirmedAt = new Date(cMs + 3 * 60 * 1000);
      preparingAt = new Date(cMs + 8 * 60 * 1000);
      shippedAt = new Date(cMs + 20 * 60 * 1000);
      arrivedAt = new Date(Math.min(cMs + 34 * 60 * 1000, NOW_UTC.getTime() - 20 * 1000));
    }

    const createdOrder = await prisma.order.create({
      data: {
        user_id: plan.customer.user_id,
        user_address_id: plan.orderType === 'delivery' ? plan.addr.user_address_id : null,
        payment_method: plan.paymentMethod,
        payment_status: paymentStatus,
        total_price_dish: subtotal,
        shipping_fee: shippingFee,
        discount_amount: discountAmount,
        total_order: totalOrder,
        order_note: plan.orderNote,
        created_at: plan.createdAt,
        order_status: effectiveStatus,
        confirmed_at: confirmedAt,
        preparing_at: preparingAt,
        shipped_at: shippedAt,
        estimated_delivery_time: estDelivery,
        arrived_at: arrivedAt,
        completed_at: completedAt,
        cancelled_at: cancelledAt,
        order_type: plan.orderType,
        pickup_time: pickupTime,
        customer_name: plan.customer.username,
        customer_phone: plan.customer.phone,
        customer_email: plan.customer.email,
        store_id: plan.addr.store_id,
        customer_latitude: plan.orderType === 'delivery' ? plan.addr.lat : null,
        customer_longitude: plan.orderType === 'delivery' ? plan.addr.lng : null,
        shipping_distance_meters: plan.orderType === 'delivery' ? plan.addr.distance_m : null,
      },
    });

    for (const item of plan.items) {
      const createdItem = await prisma.orderItem.create({
        data: {
          order_id: createdOrder.order_id,
          dish_price_id: item.dish_price_id,
          combo_id: item.combo_id,
          quantity: item.quantity,
          is_half_half: item.is_half_half,
          order_price: item.order_price,
          order_item_note: item.order_item_note,
        },
      });

      if (item.toppings.length > 0) {
        await prisma.orderItemTopping.createMany({
          data: item.toppings.map((t) => ({
            order_item_id: createdItem.order_item_id,
            order_item_combo_id: null,
            order_item_half_id: null,
            topping_id: t.topping_id,
            quantity: t.quantity,
            topping_price: t.topping_price,
          })),
        });
      }

      if (item.halves.length > 0) {
        await prisma.orderItemHalf.createMany({
          data: item.halves.map((h) => ({
            order_item_id: createdItem.order_item_id,
            order_item_combo_id: null,
            dish_id: h.dish_id,
            order_half_note: h.order_half_note,
          })),
        });
      }

      if (item.combo_selections.length > 0) {
        await prisma.orderItemCombo.createMany({
          data: item.combo_selections.map((sel) => ({
            order_item_id: createdItem.order_item_id,
            group_id: sel.group_id,
            dish_price_id: sel.dish_price_id,
            is_half_half: sel.is_half_half,
            order_combo_note: sel.order_combo_note,
          })),
        });
      }
    }

    if (effectiveStatus === 'completed') {
      if (plan.paymentMethod === 'vietqr' && totalOrder > 0) {
        recentVietQrCompletedOrders.push({
          order_id: createdOrder.order_id,
          total_order: totalOrder,
          confirmed_at: confirmedAt || plan.createdAt,
          customer_name: plan.customer.username,
        });
      }
    }

    return createdOrder;
  };

  for (const plan of plannedOrders) {
    await insertSinglePlannedOrder(plan);
  }
  console.log(`   -> Da tao ${plannedOrders.length} don hang lich su cua khach hang dang ky.`);

  // ---------------------------------------------------------------------------
  // BUOC 6: Chay seedSimulatedSalesData(true) de dong bo lich su 2023 -> 2026-11-12 (<= NOW)
  // ---------------------------------------------------------------------------
  console.log('5. Tai tao du lieu ban hang 2023 - 2026-11-12 (khong vuot qua NOW) & dong bo daily_dish_sale...');
  const simResult = await DailyDishSaleService.seedSimulatedSalesData(true);
  console.log(
    `   -> Da dong bo ${simResult.simulatedOrdersCount} don khach vang lai & ${simResult.totalInsertedRows} ban ghi daily_dish_sale.`
  );

  // ---------------------------------------------------------------------------
  // BUOC 7: Tao 8 don hang van hanh truc tiep hom nay (pending -> arrived, <= NOW)
  // ---------------------------------------------------------------------------
  console.log('6. Tao 8 don hang dang xu ly truc tiep trong ngay hom nay (pending -> arrived)...');
  await syncAllSerialSequences();

  const livePipelineSpecs: Array<{
    custIdx: number;
    minsAgo: number;
    liveStatus: 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'arrived';
    payMethod: 'cod' | 'vietqr';
    mode: 'combo' | 'half' | 'regular';
    note: string | null;
  }> = [
    {
      custIdx: 11,
      minsAgo: 44,
      liveStatus: 'arrived',
      payMethod: 'vietqr',
      mode: 'combo',
      note: 'Shipper đã tới dưới chung cư, khách đang xuống nhận',
    },
    {
      custIdx: 4,
      minsAgo: 34,
      liveStatus: 'shipped',
      payMethod: 'cod',
      mode: 'half',
      note: 'Giao cổng chính tòa nhà giúp mình',
    },
    {
      custIdx: 2,
      minsAgo: 26,
      liveStatus: 'preparing',
      payMethod: 'vietqr',
      mode: 'regular',
      note: 'Đơn món chay, nhờ bếp dùng dao cắt riêng giúp mình',
    },
    {
      custIdx: 7,
      minsAgo: 21,
      liveStatus: 'preparing',
      payMethod: 'cod',
      mode: 'combo',
      note: null,
    },
    {
      custIdx: 9,
      minsAgo: 15,
      liveStatus: 'confirmed',
      payMethod: 'vietqr',
      mode: 'regular',
      note: 'Cho thêm phô mai bột Parmesan',
    },
    {
      custIdx: 14,
      minsAgo: 12,
      liveStatus: 'confirmed',
      payMethod: 'cod',
      mode: 'half',
      note: null,
    },
    {
      custIdx: 0,
      minsAgo: 7,
      liveStatus: 'pending',
      payMethod: 'cod',
      mode: 'combo',
      note: 'Giao đúng giờ ăn chiều giúp gia đình mình',
    },
    {
      custIdx: 6,
      minsAgo: 4,
      liveStatus: 'pending',
      payMethod: 'vietqr',
      mode: 'regular',
      note: null,
    },
  ];

  for (let i = 0; i < livePipelineSpecs.length; i++) {
    const ls = livePipelineSpecs[i];
    const cust = seededCustomers[ls.custIdx % seededCustomers.length];
    const addr = cust.addressRows[0];
    const createdAt = new Date(NOW_UTC.getTime() - ls.minsAgo * 60 * 1000);
    const items: BuiltOrderItem[] = [];

    if (ls.mode === 'combo') {
      const cb =
        cust.diet === 'chay' ? vegCombo : activeCombos[i % activeCombos.length];
      const ci = buildComboOrderItem(cb, cust.diet, rng, 1);
      if (ci) items.push(ci);
    } else if (ls.mode === 'half') {
      const hh = buildHalfHalfOrderItem(cust.diet, rng, 1);
      const dr = buildRegularOrderItem(allDrinks[i % allDrinks.length], cust.diet, rng, 2);
      if (hh) items.push(hh);
      if (dr) items.push(dr);
    } else {
      const mainPool = cust.diet === 'chay' ? vegPizzas : meatPizzas;
      const sidePool = cust.diet === 'chay' ? vegSides : meatSides;
      const p1 = buildRegularOrderItem(mainPool[i % mainPool.length], cust.diet, rng, 1);
      const s1 = buildRegularOrderItem(sidePool[i % sidePool.length], cust.diet, rng, 1);
      const d1 = buildRegularOrderItem(
        (cust.diet === 'chay' ? vegFriendlyDrinks : allDrinks)[i % vegFriendlyDrinks.length],
        cust.diet,
        rng,
        2
      );
      if (p1) items.push(p1);
      if (s1) items.push(s1);
      if (d1) items.push(d1);
    }

    const liveOrder = await insertSinglePlannedOrder({
      customer: cust,
      addr,
      createdAt,
      orderType: 'delivery',
      paymentMethod: ls.payMethod,
      status: 'completed',
      liveStatus: ls.liveStatus,
      items,
      voucherCode: null,
      orderNote: ls.note,
    });

    if (ls.payMethod === 'vietqr') {
      const subtotal = items.reduce((s, it) => s + it.order_price, 0);
      recentVietQrCompletedOrders.push({
        order_id: liveOrder.order_id,
        total_order: subtotal + addr.shipping_fee,
        confirmed_at: new Date(createdAt.getTime() + 60 * 1000),
        customer_name: cust.username,
      });
    }
  }

  // Dong bo lai daily_dish_sale de bao gom ca 8 don van hanh hom nay
  const totalSyncedDailyRows = await DailyDishSaleService.syncDailyDishSalesFromOrders();
  console.log(`   -> Da dong bo lai daily_dish_sale: ${totalSyncedDailyRows} ban ghi.`);

  // ---------------------------------------------------------------------------
  // BUOC 8: Dong bo bang vouchers (PostgreSQL) va tb_transactions
  // ---------------------------------------------------------------------------
  console.log('7. Dong bo bang vouchers (PostgreSQL) va lich su VietQR MBBank...');

  const currentVouchers = await VoucherService.loadVouchers();
  for (const v of currentVouchers) {
    if (voucherUsageCounts[v.code] !== undefined) {
      await prisma.$executeRawUnsafe(
        `UPDATE vouchers SET used_count = $1 WHERE voucher_id = $2`,
        voucherUsageCounts[v.code],
        v.voucher_id
      );
    }
  }

  const seededUserIds = seededCustomers.map((c) => c.user_id);
  const seededUserIdSet = new Set(seededUserIds);

  // Tao 28 giao dich ngan hang MBBank (VietQR) cho cac don VietQR gan nhat
  const latestVietQr = recentVietQrCompletedOrders
    .sort((a, b) => a.confirmed_at.getTime() - b.confirmed_at.getTime())
    .slice(-28);

  let runningAccumulated = 12500000;
  for (let idx = 0; idx < latestVietQr.length; idx++) {
    const vq = latestVietQr[idx];
    runningAccumulated += vq.total_order;
    const txTime = new Date(Math.min(vq.confirmed_at.getTime(), NOW_UTC.getTime() - 15000));
    const refCode = `FT26316${String(1000000 + vq.order_id).slice(-7)}${idx % 10}`;
    const content = `Thanh toan PizzaPastaInn DH ${vq.order_id}`;
    await prisma.transaction.create({
      data: {
        gateway: 'MBBank',
        transaction_date: txTime,
        account_number: '0944368230',
        sub_account: null,
        amount_in: vq.total_order,
        amount_out: 0,
        accumulated: runningAccumulated,
        code: `SEED_TX_${vq.order_id}`,
        transaction_content: content,
        reference_number: refCode,
        body: JSON.stringify({
          gateway: 'MBBank',
          transactionDate: txTime.toISOString(),
          accountNumber: '0944368230',
          code: `SEED_TX_${vq.order_id}`,
          content,
          transferType: 'in',
          transferAmount: vq.total_order,
          referenceCode: refCode,
          accumulated: runningAccumulated,
        }),
        created_at: txTime,
        order_id: vq.order_id,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // BUOC 9: Khai pha luat ket hop Apriori & xuat ban sang dish_pairings (Admin duyet)
  // ---------------------------------------------------------------------------
  console.log('8. Chay thuat toan Apriori tren tap don hoan tat & dong bo bang dish_pairings...');

  BasketAnalysisService.clearCache();
  await prisma.dishPairing.deleteMany({});

  // Duyet danh sach mon chinh bao phu 13 Pizza, 8 Spaghetti va 9 Gratin/Risotto tieu bieu
  const anchorIdsToApprove = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    14, 15, 17, 18, 19, 29, 32, 35,
    16, 20, 23, 25, 27, 30, 31, 33, 38, 40,
  ];

  let totalSavedPairings = 0;
  for (const anchorId of anchorIdsToApprove) {
    const anchorDish = dishById.get(anchorId);
    if (!anchorDish) continue;
    const isVegAnchor = anchorDish.dish_type === 'chay';

    const analysis = await BasketAnalysisService.getDishCompanionsAnalysis({ dishId: anchorId });
    const validCandidates = analysis.candidates.filter((c) => {
      const candDish = dishById.get(c.dish_id);
      if (!candDish) return false;
      if (c.lift <= 1.0) return false;
      // Uu tien goi y khac danh muc (mon phu hoac do uong di kem mon chinh)
      if (candDish.category_id === anchorDish.category_id) return false;
      if (isVegAnchor) {
        if (candDish.category_id === 5) return candDish.dish_id !== 58;
        return candDish.dish_type === 'chay';
      }
      return true;
    });

    // Chon toi da 1 mon phu (Side) tot nhat + 1 do uong (Drink) tot nhat co Lift > 1 cao nhat
    const topSide = validCandidates.find((c) => dishById.get(c.dish_id)?.category_id === 4);
    const topDrink = validCandidates.find((c) => dishById.get(c.dish_id)?.category_id === 5);
    const chosenIds: number[] = [];
    if (topSide) chosenIds.push(topSide.dish_id);
    if (topDrink && !chosenIds.includes(topDrink.dish_id)) chosenIds.push(topDrink.dish_id);

    for (const extra of validCandidates) {
      if (chosenIds.length >= 2) break;
      if (!chosenIds.includes(extra.dish_id)) chosenIds.push(extra.dish_id);
    }

    if (chosenIds.length > 0) {
      const saved = await BasketAnalysisService.saveDishCompanionList({
        anchorDishId: anchorId,
        companionDishIds: chosenIds,
      });
      totalSavedPairings += saved.savedCount;
    }
  }
  BasketAnalysisService.clearCache();
  console.log(`   -> Da duyet va luu ${totalSavedPairings} cap mon ket hop Apriori vao bang dish_pairings.`);

  // ---------------------------------------------------------------------------
  // BUOC 10: Seed ~105 danh gia khach hang & diem tung mon dong bo don hoan tat
  // ---------------------------------------------------------------------------
  console.log('9. Tao danh gia khach hang & diem tung mon (shop_reviews + review_item_ratings)...');

  const reviewCutoffTime = new Date(NOW_UTC.getTime() - 2 * 3600 * 1000);
  const completedSeedOrders = await prisma.order.findMany({
    where: {
      user_id: { in: Array.from(seededUserIdSet) },
      order_status: 'completed',
      completed_at: { lte: reviewCutoffTime },
      reviews: { none: {} },
    },
    include: {
      items: {
        include: {
          dish_price: {
            include: {
              dish: { include: { category: true } },
            },
          },
          halves: {
            include: {
              dish: { include: { category: true } },
            },
          },
          combo: true,
        },
      },
    },
    orderBy: { created_at: 'desc' },
  });

  const candidateReviewEntries = completedSeedOrders
    .map((order) => {
      const uniqueItems = new Map<
        string,
        { dish_name: string; dish_image: string | null; category_name: string }
      >();

      for (const item of order.items) {
        if (item.combo && item.combo.is_active) {
          uniqueItems.set(item.combo.combo_name, {
            dish_name: item.combo.combo_name,
            dish_image: item.combo.image_combo || null,
            category_name: 'Combo',
          });
          continue;
        }
        if (item.is_half_half && item.halves.length > 0) {
          for (const h of item.halves) {
            const hd = h.dish;
            if (!hd || EXCLUDED_DISH_IDS.has(hd.dish_id) || !hd.dish_status) continue;
            uniqueItems.set(hd.dish_name, {
              dish_name: hd.dish_name,
              dish_image: hd.image || null,
              category_name: hd.category?.category_name || 'Pizza',
            });
          }
          continue;
        }
        const d = item.dish_price?.dish;
        if (!d || EXCLUDED_DISH_IDS.has(d.dish_id) || !d.dish_status) continue;
        uniqueItems.set(d.dish_name, {
          dish_name: d.dish_name,
          dish_image: d.image || null,
          category_name: d.category?.category_name || 'Pizza',
        });
      }

      const itemsList = Array.from(uniqueItems.values()).sort((a, b) => {
        const aDrink = a.category_name.toLowerCase().includes('drink') ? 1 : 0;
        const bDrink = b.category_name.toLowerCase().includes('drink') ? 1 : 0;
        return aDrink - bDrink;
      });
      const hasMainOrSide = itemsList.some((i) => !i.category_name.toLowerCase().includes('drink'));
      return { order, itemsList, hasMainOrSide };
    })
    .filter((e) => e.itemsList.length >= 1 && e.hasMainOrSide);

  // Uu tien chon cac don giup bao phu tat ca 5 Combo va tat ca 49 mon an, sau do lay them don gan day den du 105 danh gia
  const TARGET_REVIEWS = 105;
  const selectedReviewEntries: typeof candidateReviewEntries = [];
  const usedOrderIds = new Set<number>();
  const coveredNames = new Set<string>();

  const targetDishAndComboNames = [
    ...activeCombos.map((c) => c.combo_name),
    ...foodDishes.map((d) => d.dish_name),
  ];

  for (const targetName of targetDishAndComboNames) {
    if (coveredNames.has(targetName)) continue;
    const match = candidateReviewEntries.find(
      (e) =>
        !usedOrderIds.has(e.order.order_id) &&
        e.itemsList.some((it) => it.dish_name === targetName)
    );
    if (match) {
      usedOrderIds.add(match.order.order_id);
      selectedReviewEntries.push(match);
      match.itemsList.forEach((it) => coveredNames.add(it.dish_name));
    }
  }

  for (const entry of candidateReviewEntries) {
    if (selectedReviewEntries.length >= TARGET_REVIEWS) break;
    if (!usedOrderIds.has(entry.order.order_id)) {
      usedOrderIds.add(entry.order.order_id);
      selectedReviewEntries.push(entry);
    }
  }

  // Sap xep theo thoi gian don hang tang dan
  selectedReviewEntries.sort(
    (a, b) => (a.order.created_at?.getTime() || 0) - (b.order.created_at?.getTime() || 0)
  );

  let createdReviewsCount = 0;
  let createdItemRatingsCount = 0;

  for (let idx = 0; idx < selectedReviewEntries.length; idx++) {
    const { order, itemsList } = selectedReviewEntries[idx];
    if (!order.user_id) continue;

    // Phan bo sao hop ly (~74% 5 sao, ~19% 4 sao, ~5% 3 sao, ~2% 2 sao)
    const mod = idx % 25;
    let targetStar = 5;
    if (mod === 24) targetStar = 2;
    else if (mod === 11 || mod === 21) targetStar = 3;
    else if ([2, 6, 14, 18, 22].includes(mod)) targetStar = 4;

    const isVisible = !(targetStar === 2 && idx > 50);
    const withReply = idx % 3 !== 2 || targetStar <= 3;
    const withPhoto = targetStar >= 4 && idx % 5 <= 1;

    const itemRatingsData = itemsList.map((item, itemIdx) => {
      let itemStar = targetStar;
      if (targetStar === 5 && itemsList.length >= 3 && itemIdx === itemsList.length - 1 && idx % 4 === 0) {
        itemStar = 4; // [5, 5, 4] -> TB 4.67 -> lam tron 5
      } else if (targetStar === 4 && itemsList.length >= 3 && itemIdx === 0 && idx % 2 === 0) {
        itemStar = 5; // [5, 4, 4] -> TB 4.33 -> lam tron 4
      }
      return {
        dish_name: item.dish_name,
        dish_image: item.dish_image,
        rating_star: itemStar,
      };
    });

    const computedAvgStar = Math.round(
      itemRatingsData.reduce((s, r) => s + r.rating_star, 0) / itemRatingsData.length
    );

    const dishNames = itemsList.map((i) => i.dish_name);
    const categories = itemsList.map((i) => i.category_name);

    let comment = '';
    if (computedAvgStar >= 5) comment = buildComment5Star(idx, dishNames, categories);
    else if (computedAvgStar === 4) comment = buildComment4Star(idx, dishNames);
    else if (computedAvgStar === 3) comment = buildComment3Star(idx, dishNames);
    else comment = buildComment2Star(idx, dishNames);

    let shopReply: string | null = null;
    if (withReply) {
      if (computedAvgStar >= 5) {
        shopReply = SHOP_REPLIES_POSITIVE[idx % SHOP_REPLIES_POSITIVE.length];
      } else if (computedAvgStar === 4) {
        shopReply = SHOP_REPLIES_4STAR[idx % SHOP_REPLIES_4STAR.length];
      } else {
        shopReply = SHOP_REPLIES_CONSTRUCTIVE[idx % SHOP_REPLIES_CONSTRUCTIVE.length];
      }
    }

    let imageUrlJson: string | null = null;
    if (withPhoto) {
      const validPhotos = itemsList
        .filter((i) => !i.category_name.toLowerCase().includes('drink') && checkUploadExists(i.dish_image))
        .slice(0, 2)
        .map((i) => `${API_PUBLIC_BASE}${i.dish_image}`);
      if (validPhotos.length > 0) {
        imageUrlJson = JSON.stringify(validPhotos);
      }
    }

    const baseCompMs = (order.completed_at || order.created_at || NOW_UTC).getTime();
    const offsetMs = (40 + ((idx * 23) % 140)) * 60 * 1000;
    const reviewTime = new Date(Math.min(baseCompMs + offsetMs, NOW_UTC.getTime() - 10 * 60 * 1000));

    const createdReview = await prisma.shopReview.create({
      data: {
        user_id: order.user_id,
        order_id: order.order_id,
        rating_star: computedAvgStar,
        comment,
        image_url: imageUrlJson,
        shop_reply: shopReply,
        is_visible: isVisible,
        created_at: reviewTime,
      },
    });

    await prisma.reviewItemRating.createMany({
      data: itemRatingsData.map((ir) => ({
        review_id: createdReview.review_id,
        dish_name: ir.dish_name,
        dish_image: ir.dish_image,
        rating_star: ir.rating_star,
      })),
    });

    createdReviewsCount++;
    createdItemRatingsCount += itemRatingsData.length;
  }

  // ---------------------------------------------------------------------------
  // BUOC 11: Dong bo lai toan bo PostgreSQL serial sequences
  // ---------------------------------------------------------------------------
  await syncAllSerialSequences();

  console.log('=== HOAN TAT DONG BO HOA DU LIEU TOAN HE THONG ===');
  console.log({
    seededRegisteredCustomers: seededCustomers.length,
    historicalCustomerOrders: plannedOrders.length,
    livePipelineOrdersToday: livePipelineSpecs.length,
    simulatedWalkInOrders: simResult.simulatedOrdersCount,
    dailyDishSaleRecords: totalSyncedDailyRows,
    approvedDishPairings: totalSavedPairings,
    seededReviews: createdReviewsCount,
    seededReviewItemRatings: createdItemRatingsCount,
    vietQrTransactionsSynced: latestVietQr.length + 2,
  });
}

main()
  .catch((err) => {
    console.error('Loi dong bo du lieu:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
