// 관리자 좌석 체크인 통계 API.
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import { getSeatCheckinStats } from "../../seatCheckins.js";

export function registerSeatCheckinRoutes(app) {
  const requireSalesView = createStaffGuard(PERMISSIONS.SALES_VIEW);

  app.get(
    "/api/admin/seat-checkins/stats",
    { preHandler: requireSalesView },
    async (request) => {
      const query = request.query || {};

      return getSeatCheckinStats({
        from: query.from,
        to: query.to,
      });
    }
  );
}
