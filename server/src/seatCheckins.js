// 좌석 체크인 프로필 저장과 관리자 통계 집계.
//
// 원본 프로필은 영업일이 지나면 지우되, 모든 선택 항목은 영업일별 집계 테이블에
// 남겨서 기간별 통계를 계속 볼 수 있게 합니다.
import { toBusinessDate } from "./businessDay.js";
import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";

export const GENDER_VALUES = new Set(["MALE", "FEMALE"]);

export const AGE_GROUP_VALUES = new Set([
  "20s_early",
  "20s_mid",
  "20s_late",
  "30s_early",
  "30s_mid",
  "30s_late",
  "40plus",
]);

export const MBTI_VALUES = new Set([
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
]);

export const PURPOSE_VALUES = new Set([
  "chat",
  "meet_new",
  "talk_to_me",
  "quiet_drink",
  "loud_today",
  "drinking_buddy",
  "just_one",
]);

export const VIBE_VALUES = new Set([
  "quiet",
  "calm",
  "calm_chat",
  "moderately_lively",
  "high_energy",
  "party_today",
  "follow_mood",
]);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;

function cleanText(value, maxLength) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function readOptionalEnum(raw, allowed, label, { uppercase = false } = {}) {
  let value = cleanText(raw ?? "", 64);

  if (uppercase) {
    value = value.toUpperCase();
  }

  if (!value) {
    return "";
  }

  if (!allowed.has(value)) {
    throw new HttpError(400, "HJ400", `${label} 값이 올바르지 않아요.`);
  }

  return value;
}

export function parseSeatCheckinPayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new HttpError(400, "HJ400", "좌석 체크인 정보를 확인할 수 없어요.");
  }

  const gender = cleanText(raw.gender ?? raw.sex ?? "", 16).toUpperCase();

  if (!gender) {
    throw new HttpError(400, "HJ400", "성별을 선택해 주세요.");
  }

  if (!GENDER_VALUES.has(gender)) {
    throw new HttpError(400, "HJ400", "성별 값이 올바르지 않아요.");
  }

  const ageGroup = cleanText(
    raw.ageGroup ?? raw.age_group ?? raw.age ?? "",
    32
  );

  if (!ageGroup) {
    throw new HttpError(400, "HJ400", "나이대를 선택해 주세요.");
  }

  if (!AGE_GROUP_VALUES.has(ageGroup)) {
    throw new HttpError(400, "HJ400", "나이대 값이 올바르지 않아요.");
  }

  const mbti = readOptionalEnum(raw.mbti, MBTI_VALUES, "MBTI", {
    uppercase: true,
  });
  const purpose = readOptionalEnum(
    raw.purpose ?? raw.todayPurpose ?? raw.today_purpose,
    PURPOSE_VALUES,
    "오늘의 목적"
  );
  const vibe = readOptionalEnum(
    raw.vibe ?? raw.mood,
    VIBE_VALUES,
    "선호 분위기"
  );
  const tmiRaw = cleanText(raw.tmi ?? "", 1000);
  const drinkRaw = cleanText(
    raw.preferredDrink ?? raw.preferred_drink ?? raw.drink ?? "",
    1000
  );

  if ([...tmiRaw].length > 100) {
    throw new HttpError(400, "HJ400", "TMI는 100자까지 입력할 수 있어요.");
  }

  if ([...drinkRaw].length > 60) {
    throw new HttpError(400, "HJ400", "선호 술은 60자까지 입력할 수 있어요.");
  }

  const publicValue = raw.isPublic ?? raw.is_public;

  return {
    gender,
    ageGroup,
    mbti,
    purpose,
    vibe,
    tmi: tmiRaw,
    preferredDrink: drinkRaw,
    isPublic: publicValue === true || publicValue === "true" || publicValue === 1,
  };
}

function distributionPairs(row) {
  const pairs = [
    ["gender", row.gender],
    ["age_group", row.age_group],
    ["visibility", row.is_public ? "public" : "private"],
    ["table", String(row.table_number || "")],
  ];

  if (row.mbti) pairs.push(["mbti", row.mbti]);
  if (row.purpose) pairs.push(["purpose", row.purpose]);
  if (row.vibe) pairs.push(["vibe", row.vibe]);
  if (row.tmi) pairs.push(["tmi", "filled"]);
  if (row.preferred_drink) pairs.push(["preferred_drink", "filled"]);

  return pairs.filter(([, value]) => Boolean(value));
}

async function adjustDistribution(client, businessDate, field, value, delta) {
  if (!delta) return;

  await client.query(
    `insert into public.seat_checkin_distribution
       (business_date, field, value, value_count, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (business_date, field, value) do update
       set value_count = public.seat_checkin_distribution.value_count + excluded.value_count,
           updated_at = now()`,
    [businessDate, field, String(value), delta]
  );
}

async function clearOldProfiles(client, currentBusinessDate) {
  await client.query(
    `delete from public.seat_checkins
      where business_date < $1`,
    [currentBusinessDate]
  );
}

export async function clearOldSeatCheckinProfiles(
  currentBusinessDate = toBusinessDate()
) {
  await pool.query(
    `delete from public.seat_checkins
      where business_date < $1`,
    [currentBusinessDate]
  );
}

export async function saveGuestSeatCheckin(session, payload) {
  const businessDate = toBusinessDate();
  const client = await pool.connect();

  try {
    await client.query("begin");

    const existingResult = await client.query(
      `select id, table_number, gender, age_group, mbti, purpose, vibe,
              tmi, preferred_drink, is_public
         from public.seat_checkins
        where guest_session_id = $1
          and business_date = $2
        limit 1
        for update`,
      [session.id, businessDate]
    );

    const existing = existingResult.rows[0] || null;
    let saved;

    if (existing) {
      const updated = await client.query(
        `update public.seat_checkins
            set order_sheet_id = $2,
                table_number = $3,
                gender = $4,
                age_group = $5,
                mbti = $6,
                purpose = $7,
                vibe = $8,
                tmi = $9,
                preferred_drink = $10,
                is_public = $11,
                updated_at = now()
          where id = $1
          returning *`,
        [
          existing.id,
          session.orderSheetId || "",
          session.tableNumber,
          payload.gender,
          payload.ageGroup,
          payload.mbti || null,
          payload.purpose || null,
          payload.vibe || null,
          payload.tmi,
          payload.preferredDrink,
          payload.isPublic,
        ]
      );

      saved = updated.rows[0];

      const oldPairs = new Map(
        distributionPairs(existing).map(([field, value]) => [`${field}:${value}`, [field, value]])
      );
      const newPairs = new Map(
        distributionPairs(saved).map(([field, value]) => [`${field}:${value}`, [field, value]])
      );

      for (const [key, [field, value]] of oldPairs) {
        if (!newPairs.has(key)) {
          await adjustDistribution(client, businessDate, field, value, -1);
        }
      }

      for (const [key, [field, value]] of newPairs) {
        if (!oldPairs.has(key)) {
          await adjustDistribution(client, businessDate, field, value, 1);
        }
      }
    } else {
      const inserted = await client.query(
        `insert into public.seat_checkins
           (guest_session_id, order_sheet_id, table_number, business_date,
            gender, age_group, mbti, purpose, vibe, tmi, preferred_drink, is_public)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         returning *`,
        [
          session.id,
          session.orderSheetId || "",
          session.tableNumber,
          businessDate,
          payload.gender,
          payload.ageGroup,
          payload.mbti || null,
          payload.purpose || null,
          payload.vibe || null,
          payload.tmi,
          payload.preferredDrink,
          payload.isPublic,
        ]
      );

      saved = inserted.rows[0];

      await client.query(
        `insert into public.seat_checkin_daily
           (business_date, total_count, updated_at)
         values ($1, 1, now())
         on conflict (business_date) do update
           set total_count = public.seat_checkin_daily.total_count + 1,
               updated_at = now()`,
        [businessDate]
      );

      for (const [field, value] of distributionPairs(saved)) {
        await adjustDistribution(client, businessDate, field, value, 1);
      }
    }

    await clearOldProfiles(client, businessDate);
    await client.query("commit");

    return {
      id: String(saved.id),
      businessDate,
      gender: saved.gender,
      ageGroup: saved.age_group,
      mbti: saved.mbti || "",
      purpose: saved.purpose || "",
      vibe: saved.vibe || "",
      tmi: saved.tmi || "",
      preferredDrink: saved.preferred_drink || "",
      isPublic: Boolean(saved.is_public),
      updatedAt: saved.updated_at,
    };
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

function assertDateText(value) {
  if (!DATE_PATTERN.test(value)) {
    throw new HttpError(400, "HJ400", "조회 날짜 형식이 올바르지 않아요.");
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, "HJ400", "조회 날짜가 올바르지 않아요.");
  }

  return value;
}

function shiftDateText(dateText, days) {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

function normalizeRange(from, to) {
  const today = toBusinessDate();
  const safeTo = to ? assertDateText(String(to)) : today;
  const safeFrom = from ? assertDateText(String(from)) : shiftDateText(safeTo, -29);

  if (safeFrom > safeTo) {
    throw new HttpError(400, "HJ400", "시작일은 종료일보다 늦을 수 없어요.");
  }

  const diffDays =
    (new Date(`${safeTo}T00:00:00Z`).getTime() -
      new Date(`${safeFrom}T00:00:00Z`).getTime()) /
    (24 * 60 * 60 * 1000);

  if (diffDays > MAX_RANGE_DAYS) {
    throw new HttpError(400, "HJ400", "조회 기간은 최대 1년까지 가능해요.");
  }

  return { from: safeFrom, to: safeTo, today };
}

export async function getSeatCheckinStats(range = {}) {
  const { from, to, today } = normalizeRange(range.from, range.to);

  await clearOldSeatCheckinProfiles(today);

  const [dailyResult, distributionResult, profileResult] = await Promise.all([
    pool.query(
      `select business_date, total_count
         from public.seat_checkin_daily
        where business_date between $1 and $2
        order by business_date asc`,
      [from, to]
    ),
    pool.query(
      `select field, value, sum(value_count)::int as value_count
         from public.seat_checkin_distribution
        where business_date between $1 and $2
          and value_count > 0
        group by field, value
        order by value_count desc, value asc`,
      [from, to]
    ),
    pool.query(
      `select table_number, gender, age_group, mbti, purpose, vibe,
              tmi, preferred_drink, is_public, created_at, updated_at
         from public.seat_checkins
        where business_date between $1 and $2
        order by updated_at desc
        limit 100`,
      [from, to]
    ),
  ]);

  const daily = dailyResult.rows.map((row) => ({
    date: String(row.business_date).slice(0, 10),
    count: Number(row.total_count || 0),
  }));

  const grouped = new Map();

  for (const row of distributionResult.rows) {
    const field = String(row.field || "");
    if (!grouped.has(field)) grouped.set(field, []);
    grouped.get(field).push({
      value: String(row.value || ""),
      count: Number(row.value_count || 0),
    });
  }

  const items = (field) => grouped.get(field) || [];
  const fieldTotal = (field) =>
    items(field).reduce((sum, item) => sum + item.count, 0);
  const visibilityItems = items("visibility");
  const publicCount =
    visibilityItems.find((item) => item.value === "public")?.count || 0;
  const privateCount =
    visibilityItems.find((item) => item.value === "private")?.count || 0;

  const recentProfiles = profileResult.rows.map((row) => ({
    tableNumber: String(row.table_number || ""),
    gender: String(row.gender || ""),
    ageGroup: String(row.age_group || ""),
    mbti: String(row.mbti || ""),
    purpose: String(row.purpose || ""),
    vibe: String(row.vibe || ""),
    tmi: String(row.tmi || ""),
    preferredDrink: String(row.preferred_drink || ""),
    isPublic: Boolean(row.is_public),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return {
    range: { from, to, today },
    summary: {
      totalCheckins: daily.reduce((sum, item) => sum + item.count, 0),
      publicCount,
      privateCount,
      mbtiCount: fieldTotal("mbti"),
      purposeCount: fieldTotal("purpose"),
      vibeCount: fieldTotal("vibe"),
      tmiCount: fieldTotal("tmi"),
      preferredDrinkCount: fieldTotal("preferred_drink"),
    },
    daily,
    gender: items("gender"),
    ageGroup: items("age_group"),
    mbti: items("mbti"),
    purpose: items("purpose"),
    vibe: items("vibe"),
    visibility: visibilityItems,
    tables: items("table"),
    recentProfiles,
  };
}
