// P22 · 사내 협업 — 팀 캘린더 / 할 일 / 게시판.
//
//   * 전 직원이 함께 보는 데이터입니다. 개인 메모가 아니라 "회사 일정·할 일" 입니다.
//   * 등록·수정은 권한(calendar.manage / todo.manage / board.write)으로 나눕니다.
//   * 일정 리마인더는 서버 스케줄러가 보냅니다(앱이 꺼져 있어도 푸시).
import { pool } from "./db.js";
import { HttpError, badRequest } from "./http/errors.js";
import { mapEvent, mapTodo } from "./chat.js";
import { deleteStoredFiles } from "./chatFiles.js";

function notFound(message = "항목을 찾을 수 없어요.") {
  return new HttpError(404, "HJ404", message);
}

function toIso(value) {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function readDate(value, label) {
  const date = new Date(String(value || ""));

  if (Number.isNaN(date.getTime())) {
    throw badRequest(`${label}을(를) 확인해 주세요.`);
  }

  return date;
}

// ── 팀 캘린더 ───────────────────────────────────────────────────────────────
export async function listEvents(options = {}) {
  const from = options.from ? readDate(options.from, "시작일") : new Date(Date.now() - 7 * 86400000);
  const to = options.to ? readDate(options.to, "종료일") : new Date(Date.now() + 30 * 86400000);
  const params = [from, to];
  let filter = "";

  if (options.roomId) {
    params.push(String(options.roomId));
    filter = ` and (e.room_id = $${params.length} or e.room_id is null)`;
  }

  const { rows } = await pool.query(
    `select e.*
       from public.team_events e
      where e.starts_at < $2 and coalesce(e.ends_at, e.starts_at) >= $1${filter}
      order by e.starts_at asc
      limit 400`,
    params
  );

  const ids = rows.map((row) => row.id);
  const attendees = ids.length
    ? await pool.query(
        `select event_id, employee_id, employee_name, status
           from public.team_event_attendees where event_id = any($1::uuid[])`,
        [ids]
      )
    : { rows: [] };

  const byEvent = new Map();

  for (const row of attendees.rows) {
    const list = byEvent.get(row.event_id) || [];
    list.push({
      employeeId: row.employee_id,
      name: row.employee_name || row.employee_id,
      status: row.status,
    });
    byEvent.set(row.event_id, list);
  }

  return rows.map((row) => ({
    ...mapEvent(row),
    attendees: byEvent.get(row.id) || [],
  }));
}

export async function createEvent(employee, body = {}) {
  const title = String(body.title || "").trim();

  if (!title) {
    throw badRequest("일정 제목을 입력해 주세요.");
  }

  const startsAt = readDate(body.startsAt, "시작 시각");
  const endsAt = body.endsAt ? readDate(body.endsAt, "종료 시각") : null;

  if (endsAt && endsAt < startsAt) {
    throw badRequest("종료 시각이 시작 시각보다 빨라요.");
  }

  const { rows } = await pool.query(
    `insert into public.team_events
       (title, description, location, starts_at, ends_at, all_day, color, room_id,
        created_by, created_by_name, remind_minutes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     returning *`,
    [
      title.slice(0, 120),
      String(body.description || "").slice(0, 2000),
      String(body.location || "").slice(0, 120),
      startsAt,
      endsAt,
      Boolean(body.allDay),
      ["blue", "green", "amber", "rose", "violet", "slate"].includes(body.color)
        ? body.color
        : "blue",
      body.roomId || null,
      employee.id,
      employee.name || employee.id,
      Number.isFinite(Number(body.remindMinutes)) ? Math.max(0, Number(body.remindMinutes)) : 10,
    ]
  );

  const eventId = rows[0].id;
  const attendeeIds = Array.isArray(body.attendeeIds) ? body.attendeeIds : [];

  await setAttendees(eventId, attendeeIds, employee);

  return { event: { ...mapEvent(rows[0]), attendees: await eventAttendees(eventId) } };
}

async function setAttendees(eventId, employeeIds, actor) {
  const ids = [...new Set((employeeIds || []).map(String).filter(Boolean))];

  await pool.query("delete from public.team_event_attendees where event_id = $1", [eventId]);

  for (const id of [actor.id, ...ids]) {
    await pool.query(
      `insert into public.team_event_attendees (event_id, employee_id, employee_name)
       select $1, e.id, e.name from public.employees e where e.id = $2
       on conflict (event_id, employee_id) do nothing`,
      [eventId, id]
    );
  }
}

async function eventAttendees(eventId) {
  const { rows } = await pool.query(
    `select employee_id, employee_name, status
       from public.team_event_attendees where event_id = $1`,
    [eventId]
  );

  return rows.map((row) => ({
    employeeId: row.employee_id,
    name: row.employee_name || row.employee_id,
    status: row.status,
  }));
}

export async function updateEvent(employee, eventId, body = {}) {
  const current = await pool.query("select * from public.team_events where id = $1", [eventId]);

  if (current.rowCount === 0) {
    throw notFound("일정을 찾을 수 없어요.");
  }

  const fields = [];
  const params = [];

  function push(sql, value) {
    params.push(value);
    fields.push(`${sql} = $${params.length}`);
  }

  if (typeof body.title === "string" && body.title.trim()) push("title", body.title.trim().slice(0, 120));
  if (typeof body.description === "string") push("description", body.description.slice(0, 2000));
  if (typeof body.location === "string") push("location", body.location.slice(0, 120));
  if (body.startsAt) push("starts_at", readDate(body.startsAt, "시작 시각"));
  if (body.endsAt !== undefined) push("ends_at", body.endsAt ? readDate(body.endsAt, "종료 시각") : null);
  if (typeof body.allDay === "boolean") push("all_day", body.allDay);
  if (typeof body.color === "string" && body.color) push("color", body.color);
  if (body.roomId !== undefined) push("room_id", body.roomId || null);
  if (body.remindMinutes !== undefined) {
    push("remind_minutes", Math.max(0, Number(body.remindMinutes) || 0));
    // 시각을 고쳤을 수 있으니 리마인더를 다시 보냅니다.
    fields.push("reminded_at = null");
  }

  if (fields.length > 0) {
    params.push(eventId);
    await pool.query(
      `update public.team_events set ${fields.join(", ")}, updated_at = now()
        where id = $${params.length}`,
      params
    );
  }

  if (Array.isArray(body.attendeeIds)) {
    await setAttendees(eventId, body.attendeeIds, employee);
  }

  const updated = await pool.query("select * from public.team_events where id = $1", [eventId]);

  return { event: { ...mapEvent(updated.rows[0]), attendees: await eventAttendees(eventId) } };
}

export async function deleteEvent(employee, eventId) {
  const canManage = employee.permissions?.includes("calendar.manage");
  const { rows } = await pool.query("select created_by from public.team_events where id = $1", [
    eventId,
  ]);

  if (rows.length === 0) {
    throw notFound("일정을 찾을 수 없어요.");
  }

  if (!canManage && rows[0].created_by !== employee.id) {
    throw new HttpError(403, "HJ403", "내가 만든 일정만 삭제할 수 있어요.");
  }

  await pool.query("delete from public.team_events where id = $1", [eventId]);

  return { deleted: true };
}

export async function respondEvent(employee, eventId, status) {
  const next = ["GOING", "DECLINED", "INVITED"].includes(status) ? status : "GOING";

  await pool.query(
    `insert into public.team_event_attendees (event_id, employee_id, employee_name, status)
     select $1, e.id, e.name, $3 from public.employees e where e.id = $2
     on conflict (event_id, employee_id) do update set status = excluded.status`,
    [eventId, employee.id, next]
  );

  return { status: next };
}

/** 스케줄러가 호출합니다. 곧 시작하는 일정의 참석자에게 알립니다. */
export async function dueEventReminders() {
  const { rows } = await pool.query(
    `select * from public.team_events
      where reminded_at is null
        and remind_minutes > 0
        and starts_at > now() - interval '10 minutes'
        and starts_at - make_interval(mins => remind_minutes) <= now()
      order by starts_at asc
      limit 20`
  );

  const result = [];

  for (const row of rows) {
    const attendees = await pool.query(
      "select employee_id from public.team_event_attendees where event_id = $1",
      [row.id]
    );
    const ids = new Set(attendees.rows.map((item) => item.employee_id));

    if (row.created_by) ids.add(row.created_by);

    await pool.query("update public.team_events set reminded_at = now() where id = $1", [row.id]);

    result.push({ event: mapEvent(row), employeeIds: [...ids] });
  }

  return result;
}

// ── 할 일 ───────────────────────────────────────────────────────────────────
export async function listTodos(employee, options = {}) {
  const params = [];
  const conditions = [];

  if (options.scope === "mine") {
    params.push(employee.id);
    conditions.push(`(t.assignee_id = $${params.length} or t.created_by = $${params.length})`);
  }

  if (options.roomId) {
    params.push(String(options.roomId));
    conditions.push(`t.room_id = $${params.length}`);
  }

  if (options.status === "OPEN" || options.status === "DONE") {
    params.push(options.status);
    conditions.push(`t.status = $${params.length}`);
  }

  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";

  const { rows } = await pool.query(
    `select t.* from public.team_todos t
      ${where}
      order by (t.status = 'DONE'), (t.due_date is null), t.due_date asc, t.created_at desc
      limit 300`,
    params
  );

  return rows.map(mapTodo);
}

export async function createTodo(employee, body = {}) {
  const title = String(body.title || "").trim();

  if (!title) {
    throw badRequest("할 일 내용을 입력해 주세요.");
  }

  const assigneeId = String(body.assigneeId || employee.id);
  const assignee = await pool.query("select name from public.employees where id = $1", [
    assigneeId,
  ]);

  if (assignee.rowCount === 0) {
    throw badRequest("담당자를 찾을 수 없어요.");
  }

  const { rows } = await pool.query(
    `insert into public.team_todos
       (title, note, due_date, assignee_id, assignee_name, room_id, created_by, created_by_name, priority)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     returning *`,
    [
      title.slice(0, 200),
      String(body.note || "").slice(0, 2000),
      body.dueDate ? String(body.dueDate).slice(0, 10) : null,
      assigneeId,
      assignee.rows[0].name || assigneeId,
      body.roomId || null,
      employee.id,
      employee.name || employee.id,
      ["LOW", "NORMAL", "HIGH"].includes(body.priority) ? body.priority : "NORMAL",
    ]
  );

  return { todo: mapTodo(rows[0]) };
}

export async function updateTodo(employee, todoId, body = {}) {
  const current = await pool.query("select * from public.team_todos where id = $1", [todoId]);

  if (current.rowCount === 0) {
    throw notFound("할 일을 찾을 수 없어요.");
  }

  const todo = current.rows[0];
  const canManage = employee.permissions?.includes("todo.manage");
  const isMine = todo.assignee_id === employee.id || todo.created_by === employee.id;

  // 완료 체크는 담당자·작성자·관리자 모두 가능하고, 내용 수정은 관리자만.
  const onlyStatus = Object.keys(body).every((key) => key === "status");

  if (!canManage && !isMine) {
    throw new HttpError(403, "HJ403", "내 할 일만 바꿀 수 있어요.");
  }

  if (!canManage && !onlyStatus) {
    const allowed = ["status"];
    const extra = Object.keys(body).filter((key) => !allowed.includes(key));

    if (extra.length > 0) {
      throw new HttpError(403, "HJ403", "할 일 내용은 관리자만 수정할 수 있어요.");
    }
  }

  const fields = [];
  const params = [];

  function push(sql, value) {
    params.push(value);
    fields.push(`${sql} = $${params.length}`);
  }

  if (typeof body.title === "string" && body.title.trim()) push("title", body.title.trim().slice(0, 200));
  if (typeof body.note === "string") push("note", body.note.slice(0, 2000));
  if (body.dueDate !== undefined) push("due_date", body.dueDate ? String(body.dueDate).slice(0, 10) : null);
  if (body.assigneeId) {
    const assignee = await pool.query("select name from public.employees where id = $1", [
      String(body.assigneeId),
    ]);

    if (assignee.rowCount === 0) {
      throw badRequest("담당자를 찾을 수 없어요.");
    }

    push("assignee_id", String(body.assigneeId));
    push("assignee_name", assignee.rows[0].name || String(body.assigneeId));
  }
  if (["LOW", "NORMAL", "HIGH"].includes(body.priority)) push("priority", body.priority);

  if (body.status === "DONE" || body.status === "OPEN") {
    push("status", body.status);
    fields.push(body.status === "DONE" ? "completed_at = now()" : "completed_at = null");
  }

  if (fields.length > 0) {
    params.push(todoId);
    await pool.query(
      `update public.team_todos set ${fields.join(", ")}, updated_at = now()
        where id = $${params.length}`,
      params
    );
  }

  const updated = await pool.query("select * from public.team_todos where id = $1", [todoId]);

  return { todo: mapTodo(updated.rows[0]) };
}

export async function deleteTodo(employee, todoId) {
  const canManage = employee.permissions?.includes("todo.manage");

  if (canManage) {
    await pool.query("delete from public.team_todos where id = $1", [todoId]);
  } else {
    await pool.query(
      "delete from public.team_todos where id = $1 and (created_by = $2 or assignee_id = $2)",
      [todoId, employee.id]
    );
  }

  return { deleted: true };
}

/** 마감일이 지난 미완료 할 일(대시보드 경고용). */
export async function overdueTodos(employee) {
  const { rows } = await pool.query(
    `select * from public.team_todos
      where status = 'OPEN' and due_date is not null and due_date < current_date
        and (assignee_id = $1 or $2::boolean)
      order by due_date asc
      limit 20`,
    [employee.id, Boolean(employee.permissions?.includes("todo.manage"))]
  );

  return rows.map(mapTodo);
}

// ── 게시판 ──────────────────────────────────────────────────────────────────
function mapPost(row) {
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    body: row.body || "",
    authorId: row.author_id || "",
    authorName: row.author_name || "",
    isPinned: Boolean(row.is_pinned),
    viewCount: Number(row.view_count || 0),
    commentCount: Number(row.comment_count || 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export async function listPosts(options = {}) {
  const params = [];
  let where = "";

  if (["NOTICE", "GENERAL", "DATA"].includes(options.category)) {
    params.push(options.category);
    where = `where category = $${params.length}`;
  }

  if (String(options.keyword || "").trim()) {
    params.push(`%${String(options.keyword).trim()}%`);
    where += `${where ? " and" : "where"} (title ilike $${params.length} or body ilike $${params.length})`;
  }

  const { rows } = await pool.query(
    `select * from public.board_posts ${where}
      order by is_pinned desc, created_at desc limit 200`,
    params
  );

  return rows.map(mapPost);
}

export async function getPost(postId) {
  const { rows } = await pool.query("select * from public.board_posts where id = $1", [postId]);

  if (rows.length === 0) {
    throw notFound("게시글을 찾을 수 없어요.");
  }

  await pool.query("update public.board_posts set view_count = view_count + 1 where id = $1", [
    postId,
  ]);

  const comments = await pool.query(
    "select * from public.board_comments where post_id = $1 order by created_at asc",
    [postId]
  );
  const files = await pool.query(
    "select * from public.board_attachments where post_id = $1 order by created_at asc",
    [postId]
  );

  return {
    post: { ...mapPost(rows[0]), viewCount: Number(rows[0].view_count || 0) + 1 },
    comments: comments.rows.map((row) => ({
      id: row.id,
      authorId: row.author_id,
      authorName: row.author_name,
      body: row.body,
      createdAt: toIso(row.created_at),
    })),
    files: files.rows.map((row) => ({
      id: row.id,
      fileName: row.file_name,
      mime: row.mime,
      bytes: Number(row.bytes || 0),
      url: `/api/chat/files/${encodeURIComponent(row.storage_name)}`,
    })),
  };
}

export async function createPost(employee, body = {}) {
  const title = String(body.title || "").trim();

  if (!title) {
    throw badRequest("제목을 입력해 주세요.");
  }

  const category = ["NOTICE", "GENERAL", "DATA"].includes(body.category)
    ? body.category
    : "GENERAL";

  // 공지 카테고리는 공지 권한이 있는 사람만 씁니다.
  if (category === "NOTICE" && !employee.permissions?.includes("board.manage")) {
    throw new HttpError(403, "HJ403", "공지 카테고리는 게시판 관리 권한이 필요해요.");
  }

  const { rows } = await pool.query(
    `insert into public.board_posts (category, title, body, author_id, author_name, is_pinned)
     values ($1,$2,$3,$4,$5,$6)
     returning *`,
    [
      category,
      title.slice(0, 200),
      String(body.body || "").slice(0, 20000),
      employee.id,
      employee.name || employee.id,
      Boolean(body.isPinned) && Boolean(employee.permissions?.includes("board.manage")),
    ]
  );

  return { post: mapPost(rows[0]) };
}

export async function updatePost(employee, postId, body = {}) {
  const { rows } = await pool.query("select * from public.board_posts where id = $1", [postId]);

  if (rows.length === 0) {
    throw notFound("게시글을 찾을 수 없어요.");
  }

  const post = rows[0];
  const canManage = employee.permissions?.includes("board.manage");

  if (!canManage && post.author_id !== employee.id) {
    throw new HttpError(403, "HJ403", "내가 쓴 글만 수정할 수 있어요.");
  }

  const fields = [];
  const params = [];

  function push(sql, value) {
    params.push(value);
    fields.push(`${sql} = $${params.length}`);
  }

  if (typeof body.title === "string" && body.title.trim()) push("title", body.title.trim().slice(0, 200));
  if (typeof body.body === "string") push("body", body.body.slice(0, 20000));

  if (typeof body.category === "string") {
    if (["NOTICE", "GENERAL", "DATA"].includes(body.category)) {
      if (body.category === "NOTICE" && !canManage) {
        throw new HttpError(403, "HJ403", "공지 카테고리는 게시판 관리 권한이 필요해요.");
      }

      push("category", body.category);
    }
  }

  if (typeof body.isPinned === "boolean" && canManage) push("is_pinned", body.isPinned);

  if (fields.length > 0) {
    params.push(postId);
    await pool.query(
      `update public.board_posts set ${fields.join(", ")}, updated_at = now()
        where id = $${params.length}`,
      params
    );
  }

  const updated = await pool.query("select * from public.board_posts where id = $1", [postId]);

  return { post: mapPost(updated.rows[0]) };
}

export async function deletePost(employee, postId) {
  const { rows } = await pool.query("select author_id from public.board_posts where id = $1", [
    postId,
  ]);

  if (rows.length === 0) {
    throw notFound("게시글을 찾을 수 없어요.");
  }

  const canManage = employee.permissions?.includes("board.manage");

  if (!canManage && rows[0].author_id !== employee.id) {
    throw new HttpError(403, "HJ403", "내가 쓴 글만 삭제할 수 있어요.");
  }

  const files = await pool.query(
    "select storage_name from public.board_attachments where post_id = $1",
    [postId]
  );

  await pool.query("delete from public.board_posts where id = $1", [postId]);
  await deleteStoredFiles(files.rows.map((row) => row.storage_name));

  return { deleted: true };
}

export async function addComment(employee, postId, body = {}) {
  const text = String(body.body || "").trim();

  if (!text) {
    throw badRequest("댓글 내용을 입력해 주세요.");
  }

  const post = await pool.query("select id from public.board_posts where id = $1", [postId]);

  if (post.rowCount === 0) {
    throw notFound("게시글을 찾을 수 없어요.");
  }

  const { rows } = await pool.query(
    `insert into public.board_comments (post_id, author_id, author_name, body)
     values ($1,$2,$3,$4) returning *`,
    [postId, employee.id, employee.name || employee.id, text.slice(0, 4000)]
  );

  await pool.query("update public.board_posts set comment_count = comment_count + 1 where id = $1", [
    postId,
  ]);

  return {
    comment: {
      id: rows[0].id,
      authorId: rows[0].author_id,
      authorName: rows[0].author_name,
      body: rows[0].body,
      createdAt: toIso(rows[0].created_at),
    },
  };
}

export async function deleteComment(employee, commentId) {
  const { rows } = await pool.query("select * from public.board_comments where id = $1", [
    commentId,
  ]);

  if (rows.length === 0) {
    throw notFound("댓글을 찾을 수 없어요.");
  }

  const canManage = employee.permissions?.includes("board.manage");

  if (!canManage && rows[0].author_id !== employee.id) {
    throw new HttpError(403, "HJ403", "내가 쓴 댓글만 삭제할 수 있어요.");
  }

  await pool.query("delete from public.board_comments where id = $1", [commentId]);
  await pool.query(
    `update public.board_posts set comment_count = greatest(comment_count - 1, 0) where id = $1`,
    [rows[0].post_id]
  );

  return { deleted: true };
}
