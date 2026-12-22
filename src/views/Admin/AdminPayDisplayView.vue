<template>
  <div class="admin-pay-display-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">ADMIN PAY DISPLAY</p>
        <h1>손님 태블릿</h1>
        <p class="description">
          카운터 손님용 결제 태블릿을 연결하고 관리해요. 연결된 태블릿에서 결제
          수단·영수증 옵션을 선택하면 직원 결제 화면으로 전달돼요.
        </p>
      </div>

      <div class="header-actions">
        <router-link to="/admin/payments" class="ghost-button">
          ← 결제 내역
        </router-link>
        <button
          type="button"
          class="ghost-button"
          :disabled="isLoadingDevices"
          @click="loadDevices"
        >
          새로고침
        </button>
      </div>
    </header>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>연결 코드 발급</h2>
          <p class="panel-desc">
            손님 태블릿 브라우저에서
            <strong>{{ payPageUrl }}</strong>
            을 연 뒤, 아래 6자리 코드를 5분 안에 입력하면 연결돼요. 코드는
            1회용이에요.
          </p>
        </div>

        <button
          type="button"
          class="primary-button"
          :disabled="!canManage || isIssuingCode"
          @click="issuePairingCode"
        >
          {{ isIssuingCode ? "발급 중..." : "연결 코드 발급" }}
        </button>
      </div>

      <p v-if="!canManage" class="panel-hint">
        연결 코드 발급과 기기 폐기는 '결제 처리(payment.manage)' 권한이 있는
        직원만 할 수 있어요.
      </p>

      <div v-if="pairing.state === 'ready'" class="pairing-result">
        <p class="pairing-code">{{ pairing.code }}</p>
        <p class="pairing-expiry">
          {{ pairing.expiresText }}까지 유효해요 · 1회용
        </p>
      </div>
      <p v-else-if="pairing.state === 'error'" class="state-error">
        {{ pairing.error }}
      </p>
    </section>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>연결된 태블릿</h2>
          <p class="panel-desc">
            마지막으로 화면을 갱신한 시각이 45초 이내면 '연결됨'으로 표시돼요.
          </p>
        </div>
      </div>

      <p v-if="devicesError" class="state-box">
        {{ devicesError }}
        <button type="button" class="state-retry" @click="loadDevices">
          다시 시도
        </button>
      </p>
      <p v-else-if="isLoadingDevices" class="state-box">
        연결된 태블릿을 불러오는 중이에요.
      </p>
      <p v-else-if="!devices.length" class="state-box">
        아직 연결된 손님 태블릿이 없어요. 위에서 연결 코드를 발급해 주세요.
      </p>

      <ul v-else class="device-list">
        <li
          v-for="device in devices"
          :key="device.id"
          class="device-card"
          :class="{ revoked: !device.isActive }"
        >
          <div class="device-card-main">
            <div class="device-title-row">
              <strong class="device-label">{{ device.label }}</strong>
              <span
                class="device-status"
                :class="{
                  online: device.isOnline,
                  revoked: !device.isActive,
                }"
              >
                {{
                  !device.isActive
                    ? "폐기됨"
                    : device.isOnline
                    ? "연결됨"
                    : "오프라인"
                }}
              </span>
            </div>

            <dl class="device-meta">
              <div>
                <dt>연결 시각</dt>
                <dd>{{ formatDateTime(device.pairedAt) }}</dd>
              </div>
              <div>
                <dt>마지막 연결</dt>
                <dd>{{ formatDateTime(device.lastSeenAt) }}</dd>
              </div>
              <div v-if="device.pairedBy">
                <dt>연결한 직원</dt>
                <dd>{{ device.pairedBy }}</dd>
              </div>
              <div v-if="device.revokedAt">
                <dt>폐기 시각</dt>
                <dd>{{ formatDateTime(device.revokedAt) }}</dd>
              </div>
              <div v-if="device.userAgent" class="device-agent">
                <dt>기기 정보</dt>
                <dd>{{ device.userAgent }}</dd>
              </div>
            </dl>
          </div>

          <button
            v-if="device.isActive"
            type="button"
            class="danger-button"
            :disabled="!canManage || revokingId === device.id"
            @click="revokeDevice(device)"
          >
            {{ revokingId === device.id ? "폐기 중..." : "연결 해제" }}
          </button>
        </li>
      </ul>

      <p v-if="revokeError" class="state-error">{{ revokeError }}</p>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { hasPermission } from "@/lib/staffAuth.js";
import { resolvePublicOrigin } from "@/lib/seatQr";
import {
  createPayDisplayPairingCode,
  fetchPayDisplayDevices,
  revokePayDisplayDevice,
} from "@/lib/payDisplay";

const PAGE_TITLE = "혼자야 손님 결제 태블릿";
const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;

const devices = ref([]);
const isLoadingDevices = ref(true);
const devicesError = ref("");
const revokingId = ref("");
const revokeError = ref("");

const pairing = ref({
  state: "idle",
  code: "",
  expiresAt: 0,
  expiresText: "",
  error: "",
});
const isIssuingCode = ref(false);

const canManage = computed(() => hasPermission("payment.manage"));
const payPageUrl = computed(() => `${resolvePublicOrigin()}/pay`);

let previousTitle = "";
let expiryTimer = null;

function formatDateTime(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatExpiryTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function clearExpiryTimer() {
  if (expiryTimer) {
    window.clearTimeout(expiryTimer);
    expiryTimer = null;
  }
}

function expirePairingCode() {
  if (pairing.value.state !== "ready") return;

  pairing.value = {
    state: "idle",
    code: "",
    expiresAt: 0,
    expiresText: "",
    error: "연결 코드가 만료됐어요. 새 코드를 발급해 주세요.",
  };
}

async function issuePairingCode() {
  if (!canManage.value || isIssuingCode.value) return;

  isIssuingCode.value = true;
  clearExpiryTimer();

  try {
    const { code, expiresAt } = await createPayDisplayPairingCode();
    const expiresMs = expiresAt
      ? new Date(expiresAt).getTime()
      : Date.now() + PAIRING_CODE_TTL_MS;

    pairing.value = {
      state: "ready",
      code,
      expiresAt: expiresMs,
      expiresText: formatExpiryTime(expiresAt),
      error: "",
    };

    expiryTimer = window.setTimeout(
      expirePairingCode,
      Math.max(0, expiresMs - Date.now())
    );
  } catch (error) {
    console.error("손님 태블릿 연결 코드 발급 실패:", error);
    pairing.value = {
      state: "error",
      code: "",
      expiresAt: 0,
      expiresText: "",
      error: error?.message || "연결 코드를 발급하지 못했어요.",
    };
  } finally {
    isIssuingCode.value = false;
  }
}

async function loadDevices() {
  isLoadingDevices.value = true;
  devicesError.value = "";

  try {
    devices.value = await fetchPayDisplayDevices();
  } catch (error) {
    console.error("손님 태블릿 목록 조회 실패:", error);
    devices.value = [];
    devicesError.value =
      error?.message || "연결된 태블릿 정보를 불러오지 못했어요.";
  } finally {
    isLoadingDevices.value = false;
  }
}

async function revokeDevice(device) {
  if (!canManage.value || !device?.id || revokingId.value) return;

  const label = device.label || "손님 태블릿";

  if (
    !window.confirm(
      `${label} 연결을 해제할까요? 이 태블릿에 대기 중인 계산서 요청도 함께 취소돼요.`
    )
  ) {
    return;
  }

  revokingId.value = device.id;
  revokeError.value = "";

  try {
    await revokePayDisplayDevice(device.id);
    await loadDevices();
  } catch (error) {
    console.error("손님 태블릿 연결 해제 실패:", error);
    revokeError.value = error?.message || "연결을 해제하지 못했어요.";
  } finally {
    revokingId.value = "";
  }
}

onMounted(() => {
  previousTitle = document.title;
  document.title = PAGE_TITLE;
  loadDevices();
});

onBeforeUnmount(() => {
  document.title = previousTitle;
  clearExpiryTimer();
});
</script>

<style lang="scss" scoped>
.admin-pay-display-view {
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
    max-width: 720px;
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
  gap: 14px;
  padding: 18px 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.04);
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 20px;

  h2 {
    margin: 0 0 6px;
    font-size: 17px;
    font-weight: 800;
  }
}

.panel-desc {
  max-width: 640px;
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.62);

  strong {
    font-weight: 700;
    color: #f1d18f;
    word-break: break-all;
  }
}

.panel-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.52);
}

.pairing-result {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 16px;
  padding: 16px 18px;
  border: 1px solid rgba(212, 175, 106, 0.45);
  border-radius: 14px;
  background: rgba(212, 175, 106, 0.1);
}

.pairing-code {
  margin: 0;
  font-size: 34px;
  font-weight: 800;
  letter-spacing: 0.3em;
  color: #f1d18f;
}

.pairing-expiry {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.68);
}

.state-box {
  margin: 0;
  padding: 24px 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 14px;
  text-align: center;
  color: rgba(255, 255, 255, 0.72);
}

.state-error {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.5;
  color: #fecaca;
}

.state-retry {
  margin-left: 10px;
  padding: 7px 12px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.device-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.device-card {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 16px;
  padding: 16px 18px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.03);

  &.revoked {
    opacity: 0.62;
  }
}

.device-card-main {
  display: grid;
  gap: 10px;
  min-width: 0;
  flex: 1 1 280px;
}

.device-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.device-label {
  font-size: 16px;
  font-weight: 800;
}

.device-status {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.64);

  &.online {
    border-color: rgba(74, 222, 128, 0.45);
    background: rgba(74, 222, 128, 0.12);
    color: #86efac;
  }

  &.revoked {
    border-color: rgba(252, 165, 165, 0.35);
    background: rgba(252, 165, 165, 0.1);
    color: #fecaca;
  }
}

.device-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 8px 16px;
  margin: 0;

  > div {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  dt {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: rgba(255, 255, 255, 0.45);
  }

  dd {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: rgba(255, 255, 255, 0.82);
    word-break: break-word;
  }
}

.device-agent {
  grid-column: 1 / -1;

  dd {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
  }
}

.danger-button {
  flex-shrink: 0;
  height: 40px;
  padding: 0 14px;
  border: 1px solid rgba(252, 165, 165, 0.3);
  border-radius: 12px;
  background: rgba(252, 165, 165, 0.12);
  color: #fecaca;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: rgba(252, 165, 165, 0.2);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}
</style>
