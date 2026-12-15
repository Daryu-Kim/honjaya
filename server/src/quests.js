// P23 · 손님 퀘스트(미션).
//
//   * 관리자(사장·매니저): 퀘스트 CRUD (quest.view / quest.manage)
//   * 손님: 오늘의 퀘스트 조회 · 링크 열람 기록 · 달성 요청(claim)
//   * 직원(태블릿): 확인 요청 목록 조회 · 지급 완료 / 거절 (quest.redeem)
//
// 보상 지급은 자동 할인이 아니라 직원이 손님에게 직접 제공한 뒤 태블릿에서
// "지급 완료" 를 누르는 방식입니다.
import { randomUUID } from "node:crypto";

import { toBusinessDate } from "./businessDay.js";
import { pool } from "./db.js";
import { HttpError, badRequest } from "./http/errors.js";

const QUEST_TYPES = ["LINK", "ORDER"];
const CONDITION_KINDS = ["category_qty", "category_distinct", "product_qty"];
const LINK_PRESETS = ["", "naver", "instagram", "custom"];
const CLAIM_STATUSES = ["PENDING", "DELIVERED", "REJECTED"];
const BUSINESS_DAY_START_HOUR = 15;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function notFound(message = "퀘스트를 찾을 수 없어요.") {
  return new HttpError(404, "HJ404", message);
}

function toIso(value) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toDateString(value) {
  if (!value) {
    return "";
  }

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}

function cleanText(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

export function mapQuest(row) {
  return {
    id: row.id,
    title: row.title || "",
    rewardText: row.reward_text || "",
    type: row.type || "LINK",
    linkUrl: row.link_url || "",
    linkLabel: row.link_label || "",
    linkPreset: row.link_preset || "",
    condition: row.condition && typeof row.condition === "object" ? row.condition : {},
    isHidden: Boolean(row.is_hidden),
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order) || 0,
    createdBy: row.created_by || "",
    createdByName: row.created_by_name || "",
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapClaim(row, extra = {}) {
  return {
    id: row.id,
    questId: row.quest_id,
    tableNumber: row.table_number || "",
    guestSessionId: row.guest_session_id || "",
    guestNickname: row.guest_nickname || "",
    orderSheetId: row.order_sheet_id || "",
    businessDate: toDateString(row.business_date),
    status: row.status || "PENDING",
    linkOpened: Boolean(row.link_opened),
    linkOpenedAt: toIso(row.link_opened_at),
    rejectReason: row.reject_reason || "",
    questTitle: row.quest_title || "",
    rewardText: row.reward_text || "",
    questType: row.quest_type || "LINK",
    requestedAt: toIso(row.requested_at),
    resolvedAt: toIso(row.resolved_at),
    resolvedBy: row.resolved_by || "",
    resolvedByName: row.resolved_by_name || "",
    ...extra,
  };
}

// ── 입력 검증 ───────────────────────────────────────────────────────────────

function readLinkUrl(value) {
  const raw = cleanText(value, 500);

  if (!raw) {
    return "";
  }

  let parsed;

  try {
    parsed = new URL(raw);
  } catch {
    throw badRequest("링크 주소 형식이 올바르지 않아요.");
  }

  if (parsed.protocol !== "https:") {
    throw badRequest("링크는 https:// 주소만 넣을 수 있어요.");
  }

  return raw;
}

async function readCondition(type, value) {
  if (type !== "ORDER") {
    return {};
  }

  const raw = value && typeof value === "object" ? value : {};
  const kind = CONDITION_KINDS.includes(String(raw.kind || "")) ? String(raw.kind) : "";

  if (!kind) {
    throw badRequest("주문 조건 종류를 선택해 주세요.");
  }

  const minCount = Math.floor(Number(raw.minCount));

  if (!Number.isFinite(minCount) || minCount < 1 || minCount > 100) {
    throw badRequest("목표 수량은 1~100 사이로 입력해 주세요.");
  }

  if (kind === "product_qty") {
    const productId = cleanText(raw.productId, 100);

    if (!productId) {
      throw badRequest("조건에 넣을 상품을 선택해 주세요.");
    }

    const found = await pool.query("select 1 from public.products where id = $1", [productId]);

    if (!found.rows[0]) {
      throw badRequest("선택한 상품을 찾을 수 없어요.");
    }

    return { kind, productId, minCount };
  }

  const categoryId = cleanText(raw.categoryId, 100);

  if (!categoryId) {
    throw badRequest("조건에 넣을 카테고리를 선택해 주세요.");
  }

  const found = await pool.query("select 1 from public.categories where id = $1", [categoryId]);

  if (!found.rows[0]) {
    throw badRequest("선택한 카테고리를 찾을 수 없어요.");
  }

  return { kind, categoryId, minCount };
}

async function readQuestPayload(body = {}, existing = null) {
  const pick = (key, fallback) => (body[key] !== undefined ? body[key] : fallback);

  const title = cleanText(pick("title", existing?.title), 80);

  if (!title) {
    throw badRequest("퀘스트 제목을 입력해 주세요.");
  }

  const rewardText = cleanText(pick("rewardText", existing?.rewardText), 80);

  if (!rewardText) {
    throw badRequest("보상 내용을 입력해 주세요.");
  }

  const rawType = String(pick("type", existing?.type || "LINK")).toUpperCase();
  const type = QUEST_TYPES.includes(rawType) ? rawType : "";

  if (!type) {
    throw badRequest("퀘스트 종류가 올바르지 않아요.");
  }

  const linkUrl = type === "LINK" ? readLinkUrl(pick("linkUrl", existing?.linkUrl)) : "";
  const linkLabel =
    type === "LINK" ? cleanText(pick("linkLabel", existing?.linkLabel), 40) : "";
  const rawPreset =
    type === "LINK" ? String(pick("linkPreset", existing?.linkPreset || "")).toLowerCase() : "";
  const linkPreset = LINK_PRESETS.includes(rawPreset) ? rawPreset : "";
  const condition = await readCondition(type, pick("condition", existing?.condition));
  const isHidden = Boolean(pick("isHidden", existing?.isHidden ?? false));
  const isActive = Boolean(pick("isActive", existing?.isActive ?? true));
  const sortOrderRaw = Number(pick("sortOrder", existing?.sortOrder ?? 0));
  const sortOrder = Number.isFinite(sortOrderRaw)
    ? Math.max(0, Math.min(9999, Math.round(sortOrderRaw)))
    : 0;

  return {
    title,
    rewardText,
    type,
    linkUrl,
    linkLabel,
    linkPreset,
    condition,
    isHidden,
    isActive,
    sortOrder,
  };
}

// ── 퀘스트 정의 (관리자) ────────────────────────────────────────────────────

async function readQuestRow(id) {
  const { rows } = await pool.query(
    "select * from public.quests where id = $1 and deleted_at is null",
    [String(id || "")]
  );

  if (!rows[0]) {
    throw notFound();
  }

  return rows[0];
}

export async function listQuests() {
  const { rows } = await pool.query(
    `select * from public.quests
      where deleted_at is null
      order by sort_order asc, created_at asc`
  );

  return rows.map(mapQuest);
}

export async function createQuest(employee, body = {}) {
  const payload = await readQuestPayload(body);
  const { rows } = await pool.query(
    `insert into public.quests
       (id, title, reward_text, type, link_url, link_label, link_preset, condition,
        is_hidden, is_active, sort_order, created_by, created_by_name)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13)
     returning *`,
    [
      randomUUID(),
      payload.title,
      payload.rewardText,
      payload.type,
      payload.linkUrl,
      payload.linkLabel,
      payload.linkPreset,
      JSON.stringify(payload.condition),
      payload.isHidden,
      payload.isActive,
      payload.sortOrder,
      employee?.id || "",
      employee?.name || "",
    ]
  );

  return mapQuest(rows[0]);
}

export async function updateQuest(id, body = {}) {
  const existing = mapQuest(await readQuestRow(id));
  const payload = await readQuestPayload(body, existing);
  const { rows } = await pool.query(
    `update public.quests
        set title = $2,
            reward_text = $3,
            type = $4,
            link_url = $5,
            link_label = $6,
            link_preset = $7,
            condition = $8::jsonb,
            is_hidden = $9,
            is_active = $10,
            sort_order = $11,
            updated_at = now()
      where id = $1 and deleted_at is null
      returning *`,
    [
      existing.id,
      payload.title,
      payload.rewardText,
      payload.type,
      payload.linkUrl,
      payload.linkLabel,
      payload.linkPreset,
      JSON.stringify(payload.condition),
      payload.isHidden,
      payload.isActive,
      payload.sortOrder,
    ]
  );

  if (!rows[0]) {
    throw notFound();
  }

  return mapQuest(rows[0]);
}

export async function deleteQuest(id) {
  const { rows } = await pool.query(
    `update public.quests
        set deleted_at = now(), is_active = false, updated_at = now()
      where id = $1 and deleted_at is null
      returning id`,
    [String(id || "")]
  );

  if (!rows[0]) {
    throw notFound();
  }

  return { id: rows[0].id, deleted: true };
}

// ── 주문 조건 달성 계산 ─────────────────────────────────────────────────────

function businessDayStart(businessDate) {
  const hour = String(BUSINESS_DAY_START_HOUR).padStart(2, "0");

  return new Date(`${businessDate}T${hour}:00:00+09:00`);
}

async function loadOrderItems({ orderSheetId, businessDate }) {
  const sheetId = String(orderSheetId || "").trim();

  if (!sheetId) {
    return [];
  }

  const start = businessDayStart(businessDate);
  const end = new Date(start.getTime() + 86400000);
  const { rows } = await pool.query(
    `select items from public.orders
      where order_sheet_id = $1
        and status <> 'CANCELLED'
        and created_at >= $2
        and created_at < $3`,
    [sheetId, start, end]
  );
  const items = [];

  for (const row of rows) {
    const list = Array.isArray(row.items) ? row.items : [];

    for (const item of list) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const quantity = Number(item.quantity);
      const productId = cleanText(item.productId ?? item.product_id, 100);

      if (!productId) {
        continue;
      }

      items.push({
        productId,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 0,
      });
    }
  }

  return items;
}

async function loadProductCategories(productIds) {
  const unique = [...new Set(productIds.filter(Boolean))];
  const map = new Map();

  if (unique.length === 0) {
    return map;
  }

  const { rows } = await pool.query(
    "select id, category_id, category_ids from public.products where id = any($1::text[])",
    [unique]
  );

  for (const row of rows) {
    const ids = new Set();

    if (row.category_id) {
      ids.add(String(row.category_id));
    }

    for (const categoryId of row.category_ids || []) {
      if (categoryId) {
        ids.add(String(categoryId));
      }
    }

    map.set(String(row.id), ids);
  }

  return map;
}

function computeOrderProgress(condition, items, categoryMap) {
  const target = Math.max(1, Number(condition?.minCount) || 1);
  const kind = String(condition?.kind || "");
  let count = 0;

  if (kind === "product_qty") {
    const productId = String(condition?.productId || "");

    count = items
      .filter((item) => item.productId === productId)
      .reduce((sum, item) => sum + item.quantity, 0);
  } else if (kind === "category_qty" || kind === "category_distinct") {
    const categoryId = String(condition?.categoryId || "");
    const matching = items.filter((item) =>
      categoryMap.get(item.productId)?.has(categoryId)
    );

    if (kind === "category_qty") {
      count = matching.reduce((sum, item) => sum + item.quantity, 0);
    } else {
      count = new Set(matching.map((item) => item.productId)).size;
    }
  }

  return { count, target, achieved: count >= target };
}

async function loadConditionNames(categoryIds, productIds) {
  const names = { categories: new Map(), products: new Map() };

  if (categoryIds.length > 0) {
    const { rows } = await pool.query(
      "select id, name from public.categories where id = any($1::text[])",
      [categoryIds]
    );

    for (const row of rows) {
      names.categories.set(String(row.id), row.name || "");
    }
  }

  if (productIds.length > 0) {
    const { rows } = await pool.query(
      "select id, product_name from public.products where id = any($1::text[])",
      [productIds]
    );

    for (const row of rows) {
      names.products.set(String(row.id), row.product_name || "");
    }
  }

  return names;
}

function conditionLabel(condition, names) {
  const kind = String(condition?.kind || "");
  const target = Math.max(1, Number(condition?.minCount) || 1);

  if (kind === "category_distinct") {
    const name = names.categories.get(String(condition?.categoryId || "")) || "메뉴";

    return `${name} ${target}종 주문`;
  }

  if (kind === "category_qty") {
    const name = names.categories.get(String(condition?.categoryId || "")) || "메뉴";

    return `${name} ${target}개 주문`;
  }

  if (kind === "product_qty") {
    const name = names.products.get(String(condition?.productId || "")) || "상품";

    return `${name} ${target}개 주문`;
  }

  return "";
}

// ── 손님 쪽 ─────────────────────────────────────────────────────────────────

function readGuestQuestRow(row) {
  if (!row.is_active || row.is_hidden) {
    throw notFound("지금은 참여할 수 없는 퀘스트예요.");
  }

  return mapQuest(row);
}

export async function listGuestQuests(session) {
  const businessDate = toBusinessDate(new Date());
  const { rows } = await pool.query(
    `select * from public.quests
      where deleted_at is null and is_active = true and is_hidden = false
      order by sort_order asc, created_at asc`
  );
  const quests = rows.map(mapQuest);

  const [claimsResult, opensResult] = await Promise.all([
    pool.query(
      `select * from public.quest_claims
        where guest_session_id = $1 and business_date = $2::date
        order by requested_at desc`,
      [session.id, businessDate]
    ),
    pool.query(
      `select quest_id from public.quest_link_opens
        where guest_session_id = $1 and business_date = $2::date`,
      [session.id, businessDate]
    ),
  ]);

  const latestClaimByQuest = new Map();

  for (const row of claimsResult.rows) {
    if (!latestClaimByQuest.has(row.quest_id)) {
      latestClaimByQuest.set(row.quest_id, mapClaim(row));
    }
  }

  const openedQuests = new Set(opensResult.rows.map((row) => String(row.quest_id)));

  const orderQuests = quests.filter((quest) => quest.type === "ORDER");
  let items = [];
  let categoryMap = new Map();

  if (orderQuests.length > 0) {
    items = await loadOrderItems({
      orderSheetId: session.orderSheetId,
      businessDate,
    });
    categoryMap = await loadProductCategories(items.map((item) => item.productId));
  }

  const categoryIds = [
    ...new Set(orderQuests.map((quest) => quest.condition?.categoryId).filter(Boolean)),
  ];
  const productIds = [
    ...new Set(orderQuests.map((quest) => quest.condition?.productId).filter(Boolean)),
  ];
  const names = await loadConditionNames(categoryIds, productIds);

  const list = quests.map((quest) => {
    const latestClaim = latestClaimByQuest.get(quest.id) || null;
    const activeClaim =
      latestClaim && latestClaim.status !== "REJECTED" ? latestClaim : null;
    let progress = null;

    if (quest.type === "ORDER") {
      const result = computeOrderProgress(quest.condition, items, categoryMap);

      progress = {
        count: result.count,
        target: result.target,
        achieved: result.achieved,
      };
    }

    let state = "AVAILABLE";

    if (activeClaim) {
      state = activeClaim.status;
    } else if (quest.type === "ORDER" && !progress?.achieved) {
      state = "LOCKED";
    } else if (latestClaim?.status === "REJECTED") {
      state = "REJECTED";
    }

    const linkOpened = Boolean(activeClaim?.linkOpened) || openedQuests.has(quest.id);

    return {
      id: quest.id,
      title: quest.title,
      rewardText: quest.rewardText,
      type: quest.type,
      linkUrl: quest.linkUrl,
      linkLabel: quest.linkLabel,
      linkPreset: quest.linkPreset,
      conditionLabel: quest.type === "ORDER" ? conditionLabel(quest.condition, names) : "",
      progress,
      linkOpened,
      state,
      claim: latestClaim
        ? {
            id: latestClaim.id,
            status: latestClaim.status,
            linkOpened: latestClaim.linkOpened,
            rejectReason: latestClaim.rejectReason,
            requestedAt: latestClaim.requestedAt,
            resolvedAt: latestClaim.resolvedAt,
          }
        : null,
    };
  });

  return {
    businessDate,
    quests: list,
    summary: {
      total: list.length,
      completed: list.filter((quest) => quest.state === "DELIVERED").length,
      pending: list.filter((quest) => quest.state === "PENDING").length,
    },
  };
}

export async function openQuestLink(session, questId) {
  const businessDate = toBusinessDate(new Date());
  const quest = readGuestQuestRow(await readQuestRow(questId));

  if (quest.type !== "LINK" || !quest.linkUrl) {
    throw badRequest("링크가 있는 퀘스트만 열 수 있어요.");
  }

  await pool.query(
    `insert into public.quest_link_opens (quest_id, guest_session_id, business_date)
     values ($1, $2, $3::date)
     on conflict (quest_id, guest_session_id, business_date) do nothing`,
    [quest.id, session.id, businessDate]
  );

  return { ok: true, questId: quest.id, linkUrl: quest.linkUrl };
}

export async function claimQuest(session, questId) {
  const businessDate = toBusinessDate(new Date());
  const quest = readGuestQuestRow(await readQuestRow(questId));

  const existing = await pool.query(
    `select status from public.quest_claims
      where quest_id = $1
        and guest_session_id = $2
        and business_date = $3::date
        and status <> 'REJECTED'
      limit 1`,
    [quest.id, session.id, businessDate]
  );

  if (existing.rows[0]) {
    throw new HttpError(
      409,
      "HJ409",
      existing.rows[0].status === "DELIVERED"
        ? "이미 완료한 퀘스트예요."
        : "이미 직원 확인을 요청한 퀘스트예요."
    );
  }

  if (quest.type === "ORDER") {
    const items = await loadOrderItems({
      orderSheetId: session.orderSheetId,
      businessDate,
    });
    const categoryMap = await loadProductCategories(items.map((item) => item.productId));
    const progress = computeOrderProgress(quest.condition, items, categoryMap);

    if (!progress.achieved) {
      throw badRequest("아직 퀘스트 조건을 달성하지 못했어요.");
    }
  }

  const opened = await pool.query(
    `select opened_at from public.quest_link_opens
      where quest_id = $1
        and guest_session_id = $2
        and business_date = $3::date
      limit 1`,
    [quest.id, session.id, businessDate]
  );

  try {
    const { rows } = await pool.query(
      `insert into public.quest_claims
         (quest_id, table_number, guest_session_id, guest_nickname, order_sheet_id,
          business_date, link_opened, link_opened_at, quest_title, reward_text, quest_type)
       values ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11)
       returning *`,
      [
        quest.id,
        session.tableNumber || "",
        session.id,
        session.nickname || "",
        session.orderSheetId || "",
        businessDate,
        Boolean(opened.rows[0]),
        opened.rows[0]?.opened_at || null,
        quest.title,
        quest.rewardText,
        quest.type,
      ]
    );

    return {
      claim: mapClaim(rows[0]),
      quest: {
        id: quest.id,
        title: quest.title,
        rewardText: quest.rewardText,
      },
    };
  } catch (error) {
    if (error.code === "23505") {
      throw new HttpError(409, "HJ409", "이미 직원 확인을 요청한 퀘스트예요.");
    }

    throw error;
  }
}

// ── 직원 쪽 (태블릿 확인 요청 처리) ─────────────────────────────────────────

export async function listQuestClaims(options = {}) {
  const today = toBusinessDate(new Date());
  const requested = String(options.date || "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today;
  const rawStatus = String(options.status || "").toUpperCase();
  const status = CLAIM_STATUSES.includes(rawStatus) ? rawStatus : "";
  const params = [date];
  let filter = "";

  if (status) {
    params.push(status);
    filter = ` and c.status = $${params.length}`;
  }

  const [claimsResult, summaryResult] = await Promise.all([
    pool.query(
      `select c.*,
              (select count(*)::int
                 from public.quest_claims t
                where t.business_date = c.business_date
                  and t.table_number = c.table_number
                  and t.status <> 'REJECTED') as table_claim_count
         from public.quest_claims c
        where c.business_date = $1::date${filter}
        order by case c.status when 'PENDING' then 0 else 1 end,
                 c.requested_at desc
        limit 300`,
      params
    ),
    pool.query(
      `select status, count(*)::int as count
         from public.quest_claims
        where business_date = $1::date
        group by status`,
      [date]
    ),
  ]);

  const summary = { pending: 0, delivered: 0, rejected: 0 };

  for (const row of summaryResult.rows) {
    const key = String(row.status || "").toLowerCase();

    if (key in summary) {
      summary[key] = Number(row.count) || 0;
    }
  }

  return {
    businessDate: date,
    claims: claimsResult.rows.map((row) =>
      mapClaim(row, { tableClaimCount: Number(row.table_claim_count) || 0 })
    ),
    summary,
  };
}

function readClaimId(claimId) {
  const id = String(claimId || "");

  if (!UUID_PATTERN.test(id)) {
    throw notFound("퀘스트 요청을 찾을 수 없어요.");
  }

  return id;
}

async function readClaimStatus(claimId) {
  const { rows } = await pool.query(
    "select status from public.quest_claims where id = $1::uuid",
    [claimId]
  );

  if (!rows[0]) {
    throw notFound("퀘스트 요청을 찾을 수 없어요.");
  }

  return rows[0].status;
}

export async function deliverQuestClaim(employee, claimId) {
  const id = readClaimId(claimId);
  const { rows } = await pool.query(
    `update public.quest_claims
        set status = 'DELIVERED',
            reject_reason = '',
            resolved_at = now(),
            resolved_by = $2,
            resolved_by_name = $3
      where id = $1::uuid and status = 'PENDING'
      returning *`,
    [id, employee?.id || "", employee?.name || ""]
  );

  if (rows[0]) {
    return mapClaim(rows[0]);
  }

  const current = await readClaimStatus(id);

  throw new HttpError(
    409,
    "HJ409",
    current === "DELIVERED" ? "이미 지급 완료된 요청이에요." : "이미 거절된 요청이에요."
  );
}

export async function rejectQuestClaim(employee, claimId, body = {}) {
  const id = readClaimId(claimId);
  const reason = cleanText(body.reason ?? body.rejectReason, 200);
  const { rows } = await pool.query(
    `update public.quest_claims
        set status = 'REJECTED',
            reject_reason = $2,
            resolved_at = now(),
            resolved_by = $3,
            resolved_by_name = $4
      where id = $1::uuid and status = 'PENDING'
      returning *`,
    [id, reason, employee?.id || "", employee?.name || ""]
  );

  if (rows[0]) {
    return mapClaim(rows[0]);
  }

  const current = await readClaimStatus(id);

  throw new HttpError(
    409,
    "HJ409",
    current === "DELIVERED" ? "이미 지급 완료된 요청이에요." : "이미 거절된 요청이에요."
  );
}
