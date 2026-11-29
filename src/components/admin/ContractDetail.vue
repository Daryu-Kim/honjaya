<template>
  <div class="contract-detail">
    <header class="detail-head">
      <div class="detail-title">
        <span class="status-chip" :class="statusClass">{{ statusLabel }}</span>
        <h3>{{ contract.contractNo }}</h3>
        <p class="detail-sub">
          {{ contract.employeeName }} ({{ contract.employeeLoginId }}) ·
          {{ formatContractType(contract.contractType) }} ·
          {{ formatPeriod(contract) }}
        </p>
      </div>

      <div class="detail-actions no-print">
        <button
          v-if="canManage && contract.status === 'DRAFT'"
          type="button"
          class="primary-button"
          :disabled="busy"
          @click="emit('send')"
        >
          직원에게 보내기
        </button>
        <button
          type="button"
          class="ghost-button"
          :disabled="busy"
          @click="emit('print')"
        >
          사본 출력
        </button>
        <button
          v-if="canCancel"
          type="button"
          class="danger-button"
          :disabled="busy"
          @click="cancelOpen = !cancelOpen"
        >
          계약 취소
        </button>
        <button type="button" class="ghost-button" @click="emit('close')">
          닫기
        </button>
      </div>
    </header>

    <p v-if="contract.status === 'CANCELLED'" class="banner is-warn">
      취소된 계약서예요. 사유: {{ contract.cancelReason || "—" }}
    </p>

    <!-- 직원 서명 -->
    <section v-if="contract.status === 'SENT' && canSign" class="sign-box">
      <h4>내용을 확인하고 서명해 주세요</h4>
      <p class="sign-help">
        아래 근로조건과 계약 조항을 끝까지 읽어 보세요. 서명하면 이 내용으로
        계약이 확정되고, 그 뒤로는 내용을 바꿀 수 없어요. 이해되지 않는 부분이
        있으면 서명 전에 사장이나 최윤희에게 먼저 물어봐 주세요.
      </p>

      <label class="sign-field">
        서명란에 쓸 이름
        <input
          v-model="signName"
          type="text"
          maxlength="60"
          :placeholder="signNameDefault || '이름을 입력해 주세요'"
        />
      </label>

      <label class="check">
        <input v-model="agree" type="checkbox" />
        위 근로조건과 계약 내용을 모두 읽고 확인했으며, 이에 동의합니다.
      </label>

      <div class="sign-actions">
        <button
          type="button"
          class="primary-button"
          :disabled="busy || !agree || !signName.trim()"
          @click="submitSign"
        >
          전자서명 하고 계약 완료
        </button>
        <span class="muted"> 서명 시각과 접속 정보가 함께 기록됩니다. </span>
      </div>
    </section>

    <p v-else-if="contract.status === 'SENT'" class="banner is-info">
      직원이 확인하고 서명하기를 기다리는 중이에요.
      {{
        contract.sentAt ? `보낸 시각 ${formatDateTime(contract.sentAt)}` : ""
      }}
    </p>

    <section v-if="contract.status === 'SIGNED'" class="signed-box">
      <h4>전자서명 완료</h4>
      <dl class="signed-list">
        <div>
          <dt>서명자</dt>
          <dd>{{ contract.signedName || "—" }}</dd>
        </div>
        <div>
          <dt>서명 시각</dt>
          <dd>{{ formatDateTime(contract.signedAt) }}</dd>
        </div>
        <div>
          <dt>본문 확인값</dt>
          <dd class="mono">
            {{ (contract.signedBodyHash || "").slice(0, 24) || "—" }}
          </dd>
        </div>
      </dl>
      <p class="muted">
        확인값은 서명 당시의 계약 내용을 요약한 값이에요. 이 값이 지금 화면의
        내용과 같으면 서명 후 내용이 바뀌지 않았다는 뜻입니다.
      </p>
    </section>

    <!-- 계약 취소 -->
    <section v-if="cancelOpen" class="cancel-box no-print">
      <h4>계약서를 취소할까요?</h4>
      <p class="muted">
        취소하면 직원은 더 이상 이 계약서에 서명할 수 없어요. 사유는 기록에
        남습니다.
      </p>
      <textarea
        v-model="cancelReason"
        rows="2"
        maxlength="300"
        placeholder="예) 근무 시간이 바뀌어 다시 작성합니다."
      />
      <div class="sign-actions">
        <button
          type="button"
          class="danger-button"
          :disabled="busy || !cancelReason.trim()"
          @click="submitCancel"
        >
          취소 확정
        </button>
        <button type="button" class="ghost-button" @click="cancelOpen = false">
          그만두기
        </button>
      </div>
    </section>

    <!-- 근로 조건 -->
    <section class="detail-section">
      <h4>근로 조건</h4>
      <table class="detail-table">
        <tbody>
          <tr v-for="row in summaryRows" :key="row.label">
            <th>{{ row.label }}</th>
            <td>{{ row.value }}</td>
          </tr>
          <tr>
            <th>휴게 시간</th>
            <td>
              {{ contract.breakMinutes ? `${contract.breakMinutes}분` : "—" }}
            </td>
          </tr>
          <tr>
            <th>주휴일</th>
            <td>{{ contract.weeklyHoliday || "—" }}</td>
          </tr>
          <tr>
            <th>임금 지급 방법</th>
            <td>{{ contract.payMethod || "—" }}</td>
          </tr>
          <tr>
            <th>사회보험</th>
            <td>{{ insuranceText }}</td>
          </tr>
          <tr v-if="contract.annualLeaveNote">
            <th>연차·휴가</th>
            <td class="pre-line">{{ contract.annualLeaveNote }}</td>
          </tr>
          <tr v-if="contract.probationNote">
            <th>수습 기간</th>
            <td class="pre-line">{{ contract.probationNote }}</td>
          </tr>
          <tr v-if="contract.specialTerms">
            <th>특약 사항</th>
            <td class="pre-line">{{ contract.specialTerms }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 조항 -->
    <section class="detail-section">
      <h4>계약 조항</h4>
      <div class="clause-box">
        <article v-for="clause in clauses" :key="clause.title">
          <h5>{{ clause.title }}</h5>
          <p v-for="(line, index) in clause.paragraphs" :key="index">
            {{ line }}
          </p>
        </article>
      </div>
    </section>

    <!-- 첨부 서류 -->
    <section class="detail-section">
      <h4>첨부 서류</h4>
      <p class="muted small-note">
        주민등록증·통장 사본처럼 신분과 계좌를 확인할 서류를 올려 주세요. 파일은
        서버에서 암호화해 보관하며, 한 파일당 5MB 까지 올릴 수 있어요.
      </p>

      <div v-if="!files.length" class="empty-box small">
        올린 서류가 없어요.
      </div>

      <ul v-else class="file-list">
        <li v-for="file in files" :key="file.id">
          <div class="file-info">
            <strong>{{ file.kindLabel }}</strong>
            <span>{{ file.fileName }}</span>
            <small class="muted">
              {{ formatFileSize(file.bytes) }} ·
              {{ formatDateTime(file.createdAt) }}
              <template v-if="file.uploadedByName">
                · {{ file.uploadedByName }}
              </template>
            </small>
            <small v-if="file.note" class="muted">{{ file.note }}</small>
          </div>

          <div class="file-actions no-print">
            <button
              type="button"
              class="ghost-button small"
              @click="emit('download-file', file)"
            >
              내려받기
            </button>
            <button
              v-if="canRemoveFile"
              type="button"
              class="ghost-button small is-danger"
              :disabled="busy"
              @click="emit('remove-file', file)"
            >
              삭제
            </button>
          </div>
        </li>
      </ul>

      <div v-if="canUpload" class="upload-box no-print">
        <div class="upload-fields">
          <label>
            서류 종류
            <select v-model="uploadKind">
              <option
                v-for="option in CONTRACT_FILE_KIND_OPTIONS"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>
          <label class="span-2">
            메모(선택)
            <input
              v-model="uploadNote"
              type="text"
              maxlength="200"
              placeholder="예) 2026년 1월 발급본"
            />
          </label>
        </div>

        <label class="file-picker">
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"
            :disabled="busy"
            @change="pickFile"
          />
          <span>파일 선택 (PDF·사진)</span>
        </label>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";

import {
  CONTRACT_FILE_KIND_OPTIONS,
  buildContractClauses,
  buildContractSummaryRows,
  formatContractType,
  formatDateTime,
  formatFileSize,
  formatPeriod,
} from "@/lib/contracts.js";

const props = defineProps({
  contract: { type: Object, required: true },
  canManage: { type: Boolean, default: false },
  canSign: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  signNameDefault: { type: String, default: "" },
});

const emit = defineEmits([
  "close",
  "sign",
  "send",
  "cancel",
  "print",
  "download-file",
  "remove-file",
  "upload-file",
]);

const signName = ref("");
const agree = ref(false);
const cancelOpen = ref(false);
const cancelReason = ref("");
const uploadKind = ref("ID_CARD");
const uploadNote = ref("");

const files = computed(() => props.contract?.files || []);
const clauses = computed(() => buildContractClauses(props.contract));
const summaryRows = computed(() => buildContractSummaryRows(props.contract));

const statusLabel = computed(() => props.contract?.statusLabel || "—");

const statusClass = computed(() => {
  const status = props.contract?.status;

  if (status === "SIGNED") return "is-approved";
  if (status === "SENT") return "is-pending";
  if (status === "CANCELLED") return "is-rejected";

  return "is-draft";
});

const canCancel = computed(
  () =>
    props.canManage &&
    (props.contract?.status === "DRAFT" || props.contract?.status === "SENT")
);

const canUpload = computed(
  () =>
    (props.canManage || props.canSign) &&
    props.contract?.status !== "SIGNED" &&
    props.contract?.status !== "CANCELLED"
);

const canRemoveFile = computed(
  () => props.canManage && props.contract?.status !== "SIGNED"
);

const insuranceText = computed(() => {
  const list = [
    props.contract?.insuranceEmployment ? "고용보험" : "",
    props.contract?.insuranceIndustrial ? "산재보험" : "",
    props.contract?.insuranceHealth ? "건강보험" : "",
    props.contract?.insurancePension ? "국민연금" : "",
  ].filter(Boolean);

  return list.length ? list.join(", ") : "해당 없음";
});

watch(
  () => props.contract?.id,
  () => {
    signName.value = props.signNameDefault || "";
    agree.value = false;
    cancelOpen.value = false;
    cancelReason.value = "";
    uploadKind.value = "ID_CARD";
    uploadNote.value = "";
  },
  { immediate: true }
);

function submitSign() {
  emit("sign", {
    signedName: signName.value.trim(),
    agree: agree.value === true,
  });
}

function submitCancel() {
  emit("cancel", cancelReason.value.trim());
}

function pickFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];

  if (!file) {
    return;
  }

  emit("upload-file", {
    file,
    kind: uploadKind.value,
    note: uploadNote.value.trim(),
  });

  uploadNote.value = "";
  input.value = "";
}
</script>

<style scoped lang="scss">
.contract-detail {
  display: grid;
  gap: 18px;
}

.detail-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.detail-title {
  h3 {
    margin: 6px 0 4px;
    font-size: 20px;
    font-weight: 800;
  }

  .detail-sub {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.62);
  }
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.status-chip {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;

  &.is-draft {
    background: rgba(148, 163, 184, 0.25);
    color: #e2e8f0;
  }

  &.is-pending {
    background: rgba(251, 191, 36, 0.2);
    color: #fcd34d;
  }

  &.is-approved {
    background: rgba(52, 211, 153, 0.2);
    color: #6ee7b7;
  }

  &.is-rejected {
    background: rgba(248, 113, 113, 0.2);
    color: #fecaca;
  }
}

.banner {
  margin: 0;
  padding: 12px 16px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.5;

  &.is-warn {
    background: rgba(248, 113, 113, 0.16);
    color: #fecaca;
  }

  &.is-info {
    background: rgba(56, 189, 248, 0.16);
    color: #bae6fd;
  }
}

.sign-box,
.cancel-box,
.signed-box {
  display: grid;
  gap: 10px;
  padding: 16px 18px;
  border-radius: 18px;
  background: rgba(99, 102, 241, 0.16);
  border: 1px solid rgba(99, 102, 241, 0.32);

  h4 {
    margin: 0;
    font-size: 15px;
    font-weight: 800;
  }

  .sign-help {
    margin: 0;
    font-size: 13px;
    line-height: 1.7;
    color: rgba(255, 255, 255, 0.78);
  }
}

.cancel-box {
  background: rgba(248, 113, 113, 0.12);
  border-color: rgba(248, 113, 113, 0.32);

  textarea {
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    font-size: 13px;
    font-family: inherit;
    resize: vertical;
  }
}

.signed-box {
  background: rgba(52, 211, 153, 0.12);
  border-color: rgba(52, 211, 153, 0.32);
}

.signed-list {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin: 0;

  dt {
    margin-bottom: 4px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.55);
  }

  dd {
    margin: 0;
    font-size: 13px;
    font-weight: 700;
  }
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.sign-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);

  input {
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    font-size: 14px;
    font-weight: 700;
  }
}

.check {
  display: inline-flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.82);

  input {
    margin-top: 3px;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
}

.sign-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.detail-section {
  display: grid;
  gap: 10px;

  h4 {
    margin: 0;
    font-size: 15px;
    font-weight: 800;
  }
}

.detail-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  th {
    width: 140px;
    padding: 8px 12px;
    text-align: left;
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.55);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    vertical-align: top;
  }

  td {
    padding: 8px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.88);
    line-height: 1.6;
  }

  tr:last-child th,
  tr:last-child td {
    border-bottom: none;
  }
}

.pre-line {
  white-space: pre-wrap;
}

.clause-box {
  display: grid;
  gap: 12px;
  max-height: 460px;
  overflow-y: auto;
  padding: 16px 18px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.05);

  article {
    display: grid;
    gap: 3px;
  }

  h5 {
    margin: 0;
    font-size: 13px;
    font-weight: 800;
    color: #c7d2fe;
  }

  p {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.75;
    color: rgba(255, 255, 255, 0.78);
    white-space: pre-wrap;
  }
}

.small-note {
  font-size: 12px;
  line-height: 1.6;
}

.empty-box {
  padding: 20px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  text-align: center;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.6);

  &.small {
    padding: 14px;
  }
}

.file-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.05);
  }
}

.file-info {
  display: grid;
  gap: 2px;
  font-size: 13px;

  strong {
    font-size: 12px;
    color: #a5b4fc;
  }

  small {
    font-size: 11px;
  }
}

.file-actions {
  display: flex;
  gap: 6px;
}

.upload-box {
  display: grid;
  gap: 10px;
  margin-top: 4px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px dashed rgba(255, 255, 255, 0.2);

  .upload-fields {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.6);
  }

  .span-2 {
    grid-column: span 2;
  }

  select,
  input[type="text"] {
    padding: 9px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    font-size: 13px;
    font-family: inherit;
  }
}

.file-picker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.7);

  input {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.7);
  }
}

.primary-button {
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  color: #06121f;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.ghost-button {
  height: 38px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;

  &.small {
    height: 32px;
    padding: 0 10px;
    font-size: 12px;
  }

  &.is-danger {
    border-color: rgba(248, 113, 113, 0.4);
    color: #fecaca;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.danger-button {
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #fb7185, #f97316);
  color: #1a0708;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.muted {
  color: rgba(255, 255, 255, 0.55);
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 720px) {
  .detail-table th {
    width: 110px;
  }

  .upload-box .upload-fields {
    grid-template-columns: 1fr;
  }

  .upload-box .span-2 {
    grid-column: 1 / -1;
  }
}
</style>
