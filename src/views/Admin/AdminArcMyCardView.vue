<template>
  <div class="admin-arc-my-card-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">ARC SAFETY</p>
        <h1>내 인사카드 열람 요청</h1>
        <p class="description">
          인사카드 전체는 ARC 대표(최윤희)만 봅니다. 필요한 항목만 골라 요청하면
          대표가 확인한 뒤 승인한 항목만 열립니다. 승인 전에는 어떤 값도 보이지
          않아요.
        </p>
      </div>
      <div class="header-actions">
        <router-link v-if="arcHomeVisible" to="/admin/arc" class="link-button"
          >응급안전 홈</router-link
        >
        <button type="button" class="link-button" @click="loadAll">
          새로고침
        </button>
      </div>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>
    <p v-if="okMessage" class="ok-box">{{ okMessage }}</p>

    <div v-if="isLoading" class="empty-box"><p>불러오는 중이에요…</p></div>

    <template v-else>
      <section v-if="!linked" class="panel">
        <div class="empty-box">
          <p>아직 내 인사카드가 연결되어 있지 않아요.</p>
          <p>ARC 대표(최윤희)에게 인사카드 연결을 먼저 요청해 주세요.</p>
        </div>
      </section>

      <template v-else>
        <section class="summary-grid">
          <article class="summary-card">
            <span class="summary-label">내 카드</span>
            <strong>{{ card.name || "이름 미등록" }}</strong>
          </article>
          <article class="summary-card">
            <span class="summary-label">승인된 항목</span>
            <strong>{{ approvedFields.length }}개</strong>
          </article>
          <article class="summary-card" :class="{ alert: pendingCount > 0 }">
            <span class="summary-label">승인 대기</span>
            <strong>{{ pendingCount }}건</strong>
          </article>
          <article class="summary-card">
            <span class="summary-label">요청 이력</span>
            <strong>{{ requests.length }}건</strong>
          </article>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2>승인된 항목</h2>
            <span class="dim">대표가 승인한 항목만 값이 보입니다.</span>
          </div>

          <p v-if="!healthReady" class="warn-box">
            승인된 값을 불러오지 못했어요. ARC 대표에게 확인을 요청해 주세요.
          </p>

          <div v-if="approvedFields.length === 0" class="empty-box">
            <p>아직 승인된 항목이 없어요.</p>
            <p>아래에서 필요한 항목을 골라 열람을 요청해 주세요.</p>
          </div>

          <div v-else class="approved-grid">
            <article
              v-for="field in approvedFields"
              :key="field.key"
              class="approved-item"
            >
              <p class="approved-section">{{ field.sectionTitle }}</p>
              <p class="approved-label">{{ field.label }}</p>
              <p class="approved-value" :class="{ empty: !field.value }">
                {{ field.value || "기록 없음" }}
              </p>
            </article>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2>열람 요청하기</h2>
            <span class="dim">선택 {{ selectedKeys.length }}개</span>
          </div>

          <p class="helper-text">
            요청해도 승인 전에는 값이 보이지 않고, 대표가 고른 항목만 열립니다.
            이미 승인되었거나 승인을 기다리는 항목은 선택할 수 없어요.
          </p>

          <div class="req-section-list">
            <details
              v-for="(section, index) in sections"
              :key="section.key"
              class="req-section"
            >
              <summary>
                <strong>{{ index + 1 }}. {{ section.title }}</strong>
                <small>{{ section.hint }}</small>
                <span class="req-count"
                  >{{ sectionSelected(section) }}/{{
                    section.fields.length
                  }}</span
                >
              </summary>
              <div class="req-fields">
                <label
                  v-for="field in section.fields"
                  :key="field.key"
                  class="check-item req-field"
                  :class="{ blocked: blockedKeySet.has(field.key) }"
                >
                  <input
                    type="checkbox"
                    :checked="selectedKeys.includes(field.key)"
                    :disabled="blockedKeySet.has(field.key)"
                    @change="toggleKey(field.key)"
                  />
                  <span>
                    {{ field.label }}
                    <em v-if="approvedKeySet.has(field.key)" class="req-tag ok"
                      >승인됨</em
                    >
                    <em
                      v-else-if="pendingKeySet.has(field.key)"
                      class="req-tag wait"
                      >승인 대기</em
                    >
                  </span>
                </label>
              </div>
            </details>
          </div>

          <label class="field">
            <span>요청 사유 (선택)</span>
            <textarea
              v-model.trim="reason"
              rows="2"
              maxlength="300"
              placeholder="예: 응급 상황 때 제 알레르기·복용약 정보를 바로 보여 주려고요"
            ></textarea>
          </label>

          <div class="form-actions">
            <button
              type="button"
              class="primary-button"
              :disabled="isSaving || selectedKeys.length === 0"
              @click="submitRequest"
            >
              {{
                isSaving
                  ? "보내는 중…"
                  : `선택한 ${selectedKeys.length}개 항목 승인 요청`
              }}
            </button>
            <button
              type="button"
              class="link-button"
              :disabled="selectedKeys.length === 0"
              @click="clearSelection"
            >
              선택 해제
            </button>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2>내 요청 이력</h2>
            <span class="dim">최근 요청부터 보여 줍니다.</span>
          </div>

          <p v-if="requests.length === 0" class="empty-box">
            아직 요청한 기록이 없어요.
          </p>

          <ul v-else class="req-history">
            <li v-for="item in requests" :key="item.id">
              <div class="history-head">
                <span class="status-badge" :class="statusTone(item.status)">{{
                  item.statusLabel
                }}</span>
                <span class="dim">{{ formatArcDateTime(item.createdAt) }}</span>
              </div>
              <p class="history-line">
                <span class="history-label">요청</span>
                <span
                  v-for="field in item.requestedFields"
                  :key="field.key"
                  class="key-chip"
                  >{{ field.label }}</span
                >
              </p>
              <p v-if="item.approvedFields.length" class="history-line">
                <span class="history-label">승인</span>
                <span
                  v-for="field in item.approvedFields"
                  :key="field.key"
                  class="key-chip ok"
                  >{{ field.label }}</span
                >
              </p>
              <p v-if="item.reason" class="history-note">
                요청 사유: {{ item.reason }}
              </p>
              <p v-if="item.decisionNote" class="history-note">
                대표 답변: {{ item.decisionNote }}
              </p>
              <p v-if="item.decidedAt" class="dim history-meta">
                {{ item.decidedBy || "ARC 대표" }} ·
                {{ formatArcDateTime(item.decidedAt) }}
              </p>
            </li>
          </ul>
        </section>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";

import {
  canAccessArc,
  fetchMyArcCard,
  formatArcDateTime,
  requestMyArcCardFields,
} from "@/lib/arc";
import { staffAuthState } from "@/lib/staffAuth";

const employee = computed(() => staffAuthState.employee ?? null);
const arcHomeVisible = computed(() => canAccessArc(employee.value));

const isLoading = ref(false);
const isSaving = ref(false);
const errorMessage = ref("");
const okMessage = ref("");

const linked = ref(false);
const card = ref({});
const healthReady = ref(true);
const approvedFields = ref([]);
const pendingKeys = ref([]);
const requests = ref([]);
const sections = ref([]);

const selectedKeys = ref([]);
const reason = ref("");

const approvedKeySet = computed(
  () => new Set(approvedFields.value.map((field) => field.key))
);
const pendingKeySet = computed(() => new Set(pendingKeys.value));
const blockedKeySet = computed(
  () =>
    new Set([
      ...approvedFields.value.map((field) => field.key),
      ...pendingKeys.value,
    ])
);
const pendingCount = computed(
  () => requests.value.filter((item) => item.status === "PENDING").length
);

function applyPayload(payload) {
  linked.value = Boolean(payload?.linked);
  card.value = payload?.card ?? {};
  healthReady.value = payload?.healthReady !== false;
  approvedFields.value = payload?.approvedFields ?? [];
  pendingKeys.value = payload?.pendingKeys ?? [];
  requests.value = payload?.requests ?? [];
  sections.value = payload?.catalog?.sections ?? [];

  // 이미 승인·대기 중인 항목은 선택에서 빼 둡니다.
  selectedKeys.value = selectedKeys.value.filter(
    (key) => !blockedKeySet.value.has(key)
  );
}

function sectionSelected(section) {
  return section.fields.filter((field) =>
    selectedKeys.value.includes(field.key)
  ).length;
}

function toggleKey(key) {
  if (blockedKeySet.value.has(key)) return;

  selectedKeys.value = selectedKeys.value.includes(key)
    ? selectedKeys.value.filter((item) => item !== key)
    : [...selectedKeys.value, key];
}

function clearSelection() {
  selectedKeys.value = [];
}

function statusTone(status) {
  if (status === "APPROVED") return "tone-ok";
  if (status === "PENDING") return "tone-wait";
  if (status === "REJECTED") return "tone-no";

  return "tone-off";
}

async function loadAll() {
  isLoading.value = true;
  errorMessage.value = "";
  okMessage.value = "";

  try {
    applyPayload(await fetchMyArcCard());
  } catch (error) {
    errorMessage.value = error?.message || "내 인사카드를 불러오지 못했어요.";
  } finally {
    isLoading.value = false;
  }
}

async function submitRequest() {
  if (selectedKeys.value.length === 0) return;

  isSaving.value = true;
  errorMessage.value = "";
  okMessage.value = "";

  try {
    const result = await requestMyArcCardFields({
      keys: selectedKeys.value,
      reason: reason.value,
    });
    const skipped = Number(result?.skipped ?? 0);

    clearSelection();
    reason.value = "";
    await loadAll();
    okMessage.value = skipped
      ? `열람을 요청했어요. (이미 승인·대기 중인 ${skipped}개 항목은 제외)`
      : "열람을 요청했어요. ARC 대표가 확인하면 이 화면에서 바로 보입니다.";
  } catch (error) {
    errorMessage.value = error?.message || "요청을 보내지 못했어요.";
  } finally {
    isSaving.value = false;
  }
}

onMounted(loadAll);
</script>

<style lang="scss" scoped>
@use "../../scss/_arc-ui" as *;

.admin-arc-my-card-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.summary-card strong {
  word-break: keep-all;
}

.approved-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}

.approved-item {
  padding: 14px 16px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
}

.approved-section {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: rgba(255, 255, 255, 0.5);
}

.approved-label {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 800;
  color: #ffffff;
}

.approved-value {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.6;
  color: #8ee6c8;
  white-space: pre-line;
  word-break: break-word;
}

.approved-value.empty {
  color: rgba(255, 255, 255, 0.4);
  font-weight: 600;
}

.req-section-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
  margin-bottom: 16px;
}

.req-section {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.05);
  overflow: hidden;
}

.req-section summary {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  cursor: pointer;
  list-style: none;
}

.req-section summary::-webkit-details-marker {
  display: none;
}

.req-section summary::before {
  content: "▸";
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
  transition: transform 0.15s ease;
}

.req-section[open] summary::before {
  transform: rotate(90deg);
}

.req-section summary strong {
  font-size: 14px;
  font-weight: 800;
  color: #ffffff;
}

.req-section summary small {
  flex: 1;
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.55);
}

.req-count {
  font-size: 12px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.6);
  white-space: nowrap;
}

.req-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px 16px;
  padding: 0 16px 14px;
}

.req-field.blocked {
  opacity: 0.55;
  cursor: not-allowed;
}

.req-tag {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-style: normal;
  font-weight: 800;
}

.req-tag.ok {
  background: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
}

.req-tag.wait {
  background: rgba(251, 191, 36, 0.2);
  color: #fcd34d;
}

.req-history {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.req-history > li {
  padding: 14px 16px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.05);
}

.history-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.status-badge.tone-ok {
  background: rgba(16, 185, 129, 0.22);
  color: #6ee7b7;
}

.status-badge.tone-wait {
  background: rgba(251, 191, 36, 0.22);
  color: #fcd34d;
}

.status-badge.tone-no {
  background: rgba(248, 113, 113, 0.22);
  color: #fca5a5;
}

.status-badge.tone-off {
  background: rgba(148, 163, 184, 0.22);
  color: #cbd5e1;
}

.history-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0 0 6px;
}

.history-label {
  font-size: 11px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.5);
}

.key-chip {
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 11px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.78);
}

.key-chip.ok {
  background: rgba(16, 185, 129, 0.18);
  color: #6ee7b7;
}

.history-note {
  margin: 0 0 4px;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.7);
  white-space: pre-line;
  word-break: break-word;
}

.history-meta {
  margin: 6px 0 0;
}

@media (max-width: 720px) {
  .req-section summary {
    flex-wrap: wrap;
  }

  .req-section summary small {
    flex: 1 0 100%;
    order: 3;
  }

  .form-actions {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
