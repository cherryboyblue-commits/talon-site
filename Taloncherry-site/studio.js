(function () {
  const playBtn = document.getElementById("studio-play");
  const prevBtn = document.getElementById("studio-prev");
  const nextBtn = document.getElementById("studio-next");
  const seek = document.getElementById("studio-seek");
  const vol = document.getElementById("studio-vol");
  const nowTitle = document.getElementById("studio-now-title");
  const nowIndex = document.getElementById("studio-now-index");
  const timeEl = document.getElementById("studio-time");
  const onair = document.getElementById("studio-onair");
  const canvas = document.getElementById("studio-eq");
  const vuL = document.getElementById("studio-vu-l");
  const vuR = document.getElementById("studio-vu-r");
  const tubes = Array.prototype.slice.call(document.querySelectorAll(".studio-tube i"));
  const buttons = Array.prototype.slice.call(document.querySelectorAll(".studio-track"));
  if (!playBtn || !buttons.length) return;

  function sizeCanvas() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }
  sizeCanvas();
  window.addEventListener("load", sizeCanvas);
  window.addEventListener("resize", sizeCanvas);

  const tracks = buttons.map(function (btn, i) {
    const row = btn.closest("li") || btn;
    return {
      button: btn,
      src: btn.getAttribute("data-src"),
      title: (row.querySelector(".p-name") && row.querySelector(".p-name").textContent || "").trim(),
      slug: row.id || "",
      index: i
    };
  });

  const audio = document.getElementById("studio-audio") || new Audio();
  audio.preload = "none";
  audio.setAttribute("playsinline", "");

  let ctx = null;
  let analyser = null;
  let gain = null;
  let freq = null;
  let wave = null;
  let playing = false;
  let seeking = false;
  let loading = false;
  let raf = 0;
  let playToken = 0;
  let hashWrites = false;
  let pinTop = true;
  let current = 0;

  function absSrc(src) {
    try { return new URL(src, location.href).href; } catch (err) { return src; }
  }

  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  function duration() {
    const d = audio.duration;
    return isFinite(d) ? d : 0;
  }

  function position() {
    const t = audio.currentTime;
    return isFinite(t) ? t : 0;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    gain = ctx.createGain();
    gain.gain.value = Number(vol.value);
    const media = ctx.createMediaElementSource(audio);
    media.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);
    freq = new Uint8Array(analyser.frequencyBinCount);
    wave = new Uint8Array(analyser.fftSize);
    return ctx;
  }

  function paintIdle() {
    if (vuL) vuL.style.transform = "scaleY(0.08)";
    if (vuR) vuR.style.transform = "scaleY(0.08)";
    tubes.forEach(function (el) {
      el.style.width = "12%";
      el.style.opacity = "0.25";
    });
    if (!canvas) return;
    const g = canvas.getContext("2d");
    g.fillStyle = "#070504";
    g.fillRect(0, 0, canvas.width, canvas.height);
  }

  function paintMeters() {
    if (!playing || !analyser) {
      paintIdle();
      return;
    }
    analyser.getByteFrequencyData(freq);
    analyser.getByteTimeDomainData(wave);
    let peak = 0;
    for (let i = 0; i < wave.length; i++) peak = Math.max(peak, Math.abs(wave[i] - 128));
    const level = Math.min(1, peak / 64);
    if (vuL) vuL.style.transform = "scaleY(" + Math.max(0.08, level * 0.96) + ")";
    if (vuR) vuR.style.transform = "scaleY(" + Math.max(0.08, level * 0.86 + freq[8] / 320) + ")";
    tubes.forEach(function (el, i) {
      const v = freq[4 + i * 6] / 255;
      el.style.width = Math.round(14 + v * 86) + "%";
      el.style.opacity = String(0.25 + v * 0.75);
    });
    if (!canvas) return;
    const g = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    g.fillStyle = "rgba(7, 5, 4, 0.35)";
    g.fillRect(0, 0, w, h);
    const bars = 28;
    const gap = 2;
    const bw = (w - gap * bars) / bars;
    for (let i = 0; i < bars; i++) {
      const bin = freq[Math.floor(i * freq.length / bars)] || 0;
      const bh = Math.max(2, (bin / 255) * (h - 8));
      g.fillStyle = bin > 180 ? "#fbbf24" : "#b45309";
      g.fillRect(i * (bw + gap) + 4, h - bh - 4, bw, bh);
    }
  }

  function syncClock() {
    const d = duration();
    const t = position();
    if (!seeking && d) seek.value = String((t / d) * 1000);
    timeEl.textContent = fmt(t) + " / " + fmt(d);
  }

  function loop() {
    paintMeters();
    syncClock();
    if (playing) raf = requestAnimationFrame(loop);
  }

  function setPlayingUi(on) {
    playBtn.setAttribute("aria-pressed", on ? "true" : "false");
    playBtn.textContent = loading ? "Loading" : on ? "Pause" : "Listen";
    onair.classList.toggle("is-live", on);
  }

  function showPlayPrompt(show) {
    const prompt = document.getElementById("studio-play-prompt");
    if (!prompt) return;
    prompt.hidden = !show;
    if (show && tracks[current]) {
      prompt.textContent = "Tap Play to start " + tracks[current].title + ".";
    }
  }

  function failPlayback() {
    loading = false;
    playing = false;
    setPlayingUi(false);
    playBtn.textContent = "Listen";
    paintIdle();
  }

  function playFrom(offset) {
    ensureContext();
    const track = tracks[current];
    const token = ++playToken;
    const startAt = typeof offset === "number" ? offset : position();
    loading = true;
    playBtn.textContent = "Loading";
    writeHash(track.slug);
    if (!audio.src || absSrc(audio.src) !== absSrc(track.src)) {
      audio.src = track.src;
    }
    const dNow = duration();
    if (startAt > 0.05 && dNow) {
      try { audio.currentTime = Math.min(startAt, Math.max(0, dNow - 0.05)); } catch (err) { /* not seekable yet */ }
    }
    // iOS Safari only honors play() and resume() in the tap's call stack.
    ctx.resume();
    const started = audio.play();
    function seekWhenReady() {
      if (token !== playToken || !(startAt > 0.05)) return;
      const d = duration();
      if (!d) return;
      try { audio.currentTime = Math.min(startAt, Math.max(0, d - 0.05)); } catch (err2) { /* ignore */ }
    }
    if (started && typeof started.then === "function") {
      started.then(seekWhenReady).catch(function (err) {
        if (token !== playToken) return;
        if (err && err.name === "AbortError") return;
        failPlayback();
        showPlayPrompt(true);
      });
    }
  }

  function pausePlayback() {
    playToken += 1;
    if (!audio.paused) audio.pause();
    playing = false;
    loading = false;
    setPlayingUi(false);
    cancelAnimationFrame(raf);
    paintIdle();
    syncClock();
  }

  function applySeek(sliderValue) {
    const d = duration();
    const ratio = Math.min(1, Math.max(0, Number(sliderValue) / 1000));
    if (!d) {
      syncClock();
      return;
    }
    const t = ratio * d;
    try { audio.currentTime = t; } catch (err) { /* metadata not in yet */ }
    syncClock();
  }

  function writeHash(slug) {
    if (!hashWrites || !slug || !history.replaceState) return;
    const y = window.scrollY;
    history.replaceState(null, "", "#" + slug);
    if (window.scrollY !== y) window.scrollTo(0, y);
  }

  function select(index, play) {
    const next = (index + tracks.length) % tracks.length;
    const keepPlay = play === true || (play !== false && playing);
    pausePlayback();
    current = next;
    const track = tracks[current];
    buttons.forEach(function (btn) { btn.classList.remove("is-current"); });
    track.button.classList.add("is-current");
    nowTitle.textContent = track.title;
    nowIndex.textContent = "Track " + String(current + 1).padStart(2, "0") + " / " + String(tracks.length).padStart(2, "0");
    seek.value = "0";
    if (!audio.src || absSrc(audio.src) !== absSrc(track.src)) {
      audio.removeAttribute("src");
      audio.load();
    } else {
      try { audio.currentTime = 0; } catch (err) { /* empty */ }
    }
    syncClock();
    writeHash(track.slug);
    if (keepPlay) playFrom(0);
    else setPlayingUi(false);
  }

  function toggle() {
    if (loading) return;
    if (playing) pausePlayback();
    else playFrom(position());
  }

  function fieldFocused(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName || "";
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY|AUDIO|VIDEO)$/i.test(tag)) return true;
    const role = el.getAttribute && el.getAttribute("role");
    return role === "button" || role === "link" || role === "slider";
  }

  audio.addEventListener("playing", function () {
    playing = true;
    loading = false;
    showPlayPrompt(false);
    setPlayingUi(true);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  });
  audio.addEventListener("waiting", function () {
    if (audio.paused) return;
    loading = true;
    playBtn.textContent = "Loading";
  });
  audio.addEventListener("durationchange", syncClock);
  audio.addEventListener("timeupdate", function () {
    if (!seeking) syncClock();
  });
  audio.addEventListener("ended", function () {
    select(current + 1, true);
  });
  audio.addEventListener("error", failPlayback);

  playBtn.addEventListener("click", toggle);
  prevBtn.addEventListener("click", function () { select(current - 1, true); });
  nextBtn.addEventListener("click", function () { select(current + 1, true); });
  buttons.forEach(function (btn, i) {
    btn.addEventListener("click", function () { select(i, true); });
  });

  seek.addEventListener("pointerdown", function () { seeking = true; });
  seek.addEventListener("input", function () {
    seeking = true;
    applySeek(seek.value);
  });
  function finishSeek() {
    applySeek(seek.value);
    seeking = false;
  }
  seek.addEventListener("change", finishSeek);
  seek.addEventListener("pointerup", finishSeek);
  seek.addEventListener("pointercancel", function () { seeking = false; });

  vol.addEventListener("input", function () {
    if (gain) gain.gain.value = Number(vol.value);
  });

  document.addEventListener("keydown", function (event) {
    if (fieldFocused(event.target) || fieldFocused(document.activeElement)) return;
    if (event.code === "Space") {
      event.preventDefault();
      toggle();
    } else if (event.code === "ArrowRight") select(current + 1, playing);
    else if (event.code === "ArrowLeft") select(current - 1, playing);
  });

  const hash = (location.hash || "").replace(/^#/, "");
  const fromHash = tracks.findIndex(function (t) { return t.slug === hash; });
  const wantsPlay = new URLSearchParams(location.search).get("play") === "1" && fromHash >= 0;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  select(fromHash >= 0 ? fromHash : 0, false);
  hashWrites = true;
  function settleTop() {
    if (wantsPlay) return;
    if (pinTop && window.scrollY) window.scrollTo(0, 0);
  }
  function scrollToTrack() {
    const row = tracks[current] && (tracks[current].button.closest("li") || tracks[current].button);
    if (row && row.scrollIntoView) row.scrollIntoView({ block: "center" });
  }
  settleTop();
  requestAnimationFrame(settleTop);
  window.addEventListener("load", settleTop);
  window.addEventListener("pageshow", settleTop);
  function releasePin() {
    pinTop = false;
    hashWrites = true;
    if ("scrollRestoration" in history) history.scrollRestoration = "auto";
  }
  ["wheel", "touchstart", "keydown"].forEach(function (type) {
    window.addEventListener(type, releasePin, { once: true, passive: true });
  });
  setTimeout(function () {
    settleTop();
    releasePin();
  }, 350);
  if (wantsPlay) {
    pinTop = false;
    scrollToTrack();
    playFrom(0);
    setTimeout(scrollToTrack, 200);
  }
  paintIdle();
})();
