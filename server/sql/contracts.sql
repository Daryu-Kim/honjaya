-- P16 · 전자 근로계약서
--
-- 혼자야는 사장 1명 + 최윤희(ARC 대표(RN)) + 알바 3명 규모라 종이 계약서를
-- 주고받으면 분실·누락이 생깁니다. 그래서 화면에서 작성 → 직원이 로그인해서
-- 내용 확인 후 전자서명 → 확인 사본 출력까지 한 곳에서 처리합니다.
--
-- 저장하지 않는 것: 주민등록번호. (근로기준법상 필수 기재사항이 아니고,
--   유출 위험만 큽니다. 신분 확인은 주민등록증 사본 사진으로 대신합니다.)
-- 암호화해서 보관하는 것: 주민등록증 사본 · 통장 사본 같은 첨부 이미지.
--   (contractCrypto.js — 키는 서버가 처음 쓸 때 자동으로 만들어 파일에 보관)
--
-- 이 파일은 server/scripts/apply-schema.mjs 의 schemaFiles() 에 반드시 등록해야 합니다.
-- (등록하지 않으면 기동 점검에도 안 잡혀 테이블이 영영 생기지 않습니다 — P14Y)

-- 계약서 번호(HJ-2026-001). 사람이 종이에서 찾기 쉽도록 연도 + 일련번호로 만듭니다.
create sequence if not exists public.staff_contract_no_seq;

create table if not exists public.staff_contracts (
  id                       uuid primary key default gen_random_uuid(),
  contract_no              text not null unique
                             default ('HJ-' || to_char(now(), 'YYYY') || '-' ||
                               lpad(nextval('public.staff_contract_no_seq')::text, 3, '0')),
  -- employees.id 는 text 입니다.
  employee_id              text not null references public.employees (id) on delete cascade,
  -- 이름·아이디는 스냅샷으로 남깁니다(계정 이름을 나중에 바꿔도 계약서는 그대로).
  employee_name            text not null default '',
  employee_login_id        text not null default '',

  -- DRAFT(작성 중) → SENT(직원 확인 대기) → SIGNED(서명 완료) / CANCELLED(취소)
  status                   text not null default 'DRAFT'
                             check (status in ('DRAFT', 'SENT', 'SIGNED', 'CANCELLED')),

  -- 사용자(사업주) 정보 — 작성 시점 값을 그대로 박아 둡니다.
  employer_name            text not null default '',
  business_name            text not null default '',
  business_owner_name      text not null default '',
  business_registration_no text not null default '',
  business_address         text not null default '',
  business_phone           text not null default '',

  -- 근로 조건
  contract_type            text not null default 'PERMANENT'
                             check (contract_type in ('PERMANENT', 'FIXED_TERM')),
  workplace                text not null default '',
  job_description          text not null default '',
  work_start_date          date,
  -- 기간의 정함이 없는 계약(PERMANENT)이면 비워 둡니다.
  work_end_date            date,
  -- 근무 요일: MON, TUE, WED, THU, FRI, SAT, SUN
  work_days                text[] not null default '{}'::text[],
  work_start_time          text not null default '',
  work_end_time            text not null default '',
  break_minutes            integer not null default 60 check (break_minutes >= 0),
  weekly_holiday           text not null default '',
  wage_type                text not null default 'HOURLY'
                             check (wage_type in ('HOURLY', 'DAILY', 'MONTHLY')),
  -- 시급/일급/월급 금액(원). 서버가 계산하지 않고 그대로 기재합니다.
  wage_amount              integer not null default 0 check (wage_amount >= 0),
  payday                   text not null default '',
  pay_method               text not null default '계좌이체',
  insurance_employment     boolean not null default false,
  insurance_industrial     boolean not null default false,
  insurance_health         boolean not null default false,
  insurance_pension        boolean not null default false,
  annual_leave_note        text not null default '',
  probation_note           text not null default '',
  special_terms            text not null default '',

  created_by               text not null default '',
  created_by_name          text not null default '',
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),

  sent_at                  timestamptz,
  sent_by                  text not null default '',

  -- 전자서명 기록 — 서명 후에는 내용을 고칠 수 없습니다(수정은 DRAFT 만).
  signed_at                timestamptz,
  signed_name              text not null default '',
  signed_ip                text not null default '',
  -- 서명 당시 본문 지문(sha256). 출력 사본에 함께 찍어 위·변조를 확인합니다.
  signed_body_hash         text not null default '',

  cancelled_at             timestamptz,
  cancel_reason            text not null default ''
);

create index if not exists staff_contracts_employee_idx
  on public.staff_contracts (employee_id, created_at desc);

create index if not exists staff_contracts_status_idx
  on public.staff_contracts (status, created_at desc);

-- ── 첨부(주민등록증 사본 · 통장 사본) ────────────────────────────────────────
-- 본문은 암호화해서 디스크(CONTRACT_FILES_DIR)에만 두고, DB 에는 색인만 남깁니다.
create table if not exists public.staff_contract_files (
  id               uuid primary key default gen_random_uuid(),
  contract_id      uuid not null references public.staff_contracts (id) on delete cascade,
  kind             text not null default 'ETC'
                     check (kind in ('ID_CARD', 'BANK_BOOK', 'ETC')),
  file_name        text not null default '',
  mime             text not null default '',
  bytes            integer not null default 0,
  -- 원본(평문) 기준 해시 — 같은 파일을 두 번 올렸는지 판단합니다.
  sha256           text not null default '',
  -- 암호문 파일 이름(contract-files/<contractId>/<uuid>.enc)
  storage_name     text not null default '',
  note             text not null default '',
  uploaded_by      text not null default '',
  uploaded_by_name text not null default '',
  created_at       timestamptz not null default now()
);

create index if not exists staff_contract_files_contract_idx
  on public.staff_contract_files (contract_id, created_at);

-- ── 기본값(단일 행) ─────────────────────────────────────────────────────────
-- 매번 사업장 정보를 다시 입력하지 않도록 한 번만 저장해 두고 새 계약서에 채웁니다.
create table if not exists public.staff_contract_settings (
  id                       boolean primary key default true check (id),
  business_name            text not null default '혼자야',
  business_owner_name      text not null default '',
  business_registration_no text not null default '',
  business_address         text not null default '',
  business_phone           text not null default '',
  default_workplace        text not null default '혼자야',
  updated_by               text not null default '',
  updated_at               timestamptz not null default now()
);

insert into public.staff_contract_settings (id)
values (true)
on conflict (id) do nothing;

-- ── 기존 계정에 계약 권한 1회 부여 ──────────────────────────────────────────
-- employees.permissions 가 null 이 아닌(=직원 관리에서 개별 조정한) 계정은
-- 역할 기본값이 적용되지 않으므로 이미 저장된 배열에도 넣어 줍니다.
-- schema_state 표식을 남겨 한 번만 실행합니다(나중에 회수한 권한을 되살리지 않기 위해).
do $$
begin
  if not exists (select 1 from public.schema_state where id = 'contract_permissions_v1') then
    update public.employees
       set permissions = array_append(permissions, 'contract.self'),
           updated_at = now()
     where permissions is not null
       and role <> 'OWNER'
       and not (permissions @> array['contract.self']::text[]);

    update public.employees
       set permissions = array_append(permissions, 'contract.view'),
           updated_at = now()
     where permissions is not null
       and role in ('MANAGER', 'OWNER')
       and not (permissions @> array['contract.view']::text[]);

    update public.employees
       set permissions = array_append(permissions, 'contract.manage'),
           updated_at = now()
     where permissions is not null
       and role in ('MANAGER', 'OWNER')
       and not (permissions @> array['contract.manage']::text[]);

    insert into public.schema_state (id, sql_hash, applied_at)
    values ('contract_permissions_v1', '', now())
    on conflict (id) do nothing;
  end if;
end
$$;
