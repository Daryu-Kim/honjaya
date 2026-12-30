<template>
  <div class="admin-pay-display-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">ADMIN PAY DISPLAY</p>
        <h1>손님 결제 화면</h1>
        <p class="description">
          카운터 손님용 결제 화면(/pay)을 안내하고, 대기 화면 이미지·영수증
          출력·현금영수증 상태를 관리해요. 손님 화면에서 결제 수단·포인트를
          선택하면 직원 결제 화면으로 전달돼요.
        </p>
      </div>

      <div class="header-actions">
        <router-link to="/admin/payments" class="ghost-button">
          ← 결제 내역
        </router-link>
        <button
          type="button"
          class="ghost-button"
          :disabled="
            isLoadingIdleImage || isLoadingPrintJobs || isLoadingCashReceipts
          "
          @click="refreshAll"
        >
          새로고침
        </button>
      </div>
    </header>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>손님 결제 화면</h2>
          <p class="panel-desc">
            카운터 손님 태블릿 브라우저에서
            <strong>{{ payPageUrl }}</strong>
            을 열어 두세요. 별도 기기 연결 없이 바로 사용할 수 있어요.
          </p>
        </div>
        <a
          :href="payPageUrl"
          target="_blank"
          rel="noopener"
          class="ghost-button"
        >
          화면 열기
        </a>
      </div>
      <p class="panel-hint">
        직원 태블릿에서 테이블의 '결제 처리'를 누르면 손님 화면에 계산서가
        자동으로 표시돼요.
      </p>
    </section>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>대기 화면 이미지</h2>
          <p class="panel-desc">
            손님 태블릿에 표시할 계산서가 없을 때 등록한 이미지를 페이드
            전환으로 번갈아 보여 줘요. JPG·PNG·WebP·GIF 형식, 이미지당 5MB 이하,
            최대
            {{ IDLE_IMAGE_MAX_COUNT }}개까지 올릴 수 있어요.
          </p>
        </div>

        <div class="panel-actions">
          <input
            ref="idleImageInput"
            type="file"
            class="idle-image-file-input"
            accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
            multiple
            :disabled="
              !canManage ||
              idleImagesBusy ||
              idleImages.length >= IDLE_IMAGE_MAX_COUNT
            "
            @change="handleIdleImageFileChange"
          />
          <button
            type="button"
            class="primary-button"
            :disabled="
              !canManage ||
              idleImagesBusy ||
              idleImages.length >= IDLE_IMAGE_MAX_COUNT
            "
            @click="openIdleImagePicker"
          >
            {{ idleImageButtonLabel }}
          </button>
        </div>
      </div>

      <p v-if="!canManage" class="panel-hint">
        대기 화면 이미지 등록·삭제는 '결제 처리(payment.manage)' 권한이 있는
        직원만 할 수 있어요.
      </p>
      <p
        v-else-if="idleImages.length >= IDLE_IMAGE_MAX_COUNT"
        class="panel-hint"
      >
        대기 화면 이미지는 최대 {{ IDLE_IMAGE_MAX_COUNT }}개까지 등록할 수
        있어요.
      </p>

      <p v-if="idleImageMessage" class="panel-hint print-test-message">
        {{ idleImageMessage }}
      </p>

      <p v-if="idleImageError" class="state-box">
        {{ idleImageError }}
        <button type="button" class="state-retry" @click="loadIdleImage()">
          다시 시도
        </button>
      </p>
      <p v-else-if="isLoadingIdleImage" class="state-box">
        대기 화면 이미지를 불러오는 중이에요.
      </p>
      <p v-else-if="idleImages.length === 0" class="state-box">
        등록된 대기 화면 이미지가 없어요. 이미지를 올리면 손님 태블릿의 대기
        화면에서 페이드 슬라이드쇼로 표시돼요.
      </p>

      <div v-else-if="!isLoadingIdleImage" class="idle-image-grid">
        <article
          v-for="(image, index) in idleImages"
          :key="idleImageKey(image, index)"
          class="idle-image-card"
        >
          <img
            :src="getPayDisplayIdleImageUrl(image)"
            :alt="`손님 태블릿 대기 화면 미리보기 ${index + 1}`"
          />
          <dl class="idle-image-meta">
            <div>
              <dt>파일명</dt>
              <dd>{{ image.name || "-" }}</dd>
            </div>
            <div>
              <dt>형식</dt>
              <dd>{{ image.mime || "-" }}</dd>
            </div>
            <div>
              <dt>크기</dt>
              <dd>{{ formatFileSize(image.size) }}</dd>
            </div>
            <div>
              <dt>등록 시각</dt>
              <dd>{{ formatDateTime(image.createdAt || image.updatedAt) }}</dd>
            </div>
          </dl>
          <button
            type="button"
            class="danger-button idle-image-delete"
            :disabled="!canManage || idleImagesBusy || Boolean(busyImageId)"
            @click="removeIdleImage(image, index)"
          >
            {{
              busyImageId === idleImageKey(image, index) ? "삭제 중..." : "삭제"
            }}
          </button>
        </article>
      </div>
    </section>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>대기 화면 영상</h2>
          <p class="panel-desc">
            MP4(H.264)·WebM 영상, 영상당 100MB 이하, 최대 12개까지 등록할 수
            있어요. 손님 태블릿 대기 화면에서 음소거 상태로 번갈아 반복
            재생되고, 등록된 영상이 없으면 위 대기 화면 이미지가 표시돼요.
          </p>
        </div>

        <div class="panel-actions">
          <input
            ref="idleVideoInput"
            type="file"
            class="idle-video-file-input"
            accept="video/mp4,video/webm,.mp4,.webm"
            multiple
            :disabled="
              !canManage ||
              idleVideosBusy ||
              idleVideos.length >= IDLE_VIDEO_MAX_COUNT
            "
            @change="handleIdleVideoFileChange"
          />
          <button
            type="button"
            class="primary-button"
            :disabled="
              !canManage ||
              idleVideosBusy ||
              idleVideos.length >= IDLE_VIDEO_MAX_COUNT
            "
            @click="openIdleVideoPicker"
          >
            {{ idleVideoButtonLabel }}
          </button>
        </div>
      </div>

      <p v-if="!canManage" class="panel-hint">
        대기 화면 영상 등록·삭제는 '결제 처리(payment.manage)' 권한이 있는
        직원만 할 수 있어요.
      </p>

      <p
        v-else-if="idleVideos.length >= IDLE_VIDEO_MAX_COUNT"
        class="panel-hint"
      >
        대기 영상은 최대 {{ IDLE_VIDEO_MAX_COUNT }}개까지 등록할 수 있어요.
      </p>

      <p v-if="idleVideosMessage" class="panel-hint print-test-message">
        {{ idleVideosMessage }}
      </p>

      <p v-if="idleVideosError" class="state-box">
        {{ idleVideosError }}
        <button type="button" class="state-retry" @click="loadIdleImage()">
          다시 시도
        </button>
      </p>
      <p v-else-if="isLoadingIdleImage" class="state-box">
        대기 화면 영상을 불러오는 중이에요.
      </p>
      <p v-else-if="idleVideos.length === 0" class="state-box">
        등록된 대기 화면 영상이 없어요. 영상을 올리면 손님 태블릿 대기 화면에서
        음소거로 반복 재생돼요.
      </p>

      <div
        v-if="!isLoadingIdleImage && idleVideos.length > 0"
        class="idle-video-grid"
      >
        <article
          v-for="video in idleVideos"
          :key="video.id"
          class="idle-video-card"
        >
          <video
            :src="getPayDisplayIdleVideoUrl(video)"
            controls
            muted
            playsinline
            preload="metadata"
          ></video>
          <dl class="idle-video-meta">
            <div>
              <dt>파일명</dt>
              <dd>{{ video.name || "-" }}</dd>
            </div>
            <div>
              <dt>형식</dt>
              <dd>{{ video.mime || "-" }}</dd>
            </div>
            <div>
              <dt>크기</dt>
              <dd>{{ formatFileSize(video.size) }}</dd>
            </div>
            <div>
              <dt>등록 시각</dt>
              <dd>{{ formatDateTime(video.createdAt) }}</dd>
            </div>
          </dl>
          <button
            type="button"
            class="danger-button idle-video-delete"
            :disabled="!canManage || Boolean(busyVideoId)"
            @click="removeIdleVideo(video)"
          >
            {{ busyVideoId === video.id ? "삭제 중..." : "삭제" }}
          </button>
        </article>
      </div>
    </section>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>영수증 출력</h2>
          <p class="panel-desc">
            결제가 완료되면 영수증이 자동으로 출력돼요. 관리자 결제 내역에서
            영수증 재출력을 누르면 출력 작업이 만들어지고, 매장 프린터(Bixolon
            SRP-330II)에 연결된 print-agent 가 자동으로 출력해요. 출력에 실패한
            작업은 여기서 다시 출력할 수 있어요.
          </p>
        </div>

        <div class="panel-actions">
          <button
            type="button"
            class="ghost-button"
            :disabled="isLoadingPrintJobs"
            @click="loadPrintJobs()"
          >
            새로고침
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="!canManage || isTestingPrint"
            @click="createTestPrint"
          >
            {{ isTestingPrint ? "요청 중..." : "테스트 출력" }}
          </button>
        </div>
      </div>

      <p v-if="!canManage" class="panel-hint">
        테스트 출력·다시 출력·취소는 '결제 처리(payment.manage)' 권한이 있는
        직원만 할 수 있어요.
      </p>

      <p v-if="printTestMessage" class="panel-hint print-test-message">
        {{ printTestMessage }}
      </p>

      <p v-if="printJobsError" class="state-box">
        {{ printJobsError }}
        <button type="button" class="state-retry" @click="loadPrintJobs()">
          다시 시도
        </button>
      </p>
      <p v-else-if="isLoadingPrintJobs" class="state-box">
        영수증 출력 작업을 불러오는 중이에요.
      </p>
      <p v-else-if="!printJobs.length" class="state-box">
        아직 영수증 출력 작업이 없어요. 위의 '테스트 출력'으로 프린터 연결을
        확인해 보세요.
      </p>

      <ul v-else class="device-list">
        <li
          v-for="job in printJobs"
          :key="job.id"
          class="device-card"
          :class="{ revoked: job.status === 'CANCELED' }"
        >
          <div class="device-card-main">
            <div class="device-title-row">
              <strong class="device-label">{{ printJobTitle(job) }}</strong>
              <span
                class="device-status"
                :class="printJobStatusClass(job.status)"
              >
                {{ printJobStatusLabel(job.status) }}
              </span>
            </div>

            <dl class="device-meta">
              <div>
                <dt>접수 시각</dt>
                <dd>{{ formatDateTime(job.createdAt) }}</dd>
              </div>
              <div v-if="job.printedAt">
                <dt>출력 완료</dt>
                <dd>{{ formatDateTime(job.printedAt) }}</dd>
              </div>
              <div v-if="job.kind !== 'TEST' && job.totalAmount > 0">
                <dt>결제 금액</dt>
                <dd>{{ formatAmount(job.totalAmount) }}</dd>
              </div>
              <div v-if="job.kind !== 'TEST' && job.itemCount > 0">
                <dt>품목 수</dt>
                <dd>{{ job.itemCount }}개</dd>
              </div>
              <div>
                <dt>시도 횟수</dt>
                <dd>{{ job.attempts }}회</dd>
              </div>
              <div v-if="job.lastError" class="device-agent print-job-error">
                <dt>실패 사유</dt>
                <dd>{{ job.lastError }}</dd>
              </div>
            </dl>
          </div>

          <button
            v-if="job.status === 'FAILED'"
            type="button"
            class="ghost-button"
            :disabled="!canManage || busyJobId === job.id"
            @click="retryJob(job)"
          >
            {{ busyJobId === job.id ? "요청 중..." : "다시 출력" }}
          </button>
          <button
            v-else-if="job.status === 'PENDING'"
            type="button"
            class="danger-button"
            :disabled="!canManage || busyJobId === job.id"
            @click="cancelJob(job)"
          >
            {{ busyJobId === job.id ? "취소 중..." : "취소" }}
          </button>
        </li>
      </ul>

      <p v-if="printActionError" class="state-error">{{ printActionError }}</p>
    </section>

    <section class="tool-panel">
      <div class="panel-head">
        <div>
          <h2>현금영수증</h2>
          <p class="panel-desc">
            손님 태블릿에서 현금영수증을 요청한 결제 목록이에요. 발급 대행사가
            연동되면 결제 직후 자동으로 발급되고, 아직 연동 전이면 직접 발급받은
            승인번호를 여기에 기록할 수 있어요.
          </p>
        </div>

        <div class="panel-actions">
          <button
            type="button"
            class="ghost-button"
            :disabled="isLoadingCashReceipts"
            @click="loadCashReceipts()"
          >
            새로고침
          </button>
        </div>
      </div>

      <p class="panel-hint">
        <template v-if="cashReceiptProvider.ready">
          발급 대행사({{ cashReceiptProvider.name }})가 연동되어 있어요. 결제
          직후 자동 발급되고, 실패한 건은 '다시 발급'으로 재시도할 수 있어요.
        </template>
        <template v-else>
          발급 대행사가 아직 설정되지 않았어요. 손님 요청은 '발급 대기'로 남고,
          직접 발급받은 승인번호를 기록하면 '발급 완료'로 바뀌어요.
        </template>
      </p>

      <p v-if="!canManage" class="panel-hint">
        수동 발급 기록·다시 발급은 '결제 처리(payment.manage)' 권한이 있는
        직원만 할 수 있어요.
      </p>

      <p v-if="cashReceiptMessage" class="panel-hint print-test-message">
        {{ cashReceiptMessage }}
      </p>

      <p v-if="cashReceiptsError" class="state-box">
        {{ cashReceiptsError }}
        <button type="button" class="state-retry" @click="loadCashReceipts()">
          다시 시도
        </button>
      </p>
      <p v-else-if="isLoadingCashReceipts" class="state-box">
        현금영수증 요청을 불러오는 중이에요.
      </p>
      <p v-else-if="!cashReceipts.length" class="state-box">
        아직 현금영수증을 요청한 결제가 없어요.
      </p>

      <ul v-else class="device-list">
        <li
          v-for="receipt in cashReceipts"
          :key="receipt.id"
          class="device-card"
        >
          <div class="device-card-main">
            <div class="device-title-row">
              <strong class="device-label">{{
                cashReceiptTitle(receipt)
              }}</strong>
              <span
                class="device-status"
                :class="cashReceiptStatusClass(receipt.status)"
              >
                {{ receipt.statusLabel || receipt.status || "-" }}
              </span>
            </div>

            <dl class="device-meta">
              <div>
                <dt>요청 시각</dt>
                <dd>{{ formatDateTime(receipt.createdAt) }}</dd>
              </div>
              <div>
                <dt>결제 금액</dt>
                <dd>{{ formatAmount(receipt.amount) }}</dd>
              </div>
              <div>
                <dt>구분</dt>
                <dd>{{ receipt.cashReceiptTypeLabel || "-" }}</dd>
              </div>
              <div>
                <dt>번호</dt>
                <dd>{{ receipt.cashReceiptNumber || "-" }}</dd>
              </div>
              <div v-if="receipt.issuedAt">
                <dt>발급 시각</dt>
                <dd>{{ formatDateTime(receipt.issuedAt) }}</dd>
              </div>
              <div v-if="receipt.approvalNo">
                <dt>승인번호</dt>
                <dd>{{ receipt.approvalNo }}</dd>
              </div>
              <div v-if="receipt.providerLabel">
                <dt>발급 방식</dt>
                <dd>{{ receipt.providerLabel }}</dd>
              </div>
              <div v-if="receipt.error" class="device-agent print-job-error">
                <dt>실패 사유</dt>
                <dd>{{ receipt.error }}</dd>
              </div>
            </dl>
          </div>

          <div
            v-if="receipt.status !== 'ISSUED' && canManage"
            class="cash-receipt-actions"
          >
            <button
              v-if="cashReceiptProvider.ready"
              type="button"
              class="ghost-button"
              :disabled="busyReceiptId === receipt.id"
              @click="retryCashReceiptAction(receipt)"
            >
              {{ busyReceiptId === receipt.id ? "발급 중..." : "다시 발급" }}
            </button>
            <button
              type="button"
              class="ghost-button"
              :disabled="busyReceiptId === receipt.id"
              @click="openManualIssue(receipt)"
            >
              수동 발급 기록
            </button>
          </div>

          <form
            v-if="manualIssueReceiptId === receipt.id"
            class="manual-issue-form"
            @submit.prevent="submitManualIssue(receipt)"
          >
            <input
              v-model="manualApprovalNo"
              type="text"
              class="manual-issue-input"
              placeholder="승인번호 (예: 20241222-0001234)"
              maxlength="30"
              autocomplete="off"
              :disabled="busyReceiptId === receipt.id"
            />
            <button
              type="submit"
              class="primary-button"
              :disabled="busyReceiptId === receipt.id"
            >
              {{ busyReceiptId === receipt.id ? "저장 중..." : "발급 기록" }}
            </button>
            <button
              type="button"
              class="ghost-button"
              :disabled="busyReceiptId === receipt.id"
              @click="closeManualIssue"
            >
              취소
            </button>
          </form>
        </li>
      </ul>

      <p v-if="cashReceiptActionError" class="state-error">
        {{ cashReceiptActionError }}
      </p>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { hasPermission } from "@/lib/staffAuth.js";
import { resolvePublicOrigin } from "@/lib/seatQr";
import { subscribeTable } from "@/lib/supabase";
import {
  PAY_DISPLAY_IDLE_IMAGE_MAX_COUNT,
  cancelPrintJob,
  createTestPrintJob,
  deletePayDisplayIdleImage,
  deletePayDisplayIdleVideo,
  fetchPayDisplaySettings,
  fetchPrintJobs,
  getPayDisplayIdleImageUrl,
  getPayDisplayIdleVideoUrl,
  retryPrintJob,
  uploadPayDisplayIdleImage,
  uploadPayDisplayIdleVideo,
} from "@/lib/payDisplay";
import {
  fetchCashReceipts,
  manualIssueCashReceipt,
  retryCashReceipt,
} from "@/lib/cashReceipts";

const PAGE_TITLE = "혼자야 손님 결제 태블릿";
const PRINT_JOBS_POLL_MS = 15000;
const CASH_RECEIPTS_POLL_MS = 30000;
const CASH_RECEIPT_STATUS_CLASSES = {
  REQUESTED: "pending",
  ISSUED: "printed",
  FAILED: "failed",
};
const PRINT_JOB_STATUS_LABELS = {
  PENDING: "대기 중",
  PRINTING: "출력 중",
  PRINTED: "출력 완료",
  FAILED: "출력 실패",
  CANCELED: "취소됨",
};
const PRINT_JOB_STATUS_CLASSES = {
  PENDING: "pending",
  PRINTING: "printing",
  PRINTED: "printed",
  FAILED: "failed",
  CANCELED: "canceled",
};
const IDLE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IDLE_IMAGE_MAX_COUNT = PAY_DISPLAY_IDLE_IMAGE_MAX_COUNT;
const IDLE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const IDLE_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
const IDLE_VIDEO_MAX_COUNT = 12;
const IDLE_VIDEO_TYPES = ["video/mp4", "video/webm"];

const idleImageInput = ref(null);
const idleImages = ref([]);
const isLoadingIdleImage = ref(true);
const idleImagesBusy = ref(false);
const idleImageError = ref("");
const idleImageMessage = ref("");
const busyImageId = ref("");

const idleVideoInput = ref(null);
const idleVideos = ref([]);
const idleVideosBusy = ref(false);
const idleVideosError = ref("");
const idleVideosMessage = ref("");
const busyVideoId = ref("");

const printJobs = ref([]);
const isLoadingPrintJobs = ref(true);
const printJobsError = ref("");
const busyJobId = ref("");
const printActionError = ref("");
const isTestingPrint = ref(false);
const printTestMessage = ref("");

const cashReceipts = ref([]);
const cashReceiptProvider = ref({ name: "none", ready: false });
const isLoadingCashReceipts = ref(true);
const cashReceiptsError = ref("");
const busyReceiptId = ref("");
const cashReceiptActionError = ref("");
const cashReceiptMessage = ref("");
const manualIssueReceiptId = ref("");
const manualApprovalNo = ref("");

const canManage = computed(() => hasPermission("payment.manage"));
const payPageUrl = computed(() => `${resolvePublicOrigin()}/pay`);
const idleImageButtonLabel = computed(() => {
  if (idleImagesBusy.value) return "이미지 올리는 중...";
  return "이미지 추가";
});
const idleVideoButtonLabel = computed(() => {
  if (idleVideosBusy.value) return "영상 올리는 중...";
  return "영상 추가";
});

let previousTitle = "";
let printJobsUnsubscribe = null;
let skipPrintJobsStreamReload = true;
let cashReceiptsUnsubscribe = null;
let skipCashReceiptsStreamReload = true;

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

function formatFileSize(value) {
  const bytes = Number(value);

  if (!Number.isFinite(bytes) || bytes <= 0) return "-";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function idleImageKey(image, index = 0) {
  const id = String(image?.id || "").trim();

  if (id) return id;

  return `legacy-${image?.updatedAt || image?.name || index}`;
}

function isAllowedIdleImageFile(file) {
  const type = String(file?.type || "")
    .trim()
    .toLowerCase();

  if (type) return IDLE_IMAGE_TYPES.includes(type);

  const name = String(file?.name || "")
    .trim()
    .toLowerCase();

  return /\.(jpe?g|png|webp|gif)$/.test(name);
}

async function loadIdleImage({ silent = false } = {}) {
  if (!silent) {
    isLoadingIdleImage.value = true;
    idleImageError.value = "";
  }

  try {
    const settings = await fetchPayDisplaySettings();
    idleImages.value =
      settings.idleImages.length > 0
        ? settings.idleImages
        : settings.idleImage
        ? [settings.idleImage]
        : [];
    idleVideos.value = settings.idleVideos;
    idleImageError.value = "";
    idleVideosError.value = "";
  } catch (error) {
    console.error("대기 화면 설정 조회 실패:", error);

    if (!silent) {
      idleImages.value = [];
      idleVideos.value = [];
      idleImageError.value =
        error?.message || "대기 화면 설정을 불러오지 못했어요.";
      idleVideosError.value = idleImageError.value;
    }
  } finally {
    isLoadingIdleImage.value = false;
  }
}

function openIdleImagePicker() {
  if (
    !canManage.value ||
    idleImagesBusy.value ||
    idleImages.value.length >= IDLE_IMAGE_MAX_COUNT
  ) {
    return;
  }

  idleImageError.value = "";
  idleImageMessage.value = "";
  idleImageInput.value?.click();
}

async function handleIdleImageFileChange(event) {
  const input = event?.target || null;
  const files = Array.from(input?.files || []);

  if (input) input.value = "";
  if (!files.length || !canManage.value || idleImagesBusy.value) return;

  idleImageError.value = "";
  idleImageMessage.value = "";

  const remaining = IDLE_IMAGE_MAX_COUNT - idleImages.value.length;

  if (files.length > remaining) {
    idleImageError.value = `대기 화면 이미지는 최대 ${IDLE_IMAGE_MAX_COUNT}개까지 올릴 수 있어요.`;
    return;
  }

  for (const file of files) {
    if (file.size <= 0) {
      idleImageError.value = `${file.name || "이미지 파일"}이 비어 있어요.`;
      return;
    }

    if (file.size > IDLE_IMAGE_MAX_BYTES) {
      idleImageError.value = `${
        file.name || "이미지 파일"
      }: 이미지는 5MB 이하만 올릴 수 있어요.`;
      return;
    }

    if (!isAllowedIdleImageFile(file)) {
      idleImageError.value = `${
        file.name || "이미지 파일"
      }: JPG, PNG, WebP, GIF 이미지만 올릴 수 있어요.`;
      return;
    }
  }

  idleImagesBusy.value = true;
  const failures = [];
  let successCount = 0;

  try {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];

      idleImageMessage.value = `${index + 1}/${
        files.length
      } 이미지 올리는 중...`;

      try {
        const uploaded = await uploadPayDisplayIdleImage(file);

        if (uploaded.id) {
          idleImages.value = [
            ...idleImages.value.filter(
              (item) => Boolean(item.id) && item.id !== uploaded.id
            ),
            uploaded,
          ];
        } else {
          idleImages.value = [uploaded];
        }

        successCount += 1;
      } catch (error) {
        console.error("대기 화면 이미지 업로드 실패:", error);
        failures.push(
          `${file.name || "이미지 파일"}: ${
            error?.message || "이미지를 등록하지 못했어요."
          }`
        );
      }
    }

    idleImageMessage.value =
      successCount > 0
        ? `대기 화면 이미지 ${successCount}개를 등록했어요.`
        : "";
    idleImageError.value = failures.join(" / ");
  } finally {
    idleImagesBusy.value = false;
  }
}

async function removeIdleImage(image, index = 0) {
  if (!canManage.value || idleImagesBusy.value || busyImageId.value || !image) {
    return;
  }

  const key = idleImageKey(image, index);
  const label = image.name || "대기 화면 이미지";

  if (!window.confirm(`${label}을(를) 삭제할까요?`)) return;

  busyImageId.value = key;
  idleImageError.value = "";
  idleImageMessage.value = "";

  try {
    await deletePayDisplayIdleImage(image);
    idleImages.value = idleImages.value.filter((item) => item !== image);
    idleImageMessage.value = "대기 화면 이미지를 삭제했어요.";
  } catch (error) {
    console.error("대기 화면 이미지 삭제 실패:", error);
    idleImageError.value =
      error?.message || "대기 화면 이미지를 삭제하지 못했어요.";
  } finally {
    busyImageId.value = "";
  }
}

function openIdleVideoPicker() {
  if (
    !canManage.value ||
    idleVideosBusy.value ||
    idleVideos.value.length >= IDLE_VIDEO_MAX_COUNT
  ) {
    return;
  }

  idleVideosError.value = "";
  idleVideosMessage.value = "";
  idleVideoInput.value?.click();
}

function isAllowedIdleVideoFile(file) {
  const type = String(file?.type || "")
    .trim()
    .toLowerCase();

  if (type) return IDLE_VIDEO_TYPES.includes(type);

  const name = String(file?.name || "")
    .trim()
    .toLowerCase();

  return name.endsWith(".mp4") || name.endsWith(".webm");
}

async function handleIdleVideoFileChange(event) {
  const input = event?.target || null;
  const files = Array.from(input?.files || []);

  if (input) input.value = "";
  if (!files.length || !canManage.value || idleVideosBusy.value) return;

  idleVideosError.value = "";
  idleVideosMessage.value = "";

  const remaining = IDLE_VIDEO_MAX_COUNT - idleVideos.value.length;

  if (files.length > remaining) {
    idleVideosError.value = `대기 영상은 최대 ${IDLE_VIDEO_MAX_COUNT}개까지 올릴 수 있어요.`;
    return;
  }

  for (const file of files) {
    if (file.size <= 0) {
      idleVideosError.value = `${file.name || "영상 파일"}이 비어 있어요.`;
      return;
    }

    if (file.size > IDLE_VIDEO_MAX_BYTES) {
      idleVideosError.value = `${
        file.name || "영상 파일"
      }: 영상은 100MB 이하만 올릴 수 있어요.`;
      return;
    }

    if (!isAllowedIdleVideoFile(file)) {
      idleVideosError.value = `${
        file.name || "영상 파일"
      }: MP4 또는 WebM 영상만 올릴 수 있어요.`;
      return;
    }
  }

  idleVideosBusy.value = true;
  const failures = [];
  let successCount = 0;

  try {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];

      idleVideosMessage.value = `${index + 1}/${
        files.length
      } 영상 올리는 중...`;

      try {
        const uploaded = await uploadPayDisplayIdleVideo(file);
        idleVideos.value = [...idleVideos.value, uploaded];
        successCount += 1;
      } catch (error) {
        console.error("대기 화면 영상 업로드 실패:", error);
        failures.push(
          `${file.name || "영상 파일"}: ${
            error?.message || "영상을 등록하지 못했어요."
          }`
        );
      }
    }

    idleVideosMessage.value =
      successCount > 0 ? `대기 화면 영상 ${successCount}개를 등록했어요.` : "";
    idleVideosError.value = failures.join(" / ");
  } finally {
    idleVideosBusy.value = false;
  }
}

async function removeIdleVideo(video) {
  if (!canManage.value || busyVideoId.value || !video?.id) return;

  const label = video.name || "대기 화면 영상";

  if (!window.confirm(`${label}을(를) 삭제할까요?`)) return;

  busyVideoId.value = video.id;
  idleVideosError.value = "";
  idleVideosMessage.value = "";

  try {
    await deletePayDisplayIdleVideo(video.id);
    idleVideos.value = idleVideos.value.filter((item) => item.id !== video.id);
    idleVideosMessage.value = "대기 화면 영상을 삭제했어요.";
  } catch (error) {
    console.error("대기 화면 영상 삭제 실패:", error);
    idleVideosError.value =
      error?.message || "대기 화면 영상을 삭제하지 못했어요.";
  } finally {
    busyVideoId.value = "";
  }
}

function refreshAll() {
  loadIdleImage();
  loadPrintJobs();
  loadCashReceipts();
}

function formatAmount(value) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "-";

  return `${amount.toLocaleString("ko-KR")}원`;
}

function printJobTitle(job) {
  if (job?.kind === "TEST") return "테스트 출력";

  return `${job?.tableLabel || "테이블"} 영수증`;
}

function printJobStatusLabel(status) {
  return PRINT_JOB_STATUS_LABELS[status] || status || "-";
}

function printJobStatusClass(status) {
  return PRINT_JOB_STATUS_CLASSES[status] || "";
}

async function loadPrintJobs({ silent = false } = {}) {
  if (!silent) {
    isLoadingPrintJobs.value = true;
    printJobsError.value = "";
  }

  try {
    printJobs.value = await fetchPrintJobs();
    printJobsError.value = "";
  } catch (error) {
    console.error("영수증 출력 작업 조회 실패:", error);

    if (!silent) {
      printJobs.value = [];
      printJobsError.value =
        error?.message || "영수증 출력 작업을 불러오지 못했어요.";
    }
  } finally {
    isLoadingPrintJobs.value = false;
  }
}

async function retryJob(job) {
  if (!canManage.value || !job?.id || busyJobId.value) return;

  busyJobId.value = job.id;
  printActionError.value = "";
  printTestMessage.value = "";

  try {
    await retryPrintJob(job.id);
    await loadPrintJobs({ silent: true });
  } catch (error) {
    console.error("영수증 다시 출력 실패:", error);
    printActionError.value = error?.message || "다시 출력을 요청하지 못했어요.";
  } finally {
    busyJobId.value = "";
  }
}

async function cancelJob(job) {
  if (!canManage.value || !job?.id || busyJobId.value) return;

  if (!window.confirm("대기 중인 영수증 출력을 취소할까요?")) return;

  busyJobId.value = job.id;
  printActionError.value = "";
  printTestMessage.value = "";

  try {
    await cancelPrintJob(job.id);
    await loadPrintJobs({ silent: true });
  } catch (error) {
    console.error("영수증 출력 취소 실패:", error);
    printActionError.value = error?.message || "출력 작업을 취소하지 못했어요.";
  } finally {
    busyJobId.value = "";
  }
}

async function createTestPrint() {
  if (!canManage.value || isTestingPrint.value) return;

  isTestingPrint.value = true;
  printActionError.value = "";
  printTestMessage.value = "";

  try {
    await createTestPrintJob();
    printTestMessage.value =
      "테스트 출력을 요청했어요. 매장 프린터에서 영수증이 나오는지 확인해 주세요.";
    await loadPrintJobs({ silent: true });
  } catch (error) {
    console.error("영수증 테스트 출력 실패:", error);
    printActionError.value =
      error?.message || "테스트 출력을 요청하지 못했어요.";
  } finally {
    isTestingPrint.value = false;
  }
}

function cashReceiptTitle(receipt) {
  const tableNumber = String(receipt?.tableNumber || "").trim();
  const displayName = String(receipt?.displayName || "").trim();

  if (tableNumber) return `${tableNumber}번 테이블 현금영수증`;
  if (displayName) return `${displayName} 현금영수증`;
  return "현금영수증";
}

function cashReceiptStatusClass(status) {
  return CASH_RECEIPT_STATUS_CLASSES[status] || "";
}

async function loadCashReceipts({ silent = false } = {}) {
  if (!silent) {
    isLoadingCashReceipts.value = true;
    cashReceiptsError.value = "";
  }

  try {
    const { receipts, provider } = await fetchCashReceipts();
    cashReceipts.value = receipts;
    cashReceiptProvider.value = provider;
    cashReceiptsError.value = "";

    if (manualIssueReceiptId.value) {
      const openReceipt = receipts.find(
        (item) => item.id === manualIssueReceiptId.value
      );

      if (!openReceipt || openReceipt.status === "ISSUED") {
        closeManualIssue();
      }
    }
  } catch (error) {
    console.error("현금영수증 요청 조회 실패:", error);

    if (!silent) {
      cashReceipts.value = [];
      cashReceiptsError.value =
        error?.message || "현금영수증 요청을 불러오지 못했어요.";
    }
  } finally {
    isLoadingCashReceipts.value = false;
  }
}

function openManualIssue(receipt) {
  if (!canManage.value || !receipt?.id) return;

  if (manualIssueReceiptId.value === receipt.id) {
    closeManualIssue();
    return;
  }

  manualIssueReceiptId.value = receipt.id;
  manualApprovalNo.value = "";
  cashReceiptActionError.value = "";
  cashReceiptMessage.value = "";
}

function closeManualIssue() {
  manualIssueReceiptId.value = "";
  manualApprovalNo.value = "";
}

async function submitManualIssue(receipt) {
  if (!canManage.value || !receipt?.id || busyReceiptId.value) return;

  const approvalNo = String(manualApprovalNo.value || "").trim();

  if (approvalNo.length < 4) {
    cashReceiptActionError.value = "승인번호를 정확히 입력해 주세요.";
    return;
  }

  busyReceiptId.value = receipt.id;
  cashReceiptActionError.value = "";
  cashReceiptMessage.value = "";

  try {
    await manualIssueCashReceipt(receipt.id, approvalNo);
    cashReceiptMessage.value = "현금영수증 발급을 기록했어요.";
    closeManualIssue();
    await loadCashReceipts({ silent: true });
  } catch (error) {
    console.error("현금영수증 수동 발급 기록 실패:", error);
    cashReceiptActionError.value =
      error?.message || "현금영수증 발급을 기록하지 못했어요.";
  } finally {
    busyReceiptId.value = "";
  }
}

async function retryCashReceiptAction(receipt) {
  if (!canManage.value || !receipt?.id || busyReceiptId.value) return;

  busyReceiptId.value = receipt.id;
  cashReceiptActionError.value = "";
  cashReceiptMessage.value = "";

  try {
    const updated = await retryCashReceipt(receipt.id);

    if (updated?.status === "ISSUED") {
      cashReceiptMessage.value = "현금영수증을 발급했어요.";
    } else if (updated?.status === "FAILED") {
      cashReceiptActionError.value =
        updated.error || "현금영수증 발급에 실패했어요.";
    }

    await loadCashReceipts({ silent: true });
  } catch (error) {
    console.error("현금영수증 다시 발급 실패:", error);
    cashReceiptActionError.value =
      error?.message || "현금영수증을 다시 발급하지 못했어요.";
  } finally {
    busyReceiptId.value = "";
  }
}

onMounted(() => {
  previousTitle = document.title;
  document.title = PAGE_TITLE;
  loadIdleImage();
  loadPrintJobs();
  loadCashReceipts();

  printJobsUnsubscribe = subscribeTable(
    "print_jobs",
    () => {
      if (skipPrintJobsStreamReload) {
        skipPrintJobsStreamReload = false;
        return;
      }

      loadPrintJobs({ silent: true });
    },
    { pollMs: PRINT_JOBS_POLL_MS }
  );

  cashReceiptsUnsubscribe = subscribeTable(
    "payment_receipts",
    () => {
      if (skipCashReceiptsStreamReload) {
        skipCashReceiptsStreamReload = false;
        return;
      }

      loadCashReceipts({ silent: true });
    },
    { pollMs: CASH_RECEIPTS_POLL_MS }
  );
});

onBeforeUnmount(() => {
  document.title = previousTitle;

  if (printJobsUnsubscribe) {
    printJobsUnsubscribe();
    printJobsUnsubscribe = null;
  }

  if (cashReceiptsUnsubscribe) {
    cashReceiptsUnsubscribe();
    cashReceiptsUnsubscribe = null;
  }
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

.print-test-message {
  color: #86efac;
  font-weight: 700;
}

.panel-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.idle-image-file-input {
  display: none;
}

.idle-image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}

.idle-image-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.22);

  img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 10;
    border-radius: 10px;
    background: #0b0910;
    object-fit: contain;
  }
}

.idle-image-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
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
    overflow: hidden;
    font-size: 12px;
    line-height: 1.4;
    color: rgba(255, 255, 255, 0.82);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.idle-image-delete {
  align-self: flex-start;
}

.idle-video-file-input {
  display: none;
}

.idle-video-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}

.idle-video-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.22);

  video {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 10px;
    background: #000;
    object-fit: contain;
  }
}

.idle-video-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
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
    overflow: hidden;
    font-size: 12px;
    line-height: 1.4;
    color: rgba(255, 255, 255, 0.82);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.idle-video-delete {
  align-self: flex-start;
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

  &.pending {
    border-color: rgba(148, 163, 184, 0.4);
    background: rgba(148, 163, 184, 0.14);
    color: #e2e8f0;
  }

  &.printing {
    border-color: rgba(212, 175, 106, 0.5);
    background: rgba(212, 175, 106, 0.16);
    color: #f1d18f;
  }

  &.printed {
    border-color: rgba(74, 222, 128, 0.45);
    background: rgba(74, 222, 128, 0.12);
    color: #86efac;
  }

  &.failed {
    border-color: rgba(252, 165, 165, 0.4);
    background: rgba(252, 165, 165, 0.12);
    color: #fecaca;
  }

  &.canceled {
    border-color: rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.5);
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

.print-job-error dd {
  color: #fecaca;
}

.cash-receipt-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.manual-issue-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-basis: 100%;
}

.manual-issue-input {
  flex: 1 1 220px;
  min-width: 0;
  padding: 11px 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 14px;

  &::placeholder {
    color: rgba(255, 255, 255, 0.42);
  }

  &:focus {
    outline: none;
    border-color: #d4af6a;
  }

  &:disabled {
    opacity: 0.45;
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
