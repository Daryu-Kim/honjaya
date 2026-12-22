// P24-3 — 현금영수증 발급 요청 API.
//
//   * 직원·관리자: /api/cash-receipts/* (payment.view 조회 / payment.manage 수동 발급 기록·다시 발급)
import { writeAuditLog } from "../../auth/audit.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import {
  getCashReceiptProviderInfo,
  issueCashReceipt,
  listCashReceipts,
  manualIssueCashReceipt,
} from "../../cashReceipts.js";
import { HttpError } from "../../http/errors.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value, label) {
  const id = String(value || "").trim();

  if (!UUID_RE.test(id)) {
    throw new HttpError(400, "HJ400", `${label} 번호 형식이 올바르지 않아요.`);
  }

  return id;
}

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function clientIp(request) {
  return String(request.ip || request.headers["x-forwarded-for"] || "").slice(0, 100);
}

export function registerCashReceiptRoutes(app) {
  const requireView = createStaffGuard(PERMISSIONS.PAYMENT_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.PAYMENT_MANAGE);

  app.get("/api/cash-receipts", { preHandler: requireView }, async (request) => ({
    receipts: await listCashReceipts({ limit: request.query?.limit }),
    provider: getCashReceiptProviderInfo(),
  }));

  app.post(
    "/api/cash-receipts/:receiptId/manual-issue",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const receiptId = assertUuid(request.params?.receiptId, "현금영수증");
      const body = readBody(request);
      const receipt = await manualIssueCashReceipt({
        receiptId,
        approvalNo: typeof body.approvalNo === "string" ? body.approvalNo : "",
      });

      await writeAuditLog({
        employee,
        action: "cash_receipt.manual_issue",
        targetType: "payment_receipt",
        targetId: receipt.id,
        detail: { approvalNo: receipt.approvalNo, amount: receipt.amount },
        ip: clientIp(request),
      });

      return { receipt };
    }
  );

  app.post(
    "/api/cash-receipts/:receiptId/retry",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const receiptId = assertUuid(request.params?.receiptId, "현금영수증");
      const receipt = await issueCashReceipt(receiptId);

      await writeAuditLog({
        employee,
        action: "cash_receipt.retry",
        targetType: "payment_receipt",
        targetId: receipt.id,
        detail: { status: receipt.status, error: receipt.error || "" },
        ip: clientIp(request),
      });

      return { receipt };
    }
  );
}
