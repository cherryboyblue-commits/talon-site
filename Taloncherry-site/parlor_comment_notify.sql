-- Replaces the parlor_comments INSERT notify trigger.
-- pg_net lives in the `net` schema even when the extension is created in `extensions`.
-- The Edge Function gateway requires an apikey / Authorization header.
-- JWT verification on notify-parlor-comment stays OFF because this trigger
-- sends the publishable key, not a user JWT. The x-notify-secret header is
-- the check. Create that secret before running this. See supabase/PARLOR_APPLY.md.
--
-- After a test comment, inspect:
--   select id, status_code, content, error_msg, created
--   from net._http_response
--   order by id desc
--   limit 10;

create extension if not exists pg_net with schema extensions;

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

drop trigger if exists parlor_comment_insert_trigger on public.parlor_comments;
create trigger parlor_comment_insert_trigger
  after insert on public.parlor_comments
  for each row execute function public.trigger_notify_parlor_comment();
