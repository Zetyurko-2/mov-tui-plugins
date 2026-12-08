// @description KickAssAnime (kaa.lt) - Soft-sub HLS/DASH anime streaming via CatStream/VidStreaming/BirdStream

(function () {
  var BASE_URL = "https://kaa.lt";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

  var API_HEADERS = {
    "User-Agent": UA,
    "Referer": BASE_URL + "/",
    "Origin": BASE_URL,
    "Accept": "application/json"
  };

  function getJSON(targetUrl, extraHeaders, timeoutMs) {
    var headers = {};
    for (var k in API_HEADERS) {
      if (Object.prototype.hasOwnProperty.call(API_HEADERS, k)) headers[k] = API_HEADERS[k];
    }
    if (extraHeaders) {
      for (var ek in extraHeaders) {
        if (Object.prototype.hasOwnProperty.call(extraHeaders, ek)) headers[ek] = extraHeaders[ek];
      }
    }
    var resp = http.get(targetUrl, { headers: headers, timeoutMs: timeoutMs || 8000 });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("NETWORK_ERROR", "HTTP " + resp.status + " from " + targetUrl);
    }
    return resp.json();
  }

  function postJSON(targetUrl, payload, timeoutMs) {
    var headers = {
      "User-Agent": UA,
      "Referer": BASE_URL + "/",
      "Origin": BASE_URL,
      "Accept": "application/json",
      "Content-Type": "application/json"
    };
    var resp = http.post(targetUrl, {
      headers: headers,
      body: JSON.stringify(payload),
      timeoutMs: timeoutMs || 8000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("NETWORK_ERROR", "HTTP " + resp.status + " from " + targetUrl);
    }
    return resp.json();
  }

  function fixUrl(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    if (s.indexOf("//") === 0) {
      s = "https:" + s;
    }
    return s.replace(/^(https?:)\/{2,}/i, "$1//");
  }

  function parseYear(val) {
    var m = String(val || "").match(/\b(19\d{2}|20\d{2})\b/);
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }

  function posterFromObj(poster) {
    if (!poster) return "";
    if (typeof poster === "string") return fixUrl(poster);
    var key = poster.hq || poster.sm || "";
    if (!key) return "";
    return BASE_URL + "/image/poster/" + key + ".jpg";
  }

  function mapSummary(item) {
    return {
      id: String(item.slug || ""),
      title: String(item.title_en || item.title || item.slug || "Untitled"),
      mediaType: "anime",
      year: parseInt(item.year || "0", 10) || parseYear(item.start_date),
      posterUrl: posterFromObj(item.poster)
    };
  }

  function normalizeLang(raw) {
    var s = String(raw || "").toLowerCase().trim();
    if (!s) return "en";
    if (s === "id" || s === "ind" || s.indexOf("indones") !== -1) return "id";
    if (s === "en" || s === "eng" || s.indexOf("english") !== -1) return "en";
    if (s === "ms" || s === "msa" || s.indexOf("malay") !== -1) return "ms";
    if (s === "ja" || s === "jpn" || s.indexOf("japan") !== -1) return "ja";
    if (s === "th" || s === "tha" || s.indexOf("thai") !== -1) return "th";
    if (s === "vi" || s === "vie" || s.indexOf("viet") !== -1) return "vi";
    if (s === "zh" || s.indexOf("zh-") === 0 || s.indexOf("chin") !== -1) return "zh";
    if (s === "es" || s.indexOf("span") !== -1 || s.indexOf("espa") !== -1) return "es";
    if (s === "pt" || s.indexOf("portug") !== -1) return "pt";
    if (s === "fr" || s.indexOf("fran") !== -1 || s.indexOf("fren") !== -1) return "fr";
    if (s === "de" || s.indexOf("deut") !== -1 || s.indexOf("germ") !== -1) return "de";
    if (s === "ar" || s.indexOf("arab") !== -1) return "ar";
    return s.slice(0, 2);
  }

  function subPriority(sub) {
    if (sub.lang === "id") return 0;
    if (sub.lang === "en") return 1;
    if (sub.lang === "ms") return 2;
    return 10;
  }

  function unwrapAstro(val) {
    if (Array.isArray(val)) {
      if (val.length === 2 && val[0] === 0) {
        return unwrapAstro(val[1]);
      }
      if (val.length === 2 && val[0] === 1 && Array.isArray(val[1])) {
        var outArr = [];
        for (var i = 0; i < val[1].length; i++) {
          outArr.push(unwrapAstro(val[1][i]));
        }
        return outArr;
      }
      var mapped = [];
      for (var j = 0; j < val.length; j++) {
        mapped.push(unwrapAstro(val[j]));
      }
      return mapped;
    }
    if (val && typeof val === "object") {
      var obj = {};
      for (var k in val) {
        if (Object.prototype.hasOwnProperty.call(val, k)) {
          obj[k] = unwrapAstro(val[k]);
        }
      }
      return obj;
    }
    return val;
  }

  function parsePlayerProps(htmlBody) {
    var doc = html.parse(htmlBody);
    var islands = doc.select("[props]");
    var chosen = "";
    islands.each(function (el) {
      if (chosen) return;
      var p = el.attr("props");
      if (p && p.indexOf("manifest") !== -1) {
        chosen = p;
      }
    });
    if (!chosen) return null;
    try {
      return unwrapAstro(JSON.parse(chosen));
    } catch (_e) {
      return null;
    }
  }

  plugin.register({
    apiVersion: 1,
    id: "kickassanime",
    name: "KickAssAnime",
    version: "1.0.0",
    lang: "en",
    categories: ["anime"],
    capabilities: {
      home: true
    },

    getHome: function (page) {
      var p = parseInt(page || "1", 10);
      if (isNaN(p) || p < 1) p = 1;
      var data = getJSON(BASE_URL + "/api/show/popular?page=" + p);
      var rows = Array.isArray(data && data.result) ? data.result : [];
      var items = [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].slug) {
          items.push(mapSummary(rows[i]));
        }
      }
      var next = (data && data.page_count && p < data.page_count) ? String(p + 1) : "";
      return { items: items, nextPage: next };
    },

    search: function (query, _page) {
      var q = String(query || "").trim();
      if (!q) return { items: [], nextPage: "" };
      var rows = postJSON(BASE_URL + "/api/search", { query: q });
      if (!Array.isArray(rows)) rows = [];
      var items = [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].slug) {
          items.push(mapSummary(rows[i]));
        }
      }
      return { items: items, nextPage: "" };
    },

    getDetails: function (mediaId) {
      var slug = String(mediaId || "").trim();
      if (!slug) throw new PluginError("NOT_FOUND", "Missing mediaId");
      var d = getJSON(BASE_URL + "/api/show/" + url.encode(slug));
      return {
        id: slug,
        title: String(d.title_en || d.title || slug),
        mediaType: "anime",
        year: parseInt(d.year || "0", 10) || parseYear(d.start_date),
        posterUrl: posterFromObj(d.poster),
        synopsis: String(d.synopsis || "").trim(),
        genres: Array.isArray(d.genres) ? d.genres : []
      };
    },

    getEpisodes: function (mediaId, page) {
      var slug = String(mediaId || "").trim();
      var p = parseInt(page || "1", 10);
      if (isNaN(p) || p < 1) p = 1;

      var data = null;
      try {
        data = getJSON(BASE_URL + "/api/show/" + url.encode(slug) + "/episodes?page=" + p + "&lang=ja-JP");
      } catch (_e1) {}

      if ((!data || !Array.isArray(data.result) || data.result.length === 0) && p === 1) {
        try {
          data = getJSON(BASE_URL + "/api/show/" + url.encode(slug) + "/episodes?ep=1&lang=ja-JP");
        } catch (_e2) {}
      }

      if ((!data || !Array.isArray(data.result) || data.result.length === 0) && p === 1) {
        try {
          var show = getJSON(BASE_URL + "/api/show/" + url.encode(slug));
          var locales = Array.isArray(show && show.locales) ? show.locales : [];
          for (var li = 0; li < locales.length; li++) {
            var loc = String(locales[li] || "").trim();
            if (!loc || loc === "ja-JP") continue;
            try {
              var alt = getJSON(BASE_URL + "/api/show/" + url.encode(slug) + "/episodes?page=1&lang=" + url.encode(loc));
              if (alt && Array.isArray(alt.result) && alt.result.length > 0) {
                data = alt;
                break;
              }
            } catch (_e3) {}
          }
        } catch (_e4) {}
      }

      var rows = Array.isArray(data && data.result) ? data.result : [];
      var items = [];
      for (var i = 0; i < rows.length; i++) {
        var ep = rows[i];
        if (!ep || !ep.slug) continue;
        var epStr = String(ep.episode_string || ep.episode_number || (i + 1));
        var epNum = parseInt(ep.episode_number || epStr, 10) || (i + 1);
        items.push({
          episodeKey: "ep-" + epStr + "-" + String(ep.slug),
          title: String(ep.title || ("Episode " + epStr)),
          seasonNum: 1,
          episodeNum: epNum
        });
      }
      var next = (data && Array.isArray(data.pages) && p < data.pages.length) ? String(p + 1) : "";
      return { items: items, nextPage: next };
    },

    getStreams: function (mediaId, episodeKey) {
      var slug = String(mediaId || "").trim();
      var epKey = String(episodeKey || "").trim();
      if (!slug || !epKey) {
        throw new PluginError("NOT_FOUND", "Missing KickAssAnime mediaId or episodeKey");
      }

      var epData = getJSON(BASE_URL + "/api/show/" + url.encode(slug) + "/episode/" + url.encode(epKey));
      var servers = Array.isArray(epData && epData.servers) ? epData.servers : [];
      if (servers.length === 0) {
        throw new PluginError("NOT_FOUND", "No KickAssAnime servers found for " + epKey);
      }

      var out = [];
      var seenUrls = {};
      var limit = Math.min(servers.length, 3);
      for (var i = 0; i < limit; i++) {
        var srv = servers[i];
        if (!srv || !srv.src) continue;
        try {
          var playerUrl = fixUrl(srv.src);
          var pResp = http.get(playerUrl, {
            headers: { "User-Agent": UA, "Referer": BASE_URL + "/" },
            timeoutMs: 6000
          });
          if (pResp.status < 200 || pResp.status >= 300 || !pResp.body) continue;

          var props = parsePlayerProps(pResp.body);
          if (!props || !props.manifest) continue;
          var manifestUrl = fixUrl(props.manifest);
          if (!manifestUrl || seenUrls[manifestUrl]) continue;
          seenUrls[manifestUrl] = true;

          var rawSubs = Array.isArray(props.subtitles) ? props.subtitles : [];
          var subs = [];
          var seenSub = {};
          for (var si = 0; si < rawSubs.length; si++) {
            var s = rawSubs[si];
            if (!s || !s.src) continue;
            var sUrl = fixUrl(s.src);
            if (!sUrl || seenSub[sUrl]) continue;
            seenSub[sUrl] = true;
            var lang = normalizeLang(s.language || s.name);
            subs.push({
              url: sUrl,
              lang: lang,
              label: String(s.name || s.language || lang)
            });
          }
          subs.sort(function (a, b) {
            return subPriority(a) - subPriority(b);
          });

          var isDash = manifestUrl.toLowerCase().indexOf(".mpd") !== -1 || playerUrl.indexOf("type=dash") !== -1;
          out.push({
            url: manifestUrl,
            quality: 0,
            qualityLabel: "Auto",
            server: String(srv.name || "KickAssAnime"),
            format: isDash ? "dash" : "hls",
            audio: "Sub",
            headers: {
              "Referer": "https://krussdomi.com/",
              "Origin": "https://krussdomi.com",
              "User-Agent": UA
            },
            subtitles: subs
          });
        } catch (_e) {}
      }

      if (out.length === 0) {
        throw new PluginError("NOT_FOUND", "No playable KickAssAnime streams resolved for " + epKey);
      }
      return out;
    }
  });
})();
