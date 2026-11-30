// P22 — 사내 메신저 API/표시 도우미.
import {
  PUBLIC_API_KEY,
  apiGet,
  apiPatch,
  apiPost,
  apiRequest,
  apiSendBinary,
} from "@/lib/api.js";

export const MESSAGE_KIND_LABELS = {
  TEXT: "텍스트",
  IMAGE: "사진",
  VIDEO: "동영상",
  AUDIO: "음성",
  FILE: "파일",
  SYSTEM: "안내",
};

export const NOTIFY_MODES = [
  { value: "ALL", label: "모든 메시지 알림" },
  { value: "MENTION", label: "나를 부를 때만" },
  { value: "OFF", label: "이 방 알림 끄기" },
];

export const DRAWER_TABS = [
  { value: "IMAGE", label: "사진" },
  { value: "VIDEO", label: "동영상" },
  { value: "AUDIO", label: "음성" },
  { value: "FILE", label: "파일" },
  { value: "LINK", label: "링크" },
];

// ── 조회 ────────────────────────────────────────────────────────────────────
export function fetchOverview() {
  return apiGet("/api/chat/overview");
}

export function fetchRooms() {
  return apiGet("/api/chat/rooms");
}

export function fetchRoom(roomId) {
  return apiGet(`/api/chat/rooms/${encodeURIComponent(roomId)}`);
}

export function createRoom(payload) {
  return apiPost("/api/chat/rooms", payload);
}

export function updateRoom(roomId, payload) {
  return apiPatch(`/api/chat/rooms/${encodeURIComponent(roomId)}`, payload);
}

export function fetchMessages(roomId, { before = "", limit = 40 } = {}) {
  const query = new URLSearchParams({ limit: String(limit) });

  if (before) query.set("before", before);

  return apiGet(
    `/api/chat/rooms/${encodeURIComponent(roomId)}/messages?${query.toString()}`
  );
}

export function sendMessage(roomId, payload) {
  return apiPost(
    `/api/chat/rooms/${encodeURIComponent(roomId)}/messages`,
    payload
  );
}

export async function fetchUnread() {
  // 서버는 { unread: { total, rooms } } 형태로 감싸서 돌려줍니다.
  const data = await apiGet("/api/chat/unread");

  return data?.unread ?? { total: 0, rooms: [] };
}

export function markRoomRead(roomId) {
  return apiPost(`/api/chat/rooms/${encodeURIComponent(roomId)}/read`, {});
}

export function setNotifyMode(roomId, mode) {
  return apiPost(`/api/chat/rooms/${encodeURIComponent(roomId)}/notify-mode`, {
    mode,
  });
}

export function pinRoom(roomId, pinned) {
  return apiPost(`/api/chat/rooms/${encodeURIComponent(roomId)}/pin`, {
    pinned,
  });
}

export function deleteMessage(messageId) {
  return apiRequest(`/api/chat/messages/${encodeURIComponent(messageId)}`, {
    method: "DELETE",
  });
}

export function setRoomNotice(roomId, messageId) {
  return apiPost(`/api/chat/rooms/${encodeURIComponent(roomId)}/notice`, {
    messageId,
  });
}

export function togglePinMessage(roomId, messageId) {
  return apiPost(`/api/chat/rooms/${encodeURIComponent(roomId)}/pins`, {
    messageId,
  });
}

export function fetchDrawer(roomId, kind = "") {
  const query = kind ? `?kind=${encodeURIComponent(kind)}` : "";

  return apiGet(`/api/chat/rooms/${encodeURIComponent(roomId)}/drawer${query}`);
}

export function fetchTalkBoard(roomId) {
  return apiGet(`/api/chat/rooms/${encodeURIComponent(roomId)}/board`);
}

export function searchMessages(keyword) {
  return apiGet(`/api/chat/search?q=${encodeURIComponent(keyword)}`);
}

export function fetchEmployees() {
  return apiGet("/api/chat/employees");
}

// ── 예약 메시지 ─────────────────────────────────────────────────────────────
export function fetchScheduled(roomId = "") {
  const query = roomId ? `?roomId=${encodeURIComponent(roomId)}` : "";

  return apiGet(`/api/chat/scheduled${query}`);
}

export function createScheduled(payload) {
  return apiPost("/api/chat/scheduled", payload);
}

export function cancelScheduled(id) {
  return apiRequest(`/api/chat/scheduled/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// ── 파일 ────────────────────────────────────────────────────────────────────
export function fileUrl(storageName) {
  const name = encodeURIComponent(String(storageName || ""));
  const key = PUBLIC_API_KEY
    ? `?apikey=${encodeURIComponent(PUBLIC_API_KEY)}`
    : "";

  return `/api/chat/files/${name}${key}`;
}

async function mediaMeta(file, kind) {
  if (kind === "IMAGE") {
    return new Promise((resolve) => {
      const image = new Image();
      const url = URL.createObjectURL(file);

      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ width: image.naturalWidth, height: image.naturalHeight });
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({});
      };
      image.src = url;
    });
  }

  if (kind === "VIDEO" || kind === "AUDIO") {
    return new Promise((resolve) => {
      const element = document.createElement(
        kind === "VIDEO" ? "video" : "audio"
      );
      const url = URL.createObjectURL(file);

      element.preload = "metadata";
      element.onloadedmetadata = () => {
        const durationMs = Number.isFinite(element.duration)
          ? Math.round(element.duration * 1000)
          : null;

        URL.revokeObjectURL(url);
        resolve({
          durationMs,
          width: kind === "VIDEO" ? element.videoWidth : null,
          height: kind === "VIDEO" ? element.videoHeight : null,
        });
      };
      element.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({});
      };
      element.src = url;
    });
  }

  return {};
}

/** 조각 업로드(6MB). 카카오톡처럼 큰 동영상도 올릴 수 있게 나눠 보냅니다. */
export async function uploadFile(file, { onProgress } = {}) {
  const started = await apiPost("/api/chat/uploads", {
    fileName: file.name || "file",
    size: file.size,
    mime: file.type || "",
  });

  try {
    const chunkSize = Number(started.chunkSize) || 6 * 1024 * 1024;
    let index = 0;

    for (let offset = 0; offset < file.size; offset += chunkSize) {
      const blob = file.slice(offset, Math.min(offset + chunkSize, file.size));

      await apiSendBinary(`/api/chat/uploads/${started.uploadId}/chunk`, blob, {
        headers: { "x-chunk-index": String(index) },
      });

      index += 1;
      onProgress?.(Math.min(0.95, (offset + blob.size) / file.size));
    }

    const meta = await mediaMeta(file, started.kind);
    const done = await apiPost(
      `/api/chat/uploads/${started.uploadId}/complete`,
      meta
    );

    onProgress?.(1);

    return done;
  } catch (error) {
    await apiRequest(`/api/chat/uploads/${started.uploadId}`, {
      method: "DELETE",
    }).catch(() => {});
    throw error;
  }
}

// ── 표시 도우미 ─────────────────────────────────────────────────────────────
export function dayKeyOf(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function formatDayLabel(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

export function formatTime(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelative(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const diff = Date.now() - date.getTime();

  if (diff < 60_000) return "방금";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}분 전`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}시간 전`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)}일 전`;

  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function formatBytes(bytes) {
  const value = Number(bytes || 0);

  if (value < 1024) return `${value}B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)}KB`;
  if (value < 1024 * 1024 * 1024)
    return `${(value / 1024 / 1024).toFixed(1)}MB`;

  return `${(value / 1024 / 1024 / 1024).toFixed(1)}GB`;
}

export function messagePreview(message) {
  if (!message) {
    return "";
  }

  const text = String(message.body || "").trim();

  if (text) {
    return text.length > 40 ? `${text.slice(0, 40)}…` : text;
  }

  const kind = message.attachments?.[0]?.kind || message.kind;

  if (kind === "IMAGE") return "사진";
  if (kind === "VIDEO") return "동영상";
  if (kind === "AUDIO") return "음성 메시지";
  if (kind === "FILE") return "파일";

  return "";
}

export function newClientId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
