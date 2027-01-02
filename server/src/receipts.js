// Electronic receipt image storage + MMS delivery.
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";
import { sendMms } from "./messaging.js";
import { loadReceiptPayloadForOrderSheet } from "./printJobs.js";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MOBILE_PHONE_PATTERN = /^01[016789][0-9]{7,8}$/;

export function normalizeReceiptMethod(value) {
  const method = String(value || "PAPER")
    .trim()
    .toUpperCase();

  if (!method) return "PAPER";

  if (method !== "PAPER" && method !== "ELECTRONIC") {
    throw new HttpError(
      400,
      "HJ400",
      "영수증 방식은 종이 영수증 또는 전자 영수증만 선택할 수 있어요."
    );
  }

  return method;
}

export function normalizeReceiptPhone(value) {
  const digits = String(value || "").replace(/[^0-9]/g, "");

  if (digits.startsWith("82")) {
    return `0${digits.slice(2)}`;
  }

  return digits;
}

export function isValidMobilePhone(phone) {
  return MOBILE_PHONE_PATTERN.test(String(phone || ""));
}

function trimText(value, maxLength = 100) {
  return String(value ?? "")
    .trim()
    .slice(0, maxLength);
}

function mapReceiptDto(row) {
  return {
    id: row.id,
    orderSheetId: row.order_sheet_id || "",
    paymentId: row.payment_id || null,
    method: row.receipt_method || "PAPER",
    phone: row.receipt_phone || "",
    deliveryStatus: row.delivery_status || "NONE",
    deliveryProvider: row.delivery_provider || "",
    deliveryMessageId: row.delivery_message_id || "",
    deliveryError: row.delivery_error || "",
    deliveredAt: row.delivered_at || null,
    imageSize: Number(row.image_size || 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

function parseImageDataUrl(dataUrl) {
  const text = String(dataUrl || "").trim();
  const match = /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    text
  );

  if (!match) {
    throw new HttpError(
      400,
      "HJ400",
      "영수증 이미지는 PNG 또는 JPEG 형식이어야 해요."
    );
  }

  let mime = match[1].toLowerCase();

  if (mime === "image/jpg") mime = "image/jpeg";

  const base64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(base64, "base64");

  if (!buffer.length) {
    throw new HttpError(400, "HJ400", "영수증 이미지가 비어 있어요.");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(
      400,
      "HJ400",
      "영수증 이미지가 너무 커요. 4MB 이하로 다시 만들어 주세요."
    );
  }

  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  if ((mime === "image/png" && !isPng) || (mime === "image/jpeg" && !isJpeg)) {
    throw new HttpError(
      400,
      "HJ400",
      "영수증 이미지 파일이 올바르지 않아요."
    );
  }

  return {
    buffer,
    mime,
    extension: mime === "image/png" ? "png" : "jpg",
  };
}

export async function getLatestReceiptForSheet({ orderSheetId = "" } = {}) {
  const safeId = trimText(orderSheetId, 100);

  if (!safeId) {
    throw new HttpError(400, "HJ400", "주문서 번호가 필요해요.");
  }

  const { rows } = await pool.query(
    `select id, order_sheet_id, payment_id, receipt_method, receipt_phone,
            delivery_status, delivery_provider, delivery_message_id,
            delivery_error, delivered_at, image_size, created_at, updated_at
       from public.payment_receipts
      where order_sheet_id = $1
      order by created_at desc
      limit 1`,
    [safeId]
  );

  return rows[0] ? mapReceiptDto(rows[0]) : null;
}

// 관리자 재출력용: 현재 주문서 스냅샷으로 전자 영수증 기록을 새로 만들고 payload 를 돌려줍니다.
export async function prepareElectronicReceipt({
  orderSheetId = "",
  phone = "",
} = {}) {
  const safeId = trimText(orderSheetId, 100);
  const safePhone = normalizeReceiptPhone(phone);

  if (!safeId) {
    throw new HttpError(400, "HJ400", "주문서 번호가 필요해요.");
  }

  if (!isValidMobilePhone(safePhone)) {
    throw new HttpError(
      400,
      "HJ400",
      "전자 영수증을 받을 휴대폰 번호를 정확히 입력해 주세요."
    );
  }

  const first = await loadReceiptPayloadForOrderSheet({ orderSheetId: safeId });
  const { rows: paymentRows } = await pool.query(
    `select id
       from public.payments
      where order_sheet_id = $1
      order by occurred_at desc, id desc
      limit 1`,
    [safeId]
  );
  const { rows: requestRows } = await pool.query(
    `select id
       from public.payment_requests
      where order_sheet_id = $1
        and status = 'COMPLETED'
      order by completed_at desc nulls last
      limit 1`,
    [safeId]
  );

  const { rows: inserted } = await pool.query(
    `insert into public.payment_receipts
       (payment_request_id, order_sheet_id, payment_id, receipt_requested,
        receipt_method, receipt_phone, delivery_status, business_snapshot)
     values ($1, $2, $3, true, 'ELECTRONIC', $4, 'PENDING', $5::jsonb)
     returning id, order_sheet_id, payment_id, receipt_method, receipt_phone,
               delivery_status, delivery_provider, delivery_message_id,
               delivery_error, delivered_at, image_size, created_at, updated_at`,
    [
      requestRows[0]?.id || null,
      safeId,
      paymentRows[0]?.id || null,
      safePhone,
      JSON.stringify(first.payload.store || {}),
    ]
  );
  const receipt = inserted[0];
  const second = await loadReceiptPayloadForOrderSheet({
    orderSheetId: safeId,
    receiptId: receipt.id,
  });

  return {
    receipt: mapReceiptDto(receipt),
    payload: second.payload,
  };
}

export async function sendElectronicReceipt({
  receiptId = "",
  imageDataUrl = "",
  phone = "",
} = {}) {
  const safeReceiptId = trimText(receiptId, 100);

  if (!safeReceiptId) {
    throw new HttpError(400, "HJ400", "영수증 번호가 필요해요.");
  }

  const { rows } = await pool.query(
    `select id, order_sheet_id, payment_id, receipt_method, receipt_phone,
            delivery_status, delivery_provider, delivery_message_id,
            delivery_error, delivered_at, image_data, image_mime, image_size,
            created_at, updated_at
       from public.payment_receipts
      where id = $1`,
    [safeReceiptId]
  );
  const receipt = rows[0];

  if (!receipt) {
    throw new HttpError(404, "HJ404", "영수증 기록을 찾을 수 없어요.");
  }

  if ((receipt.receipt_method || "PAPER") !== "ELECTRONIC") {
    throw new HttpError(
      409,
      "HJ409",
      "전자 영수증으로 준비된 기록만 발송할 수 있어요."
    );
  }

  const requestedPhone = normalizeReceiptPhone(phone);
  const targetPhone = requestedPhone || receipt.receipt_phone || "";

  if (!isValidMobilePhone(targetPhone)) {
    throw new HttpError(
      400,
      "HJ400",
      "전자 영수증을 받을 휴대폰 번호를 정확히 입력해 주세요."
    );
  }

  const parsedImage = imageDataUrl ? parseImageDataUrl(imageDataUrl) : null;
  const storedBuffer =
    receipt.image_data && Buffer.isBuffer(receipt.image_data)
      ? receipt.image_data
      : receipt.image_data
        ? Buffer.from(receipt.image_data)
        : null;
  const imageBuffer = parsedImage?.buffer || storedBuffer;

  if (!imageBuffer || !imageBuffer.length) {
    throw new HttpError(
      400,
      "HJ400",
      "영수증 이미지를 먼저 만들어 주세요."
    );
  }

  const imageMime = parsedImage?.mime || receipt.image_mime || "image/jpeg";
  const imageExtension = imageMime === "image/png" ? "png" : "jpg";

  await pool.query(
    `update public.payment_receipts
        set receipt_phone = $2,
            delivery_status = 'PENDING',
            delivery_error = '',
            image_data = $3,
            image_mime = $4,
            image_size = $5,
            image_updated_at = now(),
            updated_at = now()
      where id = $1`,
    [safeReceiptId, targetPhone, imageBuffer, imageMime, imageBuffer.length]
  );

  try {
    const result = await sendMms({
      to: targetPhone,
      text: "[혼자야] 결제 영수증 이미지를 보내드립니다. 감사합니다.",
      subject: "[혼자야] 영수증",
      image: {
        buffer: imageBuffer,
        mime: imageMime,
        filename: `honjaya-receipt-${safeReceiptId}.${imageExtension}`,
      },
    });

    const { rows: updated } = await pool.query(
      `update public.payment_receipts
          set delivery_status = 'SENT',
              delivery_provider = $2,
              delivery_message_id = $3,
              delivery_error = '',
              delivered_at = now(),
              updated_at = now()
        where id = $1
        returning id, order_sheet_id, payment_id, receipt_method, receipt_phone,
                  delivery_status, delivery_provider, delivery_message_id,
                  delivery_error, delivered_at, image_size, created_at, updated_at`,
      [safeReceiptId, result.provider || "", result.id || ""]
    );

    return {
      receipt: mapReceiptDto(updated[0]),
      dryRun: result.dryRun === true,
    };
  } catch (error) {
    const message = trimText(error?.message || "전자 영수증 발송에 실패했어요.", 300);

    await pool
      .query(
        `update public.payment_receipts
            set delivery_status = 'FAILED',
                delivery_error = $2,
                updated_at = now()
          where id = $1`,
        [safeReceiptId, message]
      )
      .catch(() => {});

    throw error;
  }
}
