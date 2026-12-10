// @description Ngefilm21 (ngefilm.site) - Indonesian hardsub movies, TV series, and K-Drama via Morencius HLS

(function () {
  var BASE_URL = "https://new39.ngefilm.site";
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
      throw new PluginError("HTTP_ERROR", "Ngefilm21 HTTP " + resp.status);
    }
    var orig = originOf(resp.finalUrl);
    if (orig && orig.indexOf("ngefilm") !== -1) {
      BASE_URL = orig;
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

  function parseYear(text) {
    var m = String(text || "").match(/\b(19\d{2}|20\d{2})\b/);
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }

  function cleanTitle(raw) {
    return decodeEntities(String(raw || "")
      .replace(/\s*\(\d{4}\).*$/i, "")
      .replace(/\s+Subtitle Indonesia.*$/i, "")
      .replace(/\s+Sub\s*Indo.*$/i, "")
      .replace(/\s+/g, " ")
      .trim());
  }

  // Unpack Dean Edwards eval(function(p,a,c,k,e,d)...) script in pure ES5
  function unpackDeanEdwards(body) {
    var m = String(body || "").match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([^']*)'\.split\('\|'\)/);
    if (!m) return "";
    var p = m[1].replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\//g, "/");
    var a = parseInt(m[2], 10);
    var k = m[4].split("|");
    var chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    return p.replace(/\b[0-9a-zA-Z]+\b/g, function (tok) {
      var val = 0;
      for (var i = 0; i < tok.length; i++) {
        var idx = chars.indexOf(tok.charAt(i));
        if (idx === -1) return tok;
        val = val * a + idx;
      }
      return (val < k.length && k[val]) ? k[val] : tok;
    });
  }

  function parseCards(doc) {
    var seen = {};
    var items = [];
    doc.select("article").each(function (art) {
      if (items.length >= 30) return;
      var a = art.selectFirst("h2.entry-title a, .gmr-watch-movie a, a[href]");
      if (!a) return;
      var href = (a.attr("href") || "").trim();
      if (!href) return;
      var fullUrl = url.resolve(BASE_URL, href);
      if (seen[fullUrl] || /\/(?:genre|category|year|country|tag|page)\//i.test(fullUrl)) return;
      seen[fullUrl] = true;

      var img = art.selectFirst("img");
      var poster = img ? (img.attr("data-src") || img.attr("data-lazy-src") || img.attr("src") || "").trim() : "";
      if (poster) poster = url.resolve(BASE_URL, poster);

      var titleEl = art.selectFirst("h2.entry-title a, .entry-title");
      var rawT = titleEl ? titleEl.text() : ((img ? img.attr("alt") : "") || a.attr("title") || a.text());
      var title = cleanTitle(rawT);
      if (!title || title.length < 2) return;

      var isSeries = fullUrl.indexOf("/tv/") !== -1;
      items.push({
        id: fullUrl,
        title: title,
        mediaType: isSeries ? "series" : "movie",
        posterUrl: poster,
        year: parseYear(rawT + " " + fullUrl)
      });
    });
    return items;
  }

  plugin.register({
    apiVersion: 1,
    id: "ngefilm21",
    name: "Ngefilm21 (Hardsub ID)",
    version: "1.0.0",
    lang: "id",
    categories: ["movie", "series", "drama"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var target = p <= 1 ? (BASE_URL + "/") : (BASE_URL + "/page/" + p + "/");
      var doc = html.parse(fetchHtml(target));
      var items = parseCards(doc);
      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (!query) return { items: [], nextPage: "" };
      var q = url.encode(query);
      var target = p <= 1
        ? (BASE_URL + "/?s=" + q + "&post_type%5B%5D=post&post_type%5B%5D=tv")
        : (BASE_URL + "/page/" + p + "/?s=" + q + "&post_type%5B%5D=post&post_type%5B%5D=tv");
      var doc = html.parse(fetchHtml(target));
      var items = parseCards(doc);
      return { items: items, nextPage: items.length >= 10 ? String(p + 1) : "" };
    },

    getDetails: function (mediaId) {
      var targetUrl = url.resolve(BASE_URL, mediaId);
      var doc = html.parse(fetchHtml(targetUrl));

      var title = "";
      var h1 = doc.selectFirst("h1.entry-title, h1");
      if (h1) title = cleanTitle(h1.text());
      if (!title) {
        var ogT = doc.selectFirst("meta[property='og:title']");
        if (ogT) title = cleanTitle(ogT.attr("content") || "");
      }

      var poster = "";
      var ogImg = doc.selectFirst("meta[property='og:image']");
      if (ogImg) poster = (ogImg.attr("content") || "").trim();
      if (!poster) {
        var img = doc.selectFirst(".gmr-movie-data img, .post-thumbnail img");
        if (img) poster = (img.attr("data-src") || img.attr("src") || "").trim();
      }
      if (poster) poster = url.resolve(BASE_URL, poster);

      var synopsis = "";
      var synEl = doc.selectFirst(".entry-content p");
      if (synEl) synopsis = decodeEntities(synEl.text().replace(/\s+/g, " "));

      var genres = [];
      doc.select(".gmr-movie-genre a, a[href*='/genre/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      var isSeries = targetUrl.indexOf("/tv/") !== -1;
      return {
        id: targetUrl,
        title: title || "Unknown",
        mediaType: isSeries ? "series" : "movie",
        year: parseYear(title + " " + targetUrl),
        posterUrl: poster,
        synopsis: synopsis,
        genres: genres
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };

      var targetUrl = url.resolve(BASE_URL, mediaId);
      if (targetUrl.indexOf("/tv/") === -1) {
        return {
          items: [{
            episodeKey: targetUrl,
            title: "Full Movie",
            seasonNum: 1,
            episodeNum: 1
          }],
          nextPage: ""
        };
      }

      var doc = html.parse(fetchHtml(targetUrl));
      var eps = [];
      var seen = {};
      doc.select("a[href*='/eps/']").each(function (el) {
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl]) return;
        seen[fullUrl] = true;

        var label = decodeEntities(el.text().replace(/\s+/g, " "));
        var sm = (label + " " + fullUrl).match(/season[- ]?(\d+)/i);
        var em = (label + " " + fullUrl).match(/episode[- ]?(\d+)/i);
        var sNum = sm ? (parseInt(sm[1], 10) || 1) : 1;
        var eNum = em ? (parseInt(em[1], 10) || (eps.length + 1)) : (eps.length + 1);
        eps.push({
          episodeKey: fullUrl,
          title: label || ("Episode " + eNum),
          seasonNum: sNum,
          episodeNum: eNum
        });
      });

      eps.sort(function (a, b) {
        if (a.seasonNum !== b.seasonNum) return a.seasonNum - b.seasonNum;
        return a.episodeNum - b.episodeNum;
      });
      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var epUrl = url.resolve(BASE_URL, episodeKey || mediaId).split("?")[0];
      var baseHtml = fetchHtml(epUrl);

      var iframes = [];
      var seenIfr = {};
      var collectIframes = function (htmlText) {
        var doc = html.parse(htmlText);
        doc.select("iframe").each(function (el) {
          var src = (el.attr("data-litespeed-src") || el.attr("data-src") || el.attr("src") || "").trim();
          if (!src || src.indexOf("http") !== 0) return;
          if (/youtube|googletagmanager|google|facebook|twitter/i.test(src)) return;
          if (!seenIfr[src]) {
            seenIfr[src] = true;
            iframes.push(src);
          }
        });
      };

      collectIframes(baseHtml);
      var playerLinks = [];
      var pRe = /href=[\x22\x27]([^\x22\x27]*\?player=\d+[^\x22\x27]*)[\x22\x27]/gi;
      var pm;
      while ((pm = pRe.exec(baseHtml)) !== null) {
        var pu = url.resolve(epUrl, decodeEntities(pm[1]));
        if (playerLinks.indexOf(pu) === -1 && pu.indexOf("player=1") === -1) {
          playerLinks.push(pu);
        }
      }
      for (var pi = 0; pi < Math.min(4, playerLinks.length); pi++) {
        try {
          collectIframes(fetchHtml(playerLinks[pi], epUrl));
        } catch (_e) {}
      }

      // Prioritize packed HLS hosts (morencius)
      iframes.sort(function (a, b) {
        var sa = a.indexOf("morencius") !== -1 ? 10 : 0;
        var sb = b.indexOf("morencius") !== -1 ? 10 : 0;
        return sb - sa;
      });

      var streams = [];
      var seenStream = {};
      for (var ii = 0; ii < iframes.length; ii++) {
        var ifr = iframes[ii];
        if (ifr.indexOf("morencius") === -1 && ifr.indexOf("/e/") === -1 && ifr.indexOf("/embed/") === -1) {
          continue;
        }
        try {
          var eResp = http.get(ifr, {
            headers: { "User-Agent": UA, "Referer": BASE_URL + "/" },
            timeoutMs: 12000
          });
          if (eResp.status < 200 || eResp.status >= 300) continue;
          var eBody = eResp.body || "";
          var unpacked = unpackDeanEdwards(eBody) || eBody;
          var embedOrigin = originOf(eResp.finalUrl || ifr);

          var hlsRe = /(https?:\/\/[^\x22\x27\s<>\\]+\.m3u8[^\x22\x27\s<>\\]*)/gi;
          var hm;
          while ((hm = hlsRe.exec(unpacked)) !== null) {
            var m3u8Url = hm[1].replace(/\\\//g, "/");
            if (seenStream[m3u8Url]) continue;
            seenStream[m3u8Url] = true;
            streams.push({
              url: m3u8Url,
              quality: 1080,
              qualityLabel: "1080p",
              server: "Ngefilm21 " + (originOf(ifr).replace(/^https?:\/\//, "") || "HLS"),
              format: "hls",
              hardsub: true,
              headers: {
                "User-Agent": UA,
                "Referer": embedOrigin + "/"
              }
            });
          }

          var h4 = unpacked.match(/\x22hls4\x22\s*:\s*\x22([^\x22]+)\x22/i);
          if (h4 && h4[1]) {
            var h4Url = url.resolve(embedOrigin + "/", h4[1].replace(/\\\//g, "/"));
            if (!seenStream[h4Url]) {
              seenStream[h4Url] = true;
              streams.push({
                url: h4Url,
                quality: 720,
                qualityLabel: "720p",
                server: "Ngefilm21 Mirror HLS",
                format: "hls",
                hardsub: true,
                headers: {
                  "User-Agent": UA,
                  "Referer": embedOrigin + "/"
                }
              });
            }
          }
        } catch (_e2) {}
      }

      return streams;
    }
  });
})();
