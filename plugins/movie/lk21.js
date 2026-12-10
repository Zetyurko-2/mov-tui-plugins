// @description LK21 & NontonDrama (lk21.de) - Indonesian hardsub movies, TV series, and Asian dramas via playcdn.de HLS

(function () {
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  var MOVIE_ENTRY = "https://www.lk21.de/";
  var SERIES_ENTRY = "https://dramamu.lk21.de/";
  var cachedMovieBase = "";
  var cachedSeriesBase = "";

  function originOf(rawUrl) {
    var m = String(rawUrl || "").match(/^(https?:\/\/[^\/]+)/i);
    return m ? m[1] : "";
  }

  function fetchRaw(targetUrl, referer) {
    var resp = http.get(targetUrl, {
      headers: {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": referer || (MOVIE_ENTRY)
      },
      timeoutMs: 12000
    });
    return resp;
  }

  function resolveMovieBase() {
    if (cachedMovieBase) return cachedMovieBase;
    try {
      var r = fetchRaw(MOVIE_ENTRY, MOVIE_ENTRY);
      var orig = originOf(r.finalUrl);
      if (orig && orig.indexOf("lk21.de") === -1) {
        cachedMovieBase = orig;
        return cachedMovieBase;
      }
    } catch (_e) {}
    cachedMovieBase = "https://tv13.lk21official.cc";
    return cachedMovieBase;
  }

  function resolveSeriesBase() {
    if (cachedSeriesBase) return cachedSeriesBase;
    try {
      var r = fetchRaw(SERIES_ENTRY, MOVIE_ENTRY);
      var orig = originOf(r.finalUrl);
      if (orig && orig.indexOf("lk21.de") === -1) {
        cachedSeriesBase = orig;
        return cachedSeriesBase;
      }
    } catch (_e) {}
    cachedSeriesBase = "https://tv1.nontondrama.vip";
    return cachedSeriesBase;
  }

  function fetchHtml(targetUrl, referer) {
    var resp = fetchRaw(targetUrl, referer);
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "LK21 HTTP " + resp.status);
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

  function extractSlug(raw) {
    var s = String(raw || "").trim();
    s = s.replace(/^https?:\/\/[^\/]+/i, "");
    s = s.split("?")[0].split("#")[0];
    s = s.replace(/^\/+|\/+$/g, "");
    return s;
  }

  function parseYear(text) {
    var m = String(text || "").match(/\b(19\d{2}|20\d{2})\b/);
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }

  function cleanTitle(raw) {
    return decodeEntities(String(raw || "")
      .replace(/\s*\(\d{4}\)\s*-\s*Series\s*$/i, "")
      .replace(/\s*\(\d{4}\)\s*$/i, "")
      .replace(/\s*Sub(?:title)?\s+Indo(?:nesia)?.*$/i, "")
      .replace(/\s+/g, " ")
      .trim());
  }

  function encodeId(isSeries, slug) {
    return (isSeries ? "series:" : "movie:") + slug;
  }

  function decodeId(mediaId) {
    var s = String(mediaId || "");
    if (s.indexOf("series:") === 0) return { isSeries: true, slug: extractSlug(s.slice(7)) };
    if (s.indexOf("movie:") === 0) return { isSeries: false, slug: extractSlug(s.slice(6)) };
    if (s.indexOf("ep:") === 0) return { isSeries: true, slug: extractSlug(s.slice(3)) };
    var isSer = s.indexOf("nontondrama") !== -1;
    return { isSeries: isSer, slug: extractSlug(s) };
  }

  function targetPageUrl(info) {
    var base = info.isSeries ? resolveSeriesBase() : resolveMovieBase();
    return base + "/" + info.slug;
  }

  plugin.register({
    apiVersion: 1,
    id: "lk21",
    name: "LK21 (Hardsub ID)",
    version: "1.0.0",
    lang: "id",
    categories: ["movie", "series", "drama"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var base = resolveMovieBase();
      var target = p <= 1 ? (base + "/latest") : (base + "/latest/page/" + p + "/");
      var body = fetchHtml(target, base + "/").body || "";
      var doc = html.parse(body);
      var seen = {};
      var items = [];

      doc.select("article").each(function (art) {
        if (items.length >= 30) return;
        var a = art.selectFirst("a[href]");
        if (!a) return;
        var href = (a.attr("href") || "").trim();
        if (!href) return;
        if (href.indexOf("nontondrama") !== -1) {
          var sm = href.match(/[?&]page=([^&]+)/i);
          var sSlug = sm ? extractSlug(sm[1]) : extractSlug(href);
          if (!sSlug || seen["s:" + sSlug]) return;
          seen["s:" + sSlug] = true;
          var imgS = art.selectFirst("img");
          var pS = imgS ? (imgS.attr("data-src") || imgS.attr("src") || "").trim() : "";
          var tS = cleanTitle((imgS ? imgS.attr("alt") : "") || a.attr("title") || a.text());
          if (!tS) return;
          items.push({
            id: encodeId(true, sSlug),
            title: tS,
            mediaType: "series",
            posterUrl: pS ? url.resolve(base, pS) : "",
            year: parseYear(href + " " + tS)
          });
          return;
        }
        var slug = extractSlug(href);
        if (!slug || slug.indexOf("/") !== -1 || seen["m:" + slug]) return;
        seen["m:" + slug] = true;

        var img = art.selectFirst("img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        if (poster) poster = url.resolve(base, poster);
        var titleEl = art.selectFirst(".poster-title, h3, h2");
        var rawT = titleEl ? titleEl.text() : ((img ? img.attr("alt") : "") || a.attr("title") || a.text());
        var title = cleanTitle(rawT);
        if (!title || title.length < 2) return;

        items.push({
          id: encodeId(false, slug),
          title: title,
          mediaType: "movie",
          posterUrl: poster,
          year: parseYear(rawT + " " + slug)
        });
      });

      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (!query) return { items: [], nextPage: "" };
      var base = resolveMovieBase();
      var searchUrl = "https://gudangvape.com/search.php?s=" + url.encode(query) + "&page=" + p;
      var resp = fetchHtml(searchUrl, base + "/");
      var data = resp.json();
      var rows = (data && data.data) || [];
      var seen = {};
      var items = [];

      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (!row || !row.slug) continue;
        var isSer = String(row.type || "").toLowerCase() === "series";
        var slug = extractSlug(row.slug);
        var id = encodeId(isSer, slug);
        if (!slug || seen[id]) continue;
        seen[id] = true;

        var poster = String(row.poster || "").trim();
        if (poster && poster.indexOf("http") !== 0) {
          poster = "https://poster.assetsy.de/wp-content/uploads/" + poster.replace(/^\/+/, "");
        }
        items.push({
          id: id,
          title: cleanTitle(row.title || slug),
          mediaType: isSer ? "series" : "movie",
          posterUrl: poster,
          year: parseInt(row.year || "0", 10) || parseYear(row.title)
        });
      }

      var totalPages = parseInt((data && data.totalPages) || "1", 10) || 1;
      return { items: items, nextPage: p < totalPages ? String(p + 1) : "" };
    },

    getDetails: function (mediaId) {
      var info = decodeId(mediaId);
      var base = info.isSeries ? resolveSeriesBase() : resolveMovieBase();
      var targetUrl = targetPageUrl(info);
      var resp = fetchHtml(targetUrl, base + "/");
      var body = resp.body || "";
      var doc = html.parse(body);

      var title = "";
      var h1 = doc.selectFirst("h1, .movie-info h1");
      if (h1) title = cleanTitle(h1.text());
      if (!title) {
        var ogT = doc.selectFirst("meta[property='og:title']");
        if (ogT) title = cleanTitle((ogT.attr("content") || "").replace(/\s*-\s*LK21.*$/i, ""));
      }

      var poster = "";
      var ogImg = doc.selectFirst("meta[property='og:image']");
      if (ogImg) poster = (ogImg.attr("content") || "").trim();
      if (!poster) {
        var pImg = doc.selectFirst(".detail img, picture img");
        if (pImg) poster = (pImg.attr("data-src") || pImg.attr("src") || "").trim();
      }
      if (poster) poster = url.resolve(base, poster);

      var synopsis = "";
      var synEl = doc.selectFirst(".synopsis, blockquote");
      if (synEl) synopsis = decodeEntities(synEl.text().replace(/\s+/g, " "));
      if (!synopsis) {
        var ogD = doc.selectFirst("meta[property='og:description']");
        if (ogD) synopsis = decodeEntities(ogD.attr("content") || "");
      }

      var genres = [];
      doc.select("a[href*='/genre/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      return {
        id: encodeId(info.isSeries, info.slug),
        title: title || info.slug,
        mediaType: info.isSeries ? "series" : "movie",
        year: parseYear(title + " " + info.slug),
        posterUrl: poster,
        synopsis: synopsis,
        genres: genres
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };

      var info = decodeId(mediaId);
      if (!info.isSeries) {
        return {
          items: [{
            episodeKey: encodeId(false, info.slug),
            title: "Full Movie",
            seasonNum: 1,
            episodeNum: 1
          }],
          nextPage: ""
        };
      }

      var base = resolveSeriesBase();
      var targetUrl = targetPageUrl(info);
      var body = fetchHtml(targetUrl, base + "/").body || "";
      var doc = html.parse(body);
      var eps = [];
      var seen = {};

      var sdEl = doc.selectFirst("script#season-data");
      if (sdEl) {
        try {
          var sd = JSON.parse(sdEl.text() || "{}");
          var sKeys = Object.keys(sd);
          for (var si = 0; si < sKeys.length; si++) {
            var arr = sd[sKeys[si]] || [];
            for (var ei = 0; ei < arr.length; ei++) {
              var ep = arr[ei];
              if (!ep || !ep.slug) continue;
              var epSlug = extractSlug(ep.slug);
              var epKey = "ep:" + epSlug;
              if (seen[epKey]) continue;
              seen[epKey] = true;
              var sNum = parseInt(ep.s || sKeys[si] || "1", 10) || 1;
              var eNum = parseInt(ep.episode_no || "0", 10) || (ei + 1);
              eps.push({
                episodeKey: epKey,
                title: cleanTitle(ep.title || ("S" + sNum + "E" + eNum)),
                seasonNum: sNum,
                episodeNum: eNum
              });
            }
          }
        } catch (_e) {}
      }

      if (eps.length === 0) {
        doc.select("a[href*='episode']").each(function (el) {
          var href = (el.attr("href") || "").trim();
          var epSlug = extractSlug(href);
          if (!epSlug) return;
          var epKey = "ep:" + epSlug;
          if (seen[epKey]) return;
          seen[epKey] = true;
          var sm = epSlug.match(/season-(\d+)/i);
          var em = epSlug.match(/episode-(\d+)/i);
          var sNum = sm ? (parseInt(sm[1], 10) || 1) : 1;
          var eNum = em ? (parseInt(em[1], 10) || (eps.length + 1)) : (eps.length + 1);
          eps.push({
            episodeKey: epKey,
            title: decodeEntities(el.text()) || ("S" + sNum + "E" + eNum),
            seasonNum: sNum,
            episodeNum: eNum
          });
        });
      }

      eps.sort(function (a, b) {
        if ((a.seasonNum || 1) !== (b.seasonNum || 1)) {
          return (a.seasonNum || 1) - (b.seasonNum || 1);
        }
        return (a.episodeNum || 0) - (b.episodeNum || 0);
      });

      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var info = decodeId(episodeKey || mediaId);
      var base = info.isSeries ? resolveSeriesBase() : resolveMovieBase();
      var pageUrl = targetPageUrl(info);
      var body = fetchHtml(pageUrl, base + "/").body || "";
      var doc = html.parse(body);

      var players = [];
      var seenUrl = {};
      doc.select("#player-list li a").each(function (a) {
        var pu = (a.attr("data-url") || a.attr("href") || "").trim();
        if (!pu || seenUrl[pu]) return;
        seenUrl[pu] = true;
        var srv = (a.attr("data-server") || a.text() || "Server").trim();
        players.push({ name: srv, url: pu });
      });

      if (players.length === 0) {
        var mainIfr = doc.selectFirst("iframe#main-player, iframe[src*='videonode']");
        if (mainIfr) {
          var src = (mainIfr.attr("src") || "").trim();
          if (src) players.push({ name: "P2P", url: src });
        }
      }

      var streams = [];
      var seenStream = {};
      for (var i = 0; i < players.length; i++) {
        var pl = players[i];
        var m = pl.url.match(/\/iframe3\/([^\/]+)\/([^\/?&]+)/i);
        if (!m) continue;
        var host = m[1];
        var vid = m[2];

        try {
          var apiResp = http.post("https://videonode.de/api.php", {
            headers: {
              "User-Agent": UA,
              "Content-Type": "application/x-www-form-urlencoded",
              "Referer": pl.url,
              "Origin": "https://videonode.de"
            },
            body: "host=" + url.encode(host) + "&id=" + url.encode(vid),
            timeoutMs: 12000
          });
          if (apiResp.status < 200 || apiResp.status >= 300) continue;
          var aj = apiResp.json();
          var embedUrl = (aj && aj.embedUrl) ? String(aj.embedUrl).trim() : "";
          if (!embedUrl) continue;

          if (embedUrl.indexOf("playcdn.de") !== -1) {
            var slug = embedUrl.split("/").pop().split("?")[0];
            var vResp = http.get("https://playcdn.de/verify/" + slug, {
              headers: {
                "User-Agent": UA,
                "Referer": embedUrl,
                "X-Requested-With": "XMLHttpRequest"
              },
              timeoutMs: 12000
            });
            if (vResp.status >= 200 && vResp.status < 300) {
              var vj = vResp.json();
              var fileUrl = (vj && vj.fileUrl) ? String(vj.fileUrl).trim() : "";
              if (fileUrl && !seenStream[fileUrl]) {
                seenStream[fileUrl] = true;
                streams.push({
                  url: fileUrl,
                  quality: 1080,
                  qualityLabel: "1080p",
                  server: "LK21 " + pl.name.toUpperCase(),
                  format: fileUrl.indexOf(".m3u8") !== -1 ? "hls" : "mp4",
                  hardsub: true,
                  headers: {
                    "User-Agent": UA,
                    "Referer": "https://playcdn.de/"
                  }
                });
              }
            }
          }
        } catch (_e) {}
      }

      return streams;
    }
  });
})();
