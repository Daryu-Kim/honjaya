// P14Q — ARC 인사카드 (ARC 대표(RN) 전용 직원·사장 관리).
//
// 최윤희 대표가 혼자야 직원·사장을 한 표에서 관리합니다.
//   * 이름·직위·전화·비상연락·주소·입사일·고용형태·메모는 평문 컬럼.
//   * 주민등록번호와 건강 항목(혈액형·알레르기·지병·복용약·건강메모)은
//     arc_fields 의 *_enc 컬럼에 넣고, 화면에는 마스킹만 보입니다.
//     (원문 조회는 총괄이 '보기'를 눌렀을 때만 내려갑니다.)
//   * 이 카드는 AS-CARE 상세 건강기록을 대신하지 않습니다. 진료·투약·사고 기록은
//     기존 AS-CARE(동의·승인 절차)에 남깁니다. 다만 카드 자체는 입원정보조사지처럼
//     신원·보호자·과거력·알레르기·복용약·생활습관·응급 의사까지 미리 적어 두어,
//     사고 현장에서 119·의료기관에 바로 건넬 수 있는 수준으로 유지합니다.
//   * 조회·작성·수정·삭제 모두 총괄만 가능합니다(라우터에서 requireDirector).
//   * P20 — 다른 직원은 자기 카드에 한해 "항목 열람 요청"을 올리고, 대표가 승인한 항목만
//     값이 열립니다(카드 전체 열람은 여전히 대표 전용).

import { randomUUID } from "node:crypto";

import { readField, storeField } from "./arcFields.js";
import { pool } from "./db.js";
import { badRequest, HttpError } from "./http/errors.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// P19 — 인사카드 문진을 입원정보조사지 수준으로 대폭 늘렸습니다.
// 화면에는 sections 순서 그대로 나오고, bucket 이 저장 위치를 정합니다.
//   * bucket: "health"  → 응급·건강 문진(민감정보, 암호화 저장)
//   * bucket: "profile" → 인사·정산 정보
// 값은 모두 문자열이고 multi 는 쉼표로 이어 붙여 저장합니다. 전부 선택 입력입니다.
export const ARC_CARE_SECTIONS = [
  {
    key: "identity",
    bucket: "profile",
    title: "1. 인적사항",
    hint: "신분 확인과 119 인계에 쓰는 기본 정보입니다.",
    fields: [
      { key: "englishName", label: "영문 이름", hint: "여권·서류와 맞출 때" },
      {
        key: "gender",
        label: "성별",
        type: "pick",
        options: ["여성", "남성", "밝히지 않음"],
        hint: "응급 이송·검사 판단에 필요합니다.",
      },
      { key: "hometown", label: "출생지·고향", hint: "본인 확인이 필요할 때 활용" },
      { key: "nationality", label: "국적·체류 자격", hint: "외국 국적이면 체류 자격도 함께" },
      { key: "email", label: "이메일", hint: "서류·급여명세서 발송용" },
      {
        key: "maritalStatus",
        label: "혼인 여부",
        type: "pick",
        options: ["미혼", "기혼", "기타"],
        hint: "보호자·비상연락 우선순위 판단에 참고합니다.",
      },
      { key: "religion", label: "종교", hint: "응급 상황에서 의식·식이 판단에 참고" },
      { key: "addressDetail", label: "거주지 상세", hint: "건물·호수. 심야 귀가 확인에 사용" },
      {
        key: "housingType",
        label: "주거 형태",
        type: "pick",
        options: ["자가", "전세", "월세", "기숙사", "기타"],
        hint: "야간 이송·귀가 지원 판단에 씁니다.",
      },
      { key: "livesWith", label: "동거 가족·동거인", hint: "집에서 먼저 알릴 사람" },
    ],
  },
  {
    key: "guardian",
    bucket: "profile",
    title: "2. 보호자·비상연락",
    hint: "사고 시 가장 먼저 연락할 사람입니다.",
    fields: [
      {
        key: "family",
        label: "가족·비상 연락",
        type: "long",
        hint: "부모·배우자 등 연락 우선순위",
      },
      { key: "guardian2Name", label: "보호자 2 이름", hint: "두 번째로 연락할 사람" },
      { key: "guardian2Relation", label: "보호자 2 관계", hint: "예: 모, 배우자, 친구" },
      { key: "guardian2Phone", label: "보호자 2 연락처", hint: "010-0000-0000" },
      {
        key: "emergencyOrder",
        label: "응급 연락 순위",
        type: "long",
        hint: "예: 1) 배우자 → 2) 어머니 → 3) 김원재 실장",
      },
      {
        key: "notifyConsent",
        label: "보호자 통보 동의",
        type: "pick",
        options: ["동의함", "동의 안 함"],
        hint: "의식이 없을 때 보호자에게 먼저 알려도 되는지",
      },
    ],
  },
  {
    key: "body",
    bucket: "health",
    title: "3. 신체 계측·기본 상태",
    hint: "평소 수치를 알아 두면 응급 판단이 빨라집니다.",
    fields: [
      { key: "vitals", label: "평소 신장·체중·혈압", hint: "예: 165cm / 55kg / 110-70" },
      {
        key: "bloodType",
        label: "혈액형",
        type: "pick",
        options: ["A형", "B형", "O형", "AB형", "모름"],
        hint: "수혈·이송 시 확인됩니다.",
      },
      {
        key: "rhFactor",
        label: "Rh 인자",
        type: "pick",
        options: ["Rh+", "Rh-", "모름"],
        hint: "임신·수혈 판단에 필요합니다.",
      },
      { key: "usualBp", label: "평소 혈압", hint: "예: 110-70 (저혈압이면 함께 표시)" },
      { key: "usualPulse", label: "평소 맥박", hint: "예: 분당 72회" },
      { key: "vision", label: "시력·안경", hint: "안경·렌즈 착용 여부와 정도" },
      {
        key: "colorVision",
        label: "색각",
        type: "pick",
        options: ["정상", "색 구분 어려움", "모름"],
        hint: "약품 라벨 구분에 영향을 줍니다.",
      },
      {
        key: "hearing",
        label: "청력·보청기",
        type: "pick",
        options: ["정상", "한쪽 어려움", "보청기 사용"],
        hint: "119 인계 시 알려야 합니다.",
      },
      { key: "dental", label: "치아·틀니", hint: "틀니·교정기 등 기도 확보 시 확인" },
      { key: "disability", label: "장애·보조기기", hint: "안경·보청기·보조기 등" },
      { key: "bodyNote", label: "체형·피부 특이사항", hint: "문신·흉터·지병으로 인한 부종 등" },
    ],
  },
  {
    key: "history",
    bucket: "health",
    title: "4. 과거력·가족력",
    hint: "해당되는 항목을 눌러 표시해 주세요. 여러 개 선택할 수 있습니다.",
    fields: [
      {
        key: "chronicList",
        label: "지병 체크",
        type: "multi",
        options: [
          "고혈압",
          "당뇨",
          "심장질환",
          "뇌졸중",
          "천식",
          "만성기침(COPD)",
          "결핵",
          "B형간염",
          "C형간염",
          "신장질환",
          "갑상선질환",
          "암",
          "간질",
          "혈액응고질환",
          "위·장 질환",
          "디스크·관절",
          "우울·불안",
          "공황장애",
          "편두통",
          "해당 없음",
        ],
        hint: "해당 없으면 ‘해당 없음’만 눌러 주세요.",
      },
      { key: "conditions", label: "지병·기왕력 상세", type: "long", hint: "언제부터, 지금 상태까지" },
      { key: "surgeries", label: "수술 이력", type: "long", hint: "시기와 부위. 예: 2023년 충수절제" },
      {
        key: "hospitalHistory",
        label: "입원 이력",
        type: "long",
        hint: "최근 5년 입원·큰 시술. 예: 2022년 3월 담낭 절제, 5일 입원",
      },
      {
        key: "recentHospital",
        label: "최근 1년 응급실·입원",
        hint: "예: 없음 / 2025년 4월 응급실(두드러기)",
      },
      {
        key: "familyHistory",
        label: "가족력",
        type: "long",
        hint: "부모·형제의 심장병·당뇨·고혈압·암 등",
      },
      {
        key: "currentTreatment",
        label: "현재 통원 치료",
        type: "long",
        hint: "병원명·과·치료 주기까지 적으면 좋습니다.",
      },
    ],
  },
  {
    key: "allergy",
    bucket: "health",
    title: "5. 알레르기",
    hint: "상비약을 드리기 전에 반드시 확인하는 항목입니다.",
    fields: [
      { key: "allergies", label: "알레르기 요약", hint: "약·음식·벌레 등. 예: 페니실린, 새우, 벌독" },
      { key: "drugAllergy", label: "약물 알레르기", type: "long", hint: "약 이름과 나타난 반응까지" },
      { key: "foodAllergy", label: "음식 알레르기·불내성", type: "long", hint: "예: 갑각류(두드러기), 유당불내증" },
      { key: "otherAllergy", label: "기타 알레르기", hint: "라텍스·벌독·꽃가루·소독제 등" },
      {
        key: "allergyReaction",
        label: "알레르기 반응 양상",
        type: "long",
        hint: "예: 두드러기, 입술 부종, 숨참. 아나필락시스 경험이면 꼭 적어 주세요.",
      },
      {
        key: "anaphylaxis",
        label: "아나필락시스 경험",
        type: "pick",
        options: ["없음", "있음", "모름"],
        hint: "에피네프린 처치가 필요할 수 있습니다.",
      },
    ],
  },
  {
    key: "medication",
    bucket: "health",
    title: "6. 복용약·상비약 금기",
    hint: "복용 중인 약과 겹치면 위험한 조합을 확인합니다.",
    fields: [
      { key: "medications", label: "복용 중인 약", type: "long", hint: "약 이름·용량·복용 시간대" },
      {
        key: "bloodThinner",
        label: "항응고제·아스피린",
        type: "pick",
        options: ["복용 안 함", "복용 중", "모름"],
        hint: "출혈 시 지혈이 늦어질 수 있습니다.",
      },
      {
        key: "recentMedication",
        label: "최근 7일 복용약",
        type: "long",
        hint: "감기약·진통제·항생제 등 임의 복용 포함",
      },
      {
        key: "otcCaution",
        label: "상비약 금기 체크",
        type: "multi",
        options: [
          "아세트아미노펜 계열 주의",
          "이부프로펜 계열 주의",
          "항히스타민 주의",
          "복합감기약 주의",
          "연고·소독제 알레르기",
          "해당 없음",
        ],
        hint: "AS-CARE 상비약 투여 전에 확인합니다.",
      },
      { key: "medicationNote", label: "복약 주의사항", type: "long", hint: "공복 금지·정해진 시간 등" },
    ],
  },
  {
    key: "vaccination",
    bucket: "health",
    title: "7. 예방접종·감염",
    hint: "파상풍·B형간염은 외상 대응에서 특히 중요합니다.",
    fields: [
      { key: "vaccinations", label: "예방접종 이력", type: "long", hint: "파상풍·B형간염·독감 등 최근 접종일" },
      { key: "tetanusDate", label: "파상풍 최근 접종일", type: "date", hint: "10년이 지났으면 추가 접종 대상입니다." },
      {
        key: "hepatitisB",
        label: "B형간염",
        type: "pick",
        options: ["접종 완료", "미접종", "보균자", "모름"],
        hint: "보균자면 혈액 노출 사고 시 즉시 알려야 합니다.",
      },
      {
        key: "tuberculosis",
        label: "결핵",
        type: "pick",
        options: ["해당 없음", "과거 치료 완료", "현재 치료 중"],
        hint: "기침·발열이 이어지면 확인합니다.",
      },
      {
        key: "recentFever",
        label: "최근 2주 발열·설사",
        type: "pick",
        options: ["없음", "있음"],
        hint: "있었다면 아래에 시기와 증상을 적어 주세요.",
      },
      { key: "skinInfection", label: "피부 상처·감염", hint: "손 상처·화상·발진 등 현재 상태" },
      { key: "travelHistory", label: "최근 해외여행·입국", hint: "국가와 시기(감염병 확인용)" },
      {
        key: "infectionNote",
        label: "감염 관련 참고",
        type: "long",
        hint: "격리 필요 여부, 예방접종 예외 사유 등",
      },
    ],
  },
  {
    key: "lifestyle",
    bucket: "health",
    title: "8. 생활습관",
    hint: "응급 상황에서 의료진에게 전달할 정보입니다.",
    fields: [
      { key: "smokingDrinking", label: "흡연·음주 요약", type: "long", hint: "한 줄 요약. 아래에 자세히 적어 주세요." },
      {
        key: "smoking",
        label: "흡연",
        type: "pick",
        options: ["비흡연", "과거 흡연", "현재 흡연"],
        hint: "전자담배도 흡연으로 표시해 주세요.",
      },
      { key: "smokingAmount", label: "흡연량", hint: "예: 하루 반 갑, 10년" },
      {
        key: "drinking",
        label: "음주 빈도",
        type: "pick",
        options: ["비음주", "월 1~2회", "주 1~2회", "주 3회 이상"],
        hint: "근무 중 취기 발견 시 판단 기준이 됩니다.",
      },
      { key: "drinkingAmount", label: "1회 음주량", hint: "예: 소주 1병, 맥주 2캔" },
      { key: "caffeine", label: "카페인", hint: "예: 커피 2잔/일" },
      { key: "sleepHours", label: "평균 수면 시간", hint: "예: 6시간 (야간 근무 후 4시간)" },
      { key: "exercise", label: "운동 습관", hint: "예: 주 2회 걷기" },
      { key: "diet", label: "식이 제한·선호", type: "long", hint: "종교·건강 사유, 못 먹는 음식" },
    ],
  },
  {
    key: "women",
    bucket: "health",
    title: "9. 여성 건강 (해당자만)",
    hint: "해당되지 않으면 비워 두세요. 응급처치·약품 선택에 필요합니다.",
    fields: [
      {
        key: "pregnancy",
        label: "임신·수유",
        type: "pick",
        options: ["해당 없음", "임신 중", "수유 중"],
        hint: "임신 중이면 개월 수를 아래에 적어 주세요.",
      },
      {
        key: "pregnancyMonth",
        label: "임신 개월 수",
        hint: "예: 24주. 임신 중일 때만 적습니다.",
      },
      { key: "childbirth", label: "출산력", hint: "예: 2022년 정상분만 1회" },
      {
        key: "menstruation",
        label: "생리·폐경",
        type: "pick",
        options: ["정상", "생리 중", "폐경", "기타"],
        hint: "빈혈·복통 판단에 참고합니다.",
      },
      { key: "womenNote", label: "여성 건강 참고", type: "long", hint: "자궁·난소 질환, 피임약 복용 등" },
    ],
  },
  {
    key: "mental",
    bucket: "health",
    title: "10. 정신건강·수면",
    hint: "급할 때 대처에 필요한 범위만 적습니다. 진단명은 필수가 아닙니다.",
    fields: [
      {
        key: "mentalHistory",
        label: "정신과 진료·상담 이력",
        type: "long",
        hint: "병원·시기. 없으면 ‘없음’으로 적어 주세요.",
      },
      { key: "mentalMedication", label: "정신과 처방약", type: "long", hint: "약 이름과 복용 시간" },
      { key: "sleepAid", label: "수면제·안정제", hint: "복용 여부와 약 이름" },
      {
        key: "stressLevel",
        label: "최근 스트레스",
        type: "pick",
        options: ["낮음", "보통", "높음"],
        hint: "높음이면 근무 배치에 참고합니다.",
      },
      {
        key: "mentalNote",
        label: "평소 대처 방법",
        type: "long",
        hint: "공황·불안 시 진정되는 방법, 연락할 사람 등",
      },
    ],
  },
  {
    key: "emergency",
    bucket: "health",
    title: "11. 응급 대응",
    hint: "쓰러졌을 때 먼저 확인할 내용입니다.",
    fields: [
      { key: "doctor", label: "주치의·단골병원", type: "long", hint: "병원명·과·연락처" },
      { key: "hospitalPreference", label: "이송 희망 병원", hint: "가족이 다니는 병원이 있으면 우선" },
      {
        key: "transportConsent",
        label: "119 이송 동의",
        type: "pick",
        options: ["동의함", "동의 안 함"],
        hint: "의식이 없을 때 바로 이송해도 되는지",
      },
      {
        key: "advanceDirective",
        label: "연명의료 의향서",
        type: "pick",
        options: ["해당 없음", "작성함", "모름"],
        hint: "작성했다면 사본 보관 위치를 아래에 적어 주세요.",
      },
      { key: "note", label: "현장 참고 메모", type: "long", hint: "쓰러졌을 때 먼저 알아야 할 것" },
    ],
  },
  {
    key: "safety",
    bucket: "profile",
    title: "12. 직무·산업안전",
    hint: "업무 중 사고·질병 대응과 교육 이수 확인에 씁니다.",
    fields: [
      { key: "safetyTraining", label: "산업안전보건교육", hint: "최근 이수일·시간" },
      {
        key: "hazardExposure",
        label: "유해요인 노출",
        type: "long",
        hint: "소음·화학물질·야간근무·진동 등",
      },
      { key: "ppeIssued", label: "보호구 지급·착용", hint: "예: 위생장갑·앞치마·미끄럼방지화" },
      { key: "workIllness", label: "업무상 질병·산재 이력", type: "long", hint: "시기·부위·치료 결과" },
      {
        key: "riskNote",
        label: "사고 위험 요인",
        type: "long",
        hint: "어지럼증·손목 통증·허리 질환 등",
      },
      { key: "physicalLimit", label: "피해야 할 동작", hint: "예: 무거운 것 들기, 장시간 서 있기" },
    ],
  },
  {
    key: "careerInfo",
    bucket: "profile",
    title: "13. 학력·경력·자격",
    hint: "근무 배치와 교육 계획에 활용합니다.",
    fields: [
      { key: "education", label: "학력·전공", hint: "관련 자격·경력 정리에 도움" },
      { key: "career", label: "주요 경력", type: "long", hint: "이전 근무지·기간·업무" },
      { key: "certificates", label: "자격·면허", type: "long", hint: "간호조무사·위생교육·바리스타 등" },
      { key: "languages", label: "가능 외국어", hint: "외국인 손님 응대 가능 여부" },
    ],
  },
  {
    key: "settlement",
    bucket: "profile",
    title: "14. 정산·근무 편의",
    hint: "급여와 유니폼 등 실무 정보입니다.",
    fields: [
      { key: "bankAccount", label: "급여 계좌", hint: "은행·예금주·계좌번호(정산용)" },
      { key: "transport", label: "통근 수단·소요 시간", hint: "막차·대리 여부 판단" },
      { key: "uniformSize", label: "유니폼·신발 사이즈", hint: "유니폼·안전화 지급용" },
      { key: "memo", label: "기타 메모", type: "long", hint: "ARC 대표가 알아 두면 좋은 것" },
    ],
  },
  {
    key: "consent",
    bucket: "health",
    title: "15. 개인정보 동의",
    hint: "민감정보(건강) 수집·이용 동의 여부를 남깁니다.",
    fields: [
      {
        key: "healthConsent",
        label: "건강정보 수집·이용 동의",
        type: "pick",
        options: ["동의함", "동의 안 함"],
        hint: "동의가 없어도 카드는 저장되지만, 응급 대응 정보 제공은 제한됩니다.",
      },
      { key: "healthConsentOn", label: "동의일", type: "date", hint: "서면 동의를 받은 날짜" },
      {
        key: "thirdPartyConsent",
        label: "119·의료기관 제공 동의",
        type: "pick",
        options: ["동의함", "동의 안 함"],
        hint: "응급 시 제3자 제공 근거입니다.",
      },
      { key: "privacyNote", label: "동의 범위·철회 메모", hint: "예: 2025-11-30 서면 동의, 철회 요청 없음" },
    ],
  },
];

function fieldsOfBucket(bucket) {
  return ARC_CARE_SECTIONS.filter((section) => section.bucket === bucket).flatMap(
    (section) => section.fields
  );
}

export const ARC_HEALTH_FIELDS = fieldsOfBucket("health");

export const ARC_PROFILE_FIELDS = fieldsOfBucket("profile");

const ARC_EXTRA_FIELDS = [...ARC_HEALTH_FIELDS, ...ARC_PROFILE_FIELDS];

export const ARC_EMPLOYMENT_KINDS = [
  { key: "OWNER", label: "사장(대표)" },
  { key: "FULL", label: "정규직" },
  { key: "PART", label: "아르바이트" },
  { key: "CONTRACT", label: "계약직" },
  { key: "ETC", label: "기타" },
];

export const ARC_PEOPLE_TIPS = [
  "주민등록번호는 앞 6자리만 화면에 보이고, 원문은 총괄이 '보기'를 누를 때만 열립니다.",
  "문항은 1~15번 순서대로, 입원정보조사지처럼 아는 만큼 자세히 적어 주세요. 사고 때 119에 그대로 건넬 수 있는 수준이 목표입니다.",
  "건강 항목은 응급 대응에 바로 쓰는 정보입니다. 진단서·처방 내역 원본은 AS-CARE에 남기고, 여기에는 현장에서 필요한 요약을 적습니다.",
  "모든 항목은 선택 입력입니다. 아는 것만 적고 비워 두어도 저장되니, 확인되는 대로 채워 주세요.",
  "이름·전화번호가 바뀌면 카드도 바로 고쳐 주세요. 사고 때 연락처가 틀리면 가장 위험합니다.",
  "입사일을 넣어 두면 신규직원 7일 교육·30일 실습 일정을 놓치지 않습니다.",
];

export function arcPeopleCatalog() {
  return {
    sections: ARC_CARE_SECTIONS,
    healthFields: ARC_HEALTH_FIELDS,
    profileFields: ARC_PROFILE_FIELDS,
    employmentKinds: ARC_EMPLOYMENT_KINDS,
    tips: ARC_PEOPLE_TIPS,
  };
}

function text(value, max = 200) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function dateOnly(value) {
  const raw = String(value ?? "").trim();

  if (!raw) return null;

  return DATE_PATTERN.test(raw) ? raw : null;
}

function toDateString(value) {
  if (!value) return "";

  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  return String(value).slice(0, 10);
}

/**
 * 주민등록번호 마스킹.
 * "900101-1234567" → "900101-1******" (뒷자리는 첫 글자만 남깁니다)
 */
function maskResidentNo(raw) {
  const digits = String(raw ?? "").replace(/[^0-9]/g, "");

  if (digits.length < 7) return "";

  const front = digits.slice(0, 6);
  const back = digits.slice(6);
  const head = back.slice(0, 1);

  return `${front}-${head}${"*".repeat(Math.max(back.length - 1, 0))}`;
}

function normalizeExtras(input) {
  const source = input && typeof input === "object" ? input : {};
  const extras = {};

  ARC_EXTRA_FIELDS.forEach((field) => {
    extras[field.key] = text(source[field.key], 600);
  });

  return extras;
}

function emptyExtras() {
  const extras = {};

  ARC_EXTRA_FIELDS.forEach((field) => {
    extras[field.key] = "";
  });

  return extras;
}

function readExtras(stored) {
  const plain = readField(stored);

  if (plain === null) {
    return { failed: true, ...emptyExtras() };
  }

  if (!plain) {
    return { failed: false, ...emptyExtras() };
  }

  try {
    const parsed = JSON.parse(plain);
    const extras = { failed: false };

    ARC_EXTRA_FIELDS.forEach((field) => {
      extras[field.key] = text(parsed?.[field.key], 600);
    });

    return extras;
  } catch {
    return { failed: true, ...emptyExtras() };
  }
}

function pickFields(source, fields) {
  const picked = {};

  fields.forEach((field) => {
    picked[field.key] = source[field.key] ?? "";
  });

  return picked;
}

function shapeCard(row) {
  const extras = readExtras(row.health_enc);

  return {
    id: row.id,
    employeeId: row.employee_id ?? "",
    loginId: row.login_id ?? "",
    name: row.name ?? "",
    roleLabel: row.role_label ?? "",
    residentMask: row.resident_mask ?? "",
    hasResidentNo: Boolean(row.resident_no_enc),
    birthOn: toDateString(row.birth_on),
    phone: row.phone ?? "",
    emergencyName: row.emergency_name ?? "",
    emergencyPhone: row.emergency_phone ?? "",
    address: row.address ?? "",
    health: pickFields(extras, ARC_HEALTH_FIELDS),
    profile: pickFields(extras, ARC_PROFILE_FIELDS),
    healthReady: !extras.failed,
    joinedOn: toDateString(row.joined_on),
    employment: row.employment ?? "FULL",
    employmentLabel:
      ARC_EMPLOYMENT_KINDS.find((item) => item.key === row.employment)?.label ?? row.employment,
    note: row.note ?? "",
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
}

/** 카드 목록 + 계정 목록(아직 카드가 없는 사람을 바로 만들 수 있게). */
export async function listArcPeople({ keyword = "" } = {}) {
  const search = text(keyword, 60);

  const { rows } = await pool.query(
    `select *
       from public.arc_people
      where ($1 = '' or name ilike '%' || $1 || '%' or login_id ilike '%' || $1 || '%'
             or phone ilike '%' || $1 || '%')
      order by
        case employment when 'OWNER' then 0 else 1 end,
        name asc`,
    [search]
  );

  const cards = rows.map(shapeCard);

  // 계정은 있지만 인사카드가 없는 사람 — "카드 만들기" 버튼으로 이어집니다.
  const { rows: accounts } = await pool.query(
    `select id, login_id, name, role, title
       from public.employees
      order by name asc`
  );
  const linked = new Set(cards.map((card) => card.loginId).filter(Boolean));

  return {
    cards,
    catalog: arcPeopleCatalog(),
    missing: accounts
      .filter((row) => !linked.has(row.login_id))
      .map((row) => ({
        employeeId: row.id,
        loginId: row.login_id,
        name: row.name,
        role: row.role,
        title: row.title,
      })),
    stats: {
      total: cards.length,
      owner: cards.filter((card) => card.employment === "OWNER").length,
      staff: cards.filter((card) => card.employment !== "OWNER").length,
      missing: accounts.filter((row) => !linked.has(row.login_id)).length,
      healthFilled: cards.filter((card) => Object.values(card.health).some(Boolean)).length,
      profileFilled: cards.filter((card) => Object.values(card.profile).some(Boolean)).length,
    },
  };
}

/** 카드 한 장(총괄이 주민등록번호 원문을 확인해야 할 때). */
export async function getArcPerson(personId, { revealResidentNo = false } = {}) {
  const target = text(personId, 40);

  if (!target) throw badRequest("인사카드를 찾을 수 없어요.");

  const { rows } = await pool.query(`select * from public.arc_people where id = $1`, [target]);

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "인사카드를 찾을 수 없어요.");
  }

  const card = shapeCard(rows[0]);

  if (!revealResidentNo) {
    return { card };
  }

  const plain = readField(rows[0].resident_no_enc);

  return {
    card: {
      ...card,
      residentNo: plain === null ? "" : plain,
      residentNoFailed: plain === null,
    },
  };
}

/** 새 카드. loginId 가 없으면 임시 카드(계정 없는 사람)로 만듭니다. */
export async function saveArcPerson(input, actor) {
  const name = text(input.name, 60);

  if (!name) throw badRequest("이름을 넣어 주세요.");

  const personId = text(input.personId, 40);
  let loginId = text(input.loginId, 60);
  let employeeId = text(input.employeeId, 60) || null;

  if (employeeId) {
    const { rows } = await pool.query(`select login_id from public.employees where id = $1`, [
      employeeId,
    ]);

    if (rows.length === 0) {
      employeeId = null;
    } else if (!loginId) {
      loginId = rows[0].login_id;
    }
  }

  if (!loginId) {
    // 계정 없는 사람도 카드를 만들 수 있게 임시 키를 씁니다.
    loginId = `manual:${randomUUID()}`;
  }

  const residentRaw = text(input.residentNo, 20);
  const mask = maskResidentNo(residentRaw);
  // 건강·인사 항목은 모두 선택 입력입니다(빈 값이면 빈 문자열로 저장).
  const extras = normalizeExtras({ ...(input.profile ?? {}), ...(input.health ?? {}) });
  const healthEnc = storeField(JSON.stringify(extras));

  const values = [
    employeeId,
    loginId,
    name,
    text(input.roleLabel, 40),
    mask ? storeField(residentRaw) : "",
    mask,
    dateOnly(input.birthOn),
    text(input.phone, 40),
    text(input.emergencyName, 60),
    text(input.emergencyPhone, 40),
    text(input.address, 300),
    healthEnc,
    dateOnly(input.joinedOn),
    ARC_EMPLOYMENT_KINDS.some((item) => item.key === input.employment)
      ? input.employment
      : "FULL",
    text(input.note, 1000),
  ];

  try {
    // 카드 수정 — id 로 바로 고칩니다(계정 없는 임시 카드도 그대로 유지).
    if (personId) {
      const { rows } = await pool.query(
        `update public.arc_people
            set employee_id = coalesce($1, employee_id),
                login_id = $2,
                name = $3,
                role_label = $4,
                resident_no_enc = case when $6 = '' then resident_no_enc else $5 end,
                resident_mask = case when $6 = '' then resident_mask else $6 end,
                birth_on = $7,
                phone = $8,
                emergency_name = $9,
                emergency_phone = $10,
                address = $11,
                health_enc = $12,
                joined_on = $13,
                employment = $14,
                note = $15,
                updated_at = now()
          where id = $16
          returning *`,
        [...values, personId]
      );

      if (rows.length === 0) {
        throw new HttpError(404, "HJ404", "인사카드를 찾을 수 없어요.");
      }

      return { card: shapeCard(rows[0]), actor: text(actor?.loginId, 60) };
    }

    const { rows } = await pool.query(
      `insert into public.arc_people
         (employee_id, login_id, name, role_label, resident_no_enc, resident_mask,
          birth_on, phone, emergency_name, emergency_phone, address, health_enc,
          joined_on, employment, note)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       on conflict (login_id) where login_id <> '' do update
         set name = excluded.name,
             role_label = excluded.role_label,
             employee_id = coalesce(excluded.employee_id, public.arc_people.employee_id),
             resident_no_enc = case when excluded.resident_mask = '' then public.arc_people.resident_no_enc else excluded.resident_no_enc end,
             resident_mask = case when excluded.resident_mask = '' then public.arc_people.resident_mask else excluded.resident_mask end,
             birth_on = excluded.birth_on,
             phone = excluded.phone,
             emergency_name = excluded.emergency_name,
             emergency_phone = excluded.emergency_phone,
             address = excluded.address,
             health_enc = excluded.health_enc,
             joined_on = excluded.joined_on,
             employment = excluded.employment,
             note = excluded.note,
             updated_at = now()
       returning *`,
      values
    );

    return { card: shapeCard(rows[0]), actor: text(actor?.loginId, 60) };
  } catch (error) {
    if (error?.code === "23505") {
      throw badRequest("그 계정에는 이미 인사카드가 있어요. 기존 카드를 열어 수정해 주세요.");
    }

    throw error;
  }
}

export async function deleteArcPerson(personId) {
  const target = text(personId, 40);

  if (!target) throw badRequest("삭제할 인사카드를 찾을 수 없어요.");

  const { rowCount } = await pool.query(`delete from public.arc_people where id = $1`, [target]);

  if (rowCount === 0) {
    throw new HttpError(404, "HJ404", "인사카드를 찾을 수 없어요.");
  }

  return { deleted: rowCount };
}

/**
 * 직원 관리 화면(계정)에서 불러온 기본값.
 * 사장이 계정을 만들면 총괄이 인사카드를 이어서 채울 수 있습니다.
 */
export async function arcPeopleAccountOptions() {
  const { rows } = await pool.query(
    `select e.id, e.login_id, e.name, e.role, e.title,
            p.id as card_id
       from public.employees e
       left join public.arc_people p on p.login_id = e.login_id
      order by e.name asc`
  );

  return rows.map((row) => ({
    employeeId: row.id,
    loginId: row.login_id,
    name: row.name,
    role: row.role,
    title: row.title ?? "",
    hasCard: Boolean(row.card_id),
  }));
}

// ── P20 · 인사카드 항목 열람 요청/승인 ──────────────────────────────────────
// 인사카드 전체는 ARC 대표(최윤희)만 봅니다. 직원은 자기 카드에 한해 필요한 항목만
// 요청하고, 대표가 고른 항목만 승인되어 값이 열립니다.
// 승인된 값은 따로 저장하지 않고 열람할 때마다 health_enc 에서 복호화합니다.

export const ARC_ACCESS_STATUSES = [
  { key: "PENDING", label: "승인 대기", tone: "wait" },
  { key: "APPROVED", label: "승인", tone: "ok" },
  { key: "REJECTED", label: "거절", tone: "no" },
  { key: "REVOKED", label: "회수", tone: "off" },
];

const ARC_FIELD_LOOKUP = new Map(
  ARC_CARE_SECTIONS.flatMap((section) =>
    section.fields.map((field) => [
      field.key,
      { ...field, sectionKey: section.key, sectionTitle: section.title, bucket: section.bucket },
    ])
  )
);

function accessStatus(status) {
  const key = text(status, 20).toUpperCase();

  return ARC_ACCESS_STATUSES.find((item) => item.key === key) ?? ARC_ACCESS_STATUSES[0];
}

function isoOrNull(value) {
  if (!value) return null;

  return value instanceof Date ? value.toISOString() : String(value);
}

/** 요청/승인에 쓰는 항목 키만 남깁니다(모르는 키·중복은 버립니다). */
function accessKeys(input) {
  const list = Array.isArray(input) ? input : [];
  const keys = [];

  list.forEach((raw) => {
    const key = text(raw, 60);

    if (key && ARC_FIELD_LOOKUP.has(key) && !keys.includes(key)) {
      keys.push(key);
    }
  });

  return keys;
}

function shapeKeyList(keys) {
  return (Array.isArray(keys) ? keys : [])
    .map((key) => {
      const field = ARC_FIELD_LOOKUP.get(text(key, 60));

      return field
        ? {
            key: field.key,
            label: field.label,
            sectionKey: field.sectionKey,
            sectionTitle: field.sectionTitle,
          }
        : null;
    })
    .filter(Boolean);
}

function shapeAccessRequest(row) {
  const status = accessStatus(row.status);

  return {
    id: row.id,
    personId: row.person_id,
    personName: row.person_name ?? "",
    roleLabel: row.role_label ?? "",
    employeeId: row.employee_id ?? "",
    requesterName: row.requester_name ?? "",
    status: status.key,
    statusLabel: status.label,
    requestedFields: shapeKeyList(row.requested_keys),
    approvedFields: shapeKeyList(row.approved_keys),
    reason: row.reason ?? "",
    decisionNote: row.decision_note ?? "",
    decidedBy: row.decided_by ?? "",
    decidedAt: isoOrNull(row.decided_at),
    createdAt: isoOrNull(row.created_at),
  };
}

/** 요청 화면에 필요한 문항 목록(라벨만 — 값은 내려가지 않습니다). */
function accessCatalog() {
  return {
    sections: ARC_CARE_SECTIONS.map((section) => ({
      key: section.key,
      title: section.title,
      hint: section.hint,
      bucket: section.bucket,
      fields: section.fields.map((field) => ({
        key: field.key,
        label: field.label,
        type: field.type ?? "text",
        options: field.options ?? [],
        hint: field.hint ?? "",
      })),
    })),
    statuses: ARC_ACCESS_STATUSES,
  };
}

/** 로그인한 직원의 인사카드 한 장(계정 연결 기준). */
async function findMyCardRow(employee) {
  const employeeId = text(employee?.id, 60);
  const loginId = text(employee?.loginId, 60);

  if (!employeeId && !loginId) return null;

  const { rows } = await pool.query(
    `select *
       from public.arc_people
      where ($1 <> '' and employee_id = $1) or ($2 <> '' and login_id = $2)
      order by (employee_id = $1) desc, updated_at desc
      limit 1`,
    [employeeId, loginId]
  );

  return rows[0] ?? null;
}

async function accessRowsForPerson(personId) {
  const { rows } = await pool.query(
    `select a.*, p.name as person_name, p.role_label
       from public.arc_person_access a
       join public.arc_people p on p.id = a.person_id
      where a.person_id = $1
      order by a.created_at desc`,
    [personId]
  );

  return rows;
}

/** 내 인사카드 — 승인된 항목의 값만 내려 줍니다. */
export async function getMyArcCard(employee) {
  const row = await findMyCardRow(employee);

  if (!row) {
    return {
      linked: false,
      employeeName: text(employee?.name, 60),
      approvedFields: [],
      approvedKeys: [],
      pendingKeys: [],
      requests: [],
      catalog: accessCatalog(),
    };
  }

  const rows = await accessRowsForPerson(row.id);
  const approvedKeys = [];
  const pendingKeys = [];

  rows.forEach((item) => {
    const keys = Array.isArray(item.approved_keys) ? item.approved_keys : [];

    if (item.status === "APPROVED") {
      keys.forEach((key) => {
        if (!approvedKeys.includes(key)) approvedKeys.push(key);
      });
    }

    if (item.status === "PENDING") {
      (Array.isArray(item.requested_keys) ? item.requested_keys : []).forEach((key) => {
        if (!pendingKeys.includes(key)) pendingKeys.push(key);
      });
    }
  });

  const extras = readExtras(row.health_enc);
  const approvedFields = ARC_CARE_SECTIONS.flatMap((section) =>
    section.fields
      .filter((field) => approvedKeys.includes(field.key))
      .map((field) => ({
        key: field.key,
        label: field.label,
        sectionKey: section.key,
        sectionTitle: section.title,
        value: extras[field.key] ?? "",
      }))
  );

  return {
    linked: true,
    card: {
      id: row.id,
      name: row.name ?? "",
      roleLabel: row.role_label ?? "",
      employmentLabel:
        ARC_EMPLOYMENT_KINDS.find((item) => item.key === row.employment)?.label ??
        row.employment ??
        "",
      updatedAt: isoOrNull(row.updated_at),
    },
    healthReady: !extras.failed,
    approvedKeys,
    approvedFields,
    pendingKeys,
    requests: rows.map(shapeAccessRequest),
    catalog: accessCatalog(),
  };
}

/** 열람 요청 올리기(본인 카드 · 본인 계정으로만 저장). */
export async function createMyArcCardRequest(input, employee) {
  const row = await findMyCardRow(employee);

  if (!row) {
    throw new HttpError(
      400,
      "HJ400",
      "연결된 인사카드가 없어요. ARC 대표(최윤희)에게 카드 연결을 먼저 요청해 주세요."
    );
  }

  const keys = accessKeys(input?.keys ?? input?.fields);

  if (keys.length === 0) {
    throw badRequest("요청할 항목을 하나 이상 골라 주세요.");
  }

  const rows = await accessRowsForPerson(row.id);
  const blocked = new Set();
  const pendingRows = rows.filter((item) => item.status === "PENDING");

  if (pendingRows.length >= 5) {
    throw badRequest("승인을 기다리는 요청이 너무 많아요. 대표가 확인한 뒤에 다시 요청해 주세요.");
  }

  rows.forEach((item) => {
    if (item.status === "APPROVED") {
      (item.approved_keys ?? []).forEach((key) => blocked.add(key));
    }

    if (item.status === "PENDING") {
      (item.requested_keys ?? []).forEach((key) => blocked.add(key));
    }
  });

  const fresh = keys.filter((key) => !blocked.has(key));

  if (fresh.length === 0) {
    throw badRequest("고른 항목은 이미 승인되었거나 승인을 기다리고 있어요.");
  }

  const { rows: saved } = await pool.query(
    `insert into public.arc_person_access
       (person_id, employee_id, requester_name, requested_keys, reason)
     values ($1, $2, $3, $4, $5)
     returning *`,
    [
      row.id,
      text(employee?.id, 60) || null,
      text(employee?.name, 60) || text(employee?.loginId, 60),
      fresh,
      text(input?.reason, 300),
    ]
  );

  return {
    request: shapeAccessRequest({ ...saved[0], person_name: row.name, role_label: row.role_label }),
    skipped: keys.length - fresh.length,
  };
}

/** 대표 화면 — 들어온 열람 요청 전체. */
export async function listArcPersonAccessRequests({ status = "" } = {}) {
  const filter = text(status, 20).toUpperCase();
  const { rows } = await pool.query(
    `select a.*, p.name as person_name, p.role_label
       from public.arc_person_access a
       join public.arc_people p on p.id = a.person_id
      where ($1 = '' or a.status = $1)
      order by case a.status when 'PENDING' then 0 else 1 end, a.created_at desc`,
    [ARC_ACCESS_STATUSES.some((item) => item.key === filter) ? filter : ""]
  );

  const requests = rows.map(shapeAccessRequest);

  return {
    requests,
    statuses: ARC_ACCESS_STATUSES,
    stats: {
      total: requests.length,
      pending: requests.filter((item) => item.status === "PENDING").length,
      approved: requests.filter((item) => item.status === "APPROVED").length,
      rejected: requests.filter((item) => item.status === "REJECTED").length,
      revoked: requests.filter((item) => item.status === "REVOKED").length,
    },
  };
}

/**
 * 대표 처리 — 승인(요청 항목의 일부만 골라도 됨) / 거절 / 회수.
 * 승인 이후 다시 회수하면 그 시점부터 값이 닫힙니다.
 */
export async function decideArcPersonAccessRequest(requestId, input, actor) {
  const target = text(requestId, 40);

  if (!target) throw badRequest("처리할 요청을 찾을 수 없어요.");

  const action = text(input?.action, 20).toUpperCase();

  if (!["APPROVED", "REJECTED", "REVOKED"].includes(action)) {
    throw badRequest("처리 방법을 알 수 없어요.");
  }

  const { rows } = await pool.query(
    `select a.*, p.name as person_name, p.role_label
       from public.arc_person_access a
       join public.arc_people p on p.id = a.person_id
      where a.id = $1`,
    [target]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "HJ404", "열람 요청을 찾을 수 없어요.");
  }

  const current = rows[0];

  if (current.status === "REVOKED") {
    throw badRequest("이미 회수된 요청이에요.");
  }

  const note = text(input?.note, 300);
  let approvedKeys = [];

  if (action === "APPROVED") {
    const requested = new Set(current.requested_keys ?? []);

    approvedKeys = accessKeys(input?.keys ?? input?.approvedKeys).filter((key) =>
      requested.has(key)
    );

    if (approvedKeys.length === 0) {
      throw badRequest("승인할 항목을 하나 이상 골라 주세요.");
    }
  }

  if (action === "REJECTED" && !note) {
    throw badRequest("거절 사유를 적어 주세요.");
  }

  if (action === "REVOKED") {
    // 회수 이력은 남깁니다. 실제 열람은 APPROVED 상태만 인정하므로 값은 곧바로 닫힙니다.
    approvedKeys = Array.isArray(current.approved_keys) ? current.approved_keys : [];
  }

  const actorLabel = text(actor?.name, 60) || text(actor?.loginId, 60);

  const { rows: saved } = await pool.query(
    `update public.arc_person_access
        set status = $2,
            approved_keys = $3,
            decision_note = case when $4 = '' then decision_note else $4 end,
            decided_by = $5,
            decided_at = now(),
            updated_at = now()
      where id = $1
      returning *`,
    [target, action, approvedKeys, note, actorLabel]
  );

  return {
    request: shapeAccessRequest({
      ...saved[0],
      person_name: current.person_name,
      role_label: current.role_label,
    }),
  };
}
