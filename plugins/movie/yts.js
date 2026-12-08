// @description YTS Torrents - High-seeder HD/4K movie torrents via YTS API

var YTS_BASES = [
    "https://movies-api.accel.li/api/v2",
    "https://yts.lt/api/v2",
    "https://yts.bz/api/v2"
  ];
  var CINEMETA = "https://v3-cinemeta.strem.io";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
  var TRACKERS = [
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "udp://exodus.desync.com:6969/announce",
    "udp://open.demonii.com:1337/announce",
    "udp://open.tracker.cl:1337/announce",
    "udp://tracker.dler.org:6969/announce",
    "udp://explodie.org:6969/announce",
    "udp://tracker.bittor.pw:1337/announce",
    "udp://tracker.qu.ax:6969/announce",
    "udp://tracker.nyaa.vc:6969/announce",
    "udp://tracker.ducks.party:1984/announce",
    "udp://tracker.peerfect.org:6969/announce"
  ];

  function getJson(targetUrl, timeoutMs) {
    var resp = http.get(targetUrl, {
      headers: {
        "Accept": "application/json",
        "User-Agent": UA
      },
      timeoutMs: timeoutMs || 9000
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new PluginError("HTTP_ERROR", "HTTP " + resp.status);
    }
    return JSON.parse(resp.body);
  }

  function ytsGet(pathAndQuery, timeoutMs) {
    var lastErr = null;
    for (var i = 0; i < YTS_BASES.length; i++) {
      try {
        var data = getJson(YTS_BASES[i] + pathAndQuery, timeoutMs || 8000);
        if (data && data.status === "ok") {
          return data.data || {};
        }
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    throw new PluginError("API_ERROR", "YTS API unavailable");
  }

  function normTitle(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[\x27\u2019\x60:!?.,\-_/\\()[\]]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function titlesMatch(a, b) {
    var na = normTitle(a);
    var nb = normTitle(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    var ta = na.split(" ");
    var tb = nb.split(" ");
    var setB = {};
    var i;
    for (i = 0; i < tb.length; i++) {
      if (tb[i].length > 1 || ta.length === 1) setB[tb[i]] = true;
    }
    var matched = 0;
    var needed = 0;
    for (i = 0; i < ta.length; i++) {
      if (ta[i].length <= 1 && ta.length > 1) continue;
      needed++;
      if (setB[ta[i]]) matched++;
    }
    return needed > 0 && matched === needed;
  }

  function parseQuality(qStr) {
    var s = String(qStr || "").toLowerCase();
    if (s.indexOf("2160") >= 0 || s.indexOf("4k") >= 0) return 2160;
    if (s.indexOf("1440") >= 0) return 1440;
    if (s.indexOf("1080") >= 0) return 1080;
    if (s.indexOf("720") >= 0) return 720;
    if (s.indexOf("480") >= 0) return 480;
    return 1080;
  }

  function buildMagnet(hash, name) {
    var m = "magnet:?xt=urn:btih:" + String(hash).toLowerCase();
    if (name) m += "&dn=" + url.encode(name);
    for (var i = 0; i < TRACKERS.length; i++) {
      m += "&tr=" + url.encode(TRACKERS[i]);
    }
    return m;
  }

  function parseTarget(mediaID) {
    var raw = String(mediaID || "").trim();
    if (raw.indexOf("agg|") === 0) {
      var parts = raw.split("|");
      return {
        mType: parts[1] || "movie",
        imdbId: parts[2] || "",
        year: parseInt(parts[3] || "0", 10) || 0,
        title: parts.slice(4).join("|").trim()
      };
    }
    var mType = "movie";
    var idPart = raw;
    if (raw.indexOf("|") > 0) {
      var seg = raw.split("|");
      mType = seg[0] || "movie";
      idPart = seg[1] || raw;
    }
    var imdbMatch = idPart.match(/(tt\d{5,})/i);
    var ytsMatch = idPart.match(/^yts:(\d+)$/i);
    return {
      mType: mType,
      imdbId: imdbMatch ? imdbMatch[1] : "",
      ytsId: ytsMatch ? parseInt(ytsMatch[1], 10) : 0,
      year: 0,
      title: ""
    };
  }

  function mapMovieList(movies) {
    var out = [];
    for (var i = 0; i < (movies || []).length; i++) {
      var m = movies[i];
      if (!m) continue;
      var id = m.imdb_code ? ("movie|" + m.imdb_code) : ("movie|yts:" + m.id);
      out.push({
        id: id,
        title: m.title_english || m.title || "Unknown",
        mediaType: "movie",
        posterUrl: m.medium_cover_image || m.large_cover_image || "",
        year: m.year || 0
      });
    }
    return out;
  }

plugin.register({

    apiVersion: 1,
    id: "yts",
    name: "YTS Torrents",
    version: "1.0.0",
    lang: "en",
    categories: ["movie"],
    capabilities: {
      home: true,
      subtitles: false
    },

    getHome: function (page) {
      var p = parseInt(page || "1", 10) || 1;
      var d = ytsGet("/list_movies.json?sort_by=download_count&limit=25&page=" + p);
      var items = mapMovieList(d.movies);
      return {
        items: items,
        nextPage: items.length >= 25 ? String(p + 1) : ""
      };
    },

    search: function (query, page) {
      var q = String(query || "").trim();
      if (!q) return { items: [] };
      var p = parseInt(page || "1", 10) || 1;
      var d = ytsGet("/list_movies.json?query_term=" + url.encode(q) + "&limit=25&page=" + p);
      var items = mapMovieList(d.movies);
      return {
        items: items,
        nextPage: items.length >= 25 ? String(p + 1) : ""
      };
    },

    getDetails: function (mediaID) {
      var target = parseTarget(mediaID);
      var movie = null;
      if (target.ytsId > 0) {
        var d1 = ytsGet("/movie_details.json?movie_id=" + target.ytsId);
        movie = d1.movie || null;
      } else if (target.imdbId) {
        var d2 = ytsGet("/list_movies.json?query_term=" + url.encode(target.imdbId));
        if (d2.movies && d2.movies.length) movie = d2.movies[0];
      }
      if (movie) {
        return {
          id: mediaID,
          imdbId: movie.imdb_code || target.imdbId || "",
          title: movie.title_english || movie.title || target.title || "Unknown",
          mediaType: "movie",
          posterUrl: movie.large_cover_image || movie.medium_cover_image || "",
          synopsis: movie.description_full || movie.summary || "",
          year: movie.year || target.year || 0,
          genres: movie.genres || []
        };
      }
      if (target.imdbId) {
        var cm = getJson(CINEMETA + "/meta/movie/" + url.encode(target.imdbId) + ".json");
        var meta = cm && cm.meta ? cm.meta : {};
        return {
          id: mediaID,
          imdbId: target.imdbId,
          title: meta.name || target.title || target.imdbId,
          mediaType: "movie",
          posterUrl: meta.poster || "",
          synopsis: meta.description || "",
          year: parseInt(String(meta.releaseInfo || "").slice(0, 4), 10) || 0,
          genres: meta.genres || []
        };
      }
      throw new PluginError("NOT_FOUND", "Movie not found on YTS");
    },

    getEpisodes: function (_mediaID, _page) {
      return {
        items: [{ episodeKey: "main", title: "Full Movie", seasonNum: 0, episodeNum: 0 }]
      };
    },

    getStreams: function (mediaID, _episodeKey) {
      var target = parseTarget(mediaID);
      if (target.mType && target.mType !== "movie") {
        return [];
      }
      var movie = null;
      if (target.ytsId > 0) {
        var d0 = ytsGet("/movie_details.json?movie_id=" + target.ytsId);
        movie = d0.movie || null;
      } else if (target.imdbId) {
        var d1 = ytsGet("/list_movies.json?query_term=" + url.encode(target.imdbId));
        if (d1.movies && d1.movies.length) movie = d1.movies[0];
      }
      if (!movie && target.title) {
        var cleanTitle = target.title.replace(/[\x27\u2019:!?.,\-_/\\]+/g, " ").replace(/\s+/g, " ").trim();
        var d2 = ytsGet("/list_movies.json?query_term=" + url.encode(cleanTitle) + "&limit=15");
        var cands = d2.movies || [];
        for (var i = 0; i < cands.length; i++) {
          var c = cands[i];
          if (!titlesMatch(target.title, c.title) && !titlesMatch(target.title, c.title_english)) continue;
          if (target.year > 0 && c.year > 0 && Math.abs(target.year - c.year) > 1) continue;
          movie = c;
          break;
        }
      }
      if (!movie || !movie.torrents || !movie.torrents.length) {
        return [];
      }
      var streams = [];
      for (var j = 0; j < movie.torrents.length; j++) {
        var t = movie.torrents[j];
        if (!t || !t.hash) continue;
        var seeds = parseInt(t.seeds, 10) || 0;
        if (seeds <= 0) continue;
        var q = parseQuality(t.quality);
        var qLabel = t.quality || (q + "p");
        var dn = (movie.title || target.title || "Movie") + " (" + (movie.year || target.year || "") + ") [" + qLabel + "] [YTS]";
        var parts = ["YTS", qLabel];
        if (t.type) parts.push(String(t.type).toUpperCase());
        if (t.video_codec) parts.push(t.video_codec);
        if (t.size) parts.push(t.size);
        parts.push("S:" + seeds);
        streams.push({
          url: buildMagnet(t.hash, dn),
          infoHash: String(t.hash).toLowerCase(),
          quality: q,
          qualityLabel: qLabel,
          server: parts.join(" • "),
          format: "torrent",
          fileName: dn + ".mp4",
          seeders: seeds,
          trackers: TRACKERS.slice()
        });
      }
      streams.sort(function (a, b) { return b.seeders - a.seeders; });
      return streams;
    }
});
