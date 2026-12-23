(function () {
  const cfg = () => window.PARLOR_CONFIG || {};
  let cachedClient = null;

  window.PARLOR_CATEGORIES = [
    { id: "general", label: "General" },
    { id: "music", label: "Music" },
    { id: "writing", label: "Writing" },
    { id: "reflection", label: "Reflection" },
    { id: "prayer", label: "Prayer Requests" }
  ];

  window.parlorNotesTable = function () {
    return String(cfg().parlorNotesTable || "parlor_notes").replace(/\s+/g, "_");
  };

  window.parlorProfilesTable = function () {
    return String(cfg().parlorProfilesTable || "parlor_profiles").replace(/\s+/g, "_");
  };

  window.parlorMediaBucket = function () {
    return String(cfg().parlorMediaBucket || "parlor-media");
  };

  window.parlorRestUrl = function () {
    const c = cfg();
    return String(c.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/" + window.parlorNotesTable();
  };

  window.parlorProfilesUrl = function () {
    const c = cfg();
    return String(c.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/" + window.parlorProfilesTable();
  };

  window.parlorLikesTable = function () {
    return String(cfg().parlorLikesTable || "parlor_likes").replace(/\s+/g, "_");
  };

  window.parlorLikesUrl = function () {
    const c = cfg();
    return String(c.supabaseUrl || "").replace(/\/$/, "") + "/rest/v1/" + window.parlorLikesTable();
  };

  window.parlorNormalizeCategory = function (raw) {
    const value = String(raw == null ? "" : raw).trim().toLowerCase().replace(/^#/, "");
    if (!value || value === "null" || value === "undefined") return "general";
    const known = window.PARLOR_CATEGORIES.map(function (item) { return item.id; });
    return known.indexOf(value) >= 0 ? value : "general";
  };

  window.parlorDrawerFor = function (row) {
    const stored = row && row.category;
    if (stored != null && String(stored).trim() !== "") {
      return window.parlorNormalizeCategory(stored);
    }
    const text = String(row && row.note || "");
    const tagged = text.match(/#(general|music|writing|reflection|prayer)\b/i);
    if (tagged) return tagged[1].toLowerCase();
    return "general";
  };

  window.parlorCategoryLabel = function (raw) {
    const id = window.parlorNormalizeCategory(raw);
    const match = window.PARLOR_CATEGORIES.find(function (item) { return item.id === id; });
    return match ? match.label : "General";
  };

  window.parlorPublicMediaUrl = function (objectPath) {
    const base = String(cfg().supabaseUrl || "").replace(/\/$/, "");
    const bucket = window.parlorMediaBucket();
    const encoded = String(objectPath || "")
      .replace(/^\/+/, "")
      .split("/")
      .filter(Boolean)
      .map(encodeURIComponent)
      .join("/");
    return base + "/storage/v1/object/public/" + encodeURIComponent(bucket) + "/" + encoded;
  };

  window.parlorSafeMediaUrl = function (value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:") return "";
      const origin = new URL(String(cfg().supabaseUrl || ""));
      const host = parsed.hostname.toLowerCase();
      const expected = origin.hostname.toLowerCase();
      const project = expected.split(".")[0];
      const hostOk =
        host === expected ||
        host === project + ".supabase.co" ||
        host === project + ".storage.supabase.co";
      if (!hostOk) return "";
      const bucket = window.parlorMediaBucket();
      const path = decodeURIComponent(parsed.pathname);
      const publicNeedle = "/object/public/" + bucket + "/";
      const signedNeedle = "/object/sign/" + bucket + "/";
      if (path.indexOf(publicNeedle) < 0 && path.indexOf(signedNeedle) < 0) return "";
      return parsed.href;
    } catch (err) {
      return "";
    }
  };

  window.parlorAvatarFromUser = function (user) {
    if (!user) return "";
    const meta = user.user_metadata || {};
    return window.parlorSafeMediaUrl(meta.avatar_url || meta.avatarUrl || "");
  };

  function imageExtension(file) {
    const type = String(file && file.type || "").toLowerCase();
    if (type === "image/png") return "png";
    if (type === "image/webp") return "webp";
    if (type === "image/gif") return "gif";
    if (type === "image/jpeg") return "jpg";
    const name = String(file && file.name || "").toLowerCase();
    if (name.endsWith(".png")) return "png";
    if (name.endsWith(".webp")) return "webp";
    if (name.endsWith(".gif")) return "gif";
    return "jpg";
  }

  function safeStorageName(file) {
    const ext = imageExtension(file);
    const raw = String(file && file.name || "").split(/[/\\]/).pop();
    const stem = raw
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    return (stem || "image") + "." + ext;
  }

  window.parlorMediaObjectPath = function (userId, prefix, file) {
    const id = String(userId || "").trim();
    const safePrefix = String(prefix || "media").replace(/[^a-z0-9_-]/gi, "") || "media";
    return id + "/" + safePrefix + "-" + Date.now() + "-" + safeStorageName(file);
  };

  window.parlorValidateImageFile = function (file) {
    if (!file) return "";
    const type = String(file.type || "").toLowerCase();
    const ok = type === "image/jpeg" || type === "image/png" || type === "image/webp" || type === "image/gif";
    if (!ok) return "Use a JPG, PNG, WEBP, or GIF.";
    if (file.size > 5 * 1024 * 1024) return "Keep the photograph under 5 MB.";
    return "";
  };

  window.parlorUploadMedia = async function (file, folder) {
    const problem = window.parlorValidateImageFile(file);
    if (problem) throw new Error(problem);
    const client = window.parlorClient();
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData && sessionData.session && sessionData.session.user;
    if (!user) throw new Error("Sign in before affixing a likeness.");
    const path = window.parlorMediaObjectPath(user.id, folder || "media", file);
    const { error } = await client.storage.from(window.parlorMediaBucket()).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || "image/jpeg"
    });
    if (error) {
      const msg = error.message || String(error);
      if (/bucket/i.test(msg) && /not found|does not exist/i.test(msg)) {
        throw new Error("The parlor-media shelf is missing. Run parlor_upgrade.sql in the Supabase SQL editor.");
      }
      throw error;
    }
    const { data } = client.storage.from(window.parlorMediaBucket()).getPublicUrl(path);
    const publicUrl = window.parlorSafeMediaUrl(data && data.publicUrl);
    if (!publicUrl) throw new Error("The photograph could not be addressed. Try again in a moment.");
    return publicUrl;
  };

  window.parlorBindImagePicker = function (opts) {
    const input = opts && opts.input;
    const preview = opts && opts.preview;
    const thumb = opts && opts.thumb;
    const clearButton = opts && opts.clearButton;
    const nameEl = opts && opts.nameEl;
    const errorEl = opts && opts.errorEl;
    const emptyText = (opts && opts.emptyText) || "No print attached.";
    let objectUrl = "";

    function revoke() {
      if (!objectUrl) return;
      try { URL.revokeObjectURL(objectUrl); } catch (err) { /* ignore */ }
      objectUrl = "";
    }

    function setError(message) {
      if (errorEl) errorEl.textContent = message || "";
    }

    function clear() {
      revoke();
      if (input) input.value = "";
      if (thumb) {
        thumb.removeAttribute("src");
        thumb.alt = "";
      }
      if (preview) preview.hidden = true;
      if (nameEl) nameEl.textContent = emptyText;
      setError("");
    }

    function showUrl(url, label) {
      revoke();
      const safe = /^blob:/i.test(String(url || ""))
        ? String(url)
        : (window.parlorSafeMediaUrl ? window.parlorSafeMediaUrl(url) : "");
      if (!safe) {
        clear();
        return;
      }
      if (thumb) {
        thumb.src = safe;
        thumb.alt = label || "Preview";
      }
      if (preview) preview.hidden = false;
      if (nameEl && label) nameEl.textContent = label;
      setError("");
    }

    function takeFile(file) {
      if (!file) {
        clear();
        return "";
      }
      const problem = window.parlorValidateImageFile(file);
      if (problem) {
        clear();
        setError(problem);
        return "";
      }
      revoke();
      objectUrl = URL.createObjectURL(file);
      if (thumb) {
        thumb.src = objectUrl;
        thumb.alt = "Preview";
      }
      if (preview) preview.hidden = false;
      if (nameEl) nameEl.textContent = file.name;
      setError("");
      return objectUrl;
    }

    if (input) {
      input.addEventListener("change", function () {
        const file = input.files && input.files[0];
        takeFile(file || null);
      });
    }
    if (clearButton) {
      clearButton.addEventListener("click", function () {
        clear();
        if (typeof opts.onClear === "function") opts.onClear();
      });
    }
    return { clear: clear, showUrl: showUrl, takeFile: takeFile };
  };

  async function parlorWriteProfileAvatar(user, url) {
    const headers = await window.parlorRestHeaders();
    const username = window.parlorDisplayName(user);
    const payload = { avatar_url: url, username: username };
    const patch = await fetch(
      window.parlorProfilesUrl() + "?user_id=eq." + encodeURIComponent(user.id),
      { method: "PATCH", headers: headers, body: JSON.stringify(payload) }
    );
    if (patch.ok) {
      try {
        const rows = await patch.json();
        if (Array.isArray(rows) && rows.length) return;
      } catch (err) {
        return;
      }
    }
    const insertHeaders = Object.assign({}, headers, {
      Prefer: "return=representation,resolution=merge-duplicates"
    });
    const ins = await fetch(window.parlorProfilesUrl() + "?on_conflict=user_id", {
      method: "POST",
      headers: insertHeaders,
      body: JSON.stringify({
        user_id: user.id,
        username: username,
        avatar_url: url
      })
    });
    if (!ins.ok) {
      console.warn("Profile likeness could not be written to parlor_profiles.", await ins.text());
    }
  }

  window.parlorSaveAvatar = async function (file) {
    const url = await window.parlorUploadMedia(file, "avatars");
    const client = window.parlorClient();
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData && sessionData.session && sessionData.session.user;
    if (!user) throw new Error("Sign in before affixing a likeness.");
    const meta = user.user_metadata || {};
    await client.auth.updateUser({
      data: Object.assign({}, meta, { avatar_url: url })
    });
    await parlorWriteProfileAvatar(user, url);
    return url;
  };

  window.parlorFormatBadge = function (raw) {
    return String(raw || "").replace(/\s+/g, " ").trim().slice(0, 24);
  };

  window.parlorBadgeForProfile = function (row) {
    return window.parlorFormatBadge(row && row.badge);
  };
  window.parlorResolveBadge = function (userId, author, avatarMap) {
    const key = String(userId || "");
    if (avatarMap) {
      const row = avatarMap[userId] || avatarMap[key];
      if (row && window.parlorBadgeForProfile) {
        const mark = window.parlorBadgeForProfile(row);
        if (mark) return mark;
      }
      if (author) {
        const name = window.parlorNormalizeUsername(author).toLowerCase();
        const keys = Object.keys(avatarMap);
        for (let i = 0; i < keys.length; i += 1) {
          const item = avatarMap[keys[i]];
          if (window.parlorNormalizeUsername(item && item.username).toLowerCase() === name) {
            const mark = window.parlorBadgeForProfile(item);
            if (mark) return mark;
          }
        }
      }
    }
    return window.parlorBadgeForProfile ? window.parlorBadgeForProfile({ username: author }) : "";
  };

  window.parlorLoadAvatarMap = async function () {
    const map = {};
    try {
      let rows = [];
      const headers = await window.parlorRestHeaders();
      let res = await fetch(
        window.parlorProfilesUrl() + "?select=user_id,username,avatar_url,badge",
        { method: "GET", headers: headers }
      );
      if (!res.ok) {
        res = await fetch(
          window.parlorProfilesUrl() + "?select=user_id,username,avatar_url",
          { method: "GET", headers: headers }
        );
      }
      if (!res.ok) return map;
      rows = await res.json();
      (rows || []).forEach(function (row) {
        if (!row || !row.user_id) return;
        const key = String(row.user_id);
        map[key] = {
          username: row.username || "",
          avatar_url: window.parlorSafeMediaUrl(row.avatar_url),
          badge: row.badge || ""
        };
        map[row.user_id] = map[key];
      });
    } catch (err) {
      console.warn(err);
    }
    return map;
  };

  window.parlorResolveAvatar = function (userId, author, avatarMap, currentUser) {
    if (userId && avatarMap && avatarMap[userId] && avatarMap[userId].avatar_url) {
      return avatarMap[userId].avatar_url;
    }
    if (currentUser && userId && currentUser.id === userId) {
      return window.parlorAvatarFromUser(currentUser);
    }
    const name = window.parlorNormalizeUsername(author).toLowerCase();
    if (avatarMap) {
      const keys = Object.keys(avatarMap);
      for (let i = 0; i < keys.length; i += 1) {
        const row = avatarMap[keys[i]];
        if (window.parlorNormalizeUsername(row.username).toLowerCase() === name && row.avatar_url) {
          return row.avatar_url;
        }
      }
    }
    return "";
  };

  window.parlorClient = function () {
    if (cachedClient) return cachedClient;
    if (!window.supabase) throw new Error("Supabase library failed to load.");
    const c = cfg();
    cachedClient = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: "talon-parlor-auth"
      }
    });
    return cachedClient;
  };

  window.parlorRestHeaders = async function (extra) {
    const config = cfg();
    const client = window.parlorClient && window.parlorClient();
    let token = config.supabaseAnonKey;
    if (client) {
      const { data } = await client.auth.getSession();
      if (data && data.session && data.session.access_token) {
        token = data.session.access_token;
      } else {
        try {
          const fresh = await client.auth.getUser();
          const { data: again } = await client.auth.getSession();
          if (again && again.session && again.session.access_token) {
            token = again.session.access_token;
          }
          void fresh;
        } catch (err) { /* stay on anon key */ }
      }
    }
    return Object.assign({
      apikey: config.supabaseAnonKey,
      Authorization: "Bearer " + token,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: "return=representation"
    }, extra || {});
  };

  window.PARLOR_ADMIN_HANDLE = "Talon86";
  window.PARLOR_ADMIN_EMAIL = "mr_jones86@ymail.com";

  window.parlorNormalizeUsername = function (raw) {
    return String(raw || "").trim().replace(/^@+/, "").replace(/\s+/g, "");
  };

  window.parlorIsAdminEmail = function (user) {
    const email = String(user && user.email || "").trim().toLowerCase();
    return email === String(window.PARLOR_ADMIN_EMAIL || "").toLowerCase();
  };

  window.parlorDisplayName = function (user) {
    if (!user) return "Guest";
    if (window.parlorIsAdminEmail(user)) return window.PARLOR_ADMIN_HANDLE;
    const meta = user.user_metadata || {};
    return window.parlorNormalizeUsername(meta.username || meta.display_name || meta.name) || "Member";
  };

  window.parlorIsAdmin = function (user) {
    if (!user) return false;
    if (window.parlorIsAdminEmail(user)) return true;
    const role = String((user.app_metadata && user.app_metadata.role) || "").toLowerCase();
    return role === "steward" || role === "admin";
  };

  window.parlorStampAdminIdentity = async function (client, user) {
    if (!user || !window.parlorIsAdminEmail(user) || !client) return user;
    const meta = user.user_metadata || {};
    if (meta.username === window.PARLOR_ADMIN_HANDLE && meta.display_name === window.PARLOR_ADMIN_HANDLE) {
      return user;
    }
    const { data, error } = await client.auth.updateUser({
      data: Object.assign({}, meta, {
        username: window.PARLOR_ADMIN_HANDLE,
        display_name: window.PARLOR_ADMIN_HANDLE,
        name: window.PARLOR_ADMIN_HANDLE
      })
    });
    if (error) {
      console.warn(error);
      return user;
    }
    return data.user || user;
  };

  window.parlorRequireSession = async function () {
    const client = window.parlorClient();
    const { data, error } = await client.auth.getSession();
    if (error) console.warn(error);
    const session = data?.session || null;
    if (!session) {
      const here = (location.pathname.split("/").pop() || "forum.html") + location.search + location.hash;
      location.replace("login.html?next=" + encodeURIComponent(here));
      return { session: null, user: null, client, setup: false, isAdmin: false };
    }
    session.user = await window.parlorStampAdminIdentity(client, session.user);
    const isAdmin = window.parlorIsAdmin(session.user);
    session.isAdmin = isAdmin;
    return { session, user: session.user, client, setup: false, isAdmin };
  };

  window.parlorEscape = function (value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  };
})();
