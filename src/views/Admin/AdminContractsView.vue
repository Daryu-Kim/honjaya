<template>
  <div class="contracts-view">
    <header class="page-header no-print">
      <div class="header-left">
        <p class="eyebrow">EMPLOYMENT CONTRACT</p>
        <h1>근로계약서</h1>
        <p class="description">
          근로조건을 화면에서 작성하고, 직원이 로그인해서 내용을 확인한 뒤
          전자서명합니다. 서명이 끝나면 확인 사본을 바로 출력할 수 있어요.
          주민등록번호는 받지 않고, 신분 확인은 제출한 서류 사본으로 대신합니다.
        </p>
      </div>

      <div class="today-chip">{{ todayText }}</div>
    </header>

    <nav class="tab-bar no-print">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="tab-button"
        :class="{ active: activeTab === tab.key }"
        @click="switchTab(tab.key)"
      >
        {{ tab.label }}
        <span v-if="tab.badge" class="tab-badge">{{ tab.badge }}</span>
      </button>
    </nav>

    <p v-if="pageError" class="banner is-error no-print">{{ pageError }}</p>
    <p v-if="pageNotice" class="banner is-success no-print">
      {{ pageNotice }}
    </p>

    <p v-if="loading" class="empty-box no-print">불러오는 중…</p>

    <!-- 내 계약서 -->
    <section v-else-if="activeTab === 'me'" class="stack">
      <div class="summary-grid">
        <article class="summary-card">
          <span class="summary-label">내 계약서</span>
          <strong>{{ mySummary.myTotal }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">서명 완료</span>
          <strong>{{ mySummary.mySigned }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">서명 대기</span>
          <strong :class="{ warn: mySummary.myWaiting > 0 }">
            {{ mySummary.myWaiting }}건
          </strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">내 근무 조건</span>
          <strong class="small">{{ myCurrentSchedule }}</strong>
        </article>
      </div>

      <article v-if="mySummary.myWaiting > 0" class="panel-card is-attention">
        <div class="panel-head">
          <h2>서명하지 않은 계약서가 있어요</h2>
          <p>
            사장이 보낸 계약서를 읽어 보고, 맞으면 아래에서 서명해 주세요.
            서명하면 내용이 확정되고 그 뒤로는 고칠 수 없어요.
          </p>
        </div>
      </article>

      <article class="panel-card">
        <div class="panel-head">
          <h2>내 계약서 목록</h2>
          <p>계약서를 누르면 전체 내용을 볼 수 있어요.</p>
        </div>

        <div v-if="!myContracts.length" class="empty-box">
          아직 등록된 근로계약서가 없어요. 사장 또는 최윤희에게 문의해 주세요.
        </div>

        <table v-else class="data-table">
          <thead>
            <tr>
              <th>계약서 번호</th>
              <th>계약 형태</th>
              <th>근무 시간</th>
              <th>임금</th>
              <th>상태</th>
              <th>서명일</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in myContracts" :key="row.id">
              <td>{{ row.contractNo }}</td>
              <td>{{ formatContractType(row.contractType) }}</td>
              <td>{{ formatWorkSchedule(row) }}</td>
              <td>{{ wageText(row) }}</td>
              <td>
                <span class="status-chip" :class="statusClass(row.status)">
                  {{ CONTRACT_STATUS_LABELS[row.status] }}
                </span>
              </td>
              <td>{{ row.signedAt ? formatDateTime(row.signedAt) : "—" }}</td>
              <td>
                <button
                  type="button"
                  class="ghost-button small"
                  @click="openDetail(row.id)"
                >
                  {{ row.status === "SENT" ? "확인·서명" : "보기" }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </article>

      <!-- 상세(내 계약서) -->
      <article
        v-if="selected && activeTab === 'me'"
        id="contract-detail-panel"
        class="panel-card"
      >
        <contract-detail
          :contract="selected"
          :can-manage="canManage"
          :can-sign="selected.employeeId === myEmployeeId"
          :busy="busy"
          :sign-name-default="myName"
          @close="closeDetail"
          @sign="signSelected"
          @print="printSelected"
          @download-file="downloadFile"
          @remove-file="removeFile"
          @upload-file="uploadFile"
        />
      </article>
    </section>

    <!-- 전체 계약 -->
    <section v-else-if="activeTab === 'team'" class="stack">
      <div class="summary-grid">
        <article class="summary-card">
          <span class="summary-label">작성 중</span>
          <strong>{{ teamSummary.draft }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">확인 대기</span>
          <strong>{{ teamSummary.sent }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">서명 완료</span>
          <strong>{{ teamSummary.signed }}건</strong>
        </article>
        <article class="summary-card">
          <span class="summary-label">계약서 없는 직원</span>
          <strong :class="{ warn: teamSummary.missing.length > 0 }">
            {{ teamSummary.missing.length }}명
          </strong>
        </article>
      </div>

      <article v-if="teamSummary.missing.length" class="panel-card">
        <div class="panel-head">
          <h2>아직 서명된 계약서가 없는 직원</h2>
          <p>
            근로계약은 서면(전자문서 포함)으로 체결하고 근로자에게 교부해야
            합니다. 아래 직원의 계약서를 만들어 주세요.
          </p>
        </div>

        <ul class="chip-list">
          <li v-for="person in teamSummary.missing" :key="person.id">
            <span class="chip">
              {{ person.name }}
              <small>{{ person.loginId }}</small>
            </span>
            <button
              v-if="canManage"
              type="button"
              class="ghost-button small"
              @click="startNewFor(person.id)"
            >
              계약서 만들기
            </button>
          </li>
        </ul>
      </article>

      <article class="panel-card">
        <div class="panel-head">
          <h2>전체 계약서</h2>
          <p>모든 직원의 근로계약서를 확인합니다.</p>
        </div>

        <div class="toolbar">
          <select v-model="teamFilter" class="month-input" @change="loadTeam">
            <option value="">전체 상태</option>
            <option value="DRAFT">작성 중</option>
            <option value="SENT">확인 대기</option>
            <option value="SIGNED">서명 완료</option>
            <option value="CANCELLED">취소</option>
          </select>
          <button type="button" class="ghost-button" @click="loadTeam">
            새로 고침
          </button>
          <button
            v-if="canManage"
            type="button"
            class="primary-button"
            @click="switchTab('new')"
          >
            + 새 계약서
          </button>
        </div>

        <div v-if="!teamContracts.length" class="empty-box">
          조건에 맞는 계약서가 없어요.
        </div>

        <table v-else class="data-table">
          <thead>
            <tr>
              <th>계약서 번호</th>
              <th>직원</th>
              <th>계약 기간</th>
              <th>근무 시간</th>
              <th>임금</th>
              <th>상태</th>
              <th>작성</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in teamContracts" :key="row.id">
              <td>{{ row.contractNo }}</td>
              <td>
                {{ row.employeeName }}
                <small class="muted">{{ row.employeeLoginId }}</small>
              </td>
              <td>{{ formatPeriod(row) }}</td>
              <td>{{ formatWorkSchedule(row) }}</td>
              <td>{{ wageText(row) }}</td>
              <td>
                <span class="status-chip" :class="statusClass(row.status)">
                  {{ CONTRACT_STATUS_LABELS[row.status] }}
                </span>
              </td>
              <td>{{ formatDateTime(row.createdAt) }}</td>
              <td class="row-actions">
                <button
                  type="button"
                  class="ghost-button small"
                  @click="openDetail(row.id)"
                >
                  보기
                </button>
                <button
                  v-if="canManage && row.status === 'DRAFT'"
                  type="button"
                  class="ghost-button small"
                  @click="startEdit(row.id)"
                >
                  수정
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </article>

      <article
        v-if="selected && activeTab === 'team'"
        id="contract-detail-panel"
        class="panel-card"
      >
        <contract-detail
          :contract="selected"
          :can-manage="canManage"
          :can-sign="selected.employeeId === myEmployeeId"
          :busy="busy"
          :sign-name-default="myName"
          @close="closeDetail"
          @sign="signSelected"
          @send="sendSelected"
          @cancel="cancelSelected"
          @print="printSelected"
          @download-file="downloadFile"
          @remove-file="removeFile"
          @upload-file="uploadFile"
        />
      </article>
    </section>

    <!-- 새 계약서 -->
    <section v-else-if="activeTab === 'new'" class="stack">
      <article class="panel-card">
        <div class="panel-head">
          <h2>{{ editingId ? "계약서 수정" : "새 근로계약서" }}</h2>
          <p>
            근로기준법 제17조가 요구하는 항목(임금·소정근로시간·휴일·연차·근무
            장소·업무)은 모두 입력해야 저장됩니다. 저장한 뒤 직원에게 보내면
            그때부터 직원이 서명할 수 있어요.
          </p>
        </div>

        <div class="notice-box">
          <strong>알아 두세요</strong>
          <ul>
            <li>
              주민등록번호는 입력·저장하지 않습니다. 신분 확인이 필요하면 아래
              첨부에 주민등록증 사본 사진을 올려 주세요(서버에 암호화되어
              보관됩니다).
            </li>
            <li>
              상시 5명 미만 사업장은 근로기준법 일부 조항(연차휴가·주휴수당
              등)이 적용되지 않습니다. 최종 문구는 사장이 한 번 더 확인해
              주세요.
            </li>
            <li>
              계약서를 보낸 뒤에는 내용을 고칠 수 없습니다. 고쳐야 하면 취소하고
              새로 작성해 주세요.
            </li>
          </ul>
        </div>

        <form class="form-grid" @submit.prevent="submitForm(false)">
          <label>
            근로자
            <select
              v-model="form.employeeId"
              :disabled="Boolean(editingId)"
              required
            >
              <option value="">직원을 골라 주세요</option>
              <option
                v-for="person in employees"
                :key="person.id"
                :value="person.id"
              >
                {{ person.name }} ({{ person.loginId }})
              </option>
            </select>
          </label>

          <label>
            계약 형태
            <select v-model="form.contractType">
              <option
                v-for="option in CONTRACT_TYPE_OPTIONS"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>

          <label>
            근로 시작일
            <input v-model="form.workStartDate" type="date" required />
          </label>

          <label v-if="form.contractType === 'FIXED_TERM'">
            근로 종료일
            <input v-model="form.workEndDate" type="date" required />
          </label>

          <label class="span-2">
            근무 장소
            <input
              v-model="form.workplace"
              type="text"
              maxlength="200"
              placeholder="예) 혼자야 (서울시 마포구 …)"
              required
            />
          </label>

          <label class="span-2">
            업무 내용
            <input
              v-model="form.jobDescription"
              type="text"
              maxlength="500"
              placeholder="예) 칵테일 제조·서빙, 테이블 정리, 마감 청소"
              required
            />
          </label>

          <div class="field-block span-2">
            <span class="field-label">근무 요일 (여러 개 선택)</span>
            <div class="day-picker">
              <button
                v-for="day in WORK_DAY_OPTIONS"
                :key="day.value"
                type="button"
                class="day-button"
                :class="{ active: form.workDays.includes(day.value) }"
                @click="toggleDay(day.value)"
              >
                {{ day.label }}
              </button>
            </div>
          </div>

          <label>
            근무 시작
            <input v-model="form.workStartTime" type="time" required />
          </label>

          <label>
            근무 종료
            <input v-model="form.workEndTime" type="time" required />
          </label>

          <label>
            휴게 시간(분)
            <input
              v-model.number="form.breakMinutes"
              type="number"
              min="0"
              max="600"
            />
          </label>

          <label class="span-2">
            주휴일
            <input
              v-model="form.weeklyHoliday"
              type="text"
              maxlength="100"
              placeholder="예) 매주 월요일"
            />
          </label>

          <label>
            임금 형태
            <select v-model="form.wageType">
              <option
                v-for="option in WAGE_TYPE_OPTIONS"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>

          <label>
            임금 금액(원)
            <input
              v-model.number="form.wageAmount"
              type="number"
              min="0"
              step="10"
              required
            />
          </label>

          <label>
            임금 지급일
            <input
              v-model="form.payday"
              type="text"
              maxlength="60"
              placeholder="예) 매월 10일"
              required
            />
          </label>

          <label>
            지급 방법
            <input v-model="form.payMethod" type="text" maxlength="40" />
          </label>

          <div class="field-block span-2">
            <span class="field-label">사회보험 가입</span>
            <div class="check-row">
              <label class="check">
                <input v-model="form.insuranceEmployment" type="checkbox" />
                고용보험
              </label>
              <label class="check">
                <input v-model="form.insuranceIndustrial" type="checkbox" />
                산재보험
              </label>
              <label class="check">
                <input v-model="form.insuranceHealth" type="checkbox" />
                건강보험
              </label>
              <label class="check">
                <input v-model="form.insurancePension" type="checkbox" />
                국민연금
              </label>
            </div>
          </div>

          <label class="span-2">
            연차·휴가 안내
            <textarea
              v-model="form.annualLeaveNote"
              rows="2"
              maxlength="500"
              placeholder="예) 1년 미만 근로자는 1개월 개근 시 1일 유급휴가가 발생합니다."
            />
          </label>

          <label class="span-2">
            수습 기간 안내(선택)
            <textarea
              v-model="form.probationNote"
              rows="2"
              maxlength="500"
              placeholder="예) 수습 3개월. 수습 기간에도 최저임금 이상을 지급합니다."
            />
          </label>

          <label class="span-2">
            특약 사항(선택)
            <textarea
              v-model="form.specialTerms"
              rows="3"
              maxlength="2000"
              placeholder="예) 지각·결근 시 사전 연락, 재료 손실에 대한 협의 등"
            />
          </label>

          <div class="form-actions">
            <button type="submit" class="primary-button" :disabled="busy">
              {{ editingId ? "수정 저장" : "저장(작성 중)" }}
            </button>
            <button
              v-if="!editingId"
              type="button"
              class="ghost-button"
              :disabled="busy"
              @click="submitForm(true)"
            >
              저장하고 직원에게 보내기
            </button>
            <button
              type="button"
              class="ghost-button"
              :disabled="busy"
              @click="resetForm"
            >
              입력 초기화
            </button>
          </div>
        </form>
      </article>
    </section>

    <!-- 기본값 -->
    <section v-else-if="activeTab === 'settings'" class="stack">
      <article class="panel-card">
        <div class="panel-head">
          <h2>사업주·사업장 기본값</h2>
          <p>
            새 계약서를 만들 때 이 값이 자동으로 채워집니다. 한 번만 정확히 넣어
            두면 매번 다시 입력하지 않아도 됩니다.
          </p>
          <p>
            이 사업장 정보는 영수증에도 표시됩니다. 네이버 영수증 리뷰 인증을
            위해 사업자등록번호·주소·연락처를 정확히 입력해 주세요.
          </p>
        </div>

        <form class="form-grid" @submit.prevent="saveSettings">
          <label>
            사업체명
            <input
              v-model="settingsForm.businessName"
              type="text"
              maxlength="100"
            />
          </label>
          <label>
            대표자(사업주) 성명
            <input
              v-model="settingsForm.businessOwnerName"
              type="text"
              maxlength="60"
            />
          </label>
          <label>
            사업자등록번호
            <input
              v-model="settingsForm.businessRegistrationNo"
              type="text"
              maxlength="40"
              placeholder="000-00-00000"
            />
          </label>
          <label class="span-2">
            사업장 주소
            <input
              v-model="settingsForm.businessAddress"
              type="text"
              maxlength="200"
            />
          </label>
          <label>
            사업장 연락처
            <input
              v-model="settingsForm.businessPhone"
              type="text"
              maxlength="40"
            />
          </label>
          <label class="span-2">
            기본 근무 장소
            <input
              v-model="settingsForm.defaultWorkplace"
              type="text"
              maxlength="100"
            />
          </label>

          <div class="form-actions">
            <button type="submit" class="primary-button" :disabled="busy">
              기본값 저장
            </button>
          </div>
        </form>
      </article>
    </section>

    <!-- 인쇄 전용 -->
    <div class="print-layer">
      <div v-if="printTarget" class="print-sheet">
        <h1 class="print-title">근로계약서</h1>
        <p class="print-meta">
          계약서 번호 {{ printTarget.contractNo }} · 출력일
          {{ todayText }}
        </p>

        <table class="print-table">
          <tbody>
            <tr v-for="row in printRows" :key="row.label">
              <th>{{ row.label }}</th>
              <td>{{ row.value }}</td>
            </tr>
          </tbody>
        </table>

        <section
          v-for="clause in printClauses"
          :key="clause.title"
          class="print-clause"
        >
          <h2>{{ clause.title }}</h2>
          <p v-for="(line, index) in clause.paragraphs" :key="index">
            {{ line }}
          </p>
        </section>

        <section class="print-sign">
          <p class="print-sign-date">
            {{
              printTarget.workStartDate
                ? formatKoreanDate(printTarget.workStartDate)
                : todayText
            }}
          </p>
          <table class="print-sign-table">
            <tbody>
              <tr>
                <th>사업주</th>
                <td>
                  {{
                    printTarget.businessOwnerName || printTarget.employerName
                  }}
                  <span class="print-sign-line">(서명 또는 인)</span>
                </td>
              </tr>
              <tr>
                <th>근로자</th>
                <td>
                  {{ printTarget.employeeName }}
                  <span class="print-sign-line">
                    {{
                      printTarget.signedAt ? "전자서명 완료" : "(서명 또는 인)"
                    }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>

          <p v-if="printTarget.signedAt" class="print-verify">
            전자서명 일시 {{ formatDateTime(printTarget.signedAt) }} · 서명자
            {{ printTarget.signedName }} · 본문 확인값
            {{ (printTarget.signedBodyHash || "").slice(0, 16) }}
          </p>
          <p v-else class="print-verify">
            아직 서명이 끝나지 않은 계약서입니다(작성 내용 확인용 출력).
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
} from "vue";

import ContractDetail from "@/components/admin/ContractDetail.vue";
import {
  CONTRACT_STATUS_LABELS,
  CONTRACT_TYPE_OPTIONS,
  WAGE_TYPE_LABELS,
  WAGE_TYPE_OPTIONS,
  WORK_DAY_OPTIONS,
  buildContractClauses,
  buildContractSummaryRows,
  cancelContract,
  createContract,
  deleteContractFile,
  downloadContractFile,
  fetchContract,
  fetchContractEmployees,
  fetchContractSettings,
  fetchContracts,
  fetchMyContracts,
  formatContractType,
  formatDateTime,
  formatKoreanDate,
  formatPeriod,
  formatWorkSchedule,
  formatWon,
  readFileAsBase64,
  saveContractSettings,
  sendContract,
  signContract,
  updateContract,
  uploadContractFile,
} from "@/lib/contracts.js";
import { staffAuthState, hasPermission } from "@/lib/staffAuth.js";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const canView = computed(() => hasPermission("contract.view"));
const canManage = computed(() => hasPermission("contract.manage"));

const loading = ref(true);
const busy = ref(false);
const pageError = ref("");
const pageNotice = ref("");
const activeTab = ref("me");

const myEmployeeId = computed(() => staffAuthState.employee?.id || "");
const myName = computed(() => staffAuthState.employee?.name || "");

const todayText = formatKoreanDate(new Date());

// ── 상태 ────────────────────────────────────────────────────────────────────
const myContracts = ref([]);
const mySummary = ref({ myTotal: 0, mySigned: 0, myWaiting: 0 });
const teamContracts = ref([]);
const teamFilter = ref("");
const employees = ref([]);
const selected = ref(null);
const editingId = ref("");
const printTarget = ref(null);

const myCurrentSchedule = computed(() => {
  const signed = myContracts.value.find((row) => row.status === "SIGNED");
  const latest = signed || myContracts.value[0];

  return latest ? formatWorkSchedule(latest) : "—";
});

const teamSummary = computed(() => {
  const team = mySummary.value.team;

  return {
    draft: team?.draft || 0,
    sent: team?.sent || 0,
    signed: team?.signed || 0,
    missing: team?.missing || [],
  };
});

const printRows = computed(() => buildContractSummaryRows(printTarget.value));
const printClauses = computed(() => buildContractClauses(printTarget.value));

const tabs = computed(() => {
  const list = [
    {
      key: "me",
      label: "내 계약서",
      badge: mySummary.value.myWaiting || 0,
    },
  ];

  if (canView.value) {
    list.push({ key: "team", label: "전체 계약서" });
  }

  if (canManage.value) {
    list.push({ key: "new", label: "새 계약서" });
    list.push({ key: "settings", label: "기본값" });
  }

  return list;
});

// ── 입력 폼 ─────────────────────────────────────────────────────────────────
function emptyForm() {
  const now = new Date();
  const startOfMonth = `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, "0")}-01`;

  return {
    employeeId: "",
    contractType: "PERMANENT",
    workplace: "혼자야",
    jobDescription: "",
    workStartDate: startOfMonth,
    workEndDate: "",
    workDays: ["FRI", "SAT"],
    workStartTime: "18:00",
    workEndTime: "02:00",
    breakMinutes: 30,
    weeklyHoliday: "",
    wageType: "HOURLY",
    wageAmount: 12000,
    payday: "매월 10일",
    payMethod: "계좌이체",
    insuranceEmployment: true,
    insuranceIndustrial: true,
    insuranceHealth: false,
    insurancePension: false,
    annualLeaveNote: "",
    probationNote: "",
    specialTerms: "",
  };
}

const form = reactive(emptyForm());
const settingsForm = reactive({
  businessName: "혼자야",
  businessOwnerName: "",
  businessRegistrationNo: "",
  businessAddress: "",
  businessPhone: "",
  defaultWorkplace: "혼자야",
});

// ── 공통 ────────────────────────────────────────────────────────────────────
function setError(message) {
  pageError.value = message || "";
  pageNotice.value = "";
  window.setTimeout(() => {
    pageError.value = "";
  }, 8000);
}

function setNotice(message) {
  pageNotice.value = message || "";
  pageError.value = "";
  window.setTimeout(() => {
    pageNotice.value = "";
  }, 8000);
}

function errorMessage(error) {
  return error?.message || "요청을 처리하지 못했어요.";
}

function statusClass(status) {
  if (status === "SIGNED") return "is-approved";
  if (status === "SENT") return "is-pending";
  if (status === "CANCELLED") return "is-rejected";

  return "is-draft";
}

function wageText(row) {
  if (!row) return "—";

  return `${WAGE_TYPE_LABELS[row.wageType] || "시급"} ${formatWon(
    row.wageAmount
  )}`;
}

function toggleDay(day) {
  const index = form.workDays.indexOf(day);

  if (index >= 0) {
    form.workDays.splice(index, 1);
  } else {
    form.workDays.push(day);
  }
}

function switchTab(key) {
  activeTab.value = key;

  if (key !== "new") {
    editingId.value = "";
  }

  if (key === "team") {
    loadTeam();
  }
}

function closeDetail() {
  selected.value = null;
}

// ── 불러오기 ────────────────────────────────────────────────────────────────
async function loadMine() {
  const data = await fetchMyContracts();

  myContracts.value = data?.rows || [];
  mySummary.value = data?.summary || { myTotal: 0, mySigned: 0, myWaiting: 0 };

  if (selected.value) {
    const fresh = myContracts.value.find((row) => row.id === selected.value.id);

    if (!fresh) {
      selected.value = null;
    }
  }
}

async function loadTeam() {
  if (!canView.value) {
    return;
  }

  const data = await fetchContracts({ status: teamFilter.value });

  teamContracts.value = data?.rows || [];
}

async function loadEmployees() {
  if (!canManage.value) {
    return;
  }

  const data = await fetchContractEmployees();

  employees.value = data?.rows || [];
}

async function loadSettings() {
  if (!canView.value) {
    return;
  }

  const data = await fetchContractSettings();
  const settings = data?.settings;

  if (!settings) {
    return;
  }

  Object.assign(settingsForm, settings);

  if (!form.workplace) {
    form.workplace = settings.defaultWorkplace || "혼자야";
  }
}

async function refreshAll() {
  try {
    await Promise.all([
      loadMine(),
      loadTeam(),
      loadEmployees(),
      loadSettings(),
    ]);
  } catch (error) {
    setError(errorMessage(error));
  }
}

// ── 상세 ────────────────────────────────────────────────────────────────────
async function openDetail(id) {
  busy.value = true;

  try {
    const data = await fetchContract(id);

    selected.value = data?.contract || null;

    // 목록 아래에 상세가 붙는 구조라, 열었을 때 바로 보이도록 이동합니다.
    await nextTick();
    document
      .getElementById("contract-detail-panel")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

// ── 작성·수정 ───────────────────────────────────────────────────────────────
function resetForm() {
  Object.assign(form, emptyForm());
  editingId.value = "";
  form.workplace = settingsForm.defaultWorkplace || "혼자야";
}

function startNewFor(employeeId) {
  resetForm();
  form.employeeId = employeeId || "";
  activeTab.value = "new";
}

function startEdit(id) {
  const row = teamContracts.value.find((item) => item.id === id);

  if (!row) {
    return;
  }

  Object.assign(form, {
    employeeId: row.employeeId,
    contractType: row.contractType,
    workplace: row.workplace,
    jobDescription: row.jobDescription,
    workStartDate: row.workStartDate || "",
    workEndDate: row.workEndDate || "",
    workDays: [...(row.workDays || [])],
    workStartTime: row.workStartTime,
    workEndTime: row.workEndTime,
    breakMinutes: row.breakMinutes,
    weeklyHoliday: row.weeklyHoliday,
    wageType: row.wageType,
    wageAmount: row.wageAmount,
    payday: row.payday,
    payMethod: row.payMethod,
    insuranceEmployment: row.insuranceEmployment,
    insuranceIndustrial: row.insuranceIndustrial,
    insuranceHealth: row.insuranceHealth,
    insurancePension: row.insurancePension,
    annualLeaveNote: row.annualLeaveNote,
    probationNote: row.probationNote,
    specialTerms: row.specialTerms,
  });
  editingId.value = id;
  activeTab.value = "new";
}

async function submitForm(thenSend) {
  busy.value = true;

  try {
    const payload = { ...form, workDays: [...form.workDays] };
    const isEditing = Boolean(editingId.value);
    const result = isEditing
      ? await updateContract(editingId.value, payload)
      : await createContract(payload);
    const contract = result?.contract;

    await Promise.all([loadMine(), loadTeam()]);

    if (thenSend && contract) {
      await sendContract(contract.id);
      await Promise.all([loadMine(), loadTeam()]);
      setNotice(
        `${contract.contractNo} 계약서를 직원에게 보냈어요. 직원이 로그인해서 확인·서명하면 완료됩니다.`
      );
    } else {
      setNotice(
        isEditing
          ? "계약서를 수정했어요."
          : `${
              contract?.contractNo || "계약서"
            }를 저장했어요. 내용을 확인한 뒤 직원에게 보내 주세요.`
      );
    }

    const targetId = contract?.id || editingId.value;

    resetForm();
    activeTab.value = "team";

    if (targetId) {
      await openDetail(targetId);
    }
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

// ── 상태 변경 ───────────────────────────────────────────────────────────────
async function sendSelected() {
  if (!selected.value) return;

  const id = selected.value.id;

  busy.value = true;

  try {
    await sendContract(id);
    await Promise.all([loadMine(), loadTeam()]);
    await openDetail(id);
    setNotice(
      "직원에게 계약서를 보냈어요. 직원이 확인하고 서명하면 완료됩니다."
    );
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

async function signSelected(payload) {
  if (!selected.value) return;

  const id = selected.value.id;

  busy.value = true;

  try {
    await signContract(id, payload);
    await Promise.all([loadMine(), loadTeam()]);
    await openDetail(id);
    setNotice(
      "서명이 완료됐어요. 이제 확인 사본을 출력해서 보관할 수 있습니다."
    );
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

async function cancelSelected(reason) {
  if (!selected.value) return;

  if (!reason) {
    setError("취소 사유를 적어 주세요.");
    return;
  }

  const id = selected.value.id;

  busy.value = true;

  try {
    await cancelContract(id, reason);
    await Promise.all([loadMine(), loadTeam()]);
    await openDetail(id);
    setNotice("계약서를 취소했어요.");
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

// ── 첨부 ────────────────────────────────────────────────────────────────────
async function uploadFile({ file, kind, note }) {
  if (!selected.value || !file) return;

  if (file.size > MAX_FILE_BYTES) {
    setError("파일이 너무 커요. 한 파일당 5MB 까지 올릴 수 있어요.");
    return;
  }

  busy.value = true;

  try {
    const data = await readFileAsBase64(file);

    await uploadContractFile(selected.value.id, {
      fileName: file.name,
      mime: file.type,
      kind,
      note,
      data,
    });
    await openDetail(selected.value.id);
    setNotice(`${file.name} 파일을 올렸어요.`);
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

async function downloadFile(file) {
  if (!selected.value || !file) return;

  try {
    await downloadContractFile(selected.value.id, file);
  } catch (error) {
    setError(errorMessage(error));
  }
}

async function removeFile(file) {
  if (!selected.value || !file) return;

  const confirmed = window.confirm(
    `${file.fileName} 파일을 지울까요? 지운 파일은 되돌릴 수 없어요.`
  );

  if (!confirmed) {
    return;
  }

  busy.value = true;

  try {
    await deleteContractFile(selected.value.id, file.id);
    await openDetail(selected.value.id);
    setNotice("첨부 파일을 지웠어요.");
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

// ── 기본값 저장 ─────────────────────────────────────────────────────────────
async function saveSettings() {
  busy.value = true;

  try {
    const data = await saveContractSettings({ ...settingsForm });

    if (data?.settings) {
      Object.assign(settingsForm, data.settings);
    }

    setNotice("기본값을 저장했어요. 새 계약서에 자동으로 채워집니다.");
  } catch (error) {
    setError(errorMessage(error));
  } finally {
    busy.value = false;
  }
}

// ── 인쇄 ────────────────────────────────────────────────────────────────────
let detachPrint = null;

function printSelected() {
  if (!selected.value) return;

  printTarget.value = selected.value;
  document.body.classList.add("hj-contract-print");

  const cleanup = () => {
    document.body.classList.remove("hj-contract-print");
    printTarget.value = null;
    window.removeEventListener("afterprint", cleanup);
    detachPrint = null;
  };

  detachPrint = cleanup;
  window.addEventListener("afterprint", cleanup);

  // 인쇄 미리보기가 뜨기 전에 화면이 정리되도록 한 박자 기다립니다.
  window.setTimeout(() => {
    window.print();
    // afterprint 가 오지 않는 브라우저(일부 모바일) 대비.
    window.setTimeout(() => {
      if (detachPrint === cleanup) {
        cleanup();
      }
    }, 3000);
  }, 120);
}

onBeforeUnmount(() => {
  document.body.classList.remove("hj-contract-print");

  if (detachPrint) {
    detachPrint();
  }
});

onMounted(async () => {
  await refreshAll();
  loading.value = false;

  const params = new URLSearchParams(window.location.search);
  const targetId = params.get("contractId");

  if (targetId) {
    await openDetail(targetId);
  }
});
</script>

<style scoped lang="scss">
.contracts-view {
  min-height: 100%;
  padding: 24px;
  color: #fff;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.header-left {
  .eyebrow {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.55);
  }

  h1 {
    margin: 0 0 8px;
    font-size: 32px;
    font-weight: 800;
  }

  .description {
    margin: 0;
    max-width: 760px;
    font-size: 14px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.7);
  }
}

.today-chip {
  flex-shrink: 0;
  min-width: 180px;
  height: 48px;
  padding: 0 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 800;
}

.tab-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}

.tab-button {
  position: relative;
  height: 40px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.72);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;

  &.active {
    border-color: rgba(199, 210, 254, 0.5);
    background: rgba(99, 102, 241, 0.28);
    color: #fff;
  }
}

.tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 999px;
  background: #fbbf24;
  color: #1f1300;
  font-size: 11px;
  font-weight: 800;
}

.banner {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.5;

  &.is-error {
    background: rgba(248, 113, 113, 0.18);
    color: #fecaca;
  }

  &.is-success {
    background: rgba(52, 211, 153, 0.18);
    color: #a7f3d0;
  }
}

.stack {
  display: grid;
  gap: 16px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.summary-card {
  padding: 18px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);

  .summary-label {
    display: block;
    margin-bottom: 10px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
  }

  strong {
    font-size: 20px;
    font-weight: 800;
    line-height: 1.3;

    &.warn {
      color: #fcd34d;
    }

    &.small {
      font-size: 15px;
    }
  }
}

.panel-card {
  padding: 20px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.08);

  &.is-attention {
    background: rgba(251, 191, 36, 0.14);
    border: 1px solid rgba(251, 191, 36, 0.35);
  }
}

.panel-head {
  margin-bottom: 16px;

  h2 {
    margin: 0 0 6px;
    font-size: 18px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.62);
  }
}

.empty-box {
  padding: 28px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.05);
  text-align: center;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.6);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  th {
    padding: 10px 12px;
    text-align: left;
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.55);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }

  td {
    padding: 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    color: rgba(255, 255, 255, 0.88);
    vertical-align: top;
  }

  tr:last-child td {
    border-bottom: none;
  }
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.muted {
  color: rgba(255, 255, 255, 0.55);
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}

.month-input {
  height: 40px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
}

.ghost-button {
  height: 40px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;

  &.small {
    height: 32px;
    padding: 0 10px;
    font-size: 12px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.primary-button {
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  color: #06121f;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.danger-button {
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #fb7185, #f97316);
  color: #1a0708;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.6);
  }

  .span-2 {
    grid-column: span 2;
  }

  input,
  select,
  textarea {
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    font-size: 13px;
    font-family: inherit;
  }

  textarea {
    resize: vertical;
  }
}

.form-actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.field-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-label {
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);
}

.day-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.day-button {
  width: 44px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.75);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;

  &.active {
    border-color: rgba(199, 210, 254, 0.5);
    background: rgba(99, 102, 241, 0.35);
    color: #fff;
  }
}

.check-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.8);

  input {
    width: 16px;
    height: 16px;
  }
}

.notice-box {
  margin-bottom: 16px;
  padding: 14px 16px;
  border-radius: 16px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(99, 102, 241, 0.3);
  font-size: 13px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.85);

  strong {
    display: block;
    margin-bottom: 6px;
    font-size: 13px;
  }

  ul {
    margin: 0;
    padding-left: 18px;
  }
}

.status-chip {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;

  &.is-draft {
    background: rgba(148, 163, 184, 0.25);
    color: #e2e8f0;
  }

  &.is-pending {
    background: rgba(251, 191, 36, 0.2);
    color: #fcd34d;
  }

  &.is-approved {
    background: rgba(52, 211, 153, 0.2);
    color: #6ee7b7;
  }

  &.is-rejected {
    background: rgba(248, 113, 113, 0.2);
    color: #fecaca;
  }
}

.chip-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 10px;

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
}

.chip {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  font-size: 13px;
  font-weight: 700;

  small {
    font-size: 11px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.55);
  }
}

// ── 인쇄 전용 레이어 ────────────────────────────────────────────────────────
.print-layer {
  display: none;
}

.print-sheet {
  max-width: 780px;
  margin: 0 auto;
  color: #111;
  font-size: 12px;
  line-height: 1.7;
}

.print-title {
  margin: 0 0 4px;
  font-size: 24px;
  font-weight: 800;
  text-align: center;
  letter-spacing: 0.16em;
}

.print-meta {
  margin: 0 0 16px;
  font-size: 11px;
  text-align: center;
  color: #444;
}

.print-table,
.print-sign-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 16px;

  th,
  td {
    border: 1px solid #999;
    padding: 5px 8px;
    font-size: 11.5px;
    text-align: left;
    vertical-align: top;
  }

  th {
    width: 120px;
    background: #f1f5f9;
    font-weight: 700;
  }
}

.print-clause {
  margin-bottom: 10px;

  h2 {
    margin: 0 0 2px;
    font-size: 12.5px;
    font-weight: 800;
  }

  p {
    margin: 0 0 2px;
    white-space: pre-wrap;
  }
}

.print-sign {
  margin-top: 22px;
  text-align: center;

  .print-sign-date {
    margin: 0 0 12px;
    font-size: 12.5px;
  }
}

.print-sign-table {
  th {
    width: 90px;
  }
}

.print-sign-line {
  display: inline-block;
  margin-left: 10px;
  color: #333;
}

.print-verify {
  margin: 10px 0 0;
  font-size: 10px;
  color: #444;
}

@media (max-width: 1100px) {
  .summary-grid,
  .form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .form-grid .span-2 {
    grid-column: 1 / -1;
  }
}

@media (max-width: 720px) {
  .summary-grid,
  .form-grid {
    grid-template-columns: 1fr;
  }

  .page-header {
    flex-direction: column;
  }

  .data-table {
    display: block;
    overflow-x: auto;
    white-space: nowrap;
  }
}
</style>

<style>
/* 인쇄용 — scoped 로 두면 body·레이아웃 선택자에 닿지 않아 따로 둡니다. */
@media print {
  @page {
    size: A4;
    margin: 14mm 12mm;
  }

  body.hj-contract-print .admin-sidebar,
  body.hj-contract-print .admin-topbar,
  body.hj-contract-print .mobile-menu-backdrop,
  body.hj-contract-print .no-print {
    display: none !important;
  }

  body.hj-contract-print .admin-main {
    display: block;
    margin: 0;
  }

  body.hj-contract-print .admin-content {
    padding: 0;
    background: #ffffff;
  }

  body.hj-contract-print .contracts-view {
    padding: 0;
    color: #111;
  }

  body.hj-contract-print .contracts-view > *:not(.print-layer) {
    display: none !important;
  }

  body.hj-contract-print .print-layer {
    display: block;
  }

  body.hj-contract-print .print-sheet {
    color: #111;
  }

  body.hj-contract-print .print-clause,
  body.hj-contract-print .print-sign {
    break-inside: avoid;
  }
}
</style>
