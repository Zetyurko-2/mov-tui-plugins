// @description Asian drama direct stream provider via OneTouchTV API
var API_BASE = "https://api3.devcorp.me";
var ENCDEC_API = "https://enc-dec.app/api";
var REF_BASE = "https://onetouchtv.xyz";
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

function fetchAndDecrypt(targetUrl) {
  var res = http.get(targetUrl, {
    headers: { "User-Agent": USER_AGENT, "Referer": REF_BASE + "/" },
    timeoutMs: 12000
  });
  if (res.status < 200 || res.status >= 300) {
    throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " from " + targetUrl);
  }
  var decRes = http.post(ENCDEC_API + "/dec-onetouchtv", {
    headers: { "User-Agent": USER_AGENT, "Content-Type": "application/json" },
    body: JSON.stringify({ text: res.body }),
    timeoutMs: 12000
  });
  if (decRes.status < 200 || decRes.status >= 300) {
    throw new PluginError("PARSE_FAILED", "Decrypt failed HTTP " + decRes.status);
  }
  var parsed = decRes.json();
  return parsed ? parsed.result : null;
}

function parseYear(val, title) {
  var m = String(val || "").match(/\b(19\d{2}|20\d{2})\b/);
  if (m) return parseInt(m[1], 10) || 0;
  var m2 = String(title || "").match(/\((\d{4})\)/);
  return m2 ? (parseInt(m2[1], 10) || 0) : 0;
}

function parseQualityNum(raw) {
  var m = String(raw || "").match(/(\d{3,4})/);
  return m ? (parseInt(m[1], 10) || 0) : 0;
}

function mapVodItem(it) {
  return {
    id: String(it.id),
    title: String(it.title || "Untitled"),
    mediaType: "series",
    year: parseYear(it.year, it.title),
    posterUrl: it.image ? String(it.image) : ""
  };
}

plugin.register({
  apiVersion: 1,
  id: "onetouchtv",
  name: "OneTouchTV",
  version: "1.0.0",
  lang: "en",
  categories: ["drama"],
  capabilities: {
    home: true
  },

  getHome: function (page) {
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var list = fetchAndDecrypt(API_BASE + "/vod/search?page=" + p + "&keyword=") || [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      if (!list[i] || !list[i].id) continue;
      items.push(mapVodItem(list[i]));
    }
    return { items: items, nextPage: items.length >= 20 ? String(p + 1) : "" };
  },

  search: function (query, page) {
    var q = String(query || "").trim();
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var list = fetchAndDecrypt(API_BASE + "/vod/search?page=" + p + "&keyword=" + url.encode(q)) || [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      if (!list[i] || !list[i].id) continue;
      items.push(mapVodItem(list[i]));
    }
    return { items: items, nextPage: "" };
  },

  getDetails: function (mediaId) {
    var cleanTitle = String(mediaId).replace(/^\d+-/, "").replace(/-/g, " ");
    return {
      id: String(mediaId),
      title: cleanTitle || String(mediaId),
      mediaType: "series",
      year: parseYear("", mediaId)
    };
  },

  getEpisodes: function (mediaId, page) {
    var eps = [];
    for (var i = 1; i <= 20; i++) {
      eps.push({
        episodeKey: String(i),
        title: "Episode " + i,
        seasonNum: 1,
        episodeNum: i
      });
    }
    return { items: eps, nextPage: "" };
  },

  getStreams: function (mediaId, episodeKey) {
    var epNum = parseInt(episodeKey || "1", 10);
    if (isNaN(epNum) || epNum < 1) epNum = 1;
    var res = fetchAndDecrypt(API_BASE + "/web/vod/" + url.encode(mediaId) + "/episode/" + epNum);
    if (!res || !Array.isArray(res.sources) || res.sources.length === 0) {
      throw new PluginError("NOT_FOUND", "No streams returned by OneTouchTV");
    }

    var subs = [];
    var tracks = Array.isArray(res.track) ? res.track : [];
    for (var ti = 0; ti < tracks.length; ti++) {
      var tr = tracks[ti];
      if (!tr || !tr.file) continue;
      subs.push({
        url: String(tr.file),
        lang: String(tr.label || "en").toLowerCase().slice(0, 2),
        label: String(tr.label || "Subtitle")
      });
    }

    var out = [];
    for (var si = 0; si < res.sources.length; si++) {
      var s = res.sources[si];
      if (!s || !s.url) continue;
      var sUrl = String(s.url).trim();
      var qNum = parseQualityNum(s.quality);
      var isHls = s.type === "hls" || sUrl.toLowerCase().indexOf(".m3u8") !== -1;
      out.push({
        url: sUrl,
        quality: qNum,
        qualityLabel: qNum > 0 ? (qNum + "p") : "Auto",
        server: "OneTouchTV",
        format: isHls ? "hls" : "mp4",
        audio: "Sub",
        headers: {
          "Referer": REF_BASE + "/",
          "Origin": REF_BASE
        },
        subtitles: subs
      });
    }
    if (out.length === 0) {
      throw new PluginError("NOT_FOUND", "No playable OneTouchTV sources");
    }
    return out;
  }
});
