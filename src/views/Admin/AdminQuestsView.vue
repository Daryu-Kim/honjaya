<template>
  <div class="admin-quests-view">
    <header class="page-header">
      <div>
        <p class="eyebrow">GUEST QUEST</p>
        <h1>퀘스트 관리</h1>
        <p class="description">
          손님 화면에 노출할 오늘의 퀘스트와 보상을 만들어요. 손님이
          [달성했어요]를 누르면 태블릿 “퀘스트” 탭에 확인 요청이 쌓이고, 직원이
          보상을 준 뒤 지급 완료 처리합니다.
        </p>
      </div>
      <div class="header-actions">
        <button type="button" class="link-button" @click="loadQuests">
          새로고침
        </button>
      </div>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>
    <p v-if="noticeMessage" class="notice-box">{{ noticeMessage }}</p>

    <section class="panel">
      <div class="panel-head">
        <h2>템플릿에서 담기</h2>
        <button
          type="button"
          class="mini-button"
          @click="templateOpen = !templateOpen"
        >
          {{ templateOpen ? "접기" : "펼치기" }}
        </button>
      </div>

      <div v-show="templateOpen" class="template-grid">
        <button
          v-for="template in QUEST_TEMPLATES"
          :key="template.key"
          type="button"
          class="template-card"
          :disabled="!canManage"
          @click="addFromTemplate(template)"
        >
          <span class="template-emoji" aria-hidden="true">{{
            template.emoji
          }}</span>
          <strong>{{ template.title }}</strong>
          <span class="template-reward">🎁 {{ template.rewardText }}</span>
          <small>{{ template.description }}</small>
        </button>
      </div>
    </section>

    <div class="toolbar">
      <span class="toolbar-count">퀘스트 {{ drafts.length }}개</span>
      <button
        type="button"
        class="primary-button"
        :disabled="!canManage"
        @click="addBlankQuest"
      >
        ＋ 직접 만들기
      </button>
    </div>

    <p v-if="!canManage" class="hint-box">
      지금 계정은 퀘스트 조회만 가능해요. 만들기·수정은 사장·매니저 권한이
      필요합니다.
    </p>

    <p v-if="loading" class="loading-text">불러오는 중…</p>

    <section v-else-if="drafts.length === 0" class="empty-panel">
      <p>
        아직 만든 퀘스트가 없어요. 위 템플릿에서 담거나 “직접 만들기”로 시작해
        보세요.
      </p>
    </section>

    <div v-else class="quest-list">
      <article
        v-for="draft in drafts"
        :key="draft.key"
        class="panel quest-card"
        :class="{
          unsaved: !draft.id,
          inactive: draft.isHidden || !draft.isActive,
        }"
      >
        <div class="quest-card-head">
          <div class="quest-badges">
            <span class="badge">{{ typeLabel(draft.type) }}</span>
            <span v-if="!draft.id" class="badge is-new">새 퀘스트</span>
            <span v-if="draft.isHidden" class="badge is-muted">히든</span>
            <span v-if="!draft.isActive" class="badge is-muted">비활성</span>
          </div>

          <div class="quest-card-actions">
            <span class="save-state">{{
              draft.saving ? "저장 중…" : draft.id ? "저장됨" : "저장 필요"
            }}</span>
            <button
              type="button"
              class="primary-button"
              :disabled="draft.saving || !canManage"
              @click="saveDraft(draft)"
            >
              {{ draft.id ? "저장" : "등록" }}
            </button>
            <button
              type="button"
              class="ghost-button danger"
              :disabled="draft.saving || !canManage"
              @click="removeDraft(draft)"
            >
              삭제
            </button>
          </div>
        </div>

        <p v-if="draft.error" class="card-error">{{ draft.error }}</p>

        <div class="field-row two">
          <label class="field">
            <span>퀘스트 제목</span>
            <input
              v-model="draft.title"
              type="text"
              maxlength="80"
              placeholder="예: 네이버 영수증 리뷰 남기기"
            />
          </label>
          <label class="field">
            <span>보상 내용</span>
            <input
              v-model="draft.rewardText"
              type="text"
              maxlength="80"
              placeholder="예: 리뷰할인 1잔 서비스"
            />
          </label>
        </div>

        <div class="field">
          <span>퀘스트 종류</span>
          <div class="type-toggle">
            <button
              v-for="option in QUEST_TYPES"
              :key="option.value"
              type="button"
              class="type-button"
              :class="{ active: draft.type === option.value }"
              @click="setDraftType(draft, option.value)"
            >
              <strong>{{ option.label }}</strong>
              <small>{{ option.description }}</small>
            </button>
          </div>
        </div>

        <template v-if="draft.type === 'LINK'">
          <div class="field">
            <span>링크 바로 받기</span>
            <div class="preset-row">
              <button
                v-for="preset in QUEST_LINK_PRESETS"
                :key="preset.value"
                type="button"
                class="preset-chip"
                :class="{
                  active:
                    draft.linkPreset === preset.value &&
                    draft.linkUrl === preset.url,
                }"
                @click="applyLinkPreset(draft, preset)"
              >
                {{ preset.label }}
              </button>
              <button
                type="button"
                class="preset-chip"
                :class="{ active: !draft.linkUrl }"
                @click="clearLinkPreset(draft)"
              >
                지우기
              </button>
            </div>
          </div>

          <div class="field-row two">
            <label class="field">
              <span>링크 주소 (https)</span>
              <input
                v-model.trim="draft.linkUrl"
                type="url"
                maxlength="500"
                placeholder="비워 두면 손님이 [달성했어요]로 직원 확인을 요청해요"
                @input="draft.linkPreset = ''"
              />
            </label>
            <label class="field">
              <span>링크 버튼 문구</span>
              <input
                v-model="draft.linkLabel"
                type="text"
                maxlength="40"
                placeholder="예: 네이버에서 리뷰 쓰기"
              />
            </label>
          </div>
        </template>

        <template v-else>
          <div class="field-row three">
            <label class="field">
              <span>조건 종류</span>
              <select v-model="draft.condition.kind">
                <option
                  v-for="kind in QUEST_CONDITION_KINDS"
                  :key="kind.value"
                  :value="kind.value"
                >
                  {{ kind.label }}
                </option>
              </select>
            </label>

            <label v-if="draft.condition.kind === 'product_qty'" class="field">
              <span>대상 상품</span>
              <select v-model="draft.condition.productId">
                <option value="">상품 선택</option>
                <option
                  v-for="product in selectableProducts"
                  :key="product.id"
                  :value="product.id"
                >
                  {{ product.productName }}
                </option>
              </select>
            </label>

            <label v-else class="field">
              <span>대상 카테고리</span>
              <select v-model="draft.condition.categoryId">
                <option value="">카테고리 선택</option>
                <option
                  v-for="category in selectableCategories"
                  :key="category.id"
                  :value="category.id"
                >
                  {{ category.name }}
                </option>
              </select>
            </label>

            <label class="field">
              <span>목표 수량 (1~100)</span>
              <input
                v-model.number="draft.condition.minCount"
                type="number"
                min="1"
                max="100"
              />
            </label>
          </div>

          <p class="condition-preview">
            손님 화면 조건:
            <strong>{{
              draftConditionText(draft) || "조건을 선택해 주세요"
            }}</strong>
          </p>
        </template>

        <div class="field-row three options-row">
          <label class="check-field">
            <input v-model="draft.isActive" type="checkbox" />
            <span>활성 (손님 화면에 노출)</span>
          </label>
          <label class="check-field">
            <input v-model="draft.isHidden" type="checkbox" />
            <span>히든 (손님 화면에서 숨김)</span>
          </label>
          <label class="field inline">
            <span>정렬 순서</span>
            <input
              v-model.number="draft.sortOrder"
              type="number"
              min="0"
              max="9999"
            />
          </label>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";

import {
  QUEST_CONDITION_KINDS,
  QUEST_LINK_PRESETS,
  QUEST_TYPES,
  createQuest,
  deleteQuest,
  describeQuestCondition,
  fetchQuests,
  updateQuest,
} from "@/lib/quests.js";
import { QUEST_TEMPLATES, resolveQuestTemplate } from "@/lib/questTemplates.js";
import { hasPermission } from "@/lib/staffAuth.js";
import { fetchList } from "@/lib/supabase.js";

let draftSeq = 0;

function nextDraftKey() {
  draftSeq += 1;

  return `draft-${draftSeq}`;
}

function normalizeCondition(type, condition) {
  if (type !== "ORDER") {
    return {
      kind: "category_qty",
      categoryId: "",
      productId: "",
      minCount: 1,
    };
  }

  const kind = QUEST_CONDITION_KINDS.some(
    (item) => item.value === condition?.kind
  )
    ? condition.kind
    : "category_qty";

  return {
    kind,
    categoryId: String(condition?.categoryId || ""),
    productId: String(condition?.productId || ""),
    minCount: Math.max(1, Number(condition?.minCount) || 1),
  };
}

function toDraft(quest = {}) {
  const type = quest.type === "ORDER" ? "ORDER" : "LINK";

  return {
    key: nextDraftKey(),
    id: quest.id || "",
    title: quest.title || "",
    rewardText: quest.rewardText || "",
    type,
    linkUrl: quest.linkUrl || "",
    linkLabel: quest.linkLabel || "",
    linkPreset: quest.linkPreset || "",
    condition: normalizeCondition(type, quest.condition),
    isHidden: Boolean(quest.isHidden),
    isActive: quest.isActive !== undefined ? Boolean(quest.isActive) : true,
    sortOrder: Number(quest.sortOrder) || 0,
    saving: false,
    error: "",
  };
}

const loading = ref(false);
const errorMessage = ref("");
const noticeMessage = ref("");
const templateOpen = ref(true);
const drafts = ref([]);
const categories = ref([]);
const products = ref([]);

let noticeTimer = null;

const canManage = computed(() => hasPermission("quest.manage"));

const selectableCategories = computed(() =>
  categories.value.filter((category) => category?.isActive !== false)
);

const selectableProducts = computed(() =>
  products.value.filter(
    (product) => product?.isActive !== false && !product?.deletedAt
  )
);

const categoryNameMap = computed(
  () => new Map(categories.value.map((item) => [String(item.id), item.name]))
);

const productNameMap = computed(
  () =>
    new Map(products.value.map((item) => [String(item.id), item.productName]))
);

function showNotice(message) {
  noticeMessage.value = message;

  if (noticeTimer) {
    clearTimeout(noticeTimer);
  }

  noticeTimer = setTimeout(() => {
    noticeMessage.value = "";
  }, 4000);
}

function typeLabel(value) {
  return QUEST_TYPES.find((item) => item.value === value)?.label || value;
}

function draftConditionText(draft) {
  const condition = draft.condition || {};

  if (condition.kind === "product_qty") {
    if (!condition.productId) return "";
  } else if (!condition.categoryId) {
    return "";
  }

  return describeQuestCondition(condition, {
    categories: categoryNameMap.value,
    products: productNameMap.value,
  });
}

function nextSortOrder() {
  const max = drafts.value.reduce(
    (acc, draft) => Math.max(acc, Number(draft.sortOrder) || 0),
    0
  );

  return Math.min(9999, max + 10);
}

function addBlankQuest() {
  if (!canManage.value) return;

  templateOpen.value = false;
  drafts.value.push({
    ...toDraft({ isActive: true, sortOrder: nextSortOrder() }),
  });
}

function addFromTemplate(template) {
  if (!canManage.value) return;

  const resolved = resolveQuestTemplate(template, {
    categories: selectableCategories.value,
    products: selectableProducts.value,
  });
  const draft = toDraft({
    ...resolved,
    sortOrder: nextSortOrder(),
  });

  drafts.value.push(draft);
  showNotice(
    `“${template.title}” 템플릿을 담았어요. 내용을 확인하고 등록해 주세요.`
  );
}

function setDraftType(draft, type) {
  if (draft.type === type) return;

  draft.type = type;

  if (type === "ORDER") {
    draft.condition = normalizeCondition("ORDER", draft.condition);
  }
}

function applyLinkPreset(draft, preset) {
  draft.linkUrl = preset.url;
  draft.linkLabel = preset.linkLabel;
  draft.linkPreset = preset.value;
}

function clearLinkPreset(draft) {
  draft.linkUrl = "";
  draft.linkLabel = "";
  draft.linkPreset = "";
}

function validateDraft(draft) {
  if (!String(draft.title || "").trim()) {
    return "퀘스트 제목을 입력해 주세요.";
  }

  if (!String(draft.rewardText || "").trim()) {
    return "보상 내용을 입력해 주세요.";
  }

  if (draft.type === "LINK") {
    const url = String(draft.linkUrl || "").trim();

    if (url && !/^https:\/\//i.test(url)) {
      return "링크는 https:// 주소만 넣을 수 있어요.";
    }

    return "";
  }

  const condition = draft.condition || {};

  if (condition.kind === "product_qty") {
    if (!condition.productId) return "조건에 넣을 상품을 선택해 주세요.";
  } else if (!condition.categoryId) {
    return "조건에 넣을 카테고리를 선택해 주세요.";
  }

  const minCount = Number(condition.minCount);

  if (!Number.isFinite(minCount) || minCount < 1 || minCount > 100) {
    return "목표 수량은 1~100 사이로 입력해 주세요.";
  }

  return "";
}

function buildPayload(draft) {
  const isOrder = draft.type === "ORDER";
  const condition = draft.condition || {};

  return {
    title: String(draft.title || "").trim(),
    rewardText: String(draft.rewardText || "").trim(),
    type: draft.type,
    linkUrl: isOrder ? "" : String(draft.linkUrl || "").trim(),
    linkLabel: isOrder ? "" : String(draft.linkLabel || "").trim(),
    linkPreset: isOrder ? "" : String(draft.linkPreset || ""),
    condition: isOrder
      ? {
          kind: condition.kind,
          minCount: Math.max(1, Math.floor(Number(condition.minCount) || 1)),
          ...(condition.kind === "product_qty"
            ? { productId: condition.productId || "" }
            : { categoryId: condition.categoryId || "" }),
        }
      : {},
    isHidden: Boolean(draft.isHidden),
    isActive: Boolean(draft.isActive),
    sortOrder: Math.max(0, Math.floor(Number(draft.sortOrder) || 0)),
  };
}

function applySavedQuest(draft, quest) {
  draft.id = quest.id || draft.id;
  draft.title = quest.title || "";
  draft.rewardText = quest.rewardText || "";
  draft.type = quest.type === "ORDER" ? "ORDER" : "LINK";
  draft.linkUrl = quest.linkUrl || "";
  draft.linkLabel = quest.linkLabel || "";
  draft.linkPreset = quest.linkPreset || "";
  draft.condition = normalizeCondition(draft.type, quest.condition);
  draft.isHidden = Boolean(quest.isHidden);
  draft.isActive = quest.isActive !== false;
  draft.sortOrder = Number(quest.sortOrder) || 0;
}

async function saveDraft(draft) {
  if (draft.saving) return;

  const validation = validateDraft(draft);

  if (validation) {
    draft.error = validation;
    return;
  }

  draft.error = "";
  draft.saving = true;

  try {
    const payload = buildPayload(draft);
    const isUpdate = Boolean(draft.id);
    const result = isUpdate
      ? await updateQuest(draft.id, payload)
      : await createQuest(payload);

    if (result?.quest) {
      applySavedQuest(draft, result.quest);
      showNotice(
        isUpdate
          ? `“${draft.title}” 퀘스트를 저장했어요.`
          : `“${draft.title}” 퀘스트를 등록했어요.`
      );
    }
  } catch (error) {
    draft.error = error?.message || "퀘스트를 저장하지 못했어요.";
  } finally {
    draft.saving = false;
  }
}

async function removeDraft(draft) {
  if (draft.saving) return;

  if (!draft.id) {
    const label = String(draft.title || "").trim();

    if (label && !window.confirm(`“${label}” 새 퀘스트 초안을 삭제할까요?`)) {
      return;
    }

    drafts.value = drafts.value.filter((item) => item.key !== draft.key);
    return;
  }

  const label = String(draft.title || "퀘스트").trim();

  if (
    !window.confirm(
      `“${label}” 퀘스트를 삭제할까요?\n손님 화면에서 바로 사라지고, 지난 확인 기록은 남아요.`
    )
  ) {
    return;
  }

  draft.saving = true;
  draft.error = "";

  try {
    await deleteQuest(draft.id);
    drafts.value = drafts.value.filter((item) => item.key !== draft.key);
    showNotice(`“${label}” 퀘스트를 삭제했어요.`);
  } catch (error) {
    draft.error = error?.message || "퀘스트를 삭제하지 못했어요.";
  } finally {
    draft.saving = false;
  }
}

async function loadQuests() {
  loading.value = true;
  errorMessage.value = "";

  try {
    const quests = await fetchQuests();

    drafts.value = quests.map((quest) => toDraft(quest));
  } catch (error) {
    errorMessage.value = error?.message || "퀘스트를 불러오지 못했어요.";
  } finally {
    loading.value = false;
  }
}

async function loadCatalog() {
  try {
    const [categoryList, productList] = await Promise.all([
      fetchList("categories", { order: ["sortOrder", "asc"] }),
      fetchList("products", { order: ["sortOrder", "asc"] }),
    ]);

    categories.value = categoryList;
    products.value = productList;
  } catch (error) {
    // 카테고리·상품을 못 불러와도 링크형 퀘스트 편집은 계속 가능해야 합니다.
    console.error("퀘스트 카탈로그 로드 실패:", error);
  }
}

onMounted(async () => {
  await Promise.all([loadQuests(), loadCatalog()]);
});
</script>

<style scoped>
.admin-quests-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.45);
}

.page-header h1 {
  margin: 0 0 4px;
  font-size: 22px;
  color: #f8fafc;
}

.description {
  margin: 0;
  max-width: 680px;
  font-size: 12.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.6);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.link-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 6px 12px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  text-decoration: none;
  cursor: pointer;
}

.error-box {
  margin: 0;
  border-radius: 10px;
  padding: 8px 12px;
  background: rgba(248, 113, 113, 0.16);
  color: #fca5a5;
  font-size: 12px;
}

.notice-box {
  margin: 0;
  border-radius: 10px;
  padding: 8px 12px;
  background: rgba(74, 222, 128, 0.14);
  color: #86efac;
  font-size: 12px;
}

.hint-box {
  margin: 0;
  border-radius: 10px;
  padding: 8px 12px;
  background: rgba(251, 191, 36, 0.12);
  color: #fcd34d;
  font-size: 12px;
}

.panel {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  padding: 14px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.panel-head h2 {
  margin: 0;
  font-size: 14px;
  color: #f8fafc;
}

.mini-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.85);
  font-size: 11.5px;
  cursor: pointer;
}

.template-grid {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
}

.template-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.04);
  color: #f8fafc;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.template-card:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(245, 213, 138, 0.45);
}

.template-card:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.template-emoji {
  font-size: 18px;
  line-height: 1;
}

.template-card strong {
  font-size: 12.5px;
  line-height: 1.4;
}

.template-reward {
  font-size: 11.5px;
  color: #f5d58a;
}

.template-card small {
  font-size: 10.5px;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.5);
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.toolbar-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}

.primary-button {
  border: 0;
  border-radius: 10px;
  padding: 7px 16px;
  background: linear-gradient(135deg, #f5d58a 0%, #c8953d 60%, #a9762b 100%);
  color: #1b1115;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.primary-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.loading-text {
  margin: 20px 0;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

.empty-panel {
  border: 1px dashed rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  padding: 28px;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

.empty-panel p {
  margin: 0;
}

.quest-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.quest-card.unsaved {
  border-color: rgba(245, 213, 138, 0.4);
}

.quest-card.inactive {
  opacity: 0.72;
}

.quest-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.quest-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.badge {
  border-radius: 999px;
  padding: 2px 9px;
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.8);
  font-size: 10.5px;
  font-weight: 700;
}

.badge.is-new {
  background: rgba(245, 213, 138, 0.2);
  color: #f5d58a;
}

.badge.is-muted {
  background: rgba(148, 163, 184, 0.18);
  color: #cbd5e1;
}

.quest-card-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.save-state {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
}

.ghost-button {
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 10px;
  padding: 6px 12px;
  background: transparent;
  color: rgba(255, 255, 255, 0.75);
  font-size: 12px;
  cursor: pointer;
}

.ghost-button.danger {
  color: #fca5a5;
  border-color: rgba(248, 113, 113, 0.35);
}

.ghost-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.card-error {
  margin: 0 0 10px;
  border-radius: 8px;
  padding: 6px 10px;
  background: rgba(248, 113, 113, 0.14);
  font-size: 11.5px;
  color: #f87171;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.field.inline {
  margin-bottom: 0;
}

.field input,
.field select,
.field textarea {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 9px;
  padding: 7px 10px;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-size: 12.5px;
  font-family: inherit;
}

.field input::placeholder,
.field textarea::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.field select option {
  background: #101a2c;
  color: #f8fafc;
}

.field-row {
  display: grid;
  gap: 8px;
}

.field-row.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.field-row.three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.type-toggle {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.type-button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.03);
  color: rgba(255, 255, 255, 0.75);
  text-align: left;
  cursor: pointer;
}

.type-button strong {
  font-size: 12px;
}

.type-button small {
  font-size: 10.5px;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.45);
}

.type-button.active {
  border-color: rgba(245, 213, 138, 0.55);
  background: rgba(245, 213, 138, 0.12);
  color: #f8fafc;
}

.type-button.active small {
  color: rgba(255, 255, 255, 0.65);
}

.preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.preset-chip {
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  padding: 5px 12px;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.78);
  font-size: 11.5px;
  cursor: pointer;
}

.preset-chip.active {
  border-color: rgba(245, 213, 138, 0.55);
  background: rgba(245, 213, 138, 0.16);
  color: #f5d58a;
  font-weight: 700;
}

.condition-preview {
  margin: 0 0 10px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.55);
}

.condition-preview strong {
  color: #f5d58a;
  font-weight: 700;
}

.options-row {
  align-items: end;
}

.check-field {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-bottom: 8px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.7);
  cursor: pointer;
}

.check-field input {
  accent-color: #c8953d;
}

@media (max-width: 860px) {
  .admin-quests-view {
    padding: 14px;
  }

  .field-row.two,
  .field-row.three {
    grid-template-columns: 1fr;
  }

  .type-toggle {
    grid-template-columns: 1fr;
  }

  .options-row {
    gap: 2px;
  }
}
</style>
