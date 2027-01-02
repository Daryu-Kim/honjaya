import { resolveProductContent } from "./productContent";

// 종이 메뉴판 데이터 가공 도우미.
const COCKTAIL_KEYS = new Set([
  "signature",
  "signaturecocktail",
  "cocktailsignature",
  "시그니처",
  "시그니처칵테일",
  "light",
  "lightcocktail",
  "cocktaillight",
  "라이트",
  "라이트칵테일",
  "medium",
  "mediumcocktail",
  "cocktailmedium",
  "미디엄",
  "미디엄칵테일",
  "strong",
  "strongcocktail",
  "cocktailstrong",
  "스트롱",
  "스트롱칵테일",
  "intense",
  "intensecocktail",
  "cocktailintense",
  "인텐스",
  "인텐스칵테일",
]);

export const JABAEKJU_NOTICE = {
  title: "자백주 옵션 +3,000원",
  description: "도수를 더 높여드립니다. 1~2잔이면 알아서 자백하게 됩니다.",
};

export const FOOD_SECTIONS = [
  { key: "COMFORT_MEALS", title: "Comfort Meals" },
  { key: "SWEET_MOMENTS", title: "Sweet Moments" },
];

function normalizeCategoryKey(category) {
  const name = String(category?.name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  const code = String(category?.code || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  return { name, code };
}

export function getMenuPrintCategoryKind(category) {
  const { name, code } = normalizeCategoryKey(category);

  if (COCKTAIL_KEYS.has(name) || COCKTAIL_KEYS.has(code)) {
    return "cocktail";
  }

  if (
    name.includes("whisky") ||
    name.includes("위스키") ||
    code.includes("whisky")
  ) {
    return "whisky";
  }

  if (name.includes("food") || name.includes("푸드") || code === "food") {
    return "food";
  }

  return "default";
}

function getProductCategoryIds(product) {
  const ids = new Set();

  if (product?.categoryId) ids.add(String(product.categoryId));
  if (Array.isArray(product?.categoryIds)) {
    product.categoryIds.filter(Boolean).forEach((id) => ids.add(String(id)));
  }

  return ids;
}

function normalizeMenuPrint(product) {
  return product?.menuPrint &&
    typeof product.menuPrint === "object" &&
    !Array.isArray(product.menuPrint)
    ? product.menuPrint
    : {};
}

export function formatMenuAbv(value) {
  const text = String(value || "").trim();
  if (!text) return "";

  const bare = text.replace(/%$/, "").trim();
  if (/^\d+(\.\d+)?$/.test(bare)) {
    return `Alc ${bare}%`;
  }

  return text;
}

export function formatMenuPrice(value) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) return "0원";

  return `${amount.toLocaleString("ko-KR")}원`;
}

function sortProducts(items) {
  return [...items].sort((a, b) => {
    const orderDiff = Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;

    return String(a.productName || "").localeCompare(
      String(b.productName || ""),
      "ko"
    );
  });
}

function mapProduct(product) {
  const menuPrint = normalizeMenuPrint(product);
  const content = resolveProductContent(product, {
    description: menuPrint.description,
  });

  return {
    id: String(product.id || ""),
    name: String(product.productName || "").trim(),
    price: Math.max(0, Number(product.basePrice ?? product.price ?? 0)),
    abv: formatMenuAbv(menuPrint.abv),
    subtitle: content.subtitle,
    description: content.description,
    featured: menuPrint.featured === true,
    section: String(menuPrint.section || "")
      .trim()
      .toUpperCase(),
  };
}

export function isMenuPrintVisible(product) {
  const menuPrint = normalizeMenuPrint(product);

  return (
    product?.isActive !== false &&
    menuPrint.visible !== false &&
    !product?.deletedAt
  );
}

export function buildMenuPrintCategorySummary({
  categories = [],
  products = [],
  selectedCategoryIds = [],
} = {}) {
  const selectedSet = new Set(selectedCategoryIds.map(String));
  const visibleProducts = Array.isArray(products)
    ? products.filter(isMenuPrintVisible)
    : [];

  return (Array.isArray(categories) ? categories : [])
    .filter((category) => category?.isActive !== false)
    .map((category) => {
      const categoryId = String(category.id || "");
      const count = visibleProducts.filter((product) =>
        getProductCategoryIds(product).has(categoryId)
      ).length;

      return {
        id: categoryId,
        name: String(category.name || "").trim() || "이름 없는 카테고리",
        kind: getMenuPrintCategoryKind(category),
        count,
        selected: selectedSet.has(categoryId),
      };
    });
}

export function buildMenuPrintPages({
  categories = [],
  products = [],
  selectedCategoryIds = [],
} = {}) {
  const selectedSet = new Set(selectedCategoryIds.map(String));
  const visibleProducts = Array.isArray(products)
    ? products.filter(isMenuPrintVisible)
    : [];
  const pages = [];

  (Array.isArray(categories) ? categories : [])
    .filter(
      (category) =>
        category?.isActive !== false &&
        selectedSet.has(String(category.id || ""))
    )
    .forEach((category) => {
      const categoryId = String(category.id || "");
      const kind = getMenuPrintCategoryKind(category);
      const categoryProducts = sortProducts(
        visibleProducts.filter((product) =>
          getProductCategoryIds(product).has(categoryId)
        )
      ).map(mapProduct);

      if (categoryProducts.length === 0) return;

      if (kind === "food") {
        const sections = FOOD_SECTIONS.map((section) => ({
          key: section.key,
          title: section.title,
          items: categoryProducts.filter(
            (item) =>
              (item.section === "SWEET_MOMENTS"
                ? "SWEET_MOMENTS"
                : "COMFORT_MEALS") === section.key
          ),
        })).filter((section) => section.items.length > 0);

        if (sections.length === 0) return;

        pages.push({
          id: categoryId,
          title: String(category.name || "").trim() || "Food",
          eyebrow: "KITCHEN",
          kind,
          showJabaekjuNotice: false,
          sections,
        });
        return;
      }

      pages.push({
        id: categoryId,
        title:
          kind === "whisky"
            ? "WHISKY collection"
            : String(category.name || "").trim() || "MENU",
        eyebrow:
          kind === "cocktail"
            ? "COCKTAIL"
            : kind === "whisky"
            ? "SINGLE MALT & BLENDED"
            : "HONJAYA",
        kind,
        showJabaekjuNotice: kind === "cocktail",
        sections: [{ key: "main", title: "", items: categoryProducts }],
      });
    });

  return pages;
}
