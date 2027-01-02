// 전자 영수증 준비·발송 API 도우미.
import { apiGet, apiPost } from "@/lib/api";

export function normalizeReceiptPhone(value) {
  const digits = String(value || "").replace(/[^0-9]/g, "");

  if (digits.startsWith("82")) return `0${digits.slice(2)}`;

  return digits;
}

export function isValidMobilePhone(value) {
  return /^01[016789][0-9]{7,8}$/.test(normalizeReceiptPhone(value));
}

export function fetchLatestPaymentReceipt(orderSheetId) {
  const params = new URLSearchParams();
  params.set("orderSheetId", String(orderSheetId || ""));

  return apiGet(`/api/payment-receipts/latest?${params.toString()}`);
}

export function prepareElectronicReceipt({ orderSheetId, phone }) {
  return apiPost("/api/payment-receipts/prepare-electronic", {
    orderSheetId,
    phone: normalizeReceiptPhone(phone),
  });
}

export function sendElectronicReceipt({
  receiptId,
  imageDataUrl = "",
  phone = "",
}) {
  return apiPost(
    `/api/payment-receipts/${encodeURIComponent(
      String(receiptId || "")
    )}/send-electronic`,
    {
      imageDataUrl,
      phone: normalizeReceiptPhone(phone),
    }
  );
}
