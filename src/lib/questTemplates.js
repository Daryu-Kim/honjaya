// P23 — 관리자 "템플릿에서 담기" 프리셋.
//
// 템플릿은 저장된 퀘스트가 아니라 초안을 만들어 주는 씨앗입니다.
// 카테고리/상품은 이름 힌트로 현재 매장 데이터에서 찾고, 못 찾으면
// 관리자가 카드에서 직접 고르도록 비워 둡니다.
import { findLinkPreset } from "@/lib/quests.js";

export const QUEST_TEMPLATES = [
  {
    key: "signature-stamp",
    emoji: "🍸",
    title: "시그니처 3잔 도장깨기",
    rewardText: "시그니처 1잔 무료",
    type: "ORDER",
    description: "시그니처 메뉴 3잔 주문 시 보상",
    condition: {
      kind: "category_qty",
      categoryHints: ["시그니처"],
      minCount: 3,
    },
  },
  {
    key: "haden-whisky-3",
    emoji: "🥃",
    title: "하든·위스키 3잔 이상 주문하기",
    rewardText: "하든샷 추가 증정",
    type: "ORDER",
    description: "하든·위스키 3잔 주문 시 보상",
    condition: {
      kind: "category_qty",
      categoryHints: ["하든", "위스키", "하이볼"],
      minCount: 3,
    },
  },
  {
    key: "first-visit",
    emoji: "👋",
    title: "혼자 찾아왔어? 첫 방문 인증",
    rewardText: "첫 잔 서비스",
    type: "LINK",
    linkPreset: "",
    description: "링크 없이 직원이 첫 방문을 확인",
  },
  {
    key: "naver-review",
    emoji: "⭐",
    title: "네이버 영수증 리뷰 남기기",
    rewardText: "리뷰할인 1잔 서비스",
    type: "LINK",
    linkPreset: "naver",
    description: "네이버 리뷰 작성 링크 연결",
  },
  {
    key: "instagram-follow",
    emoji: "📸",
    title: "인스타 팔로우하기",
    rewardText: "샷 1잔 서비스",
    type: "LINK",
    linkPreset: "instagram",
    description: "인스타그램 팔로우 링크 연결",
  },
  {
    key: "mbti-match",
    emoji: "🧩",
    title: "MBTI 같은 사람 찾기",
    rewardText: "레몬드립 슈터 제공",
    type: "LINK",
    linkPreset: "",
    description: "매장에서 직접 확인하는 수동 퀘스트",
  },
  {
    key: "cocktail-5",
    emoji: "🍹",
    title: "칵테일 5종 도장깨기",
    rewardText: "칵테일 1잔 추가 증정",
    type: "ORDER",
    description: "서로 다른 칵테일 5종 주문 시 보상",
    condition: {
      kind: "category_distinct",
      categoryHints: ["칵테일"],
      minCount: 5,
    },
  },
  {
    key: "today-snack",
    emoji: "🍟",
    title: "오늘의 안주 주문하기",
    rewardText: "서비스 안주 추가",
    type: "ORDER",
    description: "안주 메뉴 1개 주문 시 보상",
    condition: { kind: "category_qty", categoryHints: ["안주"], minCount: 1 },
  },
  {
    key: "haden-jelly-cheers",
    emoji: "🥂",
    title: "하든·젤리와 건배하기",
    rewardText: "같이 한 잔 서비스",
    type: "LINK",
    linkPreset: "",
    description: "직원과 건배하는 수동 퀘스트",
  },
  {
    key: "instagram-story",
    emoji: "📱",
    title: "인스타 스토리에 가게 태그하기",
    rewardText: "음료 1잔 서비스",
    type: "LINK",
    linkPreset: "instagram",
    description: "인스타그램 스토리 태그 링크 연결",
  },
];

function matchByName(list, hints, nameKey = "name") {
  for (const hint of hints || []) {
    const needle = String(hint).toLowerCase();
    const found = list.find((item) =>
      String(item?.[nameKey] || "")
        .toLowerCase()
        .includes(needle)
    );

    if (found) {
      return found;
    }
  }

  return null;
}

export function resolveQuestTemplate(
  template,
  { categories = [], products = [] } = {}
) {
  const condition = template?.condition || {};
  const isOrder = template?.type === "ORDER";
  let categoryId = "";
  let productId = "";

  if (isOrder) {
    if (condition.kind === "product_qty") {
      productId =
        matchByName(products, condition.productHints, "productName")?.id || "";
    } else {
      categoryId =
        matchByName(categories, condition.categoryHints, "name")?.id || "";
    }
  }

  const preset =
    template?.type === "LINK" && template.linkPreset
      ? findLinkPreset(template.linkPreset)
      : null;

  return {
    title: template?.title || "",
    rewardText: template?.rewardText || "",
    type: isOrder ? "ORDER" : "LINK",
    linkUrl: preset?.url || "",
    linkLabel: preset?.linkLabel || "",
    linkPreset: preset?.value || "",
    condition: isOrder
      ? {
          kind: condition.kind || "category_qty",
          categoryId,
          productId,
          minCount: Math.max(1, Number(condition.minCount) || 1),
        }
      : {},
    isHidden: false,
    isActive: true,
    sortOrder: 0,
  };
}
