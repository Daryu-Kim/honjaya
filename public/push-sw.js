/* 사내 메신저 푸시 수신 처리.
 *
 * vue.config.js 의 workboxOptions.importScripts 로 생성된 sw.js 안에 포함됩니다.
 * 앱이 꺼져 있어도 여기서 알림을 띄우고, 누르면 해당 대화방으로 이동합니다.
 */
/* eslint-disable no-restricted-globals */

const ICON = "/img/icons/android-chrome-192x192.png";

self.addEventListener("push", (event) => {
  let payload = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "혼자야 사내 메신저";
  const options = {
    body: payload.body || "새 메시지가 도착했어요.",
    tag: payload.tag || "honjaya-chat",
    renotify: true,
    icon: ICON,
    badge: ICON,
    data: { url: payload.url || "/admin/chat" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const notification = event.notification;
  const data = notification.data || {};
  const target = new URL(data.url || "/admin/chat", self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });

      for (const client of windows) {
        if (client.url.startsWith(self.location.origin)) {
          await client.focus();
          client.postMessage({ type: "honjaya-open-chat", url: target });

          return;
        }
      }

      await self.clients.openWindow(target);
    })()
  );
});
