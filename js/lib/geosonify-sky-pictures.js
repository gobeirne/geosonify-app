/*
  geosonify-sky-pictures.js v1.0 — "Pictures here": which press pictures are in view

  The Webb, Hubble and ESO sky imagery are single all-sky layers (HiPS) that
  CDS built in advance from each observatory's press pictures, averaging them
  where they overlap. A layer cannot say which picture a patch came from. This
  module answers that from a separate list: the WorldWide Telescope core
  catalogue's sky "studies" (about 4,000 press pictures with a position, size
  and rotation each), built into js/lib/geosonify-sky-pictures.json by
  tools/sky-pictures-build.js. Nothing is fetched until the list is asked for.

  The list is not the layers' own index: it includes pictures from observatories
  that have no layer here (NOIRLab, Chandra, Spitzer...), and may miss a picture
  that a layer contains. family() says which layer a picture's observatory
  feeds: the CDS layers are built from esahubble.org, esawebb.org and eso.org.

  Footprints are generous: a circle as wide as the picture's tile pyramid (the
  picture padded to a square), so a picture can be listed for a spot just off
  its corner, never missed for one inside it.

  API (window.GeosonifySkyPictures):
    load()                        Promise of the catalogue (cached)
    here(cat, ra, dec, fovDeg)    pictures for a view, best first (max 40)
    family(page)                  'hst' | 'jwst' | 'eso' | null
    layerDate(key)                Promise of the layer's hips_release_date
                                  ('YYYY-MM-DD') or null, from its properties file
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.0';
  var DATA_URL = 'js/lib/geosonify-sky-pictures.json?v=20261205';
  var THUMB_BASE = 'https://data1.wwtassets.org/';
  // The CDS outreach layers (as in geosonify-sky-aladin.js).
  var LAYERS = {
    jwst: 'https://alasky.cds.unistra.fr/JWST-outreach/CDS_P_JWST_EPO',
    hst:  'https://alasky.cds.unistra.fr/HST-outreach/CDS_P_HST_EPO',
    eso:  'https://alasky.cds.unistra.fr/ESO-outreach/CDS_P_ESO_EPO'
  };
  var D2R = Math.PI / 180;

  var _cat = null, _catP = null, _dates = {};

  function load() {
    if (_cat) return Promise.resolve(_cat);
    if (_catP) return _catP;
    _catP = fetch(DATA_URL).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (c) { _cat = c; return c; }, function (e) { _catP = null; throw e; });
    return _catP;
  }

  // Great-circle separation in degrees.
  function sepDeg(ra1, dec1, ra2, dec2) {
    var a = Math.sin((dec2 - dec1) * D2R / 2), b = Math.sin((ra2 - ra1) * D2R / 2);
    var h = a * a + Math.cos(dec1 * D2R) * Math.cos(dec2 * D2R) * b * b;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h))) / D2R;
  }

  function family(page) {
    var p = String(page || '');
    if (/^https?:\/\/(www\.)?esawebb\.org\//.test(p)) return 'jwst';
    if (/^https?:\/\/(www\.)?(esahubble|spacetelescope)\.org\//.test(p)) return 'hst';
    if (/^https?:\/\/(www\.)?eso\.org\//.test(p)) return 'eso';
    return null;
  }

  function record(cat, r) {
    var page = (cat.pages[r[6]] || '') + (r[7] || '');
    return {
      ra: r[0], dec: r[1], sizeDeg: r[2], rotation: r[3], name: r[4],
      credit: cat.credits[r[5]] || '', page: page,
      thumb: r[8] ? THUMB_BASE + r[8] : '', year: r[9] || 0, family: family(page)
    };
  }

  /*
    Pictures for a view centred on (ra, dec), fovDeg across. A picture is in
    when its footprint circle reaches the middle half of the view. Those whose
    footprint holds the centre come first, closest in size to the view first;
    then the rest, nearest first.
  */
  function here(cat, ra, dec, fovDeg, max) {
    if (!cat || !cat.p || !isFinite(ra) || !isFinite(dec)) return [];
    var fov = Math.max(1e-4, +fovDeg || 1);
    var reach = fov / 4;
    var out = [], seen = {};
    var decLo = dec - 20, decHi = dec + 20;       // no picture is over 30° across: a cheap first cut
    for (var i = 0; i < cat.p.length; i++) {
      var r = cat.p[i];
      if (r[1] < decLo - r[2] || r[1] > decHi + r[2]) continue;
      var rad = r[2] * Math.SQRT2 / 2;
      var d = sepDeg(ra, dec, r[0], r[1]);
      if (d > rad + reach) continue;
      var rec = record(cat, r);
      // The catalogue sometimes holds one picture twice (two tile sets).
      var k = rec.name + '|' + rec.page;
      if (seen[k]) continue;
      seen[k] = 1;
      rec.sepDeg = d;
      rec.covers = d <= rad;
      rec.fit = Math.abs(Math.log(r[2] / fov));
      out.push(rec);
    }
    out.sort(function (a, b) {
      if (a.covers !== b.covers) return a.covers ? -1 : 1;
      return a.covers ? (a.fit - b.fit || a.sepDeg - b.sepDeg) : (a.sepDeg - b.sepDeg);
    });
    return out.slice(0, max || 40);
  }

  function layerDate(key) {
    if (!LAYERS[key]) return Promise.resolve(null);
    if (_dates[key] !== undefined) return Promise.resolve(_dates[key]);
    return fetch(LAYERS[key] + '/properties').then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (t) {
        var m = /^\s*hips_release_date\s*=\s*(\d{4}-\d{2}-\d{2})/m.exec(t || '');
        _dates[key] = m ? m[1] : null;
        return _dates[key];
      }, function () { return null; });
  }

  var API = { VERSION: VERSION, load: load, here: here, family: family, layerDate: layerDate, sepDeg: sepDeg, LAYERS: LAYERS };
  global.GeosonifySkyPictures = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
