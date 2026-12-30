/* House header and map. Opens only on tap, click, or keyboard. */
(function () {
  var ROOMS = [
    { group: "House", items: [
      { href: "index.html", label: "Home", match: /(^\/$|index\.html$)/ }
    ]},
    { group: "Music", items: [
      { href: "studio.html", label: "The Studio", match: /studio\.html$|\/the-studio\/?$/ },
      { href: "music.html", label: "Campfire Radio", match: /music\.html$/ }
    ]},
    { group: "Writing", items: [
      { href: "reading-room.html", label: "Reading Room", match: /reading-room\.html$/ },
      { href: "writings.html", label: "Cabin library", match: /writings\.html$/ },
      { href: "life.html", label: "Memoir", match: /life\.html$/ }
    ]},
    { group: "Community", items: [
      { href: "forum.html", label: "Parlor", match: /forum\.html$/ },
      { href: "member.html", label: "Member Ledgers", match: /member\.html$/ },
      { href: "directory.html", label: "Directory", match: /directory\.html$/ }
    ]},
    { group: "Also in the house", items: [
      { href: "social.html", label: "Social", match: /social\.html$/ },
      { href: "index.html#mail-bag", label: "Mail Bag", match: /#mail-bag$/ },
      { href: "login.html", label: "Parlor door", match: /login\.html$|signup\.html$/ },
      { href: "unsubscribe.html", label: "Mail preferences", match: /unsubscribe\.html$/ }
    ]}
  ];

  function prefix() {
    return /\/songs\//.test(location.pathname) ? "../" : "";
  }

  function currentPath() {
    return location.pathname.split("/").pop() || "index.html";
  }

  function isCurrent(item) {
    var path = location.pathname + location.hash;
    if (item.match && item.match.test(path)) return true;
    if (item.href === "index.html" && (currentPath() === "" || currentPath() === "index.html")) return true;
    return currentPath() === item.href.split("#")[0] && !item.href.includes("#");
  }

  function readSessionName() {
    try {
      var raw = localStorage.getItem("talon-parlor-auth");
      if (!raw) return "";
      var parsed = JSON.parse(raw);
      var user = parsed && (parsed.user || (parsed.currentSession && parsed.currentSession.user) || parsed);
      var meta = (user && user.user_metadata) || {};
      return String(meta.username || meta.display_name || meta.name || "").trim();
    } catch (err) {
      return "";
    }
  }

  function mount() {
    if (document.querySelector(".site-chrome")) return;
    var base = prefix();
    var header = document.createElement("header");
    header.className = "site-chrome";
    header.setAttribute("aria-label", "House");
    header.innerHTML =
      '<a class="site-chrome-logo" href="' + base + 'index.html" title="The Talon Cherry Seal">' +
        '<img class="site-chrome-crest" src="' + base + 'Images/crest-icon.png?v=tab" alt="The Talon Cherry Seal" width="44" height="44">' +
        '<span class="site-chrome-name">Talon Cherry</span>' +
      "</a>" +
      '<div class="site-chrome-actions">' +
        '<a class="site-chrome-account" id="site-chrome-account" href="' + base + 'login.html">Sign in</a>' +
        '<button type="button" class="site-chrome-menu" id="site-chrome-menu" aria-expanded="false" aria-controls="house-map">Menu</button>' +
      "</div>";
    document.body.insertBefore(header, document.body.firstChild);
    document.querySelectorAll(".site-crest-seal").forEach(function (seal) {
      seal.hidden = true;
      seal.setAttribute("aria-hidden", "true");
      seal.tabIndex = -1;
    });

    var backdrop = document.createElement("div");
    backdrop.className = "house-map-backdrop";
    backdrop.id = "house-map-backdrop";
    backdrop.hidden = true;

    var nav = document.createElement("nav");
    nav.className = "house-map";
    nav.id = "house-map";
    nav.hidden = true;
    nav.setAttribute("aria-label", "House map");
    var html =
      '<button type="button" class="house-map-close" id="house-map-close">Close</button>' +
      '<a class="house-map-crest" href="' + base + 'index.html" title="The Talon Cherry Seal">' +
        '<img src="' + base + 'Images/crest-emblem.png?v=cut" alt="The Talon Cherry Seal" width="88" height="107">' +
      "</a>" +
      "<h2>House map</h2>";
    ROOMS.forEach(function (room) {
      html += '<div class="house-map-group"><p class="house-map-kicker">' + room.group + "</p>";
      room.items.forEach(function (item) {
        var current = isCurrent(item) ? ' aria-current="page"' : "";
        html += '<a href="' + base + item.href + '"' + current + ">" + item.label + "</a>";
      });
      html += "</div>";
    });
    nav.innerHTML = html;
    document.body.append(backdrop, nav);

    var menuBtn = document.getElementById("site-chrome-menu");
    var closeBtn = document.getElementById("house-map-close");
    function setOpen(open) {
      nav.hidden = !open;
      backdrop.hidden = !open;
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      document.body.classList.toggle("house-map-open", open);
      if (open) closeBtn.focus();
      else menuBtn.focus();
    }
    menuBtn.addEventListener("click", function () { setOpen(nav.hidden); });
    closeBtn.addEventListener("click", function () { setOpen(false); });
    backdrop.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !nav.hidden) setOpen(false);
    });

    var account = document.getElementById("site-chrome-account");
    var name = readSessionName();
    if (name) {
      account.textContent = name;
      account.href = base + "member.html?user=" + encodeURIComponent(name);
    }

    document.querySelectorAll(".js-copyright").forEach(function (copy) {
      if (copy.querySelector(".site-foot-crest")) return;
      var mark = document.createElement("a");
      mark.className = "site-foot-crest";
      mark.href = base + "index.html";
      mark.title = "The Talon Cherry Seal";
      mark.innerHTML = '<img src="' + base + 'Images/crest-icon.png?v=tab" alt="" width="28" height="28">';
      copy.insertBefore(mark, copy.firstChild);
    });

    function lightBehindHeader() {
      var rect = header.getBoundingClientRect();
      var sampleY = Math.min(window.innerHeight - 2, Math.max(1, Math.round(rect.top + rect.height / 2)));
      var points = [0.18, 0.5, 0.82];
      var previous = header.style.pointerEvents;
      header.style.pointerEvents = "none";
      var light = false;
      try {
        for (var i = 0; i < points.length; i += 1) {
          var el = document.elementFromPoint(Math.round(window.innerWidth * points[i]), sampleY);
          while (el && el !== document.body) {
            var bg = window.getComputedStyle(el).backgroundColor || "";
            var match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
            if (match) {
              var alpha = match[4] == null ? 1 : Number(match[4]);
              var luma = (Number(match[1]) * 0.2126 + Number(match[2]) * 0.7152 + Number(match[3]) * 0.0722) / 255;
              if (alpha >= 0.55 && luma >= 0.72) {
                light = true;
                break;
              }
            }
            el = el.parentElement;
          }
          if (light) break;
        }
      } finally {
        header.style.pointerEvents = previous;
      }
      return light;
    }

    function paintChromeContrast() {
      var scrolled = window.scrollY > 10;
      header.classList.toggle("is-scrolled", scrolled);
      header.classList.toggle("is-over-light", lightBehindHeader());
    }
    paintChromeContrast();
    window.addEventListener("scroll", paintChromeContrast, { passive: true });
    window.addEventListener("resize", paintChromeContrast);

    function labelLocateButton() {
      var locate = document.getElementById("sky-locate");
      if (!locate || locate.dataset.sceneHint === "1") return;
      locate.dataset.sceneHint = "1";
      locate.title = "Sets the live weather for your scene";
      locate.setAttribute("aria-label", "Use my location. Sets the live weather for your scene.");
    }
    labelLocateButton();
    var locateWatch = new MutationObserver(labelLocateButton);
    locateWatch.observe(document.body, { childList: true, subtree: true });

    if (window.parlorClient) {
      window.parlorClient().auth.getSession().then(function (pack) {
        var user = pack && pack.data && pack.data.session && pack.data.session.user;
        if (!user) return;
        var handle = (window.parlorDisplayName && window.parlorDisplayName(user)) || name || "Member";
        account.textContent = handle;
        account.href = base + "member.html?user=" + encodeURIComponent(handle);
      }).catch(function () {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
