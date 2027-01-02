<template>
  <div class="menu-print-view">
    <header class="print-toolbar">
      <div>
        <p class="eyebrow">ADMIN MENU PRINT</p>
        <h1>종이 메뉴판 출력</h1>
        <p class="description">
          카테고리를 선택하고 A4 세로 메뉴판을 인쇄하거나 PDF로 저장하세요.
        </p>
      </div>
      <div class="toolbar-actions">
        <button type="button" class="secondary-button" @click="goProducts">
          상품 관리로
        </button>
        <button
          type="button"
          class="print-button"
          :disabled="isLoading || pages.length === 0"
          @click="printMenu"
        >
          인쇄 / PDF 저장
        </button>
      </div>
    </header>

    <div class="print-layout">
      <aside class="category-panel">
        <div class="panel-head">
          <h2>출력 카테고리</h2>
          <div class="select-actions">
            <button type="button" @click="selectAllCategories">
              전체 선택
            </button>
            <button type="button" @click="clearCategories">전체 해제</button>
          </div>
        </div>

        <div v-if="isLoading" class="panel-empty">
          카테고리를 불러오는 중이에요.
        </div>
        <div v-else-if="categorySummary.length === 0" class="panel-empty">
          활성 카테고리가 없어요.
        </div>
        <div v-else class="category-list">
          <label
            v-for="category in categorySummary"
            :key="category.id"
            class="category-item"
          >
            <input
              v-model="selectedCategoryIds"
              type="checkbox"
              :value="category.id"
            />
            <span class="category-name">{{ category.name }}</span>
            <em>{{ category.count }}개</em>
          </label>
        </div>

        <p class="panel-hint">
          선택한 카테고리는 카테고리당 A4 한 페이지로 출력돼요. 메뉴판에 숨긴
          상품은 제외됩니다.
        </p>
      </aside>

      <section class="preview-area">
        <div class="preview-label">A4 미리보기 · {{ pages.length }}페이지</div>

        <div v-if="isLoading" class="empty-state">
          메뉴판 데이터를 불러오는 중이에요.
        </div>
        <div v-else-if="loadError" class="empty-state">
          {{ loadError }} 새로고침 후 다시 시도해 주세요.
        </div>
        <div v-else-if="pages.length === 0" class="empty-state">
          출력할 카테고리와 상품을 선택해 주세요.
        </div>
        <div v-else class="menu-print-preview">
          <article
            v-for="(page, pageIndex) in pages"
            :key="page.id"
            class="menu-page"
          >
            <header class="menu-page-head">
              <div class="menu-brand-block">
                <img :src="logoImage" alt="HONJAYA" class="menu-logo" />
                <div class="menu-title-block">
                  <p class="menu-eyebrow">{{ page.eyebrow }}</p>
                  <h2>{{ page.title }}</h2>
                </div>
              </div>
              <div class="menu-page-marker">
                <span>{{ String(pageIndex + 1).padStart(2, "0") }}</span>
                <small>/ {{ String(pages.length).padStart(2, "0") }}</small>
              </div>
            </header>

            <div class="menu-page-body">
              <section
                v-for="section in page.sections"
                :key="`${page.id}-${section.key}`"
                class="menu-section"
              >
                <div v-if="section.title" class="menu-section-head">
                  <h3>{{ section.title }}</h3>
                  <span>{{ section.items.length }} items</span>
                </div>

                <div
                  class="menu-items"
                  :class="{ 'single-section': page.sections.length === 1 }"
                >
                  <article
                    v-for="item in section.items"
                    :key="item.id"
                    class="menu-item"
                  >
                    <div class="menu-item-head">
                      <h4>
                        <span>{{ item.name }}</span>
                        <span v-if="item.featured" class="menu-best">BEST</span>
                      </h4>
                      <strong class="menu-price">{{
                        formatMenuPrice(item.price)
                      }}</strong>
                    </div>
                    <div v-if="item.abv" class="menu-item-meta">
                      <span>{{ item.abv }}</span>
                    </div>
                    <p v-if="item.subtitle" class="menu-item-subtitle">
                      {{ item.subtitle }}
                    </p>
                    <p v-if="item.description" class="menu-item-desc">
                      {{ item.description }}
                    </p>
                  </article>
                </div>
              </section>

              <aside v-if="page.showJabaekjuNotice" class="menu-jabaekju">
                <p class="menu-jabaekju-kicker">OPTIONAL UPGRADE</p>
                <strong>{{ JABAEKJU_NOTICE.title }}</strong>
                <p>{{ JABAEKJU_NOTICE.description }}</p>
              </aside>
            </div>

            <footer class="menu-page-foot">
              <span>HONJAYA · BAR &amp; LOUNGE</span>
              <span>ALL PRICES IN KRW</span>
            </footer>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import logoImage from "@/assets/logo.png";
import { fetchList } from "@/lib/supabase";
import {
  JABAEKJU_NOTICE,
  buildMenuPrintCategorySummary,
  buildMenuPrintPages,
  formatMenuPrice,
} from "@/lib/menuPrint";

const router = useRouter();

const isLoading = ref(true);
const loadError = ref("");
const categories = ref([]);
const products = ref([]);
const selectedCategoryIds = ref([]);

const categorySummary = computed(() =>
  buildMenuPrintCategorySummary({
    categories: categories.value,
    products: products.value,
    selectedCategoryIds: selectedCategoryIds.value,
  })
);

const pages = computed(() =>
  buildMenuPrintPages({
    categories: categories.value,
    products: products.value,
    selectedCategoryIds: selectedCategoryIds.value,
  })
);

function selectAllCategories() {
  selectedCategoryIds.value = categorySummary.value.map((item) => item.id);
}

function clearCategories() {
  selectedCategoryIds.value = [];
}

function goProducts() {
  router.push("/admin/products");
}

function printMenu() {
  if (pages.value.length === 0) return;
  window.print();
}

async function loadData() {
  isLoading.value = true;
  loadError.value = "";

  try {
    const [categoryList, productList] = await Promise.all([
      fetchList("categories", { order: ["sortOrder", "asc"] }),
      fetchList("products", { order: ["sortOrder", "asc"] }),
    ]);

    categories.value = Array.isArray(categoryList)
      ? categoryList.filter(
          (item) => item?.isActive !== false && item?.deletedAt == null
        )
      : [];
    products.value = Array.isArray(productList)
      ? productList.filter((item) => item?.deletedAt == null)
      : [];

    const summary = buildMenuPrintCategorySummary({
      categories: categories.value,
      products: products.value,
      selectedCategoryIds: categories.value.map((item) => String(item.id)),
    });
    selectedCategoryIds.value = summary
      .filter((item) => item.count > 0)
      .map((item) => item.id);
  } catch (error) {
    console.error("메뉴판 데이터 조회 실패:", error);
    loadError.value = "메뉴판 데이터를 불러오지 못했어요.";
  } finally {
    isLoading.value = false;
  }
}

const PRINT_BODY_CLASS = "menu-print-open";

onMounted(() => {
  document.body.classList.add(PRINT_BODY_CLASS);
  loadData();
});

onBeforeUnmount(() => {
  document.body.classList.remove(PRINT_BODY_CLASS);
});
</script>

<style scoped lang="scss">
.menu-print-view {
  color: #f8fafc;
}

.print-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.55);
}

.print-toolbar h1 {
  margin: 0 0 8px;
  font-size: 32px;
  font-weight: 800;
}

.description {
  margin: 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.72);
}

.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.secondary-button,
.print-button {
  height: 46px;
  padding: 0 18px;
  border-radius: 14px;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}

.secondary-button {
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
}

.print-button {
  border: none;
  background: #f6c66a;
  color: #1b1608;
}

.print-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.print-layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.category-panel {
  position: sticky;
  top: 16px;
  padding: 18px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.panel-head h2 {
  margin: 0;
  font-size: 16px;
}

.select-actions {
  display: flex;
  gap: 4px;
}

.select-actions button {
  padding: 4px 7px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  font-size: 10px;
  cursor: pointer;
}

.category-list {
  display: grid;
  gap: 4px;
  max-height: 56vh;
  margin-top: 14px;
  overflow-y: auto;
}

.category-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
}

.category-item input {
  accent-color: #f6c66a;
}

.category-name {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.category-item em {
  flex-shrink: 0;
  font-style: normal;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}

.panel-empty,
.panel-hint {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.55);
}

.preview-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 10px;
  padding: 0 4px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.65);
}

.empty-state {
  padding: 48px 20px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
  text-align: center;
  color: rgba(255, 255, 255, 0.65);
  font-size: 14px;
}

.preview-area {
  min-width: 0;
  overflow-x: auto;
  padding-bottom: 8px;
}

.menu-print-preview {
  display: grid;
  gap: 22px;
  width: fit-content;
  margin: 0 auto;
}

.menu-page {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 210mm;
  min-height: 297mm;
  padding: 13mm 13mm 11mm;
  border-top: 2.2mm solid #17131d;
  background: #fcfaf5;
  color: #17131d;
  font-family: "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo",
    "Noto Sans KR", sans-serif;
  box-shadow: 0 16px 42px rgba(0, 0, 0, 0.35);
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.menu-page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 6mm;
  padding-bottom: 5mm;
  border-bottom: 0.35mm solid #17131d;
}

.menu-brand-block {
  display: flex;
  align-items: center;
  gap: 6mm;
  min-width: 0;
}

.menu-logo {
  display: block;
  width: auto;
  max-width: 34mm;
  max-height: 18mm;
  object-fit: contain;
}

.menu-eyebrow {
  margin: 0 0 1.2mm;
  font-size: 7.5pt;
  font-weight: 700;
  letter-spacing: 0.3em;
  color: #9a6b2f;
}

.menu-title-block h2 {
  margin: 0;
  font-family: "Georgia", "Times New Roman", "Nanum Myeongjo", serif;
  font-size: 25pt;
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: #17131d;
}

.menu-page-marker {
  flex-shrink: 0;
  color: #17131d;
  text-align: right;
}

.menu-page-marker span {
  display: block;
  font-family: "Georgia", "Times New Roman", serif;
  font-size: 19pt;
  font-weight: 700;
  line-height: 1;
}

.menu-page-marker small {
  font-size: 7.5pt;
  letter-spacing: 0.14em;
  color: #8a7a68;
}

.menu-page-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  padding-top: 6mm;
}

.menu-section + .menu-section {
  margin-top: 6mm;
}

.menu-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4mm;
  margin-bottom: 3mm;
  padding-bottom: 1.8mm;
  border-bottom: 0.25mm solid #d8cdbb;
}

.menu-section-head h3 {
  margin: 0;
  font-family: "Georgia", "Times New Roman", serif;
  font-size: 14pt;
  color: #17131d;
}

.menu-section-head span {
  font-size: 7pt;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #9a6b2f;
}

.menu-items {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1mm 8mm;
}

.menu-items.single-section {
  align-content: start;
}

.menu-item {
  padding: 3.4mm 0 3.2mm;
  border-bottom: 0.22mm dotted #c9bba7;
  break-inside: avoid;
  page-break-inside: avoid;
}

.menu-item-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 3mm;
}

.menu-item-head h4 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.8mm;
  min-width: 0;
  margin: 0;
  font-size: 11.5pt;
  font-weight: 800;
  line-height: 1.28;
  letter-spacing: -0.01em;
  color: #17131d;
}

.menu-best {
  padding: 0.3mm 1.8mm;
  border: 0.2mm solid #b78545;
  border-radius: 5mm;
  font-size: 6.2pt;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #8a5a1f;
}

.menu-price {
  flex-shrink: 0;
  font-size: 10pt;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: #8a5a1f;
  white-space: nowrap;
}

.menu-item-meta {
  margin-top: 1mm;
  font-size: 7pt;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #9a6b2f;
}

.menu-item-subtitle {
  margin: 1.4mm 0 0;
  font-size: 7.5pt;
  font-weight: 700;
  line-height: 1.45;
  color: #8a5a1f;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.menu-item-desc {
  margin: 1.4mm 0 0;
  font-size: 8.4pt;
  line-height: 1.5;
  color: #554d5c;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.menu-item-subtitle + .menu-item-desc {
  margin-top: 0.8mm;
}

.menu-jabaekju {
  margin-top: auto;
  padding: 3.6mm 4.5mm;
  border: 0.25mm solid #cfb07a;
  border-left: 1.2mm solid #b78545;
  border-radius: 1.5mm;
  background: #f6eedf;
  break-inside: avoid;
}

.menu-jabaekju-kicker {
  margin: 0 0 1.2mm;
  font-size: 6.4pt;
  font-weight: 800;
  letter-spacing: 0.22em;
  color: #9a6b2f;
}

.menu-jabaekju strong {
  display: block;
  font-size: 10.5pt;
  font-weight: 800;
  color: #17131d;
}

.menu-jabaekju p:last-child {
  margin: 1.2mm 0 0;
  font-size: 8.4pt;
  line-height: 1.5;
  color: #554d5c;
}

.menu-page-foot {
  display: flex;
  justify-content: space-between;
  gap: 4mm;
  margin-top: 5mm;
  padding-top: 2.8mm;
  border-top: 0.25mm solid #d8cdbb;
  font-size: 6.4pt;
  letter-spacing: 0.16em;
  color: #9b8e7e;
}

@media (max-width: 1100px) {
  .print-layout {
    grid-template-columns: 1fr;
  }

  .category-panel {
    position: static;
  }

  .category-list {
    max-height: none;
  }

  .menu-page {
    max-width: none;
    margin: 0 auto;
  }
}
</style>

<style>
/* 인쇄용 — scoped 로 두면 body·레이아웃 선택자에 닿지 않아 따로 둡니다. */
@media print {
  @page {
    size: A4 portrait;
    margin: 0;
  }

  html,
  body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
  }

  body.menu-print-open .admin-layout {
    display: block;
    min-height: 0;
    background: #ffffff;
    color: #17131d;
  }

  body.menu-print-open .admin-sidebar,
  body.menu-print-open .admin-topbar,
  body.menu-print-open .mobile-menu-backdrop,
  body.menu-print-open .no-print {
    display: none !important;
  }

  body.menu-print-open .admin-main {
    display: block;
    margin: 0;
  }

  body.menu-print-open .admin-content {
    padding: 0;
    background: #ffffff;
  }

  body.menu-print-open .menu-print-view {
    color: #17131d;
  }

  body.menu-print-open .print-toolbar,
  body.menu-print-open .category-panel,
  body.menu-print-open .preview-label,
  body.menu-print-open .empty-state {
    display: none !important;
  }

  body.menu-print-open .print-layout {
    display: block;
  }

  body.menu-print-open .preview-area {
    margin: 0;
    padding: 0;
    overflow: visible !important;
  }

  body.menu-print-open .menu-print-preview {
    display: block;
    width: 210mm !important;
    margin: 0 !important;
  }

  body.menu-print-open .menu-page {
    width: 210mm;
    max-width: none;
    margin: 0 !important;
    box-shadow: none;
    break-after: page;
    page-break-after: always;
  }

  body.menu-print-open .menu-page:last-child {
    break-after: auto;
    page-break-after: auto;
  }
}
</style>
