(function () {
  const REPLY_PREVIEW = 2;
  const HEART_MARK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.2-4.35-9.3-8.22C1.2 8.9 2.4 5.6 5.5 4.7c1.85-.54 3.7.18 4.7 1.7 1-1.52 2.85-2.24 4.7-1.7 3.1.9 4.3 4.2 2.8 7.08C19.2 15.65 12 20 12 20z"/></svg>';

  const likerStore = {};
  let heartPop = null;
  let heartPopAnchor = null;
  let avatarCache = null;

  function escapeHtml(value) {
    if (typeof window.parlorEscape === "function") return window.parlorEscape(value);
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function memberHref(username, userId) {
    const name = String(username || "").trim();
    if (name && typeof window.parlorMemberHref === "function") return window.parlorMemberHref(name);
    if (name) return "member.html?user=" + encodeURIComponent(name);
    if (userId) return "member.html?user=" + encodeURIComponent(String(userId));
    return "member.html";
  }

  function commentId(row) {
    return row && row.id != null ? String(row.id) : "";
  }

  function parentId(row) {
    const value = row && (row.parentId != null ? row.parentId : row.parent_id);
    if (value == null || value === "") return "";
    return String(value);
  }

  function createdMs(row) {
    return Date.parse((row && (row.created || row.created_at)) || "") || 0;
  }

  window.parlorCommentParentId = parentId;

  window.parlorBuildCommentThreads = function (comments) {
    const rows = (comments || []).slice().sort(function (a, b) {
      return createdMs(a) - createdMs(b);
    });
    const byId = {};
    rows.forEach(function (row) {
      const id = commentId(row);
      if (id) byId[id] = row;
    });

    function rootId(row, seen) {
      const id = commentId(row);
      const parent = parentId(row);
      if (!parent || !byId[parent] || (seen && seen[id])) return id;
      const nextSeen = seen || {};
      nextSeen[id] = true;
      return rootId(byId[parent], nextSeen);
    }

    const threads = [];
    const threadByRoot = {};
    rows.forEach(function (row) {
      const id = commentId(row);
      const root = rootId(row);
      if (!root || root === id || !byId[root]) {
        const thread = { comment: row, replies: [] };
        threads.push(thread);
        if (id) threadByRoot[id] = thread;
      }
    });
    rows.forEach(function (row) {
      const id = commentId(row);
      const root = rootId(row);
      if (!root || root === id || !threadByRoot[root]) return;
      const parent = byId[parentId(row)];
      threadByRoot[root].replies.push({
        comment: row,
        replyToAuthor: (parent && (parent.author || parent.username)) || "",
        nested: parentId(row) !== root
      });
    });
    return threads;
  };

  window.parlorReplyPreviewCount = function () {
    return REPLY_PREVIEW;
  };

  window.parlorRememberLikers = function (kind, targetId, userIds) {
    const key = String(kind || "") + ":" + String(targetId || "");
    const unique = [];
    const seen = {};
    (userIds || []).forEach(function (id) {
      const value = String(id || "");
      if (!value || seen[value]) return;
      seen[value] = true;
      unique.push(value);
    });
    likerStore[key] = unique;
    return unique;
  };

  window.parlorLikersFor = function (kind, targetId) {
    return (likerStore[String(kind || "") + ":" + String(targetId || "")] || []).slice();
  };

  window.parlorToggleLiker = function (kind, targetId, userId, liked) {
    const key = String(kind || "") + ":" + String(targetId || "");
    const current = likerStore[key] ? likerStore[key].slice() : [];
    const id = String(userId || "");
    const index = current.indexOf(id);
    if (liked && id && index < 0) current.push(id);
    if (!liked && index >= 0) current.splice(index, 1);
    likerStore[key] = current;
    return current;
  };

  window.parlorHeartMarkup = function () {
    return HEART_MARK;
  };

  window.parlorCreateHeartCluster = function (opts) {
    const options = opts || {};
    const cluster = document.createElement("span");
    cluster.className = "pin-like-cluster";
    if (options.noteId != null) cluster.dataset.noteId = String(options.noteId);
    if (options.entryId != null) cluster.dataset.entryId = String(options.entryId);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pin-like";
    if (options.noteId != null) button.dataset.noteId = String(options.noteId);
    if (options.entryId != null) button.dataset.entryId = String(options.entryId);
    button.innerHTML = HEART_MARK;
    const count = document.createElement("button");
    count.type = "button";
    count.className = "pin-like-count";
    if (options.noteId != null) count.dataset.noteId = String(options.noteId);
    if (options.entryId != null) count.dataset.entryId = String(options.entryId);
    count.textContent = "0";
    cluster.append(button, count);
    window.parlorPaintHeartCluster(cluster, Boolean(options.liked), Number(options.count) || 0, options.likeLabel || "note");
    return cluster;
  };

  window.parlorPaintHeartCluster = function (clusterOrButton, liked, count, likeLabel) {
    const cluster = clusterOrButton && clusterOrButton.classList && clusterOrButton.classList.contains("pin-like-cluster")
      ? clusterOrButton
      : (clusterOrButton && clusterOrButton.closest ? clusterOrButton.closest(".pin-like-cluster") : null);
    const button = cluster
      ? cluster.querySelector(".pin-like")
      : clusterOrButton;
    const tally = cluster
      ? cluster.querySelector(".pin-like-count")
      : (clusterOrButton && clusterOrButton.querySelector ? clusterOrButton.querySelector(".pin-like-count") : null);
    const safeCount = Math.max(0, Number(count) || 0);
    const noun = likeLabel === "work" ? "work" : "note";
    if (button) {
      button.dataset.liked = liked ? "1" : "0";
      button.dataset.count = String(safeCount);
      button.classList.toggle("is-liked", Boolean(liked));
      button.setAttribute("aria-pressed", liked ? "true" : "false");
      button.setAttribute("aria-label", liked ? "Unlike this " + noun : "Like this " + noun);
    }
    if (tally) {
      tally.textContent = String(safeCount);
      tally.dataset.count = String(safeCount);
      tally.disabled = safeCount < 1;
      tally.setAttribute("aria-disabled", safeCount < 1 ? "true" : "false");
      if (safeCount < 1) {
        tally.setAttribute("aria-label", "No hearts yet");
        tally.removeAttribute("aria-haspopup");
        tally.removeAttribute("aria-expanded");
        tally.removeAttribute("aria-controls");
      } else {
        tally.setAttribute("aria-haspopup", "dialog");
        tally.setAttribute("aria-expanded", heartPop && heartPopAnchor === tally ? "true" : "false");
        tally.setAttribute("aria-controls", "parlor-heart-pop");
        tally.setAttribute(
          "aria-label",
          safeCount === 1 ? "See who left a heart" : "See who left " + safeCount + " hearts"
        );
      }
    }
  };

  async function loadAvatarMap() {
    if (avatarCache) return avatarCache;
    if (typeof window.parlorLoadAvatarMap === "function") {
      try {
        avatarCache = await window.parlorLoadAvatarMap();
      } catch (err) {
        console.warn(err);
        avatarCache = {};
      }
    } else {
      avatarCache = {};
    }
    return avatarCache || {};
  }

  window.parlorRememberAvatarMap = function (map) {
    if (map && typeof map === "object") avatarCache = map;
  };

  function profileFor(map, userId) {
    if (!map || !userId) return null;
    return map[userId] || map[String(userId)] || null;
  }

  function ensureHeartPop() {
    if (heartPop) return heartPop;
    heartPop = document.createElement("div");
    heartPop.id = "parlor-heart-pop";
    heartPop.className = "parlor-heart-pop";
    heartPop.hidden = true;
    heartPop.setAttribute("role", "dialog");
    heartPop.setAttribute("aria-modal", "false");
    heartPop.setAttribute("aria-labelledby", "parlor-heart-pop-title");
    heartPop.innerHTML =
      '<p id="parlor-heart-pop-title" class="parlor-heart-pop-title">Hearts</p>' +
      '<ul class="parlor-heart-pop-list"></ul>';
    document.body.appendChild(heartPop);
    return heartPop;
  }

  function placeHeartPop(anchor) {
    const pop = ensureHeartPop();
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(240, window.innerWidth - 16);
    pop.style.width = width + "px";
    let left = rect.right - width;
    if (left < 8) left = 8;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
    pop.style.left = left + "px";
    pop.hidden = false;
    const height = pop.offsetHeight || 120;
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
    pop.style.top = top + "px";
  }

  window.parlorCloseHeartList = function () {
    if (!heartPop) return;
    heartPop.hidden = true;
    if (heartPopAnchor) heartPopAnchor.setAttribute("aria-expanded", "false");
    heartPopAnchor = null;
  };

  window.parlorOpenHeartList = async function (anchor, kind, targetId) {
    const count = Number((anchor && (anchor.dataset.count || anchor.textContent)) || 0) || 0;
    if (!anchor || count < 1) return;
    const pop = ensureHeartPop();
    if (heartPopAnchor === anchor && !pop.hidden) {
      window.parlorCloseHeartList();
      return;
    }
    const list = pop.querySelector(".parlor-heart-pop-list");
    list.replaceChildren();
    const loading = document.createElement("li");
    loading.className = "parlor-heart-pop-empty";
    loading.textContent = "Opening the guest book…";
    list.append(loading);
    heartPopAnchor = anchor;
    anchor.setAttribute("aria-expanded", "true");
    placeHeartPop(anchor);

    const ids = window.parlorLikersFor(kind, targetId);
    const map = await loadAvatarMap();
    list.replaceChildren();
    if (!ids.length) {
      const empty = document.createElement("li");
      empty.className = "parlor-heart-pop-empty";
      empty.textContent = "The names could not be read just now.";
      list.append(empty);
      placeHeartPop(anchor);
      return;
    }
    ids.forEach(function (userId) {
      const profile = profileFor(map, userId);
      const username = (profile && profile.username) || "";
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = memberHref(username, userId);
      link.textContent = username || "A member";
      item.append(link);
      list.append(item);
    });
    placeHeartPop(anchor);
    const first = list.querySelector("a");
    if (first) first.focus();
  };

  document.addEventListener("click", function (event) {
    if (!heartPop || heartPop.hidden) return;
    if (event.target.closest(".parlor-heart-pop") || event.target.closest(".pin-like-count")) return;
    window.parlorCloseHeartList();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") window.parlorCloseHeartList();
  });
  window.addEventListener("resize", function () {
    if (heartPop && !heartPop.hidden && heartPopAnchor) placeHeartPop(heartPopAnchor);
  });
  window.addEventListener("scroll", function () {
    if (heartPop && !heartPop.hidden) window.parlorCloseHeartList();
  }, true);

  window.parlorFillHeartCountsFromRows = function (kind, rows, idKey) {
    const grouped = {};
    (rows || []).forEach(function (row) {
      if (!row || row[idKey] == null || !row.user_id) return;
      const key = String(row[idKey]);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(row.user_id);
    });
    Object.keys(grouped).forEach(function (key) {
      window.parlorRememberLikers(kind, key, grouped[key]);
    });
  };

  window.parlorEscapeHtml = escapeHtml;
})();
