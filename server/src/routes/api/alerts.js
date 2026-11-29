// P17 — 직원 업무 알림(문자) API.
//
//   * 발송·수신자 목록: alert.send (전 직원 기본)
//   * 발송 이력 조회: alert.view (전 직원 기본)
//   * 재발송: alert.send
//
// 문자 본문은 서버가 만들고, 수신 번호는 employees.phone 에서만 읽습니다.
import {
  ALERT_KINDS,
  ALERT_KIND_LABELS,
  ALERT_LEVELS,
  ALERT_LEVEL_LABELS,
  alertMessagingStatus,
  listAlertRecipients,
  listStaffAlerts,
  previewStaffAlert,
  retryStaffAlert,
  sendStaffAlert,
} from "../../alerts.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function clientIp(request) {
  return request.ip || "";
}

export function registerAlertRoutes(app) {
  const requireSend = createStaffGuard(PERMISSIONS.ALERT_SEND);
  const requireView = createStaffGuard(PERMISSIONS.ALERT_VIEW);

  // 화면이 처음 열릴 때 필요한 선택지(종류/수준)와 발송 준비 상태를 함께 내려 줍니다.
  app.get("/api/alerts/options", { preHandler: requireSend }, async () => ({
    kinds: ALERT_KINDS.map((value) => ({
      value,
      label: ALERT_KIND_LABELS[value],
    })),
    levels: ALERT_LEVELS.map((value) => ({
      value,
      label: ALERT_LEVEL_LABELS[value],
    })),
    messaging: alertMessagingStatus(),
  }));

  app.get(
    "/api/alerts/recipients",
    { preHandler: requireSend },
    async () => ({
      recipients: await listAlertRecipients(),
      messaging: alertMessagingStatus(),
    })
  );

  app.get("/api/alerts", { preHandler: requireView }, async (request) => {
    const query = request.query || {};

    return listStaffAlerts({
      limit: query.limit,
      offset: query.offset,
    });
  });

  // 발송 전 미리보기(본문·문자 종류·인원). 실제로 보내지 않습니다.
  app.post("/api/alerts/preview", { preHandler: requireSend }, async (request) =>
    previewStaffAlert({
      body: readBody(request),
      employee: request.staff.employee,
    })
  );

  app.post("/api/alerts", { preHandler: requireSend }, async (request) =>
    sendStaffAlert({
      body: readBody(request),
      employee: request.staff.employee,
      ip: clientIp(request),
      log: request.log,
    })
  );

  app.post(
    "/api/alerts/:id/retry",
    { preHandler: requireSend },
    async (request) =>
      retryStaffAlert({
        alertId: request.params?.id,
        employee: request.staff.employee,
        ip: clientIp(request),
        log: request.log,
      })
  );
}
