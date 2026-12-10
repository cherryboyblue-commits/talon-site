
-- 1. parlor-media bucket
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']
where id = 'parlor-media';
drop policy if exists "Authenticated members can upload parlor media" on storage.objects;
drop policy if exists "parlor_media_public_read" on storage.objects;
drop policy if exists "Public can view parlor media" on storage.objects;
create policy parlor_media_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'parlor-media' and split_part(name, '/', 1) = (select auth.uid())::text);
drop policy if exists "parlor_media_member_write" on storage.objects;
create policy parlor_media_member_write on storage.objects for insert to authenticated
  with check (bucket_id = 'parlor-media' and split_part(name, '/', 1) = (select auth.uid())::text);
drop policy if exists "parlor_media_member_update" on storage.objects;
create policy parlor_media_member_update on storage.objects for update to authenticated
  using (bucket_id = 'parlor-media' and split_part(name, '/', 1) = (select auth.uid())::text)
  with check (bucket_id = 'parlor-media' and split_part(name, '/', 1) = (select auth.uid())::text);
drop policy if exists "Users can modify their own parlor media" on storage.objects;
create policy "Users can modify their own parlor media" on storage.objects for delete to authenticated
  using (bucket_id = 'parlor-media' and (select auth.uid()) = owner);

-- 2. grants
revoke all on public.parlor_notes, public.parlor_profiles, public.parlor_comments, public.parlor_likes,
  public.member_work_comments, public.member_work_likes from anon;
revoke truncate, references, trigger on public.parlor_notes, public.parlor_profiles, public.parlor_comments,
  public.parlor_likes, public.member_work_comments, public.member_work_likes, public.member_entries from authenticated;

-- 4. RLS: same rules, auth calls evaluated once per query; overlapping permissive policies merged
drop policy if exists "Users manage own entries" on public.member_entries;
drop policy if exists member_entries_self_delete on public.member_entries;
create policy member_entries_self_delete on public.member_entries for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists member_entries_self_insert on public.member_entries;
create policy member_entries_self_insert on public.member_entries for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists member_entries_self_update on public.member_entries;
create policy member_entries_self_update on public.member_entries for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists member_work_comments_delete on public.member_work_comments;
create policy member_work_comments_delete on public.member_work_comments for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists member_work_comments_insert on public.member_work_comments;
create policy member_work_comments_insert on public.member_work_comments for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists member_work_likes_delete on public.member_work_likes;
create policy member_work_likes_delete on public.member_work_likes for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists member_work_likes_insert on public.member_work_likes;
create policy member_work_likes_insert on public.member_work_likes for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists parlor_comments_insert on public.parlor_comments;
create policy parlor_comments_insert on public.parlor_comments for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists parlor_likes_delete on public.parlor_likes;
create policy parlor_likes_delete on public.parlor_likes for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists parlor_likes_insert on public.parlor_likes;
create policy parlor_likes_insert on public.parlor_likes for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Allow admin to delete notes" on public.parlor_notes;
create policy "Allow admin to delete notes" on public.parlor_notes for delete to authenticated using (((select auth.jwt()) ->> 'email') = 'mr_jones86@ymail.com');
-- the two INSERT policies were OR'd: (uid = user_id) OR (uid = user_id AND not revoked) == (uid = user_id)
drop policy if exists "Allow authenticated users to insert their own notes" on public.parlor_notes;
drop policy if exists parlor_notes_member_post on public.parlor_notes;
create policy parlor_notes_member_post on public.parlor_notes for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists parlor_notes_admin_update on public.parlor_notes;
create policy parlor_notes_admin_update on public.parlor_notes for update to authenticated using ((select public.is_parlor_admin())) with check ((select public.is_parlor_admin()));

-- admin_read was redundant with member_read (true)
drop policy if exists parlor_profiles_admin_read on public.parlor_profiles;
drop policy if exists parlor_profiles_admin_update on public.parlor_profiles;
drop policy if exists parlor_profiles_self_update on public.parlor_profiles;
create policy parlor_profiles_update on public.parlor_profiles for update to authenticated
  using ((select public.is_parlor_admin()) or (select auth.uid()) = user_id)
  with check ((select public.is_parlor_admin()) or (select auth.uid()) = user_id);
drop policy if exists parlor_profiles_self_insert on public.parlor_profiles;
create policy parlor_profiles_self_insert on public.parlor_profiles for insert to authenticated with check ((select auth.uid()) = user_id);

-- FK indexes
create index if not exists parlor_notes_user_id_idx on public.parlor_notes (user_id);
create index if not exists parlor_likes_user_id_idx on public.parlor_likes (user_id);
create index if not exists parlor_comments_note_id_idx on public.parlor_comments (note_id);
create index if not exists parlor_comments_user_id_idx on public.parlor_comments (user_id);
create index if not exists member_work_comments_user_id_idx on public.member_work_comments (user_id);
create index if not exists member_work_likes_user_id_idx on public.member_work_likes (user_id);

-- 5. unused empty table
do $$ begin
  if (select count(*) from public."The Parlor") = 0 then
    drop table public."The Parlor";
  end if;
end $$;
