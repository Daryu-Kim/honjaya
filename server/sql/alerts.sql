-- P17 — 직원 업무 알림(문자)
--
-- 매장에서 "12번 테이블 진상" 같은 상황을 동료 직원에게 문자로 바로 알립니다.
-- 발송은 P7 문자 어댑터(src/messaging.js)를 그대로 쓰고, 수신 번호는
-- 직원 관리 화면에서 입력하는 employees.phone 입니다.
--
-- 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.
-- 재실행해도 안전합니다.

alter table public.employees
  add column if not exists phone text not null default '';

-- 인사카드(arc_people)에만 번호가 있던 직원은 한 번만 채워 둡니다.
-- 이미 employees.phone 값이 있으면 건드리지 않습니다.
update public.employees e
   set phone = regexp_replace(p.phone, '[^0-9]', '', 'g')
  from public.arc_people p
 where coalesce(e.phone, '') = ''
   and (
     p.employee_id = e.id
     or (
       coalesce(p.employee_id, '') = ''
       and p.login_id <> ''
       and lower(p.login_id) = lower(e.login_id)
     )
   )
   and length(regexp_replace(p.phone, '[^0-9]', '', 'g')) between 10 and 11;

create table if not exists public.staff_alerts (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null default 'ETC'
                    check (kind in ('COMPLAINT', 'CALL', 'CLEAN', 'STOCK', 'ETC')),
  level           text not null default 'INFO'
                    check (level in ('INFO', 'WARN', 'CRITICAL')),
  table_number    integer check (table_number is null or table_number between 1 and 99),
  table_nickname  text not null default '',
  message         text not null default '',
  -- 실제로 나간 문자 본문(서버가 조립). 재발송할 때 그대로 다시 씁니다.
  sms_text        text not null default '',
  provider        text not null default '',
  dry_run         boolean not null default false,
  target_count    integer not null default 0,
  sent_count      integer not null default 0,
  failed_count    integer not null default 0,
  skipped_count   integer not null default 0,
  created_by      text references public.employees (id) on delete set null,
  created_by_name text not null default '',
  created_at      timestamptz not null default now()
);

create index if not exists staff_alerts_created_at_idx
  on public.staff_alerts (created_at desc);

-- 같은 테이블 연속 발송 확인용
create index if not exists staff_alerts_table_created_idx
  on public.staff_alerts (table_number, created_at desc);

create table if not exists public.staff_alert_recipients (
  id                  uuid primary key default gen_random_uuid(),
  alert_id            uuid not null references public.staff_alerts (id) on delete cascade,
  employee_id         text references public.employees (id) on delete set null,
  employee_name       text not null default '',
  phone               text not null default '',
  status              text not null default 'PENDING'
                        check (status in ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
  error               text not null default '',
  provider_message_id text not null default '',
  sent_at             timestamptz,
  created_at          timestamptz not null default now()
);

create index if not exists staff_alert_recipients_alert_idx
  on public.staff_alert_recipients (alert_id, status);
