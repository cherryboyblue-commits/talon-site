/* The Reading Room: public previews of members' pieces.
 * member_entries is already readable by anyone (RLS policy "Public read member entries");
 * this page shows only the title, drawer, date and the first lines. Author names come from
 * parlor_profiles, which only signed-in members can read, so visitors see no names.
 */
(function () {
  var SITE = "https://www.taloncherry.com";
  var LABELS = { memories: "Memory", memory: "Memory", dreams: "Dream", dream: "Dream", poetry: "Poetry & Lyrics", stories: "Short Story", story: "Short Story" };
  var TAB = { memory: "memories", dream: "dreams", story: "stories" };

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function excerpt(text, n) {
    var raw = String(text || "").replace(/\s+/g, " ").trim();
    if (raw.length <= n) return raw;
    var cut = raw.slice(0, n);
    var space = cut.lastIndexOf(" ");
    if (space > n * 0.6) cut = cut.slice(0, space);
    return cut.replace(/[\s,;:.-]+$/, "") + "…";
  }
  function formatDate(v) {
    var d = new Date(v);
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  }
  function pieceUrl(id) { return SITE + "/reading-room.html?piece=" + encodeURIComponent(id); }

  async function session() {
    try {
      var client = window.parlorClient && window.parlorClient();
      if (!client) return null;
      var r = await client.auth.getSession();
      return (r && r.data && r.data.session) || null;
    } catch (err) { return null; }
  }

  async function loadEntries() {
    var cfg = window.PARLOR_CONFIG || {};
    var url = String(cfg.supabaseUrl || "").replace(/\/$/, "") +
      "/rest/v1/member_entries?select=id,user_id,title,category,created_at,body,content&order=created_at.desc&limit=60";
    var res = await fetch(url, { method: "GET", headers: await window.parlorRestHeaders() });
    if (!res.ok) throw new Error("The reading room is closed for a moment.");
    var rows = await res.json();
    return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.id && String(r.title || "").trim(); });
  }

  async function loadNames() {
    try {
      var res = await fetch(window.parlorProfilesUrl() + "?select=user_id,username,revoked", { method: "GET", headers: await window.parlorRestHeaders() });
      if (!res.ok) return {};
      var map = {};
      (await res.json()).forEach(function (p) { if (p && p.user_id) map[p.user_id] = p; });
      return map;
    } catch (err) { return {}; }
  }

  function shareBar(row) {
    var url = pieceUrl(row.id);
    var title = String(row.title || "").trim();
    var text = "\u201C" + title + "\u201D \u2014 from the Parlor at taloncherry.com";
    var html = '<div class="rr-share" role="group" aria-label="Share ' + esc(title) + '"><span class="rr-share-label">Share</span>';
    if (navigator.share) html += '<button type="button" data-act="native">Share…</button>';
    html += '<button type="button" data-act="copy">Copy link</button>' +
      '<a href="https://x.com/intent/post?text=' + encodeURIComponent(text) + "&url=" + encodeURIComponent(url) + '" target="_blank" rel="noopener noreferrer" aria-label="Share on X (opens in a new tab)">X</a>' +
      '<a href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url) + '" target="_blank" rel="noopener noreferrer" aria-label="Share on Facebook (opens in a new tab)">Facebook</a>' +
      '<a href="mailto:?subject=' + encodeURIComponent(title + " (The Parlor)") + "&body=" + encodeURIComponent(text + "\n\n" + url) + '" aria-label="Share by email">Email</a>' +
      "</div><p class=\"rr-status\" role=\"status\"></p>";
    return html;
  }

  function card(row, member, names) {
    var cat = String(row.category || "").toLowerCase();
    var label = LABELS[cat] || "Piece";
    var who = member && names[row.user_id] ? names[row.user_id].username : "";
    var meta = esc(label) + (who ? " · by " + esc(who) : "") + (formatDate(row.created_at) ? " · " + esc(formatDate(row.created_at)) : "");
    var action = member && who
      ? '<a class="rr-button" href="member.html?user=' + encodeURIComponent(who) + "&tab=" + encodeURIComponent(TAB[cat] || cat || "memories") + '">Read the whole piece</a>'
      : '<a class="rr-button" href="signup.html?mode=signup">Join to read more</a>';
    var el = document.createElement("article");
    el.className = "rr-card parlor-ledger";
    el.id = "piece-" + row.id;
    el.innerHTML = '<p class="rr-kicker">' + meta + "</p>" +
      "<h2>" + esc(String(row.title).trim()) + "</h2>" +
      '<p class="rr-excerpt">' + esc(excerpt(row.body || row.content, 220)) + "</p>" +
      "<div>" + action + "</div>" + shareBar(row);
    var status = el.querySelector(".rr-status");
    el.querySelectorAll("[data-act]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var url = pieceUrl(row.id);
        if (btn.dataset.act === "native") {
          try { await navigator.share({ title: String(row.title).trim(), url: url }); } catch (err) { /* closed */ }
          return;
        }
        try {
          await navigator.clipboard.writeText(url);
          status.textContent = "Link copied.";
        } catch (err) {
          status.textContent = url;
        }
      });
    });
    return el;
  }

  document.addEventListener("DOMContentLoaded", async function () {
    var grid = document.getElementById("rr-grid");
    var err = document.getElementById("rr-error");
    var join = document.getElementById("rr-join");
    try {
      var s = await session();
      var member = Boolean(s);
      var results = await Promise.all([loadEntries(), member ? loadNames() : Promise.resolve({})]);
      var rows = results[0], names = results[1];
      if (member) rows = rows.filter(function (r) { return !(names[r.user_id] && names[r.user_id].revoked); });
      var focus = new URLSearchParams(location.search).get("piece") || "";
      if (focus) {
        var hit = rows.findIndex(function (r) { return String(r.id) === focus; });
        if (hit > 0) rows.unshift(rows.splice(hit, 1)[0]);
        if (hit >= 0) document.title = String(rows[0].title).trim() + " | The Reading Room | Talon T. Cherry";
      }
      if (!rows.length) {
        grid.innerHTML = '<p class="rr-empty">The ledgers are quiet right now. Check back soon.</p>';
      }
      rows.forEach(function (row) { grid.append(card(row, member, names)); });
      if (focus) {
        var el = document.getElementById("piece-" + focus);
        if (el) { el.classList.add("is-focus"); el.scrollIntoView({ block: "center" }); }
      }
      join.hidden = member;
    } catch (e) {
      err.hidden = false;
      err.textContent = e.message || "The reading room is closed for a moment.";
    }
  });
})();
