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
          :disabled="isLoading || isPaginating || pages.length === 0"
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
          선택한 카테고리는 A4 페이지에 맞춰 자동으로 나뉘어 출력돼요. 메뉴판에
          숨긴 상품은 제외됩니다.
        </p>
      </aside>

      <section class="preview-area">
        <div class="preview-label no-print">
          <span>
            A4 미리보기 ·
            {{
              isLoading
                ? "불러오는 중..."
                : isPaginating
                ? "페이지 구성 중..."
                : `${pages.length}페이지`
            }}
          </span>
          <small v-if="isPaginating" class="preview-status">
            폰트와 메뉴 높이를 계산하고 있어요.
          </small>
        </div>

        <div v-if="isLoading" class="empty-state">
          메뉴판 데이터를 불러오는 중이에요.
        </div>
        <div v-else-if="loadError" class="empty-state">
          {{ loadError }} 새로고침 후 다시 시도해 주세요.
        </div>
        <div v-else-if="pages.length === 0" class="empty-state">
          출력할 카테고리와 상품을 선택해 주세요.
        </div>
        <div
          v-else
          ref="previewRoot"
          class="menu-print-preview"
          :class="{ 'is-paginating': isPaginating }"
        >
          <article
            v-for="(page, pageIndex) in pages"
            :key="page.key || page.id"
            class="menu-page"
            :data-category-page="page.id"
          >
            <div class="menu-watermark" aria-hidden="true">HONJAYA</div>

            <header class="menu-page-head">
              <div
                class="menu-head-branch menu-head-branch-left"
                aria-hidden="true"
              >
                <img :src="branchImage" alt="" />
              </div>
              <div
                class="menu-head-branch menu-head-branch-right"
                aria-hidden="true"
              >
                <img :src="branchImage" alt="" />
              </div>

              <p class="menu-brand-wordmark">HONJAYA</p>
              <h2
                class="menu-script-title"
                :class="{ 'is-serif': !page.presentation?.useScript }"
              >
                {{ page.presentation?.title || page.title }}
              </h2>
              <p class="menu-hero-subtitle">
                {{ page.presentation?.subtitle || page.eyebrow }}
              </p>
              <p
                v-if="page.presentation?.koreanSubtitle"
                class="menu-hero-korean"
              >
                {{ page.presentation.koreanSubtitle }}
              </p>
              <div class="menu-head-ornament" aria-hidden="true">
                <span></span>
                <i></i>
                <span></span>
              </div>
            </header>

            <div class="menu-page-body">
              <template v-if="page.layout === 'whisky'">
                <table class="whisky-table">
                  <thead>
                    <tr>
                      <th class="whisky-col-name">WHISKY</th>
                      <th class="whisky-col-price">PRICE</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="item in whiskyItems(page)"
                      :key="item.id"
                      class="whisky-row"
                      :data-menu-item="item.id"
                    >
                      <td class="whisky-name-cell">
                        <div class="whisky-name-line">
                          <span class="whisky-name">{{ item.name }}</span>
                          <span v-if="item.featured" class="menu-best"
                            >BEST</span
                          >
                        </div>
                        <p v-if="item.subtitle" class="whisky-subtitle">
                          {{ item.subtitle }}
                        </p>
                        <p v-if="item.description" class="whisky-desc">
                          {{ item.description }}
                        </p>
                        <p v-if="item.abv" class="whisky-abv">
                          {{ item.abv }}
                        </p>
                      </td>
                      <td class="whisky-price-cell">
                        {{ formatMenuPrintPrice(item.price) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </template>

              <template v-else>
                <section
                  v-for="section in page.sections"
                  :key="`${page.key || page.id}-${section.key}`"
                  class="menu-section"
                >
                  <div v-if="section.title" class="menu-section-head">
                    <h3>{{ section.title }}</h3>
                  </div>

                  <div class="menu-items">
                    <article
                      v-for="item in section.items"
                      :key="`${page.key || page.id}-${section.key}-${item.id}`"
                      class="menu-item"
                      :data-menu-item="item.id"
                    >
                      <div class="menu-item-head">
                        <div class="menu-item-title">
                          <h4>{{ item.name }}</h4>
                          <span v-if="item.featured" class="menu-best"
                            >BEST</span
                          >
                        </div>
                        <span class="menu-leader" aria-hidden="true"></span>
                        <div class="menu-item-price">
                          <strong class="menu-price">
                            {{ formatMenuPrintPrice(item.price) }}
                          </strong>
                        </div>
                      </div>
                      <p v-if="item.subtitle" class="menu-item-subtitle">
                        {{ item.subtitle }}
                      </p>
                      <p v-if="item.description" class="menu-item-desc">
                        {{ item.description }}
                      </p>
                      <p v-if="item.abv" class="menu-item-abv">
                        {{ item.abv }}
                      </p>
                    </article>
                  </div>
                </section>
              </template>
            </div>

            <aside v-if="page.showJabaekjuNotice" class="menu-jabaekju">
              <p class="menu-jabaekju-title">
                <span>JABAEKJU</span>{{ JABAEKJU_NOTICE.title }}
              </p>
              <p class="menu-jabaekju-desc">
                {{ JABAEKJU_NOTICE.description }}
              </p>
            </aside>

            <div
              v-if="page.layout === 'whisky'"
              class="menu-whisky-art"
              aria-hidden="true"
            >
              <img :src="whiskyArtImage" alt="" />
            </div>

            <footer class="menu-page-foot">
              <p class="menu-foot-note">
                주문은 QR 오더를 이용하시거나, 직원에게 직접 말씀해 주세요.
              </p>
              <span class="menu-page-count">
                {{ String(pageIndex + 1).padStart(2, "0") }} /
                {{ String(pages.length).padStart(2, "0") }}
              </span>
            </footer>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useRouter } from "vue-router";
import branchImage from "@/assets/menu-branch.svg";
import whiskyArtImage from "@/assets/menu-whisky-glasses.svg";
import { fetchList } from "@/lib/supabase";
import {
  JABAEKJU_NOTICE,
  buildMenuPrintCategorySummary,
  buildMenuPrintPages,
  formatMenuPrintPrice,
  paginateMenuPrintPages,
} from "@/lib/menuPrint";

const router = useRouter();

const isLoading = ref(true);
const loadError = ref("");
const categories = ref([]);
const products = ref([]);
const selectedCategoryIds = ref([]);

const previewRoot = ref(null);
const isPaginating = ref(false);
const paginatedPages = ref([]);
let paginationRun = 0;
const FONT_WAIT_TIMEOUT_MS = 2500;

const categorySummary = computed(() =>
  buildMenuPrintCategorySummary({
    categories: categories.value,
    products: products.value,
    selectedCategoryIds: selectedCategoryIds.value,
  })
);

const rawPages = computed(() =>
  buildMenuPrintPages({
    categories: categories.value,
    products: products.value,
    selectedCategoryIds: selectedCategoryIds.value,
  })
);

const pages = computed(() =>
  paginatedPages.value.length > 0 ? paginatedPages.value : rawPages.value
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
  if (isPaginating.value || pages.value.length === 0) return;
  window.print();
}

function whiskyItems(page) {
  return (page.sections || []).flatMap((section) => section.items || []);
}

function collectMeasurements(root) {
  const measurements = {};

  root.querySelectorAll("[data-category-page]").forEach((pageElement) => {
    const categoryId = pageElement.getAttribute("data-category-page");
    const bodyElement = pageElement.querySelector(".menu-page-body");

    if (!categoryId || !bodyElement) return;

    const itemHeights = {};
    pageElement.querySelectorAll("[data-menu-item]").forEach((itemElement) => {
      const itemId = itemElement.getAttribute("data-menu-item");
      if (!itemId) return;

      itemHeights[itemId] = itemElement.getBoundingClientRect().height;
    });

    const tableHeadElement = pageElement.querySelector(".whisky-table thead");

    measurements[categoryId] = {
      availableHeight: bodyElement.clientHeight,
      itemHeights,
      tableHeadHeight: tableHeadElement
        ? tableHeadElement.getBoundingClientRect().height
        : 0,
    };
  });

  return measurements;
}

async function paginatePreview() {
  const run = ++paginationRun;
  const sourcePages = rawPages.value;

  if (sourcePages.length === 0) {
    paginatedPages.value = [];
    isPaginating.value = false;
    return;
  }

  isPaginating.value = true;
  paginatedPages.value = [];
  await nextTick();
  if (run !== paginationRun) return;

  if (typeof document !== "undefined" && document.fonts?.ready) {
    let timerId = null;
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => {
          timerId = setTimeout(resolve, FONT_WAIT_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      console.warn("메뉴판 폰트 로딩 대기 실패:", error);
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  }
  if (run !== paginationRun) return;

  await nextTick();
  if (run !== paginationRun) return;

  const rootElement = previewRoot.value;
  if (!rootElement) {
    isPaginating.value = false;
    return;
  }

  const measurements = collectMeasurements(rootElement);
  paginatedPages.value = paginateMenuPrintPages(sourcePages, measurements);

  if (run === paginationRun) {
    isPaginating.value = false;
  }
}

function handleFontsLoadingDone() {
  paginatePreview();
}

watch(
  rawPages,
  () => {
    paginatePreview();
  },
  { flush: "post" }
);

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
  if (document.fonts?.addEventListener) {
    document.fonts.addEventListener("loadingdone", handleFontsLoadingDone);
  }
  loadData();
});

onBeforeUnmount(() => {
  paginationRun += 1;
  document.body.classList.remove(PRINT_BODY_CLASS);
  if (document.fonts?.removeEventListener) {
    document.fonts.removeEventListener("loadingdone", handleFontsLoadingDone);
  }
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
  gap: 10px;
  margin: 0 0 10px;
  padding: 0 4px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.65);
}

.preview-status {
  font-size: 11px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.42);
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
  gap: 28px;
  width: fit-content;
  margin: 0 auto;
  transition: opacity 0.18s ease;
}

.menu-print-preview.is-paginating {
  opacity: 0.35;
  pointer-events: none;
}

.menu-page {
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  max-height: 297mm;
  padding: 12.5mm 14mm 9.5mm;
  overflow: hidden;
  color: #2a221b;
  font-family: "Noto Serif KR", "Nanum Myeongjo", "Batang", Georgia, serif;
  background-color: #f4efe6;
  background-image: radial-gradient(
      ellipse at 18% 12%,
      rgba(255, 252, 245, 0.72),
      transparent 52%
    ),
    radial-gradient(
      ellipse at 82% 88%,
      rgba(212, 196, 170, 0.22),
      transparent 55%
    ),
    radial-gradient(
      ellipse at center,
      transparent 58%,
      rgba(159, 137, 110, 0.24) 100%
    ),
    repeating-linear-gradient(
      0deg,
      rgba(120, 99, 76, 0.025) 0,
      rgba(120, 99, 76, 0.025) 1px,
      transparent 1px,
      transparent 4px
    ),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.055'/%3E%3C/svg%3E");
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.38);
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.menu-page::before {
  content: "";
  position: absolute;
  inset: 5.5mm;
  border: 0.2mm solid rgba(126, 106, 84, 0.28);
  pointer-events: none;
}

.menu-watermark {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) rotate(-14deg);
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 112pt;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: rgba(110, 90, 68, 0.045);
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
}

.menu-page-head {
  position: relative;
  flex: 0 0 auto;
  padding: 0 0 5mm;
  text-align: center;
}

.menu-head-branch {
  position: absolute;
  top: -1mm;
  width: 34mm;
  opacity: 0.72;
  pointer-events: none;
}

.menu-head-branch-left {
  left: -5mm;
}

.menu-head-branch-right {
  right: -5mm;
  transform: scaleX(-1);
}

.menu-head-branch img {
  display: block;
  width: 100%;
  height: auto;
}

.menu-brand-wordmark {
  margin: 0 0 2.2mm;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 9.5pt;
  font-weight: 600;
  letter-spacing: 0.52em;
  text-indent: 0.52em;
  color: #3b3027;
}

.menu-script-title {
  margin: 1.8mm 0 1.8mm;
  font-family: "Pinyon Script", "Cormorant Garamond", Georgia, serif;
  font-size: 54pt;
  font-weight: 400;
  line-height: 1.14;
  letter-spacing: 0.01em;
  color: #211a14;
}

.menu-script-title.is-serif {
  font-family: "Cormorant Garamond", "Noto Serif KR", Georgia, serif;
  font-size: 40pt;
  line-height: 1.12;
  letter-spacing: 0.06em;
}

.menu-hero-subtitle {
  margin: 2.6mm 0 0;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 9.5pt;
  font-weight: 600;
  letter-spacing: 0.34em;
  text-indent: 0.34em;
  color: #4f4135;
}

.menu-hero-korean {
  margin: 1.4mm 0 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 10.5pt;
  font-weight: 500;
  letter-spacing: 0.12em;
  color: #5d4c3d;
}

.menu-head-ornament {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.6mm;
  margin-top: 3.6mm;
}

.menu-head-ornament span {
  display: block;
  width: 16mm;
  height: 0.2mm;
  background: linear-gradient(90deg, transparent, #9d886f, transparent);
}

.menu-head-ornament i {
  width: 1.4mm;
  height: 1.4mm;
  border: 0.2mm solid #8b7359;
  transform: rotate(45deg);
}

.menu-page-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  padding-top: 1.5mm;
  overflow: hidden;
}

.menu-section + .menu-section {
  margin-top: 5mm;
}

.menu-section-head {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4mm;
  box-sizing: border-box;
  height: 9.5mm;
  margin: 0 0 5mm;
}

.menu-section-head::before,
.menu-section-head::after {
  content: "";
  flex: 1 1 auto;
  height: 0.22mm;
  background: linear-gradient(90deg, transparent, #a38d74 55%, #a38d74);
}

.menu-section-head::after {
  background: linear-gradient(90deg, #a38d74, #a38d74 45%, transparent);
}

.menu-section-head h3 {
  margin: 0;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 18pt;
  font-style: italic;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #2b221b;
  white-space: nowrap;
}

.menu-items {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 12mm;
  row-gap: 8.5mm;
  align-items: start;
}

.menu-item {
  min-width: 0;
  break-inside: avoid;
  page-break-inside: avoid;
}

.menu-item-head {
  display: flex;
  align-items: flex-start;
  gap: 1.4mm;
}

.menu-item-title {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 1.4mm;
  min-width: 0;
}

.menu-item-title h4 {
  margin: 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 16pt;
  font-weight: 600;
  line-height: 1.32;
  letter-spacing: -0.015em;
  color: #241c16;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.menu-leader {
  flex: 1 1 5mm;
  min-width: 4mm;
  height: 0;
  margin-top: 3.6mm;
  border-bottom: 0.22mm dotted #a7947f;
}

.menu-item-price {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.4mm;
}

.menu-price {
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 16pt;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: 0.03em;
  font-variant-numeric: tabular-nums;
  color: #2c2118;
  white-space: nowrap;
}

.menu-item-abv {
  display: inline-block;
  margin: 1.4mm 0 0;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 10pt;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.1em;
  color: #8a3e2a;
  white-space: nowrap;
}

.menu-best {
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 8.5pt;
  font-style: italic;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #8a3e2a;
}

.menu-item-subtitle {
  margin: 1.5mm 0 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 10.2pt;
  font-weight: 600;
  line-height: 1.45;
  letter-spacing: 0.005em;
  color: #7d4b26;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.menu-item-desc {
  margin: 1.1mm 0 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 11pt;
  font-weight: 400;
  line-height: 1.62;
  color: #3e352d;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.menu-item-subtitle + .menu-item-desc {
  margin-top: 0.8mm;
}

.whisky-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.whisky-table th {
  padding: 0 0 3.2mm;
  border-bottom: 0.35mm solid #7d6854;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 9.5pt;
  font-weight: 600;
  letter-spacing: 0.28em;
  color: #3f3328;
  text-align: left;
}

.whisky-col-price {
  width: 34mm;
  padding-right: 1mm !important;
  text-align: right !important;
}

.whisky-row td {
  padding: 4.5mm 0;
  border-bottom: 0.2mm solid rgba(126, 106, 84, 0.35);
  vertical-align: top;
}

.whisky-name-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2mm;
}

.whisky-name {
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 15.5pt;
  font-weight: 600;
  line-height: 1.32;
  color: #261e17;
}

.whisky-abv {
  display: inline-block;
  margin: 1.4mm 0 0;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 10pt;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.1em;
  color: #8a3e2a;
  white-space: nowrap;
}

.whisky-subtitle {
  margin: 1.5mm 0 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 10.2pt;
  font-weight: 600;
  line-height: 1.45;
  color: #7d4b26;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.whisky-desc {
  margin: 1mm 0 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 11pt;
  line-height: 1.6;
  color: #3e352d;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.whisky-price-cell {
  padding-right: 1mm !important;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 15.5pt;
  font-weight: 600;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
  color: #2c2118;
  text-align: right;
  white-space: nowrap;
}

.menu-jabaekju {
  position: relative;
  flex: 0 0 auto;
  margin-top: 2.5mm;
  padding: 3.5mm 4mm 3.7mm;
  border-top: 0.22mm solid #a8957f;
  border-bottom: 0.22mm solid #a8957f;
  text-align: center;
  break-inside: avoid;
}

.menu-jabaekju-title {
  margin: 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 11.5pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #2a211a;
}

.menu-jabaekju-title span {
  margin-right: 2mm;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 8.8pt;
  font-weight: 700;
  letter-spacing: 0.28em;
  color: #8a3e2a;
}

.menu-jabaekju-desc {
  margin: 1.4mm 0 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 9.6pt;
  line-height: 1.55;
  color: #55483c;
  word-break: keep-all;
}

.menu-whisky-art {
  position: relative;
  flex: 0 0 auto;
  padding-top: 3mm;
  text-align: center;
}

.menu-whisky-art img {
  display: block;
  width: 100%;
  max-height: 24mm;
  object-fit: contain;
  opacity: 0.86;
}

.menu-page-foot {
  position: relative;
  flex: 0 0 auto;
  margin-top: 3.5mm;
  padding-top: 2.5mm;
  border-top: 0.2mm solid rgba(126, 106, 84, 0.35);
  text-align: center;
}

.menu-foot-note {
  margin: 0;
  font-family: "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 8.8pt;
  line-height: 1.45;
  letter-spacing: 0.05em;
  color: #5a4c3e;
  word-break: keep-all;
}

.menu-page-count {
  position: absolute;
  right: 0;
  bottom: 0;
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 8.5pt;
  letter-spacing: 0.16em;
  color: #8a7763;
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
    opacity: 1 !important;
    pointer-events: auto !important;
  }

  body.menu-print-open .menu-page {
    width: 210mm !important;
    height: 297mm !important;
    max-height: 297mm !important;
    margin: 0 !important;
    background-color: #f4efe6 !important;
    background-image: radial-gradient(
        ellipse at 18% 12%,
        rgba(255, 252, 245, 0.72),
        transparent 52%
      ),
      radial-gradient(
        ellipse at 82% 88%,
        rgba(212, 196, 170, 0.22),
        transparent 55%
      ),
      radial-gradient(
        ellipse at center,
        transparent 58%,
        rgba(159, 137, 110, 0.24) 100%
      ) !important;
    box-shadow: none !important;
    overflow: hidden !important;
    break-after: page;
    page-break-after: always;
    break-inside: avoid;
  }

  body.menu-print-open .menu-page:last-child {
    break-after: auto;
    page-break-after: auto;
  }
}
</style>
