-- Rollback for 20261229b_parlor_welcome_thread.sql
-- Removes only the welcome thread this migration inserts.
-- Leaves every other corkboard note in place.
-- Live types: parlor_notes.id bigint, parlor_comments.note_id bigint,
-- parlor_likes.note_id bigint.

delete from public.parlor_comments
 where note_id in (
   select id
     from public.parlor_notes
    where note like 'Pull Up a Chair%'
      and note like '%What song brought you here, and where are you listening from?%'
 );

delete from public.parlor_likes
 where note_id in (
   select id
     from public.parlor_notes
    where note like 'Pull Up a Chair%'
      and note like '%What song brought you here, and where are you listening from?%'
 );

delete from public.parlor_notes
 where note like 'Pull Up a Chair%'
   and note like '%What song brought you here, and where are you listening from?%';

notify pgrst, 'reload schema';
