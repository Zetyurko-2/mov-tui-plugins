// @description Re:Anime - 1080p HLS anime streaming (Sub & Dub) with soft subtitles via AniList metadata

(function () {
  var ANILIST_API = "https://graphql.anilist.co";
  var ANIZIP_API = "https://api.ani.zip/mappings";
  var PROXY_BASE = "https://reanime.sharky.systems";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  function anilistQuery(query, variables) {
    var resp = http.post(ANILIST_API, {
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": UA
      },
      body: JSON.stringify({ query: query, variables: variables || {} }),
      timeoutMs: 9000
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

  function getJson(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, {
      headers: {
        "Accept": "application/json",
        "User-Agent": UA
      },
      timeoutMs: timeoutMs || 9000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "Re:Anime HTTP " + resp.status);
    }
    return JSON.parse(resp.body);
  }

  function fetchAniZipImdb(alId) {
    try {
      var data = getJson(ANIZIP_API + "?anilist_id=" + url.encode(String(alId)), 3500);
      if (data && data.mappings && data.mappings.imdb_id) {
        return String(data.mappings.imdb_id);
      }
    } catch (_e) {}
    return "";
  }

  function pickTitle(titleObj) {
    if (!titleObj) return "Unknown";
    return titleObj.english || titleObj.romaji || titleObj.native || "Unknown";
  }

  function stripHtml(text) {
    if (!text) return "";
    return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  function parseQualityNum(qStr) {
    if (!qStr) return 1080;
    var m = String(qStr).match(/(\d{3,4})/);
    return m ? (parseInt(m[1], 10) || 1080) : 1080;
  }

  function mapSubtitles(subs) {
    var out = [];
    if (!subs || !subs.length) return out;
    for (var i = 0; i < subs.length; i++) {
      var s = subs[i];
      if (!s || !s.url) continue;
      var raw = String(s.language || s.id || "en").toLowerCase();
      var code = raw.split("-")[0];
      if (raw.indexOf("indones") !== -1 || code === "ind" || code === "id") code = "id";
      else if (raw.indexOf("english") !== -1 || code === "eng" || code === "en") code = "en";
      else if (raw.indexOf("span") !== -1 || code === "spa") code = "es";
      else if (raw.indexOf("portug") !== -1 || code === "por") code = "pt";
      else if (raw.indexOf("french") !== -1 || code === "fre" || code === "fra") code = "fr";
      else if (raw.indexOf("german") !== -1 || code === "ger" || code === "deu") code = "de";
      else if (raw.indexOf("arab") !== -1 || code === "ara") code = "ar";
      out.push({
        url: s.url,
        lang: code || "en",
        label: s.language || s.id || "Subtitle"
      });
    }
    return out;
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

  plugin.register({
    apiVersion: 1,
    id: "reanime",
    name: "Re:Anime",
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
      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { english romaji native } coverImage { large } description(asHtml: false) genres seasonYear } }";
      var data = anilistQuery(q, { id: idNum });
      var m = data && data.Media;
      if (!m) throw new PluginError("NOT_FOUND", "Anime not found on AniList: " + mediaId);
      return {
        id: String(m.id),
        imdbId: fetchAniZipImdb(idNum),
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

      var malId = "";
      try {
        var q = "query ($id: Int) { Media(id: $id, type: ANIME) { idMal } }";
        var al = anilistQuery(q, { id: idNum });
        if (al && al.Media && al.Media.idMal) {
          malId = String(al.Media.idMal);
        }
      } catch (_e) {}

      var qs = "anilistId=" + url.encode(String(idNum)) +
        (malId ? "&malId=" + url.encode(malId) : "") +
        "&lang=sub";
      var data = getJson(PROXY_BASE + "/api/episodes?" + qs);
      if (!data || !data.ok || !data.episodes || !data.episodes.length) {
        return { items: [], nextPage: "" };
      }

      var items = [];
      for (var i = 0; i < data.episodes.length; i++) {
        var ep = data.episodes[i];
        var epNum = parseInt(ep.number, 10) || (i + 1);
        items.push({
          episodeKey: String(ep.number),
          seasonNum: 1,
          episodeNum: epNum,
          title: ep.title || ("Episode " + ep.number)
        });
      }
      return { items: items, nextPage: "" };
    },

    getStreams: function (mediaId, episodeKey) {
      var streams = [];
      var seenUrls = {};
      var basePath = PROXY_BASE + "/api/resolve/ani/" + url.encode(String(mediaId)) + "/" + url.encode(String(episodeKey));

      var subData = null;
      try {
        subData = getJson(basePath + "/sub", 9000);
      } catch (_e) {}

      if (subData && subData.ok && subData.streamUrl) {
        seenUrls[subData.streamUrl] = true;
        var qNum = parseQualityNum(subData.quality);
        var srvName = subData.server || "HD-1";
        streams.push({
          url: subData.streamUrl,
          quality: qNum,
          qualityLabel: subData.quality || (qNum + "p"),
          server: "Re:Anime " + srvName + " (Sub)",
          format: "hls",
          audio: "Sub",
          subtitles: mapSubtitles(subData.subtitles)
        });

        var servers = subData.servers || [];
        var altTried = 0;
        for (var i = 0; i < servers.length && altTried < 1; i++) {
          var sName = servers[i];
          if (!sName || sName === srvName) continue;
          altTried++;
          try {
            var alt = getJson(basePath + "/sub?server=" + url.encode(sName), 4500);
            if (alt && alt.ok && alt.streamUrl && !seenUrls[alt.streamUrl]) {
              seenUrls[alt.streamUrl] = true;
              var altQ = parseQualityNum(alt.quality);
              streams.push({
                url: alt.streamUrl,
                quality: altQ,
                qualityLabel: alt.quality || (altQ + "p"),
                server: "Re:Anime " + (alt.server || sName) + " (Sub)",
                format: "hls",
                audio: "Sub",
                subtitles: mapSubtitles(alt.subtitles)
              });
            }
          } catch (_e2) {}
        }
      }

      try {
        var dubData = getJson(basePath + "/dub", 4500);
        if (dubData && dubData.ok && dubData.streamUrl && !seenUrls[dubData.streamUrl]) {
          seenUrls[dubData.streamUrl] = true;
          var dubQ = parseQualityNum(dubData.quality);
          streams.push({
            url: dubData.streamUrl,
            quality: dubQ,
            qualityLabel: dubData.quality || (dubQ + "p"),
            server: "Re:Anime " + (dubData.server || "HD-1") + " (Dub)",
            format: "hls",
            audio: "Dub",
            subtitles: mapSubtitles(dubData.subtitles)
          });
        }
      } catch (_e3) {}

      if (!streams.length) {
        throw new PluginError("NOT_FOUND", "No Re:Anime streams available for episode " + episodeKey);
      }
      return streams;
    }
  });
})();
