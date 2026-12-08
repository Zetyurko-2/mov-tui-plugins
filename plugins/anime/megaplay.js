// @description MegaPlay (megaplay.buzz) - Soft-sub (.vtt) HLS anime streaming (Sub & Dub) via MAL/AniList metadata

(function () {
  var ANILIST_API = "https://graphql.anilist.co";
  var ANIZIP_API = "https://api.ani.zip/mappings";
  var MEGAPLAY_BASE = "https://megaplay.buzz";
  var ENCDEC_API = "https://enc-dec.app/api";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

  var MP_HEADERS = {
    "User-Agent": UA,
    "Origin": MEGAPLAY_BASE,
    "Referer": MEGAPLAY_BASE + "/",
    "X-Requested-With": "XMLHttpRequest"
  };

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
      throw new PluginError("NETWORK_ERROR", "AniList HTTP " + resp.status);
    }
    var parsed = resp.json();
    if (parsed.errors && parsed.errors.length) {
      throw new PluginError("INVALID_RESPONSE", parsed.errors[0].message || "AniList GraphQL error");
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
        return resp.json();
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

  function normalizeLang(rawLabel) {
    var s = String(rawLabel || "").toLowerCase().trim();
    if (!s) return "en";
    if (s.indexOf("indones") !== -1 || s === "id" || s === "ind") return "id";
    if (s.indexOf("english") !== -1 || s === "en" || s === "eng") return "en";
    if (s.indexOf("malay") !== -1 || s === "ms") return "ms";
    if (s.indexOf("span") !== -1 || s.indexOf("espa") !== -1 || s === "es") return "es";
    if (s.indexOf("portug") !== -1 || s === "pt") return "pt";
    if (s.indexOf("french") !== -1 || s.indexOf("fran") !== -1 || s === "fr") return "fr";
    if (s.indexOf("german") !== -1 || s === "de") return "de";
    if (s.indexOf("arab") !== -1 || s === "ar") return "ar";
    if (s.indexOf("japan") !== -1 || s === "ja") return "ja";
    if (s.indexOf("viet") !== -1 || s === "vi") return "vi";
    if (s.indexOf("thai") !== -1 || s === "th") return "th";
    var code = s.split(/[\s(/-]+/)[0];
    if (code && code.length <= 3) return code;
    return "en";
  }

  function subPriority(sub) {
    if (sub.lang === "id") return 0;
    if (sub.lang === "en") return 1;
    if (sub.lang === "ms") return 2;
    return 10;
  }

  function resolveMalId(mediaId) {
    var s = String(mediaId || "").trim();
    if (s.indexOf("mal:") === 0) {
      return s.slice(4);
    }
    var az = fetchAniZip(s, 3500);
    if (az && az.mappings && az.mappings.mal_id) {
      return String(az.mappings.mal_id);
    }
    var idNum = parseInt(s, 10);
    if (idNum > 0) {
      try {
        var data = anilistQuery("query ($id: Int) { Media(id: $id, type: ANIME) { idMal } }", { id: idNum });
        if (data && data.Media && data.Media.idMal) {
          return String(data.Media.idMal);
        }
      } catch (_e) {}
    }
    return "";
  }

  function resolveMode(malId, epNum, mode, timeoutMs) {
    var pageUrl = MEGAPLAY_BASE + "/stream/mal/" + url.encode(String(malId)) + "/" + url.encode(String(epNum)) + "/" + mode;
    var pageResp = http.get(pageUrl, { headers: MP_HEADERS, timeoutMs: timeoutMs });
    if (pageResp.status < 200 || pageResp.status >= 300 || !pageResp.body) {
      return null;
    }

    var cid = "";
    var m1 = pageResp.body.match(/<title>File\s+(\d+)\s*-\s*MegaPlay<\/title>/i);
    if (m1 && m1[1]) {
      cid = m1[1];
    } else {
      var m2 = pageResp.body.match(/data-id=["'](\d+)["']/i);
      if (m2 && m2[1]) cid = m2[1];
    }
    if (!cid) return null;

    var srcUrl = MEGAPLAY_BASE + "/stream/getSources?id=" + url.encode(cid) + "&platform=OTHER";
    var srcResp = http.get(srcUrl, { headers: MP_HEADERS, timeoutMs: timeoutMs });
    if (srcResp.status < 200 || srcResp.status >= 300 || !srcResp.body) {
      return null;
    }
    var sr = srcResp.json();
    if (!sr || !sr.enc) return null;

    var decResp = http.post(ENCDEC_API + "/dec-megaplay", {
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({ text: sr.enc }),
      timeoutMs: 6000
    });
    if (decResp.status < 200 || decResp.status >= 300 || !decResp.body) {
      return null;
    }
    var dec = decResp.json();
    if (!dec || dec.status !== 200 || !dec.result) return null;

    var res = dec.result;
    var streamUrl = "";
    if (res.file) {
      streamUrl = String(res.file);
    } else if (res.sources && !Array.isArray(res.sources) && res.sources.file) {
      streamUrl = String(res.sources.file);
    } else if (Array.isArray(res.sources) && res.sources[0] && res.sources[0].file) {
      streamUrl = String(res.sources[0].file);
    }
    if (!streamUrl) return null;

    var subs = [];
    var seenSub = {};
    var tracks = Array.isArray(sr.tracks) ? sr.tracks : [];
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (!t || !t.file) continue;
      if (String(t.kind || "").toLowerCase() === "thumbnails") continue;
      var subUrl = String(t.file).trim();
      if (!subUrl || seenSub[subUrl]) continue;
      seenSub[subUrl] = true;
      var lang = normalizeLang(t.label || t.lang);
      subs.push({
        url: subUrl,
        lang: lang,
        label: String(t.label || lang)
      });
    }
    subs.sort(function (a, b) {
      return subPriority(a) - subPriority(b);
    });

    return {
      url: streamUrl,
      quality: 0,
      qualityLabel: "Auto",
      server: mode === "dub" ? "MegaPlay Dub" : "MegaPlay Sub",
      format: "hls",
      audio: mode === "dub" ? "Dub" : "Sub",
      headers: {
        "Referer": MEGAPLAY_BASE + "/",
        "Origin": MEGAPLAY_BASE,
        "User-Agent": UA
      },
      subtitles: subs
    };
  }

  plugin.register({
    apiVersion: 1,
    id: "megaplay",
    name: "MegaPlay",
    version: "1.0.0",
    lang: "en",
    categories: ["anime"],
    capabilities: {
      home: true
    },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(type: ANIME, sort: TRENDING_DESC) { id title { romaji english native } seasonYear coverImage { large } } } }";
      var data = anilistQuery(q, { page: p });
      var pageObj = data && data.Page;
      var items = mapAniListMediaList(pageObj && pageObj.media);
      var hasNext = pageObj && pageObj.pageInfo && pageObj.pageInfo.hasNextPage;
      return { items: items, nextPage: hasNext ? String(p + 1) : "" };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($search: String, $page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(type: ANIME, search: $search, sort: SEARCH_MATCH) { id title { romaji english native } seasonYear coverImage { large } } } }";
      var data = anilistQuery(q, { search: String(query || "").trim(), page: p });
      var pageObj = data && data.Page;
      var items = mapAniListMediaList(pageObj && pageObj.media);
      var hasNext = pageObj && pageObj.pageInfo && pageObj.pageInfo.hasNextPage;
      return { items: items, nextPage: hasNext ? String(p + 1) : "" };
    },

    getDetails: function (mediaId) {
      var idNum = parseInt(mediaId, 10);
      if (!idNum) throw new PluginError("NOT_FOUND", "Invalid AniList ID: " + mediaId);
      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { romaji english native } seasonYear description genres coverImage { large } } }";
      var data = anilistQuery(q, { id: idNum });
      var m = data && data.Media;
      if (!m) throw new PluginError("NOT_FOUND", "Anime not found on AniList: " + mediaId);

      var az = fetchAniZip(idNum, 3500);
      var imdbId = (az && az.mappings && az.mappings.imdb_id) ? String(az.mappings.imdb_id) : "";

      return {
        id: String(m.id),
        imdbId: imdbId,
        malId: m.idMal || 0,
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
      if (!idNum) throw new PluginError("NOT_FOUND", "Invalid AniList ID: " + mediaId);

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
      var malId = resolveMalId(mediaId);
      if (!malId) {
        throw new PluginError("NOT_FOUND", "MAL ID not found for " + mediaId);
      }
      var epNum = parseInt(String(episodeKey || "1"), 10) || 1;

      var streams = [];
      var seen = {};
      function addStream(s) {
        if (s && s.url && !seen[s.url]) {
          seen[s.url] = true;
          streams.push(s);
        }
      }

      try {
        addStream(resolveMode(malId, epNum, "sub", 6500));
      } catch (_e1) {}

      try {
        addStream(resolveMode(malId, epNum, "dub", 4500));
      } catch (_e2) {}

      if (!streams.length) {
        throw new PluginError("NOT_FOUND", "No MegaPlay streams available for episode " + epNum);
      }
      return streams;
    }
  });
})();
