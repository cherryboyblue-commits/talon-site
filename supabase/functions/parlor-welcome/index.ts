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

// parlor-welcome: one welcome letter per new member.
// Called by the database (trigger parlor_profiles_welcome_mail -> pg_net) with the
// x-notify-secret header. Body: { record: { user_id } }. Send { "dry_run": true } to
// render without sending or marking the member as welcomed.
Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return json(405, { ok: false, error: "POST only" });
    const supabase = adminClient();
    if (!supabase) return json(500, { ok: false, error: "Mail could not be sent." });
    if (!(await callerIsTrusted(supabase, req))) return json(401, { ok: false, error: "unauthorized" });

    let body: Record<string, any> = {};
    try { body = await req.json(); } catch { return json(400, { ok: false, error: "Invalid JSON." }); }
    const userId = asText((body.record && body.record.user_id) || body.user_id);
    const dryRun = body.dry_run === true;
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return json(400, { ok: false, error: "user_id required" });

    const { data: profile } = await supabase
      .from("parlor_profiles").select("username, revoked").eq("user_id", userId).maybeSingle();
    if (profile && profile.revoked) return json(200, { ok: true, skipped: "revoked" });

    const { data: owner, error: ownerError } = await supabase.auth.admin.getUserById(userId);
    const to = ownerError ? "" : asText(owner?.user?.email);
    if (!to) return json(200, { ok: true, skipped: "no_recipient_email" });

    const name = asText(profile && profile.username) || "friend";
    const firstMemory = SITE + "/member.html?tab=memories&first=1";
    const html = letter({
      kicker: "The Parlor",
      title: "Welcome to the house, " + name,
      bodyHtml:
        '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;">Your name is in the guest book. The Parlor is a quiet corner of taloncherry.com where members pin notes to the corkboard and keep a ledger of memories, dreams, poems, and stories.</p>' +
        '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;">A good first step is a memory. It can be short: a kitchen, a song on the radio, a road you used to drive.</p>',
      button: { href: firstMemory, label: "Write your first memory" },
      footHtml:
        'Each month the house picks a theme; look for it at the top of the <a href="' + SITE + '/forum.html" style="color:#7a4e18;">board</a>. ' +
        "If you would like a short Sunday letter of what is new, turn on the weekly digest under Your Ledger, then Edit profile. It is off unless you turn it on.",
    });
    const text =
      "Welcome to the house, " + name + ".\n\n" +
      "Your name is in the guest book. The Parlor is a quiet corner of taloncherry.com where members pin notes to the corkboard and keep a ledger of memories, dreams, poems, and stories.\n\n" +
      "A good first step is a memory. It can be short.\nWrite your first memory: " + firstMemory + "\n\n" +
      "The board: " + SITE + "/forum.html\n" +
      "The weekly digest is off unless you turn it on under Your Ledger > Edit profile.";

    if (dryRun) return json(200, { ok: true, dry_run: true, to_domain: to.split("@")[1] || "", subject: "Welcome to The Parlor", html_length: html.length });

    // Claim the welcome exactly once.
    await supabase.from("parlor_email_prefs").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
    const { data: claimed, error: claimErr } = await supabase
      .from("parlor_email_prefs")
      .update({ welcome_sent_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("welcome_sent_at", null)
      .select("user_id");
    if (claimErr) return json(500, { ok: false, error: "Mail could not be sent." });
    if (!claimed || !claimed.length) return json(200, { ok: true, skipped: "already_welcomed" });

    const sent = await sendMail({ to: [to], subject: "Welcome to The Parlor", html, text });
    if (!sent.ok) {
      await supabase.from("parlor_email_prefs").update({ welcome_sent_at: null }).eq("user_id", userId);
      return json(502, { ok: false, error: "Mail could not be sent." });
    }
    return json(200, { ok: true });
  } catch (_err) {
    return json(500, { ok: false, error: "Mail could not be sent." });
  }
});
