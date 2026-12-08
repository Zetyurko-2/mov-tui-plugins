// @description nekoBT - High-quality multi-audio/multi-sub anime torrents via structured Media API

(function () {
  var NEKOBT_API = "https://nekobt.to/api/v1";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  function getJson(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, {
      headers: {
        "Accept": "application/json",
        "User-Agent": UA
      },
      timeoutMs: timeoutMs || 10000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "nekoBT HTTP " + resp.status);
    }
    return JSON.parse(resp.body);
  }

  function stripHtml(text) {
    if (!text) return "";
    return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  function parseQuality(name) {
    if (!name) return 1080;
    var s = String(name).toLowerCase();
    if (/2160p|4k/.test(s)) return 2160;
    if (/1440p/.test(s)) return 1440;
    if (/1080p/.test(s)) return 1080;
    if (/720p/.test(s)) return 720;
    if (/480p/.test(s)) return 480;
    return 1080;
  }

  function formatSize(bytes) {
    var b = Number(bytes) || 0;
    if (b <= 0) return "";
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(0) + " MB";
    return (b / 1024).toFixed(0) + " KB";
  }

  function hasIndoSub(subLang) {
    if (!subLang) return false;
    var s = Array.isArray(subLang) ? subLang.join(",") : String(subLang);
    return /\b(id|ind|indones)/i.test(s);
  }

  function pickPoster(m) {
    if (m && m.anilist && m.anilist.primary && m.anilist.primary.cover_image) {
      return m.anilist.primary.cover_image;
    }
    return (m && m.banner_url) || "";
  }

  plugin.register({
    apiVersion: 1,
    id: "nekobt",
    name: "nekoBT",
    version: "1.1.0",
    lang: "multi",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };

      var start = Date.now();
      var res = getJson(NEKOBT_API + "/torrents/search?limit=50", 8000);
      var rows = (res && res.data && res.data.results) || [];
      var seenIds = {};
      var mediaIds = [];
      for (var i = 0; i < rows.length && mediaIds.length < 10; i++) {
        var mid = rows[i] && rows[i].media_id;
        if (!mid || seenIds[mid]) continue;
        seenIds[mid] = true;
        mediaIds.push(mid);
      }

      var items = [];
      for (var j = 0; j < mediaIds.length; j++) {
        if (Date.now() - start > 6500) break;
        try {
          var md = getJson(NEKOBT_API + "/media/" + url.encode(mediaIds[j]), 2500);
          var m = md && md.data;
          if (!m || !m.id || !m.title) continue;
          items.push({
            id: String(m.id),
            title: m.title,
            mediaType: "anime",
            posterUrl: pickPoster(m),
            year: m.year || 0
          });
        } catch (_e) {}
      }
      return { items: items, nextPage: "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1 || !query) return { items: [], nextPage: "" };
      var res = getJson(NEKOBT_API + "/media/search?query=" + url.encode(query), 8000);
      var list = (res && res.data && res.data.results) || [];
      var items = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (!m || !m.id || !m.title) continue;
        items.push({
          id: String(m.id),
          title: m.title,
          mediaType: "anime",
          posterUrl: m.banner_url || "",
          year: m.year || 0
        });
      }
      return { items: items, nextPage: "" };
    },

    getDetails: function (mediaId) {
      var res = getJson(NEKOBT_API + "/media/" + url.encode(String(mediaId)), 8000);
      var m = res && res.data;
      if (!m || !m.id) {
        throw new PluginError("NOT_FOUND", "Media not found on nekoBT: " + mediaId);
      }
      return {
        id: String(m.id),
        imdbId: m.imdbId ? String(m.imdbId) : "",
        title: m.title || String(mediaId),
        mediaType: "anime",
        posterUrl: pickPoster(m),
        year: m.year || 0,
        synopsis: stripHtml(m.overview || ""),
        genres: m.genres || []
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var res = getJson(NEKOBT_API + "/media/" + url.encode(String(mediaId)), 8000);
      var m = res && res.data;
      if (!m) return { items: [], nextPage: "" };

      var rawEps = m.episodes || [];
      var now = Date.now();
      var items = [];
      for (var i = 0; i < rawEps.length; i++) {
        var ep = rawEps[i];
        if (!ep || !ep.id || !ep.episode || ep.episode <= 0) continue;
        if (ep.airDateUtc) {
          var airMs = Date.parse(ep.airDateUtc);
          if (!isNaN(airMs) && airMs > now) continue;
        }
        var sNum = (typeof ep.season === "number") ? ep.season : 1;
        var eNum = Math.floor(ep.episode);
        items.push({
          episodeKey: String(ep.id) + ":" + sNum + ":" + eNum,
          seasonNum: sNum,
          episodeNum: eNum,
          title: ep.title || ("Episode " + eNum),
          overview: stripHtml(ep.overview || "")
        });
      }

      if (!items.length) {
        items.push({
          episodeKey: "movie:1:1",
          seasonNum: 1,
          episodeNum: 1,
          title: m.title || "Movie"
        });
      } else {
        items.sort(function (a, b) {
          var aReg = a.seasonNum > 0 ? 0 : 1;
          var bReg = b.seasonNum > 0 ? 0 : 1;
          if (aReg !== bReg) return aReg - bReg;
          if (a.seasonNum !== b.seasonNum) return a.seasonNum - b.seasonNum;
          return a.episodeNum - b.episodeNum;
        });
      }
      return { items: items, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var parts = String(episodeKey || "").split(":");
      var epId = parts[0] || "";
      var seasonNum = parseInt(parts[1] || "1", 10);
      if (isNaN(seasonNum)) seasonNum = 1;
      var episodeNum = parseInt(parts[2] || "1", 10) || 1;

      var queryUrl = NEKOBT_API + "/torrents/search?media_id=" + url.encode(String(mediaId)) + "&limit=30";
      if (epId && epId !== "movie") {
        queryUrl += "&episode_ids=" + url.encode(epId);
      }

      var res = getJson(queryUrl, 9000);
      var results = (res && res.data && res.data.results) || [];
      var streams = [];

      for (var i = 0; i < results.length; i++) {
        var r = results[i];
        if (!r || r.deleted || r.hidden || !r.magnet) continue;
        if (r.hardsub === true && !hasIndoSub(r.sub_lang)) continue;

        var q = parseQuality(r.title);
        var sizeStr = formatSize(r.filesize);
        var seedStr = (typeof r.seeders === "number") ? ("S:" + r.seeders) : "";
        var shortTitle = r.title || "nekoBT Torrent";
        if (shortTitle.length > 78) shortTitle = shortTitle.slice(0, 75) + "...";

        var metaParts = [];
        if (r.batch) metaParts.push("Batch");
        if (sizeStr) metaParts.push(sizeStr);
        if (seedStr) metaParts.push(seedStr);
        var suffix = metaParts.length ? (" [" + metaParts.join(", ") + "]") : "";

        streams.push({
          url: r.magnet,
          infoHash: r.infohash ? String(r.infohash) : "",
          seasonNum: seasonNum,
          episodeNum: episodeNum,
          quality: q,
          qualityLabel: q + "p",
          server: shortTitle + suffix,
          format: "torrent",
          _hasSeeds: (Number(r.seeders) || 0) > 0,
          _level: Number(r.level) || 0,
          _seeders: Number(r.seeders) || 0
        });
      }

      streams.sort(function (a, b) {
        if (a._hasSeeds !== b._hasSeeds) return a._hasSeeds ? -1 : 1;
        if (b._level !== a._level) return b._level - a._level;
        if (b.quality !== a.quality) return b.quality - a.quality;
        return b._seeders - a._seeders;
      });
      for (var j = 0; j < streams.length; j++) {
        delete streams[j]._hasSeeds;
        delete streams[j]._level;
        delete streams[j]._seeders;
      }
      return streams;
    }
  });
})();
