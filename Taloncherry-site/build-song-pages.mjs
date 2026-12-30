#!/usr/bin/env node
/* Build individual original-song pages from existing lyrics and catalog data.
   Never invents lyrics or stories. */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.dirname(fileURLToPath(import.meta.url));
const lyricsDir = path.join(root, "Writing", "Lyrics");
const poetryDir = path.join(root, "Writing", "Poetry Archive");
const outDir = path.join(root, "songs");

const LYRIC_FILES = {
  "the-keeper-of-her-shadow": "The Keeper of Her Shadow.txt",
  "a-stranger-with-your-face": "A stranger with your face.txt",
  "the-big-picture": "The Big Picture.txt",
  "the-confession": "The Confession.txt",
  "cowboys-never-die": "Cowboys Never Die.txt",
  "finding-home": "Finding Home.txt",
  "free-men-get-louder": "Free men get Louder.txt",
  "glass-house": "Glass House.txt",
  "goodnight-liberty": "Goodnight Liberty.txt",
  "the-ides-of-everything": "The Ides of Everything.txt",
  "rearview-heartache": "Rearview Heartache.txt",
  "the-song-of-my-life": "The Song of My Life.txt",
  "sweet-memory": "Sweet Memory.txt",
  "they-call-me-soldier": "Call Me Soldier.txt"
};

const MP3 = {
  "the-keeper-of-her-shadow": "The Keeper of her Shadow/The Keeper of Her Shadow.mp3",
  "a-stranger-with-your-face": "The Keeper of her Shadow/A stranger with your face.mp3",
  "the-big-picture": "The Keeper of her Shadow/The Big Picture Re-Done.mp3",
  "the-confession": "The Keeper of her Shadow/The Confession.mp3",
  "cowboys-never-die": "The Keeper of her Shadow/Cowboyes Never Die Re-Done.mp3",
  "finding-home": "The Keeper of her Shadow/Finding Home Re-Done.mp3",
  "free-men-get-louder": "The Keeper of her Shadow/Free Men Get Louder Re-Done.mp3",
  "glass-house": "The Keeper of her Shadow/Glass house Re-Done.mp3",
  "goodnight-liberty": "The Keeper of her Shadow/Goodnight Liberty Re-Done.mp3",
  "the-ides-of-everything": "The Keeper of her Shadow/The Ides of Everything Re-Done.mp3",
  "the-last-in-line": "The Keeper of her Shadow/The Last in Line.mp3",
  "rearview-heartache": "The Keeper of her Shadow/Rearview Heartache Re-Done.mp3",
  "the-song-of-my-life": "The Keeper of her Shadow/The Song of my Life Re-Done.mp3",
  "sweet-memory": "The Keeper of her Shadow/Sweet Memory Re-Done.mp3"
};

function loadCatalog() {
  const src = fs.readFileSync(path.join(root, "station-songs.js"), "utf8");
  const sandbox = { window: {} };
  Function("window", src)(sandbox.window);
  return sandbox.window.STATION_SONGS.stations.originals.songs;
}

function uniqueOriginals(songs) {
  const seen = new Set();
  const out = [];
  for (const song of songs) {
    if (song.slug.startsWith("for-the-glory-of-god-")) continue;
    const key = song.slug.replace(/-khy9$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...song, slug: key });
  }
  return out;
}

function readLyrics(slug) {
  const file = LYRIC_FILES[slug];
  if (file) {
    const full = path.join(lyricsDir, file);
    if (fs.existsSync(full)) return fs.readFileSync(full, "utf8").trim();
  }
  if (slug === "indelible") {
    const full = path.join(poetryDir, "Indelible.txt");
    if (fs.existsSync(full)) return fs.readFileSync(full, "utf8").trim();
  }
  return "";
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pageHtml(song, lyrics) {
  const title = song.title;
  const desc = lyrics
    ? `${title} by Talon T. Cherry. Lyrics and the Campfire Radio recording.`
    : `${title} by Talon T. Cherry, from Campfire Radio.`;
  const mp3 = MP3[song.slug];
  const player = mp3
    ? `<audio id="song-audio" controls preload="metadata" src="../${mp3.split("/").map(encodeURIComponent).join("/")}"></audio>`
    : `<p><a href="../music.html?station=originals&song=${encodeURIComponent(song.slug)}">Play ${escapeHtml(title)} on Campfire Radio</a></p>`;
  const lyricsBlock = lyrics
    ? `<section aria-labelledby="lyrics-heading"><h2 id="lyrics-heading">Lyrics</h2><div class="song-lyrics">${escapeHtml(lyrics)}</div></section>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} | Talon T. Cherry</title>
    <link rel="canonical" href="https://www.taloncherry.com/songs/${song.slug}.html">
    <meta name="description" content="${escapeHtml(desc)}">
    <meta name="author" content="Talon T. Cherry">
    <meta name="robots" content="index, follow">
    <meta property="og:title" content="${escapeHtml(title)} | Talon T. Cherry">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:url" content="https://www.taloncherry.com/songs/${song.slug}.html">
    <meta property="og:image" content="https://www.taloncherry.com/Images/og-share.jpg">
    <link rel="icon" href="../favicon.ico" sizes="any">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Plus+Jakarta+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="../site-atmosphere.css">
    <link rel="stylesheet" href="../site-chrome.css?v=5">
</head>
<body class="song-body">
    <div class="fixed-sky lake-background"></div>
    <div id="rain-container" class="fixed inset-0 z-[1] pointer-events-none overflow-hidden h-full w-full"></div>
    <script src="../site-atmosphere.js"></script>
    <a class="site-crest-seal" href="../index.html" title="The Talon Cherry Seal">
        <img src="../Images/crest-emblem.png?v=cut" alt="The Talon Cherry Seal" width="96" height="128">
    </a>
    <main class="relative z-10 px-4 pb-24">
        <article class="song-page-card">
            <p>Original song</p>
            <h1>${escapeHtml(title)}</h1>
            ${player}
            ${lyricsBlock}
            <div class="song-page-links">
                <a href="../music.html?station=originals&song=${encodeURIComponent(song.slug)}">Campfire Radio</a>
                <a href="../forum.html?station=originals&song=${encodeURIComponent(song.slug)}&read=1">Talk about this song in the Parlor</a>
                ${mp3 ? '<a href="../studio.html#' + song.slug + '">The Studio</a>' : ""}
            </div>
        </article>
        <p class="js-copyright" style="text-align:center">Copyright © 1986 Talon T. Cherry. All Rights Reserved.</p>
    </main>
    <script src="../site-chrome.js?v=3"></script>
    <script src="../site-player.js?v=3"></script>
</body>
</html>
`;
}

fs.mkdirSync(outDir, { recursive: true });
const songs = uniqueOriginals(loadCatalog());
const missingLyrics = [];
const missingStories = [];
for (const song of songs) {
  const lyrics = readLyrics(song.slug);
  if (!lyrics) missingLyrics.push(song.title);
  missingStories.push(song.title);
  fs.writeFileSync(path.join(outDir, song.slug + ".html"), pageHtml(song, lyrics));
}

const sitemapPath = path.join(root, "sitemap.xml");
let sitemap = fs.readFileSync(sitemapPath, "utf8");
for (const song of songs) {
  const loc = `https://www.taloncherry.com/songs/${song.slug}.html`;
  if (!sitemap.includes(loc)) {
    sitemap = sitemap.replace("</urlset>", `  <url>\n    <loc>${loc}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>\n</urlset>`);
  }
}
fs.writeFileSync(sitemapPath, sitemap);

const report = {
  pages: songs.map((song) => song.slug),
  missingLyrics,
  missingStories
};
fs.writeFileSync(path.join(root, "..", "tests", "song-missing-content.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
