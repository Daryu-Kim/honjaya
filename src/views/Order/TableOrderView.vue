<template>
  <div class="table-order-page">
    <div v-if="loadState === 'loading'" class="page-state">
      <p class="state-eyebrow">HONJAYA TABLE ORDER</p>
      <h1>테이블 정보를 확인하는 중이에요</h1>
      <p>잠시만 기다려 주세요.</p>
    </div>

    <div v-else-if="loadState === 'error'" class="page-state error">
      <p class="state-eyebrow">HONJAYA TABLE ORDER</p>
      <h1>주문 화면을 열 수 없어요</h1>
      <p>{{ loadError }}</p>
      <button
        v-if="canRetry"
        type="button"
        class="retry-button"
        @click="startTabletOrder"
      >
        다시 시도
      </button>
    </div>

    <div v-else class="tablet-shell">
      <header class="tablet-header">
        <div class="brand-block">
          <p class="brand-eyebrow">HONJAYA</p>
          <h1>테이블 오더</h1>
        </div>

        <div class="table-chip">
          <span>테이블</span>
          <strong>{{ tableLabel }}</strong>
        </div>
      </header>

      <div class="tablet-body">
        <aside class="category-panel">
          <p class="panel-label">카테고리</p>

          <div v-if="isLoadingCategories" class="category-state">
            불러오는 중...
          </div>

          <nav v-else class="category-list">
            <button
              v-for="category in categoryTabs"
              :key="category.id"
              type="button"
              class="category-button"
              :class="{ active: activeCategoryId === category.id }"
              @click="selectedCategoryId = category.id"
            >
              <span class="category-name">{{ category.name }}</span>
              <span class="category-count">{{ category.count }}</span>
            </button>
          </nav>

          <div v-if="qrCode" class="qr-card">
            <p class="qr-eyebrow">휴대폰 주문</p>
            <div class="qr-box">
              <svg
                :viewBox="qrCode.viewBox"
                class="qr-svg"
                role="img"
                aria-label="휴대폰 주문 QR 코드"
              >
                <path
                  :d="qrCode.path"
                  fill="#17131d"
                  shape-rendering="crispEdges"
                />
              </svg>
            </div>
            <p class="qr-caption">
              QR을 찍고<br />
              휴대폰으로 주문하세요
            </p>
          </div>
        </aside>

        <main class="menu-panel">
          <div class="menu-panel-head">
            <div>
              <p class="eyebrow">MENU</p>
              <h2>{{ activeCategoryName }}</h2>
            </div>
            <span class="menu-count"
              >{{ visibleProductList.length }}개 메뉴</span
            >
          </div>

          <div v-if="isLoadingProducts" class="menu-state">
            메뉴를 불러오는 중이에요.
          </div>

          <div v-else-if="visibleProductList.length === 0" class="menu-state">
            이 카테고리에는 준비된 메뉴가 없어요.
          </div>

          <div v-else class="product-grid">
            <button
              v-for="product in visibleProductList"
              :key="product.id"
              type="button"
              class="product-card"
              :class="{ soldout: isSoldOutProduct(product) }"
              :disabled="isSoldOutProduct(product)"
              @click="openProductOptionSheet(product)"
            >
              <div
                v-if="isSoldOutProduct(product) || hasProductOptions(product)"
                class="product-card-top"
              >
                <span
                  v-if="isSoldOutProduct(product)"
                  class="product-badge soldout"
                >
                  품절
                </span>
                <span
                  v-else-if="hasProductOptions(product)"
                  class="product-badge option"
                >
                  옵션 선택
                </span>
              </div>

              <h3>{{ product.productName }}</h3>
              <p v-if="productSubtitle(product)" class="product-subtitle">
                {{ productSubtitle(product) }}
              </p>
              <p class="product-description">
                {{ productDescription(product) || "정성껏 준비한 메뉴입니다." }}
              </p>

              <div class="product-card-bottom">
                <strong class="product-price">
                  {{ formatPrice(product.basePrice) }}원
                </strong>
                <span class="product-select-label">
                  {{ isSoldOutProduct(product) ? "품절" : "선택" }}
                </span>
              </div>
            </button>
          </div>
        </main>

        <aside class="cart-panel">
          <div class="cart-head">
            <div>
              <p class="eyebrow">ORDER</p>
              <h2>주문 내역</h2>
            </div>
            <span class="cart-count">{{ totalCartCount }}개</span>
          </div>

          <div v-if="cartList.length === 0" class="cart-empty">
            <p class="cart-empty-title">아직 담은 메뉴가 없어요</p>
            <p>왼쪽 메뉴에서 원하는 상품을<br />선택해 주세요.</p>
          </div>

          <div v-else class="cart-list">
            <article
              v-for="item in cartList"
              :key="item.cartItemKey || item.cartItemId"
              class="cart-item"
            >
              <div class="cart-item-head">
                <div class="cart-item-info">
                  <h3>{{ item.productName }}</h3>
                  <p
                    v-if="
                      item.selectedOptions && item.selectedOptions.length > 0
                    "
                    class="cart-item-options"
                  >
                    {{ optionSummary(item.selectedOptions) }}
                  </p>
                </div>
                <button
                  type="button"
                  class="cart-remove"
                  aria-label="주문 내역에서 삭제"
                  @click="removeCartItem(item.cartItemKey || item.cartItemId)"
                >
                  ×
                </button>
              </div>

              <div class="cart-item-bottom">
                <div class="quantity-control compact">
                  <button
                    type="button"
                    aria-label="수량 줄이기"
                    @click="
                      decreaseCartItem(item.cartItemKey || item.cartItemId)
                    "
                  >
                    −
                  </button>
                  <strong>{{ item.quantity }}</strong>
                  <button
                    type="button"
                    aria-label="수량 늘리기"
                    @click="
                      increaseCartItem(item.cartItemKey || item.cartItemId)
                    "
                  >
                    +
                  </button>
                </div>

                <strong class="cart-line-total">
                  {{ formatPrice(item.totalPrice) }}원
                </strong>
              </div>
            </article>
          </div>

          <div class="cart-footer">
            <p v-if="orderError" class="order-error">{{ orderError }}</p>

            <div class="cart-total-row">
              <span>총 금액</span>
              <strong>{{ formatPrice(totalCartPrice) }}원</strong>
            </div>

            <button
              type="button"
              class="submit-order-button"
              :disabled="cartList.length === 0 || isSubmitting"
              @click="submitOrder"
            >
              {{ isSubmitting ? "주문 접수 중..." : "주문하기" }}
            </button>
          </div>
        </aside>
      </div>

      <div
        v-if="selectedProduct"
        class="option-modal-backdrop"
        @click.self="closeProductOptionSheet"
      >
        <div class="option-modal" role="dialog" aria-modal="true">
          <header class="option-modal-head">
            <div>
              <p class="eyebrow">OPTION</p>
              <h2>{{ selectedProduct.productName }}</h2>
              <p class="option-modal-description">
                {{ formatPrice(selectedProduct.basePrice) }}원
              </p>
            </div>
            <button
              type="button"
              class="modal-close"
              aria-label="옵션 닫기"
              @click="closeProductOptionSheet"
            >
              ×
            </button>
          </header>

          <div class="option-modal-body">
            <p v-if="sortedOptionGroups.length === 0" class="no-option-text">
              추가 옵션이 없어요. 수량을 선택해 주세요.
            </p>

            <section
              v-for="group in sortedOptionGroups"
              :key="group.groupId"
              class="option-group"
            >
              <div class="option-group-head">
                <h3>
                  {{ group.groupName }}
                  <span v-if="group.isRequired" class="required-badge"
                    >필수</span
                  >
                </h3>
                <span class="option-group-rule">
                  {{
                    group.isMultiple
                      ? group.maxSelectCount
                        ? `최대 ${group.maxSelectCount}개`
                        : "복수 선택"
                      : "1개 선택"
                  }}
                </span>
              </div>

              <p v-if="group.description" class="option-group-description">
                {{ group.description }}
              </p>

              <div class="option-list">
                <button
                  v-for="option in getActiveOptions(group)"
                  :key="option.optionId"
                  type="button"
                  class="option-button"
                  :class="{
                    selected: isOptionSelected(group.groupId, option.optionId),
                    soldout: option.isSoldOut,
                  }"
                  :disabled="option.isSoldOut"
                  @click="toggleOption(group, option)"
                >
                  <span class="option-name">
                    {{ option.optionName }}
                    <em v-if="option.isSoldOut" class="option-soldout">품절</em>
                  </span>
                  <span class="option-price">
                    {{
                      Number(option.additionalPrice || 0) > 0
                        ? `+${formatPrice(option.additionalPrice)}원`
                        : "추가금액 없음"
                    }}
                  </span>
                </button>
              </div>
            </section>

            <p v-if="optionValidationMessage" class="option-error">
              {{ optionValidationMessage }}
            </p>
          </div>

          <footer class="option-modal-footer">
            <div class="quantity-control">
              <button
                type="button"
                aria-label="수량 줄이기"
                :disabled="sheetQuantity <= 1"
                @click="decreaseSheetQuantity"
              >
                −
              </button>
              <strong>{{ sheetQuantity }}</strong>
              <button
                type="button"
                aria-label="수량 늘리기"
                :disabled="sheetQuantity >= 99"
                @click="increaseSheetQuantity"
              >
                +
              </button>
            </div>

            <div class="option-total">
              <span>총 금액</span>
              <strong>{{ formatPrice(sheetTotalPrice) }}원</strong>
            </div>

            <button
              type="button"
              class="add-cart-button"
              @click="addSelectedProductToCart"
            >
              장바구니 담기
            </button>
          </footer>
        </div>
      </div>

      <div
        v-if="orderSuccess.open"
        class="success-backdrop"
        @click.self="closeOrderSuccess"
      >
        <div class="success-modal">
          <div class="success-icon">✓</div>
          <h2>주문이 접수되었어요</h2>
          <p>직원이 확인하면 바로 준비를 시작합니다.</p>
          <button
            type="button"
            class="success-button"
            @click="closeOrderSuccess"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRoute } from "vue-router";

import {
  fetchList,
  insertRow,
  newId,
  nowIso,
  subscribeTable,
  toTime,
} from "@/lib/supabase";
import { loadGuestTableInfo, startGuestSession } from "@/lib/guestAuth";
import { buildQrCode, buildSeatEntryUrl } from "@/lib/seatQr";
import { recalculateOrderSheetTotals } from "@/lib/orderSheetTotals";
import { resolveProductContent } from "@/lib/productContent";

const route = useRoute();

const tableNumber = ref("");
const tableInfo = ref(null);
const loadState = ref("loading");
const loadError = ref("");

const categoryList = ref([]);
const productList = ref([]);
const isLoadingCategories = ref(true);
const isLoadingProducts = ref(true);
const selectedCategoryId = ref("all");

const cartList = ref([]);
const isSubmitting = ref(false);
const orderError = ref("");

const selectedProduct = ref(null);
const selectedOptionMap = ref({});
const sheetQuantity = ref(1);
const optionValidationMessage = ref("");

const orderSuccess = ref({ open: false, orderId: "" });

let unsubscribeCategories = null;
let unsubscribeProducts = null;
let successTimer = null;

const tableLabel = computed(() => {
  return tableNumber.value ? `${tableNumber.value}번 테이블` : "테이블";
});

const canRetry = computed(() => Boolean(tableNumber.value));

const categoryTabs = computed(() => {
  return categoryList.value
    .filter((item) => {
      if (item.isActive === false) return false;
      if (item.isDeleted === true) return false;
      return item.deletedAt == null;
    })
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0))
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || "카테고리"),
      count: productList.value.filter((product) => {
        if (!isProductVisible(product)) return false;
        return getProductCategoryIds(product).includes(String(item.id));
      }).length,
    }));
});

const activeCategoryId = computed(() => {
  if (selectedCategoryId.value === "all") {
    return categoryTabs.value.length > 0 ? categoryTabs.value[0].id : "all";
  }

  if (categoryTabs.value.some((item) => item.id === selectedCategoryId.value)) {
    return selectedCategoryId.value;
  }

  return categoryTabs.value[0]?.id || "all";
});

const activeCategoryName = computed(() => {
  if (activeCategoryId.value === "all") return "전체 메뉴";

  return (
    categoryTabs.value.find((item) => item.id === activeCategoryId.value)
      ?.name || "메뉴"
  );
});

const sortedProductList = computed(() => {
  return [...productList.value].filter(isProductVisible).sort((a, b) => {
    const aSoldOut = isSoldOutProduct(a) ? 1 : 0;
    const bSoldOut = isSoldOutProduct(b) ? 1 : 0;

    if (aSoldOut !== bSoldOut) return aSoldOut - bSoldOut;

    const aOrder = Number(a.sortOrder ?? 0);
    const bOrder = Number(b.sortOrder ?? 0);

    if (aOrder !== bOrder) return aOrder - bOrder;

    const aCreated = toTime(a.createdAt);
    const bCreated = toTime(b.createdAt);

    return bCreated - aCreated;
  });
});

const visibleProductList = computed(() => {
  if (activeCategoryId.value === "all") return sortedProductList.value;

  return sortedProductList.value.filter((product) => {
    return getProductCategoryIds(product).includes(activeCategoryId.value);
  });
});

const qrCode = computed(() => {
  if (!tableNumber.value) return null;

  try {
    return buildQrCode(buildSeatEntryUrl(tableNumber.value));
  } catch (error) {
    console.error("휴대폰 주문 QR 생성 실패:", error);
    return null;
  }
});

const totalCartCount = computed(() => {
  return cartList.value.reduce((acc, item) => {
    return acc + Number(item.quantity || 0);
  }, 0);
});

const totalCartPrice = computed(() => {
  return cartList.value.reduce((acc, item) => {
    return acc + Number(item.totalPrice || 0);
  }, 0);
});

const sortedOptionGroups = computed(() => {
  if (!selectedProduct.value?.optionGroups) return [];

  return [...selectedProduct.value.optionGroups].sort(
    (a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)
  );
});

const selectedOptionsFlat = computed(() => {
  const result = [];

  for (const [groupId, options] of Object.entries(
    selectedOptionMap.value || {}
  )) {
    for (const option of options) {
      result.push({
        groupId,
        groupName: option.groupName,
        optionId: option.optionId,
        optionName: option.optionName,
        additionalPrice: Number(option.additionalPrice || 0),
      });
    }
  }

  return result;
});

const sheetBasePrice = computed(() =>
  Number(selectedProduct.value?.basePrice || 0)
);

const sheetUnitPrice = computed(() => {
  if (!selectedProduct.value) return 0;

  const additionalPrice = selectedOptionsFlat.value.reduce((acc, item) => {
    return acc + Number(item.additionalPrice || 0);
  }, 0);

  return sheetBasePrice.value + additionalPrice;
});

const sheetTotalPrice = computed(() => {
  return sheetUnitPrice.value * Number(sheetQuantity.value || 1);
});

function readTableQuery() {
  const raw = route.query.table ?? route.query.tableNumber ?? "";
  const value = Array.isArray(raw) ? raw[0] : raw;

  return String(value ?? "").trim();
}

function isProductVisible(product) {
  if (!product) return false;
  if (product.isActive === false) return false;
  if (product.isDeleted === true) return false;
  if (product.deletedAt != null) return false;

  return true;
}

function getProductCategoryIds(product) {
  if (Array.isArray(product?.categoryIds) && product.categoryIds.length > 0) {
    return product.categoryIds.map((item) => String(item));
  }

  return product?.categoryId ? [String(product.categoryId)] : [];
}

function isSoldOutProduct(product) {
  return product?.isSoldOut === true || Number(product?.stock ?? 0) <= 0;
}

function hasProductOptions(product) {
  const groups = Array.isArray(product?.optionGroups)
    ? product.optionGroups
    : [];

  return groups.some((group) => getActiveOptions(group).length > 0);
}

function productContent(product) {
  return resolveProductContent(product, {
    description: product?.menuPrint?.description,
  });
}

function productSubtitle(product) {
  return productContent(product).subtitle;
}

function productDescription(product) {
  return productContent(product).description;
}

function formatPrice(value) {
  return Number(value || 0).toLocaleString("ko-KR");
}

function optionSummary(options) {
  return (options || [])
    .map((option) => String(option?.optionName || "").trim())
    .filter(Boolean)
    .join(" · ");
}

function syncSelectedCategory() {
  if (selectedCategoryId.value === "all") {
    const firstCategoryId = categoryTabs.value[0]?.id || "all";
    selectedCategoryId.value = firstCategoryId;
    return;
  }

  if (
    !categoryTabs.value.some((item) => item.id === selectedCategoryId.value)
  ) {
    selectedCategoryId.value = categoryTabs.value[0]?.id || "all";
  }
}

function subscribeCategories() {
  const loadCategories = async () => {
    try {
      categoryList.value = await fetchList("categories", {
        order: ["sortOrder", "asc"],
      });
      syncSelectedCategory();
    } catch (error) {
      console.error("카테고리 조회 실패:", error);
    } finally {
      isLoadingCategories.value = false;
    }
  };

  unsubscribeCategories = subscribeTable("categories", loadCategories);
}

function subscribeProducts() {
  const loadProducts = async () => {
    try {
      productList.value = await fetchList("products", {
        filters: [["deletedAt", "is", null]],
        order: ["createdAt", "desc"],
      });
      syncSelectedCategory();
    } catch (error) {
      console.error("상품 조회 실패:", error);
    } finally {
      isLoadingProducts.value = false;
    }
  };

  unsubscribeProducts = subscribeTable("products", loadProducts);
}

function stopSubscriptions() {
  if (unsubscribeCategories) {
    unsubscribeCategories();
    unsubscribeCategories = null;
  }

  if (unsubscribeProducts) {
    unsubscribeProducts();
    unsubscribeProducts = null;
  }
}

function cartStorageKey() {
  return tableNumber.value ? `tableOrderCart:${tableNumber.value}` : "";
}

function loadStoredCart() {
  const key = cartStorageKey();
  if (!key) {
    cartList.value = [];
    return;
  }

  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "[]");
    cartList.value = Array.isArray(saved) ? saved : [];
  } catch (error) {
    cartList.value = [];
  }
}

function saveCart() {
  const key = cartStorageKey();
  if (!key) return;

  try {
    sessionStorage.setItem(key, JSON.stringify(cartList.value));
  } catch (error) {
    console.error("태블릿 장바구니 저장 실패:", error);
  }
}

function clearStoredCart() {
  const key = cartStorageKey();
  if (!key) return;

  try {
    sessionStorage.removeItem(key);
  } catch (error) {
    // 저장소를 쓸 수 없어도 화면 상태는 초기화합니다.
  }
}

function getActiveOptions(group) {
  return [...(group?.options || [])]
    .filter((item) => item.isActive !== false)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
}

function openProductOptionSheet(product) {
  if (isSoldOutProduct(product)) return;

  selectedProduct.value = JSON.parse(JSON.stringify(product));
  selectedOptionMap.value = {};
  sheetQuantity.value = 1;
  optionValidationMessage.value = "";

  for (const group of selectedProduct.value.optionGroups || []) {
    const activeOptions = getActiveOptions(group);
    const defaultOptions = activeOptions.filter(
      (item) => item.isDefault === true
    );

    if (group.isMultiple) {
      selectedOptionMap.value[group.groupId] = defaultOptions
        .filter((item) => item.isSoldOut !== true)
        .map((item) => ({
          ...item,
          groupName: group.groupName,
        }));
    } else {
      const defaultOne = defaultOptions.find((item) => item.isSoldOut !== true);
      selectedOptionMap.value[group.groupId] = defaultOne
        ? [{ ...defaultOne, groupName: group.groupName }]
        : [];
    }
  }
}

function closeProductOptionSheet() {
  selectedProduct.value = null;
  selectedOptionMap.value = {};
  sheetQuantity.value = 1;
  optionValidationMessage.value = "";
}

function isOptionSelected(groupId, optionId) {
  const selected = selectedOptionMap.value[groupId] || [];

  return selected.some((item) => item.optionId === optionId);
}

function toggleOption(group, option) {
  optionValidationMessage.value = "";
  if (option.isSoldOut) return;

  const groupId = group.groupId;
  const selected = [...(selectedOptionMap.value[groupId] || [])];
  const exists = selected.findIndex(
    (item) => item.optionId === option.optionId
  );

  if (group.isMultiple) {
    if (exists > -1) {
      selected.splice(exists, 1);
    } else {
      if (selected.length >= Number(group.maxSelectCount || 999)) {
        optionValidationMessage.value = `${group.groupName}은(는) 최대 ${group.maxSelectCount}개까지 선택할 수 있어요.`;
        return;
      }

      selected.push({
        ...option,
        groupName: group.groupName,
      });
    }
  } else {
    if (exists > -1) {
      selectedOptionMap.value[groupId] = [];
      return;
    }

    selectedOptionMap.value[groupId] = [
      {
        ...option,
        groupName: group.groupName,
      },
    ];
    return;
  }

  selectedOptionMap.value[groupId] = selected;
}

function validateSelectedOptions() {
  if (!selectedProduct.value) return false;

  for (const group of sortedOptionGroups.value) {
    const activeOptions = getActiveOptions(group).filter(
      (item) => item.isSoldOut !== true
    );
    const selected = selectedOptionMap.value[group.groupId] || [];
    const minSelectCount = group.isRequired
      ? Math.max(1, Number(group.minSelectCount || 0))
      : Number(group.minSelectCount || 0);
    const maxSelectCount = Number(group.maxSelectCount || 0);

    if (group.isRequired && activeOptions.length === 0) {
      optionValidationMessage.value = `${group.groupName}에 선택 가능한 옵션이 없어요. 직원에게 문의해 주세요.`;
      return false;
    }

    if (group.isRequired && selected.length < minSelectCount) {
      optionValidationMessage.value = `${group.groupName} 항목을 선택해 주세요.`;
      return false;
    }

    if (maxSelectCount > 0 && selected.length > maxSelectCount) {
      optionValidationMessage.value = `${group.groupName}은(는) 최대 ${maxSelectCount}개까지 선택할 수 있어요.`;
      return false;
    }

    if (!group.isMultiple && selected.length > 1) {
      optionValidationMessage.value = `${group.groupName}은(는) 하나만 선택할 수 있어요.`;
      return false;
    }
  }

  optionValidationMessage.value = "";
  return true;
}

function increaseSheetQuantity() {
  if (sheetQuantity.value >= 99) return;

  sheetQuantity.value += 1;
}

function decreaseSheetQuantity() {
  if (sheetQuantity.value <= 1) return;

  sheetQuantity.value -= 1;
}

function buildCartItemKey(productId, selectedOptions) {
  const optionKey = [...selectedOptions]
    .sort((a, b) => {
      const left = `${a.groupId}_${a.optionId}`;
      const right = `${b.groupId}_${b.optionId}`;

      return left.localeCompare(right);
    })
    .map((item) => `${item.groupId}:${item.optionId}`)
    .join("|");

  return `${productId}__${optionKey}`;
}

function addSelectedProductToCart() {
  if (!selectedProduct.value) return;
  if (!validateSelectedOptions()) return;

  const cartItem = {
    cartItemId: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    cartItemKey: buildCartItemKey(
      selectedProduct.value.id,
      selectedOptionsFlat.value
    ),
    productId: selectedProduct.value.id,
    productName: selectedProduct.value.productName,
    basePrice: Number(selectedProduct.value.basePrice || 0),
    imageUrl: selectedProduct.value.imageUrl || "",
    quantity: Number(sheetQuantity.value || 1),
    selectedOptions: selectedOptionsFlat.value,
    unitPrice: sheetUnitPrice.value,
    totalPrice: sheetTotalPrice.value,
  };

  const foundIndex = cartList.value.findIndex(
    (item) => item.cartItemKey === cartItem.cartItemKey
  );

  if (foundIndex > -1) {
    const found = cartList.value[foundIndex];
    found.quantity = Math.min(
      99,
      Number(found.quantity || 0) + cartItem.quantity
    );
    found.totalPrice =
      Number(found.unitPrice || 0) * Number(found.quantity || 0);
  } else {
    cartList.value.push(cartItem);
  }

  saveCart();
  closeProductOptionSheet();
}

function increaseCartItem(cartItemKey) {
  const found = cartList.value.find(
    (item) => (item.cartItemKey || item.cartItemId) === cartItemKey
  );

  if (!found) return;
  if (Number(found.quantity || 0) >= 99) return;

  found.quantity = Number(found.quantity || 0) + 1;
  found.totalPrice = Number(found.unitPrice || 0) * Number(found.quantity || 0);
  saveCart();
}

function decreaseCartItem(cartItemKey) {
  const found = cartList.value.find(
    (item) => (item.cartItemKey || item.cartItemId) === cartItemKey
  );

  if (!found) return;

  found.quantity = Number(found.quantity || 0) - 1;

  if (found.quantity <= 0) {
    cartList.value = cartList.value.filter(
      (item) => (item.cartItemKey || item.cartItemId) !== cartItemKey
    );
  } else {
    found.totalPrice =
      Number(found.unitPrice || 0) * Number(found.quantity || 0);
  }

  saveCart();
}

function removeCartItem(cartItemKey) {
  cartList.value = cartList.value.filter(
    (item) => (item.cartItemKey || item.cartItemId) !== cartItemKey
  );
  saveCart();
}

function showOrderSuccess(orderId) {
  if (successTimer) {
    window.clearTimeout(successTimer);
    successTimer = null;
  }

  orderSuccess.value = { open: true, orderId: String(orderId || "") };
  successTimer = window.setTimeout(() => {
    closeOrderSuccess();
  }, 3500);
}

function closeOrderSuccess() {
  if (successTimer) {
    window.clearTimeout(successTimer);
    successTimer = null;
  }

  orderSuccess.value = { open: false, orderId: "" };
}

async function submitOrder() {
  if (cartList.value.length === 0 || isSubmitting.value) return;
  if (!tableNumber.value) return;

  orderError.value = "";
  isSubmitting.value = true;

  try {
    // 주문 시점에 테이블의 열린 주문서를 다시 확인해 결제 후 새 주문서도 이어서 사용합니다.
    const sessionData = await startGuestSession({
      tableNumber: tableNumber.value,
      nickname: "태블릿",
    });
    const sheet = sessionData?.orderSheet || null;
    const orderSheetId = String(sheet?.orderSheetId || "");

    if (!orderSheetId) {
      throw new Error(
        "테이블 주문서를 준비하지 못했어요. 직원에게 문의해 주세요."
      );
    }

    const orderTableNumber = String(sheet?.tableNumber || tableNumber.value);
    const displayName = String(sheet?.displayName || `No.${orderTableNumber}`);
    const orderItems = cartList.value.map((item) => {
      const quantity = Number(item.quantity || 0);
      const unitPrice = Number(item.unitPrice || 0);

      return {
        orderSheetId,
        tableNumber: orderTableNumber,
        displayName,
        productId: item.productId,
        productName: item.productName,
        basePrice: Number(item.basePrice || 0),
        unitPrice,
        totalPrice: unitPrice * quantity,
        quantity,
        imageUrl: item.imageUrl || "",
        selectedOptions: Array.isArray(item.selectedOptions)
          ? item.selectedOptions.map((option) => ({
              groupId: option.groupId,
              groupName: option.groupName,
              optionId: option.optionId,
              optionName: option.optionName,
              additionalPrice: Number(option.additionalPrice || 0),
            }))
          : [],
      };
    });

    const totalPrice = orderItems.reduce(
      (acc, item) => acc + Number(item.totalPrice || 0),
      0
    );
    const totalCount = orderItems.reduce(
      (acc, item) => acc + Number(item.quantity || 0),
      0
    );

    const order = await insertRow("orders", {
      id: newId(),
      orderSheetId,
      tableNumber: orderTableNumber,
      displayName,
      requestMessage: "",
      items: orderItems,
      totalCount,
      totalPrice,
      status: "REQUESTED",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });

    try {
      await recalculateOrderSheetTotals(orderSheetId);
    } catch (totalsError) {
      console.warn("주문서 합계 갱신 실패:", totalsError);
    }

    cartList.value = [];
    clearStoredCart();
    orderError.value = "";
    showOrderSuccess(order.id);
  } catch (error) {
    console.error("태블릿 주문 실패:", error);
    orderError.value =
      error?.message || "주문을 접수하지 못했어요. 다시 시도해 주세요.";
  } finally {
    isSubmitting.value = false;
  }
}

async function startTabletOrder() {
  stopSubscriptions();
  loadState.value = "loading";
  loadError.value = "";
  tableInfo.value = null;
  categoryList.value = [];
  productList.value = [];
  selectedCategoryId.value = "all";
  isLoadingCategories.value = true;
  isLoadingProducts.value = true;
  orderError.value = "";
  closeOrderSuccess();
  closeProductOptionSheet();

  const rawTableNumber = readTableQuery();
  tableNumber.value = rawTableNumber;

  if (!rawTableNumber) {
    loadState.value = "error";
    loadError.value =
      "테이블 번호가 없어요. 테이블에 부착된 QR을 다시 확인해 주세요.";
    return;
  }

  try {
    const info = await loadGuestTableInfo(rawTableNumber);

    if (!info) {
      loadState.value = "error";
      loadError.value = "등록되지 않은 테이블이에요. 직원에게 문의해 주세요.";
      return;
    }

    tableInfo.value = info;
    tableNumber.value = String(info.tableNumber || rawTableNumber);
  } catch (error) {
    console.error("테이블 정보 확인 실패:", error);
    loadState.value = "error";
    loadError.value =
      error?.message || "테이블 정보를 확인하지 못했어요. 다시 시도해 주세요.";
    return;
  }

  loadState.value = "ready";
  loadStoredCart();
  subscribeCategories();
  subscribeProducts();
}

onMounted(() => {
  startTabletOrder();
});

onUnmounted(() => {
  stopSubscriptions();
  closeOrderSuccess();
});
</script>

<style scoped>
.table-order-page {
  min-height: 100vh;
  background: #120f18;
  color: #f8f4ec;
  font-family: "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo",
    sans-serif;
}

.page-state {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 32px;
  text-align: center;
  box-sizing: border-box;
}

.page-state.error h1 {
  color: #f4d7a4;
}

.state-eyebrow {
  margin: 0;
  color: #d4af6a;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.24em;
}

.page-state h1 {
  margin: 0;
  font-size: 30px;
  line-height: 1.3;
}

.page-state p {
  margin: 0;
  color: rgba(248, 244, 236, 0.72);
  font-size: 15px;
  line-height: 1.6;
}

.retry-button {
  margin-top: 12px;
  padding: 12px 26px;
  border: 0;
  border-radius: 10px;
  background: #d4af6a;
  color: #17131d;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;
}

.tablet-shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
}

.tablet-header {
  height: 76px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 0 26px;
  background: #17131d;
  border-bottom: 1px solid rgba(212, 175, 106, 0.22);
  box-sizing: border-box;
}

.brand-block {
  display: flex;
  align-items: baseline;
  gap: 16px;
}

.brand-eyebrow {
  margin: 0;
  color: #d4af6a;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.28em;
}

.brand-block h1 {
  margin: 0;
  color: #ffffff;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.table-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px;
  border: 1px solid rgba(212, 175, 106, 0.35);
  border-radius: 999px;
  background: rgba(212, 175, 106, 0.08);
}

.table-chip span {
  color: rgba(248, 244, 236, 0.62);
  font-size: 12px;
  font-weight: 600;
}

.table-chip strong {
  color: #f4d7a4;
  font-size: 16px;
  font-weight: 800;
}

.tablet-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr) 372px;
}

.category-panel {
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 18px 14px 16px;
  background: #1b1622;
  border-right: 1px solid rgba(255, 255, 255, 0.07);
  box-sizing: border-box;
}

.panel-label {
  margin: 0 8px 10px;
  color: rgba(248, 244, 236, 0.48);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.16em;
}

.category-state {
  padding: 14px 8px;
  color: rgba(248, 244, 236, 0.55);
  font-size: 13px;
}

.category-list {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  padding-right: 2px;
}

.category-button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 13px 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: rgba(248, 244, 236, 0.78);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.category-button:hover {
  background: rgba(255, 255, 255, 0.06);
}

.category-button.active {
  background: rgba(212, 175, 106, 0.14);
  border-color: rgba(212, 175, 106, 0.5);
  color: #f4d7a4;
}

.category-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.category-count {
  flex-shrink: 0;
  color: rgba(248, 244, 236, 0.42);
  font-size: 11px;
  font-weight: 700;
}

.category-button.active .category-count {
  color: #d4af6a;
}

.qr-card {
  flex-shrink: 0;
  margin-top: 14px;
  padding: 12px 10px 11px;
  border: 1px solid rgba(212, 175, 106, 0.3);
  border-radius: 14px;
  background: #120f18;
  text-align: center;
  box-sizing: border-box;
}

.qr-eyebrow {
  margin: 0 0 8px;
  color: #d4af6a;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.1em;
}

.qr-box {
  width: 104px;
  height: 104px;
  margin: 0 auto;
  padding: 6px;
  border-radius: 8px;
  background: #ffffff;
  box-sizing: border-box;
}

.qr-svg {
  display: block;
  width: 100%;
  height: 100%;
}

.qr-caption {
  margin: 8px 0 0;
  color: rgba(248, 244, 236, 0.68);
  font-size: 11px;
  line-height: 1.45;
}

.menu-panel {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 20px 22px 24px;
  background: #141019;
  box-sizing: border-box;
}

.menu-panel-head {
  flex-shrink: 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.eyebrow {
  margin: 0 0 4px;
  color: #d4af6a;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.2em;
}

.menu-panel-head h2,
.cart-head h2 {
  margin: 0;
  color: #ffffff;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.menu-count,
.cart-count {
  flex-shrink: 0;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(248, 244, 236, 0.66);
  font-size: 12px;
  font-weight: 700;
}

.menu-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(248, 244, 236, 0.55);
  font-size: 15px;
  text-align: center;
}

.product-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: 12px;
  align-content: start;
  overflow-y: auto;
  padding-right: 4px;
}

.product-card {
  display: flex;
  flex-direction: column;
  min-height: 212px;
  padding: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  background: #1d1825;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
  transition: border-color 0.16s ease, transform 0.16s ease,
    background 0.16s ease;
}

.product-card:hover:not(:disabled) {
  border-color: rgba(212, 175, 106, 0.55);
  background: #241d2e;
  transform: translateY(-1px);
}

.product-card:disabled,
.product-card.soldout {
  cursor: default;
  opacity: 0.55;
}

.product-card-top {
  display: flex;
  align-items: center;
  min-height: 22px;
  margin-bottom: 8px;
}

.product-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.product-badge.option {
  background: rgba(212, 175, 106, 0.14);
  color: #f4d7a4;
}

.product-badge.soldout {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(248, 244, 236, 0.7);
}

.product-card h3 {
  margin: 0;
  color: #ffffff;
  font-size: 17px;
  font-weight: 800;
  line-height: 1.35;
  letter-spacing: -0.01em;
}

.product-subtitle {
  display: -webkit-box;
  margin: 7px 0 0;
  overflow: hidden;
  color: #d4af6a;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.product-description {
  display: -webkit-box;
  margin: 8px 0 14px;
  overflow: hidden;
  color: rgba(248, 244, 236, 0.6);
  font-size: 12.5px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.product-subtitle + .product-description {
  margin-top: 6px;
}

.product-card-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
}

.product-price {
  color: #f4d7a4;
  font-size: 16px;
  font-weight: 800;
}

.product-select-label {
  color: rgba(248, 244, 236, 0.5);
  font-size: 12px;
  font-weight: 700;
}

.cart-panel {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 20px 18px 18px;
  background: #1b1622;
  border-left: 1px solid rgba(255, 255, 255, 0.07);
  box-sizing: border-box;
}

.cart-head {
  flex-shrink: 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  padding: 0 2px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.cart-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 20px;
  color: rgba(248, 244, 236, 0.5);
  font-size: 13px;
  line-height: 1.6;
  text-align: center;
}

.cart-empty p {
  margin: 0;
}

.cart-empty-title {
  color: rgba(248, 244, 236, 0.8);
  font-size: 15px;
  font-weight: 800;
}

.cart-list {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  padding: 14px 2px 10px;
}

.cart-item {
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.035);
  box-sizing: border-box;
}

.cart-item-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.cart-item-info {
  min-width: 0;
}

.cart-item-info h3 {
  margin: 0;
  color: #ffffff;
  font-size: 14px;
  font-weight: 800;
  line-height: 1.4;
}

.cart-item-options {
  margin: 5px 0 0;
  color: rgba(248, 244, 236, 0.58);
  font-size: 12px;
  line-height: 1.5;
}

.cart-remove {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(248, 244, 236, 0.68);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.cart-remove:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

.cart-item-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 11px;
}

.quantity-control {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.16);
}

.quantity-control button {
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.quantity-control button:hover:not(:disabled) {
  background: rgba(212, 175, 106, 0.22);
}

.quantity-control button:disabled {
  cursor: default;
  opacity: 0.35;
}

.quantity-control strong {
  min-width: 30px;
  color: #ffffff;
  font-size: 14px;
  font-weight: 800;
  text-align: center;
}

.quantity-control.compact button {
  width: 26px;
  height: 26px;
  font-size: 16px;
}

.quantity-control.compact strong {
  min-width: 26px;
  font-size: 13px;
}

.cart-line-total {
  color: #f4d7a4;
  font-size: 14px;
  font-weight: 800;
}

.cart-footer {
  flex-shrink: 0;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.order-error {
  margin: 0 0 10px;
  padding: 10px 12px;
  border: 1px solid rgba(255, 122, 122, 0.32);
  border-radius: 9px;
  background: rgba(255, 122, 122, 0.1);
  color: #ffd0d0;
  font-size: 12px;
  line-height: 1.5;
}

.cart-total-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.cart-total-row span {
  color: rgba(248, 244, 236, 0.68);
  font-size: 14px;
  font-weight: 700;
}

.cart-total-row strong {
  color: #f4d7a4;
  font-size: 27px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.submit-order-button {
  width: 100%;
  padding: 16px;
  border: 0;
  border-radius: 12px;
  background: #d4af6a;
  color: #17131d;
  font-family: inherit;
  font-size: 17px;
  font-weight: 800;
  cursor: pointer;
  transition: background 0.16s ease, opacity 0.16s ease;
}

.submit-order-button:hover:not(:disabled) {
  background: #e2c17f;
}

.submit-order-button:disabled {
  cursor: default;
  opacity: 0.38;
}

.option-modal-backdrop,
.success-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(8, 6, 12, 0.72);
  backdrop-filter: blur(4px);
  box-sizing: border-box;
}

.option-modal {
  width: min(540px, 100%);
  max-height: min(86vh, 760px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(212, 175, 106, 0.24);
  border-radius: 18px;
  background: #1b1622;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
}

.option-modal-head {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 22px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.option-modal-head h2 {
  margin: 0;
  color: #ffffff;
  font-size: 21px;
  font-weight: 800;
  line-height: 1.35;
}

.option-modal-description {
  margin: 6px 0 0;
  color: #f4d7a4;
  font-size: 14px;
  font-weight: 700;
}

.modal-close {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}

.option-modal-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 22px 18px;
}

.no-option-text {
  margin: 0 0 12px;
  color: rgba(248, 244, 236, 0.62);
  font-size: 13px;
  line-height: 1.6;
}

.option-group {
  margin-bottom: 18px;
}

.option-group:last-child {
  margin-bottom: 0;
}

.option-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.option-group-head h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: #ffffff;
  font-size: 14px;
  font-weight: 800;
}

.required-badge {
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(212, 175, 106, 0.16);
  color: #f4d7a4;
  font-size: 10px;
  font-weight: 800;
}

.option-group-rule {
  flex-shrink: 0;
  color: rgba(248, 244, 236, 0.46);
  font-size: 11px;
  font-weight: 600;
}

.option-group-description {
  margin: 0 0 8px;
  color: rgba(248, 244, 236, 0.58);
  font-size: 12px;
  line-height: 1.5;
}

.option-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.option-button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 12px 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
}

.option-button:hover:not(:disabled) {
  border-color: rgba(212, 175, 106, 0.45);
}

.option-button.selected {
  border-color: #d4af6a;
  background: rgba(212, 175, 106, 0.13);
}

.option-button.soldout,
.option-button:disabled {
  cursor: default;
  opacity: 0.45;
}

.option-name {
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
}

.option-soldout {
  margin-left: 6px;
  color: rgba(248, 244, 236, 0.55);
  font-size: 11px;
  font-style: normal;
}

.option-price {
  flex-shrink: 0;
  color: #f4d7a4;
  font-size: 12px;
  font-weight: 700;
}

.option-error {
  margin: 12px 0 0;
  padding: 9px 11px;
  border-radius: 8px;
  background: rgba(255, 122, 122, 0.12);
  color: #ffd0d0;
  font-size: 12px;
  line-height: 1.5;
}

.option-modal-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 22px 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: #17131d;
}

.option-total {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-left: auto;
  text-align: right;
}

.option-total span {
  color: rgba(248, 244, 236, 0.55);
  font-size: 11px;
  font-weight: 600;
}

.option-total strong {
  color: #f4d7a4;
  font-size: 19px;
  font-weight: 800;
}

.add-cart-button {
  flex-shrink: 0;
  padding: 14px 20px;
  border: 0;
  border-radius: 10px;
  background: #d4af6a;
  color: #17131d;
  font-family: inherit;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}

.add-cart-button:hover {
  background: #e2c17f;
}

.success-modal {
  width: min(360px, 100%);
  padding: 30px 24px 24px;
  border: 1px solid rgba(212, 175, 106, 0.3);
  border-radius: 18px;
  background: #1b1622;
  text-align: center;
  box-sizing: border-box;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
}

.success-icon {
  width: 52px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 14px;
  border-radius: 50%;
  background: #d4af6a;
  color: #17131d;
  font-size: 26px;
  font-weight: 900;
}

.success-modal h2 {
  margin: 0;
  color: #ffffff;
  font-size: 20px;
  font-weight: 800;
}

.success-modal p {
  margin: 8px 0 20px;
  color: rgba(248, 244, 236, 0.66);
  font-size: 13px;
  line-height: 1.6;
}

.success-button {
  width: 100%;
  padding: 13px;
  border: 0;
  border-radius: 10px;
  background: #d4af6a;
  color: #17131d;
  font-family: inherit;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;
}

@media (max-width: 1180px) {
  .tablet-body {
    grid-template-columns: 172px minmax(0, 1fr) 330px;
  }

  .menu-panel {
    padding: 18px 16px 20px;
  }

  .product-grid {
    grid-template-columns: repeat(auto-fill, minmax(154px, 1fr));
  }

  .cart-panel {
    padding: 18px 14px 16px;
  }
}

@media (max-width: 900px) {
  .tablet-shell {
    height: auto;
    min-height: 100vh;
    overflow: visible;
  }

  .tablet-body {
    grid-template-columns: 150px minmax(0, 1fr) 280px;
    min-height: calc(100vh - 76px);
  }

  .qr-box {
    width: 84px;
    height: 84px;
  }

  .qr-caption {
    font-size: 10px;
  }
}
</style>
