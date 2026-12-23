-- Dec 23, 2026: member corkboard/comment mending, 600-character comments.
-- Safe to re-run. Does not loosen read policies or grant the service role.
--
-- Apply this in the Supabase SQL editor when Talon approves publishing.
-- Do not apply it from the site workflow, and do not apply it to preview the pages.
--
-- What this file does:
--   * Raises parlor_comments and member_work_comments from 280 to 600 characters.
--   * Lets a signed-in member update their own corkboard note for 10 minutes
--     after posting (note text, drawer, photograph). Pinning stays steward-only.
--   * Lets a signed-in member take down their own corkboard note.
--   * Lets a signed-in member update their own corkboard comment or ledger
--     encouragement for 10 minutes after posting.
--   * Adds the missing parlor_comments DELETE policy so a member can take
--     down their own corkboard comment, and the steward can take down any.
--     Production currently has SELECT and INSERT policies only.
--   * Ledger encouragement delete for the author already exists and stays.
--   * Triggers keep identity columns still: user_id, author, created_at,
--     note_id / entry_id, parent_id, is_pinned (unless the steward), and
--     legacy user_name / message columns when those columns exist.

-- ---------------------------------------------------------------------------
-- Comment length: 280 → 600
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.parlor_comments') is not null then
    alter table public.parlor_comments drop constraint if exists parlor_comments_comment_len;
    alter table public.parlor_comments
      add constraint parlor_comments_comment_len
      check (char_length(comment) between 1 and 600);
  end if;
  if to_regclass('public.member_work_comments') is not null then
    alter table public.member_work_comments drop constraint if exists member_work_comments_len;
    alter table public.member_work_comments
      add constraint member_work_comments_len
      check (char_length(comment) between 1 and 600);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant update, delete on table public.parlor_comments to authenticated;
grant update on table public.member_work_comments to authenticated;
grant update, delete on table public.parlor_notes to authenticated;

-- ---------------------------------------------------------------------------
-- parlor_notes: own mend (10 minutes) and own take-down
-- ---------------------------------------------------------------------------

drop policy if exists parlor_notes_self_update on public.parlor_notes;
create policy parlor_notes_self_update
  on public.parlor_notes
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and created_at > (now() - interval '10 minutes')
  )
  with check ((select auth.uid()) = user_id);

drop policy if exists parlor_notes_self_delete on public.parlor_notes;
create policy parlor_notes_self_delete
  on public.parlor_notes
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.parlor_notes_guard_member_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'A note cannot change hands.';
  end if;
  if new.author is distinct from old.author then
    raise exception 'A note cannot change its author.';
  end if;
  if (to_jsonb(new) ? 'user_name')
     and (to_jsonb(new)->>'user_name') is distinct from (to_jsonb(old)->>'user_name') then
    raise exception 'A note cannot change its author.';
  end if;
  if (to_jsonb(new) ? 'message')
     and (to_jsonb(new)->>'message') is distinct from (to_jsonb(old)->>'message') then
    raise exception 'A note cannot change a locked message field.';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'A note cannot change its date.';
  end if;
  if new.is_pinned is distinct from old.is_pinned and not public.is_parlor_admin() then
    raise exception 'Only the steward may hold a note to the top.';
  end if;
  if not public.is_parlor_admin() then
    if old.created_at <= (now() - interval '10 minutes') then
      raise exception 'That note can no longer be mended.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists parlor_notes_guard_member_update on public.parlor_notes;
create trigger parlor_notes_guard_member_update
  before update
  on public.parlor_notes
  for each row
  execute function public.parlor_notes_guard_member_update();

revoke execute on function public.parlor_notes_guard_member_update() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- parlor_comments: own mend for 10 minutes, and take-down
-- ---------------------------------------------------------------------------

drop policy if exists parlor_comments_member_delete on public.parlor_comments;
drop policy if exists parlor_comments_self_delete on public.parlor_comments;
create policy parlor_comments_member_delete
  on public.parlor_comments
  for delete
  to authenticated
  using (auth.uid() = user_id or public.is_parlor_admin());

drop policy if exists parlor_comments_self_update on public.parlor_comments;
create policy parlor_comments_self_update
  on public.parlor_comments
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and created_at > (now() - interval '10 minutes')
  )
  with check ((select auth.uid()) = user_id);

create or replace function public.parlor_comments_guard_member_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'A comment cannot change hands.';
  end if;
  if new.author is distinct from old.author then
    raise exception 'A comment cannot change its author.';
  end if;
  if new.note_id is distinct from old.note_id then
    raise exception 'A comment cannot move to another note.';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'A comment cannot change its date.';
  end if;
  if (to_jsonb(new) ? 'parent_id')
     and (to_jsonb(new)->>'parent_id') is distinct from (to_jsonb(old)->>'parent_id') then
    raise exception 'A comment cannot change what it answers.';
  end if;
  if old.created_at <= (now() - interval '10 minutes') then
    raise exception 'That comment can no longer be mended.';
  end if;
  return new;
end;
$$;

drop trigger if exists parlor_comments_guard_member_update on public.parlor_comments;
create trigger parlor_comments_guard_member_update
  before update
  on public.parlor_comments
  for each row
  execute function public.parlor_comments_guard_member_update();

revoke execute on function public.parlor_comments_guard_member_update() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- member_work_comments: own mend for 10 minutes
-- ---------------------------------------------------------------------------

drop policy if exists member_work_comments_self_update on public.member_work_comments;
create policy member_work_comments_self_update
  on public.member_work_comments
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and created_at > (now() - interval '10 minutes')
  )
  with check ((select auth.uid()) = user_id);

create or replace function public.member_work_comments_guard_member_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'A word cannot change hands.';
  end if;
  if new.author is distinct from old.author then
    raise exception 'A word cannot change its author.';
  end if;
  if new.entry_id is distinct from old.entry_id then
    raise exception 'A word cannot move to another page.';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'A word cannot change its date.';
  end if;
  if (to_jsonb(new) ? 'parent_id')
     and (to_jsonb(new)->>'parent_id') is distinct from (to_jsonb(old)->>'parent_id') then
    raise exception 'A word cannot change what it answers.';
  end if;
  if old.created_at <= (now() - interval '10 minutes') then
    raise exception 'That word can no longer be mended.';
  end if;
  return new;
end;
$$;

drop trigger if exists member_work_comments_guard_member_update on public.member_work_comments;
create trigger member_work_comments_guard_member_update
  before update
  on public.member_work_comments
  for each row
  execute function public.member_work_comments_guard_member_update();

revoke execute on function public.member_work_comments_guard_member_update() from public, anon, authenticated;

notify pgrst, 'reload schema';
