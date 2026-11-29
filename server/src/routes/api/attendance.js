// P15 — 직원 근태(출퇴근) API.
//
//   * 본인 출퇴근·조회: attendance.self (전 직원 기본)
//   * 전체 조회: attendance.view (사장·최윤희 기본)
//   * 대리 기록·정정 승인·설정: attendance.manage
//
// 시각은 서버가 정합니다. 화면(기기)은 위치 좌표만 보내고, 거리 판정도 서버가 합니다.
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import {
  attendanceForEmployee,
  clockIn,
  clockOut,
  decideCorrection,
  getSettings,
  listCorrections,
  listRecords,
  listToday,
  requestCorrection,
  saveRecord,
  summarizeMonth,
  updateSettings,
} from "../../attendance.js";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function clientIp(request) {
  return request.ip || "";
}

export function registerAttendanceRoutes(app) {
  const requireSelf = createStaffGuard(PERMISSIONS.ATTENDANCE_SELF);
  const requireView = createStaffGuard(PERMISSIONS.ATTENDANCE_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.ATTENDANCE_MANAGE);

  // 대시보드 카드가 이 하나만 호출합니다(오늘 상태 + 이번 달/주 합계).
  app.get("/api/attendance/me", { preHandler: requireSelf }, async (request) => {
    const employee = request.staff.employee;
    const canSeeOthers = employee.permissions.includes(PERMISSIONS.ATTENDANCE_VIEW);

    return attendanceForEmployee(employee, { includeColleagues: canSeeOthers });
  });

  app.post("/api/attendance/clock-in", { preHandler: requireSelf }, async (request) => {
    const record = await clockIn(readBody(request), request.staff.employee, clientIp(request));

    return { record };
  });

  app.post("/api/attendance/clock-out", { preHandler: requireSelf }, async (request) => {
    const record = await clockOut(readBody(request), request.staff.employee, clientIp(request));

    return { record };
  });

  app.get("/api/attendance/today", { preHandler: requireView }, async () => ({
    rows: await listToday(),
  }));

  app.get("/api/attendance/records", { preHandler: requireView }, async (request) => {
    const query = request.query || {};

    return {
      rows: await listRecords({
        from: String(query.from ?? ""),
        to: String(query.to ?? ""),
        employeeId: String(query.employeeId ?? ""),
      }),
    };
  });

  app.get("/api/attendance/summary", { preHandler: requireView }, async (request) => {
    const query = request.query || {};

    return { rows: await summarizeMonth(String(query.month ?? "")) };
  });

  app.get("/api/attendance/settings", { preHandler: requireView }, async () => ({
    settings: await getSettings(),
  }));

  app.patch(
    "/api/attendance/settings",
    { preHandler: requireManage },
    async (request) => ({
      settings: await updateSettings(
        readBody(request),
        request.staff.employee,
        clientIp(request)
      ),
    })
  );

  // 관리자 대리 기록(위치 확인이 안 되는 직원을 사장·최윤희가 대신 기록).
  app.put("/api/attendance/records", { preHandler: requireManage }, async (request) => ({
    record: await saveRecord(readBody(request), request.staff.employee, clientIp(request)),
  }));

  // 본인 정정 요청 목록. view 권한이 없으면 자기 것만 보입니다.
  app.get("/api/attendance/corrections", { preHandler: requireSelf }, async (request) => {
    const employee = request.staff.employee;
    const canSeeAll = employee.permissions.includes(PERMISSIONS.ATTENDANCE_VIEW);
    const query = request.query || {};

    return {
      rows: await listCorrections({
        status: String(query.status ?? ""),
        employeeId: canSeeAll ? null : employee.id,
      }),
    };
  });

  app.post(
    "/api/attendance/corrections",
    { preHandler: requireSelf },
    async (request) => ({
      correction: await requestCorrection(
        readBody(request),
        request.staff.employee,
        clientIp(request)
      ),
    })
  );

  app.post(
    "/api/attendance/corrections/:id/decide",
    { preHandler: requireManage },
    async (request) => ({
      correction: await decideCorrection(
        String(request.params?.id || "").trim(),
        readBody(request),
        request.staff.employee,
        clientIp(request)
      ),
    })
  );
}
