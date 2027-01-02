// P24-2 — 영수증 출력 작업(print_jobs) 서비스.
//
// 흐름
//   1. 결제 확정(recordPayment) 시 영수증은 항상 자동 출력되도록 print_jobs 에 PENDING 행을 넣습니다.
//   2. 매장 노트북의 print-agent(server/print-agent)가 claim → 프린터 출력 → complete 를 반복합니다.
//   3. 직원은 관리자 화면에서 최근 작업을 보고 실패한 작업을 다시 출력하거나 대기 작업을 취소합니다.
//
// payload 는 출력 시점의 스냅샷이라 에이전트가 DB 없이도 영수증을 그릴 수 있어야 합니다.
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";

export const PRINT_JOB_STATUSES = ["PENDING", "PRINTING", "PRINTED", "FAILED", "CANCELED"];

// 에이전트가 claim 후 응답 없이 사라졌을 때 대기로 되돌리는 기준(초)과 자동 실패 한도입니다.
const STALE_PRINTING_SECONDS = 120;
const PRINT_MAX_ATTEMPTS = 5;

export const PAYMENT_METHOD_LABELS = {
  CARD: "카드",
  CASH: "현금",
  BANK: "계좌이체",
  KAKAO_PAY: "카카오페이",
  NAVER_PAY: "네이버페이",
  GIFT_CARD: "상품권",
  GIFT_CERT: "혼자야 기프티콘",
  PREPAID: "선불권",
  OTHER: "기타",
  DISCOUNT: "할인 처리",
};

const CASH_RECEIPT_TYPE_LABELS = {
  PHONE: "휴대폰 번호",
  BIZ: "사업자등록번호",
};

function trimText(value, maxLength) {
  return String(value ?? "")
    .trim()
    .slice(0, maxLength);
}

export function getPaymentMethodLabel(method) {
  const key = String(method || "")
    .trim()
    .toUpperCase();

  return PAYMENT_METHOD_LABELS[key] || key || "기타";
}

export function makeReceiptNo(receiptId) {
  return String(receiptId || "")
    .replace(/[^0-9a-zA-Z]/g, "")
    .slice(0, 8)
    .toUpperCase();
}

export function makeInternalApprovalNo(paymentId) {
  const compact = String(paymentId || "")
    .replace(/[^0-9a-zA-Z]/g, "")
    .toUpperCase();

  return compact ? `PAY-${compact.slice(-10)}` : "";
}

function toPaymentAmount(value) {
  const amount = Math.round(Number(value || 0));

  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function normalizeItems(items) {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.slice(0, 100).map((item) => ({
    name: trimText(item?.name, 80) || "메뉴",
    quantity: Math.max(1, Math.trunc(Number(item?.quantity || 1))),
    amount: toPaymentAmount(item?.amount),
    options: Array.isArray(item?.options)
      ? item.options.map((option) => trimText(option, 80)).filter(Boolean).slice(0, 10)
      : [],
  }));
}

export function buildReceiptItemsFromOrders(orderRows = []) {
  const items = [];

  for (const order of Array.isArray(orderRows) ? orderRows : []) {
    for (const item of Array.isArray(order?.items) ? order.items : []) {
      const options = Array.isArray(item?.selectedOptions)
        ? item.selectedOptions
            .map((option) => {
              const groupName = trimText(option?.groupName, 40);
              const optionName = trimText(option?.optionName, 60);
              return [groupName, optionName].filter(Boolean).join(" ");
            })
            .filter(Boolean)
        : [];

      items.push({
        name: trimText(item?.productName || item?.name, 80) || "메뉴",
        quantity: Math.max(1, Math.trunc(Number(item?.quantity || 1))),
        amount: toPaymentAmount(item?.totalPrice ?? item?.unitPrice ?? 0),
        options,
      });
    }
  }

  return items;
}

export function toStoreSnapshot(settings = {}) {
  return {
    name: trimText(settings.businessName ?? settings.business_name, 60) || "혼자야",
    ownerName: trimText(settings.businessOwnerName ?? settings.business_owner_name, 40),
    registrationNo: trimText(
      settings.businessRegistrationNo ?? settings.business_registration_no,
      40
    ),
    address: trimText(settings.businessAddress ?? settings.business_address, 120),
    phone: trimText(settings.businessPhone ?? settings.business_phone, 40),
  };
}

// 결제 확정 시점의 영수증 스냅샷을 만듭니다. 금액·결제 수단은 모두 서버가 계산한 값을 씁니다.
export function buildReceiptPrintPayload({
  receiptId,
  orderSheetId,
  requestRow,
  businessSnapshot,
  finalSheet,
  sheetPayments = [],
  paidAt = new Date(),
  confirmedByName = "",
}) {
  const snapshot =
    requestRow?.snapshot && typeof requestRow.snapshot === "object" ? requestRow.snapshot : {};

  const totalAmount = toPaymentAmount(finalSheet?.total_amount ?? snapshot.totalAmount);
  const originalAmount = toPaymentAmount(
    finalSheet?.original_amount ?? snapshot.originalAmount ?? totalAmount
  );
  const discountTotal = toPaymentAmount(finalSheet?.discount_total ?? snapshot.discountTotal);
  const pointsUsed = toPaymentAmount(finalSheet?.points_used ?? snapshot.pointsUsed);

  const payments = (Array.isArray(sheetPayments) ? sheetPayments : [])
    .map((row) => {
      const approvalNo = trimText(row?.approvalNo ?? row?.approval_number, 40);

      return {
        method: String(row?.method || "OTHER")
          .trim()
          .toUpperCase(),
        methodLabel: getPaymentMethodLabel(row?.method),
        amount: toPaymentAmount(row?.amount),
        approvalNo: approvalNo || makeInternalApprovalNo(row?.id),
      };
    })
    .filter((row) => row.amount > 0);

  if (payments.length === 0 && totalAmount <= 0) {
    payments.push({
      method: "DISCOUNT",
      methodLabel: getPaymentMethodLabel("DISCOUNT"),
      amount: 0,
      approvalNo: "",
    });
  }

  const tableNumber = trimText(
    finalSheet?.table_number ?? snapshot.tableNumber ?? requestRow?.table_number,
    20
  );
  const displayName = trimText(
    finalSheet?.display_name ?? snapshot.displayName ?? requestRow?.display_name,
    60
  );

  const cashReceiptRequested = requestRow?.cash_receipt_requested === true;
  const cashReceiptType = String(requestRow?.cash_receipt_type || "")
    .trim()
    .toUpperCase();
  const paidAtDate = paidAt instanceof Date ? paidAt : new Date(paidAt || Date.now());

  return {
    version: 1,
    kind: "RECEIPT",
    receiptId: String(receiptId || ""),
    receiptNo: makeReceiptNo(receiptId),
    orderSheetId: String(orderSheetId || ""),
    paidAt: Number.isNaN(paidAtDate.getTime())
      ? new Date().toISOString()
      : paidAtDate.toISOString(),
    store: toStoreSnapshot(businessSnapshot),
    table: {
      number: tableNumber,
      label: displayName || (tableNumber ? `${tableNumber}번 테이블` : ""),
    },
    items: normalizeItems(snapshot.items),
    totals: {
      originalAmount,
      discountTotal,
      pointsUsed,
      totalAmount,
    },
    payments,
    cashReceipt: {
      requested: cashReceiptRequested,
      type: cashReceiptType,
      typeLabel: CASH_RECEIPT_TYPE_LABELS[cashReceiptType] || "",
      number: trimText(requestRow?.cash_receipt_number, 40),
      status: cashReceiptRequested
        ? trimText(requestRow?.cash_receipt_status, 20).toUpperCase() || "REQUESTED"
        : "NONE",
      approvalNo: trimText(requestRow?.cash_receipt_approval_no, 60),
    },
    customerNote: trimText(requestRow?.customer_note, 200),
    confirmedByName: trimText(confirmedByName, 40),
  };
}

// 결제 트랜잭션 안에서 호출합니다(같은 client 를 넘겨야 결제와 함께 커밋/롤백됩니다).
export async function enqueuePrintJob(
  client,
  { paymentReceiptId = null, orderSheetId = "", kind = "RECEIPT", payload = {} }
) {
  const { rows } = await client.query(
    `insert into public.print_jobs
       (payment_receipt_id, order_sheet_id, kind, status, payload)
     values ($1, $2, $3, 'PENDING', $4::jsonb)
     returning id`,
    [paymentReceiptId || null, orderSheetId || "", kind, JSON.stringify(payload)]
  );

  return rows[0]?.id || null;
}

function toPrintJobDto(row) {
  const payload = row.payload && typeof row.payload === "object" ? row.payload : null;
  const payloadItems = Array.isArray(payload?.items) ? payload.items.length : 0;

  return {
    id: row.id,
    kind: row.kind || "RECEIPT",
    status: row.status,
    orderSheetId: row.order_sheet_id || "",
    paymentReceiptId: row.payment_receipt_id || null,
    attempts: Number(row.attempts || 0),
    lastError: row.last_error || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    printedAt: row.printed_at || null,
    tableLabel: row.table_label ?? trimText(payload?.table?.label, 60),
    tableNumber: row.table_number ?? trimText(payload?.table?.number, 20),
    totalAmount: Number(row.total_amount ?? toPaymentAmount(payload?.totals?.totalAmount)),
    itemCount: Number(row.item_count ?? payloadItems),
  };
}

export async function listPrintJobs({ limit = 30 } = {}) {
  const parsed = Number(limit);
  const safeLimit = Number.isFinite(parsed) ? Math.min(Math.max(Math.trunc(parsed), 1), 100) : 30;

  const { rows } = await pool.query(
    `select id, payment_receipt_id, order_sheet_id, kind, status, attempts, last_error,
            created_at, updated_at, printed_at,
            coalesce(payload #>> '{table,label}', '') as table_label,
            coalesce(payload #>> '{table,number}', '') as table_number,
            coalesce((payload #>> '{totals,totalAmount}')::int, 0) as total_amount,
            jsonb_array_length(
              case when jsonb_typeof(payload -> 'items') = 'array' then payload -> 'items' else '[]'::jsonb end
            ) as item_count
       from public.print_jobs
      order by created_at desc
      limit $1`,
    [safeLimit]
  );

  return rows.map(toPrintJobDto);
}

async function findPrintJobStatus(jobId) {
  const { rows } = await pool.query(`select status from public.print_jobs where id = $1`, [jobId]);

  return rows[0]?.status || "";
}

export async function retryPrintJob(jobId) {
  const { rows } = await pool.query(
    `update public.print_jobs
        set status = 'PENDING', attempts = 0, last_error = '', updated_at = now()
      where id = $1
        and status = 'FAILED'
      returning *`,
    [jobId]
  );

  if (rows.length > 0) {
    return toPrintJobDto(rows[0]);
  }

  const status = await findPrintJobStatus(jobId);

  if (!status) {
    throw new HttpError(404, "HJ404", "출력 작업을 찾을 수 없어요.");
  }

  throw new HttpError(409, "HJ409", "실패한 출력 작업만 다시 출력할 수 있어요.");
}

export async function cancelPrintJob(jobId) {
  const { rows } = await pool.query(
    `update public.print_jobs
        set status = 'CANCELED', updated_at = now()
      where id = $1
        and status = 'PENDING'
      returning *`,
    [jobId]
  );

  if (rows.length > 0) {
    return toPrintJobDto(rows[0]);
  }

  const status = await findPrintJobStatus(jobId);

  if (!status) {
    throw new HttpError(404, "HJ404", "출력 작업을 찾을 수 없어요.");
  }

  if (status === "PRINTING") {
    throw new HttpError(409, "HJ409", "이미 출력 중인 작업은 취소할 수 없어요.");
  }

  throw new HttpError(409, "HJ409", "대기 중인 출력 작업만 취소할 수 있어요.");
}

// 테스트 출력: 프린터 연결을 확인할 수 있도록 샘플 영수증 작업을 하나 넣습니다.
export async function enqueueTestPrintJob() {
  const { rows: settingsRows } = await pool.query(
    `select business_name, business_owner_name, business_registration_no,
            business_address, business_phone
       from public.staff_contract_settings
      where id = true`
  );

  const payload = {
    version: 1,
    kind: "TEST",
    printedAt: new Date().toISOString(),
    store: toStoreSnapshot(settingsRows[0] || {}),
  };

  const { rows } = await pool.query(
    `insert into public.print_jobs (payment_receipt_id, order_sheet_id, kind, status, payload)
     values (null, '', 'TEST', 'PENDING', $1::jsonb)
     returning *`,
    [JSON.stringify(payload)]
  );

  return toPrintJobDto(rows[0]);
}

// 완료된 주문서의 영수증 스냅샷을 다시 만듭니다.
// 종이 재출력과 전자 영수증 이미지 생성이 같은 payload 를 사용합니다.
export async function loadReceiptPayloadForOrderSheet({
  orderSheetId = "",
  receiptId = "",
} = {}) {
  const safeId = trimText(orderSheetId, 100);

  if (!safeId) {
    throw new HttpError(400, "HJ400", "주문서 번호가 필요해요.");
  }

  const { rows: sheetRows } = await pool.query(
    `select id, table_number, display_name, status, payment_status,
            original_amount, discount_total, total_amount, points_used, paid_at
       from public.order_sheets
      where id = $1`,
    [safeId]
  );
  const sheet = sheetRows[0];

  if (!sheet) {
    throw new HttpError(404, "HJ404", "주문서를 찾을 수 없어요.");
  }

  const { rows: paymentRows } = await pool.query(
    `select id, method, amount, approval_number, occurred_at
       from public.payments
      where order_sheet_id = $1
      order by occurred_at asc, id asc`,
    [safeId]
  );
  const totalAmount = Number(sheet.total_amount || 0);

  if (
    sheet.payment_status !== "COMPLETED" ||
    (paymentRows.length === 0 && totalAmount > 0)
  ) {
    throw new HttpError(
      409,
      "HJ409",
      "결제 완료된 주문서만 영수증을 출력할 수 있어요."
    );
  }

  const { rows: orderRows } = await pool.query(
    `select items
       from public.orders
      where order_sheet_id = $1
        and status <> 'CANCELLED'
      order by created_at asc, id asc`,
    [safeId]
  );

  const items = buildReceiptItemsFromOrders(orderRows);

  const { rows: settingsRows } = await pool.query(
    `select business_name, business_owner_name, business_registration_no,
            business_address, business_phone
       from public.staff_contract_settings
      where id = true`
  );

  const safeReceiptId = trimText(receiptId, 100);
  let receipt = null;

  if (safeReceiptId) {
    const { rows: receiptRows } = await pool.query(
      `select id, cash_receipt_requested, cash_receipt_type, cash_receipt_number,
              cash_receipt_status, cash_receipt_approval_no, receipt_method,
              receipt_phone, delivery_status, delivery_provider,
              delivery_message_id, delivery_error, delivered_at
         from public.payment_receipts
        where id = $1
          and order_sheet_id = $2
        limit 1`,
      [safeReceiptId, safeId]
    );
    receipt = receiptRows[0] || null;

    if (!receipt) {
      throw new HttpError(404, "HJ404", "영수증 기록을 찾을 수 없어요.");
    }
  } else {
    const { rows: receiptRows } = await pool.query(
      `select id, cash_receipt_requested, cash_receipt_type, cash_receipt_number,
              cash_receipt_status, cash_receipt_approval_no, receipt_method,
              receipt_phone, delivery_status, delivery_provider,
              delivery_message_id, delivery_error, delivered_at
         from public.payment_receipts
        where order_sheet_id = $1
        order by created_at desc
        limit 1`,
      [safeId]
    );
    receipt = receiptRows[0] || null;
  }

  const { rows: requestRows } = await pool.query(
    `select customer_note
       from public.payment_requests
      where order_sheet_id = $1
        and status = 'COMPLETED'
      order by completed_at desc nulls last
      limit 1`,
    [safeId]
  );
  const lastPayment = paymentRows[paymentRows.length - 1] || null;

  const payload = buildReceiptPrintPayload({
    receiptId: receipt?.id || sheet.id,
    orderSheetId: safeId,
    requestRow: {
      snapshot: { items },
      table_number: sheet.table_number || "",
      display_name: sheet.display_name || "",
      cash_receipt_requested: receipt?.cash_receipt_requested === true,
      cash_receipt_type: receipt?.cash_receipt_type || "",
      cash_receipt_number: receipt?.cash_receipt_number || "",
      cash_receipt_status: receipt?.cash_receipt_status || "",
      cash_receipt_approval_no: receipt?.cash_receipt_approval_no || "",
      customer_note: requestRows[0]?.customer_note || "",
    },
    businessSnapshot: settingsRows[0] || {},
    finalSheet: sheet,
    sheetPayments: paymentRows,
    paidAt: sheet.paid_at || lastPayment?.occurred_at || new Date(),
    confirmedByName: "",
  });

  return { payload, sheet, receipt, paymentRows };
}

// 관리자 결제 내역에서 완료된 주문서의 영수증을 다시 출력할 때 사용합니다.
export async function enqueueOrderSheetReceiptPrintJob({ orderSheetId = "" } = {}) {
  const { payload, sheet, receipt } = await loadReceiptPayloadForOrderSheet({
    orderSheetId,
  });

  const { rows: jobRows } = await pool.query(
    `insert into public.print_jobs
       (payment_receipt_id, order_sheet_id, kind, status, payload)
     values ($1, $2, 'RECEIPT', 'PENDING', $3::jsonb)
     returning *`,
    [receipt?.id || null, sheet.id, JSON.stringify(payload)]
  );

  return toPrintJobDto(jobRows[0]);
}

// print-agent 가 호출: 오래된 PRINTING 정리 후 가장 오래된 PENDING 하나를 PRINTING 으로 점유합니다.
export async function claimPrintJob() {
  const client = await pool.connect();

  try {
    await client.query("begin");

    // 에이전트가 출력 도중 멈추면 PRINTING 으로 남습니다. 일정 시간이 지나면 대기로
    // 되돌리고, 재시도 한도를 넘겼으면 실패로 확정합니다.
    await client.query(
      `update public.print_jobs
          set status = case when attempts >= $2 then 'FAILED' else 'PENDING' end,
              last_error = case when attempts >= $2
                                then '출력 응답 시간 초과로 실패 처리했어요'
                                else '출력 응답 시간 초과 - 다시 대기' end,
              updated_at = now()
        where status = 'PRINTING'
          and updated_at < now() - ($1::int * interval '1 second')`,
      [STALE_PRINTING_SECONDS, PRINT_MAX_ATTEMPTS]
    );

    const { rows } = await client.query(
      `update public.print_jobs
          set status = 'PRINTING', attempts = attempts + 1, updated_at = now()
        where id = (
          select id
            from public.print_jobs
           where status = 'PENDING'
           order by created_at asc
           limit 1
           for update skip locked
        )
        returning id, kind, payload, attempts`
    );

    await client.query("commit");

    if (rows.length === 0) {
      return null;
    }

    const row = rows[0];

    return {
      id: row.id,
      kind: row.kind || "RECEIPT",
      attempts: Number(row.attempts || 0),
      payload: row.payload && typeof row.payload === "object" ? row.payload : {},
    };
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// print-agent 가 호출: 출력 결과를 반영합니다. PRINTING 상태일 때만 바뀝니다.
export async function completePrintJob({ jobId, ok, error = "" }) {
  const safeError = trimText(error, 300);

  const { rows } = ok
    ? await pool.query(
        `update public.print_jobs
            set status = 'PRINTED', printed_at = now(), last_error = '', updated_at = now()
          where id = $1
            and status = 'PRINTING'
          returning *`,
        [jobId]
      )
    : await pool.query(
        `update public.print_jobs
            set status = 'FAILED', last_error = $2, updated_at = now()
          where id = $1
            and status = 'PRINTING'
          returning *`,
        [jobId, safeError || "프린터 출력에 실패했어요"]
      );

  if (rows.length > 0) {
    return toPrintJobDto(rows[0]);
  }

  const status = await findPrintJobStatus(jobId);

  if (!status) {
    throw new HttpError(404, "HJ404", "출력 작업을 찾을 수 없어요.");
  }

  throw new HttpError(409, "HJ409", "이미 처리된 출력 작업이에요.");
}
