<template>
  <aside class="room-panel" :class="{ 'is-mobile-hidden': hideOnMobile }">
    <header class="room-panel-head">
      <div>
        <p class="eyebrow">MESSENGER</p>
        <h2>사내 메신저</h2>
      </div>

      <button
        v-if="canCreate"
        type="button"
        class="new-room-button"
        title="새 대화방"
        @click="$emit('create')"
      >
        + 새 대화
      </button>
    </header>

    <label class="room-search">
      <input
        :value="keyword"
        type="search"
        placeholder="대화방·메시지 검색"
        @input="$emit('update:keyword', $event.target.value)"
        @keyup.enter="$emit('search')"
      />
    </label>

    <p v-if="totalUnread > 0" class="unread-summary">
      안 읽은 메시지 {{ totalUnread }}개
    </p>

    <div class="room-scroll">
      <p v-if="rooms.length === 0" class="room-empty">
        아직 대화방이 없어요.
        <template v-if="canCreate">
          위의 “+ 새 대화”로 방을 만들어 주세요.</template
        >
      </p>

      <button
        v-for="room in rooms"
        :key="room.id"
        type="button"
        class="room-item"
        :class="{ active: room.id === activeRoomId }"
        @click="$emit('select', room.id)"
      >
        <span class="room-avatar" aria-hidden="true">{{
          initialOf(room)
        }}</span>

        <span class="room-main">
          <span class="room-top">
            <strong>
              <span v-if="room.isPinned" class="pin-mark" aria-hidden="true"
                >📌</span
              >
              {{ room.name }}
            </strong>
            <span class="room-time">{{
              room.lastMessageAt ? formatRelative(room.lastMessageAt) : ""
            }}</span>
          </span>
          <span class="room-bottom">
            <span class="room-preview">
              {{
                room.lastMessage
                  ? messagePreview(room.lastMessage)
                  : "대화를 시작해 보세요"
              }}
            </span>
            <span v-if="room.unreadCount > 0" class="unread-badge">{{
              room.unreadCount > 99 ? "99+" : room.unreadCount
            }}</span>
            <span v-else-if="room.notifyMode === 'OFF'" class="muted-mark"
              >알림 끔</span
            >
          </span>
        </span>
      </button>
    </div>
  </aside>
</template>

<script>
import { computed } from "vue";

import { formatRelative, messagePreview } from "@/lib/chat.js";

export default {
  name: "ChatRoomList",
  props: {
    rooms: { type: Array, default: () => [] },
    activeRoomId: { type: String, default: "" },
    keyword: { type: String, default: "" },
    canCreate: { type: Boolean, default: false },
    hideOnMobile: { type: Boolean, default: false },
  },
  emits: ["select", "create", "search", "update:keyword"],
  setup(props) {
    const totalUnread = computed(() =>
      props.rooms.reduce((sum, room) => sum + (room.unreadCount || 0), 0)
    );

    function initialOf(room) {
      const name = String(room.name || "?").trim();

      return name.slice(0, 1).toUpperCase();
    }

    return { totalUnread, initialOf, formatRelative, messagePreview };
  },
};
</script>

<style scoped>
.room-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
}

.room-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 16px 10px;
}

.eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.45);
}

.room-panel-head h2 {
  margin: 0;
  font-size: 17px;
  color: #f8fafc;
}

.new-room-button {
  border: 0;
  border-radius: 999px;
  padding: 7px 12px;
  background: #fee500;
  color: #3f3f1f;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.room-search {
  padding: 0 16px 10px;
}

.room-search input {
  width: 100%;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 13px;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
}

.room-search input::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.unread-summary {
  margin: 0 16px 8px;
  font-size: 11.5px;
  color: #fcd34d;
}

.room-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 8px 12px;
}

.room-empty {
  margin: 24px 12px;
  font-size: 12.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.6);
  text-align: center;
}

.room-item {
  display: flex;
  gap: 10px;
  width: 100%;
  border: 0;
  border-radius: 12px;
  padding: 10px;
  background: none;
  text-align: left;
  cursor: pointer;
}

.room-item:hover {
  background: rgba(255, 255, 255, 0.08);
}

.room-item.active {
  background: rgba(246, 198, 106, 0.2);
}

.room-avatar {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  color: #fee500;
  display: grid;
  place-items: center;
  font-weight: 700;
  font-size: 14px;
}

.room-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.room-top,
.room-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.room-top strong {
  font-size: 13px;
  color: #f8fafc;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pin-mark {
  font-size: 10px;
}

.room-time {
  flex: none;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.room-preview {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.unread-badge {
  flex: none;
  min-width: 18px;
  padding: 1px 5px;
  border-radius: 999px;
  background: #ef4444;
  color: #fff;
  font-size: 10.5px;
  font-weight: 700;
  text-align: center;
}

.muted-mark {
  flex: none;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.45);
}

@media (max-width: 860px) {
  .room-panel {
    border-right: 0;
  }

  .room-panel.is-mobile-hidden {
    display: none;
  }
}
</style>
