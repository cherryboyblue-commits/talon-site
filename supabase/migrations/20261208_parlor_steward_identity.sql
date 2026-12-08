-- Apply this once in the Supabase SQL editor, before publishing the site change.
-- Safe to re-run after any duplicate usernames are resolved.
-- Do not re-run the older Taloncherry-site/*.sql scripts afterward.
-- Steps and the Edge Function deploy are in supabase/PARLOR_APPLY.md.

-- Steward powers: the house email, or an app_metadata role set below.
-- A username is not enough.
create or replace function public.is_parlor_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'mr_jones86@ymail.com'
    or lower(coalesce(auth.email(), '')) = 'mr_jones86@ymail.com'
    or lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')) in ('steward', 'admin'),
    false
  );
$$;

update auth.users
   set raw_app_meta_data =
     coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'steward')
 where lower(email) = 'mr_jones86@ymail.com'
   and coalesce(raw_app_meta_data ->> 'role', '') is distinct from 'steward';

-- The badge word "steward" belongs to that account, not to the name Talon86.
update public.parlor_profiles p
   set badge = null
 where lower(btrim(coalesce(p.badge, ''))) = 'steward'
   and lower(p.username) = 'talon86'
   and not exists (
     select 1
     from auth.users u
     where u.id = p.user_id
       and lower(u.email) = 'mr_jones86@ymail.com'
   );

update public.parlor_profiles p
   set badge = 'steward'
  from auth.users u
 where p.user_id = u.id
   and lower(u.email) = 'mr_jones86@ymail.com'
   and (p.badge is null or btrim(p.badge) = '');

create or replace function public.admin_revoke_member(target_user uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_parlor_admin() then
    raise exception 'not authorized';
  end if;
  if target_user is null or target_user = auth.uid() then
    raise exception 'cannot revoke this member';
  end if;

  if exists (
    select 1
    from auth.users
    where id = target_user
      and lower(email) = 'mr_jones86@ymail.com'
  ) then
    raise exception 'cannot revoke the steward';
  end if;

  update public.parlor_profiles
     set revoked = true
   where user_id = target_user;

  delete from public.parlor_notes where user_id = target_user;

  begin
    delete from auth.users where id = target_user;
  exception
    when others then
      null;
  end;
end;
$$;

-- Members can still update a likeness. They cannot rename themselves,
-- clear a revoke, or take the reserved parlor name.
create or replace function public.parlor_profiles_guard_identity()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  steward uuid;
begin
  select id into steward
  from auth.users
  where lower(email) = 'mr_jones86@ymail.com'
  limit 1;

  if tg_op = 'UPDATE' and not public.is_parlor_admin() then
    new.username := old.username;
    new.revoked := old.revoked;
  end if;

  if lower(btrim(coalesce(new.username, ''))) = 'talon86'
     and (steward is null or new.user_id is distinct from steward) then
    if tg_op = 'INSERT' then
      raise exception 'username reserved';
    elsif lower(btrim(coalesce(old.username, ''))) is distinct from 'talon86' then
      raise exception 'username reserved';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists parlor_profiles_guard_identity on public.parlor_profiles;
create trigger parlor_profiles_guard_identity
  before insert or update on public.parlor_profiles
  for each row execute function public.parlor_profiles_guard_identity();

do $$
declare
  dup_count int;
begin
  select count(*) into dup_count
  from (
    select lower(username)
    from public.parlor_profiles
    group by lower(username)
    having count(*) > 1
  ) d;
  if dup_count > 0 then
    raise exception
      'parlor_profiles has % duplicated username(s), ignoring case. Rename the extra rows, then run this script again.',
      dup_count;
  end if;
end $$;

create unique index if not exists parlor_profiles_username_lower_idx
  on public.parlor_profiles (lower(username));

-- Comment mail: send only the new row's id, plus the vault secret.
-- Create notify_parlor_secret in Vault before this, or mail is skipped.
create or replace function public.trigger_notify_parlor_comment()
returns trigger
language plpgsql
security definer
set search_path = public, net, extensions
as $$
declare
  publishable_key text := 'sb_publishable_a-Xtbm1_TmEYyVkY-bAekA_njjJU_3o';
  notify_secret text;
begin
  select decrypted_secret into notify_secret
  from vault.decrypted_secrets
  where name = 'notify_parlor_secret'
  limit 1;

  if notify_secret is null or btrim(notify_secret) = '' then
    raise warning 'notify_parlor_secret is not in vault; comment mail was not sent';
    return NEW;
  end if;

  perform net.http_post(
    url := 'https://atnrcraidpsocwhypabq.supabase.co/functions/v1/notify-parlor-comment',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', publishable_key,
      'Authorization', 'Bearer ' || publishable_key,
      'x-notify-secret', btrim(notify_secret)
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'parlor_comments',
      'schema', 'public',
      'record', jsonb_build_object('id', NEW.id)
    )
  );
  return NEW;
end;
$$;
