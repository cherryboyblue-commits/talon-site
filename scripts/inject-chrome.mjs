import fs from "fs";
import path from "path";

const root = path.join(process.cwd(), "Taloncherry-site");
const pages = [
  "index.html", "music.html", "studio.html", "writings.html", "life.html",
  "social.html", "forum.html", "member.html", "directory.html", "login.html",
  "signup.html", "reading-room.html", "unsubscribe.html", "404.html"
];

for (const file of pages) {
  const full = path.join(root, file);
  let html = fs.readFileSync(full, "utf8");
  const prefix = file === "404.html" ? "/" : "";
  if (!html.includes("site-chrome.css")) {
    html = html.replace("</head>", `    <link rel="stylesheet" href="${prefix}site-chrome.css">\n</head>`);
  }
  if (!html.includes("site-chrome.js")) {
    html = html.replace("</body>", `    <script src="${prefix}site-chrome.js"></script>\n    <script src="${prefix}site-player.js"></script>\n</body>`);
  }
  fs.writeFileSync(full, html);
  console.log("chrome", file);
}
