-- Ledger notifications: a member's own record of responses and hearts they have viewed or set aside.
-- Safe to re-run. Does not change comment, like, note, or ledger policies.
--
-- Apply this in the Supabase SQL editor when Talon approves publishing.
-- Do not apply it from the site workflow, and do not apply it to preview the pages.
--
-- What the member's own ledger lists, from rows members can already read:
--   * a comment on that member's corkboard note
--   * a reply to that member's corkboard comment
--   * a comment on that member's ledger piece (member_entries)
--   * a reply to that member's ledger comment
--   * a heart from someone else on that member's corkboard note (parlor_likes)
--   * a heart from someone else on that member's ledger piece (member_work_likes)
-- The member's own comments, replies, and hearts are left out.
--
-- parlor_likes: id uuid primary key, note_id bigint, user_id uuid, created_at timestamptz
-- member_work_likes: id uuid primary key, entry_id uuid, user_id uuid, created_at timestamptz
-- Both like tables also unique (target, user_id). Marks store the like or comment id as item_key.
--
-- This table stores only viewed_at and dismissed_at. A member can select,
-- insert, and update their own rows. They cannot read or change anyone else's.
-- Dismissal is a choice: the site writes dismissed_at only when the member
-- removes a notification. Opening the ledger does not dismiss anything.

create table if not exists public.member_notification_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null,
  item_key text not null,
  viewed_at timestamptz,
  dismissed_at timestamptz,
  primary key (user_id, source, item_key),
  constraint member_notification_marks_source
    check (source in ('parlor_comment', 'work_comment', 'parlor_like', 'work_like')),
  constraint member_notification_marks_item_key
    check (char_length(btrim(item_key)) between 1 and 80)
);

create index if not exists member_notification_marks_user_idx
  on public.member_notification_marks (user_id, dismissed_at);

alter table public.member_notification_marks enable row level security;

drop policy if exists member_notification_marks_self_read on public.member_notification_marks;
create policy member_notification_marks_self_read
  on public.member_notification_marks
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists member_notification_marks_self_insert on public.member_notification_marks;
create policy member_notification_marks_self_insert
  on public.member_notification_marks
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists member_notification_marks_self_update on public.member_notification_marks;
create policy member_notification_marks_self_update
  on public.member_notification_marks
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.member_notification_marks from public, anon;
grant select, insert, update on table public.member_notification_marks to authenticated;
revoke truncate, references, trigger, delete on table public.member_notification_marks from authenticated;

notify pgrst, 'reload schema';
