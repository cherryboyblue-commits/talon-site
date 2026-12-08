# Parlor steward and comment mail

Nothing in this folder is deployed by the site workflow. The live Supabase project is unchanged until these steps are run by hand. Do them before merging the site pull request. The site no longer treats the username Talon86 as the steward. Until this SQL has run, the steward badge on pins comes only from the `badge` column.

Member sign-in, notes, comments, and ledgers are unchanged. The house account `mr_jones86@ymail.com` is still the steward, by that email and by `app_metadata.role = steward`.

## 1. Comment-mail secret

Pick a long random value and keep it. Use the same value in both places below. Do not commit it.

```bash
supabase secrets set NOTIFY_SECRET='paste-the-secret' --project-ref atnrcraidpsocwhypabq
```

In the Supabase SQL editor:

```sql
select vault.create_secret(
  'paste-the-secret',
  'notify_parlor_secret',
  'Shared secret for notify-parlor-comment'
);
```

If that name already exists, update it instead:

```sql
select vault.update_secret(
  id,
  'paste-the-secret',
  'notify_parlor_secret',
  'Shared secret for notify-parlor-comment'
)
from vault.secrets
where name = 'notify_parlor_secret';
```

Confirm the SQL editor can read it:

```sql
select name from vault.decrypted_secrets where name = 'notify_parlor_secret';
```

That query must return one row. The notify trigger reads the same view.

## 2. Database migration

Open `supabase/migrations/20261208_parlor_steward_identity.sql` and run the whole file in the SQL editor.

If it stops on duplicated usernames, this lists them:

```sql
select lower(username) as username, count(*) 
from public.parlor_profiles
group by lower(username)
having count(*) > 1;
```

Rename the extra rows, then run the migration again. If two rows are `talon86`, keep that name only on `mr_jones86@ymail.com`.

Do not re-run the older `Taloncherry-site/*.sql` scripts after this. They are kept for history. The copies in git now match these rules, but replaying a full script also rebuilds policies.

What the migration changes:

- `is_parlor_admin()` is the house email, or JWT `app_metadata.role` of `steward` or `admin`. It does not look at username.
- That account's `raw_app_meta_data.role` is set to `steward`. Existing sessions pick this up on the next token refresh.
- The badge `steward` is stored on that account. It is cleared from any other profile whose username is `talon86` and whose badge was `steward`.
- `admin_revoke_member` refuses the house account by email, and still refuses a self-revoke. It no longer refuses every username `talon86`, so an impostor with that name can be removed.
- Members can still update a likeness. A trigger puts their username and `revoked` flag back if they try to change them, and blocks anyone except the house account from taking the name `talon86`.
- Usernames must be unique, ignoring case.
- The comment trigger sends only the new comment's id, plus header `x-notify-secret`. It does not send the comment text. If the vault secret is missing, it skips mail instead of calling the function.

## 3. Deploy the Edge Function

From the repo root, after steps 1 and 2. This replaces the live function. Until it is deployed, the function already running in Supabase is unchanged.

```bash
supabase functions deploy notify-parlor-comment --no-verify-jwt --project-ref atnrcraidpsocwhypabq
```

`--no-verify-jwt` stays because the database trigger authenticates with the publishable key, not a user JWT. The function rejects any request whose `x-notify-secret` header does not match `NOTIFY_SECRET`. It loads the comment row itself and ignores author, comment, and note text in the body. Errors returned to the caller do not include the Resend response.

Deploy this in the same sitting as step 2. If the new function is live before the trigger sends the header, comment mail stops until the trigger is updated. If the trigger is updated before the function, the old function ignores the extra header and still trusts the body until the deploy.

## 4. Check

- Sign in as `mr_jones86@ymail.com`. Admin Sanctuary is still there. The steward badge still shows on that account's pins.
- A different account cannot sign up as Talon86, and cannot rename itself to that.
- In Authentication, that user has app metadata role `steward`. If the session is old, sign out and back in once.
- Post a comment on someone else's note and confirm a mail arrives. The function logs should not show the Resend body on failure.

Signing in, posting, liking, and opening a ledger do not change.
