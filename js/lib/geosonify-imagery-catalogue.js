/*
  geosonify-imagery-catalogue.js  v1.2  — curated local historical imagery

  Loads js/lib/geosonify-imagery-catalogue.json (written by
  tools/imagery-catalogue-builder.html from tools/imagery-sources.txt) the
  first time it is asked for, and answers two questions fast:

    near(lat, lon)   the layers whose coverage contains that point — a test
                     against at most 16 latitude/longitude boxes per layer,
                     baked into the file; no network, well under a millisecond
    byUrl(url)       the catalogue entry for an imagery URL (as links carry it)

  Each entry: { r: region, l: label, y: year, u: URL, k: kind, b: [[s,w,n,e]…],
  a: attribution, al: the https address the attribution links to (v1.1),
  layer, zr: [minZoom, maxZoom], wms: {base, layers, version, crs, format,
  time}, blind }. Kinds: arcgis-tiles, arcgis-export, arcgis-layer,
  arcgis-image, wms, xyz.

  v1.1 (2026-11-26): `al` (the attribution links there). The National Library
  of Scotland's London five-foot plan was added and withdrawn on 27 Nov: its
  tile address did not serve (see tools/imagery-sources.txt).

  v1.3 (2026-11-27): NLS's London five-foot plan and OS six-inch map, served by
  MapTiler (keyed: the key is added to tile requests by map-manager.js only);
  a second credit, `a2` linked to `al2`.

  v1.2 (2026-11-27): seabed layers (GEBCO, NOAA NCEI, EMODnet), marked
  g: 'relief'. The app lists them under Topographic, never in the Aerial list.

  v1.4 (2026-12-03): LINZ BASEMAPS. Every LINZ Basemaps imagery layer (about
  800: urban, rural, scanned historical surveys, satellite, events) is in a
  second file, js/lib/geosonify-imagery-linz.json, written by
  tools/linz-catalogue-builder.html. It is fetched only when it can matter:
  the point asked about is in New Zealand (load({lat, lon})), or a link names
  a basemaps.linz.govt.nz address (load(url)); and only once the app has a
  LINZ tile key (MapManager.hasTileKey). Its entries join the main list with
  indexes after it, so near(), byUrl() and the date list treat them alike.
  load() with no argument behaves as before. needsLoad(hint) says whether
  load(hint) would fetch anything.

  v1.5 (2026-12-05): the LINZ file's topographic maps (Topo50, Topo250 and the
  outlying and Pacific islands' Topo25/Topo50) are marked g: 'relief', so the
  app lists them under Topographic, not Aerial; LINZ's "All Imagery" (the
  virtual all-layers set, which drew nothing) is gone. Data only, rebuilt by
  tools/linz-catalogue-core.js v1.1.

  Nothing is fetched until the Aerial date list (or a link carrying one of these
  URLs) needs it. Nothing here touches a code or a frozen format.
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.5';
  // The JSON sits next to this script; work out where that is once, now.
  var SRC = (function () {
    try {
      var s = document.currentScript && document.currentScript.src;
      if (s) return s.replace(/[^\/]*(\?.*)?$/, '') + 'geosonify-imagery-catalogue.json';
    } catch (e) {}
    return 'js/lib/geosonify-imagery-catalogue.json';
  })();
  var CACHE_BUST = '20261130a';
  // v1.4: the LINZ Basemaps layers, a separate file beside the main one.
  var LINZ_SRC = SRC.replace(/geosonify-imagery-catalogue\.json$/, 'geosonify-imagery-linz.json');
  var LINZ_CACHE_BUST = '20261205a';
  var LINZ_HOST = 'basemaps.linz.govt.nz';

  var entries = null, byKey = null, loading = null;
  var linzState = 'no';          // 'no' (not fetched) | 'loading' | 'yes' | 'failed'
  var linzLoading = null;

  function keyOf(u) {
    try { return new URL(String(u).trim()).href.replace(/\/+(\?|$)/, '$1'); } catch (e) { return String(u || '').trim(); }
  }
  function yearOf(e) {
    // The first year in the label, 1500-2099 ("1571 Pourbus map", "1940s",
    // "c. 1756-1815"). Before, only 1800-2099 counted, so maps from the 1500s
    // and 1700s had no year and sorted above Latest.
    var m = String(e.l || '').match(/(?:^|[^\d])(1[5-9]\d\d|20\d\d)(?!\d)/);
    if (m) return +m[1];
    return e.y || null;
  }

  function prepare(json) {
    var list = (json && Array.isArray(json.entries)) ? json.entries : [];
    byKey = Object.create(null);
    list.forEach(function (e, i) {
      e.i = i;
      e.year = yearOf(e);
      byKey[keyOf(e.u)] = e;
    });
    entries = list;
    return entries;
  }

  function loadMain() {
    if (entries) return Promise.resolve(entries);
    if (loading) return loading;
    loading = fetch(SRC + '?v=' + CACHE_BUST, { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(prepare)
      .catch(function (e) { loading = null; entries = null; throw e; });
    return loading;
  }

  // ── v1.4: LINZ Basemaps ────────────────────────────────────────────────────
  function linzKeySet() {
    try {
      var M = global.MapManager;
      return !!(M && typeof M.hasTileKey === 'function' && M.hasTileKey(LINZ_HOST));
    } catch (e) { return false; }
  }
  // Mainland, Stewart Island, the Chathams and the near offshore islands;
  // generous, since the file's own boxes decide what is actually listed.
  function inNZ(lat, lon) {
    if (!(lat >= -53 && lat <= -28)) return false;
    return lon >= 165 || lon <= -175;
  }
  function isLinzUrl(u) {
    try { return new URL(String(u).replace(/\{[^}]*\}/g, '0')).hostname === LINZ_HOST; } catch (e) { return false; }
  }
  function wantsLinz(hint) {
    if (hint == null || linzState === 'yes' || linzState === 'failed' || !linzKeySet()) return false;
    if (typeof hint === 'string') return isLinzUrl(hint);
    return typeof hint === 'object' && inNZ(+hint.lat, +hint.lon);
  }
  function loadLinz() {
    if (linzLoading) return linzLoading;
    linzState = 'loading';
    linzLoading = loadMain()
      .then(function () {
        return fetch(LINZ_SRC + '?v=' + LINZ_CACHE_BUST, { credentials: 'omit' });
      })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (json) {
        var list = (json && Array.isArray(json.entries)) ? json.entries : [];
        var base = entries.length;
        list.forEach(function (e, j) {
          e.i = base + j;
          e.year = yearOf(e);
          entries.push(e);
          byKey[keyOf(e.u)] = e;
        });
        linzState = 'yes';
        return entries;
      })
      // The LINZ file is an extra: if it can't be had, the main list stands,
      // and it is not asked for again this visit.
      .catch(function () { linzState = 'failed'; return entries; });
    return linzLoading;
  }

  /**
   * Load the catalogue. hint (optional): {lat, lon} — the point the list is
   * for — or an imagery URL (a link opening on it). Either may also bring in
   * the LINZ layers (see v1.4). Resolves to the entry list.
   */
  function load(hint) {
    if (wantsLinz(hint)) return loadLinz();
    return loadMain();
  }

  /** Would load(hint) fetch anything? */
  function needsLoad(hint) {
    return !entries || wantsLinz(hint);
  }

  function inBoxes(e, lat, lon) {
    var b = e.b || [];
    for (var j = 0; j < b.length; j++) {
      var x = b[j];
      if (lat >= x[0] && lat <= x[2] && lon >= x[1] && lon <= x[3]) return true;
    }
    return false;
  }

  /** Entries covering (lat, lon). Sync; [] until load() has finished. */
  function near(lat, lon) {
    if (!entries) return [];
    var out = [];
    for (var i = 0; i < entries.length; i++) if (inBoxes(entries[i], lat, lon)) out.push(entries[i]);
    return out;
  }

  /** The entry for an imagery URL, or null. Sync; null until loaded. */
  function byUrl(u) {
    if (!byKey || !u) return null;
    return byKey[keyOf(u)] || null;
  }

  // A short name for the source, for list labels: "Canterbury", "Hutt River".
  function regionOf(e) { return String(e.r || '').replace(/\s*\((KiwiRail)\)\s*$/, ' (KiwiRail)'); }

  var API = {
    VERSION: VERSION,
    load: load,
    needsLoad: needsLoad,
    isLoaded: function () { return !!entries; },
    linzState: function () { return linzState; },
    near: near,
    covers: inBoxes,
    byUrl: byUrl,
    yearOf: yearOf,
    regionOf: regionOf,
    _prepare: prepare,
    _keyOf: keyOf
  };
  global.GeosonifyImageryCatalogue = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
