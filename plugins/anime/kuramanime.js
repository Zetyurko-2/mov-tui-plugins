// @description Kuramanime (kuramanime.bet) - Indonesian hardsub anime via KuramaDrive direct MP4 (360p-1080p)

(function () {
  var BASE_URL = "https://v21.kuramanime.bet";
  var AUTH_VALUE = "kJuHHkaqcBFXiGMHQf6bJw8YAyDcwGD8Ur";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  function originOf(rawUrl) {
    var m = String(rawUrl || "").match(/^(https?:\/\/[^\/]+)/i);
    return m ? m[1] : "";
  }

  function fetchHtml(targetUrl, referer) {
    var resp = http.get(targetUrl, {
      headers: {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": referer || (BASE_URL + "/")
      },
      timeoutMs: 12000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "Kuramanime HTTP " + resp.status);
    }
    var orig = originOf(resp.finalUrl);
    if (orig && orig.indexOf("kuramanime") !== -1) {
      BASE_URL = orig;
    }
    return resp;
  }

  function decodeEntities(str) {
    return String(str || "")
      .replace(/&amp;/gi, "&")
      .replace(/&#0*38;/gi, "&")
      .replace(/&#x0*26;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&#x0*27;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .trim();
  }

  function buildCookieHeader(resp) {
    var rawCookies = resp.setCookies || [];
    if (!rawCookies.length && resp.headers && resp.headers["set-cookie"]) {
      rawCookies = [resp.headers["set-cookie"]];
    }
    var pairs = [];
    for (var i = 0; i < rawCookies.length; i++) {
      var kv = String(rawCookies[i] || "").split(";")[0].trim();
      if (kv) pairs.push(kv);
    }
    return pairs.join("; ");
  }

  function randomId(len) {
    var chars = "abcdefghijklmnopqrstuvwxyz";
    var out = "";
    for (var i = 0; i < len; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function parseAnimeCards(doc) {
    var seen = {};
    var items = [];
    doc.select("a[href*='/anime/']").each(function (el) {
      if (items.length >= 30) return;
      var href = (el.attr("href") || "").trim();
      if (!href) return;
      var fullUrl = url.resolve(BASE_URL, href).split("?")[0];
      if (!/\/anime\/\d+\/[^\/]+\/?$/.test(fullUrl) || seen[fullUrl]) return;
      seen[fullUrl] = true;

      var parent = el;
      var img = el.selectFirst("img");
      var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
      if (poster) poster = url.resolve(BASE_URL, poster);

      var title = decodeEntities((img ? img.attr("alt") : "") || el.attr("title") || el.text().replace(/\s+/g, " "));
      title = title.replace(/\s+Sub\s*Indo.*$/i, "").trim();
      if (!title || title.length < 2) return;

      items.push({
        id: fullUrl,
        title: title,
        mediaType: "anime",
        posterUrl: poster,
        year: 0
      });
    });
    return items;
  }

  plugin.register({
    apiVersion: 1,
    id: "kuramanime",
    name: "Kuramanime (Hardsub ID)",
    version: "1.0.1",
    lang: "id",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var target = BASE_URL + "/quick/ongoing?order_by=updated&page=" + p;
      var doc = html.parse(fetchHtml(target).body || "");
      var items = parseAnimeCards(doc);
      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (!query) return { items: [], nextPage: "" };
      var target = BASE_URL + "/anime?search=" + url.encode(query) + "&page=" + p;
      var doc = html.parse(fetchHtml(target).body || "");
      var items = parseAnimeCards(doc);
      return { items: items, nextPage: items.length >= 10 ? String(p + 1) : "" };
    },

    getDetails: function (mediaId) {
      var targetUrl = url.resolve(BASE_URL, mediaId);
      var doc = html.parse(fetchHtml(targetUrl).body || "");

      var title = "";
      var h3 = doc.selectFirst(".anime__details__title h3, h1");
      if (h3) title = decodeEntities(h3.text().replace(/\s+/g, " "));
      if (!title) {
        var ogT = doc.selectFirst("meta[property='og:title']");
        if (ogT) title = decodeEntities(ogT.attr("content") || "");
      }

      var poster = "";
      var pEl = doc.selectFirst(".anime__details__pic");
      if (pEl) poster = (pEl.attr("data-setbg") || "").trim();
      if (!poster) {
        var ogImg = doc.selectFirst("meta[property='og:image']");
        if (ogImg) poster = (ogImg.attr("content") || "").trim();
      }
      if (poster) poster = url.resolve(BASE_URL, poster);

      var synopsis = "";
      var synEl = doc.selectFirst("#synopsisField, .anime__details__text p");
      if (synEl) synopsis = decodeEntities(synEl.text().replace(/\s+/g, " "));

      var genres = [];
      doc.select("a[href*='/properties/genre/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      var year = 0;
      var ym = (doc.selectFirst(".anime__details__widget") ? doc.selectFirst(".anime__details__widget").text() : "").match(/\b(19\d{2}|20\d{2})\b/);
      if (ym) year = parseInt(ym[1], 10) || 0;

      return {
        id: targetUrl,
        title: title || "Unknown",
        mediaType: "anime",
        year: year,
        posterUrl: poster,
        synopsis: synopsis,
        genres: genres
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };

      var targetUrl = url.resolve(BASE_URL, mediaId);
      var body = fetchHtml(targetUrl).body || "";
      var doc = html.parse(body);
      var eps = [];
      var seen = {};

      var addEpUrl = function (rawHref, label) {
        var fullUrl = url.resolve(BASE_URL, rawHref).split("?")[0];
        if (!/\/episode\/\d+/i.test(fullUrl) || seen[fullUrl]) return;
        seen[fullUrl] = true;
        var em = fullUrl.match(/\/episode\/0*(\d+)/i);
        var epNum = em ? (parseInt(em[1], 10) || 0) : 0;
        eps.push({
          episodeKey: fullUrl,
          title: decodeEntities(label || ("Episode " + epNum)).replace(/\s+/g, " "),
          seasonNum: 1,
          episodeNum: epNum
        });
      };

      var epPop = doc.selectFirst("#episodeLists");
      if (epPop) {
        var dc = epPop.attr("data-content") || "";
        if (dc) {
          var popDoc = html.parse(decodeEntities(dc));
          popDoc.select("a[href*='/episode/']").each(function (a) {
            addEpUrl(a.attr("href") || "", a.text());
          });
        }
      }

      doc.select("a[href*='/episode/']").each(function (a) {
        addEpUrl(a.attr("href") || "", a.text());
      });

      eps.sort(function (a, b) { return a.episodeNum - b.episodeNum; });
      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var epUrl = url.resolve(BASE_URL, episodeKey || mediaId);
      var epResp = fetchHtml(epUrl);
      var epHtml = epResp.body || "";
      var cookieHdr = buildCookieHeader(epResp);
      var doc = html.parse(epHtml);

      var csrfEl = doc.selectFirst("meta[name='csrf-token']");
      var csrf = csrfEl ? (csrfEl.attr("content") || "").trim() : "";
      var kkMatch = epHtml.match(/data-kk=\x22([^\x22]+)\x22/i);
      var kk = kkMatch ? kkMatch[1] : "";
      if (!csrf || !kk) return [];

      var cfgResp = http.get(BASE_URL + "/assets/js/" + kk + ".js", {
        headers: {
          "User-Agent": UA,
          "Referer": epUrl,
          "Cookie": cookieHdr
        },
        timeoutMs: 12000
      });
      var cfg = cfgResp.body || "";
      var cfgVal = function (key) {
        var m = cfg.match(new RegExp(key + "\\s*:\\s*'([^']+)'"));
        return m ? m[1] : "";
      };

      var authParam = cfgVal("MIX_AUTH_ROUTE_PARAM");
      var pageTokenKey = cfgVal("MIX_PAGE_TOKEN_KEY");
      var serverKey = cfgVal("MIX_STREAM_SERVER_KEY");
      var fuckId = cfgVal("MIX_AUTH_KEY") + ":" + cfgVal("MIX_AUTH_TOKEN");
      if (!authParam || !pageTokenKey || !serverKey) return [];

      var tokResp = http.get(BASE_URL + "/assets/" + authParam, {
        headers: {
          "User-Agent": UA,
          "X-Fuck-ID": fuckId,
          "X-Request-ID": randomId(6),
          "X-Request-Index": "0",
          "Referer": epUrl,
          "Cookie": cookieHdr
        },
        timeoutMs: 12000
      });
      var rawTok = String(tokResp.body || "").trim();
      var token = rawTok;
      if (rawTok.charAt(0) === "{") {
        try {
          var tokObj = JSON.parse(rawTok);
          token = tokObj && tokObj.token ? String(tokObj.token).trim() : "";
        } catch (_eTok) {
          token = "";
        }
      }
      if (!token) return [];

      var servers = [
        { key: "kuramadrive", label: "KuramaDrive S1" },
        { key: "kuramadrive-v2", label: "KuramaDrive S2" }
      ];
      var streams = [];
      var seen = {};
      for (var si = 0; si < servers.length; si++) {
        var srv = servers[si];
        try {
          var postUrl = epUrl + "?" + url.encode(pageTokenKey) + "=" + url.encode(token) + "&" + url.encode(serverKey) + "=" + srv.key + "&page=1";
          var postResp = http.post(postUrl, {
            headers: {
              "User-Agent": UA,
              "Accept": "text/html, */*; q=0.01",
              "Content-Type": "application/x-www-form-urlencoded",
              "X-Requested-With": "XMLHttpRequest",
              "X-CSRF-TOKEN": csrf,
              "Origin": BASE_URL,
              "Referer": epUrl,
              "Cookie": cookieHdr
            },
            body: "authorization=" + url.encode(AUTH_VALUE),
            timeoutMs: 12000
          });
          if (postResp.status < 200 || postResp.status >= 300) continue;

          var pDoc = html.parse(postResp.body || "");
          pDoc.select("video source[src], source[src]").each(function (el) {
            var rawSrc = decodeEntities(el.attr("src") || "");
            if (!rawSrc || rawSrc.indexOf("http") !== 0 || seen[rawSrc]) return;
            seen[rawSrc] = true;
            var q = parseInt(el.attr("size") || "0", 10) || 720;
            streams.push({
              url: rawSrc,
              quality: q,
              qualityLabel: q + "p",
              server: srv.label,
              format: rawSrc.indexOf(".m3u8") !== -1 ? "hls" : "mp4",
              hardsub: true,
              headers: {
                "User-Agent": UA,
                "Referer": BASE_URL + "/"
              }
            });
          });
        } catch (_eSrv) {}
      }

      streams.sort(function (a, b) { return (b.quality || 0) - (a.quality || 0); });
      return streams;
    }
  });
})();
