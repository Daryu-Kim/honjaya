// P24 — 손님 결제 태블릿 API 호출 도우미.
//
// 손님 결제 화면(/pay)은 기기 연결 없이 공개 API(/api/pay-display/me*)를 사용하고,
// 직원 화면(태블릿·관리자)은 직원 세션 쿠키를 apiRequest 가 credentials: "include" 로 자동 전송합니다.
import {
  API_BASE_URL,
  PUBLIC_API_KEY,
  apiGet,
  apiPost,
  apiRequest,
  apiSendBinary,
} from "@/lib/api";

export const PAY_DISPLAY_CASH_RECEIPT_TYPES = [
  { value: "PHONE", label: "휴대폰 번호" },
  { value: "BIZ", label: "사업자등록번호" },
];

export function getPayDisplayCashReceiptTypeLabel(type) {
  const normalized = String(type || "")
    .trim()
    .toUpperCase();
  return (
    PAY_DISPLAY_CASH_RECEIPT_TYPES.find((item) => item.value === normalized)
      ?.label || ""
  );
}

export async function pairPayDisplayDevice({ code, label = "" } = {}) {
  const data = await apiPost("/api/pay-display/pair", { code, label });
  return data?.device || null;
}

export function fetchPayDisplayState() {
  return apiGet("/api/pay-display/me");
}

export const PAY_DISPLAY_IDLE_IMAGE_MAX_COUNT = 12;

export function normalizePayDisplayIdleImage(value) {
  if (!value || typeof value !== "object") return null;

  const id = String(value.id || "").trim();
  const updatedAt = value.updatedAt || value.updated_at || null;
  const createdAt = value.createdAt || value.created_at || null;
  const mime = String(value.mime || value.idle_image_mime || "").trim();
  const name = String(value.name || value.idle_image_name || "").trim();
  const size = Number(value.size ?? value.idle_image_size ?? 0) || 0;
  const sortOrder = Number(value.sortOrder ?? value.sort_order ?? 0) || 0;

  if (!id && !updatedAt && !mime && !name && size <= 0) return null;

  return { id, mime, name, size, sortOrder, createdAt, updatedAt };
}

export function normalizePayDisplayIdleImages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizePayDisplayIdleImage)
    .filter((item) => Boolean(item));
}

export function getPayDisplayIdleImageUrl(value) {
  const idleImage = normalizePayDisplayIdleImage(value);

  if (!idleImage) return "";

  const query = [];

  if (idleImage.updatedAt) {
    query.push(`v=${encodeURIComponent(String(idleImage.updatedAt))}`);
  }

  if (PUBLIC_API_KEY) {
    query.push(`apikey=${encodeURIComponent(PUBLIC_API_KEY)}`);
  }

  const baseUrl = idleImage.id
    ? `${API_BASE_URL}/api/pay-display/idle-images/${encodeURIComponent(
        idleImage.id
      )}`
    : `${API_BASE_URL}/api/pay-display/idle-image`;
  const suffix = query.length ? `?${query.join("&")}` : "";

  return `${baseUrl}${suffix}`;
}

export function normalizePayDisplayIdleVideo(value) {
  if (!value || typeof value !== "object") return null;

  const id = String(value.id || "").trim();

  if (!id) return null;

  return {
    id,
    name: String(value.name || "").trim(),
    mime: String(value.mime || "").trim(),
    size: Number(value.size || 0) || 0,
    sortOrder: Number(value.sortOrder ?? value.sort_order ?? 0) || 0,
    createdAt: value.createdAt || value.created_at || null,
    updatedAt: value.updatedAt || value.updated_at || null,
  };
}

export function normalizePayDisplayIdleVideos(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizePayDisplayIdleVideo)
    .filter((item) => Boolean(item));
}

export function getPayDisplayIdleVideoUrl(value) {
  const video = normalizePayDisplayIdleVideo(value);

  if (!video) return "";

  const query = [];

  if (video.updatedAt) {
    query.push(`v=${encodeURIComponent(String(video.updatedAt))}`);
  }

  if (PUBLIC_API_KEY) {
    query.push(`apikey=${encodeURIComponent(PUBLIC_API_KEY)}`);
  }

  const baseUrl = `${API_BASE_URL}/api/pay-display/idle-videos/${encodeURIComponent(
    video.id
  )}`;

  return query.length > 0 ? `${baseUrl}?${query.join("&")}` : baseUrl;
}

export async function fetchPayDisplaySettings() {
  const data = await apiGet("/api/pay-display/settings");
  return {
    idleImage: normalizePayDisplayIdleImage(data?.idleImage),
    idleImages: normalizePayDisplayIdleImages(data?.idleImages),
    idleVideos: normalizePayDisplayIdleVideos(data?.idleVideos),
  };
}

export async function uploadPayDisplayIdleImage(file) {
  const filename = String(file?.name || "").trim();

  try {
    const data = await apiSendBinary(
      `/api/pay-display/idle-images?filename=${encodeURIComponent(filename)}`,
      file,
      { method: "POST" }
    );
    const idleImage = normalizePayDisplayIdleImage(data?.idleImage);

    if (!idleImage) {
      throw new Error("대기 화면 이미지를 등록하지 못했어요.");
    }

    return idleImage;
  } catch (error) {
    if (error?.status !== 404) throw error;
  }

  const data = await apiSendBinary(
    `/api/pay-display/idle-image?filename=${encodeURIComponent(filename)}`,
    file,
    { method: "PUT" }
  );
  const idleImage = normalizePayDisplayIdleImage(data?.idleImage);

  if (!idleImage) {
    throw new Error("대기 화면 이미지를 등록하지 못했어요.");
  }

  return idleImage;
}

export async function deletePayDisplayIdleImage(imageOrId) {
  const id =
    typeof imageOrId === "string"
      ? imageOrId.trim()
      : String(imageOrId?.id || "").trim();

  if (!id) {
    const data = await apiRequest("/api/pay-display/idle-image", {
      method: "DELETE",
    });
    return normalizePayDisplayIdleImage(data?.idleImage);
  }

  const data = await apiRequest(
    `/api/pay-display/idle-images/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
  return String(data?.imageId || id);
}

export async function uploadPayDisplayIdleVideo(file) {
  const filename = String(file?.name || "").trim();
  const data = await apiSendBinary(
    `/api/pay-display/idle-videos?filename=${encodeURIComponent(filename)}`,
    file,
    {
      method: "POST",
      headers: { "content-type": "application/x-pay-display-video" },
    }
  );
  const idleVideo = normalizePayDisplayIdleVideo(data?.idleVideo);

  if (!idleVideo) {
    throw new Error("대기 화면 영상을 등록하지 못했어요.");
  }

  return idleVideo;
}

export async function deletePayDisplayIdleVideo(videoId) {
  const id = String(videoId || "").trim();
  const data = await apiRequest(
    `/api/pay-display/idle-videos/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
  return String(data?.videoId || id);
}

export async function submitPayDisplaySelection(payload = {}) {
  const data = await apiPost("/api/pay-display/me/selection", payload);
  return data?.request || null;
}

export async function fetchPayDisplayPoints({ requestId, phone }) {
  const data = await apiPost("/api/pay-display/me/points", {
    requestId,
    phone,
  });
  return {
    phone: data?.phone || "",
    found: data?.found === true,
    customerName: String(data?.customerName || "").trim(),
    balance: Number(data?.balance || 0),
    maxUsable: Number(data?.maxUsable || 0),
    rules: data?.rules || null,
  };
}

export async function fetchPayDisplayRequests() {
  const data = await apiGet("/api/pay-display/requests");
  return Array.isArray(data?.requests) ? data.requests : [];
}

export async function sendPayDisplayRequest(orderSheetId) {
  const data = await apiPost("/api/pay-display/requests", { orderSheetId });
  return data?.request || null;
}

export async function cancelPayDisplayRequest(requestId) {
  const data = await apiPost(
    `/api/pay-display/requests/${encodeURIComponent(requestId)}/cancel`,
    {}
  );
  return data?.request || null;
}

export async function createPayDisplayPairingCode() {
  const data = await apiPost("/api/pay-display/pairing-codes", {});
  return { code: String(data?.code || ""), expiresAt: data?.expiresAt || null };
}

export async function fetchPayDisplayDevices() {
  const data = await apiGet("/api/pay-display/devices");
  return Array.isArray(data?.devices) ? data.devices : [];
}

export async function revokePayDisplayDevice(deviceId) {
  return apiPost(
    `/api/pay-display/devices/${encodeURIComponent(deviceId)}/revoke`,
    {}
  );
}

// P24-2 — 영수증 출력 작업(print_jobs) · 매장 프린터 에이전트.
export async function fetchPrintJobs(limit = 30) {
  const data = await apiGet(
    `/api/print-jobs?limit=${encodeURIComponent(limit)}`
  );
  return Array.isArray(data?.jobs) ? data.jobs : [];
}

export async function retryPrintJob(jobId) {
  const data = await apiPost(
    `/api/print-jobs/${encodeURIComponent(jobId)}/retry`,
    {}
  );
  return data?.job || null;
}

export async function cancelPrintJob(jobId) {
  const data = await apiPost(
    `/api/print-jobs/${encodeURIComponent(jobId)}/cancel`,
    {}
  );
  return data?.job || null;
}

export async function createTestPrintJob() {
  const data = await apiPost("/api/print-jobs/test", {});
  return data?.job || null;
}

export async function createReceiptPrintJob(orderSheetId) {
  const data = await apiPost("/api/print-jobs/receipt", { orderSheetId });
  return data?.job || null;
}
