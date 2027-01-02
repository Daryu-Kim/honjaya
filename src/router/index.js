import { createRouter, createWebHistory } from "vue-router";
import HomeView from "../views/HomeView.vue";
import UserMainView from "@/views/User/UserMainView.vue";
import UserOrderView from "@/views/User/UserOrderView.vue";
import UserCartView from "@/views/User/UserCartView.vue";
import UserOrderHistoryView from "@/views/User/UserOrderHistoryView.vue";
import UserOrderCompleteView from "@/views/User/UserOrderCompleteView.vue";
import AdminProductView from "@/views/Admin/AdminProductView.vue";
import AdminProductFormView from "@/views/Admin/AdminProductFormView.vue";
import AdminMenuPrintView from "@/views/Admin/AdminMenuPrintView.vue";
import AdminCategoryView from "@/views/Admin/AdminCategoryView.vue";
import AdminTableView from "@/views/Admin/AdminTableView.vue";
import AdminSeatQrView from "@/views/Admin/AdminSeatQrView.vue";
import AdminPayDisplayView from "@/views/Admin/AdminPayDisplayView.vue";
import AdminRecipeView from "@/views/Admin/AdminRecipeView.vue";
import TabletAdminView from "@/views/Tablet/TabletAdminView.vue";
import PayDisplayView from "@/views/Pay/PayDisplayView.vue";
import TabletOrderView from "@/views/Order/TableOrderView.vue";
import AdminDashboardView from "@/views/Admin/AdminDashboardView.vue";
import AdminAttendanceView from "@/views/Admin/AdminAttendanceView.vue";
import AdminChatBoardView from "@/views/Admin/AdminChatBoardView.vue";
import AdminChatCalendarView from "@/views/Admin/AdminChatCalendarView.vue";
import AdminChatTodosView from "@/views/Admin/AdminChatTodosView.vue";
import AdminQuestsView from "@/views/Admin/AdminQuestsView.vue";
import AdminChatView from "@/views/Admin/AdminChatView.vue";
import AdminContractsView from "@/views/Admin/AdminContractsView.vue";
import AdminAlertsView from "@/views/Admin/AdminAlertsView.vue";
import AdminSalesView from "@/views/Admin/AdminSalesView.vue";
import AdminSeatStatsView from "@/views/Admin/AdminSeatStatsView.vue";
import AdminPaymentHistoryView from "@/views/Admin/AdminPaymentHistoryView.vue";
import AdminPointHistoryView from "@/views/Admin/AdminPointHistoryView.vue";
import AdminPrepaidView from "@/views/Admin/AdminPrepaidView.vue";
import AdminGiftView from "@/views/Admin/AdminGiftView.vue";
import AdminCustomerView from "@/views/Admin/AdminCustomerView.vue";
import AdminMarketingView from "@/views/Admin/AdminMarketingView.vue";
import AdminEmployeeView from "@/views/Admin/AdminEmployeeView.vue";
import AdminDiscordView from "@/views/Admin/AdminDiscordView.vue";
import UnsubscribeView from "@/views/User/UnsubscribeView.vue";
import GiftCardView from "@/views/User/GiftCardView.vue";
import ShopListView from "@/views/User/ShopListView.vue";
import ShopDetailView from "@/views/User/ShopDetailView.vue";
import ReservationCompleteView from "@/views/User/ReservationCompleteView.vue";
import ReservationLookupView from "@/views/User/ReservationLookupView.vue";
import AdminShopView from "@/views/Admin/AdminShopView.vue";
import AdminReservationView from "@/views/Admin/AdminReservationView.vue";
import AdminArcView from "@/views/Admin/AdminArcView.vue";
import AdminArcRoutineView from "@/views/Admin/AdminArcRoutineView.vue";
import AdminArcTrainingView from "@/views/Admin/AdminArcTrainingView.vue";
import AdminArcTrainingGuideView from "@/views/Admin/AdminArcTrainingGuideView.vue";
import AdminArcStockView from "@/views/Admin/AdminArcStockView.vue";
import AdminArcStocktakeView from "@/views/Admin/AdminArcStocktakeView.vue";
import AdminArcPurchaseView from "@/views/Admin/AdminArcPurchaseView.vue";
import AdminArcOtcView from "@/views/Admin/AdminArcOtcView.vue";
import AdminArcSettingsView from "@/views/Admin/AdminArcSettingsView.vue";
import AdminArcConsentView from "@/views/Admin/AdminArcConsentView.vue";
import AdminArcAccessView from "@/views/Admin/AdminArcAccessView.vue";
import AdminArcIncidentView from "@/views/Admin/AdminArcIncidentView.vue";
import AdminArcCareView from "@/views/Admin/AdminArcCareView.vue";
import AdminArcCareListView from "@/views/Admin/AdminArcCareListView.vue";
import AdminArcUsageView from "@/views/Admin/AdminArcUsageView.vue";
import AdminArcExpenseView from "@/views/Admin/AdminArcExpenseView.vue";
import AdminArcQualityView from "@/views/Admin/AdminArcQualityView.vue";
import AdminArcEventsView from "@/views/Admin/AdminArcEventsView.vue";
import AdminArcAssistantView from "@/views/Admin/AdminArcAssistantView.vue";
import AdminArcRequestsView from "@/views/Admin/AdminArcRequestsView.vue";
import AdminArcPermissionsView from "@/views/Admin/AdminArcPermissionsView.vue";
import AdminArcPeopleView from "@/views/Admin/AdminArcPeopleView.vue";
import AdminArcEmergencyPrintView from "@/views/Admin/AdminArcEmergencyPrintView.vue";
import AdminArcMyCardView from "@/views/Admin/AdminArcMyCardView.vue";
import AdminArcVerbalPaperView from "@/views/Admin/AdminArcVerbalPaperView.vue";
import StaffLoginView from "@/views/Staff/StaffLoginView.vue";
import AdminLayout from "@/layouts/AdminLayout.vue";
import { startGlobalBusy } from "@/lib/globalBusy";
import {
  arcHomePath,
  canAccessArc,
  hasArcLanded,
  markArcLanded,
} from "@/lib/arc";
import { hasPermission, loadStaffSession } from "@/lib/staffAuth";

const routes = [
  {
    path: "/",
    name: "home",
    component: HomeView,
  },
  {
    path: "/enter",
    name: "enter",
    component: HomeView,
  },
  {
    path: "/entry",
    name: "entry",
    component: HomeView,
  },
  {
    path: "/user/main",
    name: "user-main",
    component: UserMainView,
  },
  {
    path: "/user/order",
    name: "user-order",
    component: UserOrderView,
  },
  {
    path: "/user/cart",
    name: "user-cart",
    component: UserCartView,
  },
  {
    path: "/user/order-history",
    name: "user-order-history",
    component: UserOrderHistoryView,
  },
  {
    path: "/user/order-complete",
    name: "user-order-complete",
    component: UserOrderCompleteView,
  },
  {
    path: "/staff/login",
    name: "staff-login",
    component: StaffLoginView,
  },
  {
    // 문자에 넣은 수신거부 링크. 로그인 없이 열립니다.
    path: "/unsubscribe",
    name: "unsubscribe",
    component: UnsubscribeView,
  },
  {
    // 선물받은 기프티콘을 확인하는 화면. 로그인 없이 열립니다.
    path: "/gift/:code",
    name: "gift-card",
    component: GiftCardView,
  },
  {
    // 전자담배 예약 판매. 로그인 없이 열립니다(픽업 시 매장에서 신분증 확인).
    path: "/shop",
    name: "shop",
    component: ShopListView,
  },
  {
    path: "/shop/:productId",
    name: "shop-detail",
    component: ShopDetailView,
  },
  {
    path: "/reserve/complete",
    name: "reserve-complete",
    component: ReservationCompleteView,
  },
  {
    path: "/reserve/lookup",
    name: "reserve-lookup",
    component: ReservationLookupView,
  },
  {
    path: "/admin",
    component: AdminLayout,
    meta: { requiresStaff: true },
    children: [
      {
        path: "",
        redirect: "/admin/dashboard",
      },
      {
        path: "dashboard",
        name: "admin-dashboard",
        component: AdminDashboardView,
      },
      {
        // P22 사내 메신저 — 전 직원(chat.use). 방 생성은 사장, 공지는 매니저 이상.
        path: "chat",
        name: "admin-chat",
        component: AdminChatView,
        meta: { permission: "chat.use" },
      },
      {
        path: "chat/calendar",
        name: "admin-chat-calendar",
        component: AdminChatCalendarView,
        meta: { permission: "chat.use" },
      },
      {
        path: "chat/todos",
        name: "admin-chat-todos",
        component: AdminChatTodosView,
        meta: { permission: "chat.use" },
      },
      {
        path: "chat/board",
        name: "admin-chat-board",
        component: AdminChatBoardView,
        meta: { permission: "chat.use" },
      },
      {
        // P23 손님 퀘스트 — 편집은 사장·매니저(quest.manage),
        // 지급 확인은 태블릿에서 전 직원(quest.redeem)이 처리합니다.
        path: "quests",
        name: "admin-quests",
        component: AdminQuestsView,
        meta: { permission: "quest.view" },
      },
      {
        // P15 근태 — 출퇴근 기록은 전 직원(attendance.self)이 열 수 있고,
        // 화면 안에서 권한에 따라 탭이 나뉩니다.
        path: "attendance",
        name: "admin-attendance",
        component: AdminAttendanceView,
        meta: { permission: "attendance.self" },
      },
      {
        // P16 근로계약서 — 내 계약서는 전 직원(contract.self),
        // 전체 목록·작성은 화면 안에서 권한에 따라 탭이 나뉩니다.
        path: "contracts",
        name: "admin-contracts",
        component: AdminContractsView,
        meta: { permission: "contract.self" },
      },
      {
        // P17 업무 알림 문자 — 전 직원(alert.send)이 보낼 수 있습니다.
        path: "alerts",
        name: "admin-alerts",
        component: AdminAlertsView,
        meta: { permission: "alert.send" },
      },
      {
        path: "sales",
        name: "admin-sales",
        component: AdminSalesView,
      },
      {
        path: "seat-stats",
        name: "admin-seat-stats",
        component: AdminSeatStatsView,
        meta: { permission: "sales.view" },
      },
      {
        path: "payments",
        name: "admin-payments",
        component: AdminPaymentHistoryView,
      },
      {
        path: "points",
        name: "admin-points",
        component: AdminPointHistoryView,
      },
      {
        path: "prepaid",
        name: "admin-prepaid",
        component: AdminPrepaidView,
        meta: { permission: "prepaid.view" },
      },
      {
        path: "gifts",
        name: "admin-gifts",
        component: AdminGiftView,
        meta: { permission: "gift.view" },
      },
      {
        path: "shop/products",
        name: "admin-shop",
        component: AdminShopView,
        meta: { permission: "shop.view" },
      },
      {
        path: "shop/reservations",
        name: "admin-shop-reservations",
        component: AdminReservationView,
        meta: { permission: "shop.view" },
      },
      {
        path: "arc",
        name: "admin-arc",
        component: AdminArcView,
        meta: { permission: "arc.view" },
      },
      {
        // AS-CAL-001 월간 운영 루틴. 저장은 서버가 arc.check 로 다시 검사합니다.
        path: "arc/routine",
        name: "admin-arc-routine",
        component: AdminArcRoutineView,
        meta: { permission: "arc.routine" },
      },
      {
        // 월간 교육·OT. 등록·수정은 서버가 ARC 총괄만 허용합니다.
        path: "arc/training",
        name: "admin-arc-training",
        component: AdminArcTrainingView,
        meta: { permission: "arc.training" },
      },
      {
        // 교육자료·구두시험 대비 인쇄용. AS-GDE-001 §15·§16·§17 기반.
        path: "arc/training/guide",
        name: "admin-arc-training-guide",
        component: AdminArcTrainingGuideView,
        meta: { permission: "arc.guide" },
      },
      {
        path: "arc/stock",
        name: "admin-arc-stock",
        component: AdminArcStockView,
        meta: { permission: "arc.stock" },
      },
      {
        path: "arc/stocktakes",
        name: "admin-arc-stocktakes",
        component: AdminArcStocktakeView,
        meta: { permission: "arc.stocktake" },
      },
      {
        path: "arc/purchases",
        name: "admin-arc-purchases",
        component: AdminArcPurchaseView,
        meta: { permission: "arc.purchase" },
      },
      {
        path: "arc/otc",
        name: "admin-arc-otc",
        component: AdminArcOtcView,
        meta: { permission: "arc.otc" },
      },
      {
        // 사용대장. 소모품 사용과 단가·소모금액을 기록합니다.
        path: "arc/usages",
        name: "admin-arc-usages",
        component: AdminArcUsageView,
        meta: { permission: "arc.usage" },
      },
      {
        // 실비정산 대장. 금액·입금 처리는 서버가 arc.expense 로 다시 검사합니다.
        path: "arc/expenses",
        name: "admin-arc-expenses",
        component: AdminArcExpenseView,
        meta: { permission: "arc.expense" },
      },
      {
        path: "arc/consents",
        name: "admin-arc-consents",
        component: AdminArcConsentView,
        meta: { permission: "arc.consent" },
      },
      {
        // 사건 접수 목록. 상세 건강기록 본문은 열리지 않고 사건 메타만 보입니다.
        path: "arc/incidents",
        name: "admin-arc-incidents",
        component: AdminArcIncidentView,
        meta: { permission: "arc.care" },
      },
      {
        // AS-CARE 서식 목록. 사건 접수 목록과 분리해 서식·첨부 상태만 봅니다.
        path: "arc/care",
        name: "admin-arc-care",
        component: AdminArcCareListView,
        meta: { permission: "arc.sensitive" },
      },
      {
        // AS-CARE 상세기록. 서버가 arc.sensitive + 사건별 접근승인을 다시 검사합니다.
        path: "arc/care/:incidentId",
        name: "admin-arc-care-detail",
        component: AdminArcCareView,
        meta: { permission: "arc.sensitive" },
      },
      {
        // 예전 링크 호환용. 사건 접수 화면에서 상세기록으로 바로 들어오던 경로입니다.
        path: "arc/incidents/:incidentId",
        name: "admin-arc-incident-detail",
        component: AdminArcCareView,
        meta: { permission: "arc.care" },
      },
      {
        // 상세 건강기록 열람·승인 화면. 승인 처리는 서버가 arc.approve 로 다시 검사합니다.
        path: "arc/access",
        name: "admin-arc-access",
        component: AdminArcAccessView,
        meta: { permission: "arc.sensitive" },
      },
      {
        path: "arc/settings",
        name: "admin-arc-settings",
        component: AdminArcSettingsView,
        meta: { permission: "arc.admin" },
      },
      {
        // 사후검토·Near Miss·CAPA·재고이상(AS-REC-001 F11~F14). 작성은 서버가 arc.care 로 검사합니다.
        path: "arc/quality",
        name: "admin-arc-quality",
        component: AdminArcQualityView,
        meta: { permission: "arc.quality" },
      },
      {
        // 행사·의료지원(P14J). 행사별 ARC 지원 수준·의료진·체크리스트·고지서 교부.
        path: "arc/events",
        name: "admin-arc-events",
        component: AdminArcEventsView,
        meta: { permission: "arc.event" },
      },
      {
        // ARC 비서(P14N). 최윤희가 하루 일과를 한 화면에서 시작하는 브리핑입니다.
        path: "arc/assistant",
        name: "admin-arc-assistant",
        component: AdminArcAssistantView,
        meta: { permission: "arc.assistant" },
      },
      {
        // 응급안전 메뉴별 권한 관리. 부여·회수는 서버가 총괄 계정만 허용합니다.
        path: "arc/permissions",
        name: "admin-arc-permissions",
        component: AdminArcPermissionsView,
        meta: { permission: "arc.view", arcDirectorOnly: true },
      },
      {
        // 인사카드(직원·사장 관리). 주민등록번호·건강정보·문진이 있어 대표(최윤희) 계정만 열 수 있습니다.
        path: "arc/people",
        name: "admin-arc-people",
        component: AdminArcPeopleView,
        meta: { permission: "arc.view", arcPeopleOnly: true },
      },
      {
        // 119 응급 인계 인쇄. 인사카드의 건강·연락처를 그대로 뽑기 때문에 대표 계정만 열 수 있습니다.
        path: "arc/emergency-print",
        name: "admin-arc-emergency-print",
        component: AdminArcEmergencyPrintView,
        meta: { permission: "arc.view", arcPeopleOnly: true },
      },
      {
        // 구두시험 시험지·교육자용 자료 인쇄 화면. 오직 총괄만 열 수 있습니다.
        path: "arc/verbal-paper",
        name: "admin-arc-verbal-paper",
        component: AdminArcVerbalPaperView,
        meta: { permission: "arc.view", arcDirectorOnly: true },
      },
      {
        // 요청 게시판(P14O). 사장·직원 모두 ARC 대표에게 글을 올릴 수 있어 권한 검사를 두지 않습니다.
        // (응급안전 화면 중 예외이며, 서버도 로그인한 직원이면 열어 줍니다.)
        path: "arc/requests",
        name: "admin-arc-requests",
        component: AdminArcRequestsView,
      },
      {
        // 내 인사카드 항목 열람 요청(P20). 카드 전체는 대표만 보고, 직원은 자기 카드의
        // 필요한 항목만 요청해 승인받습니다. 요청 게시판과 같이 모든 직원이 들어올 수 있습니다.
        path: "arc/my-card",
        name: "admin-arc-my-card",
        component: AdminArcMyCardView,
      },
      {
        path: "customers",
        name: "admin-customers",
        component: AdminCustomerView,
      },
      {
        path: "marketing",
        name: "admin-marketing",
        component: AdminMarketingView,
      },
      {
        path: "products",
        name: "admin-products",
        component: AdminProductView,
      },
      {
        path: "menu-print",
        name: "admin-menu-print",
        component: AdminMenuPrintView,
      },
      {
        path: "recipes",
        name: "admin-recipes",
        component: AdminRecipeView,
      },
      {
        path: "products/create",
        name: "admin-product-create",
        component: AdminProductFormView,
      },
      {
        path: "products/:productId",
        name: "admin-product-edit",
        component: AdminProductFormView,
      },
      {
        path: "categories",
        name: "admin-categories",
        component: AdminCategoryView,
      },
      {
        path: "tables",
        name: "admin-tables",
        component: AdminTableView,
      },
      {
        path: "seat-qr",
        name: "admin-seat-qr",
        component: AdminSeatQrView,
        meta: { permission: "table.view" },
      },
      {
        // 손님 결제 태블릿(P24) 연결·관리.
        path: "pay-display",
        name: "admin-pay-display",
        component: AdminPayDisplayView,
        meta: { permission: "payment.view" },
      },
      {
        // 사장 전용. 메뉴에서도 employee.manage 권한이 없으면 숨깁니다.
        path: "employees",
        name: "admin-employees",
        component: AdminEmployeeView,
        meta: { permission: "employee.manage" },
      },
      {
        // 봇이 꺼져 있어도 화면 자체는 열립니다(백업 이력은 DB 에 남아 있음).
        path: "discord",
        name: "admin-discord",
        component: AdminDiscordView,
        meta: { permission: "discord.view" },
      },
    ],
  },
  {
    // 손님 결제 태블릿(P24). 직원 로그인 없이 기기 쿠키로만 동작합니다.
    path: "/pay",
    name: "pay-display",
    component: PayDisplayView,
  },
  {
    path: "/tablet",
    name: "tablet-admin",
    component: TabletAdminView,
    meta: { requiresStaff: true },
  },
  {
    // 테이블오더용 태블릿. 직원 로그인 없이 테이블 번호로만 주문합니다.
    path: "/table-order",
    name: "table-order",
    component: TabletOrderView,
  },
];

const router = createRouter({
  history: createWebHistory(process.env.BASE_URL),
  routes,
});

// 직원 전용 화면(/admin, /tablet)은 세션 쿠키를 확인한 뒤에만 통과시킵니다.
// 화면을 그린 뒤에 막으면 데이터가 잠깐 노출되므로 라우터 단계에서 먼저 검사합니다.
router.beforeEach(async (to) => {
  const requiresStaff = to.matched.some((record) => record.meta?.requiresStaff);

  if (!requiresStaff) {
    return true;
  }

  const employee = await loadStaffSession();

  if (employee) {
    // 응급안전관리센터는 arc.view 권한이 있으면 누구나 들어갈 수 있습니다.
    // (권한 관리에서 arc.view 를 끄면 이 화면들은 모두 막힙니다.)
    // 단, 요청 게시판과 내 인사카드 열람 요청은 권한과 무관하게 모든 직원이 쓸 수 있어 예외입니다.
    if (
      to.path.startsWith("/admin/arc") &&
      !to.path.startsWith("/admin/arc/requests") &&
      !to.path.startsWith("/admin/arc/my-card") &&
      !canAccessArc(employee)
    ) {
      return { path: "/admin/dashboard" };
    }

    // 화면 단위 권한(meta.permission)이 있으면 라우터에서 먼저 막습니다.
    const requiredPermission = to.matched
      .map((record) => record.meta?.permission)
      .filter(Boolean)
      .pop();

    if (requiredPermission && !hasPermission(requiredPermission)) {
      return { path: "/admin/dashboard" };
    }

    // 응급안전 권한 관리는 총괄 계정(최윤희)만 열 수 있습니다. (서버도 같은 기준으로 403)
    if (
      to.matched.some((record) => record.meta?.arcDirectorOnly) &&
      !employee.isArcDirector
    ) {
      return { path: "/admin/arc" };
    }

    // 인사카드는 총괄 중에서도 대표 계정만 열 수 있습니다. (서버도 같은 기준으로 403)
    if (
      to.matched.some((record) => record.meta?.arcPeopleOnly) &&
      !employee.canManagePeople
    ) {
      return { path: "/admin/arc" };
    }

    // 응급안전관리센터 총괄 계정(yoonhee1021)은 관리자 화면 첫 진입을 ARC 로 보냅니다.
    if (!hasArcLanded()) {
      markArcLanded();

      const arcHome = arcHomePath(employee);

      if (arcHome && to.path === "/admin/dashboard") {
        return { path: arcHome };
      }
    }

    return true;
  }

  return {
    path: "/staff/login",
    query: to.fullPath && to.fullPath !== "/" ? { redirect: to.fullPath } : {},
  };
});

let releaseRouteBusy = null;

router.beforeEach(() => {
  if (releaseRouteBusy) {
    return false;
  }

  releaseRouteBusy = startGlobalBusy("화면을 이동하는 중이에요.");
  return true;
});

router.afterEach(() => {
  if (releaseRouteBusy) {
    releaseRouteBusy();
    releaseRouteBusy = null;
  }
});

router.onError(() => {
  if (releaseRouteBusy) {
    releaseRouteBusy();
    releaseRouteBusy = null;
  }
});

export default router;
