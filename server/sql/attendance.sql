-- P15 · 직원 근태(출퇴근) 시스템
--
-- 혼자야는 사장·최윤희·알바 3명이 돌아가므로, 급여 대장이 아니라
-- "누가 언제 매장에 있었는가"를 사실대로 남기는 기록이 목적입니다.
-- 근무일(work_date)은 한국 시간 기준 날짜이고, 자정을 넘긴 근무는
-- clock_out_at 이 다음 날 시각으로 그대로 들어갑니다.
--
-- 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.
-- (등록하지 않으면 기동 점검에도 안 잡혀 테이블이 영영 생기지 않습니다 — P14Y)

create table if not exists public.staff_attendance (
  id                   uuid primary key default gen_random_uuid(),
  -- employees.id 는 text 입니다(계정이 사라지면 근태도 함께 정리).
  employee_id          text not null references public.employees (id) on delete cascade,
  -- 이름은 스냅샷으로 남깁니다. 계정 이름을 나중에 바꿔도 기록은 그대로입니다.
  employee_name        text not null default '',
  work_date            date not null,
  clock_in_at          timestamptz not null default now(),
  clock_out_at         timestamptz,
  -- 휴게는 자동 차감(설정)하거나 관리자가 직접 넣습니다.
  break_minutes        integer not null default 0 check (break_minutes >= 0),
  -- 퇴근할 때 확정되는 실근무 분. 근무 중이면 null 입니다.
  work_minutes         integer check (work_minutes is null or work_minutes >= 0),
  status               text not null default 'WORKING'
                         check (status in ('WORKING', 'DONE', 'CORRECTED')),
  -- SELF=본인 버튼 / ADMIN=사장·최윤희가 대신 기록
  source               text not null default 'SELF'
                         check (source in ('SELF', 'ADMIN')),
  -- 위치 지오펜스 기록(기기 브라우저가 알려 준 값을 서버가 검증한 결과)
  clock_in_lat         double precision,
  clock_in_lng         double precision,
  clock_in_accuracy_m  integer,
  clock_in_distance_m  integer,
  clock_in_ip          text not null default '',
  clock_out_lat        double precision,
  clock_out_lng        double precision,
  clock_out_accuracy_m integer,
  clock_out_distance_m integer,
  clock_out_ip         text not null default '',
  note                 text not null default '',
  created_by           text not null default '',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- 하루 1건 원칙. 자정 넘김·수정은 새 행을 만들지 않고 기존 행을 고칩니다.
create unique index if not exists staff_attendance_employee_day_idx
  on public.staff_attendance (employee_id, work_date);

-- 진행 중(퇴근 전) 기록은 사람당 1건만. 중복 출근을 DB 레벨에서 막습니다.
create unique index if not exists staff_attendance_open_idx
  on public.staff_attendance (employee_id) where clock_out_at is null;

create index if not exists staff_attendance_day_idx
  on public.staff_attendance (work_date desc);

-- ── 정정 요청 ───────────────────────────────────────────────────────────────
-- 알바는 자기 기록을 직접 고치지 못하고 "정정 요청"만 올립니다.
-- 승인은 사장 또는 최윤희(attendance.manage)가 하며, 사유가 반드시 남습니다.
create table if not exists public.staff_attendance_corrections (
  id                      uuid primary key default gen_random_uuid(),
  attendance_id           uuid references public.staff_attendance (id) on delete set null,
  employee_id             text not null references public.employees (id) on delete cascade,
  employee_name           text not null default '',
  work_date               date not null,
  requested_clock_in_at   timestamptz,
  requested_clock_out_at  timestamptz,
  reason                  text not null default '',
  status                  text not null default 'PENDING'
                            check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  requested_by            text not null default '',
  decided_by              text not null default '',
  decided_at              timestamptz,
  decision_note           text not null default '',
  created_at              timestamptz not null default now()
);

create index if not exists staff_attendance_corrections_status_idx
  on public.staff_attendance_corrections (status, created_at desc);

create index if not exists staff_attendance_corrections_employee_idx
  on public.staff_attendance_corrections (employee_id, created_at desc);

-- ── 근태 설정(단일 행) ──────────────────────────────────────────────────────
-- 매장 좌표는 사장·최윤희가 매장에서 [현재 위치를 매장 위치로 저장] 을 눌러 한 번만 넣습니다.
-- 좌표가 비어 있으면 지오펜스는 자동으로 꺼진 것으로 봅니다(설정 전 잠금 방지).
create table if not exists public.staff_attendance_settings (
  id                       boolean primary key default true check (id),
  store_lat                double precision,
  store_lng                double precision,
  geofence_radius_m        integer not null default 150 check (geofence_radius_m > 0),
  -- OFF=위치 확인 안 함 / WARN=기록만 / BLOCK=반경 밖·확인 실패 시 차단
  geofence_mode            text not null default 'BLOCK'
                             check (geofence_mode in ('OFF', 'WARN', 'BLOCK')),
  -- 기기 위치 정확도가 이보다 나쁘면 판정하지 않습니다(실내 GPS 오차 방어).
  max_accuracy_m           integer not null default 120 check (max_accuracy_m > 0),
  -- 근무가 auto_break_over_minutes 이상이면 auto_break_minutes 를 자동 차감합니다.
  auto_break_minutes       integer not null default 30 check (auto_break_minutes >= 0),
  auto_break_over_minutes  integer not null default 240 check (auto_break_over_minutes >= 0),
  -- 지각 판정 기준 시각(HH:MM). 비우면 판정하지 않습니다(2차 스케줄 도입 전).
  standard_start_time      text not null default '',
  updated_by               text not null default '',
  updated_at               timestamptz not null default now()
);

insert into public.staff_attendance_settings (id)
values (true)
on conflict (id) do nothing;

-- ── 기존 계정에 근태 권한 1회 부여 ──────────────────────────────────────────
-- employees.permissions 가 null 이 아닌(=직원 관리에서 개별 조정한) 계정은
-- 역할 기본값이 적용되지 않습니다. 그래서 이미 저장된 배열에도 근태 권한을 넣어 줍니다.
-- 표식(schema_state)을 남겨 한 번만 실행합니다. 나중에 일부러 회수한 권한을
-- 스키마 재적용 때 되살리지 않기 위해서입니다.
do $$
begin
  if not exists (select 1 from public.schema_state where id = 'attendance_permissions_v1') then
    update public.employees
       set permissions = array_append(permissions, 'attendance.self'),
           updated_at = now()
     where permissions is not null
       and role <> 'OWNER'
       and not (permissions @> array['attendance.self']::text[]);

    update public.employees
       set permissions = array_append(permissions, 'attendance.view'),
           updated_at = now()
     where permissions is not null
       and role in ('MANAGER', 'OWNER')
       and not (permissions @> array['attendance.view']::text[]);

    update public.employees
       set permissions = array_append(permissions, 'attendance.manage'),
           updated_at = now()
     where permissions is not null
       and role in ('MANAGER', 'OWNER')
       and not (permissions @> array['attendance.manage']::text[]);

    insert into public.schema_state (id, sql_hash, applied_at)
    values ('attendance_permissions_v1', '', now())
    on conflict (id) do nothing;
  end if;
end $$;
