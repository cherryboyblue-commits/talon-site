import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const parlorPublic = require(join(root, "Taloncherry-site/parlor-public.js"));

test("signed-out visitors may open only linked song threads", function () {
  assert.equal(parlorPublic.visitorMayReadForum(""), false);
  assert.equal(parlorPublic.visitorMayReadForum("?drawer=music"), false);
  assert.equal(parlorPublic.visitorMayReadForum("?station=covers"), false);
  assert.equal(parlorPublic.visitorMayReadForum("?station=covers&song=the-weight"), true);
  assert.equal(parlorPublic.visitorMayReadForum("?station=originals&song=the-keeper-of-her-shadow&read=1"), true);
});

test("login return keeps the same song thread and stays read-only", function () {
  const href = parlorPublic.loginHrefForThread("?station=covers&song=the-weight", "signin");
  assert.match(href, /^login\.html\?next=/);
  const next = decodeURIComponent(href.split("next=")[1]);
  assert.equal(next, "forum.html?station=covers&song=the-weight&read=1");
  assert.equal(next.includes("mend"), false);
});

test("signup without an explicit return goes to the welcome card", function () {
  assert.equal(parlorPublic.afterSignupHref("", "forum.html"), "forum.html?welcome=1");
  assert.equal(
    parlorPublic.afterSignupHref("forum.html?station=covers&song=the-weight&read=1", "forum.html?station=covers&song=the-weight&read=1"),
    "forum.html?station=covers&song=the-weight&read=1"
  );
});

test("talk button prefers an existing thread, then join or share", function () {
  assert.deepEqual(
    parlorPublic.talkAction({ station: "covers", song: "the-weight", signedIn: false, threadExists: true }),
    { href: "forum.html?station=covers&song=the-weight&read=1", label: "Talk about this song in the Parlor" }
  );
  assert.equal(
    parlorPublic.talkAction({ station: "covers", song: "the-weight", signedIn: false, threadExists: false }).label,
    "Join the Parlor"
  );
  const signedInShare = parlorPublic.talkAction({ station: "covers", song: "the-weight", signedIn: true, threadExists: false });
  assert.equal(signedInShare.hidden, true);
  assert.equal(signedInShare.label, "Share a thought on the corkboard");
});

test("campfire and parlor reads stay quiet before the public-thread migration", function () {
  const music = readFileSync(join(root, "Taloncherry-site/music.html"), "utf8");
  const board = readFileSync(join(root, "Taloncherry-site/parlor-board.js"), "utf8");
  const publicJs = readFileSync(join(root, "Taloncherry-site/parlor-public.js"), "utf8");
  assert.match(board, /\?select=\*&order=is_pinned\.desc,created_at\.desc/);
  assert.doesNotMatch(board, /select=id,user_id,author,note,created_at,image_url,category,is_pinned,is_public,radio_station,radio_slug/);
  assert.match(publicJs, /memberSongThreadExists/);
  assert.match(publicJs, /\?select=\*&limit=200/);
  assert.match(publicJs, /\?select=id,note,category&limit=200/);
  assert.match(music, /memberSongThreadExists/);
  assert.match(music, /action\.hidden/);
  assert.doesNotMatch(music, /radio_station,radio_slug&limit=200/);
});

test("public thread mapping never carries user ids, emails, or photographs", function () {
  const notes = parlorPublic.mapPublicThread({
    notes: [{
      id: "n1",
      author: "Talon86",
      note: "A word [Radio: covers/the-weight | The Weight]",
      created_at: "2026-12-01T00:00:00Z",
      category: "music",
      is_pinned: false,
      like_count: 2,
      user_id: "should-not-leak",
      image_url: "https://example.invalid/secret.jpg",
      comments: [{ id: "c1", author: "Member", comment: "Heard it", created_at: "2026-12-02T00:00:00Z", user_id: "nope", parent_id: null }]
    }]
  });
  assert.equal(notes[0].userId, "");
  assert.equal(notes[0].imageUrl, "");
  assert.equal(notes[0].comments[0].userId, "");
  assert.equal(JSON.stringify(notes).includes("should-not-leak"), false);
  assert.equal(JSON.stringify(notes).includes("secret.jpg"), false);
});

test("welcome note detection uses the pinned question", function () {
  assert.equal(parlorPublic.isWelcomeNote("Pull Up a Chair\n\nWhat song brought you here, and where are you listening from?"), true);
  assert.equal(parlorPublic.isWelcomeNote("A different pin"), false);
});

test("migration stays tightly scoped and reversible", function () {
  const sql = readFileSync(join(root, "supabase/migrations/20261229_parlor_public_song_threads.sql"), "utf8");
  const rollback = readFileSync(join(root, "supabase/migrations/20261229_parlor_public_song_threads.rollback.sql"), "utf8");
  assert.match(sql, /grant execute on function public\.parlor_public_song_thread\(text, text\) to anon, authenticated/);
  assert.match(sql, /revoke all on public\.parlor_notes, public\.parlor_comments, public\.parlor_likes, public\.parlor_profiles from anon/);
  assert.match(sql, /lower\(coalesce\(n\.category, 'general'\)\) <> 'prayer'/);
  assert.match(sql, /Only the steward may open a song thread to visitors/);
  assert.match(sql, /parlor_set_song_thread_public\(p_note_id bigint, p_public boolean\)/);
  assert.match(sql, /parlor_user_is_steward\(note_user uuid\)/);
  assert.doesNotMatch(sql, /note_author/);
  assert.doesNotMatch(sql, /author.*=.*talon86/i);
  assert.doesNotMatch(sql, /p_note_id uuid/);
  assert.doesNotMatch(sql, /grant select on public\.parlor_notes to anon/i);
  assert.doesNotMatch(sql, /grant select on public\.member_entries to anon/i);
  assert.doesNotMatch(sql, /service_role/);
  assert.match(rollback, /drop column if exists is_public/);
  assert.match(rollback, /drop function if exists public\.parlor_public_song_thread/);
  assert.match(rollback, /parlor_set_song_thread_public\(bigint, boolean\)/);
});

test("welcome migration does not duplicate and can roll back", function () {
  const sql = readFileSync(join(root, "supabase/migrations/20261229b_parlor_welcome_thread.sql"), "utf8");
  const rollback = readFileSync(join(root, "supabase/migrations/20261229b_parlor_welcome_thread.rollback.sql"), "utf8");
  assert.match(sql, /What song brought you here, and where are you listening from\?/);
  assert.match(sql, /if exists/);
  assert.match(sql, /user_id = steward_id/);
  assert.doesNotMatch(sql, /parlor_note_is_steward/);
  assert.doesNotMatch(sql, /parlor_user_is_steward\(user_id, author\)/);
  assert.match(rollback, /Pull Up a Chair/);
});

test("member pages still require a session", function () {
  const member = readFileSync(join(root, "Taloncherry-site/member.js"), "utf8");
  const directory = readFileSync(join(root, "Taloncherry-site/directory.js"), "utf8");
  const forum = readFileSync(join(root, "Taloncherry-site/forum.html"), "utf8");
  assert.match(member, /parlorRequireSession/);
  assert.match(directory, /parlorRequireSession/);
  assert.match(forum, /visitorMayReadForum/);
  assert.match(forum, /bootVisitorSongThread/);
  assert.match(forum, /askVisitorToJoin/);
});
