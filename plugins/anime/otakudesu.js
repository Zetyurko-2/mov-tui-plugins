// @description Otakudesu - Indonesian hardsub anime via direct MP4 stream (desustream/ondesu/blogger)

(function () {
  var BASE_URL = "https://otakudesu.blog";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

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
      throw new PluginError("HTTP_ERROR", "Otakudesu HTTP " + resp.status);
    }
    return resp.body || "";
  }

  function postForm(targetUrl, bodyStr, referer) {
    return http.post(targetUrl, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Origin": BASE_URL,
        "Referer": referer || (BASE_URL + "/"),
        "User-Agent": UA
      },
      body: bodyStr,
      timeoutMs: 12000
    });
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
    var t = decodeEntities(String(raw || "").replace(/\s+/g, " "));
    t = t.replace(/\s*\(Episode\s*\d+[^)]*\)\s*/gi, " ");
    t = t.replace(/\s*Subtitle Indonesia.*$/i, "");
    t = t.replace(/\s*Sub\s*Indo.*$/i, "");
    t = t.replace(/\s+Batch$/i, "");
    return t.replace(/\s+/g, " ").trim();
  }

  function decodeBase64Utf8(input) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
    var str = String(input || "").replace(/[^A-Za-z0-9+/=]/g, "");
    var out = "";
    var i = 0;
    while (i < str.length) {
      var enc1 = chars.indexOf(str.charAt(i++));
      var enc2 = chars.indexOf(str.charAt(i++));
      var enc3 = chars.indexOf(str.charAt(i++));
      var enc4 = chars.indexOf(str.charAt(i++));
      var chr1 = (enc1 << 2) | (enc2 >> 4);
      var chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
      var chr3 = ((enc3 & 3) << 6) | enc4;
      out += String.fromCharCode(chr1);
      if (enc3 !== 64 && enc3 !== -1) out += String.fromCharCode(chr2);
      if (enc4 !== 64 && enc4 !== -1) out += String.fromCharCode(chr3);
    }
    return out;
  }

  function parseQualityNum(label) {
    var m = String(label || "").match(/(\d{3,4})\s*p/i);
    if (m) return parseInt(m[1], 10) || 480;
    return 480;
  }

  function mirrorPriorityScore(mirror) {
    var q = parseQualityNum(mirror.q);
    var host = String(mirror.name || "").toLowerCase();
    var hostScore = 0;
    if (host.indexOf("ondesuhd") !== -1) hostScore = 60;
    else if (host.indexOf("ondesu") !== -1) hostScore = 55;
    else if (host.indexOf("desuplay") !== -1) hostScore = 50;
    else if (host.indexOf("odstream") !== -1) hostScore = 45;
    else if (host.indexOf("desustream") !== -1 || host.indexOf("otakuplay") !== -1) hostScore = 40;
    else if (host.indexOf("blogger") !== -1 || host.indexOf("pdrain") !== -1) hostScore = 30;
    else if (host.indexOf("mega") !== -1 || host.indexOf("solidfiles") !== -1 || host.indexOf("yourupload") !== -1 || host.indexOf("mp4load") !== -1) hostScore = -50;
    return q * 10 + hostScore;
  }

  function unescapeVideoUrl(rawUrl) {
    var u = decodeEntities(rawUrl);
    u = u.replace(/\\u003d/gi, "=")
      .replace(/\\u0026/gi, "&")
      .replace(/\\u002f/gi, "/")
      .replace(/\\\//g, "/");
    return u.trim();
  }

  function extractVideoFromIframe(iframeUrl, mirrorLabel, qualityNum) {
    var results = [];
    var htmlBody = "";
    try {
      htmlBody = fetchHtml(iframeUrl, BASE_URL + "/");
    } catch (_e) {
      return results;
    }

    var seen = {};
    var addStream = function (streamUrl, q, referer) {
      var clean = unescapeVideoUrl(streamUrl);
      if (!clean || clean.indexOf("http") !== 0 || seen[clean]) return;
      if (clean.indexOf("cloudflareinsights.com") !== -1 || clean.indexOf("iframe_api") !== -1) return;
      seen[clean] = true;
      var isM3u8 = /\.m3u8(\?|$)/i.test(clean);
      results.push({
        url: clean,
        quality: q || qualityNum || 480,
        server: "Otakudesu " + (mirrorLabel || "Desustream") + " (Sub Indo)",
        format: isM3u8 ? "hls" : "mp4",
        hardsub: true,
        headers: {
          "User-Agent": UA,
          "Referer": referer || iframeUrl
        }
      });
    };

    var directRe = /(?:file|src)\s*[:=]\s*["'](https?:[^"']+(?:googlevideo\.com\/videoplayback|\.mp4|\.m3u8)[^"']*)["']/gi;
    var m;
    while ((m = directRe.exec(htmlBody)) !== null) {
      addStream(m[1], qualityNum, iframeUrl);
    }

    var rawMediaRe = /(https?:\/\/[^"'\s<>]+\.(?:mp4|m3u8)(?:\?[^"'\s<>]*)?)/gi;
    while ((m = rawMediaRe.exec(htmlBody)) !== null) {
      addStream(m[1], qualityNum, iframeUrl);
    }

    if (results.length > 0) return results;

    var bgMatch = htmlBody.match(/https:\/\/www\.blogger\.com\/video\.g\?token=[^"'\s<>]+/i);
    if (bgMatch) {
      try {
        var bgUrl = decodeEntities(bgMatch[0]);
        var bgHtml = fetchHtml(bgUrl, iframeUrl);
        var gvRe = /https?:[^"'\s<>\\]*googlevideo\.com\/videoplayback[^"'\s<>]*/gi;
        var gvList = [];
        var gm;
        while ((gm = gvRe.exec(bgHtml)) !== null) {
          var cand = unescapeVideoUrl(gm[0]);
          if (cand.indexOf("http") === 0) gvList.push(cand);
        }
        gvList.sort(function (a, b) {
          var ia = a.indexOf("itag=22") !== -1 ? 720 : 480;
          var ib = b.indexOf("itag=22") !== -1 ? 720 : 480;
          return ib - ia;
        });
        for (var k = 0; k < gvList.length; k++) {
          var itagQ = gvList[k].indexOf("itag=22") !== -1 ? 720 : (qualityNum || 480);
          addStream(gvList[k], itagQ, bgUrl);
        }
      } catch (_e2) {}
    }

    return results;
  }

  plugin.register({
    apiVersion: 1,
    id: "otakudesu",
    name: "Otakudesu (Sub Indo)",
    version: "1.0.1",
    lang: "id",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var target = p <= 1 ? (BASE_URL + "/") : (BASE_URL + "/ongoing-anime/page/" + p + "/");
      var body = fetchHtml(target);
      var doc = html.parse(body);
      var seen = {};
      var items = [];

      doc.select("a[href*='/anime/']").each(function (el) {
        if (items.length >= 30) return;
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (fullUrl.indexOf("/anime/") === -1 || seen[fullUrl]) return;

        var img = el.selectFirst("img");
        var poster = "";
        if (img) {
          poster = (img.attr("data-src") || img.attr("src") || "").trim();
          if (poster) poster = url.resolve(BASE_URL, poster);
        }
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
      });

      var nextPage = items.length > 0 ? String(p + 1) : "";
      return { items: items, nextPage: nextPage };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1 || !query) return { items: [], nextPage: "" };

      var body = fetchHtml(BASE_URL + "/?s=" + url.encode(query) + "&post_type=anime");
      var doc = html.parse(body);
      var seen = {};
      var items = [];

      doc.select("ul.chivsrc li").each(function (li) {
        var link = li.selectFirst("h2 a, a[href*='/anime/']");
        if (!link) return;
        var href = (link.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl]) return;

        var img = li.selectFirst("img");
        var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        if (poster) poster = url.resolve(BASE_URL, poster);
        var title = cleanTitle(link.text() || link.attr("title") || "");
        if (!title) return;

        seen[fullUrl] = true;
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
          if (items.length >= 20) return;
          var href = (el.attr("href") || "").trim();
          if (!href) return;
          var fullUrl = url.resolve(BASE_URL, href);
          if (seen[fullUrl]) return;
          var title = cleanTitle(el.attr("title") || el.text());
          if (!title || title.length < 2) return;
          seen[fullUrl] = true;
          items.push({
            id: fullUrl,
            title: title,
            mediaType: "anime",
            posterUrl: "",
            year: 0
          });
        });
      }

      return { items: items, nextPage: "" };
    },

    getDetails: function (mediaId) {
      var targetUrl = url.resolve(BASE_URL, mediaId);
      var body = fetchHtml(targetUrl);
      var doc = html.parse(body);

      var ogTitle = doc.selectFirst("meta[property='og:title']");
      var rawTitle = ogTitle ? (ogTitle.attr("content") || "") : "";
      if (!rawTitle) {
        var h1 = doc.selectFirst(".jdlrx h1, h1");
        if (h1) rawTitle = h1.text();
      }
      var title = cleanTitle(rawTitle.replace(/\s*\|\s*Otakudesu.*$/i, ""));

      var poster = "";
      var ogImg = doc.selectFirst("meta[property='og:image']");
      if (ogImg) poster = (ogImg.attr("content") || "").trim();
      if (!poster) {
        var foto = doc.selectFirst(".fotoanime img");
        if (foto) poster = (foto.attr("data-src") || foto.attr("src") || "").trim();
      }
      if (poster) poster = url.resolve(BASE_URL, poster);

      var synopsis = "";
      var sinEl = doc.selectFirst(".sinopc");
      if (sinEl) synopsis = decodeEntities(sinEl.text().replace(/\s+/g, " "));

      var genres = [];
      doc.select("a[href*='/genres/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      var year = 0;
      var infoEl = doc.selectFirst(".infozingle");
      if (infoEl) {
        var ym = infoEl.text().match(/\b(19\d{2}|20\d{2})\b/);
        if (ym) year = parseInt(ym[1], 10) || 0;
      }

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
      var body = fetchHtml(targetUrl);
      var doc = html.parse(body);
      var seen = {};
      var eps = [];

      doc.select("a[href*='/episode/']").each(function (el) {
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl]) return;
        seen[fullUrl] = true;

        var label = decodeEntities(el.text().replace(/\s+/g, " "));
        var epNum = 0;
        var m = (label + " " + fullUrl).match(/episode[\s\-]+0*(\d+)/i);
        if (m) epNum = parseInt(m[1], 10) || 0;

        eps.push({
          episodeKey: fullUrl,
          title: label || (epNum > 0 ? "Episode " + epNum : "Episode"),
          seasonNum: 1,
          episodeNum: epNum
        });
      });

      var hasNums = eps.some(function (e) { return e.episodeNum > 0; });
      if (hasNums) {
        eps.sort(function (a, b) {
          return (a.episodeNum || 99999) - (b.episodeNum || 99999);
        });
      } else {
        eps.reverse();
        for (var i = 0; i < eps.length; i++) {
          eps[i].episodeNum = i + 1;
        }
      }

      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var epUrl = url.resolve(BASE_URL, episodeKey || mediaId);
      var body = fetchHtml(epUrl);
      var doc = html.parse(body);

      var candidates = [];
      var seenIframe = {};
      var addIframeCandidate = function (iframeUrl, label, qNum) {
        var u = decodeEntities(iframeUrl);
        if (!u || u.indexOf("http") !== 0 || seenIframe[u]) return;
        seenIframe[u] = true;
        candidates.push({ url: u, label: label, quality: qNum });
      };

      var mirrors = [];
      doc.select("[data-content]").each(function (el) {
        var b64 = (el.attr("data-content") || "").trim();
        if (!b64) return;
        try {
          var payload = JSON.parse(decodeBase64Utf8(b64));
          if (payload && payload.id && payload.q) {
            mirrors.push({
              id: payload.id,
              i: payload.i || 0,
              q: String(payload.q),
              name: decodeEntities(el.text())
            });
          }
        } catch (_e) {}
      });

      mirrors.sort(function (a, b) {
        return mirrorPriorityScore(b) - mirrorPriorityScore(a);
      });

      var hexActions = [];
      var actRe = /action\s*:\s*[\x22\x27]([a-f0-9]{32})[\x22\x27]/gi;
      var am;
      while ((am = actRe.exec(body)) !== null) {
        if (hexActions.indexOf(am[1]) === -1) hexActions.push(am[1]);
      }

      if (mirrors.length > 0 && hexActions.length >= 2) {
        var nonce = "";
        var mirrorAction = "";
        for (var a = 0; a < hexActions.length; a++) {
          try {
            var nr = postForm(BASE_URL + "/wp-admin/admin-ajax.php", "action=" + url.encode(hexActions[a]), epUrl);
            if (nr.status >= 200 && nr.status < 300) {
              var nj = JSON.parse(nr.body);
              if (nj && nj.data && String(nj.data).length < 32) {
                nonce = String(nj.data);
                continue;
              }
            }
          } catch (_e) {}
          if (!mirrorAction) mirrorAction = hexActions[a];
        }
        if (!mirrorAction && hexActions.length >= 2) {
          mirrorAction = hexActions[0];
        }

        if (nonce && mirrorAction) {
          var maxMirrors = Math.min(3, mirrors.length);
          for (var mi = 0; mi < maxMirrors; mi++) {
            var mr = mirrors[mi];
            if (mirrorPriorityScore(mr) < 0) continue;
            try {
              var form = "id=" + url.encode(String(mr.id)) +
                "&i=" + url.encode(String(mr.i)) +
                "&q=" + url.encode(String(mr.q)) +
                "&nonce=" + url.encode(nonce) +
                "&action=" + url.encode(mirrorAction);
              var mResp = postForm(BASE_URL + "/wp-admin/admin-ajax.php", form, epUrl);
              if (mResp.status >= 200 && mResp.status < 300) {
                var mj = JSON.parse(mResp.body);
                if (mj && mj.data) {
                  var htmlFrag = decodeBase64Utf8(mj.data);
                  var im = htmlFrag.match(/src\s*=\s*[\x22\x27]([^\x22\x27]+)[\x22\x27]/i);
                  if (im && im[1]) {
                    addIframeCandidate(im[1], (mr.name || "Mirror") + " " + mr.q, parseQualityNum(mr.q));
                  }
                }
              }
            } catch (_e3) {}
          }
        }
      }

      doc.select("iframe[src]").each(function (el) {
        var src = (el.attr("src") || "").trim();
        if (src) addIframeCandidate(url.resolve(epUrl, src), "Default", 480);
      });

      var streams = [];
      var seenStream = {};
      var maxIframes = Math.min(4, candidates.length);
      for (var ci = 0; ci < maxIframes; ci++) {
        var cand = candidates[ci];
        var extracted = extractVideoFromIframe(cand.url, cand.label, cand.quality);
        for (var ei = 0; ei < extracted.length; ei++) {
          var st = extracted[ei];
          if (seenStream[st.url]) continue;
          seenStream[st.url] = true;
          streams.push(st);
        }
      }

      streams.sort(function (a, b) {
        return (b.quality || 0) - (a.quality || 0);
      });
      return streams;
    }
  });
})();
