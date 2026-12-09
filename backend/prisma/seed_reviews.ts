import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';
import prisma from '../src/lib/prisma';

const API_PUBLIC_BASE = process.env.PUBLIC_BACKEND_URL || 'http://localhost:4000';
const SEED_EMAIL_SUFFIX = '@khachhang.pizzapastainn.vn';

interface SeedCustomerSpec {
  username: string;
  email: string;
  phone: string;
  matchOrderName?: string;
}

const CUSTOMER_SPECS: SeedCustomerSpec[] = [
  { username: 'Vũ Đức Anh', email: `vuducanh${SEED_EMAIL_SUFFIX}`, phone: '0974512890', matchOrderName: 'Vũ Đức Anh' },
  { username: 'Phạm Khánh Linh', email: `phamkhanhlinh${SEED_EMAIL_SUFFIX}`, phone: '0938765412', matchOrderName: 'Phạm Khánh Linh' },
  { username: 'Đặng Ngọc Mai', email: `dangngocmai${SEED_EMAIL_SUFFIX}`, phone: '0909334812', matchOrderName: 'Đặng Ngọc Mai' },
  { username: 'Ngô Gia Bảo', email: `ngogiabao${SEED_EMAIL_SUFFIX}`, phone: '0943218765', matchOrderName: 'Ngô Gia Bảo' },
  { username: 'Lý Quốc Khánh', email: `lyquockhanh${SEED_EMAIL_SUFFIX}`, phone: '0908761234', matchOrderName: 'Lý Quốc Khánh' },
  { username: 'Trần Thu Hà', email: `tranthuha${SEED_EMAIL_SUFFIX}`, phone: '0918456231', matchOrderName: 'Trần Thu Hà' },
  { username: 'Nguyễn Minh Tuấn', email: `nguyenminhtuan${SEED_EMAIL_SUFFIX}`, phone: '0903124568', matchOrderName: 'Nguyễn Minh Tuấn' },
  { username: 'Hoàng Thanh Trúc', email: `hoangthanhtruc${SEED_EMAIL_SUFFIX}`, phone: '0965432198', matchOrderName: 'Hoàng Thanh Trúc' },
  { username: 'Bùi Quang Huy', email: `buiquanghuy${SEED_EMAIL_SUFFIX}`, phone: '0912887643', matchOrderName: 'Bùi Quang Huy' },
  { username: 'Lê Hoàng Nam', email: `lehoangnam${SEED_EMAIL_SUFFIX}`, phone: '0987234119', matchOrderName: 'Lê Hoàng Nam' },
  { username: 'Phan Thanh Tâm', email: `phanthanhtam${SEED_EMAIL_SUFFIX}`, phone: '0978123904', matchOrderName: 'Phan Thanh Tâm' },
  { username: 'Đỗ Phương Thảo', email: `dophuongthao${SEED_EMAIL_SUFFIX}`, phone: '0932145698', matchOrderName: 'Đỗ Phương Thảo' },
  { username: 'Võ Minh Khôi', email: `vominhkhoi${SEED_EMAIL_SUFFIX}`, phone: '0907612489' },
  { username: 'Lâm Bảo Ngọc', email: `lambaongoc${SEED_EMAIL_SUFFIX}`, phone: '0934821567' },
  { username: 'Huỳnh Gia Hân', email: `huynhgiahan${SEED_EMAIL_SUFFIX}`, phone: '0983541209' },
  { username: 'Trịnh Tuấn Kiệt', email: `trinhtuankiet${SEED_EMAIL_SUFFIX}`, phone: '0916723845' },
];

const EXCLUDED_DISH_IDS = new Set([62, 63, 64, 65]);

function buildComment5Star(idx: number, dishNames: string[], categories: string[]): string {
  const mainDish = dishNames[0] || 'món chính';
  const secondDish = dishNames[1];
  const hasPizza = categories.some((c) => c.toLowerCase().includes('pizza'));
  const hasPasta = categories.some((c) => c.toLowerCase().includes('spaghetti'));
  const hasGratin = categories.some((c) => c.toLowerCase().includes('gratin') || c.toLowerCase().includes('risotto'));

  const templates = [
    secondDish
      ? `Đặt ${mainDish} kèm ${secondDish} cho bữa tối gia đình, giao đến nơi bánh vẫn còn nóng hổi. Đế nướng giòn vừa tới, nhân đầy đặn và vị phô mai rất thơm béo.`
      : `Món ${mainDish} làm rất chỉn chu, hương vị đậm đà đúng kiểu nhà hàng Ý. Đóng gói cẩn thận, giao hàng đúng giờ hẹn nên cả nhà rất ưng ý.`,
    hasPizza
      ? `Đế bánh của ${mainDish} giòn xốp, viền không bị khô cứng, phô mai kéo sợi thơm lừng. Đặt online nhiều lần ở Pizza & Pasta Inn nhưng lần nào chất lượng cũng đồng đều.`
      : `Phần ${mainDish} nóng sốt, nêm nếm vừa miệng, không bị ngấy dầu. Khẩu phần đầy đặn, ăn no căng và trình bày hộp mang về rất sạch sẽ.`,
    hasPasta
      ? `Sợi mì của ${mainDish} luộc chín tới giữ được độ dai, sốt áo đều và thơm mùi thảo mộc. Giao hàng nhanh nên khi mở hộp ra mì vẫn nóng và không hề bị trương.`
      : secondDish
        ? `Kết hợp ${mainDish} với ${secondDish} ăn rất hợp vị, món khai vị giòn ngon còn món chính đậm đà. Nhân viên xác nhận đơn nhanh và giao sớm hơn dự kiến 10 phút.`
        : `${mainDish} có nguyên liệu tươi, sốt béo thơm nhưng ăn không ngán. Hộp đựng chắc chắn, có kèm đầy đủ tương ớt, tương cà và giấy ăn.`,
    hasGratin
      ? `Lớp phô mai đút lò trên bề mặt ${mainDish} cháy cạnh nhẹ cực kỳ bắt mắt, bên trong cơm mềm quyện sốt kem béo ngậy. Rất đáng thử cho ai mê đồ Âu.`
      : `Chất lượng món ${mainDish} vượt mong đợi so với mức giá. Topping tươi ngon, vị sốt hài hòa, shipper giao hàng lịch sự và giữ hộp ngay ngắn.`,
    secondDish
      ? `Nhóm mình gọi ${mainDish} và ${secondDish} ăn trưa ở văn phòng, ai cũng khen ngon. Món ăn giữ nhiệt tốt, phần nhân nhiều, chắc chắn sẽ tiếp tục ủng hộ quán.`
      : `Đã thử nhiều vị tại quán và ${mainDish} hiện là món ruột của mình. Hương vị ổn định, nguyên liệu tươi rõ rệt, đặt web thao tác nhanh và theo dõi đơn dễ dàng.`,
    ` Giao hàng từ chi nhánh gần nhà nên chỉ khoảng 30 phút là nhận được. ${mainDish}${secondDish ? ` cùng ${secondDish}` : ''} còn nóng nguyên, mùi thơm hấp dẫn ngay từ lúc mở hộp.`.trim(),
  ];

  return templates[idx % templates.length];
}

function buildComment4Star(idx: number, dishNames: string[]): string {
  const mainDish = dishNames[0] || 'món chính';
  const secondDish = dishNames[1];

  const templates = [
    `${mainDish}${secondDish ? ` và ${secondDish}` : ''} hương vị rất ổn, nguyên liệu tươi và nêm nếm vừa vặn. Đặt vào khung giờ tối cuối tuần nên đợi giao hơi lâu một chút nhưng món vẫn còn ấm.`,
    `Phần ${mainDish} ngon, phô mai nhiều và thơm. Theo khẩu vị cá nhân mình thích sốt đậm cay hơn một xíu nữa, bù lại đóng gói rất sạch sẽ và đầy đủ gia vị kèm theo.`,
    secondDish
      ? `Món ${mainDish} xuất sắc, còn ${secondDish} ở mức khá ổn. Tổng thể bữa ăn chất lượng, giá hợp lý khi đặt chung cho 2-3 người.`
      : `Chất lượng ${mainDish} tốt, khẩu phần nhiều hơn mình nghĩ. Nếu quán có thêm tùy chọn ghi chú cắt nhỏ sẵn cho trẻ em trên hộp thì sẽ trọn vẹn 5 sao.`,
    `Đặt giao buổi trưa trời hơi mưa nhẹ nên shipper tới trễ khoảng 10 phút, tuy nhiên ${mainDish} bên trong bọc giữ nhiệt kỹ nên ăn vẫn ngon miệng.`,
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
    `Hôm nay đặt ${mainDish} nhưng giao thiếu gói tương ớt và oregano đi kèm, bánh tới nơi chỉ còn hơi ấm nhẹ. Mong cửa hàng kiểm tra kỹ đơn trước khi giao cho shipper.`,
    `Thời gian giao đơn khá trễ so với dự kiến hiển thị trên hệ thống khiến bữa trưa của mình bị ảnh hưởng, dù vị món ${mainDish} vẫn tạm ổn.`,
  ];
  return templates[idx % templates.length];
}

const SHOP_REPLIES_POSITIVE = [
  'Pizza & Pasta Inn chân thành cảm ơn bạn đã tin tưởng và dành lời khen cho món ăn của quán. Hẹn sớm được phục vụ bạn trong những bữa ăn tiếp theo nhé!',
  'Cảm ơn bạn đã chia sẻ trải nghiệm chi tiết ạ. Đội ngũ bếp rất vui khi biết món ăn hợp khẩu vị gia đình bạn. Chúc bạn luôn nhiều niềm vui!',
  'Dạ cảm ơn bạn rất nhiều vì đã ủng hộ Pizza & Pasta Inn! Quán sẽ luôn giữ vững chất lượng nguyên liệu và độ nóng sốt trên từng đơn hàng ạ.',
  'Cảm ơn phản hồi tích cực từ bạn! Rất mong tiếp tục được đồng hành cùng những bữa trưa, bữa tối ngon miệng của bạn và người thân.',
  'Pizza & Pasta Inn rất vui khi bạn hài lòng với hương vị món ăn và tốc độ giao hàng. Cảm ơn bạn đã dành thời gian đánh giá cho quán ạ!',
];

const SHOP_REPLIES_4STAR = [
  'Cảm ơn bạn đã đánh giá và góp ý chân thành ạ! Khung giờ cao điểm cuối tuần lượng đơn tăng cao nên quán xin ghi nhận để tối ưu khâu điều phối giao nhanh hơn ở lần tới nhé.',
  'Dạ Pizza & Pasta Inn cảm ơn phản hồi của bạn! Lần đặt tiếp theo bạn có thể ghi chú mức độ cay/đậm vị ở phần ghi chú món để bếp điều chỉnh chuẩn gu mình nhất ạ.',
];

const SHOP_REPLIES_CONSTRUCTIVE = [
  'Pizza & Pasta Inn thành thật xin lỗi bạn vì trải nghiệm chưa trọn vẹn trong đơn hàng này. Quán đã làm việc lại với bộ phận đóng gói và giao nhận để kiểm soát nhiệt độ món ăn kỹ lưỡng hơn. Rất mong có cơ hội phục vụ bạn tốt hơn ở lần tới ạ!',
  'Dạ cửa hàng rất tiếc về sự bất tiện bạn gặp phải và xin tiếp thu toàn bộ góp ý để chấn chỉnh quy trình kiểm đơn trước khi xuất bếp. Cảm ơn bạn đã phản hồi giúp quán hoàn thiện hơn ạ.',
];

function checkUploadExists(relPath: string | null | undefined): boolean {
  if (!relPath || !relPath.startsWith('/uploads/')) return false;
  const fullPath = path.join(__dirname, '..', relPath.replace(/^\//, ''));
  return fs.existsSync(fullPath);
}

async function syncSequences() {
  await prisma.$executeRawUnsafe(`
    SELECT setval(
      pg_get_serial_sequence('users', 'user_id'),
      COALESCE((SELECT MAX(user_id) FROM users), 1),
      true
    );
  `);
  await prisma.$executeRawUnsafe(`
    SELECT setval(
      pg_get_serial_sequence('shop_reviews', 'review_id'),
      COALESCE((SELECT MAX(review_id) FROM shop_reviews), 1),
      true
    );
  `);
  await prisma.$executeRawUnsafe(`
    SELECT setval(
      pg_get_serial_sequence('review_item_ratings', 'id'),
      COALESCE((SELECT MAX(id) FROM review_item_ratings), 1),
      true
    );
  `);
}

async function main() {
  console.log('=== Seeding realistic customer reviews & item ratings ===');

  // 1. Clean up any previously seeded reviews from this script (idempotent re-run)
  const existingSeededUsers = await prisma.user.findMany({
    where: { email: { endsWith: SEED_EMAIL_SUFFIX } },
    select: { user_id: true },
  });

  if (existingSeededUsers.length > 0) {
    const seededUserIds = existingSeededUsers.map((u) => u.user_id);
    const deletedReviews = await prisma.shopReview.deleteMany({
      where: { user_id: { in: seededUserIds } },
    });
    await prisma.order.updateMany({
      where: { user_id: { in: seededUserIds } },
      data: { user_id: null },
    });
    console.log(`Cleaned ${deletedReviews.count} previously seeded reviews for clean re-seed.`);
  }

  // 2. Ensure 16 realistic customer User accounts exist
  const defaultPasswordHash = await bcrypt.hash('Customer@123', 10);
  const seededUsers: { user_id: number; username: string; email: string; phone: string; matchOrderName?: string }[] = [];

  for (let i = 0; i < CUSTOMER_SPECS.length; i++) {
    const spec = CUSTOMER_SPECS[i];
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
          created_at: new Date(Date.UTC(2026, 5, 1 + i, 8, 30, 0)),
        },
      });
    }
    seededUsers.push({
      user_id: user.user_id,
      username: spec.username,
      email: spec.email,
      phone: spec.phone,
      matchOrderName: spec.matchOrderName,
    });
  }

  const userByOrderName = new Map<string, typeof seededUsers[number]>();
  seededUsers.forEach((u) => {
    if (u.matchOrderName) userByOrderName.set(u.matchOrderName.trim().toLowerCase(), u);
  });
  const extraUsers = seededUsers.filter((u) => !u.matchOrderName);

  // 3. Query completed unreviewed guest orders between 2026-07-15 and 2026-11-11T12:00:00Z
  const cutoffDate = new Date('2026-11-11T12:00:00.000Z');
  const startDate = new Date('2026-07-15T00:00:00.000Z');

  const candidateOrders = await prisma.order.findMany({
    where: {
      order_status: 'completed',
      user_id: null,
      created_at: { gte: startDate, lte: cutoffDate },
      reviews: { none: {} },
    },
    include: {
      items: {
        include: {
          dish_price: {
            include: {
              dish: {
                include: { category: true },
              },
            },
          },
          combo: true,
        },
      },
    },
    orderBy: { created_at: 'desc' },
    take: 900,
  });

  // Filter orders that have at least 1 valid non-excluded dish (preferring orders with main food dishes)
  const validCandidates = candidateOrders
    .map((order) => {
      const uniqueDishes = new Map<
        string,
        { dish_id: number; dish_name: string; dish_image: string | null; category_name: string }
      >();

      for (const item of order.items) {
        if (item.combo && item.combo.is_active) {
          uniqueDishes.set(item.combo.combo_name, {
            dish_id: item.combo.combo_id,
            dish_name: item.combo.combo_name,
            dish_image: item.combo.image_combo || null,
            category_name: 'Combo',
          });
          continue;
        }
        const d = item.dish_price?.dish;
        if (!d || EXCLUDED_DISH_IDS.has(d.dish_id) || !d.dish_status) continue;
        if (!uniqueDishes.has(d.dish_name)) {
          uniqueDishes.set(d.dish_name, {
            dish_id: d.dish_id,
            dish_name: d.dish_name,
            dish_image: d.image || null,
            category_name: d.category?.category_name || 'Pizza',
          });
        }
      }

      // Sort food items before drinks so main dishes appear first in comments & ratings
      const itemsList = Array.from(uniqueDishes.values()).sort((a, b) => {
        const aDrink = a.category_name.toLowerCase().includes('drink') ? 1 : 0;
        const bDrink = b.category_name.toLowerCase().includes('drink') ? 1 : 0;
        return aDrink - bDrink;
      });

      const hasMainFood = itemsList.some((i) => !i.category_name.toLowerCase().includes('drink'));
      return { order, itemsList, hasMainFood };
    })
    .filter((entry) => entry.itemsList.length >= 1 && entry.hasMainFood);

  // Pick 48 well-spaced orders across the 4-month window so dates & dishes are diverse
  const TARGET_COUNT = 48;
  const step = Math.max(1, Math.floor(validCandidates.length / TARGET_COUNT));
  const selectedEntries: typeof validCandidates = [];
  const usedOrderIds = new Set<number>();

  for (let i = 0; i < validCandidates.length && selectedEntries.length < TARGET_COUNT; i += step) {
    const entry = validCandidates[i];
    if (!usedOrderIds.has(entry.order.order_id)) {
      usedOrderIds.add(entry.order.order_id);
      selectedEntries.push(entry);
    }
  }
  for (const entry of validCandidates) {
    if (selectedEntries.length >= TARGET_COUNT) break;
    if (!usedOrderIds.has(entry.order.order_id)) {
      usedOrderIds.add(entry.order.order_id);
      selectedEntries.push(entry);
    }
  }

  // Deterministic rating pattern across 48 reviews:
  // 32 x 5-star, 11 x 4-star, 3 x 3-star, 2 x 2-star (1 visible, 1 hidden)
  const ratingPlan: { targetStar: number; isVisible: boolean; withReply: boolean; withPhoto: boolean }[] = [
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 4, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 4, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 3, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 4, isVisible: true, withReply: true, withPhoto: false },

    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 4, isVisible: true, withReply: false, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 2, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: true },
    { targetStar: 4, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 3, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: false },

    { targetStar: 4, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: true },
    { targetStar: 4, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 2, isVisible: false, withReply: false, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 4, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 4, isVisible: true, withReply: true, withPhoto: false },

    { targetStar: 5, isVisible: true, withReply: false, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 3, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 4, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 4, isVisible: true, withReply: true, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: true },
    { targetStar: 5, isVisible: true, withReply: false, withPhoto: false },
    { targetStar: 5, isVisible: true, withReply: true, withPhoto: false },
  ];

  let createdReviewsCount = 0;
  let createdItemRatingsCount = 0;

  for (let idx = 0; idx < selectedEntries.length; idx++) {
    const { order, itemsList } = selectedEntries[idx];
    const plan = ratingPlan[idx % ratingPlan.length];

    // Assign customer account: rotate extraUsers every 4th review for extra name diversity, else match order's customer_name
    const rawOrderName = (order.customer_name || '').trim().toLowerCase();
    let assignedUser =
      idx % 4 === 3 && extraUsers.length > 0
        ? extraUsers[(idx >> 2) % extraUsers.length]
        : userByOrderName.get(rawOrderName) || seededUsers[idx % seededUsers.length];

    const dishNames = itemsList.map((i) => i.dish_name);
    const categories = itemsList.map((i) => i.category_name);

    // Build per-item ratings whose average rounds to plan.targetStar
    const itemRatingsData = itemsList.map((item, itemIdx) => {
      let itemStar = plan.targetStar;
      if (plan.targetStar === 5 && itemsList.length >= 3 && itemIdx === itemsList.length - 1 && idx % 3 === 0) {
        itemStar = 4; // e.g., [5, 5, 4] -> avg 4.67 -> rounds to 5
      } else if (plan.targetStar === 4 && itemsList.length >= 2 && itemIdx === 0 && idx % 2 === 0) {
        itemStar = 5; // e.g., [5, 4] -> wait: 4.5 rounds to 5! Keep [4, 4] or [5, 4, 4] -> 4.33 -> 4
        if (itemsList.length === 2) itemStar = 4;
      }
      return {
        dish_name: item.dish_name,
        dish_image: item.dish_image,
        rating_star: itemStar,
      };
    });

    const computedAvgStar = Math.round(
      itemRatingsData.reduce((sum, r) => sum + r.rating_star, 0) / itemRatingsData.length
    );

    // Build realistic Vietnamese comment matching star rating & actual ordered dishes
    let comment = '';
    if (computedAvgStar >= 5) {
      comment = buildComment5Star(idx, dishNames, categories);
    } else if (computedAvgStar === 4) {
      comment = buildComment4Star(idx, dishNames);
    } else if (computedAvgStar === 3) {
      comment = buildComment3Star(idx, dishNames);
    } else {
      comment = buildComment2Star(idx, dishNames);
    }

    // Build shop_reply if planned
    let shopReply: string | null = null;
    if (plan.withReply) {
      if (computedAvgStar >= 5) {
        shopReply = SHOP_REPLIES_POSITIVE[idx % SHOP_REPLIES_POSITIVE.length];
      } else if (computedAvgStar === 4) {
        shopReply = SHOP_REPLIES_4STAR[idx % SHOP_REPLIES_4STAR.length];
      } else {
        shopReply = SHOP_REPLIES_CONSTRUCTIVE[idx % SHOP_REPLIES_CONSTRUCTIVE.length];
      }
    }

    // Build attached photo URLs (verified existing local dish images from non-drink items in this order)
    let imageUrlJson: string | null = null;
    if (plan.withPhoto) {
      const validPhotos = itemsList
        .filter((i) => !i.category_name.toLowerCase().includes('drink') && checkUploadExists(i.dish_image))
        .slice(0, 2)
        .map((i) => `${API_PUBLIC_BASE}${i.dish_image}`);
      if (validPhotos.length > 0) {
        imageUrlJson = JSON.stringify(validPhotos);
      }
    }

    // Review timestamp: 35 to 210 minutes after order completed_at (or created_at), capped before now
    const baseTime = order.completed_at || order.created_at || new Date('2026-10-15T12:00:00Z');
    const offsetMinutes = 35 + ((idx * 29) % 175);
    const maxAllowedTime = new Date('2026-11-11T14:20:00.000Z');
    const reviewTime = new Date(
      Math.min(baseTime.getTime() + offsetMinutes * 60 * 1000, maxAllowedTime.getTime() - idx * 60000)
    );

    await prisma.$transaction(async (tx) => {
      // Link order to customer user & keep customer_name consistent
      await tx.order.update({
        where: { order_id: order.order_id },
        data: {
          user_id: assignedUser.user_id,
          customer_name: assignedUser.username,
          customer_email: assignedUser.email,
        },
      });

      const createdReview = await tx.shopReview.create({
        data: {
          user_id: assignedUser.user_id,
          order_id: order.order_id,
          rating_star: computedAvgStar,
          comment,
          image_url: imageUrlJson,
          shop_reply: shopReply,
          is_visible: plan.isVisible,
          created_at: reviewTime,
        },
      });

      await tx.reviewItemRating.createMany({
        data: itemRatingsData.map((ir) => ({
          review_id: createdReview.review_id,
          dish_name: ir.dish_name,
          dish_image: ir.dish_image,
          rating_star: ir.rating_star,
        })),
      });

      createdReviewsCount += 1;
      createdItemRatingsCount += itemRatingsData.length;
    });
  }

  await syncSequences();

  const [totalReviews, totalItemRatings, starDist] = await Promise.all([
    prisma.shopReview.count(),
    prisma.reviewItemRating.count(),
    prisma.shopReview.groupBy({
      by: ['rating_star'],
      _count: { review_id: true },
      orderBy: { rating_star: 'desc' },
    }),
  ]);

  console.log(`Seeded ${createdReviewsCount} new reviews and ${createdItemRatingsCount} dish item ratings.`);
  console.log(`Total in DB -> shop_reviews: ${totalReviews}, review_item_ratings: ${totalItemRatings}`);
  console.log('Star distribution:', starDist);
}

main()
  .catch((err) => {
    console.error('Seed reviews error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
