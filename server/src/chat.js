// P22 · 사내 메신저(카카오톡형) 핵심 로직.
//
// 원칙
//   * 방 멤버가 아니면 대화 내용을 볼 수 없습니다. 모든 조회는 chat_room_members 로 먼저 확인합니다.
//   * 메시지는 지우지 않고 deleted_at 만 남깁니다(대화 흐름·감사 대응).
//   * 알림 판단은 서버가 합니다. 클라이언트가 보낸 "알림 대상" 은 신뢰하지 않습니다.
//   * 시각은 서버 now() 만 씁니다.
import { randomUUID } from "node:crypto";

import { pool } from "./db.js";
import { HttpError, badRequest } from "./http/errors.js";

const MAX_BODY = 4000;
const DEFAULT_PAGE = 30;

const MESSAGE_KINDS = ["TEXT", "IMAGE", "VIDEO", "AUDIO", "FILE", "SYSTEM"];

function notFound(message = "대화방을 찾을 수 없어요.") {
  return new HttpError(404, "HJ404", message);
}

function forbidden(message = "이 대화방을 볼 권한이 없어요.") {
  return new HttpError(403, "HJ403", message);
}

function mapRoom(row) {
  if (!row) return null;

  // 1:1 대화(DM)는 방 이름이 비어 있으니 상대 이름을 제목으로 씁니다.
  // 그룹방까지 상대 이름을 쓰면 방 제목 대신 사람 이름만 보입니다.
  const peerName = row.kind === "DM" ? row.display_name : "";

  return {
    id: row.id,
    name: peerName || row.name || "이름 없는 대화방",
    rawName: row.name,
    kind: row.kind,
    description: row.description || "",
    noticeMessageId: row.notice_message_id || null,
    memberCount: Number(row.member_count || 0),
    unreadCount: Number(row.unread_count || 0),
    notifyMode: row.notify_mode || "ALL",
    isPinned: Boolean(row.is_pinned),
    myRole: row.member_role || "MEMBER",
    isArchived: Boolean(row.is_archived),
    lastMessageAt: row.last_message_at,
    lastMessage: row.last_body
      ? {
          body: row.last_body,
          kind: row.last_kind || "TEXT",
          senderName: row.last_sender || "",
        }
      : null,
    createdAt: row.created_at,
  };
}

function mapMessage(row) {
  if (!row) return null;

  const deleted = Boolean(row.deleted_at);

  return {
    id: row.id,
    roomId: row.room_id,
    senderId: row.sender_id || "",
    senderName: deleted ? "" : row.sender_name || "",
    kind: row.kind,
    body: deleted ? "" : row.body || "",
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    isNotice: Boolean(row.is_notice),
    replyToId: row.reply_to_id || null,
    clientId: row.client_id || "",
    isDeleted: deleted,
    createdAt: row.created_at,
    attachments: [],
  };
}

function mapAttachment(row) {
  return {
    id: row.id,
    messageId: row.message_id,
    storageName: row.storage_name,
    thumbName: row.thumb_name || "",
    fileName: row.file_name || "",
    mime: row.mime || "",
    bytes: Number(row.bytes || 0),
    width: row.width === null || row.width === undefined ? null : Number(row.width),
    height: row.height === null || row.height === undefined ? null : Number(row.height),
    durationMs:
      row.duration_ms === null || row.duration_ms === undefined
        ? null
        : Number(row.duration_ms),
    // 화면은 이 주소로 파일을 받습니다(직원 세션 필요).
    url: `/api/chat/files/${encodeURIComponent(row.storage_name)}`,
    thumbUrl: row.thumb_name
      ? `/api/chat/files/${encodeURIComponent(row.thumb_name)}`
      : "",
  };
}

async function attachFiles(messages) {
  if (messages.length === 0) {
    return messages;
  }

  const ids = messages.map((message) => message.id);
  const { rows } = await pool.query(
    `select * from public.chat_attachments
      where message_id = any($1::uuid[])
      order by created_at asc`,
    [ids]
  );

  const byMessage = new Map();

  for (const row of rows) {
    const list = byMessage.get(row.message_id) || [];
    list.push(mapAttachment(row));
    byMessage.set(row.message_id, list);
  }

  for (const message of messages) {
    message.attachments = byMessage.get(message.id) || [];
  }

  return messages;
}

export async function listEmployees() {
  const { rows } = await pool.query(
    `select id, name, title, role
       from public.employees
      where is_active = true
      order by case role when 'OWNER' then 0 when 'MANAGER' then 1 else 2 end, name asc`
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name || row.id,
    title: row.title || "",
    role: row.role,
  }));
}

async function memberRow(employeeId, roomId) {
  const { rows } = await pool.query(
    `select * from public.chat_room_members
      where room_id = $1 and employee_id = $2 and left_at is null`,
    [roomId, employeeId]
  );

  return rows[0] || null;
}

export async function assertMember(employee, roomId) {
  const room = await pool.query("select * from public.chat_rooms where id = $1", [roomId]);

  if (room.rowCount === 0) {
    throw notFound();
  }

  const member = await memberRow(employee.id, roomId);

  if (!member) {
    throw forbidden();
  }

  return { room: room.rows[0], member };
}

// 방이 하나도 없으면 사장이 처음 열었을 때 "전체 직원" 방을 만들어 줍니다.
// (빈 화면만 보여 주면 메신저를 시작할 방법이 없습니다.)
async function bootstrapRooms(employee) {
  const { rows } = await pool.query("select count(*) as total from public.chat_rooms");

  if (Number(rows[0]?.total || 0) > 0) {
    return false;
  }

  if (!employee.permissions?.includes("chat.create")) {
    return false;
  }

  const employees = await listEmployees();

  await createRoom(employee, {
    name: "전체 직원",
    description: "회사 공용 대화방",
    memberIds: employees.map((item) => item.id),
  });

  return true;
}

export async function listRooms(employee) {
  let { rows } = await pool.query(
    `select r.*,
            m.notify_mode,
            m.is_pinned,
            m.last_read_at,
            m.role as member_role,
            (select count(*) from public.chat_room_members cm
              where cm.room_id = r.id and cm.left_at is null) as member_count,
            (select count(*) from public.chat_messages msg
              where msg.room_id = r.id
                and msg.deleted_at is null
                and msg.created_at > m.last_read_at
                and msg.sender_id <> $1) as unread_count,
            lm.body as last_body,
            lm.kind as last_kind,
            lm.sender_name as last_sender,
            other.name as display_name
       from public.chat_room_members m
       join public.chat_rooms r on r.id = m.room_id
       left join lateral (
         select body, kind, sender_name from public.chat_messages
          where room_id = r.id and deleted_at is null
          order by created_at desc limit 1
       ) lm on true
       left join lateral (
         select e.name from public.chat_room_members om
           join public.employees e on e.id = om.employee_id
          where om.room_id = r.id and om.employee_id <> $1 and om.left_at is null
          limit 1
       ) other on true
      where m.employee_id = $1 and m.left_at is null and r.is_archived = false
      order by m.is_pinned desc, r.last_message_at desc`,
    [employee.id]
  );

  if (rows.length === 0) {
    const created = await bootstrapRooms(employee);

    if (created) {
      return listRooms(employee);
    }
  }

  return rows.map(mapRoom);
}

export async function getRoom(employee, roomId) {
  await assertMember(employee, roomId);

  const { rows } = await pool.query(
    `select r.*,
            m.notify_mode,
            m.is_pinned,
            m.role as member_role,
            (select count(*) from public.chat_room_members cm
              where cm.room_id = r.id and cm.left_at is null) as member_count,
            (select count(*) from public.chat_messages msg
              where msg.room_id = r.id and msg.deleted_at is null
                and msg.created_at > m.last_read_at and msg.sender_id <> $2) as unread_count,
            other.name as display_name
       from public.chat_rooms r
       join public.chat_room_members m on m.room_id = r.id and m.employee_id = $2
       left join lateral (
         select e.name from public.chat_room_members om
           join public.employees e on e.id = om.employee_id
          where om.room_id = r.id and om.employee_id <> $2 and om.left_at is null
          limit 1
       ) other on true
      where r.id = $1 and m.left_at is null`,
    [roomId, employee.id]
  );

  if (rows.length === 0) {
    throw notFound();
  }

  const members = await pool.query(
    `select m.employee_id, m.role, m.notify_mode, m.is_pinned, e.name, e.title
       from public.chat_room_members m
       join public.employees e on e.id = m.employee_id
      where m.room_id = $1 and m.left_at is null
      order by case m.role when 'OWNER' then 0 else 1 end, e.name asc`,
    [roomId]
  );

  return {
    room: mapRoom(rows[0]),
    members: members.rows.map((row) => ({
      employeeId: row.employee_id,
      name: row.name,
      title: row.title || "",
      role: row.role,
      notifyMode: row.notify_mode,
      isPinned: Boolean(row.is_pinned),
    })),
  };
}

export async function createRoom(employee, body = {}) {
  const kind = body.kind === "DM" ? "DM" : "GROUP";
  const requested = Array.isArray(body.memberIds)
    ? [...new Set(body.memberIds.map((id) => String(id || "").trim()).filter(Boolean))]
    : [];
  const memberIds = [...new Set([...requested, employee.id])];

  if (kind === "DM" && memberIds.length !== 2) {
    throw badRequest("1:1 대화는 상대 한 명을 골라야 해요.");
  }

  if (kind === "GROUP" && !String(body.name || "").trim()) {
    throw badRequest("대화방 이름을 입력해 주세요.");
  }

  const dmKey = kind === "DM" ? [...memberIds].sort().join("|") : null;

  if (dmKey) {
    const existing = await pool.query("select id from public.chat_rooms where dm_key = $1", [
      dmKey,
    ]);

    if (existing.rowCount > 0) {
      return { roomId: existing.rows[0].id, created: false };
    }
  }

  const { rows } = await pool.query(
    `insert into public.chat_rooms (name, kind, description, dm_key, created_by, created_by_name)
     values ($1, $2, $3, $4, $5, $6)
     returning id`,
    [
      kind === "DM" ? "" : String(body.name || "").trim().slice(0, 80),
      kind,
      String(body.description || "").trim().slice(0, 300),
      dmKey,
      employee.id,
      employee.name || employee.id,
    ]
  );

  const roomId = rows[0].id;

  for (const id of memberIds) {
    await pool.query(
      `insert into public.chat_room_members (room_id, employee_id, role)
       values ($1, $2, $3)
       on conflict (room_id, employee_id) do nothing`,
      [roomId, id, id === employee.id ? "OWNER" : "MEMBER"]
    );
  }

  await pool.query(
    `insert into public.chat_messages (room_id, sender_id, sender_name, kind, body)
     values ($1, '', '', 'SYSTEM', $2)`,
    [roomId, `${employee.name || employee.id}님이 대화방을 만들었어요.`]
  );

  return { roomId, created: true };
}

export async function updateRoom(employee, roomId, body = {}) {
  const { room } = await assertMember(employee, roomId);
  const canManage = employee.permissions?.includes("chat.manage");

  if (!canManage) {
    throw forbidden("대화방 설정은 사내 메신저 관리 권한이 있는 사람만 바꿀 수 있어요.");
  }

  if (room.kind === "GROUP" && typeof body.name === "string" && body.name.trim()) {
    await pool.query("update public.chat_rooms set name = $1, updated_at = now() where id = $2", [
      body.name.trim().slice(0, 80),
      roomId,
    ]);
  }

  if (typeof body.description === "string") {
    await pool.query(
      "update public.chat_rooms set description = $1, updated_at = now() where id = $2",
      [body.description.trim().slice(0, 300), roomId]
    );
  }

  if (typeof body.isArchived === "boolean") {
    await pool.query(
      "update public.chat_rooms set is_archived = $1, updated_at = now() where id = $2",
      [body.isArchived, roomId]
    );
  }

  if (Array.isArray(body.addMemberIds) && body.addMemberIds.length > 0) {
    for (const id of body.addMemberIds) {
      await pool.query(
        `insert into public.chat_room_members (room_id, employee_id)
         values ($1, $2)
         on conflict (room_id, employee_id) do update set left_at = null, joined_at = now()`,
        [roomId, String(id)]
      );
    }
  }

  if (Array.isArray(body.removeMemberIds) && body.removeMemberIds.length > 0) {
    for (const id of body.removeMemberIds) {
      if (id === employee.id) continue;

      await pool.query(
        `update public.chat_room_members set left_at = now()
          where room_id = $1 and employee_id = $2`,
        [roomId, String(id)]
      );
    }
  }

  return getRoom(employee, roomId);
}

export async function listMessages(employee, roomId, options = {}) {
  await assertMember(employee, roomId);

  const limit = Math.min(Math.max(Number(options.limit) || DEFAULT_PAGE, 1), 100);
  const params = [roomId];
  let where = "room_id = $1";

  if (options.before) {
    params.push(String(options.before));
    where += ` and created_at < $${params.length}`;
  }

  params.push(limit + 1);

  const { rows } = await pool.query(
    `select * from public.chat_messages
      where ${where}
      order by created_at desc
      limit $${params.length}`,
    params
  );

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse().map(mapMessage);

  await attachFiles(page);

  return { messages: page, hasMore };
}

/**
 * 메시지 한 건 저장. 예약 발송·일반 전송이 같은 경로를 씁니다.
 * 알림 받을 사람(직원 id)까지 함께 계산해서 돌려줍니다.
 */
export async function createMessage(options = {}) {
  const roomId = String(options.roomId || "");
  const sender = options.sender || null;
  const body = String(options.body ?? "").slice(0, MAX_BODY);
  const attachments = Array.isArray(options.attachments) ? options.attachments : [];
  const kindInput = MESSAGE_KINDS.includes(options.kind) ? options.kind : "TEXT";
  const mentions = Array.isArray(options.mentions)
    ? [...new Set(options.mentions.map((id) => String(id || "").trim()).filter(Boolean))]
    : [];

  if (!body.trim() && attachments.length === 0) {
    throw badRequest("보낼 내용을 입력해 주세요.");
  }

  const kind =
    attachments.length > 0 && kindInput === "TEXT" ? attachments[0].kind || "FILE" : kindInput;

  if (!(await pool.query("select 1 from public.chat_rooms where id = $1", [roomId])).rowCount) {
    throw notFound();
  }

  const isNotice = Boolean(options.isNotice) && Boolean(sender);

  const { rows } = await pool.query(
    `insert into public.chat_messages
       (room_id, sender_id, sender_name, kind, body, mentions, is_notice, reply_to_id, client_id)
     values ($1, $2, $3, $4, $5, $6::text[], $7, $8, $9)
     on conflict (room_id, client_id) where client_id <> '' do nothing
     returning *`,
    [
      roomId,
      sender?.id || "",
      sender?.name || sender?.id || "",
      kind,
      body,
      mentions,
      isNotice,
      options.replyToId || null,
      String(options.clientId || "").slice(0, 80),
    ]
  );

  let messageRow = rows[0];
  let isDuplicate = false;

  // 같은 client_id 로 다시 들어온 경우(재전송) 기존 메시지를 그대로 돌려줍니다.
  if (!messageRow && options.clientId) {
    const existing = await pool.query(
      "select * from public.chat_messages where room_id = $1 and client_id = $2",
      [roomId, String(options.clientId).slice(0, 80)]
    );

    messageRow = existing.rows[0];
    isDuplicate = Boolean(messageRow);
  }

  if (!messageRow) {
    throw badRequest("메시지를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }

  // 재전송(중복)으로 기존 메시지를 돌려준 경우 첨부 색인을 다시 넣지 않습니다.
  for (const file of isDuplicate ? [] : attachments) {
    await pool.query(
      `insert into public.chat_attachments
         (message_id, storage_name, thumb_name, file_name, mime, bytes, width, height, duration_ms)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        messageRow.id,
        String(file.storageName || ""),
        String(file.thumbName || ""),
        String(file.fileName || ""),
        String(file.mime || ""),
        Number(file.bytes || 0),
        file.width ?? null,
        file.height ?? null,
        file.durationMs ?? null,
      ]
    );
  }

  await pool.query("update public.chat_rooms set last_message_at = now() where id = $1", [
    roomId,
  ]);

  if (isNotice) {
    await pool.query(
      `update public.chat_messages set is_notice = true where id = $1`,
      [messageRow.id]
    );
    await pool.query(
      "update public.chat_rooms set notice_message_id = $1, updated_at = now() where id = $2",
      [messageRow.id, roomId]
    );
  }

  // 내가 보낸 메시지는 읽은 것으로 처리합니다.
  if (sender) {
    await pool.query(
      `update public.chat_room_members set last_read_at = now()
        where room_id = $1 and employee_id = $2`,
      [roomId, sender.id]
    );
  }

  const message = await attachFiles([mapMessage(messageRow)]).then((list) => list[0]);
  const recipients = await notifyRecipients(roomId, messageRow);

  return { message, recipients };
}

/** 알림을 받아야 하는 직원 목록. 멘션·공지는 알림을 꺼 둔 사람에게도 갑니다. */
export async function notifyRecipients(roomId, messageRow) {
  const mentions = Array.isArray(messageRow.mentions) ? messageRow.mentions : [];
  const force = Boolean(messageRow.is_notice) || mentions.length > 0;

  const { rows } = await pool.query(
    `select m.employee_id,
            coalesce(p.push_enabled, true) as push_enabled,
            coalesce(p.enabled, true) as enabled
       from public.chat_room_members m
       left join public.chat_push_prefs p on p.employee_id = m.employee_id
      where m.room_id = $1
        and m.left_at is null
        and m.employee_id <> $2
        and ($3::boolean or m.notify_mode = 'ALL' or m.employee_id = any($4::text[]))`,
    [roomId, messageRow.sender_id || "", force, mentions]
  );

  return rows
    .filter((row) => row.enabled && row.push_enabled)
    .map((row) => row.employee_id);
}

export async function markRead(employee, roomId) {
  await assertMember(employee, roomId);

  await pool.query(
    `update public.chat_room_members
        set last_read_at = now()
      where room_id = $1 and employee_id = $2 and last_read_at < now()`,
    [roomId, employee.id]
  );

  return { readAt: new Date().toISOString() };
}

export async function setNotifyMode(employee, roomId, mode) {
  await assertMember(employee, roomId);

  const next = ["ALL", "MENTION", "OFF"].includes(mode) ? mode : "ALL";

  await pool.query(
    `update public.chat_room_members set notify_mode = $3
      where room_id = $1 and employee_id = $2`,
    [roomId, employee.id, next]
  );

  return { notifyMode: next };
}

export async function pinRoom(employee, roomId, pinned) {
  await assertMember(employee, roomId);

  await pool.query(
    `update public.chat_room_members set is_pinned = $3
      where room_id = $1 and employee_id = $2`,
    [roomId, employee.id, Boolean(pinned)]
  );

  return { isPinned: Boolean(pinned) };
}

export async function deleteMessage(employee, messageId) {
  const { rows } = await pool.query(
    "select * from public.chat_messages where id = $1",
    [messageId]
  );
  const message = rows[0];

  if (!message) {
    throw notFound("메시지를 찾을 수 없어요.");
  }

  await assertMember(employee, message.room_id);

  if (message.sender_id !== employee.id && !employee.permissions?.includes("chat.manage")) {
    throw forbidden("내가 보낸 메시지만 삭제할 수 있어요.");
  }

  await pool.query(
    `update public.chat_messages
        set deleted_at = now(), body = '', mentions = '{}'
      where id = $1 and deleted_at is null`,
    [messageId]
  );

  return { deleted: true };
}

export async function setRoomNotice(employee, roomId, messageId) {
  await assertMember(employee, roomId);

  if (messageId) {
    const { rows } = await pool.query(
      "select * from public.chat_messages where id = $1 and room_id = $2",
      [messageId, roomId]
    );

    if (!rows[0]) {
      throw notFound("공지로 올릴 메시지를 찾을 수 없어요.");
    }

    await pool.query("update public.chat_messages set is_notice = true where id = $1", [
      messageId,
    ]);
  }

  await pool.query(
    "update public.chat_rooms set notice_message_id = $1, updated_at = now() where id = $2",
    [messageId || null, roomId]
  );

  return { noticeMessageId: messageId || null };
}

export async function togglePin(employee, roomId, messageId) {
  await assertMember(employee, roomId);

  const existing = await pool.query(
    "select id from public.chat_room_pins where room_id = $1 and message_id = $2",
    [roomId, messageId]
  );

  if (existing.rowCount > 0) {
    await pool.query("delete from public.chat_room_pins where id = $1", [
      existing.rows[0].id,
    ]);

    return { pinned: false };
  }

  await pool.query(
    `insert into public.chat_room_pins (room_id, message_id, pinned_by)
     values ($1, $2, $3)`,
    [roomId, messageId, employee.id]
  );

  return { pinned: true };
}

export async function listDrawer(employee, roomId, kind = "") {
  await assertMember(employee, roomId);

  const params = [roomId];
  let filter = "";

  if (["IMAGE", "VIDEO", "AUDIO", "FILE"].includes(kind)) {
    params.push(kind);
    filter = ` and msg.kind = $${params.length}`;
  }

  params.push(300);

  const { rows } = await pool.query(
    `select a.*, msg.kind, msg.created_at as message_created_at, msg.sender_name
       from public.chat_attachments a
       join public.chat_messages msg on msg.id = a.message_id
      where msg.room_id = $1 and msg.deleted_at is null
        ${filter}
      order by msg.created_at desc
      limit $${params.length}`,
    params
  );

  return rows.map((row) => ({
    ...mapAttachment(row),
    kind: row.kind,
    senderName: row.sender_name || "",
    createdAt: row.message_created_at,
  }));
}

export async function talkBoard(employee, roomId) {
  await assertMember(employee, roomId);

  const notices = await pool.query(
    `select * from public.chat_messages
      where room_id = $1 and is_notice = true and deleted_at is null
      order by created_at desc limit 20`,
    [roomId]
  );

  const pins = await pool.query(
    `select msg.*, p.created_at as pinned_at
       from public.chat_room_pins p
       join public.chat_messages msg on msg.id = p.message_id
      where p.room_id = $1 and msg.deleted_at is null
      order by p.created_at desc limit 50`,
    [roomId]
  );

  const events = await pool.query(
    `select * from public.team_events
      where room_id = $1 and starts_at >= now() - interval '1 day'
      order by starts_at asc limit 20`,
    [roomId]
  );

  const todos = await pool.query(
    `select * from public.team_todos
      where room_id = $1 and status = 'OPEN'
      order by (due_date is null), due_date asc, created_at desc limit 50`,
    [roomId]
  );

  const files = await listDrawer(employee, roomId, "");

  return {
    notices: await attachFiles(notices.rows.map(mapMessage)),
    pins: await attachFiles(pins.rows.map((row) => ({ ...mapMessage(row), pinnedAt: row.pinned_at }))),
    events: events.rows.map(mapEvent),
    todos: todos.rows.map(mapTodo),
    files: files.slice(0, 40),
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || "",
    location: row.location || "",
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    allDay: Boolean(row.all_day),
    color: row.color || "blue",
    roomId: row.room_id || null,
    remindMinutes: Number(row.remind_minutes || 0),
    createdBy: row.created_by || "",
    createdByName: row.created_by_name || "",
  };
}

function mapTodo(row) {
  return {
    id: row.id,
    title: row.title,
    note: row.note || "",
    dueDate: row.due_date ? String(row.due_date).slice(0, 10) : null,
    assigneeId: row.assignee_id || "",
    assigneeName: row.assignee_name || "",
    roomId: row.room_id || null,
    priority: row.priority || "NORMAL",
    status: row.status || "OPEN",
    completedAt: row.completed_at,
    createdBy: row.created_by || "",
    createdByName: row.created_by_name || "",
    createdAt: row.created_at,
  };
}

// ── 예약 메시지 ─────────────────────────────────────────────────────────────
export async function listScheduled(employee, roomId = "") {
  const params = [employee.id];
  let filter = "";

  if (roomId) {
    await assertMember(employee, roomId);
    params.push(roomId);
    filter = ` and room_id = $${params.length}`;
  }

  const { rows } = await pool.query(
    `select s.*, r.name as room_name
       from public.chat_scheduled_messages s
       join public.chat_rooms r on r.id = s.room_id
      where s.sender_id = $1 and s.status = 'PENDING'${filter}
      order by s.scheduled_at asc`,
    params
  );

  return rows.map((row) => ({
    id: row.id,
    roomId: row.room_id,
    roomName: row.room_name || "",
    body: row.body,
    scheduledAt: row.scheduled_at,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export async function createScheduled(employee, body = {}) {
  const roomId = String(body.roomId || "");
  const bodyText = String(body.body || "").trim();
  const when = new Date(String(body.scheduledAt || ""));

  if (!bodyText) {
    throw badRequest("예약할 메시지를 입력해 주세요.");
  }

  if (Number.isNaN(when.getTime())) {
    throw badRequest("예약 시각을 확인해 주세요.");
  }

  if (when.getTime() < Date.now() + 60 * 1000) {
    throw badRequest("예약은 최소 1분 뒤부터 가능해요.");
  }

  await assertMember(employee, roomId);

  const { rows } = await pool.query(
    `insert into public.chat_scheduled_messages
       (room_id, sender_id, sender_name, body, scheduled_at)
     values ($1, $2, $3, $4, $5)
     returning *`,
    [roomId, employee.id, employee.name || employee.id, bodyText.slice(0, MAX_BODY), when]
  );

  return {
    id: rows[0].id,
    roomId,
    body: rows[0].body,
    scheduledAt: rows[0].scheduled_at,
    status: rows[0].status,
  };
}

export async function cancelScheduled(employee, id) {
  const { rowCount } = await pool.query(
    `update public.chat_scheduled_messages
        set status = 'CANCELLED', updated_at = now()
      where id = $1 and sender_id = $2 and status = 'PENDING'`,
    [id, employee.id]
  );

  if (rowCount === 0) {
    throw notFound("취소할 예약 메시지를 찾을 수 없어요.");
  }

  return { cancelled: true };
}

/** 서버 스케줄러가 호출합니다. 시각이 지난 예약을 실제 메시지로 바꿉니다. */
export async function flushScheduledMessages(log = console) {
  const { rows } = await pool.query(
    `select * from public.chat_scheduled_messages
      where status = 'PENDING' and scheduled_at <= now()
      order by scheduled_at asc
      limit 20`
  );

  const sent = [];

  for (const row of rows) {
    try {
      const sender = {
        id: row.sender_id,
        name: row.sender_name || row.sender_id,
        permissions: Array.from(
          new Set([
            ...((await pool.query("select permissions from public.employees where id = $1", [row.sender_id]))
              .rows[0]?.permissions || []),
            "chat.use",
          ])
        ),
      };

      const { message, recipients } = await createMessage({
        roomId: row.room_id,
        sender,
        body: row.body,
        kind: "TEXT",
        clientId: `sched-${row.id}`,
      });

      await pool.query(
        `update public.chat_scheduled_messages
            set status = 'SENT', message_id = $2, updated_at = now()
          where id = $1`,
        [row.id, message.id]
      );

      sent.push({ id: row.id, message, recipients, roomId: row.room_id });
    } catch (error) {
      log?.warn?.(`[chat] 예약 메시지 발송 실패(${row.id}): ${error.message}`);

      await pool.query(
        `update public.chat_scheduled_messages
            set status = 'FAILED', error = $2, updated_at = now()
          where id = $1`,
        [row.id, String(error.message || "").slice(0, 300)]
      );
    }
  }

  return sent;
}

// ── 검색 / 안 읽음 요약 ─────────────────────────────────────────────────────
export async function searchMessages(employee, query) {
  const keyword = String(query || "").trim();

  if (keyword.length < 2) {
    throw badRequest("두 글자 이상 입력해 주세요.");
  }

  const { rows } = await pool.query(
    `select msg.*, r.name as room_name, other.name as dm_name
       from public.chat_messages msg
       join public.chat_rooms r on r.id = msg.room_id
       join public.chat_room_members m on m.room_id = r.id and m.employee_id = $1
       left join lateral (
         select e.name from public.chat_room_members om
           join public.employees e on e.id = om.employee_id
          where om.room_id = r.id and om.employee_id <> $1 and om.left_at is null
          limit 1
       ) other on true
      where m.left_at is null
        and msg.deleted_at is null
        and msg.body ilike $2
      order by msg.created_at desc
      limit 50`,
    [employee.id, `%${keyword}%`]
  );

  return rows.map((row) => ({
    ...mapMessage(row),
    roomName: row.room_name || row.dm_name || "",
  }));
}

/** 앱이 열려 있을 때 토스트/배지에 쓰는 요약. 방마다 마지막 메시지 한 건만 내려줍니다. */
export async function unreadSnapshot(employee) {
  const { rows } = await pool.query(
    `select r.id as room_id,
            r.kind,
            r.name,
            other.name as dm_name,
            m.notify_mode,
            (select count(*) from public.chat_messages msg
              where msg.room_id = r.id and msg.deleted_at is null
                and msg.created_at > m.last_read_at
                and msg.sender_id <> $1) as unread_count,
            lm.id as last_id,
            lm.body as last_body,
            lm.kind as last_kind,
            lm.sender_name as last_sender,
            lm.sender_id as last_sender_id,
            lm.created_at as last_created_at,
            lm.mentions as last_mentions,
            lm.is_notice as last_is_notice
       from public.chat_room_members m
       join public.chat_rooms r on r.id = m.room_id
       left join lateral (
         select id, body, kind, sender_name, created_at, mentions, is_notice, sender_id
           from public.chat_messages
          where room_id = r.id and deleted_at is null
          order by created_at desc limit 1
       ) lm on true
       left join lateral (
         select e.name from public.chat_room_members om
           join public.employees e on e.id = om.employee_id
          where om.room_id = r.id and om.employee_id <> $1 and om.left_at is null
          limit 1
       ) other on true
      where m.employee_id = $1 and m.left_at is null and r.is_archived = false`,
    [employee.id]
  );

  const rooms = rows.map((row) => ({
    roomId: row.room_id,
    name:
      (row.kind === "DM" ? row.dm_name : "") || row.name || "대화방",
    notifyMode: row.notify_mode,
    unreadCount: Number(row.unread_count || 0),
    lastMessageId: row.last_id || null,
    lastBody: row.last_body || "",
    lastKind: row.last_kind || "TEXT",
    lastSender: row.last_sender || "",
    lastSenderId: row.last_sender_id || "",
    lastCreatedAt: row.last_created_at,
    lastMentions: Array.isArray(row.last_mentions) ? row.last_mentions : [],
    lastIsNotice: Boolean(row.last_is_notice),
  }));

  return {
    total: rooms.reduce((sum, room) => sum + room.unreadCount, 0),
    rooms: rooms.filter((room) => room.lastMessageId),
  };
}

export function newClientId() {
  return randomUUID();
}

export { mapEvent, mapTodo };
