// P22 — 메신저 예약 발송 · 일정 리마인더 · 업로드 세션 정리.
//
//   앱이 꺼져 있어도 알림이 가야 하므로 30초마다 서버가 확인합니다.
//   (푸시는 service worker 가 받아서 표시합니다.)
import { dueEventReminders } from "./collab.js";
import { flushScheduledMessages } from "./chat.js";
import { sendToEmployees } from "./chatPush.js";
import { sweepUploadSessions } from "./chatFiles.js";

const TICK_MS = 30_000;
const SWEEP_EVERY = 20; // 20틱 = 10분

let timer = null;
let ticks = 0;
let running = false;

function timeLabel(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function tick(log) {
  if (running) {
    return;
  }

  running = true;

  try {
    const sent = await flushScheduledMessages(log);

    for (const item of sent) {
      if (item.recipients.length === 0) continue;

      await sendToEmployees(
        item.recipients,
        {
          title: `${item.message.senderName || "사내 메신저"} · 예약 메시지`,
          body: String(item.message.body || "").slice(0, 90) || "새 메시지가 도착했어요.",
          tag: `chat-${item.message.id}`,
          url: `/admin/chat?room=${item.roomId}`,
        },
        log
      );
    }

    const reminders = await dueEventReminders();

    for (const reminder of reminders) {
      if (reminder.employeeIds.length === 0) continue;

      await sendToEmployees(
        reminder.employeeIds,
        {
          title: `⏰ ${reminder.event.title}`,
          body: `${timeLabel(reminder.event.startsAt)} 일정이 곧 시작해요.${
            reminder.event.location ? ` (${reminder.event.location})` : ""
          }`,
          tag: `event-${reminder.event.id}`,
          url: "/admin/chat/calendar",
        },
        log
      );
    }
  } catch (error) {
    log?.warn?.(`[chat-scheduler] 처리 실패: ${error.message}`);
  } finally {
    running = false;
  }

  ticks += 1;

  if (ticks % SWEEP_EVERY === 0) {
    try {
      await sweepUploadSessions();
    } catch (error) {
      log?.warn?.(`[chat-scheduler] 업로드 정리 실패: ${error.message}`);
    }
  }
}

export function startChatScheduler(log = console) {
  if (timer) {
    return;
  }

  timer = setInterval(() => {
    void tick(log);
  }, TICK_MS);

  // 서버가 이 타이머 때문에 종료되지 않도록 합니다.
  timer.unref?.();

  log?.info?.("[chat-scheduler] 시작 (30초 주기)");
}

export function stopChatScheduler() {
  if (!timer) {
    return;
  }

  clearInterval(timer);
  timer = null;
}
