<template>
  <div class="receipt" aria-hidden="true">
    <div class="receipt-top">
      <img class="receipt-logo" :src="logoUrl" alt="혼자야" />
      <p v-if="store.name" class="store-name">{{ store.name }}</p>
      <p v-if="store.ownerName" class="store-line">
        대표 {{ store.ownerName }}
      </p>
      <p v-if="store.registrationNo" class="store-line">
        사업자등록번호 {{ store.registrationNo }}
      </p>
      <p v-if="store.address" class="store-line">{{ store.address }}</p>
      <p v-if="store.phone" class="store-line">TEL {{ store.phone }}</p>
    </div>

    <div class="divider"></div>

    <h1 class="receipt-title">영수증</h1>

    <div class="meta">
      <div v-if="tableLabel" class="row bold">
        <span>테이블</span>
        <span>{{ tableLabel }}</span>
      </div>
      <div v-if="payload.receiptNo" class="row">
        <span>영수증번호</span>
        <span>{{ payload.receiptNo }}</span>
      </div>
      <div v-if="paidAtText" class="row">
        <span>결제일시</span>
        <span>{{ paidAtText }}</span>
      </div>
    </div>

    <div class="divider"></div>

    <div v-if="items.length === 0" class="empty">주문 내역이 없습니다.</div>
    <div v-else class="items">
      <div v-for="(item, index) in items" :key="index" class="item">
        <div class="row bold">
          <span>{{ item.name }} × {{ item.quantity }}</span>
          <span>{{ formatMoney(item.amount) }}</span>
        </div>
        <p
          v-for="(option, optionIndex) in item.options"
          :key="optionIndex"
          class="option"
        >
          · {{ option }}
        </p>
      </div>
    </div>

    <div class="divider"></div>

    <div class="totals">
      <div class="row">
        <span>주문금액</span>
        <span>{{ formatMoney(originalAmount || totalAmount) }}</span>
      </div>
      <div v-if="discountTotal > 0" class="row">
        <span>할인</span>
        <span>-{{ formatMoney(discountTotal) }}</span>
      </div>
      <div v-if="pointsUsed > 0" class="row">
        <span>포인트 사용</span>
        <span>-{{ formatMoney(pointsUsed) }}</span>
      </div>
      <div class="row final-total">
        <span>결제금액</span>
        <span>{{ formatMoney(totalAmount) }}</span>
      </div>
    </div>

    <div v-if="payments.length > 0" class="payments">
      <div v-for="(payment, index) in payments" :key="index" class="payment">
        <div class="row">
          <span>{{ paymentLabel(payment) }}</span>
          <span>{{ formatMoney(payment.amount) }}</span>
        </div>
        <p v-if="payment.approvalNo" class="approval">
          승인번호 {{ payment.approvalNo }}
        </p>
      </div>
    </div>

    <div v-else-if="totalAmount <= 0" class="payments">
      <div class="payment">
        <div class="row">
          <span>할인 처리</span>
          <span>{{ formatMoney(0) }}</span>
        </div>
      </div>
    </div>

    <div v-if="cashReceipt.requested === true" class="cash-receipt">
      <div class="divider"></div>
      <div class="row bold">
        <span>현금영수증</span>
        <span>{{ cashReceiptStatusLabel }}</span>
      </div>
      <div v-if="cashReceipt.typeLabel" class="row">
        <span>구분</span>
        <span>{{ cashReceipt.typeLabel }}</span>
      </div>
      <div v-if="cashReceipt.number" class="row">
        <span>번호</span>
        <span>{{ cashReceipt.number }}</span>
      </div>
      <div v-if="cashReceipt.approvalNo" class="row">
        <span>승인번호</span>
        <span>{{ cashReceipt.approvalNo }}</span>
      </div>
    </div>

    <div v-if="payload.customerNote" class="customer-note">
      <div class="divider"></div>
      <p>요청사항: {{ payload.customerNote }}</p>
    </div>

    <div class="divider"></div>

    <div class="review">
      <p class="review-title">네이버 영수증 리뷰</p>
      <p class="review-text">
        네이버 지도·플레이스에서 영수증을 인증하고 리뷰를 남겨주세요.
      </p>
    </div>

    <div class="divider"></div>
    <p class="footer">감사합니다</p>
  </div>
</template>

<script setup>
import { computed } from "vue";

import logoUrl from "@/assets/logo.png";

const props = defineProps({
  payload: {
    type: Object,
    default: () => ({}),
  },
});

const CASH_RECEIPT_STATUS_LABELS = {
  REQUESTED: "발급 요청",
  ISSUED: "발급 완료",
  FAILED: "발급 실패",
  NONE: "요청 없음",
};

const store = computed(() => props.payload?.store || {});
const items = computed(() =>
  Array.isArray(props.payload?.items) ? props.payload.items : []
);
const payments = computed(() =>
  Array.isArray(props.payload?.payments) ? props.payload.payments : []
);
const cashReceipt = computed(() => props.payload?.cashReceipt || {});
const totals = computed(() => props.payload?.totals || {});
const originalAmount = computed(() => Number(totals.value.originalAmount || 0));
const discountTotal = computed(() => Number(totals.value.discountTotal || 0));
const pointsUsed = computed(() => Number(totals.value.pointsUsed || 0));
const totalAmount = computed(() => Number(totals.value.totalAmount || 0));
const tableLabel = computed(() => {
  const table = props.payload?.table || {};

  return table.label || (table.number ? `${table.number}번 테이블` : "");
});
const paidAtText = computed(() => formatDateTime(props.payload?.paidAt));
const cashReceiptStatusLabel = computed(
  () =>
    CASH_RECEIPT_STATUS_LABELS[
      String(cashReceipt.value.status || "").toUpperCase()
    ] || "발급 요청"
);

function formatMoney(value) {
  return `${Math.max(0, Math.round(Number(value || 0))).toLocaleString(
    "ko-KR"
  )}원`;
}

function formatDateTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const pad = (part) => String(part).padStart(2, "0");

  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function paymentLabel(payment) {
  return payment?.methodLabel || payment?.method || "결제";
}
</script>

<style scoped>
.receipt {
  box-sizing: border-box;
  width: 340px;
  padding: 18px 18px 22px;
  background: #ffffff;
  color: #111111;
  font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR",
    sans-serif;
  font-size: 12px;
  line-height: 1.45;
  letter-spacing: -0.01em;
}

.receipt-top {
  text-align: center;
}

.receipt-logo {
  display: block;
  width: 170px;
  max-width: 82%;
  height: auto;
  margin: 0 auto 8px;
  object-fit: contain;
}

.store-name {
  margin: 2px 0;
  font-size: 18px;
  font-weight: 800;
}

.store-line {
  margin: 1px 0;
  font-size: 11px;
  color: #333333;
}

.divider {
  height: 1px;
  margin: 10px 0;
  background: repeating-linear-gradient(
    to right,
    #222222 0,
    #222222 4px,
    transparent 4px,
    transparent 8px
  );
}

.receipt-title {
  margin: 4px 0 10px;
  font-size: 20px;
  font-weight: 800;
  text-align: center;
  letter-spacing: 0.12em;
}

.meta,
.totals,
.payments,
.cash-receipt {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.row > span:last-child {
  flex: 0 0 auto;
  text-align: right;
  word-break: break-all;
}

.row.bold {
  font-weight: 700;
}

.items {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.option {
  margin: 1px 0 0;
  font-size: 11px;
  color: #444444;
}

.empty {
  padding: 8px 0;
  text-align: center;
  color: #555555;
}

.totals {
  gap: 4px;
}

.final-total {
  margin-top: 5px;
  font-size: 17px;
  font-weight: 800;
}

.payments {
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid #dddddd;
  gap: 6px;
}

.approval {
  margin: 1px 0 0;
  font-size: 11px;
  color: #555555;
  text-align: right;
}

.cash-receipt {
  margin-top: 2px;
}

.customer-note {
  font-size: 11px;
}

.review {
  text-align: center;
}

.review-title {
  margin: 0 0 3px;
  font-size: 14px;
  font-weight: 800;
}

.review-text {
  margin: 0;
  font-size: 11px;
  color: #333333;
}

.footer {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  text-align: center;
}
</style>
