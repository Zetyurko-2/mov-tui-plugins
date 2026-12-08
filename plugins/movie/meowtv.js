// @description MeowTV (meowtv.ru) - Multi-server soft-sub HLS movies & TV series via TMDB/Cinemeta

(function () {
  var CINEMETA_URL = "https://v3-cinemeta.strem.io";
  var MEOWTV_API = "https://api.meowtv.ru";
  var MEOWTV_SITE = "https://meowtv.ru";
  var ENCDEC_API = "https://enc-dec.app/api";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

  var MT_HEADERS = {
    "User-Agent": UA,
    "Origin": MEOWTV_SITE,
    "Referer": MEOWTV_SITE + "/"
  };

  function getJSON(targetUrl, extraHeaders, timeoutMs) {
    var headers = { "User-Agent": UA, "Accept": "application/json" };
    if (extraHeaders) {
      for (var k in extraHeaders) {
        if (Object.prototype.hasOwnProperty.call(extraHeaders, k)) headers[k] = extraHeaders[k];
      }
    }
    var res = http.get(targetUrl, { headers: headers, timeoutMs: timeoutMs || 10000 });
    if (res.status < 200 || res.status >= 300) {
      throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " from " + targetUrl);
    }
    return res.json();
  }

  function parseYear(val) {
    var m = String(val || "").match(/\b(19\d{2}|20\d{2})\b/);
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }

  function normalizeCaptionLang(raw) {
    var s = String(raw || "").toLowerCase().trim();
    if (!s) return "und";
    if (s === "id" || s === "ind" || s.indexOf("indones") !== -1) return "id";
    if (s === "en" || s === "eng" || s.indexOf("english") !== -1) return "en";
    if (s === "ms" || s.indexOf("malay") !== -1) return "ms";
    if (s === "ja" || s.indexOf("japan") !== -1) return "ja";
    if (s === "ko" || s.indexOf("korea") !== -1) return "ko";
    if (s === "zh" || s.indexOf("chin") !== -1) return "zh";
    if (s === "es" || s.indexOf("espa") !== -1 || s.indexOf("span") !== -1) return "es";
    if (s === "fr" || s.indexOf("fran") !== -1 || s.indexOf("fren") !== -1) return "fr";
    if (s === "de" || s.indexOf("deut") !== -1 || s.indexOf("germ") !== -1) return "de";
    if (s === "ar" || s.indexOf("arab") !== -1) return "ar";
    if (s === "hi" || s.indexOf("hind") !== -1) return "hi";
    if (s === "vi" || s.indexOf("viet") !== -1) return "vi";
    if (s === "th" || s.indexOf("thai") !== -1) return "th";
    if (s === "pt" || s.indexOf("portug") !== -1) return "pt";
    return s.slice(0, 2);
  }

  function subPriority(sub) {
    if (sub.lang === "id") return 0;
    if (sub.lang === "en") return 1;
    if (sub.lang === "ms") return 2;
    if (sub.lang === "ja") return 3;
    if (sub.lang === "ko") return 4;
    if (sub.lang === "zh") return 5;
    return 20;
  }

  function mapSummary(m, fallbackType) {
    var mt = (m.type === "series" || fallbackType === "series") ? "series" : "movie";
    return {
      id: mt + "|" + String(m.id),
      title: String(m.name || m.id || "Untitled"),
      mediaType: mt,
      year: parseYear(m.year || m.releaseInfo),
      posterUrl: m.poster ? String(m.poster) : ""
    };
  }

  function splitID(mediaId) {
    var s = String(mediaId || "");
    if (s.indexOf("|") !== -1) {
      var parts = s.split("|");
      return { kind: parts[0] === "series" ? "tv" : "movie", raw: parts.slice(1).join("|"), isTmdb: false };
    }
    if (s.indexOf("movie:") === 0) {
      return { kind: "movie", raw: s.slice(6), isTmdb: true };
    }
    if (s.indexOf("tv:") === 0) {
      return { kind: "tv", raw: s.slice(3), isTmdb: true };
    }
    return { kind: "movie", raw: s, isTmdb: false };
  }

  function fetchCinemetaMeta(kind, rawId) {
    var stType = (kind === "tv" || kind === "series") ? "series" : "movie";
    try {
      var data = getJSON(CINEMETA_URL + "/meta/" + stType + "/" + url.encode(rawId) + ".json");
      if (data && data.meta) return data.meta;
    } catch (_e) {}
    var altType = stType === "movie" ? "series" : "movie";
    var data2 = getJSON(CINEMETA_URL + "/meta/" + altType + "/" + url.encode(rawId) + ".json");
    return (data2 && data2.meta) ? data2.meta : {};
  }

  function fetchSubtitles(kind, tmdbId, se, ep) {
    var subUrl = kind === "tv"
      ? (MEOWTV_API + "/subs/tv/" + url.encode(tmdbId) + "/" + se + "/" + ep)
      : (MEOWTV_API + "/subs/movie/" + url.encode(tmdbId));
    try {
      var list = getJSON(subUrl, MT_HEADERS, 4000);
      if (!Array.isArray(list)) return [];
      var rawSubs = [];
      var seenUrl = {};
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!item || !item.file) continue;
        var sUrl = String(item.file).trim();
        if (!sUrl || seenUrl[sUrl]) continue;
        seenUrl[sUrl] = true;
        var lang = normalizeCaptionLang(item.label);
        rawSubs.push({
          url: sUrl,
          lang: lang,
          label: String(item.label || lang)
        });
      }
      rawSubs.sort(function (a, b) {
        return subPriority(a) - subPriority(b);
      });

      var capped = [];
      var langCount = {};
      for (var j = 0; j < rawSubs.length && capped.length < 24; j++) {
        var s = rawSubs[j];
        var cnt = langCount[s.lang] || 0;
        if (cnt >= 2) continue;
        langCount[s.lang] = cnt + 1;
        capped.push(s);
      }
      return capped;
    } catch (_e) {
      return [];
    }
  }

  function queryServer(srv, kind, tmdbId, se, ep, subs) {
    var tkResp = http.post(MEOWTV_API + "/streams/ticket", {
      headers: MT_HEADERS,
      timeoutMs: 3000
    });
    if (tkResp.status < 200 || tkResp.status >= 300) return null;
    var tkJson = tkResp.json();
    var ticket = tkJson && tkJson.ticket ? String(tkJson.ticket) : "";
    if (!ticket) return null;

    var streamPath = kind === "tv"
      ? (MEOWTV_API + "/streams/tv/" + url.encode(tmdbId) + "/" + se + "/" + ep + "?s=" + url.encode(srv.id))
      : (MEOWTV_API + "/streams/movie/" + url.encode(tmdbId) + "?s=" + url.encode(srv.id));

    var sResp = http.get(streamPath, {
      headers: {
        "User-Agent": UA,
        "Origin": MEOWTV_SITE,
        "Referer": MEOWTV_SITE + "/",
        "X-Stream-Ticket": ticket
      },
      timeoutMs: srv.timeout
    });
    if (sResp.status !== 200 || !sResp.body) return null;
    var encPayload = sResp.json();

    var decResp = http.post(ENCDEC_API + "/dec-meowtv", {
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({ data: encPayload }),
      timeoutMs: 4000
    });
    if (decResp.status < 200 || decResp.status >= 300 || !decResp.body) return null;
    var dec = decResp.json();
    if (!dec || dec.status !== 200 || !dec.result || !dec.result.url) return null;

    var res = dec.result;
    var streamUrl = String(res.url).trim();
    if (!streamUrl) return null;

    var hdrs = {
      "Referer": MEOWTV_SITE + "/",
      "Origin": MEOWTV_SITE,
      "User-Agent": UA
    };
    if (res.headers && typeof res.headers === "object") {
      for (var hk in res.headers) {
        if (Object.prototype.hasOwnProperty.call(res.headers, hk) && res.headers[hk]) {
          hdrs[hk] = String(res.headers[hk]);
        }
      }
    }

    var audioLabel = "Sub";
    if (res.language && String(res.language).toLowerCase() !== "auto") {
      audioLabel = String(res.language);
    }

    return {
      url: streamUrl,
      quality: 0,
      qualityLabel: "Auto",
      server: srv.label,
      format: streamUrl.toLowerCase().indexOf(".mp4") !== -1 ? "mp4" : "hls",
      audio: audioLabel,
      headers: hdrs,
      subtitles: subs
    };
  }

  plugin.register({
    apiVersion: 1,
    id: "meowtv",
    name: "MeowTV",
    version: "1.0.0",
    lang: "en",
    categories: ["movie", "series", "drama"],
    capabilities: {
      home: true
    },

    getHome: function (page) {
      var p = parseInt(page || "1", 10);
      if (isNaN(p) || p < 1) p = 1;
      var skip = (p - 1) * 20;
      var suffix = skip > 0 ? ("/skip=" + skip + ".json") : ".json";
      var mv = getJSON(CINEMETA_URL + "/catalog/movie/top" + suffix);
      var tv = getJSON(CINEMETA_URL + "/catalog/series/top" + suffix);
      var mList = (mv && mv.metas) ? mv.metas : [];
      var tList = (tv && tv.metas) ? tv.metas : [];
      var items = [];
      var maxLen = Math.max(mList.length, tList.length);
      for (var i = 0; i < maxLen; i++) {
        if (i < mList.length && mList[i] && mList[i].id) items.push(mapSummary(mList[i], "movie"));
        if (i < tList.length && tList[i] && tList[i].id) items.push(mapSummary(tList[i], "series"));
      }
      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, _page) {
      var q = String(query || "").trim();
      if (!q) return { items: [], nextPage: "" };
      var esc = url.encode(q);
      var mList = [];
      var tList = [];
      try { mList = getJSON(CINEMETA_URL + "/catalog/movie/top/search=" + esc + ".json").metas || []; } catch (_e1) {}
      try { tList = getJSON(CINEMETA_URL + "/catalog/series/top/search=" + esc + ".json").metas || []; } catch (_e2) {}
      var items = [];
      var seen = {};
      var maxLen = Math.max(mList.length, tList.length);
      for (var i = 0; i < maxLen; i++) {
        if (i < mList.length && mList[i] && mList[i].id && !seen["movie|" + mList[i].id]) {
          seen["movie|" + mList[i].id] = true;
          items.push(mapSummary(mList[i], "movie"));
        }
        if (i < tList.length && tList[i] && tList[i].id && !seen["series|" + tList[i].id]) {
          seen["series|" + tList[i].id] = true;
          items.push(mapSummary(tList[i], "series"));
        }
      }
      return { items: items, nextPage: "" };
    },

    getDetails: function (mediaId) {
      var info = splitID(mediaId);
      var meta = fetchCinemetaMeta(info.kind, info.raw);
      var mt = meta.type === "series" ? "series" : "movie";
      return {
        id: String(mediaId),
        imdbId: meta.imdb_id ? String(meta.imdb_id) : (info.raw.indexOf("tt") === 0 ? info.raw : ""),
        tmdbId: parseInt(meta.moviedb_id || "0", 10) || 0,
        title: String(meta.name || mediaId),
        mediaType: mt,
        year: parseYear(meta.year || meta.releaseInfo),
        posterUrl: meta.poster ? String(meta.poster) : "",
        synopsis: String(meta.description || "").trim(),
        genres: Array.isArray(meta.genres) ? meta.genres : []
      };
    },

    getEpisodes: function (mediaId, _page) {
      var info = splitID(mediaId);
      var meta = fetchCinemetaMeta(info.kind, info.raw);
      var videos = Array.isArray(meta.videos) ? meta.videos : [];
      if (videos.length === 0 || (meta.type === "movie" && videos.length === 1)) {
        return { items: [{ episodeKey: "main", title: "Full Movie", seasonNum: 0, episodeNum: 0 }], nextPage: "" };
      }
      var eps = [];
      for (var i = 0; i < videos.length; i++) {
        var v = videos[i];
        var se = parseInt(v.season || "0", 10) || 0;
        var ep = parseInt(v.episode || v.number || "0", 10) || 0;
        if (se <= 0 || ep <= 0) continue;
        eps.push({
          episodeKey: se + ":" + ep,
          title: String(v.title || v.name || ("Episode " + ep)),
          seasonNum: se,
          episodeNum: ep
        });
      }
      eps.sort(function (a, b) {
        if (a.seasonNum !== b.seasonNum) return a.seasonNum - b.seasonNum;
        return a.episodeNum - b.episodeNum;
      });
      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var info = splitID(mediaId);
      var tmdbId = "";
      var kind = info.kind;
      if (info.isTmdb) {
        tmdbId = info.raw;
      } else {
        var meta = fetchCinemetaMeta(info.kind, info.raw);
        tmdbId = meta.moviedb_id ? String(meta.moviedb_id) : "";
        kind = meta.type === "series" ? "tv" : "movie";
      }
      if (!tmdbId) {
        throw new PluginError("NOT_FOUND", "TMDB ID not found for " + mediaId);
      }

      var se = 1;
      var ep = 1;
      if (kind === "tv") {
        var parts = String(episodeKey || "1:1").split(":");
        if (parts.length >= 2) {
          se = parseInt(parts[parts.length - 2], 10) || 1;
          ep = parseInt(parts[parts.length - 1], 10) || 1;
        } else if (parts.length === 1 && parseInt(parts[0], 10) > 0) {
          ep = parseInt(parts[0], 10);
        }
        if (se <= 0) se = 1;
        if (ep <= 0) ep = 1;
      }

      var subs = fetchSubtitles(kind, tmdbId, se, ep);
      var primary = [
        { id: "english", label: "English", timeout: 4500 },
        { id: "dcloud", label: "DCloud", timeout: 4000 },
        { id: "tik", label: "TCloud", timeout: 4000 }
      ];
      var out = [];
      var seenUrls = {};
      for (var i = 0; i < primary.length; i++) {
        try {
          var s = queryServer(primary[i], kind, tmdbId, se, ep, subs);
          if (s && s.url && !seenUrls[s.url]) {
            seenUrls[s.url] = true;
            out.push(s);
          }
        } catch (_e) {}
      }

      if (out.length < 2) {
        try {
          var acme = queryServer({ id: "acme", label: "Acme", timeout: 3500 }, kind, tmdbId, se, ep, subs);
          if (acme && acme.url && !seenUrls[acme.url]) {
            seenUrls[acme.url] = true;
            out.push(acme);
          }
        } catch (_e2) {}
      }

      if (out.length === 0) {
        throw new PluginError("NOT_FOUND", "No playable MeowTV streams found");
      }
      return out;
    }
  });
})();
