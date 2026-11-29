// P16 · 전자 근로계약서.
//
// 원칙
//   * 계약서 본문은 화면에서 만든 표준 서식 + 사업주가 입력한 근로조건입니다.
//     근로기준법 제17조 필수 기재사항(임금·소정근로시간·휴일·연차·근무장소·업무)을
//     빠뜨리지 않도록 필수 검사를 서버에서 합니다.
//   * 주민등록번호는 받지도 저장하지도 않습니다(신분 확인은 첨부 사본으로).
//   * 서명은 본인 계정 로그인 상태에서만 가능하고, 서명 후 본문은 고칠 수 없습니다.
//   * 서명 시 본문 지문(sha256)을 남겨 출력 사본과 대조할 수 있게 합니다.
//   * 첨부(주민등록증·통장 사본)는 암호화해서 디스크에만 저장하고, 내려받기는
//     계약 당사자와 계약 관리 권한자만 가능합니다. 모든 열람/변경은 감사 로그에 남깁니다.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { writeAuditLog } from "./auth/audit.js";
import { decryptBuffer, encryptBuffer } from "./contractCrypto.js";
import { pool } from "./db.js";
import { HttpError, badRequest } from "./http/errors.js";

export const CONTRACT_STATUSES = ["DRAFT", "SENT", "SIGNED", "CANCELLED"];

export const CONTRACT_STATUS_LABELS = {
  DRAFT: "작성 중",
  SENT: "확인 대기",
  SIGNED: "서명 완료",
  CANCELLED: "취소",
};

export const CONTRACT_TYPES = ["PERMANENT", "FIXED_TERM"];
export const WAGE_TYPES = ["HOURLY", "DAILY", "MONTHLY"];
export const CONTRACT_FILE_KINDS = ["ID_CARD", "BANK_BOOK", "ETC"];

export const CONTRACT_FILE_KIND_LABELS = {
  ID_CARD: "주민등록증 사본",
  BANK_BOOK: "통장 사본",
  ETC: "기타 서류",
};

export const WORK_DAY_LABELS = {
  MON: "월",
  TUE: "화",
  WED: "수",
  THU: "목",
  FRI: "금",
  SAT: "토",
  SUN: "일",
};

// 첨부는 base64 로 받습니다. Fastify bodyLimit 이 8MB 이므로 4/3 팽창을 감안해
// 원본 5MB 까지만 허용합니다.
const MAX_FILE_BYTES = 5 * 1024 * 1024;

// 첨부는 서류 사본(사진 스캔 · PDF)만 필요합니다.
const EXTENSION_MIME = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
};

function filesRoot() {
  const configured = String(process.env.CONTRACT_FILES_DIR || "").trim();

  return path.resolve(
    configured || path.resolve(process.cwd(), "contract-files")
  );
}

function toDateString(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    return value.slice(0, 10);
  }

  // pg 는 date 컬럼을 "로컬 자정" JS Date 로 돌려줍니다. UTC 로 읽으면 하루 밀립니다.
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function text(value, max = 200) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .trim()
    .slice(0, max);
}

function oneOf(value, allowed, label, fallback = "") {
  const raw = String(value ?? "").trim().toUpperCase();

  if (!raw) {
    return fallback;
  }

  if (!allowed.includes(raw)) {
    throw badRequest(`${label} 값이 올바르지 않아요.`);
  }

  return raw;
}

function integerOrZero(value, label, max = 100000000) {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  const number = Number(String(value).replace(/[^\d-]/g, ""));

  if (!Number.isFinite(number) || number < 0 || number > max) {
    throw badRequest(`${label} 값이 올바르지 않아요.`);
  }

  return Math.round(number);
}

function dateOrNull(value, label) {
  const raw = String(value ?? "").trim();

  if (!raw) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw badRequest(`${label} 날짜는 YYYY-MM-DD 형식으로 입력해 주세요.`);
  }

  const [year, month, day] = raw.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);

  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    throw badRequest(`${label} 날짜가 달력에 없는 날짜예요.`);
  }

  return raw;
}

function timeOrEmpty(value, label) {
  const raw = String(value ?? "").trim();

  if (!raw) {
    return "";
  }

  const match = /^(\d{1,2}):(\d{2})$/.exec(raw);

  if (!match) {
    throw badRequest(`${label} 시각은 HH:MM 형식으로 입력해 주세요.`);
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);

  if (hour > 23 || minute > 59) {
    throw badRequest(`${label} 시각이 올바르지 않아요.`);
  }

  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

function normalizeWorkDays(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  const unique = [];

  for (const item of value) {
    const day = String(item ?? "")
      .trim()
      .toUpperCase();

    if (!day) continue;

    if (!WORK_DAY_LABELS[day]) {
      throw badRequest("근무 요일 값이 올바르지 않아요.");
    }

    if (!unique.includes(day)) {
      unique.push(day);
    }
  }

  return ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].filter((day) =>
    unique.includes(day)
  );
}

function mapSettings(row) {
  return {
    businessName: row?.business_name ?? "혼자야",
    businessOwnerName: row?.business_owner_name ?? "",
    businessRegistrationNo: row?.business_registration_no ?? "",
    businessAddress: row?.business_address ?? "",
    businessPhone: row?.business_phone ?? "",
    defaultWorkplace: row?.default_workplace ?? "혼자야",
    updatedBy: row?.updated_by ?? "",
    updatedAt: row?.updated_at ?? null,
  };
}

function mapContract(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    contractNo: row.contract_no,
    employeeId: row.employee_id,
    employeeName: row.employee_name ?? "",
    employeeLoginId: row.employee_login_id ?? "",
    status: row.status,
    statusLabel: CONTRACT_STATUS_LABELS[row.status] || row.status,
    employerName: row.employer_name ?? "",
    businessName: row.business_name ?? "",
    businessOwnerName: row.business_owner_name ?? "",
    businessRegistrationNo: row.business_registration_no ?? "",
    businessAddress: row.business_address ?? "",
    businessPhone: row.business_phone ?? "",
    contractType: row.contract_type,
    workplace: row.workplace ?? "",
    jobDescription: row.job_description ?? "",
    workStartDate: toDateString(row.work_start_date),
    workEndDate: toDateString(row.work_end_date),
    workDays: Array.isArray(row.work_days) ? row.work_days : [],
    workStartTime: row.work_start_time ?? "",
    workEndTime: row.work_end_time ?? "",
    breakMinutes: Number(row.break_minutes ?? 0),
    weeklyHoliday: row.weekly_holiday ?? "",
    wageType: row.wage_type,
    wageAmount: Number(row.wage_amount ?? 0),
    payday: row.payday ?? "",
    payMethod: row.pay_method ?? "",
    insuranceEmployment: Boolean(row.insurance_employment),
    insuranceIndustrial: Boolean(row.insurance_industrial),
    insuranceHealth: Boolean(row.insurance_health),
    insurancePension: Boolean(row.insurance_pension),
    annualLeaveNote: row.annual_leave_note ?? "",
    probationNote: row.probation_note ?? "",
    specialTerms: row.special_terms ?? "",
    createdBy: row.created_by ?? "",
    createdByName: row.created_by_name ?? "",
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
    sentAt: row.sent_at ?? null,
    sentBy: row.sent_by ?? "",
    signedAt: row.signed_at ?? null,
    signedName: row.signed_name ?? "",
    signedIp: row.signed_ip ?? "",
    signedBodyHash: row.signed_body_hash ?? "",
    cancelledAt: row.cancelled_at ?? null,
    cancelReason: row.cancel_reason ?? "",
  };
}

function mapFile(row) {
  return {
    id: row.id,
    contractId: row.contract_id,
    kind: row.kind,
    kindLabel: CONTRACT_FILE_KIND_LABELS[row.kind] || row.kind,
    fileName: row.file_name ?? "",
    mime: row.mime ?? "",
    bytes: Number(row.bytes ?? 0),
    note: row.note ?? "",
    uploadedBy: row.uploaded_by ?? "",
    uploadedByName: row.uploaded_by_name ?? "",
    createdAt: row.created_at ?? null,
  };
}

// 서명 시점 지문에 넣을 값. 순서를 고정해 같은 내용이면 같은 해시가 나오게 합니다.
function canonicalBody(contract) {
  const fields = [
    contract.contractNo,
    contract.employeeName,
    contract.employeeLoginId,
    contract.businessName,
    contract.businessOwnerName,
    contract.businessRegistrationNo,
    contract.businessAddress,
    contract.businessPhone,
    contract.contractType,
    contract.workplace,
    contract.jobDescription,
    contract.workStartDate || "",
    contract.workEndDate || "",
    (contract.workDays || []).join(","),
    contract.workStartTime,
    contract.workEndTime,
    contract.breakMinutes,
    contract.weeklyHoliday,
    contract.wageType,
    contract.wageAmount,
    contract.payday,
    contract.payMethod,
    contract.insuranceEmployment ? "Y" : "N",
    contract.insuranceIndustrial ? "Y" : "N",
    contract.insuranceHealth ? "Y" : "N",
    contract.insurancePension ? "Y" : "N",
    contract.annualLeaveNote,
    contract.probationNote,
    contract.specialTerms,
  ];

  return fields.map((value) => String(value ?? "")).join("\u001f");
}

export function contractBodyHash(contract) {
  return createHash("sha256").update(canonicalBody(contract)).digest("hex");
}

function requireManage(employee) {
  const permissions = Array.isArray(employee?.permissions)
    ? employee.permissions
    : [];

  if (
    employee?.role !== "OWNER" &&
    employee?.role !== "MANAGER" &&
    !permissions.includes("contract.manage")
  ) {
    throw new HttpError(
      403,
      "HJ403",
      "근로계약서 작성·발송은 계약 관리 권한이 있는 사람만 할 수 있어요."
    );
  }
}

function requireViewAll(employee) {
  const permissions = Array.isArray(employee?.permissions)
    ? employee.permissions
    : [];

  if (
    employee?.role !== "OWNER" &&
    employee?.role !== "MANAGER" &&
    !permissions.includes("contract.view")
  ) {
    throw new HttpError(
      403,
      "HJ403",
      "다른 사람의 근로계약서는 계약 열람 권한이 있는 사람만 볼 수 있어요."
    );
  }
}

export function canManageContracts(employee) {
  try {
    requireManage(employee);

    return true;
  } catch {
    return false;
  }
}

export function canViewAllContracts(employee) {
  try {
    requireViewAll(employee);

    return true;
  } catch {
    return false;
  }
}

// ── 기본값 ─────────────────────────────────────────────────────────────────
export async function getContractSettings() {
  const { rows } = await pool.query(
    `select * from public.staff_contract_settings where id = true`
  );

  return mapSettings(rows[0]);
}

export async function updateContractSettings(input = {}, employee = null, ip = "") {
  requireManage(employee);

  const { rows } = await pool.query(
    `update public.staff_contract_settings
        set business_name = $1,
            business_owner_name = $2,
            business_registration_no = $3,
            business_address = $4,
            business_phone = $5,
            default_workplace = $6,
            updated_by = $7,
            updated_at = now()
      where id = true
      returning *`,
    [
      text(input.businessName, 100) || "혼자야",
      text(input.businessOwnerName, 60),
      text(input.businessRegistrationNo, 40),
      text(input.businessAddress, 200),
      text(input.businessPhone, 40),
      text(input.defaultWorkplace, 100) || "혼자야",
      employee?.name || employee?.loginId || "",
    ]
  );

  await writeAuditLog({
    employee,
    action: "CONTRACT_SETTINGS_UPDATE",
    targetType: "contract_settings",
    targetId: "default",
    detail: { businessName: text(input.businessName, 100) },
    ip,
  });

  return mapSettings(rows[0]);
}

// ── 직원 목록(계약서 작성 대상) ─────────────────────────────────────────────
// /api/admin/employees 는 사장 전용이라, 계약 관리 권한이 있으면 이름과 아이디만
// 골라 볼 수 있는 가벼운 목록을 따로 제공합니다(개인정보 최소 노출).
export async function listContractEmployees(employee) {
  requireManage(employee);

  const { rows } = await pool.query(
    `select e.id,
            e.name,
            e.login_id,
            e.role,
            e.title,
            e.is_active,
            c.status            as latest_status,
            c.contract_no       as latest_contract_no,
            c.signed_at         as latest_signed_at
       from public.employees e
       left join lateral (
         select status, contract_no, signed_at
           from public.staff_contracts
          where employee_id = e.id
          order by created_at desc
          limit 1
       ) c on true
      order by (e.role = 'OWNER') asc, e.is_active desc, e.name asc`
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name ?? "",
    loginId: row.login_id ?? "",
    role: row.role ?? "STAFF",
    title: row.title ?? "",
    isActive: Boolean(row.is_active),
    latestStatus: row.latest_status ?? "",
    latestStatusLabel: row.latest_status
      ? CONTRACT_STATUS_LABELS[row.latest_status] || row.latest_status
      : "",
    latestContractNo: row.latest_contract_no ?? "",
    latestSignedAt: row.latest_signed_at ?? null,
    hasAccount: true,
  }));
}

// ── 조회 ──────────────────────────────────────────────────────────────────
export async function listContracts(
  { status = "", employeeId = "", limit = 200 } = {},
  employee = null
) {
  requireViewAll(employee);

  const conditions = [];
  const params = [];

  const statusValue = String(status ?? "").trim().toUpperCase();

  if (statusValue && CONTRACT_STATUSES.includes(statusValue)) {
    params.push(statusValue);
    conditions.push(`status = $${params.length}`);
  }

  const employeeIdValue = String(employeeId ?? "").trim();

  if (employeeIdValue) {
    params.push(employeeIdValue);
    conditions.push(`employee_id = $${params.length}`);
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);

  params.push(safeLimit);

  const { rows } = await pool.query(
    `select * from public.staff_contracts
      ${conditions.length ? `where ${conditions.join(" and ")}` : ""}
      order by created_at desc
      limit $${params.length}`,
    params
  );

  return rows.map(mapContract);
}

export async function getMyContracts(employee) {
  const employeeId = String(employee?.id || "").trim();

  if (!employeeId) {
    throw new HttpError(401, "HJ401", "로그인이 필요해요.");
  }

  const { rows } = await pool.query(
    `select * from public.staff_contracts
      where employee_id = $1
      order by created_at desc
      limit 100`,
    [employeeId]
  );

  return rows.map(mapContract);
}

async function loadContractRow(id) {
  const contractId = String(id ?? "").trim();

  if (!contractId) {
    throw badRequest("계약서를 먼저 선택해 주세요.");
  }

  const { rows } = await pool.query(
    `select * from public.staff_contracts where id = $1`,
    [contractId]
  );

  if (!rows[0]) {
    throw new HttpError(404, "HJ404", "계약서를 찾을 수 없어요.");
  }

  return rows[0];
}

function assertCanRead(row, employee) {
  if (String(employee?.id || "") === String(row.employee_id || "")) {
    return;
  }

  requireViewAll(employee);
}

export async function getContract(id, employee = null) {
  const row = await loadContractRow(id);

  assertCanRead(row, employee);

  const { rows: files } = await pool.query(
    `select * from public.staff_contract_files
      where contract_id = $1
      order by created_at asc`,
    [row.id]
  );

  return { ...mapContract(row), files: files.map(mapFile) };
}

// ── 작성·수정 ─────────────────────────────────────────────────────────────
function buildConditions(input = {}, current = null) {
  const contractType = oneOf(
    input.contractType ?? current?.contractType,
    CONTRACT_TYPES,
    "계약 형태",
    current?.contractType || "PERMANENT"
  );

  const workStartDate = dateOrNull(
    input.workStartDate ?? current?.workStartDate,
    "근로 시작일"
  );
  let workEndDate = dateOrNull(
    input.workEndDate ?? current?.workEndDate,
    "근로 종료일"
  );

  if (contractType === "PERMANENT") {
    workEndDate = null;
  } else {
    if (!workStartDate) {
      throw badRequest("기간을 정한 계약은 근로 시작일이 꼭 필요해요.");
    }

    if (!workEndDate) {
      throw badRequest("기간을 정한 계약은 근로 종료일이 꼭 필요해요.");
    }

    if (workEndDate < workStartDate) {
      throw badRequest("근로 종료일이 시작일보다 빨라요.");
    }
  }

  const workStartTime = timeOrEmpty(
    input.workStartTime ?? current?.workStartTime,
    "근무 시작"
  );
  const workEndTime = timeOrEmpty(
    input.workEndTime ?? current?.workEndTime,
    "근무 종료"
  );

  const workDays = normalizeWorkDays(
    input.workDays ?? current?.workDays ?? []
  );

  if (!workStartDate) {
    throw badRequest("근로 시작일을 입력해 주세요.");
  }

  if (!workStartTime || !workEndTime) {
    throw badRequest("근무 시작·종료 시각을 입력해 주세요.");
  }

  if (!workDays.length) {
    throw badRequest("근무 요일을 하나 이상 골라 주세요.");
  }

  const jobDescription = text(
    input.jobDescription ?? current?.jobDescription,
    500
  );
  const workplace = text(input.workplace ?? current?.workplace, 200);

  if (!workplace) {
    throw badRequest("근무 장소를 입력해 주세요. (근로기준법 제17조 필수 기재)");
  }

  if (!jobDescription) {
    throw badRequest("업무 내용을 입력해 주세요. (근로기준법 제17조 필수 기재)");
  }

  const wageType = oneOf(
    input.wageType ?? current?.wageType,
    WAGE_TYPES,
    "임금 형태",
    "HOURLY"
  );
  const wageAmount = integerOrZero(
    input.wageAmount ?? current?.wageAmount,
    "임금 금액"
  );

  if (wageAmount <= 0) {
    throw badRequest("임금 금액을 입력해 주세요. (근로기준법 제17조 필수 기재)");
  }

  const payday = text(input.payday ?? current?.payday, 60);

  if (!payday) {
    throw badRequest("임금 지급일을 입력해 주세요. (근로기준법 제17조 필수 기재)");
  }

  return {
    contractType,
    workplace,
    jobDescription,
    workStartDate,
    workEndDate,
    workDays,
    workStartTime,
    workEndTime,
    breakMinutes: integerOrZero(
      input.breakMinutes ?? current?.breakMinutes,
      "휴게 시간",
      600
    ),
    weeklyHoliday: text(input.weeklyHoliday ?? current?.weeklyHoliday, 100),
    wageType,
    wageAmount,
    payday,
    payMethod: text(input.payMethod ?? current?.payMethod, 40) || "계좌이체",
    insuranceEmployment: Boolean(
      input.insuranceEmployment ?? current?.insuranceEmployment
    ),
    insuranceIndustrial: Boolean(
      input.insuranceIndustrial ?? current?.insuranceIndustrial
    ),
    insuranceHealth: Boolean(input.insuranceHealth ?? current?.insuranceHealth),
    insurancePension: Boolean(
      input.insurancePension ?? current?.insurancePension
    ),
    annualLeaveNote: text(
      input.annualLeaveNote ?? current?.annualLeaveNote,
      500
    ),
    probationNote: text(input.probationNote ?? current?.probationNote, 500),
    specialTerms: text(input.specialTerms ?? current?.specialTerms, 2000),
  };
}

async function loadEmployee(employeeId) {
  const id = String(employeeId ?? "").trim();

  if (!id) {
    throw badRequest("계약할 직원을 골라 주세요.");
  }

  const { rows } = await pool.query(
    `select id, name, login_id, role, title, is_active
       from public.employees where id = $1`,
    [id]
  );

  if (!rows[0]) {
    throw badRequest("직원을 찾을 수 없어요. 직원 관리에서 먼저 등록해 주세요.");
  }

  return rows[0];
}

export async function createContract(input = {}, employee = null, ip = "") {
  requireManage(employee);

  const target = await loadEmployee(input.employeeId);
  const settings = await getContractSettings();
  const conditions = buildConditions(input);

  const employerName = text(input.employerName, 60) || settings.businessOwnerName;
  const businessName = text(input.businessName, 100) || settings.businessName;
  const businessOwnerName =
    text(input.businessOwnerName, 60) || settings.businessOwnerName;
  const businessRegistrationNo =
    text(input.businessRegistrationNo, 40) || settings.businessRegistrationNo;
  const businessAddress =
    text(input.businessAddress, 200) || settings.businessAddress;
  const businessPhone =
    text(input.businessPhone, 40) || settings.businessPhone;

  const { rows } = await pool.query(
    `insert into public.staff_contracts (
       employee_id, employee_name, employee_login_id,
       employer_name, business_name, business_owner_name,
       business_registration_no, business_address, business_phone,
       contract_type, workplace, job_description,
       work_start_date, work_end_date, work_days,
       work_start_time, work_end_time, break_minutes, weekly_holiday,
       wage_type, wage_amount, payday, pay_method,
       insurance_employment, insurance_industrial, insurance_health,
       insurance_pension, annual_leave_note, probation_note, special_terms,
       created_by, created_by_name
     ) values (
       $1, $2, $3,
       $4, $5, $6,
       $7, $8, $9,
       $10, $11, $12,
       $13, $14, $15,
       $16, $17, $18, $19,
       $20, $21, $22, $23,
       $24, $25, $26,
       $27, $28, $29, $30,
       $31, $32
     ) returning *`,
    [
      target.id,
      target.name || "",
      target.login_id || "",
      employerName,
      businessName,
      businessOwnerName,
      businessRegistrationNo,
      businessAddress,
      businessPhone,
      conditions.contractType,
      conditions.workplace,
      conditions.jobDescription,
      conditions.workStartDate,
      conditions.workEndDate,
      conditions.workDays,
      conditions.workStartTime,
      conditions.workEndTime,
      conditions.breakMinutes,
      conditions.weeklyHoliday,
      conditions.wageType,
      conditions.wageAmount,
      conditions.payday,
      conditions.payMethod,
      conditions.insuranceEmployment,
      conditions.insuranceIndustrial,
      conditions.insuranceHealth,
      conditions.insurancePension,
      conditions.annualLeaveNote,
      conditions.probationNote,
      conditions.specialTerms,
      employee?.id || "",
      employee?.name || "",
    ]
  );

  await writeAuditLog({
    employee,
    action: "CONTRACT_CREATE",
    targetType: "staff_contract",
    targetId: rows[0].id,
    detail: { contractNo: rows[0].contract_no, employeeId: target.id },
    ip,
  });

  return mapContract(rows[0]);
}

export async function updateContract(id, input = {}, employee = null, ip = "") {
  requireManage(employee);

  const row = await loadContractRow(id);

  if (row.status !== "DRAFT") {
    throw badRequest(
      "작성 중인 계약서만 고칠 수 있어요. 이미 보낸 계약서는 취소하고 새로 작성해 주세요."
    );
  }

  const current = mapContract(row);
  const conditions = buildConditions(input, current);

  const { rows } = await pool.query(
    `update public.staff_contracts
        set employer_name = $2,
            business_name = $3,
            business_owner_name = $4,
            business_registration_no = $5,
            business_address = $6,
            business_phone = $7,
            contract_type = $8,
            workplace = $9,
            job_description = $10,
            work_start_date = $11,
            work_end_date = $12,
            work_days = $13,
            work_start_time = $14,
            work_end_time = $15,
            break_minutes = $16,
            weekly_holiday = $17,
            wage_type = $18,
            wage_amount = $19,
            payday = $20,
            pay_method = $21,
            insurance_employment = $22,
            insurance_industrial = $23,
            insurance_health = $24,
            insurance_pension = $25,
            annual_leave_note = $26,
            probation_note = $27,
            special_terms = $28,
            updated_at = now()
      where id = $1
      returning *`,
    [
      row.id,
      text(input.employerName, 60) || current.employerName,
      text(input.businessName, 100) || current.businessName,
      text(input.businessOwnerName, 60) || current.businessOwnerName,
      text(input.businessRegistrationNo, 40) || current.businessRegistrationNo,
      text(input.businessAddress, 200) || current.businessAddress,
      text(input.businessPhone, 40) || current.businessPhone,
      conditions.contractType,
      conditions.workplace,
      conditions.jobDescription,
      conditions.workStartDate,
      conditions.workEndDate,
      conditions.workDays,
      conditions.workStartTime,
      conditions.workEndTime,
      conditions.breakMinutes,
      conditions.weeklyHoliday,
      conditions.wageType,
      conditions.wageAmount,
      conditions.payday,
      conditions.payMethod,
      conditions.insuranceEmployment,
      conditions.insuranceIndustrial,
      conditions.insuranceHealth,
      conditions.insurancePension,
      conditions.annualLeaveNote,
      conditions.probationNote,
      conditions.specialTerms,
    ]
  );

  await writeAuditLog({
    employee,
    action: "CONTRACT_UPDATE",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { contractNo: row.contract_no },
    ip,
  });

  return mapContract(rows[0]);
}

// ── 상태 변경 ─────────────────────────────────────────────────────────────
export async function sendContract(id, employee = null, ip = "") {
  requireManage(employee);

  const row = await loadContractRow(id);

  if (row.status === "SENT") {
    throw badRequest("이미 직원에게 보낸 계약서예요.");
  }

  if (row.status !== "DRAFT") {
    throw badRequest("작성 중인 계약서만 직원에게 보낼 수 있어요.");
  }

  const { rows } = await pool.query(
    `update public.staff_contracts
        set status = 'SENT',
            sent_at = now(),
            sent_by = $2,
            updated_at = now()
      where id = $1
      returning *`,
    [row.id, employee?.name || employee?.id || ""]
  );

  await writeAuditLog({
    employee,
    action: "CONTRACT_SEND",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { contractNo: row.contract_no, employeeId: row.employee_id },
    ip,
  });

  return mapContract(rows[0]);
}

export async function signContract(id, input = {}, employee = null, ip = "") {
  const row = await loadContractRow(id);

  if (String(row.employee_id) !== String(employee?.id || "")) {
    throw new HttpError(
      403,
      "HJ403",
      "본인 계약서만 서명할 수 있어요. 계정을 확인해 주세요."
    );
  }

  if (row.status === "SIGNED") {
    throw badRequest("이미 서명이 끝난 계약서예요.");
  }

  if (row.status !== "SENT") {
    throw badRequest("사업주가 보낸 계약서만 서명할 수 있어요.");
  }

  const signedName = text(input.signedName, 60);

  if (!signedName) {
    throw badRequest("서명란에 이름을 입력해 주세요.");
  }

  if (input.agree !== true) {
    throw badRequest("계약 내용을 확인하고 동의에 체크해 주세요.");
  }

  const current = mapContract(row);
  const bodyHash = contractBodyHash(current);

  const { rows } = await pool.query(
    `update public.staff_contracts
        set status = 'SIGNED',
            signed_at = now(),
            signed_name = $2,
            signed_ip = $3,
            signed_body_hash = $4,
            updated_at = now()
      where id = $1 and status = 'SENT'
      returning *`,
    [row.id, signedName, String(ip || "").slice(0, 100), bodyHash]
  );

  if (!rows[0]) {
    throw badRequest("서명 처리에 실패했어요. 화면을 새로 고친 뒤 다시 시도해 주세요.");
  }

  await writeAuditLog({
    employee,
    action: "CONTRACT_SIGN",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { contractNo: row.contract_no, bodyHash },
    ip,
  });

  return mapContract(rows[0]);
}

export async function cancelContract(id, input = {}, employee = null, ip = "") {
  requireManage(employee);

  const row = await loadContractRow(id);

  if (row.status === "SIGNED") {
    throw badRequest(
      "이미 서명이 끝난 계약서는 취소할 수 없어요. 내용을 바꾸려면 새 계약서를 작성해 주세요."
    );
  }

  if (row.status === "CANCELLED") {
    throw badRequest("이미 취소된 계약서예요.");
  }

  const reason = text(input.reason, 300);

  if (!reason) {
    throw badRequest("취소 사유를 적어 주세요.");
  }

  const { rows } = await pool.query(
    `update public.staff_contracts
        set status = 'CANCELLED',
            cancelled_at = now(),
            cancel_reason = $2,
            updated_at = now()
      where id = $1
      returning *`,
    [row.id, reason]
  );

  await writeAuditLog({
    employee,
    action: "CONTRACT_CANCEL",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { contractNo: row.contract_no, reason },
    ip,
  });

  return mapContract(rows[0]);
}

// ── 첨부 파일 ─────────────────────────────────────────────────────────────
function sanitizeFileName(fileName) {
  const base = path
    .basename(String(fileName || ""))
    .replace(/[\u0000-\u001f]/g, "")
    .trim();

  return (base || "contract-file").slice(0, 160);
}

function normalizeExtension(fileName) {
  const ext = path
    .extname(String(fileName || ""))
    .replace(/^\./, "")
    .toLowerCase();

  if (!ext || !EXTENSION_MIME[ext]) {
    throw badRequest(
      `올릴 수 없는 파일 형식이에요. ${Object.keys(EXTENSION_MIME)
        .map((item) => item.toUpperCase())
        .join(" · ")} 만 올릴 수 있어요.`
    );
  }

  return ext;
}

function startsWith(buffer, signature) {
  if (buffer.length < signature.length) return false;

  return signature.every((byte, index) => buffer[index] === byte);
}

function assertFileSignature(ext, buffer) {
  if (
    ext === "pdf" &&
    !buffer.subarray(0, 5).toString("latin1").startsWith("%PDF")
  ) {
    throw badRequest("PDF 파일 내용을 확인할 수 없어요. 다시 올려 주세요.");
  }

  if (
    (ext === "jpg" || ext === "jpeg") &&
    !startsWith(buffer, [0xff, 0xd8, 0xff])
  ) {
    throw badRequest("JPG 파일 내용을 확인할 수 없어요. 다시 올려 주세요.");
  }

  if (ext === "png" && !startsWith(buffer, [0x89, 0x50, 0x4e, 0x47])) {
    throw badRequest("PNG 파일 내용을 확인할 수 없어요. 다시 올려 주세요.");
  }

  if (ext === "webp") {
    const header = buffer.subarray(0, 12).toString("latin1");

    if (!header.startsWith("RIFF") || !header.includes("WEBP")) {
      throw badRequest("WEBP 파일 내용을 확인할 수 없어요. 다시 올려 주세요.");
    }
  }
}

function decodeBase64(data) {
  const raw = String(data ?? "").trim();

  if (!raw) {
    throw badRequest("올릴 파일이 비어 있어요.");
  }

  // "data:image/png;base64,..." 형태로 와도 받아 줍니다.
  const payload = raw.includes(",") && raw.startsWith("data:")
    ? raw.slice(raw.indexOf(",") + 1)
    : raw;

  const buffer = Buffer.from(payload, "base64");

  if (!buffer.length) {
    throw badRequest("파일을 읽지 못했어요. 다시 올려 주세요.");
  }

  if (buffer.length > MAX_FILE_BYTES) {
    throw badRequest(
      `파일이 너무 커요. 한 파일당 ${Math.floor(
        MAX_FILE_BYTES / (1024 * 1024)
      )}MB 까지 올릴 수 있어요.`
    );
  }

  return buffer;
}

export async function addContractFile(
  contractId,
  input = {},
  employee = null,
  ip = ""
) {
  const row = await loadContractRow(contractId);

  // 올리는 사람: 계약 관리 권한자 또는 본인(본인 서류를 직접 내는 경우).
  if (String(row.employee_id) !== String(employee?.id || "")) {
    requireManage(employee);
  }

  if (row.status === "SIGNED" || row.status === "CANCELLED") {
    throw badRequest("서명이 끝났거나 취소된 계약서에는 파일을 더 올릴 수 없어요.");
  }

  const fileName = sanitizeFileName(input.fileName);
  const ext = normalizeExtension(fileName);
  const kind = oneOf(
    input.kind,
    CONTRACT_FILE_KINDS,
    "서류 종류",
    "ETC"
  );
  const buffer = decodeBase64(input.data);

  assertFileSignature(ext, buffer);

  const sha256 = createHash("sha256").update(buffer).digest("hex");

  const { rows: existing } = await pool.query(
    `select id from public.staff_contract_files
      where contract_id = $1 and sha256 = $2 limit 1`,
    [row.id, sha256]
  );

  if (existing[0]) {
    throw badRequest("같은 파일이 이미 올라가 있어요.");
  }

  const storageName = `${randomUUID()}.enc`;
  const directory = path.join(filesRoot(), String(row.id));

  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(
    path.join(directory, storageName),
    encryptBuffer(buffer),
    { mode: 0o600, flag: "wx" }
  );

  let inserted;

  try {
    const { rows } = await pool.query(
      `insert into public.staff_contract_files
         (contract_id, kind, file_name, mime, bytes, sha256, storage_name,
          note, uploaded_by, uploaded_by_name)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning *`,
      [
        row.id,
        kind,
        fileName,
        String(input.mime || "").trim() || EXTENSION_MIME[ext],
        buffer.length,
        sha256,
        storageName,
        text(input.note, 200),
        employee?.id || "",
        employee?.name || "",
      ]
    );

    inserted = rows[0];
  } catch (error) {
    // DB 기록이 실패하면 암호문 파일이 고아로 남지 않도록 지웁니다.
    await unlink(path.join(directory, storageName)).catch(() => {});

    throw error;
  }

  await writeAuditLog({
    employee,
    action: "CONTRACT_FILE_UPLOAD",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { fileId: inserted.id, kind, fileName },
    ip,
  });

  return mapFile(inserted);
}

export async function readContractFile(contractId, fileId, employee = null, ip = "") {
  const row = await loadContractRow(contractId);

  assertCanRead(row, employee);

  const { rows } = await pool.query(
    `select * from public.staff_contract_files
      where id = $1 and contract_id = $2`,
    [String(fileId ?? "").trim(), row.id]
  );

  const file = rows[0];

  if (!file) {
    throw new HttpError(404, "HJ404", "첨부 파일을 찾을 수 없어요.");
  }

  let buffer;

  try {
    buffer = await readFile(
      path.join(filesRoot(), String(row.id), String(file.storage_name))
    );
  } catch {
    throw new HttpError(
      404,
      "HJ404",
      "첨부 파일 원본이 서버에 없어요. 다시 올려 주세요."
    );
  }

  await writeAuditLog({
    employee,
    action: "CONTRACT_FILE_READ",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { fileId: file.id, kind: file.kind },
    ip,
  });

  return {
    fileName: file.file_name,
    mime: file.mime || "application/octet-stream",
    buffer: decryptBuffer(buffer),
  };
}

export async function deleteContractFile(
  contractId,
  fileId,
  employee = null,
  ip = ""
) {
  requireManage(employee);

  const row = await loadContractRow(contractId);

  if (row.status === "SIGNED") {
    throw badRequest(
      "서명이 끝난 계약서의 첨부는 지울 수 없어요. 보관 서류라서 그대로 두어야 합니다."
    );
  }

  const { rows } = await pool.query(
    `delete from public.staff_contract_files
      where id = $1 and contract_id = $2
      returning *`,
    [String(fileId ?? "").trim(), row.id]
  );

  const file = rows[0];

  if (!file) {
    throw new HttpError(404, "HJ404", "첨부 파일을 찾을 수 없어요.");
  }

  await unlink(
    path.join(filesRoot(), String(row.id), String(file.storage_name))
  ).catch(() => {});

  await writeAuditLog({
    employee,
    action: "CONTRACT_FILE_DELETE",
    targetType: "staff_contract",
    targetId: row.id,
    detail: { fileId: file.id, kind: file.kind, fileName: file.file_name },
    ip,
  });

  return { deleted: true };
}

// ── 요약(대시보드 · 내 계약 화면) ───────────────────────────────────────────
export async function contractSummaryFor(employee) {
  const employeeId = String(employee?.id || "").trim();

  const { rows: mine } = await pool.query(
    `select status, count(*)::int as total
       from public.staff_contracts
      where employee_id = $1
      group by status`,
    [employeeId]
  );

  const summary = {
    myTotal: 0,
    mySigned: 0,
    myWaiting: 0,
    pendingSign: [],
  };

  for (const row of mine) {
    const total = Number(row.total ?? 0);

    summary.myTotal += total;

    if (row.status === "SIGNED") summary.mySigned += total;
    if (row.status === "SENT") summary.myWaiting += total;
  }

  const { rows: waiting } = await pool.query(
    `select id, contract_no, created_at from public.staff_contracts
      where employee_id = $1 and status = 'SENT'
      order by created_at desc`,
    [employeeId]
  );

  summary.pendingSign = waiting.map((row) => ({
    id: row.id,
    contractNo: row.contract_no,
    createdAt: row.created_at,
  }));

  if (canViewAllContracts(employee)) {
    const { rows: all } = await pool.query(
      `select status, count(*)::int as total
         from public.staff_contracts
        group by status`
    );

    const counts = { DRAFT: 0, SENT: 0, SIGNED: 0, CANCELLED: 0 };

    for (const row of all) {
      counts[row.status] = Number(row.total ?? 0);
    }

    // 서명이 끝난 계약이 있는데 최근 계약이 없는 직원 = 새 계약서가 필요한 사람.
    const { rows: unsigned } = await pool.query(
      `select e.id, e.name, e.login_id, e.role
         from public.employees e
        where coalesce(e.is_active, true) = true
          and e.role <> 'OWNER'
          and not exists (
            select 1 from public.staff_contracts c
             where c.employee_id = e.id and c.status = 'SIGNED'
          )
        order by e.name asc`
    );

    summary.team = {
      draft: counts.DRAFT,
      sent: counts.SENT,
      signed: counts.SIGNED,
      cancelled: counts.CANCELLED,
      total: counts.DRAFT + counts.SENT + counts.SIGNED + counts.CANCELLED,
      missing: unsigned.map((row) => ({
        id: row.id,
        name: row.name ?? "",
        loginId: row.login_id ?? "",
        role: row.role ?? "STAFF",
      })),
    };
  }

  return summary;
}
