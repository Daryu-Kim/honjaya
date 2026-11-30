<template>
  <div class="capture-backdrop" @click.self="$emit('close')">
    <section class="capture-dialog" role="dialog" aria-modal="true">
      <header class="capture-head">
        <div>
          <p class="eyebrow">CAPTURE</p>
          <h3>대화 캡처</h3>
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

      <p class="capture-hint">
        선택한 메시지 {{ messages.length }}개를 이미지로 저장합니다. 개인정보가
        포함되지 않았는지 확인 후 공유해 주세요.
      </p>

      <div class="capture-preview">
        <div ref="captureEl" class="capture-canvas">
          <div class="capture-title">
            <strong>{{ roomName }}</strong>
            <span>{{ capturedAtLabel }}</span>
          </div>

          <div
            v-for="message in messages"
            :key="message.id"
            class="capture-row"
            :class="{ mine: message.senderId === myId }"
          >
            <p v-if="message.senderId !== myId" class="capture-sender">
              {{ message.senderName }}
            </p>
            <div class="capture-bubble">
              <p v-if="message.body">{{ message.body }}</p>
              <p
                v-for="file in message.attachments || []"
                :key="file.storageName"
                class="capture-file"
              >
                📎 {{ file.fileName }}
              </p>
            </div>
            <span class="capture-time">{{
              formatTime(message.createdAt)
            }}</span>
          </div>
        </div>
      </div>

      <p v-if="errorMessage" class="capture-error">{{ errorMessage }}</p>

      <footer class="capture-actions">
        <button type="button" class="ghost" :disabled="busy" @click="copyText">
          텍스트 복사
        </button>
        <button type="button" class="ghost" :disabled="busy" @click="download">
          {{ busy ? "만드는 중…" : "이미지 저장" }}
        </button>
        <button
          v-if="canShare"
          type="button"
          class="primary"
          :disabled="busy"
          @click="share"
        >
          공유하기
        </button>
      </footer>
    </section>
  </div>
</template>

<script>
import { computed, ref } from "vue";

import { formatTime } from "@/lib/chat.js";

export default {
  name: "ChatCaptureDialog",
  props: {
    messages: { type: Array, default: () => [] },
    myId: { type: String, default: "" },
    roomName: { type: String, default: "" },
  },
  emits: ["close"],
  setup(props) {
    const captureEl = ref(null);
    const busy = ref(false);
    const errorMessage = ref("");
    const capturedAt = ref(new Date());

    const canShare =
      typeof navigator !== "undefined" && Boolean(navigator.share);

    const capturedAtLabel = computed(() => {
      const date = capturedAt.value;
      const pad = (value) => String(value).padStart(2, "0");

      return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(
        date.getDate()
      )} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    });

    async function renderPng() {
      const { toPng } = await import("html-to-image");

      return toPng(captureEl.value, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        cacheBust: true,
      });
    }

    function triggerDownload(dataUrl) {
      const link = document.createElement("a");

      link.href = dataUrl;
      link.download = `대화캡처-${Date.now()}.png`;
      link.click();
    }

    async function download() {
      if (!captureEl.value || busy.value) return;

      busy.value = true;
      errorMessage.value = "";

      try {
        triggerDownload(await renderPng());
      } catch (error) {
        errorMessage.value = error?.message || "이미지를 만들지 못했어요.";
      } finally {
        busy.value = false;
      }
    }

    async function share() {
      if (!captureEl.value || busy.value) return;

      busy.value = true;
      errorMessage.value = "";

      try {
        const dataUrl = await renderPng();
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], `대화캡처-${Date.now()}.png`, {
          type: "image/png",
        });

        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${props.roomName} 대화 캡처`,
          });
        } else {
          triggerDownload(dataUrl);
        }
      } catch (error) {
        if (error?.name !== "AbortError") {
          errorMessage.value =
            error?.message || "공유에 실패했어요. 이미지 저장을 이용해 주세요.";
        }
      } finally {
        busy.value = false;
      }
    }

    async function copyText() {
      const text = props.messages
        .map(
          (message) => `${message.senderName}: ${message.body || "(첨부파일)"}`
        )
        .join("\n");

      try {
        await navigator.clipboard.writeText(text);
      } catch {
        errorMessage.value =
          "클립보드에 복사하지 못했어요. 브라우저 권한을 확인해 주세요.";
      }
    }

    return {
      captureEl,
      busy,
      errorMessage,
      capturedAtLabel,
      canShare,
      download,
      share,
      copyText,
      formatTime,
    };
  },
};
</script>

<style scoped>
.capture-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(2, 6, 23, 0.66);
}

.capture-dialog {
  width: min(560px, 100%);
  max-height: 92vh;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: #101a2c;
  color: #f8fafc;
  padding: 16px;
}

.capture-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.45);
}

.capture-head h3 {
  margin: 0;
  font-size: 16px;
  color: #f8fafc;
}

.close-button {
  border: 0;
  background: none;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  cursor: pointer;
}

.capture-hint {
  margin: 8px 0 12px;
  font-size: 11.5px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.6);
}

.capture-preview {
  max-height: 46vh;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  padding: 10px;
  background: rgba(0, 0, 0, 0.24);
}

/* 캡처 이미지로 저장되는 영역이라 밝은 배경을 유지합니다. */
.capture-canvas {
  background: #fff;
  border-radius: 12px;
  padding: 14px;
}

.capture-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid #e5e7eb;
}

.capture-title strong {
  font-size: 13px;
  color: #111827;
}

.capture-title span {
  font-size: 10.5px;
  color: #9ca3af;
}

.capture-row {
  margin-bottom: 10px;
}

.capture-row.mine .capture-bubble {
  background: #fee500;
}

.capture-sender {
  margin: 0 0 3px;
  font-size: 10.5px;
  color: #6b7280;
}

.capture-bubble {
  display: inline-block;
  max-width: 100%;
  border-radius: 12px;
  padding: 7px 10px;
  background: #f3f4f6;
  overflow-wrap: anywhere;
}

.capture-bubble p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: #111827;
  white-space: pre-wrap;
}

.capture-file {
  font-size: 11px;
  color: #4b5563;
}

.capture-time {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #9ca3af;
}

.capture-error {
  margin: 8px 0 0;
  font-size: 11.5px;
  color: #f87171;
}

.capture-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}

.ghost,
.primary {
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 12.5px;
  cursor: pointer;
}

.ghost {
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.85);
}

.primary {
  border: 0;
  background: linear-gradient(135deg, #f5d58a 0%, #c8953d 60%, #a9762b 100%);
  color: #1b1115;
  font-weight: 700;
}

.ghost:disabled,
.primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 640px) {
  .capture-dialog {
    padding: 12px;
  }

  .capture-actions {
    flex-wrap: wrap;
  }

  .capture-actions button {
    flex: 1;
  }
}
</style>
