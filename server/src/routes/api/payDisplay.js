// P24 — 손님 결제 태블릿 API.
//
//   * 직원·관리자: /api/pay-display/* (payment.view 조회 / payment.manage 전송·취소)
//   * 손님 화면(/pay): /me, /me/points, /me/selection — 기기 연결 없이 공개로 호출합니다.
//     (예전 페어링 API /pair, /pairing-codes, /devices 는 호환을 위해 남겨 둡니다.)
import { writeAuditLog } from "../../auth/audit.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import {
  cancelPaymentRequest,
  createPairingCode,
  deleteLegacyPayDisplayIdleImage,
  deletePayDisplayIdleImage,
  deletePayDisplayIdleVideo,
  getCustomerPayState,
  getLegacyPayDisplayIdleImage,
  getLegacyPayDisplayIdleImageMeta,
  getPayDisplayIdleImage,
  getPayDisplayIdleVideoChunk,
  getPayDisplayIdleVideoMeta,
  listActivePaymentRequests,
  listPayDevices,
  listPayDisplayIdleImages,
  listPayDisplayIdleVideos,
  lookupCustomerPointsForRequest,
  pairDevice,
  revokePayDevice,
  saveLegacyPayDisplayIdleImage,
  savePayDisplayIdleImage,
  savePayDisplayIdleVideo,
  sendPaymentRequest,
  setPayDeviceCookie,
  submitCustomerSelection,
} from "../../payDisplay.js";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function clientIp(request) {
  return String(request.ip || request.headers["x-forwarded-for"] || "").slice(0, 100);
}

function parseSingleRange(header, total) {
  const raw = String(header || "").trim();

  if (!raw.startsWith("bytes=")) return null;

  const spec = raw.slice("bytes=".length).split(",")[0].trim();
  const dashIndex = spec.indexOf("-");

  if (dashIndex < 0) return null;

  const startText = spec.slice(0, dashIndex).trim();
  const endText = spec.slice(dashIndex + 1).trim();
  let start;
  let end;

  if (startText === "") {
    const suffix = Number(endText);

    if (!Number.isInteger(suffix) || suffix <= 0 || total <= 0) return null;

    start = Math.max(total - suffix, 0);
    end = total - 1;
  } else {
    start = Number(startText);

    if (!Number.isInteger(start) || start < 0 || start >= total) return null;

    if (endText === "") {
      end = total - 1;
    } else {
      end = Number(endText);

      if (!Number.isInteger(end) || end < start) return null;

      end = Math.min(end, total - 1);
    }
  }

  return { start, end };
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

  app.get(
    "/api/pay-display/settings",
    { preHandler: requireView },
    async () => {
      let idleImages = [];
      let idleVideos = [];

      try {
        idleImages = await listPayDisplayIdleImages();
      } catch (error) {
        // 스키마 반영 전(배포 직후)에도 설정 조회 자체는 계속 동작해야 합니다.
        if (error?.code !== "42P01") throw error;
      }

      try {
        idleVideos = await listPayDisplayIdleVideos();
      } catch (error) {
        if (error?.code !== "42P01") throw error;
      }

      return {
        idleImage: await getLegacyPayDisplayIdleImageMeta(),
        idleImages,
        idleVideos,
      };
    }
  );

  app.post(
    "/api/pay-display/idle-images",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const idleImage = await savePayDisplayIdleImage({
        data: request.body,
        filename: request.query?.filename || "",
        employee,
      });

      await writeAuditLog({
        employee,
        action: "pay_display.idle_image_upload",
        targetType: "pay_display_idle_image",
        targetId: idleImage.id,
        detail: {
          mime: idleImage.mime || "",
          name: idleImage.name || "",
          size: idleImage.size || 0,
        },
        ip: clientIp(request),
      });

      return { idleImage };
    }
  );

  app.delete(
    "/api/pay-display/idle-images/:imageId",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const imageId = String(request.params.imageId || "");

      await deletePayDisplayIdleImage(imageId);

      await writeAuditLog({
        employee,
        action: "pay_display.idle_image_delete",
        targetType: "pay_display_idle_image",
        targetId: imageId,
        detail: {},
        ip: clientIp(request),
      });

      return { imageId, idleImage: null };
    }
  );

  app.put(
    "/api/pay-display/idle-image",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const idleImage = await saveLegacyPayDisplayIdleImage({
        data: request.body,
        filename: request.query?.filename || "",
        employee,
      });

      await writeAuditLog({
        employee,
        action: "pay_display.idle_image_upload",
        targetType: "pay_display_settings",
        targetId: "idle-image",
        detail: {
          mime: idleImage?.mime || "",
          name: idleImage?.name || "",
          size: idleImage?.size || 0,
        },
        ip: clientIp(request),
      });

      return { idleImage };
    }
  );

  app.delete(
    "/api/pay-display/idle-image",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;

      await deleteLegacyPayDisplayIdleImage();

      await writeAuditLog({
        employee,
        action: "pay_display.idle_image_delete",
        targetType: "pay_display_settings",
        targetId: "idle-image",
        detail: {},
        ip: clientIp(request),
      });

      return { idleImage: null };
    }
  );

  app.post(
    "/api/pay-display/idle-videos",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const idleVideo = await savePayDisplayIdleVideo({
        data: request.body,
        filename: request.query?.filename || "",
        employee,
      });

      await writeAuditLog({
        employee,
        action: "pay_display.idle_video_upload",
        targetType: "pay_display_idle_video",
        targetId: idleVideo.id,
        detail: {
          mime: idleVideo.mime || "",
          name: idleVideo.name || "",
          size: idleVideo.size || 0,
        },
        ip: clientIp(request),
      });

      return { idleVideo };
    }
  );

  app.delete(
    "/api/pay-display/idle-videos/:videoId",
    { preHandler: requireManage },
    async (request) => {
      const employee = request.staff?.employee || null;
      const videoId = String(request.params.videoId || "");

      await deletePayDisplayIdleVideo(videoId);

      await writeAuditLog({
        employee,
        action: "pay_display.idle_video_delete",
        targetType: "pay_display_idle_video",
        targetId: videoId,
        detail: {},
        ip: clientIp(request),
      });

      return { videoId, idleVideo: null };
    }
  );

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

  // ── 손님 결제 화면(/pay) — 기기 연결 없이 공개 ─────────────────────────────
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

  app.get("/api/pay-display/idle-image", async (request, reply) => {
    const image = await getLegacyPayDisplayIdleImage();

    reply
      .header("content-type", image.mime)
      .header("cache-control", "no-store, max-age=0")
      .header("x-content-type-options", "nosniff")
      .send(image.data);

    return reply;
  });

  app.get("/api/pay-display/idle-images/:imageId", async (request, reply) => {
    const image = await getPayDisplayIdleImage(request.params.imageId);

    reply
      .header("content-type", image.mime)
      .header("content-length", String(image.data.length))
      .header("cache-control", "public, max-age=86400")
      .header("x-content-type-options", "nosniff")
      .send(image.data);

    return reply;
  });

  app.get("/api/pay-display/idle-videos/:videoId", async (request, reply) => {
    const meta = await getPayDisplayIdleVideoMeta(request.params.videoId);
    const total = meta.size;
    const rangeHeader = request.headers.range;

    reply
      .header("content-type", meta.mime)
      .header("accept-ranges", "bytes")
      .header("cache-control", "public, max-age=86400")
      .header("x-content-type-options", "nosniff");

    if (rangeHeader) {
      const range = parseSingleRange(rangeHeader, total);

      if (!range) {
        reply
          .code(416)
          .header("content-range", `bytes */${total}`)
          .send();

        return reply;
      }

      const length = range.end - range.start + 1;
      const chunk = await getPayDisplayIdleVideoChunk(
        request.params.videoId,
        range.start,
        length
      );

      reply
        .code(206)
        .header("content-length", String(chunk.length))
        .header(
          "content-range",
          `bytes ${range.start}-${range.end}/${total}`
        )
        .send(chunk);

      return reply;
    }

    const data = await getPayDisplayIdleVideoChunk(request.params.videoId);

    reply.header("content-length", String(data.length)).send(data);

    return reply;
  });

  app.get("/api/pay-display/me", async () => getCustomerPayState());

  app.post("/api/pay-display/me/points", async (request) => {
    const body = readBody(request);

    return lookupCustomerPointsForRequest({
      requestId: body.requestId,
      phone: body.phone,
    });
  });

  app.post("/api/pay-display/me/selection", async (request) => {
    const body = readBody(request);
    const paymentRequest = await submitCustomerSelection({
      requestId: body.requestId,
      body,
    });

    return { request: paymentRequest };
  });
}
