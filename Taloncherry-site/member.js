(function () {
  const CATS = [
    { id: "memories", label: "Memories" },
    { id: "dreams", label: "Dreams" },
    { id: "poetry", label: "Poetry & Lyrics" },
    { id: "stories", label: "Short Stories" },
    { id: "essays", label: "Essays" }
  ];

  function uuidLike(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
  }

  function entriesUrl() {
    const cfg = window.PARLOR_CONFIG || {};
    return String(cfg.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/member_entries";
  }

  function commentsUrl() {
    const cfg = window.PARLOR_CONFIG || {};
    return String(cfg.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/member_work_comments";
  }

  function likesUrl() {
    const cfg = window.PARLOR_CONFIG || {};
    return String(cfg.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/member_work_likes";
  }

  const HEART_MARK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.2-4.35-9.3-8.22C1.2 8.9 2.4 5.6 5.5 4.7c1.85-.54 3.7.18 4.7 1.7 1-1.52 2.85-2.24 4.7-1.7 3.1.9 4.3 4.2 2.8 7.08C19.2 15.65 12 20 12 20z"/></svg>';

  function likesMissingMessage(detail) {
    return /PGRST205|does not exist|schema cache|member_work_likes/i.test(String(detail || ""))
      ? "Run member_work_likes.sql in the Supabase SQL editor, then refresh."
      : "";
  }

  function paintHeartButton(button, liked, count) {
    if (!button) return;
    if (typeof window.parlorPaintHeartCluster === "function") {
      window.parlorPaintHeartCluster(button, liked, count, "work");
      return;
    }
    const safeCount = Math.max(0, Number(count) || 0);
    button.dataset.liked = liked ? "1" : "0";
    button.dataset.count = String(safeCount);
    button.classList.toggle("is-liked", liked);
    button.setAttribute("aria-pressed", liked ? "true" : "false");
    button.setAttribute("aria-label", liked ? "Unlike this work" : "Like this work");
  }

  function createHeartButton(row) {
    if (typeof window.parlorCreateHeartCluster === "function") {
      return window.parlorCreateHeartCluster({
        entryId: row && row.id,
        liked: Boolean(row && row.liked),
        count: Number(row && row.likeCount) || 0,
        likeLabel: "work"
      });
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pin-like";
    if (row && row.id != null) button.dataset.entryId = String(row.id);
    button.innerHTML = HEART_MARK;
    paintHeartButton(button, Boolean(row && row.liked), Number(row && row.likeCount) || 0);
    return button;
  }

  function paintHeartsFor(entryId, liked, count) {
    document.querySelectorAll(".pin-like[data-entry-id]").forEach(function (button) {
      if (String(button.dataset.entryId) === String(entryId)) {
        paintHeartButton(button, liked, count);
      }
    });
    document.querySelectorAll(".pin-like-cluster[data-entry-id]").forEach(function (cluster) {
      if (String(cluster.dataset.entryId) === String(entryId)) {
        paintHeartButton(cluster, liked, count);
      }
    });
  }

  function applyWorkLikes(rows, likeRows, userId) {
    const counts = {};
    const mine = {};
    const selfId = String(userId || "");
    (likeRows || []).forEach(function (row) {
      if (!row || row.entry_id == null) return;
      const key = String(row.entry_id);
      counts[key] = (counts[key] || 0) + 1;
      if (selfId && String(row.user_id) === selfId) mine[key] = true;
    });
    const likers = {};
    (likeRows || []).forEach(function (row) {
      if (!row || row.entry_id == null || !row.user_id) return;
      const key = String(row.entry_id);
      if (!likers[key]) likers[key] = [];
      likers[key].push(row.user_id);
    });
    (rows || []).forEach(function (row) {
      const key = String(row.id);
      row.likeCount = counts[key] || 0;
      row.liked = Boolean(mine[key]);
      row.likerIds = likers[key] || [];
      if (window.parlorRememberLikers) window.parlorRememberLikers("work", key, row.likerIds);
    });
    return rows;
  }

  async function loadWorkLikes(entryIds) {
    const ids = (entryIds || []).filter(Boolean);
    if (!ids.length) return [];
    const encoded = ids.map(function (id) { return encodeURIComponent(String(id)); }).join(",");
    const res = await fetch(
      likesUrl() + "?select=entry_id,user_id&entry_id=in.(" + encoded + ")",
      { method: "GET", headers: await window.parlorRestHeaders() }
    );
    if (!res.ok) {
      const detail = await res.text();
      if (likesMissingMessage(detail)) console.warn(likesMissingMessage(detail));
      return [];
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  }

  async function likeWork(entryId, userId) {
    const res = await fetch(likesUrl(), {
      method: "POST",
      headers: await window.parlorRestHeaders(),
      body: JSON.stringify({ entry_id: entryId, user_id: userId })
    });
    if (res.ok || res.status === 409) return true;
    const detail = await res.text();
    throw new Error(likesMissingMessage(detail) || detail || "The heart would not hold.");
  }

  async function unlikeWork(entryId, userId) {
    const res = await fetch(
      likesUrl() +
        "?entry_id=eq." + encodeURIComponent(String(entryId)) +
        "&user_id=eq." + encodeURIComponent(userId),
      { method: "DELETE", headers: await window.parlorRestHeaders() }
    );
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(likesMissingMessage(detail) || detail || "The heart would not lift.");
    }
    return true;
  }

  function escapeHtml(value) {
    if (typeof window.parlorEscape === "function") return window.parlorEscape(value);
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function linkify(text) {
    const source = String(text || "");
    const parts = [];
    const re = /\b((?:https?:\/\/|www\.)[^\s<]+)/gi;
    let last = 0;
    let match;
    while ((match = re.exec(source))) {
      parts.push(escapeHtml(source.slice(last, match.index)));
      let raw = match[1];
      let trailing = "";
      raw = raw.replace(/[),.;:!?]+$/g, function (mark) {
        trailing = mark;
        return "";
      });
      let href = /^www\./i.test(raw) ? "https://" + raw : raw;
      let ok = false;
      try {
        const parsed = new URL(href);
        ok = parsed.protocol === "http:" || parsed.protocol === "https:";
        href = parsed.href;
      } catch (err) {
        ok = false;
      }
      if (ok) {
        parts.push(
          '<a class="ledger-inline-link" href="' + escapeHtml(href) +
            '" target="_blank" rel="noopener noreferrer">' + escapeHtml(raw) + "</a>" +
            escapeHtml(trailing)
        );
      } else {
        parts.push(escapeHtml(match[1]));
      }
      last = match.index + match[1].length;
    }
    parts.push(escapeHtml(source.slice(last)));
    return parts.join("");
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  }

  function parseQuery() {
    const params = new URLSearchParams(location.search);
    return String(params.get("user") || params.get("user_id") || params.get("id") || "").trim();
  }

  function normalizeCategory(raw) {
    const value = String(raw == null ? "" : raw).trim().toLowerCase();
    if (value === "memory") return "memories";
    if (value === "dream") return "dreams";
    if (value === "lyrics" || value === "poetry_lyrics" || value === "poetry-lyrics") return "poetry";
    if (value === "story" || value === "short_stories" || value === "short-stories" || value === "shortstories") return "stories";
    if (value === "essay") return "essays";
    return CATS.some(function (item) { return item.id === value; }) ? value : "memories";
  }

  function categoryForDrawer(raw, drawerId) {
    const dest = normalizeCategory(drawerId);
    if (dest === "poetry") {
      const current = String(raw == null ? "" : raw).trim();
      const lower = current.toLowerCase();
      if (lower === "poetry" || lower === "lyrics" || lower === "poetry_lyrics" || lower === "poetry-lyrics") {
        return current;
      }
      return "poetry";
    }
    return dest;
  }

  function categoryAliases(raw) {
    const id = normalizeCategory(raw);
    if (id === "memories") return ["memories", "memory"];
    if (id === "dreams") return ["dreams", "dream"];
    if (id === "poetry") return ["poetry", "lyrics", "poetry_lyrics", "poetry-lyrics"];
    if (id === "stories") return ["stories", "story", "short_stories", "short-stories"];
    if (id === "essays") return ["essays", "essay"];
    return [id];
  }

  function categoryCheckFailed(detail) {
    return /23514|member_entries_category_check/i.test(String(detail || ""));
  }

  function essaysNeedMigrationMessage() {
    return "The Essays drawer is not open on the ledger yet. Apply the Essays migration, then save again. This page was not filed under Memories.";
  }

  async function fetchProfile(lookup, currentUser) {
    const headers = await window.parlorRestHeaders();
    const base = window.parlorProfilesUrl();
    const selects = [
      "user_id,username,avatar_url,bio,background_url,badge",
      "user_id,username,avatar_url,bio,background_url",
      "user_id,username,avatar_url,bio",
      "user_id,username,avatar_url"
    ];
    const filters = [];
    if (uuidLike(lookup)) {
      filters.push("user_id=eq." + encodeURIComponent(lookup));
    } else if (lookup) {
      filters.push("username=ilike." + encodeURIComponent(lookup));
      filters.push("username=eq." + encodeURIComponent(lookup));
    } else if (currentUser && currentUser.id) {
      filters.push("user_id=eq." + encodeURIComponent(currentUser.id));
    }
    for (let s = 0; s < selects.length; s += 1) {
      for (let f = 0; f < filters.length; f += 1) {
        const res = await fetch(base + "?select=" + selects[s] + "&" + filters[f] + "&limit=1", {
          method: "GET",
          headers: headers
        });
        if (!res.ok) continue;
        const rows = await res.json();
        if (Array.isArray(rows) && rows[0]) return rows[0];
      }
    }
    return null;
  }

  async function fetchEntries(userId, category) {
    if (!userId) return [];
    const headers = await window.parlorRestHeaders();
    const aliases = categoryAliases(category);
    const userFilter = "&user_id=eq." + encodeURIComponent(userId);
    const attempts = [
      "?select=id,user_id,category,title,body,content,image_url,created_at&order=created_at.asc",
      "?select=id,user_id,category,title,body,content,created_at&order=created_at.asc",
      "?select=id,user_id,category,title,body,created_at&order=created_at.asc",
      "?select=id,user_id,category,title,content,created_at&order=created_at.asc",
      "?select=*&order=created_at.asc"
    ];
    let lastDetail = "";
    for (let i = 0; i < attempts.length; i += 1) {
      const res = await fetch(entriesUrl() + attempts[i] + userFilter, { method: "GET", headers: headers });
      if (res.ok) {
        const rows = await res.json();
        return (Array.isArray(rows) ? rows : []).filter(function (row) {
          const cat = String(row.category || "").trim().toLowerCase();
          return aliases.indexOf(cat) >= 0;
        }).map(function (row) {
          return {
            id: row.id,
            user_id: row.user_id,
            category: row.category,
            title: row.title || row.name || "Untitled",
            body: row.body || row.content || row.note || row.text || "",
            imageUrl: displayMediaUrl(row.image_url),
            created_at: row.created_at,
            sort_order: Number(row.sort_order),
            likeCount: 0,
            liked: false
          };
        });
      }
      lastDetail = await res.text();
    }
    throw new Error(lastDetail || "The ledger would not open.");
  }

  function displayMediaUrl(value) {
    const parlor = window.parlorSafeMediaUrl ? window.parlorSafeMediaUrl(value) : "";
    if (parlor) return parlor;
    try {
      const parsed = new URL(String(value || "").trim());
      if (parsed.protocol === "https:") return parsed.href;
    } catch (err) { /* ignore */ }
    return "";
  }

  function paintBanner(el, url) {
    const safe = displayMediaUrl(url);
    if (safe) {
      el.style.backgroundImage =
        "linear-gradient(180deg, rgba(44,26,18,0.15), rgba(44,26,18,0.55)), url(\"" + safe.replace(/"/g, "") + "\")";
      el.classList.add("has-photo");
    } else {
      el.style.backgroundImage = "";
      el.classList.remove("has-photo");
    }
  }

  function paintProfile(profile) {
    const username = profile.username || "Member";
    document.title = username + " · Ledger | Talon T. Cherry";
    document.getElementById("ledger-name").textContent = username;
    const badgeEl = document.getElementById("ledger-badge");
    if (badgeEl) {
      const mark = window.parlorBadgeForProfile ? window.parlorBadgeForProfile(profile) : "";
      if (mark) {
        badgeEl.hidden = false;
        badgeEl.textContent = mark;
      } else {
        badgeEl.hidden = true;
        badgeEl.textContent = "";
      }
    }
    document.getElementById("ledger-bio").textContent = profile.bio || "A member of the house.";
    paintBanner(document.getElementById("ledger-banner"), profile.background_url);
    const face = document.getElementById("ledger-face");
    const fallback = document.querySelector(".ledger-face-fallback");
    if (fallback) fallback.remove();
    const avatar = displayMediaUrl(profile.avatar_url);
    if (avatar) {
      face.src = avatar;
      face.alt = username;
      face.hidden = false;
    } else {
      face.removeAttribute("src");
      face.hidden = true;
      const mark = document.createElement("div");
      mark.className = "ledger-face ledger-face-fallback";
      mark.textContent = String(username).slice(0, 2).toUpperCase();
      document.getElementById("ledger-banner").append(mark);
    }
  }

  document.addEventListener("DOMContentLoaded", async function () {
    const gate = await window.parlorRequireSession();
    if (!gate.session) return;
    const currentUser = gate.user;
    const main = document.getElementById("ledger-main");
    const gateMsg = document.getElementById("gate-msg");
    if (gateMsg) gateMsg.hidden = true;
    if (main) main.hidden = false;

    document.getElementById("sign-out").addEventListener("click", async function () {
      if (gate.client) await gate.client.auth.signOut();
      location.replace("login.html");
    });
    await window.parlorMountChrome(currentUser, "ledger");
    if (window.parlorLoadAvatarMap) {
      try {
        const map = await window.parlorLoadAvatarMap();
        if (window.parlorRememberAvatarMap) window.parlorRememberAvatarMap(map);
      } catch (err) {
        console.warn(err);
      }
    }

    const lookup = parseQuery();
    let profile = null;
    try {
      profile = await fetchProfile(lookup, currentUser);
    } catch (err) {
      console.warn(err);
    }
    if (!profile && (!lookup || (currentUser && (lookup === currentUser.id || lookup.toLowerCase() === String(window.parlorDisplayName(currentUser) || "").toLowerCase())))) {
      profile = {
        user_id: currentUser.id,
        username: window.parlorDisplayName(currentUser),
        avatar_url: window.parlorAvatarFromUser ? window.parlorAvatarFromUser(currentUser) : "",
        bio: "",
        background_url: ""
      };
    }

    const errorEl = document.getElementById("ledger-error");
    if (!profile) {
      if (errorEl) errorEl.textContent = "No member by that name is in the guest book.";
      return;
    }

    const isOwn = Boolean(currentUser && currentUser.id && profile.user_id === currentUser.id);
    paintProfile(profile);
    if (window.parlorMountLedgerNotifications) {
      window.parlorMountLedgerNotifications({
        currentUser: currentUser,
        profile: profile,
        isOwn: isOwn
      }).catch(function (err) { console.warn(err); });
    }

    const writeBtn = document.getElementById("ledger-write");
    const editBtn = document.getElementById("ledger-edit");
    const compose = document.getElementById("ledger-compose");
    if (writeBtn) writeBtn.hidden = true;
    editBtn.hidden = !isOwn;
    compose.hidden = !isOwn;
    if (isOwn && new URLSearchParams(location.search).get("first") === "1") {
      setTimeout(function () {
        compose.scrollIntoView({ behavior: "smooth", block: "center" });
        const firstTitle = document.getElementById("compose-title");
        if (firstTitle) firstTitle.focus({ preventScroll: true });
      }, 400);
    }

    let active = normalizeCategory(new URLSearchParams(location.search).get("tab"));
    const listEl = document.getElementById("ledger-list");
    let tabRows = [];
    let openWork = null;
    let workImageRemoved = false;
    let workPages = [];
    let workCursor = 0;
    let workFlipping = false;
    const workPhoneQuery = window.matchMedia("(max-width: 768px)");
    const workCard = document.querySelector(".ledger-work-card");

    function commentsUrlLocal() {
      return commentsUrl();
    }

    const expandedWorkThreads = {};
    let workCommentRows = [];
    let pendingWorkCommentId = "";

    function workCommentRootId(commentId) {
      const rows = workCommentRows || [];
      const byId = {};
      rows.forEach(function (row) {
        if (row && row.id) byId[String(row.id)] = row;
      });
      let current = byId[String(commentId || "")];
      let guard = 0;
      while (current && guard < 20) {
        const parent = current.parent_id != null ? String(current.parent_id) : "";
        if (!parent || !byId[parent]) return String(current.id);
        current = byId[parent];
        guard += 1;
      }
      return String(commentId || "");
    }

    function focusWorkComment(commentId) {
      const id = String(commentId || "").trim();
      if (!id) return;
      const root = workCommentRootId(id);
      if (root && root !== id && !expandedWorkThreads[root]) {
        expandedWorkThreads[root] = true;
        renderWorkComments(workCommentRows);
      }
      let item = document.getElementById("comment-" + id);
      if (!item) {
        document.querySelectorAll("#work-comment-list [data-comment-id]").forEach(function (el) {
          if (!item && el.dataset.commentId === id) item = el;
        });
      }
      if (!item) return;
      document.querySelectorAll("#work-comment-list .work-comment-item.is-target").forEach(function (el) {
        el.classList.remove("is-target");
      });
      item.classList.add("is-target");
      item.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function createWorkReplyForm(row) {
      const form = document.createElement("form");
      form.className = "work-comment-reply-form";
      form.hidden = true;
      if (row && row.id) form.dataset.parentId = String(row.id);
      const input = document.createElement("textarea");
      input.className = "parlor-field";
      input.rows = 2;
      input.maxLength = 600;
      const who = (row && row.author) || "Member";
      input.placeholder = "Reply to " + who + "…";
      input.setAttribute("aria-label", "Reply to " + who);
      const actions = document.createElement("div");
      actions.className = "work-comment-reply-actions";
      const submit = document.createElement("button");
      submit.type = "submit";
      submit.className = "ledger-write";
      submit.textContent = "Pin word";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "work-comment-cancel";
      cancel.textContent = "Cancel";
      actions.append(submit, cancel);
      form.append(input, actions);
      return form;
    }

    function createWorkCommentItem(row, opts) {
      const options = opts || {};
      const item = document.createElement("li");
      item.className = "work-comment-item";
      if (row && row.id) {
        item.dataset.commentId = String(row.id);
        item.id = "comment-" + String(row.id);
      }
      let html = '<span class="work-comment-author">' + escapeHtml(row.author || "Member") + "</span>";
      if (options.nested && options.replyToAuthor) {
        html += '<span class="work-comment-to">to ' + escapeHtml(options.replyToAuthor) + "</span>";
      }
      html += '<p class="work-comment-text">' + linkify(row.comment || "") + "</p>";
      item.innerHTML = html;
      if (row && row.user_id) item.dataset.userId = String(row.user_id);
      if (row && row.created_at) item.dataset.created = String(row.created_at);
      if (row && row.id) {
        const reply = document.createElement("button");
        reply.type = "button";
        reply.className = "work-comment-reply";
        reply.dataset.replyTo = String(row.id);
        reply.textContent = "Reply";
        item.append(reply);
        const ownComment = Boolean(currentUser && row.user_id && String(row.user_id) === String(currentUser.id));
        if (ownComment && window.parlorWithinEditWindow && window.parlorWithinEditWindow(row.created_at)) {
          const mend = document.createElement("button");
          mend.type = "button";
          mend.className = "work-comment-mend";
          mend.textContent = "Mend";
          item.append(mend);
        }
        if (ownComment) {
          const drop = document.createElement("button");
          drop.type = "button";
          drop.className = "work-comment-drop";
          drop.textContent = "Take down";
          item.append(drop);
        }
        item.append(createWorkReplyForm(row));
      }
      return item;
    }

    function renderWorkComments(rows) {
      const list = document.getElementById("work-comment-list");
      list.replaceChildren();
      workCommentRows = Array.isArray(rows) ? rows : [];
      if (!workCommentRows.length) {
        const empty = document.createElement("p");
        empty.className = "work-comment-empty";
        empty.textContent = "No encouragement yet. Leave a kind word.";
        list.append(empty);
        return;
      }
      const threads = (typeof window.parlorBuildCommentThreads === "function")
        ? window.parlorBuildCommentThreads(workCommentRows)
        : workCommentRows.map(function (row) { return { comment: row, replies: [] }; });
      const preview = (typeof window.parlorReplyPreviewCount === "function")
        ? window.parlorReplyPreviewCount()
        : 2;
      threads.forEach(function (thread) {
        const item = createWorkCommentItem(thread.comment);
        const replies = thread.replies || [];
        if (replies.length) {
          const nest = document.createElement("ul");
          nest.className = "work-comment-replies";
          const threadKey = String((thread.comment && thread.comment.id) || "");
          const expanded = Boolean(expandedWorkThreads[threadKey]);
          const shown = expanded ? replies : replies.slice(0, preview);
          shown.forEach(function (reply) {
            nest.append(createWorkCommentItem(reply.comment, {
              nested: reply.nested,
              replyToAuthor: reply.replyToAuthor
            }));
          });
          if (replies.length > preview) {
            const more = document.createElement("button");
            more.type = "button";
            more.className = "work-comment-more";
            more.dataset.threadId = threadKey;
            more.textContent = expanded ? "Show fewer replies" : "Show more replies";
            nest.append(more);
          }
          item.append(nest);
        }
        list.append(item);
      });
    }

    async function loadWorkComments(entryId) {
      const note = document.getElementById("work-comment-error");
      note.textContent = "";
      const selects = [
        "id,entry_id,user_id,author,comment,created_at,parent_id",
        "id,entry_id,user_id,author,comment,created_at"
      ];
      let res = null;
      let detail = "";
      for (let s = 0; s < selects.length; s += 1) {
        res = await fetch(
          commentsUrlLocal() +
            "?select=" + selects[s] +
            "&entry_id=eq." + encodeURIComponent(entryId) +
            "&order=created_at.asc",
          { method: "GET", headers: await window.parlorRestHeaders() }
        );
        if (res.ok) break;
        detail = await res.text();
      }
      if (!res || !res.ok) {
        renderWorkComments([]);
        const missing = /PGRST205|does not exist|schema cache/i.test(detail);
        note.textContent = missing
          ? "Run member_work_comments.sql in the Supabase SQL editor, then refresh."
          : "Encouragement could not be loaded.";
        return;
      }
      const rows = await res.json();
      renderWorkComments(Array.isArray(rows) ? rows : []);
      if (pendingWorkCommentId) {
        const focusId = pendingWorkCommentId;
        pendingWorkCommentId = "";
        setTimeout(function () { focusWorkComment(focusId); }, 40);
      }
    }

    async function postWorkComment(text, parentId) {
      const author = (window.parlorCommentAuthorName
        ? await window.parlorCommentAuthorName(currentUser)
        : "") || (window.parlorDisplayName ? window.parlorDisplayName(currentUser) : "Member");
      const payload = {
        entry_id: openWork.id,
        user_id: currentUser.id,
        author: author,
        comment: text.slice(0, 600)
      };
      if (parentId) payload.parent_id = parentId;
      const res = await fetch(commentsUrlLocal(), {
        method: "POST",
        headers: await window.parlorRestHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const detail = await res.text();
        if (parentId && /parent_id|schema cache|PGRST204/i.test(detail)) {
          throw new Error("Replies need a ledger update before they can be pinned.");
        }
        throw new Error(detail || "The word would not hold.");
      }
    }

    async function patchEntry(id, payload) {
      const res = await fetch(entriesUrl() + "?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        headers: await window.parlorRestHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error((await res.text()) || "The page would not hold.");
      const rows = await res.json();
      return Array.isArray(rows) ? rows[0] : rows;
    }

    async function persistOrder(rows) {
      for (let i = 0; i < rows.length; i += 1) {
        rows[i].sort_order = i;
        try {
          await patchEntry(rows[i].id, { sort_order: i });
        } catch (err) {
          console.warn(err);
        }
      }
    }

    function catLabel(id) {
      const found = CATS.find(function (item) { return item.id === id; });
      return found ? found.label : "The ledger";
    }

    function isPhoneReader() {
      return workPhoneQuery.matches;
    }

    function pageStep() {
      return isPhoneReader() ? 1 : 2;
    }

    function formatProseHtml(text, withDropCap) {
      const paras = String(text || "")
        .replace(/\r\n/g, "\n")
        .split(/\n\s*\n/)
        .map(function (p) { return p.replace(/[ \t]+/g, " ").replace(/^\n+|\n+$/g, ""); })
        .filter(Boolean);
      if (!paras.length) return "";
      return paras.map(function (p, i) {
        const lead = withDropCap && i === 0 && /[A-Za-z]/.test(p.charAt(0));
        return '<p class="print-p' + (lead ? " is-lead" : "") + '">' + linkify(p).replace(/\n/g, "<br>") + "</p>";
      }).join("");
    }

    function formatVerseHtml(text) {
      return '<div class="print-verse">' + linkify(String(text || "").replace(/^\n+|\n+$/g, "")) + "</div>";
    }

    function pageInnerHtml(page) {
      if (!page || page.type === "blank") return "";
      if (page.type === "title") {
        const photo = page.imageUrl
          ? '<img class="ledger-page-photo" src="' + escapeHtml(page.imageUrl) + '" alt="" width="640" height="480" loading="lazy" decoding="async">'
          : "";
        return '<div class="title-plate"><p class="page-kicker">' + escapeHtml(page.kicker) +
          "</p><h2>" + escapeHtml(page.title) + '</h2><div class="title-rule"></div>' + photo + '<p>' +
          escapeHtml(page.text) + "</p></div>";
      }
      const verse = page.layout === "verse";
      const body = verse
        ? formatVerseHtml(page.text)
        : '<div class="print-prose">' + formatProseHtml(page.text, !page.continued) + "</div>";
      return '<p class="page-kicker">' + escapeHtml(page.kicker) + '</p><h3 class="page-title">' +
        escapeHtml(page.title) + "</h3>" + body;
    }

    function prepareMeasure() {
      const sample = document.getElementById("work-page-left");
      if (!sample) return false;
      const rect = sample.getBoundingClientRect();
      const width = Math.round(rect.width || sample.clientWidth || 460);
      const height = Math.round(rect.height || sample.clientHeight || 520);
      const innerH = Math.max(220, height - 40);
      let el = document.getElementById("work-page-measure");
      if (!el) {
        el = document.createElement("div");
        el.id = "work-page-measure";
        el.setAttribute("aria-hidden", "true");
        document.body.appendChild(el);
      }
      el.style.width = width + "px";
      el.style.height = innerH + "px";
      return innerH > 160 && width > 180;
    }

    function pageContentFits(page) {
      const el = document.getElementById("work-page-measure");
      const text = page && page.text ? String(page.text) : "";
      const lines = text.split("\n").length;
      if (!el || el.clientHeight < 120) {
        if (page && page.layout === "verse") return lines <= 15;
        return text.length <= 860;
      }
      el.innerHTML = pageInnerHtml(page);
      return el.scrollHeight <= el.clientHeight;
    }

    function isSectionHeading(unit) {
      const p = String(unit || "").replace(/\s+/g, " ").trim();
      return /^\d{1,2}\.\s+\S/.test(p) && p.length <= 120;
    }

    function textUnits(text, layout) {
      const raw = String(text || "").replace(/\r\n/g, "\n").replace(/^\s+|\s+$/g, "");
      if (layout === "verse") return raw.split("\n");
      const paras = raw.split(/\n\s*\n/).map(function (p) {
        return p.replace(/[ \t]+/g, " ").trim();
      }).filter(Boolean);
      return paras.length ? paras : (raw ? [raw] : []);
    }

    function joinUnits(units, layout) {
      return layout === "verse" ? units.join("\n") : units.join("\n\n");
    }

    function glueHeading(heading, follow, layout, make) {
      if (isSectionHeading(follow)) {
        const both = joinUnits([heading, follow], layout);
        if (pageContentFits(make(both))) return { chunk: both, rest: "" };
        return null;
      }
      const words = String(follow || "").split(/\s+/).filter(Boolean);
      if (!words.length) return null;
      let lo = 1;
      let hi = words.length;
      let best = 0;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        const trial = joinUnits([heading, words.slice(0, mid).join(" ")], layout);
        if (pageContentFits(make(trial))) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (!best) return null;
      return {
        chunk: joinUnits([heading, words.slice(0, best).join(" ")], layout),
        rest: words.slice(best).join(" ")
      };
    }

    function splitLongUnit(unit, layout, make) {
      const words = String(unit).split(/\s+/).filter(Boolean);
      if (words.length < 8) return [unit];
      const parts = [];
      let start = 0;
      while (start < words.length) {
        let lo = 1;
        let hi = words.length - start;
        let best = 1;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          const trial = words.slice(start, start + mid).join(" ");
          if (pageContentFits(make(trial))) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        if (best < 12 && words.length - start > 12) {
          best = Math.min(120, words.length - start);
        }
        parts.push(words.slice(start, start + best).join(" "));
        start += best;
      }
      return parts;
    }

    function paginateText(text, layout, meta) {
      const units = textUnits(text, layout);
      const out = [];
      const make = function (chunk, cont) {
        return {
          type: "body",
          layout: layout,
          kicker: meta.kicker,
          title: cont ? meta.baseTitle + " (cont.)" : meta.baseTitle,
          text: chunk,
          continued: cont
        };
      };
      if (!units.length) {
        out.push(make("", false));
        return out;
      }
      let i = 0;
      let continued = false;
      while (i < units.length) {
        let lo = 1;
        let hi = units.length - i;
        let best = 0;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          const trial = joinUnits(units.slice(i, i + mid), layout);
          const orphans = layout !== "verse" && mid < units.length - i && isSectionHeading(units[i + mid - 1]);
          if (pageContentFits(make(trial, continued)) && !orphans) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        if (best === 0 && layout !== "verse" && isSectionHeading(units[i]) && i + 1 < units.length) {
          const glued = glueHeading(units[i], units[i + 1], layout, function (chunk) {
            return make(chunk, continued);
          });
          if (glued) {
            out.push(make(glued.chunk, continued));
            if (glued.rest) units.splice(i + 1, 1, glued.rest);
            else units.splice(i + 1, 1);
            i += 1;
            continued = true;
            continue;
          }
        }
        if (best < 1) best = 1;
        if (best === 1 && !pageContentFits(make(units[i], continued))) {
          if (layout === "verse" && units.length - i > 1) {
            best = Math.min(15, units.length - i);
            out.push(make(joinUnits(units.slice(i, i + best), layout), continued));
            i += best;
            continued = true;
            continue;
          }
          if (String(units[i]).length > 220) {
            splitLongUnit(units[i], layout, function (chunk) {
              return make(chunk, continued);
            }).forEach(function (piece, n) {
              out.push(make(piece, continued || n > 0));
            });
            i += 1;
            continued = true;
            continue;
          }
        }
        out.push(make(joinUnits(units.slice(i, i + best), layout), continued));
        i += best;
        continued = true;
      }
      return out;
    }

    function chunkText(text, limit, layout) {
      if (layout === "verse") {
        const raw = String(text || "").replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "");
        if (raw.length <= limit) return [raw];
        const parts = [];
        const lines = raw.split("\n");
        let buf = [];
        lines.forEach(function (line) {
          const trial = buf.concat([line]).join("\n");
          if (trial.length > limit && buf.length) {
            parts.push(buf.join("\n"));
            buf = [line];
          } else {
            buf.push(line);
          }
        });
        if (buf.length) parts.push(buf.join("\n"));
        return parts.length ? parts : [raw];
      }
      const cleaned = (text || "").replace(/\n{3,}/g, "\n\n").trim();
      if (cleaned.length <= limit) return [cleaned];
      const parts = [];
      const paras = cleaned.split(/\n\n/);
      let buf = "";
      const pushBuf = function () {
        if (buf.trim()) parts.push(buf.trim());
        buf = "";
      };
      for (let p = 0; p < paras.length; p += 1) {
        const para = paras[p];
        if (para.length > limit) {
          pushBuf();
          const words = para.split(/\s+/);
          let line = "";
          for (let w = 0; w < words.length; w += 1) {
            if ((line + " " + words[w]).trim().length > limit && line) {
              parts.push(line.trim());
              line = words[w];
            } else {
              line = (line + " " + words[w]).trim();
            }
          }
          if (line) buf = line;
        } else if ((buf + "\n\n" + para).trim().length > limit && buf) {
          pushBuf();
          buf = para;
        } else {
          buf = buf ? buf + "\n\n" + para : para;
        }
      }
      pushBuf();
      return parts.length ? parts : [cleaned];
    }

    function writingWithoutRadio(text) {
      if (window.parlorCampfire && window.parlorCampfire.strip) return window.parlorCampfire.strip(text);
      return String(text || "").replace(/\s*\[Radio:\s*[^\]]+\]/gi, "").trim();
    }

    function attachRadioTag(text, select) {
      let next = writingWithoutRadio(text);
      const song = window.parlorCampfire && select ? window.parlorCampfire.selectedSong(select) : null;
      if (song) next = (next ? next + "\n" : "") + window.parlorCampfire.tagFor(song.station, song.slug, song.title);
      return next.slice(0, 12000);
    }

    function paintPreview(host, title, body, category) {
      if (!host) return;
      const layout = category === "poetry" ? "verse" : "prose";
      const clean = writingWithoutRadio(body);
      const heading = escapeHtml(title || "Untitled");
      const rendered = layout === "verse"
        ? formatVerseHtml(clean)
        : '<div class="print-prose">' + formatProseHtml(clean, true) + "</div>";
      host.innerHTML = '<p class="page-kicker">' + escapeHtml(catLabel(category)) +
        '</p><h3 class="page-title">' + heading + "</h3>" + rendered;
    }

    function buildWorkPages(row) {
      const writing = writingWithoutRadio(row.body || row.content || "");
      const layout = active === "poetry" ? "verse" : "prose";
      const author = document.getElementById("ledger-name").textContent || "Member";
      const dated = formatDate(row.created_at);
      const kicker = catLabel(active);
      const title = row.title || "Untitled";
      const built = [{
        type: "title",
        kicker: kicker,
        title: title,
        text: author + (dated ? "\n\n" + dated : ""),
        imageUrl: displayMediaUrl(row.imageUrl || row.image_url)
      }];
      const canMeasure = prepareMeasure();
      const meta = { kicker: kicker, baseTitle: title };
      const pieces = canMeasure
        ? paginateText(writing, layout, meta)
        : chunkText(writing, layout === "verse" ? 720 : 980, layout).map(function (chunk, n) {
          return {
            type: "body",
            layout: layout,
            kicker: kicker,
            title: n === 0 ? title : title + " (cont.)",
            text: chunk,
            continued: n > 0
          };
        });
      built.push.apply(built, pieces);
      if (!isPhoneReader() && built.length % 2 === 1) {
        built.push({ type: "blank" });
      }
      return built;
    }

    function renderWorkPage(el, page, pageNumber) {
      if (!el) return;
      if (!page || page.type === "blank") {
        el.innerHTML = '<div class="page-inner"></div><div class="page-num">' + (pageNumber || "") + "</div>";
        return;
      }
      el.innerHTML = '<div class="page-inner">' + pageInnerHtml(page) + '</div><div class="page-num">' + pageNumber + "</div>";
    }

    function viewIndex() {
      if (isPhoneReader()) return workCursor;
      return workCursor - (workCursor % 2);
    }

    function renderWorkSpread() {
      const leftN = viewIndex();
      workCursor = leftN;
      const rightN = leftN + 1;
      renderWorkPage(document.getElementById("work-page-left"), workPages[leftN], leftN + 1);
      const rightEl = document.getElementById("work-page-right");
      const indicator = document.getElementById("work-page-indicator");
      if (isPhoneReader()) {
        rightEl.innerHTML = "";
        indicator.textContent = (leftN + 1) + " / " + workPages.length;
      } else {
        renderWorkPage(rightEl, workPages[rightN], rightN + 1);
        const last = Math.min(rightN + 1, workPages.length);
        indicator.textContent = (leftN + 1) + "–" + last + " / " + workPages.length;
      }
      document.getElementById("work-prev-page").disabled = leftN <= 0;
      document.getElementById("work-next-page").disabled = leftN + pageStep() >= workPages.length;
    }

    function runWorkFlip(direction) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const folio = document.getElementById("work-folio");
      const sheet = document.createElement("div");
      sheet.className = "flip-sheet " + (direction === "next" ? "next" : "prev");
      sheet.innerHTML = '<div class="flip-face"></div>';
      folio.appendChild(sheet);
      setTimeout(function () { sheet.remove(); }, isPhoneReader() ? 280 : 620);
    }

    function goWorkSpread(nextCursor, direction) {
      if (workFlipping) return;
      let next = nextCursor;
      if (!isPhoneReader()) next = next - (next % 2);
      if (next < 0 || next >= workPages.length || next === viewIndex()) return;
      workFlipping = true;
      runWorkFlip(direction);
      setTimeout(function () {
        workCursor = next;
        renderWorkSpread();
        workFlipping = false;
      }, isPhoneReader() ? 140 : 280);
    }

    function turnWork(direction) {
      const step = pageStep();
      const next = viewIndex() + (direction === "next" ? step : -step);
      goWorkSpread(next, direction);
    }

    async function paintWorkBook(row) {
      workCursor = 0;
      workPages = [];
      if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch (err) {}
      }
      await new Promise(function (resolve) {
        requestAnimationFrame(function () { requestAnimationFrame(resolve); });
      });
      workPages = buildWorkPages(row);
      renderWorkSpread();
    }

    function closeWorkModal() {
      document.getElementById("work-modal").hidden = true;
      if (workCard) workCard.classList.remove("is-reading");
      document.getElementById("work-reader").hidden = true;
      openWork = null;
      workPages = [];
      workCursor = 0;
    }

    function openWorkModal(row, commentId, options) {
      openWork = row;
      pendingWorkCommentId = commentId ? String(commentId) : "";
      const canEdit = isOwn && !(options && options.readOnly);
      const writing = row.body || row.content || "";
      const radio = window.parlorCampfire ? window.parlorCampfire.parse(writing) : null;
      document.getElementById("work-mode").textContent = canEdit ? "Your page" : "A page from this ledger";
      const title = document.getElementById("work-title");
      const body = document.getElementById("work-body");
      const titleEdit = document.getElementById("work-title-edit");
      const bodyEdit = document.getElementById("work-body-edit");
      const imageEdit = document.getElementById("work-image-edit");
      const drawerEdit = document.getElementById("work-drawer-edit");
      const drawerField = document.getElementById("work-drawer");
      const reader = document.getElementById("work-reader");
      title.value = row.title || "";
      body.value = writingWithoutRadio(writing);
      const workRadio = document.getElementById("work-radio");
      if (window.parlorCampfire && workRadio) {
        window.parlorCampfire.fillSelect(workRadio, radio ? (radio.station + "/" + radio.slug) : "");
      }
      const workPreview = document.getElementById("work-preview");
      const workPreviewToggle = document.getElementById("work-preview-toggle");
      if (workPreview) {
        workPreview.hidden = true;
        workPreview.replaceChildren();
      }
      if (workPreviewToggle) workPreviewToggle.textContent = "Preview the page";
      title.required = canEdit;
      body.required = canEdit;
      title.readOnly = !canEdit;
      body.readOnly = !canEdit;
      titleEdit.hidden = !canEdit;
      bodyEdit.hidden = !canEdit;
      if (imageEdit) imageEdit.hidden = !canEdit;
      if (drawerEdit) drawerEdit.hidden = !canEdit;
      if (drawerField) drawerField.value = normalizeCategory(row.category);
      const previewBar = document.getElementById("work-preview-bar");
      const radioEdit = document.getElementById("work-radio-edit");
      if (previewBar) previewBar.hidden = !canEdit;
      if (radioEdit) radioEdit.hidden = !canEdit;
      if (workPreview) workPreview.hidden = true;
      reader.hidden = canEdit;
      workImageRemoved = false;
      if (workImagePicker) {
        workImagePicker.clear();
        if (canEdit && row.imageUrl) workImagePicker.showUrl(row.imageUrl, "Photograph on this page");
      }
      if (workCard) workCard.classList.toggle("is-reading", !canEdit);
      document.getElementById("work-save").hidden = !canEdit;
      document.getElementById("work-delete").hidden = !canEdit;
      document.getElementById("work-date").textContent = formatDate(row.created_at);
      const modalHeart = document.getElementById("work-like");
      modalHeart.dataset.entryId = String(row.id);
      const modalCluster = modalHeart.closest(".pin-like-cluster");
      if (modalCluster) {
        modalCluster.dataset.entryId = String(row.id);
        const modalCount = modalCluster.querySelector(".pin-like-count");
        if (modalCount) modalCount.dataset.entryId = String(row.id);
      }
      paintHeartButton(modalHeart, Boolean(row.liked), Number(row.likeCount) || 0);
      const likeNote = document.getElementById("work-like-error");
      if (likeNote) likeNote.textContent = "";
      document.getElementById("work-comment-input").value = "";
      document.getElementById("work-modal").hidden = false;
      loadWorkComments(row.id);
      if (canEdit) title.focus();
      else paintWorkBook(row);
      const readerRadio = document.getElementById("work-radio-link");
      if (readerRadio) readerRadio.remove();
      if (!canEdit && radio && window.parlorCampfire) {
        const link = window.parlorCampfire.renderLink(radio);
        if (link) {
          link.id = "work-radio-link";
          const chrome = document.querySelector(".work-form-chrome");
          if (chrome) chrome.prepend(link);
        }
      }
    }

    function renderWorks() {
      listEl.replaceChildren();
      listEl.setAttribute("aria-busy", "false");
      if (!tabRows.length) {
        const empty = document.createElement("p");
        empty.className = "ledger-empty";
        empty.textContent = isOwn
          ? "Nothing bound here yet. Title a piece above and save it to this tab."
          : "This page of the ledger is still blank.";
        listEl.append(empty);
        return;
      }
      tabRows.forEach(function (row, index) {
        const item = document.createElement("article");
        item.className = "ledger-work";
        item.dataset.id = row.id;
        item.draggable = isOwn;
        if (isOwn) {
          const order = document.createElement("div");
          order.className = "ledger-order";
          const up = document.createElement("button");
          up.type = "button";
          up.dataset.move = "up";
          up.dataset.id = row.id;
          up.textContent = "▲";
          up.setAttribute("aria-label", "Move up");
          up.disabled = index === 0;
          const down = document.createElement("button");
          down.type = "button";
          down.dataset.move = "down";
          down.dataset.id = row.id;
          down.textContent = "▼";
          down.setAttribute("aria-label", "Move down");
          down.disabled = index === tabRows.length - 1;
          order.append(up, down);
          item.append(order);
        }
        const main = document.createElement("button");
        main.type = "button";
        main.className = "ledger-work-main";
        main.dataset.open = row.id;
        const copy = document.createElement("span");
        copy.className = "ledger-work-copy";
        const title = document.createElement("h3");
        title.className = "ledger-work-title";
        title.innerHTML = escapeHtml(row.title || "Untitled");
        const meta = document.createElement("p");
        meta.className = "ledger-work-meta";
        meta.textContent = (isOwn ? "Open to edit · " : "Open to read · ") + formatDate(row.created_at);
        copy.append(title, meta);
        main.append(copy);
        if (row.imageUrl) {
          const photo = document.createElement("img");
          photo.className = "ledger-work-photo";
          photo.src = row.imageUrl;
          photo.alt = "";
          photo.width = 88;
          photo.height = 66;
          photo.loading = "lazy";
          photo.decoding = "async";
          main.append(photo);
        }
        item.append(main);
        if (isOwn) {
          const move = document.createElement("div");
          move.className = "ledger-move";
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "ledger-move-toggle";
          toggle.dataset.moveDrawer = String(row.id);
          toggle.textContent = "Move to…";
          toggle.setAttribute("aria-expanded", "false");
          toggle.setAttribute("aria-label", "Move this page to another drawer");
          const picker = document.createElement("select");
          picker.className = "parlor-field ledger-move-picker";
          picker.dataset.movePick = String(row.id);
          picker.hidden = true;
          picker.setAttribute("aria-label", "Choose a drawer");
          CATS.forEach(function (cat) {
            const option = document.createElement("option");
            option.value = cat.id;
            option.textContent = cat.label;
            picker.append(option);
          });
          picker.value = normalizeCategory(row.category);
          move.append(toggle, picker);
          item.append(move);
        }
        item.append(createHeartButton(row));
        listEl.append(item);
      });
    }

    async function moveWork(id, dir) {
      const index = tabRows.findIndex(function (row) { return String(row.id) === String(id); });
      if (index < 0) return;
      const next = index + dir;
      if (next < 0 || next >= tabRows.length) return;
      const swap = tabRows[index];
      tabRows[index] = tabRows[next];
      tabRows[next] = swap;
      renderWorks();
      await persistOrder(tabRows);
    }

    async function moveEntryToDrawer(id, drawerId) {
      if (!isOwn) return;
      const row = tabRows.find(function (item) { return String(item.id) === String(id); });
      if (!row) return;
      const nextDrawer = normalizeCategory(drawerId);
      const nextCategory = categoryForDrawer(row.category, nextDrawer);
      if (normalizeCategory(row.category) === nextDrawer && String(row.category || "") === String(nextCategory)) {
        return;
      }
      if (errorEl) errorEl.textContent = "";
      try {
        const saved = await patchEntry(row.id, { category: nextCategory });
        if (saved && saved.created_at && row.created_at && String(saved.created_at) !== String(row.created_at)) {
          throw new Error("The page moved, but its date changed. Refresh and check the ledger.");
        }
        await showTab(nextDrawer);
        if (typeof mountRecentWritings === "function") await mountRecentWritings();
      } catch (err) {
        const detail = err && err.message ? err.message : "";
        if (nextDrawer === "essays" && (categoryCheckFailed(detail) || /category/i.test(detail))) {
          if (errorEl) errorEl.textContent = essaysNeedMigrationMessage();
        } else if (errorEl) {
          errorEl.textContent = detail || "The page would not move.";
        }
      }
    }

    async function showTab(category) {
      active = normalizeCategory(category);
      document.querySelectorAll(".ledger-tab").forEach(function (btn) {
        const on = btn.dataset.category === active;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-selected", on ? "true" : "false");
      });
      const composeCategory = document.getElementById("compose-category");
      if (composeCategory) composeCategory.value = active;
      if (errorEl) errorEl.textContent = "";
      try {
        tabRows = await fetchEntries(profile.user_id, active);
        tabRows.sort(function (a, b) {
          const ao = Number.isFinite(a.sort_order) ? a.sort_order : 9999;
          const bo = Number.isFinite(b.sort_order) ? b.sort_order : 9999;
          if (ao !== bo) return ao - bo;
          return String(a.created_at || "").localeCompare(String(b.created_at || ""));
        });
        await applyWorkLikes(tabRows, await loadWorkLikes(tabRows.map(function (row) { return row.id; })), currentUser && currentUser.id);
        renderWorks();
      } catch (err) {
        listEl.replaceChildren();
        listEl.setAttribute("aria-busy", "false");
        if (errorEl) {
          errorEl.textContent = "Run member_ledger.sql in Supabase, then refresh. " + (err.message || "");
        }
      }
    }

    document.getElementById("ledger-tabs").addEventListener("click", function (event) {
      const btn = event.target.closest(".ledger-tab");
      if (!btn) return;
      showTab(btn.dataset.category);
    });
    const composeCategoryField = document.getElementById("compose-category");
    if (composeCategoryField) {
      composeCategoryField.addEventListener("change", function () {
        showTab(composeCategoryField.value);
      });
    }

    const composeImagePicker = window.parlorBindImagePicker ? window.parlorBindImagePicker({
      input: document.getElementById("compose-image"),
      preview: document.getElementById("compose-image-preview"),
      thumb: document.getElementById("compose-image-thumb"),
      clearButton: document.getElementById("compose-image-clear"),
      errorEl: document.getElementById("compose-image-error"),
      emptyText: ""
    }) : null;
    const workImagePicker = window.parlorBindImagePicker ? window.parlorBindImagePicker({
      input: document.getElementById("work-image"),
      preview: document.getElementById("work-image-preview"),
      thumb: document.getElementById("work-image-thumb"),
      clearButton: document.getElementById("work-image-clear"),
      errorEl: document.getElementById("work-image-error"),
      emptyText: "",
      onClear: function () { workImageRemoved = true; }
    }) : null;

    compose.addEventListener("submit", async function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (!isOwn) return;
      const title = String(document.getElementById("compose-title").value || "").trim();
      const body = attachRadioTag(String(document.getElementById("compose-body").value || "").trim(), document.getElementById("compose-radio"));
      const composeCategory = document.getElementById("compose-category");
      if (composeCategory) active = normalizeCategory(composeCategory.value);
      if (!title || !writingWithoutRadio(body)) return;
      const imageFile = (document.getElementById("compose-image").files || [])[0] || null;
      if (imageFile && window.parlorValidateImageFile) {
        const problem = window.parlorValidateImageFile(imageFile);
        if (problem) {
          document.getElementById("compose-image-error").textContent = problem;
          return;
        }
      }
      const submit = document.getElementById("compose-submit");
      submit.disabled = true;
      const text = body.slice(0, 12000);
      const heading = title.slice(0, 160);
      const aliases = categoryAliases(active);
      try {
        let imageUrl = "";
        if (imageFile && window.parlorUploadMedia) {
          imageUrl = await window.parlorUploadMedia(imageFile, "entries");
        }
        let saved = null;
        let lastDetail = "";
        for (let a = 0; a < aliases.length && !saved; a += 1) {
          const withImage = function (payload) {
            if (imageUrl) payload.image_url = imageUrl;
            return payload;
          };
          const payloads = [
            withImage({
              user_id: currentUser.id,
              category: aliases[a],
              title: heading,
              body: text,
              content: text,
              sort_order: tabRows.length
            }),
            withImage({
              user_id: currentUser.id,
              category: aliases[a],
              title: heading,
              body: text,
              content: text
            })
          ];
          for (let i = 0; i < payloads.length && !saved; i += 1) {
            const res = await fetch(entriesUrl(), {
              method: "POST",
              headers: await window.parlorRestHeaders(),
              body: JSON.stringify(payloads[i])
            });
            if (res.ok) {
              const rows = await res.json();
              saved = (Array.isArray(rows) ? rows[0] : rows) || payloads[i];
              break;
            }
            lastDetail = await res.text();
            if (res.status !== 400 && lastDetail.indexOf("23514") < 0 && lastDetail.indexOf("category") < 0) {
              break;
            }
          }
        }
        if (!saved) {
          if (active === "essays" && (categoryCheckFailed(lastDetail) || /category/i.test(lastDetail))) {
            throw new Error(essaysNeedMigrationMessage());
          }
          throw new Error(lastDetail || "The page would not take the ink.");
        }
        compose.reset();
        if (composeCategory) composeCategory.value = active;
        if (composeImagePicker) composeImagePicker.clear();
        const composePreview = document.getElementById("compose-preview");
        if (composePreview) {
          composePreview.hidden = true;
          composePreview.replaceChildren();
        }
        const composeToggle = document.getElementById("compose-preview-toggle");
        if (composeToggle) composeToggle.textContent = "Preview the page";
        if (window.parlorCampfire) window.parlorCampfire.fillSelect(document.getElementById("compose-radio"));
        await showTab(active);
      } catch (err) {
        if (errorEl) errorEl.textContent = err.message || "The page would not take the ink.";
      } finally {
        submit.disabled = false;
      }
    });

    async function toggleWorkHeart(button) {
      const entryId = button && button.dataset.entryId;
      if (!entryId || !currentUser || !currentUser.id) return;
      if (button.dataset.busy === "1") return;
      const liked = button.dataset.liked === "1";
      const count = Number(button.dataset.count || 0) || 0;
      const nextLiked = !liked;
      const nextCount = Math.max(0, count + (nextLiked ? 1 : -1));
      const note = document.getElementById("work-like-error");
      if (note) note.textContent = "";
      if (errorEl && document.getElementById("work-modal").hidden) errorEl.textContent = "";
      button.dataset.busy = "1";
      paintHeartsFor(entryId, nextLiked, nextCount);
      if (window.parlorToggleLiker) window.parlorToggleLiker("work", entryId, currentUser.id, nextLiked);
      if (nextLiked) {
        button.classList.remove("is-pop");
        void button.offsetWidth;
        button.classList.add("is-pop");
      }
      try {
        if (nextLiked) await likeWork(entryId, currentUser.id);
        else await unlikeWork(entryId, currentUser.id);
        const row = tabRows.find(function (item) { return String(item.id) === String(entryId); });
        if (row) {
          row.liked = nextLiked;
          row.likeCount = nextCount;
        }
        if (openWork && String(openWork.id) === String(entryId)) {
          openWork.liked = nextLiked;
          openWork.likeCount = nextCount;
        }
      } catch (err) {
        paintHeartsFor(entryId, liked, count);
        if (window.parlorToggleLiker) window.parlorToggleLiker("work", entryId, currentUser.id, liked);
        const msg = err.message || "The heart would not hold.";
        if (note) note.textContent = msg;
        if (errorEl && document.getElementById("work-modal").hidden) errorEl.textContent = msg;
      } finally {
        button.dataset.busy = "0";
      }
    }

    listEl.addEventListener("click", async function (event) {
      const heartCount = event.target.closest(".pin-like-count");
      if (heartCount) {
        event.preventDefault();
        event.stopPropagation();
        if (window.parlorOpenHeartList) {
          await window.parlorOpenHeartList(heartCount, "work", heartCount.dataset.entryId);
        }
        return;
      }
      const heart = event.target.closest(".pin-like");
      if (heart) {
        event.preventDefault();
        event.stopPropagation();
        await toggleWorkHeart(heart);
        return;
      }
      const mover = event.target.closest("[data-move]");
      if (mover && isOwn) {
        event.preventDefault();
        await moveWork(mover.dataset.id, mover.dataset.move === "up" ? -1 : 1);
        return;
      }
      const moveToggle = event.target.closest("[data-move-drawer]");
      if (moveToggle && isOwn) {
        event.preventDefault();
        event.stopPropagation();
        const host = moveToggle.closest(".ledger-move");
        const picker = host && host.querySelector("[data-move-pick]");
        if (!picker) return;
        const open = picker.hidden;
        listEl.querySelectorAll("[data-move-pick]").forEach(function (field) {
          field.hidden = true;
        });
        listEl.querySelectorAll("[data-move-drawer]").forEach(function (btn) {
          btn.setAttribute("aria-expanded", "false");
        });
        picker.hidden = !open;
        moveToggle.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) picker.focus();
        return;
      }
      if (event.target.closest("[data-move-pick]")) {
        event.stopPropagation();
        return;
      }
      const opener = event.target.closest("[data-open]");
      if (!opener) return;
      const row = tabRows.find(function (item) { return String(item.id) === String(opener.dataset.open); });
      if (row) openWorkModal(row);
    });
    listEl.addEventListener("change", async function (event) {
      const picker = event.target.closest("[data-move-pick]");
      if (!picker || !isOwn) return;
      await moveEntryToDrawer(picker.dataset.movePick, picker.value);
    });

    let dragId = "";
    listEl.addEventListener("dragstart", function (event) {
      if (event.target.closest(".pin-like") || event.target.closest(".pin-like-count") || event.target.closest(".pin-like-cluster") || event.target.closest(".ledger-move")) {
        event.preventDefault();
        return;
      }
      const item = event.target.closest(".ledger-work");
      if (!isOwn || !item) return;
      dragId = item.dataset.id;
      event.dataTransfer.effectAllowed = "move";
    });
    listEl.addEventListener("dragover", function (event) {
      if (!isOwn || !dragId) return;
      event.preventDefault();
    });
    listEl.addEventListener("drop", async function (event) {
      const item = event.target.closest(".ledger-work");
      if (!isOwn || !item || !dragId) return;
      event.preventDefault();
      const from = tabRows.findIndex(function (row) { return String(row.id) === String(dragId); });
      const to = tabRows.findIndex(function (row) { return String(row.id) === String(item.dataset.id); });
      dragId = "";
      if (from < 0 || to < 0 || from === to) return;
      const moved = tabRows.splice(from, 1)[0];
      tabRows.splice(to, 0, moved);
      renderWorks();
      await persistOrder(tabRows);
    });

    const workModal = document.getElementById("work-modal");
    document.getElementById("work-comment-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!openWork) return;
      const input = document.getElementById("work-comment-input");
      const text = String(input.value || "").trim();
      if (!text) return;
      const submit = document.getElementById("work-comment-submit");
      const note = document.getElementById("work-comment-error");
      submit.disabled = true;
      note.textContent = "";
      try {
        await postWorkComment(text);
        input.value = "";
        await loadWorkComments(openWork.id);
      } catch (err) {
        note.textContent = err.message || "The word would not hold.";
      } finally {
        submit.disabled = false;
      }
    });
    document.getElementById("work-close").addEventListener("click", closeWorkModal);
    document.getElementById("work-like").addEventListener("click", async function (event) {
      event.preventDefault();
      event.stopPropagation();
      await toggleWorkHeart(event.currentTarget);
    });
    const workHeartCount = document.querySelector("#work-modal .pin-like-count");
    if (workHeartCount) {
      workHeartCount.addEventListener("click", async function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (window.parlorOpenHeartList) {
          await window.parlorOpenHeartList(event.currentTarget, "work", event.currentTarget.dataset.entryId);
        }
      });
    }
    document.getElementById("work-comment-list").addEventListener("click", async function (event) {
      const mendBtn = event.target.closest(".work-comment-mend");
      if (mendBtn) {
        const item = mendBtn.closest(".work-comment-item");
        const textEl = item && item.querySelector(".work-comment-text");
        if (!item || !textEl || item.classList.contains("is-mending")) return;
        item.classList.add("is-mending");
        const field = document.createElement("textarea");
        field.className = "parlor-field work-comment-mend-field";
        field.rows = 3;
        field.maxLength = 600;
        field.value = textEl.textContent || "";
        const actions = document.createElement("div");
        actions.className = "work-comment-reply-actions";
        const save = document.createElement("button");
        save.type = "button";
        save.className = "ledger-write work-comment-mend-save";
        save.textContent = "Keep";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "work-comment-mend-cancel";
        cancel.textContent = "Leave it";
        actions.append(save, cancel);
        textEl.replaceWith(field);
        field.after(actions);
        field.focus();
        return;
      }
      const saveMend = event.target.closest(".work-comment-mend-save");
      if (saveMend) {
        const item = saveMend.closest(".work-comment-item");
        const field = item && item.querySelector(".work-comment-mend-field");
        const text = field ? String(field.value || "").trim() : "";
        const note = document.getElementById("work-comment-error");
        if (!item || !item.dataset.commentId || !text) return;
        try {
          const res = await fetch(
            commentsUrlLocal() + "?id=eq." + encodeURIComponent(item.dataset.commentId),
            {
              method: "PATCH",
              headers: await window.parlorRestHeaders(),
              body: JSON.stringify({ comment: text.slice(0, 600) })
            }
          );
          if (!res.ok) throw new Error((await res.text()) || "The word would not take the mend.");
          if (openWork) await loadWorkComments(openWork.id);
        } catch (err) {
          if (note) note.textContent = err.message || "The word would not take the mend.";
        }
        return;
      }
      const cancelMend = event.target.closest(".work-comment-mend-cancel");
      if (cancelMend) {
        if (openWork) await loadWorkComments(openWork.id);
        return;
      }
      const dropBtn = event.target.closest(".work-comment-drop");
      if (dropBtn) {
        const item = dropBtn.closest(".work-comment-item");
        const note = document.getElementById("work-comment-error");
        if (!item || !item.dataset.commentId) return;
        dropBtn.disabled = true;
        try {
          const res = await fetch(
            commentsUrlLocal() + "?id=eq." + encodeURIComponent(item.dataset.commentId),
            { method: "DELETE", headers: await window.parlorRestHeaders() }
          );
          if (!res.ok) throw new Error((await res.text()) || "The word would not come down.");
          if (openWork) await loadWorkComments(openWork.id);
        } catch (err) {
          if (note) note.textContent = err.message || "The word would not come down.";
          dropBtn.disabled = false;
        }
        return;
      }
      const replyBtn = event.target.closest(".work-comment-reply");
      if (replyBtn) {
        document.querySelectorAll("#work-comment-list .work-comment-reply-form").forEach(function (form) {
          form.hidden = true;
        });
        const item = replyBtn.closest(".work-comment-item");
        const form = item && item.querySelector(".work-comment-reply-form");
        if (form) {
          form.hidden = false;
          const field = form.querySelector("textarea");
          if (field) field.focus();
        }
        return;
      }
      const cancel = event.target.closest(".work-comment-cancel");
      if (cancel) {
        const form = cancel.closest(".work-comment-reply-form");
        if (form) form.hidden = true;
        return;
      }
      const more = event.target.closest(".work-comment-more");
      if (more) {
        const threadId = more.dataset.threadId;
        if (threadId) expandedWorkThreads[threadId] = !expandedWorkThreads[threadId];
        renderWorkComments(workCommentRows);
      }
    });
    document.getElementById("work-comment-list").addEventListener("submit", async function (event) {
      const form = event.target.closest(".work-comment-reply-form");
      if (!form || !openWork) return;
      event.preventDefault();
      const input = form.querySelector("textarea");
      const submit = form.querySelector("button[type='submit']");
      const note = document.getElementById("work-comment-error");
      const text = input ? String(input.value || "").trim() : "";
      if (!text) return;
      if (submit) submit.disabled = true;
      note.textContent = "";
      try {
        const parentId = form.dataset.parentId || "";
        await postWorkComment(text, parentId);
        const parentItem = form.closest(".work-comment-item");
        const threadRoot = parentItem && parentItem.closest("#work-comment-list > .work-comment-item");
        if (threadRoot && threadRoot.dataset.commentId) {
          expandedWorkThreads[threadRoot.dataset.commentId] = true;
        }
        await loadWorkComments(openWork.id);
      } catch (err) {
        note.textContent = err.message || "The word would not hold.";
      } finally {
        if (submit) submit.disabled = false;
      }
    });
    workModal.addEventListener("click", function (event) {
      if (event.target === workModal) closeWorkModal();
    });
    document.getElementById("work-prev-page").addEventListener("click", function () { turnWork("prev"); });
    document.getElementById("work-next-page").addEventListener("click", function () { turnWork("next"); });
    document.getElementById("work-page-left").addEventListener("click", function () {
      if (isPhoneReader()) return;
      turnWork("prev");
    });
    document.getElementById("work-page-right").addEventListener("click", function () {
      if (isPhoneReader()) return;
      turnWork("next");
    });
    (function bindWorkSwipe() {
      const folio = document.getElementById("work-folio");
      let startX = 0;
      let startY = 0;
      folio.addEventListener("touchstart", function (e) {
        if (!e.changedTouches[0]) return;
        startX = e.changedTouches[0].clientX;
        startY = e.changedTouches[0].clientY;
      }, { passive: true });
      folio.addEventListener("touchend", function (e) {
        if (!workCard || !workCard.classList.contains("is-reading")) return;
        const touch = e.changedTouches[0];
        if (!touch) return;
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
        if (dx < 0) turnWork("next");
        else turnWork("prev");
      }, { passive: true });
    })();
    window.addEventListener("keydown", function (e) {
      if (document.getElementById("work-modal").hidden) return;
      if (!workCard || !workCard.classList.contains("is-reading")) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      if (e.key === "ArrowRight") { e.preventDefault(); turnWork("next"); }
      if (e.key === "ArrowLeft") { e.preventDefault(); turnWork("prev"); }
      if (e.key === "Escape") { e.preventDefault(); closeWorkModal(); }
    });
    let workReflowTimer = null;
    workPhoneQuery.addEventListener("change", function () {
      if (!openWork || !workCard || !workCard.classList.contains("is-reading")) return;
      clearTimeout(workReflowTimer);
      workReflowTimer = setTimeout(function () { paintWorkBook(openWork); }, 180);
    });
    document.getElementById("work-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!isOwn || !openWork) return;
      const title = String(document.getElementById("work-title").value || "").trim();
      const body = attachRadioTag(String(document.getElementById("work-body").value || "").trim(), document.getElementById("work-radio"));
      if (!title || !writingWithoutRadio(body)) return;
      const imageFile = (document.getElementById("work-image").files || [])[0] || null;
      if (imageFile && window.parlorValidateImageFile) {
        const problem = window.parlorValidateImageFile(imageFile);
        if (problem) {
          document.getElementById("work-image-error").textContent = problem;
          return;
        }
      }
      const save = document.getElementById("work-save");
      save.disabled = true;
      try {
        const payload = {
          title: title.slice(0, 160),
          body: body.slice(0, 12000),
          content: body.slice(0, 12000)
        };
        const drawerField = document.getElementById("work-drawer");
        const nextDrawer = drawerField ? normalizeCategory(drawerField.value) : active;
        const nextCategory = categoryForDrawer(openWork.category, nextDrawer);
        if (String(openWork.category || "") !== String(nextCategory)) {
          payload.category = nextCategory;
        }
        if (imageFile && window.parlorUploadMedia) {
          payload.image_url = await window.parlorUploadMedia(imageFile, "entries");
        } else if (workImageRemoved) {
          payload.image_url = null;
        }
        await patchEntry(openWork.id, payload);
        closeWorkModal();
        await showTab(payload.category ? nextDrawer : active);
        if (typeof mountRecentWritings === "function") await mountRecentWritings();
      } catch (err) {
        const detail = err && err.message ? err.message : "";
        const drawerField = document.getElementById("work-drawer");
        const movingToEssays = drawerField && normalizeCategory(drawerField.value) === "essays";
        if (errorEl) {
          errorEl.textContent = movingToEssays && (categoryCheckFailed(detail) || /category/i.test(detail))
            ? essaysNeedMigrationMessage()
            : (detail || "The page would not hold.");
        }
      } finally {
        save.disabled = false;
      }
    });
    document.getElementById("work-delete").addEventListener("click", async function () {
      if (!isOwn || !openWork) return;
      if (!window.confirm("Take this page out of the ledger?")) return;
      const res = await fetch(entriesUrl() + "?id=eq." + encodeURIComponent(openWork.id), {
        method: "DELETE",
        headers: await window.parlorRestHeaders()
      });
      if (!res.ok) {
        if (errorEl) errorEl.textContent = (await res.text()) || "The page would not come out.";
        return;
      }
      closeWorkModal();
      await showTab(active);
    });

    const profileModal = document.getElementById("profile-modal");
    const profileForm = document.getElementById("profile-form");
    const profileError = document.getElementById("profile-error");
    let profilePreviewUrls = [];

    function forgetProfilePreviews() {
      profilePreviewUrls.forEach(function (url) {
        try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ }
      });
      profilePreviewUrls = [];
    }

    function paintAvatarPreview(url) {
      const face = document.getElementById("profile-avatar-preview");
      const safe = displayMediaUrl(url) || (/^blob:/i.test(String(url || "")) ? url : "");
      if (safe) {
        face.src = safe;
        face.classList.remove("is-empty");
      } else {
        face.removeAttribute("src");
        face.classList.add("is-empty");
      }
    }

    function paintBannerPreview(url) {
      paintBanner(document.getElementById("profile-banner-preview"), url);
      const el = document.getElementById("profile-banner-preview");
      if (!displayMediaUrl(url) && /^blob:/i.test(String(url || ""))) {
        el.style.backgroundImage =
          "linear-gradient(180deg, rgba(44,26,18,0.15), rgba(44,26,18,0.55)), url(\"" + url + "\")";
        el.classList.add("has-photo");
      }
    }

    function fillProfileForm() {
      forgetProfilePreviews();
      document.getElementById("profile-bio").value = profile.bio || "";
      document.getElementById("profile-avatar").value = profile.avatar_url || "";
      document.getElementById("profile-banner").value = profile.background_url || "";
      document.getElementById("profile-avatar-file").value = "";
      document.getElementById("profile-banner-file").value = "";
      if (profileError) profileError.textContent = "";
      paintAvatarPreview(profile.avatar_url);
      paintBannerPreview(profile.background_url);
    }

    function closeProfileModal() {
      profileModal.hidden = true;
      forgetProfilePreviews();
      document.getElementById("profile-avatar-file").value = "";
      document.getElementById("profile-banner-file").value = "";
    }

    // Weekly digest switch (parlor_email_prefs; members can change only their own row).
    const digestBox = document.getElementById("digest-optin");
    const digestStatus = document.getElementById("digest-status");
    function prefsUrl() {
      const cfg = window.PARLOR_CONFIG || {};
      return String(cfg.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/parlor_email_prefs";
    }
    function paintDigestStatus(message, isError) {
      if (!digestStatus) return;
      digestStatus.textContent = message || "";
      digestStatus.classList.toggle("is-error", Boolean(isError));
    }
    async function loadDigestPref() {
      if (!digestBox || !isOwn) return;
      paintDigestStatus("");
      try {
        const res = await fetch(prefsUrl() + "?select=weekly_digest&user_id=eq." + encodeURIComponent(currentUser.id), {
          method: "GET",
          headers: await window.parlorRestHeaders()
        });
        if (!res.ok) return;
        const rows = await res.json();
        digestBox.checked = Boolean(Array.isArray(rows) && rows[0] && rows[0].weekly_digest);
      } catch (err) {
        console.warn(err);
      }
    }
    async function saveDigestPref(on) {
      const headers = await window.parlorRestHeaders();
      const stamp = new Date().toISOString();
      let res = await fetch(prefsUrl() + "?select=user_id&user_id=eq." + encodeURIComponent(currentUser.id), {
        method: "PATCH",
        headers: headers,
        body: JSON.stringify({ weekly_digest: on, updated_at: stamp })
      });
      if (!res.ok) throw new Error(await res.text());
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length) return;
      res = await fetch(prefsUrl(), {
        method: "POST",
        headers: Object.assign({}, headers, { Prefer: "return=minimal" }),
        body: JSON.stringify({ user_id: currentUser.id, weekly_digest: on, updated_at: stamp })
      });
      if (!res.ok) throw new Error(await res.text());
    }
    if (digestBox) {
      digestBox.addEventListener("change", async function () {
        const on = digestBox.checked;
        digestBox.disabled = true;
        paintDigestStatus("Saving…");
        try {
          await saveDigestPref(on);
          paintDigestStatus(on ? "Saved. Look for it on Sunday." : "Saved. No digest will be sent.");
        } catch (err) {
          console.warn(err);
          digestBox.checked = !on;
          paintDigestStatus("That did not save. Try again in a moment.", true);
        } finally {
          digestBox.disabled = false;
        }
      });
    }

    editBtn.addEventListener("click", function () {
      fillProfileForm();
      loadDigestPref();
      profileModal.hidden = false;
      document.getElementById("profile-bio").focus();
    });
    document.getElementById("profile-cancel").addEventListener("click", closeProfileModal);
    profileModal.addEventListener("click", function (event) {
      if (event.target === profileModal) closeProfileModal();
    });
    document.getElementById("profile-avatar-file").addEventListener("change", function () {
      const file = this.files && this.files[0];
      if (!file) return;
      if (window.parlorValidateImageFile) {
        const problem = window.parlorValidateImageFile(file);
        if (problem) {
          if (profileError) profileError.textContent = problem;
          this.value = "";
          return;
        }
      }
      const blob = URL.createObjectURL(file);
      profilePreviewUrls.push(blob);
      paintAvatarPreview(blob);
      if (profileError) profileError.textContent = "";
    });
    document.getElementById("profile-banner-file").addEventListener("change", function () {
      const file = this.files && this.files[0];
      if (!file) return;
      if (window.parlorValidateImageFile) {
        const problem = window.parlorValidateImageFile(file);
        if (problem) {
          if (profileError) profileError.textContent = problem;
          this.value = "";
          return;
        }
      }
      const blob = URL.createObjectURL(file);
      profilePreviewUrls.push(blob);
      paintBannerPreview(blob);
      if (profileError) profileError.textContent = "";
    });
    document.getElementById("profile-avatar").addEventListener("input", function () {
      if (document.getElementById("profile-avatar-file").files.length) return;
      paintAvatarPreview(this.value);
    });
    document.getElementById("profile-banner").addEventListener("input", function () {
      if (document.getElementById("profile-banner-file").files.length) return;
      paintBannerPreview(this.value);
    });
    profileForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!isOwn) return;
      const bio = String(document.getElementById("profile-bio").value || "").trim().slice(0, 480);
      let avatarUrl = String(document.getElementById("profile-avatar").value || "").trim();
      let bannerUrl = String(document.getElementById("profile-banner").value || "").trim();
      const avatarFile = document.getElementById("profile-avatar-file").files[0];
      const bannerFile = document.getElementById("profile-banner-file").files[0];
      const submit = document.getElementById("profile-submit");
      submit.disabled = true;
      if (profileError) profileError.textContent = "";
      try {
        if (avatarFile) {
          if (window.parlorSaveAvatar) {
            avatarUrl = await window.parlorSaveAvatar(avatarFile);
          } else {
            avatarUrl = await window.parlorUploadMedia(avatarFile, "avatars");
          }
        }
        if (bannerFile) {
          bannerUrl = await window.parlorUploadMedia(bannerFile, "banners");
        }
        const payloads = [
          { bio: bio, avatar_url: avatarUrl, background_url: bannerUrl, username: profile.username || window.parlorDisplayName(currentUser) },
          { bio: bio, avatar_url: avatarUrl, username: profile.username || window.parlorDisplayName(currentUser) }
        ];
        let saved = null;
        let lastDetail = "";
        for (let i = 0; i < payloads.length; i += 1) {
          const res = await fetch(
            window.parlorProfilesUrl() + "?user_id=eq." + encodeURIComponent(currentUser.id),
            {
              method: "PATCH",
              headers: await window.parlorRestHeaders(),
              body: JSON.stringify(payloads[i])
            }
          );
          if (res.ok) {
            const rows = await res.json();
            saved = (Array.isArray(rows) && rows[0]) || payloads[i];
            break;
          }
          lastDetail = await res.text();
        }
        if (!saved) throw new Error(lastDetail || "The likeness would not take.");
        profile.bio = saved.bio != null ? saved.bio : bio;
        profile.avatar_url = saved.avatar_url != null ? saved.avatar_url : avatarUrl;
        profile.background_url = saved.background_url != null ? saved.background_url : bannerUrl;
        paintProfile(profile);
        await window.parlorMountChrome(currentUser, "ledger");
        closeProfileModal();
      } catch (err) {
        const message = err.message || "The likeness would not take.";
        if (profileError) profileError.textContent = message;
        if (errorEl) errorEl.textContent = message;
      } finally {
        submit.disabled = false;
      }
    });

    async function fetchEntryById(entryId) {
      if (!entryId) return null;
      const headers = await window.parlorRestHeaders();
      const attempts = [
        "?select=id,user_id,category,title,body,content,image_url,created_at",
        "?select=id,user_id,category,title,body,content,created_at",
        "?select=id,user_id,category,title,body,created_at",
        "?select=*"
      ];
      for (let i = 0; i < attempts.length; i += 1) {
        const res = await fetch(
          entriesUrl() + attempts[i] + "&id=eq." + encodeURIComponent(entryId) + "&limit=1",
          { method: "GET", headers: headers }
        );
        if (!res.ok) continue;
        const rows = await res.json();
        const row = Array.isArray(rows) ? rows[0] : null;
        if (!row) return null;
        return {
          id: row.id,
          user_id: row.user_id,
          category: row.category,
          title: row.title || row.name || "Untitled",
          body: row.body || row.content || row.note || row.text || "",
          imageUrl: displayMediaUrl(row.image_url),
          created_at: row.created_at,
          sort_order: Number(row.sort_order),
          likeCount: 0,
          liked: false
        };
      }
      return null;
    }

    async function openLinkedWork() {
      const params = new URLSearchParams(location.search);
      const workId = String(params.get("work") || "").trim();
      const hash = String(location.hash || "");
      const commentId = String(params.get("comment") || (hash.indexOf("#comment-") === 0 ? hash.replace(/^#comment-/, "") : "")).trim();
      if (!workId) return;
      let row = tabRows.find(function (item) { return String(item.id) === workId; });
      if (!row) {
        row = await fetchEntryById(workId);
        if (row && String(row.user_id) !== String(profile.user_id)) row = null;
        if (row) {
          const cat = normalizeCategory(row.category);
          if (cat !== active) await showTab(cat);
          row = tabRows.find(function (item) { return String(item.id) === workId; }) || row;
        }
      }
      if (!row) return;
      try {
        const likedRows = await loadWorkLikes([row.id]);
        applyWorkLikes([row], likedRows, currentUser && currentUser.id);
      } catch (err) {
        console.warn(err);
      }
      let card = null;
      listEl.querySelectorAll(".ledger-work").forEach(function (item) {
        if (!card && String(item.dataset.id) === String(row.id)) card = item;
      });
      if (card) {
        card.classList.add("is-target");
        card.scrollIntoView({ behavior: "smooth", block: commentId ? "center" : "start" });
      }
      if (commentId) openWorkModal(row, commentId, { readOnly: true });
    }

    function bindPreviewToggle(toggleId, previewId, titleId, bodyId, categoryFn) {
      const toggle = document.getElementById(toggleId);
      const preview = document.getElementById(previewId);
      if (!toggle || !preview) return;
      toggle.addEventListener("click", function () {
        const open = preview.hidden;
        preview.hidden = !open;
        toggle.textContent = open ? "Hide the preview" : "Preview the page";
        if (open) {
          paintPreview(
            preview,
            String((document.getElementById(titleId) || {}).value || "").trim(),
            String((document.getElementById(bodyId) || {}).value || ""),
            categoryFn()
          );
        }
      });
    }

    bindPreviewToggle("compose-preview-toggle", "compose-preview", "compose-title", "compose-body", function () {
      const picker = document.getElementById("compose-category");
      return picker ? normalizeCategory(picker.value) : active;
    });
    bindPreviewToggle("work-preview-toggle", "work-preview", "work-title", "work-body", function () {
      return openWork ? normalizeCategory(openWork.category) : active;
    });

    function recentOpenStored() {
      try {
        return localStorage.getItem("talon-ledger-recent-open") === "1";
      } catch (err) {
        return false;
      }
    }

    function setRecentOpen(open) {
      const toggle = document.getElementById("ledger-recent-toggle");
      const body = document.getElementById("ledger-recent-body");
      if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (body) body.hidden = !open;
      try {
        localStorage.setItem("talon-ledger-recent-open", open ? "1" : "0");
      } catch (err) { /* ignore */ }
    }

    async function mountRecentWritings() {
      const host = document.getElementById("ledger-recent");
      const list = document.getElementById("ledger-recent-list");
      const status = document.getElementById("ledger-recent-status");
      const toggle = document.getElementById("ledger-recent-toggle");
      if (!host || !list) return;
      setRecentOpen(recentOpenStored());
      if (toggle && !toggle.dataset.bound) {
        toggle.dataset.bound = "1";
        toggle.addEventListener("click", function () {
          setRecentOpen(toggle.getAttribute("aria-expanded") !== "true");
        });
      }
      let filter = "all";
      let rows = [];

      function catName(raw) {
        const id = normalizeCategory(raw);
        const found = CATS.find(function (item) { return item.id === id; });
        return found ? found.label : "Piece";
      }

      function paint() {
        list.replaceChildren();
        const shown = rows.filter(function (row) {
          return filter === "all" || normalizeCategory(row.category) === filter;
        }).slice(0, 8);
        if (!shown.length) {
          const empty = document.createElement("li");
          empty.className = "ledger-recent-empty";
          empty.textContent = "No pages in this drawer just now.";
          list.append(empty);
          return;
        }
        shown.forEach(function (row) {
          const item = document.createElement("li");
          const link = document.createElement("a");
          const tab = normalizeCategory(row.category);
          const who = row.username || row.user_id || "";
          link.href = "member.html?user=" + encodeURIComponent(who) +
            "&tab=" + encodeURIComponent(tab) +
            "&work=" + encodeURIComponent(String(row.id));
          link.className = "ledger-recent-link";
          const title = document.createElement("span");
          title.className = "ledger-recent-title";
          title.textContent = row.title || "Untitled";
          const meta = document.createElement("span");
          meta.className = "ledger-recent-meta";
          meta.textContent = (row.username || "A member") + " · " + catName(row.category) +
            (row.created_at ? " · " + formatDate(row.created_at) : "");
          link.append(title, meta);
          item.append(link);
          list.append(item);
        });
      }

      host.querySelectorAll(".ledger-recent-filter").forEach(function (btn) {
        btn.addEventListener("click", function () {
          filter = btn.dataset.recent || "all";
          host.querySelectorAll(".ledger-recent-filter").forEach(function (other) {
            const on = other === btn;
            other.classList.toggle("is-active", on);
            other.setAttribute("aria-pressed", on ? "true" : "false");
          });
          paint();
        });
      });

      try {
        const headers = await window.parlorRestHeaders();
        const attempts = [
          "?select=id,user_id,category,title,created_at&order=created_at.desc&limit=40",
          "?select=id,user_id,category,title,created_at&order=created_at.desc"
        ];
        let loaded = [];
        for (let i = 0; i < attempts.length; i += 1) {
          const res = await fetch(entriesUrl() + attempts[i], { method: "GET", headers: headers });
          if (!res.ok) continue;
          loaded = await res.json();
          break;
        }
        const entries = Array.isArray(loaded) ? loaded : [];
        const ids = [];
        const seen = {};
        entries.forEach(function (row) {
          if (row && row.user_id && !seen[row.user_id]) {
            seen[row.user_id] = true;
            ids.push(row.user_id);
          }
        });
        const names = {};
        if (ids.length && window.parlorProfilesUrl) {
          const encoded = ids.map(function (id) { return encodeURIComponent(String(id)); }).join(",");
          const res = await fetch(
            window.parlorProfilesUrl() + "?select=user_id,username,revoked&user_id=in.(" + encoded + ")",
            { method: "GET", headers: headers }
          );
          if (res.ok) {
            const profiles = await res.json();
            (Array.isArray(profiles) ? profiles : []).forEach(function (row) {
              if (row && row.user_id && !row.revoked) names[String(row.user_id)] = row.username || "";
            });
          }
        }
        rows = entries.filter(function (row) {
          return row && row.id && names[String(row.user_id)];
        }).map(function (row) {
          row.username = names[String(row.user_id)];
          return row;
        });
        if (status) status.textContent = "";
        paint();
      } catch (err) {
        console.warn(err);
        if (status) status.textContent = "Recent writings could not be opened just now.";
      }
    }

    if (window.parlorCampfire) {
      window.parlorCampfire.fillSelect(document.getElementById("compose-radio"));
      window.parlorCampfire.fillSelect(document.getElementById("work-radio"));
    }
    await mountRecentWritings();
    await showTab(active);
    await openLinkedWork();
  });
})();
