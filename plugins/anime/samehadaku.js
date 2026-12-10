// @description Samehadaku (samehadaku.how) - Indonesian subtitle anime via Filedon direct MP4/MKV streams

(function () {
  var ENTRY_URL = "https://v1.samehadaku.how/";
  var BASE_URL = "https://v2.samehadaku.how";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  var baseResolved = false;

  function originOf(rawUrl) {
    var m = String(rawUrl || "").match(/^(https?:\/\/[^\/]+)/i);
    return m ? m[1] : "";
  }

  function resolveBase() {
    if (baseResolved) return BASE_URL;
    baseResolved = true;
    try {
      var r = http.get(ENTRY_URL, {
        headers: { "User-Agent": UA },
        timeoutMs: 10000
      });
      var orig = originOf(r.finalUrl);
      if (orig && orig.indexOf("samehadaku") !== -1) {
        BASE_URL = orig;
      }
    } catch (_e) {}
    return BASE_URL;
  }

  function fetchHtml(targetUrl, referer) {
    var base = resolveBase();
    var resp = http.get(targetUrl, {
      headers: {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": referer || (base + "/")
      },
      timeoutMs: 12000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "Samehadaku HTTP " + resp.status);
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

  function parseQualityNum(label) {
    var s = String(label || "").toUpperCase();
    if (s.indexOf("FULLHD") !== -1 || s.indexOf("FHD") !== -1) return 1080;
    if (s.indexOf("MP4HD") !== -1 || s.indexOf("HD") === 0) return 720;
    var m = s.match(/(\d{3,4})\s*P/);
    return m ? (parseInt(m[1], 10) || 480) : 480;
  }

  function resolveFiledon(viewOrEmbedUrl) {
    var m = String(viewOrEmbedUrl || "").match(/filedon\.co\/(?:view|embed)\/([A-Za-z0-9]+)/i);
    if (!m) return "";
    var embedUrl = "https://filedon.co/embed/" + m[1];
    try {
      var body = fetchHtml(embedUrl, resolveBase() + "/");
      var dm = body.match(/data-page=\x22([^\x22]+)\x22/i);
      if (!dm) return "";
      var rawDp = dm[1];
      var re = /(?:&quot;|\x22)url(?:&quot;|\x22)\s*:\s*(?:&quot;|\x22)(https?:[^\x22]+?)(?:&quot;|\x22)/gi;
      var um;
      while ((um = re.exec(rawDp)) !== null) {
        var cand = decodeEntities(um[1].replace(/\\\//g, "/"));
        if (!cand || cand.indexOf("https://filedon.co") === 0) continue;
        if (cand.indexOf("r2.cloudflarestorage.com") !== -1 || /\.(?:mp4|mkv)(?:\?|$)/i.test(cand)) {
          return cand;
        }
      }
      var decoded = decodeEntities(rawDp);
      var parsed = JSON.parse(decoded);
      var fileUrl = parsed && parsed.props && parsed.props.url ? String(parsed.props.url).trim() : "";
      return fileUrl;
    } catch (_e) {
      return "";
    }
  }

  plugin.register({
    apiVersion: 1,
    id: "samehadaku",
    name: "Samehadaku (Sub Indo)",
    version: "1.0.0",
    lang: "id",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var base = resolveBase();
      var target = p <= 1 ? (base + "/daftar-anime-2/") : (base + "/daftar-anime-2/page/" + p + "/");
      var body = fetchHtml(target);
      var doc = html.parse(body);
      var seen = {};
      var items = [];

      doc.select("article a[href*='/anime/'], .animpost a[href*='/anime/']").each(function (el) {
        if (items.length >= 30) return;
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(base, href);
        if (seen[fullUrl]) return;
        seen[fullUrl] = true;

        var img = el.selectFirst("img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        if (poster) poster = url.resolve(base, poster);
        var rawT = el.attr("title") || (img ? img.attr("alt") : "") || el.text();
        var title = cleanTitle(rawT);
        if (!title || title.length < 2) return;

        items.push({
          id: fullUrl,
          title: title,
          mediaType: "anime",
          posterUrl: poster,
          year: 0
        });
      });

      if (items.length === 0) {
        doc.select("a[href*='/anime/']").each(function (el) {
          if (items.length >= 30) return;
          var href = (el.attr("href") || "").trim();
          var fullUrl = url.resolve(base, href);
          if (seen[fullUrl]) return;
          seen[fullUrl] = true;
          var img = el.selectFirst("img");
          var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
          var title = cleanTitle(el.attr("title") || (img ? img.attr("alt") : "") || el.text());
          if (!title || title.length < 2) return;
          items.push({ id: fullUrl, title: title, mediaType: "anime", posterUrl: poster, year: 0 });
        });
      }

      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (!query) return { items: [], nextPage: "" };
      var base = resolveBase();
      var target = p <= 1
        ? (base + "/?s=" + url.encode(query))
        : (base + "/page/" + p + "/?s=" + url.encode(query));
      var doc = html.parse(fetchHtml(target));
      var seen = {};
      var items = [];

      doc.select("article, .animpost").each(function (art) {
        var link = art.selectFirst("a[href*='/anime/']");
        if (!link) return;
        var fullUrl = url.resolve(base, (link.attr("href") || "").trim());
        if (!fullUrl || seen[fullUrl]) return;
        seen[fullUrl] = true;

        var img = art.selectFirst("img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        if (poster) poster = url.resolve(base, poster);
        var tEl = art.selectFirst(".title h2, .entry-title, h2");
        var title = cleanTitle((tEl ? tEl.text() : "") || link.attr("title") || link.text());
        if (!title) return;

        items.push({
          id: fullUrl,
          title: title,
          mediaType: "anime",
          posterUrl: poster,
          year: 0
        });
      });

      return { items: items, nextPage: items.length >= 10 ? String(p + 1) : "" };
    },

    getDetails: function (mediaId) {
      var base = resolveBase();
      var targetUrl = url.resolve(base, mediaId);
      var doc = html.parse(fetchHtml(targetUrl));

      var title = "";
      var h1 = doc.selectFirst("h1.entry-title, h1");
      if (h1) title = cleanTitle(h1.text());
      if (!title) {
        var ogT = doc.selectFirst("meta[property='og:title']");
        if (ogT) title = cleanTitle((ogT.attr("content") || "").replace(/\s*-\s*Samehadaku.*$/i, ""));
      }

      var poster = "";
      var img = doc.selectFirst(".thumb img, meta[property='og:image']");
      if (img) poster = (img.attr("content") || img.attr("data-src") || img.attr("src") || "").trim();
      if (poster) poster = url.resolve(base, poster);

      var synopsis = "";
      var synEl = doc.selectFirst(".desc .entry-content, .entry-content p");
      if (synEl) synopsis = decodeEntities(synEl.text().replace(/\s+/g, " "));

      var genres = [];
      doc.select(".genre-info a, a[href*='/genre/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      var year = 0;
      var infoText = (doc.selectFirst(".spe") ? doc.selectFirst(".spe").text() : "");
      var ym = infoText.match(/\b(19\d{2}|20\d{2})\b/);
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
      var base = resolveBase();
      var targetUrl = url.resolve(base, mediaId);
      var doc = html.parse(fetchHtml(targetUrl));
      var eps = [];
      var seen = {};

      doc.select(".lstepsiode li a, .episodelist li a, a[href*='-episode-']").each(function (el) {
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(base, href);
        if (seen[fullUrl] || fullUrl === targetUrl || fullUrl.indexOf("/batch/") !== -1) return;
        seen[fullUrl] = true;

        var label = decodeEntities(el.text().replace(/\s+/g, " "));
        var em = (label + " " + fullUrl).match(/episode[- ]+0*(\d+)/i) || label.match(/(\d+)/);
        var epNum = em ? (parseInt(em[1], 10) || 0) : 0;
        eps.push({
          episodeKey: fullUrl,
          title: label || (epNum > 0 ? "Episode " + epNum : "Episode"),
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
      var base = resolveBase();
      var epUrl = url.resolve(base, episodeKey || mediaId);
      var doc = html.parse(fetchHtml(epUrl));

      var mp4Candidates = [];
      var mkvCandidates = [];

      doc.select(".download-eps").each(function (box) {
        var header = box.selectFirst("p b, p strong, p");
        var kind = header ? header.text().toUpperCase() : "";
        var isMP4 = kind.indexOf("MP4") !== -1;
        var isMKV = kind.indexOf("MKV") !== -1;
        if (!isMP4 && !isMKV) return;

        box.select("li").each(function (li) {
          var qEl = li.selectFirst("strong");
          var qLabel = qEl ? qEl.text().trim() : "480p";
          var qNum = parseQualityNum(qLabel);
          li.select("a[href*='filedon.co']").each(function (a) {
            var href = (a.attr("href") || "").trim();
            if (!href) return;
            var item = { href: href, quality: qNum, label: qLabel };
            if (isMP4) mp4Candidates.push(item);
            else mkvCandidates.push(item);
          });
        });
      });

      if (mp4Candidates.length === 0) {
        doc.select("a[href*='filedon.co']").each(function (a) {
          var href = (a.attr("href") || "").trim();
          if (href) mp4Candidates.push({ href: href, quality: 720, label: "720p" });
        });
      }

      mp4Candidates.sort(function (a, b) { return b.quality - a.quality; });
      mkvCandidates.sort(function (a, b) { return b.quality - a.quality; });

      var streams = [];
      var seenUrl = {};
      var bestMP4Quality = 0;

      for (var i = 0; i < Math.min(3, mp4Candidates.length); i++) {
        var c = mp4Candidates[i];
        var direct = resolveFiledon(c.href);
        if (!direct || seenUrl[direct]) continue;
        seenUrl[direct] = true;
        if (c.quality > bestMP4Quality) bestMP4Quality = c.quality;
        streams.push({
          url: direct,
          quality: c.quality,
          qualityLabel: c.quality + "p",
          server: "Samehadaku Filedon MP4",
          format: "mp4",
          hardsub: true,
          headers: {
            "User-Agent": UA,
            "Referer": "https://filedon.co/"
          }
        });
      }

      // If MP4 lacks >=720p, include HD MKV streams with hardsub: false so bundled MKV softsubs remain usable.
      if (bestMP4Quality < 720 && mkvCandidates.length > 0) {
        for (var j = 0; j < Math.min(2, mkvCandidates.length); j++) {
          var mc = mkvCandidates[j];
          var mDirect = resolveFiledon(mc.href);
          if (!mDirect || seenUrl[mDirect]) continue;
          seenUrl[mDirect] = true;
          streams.push({
            url: mDirect,
            quality: mc.quality,
            qualityLabel: mc.quality + "p",
            server: "Samehadaku Filedon MKV (Softsub)",
            format: "mp4",
            hardsub: false,
            headers: {
              "User-Agent": UA,
              "Referer": "https://filedon.co/"
            }
          });
        }
      }

      streams.sort(function (a, b) { return (b.quality || 0) - (a.quality || 0); });
      return streams;
    }
  });
})();
