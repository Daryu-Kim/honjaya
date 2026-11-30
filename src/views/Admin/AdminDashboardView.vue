<template>
  <div class="admin-dashboard-view">
    <header class="dashboard-header">
      <div class="header-left">
        <p class="eyebrow">ADMIN DASHBOARD</p>
        <h1>운영 대시보드</h1>
        <p class="description">
          오늘 운영 현황과 주요 메뉴를 한눈에 확인할 수 있어요.
        </p>
      </div>

      <div class="header-right">
        <div class="today-chip">{{ currentDateText }}</div>
      </div>
    </header>

    <section v-if="canClock" class="clock-card">
      <div class="clock-main">
        <div class="clock-state">
          <span class="clock-badge" :class="clockBadgeClass">{{
            clockStateLabel
          }}</span>
          <strong class="clock-time">{{ clockTimeText }}</strong>
          <p class="clock-meta">{{ clockMetaText }}</p>
        </div>

        <div class="clock-actions">
          <button
            v-if="!isWorking"
            type="button"
            class="clock-button clock-in"
            :disabled="clockBusy"
            @click="submitClock('in')"
          >
            {{ clockBusy ? "위치 확인 중…" : "출근하기" }}
          </button>
          <button
            v-else
            type="button"
            class="clock-button clock-out"
            :disabled="clockBusy"
            @click="submitClock('out')"
          >
            {{ clockBusy ? "위치 확인 중…" : "퇴근하기" }}
          </button>
          <button type="button" class="clock-link" @click="goAttendance">
            근태 관리 열기
          </button>
        </div>
      </div>

      <p
        v-if="clockMessage"
        class="clock-message"
        :class="`is-${clockMessageTone}`"
      >
        {{ clockMessage }}
      </p>

      <div class="clock-stats">
        <span
          ><b>이번 주</b> {{ formatMinutes(attendanceSummary.weekMinutes) }} ·
          {{ attendanceSummary.weekDays }}일</span
        >
        <span
          ><b>이번 달</b> {{ formatMinutes(attendanceSummary.monthMinutes) }} ·
          {{ attendanceSummary.monthDays }}일</span
        >
      </div>

      <div v-if="attendanceColleagues.length" class="clock-colleagues">
        <span class="colleagues-title">오늘 출근 현황</span>
        <ul>
          <li v-for="row in attendanceColleagues" :key="row.employeeId">
            <span>{{ row.employeeName || "이름 없음" }}</span>
            <span class="colleague-time">
              <em v-if="isCarriedOver(row)" class="colleague-day">전일</em>
              {{ formatClockTime(row.clockInAt) }}
              <template v-if="row.clockOutAt">
                → {{ formatClockTime(row.clockOutAt) }}</template
              >
              <template v-else> · 근무 중</template>
            </span>
          </li>
        </ul>
      </div>

      <p class="clock-notice">
        출퇴근 버튼을 누른 순간 1회만 위치를 확인하며, 상시 추적하지 않습니다.
      </p>
    </section>

    <section class="summary-grid">
      <article class="summary-card">
        <span class="summary-label">오늘 주문</span>
        <strong>{{ todayOrderCount }}건</strong>
      </article>

      <article class="summary-card">
        <span class="summary-label">오늘 매출</span>
        <strong>{{ formatPrice(todaySalesAmount) }}원</strong>
      </article>

      <article class="summary-card">
        <span class="summary-label">이번주 매출</span>
        <strong>{{ formatPrice(thisWeekSalesAmount) }}원</strong>
      </article>

      <article class="summary-card">
        <span class="summary-label">이번달 매출</span>
        <strong>{{ formatPrice(thisMonthSalesAmount) }}원</strong>
      </article>
    </section>

    <section class="collab-grid">
      <article class="panel-card collab-card">
        <header class="collab-head">
          <div>
            <p class="eyebrow">TEAM CALENDAR</p>
            <h2>오늘 일정</h2>
          </div>
          <router-link to="/admin/chat/calendar" class="collab-link"
            >전체</router-link
          >
        </header>
        <ul v-if="todayEvents.length" class="collab-list">
          <li v-for="event in todayEvents" :key="event.id">
            <span class="collab-time">{{ eventTimeLabel(event) }}</span>
            <span class="collab-text">{{ event.title }}</span>
          </li>
        </ul>
        <p v-else class="collab-empty">오늘 일정이 없어요.</p>
      </article>

      <article class="panel-card collab-card">
        <header class="collab-head">
          <div>
            <p class="eyebrow">TO DO</p>
            <h2>내 할 일</h2>
          </div>
          <router-link to="/admin/chat/todos" class="collab-link"
            >전체</router-link
          >
        </header>
        <ul v-if="myTodos.length" class="collab-list">
          <li v-for="todo in myTodos" :key="todo.id">
            <span class="collab-text">{{ todo.title }}</span>
            <span class="collab-time" :class="{ overdue: isOverdueTodo(todo) }">
              {{ todoDueLabel(todo) }}
            </span>
          </li>
        </ul>
        <p v-else class="collab-empty">진행 중인 할 일이 없어요.</p>
      </article>

      <article class="panel-card collab-card">
        <header class="collab-head">
          <div>
            <p class="eyebrow">NOTICE</p>
            <h2>최신 공지</h2>
          </div>
          <router-link to="/admin/chat/board" class="collab-link"
            >전체</router-link
          >
        </header>
        <ul v-if="latestNotices.length" class="collab-list">
          <li v-for="post in latestNotices" :key="post.id">
            <span class="collab-text">{{ post.title }}</span>
            <span class="collab-time">{{ post.authorName }}</span>
          </li>
        </ul>
        <p v-else class="collab-empty">등록된 공지가 없어요.</p>
      </article>
    </section>

    <ChatNotifyCard v-if="canUseChat" class="dashboard-notify" />

    <section class="ratio-grid">
      <article
        v-for="chart in tagRatioCharts"
        :key="chart.key"
        class="panel-card ratio-card"
      >
        <div class="panel-head">
          <h2>{{ chart.title }}</h2>
          <p>{{ chart.description }}</p>
        </div>

        <div v-if="chart.total === 0" class="empty-box ratio-empty">
          <p>이번 달에 집계할 태그가 없어요.</p>
        </div>

        <div v-else class="ratio-body">
          <div
            class="pie-chart"
            :style="{ background: buildPieGradient(chart.items) }"
          >
            <span>{{ chart.total }}건</span>
          </div>

          <div class="ratio-list">
            <div
              v-for="item in chart.items"
              :key="item.label"
              class="ratio-row"
            >
              <span
                class="ratio-dot"
                :style="{ backgroundColor: item.color }"
              ></span>
              <span class="ratio-label">{{ item.label }}</span>
              <strong>{{ item.percent }}%</strong>
              <em>{{ item.count }}건</em>
            </div>
          </div>
        </div>
      </article>
    </section>

    <section class="dashboard-grid">
      <div class="left-column">
        <section class="panel-card quick-panel">
          <div class="panel-head">
            <h2>빠른 메뉴</h2>
            <p>자주 사용하는 관리 화면으로 바로 이동할 수 있어요.</p>
          </div>

          <div class="quick-grid">
            <button
              type="button"
              class="quick-button"
              @click="goPage('/admin/products')"
            >
              상품 관리
            </button>
            <button
              type="button"
              class="quick-button"
              @click="goPage('/admin/categories')"
            >
              카테고리 관리
            </button>
            <button
              type="button"
              class="quick-button"
              @click="goPage('/admin/sales')"
            >
              매출 통계
            </button>
            <button
              type="button"
              class="quick-button"
              @click="goPage('/admin/payments')"
            >
              결제 내역
            </button>
            <button
              type="button"
              class="quick-button"
              @click="goPage('/tablet')"
            >
              태블릿 운영판
            </button>
          </div>
        </section>

        <section class="panel-card">
          <div class="panel-head">
            <h2>최근 주문</h2>
            <p>가장 최근 주문 5건을 확인할 수 있어요.</p>
          </div>

          <div v-if="isLoadingOrders" class="empty-box">
            <p>주문 정보를 불러오는 중이에요.</p>
          </div>

          <div v-else-if="recentOrders.length === 0" class="empty-box">
            <p>오늘 주문이 없어요.</p>
          </div>

          <div v-else class="card-list">
            <article
              v-for="order in recentOrders"
              :key="order.id"
              class="mini-card"
            >
              <div class="mini-card-head">
                <div>
                  <strong>{{
                    order.displayName || `No.${order.tableNumber}`
                  }}</strong>
                  <p>{{ order.orderSheetId }}</p>
                </div>
                <span class="status-badge">
                  {{ convertOrderStatusText(order.status) }}
                </span>
              </div>

              <div class="mini-card-body">
                <p class="summary-text">
                  {{ buildOrderSummary(order.items || []) }}
                </p>
              </div>

              <div class="mini-card-foot">
                <span>{{ formatDateTime(order.createdAt) }}</span>
                <strong>{{ formatPrice(order.totalPrice || 0) }}원</strong>
              </div>
            </article>
          </div>
        </section>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import { fetchList, subscribeTable, toTime } from "@/lib/supabase";
import {
  getBusinessDate,
  getBusinessDayStart,
  getBusinessMonthStart,
  getBusinessWeekStart,
} from "@/lib/businessDay";
import { normalizeOrderSheetTags } from "@/lib/orderSheetTags";
import { hasPermission } from "@/lib/staffAuth.js";
import ChatNotifyCard from "@/components/chat/ChatNotifyCard.vue";
import { fetchCollabSummary } from "@/lib/collab.js";
import { formatTime } from "@/lib/chat.js";
import {
  clockInWithLocation,
  clockOutWithLocation,
  fetchMyAttendance,
  formatClockTime,
  formatMinutes,
  formatShortKoreanDate,
  isCarriedOver,
  readDeviceLocation,
} from "@/lib/attendance.js";

const router = useRouter();

const isLoadingOrders = ref(true);
const isLoadingOrderSheets = ref(true);

const orderList = ref([]);
const orderSheetList = ref([]);

let unsubscribeOrders = null;
let unsubscribeOrderSheets = null;
let clockTicker = null;

// --- P15 근태 카드 -------------------------------------------------------
const canClock = computed(() => hasPermission("attendance.self"));
const clockBusy = ref(false);
const clockMessage = ref("");
const clockMessageTone = ref("info");
const attendanceState = ref(null);
const nowTick = ref(Date.now());

const todayRecord = computed(() => attendanceState.value?.today || null);
const isWorking = computed(() =>
  Boolean(todayRecord.value && !todayRecord.value.clockOutAt)
);
const attendanceSummary = computed(
  () =>
    attendanceState.value?.summary || {
      weekMinutes: 0,
      weekDays: 0,
      monthMinutes: 0,
      monthDays: 0,
    }
);
const attendanceColleagues = computed(
  () => attendanceState.value?.colleagues || []
);

const clockStateLabel = computed(() => {
  if (!todayRecord.value) return "출근 전";
  if (isWorking.value) return "근무 중";

  return "퇴근 완료";
});

const clockBadgeClass = computed(() => {
  if (!todayRecord.value) return "is-idle";
  if (isWorking.value) return "is-working";

  return "is-done";
});

const clockTimeText = computed(() => {
  if (!todayRecord.value) {
    return formatClockTime(nowTick.value);
  }

  if (isWorking.value) {
    const startedAt = new Date(todayRecord.value.clockInAt).getTime();
    const minutes = Math.max(
      0,
      Math.floor((nowTick.value - startedAt) / 60000)
    );

    return formatMinutes(minutes);
  }

  return formatMinutes(todayRecord.value.workMinutes || 0);
});

const clockMetaText = computed(() => {
  const record = todayRecord.value;
  const settings = attendanceState.value?.store;

  if (!record) {
    return settings && settings.configured === false
      ? "매장 위치가 아직 설정되지 않아 위치 확인 없이 기록돼요."
      : "아직 출근 기록이 없어요.";
  }

  const parts = [
    isCarriedOver(record)
      ? `${formatShortKoreanDate(record.workDate)} 출근 ${formatClockTime(
          record.clockInAt
        )}`
      : `출근 ${formatClockTime(record.clockInAt)}`,
  ];

  if (record.clockOutAt) {
    parts.push(`퇴근 ${formatClockTime(record.clockOutAt)}`);
  }

  if (record.source === "ADMIN") {
    parts.push("사장·최윤희 대리 기록");
  }

  return parts.join(" · ");
});

async function loadAttendance() {
  if (!canClock.value) return;

  try {
    attendanceState.value = await fetchMyAttendance();
  } catch {
    // 근태 서버가 아직 준비되지 않았거나 세션이 없으면 카드를 비워 둡니다.
    attendanceState.value = null;
  }
}

async function submitClock(kind) {
  if (clockBusy.value) return;

  clockBusy.value = true;
  clockMessage.value = "";
  clockMessageTone.value = "info";

  try {
    const location = await readDeviceLocation();
    const payload =
      kind === "in"
        ? clockInWithLocation(location)
        : clockOutWithLocation(location);
    const result = await payload;
    const record = result?.record || null;
    const distance =
      kind === "in" ? record?.clockInDistanceM : record?.clockOutDistanceM;
    const configured = attendanceState.value?.store?.configured !== false;

    if (kind === "in") {
      clockMessage.value =
        configured && distance !== null && distance !== undefined
          ? `출근을 기록했어요. 매장에서 ${distance}m 떨어진 위치로 확인됐어요.`
          : "출근을 기록했어요.";
    } else {
      clockMessage.value =
        configured && distance !== null && distance !== undefined
          ? `퇴근을 기록했어요. 매장에서 ${distance}m 떨어진 위치로 확인됐어요.`
          : "퇴근을 기록했어요.";
    }

    clockMessageTone.value = "success";
  } catch (error) {
    clockMessage.value =
      error?.message ||
      "출퇴근을 기록하지 못했어요. 잠시 후 다시 시도해 주세요.";
    clockMessageTone.value = "error";
  } finally {
    clockBusy.value = false;
    await loadAttendance();
  }
}

function goAttendance() {
  router.push("/admin/attendance");
}

// --- P22 협업 카드 -------------------------------------------------------
const canUseChat = computed(() => hasPermission("chat.use"));
const collabSummary = ref({ events: [], todos: [], overdue: [], notices: [] });

const todayEvents = computed(() => collabSummary.value.events || []);
const myTodos = computed(() => (collabSummary.value.todos || []).slice(0, 5));
const latestNotices = computed(() => collabSummary.value.notices || []);
const overdueTodoIds = computed(
  () => new Set((collabSummary.value.overdue || []).map((todo) => todo.id))
);

function todayKey() {
  const now = getBusinessDate();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

function eventTimeLabel(event) {
  if (event.allDay) return "종일";

  return formatTime(event.startsAt) || "-";
}

function todoDueDateKey(todo) {
  return todo?.dueDate ? String(todo.dueDate).slice(0, 10) : "";
}

function isOverdueTodo(todo) {
  if (overdueTodoIds.value.has(todo.id)) return true;

  const due = todoDueDateKey(todo);

  return Boolean(due) && due < todayKey();
}

function todoDueLabel(todo) {
  const due = todoDueDateKey(todo);

  if (!due) return "기한 없음";
  if (due === todayKey()) return "오늘";

  return due.slice(5).replace("-", ".");
}

async function loadCollabSummary() {
  if (!canUseChat.value) return;

  try {
    collabSummary.value = await fetchCollabSummary();
  } catch (error) {
    console.error("협업 요약 조회 실패:", error);
  }
}

const currentDateText = computed(() => {
  const now = getBusinessDate();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
});

const todayOrderCount = computed(() => {
  const todayStart = getTodayStart();

  return orderList.value.filter((item) => {
    const date = convertToDate(item.createdAt);
    return date && date >= todayStart;
  }).length;
});

const todaySalesAmount = computed(() => {
  return getPaidSheetSalesAmount(getTodayStart());
});

const thisWeekSalesAmount = computed(() => {
  return getPaidSheetSalesAmount(getThisWeekStart());
});

const thisMonthSalesAmount = computed(() => {
  return getPaidSheetSalesAmount(getThisMonthStart());
});

const recentOrders = computed(() => {
  return orderList.value.slice(0, 5);
});

const thisMonthPaidSheets = computed(() => {
  const monthStart = getThisMonthStart();

  return orderSheetList.value.filter((sheet) => {
    if (sheet.paymentStatus !== "COMPLETED") return false;

    const paidDate = convertToDate(sheet.paidAt || sheet.updatedAt);
    return paidDate && paidDate >= monthStart;
  });
});

const tagRatioColors = ["#60a5fa", "#34d399", "#fbbf24", "#f87171", "#a78bfa"];

const tagRatioGroups = [
  {
    key: "visit-repeat",
    title: "이번 달 방문 반복",
    description: "첫방문, 재방문, 확인 필요 기준 비율입니다.",
    tags: ["첫방문", "재방문"],
    fallbackLabel: "확인 필요",
  },
  {
    key: "visit-source",
    title: "이번 달 방문 유입",
    description: "체험단, 워크인, 지인 태그 기준 비율입니다.",
    tags: ["릴스체험단", "클립체험단", "블로그체험단", "워크인", "지인"],
  },
];

const tagRatioCharts = computed(() => {
  return tagRatioGroups.map((group) => {
    const items = buildTagRatioItems(
      thisMonthPaidSheets.value,
      group.tags,
      group.fallbackLabel
    );
    const total = items.reduce((acc, item) => acc + item.count, 0);

    return {
      ...group,
      items,
      total,
    };
  });
});

function getTodayStart() {
  return getBusinessDayStart();
}

function getThisWeekStart() {
  return getBusinessWeekStart();
}

function getThisMonthStart() {
  return getBusinessMonthStart();
}

function getPaidSheetSalesAmount(startDate) {
  return orderSheetList.value.reduce((acc, sheet) => {
    if (sheet.paymentStatus !== "COMPLETED") return acc;

    const paidDate = convertToDate(sheet.paidAt || sheet.updatedAt);
    if (!paidDate || paidDate < startDate) return acc;

    return acc + Number(sheet.totalAmount || 0);
  }, 0);
}

function convertToDate(value) {
  if (!value) return null;

  const parsed = new Date(toTime(value));

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeTags(tags) {
  return normalizeOrderSheetTags(tags);
}

function buildTagRatioItems(sheets, tags, fallbackLabel = "") {
  const counts = new Map(tags.map((tag) => [tag, 0]));
  const labels = fallbackLabel ? [...tags, fallbackLabel] : tags;
  if (fallbackLabel) counts.set(fallbackLabel, 0);

  sheets.forEach((sheet) => {
    const sheetTags = normalizeTags(sheet.internalTags);
    const hasAnyGroupTag = tags.some((tag) => sheetTags.includes(tag));

    tags.forEach((tag) => {
      if (sheetTags.includes(tag)) {
        counts.set(tag, Number(counts.get(tag) || 0) + 1);
      }
    });

    if (fallbackLabel && !hasAnyGroupTag) {
      counts.set(fallbackLabel, Number(counts.get(fallbackLabel) || 0) + 1);
    }
  });

  const total = [...counts.values()].reduce((acc, count) => acc + count, 0);

  return labels.map((tag, index) => {
    const count = Number(counts.get(tag) || 0);

    return {
      label: tag,
      count,
      percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
      color: tagRatioColors[index % tagRatioColors.length],
    };
  });
}

function buildPieGradient(items) {
  let cursor = 0;
  const segments = items
    .filter((item) => item.count > 0)
    .map((item) => {
      const start = cursor;
      cursor += item.percent;
      return `${item.color} ${start}% ${cursor}%`;
    });

  return segments.length
    ? `conic-gradient(${segments.join(", ")})`
    : "rgba(255, 255, 255, 0.12)";
}

function formatDateTime(value) {
  const date = convertToDate(value);
  if (!date) return "";

  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function formatPrice(value) {
  return Number(value || 0).toLocaleString("ko-KR");
}

function convertOrderStatusText(status) {
  if (status === "REQUESTED") return "주문접수";
  if (status === "PREPARING") return "준비중";
  if (status === "SERVED") return "제공완료";
  if (status === "CANCELLED") return "취소";
  return status || "알 수 없음";
}

function buildOrderSummary(items) {
  if (!Array.isArray(items) || items.length === 0) return "주문 항목 없음";

  const preview = items.slice(0, 3).map((item) => {
    return `${item.productName} ${Number(item.quantity || 0)}개`;
  });

  if (items.length > 3) {
    preview.push(`외 ${items.length - 3}개`);
  }

  return preview.join(", ");
}

function goPage(path) {
  router.push(path);
}

function subscribeOrders() {
  const loadOrders = async () => {
    try {
      orderList.value = await fetchList("orders", {
        order: ["createdAt", "desc"],
        limit: 20,
      });
    } catch (error) {
      console.error("주문 조회 실패:", error);
    } finally {
      isLoadingOrders.value = false;
    }
  };

  unsubscribeOrders = subscribeTable("orders", loadOrders);
}

function subscribeOrderSheets() {
  const loadOrderSheets = async () => {
    try {
      orderSheetList.value = await fetchList("orderSheets", {
        order: ["updatedAt", "desc"],
      });
    } catch (error) {
      console.error("주문서 조회 실패:", error);
    } finally {
      isLoadingOrderSheets.value = false;
    }
  };

  unsubscribeOrderSheets = subscribeTable("orderSheets", loadOrderSheets);
}

onMounted(() => {
  subscribeOrders();
  subscribeOrderSheets();
  loadAttendance();
  loadCollabSummary();
  clockTicker = window.setInterval(() => {
    nowTick.value = Date.now();
  }, 30000);
});

onUnmounted(() => {
  if (unsubscribeOrders) unsubscribeOrders();
  if (unsubscribeOrderSheets) unsubscribeOrderSheets();
  if (clockTicker) window.clearInterval(clockTicker);
});
</script>

<style scoped lang="scss">
.admin-dashboard-view {
  min-height: 100%;
  padding: 24px;
  color: #fff;
}

.dashboard-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.header-left {
  .eyebrow {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.55);
  }

  h1 {
    margin: 0 0 8px;
    font-size: 34px;
    font-weight: 800;
  }

  .description {
    margin: 0;
    font-size: 14px;
    color: rgba(255, 255, 255, 0.72);
  }
}

.today-chip {
  min-width: 140px;
  height: 48px;
  padding: 0 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 800;
}

.clock-card {
  margin-bottom: 20px;
  padding: 20px;
  border-radius: 22px;
  background: linear-gradient(
    135deg,
    rgba(99, 102, 241, 0.22),
    rgba(255, 255, 255, 0.06)
  );
  border: 1px solid rgba(199, 210, 254, 0.22);
}

.clock-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
}

.clock-state {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.clock-badge {
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;

  &.is-idle {
    background: rgba(148, 163, 184, 0.22);
    color: #e2e8f0;
  }

  &.is-working {
    background: rgba(52, 211, 153, 0.22);
    color: #6ee7b7;
  }

  &.is-done {
    background: rgba(96, 165, 250, 0.22);
    color: #bfdbfe;
  }
}

.clock-time {
  font-size: 30px;
  font-weight: 800;
  line-height: 1.1;
}

.clock-meta {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.72);
}

.clock-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.clock-button {
  min-width: 132px;
  height: 52px;
  padding: 0 20px;
  border: 0;
  border-radius: 16px;
  font-size: 16px;
  font-weight: 800;
  color: #05131f;
  cursor: pointer;

  &.clock-in {
    background: linear-gradient(135deg, #34d399, #22d3ee);
  }

  &.clock-out {
    background: linear-gradient(135deg, #fbbf24, #fb7185);
  }

  &:disabled {
    cursor: progress;
    opacity: 0.65;
  }
}

.clock-link {
  height: 52px;
  padding: 0 16px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.clock-message {
  margin: 14px 0 0;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.5;

  &.is-success {
    background: rgba(52, 211, 153, 0.16);
    color: #a7f3d0;
  }

  &.is-error {
    background: rgba(248, 113, 113, 0.16);
    color: #fecaca;
  }

  &.is-info {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.8);
  }
}

.clock-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;

  span {
    padding: 8px 12px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.07);
    font-size: 13px;
    color: rgba(255, 255, 255, 0.82);
  }

  b {
    margin-right: 6px;
    color: rgba(255, 255, 255, 0.56);
    font-weight: 700;
  }
}

.clock-colleagues {
  margin-top: 14px;

  .colleagues-title {
    display: block;
    margin-bottom: 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: rgba(255, 255, 255, 0.55);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 6px;
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.06);
    font-size: 13px;
  }

  .colleague-time {
    color: rgba(255, 255, 255, 0.7);
  }

  .colleague-day {
    margin-right: 4px;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(252, 211, 77, 0.18);
    color: #fcd34d;
    font-size: 11px;
    font-style: normal;
    font-weight: 700;
  }
}

.clock-notice {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.5);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.summary-card,
.panel-card,
.mini-card,
.empty-box {
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
}

.summary-card {
  padding: 18px;

  .summary-label {
    display: block;
    margin-bottom: 10px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
  }

  strong {
    font-size: 26px;
    font-weight: 800;
  }
}

.ratio-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.ratio-card {
  min-height: 280px;
}

.ratio-body {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr);
  align-items: center;
  gap: 18px;
}

.pie-chart {
  width: 150px;
  aspect-ratio: 1;
  border-radius: 50%;
  display: grid;
  place-items: center;
  box-shadow: inset 0 0 0 16px rgba(17, 24, 39, 0.48);

  span {
    width: 82px;
    height: 82px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: rgba(17, 24, 39, 0.92);
    font-size: 15px;
    font-weight: 800;
  }
}

.ratio-list {
  display: grid;
  gap: 10px;
}

.ratio-row {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 8px;
  font-size: 13px;

  strong {
    font-size: 14px;
    font-weight: 800;
  }

  em {
    min-width: 34px;
    font-style: normal;
    color: rgba(255, 255, 255, 0.52);
    text-align: right;
  }
}

.ratio-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.ratio-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ratio-empty {
  min-height: 170px;
}

.dashboard-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
}

.left-column {
  display: grid;
  gap: 16px;
  align-content: start;
}

.panel-card {
  padding: 18px;
}

// --- P22 협업 카드 -------------------------------------------------------
.collab-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.collab-card {
  .collab-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;

    .eyebrow {
      margin: 0 0 4px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: rgba(255, 255, 255, 0.45);
    }

    h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 800;
    }
  }

  .collab-link {
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.62);
    text-decoration: none;

    &:hover {
      color: #fff;
    }
  }

  .collab-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;

    li {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      color: rgba(255, 255, 255, 0.88);
    }
  }

  .collab-time {
    flex: none;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.55);

    &.overdue {
      color: #fca5a5;
      font-weight: 700;
    }
  }

  .collab-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .collab-empty {
    margin: 0;
    font-size: 12.5px;
    color: rgba(255, 255, 255, 0.5);
  }
}

.dashboard-notify {
  display: block;
  margin-bottom: 20px;
}

.panel-head {
  margin-bottom: 14px;

  h2 {
    margin: 0 0 6px;
    font-size: 22px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.66);
  }
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.quick-button {
  height: 56px;
  border: none;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
}

.empty-box {
  min-height: 160px;
  display: flex;
  align-items: center;
  justify-content: center;

  p {
    margin: 0;
    font-size: 14px;
    color: rgba(255, 255, 255, 0.72);
  }
}

.card-list {
  display: grid;
  gap: 12px;
}

.mini-card {
  padding: 16px;
}

.mini-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;

  strong {
    display: block;
    margin-bottom: 4px;
    font-size: 16px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.58);
  }
}

.status-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 72px;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 11px;
  font-weight: 800;
}

.mini-card-body {
  margin-bottom: 10px;
}

.summary-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.8);
}

.mini-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  span {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.52);
  }

  strong {
    font-size: 14px;
    font-weight: 800;
  }
}

.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 260px;
}

@media (max-width: 1280px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .collab-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ratio-grid {
    grid-template-columns: 1fr;
  }

  .dashboard-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .collab-grid {
    grid-template-columns: 1fr;
  }

  .clock-main {
    flex-direction: column;
    align-items: stretch;
  }

  .clock-actions {
    flex-wrap: wrap;
  }

  .clock-button,
  .clock-link {
    flex: 1 1 140px;
  }

  .ratio-body {
    grid-template-columns: 1fr;
    justify-items: center;
  }

  .ratio-list {
    width: 100%;
  }
}
</style>
