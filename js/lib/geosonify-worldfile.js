/*
  geosonify-worldfile.js  v1.0  — world files for pictures on the map
  (WP3.10 slice 3, Dec 2026)

  A world file (.jgw for a JPEG, .pgw for a PNG, .tfw for a TIFF, or .wld for
  any) is six numbers, one per line, that place a picture's pixels in a
  coordinate system:

      A   x step per column          (line 1)
      D   y step per column          (line 2)  rotation term
      B   x step per row             (line 3)  rotation term
      E   y step per row             (line 4)  negative when north is up
      C   x of the CENTRE of the top-left pixel
      F   y of the CENTRE of the top-left pixel

  so pixel (col, row), counted from 0 at the top-left pixel's centre, is at
  x = A·col + B·row + C, y = D·col + E·row + F. A world file names no
  coordinate system: that comes from a .prj file, an .aux.xml file, or the
  person. QGIS, ArcGIS and GDAL read and write them.

  OUT: a Geosonify picture is linear in latitude and longitude between its
  corners (geosonify-picture.js), which is exactly a world file in degrees
  (EPSG:4326, x = longitude, y = latitude). So toWorldFile() is exact, and
  auxXml() supplies the coordinate system as a GDAL .aux.xml sidecar, which
  QGIS, GDAL and ArcGIS read.

  IN: cornersFrom() turns a world file and the picture's size in pixels into
  the picture's three corners (top-left, top-right, bottom-left, at the outer
  edges of the corner pixels). In degrees that is exact. In a projected system
  (NZTM2000, UTM, MGA, British National Grid, Web Mercator) the three corners
  are converted exactly and the picture is drawn linear in latitude and
  longitude between them; across a picture a few kilometres wide the
  difference from the projected grid is well under a metre. accuracyM() says
  how far the middle of the picture lands from where the projected grid puts
  it, so the person can be told.

  The size in pixels must be the size of the file the world file was made
  for. Wikimedia Commons serves Geosonify a copy at most 2560 pixels wide, so
  callers ask Commons for the original's size (see geosonify-picture.js).

  Coordinate systems understood ('crs' values):
    'wgs84'        degrees, x = longitude, y = latitude (EPSG:4326; also
                   NZGD2000, GDA94, GDA2020 and ETRS89 in degrees, which differ
                   from WGS84 by well under a metre for this purpose)
    'webmerc'      Web Mercator metres (EPSG:3857)
    'nztm'         NZTM2000 (EPSG:2193)
    'bng'          British National Grid (EPSG:27700, OSGB36, Helmert to WGS84)
    'utm:<z>N|S'   UTM zone z, north or south (EPSG:326zz/327zz; also MGA
                   zone z, GDA94/GDA2020, EPSG:283zz/78zz)
  The projected ones use GISGrids (gis-grids.js), loaded by the app.

  Pure functions, no DOM. Browser: window.GeosonifyWorldFile. Node: exports.
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.0';
  var R_MERC = 6378137;
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;

  // Six numbers, one per line (blank lines and spaces tolerated).
  function parse(text) {
    var nums = String(text || '').trim().split(/\s+/).map(Number);
    if (nums.length !== 6 || nums.some(function (n) { return !isFinite(n); })) return null;
    var w = { A: nums[0], D: nums[1], B: nums[2], E: nums[3], C: nums[4], F: nums[5] };
    if (w.A * w.E - w.B * w.D === 0) return null;          // degenerate: no area
    return w;
  }

  function format(w) {
    function f(x) { return Number(x).toPrecision(15).replace(/(\.\d*?)0+(e|$)/, '$1$2').replace(/\.(e|$)/, '$1'); }
    return [w.A, w.D, w.B, w.E, w.C, w.F].map(f).join('\n') + '\n';
  }

  // Pixel EDGE (u, v), 0..W and 0..H from the top-left corner, to (x, y).
  function edgeToXY(w, u, v) {
    var c = u - 0.5, r = v - 0.5;
    return [w.A * c + w.B * r + w.C, w.D * c + w.E * r + w.F];
  }

  // ── Coordinate systems ──
  // gis-grids.js declares GISGrids with const: a global binding, not a window property.
  function G() {
    try { if (typeof GISGrids !== 'undefined' && GISGrids) return GISGrids; } catch (e) {}
    return global.GISGrids || null;
  }
  function utmParts(crs) {
    var m = /^utm:(\d{1,2})([NS])$/.exec(crs || '');
    return m ? { zone: +m[1], south: m[2] === 'S' } : null;
  }
  function known(crs) {
    if (crs === 'wgs84' || crs === 'webmerc') return true;
    if (crs === 'nztm' || crs === 'bng' || utmParts(crs)) return !!(G() && G()._tm);
    return false;
  }
  // (x, y) in crs -> [lat, lon] on WGS84, or null.
  function toLatLon(crs, x, y) {
    if (crs === 'wgs84') return [y, x];
    if (crs === 'webmerc') return [(2 * Math.atan(Math.exp(y / R_MERC)) - Math.PI / 2) * R2D, x / R_MERC * R2D];
    var g = G();
    if (!g || !g._tm) return null;
    var p = null;
    if (crs === 'nztm') p = g._tm.NZTM.inverse(x, y);
    else if (crs === 'bng') {
      var os = g._tm.BNG_TM.inverse(x, y);
      p = g._datum ? g._datum.osgb36ToWGS84(os.lat, os.lon) : os;
    } else {
      var u = utmParts(crs);
      if (u) p = g._tm.utmTM(u.zone, u.south).inverse(x, y);
    }
    return p ? [p.lat, p.lon] : null;
  }

  function label(crs) {
    if (crs === 'wgs84') return 'degrees (WGS84)';
    if (crs === 'webmerc') return 'Web Mercator';
    if (crs === 'nztm') return 'NZTM2000';
    if (crs === 'bng') return 'British National Grid';
    var u = utmParts(crs);
    return u ? 'UTM zone ' + u.zone + (u.south ? 'S' : 'N') : String(crs);
  }

  /*
    The coordinate system named in a .prj (WKT) or .aux.xml file, or null.
    The EPSG code wins where there is one; otherwise the names.
  */
  function crsFromText(text) {
    var t = String(text || '');
    var srs = /<SRS[^>]*>([\s\S]*?)<\/SRS>/i.exec(t);       // GDAL .aux.xml
    if (srs) t = srs[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    var codes = [], m, re = /AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]|ID\s*\[\s*"EPSG"\s*,\s*(\d+)\s*\]|EPSG:{1,2}(\d+)/gi;
    while ((m = re.exec(t))) codes.push(+(m[1] || m[2] || m[3]));
    // WKT1 puts the projected system's own code last; WKT2 puts it last too.
    var proj = /^\s*(PROJCS|PROJCRS)\b/i.test(t);
    var code = codes.length ? codes[codes.length - 1] : null;
    var c = code ? fromEpsg(code) : null;
    if (c && (proj ? c !== 'wgs84' : true)) return c;
    var name = t.replace(/[\s_]+/g, ' ');
    if (/New Zealand Transverse Mercator|NZTM/i.test(name)) return 'nztm';
    if (/Pseudo.?Mercator|Mercator Auxiliary Sphere|Popular Visuali[sz]ation/i.test(name)) return 'webmerc';
    if (/British National Grid|OSGB.?1936.*National Grid/i.test(name)) return 'bng';
    var z = /UTM zone (\d{1,2}) ?([NS])/i.exec(name);
    if (z) return 'utm:' + (+z[1]) + z[2].toUpperCase();
    z = /MGA (?:zone )?(\d{2})/i.exec(name);
    if (z) return 'utm:' + (+z[1]) + 'S';
    if (!proj && /^\s*(GEOGCS|GEOGCRS|GEODCRS)\b/i.test(t)) return 'wgs84';
    return null;
  }
  function fromEpsg(code) {
    if ([4326, 4167, 4283, 7844, 4258, 4269, 4171].indexOf(code) >= 0) return 'wgs84';
    if ([3857, 900913, 3785, 102100].indexOf(code) >= 0) return 'webmerc';
    if (code === 2193) return 'nztm';
    if (code === 27700) return 'bng';
    if (code >= 32601 && code <= 32660) return 'utm:' + (code - 32600) + 'N';
    if (code >= 32701 && code <= 32760) return 'utm:' + (code - 32700) + 'S';
    if (code >= 28348 && code <= 28358) return 'utm:' + (code - 28300) + 'S';     // GDA94 / MGA
    if (code >= 7846 && code <= 7859) return 'utm:' + (code - 7800) + 'S';       // GDA2020 / MGA
    return null;
  }

  // A guess from the numbers alone, or null: degrees, or NZTM-sized metres.
  function guess(w) {
    if (Math.abs(w.C) <= 180 && Math.abs(w.F) <= 90 && Math.abs(w.A) < 1 && Math.abs(w.E) < 1) return 'wgs84';
    if (w.C > 1.0e6 && w.C < 2.2e6 && w.F > 4.7e6 && w.F < 6.3e6) return 'nztm';
    return null;
  }

  /*
    The picture's corners { tl, tr, bl } as [lat, lon], from a world file,
    the picture's size in pixels and the coordinate system. null if the
    coordinate system cannot be used or a corner is not a place on Earth.
  */
  function cornersFrom(w, W, H, crs) {
    if (!w || !(W > 0) || !(H > 0) || !known(crs)) return null;
    function c(u, v) { var xy = edgeToXY(w, u, v); return toLatLon(crs, xy[0], xy[1]); }
    var k = { tl: c(0, 0), tr: c(W, 0), bl: c(0, H) };
    if ([k.tl, k.tr, k.bl].some(function (p) { return !p || !isFinite(p[0]) || !isFinite(p[1]) || Math.abs(p[0]) > 90; })) return null;
    return k;
  }

  /*
    How far (metres) the picture's middle, drawn linear in latitude and
    longitude between the corners, is from where the world file's own grid
    puts it. 0 for degrees.
  */
  function accuracyM(w, W, H, crs, k) {
    if (crs === 'wgs84' || !k) return 0;
    var xy = edgeToXY(w, W / 2, H / 2), truth = toLatLon(crs, xy[0], xy[1]);
    if (!truth) return null;
    var lin = [(k.tr[0] + k.bl[0]) / 2, (k.tr[1] + k.bl[1]) / 2];
    var dy = (truth[0] - lin[0]) * 111195, dx = (truth[1] - lin[1]) * 111195 * Math.cos(truth[0] * D2R);
    return Math.sqrt(dx * dx + dy * dy);
  }

  /*
    A world file in degrees (EPSG:4326) for corners { tl, tr, bl } and a
    picture W x H pixels. Exact for a Geosonify picture.
  */
  function toWorldFile(k, W, H) {
    var dlon = function (a, b) { return ((b - a) % 360 + 540) % 360 - 180; };
    var A = dlon(k.tl[1], k.tr[1]) / W, D = (k.tr[0] - k.tl[0]) / W;
    var B = dlon(k.tl[1], k.bl[1]) / H, E = (k.bl[0] - k.tl[0]) / H;
    return { A: A, D: D, B: B, E: E, C: k.tl[1] + A / 2 + B / 2, F: k.tl[0] + D / 2 + E / 2 };
  }

  var WKT_4326 = 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],' +
    'AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,' +
    'AUTHORITY["EPSG","9122"]],AXIS["Latitude",NORTH],AXIS["Longitude",EAST],AUTHORITY["EPSG","4326"]]';

  // GDAL's sidecar naming the coordinate system: save as <picture file>.aux.xml.
  function auxXml() {
    return '<PAMDataset>\n  <SRS dataAxisToSRSAxisMapping="2,1">' +
      WKT_4326.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') +
      '</SRS>\n</PAMDataset>\n';
  }

  // The world file's usual extension for a picture's file name.
  function extensionFor(fileName) {
    var m = /\.([a-z0-9]+)$/i.exec(String(fileName || ''));
    var e = m ? m[1].toLowerCase() : '';
    if (e === 'jpg' || e === 'jpeg') return 'jgw';
    if (e === 'png') return 'pgw';
    if (e === 'tif' || e === 'tiff') return 'tfw';
    if (e === 'gif') return 'gfw';
    return 'wld';
  }

  var api = {
    VERSION: VERSION, parse: parse, format: format, crsFromText: crsFromText, fromEpsg: fromEpsg,
    guess: guess, known: known, label: label, toLatLon: toLatLon, cornersFrom: cornersFrom,
    accuracyM: accuracyM, toWorldFile: toWorldFile, auxXml: auxXml, extensionFor: extensionFor, WKT_4326: WKT_4326
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GeosonifyWorldFile = api;
})(typeof window !== 'undefined' ? window : globalThis);
