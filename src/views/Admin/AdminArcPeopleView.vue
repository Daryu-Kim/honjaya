<template>
  <div class="admin-arc-people-view">
    <header class="page-header">
      <div class="header-left">
        <p class="eyebrow">ARC SAFETY · ARC 대표(RN) 전용</p>
        <h1>인사카드 — 직원·사장 관리</h1>
        <p class="description">
          혼자야에서 일하는 사람의 기본정보와 “현장에서 쓰러졌을 때 먼저 알아야
          할 것”을 한 장에 모읍니다. 입원정보조사지처럼 15개 묶음·95개 항목을
          아는 만큼만 적으면 되고, 주민등록번호·건강 항목은 기본적으로 가려서
          보이며 원문은 ARC 대표(최윤희)가 확인 버튼을 눌렀을 때만 열립니다.
        </p>
      </div>
      <nav class="header-links">
        <router-link to="/admin/arc" class="link-button">
          응급안전 홈
        </router-link>
        <router-link to="/admin/arc/permissions" class="link-button">
          응급안전 권한 관리
        </router-link>
      </nav>
    </header>

    <p v-if="errorMessage" class="error-box">{{ errorMessage }}</p>
    <p v-if="okMessage" class="ok-box">{{ okMessage }}</p>

    <section class="summary-grid">
      <article class="summary-card">
        <span class="summary-label">등록된 카드</span>
        <strong>{{ stats.total ?? 0 }}명</strong>
        <span class="summary-sub"
          >사장 {{ stats.owner ?? 0 }} · 직원 {{ stats.staff ?? 0 }}</span
        >
      </article>
      <article class="summary-card warn">
        <span class="summary-label">카드가 없는 계정</span>
        <strong>{{ stats.missing ?? 0 }}명</strong>
        <span class="summary-sub">아래에서 바로 만들 수 있어요</span>
      </article>
      <article class="summary-card">
        <span class="summary-label">건강 항목 입력</span>
        <strong>{{ stats.healthFilled ?? 0 }}명</strong>
        <span class="summary-sub">알레르기·지병이 적힌 카드</span>
      </article>
      <article class="summary-card" :class="{ warn: joinedMissing > 0 }">
        <span class="summary-label">입사일 미등록</span>
        <strong>{{ joinedMissing }}명</strong>
        <span class="summary-sub"
          >입사일을 넣으면 근속·교육 이력이 맞아떨어져요</span
        >
      </article>
    </section>

    <p v-if="tips.length" class="guide-box">
      <strong>인사카드 작성 원칙</strong>
      <span v-for="tip in tips" :key="tip" class="guide-line">{{ tip }}</span>
    </p>

    <div class="layout">
      <section class="panel">
        <div class="panel-head">
          <h2>카드 목록</h2>
          <div class="panel-actions">
            <input
              v-model="keyword"
              class="inline-input"
              type="search"
              placeholder="이름·아이디·전화 검색"
            />
            <button
              type="button"
              class="mini-button"
              :disabled="isLoading"
              @click="reload"
            >
              새로고침
            </button>
            <button type="button" class="mini-button" @click="startNew">
              새 카드
            </button>
          </div>
        </div>

        <div v-if="missingAccounts.length" class="missing-box">
          <span class="missing-title">계정은 있는데 카드가 없어요</span>
          <button
            v-for="account in missingAccounts"
            :key="account.loginId"
            type="button"
            class="missing-chip"
            @click="startFromAccount(account)"
          >
            + {{ account.name }} ({{ account.loginId }})
          </button>
        </div>

        <div v-if="cards.length" class="card-list">
          <button
            v-for="card in cards"
            :key="card.id"
            type="button"
            class="person-card"
            :class="{ active: form.editId === card.id }"
            @click="openCard(card.id)"
          >
            <span class="person-name">
              {{ card.name }}
              <small>{{ card.employmentLabel }}</small>
            </span>
            <span class="person-meta">
              {{ card.roleLabel || card.loginId || "임시 카드" }}
            </span>
            <span class="person-meta">
              {{ card.phone || "전화번호 없음" }}
            </span>
            <span class="person-tags">
              <span v-if="card.health.allergies" class="tag warn"
                >알레르기</span
              >
              <span v-if="card.health.conditions" class="tag warn">지병</span>
              <span v-if="card.health.medications" class="tag info"
                >복용약</span
              >
              <span v-if="!card.healthReady" class="tag danger"
                >기록 읽기 실패</span
              >
            </span>
          </button>
        </div>
        <p v-else class="panel-note">
          아직 인사카드가 없어요. 위의 “새 카드”로 사장·직원 카드를 만들어
          주세요.
        </p>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>{{ form.editId ? "카드 수정" : "새 카드 작성" }}</h2>
          <span class="panel-note">{{
            form.name || "이름을 넣어 주세요"
          }}</span>
        </div>

        <h3 class="section-title">
          기본 인사정보
          <small>— 계정·인적사항은 여기서 먼저 입력합니다.</small>
        </h3>
        <div class="field-grid">
          <label class="field">
            <span>이름 *</span>
            <input
              v-model="form.name"
              type="text"
              maxlength="60"
              placeholder="예: 김원재"
            />
          </label>
          <label class="field">
            <span>연결 계정</span>
            <select v-model="form.employeeId">
              <option value="">계정 없음(임시 카드)</option>
              <option
                v-for="account in accounts"
                :key="account.employeeId"
                :value="account.employeeId"
              >
                {{ account.name }} ({{ account.loginId }})
              </option>
            </select>
          </label>
          <label class="field">
            <span>직위·표시명</span>
            <input
              v-model="form.roleLabel"
              type="text"
              maxlength="40"
              placeholder="예: 사장 / ARC 대표(RN) / 바텐더"
            />
          </label>
          <label class="field">
            <span>고용 형태</span>
            <select v-model="form.employment">
              <option
                v-for="kind in employmentKinds"
                :key="kind.key"
                :value="kind.key"
              >
                {{ kind.label }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>주민등록번호 (가려서 보관)</span>
            <input
              v-model="form.residentNo"
              type="text"
              maxlength="20"
              :placeholder="residentPlaceholder"
            />
            <small class="field-hint">
              {{ residentHint }}
            </small>
          </label>
          <label class="field">
            <span>생년월일</span>
            <input v-model="form.birthOn" type="date" />
          </label>
          <label class="field">
            <span>전화번호</span>
            <input
              v-model="form.phone"
              type="tel"
              maxlength="40"
              placeholder="010-0000-0000"
            />
          </label>
          <label class="field">
            <span>입사일</span>
            <input v-model="form.joinedOn" type="date" />
          </label>
          <label class="field">
            <span>비상연락 이름</span>
            <input
              v-model="form.emergencyName"
              type="text"
              maxlength="60"
              placeholder="가족·지인"
            />
          </label>
          <label class="field">
            <span>비상연락 번호</span>
            <input v-model="form.emergencyPhone" type="tel" maxlength="40" />
          </label>
          <label class="field wide">
            <span>주소</span>
            <input
              v-model="form.address"
              type="text"
              maxlength="300"
              placeholder="사고 시 방문·이송 참고"
            />
          </label>
        </div>

        <div class="care-progress">
          <span class="care-progress-text">
            입력 완료 <strong>{{ filledCount }}</strong> /
            {{ totalFields }} 항목
          </span>
          <span class="care-progress-bar" aria-hidden="true">
            <i :style="{ width: fillPercent + '%' }"></i>
          </span>
        </div>

        <p class="panel-note care-hint">
          묶음 제목을 누르면 펼쳐집니다. 확인되는 항목부터 필요한 만큼만 적어
          주세요.
        </p>

        <details
          v-for="(section, index) in careSections"
          :key="section.key"
          class="care-section"
          :open="index < 2"
        >
          <summary>
            <strong>{{ index + 1 }}. {{ section.title }}</strong>
            <small>{{ section.hint }}</small>
            <span class="care-count"
              >{{ sectionFilled(section) }}/{{ section.fields.length }}</span
            >
          </summary>
          <div class="field-grid">
            <div
              v-for="field in section.fields"
              :key="field.key"
              class="field"
              :class="{ wide: isLongField(field) }"
            >
              <span>
                {{ field.label }}
                <em class="optional">선택</em>
              </span>
              <span v-if="field.type === 'multi'" class="option-chips">
                <button
                  v-for="option in field.options"
                  :key="option"
                  type="button"
                  class="option-chip"
                  :class="{ on: hasOption(section.bucket, field, option) }"
                  @click="toggleOption(section.bucket, field, option)"
                >
                  {{ option }}
                </button>
              </span>
              <select
                v-else-if="field.type === 'pick'"
                v-model="form[section.bucket][field.key]"
              >
                <option value="">선택 안 함</option>
                <option
                  v-for="option in field.options"
                  :key="option"
                  :value="option"
                >
                  {{ option }}
                </option>
              </select>
              <textarea
                v-else-if="isLongField(field)"
                v-model="form[section.bucket][field.key]"
                rows="2"
                maxlength="600"
                :placeholder="field.hint"
              ></textarea>
              <input
                v-else
                v-model="form[section.bucket][field.key]"
                :type="field.type === 'date' ? 'date' : 'text'"
                maxlength="600"
                :placeholder="field.hint"
              />
            </div>
          </div>
        </details>

        <label class="field">
          <span>기타 메모</span>
          <textarea
            v-model="form.note"
            rows="3"
            maxlength="1000"
            placeholder="급여 정산 계좌, 근무 가능 요일, 손님 응대 시 유의사항 등"
          ></textarea>
        </label>

        <div class="form-actions">
          <button
            type="button"
            class="primary-button"
            :disabled="isSaving || !form.name.trim()"
            @click="submit"
          >
            {{ form.editId ? "카드 저장" : "카드 만들기" }}
          </button>
          <button
            v-if="form.editId"
            type="button"
            class="mini-button"
            :disabled="isSaving"
            @click="removeCard"
          >
            카드 삭제
          </button>
          <button
            type="button"
            class="mini-button"
            :disabled="isSaving"
            @click="startNew"
          >
            내용 비우기
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
import { computed, onMounted, reactive, ref } from "vue";
import {
  deleteArcPerson,
  fetchArcPeople,
  fetchArcPeopleAccounts,
  fetchArcPerson,
  saveArcPerson,
} from "@/lib/arc";

// 인사카드 문진은 서버 catalog(sections)를 그대로 그립니다.
// 각 항목은 전부 선택 입력이고, 여러 개 고르는 항목(multi)은 쉼표로 이어 저장합니다.
function emptyForm() {
  return {
    editId: "",
    employeeId: "",
    name: "",
    roleLabel: "",
    employment: "FULL",
    residentNo: "",
    birthOn: "",
    phone: "",
    emergencyName: "",
    emergencyPhone: "",
    address: "",
    joinedOn: "",
    note: "",
    health: {},
    profile: {},
  };
}

export default {
  name: "AdminArcPeopleView",
  setup() {
    const board = ref({ cards: [], catalog: {}, missing: [], stats: {} });
    const accounts = ref([]);
    const keyword = ref("");
    const isLoading = ref(false);
    const isSaving = ref(false);
    const errorMessage = ref("");
    const okMessage = ref("");
    const form = reactive(emptyForm());

    const cards = computed(() => board.value.cards ?? []);
    const missingAccounts = computed(() => board.value.missing ?? []);
    const stats = computed(() => board.value.stats ?? {});
    const catalog = computed(() => board.value.catalog ?? {});
    const careSections = computed(() => {
      const sections = catalog.value.sections ?? [];

      if (sections.length) return sections;

      // API 재배포 전(카탈로그에 sections 없음)에는 예전 평면 목록으로 대체합니다.
      return [
        {
          key: "legacy-profile",
          bucket: "profile",
          title: "인사 정보",
          hint: "서버 업데이트 전 임시 표시",
          fields: catalog.value.profileFields ?? [],
        },
        {
          key: "legacy-health",
          bucket: "health",
          title: "건강 정보",
          hint: "서버 업데이트 전 임시 표시",
          fields: catalog.value.healthFields ?? [],
        },
      ].filter((section) => section.fields.length);
    });
    const allCareFields = computed(() =>
      careSections.value.flatMap((section) =>
        (section.fields ?? []).map((field) => ({
          ...field,
          bucket: section.bucket,
        }))
      )
    );
    const totalFields = computed(() => allCareFields.value.length);
    const filledCount = computed(
      () =>
        allCareFields.value.filter((field) =>
          String(form[field.bucket]?.[field.key] ?? "").trim()
        ).length
    );
    const fillPercent = computed(() =>
      totalFields.value
        ? Math.round((filledCount.value / totalFields.value) * 100)
        : 0
    );
    const employmentKinds = computed(() => catalog.value.employmentKinds ?? []);
    const tips = computed(() => catalog.value.tips ?? []);
    const joinedMissing = computed(
      () => cards.value.filter((card) => !card.joinedOn).length
    );

    // 저장된 주민등록번호 마스킹 값 — 수정 화면에서 "바꿀 때만 입력" 안내에 씁니다.
    const currentMask = ref("");

    const residentPlaceholder = computed(() =>
      form.editId && currentMask.value
        ? `저장됨: ${currentMask.value} (바꿀 때만 입력)`
        : "예: 900101-1234567"
    );

    const residentHint = computed(() =>
      currentMask.value
        ? `지금 저장된 값: ${currentMask.value}. 비워 두면 그대로 둡니다.`
        : "뒷자리는 저장 후에도 첫 글자만 보입니다. 비워 두어도 됩니다."
    );

    function applyCard(card) {
      Object.assign(form, emptyForm(), {
        editId: card.id,
        employeeId: card.employeeId || "",
        name: card.name ?? "",
        roleLabel: card.roleLabel ?? "",
        employment: card.employment ?? "FULL",
        residentNo: "",
        birthOn: card.birthOn ?? "",
        phone: card.phone ?? "",
        emergencyName: card.emergencyName ?? "",
        emergencyPhone: card.emergencyPhone ?? "",
        address: card.address ?? "",
        joinedOn: card.joinedOn ?? "",
        note: card.note ?? "",
        health: { ...(card.health ?? {}) },
        profile: { ...(card.profile ?? {}) },
      });
      currentMask.value = card.residentMask || "";
    }

    function startNew() {
      Object.assign(form, emptyForm());
      currentMask.value = "";
      errorMessage.value = "";
      okMessage.value = "";
    }

    function isLongField(field) {
      return field?.type === "long";
    }

    function sectionFilled(section) {
      return (section.fields ?? []).filter((field) =>
        String(form[section.bucket]?.[field.key] ?? "").trim()
      ).length;
    }

    function splitOptions(value) {
      return String(value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }

    function hasOption(bucket, field, option) {
      return splitOptions(form[bucket]?.[field.key]).includes(option);
    }

    function toggleOption(bucket, field, option) {
      if (!form[bucket]) return;

      const current = splitOptions(form[bucket][field.key]);
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option];

      form[bucket][field.key] = next.join(", ");
    }

    function startFromAccount(account) {
      Object.assign(form, emptyForm(), {
        employeeId: account.employeeId,
        name: account.name ?? "",
        roleLabel: account.title ?? "",
        employment: account.role === "OWNER" ? "OWNER" : "FULL",
      });
      currentMask.value = "";
      okMessage.value =
        "계정 정보를 채웠어요. 나머지를 채우고 카드 만들기를 눌러 주세요.";
    }

    async function openCard(cardId) {
      errorMessage.value = "";

      try {
        const result = await fetchArcPerson(cardId);
        applyCard(result.card);
      } catch (error) {
        errorMessage.value =
          error?.response?.data?.message ||
          error?.message ||
          "카드를 불러오지 못했어요.";
      }
    }

    async function reload() {
      isLoading.value = true;
      errorMessage.value = "";

      try {
        const [people, accountBoard] = await Promise.all([
          fetchArcPeople({ keyword: keyword.value }),
          fetchArcPeopleAccounts(),
        ]);

        board.value = people;
        accounts.value = accountBoard.accounts ?? [];
      } catch (error) {
        errorMessage.value =
          error?.response?.data?.message ||
          error?.message ||
          "인사카드를 불러오지 못했어요.";
      } finally {
        isLoading.value = false;
      }
    }

    async function submit() {
      if (!form.name.trim()) {
        errorMessage.value = "이름을 넣어 주세요.";
        return;
      }

      isSaving.value = true;
      errorMessage.value = "";
      okMessage.value = "";

      try {
        await saveArcPerson({
          personId: form.editId,
          employeeId: form.employeeId,
          name: form.name,
          roleLabel: form.roleLabel,
          employment: form.employment,
          residentNo: form.residentNo,
          birthOn: form.birthOn,
          phone: form.phone,
          emergencyName: form.emergencyName,
          emergencyPhone: form.emergencyPhone,
          address: form.address,
          joinedOn: form.joinedOn,
          note: form.note,
          health: form.health,
          profile: form.profile,
        });

        const cardName = form.name;
        startNew();
        okMessage.value = `${cardName} 카드를 저장했어요.`;
        await reload();
      } catch (error) {
        errorMessage.value =
          error?.response?.data?.message ||
          error?.message ||
          "카드를 저장하지 못했어요.";
      } finally {
        isSaving.value = false;
      }
    }

    async function removeCard() {
      if (!form.editId) return;

      isSaving.value = true;
      errorMessage.value = "";
      okMessage.value = "";

      try {
        await deleteArcPerson(form.editId);
        okMessage.value = `${form.name} 카드를 삭제했어요.`;
        startNew();
        await reload();
      } catch (error) {
        errorMessage.value =
          error?.response?.data?.message ||
          error?.message ||
          "카드를 삭제하지 못했어요.";
      } finally {
        isSaving.value = false;
      }
    }

    onMounted(reload);

    return {
      board,
      cards,
      accounts,
      keyword,
      isLoading,
      isSaving,
      errorMessage,
      okMessage,
      form,
      stats,
      missingAccounts,
      careSections,
      totalFields,
      filledCount,
      fillPercent,
      sectionFilled,
      hasOption,
      toggleOption,
      isLongField,
      employmentKinds,
      tips,
      joinedMissing,
      residentPlaceholder,
      residentHint,
      startNew,
      startFromAccount,
      openCard,
      reload,
      submit,
      removeCard,
    };
  },
};
</script>

<style lang="scss" scoped>
@use "../../scss/_arc-ui" as *;
.admin-arc-people-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 24px;
  min-height: 100%;
  color: #ffffff;
}

.summary-card {
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.summary-card.warn {
  border-color: rgba(251, 191, 36, 0.36);
  background: rgba(251, 191, 36, 0.14);
}

.summary-card.danger {
  border-color: rgba(248, 113, 113, 0.36);
  background: rgba(248, 113, 113, 0.14);
}

.summary-sub {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}

.guide-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid rgba(244, 114, 182, 0.4);
  border-radius: 12px;
  background: rgba(244, 114, 182, 0.14);
  font-size: 12px;
  color: #f9a8d4;
}

.guide-line {
  line-height: 1.6;
}

.layout {
  display: grid;
  grid-template-columns: minmax(260px, 0.8fr) minmax(0, 1.6fr);
  gap: 16px;
}

@media (max-width: 980px) {
  .layout {
    grid-template-columns: 1fr;
  }
}

.panel {
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.panel-note {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.64);
  line-height: 1.6;
}

.mini-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.missing-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px dashed rgba(251, 191, 36, 0.36);
  border-radius: 12px;
  background: rgba(251, 191, 36, 0.14);
}

.missing-title {
  font-size: 11.5px;
  font-weight: 700;
  color: #fcd34d;
}

.missing-chip {
  padding: 5px 10px;
  border: 1px solid rgba(251, 191, 36, 0.36);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #fcd34d;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.card-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.person-card {
  display: grid;
  gap: 2px;
  padding: 12px 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.08);
  text-align: left;
  cursor: pointer;
}

.person-card.active {
  border-color: rgba(244, 114, 182, 0.6);
  background: rgba(244, 114, 182, 0.14);
}

.person-name {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 14px;
  font-weight: 800;
  color: #ffffff;
}

.person-name small {
  font-size: 10.5px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.5);
}

.person-meta {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.64);
}

.person-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.tag {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
}

.tag.warn {
  background: rgba(251, 191, 36, 0.18);
  color: #fcd34d;
}

.tag.info {
  background: rgba(96, 165, 250, 0.2);
  color: #93c5fd;
}

.tag.danger {
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}

.field {
  margin-bottom: 12px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.86);
}

.field input,
.field select,
.field textarea {
  font-weight: 400;
}

.field-hint {
  font-size: 11px;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.64);
  line-height: 1.6;
}

.section-title {
  margin: 6px 0 10px;
  padding-top: 12px;
  border-top: 1px dashed rgba(255, 255, 255, 0.12);
  font-size: 13px;
  font-weight: 800;
  color: #ffffff;

  small {
    margin-left: 6px;
    font-size: 11.5px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.64);
  }
}

.optional {
  margin-left: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  font-size: 10px;
  font-style: normal;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.64);
}

.care-progress {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 4px 0 16px;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
}

.care-progress-text {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.72);

  strong {
    color: #fbbf24;
  }
}

.care-hint {
  margin: 0 0 12px;
}

.care-progress-bar {
  flex: 1;
  min-width: 80px;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #f97316, #fbbf24);
    transition: width 0.25s ease;
  }
}

.care-section {
  margin-bottom: 10px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.03);

  summary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px;
    padding: 12px 14px;
    cursor: pointer;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      content: "▸";
      margin-right: 2px;
      color: rgba(255, 255, 255, 0.5);
      transition: transform 0.2s ease;
    }

    strong {
      font-size: 13px;
      font-weight: 800;
      color: #ffffff;
    }

    small {
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.6);
    }
  }

  &[open] > summary::before {
    transform: rotate(90deg);
  }

  &[open] > summary {
    border-bottom: 1px dashed rgba(255, 255, 255, 0.12);
  }

  .field-grid {
    padding: 14px;
  }
}

.care-count {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  font-size: 11px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.7);
}

.option-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.option-chip {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.78);
  cursor: pointer;

  &.on {
    border-color: rgba(251, 146, 60, 0.65);
    background: rgba(249, 115, 22, 0.22);
    color: #fed7aa;
  }
}

.form-actions {
  margin-top: 8px;
}
</style>
