/*
  geosonify-ground-air.js  v0.1  — aerial imagery under the ground grid's video
  (29 Dec 2026). Used by tools/ground-grid.html only.

  Photographs between a width chosen for them to come in and the width where they run out of
  detail; the street map (geosonify-ground-streets.js) on either side of that. It answers to
  the same calls as the street map, so the video treats the two alike.

  WHERE THE PICTURES COME FROM. 'open' takes, tile by tile, the first of these that has one:
  national surveys free to republish with credit, then the Sentinel-2 mosaic of the world,
  10 m a pixel. 'esri' is Esri's World Imagery, sharper in most places, but its published
  terms name still maps and not video. 'own' is any address with {z}, {x} and {y}.
  A tile that no source has is stretched from the one above it. How far down pictures go is
  found at the pin, before filming.

  Web Mercator tiles are laid through the scene's own layout (GeosonifyGroundCoast.layout) in
  small patches, fine enough that each is a plain stretch, so they agree with cells and streets.
*/
(function (global) {
  'use strict';
  var D = Math.PI / 180, FOLD = Math.asin(2 / 3) / D, MAPPED = 480, bank = new Map(), queue = [], busy = 0, tell = [], seen = new Set(), shown = 0;
  var OPEN = [
    { id: 'linz', url: 'https://basemaps.linz.govt.nz/v1/tiles/aerial/WebMercatorQuad/{z}/{x}/{y}.webp?api=d01m8md2xa94em8zg2qhske3d4m', min: 11, max: 22, box: [166, 179.2, -47.6, -34], by: 'Imagery sourced from LINZ, CC BY 4.0' },
    { id: 'nyc', url: 'https://tiles.arcgis.com/tiles/yG5s3afENB5iO9fj/arcgis/rest/services/NYC_Orthos_2024/MapServer/tile/{z}/{y}/{x}', min: 12, max: 20, box: [-74.27, -73.68, 40.49, 40.92], by: 'Orthoimagery \u00a9 City of New York, OTI, CC BY 4.0' },
    { id: 'ign', url: 'https://data.geopf.fr/wmts?service=WMTS&request=GetTile&version=1.0.0&tilematrixset=PM&tilematrix={z}&tilecol={x}&tilerow={y}&layer=ORTHOIMAGERY.ORTHOPHOTOS&format=image/jpeg&style=normal', min: 11, max: 19, box: [-5.2, 9.6, 41.3, 51.1], by: 'BD ORTHO, IGN (France), Licence Ouverte 2.0' },
    { id: 'usgs', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}?blankTile=false', min: 9, max: 16, box: [-125, -66.5, 24.4, 49.4], by: 'USGS The National Map: Orthoimagery' },
    { id: 's2', url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', min: 0, max: 14, by: 'Sentinel-2 cloudless, https://s2maps.eu by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0' }
  ];
  var ESRI = [{ id: 'esri', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false', min: 0, max: 20, by: 'Esri, Maxar, Earthstar Geographics, and the GIS User Community' }];
  function list(C) {
    if (C.source === 'esri') return ESRI;
    if (C.source === 'own') return C.url ? [{ id: 'own:' + C.url, url: C.url, min: 0, max: 22, by: C.by || '' }] : [];
    return OPEN;
  }
  function lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function lat(y, z) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / Math.pow(2, z)))) / D; }
  function ST() { return global.GeosonifyGroundStreets; }

  // ── Fetching ─────────────────────────────────────────────────────────
  function pump() { while (busy < 8 && queue.length) { busy++; queue.shift()().then(next, next); } }
  function next() { busy--; pump(); }
  async function picture(url) {
    for (var go = 0; go < 2; go++) {
      try {
        var r = await fetch(url, { mode: 'cors' });
        if (r.status === 429 || r.status >= 500) { await new Promise(function (k) { setTimeout(k, 600); }); continue; }
        if (!r.ok || r.status === 204) return null;
        var b = await r.blob(); if (b.size < 60) return null; return await createImageBitmap(b);
      } catch (e) { await new Promise(function (k) { setTimeout(k, 150); }); }   // often a refusal without the headers that would say so
    }
    return null;
  }
  // The tile, null where no source has it, or undefined while it is on its way.
  function tile(C, z, x, y, urgent) {
    var S = list(C), k = (S[0] ? S[0].id : '') + (C.source === 'open' ? '+' : '') + '/' + z + '/' + x + '/' + y, had = bank.get(k);
    if (had) { bank.delete(k); bank.set(k, had); return had.wait ? undefined : had.bmp ? had : null; }
    var a = lon(x + 0.5, z), b = lat(y + 0.5, z), can = S.filter(function (s) { return z >= s.min && z <= s.max && (!s.box || (a >= s.box[0] && a <= s.box[1] && b >= s.box[2] && b <= s.box[3])); });
    var T = { wait: can.length > 0, bmp: null, by: '' }; bank.set(k, T);
    if (bank.size > 700) bank.forEach(function (t, q) { if (bank.size > 600 && !t.wait) { if (t.bmp) t.bmp.close(); bank.delete(q); } });
    if (!can.length) return null;
    queue[urgent ? 'unshift' : 'push'](async function () {
      for (var i = 0; i < can.length && !T.bmp; i++) { T.bmp = await picture(can[i].url.replace('{z}', z).replace('{x}', x).replace('{y}', y)); T.by = can[i].by; T.id = can[i].id; }
      T.wait = false; tell.forEach(function (f) { f(); });
    }); pump(); return undefined;
  }
  // The tile or the nearest above it that exists: { bmp, by, z, x, y }, or undefined while unknown.
  function best(C, z, x, y) {
    for (; z >= 0; z--, x >>= 1, y >>= 1) { var T = tile(C, z, x, y); if (T === undefined) return undefined; if (T) return { bmp: T.bmp, by: T.by, z: z, x: x, y: y }; } return null;
  }

  // ── How far down the pictures go here ────────────────────────────────
  function at(sc, z) { var n = Math.pow(2, z), l = Math.min(85, Math.max(-85, sc.centre[0])) * D; return [Math.min(n - 1, Math.floor((sc.centre[1] + 180) / 360 * n)), Math.floor((1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2 * n)]; }
  function depth(sc, C) {                                    // the deepest zoom at the pin: found, or for now the most there could be
    var key = C.source + (C.url || ''); if (sc.airKey !== key) { sc.airKey = key; sc.airTop = null; }
    if (sc.airTop != null) return sc.airTop;
    var a = sc.centre[1], b = sc.centre[0], z = list(C).reduce(function (m, s) { return !s.box || (a >= s.box[0] && a <= s.box[1] && b >= s.box[2] && b <= s.box[3]) ? Math.max(m, s.max) : m; }, -1), most = z;
    for (; z >= 0; z--) { var p = at(sc, z), T = tile(C, z, p[0], p[1], true); if (T === undefined) return most; if (T) return (sc.airTop = z); }
    return (sc.airTop = -1);
  }
  // Metres a picture's pixel covers at the pin.
  function grain(sc, C) { var z = depth(sc, C); return z < 0 ? Infinity : 40075017 * Math.cos(sc.centre[0] * D) / 256 / Math.pow(2, z); }
  function ramp(m, lo, hi) { var f = Math.max(0, Math.min(1, Math.log(m / lo) / Math.log(hi / lo))); return f * f * (3 - 2 * f); }
  /* How much picture to show in a frame m metres wide. It comes in as the frame narrows from
     C.from to a third of it, and goes when the frame is down to 130, then 50, pixels of it. */
  function air(m, sc, C) { var g = grain(sc, C); if (!isFinite(g)) return 0; return ramp(m, 50 * g, 130 * g) * (C.from ? 1 - ramp(m, C.from / 3, C.from) : 1); }

  // ── Drawing ──────────────────────────────────────────────────────────
  // mid, ym: the patch's middle, which says which of the map's pieces it belongs to.
  function put(sc, x, y, mid, ym) {
    if (ym == null) ym = y;
    var L = global.GeosonifyGroundCoast.layout(sc); if (!L.cut) return L.boxes[0].put(x, y);
    var B = L.boxes, e = B[0].box; if (ym >= e[2] && ym <= e[3]) return B[0].put(x, y);
    for (var i = 1; i < B.length; i++) { var b = B[i].box; if (mid >= b[0] && mid < b[1] && ym >= b[2] && ym <= b[3]) return B[i].put(x, y); }
    return B[0].put(x, y);
  }
  /* The patches of a tile: { o: its middle in metres, P: [part of the picture, then its middle
     and its two sides in metres from o] }. */
  function mesh(sc, z, x, y) {
    var M = sc.air || (sc.air = new Map()), k = z + '/' + x + '/' + y, had = M.get(k); if (had) return had;
    var cut = global.GeosonifyGroundCoast.layout(sc).cut, n = z < 2 ? 32 : z < 4 ? 16 : z < 6 ? 8 : z < 9 ? 4 : z < 11 ? 2 : 1, w = cut ? n : z < 1 ? 4 : 1, P = [], o = put(sc, lon(x + 0.5, z), lat(y + 0.5, z), lon(x + 0.5, z));
    // HEALPix's map folds at these latitudes, so patches stop there.
    var V = []; for (var q = 0; q <= n; q++) V.push(q / n);
    if (cut) [FOLD, -FOLD].forEach(function (l) { var v = (1 - Math.log(Math.tan(l * D) + 1 / Math.cos(l * D)) / Math.PI) / 2 * Math.pow(2, z) - y; if (v > 1e-6 && v < 1 - 1e-6) V.push(v); }); V.sort(function (a, b) { return a - b; });
    for (var j = 0; j + 1 < V.length; j++) for (var i = 0; i < w; i++) {
      var x0 = lon(x + i / w, z), x1 = lon(x + (i + 1) / w, z), y0 = lat(y + V[j], z), y1 = lat(y + V[j + 1], z), mid = (x0 + x1) / 2;
      if (V[j + 1] - V[j] < 1e-9) continue;
      var ym = (y0 + y1) / 2, a = put(sc, x0, y0, mid, ym), b = put(sc, x1, y0, mid, ym), c = put(sc, x0, y1, mid, ym), d = put(sc, x1, y1, mid, ym);
      P.push([i / w, V[j], 1 / w, V[j + 1] - V[j], (a[0] + b[0] + c[0] + d[0]) / 4 - o[0], (a[1] + b[1] + c[1] + d[1]) / 4 - o[1], (b[0] - a[0] + d[0] - c[0]) / 2, (b[1] - a[1] + d[1] - c[1]) / 2, (c[0] - a[0] + d[0] - b[0]) / 2, (c[1] - a[1] + d[1] - b[1]) / 2]);
    }
    M.set(k, had = { o: o, P: P }); if (M.size > 3000) M.delete(M.keys().next().value); return had;
  }
  function zooms(sc, V, C) {
    var top = depth(sc, C), M = Math.min(V.W, V.H), z = Math.min(top, ST().zoomFor(sc, V, Math.max(330, Math.min(MAPPED, 330 * Math.sqrt(M / 1080))) * 1.0, 22)), a = Math.floor(z), f = Math.max(0, Math.min(1, (z - a - 0.45) / 0.5)); f = f * f * (3 - 2 * f);
    return a >= top || f <= 0 ? [[a, 1]] : f >= 1 ? [[a + 1, 1]] : [[a, 1], [a + 1, f]];
  }
  function photos(ctx, sc, V, C, zoom) {
    var turn = global.GeosonifyGroundCoast.layout(sc).turn, m = V.m, used = {}, L = [];
    ST().inView(sc, V, zoom).forEach(function (t) {
      if (t[2] < 0 || t[2] >= Math.pow(2, t[0])) return;     // the poles, which these tiles leave out
      var z = t[0], x = t[1], y = t[2], T = best(C, z, x, y);
      while (!T && z > 0) { z--; x >>= 1; y >>= 1; T = best(C, z, x, y); }   // while it loads, whatever is there
      if (!T) return; var k = [T.z, T.x, T.y, t[3]].join(); if (!used[k]) { used[k] = 1; L.push([T, t[3]]); }
    });
    L.sort(function (a, b) { return a[0].z - b[0].z; }); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    L.forEach(function (l) {
      var T = l[0], G = mesh(sc, T.z, T.x, T.y), ox = G.o[0] + turn[0] * l[1] - V.x, oy = G.o[1] + turn[1] * l[1] - V.y, w = T.bmp.width, h = T.bmp.height; if (T.by) seen.add(T.by);
      G.P.forEach(function (p) {
        var X = V.W / 2 + (m[0] * (ox + p[4]) + m[1] * (oy + p[5])) * V.s, Y = V.H / 2 + (m[2] * (ox + p[4]) + m[3] * (oy + p[5])) * V.s;
        var a = (m[0] * p[6] + m[1] * p[7]) * V.s, b = (m[2] * p[6] + m[3] * p[7]) * V.s, c = (m[0] * p[8] + m[1] * p[9]) * V.s, d = (m[2] * p[8] + m[3] * p[9]) * V.s;
        var rx = (Math.abs(a) + Math.abs(c)) / 2 + 1, ry = (Math.abs(b) + Math.abs(d)) / 2 + 1; if (X < -rx || Y < -ry || X > V.W + rx || Y > V.H + ry) return;
        // each patch laps a little over the next, so nothing shows between them
        var g = 0.6 / Math.max(1, Math.hypot(a, b)), e = 0.6 / Math.max(1, Math.hypot(c, d));
        ctx.setTransform(a, b, c, d, X, Y); ctx.drawImage(T.bmp, p[0] * w, p[1] * h, p[2] * w, p[3] * h, -0.5 - g, -0.5 - e, 1 + 2 * g, 1 + 2 * e);
      });
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  function sheet(sc, k, V) { var c = sc[k] || (sc[k] = document.createElement('canvas')); if (c.width !== V.W || c.height !== V.H) { c.width = V.W; c.height = V.H; } var x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, V.W, V.H); return x; }
  function ground(ctx, sc, V, C) {
    var a = air(V.wide, sc, C); shown = a; seen.clear();
    if (a < 1 || V.wide > 4e6) ST().ground(ctx, sc, V, C);   // under the widest pictures too, for the poles
    if (a <= 0) return;
    var x = sheet(sc, 'airA', V); zooms(sc, V, C).forEach(function (q, n) {
      if (!n) return photos(x, sc, V, C, q[0]);
      var y = sheet(sc, 'airB', V); photos(y, sc, V, C, q[0]); x.globalAlpha = q[1]; x.drawImage(y.canvas, 0, 0); x.globalAlpha = 1;
    });
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); if (sc.world) global.GeosonifyGroundGrid.globe(ctx, sc, V); ctx.globalAlpha = a; ctx.drawImage(x.canvas, 0, 0); ctx.restore();
  }
  // How much there is behind the cells: pictures or streets.
  function strength(m, sc, C) { return Math.max(ST().strength(m), sc && C ? air(m, sc, C) : 0); }
  function credit(ctx, V, look, a) {
    var L = []; if (shown > 0.02) seen.forEach(function (s) { L.push(s); });
    if (shown < 0.98 && ST().strength(V.wide) > 0) L.push(ST().BY);
    if (L.length) ST().words(ctx, V, L, a * (shown > 0.02 ? 1 : ST().strength(V.wide)));
  }

  // ── Loading ──────────────────────────────────────────────────────────
  function missing(sc, V, C) {
    var a = air(V.wide, sc, C), out = a < 1 || V.wide > 4e6 ? ST().missing(sc, V) : [];
    if (sc.airTop == null) out.push('depth');
    if (a > 0) zooms(sc, V, C).forEach(function (q) { ST().inView(sc, V, q[0]).forEach(function (t) { if (t[2] >= 0 && t[2] < Math.pow(2, t[0]) && best(C, t[0], t[1], t[2]) === undefined) out.push(t.join('/')); }); });
    return out;
  }
  async function wait(sc, V, ahead, C, cancelled) {
    return ST().hold(function (v) { return missing(sc, v, C); }, V, ahead, sc, cancelled, 'The aerial imagery').then(function () {
      if (sc.airTop === -1) throw new Error('No aerial imagery loaded here. ' + (C.source === 'own' ? 'Check the address: it needs {z}, {x} and {y}, and its server has to let web pages use its pictures.' : 'Check the connection, or choose another source.'));
    });
  }
  global.GeosonifyGroundAir = { ground: ground, strength: strength, credit: credit, wait: wait, missing: missing, air: air, depth: depth, onTile: function (f) { tell.push(f); }, OPEN: OPEN, ESRI: ESRI };
})(typeof window !== 'undefined' ? window : globalThis);
