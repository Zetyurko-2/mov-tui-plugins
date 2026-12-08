// @description Asian drama provider via kisskh.do API (ported from Sora-Modules)
var BASE_URL = "https://kisskh.do";
var ENC_DEC_BASE = "https://enc-dec.app/api";

function getJSON(targetUrl, extraHeaders) {
  var headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Referer": BASE_URL + "/"
  };
  if (extraHeaders) {
    for (var k in extraHeaders) {
      if (Object.prototype.hasOwnProperty.call(extraHeaders, k)) {
        headers[k] = extraHeaders[k];
      }
    }
  }
  var res = http.get(targetUrl, { headers: headers, timeoutMs: 15000 });
  if (res.status < 200 || res.status >= 300) {
    throw new PluginError("NETWORK_ERROR", "HTTP " + res.status + " from " + targetUrl);
  }
  return res.json();
}

function mapDramaItem(d) {
  return {
    id: String(d.id),
    title: String(d.title || "Untitled"),
    mediaType: "series",
    posterUrl: d.thumbnail ? String(d.thumbnail) : ""
  };
}

plugin.register({
  apiVersion: 1,
  id: "kisskh",
  name: "KissKH",
  version: "1.0.1",
  lang: "multi",
  categories: ["drama"],
  capabilities: {
    home: true
  },

  getHome: function (page) {
    var p = parseInt(page || "1", 10);
    if (isNaN(p) || p < 1) p = 1;
    var data = getJSON(BASE_URL + "/api/DramaList/List?page=" + p + "&type=0&sub=0&country=0&status=0&order=1&pageSize=20");
    var rows = (data && data.data) ? data.data : [];
    var items = [];
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i] || !rows[i].id) continue;
      items.push(mapDramaItem(rows[i]));
    }
    var total = parseInt(data.totalCount || "0", 10) || 0;
    var nextPage = (p * 20 < total) ? String(p + 1) : "";
    return { items: items, nextPage: nextPage };
  },

  search: function (query, page) {
    var rows = getJSON(BASE_URL + "/api/DramaList/Search?q=" + url.encode(query || "") + "&type=0");
    var list = Array.isArray(rows) ? rows : [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      if (!list[i] || !list[i].id) continue;
      items.push(mapDramaItem(list[i]));
    }
    return { items: items, nextPage: "" };
  },

  getDetails: function (mediaId) {
    var data = getJSON(BASE_URL + "/api/DramaList/Drama/" + url.encode(mediaId) + "?isq=false");
    var year = 0;
    if (data.releaseDate) {
      var m = String(data.releaseDate).match(/^(\d{4})/);
      if (m) year = parseInt(m[1], 10) || 0;
    }
    return {
      id: String(data.id || mediaId),
      title: String(data.title || mediaId),
      mediaType: "series",
      year: year,
      posterUrl: data.thumbnail ? String(data.thumbnail) : "",
      synopsis: String(data.description || "").trim()
    };
  },

  getEpisodes: function (mediaId, page) {
    var data = getJSON(BASE_URL + "/api/DramaList/Drama/" + url.encode(mediaId) + "?isq=false");
    var eps = Array.isArray(data.episodes) ? data.episodes : [];
    var items = [];
    for (var i = 0; i < eps.length; i++) {
      var ep = eps[i];
      if (!ep || !ep.id) continue;
      var num = parseInt(ep.number || (i + 1), 10) || (i + 1);
      items.push({
        episodeKey: String(ep.id),
        title: ep.name ? String(ep.name) : ("Episode " + num),
        seasonNum: 1,
        episodeNum: num
      });
    }
    items.reverse();
    return { items: items, nextPage: "" };
  },

  getStreams: function (mediaId, episodeKey) {
    var keyData = getJSON(ENC_DEC_BASE + "/enc-kisskh?text=" + url.encode(episodeKey) + "&type=vid");
    var streamKey = keyData && keyData.result ? String(keyData.result) : "";
    if (!streamKey) {
      throw new PluginError("PARSE_FAILED", "Failed to obtain KissKH stream key");
    }

    var epData = getJSON(BASE_URL + "/api/DramaList/Episode/" + url.encode(episodeKey) + ".png?err=false&ts=&time=&kkey=" + url.encode(streamKey));
    var videoUrl = epData && epData.Video ? String(epData.Video).trim() : "";
    if (!videoUrl) {
      throw new PluginError("NOT_FOUND", "No video URL returned by KissKH");
    }
    if (videoUrl.indexOf("//") === 0) {
      videoUrl = "https:" + videoUrl;
    }

    var subtitles = [];
    try {
      var subKeyData = getJSON(ENC_DEC_BASE + "/enc-kisskh?text=" + url.encode(episodeKey) + "&type=sub");
      var subKey = subKeyData && subKeyData.result ? String(subKeyData.result) : "";
      if (subKey) {
        var subList = getJSON(BASE_URL + "/api/Sub/" + url.encode(episodeKey) + "?kkey=" + url.encode(subKey));
        if (Array.isArray(subList)) {
          for (var i = 0; i < subList.length; i++) {
            var s = subList[i];
            if (!s || !s.src) continue;
            subtitles.push({
              url: ENC_DEC_BASE + "/dec-kisskh?url=" + url.encode(String(s.src)),
              lang: String(s.land || "en"),
              label: String(s.label || s.land || "Subtitle")
            });
          }
        }
      }
    } catch (e) {}

    var isHls = videoUrl.toLowerCase().indexOf(".m3u8") !== -1;
    return [
      {
        url: videoUrl,
        quality: 0,
        qualityLabel: "Auto",
        server: "KissKH",
        format: isHls ? "hls" : "mp4",
        audio: "Sub",
        headers: {
          Referer: BASE_URL + "/",
          Origin: BASE_URL
        },
        subtitles: subtitles
      }
    ];
  }
});
