-- Expose an optional https photograph on public reading-room previews.
-- member_entries.image_url already exists. Drop is required because the
-- return row type gains a column; CREATE OR REPLACE cannot change it.

drop function if exists public.parlor_reading_room(integer);

create function public.parlor_reading_room(max_rows integer default 60)
returns table (
  id uuid,
  title text,
  category text,
  created_at timestamptz,
  excerpt text,
  is_truncated boolean,
  author text,
  image_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  with clean as (
    select e.id,
           btrim(e.title) as title,
           e.category,
           e.created_at,
           e.user_id,
           e.image_url,
           regexp_replace(btrim(coalesce(nullif(btrim(e.body), ''), e.content, '')), '\s+', ' ', 'g') as txt
    from public.member_entries e
  )
  select c.id, c.title, c.category, c.created_at,
         left(c.txt, 220) as excerpt,
         length(c.txt) > 220 as is_truncated,
         case when (select auth.uid()) is not null then p.username end as author,
         case
           when c.image_url ~ '^https://[^[:space:]]+$' then c.image_url
           else null
         end as image_url
  from clean c
  join public.parlor_profiles p on p.user_id = c.user_id
  where coalesce(p.revoked, false) = false
    and c.title <> ''
    and c.txt <> ''
  order by c.created_at desc
  limit least(greatest(coalesce(max_rows, 60), 1), 60);
$$;

revoke all on function public.parlor_reading_room(integer) from public;
grant execute on function public.parlor_reading_room(integer) to anon, authenticated;
