// @description 4Animo (NovusCloud) - Soft-sub (.ass/.vtt) HLS anime streaming (Sub & Dub) via AniList metadata

(function () {
  var ANILIST_API = "https://graphql.anilist.co";
  var ANIZIP_API = "https://api.ani.zip/mappings";
  var ANIMO_SITE = "https://4animo.xyz";
  var CDN_BASE = "https://cdn.4animo.xyz";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  function anilistQuery(query, variables) {
    var resp = http.post(ANILIST_API, {
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": UA
      },
      body: JSON.stringify({ query: query, variables: variables || {} }),
      timeoutMs: 10000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "AniList HTTP " + resp.status);
    }
    var parsed = JSON.parse(resp.body);
    if (parsed.errors && parsed.errors.length) {
      throw new PluginError("API_ERROR", parsed.errors[0].message || "AniList GraphQL error");
    }
    return parsed.data;
  }

  function fetchAniZip(alId, timeoutMs) {
    try {
      var resp = http.get(ANIZIP_API + "?anilist_id=" + url.encode(String(alId)), {
        headers: { "Accept": "application/json", "User-Agent": UA },
        timeoutMs: timeoutMs || 3500
      });
      if (resp.status >= 200 && resp.status < 300) {
        return JSON.parse(resp.body);
      }
    } catch (_e) {}
    return null;
  }

  function pickTitle(titleObj) {
    if (!titleObj) return "Unknown";
    return titleObj.english || titleObj.romaji || titleObj.native || "Unknown";
  }

  function stripHtml(text) {
    if (!text) return "";
    return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  function mapAniListMediaList(mediaList) {
    var items = [];
    for (var i = 0; i < (mediaList || []).length; i++) {
      var m = mediaList[i];
      if (!m) continue;
      items.push({
        id: String(m.id),
        title: pickTitle(m.title),
        mediaType: "anime",
        posterUrl: (m.coverImage && m.coverImage.large) || "",
        year: m.seasonYear || 0
      });
    }
    return items;
  }

  function normalizeSubLang(rawLabel) {
    var s = String(rawLabel || "").toLowerCase();
    if (s.indexOf("indones") !== -1 || s === "id" || s === "ind") return "id";
    if (s.indexOf("malay") !== -1 || s === "ms") return "ms";
    if (s.indexOf("english") !== -1 || s === "en" || s === "eng") return "en";
    if (s.indexOf("span") !== -1 || s === "es") return "es";
    if (s.indexOf("portug") !== -1 || s === "pt") return "pt";
    if (s.indexOf("french") !== -1 || s === "fr") return "fr";
    if (s.indexOf("german") !== -1 || s === "de") return "de";
    if (s.indexOf("arab") !== -1 || s === "ar") return "ar";
    if (s.indexOf("japan") !== -1 || s === "ja") return "ja";
    if (s.indexOf("viet") !== -1 || s === "vi") return "vi";
    if (s.indexOf("thai") !== -1 || s === "th") return "th";
    var code = s.split(/[\s(/-]+/)[0];
    if (code && code.length <= 3) return code;
    return "en";
  }

  function resolveServer(mediaId, episodeKey, srv, mode, timeoutMs, embedReferer) {
    var embedUrl = CDN_BASE + "/embed/" + srv + "/ani/" + url.encode(String(mediaId)) + "/" + url.encode(String(episodeKey)) + "/" + mode + "?k=1&autoPlay=1";
    var embedResp = http.get(embedUrl, {
      headers: {
        "Referer": embedReferer || (ANIMO_SITE + "/"),
        "User-Agent": UA
      },
      timeoutMs: timeoutMs
    });
    if (embedResp.status < 200 || embedResp.status >= 300 || !embedResp.body) {
      return null;
    }

    var m = embedResp.body.match(/sourcesUrl\s*=\s*['"]([^'"]+)['"]/);
    if (!m || !m[1]) return null;
    var sourcesApiUrl = url.resolve(CDN_BASE, m[1]);

    var srcResp = http.get(sourcesApiUrl, {
      headers: {
        "Referer": embedUrl,
        "Origin": CDN_BASE,
        "Accept": "application/json",
        "User-Agent": UA
      },
      timeoutMs: timeoutMs
    });
    if (srcResp.status < 200 || srcResp.status >= 300 || !srcResp.body) {
      return null;
    }

    var data = JSON.parse(srcResp.body);
    var m3u8Url = "";
    if (data.sources && data.sources.length && data.sources[0] && data.sources[0].file) {
      m3u8Url = data.sources[0].file;
    } else if (data.link && data.link.file) {
      m3u8Url = data.link.file;
    } else if (data.file) {
      m3u8Url = data.file;
    }
    if (!m3u8Url) return null;
    m3u8Url = url.resolve(CDN_BASE, m3u8Url);

    var subs = [];
    var rawTracks = data.tracks || [];
    for (var i = 0; i < rawTracks.length; i++) {
      var t = rawTracks[i];
      if (!t || !t.file) continue;
      if (t.kind !== "captions" && t.kind !== "subtitles") continue;
      subs.push({
        url: url.resolve(CDN_BASE, t.file),
        lang: normalizeSubLang(t.label || "English"),
        label: t.label || "Subtitles",
        headers: {
          "Referer": embedUrl,
          "User-Agent": UA
        }
      });
    }

    return {
      url: m3u8Url,
      quality: 1080,
      qualityLabel: "1080p",
      server: "4Animo " + srv.toUpperCase() + (mode === "dub" ? " (Dub)" : " (Sub)"),
      format: "hls",
      audio: mode === "dub" ? "Dub" : "Sub",
      headers: {
        "Referer": embedUrl,
        "User-Agent": UA
      },
      subtitles: subs
    };
  }

  plugin.register({
    apiVersion: 1,
    id: "animo",
    name: "4Animo (Soft-Sub)",
    version: "1.0.0",
    lang: "en",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(type: ANIME, sort: TRENDING_DESC) { id title { english romaji native } coverImage { large } seasonYear } } }";
      var data = anilistQuery(q, { page: p });
      var pg = data && data.Page;
      return {
        items: mapAniListMediaList(pg && pg.media),
        nextPage: (pg && pg.pageInfo && pg.pageInfo.hasNextPage) ? String(p + 1) : ""
      };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($search: String, $page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(search: $search, type: ANIME, sort: SEARCH_MATCH) { id title { english romaji native } coverImage { large } seasonYear } } }";
      var data = anilistQuery(q, { search: query, page: p });
      var pg = data && data.Page;
      return {
        items: mapAniListMediaList(pg && pg.media),
        nextPage: (pg && pg.pageInfo && pg.pageInfo.hasNextPage) ? String(p + 1) : ""
      };
    },

    getDetails: function (mediaId) {
      var idNum = parseInt(mediaId, 10);
      if (!idNum) throw new PluginError("INVALID_ID", "Invalid AniList ID: " + mediaId);
      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { id title { english romaji native } coverImage { large } description(asHtml: false) genres seasonYear } }";
      var data = anilistQuery(q, { id: idNum });
      var m = data && data.Media;
      if (!m) throw new PluginError("NOT_FOUND", "Anime not found on AniList: " + mediaId);

      var az = fetchAniZip(idNum, 3500);
      var imdbId = (az && az.mappings && az.mappings.imdb_id) ? String(az.mappings.imdb_id) : "";

      return {
        id: String(m.id),
        imdbId: imdbId,
        title: pickTitle(m.title),
        mediaType: "anime",
        posterUrl: (m.coverImage && m.coverImage.large) || "",
        year: m.seasonYear || 0,
        synopsis: stripHtml(m.description),
        genres: m.genres || []
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var idNum = parseInt(mediaId, 10);
      if (!idNum) throw new PluginError("INVALID_ID", "Invalid AniList ID: " + mediaId);

      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { episodes format nextAiringEpisode { episode } } }";
      var data = anilistQuery(q, { id: idNum });
      var m = data && data.Media;
      if (!m) throw new PluginError("NOT_FOUND", "Anime not found on AniList: " + mediaId);

      var az = fetchAniZip(idNum, 4000);
      var azEps = (az && az.episodes) || {};

      var total = 0;
      if (m.nextAiringEpisode && m.nextAiringEpisode.episode > 1) {
        total = m.nextAiringEpisode.episode - 1;
      } else if (m.episodes && m.episodes > 0) {
        total = m.episodes;
      } else {
        var maxAz = 0;
        var azKeys = Object.keys(azEps);
        for (var k = 0; k < azKeys.length; k++) {
          var kn = parseInt(azKeys[k], 10);
          if (kn > maxAz) maxAz = kn;
        }
        total = maxAz || (m.format === "MOVIE" ? 1 : 12);
      }

      var items = [];
      for (var n = 1; n <= total; n++) {
        var epInfo = azEps[String(n)];
        var epTitle = "";
        if (epInfo && epInfo.title) {
          epTitle = epInfo.title.en || epInfo.title["x-jat"] || "";
        }
        items.push({
          episodeKey: String(n),
          seasonNum: 1,
          episodeNum: n,
          title: epTitle || ("Episode " + n)
        });
      }
      return { items: items, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var streams = [];
      var seen = {};
      function addStream(s) {
        if (s && s.url && !seen[s.url]) {
          seen[s.url] = true;
          streams.push(s);
        }
      }

      try {
        addStream(resolveServer(mediaId, episodeKey, "hd-1", "sub", 8000));
      } catch (_e1) {}

      if (streams.length > 0) {
        try {
          addStream(resolveServer(mediaId, episodeKey, "hd-2", "sub", 5000));
        } catch (_e2) {}
        try {
          addStream(resolveServer(mediaId, episodeKey, "hd-1", "dub", 5000));
        } catch (_e3) {}
      } else {
        try {
          addStream(resolveServer(mediaId, episodeKey, "hd-2", "sub", 7000));
        } catch (_e4) {}
        try {
          addStream(resolveServer(mediaId, episodeKey, "hd-3", "sub", 5000));
        } catch (_e5) {}
        try {
          addStream(resolveServer(mediaId, episodeKey, "hd-1", "dub", 4500));
        } catch (_e6) {}
      }

      if (!streams.length) {
        throw new PluginError("NOT_FOUND", "No 4Animo streams available for episode " + episodeKey);
      }
      return streams;
    }
  });
})();
