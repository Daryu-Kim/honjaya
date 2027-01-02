// Electronic receipt preparation and MMS delivery API.
import { writeAuditLog } from "../../auth/audit.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import {
  getLatestReceiptForSheet,
  prepareElectronicReceipt,
  sendElectronicReceipt,
} from "../../receipts.js";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function maskPhone(phone) {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  return digits.length >= 4 ? `****${digits.slice(-4)}` : "";
}

export function registerPaymentReceiptRoutes(app) {
  const requireView = createStaffGuard(PERMISSIONS.PAYMENT_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.PAYMENT_MANAGE);

  app.get(
    "/api/payment-receipts/latest",
    { preHandler: requireView },
    async (request) => {
      const query = request.query || {};
      const receipt = await getLatestReceiptForSheet({
        orderSheetId: query.orderSheetId || "",
      });

      return { receipt };
    }
  );

  app.post(
    "/api/payment-receipts/prepare-electronic",
    { preHandler: requireManage },
    async (request) => {
      const body = readBody(request);

      return prepareElectronicReceipt({
        orderSheetId: body.orderSheetId,
        phone: body.phone,
      });
    }
  );

  app.post(
    "/api/payment-receipts/:receiptId/send-electronic",
    { preHandler: requireManage },
    async (request) => {
      const body = readBody(request);
      const employee = request.staff?.employee || null;
      const result = await sendElectronicReceipt({
        receiptId: request.params.receiptId,
        imageDataUrl: body.imageDataUrl,
        phone: body.phone,
      });

      await writeAuditLog({
        employee,
        action: "payment_receipt.send_electronic",
        targetType: "payment_receipt",
        targetId: result.receipt?.id || "",
        detail: {
          orderSheetId: result.receipt?.orderSheetId || "",
          phone: maskPhone(result.receipt?.phone),
          deliveryStatus: result.receipt?.deliveryStatus || "",
          provider: result.receipt?.deliveryProvider || "",
          dryRun: result.dryRun === true,
        },
        ip: request.ip || "",
        log: request.log,
      });

      return result;
    }
  );
}
