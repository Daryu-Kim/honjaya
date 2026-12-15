// P23 — 손님 퀘스트 API·표시 도우미.
import { apiGet, apiPatch, apiPost, apiRequest } from "@/lib/api.js";

export const QUEST_TYPES = [
  {
    value: "LINK",
    label: "링크·수동 인증",
    description: "외부 링크를 열거나, 손님이 요청하면 직원이 직접 확인해요.",
  },
  {
    value: "ORDER",
    label: "주문 조건 달성",
    description: "오늘 주문한 수량이 조건을 채우면 손님이 신청할 수 있어요.",
  },
];

export const QUEST_CONDITION_KINDS = [
  { value: "category_qty", label: "카테고리 메뉴 수량" },
  { value: "category_distinct", label: "카테고리 다른 메뉴 종류" },
  { value: "product_qty", label: "특정 상품 수량" },
];

export const QUEST_LINK_PRESETS = [
  {
    value: "naver",
    label: "네이버 리뷰",
    url: "https://m.place.naver.com/my/checkin",
    linkLabel: "네이버에서 리뷰 쓰기",
  },
  {
    value: "instagram",
    label: "인스타그램",
    url: "https://www.instagram.com/honjaya_daegu",
    linkLabel: "인스타그램 열기",
  },
];

export const QUEST_STATE_LABELS = {
  AVAILABLE: "도전 가능",
  LOCKED: "조건 미달성",
  PENDING: "직원 확인 중",
  DELIVERED: "지급 완료",
  REJECTED: "다시 도전",
};

export const QUEST_CLAIM_STATUS_LABELS = {
  PENDING: "확인 대기",
  DELIVERED: "지급 완료",
  REJECTED: "거절",
};

export function findLinkPreset(value) {
  return QUEST_LINK_PRESETS.find((preset) => preset.value === value) || null;
}

export function conditionKindLabel(kind) {
  return (
    QUEST_CONDITION_KINDS.find((item) => item.value === kind)?.label ||
    "주문 조건"
  );
}

// 관리자 화면에서 조건 요약을 사람이 읽는 문장으로 만듭니다.
export function describeQuestCondition(condition = {}, names = {}) {
  const kind = String(condition.kind || "");
  const minCount = Math.max(1, Number(condition.minCount) || 1);
  const categories = names.categories || new Map();
  const products = names.products || new Map();

  if (kind === "category_distinct") {
    const name = categories.get(String(condition.categoryId || "")) || "메뉴";

    return `${name} ${minCount}종 주문`;
  }

  if (kind === "category_qty") {
    const name = categories.get(String(condition.categoryId || "")) || "메뉴";

    return `${name} ${minCount}개 주문`;
  }

  if (kind === "product_qty") {
    const name = products.get(String(condition.productId || "")) || "상품";

    return `${name} ${minCount}개 주문`;
  }

  return "";
}

export function formatQuestTime(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${hours}:${minutes}`;
}

export function formatQuestDateTime(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${formatQuestTime(
    value
  )}`;
}

function questPath(questId) {
  return encodeURIComponent(String(questId || ""));
}

// ── 손님 ────────────────────────────────────────────────────────────────────

export function fetchGuestQuests() {
  return apiGet("/api/guest/quests");
}

export function openGuestQuestLink(questId) {
  return apiPost(`/api/guest/quests/${questPath(questId)}/link-open`, {});
}

export function claimGuestQuest(questId) {
  return apiPost(`/api/guest/quests/${questPath(questId)}/claim`, {});
}

// ── 관리자 ──────────────────────────────────────────────────────────────────

export async function fetchQuests() {
  const result = await apiGet("/api/quests");

  return Array.isArray(result?.quests) ? result.quests : [];
}

export function createQuest(payload) {
  return apiPost("/api/quests", payload);
}

export function updateQuest(questId, payload) {
  return apiPatch(`/api/quests/${questPath(questId)}`, payload);
}

export function deleteQuest(questId) {
  return apiRequest(`/api/quests/${questPath(questId)}`, {
    method: "DELETE",
  });
}

// ── 직원 (태블릿 확인 요청) ──────────────────────────────────────────────────

export function fetchQuestClaims({ date = "", status = "" } = {}) {
  const query = new URLSearchParams();

  if (date) query.set("date", date);
  if (status) query.set("status", status);

  const suffix = query.toString() ? `?${query.toString()}` : "";

  return apiGet(`/api/quests/claims${suffix}`);
}

export function deliverQuestClaim(claimId) {
  return apiPost(`/api/quests/claims/${questPath(claimId)}/deliver`, {});
}

export function rejectQuestClaim(claimId, reason = "") {
  return apiPost(`/api/quests/claims/${questPath(claimId)}/reject`, {
    reason,
  });
}
