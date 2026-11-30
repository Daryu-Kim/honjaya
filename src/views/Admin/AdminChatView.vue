<template>
  <div class="admin-chat-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">MESSENGER</p>
        <h1>사내 메신저</h1>
        <p class="description">
          사장·직원이 함께 쓰는 사내 카카오톡입니다. 사진·동영상·음성·파일을
          주고받고, 공지·고정·예약 전송과 대화 캡처까지 한 화면에서 처리해요.
        </p>
      </div>
      <div class="header-actions">
        <router-link to="/admin/chat/calendar" class="link-button"
          >팀 캘린더</router-link
        >
        <router-link to="/admin/chat/todos" class="link-button"
          >할 일</router-link
        >
        <router-link to="/admin/chat/board" class="link-button"
          >게시판</router-link
        >
        <button type="button" class="link-button" @click="loadAll">
          새로고침
        </button>
      </div>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>

    <section class="messenger" :class="{ 'show-detail': mobileDetail }">
      <ChatRoomList
        :rooms="filteredRooms"
        :active-room-id="activeRoomId"
        :keyword="keyword"
        :can-create="canCreate"
        :hide-on-mobile="mobileDetail"
        @update:keyword="keyword = $event"
        @select="openRoom"
        @create="openCreateRoom"
      />

      <div class="chat-area">
        <template v-if="activeRoom">
          <header class="chat-head">
            <button type="button" class="back-button" @click="closeRoom">
              ←
            </button>
            <div class="chat-title">
              <strong>{{ activeRoom.name }}</strong>
              <span>{{ memberLabel }}</span>
            </div>
            <div class="chat-head-actions">
              <button
                type="button"
                class="mini-button"
                :class="{ active: selectMode }"
                @click="toggleSelectMode"
              >
                {{ selectMode ? "캡처 취소" : "대화 캡처" }}
              </button>
              <button
                type="button"
                class="mini-button"
                :class="{ active: showSide }"
                @click="showSide = !showSide"
              >
                서랍
              </button>
            </div>
          </header>

          <p
            v-if="activeRoom.noticeMessageId && noticeMessage"
            class="notice-bar"
          >
            📌 <strong>공지</strong>
            <span>{{ noticeMessage.body || "(첨부파일)" }}</span>
          </p>

          <ChatMessageList
            ref="messageList"
            :messages="messages"
            :my-id="myId"
            :can-notice="canNotice"
            :can-manage="canManage"
            :has-more="hasMore"
            :loading-more="loadingMore"
            :select-mode="selectMode"
            :selected-ids="selectedIds"
            @load-more="loadMore"
            @delete="removeMessage"
            @pin="pinMessage"
            @notice="markNotice"
            @toggle-select="toggleSelect"
          />

          <div v-if="selectMode" class="select-bar">
            <span>선택 {{ selectedIds.length }}개</span>
            <button
              type="button"
              class="ghost-button"
              @click="toggleSelectMode"
            >
              취소
            </button>
            <button
              type="button"
              class="primary-button"
              :disabled="selectedIds.length === 0"
              @click="openCapture"
            >
              캡처하기
            </button>
          </div>

          <ChatComposer
            :key="activeRoomId"
            :room-id="activeRoomId"
            :members="mentionMembers"
            :can-notice="canNotice"
            @sent="onSent"
            @scheduled="onScheduled"
          />
        </template>

        <div v-else class="chat-empty">
          <p class="empty-title">대화방을 선택해 주세요.</p>
          <p class="empty-desc">
            왼쪽 목록에서 대화방을 고르거나
            <template v-if="canCreate">
              “+ 새 대화”로 새 방을 만들 수 있어요.</template
            >
            <template v-else>
              사장님이 만든 대화방에 초대되면 여기에 표시됩니다.</template
            >
          </p>
        </div>
      </div>

      <ChatSidePanel
        v-if="showSide && activeRoom"
        :room-id="activeRoomId"
        :notify-mode="activeRoom.notifyMode"
        :is-pinned="activeRoom.isPinned"
        @close="showSide = false"
        @updated="reloadRoom"
      />
    </section>

    <ChatCaptureDialog
      v-if="captureMessages"
      :messages="captureMessages"
      :my-id="myId"
      :room-name="activeRoom ? activeRoom.name : ''"
      @close="captureMessages = null"
    />

    <div
      v-if="showCreateRoom"
      class="modal-backdrop"
      @click.self="showCreateRoom = false"
    >
      <section class="modal-card">
        <h3>새 대화방</h3>

        <div class="kind-switch">
          <button
            type="button"
            :class="{ active: newRoom.kind === 'GROUP' }"
            @click="newRoom.kind = 'GROUP'"
          >
            그룹 대화
          </button>
          <button
            type="button"
            :class="{ active: newRoom.kind === 'DM' }"
            @click="newRoom.kind = 'DM'"
          >
            1:1 대화
          </button>
        </div>

        <label v-if="newRoom.kind === 'GROUP'" class="field">
          <span>대화방 이름</span>
          <input
            v-model="newRoom.name"
            type="text"
            maxlength="40"
            placeholder="예: 홀 근무조"
          />
        </label>

        <p class="modal-label">
          참여 직원 ({{ newRoom.memberIds.length }}명)
          <template v-if="newRoom.kind === 'DM'"> · 한 명만 선택</template>
        </p>

        <div class="member-list">
          <label
            v-for="employee in employees"
            :key="employee.id"
            class="member-item"
          >
            <input
              type="checkbox"
              :checked="newRoom.memberIds.includes(employee.id)"
              @change="toggleMember(employee.id)"
            />
            <span>{{ employee.name }}</span>
            <small>{{ employee.title || employee.role }}</small>
          </label>
        </div>

        <p v-if="createError" class="modal-error">{{ createError }}</p>

        <div class="modal-actions">
          <button
            type="button"
            class="ghost-button"
            @click="showCreateRoom = false"
          >
            취소
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="creating"
            @click="submitRoom"
          >
            {{ creating ? "만드는 중…" : "만들기" }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import ChatCaptureDialog from "@/components/chat/ChatCaptureDialog.vue";
import ChatComposer from "@/components/chat/ChatComposer.vue";
import ChatMessageList from "@/components/chat/ChatMessageList.vue";
import ChatRoomList from "@/components/chat/ChatRoomList.vue";
import ChatSidePanel from "@/components/chat/ChatSidePanel.vue";
import {
  createRoom,
  deleteMessage as deleteMessageApi,
  fetchEmployees,
  fetchMessages,
  fetchRoom,
  fetchRooms,
  markRoomRead,
  setRoomNotice,
  togglePinMessage,
} from "@/lib/chat.js";
import { hasPermission, staffAuthState } from "@/lib/staffAuth.js";
import { pushToast } from "@/lib/toast.js";

export default {
  name: "AdminChatView",
  components: {
    ChatCaptureDialog,
    ChatComposer,
    ChatMessageList,
    ChatRoomList,
    ChatSidePanel,
  },
  setup() {
    const route = useRoute();
    const router = useRouter();

    const rooms = ref([]);
    const employees = ref([]);
    const messages = ref([]);
    const roomDetail = ref(null);
    const activeRoomId = ref("");
    const hasMore = ref(false);
    const loadingMore = ref(false);
    const keyword = ref("");
    const showSide = ref(false);
    const selectMode = ref(false);
    const selectedIds = ref([]);
    const captureMessages = ref(null);
    const mobileDetail = ref(false);
    const errorMessage = ref("");
    const messageList = ref(null);

    const showCreateRoom = ref(false);
    const creating = ref(false);
    const createError = ref("");
    const newRoom = reactive({ kind: "GROUP", name: "", memberIds: [] });

    const myId = computed(() => staffAuthState.employee?.id || "");
    const canCreate = computed(() => hasPermission("chat.create"));
    const canNotice = computed(() => hasPermission("chat.notice"));
    const canManage = computed(() => hasPermission("chat.manage"));

    const activeRoom = computed(() => roomDetail.value?.room || null);

    const filteredRooms = computed(() => {
      const keywordText = keyword.value.trim();

      if (!keywordText) return rooms.value;

      return rooms.value.filter((room) => {
        const haystack = [room.name, room.lastMessage?.body || ""].join(" ");

        return haystack.includes(keywordText);
      });
    });

    const memberLabel = computed(() => {
      const members = roomDetail.value?.members || [];

      if (members.length === 0) return "";

      return `${members.length}명 · ${members
        .map((member) => member.name)
        .join(", ")}`;
    });

    const mentionMembers = computed(() =>
      (roomDetail.value?.members || []).filter(
        (member) => member.employeeId !== myId.value
      )
    );

    const noticeMessage = computed(
      () =>
        messages.value.find(
          (message) => message.id === activeRoom.value?.noticeMessageId
        ) || null
    );

    const captureSelection = computed(() => {
      const map = new Map(
        messages.value.map((message) => [message.id, message])
      );

      return selectedIds.value
        .map((id) => map.get(id))
        .filter(Boolean)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    });

    let pollTimer = null;
    let hiddenTicks = 0;

    async function loadAll() {
      await Promise.all([loadRooms(), loadEmployees()]);

      if (activeRoomId.value) {
        await reloadRoom();
        await loadMessages();
      }
    }

    async function loadRooms() {
      try {
        const result = await fetchRooms();

        rooms.value = result?.rooms || [];
      } catch (error) {
        errorMessage.value =
          error?.message || "대화방 목록을 불러오지 못했어요.";
      }
    }

    async function loadEmployees() {
      try {
        const result = await fetchEmployees();

        employees.value = result?.employees || [];
      } catch {
        employees.value = [];
      }
    }

    async function reloadRoom() {
      if (!activeRoomId.value) return;

      try {
        roomDetail.value = await fetchRoom(activeRoomId.value);
      } catch (error) {
        errorMessage.value =
          error?.message || "대화방 정보를 불러오지 못했어요.";
      }
    }

    async function loadMessages({ before = "" } = {}) {
      if (!activeRoomId.value) return;

      if (before) {
        loadingMore.value = true;
      }

      try {
        const result = await fetchMessages(activeRoomId.value, {
          before,
          limit: 40,
        });
        const page = result?.messages || [];

        if (before) {
          messages.value = [...page, ...messages.value];
        } else {
          const cutoff = page.length
            ? new Date(page[0].createdAt).getTime()
            : 0;
          const older = messages.value.filter((message) => {
            const time = new Date(message.createdAt).getTime();

            return cutoff > 0 && time < cutoff;
          });

          messages.value = [...older, ...page];
        }

        hasMore.value = Boolean(result?.hasMore);
      } catch (error) {
        errorMessage.value = error?.message || "메시지를 불러오지 못했어요.";
      } finally {
        loadingMore.value = false;
      }
    }

    async function loadMore() {
      if (!hasMore.value || loadingMore.value || messages.value.length === 0)
        return;

      await loadMessages({ before: messages.value[0].createdAt });
    }

    async function openRoom(roomId) {
      if (!roomId) return;

      activeRoomId.value = roomId;
      mobileDetail.value = true;
      messages.value = [];
      hasMore.value = false;
      exitSelectMode();

      if (route.query.room !== roomId) {
        router
          .replace({ query: { ...route.query, room: roomId } })
          .catch(() => {});
      }

      await reloadRoom();
      await loadMessages();
      await markRead();

      requestAnimationFrame(() => messageList.value?.scrollToBottom());
    }

    function closeRoom() {
      activeRoomId.value = "";
      roomDetail.value = null;
      messages.value = [];
      mobileDetail.value = false;
      showSide.value = false;
      exitSelectMode();
      router
        .replace({ query: { ...route.query, room: undefined } })
        .catch(() => {});
    }

    async function markRead() {
      if (!activeRoomId.value) return;

      try {
        await markRoomRead(activeRoomId.value);
        const target = rooms.value.find(
          (room) => room.id === activeRoomId.value
        );

        if (target) target.unreadCount = 0;
      } catch {
        /* 읽음 처리는 실패해도 화면을 막지 않습니다. */
      }
    }

    async function refreshLatest() {
      if (!activeRoomId.value) return;

      const knownIds = new Set(messages.value.map((message) => message.id));

      await loadMessages();

      const added = messages.value.filter(
        (message) => !knownIds.has(message.id)
      );

      if (added.length > 0) {
        await markRead();
        requestAnimationFrame(() => messageList.value?.scrollToBottom());
      }
    }

    async function onSent(message) {
      if (
        message &&
        message.id &&
        !messages.value.some((item) => item.id === message.id)
      ) {
        messages.value = [...messages.value, message];
        requestAnimationFrame(() => messageList.value?.scrollToBottom());
      }

      await Promise.all([loadRooms(), refreshLatest()]);
    }

    async function onScheduled(created) {
      pushToast({
        title: "예약 전송 등록",
        body: `${new Date(created.scheduledAt).toLocaleString(
          "ko-KR"
        )}에 전송됩니다.`,
      });
    }

    async function removeMessage(message) {
      if (
        !window.confirm(
          "이 메시지를 삭제할까요? 삭제하면 대화방에서 사라집니다."
        )
      )
        return;

      try {
        await deleteMessageApi(message.id);
        messages.value = messages.value.map((item) =>
          item.id === message.id
            ? { ...item, isDeleted: true, body: "", attachments: [] }
            : item
        );
      } catch (error) {
        errorMessage.value = error?.message || "메시지를 삭제하지 못했어요.";
      }
    }

    async function pinMessage(message) {
      try {
        const result = await togglePinMessage(activeRoomId.value, message.id);

        pushToast({
          title: result?.pinned ? "메시지를 고정했어요." : "고정을 해제했어요.",
          body: "대화방 서랍 → 톡보드에서 확인할 수 있어요.",
        });
      } catch (error) {
        errorMessage.value = error?.message || "메시지를 고정하지 못했어요.";
      }
    }

    async function markNotice(message) {
      try {
        await setRoomNotice(activeRoomId.value, message.id);
        await reloadRoom();
        messages.value = messages.value.map((item) => ({
          ...item,
          isNotice: item.id === message.id,
        }));
        pushToast({
          title: "공지를 등록했어요.",
          body: "대화방 상단에 고정해서 보여 줍니다.",
        });
      } catch (error) {
        errorMessage.value = error?.message || "공지를 등록하지 못했어요.";
      }
    }

    function toggleSelectMode() {
      if (selectMode.value) {
        exitSelectMode();
        return;
      }

      selectMode.value = true;
      selectedIds.value = [];
      showSide.value = false;
    }

    function exitSelectMode() {
      selectMode.value = false;
      selectedIds.value = [];
      captureMessages.value = null;
    }

    function toggleSelect(messageId) {
      selectedIds.value = selectedIds.value.includes(messageId)
        ? selectedIds.value.filter((id) => id !== messageId)
        : [...selectedIds.value, messageId];
    }

    function openCapture() {
      if (selectMode.value) {
        captureMessages.value = captureSelection.value;
        return;
      }
    }

    function openCreateRoom() {
      newRoom.kind = "GROUP";
      newRoom.name = "";
      newRoom.memberIds = [];
      createError.value = "";
      showCreateRoom.value = true;
    }

    function toggleMember(employeeId) {
      if (newRoom.kind === "DM") {
        newRoom.memberIds = newRoom.memberIds.includes(employeeId)
          ? []
          : [employeeId];
        return;
      }

      newRoom.memberIds = newRoom.memberIds.includes(employeeId)
        ? newRoom.memberIds.filter((id) => id !== employeeId)
        : [...newRoom.memberIds, employeeId];
    }

    async function submitRoom() {
      if (creating.value) return;

      createError.value = "";

      if (newRoom.kind === "GROUP" && !newRoom.name.trim()) {
        createError.value = "대화방 이름을 입력해 주세요.";
        return;
      }

      if (newRoom.memberIds.length === 0) {
        createError.value = "함께할 직원을 한 명 이상 골라 주세요.";
        return;
      }

      creating.value = true;

      try {
        const result = await createRoom({
          kind: newRoom.kind,
          name: newRoom.name.trim(),
          memberIds: newRoom.memberIds,
        });

        showCreateRoom.value = false;
        await loadRooms();

        if (result?.roomId) {
          await openRoom(result.roomId);
        }
      } catch (error) {
        createError.value = error?.message || "대화방을 만들지 못했어요.";
      } finally {
        creating.value = false;
      }
    }

    function tick() {
      if (document.hidden) {
        hiddenTicks += 1;

        if (hiddenTicks % 4 === 0) loadRooms();

        return;
      }

      hiddenTicks = 0;
      loadRooms();

      if (activeRoomId.value) refreshLatest();
    }

    onMounted(async () => {
      await Promise.all([loadRooms(), loadEmployees()]);

      const requested = String(route.query.room || "");

      if (requested) {
        await openRoom(requested);
      }

      pollTimer = window.setInterval(tick, 3000);
    });

    onBeforeUnmount(() => {
      if (pollTimer) window.clearInterval(pollTimer);
    });

    return {
      rooms,
      employees,
      messages,
      activeRoom,
      activeRoomId,
      hasMore,
      loadingMore,
      keyword,
      showSide,
      selectMode,
      selectedIds,
      captureMessages,
      mobileDetail,
      errorMessage,
      messageList,
      showCreateRoom,
      creating,
      createError,
      newRoom,
      myId,
      canCreate,
      canNotice,
      canManage,
      filteredRooms,
      memberLabel,
      mentionMembers,
      noticeMessage,
      loadAll,
      reloadRoom,
      openRoom,
      closeRoom,
      loadMore,
      onSent,
      onScheduled,
      removeMessage,
      pinMessage,
      markNotice,
      toggleSelectMode,
      toggleSelect,
      openCapture,
      openCreateRoom,
      toggleMember,
      submitRoom,
    };
  },
};
</script>

<style scoped>
.admin-chat-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.eyebrow {
  margin: 0 0 2px;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.45);
}

.page-header h1 {
  margin: 0 0 4px;
  font-size: 22px;
  color: #f8fafc;
}

.description {
  margin: 0;
  max-width: 640px;
  font-size: 12.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.6);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.link-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 6px 11px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  text-decoration: none;
  cursor: pointer;
}

.error-box {
  margin: 0;
  border-radius: 10px;
  padding: 8px 12px;
  background: rgba(248, 113, 113, 0.16);
  color: #fca5a5;
  font-size: 12px;
}

.messenger {
  display: flex;
  min-height: 0;
  height: calc(100vh - 240px);
  min-height: 460px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.04);
}

.messenger > :first-child {
  width: 268px;
  flex: none;
}

.chat-area {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: rgba(0, 0, 0, 0.22);
}

.chat-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.04);
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.back-button {
  display: none;
  border: 0;
  background: none;
  font-size: 16px;
  cursor: pointer;
  color: rgba(255, 255, 255, 0.85);
}

.chat-title {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.chat-title strong {
  font-size: 14px;
  color: #f8fafc;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-title span {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-head-actions {
  margin-left: auto;
  display: flex;
  gap: 4px;
}

.mini-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  padding: 5px 9px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
}

.mini-button.active {
  border-color: #fbbf24;
  background: rgba(246, 198, 106, 0.2);
}

.notice-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 7px 12px;
  background: rgba(251, 191, 36, 0.12);
  border-bottom: 1px solid rgba(251, 191, 36, 0.4);
  font-size: 11.5px;
  color: #fcd34d;
}

.notice-bar span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.select-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.04);
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.select-bar span {
  margin-right: auto;
}

.ghost-button {
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 9px;
  padding: 6px 12px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
}

.primary-button {
  border: 0;
  border-radius: 9px;
  padding: 7px 14px;
  background: linear-gradient(135deg, #f5d58a 0%, #c8953d 60%, #a9762b 100%);
  color: #1b1115;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.primary-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.chat-empty {
  flex: 1;
  display: grid;
  place-content: center;
  gap: 6px;
  text-align: center;
  padding: 24px;
}

.empty-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
}

.empty-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.45);
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(2, 6, 23, 0.66);
}

.modal-card {
  width: min(420px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: #101a2c;
  color: #f8fafc;
  padding: 16px;
}

.modal-card h3 {
  margin: 0 0 10px;
  font-size: 16px;
  color: #f8fafc;
}

.kind-switch {
  display: flex;
  gap: 4px;
  margin-bottom: 12px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 3px;
}

.kind-switch button {
  flex: 1;
  border: 0;
  border-radius: 8px;
  padding: 7px;
  background: none;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
  cursor: pointer;
}

.kind-switch button.active {
  background: rgba(255, 255, 255, 0.16);
  font-weight: 700;
  color: #f8fafc;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.field input {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 9px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-size: 13px;
}

.field input::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.modal-label {
  margin: 0 0 6px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.member-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 6px;
}

.member-item {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 12.5px;
  color: #f8fafc;
  cursor: pointer;
}

.member-item:hover {
  background: rgba(255, 255, 255, 0.06);
}

.member-item small {
  margin-left: auto;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.modal-error {
  margin: 8px 0 0;
  font-size: 11.5px;
  color: #f87171;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}

@media (max-width: 860px) {
  .admin-chat-view {
    padding: 16px 14px calc(20px + env(safe-area-inset-bottom));
  }

  .messenger {
    height: calc(100vh - 250px);
    min-height: 380px;
  }

  .messenger > :first-child {
    width: 100%;
  }

  .messenger.show-detail > :first-child {
    display: none;
  }

  .chat-area {
    display: none;
  }

  .messenger.show-detail .chat-area {
    display: flex;
  }

  .back-button {
    display: block;
  }

  .page-header h1 {
    font-size: 19px;
  }
}
</style>
