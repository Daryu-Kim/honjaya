<template>
  <div class="admin-arc-emergency-print-view">
    <header class="page-header no-print">
      <div class="header-left">
        <p class="eyebrow">ARC SAFETY · ARC 대표(RN) 전용</p>
        <h1>119 응급 인계 인쇄</h1>
        <p class="description">
          사고가 났을 때 119·의료기관에 그대로 건네는 한 장 요약입니다.
          알레르기·복용약·지병처럼 현장에서 바로 물어보는 항목을 큰 글씨로 뽑고,
          필요하면 뒤에 추가 문진을 붙입니다.
        </p>
      </div>
      <nav class="header-links">
        <router-link to="/admin/arc/people" class="link-button"
          >인사카드</router-link
        >
        <router-link to="/admin/arc" class="link-button"
          >응급안전 홈</router-link
        >
      </nav>
    </header>

    <p v-if="errorMessage" class="error-box no-print">{{ errorMessage }}</p>

    <section class="summary-grid no-print">
      <article class="summary-card">
        <span class="summary-label">인사카드</span>
        <strong>{{ cards.length }}명</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">인쇄 대상</span>
        <strong>{{ printCards.length }}명</strong>
      </article>
      <article class="summary-card" :class="{ alert: gapCount > 0 }">
        <span class="summary-label">핵심 항목 누락</span>
        <strong>{{ gapCount }}명</strong>
      </article>
    </section>

    <section class="panel no-print">
      <div class="panel-head">
        <div>
          <h2>인쇄할 사람 고르기</h2>
          <p class="dim">
            처음에는 전 직원이 선택되어 있어요. 빼고 싶은 사람만 눌러 해제하면
            됩니다.
          </p>
        </div>
        <div class="panel-actions">
          <button type="button" class="mini-button" @click="selectAll">
            전체 선택
          </button>
          <button type="button" class="mini-button" @click="clearAll">
            선택 해제
          </button>
        </div>
      </div>

      <div class="picker-tools">
        <label class="field">
          <span>이름·연락처 검색</span>
          <input
            v-model.trim="keyword"
            type="search"
            placeholder="예: 김원재"
          />
        </label>
        <label class="toggle-field">
          <input v-model="includeExtras" type="checkbox" />
          <span>추가 문진까지 붙여 인쇄 (1인 2장 이상)</span>
        </label>
      </div>

      <ul v-if="filteredCards.length" class="picker-list">
        <li
          v-for="card in filteredCards"
          :key="card.id"
          class="picker-item"
          :class="{ off: !isPicked(card.id) }"
        >
          <label class="picker-main">
            <input
              type="checkbox"
              :checked="isPicked(card.id)"
              @change="togglePick(card.id)"
            />
            <span class="picker-name">{{ card.name }}</span>
            <span class="picker-role">{{
              card.roleLabel || employmentLabel(card)
            }}</span>
          </label>
          <span
            class="picker-flag"
            :class="gapsOf(card).length ? 'flag-warn' : 'flag-ok'"
          >
            {{ gapLabel(card) }}
          </span>
        </li>
      </ul>
      <p v-else-if="isLoading" class="empty-box">
        인사카드를 불러오는 중이에요…
      </p>
      <p v-else class="empty-box">
        {{
          keyword
            ? "검색 결과가 없어요."
            : "인사카드가 아직 없어요. 먼저 인사카드를 만들어 주세요."
        }}
      </p>

      <div class="print-actions">
        <span class="pick-count">선택 {{ printCards.length }}명</span>
        <button type="button" class="mini-button" @click="selectAllAndPrint">
          전체 인쇄
        </button>
        <button
          type="button"
          class="primary-button"
          :disabled="isLoading || !printCards.length"
          @click="printNow"
        >
          119 인계 인쇄
        </button>
      </div>

      <p class="warn-box">
        출력물에는 민감정보(건강·연락처)가 담깁니다. 119·의료기관에 건넨 뒤에는
        반드시 회수해 파기해 주세요.
      </p>
    </section>

    <div class="sheet-list">
      <article v-for="card in printCards" :key="card.id" class="paper-sheet">
        <header class="sheet-head">
          <div class="sheet-head-left">
            <p class="sheet-eyebrow">EMERGENCY HANDOVER · 119 인계용</p>
            <h2 class="sheet-title">
              {{ card.name }}
              <span>{{ card.roleLabel || employmentLabel(card) }}</span>
            </h2>
            <p class="sheet-sub">혼자야 응급 정보 요약 · {{ sheetStamp }}</p>
          </div>
          <div class="sheet-stamp">
            <span>긴급 연락</span>
            <b>{{ card.phone || "미기록" }}</b>
            <small>카드 갱신 {{ cardUpdatedAt(card) }}</small>
          </div>
        </header>

        <section class="sheet-block">
          <h3 class="sheet-block-title">1. 인적사항</h3>
          <dl class="kv-grid">
            <div class="kv">
              <dt>이름</dt>
              <dd>{{ card.name || "미기록" }}</dd>
            </div>
            <div class="kv">
              <dt>성별</dt>
              <dd :class="{ missing: !cell(card, 'profile', 'gender') }">
                {{ cell(card, "profile", "gender") || "미기록" }}
              </dd>
            </div>
            <div class="kv">
              <dt>생년월일</dt>
              <dd :class="{ missing: !card.birthOn }">
                {{ birthText(card) }}
              </dd>
            </div>
            <div class="kv">
              <dt>혈액형</dt>
              <dd :class="{ missing: !bloodText(card) }">
                {{ bloodText(card) }}
              </dd>
            </div>
            <div class="kv wide">
              <dt>주소</dt>
              <dd :class="{ missing: !card.address }">
                {{ card.address || "미기록" }}
              </dd>
            </div>
          </dl>
        </section>

        <section class="sheet-block sheet-critical">
          <h3 class="sheet-block-title before">
            2. 꼭 확인 — 알레르기 · 복용약 · 지병
          </h3>
          <dl class="kv-grid">
            <div v-for="row in CRITICAL_ROWS" :key="row.label" class="kv">
              <dt>{{ row.label }}</dt>
              <dd :class="{ missing: !criticalText(card, row) }">
                {{ criticalText(card, row) || "미기록" }}
              </dd>
            </div>
          </dl>
        </section>

        <section class="sheet-block">
          <h3 class="sheet-block-title">3. 응급 연락·이송</h3>
          <dl class="kv-grid">
            <div v-for="row in CONTACT_ROWS" :key="row.label" class="kv">
              <dt>{{ row.label }}</dt>
              <dd :class="{ missing: !row.get(card) }">
                {{ row.get(card) || "미기록" }}
              </dd>
            </div>
          </dl>
        </section>

        <template v-if="includeExtras">
          <section
            v-for="section in extrasFor(card)"
            :key="section.key"
            class="sheet-block sheet-extra"
          >
            <h3 class="sheet-block-title">{{ section.title }}</h3>
            <dl class="kv-grid dense">
              <div v-for="field in section.fields" :key="field.key" class="kv">
                <dt>{{ field.label }}</dt>
                <dd>{{ field.value }}</dd>
              </div>
            </dl>
          </section>
        </template>

        <footer class="sheet-foot">
          <div class="foot-sign">
            <span>인계자(대표) 확인</span>
            <span class="sign-line"></span>
            <span>인계 일시</span>
            <span class="sign-line"></span>
          </div>
          <p class="sheet-fineprint">
            119·의료기관 제공 동의: {{ consentText(card) }} · 이 문서는 사고
            현장 인계용 요약이며, AS-CARE 상세 건강기록을 대체하지 않습니다.
          </p>
          <p v-if="!healthReady(card)" class="sheet-fineprint strong">
            주의 — 건강 항목을 복호화하지 못했습니다. 값을 그대로 믿지 말고
            본인에게 직접 확인하세요.
          </p>
        </footer>
      </article>

      <p v-if="!printCards.length && !isLoading" class="empty-box no-print">
        인쇄할 사람을 한 명 이상 골라 주세요.
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";

import { fetchArcPeople, formatArcDateTime } from "@/lib/arc";

const PRINT_BODY_CLASS = "arc-emergency-print-open";
const SKIP_SECTIONS = new Set(["settlement", "consent"]);

const CRITICAL_ROWS = [
  {
    label: "알레르기",
    keys: ["allergies", "drugAllergy", "foodAllergy", "otherAllergy"],
  },
  { label: "알레르기 반응", keys: ["allergyReaction", "anaphylaxis"] },
  {
    label: "복용 중인 약",
    keys: ["medications", "bloodThinner", "recentMedication"],
  },
  { label: "복약 주의", keys: ["medicationNote", "otcCaution"] },
  {
    label: "지병·기왕력",
    keys: ["chronicList", "conditions", "currentTreatment"],
  },
  {
    label: "수술·입원",
    keys: ["surgeries", "hospitalHistory", "recentHospital"],
  },
  { label: "가족력", keys: ["familyHistory"] },
  { label: "임신·수유", keys: ["pregnancy", "pregnancyMonth"] },
  { label: "정신과 약·수면제", keys: ["mentalMedication", "sleepAid"] },
  { label: "장애·보조기기", keys: ["disability", "hearing", "vision"] },
];

const cards = ref([]);
const catalog = ref({});
const isLoading = ref(false);
const errorMessage = ref("");
const keyword = ref("");
const includeExtras = ref(true);
const picked = ref({});
const stamp = ref(new Date().toISOString());

const CONTACT_ROWS = [
  {
    label: "응급연락 1",
    get: (card) => joinText([card.emergencyName, card.emergencyPhone]),
  },
  { label: "보호자 2", get: guardian2Text },
  {
    label: "가족·비상연락",
    get: (card) => labeledText(card, "profile", ["family", "emergencyOrder"]),
  },
  { label: "주치의·단골병원", get: (card) => cell(card, "health", "doctor") },
  {
    label: "이송 희망 병원",
    get: (card) =>
      labeledText(card, "health", ["hospitalPreference", "transportConsent"]),
  },
  {
    label: "연명의료 의향서",
    get: (card) => cell(card, "health", "advanceDirective"),
  },
  { label: "현장 참고", get: (card) => cell(card, "health", "note") },
];

const cardById = computed(() => {
  const map = {};

  cards.value.forEach((card) => {
    map[card.id] = card;
  });

  return map;
});

const filteredCards = computed(() => {
  const query = keyword.value.trim().toLowerCase();

  if (!query) return cards.value;

  return cards.value.filter((card) =>
    [card.name, card.loginId, card.phone, card.roleLabel]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query))
  );
});

const printCards = computed(() =>
  cards.value.filter((card) => picked.value[card.id] !== false)
);

const gapCount = computed(
  () => printCards.value.filter((card) => gapsOf(card).length > 0).length
);

const sheetStamp = computed(() => formatArcDateTime(stamp.value));
const sections = computed(() => {
  const list = catalog.value.sections ?? [];

  if (list.length) return list;

  return [
    {
      key: "legacy-profile",
      bucket: "profile",
      title: "인사 정보",
      fields: catalog.value.profileFields ?? [],
    },
    {
      key: "legacy-health",
      bucket: "health",
      title: "건강 정보",
      fields: catalog.value.healthFields ?? [],
    },
  ].filter((section) => (section.fields ?? []).length);
});

const labelMap = computed(() => {
  const map = {};

  sections.value.forEach((section) => {
    (section.fields ?? []).forEach((field) => {
      map[`${field.bucket ?? section.bucket}:${field.key}`] = field.label;
    });
  });

  return map;
});

// 요약(1~3번)에 실린 항목 — 추가 문진에서 빼서 같은 값이 두 번 찍히지 않게 합니다.
const usedKeys = computed(() => {
  const keys = [
    "health:bloodType",
    "health:rhFactor",
    "profile:gender",
    "profile:guardian2Name",
    "profile:guardian2Relation",
    "profile:guardian2Phone",
    "profile:family",
    "profile:emergencyOrder",
    "health:doctor",
    "health:hospitalPreference",
    "health:transportConsent",
    "health:advanceDirective",
    "health:note",
  ];

  CRITICAL_ROWS.forEach((row) =>
    row.keys.forEach((key) => keys.push(`health:${key}`))
  );

  return new Set(keys);
});

function cell(card, bucket, key) {
  return String(card?.[bucket]?.[key] ?? "").trim();
}

function labelOf(bucket, key) {
  return labelMap.value[`${bucket}:${key}`] ?? key;
}

function joinText(values) {
  return values
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(" ");
}

function labeledText(card, bucket, keys) {
  return keys
    .map((key) => {
      const value = cell(card, bucket, key);

      return value
        ? keys.length > 1
          ? `${labelOf(bucket, key)} ${value}`
          : value
        : "";
    })
    .filter(Boolean)
    .join(" · ");
}

function criticalText(card, row) {
  return row.keys
    .map((key) => {
      const value = cell(card, "health", key);

      return value
        ? row.keys.length > 1
          ? `${labelOf("health", key)} ${value}`
          : value
        : "";
    })
    .filter(Boolean)
    .join(" · ");
}

function guardian2Text(card) {
  const name = cell(card, "profile", "guardian2Name");
  const relation = cell(card, "profile", "guardian2Relation");
  const phone = cell(card, "profile", "guardian2Phone");
  const head = [name, relation ? `(${relation})` : ""]
    .filter(Boolean)
    .join(" ");

  return [head, phone].filter(Boolean).join(" ");
}

function birthText(card) {
  if (!card.birthOn) return "미기록";

  const age = ageOf(card);

  return age ? `${card.birthOn} (만 ${age}세)` : card.birthOn;
}

function ageOf(card) {
  const raw = String(card?.birthOn ?? "").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";

  const birth = new Date(`${raw}T00:00:00`);

  if (Number.isNaN(birth.getTime())) return "";

  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const monthDiff = now.getMonth() - birth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) {
    age -= 1;
  }

  return age >= 0 && age < 130 ? String(age) : "";
}

function bloodText(card) {
  const type = cell(card, "health", "bloodType");
  const rh = cell(card, "health", "rhFactor");

  if (!type && !rh) return "";

  return rh ? `${type || "혈액형 미기록"} ${rh}` : type;
}

function consentText(card) {
  const third = cell(card, "health", "thirdPartyConsent");
  const on = cell(card, "health", "healthConsentOn");

  if (!third && !on) return "미확인";

  return [third, on ? `동의일 ${on}` : ""].filter(Boolean).join(" · ");
}

function healthReady(card) {
  return card.healthReady !== false;
}

function employmentLabel(card) {
  return card.employmentLabel || "직원";
}

function cardUpdatedAt(card) {
  return card.updatedAt ? formatArcDateTime(card.updatedAt) : "기록 없음";
}

function extrasFor(card) {
  const used = usedKeys.value;

  return sections.value
    .filter((section) => !SKIP_SECTIONS.has(section.key))
    .map((section) => ({
      key: section.key,
      title: section.title,
      fields: (section.fields ?? [])
        .filter(
          (field) => !used.has(`${field.bucket ?? section.bucket}:${field.key}`)
        )
        .map((field) => ({
          key: field.key,
          label: field.label,
          value: cell(card, section.bucket, field.key),
        }))
        .filter((field) => field.value),
    }))
    .filter((section) => section.fields.length);
}

function gapsOf(card) {
  const gaps = [];

  if (
    !cell(card, "health", "allergies") &&
    !cell(card, "health", "drugAllergy") &&
    !cell(card, "health", "foodAllergy")
  ) {
    gaps.push("알레르기");
  }
  if (
    !cell(card, "health", "medications") &&
    !cell(card, "health", "bloodThinner")
  ) {
    gaps.push("복용약");
  }
  if (
    !cell(card, "health", "conditions") &&
    !cell(card, "health", "chronicList")
  ) {
    gaps.push("지병");
  }
  if (!card.emergencyPhone) gaps.push("비상연락처");
  if (!card.birthOn) gaps.push("생년월일");

  return gaps;
}

function gapLabel(card) {
  const gaps = gapsOf(card);

  return gaps.length ? `${gaps.join("·")} 미기록` : "핵심 항목 입력됨";
}

function isPicked(id) {
  return Boolean(cardById.value[id]) && picked.value[id] !== false;
}

function togglePick(id) {
  picked.value = { ...picked.value, [id]: !isPicked(id) };
}

function selectAll() {
  const next = {};

  cards.value.forEach((card) => {
    next[card.id] = true;
  });

  picked.value = next;
}

function clearAll() {
  const next = {};

  cards.value.forEach((card) => {
    next[card.id] = false;
  });

  picked.value = next;
}

async function load() {
  isLoading.value = true;
  errorMessage.value = "";

  try {
    const payload = await fetchArcPeople();

    cards.value = payload?.cards ?? [];
    catalog.value = payload?.catalog ?? {};

    const next = {};

    cards.value.forEach((card) => {
      next[card.id] = picked.value[card.id] !== false;
    });

    picked.value = next;
    stamp.value = new Date().toISOString();
  } catch (error) {
    errorMessage.value = error?.message || "인사카드를 불러오지 못했어요.";
  } finally {
    isLoading.value = false;
  }
}

async function printNow() {
  if (!printCards.value.length) return;

  stamp.value = new Date().toISOString();
  await nextTick();

  if (typeof window !== "undefined") window.print();
}

async function selectAllAndPrint() {
  selectAll();
  await printNow();
}

onMounted(async () => {
  document.body.classList.add(PRINT_BODY_CLASS);
  await load();
});

onBeforeUnmount(() => {
  document.body.classList.remove(PRINT_BODY_CLASS);
});
</script>

<style lang="scss" scoped>
@use "../../scss/_arc-ui" as *;

.admin-arc-emergency-print-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.picker-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 14px;
  margin-bottom: 12px;
}

.picker-tools .field {
  flex: 1 1 220px;
  min-width: 180px;
}

.toggle-field {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border: 1px solid rgba(148, 163, 184, 0.32);
  border-radius: 10px;
  font-size: 12.5px;
  color: #cbd5f5;
}

.picker-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.picker-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.28);
}

.picker-item.off {
  opacity: 0.5;
}

.picker-main {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.picker-name {
  font-size: 13.5px;
  font-weight: 700;
  color: #e2e8f0;
}

.picker-role {
  font-size: 11.5px;
  color: #94a3b8;
}

.picker-flag {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
}

.picker-flag.flag-warn {
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}

.picker-flag.flag-ok {
  background: rgba(74, 222, 128, 0.16);
  color: #86efac;
}

.print-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
}

.pick-count {
  margin-right: auto;
  font-size: 12.5px;
  font-weight: 700;
  color: #cbd5f5;
}

.print-actions .warn-box {
  flex-basis: 100%;
  margin: 0;
}

.sheet-list {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.paper-sheet {
  padding: 24px 26px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  color: #0f172a;
}

.sheet-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 10px;
  border-bottom: 2px solid #0f172a;
}

.sheet-eyebrow {
  margin: 0 0 2px;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #b91c1c;
}

.sheet-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 3px;
  font-size: 26px;
  font-weight: 800;
  line-height: 1.15;
}

.sheet-title span {
  font-size: 12.5px;
  font-weight: 700;
  color: #475569;
}

.sheet-sub {
  margin: 0;
  font-size: 11.5px;
  color: #475569;
}

.sheet-stamp {
  display: grid;
  gap: 1px;
  text-align: right;
  font-size: 11.5px;
  color: #334155;
}

.sheet-stamp span {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #b91c1c;
}

.sheet-stamp b {
  font-size: 15px;
  font-weight: 800;
}

.sheet-stamp small {
  font-size: 10px;
  color: #64748b;
}

.sheet-block {
  margin-top: 14px;
  break-inside: avoid;
}

.sheet-block-title {
  margin: 0 0 6px;
  padding-bottom: 4px;
  border-bottom: 1px solid #cbd5e1;
  font-size: 12.5px;
  font-weight: 800;
}

.sheet-block-title.before {
  color: #b91c1c;
  border-bottom-color: #fca5a5;
}

.sheet-critical {
  padding: 10px 12px;
  border: 1.5px solid #ef4444;
  border-radius: 5px;
  background: #fef2f2;
}

.kv-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 18px;
  margin: 0;
}

.kv-grid.dense {
  gap: 3px 18px;
}

.kv {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.5;
}

.kv.wide {
  grid-column: 1 / -1;
}

.kv dt {
  flex: 0 0 92px;
  font-weight: 700;
  color: #334155;
}

.kv dd {
  flex: 1 1 auto;
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.kv-grid.dense .kv dt {
  flex-basis: 104px;
  font-weight: 600;
  color: #475569;
}

.kv-grid.dense .kv {
  font-size: 11.5px;
}

.kv dd.missing {
  color: #b91c1c;
  font-weight: 700;
}

.sheet-foot {
  margin-top: 16px;
  padding-top: 10px;
  border-top: 1px dashed #cbd5e1;
  break-inside: avoid;
}

.foot-sign {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #334155;
}

.sign-line {
  flex: 0 0 120px;
  height: 14px;
  border-bottom: 1px solid #94a3b8;
}

.sheet-fineprint {
  margin: 7px 0 0;
  font-size: 10px;
  line-height: 1.55;
  color: #64748b;
}

.sheet-fineprint.strong {
  color: #b91c1c;
  font-weight: 700;
}

@media (max-width: 720px) {
  .paper-sheet {
    padding: 16px 14px;
  }

  .kv-grid {
    grid-template-columns: 1fr;
  }

  .kv dt {
    flex-basis: 78px;
  }

  .sheet-title {
    font-size: 20px;
  }

  .sheet-stamp {
    text-align: left;
  }

  .print-actions {
    justify-content: stretch;
  }

  .print-actions .primary-button {
    width: 100%;
  }
}
</style>

<style>
/* 인쇄용 — scoped 로 두면 body·레이아웃 선택자에 닿지 않아 따로 둡니다. */
@media print {
  @page {
    size: A4;
    margin: 10mm;
  }

  body.arc-emergency-print-open .admin-sidebar,
  body.arc-emergency-print-open .admin-topbar,
  body.arc-emergency-print-open .mobile-menu-backdrop,
  body.arc-emergency-print-open .no-print {
    display: none !important;
  }

  body.arc-emergency-print-open .admin-main {
    display: block;
    margin: 0;
  }

  body.arc-emergency-print-open .admin-content {
    padding: 0;
    background: #ffffff;
  }

  body.arc-emergency-print-open .admin-arc-emergency-print-view {
    gap: 0;
  }

  body.arc-emergency-print-open .paper-sheet {
    padding: 0;
    border: none;
    border-radius: 0;
    page-break-after: always;
    break-after: page;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  body.arc-emergency-print-open .paper-sheet:last-of-type {
    page-break-after: auto;
    break-after: auto;
  }
}
</style>
