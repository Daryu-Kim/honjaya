-- P22 · 사내 메신저(카카오톡형) 기본 스키마.
--
--   * 대화방은 "그룹(GROUP)"과 "1:1(DM)" 두 종류입니다. DM 도 같은 테이블에 넣고
--     dm_key(두 직원 id 를 정렬해 이은 문자열)로 중복 생성을 막습니다.
--   * 메시지는 삭제해도 행을 지우지 않습니다(soft delete). 대화 흐름과 신고·감사 대응을 위해
--     본문만 비우고 deleted_at 을 남깁니다.
--   * 첨부 파일은 DB 에 넣지 않고 chat-files 볼륨에 두고 색인만 남깁니다.
--   * 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.

-- ── 대화방 ──────────────────────────────────────────────────────────────────
create table if not exists public.chat_rooms (
  id                uuid primary key default gen_random_uuid(),
  name              text not null default '',
  kind              text not null default 'GROUP'
                      check (kind in ('GROUP', 'DM')),
  description       text not null default '',
  -- DM 전용. 두 직원 id 를 사전순으로 이은 값('a|b'). 그룹방은 null 입니다.
  dm_key            text,
  -- 방 상단에 고정해 보여 줄 공지 메시지.
  notice_message_id uuid,
  created_by        text not null default '',
  created_by_name   text not null default '',
  is_archived       boolean not null default false,
  last_message_at   timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- 같은 두 사람의 DM 이 두 개 생기지 않게 합니다.
create unique index if not exists chat_rooms_dm_key_idx
  on public.chat_rooms (dm_key) where dm_key is not null;

create index if not exists chat_rooms_recent_idx
  on public.chat_rooms (last_message_at desc);

-- ── 방 멤버 ─────────────────────────────────────────────────────────────────
create table if not exists public.chat_room_members (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.chat_rooms (id) on delete cascade,
  employee_id  text not null references public.employees (id) on delete cascade,
  role         text not null default 'MEMBER'
                 check (role in ('OWNER', 'MEMBER')),
  -- ALL=모든 메시지 알림, MENTION=멘션·공지만, OFF=끄기(멘션·공지는 그래도 갑니다)
  notify_mode  text not null default 'ALL'
                 check (notify_mode in ('ALL', 'MENTION', 'OFF')),
  last_read_at timestamptz not null default now(),
  is_pinned    boolean not null default false,
  joined_at    timestamptz not null default now(),
  left_at      timestamptz
);

create unique index if not exists chat_room_members_unique_idx
  on public.chat_room_members (room_id, employee_id);

create index if not exists chat_room_members_employee_idx
  on public.chat_room_members (employee_id) where left_at is null;

-- ── 메시지 ──────────────────────────────────────────────────────────────────
create table if not exists public.chat_messages (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.chat_rooms (id) on delete cascade,
  -- SYSTEM 메시지(입장·나감·공지 변경 안내)는 sender_id 가 빈 문자열입니다.
  sender_id   text not null default '',
  sender_name text not null default '',
  kind        text not null default 'TEXT'
                check (kind in ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'SYSTEM')),
  body        text not null default '',
  -- 멘션된 직원 id 목록. 알림 판단에 씁니다.
  mentions    text[] not null default '{}',
  is_notice   boolean not null default false,
  reply_to_id uuid references public.chat_messages (id) on delete set null,
  -- 기기가 만든 임시 id. 재전송·중복 수신을 DB 에서 막습니다.
  client_id   text not null default '',
  deleted_at  timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists chat_messages_room_idx
  on public.chat_messages (room_id, created_at desc);

create unique index if not exists chat_messages_client_idx
  on public.chat_messages (room_id, client_id) where client_id <> '';

-- ── 첨부 ────────────────────────────────────────────────────────────────────
create table if not exists public.chat_attachments (
  id           uuid primary key default gen_random_uuid(),
  message_id   uuid not null references public.chat_messages (id) on delete cascade,
  storage_name text not null,
  thumb_name   text not null default '',
  file_name    text not null default '',
  mime         text not null default '',
  bytes        bigint not null default 0 check (bytes >= 0),
  width        integer,
  height       integer,
  -- 음성·동영상 길이(밀리초). 화면 재생바에 씁니다.
  duration_ms  integer,
  created_at   timestamptz not null default now()
);

create index if not exists chat_attachments_message_idx
  on public.chat_attachments (message_id);

-- ── 톡보드 고정(핀) ─────────────────────────────────────────────────────────
create table if not exists public.chat_room_pins (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.chat_rooms (id) on delete cascade,
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  pinned_by  text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists chat_room_pins_unique_idx
  on public.chat_room_pins (room_id, message_id);

-- ── 예약 메시지 ─────────────────────────────────────────────────────────────
-- 서버가 30초마다 깨어나 PENDING 이면서 시각이 지난 행을 실제 메시지로 바꿉니다.
create table if not exists public.chat_scheduled_messages (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.chat_rooms (id) on delete cascade,
  sender_id    text not null references public.employees (id) on delete cascade,
  sender_name  text not null default '',
  body         text not null default '',
  scheduled_at timestamptz not null,
  status       text not null default 'PENDING'
                 check (status in ('PENDING', 'SENT', 'CANCELLED', 'FAILED')),
  message_id   uuid,
  error        text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists chat_scheduled_due_idx
  on public.chat_scheduled_messages (scheduled_at) where status = 'PENDING';

create index if not exists chat_scheduled_sender_idx
  on public.chat_scheduled_messages (sender_id, status);

-- ── 웹 푸시 구독 ────────────────────────────────────────────────────────────
create table if not exists public.chat_push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  employee_id text not null references public.employees (id) on delete cascade,
  endpoint    text not null,
  p256dh      text not null default '',
  auth        text not null default '',
  user_agent  text not null default '',
  fail_count  integer not null default 0,
  last_error  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 같은 브라우저 구독이 두 번 등록되지 않게 합니다(재구독은 upsert).
create unique index if not exists chat_push_subscriptions_endpoint_idx
  on public.chat_push_subscriptions (endpoint);

create index if not exists chat_push_subscriptions_employee_idx
  on public.chat_push_subscriptions (employee_id);

-- ── 직원별 푸시 설정 ────────────────────────────────────────────────────────
create table if not exists public.chat_push_prefs (
  employee_id text primary key references public.employees (id) on delete cascade,
  -- 기기 알림 자체를 쓸지(권한 허용 후 사용자가 끌 수 있음)
  enabled     boolean not null default true,
  -- 앱 밖(잠금 화면·다른 앱)에서도 알림을 받을지
  push_enabled boolean not null default true,
  updated_at  timestamptz not null default now()
);
