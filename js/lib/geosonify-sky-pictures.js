/*
  geosonify-sky-pictures.js v1.1 — "Pictures here": which press pictures are in view

  v1.1 (2026-12-06): ONE PICTURE BY ITSELF (WP3.9 step 2). For pictures from
  ESA/Hubble, ESA/Webb and ESO, pictureRef() names the picture's 1280-pixel
  "screen" JPEG, and loadPicture() reads it once, finds its AVM position tags
  and returns a same-origin blob: URL plus a WCS, which the Aladin renderer
  draws over the sky. Tested 6 Dec 2026 on an iPhone (Safari 18.7) and desktop
  Edge: all three sites allow it (CORS), all carry AVM, and handing Aladin the
  blob with the WCS placed the Pillars in 1.6 to 2.1 s. Aladin's own loader on
  the remote URL hung on the iPhone (it fell back to CDS's relay), hence this.
  In links: skypic=<site>:<id>, e.g. skypic=esahubble:heic1501a.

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

  var VERSION = 'v1.1';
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

  /*
    The picture a release page shows, where we know the sites' file layout:
    { site, id, skypic, jpeg, page } or null. Checked 6 Dec 2026 for the
    "screen" size on esahubble (290 KB); esawebb and eso were checked at
    "large" size and use the same archive layout.
  */
  var SITES = {
    esahubble: { page: /^https?:\/\/(?:www\.)?esahubble\.org\/images\/([a-z0-9_-]+)\/?$/i,
                 pageOf: function (id) { return 'https://esahubble.org/images/' + id + '/'; },
                 jpeg: function (id) { return 'https://cdn.esahubble.org/archives/images/screen/' + id + '.jpg'; },
                 credit: 'ESA/Hubble' },
    esawebb:   { page: /^https?:\/\/(?:www\.)?esawebb\.org\/images\/([a-z0-9_-]+)\/?$/i,
                 pageOf: function (id) { return 'https://esawebb.org/images/' + id + '/'; },
                 jpeg: function (id) { return 'https://cdn.esawebb.org/archives/images/screen/' + id + '.jpg'; },
                 credit: 'ESA/Webb' },
    eso:       { page: /^https?:\/\/(?:www\.)?eso\.org\/public\/(?:[a-z-]+\/)?images\/([a-z0-9_-]+)\/?$/i,
                 pageOf: function (id) { return 'https://www.eso.org/public/images/' + id + '/'; },
                 jpeg: function (id) { return 'https://cdn.eso.org/images/screen/' + id + '.jpg'; },
                 credit: 'ESO' }
  };
  function _ref(site, id) {
    var S = SITES[site];
    return { site: site, id: id, skypic: site + ':' + id, jpeg: S.jpeg(id), page: S.pageOf(id) };
  }
  function pictureRef(page) {
    var p = String(page || '');
    for (var k in SITES) {
      var m = SITES[k].page.exec(p);
      if (m) return _ref(k, m[1].toLowerCase());
    }
    return null;
  }
  // skypic=<site>:<id> from a link; null if not one of ours.
  function parseSkypic(v) {
    var m = /^(esahubble|esawebb|eso):([a-z0-9_-]{2,40})$/i.exec(String(v || '').trim());
    return m ? _ref(m[1].toLowerCase(), m[2].toLowerCase()) : null;
  }
  // The catalogue entry for a reference (name, credit, size), if listed.
  function findRef(cat, ref) {
    if (!cat || !ref) return null;
    for (var i = 0; i < cat.p.length; i++) {
      var r = cat.p[i];
      var page = (cat.pages[r[6]] || '') + (r[7] || '');
      var pr = pictureRef(page);
      if (pr && pr.skypic === ref.skypic) return record(cat, r);
    }
    return null;
  }

  // AVM (Astronomy Visualization Metadata) from a JPEG's XMP block, as a FITS
  // WCS for the picture's own pixel size. Attribute or element form.
  function avmValues(xmp, tag) {
    var t = tag.replace(/\./g, '\\.');
    var a = new RegExp('avm:' + t + '="([^"]*)"').exec(xmp);
    if (a) return [a[1]];
    var e = new RegExp('<avm:' + t + '>([\\s\\S]*?)</avm:' + t + '>').exec(xmp);
    if (!e) return null;
    var li = e[1].match(/<rdf:li[^>]*>([^<]*)<\/rdf:li>/g);
    if (li) return li.map(function (x) { return x.replace(/<[^>]+>/g, '').trim(); });
    return [e[1].replace(/<[^>]+>/g, '').trim()];
  }
  function xmpText(xmp, tag) {
    var e = new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>').exec(xmp);
    if (!e) { var a = new RegExp(tag + '="([^"]*)"').exec(xmp); return a ? a[1] : ''; }
    var li = /<rdf:li[^>]*>([^<]*)<\/rdf:li>/.exec(e[1]);
    return (li ? li[1] : e[1].replace(/<[^>]+>/g, '')).trim();
  }
  function wcsFromAvm(xmp, width, height) {
    function n(tag, i) { var v = avmValues(xmp, tag); return v && v[i || 0] !== undefined && v[i || 0] !== '' ? +v[i || 0] : undefined; }
    var frame = (avmValues(xmp, 'Spatial.CoordinateFrame') || ['ICRS'])[0];
    var proj = (avmValues(xmp, 'Spatial.CoordsystemProjection') || ['TAN'])[0] || 'TAN';
    var w = {
      NAXIS: 2, NAXIS1: n('Spatial.ReferenceDimension', 0), NAXIS2: n('Spatial.ReferenceDimension', 1),
      CTYPE1: (frame === 'GAL' ? 'GLON-' : 'RA---') + proj, CTYPE2: (frame === 'GAL' ? 'GLAT-' : 'DEC--') + proj,
      CRVAL1: n('Spatial.ReferenceValue', 0), CRVAL2: n('Spatial.ReferenceValue', 1),
      CRPIX1: n('Spatial.ReferencePixel', 0), CRPIX2: n('Spatial.ReferencePixel', 1),
      CDELT1: n('Spatial.Scale', 0), CDELT2: n('Spatial.Scale', 1)
    };
    var rot = n('Spatial.Rotation'); if (rot !== undefined) w.CROTA2 = rot;
    var eq = n('Spatial.Equinox'); if (eq) w.EQUINOX = eq;
    if (!(isFinite(w.CRVAL1) && isFinite(w.CRVAL2) && isFinite(w.CDELT1) && isFinite(w.CRPIX1))) return null;
    if (!isFinite(w.CDELT2)) w.CDELT2 = Math.abs(w.CDELT1);
    if (!isFinite(w.CRPIX2)) w.CRPIX2 = (w.NAXIS2 || height) / 2;
    // AVM describes the picture at ReferenceDimension; this file may be a smaller copy.
    if (width && height) {
      var fx = w.NAXIS1 ? width / w.NAXIS1 : 1, fy = w.NAXIS2 ? height / w.NAXIS2 : fx;
      w.CDELT1 /= fx; w.CDELT2 /= fy; w.CRPIX1 *= fx; w.CRPIX2 *= fy;
      w.NAXIS1 = width; w.NAXIS2 = height;
    }
    return w;
  }

  /*
    Read a picture once: { blobUrl, wcs, width, height, title, credit }.
    The blob: URL is same-origin, so Aladin fetches nothing more; revoke it
    (URL.revokeObjectURL) when the picture is taken off.
  */
  function loadPicture(url, opts) {
    opts = opts || {};
    var buf;
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, opts.timeoutMs || 30000) : null;
    return fetch(url, ctl ? { mode: 'cors', signal: ctl.signal } : { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('the picture is not there (HTTP ' + r.status + ')');
      return r.arrayBuffer();
    }).then(function (b) {
      if (timer) clearTimeout(timer);
      buf = b;
      var text = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, Math.min(buf.byteLength, 1000000))));
      var i = text.indexOf('<x:xmpmeta'), j = text.indexOf('</x:xmpmeta>');
      if (i < 0 || j < 0) throw new Error('the picture carries no position tags (AVM)');
      var xmp = text.slice(i, j);
      var blobUrl = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
      return new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () { res({ im: im, xmp: xmp, blobUrl: blobUrl }); };
        im.onerror = function () { URL.revokeObjectURL(blobUrl); rej(new Error('the picture would not decode')); };
        im.src = blobUrl;
      });
    }).then(function (g) {
      var wcs = wcsFromAvm(g.xmp, g.im.naturalWidth, g.im.naturalHeight);
      if (!wcs) { URL.revokeObjectURL(g.blobUrl); throw new Error('the picture\u2019s position tags are incomplete'); }
      return { blobUrl: g.blobUrl, wcs: wcs, width: g.im.naturalWidth, height: g.im.naturalHeight, bytes: buf.byteLength,
               title: xmpText(g.xmp, 'dc:title'), credit: xmpText(g.xmp, 'photoshop:Credit') };
    }, function (e) {
      if (timer) clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('the picture took too long to arrive');
      throw e;
    });
  }

  var API = { VERSION: VERSION, load: load, here: here, family: family, layerDate: layerDate, sepDeg: sepDeg, LAYERS: LAYERS,
              pictureRef: pictureRef, parseSkypic: parseSkypic, findRef: findRef, loadPicture: loadPicture,
              wcsFromAvm: wcsFromAvm, avmValues: avmValues };
  global.GeosonifySkyPictures = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  // Pictures here was ready: tell anything waiting (a skypic= link).
  try { if (global.dispatchEvent && typeof CustomEvent === 'function') global.dispatchEvent(new CustomEvent('geosonify:skypictures-ready')); } catch (e) {}
})(typeof window !== 'undefined' ? window : globalThis);
