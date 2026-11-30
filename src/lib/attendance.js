import { apiGet, apiPatch, apiPost, apiRequest } from "./api.js";

// 위치는 "버튼을 누른 순간" 한 번만 확인합니다. 상시 추적하지 않습니다.
export function readDeviceLocation() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("이 기기에서는 위치 확인을 지원하지 않습니다."));

      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null,
          capturedAt: new Date().toISOString(),
        });
      },
      (error) => {
        const code = error?.code;

        if (code === 1) {
          reject(
            new Error(
              "위치 권한이 꺼져 있어 출퇴근을 기록할 수 없습니다. 브라우저에서 위치 권한을 허용해 주세요."
            )
          );

          return;
        }

        if (code === 3) {
          reject(
            new Error(
              "위치 확인 시간이 초과되었습니다. 잠시 후 다시 시도하거나 매장 안에서 다시 눌러 주세요."
            )
          );

          return;
        }

        reject(
          new Error(
            "위치를 확인하지 못했습니다. GPS·Wi-Fi 를 켜고 다시 시도하거나 사장·최윤희에게 대리 기록을 요청해 주세요."
          )
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}

export function fetchMyAttendance() {
  return apiGet("/api/attendance/me");
}

export function fetchTodayAttendance() {
  return apiGet("/api/attendance/today");
}

export function fetchAttendanceRecords({ from, to, employeeId } = {}) {
  const params = new URLSearchParams();

  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (employeeId) params.set("employeeId", employeeId);

  const query = params.toString();

  return apiGet(`/api/attendance/records${query ? `?${query}` : ""}`);
}

export function fetchAttendanceSummary(month) {
  return apiGet(
    `/api/attendance/summary?month=${encodeURIComponent(month || "")}`
  );
}

export function saveAttendanceRecord(payload) {
  return apiRequest("/api/attendance/records", {
    method: "PUT",
    body: payload,
  });
}

export function fetchCorrections({ status } = {}) {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";

  return apiGet(`/api/attendance/corrections${query}`);
}

export function createCorrection(payload) {
  return apiPost("/api/attendance/corrections", payload);
}

export function decideCorrection(id, payload) {
  return apiPost(
    `/api/attendance/corrections/${encodeURIComponent(id)}/decide`,
    payload
  );
}

export function fetchAttendanceSettings() {
  return apiGet("/api/attendance/settings");
}

export function saveAttendanceSettings(payload) {
  return apiPatch("/api/attendance/settings", payload);
}

export function clockInWithLocation(location) {
  return apiPost("/api/attendance/clock-in", {
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
    accuracy: location?.accuracy ?? null,
  });
}

export function clockOutWithLocation(location) {
  return apiPost("/api/attendance/clock-out", {
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
    accuracy: location?.accuracy ?? null,
  });
}

export function formatMinutes(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const rest = total % 60;

  if (hours <= 0) return `${rest}분`;

  return rest > 0 ? `${hours}시간 ${rest}분` : `${hours}시간`;
}

export function formatClockTime(value) {
  if (!value) return "—";

  const at = new Date(value);

  if (Number.isNaN(at.getTime())) return "—";

  return at.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatKoreanDate(value) {
  // "2026-11-20" 같은 날짜만 있는 값은 UTC 자정으로 해석되어
  // 시간대에 따라 하루 밀려 보일 수 있어서 직접 자릿수로 읽습니다.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const [year, month, day] = value.trim().split("-");

    return `${Number(year)}년 ${month}월 ${day}일 (${
      ["일", "월", "화", "수", "목", "금", "토"][
        new Date(`${value.trim()}T00:00:00`).getDay()
      ]
    })`;
  }

  const at = value ? new Date(value) : new Date();

  if (Number.isNaN(at.getTime())) return "";

  const weekday = ["일", "월", "화", "수", "목", "금", "토"][at.getDay()];

  return `${at.getFullYear()}년 ${String(at.getMonth() + 1).padStart(
    2,
    "0"
  )}월 ${String(at.getDate()).padStart(2, "0")}일 (${weekday})`;
}

// 서버와 같은 기준(한국 시간)으로 오늘 날짜 키를 만듭니다.
// 자정을 넘긴 근무는 work_date 가 전일이라, 기기 시간대에 기대면 하루가 밀릴 수 있습니다.
const seoulDateKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayKeyInSeoul() {
  const map = {};

  for (const part of seoulDateKeyFormat.formatToParts(new Date())) {
    map[part.type] = part.value;
  }

  return `${map.year}-${map.month}-${map.day}`;
}

// "2026-11-29" → "11월 29일"
export function formatShortKoreanDate(value) {
  const text = String(value ?? "").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";

  const [, month, day] = text.split("-");

  return `${Number(month)}월 ${Number(day)}일`;
}

// 자정을 넘긴 기록(work_date ≠ 오늘)인지 확인합니다.
export function isCarriedOver(record) {
  if (!record?.workDate) return false;

  return record.workDate !== todayKeyInSeoul();
}
