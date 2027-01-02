-- Split legacy combined product descriptions into subtitle (ingredients) + body.
-- Idempotent: safe to run on every boot (AUTO_SCHEMA=1).

alter table public.products
  add column if not exists subtitle text not null default '';

update public.products
set
  subtitle = btrim(
    substr(description, 1, strpos(description, E'\n') - 1),
    E' \t\r\n'
  ),
  description = btrim(
    substr(description, strpos(description, E'\n') + 1),
    E' \t\r\n'
  )
where btrim(coalesce(subtitle, ''), E' \t\r\n') = ''
  and description like E'%\n%'
  and btrim(
    substr(description, 1, strpos(description, E'\n') - 1),
    E' \t\r\n'
  ) <> ''
  and btrim(
    substr(description, strpos(description, E'\n') + 1),
    E' \t\r\n'
  ) <> '';
