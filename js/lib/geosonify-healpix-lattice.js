/*
  geosonify-healpix-lattice.js  v0.3  — the HEALPix lattice, on the Earth map and on the sky

  Shown in Sky mode (chosen in the Map imagery panel on the main screen), on both
  faces: over the Earth map, and over the sky view. Off again in the normal
  map modes. geosonify-sky-flip.js switches it.

  v0.2: also shown while a HEALPix card is the starred card (card-renderer.js
  asks for it), in any map mode. The switches are kept apart as reasons, so
  neither can turn off what the other asked for (see the switch section).

  v0.4: a third reason, 'user' (the grid switched on by itself, over any
  map), and the imagery palette for every photographic source, not only Aerial.

  v0.3: BENEATH what you drew. On the map the lattice has a pane of its own
  (gsLattice, z-index 350) between the tiles (200) and the overlay pane (400)
  where shapes are drawn, so a path and its labels are never crossed by a grid
  line; it used to sit in the overlay pane itself, on top of anything added
  before it. In the sky the shapes moved up instead (geosonify-sky-view.js
  v0.8 draws them in their own layer above this canvas). And an OPACITY,
  0 (hidden) to 1 (as drawn), set by setOpacity(): a display link carries it
  as lattice=<0..1>, chosen in the share panel.

  THE DRAWING IS STARPIN'S (geosonify-starpin-map.js), generalised from one
  Leaflet map to any projection, so the same loop draws the ground and the sky:

    - several orders at once, weighted by CELLS ACROSS THE VIEW (strokeFor,
      used from Starpin as exported): the coarsest boundary on screen is the
      rarest and is drawn heaviest; orders that would only add clutter stop
    - cells found by SAMPLING the view, which crosses HEALPix face boundaries
      with no special cases
    - EACH EDGE ONCE, at the coarsest order that owns it: a nested child shares
      two of its four edges with its parent, read off its last two index bits
    - edges SUBDIVIDED so no straight piece is longer than ~4 px on screen
      (a HEALPix edge bows; at street zoom that bow is metres of pavement)
    - ALL the dark underlays first, then ALL the lines, coarsest on top
    - pole corners and the antimeridian handled by Starpin's ringCopies

  Palettes are Starpin's too: bark on the street and topographic maps, yellow
  on aerial imagery, warm amber on the night sky.

  Ground: a Leaflet layer in its own pane, so it pans and zooms with the map
  (and fades with it during the turn). Sky: a canvas inside the sky view's
  picture, drawn through the sky renderer's MEASURED projection (the same
  three-point affine geosonify-sky-flip.js uses), so it lies exactly where the
  renderer puts the same coordinates.

  Display only. It reads no code, writes no URL and changes no format.
*/
(function (global) {
  'use strict';

  var VERSION = 'v0.5';
  var D2R = Math.PI / 180;
  var RAD_ARCSEC = 206264.80624709636;
  var M_PER_ARCSEC = 111319.9 / 3600;
  // Starpin's limits for the ramp (geosonify-starpin-map.js MIN_ACROSS / MAX_ACROSS).
  var MIN_ACROSS = 1 / 64, MAX_ACROSS = 44;
  // Corner vectors are doubles: past order 29 a cell is under 1.2 cm (or 0.4
  // milliarcseconds) and the lattice stops; the cards and the cell overlay go
  // on exactly, through BigInt.
  var MAX_ORDER = 29;
  var MAX_CELLS = 700;
  // The map pane: above the tiles (200), below the overlay pane (400) where
  // shapes are drawn, and far below markers (600) and tooltips (650).
  var PANE = 'gsLattice', PANE_Z = 350;

  function SM() { return global.GeosonifyStarpinMap || null; }
  function SF() { return global.GeosonifyStarpinFlip || null; }
  function SV() { return global.GeosonifySkyView || null; }
  function HP() {
    try { if (typeof HealpixGrids !== 'undefined' && HealpixGrids) return HealpixGrids; } catch (e) {}
    return global.HealpixGrids || null;
  }
  function available() {
    var M = SM(), H = HP();
    return !!(M && M.strokeFor && M.cellWidthM && M.ringCopies && H && H._core && H._core.pixcoord2vec_nest && H.nestIndex);
  }

  // ── opacity (v0.3) ───────────────────────────────────────────────────────
  // One number for both faces, applied to the canvases as CSS opacity, so it
  // costs no redraw. 0 hides them outright (nothing left to hit-test or paint).
  var opacity = 1;
  function styleCanvas(cv) {
    if (!cv) return;
    cv.style.opacity = String(opacity);
    cv.style.display = opacity > 0 ? '' : 'none';
  }
  function setOpacity(x) {
    x = Number(x);
    if (!isFinite(x)) return opacity;
    opacity = Math.max(0, Math.min(1, Math.round(x * 100) / 100));
    if (earthLayer && earthLayer._cv) styleCanvas(earthLayer._cv);
    styleCanvas(skyCv);
    notify();
    return opacity;
  }

  // Listeners: told whenever the lattice is shown or hidden, or its opacity
  // changes, so controls elsewhere can follow (v0.3).
  var listeners = [];
  function notify() {
    listeners.slice().forEach(function (fn) { try { fn({ showing: shown, opacity: opacity }); } catch (e) {} });
  }

  // ── Starpin's loop, over any projection ──────────────────────────────────
  //
  // v: { w, h, spanM,
  //      sample(x, y)   -> [lat, lon] | null     what is under a pixel
  //      project(lat, lon) -> [x, y] | null      where a point lands
  //      copies(line)   -> [line, ...]           Starpin's ringCopies, bound
  //      pal }                                   { grid, under }
  function cellsInView(order, v, cw) {
    var H = HP();
    var step = Math.max(3, Math.round(v.w / (v.spanM / (cw / 2.5))));
    var seen = {}, out = [];
    for (var px = -step; px <= v.w + step; px += step) {
      for (var py = -step; py <= v.h + step; py += step) {
        var ll = v.sample(px, py);
        if (!ll || ll[0] > 89.9 || ll[0] < -89.9) continue;
        var ip;
        try { ip = H.nestIndex(ll[0], ll[1], order).toString(); } catch (e) { continue; }
        if (seen[ip]) continue;
        seen[ip] = 1; out.push(ip);
        if (out.length > MAX_CELLS) return out;             // stay responsive
      }
    }
    return out;
  }

  function draw(g, v) {
    var M = SM(), H = HP();
    if (!M || !H || !(v.spanM > 0) || !v.w) return [];
    var mpp = v.spanM / v.w, drawn = [], layers = [];
    for (var order = 0; order <= MAX_ORDER; order++) {
      var cw = M.cellWidthM(order);
      var st = M.strokeFor(order, v.spanM);
      if (st.across < MIN_ACROSS) continue;                 // too coarse to matter
      if (st.across > MAX_ACROSS || !st.visible) break;     // too fine to help
      var cells = cellsInView(order, v, cw);
      if (!cells.length) continue;
      drawn.push(order);
      var nside = Math.pow(2, order);
      var segs = Math.max(4, Math.min(64, Math.ceil((cw / mpp) / 4)));
      var parentDrawn = drawn.indexOf(order - 1) >= 0;
      var screenRings = [];
      for (var i = 0; i < cells.length; i++) {
        var ip = BigInt(cells[i]);
        var xb = Number(ip & 1n), yb = Number((ip >> 1n) & 1n);
        var inherited = [yb === 0, xb === 1, yb === 1, xb === 0];   // e0 v=0, e1 u=1, e2 v=1, e3 u=0
        for (var e = 0; e < 4; e++) {
          if (parentDrawn && inherited[e]) continue;
          var line = [];
          for (var t = 0; t <= segs; t++) {
            var f = t / segs;
            var uv = e === 0 ? [f, 0] : e === 1 ? [1, f] : e === 2 ? [1 - f, 1] : [0, 1 - f];
            var q = H._core.pixcoord2vec_nest(nside, ip, uv[0], uv[1]);
            var x = q.x != null ? q.x : q[0], y = q.y != null ? q.y : q[1], z = q.z != null ? q.z : q[2];
            var r3 = Math.hypot(x, y, z);
            line.push([Math.asin(z / r3) / D2R,
                       Math.hypot(x, y) < 1e-12 * r3 ? null : Math.atan2(y, x) / D2R]);
          }
          v.copies(line).forEach(function (rg) {
            // A point the projection cannot place (the far side of the sky)
            // breaks the line rather than joining across it.
            var run = [];
            for (var k = 0; k < rg.length; k++) {
              var p = v.project(rg[k][0], rg[k][1]);
              if (p) { run.push(p); continue; }
              if (run.length > 1) screenRings.push(run);
              run = [];
            }
            if (run.length > 1) screenRings.push(run);
          });
        }
      }
      layers.push({ rings: screenRings, st: st });
    }
    function strokeAll(Ly, colour, width, alpha) {
      g.strokeStyle = colour; g.lineWidth = width; g.globalAlpha = alpha;
      g.beginPath();
      Ly.rings.forEach(function (sr) {
        g.moveTo(sr[0][0], sr[0][1]);
        for (var j = 1; j < sr.length; j++) g.lineTo(sr[j][0], sr[j][1]);
      });
      g.stroke();
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    layers.forEach(function (Ly) { strokeAll(Ly, v.pal.under, Ly.st.width + 1.8, Ly.st.alpha * 0.85); });
    layers.slice().reverse().forEach(function (Ly) { strokeAll(Ly, v.pal.grid, Ly.st.width, Ly.st.alpha); });
    g.globalAlpha = 1;
    return drawn;
  }

  function sizeCanvas(cv, w, h) {
    var dpr = global.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    var g = cv.getContext('2d');
    if (!g) return null;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return g;
  }

  // ── the ground: a Leaflet layer (Starpin's GridLayer) ────────────────────

  var earthLayer = null, earthMap = null;

  function earthPalette() {
    var M = SM(), k = String(global.__GEOSONIFY_BASEMAP_ACTIVE || '').toLowerCase();
    // Any photograph (Aerial, a dated Aerial, local historical imagery, a pasted
    // source) takes the imagery palette; the street and topographic maps the light one.
    return M.PALETTE[(k && k !== 'osm' && k !== 'topo') ? 'imagery' : 'light'];
  }

  function drawEarth(cv, map) {
    if (!cv || !map) return;
    var L = global.L, M = SM();
    var size = map.getSize();
    L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));
    var g = sizeCanvas(cv, size.x, size.y);
    if (!g) return;
    var b = map.getBounds();
    var refLon = map.getCenter().lng;
    var westLon = b.getNorthWest().lng, eastLon = b.getNorthEast().lng;
    draw(g, {
      w: size.x, h: size.y,
      spanM: map.distance(b.getNorthWest(), b.getNorthEast()) || 1000,
      sample: function (x, y) { var ll = map.containerPointToLatLng([x, y]); return [ll.lat, ll.lng]; },
      project: function (lat, lon) { var p = map.latLngToContainerPoint([lat, lon]); return [p.x, p.y]; },
      copies: function (line) { return M.ringCopies(line, refLon, westLon, eastLon); },
      pal: earthPalette()
    });
  }

  // The lattice's own pane, made once per map, beneath the overlay pane.
  function latticePane(m) {
    var p = m.getPane(PANE);
    if (!p) {
      p = m.createPane(PANE);
      p.style.zIndex = String(PANE_Z);
      p.style.pointerEvents = 'none';
    }
    return p;
  }

  function makeEarthLayer() {
    var L = global.L;
    var Layer = L.Layer.extend({
      onAdd: function (m) {
        this._cv = L.DomUtil.create('canvas', 'leaflet-zoom-animated gs-lattice-earth');
        this._cv.style.pointerEvents = 'none';
        styleCanvas(this._cv);
        latticePane(m).appendChild(this._cv);
        m.on('moveend zoomend resize', this._render, this);
        if (m.options.zoomAnimation && L.Browser.any3d) m.on('zoomanim', this._animateZoom, this);
        this._render();
      },
      onRemove: function (m) {
        m.off('moveend zoomend resize', this._render, this);
        m.off('zoomanim', this._animateZoom, this);
        if (this._cv && this._cv.parentNode) this._cv.parentNode.removeChild(this._cv);
      },
      _animateZoom: function (e) {
        var s = this._map.getZoomScale(e.zoom);
        var o = this._map._latLngBoundsToNewLayerBounds(this._map.getBounds(), e.zoom, e.center).min;
        L.DomUtil.setTransform(this._cv, o, s);
      },
      _render: function () { try { drawEarth(this._cv, this._map); } catch (e) {} }
    });
    return new Layer();
  }

  // ── the sky: a canvas in the sky view's picture ──────────────────────────

  var skyCv = null, skyPending = false, skyOn = false, unsubs = [];

  /*
    The renderer's projection, measured in the picture's own pixels, as an
    affine map of the tangent plane at the view's centre.

    v0.5 (30 Nov 2026): fitted by least squares to NINE points across most of
    the view (tangent offsets of -30%, 0 and +30% of the field on each axis).
    It used to take three points only 5% of the field apart, about 20 px on a
    phone: exact with the built-in renderer, but Aladin can return whole-pixel
    positions, and half a pixel over 20 px is a 2-3% error in scale and turn,
    which grew towards the edges into the lattice sitting visibly off the cell
    outlines (drawn point by point) whenever survey imagery was showing.
  */
  function skyAffine(r) {
    var F = SF();
    var c = r.getCenter(), ra0 = c[0], dec0 = c[1];
    var e = Math.max(1e-12, r.getFovDeg() * D2R * 0.3);
    // Normal equations for x = x0 + ax*xi + bx*eta (and the same for y).
    var S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Bx = [0, 0, 0], By = [0, 0, 0], n = 0;
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
      var xi = i * e, eta = j * e;
      var p = (i || j) ? r.project.apply(null, F.fromTangent(ra0, dec0, xi, eta)) : r.project(ra0, dec0);
      if (!p || !isFinite(p[0]) || !isFinite(p[1])) continue;
      var v = [1, xi, eta];
      for (var a = 0; a < 3; a++) {
        for (var b = 0; b < 3; b++) S[a][b] += v[a] * v[b];
        Bx[a] += v[a] * p[0]; By[a] += v[a] * p[1];
      }
      n++;
    }
    if (n < 3) return null;
    var sx = solve3(S, Bx), sy = solve3(S, By);
    if (!sx || !sy) return null;
    return { ra0: ra0, dec0: dec0, x0: sx[0], y0: sy[0],
             ax: sx[1], ay: sy[1], bx: sx[2], by: sy[2] };
  }
  function solve3(M, B) {                              // Cramer's rule, 3x3
    function det(m) {
      return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
             m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
             m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    }
    var D = det(M);
    if (!D) return null;
    var out = [];
    for (var k = 0; k < 3; k++) {
      var m = M.map(function (row, r) { return row.map(function (x, cc) { return cc === k ? B[r] : x; }); });
      out.push(det(m) / D);
    }
    return out;
  }

  function drawSky() {
    skyPending = false;
    var sv = SV(), M = SM(), F = SF();
    if (!skyOn || !sv || !sv.isOpen() || !M || !F) return;
    var wrap = sv.getCanvasWrap ? sv.getCanvasWrap() : null, r = sv.getRenderer ? sv.getRenderer() : null;
    if (!wrap || !r) return;
    if (!skyCv) {
      skyCv = document.createElement('canvas');
      skyCv.className = 'gs-lattice-sky';
      skyCv.setAttribute('aria-hidden', 'true');
      // z-index 5: over the imagery and the cells, UNDER the shapes and their
      // labels (geosonify-sky-view.js draws those at z-index 6).
      skyCv.style.cssText = 'position:absolute; left:0; top:0; z-index:5; pointer-events:none;';
    }
    styleCanvas(skyCv);
    if (skyCv.parentNode !== wrap) wrap.appendChild(skyCv);
    if (!(opacity > 0)) return;                          // hidden: nothing to draw
    var w = wrap.clientWidth, h = wrap.clientHeight;
    var g = sizeCanvas(skyCv, w, h);
    if (!g || !w || !h) return;
    var A = skyAffine(r);
    if (!A) return;
    var T = F.tangentOf(A.ra0, A.dec0);
    var det = A.ax * A.by - A.bx * A.ay;
    if (!det) return;
    var asp = RAD_ARCSEC / Math.hypot(A.ax, A.ay);
    draw(g, {
      w: w, h: h,
      spanM: asp * w * M_PER_ARCSEC,           // dec is lat: the same identity the cards use
      sample: function (x, y) {
        var dx = x - A.x0, dy = y - A.y0;
        var xi = (dx * A.by - dy * A.bx) / det, eta = (A.ax * dy - A.ay * dx) / det;
        if (Math.hypot(xi, eta) >= 1) return null;          // off the sphere
        var s = F.fromTangent(A.ra0, A.dec0, xi, eta);
        return [s[1], s[0] > 180 ? s[0] - 360 : s[0]];
      },
      project: function (lat, lon) {
        var t = T(lat, lon);
        return t ? [A.x0 + t[0] * A.ax + t[1] * A.bx, A.y0 + t[0] * A.ay + t[1] * A.by] : null;
      },
      // The tangent plane has no seam, so one copy; ringCopies still fills in
      // the longitude of a corner that sits on a pole.
      copies: function (line) { return M.ringCopies(line, A.ra0 > 180 ? A.ra0 - 360 : A.ra0, null, null); },
      pal: M.PALETTE.night
    });
  }
  function scheduleSky() {
    if (skyPending || !skyOn) return;
    skyPending = true;
    global.requestAnimationFrame(drawSky);
  }
  function clearSky() {
    if (skyCv && skyCv.parentNode) skyCv.parentNode.removeChild(skyCv);
  }

  // ── switch ────────────────────────────────────────────────────────────────
  //
  // (v0.2) The lattice is shown for REASONS, and stays while any holds:
  //   'sky'      Sky mode (geosonify-sky-flip.js), through setEnabled()
  //   'starred'  a HEALPix card is the starred card (card-renderer.js)
  //   'user'     (v0.4) the HEALPix grid box on the Map imagery card, so the
  //              grid can be laid over any Earth map or imagery (index.html)
  // Each switch only answers for itself, so un-starring a HEALPix card cannot
  // take the lattice away from Sky mode, and leaving Sky mode cannot take it
  // away from a starred HEALPix card. setEnabled / isEnabled keep meaning
  // exactly what they did for sky-flip: Sky mode's own switch.
  //
  // Opacity is not a reason: a lattice at opacity 0 is still "showing" (the
  // reasons hold), only invisible, so turning it back up needs nothing else.

  var reasons = {};
  var shown = false;
  var mapWait = null;

  function anyReason() {
    for (var k in reasons) if (reasons[k]) return true;
    return false;
  }

  function apply() {
    var on = anyReason() && available();
    shown = on;
    var map = global.__geosonifyMap, L = global.L, sv = SV();
    // Ground
    if (on && map && L) {
      if (!earthLayer) earthLayer = makeEarthLayer();
      if (earthMap !== map || !map.hasLayer(earthLayer)) { earthLayer.addTo(map); earthMap = map; }
    } else if (earthLayer && earthMap) {
      try { earthMap.removeLayer(earthLayer); } catch (e) {}
      earthMap = null;
    }
    // The map is made by the page's own start-up, which can finish after a
    // saved starred card asks for the lattice. Wait for it, briefly.
    if (on && !map && !mapWait) {
      var tries = 0;
      mapWait = setInterval(function () {
        if (global.__geosonifyMap || ++tries > 120 || !anyReason()) {
          clearInterval(mapWait); mapWait = null;
          if (global.__geosonifyMap && anyReason()) apply();
        }
      }, 250);
    }
    // Sky
    skyOn = on;
    if (on && sv && sv.on && !unsubs.length) {
      ['view', 'renderer', 'open'].forEach(function (evt) { unsubs.push(sv.on(evt, scheduleSky)); });
      unsubs.push(sv.on('close', clearSky));
    }
    if (!on) {
      unsubs.forEach(function (u) { try { u(); } catch (e) {} });
      unsubs = [];
      clearSky();
    } else {
      scheduleSky();
    }
    notify();
    return shown;
  }

  function setReason(key, on) {
    key = String(key || '');
    if (!key) return shown;
    on = !!on;
    if (!!reasons[key] === on) return shown;      // nothing changed: no redraw
    if (on) reasons[key] = true; else delete reasons[key];
    return apply();
  }

  // Sky mode's switch (unchanged meaning for geosonify-sky-flip.js).
  function setEnabled(on) {
    on = !!on;
    if (on && !available()) return false;
    setReason('sky', on);
    return !!reasons.sky;
  }

  // The ground palette follows the imagery: redraw after a basemap change.
  function refresh() {
    if (!shown) return;
    if (earthLayer && earthLayer._render) earthLayer._render();
    scheduleSky();
  }

  var API = {
    VERSION: VERSION,
    _skyAffine: function (r) { return skyAffine(r); },     // for tests
    isAvailable: available,
    setEnabled: setEnabled,
    isEnabled: function () { return !!reasons.sky; },
    setReason: setReason,
    isShowing: function () { return shown; },
    reasons: function () { return Object.keys(reasons); },
    refresh: refresh,
    // v0.3: 0 (hidden) .. 1 (as drawn); rounded to hundredths. Turning it up
    // from 0 redraws the sky (a hidden sky canvas is not kept drawn).
    setOpacity: function (x) {
      var was = opacity, now = setOpacity(x);
      if (!(was > 0) && now > 0) refresh();
      return now;
    },
    getOpacity: function () { return opacity; },
    // fn({ showing, opacity }) on every change; returns an unsubscribe.
    onChange: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    },
    PANE: PANE,
    _draw: draw,
    MAX_ORDER: MAX_ORDER
  };
  global.GeosonifyHealpixLattice = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
