// P22 — 사내 메신저 API.
//
//   * 조회·전송: chat.use (전 직원 기본)
//   * 방 생성: chat.create (사장)
//   * 공지: chat.notice / 방 관리: chat.manage
//   * 게시판: board.write / board.manage
//
// 파일은 조각 업로드(octet-stream)로 받습니다. Vercel 리라이트를 거치므로 경로는 /api/chat/* 입니다.
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import {
  cancelScheduled,
  createMessage,
  createRoom,
  createScheduled,
  deleteMessage,
  getRoom,
  listDrawer,
  listEmployees,
  listMessages,
  listRooms,
  listScheduled,
  markRead,
  pinRoom,
  searchMessages,
  setNotifyMode,
  setRoomNotice,
  talkBoard,
  togglePin,
  unreadSnapshot,
  updateRoom,
} from "../../chat.js";
import {
  appendChunk,
  cancelUpload,
  chatFilePath,
  completeUpload,
  fileStream,
  startUpload,
} from "../../chatFiles.js";
import {
  publicConfig,
  pushStatus,
  savePrefs,
  sendTest,
  sendToEmployees,
  subscribe,
  unsubscribe,
} from "../../chatPush.js";

const MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  pdf: "application/pdf",
};

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());

  if (!match) {
    return null;
  }

  const startText = match[1];
  const endText = match[2];
  let start;
  let end;

  if (!startText) {
    // "bytes=-500" → 마지막 500바이트
    const tail = Number(endText);

    if (!Number.isFinite(tail) || tail <= 0) {
      return null;
    }

    start = Math.max(size - tail, 0);
    end = size - 1;
  } else {
    start = Number(startText);
    end = endText ? Number(endText) : size - 1;

    if (!Number.isFinite(start) || start >= size) {
      return { start: 0, end: size - 1, invalid: true };
    }

    if (!Number.isFinite(end) || end >= size) {
      end = size - 1;
    }
  }

  return { start, end };
}

export function registerChatRoutes(app) {
  const requireUse = createStaffGuard(PERMISSIONS.CHAT_USE);
  const requireCreate = createStaffGuard(PERMISSIONS.CHAT_CREATE);
  const requireManage = createStaffGuard(PERMISSIONS.CHAT_MANAGE);

  // 파일 조각은 JSON 이 아닌 원본 바이너리로 옵니다.
  if (!app.hasContentTypeParser("application/octet-stream")) {
    app.addContentTypeParser(
      "application/octet-stream",
      { parseAs: "buffer", bodyLimit: 32 * 1024 * 1024 },
      (request, body, done) => done(null, body)
    );
  }

  // ── 방 ────────────────────────────────────────────────────────────────────
  app.get("/api/chat/rooms", { preHandler: requireUse }, async (request) => ({
    rooms: await listRooms(request.staff.employee),
  }));

  app.get("/api/chat/overview", { preHandler: requireUse }, async (request) => {
    const employee = request.staff.employee;

    return {
      rooms: await listRooms(employee),
      unread: await unreadSnapshot(employee),
      employees: await listEmployees(),
      push: await pushStatus(employee, request.log),
      permissions: employee.permissions || [],
    };
  });

  app.get("/api/chat/employees", { preHandler: requireUse }, async () => ({
    employees: await listEmployees(),
  }));

  app.get("/api/chat/unread", { preHandler: requireUse }, async (request) => ({
    unread: await unreadSnapshot(request.staff.employee),
  }));

  app.post("/api/chat/rooms", { preHandler: requireCreate }, async (request) => {
    return createRoom(request.staff.employee, readBody(request));
  });

  app.get("/api/chat/rooms/:roomId", { preHandler: requireUse }, async (request) => {
    return getRoom(request.staff.employee, request.params.roomId);
  });

  app.patch("/api/chat/rooms/:roomId", { preHandler: requireManage }, async (request) => {
    return updateRoom(request.staff.employee, request.params.roomId, readBody(request));
  });

  app.post("/api/chat/rooms/:roomId/read", { preHandler: requireUse }, async (request) => {
    return markRead(request.staff.employee, request.params.roomId);
  });

  app.post("/api/chat/rooms/:roomId/notify-mode", { preHandler: requireUse }, async (request) => {
    return setNotifyMode(request.staff.employee, request.params.roomId, readBody(request).mode);
  });

  app.post("/api/chat/rooms/:roomId/pin", { preHandler: requireUse }, async (request) => {
    return pinRoom(request.staff.employee, request.params.roomId, Boolean(readBody(request).pinned));
  });

  // ── 메시지 ───────────────────────────────────────────────────────────────
  app.get("/api/chat/rooms/:roomId/messages", { preHandler: requireUse }, async (request) => {
    const query = request.query || {};

    return listMessages(request.staff.employee, request.params.roomId, {
      before: query.before,
      limit: query.limit,
    });
  });

  app.post("/api/chat/rooms/:roomId/messages", { preHandler: requireUse }, async (request) => {
    const body = readBody(request);
    const employee = request.staff.employee;
    const result = await createMessage({
      roomId: request.params.roomId,
      sender: employee,
      body: body.body,
      kind: body.kind,
      mentions: body.mentions,
      attachments: body.attachments,
      replyToId: body.replyToId || null,
      clientId: body.clientId,
      isNotice: Boolean(body.isNotice) && employee.permissions.includes(PERMISSIONS.CHAT_NOTICE),
    });

    if (result.recipients.length > 0) {
      void sendToEmployees(
        result.recipients,
        {
          title: result.message.isNotice ? "📌 공지" : employee.name || "사내 메신저",
          body: previewOf(result.message),
          tag: `chat-${result.message.id}`,
          url: `/admin/chat?room=${request.params.roomId}`,
        },
        request.log
      );
    }

    return result;
  });

  app.delete("/api/chat/messages/:messageId", { preHandler: requireUse }, async (request) => {
    return deleteMessage(request.staff.employee, request.params.messageId);
  });

  app.post("/api/chat/rooms/:roomId/notice", { preHandler: requireUse }, async (request) => {
    return setRoomNotice(
      request.staff.employee,
      request.params.roomId,
      readBody(request).messageId || null
    );
  });

  app.post("/api/chat/rooms/:roomId/pins", { preHandler: requireUse }, async (request) => {
    const body = readBody(request);

    return togglePin(request.staff.employee, request.params.roomId, body.messageId);
  });

  app.get("/api/chat/rooms/:roomId/drawer", { preHandler: requireUse }, async (request) => {
    return {
      items: await listDrawer(request.staff.employee, request.params.roomId, request.query?.kind),
    };
  });

  app.get("/api/chat/rooms/:roomId/board", { preHandler: requireUse }, async (request) => {
    return talkBoard(request.staff.employee, request.params.roomId);
  });

  app.get("/api/chat/search", { preHandler: requireUse }, async (request) => ({
    results: await searchMessages(request.staff.employee, request.query?.q),
  }));

  // ── 예약 메시지 ──────────────────────────────────────────────────────────
  app.get("/api/chat/scheduled", { preHandler: requireUse }, async (request) => ({
    rows: await listScheduled(request.staff.employee, request.query?.roomId),
  }));

  app.post("/api/chat/scheduled", { preHandler: requireUse }, async (request) => {
    return createScheduled(request.staff.employee, readBody(request));
  });

  app.delete("/api/chat/scheduled/:id", { preHandler: requireUse }, async (request) => {
    return cancelScheduled(request.staff.employee, request.params.id);
  });

  // ── 업로드 ───────────────────────────────────────────────────────────────
  app.post("/api/chat/uploads", { preHandler: requireUse }, async (request) => {
    return startUpload(request.staff.employee, readBody(request));
  });

  app.put("/api/chat/uploads/:uploadId/chunk", { preHandler: requireUse }, async (request, reply) => {
    const buffer = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);

    await appendChunk(
      request.params.uploadId,
      request.staff.employee,
      buffer,
      request.headers["x-chunk-index"]
    );

    return reply.code(204).send();
  });

  app.post("/api/chat/uploads/:uploadId/complete", { preHandler: requireUse }, async (request) => {
    return completeUpload(request.params.uploadId, request.staff.employee, readBody(request));
  });

  app.delete("/api/chat/uploads/:uploadId", { preHandler: requireUse }, async (request) => {
    return cancelUpload(request.params.uploadId, request.staff.employee);
  });

  // 파일 내려받기(사진·동영상·음성 재생, Range 지원).
  app.get("/api/chat/files/:fileName", { preHandler: requireUse }, async (request, reply) => {
    const { path: fullPath, size } = await chatFilePath(request.params.fileName);
    const mime =
      MIME_BY_EXT[String(request.params.fileName).split(".").pop()?.toLowerCase()] ||
      "application/octet-stream";
    const range = parseRange(request.headers.range, size);

    reply.header("accept-ranges", "bytes");
    reply.header("cache-control", "private, max-age=604800");

    if (!range) {
      reply.header("content-length", String(size));

      return reply.type(mime).send(fileStream(fullPath));
    }

    if (range.invalid) {
      reply.header("content-range", `bytes */${size}`);

      return reply.code(416).send();
    }

    reply.code(206);
    reply.header("content-range", `bytes ${range.start}-${range.end}/${size}`);
    reply.header("content-length", String(range.end - range.start + 1));

    return reply.type(mime).send(fileStream(fullPath, range));
  });

  // ── 웹 푸시 ──────────────────────────────────────────────────────────────
  app.get("/api/chat/push/config", async (request) => publicConfig(request.log));

  app.get("/api/chat/push/status", { preHandler: requireUse }, async (request) =>
    pushStatus(request.staff.employee, request.log)
  );

  app.post("/api/chat/push/subscribe", { preHandler: requireUse }, async (request) =>
    subscribe(request.staff.employee, readBody(request), request.headers["user-agent"] || "")
  );

  app.post("/api/chat/push/unsubscribe", { preHandler: requireUse }, async (request) =>
    unsubscribe(request.staff.employee, readBody(request).endpoint)
  );

  app.post("/api/chat/push/prefs", { preHandler: requireUse }, async (request) =>
    savePrefs(request.staff.employee, readBody(request))
  );

  app.post("/api/chat/push/test", { preHandler: requireUse }, async (request) =>
    sendTest(request.staff.employee, request.log)
  );
}

function previewOf(message) {
  const text = String(message.body || "").trim();

  if (text) {
    return text.length > 90 ? `${text.slice(0, 90)}…` : text;
  }

  const kind = message.attachments?.[0]?.kind || message.kind;

  if (kind === "IMAGE") return "사진을 보냈어요.";
  if (kind === "VIDEO") return "동영상을 보냈어요.";
  if (kind === "AUDIO") return "음성 메시지를 보냈어요.";

  return "파일을 보냈어요.";
}
