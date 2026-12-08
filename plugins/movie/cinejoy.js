// @description Cinejoy (cinejoy.pk / api.wing.st) - Multi-server soft-sub HLS movies, TV series & K-Drama

(function () {
  var CINEMETA_URL = "https://v3-cinemeta.strem.io";
  var WING_API = "https://api.wing.st";
  var CINEJOY_SITE = "https://cinejoy.pk";
  var ENCDEC_API = "https://enc-dec.app/api";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

  var CJ_HEADERS = {
    "Accept": "*/*",
    "Origin": CINEJOY_SITE,
    "Referer": CINEJOY_SITE + "/",
    "User-Agent": UA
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
    if (s === "tl" || s.indexOf("tagalog") !== -1 || s.indexOf("filip") !== -1) return "tl";
    return s.slice(0, 2);
  }

  function subPriority(sub) {
    if (sub.lang === "id") return 0;
    if (sub.lang === "en") return 1;
    if (sub.lang === "ms") return 2;
    return 10;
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
      return { kind: parts[0] === "series" ? "series" : "movie", raw: parts.slice(1).join("|"), isTmdb: false };
    }
    if (s.indexOf("movie:") === 0) {
      return { kind: "movie", raw: s.slice(6), isTmdb: true };
    }
    if (s.indexOf("tv:") === 0) {
      return { kind: "series", raw: s.slice(3), isTmdb: true };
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

  function b64UrlToStd(s) {
    var out = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (out.length % 4 !== 0) out += "=";
    return out;
  }

  function stdToB64Url(s) {
    return String(s || "").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function queryServer(srv, title, cjType, year, imdbId, tmdbId, se, ep) {
    var targetUrl = WING_API + "/?title=" + url.encode(title) +
      "&type=" + url.encode(cjType) +
      "&year=" + url.encode(year) +
      "&imdb=" + url.encode(imdbId) +
      "&tmdb=" + url.encode(tmdbId) +
      "&server=" + url.encode(srv.name);
    if (cjType === "series") {
      targetUrl += "&season=" + se + "&episode=" + ep;
    }

    var encResp = getJSON(ENCDEC_API + "/enc-cinejoy?url=" + url.encode(targetUrl), null, 4500);
    if (!encResp || encResp.status !== 200 || !encResp.result || !encResp.result.data || !encResp.result.state) {
      return [];
    }

    var gResp = http.post(WING_API + "/g", {
      headers: CJ_HEADERS,
      bodyBase64: b64UrlToStd(encResp.result.data),
      timeoutMs: srv.timeout
    });
    if (gResp.status < 200 || gResp.status >= 300) {
      return [];
    }

    var decResp = http.post(ENCDEC_API + "/dec-cinejoy", {
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({
        text: stdToB64Url(gResp.bodyBase64()),
        state: encResp.result.state
      }),
      timeoutMs: 4500
    });
    if (decResp.status < 200 || decResp.status >= 300 || !decResp.body) {
      return [];
    }
    var dec = decResp.json();
    if (!dec || dec.status !== 200 || !dec.result || !dec.result.data) {
      return [];
    }

    var streamList = Array.isArray(dec.result.data.stream) ? dec.result.data.stream : [];
    var out = [];
    for (var i = 0; i < streamList.length; i++) {
      var st = streamList[i];
      if (!st || !st.playlist) continue;
      var plUrl = String(st.playlist).trim();
      if (!plUrl) continue;

      var subs = [];
      var seenSub = {};
      var caps = Array.isArray(st.captions) ? st.captions : [];
      for (var ci = 0; ci < caps.length; ci++) {
        var c = caps[ci];
        if (!c || !c.url) continue;
        var sUrl = String(c.url).trim();
        if (!sUrl || seenSub[sUrl]) continue;
        seenSub[sUrl] = true;
        var lang = normalizeCaptionLang(c.language || c.id);
        subs.push({
          url: sUrl,
          lang: lang,
          label: String(c.language || c.id || lang)
        });
      }
      subs.sort(function (a, b) {
        return subPriority(a) - subPriority(b);
      });

      var fmt = String(st.type || "").toLowerCase() === "mp4" || plUrl.toLowerCase().indexOf(".mp4") !== -1 ? "mp4" : "hls";
      out.push({
        url: plUrl,
        quality: 0,
        qualityLabel: "Auto",
        server: srv.name,
        format: fmt,
        audio: "Sub",
        headers: {
          "Referer": CINEJOY_SITE + "/",
          "Origin": CINEJOY_SITE,
          "User-Agent": UA
        },
        subtitles: subs
      });
    }
    return out;
  }

  plugin.register({
    apiVersion: 1,
    id: "cinejoy",
    name: "Cinejoy",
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
      var cjType = info.kind;
      var title = "";
      var year = "";
      var imdbId = "";

      if (info.isTmdb) {
        tmdbId = info.raw;
      } else {
        var meta = fetchCinemetaMeta(info.kind, info.raw);
        tmdbId = meta.moviedb_id ? String(meta.moviedb_id) : "";
        cjType = meta.type === "series" ? "series" : "movie";
        title = meta.name ? String(meta.name) : "";
        var y = parseYear(meta.year || meta.releaseInfo);
        year = y > 0 ? String(y) : "";
        imdbId = meta.imdb_id ? String(meta.imdb_id) : (info.raw.indexOf("tt") === 0 ? info.raw : "");
      }
      if (!tmdbId) {
        throw new PluginError("NOT_FOUND", "TMDB ID not found for " + mediaId);
      }

      var se = 1;
      var ep = 1;
      if (cjType === "series") {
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

      var primary = [
        { name: "Light", timeout: 5500 },
        { name: "Polaris", timeout: 4500 },
        { name: "Nebula", timeout: 4000 }
      ];
      var out = [];
      var seenUrls = {};
      for (var i = 0; i < primary.length; i++) {
        try {
          var list = queryServer(primary[i], title, cjType, year, imdbId, tmdbId, se, ep);
          for (var j = 0; j < list.length; j++) {
            if (!seenUrls[list[j].url]) {
              seenUrls[list[j].url] = true;
              out.push(list[j]);
            }
          }
        } catch (_e) {}
      }

      if (out.length === 0) {
        try {
          var siriusList = queryServer({ name: "Sirius", timeout: 4500 }, title, cjType, year, imdbId, tmdbId, se, ep);
          for (var k = 0; k < siriusList.length; k++) {
            if (!seenUrls[siriusList[k].url]) {
              seenUrls[siriusList[k].url] = true;
              out.push(siriusList[k]);
            }
          }
        } catch (_e2) {}
      }

      if (out.length === 0) {
        throw new PluginError("NOT_FOUND", "No playable Cinejoy streams found");
      }
      return out;
    }
  });
})();
