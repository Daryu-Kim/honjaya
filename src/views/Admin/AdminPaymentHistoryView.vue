<template>
  <div class="admin-payment-history-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">ADMIN PAYMENT HISTORY</p>
        <h1>결제 내역</h1>
        <p class="description">
          결제 완료된 주문서를 조회하고 조건별로 검색할 수 있어요.
        </p>
      </div>
    </header>

    <section class="filter-section">
      <div class="filter-card">
        <div class="filter-grid">
          <div class="filter-group wide">
            <label for="paymentKeyword">검색</label>
            <input
              id="paymentKeyword"
              v-model.trim="keyword"
              type="text"
              placeholder="주문서 번호, 테이블, 표시명 검색"
            />
          </div>

          <div class="filter-group">
            <label for="paymentStartDate">시작일</label>
            <input id="paymentStartDate" v-model="startDate" type="date" />
          </div>

          <div class="filter-group">
            <label for="paymentEndDate">종료일</label>
            <input id="paymentEndDate" v-model="endDate" type="date" />
          </div>

          <div class="filter-group">
            <label for="paymentMinAmount">최소 금액</label>
            <input
              id="paymentMinAmount"
              v-model.number="minAmount"
              type="number"
              min="0"
              placeholder="0"
            />
          </div>

          <div class="filter-group">
            <label for="paymentMaxAmount">최대 금액</label>
            <input
              id="paymentMaxAmount"
              v-model.number="maxAmount"
              type="number"
              min="0"
              placeholder="제한 없음"
            />
          </div>

          <div class="filter-group">
            <label for="paymentTag">태그</label>
            <select id="paymentTag" v-model="selectedTag">
              <option value="ALL">전체</option>
              <option v-for="tag in availableTags" :key="tag" :value="tag">
                {{ tag }}
              </option>
            </select>
          </div>

          <div class="filter-group">
            <label for="paymentWeekday">요일</label>
            <select id="paymentWeekday" v-model="selectedWeekday">
              <option value="ALL">전체</option>
              <option
                v-for="weekday in weekdayOptions"
                :key="weekday.value"
                :value="weekday.value"
              >
                {{ weekday.label }}
              </option>
            </select>
          </div>

          <div class="filter-group">
            <label for="paymentMethod">결제수단</label>
            <select id="paymentMethod" v-model="selectedPaymentMethod">
              <option value="ALL">전체</option>
              <option
                v-for="option in paymentMethodOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </div>
        </div>

        <div class="filter-actions">
          <button type="button" class="preset-button" @click="setToday">
            오늘
          </button>
          <button type="button" class="preset-button" @click="setThisWeek">
            이번주
          </button>
          <button type="button" class="preset-button" @click="setThisMonth">
            이번달
          </button>
          <button type="button" class="reset-button" @click="resetFilters">
            필터 초기화
          </button>
        </div>
      </div>
    </section>

    <section class="summary-grid">
      <article class="summary-card">
        <span class="summary-label">검색 결과</span>
        <strong>{{ filteredPaymentSheets.length }}건</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">검색 결과 매출</span>
        <strong>{{ formatPrice(filteredTotalAmount) }}원</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">현재 페이지</span>
        <strong>{{ currentPage }} / {{ totalPages }}</strong>
      </article>
    </section>

    <section class="ledger-section">
      <div class="ledger-head">
        <div>
          <h2>결제 원장</h2>
          <p class="description">
            선택한 기간의 결제·환불 기록이에요. (영업일 기준)
          </p>
        </div>
        <button
          type="button"
          class="preset-button"
          :disabled="isLoadingLedger"
          @click="loadLedger"
        >
          새로고침
        </button>
      </div>

      <p v-if="ledgerError" class="ledger-error">{{ ledgerError }}</p>
      <p v-if="ledgerPrintMessage" class="receipt-print-message" role="status">
        {{ ledgerPrintMessage }}
      </p>
      <p v-if="ledgerPrintError" class="ledger-error" role="alert">
        {{ ledgerPrintError }}
      </p>

      <div class="summary-grid ledger-summary-grid">
        <article class="summary-card">
          <span class="summary-label">총 결제</span>
          <strong>{{ formatPrice(ledger.totalPaid) }}원</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">총 환불</span>
          <strong>-{{ formatPrice(ledger.totalRefunded) }}원</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">순 매출</span>
          <strong>{{ formatPrice(ledgerNetTotal) }}원</strong>
        </article>
      </div>

      <div v-if="ledgerMethodTotals.length > 0" class="ledger-method-list">
        <span
          v-for="item in ledgerMethodTotals"
          :key="`ledger-method-${item.method}`"
          class="method-chip"
        >
          {{ methodLabel(item.method) }}
          <strong>{{ formatPrice(item.amount) }}원</strong>
          <em v-if="item.refunded > 0">-{{ formatPrice(item.refunded) }}원</em>
        </span>
      </div>

      <div v-if="isLoadingLedger" class="empty-box">
        <p>결제 원장을 불러오는 중이에요.</p>
      </div>

      <div v-else-if="ledger.payments.length === 0" class="empty-box">
        <p>결제 기록이 없어요.</p>
      </div>

      <div v-else class="table-wrap">
        <table class="payment-table ledger-table">
          <thead>
            <tr>
              <th>일시</th>
              <th>주문서</th>
              <th>테이블</th>
              <th>결제수단</th>
              <th>결제자</th>
              <th>금액</th>
              <th>환불</th>
              <th v-if="canRefund || canManage">관리</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="payment in ledger.payments" :key="payment.id">
              <td>{{ formatDateTime(payment.occurredAt) }}</td>
              <td>{{ payment.orderSheetId }}</td>
              <td>{{ payment.tableNumber || "-" }}</td>
              <td>{{ methodLabel(payment.method) }}</td>
              <td>{{ payment.payerLabel || "-" }}</td>
              <td>
                <strong>{{ formatPrice(payment.amount) }}원</strong>
              </td>
              <td>
                <span v-if="payment.refundedAmount > 0" class="refund-amount">
                  -{{ formatPrice(payment.refundedAmount) }}원
                </span>
                <span v-else class="muted-text">-</span>
              </td>
              <td v-if="canRefund || canManage">
                <div class="ledger-actions">
                  <button
                    v-if="canManage"
                    type="button"
                    class="preset-button small"
                    :disabled="
                      isLedgerReprintBusy(payment) ||
                      !canReprintLedgerPayment(payment)
                    "
                    :title="
                      canReprintLedgerPayment(payment)
                        ? ''
                        : '결제 완료된 주문서만 영수증을 재출력할 수 있어요.'
                    "
                    @click="printLedgerReceipt(payment)"
                  >
                    {{
                      isLedgerReprintBusy(payment)
                        ? "출력 중..."
                        : "영수증 재출력"
                    }}
                  </button>
                  <button
                    v-if="canRefund"
                    type="button"
                    class="preset-button small"
                    :disabled="payment.refundedAmount >= payment.amount"
                    @click="openRefundModal(payment)"
                  >
                    환불
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="ledger.refunds.length > 0" class="ledger-refund-block">
        <h3>환불 기록</h3>
        <ul class="ledger-refund-list">
          <li v-for="refund in ledger.refunds" :key="refund.id">
            <span>{{ formatDateTime(refund.occurredAt) }}</span>
            <span>{{ refund.orderSheetId }}</span>
            <span>{{ methodLabel(refund.method) }}</span>
            <strong>-{{ formatPrice(refund.amount) }}원</strong>
            <span class="muted-text">{{ refund.reason || "-" }}</span>
          </li>
        </ul>
      </div>
    </section>

    <section class="table-section">
      <p v-if="printReceiptMessage" class="receipt-print-message" role="status">
        {{ printReceiptMessage }}
      </p>
      <p v-if="printReceiptError" class="ledger-error" role="alert">
        {{ printReceiptError }}
      </p>

      <div v-if="isLoadingSheets" class="empty-box">
        <p>결제 내역을 불러오는 중이에요.</p>
      </div>

      <div v-else-if="paginatedPaymentSheets.length === 0" class="empty-box">
        <p>조건에 맞는 결제 내역이 없어요.</p>
      </div>

      <div v-else class="table-wrap">
        <table class="payment-table">
          <thead>
            <tr>
              <th>결제일시</th>
              <th>주문서</th>
              <th>테이블</th>
              <th>태그</th>
              <th>결제수단</th>
              <th>결제금액</th>
              <th v-if="canManage">관리</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="sheet in paginatedPaymentSheets"
              :key="sheet.id"
              class="clickable-row"
              @click="openPaymentSheetDetail(sheet)"
            >
              <td>{{ formatDateTime(sheet.paidAt || sheet.updatedAt) }}</td>
              <td>{{ sheet.orderSheetId || sheet.id }}</td>
              <td>{{ sheet.displayName || `No.${sheet.tableNumber}` }}</td>
              <td>
                <div
                  v-if="normalizeTags(sheet.internalTags).length > 0"
                  class="tag-list"
                >
                  <span
                    v-for="tag in normalizeTags(sheet.internalTags)"
                    :key="`${sheet.id}-${tag}`"
                    class="tag-chip"
                  >
                    {{ tag }}
                  </span>
                </div>
                <span v-else class="muted-text">-</span>
              </td>
              <td>{{ methodLabel(sheet.paymentMethod) }}</td>
              <td>
                <strong>{{ formatPrice(sheet.totalAmount || 0) }}원</strong>
              </td>
              <td v-if="canManage">
                <button
                  type="button"
                  class="preset-button small"
                  :disabled="printingSheetId === printSheetId(sheet)"
                  @click.stop="printReceipt(sheet)"
                >
                  {{
                    printingSheetId === printSheetId(sheet)
                      ? "출력 중..."
                      : "영수증 재출력"
                  }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <nav v-if="totalPages > 1" class="pagination" aria-label="결제 내역 페이지">
      <button
        type="button"
        :disabled="currentPage === 1"
        @click="currentPage -= 1"
      >
        이전
      </button>
      <button
        v-for="page in visiblePages"
        :key="page"
        type="button"
        :class="{ active: currentPage === page }"
        @click="currentPage = page"
      >
        {{ page }}
      </button>
      <button
        type="button"
        :disabled="currentPage === totalPages"
        @click="currentPage += 1"
      >
        다음
      </button>
    </nav>

    <transition name="fade">
      <div
        v-if="selectedPaymentSheet"
        class="modal-overlay"
        @click.self="closePaymentSheetDetail"
      >
        <div class="modal-card payment-detail-modal">
          <div class="modal-head">
            <div>
              <p class="eyebrow">ORDER DETAIL</p>
              <h2>
                {{
                  selectedPaymentSheet.displayName ||
                  `No.${selectedPaymentSheet.tableNumber}`
                }}
              </h2>
              <p class="modal-subtitle">
                {{
                  selectedPaymentSheet.orderSheetId || selectedPaymentSheet.id
                }}
              </p>
            </div>
            <div class="modal-head-actions">
              <button
                v-if="canManage"
                type="button"
                class="preset-button small"
                :disabled="
                  printingSheetId === printSheetId(selectedPaymentSheet)
                "
                @click="printReceipt(selectedPaymentSheet)"
              >
                {{
                  printingSheetId === printSheetId(selectedPaymentSheet)
                    ? "출력 중..."
                    : "영수증 재출력"
                }}
              </button>
              <button
                type="button"
                class="close-button"
                @click="closePaymentSheetDetail"
              >
                X
              </button>
            </div>
          </div>

          <p
            v-if="printReceiptMessage"
            class="receipt-print-message"
            role="status"
          >
            {{ printReceiptMessage }}
          </p>
          <p v-if="printReceiptError" class="ledger-error" role="alert">
            {{ printReceiptError }}
          </p>

          <div class="detail-summary-grid">
            <div class="detail-summary-card">
              <span>Paid At</span>
              <strong>{{
                formatDateTime(
                  selectedPaymentSheet.paidAt || selectedPaymentSheet.updatedAt
                )
              }}</strong>
            </div>
            <div class="detail-summary-card">
              <span>Payment</span>
              <strong>{{
                methodLabel(selectedPaymentSheet.paymentMethod)
              }}</strong>
            </div>
            <div class="detail-summary-card">
              <span>Total</span>
              <strong
                >{{
                  formatPrice(selectedPaymentSheet.totalAmount || 0)
                }}원</strong
              >
            </div>
          </div>

          <section class="detail-section">
            <h3>Orders</h3>

            <div
              v-if="selectedPaymentSheetOrders.length === 0"
              class="detail-empty"
            >
              No order items found.
            </div>

            <div v-else class="detail-order-list">
              <article
                v-for="order in selectedPaymentSheetOrders"
                :key="order.id"
                class="detail-order-card"
              >
                <div class="detail-order-head">
                  <div>
                    <strong>{{ formatDateTime(order.createdAt) }}</strong>
                    <p v-if="order.requestMessage">
                      {{ order.requestMessage }}
                    </p>
                  </div>
                  <span>{{ formatPrice(order.totalPrice || 0) }}원</span>
                </div>

                <div class="detail-item-list">
                  <div
                    v-for="(item, itemIndex) in order.items || []"
                    :key="`${order.id}-${itemIndex}`"
                    class="detail-item-row"
                  >
                    <div class="detail-item-main">
                      <strong>{{ item.productName }}</strong>
                      <p>
                        {{ formatPrice(item.unitPrice || 0) }}원 x
                        {{ item.quantity || 0 }}
                      </p>

                      <div
                        v-if="
                          item.selectedOptions &&
                          item.selectedOptions.length > 0
                        "
                        class="detail-option-list"
                      >
                        <span
                          v-for="(option, optionIndex) in item.selectedOptions"
                          :key="`${order.id}-${itemIndex}-${optionIndex}`"
                        >
                          {{ option.groupName ? `${option.groupName}: ` : ""
                          }}{{ option.optionName }}
                        </span>
                      </div>
                    </div>

                    <strong class="detail-item-total">
                      {{ formatPrice(item.totalPrice || 0) }}원
                    </strong>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>
      </div>
    </transition>
    <transition name="fade">
      <div
        v-if="refundModalState.isOpen"
        class="modal-overlay"
        @click.self="closeRefundModal"
      >
        <div class="modal-card refund-modal">
          <div class="modal-head">
            <div>
              <p class="eyebrow">REFUND</p>
              <h2>결제 환불</h2>
              <p class="modal-subtitle">
                {{ refundModalState.orderSheetId }} ·
                {{ methodLabel(refundModalState.method) }} ·
                {{ formatPrice(refundModalState.paidAmount) }}원 결제
              </p>
            </div>
            <button
              type="button"
              class="close-button"
              @click="closeRefundModal"
            >
              X
            </button>
          </div>

          <div class="refund-field">
            <label for="refundAmount">환불 금액</label>
            <input
              id="refundAmount"
              v-model.number="refundModalState.amount"
              type="number"
              min="1"
              :max="refundModalState.maxAmount"
              placeholder="환불할 금액"
            />
            <p class="refund-helper">
              환불 가능 금액 {{ formatPrice(refundModalState.maxAmount) }}원
            </p>
          </div>

          <div class="refund-field">
            <label for="refundReason">환불 사유</label>
            <input
              id="refundReason"
              v-model.trim="refundModalState.reason"
              type="text"
              maxlength="200"
              placeholder="예: 주문 착오, 서비스 이슈"
            />
          </div>

          <p v-if="refundModalState.error" class="ledger-error">
            {{ refundModalState.error }}
          </p>

          <div class="refund-actions">
            <button
              type="button"
              class="reset-button"
              @click="closeRefundModal"
            >
              취소
            </button>
            <button
              type="button"
              class="preset-button"
              :disabled="refundModalState.isSaving"
              @click="submitRefund"
            >
              {{ refundModalState.isSaving ? "처리 중..." : "환불 처리" }}
            </button>
          </div>
        </div>
      </div>
    </transition>
    <transition name="fade">
      <div
        v-if="receiptReprintState.isOpen"
        class="modal-overlay"
        @click.self="closeReceiptReprintModal"
      >
        <div class="modal-card refund-modal">
          <div class="modal-head">
            <div>
              <p class="eyebrow">RECEIPT</p>
              <h2>영수증 재출력</h2>
              <p class="modal-subtitle">
                {{ receiptReprintState.label }} ·
                {{ receiptReprintState.orderSheetId }}
              </p>
            </div>
            <button
              type="button"
              class="close-button"
              :disabled="receiptReprintState.busy"
              @click="closeReceiptReprintModal"
            >
              X
            </button>
          </div>

          <template v-if="!receiptReprintState.sent">
            <div class="receipt-method-options">
              <label
                class="receipt-method-option"
                :class="{
                  active: receiptReprintState.receiptMethod === 'PAPER',
                }"
              >
                <input
                  v-model="receiptReprintState.receiptMethod"
                  type="radio"
                  value="PAPER"
                  :disabled="receiptReprintState.busy"
                />
                종이 영수증
              </label>
              <label
                class="receipt-method-option"
                :class="{
                  active: receiptReprintState.receiptMethod === 'ELECTRONIC',
                }"
              >
                <input
                  v-model="receiptReprintState.receiptMethod"
                  type="radio"
                  value="ELECTRONIC"
                  :disabled="receiptReprintState.busy"
                />
                전자 영수증
              </label>
            </div>

            <div
              v-if="receiptReprintState.receiptMethod === 'ELECTRONIC'"
              class="refund-field"
            >
              <label for="reprintReceiptPhone">고객 휴대폰 번호</label>
              <input
                id="reprintReceiptPhone"
                v-model.trim="receiptReprintState.phone"
                type="tel"
                inputmode="numeric"
                maxlength="13"
                placeholder="예: 010-1234-5678"
                :disabled="receiptReprintState.busy"
              />
              <p class="refund-helper">
                입력한 번호로 영수증 이미지를 MMS 발송합니다.
              </p>
            </div>
          </template>

          <p
            v-if="receiptReprintState.message"
            class="receipt-print-message"
            role="status"
          >
            {{ receiptReprintState.message }}
          </p>
          <p v-if="receiptReprintState.dryRun" class="refund-helper">
            현재 테스트 발송 모드라 실제 문자는 전송되지 않았어요.
          </p>
          <p v-if="receiptReprintState.error" class="ledger-error" role="alert">
            {{ receiptReprintState.error }}
          </p>

          <div class="refund-actions">
            <button
              type="button"
              class="reset-button"
              :disabled="receiptReprintState.busy"
              @click="closeReceiptReprintModal"
            >
              {{ receiptReprintState.sent ? "닫기" : "취소" }}
            </button>
            <button
              v-if="!receiptReprintState.sent"
              type="button"
              class="preset-button"
              :disabled="receiptReprintState.busy"
              @click="confirmReceiptReprint"
            >
              {{
                receiptReprintState.busy
                  ? "처리 중..."
                  : receiptReprintState.receiptMethod === "ELECTRONIC"
                  ? "전자 영수증 발송"
                  : "종이 영수증 출력"
              }}
            </button>
          </div>
        </div>
      </div>
    </transition>

    <div
      v-if="electronicReceiptRenderPayload"
      class="electronic-receipt-render-host"
      aria-hidden="true"
    >
      <div ref="electronicReceiptRef" style="display: inline-block">
        <ElectronicReceipt :payload="electronicReceiptRenderPayload" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { fetchList, subscribeTable, toTime } from "@/lib/supabase";
import {
  formatInputDate,
  getBusinessDate,
  getCurrentBusinessDateInput,
  parseBusinessDateEnd,
  parseBusinessDateStart,
} from "@/lib/businessDay";
import { normalizeOrderSheetTags } from "@/lib/orderSheetTags";
import {
  fetchPaymentLedger,
  getPaymentMethodLabel,
  PAYMENT_METHOD_OPTIONS as paymentMethodOptions,
  refundSheetPayment,
} from "@/lib/payments";
import { createReceiptPrintJob } from "@/lib/payDisplay";
import ElectronicReceipt from "@/components/receipt/ElectronicReceipt.vue";
import { renderReceiptImage } from "@/lib/receiptImage";
import {
  fetchLatestPaymentReceipt,
  isValidMobilePhone,
  normalizeReceiptPhone,
  prepareElectronicReceipt,
  sendElectronicReceipt,
} from "@/lib/paymentReceipts";
import { hasPermission } from "@/lib/staffAuth";

const PAGE_SIZE = 20;
const PAYMENT_REFUND_PERMISSION = "payment.refund";
const PAYMENT_MANAGE_PERMISSION = "payment.manage";

const isLoadingSheets = ref(true);
const orderSheetList = ref([]);
const orderList = ref([]);
const selectedPaymentSheet = ref(null);
const keyword = ref("");
const startDate = ref("");
const endDate = ref("");
const minAmount = ref("");
const maxAmount = ref("");
const selectedTag = ref("ALL");
const selectedWeekday = ref("ALL");
const selectedPaymentMethod = ref("ALL");
const currentPage = ref(1);

const isLoadingLedger = ref(false);
const ledgerError = ref("");
const ledger = ref({
  payments: [],
  refunds: [],
  methodTotals: [],
  totalPaid: 0,
  totalRefunded: 0,
});

const refundModalState = ref({
  isOpen: false,
  paymentId: "",
  orderSheetId: "",
  method: "",
  paidAmount: 0,
  maxAmount: 0,
  amount: 0,
  reason: "",
  error: "",
  isSaving: false,
});

let unsubscribeSheets = null;
let unsubscribeOrders = null;

const weekdayOptions = [
  { value: "1", label: "월요일" },
  { value: "2", label: "화요일" },
  { value: "3", label: "수요일" },
  { value: "4", label: "목요일" },
  { value: "5", label: "금요일" },
  { value: "6", label: "토요일" },
  { value: "0", label: "일요일" },
];

function normalizeTags(tags) {
  return normalizeOrderSheetTags(tags);
}

function convertToDate(value) {
  if (!value) return null;
  const parsed = new Date(toTime(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getSheetPaidDate(sheet) {
  return convertToDate(sheet.paidAt || sheet.updatedAt);
}

function isInDateRange(sheet) {
  const date = getSheetPaidDate(sheet);
  if (!date) return false;

  const rangeStart = parseBusinessDateStart(startDate.value);
  const rangeEnd = parseBusinessDateEnd(endDate.value);

  if (rangeStart && date < rangeStart) {
    return false;
  }
  if (rangeEnd && date > rangeEnd) {
    return false;
  }
  return true;
}

const paidSheets = computed(() => {
  return orderSheetList.value.filter((sheet) => {
    return sheet.paymentStatus === "COMPLETED";
  });
});

const availableTags = computed(() => {
  return [
    ...new Set(
      paidSheets.value.flatMap((sheet) => normalizeTags(sheet.internalTags))
    ),
  ].sort((a, b) => a.localeCompare(b, "ko"));
});

const filteredPaymentSheets = computed(() => {
  const safeKeyword = keyword.value.toLowerCase();

  return paidSheets.value
    .filter((sheet) => {
      const amount = Number(sheet.totalAmount || 0);
      const date = getSheetPaidDate(sheet);
      const tags = normalizeTags(sheet.internalTags);
      const searchTarget = [
        sheet.orderSheetId,
        sheet.id,
        sheet.tableNumber,
        sheet.displayName,
      ]
        .map((value) => String(value || "").toLowerCase())
        .join(" ");

      if (safeKeyword && !searchTarget.includes(safeKeyword)) return false;
      if (!isInDateRange(sheet)) return false;
      if (minAmount.value !== "" && amount < Number(minAmount.value))
        return false;
      if (maxAmount.value !== "" && amount > Number(maxAmount.value))
        return false;
      if (selectedTag.value !== "ALL" && !tags.includes(selectedTag.value)) {
        return false;
      }
      if (
        selectedWeekday.value !== "ALL" &&
        String(getBusinessDate(date)?.getDay()) !== selectedWeekday.value
      ) {
        return false;
      }
      if (
        selectedPaymentMethod.value !== "ALL" &&
        !matchesPaymentMethod(sheet, selectedPaymentMethod.value)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      return (
        (getSheetPaidDate(b)?.getTime() || 0) -
        (getSheetPaidDate(a)?.getTime() || 0)
      );
    });
});

const filteredTotalAmount = computed(() => {
  return filteredPaymentSheets.value.reduce(
    (acc, sheet) => acc + Number(sheet.totalAmount || 0),
    0
  );
});

const totalPages = computed(() => {
  return Math.max(1, Math.ceil(filteredPaymentSheets.value.length / PAGE_SIZE));
});

const paginatedPaymentSheets = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return filteredPaymentSheets.value.slice(start, start + PAGE_SIZE);
});

const selectedPaymentSheetOrders = computed(() => {
  const orderSheetId = String(
    selectedPaymentSheet.value?.orderSheetId ||
      selectedPaymentSheet.value?.id ||
      ""
  );

  if (!orderSheetId) return [];

  return orderList.value
    .filter((order) => String(order.orderSheetId || "") === orderSheetId)
    .sort((a, b) => {
      return (
        (convertToDate(a.createdAt)?.getTime() || 0) -
        (convertToDate(b.createdAt)?.getTime() || 0)
      );
    });
});

const visiblePages = computed(() => {
  const first = Math.max(1, currentPage.value - 2);
  const last = Math.min(totalPages.value, first + 4);
  const adjustedFirst = Math.max(1, last - 4);
  return Array.from(
    { length: last - adjustedFirst + 1 },
    (_, index) => adjustedFirst + index
  );
});

function setToday() {
  const value = getCurrentBusinessDateInput();
  startDate.value = value;
  endDate.value = value;
}

function setThisWeek() {
  const end = getBusinessDate();
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const day = start.getDay();
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day));
  startDate.value = formatInputDate(start);
  endDate.value = formatInputDate(end);
}

function setThisMonth() {
  const end = getBusinessDate();
  startDate.value = formatInputDate(
    new Date(end.getFullYear(), end.getMonth(), 1)
  );
  endDate.value = formatInputDate(end);
}

function resetFilters() {
  keyword.value = "";
  startDate.value = "";
  endDate.value = "";
  minAmount.value = "";
  maxAmount.value = "";
  selectedTag.value = "ALL";
  selectedWeekday.value = "ALL";
  selectedPaymentMethod.value = "ALL";
}

function openPaymentSheetDetail(sheet) {
  printReceiptMessage.value = "";
  printReceiptError.value = "";
  selectedPaymentSheet.value = sheet;
}

function closePaymentSheetDetail() {
  selectedPaymentSheet.value = null;
}

function formatDateTime(value) {
  const date = convertToDate(value);
  if (!date) return "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}.${month}.${day} ${hours}:${minutes}`;
}

function formatPrice(value) {
  return Number(value || 0).toLocaleString("ko-KR");
}

/* payment method labels are provided by @/lib/payments */
function methodLabel(method) {
  if (method === "MIXED") return "여러 수단";
  return getPaymentMethodLabel(method);
}

function matchesPaymentMethod(sheet, method) {
  if (sheet.paymentMethod === method) return true;

  if (Array.isArray(sheet.paymentSplits)) {
    return sheet.paymentSplits.some((split) => split.method === method);
  }

  return false;
}

const canRefund = computed(() => hasPermission(PAYMENT_REFUND_PERMISSION));
const canManage = computed(() => hasPermission(PAYMENT_MANAGE_PERMISSION));

const orderSheetById = computed(() => {
  const map = new Map();

  orderSheetList.value.forEach((sheet) => {
    const sheetId = String(sheet?.id || sheet?.orderSheetId || "").trim();
    if (sheetId) map.set(sheetId, sheet);
  });

  return map;
});

const refundedOrderSheetIds = computed(() => {
  const ids = new Set();

  (ledger.value.payments || []).forEach((payment) => {
    if (Number(payment?.refundedAmount || 0) > 0) {
      const sheetId = String(payment?.orderSheetId || "").trim();
      if (sheetId) ids.add(sheetId);
    }
  });

  (ledger.value.refunds || []).forEach((refund) => {
    const sheetId = String(refund?.orderSheetId || "").trim();
    if (sheetId) ids.add(sheetId);
  });

  return ids;
});

const printingSheetId = ref("");
const printReceiptMessage = ref("");
const printReceiptError = ref("");
const ledgerPrintMessage = ref("");
const ledgerPrintError = ref("");

const electronicReceiptRef = ref(null);
const electronicReceiptRenderPayload = ref(null);
const receiptReprintState = ref({
  isOpen: false,
  source: "sheet",
  orderSheetId: "",
  label: "",
  receiptMethod: "PAPER",
  phone: "",
  busy: false,
  sent: false,
  dryRun: false,
  message: "",
  error: "",
  receiptId: "",
});

function printSheetId(sheet) {
  return String(sheet?.id || sheet?.orderSheetId || "").trim();
}

function ledgerOrderSheetId(payment) {
  return String(payment?.orderSheetId || "").trim();
}

function isLedgerReprintBusy(payment) {
  return printingSheetId.value === ledgerOrderSheetId(payment);
}

function canReprintLedgerPayment(payment) {
  const sheetId = ledgerOrderSheetId(payment);
  if (!sheetId) return false;

  const sheet = orderSheetById.value.get(sheetId);
  if (sheet) return sheet.paymentStatus === "COMPLETED";

  return !refundedOrderSheetIds.value.has(sheetId);
}

function setReprintSourceMessages(source, message, error) {
  if (source === "ledger") {
    ledgerPrintMessage.value = message;
    ledgerPrintError.value = error;
  } else {
    printReceiptMessage.value = message;
    printReceiptError.value = error;
  }
}

async function openReceiptReprintModal({ orderSheetId, label, source }) {
  if (!canManage.value || !orderSheetId || printingSheetId.value) return;

  printReceiptError.value = "";
  printReceiptMessage.value = "";
  ledgerPrintError.value = "";
  ledgerPrintMessage.value = "";
  electronicReceiptRenderPayload.value = null;
  receiptReprintState.value = {
    isOpen: true,
    source,
    orderSheetId,
    label: label || "결제",
    receiptMethod: "PAPER",
    phone: "",
    busy: false,
    sent: false,
    dryRun: false,
    message: "",
    error: "",
    receiptId: "",
  };

  try {
    const latest = await fetchLatestPaymentReceipt(orderSheetId);
    const receipt = latest?.receipt;
    if (
      receiptReprintState.value.isOpen &&
      receiptReprintState.value.orderSheetId === orderSheetId &&
      !receiptReprintState.value.phone &&
      receipt?.phone
    ) {
      receiptReprintState.value.phone = receipt.phone;
    }
  } catch (error) {
    console.warn("최근 영수증 정보를 불러오지 못했습니다:", error);
  }
}

function printReceipt(sheet) {
  openReceiptReprintModal({
    orderSheetId: printSheetId(sheet),
    label: sheet?.displayName || `No.${sheet?.tableNumber || ""}`,
    source: "sheet",
  });
}

function printLedgerReceipt(payment) {
  const sheetId = ledgerOrderSheetId(payment);

  if (!canManage.value || !sheetId || printingSheetId.value) return;

  if (!canReprintLedgerPayment(payment)) {
    ledgerPrintMessage.value = "";
    ledgerPrintError.value =
      "결제 완료된 주문서만 영수증을 재출력할 수 있어요.";
    return;
  }

  const sheet = orderSheetById.value.get(sheetId);
  openReceiptReprintModal({
    orderSheetId: sheetId,
    label:
      sheet?.displayName ||
      (payment?.tableNumber ? `No.${payment.tableNumber}` : "결제"),
    source: "ledger",
  });
}

function closeReceiptReprintModal() {
  if (receiptReprintState.value.busy) return;
  receiptReprintState.value = {
    isOpen: false,
    source: "sheet",
    orderSheetId: "",
    label: "",
    receiptMethod: "PAPER",
    phone: "",
    busy: false,
    sent: false,
    dryRun: false,
    message: "",
    error: "",
    receiptId: "",
  };
  electronicReceiptRenderPayload.value = null;
}

async function confirmReceiptReprint() {
  const state = receiptReprintState.value;

  if (!canManage.value || !state.orderSheetId || state.busy) return;

  state.error = "";
  state.message = "";
  state.dryRun = false;

  if (state.receiptMethod === "ELECTRONIC") {
    const phone = normalizeReceiptPhone(state.phone);
    if (!isValidMobilePhone(phone)) {
      state.error = "휴대폰 번호를 정확히 입력해 주세요.";
      return;
    }
    state.phone = phone;
  }

  state.busy = true;
  printingSheetId.value = state.orderSheetId;

  try {
    if (state.receiptMethod === "PAPER") {
      await createReceiptPrintJob(state.orderSheetId);
      state.message = `${state.label} 종이 영수증 재출력을 요청했어요. 매장 프린터에서 곧 출력돼요.`;
      setReprintSourceMessages(state.source, state.message, "");
      state.sent = true;
      return;
    }

    let receiptId = state.receiptId;
    if (!receiptId) {
      const prepared = await prepareElectronicReceipt({
        orderSheetId: state.orderSheetId,
        phone: state.phone,
      });
      receiptId = prepared?.receipt?.id || "";
      if (!receiptId || !prepared?.payload) {
        throw new Error("전자 영수증을 준비하지 못했어요.");
      }
      state.receiptId = receiptId;
      electronicReceiptRenderPayload.value = prepared.payload;
    }

    await nextTick();
    const imageDataUrl = await renderReceiptImage(electronicReceiptRef.value);
    const sent = await sendElectronicReceipt({
      receiptId,
      imageDataUrl,
      phone: state.phone,
    });
    state.dryRun = sent?.dryRun === true;
    state.message = state.dryRun
      ? `${state.label} 전자 영수증을 테스트 발송 모드로 처리했어요.`
      : `${state.label} 전자 영수증을 ${state.phone} 번호로 발송했어요.`;
    setReprintSourceMessages(state.source, state.message, "");
    state.sent = true;
  } catch (error) {
    console.error("영수증 재출력 실패:", error);
    state.error = error?.message || "영수증을 재출력하지 못했어요.";
    setReprintSourceMessages(state.source, "", state.error);
  } finally {
    state.busy = false;
    if (printingSheetId.value === state.orderSheetId) {
      printingSheetId.value = "";
    }
  }
}

const ledgerNetTotal = computed(() => {
  return (
    Number(ledger.value.totalPaid || 0) -
    Number(ledger.value.totalRefunded || 0)
  );
});

const ledgerMethodTotals = computed(() => ledger.value.methodTotals || []);

async function loadLedger() {
  isLoadingLedger.value = true;
  ledgerError.value = "";

  try {
    const data = await fetchPaymentLedger({
      from: startDate.value || "",
      to: endDate.value || "",
      limit: 200,
    });

    ledger.value = {
      payments: data?.payments || [],
      refunds: data?.refunds || [],
      methodTotals: data?.methodTotals || [],
      totalPaid: Number(data?.totalPaid || 0),
      totalRefunded: Number(data?.totalRefunded || 0),
    };
  } catch (error) {
    console.error("결제 원장 조회 실패:", error);
    ledgerError.value = error?.message || "결제 원장을 불러오지 못했어요.";
  } finally {
    isLoadingLedger.value = false;
  }
}

function openRefundModal(payment) {
  const maxAmount = Math.max(
    0,
    Number(payment.amount || 0) - Number(payment.refundedAmount || 0)
  );

  if (maxAmount <= 0) return;

  refundModalState.value = {
    isOpen: true,
    paymentId: payment.id,
    orderSheetId: payment.orderSheetId || "",
    method: payment.method || "",
    paidAmount: Number(payment.amount || 0),
    maxAmount,
    amount: maxAmount,
    reason: "",
    error: "",
    isSaving: false,
  };
}

function closeRefundModal() {
  refundModalState.value = {
    isOpen: false,
    paymentId: "",
    orderSheetId: "",
    method: "",
    paidAmount: 0,
    maxAmount: 0,
    amount: 0,
    reason: "",
    error: "",
    isSaving: false,
  };
}

async function submitRefund() {
  const state = refundModalState.value;
  if (!state.isOpen || state.isSaving) return;

  const amount = Math.floor(Number(state.amount || 0));
  const reason = String(state.reason || "").trim();

  if (amount <= 0) {
    state.error = "환불 금액을 입력해주세요.";
    return;
  }

  if (amount > state.maxAmount) {
    state.error = `환불 가능 금액은 ${formatPrice(state.maxAmount)}원이에요.`;
    return;
  }

  if (!reason) {
    state.error = "환불 사유를 입력해주세요.";
    return;
  }

  const confirmed = window.confirm(
    `${state.orderSheetId} 결제 ${formatPrice(amount)}원을 환불 처리할까요?`
  );

  if (!confirmed) return;

  state.isSaving = true;
  state.error = "";

  try {
    await refundSheetPayment({ paymentId: state.paymentId, amount, reason });
    closeRefundModal();
    await loadLedger();
    await loadOrderSheets();
  } catch (error) {
    console.error("환불 처리 실패:", error);
    state.error = error?.message || "환불 처리 중 문제가 발생했어요.";
    state.isSaving = false;
  }
}

async function loadOrderSheets() {
  try {
    orderSheetList.value = await fetchList("orderSheets", {
      order: ["updatedAt", "desc"],
    });
  } catch (error) {
    console.error("주문서 조회 실패:", error);
  } finally {
    isLoadingSheets.value = false;
  }
}

function subscribeOrderSheets() {
  unsubscribeSheets = subscribeTable("orderSheets", loadOrderSheets);
}

function subscribeOrders() {
  const loadOrders = async () => {
    try {
      orderList.value = await fetchList("orders", {
        order: ["createdAt", "desc"],
      });
    } catch (error) {
      console.error("주문 조회 실패:", error);
      orderList.value = [];
    }
  };

  unsubscribeOrders = subscribeTable("orders", loadOrders);
}

watch(
  [
    keyword,
    startDate,
    endDate,
    minAmount,
    maxAmount,
    selectedTag,
    selectedWeekday,
    selectedPaymentMethod,
  ],
  () => {
    currentPage.value = 1;
  }
);

watch(totalPages, () => {
  if (currentPage.value > totalPages.value)
    currentPage.value = totalPages.value;
});

watch([startDate, endDate], () => {
  loadLedger();
});

onMounted(() => {
  subscribeOrderSheets();
  subscribeOrders();
  loadLedger();
});

onUnmounted(() => {
  if (unsubscribeSheets) unsubscribeSheets();
  if (unsubscribeOrders) unsubscribeOrders();
});
</script>

<style scoped lang="scss">
.admin-payment-history-view {
  min-height: 100%;
  padding: 24px;
  color: #fff;
}
.page-header {
  margin-bottom: 20px;
}
.eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.55);
}
h1 {
  margin: 0 0 8px;
  font-size: 34px;
}
.description {
  margin: 0;
  color: rgba(255, 255, 255, 0.72);
}
.filter-section,
.summary-grid {
  margin-bottom: 20px;
}
.filter-card,
.summary-card,
.empty-box,
.table-wrap,
.ledger-section {
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
}
.filter-card {
  padding: 16px;
}
.filter-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.filter-group.wide {
  grid-column: span 2;
}
.filter-group label {
  display: block;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 700;
}
.filter-group input,
.filter-group select {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: none;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.filter-actions,
.pagination,
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.filter-actions {
  margin-top: 14px;
}
.preset-button,
.reset-button,
.pagination button {
  min-height: 42px;
  padding: 0 14px;
  border: none;
  border-radius: 12px;
  background: #fff;
  color: #111827;
  font-weight: 800;
  cursor: pointer;
}
.reset-button {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.summary-card {
  padding: 18px;
}
.summary-label {
  display: block;
  margin-bottom: 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}
.summary-card strong {
  font-size: 24px;
}
.empty-box {
  min-height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.table-wrap {
  overflow-x: auto;
}
.payment-table {
  width: 100%;
  min-width: 880px;
  border-collapse: collapse;
}
.payment-table th,
.payment-table td {
  padding: 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  text-align: left;
  font-size: 13px;
}
.payment-table th {
  color: rgba(255, 255, 255, 0.62);
}
.clickable-row {
  cursor: pointer;
}
.clickable-row:hover {
  background: rgba(255, 255, 255, 0.06);
}
.tag-chip {
  display: inline-flex;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(250, 204, 21, 0.14);
  color: #fde68a;
  font-size: 11px;
  font-weight: 800;
}
.muted-text {
  color: rgba(255, 255, 255, 0.42);
}
.ledger-section {
  margin-top: 20px;
  padding: 20px;
}
.ledger-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.ledger-head h2 {
  margin: 0 0 6px;
  font-size: 18px;
}
.ledger-summary-grid {
  margin-bottom: 14px;
}
.ledger-method-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.method-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 12px;
}
.method-chip em {
  font-style: normal;
  color: #fca5a5;
}
.ledger-error {
  margin: 0 0 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(248, 113, 113, 0.16);
  color: #fecaca;
  font-size: 13px;
}
.receipt-print-message {
  margin: 0 0 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(74, 222, 128, 0.14);
  color: #bbf7d0;
  font-size: 13px;
}
.payment-table .preset-button.small {
  min-height: 34px;
  padding: 0 12px;
  font-size: 12px;
}
.modal-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.modal-head-actions .preset-button.small {
  min-height: 38px;
  border-radius: 12px;
}
.ledger-table {
  min-width: 920px;
}
.ledger-table .preset-button.small {
  min-height: 34px;
  padding: 0 12px;
  font-size: 12px;
}
.ledger-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.preset-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.refund-amount {
  color: #fca5a5;
  font-weight: 800;
}
.ledger-refund-block {
  margin-top: 18px;
}
.ledger-refund-block h3 {
  margin: 0 0 10px;
  font-size: 15px;
}
.ledger-refund-list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ledger-refund-list li {
  display: grid;
  grid-template-columns: 130px 100px 90px 110px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  font-size: 12px;
}
.refund-modal {
  width: 100%;
  max-width: 460px;
}
.refund-field {
  margin-bottom: 14px;
}
.refund-field label {
  display: block;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 700;
}
.refund-field input {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: none;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.refund-helper {
  margin: 8px 0 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}
.refund-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}
.receipt-method-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 14px;
}
.receipt-method-option {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
  font-weight: 700;
}
.receipt-method-option.active {
  border-color: rgba(246, 198, 106, 0.72);
  background: rgba(246, 198, 106, 0.14);
  color: #ffe3a8;
}
.receipt-method-option input {
  accent-color: #f6c66a;
}
.electronic-receipt-render-host {
  position: fixed;
  left: -10000px;
  top: 0;
  z-index: -1;
  pointer-events: none;
}
.pagination {
  justify-content: center;
  margin-top: 18px;
}
.pagination button.active {
  background: #f6c66a;
}
.pagination button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(2, 6, 23, 0.82);
}
.modal-card {
  width: 100%;
  max-height: 90vh;
  overflow-y: auto;
  border-radius: 18px;
  background: rgba(15, 23, 42, 0.98);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.36);
}
.payment-detail-modal {
  max-width: 760px;
  padding: 20px;
}
.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.modal-head h2 {
  margin: 0 0 6px;
  font-size: 26px;
}
.modal-subtitle {
  margin: 0;
  color: rgba(255, 255, 255, 0.62);
}
.close-button {
  width: 38px;
  height: 38px;
  border: none;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  flex-shrink: 0;
}
.detail-summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
.detail-summary-card,
.detail-order-card,
.detail-empty {
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.07);
}
.detail-summary-card {
  padding: 14px;
}
.detail-summary-card span {
  display: block;
  margin-bottom: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.58);
}
.detail-summary-card strong {
  font-size: 16px;
}
.detail-section h3 {
  margin: 0 0 12px;
  font-size: 18px;
}
.detail-empty {
  padding: 24px;
  text-align: center;
  color: rgba(255, 255, 255, 0.62);
}
.detail-order-list,
.detail-item-list,
.detail-option-list {
  display: grid;
  gap: 10px;
}
.detail-order-card {
  padding: 14px;
}
.detail-order-head,
.detail-item-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}
.detail-order-head {
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.detail-order-head p,
.detail-item-main p {
  margin: 4px 0 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.62);
}
.detail-order-head span,
.detail-item-total {
  flex-shrink: 0;
  font-size: 14px;
}
.detail-item-row {
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
}
.detail-item-main {
  min-width: 0;
}
.detail-option-list {
  gap: 6px;
  margin-top: 8px;
}
.detail-option-list span {
  display: inline-flex;
  width: fit-content;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(96, 165, 250, 0.16);
  color: #bfdbfe;
  font-size: 11px;
  font-weight: 800;
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
@media (max-width: 900px) {
  .admin-payment-history-view {
    padding: 16px;
  }
  .filter-grid,
  .summary-grid,
  .detail-summary-grid {
    grid-template-columns: 1fr;
  }
  .filter-group.wide {
    grid-column: auto;
  }
  .modal-overlay {
    align-items: flex-end;
    padding: 10px;
  }
  .modal-card {
    max-height: 92vh;
    border-radius: 20px;
  }
  .detail-order-head,
  .detail-item-row {
    flex-direction: column;
  }
}
</style>
