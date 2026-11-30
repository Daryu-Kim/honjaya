<template>
  <div
    v-if="toastState.items.length"
    class="chat-toast-stack"
    aria-live="polite"
  >
    <div v-for="item in toastState.items" :key="item.id" class="chat-toast">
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
const POLL_MS = 15000;

export default {
  name: "ChatNotifyHost",
  setup() {
    const router = useRouter();
    const route = useRoute();

    const seen = new Map();
    let timer = null;
    let busy = false;

    const enabled = () =>
      Boolean(staffAuthState.employee) && hasPermission("chat.use");

    function handleServiceWorkerMessage(event) {
      if (event?.data?.type === "honjaya-open-chat" && event.data.url) {
        const url = new URL(event.data.url, window.location.origin);

        router.push(`${url.pathname}${url.search}`);
      }
    }

    async function poll() {
      if (!enabled() || busy || document.visibilityState === "hidden") {
        return;
      }

      busy = true;

      try {
        const snapshot = await fetchUnread();
        const currentRoom = String(route.query?.room || "");

        for (const room of snapshot.rooms || []) {
          const previous = seen.get(room.roomId);

          seen.set(room.roomId, room.lastMessageId);

          if (!previous || previous === room.lastMessageId) {
            continue;
          }

          if (room.unreadCount <= 0 || room.roomId === currentRoom) {
            continue;
          }

          const myId = staffAuthState.employee?.id || "";
          const mentioned = (room.lastMentions || []).includes(myId);

          if (room.notifyMode === "OFF" && !mentioned && !room.lastIsNotice) {
            continue;
          }

          pushToast({
            title: room.lastIsNotice
              ? `📌 ${room.name} 공지`
              : `${room.name} · ${room.lastSender || "새 메시지"}`,
            body:
              room.lastBody?.trim() ||
              messagePreview({ kind: room.lastKind, body: "" }) ||
              "새 메시지가 도착했어요.",
            roomId: room.roomId,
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

    onMounted(() => {
      if (!enabled()) {
        return;
      }

      void poll();
      timer = setInterval(poll, POLL_MS);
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
  width: min(340px, calc(100vw - 36px));
}

.chat-toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 12px 12px 14px;
  border-radius: 16px;
  background: #111827;
  color: #f9fafb;
  box-shadow: 0 16px 32px rgba(15, 23, 42, 0.28);
  animation: chat-toast-in 0.18s ease-out;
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
  font-size: 13px;
  font-weight: 700;
}

.chat-toast-body p {
  margin: 3px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #d1d5db;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.chat-toast-close {
  border: 0;
  background: none;
  color: #9ca3af;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}

@keyframes chat-toast-in {
  from {
    transform: translateY(8px);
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
