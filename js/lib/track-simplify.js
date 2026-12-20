/*
  track-simplify.js  v1.1  — simplifying an imported path, in metres

  Used by the Shape Import panel (GPX, GeoJSON, KML, OSM, Wikidata, place
  names). Replaces the old inline rdpSimplify(), which had three faults:

    1. Its tolerance was in raw degrees, with longitude unscaled, so at 43.6° S
       an east-west wiggle counted 38% less than a north-south one, and the
       same setting meant different things at different latitudes.
    2. It measured each point's distance from the infinite line through a
       segment's ends, not from the segment itself, so a spur that runs out
       and back past the end of a chord could be dropped as if it were on it.
    3. It recursed and sliced arrays, which is slow on long tracks and can
       exhaust the stack.

  This module measures in metres on a local plane (longitude scaled by the
  cosine of latitude, which is what "straight in latitude and longitude" means
  for a linear edge, the import default), measures distance to the segment,
  and runs without recursion.

  THE TOLERANCE, AND THE AUTO SETTING
    The tolerance is the most any original point may lie from the simplified
    path, in metres. 0 keeps every point.

    suggest() picks it so nobody has to think about it:
      - a small closed ring (60 points or fewer: a parcel, a building) keeps
        every vertex, because its exact corners are the point of it;
      - otherwise diagonal / 2000, which is under a pixel when the whole shape
        fills a 2000-pixel view (the old default, now in true metres);
      - with a floor of 3 m for a GPS track (a GPX file, or any open path whose
        points are under 20 m apart). Phone GPS wanders by a few metres, so a
        smaller tolerance spends link length on that wander: on a 6782-point,
        8.9 km hike, 1 m keeps 807 points, 3 m keeps 250 and 5 m keeps 163,
        and the steepest fall in point count (the GPS noise being shed) is at
        about 1.6 m;
      - and a floor of 0.1 m for anything else.

  THE SLIDER
    Logarithmic, because the point count falls roughly as 1/tolerance, so equal
    thumb movements give equal proportional changes. Its range is set per shape:
    0.1 m to max(50 m, diagonal / 50). Position 0 is "keep every point".

  THE ?epsilon= PARAMETER
    A public URL contract, and it is in degrees. degreesToMetres() reads it as
    degrees of latitude (111 195 m each), so epsilon=0.0001 now means 11.1 m in
    every direction. epsilon=0 still keeps every point.

  Pure functions, no DOM. Runs in the browser (window.TrackSimplify) and in
  Node (module.exports) for tests.
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.1';
  var R = 6371008.8;                       // mean Earth radius, m
  var M_PER_DEG = R * Math.PI / 180;       // 111 195 m per degree of latitude
  var SLIDER_STEPS = 1000;
  var LO_M = 0.1;

  function lat(p) { return p.lat != null ? p.lat : p[0]; }
  function lon(p) { return p.lon != null ? p.lon : p[1]; }

  // Longitude difference in (-180, 180], so a path over the antimeridian works.
  function dLon(a, b) {
    var d = b - a;
    while (d > 180) d -= 360;
    while (d <= -180) d += 360;
    return d;
  }

  /*
    Douglas-Peucker in metres. Returns { points, indices, maxDevM }:
    the kept points (the same objects passed in), their indices, and the
    largest distance of any dropped point from the simplified path.
    tolM <= 0 (or not a number) keeps every point.
    keep (optional): indices that must survive, such as labelled points; the
    path is simplified between them.
  */
  function simplify(points, tolM, keep) {
    var n = points ? points.length : 0;
    if (n < 3 || !(tolM > 0)) {
      var all = [];
      for (var q = 0; q < n; q++) all.push(q);
      return { points: points ? points.slice() : [], indices: all, maxDevM: 0 };
    }
    var la = new Float64Array(n), lo = new Float64Array(n);
    for (var i = 0; i < n; i++) { la[i] = lat(points[i]); lo[i] = lon(points[i]); }

    var kept = new Uint8Array(n);
    kept[0] = 1; kept[n - 1] = 1;
    if (keep) for (var q2 = 0; q2 < keep.length; q2++) {
      var kk = keep[q2];
      if (kk > 0 && kk < n - 1 && kk === Math.floor(kk)) kept[kk] = 1;
    }
    var maxDev = 0;
    var stack = [];
    for (var s0 = 0, s1 = 1; s1 < n; s1++) if (kept[s1]) { stack.push(s0, s1); s0 = s1; }
    while (stack.length) {
      var b = stack.pop(), a = stack.pop();
      if (b - a < 2) continue;
      // Local plane at the segment: metres east (x) and north (y) of point a.
      var cosL = Math.max(1e-9, Math.cos((la[a] + la[b]) * Math.PI / 360));
      var kx = M_PER_DEG * cosL, ky = M_PER_DEG;
      var bx = dLon(lo[a], lo[b]) * kx, by = (la[b] - la[a]) * ky;
      var L2 = bx * bx + by * by;
      var worst = -1, at = -1;
      for (var j = a + 1; j < b; j++) {
        var px = dLon(lo[a], lo[j]) * kx, py = (la[j] - la[a]) * ky;
        var d2;
        if (L2 === 0) {
          d2 = px * px + py * py;
        } else {
          var u = (px * bx + py * by) / L2;
          if (u < 0) u = 0; else if (u > 1) u = 1;
          var ex = px - u * bx, ey = py - u * by;
          d2 = ex * ex + ey * ey;
        }
        if (d2 > worst) { worst = d2; at = j; }
      }
      var dev = Math.sqrt(worst);
      if (dev > tolM) {
        kept[at] = 1;
        stack.push(a, at, at, b);
      } else if (dev > maxDev) {
        maxDev = dev;
      }
    }
    var out = [], idx = [];
    for (var k = 0; k < n; k++) if (kept[k]) { out.push(points[k]); idx.push(k); }
    return { points: out, indices: idx, maxDevM: maxDev };
  }

  // Extent in metres: the diagonal of the box around the shape, longitude
  // unwrapped from the first point and scaled at the mean latitude.
  function diagonalM(points) {
    var n = points ? points.length : 0;
    if (n < 2) return 0;
    var lon0 = lon(points[0]);
    var minLa = Infinity, maxLa = -Infinity, minLo = Infinity, maxLo = -Infinity, sumLa = 0;
    for (var i = 0; i < n; i++) {
      var a = lat(points[i]), o = lon0 + dLon(lon0, lon(points[i]));
      if (a < minLa) minLa = a; if (a > maxLa) maxLa = a;
      if (o < minLo) minLo = o; if (o > maxLo) maxLo = o;
      sumLa += a;
    }
    var cosL = Math.max(1e-9, Math.cos(sumLa / n * Math.PI / 180));
    var w = (maxLo - minLo) * M_PER_DEG * cosL, h = (maxLa - minLa) * M_PER_DEG;
    return Math.sqrt(w * w + h * h);
  }

  function isClosed(points) {
    var n = points ? points.length : 0;
    if (n < 4) return false;
    return Math.abs(lat(points[0]) - lat(points[n - 1])) < 1e-7 &&
           Math.abs(dLon(lon(points[0]), lon(points[n - 1]))) < 1e-7;
  }

  // Median spacing between consecutive points, in metres.
  function medianSpacingM(points) {
    var n = points ? points.length : 0;
    if (n < 2) return 0;
    var step = Math.max(1, Math.floor((n - 1) / 2000));   // sample long tracks
    var ds = [];
    for (var i = step; i < n; i += step) {
      var cosL = Math.cos((lat(points[i]) + lat(points[i - 1])) * Math.PI / 360);
      var x = dLon(lon(points[i - 1]), lon(points[i])) * M_PER_DEG * cosL;
      var y = (lat(points[i]) - lat(points[i - 1])) * M_PER_DEG;
      ds.push(Math.sqrt(x * x + y * y));
    }
    ds.sort(function (p, q) { return p - q; });
    return ds[Math.floor(ds.length / 2)];
  }

  // Two significant figures, so the box shows 3, 12 or 450, not 3.0517.
  function round2(m) {
    if (!(m > 0)) return 0;
    var p = Math.pow(10, Math.floor(Math.log10(m)) - 1);
    return Math.round(m / p) * p;
  }

  /*
    The automatic tolerance in metres (0 = keep every point).
    opts.gps: true for a recorded GPS track (a GPX file).
  */
  function suggest(points, opts) {
    opts = opts || {};
    var n = points ? points.length : 0;
    if (n < 3) return 0;
    var closed = isClosed(points);
    if (closed && n <= 60) return 0;
    var view = diagonalM(points) / 2000;
    var gpsLike = opts.gps || (!closed && medianSpacingM(points) < 20);
    var floor = gpsLike ? 3 : LO_M;
    return round2(Math.min(Math.max(view, floor), range(points).hi));
  }

  // Slider range for this shape, in metres.
  function range(points) {
    return { lo: LO_M, hi: Math.max(50, diagonalM(points) / 50) };
  }

  // Slider position (0..SLIDER_STEPS) <-> tolerance (m). Position 0 is 0 m.
  function posToTol(pos, rng) {
    pos = Math.round(pos);
    if (!(pos > 0)) return 0;
    var f = (Math.min(pos, SLIDER_STEPS) - 1) / (SLIDER_STEPS - 1);
    return rng.lo * Math.pow(rng.hi / rng.lo, f);
  }
  function tolToPos(tol, rng) {
    if (!(tol > 0)) return 0;
    if (tol <= rng.lo) return 1;
    if (tol >= rng.hi) return SLIDER_STEPS;
    return 1 + Math.round((SLIDER_STEPS - 1) * Math.log(tol / rng.lo) / Math.log(rng.hi / rng.lo));
  }

  function degreesToMetres(deg) { return deg * M_PER_DEG; }

  // For the number box: 0.1-0.95 m to two decimals, 1-9.9 m to one, then whole metres.
  function format(m) {
    if (!(m > 0)) return '0';
    if (m < 1) return String(Math.round(m * 100) / 100);
    if (m < 10) return String(Math.round(m * 10) / 10);
    return String(Math.round(m));
  }

  var api = {
    VERSION: VERSION,
    SLIDER_STEPS: SLIDER_STEPS,
    simplify: simplify,
    suggest: suggest,
    range: range,
    posToTol: posToTol,
    tolToPos: tolToPos,
    degreesToMetres: degreesToMetres,
    diagonalM: diagonalM,
    isClosed: isClosed,
    medianSpacingM: medianSpacingM,
    format: format
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.TrackSimplify = api;
})(typeof window !== 'undefined' ? window : this);
