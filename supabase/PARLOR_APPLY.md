# Parlor steward and comment mail

Nothing in this folder is deployed by the site workflow. The comment-mail secret lives only in Vault, as `notify_parlor_secret`. The site pages read the steward from the house account: the profile badge `steward`, the house email, and `app_metadata.role` of `steward` or `admin`. They do not treat the username Talon86 as the steward.

The steps below are the record of how that was put in place. `20261208_parlor_steward_identity.sql` has been applied, and `notify-parlor-comment` version 4 is already deployed. Publishing the site does not re-run either one. Applying the client patch before the migration can hide the house account's steward badge and gold pins if that profile does not already have `badge = 'steward'`.

Member sign-in, notes, comments, and ledgers stay as they are. After the migration, the house account `mr_jones86@ymail.com` is the steward by that email and by `app_metadata.role = steward`.

## 1. Comment-mail secret

The secret lives only in Vault. Pick a long random value and keep it. Do not commit it, and do not set `NOTIFY_SECRET` on the Edge Function.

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

That query must return one row. The notify trigger reads the same view. The Edge Function reads it through `public.parlor_notify_secret()` (`supabase/migrations/20261208_parlor_notify_secret_reader.sql`), not from the function environment. That reader is security definer with an empty search path. Execute is revoked from `public`, `anon`, and `authenticated`, and granted to `service_role`. The site workflow does not apply the file.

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

## 3. Edge Function

`notify-parlor-comment` version 4 is already deployed. The copy in this repo matches that deploy. The site workflow does not deploy it, and publishing the pages is not a reason to redeploy it. The comment-mail secret lives only in Vault. The function creates a service-role client and reads the secret with `parlor_notify_secret()` before it checks the `x-notify-secret` header. It does not read `NOTIFY_SECRET` from the environment.

The command that produced that deploy, kept here as a record:

```bash
supabase functions deploy notify-parlor-comment --no-verify-jwt --project-ref atnrcraidpsocwhypabq
```

`--no-verify-jwt` stays because the database trigger authenticates with the publishable key, not a user JWT. The function rejects any request whose `x-notify-secret` header does not match the Vault secret. It loads the comment row itself and ignores author, comment, and note text in the body. Errors returned to the caller do not include the Resend response.

The trigger and the function already agree. If a future change puts the new function live before the trigger sends the header, comment mail stops until the trigger is updated. If the trigger is updated before the function, an older function ignores the extra header and still trusts the body until the deploy.

## 4. Site patch, only after the migration has run

`supabase/parlor-client-changes.patch` is the client change that stops using the username Talon86 for the steward badge, the gold pin, admin detection, and the roster. It also refuses that username at signup for any email except the house account.

Apply it only after step 2 has succeeded. The migration writes `badge = 'steward'` on the house profile and sets the app role, which is what the patched pages read.

Those edits are already in `Taloncherry-site/parlor-auth.js`, `Taloncherry-site/parlor-door.js`, and the two steward checks in `Taloncherry-site/forum.html`. The patch file remains as the record of that diff. `git apply` fails once the edits are present, which is expected. The supabase-js version pin is already on the pages and is not part of the patch.

On a tree that does not yet contain the edits:

```bash
git apply --check supabase/parlor-client-changes.patch
git apply supabase/parlor-client-changes.patch
```

If `git apply --check` fails because the page files have moved, and the edits are not already present, do not force it. Re-read the three hunks and apply the same edits by hand.

## 5. Check

- Sign in as `mr_jones86@ymail.com`. Admin Sanctuary is still there. After the patch is published, the steward badge still shows on that account's pins.
- A different account cannot take the username Talon86. The migration blocks it in the database. The patch also says so on the signup form.
- In Authentication, that user has app metadata role `steward`. If the session is old, sign out and back in once.
- Post a comment on someone else's note and confirm a mail arrives. The function logs should not show the Resend body on failure.

Signing in, posting, liking, and opening a ledger do not change.

## Comment replies (not applied yet)

`supabase/migrations/20261219_comment_replies.sql` adds nullable `parent_id` on `parlor_comments` and `member_work_comments`. Existing rows stay top-level. The file is safe to re-run. It does not change comment policies, grants, or delete behavior. Apply it in the SQL editor only after Talon approves publishing. The site workflow does not apply it.

Heart lists need no migration. Likes already store `user_id`, and members can already read likes and `parlor_profiles`.

After the column exists, redeploy `notify-parlor-comment` so a reply emails the person whose comment was answered, without sending that person two copies. Until that deploy, reply mail still goes only to the note author. Do not deploy the function from this pull request.

## Ledger notifications (not applied yet)

`supabase/migrations/20261222_ledger_notifications.sql` adds `member_notification_marks`, so a member can mark a comment, reply, or heart viewed and later remove it. Marks use a text `item_key` because the list covers `parlor_comments`, `member_work_comments`, `parlor_likes`, and `member_work_likes`. The file is safe to re-run. It does not change comment, like, note, or ledger policies. A member can read and write only their own marks. Apply it in the SQL editor only after Talon approves publishing. The site workflow does not apply it.

Until that table exists, the ledger can still list comments, replies, and hearts on the member's own page, but Remove and Clear viewed cannot be saved. A member's own hearts on their own notes or pages are left out.

## Member mends and 600-character comments (not applied yet)

`supabase/migrations/20261223_parlor_member_requests.sql` raises corkboard and ledger comment limits from 280 to 600 characters. It also lets a signed-in member mend their own corkboard note, corkboard comment, or ledger encouragement for 10 minutes after posting, and take down their own corkboard note. It adds the missing `parlor_comments` DELETE policy so a member can take down their own corkboard comment and the steward can take down any. Production currently has SELECT and INSERT policies only on that table. Ledger encouragement delete for the author already existed. Pinning a note to the top stays steward-only. The file is safe to re-run. Apply it in the SQL editor only after Talon approves publishing. The site workflow does not apply it.

Until that migration is applied, a 600-character comment is refused by the old 280-character check, Mend / Take down on a member's own note is refused by the current update and delete policies, and corkboard comment Take down is refused because `parlor_comments` has no DELETE policy.

## Public song threads (not applied yet)

`supabase/migrations/20261229_parlor_public_song_threads.sql` lets visitors read only public Campfire Radio song threads. It adds `is_public`, `radio_station`, and `radio_slug` on `parlor_notes`. Steward-written song threads become public. Member song threads stay private unless the steward uses **Show to visitors** on that pin. Prayer Requests stay closed. Visitors never receive table grants. They call `parlor_public_song_thread` and `parlor_public_song_thread_exists`, which return author names, note text, comments, and heart counts only. Apply this in the SQL editor only after Talon approves publishing. Rollback: `supabase/migrations/20261229_parlor_public_song_threads.rollback.sql`.

Until that migration is applied, a signed-out visitor who opens a song-thread link sees that the thread is not open yet, and the Talk button falls back to Join the Parlor.

## Welcome thread (not applied yet)

`supabase/migrations/20261229b_parlor_welcome_thread.sql` pins one "Pull Up a Chair" note if it is not already on the board. Apply it after the public song-thread migration. It does not make that thread public. Rollback: `supabase/migrations/20261229b_parlor_welcome_thread.rollback.sql`. The site also shows a skippable welcome card after sign-up when there is no explicit return destination.

## Ledger Essays drawer (not applied yet)

`supabase/migrations/20261229c_ledger_essays.sql` extends `member_entries_category_check` so a ledger page may also be filed as `essays` or `essay`. It does not change RLS policies or any other column. Apply it in the SQL editor only after Talon approves publishing. Rollback: `supabase/migrations/20261229c_ledger_essays.rollback.sql`. The rollback refuses to run while any essay pages are still in `member_entries`.

Until that migration is applied, the ledger can show the Essays drawer, but saving an essay is refused by the old check. The page says the Essays drawer is not open yet and does not file the piece under Memories.
