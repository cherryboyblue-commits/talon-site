-- Rollback for 20261229_parlor_public_song_threads.sql
-- Restores the previous members-only corkboard read path.
-- Does not delete notes, comments, or likes.

drop function if exists public.parlor_public_song_thread_exists(text, text);
drop function if exists public.parlor_public_song_thread(text, text);
drop function if exists public.parlor_set_song_thread_public(bigint, boolean);
drop function if exists public.parlor_set_song_thread_public(uuid, boolean);

drop trigger if exists parlor_notes_guard_public_flag on public.parlor_notes;
drop function if exists public.parlor_notes_guard_public_flag();

drop trigger if exists parlor_notes_sync_song_thread on public.parlor_notes;
drop function if exists public.parlor_notes_sync_song_thread();

drop function if exists public.parlor_user_is_steward(uuid);
drop function if exists public.parlor_note_is_steward(uuid, text);
drop function if exists public.parlor_radio_parts(text);

drop index if exists public.parlor_notes_public_song_idx;

alter table public.parlor_notes drop column if exists radio_slug;
alter table public.parlor_notes drop column if exists radio_station;
alter table public.parlor_notes drop column if exists is_public;

-- Restore the table-level insert/update members had before this migration.
grant insert, update on public.parlor_notes to authenticated;

revoke all on public.parlor_notes, public.parlor_comments, public.parlor_likes, public.parlor_profiles from anon;

notify pgrst, 'reload schema';
