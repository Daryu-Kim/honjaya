-- Extract trailing "Alc N%" from product descriptions into menu_print.abv.
-- Idempotent: safe to run on every boot (AUTO_SCHEMA=1).

with candidates as (
  select
    p.id,
    btrim(coalesce(p.menu_print ->> 'abv', ''), E' \t\r\n') as existing_abv,
    substring(
      p.description
      from 'Alc\.?[[:space:]]*([0-9]+(\.[0-9]+)?)[[:space:]]*%[[:space:]]*$'
    ) as abv,
    btrim(
      regexp_replace(
        p.description,
        E'[[:space:]]*([·•][[:space:]]*)?Alc\\.?[[:space:]]*[0-9]+(\\.[0-9]+)?[[:space:]]*%[[:space:]]*$',
        '',
        'i'
      ),
      E' \t\r\n'
    ) as cleaned_description,
    exists (
      select 1
      from public.categories c
      where (
          c.id = p.category_id
          or c.id = any(coalesce(p.category_ids, '{}'::text[]))
        )
        and (
          lower(coalesce(c.code, '')) = 'food'
          or lower(coalesce(c.name, '')) like '%food%'
          or coalesce(c.name, '') like '%푸드%'
        )
    ) as is_food
  from public.products p
  where p.description ~* E'Alc\\.?[[:space:]]*[0-9]+(\\.[0-9]+)?[[:space:]]*%[[:space:]]*$'
)
update public.products p
set
  description = candidates.cleaned_description,
  menu_print = case
    when candidates.is_food
      or candidates.abv is null
      or candidates.existing_abv <> ''
      then p.menu_print
    else jsonb_set(
      coalesce(p.menu_print, '{}'::jsonb),
      '{abv}',
      to_jsonb(candidates.abv),
      true
    )
  end
from candidates
where p.id = candidates.id;
