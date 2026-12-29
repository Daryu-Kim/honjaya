import { pool } from "./db.js";
import { HttpError } from "./http/errors.js";

const MAX_ORDER_ITEMS = 50;
const MAX_ITEM_QUANTITY = 999;
const MAX_SELECTED_OPTIONS = 50;
const MAX_MESSAGE_LENGTH = 500;
const BLOCKED_ORDER_SHEET_STATUSES = new Set(["PAID", "CLOSED"]);

function badOrder(message) {
  return new HttpError(400, "HJ400", message);
}

function trimText(value, maxLength) {
  return String(value == null ? "" : value).trim().slice(0, maxLength);
}

function toInt(value, fallback = 0) {
  const parsed = Number(value);

  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function toBool(value, fallback) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  if (typeof value === "number") return value !== 0;

  return fallback;
}

function parseOptionGroups(value) {
  if (Array.isArray(value)) return value;

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return [];
}

function normalizeOptionGroups(value) {
  return parseOptionGroups(value).map((group, groupIndex) => {
    const source = group && typeof group === "object" ? group : {};
    const options = Array.isArray(source.options) ? source.options : [];

    return {
      groupId: trimText(source.groupId, 60) || `group_${groupIndex}`,
      groupName: trimText(source.groupName, 60) || `옵션 ${groupIndex + 1}`,
      isRequired: toBool(source.isRequired, false),
      isMultiple: toBool(source.isMultiple, false),
      minSelectCount: Math.max(0, toInt(source.minSelectCount, 0)),
      maxSelectCount: Math.max(0, toInt(source.maxSelectCount, 0)),
      options: options.map((option, optionIndex) => {
        const item = option && typeof option === "object" ? option : {};

        return {
          optionId:
            trimText(item.optionId, 60) ||
            `option_${groupIndex}_${optionIndex}`,
          optionName: trimText(item.optionName, 60) || `옵션 ${optionIndex + 1}`,
          additionalPrice: Math.max(0, toInt(item.additionalPrice, 0)),
          isActive: toBool(item.isActive, true),
          isSoldOut: toBool(item.isSoldOut, false),
        };
      }),
    };
  });
}

function inputSelectedOptions(value, productName) {
  if (value == null) return [];

  if (!Array.isArray(value)) {
    throw badOrder(`${productName} 상품의 옵션 형식이 올바르지 않아요.`);
  }

  if (value.length > MAX_SELECTED_OPTIONS) {
    throw badOrder(`${productName} 상품의 옵션을 너무 많이 선택했어요.`);
  }

  return value.map((entry) => {
    const source = entry && typeof entry === "object" ? entry : {};

    return {
      groupId: trimText(source.groupId, 60),
      optionId: trimText(source.optionId, 60),
    };
  });
}

function resolveSelectedOptions(product, rawSelectedOptions) {
  const groups = normalizeOptionGroups(product.option_groups);
  const selectedByGroup = new Map();
  const seenOptions = new Set();
  let additionalPrice = 0;

  for (const selected of rawSelectedOptions) {
    if (!selected.optionId) {
      throw badOrder(`${product.product_name || "상품"} 옵션이 올바르지 않아요.`);
    }

    const matches = [];

    for (const group of groups) {
      if (selected.groupId && group.groupId !== selected.groupId) continue;

      for (const option of group.options) {
        if (option.optionId === selected.optionId) {
          matches.push({ group, option });
        }
      }
    }

    if (matches.length !== 1) {
      throw badOrder(
        `${product.product_name || "상품"} 상품에 없는 옵션이 있어요.`
      );
    }

    const { group, option } = matches[0];
    const optionKey = `${group.groupId}:${option.optionId}`;

    if (seenOptions.has(optionKey)) {
      throw badOrder(`${option.optionName} 옵션을 중복으로 선택할 수 없어요.`);
    }

    if (!option.isActive || option.isSoldOut) {
      throw badOrder(`${option.optionName} 옵션은 지금 선택할 수 없어요.`);
    }

    seenOptions.add(optionKey);
    additionalPrice += option.additionalPrice;

    if (!selectedByGroup.has(group.groupId)) {
      selectedByGroup.set(group.groupId, {
        group,
        picks: [],
      });
    }

    selectedByGroup.get(group.groupId).picks.push({
      groupId: group.groupId,
      groupName: group.groupName,
      optionId: option.optionId,
      optionName: option.optionName,
      additionalPrice: option.additionalPrice,
    });
  }

  for (const group of groups) {
    const picks = selectedByGroup.get(group.groupId)?.picks ?? [];
    const minSelectCount = group.isRequired
      ? Math.max(1, group.minSelectCount)
      : group.minSelectCount;

    if (picks.length < minSelectCount) {
      throw badOrder(`${group.groupName} 옵션을 선택해 주세요.`);
    }

    if (!group.isMultiple && picks.length > 1) {
      throw badOrder(`${group.groupName} 옵션은 하나만 선택할 수 있어요.`);
    }

    if (group.maxSelectCount > 0 && picks.length > group.maxSelectCount) {
      throw badOrder(
        `${group.groupName} 옵션은 ${group.maxSelectCount}개까지 선택할 수 있어요.`
      );
    }
  }

  return {
    selectedOptions: [...selectedByGroup.values()].flatMap(
      (entry) => entry.picks
    ),
    additionalPrice,
  };
}

async function assertOrderSheetOpen(orderSheetId) {
  const sheetId = trimText(orderSheetId, 100);

  if (!sheetId) {
    throw badOrder("주문서 정보를 찾을 수 없어요.");
  }

  const { rows } = await pool.query(
    `select status, payment_status
       from public.order_sheets
      where id = $1`,
    [sheetId]
  );
  const sheet = rows[0];

  if (!sheet) {
    throw badOrder("주문서를 찾을 수 없어요. 다시 입장해 주세요.");
  }

  if (
    BLOCKED_ORDER_SHEET_STATUSES.has(String(sheet.status || "")) ||
    sheet.payment_status === "COMPLETED"
  ) {
    throw badOrder("이미 결제가 완료된 테이블이에요. 새로 입장해 주세요.");
  }
}

async function normalizeOrderItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw badOrder("주문할 상품을 선택해 주세요.");
  }

  if (items.length > MAX_ORDER_ITEMS) {
    throw badOrder(`한 번에 ${MAX_ORDER_ITEMS}종류까지 주문할 수 있어요.`);
  }

  const normalizedInputs = items.map((entry) => {
    const item = entry && typeof entry === "object" ? entry : {};
    const productId = trimText(item.productId, 100);
    const quantity = Number(item.quantity);

    if (!productId) {
      throw badOrder("주문 상품 정보가 올바르지 않아요.");
    }

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_ITEM_QUANTITY
    ) {
      throw badOrder(
        `상품 수량은 1~${MAX_ITEM_QUANTITY}개까지 선택할 수 있어요.`
      );
    }

    return {
      productId,
      quantity,
      selectedOptions: inputSelectedOptions(item.selectedOptions, "주문"),
    };
  });

  const productIds = [...new Set(normalizedInputs.map((item) => item.productId))];
  const { rows } = await pool.query(
    `select id, product_name, base_price, image_url, option_groups,
            is_active, is_sold_out, stock, deleted_at
       from public.products
      where id = any($1::text[])`,
    [productIds]
  );
  const productById = new Map(rows.map((product) => [product.id, product]));

  const normalizedItems = normalizedInputs.map((input) => {
    const product = productById.get(input.productId);

    if (!product || product.deleted_at) {
      throw badOrder("주문할 수 없는 상품이 포함되어 있어요.");
    }

    const productName = trimText(product.product_name, 80) || "메뉴";

    if (product.is_active === false) {
      throw badOrder(`${productName} 상품은 지금 판매하지 않아요.`);
    }

    if (
      product.is_sold_out === true ||
      toInt(product.stock, 0) <= 0
    ) {
      throw badOrder(`${productName} 상품은 품절이에요.`);
    }

    const basePrice = Math.max(0, toInt(product.base_price, 0));
    const resolved = resolveSelectedOptions(product, input.selectedOptions);
    const unitPrice = basePrice + resolved.additionalPrice;

    return {
      productId: product.id,
      productName,
      basePrice,
      unitPrice,
      totalPrice: unitPrice * input.quantity,
      quantity: input.quantity,
      imageUrl: trimText(product.image_url, 500),
      selectedOptions: resolved.selectedOptions,
    };
  });

  return {
    items: normalizedItems,
    totalCount: normalizedItems.reduce(
      (total, item) => total + item.quantity,
      0
    ),
    totalPrice: normalizedItems.reduce(
      (total, item) => total + item.totalPrice,
      0
    ),
  };
}

async function normalizeGuestOrderRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw badOrder("주문 정보가 올바르지 않아요.");
  }

  const id = trimText(row.id, 100);

  if (!id) {
    throw badOrder("주문 번호가 필요해요.");
  }

  const message = String(row.request_message ?? "").trim();

  if (message.length > MAX_MESSAGE_LENGTH) {
    throw badOrder(`요청사항은 ${MAX_MESSAGE_LENGTH}자 이하로 입력해 주세요.`);
  }

  await assertOrderSheetOpen(row.order_sheet_id);
  const normalized = await normalizeOrderItems(row.items);

  return {
    id,
    order_sheet_id: row.order_sheet_id,
    table_number: row.table_number,
    display_name: row.display_name,
    request_message: message,
    items: normalized.items,
    total_count: normalized.totalCount,
    total_price: normalized.totalPrice,
    status: "REQUESTED",
    guest_session_id: row.guest_session_id,
    guest_nickname: row.guest_nickname,
  };
}

// 손님 주문은 상품·옵션·가격을 DB 기준으로 다시 검증하고 계산합니다.
export async function normalizeGuestOrderRows(rows) {
  const normalizedRows = [];

  for (const row of rows) {
    normalizedRows.push(await normalizeGuestOrderRow(row));
  }

  return normalizedRows;
}
