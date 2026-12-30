/* Compact mini player. Remembers the last Studio or song-page track.
   Does not start a second player on pages that already have one. */
(function () {
  var KEY = "talon-mini-player";
  var audio = null;
  var bar = null;

  function pageHasOwnPlayer() {
    return Boolean(document.getElementById("studio-audio") || document.getElementById("radio-iframe") || document.getElementById("song-audio"));
  }

  function readState() {
    try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (err) { return null; }
  }

  function writeState(state) {
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (err) {}
  }

  function saveFrom(media, meta) {
    if (!media || !meta || !meta.src) return;
    writeState({
      src: meta.src,
      title: meta.title || "A song",
      href: meta.href || "",
      time: media.currentTime || 0,
      playing: !media.paused,
      dismissed: false
    });
  }

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "site-mini-player";
    bar.hidden = true;
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Now playing");
    bar.innerHTML =
      '<button type="button" id="site-mini-toggle" aria-label="Play or pause">Play</button>' +
      '<span class="site-mini-title" id="site-mini-title"></span>' +
      '<button type="button" class="site-mini-resume" id="site-mini-resume" hidden>Resume</button>' +
      '<button type="button" id="site-mini-dismiss" aria-label="Dismiss player">Dismiss</button>';
    document.body.append(bar);
    document.getElementById("site-mini-toggle").addEventListener("click", toggle);
    document.getElementById("site-mini-resume").addEventListener("click", function () { play(true); });
    document.getElementById("site-mini-dismiss").addEventListener("click", dismiss);
    return bar;
  }

  function paint(state, blocked) {
    ensureBar();
    if (!state || state.dismissed || !state.src) {
      hideBar();
      return;
    }
    bar.hidden = false;
    document.body.classList.add("has-mini-player");
    document.getElementById("site-mini-title").textContent = state.title || "A song";
    document.getElementById("site-mini-toggle").textContent = state.playing && !blocked ? "Pause" : "Play";
    document.getElementById("site-mini-resume").hidden = !blocked;
  }

  function hideBar() {
    if (bar) bar.hidden = true;
    document.body.classList.remove("has-mini-player");
  }

  function attachAudio(state) {
    if (!audio) {
      audio = new Audio();
      audio.preload = "metadata";
      audio.addEventListener("timeupdate", function () {
        var current = readState();
        if (!current) return;
        current.time = audio.currentTime;
        current.playing = !audio.paused;
        writeState(current);
      });
      audio.addEventListener("ended", function () {
        var current = readState() || {};
        current.playing = false;
        writeState(current);
        paint(current, false);
      });
    }
    if (audio.src !== state.src) audio.src = state.src;
    if (state.time) {
      try { audio.currentTime = state.time; } catch (err) {}
    }
  }

  function play(fromTap) {
    var state = readState();
    if (!state || !state.src) return;
    attachAudio(state);
    var attempt = audio.play();
    if (attempt && attempt.then) {
      attempt.then(function () {
        state.playing = true;
        writeState(state);
        paint(state, false);
      }).catch(function () {
        state.playing = false;
        writeState(state);
        paint(state, true);
      });
    }
    void fromTap;
  }

  function toggle() {
    var state = readState();
    if (!state) return;
    if (audio && !audio.paused) {
      audio.pause();
      state.playing = false;
      writeState(state);
      paint(state, false);
      return;
    }
    play(true);
  }

  function dismiss() {
    if (audio) audio.pause();
    var state = readState() || {};
    state.dismissed = true;
    state.playing = false;
    writeState(state);
    paint(state, false);
  }

  function watchPagePlayer() {
    var studio = document.getElementById("studio-audio");
    var song = document.getElementById("song-audio");
    var media = studio || song;
    if (!media) return;
    var titleEl = document.getElementById("studio-now-title") || document.querySelector(".song-page-card h1");
    function snap() {
      var src = media.currentSrc || media.src;
      if (!src) return;
      saveFrom(media, {
        src: src,
        title: titleEl ? titleEl.textContent.trim() : "A song",
        href: location.href
      });
    }
    media.addEventListener("play", snap);
    media.addEventListener("pause", snap);
    media.addEventListener("timeupdate", snap);
  }

  function boot() {
    watchPagePlayer();
    if (pageHasOwnPlayer()) return;
    var state = readState();
    if (!state || state.dismissed || !state.src) return;
    paint(state, false);
    if (state.playing) play(false);
  }

  window.talonMiniPlayer = { saveFrom: saveFrom, readState: readState };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
