<template>
  <div class="user-entry-view">
    <div v-if="!isMobile" class="desktop-block">
      <div class="desktop-card">
        <p class="desktop-eyebrow">MOBILE ONLY</p>
        <h1>모바일로 이용해주세요</h1>
        <p>QR 입장은 모바일 환경에서만 진행할 수 있어요.</p>
      </div>
    </div>

    <div v-else class="seat-landing">
      <main class="landing-main">
        <div class="brand-block">
          <div class="brand-logo-wrap">
            <img :src="logoUrl" alt="혼자야 로고" class="brand-logo" />
          </div>
          <h1>혼자야</h1>
          <p class="brand-tagline">혼자 와도, 어색하지 않게.</p>
        </div>

        <template v-if="hasTableInfo">
          <section class="seat-ready">
            <div class="seat-pill">{{ tableSeatText }}</div>
            <p class="seat-caption">QR 좌석이 자동으로 입력됐어요.</p>

            <button
              type="button"
              class="checkin-open-button"
              :disabled="isValidatingTable || isPreparingEntry"
              @click="openCheckin"
            >
              좌석 체크인
            </button>
          </section>
        </template>

        <template v-else>
          <section class="landing-picker">
            <template v-if="isValidatingTable">
              <p class="landing-state">좌석 정보를 확인하는 중이에요.</p>
            </template>

            <template v-else-if="entryErrorMessage">
              <div class="landing-error">
                <p>{{ entryErrorMessage }}</p>
                <div class="landing-error-actions">
                  <button type="button" @click="retryTableInfo">
                    다시 시도
                  </button>
                  <button type="button" @click="resetTableSelection">
                    다른 자리 선택
                  </button>
                </div>
              </div>
            </template>

            <template v-else>
              <h2>몇 번 자리에 앉으셨나요?</h2>
              <p class="landing-picker-copy">
                자리 번호를 선택하면 좌석 체크인을 시작할 수 있어요.
              </p>

              <p v-if="isLoadingTableMaster" class="landing-state">
                자리 목록을 불러오는 중이에요.
              </p>

              <div v-else-if="tableMasterError" class="landing-error">
                <p>{{ tableMasterError }}</p>
                <button type="button" @click="loadTableMaster">
                  다시 시도
                </button>
              </div>

              <p v-else-if="!tableZoneGroups.length" class="landing-state">
                사용할 수 있는 자리가 없어요. 직원에게 문의해 주세요.
              </p>

              <div v-else class="table-picker">
                <div
                  v-for="group in tableZoneGroups"
                  :key="group.zone"
                  class="zone-group"
                >
                  <p class="zone-title">{{ group.label }}</p>
                  <div class="zone-grid">
                    <button
                      v-for="table in group.tables"
                      :key="table.number"
                      type="button"
                      class="table-tile"
                      :aria-label="`${table.ariaLabel} 선택`"
                      @click="selectTable(table)"
                    >
                      {{ table.shortLabel }}
                    </button>
                  </div>
                </div>
              </div>
            </template>
          </section>
        </template>

        <router-link to="/shop" class="shop-entry">
          <span>전자담배 구매 예약</span>
          <span class="shop-entry-arrow">›</span>
        </router-link>
      </main>

      <footer class="landing-footer">
        주문과 결제는 카운터에서 편하게 도와드릴게요.
      </footer>
    </div>

    <div
      v-if="isCheckinOpen && hasTableInfo"
      class="checkin-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-modal-title"
      @click.self="closeCheckin"
    >
      <section class="checkin-sheet">
        <header class="sheet-header">
          <h2 id="checkin-modal-title">좌석 체크인</h2>
          <button
            type="button"
            class="sheet-close"
            aria-label="닫기"
            :disabled="isPreparingEntry"
            @click="closeCheckin"
          >
            ×
          </button>
        </header>

        <div class="sheet-scroll">
          <div class="checkin-notice">
            <p>
              성별과 나이대는 좌석 표시와 매장 통계에 활용되며, 프로필 정보는
              영업 종료 후 삭제됩니다.
            </p>
            <button
              type="button"
              class="notice-detail-button"
              @click="showPrivacyDetail = !showPrivacyDetail"
            >
              {{ showPrivacyDetail ? "간단히 보기" : "자세히 보기" }}
            </button>
            <p v-if="showPrivacyDetail" class="notice-detail-copy">
              입력한 MBTI, 오늘의 목적, 분위기, TMI, 선호 술은 매장 운영
              통계에만 활용돼요. 이름·연락처 같은 개인 식별 정보는 수집하지
              않으며, 원본 프로필은 다음 영업일부터 조회되지 않습니다.
            </p>
          </div>

          <div class="seat-confirm-card">
            <div>
              <strong>{{ tableSeatText }}</strong>
              <span>QR 좌석 자동 입력됨</span>
            </div>
            <span class="seat-confirm-check" aria-hidden="true">✓</span>
          </div>

          <section class="form-block">
            <h3>성별 <em>필수</em></h3>
            <div class="choice-grid two">
              <button
                v-for="option in GENDER_OPTIONS"
                :key="option.value"
                type="button"
                class="choice-chip"
                :class="{ selected: selectedGender === option.value }"
                :aria-pressed="selectedGender === option.value"
                @click="selectedGender = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </section>

          <section class="form-block">
            <h3>나이대 <em>필수</em></h3>
            <div class="choice-grid three">
              <button
                v-for="option in AGE_GROUP_OPTIONS"
                :key="option.value"
                type="button"
                class="choice-chip"
                :class="{ selected: selectedAgeGroup === option.value }"
                :aria-pressed="selectedAgeGroup === option.value"
                @click="selectedAgeGroup = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </section>

          <button
            type="button"
            class="profile-toggle"
            :aria-expanded="isProfileExpanded"
            @click="isProfileExpanded = !isProfileExpanded"
          >
            <span>프로필 더 채우기 (선택): MBTI · 오늘의 목적 · TMI</span>
            <span
              class="profile-toggle-arrow"
              :class="{ open: isProfileExpanded }"
              >⌄</span
            >
          </button>

          <div v-if="isProfileExpanded" class="profile-extra">
            <section class="form-block">
              <h3>MBTI</h3>
              <div class="choice-grid four">
                <button
                  v-for="mbti in MBTI_OPTIONS"
                  :key="mbti"
                  type="button"
                  class="choice-chip compact"
                  :class="{ selected: selectedMbti === mbti }"
                  :aria-pressed="selectedMbti === mbti"
                  @click="toggleSingle(selectedMbti, mbti, 'mbti')"
                >
                  {{ mbti }}
                </button>
              </div>
            </section>

            <section class="form-block">
              <h3>오늘의 목적</h3>
              <div class="choice-grid two">
                <button
                  v-for="option in PURPOSE_OPTIONS"
                  :key="option.value"
                  type="button"
                  class="choice-chip text"
                  :class="{ selected: selectedPurpose === option.value }"
                  :aria-pressed="selectedPurpose === option.value"
                  @click="
                    toggleSingle(selectedPurpose, option.value, 'purpose')
                  "
                >
                  {{ option.label }}
                </button>
              </div>
            </section>

            <section class="form-block">
              <h3>선호 분위기</h3>
              <div class="choice-grid two">
                <button
                  v-for="option in VIBE_OPTIONS"
                  :key="option.value"
                  type="button"
                  class="choice-chip text"
                  :class="{ selected: selectedVibe === option.value }"
                  :aria-pressed="selectedVibe === option.value"
                  @click="toggleSingle(selectedVibe, option.value, 'vibe')"
                >
                  {{ option.label }}
                </button>
              </div>
            </section>

            <section class="form-block">
              <label class="field-label" for="checkin-tmi">TMI 한 줄</label>
              <input
                id="checkin-tmi"
                v-model="tmi"
                type="text"
                class="text-input"
                maxlength="100"
                placeholder="예: 오늘 처음 혼술 도전"
                autocomplete="off"
              />
            </section>

            <section class="form-block">
              <label class="field-label" for="checkin-drink">선호 술</label>
              <input
                id="checkin-drink"
                v-model="preferredDrink"
                type="text"
                class="text-input"
                maxlength="60"
                placeholder="예: 위스키, 하이볼"
                autocomplete="off"
              />
            </section>
          </div>

          <label class="public-toggle">
            <input v-model="isPublic" type="checkbox" class="public-input" />
            <span class="public-box" aria-hidden="true">{{
              isPublic ? "✓" : ""
            }}</span>
            <span class="public-text">
              좌석 정보 공개
              <small>(성별은 항상 공개)</small>
            </span>
          </label>

          <p v-if="checkinError" class="checkin-error">{{ checkinError }}</p>
        </div>

        <footer class="sheet-footer">
          <button
            type="button"
            class="checkin-submit-button"
            :disabled="!canSubmit || isPreparingEntry"
            @click="handleSubmitCheckin"
          >
            {{ isPreparingEntry ? "저장 중..." : "저장하고 시작하기" }}
          </button>
        </footer>
      </section>
    </div>

    <router-link to="/admin" class="staff-entry-link">관리자</router-link>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import logoUrl from "@/assets/logo.png";
import { runGlobalBusy } from "@/lib/globalBusy";
import { loadGuestTableInfo, startGuestSession } from "@/lib/guestAuth";
import { normalizeTableNumber } from "@/lib/orderSheet";
import { fetchTableMaster, tableLabelOf, zoneLabel } from "@/lib/tableMaster";

const GENDER_OPTIONS = [
  { value: "MALE", label: "남" },
  { value: "FEMALE", label: "여" },
];

const AGE_GROUP_OPTIONS = [
  { value: "20s_early", label: "20대 초반" },
  { value: "20s_mid", label: "20대 중반" },
  { value: "20s_late", label: "20대 후반" },
  { value: "30s_early", label: "30대 초반" },
  { value: "30s_mid", label: "30대 중반" },
  { value: "30s_late", label: "30대 후반" },
  { value: "40plus", label: "40대+" },
];

const MBTI_OPTIONS = [
  "INTJ",
  "INTP",
  "ENTJ",
  "ENTP",
  "INFJ",
  "INFP",
  "ENFJ",
  "ENFP",
  "ISTJ",
  "ISFJ",
  "ESTJ",
  "ESFJ",
  "ISTP",
  "ISFP",
  "ESTP",
  "ESFP",
];

const PURPOSE_OPTIONS = [
  { value: "chat", label: "편하게 대화하고 싶어요" },
  { value: "meet_new", label: "새로운 사람 만나고 싶어요" },
  { value: "talk_to_me", label: "말 걸어주시면 감사하겠습니다" },
  { value: "quiet_drink", label: "조용히 마시고 싶어요" },
  { value: "loud_today", label: "오늘은 좀 떠들고 싶어요" },
  { value: "drinking_buddy", label: "술친구 찾는 중이에요" },
  { value: "just_one", label: "일단 한잔하러 왔어요" },
];

const VIBE_OPTIONS = [
  { value: "quiet", label: "조용조용" },
  { value: "calm", label: "차분함" },
  { value: "calm_chat", label: "잔잔한 수다" },
  { value: "moderately_lively", label: "적당히 활발함" },
  { value: "high_energy", label: "텐션 높음" },
  { value: "party_today", label: "오늘만큼은 파티" },
  { value: "follow_mood", label: "분위기 따라가요" },
];

const router = useRouter();
const route = useRoute();

const isMobile = ref(true);
const tableNumber = ref("");
const displayName = ref("");
const tableNickname = ref("");
const isValidatingTable = ref(false);
const isPreparingEntry = ref(false);
const entryErrorMessage = ref("");

const tableMaster = ref([]);
const isLoadingTableMaster = ref(false);
const tableMasterError = ref("");

const isCheckinOpen = ref(false);
const isProfileExpanded = ref(false);
const showPrivacyDetail = ref(false);
const selectedGender = ref("");
const selectedAgeGroup = ref("");
const selectedMbti = ref("");
const selectedPurpose = ref("");
const selectedVibe = ref("");
const tmi = ref("");
const preferredDrink = ref("");
const isPublic = ref(false);
const checkinError = ref("");

const tableSeatText = computed(() => {
  const number = Number(tableNumber.value);

  return Number.isFinite(number) && number > 0
    ? `${number}번 자리`
    : "자리 정보 없음";
});

const hasTableInfo = computed(() => {
  return (
    Boolean(tableNumber.value) &&
    Boolean(displayName.value) &&
    !entryErrorMessage.value &&
    !isValidatingTable.value
  );
});

const canSubmit = computed(() => {
  return Boolean(selectedGender.value) && Boolean(selectedAgeGroup.value);
});

const tableZoneGroups = computed(() => {
  const groups = new Map();

  for (const table of tableMaster.value) {
    const number = normalizeTableNumber(table.tableNumber);

    if (!number) continue;

    const zone =
      String(table.zone || "").toUpperCase() === "BAR" ? "BAR" : "LARGE";

    if (!groups.has(zone)) {
      groups.set(zone, { zone, label: zoneLabel(zone), tables: [] });
    }

    groups.get(zone).tables.push({
      number,
      shortLabel: number,
      ariaLabel: tableLabelOf(table),
    });
  }

  return [...groups.values()];
});

function detectMobile() {
  const ua = navigator.userAgent || navigator.vendor || window.opera;
  isMobile.value =
    /android|iphone|ipad|ipod|mobile|windows phone/i.test(ua) ||
    window.innerWidth <= 1024;
}

function resolveTableNumberFromRoute() {
  const queryTable = String(route.query.table || "").trim();
  const paramsTable = String(route.params.tableNumber || "").trim();

  return normalizeTableNumber(queryTable || paramsTable);
}

function initializeEntryInfo() {
  const resolvedTableNumber = resolveTableNumberFromRoute();

  tableNumber.value = resolvedTableNumber;
  displayName.value = resolvedTableNumber ? `No.${resolvedTableNumber}` : "";
}

async function prefillEntryInfo() {
  if (!tableNumber.value) return;

  isValidatingTable.value = true;
  entryErrorMessage.value = "";

  try {
    const tableInfo = await loadGuestTableInfo(tableNumber.value);

    if (!tableInfo) {
      throw new Error("사용할 수 없는 테이블이에요. 직원에게 문의해 주세요.");
    }

    displayName.value = tableInfo.displayName || `No.${tableNumber.value}`;
    tableNickname.value = tableInfo.tableNickname || "";
  } catch (error) {
    console.error("입장 정보 조회 실패:", error);
    entryErrorMessage.value =
      error?.message || "테이블 정보를 확인하지 못했어요.";
  } finally {
    isValidatingTable.value = false;
  }
}

async function retryTableInfo() {
  await prefillEntryInfo();
}

async function loadTableMaster() {
  if (isLoadingTableMaster.value) return;

  isLoadingTableMaster.value = true;
  tableMasterError.value = "";

  try {
    const rows = await fetchTableMaster();

    tableMaster.value = rows.filter((table) => table.isActive !== false);
  } catch (error) {
    console.error("테이블 목록 조회 실패:", error);
    tableMasterError.value =
      "자리 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
  } finally {
    isLoadingTableMaster.value = false;
  }
}

async function selectTable(table) {
  if (!table?.number || isPreparingEntry.value) return;

  tableNumber.value = table.number;
  displayName.value = `No.${table.number}`;
  tableNickname.value = "";
  entryErrorMessage.value = "";

  await prefillEntryInfo();

  if (hasTableInfo.value) {
    openCheckin();
  }
}

function resetTableSelection() {
  tableNumber.value = "";
  displayName.value = "";
  tableNickname.value = "";
  entryErrorMessage.value = "";
  isValidatingTable.value = false;
  isCheckinOpen.value = false;

  if (route.query.table) {
    const restQuery = { ...route.query };
    delete restQuery.table;
    router.replace({ path: route.path, query: restQuery });
  }

  if (!tableMaster.value.length) {
    loadTableMaster();
  }
}

function openCheckin() {
  if (!hasTableInfo.value) return;

  checkinError.value = "";
  isCheckinOpen.value = true;
}

function closeCheckin() {
  if (isPreparingEntry.value) return;
  isCheckinOpen.value = false;
}

function toggleSingle(currentValue, nextValue, field) {
  const next = currentValue === nextValue ? "" : nextValue;

  if (field === "mbti") selectedMbti.value = next;
  if (field === "purpose") selectedPurpose.value = next;
  if (field === "vibe") selectedVibe.value = next;
}

async function handleSubmitCheckin() {
  if (!canSubmit.value || isPreparingEntry.value || !hasTableInfo.value) return;

  await runGlobalBusy(async () => {
    isPreparingEntry.value = true;
    checkinError.value = "";

    try {
      await startGuestSession({
        tableNumber: tableNumber.value,
        nickname: tableNickname.value,
        checkin: {
          gender: selectedGender.value,
          ageGroup: selectedAgeGroup.value,
          mbti: selectedMbti.value,
          purpose: selectedPurpose.value,
          vibe: selectedVibe.value,
          tmi: tmi.value,
          preferredDrink: preferredDrink.value,
          isPublic: isPublic.value,
        },
      });

      router.push("/user/main");
    } catch (error) {
      console.error("좌석 체크인 실패:", error);
      checkinError.value =
        error?.message ||
        "좌석 체크인 중 문제가 발생했어요. 다시 시도해 주세요.";
    } finally {
      isPreparingEntry.value = false;
    }
  }, "좌석 체크인 중이에요.");
}

onMounted(() => {
  detectMobile();
  initializeEntryInfo();

  if (tableNumber.value) {
    prefillEntryInfo();
    return;
  }

  loadTableMaster();
});
</script>

<style scoped lang="scss">
.user-entry-view {
  min-height: 100dvh;
  background: #0b0810;
  color: #ffffff;
}

.desktop-block {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: linear-gradient(180deg, #1a1222 0%, #0b0810 100%);
}

.desktop-card {
  width: 100%;
  max-width: 420px;
  padding: 28px 24px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.08);
  text-align: center;

  .desktop-eyebrow {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.6);
  }

  h1 {
    margin: 0 0 12px;
    font-size: 28px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 15px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.76);
  }
}

.seat-landing {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: radial-gradient(
      circle at 50% 16%,
      rgba(86, 52, 122, 0.55) 0%,
      transparent 46%
    ),
    linear-gradient(180deg, #17101f 0%, #0d0913 58%, #08060c 100%);
}

.landing-main {
  flex: 1;
  width: 100%;
  max-width: 440px;
  margin: 0 auto;
  padding: 56px 22px 24px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.brand-block {
  text-align: center;
}

.brand-logo-wrap {
  width: 96px;
  height: 96px;
  margin: 0 auto 18px;
  border-radius: 50%;
  padding: 3px;
  background: linear-gradient(
    145deg,
    rgba(255, 255, 255, 0.55),
    rgba(255, 255, 255, 0.08)
  );
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
}

.brand-logo {
  width: 100%;
  height: 100%;
  display: block;
  border-radius: 50%;
  object-fit: cover;
  background: #18111f;
}

.brand-block h1 {
  margin: 0;
  font-size: 30px;
  font-weight: 800;
  letter-spacing: -0.04em;
}

.brand-tagline {
  margin: 8px 0 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.62);
}

.seat-ready {
  margin-top: 52px;
  text-align: center;
}

.seat-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 104px;
  height: 40px;
  padding: 0 20px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.07);
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.01em;
}

.seat-caption {
  margin: 10px 0 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.46);
}

.checkin-open-button {
  width: 100%;
  height: 58px;
  margin-top: 28px;
  border: none;
  border-radius: 18px;
  background: #ffffff;
  color: #120b16;
  font-size: 16px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 14px 30px rgba(0, 0, 0, 0.32);

  &:active {
    transform: scale(0.985);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.landing-picker {
  margin-top: 42px;
  padding: 20px 16px;
  border-radius: 24px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.05);

  h2 {
    margin: 0;
    text-align: center;
    font-size: 20px;
    font-weight: 800;
  }
}

.landing-picker-copy {
  margin: 8px 0 18px;
  text-align: center;
  font-size: 13px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.58);
}

.landing-state {
  margin: 0;
  padding: 18px 8px;
  text-align: center;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.62);
}

.landing-error {
  padding: 14px;
  border-radius: 16px;
  background: rgba(252, 165, 165, 0.12);
  text-align: center;

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
    color: #fecaca;
  }

  button {
    margin-top: 10px;
    height: 36px;
    padding: 0 14px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
}

.landing-error-actions {
  display: flex;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}

.table-picker {
  display: grid;
  gap: 18px;
}

.zone-title {
  margin: 0 0 8px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: rgba(255, 255, 255, 0.5);
}

.zone-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
  gap: 8px;
}

.table-tile {
  height: 50px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.07);
  color: #ffffff;
  font-size: 17px;
  font-weight: 800;
  cursor: pointer;

  &:active {
    background: rgba(255, 255, 255, 0.18);
  }
}

.shop-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 22px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.035);
  color: rgba(255, 255, 255, 0.58);
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
}

.shop-entry-arrow {
  font-size: 17px;
  color: rgba(255, 255, 255, 0.36);
}

.landing-footer {
  padding: 18px 20px calc(18px + env(safe-area-inset-bottom));
  text-align: center;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.34);
}

.checkin-modal {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-top: 24px;
  background: rgba(0, 0, 0, 0.66);
  backdrop-filter: blur(7px);
}

.checkin-sheet {
  width: 100%;
  max-width: 520px;
  max-height: 92dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 28px 28px 0 0;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-bottom: none;
  background: linear-gradient(180deg, #1c1525 0%, #120d18 100%);
  box-shadow: 0 -18px 50px rgba(0, 0, 0, 0.48);
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 20px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  flex-shrink: 0;

  h2 {
    margin: 0;
    font-size: 19px;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
}

.sheet-close {
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.72);
  font-size: 24px;
  line-height: 1;
  cursor: pointer;

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.sheet-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 20px;
  -webkit-overflow-scrolling: touch;
}

.checkin-notice {
  padding: 13px 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.055);

  p {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.64);
  }
}

.notice-detail-button {
  margin-top: 7px;
  padding: 0;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.82);
  font-size: 11px;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
}

.notice-detail-copy {
  margin-top: 9px !important;
  padding-top: 9px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.54) !important;
}

.seat-confirm-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding: 14px 15px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.045);

  strong {
    display: block;
    font-size: 15px;
    font-weight: 800;
  }

  span {
    display: block;
    margin-top: 3px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.46);
  }
}

.seat-confirm-check {
  display: flex !important;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  margin-top: 0 !important;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  font-size: 13px !important;
  font-weight: 800;
}

.form-block {
  margin-top: 20px;

  h3 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 800;
    color: rgba(255, 255, 255, 0.88);

    em {
      margin-left: 5px;
      font-size: 10px;
      font-style: normal;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.38);
    }
  }
}

.choice-grid {
  display: grid;
  gap: 8px;

  &.two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  &.three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  &.four {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.choice-chip {
  min-height: 44px;
  padding: 8px 10px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.78);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  word-break: keep-all;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;

  &.compact {
    min-height: 42px;
    padding: 6px 4px;
    font-size: 12px;
    letter-spacing: 0.02em;
  }

  &.text {
    min-height: 46px;
    padding: 9px 10px;
    text-align: left;
    font-size: 12px;
    line-height: 1.35;
  }

  &.selected {
    border-color: #ffffff;
    background: #ffffff;
    color: #120b16;
    font-weight: 800;
  }
}

.profile-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 20px;
  padding: 14px 15px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.055);
  color: rgba(255, 255, 255, 0.82);
  font-size: 12px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.profile-toggle-arrow {
  font-size: 18px;
  line-height: 1;
  color: rgba(255, 255, 255, 0.48);
  transition: transform 0.18s ease;

  &.open {
    transform: rotate(180deg);
  }
}

.profile-extra {
  padding-bottom: 2px;
}

.field-label {
  display: block;
  margin-bottom: 10px;
  font-size: 13px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.88);
}

.text-input {
  width: 100%;
  height: 46px;
  padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.055);
  color: #ffffff;
  font-size: 13px;
  outline: none;

  &::placeholder {
    color: rgba(255, 255, 255, 0.34);
  }

  &:focus {
    border-color: rgba(255, 255, 255, 0.42);
  }
}

.public-toggle {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
  padding: 14px 15px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.045);
  cursor: pointer;
}

.public-input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}

.public-box {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.32);
  background: rgba(255, 255, 255, 0.04);
  color: #120b16;
  font-size: 13px;
  font-weight: 900;
}

.public-input:checked + .public-box {
  border-color: #ffffff;
  background: #ffffff;
}

.public-input:focus-visible + .public-box {
  outline: 2px solid rgba(255, 255, 255, 0.55);
  outline-offset: 2px;
}

.public-text {
  font-size: 13px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.86);

  small {
    margin-left: 4px;
    font-size: 11px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.42);
  }
}

.checkin-error {
  margin: 14px 0 0;
  padding: 11px 13px;
  border-radius: 14px;
  background: rgba(252, 165, 165, 0.14);
  color: #fecaca;
  font-size: 12px;
  line-height: 1.55;
}

.sheet-footer {
  flex-shrink: 0;
  padding: 12px 20px calc(16px + env(safe-area-inset-bottom));
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(16, 11, 22, 0.96);
}

.checkin-submit-button {
  width: 100%;
  height: 52px;
  border: none;
  border-radius: 16px;
  background: #ffffff;
  color: #120b16;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;

  &:disabled {
    opacity: 0.36;
    cursor: not-allowed;
  }
}

.staff-entry-link {
  position: fixed;
  right: 10px;
  bottom: 8px;
  z-index: 5;
  padding: 4px 6px;
  font-size: 11px;
  letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.2);
  text-decoration: none;

  &:hover,
  &:focus-visible {
    color: rgba(255, 255, 255, 0.52);
  }
}

@media (min-width: 640px) {
  .checkin-modal {
    align-items: center;
    padding: 24px;
  }

  .checkin-sheet {
    border-radius: 28px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }

  .sheet-footer {
    border-radius: 0 0 28px 28px;
  }
}
</style>
