// @description Movies & TV series direct stream provider via VidLink + Cinemeta
var CINEMETA_URL = "https://v3-cinemeta.strem.io";
var VIDLINK_API = "https://vidlink.pro";
var ENCDEC_API = "https://enc-dec.app/api";
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

function getJSON(targetUrl, extraHeaders) {
  var headers = {
    "User-Agent": USER_AGENT,
    "Accept": "application/json"
  };
  if (extraHeaders) {
    for (var k in extraHeaders) {
      if (Object.prototype.hasOwnProperty.call(extraHeaders, k)) {
        headers[k] = extraHeaders[k];
      }
    }
  }
  var res = http.get(targetUrl, { headers: headers, timeoutMs: 12000 });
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
  if (s === "ar" || s.indexOf("arab") !== -1 || s.indexOf("عرب") !== -1) return "ar";
  if (s === "hi" || s.indexOf("hind") !== -1 || s.indexOf("हिन्द") !== -1) return "hi";
  if (s === "vi" || s.indexOf("viet") !== -1) return "vi";
  if (s === "th" || s.indexOf("thai") !== -1) return "th";
  if (s === "pt" || s.indexOf("portug") !== -1) return "pt";
  return s.slice(0, 2);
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
  } catch (e) {}
  var altType = stType === "movie" ? "series" : "movie";
  var data2 = getJSON(CINEMETA_URL + "/meta/" + altType + "/" + url.encode(rawId) + ".json");
  return (data2 && data2.meta) ? data2.meta : {};
}

plugin.register({
  apiVersion: 1,
  id: "vidlink",
  name: "VidLink",
  version: "1.0.1",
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

  search: function (query, page) {
    var q = String(query || "").trim();
    if (!q) return { items: [], nextPage: "" };
    var esc = url.encode(q);
    var mList = [];
    var tList = [];
    try { mList = getJSON(CINEMETA_URL + "/catalog/movie/top/search=" + esc + ".json").metas || []; } catch (e) {}
    try { tList = getJSON(CINEMETA_URL + "/catalog/series/top/search=" + esc + ".json").metas || []; } catch (e) {}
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

  getEpisodes: function (mediaId, page) {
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

    var encResp = getJSON(ENCDEC_API + "/enc-vidlink?text=" + url.encode(tmdbId));
    var encId = encResp && encResp.result ? String(encResp.result) : "";
    if (!encId) {
      throw new PluginError("PARSE_FAILED", "Failed to encrypt VidLink TMDB ID");
    }

    var epUrl = "";
    if (kind === "tv") {
      var se = 1;
      var ep = 1;
      var parts = String(episodeKey || "1:1").split(":");
      if (parts.length >= 2) {
        se = parseInt(parts[parts.length - 2], 10) || 1;
        ep = parseInt(parts[parts.length - 1], 10) || 1;
      } else if (parts.length === 1 && parseInt(parts[0], 10) > 0) {
        ep = parseInt(parts[0], 10);
      }
      if (se <= 0) se = 1;
      if (ep <= 0) ep = 1;
      epUrl = VIDLINK_API + "/api/b/tv/" + encId + "/" + se + "/" + ep + "?multiLang=0";
    } else {
      epUrl = VIDLINK_API + "/api/b/movie/" + encId + "?multiLang=0";
    }

    var isDecoyUrl = function (rawUrl, entry) {
      var low = String(rawUrl || "").toLowerCase();
      if (!low || low.indexOf("http") !== 0) return true;
      if (low.indexOf("ailok.pe") !== -1 || low.indexOf("fzmovies.") !== -1) return true;
      if (/\.html?(?:$|[?#])/.test(low)) return true;
      if (entry && entry.linkType === 2 && low.indexOf("hakunaymatata.com") === -1 && !/\.(?:mp4|m3u8|mpd)(?:$|[?#])/.test(low)) {
        return true;
      }
      return false;
    };

    var copyHeaders = function (src) {
      var dst = {};
      if (!src) return dst;
      for (var k in src) {
        if (Object.prototype.hasOwnProperty.call(src, k) && src[k]) {
          dst[k] = String(src[k]);
        }
      }
      return dst;
    };

    var buildQualityHeaders = function (sUrl, qEntry) {
      var hdrs = copyHeaders(qEntry && qEntry.headers);
      if (sUrl.indexOf("bcdnxw.hakunaymatata.com") !== -1) {
        hdrs["Referer"] = "https://123movienow.cc/";
        hdrs["User-Agent"] = USER_AGENT;
        return hdrs;
      }
      if (sUrl.indexOf("hakunaymatata.com") !== -1) {
        return hdrs;
      }
      if (!hdrs["Referer"]) hdrs["Referer"] = VIDLINK_API + "/";
      if (!hdrs["Origin"]) hdrs["Origin"] = VIDLINK_API;
      if (!hdrs["User-Agent"]) hdrs["User-Agent"] = USER_AGENT;
      return hdrs;
    };

    var extractFromStream = function (streamObj) {
      if (!streamObj) return [];
      var subs = [];
      var captions = Array.isArray(streamObj.captions) ? streamObj.captions : [];
      for (var i = 0; i < captions.length; i++) {
        var c = captions[i];
        if (!c || !c.url) continue;
        var langCode = normalizeCaptionLang(c.language || c.lang);
        subs.push({
          url: String(c.url),
          lang: langCode,
          label: String(c.language || c.label || langCode)
        });
      }

      var list = [];
      if (streamObj.playlist) {
        var plUrl = String(streamObj.playlist).trim();
        if (!isDecoyUrl(plUrl, null)) {
          var isDash = streamObj.type === "dash" || streamObj.deliveryType === "dash" || plUrl.toLowerCase().indexOf(".mpd") !== -1;
          var plHdrs = copyHeaders(streamObj.playlistHeaders);
          var hasPlaylistHdrs = Object.keys(plHdrs).length > 0;
          if (!hasPlaylistHdrs && plUrl.indexOf("hakunaymatata.com") === -1) {
            plHdrs["Referer"] = VIDLINK_API + "/";
            plHdrs["Origin"] = VIDLINK_API;
          }
          plHdrs["User-Agent"] = USER_AGENT;

          var maxQ = 0;
          var resList = streamObj.playbackMetadata && Array.isArray(streamObj.playbackMetadata.resolutions)
            ? streamObj.playbackMetadata.resolutions : [];
          for (var ri = 0; ri < resList.length; ri++) {
            var rq = parseInt(resList[ri], 10) || 0;
            if (rq > maxQ) maxQ = rq;
          }
          list.push({
            url: plUrl,
            quality: maxQ,
            qualityLabel: maxQ > 0 ? (maxQ + "p") : "Auto",
            server: "VidLink",
            format: isDash ? "dash" : "hls",
            audio: "Sub",
            headers: plHdrs,
            subtitles: subs
          });
        }
      }

      var quals = streamObj.qualities || {};
      var order = ["2160", "1080", "720", "480", "360"];
      for (var qi = 0; qi < order.length; qi++) {
        var qKey = order[qi];
        var qEntry = quals[qKey];
        if (!qEntry || !qEntry.url) continue;
        var sUrl = String(qEntry.url).trim();
        if (isDecoyUrl(sUrl, qEntry)) continue;
        var qNum = parseInt(qKey, 10) || 0;
        var isHls = qEntry.type === "m3u8" || sUrl.toLowerCase().indexOf(".m3u8") !== -1;
        var isMp4Dash = qEntry.type === "dash" || sUrl.toLowerCase().indexOf(".mpd") !== -1;
        list.push({
          url: sUrl,
          quality: qNum,
          qualityLabel: qNum > 0 ? (qNum + "p") : "Auto",
          server: "VidLink",
          format: isMp4Dash ? "dash" : (isHls ? "hls" : "mp4"),
          audio: "Sub",
          headers: buildQualityHeaders(sUrl, qEntry),
          subtitles: subs
        });
      }
      return list;
    };

    var out = [];
    try {
      var payload = getJSON(epUrl, {
        "Referer": VIDLINK_API + "/",
        "Origin": VIDLINK_API,
        "X-Playback-Environment": "dash-hevc"
      });
      out = extractFromStream(payload && payload.stream ? payload.stream : null);
    } catch (_e1) {}

    if (out.length === 0) {
      var fallbackPayload = getJSON(epUrl, {
        "Referer": VIDLINK_API + "/",
        "Origin": VIDLINK_API
      });
      out = extractFromStream(fallbackPayload && fallbackPayload.stream ? fallbackPayload.stream : null);
    }

    if (out.length === 0) {
      throw new PluginError("NOT_FOUND", "No playable VidLink streams found");
    }
    return out;
  }
});
