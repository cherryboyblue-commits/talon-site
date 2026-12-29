/* Public Campfire Radio song threads, visitor gates, and the welcome card.
 * Visitors may read only threads the database marks public. Posting, hearts,
 * replies, mends, and take-downs still need a signed-in member.
 */
(function (root) {
  var WELCOME_QUESTION = "What song brought you here, and where are you listening from?";
  var WELCOME_TITLE = "Pull Up a Chair";

  function paramsFrom(search) {
    try {
      return new URLSearchParams(String(search || "").replace(/^\?/, ""));
    } catch (err) {
      return new URLSearchParams();
    }
  }

  function songThreadFromSearch(search) {
    var params = paramsFrom(search);
    var station = String(params.get("station") || "").trim().toLowerCase();
    var song = String(params.get("song") || "").trim().toLowerCase();
    if (!/^[a-z0-9_-]+$/.test(station) || !/^[a-z0-9_-]+$/.test(song)) return null;
    return {
      station: station,
      song: song,
      readOnly: params.get("read") === "1" || params.get("thread") === "1",
      welcome: params.get("welcome") === "1"
    };
  }

  function songThreadHref(station, song, opts) {
    var options = opts || {};
    var href = "forum.html?station=" + encodeURIComponent(String(station || "").toLowerCase()) +
      "&song=" + encodeURIComponent(String(song || "").toLowerCase());
    if (options.read !== false) href += "&read=1";
    if (options.thread) href += "&thread=1";
    return href;
  }

  function visitorMayReadForum(search) {
    return Boolean(songThreadFromSearch(search));
  }

  function loginHrefForThread(search, mode) {
    var thread = songThreadFromSearch(search);
    var next = thread
      ? songThreadHref(thread.station, thread.song, { read: true })
      : "forum.html";
    var page = mode === "signup" ? "signup.html" : "login.html";
    return page + "?next=" + encodeURIComponent(next) + (mode === "signup" ? "&mode=signup" : "");
  }

  function noteMatchesSong(noteText, station, song) {
    var parse = root.parlorCampfire && root.parlorCampfire.parse;
    var radio = parse ? parse(noteText) : null;
    if (!radio) {
      var match = String(noteText || "").match(/\[Radio:\s*([a-z0-9_-]+)\/([a-z0-9_-]+)/i);
      if (!match) return false;
      radio = { station: match[1], slug: match[2] };
    }
    return String(radio.station || "").toLowerCase() === String(station || "").toLowerCase()
      && String(radio.slug || "").toLowerCase() === String(song || "").toLowerCase();
  }

  function isWelcomeNote(text) {
    var raw = String(text || "");
    return raw.indexOf(WELCOME_TITLE) === 0 || raw.indexOf(WELCOME_QUESTION) >= 0;
  }

  function afterSignupHref(rawNext, safeNext) {
    var raw = String(rawNext || "").trim();
    if (raw) return safeNext || "forum.html";
    return "forum.html?welcome=1";
  }

  function talkAction(opts) {
    var options = opts || {};
    var station = options.station;
    var song = options.song;
    var signedIn = Boolean(options.signedIn);
    var threadExists = Boolean(options.threadExists);
    if (!station || !song) {
      return { href: signedIn ? "forum.html" : "login.html?next=" + encodeURIComponent("forum.html"), label: signedIn ? "Open the Parlor" : "Join the Parlor" };
    }
    if (threadExists) {
      return {
        href: songThreadHref(station, song, { read: true }),
        label: "Talk about this song in the Parlor"
      };
    }
    if (signedIn) {
      return {
        href: "forum.html?drawer=music&station=" + encodeURIComponent(station) + "&song=" + encodeURIComponent(song),
        label: "Share a thought on the corkboard",
        hidden: true
      };
    }
    return {
      href: "login.html?next=" + encodeURIComponent(songThreadHref(station, song, { read: true })),
      label: "Join the Parlor"
    };
  }

  function schemaStoreKey() {
    var cfg = root.PARLOR_CONFIG || {};
    return "talon-parlor-public-rpc:" + String(cfg.supabaseUrl || "");
  }

  var publicRpcMemory = "";
  var publicRpcWait = null;
  var publicRpcRelease = null;

  function readPublicRpcState() {
    if (publicRpcMemory) return publicRpcMemory;
    try {
      return sessionStorage.getItem(schemaStoreKey()) || "";
    } catch (err) {
      return "";
    }
  }

  function rememberPublicRpc(ready) {
    publicRpcMemory = ready ? "1" : "0";
    try {
      sessionStorage.setItem(schemaStoreKey(), publicRpcMemory);
    } catch (err) { /* private mode */ }
    if (publicRpcRelease) {
      publicRpcRelease();
      publicRpcRelease = null;
      publicRpcWait = null;
    }
  }

  function waitForPublicRpcTurn() {
    var known = readPublicRpcState();
    if (known) return Promise.resolve(known);
    if (!publicRpcWait) {
      publicRpcWait = new Promise(function (resolve) {
        publicRpcRelease = function () { resolve(readPublicRpcState()); };
      });
      return Promise.resolve("");
    }
    return publicRpcWait;
  }

  function publicRpcMissing(status, detail) {
    return status === 404 || /PGRST202|Could not find the function/i.test(String(detail || ""));
  }

  function missingColumn(detail) {
    return /42703|does not exist|schema cache|PGRST204/i.test(String(detail || ""));
  }

  function rpcUrl(name) {
    var cfg = root.PARLOR_CONFIG || {};
    return String(cfg.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/rpc/" + name;
  }

  async function rpc(name, body) {
    var publicRpc = /^parlor_public_song_thread/.test(name);
    if (publicRpc) {
      var known = await waitForPublicRpcTurn();
      if (known === "0" || readPublicRpcState() === "0") {
        throw new Error("Public song threads are not open yet.");
      }
    }
    var cfg = root.PARLOR_CONFIG || {};
    var headers = {
      apikey: cfg.supabaseAnonKey,
      Authorization: "Bearer " + cfg.supabaseAnonKey,
      Accept: "application/json",
      "Content-Type": "application/json"
    };
    if (root.parlorRestHeaders) {
      try {
        headers = await root.parlorRestHeaders();
      } catch (err) { /* stay on the anon key */ }
    }
    var res;
    try {
      res = await fetch(rpcUrl(name), {
        method: "POST",
        headers: headers,
        body: JSON.stringify(body || {})
      });
    } catch (err) {
      if (publicRpc && publicRpcRelease && !readPublicRpcState()) {
        publicRpcRelease();
        publicRpcRelease = null;
        publicRpcWait = null;
      }
      throw err;
    }
    if (!res.ok) {
      var detail = await res.text();
      if (publicRpc && publicRpcMissing(res.status, detail)) {
        rememberPublicRpc(false);
      } else if (publicRpc && publicRpcRelease && !readPublicRpcState()) {
        publicRpcRelease();
        publicRpcRelease = null;
        publicRpcWait = null;
      }
      throw new Error(detail || ("HTTP " + res.status));
    }
    if (publicRpc) rememberPublicRpc(true);
    if (res.status === 204) return null;
    var text = await res.text();
    if (!text) return null;
    return JSON.parse(text);
  }

  async function loadPublicSongThread(station, song) {
    return rpc("parlor_public_song_thread", { p_station: station, p_slug: song });
  }

  async function publicSongThreadExists(station, song) {
    try {
      var result = await rpc("parlor_public_song_thread_exists", { p_station: station, p_slug: song });
      return result === true || result === "true";
    } catch (err) {
      return false;
    }
  }

  async function memberSongThreadExists(station, song) {
    if (!root.parlorRestUrl || !root.parlorRestHeaders) return false;
    var headers;
    try {
      headers = await root.parlorRestHeaders();
    } catch (err) {
      return false;
    }
    var attempts = [
      "?select=*&limit=200",
      "?select=id,note,category&limit=200",
      "?select=id,note&limit=200"
    ];
    for (var i = 0; i < attempts.length; i += 1) {
      try {
        var res = await fetch(root.parlorRestUrl() + attempts[i], { method: "GET", headers: headers });
        if (!res.ok) {
          var detail = await res.text();
          if (!missingColumn(detail) && res.status !== 400) return false;
          continue;
        }
        var rows = await res.json();
        return (rows || []).some(function (row) {
          if (String(row.category || "") === "prayer") return false;
          if (row.radio_station === station && row.radio_slug === song) return true;
          return noteMatchesSong(row.note, station, song);
        });
      } catch (err) {
        return false;
      }
    }
    return false;
  }

  async function setSongThreadPublic(noteId, isPublic) {
    return rpc("parlor_set_song_thread_public", { p_note_id: noteId, p_public: Boolean(isPublic) });
  }

  function mapPublicThread(payload) {
    var notes = (payload && payload.notes) || [];
    if (!Array.isArray(notes)) notes = [];
    return notes.map(function (row) {
      return {
        id: row.id,
        userId: "",
        author: row.author || "A member",
        note: row.note || "",
        created: row.created_at || "",
        imageUrl: "",
        category: row.category || "music",
        pinned: row.is_pinned === true,
        avatarUrl: "",
        badge: "",
        likeCount: Number(row.like_count) || 0,
        liked: false,
        isPublic: true,
        comments: (row.comments || []).map(function (comment) {
          return {
            id: comment.id,
            userId: "",
            author: comment.author || "Member",
            comment: comment.comment || "",
            created: comment.created_at || "",
            parentId: comment.parent_id || null
          };
        })
      };
    });
  }

  var api = {
    WELCOME_QUESTION: WELCOME_QUESTION,
    WELCOME_TITLE: WELCOME_TITLE,
    songThreadFromSearch: songThreadFromSearch,
    songThreadHref: songThreadHref,
    visitorMayReadForum: visitorMayReadForum,
    loginHrefForThread: loginHrefForThread,
    noteMatchesSong: noteMatchesSong,
    isWelcomeNote: isWelcomeNote,
    afterSignupHref: afterSignupHref,
    talkAction: talkAction,
    loadPublicSongThread: loadPublicSongThread,
    publicSongThreadExists: publicSongThreadExists,
    memberSongThreadExists: memberSongThreadExists,
    setSongThreadPublic: setSongThreadPublic,
    mapPublicThread: mapPublicThread
  };

  root.parlorPublic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
