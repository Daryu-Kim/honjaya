-- 좌석 체크인 프로필과 영업일별 익명 통계.
--
-- 프로필(성별·나이대·MBTI·목적·분위기·TMI·선호 술)은 영업일이 지나면 지우고,
-- 통계용 집계값은 seat_checkin_daily / seat_checkin_distribution 에 남깁니다.
-- 재실행해도 안전합니다.

create table if not exists public.seat_checkins (
  id bigserial primary key,
  guest_session_id uuid references public.guest_sessions(id) on delete set null,
  order_sheet_id text not null default '',
  table_number text not null,
  business_date date not null,
  gender text,
  age_group text,
  mbti text,
  purpose text,
  vibe text,
  tmi text not null default '',
  preferred_drink text not null default '',
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (guest_session_id, business_date)
);

create index if not exists seat_checkins_business_date_idx
  on public.seat_checkins (business_date);

create index if not exists seat_checkins_table_number_idx
  on public.seat_checkins (table_number);

create table if not exists public.seat_checkin_daily (
  business_date date primary key,
  total_count integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.seat_checkin_distribution (
  business_date date not null,
  field text not null,
  value text not null,
  value_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (business_date, field, value)
);
