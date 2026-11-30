<template>
  <div class="admin-chat-board-view">
    <header class="page-header">
      <div>
        <p class="eyebrow">BOARD</p>
        <h1>게시판</h1>
        <p class="description">
          공지·일반·자료를 한곳에 정리합니다. 매뉴얼 PDF 같은 자료도 첨부해 두면
          직원이 언제든 내려받을 수 있어요.
        </p>
      </div>
      <div class="header-actions">
        <router-link to="/admin/chat" class="link-button"
          >사내 메신저</router-link
        >
        <button type="button" class="link-button" @click="loadPosts">
          새로고침
        </button>
        <button
          v-if="canWrite"
          type="button"
          class="primary-button"
          @click="openForm()"
        >
          글쓰기
        </button>
      </div>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>

    <section class="filter-bar">
      <div class="filter-group">
        <button
          v-for="option in categoryOptions"
          :key="option.value"
          type="button"
          class="filter-button"
          :class="{ active: filters.category === option.value }"
          @click="setCategory(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="search-group">
        <input
          v-model="filters.keyword"
          type="search"
          placeholder="제목·내용 검색"
          @keyup.enter="loadPosts"
        />
        <button type="button" class="link-button" @click="loadPosts">
          검색
        </button>
      </div>
    </section>

    <p v-if="loading" class="loading-text">불러오는 중…</p>

    <section v-else-if="posts.length === 0" class="empty-panel">
      <p>아직 글이 없어요.</p>
    </section>

    <section v-else class="post-list">
      <button
        v-for="post in posts"
        :key="post.id"
        type="button"
        class="post-item"
        @click="openPost(post)"
      >
        <span class="post-category" :class="post.category.toLowerCase()">{{
          categoryLabel(post.category)
        }}</span>
        <span class="post-main">
          <strong>
            <span v-if="post.isPinned" class="pin-mark" aria-hidden="true"
              >📌</span
            >
            {{ post.title }}
          </strong>
          <small>
            {{ post.authorName }} · {{ formatDate(post.createdAt) }}
            <template v-if="post.commentCount">
              · 댓글 {{ post.commentCount }}</template
            >
          </small>
        </span>
        <span class="post-views">조회 {{ post.viewCount }}</span>
      </button>
    </section>

    <!-- 상세 -->
    <div v-if="detail" class="modal-backdrop" @click.self="closeDetail">
      <section class="modal-card modal-wide">
        <header class="modal-head">
          <div>
            <p class="detail-category">
              {{ categoryLabel(detail.post.category) }}
            </p>
            <h3>
              <span v-if="detail.post.isPinned">📌 </span
              >{{ detail.post.title }}
            </h3>
            <p class="detail-meta">
              {{ detail.post.authorName }} ·
              {{ formatDate(detail.post.createdAt) }} · 조회
              {{ detail.post.viewCount }}
            </p>
          </div>
          <button type="button" class="close-button" @click="closeDetail">
            ✕
          </button>
        </header>

        <p class="detail-body">{{ detail.post.body || "(본문 없음)" }}</p>

        <div v-if="detail.files.length" class="attachment-list">
          <a
            v-for="file in detail.files"
            :key="file.id"
            :href="withKey(file.url)"
            target="_blank"
            rel="noopener"
          >
            📄 {{ file.fileName }} <small>{{ formatBytes(file.bytes) }}</small>
          </a>
        </div>

        <div class="detail-actions">
          <button
            v-if="canManage || detail.post.authorId === myId"
            type="button"
            class="ghost-button"
            @click="openForm(detail.post)"
          >
            수정
          </button>
          <button
            v-if="canManage && detail.post.category === 'NOTICE'"
            type="button"
            class="ghost-button"
            @click="togglePin(detail.post)"
          >
            {{ detail.post.isPinned ? "고정 해제" : "상단 고정" }}
          </button>
          <button
            v-if="canManage || detail.post.authorId === myId"
            type="button"
            class="ghost-button danger"
            @click="removePost(detail.post)"
          >
            삭제
          </button>
        </div>

        <section class="comment-section">
          <h4>댓글 {{ detail.comments.length }}개</h4>

          <ul v-if="detail.comments.length" class="comment-list">
            <li v-for="comment in detail.comments" :key="comment.id">
              <div class="comment-head">
                <strong>{{ comment.authorName }}</strong>
                <small>{{ formatDate(comment.createdAt) }}</small>
                <button
                  v-if="canManage || comment.authorId === myId"
                  type="button"
                  class="comment-delete"
                  @click="removeComment(comment)"
                >
                  삭제
                </button>
              </div>
              <p>{{ comment.body }}</p>
            </li>
          </ul>
          <p v-else class="muted">첫 댓글을 남겨 보세요.</p>

          <div class="comment-form">
            <textarea
              v-model="commentText"
              rows="2"
              maxlength="500"
              placeholder="댓글을 입력하세요"
            ></textarea>
            <button
              type="button"
              class="primary-button"
              :disabled="commenting"
              @click="submitComment"
            >
              {{ commenting ? "등록 중…" : "등록" }}
            </button>
          </div>
        </section>
      </section>
    </div>

    <!-- 작성/수정 -->
    <div v-if="formOpen" class="modal-backdrop" @click.self="formOpen = false">
      <section class="modal-card modal-wide">
        <header class="modal-head">
          <h3>{{ form.id ? "글 수정" : "새 글" }}</h3>
          <button type="button" class="close-button" @click="formOpen = false">
            ✕
          </button>
        </header>

        <div class="field-row">
          <label class="field">
            <span>분류</span>
            <select v-model="form.category">
              <option
                v-for="option in categoryOptions.filter((item) => item.value)"
                :key="option.value"
                :value="option.value"
                :disabled="option.value === 'NOTICE' && !canManage"
              >
                {{ option.label }}
              </option>
            </select>
          </label>

          <label v-if="canManage" class="checkbox-field">
            <input v-model="form.isPinned" type="checkbox" />
            <span>상단 고정</span>
          </label>
        </div>

        <label class="field">
          <span>제목</span>
          <input v-model="form.title" type="text" maxlength="120" />
        </label>

        <label class="field">
          <span>본문</span>
          <textarea v-model="form.body" rows="8" maxlength="8000"></textarea>
        </label>

        <div v-if="!form.id" class="field">
          <span>첨부파일</span>
          <input type="file" multiple @change="onFilesPicked" />
          <ul v-if="form.files.length" class="pending-list">
            <li v-for="file in form.files" :key="file.storageName">
              📄 {{ file.fileName }}
              <button type="button" @click="removePending(file)">✕</button>
            </li>
          </ul>
        </div>

        <p v-if="formError" class="modal-error">{{ formError }}</p>

        <div class="modal-actions">
          <button type="button" class="ghost-button" @click="formOpen = false">
            취소
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="saving"
            @click="submitForm"
          >
            {{ saving ? "저장 중…" : "저장" }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
import { computed, onMounted, reactive, ref } from "vue";

import { PUBLIC_API_KEY } from "@/lib/api.js";
import {
  BOARD_CATEGORIES,
  addComment,
  createPost,
  deleteComment,
  deletePost,
  fetchPost,
  fetchPosts,
  updatePost,
} from "@/lib/collab.js";
import { formatBytes, uploadFile } from "@/lib/chat.js";
import { hasPermission, staffAuthState } from "@/lib/staffAuth.js";

export default {
  name: "AdminChatBoardView",
  setup() {
    const posts = ref([]);
    const detail = ref(null);
    const loading = ref(false);
    const errorMessage = ref("");
    const filters = reactive({ category: "", keyword: "" });
    const formOpen = ref(false);
    const saving = ref(false);
    const formError = ref("");
    const commentText = ref("");
    const commenting = ref(false);

    const form = reactive({
      id: "",
      category: "GENERAL",
      title: "",
      body: "",
      isPinned: false,
      files: [],
    });

    const myId = computed(() => staffAuthState.employee?.id || "");
    const canWrite = computed(() => hasPermission("board.write"));
    const canManage = computed(() => hasPermission("board.manage"));

    const categoryOptions = computed(() => [
      { value: "", label: "전체" },
      ...BOARD_CATEGORIES,
    ]);

    function categoryLabel(value) {
      return (
        BOARD_CATEGORIES.find((item) => item.value === value)?.label || "일반"
      );
    }

    function formatDate(value) {
      const date = new Date(value);

      if (Number.isNaN(date.getTime())) return "";

      return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(
        2,
        "0"
      )}.${String(date.getDate()).padStart(2, "0")}`;
    }

    function withKey(url) {
      if (!url) return "";

      return PUBLIC_API_KEY
        ? `${url}${url.includes("?") ? "&" : "?"}apikey=${encodeURIComponent(
            PUBLIC_API_KEY
          )}`
        : url;
    }

    async function loadPosts() {
      loading.value = true;
      errorMessage.value = "";

      try {
        const result = await fetchPosts({
          category: filters.category,
          keyword: filters.keyword.trim(),
        });

        posts.value = result?.posts || [];
      } catch (error) {
        errorMessage.value = error?.message || "게시글을 불러오지 못했어요.";
      } finally {
        loading.value = false;
      }
    }

    function setCategory(value) {
      filters.category = value;
      loadPosts();
    }

    async function openPost(post) {
      try {
        detail.value = await fetchPost(post.id);
      } catch (error) {
        errorMessage.value = error?.message || "게시글을 열지 못했어요.";
      }
    }

    function closeDetail() {
      detail.value = null;
      commentText.value = "";
    }

    function openForm(post = null) {
      formError.value = "";

      if (post) {
        form.id = post.id;
        form.category = post.category;
        form.title = post.title;
        form.body = post.body || "";
        form.isPinned = Boolean(post.isPinned);
      } else {
        form.id = "";
        form.category = "GENERAL";
        form.title = "";
        form.body = "";
        form.isPinned = false;
      }

      form.files = [];
      formOpen.value = true;
    }

    async function onFilesPicked(event) {
      const files = Array.from(event.target.files || []);

      event.target.value = "";
      formError.value = "";

      for (const file of files.slice(0, 5)) {
        try {
          const result = await uploadFile(file);

          form.files.push(result);
        } catch (error) {
          formError.value = error?.message || "파일 업로드에 실패했어요.";
        }
      }
    }

    function removePending(target) {
      form.files = form.files.filter(
        (file) => file.storageName !== target.storageName
      );
    }

    async function submitForm() {
      if (saving.value) return;

      formError.value = "";

      if (!form.title.trim()) {
        formError.value = "제목을 입력해 주세요.";
        return;
      }

      saving.value = true;

      try {
        if (form.id) {
          await updatePost(form.id, {
            title: form.title.trim(),
            body: form.body,
            category: form.category,
            isPinned: form.isPinned,
          });

          if (detail.value && detail.value.post.id === form.id) {
            await openPost({ id: form.id });
          }
        } else {
          await createPost({
            title: form.title.trim(),
            body: form.body,
            category: form.category,
            isPinned: form.isPinned,
            files: form.files.map((file) => ({
              storageName: file.storageName,
              fileName: file.fileName,
              mime: file.mime,
              bytes: file.bytes,
            })),
          });
        }

        formOpen.value = false;
        await loadPosts();
      } catch (error) {
        formError.value = error?.message || "글을 저장하지 못했어요.";
      } finally {
        saving.value = false;
      }
    }

    async function removePost(post) {
      if (!window.confirm(`“${post.title}” 글을 삭제할까요?`)) return;

      try {
        await deletePost(post.id);
        closeDetail();
        await loadPosts();
      } catch (error) {
        errorMessage.value = error?.message || "글을 삭제하지 못했어요.";
      }
    }

    async function togglePin(post) {
      try {
        await updatePost(post.id, { isPinned: !post.isPinned });
        await openPost(post);
        await loadPosts();
      } catch (error) {
        errorMessage.value = error?.message || "고정 상태를 바꾸지 못했어요.";
      }
    }

    async function submitComment() {
      if (!detail.value || commenting.value) return;

      const text = commentText.value.trim();

      if (!text) return;

      commenting.value = true;

      try {
        await addComment(detail.value.post.id, text);
        commentText.value = "";
        await openPost({ id: detail.value.post.id });
        await loadPosts();
      } catch (error) {
        errorMessage.value = error?.message || "댓글을 등록하지 못했어요.";
      } finally {
        commenting.value = false;
      }
    }

    async function removeComment(comment) {
      if (!window.confirm("이 댓글을 삭제할까요?")) return;

      try {
        await deleteComment(comment.id);
        await openPost({ id: detail.value.post.id });
        await loadPosts();
      } catch (error) {
        errorMessage.value = error?.message || "댓글을 삭제하지 못했어요.";
      }
    }

    onMounted(loadPosts);

    return {
      posts,
      detail,
      loading,
      errorMessage,
      filters,
      formOpen,
      saving,
      formError,
      commentText,
      commenting,
      form,
      myId,
      canWrite,
      canManage,
      categoryOptions,
      categoryLabel,
      formatDate,
      formatBytes,
      withKey,
      loadPosts,
      setCategory,
      openPost,
      closeDetail,
      openForm,
      onFilesPicked,
      removePending,
      submitForm,
      removePost,
      togglePin,
      submitComment,
      removeComment,
    };
  },
};
</script>

<style scoped>
.admin-chat-board-view {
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

.link-button,
.ghost-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 6px 12px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  text-decoration: none;
  cursor: pointer;
}

.ghost-button.danger {
  border-color: rgba(248, 113, 113, 0.4);
  color: #fca5a5;
}

.primary-button {
  border: 0;
  border-radius: 10px;
  padding: 7px 14px;
  background: linear-gradient(135deg, #f5d58a 0%, #c8953d 60%, #a9762b 100%);
  color: #1b1115;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.primary-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.error-box {
  margin: 0;
  border-radius: 10px;
  padding: 8px 12px;
  background: rgba(248, 113, 113, 0.16);
  color: #fca5a5;
  font-size: 12px;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.filter-group {
  display: flex;
  gap: 4px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 3px;
}

.filter-button {
  border: 0;
  border-radius: 8px;
  padding: 6px 12px;
  background: none;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.72);
  cursor: pointer;
}

.filter-button.active {
  background: rgba(255, 255, 255, 0.18);
  font-weight: 700;
  color: #f8fafc;
}

.search-group {
  display: flex;
  gap: 6px;
}

.search-group input {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 6px 10px;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-size: 12.5px;
  min-width: 180px;
}

.search-group input::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.loading-text {
  margin: 20px 0;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

.empty-panel {
  border: 1px dashed rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  padding: 28px;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

.post-list {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  overflow: hidden;
}

.post-item {
  display: flex;
  align-items: center;
  gap: 10px;
  border: 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding: 11px 12px;
  background: none;
  text-align: left;
  cursor: pointer;
}

.post-item:last-child {
  border-bottom: 0;
}

.post-item:hover {
  background: rgba(255, 255, 255, 0.06);
}

.post-category {
  flex: none;
  border-radius: 6px;
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.72);
}

.post-category.notice {
  background: rgba(246, 198, 106, 0.2);
  color: #fcd34d;
}

.post-category.data {
  background: rgba(56, 189, 248, 0.14);
  color: #7dd3fc;
}

.post-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.post-main strong {
  font-size: 13px;
  color: #f8fafc;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-main small {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.post-views {
  flex: none;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.pin-mark {
  font-size: 10px;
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
  width: min(480px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: #101a2c;
  color: #f8fafc;
  padding: 16px;
}

.modal-wide {
  width: min(680px, 100%);
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.modal-head h3 {
  margin: 0;
  font-size: 16px;
  color: #f8fafc;
}

.detail-category {
  margin: 0 0 2px;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.detail-meta {
  margin: 4px 0 0;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
}

.close-button {
  border: 0;
  background: none;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
}

.detail-body {
  margin: 10px 0;
  font-size: 13px;
  line-height: 1.65;
  color: #f8fafc;
  white-space: pre-wrap;
}

.attachment-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}

.attachment-list a {
  border-radius: 8px;
  padding: 6px 8px;
  background: rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: #93c5fd;
  text-decoration: none;
}

.attachment-list small {
  color: rgba(255, 255, 255, 0.45);
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.comment-section {
  margin-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 12px;
}

.comment-section h4 {
  margin: 0 0 8px;
  font-size: 12.5px;
  color: #f8fafc;
}

.comment-list {
  list-style: none;
  margin: 0 0 10px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.comment-list li {
  border-radius: 10px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.06);
}

.comment-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.85);
}

.comment-head small {
  color: rgba(255, 255, 255, 0.45);
}

.comment-delete {
  margin-left: auto;
  border: 0;
  background: none;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
  text-decoration: underline;
}

.comment-list p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #f8fafc;
  white-space: pre-wrap;
}

.muted {
  color: rgba(255, 255, 255, 0.45);
  font-size: 12px;
}

.comment-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.comment-form textarea {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-size: 12.5px;
  font-family: inherit;
}

.comment-form textarea::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.comment-form button {
  align-self: flex-end;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
}

.field input,
.field select,
.field textarea {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 9px;
  padding: 7px 10px;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-size: 12.5px;
  font-family: inherit;
}

.field input::placeholder,
.field textarea::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.field select option {
  background: #101a2c;
  color: #f8fafc;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  align-items: end;
}

.checkbox-field {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-bottom: 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.pending-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.85);
}

.pending-list button {
  margin-left: 6px;
  border: 0;
  background: none;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
}

.modal-error {
  margin: 6px 0 0;
  font-size: 11.5px;
  color: #f87171;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

@media (max-width: 860px) {
  .admin-chat-board-view {
    padding: 16px 14px calc(20px + env(safe-area-inset-bottom));
  }

  .filter-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .filter-group,
  .search-group {
    width: 100%;
  }

  .filter-button {
    flex: 1;
  }

  .search-group input {
    flex: 1;
    min-width: 0;
  }

  .field-row {
    grid-template-columns: 1fr;
  }
}
</style>
