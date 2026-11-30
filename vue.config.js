const { defineConfig } = require("@vue/cli-service");

// 로컬 개발(:8080)에서도 직원/손님 쿠키가 1st-party 가 되도록
// /api/staff, /api/admin, /api/guest, /api/payments, /api/points, /api/crm, /api/marketing, /rest/v1 을
// 백엔드(:3000)로 프록시합니다.
// 배포 환경에서는 vercel.json 의 rewrites 가 같은 역할을 합니다.
const API_TARGET =
  process.env.VUE_APP_API_PROXY_TARGET || "http://localhost:3000";

module.exports = defineConfig({
  transpileDependencies: true,
  devServer: {
    proxy: {
      "/api/staff": { target: API_TARGET, changeOrigin: true },
      "/api/admin": { target: API_TARGET, changeOrigin: true },
      "/api/guest": { target: API_TARGET, changeOrigin: true },
      "/api/payments": { target: API_TARGET, changeOrigin: true },
      "/api/points": { target: API_TARGET, changeOrigin: true },
      "/api/crm": { target: API_TARGET, changeOrigin: true },
      "/api/marketing": { target: API_TARGET, changeOrigin: true },
      "/api/chat": { target: API_TARGET, changeOrigin: true },
      "/api/collab": { target: API_TARGET, changeOrigin: true },
      "/rest/v1": { target: API_TARGET, changeOrigin: true },
    },
  },
  pwa: {
    // 홈 화면에 설치했을 때 보이는 이름·아이콘·색상 (public/img/icons/* 참고)
    name: "혼자야",
    shortName: "혼자야",
    themeColor: "#120b16",
    msTileColor: "#120b16",
    appleMobileWebAppCapable: "yes",
    appleMobileWebAppStatusBarStyle: "black",
    iconPaths: {
      faviconSVG: "img/icons/favicon.svg",
      favicon32: "img/icons/favicon-32x32.png",
      favicon16: "img/icons/favicon-16x16.png",
      appleTouchIcon: "img/icons/apple-touch-icon-180x180.png",
      maskIcon: "img/icons/safari-pinned-tab.svg",
      msTileImage: "img/icons/mstile-150x150.png",
    },
    // Installed PWAs launch from `start_url`, which drops `?table=` deep links.
    // `navigate-existing` keeps the clicked URL (query included) when a guest
    // scans a table card while the installed app is already running.
    manifestOptions: {
      lang: "ko",
      description: "혼자야 - 베이프샵 & 혼술바",
      background_color: "#ffffff",
      theme_color: "#120b16",
      launch_handler: { client_mode: "navigate-existing" },
    },
    workboxOptions: {
      // Activate + claim immediately so a long-open kiosk never keeps serving an
      // old bundle, then let registerServiceWorker.js reload the page once.
      skipWaiting: true,
      clientsClaim: true,
      // 사내 메신저 푸시 수신(알림 표시·클릭 이동)을 같은 SW 에 붙입니다.
      importScripts: ["push-sw.js"],
      exclude: [/\.map$/, /img\/icons\//, /favicon\.ico$/, /^manifest.*\.js?$/],
    },
  },
});
