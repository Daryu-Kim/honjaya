// P17 — 직원 업무 알림(문자).
//
// "12번 테이블 진상, 닉네임 OO" 같은 상황을 고른 직원들에게 문자로 보냅니다.
// 손님 CRM 캠페인(marketing.js)과 달리 대상은 직원이고, 매번 수동으로 고릅니다.
// 실제 발송은 P7 문자 어댑터(messaging.js)를 그대로 씁니다.
import { writeAuditLog } from "./auth/audit.js";
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";
import { messagingReadiness, sendOne } from "./messaging.js";

export const ALERT_KINDS = ["COMPLAINT", "CALL", "CLEAN", "STOCK", "ETC"];

export const ALERT_KIND_LABELS = {
  COMPLAINT: "진상·민원",
  CALL: "손님 호출",
  CLEAN: "자리 정리",
  STOCK: "재고 부족",
  ETC: "기타",
};

export const ALERT_LEVELS = ["INFO", "WARN", "CRITICAL"];

export const ALERT_LEVEL_LABELS = {
  INFO: "일반",
  WARN: "주의",
  CRITICAL: "긴급",
};

const KIND_DEFAULT_LEVEL = {
  COMPLAINT: "WARN",
  CALL: "INFO",
  CLEAN: "INFO",
  STOCK: "INFO",
  ETC: "INFO",
};

// 같은 테이블에 연달아 보내는 것을 막습니다(오조작·중복 발송 방지).
const COOLDOWN_SECONDS = 60;
// 하루 발송 상한(문자 건수). 3명 × 20회 정도를 넘으면 설정 실수를 의심합니다.
const DAILY_LIMIT = 60;
const MAX_RECIPIENTS = 20;
const MAX_MESSAGE_LENGTH = 300;
const MAX_NICKNAME_LENGTH = 30;
const TABLE_MIN = 1;
const TABLE_MAX = 99;

const ALERT_SELECT = `
  select a.*,
         coalesce(
           json_agg(
             json_build_object(
               'id', r.id,
               'employeeId', r.employee_id,
               'employeeName', r.employee_name,
               'phone', r.phone,
               'status', r.status,
               'error', r.error,
               'sentAt', r.sent_at
             )
             order by r.created_at, r.employee_name
           ) filter (where r.id is not null),
           '[]'::json
         ) as recipients
    from public.staff_alerts a
    left join public.staff_alert_recipients r on r.alert_id = a.id
`;

export function normalizePhone(value) {
  const digits = String(value ?? "").replace(/[^0-9]/g, "");

  if (digits.startsWith("82")) {
    return `0${digits.slice(2)}`;
  }

  return digits;
}

export function maskPhone(value) {
  const phone = normalizePhone(value);

  if (!phone) {
    return "";
  }

  if (phone.length === 11) {
    return `${phone.slice(0, 3)}-****-${phone.slice(-4)}`;
  }

  if (phone.length === 10) {
    return `${phone.slice(0, 3)}-***-${phone.slice(-4)}`;
  }

  return `${phone.slice(0, 2)}-****-${phone.slice(-2)}`;
}

// 문자 종류는 서버(messaging.js)가 바이트 수로 다시 판단하지만,
// 화면에 "단문/장문"을 미리 보여 주려고 같은 기준을 여기서도 계산합니다.
function byteLength(text) {
  let bytes = 0;

  for (const char of String(text ?? "")) {
    bytes += char.charCodeAt(0) > 127 ? 2 : 1;
  }

  return bytes;
}

export function alertSmsType(text) {
  return byteLength(text) > 90 ? "LMS" : "SMS";
}

function resolveKind(value) {
  const kind = String(value ?? "").toUpperCase();

  return ALERT_KINDS.includes(kind) ? kind : "ETC";
}

function resolveLevel(value, kind) {
  const level = String(value ?? "").toUpperCase();

  return ALERT_LEVELS.includes(level) ? level : KIND_DEFAULT_LEVEL[kind] || "INFO";
}

// 알림 문자 본문은 항상 서버가 만듭니다(화면은 재료만 보냅니다).
export function composeAlertText({
  kind = "ETC",
  level = "INFO",
  tableNumber = null,
  nickname = "",
  message = "",
  senderName = "",
} = {}) {
  const kindLabel = ALERT_KIND_LABELS[resolveKind(kind)] || ALERT_KIND_LABELS.ETC;
  const resolvedLevel = resolveLevel(level, resolveKind(kind));
  const tag =
    resolvedLevel === "CRITICAL"
      ? "[혼자야·긴급]"
      : resolvedLevel === "WARN"
        ? "[혼자야·주의]"
        : "[혼자야]";
  const where = tableNumber ? `${tableNumber}번 테이블 ` : "";
  const lines = [`${tag} ${where}${kindLabel}`];
  const trimmedNickname = String(nickname ?? "").trim();

  if (trimmedNickname) {
    lines.push(`닉네임: ${trimmedNickname}`);
  }

  const trimmedMessage = String(message ?? "").trim();

  if (trimmedMessage) {
    lines.push(trimmedMessage);
  }

  if (senderName) {
    lines.push(`- ${senderName}`);
  }

  return lines.join("\n");
}

function readTableNumber(value) {
  const raw = String(value ?? "").trim();

  if (!raw) {
    return null;
  }

  const number = Number.parseInt(raw.replace(/[^0-9]/g, ""), 10);

  if (!Number.isInteger(number) || number < TABLE_MIN || number > TABLE_MAX) {
    throw new HttpError(
      400,
      "HJ400",
      `테이블 번호는 ${TABLE_MIN}~${TABLE_MAX} 사이로 입력해 주세요.`
    );
  }

  return number;
}

function readRecipientIds(value) {
  const list = Array.isArray(value) ? value : [];
  const ids = [
    ...new Set(
      list
        .map((item) => String(item ?? "").trim())
        .filter((item) => item.length > 0)
    ),
  ];

  if (ids.length === 0) {
    throw new HttpError(400, "HJ400", "알림을 받을 직원을 한 명 이상 골라 주세요.");
  }

  if (ids.length > MAX_RECIPIENTS) {
    throw new HttpError(
      400,
      "HJ400",
      `한 번에 ${MAX_RECIPIENTS}명까지만 보낼 수 있어요.`
    );
  }

  return ids;
}

function readAlertDraft(body = {}) {
  const kind = resolveKind(body.kind);
  const level = resolveLevel(body.level, kind);
  const tableNumber = readTableNumber(body.tableNumber);
  const nickname = String(body.tableNickname ?? "")
    .trim()
    .slice(0, MAX_NICKNAME_LENGTH);
  const message = String(body.message ?? "")
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);

  if (message.length < 2) {
    throw new HttpError(400, "HJ400", "알림 내용을 2자 이상 적어 주세요.");
  }

  return {
    kind,
    level,
    tableNumber,
    nickname,
    message,
    recipientIds: readRecipientIds(body.recipientIds ?? body.employeeIds),
  };
}

export function alertMessagingStatus() {
  const readiness = messagingReadiness();

  return {
    provider: readiness.provider,
    dryRun: readiness.dryRun,
    credentialsReady: readiness.credentialsReady,
    missing: readiness.missing,
  };
}

// 발송 화면의 수신자 목록. 번호는 마스킹해서 내려 줍니다.
export async function listAlertRecipients() {
  const { rows } = await pool.query(
    `select e.id,
            e.name,
            e.login_id,
            e.role,
            e.title,
            e.phone,
            exists (
              select 1
                from public.staff_attendance a
               where a.employee_id = e.id
                 and a.clock_out_at is null
            ) as on_duty
       from public.employees e
      where e.is_active = true
      order by case e.role
                 when 'OWNER' then 0
                 when 'MANAGER' then 1
                 else 2
               end,
               e.name`
  );

  return rows.map((row) => {
    const phone = normalizePhone(row.phone);

    return {
      id: row.id,
      name: row.name || row.login_id,
      role: row.role || "STAFF",
      title: row.title || "",
      phoneMasked: maskPhone(phone),
      hasPhone: phone.length >= 9,
      onDuty: row.on_duty === true,
    };
  });
}

async function loadRecipients(ids) {
  const { rows } = await pool.query(
    `select id, name, login_id, phone
       from public.employees
      where is_active = true
        and id = any($1::text[])`,
    [ids]
  );

  const byId = new Map(rows.map((row) => [row.id, row]));

  return ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((row) => ({
      id: row.id,
      name: row.name || row.login_id,
      phone: normalizePhone(row.phone),
    }));
}

async function assertSendAllowed({ tableNumber, recipientCount }) {
  const recent = await pool.query(
    `select 1
       from public.staff_alerts
      where created_at > now() - make_interval(secs => $2)
        and table_number is not distinct from $1::int
      limit 1`,
    [tableNumber, COOLDOWN_SECONDS]
  );

  if (recent.rowCount > 0) {
    throw new HttpError(
      429,
      "HJ429",
      "방금 같은 테이블로 알림을 보냈어요. 1분 뒤에 다시 시도해 주세요."
    );
  }

  const daily = await pool.query(
    `select coalesce(sum(sent_count), 0)::int as sent
       from public.staff_alerts
      where (created_at at time zone 'Asia/Seoul')::date
            = (now() at time zone 'Asia/Seoul')::date`
  );

  const sentToday = daily.rows[0]?.sent ?? 0;

  if (sentToday + recipientCount > DAILY_LIMIT) {
    throw new HttpError(
      429,
      "HJ429",
      `오늘 보낼 수 있는 알림 문자(${DAILY_LIMIT}건)를 모두 썼어요. 내일 다시 시도해 주세요.`
    );
  }
}

export async function previewStaffAlert({ body = {}, employee = null } = {}) {
  const draft = readAlertDraft(body);
  const recipients = await loadRecipients(draft.recipientIds);
  const text = composeAlertText({ ...draft, senderName: employee?.name || "" });
  const missingPhone = recipients
    .filter((person) => !person.phone)
    .map((person) => person.name);

  return {
    text,
    smsType: alertSmsType(text),
    bytes: byteLength(text),
    recipientCount: recipients.length,
    sendableCount: recipients.length - missingPhone.length,
    missingPhone,
    messaging: alertMessagingStatus(),
  };
}

export async function sendStaffAlert({
  body = {},
  employee = null,
  ip = "",
  log = null,
} = {}) {
  const draft = readAlertDraft(body);
  const recipients = await loadRecipients(draft.recipientIds);

  if (recipients.length === 0) {
    throw new HttpError(
      400,
      "HJ400",
      "알림을 받을 수 있는 직원이 없어요. 직원 관리에서 재직 상태를 확인해 주세요."
    );
  }

  const messaging = alertMessagingStatus();

  if (messaging.provider === "none") {
    throw new HttpError(
      503,
      "HJ503",
      "발송 업체가 아직 연결되지 않았어요. 서버 환경변수를 확인해 주세요."
    );
  }

  await assertSendAllowed({
    tableNumber: draft.tableNumber,
    recipientCount: recipients.length,
  });

  const senderName = employee?.name || "";
  const text = composeAlertText({ ...draft, senderName });

  const { rows: alertRows } = await pool.query(
    `insert into public.staff_alerts
       (kind, level, table_number, table_nickname, message, sms_text,
        provider, dry_run, target_count, created_by, created_by_name)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning id`,
    [
      draft.kind,
      draft.level,
      draft.tableNumber,
      draft.nickname,
      draft.message,
      text,
      messaging.provider,
      messaging.dryRun,
      recipients.length,
      employee?.id || null,
      senderName,
    ]
  );

  const alertId = alertRows[0].id;

  for (const person of recipients) {
    let status = "SKIPPED";
    let error = "";
    let providerMessageId = "";
    let sentAt = null;

    if (!person.phone) {
      error = "연락처가 없어요";
    } else {
      try {
        // 한 명이 실패해도 나머지는 계속 보냅니다.
        const result = await sendOne({ to: person.phone, text });
        status = "SENT";
        providerMessageId = String(result?.id || "");
        sentAt = new Date();
      } catch (sendError) {
        status = "FAILED";
        error = String(sendError?.message || "발송에 실패했어요.").slice(0, 200);
      }
    }

    await pool.query(
      `insert into public.staff_alert_recipients
         (alert_id, employee_id, employee_name, phone, status, error,
          provider_message_id, sent_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        alertId,
        person.id,
        person.name,
        person.phone,
        status,
        error,
        providerMessageId,
        sentAt,
      ]
    );
  }

  const alert = await refreshAlertCounts(alertId);

  await writeAuditLog({
    employee,
    action: "ALERT_SEND",
    targetType: "staff_alert",
    targetId: alertId,
    detail: {
      kind: draft.kind,
      level: draft.level,
      tableNumber: draft.tableNumber,
      nickname: draft.nickname,
      recipientCount: recipients.length,
      sent: alert.sentCount,
      failed: alert.failedCount,
      skipped: alert.skippedCount,
      dryRun: messaging.dryRun,
    },
    ip,
    log,
  });

  return { alert, messaging };
}

// 발송/재발송 뒤 집계는 항상 수신자 행에서 다시 계산합니다(숫자 어긋남 방지).
async function refreshAlertCounts(alertId) {
  await pool.query(
    `update public.staff_alerts a
        set target_count = c.total,
            sent_count = c.sent,
            failed_count = c.failed,
            skipped_count = c.skipped
       from (
         select count(*)::int as total,
                count(*) filter (where status = 'SENT')::int as sent,
                count(*) filter (where status = 'FAILED')::int as failed,
                count(*) filter (where status = 'SKIPPED')::int as skipped
           from public.staff_alert_recipients
          where alert_id = $1
       ) c
      where a.id = $1`,
    [alertId]
  );

  return getStaffAlert(alertId);
}

function mapAlertRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    kindLabel: ALERT_KIND_LABELS[row.kind] || row.kind,
    level: row.level,
    levelLabel: ALERT_LEVEL_LABELS[row.level] || row.level,
    tableNumber: row.table_number ?? null,
    tableNickname: row.table_nickname || "",
    message: row.message || "",
    text: row.sms_text || "",
    provider: row.provider || "",
    dryRun: row.dry_run === true,
    targetCount: row.target_count ?? 0,
    sentCount: row.sent_count ?? 0,
    failedCount: row.failed_count ?? 0,
    skippedCount: row.skipped_count ?? 0,
    createdByName: row.created_by_name || "",
    createdAt: row.created_at,
    recipients: (Array.isArray(row.recipients) ? row.recipients : []).map(
      (item) => ({
        id: item.id,
        employeeId: item.employeeId || "",
        employeeName: item.employeeName || "",
        phone: maskPhone(item.phone),
        status: item.status || "PENDING",
        error: item.error || "",
        sentAt: item.sentAt || null,
      })
    ),
  };
}

export async function getStaffAlert(alertId) {
  const { rows } = await pool.query(
    `${ALERT_SELECT} where a.id = $1 group by a.id`,
    [alertId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "알림 기록을 찾을 수 없어요.");
  }

  return mapAlertRow(rows[0]);
}

export async function listStaffAlerts({ limit = 20, offset = 0 } = {}) {
  const safeLimit = Math.min(
    Math.max(Number.parseInt(String(limit), 10) || 20, 1),
    100
  );
  const safeOffset = Math.max(Number.parseInt(String(offset), 10) || 0, 0);

  const { rows } = await pool.query(
    `${ALERT_SELECT}
     group by a.id
     order by a.created_at desc
     limit $1 offset $2`,
    [safeLimit, safeOffset]
  );

  const count = await pool.query(
    `select count(*)::int as total from public.staff_alerts`
  );

  return {
    alerts: rows.map(mapAlertRow),
    total: count.rows[0]?.total ?? 0,
  };
}

// 실패·건너뜀 수신자에게만 다시 보냅니다. (연락처를 나중에 채운 경우도 여기서 살아납니다)
export async function retryStaffAlert({
  alertId,
  employee = null,
  ip = "",
  log = null,
} = {}) {
  const id = String(alertId ?? "").trim();

  if (!id) {
    throw new HttpError(400, "HJ400", "다시 보낼 알림을 찾을 수 없어요.");
  }

  const alertResult = await pool.query(
    `select id, sms_text from public.staff_alerts where id = $1`,
    [id]
  );

  if (alertResult.rows.length === 0) {
    throw new HttpError(404, "HJ404", "알림 기록을 찾을 수 없어요.");
  }

  const messaging = alertMessagingStatus();

  if (messaging.provider === "none") {
    throw new HttpError(
      503,
      "HJ503",
      "발송 업체가 아직 연결되지 않았어요. 서버 환경변수를 확인해 주세요."
    );
  }

  const { rows: targets } = await pool.query(
    `select r.id,
            r.phone,
            e.phone as live_phone,
            e.name as live_name,
            e.is_active
       from public.staff_alert_recipients r
       left join public.employees e on e.id = r.employee_id
      where r.alert_id = $1
        and r.status <> 'SENT'
      order by r.created_at`,
    [id]
  );

  if (targets.length === 0) {
    throw new HttpError(400, "HJ400", "다시 보낼 대상이 없어요. 모두 발송됐습니다.");
  }

  const text = alertResult.rows[0].sms_text || "";

  if (!text) {
    throw new HttpError(400, "HJ400", "알림 본문이 비어 있어 다시 보낼 수 없어요.");
  }

  for (const target of targets) {
    const phone = normalizePhone(
      target.is_active === false ? "" : target.live_phone || target.phone
    );

    if (!phone) {
      await pool.query(
        `update public.staff_alert_recipients
            set status = 'SKIPPED', error = '연락처가 없어요', provider_message_id = '', sent_at = null
          where id = $1`,
        [target.id]
      );
      continue;
    }

    try {
      const result = await sendOne({ to: phone, text });

      await pool.query(
        `update public.staff_alert_recipients
            set status = 'SENT', error = '', provider_message_id = $2, sent_at = now(), phone = $3
          where id = $1`,
        [target.id, String(result?.id || ""), phone]
      );
    } catch (sendError) {
      await pool.query(
        `update public.staff_alert_recipients
            set status = 'FAILED', error = $2
          where id = $1`,
        [
          target.id,
          String(sendError?.message || "발송에 실패했어요.").slice(0, 200),
        ]
      );
    }
  }

  const alert = await refreshAlertCounts(id);

  await writeAuditLog({
    employee,
    action: "ALERT_RETRY",
    targetType: "staff_alert",
    targetId: id,
    detail: {
      retried: targets.length,
      sent: alert.sentCount,
      failed: alert.failedCount,
      skipped: alert.skippedCount,
      dryRun: messaging.dryRun,
    },
    ip,
    log,
  });

  return { alert, messaging };
}
