<template>
  <div class="admin-chat-calendar-view">
    <header class="page-header">
      <div>
        <p class="eyebrow">TEAM CALENDAR</p>
        <h1>팀 캘린더</h1>
        <p class="description">
          매장 일정·교육·정기 점검처럼 직원 모두가 알아야 할 일정을 공유합니다.
          참석 여부를 표시하면 서버가 시작 전에 알림을 보내 드려요.
        </p>
      </div>
      <div class="header-actions">
        <router-link to="/admin/chat" class="link-button"
          >사내 메신저</router-link
        >
        <button type="button" class="link-button" @click="loadEvents">
          새로고침
        </button>
        <button
          v-if="canManage"
          type="button"
          class="primary-button"
          @click="openForm()"
        >
          일정 등록
        </button>
      </div>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>

    <section class="calendar-panel">
      <header class="calendar-head">
        <button type="button" class="month-button" @click="shiftMonth(-1)">
          ‹
        </button>
        <h2>{{ monthLabel }}</h2>
        <button type="button" class="month-button" @click="shiftMonth(1)">
          ›
        </button>
        <button type="button" class="today-button" @click="goToday">
          오늘
        </button>
      </header>

      <div class="weekday-row">
        <span
          v-for="label in WEEKDAYS"
          :key="label"
          :class="{ sunday: label === '일' }"
        >
          {{ label }}
        </span>
      </div>

      <div class="month-grid">
        <div
          v-for="cell in cells"
          :key="cell.key"
          class="day-cell"
          :class="{
            muted: !cell.inMonth,
            today: cell.isToday,
            sunday: cell.weekday === 0,
          }"
        >
          <button
            type="button"
            class="day-number"
            :title="canManage ? '이 날짜로 일정 등록' : ''"
            @click="onDayClick(cell)"
          >
            {{ cell.day }}
          </button>

          <button
            v-for="event in cell.events"
            :key="event.id"
            type="button"
            class="event-chip"
            :style="{ borderLeftColor: colorOf(event.color) }"
            @click.stop="openDetail(event)"
          >
            <span class="chip-time">{{
              event.allDay ? "종일" : timeLabel(event.startsAt)
            }}</span>
            <span class="chip-title">{{ event.title }}</span>
          </button>
        </div>
      </div>
    </section>

    <section v-if="selectedDayEvents.length" class="day-panel">
      <h3>{{ selectedDayLabel }} 일정</h3>
      <ul>
        <li v-for="event in selectedDayEvents" :key="event.id">
          <button type="button" @click="openDetail(event)">
            <span
              class="dot"
              :style="{ background: colorOf(event.color) }"
            ></span>
            {{ event.title }}
            <small>{{ event.allDay ? "종일" : timeRangeLabel(event) }}</small>
          </button>
        </li>
      </ul>
    </section>

    <!-- 일정 상세 -->
    <div
      v-if="detailEvent"
      class="modal-backdrop"
      @click.self="detailEvent = null"
    >
      <section class="modal-card">
        <header class="modal-head">
          <h3>{{ detailEvent.title }}</h3>
          <button
            type="button"
            class="close-button"
            @click="detailEvent = null"
          >
            ✕
          </button>
        </header>

        <dl class="detail-list">
          <div>
            <dt>일시</dt>
            <dd>
              {{ formatDateTime(detailEvent.startsAt) }}
              <template v-if="detailEvent.endsAt && !detailEvent.allDay">
                ~ {{ timeLabel(detailEvent.endsAt) }}
              </template>
              <template v-if="detailEvent.allDay"> (종일)</template>
            </dd>
          </div>
          <div v-if="detailEvent.location">
            <dt>장소</dt>
            <dd>{{ detailEvent.location }}</dd>
          </div>
          <div v-if="detailEvent.remindMinutes">
            <dt>알림</dt>
            <dd>{{ remindLabel(detailEvent.remindMinutes) }}</dd>
          </div>
          <div v-if="detailEvent.description">
            <dt>메모</dt>
            <dd class="pre-line">{{ detailEvent.description }}</dd>
          </div>
          <div>
            <dt>참석</dt>
            <dd>
              <span
                v-for="member in detailEvent.attendees || []"
                :key="member.employeeId"
                class="attendee-chip"
                :class="member.status.toLowerCase()"
              >
                {{ member.name }}
              </span>
              <span
                v-if="(detailEvent.attendees || []).length === 0"
                class="muted"
                >없음</span
              >
            </dd>
          </div>
        </dl>

        <div class="detail-actions">
          <button
            type="button"
            class="ghost-button"
            @click="respond(detailEvent, 'GOING')"
          >
            참석
          </button>
          <button
            type="button"
            class="ghost-button"
            @click="respond(detailEvent, 'DECLINED')"
          >
            불참
          </button>
          <button
            v-if="canManage || detailEvent.createdBy === myId"
            type="button"
            class="ghost-button danger"
            @click="removeEvent(detailEvent)"
          >
            삭제
          </button>
          <button
            v-if="canManage"
            type="button"
            class="primary-button"
            @click="openForm(detailEvent)"
          >
            수정
          </button>
        </div>
      </section>
    </div>

    <!-- 일정 등록/수정 -->
    <div v-if="formOpen" class="modal-backdrop" @click.self="formOpen = false">
      <section class="modal-card">
        <header class="modal-head">
          <h3>{{ form.id ? "일정 수정" : "일정 등록" }}</h3>
          <button type="button" class="close-button" @click="formOpen = false">
            ✕
          </button>
        </header>

        <label class="field">
          <span>제목</span>
          <input
            v-model="form.title"
            type="text"
            maxlength="60"
            placeholder="예: 월간 소방 점검"
          />
        </label>

        <div class="field-row">
          <label class="field">
            <span>시작</span>
            <input
              v-model="form.startsAt"
              type="datetime-local"
              :disabled="form.allDay"
            />
          </label>
          <label class="field">
            <span>종료</span>
            <input
              v-model="form.endsAt"
              type="datetime-local"
              :disabled="form.allDay"
            />
          </label>
        </div>

        <label class="checkbox-field">
          <input v-model="form.allDay" type="checkbox" />
          <span>종일 일정</span>
        </label>

        <label class="field">
          <span>장소</span>
          <input v-model="form.location" type="text" maxlength="60" />
        </label>

        <div class="field-row">
          <label class="field">
            <span>색상</span>
            <select v-model="form.color">
              <option
                v-for="color in EVENT_COLORS"
                :key="color.value"
                :value="color.value"
              >
                {{ color.label }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>알림</span>
            <select v-model.number="form.remindMinutes">
              <option
                v-for="option in REMIND_OPTIONS"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>
        </div>

        <label class="field">
          <span>메모</span>
          <textarea
            v-model="form.description"
            rows="3"
            maxlength="500"
          ></textarea>
        </label>

        <p class="modal-label">함께 볼 직원</p>
        <div class="member-list">
          <label
            v-for="employee in employees"
            :key="employee.id"
            class="member-item"
          >
            <input
              type="checkbox"
              :checked="form.attendeeIds.includes(employee.id)"
              @change="toggleAttendee(employee.id)"
            />
            <span>{{ employee.name }}</span>
          </label>
        </div>

        <p v-if="formError" class="modal-error">{{ formError }}</p>

        <div class="modal-actions">
          <button type="button" class="ghost-button" @click="formOpen = false">
            취소
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="saving"
            @click="submitForm"
          >
            {{ saving ? "저장 중…" : "저장" }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
import { computed, onMounted, reactive, ref } from "vue";

import {
  EVENT_COLORS,
  REMIND_OPTIONS,
  createEvent,
  deleteEvent,
  fetchEvents,
  respondEvent,
  updateEvent,
} from "@/lib/collab.js";
import { fetchEmployees } from "@/lib/chat.js";
import { hasPermission, staffAuthState } from "@/lib/staffAuth.js";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function pad(value) {
  return String(value).padStart(2, "0");
}

function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

function toLocalInput(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return `${dateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default {
  name: "AdminChatCalendarView",
  setup() {
    const cursor = ref(
      new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    );
    const events = ref([]);
    const employees = ref([]);
    const loading = ref(false);
    const errorMessage = ref("");
    const detailEvent = ref(null);
    const selectedDay = ref("");
    const formOpen = ref(false);
    const saving = ref(false);
    const formError = ref("");

    const form = reactive({
      id: "",
      title: "",
      startsAt: "",
      endsAt: "",
      allDay: false,
      location: "",
      color: "blue",
      remindMinutes: 10,
      description: "",
      attendeeIds: [],
    });

    const myId = computed(() => staffAuthState.employee?.id || "");
    const canManage = computed(() => hasPermission("calendar.manage"));

    const monthLabel = computed(
      () => `${cursor.value.getFullYear()}년 ${cursor.value.getMonth() + 1}월`
    );

    const cells = computed(() => {
      const first = new Date(
        cursor.value.getFullYear(),
        cursor.value.getMonth(),
        1
      );
      const start = new Date(first);
      const todayKey = dateKey(new Date());

      start.setDate(first.getDate() - first.getDay());

      const byDay = new Map();

      for (const event of events.value) {
        const key = dateKey(new Date(event.startsAt));
        const list = byDay.get(key) || [];

        list.push(event);
        byDay.set(key, list);
      }

      return Array.from({ length: 42 }, (_, index) => {
        const date = new Date(start);

        date.setDate(start.getDate() + index);

        const key = dateKey(date);

        return {
          key,
          day: date.getDate(),
          weekday: date.getDay(),
          inMonth: date.getMonth() === cursor.value.getMonth(),
          isToday: key === todayKey,
          events: (byDay.get(key) || []).sort(
            (a, b) => new Date(a.startsAt) - new Date(b.startsAt)
          ),
        };
      });
    });

    const selectedDayEvents = computed(() => {
      if (!selectedDay.value) return [];

      const cell = cells.value.find((item) => item.key === selectedDay.value);

      return cell ? cell.events : [];
    });

    const selectedDayLabel = computed(() => {
      if (!selectedDay.value) return "";

      const [, month, day] = selectedDay.value.split("-");

      return `${Number(month)}월 ${Number(day)}일`;
    });

    function colorOf(value) {
      return (
        EVENT_COLORS.find((color) => color.value === value)?.hex || "#2563eb"
      );
    }

    function timeLabel(value) {
      const date = new Date(value);

      return Number.isNaN(date.getTime())
        ? ""
        : `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function timeRangeLabel(event) {
      if (event.allDay) return "종일";

      return event.endsAt
        ? `${timeLabel(event.startsAt)} ~ ${timeLabel(event.endsAt)}`
        : timeLabel(event.startsAt);
    }

    function formatDateTime(value) {
      const date = new Date(value);

      if (Number.isNaN(date.getTime())) return "";

      return `${date.getMonth() + 1}월 ${date.getDate()}일 ${timeLabel(value)}`;
    }

    function remindLabel(minutes) {
      return (
        REMIND_OPTIONS.find((option) => option.value === Number(minutes))
          ?.label || `${minutes}분 전`
      );
    }

    async function loadEvents() {
      loading.value = true;
      errorMessage.value = "";

      try {
        const from = new Date(
          cursor.value.getFullYear(),
          cursor.value.getMonth() - 1,
          20
        );
        const to = new Date(
          cursor.value.getFullYear(),
          cursor.value.getMonth() + 1,
          10
        );
        const result = await fetchEvents({
          from: from.toISOString(),
          to: to.toISOString(),
        });

        events.value = result?.events || [];
      } catch (error) {
        errorMessage.value = error?.message || "일정을 불러오지 못했어요.";
      } finally {
        loading.value = false;
      }
    }

    async function loadEmployees() {
      try {
        const result = await fetchEmployees();

        employees.value = result?.employees || [];
      } catch {
        employees.value = [];
      }
    }

    function shiftMonth(delta) {
      cursor.value = new Date(
        cursor.value.getFullYear(),
        cursor.value.getMonth() + delta,
        1
      );
      selectedDay.value = "";
      loadEvents();
    }

    function goToday() {
      const now = new Date();

      cursor.value = new Date(now.getFullYear(), now.getMonth(), 1);
      selectedDay.value = dateKey(now);
      loadEvents();
    }

    function onDayClick(cell) {
      selectedDay.value = cell.key;

      if (canManage.value && cell.events.length === 0) {
        openForm(null, cell.key);
      }
    }

    function openDetail(event) {
      detailEvent.value = event;
    }

    function openForm(event = null, dayKey = "") {
      formError.value = "";

      if (event) {
        form.id = event.id;
        form.title = event.title;
        form.startsAt = toLocalInput(event.startsAt);
        form.endsAt = event.endsAt ? toLocalInput(event.endsAt) : "";
        form.allDay = Boolean(event.allDay);
        form.location = event.location || "";
        form.color = event.color || "blue";
        form.remindMinutes = Number(event.remindMinutes || 0);
        form.description = event.description || "";
        form.attendeeIds = (event.attendees || [])
          .map((member) => member.employeeId)
          .filter((id) => id !== myId.value);
      } else {
        const base = dayKey || selectedDay.value || dateKey(new Date());
        const nextHour = new Date();

        nextHour.setMinutes(0, 0, 0);
        nextHour.setHours(nextHour.getHours() + 1);

        form.id = "";
        form.title = "";
        form.startsAt = `${base}T${pad(nextHour.getHours())}:00`;
        form.endsAt = "";
        form.allDay = false;
        form.location = "";
        form.color = "blue";
        form.remindMinutes = 10;
        form.description = "";
        form.attendeeIds = [];
      }

      detailEvent.value = null;
      formOpen.value = true;
    }

    function toggleAttendee(employeeId) {
      form.attendeeIds = form.attendeeIds.includes(employeeId)
        ? form.attendeeIds.filter((id) => id !== employeeId)
        : [...form.attendeeIds, employeeId];
    }

    async function submitForm() {
      if (saving.value) return;

      formError.value = "";

      if (!form.title.trim()) {
        formError.value = "일정 제목을 입력해 주세요.";
        return;
      }

      if (!form.startsAt) {
        formError.value = "시작 시각을 입력해 주세요.";
        return;
      }

      saving.value = true;

      const payload = {
        title: form.title.trim(),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
        allDay: form.allDay,
        location: form.location,
        color: form.color,
        remindMinutes: form.remindMinutes,
        description: form.description,
        attendeeIds: form.attendeeIds,
      };

      try {
        if (form.id) {
          await updateEvent(form.id, payload);
        } else {
          await createEvent(payload);
        }

        formOpen.value = false;
        await loadEvents();
      } catch (error) {
        formError.value = error?.message || "일정을 저장하지 못했어요.";
      } finally {
        saving.value = false;
      }
    }

    async function removeEvent(event) {
      if (!window.confirm(`“${event.title}” 일정을 삭제할까요?`)) return;

      try {
        await deleteEvent(event.id);
        detailEvent.value = null;
        await loadEvents();
      } catch (error) {
        errorMessage.value = error?.message || "일정을 삭제하지 못했어요.";
      }
    }

    async function respond(event, status) {
      try {
        await respondEvent(event.id, status);
        await loadEvents();

        const updated = events.value.find((item) => item.id === event.id);

        if (updated) detailEvent.value = updated;
      } catch (error) {
        errorMessage.value = error?.message || "참석 여부를 저장하지 못했어요.";
      }
    }

    onMounted(async () => {
      await Promise.all([loadEvents(), loadEmployees()]);
    });

    return {
      WEEKDAYS,
      EVENT_COLORS,
      REMIND_OPTIONS,
      cursor,
      events,
      employees,
      loading,
      errorMessage,
      detailEvent,
      selectedDay,
      selectedDayEvents,
      selectedDayLabel,
      formOpen,
      saving,
      formError,
      form,
      myId,
      canManage,
      monthLabel,
      cells,
      colorOf,
      timeLabel,
      timeRangeLabel,
      formatDateTime,
      remindLabel,
      loadEvents,
      shiftMonth,
      goToday,
      onDayClick,
      openDetail,
      openForm,
      toggleAttendee,
      submitForm,
      removeEvent,
      respond,
    };
  },
};
</script>

<style scoped>
.admin-chat-calendar-view {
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
  max-width: 640px;
  font-size: 12.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.6);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.link-button,
.ghost-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 6px 12px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  text-decoration: none;
  cursor: pointer;
}

.ghost-button.danger {
  border-color: rgba(248, 113, 113, 0.4);
  color: #fca5a5;
}

.primary-button {
  border: 0;
  border-radius: 10px;
  padding: 7px 14px;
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

.error-box {
  margin: 0;
  border-radius: 10px;
  padding: 8px 12px;
  background: rgba(248, 113, 113, 0.16);
  color: #fca5a5;
  font-size: 12px;
}

.calendar-panel {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  padding: 12px;
}

.calendar-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
}

.calendar-head h2 {
  margin: 0;
  font-size: 16px;
  color: #f8fafc;
}

.month-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  width: 28px;
  height: 28px;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.85);
  font-size: 14px;
  cursor: pointer;
}

.today-button {
  margin-left: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  padding: 5px 10px;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.85);
  font-size: 11.5px;
  cursor: pointer;
}

.weekday-row,
.month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.weekday-row span {
  padding: 4px 0;
  text-align: center;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
}

.weekday-row .sunday {
  color: #f87171;
}

.month-grid {
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  border-left: 1px solid rgba(255, 255, 255, 0.08);
}

.day-cell {
  min-height: 86px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.day-cell.muted {
  background: rgba(255, 255, 255, 0.04);
  opacity: 0.6;
}

.day-cell.today {
  background: rgba(251, 191, 36, 0.12);
}

.day-number {
  align-self: flex-start;
  border: 0;
  background: none;
  padding: 1px 4px;
  border-radius: 6px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
}

.day-cell.sunday .day-number {
  color: #f87171;
}

.day-cell.today .day-number {
  background: rgba(255, 255, 255, 0.14);
  color: #fee500;
  font-weight: 700;
}

.event-chip {
  display: flex;
  align-items: center;
  gap: 4px;
  border: 0;
  border-left: 3px solid #2563eb;
  border-radius: 6px;
  padding: 2px 4px;
  background: rgba(255, 255, 255, 0.08);
  font-size: 10px;
  color: #f8fafc;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.chip-time {
  flex: none;
  color: rgba(255, 255, 255, 0.6);
}

.chip-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.day-panel {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  padding: 12px 14px;
}

.day-panel h3 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #f8fafc;
}

.day-panel ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.day-panel button {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 6px 8px;
  background: rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: #f8fafc;
  cursor: pointer;
  text-align: left;
}

.day-panel small {
  margin-left: auto;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.6);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(2, 6, 23, 0.66);
}

.modal-card {
  width: min(480px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: #101a2c;
  color: #f8fafc;
  padding: 16px;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.modal-head h3 {
  margin: 0;
  font-size: 16px;
  color: #f8fafc;
}

.close-button {
  border: 0;
  background: none;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
}

.detail-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 14px;
}

.detail-list dt {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.detail-list dd {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: #f8fafc;
}

.pre-line {
  white-space: pre-wrap;
}

.muted {
  color: rgba(255, 255, 255, 0.45);
}

.attendee-chip {
  display: inline-block;
  margin: 0 4px 4px 0;
  border-radius: 999px;
  padding: 2px 8px;
  background: rgba(255, 255, 255, 0.08);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.85);
}

.attendee-chip.going {
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
}

.attendee-chip.declined {
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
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
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.checkbox-field {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.modal-label {
  margin: 0 0 6px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.member-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 160px;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 6px;
  margin-bottom: 8px;
}

.member-item {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  padding: 5px 8px;
  font-size: 12px;
  color: #f8fafc;
  cursor: pointer;
}

.member-item:hover {
  background: rgba(255, 255, 255, 0.06);
}

.modal-error {
  margin: 6px 0 0;
  font-size: 11.5px;
  color: #f87171;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

@media (max-width: 860px) {
  .admin-chat-calendar-view {
    padding: 16px 14px calc(20px + env(safe-area-inset-bottom));
  }

  .day-cell {
    min-height: 64px;
  }

  .calendar-panel {
    padding: 8px;
  }

  .chip-time {
    display: none;
  }

  .field-row {
    grid-template-columns: 1fr;
  }
}
</style>
