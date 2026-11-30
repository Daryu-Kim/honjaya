<template>
  <footer class="composer">
    <div v-if="attachments.length" class="pending-files">
      <div v-for="file in attachments" :key="file.localId" class="pending-file">
        <span class="pending-icon" aria-hidden="true">{{
          iconOf(file.kind)
        }}</span>
        <span class="pending-meta">
          <strong>{{ file.fileName }}</strong>
          <span class="pending-bar" v-if="file.progress < 1">
            <span
              :style="{ width: Math.round(file.progress * 100) + '%' }"
            ></span>
          </span>
          <small v-else>{{ formatBytes(file.bytes) }}</small>
        </span>
        <button
          type="button"
          class="pending-remove"
          @click="removeAttachment(file)"
        >
          ✕
        </button>
      </div>
    </div>

    <div v-if="recording" class="recording-bar">
      <span class="recording-dot" aria-hidden="true"></span>
      <span>음성 녹음 중 · {{ formatClock(recordSeconds) }}</span>
      <button type="button" class="recording-stop" @click="stopRecording">
        녹음 완료
      </button>
      <button type="button" class="recording-cancel" @click="cancelRecording">
        취소
      </button>
    </div>

    <div v-if="showMention" class="mention-panel">
      <p class="mention-title">알림을 보낼 직원 선택</p>
      <button
        v-for="member in filteredMembers"
        :key="member.employeeId"
        type="button"
        class="mention-item"
        @click="pickMention(member)"
      >
        {{ member.name }}
      </button>
      <p v-if="filteredMembers.length === 0" class="mention-empty">
        해당하는 직원이 없어요.
      </p>
    </div>

    <div v-if="scheduleAt" class="schedule-bar">
      <span>예약 전송 · {{ scheduleAt.replace("T", " ") }}</span>
      <button type="button" @click="scheduleAt = ''">예약 취소</button>
    </div>

    <div class="composer-input">
      <textarea
        ref="textEl"
        v-model="text"
        rows="1"
        placeholder="메시지를 입력하세요 (Shift+Enter 줄바꿈)"
        @keydown.enter.exact.prevent="submit"
        @input="autosize"
      ></textarea>

      <div class="composer-buttons">
        <button
          type="button"
          class="icon-button"
          title="파일 첨부"
          :disabled="uploading"
          @click="pickFiles"
        >
          📎
        </button>

        <button
          v-if="recordingSupported"
          type="button"
          class="icon-button"
          :class="{ active: recording }"
          :title="recording ? '녹음 중' : '음성 메시지'"
          @click="toggleRecording"
        >
          🎤
        </button>

        <button
          type="button"
          class="icon-button"
          title="직원 부르기(@)"
          @click="toggleMention"
        >
          @
        </button>

        <button
          v-if="canNotice"
          type="button"
          class="icon-button"
          :class="{ active: isNotice }"
          title="공지로 보내기"
          @click="isNotice = !isNotice"
        >
          📌
        </button>

        <button
          type="button"
          class="icon-button"
          title="예약 전송"
          @click="openSchedule"
        >
          🕒
        </button>

        <input
          ref="fileInput"
          type="file"
          multiple
          class="hidden-input"
          @change="onFilesPicked"
        />

        <button
          type="button"
          class="send-button"
          :disabled="!canSend"
          @click="submit"
        >
          전송
        </button>
      </div>
    </div>

    <p v-if="errorMessage" class="composer-error">{{ errorMessage }}</p>
  </footer>
</template>

<script>
import { computed, onBeforeUnmount, ref } from "vue";

import {
  createScheduled,
  formatBytes,
  newClientId,
  sendMessage,
  uploadFile,
} from "@/lib/chat.js";

const MAX_FILES = 10;

function localId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default {
  name: "ChatComposer",
  props: {
    roomId: { type: String, default: "" },
    members: { type: Array, default: () => [] },
    canNotice: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
  },
  emits: ["sent", "scheduled"],
  setup(props, { emit }) {
    const text = ref("");
    const textEl = ref(null);
    const fileInput = ref(null);
    const attachments = ref([]);
    const uploading = ref(false);
    const errorMessage = ref("");
    const showMention = ref(false);
    const mentionIds = ref([]);
    const isNotice = ref(false);
    const scheduleAt = ref("");
    const recording = ref(false);
    const recordSeconds = ref(0);

    let recorder = null;
    let recordStream = null;
    let recordChunks = [];
    let recordTimer = null;

    const recordingSupported =
      typeof window !== "undefined" &&
      Boolean(window.MediaRecorder) &&
      Boolean(navigator.mediaDevices?.getUserMedia);

    const filteredMembers = computed(() => {
      const keyword = text.value.replace(/^.*@/, "").trim();

      if (!keyword) return props.members;

      return props.members.filter((member) =>
        String(member.name || "").includes(keyword)
      );
    });

    const canSend = computed(
      () =>
        !props.disabled &&
        !uploading.value &&
        !recording.value &&
        (text.value.trim().length > 0 ||
          attachments.value.some((file) => file.storageName))
    );

    function autosize() {
      const el = textEl.value;

      if (!el) return;

      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    }

    function iconOf(kind) {
      return (
        { IMAGE: "🖼️", VIDEO: "🎬", AUDIO: "🎧", FILE: "📄" }[kind] || "📄"
      );
    }

    function pickFiles() {
      fileInput.value?.click();
    }

    async function onFilesPicked(event) {
      const files = Array.from(event.target.files || []);

      event.target.value = "";
      await addFiles(files);
    }

    async function addFiles(files) {
      const room = MAX_FILES - attachments.value.length;

      if (room <= 0) {
        errorMessage.value = `첨부는 한 번에 ${MAX_FILES}개까지 가능해요.`;
        return;
      }

      errorMessage.value = "";

      const queue = files.slice(0, room).map((file) => ({
        file,
        entry: {
          localId: localId(),
          fileName: file.name,
          kind: "",
          bytes: file.size,
          progress: 0,
        },
      }));

      for (const item of queue) {
        attachments.value.push(item.entry);
      }

      uploading.value = true;

      for (const { file, entry } of queue) {
        try {
          const result = await uploadFile(file, {
            onProgress: (value) => {
              entry.progress = value;
            },
          });

          Object.assign(entry, result, { progress: 1 });
        } catch (error) {
          errorMessage.value = error?.message || "파일 업로드에 실패했어요.";
          removeAttachment(entry);
        }
      }

      uploading.value = false;
    }

    function removeAttachment(target) {
      attachments.value = attachments.value.filter(
        (file) => file.localId !== target.localId
      );
    }

    function toggleMention() {
      showMention.value = !showMention.value;
    }

    function pickMention(member) {
      const base = text.value.replace(/@\S*$/, "").trimEnd();

      text.value = `${base}${base ? " " : ""}@${member.name} `;

      if (!mentionIds.value.includes(member.employeeId)) {
        mentionIds.value = [...mentionIds.value, member.employeeId];
      }

      showMention.value = false;
      textEl.value?.focus();
    }

    function openSchedule() {
      const now = new Date(Date.now() + 10 * 60 * 1000);
      const pad = (value) => String(value).padStart(2, "0");
      const value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
        now.getDate()
      )}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const picked = window.prompt("예약 전송 시각 (YYYY-MM-DDTHH:MM)", value);

      if (picked) {
        scheduleAt.value = picked.trim();
      }
    }

    function resolveMentions() {
      // 본문에 남아 있는 @이름만 실제 멘션으로 인정합니다.
      return mentionIds.value.filter((id) => {
        const member = props.members.find((item) => item.employeeId === id);

        return member ? text.value.includes(`@${member.name}`) : false;
      });
    }

    async function submit() {
      if (!canSend.value) return;

      errorMessage.value = "";

      const payload = {
        body: text.value.trim(),
        mentions: resolveMentions(),
        isNotice: isNotice.value,
        clientId: newClientId(),
        attachments: attachments.value
          .filter((file) => file.storageName)
          .map((file) => ({
            storageName: file.storageName,
            thumbName: file.thumbName || "",
            fileName: file.fileName,
            mime: file.mime,
            bytes: file.bytes,
            width: file.width ?? null,
            height: file.height ?? null,
            durationMs: file.durationMs ?? null,
            kind: file.kind,
          })),
      };

      try {
        if (scheduleAt.value) {
          const created = await createScheduled({
            roomId: props.roomId,
            body: payload.body,
            scheduledAt: new Date(scheduleAt.value).toISOString(),
          });

          emit("scheduled", created);
        } else {
          const created = await sendMessage(props.roomId, payload);

          emit("sent", created?.message || created);
        }

        reset();
      } catch (error) {
        errorMessage.value = error?.message || "메시지를 보내지 못했어요.";
      }
    }

    function reset() {
      text.value = "";
      attachments.value = [];
      mentionIds.value = [];
      isNotice.value = false;
      scheduleAt.value = "";
      autosize();
    }

    function formatClock(seconds) {
      const pad = (value) => String(value).padStart(2, "0");

      return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
    }

    async function toggleRecording() {
      if (recording.value) {
        stopRecording();
        return;
      }

      try {
        recordStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
      } catch {
        errorMessage.value =
          "마이크 권한을 허용해야 음성 메시지를 보낼 수 있어요.";
        return;
      }

      recordChunks = [];
      recorder = new MediaRecorder(recordStream);
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) recordChunks.push(event.data);
      };
      recorder.onstop = handleRecorded;
      recorder.start();
      recording.value = true;
      recordSeconds.value = 0;
      recordTimer = window.setInterval(() => {
        recordSeconds.value += 1;

        if (recordSeconds.value >= 300) stopRecording();
      }, 1000);
    }

    function stopRecording() {
      if (recorder && recorder.state !== "inactive") recorder.stop();
    }

    function cleanupRecording() {
      if (recordTimer) window.clearInterval(recordTimer);

      recordTimer = null;
      recording.value = false;
      recordStream?.getTracks().forEach((track) => track.stop());
      recordStream = null;
      recorder = null;
    }

    function cancelRecording() {
      recordChunks = [];
      stopRecording();
    }

    async function handleRecorded() {
      const type = recorder?.mimeType || "audio/webm";
      const blob = new Blob(recordChunks, { type });
      const seconds = recordSeconds.value;

      cleanupRecording();
      recordChunks = [];

      if (!blob.size) return;

      const extension = type.includes("mp4") ? "m4a" : "webm";
      const file = new File(
        [blob],
        `음성메시지-${formatClock(seconds).replace(":", "")}.${extension}`,
        {
          type,
        }
      );

      await addFiles([file]);
    }

    onBeforeUnmount(() => {
      if (recording.value) cancelRecording();
      cleanupRecording();
    });

    return {
      text,
      textEl,
      fileInput,
      attachments,
      uploading,
      errorMessage,
      showMention,
      filteredMembers,
      isNotice,
      scheduleAt,
      recording,
      recordSeconds,
      recordingSupported,
      canSend,
      autosize,
      iconOf,
      pickFiles,
      onFilesPicked,
      removeAttachment,
      toggleMention,
      pickMention,
      openSchedule,
      submit,
      toggleRecording,
      stopRecording,
      cancelRecording,
      formatBytes,
      formatClock,
    };
  },
};
</script>

<style scoped>
.composer {
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  padding: 8px 12px 10px;
}

.pending-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.pending-file {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 5px 8px;
  background: rgba(255, 255, 255, 0.06);
  max-width: 240px;
}

.pending-icon {
  font-size: 15px;
}

.pending-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: 11px;
}

.pending-meta strong {
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pending-bar {
  display: block;
  width: 90px;
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  overflow: hidden;
}

.pending-bar span {
  display: block;
  height: 100%;
  background: #f59e0b;
}

.pending-remove {
  border: 0;
  background: none;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
}

.recording-bar,
.schedule-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  background: rgba(248, 113, 113, 0.16);
  font-size: 12px;
  color: #fca5a5;
}

.schedule-bar {
  background: rgba(96, 165, 250, 0.14);
  color: #93c5fd;
}

.recording-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ef4444;
  animation: blink 1s infinite;
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}

.recording-stop,
.recording-cancel,
.schedule-bar button {
  margin-left: auto;
  border: 0;
  background: none;
  font-size: 11.5px;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.recording-cancel {
  margin-left: 0;
}

.mention-panel {
  max-height: 160px;
  overflow-y: auto;
  margin-bottom: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 8px;
  background: rgba(255, 255, 255, 0.04);
}

.mention-title {
  margin: 0 0 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
}

.mention-item {
  display: block;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 6px 8px;
  background: none;
  text-align: left;
  font-size: 12.5px;
  cursor: pointer;
}

.mention-item:hover {
  background: rgba(255, 255, 255, 0.08);
}

.mention-empty {
  margin: 0;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.45);
}

.composer-input {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  padding: 6px 8px;
  background: rgba(255, 255, 255, 0.06);
}

.composer-input textarea {
  flex: 1;
  min-height: 30px;
  max-height: 140px;
  border: 0;
  background: none;
  resize: none;
  font-size: 13.5px;
  line-height: 1.45;
  padding: 6px 4px;
  outline: none;
  color: #f8fafc;
  font-family: inherit;
}

.composer-input textarea::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.composer-buttons {
  display: flex;
  align-items: center;
  gap: 2px;
}

.icon-button {
  border: 0;
  background: none;
  font-size: 16px;
  padding: 5px;
  border-radius: 8px;
  cursor: pointer;
  line-height: 1;
}

.icon-button:hover {
  background: rgba(255, 255, 255, 0.16);
}

.icon-button.active {
  background: rgba(251, 191, 36, 0.16);
}

.icon-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.send-button {
  border: 0;
  border-radius: 10px;
  padding: 7px 14px;
  background: #fee500;
  color: #3f3f1f;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.send-button:disabled {
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.45);
  cursor: not-allowed;
}

.hidden-input {
  display: none;
}

.composer-error {
  margin: 6px 2px 0;
  font-size: 11.5px;
  color: #f87171;
}

@media (max-width: 860px) {
  .composer {
    padding: 6px 8px calc(8px + env(safe-area-inset-bottom));
  }

  .pending-file {
    max-width: 100%;
  }
}
</style>
