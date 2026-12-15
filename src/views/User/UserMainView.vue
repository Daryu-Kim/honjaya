<template>
  <div class="user-main-view">
    <div v-if="!isMobile" class="desktop-block">
      <div class="desktop-card">
        <p class="desktop-eyebrow">MOBILE ONLY</p>
        <h1>모바일로 이용해주세요</h1>
        <p>이 서비스는 모바일 환경에서 이용할 수 있어요.</p>
      </div>
    </div>

    <div v-else class="main-container">
      <header class="main-header">
        <div class="header-top">
          <div class="header-title">
            <p class="eyebrow">TABLE SERVICE</p>
            <h1>{{ tableText }}</h1>
          </div>
        </div>

        <div class="session-card">
          <div class="session-row">
            <span>표시명</span>
            <strong>{{ displayNameText }}</strong>
          </div>
          <div class="session-row">
            <span>내 닉네임</span>
            <div class="session-nickname">
              <strong>{{ guestNicknameText }}</strong>
              <button
                type="button"
                class="nickname-edit-button"
                @click="openNicknameEditor"
              >
                변경
              </button>
            </div>
          </div>
          <div class="session-row">
            <span>주문서 번호</span>
            <strong>{{ orderSheetIdText }}</strong>
          </div>
        </div>
      </header>

      <section v-if="quests.length > 0" class="quest-card">
        <button
          type="button"
          class="quest-card-head"
          :aria-expanded="questOpen"
          @click="questOpen = !questOpen"
        >
          <div class="quest-card-title">
            <p class="quest-eyebrow">TODAY'S QUEST</p>
            <strong>{{ questHeadline }}</strong>
            <p v-if="questRewardSummary" class="quest-reward-summary">
              {{ questRewardSummary }}
            </p>
          </div>
          <div class="quest-card-meta">
            <span class="quest-complete-count">
              {{ questSummary.completed }}/{{ questSummary.total }}
            </span>
            <span class="quest-toggle">{{
              questOpen ? "접기" : "펼치기"
            }}</span>
          </div>
        </button>

        <div class="quest-progress-track" aria-hidden="true">
          <span :style="{ width: `${questProgressPercent}%` }"></span>
        </div>

        <div v-if="questOpen" class="quest-list">
          <article
            v-for="quest in quests"
            :key="quest.id"
            class="quest-item"
            :class="`state-${String(quest.state || '').toLowerCase()}`"
          >
            <div class="quest-item-head">
              <strong>{{ quest.title }}</strong>
              <span class="quest-state">{{
                questStateLabel(quest.state)
              }}</span>
            </div>

            <p class="quest-reward">🎁 {{ quest.rewardText }}</p>

            <div v-if="quest.type === 'ORDER'" class="quest-condition">
              <div class="quest-condition-row">
                <span>{{ quest.conditionLabel || "주문 조건" }}</span>
                <strong>
                  {{ quest.progress?.count || 0 }}/{{
                    quest.progress?.target || 0
                  }}
                </strong>
              </div>
              <div class="quest-condition-track" aria-hidden="true">
                <span
                  :style="{ width: `${questProgressWidth(quest)}%` }"
                ></span>
              </div>
            </div>

            <p v-if="quest.state === 'PENDING'" class="quest-hint">
              직원이 보상을 준비하고 있어요. 잠시만 기다려 주세요.
            </p>
            <p
              v-else-if="quest.state === 'DELIVERED'"
              class="quest-hint is-done"
            >
              보상 지급이 완료됐어요. 즐거운 시간 보내세요!
            </p>
            <p
              v-else-if="quest.state === 'REJECTED'"
              class="quest-hint is-rejected"
            >
              {{
                quest.claim?.rejectReason
                  ? `사유: ${quest.claim.rejectReason}`
                  : "직원 확인이 필요했어요."
              }}
              다시 요청할 수 있어요.
            </p>
            <p v-else-if="quest.state === 'LOCKED'" class="quest-hint">
              조건을 채우면 [달성했어요] 버튼이 열려요.
            </p>
            <p
              v-else-if="quest.type === 'LINK' && !quest.linkUrl"
              class="quest-hint"
            >
              직원에게 이 화면을 보여주고 [달성했어요]를 눌러 주세요.
            </p>

            <div
              v-if="
                quest.state !== 'DELIVERED' &&
                quest.state !== 'PENDING' &&
                ((quest.type === 'LINK' && quest.linkUrl) ||
                  canClaimQuest(quest))
              "
              class="quest-actions"
            >
              <a
                v-if="quest.type === 'LINK' && quest.linkUrl"
                :href="quest.linkUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="quest-link-button"
                @click="handleQuestLinkOpen(quest)"
              >
                {{ quest.linkLabel || "링크 열기" }} ›
              </a>

              <button
                v-if="canClaimQuest(quest)"
                type="button"
                class="quest-claim-button"
                :disabled="claimingQuestId === quest.id"
                @click="handleClaimQuest(quest)"
              >
                {{
                  claimingQuestId === quest.id
                    ? "요청 중…"
                    : quest.state === "REJECTED"
                    ? "다시 요청하기"
                    : "달성했어요"
                }}
              </button>
            </div>
          </article>

          <p v-if="questError" class="quest-error">{{ questError }}</p>
        </div>
      </section>

      <section class="menu-section">
        <button type="button" class="menu-card" @click="goOrder">
          <div class="menu-icon">🛍️</div>
          <div class="menu-text">
            <strong>주문하기</strong>
            <p>메뉴를 보고 장바구니에 담을 수 있어요.</p>
          </div>
        </button>

        <button type="button" class="menu-card" @click="goOrderHistory">
          <div class="menu-icon">📋</div>
          <div class="menu-text">
            <strong>주문 내역</strong>
            <p>지금까지 주문한 모든 내역을 확인할 수 있어요.</p>
          </div>
        </button>
      </section>

      <section class="external-links-section">
        <a
          href="https://www.instagram.com/honjaya_daegu"
          target="_blank"
          rel="noopener noreferrer"
          class="external-link-button instagram"
        >
          <span class="link-icon">📸</span>
          <span class="link-text">인스타그램</span>
        </a>

        <a
          href="https://m.place.naver.com/my/checkin"
          target="_blank"
          rel="noopener noreferrer"
          class="external-link-button naver"
        >
          <span class="link-icon">⭐</span>
          <span class="link-text">리뷰 쓰러가기</span>
        </a>

        <a
          href="https://discord.gg/FhzvsApZgB"
          target="_blank"
          rel="noopener noreferrer"
          class="external-link-button discord"
        >
          <span class="link-icon">💬</span>
          <span class="link-text">디스코드 참여하기</span>
          <span class="link-description">
            가게 소식과 기존 이용자들과의 친목을 위한 공간이에요.
          </span>
        </a>
      </section>

      <div class="session-card" style="margin-top: 20px">
        <div class="session-row">
          <span>WIFI 이름</span>
          <strong>U+NetB1D9</strong>
        </div>
        <div class="session-row">
          <span>WIFI 비밀번호</span>
          <strong>6D99493BM*</strong>
        </div>
      </div>
    </div>

    <transition name="fade">
      <div
        v-if="isNicknameEditorOpen"
        class="nickname-editor-overlay"
        @click.self="closeNicknameEditor"
      >
        <div class="nickname-editor-card">
          <h3>내 닉네임 변경</h3>
          <p class="nickname-editor-description">
            주문 내역에 표시되는 이름이에요. 언제든 바꿀 수 있어요.
          </p>

          <input
            v-model="nicknameDraft"
            type="text"
            class="nickname-editor-input"
            placeholder="닉네임을 입력해주세요"
            autocomplete="off"
          />
          <p class="nickname-editor-helper">
            한글 8자, 영문·숫자 16자까지 입력할 수 있어요.
          </p>
          <p class="nickname-editor-notice">
            비속어나 불쾌감을 주는 닉네임은 안내 없이 강제로 변경될 수 있어요.
          </p>
          <p v-if="nicknameDraftError" class="nickname-editor-error">
            {{ nicknameDraftError }}
          </p>

          <div class="nickname-editor-actions">
            <button
              type="button"
              class="nickname-cancel-button"
              :disabled="isSavingNickname"
              @click="closeNicknameEditor"
            >
              취소
            </button>
            <button
              type="button"
              class="nickname-save-button"
              :disabled="isSavingNickname || Boolean(nicknameDraftError)"
              @click="saveNickname"
            >
              {{ isSavingNickname ? "저장 중..." : "저장" }}
            </button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { runGlobalBusy } from "@/lib/globalBusy";
import { loadGuestSession, updateGuestNickname } from "@/lib/guestAuth";
import { getTableNicknameErrorMessage } from "@/lib/orderSheet";
import {
  QUEST_STATE_LABELS,
  claimGuestQuest,
  fetchGuestQuests,
  openGuestQuestLink,
} from "@/lib/quests.js";

const router = useRouter();

const isMobile = ref(false);
const tableNumber = ref("");
const displayName = ref("");
const orderSheetId = ref("");
const guestNickname = ref("");
const isNicknameEditorOpen = ref(false);
const nicknameDraft = ref("");
const isSavingNickname = ref(false);

const quests = ref([]);
const questSummary = ref({ total: 0, completed: 0, pending: 0 });
const questOpen = ref(false);
const questError = ref("");
const claimingQuestId = ref("");

let questPollTimer = null;

const tableText = computed(() => {
  return tableNumber.value
    ? `${tableNumber.value}번 테이블`
    : "테이블 정보 없음";
});

const displayNameText = computed(() => {
  return displayName.value || "표시명 없음";
});

const orderSheetIdText = computed(() => {
  return orderSheetId.value || "주문서 없음";
});

const guestNicknameText = computed(() => {
  return guestNickname.value || "설정 안 함";
});

const nicknameDraftError = computed(() => {
  return isNicknameEditorOpen.value
    ? getTableNicknameErrorMessage(nicknameDraft.value)
    : "";
});

const questableCount = computed(
  () =>
    quests.value.filter(
      (quest) => quest.state === "AVAILABLE" || quest.state === "REJECTED"
    ).length
);

const questHeadline = computed(() => {
  if (questableCount.value > 0) {
    return `오늘의 퀘스트 ${questableCount.value}개 도전 가능`;
  }

  return `오늘의 퀘스트 ${quests.value.length}개`;
});

const questRewardSummary = computed(() => {
  const rewards = quests.value.map((quest) => quest.rewardText).filter(Boolean);

  if (rewards.length === 0) {
    return "";
  }

  return rewards.length > 1
    ? `보상 ${rewards[0]} 외 ${rewards.length - 1}개`
    : `보상 ${rewards[0]}`;
});

const questProgressPercent = computed(() => {
  const total = Number(questSummary.value.total) || 0;

  if (total <= 0) {
    return 0;
  }

  return Math.min(
    100,
    Math.round(((Number(questSummary.value.completed) || 0) / total) * 100)
  );
});

function detectMobile() {
  const ua = navigator.userAgent || navigator.vendor || window.opera;
  isMobile.value =
    /android|iphone|ipad|ipod|mobile|windows phone/i.test(ua) ||
    window.innerWidth <= 1024;
}

function loadEntryInfo() {
  try {
    const entryInfo = JSON.parse(
      sessionStorage.getItem("userEntryInfo") || "{}"
    );

    tableNumber.value = entryInfo.tableNumber || "";
    displayName.value = entryInfo.displayName || "";
    orderSheetId.value = entryInfo.orderSheetId || "";
    guestNickname.value = entryInfo.guestNickname || "";
  } catch (error) {
    tableNumber.value = "";
    displayName.value = "";
    orderSheetId.value = "";
    guestNickname.value = "";
  }
}

function persistGuestNickname(nickname) {
  try {
    const entryInfo = JSON.parse(
      sessionStorage.getItem("userEntryInfo") || "{}"
    );

    entryInfo.guestNickname = nickname || "";
    sessionStorage.setItem("userEntryInfo", JSON.stringify(entryInfo));
  } catch (error) {
    console.error("입장 정보 저장 실패:", error);
  }
}

function openNicknameEditor() {
  nicknameDraft.value = guestNickname.value;
  isNicknameEditorOpen.value = true;
}

function closeNicknameEditor() {
  if (isSavingNickname.value) return;

  isNicknameEditorOpen.value = false;
}

async function saveNickname() {
  if (isSavingNickname.value || nicknameDraftError.value) return;
  if (!orderSheetId.value) return;

  await runGlobalBusy(async () => {
    isSavingNickname.value = true;

    try {
      const session = await updateGuestNickname(nicknameDraft.value);
      const savedNickname = session?.nickname || nicknameDraft.value.trim();

      guestNickname.value = savedNickname;
      persistGuestNickname(savedNickname);
      isNicknameEditorOpen.value = false;
    } catch (error) {
      console.error("닉네임 저장 실패:", error);
      alert("닉네임 저장 중 문제가 발생했어요.");
    } finally {
      isSavingNickname.value = false;
    }
  }, "닉네임을 저장하는 중이에요.");
}

function goOrder() {
  router.push("/user/order");
}

function goOrderHistory() {
  router.push("/user/order-history");
}

function questStateLabel(state) {
  return QUEST_STATE_LABELS[state] || "";
}

function questProgressWidth(quest) {
  const target = Number(quest?.progress?.target) || 0;

  if (target <= 0) {
    return 0;
  }

  const count = Number(quest?.progress?.count) || 0;

  return Math.min(100, Math.round((count / target) * 100));
}

function canClaimQuest(quest) {
  return quest.state === "AVAILABLE" || quest.state === "REJECTED";
}

function syncQuestPolling() {
  const hasPending = quests.value.some((quest) => quest.state === "PENDING");

  if (hasPending && !questPollTimer) {
    // 직원이 지급 완료를 누르면 손님 화면도 자동으로 바뀌게 짧게 확인합니다.
    questPollTimer = setInterval(refreshQuestsOnFocus, 10000);
  } else if (!hasPending && questPollTimer) {
    clearInterval(questPollTimer);
    questPollTimer = null;
  }
}

async function loadQuests({ silent = false } = {}) {
  if (!orderSheetId.value) {
    return;
  }

  try {
    const result = await fetchGuestQuests();

    quests.value = Array.isArray(result?.quests) ? result.quests : [];
    questSummary.value = result?.summary || {
      total: quests.value.length,
      completed: 0,
      pending: 0,
    };
    questError.value = "";
  } catch (error) {
    if (error?.status === 401) {
      // 입장 세션이 만료되면 퀘스트 카드만 조용히 숨깁니다.
      quests.value = [];
      questSummary.value = { total: 0, completed: 0, pending: 0 };
    } else if (!silent) {
      questError.value = error?.message || "퀘스트를 불러오지 못했어요.";
    }
  } finally {
    syncQuestPolling();
  }
}

function refreshQuestsOnFocus() {
  if (document.visibilityState === "hidden") {
    return;
  }

  if (!orderSheetId.value) {
    return;
  }

  loadQuests({ silent: true });
}

async function handleQuestLinkOpen(quest) {
  if (!quest?.id || quest.type !== "LINK") {
    return;
  }

  try {
    await openGuestQuestLink(quest.id);
    quest.linkOpened = true;
  } catch (error) {
    console.error("퀘스트 링크 열람 기록 실패:", error);
  }
}

async function handleClaimQuest(quest) {
  if (!quest?.id || claimingQuestId.value) {
    return;
  }

  claimingQuestId.value = quest.id;
  questError.value = "";

  try {
    await claimGuestQuest(quest.id);
    await loadQuests({ silent: true });
  } catch (error) {
    // 이미 요청했거나 조건이 바뀐 경우 최신 상태를 다시 받아 맞춥니다.
    if (error?.status === 409 || error?.status === 400) {
      await loadQuests({ silent: true });
    }

    questError.value = error?.message || "퀘스트 요청을 보내지 못했어요.";
  } finally {
    claimingQuestId.value = "";
  }
}

onMounted(async () => {
  detectMobile();
  loadEntryInfo();

  // sessionStorage 가 비었으면(탭 재시작/폰 잠금 해제) 쿠키 세션으로 복구합니다.
  if (!orderSheetId.value || !guestNickname.value) {
    const session = await loadGuestSession({ force: true });
    loadEntryInfo();

    if (!session) {
      router.replace("/enter");
      return;
    }
  }

  if (!tableNumber.value || !displayName.value || !orderSheetId.value) {
    router.replace("/enter");
    return;
  }

  loadQuests();
  document.addEventListener("visibilitychange", refreshQuestsOnFocus);
  window.addEventListener("focus", refreshQuestsOnFocus);
});

onBeforeUnmount(() => {
  if (questPollTimer) {
    clearInterval(questPollTimer);
    questPollTimer = null;
  }

  document.removeEventListener("visibilitychange", refreshQuestsOnFocus);
  window.removeEventListener("focus", refreshQuestsOnFocus);
});
</script>

<style scoped lang="scss">
.user-main-view {
  min-height: 100dvh;
  background: linear-gradient(180deg, #0f172a 0%, #111827 100%);
  color: #ffffff;
}

.desktop-block {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.desktop-card {
  width: 100%;
  max-width: 420px;
  padding: 28px 24px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.08);
  text-align: center;

  .desktop-eyebrow {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.6);
  }

  h1 {
    margin: 0 0 12px;
    font-size: 28px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 15px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.76);
  }
}

.main-container {
  min-height: 100dvh;
  padding: 16px;
}

.main-header {
  margin-bottom: 18px;
}

.header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.header-title {
  .eyebrow {
    margin: 0 0 4px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.6);
  }

  h1 {
    margin: 0;
    font-size: 30px;
    font-weight: 800;
    line-height: 1.2;
  }
}

.session-card {
  padding: 16px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.08);
}

.session-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  &:not(:last-child) {
    margin-bottom: 10px;
  }

  span {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.65);
  }

  strong {
    font-size: 15px;
    font-weight: 800;
    text-align: right;
    word-break: break-all;
  }
}

.session-nickname {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.nickname-edit-button {
  flex-shrink: 0;
  padding: 6px 12px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.menu-section {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.menu-card {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 16px 14px;
  border: none;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  text-align: left;
  cursor: pointer;
}

.menu-icon {
  width: 50px;
  height: 50px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  flex-shrink: 0;
}

.menu-text {
  min-width: 0;

  strong {
    display: block;
    margin-bottom: 6px;
    font-size: 18px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
    color: rgba(255, 255, 255, 0.72);
    word-break: keep-all;
  }
}

.external-links-section {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 20px;
}

.external-link-button {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  border: none;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  text-decoration: none;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.12);
    transform: translateY(-2px);
  }

  &:active {
    transform: translateY(0);
  }
}

.link-icon {
  font-size: 24px;
  line-height: 1;
}

.link-text {
  font-size: 13px;
  font-weight: 800;
  text-align: center;
}

.external-link-button.discord {
  grid-column: 1 / -1;
  background: rgba(88, 101, 242, 0.18);

  &:hover {
    background: rgba(88, 101, 242, 0.3);
  }
}

.link-description {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.5;
  text-align: center;
  color: rgba(255, 255, 255, 0.72);
}

.nickname-editor-overlay,
.sheet-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(2, 6, 23, 0.72);
}

.nickname-editor-card,
.sheet-card {
  width: 100%;
  max-width: 420px;
  padding: 24px 20px;
  border-radius: 24px;
  background: #111827;
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.4);

  h3 {
    margin: 0 0 6px;
    font-size: 20px;
    font-weight: 800;
  }
}

.nickname-editor-description {
  margin: 0 0 16px;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.65);
}

.nickname-editor-input {
  width: 100%;
  height: 48px;
  padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.75);
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
  outline: none;

  &::placeholder {
    color: rgba(255, 255, 255, 0.4);
    font-weight: 500;
  }

  &:focus {
    border-color: rgba(255, 255, 255, 0.4);
  }
}

.nickname-editor-helper,
.sheet-helper {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.6);
}

.nickname-editor-notice {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(252, 211, 77, 0.85);
}

.nickname-editor-error {
  margin: 6px 0 0;
  font-size: 12px;
  font-weight: 700;
  color: #fca5a5;
}

.nickname-editor-actions,
.sheet-actions {
  display: flex;
  gap: 10px;
  margin-top: 18px;
}

.nickname-cancel-button,
.nickname-save-button,
.sheet-button {
  flex: 1;
  height: 48px;
  border: none;
  border-radius: 16px;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.nickname-cancel-button,
.sheet-button.is-ghost {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.nickname-save-button,
.sheet-button.is-primary {
  background: #ffffff;
  color: #111827;
}

.sheet-button.is-danger {
  background: rgba(248, 113, 113, 0.25);
  color: #fecaca;
}

.sheet-error {
  margin: 8px 0 0;
  font-size: 12px;
  font-weight: 700;
  color: #fca5a5;
}

.sheet-success {
  margin: 8px 0 0;
  font-size: 12px;
  font-weight: 700;
  color: #86efac;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.quest-card {
  margin-bottom: 18px;
  padding: 16px;
  border: 1px solid rgba(245, 213, 138, 0.22);
  border-radius: 20px;
  background: linear-gradient(
    160deg,
    rgba(245, 213, 138, 0.14) 0%,
    rgba(255, 255, 255, 0.06) 55%
  );
}

.quest-card-head {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.quest-card-title {
  min-width: 0;

  strong {
    display: block;
    margin-top: 2px;
    font-size: 18px;
    font-weight: 800;
    line-height: 1.3;
  }
}

.quest-eyebrow {
  margin: 0;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #f5d58a;
}

.quest-reward-summary {
  margin: 6px 0 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.78);
}

.quest-card-meta {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.quest-complete-count {
  font-size: 13px;
  font-weight: 800;
  color: #f5d58a;
}

.quest-toggle {
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.65);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.quest-progress-track,
.quest-condition-track {
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #f5d58a, #fbbf24);
    transition: width 0.3s ease;
  }
}

.quest-progress-track {
  height: 6px;
  margin-top: 12px;
}

.quest-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}

.quest-item {
  padding: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  background: rgba(15, 23, 42, 0.55);

  &.state-delivered {
    border-color: rgba(134, 239, 172, 0.35);
  }

  &.state-rejected {
    border-color: rgba(252, 165, 165, 0.3);
  }
}

.quest-item-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;

  strong {
    font-size: 15px;
    font-weight: 800;
    line-height: 1.35;
    word-break: break-word;
  }
}

.quest-state {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(245, 213, 138, 0.18);
  color: #f5d58a;
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
}

.state-delivered .quest-state {
  background: rgba(134, 239, 172, 0.18);
  color: #86efac;
}

.state-locked .quest-state {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.65);
}

.state-rejected .quest-state {
  background: rgba(252, 165, 165, 0.18);
  color: #fecaca;
}

.quest-reward {
  margin: 8px 0 0;
  font-size: 13px;
  font-weight: 700;
  color: #ffffff;
}

.quest-condition {
  margin-top: 12px;
}

.quest-condition-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.7);

  strong {
    color: #f5d58a;
    font-weight: 800;
  }
}

.quest-condition-track {
  height: 5px;
}

.quest-hint {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.65);

  &.is-done {
    color: #86efac;
  }

  &.is-rejected {
    color: #fecaca;
  }
}

.quest-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.quest-link-button,
.quest-claim-button {
  flex: 1 1 140px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 11px 14px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 800;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

.quest-link-button {
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.quest-claim-button {
  border: none;
  background: linear-gradient(135deg, #f5d58a, #fbbf24);
  color: #111827;

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

.quest-error {
  margin: 2px 0 0;
  font-size: 12px;
  font-weight: 700;
  color: #fca5a5;
}

@media (min-width: 768px) {
  .main-container {
    max-width: 560px;
    margin: 0 auto;
    padding-top: 20px;
  }
}
</style>
