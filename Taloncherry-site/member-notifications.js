(function () {
  const PREVIEW = 4;
  const SOURCE_PARLOR = "parlor_comment";
  const SOURCE_WORK = "work_comment";
  const SOURCE_PARLOR_LIKE = "parlor_like";
  const SOURCE_WORK_LIKE = "work_like";

  function cfg() {
    return window.PARLOR_CONFIG || {};
  }

  function restBase() {
    return String(cfg().supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/";
  }

  function marksUrl() {
    return restBase() + "member_notification_marks";
  }

  function escapeHtml(value) {
    if (typeof window.parlorEscape === "function") return window.parlorEscape(value);
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clip(text, limit) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (clean.length <= limit) return clean;
    return clean.slice(0, Math.max(0, limit - 1)).trim() + "…";
  }

  function noteLabel(row) {
    const category = String((row && row.category) || "").trim().toLowerCase();
    const body = clip((row && (row.note || row.message)) || "", 42);
    if (category === "prayer") return body ? "your prayer request “" + body + "”" : "your prayer request";
    return body ? "your note “" + body + "”" : "your note";
  }

  function workDrawerLabel(row) {
    const category = String((row && row.category) || "").trim().toLowerCase();
    if (category === "memory" || category === "memories") return "memory";
    if (category === "dream" || category === "dreams") return "dream";
    if (category === "poetry" || category === "lyrics" || category === "poetry_lyrics" || category === "poetry-lyrics") return "poem";
    if (category === "story" || category === "stories" || category === "short_stories" || category === "short-stories") return "story";
    if (category === "essay" || category === "essays") return "essay";
    return "";
  }

  function workTab(category) {
    const value = String(category || "").trim().toLowerCase();
    if (value === "memory" || value === "memories") return "memories";
    if (value === "dream" || value === "dreams") return "dreams";
    if (value === "poetry" || value === "lyrics" || value === "poetry_lyrics" || value === "poetry-lyrics") return "poetry";
    if (value === "story" || value === "stories" || value === "short_stories" || value === "short-stories") return "stories";
    if (value === "essay" || value === "essays") return "essays";
    return value;
  }

  function workLabel(row) {
    const title = clip((row && row.title) || "", 42);
    const drawer = workDrawerLabel(row);
    if (drawer) return title ? "your " + drawer + " “" + title + "”" : "your " + drawer;
    return title ? "your page “" + title + "”" : "your ledger page";
  }

  function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  function encodeIn(ids) {
    return ids.map(function (id) { return encodeURIComponent(String(id)); }).join(",");
  }

  async function restGet(path) {
    const res = await fetch(restBase() + path, {
      method: "GET",
      headers: await window.parlorRestHeaders()
    });
    if (!res.ok) {
      const detail = await res.text();
      const err = new Error(detail || ("HTTP " + res.status));
      err.status = res.status;
      err.detail = detail;
      throw err;
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  }

  async function restGetIn(table, select, column, ids, extra) {
    const unique = [];
    const seen = {};
    (ids || []).forEach(function (id) {
      const key = String(id || "");
      if (!key || seen[key]) return;
      seen[key] = true;
      unique.push(key);
    });
    if (!unique.length) return [];
    const collected = [];
    const groups = chunk(unique, 80);
    for (let i = 0; i < groups.length; i += 1) {
      const path = table + "?select=" + select + "&" + column + "=in.(" + encodeIn(groups[i]) + ")" + (extra || "");
      const rows = await restGet(path);
      collected.push.apply(collected, rows);
    }
    return collected;
  }

  function parentKey(row) {
    const value = row && (row.parent_id != null ? row.parent_id : row.parentId);
    if (value == null || value === "") return "";
    return String(value);
  }

  function commentSnippet(row) {
    return clip((row && row.comment) || "", 36);
  }

  function parlorHref(noteId, commentId) {
    let href = "forum.html?note=" + encodeURIComponent(String(noteId));
    if (commentId) {
      href += "&comment=" + encodeURIComponent(String(commentId)) +
        "#comment-" + encodeURIComponent(String(commentId));
    }
    return href;
  }

  function workHref(ownerName, ownerId, category, entryId, commentId) {
    const user = String(ownerName || ownerId || "").trim();
    let href = "member.html?user=" + encodeURIComponent(user);
    const tab = workTab(category);
    if (tab) href += "&tab=" + encodeURIComponent(tab);
    href += "&work=" + encodeURIComponent(String(entryId));
    if (commentId) {
      href += "&comment=" + encodeURIComponent(String(commentId));
      href += "#comment-" + encodeURIComponent(String(commentId));
    }
    return href;
  }

  function marksMissing(detail) {
    return /PGRST205|does not exist|schema cache|member_notification_marks/i.test(String(detail || ""));
  }

  async function loadMarks(userId) {
    try {
      return {
        rows: await restGet(
          "member_notification_marks?select=source,item_key,viewed_at,dismissed_at&user_id=eq." +
            encodeURIComponent(userId)
        ),
        ready: true
      };
    } catch (err) {
      if (marksMissing(err.detail || err.message)) return { rows: [], ready: false };
      throw err;
    }
  }

  function waitAtMost(promise, ms) {
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (value) {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      Promise.resolve(promise).then(finish, finish);
      setTimeout(function () { finish(null); }, ms);
    });
  }

  function opensElsewhere(event) {
    return Boolean(
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    );
  }

  async function saveMark(userId, source, itemKey, patch) {
    const headers = await window.parlorRestHeaders();
    const stamp = new Date().toISOString();
    const body = {
      user_id: userId,
      source: source,
      item_key: itemKey,
      viewed_at: (patch && patch.viewed_at) || stamp
    };
    if (patch && Object.prototype.hasOwnProperty.call(patch, "dismissed_at")) {
      body.dismissed_at = patch.dismissed_at;
    }
    const res = await fetch(marksUrl() + "?on_conflict=user_id,source,item_key", {
      method: "POST",
      headers: Object.assign({}, headers, {
        Prefer: "resolution=merge-duplicates,return=minimal"
      }),
      body: JSON.stringify(body),
      keepalive: true
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(detail || "The mark would not hold.");
    }
    return true;
  }

  async function collectResponses(userId) {
    const selfId = String(userId || "");
    const notes = await restGet(
      "parlor_notes?select=id,user_id,note,message,category&user_id=eq." + encodeURIComponent(selfId)
    );
    const noteById = {};
    notes.forEach(function (row) {
      if (row && row.id != null) noteById[String(row.id)] = row;
    });

    let myParlorComments = [];
    try {
      myParlorComments = await restGet(
        "parlor_comments?select=id,note_id,user_id,author,comment,created_at,parent_id&user_id=eq." +
          encodeURIComponent(selfId)
      );
    } catch (err) {
      myParlorComments = await restGet(
        "parlor_comments?select=id,note_id,user_id,author,comment,created_at&user_id=eq." +
          encodeURIComponent(selfId)
      );
    }
    const myParlorById = {};
    myParlorComments.forEach(function (row) {
      if (row && row.id) myParlorById[String(row.id)] = row;
    });

    let commentsOnNotes = [];
    try {
      commentsOnNotes = await restGetIn(
        "parlor_comments",
        "id,note_id,user_id,author,comment,created_at,parent_id",
        "note_id",
        notes.map(function (row) { return row.id; }),
        "&order=created_at.desc"
      );
    } catch (err) {
      commentsOnNotes = await restGetIn(
        "parlor_comments",
        "id,note_id,user_id,author,comment,created_at",
        "note_id",
        notes.map(function (row) { return row.id; }),
        "&order=created_at.desc"
      );
    }
    let repliesToMyParlor = [];
    try {
      repliesToMyParlor = await restGetIn(
        "parlor_comments",
        "id,note_id,user_id,author,comment,created_at,parent_id",
        "parent_id",
        myParlorComments.map(function (row) { return row.id; }),
        "&order=created_at.desc"
      );
    } catch (err) {
      repliesToMyParlor = [];
    }

    const extraNoteIds = [];
    repliesToMyParlor.forEach(function (row) {
      if (row && row.note_id != null && !noteById[String(row.note_id)]) extraNoteIds.push(row.note_id);
    });
    if (extraNoteIds.length) {
      const extraNotes = await restGetIn(
        "parlor_notes",
        "id,user_id,note,message,category",
        "id",
        extraNoteIds
      );
      extraNotes.forEach(function (row) {
        if (row && row.id != null) noteById[String(row.id)] = row;
      });
    }

    const entries = await restGet(
      "member_entries?select=id,user_id,category,title&user_id=eq." + encodeURIComponent(selfId)
    );
    const entryById = {};
    entries.forEach(function (row) {
      if (row && row.id) entryById[String(row.id)] = row;
    });

    let myWorkComments = [];
    try {
      myWorkComments = await restGet(
        "member_work_comments?select=id,entry_id,user_id,author,comment,created_at,parent_id&user_id=eq." +
          encodeURIComponent(selfId)
      );
    } catch (err) {
      myWorkComments = await restGet(
        "member_work_comments?select=id,entry_id,user_id,author,comment,created_at&user_id=eq." +
          encodeURIComponent(selfId)
      );
    }
    const myWorkById = {};
    myWorkComments.forEach(function (row) {
      if (row && row.id) myWorkById[String(row.id)] = row;
    });

    let commentsOnWorks = [];
    try {
      commentsOnWorks = await restGetIn(
        "member_work_comments",
        "id,entry_id,user_id,author,comment,created_at,parent_id",
        "entry_id",
        entries.map(function (row) { return row.id; }),
        "&order=created_at.desc"
      );
    } catch (err) {
      commentsOnWorks = await restGetIn(
        "member_work_comments",
        "id,entry_id,user_id,author,comment,created_at",
        "entry_id",
        entries.map(function (row) { return row.id; }),
        "&order=created_at.desc"
      );
    }
    let repliesToMyWork = [];
    try {
      repliesToMyWork = await restGetIn(
        "member_work_comments",
        "id,entry_id,user_id,author,comment,created_at,parent_id",
        "parent_id",
        myWorkComments.map(function (row) { return row.id; }),
        "&order=created_at.desc"
      );
    } catch (err) {
      repliesToMyWork = [];
    }

    const extraEntryIds = [];
    repliesToMyWork.forEach(function (row) {
      if (row && row.entry_id && !entryById[String(row.entry_id)]) extraEntryIds.push(row.entry_id);
    });
    if (extraEntryIds.length) {
      const extraEntries = await restGetIn(
        "member_entries",
        "id,user_id,category,title",
        "id",
        extraEntryIds
      );
      extraEntries.forEach(function (row) {
        if (row && row.id) entryById[String(row.id)] = row;
      });
    }

    const ownerIds = [];
    Object.keys(entryById).forEach(function (key) {
      const owner = entryById[key] && entryById[key].user_id;
      if (owner) ownerIds.push(owner);
    });
    const ownerName = {};
    if (ownerIds.length) {
      const profiles = await restGetIn(
        "parlor_profiles",
        "user_id,username",
        "user_id",
        ownerIds
      );
      profiles.forEach(function (row) {
        if (row && row.user_id) ownerName[String(row.user_id)] = row.username || "";
      });
    }

    const items = [];
    const seen = {};

    function addItem(item) {
      const key = item.source + ":" + item.itemKey;
      if (!item.itemKey || seen[key]) return;
      seen[key] = true;
      items.push(item);
    }

    function considerParlor(row, reason) {
      if (!row || !row.id || String(row.user_id) === selfId) return;
      const parent = parentKey(row);
      const note = noteById[String(row.note_id)] || null;
      const mineParent = parent && myParlorById[parent];
      let kind = "";
      let target = "";
      if (reason === "reply" || mineParent) {
        kind = "reply";
        const quoted = commentSnippet(mineParent);
        target = quoted ? "your comment “" + quoted + "”" : "your comment";
        if (note && String(note.user_id) !== selfId) {
          target += " on " + noteLabel(note).replace(/^your /, "a ");
        } else if (note) {
          target += " on " + noteLabel(note);
        }
      } else if (note && String(note.user_id) === selfId && !parent) {
        kind = "comment";
        target = noteLabel(note);
      } else {
        return;
      }
      addItem({
        source: SOURCE_PARLOR,
        itemKey: String(row.id),
        actor: row.author || "A member",
        kind: kind,
        target: target,
        createdAt: row.created_at,
        href: parlorHref(row.note_id, row.id)
      });
    }

    commentsOnNotes.forEach(function (row) { considerParlor(row, parentKey(row) ? "maybe" : "comment"); });
    repliesToMyParlor.forEach(function (row) { considerParlor(row, "reply"); });

    function considerWork(row, reason) {
      if (!row || !row.id || String(row.user_id) === selfId) return;
      const parent = parentKey(row);
      const entry = entryById[String(row.entry_id)] || null;
      const mineParent = parent && myWorkById[parent];
      let kind = "";
      let target = "";
      if (reason === "reply" || mineParent) {
        kind = "reply";
        const quoted = commentSnippet(mineParent);
        target = quoted ? "your word “" + quoted + "”" : "your word";
        if (entry && String(entry.user_id) !== selfId) {
          target += " on " + workLabel(entry).replace(/^your /, "a ");
        } else if (entry) {
          target += " on " + workLabel(entry);
        }
      } else if (entry && String(entry.user_id) === selfId && !parent) {
        kind = "comment";
        target = workLabel(entry);
      } else {
        return;
      }
      const ownerId = entry && entry.user_id;
      addItem({
        source: SOURCE_WORK,
        itemKey: String(row.id),
        actor: row.author || "A member",
        kind: kind,
        target: target,
        createdAt: row.created_at,
        href: workHref(
          ownerName[String(ownerId)] || "",
          ownerId,
          entry && entry.category,
          row.entry_id,
          row.id
        )
      });
    }

    commentsOnWorks.forEach(function (row) { considerWork(row, parentKey(row) ? "maybe" : "comment"); });
    repliesToMyWork.forEach(function (row) { considerWork(row, "reply"); });

    let parlorLikes = [];
    let workLikes = [];
    try {
      parlorLikes = await restGetIn(
        "parlor_likes",
        "id,note_id,user_id,created_at",
        "note_id",
        notes.map(function (row) { return row.id; })
      );
    } catch (err) {
      console.warn(err);
    }
    try {
      workLikes = await restGetIn(
        "member_work_likes",
        "id,entry_id,user_id,created_at",
        "entry_id",
        entries.map(function (row) { return row.id; })
      );
    } catch (err) {
      console.warn(err);
    }
    const likerIds = [];
    parlorLikes.concat(workLikes).forEach(function (row) {
      if (row && row.user_id && String(row.user_id) !== selfId) likerIds.push(row.user_id);
    });
    const likerName = {};
    if (likerIds.length) {
      const profiles = await restGetIn(
        "parlor_profiles",
        "user_id,username",
        "user_id",
        likerIds
      );
      profiles.forEach(function (row) {
        if (row && row.user_id) likerName[String(row.user_id)] = row.username || "";
      });
    }
    parlorLikes.forEach(function (row) {
      if (!row || !row.id || String(row.user_id) === selfId) return;
      const note = noteById[String(row.note_id)];
      if (!note || String(note.user_id) !== selfId) return;
      addItem({
        source: SOURCE_PARLOR_LIKE,
        itemKey: String(row.id),
        actor: likerName[String(row.user_id)] || "A member",
        kind: "heart",
        target: noteLabel(note),
        createdAt: row.created_at,
        href: parlorHref(row.note_id)
      });
    });
    workLikes.forEach(function (row) {
      if (!row || !row.id || String(row.user_id) === selfId) return;
      const entry = entryById[String(row.entry_id)];
      if (!entry || String(entry.user_id) !== selfId) return;
      addItem({
        source: SOURCE_WORK_LIKE,
        itemKey: String(row.id),
        actor: likerName[String(row.user_id)] || "A member",
        kind: "heart",
        target: workLabel(entry),
        createdAt: row.created_at,
        href: workHref(
          ownerName[String(entry.user_id)] || "",
          entry.user_id,
          entry.category,
          entry.id
        )
      });
    });

    items.sort(function (a, b) {
      return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    });
    return items;
  }

  function verbFor(item) {
    if (item.kind === "heart") return "left a heart on";
    return item.kind === "reply" ? "replied to" : "commented on";
  }

  window.parlorMountLedgerNotifications = async function (opts) {
    const options = opts || {};
    const section = document.getElementById("ledger-notices");
    const bellWrap = document.getElementById("ledger-bell-wrap");
    const bell = document.getElementById("ledger-bell");
    const bellCount = document.getElementById("ledger-bell-count");
    if (!section) return;
    const currentUser = options.currentUser;
    const isOwn = Boolean(options.isOwn && currentUser && currentUser.id);
    if (!isOwn) {
      section.hidden = true;
      section.replaceChildren();
      if (bellWrap) bellWrap.hidden = true;
      if (bell) bell.setAttribute("aria-expanded", "false");
      return;
    }

    if (bellWrap) bellWrap.hidden = false;
    section.hidden = true;
    section.setAttribute("role", "dialog");
    section.setAttribute("aria-label", "Notifications");
    section.tabIndex = -1;
    section.innerHTML =
      '<div class="ledger-notices-head">' +
        '<p class="ledger-compose-kicker">Notifications <span id="ledger-notices-count" class="ledger-notices-count" hidden></span></p>' +
        '<button type="button" id="ledger-notices-clear" class="ledger-notices-clear" hidden>Clear viewed</button>' +
      "</div>" +
      '<div class="ledger-notices-filters" role="group" aria-label="Filter notifications">' +
        '<button type="button" class="ledger-notices-filter is-active" data-notice-filter="all" aria-pressed="true">All</button>' +
        '<button type="button" class="ledger-notices-filter" data-notice-filter="replies" aria-pressed="false">Replies</button>' +
        '<button type="button" class="ledger-notices-filter" data-notice-filter="hearts" aria-pressed="false">Hearts</button>' +
      "</div>" +
      '<p id="ledger-notices-status" class="ledger-notices-status" role="status"></p>' +
      '<ul id="ledger-notices-list" class="ledger-notices-list"></ul>' +
      '<button type="button" id="ledger-notices-more" class="ledger-notices-more" hidden>Show earlier</button>';

    const list = document.getElementById("ledger-notices-list");
    const status = document.getElementById("ledger-notices-status");
    const countEl = document.getElementById("ledger-notices-count");
    const moreBtn = document.getElementById("ledger-notices-more");
    const clearBtn = document.getElementById("ledger-notices-clear");
    let items = [];
    let marksReady = false;
    let expanded = false;
    let noticeFilter = "all";
    const localMarks = {};

    function markKey(item) {
      return item.source + ":" + item.itemKey;
    }

    function matchesFilter(item) {
      if (noticeFilter === "hearts") return item.kind === "heart";
      if (noticeFilter === "replies") return item.kind !== "heart";
      return true;
    }

    function paint() {
      const visible = items.filter(function (item) { return !item.dismissed && matchesFilter(item); });
      const unread = items.filter(function (item) { return !item.dismissed && !item.viewed; }).length;
      const viewed = visible.filter(function (item) { return item.viewed; }).length;
      if (countEl) {
        if (unread) {
          countEl.hidden = false;
          countEl.textContent = String(unread);
        } else {
          countEl.hidden = true;
          countEl.textContent = "";
        }
      }
      if (bellCount) {
        if (unread) {
          bellCount.hidden = false;
          bellCount.textContent = String(unread);
        } else {
          bellCount.hidden = true;
          bellCount.textContent = "";
        }
      }
      if (bell) {
        bell.setAttribute("aria-label", unread ? "Notifications, " + unread + " unread" : "Notifications");
      }
      if (clearBtn) clearBtn.hidden = viewed < 1;
      list.replaceChildren();
      if (!visible.length) {
        const empty = document.createElement("li");
        empty.className = "ledger-notices-empty";
        empty.textContent = noticeFilter === "all" ? "Nothing new just now." : "Nothing in this filter just now.";
        list.append(empty);
        if (moreBtn) moreBtn.hidden = true;
        return;
      }
      const shown = expanded ? visible : visible.slice(0, PREVIEW);
      shown.forEach(function (item) {
        const row = document.createElement("li");
        row.className = "ledger-notice" + (item.viewed ? " is-viewed" : " is-unread");
        row.dataset.source = item.source;
        row.dataset.itemKey = item.itemKey;
        const link = document.createElement("a");
        link.className = "ledger-notice-link";
        link.href = item.href;
        link.innerHTML =
          '<span class="ledger-notice-who">' + escapeHtml(item.actor) + "</span> " +
          escapeHtml(verbFor(item) + " " + item.target);
        const dismiss = document.createElement("button");
        dismiss.type = "button";
        dismiss.className = "ledger-notice-dismiss";
        dismiss.dataset.dismiss = "1";
        dismiss.hidden = !item.viewed;
        dismiss.textContent = "Remove";
        dismiss.setAttribute("aria-label", "Remove this notification");
        row.append(link, dismiss);
        list.append(row);
      });
      if (moreBtn) {
        moreBtn.hidden = visible.length <= PREVIEW;
        moreBtn.textContent = expanded ? "Show fewer" : "Show earlier";
      }
    }

    async function markViewed(item) {
      if (!item || item.viewed) return;
      item.viewed = true;
      localMarks[markKey(item)] = Object.assign({}, localMarks[markKey(item)] || {}, { viewed: true });
      paint();
      if (!marksReady) return;
      try {
        await saveMark(currentUser.id, item.source, item.itemKey, { viewed_at: new Date().toISOString() });
      } catch (err) {
        console.warn(err);
      }
    }

    async function dismissItem(item) {
      if (!item) return;
      if (!marksReady) {
        status.textContent = "That notice could not be removed just now.";
        return;
      }
      try {
        await saveMark(currentUser.id, item.source, item.itemKey, {
          viewed_at: new Date().toISOString(),
          dismissed_at: new Date().toISOString()
        });
        item.dismissed = true;
        item.viewed = true;
        status.textContent = "";
        paint();
      } catch (err) {
        status.textContent = "That notice could not be removed just now.";
        console.warn(err);
      }
    }

    moreBtn.addEventListener("click", function () {
      expanded = !expanded;
      paint();
    });

    section.querySelectorAll(".ledger-notices-filter").forEach(function (btn) {
      btn.addEventListener("click", function () {
        noticeFilter = btn.dataset.noticeFilter || "all";
        expanded = false;
        section.querySelectorAll(".ledger-notices-filter").forEach(function (other) {
          const on = other === btn;
          other.classList.toggle("is-active", on);
          other.setAttribute("aria-pressed", on ? "true" : "false");
        });
        paint();
      });
    });

    clearBtn.addEventListener("click", async function () {
      const viewed = items.filter(function (item) { return item.viewed && !item.dismissed; });
      if (!viewed.length) return;
      if (!marksReady) {
        status.textContent = "Those notices could not be cleared just now.";
        return;
      }
      clearBtn.disabled = true;
      try {
        for (let i = 0; i < viewed.length; i += 1) {
          await saveMark(currentUser.id, viewed[i].source, viewed[i].itemKey, {
            viewed_at: new Date().toISOString(),
            dismissed_at: new Date().toISOString()
          });
          viewed[i].dismissed = true;
        }
        status.textContent = "";
        paint();
      } catch (err) {
        status.textContent = "Those notices could not be cleared just now.";
        console.warn(err);
      } finally {
        clearBtn.disabled = false;
      }
    });

    async function followNotice(event) {
      const row = event.target.closest(".ledger-notice");
      if (!row) return;
      const item = items.find(function (entry) {
        return entry.source === row.dataset.source && entry.itemKey === row.dataset.itemKey;
      });
      if (!item) return;
      if (event.target.closest("[data-dismiss]")) {
        event.preventDefault();
        await dismissItem(item);
        return;
      }
      const link = event.target.closest(".ledger-notice-link");
      if (!link) return;
      const alreadyViewed = Boolean(item.viewed);
      const save = alreadyViewed ? Promise.resolve() : markViewed(item);
      if (opensElsewhere(event) || alreadyViewed) {
        save.catch(function (err) { console.warn(err); });
        return;
      }
      event.preventDefault();
      await waitAtMost(save, 500);
      location.assign(link.href);
    }

    list.addEventListener("click", function (event) {
      followNotice(event);
    });
    list.addEventListener("auxclick", function (event) {
      if (event.button !== 1) return;
      followNotice(event);
    });

    function panelOpen() {
      return Boolean(bell && bell.getAttribute("aria-expanded") === "true");
    }

    function setPanel(open, restoreFocus) {
      if (!bell) return;
      bell.setAttribute("aria-expanded", open ? "true" : "false");
      section.hidden = !open;
      if (open) {
        const first = section.querySelector("button, a, [href]");
        (first || section).focus();
      } else if (restoreFocus) {
        bell.focus();
      }
    }

    if (bell) {
      bell.addEventListener("click", function (event) {
        event.stopPropagation();
        setPanel(!panelOpen(), true);
      });
    }
    document.addEventListener("click", function (event) {
      if (!panelOpen()) return;
      if (section.contains(event.target) || (bell && bell.contains(event.target))) return;
      setPanel(false, false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !panelOpen()) return;
      event.preventDefault();
      setPanel(false, true);
    });

    try {
      const packed = await loadMarks(currentUser.id);
      marksReady = packed.ready;
      (packed.rows || []).forEach(function (row) {
        if (!row || !row.item_key) return;
        localMarks[String(row.source) + ":" + String(row.item_key)] = {
          viewed: Boolean(row.viewed_at),
          dismissed: Boolean(row.dismissed_at)
        };
      });
      items = await collectResponses(currentUser.id);
      items.forEach(function (item) {
        const mark = localMarks[markKey(item)] || {};
        item.viewed = Boolean(mark.viewed);
        item.dismissed = Boolean(mark.dismissed);
      });
      if (!marksReady) {
        status.textContent = "";
      }
      paint();
    } catch (err) {
      console.warn(err);
      status.textContent = "The notices could not be opened just now.";
      list.replaceChildren();
    }
  };
})();
