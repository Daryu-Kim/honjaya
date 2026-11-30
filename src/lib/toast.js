// 사내 메신저 공용 토스트.
//
//   * 앱이 열려 있을 때 새 메시지를 화면 구석에 띄웁니다(카카오톡 느낌).
//   * 앱이 꺼져 있을 때는 service worker 의 Web Push 가 알립니다.
import { reactive } from "vue";

export const toastState = reactive({ items: [] });

const MAX_ITEMS = 4;
const DURATION_MS = 5000;

let seq = 0;

export function pushToast({
  title = "",
  body = "",
  roomId = "",
  tone = "chat",
  avatar = "",
} = {}) {
  const id = ++seq;

  toastState.items.unshift({ id, title, body, roomId, tone, avatar });

  if (toastState.items.length > MAX_ITEMS) {
    toastState.items.length = MAX_ITEMS;
  }

  setTimeout(() => dismissToast(id), DURATION_MS);

  return id;
}

export function dismissToast(id) {
  const index = toastState.items.findIndex((item) => item.id === id);

  if (index >= 0) {
    toastState.items.splice(index, 1);
  }
}

export function clearToasts() {
  toastState.items.length = 0;
}
