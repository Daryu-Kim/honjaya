// P24-3 — 현금영수증 발급 서비스.
//
// 흐름
//   1. 손님 태블릿에서 현금영수증을 요청하면 결제 확정 시 payment_receipts 행이
//      cash_receipt_status = 'REQUESTED' 로 만들어집니다(server/src/payments.js).
//   2. 발급 대행사(provider)가 설정돼 있으면 결제 직후 자동 발급을 시도합니다(autoIssueCashReceipts).
//   3. 대행사가 없거나 발급에 실패하면 관리자 화면에서 직접 발급받은 승인번호를 기록(manualIssueCashReceipt)
//      하거나 다시 발급(issueCashReceipt)할 수 있습니다.
//
// 대행사 연동 방법
//   * server/.env 에 CASH_RECEIPT_PROVIDER=<이름> 과 키(API_BASE_URL/API_KEY/API_SECRET/MERCHANT_ID)를 넣습니다.
//   * 이 파일의 PROVIDER_DRIVERS 에 같은 이름의 드라이버를 등록합니다.
//     드라이버 규약: { issue: async ({ receipt, business }) => ({ approvalNo, raw? }) }
//       - receipt: { id, orderSheetId, paymentId, type, number, amount, paidAt }
//       - business: { name, ownerName, registrationNo, address, phone }
//       - 실패 시 Error(한국어 메시지)를 throw → cash_receipt_error 에 300자까지 저장됩니다.
import { config } from "./config.js";
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";

export const CASH_RECEIPT_STATUSES = ["NONE", "REQUESTED", "ISSUED", "FAILED"];

export const CASH_RECEIPT_STATUS_LABELS = {
  NONE: "요청 없음",
  REQUESTED: "발급 대기",
  ISSUED: "발급 완료",
  FAILED: "발급 실패",
};

export const CASH_RECEIPT_TYPE_LABELS = {
  PHONE: "휴대폰 번호",
  BIZ: "사업자등록번호",
};

export const MANUAL_PROVIDER = "MANUAL";

const APPROVAL_NO_RE = /^[0-9A-Za-z-]{4,30}$/;

// 발급 대행사 드라이버 등록소. 실제 대행사(토스·나이스·KG 등) 드라이버는 나중에 여기에 등록합니다.
const PROVIDER_DRIVERS = new Map();

function trimText(value, maxLength) {
  return String(value ?? "")
    .trim()
    .slice(0, maxLength);
}

function toPaymentAmount(value) {
  const amount = Math.round(Number(value || 0));

  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function registerCashReceiptProvider(name, driver) {
  const key = String(name || "")
    .trim()
    .toLowerCase();

  if (!key || key === "none" || !driver || typeof driver.issue !== "function") {
    throw new Error("현금영수증 발급 드라이버는 { issue } 형태여야 해요.");
  }

  PROVIDER_DRIVERS.set(key, driver);
}

export function getCashReceiptProviderName() {
  return (
    String(config.cashReceipt.provider || "")
      .trim()
      .toLowerCase() || "none"
  );
}

export function isCashReceiptProviderReady() {
  const name = getCashReceiptProviderName();

  return name !== "none" && PROVIDER_DRIVERS.has(name);
}

export function getCashReceiptProviderInfo() {
  const name = getCashReceiptProviderName();

  return { name, ready: isCashReceiptProviderReady() };
}

const CASH_RECEIPT_SELECT = `
  select r.id, r.payment_request_id, r.order_sheet_id, r.payment_id,
         r.cash_receipt_requested, r.cash_receipt_type, r.cash_receipt_number,
         r.cash_receipt_status, r.cash_receipt_provider, r.cash_receipt_approval_no,
         r.cash_receipt_error, r.cash_receipt_issued_at, r.business_snapshot,
         r.created_at, r.updated_at,
         coalesce(pr.table_number, '') as table_number,
         coalesce(pr.display_name, '') as display_name,
         coalesce(os.total_amount, pr.amount, 0) as total_amount
    from public.payment_receipts r
    left join public.payment_requests pr on pr.id = r.payment_request_id
    left join public.order_sheets os on os.id = r.order_sheet_id`;

function toCashReceiptDto(row) {
  const type = String(row.cash_receipt_type || "")
    .trim()
    .toUpperCase();
  const status = String(row.cash_receipt_status || "")
    .trim()
    .toUpperCase();
  const provider = trimText(row.cash_receipt_provider, 40);

  return {
    id: row.id,
    orderSheetId: row.order_sheet_id || "",
    paymentId: row.payment_id || null,
    tableNumber: trimText(row.table_number, 20),
    displayName: trimText(row.display_name, 60),
    amount: toPaymentAmount(row.total_amount),
    cashReceiptType: type,
    cashReceiptTypeLabel: CASH_RECEIPT_TYPE_LABELS[type] || type || "현금영수증",
    cashReceiptNumber: trimText(row.cash_receipt_number, 30),
    status,
    statusLabel: CASH_RECEIPT_STATUS_LABELS[status] || status,
    provider,
    providerLabel: provider === MANUAL_PROVIDER ? "수동 기록" : provider,
    approvalNo: trimText(row.cash_receipt_approval_no, 60),
    error: trimText(row.cash_receipt_error, 300),
    issuedAt: row.cash_receipt_issued_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadCashReceiptRow(receiptId) {
  const { rows } = await pool.query(`${CASH_RECEIPT_SELECT} where r.id = $1`, [receiptId]);

  return rows[0] || null;
}

export async function listCashReceipts({ limit = 30 } = {}) {
  const parsed = Number(limit);
  const safeLimit = Number.isFinite(parsed)
    ? Math.min(Math.max(Math.trunc(parsed), 1), 100)
    : 30;

  const { rows } = await pool.query(
    `${CASH_RECEIPT_SELECT}
      where r.cash_receipt_requested = true
      order by r.created_at desc
      limit $1`,
    [safeLimit]
  );

  return rows.map(toCashReceiptDto);
}

// 발급 대행사 드라이버로 발급을 시도합니다. 실패해도 예외를 던지지 않고 FAILED 상태를 남깁니다.
// (대행사 미설정은 503, 이미 발급된 건은 409 로 거부합니다.)
export async function issueCashReceipt(receiptId) {
  const row = await loadCashReceiptRow(receiptId);

  if (!row) {
    throw new HttpError(404, "HJ404", "현금영수증 요청을 찾을 수 없어요.");
  }

  if (row.cash_receipt_requested !== true) {
    throw new HttpError(409, "HJ409", "현금영수증을 요청하지 않은 결제예요.");
  }

  if (row.cash_receipt_status === "ISSUED") {
    throw new HttpError(409, "HJ409", "이미 발급된 현금영수증이에요.");
  }

  const providerName = getCashReceiptProviderName();
  const driver = PROVIDER_DRIVERS.get(providerName);

  if (providerName === "none" || !driver) {
    throw new HttpError(
      503,
      "HJ503",
      "현금영수증 발급 대행사가 아직 설정되지 않았어요. 직접 발급받은 승인번호를 수동으로 기록해 주세요."
    );
  }

  try {
    const business =
      row.business_snapshot && typeof row.business_snapshot === "object"
        ? row.business_snapshot
        : {};
    const result = await driver.issue({
      receipt: {
        id: row.id,
        orderSheetId: row.order_sheet_id || "",
        paymentId: row.payment_id || null,
        type: row.cash_receipt_type || "",
        number: row.cash_receipt_number || "",
        amount: toPaymentAmount(row.total_amount),
        paidAt: row.created_at,
      },
      business,
    });
    const approvalNo = trimText(result?.approvalNo, 60);

    if (!approvalNo) {
      throw new Error("발급 대행사 응답에 승인번호가 없어요.");
    }

    const { rows } = await pool.query(
      `update public.payment_receipts
          set cash_receipt_status = 'ISSUED',
              cash_receipt_provider = $2,
              cash_receipt_approval_no = $3,
              cash_receipt_error = '',
              cash_receipt_issued_at = now(),
              updated_at = now()
        where id = $1
        returning id`,
      [receiptId, providerName, approvalNo]
    );

    if (rows.length === 0) {
      throw new Error("현금영수증 기록을 저장하지 못했어요.");
    }
  } catch (error) {
    const message = trimText(error?.message || "현금영수증 발급에 실패했어요.", 300);

    await pool.query(
      `update public.payment_receipts
          set cash_receipt_status = 'FAILED',
              cash_receipt_provider = $2,
              cash_receipt_error = $3,
              updated_at = now()
        where id = $1`,
      [receiptId, providerName, message]
    );

    return toCashReceiptDto(await loadCashReceiptRow(receiptId));
  }

  return toCashReceiptDto(await loadCashReceiptRow(receiptId));
}

// 대행사 없이 직접 발급받은 승인번호를 기록합니다. REQUESTED·FAILED 상태에서만 가능합니다.
export async function manualIssueCashReceipt({ receiptId, approvalNo }) {
  const safeApprovalNo = String(approvalNo ?? "")
    .trim()
    .replace(/\s+/g, "");

  if (!APPROVAL_NO_RE.test(safeApprovalNo)) {
    throw new HttpError(400, "HJ400", "승인번호를 확인해 주세요. (숫자·영문·하이픈 4~30자)");
  }

  const { rows } = await pool.query(
    `update public.payment_receipts
        set cash_receipt_status = 'ISSUED',
            cash_receipt_provider = $2,
            cash_receipt_approval_no = $3,
            cash_receipt_error = '',
            cash_receipt_issued_at = now(),
            updated_at = now()
      where id = $1
        and cash_receipt_requested = true
        and cash_receipt_status <> 'ISSUED'
      returning id`,
    [receiptId, MANUAL_PROVIDER, safeApprovalNo]
  );

  if (rows.length === 0) {
    const row = await loadCashReceiptRow(receiptId);

    if (!row) {
      throw new HttpError(404, "HJ404", "현금영수증 요청을 찾을 수 없어요.");
    }

    if (row.cash_receipt_requested !== true) {
      throw new HttpError(409, "HJ409", "현금영수증을 요청하지 않은 결제예요.");
    }

    throw new HttpError(409, "HJ409", "이미 발급된 현금영수증이에요.");
  }

  return toCashReceiptDto(await loadCashReceiptRow(receiptId));
}

// 결제 확정 직후 호출합니다. 대행사가 설정돼 있을 때만 자동 발급을 시도하고,
// 실패해도 결제 자체에는 영향을 주지 않습니다(이미 커밋됨 → 관리자 화면에서 다시 시도 가능).
export async function autoIssueCashReceipts(receiptIds = [], { log = null } = {}) {
  if (!isCashReceiptProviderReady()) {
    return;
  }

  for (const receiptId of receiptIds) {
    try {
      const receipt = await issueCashReceipt(receiptId);

      if (receipt?.status === "FAILED") {
        log?.warn?.(
          `[cashReceipts] 현금영수증 자동 발급 실패(${receiptId}): ${receipt.error}`
        );
      }
    } catch (error) {
      log?.warn?.(`[cashReceipts] 현금영수증 자동 발급 실패(${receiptId}): ${error.message}`);
    }
  }
}
