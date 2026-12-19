# notify-parlor-comment

Sends a Resend email when a row is inserted into `public.parlor_comments`. The function loads that row by id with the service role. Text in the request body is ignored. Self-replies return 200 and skip mail.

A top-level comment still emails the note author. After `parlor_comments.parent_id` exists, a reply emails the person whose comment was answered. If that person is also the note author, they get one email. If the note author is someone else, they still get the note mail unless they wrote the reply. The function falls back to the old column list if `parent_id` is not there yet. Do not deploy this change until Talon approves publishing, and apply `supabase/migrations/20261219_comment_replies.sql` first.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the Edge runtime. Do not put them in git.

The ordered steps are in `supabase/PARLOR_APPLY.md`. The comment-mail secret lives only in Vault. This file is a repo record of the deployed function; the site workflow does not deploy it.

## Secrets

The comment-mail secret lives only in Vault, as `notify_parlor_secret`. The function reads it with the service role through `public.parlor_notify_secret()`. Do not set `NOTIFY_SECRET` as an Edge Function secret.

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
```

Optional from-address (must be a verified Resend domain):

```bash
supabase secrets set RESEND_FROM="The Parlor <notifications@taloncherry.com>"
```

Create `notify_parlor_secret` in Vault. The database trigger sends that value as `x-notify-secret`. Requests without that header are rejected. The reader is `supabase/migrations/20261208_parlor_notify_secret_reader.sql`: security definer, empty search path, execute revoked from `public`, `anon`, and `authenticated`, and granted to `service_role`.

## Deploy

From the repo root:

```bash
supabase functions deploy notify-parlor-comment --no-verify-jwt --project-ref atnrcraidpsocwhypabq
```

`--no-verify-jwt` stays because the trigger sends the publishable key, not a user JWT. The shared secret lives only in Vault and is what stops other callers. Version 4 is already deployed and matches this file. Do not redeploy it as part of publishing the site. A replacement still has to wait until the trigger in `supabase/migrations/20261208_parlor_steward_identity.sql` is in place, or comment mail pauses until both sides match.
