// @description AnimeIndo (anime-indo.lol) - Indonesian hardsub anime archive via HLS/MP4 CDN

(function () {
  var BASE_URL = "https://anime-indo.lol";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
      throw new PluginError("HTTP_ERROR", "AnimeIndo HTTP " + resp.status);
    }
    return resp.body || "";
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

  function cleanTitle(raw) {
    return decodeEntities(String(raw || "")
      .replace(/\s+Episode\s+\d+.*$/i, "")
      .replace(/\s+Subtitle Indonesia.*$/i, "")
      .replace(/\s+Sub\s*Indo.*$/i, "")
      .replace(/\s+/g, " ")
      .trim());
  }

  plugin.register({
    apiVersion: 1,
    id: "animeindo",
    name: "AnimeIndo (Hardsub ID)",
    version: "1.0.1",
    lang: "id",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var target = p <= 1 ? (BASE_URL + "/") : (BASE_URL + "/page/" + p + "/");
      var doc = html.parse(fetchHtml(target));
      var seen = {};
      var items = [];

      doc.select(".list-anime a[href], a[href*='/anime/']").each(function (el) {
        if (items.length >= 30) return;
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (fullUrl.indexOf("/anime/") === -1 || seen[fullUrl]) return;
        seen[fullUrl] = true;

        var img = el.selectFirst("img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        if (poster) poster = url.resolve(BASE_URL, poster);
        var title = cleanTitle(el.attr("title") || (img ? img.attr("alt") : "") || el.text());
        if (!title || title.length < 2) return;

        items.push({
          id: fullUrl,
          title: title,
          mediaType: "anime",
          posterUrl: poster,
          year: 0
        });
      });

      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1 || !query) return { items: [], nextPage: "" };
      var body = "";
      try {
        body = fetchHtml(BASE_URL + "/search/" + url.encode(query) + "/");
      } catch (_e) {
        body = fetchHtml(BASE_URL + "/?s=" + url.encode(query));
      }
      var doc = html.parse(body);
      var seen = {};
      var items = [];

      var addResult = function (el, posterFallback) {
        if (items.length >= 30) return;
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl]) return;

        var img = el.selectFirst("img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : (posterFallback || "");
        if (poster) poster = url.resolve(BASE_URL, poster);
        var title = cleanTitle(el.attr("title") || (img ? img.attr("alt") : "") || el.text());
        if (!title || title.length < 2) return;

        seen[fullUrl] = true;
        items.push({
          id: fullUrl,
          title: title,
          mediaType: "anime",
          posterUrl: poster,
          year: 0
        });
      };

      doc.select("table.otable tr").each(function (tr) {
        var img = tr.selectFirst(".vithumb img, img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        var a = tr.selectFirst(".videsc a[href*='/anime/']") || tr.selectFirst("a[href*='/anime/']");
        if (a) addResult(a, poster);
      });
      if (items.length === 0) {
        doc.select(".videsc a[href*='/anime/'], .menu a[href*='/anime/'], a[href*='/anime/']").each(function (el) {
          addResult(el, "");
        });
      }

      return { items: items, nextPage: "" };
    },

    getDetails: function (mediaId) {
      var targetUrl = url.resolve(BASE_URL, mediaId);
      var doc = html.parse(fetchHtml(targetUrl));

      var title = "";
      var h1 = doc.selectFirst(".detail h2, h1");
      if (h1) title = cleanTitle(h1.text());
      if (!title) {
        var ogT = doc.selectFirst("meta[property='og:title']");
        if (ogT) title = cleanTitle(ogT.attr("content") || "");
      }

      var poster = "";
      var img = doc.selectFirst(".detail img, meta[property='og:image']");
      if (img) poster = (img.attr("content") || img.attr("data-src") || img.attr("src") || "").trim();
      if (poster) poster = url.resolve(BASE_URL, poster);

      var synopsis = "";
      var synEl = doc.selectFirst(".detail p");
      if (synEl) synopsis = decodeEntities(synEl.text().replace(/\s+/g, " "));

      var genres = [];
      doc.select(".detail li a, a[href*='/genres/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      return {
        id: targetUrl,
        title: title || "Unknown",
        mediaType: "anime",
        year: 0,
        posterUrl: poster,
        synopsis: synopsis,
        genres: genres
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };

      var targetUrl = url.resolve(BASE_URL, mediaId);
      var doc = html.parse(fetchHtml(targetUrl));
      var eps = [];
      var seen = {};

      doc.select(".ep a[href], a[href*='episode-']").each(function (el) {
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl] || fullUrl === targetUrl) return;
        seen[fullUrl] = true;

        var label = decodeEntities(el.text().replace(/\s+/g, " "));
        var em = (label + " " + fullUrl).match(/episode[- ]+0*(\d+)/i) || label.match(/(\d+)/);
        var epNum = em ? (parseInt(em[1], 10) || 0) : 0;
        eps.push({
          episodeKey: fullUrl,
          title: label ? ("Episode " + label) : ("Episode " + epNum),
          seasonNum: 1,
          episodeNum: epNum
        });
      });

      eps.sort(function (a, b) {
        return (a.episodeNum || 99999) - (b.episodeNum || 99999);
      });
      for (var i = 0; i < eps.length; i++) {
        if (!eps[i].episodeNum) eps[i].episodeNum = i + 1;
      }
      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var epUrl = url.resolve(BASE_URL, episodeKey || mediaId);
      var doc = html.parse(fetchHtml(epUrl));

      var streams = [];
      var seen = {};
      doc.select("[data-video]").each(function (el) {
        var playerUrl = decodeEntities(el.attr("data-video") || "");
        if (!playerUrl || playerUrl.indexOf("http") !== 0) return;
        var srvName = decodeEntities(el.text()) || "AnimeIndo";
        var originOf = function (rawUrl) {
          var m = String(rawUrl || "").match(/^(https?:\/\/[^\/]+)/i);
          return m ? (m[1] + "/") : rawUrl;
        };
        var inferQuality = function (streamUrl) {
          if (streamUrl.indexOf("itag=22") !== -1 || /HD\b/i.test(srvName)) return 720;
          if (streamUrl.indexOf(".m3u8") !== -1) return 0;
          return 480;
        };
        var pushStream = function (rawSrc, refUrl) {
          var src = decodeEntities(rawSrc);
          if (!src || src.indexOf("http") !== 0 || seen[src]) return;
          seen[src] = true;
          var q = inferQuality(src);
          streams.push({
            url: src,
            quality: q,
            qualityLabel: q > 0 ? (q + "p") : "Auto",
            server: "AnimeIndo " + srvName,
            format: src.indexOf(".m3u8") !== -1 ? "hls" : "mp4",
            hardsub: true,
            headers: {
              "User-Agent": UA,
              "Referer": refUrl
            }
          });
        };
        try {
          var pBody = fetchHtml(playerUrl, epUrl);
          var pDoc = html.parse(pBody);
          var refForStream = playerUrl.indexOf("mp4upload.com") !== -1
            ? "https://www.mp4upload.com/"
            : originOf(playerUrl);
          pDoc.select("video source[src], source[src]").each(function (sEl) {
            pushStream(sEl.attr("src") || "", refForStream);
          });
          var srcRe = /(?:src|[\x22\x27]?file[\x22\x27]?)\s*:\s*[\x22\x27](https?:\/\/[^\x22\x27]+\.(?:mp4|m3u8)[^\x22\x27]*)[\x22\x27]/gi;
          var sm;
          while ((sm = srcRe.exec(pBody)) !== null) {
            pushStream(sm[1], refForStream);
          }
        } catch (_e) {}
      });

      streams.sort(function (a, b) { return (b.quality || 0) - (a.quality || 0); });
      return streams;
    }
  });
})();
