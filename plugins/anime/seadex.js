// @description SeaDex (releases.moe) - Curated best anime torrent releases paired with AniList metadata

(function () {
  var SEADEX_API = "https://releases.moe/api/collections/entries/records";
  var ANILIST_API = "https://graphql.anilist.co";
  var ANIZIP_API = "https://api.ani.zip/mappings";
  var TRACKERS = [
    "http://nyaa.tracker.wf:7777/announce",
    "udp://open.stealth.si:80/announce",
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://exodus.desync.com:6969/announce"
  ];
  var HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json"
  };

  var VIDEO_EXT_RE = /\.(mkv|mp4|m4v|avi|webm|ts)$/i;
  var EXTRA_RE = /(?:^|[\s._\-\[\(/\\])(ncop\d*|nced\d*|op\d+[a-z]?|ed\d+[a-z]?|creditless|pv\d*|cm\d*|trailer|menu|preview|sample|teaser|bonus|featurette|ova|sp\d+|specials?)(?:$|[\s._\-\]\)/\\])/i;

  function getJson(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, { headers: HEADERS, timeoutMs: timeoutMs || 10000 });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "SeaDex HTTP " + resp.status);
    }
    return JSON.parse(resp.body);
  }

  function anilistQuery(query, variables) {
    var resp = http.post(ANILIST_API, {
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": HEADERS["User-Agent"]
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

  function buildMagnet(infoHash, displayName) {
    var magnet = "magnet:?xt=urn:btih:" + infoHash;
    if (displayName) {
      magnet += "&dn=" + url.encode(displayName);
    }
    for (var i = 0; i < TRACKERS.length; i++) {
      magnet += "&tr=" + url.encode(TRACKERS[i]);
    }
    return magnet;
  }

  function inferQuality(files) {
    if (!files || !files.length) return 1080;
    var name = files[0].name || "";
    if (/2160p|4k/i.test(name)) return 2160;
    if (/1440p/i.test(name)) return 1440;
    if (/1080p/i.test(name)) return 1080;
    if (/720p/i.test(name)) return 720;
    if (/480p/i.test(name)) return 480;
    return 1080;
  }

  function getRegularVideoFiles(files) {
    var out = [];
    for (var i = 0; i < (files || []).length; i++) {
      var f = files[i];
      if (!f || !f.name) continue;
      if (!VIDEO_EXT_RE.test(f.name)) continue;
      if (EXTRA_RE.test(f.name)) continue;
      out.push(f);
    }
    return out;
  }

  function fileMatchesEpisode(fileName, targetEp) {
    if (!fileName) return false;
    var base = String(fileName).replace(/\.[^.]+$/, "");
    base = base.replace(/\[[0-9a-fA-F]{8}\]/g, " ");
    base = base.replace(/\b(?:2160p|1440p|1080p|720p|480p|360p|4k|10-?bit|8-?bit|x264|x265|h\.?264|h\.?265|hevc|av1|avc|vp9)\b/gi, " ");
    base = base.replace(/\b(?:19|20)\d{2}\b/g, " ");

    var m = base.match(/s\d{1,2}e0*(\d{1,4})/i);
    if (m) return parseInt(m[1], 10) === targetEp;

    m = base.match(/\s+-\s+0*(\d{1,4})(?:v\d+)?(?:\s|$|\[|\()/i);
    if (m) return parseInt(m[1], 10) === targetEp;

    m = base.match(/(?:^|[\s._\-\[\(])(?:ep?|episode)[\s._-]?0*(\d{1,4})(?:v\d+)?(?:$|[\s._\-\]\)])/i);
    if (m) return parseInt(m[1], 10) === targetEp;

    return false;
  }

  function deduplicateTorrents(trs) {
    var out = [];
    var seen = {};
    for (var i = 0; i < (trs || []).length; i++) {
      var tr = trs[i];
      if (!tr || !tr.infoHash) continue;
      var ih = String(tr.infoHash).toLowerCase();
      if (seen[ih]) continue;
      seen[ih] = true;
      out.push(tr);
    }
    return out;
  }

  plugin.register({
    apiVersion: 1,
    id: "seadex",
    name: "SeaDex (Releases.moe)",
    version: "1.1.0",
    lang: "en",
    categories: ["anime"],
    capabilities: { home: true },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var sd = getJson(SEADEX_API + "?sort=-updated&perPage=20&page=" + p);
      var alIds = [];
      for (var i = 0; i < (sd.items || []).length; i++) {
        if (sd.items[i].alID) alIds.push(sd.items[i].alID);
      }
      if (!alIds.length) return { items: [], nextPage: "" };

      var q = "query ($ids: [Int]) { Page(perPage: 25) { media(id_in: $ids, type: ANIME) { id title { english romaji native } coverImage { large } seasonYear } } }";
      var data = anilistQuery(q, { ids: alIds });
      var byId = {};
      var mediaList = (data && data.Page && data.Page.media) || [];
      for (var j = 0; j < mediaList.length; j++) {
        byId[mediaList[j].id] = mediaList[j];
      }

      var items = [];
      for (var k = 0; k < alIds.length; k++) {
        var m = byId[alIds[k]];
        if (!m) continue;
        items.push({
          id: String(m.id),
          title: pickTitle(m.title),
          posterUrl: (m.coverImage && m.coverImage.large) || "",
          mediaType: "anime",
          year: m.seasonYear || 0
        });
      }
      return {
        items: items,
        nextPage: p < (sd.totalPages || 1) ? String(p + 1) : ""
      };
    },

    search: function (query, page) {
      var p = parseInt(page || "1", 10) || 1;
      var q = "query ($search: String, $page: Int) { Page(page: $page, perPage: 20) { pageInfo { hasNextPage } media(search: $search, type: ANIME, sort: SEARCH_MATCH) { id title { english romaji native } coverImage { large } seasonYear } } }";
      var data = anilistQuery(q, { search: query, page: p });
      var pg = data && data.Page;
      var mediaList = (pg && pg.media) || [];
      var items = [];
      for (var i = 0; i < mediaList.length; i++) {
        var m = mediaList[i];
        items.push({
          id: String(m.id),
          title: pickTitle(m.title),
          posterUrl: (m.coverImage && m.coverImage.large) || "",
          mediaType: "anime",
          year: m.seasonYear || 0
        });
      }
      return {
        items: items,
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

      var sd = getJson(SEADEX_API + "?filter=" + url.encode("(alID=" + idNum + ")") + "&expand=trs");
      var rawTrs = (sd.items && sd.items.length && sd.items[0].expand && sd.items[0].expand.trs) || [];
      var trs = deduplicateTorrents(rawTrs);

      var synopsis = stripHtml(m.description);
      if (trs.length > 0) {
        synopsis = "[SeaDex: " + trs.length + " curated torrent(s)]\n\n" + synopsis;
      } else {
        synopsis = "[No SeaDex entry indexed for this title yet]\n\n" + synopsis;
      }

      var az = fetchAniZip(idNum, 3500);
      var imdbId = (az && az.mappings && az.mappings.imdb_id) ? String(az.mappings.imdb_id) : "";

      return {
        id: String(m.id),
        imdbId: imdbId,
        title: pickTitle(m.title),
        posterUrl: (m.coverImage && m.coverImage.large) || "",
        mediaType: "anime",
        year: m.seasonYear || 0,
        synopsis: synopsis,
        genres: m.genres || []
      };
    },

    getEpisodes: function (mediaId, page) {
      var p = parseInt(page || "1", 10) || 1;
      if (p > 1) return { items: [], nextPage: "" };
      var idNum = parseInt(mediaId, 10);
      if (!idNum) throw new PluginError("INVALID_ID", "Invalid AniList ID: " + mediaId);

      var sd = getJson(SEADEX_API + "?filter=" + url.encode("(alID=" + idNum + ")") + "&expand=trs");
      var rawTrs = (sd.items && sd.items.length && sd.items[0].expand && sd.items[0].expand.trs) || [];
      var trs = deduplicateTorrents(rawTrs);
      if (!trs.length) {
        return { items: [], nextPage: "" };
      }

      var q = "query ($id: Int) { Media(id: $id, type: ANIME) { episodes format nextAiringEpisode { episode } } }";
      var alData = anilistQuery(q, { id: idNum });
      var m = alData && alData.Media;

      var az = fetchAniZip(idNum, 4000);
      var azEps = (az && az.episodes) || {};

      var total = 0;
      if (m && m.nextAiringEpisode && m.nextAiringEpisode.episode > 1) {
        total = m.nextAiringEpisode.episode - 1;
      } else if (m && m.episodes && m.episodes > 0) {
        total = m.episodes;
      } else {
        var maxAz = 0;
        var azKeys = Object.keys(azEps);
        for (var k = 0; k < azKeys.length; k++) {
          var kn = parseInt(azKeys[k], 10);
          if (kn > maxAz) maxAz = kn;
        }
        var maxFiles = 0;
        for (var i = 0; i < trs.length; i++) {
          var vCount = getRegularVideoFiles(trs[i].files).length;
          if (vCount > maxFiles) maxFiles = vCount;
        }
        total = maxAz || maxFiles || ((m && m.format === "MOVIE") ? 1 : 12);
      }

      var isSingleMovie = (m && m.format === "MOVIE" && total === 1);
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
      var targetEp = parseInt(episodeKey, 10) || 1;
      var sd = getJson(SEADEX_API + "?filter=" + url.encode("(alID=" + idNum + ")") + "&expand=trs");
      var rawTrs = (sd.items && sd.items.length && sd.items[0].expand && sd.items[0].expand.trs) || [];
      var trs = deduplicateTorrents(rawTrs);
      var streams = [];

      for (var i = 0; i < trs.length; i++) {
        var tr = trs[i];
        var vFiles = getRegularVideoFiles(tr.files);
        var matchedFile = null;

        if (vFiles.length > 0) {
          for (var fIdx = 0; fIdx < vFiles.length; fIdx++) {
            if (fileMatchesEpisode(vFiles[fIdx].name, targetEp)) {
              matchedFile = vFiles[fIdx];
              break;
            }
          }
          if (!matchedFile && vFiles.length === 1 && targetEp === 1) {
            matchedFile = vFiles[0];
          }
          if (!matchedFile) {
            continue;
          }
        }

        var quality = inferQuality(matchedFile ? [matchedFile] : tr.files);
        var label = tr.releaseGroup || "Unknown";
        if (tr.isBest) label += " [Best]";
        if (tr.dualAudio) label += " [Dual Audio]";
        if (vFiles.length > 1) label += " [Batch]";
        if (tr.tracker) label += " (" + tr.tracker + ")";

        var dn = matchedFile ? matchedFile.name : ((tr.files && tr.files.length && tr.files[0].name) ? tr.files[0].name : tr.releaseGroup);
        streams.push({
          url: buildMagnet(tr.infoHash, dn),
          infoHash: String(tr.infoHash),
          fileName: matchedFile ? matchedFile.name : "",
          seasonNum: 1,
          episodeNum: targetEp,
          quality: quality,
          qualityLabel: quality + "p",
          server: label,
          format: "torrent",
          _isBest: !!tr.isBest,
          _dual: !!tr.dualAudio
        });
      }

      streams.sort(function (a, b) {
        if (a._isBest !== b._isBest) return a._isBest ? -1 : 1;
        if (a._dual !== b._dual) return a._dual ? -1 : 1;
        return b.quality - a.quality;
      });
      for (var j = 0; j < streams.length; j++) {
        delete streams[j]._isBest;
        delete streams[j]._dual;
      }
      return streams;
    }
  });
})();
