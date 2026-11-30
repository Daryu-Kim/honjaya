<template>
  <div class="attendance-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">ATTENDANCE</p>
        <h1>근태 관리</h1>
        <p class="description">
          출퇴근 기록과 근무 시간을 확인합니다. 출퇴근은 대시보드의 버튼으로
          기록하는 것이 기본이고, 위치 확인이 안 되는 경우에만 사장·최윤희가
          대리 기록합니다.
        </p>
      </div>

      <div class="today-chip">{{ todayText }}</div>
    </header>

    <nav class="tab-bar">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="tab-button"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        {{ tab.label }}
      </button>
    </nav>

    <p v-if="pageError" class="banner is-error">{{ pageError }}</p>
    <p v-if="pageNotice" class="banner is-success">{{ pageNotice }}</p>

    <!-- 내 근태 -->
    <section v-if="activeTab === 'me'" class="stack">
      <div class="summary-grid">
        <article class="summary-card">
          <span class="summary-label">오늘 상태</span>
          <strong>{{ myTodayLabel }}</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">이번 주 근무</span>
          <strong>{{ formatMinutes(mySummary.weekMinutes) }}</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">이번 달 근무</span>
          <strong>{{ formatMinutes(mySummary.monthMinutes) }}</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">이번 달 근무일</span>
          <strong>{{ mySummary.monthDays }}일</strong>
        </article>
      </div>

      <article class="panel-card">
        <div class="panel-head">
          <h2>최근 기록</h2>
          <p>
            최근 35일 기록입니다. 출퇴근 시각이 잘못 찍혔다면 아래에서 정정을
            요청해 주세요.
          </p>
        </div>

        <div v-if="!myRecent.length" class="empty-box">
          아직 출퇴근 기록이 없어요.
        </div>

        <table v-else class="data-table">
          <thead>
            <tr>
              <th>날짜</th>
              <th>출근</th>
              <th>퇴근</th>
              <th>휴게</th>
              <th>근무</th>
              <th>비고</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in myRecent" :key="row.id">
              <td>{{ formatKoreanDate(row.workDate) }}</td>
              <td>{{ formatClockTime(row.clockInAt) }}</td>
              <td>
                {{
                  row.clockOutAt ? formatClockTime(row.clockOutAt) : "근무 중"
                }}
              </td>
              <td>{{ row.breakMinutes }}분</td>
              <td>
                {{
                  row.workMinutes === null
                    ? "—"
                    : formatMinutes(row.workMinutes)
                }}
              </td>
              <td>
                {{ row.source === "ADMIN" ? "대리 기록" : row.note || "—" }}
              </td>
            </tr>
          </tbody>
        </table>
      </article>

      <article class="panel-card">
        <div class="panel-head">
          <h2>정정 요청</h2>
          <p>
            본인이 직접 기록을 고칠 수는 없고, 정정을 요청하면 사장·최윤희가
            확인 후 승인합니다.
          </p>
        </div>

        <form class="form-grid" @submit.prevent="submitCorrection">
          <label>
            근무일
            <input v-model="correctionForm.workDate" type="date" required />
          </label>
          <label>
            출근 시각
            <input v-model="correctionForm.clockInTime" type="time" required />
          </label>
          <label>
            퇴근 시각
            <input v-model="correctionForm.clockOutTime" type="time" />
          </label>
          <label class="span-2">
            정정 사유
            <textarea
              v-model="correctionForm.reason"
              rows="2"
              placeholder="예) 11시 5분에 출근했는데 위치 오류로 기록되지 않았습니다."
            ></textarea>
          </label>
          <div class="form-actions">
            <button type="submit" class="primary-button" :disabled="busy">
              정정 요청 보내기
            </button>
          </div>
        </form>
      </article>
    </section>

    <!-- 오늘 현황 -->
    <section v-if="activeTab === 'today'" class="stack">
      <article class="panel-card">
        <div class="panel-head">
          <h2>오늘 출퇴근 현황</h2>
          <p>
            재직 직원 전원의 오늘 기록입니다. 자정을 넘겨 근무 중인 기록도 함께
            표시돼요. 위치 확인이 안 되는 직원은 아래 대리 기록을 사용하세요.
          </p>
        </div>

        <div v-if="!todayRows.length" class="empty-box">
          표시할 직원이 없어요.
        </div>

        <table v-else class="data-table">
          <thead>
            <tr>
              <th>직원</th>
              <th>출근</th>
              <th>퇴근</th>
              <th>근무</th>
              <th>기록 방식</th>
              <th>비고</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in todayRows" :key="row.employeeId">
              <td>
                <strong>{{ row.name }}</strong>
                <span class="muted">
                  · {{ row.title || roleLabel(row.role) }}</span
                >
              </td>
              <td>
                <em v-if="isCarriedOver(row)" class="day-badge">전일</em>
                {{ row.clockInAt ? formatClockTime(row.clockInAt) : "미출근" }}
              </td>
              <td>
                {{
                  row.clockOutAt
                    ? formatClockTime(row.clockOutAt)
                    : row.clockInAt
                    ? "근무 중"
                    : "—"
                }}
              </td>
              <td>
                {{
                  row.workMinutes === null
                    ? "—"
                    : formatMinutes(row.workMinutes)
                }}
              </td>
              <td>
                {{
                  row.source === "ADMIN"
                    ? "대리 기록"
                    : row.source === "SELF"
                    ? "본인 기록"
                    : "—"
                }}
              </td>
              <td>{{ row.note || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </article>

      <article v-if="canManage" class="panel-card">
        <div class="panel-head">
          <h2>대리 기록</h2>
          <p>
            GPS 확인이 불가능한 경우에만 사용하세요. 누가 어떤 사유로 기록했는지
            감사 로그에 남습니다.
          </p>
        </div>

        <form class="form-grid" @submit.prevent="submitManualRecord">
          <label>
            직원
            <select v-model="recordForm.employeeId" required>
              <option value="">선택</option>
              <option
                v-for="row in todayRows"
                :key="row.employeeId"
                :value="row.employeeId"
              >
                {{ row.name }}
              </option>
            </select>
          </label>
          <label>
            근무일
            <input v-model="recordForm.workDate" type="date" required />
          </label>
          <label>
            출근 시각
            <input v-model="recordForm.clockInTime" type="time" required />
          </label>
          <label>
            퇴근 시각
            <input v-model="recordForm.clockOutTime" type="time" />
          </label>
          <label>
            휴게(분)
            <input
              v-model.number="recordForm.breakMinutes"
              type="number"
              min="0"
              step="10"
            />
          </label>
          <label>
            사유
            <input
              v-model="recordForm.note"
              type="text"
              placeholder="예) GPS 오류로 본인 기록 불가"
            />
          </label>
          <div class="form-actions">
            <button type="submit" class="primary-button" :disabled="busy">
              대리 기록 저장
            </button>
          </div>
        </form>
      </article>
    </section>

    <!-- 월간 집계 -->
    <section v-if="activeTab === 'month'" class="stack">
      <article class="panel-card print-sheet">
        <div class="panel-head">
          <h2>월간 근무 집계</h2>
          <p>
            {{ monthLabel }} 기준입니다. 퇴근 기록이 없는 건은 '미퇴근'으로
            표시됩니다.
          </p>
        </div>

        <div class="toolbar">
          <input v-model="month" type="month" class="month-input" />
          <button
            type="button"
            class="ghost-button"
            :disabled="busy"
            @click="loadMonth"
          >
            조회
          </button>
          <button
            type="button"
            class="ghost-button"
            :disabled="!monthRows.length"
            @click="printMonth"
          >
            인쇄
          </button>
          <button
            type="button"
            class="ghost-button"
            :disabled="!monthRows.length"
            @click="downloadCsv"
          >
            CSV 저장
          </button>
        </div>

        <div v-if="!monthRows.length" class="empty-box">
          집계할 기록이 없어요.
        </div>

        <table v-else class="data-table">
          <thead>
            <tr>
              <th>직원</th>
              <th>근무일수</th>
              <th>총 근무</th>
              <th>총 휴게</th>
              <th>미퇴근</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in monthRows" :key="row.employeeId">
              <td>
                <strong>{{ row.name }}</strong>
                <span class="muted">
                  · {{ row.title || roleLabel(row.role) }}</span
                >
              </td>
              <td>{{ row.days }}일</td>
              <td>{{ formatMinutes(row.minutes) }}</td>
              <td>{{ row.breakMinutes }}분</td>
              <td>{{ row.openCount ? `${row.openCount}건` : "—" }}</td>
            </tr>
          </tbody>
        </table>
      </article>
    </section>

    <!-- 정정 요청 -->
    <section v-if="activeTab === 'corrections'" class="stack">
      <article class="panel-card">
        <div class="panel-head">
          <h2>정정 요청 목록</h2>
          <p>
            승인하면 해당 날짜 기록이 요청한 시각으로 바뀝니다. 반려할 때는
            이유를 남겨 주세요.
          </p>
        </div>

        <div class="toolbar">
          <select
            v-model="correctionFilter"
            class="month-input"
            @change="loadCorrections"
          >
            <option value="">전체</option>
            <option value="PENDING">대기 중</option>
            <option value="APPROVED">승인</option>
            <option value="REJECTED">반려</option>
          </select>
          <button
            type="button"
            class="ghost-button"
            :disabled="busy"
            @click="loadCorrections"
          >
            새로고침
          </button>
        </div>

        <div v-if="!corrections.length" class="empty-box">
          정정 요청이 없어요.
        </div>

        <ul v-else class="correction-list">
          <li
            v-for="item in corrections"
            :key="item.id"
            class="correction-item"
          >
            <div class="correction-head">
              <strong>{{ item.employeeName || "이름 없음" }}</strong>
              <span
                class="status-chip"
                :class="`is-${item.status.toLowerCase()}`"
              >
                {{ statusLabel(item.status) }}
              </span>
            </div>
            <p class="correction-meta">
              {{ formatKoreanDate(item.workDate) }} ·
              {{ formatClockTime(item.requestedClockInAt) }}
              <template v-if="item.requestedClockOutAt">
                → {{ formatClockTime(item.requestedClockOutAt) }}</template
              >
            </p>
            <p class="correction-reason">{{ item.reason }}</p>
            <p v-if="item.decisionNote" class="muted">
              처리 의견: {{ item.decisionNote }}
            </p>

            <div
              v-if="canManage && item.status === 'PENDING'"
              class="correction-actions"
            >
              <input
                v-model="decisionNotes[item.id]"
                type="text"
                placeholder="처리 의견(반려 시 필수)"
              />
              <button
                type="button"
                class="primary-button"
                :disabled="busy"
                @click="decide(item, 'APPROVED')"
              >
                승인
              </button>
              <button
                type="button"
                class="danger-button"
                :disabled="busy"
                @click="decide(item, 'REJECTED')"
              >
                반려
              </button>
            </div>
          </li>
        </ul>
      </article>
    </section>

    <!-- 설정 -->
    <section v-if="activeTab === 'settings' && canManage" class="stack">
      <article class="panel-card">
        <div class="panel-head">
          <h2>위치 확인 설정</h2>
          <p>
            매장 위도·경도를 직접 입력해 지정합니다. 출퇴근 버튼을 누른 순간
            기기의 위치를 한 번만 받아 매장과의 거리를 서버에서 계산하며, 상시
            추적하지 않습니다.
          </p>
        </div>

        <div class="settings-status">
          <span
            class="status-chip"
            :class="settings.storeLat === null ? 'is-pending' : 'is-approved'"
          >
            {{
              settings.storeLat === null
                ? "매장 위치 미설정"
                : "매장 위치 설정됨"
            }}
          </span>
          <span class="muted">
            저장된 좌표:
            {{
              settings.storeLat === null
                ? "—"
                : `${settings.storeLat.toFixed(6)}, ${settings.storeLng.toFixed(
                    6
                  )}`
            }}
          </span>
          <span v-if="settings.updatedBy" class="muted"
            >마지막 변경: {{ settings.updatedBy }}</span
          >
        </div>

        <form class="form-grid" @submit.prevent="saveSettings">
          <label>
            매장 위도
            <input
              v-model="settings.storeLatText"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="예: 37.517200"
            />
          </label>
          <label>
            매장 경도
            <input
              v-model="settings.storeLngText"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="예: 127.047300"
            />
          </label>
          <div class="coord-hint">
            <p class="muted">
              위·경도를 직접 입력해 매장 위치를 지정합니다. 두 칸을 모두 비우면
              위치 확인이 "미설정" 상태가 됩니다.
            </p>
            <a
              v-if="storeMapLink"
              :href="storeMapLink"
              target="_blank"
              rel="noopener noreferrer"
              >카카오맵에서 이 좌표 확인</a
            >
          </div>
          <label>
            위치 확인 방식
            <select v-model="settings.geofenceMode">
              <option value="BLOCK">차단 (매장 밖이면 출퇴근 불가)</option>
              <option value="WARN">경고 (기록은 되지만 경고 표시)</option>
              <option value="OFF">사용 안 함</option>
            </select>
          </label>
          <label>
            허용 반경(m)
            <input
              v-model.number="settings.geofenceRadiusM"
              type="number"
              min="20"
              max="1000"
              step="10"
            />
          </label>
          <label>
            허용 정확도(m)
            <input
              v-model.number="settings.maxAccuracyM"
              type="number"
              min="20"
              max="2000"
              step="10"
            />
          </label>
          <label>
            자동 휴게(분)
            <input
              v-model.number="settings.autoBreakMinutes"
              type="number"
              min="0"
              step="10"
            />
          </label>
          <label>
            자동 휴게 기준 근무(분)
            <input
              v-model.number="settings.autoBreakOverMinutes"
              type="number"
              min="0"
              step="30"
            />
          </label>
          <label>
            기준 출근 시각
            <input v-model="settings.standardStartTime" type="time" />
          </label>

          <div class="form-actions">
            <button
              type="button"
              class="ghost-button"
              :disabled="busy"
              @click="fillStoreCoordinateFromDevice"
            >
              기기 위치로 좌표 채우기
            </button>
            <button
              type="button"
              class="ghost-button"
              :disabled="busy"
              @click="clearStoreCoordinate"
            >
              좌표 비우기
            </button>
            <button type="submit" class="primary-button" :disabled="busy">
              설정 저장
            </button>
          </div>
        </form>
      </article>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";

import { hasPermission } from "@/lib/staffAuth.js";
import {
  createCorrection,
  decideCorrection,
  fetchAttendanceSettings,
  fetchAttendanceSummary,
  fetchCorrections,
  fetchMyAttendance,
  fetchTodayAttendance,
  formatClockTime,
  formatKoreanDate,
  formatMinutes,
  formatShortKoreanDate,
  isCarriedOver,
  readDeviceLocation,
  saveAttendanceRecord,
  saveAttendanceSettings,
} from "@/lib/attendance.js";

const ROLE_LABELS = { OWNER: "사장", MANAGER: "최윤희", STAFF: "직원" };
const CORRECTION_STATUS_LABELS = {
  PENDING: "대기 중",
  APPROVED: "승인",
  REJECTED: "반려",
};

const canView = computed(() => hasPermission("attendance.view"));
const canManage = computed(() => hasPermission("attendance.manage"));

const tabs = computed(() => {
  const list = [{ key: "me", label: "내 근태" }];

  if (canView.value) {
    list.push(
      { key: "today", label: "오늘 현황" },
      { key: "month", label: "월간 집계" }
    );
  }

  list.push({ key: "corrections", label: "정정 요청" });

  if (canManage.value) {
    list.push({ key: "settings", label: "설정" });
  }

  return list;
});

const activeTab = ref("me");
const busy = ref(false);
const pageError = ref("");
const pageNotice = ref("");

const todayText = formatKoreanDate(new Date());

const myState = ref(null);
const todayRows = ref([]);
const monthRows = ref([]);
const corrections = ref([]);
const decisionNotes = reactive({});

// toISOString() 은 UTC 기준이라 한국 시간 새벽에는 어제 날짜가 됩니다.
// 입력칸 기본값은 기기(한국) 기준 날짜로 채웁니다.
function todayInputValue() {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

const month = ref(todayInputValue().slice(0, 7));
const correctionFilter = ref("");

const settings = reactive({
  storeLat: null,
  storeLng: null,
  storeLatText: "",
  storeLngText: "",
  geofenceRadiusM: 150,
  geofenceMode: "BLOCK",
  maxAccuracyM: 120,
  autoBreakMinutes: 0,
  autoBreakOverMinutes: 0,
  standardStartTime: "",
  updatedBy: "",
});

const correctionForm = reactive({
  workDate: todayInputValue(),
  clockInTime: "",
  clockOutTime: "",
  reason: "",
});

const recordForm = reactive({
  employeeId: "",
  workDate: todayInputValue(),
  clockInTime: "",
  clockOutTime: "",
  breakMinutes: 0,
  note: "",
});

const mySummary = computed(
  () =>
    myState.value?.summary || {
      weekMinutes: 0,
      weekDays: 0,
      monthMinutes: 0,
      monthDays: 0,
    }
);

const myRecent = computed(() => myState.value?.recent || []);

const myTodayLabel = computed(() => {
  const record = myState.value?.today;

  if (!record) return "출근 전";

  const carriedPrefix = isCarriedOver(record)
    ? `${formatShortKoreanDate(record.workDate)} `
    : "";

  if (!record.clockOutAt) {
    return `근무 중 · ${carriedPrefix}${formatClockTime(
      record.clockInAt
    )} 출근`;
  }

  return `퇴근 완료 · ${formatMinutes(record.workMinutes || 0)}`;
});

const monthLabel = computed(() => {
  const [year, mon] = (month.value || "").split("-");

  if (!year || !mon) return "이번 달";

  return `${year}년 ${Number(mon)}월`;
});

const storeMapLink = computed(() => {
  const latText = String(settings.storeLatText ?? "").trim();
  const lngText = String(settings.storeLngText ?? "").trim();

  if (!latText || !lngText) return "";

  const lat = Number(latText);
  const lng = Number(lngText);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";

  return `https://map.kakao.com/link/search/${lat},${lng}`;
});

function roleLabel(role) {
  return ROLE_LABELS[role] || role || "";
}

function statusLabel(status) {
  return CORRECTION_STATUS_LABELS[status] || status || "";
}

function setNotice(message) {
  pageError.value = "";
  pageNotice.value = message;
}

function setError(error) {
  pageNotice.value = "";
  pageError.value = error?.message || "요청을 처리하지 못했어요.";
}

async function loadMe() {
  try {
    myState.value = await fetchMyAttendance();
  } catch (error) {
    myState.value = null;
    setError(error);
  }
}

async function loadToday() {
  if (!canView.value) return;

  try {
    const data = await fetchTodayAttendance();
    todayRows.value = data?.rows || [];
  } catch (error) {
    setError(error);
  }
}

async function loadMonth() {
  if (!canView.value) return;

  busy.value = true;

  try {
    const data = await fetchAttendanceSummary(month.value);
    monthRows.value = data?.rows || [];
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

async function loadCorrections() {
  busy.value = true;

  try {
    const data = await fetchCorrections({ status: correctionFilter.value });
    corrections.value = data?.rows || [];
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

async function loadSettings() {
  if (!canManage.value) return;

  try {
    const data = await fetchAttendanceSettings();
    Object.assign(settings, data?.settings || {});
    settings.storeLatText =
      settings.storeLat === null ? "" : String(settings.storeLat);
    settings.storeLngText =
      settings.storeLng === null ? "" : String(settings.storeLng);
  } catch (error) {
    setError(error);
  }
}

async function submitCorrection() {
  if (busy.value) return;

  busy.value = true;

  try {
    await createCorrection({
      workDate: correctionForm.workDate,
      clockInTime: correctionForm.clockInTime,
      clockOutTime: correctionForm.clockOutTime || null,
      reason: correctionForm.reason,
    });
    correctionForm.clockInTime = "";
    correctionForm.clockOutTime = "";
    correctionForm.reason = "";
    setNotice("정정 요청을 보냈어요. 사장·최윤희가 확인하면 반영됩니다.");
    await loadCorrections();
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

async function submitManualRecord() {
  if (busy.value) return;

  busy.value = true;

  try {
    await saveAttendanceRecord({
      employeeId: recordForm.employeeId,
      workDate: recordForm.workDate,
      clockInTime: recordForm.clockInTime,
      clockOutTime: recordForm.clockOutTime || null,
      breakMinutes: Number(recordForm.breakMinutes) || 0,
      note: recordForm.note,
    });
    recordForm.note = "";
    setNotice("대리 기록을 저장했어요.");
    await Promise.all([loadToday(), loadMe()]);
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

async function decide(item, status) {
  if (busy.value) return;

  busy.value = true;

  try {
    await decideCorrection(item.id, {
      status,
      note: decisionNotes[item.id] || "",
    });
    decisionNotes[item.id] = "";
    setNotice(
      status === "APPROVED"
        ? "정정 요청을 승인했어요."
        : "정정 요청을 반려했어요."
    );
    await Promise.all([loadCorrections(), loadToday()]);
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

function parseStoreCoordinate() {
  const latText = String(settings.storeLatText ?? "").trim();
  const lngText = String(settings.storeLngText ?? "").trim();

  // 두 칸을 모두 비우면 좌표 미설정(위치 판정 없음) 상태로 저장합니다.
  if (!latText && !lngText) return { lat: null, lng: null };

  if (!latText || !lngText) {
    throw new Error("매장 위도와 경도를 모두 입력하거나, 둘 다 비워 주세요.");
  }

  const lat = Number(latText);
  const lng = Number(lngText);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error(
      "위도는 -90 이상 90 이하 숫자로 입력해 주세요. (예: 37.517200)"
    );
  }

  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error(
      "경도는 -180 이상 180 이하 숫자로 입력해 주세요. (예: 127.047300)"
    );
  }

  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

async function fillStoreCoordinateFromDevice() {
  if (busy.value) return;

  busy.value = true;

  try {
    const location = await readDeviceLocation();
    settings.storeLatText = String(Number(location.latitude.toFixed(6)));
    settings.storeLngText = String(Number(location.longitude.toFixed(6)));
    setNotice(
      "기기 위치를 좌표 칸에 채웠어요. 값이 맞는지 확인한 뒤 [설정 저장]을 눌러 주세요."
    );
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

function clearStoreCoordinate() {
  settings.storeLatText = "";
  settings.storeLngText = "";
  setNotice(
    "좌표를 비웠어요. [설정 저장]을 누르면 위치 확인이 미설정 상태가 됩니다."
  );
}

async function saveSettings() {
  if (busy.value) return;

  let coordinate;

  try {
    coordinate = parseStoreCoordinate();
  } catch (error) {
    setError(error);

    return;
  }

  const wasConfigured =
    settings.storeLat !== null && settings.storeLng !== null;
  const willConfigured = coordinate.lat !== null && coordinate.lng !== null;
  const moved =
    willConfigured &&
    wasConfigured &&
    (Math.abs(coordinate.lat - settings.storeLat) > 0.000001 ||
      Math.abs(coordinate.lng - settings.storeLng) > 0.000001);

  if (wasConfigured !== willConfigured || moved) {
    const message = willConfigured
      ? "매장 좌표를 저장하면 전 직원의 출퇴근 위치 판정 기준이 바뀝니다. 저장할까요?"
      : "매장 좌표를 비우면 위치 확인이 '미설정' 상태가 되어 전 직원의 위치 판정이 사라집니다. 저장할까요?";

    if (!window.confirm(message)) return;
  }

  busy.value = true;

  try {
    await saveAttendanceSettings({
      storeLat: coordinate.lat,
      storeLng: coordinate.lng,
      geofenceMode: settings.geofenceMode,
      geofenceRadiusM: Number(settings.geofenceRadiusM) || 150,
      maxAccuracyM: Number(settings.maxAccuracyM) || 120,
      autoBreakMinutes: Number(settings.autoBreakMinutes) || 0,
      autoBreakOverMinutes: Number(settings.autoBreakOverMinutes) || 0,
      standardStartTime: settings.standardStartTime || "",
    });
    setNotice("근태 설정을 저장했어요.");
    await loadSettings();
  } catch (error) {
    setError(error);
  } finally {
    busy.value = false;
  }
}

function printMonth() {
  window.print();
}

function downloadCsv() {
  const header = [
    "직원",
    "직급",
    "근무일수",
    "총 근무(분)",
    "총 휴게(분)",
    "미퇴근",
  ];
  const lines = monthRows.value.map((row) => [
    row.name,
    row.title || roleLabel(row.role),
    row.days,
    row.minutes,
    row.breakMinutes,
    row.openCount,
  ]);
  const csv = [header, ...lines]
    .map((cells) =>
      cells
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(",")
    )
    .join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `근태_${month.value}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

onMounted(async () => {
  await loadMe();
  await Promise.all([
    loadToday(),
    loadMonth(),
    loadCorrections(),
    loadSettings(),
  ]);
});
</script>

<style scoped lang="scss">
.attendance-view {
  min-height: 100%;
  padding: 24px;
  color: #fff;
}

.page-header {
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
    font-size: 32px;
    font-weight: 800;
  }

  .description {
    margin: 0;
    max-width: 720px;
    font-size: 14px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.7);
  }
}

.today-chip {
  flex-shrink: 0;
  min-width: 180px;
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

.tab-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}

.tab-button {
  height: 40px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.72);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;

  &.active {
    border-color: rgba(199, 210, 254, 0.5);
    background: rgba(99, 102, 241, 0.28);
    color: #fff;
  }
}

.banner {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.5;

  &.is-error {
    background: rgba(248, 113, 113, 0.18);
    color: #fecaca;
  }

  &.is-success {
    background: rgba(52, 211, 153, 0.18);
    color: #a7f3d0;
  }
}

.stack {
  display: grid;
  gap: 16px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.summary-card {
  padding: 18px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);

  .summary-label {
    display: block;
    margin-bottom: 10px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
  }

  strong {
    font-size: 20px;
    font-weight: 800;
    line-height: 1.3;
  }
}

.panel-card {
  padding: 20px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);
}

.panel-head {
  margin-bottom: 16px;

  h2 {
    margin: 0 0 6px;
    font-size: 18px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.62);
  }
}

.empty-box {
  padding: 28px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.05);
  text-align: center;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.6);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  th {
    padding: 10px 12px;
    text-align: left;
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.55);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }

  td {
    padding: 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    color: rgba(255, 255, 255, 0.88);
    vertical-align: top;
  }

  tr:last-child td {
    border-bottom: none;
  }
}

.muted {
  color: rgba(255, 255, 255, 0.55);
}

.day-badge {
  margin-right: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(252, 211, 77, 0.18);
  color: #fcd34d;
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
  white-space: nowrap;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}

.month-input {
  height: 40px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
}

.ghost-button {
  height: 40px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.primary-button {
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  color: #06121f;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.danger-button {
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #fb7185, #f97316);
  color: #1a0708;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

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

  input,
  select,
  textarea {
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    font-size: 13px;
    font-family: inherit;
  }

  textarea {
    resize: vertical;
  }
}

.form-actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.coord-hint {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  line-height: 1.5;

  p {
    margin: 0;
  }

  a {
    color: #67e8f9;
    font-weight: 700;
    text-decoration: underline;
  }
}

.settings-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  font-size: 13px;
}

.status-chip {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;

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

.correction-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 12px;
}

.correction-item {
  padding: 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.05);
}

.correction-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}

.correction-meta {
  margin: 0 0 6px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
}

.correction-reason {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
  white-space: pre-wrap;
}

.correction-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  input {
    flex: 1 1 220px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    font-size: 13px;
  }
}

@media (max-width: 1100px) {
  .summary-grid,
  .form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .form-grid .span-2 {
    grid-column: 1 / -1;
  }
}

@media (max-width: 720px) {
  .summary-grid,
  .form-grid {
    grid-template-columns: 1fr;
  }

  .page-header {
    flex-direction: column;
  }

  .data-table {
    display: block;
    overflow-x: auto;
    white-space: nowrap;
  }
}

@media print {
  .attendance-view {
    padding: 0;
    color: #111;
  }

  .tab-bar,
  .toolbar,
  .banner,
  .page-header .today-chip {
    display: none;
  }

  .panel-card {
    background: #fff;
    color: #111;
    padding: 0;
  }

  .data-table th,
  .data-table td {
    color: #111;
    border-bottom: 1px solid #ccc;
  }

  .panel-head p,
  .muted {
    color: #444;
  }
}
</style>
