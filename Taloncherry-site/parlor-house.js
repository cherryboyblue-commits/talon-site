/* House helpers for the Parlor: community-thread detection and newest members. */
(function () {
  var COMMUNITY_RE = /theme of the month|monthly theme|#themeofthemonth|weekly question|#weeklyquestion|pass the chair|#passthechair|#community\b/i;

  window.parlorIsCommunityNote = function (record) {
    var text = String((record && (record.note || record.message || record.display)) || "");
    return COMMUNITY_RE.test(text);
  };

  window.parlorWithinEditWindow = function (created, minutes) {
    var stamp = Date.parse(created || "");
    if (!stamp) return false;
    var windowMs = (Number(minutes) || 10) * 60 * 1000;
    return Date.now() - stamp <= windowMs;
  };

  window.parlorMountNewestMembers = async function (host) {
    if (!host) return;
    host.hidden = true;
    host.replaceChildren();
    try {
      var headers = await window.parlorRestHeaders();
      var url = window.parlorProfilesUrl() +
        "?select=user_id,username,avatar_url,created_at,revoked&order=created_at.desc&limit=8";
      var res = await fetch(url, { method: "GET", headers: headers });
      if (!res.ok) {
        res = await fetch(
          window.parlorProfilesUrl() + "?select=user_id,username,avatar_url,created_at&order=created_at.desc&limit=8",
          { method: "GET", headers: headers }
        );
      }
      if (!res.ok) return;
      var rows = await res.json();
      var members = (Array.isArray(rows) ? rows : []).filter(function (row) {
        return row && row.username && !row.revoked;
      }).slice(0, 6);
      if (!members.length) return;
      var kicker = document.createElement("p");
      kicker.className = "newest-kicker";
      kicker.textContent = "Newest members";
      var title = document.createElement("h2");
      title.className = "newest-title";
      title.textContent = "Welcome them to the house";
      var list = document.createElement("ul");
      list.className = "newest-list";
      members.forEach(function (row) {
        var item = document.createElement("li");
        var link = document.createElement("a");
        link.className = "newest-card";
        link.href = window.parlorMemberHref
          ? window.parlorMemberHref(row.username)
          : ("member.html?user=" + encodeURIComponent(row.username));
        var faceUrl = window.parlorSafeMediaUrl ? window.parlorSafeMediaUrl(row.avatar_url) : "";
        if (faceUrl) {
          var face = document.createElement("img");
          face.className = "newest-face";
          face.src = faceUrl;
          face.alt = "";
          link.append(face);
        } else {
          var mark = document.createElement("span");
          mark.className = "newest-face newest-face-fallback";
          mark.textContent = String(row.username).slice(0, 2).toUpperCase();
          link.append(mark);
        }
        var name = document.createElement("span");
        name.className = "newest-name";
        name.textContent = row.username;
        link.append(name);
        item.append(link);
        list.append(item);
      });
      host.append(kicker, title, list);
      host.hidden = false;
    } catch (err) {
      console.warn("newest members", err);
      host.hidden = true;
    }
  };
})();
