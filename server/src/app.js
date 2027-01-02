import compress from "@fastify/compress";
import cors from "@fastify/cors";
import Fastify from "fastify";

import { config } from "./config.js";
import { HttpError, PG_MESSAGES, PG_STATUS } from "./http/errors.js";
import { registerAdminRoutes } from "./routes/api/admin.js";
import { registerAlertRoutes } from "./routes/api/alerts.js";
import { registerArcRoutes } from "./routes/api/arc.js";
import { registerAttendanceRoutes } from "./routes/api/attendance.js";
import { registerCashReceiptRoutes } from "./routes/api/cashReceipts.js";
import { registerChatRoutes } from "./routes/api/chat.js";
import { registerCollabRoutes } from "./routes/api/collab.js";
import { registerContractRoutes } from "./routes/api/contracts.js";
import { registerCrmRoutes } from "./routes/api/crm.js";
import { registerDiscordRoutes } from "./routes/api/discord.js";
import { registerGuestRoutes } from "./routes/api/guest.js";
import { registerGiftRoutes } from "./routes/api/gifts.js";
import { registerMarketingRoutes } from "./routes/api/marketing.js";
import { registerPayDisplayRoutes } from "./routes/api/payDisplay.js";
import { registerPaymentReceiptRoutes } from "./routes/api/paymentReceipts.js";
import { registerPaymentRoutes } from "./routes/api/payments.js";
import { registerPointRoutes } from "./routes/api/points.js";
import { registerPrepaidRoutes } from "./routes/api/prepaid.js";
import { registerPrintRoutes } from "./routes/api/printJobs.js";
import { registerQuestRoutes } from "./routes/api/quests.js";
import { registerSeatCheckinRoutes } from "./routes/api/seatCheckins.js";
import { registerShopRoutes } from "./routes/api/shop.js";
import { registerStaffAuthRoutes } from "./routes/api/staffAuth.js";
import { registerEventRoutes } from "./routes/events.js";
import { registerRestRoutes } from "./routes/rest.js";
import { registerRpcRoutes } from "./routes/rpc.js";

function readApiKey(request, options = {}) {
  const apikey = request.headers.apikey;

  if (typeof apikey === "string" && apikey.trim()) {
    return apikey.trim();
  }

  const authorization = String(request.headers.authorization || "");

  if (authorization.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }

  // 브라우저 EventSource 는 헤더를 지정할 수 없어서 SSE(/api/events) 만
  // 쿼리 파라미터 키를 허용합니다. (anon key 는 원래 공개되는 값입니다.)
  // REST 경로는 쿼리 파라미터가 곧 컬럼 필터라서 여기서 읽으면 400 이 납니다.
  if (options.allowQueryKey) {
    try {
      const queryKey = new URL(request.url, "http://localhost").searchParams.get(
        "apikey"
      );

      if (queryKey && queryKey.trim()) {
        return queryKey.trim();
      }
    } catch {
      // query 파싱 실패는 키 없음으로 처리합니다.
    }
  }

  return "";
}

function createApiKeyGuard() {
  const allowed = [config.anonKey, config.serviceKey].filter(Boolean);

  // 키를 설정하지 않으면 인증을 끕니다(로컬 개발용).
  if (allowed.length === 0) {
    return async () => {};
  }

  return async (request, options) => {
    const key = readApiKey(request, options);

    if (!allowed.includes(key)) {
      throw new HttpError(401, "PGRST301", "유효하지 않은 API 키예요");
    }
  };
}

export async function buildApp(options = {}) {
  const app = Fastify({
    logger: options.logger ?? { level: config.logLevel },
    bodyLimit: 8 * 1024 * 1024,
    trustProxy: true,
  });

  // postgrest-js 는 본문이 없는 DELETE 에도 content-type: application/json 을 붙입니다.
  // Fastify 기본 JSON 파서는 빈 본문을 400(FST_ERR_CTP_EMPTY_JSON_BODY)으로 거부하므로
  // 빈 본문은 통과시키는 파서로 교체합니다. (실제 PostgREST 도 허용합니다.)
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (request, body, done) => {
      if (typeof body !== "string" || !body.trim()) {
        done(null, undefined);
        return;
      }

      try {
        done(null, JSON.parse(body));
      } catch {
        done(
          new HttpError(400, "PGRST102", "요청 본문이 올바른 JSON 이 아니에요"),
          undefined
        );
      }
    }
  );

  // 사내 메신저 파일 업로드: 조각(6MB)을 그대로 받아야 하므로 버퍼 파서를 등록합니다.
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer", bodyLimit: 8 * 1024 * 1024 },
    (request, body, done) => {
      done(null, body);
    }
  );

  // 손님 대기 화면 영상 업로드: 영상 파일(최대 100MB)을 그대로 버퍼로 받습니다.
  app.addContentTypeParser(
    "application/x-pay-display-video",
    { parseAs: "buffer", bodyLimit: 100 * 1024 * 1024 },
    (request, body, done) => {
      done(null, body);
    }
  );

  // 폴링 구조라 같은 JSON 을 계속 내려줍니다. 압축만 켜도 전송량이 6~10배 줄어듭니다.
  await app.register(compress, { threshold: 1024 });

  await app.register(cors, {
    origin: config.corsOrigins.includes("*") ? true : config.corsOrigins,
    // 직원 로그인 쿠키(/api/staff, /api/admin)를 프런트 오리진에서도 쓸 수 있게 합니다.
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // supabase-js 2.116+ 는 db.schema 기본값(public)을 Accept-Profile / Content-Profile
    // 헤더로 항상 보냅니다. upsert 는 X-Upsert 를 씁니다. 목록에 없으면 브라우저
    // preflight 가 막혀서 모든 요청이 실패합니다.
    allowedHeaders: [
      "accept",
      "accept-profile",
      "apikey",
      "authorization",
      "content-profile",
      "content-type",
      "prefer",
      "range",
      "range-unit",
      "x-client-info",
      "x-chunk-index",
      "x-supabase-api-version",
      "x-upsert",
    ],
    exposedHeaders: [
      "accept-ranges",
      "content-length",
      "content-range",
      "content-location",
    ],
  });

  const guard = createApiKeyGuard();

  app.addHook("onRequest", async (request) => {
    if (request.method === "OPTIONS") {
      return;
    }

    const path = request.url.split("?")[0];

    // 배포 확인·모니터링용. 데이터를 노출하지 않으므로 키 없이 열어 둡니다.
    if (path === "/health") {
      return;
    }

    await guard(request, {
      // EventSource·<img>/<video> 태그는 헤더를 지정할 수 없어서 예외 경로만 쿼리 키를 허용합니다.
      // (anon key 는 원래 프론트 번들에 포함된 공개 값입니다.)
      allowQueryKey:
        path === "/api/events" ||
        path.startsWith("/api/chat/files/") ||
        path === "/api/pay-display/idle-image" ||
        path.startsWith("/api/pay-display/idle-images/") ||
        path.startsWith("/api/pay-display/idle-videos/"),
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.status).send(error.toBody());
    }

    // Postgres 에러(error.severity 가 있는 경우)를 적절한 HTTP 상태로 변환합니다.
    if (typeof error.code === "string" && error.severity) {
      const status = PG_STATUS[error.code] || 400;

      if (status >= 500) {
        request.log.error(error);
      }

      return reply.code(status).send({
        code: error.code,
        details: error.detail ?? error.message ?? null,
        hint: error.hint ?? null,
        message: PG_MESSAGES[error.code] || error.message,
      });
    }

    const status = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;

    if (status >= 500) {
      request.log.error(error);
    }

    return reply.code(status).send({
      code: error.code || "INTERNAL_ERROR",
      details: null,
      hint: null,
      message: error.message || "서버 오류가 발생했어요",
    });
  });

  app.get("/", async () => ({
    name: "honjaya-server",
    version: "0.1.0",
    endpoints: [
      "/rest/v1/:table",
      "/api/events",
      "/api/rpc/reserve-sequence",
      "/api/guest/session",
      "/api/staff/login",
      "/api/admin/employees",
      "/api/payments",
      "/api/pay-display",
      "/api/print-jobs",
      "/api/print-agent",
      "/api/cash-receipts",
      "/api/points",
      "/api/prepaid",
      "/api/gifts",
      "/api/crm/customers",
      "/api/marketing/campaigns",
      "/api/marketing/unsubscribe",
      "/api/discord",
      "/api/shop/products",
      "/api/public/shop/products",
      "/api/arc/dashboard",
      "/api/guest/quests",
      "/api/quests",
      "/health",
    ],
  }));

  registerRestRoutes(app);
  registerRpcRoutes(app);
  registerEventRoutes(app, app.log);
  registerGuestRoutes(app);
  registerSeatCheckinRoutes(app);
  registerStaffAuthRoutes(app);
  registerAdminRoutes(app);
  registerPaymentRoutes(app);
  registerPaymentReceiptRoutes(app);
  registerPayDisplayRoutes(app);
  registerPrintRoutes(app);
  registerCashReceiptRoutes(app);
  registerPointRoutes(app);
  registerPrepaidRoutes(app);
  registerGiftRoutes(app);
  registerCrmRoutes(app);
  registerMarketingRoutes(app);
  registerDiscordRoutes(app);
  registerShopRoutes(app);
  registerArcRoutes(app);
  registerAttendanceRoutes(app);
  registerContractRoutes(app);
  registerAlertRoutes(app);
  registerChatRoutes(app);
  registerCollabRoutes(app);
  registerQuestRoutes(app);

  return app;
}
