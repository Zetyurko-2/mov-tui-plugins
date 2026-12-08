// @description AniKage (anikage.cc) - Multi-Sub (.ass/.srt) & Dub HLS anime streaming via AniKage API (adapted from CineStream)

(function () {
  var BASE_URL = "https://anikage.cc";
  var PROXY_URL = "https://og.bakayaro.live";
  var ANIZIP_API = "https://api.ani.zip";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  var API_HEADERS = {
    "User-Agent": UA,
    "Referer": BASE_URL + "/",
    "Accept": "application/json"
  };

  var STREAM_HEADERS = {
    "User-Agent": UA,
    "Referer": BASE_URL + "/"
  };

  function getJson(urlStr, headers, timeoutMs) {
    var resp = http.get(urlStr, {
      headers: headers || API_HEADERS,
      timeoutMs: timeoutMs || 8000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "HTTP " + resp.status + " from " + urlStr);
    }
    return JSON.parse(resp.body);
  }

  function stripHtml(text) {
    return String(text || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .trim();
  }

  function pickTitle(t) {
    if (!t) return "Untitled";
    if (typeof t === "string") return t;
    return t.english || t.romaji || t.userPreferred || t.native || "Untitled";
  }

  function pickPoster(c) {
    if (!c) return "";
    if (typeof c === "string") return c;
    return c.large || c.extraLarge || c.medium || "";
  }

  function mapSummary(item) {
    return {
      id: String(item.slug || item.anilistId || ""),
      title: pickTitle(item.title),
      mediaType: "anime",
      year: item.year ? Number(item.year) : 0,
      posterUrl: pickPoster(item.coverImage)
    };
  }

  function fetchImdbId(anilistId) {
    if (!anilistId) return "";
    try {
      var data = getJson(ANIZIP_API + "/mappings?anilist_id=" + url.encode(String(anilistId)), API_HEADERS, 3500);
      if (data && data.mappings && data.mappings.imdb_id) {
        return String(data.mappings.imdb_id);
      }
    } catch (_e) {}
    return "";
  }

  function mapSubLang(label) {
    var low = String(label || "").toLowerCase();
    if (low.indexOf("indonesian") !== -1 || low === "id" || low === "ind") return "id";
    if (low.indexOf("english") !== -1 || low === "en" || low === "eng") return "en";
    if (low.indexOf("malay") !== -1 || low === "ms") return "ms";
    if (low.indexOf("japanese") !== -1 || low === "ja") return "ja";
    if (low.indexOf("spanish") !== -1 || low === "es") return "es";
    if (low.indexOf("french") !== -1 || low === "fr") return "fr";
    if (low.indexOf("german") !== -1 || low === "de") return "de";
    if (low.indexOf("arabic") !== -1 || low === "ar") return "ar";
    if (low.indexOf("chinese") !== -1 || low === "zh") return "zh";
    if (low.indexOf("korean") !== -1 || low === "ko") return "ko";
    if (low.indexOf("portuguese") !== -1 || low === "pt") return "pt";
    if (low.indexOf("russian") !== -1 || low === "ru") return "ru";
    if (low.indexOf("italian") !== -1 || low === "it") return "it";
    if (low.indexOf("thai") !== -1 || low === "th") return "th";
    if (low.indexOf("vietnamese") !== -1 || low === "vi") return "vi";
    return "en";
  }

  function subPriority(sub) {
    var lowLabel = String(sub.label || "").toLowerCase();
    var sdhPenalty = lowLabel.indexOf("sdh") !== -1 ? 1 : 0;
    if (sub.lang === "id") return sdhPenalty;
    if (sub.lang === "en") return 2 + sdhPenalty;
    return 10;
  }

  function buildSubs(rawSubs) {
    if (!Array.isArray(rawSubs)) return [];
    var out = [];
    var seen = {};
    for (var i = 0; i < rawSubs.length; i++) {
      var s = rawSubs[i];
      if (!s || !s.file) continue;
      var file = String(s.file).trim();
      var u = /^https?:\/\//i.test(file) ? file : (PROXY_URL + "/stream/" + file);
      if (seen[u]) continue;
      seen[u] = true;
      var label = s.label ? String(s.label).trim() : "English";
      out.push({
        url: u,
        lang: mapSubLang(label),
        label: label,
        headers: STREAM_HEADERS
      });
    }
    out.sort(function (a, b) {
      return subPriority(a) - subPriority(b);
    });
    return out;
  }

  function buildSourceUrl(rawUrl, isM3U8) {
    var u = String(rawUrl || "").trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    return PROXY_URL + "/" + (isM3U8 ? "m3u8" : "stream") + "/" + u;
  }

  function capWord(s) {
    s = String(s || "");
    if (!s) return "";
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  plugin.register({
    apiVersion: 1,
    id: "anikage",
    name: "AniKage (Multi-Sub)",
    version: "1.0.0",
    lang: "en",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var res = getJson(BASE_URL + "/api/media/anime/browse?sort=trending&page=" + p + "&limit=24&adult=false", API_HEADERS, 8000);
      var data = Array.isArray(res && res.data) ? res.data : [];
      var items = [];
      for (var i = 0; i < data.length; i++) {
        if (data[i] && (data[i].slug || data[i].anilistId)) {
          items.push(mapSummary(data[i]));
        }
      }
      return {
        items: items,
        nextPage: (res && res.hasNext) ? String(p + 1) : ""
      };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      var res = getJson(
        BASE_URL + "/api/media/anime/browse?q=" + url.encode(query || "") + "&sort=popularity&page=" + p + "&limit=24&adult=false",
        API_HEADERS,
        8000
      );
      var data = Array.isArray(res && res.data) ? res.data : [];
      var items = [];
      for (var i = 0; i < data.length; i++) {
        if (data[i] && (data[i].slug || data[i].anilistId)) {
          items.push(mapSummary(data[i]));
        }
      }
      return {
        items: items,
        nextPage: (res && res.hasNext) ? String(p + 1) : ""
      };
    },

    getDetails: function (mediaId) {
      var res = getJson(BASE_URL + "/api/media/anime/" + url.encode(mediaId), API_HEADERS, 8000);
      var a = (res && res.anime) ? res.anime : (res || {});
      var genres = [];
      if (Array.isArray(a.genres)) {
        for (var i = 0; i < a.genres.length; i++) {
          if (a.genres[i]) genres.push(String(a.genres[i]));
        }
      }
      return {
        id: String(a.slug || mediaId),
        imdbId: fetchImdbId(a.anilistId),
        title: pickTitle(a.title),
        mediaType: "anime",
        year: a.year ? Number(a.year) : 0,
        posterUrl: pickPoster(a.coverImage),
        synopsis: stripHtml(a.description),
        genres: genres
      };
    },

    getEpisodes: function (mediaId, _page) {
      var list = getJson(BASE_URL + "/api/media/anime/" + url.encode(mediaId) + "/episodes", API_HEADERS, 8000);
      var arr = Array.isArray(list) ? list : (Array.isArray(list && list.episodes) ? list.episodes : []);
      var items = [];
      for (var i = 0; i < arr.length; i++) {
        var ep = arr[i];
        if (!ep || ep.number === undefined || ep.number === null) continue;
        var num = Number(ep.number);
        items.push({
          episodeKey: String(ep.number),
          title: ep.title ? String(ep.title) : ("Episode " + ep.number),
          seasonNum: ep.seasonNumber ? Number(ep.seasonNumber) : 1,
          episodeNum: ep.episodeInSeason ? Number(ep.episodeInSeason) : num
        });
      }
      return { items: items, nextPage: "" };
    },

    getStreams: function (mediaId, epKey) {
      var slug = url.encode(mediaId);
      var ep = url.encode(epKey || "1");
      var preferredOrder = ["rai", "koto", "kite"];
      var available = {};

      try {
        var srvRes = getJson(BASE_URL + "/api/media/anime/" + slug + "/episodes/" + ep + "/servers", API_HEADERS, 4500);
        var srvList = Array.isArray(srvRes && srvRes.servers) ? srvRes.servers : [];
        for (var i = 0; i < srvList.length; i++) {
          var sv = srvList[i];
          if (sv && sv.id && !sv.embed) {
            available[String(sv.id)] = true;
          }
        }
      } catch (_e) {}

      var hasDetected = Object.keys(available).length > 0;
      var subProviders = [];
      for (var j = 0; j < preferredOrder.length; j++) {
        var pid = preferredOrder[j];
        if (!hasDetected || available[pid]) {
          subProviders.push(pid);
        }
      }
      if (subProviders.length === 0) subProviders = preferredOrder.slice();

      var streams = [];
      var seenUrls = {};

      function fetchProviderLang(prov, langMode, requireSubs) {
        try {
          var res = getJson(
            BASE_URL + "/api/media/anime/" + slug + "/episodes/" + ep + "/sources?provider=" + url.encode(prov) + "&lang=" + langMode,
            API_HEADERS,
            5000
          );
          var subs = buildSubs(res && res.subtitles);
          if (requireSubs && subs.length === 0) return;

          var srcs = Array.isArray(res && res.sources) ? res.sources : [];
          var audioTag = langMode === "dub" ? "Dub" : "Sub";
          for (var k = 0; k < srcs.length; k++) {
            var src = srcs[k];
            if (!src || !src.url) continue;
            var isM3U8 = !!src.isM3U8;
            var streamUrl = buildSourceUrl(src.url, isM3U8);
            if (!streamUrl || seenUrls[streamUrl]) continue;
            seenUrls[streamUrl] = true;

            var suffix = srcs.length > 1 ? (" #" + (k + 1)) : "";
            streams.push({
              url: streamUrl,
              quality: 1080,
              qualityLabel: "1080p",
              server: "AniKage " + capWord(prov) + " (" + audioTag + ")" + suffix,
              format: isM3U8 ? "hls" : "mp4",
              audio: audioTag,
              headers: STREAM_HEADERS,
              subtitles: subs
            });
          }
        } catch (_e2) {}
      }

      for (var sIdx = 0; sIdx < subProviders.length; sIdx++) {
        fetchProviderLang(subProviders[sIdx], "sub", true);
      }

      var dubProviders = ["koto", "rai"];
      for (var dIdx = 0; dIdx < dubProviders.length; dIdx++) {
        if (!hasDetected || available[dubProviders[dIdx]]) {
          fetchProviderLang(dubProviders[dIdx], "dub", false);
        }
      }

      if (streams.length === 0) {
        throw new PluginError("NOT_FOUND", "No AniKage streams available for episode " + epKey);
      }
      return streams;
    }
  });
})();
