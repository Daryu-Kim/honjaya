// 사내 메신저 웹 푸시.
//
//   * 알림 권한 요청은 "사용자 클릭" 안에서만 브라우저가 허용합니다.
//     그래서 관리자 대시보드의 알림 카드 버튼에서 이 함수를 호출합니다.
//   * 권한을 거부(denied)하면 브라우저 설정에서 직접 풀어야 하고,
//     사이트는 다시 물어볼 수 없습니다 → 화면에서 안내 문구를 보여줍니다.
import { apiGet, apiPost } from "@/lib/api.js";

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function pushPermission() {
  if (!pushSupported()) {
    return "unsupported";
  }

  return Notification.permission;
}

function urlBase64ToUint8Array(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);

  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }

  return output;
}

async function activeRegistration() {
  // register-service-worker 가 등록한 sw.js 를 그대로 씁니다.
  if (navigator.serviceWorker.controller) {
    return navigator.serviceWorker.ready;
  }

  await navigator.serviceWorker.register("/sw.js").catch(() => null);

  return navigator.serviceWorker.ready;
}

export async function fetchPushConfig() {
  return apiGet("/api/chat/push/config");
}

/**
 * 알림 권한을 요청하고 구독을 서버에 저장합니다.
 * 반환값: { state: "granted" | "denied" | "default" | "unsupported" | "error", message }
 */
export async function enablePush() {
  if (!pushSupported()) {
    return {
      state: "unsupported",
      message:
        "이 브라우저는 알림을 지원하지 않아요. 아이폰은 홈 화면에 앱을 설치한 뒤에 알림을 켤 수 있어요.",
    };
  }

  const config = await fetchPushConfig();

  if (!config.enabled || !config.publicKey) {
    return {
      state: "error",
      message:
        "서버에 알림 키가 아직 준비되지 않았어요. 잠시 뒤 다시 시도해 주세요.",
    };
  }

  let permission = Notification.permission;

  if (permission === "default") {
    permission = await Notification.requestPermission();
  }

  if (permission === "denied") {
    return {
      state: "denied",
      message:
        "브라우저가 알림을 막고 있어요. 주소창 왼쪽 자물쇠(사이트 설정)에서 알림을 '허용'으로 바꾼 뒤 다시 눌러 주세요.",
    };
  }

  if (permission !== "granted") {
    return {
      state: "default",
      message: "알림 권한을 허용하지 않아 알림이 오지 않습니다.",
    };
  }

  try {
    const registration = await activeRegistration();
    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      });
    }

    await apiPost("/api/chat/push/subscribe", {
      subscription: subscription.toJSON(),
    });
    await apiPost("/api/chat/push/prefs", { enabled: true, pushEnabled: true });

    return {
      state: "granted",
      message: "알림을 켰어요. 새 메시지가 오면 바로 알려 드립니다.",
    };
  } catch (error) {
    return {
      state: "error",
      message:
        error?.message || "알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    };
  }
}

export async function disablePush() {
  if (!pushSupported()) {
    return;
  }

  const registration = await navigator.serviceWorker.ready.catch(() => null);
  const subscription = await registration?.pushManager.getSubscription();

  if (subscription) {
    await apiPost("/api/chat/push/unsubscribe", {
      endpoint: subscription.endpoint,
    }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  }

  await apiPost("/api/chat/push/prefs", {
    enabled: false,
    pushEnabled: false,
  }).catch(() => {});
}

export async function updatePushPrefs({ enabled, pushEnabled }) {
  return apiPost("/api/chat/push/prefs", { enabled, pushEnabled });
}

export async function sendTestPush() {
  return apiPost("/api/chat/push/test", {});
}
