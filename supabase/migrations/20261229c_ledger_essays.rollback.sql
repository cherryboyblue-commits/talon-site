-- Rollback for 20261229c_ledger_essays.sql
-- Restores the previous member_entries category check (memories, dreams,
-- poetry, stories). Does not change RLS policies or any other column.
-- Does not delete ledger pages.
--
-- If any row is still filed as essays or essay, this file stops and leaves
-- the Essays check in place so those pages are not stranded.

do $$
begin
  if exists (
    select 1
      from public.member_entries
     where lower(btrim(category)) in ('essays', 'essay')
  ) then
    raise exception 'Cannot roll back Essays while essay pages are still in member_entries.';
  end if;

  alter table public.member_entries drop constraint if exists member_entries_category_check;
  alter table public.member_entries
    add constraint member_entries_category_check
    check (
      lower(btrim(category)) in (
        'memories', 'memory',
        'dreams', 'dream',
        'poetry', 'lyrics', 'poetry_lyrics', 'poetry-lyrics',
        'stories', 'story', 'short_stories', 'short-stories'
      )
    );
end $$;

notify pgrst, 'reload schema';
