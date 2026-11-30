// P22 — 팀 캘린더 · 할 일 · 게시판 API.
//
//   * 읽기: chat.use (전 직원)
//   * 일정 등록/수정: calendar.manage (사장·최윤희)
//   * 게시글 작성: board.write (전 직원), 공지 카테고리·고정: board.manage
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import { attachToBoard } from "../../chatFiles.js";
import {
  addComment,
  createEvent,
  createPost,
  createTodo,
  deleteComment,
  deleteEvent,
  deletePost,
  deleteTodo,
  getPost,
  listEvents,
  listPosts,
  listTodos,
  overdueTodos,
  respondEvent,
  updateEvent,
  updatePost,
  updateTodo,
} from "../../collab.js";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

export function registerCollabRoutes(app) {
  const requireUse = createStaffGuard(PERMISSIONS.CHAT_USE);
  const requireCalendar = createStaffGuard(PERMISSIONS.CALENDAR_MANAGE);
  const requireBoard = createStaffGuard(PERMISSIONS.BOARD_WRITE);

  // 대시보드 카드용 요약(오늘 일정 + 내 할 일 + 지난 할 일 + 최신 공지).
  app.get("/api/collab/summary", { preHandler: requireUse }, async (request) => {
    const employee = request.staff.employee;
    const start = new Date();

    start.setHours(0, 0, 0, 0);

    const end = new Date(start.getTime() + 86400000);
    const events = await listEvents({ from: start.toISOString(), to: end.toISOString() });
    const todos = await listTodos(employee, { scope: "mine", status: "OPEN" });
    const posts = await listPosts({ category: "NOTICE" });

    return {
      events,
      todos: todos.slice(0, 6),
      overdue: await overdueTodos(employee),
      notices: posts.slice(0, 3),
    };
  });

  // ── 팀 캘린더 ────────────────────────────────────────────────────────────
  app.get("/api/collab/events", { preHandler: requireUse }, async (request) => ({
    events: await listEvents({
      from: request.query?.from,
      to: request.query?.to,
      roomId: request.query?.roomId,
    }),
  }));

  app.post("/api/collab/events", { preHandler: requireCalendar }, async (request) => {
    return createEvent(request.staff.employee, readBody(request));
  });

  app.patch("/api/collab/events/:eventId", { preHandler: requireCalendar }, async (request) => {
    return updateEvent(request.staff.employee, request.params.eventId, readBody(request));
  });

  app.delete("/api/collab/events/:eventId", { preHandler: requireUse }, async (request) => {
    return deleteEvent(request.staff.employee, request.params.eventId);
  });

  app.post("/api/collab/events/:eventId/respond", { preHandler: requireUse }, async (request) => {
    return respondEvent(request.staff.employee, request.params.eventId, readBody(request).status);
  });

  // ── 할 일 ────────────────────────────────────────────────────────────────
  app.get("/api/collab/todos", { preHandler: requireUse }, async (request) => ({
    todos: await listTodos(request.staff.employee, {
      scope: request.query?.scope,
      roomId: request.query?.roomId,
      status: request.query?.status,
    }),
  }));

  app.get("/api/collab/todos/overdue", { preHandler: requireUse }, async (request) => ({
    todos: await overdueTodos(request.staff.employee),
  }));

  app.post("/api/collab/todos", { preHandler: requireUse }, async (request) => {
    return createTodo(request.staff.employee, readBody(request));
  });

  app.patch("/api/collab/todos/:todoId", { preHandler: requireUse }, async (request) => {
    return updateTodo(request.staff.employee, request.params.todoId, readBody(request));
  });

  app.delete("/api/collab/todos/:todoId", { preHandler: requireUse }, async (request) => {
    return deleteTodo(request.staff.employee, request.params.todoId);
  });

  // ── 게시판 ───────────────────────────────────────────────────────────────
  app.get("/api/collab/board", { preHandler: requireUse }, async (request) => ({
    posts: await listPosts({ category: request.query?.category, keyword: request.query?.keyword }),
  }));

  app.post("/api/collab/board", { preHandler: requireBoard }, async (request) => {
    const body = readBody(request);
    const result = await createPost(request.staff.employee, body);

    if (Array.isArray(body.files) && body.files.length > 0) {
      await attachToBoard(result.post.id, body.files);
    }

    return result;
  });

  app.get("/api/collab/board/:postId", { preHandler: requireUse }, async (request) => {
    return getPost(request.params.postId);
  });

  app.patch("/api/collab/board/:postId", { preHandler: requireBoard }, async (request) => {
    return updatePost(request.staff.employee, request.params.postId, readBody(request));
  });

  app.delete("/api/collab/board/:postId", { preHandler: requireBoard }, async (request) => {
    return deletePost(request.staff.employee, request.params.postId);
  });

  app.post("/api/collab/board/:postId/comments", { preHandler: requireUse }, async (request) => {
    return addComment(request.staff.employee, request.params.postId, readBody(request));
  });

  app.delete("/api/collab/comments/:commentId", { preHandler: requireUse }, async (request) => {
    return deleteComment(request.staff.employee, request.params.commentId);
  });
}
