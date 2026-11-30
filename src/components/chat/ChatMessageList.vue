<template>
  <div ref="scrollEl" class="message-scroll" @scroll="onScroll">
    <button
      v-if="hasMore"
      type="button"
      class="load-more"
      :disabled="loadingMore"
      @click="$emit('load-more')"
    >
      {{ loadingMore ? "불러오는 중…" : "이전 메시지 더 보기" }}
    </button>

    <template v-for="group in groups" :key="group.key">
      <p class="day-divider">
        <span>{{ group.label }}</span>
      </p>

      <article
        v-for="message in group.messages"
        :key="message.id"
        class="message-row"
        :class="{ mine: message.senderId === myId, selectable: selectMode }"
        :data-message-id="message.id"
      >
        <label v-if="selectMode" class="message-check">
          <input
            type="checkbox"
            :checked="selectedIds.includes(message.id)"
            @change="$emit('toggle-select', message.id)"
          />
        </label>

        <div class="message-body">
          <p
            v-if="message.senderId !== myId && message.kind !== 'SYSTEM'"
            class="sender"
          >
            {{ message.senderName }}
          </p>

          <div v-if="message.isNotice" class="notice-mark">📌 공지</div>

          <div class="bubble" :class="bubbleClass(message)">
            <p v-if="message.isDeleted" class="deleted">삭제된 메시지예요.</p>

            <template v-else>
              <p
                v-if="message.body"
                class="text"
                v-html="renderBody(message)"
              ></p>

              <div v-if="attachmentsOf(message).length" class="attachments">
                <template
                  v-for="file in attachmentsOf(message)"
                  :key="file.storageName"
                >
                  <a
                    v-if="file.kind === 'IMAGE'"
                    class="attachment-image"
                    :href="fileUrl(file.storageName)"
                    target="_blank"
                    rel="noopener"
                  >
                    <img
                      :src="fileUrl(file.storageName)"
                      :alt="file.fileName || '사진'"
                    />
                  </a>

                  <video
                    v-else-if="file.kind === 'VIDEO'"
                    class="attachment-video"
                    :src="fileUrl(file.storageName)"
                    controls
                    playsinline
                    preload="metadata"
                  ></video>

                  <audio
                    v-else-if="file.kind === 'AUDIO'"
                    class="attachment-audio"
                    :src="fileUrl(file.storageName)"
                    controls
                    preload="metadata"
                  ></audio>

                  <a
                    v-else
                    class="attachment-file"
                    :href="fileUrl(file.storageName)"
                    target="_blank"
                    rel="noopener"
                  >
                    <span class="file-icon" aria-hidden="true">📄</span>
                    <span class="file-meta">
                      <strong>{{ file.fileName || "첨부파일" }}</strong>
                      <small>{{ formatBytes(file.bytes) }}</small>
                    </span>
                  </a>
                </template>
              </div>
            </template>
          </div>

          <div class="message-foot">
            <span class="time">{{ formatTime(message.createdAt) }}</span>

            <div
              v-if="!selectMode && !message.isDeleted"
              class="message-actions"
            >
              <button type="button" @click="$emit('pin', message)">고정</button>
              <button
                v-if="canNotice && message.senderId === myId"
                type="button"
                @click="$emit('notice', message)"
              >
                공지
              </button>
              <button
                v-if="message.senderId === myId || canManage"
                type="button"
                @click="$emit('delete', message)"
              >
                삭제
              </button>
            </div>
          </div>
        </div>
      </article>
    </template>

    <p v-if="messages.length === 0" class="message-empty">
      첫 메시지를 보내 대화를 시작해 보세요.
    </p>
  </div>
</template>

<script>
import { computed, ref } from "vue";

import {
  dayKeyOf,
  fileUrl,
  formatBytes,
  formatDayLabel,
  formatTime,
} from "@/lib/chat.js";

export default {
  name: "ChatMessageList",
  props: {
    messages: { type: Array, default: () => [] },
    myId: { type: String, default: "" },
    canNotice: { type: Boolean, default: false },
    canManage: { type: Boolean, default: false },
    hasMore: { type: Boolean, default: false },
    loadingMore: { type: Boolean, default: false },
    selectMode: { type: Boolean, default: false },
    selectedIds: { type: Array, default: () => [] },
  },
  emits: [
    "load-more",
    "delete",
    "pin",
    "notice",
    "toggle-select",
    "scroll-near-top",
  ],
  setup(props, { emit }) {
    const scrollEl = ref(null);

    const groups = computed(() => {
      const output = [];

      for (const message of props.messages) {
        const key = dayKeyOf(message.createdAt);
        const last = output[output.length - 1];

        if (last && last.key === key) {
          last.messages.push(message);
        } else {
          output.push({
            key,
            label: formatDayLabel(message.createdAt),
            messages: [message],
          });
        }
      }

      return output;
    });

    function onScroll(event) {
      if (event.target.scrollTop <= 8) {
        emit("scroll-near-top");
      }
    }

    function attachmentsOf(message) {
      return (message.attachments || []).filter((file) => file.storageName);
    }

    function bubbleClass(message) {
      return {
        mine: message.senderId === props.myId,
        system: message.kind === "SYSTEM",
        notice: message.isNotice,
      };
    }

    function escapeHtml(value) {
      return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    // 본문은 항상 escape 한 뒤 줄바꿈·링크·멘션만 살립니다(XSS 방지).
    function renderBody(message) {
      const text = escapeHtml(message.body || "")
        .replace(
          /(https?:\/\/[^\s<]+)/g,
          '<a href="$1" target="_blank" rel="noopener">$1</a>'
        )
        .replace(
          /(^|\s)(@[가-힣a-zA-Z0-9_]+)/g,
          '$1<span class="mention">$2</span>'
        );

      return text.replace(/\n/g, "<br />");
    }

    function scrollToBottom() {
      const el = scrollEl.value;

      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }

    return {
      scrollEl,
      groups,
      onScroll,
      attachmentsOf,
      bubbleClass,
      renderBody,
      scrollToBottom,
      fileUrl,
      formatTime,
      formatBytes,
    };
  },
};
</script>

<style scoped>
.message-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 14px 18px;
  background: rgba(0, 0, 0, 0.22);
}

.load-more {
  display: block;
  margin: 0 auto 10px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.04);
  padding: 5px 12px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.72);
  cursor: pointer;
}

.day-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0;
  color: rgba(255, 255, 255, 0.45);
  font-size: 11px;
}

.day-divider::before,
.day-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: rgba(255, 255, 255, 0.16);
}

.message-row {
  display: flex;
  gap: 6px;
  margin-bottom: 10px;
  align-items: flex-start;
}

.message-row.mine {
  flex-direction: row-reverse;
}

.message-check {
  padding-top: 6px;
}

.message-body {
  max-width: min(72%, 520px);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.message-row.mine .message-body {
  align-items: flex-end;
}

.sender {
  margin: 0;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.notice-mark {
  font-size: 10.5px;
  color: #fcd34d;
  font-weight: 700;
}

.bubble {
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.1);
  padding: 8px 11px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  overflow-wrap: anywhere;
}

.bubble.mine {
  border-color: transparent;
  background: #fee500;
  color: #201a10;
}

/* 내 말풍선은 카카오 옐로우 배경이라 글자를 어둡게 유지합니다. */
.bubble.mine .text {
  color: #201a10;
}

.bubble.mine .text :deep(a) {
  color: #1d4ed8;
}

.bubble.mine .text :deep(.mention) {
  color: #7c2d12;
}

.bubble.mine .attachment-file {
  background: rgba(32, 26, 16, 0.1);
  color: #201a10;
}

.bubble.mine .file-meta small {
  color: rgba(32, 26, 16, 0.66);
}

.bubble.notice {
  outline: 2px solid #fbbf24;
}

.bubble.system {
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.72);
  font-size: 12px;
}

.text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.5;
  color: #f8fafc;
  white-space: pre-wrap;
}

.text :deep(a) {
  color: #93c5fd;
  text-decoration: underline;
}

.text :deep(.mention) {
  color: #fcd34d;
  font-weight: 700;
}

.deleted {
  margin: 0;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.62);
  font-style: italic;
}

/* 카카오톡 노란 말풍선(내 메시지)에서는 밝은 회색이 안 보여서 어두운 색을 씁니다. */
.bubble.mine .deleted {
  color: rgba(32, 26, 16, 0.72);
}

.attachments {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
}

.attachment-image img {
  display: block;
  max-width: 100%;
  max-height: 320px;
  border-radius: 10px;
  object-fit: cover;
}

.attachment-video {
  max-width: 100%;
  max-height: 320px;
  border-radius: 10px;
  background: #000;
}

.attachment-audio {
  width: 240px;
  max-width: 100%;
}

.attachment-file {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  text-decoration: none;
}

.file-icon {
  font-size: 18px;
}

.file-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.file-meta strong {
  font-size: 12.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-meta small {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.6);
}

.message-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.message-actions {
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.message-row:hover .message-actions {
  opacity: 1;
}

.message-actions button {
  border: 0;
  background: none;
  padding: 0;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  text-decoration: underline;
}

.message-empty {
  margin: 40px 0;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

@media (max-width: 860px) {
  .message-body {
    max-width: 84%;
  }

  .message-actions {
    opacity: 1;
  }
}
</style>
