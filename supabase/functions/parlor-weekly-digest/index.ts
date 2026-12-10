import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";

const SITE = "https://www.taloncherry.com";
const PARCHMENT = "#fdf6e3";
const BRASS = "#c4a35a";

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function asText(value: unknown) {
  return String(value ?? "").trim();
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function secretsMatch(expected: string, provided: string) {
  if (!expected || !provided || expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

function adminClient(): SupabaseClient | null {
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceRoleKey) return null;
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// The shared secret lives only in Vault (notify_parlor_secret), read through a
// function that only service_role can execute. Same secret as notify-parlor-comment.
async function callerIsTrusted(supabase: SupabaseClient, req: Request) {
  const { data, error } = await supabase.rpc("parlor_notify_secret");
  const secret = error ? "" : asText(data);
  return Boolean(secret) && secretsMatch(secret, req.headers.get("x-notify-secret") || "");
}

function letter(opts: { kicker: string; title: string; bodyHtml: string; button?: { href: string; label: string }; footHtml?: string }) {
  const button = opts.button
    ? '<p style="margin:0 0 8px;"><a href="' + opts.button.href + '" style="display:inline-block;padding:10px 18px;background:' + BRASS + ';color:#3d2418;text-decoration:none;letter-spacing:0.08em;text-transform:uppercase;font-size:12px;">' + escapeHtml(opts.button.label) + "</a></p>"
    : "";
  const foot = opts.footHtml
    ? '<tr><td style="padding:14px 32px 22px;border-top:1px solid ' + BRASS + ';color:#7a4e18;font-size:12px;line-height:1.5;">' + opts.footHtml + "</td></tr>"
    : "";
  return '<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#2c1a12;font-family:Georgia,\'Times New Roman\',serif;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:' + PARCHMENT + ';border:2px solid ' + BRASS + ';">' +
    '<tr><td style="padding:28px 32px 24px;color:#2c1a12;">' +
    '<p style="margin:0 0 6px;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#8a6420;">' + escapeHtml(opts.kicker) + "</p>" +
    '<h1 style="margin:0 0 18px;font-size:26px;font-weight:normal;color:#3d2418;">' + escapeHtml(opts.title) + "</h1>" +
    opts.bodyHtml + button +
    "</td></tr>" + foot + "</table></body></html>";
}

async function sendMail(payload: Record<string, unknown>) {
  const resendKey = Deno.env.get("RESEND_API_KEY") || "";
  if (!resendKey) return { ok: false, status: 0 };
  const from = Deno.env.get("RESEND_FROM") || "The Parlor <notifications@taloncherry.com>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + resendKey, "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({ from }, payload)),
  });
  return { ok: res.ok, status: res.status };
}

const FUNCTION_URL = "https://atnrcraidpsocwhypabq.supabase.co/functions/v1/parlor-weekly-digest";
const THEME_RE = /theme of the month|monthly theme|#themeofthemonth/i;
const THEME_KEEPERS = ["39ab8199-dda4-4d9b-9c5b-e1dbb261fe29"]; // Lila.Rose; admin-pinned theme notes also count
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function chicagoMonthStart(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit" }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")?.value);
  const m = Number(parts.find((p) => p.type === "month")?.value);
  // Midnight Chicago is 05:00 or 06:00 UTC; 06:00 UTC never misses a note from the 1st.
  return new Date(Date.UTC(y, m - 1, 1, 5, 0, 0));
}

function clip(text: string, n: number) {
  const raw = asText(text).replace(/\[Ref:[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  return raw.length > n ? raw.slice(0, n - 1).trimEnd() + "…" : raw;
}

async function unsubscribe(supabase: SupabaseClient, token: string) {
  if (!UUID_RE.test(token)) return json(400, { ok: false, error: "That link is not valid." });
  const { data, error } = await supabase
    .from("parlor_email_prefs")
    .update({ weekly_digest: false, updated_at: new Date().toISOString() })
    .eq("unsubscribe_token", token)
    .select("user_id");
  if (error) return json(500, { ok: false, error: "Could not update right now." });
  return json(200, { ok: true, unsubscribed: Boolean(data && data.length) });
}

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, apikey, authorization" };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return json(405, { ok: false, error: "POST only" });
    const supabase = adminClient();
    if (!supabase) return json(500, { ok: false, error: "Not configured." });

    // One-click unsubscribe (mail clients and the site's unsubscribe page). The token is the credential.
    const token = url.searchParams.get("unsubscribe");
    if (token) {
      const res = await unsubscribe(supabase, token);
      const out = new Response(res.body, { status: res.status, headers: Object.assign({ "Content-Type": "application/json" }, cors) });
      return out;
    }

    if (!(await callerIsTrusted(supabase, req))) return json(401, { ok: false, error: "unauthorized" });
    let body: Record<string, any> = {};
    try { body = await req.json(); } catch { body = {}; }
    const dryRun = body.dry_run === true;

    const now = new Date();
    const since = new Date(now.getTime() - 7 * 86400000).toISOString();
    const monthStart = chicagoMonthStart(now).toISOString();

    const [notesRes, entriesRes, themeRes, profilesRes] = await Promise.all([
      supabase.from("parlor_notes").select("id, user_id, author, note, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(50),
      supabase.from("member_entries").select("id, user_id, title, category, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(50),
      supabase.from("parlor_notes").select("id, user_id, note, is_pinned, created_at").gte("created_at", monthStart).order("created_at", { ascending: false }).limit(100),
      supabase.from("parlor_profiles").select("user_id, username, revoked"),
    ]);
    const profiles = new Map<string, { username: string; revoked: boolean }>();
    (profilesRes.data || []).forEach((p: any) => profiles.set(p.user_id, { username: asText(p.username), revoked: Boolean(p.revoked) }));
    const live = (uid: string) => !(profiles.get(uid)?.revoked);
    const notes = (notesRes.data || []).filter((n: any) => live(n.user_id));
    const entries = (entriesRes.data || []).filter((e: any) => live(e.user_id));
    const themeNote = (themeRes.data || []).find((n: any) => THEME_RE.test(asText(n.note)) && (n.is_pinned || THEME_KEEPERS.includes(n.user_id)));

    if (!notes.length && !entries.length && !themeNote) {
      return json(200, { ok: true, skipped: "quiet_week" });
    }

    const nameOf = (uid: string, fallback = "A member") => profiles.get(uid)?.username || fallback;
    let inner = "";
    let text = "";
    if (themeNote) {
      inner += '<p style="margin:0 0 6px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#7a4e18;">This month\'s theme</p>' +
        '<p style="margin:0 0 20px;padding:12px 14px;background:#f7ecd0;border:1px solid ' + BRASS + ';font-size:16px;line-height:1.45;">' + escapeHtml(clip(themeNote.note, 320)) + "</p>";
      text += "This month's theme:\n" + clip(themeNote.note, 320) + "\n\n";
    }
    inner += '<p style="margin:0 0 14px;font-size:16px;line-height:1.5;">This week: ' + notes.length + " new note" + (notes.length === 1 ? "" : "s") + " on the board and " + entries.length + " new piece" + (entries.length === 1 ? "" : "s") + " in members' ledgers.</p>";
    text += "This week: " + notes.length + " new notes and " + entries.length + " new pieces.\n\n";
    if (entries.length) {
      inner += '<p style="margin:0 0 6px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#7a4e18;">New in the ledgers</p><ul style="margin:0 0 18px;padding-left:18px;font-size:15px;line-height:1.5;">';
      entries.slice(0, 5).forEach((e: any) => {
        inner += "<li><strong>" + escapeHtml(clip(e.title || "Untitled", 90)) + "</strong> by " + escapeHtml(nameOf(e.user_id)) + "</li>";
        text += "- " + clip(e.title || "Untitled", 90) + " by " + nameOf(e.user_id) + "\n";
      });
      inner += "</ul>";
      text += "\n";
    }
    if (notes.length) {
      inner += '<p style="margin:0 0 6px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#7a4e18;">On the board</p><ul style="margin:0 0 18px;padding-left:18px;font-size:15px;line-height:1.5;">';
      notes.slice(0, 4).forEach((n: any) => {
        inner += "<li><em>" + escapeHtml(clip(n.note, 140)) + "</em> — " + escapeHtml(nameOf(n.user_id, asText(n.author) || "A member")) + "</li>";
        text += "- \"" + clip(n.note, 140) + "\" — " + nameOf(n.user_id, asText(n.author) || "A member") + "\n";
      });
      inner += "</ul>";
    }

    const sixDaysAgo = new Date(now.getTime() - 6 * 86400000).toISOString();
    const { data: prefs, error: prefsErr } = await supabase
      .from("parlor_email_prefs")
      .select("user_id, unsubscribe_token, last_digest_at")
      .eq("weekly_digest", true)
      .or("last_digest_at.is.null,last_digest_at.lt." + sixDaysAgo);
    if (prefsErr) return json(500, { ok: false, error: "Could not read preferences." });
    const recipients = (prefs || []).filter((p: any) => live(p.user_id));

    if (dryRun) {
      return json(200, { ok: true, dry_run: true, recipients: recipients.length, notes: notes.length, entries: entries.length, theme: Boolean(themeNote), html_length: inner.length });
    }

    let sent = 0;
    let failed = 0;
    for (const p of recipients) {
      const { data: owner } = await supabase.auth.admin.getUserById(p.user_id);
      const to = asText(owner?.user?.email);
      if (!to) continue;
      const unsubPage = SITE + "/unsubscribe.html?token=" + encodeURIComponent(p.unsubscribe_token);
      const html = letter({
        kicker: "The Parlor · Weekly digest",
        title: "This week in the Parlor",
        bodyHtml: inner,
        button: { href: SITE + "/forum.html", label: "Open the parlor" },
        footHtml: "You get this because you turned on the weekly digest. <a href=\"" + unsubPage + "\" style=\"color:#7a4e18;\">Unsubscribe</a> any time.",
      });
      const res = await sendMail({
        to: [to],
        subject: "This week in the Parlor",
        html,
        text: text + "\nOpen the parlor: " + SITE + "/forum.html\n\nUnsubscribe: " + unsubPage,
        headers: {
          "List-Unsubscribe": "<" + FUNCTION_URL + "?unsubscribe=" + encodeURIComponent(p.unsubscribe_token) + ">",
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
      if (res.ok) {
        sent++;
        await supabase.from("parlor_email_prefs").update({ last_digest_at: now.toISOString() }).eq("user_id", p.user_id);
      } else {
        failed++;
      }
    }
    return json(200, { ok: true, sent, failed });
  } catch (_err) {
    return json(500, { ok: false, error: "Digest failed." });
  }
});
