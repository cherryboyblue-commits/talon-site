-- Dec 29, 2026: visitors may read public Campfire Radio song threads.
-- Safe to re-run. Does not grant table SELECT to anon. Does not open
-- Member Ledgers, notifications, Prayer Requests, profiles, or mail.
--
-- Apply this in the Supabase SQL editor only after Talon approves publishing.
-- Do not apply it from the site workflow, and do not apply it to preview.
-- Rollback: supabase/migrations/20261229_parlor_public_song_threads.rollback.sql
--
-- What this file does:
--   * Adds is_public, radio_station, and radio_slug on parlor_notes.
--   * Fills radio_station / radio_slug from the existing [Radio: station/slug] tag.
--   * Marks a song thread public when the steward wrote it. Member threads stay
--     private unless the steward later marks them public.
--   * Prayer Requests can never be public.
--   * Only the steward may change is_public.
--   * Adds security-definer RPCs that return a redacted public song thread
--     (author name, note, date, comments, heart count). No user ids, emails,
--     photographs, or profile rows.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.parlor_notes
  add column if not exists is_public boolean not null default false;

alter table public.parlor_notes
  add column if not exists radio_station text;

alter table public.parlor_notes
  add column if not exists radio_slug text;

create index if not exists parlor_notes_public_song_idx
  on public.parlor_notes (radio_station, radio_slug)
  where is_public = true;

-- ---------------------------------------------------------------------------
-- Parse the Campfire Radio tag already stored in the note text
-- ---------------------------------------------------------------------------

create or replace function public.parlor_radio_parts(note_text text)
returns table (station text, slug text)
language sql
immutable
set search_path = public
as $$
  select
    lower((regexp_match(coalesce(note_text, ''), '\[Radio:\s*([a-z0-9_-]+)/([a-z0-9_-]+)', 'i'))[1]),
    lower((regexp_match(coalesce(note_text, ''), '\[Radio:\s*([a-z0-9_-]+)/([a-z0-9_-]+)', 'i'))[2]);
$$;

revoke all on function public.parlor_radio_parts(text) from public, anon, authenticated;

create or replace function public.parlor_note_is_steward(note_user uuid, note_author text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = note_user
      and lower(u.email) = 'mr_jones86@ymail.com'
  )
  or lower(btrim(coalesce(note_author, ''))) = 'talon86';
$$;

revoke all on function public.parlor_note_is_steward(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Keep radio columns, public default, and prayer lock in sync
-- ---------------------------------------------------------------------------

create or replace function public.parlor_notes_sync_song_thread()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parts record;
  steward boolean;
begin
  select * into parts from public.parlor_radio_parts(new.note);
  new.radio_station := parts.station;
  new.radio_slug := parts.slug;

  if lower(coalesce(new.category, 'general')) = 'prayer' then
    new.is_public := false;
    return new;
  end if;

  if new.radio_station is null or new.radio_slug is null then
    new.is_public := false;
    return new;
  end if;

  steward := public.parlor_note_is_steward(new.user_id, new.author);

  if tg_op = 'INSERT' then
    if steward then
      new.is_public := true;
    else
      new.is_public := false;
    end if;
  elsif tg_op = 'UPDATE' then
    -- SQL editor / migrations have no JWT. Members always do.
    if auth.uid() is not null
       and new.is_public is distinct from old.is_public
       and not public.is_parlor_admin() then
      raise exception 'Only the steward may open a song thread to visitors.';
    end if;
    if auth.uid() is not null
       and not steward
       and not public.is_parlor_admin() then
      new.is_public := coalesce(old.is_public, false);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists parlor_notes_sync_song_thread on public.parlor_notes;
create trigger parlor_notes_sync_song_thread
  before insert or update
  on public.parlor_notes
  for each row
  execute function public.parlor_notes_sync_song_thread();

revoke execute on function public.parlor_notes_sync_song_thread() from public, anon, authenticated;

-- The earlier mend guard still runs. This extra guard only locks is_public
-- and the derived radio columns for anyone who is not the steward.
create or replace function public.parlor_notes_guard_public_flag()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null
     and new.is_public is distinct from old.is_public
     and not public.is_parlor_admin() then
    raise exception 'Only the steward may open a song thread to visitors.';
  end if;
  return new;
end;
$$;

drop trigger if exists parlor_notes_guard_public_flag on public.parlor_notes;
create trigger parlor_notes_guard_public_flag
  before update
  on public.parlor_notes
  for each row
  execute function public.parlor_notes_guard_public_flag();

revoke execute on function public.parlor_notes_guard_public_flag() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Backfill existing rows. Member threads stay private.
-- Steward song threads become public. Prayer stays closed.
-- ---------------------------------------------------------------------------

update public.parlor_notes as n
   set radio_station = parts.station,
       radio_slug = parts.slug
  from public.parlor_notes as src
  cross join lateral public.parlor_radio_parts(src.note) as parts
 where n.id = src.id
   and (n.radio_station is distinct from parts.station
     or n.radio_slug is distinct from parts.slug);

update public.parlor_notes
   set is_public = false
 where is_public = true
   and (
     lower(coalesce(category, 'general')) = 'prayer'
     or radio_station is null
     or radio_slug is null
   );

update public.parlor_notes n
   set is_public = true
 where n.is_public = false
   and n.radio_station is not null
   and n.radio_slug is not null
   and lower(coalesce(n.category, 'general')) <> 'prayer'
   and public.parlor_note_is_steward(n.user_id, n.author);

-- ---------------------------------------------------------------------------
-- Steward switch: open or close one song thread to visitors
-- ---------------------------------------------------------------------------

create or replace function public.parlor_set_song_thread_public(p_note_id uuid, p_public boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  next_public boolean;
begin
  if not public.is_parlor_admin() then
    raise exception 'Only the steward may open a song thread to visitors.';
  end if;
  update public.parlor_notes
     set is_public = coalesce(p_public, false)
   where id = p_note_id
     and radio_station is not null
     and radio_slug is not null
     and lower(coalesce(category, 'general')) <> 'prayer'
  returning is_public into next_public;
  if next_public is null then
    raise exception 'That note is not a song thread that can be opened.';
  end if;
  return next_public;
end;
$$;

revoke all on function public.parlor_set_song_thread_public(uuid, boolean) from public, anon;
grant execute on function public.parlor_set_song_thread_public(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Redacted public read. Anon never receives table grants.
-- ---------------------------------------------------------------------------

create or replace function public.parlor_public_song_thread(p_station text, p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  station text := lower(btrim(coalesce(p_station, '')));
  slug text := lower(btrim(coalesce(p_slug, '')));
  payload jsonb;
begin
  if station = '' or slug = '' or station !~ '^[a-z0-9_-]+$' or slug !~ '^[a-z0-9_-]+$' then
    return jsonb_build_object('station', station, 'slug', slug, 'notes', '[]'::jsonb);
  end if;

  select jsonb_build_object(
    'station', station,
    'slug', slug,
    'notes', coalesce(jsonb_agg(note_row order by pinned desc, created_at desc), '[]'::jsonb)
  )
    into payload
  from (
    select
      n.is_pinned as pinned,
      n.created_at,
      jsonb_build_object(
        'id', n.id,
        'author', n.author,
        'note', n.note,
        'created_at', n.created_at,
        'category', n.category,
        'is_pinned', n.is_pinned,
        'is_public', true,
        'radio_station', n.radio_station,
        'radio_slug', n.radio_slug,
        'like_count', (
          select count(*)::int from public.parlor_likes l where l.note_id = n.id
        ),
        'comments', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', c.id,
              'author', c.author,
              'comment', c.comment,
              'created_at', c.created_at,
              'parent_id', to_jsonb(c) -> 'parent_id'
            )
            order by c.created_at
          )
          from public.parlor_comments c
          where c.note_id = n.id
        ), '[]'::jsonb)
      ) as note_row
    from public.parlor_notes n
    where n.is_public = true
      and n.radio_station = station
      and n.radio_slug = slug
      and lower(coalesce(n.category, 'general')) <> 'prayer'
  ) packed;

  return coalesce(payload, jsonb_build_object('station', station, 'slug', slug, 'notes', '[]'::jsonb));
end;
$$;

revoke all on function public.parlor_public_song_thread(text, text) from public;
grant execute on function public.parlor_public_song_thread(text, text) to anon, authenticated;

create or replace function public.parlor_public_song_thread_exists(p_station text, p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.parlor_notes n
    where n.is_public = true
      and n.radio_station = lower(btrim(coalesce(p_station, '')))
      and n.radio_slug = lower(btrim(coalesce(p_slug, '')))
      and lower(coalesce(n.category, 'general')) <> 'prayer'
  );
$$;

revoke all on function public.parlor_public_song_thread_exists(text, text) from public;
grant execute on function public.parlor_public_song_thread_exists(text, text) to anon, authenticated;

-- Table grants stay closed to visitors. Member policies are unchanged.
revoke all on public.parlor_notes, public.parlor_comments, public.parlor_likes, public.parlor_profiles from anon;
revoke all on public.member_entries, public.member_work_comments, public.member_work_likes from anon;

notify pgrst, 'reload schema';
