// P24 — 손님 결제 태블릿(카운터 손님용 화면) 서비스.
//
// 흐름
//   1. 직원이 6자리 연결 코드를 발급하고, 손님 태블릿이 코드를 입력해 1회 페어링합니다.
//      (쿠키에는 임의 토큰, DB 에는 sha256 해시만 저장 — 직원 세션과 같은 방식)
//   2. 직원 태블릿 결제 모달에서 "계산서 보내기" → payment_requests(SENT) + 주문 스냅샷.
//   3. 손님은 /pay 화면에서 결제 수단·영수증·현금영수증 정보를 골라 제출합니다(SELECTED).
//   4. 직원이 기존 결제 API 로 결제를 확정하면 payments.js 가 요청을 COMPLETED 로 마감하고
//      payment_receipts 에 영수증 옵션을 기록합니다. (실제 출력·현금영수증 발급은 2·3단계)
import { randomBytes, randomInt } from "node:crypto";

import { parseCookies, serializeCookie } from "./auth/cookies.js";
import { hashToken, isSecureRequest } from "./auth/sessions.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";
import { getSheetLedger, PAYMENT_METHODS } from "./payments.js";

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

function trimText(value, maxLength) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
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
    expiresAt: row.expires_at || null,
    createdAt: row.created_at || null,
    selectedAt: row.selected_at || null,
    completedAt: row.completed_at || null,
    canceledAt: row.canceled_at || null,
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
function mapSnapshotItem(item) {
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

  const { rows: deviceRows } = await pool.query(
    `select id from public.pay_devices where revoked_at is null limit 1`
  );

  if (deviceRows.length === 0) {
    throw new HttpError(
      409,
      "HJ409",
      "손님 태블릿이 연결되어 있지 않아요. 먼저 기기를 연결해 주세요."
    );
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
    await closeStaleRequests(client);

    // 같은 주문서에 진행 중인 요청이 있으면 새 요청으로 교체합니다.
    await client.query(
      `update public.payment_requests
          set status = 'CANCELED', canceled_at = now(), updated_at = now()
        where order_sheet_id = $1
          and status in ('SENT', 'SELECTED')`,
      [safeId]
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

// ── 손님 태블릿 화면 ─────────────────────────────────────────────────────────
export async function getCustomerPayState(device) {
  await closeStaleRequests();

  const { rows: activeRows } = await pool.query(
    `select r.*, d.label as device_label
       from public.payment_requests r
       left join public.pay_devices d on d.id = r.device_id
      where r.status in ('SENT', 'SELECTED')
        and (r.device_id = $1 or r.device_id is null)
      order by (r.device_id = $1) desc, r.created_at asc
      limit 1`,
    [device.id]
  );

  let active = activeRows[0] || null;

  if (active && !active.device_id) {
    // 먼저 폴링한 손님 태블릿이 요청을 가져갑니다(화면에는 한 대만 표시).
    const { rows: claimed } = await pool.query(
      `update public.payment_requests
          set device_id = $1, updated_at = now()
        where id = $2
          and device_id is null
          and status = 'SENT'
        returning id`,
      [device.id, active.id]
    );

    if (claimed.length === 0) {
      active = null;
    }
  }

  let completed = null;

  if (!active) {
    const { rows: completedRows } = await pool.query(
      `select r.*
         from public.payment_requests r
        where r.device_id = $1
          and r.status = 'COMPLETED'
          and r.completed_at > now() - make_interval(secs => $2::double precision)
        order by r.completed_at desc
        limit 1`,
      [device.id, RECENT_COMPLETED_SECONDS]
    );

    completed = completedRows[0] || null;
  }

  return {
    device: { id: device.id, label: device.label },
    serverTime: new Date().toISOString(),
    request: active ? toCustomerRequest(active) : null,
    completedRequest: completed ? toCustomerRequest(completed) : null,
  };
}

export async function submitCustomerSelection({ device, requestId, body = {} }) {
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

  const { rows } = await pool.query(
    `update public.payment_requests
        set status = 'SELECTED',
            selected_methods = jsonb_build_array(
              jsonb_build_object('method', $2::text, 'amount', amount)
            ),
            receipt_requested = $3,
            cash_receipt_requested = $4,
            cash_receipt_type = $5,
            cash_receipt_number = $6,
            customer_note = $7,
            device_id = $8,
            selected_at = now(),
            updated_at = now()
      where id::text = $1
        and status = 'SENT'
        and expires_at > now()
        and (device_id is null or device_id = $8)
      returning *`,
    [
      safeRequestId,
      method,
      receiptRequested,
      cashReceiptRequested,
      cashReceiptType,
      cashReceiptNumber,
      customerNote,
      device.id,
    ]
  );

  if (rows.length > 0) {
    return toCustomerRequest(rows[0]);
  }

  const { rows: currentRows } = await pool.query(
    `select status, expires_at, device_id
       from public.payment_requests
      where id::text = $1`,
    [safeRequestId]
  );

  const current = currentRows[0];

  if (!current) {
    throw new HttpError(404, "HJ404", "계산서 요청을 찾을 수 없어요.");
  }

  if (current.device_id && current.device_id !== device.id) {
    throw new HttpError(403, "HJ403", "다른 기기에 보낸 계산서예요.");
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
