// P24 — 손님 결제 태블릿 API.
//
//   * 직원·관리자: /api/pay-display/* (payment.view 조회 / payment.manage 발급·전송·취소)
//   * 손님 태블릿: /api/pay-display/pair, /me, /me/selection (기기 쿠키 hj_pay 인증)
import { writeAuditLog } from "../../auth/audit.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import { HttpError } from "../../http/errors.js";
import {
  cancelPaymentRequest,
  clearPayDeviceCookie,
  createPairingCode,
  getCustomerPayState,
  listActivePaymentRequests,
  listPayDevices,
  pairDevice,
  readPayDeviceToken,
  resolvePayDevice,
  revokePayDevice,
  sendPaymentRequest,
  setPayDeviceCookie,
  submitCustomerSelection,
} from "../../payDisplay.js";

const DEVICE_REQUIRED_MESSAGE =
  "손님 태블릿 연결이 필요해요. 직원에게 연결 코드를 요청해 주세요.";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function clientIp(request) {
  return String(request.ip || request.headers["x-forwarded-for"] || "").slice(0, 100);
}

async function requirePayDevice(request, reply) {
  const token = readPayDeviceToken(request);
  const device = await resolvePayDevice(token);

  if (!device) {
    if (token) {
      clearPayDeviceCookie(reply, { request });
    }

    throw new HttpError(401, "HJ401", DEVICE_REQUIRED_MESSAGE);
  }

  return device;
}

export function registerPayDisplayRoutes(app) {
  const requireView = createStaffGuard(PERMISSIONS.PAYMENT_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.PAYMENT_MANAGE);

  // ── 직원(태블릿·관리자) ────────────────────────────────────────────────────
  app.post(
    "/api/pay-display/pairing-codes",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const pairing = await createPairingCode(employee);

      await writeAuditLog({
        employee,
        action: "pay_display.pairing_code",
        targetType: "pay_device",
        targetId: "pairing",
        detail: {},
        ip: clientIp(request),
      });

      return pairing;
    }
  );

  app.get("/api/pay-display/devices", { preHandler: requireView }, async () => ({
    devices: await listPayDevices(),
  }));

  app.post(
    "/api/pay-display/devices/:deviceId/revoke",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const revoked = await revokePayDevice(request.params.deviceId);

      await writeAuditLog({
        employee,
        action: "pay_display.revoke_device",
        targetType: "pay_device",
        targetId: revoked.id,
        detail: {},
        ip: clientIp(request),
      });

      return { deviceId: revoked.id };
    }
  );

  app.get("/api/pay-display/requests", { preHandler: requireView }, async () => ({
    requests: await listActivePaymentRequests(),
  }));

  app.post(
    "/api/pay-display/requests",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const body = readBody(request);
      const paymentRequest = await sendPaymentRequest({
        orderSheetId: body.orderSheetId,
        employee,
      });

      await writeAuditLog({
        employee,
        action: "pay_display.send_request",
        targetType: "payment_request",
        targetId: paymentRequest.id,
        detail: {
          orderSheetId: paymentRequest.orderSheetId,
          amount: paymentRequest.amount,
        },
        ip: clientIp(request),
      });

      return { request: paymentRequest };
    }
  );

  app.post(
    "/api/pay-display/requests/:requestId/cancel",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const canceled = await cancelPaymentRequest(request.params.requestId);

      await writeAuditLog({
        employee,
        action: "pay_display.cancel_request",
        targetType: "payment_request",
        targetId: canceled.id,
        detail: { orderSheetId: canceled.orderSheetId },
        ip: clientIp(request),
      });

      return { request: canceled };
    }
  );

  // ── 손님 태블릿(기기 쿠키 인증) ────────────────────────────────────────────
  app.post("/api/pay-display/pair", async (request, reply) => {
    const body = readBody(request);
    const { device, token } = await pairDevice({
      code: body.code,
      label: body.label,
      request,
      ip: clientIp(request),
    });

    setPayDeviceCookie(reply, token, { request });

    return {
      device: {
        id: device.id,
        label: device.label,
        pairedAt: device.pairedAt,
      },
    };
  });

  app.get("/api/pay-display/me", async (request, reply) => {
    const device = await requirePayDevice(request, reply);

    return getCustomerPayState(device);
  });

  app.post("/api/pay-display/me/selection", async (request, reply) => {
    const device = await requirePayDevice(request, reply);
    const body = readBody(request);
    const paymentRequest = await submitCustomerSelection({
      device,
      requestId: body.requestId,
      body,
    });

    return { request: paymentRequest };
  });
}
