// P24 — 손님 결제 태블릿(카운터 손님용 화면) 서비스.
//
// 흐름
//   1. 직원 태블릿에서 테이블 "결제 처리"를 누르면 payment_requests(SENT) + 주문 스냅샷을 자동 전송.
//   2. 손님은 /pay 화면을 열면(별도 기기 연결 없이) 진행 중인 계산서를 바로 보고,
//      결제 수단·포인트·영수증·현금영수증 정보를 골라 제출합니다(SELECTED).
//   3. 직원이 기존 결제 API 로 결제를 확정하면 payments.js 가 요청을 COMPLETED 로 마감하고
//      payment_receipts 에 영수증 옵션을 기록합니다.
//   4. 예전 페어링(연결 코드·기기 쿠키) 함수는 호환을 위해 남겨 두지만 /pay 흐름에서는
//      더 이상 기기를 요구하지 않습니다.
import { randomBytes, randomInt } from "node:crypto";

import { parseCookies, serializeCookie } from "./auth/cookies.js";
import { hashToken, isSecureRequest } from "./auth/sessions.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";
import { getSheetLedger, PAYMENT_METHODS } from "./payments.js";
import {
  formatPhone,
  getCustomerPoints,
  maxRedeemablePoints,
  normalizePhone,
  POINT_RULES,
} from "./points.js";

const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TTL_MINUTES = 10;
const DEVICE_COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const DEVICE_LABEL_MAX = 40;
const CUSTOMER_NOTE_MAX = 100;
const USER_AGENT_MAX = 300;
const RECENT_COMPLETED_SECONDS = 120;
const ONLINE_WINDOW_MS = 45 * 1000;
const PAIR_FAILURE_LIMIT = 15;
const PAIR_FAILURE_WINDOW_MS = 10 * 60 * 1000;
const IDLE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IDLE_IMAGE_MAX_COUNT = 12;
const IDLE_IMAGE_NAME_MAX = 120;
const IDLE_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
const IDLE_VIDEO_MAX_COUNT = 12;
const IDLE_VIDEO_NAME_MAX = 120;
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function trimText(value, maxLength) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function detectImageMime(data) {
  if (!Buffer.isBuffer(data) || data.length < 4) return "";

  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }

  if (data.length >= 8 && data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return "image/png";
  }

  if (data.length >= 6) {
    const signature = data.subarray(0, 6).toString("ascii");

    if (signature === "GIF87a" || signature === "GIF89a") {
      return "image/gif";
    }
  }

  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return "";
}

function detectVideoMime(data) {
  if (!Buffer.isBuffer(data) || data.length < 4) return "";

  if (
    data[0] === 0x1a &&
    data[1] === 0x45 &&
    data[2] === 0xdf &&
    data[3] === 0xa3
  ) {
    return "video/webm";
  }

  if (
    data.length >= 12 &&
    data.subarray(4, 8).toString("ascii") === "ftyp"
  ) {
    const brand = data.subarray(8, 12).toString("ascii");

    if (brand !== "qt  ") return "video/mp4";
  }

  return "";
}

function cleanDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

// ── 연결 코드 무차별 대입 방지(같은 IP 기준) ────────────────────────────────
const pairFailures = new Map();

function assertPairRateLimit(ip) {
  const key = String(ip || "unknown");
  const entry = pairFailures.get(key);

  if (!entry) {
    return;
  }

  if (Date.now() > entry.resetAt) {
    pairFailures.delete(key);
    return;
  }

  if (entry.count >= PAIR_FAILURE_LIMIT) {
    throw new HttpError(
      429,
      "HJ429",
      "연결 코드를 너무 여러 번 잘못 입력했어요. 잠시 후 다시 시도해 주세요."
    );
  }
}

function recordPairFailure(ip) {
  const key = String(ip || "unknown");
  const now = Date.now();
  const entry = pairFailures.get(key);

  if (!entry || now > entry.resetAt) {
    if (pairFailures.size > 500) {
      for (const [staleKey, stale] of pairFailures) {
        if (now > stale.resetAt) {
          pairFailures.delete(staleKey);
        }
      }
    }

    pairFailures.set(key, { count: 1, resetAt: now + PAIR_FAILURE_WINDOW_MS });
    return;
  }

  entry.count += 1;
}

function clearPairFailures(ip) {
  pairFailures.delete(String(ip || "unknown"));
}

// ── 기기 쿠키 ────────────────────────────────────────────────────────────────
export function readPayDeviceToken(request) {
  const cookies = parseCookies(request.headers.cookie);
  const token = cookies[config.payDisplayCookieName];

  return typeof token === "string" ? token.trim() : "";
}

export function setPayDeviceCookie(reply, token, { request }) {
  reply.header(
    "set-cookie",
    serializeCookie(config.payDisplayCookieName, token, {
      maxAge: Math.floor(DEVICE_COOKIE_MAX_AGE_MS / 1000),
      expires: new Date(Date.now() + DEVICE_COOKIE_MAX_AGE_MS),
      secure: isSecureRequest(request),
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
    })
  );
}

export function clearPayDeviceCookie(reply, { request }) {
  reply.header(
    "set-cookie",
    serializeCookie(config.payDisplayCookieName, "", {
      maxAge: 0,
      expires: new Date(0),
      secure: isSecureRequest(request),
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
    })
  );
}

// ── DTO ─────────────────────────────────────────────────────────────────────
function toDeviceDto(row) {
  const lastSeenMs = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;

  return {
    id: row.id,
    label: row.label || "손님 태블릿",
    pairedAt: row.paired_at || null,
    lastSeenAt: row.last_seen_at || null,
    revokedAt: row.revoked_at || null,
    pairedBy: row.paired_by || "",
    userAgent: row.user_agent || "",
    isActive: !row.revoked_at,
    isOnline:
      !row.revoked_at && lastSeenMs > 0 && Date.now() - lastSeenMs < ONLINE_WINDOW_MS,
  };
}

function toStaffRequest(row) {
  return {
    id: row.id,
    orderSheetId: row.order_sheet_id,
    tableNumber: row.table_number || "",
    displayName: row.display_name || "",
    status: row.status,
    amount: Number(row.amount || 0),
    snapshot: row.snapshot && typeof row.snapshot === "object" ? row.snapshot : {},
    selectedMethods: Array.isArray(row.selected_methods) ? row.selected_methods : [],
    receiptRequested: row.receipt_requested === true,
    cashReceiptRequested: row.cash_receipt_requested === true,
    cashReceiptType: row.cash_receipt_type || "",
    cashReceiptNumber: row.cash_receipt_number || "",
    customerNote: row.customer_note || "",
    customerPhone: row.customer_phone || "",
    pointsUsed: Number(row.points_used || 0),
    deviceId: row.device_id || null,
    deviceLabel: row.device_label || "",
    sentById: row.sent_by_id || "",
    sentByName: row.sent_by_name || "",
    confirmedById: row.confirmed_by_id || "",
    confirmedByName: row.confirmed_by_name || "",
    paymentId: row.payment_id || null,
    expiresAt: row.expires_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    selectedAt: row.selected_at || null,
    completedAt: row.completed_at || null,
    canceledAt: row.canceled_at || null,
  };
}

function toCustomerRequest(row) {
  return {
    id: row.id,
    orderSheetId: row.order_sheet_id,
    tableNumber: row.table_number || "",
    displayName: row.display_name || "",
    status: row.status,
    amount: Number(row.amount || 0),
    snapshot: row.snapshot && typeof row.snapshot === "object" ? row.snapshot : {},
    selectedMethods: Array.isArray(row.selected_methods) ? row.selected_methods : [],
    receiptRequested: row.receipt_requested === true,
    cashReceiptRequested: row.cash_receipt_requested === true,
    cashReceiptType: row.cash_receipt_type || "",
    cashReceiptNumber: row.cash_receipt_number || "",
    customerNote: row.customer_note || "",
    customerPhone: row.customer_phone || "",
    pointsUsed: Number(row.points_used || 0),
    expiresAt: row.expires_at || null,
    createdAt: row.created_at || null,
    selectedAt: row.selected_at || null,
    completedAt: row.completed_at || null,
    canceledAt: row.canceled_at || null,
  };
}

function toLegacyIdleImageDto(row) {
  if (!row || !row.idle_image_updated_at) return null;

  return {
    mime: row.idle_image_mime || "",
    name: row.idle_image_name || "",
    size: Number(row.idle_image_size || 0),
    updatedAt: row.idle_image_updated_at,
  };
}

function toIdleImageDto(row) {
  if (!row) return null;

  return {
    id: row.id,
    name: row.name || "",
    mime: row.mime || "",
    size: Number(row.size || 0),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

function toIdleVideoDto(row) {
  if (!row) return null;

  return {
    id: row.id,
    name: row.name || "",
    mime: row.mime || "",
    size: Number(row.size || 0),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

// ── 페어링 ───────────────────────────────────────────────────────────────────
export async function createPairingCode(employee = null) {
  await pool.query(
    `delete from public.pay_pairing_codes
      where expires_at < now() - interval '1 day'
         or used_at < now() - interval '1 day'`
  );

  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS);

  await pool.query(
    `insert into public.pay_pairing_codes
       (code_hash, expires_at, created_by, created_by_id)
     values ($1, $2, $3, $4)
     on conflict (code_hash) do update
       set expires_at = excluded.expires_at,
           used_at = null,
           created_by = excluded.created_by,
           created_by_id = excluded.created_by_id,
           created_at = now()`,
    [
      hashToken(code),
      expiresAt,
      employee?.name || employee?.loginId || "",
      employee?.id ? String(employee.id) : "",
    ]
  );

  return { code, expiresAt };
}

export async function pairDevice({ code, label = "", request, ip = "" }) {
  assertPairRateLimit(ip);

  const safeCode = String(code ?? "").trim();

  if (!/^\d{6}$/.test(safeCode)) {
    recordPairFailure(ip);
    throw new HttpError(400, "HJ400", "6자리 연결 코드를 입력해 주세요.");
  }

  const { rows } = await pool.query(
    `update public.pay_pairing_codes
        set used_at = now()
      where code_hash = $1
        and used_at is null
        and expires_at > now()
      returning code_hash`,
    [hashToken(safeCode)]
  );

  if (rows.length === 0) {
    recordPairFailure(ip);
    throw new HttpError(
      400,
      "HJ400",
      "연결 코드가 올바르지 않거나 만료됐어요. 직원에게 새 코드를 요청해 주세요."
    );
  }

  clearPairFailures(ip);

  const token = randomBytes(32).toString("base64url");
  const deviceLabel = trimText(label, DEVICE_LABEL_MAX) || "손님 태블릿";
  const { rows: deviceRows } = await pool.query(
    `insert into public.pay_devices (label, token_hash, user_agent)
     values ($1, $2, $3)
     returning id, label, paired_at, last_seen_at, revoked_at, paired_by, user_agent`,
    [
      deviceLabel,
      hashToken(token),
      String(request?.headers?.["user-agent"] || "").slice(0, USER_AGENT_MAX),
    ]
  );

  return { device: toDeviceDto(deviceRows[0]), token };
}

export async function resolvePayDevice(token) {
  if (!token) {
    return null;
  }

  const { rows } = await pool.query(
    `select id, label, paired_at, last_seen_at, revoked_at, paired_by, user_agent
       from public.pay_devices
      where token_hash = $1
        and revoked_at is null
      limit 1`,
    [hashToken(token)]
  );

  const row = rows[0];

  if (!row) {
    return null;
  }

  pool
    .query(`update public.pay_devices set last_seen_at = now() where id = $1`, [row.id])
    .catch(() => {});

  return toDeviceDto(row);
}

export async function listPayDevices() {
  const { rows } = await pool.query(
    `select id, label, paired_at, last_seen_at, revoked_at, paired_by, user_agent
       from public.pay_devices
      order by (revoked_at is not null), paired_at desc
      limit 50`
  );

  return rows.map(toDeviceDto);
}

export async function revokePayDevice(deviceId) {
  const safeId = String(deviceId || "").trim();

  if (!safeId) {
    throw new HttpError(400, "HJ400", "기기 번호가 필요해요.");
  }

  const { rows } = await pool.query(
    `update public.pay_devices
        set revoked_at = now()
      where id::text = $1
        and revoked_at is null
      returning id`,
    [safeId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "기기를 찾을 수 없어요.");
  }

  await pool.query(
    `update public.payment_requests
        set status = 'CANCELED', canceled_at = now(), updated_at = now()
      where device_id = $1
        and status in ('SENT', 'SELECTED')`,
    [rows[0].id]
  );

  return { id: rows[0].id };
}

// ── 계산서 요청 ──────────────────────────────────────────────────────────────
export function mapSnapshotItem(item) {
  const options = Array.isArray(item?.selectedOptions)
    ? item.selectedOptions
        .map((option) => {
          const groupName = trimText(option?.groupName, 40);
          const optionName = trimText(option?.optionName, 60);

          return [groupName, optionName].filter(Boolean).join(" ");
        })
        .filter(Boolean)
    : [];

  return {
    name: trimText(item?.productName || item?.name, 80) || "메뉴",
    quantity: Math.max(1, Number(item?.quantity || 1)),
    amount: Math.max(0, Number(item?.totalPrice ?? item?.unitPrice ?? 0)),
    options,
  };
}

function buildPaymentSnapshot({ ledger, orders }) {
  const items = [];

  for (const order of orders) {
    for (const item of Array.isArray(order.items) ? order.items : []) {
      items.push(mapSnapshotItem(item));
    }
  }

  return {
    items,
    tableNumber: ledger.tableNumber,
    displayName: ledger.displayName,
    totalAmount: ledger.totalAmount,
    originalAmount: ledger.originalAmount,
    discountTotal: ledger.discountTotal,
    pointsUsed: ledger.pointsUsed,
    paidAmount: ledger.settledAmount,
    dueAmount: ledger.remainingAmount,
    sentAt: new Date().toISOString(),
  };
}

// 만료된 요청은 EXPIRED 로, 주문서가 이미 마감된 요청은 CANCELED 로 정리합니다.
async function closeStaleRequests(client = pool) {
  await client.query(
    `update public.payment_requests
        set status = 'EXPIRED', updated_at = now()
      where status = 'SENT'
        and expires_at < now()`
  );

  await client.query(
    `update public.payment_requests r
        set status = 'CANCELED', canceled_at = now(), updated_at = now()
      where r.status in ('SENT', 'SELECTED')
        and not exists (
          select 1
            from public.order_sheets s
           where s.id = r.order_sheet_id
             and s.status <> 'CLOSED'
        )`
  );
}

export async function sendPaymentRequest({ orderSheetId, employee = null }) {
  const safeId = trimText(orderSheetId, 100);

  if (!safeId) {
    throw new HttpError(400, "HJ400", "주문서 번호가 필요해요.");
  }

  const ledger = await getSheetLedger(safeId);

  if (ledger.isClosed) {
    throw new HttpError(409, "HJ409", "이미 마감된 주문서예요.");
  }

  if (ledger.remainingAmount <= 0) {
    throw new HttpError(409, "HJ409", "결제할 금액이 없어요.");
  }

  const { rows: orderRows } = await pool.query(
    `select id, items
       from public.orders
      where order_sheet_id = $1
        and status <> 'CANCELLED'
      order by created_at asc, id asc`,
    [safeId]
  );

  const snapshot = buildPaymentSnapshot({ ledger, orders: orderRows });
  const client = await pool.connect();
  let requestRow;

  try {
    await client.query("begin");
    // 손님 태블릿은 한 대라 계산서 발송을 직렬화해 진행 중 요청이 하나만 남게 합니다.
    await client.query("select pg_advisory_xact_lock(728451001)");
    await closeStaleRequests(client);

    // 손님 태블릿은 한 대이므로 새 계산서를 보내면 다른 테이블의 진행 중 요청도 정리합니다.
    await client.query(
      `update public.payment_requests
          set status = 'CANCELED', canceled_at = now(), updated_at = now()
        where status in ('SENT', 'SELECTED')`
    );

    const { rows } = await client.query(
      `insert into public.payment_requests
         (order_sheet_id, table_number, display_name, status, amount, snapshot,
          sent_by_id, sent_by_name, expires_at)
       values ($1, $2, $3, 'SENT', $4, $5::jsonb, $6, $7,
               now() + make_interval(mins => $8::int))
       returning *`,
      [
        safeId,
        ledger.tableNumber,
        ledger.displayName,
        ledger.remainingAmount,
        JSON.stringify(snapshot),
        employee?.id ? String(employee.id) : "",
        employee?.name || employee?.loginId || "",
        REQUEST_TTL_MINUTES,
      ]
    );

    requestRow = rows[0];
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});

    if (error?.code === "23505") {
      throw new HttpError(
        409,
        "HJ409",
        "계산서를 보내는 중이에요. 잠시 후 다시 시도해 주세요."
      );
    }

    throw error;
  } finally {
    client.release();
  }

  return toStaffRequest(requestRow);
}

export async function listActivePaymentRequests() {
  await closeStaleRequests();

  const { rows } = await pool.query(
    `select r.*, d.label as device_label
       from public.payment_requests r
       left join public.pay_devices d on d.id = r.device_id
      where r.status in ('SENT', 'SELECTED')
      order by r.created_at asc`
  );

  return rows.map(toStaffRequest);
}

export async function cancelPaymentRequest(requestId) {
  const safeId = String(requestId || "").trim();

  if (!safeId) {
    throw new HttpError(400, "HJ400", "요청 번호가 필요해요.");
  }

  const { rows } = await pool.query(
    `update public.payment_requests
        set status = 'CANCELED', canceled_at = now(), updated_at = now()
      where id::text = $1
        and status in ('SENT', 'SELECTED')
      returning *`,
    [safeId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "이미 종료된 계산서 요청이에요.");
  }

  return toStaffRequest(rows[0]);
}

// ── 손님 대기 화면 이미지(이전 단일 저장소, 호환용) ────────────────────────────
export async function getLegacyPayDisplayIdleImageMeta() {
  const { rows } = await pool.query(
    `select idle_image_mime, idle_image_name, idle_image_size, idle_image_updated_at
       from public.pay_display_settings
      where id = 1
        and idle_image_data is not null`
  );

  return toLegacyIdleImageDto(rows[0]);
}

export async function getLegacyPayDisplayIdleImage() {
  const { rows } = await pool.query(
    `select idle_image_data, idle_image_mime
       from public.pay_display_settings
      where id = 1
        and idle_image_data is not null`
  );
  const row = rows[0];

  if (!row || !row.idle_image_data) {
    throw new HttpError(
      404,
      "HJ404",
      "등록된 대기 화면 이미지가 없어요."
    );
  }

  return {
    data: row.idle_image_data,
    mime: row.idle_image_mime || "application/octet-stream",
  };
}

export async function saveLegacyPayDisplayIdleImage({
  data,
  filename = "",
  employee = null,
}) {
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new HttpError(400, "HJ400", "이미지 파일이 비어 있어요.");
  }

  if (data.length > IDLE_IMAGE_MAX_BYTES) {
    throw new HttpError(
      413,
      "HJ413",
      "이미지는 5MB 이하만 올릴 수 있어요."
    );
  }

  const mime = detectImageMime(data);

  if (!mime) {
    throw new HttpError(
      400,
      "HJ400",
      "JPG, PNG, WebP, GIF 이미지만 올릴 수 있어요."
    );
  }

  const safeName = trimText(filename, IDLE_IMAGE_NAME_MAX) || "standby-image";
  const updatedBy = employee?.name || employee?.loginId || "";
  const updatedById = employee?.id ? String(employee.id) : "";
  const { rows } = await pool.query(
    `insert into public.pay_display_settings
       (id, idle_image_data, idle_image_mime, idle_image_name, idle_image_size,
        idle_image_updated_at, updated_by, updated_by_id, updated_at)
     values (1, $1, $2, $3, $4, now(), $5, $6, now())
     on conflict (id) do update
       set idle_image_data = excluded.idle_image_data,
           idle_image_mime = excluded.idle_image_mime,
           idle_image_name = excluded.idle_image_name,
           idle_image_size = excluded.idle_image_size,
           idle_image_updated_at = excluded.idle_image_updated_at,
           updated_by = excluded.updated_by,
           updated_by_id = excluded.updated_by_id,
           updated_at = now()
     returning idle_image_mime, idle_image_name, idle_image_size, idle_image_updated_at`,
    [data, mime, safeName, data.length, updatedBy, updatedById]
  );

  return toLegacyIdleImageDto(rows[0]);
}

export async function deleteLegacyPayDisplayIdleImage() {
  await pool.query(
    `delete from public.pay_display_settings where id = 1`
  );
}

// ── 손님 대기 화면 이미지(슬라이드쇼 목록) ─────────────────────────────────────
export async function listPayDisplayIdleImages() {
  const { rows } = await pool.query(
    `select id, name, mime, size, sort_order, created_at, updated_at
       from public.pay_display_idle_images
      order by sort_order asc, created_at asc, id asc`
  );

  return rows.map(toIdleImageDto);
}

export async function getPayDisplayIdleImage(imageId) {
  const safeId = String(imageId || "").trim();

  if (!safeId) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 이미지가 없어요.");
  }

  const { rows } = await pool.query(
    `select data, mime
       from public.pay_display_idle_images
      where id::text = $1`,
    [safeId]
  );
  const row = rows[0];

  if (!row || !row.data) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 이미지가 없어요.");
  }

  return {
    data: row.data,
    mime: row.mime || "application/octet-stream",
  };
}

export async function savePayDisplayIdleImage({
  data,
  filename = "",
  employee = null,
}) {
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new HttpError(400, "HJ400", "이미지 파일이 비어 있어요.");
  }

  if (data.length > IDLE_IMAGE_MAX_BYTES) {
    throw new HttpError(
      413,
      "HJ413",
      "이미지는 5MB 이하만 올릴 수 있어요."
    );
  }

  const mime = detectImageMime(data);

  if (!mime) {
    throw new HttpError(
      400,
      "HJ400",
      "JPG, PNG, WebP, GIF 이미지만 올릴 수 있어요."
    );
  }

  const { rows: countRows } = await pool.query(
    `select count(*)::int as count from public.pay_display_idle_images`
  );

  if (Number(countRows[0]?.count || 0) >= IDLE_IMAGE_MAX_COUNT) {
    throw new HttpError(
      400,
      "HJ400",
      `대기 화면 이미지는 최대 ${IDLE_IMAGE_MAX_COUNT}개까지 등록할 수 있어요.`
    );
  }

  const fallbackName =
    mime === "image/jpeg"
      ? "standby-image.jpg"
      : mime === "image/png"
        ? "standby-image.png"
        : mime === "image/webp"
          ? "standby-image.webp"
          : "standby-image.gif";
  const safeName = trimText(filename, IDLE_IMAGE_NAME_MAX) || fallbackName;
  const uploadedBy = employee?.name || employee?.loginId || "";
  const uploadedById = employee?.id ? String(employee.id) : "";
  const { rows } = await pool.query(
    `insert into public.pay_display_idle_images
       (data, mime, name, size, sort_order, uploaded_by, uploaded_by_id)
     values
       ($1, $2, $3, $4,
        coalesce((select max(sort_order)
                    from public.pay_display_idle_images), 0) + 1,
        $5, $6)
     returning id, name, mime, size, sort_order, created_at, updated_at`,
    [data, mime, safeName, data.length, uploadedBy, uploadedById]
  );

  return toIdleImageDto(rows[0]);
}

export async function deletePayDisplayIdleImage(imageId) {
  const safeId = String(imageId || "").trim();

  if (!safeId) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 이미지가 없어요.");
  }

  const { rows } = await pool.query(
    `delete from public.pay_display_idle_images
      where id::text = $1
      returning id`,
    [safeId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 이미지가 없어요.");
  }
}

// ── 손님 대기 화면 영상 ──────────────────────────────────────────────────────
export async function listPayDisplayIdleVideos() {
  const { rows } = await pool.query(
    `select id, name, mime, size, sort_order, created_at, updated_at
       from public.pay_display_idle_videos
      order by sort_order asc, created_at asc, id asc`
  );

  return rows.map(toIdleVideoDto);
}

export async function getPayDisplayIdleVideoMeta(videoId) {
  const safeId = String(videoId || "").trim();

  if (!safeId) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 영상이 없어요.");
  }

  const { rows } = await pool.query(
    `select id, mime, name, octet_length(data) as total
       from public.pay_display_idle_videos
      where id::text = $1`,
    [safeId]
  );
  const row = rows[0];

  if (!row) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 영상이 없어요.");
  }

  return {
    id: row.id,
    mime: row.mime || "application/octet-stream",
    name: row.name || "",
    size: Number(row.total || 0),
  };
}

export async function getPayDisplayIdleVideoChunk(
  videoId,
  start = null,
  length = null
) {
  const safeId = String(videoId || "").trim();
  const hasRange =
    Number.isInteger(start) &&
    start >= 0 &&
    Number.isInteger(length) &&
    length >= 0;

  if (!safeId) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 영상이 없어요.");
  }

  const { rows } = hasRange
    ? await pool.query(
        `select substring(data from $2 for $3) as data
           from public.pay_display_idle_videos
          where id::text = $1`,
        [safeId, start + 1, length]
      )
    : await pool.query(
        `select data
           from public.pay_display_idle_videos
          where id::text = $1`,
        [safeId]
      );
  const data = rows[0]?.data;

  if (!Buffer.isBuffer(data)) {
    throw new HttpError(404, "HJ404", "등록된 대기 화면 영상이 없어요.");
  }

  return data;
}

export async function savePayDisplayIdleVideo({
  data,
  filename = "",
  employee = null,
}) {
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new HttpError(400, "HJ400", "영상 파일이 비어 있어요.");
  }

  if (data.length > IDLE_VIDEO_MAX_BYTES) {
    throw new HttpError(
      413,
      "HJ413",
      "영상은 100MB 이하만 올릴 수 있어요."
    );
  }

  const mime = detectVideoMime(data);

  if (!mime) {
    throw new HttpError(
      400,
      "HJ400",
      "MP4 또는 WebM 영상만 올릴 수 있어요."
    );
  }

  const { rows: countRows } = await pool.query(
    `select count(*)::int as count from public.pay_display_idle_videos`
  );

  if (Number(countRows[0]?.count || 0) >= IDLE_VIDEO_MAX_COUNT) {
    throw new HttpError(
      400,
      "HJ400",
      "대기 영상은 최대 12개까지 올릴 수 있어요."
    );
  }

  const fallbackName =
    mime === "video/webm" ? "standby-video.webm" : "standby-video.mp4";
  const safeName =
    trimText(filename, IDLE_VIDEO_NAME_MAX) || fallbackName;
  const uploadedBy = employee?.name || employee?.loginId || "";
  const uploadedById = employee?.id ? String(employee.id) : "";
  const { rows } = await pool.query(
    `insert into public.pay_display_idle_videos
       (data, mime, name, size, sort_order, uploaded_by, uploaded_by_id)
     values (
       $1, $2, $3, $4,
       coalesce((select max(sort_order) from public.pay_display_idle_videos), 0) + 1,
       $5, $6
     )
     returning id, name, mime, size, sort_order, created_at, updated_at`,
    [data, mime, safeName, data.length, uploadedBy, uploadedById]
  );

  return toIdleVideoDto(rows[0]);
}

export async function deletePayDisplayIdleVideo(videoId) {
  const safeId = String(videoId || "").trim();
  const { rows } = await pool.query(
    `delete from public.pay_display_idle_videos
      where id::text = $1
     returning id`,
    [safeId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "대기 화면 영상을 찾을 수 없어요.");
  }
}

// ── 손님 결제 화면(/pay) ─────────────────────────────────────────────────────
// 기기 연결(페어링) 없이 진행 중인 계산서를 바로 보여 줍니다.
export async function getCustomerPayState() {
  await closeStaleRequests();

  let idleImage = null;
  let idleImages = [];
  let idleVideos = [];

  try {
    idleImage = await getLegacyPayDisplayIdleImageMeta();
  } catch (error) {
    // 스키마 반영 전(배포 직후)에도 손님 결제 화면 자체는 계속 동작해야 합니다.
    if (error?.code !== "42P01") throw error;
  }

  try {
    idleImages = await listPayDisplayIdleImages();
  } catch (error) {
    if (error?.code !== "42P01") throw error;
  }

  try {
    idleVideos = await listPayDisplayIdleVideos();
  } catch (error) {
    if (error?.code !== "42P01") throw error;
  }
  const { rows: activeRows } = await pool.query(
    `select r.*
       from public.payment_requests r
      where r.status in ('SENT', 'SELECTED')
      order by r.created_at desc
      limit 1`
  );

  let active = activeRows[0] || null;
  let completed = null;

  if (!active) {
    const { rows: completedRows } = await pool.query(
      `select r.*
         from public.payment_requests r
        where r.status = 'COMPLETED'
          and r.completed_at > now() - make_interval(secs => $1::double precision)
        order by r.completed_at desc
        limit 1`,
      [RECENT_COMPLETED_SECONDS]
    );

    completed = completedRows[0] || null;
  }

  return {
    device: null,
    serverTime: new Date().toISOString(),
    request: active ? toCustomerRequest(active) : null,
    completedRequest: completed ? toCustomerRequest(completed) : null,
    idleImage,
    idleImages,
    idleVideos,
  };
}

// 손님 화면에서 진행 중인 계산서에 한해 전화번호로 포인트 잔액을 조회합니다.
export async function lookupCustomerPointsForRequest({ requestId, phone }) {
  const safeRequestId = String(requestId || "").trim();

  if (!safeRequestId) {
    throw new HttpError(400, "HJ400", "계산서 요청 번호가 필요해요.");
  }

  const normalizedPhone = normalizePhone(phone);

  const { rows } = await pool.query(
    `select id, amount, status, expires_at
       from public.payment_requests
      where id::text = $1`,
    [safeRequestId]
  );
  const requestRow = rows[0];

  if (!requestRow) {
    throw new HttpError(404, "HJ404", "계산서 요청을 찾을 수 없어요.");
  }

  const expiresMs = requestRow.expires_at
    ? new Date(requestRow.expires_at).getTime()
    : 0;

  if (
    requestRow.status !== "SENT" ||
    (expiresMs > 0 && expiresMs <= Date.now())
  ) {
    throw new HttpError(
      409,
      "HJ409",
      "계산서 요청이 만료됐거나 이미 제출됐어요. 직원에게 다시 요청해 주세요."
    );
  }

  const summary = await getCustomerPoints({
    phone: normalizedPhone,
    historyLimit: 1,
  });
  const balance = Math.max(0, Number(summary?.balance || 0));
  const amount = Math.max(0, Number(requestRow.amount || 0));
  const customer = summary?.customer || null;

  return {
    phone: formatPhone(normalizedPhone),
    found: Boolean(customer),
    customerName: String(customer?.name || "").trim(),
    balance,
    maxUsable: maxRedeemablePoints({ balance, paymentAmount: amount }),
    rules: POINT_RULES,
  };
}

export async function submitCustomerSelection({ requestId, body = {} }) {
  const safeRequestId = String(requestId || "").trim();

  if (!safeRequestId) {
    throw new HttpError(400, "HJ400", "계산서 요청 번호가 필요해요.");
  }

  const method = String(body.method || "").trim().toUpperCase();

  if (!PAYMENT_METHODS.includes(method)) {
    throw new HttpError(400, "HJ400", "결제 수단을 선택해 주세요.");
  }

  const receiptRequested = body.receiptRequested === true;
  const cashReceiptRequested = body.cashReceiptRequested === true;
  let cashReceiptType = "";
  let cashReceiptNumber = "";

  if (cashReceiptRequested) {
    cashReceiptType = String(body.cashReceiptType || "").trim().toUpperCase();

    if (cashReceiptType !== "PHONE" && cashReceiptType !== "BIZ") {
      throw new HttpError(400, "HJ400", "현금영수증 종류를 선택해 주세요.");
    }

    cashReceiptNumber = cleanDigits(body.cashReceiptNumber);

    if (cashReceiptType === "PHONE" && !/^\d{10,11}$/.test(cashReceiptNumber)) {
      throw new HttpError(400, "HJ400", "휴대폰 번호를 확인해 주세요.");
    }

    if (cashReceiptType === "BIZ" && !/^\d{10}$/.test(cashReceiptNumber)) {
      throw new HttpError(400, "HJ400", "사업자등록번호 10자리를 입력해 주세요.");
    }
  }

  const customerNote = trimText(body.customerNote, CUSTOMER_NOTE_MAX);

  const rawPhone = cleanDigits(body.customerPhone);
  let customerPhone = "";

  if (rawPhone) {
    customerPhone = normalizePhone(rawPhone);
  }

  const requestedPointsRaw = Number(body.pointsUsed || 0);

  if (
    !Number.isFinite(requestedPointsRaw) ||
    !Number.isInteger(requestedPointsRaw) ||
    requestedPointsRaw < 0
  ) {
    throw new HttpError(400, "HJ400", "사용할 포인트를 확인해 주세요.");
  }

  const pointsUsed = requestedPointsRaw;

  if (pointsUsed > 0) {
    if (!customerPhone) {
      throw new HttpError(
        400,
        "HJ400",
        "포인트를 사용하려면 휴대폰 번호를 입력해 주세요."
      );
    }

    if (
      pointsUsed < POINT_RULES.minRedeem ||
      pointsUsed % POINT_RULES.redeemStep !== 0
    ) {
      throw new HttpError(
        400,
        "HJ400",
        `포인트는 ${POINT_RULES.minRedeem.toLocaleString(
          "ko-KR"
        )}P 이상 ${POINT_RULES.redeemStep.toLocaleString(
          "ko-KR"
        )}P 단위로 사용할 수 있어요.`
      );
    }

    const { rows: activeRows } = await pool.query(
      `select amount
         from public.payment_requests
        where id::text = $1
          and status = 'SENT'
          and expires_at > now()`,
      [safeRequestId]
    );
    const activeRow = activeRows[0];

    // 요청이 이미 만료/취소된 경우는 아래 UPDATE 실패 경로에서 안내합니다.
    if (activeRow) {
      const paymentAmount = Math.max(0, Number(activeRow.amount || 0));

      if (paymentAmount < POINT_RULES.redeemMinPayment) {
        throw new HttpError(
          400,
          "HJ400",
          `${POINT_RULES.redeemMinPayment.toLocaleString(
            "ko-KR"
          )}원 이상 결제할 때만 포인트를 사용할 수 있어요.`
        );
      }

      const summary = await getCustomerPoints({
        phone: customerPhone,
        historyLimit: 1,
      });
      const balance = Math.max(0, Number(summary?.balance || 0));
      const maxUsable = maxRedeemablePoints({ balance, paymentAmount });

      if (pointsUsed > maxUsable) {
        if (pointsUsed > balance) {
          throw new HttpError(
            400,
            "HJ400",
            `보유 포인트(${balance.toLocaleString(
              "ko-KR"
            )}P)보다 많이 사용할 수 없어요.`
          );
        }

        throw new HttpError(
          400,
          "HJ400",
          `이번 결제에서는 최대 ${maxUsable.toLocaleString(
            "ko-KR"
          )}P까지 사용할 수 있어요.`
        );
      }
    }
  }

  const { rows } = await pool.query(
    `update public.payment_requests
        set status = 'SELECTED',
            selected_methods = jsonb_build_array(
              jsonb_build_object(
                'method', $2::text,
                'amount', greatest(amount - $9::int, 0)
              )
            ),
            receipt_requested = $3,
            cash_receipt_requested = $4,
            cash_receipt_type = $5,
            cash_receipt_number = $6,
            customer_note = $7,
            customer_phone = $8,
            points_used = $9,
            selected_at = now(),
            updated_at = now()
      where id::text = $1
        and status = 'SENT'
        and expires_at > now()
      returning *`,
    [
      safeRequestId,
      method,
      receiptRequested,
      cashReceiptRequested,
      cashReceiptType,
      cashReceiptNumber,
      customerNote,
      customerPhone,
      pointsUsed,
    ]
  );

  if (rows.length > 0) {
    return toCustomerRequest(rows[0]);
  }

  const { rows: currentRows } = await pool.query(
    `select status, expires_at
       from public.payment_requests
      where id::text = $1`,
    [safeRequestId]
  );

  const current = currentRows[0];

  if (!current) {
    throw new HttpError(404, "HJ404", "계산서 요청을 찾을 수 없어요.");
  }

  if (current.status === "SENT" && new Date(current.expires_at).getTime() <= Date.now()) {
    await pool.query(
      `update public.payment_requests
          set status = 'EXPIRED', updated_at = now()
        where id::text = $1
          and status = 'SENT'`,
      [safeRequestId]
    );

    throw new HttpError(
      409,
      "HJ409",
      "계산서 요청이 만료됐어요. 직원에게 다시 보내 달라고 요청해 주세요."
    );
  }

  if (current.status === "SELECTED") {
    throw new HttpError(409, "HJ409", "이미 선택을 제출했어요. 직원이 확인하고 있어요.");
  }

  if (current.status === "COMPLETED") {
    throw new HttpError(409, "HJ409", "이미 결제가 완료된 건이에요.");
  }

  if (current.status === "CANCELED" || current.status === "EXPIRED") {
    throw new HttpError(
      409,
      "HJ409",
      "직원이 계산서 요청을 취소했어요. 직원에게 다시 요청해 주세요."
    );
  }

  throw new HttpError(409, "HJ409", "계산서를 처리할 수 없어요. 직원에게 문의해 주세요.");
}
