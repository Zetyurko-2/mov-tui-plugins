// @description EZTV Torrents - TV series & K-Drama episode/season torrents via EZTV API

var EZTV_BASES = [
    "https://eztv.wf/api/get-torrents",
    "https://eztv1.xyz/api/get-torrents"
  ];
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

  function eztvPage(imdbDigits, page) {
    var lastErr = null;
    for (var i = 0; i < EZTV_BASES.length; i++) {
      try {
        return getJson(EZTV_BASES[i] + "?imdb_id=" + url.encode(imdbDigits) + "&limit=100&page=" + page, 8000);
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    throw new PluginError("API_ERROR", "EZTV API unavailable");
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

  function parseQuality(name) {
    var s = String(name || "").toLowerCase();
    if (/2160p|4k|uhd/.test(s)) return 2160;
    if (/1440p/.test(s)) return 1440;
    if (/1080p/.test(s)) return 1080;
    if (/720p/.test(s)) return 720;
    if (/480p|xvid/.test(s)) return 480;
    return 720;
  }

  function formatSize(bytes) {
    var b = Number(bytes) || 0;
    if (b <= 0) return "";
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(0) + " MB";
    return (b / 1024).toFixed(0) + " KB";
  }

  function buildMagnet(hash, name) {
    var m = "magnet:?xt=urn:btih:" + String(hash).toLowerCase();
    if (name) m += "&dn=" + url.encode(name);
    for (var i = 0; i < TRACKERS.length; i++) {
      m += "&tr=" + url.encode(TRACKERS[i]);
    }
    return m;
  }

  function parseTarget(mediaID, episodeKey) {
    var raw = String(mediaID || "").trim();
    var mType = "series";
    var imdbId = "";
    var title = "";
    if (raw.indexOf("agg|") === 0) {
      var parts = raw.split("|");
      mType = parts[1] || "series";
      imdbId = parts[2] || "";
      title = parts.slice(4).join("|").trim();
    } else if (raw.indexOf("|") > 0) {
      var seg = raw.split("|");
      mType = seg[0] || "series";
      imdbId = seg[1] || "";
    } else {
      imdbId = raw;
    }
    var seasonNum = 1;
    var epNum = 1;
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
    }
    return { mType: mType, imdbId: imdbId, title: title, seasonNum: seasonNum, epNum: epNum };
  }

  function mapCinemetaSeries(metas) {
    var out = [];
    for (var i = 0; i < (metas || []).length; i++) {
      var m = metas[i];
      if (!m || !m.id) continue;
      out.push({
        id: "series|" + m.id,
        title: m.name || m.id,
        mediaType: "series",
        posterUrl: m.poster || "",
        year: parseInt(String(m.year || m.releaseInfo || "").slice(0, 4), 10) || 0
      });
    }
    return out;
  }

plugin.register({

    apiVersion: 1,
    id: "eztv",
    name: "EZTV Torrents",
    version: "1.0.0",
    lang: "en",
    categories: ["series", "drama"],
    capabilities: { home: true, subtitles: false },

    getHome: function (_page) {
      var d = getJson(CINEMETA + "/catalog/series/top.json");
      return { items: mapCinemetaSeries(d.metas).slice(0, 30) };
    },

    search: function (query, _page) {
      var q = String(query || "").trim();
      if (!q) return { items: [] };
      var d = getJson(CINEMETA + "/catalog/series/top/search=" + url.encode(q) + ".json");
      return { items: mapCinemetaSeries(d.metas).slice(0, 30) };
    },

    getDetails: function (mediaID) {
      var target = parseTarget(mediaID, "");
      var cm = getJson(CINEMETA + "/meta/series/" + url.encode(target.imdbId) + ".json");
      var m = cm && cm.meta ? cm.meta : {};
      return {
        id: mediaID,
        imdbId: target.imdbId,
        title: m.name || target.title || target.imdbId,
        mediaType: "series",
        posterUrl: m.poster || "",
        synopsis: m.description || "",
        year: parseInt(String(m.releaseInfo || "").slice(0, 4), 10) || 0,
        genres: m.genres || []
      };
    },

    getEpisodes: function (mediaID, _page) {
      var target = parseTarget(mediaID, "");
      var cm = getJson(CINEMETA + "/meta/series/" + url.encode(target.imdbId) + ".json");
      var videos = (cm && cm.meta && cm.meta.videos) || [];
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
      if (target.mType === "movie") return [];
      var imdbDigits = String(target.imdbId || "").replace(/^tt/i, "").trim();
      if (!/^\d+$/.test(imdbDigits)) return [];

      var streams = [];
      var seenHash = {};
      for (var page = 1; page <= 3; page++) {
        var data = eztvPage(imdbDigits, page);
        var list = data.torrents || [];
        for (var i = 0; i < list.length; i++) {
          var t = list[i];
          if (!t || !t.hash) continue;
          var se = parseInt(t.season || "0", 10) || 0;
          var ep = parseInt(t.episode || "0", 10) || 0;
          if (se !== target.seasonNum) continue;
          if (ep !== 0 && ep !== target.epNum) continue;
          var seeds = parseInt(t.seeds || "0", 10) || 0;
          if (seeds <= 0) continue;
          var name = String(t.title || t.filename || "");
          if (target.title && !titleTokensMatch(target.title, name)) continue;
          var ih = String(t.hash).toLowerCase();
          if (seenHash[ih]) continue;
          seenHash[ih] = true;
          var q = parseQuality(name);
          var sz = formatSize(t.size_bytes);
          var parts = ["EZTV", name];
          if (sz) parts.push(sz);
          parts.push("S:" + seeds);
          streams.push({
            url: buildMagnet(ih, name),
            infoHash: ih,
            quality: q,
            qualityLabel: q + "p",
            server: parts.join(" • "),
            format: "torrent",
            fileName: t.filename || name,
            seeders: seeds,
            seasonNum: target.seasonNum,
            episodeNum: target.epNum,
            trackers: TRACKERS.slice()
          });
        }
        var total = parseInt(data.torrents_count || "0", 10) || 0;
        if (list.length < 100 || page * 100 >= total || streams.length >= 15) break;
      }
      streams.sort(function (a, b) { return b.seeders - a.seeders; });
      if (streams.length > 20) streams = streams.slice(0, 20);
      return streams;
    }
});
