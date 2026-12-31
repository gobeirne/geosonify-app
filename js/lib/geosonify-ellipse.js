/*
  geosonify-ellipse.js v1.0 — an ellipse round a point, on the Earth or the sky

  23 Dec 2026. A point link can carry an ellipse around it: an oval lake, a
  stadium, a fishing ground, a GPS fix's uncertainty; on the sky, a galaxy's
  outline (a catalogue's major and minor axes and position angle), the error
  ellipse of a gamma-ray, X-ray, neutrino or gravitational-wave localisation,
  an ellipse region from DS9 or CASA.

  Link parameter, add-only (the URL grammar only ever gains parameters):

    ell=<a>_<b>_<pa>     a, b   SEMI-axes (major, minor: the larger is taken as
                                the major), as in IVOA STC-S, DS9 and CASA
                                regions and published error ellipses. On the
                                Earth: metres, or with m or km ("ell=1.2km_400_35").
                                On the sky (a link with frame=): degrees, or
                                with deg, arcmin or arcsec ("ell=3.4arcmin_2.3arcmin_35").
                         pa     position angle of the major axis in degrees,
                                from north through east (on the Earth, the
                                bearing: clockwise from north), 0 to 180; a
                                decimal is allowed.

  The ellipse lies in the azimuthal-equidistant plane about its centre: its
  edge at angle t from the major axis is at distance
      rho(t) = a b / sqrt((b cos t)^2 + (a sin t)^2)
  from the centre, measured along the geodesic at bearing pa + t. On the
  Earth that distance is on the WGS84 ellipsoid (GeographicLib); on the sky it
  is the angle on the celestial sphere (geosonify-sky-shapes.js draws its
  ellipses the same way). A Geosonify rectangle is defined in the same plane.
  For anything smaller than a few degrees this is the ellipse every
  astronomical tool draws.

  It belongs to the link's point (its centre); a link with a path or an area
  ignores it. An app from before this version shows the point alone.

  API (window.GeosonifyEllipse):
    parse(value, sky)          {a, b, pa} (metres, or degrees on the sky) or null
    canonical(value, sky)      the value as typed, in the link's form (or null)
    format(e, sky)             a computed ellipse's value to write
    param(e, sky)              '' or '&ell=…'
    describe(e, sky)           "ellipse 1.2 km × 400 m, PA 35°"
    ringEarth(centre, e, n)    [[lat, lon], …] closed, on the ellipsoid
    ringSky(centre, e, n)      [[dec, ra], …] closed, on the sphere
    layer(ring, options)       a Leaflet polygon that keeps the curve smooth
    containsEarth(centre, e, p) / norm(centre, e, p)   p inside? / its scaled distance (≤ 1 inside)
    normSky(centre, e, p)      the same on the celestial sphere (degrees)
    smallestAround(pts)        the smallest ellipse holding planar points {x,y}: {cx, cy, a, b, paDeg}
*/
(function (global) {
  'use strict';
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var MAX_M = 1e7, MAX_DEG = 90;

  function trim(x, d) { return String(+x.toFixed(d == null ? 3 : d)); }

  function parseLen(s, sky) {
    var m = /^(\d+(?:\.\d+)?)(m|km|deg|d|arcmin|am|arcsec|as)?$/i.exec(s);
    if (!m) return null;
    var v = parseFloat(m[1]), u = (m[2] || '').toLowerCase();
    if (sky) {
      if (u === 'm' || u === 'km') return null;
      var deg = (u === 'arcmin' || u === 'am') ? v / 60 : (u === 'arcsec' || u === 'as') ? v / 3600 : v;
      return (deg > 0 && deg <= MAX_DEG) ? deg : null;
    }
    if (u && u !== 'm' && u !== 'km') return null;
    var met = u === 'km' ? v * 1000 : v;
    return (met > 0 && met <= MAX_M) ? met : null;
  }
  function tidy(value) {
    return String(value).trim().replace(/(\d)\s+(km|m|deg|d|arcmin|am|arcsec|as)\b/gi, '$1$2').replace(/°/g, '');
  }
  // The value as typed, written back in the link's form: parts joined by _,
  // units in lower case, nothing converted (95.25arcmin stays 95.25arcmin).
  function canonical(value, sky) {
    if (!parse(value, sky)) return null;
    return tidy(value).split(/[_\s,×x*]+/).filter(Boolean).map(function (p) { return p.toLowerCase(); }).join('_');
  }
  function parse(value, sky) {
    if (value == null) return null;
    var parts = tidy(value).split(/[_\s,×x*]+/).filter(Boolean);
    if (parts.length !== 3) return null;
    var a = parseLen(parts[0], sky), b = parseLen(parts[1], sky);
    if (!/^-?\d+(\.\d+)?(deg|°)?$/i.test(parts[2])) return null;
    var pa = parseFloat(parts[2]);
    if (a == null || b == null || !isFinite(pa)) return null;
    if (b > a) { var t = a; a = b; b = t; pa += 90; }
    pa = ((pa % 180) + 180) % 180;
    return { a: a, b: b, pa: pa };
  }
  // The shortest of deg, arcmin and arcsec that gives the angle back to
  // 1e-9 degrees, else arcseconds to a thousandth.
  function fmtAngle(x) {
    var c = [trim(x, 6) + 'deg', trim(x * 60, 5) + 'arcmin', trim(x * 3600, 3) + 'arcsec'];
    var back = [parseFloat(c[0]), parseFloat(c[1]) / 60, parseFloat(c[2]) / 3600];
    var ok = c.filter(function (s, i) { return Math.abs(back[i] - x) < 1e-9; });
    ok.sort(function (p, q) { return p.length - q.length; });
    return ok[0] || c[2];
  }
  function fmtLen(x, sky) {
    if (sky) return fmtAngle(x);
    var m = trim(x, 2);
    if (x >= 1000) { var k = trim(x / 1000, 3) + 'km'; if (k.length <= m.length) return k; }
    return m;
  }
  function format(e, sky) { return e ? fmtLen(e.a, sky) + '_' + fmtLen(e.b, sky) + '_' + trim(e.pa, 1) : ''; }
  function param(e, sky) { return e ? '&ell=' + format(e, sky) : ''; }
  function human(x, sky) {
    if (sky) return x >= 1 ? trim(x, 3) + '°' : x * 60 >= 1 ? trim(x * 60, 2) + '′' : trim(x * 3600, 1) + '″';
    return x >= 1000 ? trim(x / 1000, 2) + ' km' : trim(x, 1) + ' m';
  }
  function describe(e, sky) {
    return e ? 'ellipse ' + human(e.a, sky) + ' × ' + human(e.b, sky) + ' (semi-axes), PA ' + trim(e.pa, 1) + '°' : '';
  }

  function rhoAt(e, t) { return (e.a * e.b) / Math.sqrt(Math.pow(e.b * Math.cos(t), 2) + Math.pow(e.a * Math.sin(t), 2)); }

  function ringEarth(c, e, n) {
    var G = global.geodesic && global.geodesic.Geodesic && global.geodesic.Geodesic.WGS84;
    n = n || Math.max(192, Math.min(720, Math.round(e.a / 25)));
    var out = [];
    for (var i = 0; i < n; i++) {
      var t = 2 * Math.PI * i / n, rho = rhoAt(e, t), brg = e.pa + t * R2D;
      if (G) { var r = G.Direct(c[0], c[1], brg, rho, global.geodesic.Geodesic.LONG_UNROLL | global.geodesic.Geodesic.STANDARD); out.push([r.lat2, r.lon2]); }
      else out.push(sphereOffset(c, rho / 6371008.8, brg * D2R));
    }
    out.push(out[0].slice());
    return out;
  }
  // Leaflet drops points that make under a pixel's difference and rounds the rest to
  // whole pixels, which leaves a small curve visibly angular. This keeps them all, exact.
  var Smooth = null;
  function layer(ring, options) {
    var L = global.L;
    if (!Smooth) Smooth = L.Polygon.extend({
      options: { smoothFactor: 0 },
      _projectLatlngs: function (latlngs, result, bounds) {
        var map = this._map, self = this, origin = map.getPixelOrigin();
        if (!(latlngs[0] instanceof L.LatLng)) { latlngs.forEach(function (l) { self._projectLatlngs(l, result, bounds); }); return; }
        result.push(latlngs.map(function (l) { var p = map.project(l).subtract(origin); bounds.extend(p); return p; }));
      }
    });
    return new Smooth(ring, options);
  }
  function sphereOffset(c, rhoRad, thRad) {
    var lat0 = c[0] * D2R, lon0 = c[1] * D2R;
    var sl = Math.sin(lat0) * Math.cos(rhoRad) + Math.cos(lat0) * Math.sin(rhoRad) * Math.cos(thRad);
    var lat = Math.asin(Math.max(-1, Math.min(1, sl)));
    var dl = Math.atan2(Math.sin(rhoRad) * Math.sin(thRad), Math.cos(lat0) * Math.cos(rhoRad) - Math.sin(lat0) * Math.sin(rhoRad) * Math.cos(thRad));
    return [lat * R2D, (lon0 + dl) * R2D];
  }
  // On the sky, centre [dec, ra] and axes in degrees.
  function ringSky(c, e, n) {
    n = n || Math.max(96, Math.min(720, Math.round(96 * Math.max(1, e.a))));
    var out = [];
    for (var i = 0; i < n; i++) {
      var t = 2 * Math.PI * i / n;
      var p = sphereOffset(c, rhoAt(e, t) * D2R, (e.pa + t * R2D) * D2R);
      out.push([p[0], ((p[1] % 360) + 360) % 360]);
    }
    out.push(out[0].slice());
    return out;
  }

  // How far p is out along its direction, as a share of the edge (≤ 1 inside), on the ellipsoid.
  function norm(c, e, p) {
    var G = global.geodesic.Geodesic.WGS84, r = G.Inverse(c[0], c[1], p[0], p[1]);
    var t = (r.azi1 - e.pa) * D2R;
    return r.s12 / rhoAt(e, t);
  }
  function containsEarth(c, e, p) { return norm(c, e, p) <= 1; }
  // The same on the celestial sphere: c and p as [dec, ra], axes in degrees.
  function normSky(c, e, p) {
    var f0 = c[0] * D2R, f1 = p[0] * D2R, dl = (p[1] - c[1]) * D2R;
    var d = Math.acos(Math.max(-1, Math.min(1, Math.sin(f0) * Math.sin(f1) + Math.cos(f0) * Math.cos(f1) * Math.cos(dl)))) * R2D;
    var az = Math.atan2(Math.sin(dl) * Math.cos(f1), Math.cos(f0) * Math.sin(f1) - Math.sin(f0) * Math.cos(f1) * Math.cos(dl)) * R2D;
    return d / rhoAt(e, (az - e.pa) * D2R);
  }

  /*
    The smallest ellipse holding planar points (Khachiyan's algorithm for the
    minimum-volume enclosing ellipsoid, on the convex hull). x east, y north.
  */
  function smallestAround(P) {
    var n = P.length;
    if (n < 3) return null;
    var u = new Array(n).fill(1 / n), tol = 1e-7;
    for (var it = 0; it < 5000; it++) {
      // X = sum u q q^T with q = (x, y, 1)
      var X = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (var i = 0; i < n; i++) { var q = [P[i].x, P[i].y, 1]; for (var r = 0; r < 3; r++) for (var s = 0; s < 3; s++) X[r][s] += u[i] * q[r] * q[s]; }
      var Xi = inv3(X); if (!Xi) return null;
      var best = -1, bj = 0;
      for (var j = 0; j < n; j++) {
        var q2 = [P[j].x, P[j].y, 1], m = 0;
        for (var r2 = 0; r2 < 3; r2++) for (var s2 = 0; s2 < 3; s2++) m += q2[r2] * Xi[r2][s2] * q2[s2];
        if (m > best) { best = m; bj = j; }
      }
      var step = (best - 3) / (3 * (best - 1));
      if (!(step > tol)) break;
      for (var k = 0; k < n; k++) u[k] *= (1 - step);
      u[bj] += step;
    }
    var cx = 0, cy = 0;
    for (var a = 0; a < n; a++) { cx += u[a] * P[a].x; cy += u[a] * P[a].y; }
    var sxx = 0, sxy = 0, syy = 0;
    for (var b2 = 0; b2 < n; b2++) { var dx = P[b2].x - cx, dy = P[b2].y - cy; sxx += u[b2] * dx * dx; sxy += u[b2] * dx * dy; syy += u[b2] * dy * dy; }
    // Shape matrix A = (1/2) S^-1; its axes are those of S, semi-axes sqrt(2 λ).
    var tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    var l1 = tr / 2 + disc, l2 = tr / 2 - disc;
    var ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);      // from east, anticlockwise, of the major axis
    var pa = ((90 - ang * R2D) % 180 + 180) % 180;       // from north, clockwise
    return { cx: cx, cy: cy, a: Math.sqrt(2 * l1), b: Math.sqrt(Math.max(1e-12, 2 * l2)), paDeg: pa };
  }
  function inv3(m) {
    var a = m[0][0], b = m[0][1], c = m[0][2], d = m[1][0], e = m[1][1], f = m[1][2], g = m[2][0], h = m[2][1], k = m[2][2];
    var A = e * k - f * h, B = -(d * k - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    if (!det) return null;
    return [[A / det, -(b * k - c * h) / det, (b * f - c * e) / det],
            [B / det, (a * k - c * g) / det, -(a * f - c * d) / det],
            [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
  }

  var API = { parse: parse, canonical: canonical, format: format, param: param, describe: describe, ringEarth: ringEarth, ringSky: ringSky, layer: layer,
              norm: norm, normSky: normSky, containsEarth: containsEarth, smallestAround: smallestAround, VERSION: 'v1.0' };
  global.GeosonifyEllipse = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
