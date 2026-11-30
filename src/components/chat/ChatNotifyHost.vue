<template>
  <div
    v-if="toastState.items.length"
    class="chat-toast-stack"
    aria-live="polite"
  >
    <div
      v-for="item in toastState.items"
      :key="item.id"
      class="chat-toast"
      :class="`tone-${item.tone}`"
    >
      <span class="chat-toast-avatar" aria-hidden="true">{{
        item.avatar || "💬"
      }}</span>
      <button type="button" class="chat-toast-body" @click="openItem(item)">
        <strong>{{ item.title }}</strong>
        <p>{{ item.body }}</p>
      </button>
      <button
        type="button"
        class="chat-toast-close"
        aria-label="알림 닫기"
        @click="dismissToast(item.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>

<script>
import { onBeforeUnmount, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";

import { fetchUnread, messagePreview } from "@/lib/chat.js";
import { staffAuthState, hasPermission } from "@/lib/staffAuth.js";
import { dismissToast, pushToast, toastState } from "@/lib/toast.js";

// 앱이 열려 있을 때 새 메시지를 카카오톡처럼 띄웁니다.
// (앱이 꺼져 있으면 public/push-sw.js 의 Web Push 가 알립니다.)
const POLL_MS = 4000;
// 앱을 다시 열었을 때 너무 오래된 메시지는 알리지 않습니다.
const STALE_MS = 15 * 60 * 1000;

export default {
  name: "ChatNotifyHost",
  setup() {
    const router = useRouter();
    const route = useRoute();

    const seen = new Map();
    let timer = null;
    let busy = false;

    // 직원 세션이 늦게 복원돼도 폴링이 살아 있도록 매 주기마다 확인합니다.
    const enabled = () =>
      Boolean(staffAuthState.employee) && hasPermission("chat.use");

    function handleServiceWorkerMessage(event) {
      if (event?.data?.type === "honjaya-open-chat" && event.data.url) {
        const url = new URL(event.data.url, window.location.origin);

        router.push(`${url.pathname}${url.search}`);
      }
    }

    function previewText(room) {
      const text =
        room.lastBody?.trim() ||
        messagePreview({ kind: room.lastKind, body: "" }) ||
        "새 메시지가 도착했어요.";

      if (room.lastIsNotice) {
        return text;
      }

      // 단체방은 보낸 사람을 앞에 붙여 누가 말했는지 알 수 있게 합니다.
      if (room.lastSender && room.lastSender !== room.name) {
        return `${room.lastSender}: ${text}`;
      }

      return text;
    }

    function avatarOf(room) {
      if (room.lastIsNotice) {
        return "📌";
      }

      const name = String(room.name || "").trim();

      return name ? name.slice(0, 1) : "💬";
    }

    async function poll() {
      if (!enabled() || busy) {
        return;
      }

      // 앱이 화면에 없을 때는 Web Push 가 알리므로 in-app 토스트는 쉬고,
      // 돌아왔을 때 visibilitychange 가 즉시 한 번 확인합니다.
      if (document.visibilityState === "hidden") {
        return;
      }

      busy = true;

      try {
        const snapshot = await fetchUnread();
        const myId = staffAuthState.employee?.id || "";
        const currentRoom = String(route.query?.room || "");
        const now = Date.now();
        const fresh = [];

        for (const room of snapshot.rooms || []) {
          const previous = seen.get(room.roomId);

          seen.set(room.roomId, room.lastMessageId);

          if (!previous || previous === room.lastMessageId) {
            continue;
          }

          // 내가 보낸 메시지는 알리지 않습니다.
          if (room.lastSenderId && room.lastSenderId === myId) {
            continue;
          }

          if (room.roomId === currentRoom) {
            continue;
          }

          const sentAt = room.lastCreatedAt
            ? new Date(room.lastCreatedAt).getTime()
            : 0;

          if (sentAt && now - sentAt > STALE_MS) {
            continue;
          }

          const mentioned = (room.lastMentions || []).includes(myId);
          const forced = mentioned || room.lastIsNotice;

          if (!forced && room.notifyMode && room.notifyMode !== "ALL") {
            continue;
          }

          fresh.push({
            roomId: room.roomId,
            sentAt,
            title: room.lastIsNotice ? `📌 ${room.name} 공지` : room.name,
            body: previewText(room),
            avatar: avatarOf(room),
            tone: room.lastIsNotice ? "notice" : "chat",
          });
        }

        // 오래된 것부터 쌓아 최신 메시지가 위에 보이게 합니다.
        fresh.sort((a, b) => a.sentAt - b.sentAt);

        for (const item of fresh) {
          pushToast({
            title: item.title,
            body: item.body,
            roomId: item.roomId,
            avatar: item.avatar,
            tone: item.tone,
          });
        }
      } catch {
        // 알림 확인은 조용히 넘어갑니다(다음 주기에 다시 시도).
      } finally {
        busy = false;
      }
    }

    function openItem(item) {
      dismissToast(item.id);

      if (item.roomId) {
        router.push({ path: "/admin/chat", query: { room: item.roomId } });
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible") {
        void poll();
      }
    }

    onMounted(() => {
      void poll();
      timer = setInterval(poll, POLL_MS);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("focus", onVisible);
      navigator.serviceWorker?.addEventListener(
        "message",
        handleServiceWorkerMessage
      );
    });

    onBeforeUnmount(() => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }

      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      navigator.serviceWorker?.removeEventListener(
        "message",
        handleServiceWorkerMessage
      );
    });

    return { toastState, dismissToast, openItem };
  },
};
</script>

<style scoped>
.chat-toast-stack {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2600;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(360px, calc(100vw - 36px));
  pointer-events: none;
}

.chat-toast {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 18px;
  background: #ffffff;
  color: #111827;
  border: 1px solid rgba(17, 24, 39, 0.08);
  box-shadow: 0 14px 30px rgba(15, 23, 42, 0.22);
  animation: chat-toast-in 0.18s ease-out;
  pointer-events: auto;
}

.chat-toast.tone-notice {
  background: #fffbeb;
  border-color: rgba(180, 83, 9, 0.28);
}

.chat-toast-avatar {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
  background: linear-gradient(145deg, #4a2b52, #120b16);
}

.chat-toast.tone-notice .chat-toast-avatar {
  background: linear-gradient(145deg, #f59e0b, #b45309);
}

.chat-toast-body {
  flex: 1;
  min-width: 0;
  border: 0;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
  padding: 0;
}

.chat-toast-body strong {
  display: block;
  font-size: 13.5px;
  font-weight: 700;
  color: #111827;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-toast-body p {
  margin: 3px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #4b5563;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.chat-toast-close {
  flex: none;
  border: 0;
  background: none;
  color: #9ca3af;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 8px;
}

.chat-toast-close:hover {
  color: #4b5563;
  background: rgba(17, 24, 39, 0.06);
}

@keyframes chat-toast-in {
  from {
    transform: translateY(10px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@media (max-width: 640px) {
  .chat-toast-stack {
    right: 12px;
    left: 12px;
    bottom: 12px;
    width: auto;
  }
}
</style>
