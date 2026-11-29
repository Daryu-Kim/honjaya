import { apiBlob, apiGet, apiPatch, apiPost, apiRequest } from "./api.js";
// 날짜 표기는 근태 화면과 같아야 해서 같은 함수를 그대로 씁니다.
import { formatKoreanDate } from "./attendance.js";

export { formatKoreanDate };

export const CONTRACT_STATUS_LABELS = {
  DRAFT: "작성 중",
  SENT: "확인 대기",
  SIGNED: "서명 완료",
  CANCELLED: "취소",
};

export const CONTRACT_TYPE_OPTIONS = [
  { value: "PERMANENT", label: "기간의 정함이 없음(정규직)" },
  { value: "FIXED_TERM", label: "기간을 정함(계약직)" },
];

export const WAGE_TYPE_OPTIONS = [
  { value: "HOURLY", label: "시급" },
  { value: "DAILY", label: "일급" },
  { value: "MONTHLY", label: "월급" },
];

export const WAGE_TYPE_LABELS = {
  HOURLY: "시급",
  DAILY: "일급",
  MONTHLY: "월급",
};

export const WORK_DAY_OPTIONS = [
  { value: "MON", label: "월" },
  { value: "TUE", label: "화" },
  { value: "WED", label: "수" },
  { value: "THU", label: "목" },
  { value: "FRI", label: "금" },
  { value: "SAT", label: "토" },
  { value: "SUN", label: "일" },
];

export const WORK_DAY_LABELS = {
  MON: "월",
  TUE: "화",
  WED: "수",
  THU: "목",
  FRI: "금",
  SAT: "토",
  SUN: "일",
};

export const CONTRACT_FILE_KIND_OPTIONS = [
  { value: "ID_CARD", label: "주민등록증 사본" },
  { value: "BANK_BOOK", label: "통장 사본" },
  { value: "ETC", label: "기타 서류" },
];

export const CONTRACT_FILE_KIND_LABELS = {
  ID_CARD: "주민등록증 사본",
  BANK_BOOK: "통장 사본",
  ETC: "기타 서류",
};

export function fetchMyContracts() {
  return apiGet("/api/contracts/me");
}

export function fetchContractEmployees() {
  return apiGet("/api/contracts/employees");
}

export function fetchContracts({ status, employeeId } = {}) {
  const params = new URLSearchParams();

  if (status) params.set("status", status);
  if (employeeId) params.set("employeeId", employeeId);

  const query = params.toString();

  return apiGet(`/api/contracts${query ? `?${query}` : ""}`);
}

export function fetchContract(id) {
  return apiGet(`/api/contracts/${encodeURIComponent(id)}`);
}

export function createContract(payload) {
  return apiPost("/api/contracts", payload);
}

export function updateContract(id, payload) {
  return apiPatch(`/api/contracts/${encodeURIComponent(id)}`, payload);
}

export function sendContract(id) {
  return apiPost(`/api/contracts/${encodeURIComponent(id)}/send`, {});
}

export function signContract(id, payload) {
  return apiPost(`/api/contracts/${encodeURIComponent(id)}/sign`, payload);
}

export function cancelContract(id, reason) {
  return apiPost(`/api/contracts/${encodeURIComponent(id)}/cancel`, { reason });
}

export function uploadContractFile(id, payload) {
  return apiPost(`/api/contracts/${encodeURIComponent(id)}/files`, payload);
}

export function deleteContractFile(id, fileId) {
  return apiRequest(
    `/api/contracts/${encodeURIComponent(id)}/files/${encodeURIComponent(
      fileId
    )}`,
    { method: "DELETE" }
  );
}

export async function downloadContractFile(id, file) {
  const blob = await apiBlob(
    `/api/contracts/${encodeURIComponent(id)}/files/${encodeURIComponent(
      file.id
    )}`
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = file.fileName || "contract-file";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function fetchContractSettings() {
  return apiGet("/api/contracts/settings");
}

export function saveContractSettings(payload) {
  return apiPatch("/api/contracts/settings", payload);
}

// ── 화면 표기 도우미 ────────────────────────────────────────────────────────
export function formatWon(value) {
  const amount = Number(value) || 0;

  return `${amount.toLocaleString("ko-KR")}원`;
}

export function formatFileSize(bytes) {
  const size = Number(bytes) || 0;

  if (size < 1024) return `${size}B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)}KB`;

  return `${(size / (1024 * 1024)).toFixed(1)}MB`;
}

export function formatDateTime(value) {
  if (!value) return "—";

  const at = new Date(value);

  if (Number.isNaN(at.getTime())) return "—";

  return `${at.getFullYear()}년 ${String(at.getMonth() + 1).padStart(
    2,
    "0"
  )}월 ${String(at.getDate()).padStart(2, "0")}일 ${String(
    at.getHours()
  ).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

// 근무 요일 + 시간을 한 줄로. 예) "금·토 18:00 ~ 02:00 (휴게 30분)"
export function formatWorkSchedule(contract) {
  if (!contract) return "—";

  const days = (contract.workDays || [])
    .map((day) => WORK_DAY_LABELS[day] || day)
    .join("·");

  const time =
    contract.workStartTime && contract.workEndTime
      ? `${contract.workStartTime} ~ ${contract.workEndTime}`
      : "시간 미정";

  const breakNote = contract.breakMinutes
    ? ` (휴게 ${contract.breakMinutes}분)`
    : "";

  return `${days || "요일 미정"} ${time}${breakNote}`;
}

export function formatPeriod(contract) {
  if (!contract) return "—";

  if (contract.contractType === "FIXED_TERM") {
    return `${formatKoreanDate(contract.workStartDate)} ~ ${formatKoreanDate(
      contract.workEndDate
    )}`;
  }

  return `${formatKoreanDate(contract.workStartDate)}부터 (기간의 정함 없음)`;
}

// ── 계약서 본문 조항 ────────────────────────────────────────────────────────
// 화면 미리보기와 인쇄가 같은 문구를 쓰도록 한 곳에서 만듭니다.
// 문구는 근로기준법 제17조(근로조건의 명시)가 요구하는 항목을 빠뜨리지 않도록
// 표준 근로계약서 서식을 따랐습니다. 최종 문구는 사업주가 확인해야 합니다.
export function buildContractClauses(contract) {
  if (!contract) return [];

  const employer =
    contract.businessOwnerName || contract.employerName || "사업주";
  const businessName = contract.businessName || "혼자야";
  const workplace = contract.workplace || "근무 장소 미정";
  const job = contract.jobDescription || "업무 내용 미정";
  const schedule = formatWorkSchedule(contract);
  const wageLabel = WAGE_TYPE_LABELS[contract.wageType] || "시급";
  const insurance = [
    contract.insuranceEmployment ? "고용보험" : "",
    contract.insuranceIndustrial ? "산업재해보상보험" : "",
    contract.insuranceHealth ? "국민건강보험" : "",
    contract.insurancePension ? "국민연금" : "",
  ].filter(Boolean);

  const clauses = [
    {
      title: "제1조 (당사자)",
      paragraphs: [
        `사업주 ${employer}(${businessName})와 근로자 ${contract.employeeName}은 아래와 같이 근로계약을 체결한다.`,
      ],
    },
    {
      title: "제2조 (근로계약기간)",
      paragraphs: [
        contract.contractType === "FIXED_TERM"
          ? `근로계약기간은 ${formatKoreanDate(
              contract.workStartDate
            )}부터 ${formatKoreanDate(contract.workEndDate)}까지로 한다.`
          : `근로계약기간은 ${formatKoreanDate(
              contract.workStartDate
            )}부터 기간의 정함이 없이 계속된다.`,
      ],
    },
    {
      title: "제3조 (근무 장소 및 업무 내용)",
      paragraphs: [
        `근무 장소: ${workplace}`,
        `업무 내용: ${job}`,
        "회사는 경영상 필요에 따라 근로자의 동의를 받아 근무 장소와 업무를 변경할 수 있다.",
      ],
    },
    {
      title: "제4조 (소정근로시간 및 휴게)",
      paragraphs: [
        `근무일 및 근로시간: ${schedule}`,
        contract.breakMinutes
          ? `휴게시간: 근로시간 중 ${contract.breakMinutes}분(휴게시간은 근로시간으로 보지 않는다)`
          : "휴게시간: 근로시간 중 별도로 정한 시간",
      ],
    },
    {
      title: "제5조 (휴일 및 휴가)",
      paragraphs: [
        contract.weeklyHoliday
          ? `주휴일: ${contract.weeklyHoliday}`
          : "주휴일: 근로기준법이 정한 요건을 충족하는 경우 주 1회 유급휴일을 부여한다.",
        contract.annualLeaveNote ||
          "연차 유급휴가: 근로기준법 제60조에 따라 부여한다.",
      ],
    },
    {
      title: "제6조 (임금)",
      paragraphs: [
        `${wageLabel}: ${formatWon(contract.wageAmount)}`,
        `지급일: ${contract.payday || "매월 정해진 날"}`,
        `지급방법: ${contract.payMethod || "계좌이체"}`,
        "임금은 매월 정산하여 지급하며, 근로자는 임금 명세서를 받을 권리가 있다.",
      ],
    },
    {
      title: "제7조 (사회보험)",
      paragraphs: [
        insurance.length
          ? `가입 대상: ${insurance.join(", ")}`
          : "사회보험: 근로기준법 및 관련 법령이 정한 요건에 따라 가입한다.",
      ],
    },
  ];

  if (contract.probationNote) {
    clauses.push({
      title: "제8조 (수습)",
      paragraphs: [contract.probationNote],
    });
  }

  clauses.push({
    title: "제9조 (개인정보 및 서류 보관)",
    paragraphs: [
      "회사는 근로계약 체결·이행을 위해 필요한 최소한의 개인정보만 수집하며, 주민등록번호는 수집하지 않는다.",
      "신분 확인을 위해 제출한 서류 사본은 암호화하여 보관하고, 보관 목적이 끝나면 지체 없이 파기한다.",
    ],
  });

  if (contract.specialTerms) {
    clauses.push({
      title: "제10조 (특약 사항)",
      paragraphs: [contract.specialTerms],
    });
  }

  clauses.push({
    title: "제11조 (기타)",
    paragraphs: [
      "이 계약서에 정하지 않은 사항은 근로기준법, 최저임금법 등 관련 법령과 회사의 취업규칙에 따른다.",
      "이 계약은 아래 전자서명으로 체결되며, 서명한 계약서 사본은 근로자와 사업주가 각각 보관한다.",
    ],
  });

  return clauses;
}

// 사업주·근로자 정보를 표로 보여 줄 때 쓰는 행 목록.
export function buildContractSummaryRows(contract) {
  if (!contract) return [];

  return [
    { label: "계약서 번호", value: contract.contractNo || "—" },
    { label: "사업장", value: contract.businessName || "혼자야" },
    { label: "사업주", value: contract.businessOwnerName || "—" },
    {
      label: "사업자등록번호",
      value: contract.businessRegistrationNo || "—",
    },
    { label: "사업장 주소", value: contract.businessAddress || "—" },
    { label: "사업장 연락처", value: contract.businessPhone || "—" },
    { label: "근로자", value: contract.employeeName || "—" },
    { label: "근로자 아이디", value: contract.employeeLoginId || "—" },
    { label: "계약 형태", value: formatContractType(contract.contractType) },
    { label: "계약 기간", value: formatPeriod(contract) },
    { label: "근무 장소", value: contract.workplace || "—" },
    { label: "업무 내용", value: contract.jobDescription || "—" },
    { label: "근무 시간", value: formatWorkSchedule(contract) },
    {
      label: "임금",
      value: `${WAGE_TYPE_LABELS[contract.wageType] || "시급"} ${formatWon(
        contract.wageAmount
      )}`,
    },
    { label: "임금 지급일", value: contract.payday || "—" },
  ];
}

export function formatContractType(value) {
  const found = CONTRACT_TYPE_OPTIONS.find((item) => item.value === value);

  return found ? found.label : value || "—";
}

// 파일을 base64 문자열로 읽습니다(서버가 base64 로 받습니다).
export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result || "");

      resolve(
        result.includes(",") ? result.slice(result.indexOf(",") + 1) : result
      );
    };
    reader.onerror = () => reject(new Error("파일을 읽지 못했어요."));
    reader.readAsDataURL(file);
  });
}
