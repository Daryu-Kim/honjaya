// print_jobs.payload(서버가 만든 스냅샷) → 영수증 그리기 명령(ops)으로 변환합니다.
// 실제 도트 렌더링은 escpos.js 가 담당합니다.

const moneyFormatter = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });

const dateTimeFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const CASH_RECEIPT_STATUS_LABELS = {
  NONE: "요청 안 함",
  REQUESTED: "발급 요청",
  ISSUED: "발급 완료",
  FAILED: "발급 실패",
};

function text(value, maxLength = 200) {
  return String(value ?? "")
    .trim()
    .slice(0, maxLength);
}

function amountNumber(value) {
  const parsed = Math.round(Number(value || 0));

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatMoney(value) {
  return `${moneyFormatter.format(amountNumber(value))}원`;
}

export function formatDateTime(value) {
  const date = value ? new Date(value) : new Date();

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const parts = {};

  for (const part of dateTimeFormatter.formatToParts(date)) {
    parts[part.type] = part.value;
  }

  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function buildStoreHeader(store, ops) {
  ops.push({ type: "logo" });
  ops.push({ type: "title", text: text(store.name, 60) || "혼자야" });

  const ownerName = text(store.ownerName, 40);

  if (ownerName) {
    ops.push({ type: "center", text: `대표 ${ownerName}` });
  }

  const registrationNo = text(store.registrationNo, 40);

  if (registrationNo) {
    ops.push({ type: "center", text: `사업자등록번호 ${registrationNo}` });
  }

  const address = text(store.address, 120);

  if (address) {
    ops.push({ type: "center", text: address });
  }

  const phone = text(store.phone, 40);

  if (phone) {
    ops.push({ type: "center", text: `TEL ${phone}` });
  }
}

function buildTestOps(payload) {
  const ops = [];

  buildStoreHeader(payload.store || {}, ops);
  ops.push({ type: "divider" });
  ops.push({ type: "center", text: "영수증 테스트 출력", size: 28, bold: true });
  ops.push({ type: "space", size: 10 });

  const printedAt = formatDateTime(payload.printedAt);

  if (printedAt) {
    ops.push({ type: "center", text: `일시 ${printedAt}` });
    ops.push({ type: "space", size: 8 });
  }

  ops.push({ type: "note", text: "프린터가 정상적으로 연결되었습니다.", align: "center" });
  ops.push({ type: "divider" });
  ops.push({ type: "footer", text: "감사합니다" });

  return ops;
}

function buildOrderReceiptOps(payload) {
  const ops = [];
  const totals = payload.totals || {};

  buildStoreHeader(payload.store || {}, ops);
  ops.push({ type: "space", size: 8 });
  ops.push({ type: "center", text: "영수증", size: 28, bold: true });
  ops.push({ type: "space", size: 4 });
  ops.push({ type: "divider" });

  const table = payload.table || {};
  const tableLabel = text(table.label, 60) || (text(table.number, 20) ? `${text(table.number, 20)}번 테이블` : "");
  const receiptNo = text(payload.receiptNo, 20);

  if (tableLabel) {
    ops.push({ type: "kv", label: "테이블", value: tableLabel, size: 24, bold: true });
  }

  if (receiptNo) {
    ops.push({ type: "kv", label: "영수증번호", value: receiptNo, size: 22 });
  }

  const paidAt = formatDateTime(payload.paidAt);

  if (paidAt) {
    ops.push({ type: "kv", label: "결제일시", value: paidAt, size: 22 });
  }

  ops.push({ type: "divider" });

  const items = Array.isArray(payload.items) ? payload.items : [];

  if (items.length === 0) {
    ops.push({ type: "center", text: "주문 내역이 없습니다.", size: 22 });
  } else {
    for (const item of items) {
      ops.push({
        type: "item",
        name: text(item?.name, 80) || "메뉴",
        qty: Math.max(1, Math.trunc(Number(item?.quantity || 1))),
        amount: formatMoney(item?.amount),
        options: Array.isArray(item?.options)
          ? item.options.map((option) => text(option, 80)).filter(Boolean)
          : [],
      });
    }
  }

  ops.push({ type: "divider" });

  const originalAmount = amountNumber(totals.originalAmount);
  const discountTotal = amountNumber(totals.discountTotal);
  const pointsUsed = amountNumber(totals.pointsUsed);
  const totalAmount = amountNumber(totals.totalAmount);

  ops.push({ type: "kv", label: "주문금액", value: formatMoney(originalAmount || totalAmount), size: 23 });

  if (discountTotal > 0) {
    ops.push({ type: "kv", label: "할인", value: `-${formatMoney(discountTotal)}`, size: 22 });
  }

  if (pointsUsed > 0) {
    ops.push({ type: "kv", label: "포인트 사용", value: `-${formatMoney(pointsUsed)}`, size: 22 });
  }

  ops.push({ type: "space", size: 4 });
  ops.push({ type: "kv", label: "결제금액", value: formatMoney(totalAmount), size: 28, bold: true });

  const payments = Array.isArray(payload.payments) ? payload.payments : [];

  if (payments.length > 0) {
    ops.push({ type: "space", size: 10 });

    payments.forEach((payment, index) => {
      if (index > 0) {
        ops.push({ type: "space", size: 4 });
      }

      const methodLabel = text(payment?.methodLabel, 40) || "결제";

      ops.push({
        type: "kv",
        label: methodLabel,
        value: formatMoney(payment?.amount),
        size: 22,
      });

      const approvalNo = text(payment?.approvalNo, 40);

      if (approvalNo) {
        ops.push({ type: "kv", label: "승인번호", value: approvalNo, size: 20 });
      }
    });
  }

  const cashReceipt = payload.cashReceipt || {};

  if (cashReceipt.requested === true) {
    const status = text(cashReceipt.status, 20).toUpperCase() || "REQUESTED";
    const typeLabel = text(cashReceipt.typeLabel, 40);
    const number = text(cashReceipt.number, 40);
    const approvalNo = text(cashReceipt.approvalNo, 60);

    ops.push({ type: "divider" });
    ops.push({
      type: "kv",
      label: "현금영수증",
      value: CASH_RECEIPT_STATUS_LABELS[status] || "발급 요청",
      size: 23,
      bold: true,
    });

    if (typeLabel) {
      ops.push({ type: "kv", label: "구분", value: typeLabel, size: 22 });
    }

    if (number) {
      ops.push({ type: "kv", label: "번호", value: number, size: 22 });
    }

    if (approvalNo) {
      ops.push({ type: "kv", label: "승인번호", value: approvalNo, size: 22 });
    }
  }

  const customerNote = text(payload.customerNote, 200);

  if (customerNote) {
    ops.push({ type: "divider" });
    ops.push({ type: "note", text: `요청사항: ${customerNote}` });
  }

  ops.push({ type: "divider" });
  ops.push({ type: "space", size: 4 });
  ops.push({ type: "center", text: "네이버 영수증 리뷰", size: 24, bold: true });
  ops.push({ type: "space", size: 2 });
  ops.push({
    type: "note",
    text: "네이버 지도·플레이스에서 영수증을 인증하고 리뷰를 남겨주세요.",
    align: "center",
  });
  ops.push({ type: "space", size: 4 });
  ops.push({ type: "divider" });
  ops.push({ type: "footer", text: "감사합니다" });

  return ops;
}

export function buildReceiptOps(payload) {
  const kind = text(payload?.kind, 20).toUpperCase() || "RECEIPT";

  return kind === "TEST" ? buildTestOps(payload) : buildOrderReceiptOps(payload);
}
