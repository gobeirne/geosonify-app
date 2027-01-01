/*
  geosonify-starpin-map.js v0.2 — the lattice over a real map

  v0.1 drew the HEALPix grid on a blank canvas and called it "the terrain".
  That was a cop-out: you cannot walk in a straight line across a river, a
  motorway or somebody's paddock, and a map implying you can is unsafe as well
  as unhelpful. This version puts the lattice over OSM, Esri topo or Esri
  aerial exactly as Geosonify does, and keeps a canvas overlay only for the
  grid itself.

  Providers and the contrast convention come straight from map-manager.js so
  the two products agree:

     osm / topo   light maps    -> purple grid, pink highlight
     aerial       dark imagery  -> vivid yellow grid, cyan highlight
                  (purple and blue both sink into aerial photography)

  Coarse orders are drawn boldest, because those are the rare cornerstones;
  hairlines are the commonplace ones. Every line also gets a contrasting halo
  underneath so the grid survives a busy street map and a noisy aerial alike.

  Needs Leaflet, geosonify-healpix.js and geosonify-starpin.js.

      var map = GeosonifyStarpinMap.mount(el);
      map.setFix(lat, lon, accuracyM);
      map.setBagged(names); map.setHighlight(name);
      map.setBasemap('aerial');
      map.setPatches(S.cellProgress(records, { orders: [12, 13, 14] }));

  v0.9: patches. Lit and Bright cells are filled teal under the lattice, and
  glowing cells (2 or 3 corners collected) get a solid glowing edge, a ring
  on each missing corner and an "N of 4" badge. See patchModel() below.
*/
'use strict';

var GeosonifyStarpinMap = (function () {

  var S = (typeof GeosonifyStarpin !== 'undefined') ? GeosonifyStarpin
        : (typeof require === 'function' ? (function () {
            try { return require('./geosonify-starpin.js'); } catch (e) { return null; } })() : null);
  // The release-qualified key of a star or find name ("Gaia DR4 5382…" ->
  // "gdr4:5382…"). Looked up when called, not when this file loads: pages load
  // geosonify-starpin-target.js after this one. Without it, the bare digits.
  var TG = null;
  function starKeyOf(name) {
    if (!TG) TG = (typeof GeosonifyStarpinTarget !== 'undefined') ? GeosonifyStarpinTarget
                : (typeof require === 'function' ? (function () {
                    try { return require('./geosonify-starpin-target.js'); } catch (e) { return null; } })() : null);
    if (TG && TG.keyOf) return TG.keyOf(name) || null;
    return S && S.sourceIdOf ? S.sourceIdOf(name) : null;
  }
  var HP = (typeof HealpixGrids !== 'undefined') ? HealpixGrids
        : (typeof require === 'function' ? (function () {
            try { return require('./geosonify-healpix.js'); } catch (e) { return null; } })() : null);

  var D2R = Math.PI / 180;

  // ── longitude continuity ──────────────────────────────────────────────────
  // atan2 hands back longitudes in (-180, 180]. A cell edge that crosses the
  // antimeridian therefore steps from +179.9 to -179.9 between two adjacent
  // points, and Leaflet — which does not wrap — draws that step as a line the
  // whole way across the world. At Christchurch (172.6 E) every coarse cell
  // east of the city straddles 180, so the regional and world views were
  // striped with them. These two helpers are the fix, and they are pure so
  // the self-test can hold them to it without a map.

  // lon moved by whole turns to lie within 180 of ref.
  function wrapNear(lon, ref) { return lon - 360 * Math.round((lon - ref) / 360); }

  // ring: one cell boundary as [[lat, lon], ...], implicitly closed, with
  // lon === null where a point sits exactly on a pole (it has no longitude).
  // Returns the ring as zero or more continuous copies, each shifted by a
  // whole turn, covering every copy of the world between west and east.
  //   1. A pole point becomes two: the pole at the longitude it was reached
  //      along, then at the longitude it is left along. In Mercator the pole
  //      is the top (or bottom) edge, so the boundary runs along that edge.
  //   2. Each longitude is unwrapped against the one before it, so no step
  //      is ever longer than half a turn.
  //   3. The ring is moved whole so its middle is nearest refLon, then copied
  //      at each further turn that still overlaps [west, east].
  function ringCopies(ring, refLon, west, east) {
    var n = ring.length, i, known = [];
    for (i = 0; i < n; i++) if (ring[i][1] != null) known.push(i);
    if (!known.length) return [];
    function lonAt(start, step) {                    // nearest known, cyclically
      for (var k = 1; k <= n; k++) {
        var q = ring[((start + step * k) % n + n) % n];
        if (q[1] != null) return q[1];
      }
      return 0;
    }
    var pts = [];
    for (i = 0; i < n; i++) {
      if (ring[i][1] != null) { pts.push([ring[i][0], ring[i][1]]); continue; }
      pts.push([ring[i][0], lonAt(i, -1)], [ring[i][0], lonAt(i, 1)]);
    }
    var lo = Infinity, hi = -Infinity;
    for (i = 0; i < pts.length; i++) {
      if (i) pts[i][1] = wrapNear(pts[i][1], pts[i - 1][1]);
      if (pts[i][1] < lo) lo = pts[i][1];
      if (pts[i][1] > hi) hi = pts[i][1];
    }
    var mid = (lo + hi) / 2, shift = wrapNear(mid, refLon) - mid;
    lo += shift; hi += shift;
    var k0 = 0, k1 = 0;
    if (west != null && east != null && isFinite(west) && isFinite(east)) {
      k0 = Math.ceil((west - hi) / 360); k1 = Math.floor((east - lo) / 360);
      if (k1 < k0) return [];                        // no copy is on screen
      if (k1 - k0 > 4) { k0 = 0; k1 = 0; }           // absurd view: draw one
    }
    var out = [];
    for (var k = k0; k <= k1; k++) {
      var off = shift + 360 * k;
      out.push(pts.map(function (p) { return [p[0], p[1] + off]; }));
    }
    return out;
  }
  var CSS_ID = 'starpin-map-css';

  // Lifted from map-manager.js so a Starpin map and a Geosonify map match.
  var BASEMAPS = {
    osm: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
           attrib: '\u00A9 OpenStreetMap contributors', imagery: false, label: 'map' },
    topo: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
            attrib: '\u00A9 Esri \u2014 World Topographic Map', imagery: false, label: 'topo' },
    aerial: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              attrib: 'Imagery \u00A9 Esri, Maxar, Earthstar Geographics', imagery: true, label: 'aerial' }
  };

  // Green stays green in both palettes so "bagged" never changes meaning; on
  // imagery it just brightens and takes a dark outline so it holds against
  // foliage.
  var PALETTE = {
    // Kākāpō (Manu). Bark reads on a street map where moss would be lost in
    // parkland; yellow carries on aerial where bark would sink into soil.
    light:   { grid: '#775B24', highlight: '#CD8862', bagged: '#7D9D33',
               baggedRing: '#ffffff', you: '#CD8862', halo: '205,136,98',
               star: '#DCC949', starRing: '#4a3d08',
               under: 'rgba(255,255,255,.78)',
               patch: '0,128,118', patchA: 0.38, brightA: 0.25,
               starlit: '201,150,20', starlitA: 0.16,
               goal: '#B3261E', goalCase: 'rgba(255,255,255,.9)' },
    imagery: { grid: '#DCC949', highlight: '#CD8862', bagged: '#CED38C',
               baggedRing: '#1d2410', you: '#CED38C', halo: '206,211,140',
               star: '#ffffff', starRing: '#1b1b1b',
               under: 'rgba(0,0,0,.6)',
               patch: '64,236,220', patchA: 0.42, brightA: 0.26,
               starlit: '255,214,90', starlitA: 0.2,
               goal: '#FFFFFF', goalCase: 'rgba(0,0,0,.7)' },
    // Over the night sky, with the streets drawn cool: the lattice goes warm
    // amber so the two never read as one, your finds stay green, and you are
    // the blue dot every map has taught people to look for.
    night:   { grid: '#F0A33A', highlight: '#FFFFFF', bagged: '#9FD36A',
               baggedRing: '#10200a', you: '#4DA3FF', halo: '77,163,255',
               star: '#FFF6D0', starRing: '#1b1b1b',
               under: 'rgba(0,0,0,.55)',
               patch: '64,236,220', patchA: 0.40, brightA: 0.25,
               starlit: '255,214,90', starlitA: 0.18,
               goal: '#FFFFFF', goalCase: 'rgba(0,0,0,.7)' }
  };

  var CSS = [
    '.spm{position:relative;width:100%;height:min(80vw,360px);border-radius:12px;',
    '  overflow:hidden;border:1px solid var(--ios-separator,#C6C6C8);background:#dcdcdc}',
    '.spm-pane{position:absolute;inset:0}',
    '.spm-bm{position:absolute;right:.5rem;top:.5rem;z-index:600;display:flex;gap:.25rem}',
    '.spm-bm button{font:inherit;font-size:.7rem;padding:.3rem .55rem;border-radius:7px;',
    '  border:1px solid rgba(0,0,0,.25);background:rgba(255,255,255,.93);color:#222;',
    '  cursor:pointer;width:auto}',
    '.spm-bm button[aria-pressed="true"]{background:#325756;color:#fff;border-color:#325756}',
    '.spm-orders{position:absolute;left:.5rem;bottom:1.5rem;z-index:600;pointer-events:none;',
    '  font-family:"SF Mono",ui-monospace,monospace;font-size:.6rem;padding:.15rem .4rem;',
    '  border-radius:5px;background:rgba(255,255,255,.82);color:#333}'
  ].join('');

  function injectCss(doc) {
    if (doc.getElementById(CSS_ID)) return;
    var st = doc.createElement('style'); st.id = CSS_ID; st.textContent = CSS;
    doc.head.appendChild(st);
  }

  function cellWidthM(order) { return Math.sqrt(510.1e12 / (12 * Math.pow(4, order))); }

  // THREE KNOBS, exposed on screen so the values can be found in the field and
  // then hard-coded here.
  //
  //   WEIGHT   overall multiplier
  //   FALLOFF  the ratio between one order and the next finer one
  //   PERSIST  how much extra a line gets for being coarser than the view
  //
  // The ramp is anchored to the VIEW, not to a fixed order. It used to hang off
  // REF_ORDER = 8, which meant orders 3 to 8 all computed 10-25 px, clipped to
  // the same cap, and drew as six identical fat lattices on top of each other —
  // fine at city scale where only one of them is in frame, an unreadable mess at
  // country scale where they all are.
  //
  // The quantity that actually matters is CELLS ACROSS THE VIEW. One cell across
  // means a rare boundary worth shouting about; forty means clutter. Because each
  // order doubles that number, log2 of it steps by exactly one per order, so the
  // geometric falloff survives — it just measures from the right place now, and
  // self-normalises at every zoom.
  var BASE_W = 3.0, BASE_A = 0.85;
  var WEIGHT = 1.1, FALLOFF = 0.50, PERSIST = 0.50;

  function num(v, dflt) { v = Number(v); return isFinite(v) ? v : dflt; }
  function setWeight(w) { WEIGHT = Math.max(0.3, Math.min(8, num(w, 1.1))); return WEIGHT; }
  function weight() { return WEIGHT; }
  function setFalloff(f) { FALLOFF = Math.max(0.5, Math.min(0.98, num(f, 0.5))); return FALLOFF; }
  function falloff() { return FALLOFF; }
  function setPersist(p) { PERSIST = Math.max(0, Math.min(1.5, num(p, 0.5))); return PERSIST; }
  function persist() { return PERSIST; }

  var MAX_W = 9, MIN_W = 0.45, MAX_ACROSS = 44;
  // Six orders coarser than the view is the practical floor. Beyond that a cell
  // is 64x the frame and its edge is almost never in it — and when it is, the
  // finer boundaries lying on top of it are drawn anyway, because a coarse
  // HEALPix edge IS also an edge at every finer order. Coincident passes stack,
  // so a genuinely rare boundary comes out heaviest without being special-cased.
  var MIN_ACROSS = 1 / 64;

  // spanM: the width of the view in metres.
  function strokeFor(order, spanM) {
    var across = (spanM || 1600) / cellWidthM(order);
    var lod = Math.log(Math.max(1, across)) / Math.LN2;      // 0 when it fills the view
    var w = BASE_W * WEIGHT * Math.pow(FALLOFF, lod);
    var a = BASE_A * Math.pow(FALLOFF, lod * 0.6);
    if (across < 1) {
      // Coarser than the view: at most a line or two, and the rarest on screen.
      var over = Math.min(3, Math.log(1 / across) / Math.LN2);
      var boost = 1 + PERSIST * over;
      w *= boost; a *= boost;
    }
    return {
      width: Math.min(MAX_W, w),
      alpha: Math.max(0.05, Math.min(0.95, a)),
      across: across,
      // Stop at a smudge, and stop before an order can only add clutter.
      visible: w >= MIN_W && across <= MAX_ACROSS && across >= MIN_ACROSS
    };
  }

  function dotRadius(order) {
    var t = Math.max(0, Math.min(1, (15 - order) / 9));
    return 3 + t * t * 11;
  }
  function orderOfName(name) {
    // The trailing cN is the corner, not an order digit. Without this the
    // regex missed entirely and every cornerstone silently drew as order 12.
    var m = /\.([0-3]+)(?:c[0-3])?$/.exec(String(name || ''));
    return m ? m[1].length : 12;
  }

  // ── patches: lit and glowing cells (game design v2, phase 1) ─────────────
  //
  // Patches are HEALPix cells at orders 12, 13 and 14 (large, medium, small;
  // about 1.6 km, 800 m and 400 m across). Nothing here decides completion:
  // the host passes S.cellProgress(records, { orders: PATCH_ORDERS }) and this
  // only draws it, so the map and the log can never disagree about what is lit.
  //
  //   Lit      all four corners collected                  soft teal fill
  //   Bright   every order-14 patch inside it is lit       a second, stronger fill
  //   Glowing  2 or 3 of 4 corners collected               solid glowing edge, a ring
  //                                                        on each missing corner, and
  //                                                        an "N of 4" badge
  //   Starlit  lit, and a starpin you have collected lies  a static warm-gold tint, and
  //            inside it (starlit-v1, host-marked          a gold core in the lit edge.
  //            e.starlit on progress.complete)             Not a separate state: it sits
  //                                                        on lit and on bright. A patch
  //                                                        that becomes starlit while the
  //                                                        map is open flashes gold once.
  //
  // ONE SIZE IS OUTLINED AT A TIME, chosen by zoom: the finest order whose
  // cells are at least PATCH_OUTLINE_MIN_PX across. Fills are drawn at every
  // order, but never twice over the same ground: a lit cell inside a lit
  // coarser cell is skipped, so zooming out consolidates small patches into
  // the larger ones they fill instead of stacking teal on teal.
  var PATCH_ORDERS = [12, 13, 14];
  var PATCH_OUTLINE_MIN_PX = 36;
  var PATCH_DOT_PX = 3;            // below this a lit cell is a dot, so it never vanishes
  var PATCH_SEGS = 6;
  var PATCH_SIZE_WORD = { 12: 'large', 13: 'medium', 14: 'small' };              // points per edge: a 1.6 km edge bows well under a metre

  // 'f9.1112…' -> { order, ipix } (BigInt), the inverse of the engine's pathStr.
  function parseCellPath(path) {
    var m = /^f(\d{1,2})\.([0-3]+)$/.exec(String(path || '').trim());
    if (!m) return null;
    var order = m[2].length, q = 0n;
    for (var i = 0; i < m[2].length; i++) q = q * 4n + BigInt(m[2][i]);
    return { order: order, ipix: BigInt(m[1]) * (1n << BigInt(2 * order)) + q };
  }

  // Which order gets outlines and glowing marks, given metres per pixel.
  function patchDisplayOrder(mpp) {
    for (var i = PATCH_ORDERS.length - 1; i >= 0; i--) {
      var o = PATCH_ORDERS[i];
      if (cellWidthM(o) / mpp >= PATCH_OUTLINE_MIN_PX) return o;
    }
    return PATCH_ORDERS[0];
  }

  // S.cellProgress output -> what the map draws. Pure, so the self-test can
  // hold it to the rules without a canvas.
  function patchModel(progress) {
    var out = { lit: [], glow: [] };
    if (!progress) return out;
    var finest = PATCH_ORDERS[PATCH_ORDERS.length - 1], coarsest = PATCH_ORDERS[0];
    var litKey = {};
    (progress.complete || []).forEach(function (e) {
      if (PATCH_ORDERS.indexOf(e.order) < 0) return;
      var c = parseCellPath(e.cell); if (!c) return;
      litKey[c.order + ':' + c.ipix] = 1;
      out.lit.push({ cell: e.cell, order: c.order, ipix: c.ipix, starlit: !!e.starlit });
    });
    function ancestor(c, keyed) {
      for (var a = c.order - 1; a >= coarsest; a--)
        if (keyed[a + ':' + (c.ipix >> BigInt(2 * (c.order - a)))]) return true;
      return false;
    }
    var brightKey = {};
    out.lit.forEach(function (c) {
      c.covered = ancestor(c, litKey);
      c.bright = false;
      if (c.order >= finest) return;
      var n = 1n << BigInt(2 * (finest - c.order)), base = c.ipix * n, all = true;
      for (var i = 0n; i < n; i++) if (!litKey[finest + ':' + (base + i)]) { all = false; break; }
      c.bright = all;
      if (all) brightKey[c.order + ':' + c.ipix] = 1;
    });
    out.lit.forEach(function (c) { c.brightCovered = c.bright && ancestor(c, brightKey); });
    // A starlit patch inside a starlit, lit coarser one is already tinted.
    var starKey = {};
    out.lit.forEach(function (c) { if (c.starlit) starKey[c.order + ':' + c.ipix] = 1; });
    out.lit.forEach(function (c) { c.starCovered = c.starlit && ancestor(c, starKey); });
    (progress.partial || []).forEach(function (e) {
      if (PATCH_ORDERS.indexOf(e.order) < 0 || e.have < 2 || e.have > 3) return;
      var c = parseCellPath(e.cell); if (!c) return;
      out.glow.push({ cell: e.cell, order: c.order, ipix: c.ipix, have: e.have,
        held: (e.corners || []).filter(function (k) { return k.have; })
                               .map(function (k) { return { lat: k.lat, lon: k.lon }; }),
        missing: (e.corners || []).filter(function (k) { return !k.have; })
                                  .map(function (k) { return { lat: k.lat, lon: k.lon }; }) });
    });
    // A 2-of-4 patch whose two corners both already belong to a lit or a
    // 3-of-4 patch of the same size is only a NEIGHBOUR of that progress: it
    // shares an edge with it. Drawn at full strength, every lit area would sit
    // in a wreath of such patches, so it is marked shadowed and left out. With
    // nothing lit yet, every 2-of-4 patch still shows.
    function pkey(o, q) { return o + ':' + q.lat.toFixed(6) + ',' + q.lon.toFixed(6); }
    var strong = {};
    (progress.complete || []).forEach(function (e) {
      (e.corners || []).forEach(function (k) { strong[pkey(e.order, k)] = 1; });
    });
    out.glow.forEach(function (c) {
      if (c.have === 3) c.held.forEach(function (k) { strong[pkey(c.order, k)] = 1; });
    });
    out.glow.forEach(function (c) {
      c.shadowed = c.have === 2 && c.held.every(function (k) { return strong[pkey(c.order, k)]; });
    });
    return out;
  }

  // A cell's outline as [lat, lon] points, edges subdivided like the lattice's.
  function patchRing(order, ipix) {
    var nside = Math.pow(2, order), ring = [];
    for (var e = 0; e < 4; e++) {
      for (var t = 0; t < PATCH_SEGS; t++) {
        var f = t / PATCH_SEGS;
        var uv = e === 0 ? [f, 0] : e === 1 ? [1, f] : e === 2 ? [1 - f, 1] : [0, 1 - f];
        var v = HP._core.pixcoord2vec_nest(nside, ipix, uv[0], uv[1]);
        var x = v.x != null ? v.x : v[0], y = v.y != null ? v.y : v[1], z = v.z != null ? v.z : v[2];
        var r3 = Math.hypot(x, y, z);
        if (Math.hypot(x, y) < 1e-12 * r3) continue;        // a pole: no longitude to draw
        ring.push([Math.asin(z / r3) / D2R, Math.atan2(y, x) / D2R]);
      }
    }
    return ring;
  }

  function mount(container, opts) {
    if (typeof L === 'undefined') throw new Error('starpin-map v0.2 needs Leaflet');
    if (!S || !HP) throw new Error('starpin-map needs geosonify-healpix.js and geosonify-starpin.js');
    var doc = container.ownerDocument || document;
    injectCss(doc);
    opts = opts || {};

    var root = doc.createElement('div'); root.className = 'spm';
    var pane = doc.createElement('div'); pane.className = 'spm-pane';
    root.appendChild(pane);
    container.appendChild(root);

    var map = L.map(pane, { zoomControl: true, maxZoom: 22 })
                .setView([opts.lat != null ? opts.lat : 0,
                          opts.lon != null ? opts.lon : 0], opts.zoom || 16);

    // Default to aerial: Starpin is about standing in an exact spot on the
    // ground, so the ground itself is the useful view. The choice then sticks.
    var BM_KEY = opts.basemapStoreKey || 'starpin.map.basemap';
    var bmStore = null;
    try { bmStore = (opts.storage !== undefined) ? opts.storage
                  : (doc.defaultView && doc.defaultView.localStorage) || null; } catch (e) {}
    var remembered = null;
    try { remembered = bmStore && bmStore.getItem(BM_KEY); } catch (e) {}
    var key = (opts.basemap && BASEMAPS[opts.basemap]) ? opts.basemap
            : (remembered && BASEMAPS[remembered]) ? remembered : 'aerial';
    var tiles = null, btns = {}, paletteOverride = null;

    function applyBasemap(k) {
      key = BASEMAPS[k] ? k : 'aerial';
      try { if (bmStore) bmStore.setItem(BM_KEY, key); } catch (e) {}
      if (tiles) map.removeLayer(tiles);
      tiles = L.tileLayer(BASEMAPS[key].url, {
        attribution: BASEMAPS[key].attrib, maxNativeZoom: 19, maxZoom: 22
      }).addTo(map);
      Object.keys(btns).forEach(function (b) {
        btns[b].setAttribute('aria-pressed', b === key ? 'true' : 'false');
      });
      redraw();
    }

    var bar = doc.createElement('div'); bar.className = 'spm-bm';
    Object.keys(BASEMAPS).forEach(function (k) {
      var b = doc.createElement('button');
      b.type = 'button'; b.textContent = BASEMAPS[k].label;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function (e) { e.stopPropagation(); applyBasemap(k); });
      btns[k] = b; bar.appendChild(b);
    });
    root.appendChild(bar);
    var orderTag = doc.createElement('div'); orderTag.className = 'spm-orders';
    root.appendChild(orderTag);

    var fix = null, bagged = [], finds = [], highlight = null, cache = {};
    // The point a followed walk is heading for ({ lat, lon }), so the map
    // shows what the compass is pointing at: a dashed line from you to it and
    // a target mark, both drawn above everything but you and the pin.
    var goal = null;
    var patches = { lit: [], glow: [] }, ringCache = {};
    // starlit-v1 flash: cell -> time it ends. Seeded by the first setPatches
    // (the log as loaded), which never flashes, so opening the app does not
    // set off every patch; only a patch that turns starlit after that does.
    var starFlash = {}, starSeen = null, STAR_FLASH_MS = 1600, flashTimer = 0;
    function flashLoop() {
      redraw();
      var now = Date.now(), live = Object.keys(starFlash).some(function (k) { return starFlash[k] > now; });
      flashTimer = live ? setTimeout(flashLoop, 50) : 0;
      if (!live) starFlash = {};
    }
    function ringOf(c) {
      var k = c.order + ':' + c.ipix;
      if (!ringCache[k]) {
        if (Object.keys(ringCache).length > 4000) ringCache = {};
        ringCache[k] = patchRing(c.order, c.ipix);
      }
      return ringCache[k];
    }
    var stars = [], hits = [];          // hits: screen-space targets for tapping
    // A starpin's visit radius on the ground, for the windows cut in the
    // shading (3 arcsec on the sky, 92.77 m here), and the layer they are cut in.
    var STAR_R_M = ((S && S.VISIT_R_ARCSEC) || 3) * ((S && S.M_PER_ARCSEC) || 30.92), fillLayer = null;
    var pin = null;                     // a read-only probe, never a claim
    var selected = null;                // {kind, id} -> gets the throb
    var phase = 0, throbTimer = null;
    // The planner's best thing to finish, shown without asking: { stops:
    // [{lat, lon}], starlit } or null. It pulses for OPP_PULSE_MS after it
    // first appears or moves, then holds still (no redraw loop on a bike).
    var opp = null, oppSince = 0, OPP_PULSE_MS = 6000;
    // Patch fills (lit, bright, starlit, and the glowing patches' tint) can
    // be switched off: inside a lit area they tint the whole screen and the
    // streets and the target get hard to read. Edges, glows, corner markers
    // and badges always draw.
    var shading = true;
    // The whole route: { stops: [{lat, lon, kind}], following, end } or null.
    // Thin, faint legs through numbered stops; the dashed goal line still
    // owns the current leg when following. A tap on a stop calls onRouteStop.
    var route = null, onRouteStop = null;
    var onOpportunity = opts.onOpportunity || null;
    var onSelect = opts.onSelect || null;
    var onMove = opts.onMove || null;

    function distM(la1, lo1, la2, lo2) {
      var r = Math.PI / 180, a = Math.sin((la2 - la1) * r / 2), b = Math.sin((lo2 - lo1) * r / 2);
      return 2 * 6371008.8 * Math.asin(Math.sqrt(a * a + Math.cos(la1 * r) * Math.cos(la2 * r) * b * b));
    }
    function resolve(name) {
      if (cache[name] !== undefined) return cache[name];
      var p = null;
      try { p = S.cornerstonePoint(name); } catch (e) { p = null; }
      if (p) p.order = orderOfName(name);
      cache[name] = p; return p;
    }

    // Cells of an order intersecting the view, found by sampling the viewport.
    // Sampling rather than neighbour-walking because it crosses HEALPix face
    // boundaries with no special cases.
    function cellsInView(order, size, spanM) {
      var cw = cellWidthM(order);
      var step = Math.max(3, Math.round(size.x / (spanM / (cw / 2.5))));
      var seen = {}, out = [];
      for (var px = -step; px <= size.x + step; px += step) {
        for (var py = -step; py <= size.y + step; py += step) {
          var ll = map.containerPointToLatLng([px, py]);
          if (ll.lat > 89.9 || ll.lat < -89.9) continue;
          var ip;
          try { ip = HP.nestIndex(ll.lat, ll.lng, order).toString(); } catch (e) { continue; }
          if (seen[ip]) continue;
          seen[ip] = 1; out.push(ip);
          if (out.length > 700) return out;                  // cap: stay responsive
        }
      }
      return out;
    }

    function draw(cv) {
      if (!cv || !map) return;
      var size = map.getSize();
      var dpr = doc.defaultView.devicePixelRatio || 1;
      cv.width = size.x * dpr; cv.height = size.y * dpr;
      cv.style.width = size.x + 'px'; cv.style.height = size.y + 'px';
      L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));

      var g; try { g = cv.getContext('2d'); } catch (e) { return; }
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, size.x, size.y);

      // A host that shows something else beneath the map (the flip's sky
      // imagery) says which palette holds against it; otherwise the basemap does.
      var pal = PALETTE[paletteOverride || (BASEMAPS[key].imagery ? 'imagery' : 'light')];
      var b = map.getBounds();
      var spanM = map.distance(b.getNorthWest(), b.getNorthEast()) || 1000;
      var mpp = spanM / size.x;
      var drawn = [];

      // Leaflet does not wrap longitude, so once the view is panned past 180
      // a find at -170 would be drawn a whole world away. Markers are moved to
      // the copy nearest the view centre; grid rings bring their own copies.
      var refLon = map.getCenter().lng;
      var westLon = b.getNorthWest().lng, eastLon = b.getNorthEast().lng;
      function ptRaw(lat, lon) { var p = map.latLngToContainerPoint([lat, lon]); return [p.x, p.y]; }
      function pt(lat, lon) { return ptRaw(lat, wrapNear(lon, refLon)); }

      var layers = [];                                  // per order: its rings and its stroke
      for (var order = 0; order <= 20; order++) {
        var cw = cellWidthM(order);
        // No coarse skip: a cell 60x the view still has an edge that may run
        // straight through the street you are standing in, and that edge is
        // the rarest line on screen. strokeFor() is anchored to CELLS ACROSS
        // THE VIEW, so it already handles both ends and there is no second
        // boost to apply here.
        var st = strokeFor(order, spanM);
        if (st.across < MIN_ACROSS) continue;                 // too coarse to matter
        if (st.across > MAX_ACROSS || !st.visible) break;     // too fine to help
        var cells = cellsInView(order, size, spanM);
        if (!cells.length) continue;
        drawn.push(order);
        var nside = Math.pow(2, order);

        // Edges are subdivided, not drawn corner to corner. A HEALPix edge
        // bows by about 3 m over a 25 km order-8 cell — invisible when the
        // whole cell is on screen, but at street zoom that same edge is the
        // only line in view and 3 m is metres of pavement.
        // Rings are built and projected ONCE per order, then stroked twice
        // (halo, line); they used to be recomputed for each pass.
        // Enough points that no straight piece of an edge is longer than ~4 px
        // ON SCREEN. It used to be set from cells-across-the-view, which gave a
        // continent-scale cell only one or two straight chords while the next
        // order's edges bent through the midpoint -- the same boundary drawn as
        // two slightly different lines, one thick and straight, one thin and kinked.
        var segs = Math.max(4, Math.min(64, Math.ceil((cw / mpp) / 4)));
        // EACH EDGE ONCE, at the coarsest order that owns it. In the nested
        // scheme every child cell shares two of its four edges with its parent
        // (which two is read off its last two index bits -- checked against the
        // geometry on 2,880 edges), so when the parent order is also drawn,
        // only the child's two NEW edges are. Drawing all four laid every
        // coarse line again at each finer order, and sub-pixel differences
        // between the copies made one boundary look doubled or kinked.
        var parentDrawn = drawn.indexOf(order - 1) >= 0;
        var screenRings = [];
        for (var i = 0; i < cells.length; i++) {
          var ip = BigInt(cells[i]);
          var xb = Number(ip & 1n), yb = Number((ip >> 1n) & 1n);
          var inherited = [yb === 0, xb === 1, yb === 1, xb === 0];     // e0 v=0, e1 u=1, e2 v=1, e3 u=0
          for (var e = 0; e < 4; e++) {
            if (parentDrawn && inherited[e]) continue;
            var line = [];
            for (var t = 0; t <= segs; t++) {
              var f = t / segs;
              var uv = e === 0 ? [f, 0] : e === 1 ? [1, f]
                     : e === 2 ? [1 - f, 1] : [0, 1 - f];
              var v = HP._core.pixcoord2vec_nest(nside, ip, uv[0], uv[1]);
              var x = v.x != null ? v.x : v[0], y = v.y != null ? v.y : v[1],
                  z = v.z != null ? v.z : v[2];
              var r3 = Math.hypot(x, y, z);
              // A corner exactly on a pole has no longitude; atan2(0, 0) = 0
              // is not an answer, it is a default. ringCopies fills it in.
              line.push([Math.asin(z / r3) / D2R,
                         Math.hypot(x, y) < 1e-12 * r3 ? null : Math.atan2(y, x) / D2R]);
            }
            ringCopies(line, refLon, westLon, eastLon).forEach(function (rg) {
              screenRings.push(rg.map(function (p) { return ptRaw(p[0], p[1]); }));
            });
          }
        }

        layers.push({ rings: screenRings, st: st });
      }
      // ALL the dark underlays first, then ALL the lines, coarsest last. Drawn
      // order by order, a finer order's underlay was laid over the coarser line
      // it shares an edge with, cutting into it: the same boundary looked
      // doubled or kinked. Now every line sits on every underlay, and the
      // rarest line is always the one on top.
      function strokeAll(L, colour, width, alpha) {
        g.strokeStyle = colour; g.lineWidth = width; g.globalAlpha = alpha;
        g.beginPath();
        L.rings.forEach(function (sr) {                     // open edges: no closing stroke
          g.moveTo(sr[0][0], sr[0][1]);
          for (var j = 1; j < sr.length; j++) g.lineTo(sr[j][0], sr[j][1]);
        });
        g.stroke();
      }
      // Patches first, under the lattice: the grid stays the sharpest thing
      // on screen, and a lit patch reads as ground that has changed colour.
      var patchOrder = patchDisplayOrder(mpp);
      function patchScreen(c) {
        var cwPx = cellWidthM(c.order) / mpp;
        var ring = ringOf(c);
        if (!ring.length) return null;
        var a = pt(ring[0][0], ring[0][1]);
        if (a[0] < -cwPx * 2 - 20 || a[0] > size.x + cwPx * 2 + 20 ||
            a[1] < -cwPx * 2 - 20 || a[1] > size.y + cwPx * 2 + 20) return null;
        return { px: cwPx, pts: ring.map(function (q) { return pt(q[0], q[1]); }) };
      }
      function tracePatch(sc) {
        if (sc.px < PATCH_DOT_PX) {                   // too small to outline: keep it as a dot
          var cx = 0, cy = 0;
          sc.pts.forEach(function (q) { cx += q[0]; cy += q[1]; });
          cx /= sc.pts.length; cy /= sc.pts.length;
          g.rect(cx - PATCH_DOT_PX / 2, cy - PATCH_DOT_PX / 2, PATCH_DOT_PX, PATCH_DOT_PX);
          return;
        }
        sc.pts.forEach(function (q, i) { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
        g.closePath();
      }
      function fillPatches(list, alpha, rgb) {
        if (!list.length) return;
        g.beginPath();
        var any = false;
        list.forEach(function (c) { var sc = patchScreen(c); if (sc) { tracePatch(sc); any = true; } });
        if (!any) return;
        g.fillStyle = 'rgba(' + (rgb || pal.patch) + ',' + alpha + ')';
        g.fill();
      }
      if (shading) {
      // Windows over the stars: the fills go on a layer of their own, the
      // circle round every starpin (its visit radius, about 93 m) is cut out
      // of that layer with a soft edge, and the layer goes down on the map.
      // So the sky photograph (or the street) inside each ring shows through
      // untinted. One extra canvas pass a redraw; if anything about the
      // layer fails, the fills are drawn straight on, as before.
      var gMain = g, holes = [], layer = null;
      (function () {
        var R = STAR_R_M / mpp;
        if (R < 6) return;                               // too small to read as a window
        function add(q) {
          if (q.lat == null || q.lon == null) return;
          var xy = pt(q.lat, q.lon);
          if (xy[0] < -R || xy[0] > size.x + R || xy[1] < -R || xy[1] > size.y + R) return;
          holes.push(xy);
        }
        stars.forEach(add); finds.forEach(add);
        if (!holes.length) return;
        try {
          if (!fillLayer) fillLayer = (cv.ownerDocument || document).createElement('canvas');
          if (fillLayer.width !== cv.width) fillLayer.width = cv.width;
          if (fillLayer.height !== cv.height) fillLayer.height = cv.height;
          var lg = fillLayer.getContext('2d');
          lg.setTransform(1, 0, 0, 1, 0, 0);
          lg.clearRect(0, 0, fillLayer.width, fillLayer.height);
          lg.setTransform(gMain.getTransform());
          layer = lg; g = lg;
        } catch (e) { layer = null; g = gMain; }
      })();
      fillPatches(patches.lit.filter(function (c) { return !c.covered; }), pal.patchA);
      fillPatches(patches.lit.filter(function (c) { return c.bright && !c.brightCovered; }), pal.brightA);
      // starlit-v1: a static warm tint over lit, and a brief gold flash for a
      // patch that became starlit while the map was open.
      (function () {
        var sl = patches.lit.filter(function (c) { return c.starlit && !c.starCovered; });
        if (!sl.length || !pal.starlit) return;
        fillPatches(sl, pal.starlitA, pal.starlit);
        var now = Date.now(), fl = patches.lit.filter(function (c) { return starFlash[c.cell] > now; });
        if (fl.length) {
          var k = (starFlash[fl[0].cell] - now) / STAR_FLASH_MS;           // 1 -> 0
          fillPatches(fl, 0.5 * Math.sin(Math.PI * (1 - k)), pal.starlit);
        }
      })();
      if (layer) {
        try {
          var R = STAR_R_M / mpp;
          layer.save();
          layer.globalCompositeOperation = 'destination-out';
          holes.forEach(function (q) {
            // Solid to 82% of the radius, fading out just past the ring.
            // (Inner radius 0: a gradient with an inner circle paints nothing
            // inside it, which left the middle of each window tinted.)
            var gr = layer.createRadialGradient(q[0], q[1], 0, q[0], q[1], R * 1.04);
            gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.79, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
            layer.fillStyle = gr;
            layer.beginPath(); layer.arc(q[0], q[1], R * 1.04, 0, 6.2832); layer.fill();
          });
          layer.restore();
          gMain.save(); gMain.setTransform(1, 0, 0, 1, 0, 0);
          gMain.drawImage(fillLayer, 0, 0);
          gMain.restore();
        } catch (e) { /* the window is a nicety; the map draws on */ }
      }
      g = gMain;
      }
      // A lit patch also gets a crisp solid edge at the size outlined at this
      // zoom, so it reads as a finished shape and not as a tint on the streets.
      (function () {
        var edged = patches.lit.filter(function (c) { return c.order === patchOrder && !c.covered; });
        if (!edged.length || cellWidthM(patchOrder) / mpp < PATCH_OUTLINE_MIN_PX) return;
        g.beginPath();
        var any = false;
        edged.forEach(function (c) { var sc = patchScreen(c); if (sc) { tracePatch(sc); any = true; } });
        if (!any) return;
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(' + pal.patch + ',0.9)'; g.lineWidth = 2; g.stroke();
      })();

      layers.forEach(function (L) { strokeAll(L, pal.under, L.st.width + 1.8, L.st.alpha * 0.85); });
      layers.slice().reverse().forEach(function (L) { strokeAll(L, pal.grid, L.st.width, L.st.alpha); });
      g.globalAlpha = 1;

      // Starlit: a gold glow round the edge, over the lattice so grid lines
      // never cut it. Drawn on the coarsest starlit patch (one inside a
      // starlit patch is covered) at any size that fits the screen, on a dark
      // casing so it reads over aerial photos and yellow grid lines alike.
      (function () {
        if (!pal.starlit) return;
        var big = Math.max(size.x, size.y) * 1.6;
        g.beginPath();
        var any = false;
        patches.lit.forEach(function (c) {
          if (!c.starlit || c.starCovered) return;
          var px = cellWidthM(c.order) / mpp;
          if (px < PATCH_OUTLINE_MIN_PX || px > big * 4) return;
          var sc = patchScreen(c); if (!sc) return;
          tracePatch(sc); any = true;
        });
        if (!any) return;
        g.save();
        g.lineJoin = 'round';
        g.strokeStyle = pal.under; g.lineWidth = 6; g.stroke();
        g.shadowColor = 'rgba(' + pal.starlit + ',1)'; g.shadowBlur = 14;
        g.strokeStyle = 'rgba(' + pal.starlit + ',1)'; g.lineWidth = 3; g.stroke();
        g.shadowBlur = 6; g.stroke();
        g.restore();
      })();

      // Glowing patches, OVER the lattice and meant to be impossible to miss:
      // the nearest unfinished goals, and the thing on this map meant to pull
      // a walk. SOLID edges, never dashed: the street layer dashes footpaths,
      // and a dashed patch edge vanished among them on the first field test.
      // A real glow (canvas shadow) round the edge, a ring on every corner
      // still to collect, and an "N of 4 · size" badge when the patch is big
      // enough. One corner away (3 of 4) is drawn strongest. Every size that
      // fits the screen glows, coarsest first, so a medium patch that is your
      // nearest goal does not vanish when you zoom in to walk it.
      // Middle of the on-screen part of a polygon: average of a coarse grid of
      // screen points that fall inside it, kept clear of the edges by a badge's
      // half-width. Null when too little of it is visible to hold a badge.
      function visibleMiddle(poly) {
        var inset = 50, nx = 12, ny = 18, sx = 0, sy = 0, n = 0;
        for (var i = 0; i <= nx; i++) for (var j = 0; j <= ny; j++) {
          var x = inset + (size.x - 2 * inset) * i / nx, y = inset + (size.y - 2 * inset) * j / ny;
          if (inPoly(x, y, poly)) { sx += x; sy += y; n++; }
        }
        return n >= 2 ? [sx / n, sy / n] : null;
      }
      function inPoly(x, y, poly) {
        var inside = false;
        for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
      }
      var maxPx = Math.max(size.x, size.y) * 1.6;
      var glowOrders = PATCH_ORDERS.filter(function (o) {
        var px = cellWidthM(o) / mpp;
        return px >= PATCH_OUTLINE_MIN_PX && px <= maxPx;
      });
      // The finest size that fits is the PRIMARY glow; coarser sizes behind
      // it are drawn thinner and dimmer, so on the first field test their
      // long edges no longer read as stray lines through your small patches.
      // Primary = the finest size with a glowing patch actually on screen, so
      // a lone medium goal is never dimmed in favour of nothing.
      var primaryOrder = null;
      glowOrders.forEach(function (o) {
        if (patches.glow.some(function (c) { return c.order === o && !c.shadowed && patchScreen(c); }))
          primaryOrder = o;
      });
      var badges = [], heldXY = [];
      glowOrders.forEach(function (gOrder) {
        var k = gOrder === primaryOrder ? 1 : 0.55;
        [2, 3].forEach(function (have) {
          var shown = [];
          g.beginPath();
          patches.glow.forEach(function (c) {
            if (c.order !== gOrder || c.have !== have || c.shadowed) return;
            var sc = patchScreen(c); if (!sc || sc.px < PATCH_DOT_PX) return;
            tracePatch(sc); shown.push({ c: c, sc: sc });
          });
          if (!shown.length) return;
          var strong = have === 3;
          var col = 'rgba(' + pal.patch + ',' + (k === 1 ? 1 : 0.7) + ')';
          if (shading) { g.fillStyle = 'rgba(' + pal.patch + ',' + (strong ? 0.12 : 0.07) * k + ')'; g.fill(); }
          g.lineJoin = 'round';
          g.strokeStyle = pal.under; g.lineWidth = (strong ? 6 : 5) * k; g.stroke();
          g.save();
          g.shadowColor = col; g.shadowBlur = (strong ? 14 : 9) * k;
          g.strokeStyle = col; g.lineWidth = (strong ? 3 : 2.2) * k; g.stroke();
          g.restore();

          // Got and still-to-get must never be confused at a glance, on any
          // background: a corner still to collect is an EMPTY ring (dark
          // centre, glowing rim); a corner you have is a SOLID disc in the
          // patch colour with a tick. Filled = have, hollow = want. The small
          // bagged dot is not drawn over a solid disc (heldXY, below).
          shown.forEach(function (o) {
            var rs = (k === 1 ? 1 : 0.8);
            o.c.missing.forEach(function (m) {
              var q = pt(m.lat, m.lon), r = (strong ? 10 : 8) * rs;
              g.beginPath(); g.arc(q[0], q[1], r, 0, 6.2832);
              g.fillStyle = pal.under; g.fill();
              g.save();
              g.shadowColor = col; g.shadowBlur = (strong ? 12 : 8) * k;
              g.strokeStyle = col; g.lineWidth = (strong ? 3.2 : 2.6) * rs; g.stroke();
              g.restore();
            });
            o.c.held.forEach(function (h) {
              var q = pt(h.lat, h.lon), r = (strong ? 9 : 7.5) * rs;
              g.beginPath(); g.arc(q[0], q[1], r, 0, 6.2832);
              g.fillStyle = 'rgba(' + pal.patch + ',1)'; g.fill();
              g.strokeStyle = pal.under; g.lineWidth = 2; g.stroke();
              g.beginPath();
              g.moveTo(q[0] - r * 0.45, q[1] + r * 0.02);
              g.lineTo(q[0] - r * 0.1, q[1] + r * 0.38);
              g.lineTo(q[0] + r * 0.48, q[1] - r * 0.38);
              g.strokeStyle = pal.under; g.lineWidth = Math.max(2, r * 0.28);
              g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
              heldXY.push(q);
            });
            // The badge goes in the middle of the part of the patch you can
            // SEE, so a patch that runs off screen is still labelled, and its
            // edges are never unexplained lines.
            if (o.sc.px >= 70 && typeof g.fillText === 'function') {
              var at = visibleMiddle(o.sc.pts);
              if (!at) return;
              badges.push({ x: at[0], y: at[1], col: col, primary: k === 1, have: o.c.have,
                            order: o.c.order, ipix: o.c.ipix,
                            label: o.c.have + ' of 4 \u00b7 ' + PATCH_SIZE_WORD[o.c.order] });
            }
          });
        });
      });

      // Badges last, over every edge, primary size first and 3-of-4 before
      // 2-of-4; any badge that would overlap one already placed is dropped,
      // so labels never pile up where patches of two sizes meet.
      // Nested patches: when one started patch sits inside another (a small
      // inside a medium), only the badge of the one nearer lighting stays,
      // the larger on a tie. Both keep their glow and corner markers.
      badges = badges.filter(function (b) {
        return !badges.some(function (o) {
          if (o === b || o.order === b.order) return false;
          var fine = o.order > b.order ? o : b, coarse = fine === o ? b : o;
          if ((fine.ipix >> BigInt(2 * (fine.order - coarse.order))) !== coarse.ipix) return false;
          return o.have > b.have || (o.have === b.have && o.order < b.order);
        });
      });
      badges.sort(function (a, b) {
        return (b.primary - a.primary) || (b.have - a.have); });
      var placed = [];
      badges.forEach(function (b) {
        g.font = '700 ' + (b.primary ? 12 : 11) + 'px -apple-system, system-ui, sans-serif';
        var w = (g.measureText ? g.measureText(b.label).width : 34) + 14;
        var box = [b.x - w / 2 - 3, b.y - 13, b.x + w / 2 + 3, b.y + 13];
        if (placed.some(function (p) {
          return box[0] < p[2] && p[0] < box[2] && box[1] < p[3] && p[1] < box[3]; })) return;
        placed.push(box);
        g.beginPath();
        if (g.roundRect) g.roundRect(b.x - w / 2, b.y - 10, w, 20, 10);
        else g.rect(b.x - w / 2, b.y - 10, w, 20);
        g.fillStyle = pal.under; g.fill();
        g.strokeStyle = b.col; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = b.col; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(b.label, b.x, b.y + 0.5);
      });

      hits = [];

      // The best thing to finish near you (planner's "Finish something"), on
      // the map without pressing anything: each stop a double ring in the
      // patch colour, gold when finishing it makes a patch starlit, numbered
      // when there are two, with a small "next" tag. Tapping it starts the
      // walk. Hidden while something is being followed (the dashed line has
      // it then).
      if (opp && !goal) {
        var oCol = opp.starlit && pal.starlit ? 'rgb(' + pal.starlit + ')' : 'rgba(' + pal.patch + ',1)';
        var pulse = Date.now() - oppSince < OPP_PULSE_MS ? (1 - Math.abs(Math.sin(phase * 3.1416))) : 0;
        opp.stops.forEach(function (st, i) {
          var q = pt(st.lat, st.lon);
          if (q[0] < -40 || q[0] > size.x + 40 || q[1] < -40 || q[1] > size.y + 40) return;
          var R = 17 + pulse * 5;
          g.save();
          g.beginPath(); g.arc(q[0], q[1], R, 0, 6.2832);
          g.strokeStyle = pal.under; g.lineWidth = 7; g.stroke();
          g.strokeStyle = oCol; g.lineWidth = 3; g.stroke();
          g.beginPath(); g.arc(q[0], q[1], 11, 0, 6.2832);
          g.strokeStyle = oCol; g.lineWidth = 2; g.stroke();
          if (typeof g.fillText === 'function') {
            var lab = opp.stops.length > 1 ? 'next ' + (i + 1) : 'next';
            g.font = '700 11px -apple-system, system-ui, sans-serif';
            var w = (g.measureText ? g.measureText(lab).width : 24) + 12, ty = q[1] - R - 12;
            g.beginPath();
            if (g.roundRect) g.roundRect(q[0] - w / 2, ty - 9, w, 18, 9); else g.rect(q[0] - w / 2, ty - 9, w, 18);
            g.fillStyle = pal.under; g.fill();
            g.strokeStyle = oCol; g.lineWidth = 1.5; g.stroke();
            g.fillStyle = oCol; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(lab, q[0], ty + 0.5);
          }
          g.restore();
          hits.push({ x: q[0], y: q[1], r: R + 8, kind: 'next', data: { name: 'next' } });
        });
      }

      // Starpins you have bagged, drawn from the LOG and therefore at every
      // zoom, everywhere. The VizieR star layer is a lookup around the current
      // view and stops entirely above an 8 km span, so before this a find in
      // Christchurch was invisible from a map of India, and a find you were
      // looking straight at was drawn identically to one you had never seen.
      // A collection you cannot see is not a collection.
      // Keyed on the source id, not the display name, because the lookup layer
      // and the log spell the same star differently ("Gaia DR3 5382..." vs
      // "starpin:gdr3:5382..."). S.sourceIdOf is the ONE helper for the
      // trailing digit run; do not open-code it, the naive \D strip turns
      // "Gaia DR3 5382" into "35382" and this bug has shipped three times.
      // Since Dec 2026 the key carries the catalogue release ("gdr3:5382…" /
      // "gdr4:5382…"), from GeosonifyStarpinTarget.keyOf: a DR3 id and a DR4
      // id can share digits without being the same star.
      var found = {};
      finds.forEach(function (f) {
        var k = f.id || starKeyOf(f.name);
        if (k) found[k] = 1;
      });

      // Stars first, so a bagged cornerstone on the same spot sits on top.
      stars.forEach(function (st) {
        if (st.lat == null || st.lon == null) return;
        var stKey = st.id || starKeyOf(st.name);
        if (stKey && found[stKey]) return;              // drawn as a find below
        var xy = pt(st.lat, st.lon);
        if (xy[0] < -30 || xy[0] > size.x + 30 || xy[1] < -30 || xy[1] > size.y + 30) return;
        // Brighter stars draw bigger. Magnitude runs backwards, hence the flip.
        var m = (st.mag == null) ? 14 : st.mag;
        var r = Math.max(3, 9 - (m - 6) * 0.5);
        g.beginPath(); g.arc(xy[0], xy[1], r + 2.5, 0, 6.2832);
        g.fillStyle = 'rgba(' + pal.halo + ',.30)'; g.fill();
        g.beginPath(); g.arc(xy[0], xy[1], r, 0, 6.2832);
        g.fillStyle = pal.star; g.fill();
        g.lineWidth = 1.5; g.strokeStyle = pal.starRing; g.stroke();
        var sid = st.name || (st.ra + ',' + st.dec);
        if (selected && selected.kind === 'star' && selected.id === sid) {
          var pulseR = r + 6 + Math.sin(phase * 6.2832) * 5;
          g.beginPath(); g.arc(xy[0], xy[1], pulseR, 0, 6.2832);
          g.strokeStyle = pal.highlight; g.lineWidth = 2.5;
          g.globalAlpha = 0.35 + 0.5 * (1 - Math.abs(Math.sin(phase * 3.1416)));
          g.stroke(); g.globalAlpha = 1;
        }
        hits.push({ x: xy[0], y: xy[1], r: r + 10, kind: 'star', data: st });
      });

      finds.forEach(function (f) {
        if (f.lat == null || f.lon == null) return;
        var xy = pt(f.lat, f.lon);
        if (xy[0] < -40 || xy[0] > size.x + 40 || xy[1] < -40 || xy[1] > size.y + 40) return;
        // Deliberately NOT scaled by magnitude. This dot answers "have I been
        // here", not "how bright is it", and at world zoom a faint find has to
        // stay as findable as a bright one.
        var r = 6;
        g.beginPath(); g.arc(xy[0], xy[1], r + 3, 0, 6.2832);
        g.fillStyle = 'rgba(' + pal.halo + ',.30)'; g.fill();
        g.beginPath(); g.arc(xy[0], xy[1], r, 0, 6.2832);
        g.fillStyle = pal.bagged; g.fill();
        g.lineWidth = 2; g.strokeStyle = pal.baggedRing; g.stroke();
        // The tick. A bagged starpin must not read as just another star.
        g.beginPath();
        g.moveTo(xy[0] - r * 0.45, xy[1]);
        g.lineTo(xy[0] - r * 0.1, xy[1] + r * 0.4);
        g.lineTo(xy[0] + r * 0.5, xy[1] - r * 0.45);
        g.lineWidth = 2; g.strokeStyle = pal.baggedRing;
        g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
        if (selected && selected.kind === 'star' && selected.id === f.id) {
          var fr = r + 6 + Math.sin(phase * 6.2832) * 5;
          g.beginPath(); g.arc(xy[0], xy[1], fr, 0, 6.2832);
          g.strokeStyle = pal.highlight; g.lineWidth = 2.5;
          g.globalAlpha = 0.35 + 0.5 * (1 - Math.abs(Math.sin(phase * 3.1416)));
          g.stroke(); g.globalAlpha = 1;
        }
        hits.push({ x: xy[0], y: xy[1], r: r + 12, kind: 'star',
                    data: f.star || { name: f.name, lat: f.lat, lon: f.lon } });
      });

      bagged.forEach(function (name) {
        var p = resolve(name); if (!p) return;
        var xy = pt(p.lat, p.lon);
        if (xy[0] < -40 || xy[0] > size.x + 40 || xy[1] < -40 || xy[1] > size.y + 40) return;
        var r = dotRadius(p.order);
        var onDisc = (heldXY || []).some(function (q) {
          return Math.abs(q[0] - xy[0]) < 2 && Math.abs(q[1] - xy[1]) < 2; });
        if (!onDisc) {                         // a solid "have" disc already marks it
          // Never smaller than a tick can be read at. The in-progress markers
          // (heldXY) are only drawn on corners of patches at 2 or 3 of 4, so
          // once every patch round a corner was complete its tick vanished
          // and a 3 px dot was all that was left: finishing an area made it
          // look emptier (Jan 2027). Every bagged corner now keeps a tick.
          var rt = Math.max(r, 6);
          g.beginPath(); g.arc(xy[0], xy[1], rt, 0, 6.2832);
          g.fillStyle = pal.bagged; g.fill();
          g.lineWidth = 2; g.strokeStyle = pal.baggedRing; g.stroke();
          g.beginPath();
          g.moveTo(xy[0] - rt * 0.45, xy[1] + rt * 0.02);
          g.lineTo(xy[0] - rt * 0.1, xy[1] + rt * 0.38);
          g.lineTo(xy[0] + rt * 0.48, xy[1] - rt * 0.38);
          g.strokeStyle = pal.baggedRing; g.lineWidth = Math.max(1.6, rt * 0.26);
          g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
          r = rt;
        }
        if (selected && selected.kind === 'cornerstone' && selected.id === name) {
          var pr = r + 6 + Math.sin(phase * 6.2832) * 5;
          g.beginPath(); g.arc(xy[0], xy[1], pr, 0, 6.2832);
          g.strokeStyle = pal.highlight; g.lineWidth = 2.5;
          g.globalAlpha = 0.35 + 0.5 * (1 - Math.abs(Math.sin(phase * 3.1416)));
          g.stroke(); g.globalAlpha = 1;
        }
        hits.push({ x: xy[0], y: xy[1], r: r + 12, kind: 'cornerstone',
                    data: { name: name, lat: p.lat, lon: p.lon, order: p.order } });
      });

      if (highlight) {
        var hp = resolve(highlight);
        if (hp) {
          var h = pt(hp.lat, hp.lon);
          g.strokeStyle = pal.highlight; g.lineWidth = 2.5;
          g.beginPath(); g.arc(h[0], h[1], dotRadius(hp.order) + 8, 0, 6.2832); g.stroke();
          g.beginPath();
          g.moveTo(h[0] - 6, h[1]); g.lineTo(h[0] + 6, h[1]);
          g.moveTo(h[0], h[1] - 6); g.lineTo(h[0], h[1] + 6);
          g.stroke();
        }
      }

      if (route && route.stops.length) {
        var rCol = pal.goal || pal.highlight, rCase = pal.goalCase || pal.under;
        var rp = route.stops.map(function (q) { return pt(q.lat, q.lon); });
        var path = [];
        if (!route.following && fix) path.push(pt(fix.lat, fix.lon));
        rp.forEach(function (q) { path.push(q); });
        if (route.end) path.push(pt(route.end.lat, route.end.lon));
        else if (fix && !route.following) path.push(pt(fix.lat, fix.lon));
        g.save();
        g.lineCap = 'round'; g.lineJoin = 'round';
        // Following: the path starts at the current stop, since the dashed
        // goal line already runs from you to it. Previewing: from you.
        var from = 0;
        if (path.length > 1) {
          g.beginPath();
          path.forEach(function (q, i) { if (i === from) g.moveTo(q[0], q[1]); else if (i > from) g.lineTo(q[0], q[1]); });
          g.setLineDash([]); g.strokeStyle = rCase; g.lineWidth = 4.5; g.globalAlpha = 0.55; g.stroke();
          g.setLineDash([6, 6]); g.strokeStyle = rCol; g.lineWidth = 2; g.globalAlpha = 0.75; g.stroke();
          g.setLineDash([]); g.globalAlpha = 1;
        }
        rp.forEach(function (q, i) {
          if (q[0] < -30 || q[0] > size.x + 30 || q[1] < -30 || q[1] > size.y + 30) return;
          var star = route.stops[i].kind === 'star';
          var col = star && pal.starlit ? 'rgb(' + pal.starlit + ')' : rCol;
          g.beginPath(); g.arc(q[0], q[1], 11, 0, 6.2832);
          g.fillStyle = rCase; g.fill();
          g.strokeStyle = col; g.lineWidth = 2; g.stroke();
          if (typeof g.fillText === 'function') {
            g.font = '700 11px -apple-system, system-ui, sans-serif';
            g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(String(i + 1), q[0], q[1] + 0.5);
          }
          hits.push({ x: q[0], y: q[1], r: 18, kind: 'route', data: { i: i } });
        });
        g.restore();
      }

      // The followed walk's goal, drawn after the lattice, the patches and the
      // highlight so it is never lost under them. From a cornerstone the line
      // to the next one often runs right along a HEALPix line, so it is wider
      // than any grid line (4 px on a 8 px casing, against the grid's 3 on 6)
      // and dashed, in a colour the grid never uses: white over imagery and
      // the night sky, deep red on the light maps.
      if (goal) {
        var gq = pt(goal.lat, goal.lon);
        var gCol = pal.goal || pal.highlight, gCase = pal.goalCase || pal.under;
        g.save();
        g.lineCap = 'round'; g.lineJoin = 'round';
        if (fix) {
          var gf = pt(fix.lat, fix.lon);
          g.setLineDash([]);
          g.strokeStyle = gCase; g.lineWidth = 8;
          g.beginPath(); g.moveTo(gf[0], gf[1]); g.lineTo(gq[0], gq[1]); g.stroke();
          g.setLineDash([12, 8]);
          g.strokeStyle = gCol; g.lineWidth = 4;
          g.beginPath(); g.moveTo(gf[0], gf[1]); g.lineTo(gq[0], gq[1]); g.stroke();
          g.setLineDash([]);
        }
        // The target mark, always: a ring and cross over a cased ring, so it
        // reads over the cornerstone highlight as well as over a starpin.
        g.strokeStyle = gCase; g.lineWidth = 7;
        g.beginPath(); g.arc(gq[0], gq[1], 15, 0, 6.2832); g.stroke();
        g.strokeStyle = gCol; g.lineWidth = 3.5;
        g.beginPath(); g.arc(gq[0], gq[1], 15, 0, 6.2832); g.stroke();
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(gq[0] - 8, gq[1]); g.lineTo(gq[0] + 8, gq[1]);
        g.moveTo(gq[0], gq[1] - 8); g.lineTo(gq[0], gq[1] + 8);
        g.stroke();
        // Off screen: a chip on the edge where the line leaves, with the
        // distance, so the target is never just a line running off the map.
        var EDGE = 34;
        var offX = gq[0] < EDGE || gq[0] > size.x - EDGE, offY = gq[1] < EDGE || gq[1] > size.y - EDGE;
        if (offX || offY) {
          var o0 = fix ? pt(fix.lat, fix.lon) : [size.x / 2, size.y / 2];
          if (o0[0] < EDGE || o0[0] > size.x - EDGE || o0[1] < EDGE || o0[1] > size.y - EDGE)
            o0 = [size.x / 2, size.y / 2];
          var dx = gq[0] - o0[0], dy = gq[1] - o0[1], tt = 1;
          if (dx > 0) tt = Math.min(tt, (size.x - EDGE - o0[0]) / dx);
          if (dx < 0) tt = Math.min(tt, (EDGE - o0[0]) / dx);
          if (dy > 0) tt = Math.min(tt, (size.y - EDGE - o0[1]) / dy);
          if (dy < 0) tt = Math.min(tt, (EDGE - o0[1]) / dy);
          var ex = o0[0] + dx * tt, ey = o0[1] + dy * tt, ang = Math.atan2(dy, dx);
          var dM = fix ? distM(fix.lat, fix.lon, goal.lat, goal.lon) : null;
          var lab = dM == null ? '' : dM < 1000 ? Math.round(dM / 10) * 10 + ' m' : (dM / 1000).toFixed(1) + ' km';
          g.beginPath(); g.arc(ex, ey, 22, 0, 6.2832);
          g.fillStyle = gCase; g.fill();
          g.strokeStyle = gCol; g.lineWidth = 2.5; g.stroke();
          g.beginPath();                                   // arrowhead, pointing on to the target
          g.moveTo(ex + Math.cos(ang) * 30, ey + Math.sin(ang) * 30);
          g.lineTo(ex + Math.cos(ang + 0.5) * 21, ey + Math.sin(ang + 0.5) * 21);
          g.lineTo(ex + Math.cos(ang - 0.5) * 21, ey + Math.sin(ang - 0.5) * 21);
          g.closePath(); g.fillStyle = gCol; g.fill();
          if (lab && typeof g.fillText === 'function') {
            g.font = '700 11px -apple-system, system-ui, sans-serif';
            g.fillStyle = gCol; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(lab, ex, ey + 0.5);
          }
        }
        g.restore();
      }

      // You, with your real uncertainty drawn to scale rather than a dot that lies.
      if (fix) {
        var f = pt(fix.lat, fix.lon);
        if (fix.accuracy_m) {
          g.beginPath(); g.arc(f[0], f[1], Math.max(3, fix.accuracy_m / mpp), 0, 6.2832);
          g.fillStyle = 'rgba(' + pal.halo + ',.22)'; g.fill();
          g.strokeStyle = 'rgba(' + pal.halo + ',.65)'; g.lineWidth = 1; g.stroke();
        }
        g.beginPath(); g.arc(f[0], f[1], 5.5, 0, 6.2832);
        g.fillStyle = pal.you; g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      }

      if (pin) {
        var q = pt(pin.lat, pin.lon);
        g.strokeStyle = pal.highlight; g.lineWidth = 2;
        g.beginPath(); g.arc(q[0], q[1], 7, 0, 6.2832); g.stroke();
        g.beginPath();
        g.moveTo(q[0], q[1] + 7); g.lineTo(q[0], q[1] + 17);
        g.moveTo(q[0] - 11, q[1]); g.lineTo(q[0] - 4, q[1]);
        g.moveTo(q[0] + 4, q[1]); g.lineTo(q[0] + 11, q[1]);
        g.stroke();
      }

      orderTag.textContent = drawn.length
        ? 'HEALPix orders ' + drawn[0] + '\u2013' + drawn[drawn.length - 1] : '';
    }

    var GridLayer = L.Layer.extend({
      onAdd: function (m) {
        this._cv = L.DomUtil.create('canvas', 'leaflet-zoom-animated');
        this._cv.style.pointerEvents = 'none';
        m.getPanes().overlayPane.appendChild(this._cv);
        m.on('moveend zoomend resize', this._render, this);
        if (m.options.zoomAnimation && L.Browser.any3d) m.on('zoomanim', this._animateZoom, this);
        this._render();
      },
      onRemove: function (m) {
        m.off('moveend zoomend resize', this._render, this);
        m.off('zoomanim', this._animateZoom, this);
        if (this._cv.parentNode) this._cv.parentNode.removeChild(this._cv);
      },
      _animateZoom: function (e) {
        var s = this._map.getZoomScale(e.zoom);
        var o = this._map._latLngBoundsToNewLayerBounds(this._map.getBounds(), e.zoom, e.center).min;
        L.DomUtil.setTransform(this._cv, o, s);
      },
      _render: function () { draw(this._cv); }
    });
    var grid = new GridLayer().addTo(map);
    function redraw() { if (grid && grid._render) grid._render(); }

    function throb() {
      phase = (Date.now() % 1400) / 1400;
      var oppPulsing = opp && !goal && Date.now() - oppSince < OPP_PULSE_MS + 200;
      if (selected || oppPulsing) redraw();
      throbTimer = setTimeout(throb, selected || oppPulsing ? 90 : 400);
    }
    throb();

    map.on('click', function (e) {
      var p = e.containerPoint, best = null, bestD = Infinity;
      hits.forEach(function (h) {
        var d = Math.hypot(h.x - p.x, h.y - p.y);
        if (d <= h.r && d < bestD) { bestD = d; best = h; }
      });
      if (best && best.kind === 'next') {
        if (onOpportunity) onOpportunity();
        return;
      }
      if (best && best.kind === 'route') {
        if (onRouteStop) onRouteStop(best.data.i);
        return;
      }
      if (best) {
        selected = { kind: best.kind, id: best.kind === 'star'
          ? (best.data.name || best.data.ra + ',' + best.data.dec) : best.data.name };
        pin = null;
      } else {
        // Empty ground: drop a READ-ONLY pin. Reading what a place is worth is
        // not the same act as claiming it, and must never be confused with one.
        pin = { lat: e.latlng.lat, lon: e.latlng.lng };
        selected = { kind: 'pin', id: 'pin' };
      }
      redraw();
      if (onSelect) onSelect(best ? { kind: best.kind, data: best.data }
                                  : { kind: 'pin', data: pin });
    });
    map.on('moveend zoomend', function () {
      if (onMove) {
        var c = map.getCenter(), b = map.getBounds();
        onMove(c.lat, c.lng, map.distance(b.getNorthWest(), b.getNorthEast()));
      }
    });

    applyBasemap(key);
    setTimeout(function () { map.invalidateSize(); redraw(); }, 60);

    return {
      el: root, leaflet: map,
      setFix: function (lat, lon, acc) {
        var first = !fix;
        fix = { lat: lat, lon: lon, accuracy_m: acc };
        // The first fix frames you at neighbourhood scale: about a 200 m scale
        // bar, enough to see the streets around you and the nearest targets.
        if (first) map.setView([lat, lon], 15);
        redraw();
      },
      recentre: function () { if (fix) map.setView([fix.lat, fix.lon], map.getZoom()); },
      setBagged: function (n) { bagged = (n || []).slice(); redraw(); },
      // S.cellProgress(records, { orders: [12, 13, 14] }) -> lit and glowing patches.
      setPatches: function (progress) {
        patches = patchModel(progress);
        var now = {}, fresh = [];
        patches.lit.forEach(function (c) { if (c.starlit) now[c.cell] = 1; });
        if (starSeen) Object.keys(now).forEach(function (k) { if (!starSeen[k]) fresh.push(k); });
        starSeen = now;
        if (fresh.length) {
          var end = Date.now() + STAR_FLASH_MS;
          fresh.forEach(function (k) { starFlash[k] = end; });
          if (!flashTimer) flashTimer = setTimeout(flashLoop, 0);
        }
        redraw();
      },
      patches: function () { return { lit: patches.lit.slice(), glow: patches.glow.slice() }; },
      // [{ id, name, lat, lon, star? }] — bagged starpins, from the log.
      setFinds: function (list) { finds = (list || []).slice(); redraw(); },
      finds: function () { return finds.slice(); },
      // Fit everything you have bagged, starpins and cornerstones together.
      // Returns how many points it found, so the caller can say something
      // useful when there are none.
      fitFinds: function (padPx) {
        var pts = [];
        finds.forEach(function (f) {
          if (f.lat != null && f.lon != null) pts.push([f.lat, f.lon]);
        });
        bagged.forEach(function (n) {
          var p = resolve(n); if (p) pts.push([p.lat, p.lon]);
        });
        if (!pts.length) return 0;
        if (pts.length === 1) { map.setView(pts[0], Math.min(17, map.getZoom())); return 1; }
        map.fitBounds(pts, { padding: [padPx || 28, padPx || 28] });
        return pts.length;
      },
      setStars: function (list) { stars = (list || []).slice(); redraw(); },
      clearPin: function () { pin = null; selected = null; redraw(); },
      dropPin: function (lat, lon) {
        pin = { lat: lat, lon: lon }; selected = { kind: 'pin', id: 'pin' }; redraw();
      },
      pin: function () { return pin; },
      stars: function () { return stars.slice(); },
      setWeight: function (w) { setWeight(w); redraw(); return weight(); },
      weight: weight,
      setFalloff: function (f) { setFalloff(f); redraw(); return falloff(); },
      falloff: falloff,
      setPersist: function (p) { setPersist(p); redraw(); return persist(); },
      persist: persist,
      centre: function () { var c = map.getCenter(); return { lat: c.lat, lon: c.lng }; },
      spanM: function () {
        var b = map.getBounds(); return map.distance(b.getNorthWest(), b.getNorthEast());
      },
      setHighlight: function (n) { highlight = n || null; redraw(); },
      // { lat, lon } or null. Redraws only when it changes, since it is set
      // on every GPS fix while a walk is followed.
      setGoal: function (p) {
        var nxt = (p && p.lat != null && p.lon != null) ? { lat: +p.lat, lon: +p.lon } : null;
        if (!nxt && !goal) return;
        if (nxt && goal && nxt.lat === goal.lat && nxt.lon === goal.lon) return;
        goal = nxt; redraw();
      },
      goal: function () { return goal ? { lat: goal.lat, lon: goal.lon } : null; },
      // { stops: [{lat, lon}], starlit } or null. Pulses again only when the
      // stops change.
      setOpportunity: function (o) {
        var nxt = o && o.stops && o.stops.length ? {
          stops: o.stops.map(function (q) { return { lat: +q.lat, lon: +q.lon }; }), starlit: !!o.starlit } : null;
        var key = function (x) { return x ? x.stops.map(function (q) { return q.lat.toFixed(7) + ',' + q.lon.toFixed(7); }).join(';') + (x.starlit ? '*' : '') : ''; };
        if (key(nxt) === key(opp)) return;
        opp = nxt; oppSince = Date.now(); redraw();
      },
      opportunity: function () { return opp; },
      // What a tap on the marker does (set after mount, so wrappers such as
      // the flip need not pass it through).
      setRoute: function (r) {
        route = r && r.stops && r.stops.length ? {
          stops: r.stops.map(function (q) { return { lat: +q.lat, lon: +q.lon, kind: q.kind || 'corner' }; }),
          following: !!r.following,
          end: r.end && r.end.lat != null ? { lat: +r.end.lat, lon: +r.end.lon } : null } : null;
        redraw();
      },
      route: function () { return route; },
      setOnRouteStop: function (fn) { onRouteStop = typeof fn === 'function' ? fn : null; },
      setShading: function (on) { on = on !== false; if (on === shading) return; shading = on; redraw(); },
      shading: function () { return shading; },
      setOnOpportunity: function (fn) { onOpportunity = typeof fn === 'function' ? fn : null; },
      setBasemap: applyBasemap,
      setPalette: function (name) { paletteOverride = PALETTE[name] ? name : null; redraw(); },
      basemap: function () { return key; },
      invalidate: function () { map.invalidateSize(); redraw(); },
      redraw: redraw,
      destroy: function () {
        if (throbTimer) clearTimeout(throbTimer);
        map.remove(); if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  }

  return { VERSION: '0.9', mount: mount, BASEMAPS: BASEMAPS, PALETTE: PALETTE,
           PATCH_ORDERS: PATCH_ORDERS, PATCH_OUTLINE_MIN_PX: PATCH_OUTLINE_MIN_PX,
           parseCellPath: parseCellPath, patchDisplayOrder: patchDisplayOrder,
           patchModel: patchModel, patchRing: patchRing,
           cellWidthM: cellWidthM, strokeFor: strokeFor, dotRadius: dotRadius,
           orderOfName: orderOfName,
           wrapNear: wrapNear, ringCopies: ringCopies, setWeight: setWeight, weight: weight,
           setFalloff: setFalloff, falloff: falloff,
           setPersist: setPersist, persist: persist };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GeosonifyStarpinMap;
