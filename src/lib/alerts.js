// P17 — 직원 업무 알림(문자) API.
//
// 매장에서 "12번 테이블 진상" 같은 상황을 고른 직원에게 문자로 보냅니다.
// 본문은 서버가 만들지만, 화면 미리보기도 같은 형식이어야 해서 여기서도 조립합니다.
// (형식을 바꿀 때는 server/src/alerts.js 의 composeAlertText 도 같이 고쳐 주세요)
import { apiGet, apiPost } from "./api.js";

export const ALERT_SEND_PERMISSION = "alert.send";
export const ALERT_VIEW_PERMISSION = "alert.view";

export const ALERT_KINDS = [
  {
    value: "COMPLAINT",
    label: "진상·민원",
    emoji: "😤",
    defaultLevel: "WARN",
    message: "응대에 주의해 주세요.",
  },
  {
    value: "CALL",
    label: "손님 호출",
    emoji: "🙋",
    defaultLevel: "INFO",
    message: "손님이 직원을 찾고 있어요.",
  },
  {
    value: "CLEAN",
    label: "자리 정리",
    emoji: "🧹",
    defaultLevel: "INFO",
    message: "테이블 정리가 필요해요.",
  },
  {
    value: "STOCK",
    label: "재고 부족",
    emoji: "📦",
    defaultLevel: "INFO",
    message: "재고 확인이 필요해요.",
  },
  {
    value: "ETC",
    label: "직접 입력",
    emoji: "✏️",
    defaultLevel: "INFO",
    message: "",
  },
];

export const ALERT_LEVEL_LABELS = {
  INFO: "일반",
  WARN: "주의",
  CRITICAL: "긴급",
};

export const MAX_ALERT_MESSAGE = 300;
const MAX_ALERT_NICKNAME = 30;

export function alertKindOf(value) {
  return (
    ALERT_KINDS.find((kind) => kind.value === value) ||
    ALERT_KINDS[ALERT_KINDS.length - 1]
  );
}

// server/src/alerts.js 의 composeAlertText 와 같은 형식입니다.
export function composeAlertText({
  kind = "ETC",
  level = "",
  tableNumber = null,
  nickname = "",
  message = "",
  senderName = "",
}) {
  const kindInfo = alertKindOf(kind);
  const resolvedLevel = level || kindInfo.defaultLevel;
  const tag =
    resolvedLevel === "CRITICAL"
      ? "[혼자야·긴급]"
      : resolvedLevel === "WARN"
      ? "[혼자야·주의]"
      : "[혼자야]";
  const where = tableNumber ? `${tableNumber}번 테이블 ` : "";
  const lines = [`${tag} ${where}${kindInfo.label}`];

  if (String(nickname || "").trim()) {
    lines.push(`닉네임: ${String(nickname).trim()}`);
  }

  if (String(message || "").trim()) {
    lines.push(String(message).trim());
  }

  if (senderName) {
    lines.push(`- ${senderName}`);
  }

  return lines.join("\n");
}

// 미리보기용 문자 종류(단문 90바이트 / 장문 2000바이트 기준).
export function alertSmsTypeOf(text) {
  let bytes = 0;

  for (const char of String(text || "")) {
    bytes += char.charCodeAt(0) > 127 ? 2 : 1;
  }

  return bytes > 90 ? "LMS" : "SMS";
}

export function clampAlertNickname(value) {
  return String(value || "")
    .trim()
    .slice(0, MAX_ALERT_NICKNAME);
}

export async function fetchAlertOptions() {
  const data = await apiGet("/api/alerts/options");

  return {
    kinds: Array.isArray(data?.kinds) ? data.kinds : [],
    levels: Array.isArray(data?.levels) ? data.levels : [],
    messaging: data?.messaging || {},
  };
}

export async function fetchAlertRecipients() {
  const data = await apiGet("/api/alerts/recipients");

  return {
    recipients: Array.isArray(data?.recipients) ? data.recipients : [],
    messaging: data?.messaging || {},
  };
}

export async function fetchAlerts({ limit = 20 } = {}) {
  const data = await apiGet(`/api/alerts?limit=${encodeURIComponent(limit)}`);

  return {
    alerts: Array.isArray(data?.alerts) ? data.alerts : [],
    total: Number(data?.total) || 0,
  };
}

export function previewAlert(payload) {
  return apiPost("/api/alerts/preview", payload);
}

export function sendAlert(payload) {
  return apiPost("/api/alerts", payload);
}

export function retryAlert(alertId) {
  return apiPost(`/api/alerts/${encodeURIComponent(alertId)}/retry`, {});
}

export function formatAlertTime(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${month}.${day} ${hours}:${minutes}`;
}
