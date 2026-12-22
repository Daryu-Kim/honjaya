<template>
  <div class="pay-display-view">
    <header class="pay-header">
      <div class="brand">
        <span class="brand-name">혼자야</span>
        <span class="brand-sub">카운터 결제</span>
      </div>
      <div class="device-chip online">
        <span class="device-dot" aria-hidden="true"></span>
        <span>손님 화면</span>
      </div>
    </header>

    <main class="pay-main">
      <p
        v-if="syncError && phase !== 'offline'"
        class="sync-banner"
        role="status"
      >
        {{ syncError }}
      </p>

      <!-- 로딩 -->
      <section v-if="phase === 'loading'" class="panel center-panel">
        <span class="spinner" aria-hidden="true"></span>
        <p class="state-title">결제 화면을 준비하고 있어요</p>
      </section>

      <!-- 서버 연결 실패 -->
      <section v-else-if="phase === 'offline'" class="panel center-panel">
        <div class="state-icon" aria-hidden="true">📡</div>
        <h1>서버에 연결하지 못했어요</h1>
        <p class="panel-desc">{{ bootError }}</p>
        <button type="button" class="primary-action" @click="retryBoot">
          다시 시도
        </button>
      </section>

      <!-- 대기 -->
      <section v-else-if="phase === 'idle'" class="panel center-panel">
        <div class="state-icon" aria-hidden="true">🧾</div>
        <h1>계산서를 기다리고 있어요</h1>
        <p class="panel-desc">
          직원이 카운터에서 계산서를 보내면 이 화면에 결제 금액이 표시돼요.
        </p>
      </section>

      <!-- 계산서 -->
      <section v-else-if="phase === 'bill' && request" class="bill-layout">
        <div class="panel bill-summary">
          <div class="bill-head">
            <div>
              <p class="eyebrow">CHECK</p>
              <h1>{{ tableLabel }}</h1>
            </div>
            <span v-if="request.tableNumber" class="table-badge">
              {{ request.tableNumber }}번
            </span>
          </div>

          <ul v-if="billItems.length" class="bill-items">
            <li
              v-for="(item, index) in billItems"
              :key="`${index}-${item.name}`"
              class="bill-item"
            >
              <div class="bill-item-row">
                <span class="bill-item-name">
                  {{ item.name }}
                  <span class="bill-item-qty">× {{ item.quantity }}</span>
                </span>
                <span class="bill-item-amount">{{
                  formatWon(item.amount)
                }}</span>
              </div>
              <ul v-if="item.options.length" class="bill-item-options">
                <li
                  v-for="(option, optionIndex) in item.options"
                  :key="optionIndex"
                >
                  {{ option }}
                </li>
              </ul>
            </li>
          </ul>
          <p v-else class="panel-hint">주문 내역이 없어요.</p>

          <dl class="bill-totals">
            <div v-if="showOriginalAmount" class="bill-total-row">
              <dt>주문 금액</dt>
              <dd>{{ formatWon(snapshot.originalAmount) }}</dd>
            </div>
            <div
              v-if="snapshot.discountTotal > 0"
              class="bill-total-row discount"
            >
              <dt>할인</dt>
              <dd>-{{ formatWon(snapshot.discountTotal) }}</dd>
            </div>
            <div v-if="snapshot.pointsUsed > 0" class="bill-total-row discount">
              <dt>포인트 사용</dt>
              <dd>-{{ formatWon(snapshot.pointsUsed) }}</dd>
            </div>
            <div
              v-if="selectedPointsPreview > 0"
              class="bill-total-row discount"
            >
              <dt>포인트 사용</dt>
              <dd>-{{ formatWon(selectedPointsPreview) }}</dd>
            </div>
            <div v-if="snapshot.paidAmount > 0" class="bill-total-row">
              <dt>이미 결제</dt>
              <dd>{{ formatWon(snapshot.paidAmount) }}</dd>
            </div>
            <div class="bill-total-row due">
              <dt>결제하실 금액</dt>
              <dd>{{ formatWon(billPayableAmount) }}</dd>
            </div>
          </dl>
        </div>

        <div class="panel bill-options">
          <div class="option-block">
            <h2 class="option-title">결제 수단</h2>
            <div class="method-grid" role="radiogroup" aria-label="결제 수단">
              <button
                v-for="option in paymentMethodOptions"
                :key="option.value"
                type="button"
                class="method-button"
                :class="{ selected: selectedMethod === option.value }"
                role="radio"
                :aria-checked="selectedMethod === option.value"
                @click="selectPaymentMethod(option.value)"
              >
                {{ option.label }}
              </button>
            </div>
          </div>

          <div class="option-block">
            <h2 class="option-title">
              포인트
              <span class="option-optional">선택</span>
            </h2>
            <div class="points-row">
              <input
                :value="customerPhone"
                class="text-input"
                type="tel"
                inputmode="numeric"
                maxlength="13"
                placeholder="휴대폰 번호"
                aria-label="포인트 휴대폰 번호"
                @input="onCustomerPhoneInput"
              />
              <button
                type="button"
                class="lookup-button"
                :disabled="
                  isLookingUpPoints || normalizedCustomerPhone.length < 10
                "
                @click="lookupPoints"
              >
                {{ isLookingUpPoints ? "조회 중..." : "조회" }}
              </button>
            </div>
            <p v-if="pointsError" class="error-text" role="alert">
              {{ pointsError }}
            </p>
            <template v-if="pointsReadyForPhone">
              <p class="panel-hint">
                보유 {{ formatPointValue(pointsInfo.balance) }} · 사용 가능
                {{ formatPointValue(pointsInfo.maxUsable) }}
              </p>
              <template v-if="pointsInfo.maxUsable > 0">
                <div class="points-row">
                  <input
                    v-model.number="pointsUsedInput"
                    class="text-input"
                    type="number"
                    min="0"
                    :max="pointsInfo.maxUsable"
                    :step="pointsInfo.rules.redeemStep"
                    placeholder="0"
                    aria-label="사용할 포인트"
                  />
                  <button
                    type="button"
                    class="lookup-button"
                    @click="pointsUsedInput = pointsInfo.maxUsable"
                  >
                    최대
                  </button>
                </div>
                <p class="panel-hint">
                  1,000P 단위로 사용할 수 있어요. (결제 금액 3만원 이상)
                </p>
              </template>
              <p v-else class="panel-hint">{{ pointsUnavailableReason }}</p>
            </template>
            <p v-else class="panel-hint">
              휴대폰 번호를 입력하고 조회하면 보유 포인트를 사용할 수 있어요.
              번호만 입력하면 결제 시 1%가 적립돼요.
            </p>
          </div>

          <div class="option-block">
            <h2 class="option-title">영수증</h2>
            <div class="segmented" role="group" aria-label="영수증 받을지 여부">
              <button
                type="button"
                class="segment-button"
                :class="{ selected: receiptRequested === true }"
                :aria-pressed="receiptRequested === true"
                @click="receiptRequested = true"
              >
                받을게요
              </button>
              <button
                type="button"
                class="segment-button"
                :class="{ selected: receiptRequested === false }"
                :aria-pressed="receiptRequested === false"
                @click="receiptRequested = false"
              >
                안 받아요
              </button>
            </div>
          </div>

          <div class="option-block">
            <div class="option-head">
              <h2 class="option-title">현금영수증</h2>
              <button
                type="button"
                class="toggle-button"
                :class="{ on: cashReceiptRequested }"
                role="switch"
                :aria-checked="cashReceiptRequested"
                @click="cashReceiptRequested = !cashReceiptRequested"
              >
                {{ cashReceiptRequested ? "필요해요" : "필요 없어요" }}
              </button>
            </div>

            <div v-if="cashReceiptRequested" class="cash-receipt-fields">
              <div class="segmented" role="group" aria-label="현금영수증 종류">
                <button
                  v-for="type in cashReceiptTypes"
                  :key="type.value"
                  type="button"
                  class="segment-button"
                  :class="{ selected: cashReceiptType === type.value }"
                  :aria-pressed="cashReceiptType === type.value"
                  @click="selectCashReceiptType(type.value)"
                >
                  {{ type.label }}
                </button>
              </div>
              <input
                :value="cashReceiptNumber"
                class="text-input"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                :maxlength="cashReceiptType === 'BIZ' ? 10 : 11"
                :placeholder="
                  cashReceiptType === 'BIZ'
                    ? '사업자등록번호 10자리'
                    : '휴대폰 번호 (- 없이)'
                "
                :aria-label="
                  cashReceiptType === 'BIZ' ? '사업자등록번호' : '휴대폰 번호'
                "
                @input="onCashReceiptNumberInput"
              />
              <p class="panel-hint">
                현금영수증 정보는 결제 기록에 함께 저장돼요.
              </p>
            </div>
          </div>

          <div class="option-block">
            <h2 class="option-title">
              직원에게 남길 말
              <span class="option-optional">선택</span>
            </h2>
            <input
              v-model="customerNote"
              class="text-input"
              type="text"
              maxlength="100"
              placeholder="예: 카드 두 장으로 나눠 결제할게요"
              aria-label="직원에게 남길 말"
            />
          </div>

          <p v-if="submitError" class="error-text" role="alert">
            {{ submitError }}
          </p>

          <button
            type="button"
            class="primary-action submit-action"
            :disabled="isSubmitting"
            @click="submitSelection"
          >
            {{ isSubmitting ? "전달하는 중..." : "직원에게 전달하기" }}
          </button>
          <p class="panel-hint center">직원이 확인하면 결제가 완료돼요.</p>
        </div>
      </section>

      <!-- 전달 완료 -->
      <section
        v-else-if="phase === 'submitted' && request"
        class="panel center-panel"
      >
        <div class="state-icon success" aria-hidden="true">✓</div>
        <h1>직원에게 전달했어요</h1>
        <p class="panel-desc">
          직원이 확인하면 결제가 완료돼요. 잠시만 기다려 주세요.
        </p>

        <dl class="result-summary">
          <div>
            <dt>결제 금액</dt>
            <dd>{{ formatWon(payableAmountOf(request)) }}</dd>
          </div>
          <div v-if="Number(request.pointsUsed || 0) > 0">
            <dt>포인트 사용</dt>
            <dd>-{{ formatPointValue(request.pointsUsed) }}</dd>
          </div>
          <div v-if="request.customerPhone">
            <dt>포인트 번호</dt>
            <dd>{{ formatPhoneInput(request.customerPhone) }}</dd>
          </div>
          <div>
            <dt>결제 수단</dt>
            <dd>{{ methodLabelOf(request) }}</dd>
          </div>
          <div>
            <dt>영수증</dt>
            <dd>{{ request.receiptRequested ? "받음" : "안 받음" }}</dd>
          </div>
          <div>
            <dt>현금영수증</dt>
            <dd>{{ cashReceiptSummary(request) }}</dd>
          </div>
          <div v-if="request.customerNote">
            <dt>요청사항</dt>
            <dd>{{ request.customerNote }}</dd>
          </div>
        </dl>
      </section>

      <!-- 결제 완료 -->
      <section
        v-else-if="phase === 'completed' && completedRequest"
        class="panel center-panel"
      >
        <div class="state-icon success" aria-hidden="true">✓</div>
        <h1>결제가 완료됐어요</h1>
        <p class="panel-desc">이용해 주셔서 감사해요. 좋은 시간 보내세요!</p>

        <dl class="result-summary">
          <div>
            <dt>결제 금액</dt>
            <dd>{{ formatWon(payableAmountOf(completedRequest)) }}</dd>
          </div>
          <div v-if="Number(completedRequest.pointsUsed || 0) > 0">
            <dt>포인트 사용</dt>
            <dd>-{{ formatPointValue(completedRequest.pointsUsed) }}</dd>
          </div>
          <div v-if="completedRequest.customerPhone">
            <dt>포인트 번호</dt>
            <dd>{{ formatPhoneInput(completedRequest.customerPhone) }}</dd>
          </div>
          <div>
            <dt>결제 수단</dt>
            <dd>{{ methodLabelOf(completedRequest) }}</dd>
          </div>
          <div>
            <dt>영수증</dt>
            <dd>
              {{ completedRequest.receiptRequested ? "받음" : "안 받음" }}
            </dd>
          </div>
          <div>
            <dt>현금영수증</dt>
            <dd>{{ cashReceiptSummary(completedRequest) }}</dd>
          </div>
        </dl>

        <button type="button" class="ghost-action" @click="dismissCompleted">
          확인
        </button>
      </section>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  PAYMENT_METHOD_OPTIONS as paymentMethodOptions,
  getPaymentMethodLabel,
} from "@/lib/payments";
import {
  PAY_DISPLAY_CASH_RECEIPT_TYPES as cashReceiptTypes,
  fetchPayDisplayPoints,
  fetchPayDisplayState,
  getPayDisplayCashReceiptTypeLabel,
  submitPayDisplaySelection,
} from "@/lib/payDisplay";
import {
  DEFAULT_POINT_RULES,
  formatPhoneInput,
  formatPointValue,
  normalizePhoneNumber,
} from "@/lib/points";

const POLL_INTERVAL_MS = 2500;
const CASH_RECEIPT_PHONE_MAX = 11;
const CASH_RECEIPT_BIZ_MAX = 10;

const isLoading = ref(true);
const bootError = ref("");
const request = ref(null);
const completedRequest = ref(null);
const dismissedCompletedId = ref("");
const syncError = ref("");

const selectedMethod = ref("");
const receiptRequested = ref(true);
const cashReceiptRequested = ref(false);
const cashReceiptType = ref("PHONE");
const cashReceiptNumber = ref("");
const customerNote = ref("");
const submitError = ref("");
const isSubmitting = ref(false);

const customerPhone = ref("");
const pointsUsedInput = ref(0);
const isLookingUpPoints = ref(false);
const pointsError = ref("");
const pointsInfo = ref({
  loaded: false,
  phone: "",
  balance: 0,
  maxUsable: 0,
  rules: { ...DEFAULT_POINT_RULES },
});

let loadedRequestId = "";
let pollTimer = null;
let pollInFlight = false;
let isUnmounted = false;
let hasLoadedState = false;
let wakeLock = null;

const phase = computed(() => {
  if (isLoading.value) return "loading";
  if (bootError.value && !request.value && !hasLoadedState) return "offline";
  if (request.value) {
    return request.value.status === "SELECTED" ? "submitted" : "bill";
  }
  if (completedRequest.value) return "completed";
  return "idle";
});

const snapshot = computed(() => {
  const value = request.value?.snapshot;
  return value && typeof value === "object" ? value : {};
});

const billItems = computed(() => {
  const rawItems = snapshot.value.items;
  if (!Array.isArray(rawItems)) return [];

  return rawItems.map((item) => ({
    name: String(item?.name || "메뉴"),
    quantity: Math.max(1, Number(item?.quantity) || 1),
    amount: Number(item?.amount || 0),
    options: Array.isArray(item?.options)
      ? item.options.map((option) => String(option)).filter(Boolean)
      : [],
  }));
});

const tableLabel = computed(() => {
  const current = request.value;
  if (!current) return "";
  const displayName = String(current.displayName || "").trim();
  if (displayName) return displayName;
  return current.tableNumber ? `${current.tableNumber}번 테이블` : "카운터";
});

const showOriginalAmount = computed(() => {
  const data = snapshot.value;
  const original = Number(data.originalAmount || 0);
  const paid = Number(data.paidAmount || 0);
  const discount = Number(data.discountTotal || 0);
  const pointsUsed = Number(data.pointsUsed || 0);
  const due = Number(request.value?.amount || 0);

  if (discount > 0 || pointsUsed > 0 || paid > 0) return original > 0;
  return original > 0 && original !== due;
});

function formatWon(value) {
  return `${Number(value || 0).toLocaleString("ko-KR")}원`;
}

function methodLabelOf(item) {
  const first = Array.isArray(item?.selectedMethods)
    ? item.selectedMethods[0]
    : null;
  return getPaymentMethodLabel(first?.method || "");
}

function cashReceiptSummary(item) {
  if (!item?.cashReceiptRequested) return "없음";
  const label =
    getPayDisplayCashReceiptTypeLabel(item.cashReceiptType) || "현금영수증";
  return `${label} ${item.cashReceiptNumber || ""}`.trim();
}

const normalizedCustomerPhone = computed(() =>
  normalizePhoneNumber(customerPhone.value)
);

const pointsReadyForPhone = computed(
  () =>
    pointsInfo.value.loaded &&
    pointsInfo.value.phone === normalizedCustomerPhone.value
);

const selectedPointsPreview = computed(() => {
  if (!pointsReadyForPhone.value) return 0;

  const raw = Math.floor(Number(pointsUsedInput.value || 0));

  if (!Number.isFinite(raw) || raw <= 0) return 0;

  const step = Number(pointsInfo.value.rules?.redeemStep || 1000);
  const clamped = Math.min(Math.max(raw, 0), pointsInfo.value.maxUsable);
  return Math.floor(clamped / step) * step;
});

const billPayableAmount = computed(() =>
  Math.max(0, Number(request.value?.amount || 0) - selectedPointsPreview.value)
);

const pointsUnavailableReason = computed(() => {
  const balance = Number(pointsInfo.value.balance || 0);
  const rules = pointsInfo.value.rules || DEFAULT_POINT_RULES;
  const paymentAmount = Number(request.value?.amount || 0);

  if (balance <= 0) return "보유 포인트가 없어요.";

  if (paymentAmount < Number(rules.redeemMinPayment || 0)) {
    return `결제 금액 ${Number(rules.redeemMinPayment).toLocaleString(
      "ko-KR"
    )}원 이상부터 포인트를 사용할 수 있어요.`;
  }

  if (balance < Number(rules.minRedeem || 0)) {
    return `포인트는 ${Number(rules.minRedeem).toLocaleString(
      "ko-KR"
    )}P 이상 모이면 사용할 수 있어요.`;
  }

  return "";
});

function payableAmountOf(item) {
  const amount = Math.max(0, Number(item?.amount || 0));
  const pointsUsed = Math.max(0, Number(item?.pointsUsed || 0));
  return Math.max(0, amount - pointsUsed);
}

function resetPointsState() {
  pointsInfo.value = {
    loaded: false,
    phone: "",
    balance: 0,
    maxUsable: 0,
    rules: { ...DEFAULT_POINT_RULES },
  };
  pointsUsedInput.value = 0;
  pointsError.value = "";
}

function onCustomerPhoneInput(event) {
  const formatted = formatPhoneInput(event.target.value);

  customerPhone.value = formatted;

  if (event.target.value !== formatted) {
    event.target.value = formatted;
  }

  submitError.value = "";

  if (
    pointsInfo.value.loaded &&
    pointsInfo.value.phone !== normalizePhoneNumber(formatted)
  ) {
    resetPointsState();
  }
}

async function lookupPoints() {
  if (!request.value || isLookingUpPoints.value) return;

  const phone = normalizedCustomerPhone.value;

  pointsError.value = "";
  submitError.value = "";

  if (phone.length < 10) {
    pointsError.value = "휴대폰 번호를 정확히 입력해 주세요.";
    return;
  }

  isLookingUpPoints.value = true;

  try {
    const result = await fetchPayDisplayPoints({
      requestId: request.value.id,
      phone,
    });

    pointsInfo.value = {
      loaded: true,
      phone,
      balance: Math.max(0, Number(result?.balance || 0)),
      maxUsable: Math.max(0, Number(result?.maxUsable || 0)),
      rules: { ...DEFAULT_POINT_RULES, ...(result?.rules || {}) },
    };

    if (pointsInfo.value.maxUsable <= 0) {
      pointsUsedInput.value = 0;
    } else {
      const current = Math.max(
        0,
        Math.floor(Number(pointsUsedInput.value || 0))
      );
      pointsUsedInput.value = Math.min(current, pointsInfo.value.maxUsable);
    }
  } catch (error) {
    resetPointsState();
    pointsError.value = error?.message || "포인트를 조회하지 못했어요.";
  } finally {
    isLookingUpPoints.value = false;
  }
}

function applyState(data) {
  if (!data || typeof data !== "object") return;

  bootError.value = "";
  syncError.value = "";
  hasLoadedState = true;

  const nextRequest = data.request || null;

  if (nextRequest) {
    request.value = nextRequest;
    completedRequest.value = null;
    return;
  }

  request.value = null;
  loadedRequestId = "";

  const nextCompleted = data.completedRequest || null;
  completedRequest.value =
    nextCompleted && nextCompleted.id !== dismissedCompletedId.value
      ? nextCompleted
      : null;
}

function handleFetchError(error) {
  const message =
    error?.message || "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
  syncError.value = message;

  if (!hasLoadedState) {
    bootError.value = message;
  }
}

function schedulePoll() {
  if (isUnmounted) return;

  clearTimeout(pollTimer);
  pollTimer = null;

  if (
    typeof document !== "undefined" &&
    document.visibilityState === "hidden"
  ) {
    return;
  }

  pollTimer = setTimeout(() => {
    pollTimer = null;
    pollOnce();
  }, POLL_INTERVAL_MS);
}

async function pollOnce() {
  if (isUnmounted || pollInFlight) return;

  pollInFlight = true;

  try {
    const data = await fetchPayDisplayState();
    applyState(data);
  } catch (error) {
    handleFetchError(error);
  } finally {
    pollInFlight = false;
    isLoading.value = false;
    schedulePoll();
  }
}

async function refreshNow() {
  try {
    const data = await fetchPayDisplayState();
    applyState(data);
  } catch (error) {
    handleFetchError(error);
  }
}

async function retryBoot() {
  if (isLoading.value && !bootError.value) return;

  bootError.value = "";
  syncError.value = "";
  isLoading.value = true;

  await pollOnce();

  if (bootError.value) {
    isLoading.value = false;
  }
}

function selectPaymentMethod(method) {
  selectedMethod.value = method;
  submitError.value = "";
}

function selectCashReceiptType(type) {
  cashReceiptType.value = type;

  const maxDigits =
    type === "BIZ" ? CASH_RECEIPT_BIZ_MAX : CASH_RECEIPT_PHONE_MAX;

  if (cashReceiptNumber.value.length > maxDigits) {
    cashReceiptNumber.value = cashReceiptNumber.value.slice(0, maxDigits);
  }

  submitError.value = "";
}

function onCashReceiptNumberInput(event) {
  const maxDigits =
    cashReceiptType.value === "BIZ"
      ? CASH_RECEIPT_BIZ_MAX
      : CASH_RECEIPT_PHONE_MAX;
  const digits = String(event.target.value || "")
    .replace(/\D/g, "")
    .slice(0, maxDigits);

  cashReceiptNumber.value = digits;

  if (event.target.value !== digits) {
    event.target.value = digits;
  }

  submitError.value = "";
}

async function submitSelection() {
  if (isSubmitting.value || !request.value) return;

  submitError.value = "";

  if (!selectedMethod.value) {
    submitError.value = "결제 수단을 선택해 주세요.";
    return;
  }

  const digits = cashReceiptNumber.value.replace(/\D/g, "");

  if (cashReceiptRequested.value) {
    if (cashReceiptType.value === "PHONE" && !/^\d{10,11}$/.test(digits)) {
      submitError.value = "휴대폰 번호를 확인해 주세요.";
      return;
    }

    if (cashReceiptType.value === "BIZ" && !/^\d{10}$/.test(digits)) {
      submitError.value = "사업자등록번호 10자리를 입력해 주세요.";
      return;
    }
  }

  const phoneDigits = normalizedCustomerPhone.value;

  if (customerPhone.value.trim() && !/^01[016789]\d{7,8}$/.test(phoneDigits)) {
    submitError.value = "휴대폰 번호를 확인해 주세요.";
    return;
  }

  const requestedPoints = Math.floor(Number(pointsUsedInput.value || 0));
  let pointsUsedToSubmit = 0;

  if (Number.isFinite(requestedPoints) && requestedPoints > 0) {
    if (!pointsReadyForPhone.value) {
      submitError.value = "휴대폰 번호를 먼저 조회해 주세요.";
      return;
    }

    const rules = pointsInfo.value.rules || DEFAULT_POINT_RULES;
    const minRedeem = Number(rules.minRedeem || 0);
    const step = Number(rules.redeemStep || 1000);

    if (requestedPoints < minRedeem || requestedPoints % step !== 0) {
      submitError.value = `포인트는 ${minRedeem.toLocaleString(
        "ko-KR"
      )}P 이상 ${step.toLocaleString("ko-KR")}P 단위로 사용할 수 있어요.`;
      return;
    }

    if (requestedPoints > pointsInfo.value.maxUsable) {
      submitError.value = `이번 결제에서는 최대 ${formatPointValue(
        pointsInfo.value.maxUsable
      )}까지 사용할 수 있어요.`;
      return;
    }

    pointsUsedToSubmit = requestedPoints;
  }

  isSubmitting.value = true;

  try {
    const updated = await submitPayDisplaySelection({
      requestId: request.value.id,
      method: selectedMethod.value,
      receiptRequested: receiptRequested.value === true,
      cashReceiptRequested: cashReceiptRequested.value === true,
      cashReceiptType: cashReceiptRequested.value ? cashReceiptType.value : "",
      cashReceiptNumber: cashReceiptRequested.value ? digits : "",
      customerNote: customerNote.value.trim(),
      customerPhone: phoneDigits,
      pointsUsed: pointsUsedToSubmit,
    });

    if (updated) {
      request.value = updated;
    } else {
      await refreshNow();
    }
  } catch (error) {
    const message = error?.message || "전달에 실패했어요. 다시 시도해 주세요.";
    submitError.value = message;
    await refreshNow();

    if (!request.value) {
      syncError.value = message;
    }
  } finally {
    isSubmitting.value = false;
  }
}

function dismissCompleted() {
  if (completedRequest.value) {
    dismissedCompletedId.value = completedRequest.value.id;
  }
  completedRequest.value = null;
}

async function requestWakeLock() {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
  if (
    typeof document !== "undefined" &&
    document.visibilityState !== "visible"
  ) {
    return;
  }

  try {
    wakeLock = await navigator.wakeLock.request("screen");
    if (wakeLock && typeof wakeLock.addEventListener === "function") {
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
      });
    }
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  if (!wakeLock) return;

  try {
    wakeLock.release();
  } catch {
    // 이미 해제된 경우는 무시합니다.
  }

  wakeLock = null;
}

function handleVisibilityChange() {
  if (document.visibilityState === "hidden") {
    clearTimeout(pollTimer);
    pollTimer = null;
    releaseWakeLock();
    return;
  }

  requestWakeLock();
  pollOnce();
}

watch(
  () => [request.value?.id || "", request.value?.status || ""],
  ([id, status]) => {
    if (!id || status !== "SENT") return;
    if (loadedRequestId === id) return;

    loadedRequestId = id;
    selectedMethod.value = "";
    receiptRequested.value = true;
    cashReceiptRequested.value = false;
    cashReceiptType.value = "PHONE";
    cashReceiptNumber.value = "";
    customerNote.value = "";
    submitError.value = "";
    customerPhone.value = "";
    resetPointsState();
    isLookingUpPoints.value = false;
  }
);

onMounted(async () => {
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  requestWakeLock();
  await pollOnce();
});

onUnmounted(() => {
  isUnmounted = true;
  clearTimeout(pollTimer);
  pollTimer = null;

  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  }

  releaseWakeLock();
});
</script>

<style scoped>
.pay-display-view {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 20px clamp(16px, 4vw, 40px) 40px;
  background: radial-gradient(
      circle at top left,
      rgba(212, 175, 106, 0.14),
      transparent 42%
    ),
    #12101a;
  color: #ffffff;
  box-sizing: border-box;
}

.pay-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto 24px;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.brand-name {
  font-family: Georgia, "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #d4af6a;
}

.brand-sub {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.5);
}

.device-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.68);
}

.device-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.3);
}

.device-chip.online .device-dot {
  background: #4ade80;
  box-shadow: 0 0 0 4px rgba(74, 222, 128, 0.16);
}

.device-chip.online {
  color: rgba(255, 255, 255, 0.88);
}

.pay-main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
}

.sync-banner {
  margin: 0;
  padding: 12px 16px;
  border: 1px solid rgba(252, 165, 165, 0.35);
  border-radius: 12px;
  background: rgba(252, 165, 165, 0.12);
  font-size: 14px;
  color: #fecaca;
  text-align: center;
}

.panel {
  padding: clamp(20px, 4vw, 32px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.045);
  box-sizing: border-box;
}

.center-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: 100%;
  max-width: 640px;
  margin: 40px auto 0;
  text-align: center;
}

.pair-panel {
  width: 100%;
  max-width: 620px;
  margin: 40px auto 0;
  text-align: center;
}

.eyebrow {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: rgba(212, 175, 106, 0.85);
}

.center-panel h1,
.pair-panel h1,
.bill-head h1 {
  margin: 0;
  font-size: clamp(24px, 4vw, 34px);
  font-weight: 800;
  line-height: 1.25;
}

.panel-desc {
  max-width: 460px;
  margin: 0;
  font-size: 16px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.68);
}

.panel-desc strong {
  color: #f1d18f;
}

.panel-hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.5);
}

.panel-hint.center {
  text-align: center;
}

.error-text {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.5;
  color: #fecaca;
}

.state-icon {
  font-size: 48px;
  line-height: 1;
}

.state-icon.success {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68px;
  height: 68px;
  border: 1px solid rgba(74, 222, 128, 0.45);
  border-radius: 50%;
  background: rgba(74, 222, 128, 0.16);
  font-size: 34px;
  font-weight: 800;
  color: #86efac;
}

.state-title {
  margin: 0;
  font-size: 16px;
  color: rgba(255, 255, 255, 0.72);
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255, 255, 255, 0.16);
  border-top-color: #d4af6a;
  border-radius: 50%;
  animation: pay-spin 0.9s linear infinite;
}

@keyframes pay-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 연결 */
.pair-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 24px auto 0;
  max-width: 360px;
}

.code-input {
  width: 100%;
  height: 68px;
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 16px;
  background: rgba(0, 0, 0, 0.3);
  color: #ffffff;
  font-size: 34px;
  font-weight: 800;
  letter-spacing: 0.32em;
  text-align: center;
  box-sizing: border-box;
}

.code-input::placeholder {
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.3);
}

.code-input:focus {
  outline: none;
  border-color: #d4af6a;
  box-shadow: 0 0 0 4px rgba(212, 175, 106, 0.18);
}

.primary-action,
.ghost-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 60px;
  padding: 0 24px;
  border-radius: 16px;
  font-size: 18px;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.15s ease, background 0.15s ease, opacity 0.15s ease;
}

.primary-action {
  border: 1px solid #d4af6a;
  background: #d4af6a;
  color: #17131d;
}

.primary-action:hover:not(:disabled) {
  background: #e5c17e;
  transform: translateY(-1px);
}

.primary-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ghost-action {
  margin-top: 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.07);
  color: #ffffff;
}

.ghost-action:hover {
  background: rgba(255, 255, 255, 0.14);
}

/* 계산서 */
.bill-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

@media (min-width: 920px) {
  .bill-layout {
    grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
    align-items: start;
  }
}

.bill-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.table-badge {
  flex-shrink: 0;
  padding: 6px 12px;
  border: 1px solid rgba(212, 175, 106, 0.45);
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  color: #f1d18f;
}

.bill-items {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bill-item {
  display: grid;
  gap: 4px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.bill-item-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.bill-item-name {
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.bill-item-qty {
  margin-left: 4px;
  font-size: 14px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.55);
}

.bill-item-amount {
  flex-shrink: 0;
  font-size: 15px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.86);
}

.bill-item-options {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
}

.bill-totals {
  display: grid;
  gap: 8px;
  margin: 20px 0 0;
}

.bill-total-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.68);
}

.bill-total-row dt,
.bill-total-row dd {
  margin: 0;
}

.bill-total-row dd {
  font-weight: 700;
  color: rgba(255, 255, 255, 0.9);
}

.bill-total-row.discount dd {
  color: #86efac;
}

.bill-total-row.due {
  align-items: baseline;
  margin-top: 8px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}

.bill-total-row.due dt {
  font-size: 16px;
  font-weight: 800;
  color: #ffffff;
}

.bill-total-row.due dd {
  font-size: clamp(28px, 4.4vw, 40px);
  font-weight: 800;
  color: #f1d18f;
  letter-spacing: -0.01em;
}

/* 옵션 */
.bill-options {
  display: grid;
  gap: 20px;
}

.option-block {
  display: grid;
  gap: 10px;
}

.option-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.option-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}

.option-optional {
  margin-left: 6px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.45);
}

.method-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 10px;
}

.method-button {
  min-height: 60px;
  padding: 8px 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.85);
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}

.method-button.selected {
  border-color: #d4af6a;
  background: rgba(212, 175, 106, 0.18);
  color: #ffffff;
  box-shadow: 0 0 0 2px rgba(212, 175, 106, 0.25);
}

.segmented {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 8px;
}

.segment-button {
  min-height: 56px;
  padding: 8px 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.78);
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}

.segment-button.selected {
  border-color: #d4af6a;
  background: rgba(212, 175, 106, 0.18);
  color: #ffffff;
}

.toggle-button {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.72);
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}

.toggle-button.on {
  border-color: #d4af6a;
  background: rgba(212, 175, 106, 0.2);
  color: #f1d18f;
}

.cash-receipt-fields {
  display: grid;
  gap: 10px;
}

.text-input {
  width: 100%;
  height: 56px;
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.25);
  color: #ffffff;
  font-size: 17px;
  font-weight: 600;
  box-sizing: border-box;
}

.text-input::placeholder {
  color: rgba(255, 255, 255, 0.32);
  font-weight: 500;
}

.text-input:focus {
  outline: none;
  border-color: #d4af6a;
  box-shadow: 0 0 0 3px rgba(212, 175, 106, 0.16);
}

.points-row {
  display: flex;
  gap: 8px;
}

.points-row .text-input {
  flex: 1;
  min-width: 0;
  width: auto;
}

.lookup-button {
  flex-shrink: 0;
  min-height: 56px;
  padding: 0 18px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}

.lookup-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.submit-action {
  width: 100%;
  min-height: 68px;
  font-size: 20px;
}

/* 결과 요약 */
.result-summary {
  display: grid;
  gap: 10px;
  width: 100%;
  max-width: 440px;
  margin: 16px auto 0;
  padding: 18px 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  box-sizing: border-box;
}

.result-summary > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  text-align: left;
}

.result-summary dt {
  flex-shrink: 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.56);
}

.result-summary dd {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  text-align: right;
  color: #ffffff;
  word-break: break-word;
}
</style>
