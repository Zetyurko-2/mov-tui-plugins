// @description LayarAsia (layar.asia) - Indonesian 1080p hardsub Asian dramas and movies via lplaygo/bysesukior HLS

(function () {
  var BASE_URL = "https://server-1.layar.asia";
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
      throw new PluginError("HTTP_ERROR", "LayarAsia HTTP " + resp.status);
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

  function decodeBase64(input) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
    var str = String(input || "").replace(/[^A-Za-z0-9+/=]/g, "");
    var out = "";
    var i = 0;
    while (i < str.length) {
      var e1 = chars.indexOf(str.charAt(i++));
      var e2 = chars.indexOf(str.charAt(i++));
      var e3 = chars.indexOf(str.charAt(i++));
      var e4 = chars.indexOf(str.charAt(i++));
      out += String.fromCharCode((e1 << 2) | (e2 >> 4));
      if (e3 !== 64 && e3 !== -1) out += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
      if (e4 !== 64 && e4 !== -1) out += String.fromCharCode(((e3 & 3) << 6) | e4);
    }
    return out;
  }

  function hexToBase64(hex) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var clean = String(hex || "").replace(/[^0-9a-fA-F]/g, "");
    var out = "";
    for (var i = 0; i < clean.length; i += 6) {
      var b1 = parseInt(clean.substr(i, 2), 16);
      var hasB2 = i + 2 < clean.length;
      var hasB3 = i + 4 < clean.length;
      var b2 = hasB2 ? parseInt(clean.substr(i + 2, 2), 16) : 0;
      var b3 = hasB3 ? parseInt(clean.substr(i + 4, 2), 16) : 0;
      out += chars.charAt(b1 >> 2);
      out += chars.charAt(((b1 & 3) << 4) | (b2 >> 4));
      out += hasB2 ? chars.charAt(((b2 & 15) << 2) | (b3 >> 6)) : "=";
      out += hasB3 ? chars.charAt(b3 & 63) : "=";
    }
    return out;
  }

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

  function parseYear(text) {
    var m = String(text || "").match(/\b(19\d{2}|20\d{2})\b/);
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }

  function cleanTitle(raw) {
    return decodeEntities(String(raw || "")
      .replace(/\s+Episode\s+\d+.*$/i, "")
      .replace(/\s+Subtitle Indonesia.*$/i, "")
      .replace(/\s+Sub\s*Indo.*$/i, "")
      .replace(/\s*\(\d{4}\)\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim());
  }

  function parseCards(doc) {
    var seen = {};
    var items = [];
    doc.select("article").each(function (art) {
      if (items.length >= 30) return;
      var a = art.selectFirst("a[href]");
      if (!a) return;
      var href = (a.attr("href") || "").trim();
      if (!href) return;
      var fullUrl = url.resolve(BASE_URL, href);
      if (seen[fullUrl]) return;
      seen[fullUrl] = true;

      var img = art.selectFirst("img");
      var poster = img ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
      if (poster) poster = url.resolve(BASE_URL, poster);

      var titleEl = art.selectFirst(".tt, h2, h3");
      var rawT = titleEl ? titleEl.text() : (a.attr("title") || (img ? img.attr("alt") : "") || a.text());
      var title = cleanTitle(rawT);
      if (!title || title.length < 2) return;

      var isDrama = fullUrl.indexOf("/series/") !== -1 || /episode-\d+/i.test(fullUrl);
      items.push({
        id: fullUrl,
        title: title,
        mediaType: isDrama ? "drama" : "movie",
        posterUrl: poster,
        year: parseYear(rawT + " " + fullUrl)
      });
    });
    return items;
  }

  plugin.register({
    apiVersion: 1,
    id: "layarasia",
    name: "LayarAsia (Hardsub ID)",
    version: "1.0.0",
    lang: "id",
    categories: ["drama", "movie"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var target = p <= 1 ? (BASE_URL + "/series/") : (BASE_URL + "/series/page/" + p + "/");
      var doc = html.parse(fetchHtml(target));
      var items = parseCards(doc);
      return { items: items, nextPage: items.length > 0 ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (!query) return { items: [], nextPage: "" };
      var target = p <= 1
        ? (BASE_URL + "/?s=" + url.encode(query))
        : (BASE_URL + "/page/" + p + "/?s=" + url.encode(query));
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
        var img = doc.selectFirst(".thumb img, .thumbook img");
        if (img) poster = (img.attr("data-src") || img.attr("src") || "").trim();
      }
      if (poster) poster = url.resolve(BASE_URL, poster);

      var synopsis = "";
      var synEl = doc.selectFirst(".entry-content p, .synops p");
      if (synEl) synopsis = decodeEntities(synEl.text().replace(/\s+/g, " "));

      var genres = [];
      doc.select(".genxed a, a[href*='/genre/']").each(function (g) {
        var gt = decodeEntities(g.text());
        if (gt && genres.indexOf(gt) === -1) genres.push(gt);
      });

      var isDrama = targetUrl.indexOf("/series/") !== -1 || doc.select(".eplister li a").length > 0;
      return {
        id: targetUrl,
        title: title || "Unknown",
        mediaType: isDrama ? "drama" : "movie",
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
      var doc = html.parse(fetchHtml(targetUrl));
      var eps = [];
      var seen = {};

      var addEpisodeEl = function (el) {
        var href = (el.attr("href") || "").trim();
        if (!href) return;
        var fullUrl = url.resolve(BASE_URL, href);
        if (seen[fullUrl] || fullUrl === targetUrl) return;
        seen[fullUrl] = true;

        var numEl = el.selectFirst(".epl-num");
        var rawText = numEl ? numEl.text() : el.text();
        var em = (rawText + " " + fullUrl).match(/episode[- ]?(\d+)/i) || rawText.match(/(\d+)/);
        var epNum = em ? (parseInt(em[1], 10) || (eps.length + 1)) : (eps.length + 1);
        eps.push({
          episodeKey: fullUrl,
          title: decodeEntities(el.text().replace(/\s+/g, " ")) || ("Episode " + epNum),
          seasonNum: 1,
          episodeNum: epNum
        });
      };

      doc.select(".eplister li a").each(addEpisodeEl);
      if (eps.length === 0) {
        doc.select("a[href*='episode-']").each(addEpisodeEl);
      }

      if (eps.length === 0) {
        return {
          items: [{
            episodeKey: targetUrl,
            title: "Full Episode / Movie",
            seasonNum: 1,
            episodeNum: 1
          }],
          nextPage: ""
        };
      }

      eps.sort(function (a, b) { return a.episodeNum - b.episodeNum; });
      return { items: eps, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var epUrl = url.resolve(BASE_URL, episodeKey || mediaId);
      var doc = html.parse(fetchHtml(epUrl));

      var iframes = [];
      var seenIfr = {};
      var addIframe = function (u) {
        var resolved = url.resolve(epUrl, decodeEntities(u));
        if (!resolved || resolved.indexOf("http") !== 0 || seenIfr[resolved]) return;
        if (/youtube|google|facebook/i.test(resolved)) return;
        seenIfr[resolved] = true;
        iframes.push(resolved);
      };

      doc.select("#embed_holder iframe[src], #pembed iframe[src], .player-embed iframe[src]").each(function (el) {
        addIframe(el.attr("src") || "");
      });

      doc.select("select.mirror option, select[name='mirror'] option").each(function (opt) {
        var val = (opt.attr("value") || "").trim();
        if (!val) return;
        var decoded = val.indexOf("http") === 0 ? val : decodeBase64(val);
        var m = decoded.match(/src\s*=\s*[\x22\x27]([^\x22\x27]+)[\x22\x27]/i);
        if (m && m[1]) addIframe(m[1]);
        else if (decoded.indexOf("http") === 0) addIframe(decoded);
      });

      // Prioritize packed lplaygo / vidhide style embeds first
      iframes.sort(function (a, b) {
        var sa = a.indexOf("lplaygo") !== -1 ? 10 : 0;
        var sb = b.indexOf("lplaygo") !== -1 ? 10 : 0;
        return sb - sa;
      });

      var streams = [];
      var seenStream = {};
      for (var i = 0; i < iframes.length; i++) {
        var ifr = iframes[i];
        var hashIdx = ifr.indexOf("#");
        if (hashIdx !== -1) {
          var hashId = ifr.slice(hashIdx + 1).split(/[?&]/)[0].trim();
          var dom = originOf(ifr);
          if (hashId && dom) {
            try {
              var vResp = http.get(dom + "/api/v1/video?id=" + url.encode(hashId), {
                headers: {
                  "User-Agent": UA,
                  "Referer": dom + "/",
                  "Accept": "application/json, text/plain, */*"
                },
                timeoutMs: 12000
              });
              var hexBody = String(vResp.body || "").trim();
              if (hexBody.length > 0 && hexBody.length % 32 === 0) {
                var plain = crypto.aesCbcDecrypt(hexToBase64(hexBody), "kiemtienmua911ca", "1234567890oiuytr");
                var vj = JSON.parse(plain);
                var m3u8Url = (vj && (vj.cfNative || vj.source)) ? String(vj.cfNative || vj.source).trim() : "";
                if (m3u8Url && !seenStream[m3u8Url]) {
                  seenStream[m3u8Url] = true;
                  streams.push({
                    url: m3u8Url,
                    quality: 1080,
                    qualityLabel: "1080p",
                    server: "LayarAsia " + dom.replace(/^https?:\/\//, ""),
                    format: "hls",
                    hardsub: true,
                    headers: {
                      "User-Agent": UA,
                      "Referer": dom + "/"
                    }
                  });
                }
              }
            } catch (_e1) {}
          }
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
            var m3u8 = hm[1].replace(/\\\//g, "/");
            if (seenStream[m3u8]) continue;
            seenStream[m3u8] = true;
            streams.push({
              url: m3u8,
              quality: 1080,
              qualityLabel: "1080p",
              server: "LayarAsia " + (originOf(ifr).replace(/^https?:\/\//, "") || "HLS"),
              format: "hls",
              hardsub: true,
              headers: {
                "User-Agent": UA,
                "Referer": embedOrigin + "/"
              }
            });
          }
        } catch (_e) {}
      }

      return streams;
    }
  });
})();
