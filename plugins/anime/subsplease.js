// @description SubsPlease - Anime torrent releases (480p/720p/1080p magnets) via official JSON API

(function () {
  var BASE_URL = "https://subsplease.org";
  var API_URL = BASE_URL + "/api/";
  var HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Referer": BASE_URL + "/"
  };

  function fetchText(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, { headers: HEADERS, timeoutMs: timeoutMs || 10000 });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "SubsPlease HTTP " + resp.status);
    }
    return resp.body || "";
  }

  function fetchJson(targetUrl, timeoutMs) {
    var body = fetchText(targetUrl, timeoutMs).trim();
    if (!body || body === "[]") {
      return {};
    }
    try {
      return JSON.parse(body);
    } catch (e) {
      throw new PluginError("PARSE_ERROR", "Failed to parse SubsPlease JSON: " + e.message);
    }
  }

  function resolveImage(img) {
    if (!img) return "";
    if (img.indexOf("http") === 0) return img;
    return BASE_URL + (img.indexOf("/") === 0 ? img : "/" + img);
  }

  function stripHtml(text) {
    if (!text) return "";
    return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  function groupShows(data) {
    var seen = {};
    var items = [];
    var keys = Object.keys(data || {});
    for (var i = 0; i < keys.length; i++) {
      var entry = data[keys[i]];
      if (!entry || !entry.show) continue;
      var id = entry.page || entry.show;
      if (seen[id]) continue;
      seen[id] = true;
      items.push({
        id: id,
        title: entry.show,
        posterUrl: resolveImage(entry.image_url),
        mediaType: "anime",
        year: 0
      });
    }
    return items;
  }

  function slugify(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function parseBatchRange(epStr) {
    var m = String(epStr || "").match(/(\d+)\s*[-~]\s*(\d+)/);
    if (!m) return null;
    var start = parseInt(m[1], 10);
    var end = parseInt(m[2], 10);
    if (!start || !end || end < start || (end - start) > 500) return null;
    return { start: start, end: end };
  }

  function fetchShowFull(mediaId) {
    var slug = /^[a-z0-9-]+$/.test(String(mediaId || "")) ? String(mediaId) : slugify(mediaId);
    if (slug) {
      try {
        var pageHtml = fetchText(BASE_URL + "/shows/" + url.encode(slug) + "/", 8000);
        var sidMatch = pageHtml.match(/sid="(\d+)"/);
        if (sidMatch && sidMatch[1]) {
          var showData = fetchJson(API_URL + "?f=show&tz=UTC&sid=" + sidMatch[1], 8000);
          var doc = html.parse(pageHtml);
          var titleEl = doc.selectFirst("h1.entry-title, h1");
          var title = titleEl ? titleEl.text() : "";
          var imgEl = doc.selectFirst("img.img-responsive, .series-image img");
          var poster = imgEl ? resolveImage(imgEl.attr("src") || "") : "";
          var synEl = doc.selectFirst(".series-syn p, .series-syn");
          var synopsis = synEl ? stripHtml(synEl.text()) : "";

          return {
            isShowApi: true,
            id: slug,
            title: title || mediaId,
            posterUrl: poster,
            synopsis: synopsis,
            episodesMap: (showData && showData.episode) || {},
            batchesMap: (showData && showData.batch) || {}
          };
        }
      } catch (_e) {}
    }

    // Fallback to search API
    var data = fetchJson(API_URL + "?f=search&tz=UTC&s=" + url.encode(mediaId));
    var keys = Object.keys(data || {});
    var epsMap = {};
    var batchesMap = {};
    var first = null;
    var targetLower = String(mediaId || "").toLowerCase();

    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var entry = data[k];
      if (!entry || !entry.downloads || !entry.downloads.length) continue;
      if (entry.page && slug && entry.page !== slug && entry.show && entry.show.toLowerCase() !== targetLower) {
        continue;
      }
      if (!first) first = entry;
      if (/batch|-/i.test(String(entry.episode || "")) || parseBatchRange(entry.episode)) {
        batchesMap[k] = entry;
      } else {
        epsMap[k] = entry;
      }
    }
    if (!first && keys.length > 0) {
      for (var j = 0; j < keys.length; j++) {
        var e2 = data[keys[j]];
        if (!e2 || !e2.downloads || !e2.downloads.length) continue;
        if (!first) first = e2;
        if (/batch|-/i.test(String(e2.episode || "")) || parseBatchRange(e2.episode)) {
          batchesMap[keys[j]] = e2;
        } else {
          epsMap[keys[j]] = e2;
        }
      }
    }

    return {
      isShowApi: false,
      id: (first && (first.page || first.show)) || mediaId,
      title: (first && first.show) || mediaId,
      posterUrl: first ? resolveImage(first.image_url) : "",
      synopsis: "",
      episodesMap: epsMap,
      batchesMap: batchesMap
    };
  }

  function parseEpFloat(epStr) {
    if (!epStr) return 0;
    var m = String(epStr).match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : 0;
  }

  plugin.register({
    apiVersion: 1,
    id: "subsplease",
    name: "SubsPlease",
    version: "1.1.0",
    lang: "en",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var data = fetchJson(API_URL + "?f=latest&tz=UTC");
      return {
        items: groupShows(data),
        nextPage: ""
      };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1 || !query) return { items: [], nextPage: "" };
      var data = fetchJson(API_URL + "?f=search&tz=UTC&s=" + url.encode(query));
      return {
        items: groupShows(data),
        nextPage: ""
      };
    },

    getDetails: function (mediaId) {
      var show = fetchShowFull(mediaId);
      var epCount = Object.keys(show.episodesMap || {}).length;
      var batchCount = Object.keys(show.batchesMap || {}).length;
      if (epCount === 0 && batchCount === 0) {
        throw new PluginError("NOT_FOUND", "Show not found on SubsPlease: " + mediaId);
      }
      var prefix = "[SubsPlease: " + epCount + " episode(s), " + batchCount + " batch(es)]";
      var syn = show.synopsis ? (prefix + "\n\n" + show.synopsis) : prefix;
      return {
        id: show.id,
        title: show.title,
        posterUrl: show.posterUrl,
        mediaType: "anime",
        synopsis: syn,
        genres: ["Anime", "Torrent"]
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var show = fetchShowFull(mediaId);
      var epsMap = show.episodesMap || {};
      var batchesMap = show.batchesMap || {};

      var episodes = [];
      var seenNums = {};
      var keys = Object.keys(epsMap);
      for (var i = 0; i < keys.length; i++) {
        var e = epsMap[keys[i]];
        if (!e) continue;
        var epStr = String(e.episode || (i + 1));
        var f = parseEpFloat(epStr);
        var isSpecial = (f % 1 !== 0) || /ova|sp|special|v\d+/i.test(epStr) && f === 0;
        var epInt = Math.floor(f);
        if (!isSpecial && epInt > 0) {
          seenNums[epInt] = true;
        }
        episodes.push({
          episodeKey: epStr,
          seasonNum: isSpecial ? 0 : 1,
          episodeNum: epInt,
          title: isSpecial ? ("Special " + epStr) : ("Episode " + epStr),
          _sortFloat: f
        });
      }

      // Synthesize any missing episodes covered by batch ranges (e.g. 01-28)
      var bKeys = Object.keys(batchesMap);
      for (var b = 0; b < bKeys.length; b++) {
        var be = batchesMap[bKeys[b]];
        if (!be) continue;
        var rng = parseBatchRange(be.episode || bKeys[b]);
        if (!rng) continue;
        for (var n = rng.start; n <= rng.end; n++) {
          if (!seenNums[n]) {
            seenNums[n] = true;
            var pad = n < 10 ? ("0" + n) : String(n);
            episodes.push({
              episodeKey: pad,
              seasonNum: 1,
              episodeNum: n,
              title: "Episode " + pad + " (Batch)",
              _sortFloat: n
            });
          }
        }
      }

      episodes.sort(function (a, b) {
        var aReg = a.seasonNum > 0 ? 0 : 1;
        var bReg = b.seasonNum > 0 ? 0 : 1;
        if (aReg !== bReg) return aReg - bReg;
        if (a.seasonNum !== b.seasonNum) return a.seasonNum - b.seasonNum;
        return a._sortFloat - b._sortFloat;
      });
      for (var j = 0; j < episodes.length; j++) {
        delete episodes[j]._sortFloat;
      }
      return {
        items: episodes,
        nextPage: ""
      };
    },

    getStreams: function (mediaId, episodeKey) {
      var show = fetchShowFull(mediaId);
      var epsMap = show.episodesMap || {};
      var batchesMap = show.batchesMap || {};
      var targetKey = String(episodeKey || "");
      var targetNum = Math.floor(parseEpFloat(targetKey)) || 1;
      var streams = [];

      var epKeys = Object.keys(epsMap);
      for (var i = 0; i < epKeys.length; i++) {
        var e = epsMap[epKeys[i]];
        if (!e || !e.downloads) continue;
        var eStr = String(e.episode || "");
        if (eStr === targetKey || parseEpFloat(eStr) === parseEpFloat(targetKey)) {
          for (var j = 0; j < e.downloads.length; j++) {
            var dl = e.downloads[j];
            if (!dl || !dl.magnet) continue;
            var q = parseInt(dl.res, 10) || 1080;
            streams.push({
              url: dl.magnet,
              seasonNum: 1,
              episodeNum: targetNum,
              quality: q,
              qualityLabel: (dl.res ? dl.res + "p" : "1080p"),
              server: "SubsPlease (" + (dl.res ? dl.res + "p" : "Magnet") + ")",
              format: "torrent",
              _isBatch: false
            });
          }
        }
      }

      var bKeys = Object.keys(batchesMap);
      for (var b = 0; b < bKeys.length; b++) {
        var be = batchesMap[bKeys[b]];
        if (!be || !be.downloads) continue;
        var rng = parseBatchRange(be.episode || bKeys[b]);
        if (rng && (targetNum < rng.start || targetNum > rng.end)) {
          continue;
        }
        var batchLabel = be.episode || "Batch";
        for (var k = 0; k < be.downloads.length; k++) {
          var bdl = be.downloads[k];
          if (!bdl || !bdl.magnet) continue;
          var bq = parseInt(bdl.res, 10) || 1080;
          streams.push({
            url: bdl.magnet,
            seasonNum: 1,
            episodeNum: targetNum,
            quality: bq,
            qualityLabel: (bdl.res ? bdl.res + "p" : "1080p"),
            server: "SubsPlease [Batch " + batchLabel + "] (" + (bdl.res ? bdl.res + "p" : "Magnet") + ")",
            format: "torrent",
            _isBatch: true
          });
        }
      }

      streams.sort(function (a, b) {
        if (a._isBatch !== b._isBatch) return a._isBatch ? 1 : -1;
        return b.quality - a.quality;
      });
      for (var s = 0; s < streams.length; s++) {
        delete streams[s]._isBatch;
      }
      return streams;
    }
  });
})();
