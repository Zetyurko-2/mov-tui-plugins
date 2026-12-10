// @description MyNimeKu - Indonesian hardsub anime via direct MP4 player (CLOUD/DRIVE/PROXY)

(function () {
  var BASE_URL = "https://www.mynimeku.com";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  function fetchHtml(targetUrl) {
    var resp = http.get(targetUrl, {
      headers: {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": BASE_URL + "/"
      },
      timeoutMs: 12000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "MyNimeKu HTTP " + resp.status);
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

  function extractAttr(tagHtml, attrName) {
    var re = new RegExp("(?:^|\\s)" + attrName + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i");
    var m = String(tagHtml).match(re);
    return m ? decodeEntities(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3])) : "";
  }

  plugin.register({
    apiVersion: 1,
    id: "mynimeku",
    name: "MyNimeKu (Sub Indo)",
    version: "1.0.1",
    lang: "id",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var body = fetchHtml(BASE_URL + "/");
      var doc = html.parse(body);
      var seen = {};
      var items = [];

      doc.select("a[href*='/series/']").each(function (el) {
        if (items.length >= 30) return;
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl]) return;

        var img = el.selectFirst("img");
        var poster = "";
        if (img) {
          poster = (img.attr("data-src") || img.attr("data-lazy-src") || img.attr("src") || "").trim();
          if (poster) poster = url.resolve(BASE_URL, poster);
        }

        var title = (el.attr("title") || "").trim();
        if (!title && img) title = (img.attr("alt") || "").trim();
        if (!title) title = decodeEntities(el.text().replace(/\s+/g, " ").trim());
        if (!title || title.length < 2) return;

        seen[fullUrl] = true;
        items.push({
          id: fullUrl,
          title: title,
          mediaType: "anime",
          posterUrl: poster,
          year: 0
        });
      });

      return { items: items, nextPage: "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1 || !query) return { items: [], nextPage: "" };

      var homeHtml = fetchHtml(BASE_URL + "/");
      var doc = html.parse(homeHtml);
      var formEl = doc.selectFirst("form[data-live-search-form]");
      var nonce = formEl ? (formEl.attr("data-nonce") || "") : "";
      if (!nonce) {
        var m = homeHtml.match(/<form\b[^>]*data-live-search-form[^>]*>/i);
        if (m) nonce = extractAttr(m[0], "data-nonce");
      }
      if (!nonce) {
        throw new PluginError("PARSE_ERROR", "Could not extract MyNimeKu live-search nonce");
      }

      var formBody = "action=mynimeku_live_search&nonce=" + url.encode(nonce) + "&keyword=" + url.encode(query);
      var resp = http.post(BASE_URL + "/wp-admin/admin-ajax.php", {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "Origin": BASE_URL,
          "Referer": BASE_URL + "/",
          "User-Agent": UA
        },
        body: formBody,
        timeoutMs: 12000
      });
      if (resp.status < 200 || resp.status >= 300) {
        throw new PluginError("HTTP_ERROR", "MyNimeKu search HTTP " + resp.status);
      }

      var data = JSON.parse(resp.body);
      var rawItems = (data && data.data && data.data.items) || [];
      var seen = {};
      var items = [];
      for (var i = 0; i < rawItems.length; i++) {
        var it = rawItems[i];
        if (!it || it.type === "MANGA" || typeof it.url !== "string") continue;
        if (it.url.indexOf("/series/") === -1) continue;
        if (seen[it.url]) continue;
        seen[it.url] = true;
        items.push({
          id: it.url,
          title: decodeEntities(it.title || "Unknown"),
          mediaType: "anime",
          posterUrl: it.cover || "",
          year: 0
        });
      }
      return { items: items, nextPage: "" };
    },

    getDetails: function (mediaId) {
      var targetUrl = url.resolve(BASE_URL, mediaId);
      var body = fetchHtml(targetUrl);
      var doc = html.parse(body);

      var ogTitle = doc.selectFirst("meta[property='og:title']");
      var title = ogTitle ? (ogTitle.attr("content") || "").trim() : "";
      if (!title) {
        var entryEl = doc.selectFirst(".entry-title");
        if (entryEl) title = entryEl.text().trim();
      }
      if (!title) {
        doc.select("h1").each(function (h) {
          var t = (h.text() || "").trim();
          if (!title && t && t.toLowerCase() !== "mynimeku") title = t;
        });
      }
      title = decodeEntities(title
        .replace(/\s*[-|–]\s*MyNimeku.*$/i, "")
        .replace(/^Nonton\s+Anime\s+/i, "")
        .replace(/\s+Sub(?:title)?\s+Indo(?:nesia)?$/i, "")
      );

      var ogImg = doc.selectFirst("meta[property='og:image']");
      var poster = ogImg ? (ogImg.attr("content") || "").trim() : "";

      var ogDesc = doc.selectFirst("meta[property='og:description']");
      var desc = ogDesc ? decodeEntities((ogDesc.attr("content") || "").trim()) : "";

      var genres = [];
      var seenGenre = {};
      doc.select("a[href*='/genre/']").each(function (el) {
        var g = el.text().trim();
        if (g && !seenGenre[g]) {
          seenGenre[g] = true;
          genres.push(g);
        }
      });

      return {
        id: targetUrl,
        title: title || mediaId,
        mediaType: "anime",
        posterUrl: poster,
        year: 0,
        synopsis: desc,
        genres: genres
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };

      var targetUrl = url.resolve(BASE_URL, mediaId);
      var body = fetchHtml(targetUrl);
      var doc = html.parse(body);
      var episodes = [];
      var seen = {};

      doc.select("a.komik-series-chapter-item").each(function (el) {
        var rawHref = (el.attr("href") || "").trim();
        var epNum = parseFloat(el.attr("data-episode-number") || "");
        if (!rawHref || isNaN(epNum)) return;
        var epUrl = url.resolve(targetUrl, rawHref);
        if (seen[epUrl]) return;
        seen[epUrl] = true;

        var titleEl = el.selectFirst(".komik-series-chapter-item__title");
        var title = titleEl ? decodeEntities(titleEl.text().trim()) : ("Episode " + epNum);
        episodes.push({
          episodeKey: epUrl,
          seasonNum: 1,
          episodeNum: Math.floor(epNum),
          title: title || ("Episode " + epNum),
          _sortNum: epNum
        });
      });

      episodes.sort(function (a, b) { return a._sortNum - b._sortNum; });
      for (var j = 0; j < episodes.length; j++) {
        delete episodes[j]._sortNum;
      }
      return { items: episodes, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var epUrl = url.resolve(BASE_URL, episodeKey);
      var body = fetchHtml(epUrl);
      var doc = html.parse(body);
      var streams = [];
      var seen = {};

      doc.select("button.mynimeku-episode-server-btn").each(function (btn) {
        var rawPlayer = (btn.attr("data-player-url") || "").trim();
        if (!rawPlayer) return;
        var playerUrl = url.resolve(epUrl, rawPlayer);
        if (seen[playerUrl]) return;
        seen[playerUrl] = true;

        var host = (btn.attr("data-player-host") || "MyNimeKu").trim();
        var m = host.match(/(\d+)P\b/i);
        var res = m ? (parseInt(m[1], 10) || 0) : 0;

        streams.push({
          url: playerUrl,
          quality: res || 720,
          qualityLabel: res ? (res + "p") : "Auto",
          server: host,
          format: "mp4",
          hardsub: true,
          headers: {
            "Referer": BASE_URL + "/"
          }
        });
      });

      streams.sort(function (a, b) { return b.quality - a.quality; });
      return streams;
    }
  });
})();
