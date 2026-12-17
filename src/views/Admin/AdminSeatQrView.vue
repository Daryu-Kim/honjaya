<template>
  <div class="admin-seat-qr-view">
    <header class="page-header no-print">
      <div class="header-left">
        <p class="eyebrow">ADMIN SEAT QR</p>
        <h1>좌석 QR 인쇄</h1>
        <p class="description">
          혼자야 · {{ seatList.length }}개 좌석 · 영수증으로 잘라 좌석/테이블에
          붙여주세요
        </p>
      </div>

      <div class="header-actions">
        <router-link to="/admin/tables" class="ghost-button">
          ← 뒤로
        </router-link>
        <button
          type="button"
          class="primary-button"
          :disabled="!seatList.length"
          @click="printNow"
        >
          인쇄 / PDF 저장
        </button>
        <button
          type="button"
          class="ghost-button"
          :disabled="!seatList.length"
          @click="downloadSvg"
        >
          SVG 다운로드
        </button>
      </div>
    </header>

    <section class="tool-panel no-print">
      <div class="tool-grid">
        <label class="tool-field">
          <span class="tool-label">
            카드 높이
            <strong>{{ cardHeightCm }}cm</strong>
          </span>
          <input
            v-model.number="cardHeightCm"
            type="range"
            min="6"
            max="11"
            step="0.5"
            class="tool-range"
          />
        </label>

        <label class="tool-field">
          <span class="tool-label">
            자르기 간격
            <strong>{{ cutGapPx }}px</strong>
          </span>
          <input
            v-model.number="cutGapPx"
            type="range"
            min="0"
            max="80"
            step="4"
            class="tool-range"
          />
        </label>
      </div>

      <p class="tool-hint">
        인쇄 시 '배경 그래픽' 옵션을 켜야 카드 색깔이 나와요. · 'PDF로 저장'
        선택 시 PDF로 한 번에 저장돼요.
      </p>
      <p class="tool-target">
        QR을 찍으면
        <strong>{{ baseUrl }}/?table=번호</strong>
        주소로 바로 입장 화면이 열려요.
      </p>
      <p v-if="downloadNotice" class="download-notice" role="status">
        {{ downloadNotice }}
      </p>
    </section>

    <p v-if="errorMessage" class="state-box no-print">
      {{ errorMessage }}
      <button type="button" class="state-retry" @click="loadTables">
        다시 시도
      </button>
    </p>
    <p v-else-if="isLoading" class="state-box no-print">
      좌석 정보를 불러오는 중이에요.
    </p>
    <p v-else-if="!seatList.length" class="state-box no-print">
      등록된 좌석이 없어요. 먼저 테이블 관리에서 좌석을 등록해 주세요.
    </p>

    <section v-else class="sheet-wrap">
      <div class="seat-sheet" :style="sheetStyle">
        <article
          v-for="seat in seatList"
          :key="seat.tableNumber"
          class="seat-card"
        >
          <p class="seat-brand">혼자야</p>

          <div class="seat-qr-box">
            <svg
              class="seat-qr"
              :viewBox="seat.qrViewBox"
              role="img"
              :aria-label="`${seat.tableNumber}번 자리 QR 코드`"
              shape-rendering="crispEdges"
            >
              <rect :width="seat.qrSize" :height="seat.qrSize" fill="#ffffff" />
              <path :d="seat.qrPath" fill="#111111" />
            </svg>
          </div>

          <p class="seat-label">— {{ seat.tableNumber }}번 자리 —</p>
          <p class="seat-zone">{{ seat.zoneLabel }}</p>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { normalizeTableNumber } from "@/lib/orderSheet";
import {
  PUBLIC_APP_ORIGIN,
  buildQrCode,
  buildSeatEntryUrl,
  buildSeatSheetSvg,
  downloadSvgFile,
  resolvePublicOrigin,
} from "@/lib/seatQr";
import { fetchTableMaster, zoneLabel } from "@/lib/tableMaster";

const PRINT_BODY_CLASS = "seat-qr-print-open";
const PAGE_TITLE = "혼자야 좌석 QR 인쇄";
const CARD_HEIGHT_DEFAULT = 8;
const CUT_GAP_DEFAULT = 40;

const tables = ref([]);
const isLoading = ref(true);
const errorMessage = ref("");
const cardHeightCm = ref(CARD_HEIGHT_DEFAULT);
const cutGapPx = ref(CUT_GAP_DEFAULT);
const baseUrl = ref(PUBLIC_APP_ORIGIN);
const downloadNotice = ref("");

let previousTitle = "";
let noticeTimer = null;

const sheetStyle = computed(() => ({
  "--card-height": `${Number(cardHeightCm.value) * 10}mm`,
  "--cut-gap": `${Number(cutGapPx.value)}px`,
}));

const seatList = computed(() => {
  return tables.value
    .map((table) => ({
      tableNumber: Number(normalizeTableNumber(table.tableNumber)),
      zone: String(table.zone || "").toUpperCase(),
    }))
    .filter(
      (table) => Number.isFinite(table.tableNumber) && table.tableNumber > 0
    )
    .sort((a, b) => a.tableNumber - b.tableNumber)
    .map((table) => {
      const url = buildSeatEntryUrl(table.tableNumber, baseUrl.value);
      const qr = buildQrCode(url);

      return {
        tableNumber: table.tableNumber,
        zoneLabel: zoneLabel(table.zone),
        url,
        qrSize: qr.size,
        qrViewBox: qr.viewBox,
        qrPath: qr.path,
      };
    });
});

function dateStamp() {
  const now = new Date();

  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}${String(now.getDate()).padStart(2, "0")}`;
}

async function loadTables() {
  isLoading.value = true;
  errorMessage.value = "";

  try {
    tables.value = await fetchTableMaster();
  } catch (error) {
    console.error("좌석 목록 조회 실패:", error);
    tables.value = [];
    errorMessage.value =
      error?.message ||
      "좌석 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.";
  } finally {
    isLoading.value = false;
  }
}

function printNow() {
  if (!seatList.value.length || typeof window === "undefined") return;

  const currentTitle = document.title;

  document.title = `혼자야_좌석_QR_인쇄_${dateStamp()}`;
  window.print();
  document.title = currentTitle;
}

function downloadSvg() {
  if (!seatList.value.length || typeof window === "undefined") return;

  const svg = buildSeatSheetSvg({
    cards: seatList.value.map((seat) => ({
      tableNumber: seat.tableNumber,
      zoneLabel: seat.zoneLabel,
      qrSize: seat.qrSize,
      qrPath: seat.qrPath,
    })),
    cardHeightCm: Number(cardHeightCm.value),
    gapPx: Number(cutGapPx.value),
  });

  downloadSvgFile(`혼자야_좌석_QR_${dateStamp()}.svg`, svg);

  downloadNotice.value = "좌석 QR SVG 파일을 저장했어요.";
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    downloadNotice.value = "";
    noticeTimer = null;
  }, 3000);
}

onMounted(() => {
  previousTitle = document.title;
  document.title = PAGE_TITLE;
  document.body.classList.add(PRINT_BODY_CLASS);
  baseUrl.value = resolvePublicOrigin();
  loadTables();
});

onBeforeUnmount(() => {
  document.body.classList.remove(PRINT_BODY_CLASS);
  document.title = previousTitle;

  if (noticeTimer) {
    window.clearTimeout(noticeTimer);
    noticeTimer = null;
  }
});
</script>

<style lang="scss" scoped>
.admin-seat-qr-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  box-sizing: border-box;
  min-height: 100%;
  padding: 24px;
  color: #fff;
  text-align: left;
}

.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.header-left {
  min-width: 0;

  .eyebrow {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.52);
  }

  h1 {
    margin: 0 0 8px;
    font-size: 28px;
    font-weight: 800;
  }

  .description {
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
    color: rgba(255, 255, 255, 0.68);
  }
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ghost-button,
.primary-button,
.state-retry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  padding: 11px 16px;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: transform 0.15s ease, background 0.15s ease, opacity 0.15s ease;
}

.ghost-button {
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;

  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.12);
    transform: translateY(-1px);
  }
}

.primary-button {
  border: 1px solid #d4af6a;
  background: #d4af6a;
  color: #17131d;

  &:hover:not(:disabled) {
    background: #e5c17e;
    transform: translateY(-1px);
  }
}

.ghost-button:disabled,
.primary-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.tool-panel {
  display: grid;
  gap: 12px;
  padding: 18px 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.04);
}

.tool-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px 24px;
}

.tool-field {
  display: grid;
  gap: 8px;
}

.tool-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.72);

  strong {
    font-size: 14px;
    color: #d4af6a;
  }
}

.tool-range {
  width: 100%;
  accent-color: #d4af6a;
}

.tool-hint,
.tool-target {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.6);
}

.tool-target strong {
  font-weight: 600;
  color: rgba(255, 255, 255, 0.86);
  word-break: break-all;
}

.download-notice {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: #86efac;
}

.state-box {
  margin: 0;
  padding: 28px 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 14px;
  text-align: center;
  color: rgba(255, 255, 255, 0.72);
}

.state-retry {
  margin-left: 10px;
  padding: 7px 12px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.sheet-wrap {
  overflow-x: auto;
  padding-bottom: 4px;
}

.seat-sheet {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--cut-gap, 40px);
  box-sizing: border-box;
  width: 100%;
  max-width: 210mm;
  margin: 0 auto;
  padding: 8mm;
  border-radius: 4px;
  background: #ffffff;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
}

.seat-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  height: var(--card-height, 80mm);
  padding: calc(var(--card-height, 80mm) * 0.075) 0;
  overflow: hidden;
  border-radius: 4mm;
  background: #17131d;
  color: #ffffff;
  text-align: center;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.seat-brand {
  margin: 0;
  padding-left: 0.22em;
  font-size: calc(var(--card-height, 80mm) * 0.066);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.22em;
}

.seat-qr-box {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: min(68%, calc(var(--card-height, 80mm) * 0.56));
  aspect-ratio: 1 / 1;
  padding: calc(var(--card-height, 80mm) * 0.045);
  border: 1px solid #c9a45c;
  border-radius: 8%;
  background: #ffffff;
}

.seat-qr {
  display: block;
  width: 100%;
  height: 100%;
}

.seat-label {
  margin: 0;
  padding-left: 0.16em;
  font-family: Georgia, "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: calc(var(--card-height, 80mm) * 0.05);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.16em;
  color: #d4af6a;
}

.seat-zone {
  margin: 0;
  padding-left: 0.2em;
  font-size: calc(var(--card-height, 80mm) * 0.03);
  line-height: 1.1;
  letter-spacing: 0.2em;
  color: rgba(255, 255, 255, 0.74);
}

@media screen and (max-width: 760px) {
  .admin-seat-qr-view {
    padding: 16px;
  }

  .seat-sheet {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<style>
/* 인쇄용 — scoped 로 두면 body·레이아웃 선택자에 닿지 않아 따로 둡니다. */
@media print {
  @page {
    size: A4 portrait;
    margin: 8mm;
  }

  body.seat-qr-print-open .admin-layout {
    display: block;
    min-height: 0;
    background: #ffffff;
    color: #111111;
  }

  body.seat-qr-print-open .admin-sidebar,
  body.seat-qr-print-open .admin-topbar,
  body.seat-qr-print-open .mobile-menu-backdrop,
  body.seat-qr-print-open .no-print {
    display: none !important;
  }

  body.seat-qr-print-open .admin-main {
    display: block;
    margin: 0;
  }

  body.seat-qr-print-open .admin-content {
    padding: 0;
    background: #ffffff;
  }

  body.seat-qr-print-open .admin-seat-qr-view {
    gap: 0;
    min-height: 0;
    padding: 0;
  }

  body.seat-qr-print-open .sheet-wrap {
    overflow: visible;
    padding: 0;
  }

  body.seat-qr-print-open .seat-sheet {
    width: 100%;
    max-width: none;
    margin: 0;
    padding: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--cut-gap, 40px);
  }

  body.seat-qr-print-open .seat-card {
    break-inside: avoid;
    page-break-inside: avoid;
    box-shadow: none;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
</style>
