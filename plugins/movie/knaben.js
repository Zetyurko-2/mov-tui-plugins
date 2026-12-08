// @description Knaben Multi-Tracker - Aggregated movie, series & drama torrents (TPB, 1337x, Nyaa, RuTracker)

var KNABEN_API = "https://api.knaben.org/v1";
  var CINEMETA = "https://v3-cinemeta.strem.io";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
  var TRACKERS = [
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "udp://exodus.desync.com:6969/announce",
    "udp://open.demonii.com:1337/announce",
    "udp://open.tracker.cl:1337/announce",
    "udp://tracker.dler.org:6969/announce",
    "udp://explodie.org:6969/announce",
    "udp://tracker.bittor.pw:1337/announce",
    "udp://tracker.qu.ax:6969/announce",
    "udp://tracker.nyaa.vc:6969/announce",
    "udp://tracker.ducks.party:1984/announce",
    "udp://tracker.peerfect.org:6969/announce"
  ];
  var JUNK_EXT_RE = /\.(zip|rar|7z|tar|gz|exe|msi|iso|pdf|epub|cbz|cbr|flac|mp3|wav|m4a|srt|ass)$/i;
  var JUNK_KW_RE = /\b(soundtrack|\bost\b|score|sample|camrip|hdcam|telesync|\bts\b|xxx|porn)\b/i;

  function getJson(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, {
      headers: { "Accept": "application/json", "User-Agent": UA },
      timeoutMs: timeoutMs || 9000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "HTTP " + resp.status);
    }
    return JSON.parse(resp.body);
  }

  function queryKnaben(q, categories, size) {
    var payload = {
      search_type: "100%",
      search_field: "title",
      query: q,
      size: size || 30,
      order_by: "seeders",
      order_direction: "desc",
      hide_unsafe: true,
      hide_xxx: true
    };
    if (categories && categories.length) {
      payload.categories = categories;
    }
    var resp = http.post(KNABEN_API, {
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": UA
      },
      body: JSON.stringify(payload),
      timeoutMs: 8000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "Knaben HTTP " + resp.status);
    }
    var parsed = JSON.parse(resp.body);
    return parsed.hits || [];
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function cleanQueryTitle(s) {
    return String(s || "")
      .replace(/[\x27\u2019\x60:!?.,\-_/\\()[\]]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normWords(s) {
    var clean = String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!clean) return [];
    var parts = clean.split(" ");
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i]) out.push(parts[i]);
    }
    return out;
  }

  function titleTokensMatch(targetTitle, releaseName) {
    var tw = normWords(targetTitle);
    var rw = normWords(releaseName);
    if (!tw.length || !rw.length) return false;
    var rSet = {};
    var i;
    for (i = 0; i < rw.length; i++) rSet[rw[i]] = true;
    var matched = 0;
    var needed = 0;
    for (i = 0; i < tw.length; i++) {
      var tok = tw[i];
      if (tok === "the" || tok === "a" || tok === "an" || tok === "of") {
        if (tw.length > 2) continue;
      }
      needed++;
      if (rSet[tok]) matched++;
    }
    if (needed === 0) needed = tw.length;
    return matched === needed;
  }

  function releaseEpisodeMatch(name, seasonNum, epNum) {
    var s = String(name || "");
    var seMatch = s.match(/\bs0*(\d{1,2})e0*(\d{1,3})(?:\s*[-~]\s*e?0*(\d{1,3}))?/i) ||
                  s.match(/\b(\d{1,2})x0*(\d{1,3})\b/i);
    if (seMatch) {
      var ps = parseInt(seMatch[1], 10);
      var pe1 = parseInt(seMatch[2], 10);
      var pe2 = seMatch[3] ? parseInt(seMatch[3], 10) : pe1;
      if (seasonNum > 0 && ps !== seasonNum) return false;
      return epNum >= pe1 && epNum <= pe2;
    }
    // Check explicit season marker without E## (e.g. S01 Complete, Season 2)
    var sOnly = s.match(/(?:\bs0*(\d{1,2})\b|\bseason\s*0*(\d{1,2})\b)/i);
    if (sOnly) {
      var psOnly = parseInt(sOnly[1] || sOnly[2], 10);
      if (seasonNum > 0 && psOnly !== seasonNum) return false;
    }
    // Check standalone episode range or single episode marker (e.g. E01, Ep 05, E01-E16)
    var epRange = s.match(/\bep?(?:isode)?[\s._-]*0*(\d{1,3})\s*[-~]\s*ep?0*(\d{1,3})\b/i);
    if (epRange) {
      var re1 = parseInt(epRange[1], 10);
      var re2 = parseInt(epRange[2], 10);
      return epNum >= re1 && epNum <= re2;
    }
    var epSingle = s.match(/\bep(?:isode)?[\s._-]*0*(\d{1,3})\b|\be0*(\d{1,3})\b/i);
    if (epSingle) {
      var es = parseInt(epSingle[1] || epSingle[2], 10);
      return es === epNum;
    }
    // Season pack / batch without conflicting single-episode marker
    if (sOnly || /\b(complete|batch|full\s*season)\b/i.test(s)) {
      return true;
    }
    return false;
  }

  function parseQuality(name) {
    var s = String(name || "").toLowerCase();
    if (/2160p|4k|uhd/.test(s)) return 2160;
    if (/1440p/.test(s)) return 1440;
    if (/1080p/.test(s)) return 1080;
    if (/720p/.test(s)) return 720;
    if (/480p|360p/.test(s)) return 480;
    return 1080;
  }

  function formatSize(bytes) {
    var b = Number(bytes) || 0;
    if (b <= 0) return "";
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(0) + " MB";
    return (b / 1024).toFixed(0) + " KB";
  }

  function parseTrackersFromMagnet(mag) {
    var out = [];
    var seen = {};
    var i;
    if (mag) {
      var parts = String(mag).split("&tr=");
      for (i = 1; i < parts.length; i++) {
        var tr = parts[i].split("&")[0];
        try { tr = url.decode(tr); } catch (_e) {}
        if (tr && !seen[tr]) {
          seen[tr] = true;
          out.push(tr);
        }
      }
    }
    for (i = 0; i < TRACKERS.length; i++) {
      if (!seen[TRACKERS[i]]) {
        seen[TRACKERS[i]] = true;
        out.push(TRACKERS[i]);
      }
    }
    return out;
  }

  function buildMagnet(btih, name, trackers) {
    var m = "magnet:?xt=urn:btih:" + String(btih).toLowerCase();
    if (name) m += "&dn=" + url.encode(name);
    for (var i = 0; i < (trackers || []).length; i++) {
      m += "&tr=" + url.encode(trackers[i]);
    }
    return m;
  }

  function parseTarget(mediaID, episodeKey) {
    var raw = String(mediaID || "").trim();
    var mType = "movie";
    var imdbId = "";
    var year = 0;
    var title = "";
    if (raw.indexOf("agg|") === 0) {
      var parts = raw.split("|");
      mType = parts[1] || "movie";
      imdbId = parts[2] || "";
      year = parseInt(parts[3] || "0", 10) || 0;
      title = parts.slice(4).join("|").trim();
    } else if (raw.indexOf("|") > 0) {
      var seg = raw.split("|");
      mType = seg[0] || "movie";
      imdbId = seg[1] || "";
    } else {
      imdbId = raw;
    }
    var seasonNum = 0;
    var epNum = 0;
    var epRaw = String(episodeKey || "").trim();
    if (epRaw && epRaw !== "main") {
      var eSeg = epRaw.split(":");
      if (eSeg.length >= 3) {
        seasonNum = parseInt(eSeg[1], 10) || 1;
        epNum = parseInt(eSeg[2], 10) || 1;
      } else if (eSeg.length === 2) {
        seasonNum = parseInt(eSeg[0], 10) || 1;
        epNum = parseInt(eSeg[1], 10) || 1;
      }
      if (mType === "movie") mType = "series";
    }
    return { mType: mType, imdbId: imdbId, year: year, title: title, seasonNum: seasonNum, epNum: epNum };
  }

  function mapCinemetaList(metas, fallbackType) {
    var items = [];
    for (var i = 0; i < (metas || []).length; i++) {
      var m = metas[i];
      if (!m || !m.id) continue;
      var t = m.type || fallbackType || "movie";
      items.push({
        id: t + "|" + m.id,
        title: m.name || m.id,
        mediaType: t === "series" ? "series" : "movie",
        posterUrl: m.poster || "",
        year: parseInt(String(m.year || m.releaseInfo || "").slice(0, 4), 10) || 0
      });
    }
    return items;
  }

  function shortOrigin(origin) {
    var s = String(origin || "").replace(/\s*\(proxy\)/i, "").trim();
    if (/pirate\s*bay/i.test(s)) return "TPB";
    return s || "Knaben";
  }

plugin.register({

    apiVersion: 1,
    id: "knaben",
    name: "Knaben Multi-Tracker",
    version: "1.0.0",
    lang: "multi",
    categories: ["movie", "series", "drama"],
    capabilities: { home: true, subtitles: false },

    getHome: function (_page) {
      var d = getJson(CINEMETA + "/catalog/movie/top.json");
      return { items: mapCinemetaList(d.metas, "movie").slice(0, 30) };
    },

    search: function (query, _page) {
      var q = String(query || "").trim();
      if (!q) return { items: [] };
      var enc = url.encode(q);
      var movies = [];
      var series = [];
      try { movies = mapCinemetaList((getJson(CINEMETA + "/catalog/movie/top/search=" + enc + ".json") || {}).metas, "movie"); } catch (_e1) {}
      try { series = mapCinemetaList((getJson(CINEMETA + "/catalog/series/top/search=" + enc + ".json") || {}).metas, "series"); } catch (_e2) {}
      var out = [];
      var maxLen = Math.max(movies.length, series.length);
      for (var i = 0; i < maxLen; i++) {
        if (i < movies.length) out.push(movies[i]);
        if (i < series.length) out.push(series[i]);
      }
      return { items: out.slice(0, 40) };
    },

    getDetails: function (mediaID) {
      var target = parseTarget(mediaID, "");
      var cm = getJson(CINEMETA + "/meta/" + url.encode(target.mType) + "/" + url.encode(target.imdbId) + ".json");
      var m = cm && cm.meta ? cm.meta : {};
      return {
        id: mediaID,
        imdbId: target.imdbId,
        title: m.name || target.title || target.imdbId,
        mediaType: target.mType === "series" ? "series" : "movie",
        posterUrl: m.poster || "",
        synopsis: m.description || "",
        year: parseInt(String(m.releaseInfo || "").slice(0, 4), 10) || 0,
        genres: m.genres || []
      };
    },

    getEpisodes: function (mediaID, _page) {
      var target = parseTarget(mediaID, "");
      var cm = getJson(CINEMETA + "/meta/" + url.encode(target.mType) + "/" + url.encode(target.imdbId) + ".json");
      var m = cm && cm.meta ? cm.meta : {};
      var videos = m.videos || [];
      if (!videos.length || target.mType === "movie") {
        return { items: [{ episodeKey: "main", title: "Full Movie", seasonNum: 0, episodeNum: 0 }] };
      }
      var eps = [];
      for (var i = 0; i < videos.length; i++) {
        var v = videos[i];
        var se = parseInt(v.season || "1", 10) || 0;
        var ep = parseInt(v.episode || v.number || String(i + 1), 10) || (i + 1);
        eps.push({
          episodeKey: se + ":" + ep,
          title: v.title || v.name || ("Episode " + ep),
          seasonNum: se,
          episodeNum: ep
        });
      }
      return { items: eps };
    },

    getStreams: function (mediaID, episodeKey) {
      var target = parseTarget(mediaID, episodeKey);
      if (!target.title && target.imdbId) {
        try {
          var cm = getJson(CINEMETA + "/meta/" + url.encode(target.mType) + "/" + url.encode(target.imdbId) + ".json", 6000);
          if (cm && cm.meta) {
            target.title = cm.meta.name || "";
            if (!target.year) target.year = parseInt(String(cm.meta.releaseInfo || "").slice(0, 4), 10) || 0;
          }
        } catch (_e) {}
      }
      var cleanTitle = cleanQueryTitle(target.title);
      if (!cleanTitle) return [];

      var rawHits = [];
      if (target.mType === "movie") {
        var q1 = target.year > 0 ? (cleanTitle + " " + target.year) : cleanTitle;
        rawHits = rawHits.concat(queryKnaben(q1, [3000000], 30));
        if (rawHits.length < 3 && target.year > 0) {
          rawHits = rawHits.concat(queryKnaben(cleanTitle, [3000000], 25));
        }
      } else {
        var se = Math.max(1, target.seasonNum || 1);
        var ep = Math.max(1, target.epNum || 1);
        var seTag = "S" + pad2(se) + "E" + pad2(ep);
        var sTag = "S" + pad2(se);
        rawHits = rawHits.concat(queryKnaben(cleanTitle + " " + seTag, [2000000], 25));
        rawHits = rawHits.concat(queryKnaben(cleanTitle + " " + sTag, [2000000], 20));
        if (rawHits.length < 3) {
          rawHits = rawHits.concat(queryKnaben(cleanTitle, [2000000, 6000000], 25));
        }
      }

      var seenHash = {};
      var streams = [];
      for (var i = 0; i < rawHits.length; i++) {
        var h = rawHits[i];
        if (!h || !h.hash || !h.title) continue;
        var ih = String(h.hash).toLowerCase();
        if (seenHash[ih]) continue;
        var seeds = parseInt(h.liveSeeders || h.seeders || "0", 10) || 0;
        if (seeds <= 0) continue;
        var name = String(h.title);
        if (JUNK_EXT_RE.test(name) || JUNK_KW_RE.test(name)) continue;
        if (!titleTokensMatch(cleanTitle, name)) continue;

        if (target.mType === "movie") {
          var yrMatch = name.match(/\b(19\d{2}|20\d{2})\b/);
          if (target.year > 0 && yrMatch) {
            var ry = parseInt(yrMatch[1], 10);
            if (Math.abs(ry - target.year) > 1) continue;
          }
        } else {
          if (!releaseEpisodeMatch(name, Math.max(1, target.seasonNum || 1), Math.max(1, target.epNum || 1))) {
            continue;
          }
        }

        seenHash[ih] = true;
        var q = parseQuality(name);
        var qLabel = q + "p";
        var sz = formatSize(h.bytes);
        var trackers = parseTrackersFromMagnet(h.magnetUrl);
        var srvParts = ["Knaben/" + shortOrigin(h.cachedOrigin), name];
        if (sz) srvParts.push(sz);
        srvParts.push("S:" + seeds);

        streams.push({
          url: buildMagnet(ih, name, trackers),
          infoHash: ih,
          quality: q,
          qualityLabel: qLabel,
          server: srvParts.join(" • "),
          format: "torrent",
          fileName: name,
          seeders: seeds,
          seasonNum: target.seasonNum || 0,
          episodeNum: target.epNum || 0,
          trackers: trackers
        });
      }
      streams.sort(function (a, b) { return b.seeders - a.seeders; });
      if (streams.length > 25) streams = streams.slice(0, 25);
      return streams;
    }
});
