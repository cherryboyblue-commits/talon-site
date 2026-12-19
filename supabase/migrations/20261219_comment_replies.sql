-- Comment replies on parlor notes and ledger pieces.
-- Safe to re-run. Does not change existing comment or like rows.
-- Existing comments keep parent_id null and stay top-level.
--
-- Apply this in the Supabase SQL editor when Talon approves publishing.
-- Do not apply it from the site workflow.
--
-- Heart lists need no schema change: parlor_likes and member_work_likes
-- already store user_id, and members can already read those rows and
-- parlor_profiles.
--
-- Comment mail: after this column exists, redeploy notify-parlor-comment
-- (do not deploy it as part of this pull request). Until that function
-- is redeployed, a reply still emails the note author, as today.
-- After redeploy:
--   * a top-level comment still emails the note author
--   * a reply emails the person whose comment was answered
--   * if that person is also the note author, they get one email
--   * if the note author is someone else, they still get the existing
--     "reply on your note" mail, unless they wrote the reply
--   * the person who just wrote the reply is never emailed
-- Ledger encouragement has no comment email today; this migration does
-- not add one.

-- ---------------------------------------------------------------------------
-- parlor_comments.parent_id
-- ---------------------------------------------------------------------------

do $$
declare
  id_type text;
  parent_type text;
begin
  if to_regclass('public.parlor_comments') is null then
    raise notice 'parlor_comments is missing; skip parent_id';
    return;
  end if;

  select c.data_type into id_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'parlor_comments'
    and c.column_name = 'id';

  if id_type is null then
    raise notice 'parlor_comments.id is missing; skip parent_id';
    return;
  end if;

  select c.data_type into parent_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'parlor_comments'
    and c.column_name = 'parent_id';

  if parent_type is null then
    if id_type = 'uuid' then
      execute 'alter table public.parlor_comments add column parent_id uuid';
    elsif id_type in ('bigint', 'integer', 'smallint') then
      execute 'alter table public.parlor_comments add column parent_id bigint';
    else
      execute format('alter table public.parlor_comments add column parent_id %s', id_type);
    end if;
  end if;
end $$;

do $$
begin
  if to_regclass('public.parlor_comments') is null then
    return;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'parlor_comments'
      and column_name = 'parent_id'
  ) then
    return;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'parlor_comments_parent_id_fkey'
      and conrelid = 'public.parlor_comments'::regclass
  ) then
    alter table public.parlor_comments
      add constraint parlor_comments_parent_id_fkey
      foreign key (parent_id) references public.parlor_comments (id)
      on delete set null;
  end if;
end $$;

create index if not exists parlor_comments_parent_id_idx
  on public.parlor_comments (parent_id, created_at);

create or replace function public.parlor_comments_parent_same_note()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  parent_note text;
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.id is not null and new.parent_id::text = new.id::text then
    raise exception 'A reply cannot answer itself.';
  end if;
  select note_id::text into parent_note
  from public.parlor_comments
  where id = new.parent_id;
  if parent_note is null then
    raise exception 'That comment is gone.';
  end if;
  if parent_note is distinct from new.note_id::text then
    raise exception 'A reply must stay on the same note.';
  end if;
  return new;
end;
$$;

drop trigger if exists parlor_comments_parent_same_note on public.parlor_comments;
create trigger parlor_comments_parent_same_note
  before insert or update of parent_id, note_id
  on public.parlor_comments
  for each row
  execute function public.parlor_comments_parent_same_note();

revoke execute on function public.parlor_comments_parent_same_note() from public, anon, authenticated;

-- RLS stays the existing comment rules: members read, insert as themselves, delete own or steward.
alter table public.parlor_comments enable row level security;

drop policy if exists "parlor_comments_member_read" on public.parlor_comments;
create policy "parlor_comments_member_read"
  on public.parlor_comments
  for select
  to authenticated
  using (true);

drop policy if exists "parlor_comments_member_insert" on public.parlor_comments;
drop policy if exists parlor_comments_insert on public.parlor_comments;
create policy parlor_comments_insert
  on public.parlor_comments
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "parlor_comments_member_delete" on public.parlor_comments;
create policy "parlor_comments_member_delete"
  on public.parlor_comments
  for delete
  to authenticated
  using ((select auth.uid()) = user_id or public.is_parlor_admin());

grant select, insert, delete on table public.parlor_comments to authenticated;
revoke all on table public.parlor_comments from anon;

-- ---------------------------------------------------------------------------
-- member_work_comments.parent_id
-- ---------------------------------------------------------------------------

do $$
declare
  id_type text;
  parent_type text;
begin
  if to_regclass('public.member_work_comments') is null then
    raise notice 'member_work_comments is missing; skip parent_id';
    return;
  end if;

  select c.data_type into id_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'member_work_comments'
    and c.column_name = 'id';

  if id_type is null then
    raise notice 'member_work_comments.id is missing; skip parent_id';
    return;
  end if;

  select c.data_type into parent_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'member_work_comments'
    and c.column_name = 'parent_id';

  if parent_type is null then
    if id_type = 'uuid' then
      execute 'alter table public.member_work_comments add column parent_id uuid';
    elsif id_type in ('bigint', 'integer', 'smallint') then
      execute 'alter table public.member_work_comments add column parent_id bigint';
    else
      execute format('alter table public.member_work_comments add column parent_id %s', id_type);
    end if;
  end if;
end $$;

do $$
begin
  if to_regclass('public.member_work_comments') is null then
    return;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'member_work_comments'
      and column_name = 'parent_id'
  ) then
    return;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'member_work_comments_parent_id_fkey'
      and conrelid = 'public.member_work_comments'::regclass
  ) then
    alter table public.member_work_comments
      add constraint member_work_comments_parent_id_fkey
      foreign key (parent_id) references public.member_work_comments (id)
      on delete set null;
  end if;
end $$;

create index if not exists member_work_comments_parent_id_idx
  on public.member_work_comments (parent_id, created_at);

create or replace function public.member_work_comments_parent_same_entry()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  parent_entry text;
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.id is not null and new.parent_id::text = new.id::text then
    raise exception 'A reply cannot answer itself.';
  end if;
  select entry_id::text into parent_entry
  from public.member_work_comments
  where id = new.parent_id;
  if parent_entry is null then
    raise exception 'That comment is gone.';
  end if;
  if parent_entry is distinct from new.entry_id::text then
    raise exception 'A reply must stay on the same piece.';
  end if;
  return new;
end;
$$;

drop trigger if exists member_work_comments_parent_same_entry on public.member_work_comments;
create trigger member_work_comments_parent_same_entry
  before insert or update of parent_id, entry_id
  on public.member_work_comments
  for each row
  execute function public.member_work_comments_parent_same_entry();

revoke execute on function public.member_work_comments_parent_same_entry() from public, anon, authenticated;

alter table public.member_work_comments enable row level security;

drop policy if exists "member_work_comments_read" on public.member_work_comments;
create policy "member_work_comments_read"
  on public.member_work_comments
  for select
  to authenticated
  using (true);

drop policy if exists "member_work_comments_insert" on public.member_work_comments;
create policy member_work_comments_insert
  on public.member_work_comments
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "member_work_comments_delete" on public.member_work_comments;
create policy member_work_comments_delete
  on public.member_work_comments
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, delete on table public.member_work_comments to authenticated;
revoke all on table public.member_work_comments from anon;

notify pgrst, 'reload schema';
