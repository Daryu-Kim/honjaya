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
  const text = String(value ?? "").trim();
  if (!text) return "";

  const match = text.match(/^(?:alc\.?\s*)?(\d+(?:\.\d+)?)\s*%?$/i);

  return match ? `Alc ${match[1]}%` : text;
}

const DESCRIPTION_ABV_PATTERN =
  /\s*(?:[·•]\s*)?Alc\.?\s*(\d+(?:\.\d+)?)\s*%\s*$/i;

export function splitMenuDescriptionAbv(value) {
  const text = String(value || "").trim();
  const match = text.match(DESCRIPTION_ABV_PATTERN);

  if (!match) {
    return { description: text, abv: "" };
  }

  return {
    description: text.slice(0, match.index).trim(),
    abv: formatMenuAbv(match[1]),
  };
}

export function formatMenuPrice(value) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) return "0원";

  return `${amount.toLocaleString("ko-KR")}원`;
}

export function formatMenuPrintPrice(value) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) return "0";

  return amount.toLocaleString("ko-KR");
}

const COCKTAIL_PRESENTATIONS = {
  signature: {
    title: "Signature",
    subtitle: "EXCLUSIVELY OURS",
    koreanSubtitle: "혼자야 시그니처",
    useScript: true,
  },
  light: {
    title: "Light",
    subtitle: "LIGHT & REFRESHING",
    koreanSubtitle: "혼자야 라이트 칵테일",
    useScript: true,
  },
  medium: {
    title: "Medium",
    subtitle: "BALANCED & SMOOTH",
    koreanSubtitle: "혼자야 미디엄 칵테일",
    useScript: true,
  },
  strong: {
    title: "Strong",
    subtitle: "BOLD & SPIRITED",
    koreanSubtitle: "혼자야 스트롱 칵테일",
    useScript: true,
  },
  intense: {
    title: "Intense",
    subtitle: "DEEP & INTENSE",
    koreanSubtitle: "혼자야 인텐스 칵테일",
    useScript: true,
  },
};

function getCocktailPresentationKey(category) {
  const { name, code } = normalizeCategoryKey(category);
  const combined = `${name} ${code}`;

  if (combined.includes("signature") || combined.includes("시그니처")) {
    return "signature";
  }
  if (combined.includes("light") || combined.includes("라이트")) {
    return "light";
  }
  if (combined.includes("medium") || combined.includes("미디엄")) {
    return "medium";
  }
  if (combined.includes("strong") || combined.includes("스트롱")) {
    return "strong";
  }
  if (combined.includes("intense") || combined.includes("인텐스")) {
    return "intense";
  }

  return "";
}

function getMenuPrintPresentation(category, kind) {
  if (kind === "whisky") {
    return {
      title: "Menu",
      subtitle: "WHISKY COLLECTION",
      koreanSubtitle: "혼자야 위스키 컬렉션",
      useScript: true,
    };
  }

  if (kind === "food") {
    return {
      title: "Food",
      subtitle: "KITCHEN",
      koreanSubtitle: "혼자야 푸드",
      useScript: true,
    };
  }

  if (kind === "cocktail") {
    const key = getCocktailPresentationKey(category);
    if (key) return COCKTAIL_PRESENTATIONS[key];
  }

  const { name, code } = normalizeCategoryKey(category);
  const displayName = String(category?.name || "").trim();

  if (name.includes("샷") || name.includes("shot") || code.includes("shot")) {
    return {
      title: "Shot",
      subtitle: "ONE FOR THE MOMENT",
      koreanSubtitle: "혼자야 샷",
      useScript: true,
    };
  }

  if (
    name.includes("논알콜") ||
    name.includes("무알콜") ||
    name.includes("non") ||
    code.includes("non")
  ) {
    return {
      title: "Zero Proof",
      subtitle: "NON-ALCOHOLIC",
      koreanSubtitle: "혼자야 논알콜",
      useScript: true,
    };
  }

  if (name.includes("맥주") || name.includes("beer") || code.includes("beer")) {
    return {
      title: "Beer",
      subtitle: "COLD & CRISP",
      koreanSubtitle: "혼자야 맥주",
      useScript: true,
    };
  }

  if (
    name.includes("소프트") ||
    name.includes("soft") ||
    code.includes("soft")
  ) {
    return {
      title: "Soft Drink",
      subtitle: "REFRESHING",
      koreanSubtitle: "혼자야 소프트드링크",
      useScript: true,
    };
  }

  return {
    title: displayName || "Menu",
    subtitle: "HONJAYA",
    koreanSubtitle: "",
    useScript: /^[\x20-\x7E]+$/.test(displayName),
  };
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

function mapProduct(product, options = {}) {
  const menuPrint = normalizeMenuPrint(product);
  const content = resolveProductContent(product, {
    description: menuPrint.description,
  });
  const described = splitMenuDescriptionAbv(content.description);
  const abv = formatMenuAbv(menuPrint.abv) || described.abv;

  return {
    id: String(product.id || ""),
    name: String(product.productName || "").trim(),
    price: Math.max(0, Number(product.basePrice ?? product.price ?? 0)),
    abv: options.includeAbv === false ? "" : abv,
    subtitle: content.subtitle,
    description: described.description,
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
      const presentation = getMenuPrintPresentation(category, kind);
      const categoryProducts = sortProducts(
        visibleProducts.filter((product) =>
          getProductCategoryIds(product).has(categoryId)
        )
      ).map((product) => mapProduct(product, { includeAbv: kind !== "food" }));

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
          key: categoryId,
          categoryId,
          title: presentation.title,
          eyebrow: presentation.subtitle,
          presentation,
          layout: "grid",
          kind,
          showJabaekjuNotice: false,
          sections,
        });
        return;
      }

      pages.push({
        id: categoryId,
        key: categoryId,
        categoryId,
        title: presentation.title,
        eyebrow: presentation.subtitle,
        presentation,
        layout: kind === "whisky" ? "whisky" : "grid",
        kind,
        showJabaekjuNotice: kind === "cocktail",
        sections: [{ key: "main", title: "", items: categoryProducts }],
      });
    });

  return pages;
}

const MM_TO_PX = 96 / 25.4;
const GRID_ROW_GAP_PX = 8.5 * MM_TO_PX;
const SECTION_HEAD_BLOCK_PX = 14.5 * MM_TO_PX;
const SECTION_GAP_PX = 5 * MM_TO_PX;
const PAGE_SAFETY_PX = 2 * MM_TO_PX;
const FALLBACK_GRID_ITEM_PX = 32 * MM_TO_PX;
const FALLBACK_WHISKY_ROW_PX = 20 * MM_TO_PX;
const FALLBACK_WHISKY_HEAD_PX = 12 * MM_TO_PX;

function createPaginatedPage(basePage, index, sections) {
  const pageNumber = index + 1;

  return {
    ...basePage,
    key: `${basePage.categoryId || basePage.id}-${pageNumber}`,
    pageInCategory: pageNumber,
    sections,
  };
}

function buildGridRows(items, itemHeights) {
  const rows = [];

  for (let index = 0; index < items.length; index += 2) {
    const rowItems = [items[index]];
    if (items[index + 1]) rowItems.push(items[index + 1]);

    const rowHeight = rowItems.reduce(
      (maxHeight, item) =>
        Math.max(maxHeight, itemHeights[item.id] || FALLBACK_GRID_ITEM_PX),
      0
    );

    rows.push({ items: rowItems, height: rowHeight });
  }

  return rows;
}

function paginateGridPage(page, measurement) {
  const availableHeight = Math.max(
    0,
    measurement.availableHeight - PAGE_SAFETY_PX
  );
  const itemHeights = measurement.itemHeights || {};
  const result = [];
  let currentSections = [];
  let usedHeight = 0;

  const flushPage = () => {
    if (currentSections.length > 0) {
      result.push(createPaginatedPage(page, result.length, currentSections));
    }
    currentSections = [];
    usedHeight = 0;
  };

  page.sections.forEach((section) => {
    const rows = buildGridRows(section.items, itemHeights);
    const hasTitle = Boolean(section.title);
    let sectionStarted = false;

    rows.forEach((row) => {
      const baseCost =
        row.height + (hasTitle && !sectionStarted ? SECTION_HEAD_BLOCK_PX : 0);
      let cost = baseCost;

      if (sectionStarted) {
        cost += GRID_ROW_GAP_PX;
      } else if (currentSections.length > 0) {
        cost += SECTION_GAP_PX;
      }

      if (usedHeight + cost > availableHeight && currentSections.length > 0) {
        flushPage();
        sectionStarted = false;
        cost = row.height + (hasTitle ? SECTION_HEAD_BLOCK_PX : 0);
      }

      if (!sectionStarted) {
        currentSections.push({
          key: section.key,
          title: section.title,
          items: [],
        });
        sectionStarted = true;
      }

      const targetSection = currentSections[currentSections.length - 1];
      targetSection.items.push(...row.items);
      usedHeight += cost;
    });
  });

  flushPage();

  return result.length > 0
    ? result
    : [createPaginatedPage(page, 0, page.sections)];
}

function paginateWhiskyPage(page, measurement) {
  const availableHeight = Math.max(
    0,
    measurement.availableHeight -
      PAGE_SAFETY_PX -
      (measurement.tableHeadHeight || FALLBACK_WHISKY_HEAD_PX)
  );
  const itemHeights = measurement.itemHeights || {};
  const items = page.sections.flatMap((section) => section.items);
  const result = [];
  let currentItems = [];
  let usedHeight = 0;

  const flushPage = () => {
    if (currentItems.length === 0) return;

    result.push(
      createPaginatedPage(page, result.length, [
        { key: "main", title: "", items: currentItems },
      ])
    );
    currentItems = [];
    usedHeight = 0;
  };

  items.forEach((item) => {
    const itemHeight = itemHeights[item.id] || FALLBACK_WHISKY_ROW_PX;

    if (usedHeight + itemHeight > availableHeight && currentItems.length > 0) {
      flushPage();
    }

    currentItems.push(item);
    usedHeight += itemHeight;
  });

  flushPage();

  return result.length > 0
    ? result
    : [createPaginatedPage(page, 0, page.sections)];
}

export function paginateMenuPrintPages(pages = [], measurements = {}) {
  const pageList = Array.isArray(pages) ? pages : [];

  return pageList.flatMap((page) => {
    const measurement = measurements[page.id];

    if (
      !measurement ||
      !Number.isFinite(measurement.availableHeight) ||
      measurement.availableHeight <= 0
    ) {
      return [createPaginatedPage(page, 0, page.sections)];
    }

    if (page.layout === "whisky") {
      return paginateWhiskyPage(page, measurement);
    }

    return paginateGridPage(page, measurement);
  });
}
