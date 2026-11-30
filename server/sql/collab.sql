-- P22 · 사내 협업(팀 캘린더 · 할 일 · 게시판) 스키마.
--
--   * 기존 ARC 쪽 근무표(arc_shifts)·교육 일정과는 별개입니다.
--     여기는 "직원 누구나 보는 회사 일정/할 일/게시판" 입니다.
--   * 일정·할 일은 특정 대화방과 연결할 수 있습니다(room_id). 방과 연결되면
--     톡보드에서 함께 보입니다.
--   * 게시판 글은 삭제 대신 지우지 않고 실제 삭제합니다(댓글·첨부도 cascade).
--   * 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.

-- ── 팀 캘린더 ───────────────────────────────────────────────────────────────
create table if not exists public.team_events (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  description     text not null default '',
  location        text not null default '',
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  all_day         boolean not null default false,
  color           text not null default 'blue'
                    check (color in ('blue', 'green', 'amber', 'rose', 'violet', 'slate')),
  -- 특정 대화방 일정이면 그 방 id. 회사 전체 일정이면 null.
  room_id         uuid references public.chat_rooms (id) on delete set null,
  created_by      text not null default '',
  created_by_name text not null default '',
  -- 몇 분 전에 알릴지. 0 이면 알림 없음.
  remind_minutes  integer not null default 10 check (remind_minutes >= 0),
  reminded_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists team_events_starts_idx
  on public.team_events (starts_at);

-- 리마인더 발송 대상 찾기용(아직 안 보낸 것만).
create index if not exists team_events_remind_idx
  on public.team_events (starts_at) where reminded_at is null;

create table if not exists public.team_event_attendees (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.team_events (id) on delete cascade,
  employee_id   text not null references public.employees (id) on delete cascade,
  employee_name text not null default '',
  status        text not null default 'INVITED'
                  check (status in ('INVITED', 'GOING', 'DECLINED')),
  created_at    timestamptz not null default now()
);

create unique index if not exists team_event_attendees_unique_idx
  on public.team_event_attendees (event_id, employee_id);

-- ── 할 일 ───────────────────────────────────────────────────────────────────
create table if not exists public.team_todos (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  note            text not null default '',
  due_date        date,
  assignee_id     text references public.employees (id) on delete set null,
  assignee_name   text not null default '',
  room_id         uuid references public.chat_rooms (id) on delete set null,
  created_by      text not null default '',
  created_by_name text not null default '',
  priority        text not null default 'NORMAL'
                    check (priority in ('LOW', 'NORMAL', 'HIGH')),
  status          text not null default 'OPEN'
                    check (status in ('OPEN', 'DONE')),
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists team_todos_open_idx
  on public.team_todos (status, due_date);

create index if not exists team_todos_assignee_idx
  on public.team_todos (assignee_id, status);

-- ── 게시판 ──────────────────────────────────────────────────────────────────
create table if not exists public.board_posts (
  id            uuid primary key default gen_random_uuid(),
  category      text not null default 'GENERAL'
                  check (category in ('NOTICE', 'GENERAL', 'DATA')),
  title         text not null,
  body          text not null default '',
  author_id     text not null default '',
  author_name   text not null default '',
  is_pinned     boolean not null default false,
  view_count    integer not null default 0,
  comment_count integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists board_posts_recent_idx
  on public.board_posts (is_pinned desc, created_at desc);

create table if not exists public.board_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.board_posts (id) on delete cascade,
  author_id   text not null default '',
  author_name text not null default '',
  body        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists board_comments_post_idx
  on public.board_comments (post_id, created_at);

create table if not exists public.board_attachments (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.board_posts (id) on delete cascade,
  storage_name text not null,
  file_name    text not null default '',
  mime         text not null default '',
  bytes        bigint not null default 0 check (bytes >= 0),
  created_at   timestamptz not null default now()
);

create index if not exists board_attachments_post_idx
  on public.board_attachments (post_id);
