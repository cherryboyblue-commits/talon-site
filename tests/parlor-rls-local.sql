-- Local-only fixture. Never run this against the live project.
create extension if not exists pgcrypto;

do $$ begin
  create role anon nologin;
exception when duplicate_object then null;
end $$;
do $$ begin
  create role authenticated nologin;
exception when duplicate_object then null;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

create or replace function auth.email()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'email', '');
$$;

create table if not exists public.parlor_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  author text not null,
  note text not null,
  created_at timestamptz not null default now(),
  image_url text,
  category text default 'general',
  is_pinned boolean default false
);

create table if not exists public.parlor_comments (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.parlor_notes(id) on delete cascade,
  user_id uuid not null,
  author text not null,
  comment text not null,
  created_at timestamptz not null default now(),
  parent_id uuid
);

create table if not exists public.parlor_likes (
  note_id uuid not null,
  user_id uuid not null,
  primary key (note_id, user_id)
);

create table if not exists public.parlor_profiles (
  user_id uuid primary key,
  username text,
  avatar_url text
);

create table if not exists public.member_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  title text,
  body text
);

create table if not exists public.member_work_comments (id uuid primary key default gen_random_uuid());
create table if not exists public.member_work_likes (id uuid primary key default gen_random_uuid());

create or replace function public.is_parlor_admin()
returns boolean
language sql
stable
as $$
  select coalesce(
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'mr_jones86@ymail.com'
    or lower(coalesce(auth.email(), '')) = 'mr_jones86@ymail.com',
    false
  );
$$;

alter table public.parlor_notes enable row level security;
alter table public.parlor_comments enable row level security;
alter table public.parlor_likes enable row level security;
alter table public.parlor_profiles enable row level security;
alter table public.member_entries enable row level security;

revoke all on public.parlor_notes, public.parlor_comments, public.parlor_likes, public.parlor_profiles, public.member_entries from anon, public;
grant select, insert, update, delete on public.parlor_notes, public.parlor_comments, public.parlor_likes, public.parlor_profiles to authenticated;
grant select on public.member_entries to authenticated;

drop policy if exists parlor_notes_member_read on public.parlor_notes;
create policy parlor_notes_member_read on public.parlor_notes for select to authenticated using (true);
drop policy if exists parlor_comments_member_read on public.parlor_comments;
create policy parlor_comments_member_read on public.parlor_comments for select to authenticated using (true);
drop policy if exists parlor_likes_member_read on public.parlor_likes;
create policy parlor_likes_member_read on public.parlor_likes for select to authenticated using (true);
drop policy if exists parlor_profiles_member_read on public.parlor_profiles;
create policy parlor_profiles_member_read on public.parlor_profiles for select to authenticated using (true);
drop policy if exists member_entries_member_read on public.member_entries;
create policy member_entries_member_read on public.member_entries for select to authenticated using (true);
