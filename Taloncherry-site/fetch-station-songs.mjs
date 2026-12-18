/**
 * Build Campfire Radio's song list from each station's public YouTube playlist.
 *
 * No YouTube API key is required. The script reads the playlist page (the same
 * page a browser loads) and follows the public "load more" continuation until
 * every video is collected. The RSS feed is not used, because it stops at 15.
 *
 * Run from the repo on each deploy. If a playlist cannot be read, or the read
 * comes back short, that station keeps the list already saved in
 * station-songs.js and the script still exits 0 so the site publishes.
 *
 * Song slugs come from the title. The first song with a given slug keeps it.
 * A later song on the same station gets a short suffix from its video id, so
 * two "Round Here" links stay distinct. Appending songs does not rename the
 * earlier slug. Reordering two songs that share a title can swap which one
 * keeps the short slug.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.dirname(fileURLToPath(import.meta.url));
const siteFile = path.join(root, "cms", "site.json");
const songsFile = path.join(root, "station-songs.js");
const linksFile = path.join(root, "station-links.txt");
const musicFile = path.join(root, "music.html");
const LINK_ORIGIN = "https://www.taloncherry.com/music.html";

const KNOWN_KEYS = {
  "PLBdtLFHJumFRVJ8E4Ho45ta27in43jgOT": "originals",
  "PLBdtLFHJumFT7clrjH-dQZIrex0Ha87fd": "covers",
  "PLBdtLFHJumFTS0oKkRWQmKB1CrXDMV4nx": "christmas",
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function playlistIdOf(raw) {
  const text = String(raw || "").trim();
  const listed = text.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (listed) return listed[1];
  if (/^[A-Za-z0-9_-]+$/.test(text)) return text;
  return "";
}

export function slugify(title) {
  const slug = String(title || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return slug;
}

function idSlug(id) {
  return String(id || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function assignSlugs(songs) {
  const used = new Set();
  return songs.map((song) => {
    const id = idSlug(song.id) || "song";
    const base = slugify(song.title) || id;
    let slug = base;
    if (used.has(slug)) {
      slug = "";
      for (let n = 4; n <= id.length; n += 2) {
        const candidate = base + "-" + id.slice(0, n);
        if (!used.has(candidate)) {
          slug = candidate;
          break;
        }
      }
      if (!slug) slug = base + "-" + id;
      let extra = 2;
      while (used.has(slug)) {
        slug = base + "-" + id + "-" + extra;
        extra += 1;
      }
    }
    used.add(slug);
    return { id: song.id, title: song.title, slug };
  });
}

function stationKey(station, playlistId, used) {
  const raw = String(station.key || "").trim().toLowerCase();
  let key = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw) ? raw : (KNOWN_KEYS[playlistId] || slugify(station.title) || slugify(playlistId));
  if (!key) key = "station";
  const base = key;
  let n = 2;
  while (used.has(key)) {
    key = base + "-" + n;
    n += 1;
  }
  used.add(key);
  return key;
}

function readStations() {
  const data = JSON.parse(fs.readFileSync(siteFile, "utf8"));
  const list = (data.music && data.music.stations) || [];
  const used = new Set();
  return list.map((station) => {
    const playlistId = playlistIdOf(station.playlist_id);
    return {
      key: stationKey(station, playlistId, used),
      playlistId,
      title: String(station.title || "").trim(),
    };
  }).filter((station) => station.playlistId);
}

function readPrevious() {
  try {
    const text = fs.readFileSync(songsFile, "utf8");
    const marker = "window.STATION_SONGS = ";
    const start = text.indexOf(marker);
    if (start === -1) return { stations: {} };
    let json = text.slice(start + marker.length).trim();
    if (json.endsWith(";")) json = json.slice(0, -1);
    const data = JSON.parse(json);
    if (!data || typeof data !== "object" || !data.stations) return { stations: {} };
    return data;
  } catch {
    return { stations: {} };
  }
}

function previousFor(previous, station) {
  const stations = previous.stations || {};
  if (stations[station.key] && stations[station.key].playlistId === station.playlistId) {
    return stations[station.key];
  }
  for (const entry of Object.values(stations)) {
    if (entry && entry.playlistId === station.playlistId) return entry;
  }
  return null;
}

function walk(node, visit, depth = 0) {
  if (!node || typeof node !== "object" || depth > 40) return;
  visit(node);
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit, depth + 1);
  } else {
    for (const key of Object.keys(node)) walk(node[key], visit, depth + 1);
  }
}

function cleanTitle(title) {
  return String(title || "").replace(/\s+/g, " ").trim();
}

function collect(rootNode) {
  const videos = [];
  const tokens = [];
  let reported = null;
  walk(rootNode, (node) => {
    if (node.playlistVideoRenderer && node.playlistVideoRenderer.videoId) {
      const renderer = node.playlistVideoRenderer;
      const title = cleanTitle(
        (renderer.title && renderer.title.runs || []).map((run) => run.text).join("")
        || (renderer.title && renderer.title.simpleText)
        || ""
      );
      videos.push({ id: renderer.videoId, title });
    }
    if (node.lockupViewModel && node.lockupViewModel.contentId) {
      const lock = node.lockupViewModel;
      const kind = lock.contentType || "";
      if (!kind || kind === "LOCKUP_CONTENT_TYPE_VIDEO") {
        const id = String(lock.contentId);
        if (/^[A-Za-z0-9_-]{11}$/.test(id)) {
          const title = cleanTitle(lock.metadata && lock.metadata.lockupMetadataViewModel && lock.metadata.lockupMetadataViewModel.title && lock.metadata.lockupMetadataViewModel.title.content);
          videos.push({ id, title });
        }
      }
    }
    if (node.continuationItemRenderer) {
      walk(node.continuationItemRenderer, (inner) => {
        if (inner.continuationCommand && inner.continuationCommand.token) tokens.push(inner.continuationCommand.token);
      }, 0);
    }
    const text = typeof node.simpleText === "string" ? node.simpleText : (typeof node.content === "string" ? node.content : "");
    const count = text.match(/^(\d[\d,]*)\s+videos?$/i);
    if (count) reported = Number(count[1].replace(/,/g, ""));
  });
  return { videos, tokens, reported };
}

async function fetchPlaylist(playlistId) {
  const pageUrl = "https://www.youtube.com/playlist?list=" + encodeURIComponent(playlistId) + "&hl=en";
  const page = await fetch(pageUrl, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(20000),
  });
  if (!page.ok) throw new Error("playlist page HTTP " + page.status);
  const html = await page.text();
  const initial = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)
    || html.match(/ytInitialData\s*=\s*(\{.*?\});<\/script>/s);
  if (!initial) throw new Error("playlist page had no video list");
  const apiKey = (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1];
  const clientVersion = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1];
  if (!apiKey || !clientVersion) throw new Error("playlist page had no public client details");
  const data = JSON.parse(initial[1]);
  const first = collect(data);
  const videos = first.videos.slice();
  let reported = first.reported;
  const queue = [];
  const seen = new Set();
  for (const token of first.tokens) {
    if (!seen.has(token)) {
      seen.add(token);
      queue.push(token);
    }
  }
  const context = { client: { clientName: "WEB", clientVersion, hl: "en", gl: "US" } };
  let pages = 0;
  while (queue.length && pages < 40) {
    const token = queue.shift();
    pages += 1;
    const response = await fetch("https://www.youtube.com/youtubei/v1/browse?key=" + encodeURIComponent(apiKey) + "&prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": UA,
        Origin: "https://www.youtube.com",
        Referer: pageUrl,
      },
      body: JSON.stringify({ context, continuation: token }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("playlist continuation HTTP " + response.status);
    const body = await response.json();
    const more = collect(body);
    if (more.reported && !reported) reported = more.reported;
    videos.push(...more.videos);
    for (const next of more.tokens) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  const unique = [];
  const ids = new Set();
  for (const video of videos) {
    if (!video.id || ids.has(video.id)) continue;
    ids.add(video.id);
    unique.push({ id: video.id, title: video.title || "Untitled" });
  }
  if (!unique.length) throw new Error("playlist was empty");
  if (reported && unique.length < reported * 0.95) {
    throw new Error("playlist was short (" + unique.length + " of " + reported + ")");
  }
  return { songs: assignSlugs(unique), reported: reported || unique.length };
}

function contentHash(stations) {
  return crypto.createHash("sha256").update(JSON.stringify(stations)).digest("hex").slice(0, 10);
}

function writeAtomic(dest, contents) {
  const tmp = dest + ".tmp";
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, dest);
}

function writeSongs(payload) {
  const json = JSON.stringify(payload, null, 2).replace(/</g, "\\u003c");
  const js = "/* Campfire Radio songs. Generated by fetch-station-songs.mjs from the public YouTube playlists. */\nwindow.STATION_SONGS = " + json + ";\n";
  writeAtomic(songsFile, js);
}

function writeLinks(payload) {
  const lines = [
    "Campfire Radio song links",
    LINK_ORIGIN + "?station=STATION&song=SLUG",
    "Generated: " + payload.fetchedAt,
    "A station and a song open that song. Any other visit starts the radio the usual way.",
    "",
    "station\ttitle\turl",
  ];
  for (const [key, entry] of Object.entries(payload.stations)) {
    const updated = entry.updatedAt || payload.fetchedAt;
    lines.push("# " + key + "\t" + (entry.songs || []).length + " songs\tupdated " + updated);
    for (const song of entry.songs || []) {
      const title = song.title.replace(/[\t\r\n]+/g, " ").trim();
      const url = LINK_ORIGIN + "?station=" + encodeURIComponent(key) + "&song=" + encodeURIComponent(song.slug);
      lines.push(key + "\t" + title + "\t" + url);
    }
  }
  lines.push("");
  writeAtomic(linksFile, lines.join("\n"));
}

function writeCacheKey(hash) {
  const html = fs.readFileSync(musicFile, "utf8");
  const next = html.replace(/station-songs\.js\?v=[A-Za-z0-9]+/, "station-songs.js?v=" + hash);
  if (next === html) {
    if (!html.includes("station-songs.js?v=")) {
      console.warn("music.html has no station-songs.js cache key to update.");
    }
    return;
  }
  fs.writeFileSync(musicFile, next);
}

function selfTest() {
  const one = assignSlugs([
    { id: "PeCI9zsHXOo", title: "The Weight" },
    { id: "AAAAAAAAAAA", title: "Round Here" },
    { id: "LXEqPjN-6mE", title: "Round Here" },
    { id: "LXEqPjN-6mE", title: "Round Here!" },
  ]);
  if (one[0].slug !== "the-weight") throw new Error("weight slug");
  if (one[1].slug !== "round-here") throw new Error("first duplicate should keep the short slug");
  if (one[2].slug !== "round-here-lxeq") throw new Error("second duplicate suffix " + one[2].slug);
  if (one[1].slug === one[2].slug || one[2].slug === one[3].slug) throw new Error("slugs collided");
  const underscored = assignSlugs([
    { id: "KnCaAFOhghY", title: "A stranger with Your Face" },
    { id: "kh_y9zHDHtA", title: "A Stranger with your face" },
  ]);
  if (underscored[1].slug !== "a-stranger-with-your-face-khy9") {
    throw new Error("underscore suffix " + underscored[1].slug);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(underscored[1].slug)) throw new Error("slug charset");
  if (slugify("The streets of Aberdeen \"Abilene\"") !== "the-streets-of-aberdeen-abilene") {
    throw new Error("quote slug");
  }
  console.log("slug self-test ok");
}

async function main() {
  if (process.argv.includes("--self-test")) {
    selfTest();
    return;
  }
  const wanted = readStations();
  const previous = readPrevious();
  const stations = {};
  let refreshed = 0;
  for (const station of wanted) {
    const saved = previousFor(previous, station);
    try {
      const fresh = await fetchPlaylist(station.playlistId);
      stations[station.key] = {
        playlistId: station.playlistId,
        updatedAt: new Date().toISOString(),
        songs: fresh.songs,
      };
      refreshed += 1;
      console.log(station.key + ": " + fresh.songs.length + " songs (playlist lists " + fresh.reported + ")");
    } catch (err) {
      if (saved && Array.isArray(saved.songs) && saved.songs.length) {
        stations[station.key] = {
          playlistId: station.playlistId,
          updatedAt: saved.updatedAt || previous.fetchedAt || "",
          songs: saved.songs,
        };
        console.warn(station.key + ": could not refresh (" + err.message + "). Keeping " + saved.songs.length + " saved songs.");
      } else {
        console.warn(station.key + ": could not refresh (" + err.message + "). No saved list to keep.");
      }
    }
  }
  if (!Object.keys(stations).length) {
    console.warn("Campfire Radio song list was not updated. The site will publish with the last list saved in the repo.");
    return;
  }
  const fetchedAt = new Date().toISOString();
  const payload = { fetchedAt, stations };
  writeSongs(payload);
  writeLinks(payload);
  writeCacheKey(contentHash(stations));
  if (refreshed === 0) {
    console.warn("No playlist could be refreshed. Wrote the last saved song list again so the radio keeps working.");
  }
}

selfTest();
main().catch((err) => {
  console.warn("Campfire Radio song list was not updated (" + (err && err.message ? err.message : err) + "). The site will publish with the last list saved in the repo.");
  process.exit(0);
});
