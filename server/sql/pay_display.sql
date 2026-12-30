-- P24 · 손님 결제 태블릿(카운터 손님용 화면) 스키마.
--
--   * 직원 태블릿이 계산서(payment_requests)를 보내면 손님 화면(/pay)에서
--     결제 수단·포인트·영수증·현금영수증 정보를 고르고, 직원이 결제를 확정합니다.
--   * /pay 화면은 별도 기기 연결(페어링) 없이 열면 바로 사용합니다.
--     (pay_devices / pay_pairing_codes 는 이전 버전 호환을 위해 남겨 둡니다.)
--   * 결제 자체는 기존 payments 원장(recordPayment)이 처리하고, 여기서는 선택 정보와
--     영수증/출력 작업만 기록합니다.
--   * 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.
--   * events.sql 이 먼저 실행되므로 SSE 변경 알림 트리거는 여기서 직접 답니다.

-- ── 페어링된 손님 태블릿 ─────────────────────────────────────────────────────
create table if not exists public.pay_devices (
  id           uuid primary key default gen_random_uuid(),
  label        text not null default '손님 태블릿',
  token_hash   text not null unique,
  user_agent   text not null default '',
  paired_by    text not null default '',
  paired_by_id text not null default '',
  paired_at    timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz
);

-- ── 1회용 연결 코드(직원이 발급, 5분 유효) ───────────────────────────────────
create table if not exists public.pay_pairing_codes (
  code_hash     text primary key,
  expires_at    timestamptz not null,
  used_at       timestamptz,
  created_by    text not null default '',
  created_by_id text not null default '',
  created_at    timestamptz not null default now()
);

-- ── 손님 태블릿으로 보낸 계산서 요청 ─────────────────────────────────────────
create table if not exists public.payment_requests (
  id                     uuid primary key default gen_random_uuid(),
  order_sheet_id         text not null,
  table_number           text not null default '',
  display_name           text not null default '',
  status                 text not null default 'SENT'
                           check (status in ('SENT', 'SELECTED', 'COMPLETED', 'CANCELED', 'EXPIRED')),
  -- 발송 시점의 결제 필요 금액과 손님 화면에 보여줄 주문 스냅샷(jsonb).
  amount                 integer not null default 0,
  snapshot               jsonb not null default '{}'::jsonb,
  -- 손님이 고른 결제 수단([{ method, amount }]). 금액은 서버가 계산해 채웁니다.
  selected_methods       jsonb not null default '[]'::jsonb,
  receipt_requested      boolean not null default false,
  cash_receipt_requested boolean not null default false,
  cash_receipt_type      text not null default '' check (cash_receipt_type in ('', 'PHONE', 'BIZ')),
  cash_receipt_number    text not null default '',
  customer_note          text not null default '',
  -- 손님이 입력한 포인트 적립/사용 전화번호와 사용 포인트(서버가 검증·계산).
  customer_phone         text not null default '',
  points_used            integer not null default 0,
  device_id              uuid references public.pay_devices (id) on delete set null,
  sent_by_id             text not null default '',
  sent_by_name           text not null default '',
  confirmed_by_id        text not null default '',
  confirmed_by_name      text not null default '',
  payment_id             text,
  expires_at             timestamptz not null default (now() + interval '10 minutes'),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  selected_at            timestamptz,
  completed_at           timestamptz,
  canceled_at            timestamptz
);

-- 기존 DB(페어링 시절 생성)에도 포인트 컬럼을 추가합니다.
alter table public.payment_requests
  add column if not exists customer_phone text not null default '';
alter table public.payment_requests
  add column if not exists points_used integer not null default 0;

-- 주문서 하나에 진행 중인 계산서 요청은 1개만.
create unique index if not exists payment_requests_active_sheet_idx
  on public.payment_requests (order_sheet_id)
  where status in ('SENT', 'SELECTED');

create index if not exists payment_requests_status_created_idx
  on public.payment_requests (status, created_at);

-- ── 결제 건별 영수증·현금영수증 기록 ─────────────────────────────────────────
-- 1단계에서는 손님이 고른 영수증 옵션을 저장만 합니다.
-- 2단계에서 print_jobs(영수증 출력), 3단계에서 현금영수증 발급 결과를 이 행에 채웁니다.
create table if not exists public.payment_receipts (
  id                       uuid primary key default gen_random_uuid(),
  payment_request_id       uuid references public.payment_requests (id) on delete set null,
  order_sheet_id           text not null default '',
  payment_id               text,
  receipt_requested        boolean not null default false,
  cash_receipt_requested   boolean not null default false,
  cash_receipt_type        text not null default '' check (cash_receipt_type in ('', 'PHONE', 'BIZ')),
  cash_receipt_number      text not null default '',
  cash_receipt_status      text not null default 'NONE'
                             check (cash_receipt_status in ('NONE', 'REQUESTED', 'ISSUED', 'FAILED')),
  cash_receipt_provider    text not null default '',
  cash_receipt_approval_no text not null default '',
  cash_receipt_error       text not null default '',
  cash_receipt_issued_at   timestamptz,
  -- 영수증에 찍을 사업자 정보 스냅샷(계약 설정에서 읽어 둡니다).
  business_snapshot        jsonb not null default '{}'::jsonb,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists payment_receipts_sheet_idx
  on public.payment_receipts (order_sheet_id, created_at desc);

-- ── 영수증 출력 대기열(2단계에서 매장 노트북의 출력 에이전트가 소비) ─────────
create table if not exists public.print_jobs (
  id                 uuid primary key default gen_random_uuid(),
  payment_receipt_id uuid references public.payment_receipts (id) on delete cascade,
  order_sheet_id     text not null default '',
  kind               text not null default 'RECEIPT',
  status             text not null default 'PENDING'
                       check (status in ('PENDING', 'PRINTING', 'PRINTED', 'FAILED', 'CANCELED')),
  payload            jsonb not null default '{}'::jsonb,
  attempts           integer not null default 0,
  last_error         text not null default '',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  printed_at         timestamptz
);

create index if not exists print_jobs_status_created_idx
  on public.print_jobs (status, created_at);

-- ── 손님 대기 화면 설정(이전 단일 이미지 저장소, 호환용) ───────────────────────
create table if not exists public.pay_display_settings (
  id                    integer primary key check (id = 1),
  idle_image_data       bytea,
  idle_image_mime       text not null default '',
  idle_image_name       text not null default '',
  idle_image_size       integer not null default 0,
  idle_image_updated_at timestamptz,
  updated_by            text not null default '',
  updated_by_id         text not null default '',
  updated_at            timestamptz not null default now()
);

-- ── 손님 대기 화면 이미지(페이드 슬라이드쇼 목록) ──────────────────────────────
create table if not exists public.pay_display_idle_images (
  id              uuid primary key default gen_random_uuid(),
  data            bytea not null,
  mime            text not null default '',
  name            text not null default '',
  size            integer not null default 0,
  sort_order      integer not null default 0,
  uploaded_by     text not null default '',
  uploaded_by_id  text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists pay_display_idle_images_order_idx
  on public.pay_display_idle_images (sort_order, created_at);

-- 기존 단일 대기 이미지는 새 슬라이드쇼 목록으로 한 번만 옮깁니다.
do $$
declare
  legacy record;
begin
  select idle_image_data, idle_image_mime, idle_image_name, idle_image_size,
         idle_image_updated_at, updated_by, updated_by_id, updated_at
    into legacy
    from public.pay_display_settings
   where id = 1
     and idle_image_data is not null;

  if found then
    insert into public.pay_display_idle_images
      (data, mime, name, size, sort_order, uploaded_by, uploaded_by_id,
       created_at, updated_at)
    values
      (legacy.idle_image_data,
       legacy.idle_image_mime,
       legacy.idle_image_name,
       legacy.idle_image_size,
       1,
       legacy.updated_by,
       legacy.updated_by_id,
       coalesce(legacy.idle_image_updated_at, legacy.updated_at, now()),
       coalesce(legacy.idle_image_updated_at, legacy.updated_at, now()));

    update public.pay_display_settings
       set idle_image_data = null,
           idle_image_mime = '',
           idle_image_name = '',
           idle_image_size = 0,
           idle_image_updated_at = null
     where id = 1;
  end if;
end $$;

-- ── 손님 대기 화면 영상(음소거 반복 재생 목록) ──────────────────────────────
create table if not exists public.pay_display_idle_videos (
  id              uuid primary key default gen_random_uuid(),
  data            bytea not null,
  mime            text not null default '',
  name            text not null default '',
  size            integer not null default 0,
  sort_order      integer not null default 0,
  uploaded_by     text not null default '',
  uploaded_by_id  text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists pay_display_idle_videos_order_idx
  on public.pay_display_idle_videos (sort_order, created_at);

-- ── SSE 변경 알림 트리거 ────────────────────────────────────────────────────
-- events.sql 은 기본 8개 표에만 트리거를 답니다. 결제 태블릿 표는 여기서 직접 답니다.
do $$
declare
  target text;
begin
  foreach target in array array['pay_devices', 'payment_requests', 'payment_receipts', 'print_jobs', 'pay_display_settings']
  loop
    execute format('drop trigger if exists honjaya_notify_change on public.%I', target);
    execute format(
      'create trigger honjaya_notify_change after insert or update or delete on public.%I for each row execute function public.honjaya_notify_change()',
      target
    );
  end loop;
end;
$$;
