import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const FORUM_URL = "https://www.taloncherry.com/forum.html";
const PARCHMENT = "#fdf6e3";
const BRASS = "#c4a35a";

type WebhookBody = {
  type?: string;
  table?: string;
  schema?: string;
  record?: Record<string, unknown> | null;
  payload?: {
    type?: string;
    table?: string;
    record?: Record<string, unknown> | null;
  };
};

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

function extractRecord(payload: WebhookBody) {
  return payload.record || (payload.payload && payload.payload.record) || null;
}

function secretsMatch(expected: string, provided: string) {
  if (!expected || !provided || expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

function commentEmailHtml(opts: {
  author: string;
  comment: string;
  note: string;
  heading: string;
  lead: string;
  quoteLabel: string;
}) {
  const author = escapeHtml(opts.author);
  const comment = escapeHtml(opts.comment).replace(/\n/g, "<br>");
  const note = escapeHtml(opts.note).replace(/\n/g, "<br>");
  const heading = escapeHtml(opts.heading);
  const lead = opts.lead;
  const quoteLabel = escapeHtml(opts.quoteLabel);
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:24px;background:#2c1a12;font-family:Georgia,'Times New Roman',serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:${PARCHMENT};border:2px solid ${BRASS};">
      <tr>
        <td style="padding:28px 32px 24px;color:#2c1a12;">
          <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#8a6420;">The Parlor</p>
          <h1 style="margin:0 0 18px;font-size:26px;font-weight:normal;color:#3d2418;">${heading}</h1>
          <p style="margin:0 0 16px;font-size:16px;line-height:1.5;">
            ${lead}
          </p>
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#7a4e18;">Their reply</p>
          <p style="margin:0 0 20px;padding:14px 16px;background:#f7ecd0;border:1px solid ${BRASS};font-size:17px;line-height:1.45;">${comment}</p>
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#7a4e18;">${quoteLabel}</p>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.45;color:#5c3310;font-style:italic;">${note}</p>
          <p style="margin:0;">
            <a href="${FORUM_URL}" style="display:inline-block;padding:10px 18px;background:${BRASS};color:#3d2418;text-decoration:none;letter-spacing:0.08em;text-transform:uppercase;font-size:12px;">Open the parlor</a>
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function sendParlorMail(opts: {
  resendKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const resendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + opts.resendKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: opts.from,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    }),
  });
  return resendRes.ok;
}

async function emailForUser(
  supabase: ReturnType<typeof createClient>,
  userId: string,
) {
  const { data: owner, error: ownerError } = await supabase.auth.admin.getUserById(userId);
  if (ownerError || !owner?.user) return "";
  return asText(owner.user.email);
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return json(405, { ok: false, error: "POST only" });
    }

    const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const resendKey = Deno.env.get("RESEND_API_KEY") || "";
    if (!supabaseUrl || !serviceRoleKey) {
      return json(500, { ok: false, error: "Mail could not be sent." });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // The shared secret lives only in Vault (notify_parlor_secret). The reader
    // function is executable by service_role only.
    const { data: vaultSecret, error: secretErr } = await supabase.rpc("parlor_notify_secret");
    const notifySecret = secretErr ? "" : asText(vaultSecret);
    if (!resendKey || !notifySecret) {
      return json(500, { ok: false, error: "Mail could not be sent." });
    }
    if (!secretsMatch(notifySecret, req.headers.get("x-notify-secret") || "")) {
      return json(401, { ok: false, error: "unauthorized" });
    }

    let payload: WebhookBody;
    try {
      payload = await req.json();
    } catch {
      return json(400, { ok: false, error: "Invalid JSON." });
    }

    const eventType = payload.type || (payload.payload && payload.payload.type) || "";
    const table = payload.table || (payload.payload && payload.payload.table) || "";
    if (eventType && eventType !== "INSERT") {
      return json(200, { ok: true, skipped: "not_insert" });
    }
    if (table && table !== "parlor_comments") {
      return json(200, { ok: true, skipped: "wrong_table" });
    }

    const record = extractRecord(payload);
    const commentId = asText(record && record.id);
    if (!commentId) {
      return json(200, { ok: true, skipped: "no_record" });
    }

    let stored: Record<string, unknown> | null = null;
    const withParent = await supabase
      .from("parlor_comments")
      .select("id, note_id, user_id, author, comment, parent_id")
      .eq("id", commentId)
      .maybeSingle();
    if (!withParent.error && withParent.data) {
      stored = withParent.data as Record<string, unknown>;
    } else {
      const fallback = await supabase
        .from("parlor_comments")
        .select("id, note_id, user_id, author, comment")
        .eq("id", commentId)
        .maybeSingle();
      if (fallback.error || !fallback.data) {
        return json(200, { ok: true, skipped: "comment_missing" });
      }
      stored = fallback.data as Record<string, unknown>;
    }

    const note_id = asText(stored.note_id);
    const commenterId = asText(stored.user_id);
    const author = asText(stored.author) || "A member";
    const comment = asText(stored.comment);
    const parentId = asText(stored.parent_id);
    if (!note_id || !commenterId || !comment) {
      return json(200, { ok: true, skipped: "incomplete_comment" });
    }

    const { data: parentNote, error: noteErr } = await supabase
      .from("parlor_notes")
      .select("user_id, author, note")
      .eq("id", note_id)
      .maybeSingle();

    if (noteErr || !parentNote) {
      return json(200, { ok: true, skipped: "note_missing" });
    }

    const ownerId = asText(parentNote.user_id);
    if (!ownerId) {
      return json(200, { ok: true, skipped: "note_missing" });
    }

    const noteText = asText(parentNote.note) || "(untitled pin)";
    const from = Deno.env.get("RESEND_FROM") || "The Parlor <notifications@taloncherry.com>";
    const sentTo = new Set<string>();

    async function mailUser(userId: string, kind: "note" | "comment", quoted: string) {
      if (!userId || userId === commenterId || sentTo.has(userId)) return true;
      const to = await emailForUser(supabase, userId);
      if (!to) return true;
      sentTo.add(userId);
      const answeringComment = kind === "comment";
      return sendParlorMail({
        resendKey,
        from,
        to,
        subject: answeringComment
          ? author + " answered your word on The Parlor"
          : author + " replied on The Parlor",
        html: commentEmailHtml({
          author,
          comment,
          note: quoted.slice(0, 600),
          heading: answeringComment
            ? "Someone answered your word"
            : "A reply was pinned to your note",
          lead: answeringComment
            ? "<strong>" + escapeHtml(author) + "</strong> answered the word you left on the corkboard."
            : "<strong>" + escapeHtml(author) + "</strong> left a word on your corkboard.",
          quoteLabel: answeringComment ? "Your word" : "Your note",
        }),
        text: answeringComment
          ? author + " answered your word on The Parlor.\n\n" + comment + "\n\nOpen the board: " + FORUM_URL
          : author + " replied to your note on The Parlor.\n\n" + comment + "\n\nOpen the board: " + FORUM_URL,
      });
    }

    let parentAuthorId = "";
    let parentCommentText = "";
    if (parentId) {
      const parentLookup = await supabase
        .from("parlor_comments")
        .select("user_id, comment")
        .eq("id", parentId)
        .maybeSingle();
      if (!parentLookup.error && parentLookup.data) {
        parentAuthorId = asText(parentLookup.data.user_id);
        parentCommentText = asText(parentLookup.data.comment);
      }
    }

    let ok = true;
    if (parentAuthorId) {
      ok = (await mailUser(parentAuthorId, "comment", parentCommentText || comment)) && ok;
    }
    if (!parentAuthorId || ownerId !== parentAuthorId) {
      ok = (await mailUser(ownerId, "note", noteText)) && ok;
    }
    if (!sentTo.size) {
      return json(200, { ok: true, skipped: parentAuthorId || ownerId === commenterId ? "self_reply" : "no_recipient_email" });
    }
    if (!ok) {
      return json(502, { ok: false, error: "Mail could not be sent." });
    }

    return json(200, { ok: true });
  } catch (_err) {
    return json(500, { ok: false, error: "Mail could not be sent." });
  }
});
