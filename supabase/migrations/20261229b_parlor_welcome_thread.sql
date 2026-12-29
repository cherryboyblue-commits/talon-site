-- Dec 29, 2026: pinned "Pull Up a Chair" welcome thread.
-- Safe to re-run. Inserts at most one welcome note, and only when the
-- steward account already exists. Does not make the thread public.
-- Steward identity is the account id, never the author text.
--
-- Apply this in the Supabase SQL editor only after Talon approves publishing.
-- Do not apply it from the site workflow, and do not apply it to preview.
-- Rollback: supabase/migrations/20261229b_parlor_welcome_thread.rollback.sql

do $$
declare
  steward_id uuid;
  welcome_text text :=
    'Pull Up a Chair' || chr(10) || chr(10) ||
    'What song brought you here, and where are you listening from?';
begin
  if to_regclass('public.parlor_notes') is null then
    raise notice 'parlor_notes is missing; skip welcome thread';
    return;
  end if;

  select u.id into steward_id
    from auth.users u
   where lower(u.email) = 'mr_jones86@ymail.com'
      or lower(coalesce(u.raw_app_meta_data ->> 'role', '')) in ('steward', 'admin')
   order by case when lower(u.email) = 'mr_jones86@ymail.com' then 0 else 1 end
   limit 1;

  if steward_id is null then
    raise notice 'steward account is missing; skip welcome thread';
    return;
  end if;

  if exists (
    select 1
    from public.parlor_notes
    where note like 'Pull Up a Chair%'
       or note like '%What song brought you here, and where are you listening from?%'
  ) then
    update public.parlor_notes
       set is_pinned = true
     where note like 'Pull Up a Chair%'
       and coalesce(is_pinned, false) = false
       and user_id = steward_id;
    return;
  end if;

  insert into public.parlor_notes (user_id, author, note, category, is_pinned)
  values (steward_id, 'Talon86', welcome_text, 'general', true);
end $$;

notify pgrst, 'reload schema';
