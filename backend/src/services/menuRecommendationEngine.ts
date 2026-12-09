import prisma from '../lib/prisma';

const EXCLUDED_DISH_IDS = [62, 63, 64, 65];
// Các món bánh mì bơ tỏi đi kèm riêng trong gói Combo (dish_status = false để ẩn khỏi thực đơn món lẻ)
const COMBO_ONLY_BREAD_DISH_IDS = new Set<number>([62, 63, 64]);

export type DietAnswer = 'chay' | 'man' | 'all';
export type SpicyAnswer = 'yes' | 'no';
export type PartySizeAnswer = '1' | '2' | '3_4' | '5_6' | '7_plus';
export type MenuGroupAnswer = 'pizza' | 'spaghetti' | 'gratin' | 'salad' | 'combo' | 'any';

export type AllergenKey =
  | 'seafood'
  | 'beef'
  | 'chicken'
  | 'sausage'
  | 'sweet_potato'
  | 'potato'
  | 'olive'
  | 'mushroom'
  | 'green_pepper'
  | 'tomato';

export interface CanonicalIngredientDef {
  key: string;
  labelVi: string;
  labelEn: string;
  allergenGroup?: AllergenKey;
  isMeatOrSeafood?: boolean;
  isSpicy?: boolean;
  matchToken: (normalizedClause: string) => boolean;
}

/**
 * Từ điển chuẩn hóa toàn bộ nguyên liệu thực tế trong trường dishes.ingredient
 * (bao gồm xử lý các biến thể chính tả trong CSDL như Saugage, Souce, Parmersan, Thoudsand...)
 */
export const CANONICAL_INGREDIENTS: CanonicalIngredientDef[] = [
  {
    key: 'shrimp',
    labelVi: 'Tôm (Shrimp)',
    labelEn: 'Shrimp',
    allergenGroup: 'seafood',
    isMeatOrSeafood: true,
    matchToken: (s) => /\bshrimp\b/i.test(s),
  },
  {
    key: 'squid',
    labelVi: 'Mực (Squid)',
    labelEn: 'Squid',
    allergenGroup: 'seafood',
    isMeatOrSeafood: true,
    matchToken: (s) => /\bsquid\b/i.test(s),
  },
  {
    key: 'tuna',
    labelVi: 'Cá ngừ (Tuna)',
    labelEn: 'Tuna',
    allergenGroup: 'seafood',
    isMeatOrSeafood: true,
    matchToken: (s) => /\btuna\b/i.test(s),
  },
  {
    key: 'beef',
    labelVi: 'Thịt bò (Beef, Beefsteak)',
    labelEn: 'Beef / Beefsteak',
    allergenGroup: 'beef',
    isMeatOrSeafood: true,
    matchToken: (s) => /\b(beef|beefsteak)\b/i.test(s),
  },
  {
    key: 'chicken',
    labelVi: 'Thịt gà (Chicken)',
    labelEn: 'Chicken',
    allergenGroup: 'chicken',
    isMeatOrSeafood: true,
    matchToken: (s) => /\bchicken\b/i.test(s),
  },
  {
    key: 'pepperoni',
    labelVi: 'Xúc xích Pepperoni',
    labelEn: 'Pepperoni',
    allergenGroup: 'sausage',
    isMeatOrSeafood: true,
    matchToken: (s) => /\bpepperoni\b/i.test(s),
  },
  {
    key: 'sausage',
    labelVi: 'Xúc xích (Sausage)',
    labelEn: 'Sausage',
    allergenGroup: 'sausage',
    isMeatOrSeafood: true,
    matchToken: (s) => /\b(sausage|saugage)\b/i.test(s),
  },
  {
    key: 'bacon',
    labelVi: 'Thịt xông khói (Bacon)',
    labelEn: 'Bacon',
    isMeatOrSeafood: true,
    matchToken: (s) => /\bbacon\b/i.test(s),
  },
  {
    key: 'ham',
    labelVi: 'Thịt nguội (Ham)',
    labelEn: 'Ham',
    isMeatOrSeafood: true,
    matchToken: (s) => /\bham\b/i.test(s),
  },
  {
    key: 'sweet_potato',
    labelVi: 'Khoai lang (Sweet potato)',
    labelEn: 'Sweet Potato',
    allergenGroup: 'sweet_potato',
    matchToken: (s) => /\bsweet\s+potato\b/i.test(s),
  },
  {
    key: 'potato',
    labelVi: 'Khoai tây (Potato)',
    labelEn: 'Potato',
    allergenGroup: 'potato',
    matchToken: (s) => {
      const stripped = s.replace(/\bsweet\s+potato\b/gi, '');
      return /\bpotato\b/i.test(stripped);
    },
  },
  {
    key: 'olive',
    labelVi: 'Ô liu (Olive)',
    labelEn: 'Olive',
    allergenGroup: 'olive',
    matchToken: (s) => /\bolive\b/i.test(s),
  },
  {
    key: 'mushroom',
    labelVi: 'Nấm (Mushroom)',
    labelEn: 'Mushroom',
    allergenGroup: 'mushroom',
    matchToken: (s) => /\bmushroom\b/i.test(s),
  },
  {
    key: 'green_pepper',
    labelVi: 'Ớt chuông xanh (Green pepper)',
    labelEn: 'Green Pepper',
    allergenGroup: 'green_pepper',
    matchToken: (s) => /\bgreen\s+pepper\b/i.test(s),
  },
  {
    key: 'tomato',
    labelVi: 'Cà chua / Sốt cà chua (Tomato)',
    labelEn: 'Tomato / Tomato Sauce',
    allergenGroup: 'tomato',
    matchToken: (s) => /\btomato\b/i.test(s),
  },
  {
    key: 'mozzarella',
    labelVi: 'Phô mai Mozzarella',
    labelEn: 'Mozzarella Cheese',
    matchToken: (s) => /\bmozzarella\b/i.test(s),
  },
  {
    key: 'parmesan',
    labelVi: 'Phô mai Parmesan',
    labelEn: 'Parmesan Cheese',
    matchToken: (s) => /\b(parmesan|parmersan)\b/i.test(s),
  },
  {
    key: 'cream_sauce',
    labelVi: 'Sốt kem (Cream sauce)',
    labelEn: 'Cream Sauce',
    matchToken: (s) => /\bcream\s+(sauce|souce)\b/i.test(s),
  },
  {
    key: 'bbq_sauce',
    labelVi: 'Sốt BBQ (BBQ sauce)',
    labelEn: 'BBQ Sauce',
    matchToken: (s) => /\bbbq\s+(sauce|souce)\b/i.test(s),
  },
  {
    key: 'mayonnaise',
    labelVi: 'Sốt Mayonnaise',
    labelEn: 'Mayonnaise',
    matchToken: (s) => /\b(mayonnaise|thoudsand\s+island|thousand\s+island)\b/i.test(s),
  },
  {
    key: 'onion',
    labelVi: 'Hành tây (Onion)',
    labelEn: 'Onion',
    matchToken: (s) => /\bonion\b/i.test(s),
  },
  {
    key: 'corn',
    labelVi: 'Bắp ngọt (Corn)',
    labelEn: 'Corn',
    matchToken: (s) => /\bcorn\b/i.test(s),
  },
  {
    key: 'broccoli',
    labelVi: 'Bông cải xanh (Broccoli)',
    labelEn: 'Broccoli',
    matchToken: (s) => /\bbroccoli\b/i.test(s),
  },
  {
    key: 'carrot',
    labelVi: 'Cà rốt (Carrot)',
    labelEn: 'Carrot',
    matchToken: (s) => /\bcarrot\b/i.test(s),
  },
  {
    key: 'pineapple',
    labelVi: 'Thơm / Dứa (Pineapple)',
    labelEn: 'Pineapple',
    matchToken: (s) => /\bpineapple\b/i.test(s),
  },
  {
    key: 'kimchi',
    labelVi: 'Kim chi',
    labelEn: 'Kimchi',
    isSpicy: true,
    matchToken: (s) => /\bkim\s*chi\b/i.test(s),
  },
  {
    key: 'salad_greens',
    labelVi: 'Rau xà lách & Bắp cải (Salad)',
    labelEn: 'Salad Greens & Cabbage',
    matchToken: (s) => /\b(salad|vegetable|cabbage)\b/i.test(s),
  },
  {
    key: 'balsamic',
    labelVi: 'Giấm Balsamic',
    labelEn: 'Balsamic Vinegar',
    matchToken: (s) => /\bbalsamic\b/i.test(s),
  },
  {
    key: 'chili_spicy',
    labelVi: 'Ớt cay & Sốt Tabasco',
    labelEn: 'Chili & Tabasco Sauce',
    isSpicy: true,
    matchToken: (s) => /\b(chili|chilli|tabasco)\b/i.test(s),
  },
];

const INGREDIENT_BY_KEY = new Map<string, CanonicalIngredientDef>(
  CANONICAL_INGREDIENTS.map((item) => [item.key, item])
);

/**
 * 10 nhóm nguyên liệu dị ứng ở Câu 2 theo đúng tài liệu CN_GoiY_Truongg.docx
 */
const ALLERGEN_TESTERS: Record<AllergenKey, (ingredientText: string, dishName?: string) => boolean> = {
  seafood: (ing) => /\b(shrimp|squid|tuna|seafood)\b/i.test(ing),
  beef: (ing) => /\b(beef|beefsteak)\b/i.test(ing),
  chicken: (ing, name = '') =>
    /\bchicken\b/i.test(ing) || (!ing.trim() && /\b(chicken|bbq\s*wing|wing)\b/i.test(name)),
  sausage: (ing) => /\b(pepperoni|sausage|saugage)\b/i.test(ing),
  sweet_potato: (ing) => /\bsweet\s+potato\b/i.test(ing),
  potato: (ing, name = '') => {
    const cleaned = ing.replace(/\bsweet\s+potato\b/gi, '');
    return /\bpotato\b/i.test(cleaned) || (!ing.trim() && /\bfrench\s*fries\b/i.test(name));
  },
  olive: (ing) => /\bolive\b/i.test(ing),
  mushroom: (ing) => /\bmushroom\b/i.test(ing),
  green_pepper: (ing) => /\bgreen\s+pepper\b/i.test(ing),
  tomato: (ing) => /\btomato\b/i.test(ing),
};

/**
 * Nhận diện thành phần tạo vị cay ở Câu 3 (Chili, Dry Chilli, Chilli Powder, Tabasco Sauce, Kim Chi)
 */
export function hasSpicyIngredient(ingredientText?: string | null, dishName?: string | null): boolean {
  const ing = ingredientText || '';
  const name = dishName || '';
  if (/\b(chili|chilli|dry\s+chilli|dry\s+chili|chilli\s+powder|chili\s+powder|tabasco|kim\s*chi|kimchi|spicy)\b/i.test(ing)) {
    return true;
  }
  if (/\b(kim\s*chi|kimchi|hot\s+pizza|spicy)\b/i.test(name)) {
    return true;
  }
  return false;
}

/**
 * Tách và chuẩn hóa thành phần nguyên liệu từ trường dishes.ingredient
 */
export function extractCanonicalIngredientKeys(ingredientText?: string | null): string[] {
  if (!ingredientText || !ingredientText.trim() || ingredientText.trim().toLowerCase() === 'null') {
    return [];
  }
  const normalizedFull = ingredientText.replace(/\s+/g, ' ').trim();
  const matchedKeys: string[] = [];

  for (const def of CANONICAL_INGREDIENTS) {
    if (def.matchToken(normalizedFull)) {
      matchedKeys.push(def.key);
    }
  }

  // Giữ thêm token nguyên bản nếu có nguyên liệu mới do Admin nhập ngoài từ điển
  const parts = normalizedFull
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const anyMatched = CANONICAL_INGREDIENTS.some((def) => def.matchToken(part));
    if (!anyMatched) {
      const customKey = `raw_${part.toLowerCase().replace(/[^a-z0-9\u00C0-\u1EF9]+/gi, '_')}`;
      if (!matchedKeys.includes(customKey)) {
        matchedKeys.push(customKey);
      }
    }
  }

  return matchedKeys;
}

export function getIngredientLabelVi(key: string): string {
  const def = INGREDIENT_BY_KEY.get(key);
  if (def) return def.labelVi;
  return key.replace(/^raw_/, '').replace(/_/g, ' ');
}

export function getIngredientLabelEn(key: string): string {
  const def = INGREDIENT_BY_KEY.get(key);
  if (def) return def.labelEn;
  return key.replace(/^raw_/, '').replace(/_/g, ' ');
}

function dishViolatesAllergies(
  ingredientText: string | null | undefined,
  dishName: string,
  allergies: AllergenKey[]
): boolean {
  if (!allergies || allergies.length === 0) return false;
  const ing = ingredientText || '';
  return allergies.some((aKey) => {
    const tester = ALLERGEN_TESTERS[aKey];
    return tester ? tester(ing, dishName) : false;
  });
}

function isDrinkCategoryName(catName?: string | null): boolean {
  if (!catName) return false;
  const lower = catName.toLowerCase();
  return lower.includes('drink') || lower.includes('uống');
}

function isPizzaCategory(categoryId?: number | null, catName?: string | null): boolean {
  if (categoryId === 1) return true;
  return Boolean(catName && catName.toLowerCase().includes('pizza'));
}

function mapDishToMenuGroup(
  categoryId?: number | null,
  catName?: string | null,
  dishName?: string | null
): Exclude<MenuGroupAnswer, 'combo' | 'any'> | 'other' {
  const cLower = (catName || '').toLowerCase();
  const dLower = (dishName || '').toLowerCase();
  if (categoryId === 1 || cLower.includes('pizza')) return 'pizza';
  if (categoryId === 3 || cLower.includes('spaghetti')) return 'spaghetti';
  if (categoryId === 2 || cLower.includes('gratin') || cLower.includes('risotto')) return 'gratin';
  if (categoryId === 4 || cLower.includes('salad')) {
    // Trong danh mục Salad / Side Dish, nếu khách chọn riêng "Salad" thì khớp các món Salad
    if (dLower.includes('salad')) return 'salad';
    return 'other';
  }
  return 'other';
}

// ============================================================================
// CHỨC NĂNG 1: GỢI Ý MÓN ĂN TƯƠNG TỰ (Dựa vào categories và dishes.ingredient)
// ============================================================================
export async function getSimilarDishesByIngredient(dishId: number, limit = 4) {
  const target = await prisma.dish.findUnique({
    where: { dish_id: dishId },
    include: {
      category: true,
      prices: { include: { size: true, crust: true } },
    },
  });

  if (!target || !target.ingredient || !target.ingredient.trim()) {
    return [];
  }

  const targetKeys = extractCanonicalIngredientKeys(target.ingredient);
  if (targetKeys.length === 0) return [];
  const targetSet = new Set(targetKeys);

  const candidates = await prisma.dish.findMany({
    where: {
      dish_status: true,
      dish_id: { notIn: [dishId, ...EXCLUDED_DISH_IDS] },
      ingredient: { not: null },
    },
    include: {
      category: true,
      prices: { include: { size: true, crust: true } },
    },
  });

  const scored: any[] = [];

  for (const cand of candidates) {
    if (!cand.ingredient || !cand.ingredient.trim()) continue;
    if (cand.dish_name.toLowerCase().includes('half')) continue;

    const candKeys = extractCanonicalIngredientKeys(cand.ingredient);
    if (candKeys.length === 0) continue;

    const sharedKeys = candKeys.filter((k) => targetSet.has(k));
    if (sharedKeys.length === 0) continue;

    const unionSize = new Set([...targetKeys, ...candKeys]).size;
    if (unionSize === 0) continue;

    const similarityPercent = Math.round((sharedKeys.length / unionSize) * 100);
    if (similarityPercent <= 0) continue;

    const sameCategory = cand.category_id === target.category_id;

    const validPrices = [...(cand.prices || [])]
      .filter((p) => Number(p.dish_price) > 0)
      .sort((a, b) => Number(a.dish_price) - Number(b.dish_price))
      .map((p) => ({
        dish_price_id: p.dish_price_id,
        size_id: p.size_id ?? null,
        crust_id: p.crust_id ?? null,
        size_name: p.size?.size_name || '',
        crust_name: p.crust?.crust_name || '',
        dish_price: Number(p.dish_price),
      }));
    if (validPrices.length === 0) continue;

    const sharedLabelsVi = sharedKeys.map(getIngredientLabelVi);
    const sharedLabelsEn = sharedKeys.map(getIngredientLabelEn);

    // Ưu tiên món cùng danh mục có tỷ lệ tương đồng nguyên liệu cao
    const rankScore = similarityPercent + (sameCategory ? 15 : 0);

    scored.push({
      dish_id: cand.dish_id,
      dish_name: cand.dish_name,
      category_id: cand.category_id,
      category: cand.category?.category_name || '',
      ingredient: cand.ingredient || '',
      dish_type: cand.dish_type || 'man',
      image: cand.image || null,
      price: validPrices[0].dish_price,
      dish_price_id: validPrices[0].dish_price_id,
      prices: validPrices,
      same_category: sameCategory,
      similarity_percent: similarityPercent,
      shared_count: sharedKeys.length,
      shared_ingredients_vi: sharedLabelsVi,
      shared_ingredients_en: sharedLabelsEn,
      reason: `Tương đồng ${similarityPercent}% nguyên liệu`,
      _rankScore: rankScore,
    });
  }

  scored.sort((a, b) => {
    if (b._rankScore !== a._rankScore) return b._rankScore - a._rankScore;
    if (b.similarity_percent !== a.similarity_percent) {
      return b.similarity_percent - a.similarity_percent;
    }
    return b.shared_count - a.shared_count;
  });

  return scored.slice(0, limit).map(({ _rankScore, ...rest }) => rest);
}

// ============================================================================
// CHỨC NĂNG 3: GỢI Ý MÓN ĂN CHAY (Truy vấn trực tiếp dishes.dish_type = 'chay')
// ============================================================================
export async function getVegetarianDishes() {
  const dishes = await prisma.dish.findMany({
    where: {
      dish_status: true,
      dish_type: 'chay',
      dish_id: { notIn: EXCLUDED_DISH_IDS },
    },
    include: {
      category: true,
      prices: { include: { size: true, crust: true } },
    },
    orderBy: [{ category_id: 'asc' }, { dish_id: 'asc' }],
  });

  return dishes.filter((d) => !d.dish_name.toLowerCase().includes('half'));
}

// ============================================================================
// CHỨC NĂNG 5: GỢI Ý MÓN ĂN PHÙ HỢP (Khảo sát 6 câu hỏi lọc + chấm điểm thang 100)
// ============================================================================
export interface SuitableSurveyInput {
  diet: DietAnswer; // Câu 1: 'chay' | 'man' | 'all'
  allergies: AllergenKey[]; // Câu 2: danh sách dị ứng
  canEatSpicy: SpicyAnswer; // Câu 3: 'yes' | 'no'
  partySize: PartySizeAnswer; // Câu 4: '1' | '2' | '3_4' | '5_6' | '7_plus'
  categories: MenuGroupAnswer[]; // Câu 5: ['pizza', 'spaghetti', 'gratin', 'salad', 'combo'] hoặc ['any']
  favoriteIngredients?: string[]; // Câu 6: danh sách key nguyên liệu yêu thích
}

function normalizeSelectedCategories(cats?: MenuGroupAnswer[]): Set<MenuGroupAnswer> {
  if (!cats || cats.length === 0 || cats.includes('any')) {
    return new Set<MenuGroupAnswer>(['any']);
  }
  return new Set(cats);
}

function evaluateComboEligibility(
  combo: any,
  input: Omit<SuitableSurveyInput, 'favoriteIngredients'>
): {
  eligible: boolean;
  hasPizzaLargeOption: boolean;
  validGroups: Array<{ grp: any; validItemsInGroup: any[] }>;
} {
  const allergies = input.allergies || [];
  const partySize = input.partySize || '3_4';
  const excludeComboWithPizzaLarge = partySize === '1' || partySize === '2';

  const hasPizzaLargeOption = (combo.groups || []).some((grp: any) => {
    const gLower = String(grp.group_name || '').toLowerCase();
    if (/\bpizza\b/i.test(gLower) && /\blarge\b/i.test(gLower)) return true;
    return (grp.combo_items || []).some((ci: any) => {
      const d = ci.dish_price?.dish;
      const sz = ci.dish_price?.size?.size_name || '';
      return (
        d &&
        isPizzaCategory(d.category_id, d.category?.category_name) &&
        (sz.toLowerCase() === 'large' || ci.dish_price?.size_id === 2)
      );
    });
  });

  if (excludeComboWithPizzaLarge && hasPizzaLargeOption) {
    return { eligible: false, hasPizzaLargeOption, validGroups: [] };
  }

  let hasAtLeastOneMeatOption = false;
  const validGroups: Array<{ grp: any; validItemsInGroup: any[] }> = [];

  for (const grp of combo.groups || []) {
    const gLower = String(grp.group_name || '').toLowerCase();
    const isFreeBreadGroup =
      (!grp.combo_items || grp.combo_items.length === 0) &&
      (gLower.includes('garlic bread') ||
        gLower.includes('garilc bread') ||
        gLower.includes('gralic bread'));

    if (isFreeBreadGroup) {
      continue;
    }

    const validItemsInGroup = (grp.combo_items || []).filter((ci: any) => {
      const d = ci.dish_price?.dish;
      if (!d) return false;
      const isComboBreadHelper = COMBO_ONLY_BREAD_DISH_IDS.has(d.dish_id);
      if (!isComboBreadHelper && (!d.dish_status || EXCLUDED_DISH_IDS.includes(d.dish_id))) {
        return false;
      }
      if (String(d.dish_name || '').toLowerCase().includes('half')) return false;

      const isDrink = isDrinkCategoryName(d.category?.category_name);
      if (!isDrink) {
        if (input.diet === 'chay' && d.dish_type !== 'chay') return false;
        if (dishViolatesAllergies(d.ingredient, d.dish_name, allergies)) return false;
        if (input.canEatSpicy === 'no' && hasSpicyIngredient(d.ingredient, d.dish_name)) return false;
      }
      return true;
    });

    if (validItemsInGroup.length === 0) {
      return { eligible: false, hasPizzaLargeOption, validGroups: [] };
    }

    if (
      validItemsInGroup.some((ci: any) => {
        const d = ci.dish_price?.dish;
        return d && !isDrinkCategoryName(d.category?.category_name) && d.dish_type === 'man';
      })
    ) {
      hasAtLeastOneMeatOption = true;
    }

    validGroups.push({ grp, validItemsInGroup });
  }

  if (input.diet === 'man' && !hasAtLeastOneMeatOption) {
    return { eligible: false, hasPizzaLargeOption, validGroups: [] };
  }

  return { eligible: true, hasPizzaLargeOption, validGroups };
}

/**
 * Lấy danh sách nguyên liệu hiển thị ở Câu 6:
 * - Chỉ hiển thị các nguyên liệu thuộc những danh mục món ăn khách đã chọn ở Câu 5
 * - Những nguyên liệu khách đã báo dị ứng ở Câu 2 sẽ KHÔNG xuất hiện trong danh sách lựa chọn
 * - Loại nguyên liệu cay nếu Câu 3 chọn "Không", và loại nguyên liệu thịt/hải sản nếu Câu 1 chọn "Ăn chay"
 */
export async function getCandidateIngredientsForSurvey(input: Omit<SuitableSurveyInput, 'favoriteIngredients'>) {
  const selectedCats = normalizeSelectedCategories(input.categories);
  const isAnyCat = selectedCats.has('any');
  const allergies = input.allergies || [];
  const allergiesSet = new Set<AllergenKey>(allergies);

  const [dishes, combos] = await Promise.all([
    prisma.dish.findMany({
      where: {
        dish_status: true,
        dish_id: { notIn: EXCLUDED_DISH_IDS },
        ingredient: { not: null },
      },
      include: { category: true },
    }),
    isAnyCat || selectedCats.has('combo')
      ? prisma.combo.findMany({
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
                      },
                    },
                  },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const collectedKeys = new Set<string>();

  for (const dish of dishes) {
    if (dish.dish_name.toLowerCase().includes('half')) continue;
    if (isDrinkCategoryName(dish.category?.category_name)) continue;
    if (!isAnyCat) {
      const grp = mapDishToMenuGroup(dish.category_id, dish.category?.category_name, dish.dish_name);
      if (grp === 'other' || !selectedCats.has(grp)) continue;
    }
    if (input.diet === 'chay' && dish.dish_type !== 'chay') continue;
    if (input.diet === 'man' && dish.dish_type !== 'man') continue;
    if (dishViolatesAllergies(dish.ingredient, dish.dish_name, allergies)) continue;
    if (input.canEatSpicy === 'no' && hasSpicyIngredient(dish.ingredient, dish.dish_name)) continue;

    for (const k of extractCanonicalIngredientKeys(dish.ingredient)) {
      collectedKeys.add(k);
    }
  }

  if (isAnyCat || selectedCats.has('combo')) {
    for (const combo of combos) {
      const elig = evaluateComboEligibility(combo, input);
      if (!elig.eligible) continue;
      for (const { validItemsInGroup } of elig.validGroups) {
        for (const ci of validItemsInGroup) {
          const d = ci.dish_price?.dish;
          if (!d) continue;
          for (const k of extractCanonicalIngredientKeys(d.ingredient)) {
            collectedKeys.add(k);
          }
        }
      }
    }
  }

  const availableOptions = CANONICAL_INGREDIENTS.filter((def) => {
    if (!collectedKeys.has(def.key)) return false;
    // Ẩn tuyệt đối nguyên liệu khách đã báo dị ứng ở Câu 2
    if (def.allergenGroup && allergiesSet.has(def.allergenGroup)) return false;
    // Nếu khách chọn Ăn chay ở Câu 1, không gợi ý chọn nguyên liệu thịt/hải sản ở Câu 6
    if (input.diet === 'chay' && def.isMeatOrSeafood) return false;
    // Nếu khách chọn Không ăn cay ở Câu 3, không hiển thị Ớt cay ở Câu 6
    if (input.canEatSpicy === 'no' && def.isSpicy) return false;
    return true;
  }).map((def) => ({
    key: def.key,
    labelVi: def.labelVi,
    labelEn: def.labelEn,
  }));

  return availableOptions;
}

/**
 * Thực thi lọc bắt buộc (Câu 1 -> Câu 5) và chấm điểm thang 100 ở Câu 6
 */
export async function evaluateSuitableDishes(input: SuitableSurveyInput) {
  const selectedCats = normalizeSelectedCategories(input.categories);
  const isAnyCat = selectedCats.has('any');
  const allergies = input.allergies || [];
  const partySize = input.partySize || '3_4';

  const excludePizzaLarge = partySize === '1' || partySize === '2';
  const excludePizzaRegular = partySize === '5_6' || partySize === '7_plus';

  // Tập nguyên liệu tiêu chí đối chiếu ở Câu 6
  const criteriaOptions = await getCandidateIngredientsForSurvey({
    diet: input.diet,
    allergies,
    canEatSpicy: input.canEatSpicy,
    partySize,
    categories: input.categories,
  });
  const allowedCriteriaKeySet = new Set(criteriaOptions.map((o) => o.key));
  const totalCriteriaCount = criteriaOptions.length;

  const validFavorites = (input.favoriteIngredients || []).filter((k) =>
    allowedCriteriaKeySet.has(k)
  );
  const favoriteSet = new Set(validFavorites);
  const skippedFavoriteScoring = favoriteSet.size === 0;

  const [dishes, combos] = await Promise.all([
    prisma.dish.findMany({
      where: {
        dish_status: true,
        dish_id: { notIn: EXCLUDED_DISH_IDS },
      },
      include: {
        category: true,
        prices: { include: { size: true, crust: true } },
      },
      orderBy: [{ category_id: 'asc' }, { dish_id: 'asc' }],
    }),
    isAnyCat || selectedCats.has('combo')
      ? prisma.combo.findMany({
          where: { is_active: true },
          include: {
            groups: {
              orderBy: { group_id: 'asc' },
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
        })
      : Promise.resolve([]),
  ]);

  const results: any[] = [];

  // ── 1. Đánh giá các món lẻ (Dishes) ──
  for (const dish of dishes) {
    if (dish.dish_name.toLowerCase().includes('half')) continue;
    const catName = dish.category?.category_name || '';

    // Bỏ đồ uống đóng lon khi tư vấn món ăn
    if (isDrinkCategoryName(catName)) continue;

    // Câu 5: Lọc nhóm danh mục món ăn
    if (!isAnyCat) {
      const grp = mapDishToMenuGroup(dish.category_id, catName, dish.dish_name);
      if (grp === 'other' || !selectedCats.has(grp)) continue;
    }

    // Câu 1: Chay / Mặn dựa trên dishes.dish_type
    if (input.diet === 'chay' && dish.dish_type !== 'chay') continue;
    if (input.diet === 'man' && dish.dish_type !== 'man') continue;

    // Câu 2: Loại bỏ món chứa nguyên liệu dị ứng
    if (dishViolatesAllergies(dish.ingredient, dish.dish_name, allergies)) continue;

    // Câu 3: Loại bỏ món cay nếu khách chọn "Không"
    if (input.canEatSpicy === 'no' && hasSpicyIngredient(dish.ingredient, dish.dish_name)) continue;

    // Câu 4: Lọc theo kích thước Pizza tương ứng số người dùng bữa
    const isPizza = isPizzaCategory(dish.category_id, catName);
    let filteredPrices = [...(dish.prices || [])]
      .filter((p) => Number(p.dish_price) > 0)
      .map((p) => ({
        dish_price_id: p.dish_price_id,
        size_id: p.size_id ?? null,
        crust_id: p.crust_id ?? null,
        size_name: p.size?.size_name || '',
        crust_name: p.crust?.crust_name || '',
        dish_price: Number(p.dish_price),
      }));

    let appliedSizeBadge: string | null = null;
    if (isPizza) {
      if (excludePizzaLarge) {
        filteredPrices = filteredPrices.filter(
          (p) => p.size_name.toLowerCase() !== 'large' && p.size_id !== 2
        );
        appliedSizeBadge = 'Size R';
      } else if (excludePizzaRegular) {
        filteredPrices = filteredPrices.filter(
          (p) => p.size_name.toLowerCase() !== 'regular' && p.size_id !== 1
        );
        appliedSizeBadge = 'Size L';
      }
    }

    filteredPrices.sort((a, b) => a.dish_price - b.dish_price);
    if (filteredPrices.length === 0) continue;

    // Câu 6: Chấm điểm phù hợp thang 100
    const dishIngKeys = extractCanonicalIngredientKeys(dish.ingredient);
    const matchedFavKeys = dishIngKeys.filter((k) => favoriteSet.has(k));
    const matchedCount = matchedFavKeys.length;
    const suitabilityScore =
      skippedFavoriteScoring || totalCriteriaCount === 0
        ? null
        : Number(((matchedCount / totalCriteriaCount) * 100).toFixed(1));

    results.push({
      item_type: 'dish' as const,
      id: dish.dish_id,
      name: dish.dish_name,
      category_id: dish.category_id,
      category_name: catName,
      dish_type: dish.dish_type || 'man',
      ingredient: dish.ingredient || '',
      image: dish.image || null,
      price: filteredPrices[0].dish_price,
      dish_price_id: filteredPrices[0].dish_price_id,
      prices: filteredPrices,
      applied_size_badge: appliedSizeBadge,
      matched_count: matchedCount,
      total_criteria_count: totalCriteriaCount,
      matched_ingredients_vi: matchedFavKeys.map(getIngredientLabelVi),
      matched_ingredients_en: matchedFavKeys.map(getIngredientLabelEn),
      suitability_score: suitabilityScore,
      skipped_favorite_scoring: skippedFavoriteScoring,
    });
  }

  // ── 2. Đánh giá các gói Combo (khi Câu 5 có chọn "Combo" hoặc "Không có lựa chọn cụ thể") ──
  if (isAnyCat || selectedCats.has('combo')) {
    for (const combo of combos) {
      const elig = evaluateComboEligibility(combo, {
        diet: input.diet,
        allergies,
        canEatSpicy: input.canEatSpicy,
        partySize,
        categories: input.categories,
      });

      if (!elig.eligible) continue;

      const comboMatchedFavSet = new Set<string>();
      if (!skippedFavoriteScoring) {
        for (const { grp, validItemsInGroup } of elig.validGroups) {
          const selectLimit = Math.max(1, grp.max_select || 1);
          const rankedItems = validItemsInGroup
            .map((ci: any) => {
              const keys = extractCanonicalIngredientKeys(ci.dish_price?.dish?.ingredient);
              return keys.filter((k) => favoriteSet.has(k));
            })
            .sort((a: string[], b: string[]) => b.length - a.length)
            .slice(0, selectLimit);

          for (const mList of rankedItems) {
            for (const mk of mList) comboMatchedFavSet.add(mk);
          }
        }
      }

      const matchedFavKeys = Array.from(comboMatchedFavSet);
      const matchedCount = matchedFavKeys.length;
      const suitabilityScore =
        skippedFavoriteScoring || totalCriteriaCount === 0
          ? null
          : Number(((matchedCount / totalCriteriaCount) * 100).toFixed(1));

      results.push({
        item_type: 'combo' as const,
        id: combo.combo_id,
        name: combo.combo_name,
        category_id: combo.category_id ?? 7,
        category_name: 'Combo',
        dish_type: input.diet === 'chay' ? 'chay' : 'man',
        ingredient:
          combo.description ||
          combo.groups.map((g) => g.group_name).join(', '),
        image: combo.image_combo || null,
        price: combo.combo_price,
        dish_price_id: null,
        prices: [],
        applied_size_badge: elig.hasPizzaLargeOption ? 'Combo Size L' : 'Combo Size R',
        matched_count: matchedCount,
        total_criteria_count: totalCriteriaCount,
        matched_ingredients_vi: matchedFavKeys.map(getIngredientLabelVi),
        matched_ingredients_en: matchedFavKeys.map(getIngredientLabelEn),
        suitability_score: suitabilityScore,
        skipped_favorite_scoring: skippedFavoriteScoring,
      });
    }
  }

  // Sắp xếp kết quả theo Điểm phù hợp từ cao xuống thấp (nếu có chọn nguyên liệu yêu thích)
  if (!skippedFavoriteScoring) {
    results.sort((a, b) => {
      const sa = a.suitability_score ?? 0;
      const sb = b.suitability_score ?? 0;
      if (sb !== sa) return sb - sa;
      if (b.matched_count !== a.matched_count) return b.matched_count - a.matched_count;
      return (a.item_type === 'dish' ? 0 : 1) - (b.item_type === 'dish' ? 0 : 1);
    });
  }

  return {
    total_criteria_count: totalCriteriaCount,
    selected_favorites_count: favoriteSet.size,
    skipped_favorite_scoring: skippedFavoriteScoring,
    criteria_options: criteriaOptions,
    items: results,
  };
}
