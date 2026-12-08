# Parlor steward and comment mail

Nothing in this folder is deployed by the site workflow, and nothing here changes what members see until you run it. The live site still decides the steward badge, the gold pin, and the roster check from the username Talon86. That stays until the database migration below has run and you then apply `supabase/parlor-client-changes.patch`.

Do the steps in this order. Applying the patch first can hide the house account's steward badge and gold pins if that profile does not already have `badge = 'steward'`.

Member sign-in, notes, comments, and ledgers stay as they are. After the migration, the house account `mr_jones86@ymail.com` is the steward by that email and by `app_metadata.role = steward`.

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

## 4. Site patch, only after the migration has run

`supabase/parlor-client-changes.patch` is the client change that stops using the username Talon86 for the steward badge, the gold pin, admin detection, and the roster. It also refuses that username at signup for any email except the house account.

Apply it only after step 2 has succeeded. The migration writes `badge = 'steward'` on the house profile and sets the app role, which is what the patched pages read. Until then, leave the live JavaScript as it is.

From the repo root, on a clean tree that already contains this branch:

```bash
git apply --check supabase/parlor-client-changes.patch
git apply supabase/parlor-client-changes.patch
```

That edits `Taloncherry-site/parlor-auth.js`, `Taloncherry-site/parlor-door.js`, and the two steward checks in `Taloncherry-site/forum.html`. Commit those files and publish them with the rest of the site. The supabase-js version pin is already on the pages and is not part of the patch.

If `git apply --check` fails, the page files have moved. Do not force it. Re-read the three hunks and apply the same edits by hand.

## 5. Check

- Sign in as `mr_jones86@ymail.com`. Admin Sanctuary is still there. After the patch is published, the steward badge still shows on that account's pins.
- A different account cannot take the username Talon86. The migration blocks it in the database. The patch also says so on the signup form.
- In Authentication, that user has app metadata role `steward`. If the session is old, sign out and back in once.
- Post a comment on someone else's note and confirm a mail arrives. The function logs should not show the Resend body on failure.

Signing in, posting, liking, and opening a ledger do not change.
