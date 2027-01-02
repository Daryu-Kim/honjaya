-- Paper menu print metadata + electronic receipt delivery.
-- Idempotent: safe to run on every boot (AUTO_SCHEMA=1).

alter table public.products
  add column if not exists menu_print jsonb not null default '{}'::jsonb;

alter table public.payment_receipts
  add column if not exists receipt_method text not null default 'PAPER';
alter table public.payment_receipts
  add column if not exists receipt_phone text not null default '';
alter table public.payment_receipts
  add column if not exists delivery_status text not null default 'NONE';
alter table public.payment_receipts
  add column if not exists delivery_provider text not null default '';
alter table public.payment_receipts
  add column if not exists delivery_message_id text not null default '';
alter table public.payment_receipts
  add column if not exists delivery_error text not null default '';
alter table public.payment_receipts
  add column if not exists delivered_at timestamptz;
alter table public.payment_receipts
  add column if not exists image_data bytea;
alter table public.payment_receipts
  add column if not exists image_mime text not null default '';
alter table public.payment_receipts
  add column if not exists image_size integer not null default 0;
alter table public.payment_receipts
  add column if not exists image_updated_at timestamptz;

create index if not exists payment_receipts_method_idx
  on public.payment_receipts (receipt_method, created_at desc);
