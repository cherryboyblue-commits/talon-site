-- Dec 10, 2026: opt-in weekly digest, welcome letter, and their plumbing.
-- Additive only. No existing table, policy, or grant is loosened.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- One row per member who has a mail preference or has been welcomed.
create table if not exists public.parlor_email_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  weekly_digest boolean not null default false,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  welcome_sent_at timestamptz,
  last_digest_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists parlor_email_prefs_digest_idx
  on public.parlor_email_prefs (last_digest_at) where weekly_digest;

alter table public.parlor_email_prefs enable row level security;

-- Members may read their own row and change only the digest switch.
revoke all on public.parlor_email_prefs from anon, authenticated;
grant select (user_id, weekly_digest, updated_at) on public.parlor_email_prefs to authenticated;
grant insert (user_id, weekly_digest, updated_at) on public.parlor_email_prefs to authenticated;
grant update (weekly_digest, updated_at) on public.parlor_email_prefs to authenticated;

create policy parlor_email_prefs_self_read on public.parlor_email_prefs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy parlor_email_prefs_self_insert on public.parlor_email_prefs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy parlor_email_prefs_self_update on public.parlor_email_prefs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Shared helper: POST to one of the Parlor mail functions with the Vault secret.
create or replace function private.parlor_mail_post(fn text, payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  publishable_key text := 'sb_publishable_a-Xtbm1_TmEYyVkY-bAekA_njjJU_3o';
  notify_secret text;
begin
  select btrim(decrypted_secret) into notify_secret
  from vault.decrypted_secrets where name = 'notify_parlor_secret' limit 1;
  if notify_secret is null or notify_secret = '' then
    raise warning 'notify_parlor_secret is not in vault; % was not called', fn;
    return;
  end if;
  perform net.http_post(
    url := 'https://atnrcraidpsocwhypabq.supabase.co/functions/v1/' || fn,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', publishable_key,
      'Authorization', 'Bearer ' || publishable_key,
      'x-notify-secret', notify_secret
    ),
    body := payload
  );
end;
$$;
revoke all on function private.parlor_mail_post(text, jsonb) from public, anon, authenticated;

-- Welcome letter when a new member's profile row is created. Never blocks sign-up.
create or replace function private.parlor_welcome_mail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform private.parlor_mail_post('parlor-welcome', jsonb_build_object('record', jsonb_build_object('user_id', new.user_id)));
  exception when others then
    raise warning 'welcome mail was not queued: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function private.parlor_welcome_mail() from public, anon, authenticated;

drop trigger if exists parlor_profiles_welcome_mail on public.parlor_profiles;
create trigger parlor_profiles_welcome_mail
  after insert on public.parlor_profiles
  for each row execute function private.parlor_welcome_mail();

-- Weekly digest: Sundays 15:00 UTC (9 AM Central standard time, 10 AM daylight time).
create extension if not exists pg_cron;

create or replace function private.parlor_send_weekly_digest()
returns void
language sql
security definer
set search_path = ''
as $$
  select private.parlor_mail_post('parlor-weekly-digest', '{}'::jsonb);
$$;
revoke all on function private.parlor_send_weekly_digest() from public, anon, authenticated;

select cron.schedule('parlor-weekly-digest', '0 15 * * 0', 'select private.parlor_send_weekly_digest();');
