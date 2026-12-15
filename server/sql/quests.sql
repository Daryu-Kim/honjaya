-- P23 · 손님 퀘스트(미션) 스키마.
--
--   * 사장(관리자)이 퀘스트를 만들고, 손님이 테이블 오더 화면에서 도전합니다.
--   * 퀘스트 종류: LINK(링크 열기·리뷰·팔로우 등 직원 확인형), ORDER(주문 조건 달성형).
--   * 보상 지급은 직원이 태블릿에서 확인 후 "지급 완료 / 거절" 로 처리합니다.
--   * 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.
--   * events.sql 이 먼저 실행되므로 SSE 변경 알림 트리거는 여기서 직접 답니다.

-- ── 퀘스트 정의 ─────────────────────────────────────────────────────────────
create table if not exists public.quests (
  id              text primary key,
  title           text not null default '',
  reward_text     text not null default '',
  type            text not null default 'LINK' check (type in ('LINK', 'ORDER')),
  -- LINK: 이동할 링크(비어 있으면 직원 확인형 수동 미션). ORDER: 쓰지 않음.
  link_url        text not null default '',
  link_label      text not null default '',
  -- 네이버 리뷰 / 인스타그램 등 화면에서 쓰는 링크 프리셋 키('' | 'naver' | 'instagram' | 'custom').
  link_preset     text not null default '',
  -- ORDER 조건: { kind: 'category_qty' | 'category_distinct' | 'product_qty',
  --               categoryId?: string, productId?: string, minCount: number }
  condition       jsonb not null default '{}'::jsonb,
  -- 히든: 손님 화면에서 숨깁니다(비공개·직원 테스트용).
  is_hidden       boolean not null default false,
  is_active       boolean not null default true,
  sort_order      integer not null default 0,
  created_by      text not null default '',
  created_by_name text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);

create index if not exists quests_active_idx
  on public.quests (is_active, is_hidden, sort_order)
  where deleted_at is null;

-- ── 손님의 퀘스트 도전(확인 요청) ────────────────────────────────────────────
create table if not exists public.quest_claims (
  id                  uuid primary key default gen_random_uuid(),
  quest_id            text not null references public.quests (id) on delete cascade,
  table_number        text not null default '',
  guest_session_id    uuid not null references public.guest_sessions (id) on delete cascade,
  guest_nickname      text not null default '',
  order_sheet_id      text not null default '',
  business_date       date not null,
  status              text not null default 'PENDING'
                        check (status in ('PENDING', 'DELIVERED', 'REJECTED')),
  link_opened         boolean not null default false,
  link_opened_at      timestamptz,
  reject_reason       text not null default '',
  -- 요청 시점의 퀘스트 내용 스냅샷(나중에 퀘스트를 수정·삭제해도 기록이 남도록).
  quest_title         text not null default '',
  reward_text         text not null default '',
  quest_type          text not null default 'LINK',
  requested_at        timestamptz not null default now(),
  resolved_at         timestamptz,
  resolved_by         text not null default '',
  resolved_by_name    text not null default ''
);

-- 같은 손님 세션이 같은 퀘스트에 영업일 1회만 도전할 수 있습니다.
-- 거절된 도전은 다시 시도할 수 있도록 유니크 조건에서 뺍니다.
create unique index if not exists quest_claims_active_unique_idx
  on public.quest_claims (quest_id, guest_session_id, business_date)
  where status <> 'REJECTED';

create index if not exists quest_claims_date_status_idx
  on public.quest_claims (business_date, status, requested_at);

create index if not exists quest_claims_table_idx
  on public.quest_claims (table_number, business_date);

-- ── 링크 열람 기록 ───────────────────────────────────────────────────────────
-- "달성했어요" 를 누르기 전에 링크를 열었는지 기억해 두는 용도입니다.
create table if not exists public.quest_link_opens (
  id                uuid primary key default gen_random_uuid(),
  quest_id          text not null references public.quests (id) on delete cascade,
  guest_session_id  uuid not null references public.guest_sessions (id) on delete cascade,
  business_date     date not null,
  opened_at         timestamptz not null default now()
);

create unique index if not exists quest_link_opens_unique_idx
  on public.quest_link_opens (quest_id, guest_session_id, business_date);

-- ── SSE 변경 알림 트리거 ────────────────────────────────────────────────────
-- events.sql 은 기본 8개 표에만 트리거를 답니다. 퀘스트 표는 여기서 직접 답니다.
do $$
declare
  target text;
begin
  foreach target in array array['quests', 'quest_claims', 'quest_link_opens']
  loop
    execute format('drop trigger if exists honjaya_notify_change on public.%I', target);
    execute format(
      'create trigger honjaya_notify_change after insert or update or delete on public.%I for each row execute function public.honjaya_notify_change()',
      target
    );
  end loop;
end;
$$;
