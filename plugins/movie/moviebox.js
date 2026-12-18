// @description Movies, TV series & Asian dramas direct stream provider via MovieBox API
var MB_HOST = "h5-api.aoneroom.com";
var MB_API = "https://" + MB_HOST;
var MB_WEB = "https://h5.aoneroom.com";
var MB_REF = "https://fmoviesunblocked.net";
var USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

function getToken() {
  var res = http.get(MB_API + "/wefeed-h5api-bff/app/get-latest-app-pkgs?app_name=moviebox", {
    headers: { "User-Agent": USER_AGENT, "Accept": "application/json" },
    timeoutMs: 10000
  });
  var xu = res.headers && (res.headers["x-user"] || res.headers["X-User"]);
  if (!xu) {
    throw new PluginError("NETWORK_ERROR", "Missing x-user auth header from MovieBox");
  }
  var parsed = JSON.parse(xu);
  if (!parsed || !parsed.token) {
    throw new PluginError("PARSE_FAILED", "Missing token in MovieBox x-user header");
  }
  return String(parsed.token);
}

function baseHeaders(token) {
  return {
    "User-Agent": USER_AGENT,
    "Accept": "application/json",
    "Accept-Language": "en-US,en;q=0.5",
    "X-Client-Info": '{"timezone":"Asia/Jakarta"}',
    "Referer": MB_API,
    "Authorization": "Bearer " + token
  };
}

function unwrapData(obj) {
  if (!obj || !obj.data) return obj || {};
  return obj.data.data || obj.data;
}

function parseYear(val) {
  var m = String(val || "").match(/\b(19\d{2}|20\d{2})\b/);
  return m ? (parseInt(m[1], 10) || 0) : 0;
}

function normalizeLang(raw) {
  var s = String(raw || "").toLowerCase().trim();
  if (!s) return "und";
  if (s === "in_id" || s === "id_id" || s === "ind" || s === "in") return "id";
  if (s.indexOf("indones") !== -1) return "id";
  if (s === "en_us" || s === "eng" || s.indexOf("english") !== -1) return "en";
  return s.split(/[_-]/)[0];
}

function mapSubject(item) {
  var st = parseInt(item.subjectType || "1", 10) || 1;
  var cleanTitle = String(item.title || "Untitled").replace(/\s+S\d+(?:-S?\d+)*$/i, "").trim();
  return {
    id: st + ":" + String(item.subjectId),
    title: cleanTitle || String(item.title || "Untitled"),
    mediaType: st === 2 ? "series" : "movie",
    year: parseYear(item.releaseDate),
    posterUrl: (item.cover && item.cover.url) ? String(item.cover.url) : ""
  };
}

function splitSubjectID(mediaId) {
  var s = String(mediaId || "");
  var idx = s.indexOf(":");
  if (idx > 0) {
    return { st: parseInt(s.slice(0, idx), 10) || 1, id: s.slice(idx + 1) };
  }
  return { st: 1, id: s };
}

function fetchDetail(subjectId) {
  var res = http.get(MB_WEB + "/wefeed-h5-bff/web/subject/detail?subjectId=" + url.encode(subjectId), {
    headers: { "User-Agent": USER_AGENT, "Accept": "application/json", "Referer": MB_WEB + "/" },
    timeoutMs: 12000
  });
  if (res.status < 200 || res.status >= 300) {
    throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " fetching MovieBox detail");
  }
  return unwrapData(res.json());
}

function detectAudioFromTitle(title) {
  var m = String(title || "").match(/\[([^\]]+)\]\s*$/);
  if (!m) return "Sub";
  var tag = m[1].toLowerCase();
  if (tag.indexOf("ind") !== -1) return "Dub:ID";
  if (tag.indexOf("eng") !== -1) return "Dub:EN";
  if (tag.indexOf("hin") !== -1) return "Dub:HI";
  if (tag.indexOf("arab") !== -1) return "Dub:AR";
  return "Dub";
}

plugin.register({
  apiVersion: 1,
  id: "moviebox",
  name: "MovieBox",
  version: "1.0.1",
  lang: "multi",
  categories: ["movie", "series", "drama"],
  capabilities: {
    home: true
  },

  getHome: function (page) {
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var res = http.get(MB_API + "/wefeed-h5api-bff/subject/trending?page=" + (p - 1) + "&perPage=20", {
      headers: { "User-Agent": USER_AGENT, "Accept": "application/json", "Referer": MB_API },
      timeoutMs: 12000
    });
    if (res.status < 200 || res.status >= 300) {
      throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " from MovieBox trending");
    }
    var data = unwrapData(res.json());
    var list = Array.isArray(data.subjectList) ? data.subjectList : [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      if (!list[i] || !list[i].subjectId) continue;
      items.push(mapSubject(list[i]));
    }
    var pager = data.pager || {};
    var nextPage = pager.hasMore ? String(p + 1) : "";
    return { items: items, nextPage: nextPage };
  },

  search: function (query, page) {
    var q = String(query || "").trim();
    if (!q) return { items: [], nextPage: "" };
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var token = getToken();
    var headers = baseHeaders(token);
    headers["Content-Type"] = "application/json";
    var res = http.post(MB_API + "/wefeed-h5api-bff/subject/search", {
      headers: headers,
      body: JSON.stringify({ keyword: q, page: p, perPage: 24, subjectType: 0 }),
      timeoutMs: 12000
    });
    if (res.status < 200 || res.status >= 300) {
      throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " from MovieBox search");
    }
    var data = unwrapData(res.json());
    var list = Array.isArray(data.items) ? data.items : [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      if (!list[i] || !list[i].subjectId) continue;
      items.push(mapSubject(list[i]));
    }
    return { items: items, nextPage: "" };
  },

  getDetails: function (mediaId) {
    var parsed = splitSubjectID(mediaId);
    var data = fetchDetail(parsed.id);
    var subj = data.subject || {};
    var st = parseInt(subj.subjectType || parsed.st || "1", 10) || 1;
    return {
      id: st + ":" + String(subj.subjectId || parsed.id),
      title: String(subj.title || mediaId),
      mediaType: st === 2 ? "series" : "movie",
      year: parseYear(subj.releaseDate),
      posterUrl: (subj.cover && subj.cover.url) ? String(subj.cover.url) : "",
      synopsis: String(subj.description || "").trim(),
      genres: subj.genre ? String(subj.genre).split(",").map(function (g) { return g.trim(); }).filter(Boolean) : []
    };
  },

  getEpisodes: function (mediaId, page) {
    var parsed = splitSubjectID(mediaId);
    var data = fetchDetail(parsed.id);
    var subj = data.subject || {};
    var st = parseInt(subj.subjectType || parsed.st || "1", 10) || 1;
    if (st !== 2) {
      return { items: [{ episodeKey: "main", title: "Full Movie", seasonNum: 0, episodeNum: 0 }], nextPage: "" };
    }
    var seasons = (data.resource && Array.isArray(data.resource.seasons)) ? data.resource.seasons : [];
    var eps = [];
    for (var i = 0; i < seasons.length; i++) {
      var sObj = seasons[i];
      var se = parseInt(sObj.se || (i + 1), 10) || (i + 1);
      var maxEp = parseInt(sObj.maxEp || "0", 10) || 0;
      for (var ep = 1; ep <= maxEp; ep++) {
        eps.push({
          episodeKey: se + ":" + ep,
          title: "S" + (se < 10 ? "0" + se : se) + "E" + (ep < 10 ? "0" + ep : ep),
          seasonNum: se,
          episodeNum: ep
        });
      }
    }
    if (eps.length === 0) {
      eps.push({ episodeKey: "1:1", title: "Episode 1", seasonNum: 1, episodeNum: 1 });
    }
    return { items: eps, nextPage: "" };
  },

  getStreams: function (mediaId, episodeKey) {
    var parsed = splitSubjectID(mediaId);
    var token = getToken();
    var detail = fetchDetail(parsed.id);
    var subj = detail.subject || {};
    var detailPath = String(subj.detailPath || "");
    if (!detailPath) {
      throw new PluginError("NOT_FOUND", "Missing MovieBox detailPath");
    }
    var audioTag = detectAudioFromTitle(subj.title);
    var st = parseInt(subj.subjectType || parsed.st || "1", 10) || 1;
    var qs = "subjectId=" + url.encode(parsed.id) + "&detailPath=" + url.encode(detailPath);
    if (st === 2) {
      var se = 1;
      var ep = 1;
      var parts = String(episodeKey || "1:1").split(":");
      if (parts.length >= 2) {
        se = parseInt(parts[0], 10) || 1;
        ep = parseInt(parts[1], 10) || 1;
      } else if (parseInt(parts[0], 10) > 0) {
        ep = parseInt(parts[0], 10);
      }
      qs += "&se=" + se + "&ep=" + ep;
    }

    var reqHeaders = baseHeaders(token);
    reqHeaders["Referer"] = MB_REF + "/spa/videoPlayPage/movies/" + detailPath + "?id=" + parsed.id + "&type=/movie/detail";
    reqHeaders["Origin"] = MB_REF;

    var playData = {};
    var dlData = {};
    try {
      var plRes = http.get(MB_API + "/wefeed-h5api-bff/subject/play?" + qs, { headers: reqHeaders, timeoutMs: 12000 });
      if (plRes.status >= 200 && plRes.status < 300) playData = unwrapData(plRes.json());
    } catch (e) {}
    try {
      var dlRes = http.get(MB_API + "/wefeed-h5api-bff/subject/download?" + qs, { headers: reqHeaders, timeoutMs: 12000 });
      if (dlRes.status >= 200 && dlRes.status < 300) dlData = unwrapData(dlRes.json());
    } catch (e) {}

    var subs = [];
    var captions = Array.isArray(dlData.captions) ? dlData.captions : [];
    for (var ci = 0; ci < captions.length; ci++) {
      var c = captions[ci];
      if (!c || !c.url) continue;
      var lang = normalizeLang(c.lan || c.lanName);
      subs.push({
        url: String(c.url),
        lang: lang,
        label: String(c.lanName || c.lan || lang)
      });
    }

    var out = [];
    var seenQual = {};
    var addStream = function (rawUrl, resNum, fmtHint) {
      var u = String(rawUrl || "").trim();
      if (!u) return;
      var q = parseInt(resNum || "0", 10) || 0;
      if (q > 0 && seenQual[q]) return;
      if (q > 0) seenQual[q] = true;
      var isHls = fmtHint === "hls" || u.toLowerCase().indexOf(".m3u8") !== -1;
      // hakunaymatata CDN requires https://123movienow.cc/ Referer; empty or other referers trigger HTTP 429.
      var hdrs = u.indexOf("hakunaymatata.com") !== -1 ? { "Referer": "https://123movienow.cc/", "User-Agent": USER_AGENT } : { "Referer": MB_REF + "/", "Origin": MB_REF, "User-Agent": USER_AGENT };
      out.push({
        url: u,
        quality: q,
        qualityLabel: q > 0 ? (q + "p") : "Auto",
        server: "MovieBox",
        format: isHls ? "hls" : "mp4",
        audio: audioTag,
        headers: hdrs,
        subtitles: subs
      });
    };

    var pStreams = Array.isArray(playData.streams) ? playData.streams : [];
    for (var si = pStreams.length - 1; si >= 0; si--) {
      var ps = pStreams[si];
      if (!ps || ps.vipLocked || !ps.url) continue;
      addStream(ps.url, ps.resolutions || ps.resolution, ps.format);
    }
    var dStreams = Array.isArray(dlData.downloads) ? dlData.downloads : [];
    for (var di = dStreams.length - 1; di >= 0; di--) {
      var ds = dStreams[di];
      if (!ds || ds.vipLocked || !ds.url) continue;
      addStream(ds.url, ds.resolution, "");
    }

    if (out.length === 0) {
      throw new PluginError("NOT_FOUND", "No playable streams returned by MovieBox");
    }
    return out;
  }
});
