/*
  geosonify-corridor.js v1.0 — a shape with a width: "everything within 50 m of this"

  23 Dec 2026. A route, an outline or a set of points can carry a distance:
  the link then means every place within that distance of the shape (of its
  lines, and, for an area, its inside too). A search corridor along a track,
  a zone round a boundary, a walkway's width, "stay within 500 m of shore".

  Link parameter, add-only (the URL grammar only ever gains parameters):

    within=<distance>     a distance from the shape: a number of metres
                          ("within=50"), or with a unit, m or km
                          ("within=2.5km"). Greater than 0, at most 1000 km.
                          On the sky (a link with frame=) it is an angle:
                          degrees, or with deg, arcmin or arcsec
                          ("within=30arcsec"), up to 90 degrees.
                          It applies to the whole shape the link draws, so it
                          travels beside lbl= and sty= (and inside ?enc= when
                          the link is encrypted). An app from before this
                          version ignores it and shows the shape alone.

  The distance is a geodesic distance on the WGS84 ellipsoid, measured from
  the shape as the link defines it (its own side types: geodesic, rhumb or
  linear). That is the meaning; how it is drawn is separate and approximate.

  On the sky the sky view draws it the same way (geosonify-sky-view.js,
  setExtras), its width set from the view's own scale.

  Drawing: the corridor is drawn as the shape's own lines stroked with a
  round-ended, round-jointed pen as wide as the corridor, in its own map pane.
  A pen that wide draws exactly the union of discs along the line, so no
  polygon union is computed and no library is needed. Each part is stroked
  twice (a darker pen 3 pixels wider, then the fill colour), all the wide
  strokes first, so only the corridor's outer edge shows; the pane's opacity
  makes it see-through as one piece, with no darker overlaps. The pen width
  is set from the map's scale at the shape's middle latitude and redrawn on
  zoom; on Web Mercator the scale changes with latitude, so a corridor that
  runs far north or south is drawn up to a few per cent too wide or narrow at
  its ends (1.2% over a degree of latitude at 45°). Points get geodesic
  circles (Leaflet's own), areas their inside filled as well.

  API (window.GeosonifyCorridor):
    parse(value, sky)         metres (degrees on the sky), or null if not a distance
    format(x, sky)            the value to write ("50", "2.5km", "30arcsec")
    param(x, sky)             '' or '&within=…'
    draw(map, shapeLayer, metres, pointsLL)   draw (or clear, with metres null)
    clear(map)
    describe(x, sky)          "within 50 m", "within 30″"
*/
(function (global) {
  'use strict';
  var MAX_M = 1e6;
  var PANE = 'gsCorridorPane';
  var layers = null, onZoom = null, lastMap = null;

  // The value as typed, in the link's form (no spaces, unit in lower case).
  function canonical(v, sky) { return parse(v, sky) ? String(v).replace(/\s+/g, '').toLowerCase() : null; }
  // Metres on the Earth; degrees on the sky (sky true).
  function parse(v, sky) {
    if (v == null) return null;
    var m = /^\s*(\d+(?:\.\d+)?)\s*(m|km|deg|d|arcmin|am|arcsec|as)?\s*$/i.exec(String(v));
    if (!m) return null;
    var x = parseFloat(m[1]), u = (m[2] || '').toLowerCase();
    if (sky) {
      if (u === 'm' || u === 'km') return null;
      x = (u === 'arcmin' || u === 'am') ? x / 60 : (u === 'arcsec' || u === 'as') ? x / 3600 : x;
      return (x > 0 && x <= 90) ? x : null;
    }
    if (u && u !== 'm' && u !== 'km') return null;
    x *= (u === 'km' ? 1000 : 1);
    return (x > 0 && x <= MAX_M) ? x : null;
  }
  function trim(x, d) { return String(+x.toFixed(d == null ? 3 : d)); }
  function format(x, sky) {
    if (!(x > 0)) return '';
    if (sky) return fmtAngle(x);
    if (x >= 1000 && Math.abs(x / 1000 - Math.round(x / 100) / 10) < 1e-9 && trim(x / 1000).length < trim(x).length) return trim(x / 1000) + 'km';
    return trim(x);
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
  function param(x, sky) { var f = format(x, sky); return f ? '&within=' + f : ''; }
  function describe(x, sky) {
    if (!(x > 0)) return '';
    if (sky) return 'within ' + (x >= 1 ? trim(x, 3) + '°' : x * 60 >= 1 ? trim(x * 60, 2) + '′' : trim(x * 3600, 1) + '″');
    return 'within ' + (x >= 1000 ? trim(x / 1000) + ' km' : trim(x) + ' m');
  }

  function ensurePane(map) {
    if (map.getPane(PANE)) return map.getPane(PANE);
    var p = map.createPane(PANE);
    p.style.zIndex = 390;               // under the shape (overlayPane is 400)
    p.style.opacity = '0.32';
    p.style.pointerEvents = 'none';
    return p;
  }

  // The shape's parts from what is on the map: lines, rings (areas), circles, points.
  function partsOf(layer, out) {
    var L = global.L;
    if (!layer) return out;
    if (layer.eachLayer && !(layer instanceof L.Polyline)) { layer.eachLayer(function (l) { partsOf(l, out); }); return out; }
    if (layer instanceof L.Circle) { out.circles.push({ c: layer.getLatLng(), r: layer.getRadius() }); return out; }
    if (layer instanceof L.Polygon) {
      out.polys.push(layer.getLatLngs());       // filled once, holes kept
      flatten(layer.getLatLngs()).forEach(function (ring) { if (ring.length > 1) out.rings.push(ring.concat([ring[0]])); });
      return out;
    }
    if (layer instanceof L.Polyline) { flatten(layer.getLatLngs()).forEach(function (ln) { if (ln.length) out.lines.push(ln); }); return out; }
    if (layer.getLatLng) out.points.push(layer.getLatLng());
    return out;
  }
  function flatten(a) {
    if (!a.length) return [];
    if (a[0] && a[0].lat !== undefined) return [a];
    var r = [];
    a.forEach(function (x) { r = r.concat(flatten(x)); });
    return r;
  }

  function clear(map) {
    map = map || lastMap;
    if (layers && map) layers.forEach(function (l) { try { map.removeLayer(l); } catch (e) {} });
    layers = null;
    if (onZoom && map) { map.off('zoomend', onZoom); onZoom = null; }
  }

  function draw(map, shapeLayer, metres, pointsLL) {
    var L = global.L;
    clear(map);
    lastMap = map;
    if (!map || !L || !(metres > 0)) return;
    var parts = partsOf(shapeLayer, { lines: [], rings: [], polys: [], circles: [], points: [] });
    (pointsLL || []).forEach(function (p) { parts.points.push(L.latLng(p[0], p[1])); });
    if (!parts.lines.length && !parts.rings.length && !parts.circles.length && !parts.points.length) return;
    ensurePane(map);
    var lats = [];
    parts.lines.concat(parts.rings).forEach(function (ln) { ln.forEach(function (p) { lats.push(p.lat); }); });
    parts.circles.forEach(function (c) { lats.push(c.c.lat); });
    parts.points.forEach(function (p) { lats.push(p.lat); });
    var lat = lats.length ? (Math.min.apply(null, lats) + Math.max.apply(null, lats)) / 2 : 0;
    var EDGE = '#3c1361', FILL = '#9d4edd';
    var outer = [], inner = [];
    parts.lines.concat(parts.rings).forEach(function (ln) {
      outer.push(L.polyline(ln, { pane: PANE, color: EDGE, lineCap: 'round', lineJoin: 'round', interactive: false, fill: false }));
      inner.push(L.polyline(ln, { pane: PANE, color: FILL, lineCap: 'round', lineJoin: 'round', interactive: false, fill: false, opacity: 1 }));
    });
    parts.polys.forEach(function (pg) {
      inner.push(L.polygon(pg, { pane: PANE, stroke: false, fillColor: FILL, fillOpacity: 1, interactive: false }));
    });
    parts.circles.forEach(function (c) {
      outer.push(L.circle(c.c, { pane: PANE, radius: c.r + metres, color: EDGE, weight: 3, fillColor: FILL, fillOpacity: 1, interactive: false }));
    });
    parts.points.forEach(function (p) {
      outer.push(L.circle(p, { pane: PANE, radius: metres, color: EDGE, weight: 3, fillColor: FILL, fillOpacity: 1, interactive: false }));
    });
    function widths() {
      var z = map.getZoom();
      var mPerPx = 40075016.686 * Math.cos(lat * Math.PI / 180) / (256 * Math.pow(2, z));
      var w = Math.max(1, 2 * metres / mPerPx);
      outer.forEach(function (l) { if (l instanceof L.Polyline && !(l instanceof L.Polygon) && l.setStyle) l.setStyle({ weight: w + 3 }); });
      inner.forEach(function (l) { if (l instanceof L.Polyline && !(l instanceof L.Polygon) && l.setStyle) l.setStyle({ weight: w }); });
    }
    layers = outer.concat(inner);
    // Round an ellipse, keep its curve as smooth as it does (geosonify-ellipse.js, layer).
    if (shapeLayer && shapeLayer.options && shapeLayer.options.smoothFactor === 0) layers.forEach(function (l) { l.options.smoothFactor = 0; l._projectLatlngs = shapeLayer._projectLatlngs; });
    layers.forEach(function (l) { l.addTo(map); });
    widths();
    onZoom = widths;
    map.on('zoomend', onZoom);
  }

  var API = { parse: parse, canonical: canonical, format: format, param: param, describe: describe, draw: draw, clear: clear, VERSION: 'v1.0' };
  global.GeosonifyCorridor = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
