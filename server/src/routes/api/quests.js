// P23 — 손님 퀘스트 API.
//
//   * 손님: /api/guest/quests* (입장 세션 쿠키 필요)
//   * 관리자: /api/quests (quest.view 조회 / quest.manage 생성·수정·삭제)
//   * 직원(태블릿): /api/quests/claims* (quest.redeem 확인 요청 처리)
import { writeAuditLog } from "../../auth/audit.js";
import { readGuestToken, resolveGuestSession } from "../../auth/guestSessions.js";
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import { HttpError } from "../../http/errors.js";
import {
  claimQuest,
  createQuest,
  deleteQuest,
  deliverQuestClaim,
  listGuestQuests,
  listQuestClaims,
  listQuests,
  openQuestLink,
  rejectQuestClaim,
  updateQuest,
} from "../../quests.js";

const EXPIRED_MESSAGE = "입장 정보가 만료됐어요. 테이블 오더 카드를 다시 접촉해 주세요.";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

async function requireGuestSession(request) {
  const token = readGuestToken(request);
  const session = await resolveGuestSession(token);

  if (!session) {
    throw new HttpError(401, "HJ401", EXPIRED_MESSAGE);
  }

  return session;
}

function clientIp(request) {
  return String(request.ip || request.headers["x-forwarded-for"] || "").slice(0, 100);
}

export function registerQuestRoutes(app) {
  const requireView = createStaffGuard(PERMISSIONS.QUEST_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.QUEST_MANAGE);
  const requireRedeem = createStaffGuard(PERMISSIONS.QUEST_REDEEM);

  // ── 손님 ──────────────────────────────────────────────────────────────────
  app.get("/api/guest/quests", async (request) => {
    const session = await requireGuestSession(request);

    return listGuestQuests(session);
  });

  app.post("/api/guest/quests/:questId/link-open", async (request) => {
    const session = await requireGuestSession(request);

    return openQuestLink(session, request.params.questId);
  });

  app.post("/api/guest/quests/:questId/claim", async (request) => {
    const session = await requireGuestSession(request);

    return claimQuest(session, request.params.questId);
  });

  // ── 관리자 (퀘스트 목록·편집) ─────────────────────────────────────────────
  app.get("/api/quests", { preHandler: requireView }, async () => ({
    quests: await listQuests(),
  }));

  app.post("/api/quests", { preHandler: requireManage }, async (request) => {
    const quest = await createQuest(request.staff.employee, readBody(request));

    await writeAuditLog({
      employee: request.staff.employee,
      action: "quest.create",
      targetType: "quest",
      targetId: quest.id,
      detail: { title: quest.title, type: quest.type },
      ip: clientIp(request),
    });

    return { quest };
  });

  app.patch("/api/quests/:questId", { preHandler: requireManage }, async (request) => {
    const quest = await updateQuest(request.params.questId, readBody(request));

    await writeAuditLog({
      employee: request.staff.employee,
      action: "quest.update",
      targetType: "quest",
      targetId: quest.id,
      detail: {
        title: quest.title,
        isActive: quest.isActive,
        isHidden: quest.isHidden,
      },
      ip: clientIp(request),
    });

    return { quest };
  });

  app.delete("/api/quests/:questId", { preHandler: requireManage }, async (request) => {
    const result = await deleteQuest(request.params.questId);

    await writeAuditLog({
      employee: request.staff.employee,
      action: "quest.delete",
      targetType: "quest",
      targetId: result.id,
      ip: clientIp(request),
    });

    return result;
  });

  // ── 직원 (태블릿 확인 요청 처리) ───────────────────────────────────────────
  app.get("/api/quests/claims", { preHandler: requireRedeem }, async (request) =>
    listQuestClaims({
      date: request.query?.date,
      status: request.query?.status,
    })
  );

  app.post("/api/quests/claims/:claimId/deliver", { preHandler: requireRedeem }, async (request) => {
    const claim = await deliverQuestClaim(request.staff.employee, request.params.claimId);

    await writeAuditLog({
      employee: request.staff.employee,
      action: "quest.claim.deliver",
      targetType: "quest_claim",
      targetId: claim.id,
      detail: { questId: claim.questId, tableNumber: claim.tableNumber },
      ip: clientIp(request),
    });

    return { claim };
  });

  app.post("/api/quests/claims/:claimId/reject", { preHandler: requireRedeem }, async (request) => {
    const body = readBody(request);
    const claim = await rejectQuestClaim(request.staff.employee, request.params.claimId, body);

    await writeAuditLog({
      employee: request.staff.employee,
      action: "quest.claim.reject",
      targetType: "quest_claim",
      targetId: claim.id,
      detail: {
        questId: claim.questId,
        tableNumber: claim.tableNumber,
        reason: claim.rejectReason,
      },
      ip: clientIp(request),
    });

    return { claim };
  });
}
