<template>
  <div class="pay-display-view" :class="`phase-${phase}`">
    <p
      v-if="syncError && phase !== 'offline'"
      class="sync-banner"
      role="status"
    >
      {{ syncError }}
    </p>

    <!-- 로딩 -->
    <section v-if="phase === 'loading'" class="boot-panel">
      <div class="panel center-panel">
        <span class="spinner" aria-hidden="true"></span>
        <p class="state-title">결제 화면을 준비하고 있어요</p>
      </div>
    </section>

    <!-- 서버 연결 실패 -->
    <section v-else-if="phase === 'offline'" class="boot-panel">
      <div class="panel center-panel">
        <div class="state-icon" aria-hidden="true">📡</div>
        <h1>서버에 연결하지 못했어요</h1>
        <p class="panel-desc">{{ bootError }}</p>
        <p class="panel-hint">자동으로 다시 연결하고 있어요.</p>
      </div>
    </section>

    <template v-else>
      <div class="pay-stage">
        <div class="stage-media">
          <video
            v-if="activeVideo"
            :key="activeVideo.id"
            ref="videoEl"
            class="stage-video"
            :src="activeVideoUrl"
            muted
            autoplay
            playsinline
            preload="auto"
            @loadeddata="onVideoReady"
            @canplay="onVideoReady"
            @ended="onVideoEnded"
            @error="onVideoError"
          ></video>
          <div v-else-if="activeIdleImageUrl" class="stage-image-slideshow">
            <transition name="stage-image-fade" appear>
              <img
                :key="activeIdleImageKey"
                :src="activeIdleImageUrl"
                class="stage-image"
                :class="{ contain: phase === 'idle' }"
                alt="혼자야 안내 화면"
              />
            </transition>
          </div>
          <div v-else class="stage-placeholder">
            <template v-if="phase === 'idle'">
              <div class="state-icon" aria-hidden="true">🧾</div>
              <h1>계산서를 기다리고 있어요</h1>
              <p class="panel-desc">
                직원이 결제 처리를 누르면 이 화면에 결제 금액이 표시돼요.
              </p>
            </template>
            <template v-else>
              <p class="stage-logo">혼자야</p>
              <p class="panel-desc">잠시만 기다려 주세요.</p>
            </template>
          </div>
        </div>

        <!-- 계산서 -->
        <section v-if="phase === 'bill' && request" class="bill-stage">
          <aside class="panel customer-panel" aria-label="포인트 안내">
            <div class="customer-panel-head">
              <div>
                <p class="eyebrow">POINT</p>
                <h2>포인트 적립 · 사용</h2>
              </div>
            </div>

            <div class="customer-card">
              <p class="customer-name">포인트 안내</p>
              <div class="customer-points">
                <div>
                  <span>적립률</span>
                  <strong>결제액 1%</strong>
                </div>
                <div>
                  <span>유효기간</span>
                  <strong>3개월</strong>
                </div>
                <div>
                  <span>최소 사용</span>
                  <strong>1,000P</strong>
                </div>
                <div>
                  <span>사용 조건</span>
                  <strong>3만원 이상</strong>
                </div>
              </div>
            </div>

            <p class="panel-hint">포인트 적립과 사용은 직원이 도와드려요.</p>
          </aside>

          <div class="panel bill-panel">
            <div class="bill-head">
              <div>
                <p class="eyebrow">CHECK</p>
                <h1>{{ tableLabel }}</h1>
              </div>
              <span v-if="request.tableNumber" class="table-badge">
                {{ request.tableNumber }}번
              </span>
            </div>

            <div class="bill-body">
              <section class="bill-order-section">
                <h2 class="section-title">주문 내역</h2>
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
              </section>

              <div class="bill-options">
                <div class="option-block">
                  <h2 class="option-title">결제 안내</h2>
                  <p class="panel-hint">{{ billStatusHint }}</p>
                </div>

                <div class="option-block">
                  <h2 class="option-title">영수증</h2>
                  <p class="panel-hint">
                    결제가 완료되면 영수증이 자동으로 출력돼요.
                  </p>
                </div>
              </div>
            </div>

            <div class="bill-footer">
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
                <div
                  v-if="displayPointsUsed > 0"
                  class="bill-total-row discount"
                >
                  <dt>포인트 사용</dt>
                  <dd>-{{ formatWon(displayPointsUsed) }}</dd>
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

              <p class="panel-hint center">직원이 확인하면 결제가 완료돼요.</p>
            </div>
          </div>
        </section>

        <!-- 결제 완료 -->
        <section
          v-else-if="phase === 'completed' && completedRequest"
          class="result-stage"
        >
          <div class="panel center-panel">
            <div class="state-icon success" aria-hidden="true">✓</div>
            <h1>결제가 완료됐어요</h1>
            <p class="panel-desc">
              이용해 주셔서 감사해요. 좋은 시간 보내세요!
            </p>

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
              <div v-if="methodLabelOf(completedRequest) !== '-'">
                <dt>결제 수단</dt>
                <dd>{{ methodLabelOf(completedRequest) }}</dd>
              </div>
              <div>
                <dt>영수증</dt>
                <dd>자동 출력</dd>
              </div>
              <div v-if="completedRequest.cashReceiptRequested">
                <dt>현금영수증</dt>
                <dd>{{ cashReceiptSummary(completedRequest) }}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { getPaymentMethodLabel } from "@/lib/payments";
import {
  fetchPayDisplayState,
  getPayDisplayCashReceiptTypeLabel,
  getPayDisplayIdleImageUrl,
  getPayDisplayIdleVideoUrl,
  normalizePayDisplayIdleImage,
  normalizePayDisplayIdleImages,
  normalizePayDisplayIdleVideos,
} from "@/lib/payDisplay";
import { formatPhoneInput, formatPointValue } from "@/lib/points";

const POLL_INTERVAL_MS = 2500;
const IDLE_IMAGE_SLIDE_INTERVAL_MS = 5000;

const isLoading = ref(true);
const bootError = ref("");
const request = ref(null);
const completedRequest = ref(null);
const idleImages = ref([]);
const activeIdleImageToken = ref("");
const idleVideos = ref([]);
const activeVideoId = ref("");
const failedVideoIds = ref([]);
const videoEl = ref(null);
const syncError = ref("");

let pollTimer = null;
let pollInFlight = false;
let isUnmounted = false;
let hasLoadedState = false;
let wakeLock = null;
let videoSignature = "";
let idleImageSignature = "";
let idleImageTimer = null;

const phase = computed(() => {
  if (isLoading.value) return "loading";
  if (bootError.value && !request.value && !hasLoadedState) return "offline";
  if (request.value) return "bill";
  if (completedRequest.value) return "completed";
  return "idle";
});

function idleImageKeyOf(image) {
  if (!image) return "";

  const id = String(image.id || "").trim();

  if (id) return `id:${id}`;

  return `legacy:${image.updatedAt || image.name || ""}`;
}

const activeIdleImage = computed(() => {
  const images = idleImages.value;

  if (!images.length) return null;

  return (
    images.find(
      (image) => idleImageKeyOf(image) === activeIdleImageToken.value
    ) || images[0]
  );
});

const activeIdleImageKey = computed(() =>
  idleImageKeyOf(activeIdleImage.value)
);
const activeIdleImageUrl = computed(() =>
  getPayDisplayIdleImageUrl(activeIdleImage.value)
);

const playableVideos = computed(() =>
  idleVideos.value.filter((video) => !failedVideoIds.value.includes(video.id))
);

const activeVideo = computed(
  () =>
    playableVideos.value.find((video) => video.id === activeVideoId.value) ||
    null
);

const activeVideoUrl = computed(() =>
  getPayDisplayIdleVideoUrl(activeVideo.value)
);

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
  const due =
    request.value?.status === "SELECTED"
      ? payableAmountOf(request.value)
      : Number(request.value?.amount || 0);

  if (discount > 0 || pointsUsed > 0 || paid > 0) return original > 0;
  return original > 0 && original !== due;
});

const displayPointsUsed = computed(() => {
  const current = request.value;
  if (!current) return 0;
  const snapshotPoints = Math.max(0, Number(snapshot.value.pointsUsed || 0));
  if (current.status === "SELECTED") {
    return snapshotPoints + Math.max(0, Number(current.pointsUsed || 0));
  }
  return snapshotPoints;
});

const billPayableAmount = computed(() => {
  const current = request.value;
  if (!current) return 0;
  if (current.status === "SELECTED") return payableAmountOf(current);
  return Math.max(0, Number(current.amount || 0));
});

const billStatusHint = computed(() =>
  request.value?.status === "SELECTED"
    ? "직원이 결제를 확인하고 있어요. 잠시만 기다려 주세요."
    : "직원이 결제를 진행하고 있어요. 잠시만 기다려 주세요."
);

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

function payableAmountOf(item) {
  const amount = Math.max(0, Number(item?.amount || 0));
  const pointsUsed = Math.max(0, Number(item?.pointsUsed || 0));
  return Math.max(0, amount - pointsUsed);
}

function applyIdleVideos(raw) {
  const videos = normalizePayDisplayIdleVideos(raw);
  const signature = videos
    .map(
      (video) => `${video.id}:${video.updatedAt || ""}:${video.sortOrder || 0}`
    )
    .join("|");

  if (signature === videoSignature) return;

  videoSignature = signature;
  idleVideos.value = videos;

  const validIds = new Set(videos.map((video) => video.id));
  failedVideoIds.value = failedVideoIds.value.filter((id) => validIds.has(id));

  if (!activeVideoId.value || !validIds.has(activeVideoId.value)) {
    const next = videos.find(
      (video) => !failedVideoIds.value.includes(video.id)
    );
    activeVideoId.value = next ? next.id : "";
  }
}

function startVideoPlayback() {
  const el = videoEl.value;
  if (!el) return;

  el.muted = true;
  el.defaultMuted = true;
  el.playsInline = true;

  const attempt = el.play();
  if (attempt && typeof attempt.catch === "function") {
    attempt.catch(() => {});
  }
}

function onVideoReady() {
  startVideoPlayback();
}

function onVideoEnded() {
  const videos = playableVideos.value;
  if (!videos.length) return;

  if (videos.length === 1) {
    const el = videoEl.value;
    if (!el) return;
    try {
      el.currentTime = 0;
    } catch {
      // Retry playback even if resetting the position fails.
    }
    startVideoPlayback();
    return;
  }

  const currentIndex = videos.findIndex(
    (video) => video.id === activeVideoId.value
  );
  const next = videos[(currentIndex + 1) % videos.length];
  activeVideoId.value = next.id;
}

function onVideoError() {
  const failedId = activeVideoId.value;
  if (!failedId) return;

  if (!failedVideoIds.value.includes(failedId)) {
    failedVideoIds.value = [...failedVideoIds.value, failedId];
  }

  const next = playableVideos.value[0] || null;
  activeVideoId.value = next ? next.id : "";
}

function handleViewerInteraction() {
  const el = videoEl.value;
  if (el && el.paused) {
    startVideoPlayback();
  }
}

function preloadIdleImage(image) {
  if (!image || typeof window === "undefined") return;

  const url = getPayDisplayIdleImageUrl(image);

  if (!url) return;

  const preloader = new window.Image();
  preloader.decoding = "async";
  preloader.src = url;
}

function nextIdleImage() {
  const images = idleImages.value;

  if (images.length < 2) return null;

  const currentIndex = images.findIndex(
    (image) => idleImageKeyOf(image) === activeIdleImageKey.value
  );
  const nextIndex = (Math.max(currentIndex, 0) + 1) % images.length;

  return images[nextIndex] || null;
}

function preloadNextIdleImage() {
  preloadIdleImage(nextIdleImage());
}

function advanceIdleImageSlide() {
  if (activeVideo.value) return;

  const next = nextIdleImage();

  if (!next) return;

  activeIdleImageToken.value = idleImageKeyOf(next);
  preloadNextIdleImage();
}

function startIdleImageSlideshow() {
  if (idleImageTimer || isUnmounted) return;

  idleImageTimer = setInterval(
    advanceIdleImageSlide,
    IDLE_IMAGE_SLIDE_INTERVAL_MS
  );
}

function stopIdleImageSlideshow() {
  if (!idleImageTimer) return;

  clearInterval(idleImageTimer);
  idleImageTimer = null;
}

function applyIdleImages(raw, legacyRaw) {
  const images = normalizePayDisplayIdleImages(raw);

  if (images.length === 0) {
    const legacyImage = normalizePayDisplayIdleImage(legacyRaw);

    if (legacyImage) images.push(legacyImage);
  }

  const signature = images
    .map(
      (image) =>
        `${idleImageKeyOf(image)}:${image.updatedAt || ""}:${
          image.sortOrder || 0
        }`
    )
    .join("|");

  if (signature === idleImageSignature) return;

  idleImageSignature = signature;
  idleImages.value = images;

  const validKeys = new Set(images.map((image) => idleImageKeyOf(image)));

  if (
    !activeIdleImageToken.value ||
    !validKeys.has(activeIdleImageToken.value)
  ) {
    activeIdleImageToken.value = images[0] ? idleImageKeyOf(images[0]) : "";
  }

  preloadNextIdleImage();
}

function applyState(data) {
  if (!data || typeof data !== "object") return;

  bootError.value = "";
  syncError.value = "";
  hasLoadedState = true;
  applyIdleImages(data.idleImages, data.idleImage);
  applyIdleVideos(data.idleVideos);

  const nextRequest = data.request || null;

  if (nextRequest) {
    request.value = nextRequest;
    completedRequest.value = null;
    return;
  }

  request.value = null;
  completedRequest.value = data.completedRequest || null;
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
    // Ignore if the lock was already released.
  }

  wakeLock = null;
}

function handleVisibilityChange() {
  if (document.visibilityState === "hidden") {
    clearTimeout(pollTimer);
    pollTimer = null;
    stopIdleImageSlideshow();
    releaseWakeLock();
    return;
  }

  requestWakeLock();
  startIdleImageSlideshow();
  startVideoPlayback();
  pollOnce();
}

watch([activeVideoId, activeVideoUrl], async () => {
  await nextTick();
  startVideoPlayback();
});

onMounted(async () => {
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("pointerdown", handleViewerInteraction, {
      passive: true,
    });
  }

  requestWakeLock();
  startIdleImageSlideshow();
  await pollOnce();
});

onUnmounted(() => {
  isUnmounted = true;
  clearTimeout(pollTimer);
  pollTimer = null;
  stopIdleImageSlideshow();

  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    document.removeEventListener("pointerdown", handleViewerInteraction);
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

.idle-image-panel {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  max-width: 1120px;
  min-height: 0;
  margin: 0 auto;
}

.idle-image {
  display: block;
  width: 100%;
  max-height: calc(100vh - 160px);
  max-height: calc(100dvh - 160px);
  border-radius: 20px;
  object-fit: contain;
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

.option-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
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

/* POS 레이아웃 */
.pay-display-view {
  position: fixed;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  background: #0b0910;
}

.sync-banner {
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: 8;
  width: max-content;
  max-width: 90vw;
  margin: 0;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(127, 29, 29, 0.92);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  transform: translateX(-50%);
}

.boot-panel {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: radial-gradient(
      circle at top left,
      rgba(212, 175, 106, 0.14),
      transparent 42%
    ),
    #0b0910;
  box-sizing: border-box;
}

.boot-panel .center-panel {
  margin: 0;
}

.pay-stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.stage-media {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #000000;
}

.stage-video {
  display: block;
  width: 100%;
  height: 100%;
  background: #000000;
  object-fit: cover;
}

.stage-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.stage-image.contain {
  background: #000000;
  object-fit: contain;
}

.stage-image-slideshow {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.stage-image-slideshow .stage-image {
  position: absolute;
  inset: 0;
}

.stage-image-fade-enter-active,
.stage-image-fade-leave-active {
  transition: opacity 0.7s ease;
}

.stage-image-fade-enter-from,
.stage-image-fade-leave-to {
  opacity: 0;
}

.stage-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  height: 100%;
  padding: 32px;
  background: radial-gradient(
      circle at center,
      rgba(212, 175, 106, 0.12),
      transparent 55%
    ),
    #0b0910;
  box-sizing: border-box;
  text-align: center;
}

.stage-placeholder h1 {
  margin: 0;
  font-size: clamp(24px, 3.4vw, 42px);
  font-weight: 800;
}

.stage-logo {
  margin: 0;
  font-family: Georgia, "Noto Serif KR", "Nanum Myeongjo", serif;
  font-size: clamp(42px, 7vw, 96px);
  font-weight: 700;
  letter-spacing: 0.18em;
  color: #d4af6a;
}

.phase-bill .pay-stage {
  display: grid;
  grid-template-columns: minmax(240px, 36%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 36%) minmax(0, 64%);
  background: #0b0910;
}

.phase-bill .stage-media {
  position: relative;
  inset: auto;
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid rgba(255, 255, 255, 0.1);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.bill-stage {
  display: contents;
}

.phase-bill .customer-panel {
  display: flex;
  flex-direction: column;
  grid-column: 1;
  grid-row: 2;
  gap: 10px;
  min-width: 0;
  min-height: 0;
  padding: clamp(12px, 1.5vw, 20px);
  border: 0;
  border-right: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 0;
  background: rgba(255, 255, 255, 0.035);
  box-sizing: border-box;
  overflow-y: auto;
}

.customer-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.customer-panel-head .eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
}

.customer-panel-head h2 {
  margin: 0;
  font-size: clamp(16px, 1.5vw, 21px);
  font-weight: 800;
  line-height: 1.25;
}

.customer-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.22);
}

.customer-name {
  margin: 0;
  font-size: clamp(16px, 1.4vw, 20px);
  font-weight: 800;
  color: #ffffff;
}

.customer-points {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}

.customer-points > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.25);
}

.customer-points span {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.52);
}

.customer-points strong {
  font-size: clamp(15px, 1.35vw, 19px);
  font-weight: 800;
  color: #f1d18f;
}

.phase-bill .bill-panel {
  display: flex;
  flex-direction: column;
  grid-column: 2;
  grid-row: 1 / span 2;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: rgba(255, 255, 255, 0.035);
  box-sizing: border-box;
  overflow: hidden;
}

.phase-bill .bill-head {
  flex-shrink: 0;
  align-items: center;
  margin: 0;
  padding: clamp(12px, 1.6vw, 22px) clamp(16px, 2vw, 28px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(0, 0, 0, 0.14);
}

.phase-bill .bill-head h1 {
  font-size: clamp(20px, 2.4vw, 32px);
}

.phase-bill .bill-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: clamp(12px, 1.6vw, 20px) clamp(16px, 2vw, 28px);
  overflow-y: auto;
}

.bill-order-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-title {
  margin: 0;
  font-size: clamp(15px, 1.5vw, 19px);
  font-weight: 800;
  color: rgba(255, 255, 255, 0.9);
}

.phase-bill .bill-items {
  gap: 10px;
}

.phase-bill .bill-item {
  padding-bottom: 10px;
}

.phase-bill .bill-item-name {
  font-size: clamp(16px, 1.65vw, 22px);
}

.phase-bill .bill-item-qty {
  font-size: clamp(13px, 1.2vw, 16px);
}

.phase-bill .bill-item-amount {
  font-size: clamp(15px, 1.5vw, 20px);
}

.phase-bill .bill-item-options {
  font-size: clamp(12px, 1.05vw, 14px);
}

.phase-bill .bill-options {
  gap: 16px;
}

.phase-bill .option-block {
  gap: 8px;
}

.phase-bill .option-title {
  font-size: clamp(14px, 1.35vw, 18px);
}

.bill-footer {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 10px;
  padding: clamp(12px, 1.5vw, 20px) clamp(16px, 2vw, 28px)
    clamp(14px, 1.7vw, 22px);
  border-top: 1px solid rgba(212, 175, 106, 0.35);
  background: rgba(10, 8, 14, 0.9);
  box-shadow: 0 -12px 30px rgba(0, 0, 0, 0.25);
}

.bill-footer .bill-totals {
  gap: 4px;
  margin: 0;
}

.bill-footer .bill-total-row {
  font-size: clamp(12px, 1.05vw, 14px);
}

.bill-footer .bill-total-row.due {
  margin-top: 4px;
  padding-top: 8px;
}

.bill-footer .bill-total-row.due dt {
  font-size: clamp(14px, 1.25vw, 17px);
}

.bill-footer .bill-total-row.due dd {
  font-size: clamp(26px, 3.1vw, 44px);
}

.bill-footer .panel-hint {
  font-size: 12px;
}

.result-stage {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(11, 9, 16, 0.8);
  box-sizing: border-box;
  overflow-y: auto;
  backdrop-filter: blur(5px);
}

.result-stage .center-panel {
  width: min(640px, 100%);
  margin: 0;
  background: rgba(20, 17, 28, 0.95);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}

@media (max-width: 900px), (orientation: portrait) {
  .phase-bill .pay-stage {
    display: block;
    overflow-y: auto;
  }

  .phase-bill .stage-media {
    position: relative;
    inset: auto;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    border-right: 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }

  .bill-stage {
    display: flex;
    flex-direction: column;
  }

  .phase-bill .customer-panel {
    border-right: 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.09);
    overflow: visible;
  }

  .phase-bill .bill-panel {
    overflow: visible;
  }

  .phase-bill .bill-body {
    overflow: visible;
  }

  .bill-footer {
    position: sticky;
    bottom: 0;
    z-index: 2;
  }
}
</style>
