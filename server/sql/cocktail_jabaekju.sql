-- 칵테일 카테고리(SIGNATURE / LIGHT / MEDIUM / STRONG / INTENSE)에
-- '자백주' 도수 업그레이드 옵션(+3,000원)을 추가합니다.
-- 여러 번 실행해도 안전하며, 이미 자백주 옵션이 있는 상품은 건드리지 않습니다.

update public.products p
set option_groups = (
      case
        when jsonb_typeof(p.option_groups) = 'array' then p.option_groups
        else '[]'::jsonb
      end
    ) || jsonb_build_array(
      jsonb_build_object(
        'groupId', 'jabaekju',
        'groupName', '자백주',
        'description', '1~2잔만 마셔도 알아서 자백하게 되는 도수 업그레이드 (+3,000원)',
        'isRequired', false,
        'isMultiple', false,
        'minSelectCount', 0,
        'maxSelectCount', 1,
        'sortOrder', 100,
        'options', jsonb_build_array(
          jsonb_build_object(
            'optionId', 'jabaekju_up',
            'optionName', '자백주 (도수 UP)',
            'additionalPrice', 3000,
            'isActive', true,
            'isSoldOut', false,
            'isDefault', false,
            'sortOrder', 1
          )
        )
      )
    ),
    updated_at = now()
where p.deleted_at is null
  and exists (
    select 1
    from public.categories c
    where (
        c.id = p.category_id
        or c.id = any(coalesce(p.category_ids, '{}'::text[]))
      )
      and (
        lower(regexp_replace(btrim(coalesce(c.name, '')), '\s+', '', 'g')) in (
          'signature', 'signaturecocktail', 'cocktailsignature',
          '시그니처', '시그니처칵테일',
          'light', 'lightcocktail', 'cocktaillight',
          '라이트', '라이트칵테일',
          'medium', 'mediumcocktail', 'cocktailmedium',
          '미디엄', '미디엄칵테일',
          'strong', 'strongcocktail', 'cocktailstrong',
          '스트롱', '스트롱칵테일',
          'intense', 'intensecocktail', 'cocktailintense',
          '인텐스', '인텐스칵테일'
        )
        or lower(regexp_replace(btrim(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')) in (
          'signature', 'signaturecocktail', 'cocktailsignature',
          'light', 'lightcocktail', 'cocktaillight',
          'medium', 'mediumcocktail', 'cocktailmedium',
          'strong', 'strongcocktail', 'cocktailstrong',
          'intense', 'intensecocktail', 'cocktailintense'
        )
      )
  )
  and not exists (
    select 1
    from jsonb_array_elements(
      case
        when jsonb_typeof(p.option_groups) = 'array' then p.option_groups
        else '[]'::jsonb
      end
    ) as g
    where g->>'groupId' = 'jabaekju'
  );
