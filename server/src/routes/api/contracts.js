// P16 — 전자 근로계약서 API.
//
//   * 본인 계약서 확인·서명: contract.self (전 직원 기본)
//   * 전체 목록·상세 열람: contract.view (사장·최윤희 기본)
//   * 작성·수정·발송·취소·첨부 삭제·기본값: contract.manage
//
// 서명은 본인 계정 로그인 상태에서만 가능합니다(공개 링크 없음).
import { PERMISSIONS } from "../../auth/permissions.js";
import { createStaffGuard } from "../../auth/sessions.js";
import {
  addContractFile,
  cancelContract,
  contractSummaryFor,
  createContract,
  deleteContractFile,
  getContract,
  getContractSettings,
  getMyContracts,
  listContractEmployees,
  listContracts,
  readContractFile,
  sendContract,
  signContract,
  updateContract,
  updateContractSettings,
} from "../../contracts.js";

function readBody(request) {
  return request.body && typeof request.body === "object" ? request.body : {};
}

function clientIp(request) {
  return request.ip || "";
}

export function registerContractRoutes(app) {
  const requireSelf = createStaffGuard(PERMISSIONS.CONTRACT_SELF);
  const requireView = createStaffGuard(PERMISSIONS.CONTRACT_VIEW);
  const requireManage = createStaffGuard(PERMISSIONS.CONTRACT_MANAGE);

  // 내 계약서 + (권한이 있으면) 팀 현황 요약.
  app.get("/api/contracts/me", { preHandler: requireSelf }, async (request) => ({
    rows: await getMyContracts(request.staff.employee),
    summary: await contractSummaryFor(request.staff.employee),
  }));

  // 계약서 작성 대상 직원 목록(계약 관리 권한자용 · 개인정보 최소 항목만).
  app.get(
    "/api/contracts/employees",
    { preHandler: requireManage },
    async (request) => ({
      rows: await listContractEmployees(request.staff.employee),
    })
  );

  app.get("/api/contracts/settings", { preHandler: requireView }, async () => ({
    settings: await getContractSettings(),
  }));

  app.patch(
    "/api/contracts/settings",
    { preHandler: requireManage },
    async (request) => ({
      settings: await updateContractSettings(
        readBody(request),
        request.staff.employee,
        clientIp(request)
      ),
    })
  );

  app.get("/api/contracts", { preHandler: requireView }, async (request) => {
    const query = request.query || {};

    return {
      rows: await listContracts(
        {
          status: String(query.status ?? ""),
          employeeId: String(query.employeeId ?? ""),
          limit: query.limit,
        },
        request.staff.employee
      ),
    };
  });

  app.get("/api/contracts/:id", { preHandler: requireSelf }, async (request) => ({
    contract: await getContract(request.params.id, request.staff.employee),
  }));

  app.post("/api/contracts", { preHandler: requireManage }, async (request) => ({
    contract: await createContract(
      readBody(request),
      request.staff.employee,
      clientIp(request)
    ),
  }));

  app.patch("/api/contracts/:id", { preHandler: requireManage }, async (request) => ({
    contract: await updateContract(
      request.params.id,
      readBody(request),
      request.staff.employee,
      clientIp(request)
    ),
  }));

  app.post(
    "/api/contracts/:id/send",
    { preHandler: requireManage },
    async (request) => ({
      contract: await sendContract(
        request.params.id,
        request.staff.employee,
        clientIp(request)
      ),
    })
  );

  app.post("/api/contracts/:id/sign", { preHandler: requireSelf }, async (request) => ({
    contract: await signContract(
      request.params.id,
      readBody(request),
      request.staff.employee,
      clientIp(request)
    ),
  }));

  app.post(
    "/api/contracts/:id/cancel",
    { preHandler: requireManage },
    async (request) => ({
      contract: await cancelContract(
        request.params.id,
        readBody(request),
        request.staff.employee,
        clientIp(request)
      ),
    })
  );

  app.post(
    "/api/contracts/:id/files",
    { preHandler: requireSelf },
    async (request) => ({
      file: await addContractFile(
        request.params.id,
        readBody(request),
        request.staff.employee,
        clientIp(request)
      ),
    })
  );

  app.get(
    "/api/contracts/:id/files/:fileId",
    { preHandler: requireSelf },
    async (request, reply) => {
      const file = await readContractFile(
        request.params.id,
        request.params.fileId,
        request.staff.employee,
        clientIp(request)
      );

      return reply
        .header("content-type", file.mime)
        .header(
          "content-disposition",
          `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`
        )
        .header("cache-control", "no-store")
        .send(file.buffer);
    }
  );

  app.delete(
    "/api/contracts/:id/files/:fileId",
    { preHandler: requireManage },
    async (request) => ({
      result: await deleteContractFile(
        request.params.id,
        request.params.fileId,
        request.staff.employee,
        clientIp(request)
      ),
    })
  );
}
