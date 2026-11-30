// P22 · 사내 메신저 웹 푸시.
//
//   * VAPID 키는 (1) 환경변수 → (2) secure-keys/vapid.json 파일 순서로 찾고,
//     둘 다 없으면 만들어서 파일에 저장합니다(재시작해도 구독이 살아 있게).
//   * 구독은 브라우저(기기)마다 1건입니다. endpoint 로 upsert 합니다.
//   * 404/410 은 "그 브라우저가 사라졌다"는 뜻이라 구독을 지웁니다.
//     그 밖의 실패는 fail_count 만 올립니다(일시 장애일 수 있음).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { pool } from "./db.js";
import { badRequest } from "./http/errors.js";

const VAPID_SUBJECT =
  String(process.env.VAPID_SUBJECT || "").trim() || "mailto:admin@honjaya-server.xyz";

function vapidFilePath() {
  const configured = String(process.env.CHAT_VAPID_FILE || "").trim();

  return path.resolve(
    configured || path.resolve(process.cwd(), "secure-keys", "vapid.json")
  );
}

let keysCache = null;
let webPushModule = undefined;

async function loadWebPush() {
  if (webPushModule !== undefined) {
    return webPushModule;
  }

  try {
    const mod = await import("web-push");

    webPushModule = mod.default || mod;
  } catch {
    webPushModule = null;
  }

  return webPushModule;
}

async function ensureKeys(log = console) {
  if (keysCache) {
    return keysCache;
  }

  const envPublic = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || "").trim();

  if (envPublic && envPrivate) {
    keysCache = { publicKey: envPublic, privateKey: envPrivate, source: "env" };

    return keysCache;
  }

  const file = vapidFilePath();

  try {
    const saved = JSON.parse(await readFile(file, "utf8"));

    if (saved?.publicKey && saved?.privateKey) {
      keysCache = { ...saved, source: "file" };

      return keysCache;
    }
  } catch {
    // 파일이 없으면 아래에서 새로 만듭니다.
  }

  const webpush = await loadWebPush();

  if (!webpush) {
    return null;
  }

  const generated = webpush.generateVAPIDKeys();

  keysCache = { ...generated, source: "generated" };

  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(keysCache, null, 2), { mode: 0o600 });
    log?.info?.(`[chat] 웹 푸시 VAPID 키를 새로 만들었습니다: ${file}`);
  } catch (error) {
    log?.warn?.(`[chat] VAPID 키 저장 실패(메모리에만 유지): ${error.message}`);
  }

  return keysCache;
}

async function ready(log) {
  const keys = await ensureKeys(log);
  const webpush = await loadWebPush();

  if (!keys || !webpush) {
    return null;
  }

  webpush.setVapidDetails(VAPID_SUBJECT, keys.publicKey, keys.privateKey);

  return webpush;
}

export async function publicConfig(log = console) {
  const keys = await ensureKeys(log);

  return {
    enabled: Boolean(keys),
    publicKey: keys?.publicKey || "",
    subject: VAPID_SUBJECT,
  };
}

export async function pushStatus(employee, log = console) {
  const keys = await ensureKeys(log);
  const subs = await pool.query(
    "select count(*) as total from public.chat_push_subscriptions where employee_id = $1",
    [employee.id]
  );
  const prefs = await pool.query(
    "select * from public.chat_push_prefs where employee_id = $1",
    [employee.id]
  );

  return {
    enabled: Boolean(keys),
    publicKey: keys?.publicKey || "",
    subscriptionCount: Number(subs.rows[0]?.total || 0),
    enabledByUser: prefs.rows[0]?.enabled ?? true,
    pushEnabled: prefs.rows[0]?.push_enabled ?? true,
  };
}

export async function savePrefs(employee, body = {}) {
  const { rows } = await pool.query(
    `insert into public.chat_push_prefs (employee_id, enabled, push_enabled)
     values ($1, $2, $3)
     on conflict (employee_id) do update
       set enabled = excluded.enabled,
           push_enabled = excluded.push_enabled,
           updated_at = now()
     returning *`,
    [
      employee.id,
      typeof body.enabled === "boolean" ? body.enabled : true,
      typeof body.pushEnabled === "boolean" ? body.pushEnabled : true,
    ]
  );

  return {
    enabledByUser: rows[0].enabled,
    pushEnabled: rows[0].push_enabled,
  };
}

export async function subscribe(employee, body = {}, userAgent = "") {
  const subscription = body.subscription || body;
  const endpoint = String(subscription?.endpoint || "").trim();
  const p256dh = String(subscription?.keys?.p256dh || "").trim();
  const auth = String(subscription?.keys?.auth || "").trim();

  if (!endpoint || !p256dh || !auth) {
    throw badRequest("알림 구독 정보가 올바르지 않아요. 다시 시도해 주세요.");
  }

  await pool.query(
    `insert into public.chat_push_subscriptions
       (employee_id, endpoint, p256dh, auth, user_agent)
     values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update
       set employee_id = excluded.employee_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           fail_count = 0,
           last_error = '',
           updated_at = now()`,
    [employee.id, endpoint, p256dh, auth, String(userAgent || "").slice(0, 300)]
  );

  await savePrefs(employee, { enabled: true, pushEnabled: true });

  const count = await pool.query(
    "select count(*) as total from public.chat_push_subscriptions where employee_id = $1",
    [employee.id]
  );

  return { subscriptionCount: Number(count.rows[0]?.total || 0) };
}

export async function unsubscribe(employee, endpoint) {
  const target = String(endpoint || "").trim();

  if (target) {
    await pool.query(
      "delete from public.chat_push_subscriptions where employee_id = $1 and endpoint = $2",
      [employee.id, target]
    );
  } else {
    await pool.query("delete from public.chat_push_subscriptions where employee_id = $1", [
      employee.id,
    ]);
  }

  const count = await pool.query(
    "select count(*) as total from public.chat_push_subscriptions where employee_id = $1",
    [employee.id]
  );

  return { subscriptionCount: Number(count.rows[0]?.total || 0) };
}

/**
 * 직원 여러 명에게 푸시를 보냅니다.
 * payload: { title, body, roomId, tag, url }
 */
export async function sendToEmployees(employeeIds, payload, log = console) {
  const ids = [...new Set((employeeIds || []).filter(Boolean))];

  if (ids.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const webpush = await ready(log);

  if (!webpush) {
    return { sent: 0, failed: 0, removed: 0, disabled: true };
  }

  const { rows } = await pool.query(
    `select * from public.chat_push_subscriptions where employee_id = any($1::text[])`,
    [ids]
  );

  const body = JSON.stringify({
    title: String(payload.title || "혼자야").slice(0, 80),
    body: String(payload.body || "").slice(0, 200),
    roomId: payload.roomId || null,
    tag: payload.tag || "honjaya-chat",
    url: payload.url || "/admin/chat",
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;

  for (const row of rows) {
    try {
      await webpush.sendNotification(
        {
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth },
        },
        body,
        { TTL: 60 * 60 }
      );

      sent += 1;
    } catch (error) {
      const status = Number(error?.statusCode || 0);

      if (status === 404 || status === 410) {
        await pool.query("delete from public.chat_push_subscriptions where id = $1", [row.id]);
        removed += 1;
        continue;
      }

      failed += 1;

      await pool.query(
        `update public.chat_push_subscriptions
            set fail_count = fail_count + 1, last_error = $2, updated_at = now()
          where id = $1`,
        [row.id, String(error?.message || "").slice(0, 300)]
      );
    }
  }

  return { sent, failed, removed };
}

export async function sendTest(employee, log = console) {
  const result = await sendToEmployees(
    [employee.id],
    {
      title: "혼자야 사내 메신저",
      body: "알림이 정상적으로 도착했어요. 이제 새 메시지를 놓치지 않습니다.",
      tag: "honjaya-chat-test",
      url: "/admin/chat",
    },
    log
  );

  return result;
}
