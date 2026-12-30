-- Dec 29, 2026: allow Essays on the member ledger.
-- Safe to re-run. Does not change RLS policies or any other column.
--
-- Apply this in the Supabase SQL editor when Talon approves publishing.
-- Do not apply it from the site workflow, and do not apply it to preview the pages.
--
-- What this file does:
--   * Extends member_entries_category_check so category may also be
--     essays or essay (case and surrounding space ignored, same as the
--     other drawers).
--   * Leaves memories, dreams, poetry, and stories values unchanged.
--
-- Until this file is applied, the ledger can show the Essays drawer, but
-- saving an essay is refused by the old check. The page reports that
-- clearly and does not file the piece under Memories.

alter table public.member_entries drop constraint if exists member_entries_category_check;
alter table public.member_entries
  add constraint member_entries_category_check
  check (
    lower(btrim(category)) in (
      'memories', 'memory',
      'dreams', 'dream',
      'poetry', 'lyrics', 'poetry_lyrics', 'poetry-lyrics',
      'stories', 'story', 'short_stories', 'short-stories',
      'essays', 'essay'
    )
  );

notify pgrst, 'reload schema';
