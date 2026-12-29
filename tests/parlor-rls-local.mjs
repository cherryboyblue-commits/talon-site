import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = "talon_parlor_rls_test";

function psql(sql, dbName = db) {
  const result = spawnSync("sudo", ["-u", "postgres", "psql", "-d", dbName, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], {
    encoding: "utf8"
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || "psql failed").trim());
  }
  return (result.stdout || "").trim();
}

function psqlFile(path, dbName = db) {
  const result = spawnSync("sudo", ["-u", "postgres", "psql", "-d", dbName, "-v", "ON_ERROR_STOP=1", "-f", path], {
    encoding: "utf8"
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || "psql file failed").trim());
  }
}

function psqlFails(sql) {
  const result = spawnSync("sudo", ["-u", "postgres", "psql", "-d", db, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], {
    encoding: "utf8"
  });
  return result.status !== 0;
}

function asMember(userId, email, sql) {
  return `
    select set_config('request.jwt.claim.sub', '${userId}', false);
    select set_config('request.jwt.claims', '{"email":"${email}","sub":"${userId}","role":"authenticated"}', false);
    set role authenticated;
    ${sql}
  `;
}

test("local migration lets anon read only public song threads", { skip: !hasPsql() }, function () {
  spawnSync("sudo", ["-u", "postgres", "psql", "-d", "postgres", "-c", "drop database if exists " + db], { encoding: "utf8" });
  spawnSync("sudo", ["-u", "postgres", "psql", "-d", "postgres", "-c", "create database " + db], { encoding: "utf8" });
  psqlFile(join(root, "tests/parlor-rls-local.sql"));
  psqlFile(join(root, "supabase/migrations/20261229_parlor_public_song_threads.sql"));

  assert.equal(psql(`select data_type from information_schema.columns where table_name = 'parlor_notes' and column_name = 'id'`), "bigint");
  assert.equal(psql(`select data_type from information_schema.columns where table_name = 'parlor_comments' and column_name = 'note_id'`), "bigint");
  assert.equal(psql(`select data_type from information_schema.columns where table_name = 'parlor_likes' and column_name = 'note_id'`), "bigint");

  const steward = "11111111-1111-1111-1111-111111111111";
  const member = "22222222-2222-2222-2222-222222222222";
  psql(`insert into auth.users(id, email, raw_app_meta_data) values
    ('${steward}', 'mr_jones86@ymail.com', '{"role":"steward"}'),
    ('${member}', 'member@example.com', '{}')`);
  psql(`insert into public.parlor_profiles(user_id, username) values
    ('${steward}', 'Talon86'),
    ('${member}', 'River')`);
  psql(`insert into public.parlor_notes(user_id, author, note, category) values
    ('${steward}', 'Talon86', 'Steward word [Radio: covers/the-weight | The Weight]', 'music'),
    ('${member}', 'River', 'Member word [Radio: covers/the-weight | The Weight]', 'music'),
    ('${member}', 'River', 'Please pray [Radio: covers/the-weight | The Weight]', 'prayer'),
    ('${member}', 'River', 'Private board note', 'general')`);
  psql(`insert into public.parlor_comments(note_id, user_id, author, comment)
        select id, '${member}', 'River', 'A reply' from public.parlor_notes where user_id = '${steward}'`);
  psql(`insert into public.member_entries(user_id, category, title, content, body)
        values ('${member}', 'memories', 'Secret', 'ledger', 'ledger')`);

  const publicCount = psql(`select jsonb_array_length(public.parlor_public_song_thread('covers','the-weight')->'notes')`);
  assert.equal(publicCount, "1");

  const payload = psql(`select public.parlor_public_song_thread('covers','the-weight')::text`);
  assert.match(payload, /Steward word/);
  assert.doesNotMatch(payload, /Member word/);
  assert.doesNotMatch(payload, /Please pray/);
  assert.doesNotMatch(payload, /member@example.com/);
  assert.doesNotMatch(payload, /22222222-2222-2222-2222-222222222222/);

  const anonNotes = spawnSync("sudo", ["-u", "postgres", "psql", "-d", db, "-At", "-c", "set role anon; select count(*) from public.parlor_notes;"], { encoding: "utf8" });
  assert.notEqual(anonNotes.status, 0);

  const anonLedger = spawnSync("sudo", ["-u", "postgres", "psql", "-d", db, "-At", "-c", "set role anon; select count(*) from public.member_entries;"], { encoding: "utf8" });
  assert.notEqual(anonLedger.status, 0);

  psql(asMember(member, "member@example.com", `
    insert into public.parlor_notes(user_id, author, note, category)
    values ('${member}', 'Talon86', 'Spoofed steward [Radio: covers/the-weight | The Weight]', 'music');
  `));
  assert.equal(
    psql(`select is_public::text from public.parlor_notes where note like 'Spoofed steward%'`),
    "false"
  );
  assert.equal(psql(`select jsonb_array_length(public.parlor_public_song_thread('covers','the-weight')->'notes')`), "1");

  assert.equal(
    psqlFails(asMember(member, "member@example.com", `
      insert into public.parlor_notes(user_id, author, note, category, is_public)
      values ('${member}', 'River', 'Forced public [Radio: covers/the-weight | The Weight]', 'music', true);
    `)),
    true
  );

  const memberNote = psql(`select id from public.parlor_notes where author = 'River' and category = 'music'`);
  assert.match(memberNote, /^\d+$/);
  assert.equal(
    psqlFails(asMember(member, "member@example.com", `
      update public.parlor_notes set is_public = true where id = ${memberNote};
    `)),
    true
  );
  assert.equal(psql(`select is_public::text from public.parlor_notes where id = ${memberNote}`), "false");

  psql(asMember(steward, "mr_jones86@ymail.com", `
    select public.parlor_set_song_thread_public(${memberNote}::bigint, true);
  `));
  assert.equal(psql(`select jsonb_array_length(public.parlor_public_song_thread('covers','the-weight')->'notes')`), "2");

  psql(asMember(steward, "mr_jones86@ymail.com", `
    select public.parlor_set_song_thread_public(${memberNote}::bigint, false);
  `));
  assert.equal(psql(`select jsonb_array_length(public.parlor_public_song_thread('covers','the-weight')->'notes')`), "1");

  psqlFile(join(root, "supabase/migrations/20261229b_parlor_welcome_thread.sql"));
  assert.equal(psql(`select count(*) from public.parlor_notes where note like 'Pull Up a Chair%'`), "1");
  assert.equal(psql(`select user_id::text from public.parlor_notes where note like 'Pull Up a Chair%'`), steward);
  assert.equal(psql(`select is_public::text from public.parlor_notes where note like 'Pull Up a Chair%'`), "false");
  psqlFile(join(root, "supabase/migrations/20261229b_parlor_welcome_thread.rollback.sql"));
  assert.equal(psql(`select count(*) from public.parlor_notes where note like 'Pull Up a Chair%'`), "0");

  psqlFile(join(root, "supabase/migrations/20261229_parlor_public_song_threads.rollback.sql"));
  const gone = spawnSync("sudo", ["-u", "postgres", "psql", "-d", db, "-At", "-c", "select public.parlor_public_song_thread('covers','the-weight')"], { encoding: "utf8" });
  assert.notEqual(gone.status, 0);

  spawnSync("sudo", ["-u", "postgres", "psql", "-d", "postgres", "-c", "drop database if exists " + db], { encoding: "utf8" });
});

function hasPsql() {
  const result = spawnSync("psql", ["--version"], { encoding: "utf8" });
  return result.status === 0;
}
