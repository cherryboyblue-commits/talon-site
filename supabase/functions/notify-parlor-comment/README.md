# notify-parlor-comment

Sends a Resend email when a row is inserted into `public.parlor_comments`. The function loads that row by id with the service role. Text in the request body is ignored. Self-replies return 200 and skip mail.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the Edge runtime. Do not put them in git.

Apply the database changes and this deploy together. The ordered steps are in `supabase/PARLOR_APPLY.md`.

## Secrets

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
supabase secrets set NOTIFY_SECRET='the-same-value-stored-in-vault'
```

Optional from-address (must be a verified Resend domain):

```bash
supabase secrets set RESEND_FROM="The Parlor <notifications@taloncherry.com>"
```

Store the same `NOTIFY_SECRET` value in Vault as `notify_parlor_secret`. The database trigger sends it as `x-notify-secret`. Requests without that header are rejected.

## Deploy

From the repo root:

```bash
supabase functions deploy notify-parlor-comment --no-verify-jwt --project-ref atnrcraidpsocwhypabq
```

`--no-verify-jwt` stays because the trigger sends the publishable key, not a user JWT. The shared secret is what stops other callers. Do not deploy this until the trigger in `supabase/migrations/20261208_parlor_steward_identity.sql` is in place, or comment mail pauses until both sides match.
