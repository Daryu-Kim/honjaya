// P22 — 팀 캘린더 · 할 일 · 게시판 API 도우미.
import { apiGet, apiPatch, apiPost, apiRequest } from "@/lib/api.js";

export const EVENT_COLORS = [
  { value: "blue", label: "파랑", hex: "#2563eb" },
  { value: "green", label: "초록", hex: "#059669" },
  { value: "amber", label: "주황", hex: "#d97706" },
  { value: "rose", label: "빨강", hex: "#e11d48" },
  { value: "violet", label: "보라", hex: "#7c3aed" },
  { value: "slate", label: "회색", hex: "#475569" },
];

export const REMIND_OPTIONS = [
  { value: 0, label: "알림 없음" },
  { value: 10, label: "10분 전" },
  { value: 30, label: "30분 전" },
  { value: 60, label: "1시간 전" },
  { value: 1440, label: "하루 전" },
];

export const BOARD_CATEGORIES = [
  { value: "NOTICE", label: "공지" },
  { value: "GENERAL", label: "일반" },
  { value: "DATA", label: "자료" },
];

export const TODO_PRIORITIES = [
  { value: "LOW", label: "낮음" },
  { value: "NORMAL", label: "보통" },
  { value: "HIGH", label: "높음" },
];

export function fetchCollabSummary() {
  return apiGet("/api/collab/summary");
}

// ── 팀 캘린더 ───────────────────────────────────────────────────────────────
export function fetchEvents({ from, to, roomId } = {}) {
  const query = new URLSearchParams();

  if (from) query.set("from", from);
  if (to) query.set("to", to);
  if (roomId) query.set("roomId", roomId);

  const text = query.toString();

  return apiGet(`/api/collab/events${text ? `?${text}` : ""}`);
}

export function createEvent(payload) {
  return apiPost("/api/collab/events", payload);
}

export function updateEvent(eventId, payload) {
  return apiPatch(`/api/collab/events/${encodeURIComponent(eventId)}`, payload);
}

export function deleteEvent(eventId) {
  return apiRequest(`/api/collab/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
  });
}

export function respondEvent(eventId, status) {
  return apiPost(`/api/collab/events/${encodeURIComponent(eventId)}/respond`, {
    status,
  });
}

// ── 할 일 ───────────────────────────────────────────────────────────────────
export function fetchTodos({ scope = "", roomId = "", status = "" } = {}) {
  const query = new URLSearchParams();

  if (scope) query.set("scope", scope);
  if (roomId) query.set("roomId", roomId);
  if (status) query.set("status", status);

  const text = query.toString();

  return apiGet(`/api/collab/todos${text ? `?${text}` : ""}`);
}

export function createTodo(payload) {
  return apiPost("/api/collab/todos", payload);
}

export function updateTodo(todoId, payload) {
  return apiPatch(`/api/collab/todos/${encodeURIComponent(todoId)}`, payload);
}

export function deleteTodo(todoId) {
  return apiRequest(`/api/collab/todos/${encodeURIComponent(todoId)}`, {
    method: "DELETE",
  });
}

// ── 게시판 ──────────────────────────────────────────────────────────────────
export function fetchPosts({ category = "", keyword = "" } = {}) {
  const query = new URLSearchParams();

  if (category) query.set("category", category);
  if (keyword) query.set("keyword", keyword);

  const text = query.toString();

  return apiGet(`/api/collab/board${text ? `?${text}` : ""}`);
}

export function fetchPost(postId) {
  return apiGet(`/api/collab/board/${encodeURIComponent(postId)}`);
}

export function createPost(payload) {
  return apiPost("/api/collab/board", payload);
}

export function updatePost(postId, payload) {
  return apiPatch(`/api/collab/board/${encodeURIComponent(postId)}`, payload);
}

export function deletePost(postId) {
  return apiRequest(`/api/collab/board/${encodeURIComponent(postId)}`, {
    method: "DELETE",
  });
}

export function addComment(postId, body) {
  return apiPost(`/api/collab/board/${encodeURIComponent(postId)}/comments`, {
    body,
  });
}

export function deleteComment(commentId) {
  return apiRequest(`/api/collab/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}
