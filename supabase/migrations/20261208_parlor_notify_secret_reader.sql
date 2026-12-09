-- Repo record of public.parlor_notify_secret().
-- The comment-mail secret lives only in Vault, as notify_parlor_secret.
-- The site workflow does not apply this file. notify-parlor-comment version 4
-- already calls this function with the service role.
-- security definer, empty search_path, so vault is reached only by the owner.
-- Execute is revoked from public, anon, and authenticated, and granted to service_role.

create or replace function public.parlor_notify_secret()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select btrim(decrypted_secret)
  from vault.decrypted_secrets
  where name = 'notify_parlor_secret'
  limit 1;
$$;

revoke all on function public.parlor_notify_secret() from public;
revoke all on function public.parlor_notify_secret() from anon;
revoke all on function public.parlor_notify_secret() from authenticated;
grant execute on function public.parlor_notify_secret() to service_role;
