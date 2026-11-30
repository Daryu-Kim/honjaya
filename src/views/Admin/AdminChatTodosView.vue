<template>
  <div class="admin-chat-todos-view">
    <header class="page-header">
      <div>
        <p class="eyebrow">TEAM TODO</p>
        <h1>할 일</h1>
        <p class="description">
          매장에서 처리해야 할 일을 담당자·마감일과 함께 남겨 두면 대시보드와
          메신저에서 바로 확인할 수 있어요. 마감일이 지난 일은 자동으로
          강조됩니다.
        </p>
      </div>
      <div class="header-actions">
        <router-link to="/admin/chat" class="link-button"
          >사내 메신저</router-link
        >
        <button type="button" class="link-button" @click="loadTodos">
          새로고침
        </button>
      </div>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>

    <section class="panel">
      <div class="panel-head">
        <h2>새 할 일</h2>
        <button type="button" class="mini-button" @click="formOpen = !formOpen">
          {{ formOpen ? "접기" : "펼치기" }}
        </button>
      </div>

      <div v-show="formOpen" class="form-body">
        <label class="field">
          <span>할 일</span>
          <input
            v-model="form.title"
            type="text"
            maxlength="120"
            placeholder="예: 냉장고 온도 기록지 교체"
          />
        </label>

        <div class="field-row">
          <label class="field">
            <span>담당자</span>
            <select v-model="form.assigneeId">
              <option value="">나</option>
              <option
                v-for="employee in employees"
                :key="employee.id"
                :value="employee.id"
              >
                {{ employee.name }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>마감일</span>
            <input v-model="form.dueDate" type="date" />
          </label>
          <label class="field">
            <span>중요도</span>
            <select v-model="form.priority">
              <option
                v-for="item in TODO_PRIORITIES"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </option>
            </select>
          </label>
        </div>

        <label class="field">
          <span>메모</span>
          <textarea v-model="form.note" rows="2" maxlength="400"></textarea>
        </label>

        <p v-if="formError" class="modal-error">{{ formError }}</p>

        <div class="form-actions">
          <button
            type="button"
            class="primary-button"
            :disabled="creating"
            @click="submitTodo"
          >
            {{ creating ? "저장 중…" : "추가" }}
          </button>
        </div>
      </div>
    </section>

    <section class="filter-bar">
      <div class="filter-group">
        <button
          v-for="option in SCOPES"
          :key="option.value"
          type="button"
          class="filter-button"
          :class="{ active: filters.scope === option.value }"
          @click="setFilter('scope', option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="filter-group">
        <button
          v-for="option in STATUSES"
          :key="option.value"
          type="button"
          class="filter-button"
          :class="{ active: filters.status === option.value }"
          @click="setFilter('status', option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </section>

    <p v-if="loading" class="loading-text">불러오는 중…</p>

    <template v-else>
      <section v-if="openTodos.length" class="panel">
        <div class="panel-head">
          <h2>
            진행 중 <small>{{ openTodos.length }}건</small>
          </h2>
        </div>

        <ul class="todo-list">
          <li
            v-for="todo in openTodos"
            :key="todo.id"
            class="todo-item"
            :class="{ overdue: isOverdue(todo) }"
          >
            <label class="todo-check">
              <input
                type="checkbox"
                :checked="false"
                @change="toggleTodo(todo)"
              />
            </label>

            <div class="todo-main">
              <p class="todo-title">
                <span class="priority" :class="todo.priority.toLowerCase()">{{
                  priorityLabel(todo.priority)
                }}</span>
                {{ todo.title }}
              </p>
              <p class="todo-meta">
                <span>{{ todo.assigneeName || "담당자 없음" }}</span>
                <span v-if="todo.dueDate" :class="{ danger: isOverdue(todo) }">
                  마감 {{ todo.dueDate }}
                </span>
                <span v-if="todo.note">{{ todo.note }}</span>
              </p>
            </div>

            <button
              type="button"
              class="delete-button"
              @click="removeTodo(todo)"
            >
              삭제
            </button>
          </li>
        </ul>
      </section>

      <section v-else-if="!doneTodos.length" class="empty-panel">
        <p>조건에 맞는 할 일이 없어요.</p>
      </section>

      <section v-if="doneTodos.length" class="panel">
        <div class="panel-head">
          <h2>
            완료 <small>{{ doneTodos.length }}건</small>
          </h2>
        </div>

        <ul class="todo-list">
          <li v-for="todo in doneTodos" :key="todo.id" class="todo-item done">
            <label class="todo-check">
              <input
                type="checkbox"
                :checked="true"
                @change="toggleTodo(todo)"
              />
            </label>

            <div class="todo-main">
              <p class="todo-title">{{ todo.title }}</p>
              <p class="todo-meta">
                <span>{{ todo.assigneeName || "담당자 없음" }}</span>
                <span v-if="todo.completedAt"
                  >{{ formatDate(todo.completedAt) }} 완료</span
                >
              </p>
            </div>

            <button
              type="button"
              class="delete-button"
              @click="removeTodo(todo)"
            >
              삭제
            </button>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<script>
import { computed, onMounted, reactive, ref } from "vue";

import {
  TODO_PRIORITIES,
  createTodo,
  deleteTodo,
  fetchTodos,
  updateTodo,
} from "@/lib/collab.js";
import { fetchEmployees } from "@/lib/chat.js";
import { staffAuthState } from "@/lib/staffAuth.js";

const SCOPES = [
  { value: "", label: "전체" },
  { value: "mine", label: "내 할 일" },
];

const STATUSES = [
  { value: "OPEN", label: "진행 중" },
  { value: "DONE", label: "완료" },
  { value: "", label: "모두" },
];

export default {
  name: "AdminChatTodosView",
  setup() {
    const todos = ref([]);
    const employees = ref([]);
    const loading = ref(false);
    const errorMessage = ref("");
    const formOpen = ref(false);
    const creating = ref(false);
    const formError = ref("");
    const filters = reactive({ scope: "", status: "OPEN" });

    const form = reactive({
      title: "",
      assigneeId: "",
      dueDate: "",
      priority: "NORMAL",
      note: "",
    });

    const myId = computed(() => staffAuthState.employee?.id || "");

    const openTodos = computed(() =>
      todos.value.filter((todo) => todo.status === "OPEN")
    );
    const doneTodos = computed(() =>
      todos.value.filter((todo) => todo.status === "DONE")
    );

    async function loadTodos() {
      loading.value = true;
      errorMessage.value = "";

      try {
        const result = await fetchTodos({
          scope: filters.scope,
          status: filters.status,
        });

        todos.value = result?.todos || [];
      } catch (error) {
        errorMessage.value = error?.message || "할 일을 불러오지 못했어요.";
      } finally {
        loading.value = false;
      }
    }

    async function loadEmployees() {
      try {
        const result = await fetchEmployees();

        employees.value = (result?.employees || []).filter(
          (employee) => employee.id !== myId.value
        );
      } catch {
        employees.value = [];
      }
    }

    function setFilter(key, value) {
      filters[key] = value;
      loadTodos();
    }

    function priorityLabel(value) {
      return (
        TODO_PRIORITIES.find((item) => item.value === value)?.label || "보통"
      );
    }

    function isOverdue(todo) {
      if (!todo.dueDate || todo.status === "DONE") return false;

      return todo.dueDate < new Date().toISOString().slice(0, 10);
    }

    function formatDate(value) {
      const date = new Date(value);

      return Number.isNaN(date.getTime())
        ? ""
        : `${date.getMonth() + 1}월 ${date.getDate()}일`;
    }

    async function toggleTodo(todo) {
      try {
        await updateTodo(todo.id, {
          status: todo.status === "DONE" ? "OPEN" : "DONE",
        });
        await loadTodos();
      } catch (error) {
        errorMessage.value = error?.message || "상태를 바꾸지 못했어요.";
      }
    }

    async function removeTodo(todo) {
      if (!window.confirm(`“${todo.title}” 할 일을 삭제할까요?`)) return;

      try {
        await deleteTodo(todo.id);
        await loadTodos();
      } catch (error) {
        errorMessage.value = error?.message || "할 일을 삭제하지 못했어요.";
      }
    }

    async function submitTodo() {
      if (creating.value) return;

      formError.value = "";

      if (!form.title.trim()) {
        formError.value = "할 일 내용을 입력해 주세요.";
        return;
      }

      creating.value = true;

      try {
        await createTodo({
          title: form.title.trim(),
          assigneeId: form.assigneeId || myId.value,
          dueDate: form.dueDate || null,
          priority: form.priority,
          note: form.note,
        });

        form.title = "";
        form.dueDate = "";
        form.note = "";
        form.priority = "NORMAL";
        await loadTodos();
      } catch (error) {
        formError.value = error?.message || "할 일을 추가하지 못했어요.";
      } finally {
        creating.value = false;
      }
    }

    onMounted(async () => {
      await Promise.all([loadTodos(), loadEmployees()]);
    });

    return {
      SCOPES,
      STATUSES,
      TODO_PRIORITIES,
      todos,
      employees,
      loading,
      errorMessage,
      formOpen,
      creating,
      formError,
      filters,
      form,
      openTodos,
      doneTodos,
      loadTodos,
      setFilter,
      priorityLabel,
      isOverdue,
      formatDate,
      toggleTodo,
      removeTodo,
      submitTodo,
    };
  },
};
</script>

<style scoped>
.admin-chat-todos-view {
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
  padding: 6px 12px;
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

.panel {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  padding: 14px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.panel-head h2 {
  margin: 0;
  font-size: 14px;
  color: #f8fafc;
}

.panel-head small {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  font-weight: 400;
}

.mini-button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.85);
  font-size: 11.5px;
  cursor: pointer;
}

.form-body {
  margin-top: 10px;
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
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
}

.primary-button {
  border: 0;
  border-radius: 10px;
  padding: 7px 16px;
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

.modal-error {
  margin: 0 0 8px;
  font-size: 11.5px;
  color: #f87171;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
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

.loading-text {
  margin: 20px 0;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

.todo-list {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.todo-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 10px;
}

.todo-item.overdue {
  border-color: rgba(248, 113, 113, 0.4);
  background: rgba(248, 113, 113, 0.1);
}

.todo-item.done {
  opacity: 0.65;
}

.todo-item.done .todo-title {
  text-decoration: line-through;
}

.todo-check {
  padding-top: 2px;
}

.todo-main {
  flex: 1;
  min-width: 0;
}

.todo-title {
  margin: 0 0 3px;
  font-size: 13px;
  color: #f8fafc;
}

.priority {
  display: inline-block;
  margin-right: 6px;
  border-radius: 6px;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.72);
}

.priority.high {
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}

.priority.low {
  background: rgba(56, 189, 248, 0.14);
  color: #7dd3fc;
}

.todo-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
}

.todo-meta .danger {
  color: #f87171;
  font-weight: 700;
}

.delete-button {
  border: 0;
  background: none;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
  text-decoration: underline;
}

.empty-panel {
  border: 1px dashed rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  padding: 28px;
  text-align: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.45);
}

@media (max-width: 860px) {
  .admin-chat-todos-view {
    padding: 16px 14px calc(20px + env(safe-area-inset-bottom));
  }

  .field-row {
    grid-template-columns: 1fr;
  }

  .filter-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .filter-group {
    width: 100%;
  }

  .filter-button {
    flex: 1;
  }
}
</style>
