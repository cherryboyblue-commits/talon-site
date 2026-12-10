/* Monthly theme banner and "write your first memory" prompt for the Parlor board.
 *
 * How the banner finds the theme (no admin step needed):
 *   - It looks at Parlor notes posted in the current calendar month (America/Chicago).
 *   - A note counts as the theme when its text contains "Theme of the Month",
 *     "Monthly Theme", or "#ThemeOfTheMonth" (any capitalization), AND either
 *     it was posted by a theme keeper (PARLOR_CONFIG.themeKeepers, which holds Lila.Rose's
 *     user id) or the steward has pinned it.
 *   - The newest qualifying note wins; a pinned one wins over an unpinned one.
 *   - Featured replies: up to three replies on that note, newest first, one per member.
 *   - With no qualifying note this month the banner stays hidden.
 */
(function () {
  var THEME_RE = /theme of the month|monthly theme|#themeofthemonth/i;

  function esc(value) {
    return window.parlorEscape ? window.parlorEscape(value) : String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function chicagoMonthStartIso(now) {
    var parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit" }).formatToParts(now || new Date());
    var y = 0, m = 0;
    parts.forEach(function (p) { if (p.type === "year") y = Number(p.value); if (p.type === "month") m = Number(p.value); });
    return new Date(Date.UTC(y, m - 1, 1, 5, 0, 0)).toISOString();
  }

  function monthName(now) {
    return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long" }).format(now || new Date());
  }

  function cleanNote(text) {
    return String(text || "").replace(/\n?\[Ref:[^\]]*\]/g, "").trim();
  }

  function keepers() {
    var cfg = window.PARLOR_CONFIG || {};
    return Array.isArray(cfg.themeKeepers) ? cfg.themeKeepers : [];
  }

  function pickTheme(rows) {
    var list = (rows || []).filter(function (row) {
      if (!row || !THEME_RE.test(String(row.note || row.message || ""))) return false;
      return Boolean(row.is_pinned) || keepers().indexOf(row.user_id) >= 0;
    });
    list.sort(function (a, b) {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
      return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
    });
    return list[0] || null;
  }

  function featured(comments) {
    var seen = {};
    return (comments || []).slice().sort(function (a, b) {
      return (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0);
    }).filter(function (c) {
      var key = c.userId || c.author;
      if (!c.comment || seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, 3);
  }

  async function loadThemeNote() {
    var headers = await window.parlorRestHeaders();
    var url = window.parlorRestUrl() +
      "?select=id,user_id,author,note,created_at,is_pinned" +
      "&created_at=gte." + encodeURIComponent(chicagoMonthStartIso()) +
      "&order=created_at.desc&limit=100";
    var res = await fetch(url, { method: "GET", headers: headers });
    if (!res.ok) return null;
    var rows = await res.json();
    return pickTheme(Array.isArray(rows) ? rows : []);
  }

  function renderTheme(host, note, replies) {
    var author = String(note.author || "").trim() || "A member";
    var href = window.parlorMemberHref ? window.parlorMemberHref(author) : "member.html";
    var html = '<p class="theme-kicker">' + esc(monthName()) + "'s theme</p>" +
      '<blockquote class="theme-note">' + esc(cleanNote(note.note)).replace(/\n/g, "<br>") + "</blockquote>" +
      '<p class="theme-byline">Chosen by <a href="' + esc(href) + '">' + esc(author) + "</a></p>";
    if (replies.length) {
      html += '<div class="theme-replies"><p class="theme-replies-head">Featured replies</p><ul>';
      replies.forEach(function (r) {
        html += '<li><span class="theme-reply-text">' + esc(r.comment) + '</span><span class="theme-reply-by">' + esc(r.author || "A member") + "</span></li>";
      });
      html += "</ul></div>";
    }
    html += '<p class="theme-cta"><a class="theme-link" href="#note-' + esc(String(note.id)) + '" data-theme-jump="' + esc(String(note.id)) + '">Reply on the board</a>' +
      '<a class="theme-link" href="member.html?tab=memories">Write a piece for it</a></p>';
    host.innerHTML = html;
    host.hidden = false;
    var jump = host.querySelector("[data-theme-jump]");
    if (jump) jump.addEventListener("click", function (event) {
      var target = document.querySelector('[data-note-id="' + note.id + '"]');
      var card = target && target.closest ? (target.closest(".pin-note") || target) : null;
      if (card) {
        event.preventDefault();
        card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  async function mountTheme() {
    var host = document.getElementById("parlor-theme");
    if (!host) return;
    try {
      var note = await loadThemeNote();
      if (!note) { host.hidden = true; return; }
      var replies = [];
      if (window.parlorLoadComments) {
        try { replies = featured(await window.parlorLoadComments([note.id])); } catch (err) { console.warn(err); }
      }
      renderTheme(host, note, replies);
    } catch (err) {
      console.warn("theme banner", err);
      host.hidden = true;
    }
  }

  async function mountFirstMemory(user) {
    var host = document.getElementById("first-memory");
    if (!host || !user || !user.id) return;
    try {
      var cfg = window.PARLOR_CONFIG || {};
      var url = String(cfg.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/member_entries?select=id&limit=1&user_id=eq." + encodeURIComponent(user.id);
      var res = await fetch(url, { method: "GET", headers: await window.parlorRestHeaders() });
      if (!res.ok) return;
      var rows = await res.json();
      if (Array.isArray(rows) && rows.length === 0) host.hidden = false;
    } catch (err) {
      console.warn("first memory", err);
    }
  }

  window.parlorThemeBanner = {
    pick: pickTheme,
    pattern: THEME_RE,
    mount: function (user) {
      return Promise.all([mountTheme(), mountFirstMemory(user)]);
    }
  };
})();
