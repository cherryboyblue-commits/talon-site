/* Campfire Radio catalog helpers for the Parlor board and Member Ledgers.
 * Song lists come from station-songs.js (window.STATION_SONGS). Links open
 * music.html?station=&song= so the existing Campfire Radio tune path can play.
 */
(function () {
  var STATION_LABELS = {
    originals: "Originals",
    covers: "Covers",
    christmas: "Christmas"
  };

  function catalog() {
    var pack = window.STATION_SONGS || {};
    var stations = pack.stations || {};
    var out = [];
    Object.keys(stations).forEach(function (key) {
      var station = stations[key] || {};
      (station.songs || []).forEach(function (song) {
        if (!song || !song.slug || !song.title) return;
        out.push({
          station: key,
          slug: String(song.slug),
          title: String(song.title),
          id: song.id || "",
          label: (STATION_LABELS[key] || key) + " · " + song.title
        });
      });
    });
    return out;
  }

  function href(station, slug) {
    return "music.html?station=" + encodeURIComponent(String(station || "")) +
      "&song=" + encodeURIComponent(String(slug || ""));
  }

  function parseRadio(text) {
    var raw = String(text || "");
    var match = raw.match(/\[Radio:\s*([a-z0-9_-]+)\/([a-z0-9_-]+)(?:\s*\|\s*([^\]]+))?\]/i);
    if (!match) return null;
    var station = String(match[1] || "").toLowerCase();
    var slug = String(match[2] || "").toLowerCase();
    var title = String(match[3] || "").trim();
    if (!title) {
      catalog().some(function (song) {
        if (song.station === station && song.slug === slug) {
          title = song.title;
          return true;
        }
        return false;
      });
    }
    return {
      station: station,
      slug: slug,
      title: title || slug.replace(/-/g, " "),
      href: href(station, slug),
      tag: match[0]
    };
  }

  function stripRadio(text) {
    return String(text || "").replace(/\s*\[Radio:\s*[^\]]+\]/gi, "").trim();
  }

  function tagFor(station, slug, title) {
    var cleanTitle = String(title || "").replace(/[\[\]]/g, "").trim();
    return "[Radio: " + String(station || "").toLowerCase() + "/" +
      String(slug || "").toLowerCase() +
      (cleanTitle ? " | " + cleanTitle : "") + "]";
  }

  function fillSelect(select, selected) {
    if (!select) return;
    var keep = String(selected || select.value || "");
    select.replaceChildren();
    var empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "No Campfire Radio track";
    select.append(empty);
    var groups = {};
    catalog().forEach(function (song) {
      if (!groups[song.station]) {
        groups[song.station] = document.createElement("optgroup");
        groups[song.station].label = STATION_LABELS[song.station] || song.station;
        select.append(groups[song.station]);
      }
      var option = document.createElement("option");
      option.value = song.station + "/" + song.slug;
      option.textContent = song.title;
      option.dataset.title = song.title;
      groups[song.station].append(option);
    });
    if (keep) select.value = keep;
  }

  function selectedSong(select) {
    if (!select || !select.value) return null;
    var parts = String(select.value).split("/");
    if (parts.length < 2) return null;
    var station = parts[0];
    var slug = parts.slice(1).join("/");
    var option = select.options[select.selectedIndex];
    var title = option && (option.dataset.title || option.textContent) || slug;
    return { station: station, slug: slug, title: title, href: href(station, slug) };
  }

  function renderLink(radio) {
    if (!radio) return null;
    var link = document.createElement("a");
    link.className = "parlor-radio-link";
    link.href = radio.href;
    link.textContent = "Campfire Radio · " + radio.title;
    return link;
  }

  window.parlorCampfire = {
    catalog: catalog,
    href: href,
    parse: parseRadio,
    strip: stripRadio,
    tagFor: tagFor,
    fillSelect: fillSelect,
    selectedSong: selectedSong,
    renderLink: renderLink
  };
})();
