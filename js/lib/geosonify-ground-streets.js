/*
  geosonify-ground-streets.js  v0.2  — OpenStreetMap under or over the ground grid's video
  (29 Dec 2026). Used by tools/ground-grid.html only.

  Tiles come through geosonify-starpin-vtiles.js, as for the turn to Sky: OpenFreeMap's
  vector tiles, kept on the device for 30 days. They arrive as latitude and longitude and go
  through the scene's own layout (GeosonifyGroundCoast.layout), so streets, cells and coast
  agree at every width, on HEALPix's map as on the flat one. HEALPix's is cut into gores, so
  there each shape is first cut along the same lines.

  A tile is made into paths once for each scene. From each tile zoom to the next, the finer
  map fades in over the coarser. Past zoom 14 there is no finer map: true to a metre or so,
  it goes as the frame narrows from 30 m to 8 m.
*/
(function (global) {
  'use strict';
  var MAX = 14, D = Math.PI / 180, store = null, tell = [];
  var LIGHT = { land: '#f1eee6', water: '#a5cbe3', green: '#cfe3bf', sand: '#efe3bd', ice: '#fbfdfe', building: '#d8cfc4', casing: '#c3b8a8', major: '#ffd489', minor: '#ffffff', path: '#cdbfa9', river: '#a5cbe3', border: '#9a86a8' };
  var DARK = { land: '#55616d', water: '#06243c', green: '#4c6a55', sand: '#7a7058', ice: '#8d9ba8', building: '#7b8795', casing: '#2b343d', major: '#e0ae5c', minor: '#a9b5c1', path: '#87939f', river: '#06243c', border: '#c3aede' };
  var LINES = ['river', 'stream', 'border', 'path', 'minor', 'major'], AREAS = ['green', 'sand', 'ice', 'water', 'building'];
  var ROAD = { major: 'major', minor: 'minor', service: 'path', path: 'path' }, WIDE = { major: 14, minor: 8, path: 2.5, river: 6, stream: 2.5, border: 0 };
  function tiles() {
    var T = global.GeosonifyStarpinTiles;
    return store || (store = T.createStore({ layers: T.MAP_LAYERS, memMax: 48, onTile: function () { tell.forEach(function (f) { f(); }); } }));
  }
  function lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function lat(y, z) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / Math.pow(2, z)))) / D; }
  // A tile's west, east, south, north. y of -1 and of 2^z are what Web Mercator leaves off at the poles.
  function edges(z, x, y) { var n = Math.pow(2, z); return [lon(x, z), lon(x + 1, z), y >= n ? -90 : lat(y + 1, z), y < 0 ? 90 : lat(y, z)]; }

  // ── Which tiles ──────────────────────────────────────────────────────
  // px: how wide to show a tile at a zoom's start, for a frame 1080 high; most: the deepest zoom.
  function zoomFor(sc, V, px, most) {
    var perLon = sc.frame.to([sc.centre[0], sc.centre[1] + 1])[0] * sc.factor * Math.hypot(V.m[0], V.m[2]) * V.s;
    return Math.max(0, Math.min(most || MAX, Math.log2(360 * perLon / ((px || 560) * Math.min(V.W, V.H) / 1080))));
  }
  function reach(V) {
    var m = V.m, det = Math.abs(m[0] * m[3] - m[1] * m[2]), w = V.W / 2 / V.s, h = V.H / 2 / V.s;
    return [(Math.abs(m[3]) * w + Math.abs(m[1]) * h) / det * 1.02, (Math.abs(m[2]) * w + Math.abs(m[0]) * h) / det * 1.02];
  }
  // The scene's boxes, in metres, that a tile falls in: one, or several across HEALPix's gores.
  function spread(sc, z, x, y) {
    var S = sc.spread || (sc.spread = new Map()), k = z + '/' + x + '/' + y, had = S.get(k); if (had) return had;
    var e = edges(z, x, y), out = [], Y = global.GeosonifyGroundCoast.layout(sc);
    Y.boxes.forEach(function (o) {
      var b = o.box, w = Math.max(e[0], b[0]), E = Math.min(e[1], b[1]), s = Math.max(e[2], b[2]), n = Math.min(e[3], b[3]); if (w >= E || s >= n) return;
      var B = [1e99, 1e99, -1e99, -1e99];
      for (var i = 0; i < 5; i++) for (var j = 0; j < 5; j++) { var p = o.put(w + (E - w) * i / 4, s + (n - s) * j / 4); B = [Math.min(B[0], p[0]), Math.min(B[1], p[1]), Math.max(B[2], p[0]), Math.max(B[3], p[1])]; }
      var gx = (B[2] - B[0]) * (Y.cut ? 0.06 : 0.01), gy = (B[3] - B[1]) * (Y.cut ? 0.06 : 0.01); out.push([B[0] - gx, B[1] - gy, B[2] + gx, B[3] + gy]);
    });
    S.set(k, out); return out;
  }
  /* Every tile of zoom z in the frame: [z, x, y, q], q being which copy of the world. */
  function inView(sc, V, z) {
    var R = reach(V), turn = global.GeosonifyGroundCoast.layout(sc).turn, out = [];
    function seen(z, x, y, q) { return spread(sc, z, x, y).some(function (B) { var ox = turn[0] * q - V.x, oy = turn[1] * q - V.y; return B[2] + ox > -R[0] && B[0] + ox < R[0] && B[3] + oy > -R[1] && B[1] + oy < R[1]; }); }
    function down(Z, x, y, q) {
      if (Z > 1 && !seen(Z, x, y, q) || Z === z && !seen(Z, x, y, q)) return;
      if (Z === z) return out.push([z, x, y, q]);
      for (var i = 0; i < 4; i++) down(Z + 1, 2 * x + (i & 1), 2 * y + (i >> 1), q);
    }
    for (var q = -2; q < 3; q++) {
      down(0, 0, 0, q);
      for (var x = 0; x < 4; x++) [-1, 4].forEach(function (y) { if (seen(2, x, y, q)) out.push([2, x, y, q]); });
    }
    return out;
  }

  // ── A tile as paths ──────────────────────────────────────────────────
  function flat(pts) { var o = new Float64Array(pts.length * 2); for (var i = 0; i < pts.length; i++) { o[2 * i] = pts[i][1]; o[2 * i + 1] = pts[i][0]; } return o; }
  function lineIn(r, b) {                                    // the parts of a line inside a box
    var out = [], cur = null;
    for (var i = 0; i + 3 < r.length; i += 2) {
      var x = r[i], y = r[i + 1], dx = r[i + 2] - x, dy = r[i + 3] - y, u = 0, v = 1;
      [[dx, b[0] - x, b[1] - x], [dy, b[2] - y, b[3] - y]].forEach(function (s) { if (!s[0]) { if (s[1] > 0 || s[2] < 0) v = -1; return; } var p = s[1] / s[0], q = s[2] / s[0]; u = Math.max(u, Math.min(p, q)); v = Math.min(v, Math.max(p, q)); });
      if (u >= v) { cur = null; continue; }
      if (!cur || u > 0) out.push(cur = [x + dx * u, y + dy * u]); cur.push(x + dx * v, y + dy * v); if (v < 1) cur = null;
    }
    return out;
  }
  /* geo: what the tile holds, or null for a pole. Returns pieces { o: middle in metres, u:
     metres a unit, box, paths }, each path in small units about its own middle. */
  function pieces(sc, z, x, y, geo) {
    var C = global.GeosonifyGroundCoast, Y = C.layout(sc), e = edges(z, x, y), out = [];
    Y.boxes.forEach(function (o) {
      var b = o.box, w = Math.max(e[0], b[0]), E = Math.min(e[1], b[1]), s = Math.max(e[2], b[2]), n = Math.min(e[3], b[3]); if (w >= E || s >= n) return;
      var mid = o.put((w + E) / 2, (s + n) / 2), c0 = o.put(w, s), c1 = o.put(E, n), u = Math.max(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) / 4096, 1e-9), P = {};
      // Off the flat map a long straight edge bends, so it goes in short steps.
      var most = Y.cut ? 1 : 1e9, whole = !Y.cut || (e[0] - 1 >= b[0] && e[1] + 1 <= b[1] && e[2] - 1 >= b[2] && e[3] + 1 <= b[3]);
      function path(k) { return P[k] || (P[k] = new Path2D()); }
      function add(p, r, close, skip) {
        var n = r.length / 2, at = function (x, y) { var q = o.put(x, y); return [(q[0] - mid[0]) / u, (q[1] - mid[1]) / u]; }, down = false;
        for (var i = 0; i < n; i++) {
          var j = (i + 1) % n, X = r[2 * i], y0 = r[2 * i + 1], dx = r[2 * j] - X, dy = r[2 * j + 1] - y0, a;
          if (!down) { a = at(X, y0); p.moveTo(a[0], a[1]); down = true; }
          if (j === 0 && !close) break;
          if (skip && skip(X, y0, X + dx, y0 + dy)) { down = false; continue; }
          for (var m = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / most) || 1, k = 1; k <= m; k++) { a = at(X + dx * k / m, y0 + dy * k / m); p.lineTo(a[0], a[1]); }
        }
        if (close && !skip) p.closePath();
      }
      function area(k, r) { r = whole ? r : C.clip(r, b); if (r.length > 5) add(path(k), r, true); return r; }
      add(path('ground'), new Float64Array([w, s, E, s, E, n, w, n]), true);
      if (!geo) { if (y < 0) add(path('water'), new Float64Array([w, s, E, s, E, n, w, n]), true); else add(path('ice'), new Float64Array([w, s, E, s, E, n, w, n]), true); }
      else {
        (geo.areas || []).forEach(function (a) { a.rings.forEach(function (r) { area(a.kind, flat(r)); }); });
        geo.water.forEach(function (a) {
          var r = area('water', flat(a.pts));
          // a shore is any edge but those where the world was cut into tiles, or into gores
          if (r.length > 5) add(path('shore'), r, true, function (x, y, X, Y) {
            var g = 1e-9; return (x <= e[0] + g && X <= e[0] + g) || (x >= e[1] - g && X >= e[1] - g) || (y <= e[2] + g && Y <= e[2] + g) || (y >= e[3] - g && Y >= e[3] - g) || (!whole && C.along(b, x, y, X, Y));
          });
        });
        var line = function (k, pts) { var r = flat(pts); (whole ? [r] : lineIn(r, b)).forEach(function (l) { add(path(k), l, false); }); };
        geo.waterways.forEach(function (a) { line(a.big ? 'river' : 'stream', a.pts); });
        geo.borders.forEach(function (a) { line('border', a.pts); });
        geo.roads.forEach(function (a) { line(ROAD[a.cls], a.pts); });
      }
      out.push({ o: mid, u: u, paths: P });
    });
    return out;
  }
  function get(sc, z, x, y) {                                // a tile's pieces, or null while it is on its way
    var M = sc.streets || (sc.streets = new Map()), k = z + '/' + x + '/' + y, had = M.get(k);
    if (had) { M.delete(k); M.set(k, had); return had; }
    var geo = null; if (y >= 0 && y < Math.pow(2, z)) { geo = tiles().request(z, x, y); if (!geo) return null; }
    M.set(k, had = pieces(sc, z, x, y, geo)); if (M.size > 260) M.delete(M.keys().next().value); return had;
  }
  // The zooms to draw, coarser first: [[zoom, strength]].
  function zooms(sc, V) {
    var z = zoomFor(sc, V), a = Math.floor(z), f = Math.max(0, Math.min(1, (z - a - 0.45) / 0.5)); f = f * f * (3 - 2 * f);
    return a >= MAX || f <= 0 ? [[a, 1]] : f >= 1 ? [[a + 1, 1]] : [[a, 1], [a + 1, f]];
  }
  function strength(m) { return Math.max(0, Math.min(1, Math.log(m / 8) / Math.log(30 / 8))); }

  // ── Drawing ──────────────────────────────────────────────────────────
  function gather(sc, V, z, stand) {
    var turn = global.GeosonifyGroundCoast.layout(sc).turn, out = [], used = {};
    inView(sc, V, z).forEach(function (t) {
      var Z = t[0], x = t[1], y = t[2], T = get(sc, Z, x, y);
      if (!T && stand) for (var M = sc.streets; !T && Z > 0;) { Z--; x >>= 1; y >>= 1; T = M && M.get(Z + '/' + x + '/' + y); }   // a coarser one stands in
      var k = [Z, x, y, t[3]].join(); if (!T || used[k]) return; used[k] = 1;
      T.forEach(function (p) {
        var ox = p.o[0] + turn[0] * t[3] - V.x, oy = p.o[1] + turn[1] * t[3] - V.y, m = V.m, s = V.s * p.u;
        out.push({ z: Z, paths: p.paths, M: { a: m[0] * s, b: m[2] * s, c: m[1] * s, d: m[3] * s, e: V.W / 2 + (m[0] * ox + m[1] * oy) * V.s, f: V.H / 2 + (m[2] * ox + m[3] * oy) * V.s } });
      });
    });
    return out.sort(function (a, b) { return a.z - b.z; });
  }
  function all(list, k) { var P = null; list.forEach(function (p) { if (p.paths[k]) (P = P || new Path2D()).addPath(p.paths[k], p.M); }); return P; }
  // A line's width: a share of the frame by zoom, or its true width on the ground if that is more.
  function broad(k, V, sc, z) {
    var M = Math.min(V.W, V.H) / 1080, g = { major: 0.9 + Math.max(0, z - 6) * 0.42, minor: 0.7 + Math.max(0, z - 11) * 0.8, path: 0.6 + Math.max(0, z - 12) * 0.5, river: 1 + Math.max(0, z - 7) * 0.3, stream: 0.7 + Math.max(0, z - 11) * 0.3, border: 1.6 }[k];
    return Math.max(g * M, WIDE[k] * sc.factor * V.s);
  }
  function sheetFor(sc, W, H) { var c = sc.over || (sc.over = document.createElement('canvas')); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } var x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, W, H); return x; }
  /* The full map, behind the cells. C: its colours. */
  function ground(ctx, sc, V, C) {
    var Z = zooms(sc, V), z = zoomFor(sc, V), st = strength(V.wide);
    if (st <= 0) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = C.land; ctx.fillRect(0, 0, V.W, V.H); return; }   // nothing left to show but its colour
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); if (sc.world) global.GeosonifyGroundGrid.globe(ctx, sc, V);
    Z.forEach(function (q, n) {
      if (!n) return paint(ctx, q[0], st);
      var x = sheetFor(sc, V.W, V.H); paint(x, q[0], st); ctx.globalAlpha = q[1]; ctx.drawImage(x.canvas, 0, 0); ctx.globalAlpha = 1;
    });
    ctx.restore();
    function paint(x, zoom, st) {
      var list = gather(sc, V, zoom, true); x.lineJoin = x.lineCap = 'round';
      function fill(p, k) { if (!p.paths[k]) return; var P = new Path2D(); P.addPath(p.paths[k], p.M); x.fillStyle = x.strokeStyle = C[k] || C.land; x.fill(P); if (k === 'ground' || k === 'water' || k === 'ice') { x.lineWidth = 0.7; x.stroke(P); } }
      list.forEach(function (p) { fill(p, 'ground'); }); if (st <= 0) return; x.globalAlpha = st;
      list.forEach(function (p) { AREAS.forEach(function (k) { if (k !== 'building') fill(p, k); }); });
      var L = LINES.map(function (k) { return [k, all(list, k), broad(k, V, sc, z)]; });
      L.forEach(function (l) { if (l[1] && l[0] === 'river' || l[1] && l[0] === 'stream') { x.strokeStyle = C.river; x.lineWidth = l[2]; x.stroke(l[1]); } });
      list.forEach(function (p) { fill(p, 'building'); });
      var edge = 1.6 * Math.min(V.W, V.H) / 1080;
      L.forEach(function (l) { if (l[1] && (l[0] === 'minor' && z > 12.5 || l[0] === 'major' && z > 8)) { x.strokeStyle = C.casing; x.lineWidth = l[2] + edge; x.stroke(l[1]); } });
      L.forEach(function (l) { if (!l[1] || l[0] === 'river' || l[0] === 'stream') return; x.strokeStyle = C[l[0]]; x.lineWidth = l[2]; x.stroke(l[1]); });
      x.globalAlpha = 1;
    }
  }
  /* Shores, rivers, borders and roads in one colour, over the cells. */
  function lines(ctx, sc, V, colour, st) {
    var z = zoomFor(sc, V); ctx.save(); ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = colour;
    zooms(sc, V).forEach(function (q) {
      var list = gather(sc, V, q[0], false);
      ['shore'].concat(LINES).forEach(function (k) {
        var P = all(list, k); if (!P) return; ctx.globalAlpha = st * q[1] * (k === 'path' || k === 'stream' ? 0.55 : k === 'minor' ? 0.8 : 1);
        ctx.lineWidth = k === 'shore' ? 0.0028 * Math.min(V.W, V.H) : Math.min(broad(k, V, sc, z), 0.012 * Math.min(V.W, V.H)); ctx.stroke(P);
      });
    });
    ctx.restore();
  }
  // OpenStreetMap asks to be named wherever its map is shown.
  var BY = '\u00a9 OpenStreetMap contributors, OpenMapTiles, OpenFreeMap';
  function credit(ctx, V, look, a) { words(ctx, V, [BY], a * strength(V.wide)); }
  // Credits, in the bottom right corner, over as many lines as they need.
  function words(ctx, V, L, a) {
    if (a < 0.01) return;
    var M = Math.min(V.W, V.H), f = M * 0.019, most = V.W * 0.5, rows = [];
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = Math.min(1, a); ctx.font = '600 ' + f + 'px -apple-system, "SF Pro Display", Inter, "Segoe UI", Roboto, "Noto Sans", sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    L.forEach(function (t) { var row = ''; t.split(' ').forEach(function (w) { if (row && ctx.measureText(row + ' ' + w).width > most) { rows.push(row); row = w; } else row += (row ? ' ' : '') + w; }); rows.push(row); });
    var w = Math.max.apply(null, rows.map(function (t) { return ctx.measureText(t).width; })), x = V.W - f * 0.9, y = V.H - f * 0.9, h = f * 1.3; ctx.fillStyle = '#101418'; ctx.fillRect(x - w - f * 0.5, y - f * 1.15 - h * (rows.length - 1), w + f, f * 1.65 + h * (rows.length - 1)); ctx.fillStyle = '#ffffff';
    rows.forEach(function (t, i) { ctx.fillText(t, x, y - h * (rows.length - 1 - i)); }); ctx.restore();
  }

  // ── Loading ──────────────────────────────────────────────────────────
  function missing(sc, V) {
    if (strength(V.wide) <= 0) return []; var out = [];
    zooms(sc, V).forEach(function (q) { inView(sc, V, q[0]).forEach(function (t) { if (!get(sc, t[0], t[1], t[2])) out.push(t.join('/')); }); }); return out;
  }
  // Waits for everything this frame needs, having asked too for what comes after it.
  function wait(sc, V, ahead, C, cancelled) { return hold(function (v) { return missing(sc, v); }, V, ahead, sc, cancelled, 'The street map'); }
  async function hold(missing, V, ahead, sc, cancelled, what) {
    var left = missing(V), tick = Math.floor(performance.now() / 250); if (sc.asked !== tick) { sc.asked = tick; ahead.forEach(missing); }
    for (var since = performance.now(), was = left.length; left.length && !(cancelled && cancelled());) {
      await new Promise(function (r) { setTimeout(r, 40); }); left = missing(V);
      if (left.length !== was) { was = left.length; since = performance.now(); }
      else if (performance.now() - since > 30000) throw new Error(what + ' stopped loading. Check the connection and try again.');
    }
  }
  global.GeosonifyGroundStreets = { LIGHT: LIGHT, DARK: DARK, ground: ground, lines: lines, credit: credit, wait: wait, strength: strength, missing: missing, hold: hold, words: words, BY: BY, zoomFor: zoomFor, inView: inView, onTile: function (f) { tell.push(f); }, _use: function (s) { store = s; } };
})(typeof window !== 'undefined' ? window : globalThis);
