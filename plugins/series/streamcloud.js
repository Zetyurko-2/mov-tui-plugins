// @description Movies & TV series via streamcloud.sx API (ported from Sora-Modules)
var BASE_URL = "https://streamcloud.sx";

function getJSON(targetUrl) {
  var res = http.get(targetUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Referer": BASE_URL + "/"
    },
    timeoutMs: 15000
  });
  if (res.status < 200 || res.status >= 300) {
    throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " from " + targetUrl);
  }
  return res.json();
}

function posterFromItem(item) {
  if (item && item.poster_path) {
    return "https://image.tmdb.org/t/p/w500" + item.poster_path;
  }
  return "";
}

function extractHost(rawUrl) {
  var m = String(rawUrl || "").match(/^https?:\/\/([^\/:?#]+)/i);
  return m ? m[1] : "Embed";
}

plugin.register({
  apiVersion: 1,
  id: "streamcloud",
  name: "StreamCloud",
  version: "1.0.0",
  lang: "de",
  categories: ["series", "movie"],
  capabilities: {
    home: true
  },

  getHome: function (page) {
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var data = getJSON(BASE_URL + "/data/browse/?lang=2&type=tv&page=" + p);
    var list = data.movies || [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m._id || !m.title) continue;
      items.push({
        id: String(m._id),
        title: String(m.title),
        mediaType: "series",
        year: parseInt(m.year || "0", 10) || 0,
        posterUrl: posterFromItem(m)
      });
    }
    var pager = data.pager || {};
    var nextPage = (pager.totalPages && p < pager.totalPages) ? String(p + 1) : "";
    return { items: items, nextPage: nextPage };
  },

  search: function (query, page) {
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var data = getJSON(BASE_URL + "/data/browse/?lang=2&keyword=" + url.encode(query || "") + "&page=" + p);
    var list = data.movies || [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m._id || !m.title) continue;
      items.push({
        id: String(m._id),
        title: String(m.title),
        mediaType: (m.tv === 1 || String(m.title).toLowerCase().indexOf("staffel") !== -1) ? "series" : "movie",
        year: parseInt(m.year || "0", 10) || 0,
        posterUrl: posterFromItem(m)
      });
    }
    var pager = data.pager || {};
    var nextPage = (pager.totalPages && p < pager.totalPages) ? String(p + 1) : "";
    return { items: items, nextPage: nextPage };
  },

  getDetails: function (mediaId) {
    var data = getJSON(BASE_URL + "/data/watch/?_id=" + url.encode(mediaId));
    var isSeries = data.tv === 1;
    var synopsis = "";
    var poster = "";
    if (data.tmdb) {
      try {
        var tmdb = typeof data.tmdb === "string" ? JSON.parse(data.tmdb) : data.tmdb;
        var details = (tmdb.movie && tmdb.movie[0] && tmdb.movie[0].movie_details) ||
                      (tmdb.tv && tmdb.tv[0] && tmdb.tv[0].tv_details) || null;
        if (details) {
          synopsis = details.overview || "";
          if (details.poster_path) {
            poster = "https://image.tmdb.org/t/p/w500" + details.poster_path;
          }
        }
      } catch (e) {}
    }

    return {
      id: String(data._id || mediaId),
      title: String(data.title || mediaId),
      mediaType: isSeries ? "series" : "movie",
      year: parseInt(data.year || "0", 10) || 0,
      posterUrl: poster,
      synopsis: synopsis
    };
  },

  getEpisodes: function (mediaId, page) {
    var data = getJSON(BASE_URL + "/data/watch/?_id=" + url.encode(mediaId));
    if (data.tv !== 1) {
      return {
        items: [{ episodeKey: "main", title: "Full Movie", seasonNum: 1, episodeNum: 1 }],
        nextPage: ""
      };
    }

    var seasonNum = parseInt(data.s || "1", 10) || 1;
    var streams = data.streams || [];
    var seen = {};
    var episodes = [];
    for (var i = 0; i < streams.length; i++) {
      var epStr = String(streams[i].e || "").trim();
      var epNum = parseInt(epStr, 10);
      if (isNaN(epNum) || seen[epNum]) continue;
      seen[epNum] = true;
      episodes.push({
        episodeKey: "ep:" + epNum,
        title: "Episode " + epNum,
        seasonNum: seasonNum,
        episodeNum: epNum
      });
    }
    episodes.sort(function (a, b) { return a.episodeNum - b.episodeNum; });
    return { items: episodes, nextPage: "" };
  },

  getStreams: function (mediaId, episodeKey) {
    var data = getJSON(BASE_URL + "/data/watch/?_id=" + url.encode(mediaId));
    var rawStreams = data.streams || [];
    var targetEp = "";
    if (data.tv === 1 && episodeKey && episodeKey.indexOf("ep:") === 0) {
      targetEp = episodeKey.slice(3);
    }

    var out = [];
    var seen = {};
    for (var i = 0; i < rawStreams.length; i++) {
      var s = rawStreams[i];
      if (targetEp && String(s.e || "").trim() !== targetEp) continue;
      var streamUrl = String(s.stream || "").trim();
      if (!streamUrl || seen[streamUrl]) continue;
      seen[streamUrl] = true;

      out.push({
        url: streamUrl,
        quality: 0,
        qualityLabel: String(s.release || "HD"),
        server: extractHost(streamUrl),
        format: "embed",
        headers: {
          Referer: BASE_URL + "/"
        }
      });
    }
    if (out.length === 0) {
      throw new PluginError("NOT_FOUND", "No streams found for " + episodeKey);
    }
    return out;
  }
});
