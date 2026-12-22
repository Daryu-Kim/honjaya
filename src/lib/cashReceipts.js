// P24-3 — 현금영수증 발급 요청 API 호출 도우미.
import { apiGet, apiPost } from "@/lib/api";

const DEFAULT_PROVIDER = { name: "none", ready: false };

export async function fetchCashReceipts(limit = 30) {
  const data = await apiGet(
    `/api/cash-receipts?limit=${encodeURIComponent(limit)}`
  );

  return {
    receipts: Array.isArray(data?.receipts) ? data.receipts : [],
    provider:
      data?.provider && typeof data.provider === "object"
        ? {
            name: String(data.provider.name || "none"),
            ready: data.provider.ready === true,
          }
        : { ...DEFAULT_PROVIDER },
  };
}

export async function manualIssueCashReceipt(receiptId, approvalNo) {
  const data = await apiPost(
    `/api/cash-receipts/${encodeURIComponent(receiptId)}/manual-issue`,
    { approvalNo }
  );
  return data?.receipt || null;
}

export async function retryCashReceipt(receiptId) {
  const data = await apiPost(
    `/api/cash-receipts/${encodeURIComponent(receiptId)}/retry`,
    {}
  );
  return data?.receipt || null;
}
