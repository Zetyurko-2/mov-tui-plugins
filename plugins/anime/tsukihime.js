// @description TsukiHime - Multi-tracker anime torrent aggregator (Nyaa, nekoBT, TokyoToshokan) with AniList metadata

(function () {
  var TSUKIHIME_API = "https://api.tsukihime.org/v1";
  var ANILIST_API = "https://graphql.anilist.co";
  var ANIZIP_API = "https://api.ani.zip/mappings";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
  var TRACKERS = [
    "http://nyaa.tracker.wf:7777/announce",
    "udp://open.stealth.si:80/announce",
    "udp://tracker.opentrackr.org:1337/announce",
    "https://tracker.nekobt.to/api/tracker/public/announce"
  ];
  var JUNK_EXT_RE = /\.(zip|rar|7z|tar|gz|pdf|epub|cbz|cbr|flac|mp3|wav|mka|ass|srt)$/i;
  var JUNK_NAME_RE = /\b(subs?\+fonts?|fonts?\s*pack|soundtrack|\bost\b|scans?|booklet|mini\s*anime|ncop\d*|nced\d*|creditless)\b/i;
  var VIDEO_RES_RE = /\b(2160p|1440p|1080p|720p|480p|360p|4k|bdrip|bluray|web-?dl|webrip|hevc|x265|x264|av1)\b|\.(mkv|mp4|avi|m4v|webm)$/i;
  var BATCH_RE = /\b(?:batch|complete|seasons?|s\d{1,2}\b(?![eE]\d)|\d{1,3}\s*[-~]\s*\d{1,3}|vol(?:ume)?|bd\s?box)\b/i;

  function getJson(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, {
      headers: {
        "Accept": "application/json",
        "User-Agent": UA
      },
      timeoutMs: timeoutMs || 9000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "TsukiHime HTTP " + resp.status);
    }
    return JSON.parse(resp.body);
  }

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
      return getJson(ANIZIP_API + "?anilist_id=" + url.encode(String(alId)), timeoutMs || 3500);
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

  function mapAniListList(mediaList) {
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

  function parseQuality(name) {
    if (!name) return 1080;
    var s = String(name).toLowerCase();
    if (/2160p|4k/.test(s)) return 2160;
    if (/1440p/.test(s)) return 1440;
    if (/1080p/.test(s)) return 1080;
    if (/720p/.test(s)) return 720;
    if (/480p/.test(s)) return 480;
    return 1080;
  }

  function formatSize(bytes) {
    var b = Number(bytes) || 0;
    if (b <= 0) return "";
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(0) + " MB";
    return (b / 1024).toFixed(0) + " KB";
  }

  function sourceTag(t) {
    if (t.nyaa_id > 0) return "Nyaa";
    if (t.nekobt_id > 0) return "nekoBT";
    if (t.tt_id > 0) return "TT";
    return "TsukiHime";
  }

  function buildMagnet(btih, name, extraTrackers) {
    var m = "magnet:?xt=urn:btih:" + btih;
    if (name) m += "&dn=" + url.encode(name);
    var seen = {};
    var i;
    if (extraTrackers && extraTrackers.length) {
      for (i = 0; i < extraTrackers.length; i++) {
        var tr = extraTrackers[i] && extraTrackers[i].url;
        if (tr && !seen[tr]) {
          seen[tr] = true;
          m += "&tr=" + url.encode(tr);
        }
      }
    }
    for (i = 0; i < TRACKERS.length; i++) {
      if (!seen[TRACKERS[i]]) {
        seen[TRACKERS[i]] = true;
        m += "&tr=" + url.encode(TRACKERS[i]);
      }
    }
    return m;
  }

  function isValidVideoTorrent(t) {
    if (!t || !t.btih || t.is_adult === 1) return false;
    var name = String(t.name || "");
    if (!name) return false;
    if (JUNK_EXT_RE.test(name)) return false;
    if (JUNK_NAME_RE.test(name) && !VIDEO_RES_RE.test(name)) return false;
    return true;
  }

  function isBatchTorrent(t) {
    if (!t) return false;
    if (t.episode_no === null || t.episode_no === undefined) return true;
    if ((t.filecount || 0) > 1) return true;
    return BATCH_RE.test(t.name || "");
  }

  function batchCoversEpisode(name, targetEp) {
    var s = String(name || "");
    // Check explicit Vol/Ep numeric ranges (avoid matching resolutions/years)
    var cleaned = s.replace(/\b(?:2160p|1440p|1080p|720p|480p|10-?bit|x264|x265|h\.?264|h\.?265|2\.0|5\.1|7\.1)\b/gi, " ");
    cleaned = cleaned.replace(/\b(?:19|20)\d{2}\b/g, " ");
    var volMatch = cleaned.match(/\bvol(?:ume)?\s*0*(\d{1,3})\s*[-~]\s*0*(\d{1,3})\b/i);
    if (volMatch) {
      var vs = parseInt(volMatch[1], 10);
      var ve = parseInt(volMatch[2], 10);
      if (ve >= vs && (ve - vs) <= 100 && (targetEp < vs || targetEp > ve)) {
        return false;
      }
    }
    var rangeMatch = cleaned.match(/(?:^|[\s\[\(\-])0*(\d{1,3})\s*[-~]\s*0*(\d{1,3})(?:$|[\s\]\)])/);
    if (rangeMatch) {
      var rs = parseInt(rangeMatch[1], 10);
      var re = parseInt(rangeMatch[2], 10);
      if (re >= rs && (re - rs) <= 200 && (targetEp < rs || targetEp > re)) {
        return false;
      }
    }
    return true;
  }

  function fetchAnimeInfo(alId) {
    try {
      var info = getJson(TSUKIHIME_API + "/animes/anilist/" + alId, 5000);
      if (info && info.id) return info;
    } catch (_e) {}
    return null;
  }

  plugin.register({
    apiVersion: 1,
    id: "tsukihime",
    name: "TsukiHime (Nyaa/nekoBT/TT)",
    version: "1.1.0",
    lang: "en",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(type: ANIME, sort: TRENDING_DESC) { id title { english romaji native } coverImage { large } seasonYear } } }";
      var data = anilistQuery(q, { page: p });
      var pg = data && data.Page;
      return {
        items: mapAniListList(pg && pg.media),
        nextPage: (pg && pg.pageInfo && pg.pageInfo.hasNextPage) ? String(p + 1) : ""
      };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($search: String, $page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(search: $search, type: ANIME, sort: SEARCH_MATCH) { id title { english romaji native } coverImage { large } seasonYear } } }";
      var data = anilistQuery(q, { search: query, page: p });
      var pg = data && data.Page;
      return {
        items: mapAniListList(pg && pg.media),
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

      var info = fetchAnimeInfo(idNum);
      var indexedNote = info
        ? ("[TsukiHime ID: " + info.id + " (Nyaa/nekoBT/TokyoToshokan)]")
        : "[TsukiHime: Title search fallback]";

      var az = fetchAniZip(idNum, 3500);
      var imdbId = (az && az.mappings && az.mappings.imdb_id) ? String(az.mappings.imdb_id) : "";

      return {
        id: String(m.id),
        imdbId: imdbId,
        title: pickTitle(m.title),
        mediaType: "anime",
        posterUrl: (m.coverImage && m.coverImage.large) || "",
        year: m.seasonYear || 0,
        synopsis: indexedNote + "\n\n" + stripHtml(m.description),
        genres: m.genres || []
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var idNum = parseInt(mediaId, 10);
      if (!idNum) throw new PluginError("INVALID_ID", "Invalid AniList ID: " + mediaId);

      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { title { english romaji } episodes format nextAiringEpisode { episode } } }";
      var alData = anilistQuery(q, { id: idNum });
      var m = alData && alData.Media;
      if (!m) throw new PluginError("NOT_FOUND", "Anime not found on AniList: " + mediaId);

      var info = fetchAnimeInfo(idNum);
      var hasTorrents = false;
      if (info && info.id) {
        try {
          var check = getJson(TSUKIHIME_API + "/animes/" + info.id + "?limit=10&offset=0", 5000);
          var list = (check && check.results) || [];
          for (var c = 0; c < list.length; c++) {
            if (isValidVideoTorrent(list[c])) {
              hasTorrents = true;
              break;
            }
          }
        } catch (_e) {}
      } else {
        var titleQuery = (m.title && (m.title.english || m.title.romaji)) || "";
        if (titleQuery) {
          try {
            var sr = getJson(TSUKIHIME_API + "/search/torrents?q=" + url.encode(titleQuery) + "&limit=15&offset=0", 5000);
            var sList = (sr && sr.results) || [];
            for (var s = 0; s < sList.length; s++) {
              if (isValidVideoTorrent(sList[s])) {
                hasTorrents = true;
                break;
              }
            }
          } catch (_e2) {}
        }
      }
      if (!hasTorrents) return { items: [], nextPage: "" };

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

      var isSingleMovie = (m.format === "MOVIE" && total === 1);
      var items = [];
      for (var n = 1; n <= total; n++) {
        var epInfo = azEps[String(n)];
        var epTitle = "";
        if (epInfo && epInfo.title) {
          epTitle = epInfo.title.en || epInfo.title["x-jat"] || "";
        }
        if (!epTitle && isSingleMovie) {
          epTitle = "Movie";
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
      var idNum = parseInt(mediaId, 10);
      if (!idNum) throw new PluginError("INVALID_ID", "Invalid AniList ID: " + mediaId);
      var targetEp = parseInt(episodeKey, 10) || 1;
      var epPad = targetEp < 10 ? ("0" + targetEp) : String(targetEp);

      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { title { english romaji } } }";
      var alData = anilistQuery(q, { id: idNum });
      var m = alData && alData.Media;
      var shortTitle = "";
      if (m && m.title) {
        var rawTitle = m.title.romaji || m.title.english || "";
        shortTitle = rawTitle.split(/[:\-]|Season/i)[0].trim() || rawTitle;
      }

      var info = fetchAnimeInfo(idNum);
      var combined = [];
      var seenBtih = {};

      function collect(list, requireEpMatch) {
        for (var i = 0; i < (list || []).length; i++) {
          var t = list[i];
          if (!isValidVideoTorrent(t)) continue;
          if (info && info.id && t.anime && t.anime.id && t.anime.id !== info.id) {
            continue;
          }
          var batch = isBatchTorrent(t);
          if (batch) {
            if (requireEpMatch) continue;
            if (!batchCoversEpisode(t.name, targetEp)) continue;
          } else {
            if (t.episode_no !== targetEp) continue;
          }

          var hash = String(t.btih).toLowerCase();
          if (seenBtih[hash]) continue;
          seenBtih[hash] = true;
          combined.push({ t: t, isSingleEp: !batch });
        }
      }

      if (info && info.id) {
        try {
          var byAnime = getJson(TSUKIHIME_API + "/animes/" + info.id + "?limit=100&offset=0", 7000);
          collect(byAnime && byAnime.results, false);
        } catch (_e1) {}
      }

      if (shortTitle) {
        try {
          var bySearch = getJson(
            TSUKIHIME_API + "/search/torrents?q=" + url.encode(shortTitle + " " + epPad) + "&limit=30&offset=0",
            7000
          );
          collect(bySearch && bySearch.results, true);
        } catch (_e2) {}
      }

      var streams = [];
      for (var j = 0; j < combined.length; j++) {
        var entry = combined[j];
        var tr = entry.t;
        var quality = parseQuality(tr.name);
        var sizeStr = formatSize(tr.totalsize);
        var shortName = tr.name || "Torrent";
        if (shortName.length > 76) shortName = shortName.slice(0, 73) + "...";
        var tag = entry.isSingleEp ? ("[Ep " + epPad + "]") : "[Batch]";
        var label = tag + " " + shortName + (sizeStr ? " (" + sizeStr + ")" : "") + " [" + sourceTag(tr) + "]";

        streams.push({
          url: buildMagnet(tr.btih, tr.name, tr.trackers),
          infoHash: String(tr.btih),
          seasonNum: 1,
          episodeNum: targetEp,
          quality: quality,
          qualityLabel: quality + "p",
          server: label,
          format: "torrent",
          _isSingle: entry.isSingleEp,
          _size: tr.totalsize || 0
        });
      }

      streams.sort(function (a, b) {
        if (a._isSingle !== b._isSingle) return a._isSingle ? -1 : 1;
        if (b.quality !== a.quality) return b.quality - a.quality;
        return b._size - a._size;
      });
      if (streams.length > 30) streams = streams.slice(0, 30);
      for (var k = 0; k < streams.length; k++) {
        delete streams[k]._isSingle;
        delete streams[k]._size;
      }
      return streams;
    }
  });
})();
