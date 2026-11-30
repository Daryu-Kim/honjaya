<template>
  <aside class="side-panel">
    <header class="side-head">
      <div>
        <p class="eyebrow">ROOM</p>
        <h3>대화방 정보</h3>
      </div>
      <button
        type="button"
        class="close-button"
        title="닫기"
        @click="$emit('close')"
      >
        ✕
      </button>
    </header>

    <div class="side-scroll">
      <p v-if="errorMessage" class="side-error">{{ errorMessage }}</p>

      <section class="side-section">
        <p class="section-title">알림 설정</p>
        <div class="notify-options">
          <button
            v-for="mode in NOTIFY_MODES"
            :key="mode.value"
            type="button"
            class="notify-option"
            :class="{ active: notifyMode === mode.value }"
            @click="changeNotify(mode.value)"
          >
            {{ mode.label }}
          </button>
        </div>

        <label class="pin-toggle">
          <input type="checkbox" :checked="isPinned" @change="togglePin" />
          <span>대화방 상단 고정</span>
        </label>
      </section>

      <div class="side-tabs">
        <button
          type="button"
          class="side-tab"
          :class="{ active: section === 'drawer' }"
          @click="section = 'drawer'"
        >
          서랍
        </button>
        <button
          type="button"
          class="side-tab"
          :class="{ active: section === 'board' }"
          @click="loadBoard"
        >
          톡보드
        </button>
      </div>

      <template v-if="section === 'drawer'">
        <div class="kind-tabs">
          <button
            v-for="tab in DRAWER_TABS"
            :key="tab.value"
            type="button"
            class="kind-tab"
            :class="{ active: drawerKind === tab.value }"
            @click="selectKind(tab.value)"
          >
            {{ tab.label }}
          </button>
        </div>

        <p v-if="loading" class="side-empty">불러오는 중…</p>

        <template v-else-if="drawerKind === 'IMAGE'">
          <div v-if="items.length" class="image-grid">
            <a
              v-for="item in items"
              :key="item.storageName"
              :href="fileUrl(item.storageName)"
              target="_blank"
              rel="noopener"
            >
              <img
                :src="fileUrl(item.storageName)"
                :alt="item.fileName || '사진'"
              />
            </a>
          </div>
          <p v-else class="side-empty">사진이 없어요.</p>
        </template>

        <template v-else-if="drawerKind === 'VIDEO' || drawerKind === 'AUDIO'">
          <ul v-if="items.length" class="media-list">
            <li v-for="item in items" :key="item.storageName">
              <a
                :href="fileUrl(item.storageName)"
                target="_blank"
                rel="noopener"
              >
                <span class="media-icon">{{
                  drawerKind === "VIDEO" ? "🎬" : "🎧"
                }}</span>
                <span class="media-meta">
                  <strong>{{ item.fileName || item.kind }}</strong>
                  <small
                    >{{ item.senderName }} ·
                    {{ formatRelative(item.createdAt) }}</small
                  >
                </span>
              </a>
            </li>
          </ul>
          <p v-else class="side-empty">아직 없어요.</p>
        </template>

        <template v-else-if="drawerKind === 'FILE'">
          <ul v-if="items.length" class="media-list">
            <li v-for="item in items" :key="item.storageName">
              <a
                :href="fileUrl(item.storageName)"
                target="_blank"
                rel="noopener"
              >
                <span class="media-icon">📄</span>
                <span class="media-meta">
                  <strong>{{ item.fileName }}</strong>
                  <small
                    >{{ formatBytes(item.bytes) }} ·
                    {{ formatRelative(item.createdAt) }}</small
                  >
                </span>
              </a>
            </li>
          </ul>
          <p v-else class="side-empty">파일이 없어요.</p>
        </template>

        <template v-else>
          <ul v-if="links.length" class="media-list">
            <li v-for="link in links" :key="link.url">
              <a :href="link.url" target="_blank" rel="noopener">
                <span class="media-icon">🔗</span>
                <span class="media-meta">
                  <strong>{{ link.url }}</strong>
                  <small
                    >{{ link.senderName }} ·
                    {{ formatRelative(link.createdAt) }}</small
                  >
                </span>
              </a>
            </li>
          </ul>
          <p v-else class="side-empty">공유된 링크가 없어요.</p>
        </template>
      </template>

      <template v-else>
        <p v-if="boardLoading" class="side-empty">불러오는 중…</p>

        <template v-else>
          <section class="board-block">
            <p class="section-title">공지 {{ board.notices.length }}건</p>
            <p v-if="board.notices.length === 0" class="side-empty">
              등록된 공지가 없어요.
            </p>
            <ul v-else class="board-list">
              <li v-for="notice in board.notices" :key="notice.id">
                <strong>{{ notice.senderName }}</strong>
                <p>{{ notice.body || "(첨부파일)" }}</p>
                <small>{{ formatRelative(notice.createdAt) }}</small>
              </li>
            </ul>
          </section>

          <section class="board-block">
            <p class="section-title">고정 메시지 {{ board.pins.length }}건</p>
            <p v-if="board.pins.length === 0" class="side-empty">
              고정한 메시지가 없어요.
            </p>
            <ul v-else class="board-list">
              <li v-for="pin in board.pins" :key="pin.id">
                <strong>{{ pin.senderName }}</strong>
                <p>{{ pin.body || "(첨부파일)" }}</p>
                <small>{{
                  formatRelative(pin.pinnedAt || pin.createdAt)
                }}</small>
              </li>
            </ul>
          </section>

          <section class="board-block">
            <p class="section-title">
              다가오는 일정 {{ board.events.length }}건
            </p>
            <p v-if="board.events.length === 0" class="side-empty">
              예정된 일정이 없어요.
            </p>
            <ul v-else class="board-list">
              <li v-for="event in board.events" :key="event.id">
                <strong>{{ event.title }}</strong>
                <p>{{ formatEventWhen(event) }}</p>
                <small v-if="event.location">{{ event.location }}</small>
              </li>
            </ul>
            <router-link to="/admin/chat/calendar" class="board-link"
              >팀 캘린더 열기 →</router-link
            >
          </section>

          <section class="board-block">
            <p class="section-title">열린 할 일 {{ board.todos.length }}건</p>
            <p v-if="board.todos.length === 0" class="side-empty">
              할 일이 없어요.
            </p>
            <ul v-else class="board-list">
              <li v-for="todo in board.todos" :key="todo.id">
                <strong>{{ todo.title }}</strong>
                <p>
                  {{ todo.assigneeName || "담당자 미지정"
                  }}<template v-if="todo.dueDate">
                    · {{ todo.dueDate }}</template
                  >
                </p>
              </li>
            </ul>
            <router-link to="/admin/chat/todos" class="board-link"
              >할 일 전체 보기 →</router-link
            >
          </section>
        </template>
      </template>
    </div>
  </aside>
</template>

<script>
import { onMounted, reactive, ref, watch } from "vue";

import {
  DRAWER_TABS,
  NOTIFY_MODES,
  fetchDrawer,
  fetchMessages,
  fetchTalkBoard,
  fileUrl,
  formatBytes,
  formatRelative,
  pinRoom,
  setNotifyMode,
} from "@/lib/chat.js";

const LINK_PATTERN = /https?:\/\/[^\s<>"']+/g;

export default {
  name: "ChatSidePanel",
  props: {
    roomId: { type: String, default: "" },
    notifyMode: { type: String, default: "ALL" },
    isPinned: { type: Boolean, default: false },
  },
  emits: ["close", "updated"],
  setup(props, { emit }) {
    const section = ref("drawer");
    const drawerKind = ref("IMAGE");
    const items = ref([]);
    const links = ref([]);
    const loading = ref(false);
    const boardLoading = ref(false);
    const errorMessage = ref("");
    const board = reactive({
      notices: [],
      pins: [],
      events: [],
      todos: [],
      files: [],
    });

    async function loadDrawer() {
      if (!props.roomId) return;

      loading.value = true;
      errorMessage.value = "";

      try {
        if (drawerKind.value === "LINK") {
          await loadLinks();
        } else {
          const result = await fetchDrawer(props.roomId, drawerKind.value);

          items.value = result?.items || [];
        }
      } catch (error) {
        errorMessage.value = error?.message || "서랍을 불러오지 못했어요.";
        items.value = [];
      } finally {
        loading.value = false;
      }
    }

    async function loadLinks() {
      const result = await fetchMessages(props.roomId, { limit: 100 });
      const found = [];

      for (const message of result?.messages || []) {
        const matches = String(message.body || "").match(LINK_PATTERN) || [];

        for (const url of matches) {
          if (!found.some((entry) => entry.url === url)) {
            found.push({
              url,
              senderName: message.senderName,
              createdAt: message.createdAt,
            });
          }
        }
      }

      links.value = found.slice(0, 60);
    }

    async function loadBoard() {
      section.value = "board";

      if (!props.roomId) return;

      boardLoading.value = true;

      try {
        const result = await fetchTalkBoard(props.roomId);

        board.notices = result?.notices || [];
        board.pins = result?.pins || [];
        board.events = result?.events || [];
        board.todos = result?.todos || [];
        board.files = result?.files || [];
      } catch (error) {
        errorMessage.value = error?.message || "톡보드를 불러오지 못했어요.";
      } finally {
        boardLoading.value = false;
      }
    }

    function selectKind(kind) {
      drawerKind.value = kind;
      loadDrawer();
    }

    async function changeNotify(mode) {
      try {
        await setNotifyMode(props.roomId, mode);
        emit("updated");
      } catch (error) {
        errorMessage.value = error?.message || "알림 설정을 바꾸지 못했어요.";
      }
    }

    async function togglePin() {
      try {
        await pinRoom(props.roomId, !props.isPinned);
        emit("updated");
      } catch (error) {
        errorMessage.value = error?.message || "고정 설정을 바꾸지 못했어요.";
      }
    }

    function formatEventWhen(event) {
      const start = new Date(event.startsAt);

      if (Number.isNaN(start.getTime())) return "";

      const pad = (value) => String(value).padStart(2, "0");

      return `${start.getMonth() + 1}월 ${start.getDate()}일 ${pad(
        start.getHours()
      )}:${pad(start.getMinutes())}`;
    }

    watch(
      () => props.roomId,
      () => {
        items.value = [];
        links.value = [];
        loadDrawer();
      }
    );

    onMounted(loadDrawer);

    return {
      DRAWER_TABS,
      NOTIFY_MODES,
      section,
      drawerKind,
      items,
      links,
      loading,
      boardLoading,
      board,
      errorMessage,
      selectKind,
      loadBoard,
      changeNotify,
      togglePin,
      formatEventWhen,
      fileUrl,
      formatBytes,
      formatRelative,
    };
  },
};
</script>

<style scoped>
.side-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  width: 280px;
  flex: none;
  border-left: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
}

.side-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 14px 14px 8px;
}

.eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.45);
}

.side-head h3 {
  margin: 0;
  font-size: 15px;
  color: #f8fafc;
}

.close-button {
  border: 0;
  background: none;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
}

.side-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 14px 16px;
}

.side-section {
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.section-title {
  margin: 12px 0 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);
}

.notify-options {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.notify-option {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  padding: 6px 8px;
  background: rgba(255, 255, 255, 0.04);
  text-align: left;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
}

.notify-option.active {
  border-color: #fbbf24;
  background: rgba(246, 198, 106, 0.2);
  font-weight: 700;
}

.pin-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.side-tabs {
  display: flex;
  gap: 4px;
  margin: 10px 0;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 3px;
}

.side-tab {
  flex: 1;
  border: 0;
  border-radius: 8px;
  padding: 6px;
  background: none;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
  cursor: pointer;
}

.side-tab.active {
  background: rgba(255, 255, 255, 0.18);
  font-weight: 700;
  color: #f8fafc;
}

.kind-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 8px;
}

.kind-tab {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 999px;
  padding: 3px 9px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.72);
  cursor: pointer;
}

.kind-tab.active {
  border-color: rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.14);
  color: #fee500;
}

.image-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.image-grid img {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  border-radius: 6px;
}

.media-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.media-list a {
  display: flex;
  gap: 8px;
  align-items: center;
  border-radius: 8px;
  padding: 6px;
  background: rgba(255, 255, 255, 0.06);
  text-decoration: none;
  color: #f8fafc;
}

.media-icon {
  font-size: 16px;
}

.media-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.media-meta strong {
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 190px;
}

.media-meta small {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.6);
}

.side-empty {
  margin: 8px 0;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.45);
}

.side-error {
  margin: 8px 0;
  border-radius: 8px;
  padding: 6px 8px;
  background: rgba(248, 113, 113, 0.16);
  color: #fca5a5;
  font-size: 11.5px;
}

.board-block {
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 8px;
}

.board-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.board-list li {
  border-radius: 8px;
  padding: 7px 8px;
  background: rgba(255, 255, 255, 0.06);
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.85);
}

.board-list strong {
  display: block;
  font-size: 11.5px;
  color: #f8fafc;
}

.board-list p {
  margin: 2px 0;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.board-list small {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.45);
}

.board-link {
  display: inline-block;
  margin-top: 6px;
  font-size: 11.5px;
  color: #93c5fd;
  text-decoration: none;
}

@media (max-width: 1100px) {
  .side-panel {
    width: 240px;
  }
}

@media (max-width: 860px) {
  .side-panel {
    position: fixed;
    inset: 0 0 0 auto;
    width: min(88vw, 320px);
    z-index: 40;
    background: #101a2c;
    box-shadow: -8px 0 24px rgba(0, 0, 0, 0.45);
  }
}
</style>
