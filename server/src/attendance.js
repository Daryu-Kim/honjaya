// P15 · 직원 근태(출퇴근).
//
// 원칙
//   * 시각은 절대 서버(now())만 씁니다. 기기 시계는 신뢰하지 않습니다.
//   * 근무일은 한국 시간 날짜입니다. 자정을 넘긴 근무는 퇴근 시각만 다음 날로 넘어갑니다.
//   * 위치는 브라우저가 알려 준 좌표를 받아 "서버가 직접" 거리를 계산합니다.
//     클라이언트의 "매장 안" 플래그 같은 값은 아예 받지 않습니다.
//   * 기록 변경(대리 기록·정정 승인·설정 변경)은 모두 감사 로그에 남깁니다.
import { randomUUID } from "node:crypto";

import { writeAuditLog } from "./auth/audit.js";
import { pool } from "./db.js";
import { HttpError, badRequest } from "./http/errors.js";

export const ATTENDANCE_STATUSES = ["WORKING", "DONE", "CORRECTED"];

// 위치 판정에 쓰는 기본값. staff_attendance_settings 가 비어 있을 때만 사용합니다.
const DEFAULT_SETTINGS = {
  storeLat: null,
  storeLng: null,
  geofenceRadiusM: 150,
  geofenceMode: "BLOCK",
  maxAccuracyM: 120,
  autoBreakMinutes: 30,
  autoBreakOverMinutes: 240,
  standardStartTime: "",
};

function mapSettings(row) {
  if (!row) {
    return { ...DEFAULT_SETTINGS };
  }

  return {
    storeLat: row.store_lat === null ? null : Number(row.store_lat),
    storeLng: row.store_lng === null ? null : Number(row.store_lng),
    geofenceRadiusM: Number(row.geofence_radius_m ?? 150),
    geofenceMode: String(row.geofence_mode || "BLOCK"),
    maxAccuracyM: Number(row.max_accuracy_m ?? 120),
    autoBreakMinutes: Number(row.auto_break_minutes ?? 0),
    autoBreakOverMinutes: Number(row.auto_break_over_minutes ?? 0),
    standardStartTime: String(row.standard_start_time || ""),
  };
}

// pg 는 date 컬럼을 JS Date 로 돌려줍니다. 그대로 JSON 으로 보내면
// "2026-11-20T00:00:00.000Z" 같은 값이 되어 화면에서 날짜 비교가 어긋납니다.
// 화면에는 항상 "YYYY-MM-DD" 로 내려줍니다.
function toDateString(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    return value.slice(0, 10);
  }

  // pg 는 date 컬럼을 JS Date 로 돌려주는데, 날짜만 있는 값은 "그 서버 로컬 자정" 으로 옵니다.
  // 따라서 UTC 가 아니라 로컬 값을 그대로 읽어야 원래 날짜가 됩니다.
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function mapRecord(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? "",
    workDate: toDateString(row.work_date),
    clockInAt: row.clock_in_at,
    clockOutAt: row.clock_out_at,
    breakMinutes: Number(row.break_minutes ?? 0),
    workMinutes: row.work_minutes === null ? null : Number(row.work_minutes),
    status: row.status,
    source: row.source,
    clockInDistanceM:
      row.clock_in_distance_m === null ? null : Number(row.clock_in_distance_m),
    clockOutDistanceM:
      row.clock_out_distance_m === null ? null : Number(row.clock_out_distance_m),
    clockInAccuracyM:
      row.clock_in_accuracy_m === null ? null : Number(row.clock_in_accuracy_m),
    clockOutAccuracyM:
      row.clock_out_accuracy_m === null ? null : Number(row.clock_out_accuracy_m),
    note: row.note ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCorrection(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    attendanceId: row.attendance_id,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? "",
    workDate: toDateString(row.work_date),
    requestedClockInAt: row.requested_clock_in_at,
    requestedClockOutAt: row.requested_clock_out_at,
    reason: row.reason ?? "",
    status: row.status,
    requestedBy: row.requested_by ?? "",
    decidedBy: row.decided_by ?? "",
    decidedAt: row.decided_at,
    decisionNote: row.decision_note ?? "",
    createdAt: row.created_at,
  };
}

// 두 좌표 사이 거리(미터). 하버사인 공식.
export function distanceMeters(from, to) {
  const radius = 6371000;
  const toRad = (degree) => (degree * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;

  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

function readCoordinate(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return null;
  }

  return number;
}

function hasCoordinateField(input, key) {
  return Object.prototype.hasOwnProperty.call(input, key);
}

function isEmptyCoordinate(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

// 직접 입력한 매장 좌표는 범위를 벗어나면 지오펜스 판정이 통째로 어긋나므로
// 화면 검증과 별개로 서버에서 한 번 더 막습니다.
function readStoreCoordinate(value, limit) {
  const number = Number(value);

  if (!Number.isFinite(number) || Math.abs(number) > limit) {
    return null;
  }

  return Number(number.toFixed(6));
}

async function loadSettings() {
  const { rows } = await pool.query(
    `select * from public.staff_attendance_settings where id = true`
  );

  return mapSettings(rows[0]);
}

/**
 * 위치 검증. 통과하면 기록용 값을 돌려주고, 실패하면 HttpError(400/403)를 던집니다.
 *
 *   위치 확인 실패(권한 거부·GPS 꺼짐·정확도 낮음)와 반경 밖은 모두 차단합니다.
 *   (2026-11-29 대표 지시: 대신 사장·최윤희가 근태 화면에서 대신 기록)
 */
function assertGeofence(input, settings, label) {
  // 화면은 latitude/longitude 로 보내고, 서버 내부 호출은 lat/lng 를 씁니다.
  const lat = readCoordinate(input?.lat ?? input?.latitude);
  const lng = readCoordinate(input?.lng ?? input?.longitude);
  const accuracy = readCoordinate(input?.accuracy);
  const mode = settings.geofenceMode;

  if (mode === "OFF") {
    return { lat, lng, accuracy, distance: null, skipped: true };
  }

  // 매장 좌표를 아직 등록하지 않았다면 판정할 수 없습니다.
  // 설정 전에 전 직원이 잠기는 것을 막기 위해 통과시키고, 화면에서 "미설정"을 안내합니다.
  if (settings.storeLat === null || settings.storeLng === null) {
    return { lat, lng, accuracy, distance: null, skipped: true };
  }

  if (lat === null || lng === null) {
    throw badRequest(
      `${label} 위치를 확인하지 못했어요. 브라우저에서 위치 권한을 허용한 뒤 다시 시도해 주세요.`
    );
  }

  const distance = Math.round(
    distanceMeters({ lat, lng }, { lat: settings.storeLat, lng: settings.storeLng })
  );

  if (mode === "BLOCK") {
    if (accuracy !== null && accuracy > settings.maxAccuracyM) {
      throw badRequest(
        `위치 정확도가 낮아요(정확도 ${Math.round(accuracy)}m). 잠시 뒤 매장 안에서 다시 시도해 주세요.`
      );
    }

    if (distance > settings.geofenceRadiusM) {
      throw badRequest(
        `매장에서 ${distance}m 떨어져 있어요. 매장 반경 ${settings.geofenceRadiusM}m 안에서만 ${label}할 수 있어요.`
      );
    }
  }

  return { lat, lng, accuracy, distance, skipped: false };
}

// 한국 시간 기준 오늘 날짜와 이번 달/주 합계를 한 번에 계산합니다.
export async function attendanceSummaryFor(employeeId, client = pool) {
  const { rows } = await client.query(
    `with bounds as (
       select (now() at time zone 'Asia/Seoul')::date as today,
              date_trunc('month', (now() at time zone 'Asia/Seoul')::date)::date as month_start,
              date_trunc('week', (now() at time zone 'Asia/Seoul')::date)::date as week_start
     )
     select b.today, b.month_start, b.week_start,
            (select count(*) from public.staff_attendance a
              where a.employee_id = $1
                and a.work_minutes is not null
                and a.work_date >= b.month_start) as month_days,
            (select coalesce(sum(a.work_minutes), 0) from public.staff_attendance a
              where a.employee_id = $1
                and a.work_date >= b.month_start) as month_minutes,
            (select count(*) from public.staff_attendance a
              where a.employee_id = $1
                and a.work_minutes is not null
                and a.work_date >= b.week_start) as week_days,
            (select coalesce(sum(a.work_minutes), 0) from public.staff_attendance a
              where a.employee_id = $1
                and a.work_date >= b.week_start) as week_minutes
       from bounds b`,
    [employeeId]
  );

  const row = rows[0] || {};

  return {
    today: row.today ?? null,
    monthDays: Number(row.month_days ?? 0),
    monthMinutes: Number(row.month_minutes ?? 0),
    weekDays: Number(row.week_days ?? 0),
    weekMinutes: Number(row.week_minutes ?? 0),
  };
}

// 진행 중(퇴근 미기록) 기록. 자정을 넘긴 근무도 같은 행을 이어서 쓰므로 날짜로 자르지 않습니다.
async function findOpenRecord(employeeId) {
  const { rows } = await pool.query(
    `select * from public.staff_attendance
      where employee_id = $1 and clock_out_at is null
      order by work_date desc, clock_in_at desc
      limit 1`,
    [employeeId]
  );

  return mapRecord(rows[0]);
}

async function findTodayRecord(employeeId) {
  const { rows } = await pool.query(
    `select * from public.staff_attendance
      where employee_id = $1
        and work_date = (now() at time zone 'Asia/Seoul')::date
      limit 1`,
    [employeeId]
  );

  return mapRecord(rows[0]);
}

// 화면이 "지금 내 상태"로 보여 줄 기록.
// 자정을 넘겨 근무 중이면 오늘 날짜 행이 없으므로, 진행 중인 기록을 먼저 돌려줍니다.
// (오늘 행만 보면 00시 이후에 퇴근 버튼이 사라져 기록이 영영 열린 채로 남습니다.)
async function findCurrentRecord(employeeId) {
  const open = await findOpenRecord(employeeId);

  if (open) {
    return open;
  }

  return findTodayRecord(employeeId);
}

// 한국 시간 기준 오늘 날짜(YYYY-MM-DD).
function seoulToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const map = {};

  for (const part of parts) {
    map[part.type] = part.value;
  }

  return `${map.year}-${map.month}-${map.day}`;
}

function shiftDays(dateText, days) {
  const [year, month, day] = String(dateText || "")
    .slice(0, 10)
    .split("-")
    .map(Number);

  if (!year || !month || !day) {
    return "";
  }

  const at = new Date(Date.UTC(year, month - 1, day));

  at.setUTCDate(at.getUTCDate() + days);

  return at.toISOString().slice(0, 10);
}

function shortKoreanDate(value) {
  const text = toDateString(value) || "";
  const [, , month, day] = text.match(/^(\d{4})-(\d{2})-(\d{2})$/) || [];

  if (!month) {
    return text;
  }

  return `${Number(month)}월 ${Number(day)}일`;
}

const seoulClockFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function shortKoreanTime(value) {
  if (!value) {
    return "";
  }

  return seoulClockFormat.format(new Date(value));
}

function normalizeAutoBreak(minutes, settings) {
  const worked = Math.max(0, Math.floor(minutes));
  const auto = Math.max(0, Number(settings.autoBreakMinutes ?? 0));
  const threshold = Math.max(0, Number(settings.autoBreakOverMinutes ?? 0));

  if (auto === 0) {
    return 0;
  }

  if (threshold === 0 || worked >= threshold) {
    return auto;
  }

  return 0;
}

function assertEmployee(employee) {
  if (!employee?.id) {
    throw new HttpError(401, "HJ401", "로그인이 필요해요.");
  }
}

/** 출근. 이미 진행 중이거나 오늘 기록이 있으면 거절합니다. */
export async function clockIn(input = {}, employee = null, ip = "") {
  assertEmployee(employee);

  const settings = await loadSettings();
  const geo = assertGeofence(input, settings, "출근");

  const open = await findOpenRecord(employee.id);

  if (open) {
    // 하루 이상 지난 미퇴근 기록은 그대로 두면 출근이 영영 막히므로, 정정으로 정리하도록 안내합니다.
    const stale = Boolean(
      open.workDate && open.workDate < shiftDays(seoulToday(), -1)
    );

    throw new HttpError(
      409,
      "HJ409",
      stale
        ? `${shortKoreanDate(open.workDate)} ${shortKoreanTime(
            open.clockInAt
          )} 출근 기록이 아직 퇴근 처리되지 않았어요. 근태 관리 → 정정 요청에서 먼저 정리해 주세요.`
        : `이미 출근 처리되어 있어요(${shortKoreanDate(
            open.workDate
          )} ${shortKoreanTime(open.clockInAt)} 출근). 퇴근 후 다시 출근할 수 있어요.`
    );
  }

  if (await findTodayRecord(employee.id)) {
    throw new HttpError(
      409,
      "HJ409",
      "오늘 출근 기록이 이미 있어요. 기록을 고쳐야 하면 정정을 요청해 주세요."
    );
  }

  const { rows } = await pool.query(
    `insert into public.staff_attendance
       (id, employee_id, employee_name, work_date, clock_in_at, status, source,
        clock_in_lat, clock_in_lng, clock_in_accuracy_m, clock_in_distance_m, clock_in_ip,
        created_by)
     values ($1, $2, $3, (now() at time zone 'Asia/Seoul')::date, now(), 'WORKING', 'SELF',
             $4, $5, $6, $7, $8, $9)
     returning *`,
    [
      randomUUID(),
      employee.id,
      employee.name || "",
      geo.lat,
      geo.lng,
      geo.accuracy === null ? null : Math.round(geo.accuracy),
      geo.distance,
      String(ip || "").slice(0, 100),
      employee.loginId || "",
    ]
  );

  await writeAuditLog({
    employee,
    action: "ATTENDANCE_CLOCK_IN",
    targetType: "attendance",
    targetId: rows[0].id,
    detail: {
      workDate: rows[0].work_date,
      distance: geo.distance,
      accuracy: geo.accuracy,
      geofenceSkipped: geo.skipped,
    },
    ip,
  });

  return mapRecord(rows[0]);
}

/** 퇴근. 진행 중인 기록이 없으면 거절합니다. */
export async function clockOut(input = {}, employee = null, ip = "") {
  assertEmployee(employee);

  const settings = await loadSettings();
  const geo = assertGeofence(input, settings, "퇴근");
  const open = await findOpenRecord(employee.id);

  if (!open) {
    throw new HttpError(
      409,
      "HJ409",
      "출근 기록이 없어요. 먼저 출근하기를 눌러 주세요."
    );
  }

  const rawMinutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(open.clockInAt).getTime()) / 60000)
  );
  const breakMinutes = normalizeAutoBreak(rawMinutes, settings);
  const workMinutes = Math.max(0, rawMinutes - breakMinutes);

  const { rows } = await pool.query(
    `update public.staff_attendance
        set clock_out_at = now(),
            break_minutes = $2,
            work_minutes = $3,
            status = 'DONE',
            clock_out_lat = $4,
            clock_out_lng = $5,
            clock_out_accuracy_m = $6,
            clock_out_distance_m = $7,
            clock_out_ip = $8,
            updated_at = now()
      where id = $1
      returning *`,
    [
      open.id,
      breakMinutes,
      workMinutes,
      geo.lat,
      geo.lng,
      geo.accuracy === null ? null : Math.round(geo.accuracy),
      geo.distance,
      String(ip || "").slice(0, 100),
    ]
  );

  await writeAuditLog({
    employee,
    action: "ATTENDANCE_CLOCK_OUT",
    targetType: "attendance",
    targetId: open.id,
    detail: {
      workDate: rows[0].work_date,
      workMinutes,
      breakMinutes,
      distance: geo.distance,
    },
    ip,
  });

  return mapRecord(rows[0]);
}

/** 대시보드 카드용: 내 오늘 기록 + 이번 달/주 합계 (+ 권한이 있으면 동료 현황). */
export async function attendanceForEmployee(employee, { includeColleagues = false } = {}) {
  assertEmployee(employee);

  const [today, summary, settings] = await Promise.all([
    findCurrentRecord(employee.id),
    attendanceSummaryFor(employee.id),
    loadSettings(),
  ]);

  const recent = await pool.query(
    `select * from public.staff_attendance
      where employee_id = $1
        and work_date >= (now() at time zone 'Asia/Seoul')::date - interval '35 days'
      order by work_date desc
      limit 40`,
    [employee.id]
  );

  let colleagues = [];

  if (includeColleagues) {
    const { rows } = await pool.query(
      `with today as (
         select (now() at time zone 'Asia/Seoul')::date as day
       )
       select a.employee_id, a.employee_name, a.work_date, a.clock_in_at, a.clock_out_at,
              a.work_minutes, e.name as account_name
         from public.staff_attendance a
         left join public.employees e on e.id = a.employee_id
         cross join today t
        where a.work_date >= t.day - 1
          and (a.work_date = t.day or a.clock_out_at is null)
        order by a.clock_in_at asc`
    );

    colleagues = rows.map((row) => ({
      employeeId: row.employee_id,
      employeeName: row.account_name || row.employee_name || "",
      workDate: toDateString(row.work_date),
      clockInAt: row.clock_in_at,
      clockOutAt: row.clock_out_at,
      workMinutes: row.work_minutes === null ? null : Number(row.work_minutes),
      working: row.clock_out_at === null,
    }));
  }

  return {
    today,
    summary,
    recent: recent.rows.map(mapRecord),
    colleagues,
    store: {
      configured: settings.storeLat !== null && settings.storeLng !== null,
      geofenceMode: settings.geofenceMode,
      radiusM: settings.geofenceRadiusM,
      maxAccuracyM: settings.maxAccuracyM,
    },
  };
}

/** 근태 화면 첫 탭: 오늘 전 직원 현황(재직자 전부 + 오늘 기록, 자정을 넘긴 근무 포함). */
export async function listToday() {
  const { rows } = await pool.query(
    `with today as (
       select (now() at time zone 'Asia/Seoul')::date as day
     )
     select e.id as employee_id, e.name, e.title, e.role, e.login_id,
            a.id as record_id, a.work_date, a.clock_in_at, a.clock_out_at,
            a.break_minutes, a.work_minutes, a.status, a.source, a.note
       from public.employees e
       cross join today t
       left join lateral (
         select * from public.staff_attendance s
          where s.employee_id = e.id
            and s.work_date >= t.day - 1
            and (s.work_date = t.day or s.clock_out_at is null)
          order by (s.clock_out_at is null) desc, s.work_date desc
          limit 1
       ) a on true
      where e.is_active = true
      order by e.role, e.name`
  );

  return rows.map((row) => ({
    employeeId: row.employee_id,
    name: row.name || row.login_id,
    title: row.title || "",
    role: row.role,
    recordId: row.record_id,
    workDate: toDateString(row.work_date),
    clockInAt: row.clock_in_at,
    clockOutAt: row.clock_out_at,
    breakMinutes: row.break_minutes === null ? null : Number(row.break_minutes),
    workMinutes: row.work_minutes === null ? null : Number(row.work_minutes),
    status: row.status || "",
    source: row.source || "",
    note: row.note || "",
  }));
}

function readDate(value, label) {
  const text = String(value ?? "").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw badRequest(`${label}를 YYYY-MM-DD 형식으로 넣어 주세요.`);
  }

  return text;
}

function readTime(value, label) {
  const text = String(value ?? "").trim();

  if (!/^\d{2}:\d{2}$/.test(text)) {
    throw badRequest(`${label}를 HH:MM 형식으로 넣어 주세요.`);
  }

  return text;
}

/** 날짜 + 시각(HH:MM)을 한국 시간 timestamptz 로 바꿉니다. 자정 넘김은 다음 날로 계산. */
async function resolveTimes({ workDate, clockInTime, clockOutTime }) {
  const { rows } = await pool.query(
    `with t as (
       select ($1::date + $2::time) at time zone 'Asia/Seoul' as in_at,
              ($1::date + $3::time) at time zone 'Asia/Seoul' as out_at_raw
     )
     select in_at,
            case when out_at_raw <= in_at then out_at_raw + interval '1 day' else out_at_raw end as out_at
       from t`,
    [workDate, clockInTime, clockOutTime]
  );

  return { inAt: rows[0].in_at, outAt: rows[0].out_at };
}

export async function listRecords({ from = "", to = "", employeeId = "" } = {}) {
  const start = String(from || "").trim();
  const end = String(to || "").trim();

  const { rows } = await pool.query(
    `select a.*, e.name as account_name
       from public.staff_attendance a
       left join public.employees e on e.id = a.employee_id
      where ($1::date is null or a.work_date >= $1::date)
        and ($2::date is null or a.work_date <= $2::date)
        and ($3::text is null or a.employee_id = $3::text)
      order by a.work_date desc, a.clock_in_at desc
      limit 400`,
    [start || null, end || null, String(employeeId || "").trim() || null]
  );

  return rows.map((row) => ({
    ...mapRecord(row),
    employeeName: row.account_name || row.employee_name || "",
  }));
}

export async function summarizeMonth(month = "") {
  const target = /^\d{4}-\d{2}$/.test(String(month || "").trim())
    ? String(month).trim()
    : null;

  const { rows } = await pool.query(
    `with base as (
       select coalesce($1::date, (now() at time zone 'Asia/Seoul')::date) as anchor
     ), bounds as (
       select date_trunc('month', anchor)::date as start_on,
              (date_trunc('month', anchor) + interval '1 month - 1 day')::date as end_on
         from base
     )
     select e.id as employee_id, e.name, e.title, e.role,
            count(a.id) filter (where a.work_minutes is not null) as days,
            coalesce(sum(a.work_minutes), 0) as minutes,
            coalesce(sum(a.break_minutes), 0) as break_minutes,
            count(a.id) filter (where a.clock_out_at is null) as open_count
       from public.employees e
       cross join bounds b
       left join public.staff_attendance a
              on a.employee_id = e.id
             and a.work_date between b.start_on and b.end_on
      where e.is_active = true
      group by e.id, e.name, e.title, e.role
      order by e.role, e.name`,
    [target ? `${target}-01` : null]
  );

  return rows.map((row) => ({
    employeeId: row.employee_id,
    name: row.name,
    title: row.title || "",
    role: row.role,
    days: Number(row.days ?? 0),
    minutes: Number(row.minutes ?? 0),
    breakMinutes: Number(row.break_minutes ?? 0),
    openCount: Number(row.open_count ?? 0),
  }));
}

/** 관리자 대리 기록/수정. 사유가 있어야 하고 감사 로그에 남깁니다. */
export async function saveRecord(input = {}, employee = null, ip = "") {
  assertEmployee(employee);

  const employeeId = String(input.employeeId ?? "").trim();

  if (!employeeId) {
    throw badRequest("기록할 직원을 선택해 주세요.");
  }

  const reason = String(input.reason ?? input.note ?? "").trim();

  if (reason.length < 2) {
    throw badRequest("왜 대신 기록하는지 사유를 적어 주세요.");
  }

  const workDate = readDate(input.workDate, "근무일");
  const clockInTime = readTime(input.clockInTime, "출근 시각");
  const hasOut = String(input.clockOutTime ?? "").trim().length > 0;
  const clockOutTime = hasOut ? readTime(input.clockOutTime, "퇴근 시각") : "";
  const breakMinutes = Math.max(0, Math.round(Number(input.breakMinutes ?? 0) || 0));

  const target = await pool.query(
    `select id, name from public.employees where id = $1`,
    [employeeId]
  );

  if (!target.rows[0]) {
    throw new HttpError(404, "HJ404", "직원을 찾을 수 없어요.");
  }

  // 퇴근 없이 저장하면 그 직원의 "근무 중" 기록이 됩니다.
  // 한 사람에게 근무 중 기록은 하나만 둘 수 있어(부분 유니크 인덱스) 먼저 확인합니다.
  if (!hasOut) {
    const openElsewhere = await pool.query(
      `select work_date::text as work_date
         from public.staff_attendance
        where employee_id = $1
          and clock_out_at is null
          and work_date <> $2::date
        limit 1`,
      [employeeId, workDate]
    );

    if (openElsewhere.rows[0]) {
      throw new HttpError(
        409,
        "HJ409",
        `${openElsewhere.rows[0].work_date} 기록에 퇴근 시각이 비어 있어요. 그 기록의 퇴근 시각을 먼저 채워 주세요.`
      );
    }
  }

  const times = hasOut
    ? await resolveTimes({ workDate, clockInTime, clockOutTime })
    : null;
  const inAt = times
    ? times.inAt
    : (
        await pool.query(
          `select ($1::date + $2::time) at time zone 'Asia/Seoul' as at`,
          [workDate, clockInTime]
        )
      ).rows[0].at;
  const workMinutes =
    times === null
      ? null
      : Math.max(
          0,
          Math.floor(
            (new Date(times.outAt).getTime() - new Date(times.inAt).getTime()) / 60000
          ) - breakMinutes
        );

  const { rows } = await pool.query(
    `insert into public.staff_attendance
       (id, employee_id, employee_name, work_date, clock_in_at, clock_out_at,
        break_minutes, work_minutes, status, source, note, created_by, updated_at)
     values ($1, $2, $3, $4::date, $5::timestamptz, $6::timestamptz,
             $7, $8, $9, 'ADMIN', $10, $11, now())
     on conflict (employee_id, work_date) do update
        set clock_in_at = excluded.clock_in_at,
            clock_out_at = excluded.clock_out_at,
            break_minutes = excluded.break_minutes,
            work_minutes = excluded.work_minutes,
            status = excluded.status,
            source = 'ADMIN',
            note = excluded.note,
            updated_at = now()
     returning *`,
    [
      randomUUID(),
      employeeId,
      target.rows[0].name || "",
      workDate,
      inAt,
      times ? times.outAt : null,
      breakMinutes,
      workMinutes,
      times ? "CORRECTED" : "WORKING",
      String(input.note ?? input.reason ?? "").trim().slice(0, 500),
      employee.loginId || "",
    ]
  );

  await writeAuditLog({
    employee,
    action: "ATTENDANCE_ADMIN_RECORD",
    targetType: "attendance",
    targetId: rows[0].id,
    detail: { employeeId, workDate, clockInTime, clockOutTime, breakMinutes, reason },
    ip,
  });

  return mapRecord(rows[0]);
}

export async function listCorrections({ status = "", employeeId = null } = {}) {
  const filter = String(status || "").trim().toUpperCase();

  const { rows } = await pool.query(
    `select c.*, e.name as account_name
       from public.staff_attendance_corrections c
       left join public.employees e on e.id = c.employee_id
      where ($1::text is null or c.status = $1::text)
        and ($2::text is null or c.employee_id = $2::text)
      order by case when c.status = 'PENDING' then 0 else 1 end, c.created_at desc
      limit 200`,
    [filter || null, employeeId]
  );

  return rows.map((row) => ({
    ...mapCorrection(row),
    employeeName: row.account_name || row.employee_name || "",
  }));
}

export async function requestCorrection(input = {}, employee = null, ip = "") {
  assertEmployee(employee);

  const workDate = readDate(input.workDate, "근무일");
  const clockInTime = readTime(input.clockInTime, "출근 시각");
  const hasOut = String(input.clockOutTime ?? "").trim().length > 0;
  const clockOutTime = hasOut ? readTime(input.clockOutTime, "퇴근 시각") : "";
  const reason = String(input.reason ?? "").trim();

  if (reason.length < 2) {
    throw badRequest("정정이 필요한 이유를 적어 주세요.");
  }

  const times = hasOut ? await resolveTimes({ workDate, clockInTime, clockOutTime }) : null;
  const inAt = times
    ? times.inAt
    : (
        await pool.query(
          `select ($1::date + $2::time) at time zone 'Asia/Seoul' as at`,
          [workDate, clockInTime]
        )
      ).rows[0].at;

  const existing = await pool.query(
    `select id from public.staff_attendance where employee_id = $1 and work_date = $2::date`,
    [employee.id, workDate]
  );

  const { rows } = await pool.query(
    `insert into public.staff_attendance_corrections
       (id, attendance_id, employee_id, employee_name, work_date,
        requested_clock_in_at, requested_clock_out_at, reason, status, requested_by)
     values ($1, $2, $3, $4, $5::date, $6::timestamptz, $7::timestamptz, $8, 'PENDING', $9)
     returning *`,
    [
      randomUUID(),
      existing.rows[0]?.id || null,
      employee.id,
      employee.name || "",
      workDate,
      inAt,
      times ? times.outAt : null,
      reason.slice(0, 500),
      employee.loginId || "",
    ]
  );

  await writeAuditLog({
    employee,
    action: "ATTENDANCE_CORRECTION_REQUEST",
    targetType: "attendance_correction",
    targetId: rows[0].id,
    detail: { workDate, clockInTime, clockOutTime, reason },
    ip,
  });

  return mapCorrection(rows[0]);
}

export async function decideCorrection(id, input = {}, employee = null, ip = "") {
  assertEmployee(employee);

  const decision = String(input.status || "").trim().toUpperCase();

  if (!["APPROVED", "REJECTED"].includes(decision)) {
    throw badRequest("승인 또는 반려만 고를 수 있어요.");
  }

  const note = String(input.note ?? "").trim();

  if (decision === "REJECTED" && note.length < 2) {
    throw badRequest("반려하는 이유를 적어 주세요.");
  }

  const found = await pool.query(
    `select * from public.staff_attendance_corrections where id = $1`,
    [id]
  );
  const correction = found.rows[0];

  if (!correction) {
    throw new HttpError(404, "HJ404", "정정 요청을 찾을 수 없어요.");
  }

  if (correction.status !== "PENDING") {
    throw new HttpError(409, "HJ409", "이미 처리된 정정 요청이에요.");
  }

  if (decision === "APPROVED" && correction.requested_clock_out_at) {
    const inAt = correction.requested_clock_in_at;
    const outAt = correction.requested_clock_out_at;
    const workMinutes = Math.max(
      0,
      Math.floor((new Date(outAt).getTime() - new Date(inAt).getTime()) / 60000)
    );

    await pool.query(
      `insert into public.staff_attendance
         (id, employee_id, employee_name, work_date, clock_in_at, clock_out_at,
          work_minutes, status, source, note, created_by, updated_at)
       values ($1, $2, $3, $4::date, $5::timestamptz, $6::timestamptz,
               $7, 'CORRECTED', 'ADMIN', $8, $9, now())
       on conflict (employee_id, work_date) do update
          set clock_in_at = excluded.clock_in_at,
              clock_out_at = excluded.clock_out_at,
              work_minutes = excluded.work_minutes,
              status = 'CORRECTED',
              source = 'ADMIN',
              note = excluded.note,
              updated_at = now()`,
      [
        randomUUID(),
        correction.employee_id,
        correction.employee_name || "",
        correction.work_date,
        inAt,
        outAt,
        workMinutes,
        `정정 승인: ${correction.reason || ""}`.slice(0, 500),
        employee.loginId || "",
      ]
    );
  }

  const { rows } = await pool.query(
    `update public.staff_attendance_corrections
        set status = $2,
            decided_by = $3,
            decided_at = now(),
            decision_note = $4
      where id = $1
      returning *`,
    [id, decision, employee.name || employee.loginId || "", note.slice(0, 500)]
  );

  await writeAuditLog({
    employee,
    action:
      decision === "APPROVED"
        ? "ATTENDANCE_CORRECTION_APPROVE"
        : "ATTENDANCE_CORRECTION_REJECT",
    targetType: "attendance_correction",
    targetId: id,
    detail: { note, employeeId: correction.employee_id, workDate: correction.work_date },
    ip,
  });

  return mapCorrection(rows[0]);
}

export async function getSettings() {
  const settings = await loadSettings();
  const { rows } = await pool.query(
    `select updated_by, updated_at from public.staff_attendance_settings where id = true`
  );

  return {
    ...settings,
    updatedBy: rows[0]?.updated_by || "",
    updatedAt: rows[0]?.updated_at || null,
  };
}

export async function updateSettings(input = {}, employee = null, ip = "") {
  assertEmployee(employee);

  const current = await loadSettings();
  const hasLat = hasCoordinateField(input, "storeLat");
  const hasLng = hasCoordinateField(input, "storeLng");
  let nextLat = current.storeLat;
  let nextLng = current.storeLng;

  if (hasLat || hasLng) {
    if (!hasLat || !hasLng) {
      throw badRequest("매장 위도와 경도를 함께 보내 주세요.");
    }

    const latEmpty = isEmptyCoordinate(input.storeLat);
    const lngEmpty = isEmptyCoordinate(input.storeLng);

    if (latEmpty && lngEmpty) {
      // 두 값을 모두 비우면 "매장 위치 미설정" 상태로 돌아갑니다.
      nextLat = null;
      nextLng = null;
    } else if (latEmpty || lngEmpty) {
      throw badRequest("매장 위도와 경도를 모두 넣거나, 둘 다 비워 주세요.");
    } else {
      nextLat = readStoreCoordinate(input.storeLat, 90);
      nextLng = readStoreCoordinate(input.storeLng, 180);

      if (nextLat === null) {
        throw badRequest(
          "매장 위도는 -90 이상 90 이하 숫자로 넣어 주세요. (예: 37.517200)"
        );
      }

      if (nextLng === null) {
        throw badRequest(
          "매장 경도는 -180 이상 180 이하 숫자로 넣어 주세요. (예: 127.047300)"
        );
      }
    }
  }

  const mode = String(input.geofenceMode ?? current.geofenceMode).trim().toUpperCase();

  if (!["OFF", "WARN", "BLOCK"].includes(mode)) {
    throw badRequest("위치 확인 방식은 OFF·WARN·BLOCK 중 하나여야 해요.");
  }

  const radius = Math.round(Number(input.geofenceRadiusM ?? current.geofenceRadiusM));

  if (!Number.isFinite(radius) || radius < 10 || radius > 5000) {
    throw badRequest("반경은 10m 이상 5000m 이하로 정해 주세요.");
  }

  const maxAccuracy = Math.round(Number(input.maxAccuracyM ?? current.maxAccuracyM));

  if (!Number.isFinite(maxAccuracy) || maxAccuracy < 20 || maxAccuracy > 2000) {
    throw badRequest("허용 정확도는 20m 이상 2000m 이하로 정해 주세요.");
  }

  const autoBreak = Math.round(Number(input.autoBreakMinutes ?? current.autoBreakMinutes));
  const autoBreakOver = Math.round(
    Number(input.autoBreakOverMinutes ?? current.autoBreakOverMinutes)
  );

  if (!Number.isFinite(autoBreak) || autoBreak < 0 || autoBreak > 480) {
    throw badRequest("자동 휴게 시간은 0분 이상 480분 이하로 정해 주세요.");
  }

  if (!Number.isFinite(autoBreakOver) || autoBreakOver < 0 || autoBreakOver > 1440) {
    throw badRequest("자동 휴게 기준은 0분 이상 1440분 이하로 정해 주세요.");
  }

  const standardStart = String(
    input.standardStartTime ?? current.standardStartTime
  ).trim();

  if (standardStart && !/^\d{2}:\d{2}$/.test(standardStart)) {
    throw badRequest("기준 출근 시각은 HH:MM 형식으로 넣어 주세요.");
  }

  const { rows } = await pool.query(
    `update public.staff_attendance_settings
        set store_lat = $1,
            store_lng = $2,
            geofence_radius_m = $3,
            geofence_mode = $4,
            max_accuracy_m = $5,
            auto_break_minutes = $6,
            auto_break_over_minutes = $7,
            standard_start_time = $8,
            updated_by = $9,
            updated_at = now()
      where id = true
      returning *`,
    [
      nextLat,
      nextLng,
      radius,
      mode,
      maxAccuracy,
      autoBreak,
      autoBreakOver,
      standardStart,
      employee.loginId || "",
    ]
  );

  await writeAuditLog({
    employee,
    action: "ATTENDANCE_SETTINGS_UPDATE",
    targetType: "attendance_settings",
    targetId: "settings",
    detail: {
      mode,
      radius,
      maxAccuracy,
      autoBreak,
      autoBreakOver,
      standardStart,
      storeLat: nextLat,
      storeLng: nextLng,
    },
    ip,
  });

  return mapSettings(rows[0]);
}
