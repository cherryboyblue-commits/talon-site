-- Dec 10, 2026 (2): lock down member_entries for visitors, narrow preview path, tighten function grants.

-- 1. Excerpt-only path for the public Reading Room.
create or replace function public.parlor_reading_room(max_rows integer default 60)
returns table (
  id uuid,
  title text,
  category text,
  created_at timestamptz,
  excerpt text,
  is_truncated boolean,
  author text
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
           regexp_replace(btrim(coalesce(nullif(btrim(e.body), ''), e.content, '')), '\s+', ' ', 'g') as txt
    from public.member_entries e
  )
  select c.id, c.title, c.category, c.created_at,
         left(c.txt, 220) as excerpt,
         length(c.txt) > 220 as is_truncated,
         case when (select auth.uid()) is not null then p.username end as author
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

-- 2. Visitors can no longer read member_entries at all (only signed-in members, as before).
drop policy if exists "Public read member entries" on public.member_entries;
revoke all on public.member_entries from anon;

-- 3. Admin and internal functions: not callable by visitors.
revoke execute on function public.admin_revoke_member(uuid) from public, anon;
revoke execute on function public.admin_set_member_badge(uuid, text) from public, anon;
-- Still callable by signed-in users; both check is_parlor_admin() inside, as the forum page expects.

revoke execute on function public.is_parlor_admin() from public, anon;  -- policies and triggers run it as authenticated
-- Trigger / event-trigger functions are never called through the API.
revoke execute on function public.handle_new_parlor_user() from public, anon, authenticated;
revoke execute on function public.trigger_notify_parlor_comment() from public, anon, authenticated;
revoke execute on function public.parlor_profiles_guard_identity() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.member_entries_sync_text() from public, anon;
revoke execute on function public.parlor_profiles_guard_badge() from public, anon;

-- 4. Pin search_path on the two flagged functions.
alter function public.member_entries_sync_text() set search_path = public;
alter function public.parlor_profiles_guard_badge() set search_path = public;

-- 5. "The Parlor" table: unused by any page, function or bot, 0 rows. Keep it locked.
revoke all on public."The Parlor" from anon, authenticated;
create policy parlor_table_locked on public."The Parlor" for all using (false) with check (false);
