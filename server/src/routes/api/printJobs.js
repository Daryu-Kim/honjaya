// P24-2 — 영수증 출력 작업 API.
//
//   * 직원·관리자: /api/print-jobs/* (payment.view 조회 / payment.manage 테스트·재출력·취소)
//   * print-agent: /api/print-agent/jobs/* (x-print-agent-token 헤더 토큰 인증)
import { timingSafeEqual } from "node:crypto";

import { writeAuditLog } from "../../auth/audit.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import { config } from "../../config.js";
import { HttpError } from "../../http/errors.js";
import {
  cancelPrintJob,
  claimPrintJob,
  completePrintJob,
  enqueueOrderSheetReceiptPrintJob,
  enqueueTestPrintJob,
  listPrintJobs,
  retryPrintJob,
} from "../../printJobs.js";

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

function tokenMatches(headerValue) {
  if (!config.print.agentToken) {
    return false;
  }

  const given = Buffer.from(String(headerValue ?? ""), "utf8");
  const expected = Buffer.from(config.print.agentToken, "utf8");

  if (given.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(given, expected);
}

// PRINT_AGENT_TOKEN 이 비어 있으면 무인증 개방을 막기 위해 503 으로 거부합니다.
function requirePrintAgent(request) {
  if (!config.print.agentToken) {
    throw new HttpError(
      503,
      "HJ503",
      "영수증 출력 에이전트 토큰(PRINT_AGENT_TOKEN)이 설정되지 않았어요."
    );
  }

  if (!tokenMatches(request.headers["x-print-agent-token"])) {
    throw new HttpError(401, "HJ401", "출력 에이전트 인증에 실패했어요.");
  }
}

export function registerPrintRoutes(app) {
  const requireView = createStaffGuard(PERMISSIONS.PAYMENT_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.PAYMENT_MANAGE);

  // ── 직원·관리자 ────────────────────────────────────────────────────────────
  app.get("/api/print-jobs", { preHandler: requireView }, async (request) => ({
    jobs: await listPrintJobs({ limit: request.query?.limit }),
  }));

  app.post("/api/print-jobs/test", { preHandler: requireManage }, async (request) => {
    const employee = request.staff?.employee || null;
    const job = await enqueueTestPrintJob();

    await writeAuditLog({
      employee,
      action: "print_job.test",
      targetType: "print_job",
      targetId: job.id,
      detail: {},
      ip: clientIp(request),
    });

    return { job };
  });

  // 관리자 결제 내역에서 완료된 주문서 영수증을 다시 요청합니다.
  app.post("/api/print-jobs/receipt", { preHandler: requireManage }, async (request) => {
    const employee = request.staff?.employee || null;
    const body = readBody(request);
    const job = await enqueueOrderSheetReceiptPrintJob({
      orderSheetId: body.orderSheetId,
    });

    await writeAuditLog({
      employee,
      action: "print_job.receipt",
      targetType: "print_job",
      targetId: job.id,
      detail: { orderSheetId: job.orderSheetId },
      ip: clientIp(request),
    });

    return { job };
  });

  app.post("/api/print-jobs/:jobId/retry", { preHandler: requireManage }, async (request) => {
    const employee = request.staff?.employee || null;
    const jobId = assertUuid(request.params?.jobId, "출력 작업");
    const job = await retryPrintJob(jobId);

    await writeAuditLog({
      employee,
      action: "print_job.retry",
      targetType: "print_job",
      targetId: job.id,
      detail: { orderSheetId: job.orderSheetId },
      ip: clientIp(request),
    });

    return { job };
  });

  app.post("/api/print-jobs/:jobId/cancel", { preHandler: requireManage }, async (request) => {
    const employee = request.staff?.employee || null;
    const jobId = assertUuid(request.params?.jobId, "출력 작업");
    const job = await cancelPrintJob(jobId);

    await writeAuditLog({
      employee,
      action: "print_job.cancel",
      targetType: "print_job",
      targetId: job.id,
      detail: { orderSheetId: job.orderSheetId },
      ip: clientIp(request),
    });

    return { job };
  });

  // ── print-agent ───────────────────────────────────────────────────────────
  app.post("/api/print-agent/jobs/claim", async (request) => {
    requirePrintAgent(request);

    return { job: await claimPrintJob() };
  });

  app.post("/api/print-agent/jobs/:jobId/complete", async (request) => {
    requirePrintAgent(request);

    const jobId = assertUuid(request.params?.jobId, "출력 작업");
    const body = readBody(request);
    const job = await completePrintJob({
      jobId,
      ok: body.ok === true,
      error: typeof body.error === "string" ? body.error : "",
    });

    return { job };
  });
}
