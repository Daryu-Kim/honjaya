<template>
  <div class="admin-seat-stats-view">
    <header class="stats-header">
      <div>
        <p class="eyebrow">ADMIN SEAT CHECK-IN</p>
        <h1>좌석 체크인 통계</h1>
        <p class="description">
          손님이 좌석 체크인에서 입력한 성별·나이대·프로필 항목을 기간별로
          확인할 수 있어요.
        </p>
      </div>
    </header>

    <section class="filter-section">
      <div class="filter-card">
        <div class="filter-row">
          <div class="filter-group">
            <label for="seat-stats-start">시작일</label>
            <input id="seat-stats-start" v-model="startDate" type="date" />
          </div>

          <div class="filter-group">
            <label for="seat-stats-end">종료일</label>
            <input id="seat-stats-end" v-model="endDate" type="date" />
          </div>

          <div class="filter-actions">
            <button type="button" class="preset-button" @click="setToday">
              오늘
            </button>
            <button type="button" class="preset-button" @click="setLast7Days">
              최근 7일
            </button>
            <button type="button" class="preset-button" @click="setThisMonth">
              이번달
            </button>
            <button
              type="button"
              class="preset-button refresh-button"
              :disabled="isLoading"
              @click="loadStats"
            >
              {{ isLoading ? "불러오는 중..." : "새로고침" }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <div v-if="errorMessage" class="state-box error-box">
      <p>{{ errorMessage }}</p>
      <button type="button" class="state-retry" @click="loadStats">
        다시 시도
      </button>
    </div>

    <div v-else-if="isLoading && !stats" class="state-box">
      좌석 체크인 통계를 불러오는 중이에요.
    </div>

    <template v-else-if="stats">
      <section class="summary-grid">
        <article class="summary-card">
          <span class="summary-label">총 체크인</span>
          <strong>{{ formatNumber(summary.totalCheckins) }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">좌석 정보 공개</span>
          <strong>{{ formatNumber(summary.publicCount) }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">비공개</span>
          <strong>{{ formatNumber(summary.privateCount) }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">MBTI 입력</span>
          <strong>{{ formatNumber(summary.mbtiCount) }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">TMI 작성</span>
          <strong>{{ formatNumber(summary.tmiCount) }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">선호 술 작성</span>
          <strong>{{ formatNumber(summary.preferredDrinkCount) }}건</strong>
        </article>
      </section>

      <p class="range-note">
        {{ stats.range.from }} ~ {{ stats.range.to }} 영업일 기준 · 프로필
        원본은 영업 종료 후 삭제되고 통계만 보관됩니다.
      </p>

      <section class="distribution-grid">
        <article
          v-for="card in distributionCards"
          :key="card.key"
          class="panel-card distribution-card"
          :class="{ wide: card.wide }"
        >
          <div class="panel-head">
            <h2>{{ card.title }}</h2>
            <p>{{ card.description }}</p>
          </div>

          <p v-if="!card.items.length" class="empty-inline">
            선택한 기간에 집계된 항목이 없어요.
          </p>

          <div v-else class="distribution-list">
            <div
              v-for="item in card.items"
              :key="item.value"
              class="distribution-row"
            >
              <div class="distribution-row-head">
                <span>{{ item.label }}</span>
                <strong>
                  {{ formatNumber(item.count) }}명
                  <em>{{ item.percent }}%</em>
                </strong>
              </div>
              <div class="distribution-bar" aria-hidden="true">
                <span :style="{ width: `${item.barPercent}%` }"></span>
              </div>
            </div>
          </div>
        </article>
      </section>

      <section class="daily-card panel-card">
        <div class="panel-head">
          <h2>일별 체크인</h2>
          <p>영업일별 체크인 수입니다.</p>
        </div>

        <p v-if="!dailyRows.length" class="empty-inline">
          선택한 기간에 체크인 기록이 없어요.
        </p>

        <div v-else class="daily-list">
          <div v-for="row in dailyRows" :key="row.date" class="daily-row">
            <span>{{ row.date }}</span>
            <div class="daily-bar" aria-hidden="true">
              <span :style="{ width: `${row.barPercent}%` }"></span>
            </div>
            <strong>{{ formatNumber(row.count) }}건</strong>
          </div>
        </div>
      </section>

      <section class="text-response-grid">
        <article class="panel-card">
          <div class="panel-head">
            <h2>TMI 응답</h2>
            <p>현재 영업일 기준으로 입력된 TMI 한 줄입니다.</p>
          </div>

          <p v-if="!tmiEntries.length" class="empty-inline">
            표시할 TMI 응답이 없어요.
          </p>

          <ul v-else class="text-response-list">
            <li v-for="entry in tmiEntries" :key="entry.key">
              <span class="entry-table">{{ entry.tableNumber }}번 자리</span>
              <p>{{ entry.tmi }}</p>
            </li>
          </ul>
        </article>

        <article class="panel-card">
          <div class="panel-head">
            <h2>선호 술 응답</h2>
            <p>현재 영업일 기준으로 입력된 선호 술입니다.</p>
          </div>

          <p v-if="!drinkEntries.length" class="empty-inline">
            표시할 선호 술 응답이 없어요.
          </p>

          <ul v-else class="text-response-list">
            <li v-for="entry in drinkEntries" :key="entry.key">
              <span class="entry-table">{{ entry.tableNumber }}번 자리</span>
              <p>{{ entry.preferredDrink }}</p>
            </li>
          </ul>
        </article>
      </section>

      <section class="panel-card">
        <div class="panel-head">
          <h2>최근 체크인 프로필</h2>
          <p>
            프로필 원본이 남아 있는 체크인만 표시됩니다. 지난 영업일 원본은
            삭제되고 위 통계에만 반영돼요.
          </p>
        </div>

        <p v-if="!recentProfiles.length" class="empty-inline">
          선택한 기간에 표시할 체크인 프로필이 없어요.
        </p>

        <div v-else class="profile-grid">
          <article
            v-for="profile in recentProfiles"
            :key="`${profile.tableNumber}-${profile.updatedAt}`"
            class="profile-card"
          >
            <div class="profile-head">
              <strong>{{ profile.tableNumber }}번 자리</strong>
              <span>{{ formatDateTime(profile.updatedAt) }}</span>
            </div>

            <div class="profile-tags">
              <span>{{ labelFor("gender", profile.gender) }}</span>
              <span>{{ labelFor("ageGroup", profile.ageGroup) }}</span>
              <span v-if="profile.mbti">{{ profile.mbti }}</span>
              <span v-if="profile.purpose">{{
                labelFor("purpose", profile.purpose)
              }}</span>
              <span v-if="profile.vibe">{{
                labelFor("vibe", profile.vibe)
              }}</span>
              <span class="visibility-tag">
                {{ profile.isPublic ? "좌석 공개" : "좌석 비공개" }}
              </span>
            </div>

            <p v-if="profile.tmi" class="profile-line">
              <span>TMI</span>{{ profile.tmi }}
            </p>
            <p v-if="profile.preferredDrink" class="profile-line">
              <span>선호 술</span>{{ profile.preferredDrink }}
            </p>
          </article>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";

import { apiGet } from "@/lib/api";
import {
  formatInputDate,
  getBusinessDate,
  getCurrentBusinessDateInput,
} from "@/lib/businessDay";

const LABELS = {
  gender: {
    MALE: "남성",
    FEMALE: "여성",
  },
  ageGroup: {
    "20s_early": "20대 초반",
    "20s_mid": "20대 중반",
    "20s_late": "20대 후반",
    "30s_early": "30대 초반",
    "30s_mid": "30대 중반",
    "30s_late": "30대 후반",
    "40plus": "40대+",
  },
  purpose: {
    chat: "편하게 대화하고 싶어요",
    meet_new: "새로운 사람 만나고 싶어요",
    talk_to_me: "말 걸어주시면 감사하겠습니다",
    quiet_drink: "조용히 마시고 싶어요",
    loud_today: "오늘은 좀 떠들고 싶어요",
    drinking_buddy: "술친구 찾는 중이에요",
    just_one: "일단 한잔하러 왔어요",
  },
  vibe: {
    quiet: "조용조용",
    calm: "차분함",
    calm_chat: "잔잔한 수다",
    moderately_lively: "적당히 활발함",
    high_energy: "텐션 높음",
    party_today: "오늘만큼은 파티",
    follow_mood: "분위기 따라가요",
  },
  visibility: {
    public: "좌석 정보 공개",
    private: "비공개",
  },
};

const startDate = ref("");
const endDate = ref("");
const stats = ref(null);
const isLoading = ref(false);
const errorMessage = ref("");

let requestToken = 0;

const summary = computed(() => {
  return (
    stats.value?.summary || {
      totalCheckins: 0,
      publicCount: 0,
      privateCount: 0,
      mbtiCount: 0,
      purposeCount: 0,
      vibeCount: 0,
      tmiCount: 0,
      preferredDrinkCount: 0,
    }
  );
});

function labelFor(group, value) {
  return LABELS[group]?.[value] || value || "-";
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("ko-KR");
}

function formatDateTime(value) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildItems(rows, labelGroup) {
  const list = Array.isArray(rows) ? rows : [];
  const baseTotal = list.reduce(
    (sum, item) => sum + Number(item.count || 0),
    0
  );
  const maxCount = Math.max(...list.map((item) => Number(item.count || 0)), 0);

  return list
    .filter((item) => Number(item.count || 0) > 0)
    .map((item) => {
      const count = Number(item.count || 0);

      return {
        value: String(item.value || ""),
        label:
          labelGroup === "table"
            ? `${item.value}번 자리`
            : labelFor(labelGroup, String(item.value || "")),
        count,
        percent: baseTotal ? Math.round((count / baseTotal) * 100) : 0,
        barPercent: maxCount
          ? Math.max(Math.round((count / maxCount) * 100), 4)
          : 0,
      };
    });
}

const distributionCards = computed(() => {
  if (!stats.value) return [];

  return [
    {
      key: "gender",
      title: "성별",
      description: "좌석 표시와 통계에 사용되는 필수 선택 항목입니다.",
      items: buildItems(stats.value.gender, "gender"),
    },
    {
      key: "ageGroup",
      title: "나이대",
      description: "필수 선택 항목입니다.",
      items: buildItems(stats.value.ageGroup, "ageGroup"),
    },
    {
      key: "visibility",
      title: "좌석 정보 공개 여부",
      description: "좌석 정보 공개를 선택한 비율입니다.",
      items: buildItems(stats.value.visibility, "visibility"),
    },
    {
      key: "tables",
      title: "자리별 체크인",
      description: "어느 자리에서 체크인했는지 집계합니다.",
      items: buildItems(stats.value.tables, "table"),
    },
    {
      key: "purpose",
      title: "오늘의 목적",
      description: "선택 항목 기준 응답 분포입니다.",
      items: buildItems(stats.value.purpose, "purpose"),
    },
    {
      key: "vibe",
      title: "선호 분위기",
      description: "선택 항목 기준 응답 분포입니다.",
      items: buildItems(stats.value.vibe, "vibe"),
    },
    {
      key: "mbti",
      title: "MBTI",
      description: "선택 항목 기준 응답 분포입니다.",
      items: buildItems(stats.value.mbti, "mbti"),
      wide: true,
    },
  ];
});

const dailyRows = computed(() => {
  const rows = Array.isArray(stats.value?.daily) ? stats.value.daily : [];
  const maxCount = Math.max(...rows.map((row) => Number(row.count || 0)), 0);

  return rows.map((row) => {
    const count = Number(row.count || 0);

    return {
      date: row.date,
      count,
      barPercent: maxCount
        ? Math.max(Math.round((count / maxCount) * 100), 4)
        : 0,
    };
  });
});

const recentProfiles = computed(() => {
  return Array.isArray(stats.value?.recentProfiles)
    ? stats.value.recentProfiles
    : [];
});

const tmiEntries = computed(() => {
  return recentProfiles.value
    .filter((profile) => profile.tmi)
    .map((profile) => ({
      key: `${profile.tableNumber}-${profile.updatedAt}-tmi`,
      tableNumber: profile.tableNumber,
      tmi: profile.tmi,
    }));
});

const drinkEntries = computed(() => {
  return recentProfiles.value
    .filter((profile) => profile.preferredDrink)
    .map((profile) => ({
      key: `${profile.tableNumber}-${profile.updatedAt}-drink`,
      tableNumber: profile.tableNumber,
      preferredDrink: profile.preferredDrink,
    }));
});

function setToday() {
  const value = getCurrentBusinessDateInput();
  startDate.value = value;
  endDate.value = value;
}

function setLast7Days() {
  const now = getBusinessDate();
  const start = new Date(now);
  start.setDate(now.getDate() - 6);

  startDate.value = formatInputDate(start);
  endDate.value = formatInputDate(now);
}

function setThisMonth() {
  const now = getBusinessDate();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);

  startDate.value = formatInputDate(start);
  endDate.value = formatInputDate(now);
}

async function loadStats() {
  if (!startDate.value || !endDate.value) return;

  if (startDate.value > endDate.value) {
    errorMessage.value = "시작일은 종료일보다 늦을 수 없어요.";
    return;
  }

  const token = ++requestToken;
  isLoading.value = true;
  errorMessage.value = "";

  try {
    const query = new URLSearchParams({
      from: startDate.value,
      to: endDate.value,
    });
    const data = await apiGet(`/api/admin/seat-checkins/stats?${query}`);

    if (token !== requestToken) return;
    stats.value = data || null;
  } catch (error) {
    if (token !== requestToken) return;

    console.error("좌석 체크인 통계 조회 실패:", error);
    errorMessage.value =
      error?.message || "좌석 체크인 통계를 불러오지 못했어요.";
  } finally {
    if (token === requestToken) {
      isLoading.value = false;
    }
  }
}

watch([startDate, endDate], () => {
  loadStats();
});

onMounted(() => {
  setLast7Days();
});
</script>

<style scoped lang="scss">
.admin-seat-stats-view {
  min-height: 100%;
  padding: 24px;
  color: #ffffff;
}

.stats-header {
  margin-bottom: 20px;

  .eyebrow {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.18em;
    color: rgba(255, 255, 255, 0.42);
  }

  h1 {
    margin: 0;
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.03em;
  }

  .description {
    margin: 8px 0 0;
    font-size: 13px;
    line-height: 1.55;
    color: rgba(255, 255, 255, 0.56);
  }
}

.filter-section {
  margin-bottom: 16px;
}

.filter-card,
.summary-card,
.panel-card {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 20px;
}

.filter-card {
  padding: 18px;
}

.filter-row {
  display: flex;
  align-items: flex-end;
  gap: 14px;
  flex-wrap: wrap;
}

.filter-group {
  display: grid;
  gap: 7px;

  label {
    font-size: 11px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.48);
  }

  input {
    height: 40px;
    padding: 0 12px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.06);
    color: #ffffff;
    font-size: 13px;
    color-scheme: dark;
  }
}

.filter-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-left: auto;
}

.preset-button {
  height: 40px;
  padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.82);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.13);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.refresh-button {
  border-color: rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

.state-box {
  padding: 28px 18px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.06);
  text-align: center;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.64);

  p {
    margin: 0;
  }
}

.error-box {
  background: rgba(252, 165, 165, 0.12);
  color: #fecaca;
}

.state-retry {
  margin-top: 10px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}

.summary-card {
  padding: 16px;
  display: grid;
  gap: 7px;
}

.summary-label {
  font-size: 11px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.5);
}

.summary-card strong {
  font-size: 21px;
  font-weight: 800;
  letter-spacing: -0.03em;
}

.range-note {
  margin: 12px 2px 16px;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.38);
}

.distribution-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.panel-card {
  padding: 20px;
}

.distribution-card.wide {
  grid-column: span 2;
}

.panel-head {
  margin-bottom: 14px;

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 800;
  }

  p {
    margin: 5px 0 0;
    font-size: 11px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.44);
  }
}

.distribution-list {
  display: grid;
  gap: 11px;
}

.distribution-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 5px;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.74);
  }

  strong {
    flex-shrink: 0;
    font-size: 12px;
    font-weight: 800;

    em {
      margin-left: 4px;
      font-style: normal;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.42);
    }
  }
}

.distribution-bar {
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #c4b5fd, #ffffff);
  }
}

.empty-inline {
  margin: 0;
  padding: 10px 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

.daily-card {
  margin-top: 16px;
}

.daily-list {
  display: grid;
  gap: 9px;
}

.daily-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 58px;
  align-items: center;
  gap: 10px;

  span {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.56);
  }

  strong {
    text-align: right;
    font-size: 12px;
    font-weight: 800;
  }
}

.daily-bar {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: rgba(255, 255, 255, 0.56);
  }
}

.text-response-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 16px;
}

.text-response-list {
  display: grid;
  gap: 9px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    padding: 11px 12px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.055);
  }

  p {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.78);
    word-break: break-word;
  }
}

.entry-table {
  font-size: 10px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.42);
}

.admin-seat-stats-view > .panel-card {
  margin-top: 16px;
}

.profile-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.profile-card {
  padding: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.055);
}

.profile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  strong {
    font-size: 13px;
    font-weight: 800;
  }

  span {
    font-size: 10px;
    color: rgba(255, 255, 255, 0.38);
  }
}

.profile-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 9px;

  span {
    padding: 4px 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.09);
    font-size: 10px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.72);
  }

  .visibility-tag {
    background: rgba(196, 181, 253, 0.14);
    color: #ddd6fe;
  }
}

.profile-line {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.68);
  word-break: break-word;

  span {
    margin-right: 6px;
    font-size: 10px;
    font-weight: 800;
    color: rgba(255, 255, 255, 0.38);
  }
}

@media (max-width: 1400px) {
  .summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .distribution-grid,
  .text-response-grid,
  .profile-grid {
    grid-template-columns: 1fr;
  }

  .distribution-card.wide {
    grid-column: span 1;
  }
}

@media (max-width: 720px) {
  .admin-seat-stats-view {
    padding: 16px;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .filter-actions {
    margin-left: 0;
  }

  .daily-row {
    grid-template-columns: 82px minmax(0, 1fr) 48px;
  }
}
</style>
