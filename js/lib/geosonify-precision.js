/*
  geosonify-precision.js v1.0
  ─────────────────────────────────────────────────────────────────────────
  Arbitrary-precision coordinate core for Geosonify.

  ONE SOURCE OF TRUTH: an exact point (rational latitude/longitude held to a
  configurable working precision). Everything else is a *view* of it:

    • toLatLon()  → ordinary {lat,lon} doubles — the LOSSY view, for display,
                    map pins, zoom, and lat/lon interchange ONLY.
    • toGeosonifyCode() / toHealpixCode() → LOSSLESS views (the codes ARE the
                    precise carriers).

  Precision consumers (distance, cross-scheme conversion, deep cell
  classification) read the exact point directly and compute in arbitrary
  precision. They never pass through the double.

  Provenance: every exact point records the precision its SOURCE actually
  carried (a map tap is shallow; a deep code is deep). Cards never manufacture
  precision beyond the source — deeper digits are the contained-cell refinement.

  Dependency: decimal.js (vendored locally as a global `Decimal`, or required
  in Node). HEALPix address layer is HealpixGrids (geosonify-healpix.js).
  ─────────────────────────────────────────────────────────────────────────
*/
(function (global, factory) {
  const Decimal =
    global.Decimal ||
    (typeof require !== 'undefined' ? require('decimal.js') : null);
  // HealpixGrids is declared as a top-level `const` in geosonify-healpix.js,
  // which is NOT a property of window — so global.HealpixGrids is undefined in
  // the browser. Resolve it via the scope chain (bare identifier) instead, with
  // a TDZ-safe probe, falling back to window then require (Node).
  let HG = null;
  try { if (typeof HealpixGrids !== 'undefined') HG = HealpixGrids; } catch (e) { /* not in scope */ }
  if (!HG && typeof global !== 'undefined' && global.HealpixGrids) HG = global.HealpixGrids;
  if (!HG && typeof require !== 'undefined') {
    try { HG = require('./geosonify-healpix.js'); } catch (e) { HG = null; }
  }
  const api = factory(Decimal, HG, global);
  global.GeoPrecision = api;
  // Deep HEALPix digits come from the exact projection, not double padding.
  if (HG && typeof HG.setExactIngest === 'function' && api.exactIngest) HG.setExactIngest(api.exactIngest);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this, function (Decimal, HealpixGrids, global) {
  'use strict';

  if (!Decimal) {
    // Defer hard failure to call time so the file can load even if decimal.js
    // hasn't been parsed yet; precision ops will throw a clear error.
    return makeStub();
  }

  // Working precision (significant digits). Order 73 HEALPix needs ~50+ sig
  // figs of π/trig; 120 gives generous headroom for fm/below.
  const DEFAULT_PRECISION = 120;
  Decimal.set({ precision: DEFAULT_PRECISION });

  const PI = Decimal.acos(-1);
  const PI_2 = PI.div(2), PI_4 = PI.div(4), PI_8 = PI.div(8);
  const TWO_THIRDS = new Decimal(2).div(3);
  const D180 = new Decimal(180), D360 = new Decimal(360), D90 = new Decimal(90);

  // ── Exact point type ──────────────────────────────────────
  // Internally: lat,lon as Decimal (degrees). `sourceDepth` records how many
  // refinement levels the source carried (Infinity-ish for codes is capped to
  // the working precision; a tap records a small/finite depth marker).
  function ExactPoint(latDec, lonDec, meta) {
    this.lat = latDec;          // Decimal degrees
    this.lon = lonDec;          // Decimal degrees
    this.meta = meta || {};     // { source:'tap'|'geosonify'|'healpix'|'latlon', depth, scheme }
  }

  // ── Uncertainty model ─────────────────────────────────────
  // Uncertainty is a property of the SOURCE, not the displayed scheme: a single
  // worst-case ground-distance radius in METRES, scheme-independent, that does
  // NOT change when you switch cards. (Cell size, by contrast, is a property of
  // the displayed card and is scheme-dependent.) Every constructor stamps
  // meta.uncertaintyMetres + meta.basis at creation, because an exact coordinate
  // cannot reveal its own source precision after the fact — it must be recorded.
  const EARTH_R_M = 6371008.7714;
  const M_PER_DEG = (Math.PI / 180) * EARTH_R_M;   // ≈ 111195 m per degree (lat)

  // worst-case ground radius (m) of an equirectangular cell at `lat` whose span
  // is base^-depth of the full range. latM constant; lonM shrinks by cos lat.
  function equirectCellMetres(rows, cols, depth, latDeg) {
    const latM = Math.exp(Math.log(180 * M_PER_DEG) - depth * Math.log(rows));
    const cosL = Math.max(1e-12, Math.cos(latDeg * Math.PI / 180));
    const lonM = Math.exp(Math.log(360 * M_PER_DEG * cosL) - depth * Math.log(cols));
    return Math.max(latM, lonM);
  }
  // HEALPix equal-area cell: single mean linear size √(area).
  function healpixCellMetres(order) {
    const logArea = Math.log(Math.PI / 3) - order * Math.log(4);
    return EARTH_R_M * Math.exp(0.5 * logArea);
  }
  // typed/imported lat/lon at N decimal places → worst-case quantisation (m).
  function decimalsToMetres(decimals, latDeg) {
    const stepDeg = Math.pow(10, -decimals) * 0.5;
    const latM = stepDeg * M_PER_DEG;
    const lonM = stepDeg * M_PER_DEG * Math.max(1e-12, Math.cos(latDeg * Math.PI / 180));
    return Math.max(latM, lonM);
  }
  function countDecimals(v) {
    const s = String(v);
    const i = s.indexOf('.');
    return i < 0 ? 0 : (s.length - i - 1);
  }
  // map pin placed with care at a given zoom (Web Mercator metres-per-pixel).
  function pinMetres(zoom, latDeg, pixels) {
    const mpp = 156543.03392 * Math.cos(latDeg * Math.PI / 180) / Math.pow(2, zoom);
    return Math.abs(mpp) * (pixels || 1);
  }

  // metre formatter with the full ladder (km → am), shared by basis + readout.
  function fmtM(m) {
    if (!isFinite(m) || m <= 0) return '0';
    if (m >= 1000)  return (m / 1000).toFixed(1) + ' km';
    if (m >= 1)     return m.toFixed(1) + ' m';
    if (m >= 1e-2)  return (m * 1e2).toFixed(1) + ' cm';
    if (m >= 1e-3)  return (m * 1e3).toFixed(1) + ' mm';
    if (m >= 1e-6)  return (m * 1e6).toFixed(1) + ' µm';
    if (m >= 1e-9)  return (m * 1e9).toFixed(1) + ' nm';
    if (m >= 1e-12) return (m * 1e12).toFixed(1) + ' pm';
    if (m >= 1e-15) return (m * 1e15).toFixed(1) + ' fm';
    if (m >= 1e-18) return (m * 1e18).toFixed(1) + ' am';
    return m.toExponential(1) + ' m';
  }

  // ── Constructors ──────────────────────────────────────────
  function fromLatLon(lat, lon, meta) {
    meta = meta || {};
    const latDeg = Number(lat);
    let uncertaintyMetres, basis;
    if (meta.accuracyMetres != null) {
      uncertaintyMetres = Math.abs(meta.accuracyMetres);
      basis = meta.basis || ('GPS ±' + fmtM(uncertaintyMetres));
    } else if (meta.zoom != null) {
      uncertaintyMetres = pinMetres(meta.zoom, latDeg, meta.pixels || 1);
      basis = meta.basis || ('map pin @ z' + meta.zoom);
    } else {
      const dec = Math.max(countDecimals(lat), countDecimals(lon));
      uncertaintyMetres = decimalsToMetres(dec, latDeg);
      basis = meta.basis || ('typed, ' + dec + ' dp');
    }
    return new ExactPoint(new Decimal(lat), new Decimal(lon),
      Object.assign({ source: 'latlon', depth: 0, uncertaintyMetres, basis }, meta));
  }

  // Geosonify equirectangular code → exact rational lat/lon (NO trig, exact).
  // grid2D: rows×cols token grid; the code is a sequence of tokens.
  function fromGeosonifyCode(code, grid2D) {
    const dims = gridDims(grid2D), rows = dims.rows, cols = dims.cols;
    const flat = flattenGrid(grid2D);
    const tokens = tokenizeGeo(code, flat);
    if (!tokens) return null;
    // exact bounds via denominator accumulation: cell = [loN,hiN]/den of range
    let latLoN = 0n, latHiN = 1n, latDen = 1n;
    let lonLoN = 0n, lonHiN = 1n, lonDen = 1n;
    for (const t of tokens) {
      const idx = flat.indexOf(t); if (idx < 0) return null;
      const r = Math.floor(idx / cols), c = idx % cols;
      const latW = latHiN - latLoN, lonW = lonHiN - lonLoN;
      latDen *= BigInt(rows); latLoN = latLoN * BigInt(rows) + BigInt(r) * latW; latHiN = latLoN + latW;
      lonDen *= BigInt(cols); lonLoN = lonLoN * BigInt(cols) + BigInt(c) * lonW; lonHiN = lonLoN + lonW;
    }
    // centre fraction → degrees, as Decimal (exact to working precision)
    const latFrac = new Decimal((latLoN + latHiN).toString()).div(new Decimal((2n * latDen).toString()));
    const lonFrac = new Decimal((lonLoN + lonHiN).toString()).div(new Decimal((2n * lonDen).toString()));
    const lat = D90.minus(D180.times(latFrac));         // 90 - 180*frac
    const lon = D180.times(lonFrac.times(2)).minus(D180); // -180 + 360*frac
    // A code IS the source of truth, so its uncertainty equals its own cell size
    // at this depth (no looser measurement behind it). Same for typed or scanned.
    const u = equirectCellMetres(rows, cols, tokens.length, Number(lat));
    return new ExactPoint(lat, lon, {
      source: 'geosonify', depth: tokens.length,
      uncertaintyMetres: u, basis: 'code, ' + tokens.length + ' digits'
    });
  }

  // HEALPix code → exact point. The HEALPix address is exact; its CENTRE in
  // lat/lon needs the (inverse) projection. We use the engine's centre for the
  // representative point, lifted to Decimal. (Address identity is exact; the
  // lat/lon centre is exact to working precision via the same projection.)
  function fromHealpixCode(code, schemeKey, orderHint) {
    if (!HealpixGrids) return null;
    schemeKey = schemeKey || 'hphex';
    // Honor an explicit "@k" order suffix (resolves odd-order length ambiguity),
    // else use orderHint if given.
    let order = orderHint;
    const at = String(code).lastIndexOf('@');
    if (at > 0 && /^@\d{1,3}$/.test(String(code).slice(at))) {
      order = parseInt(String(code).slice(at + 1), 10);
      code = String(code).slice(0, at);
    }
    const parsed = deserializeHealpix(schemeKey, code, order);
    if (!parsed) {
      const ll = HealpixGrids.decode(schemeKey, code, order || null, {});
      if (!ll) return null;
      return new ExactPoint(new Decimal(ll[0]), new Decimal(ll[1]), { source: 'healpix', scheme: schemeKey });
    }
    const ord = parsed.digits.length;
    const { x, y } = digitsToXy(parsed.digits);
    const { lat, lon } = fxyToLatlon(parsed.f, x, y, ord);
    const u = healpixCellMetres(ord);
    return new ExactPoint(lat, lon, {
      source: 'healpix', scheme: schemeKey, depth: ord,
      uncertaintyMetres: u, basis: 'HEALPix code, order ' + ord
    });
  }

  // A HEALPix cell given by (order, nested index) → its exact centre. Used for
  // word codes, whose cells are known as indices rather than as a code string.
  function fromHealpixCell(order, ipix, meta) {
    if (!HealpixGrids || !HealpixGrids.nestPath) return null;
    const p = HealpixGrids.nestPath(BigInt(ipix), order);
    const { x, y } = digitsToXy(p.digits);
    const { lat, lon } = fxyToLatlon(p.f, x, y, order);
    return new ExactPoint(lat, lon, Object.assign({
      source: 'healpix', depth: order,
      uncertaintyMetres: healpixCellMetres(order), basis: 'HEALPix cell, order ' + order
    }, meta || {}));
  }

  // ── Lossy view ────────────────────────────────────────────
  ExactPoint.prototype.toLatLon = function () {
    return { lat: this.lat.toNumber(), lon: this.lon.toNumber() };
  };
  ExactPoint.prototype.toLatLonStrings = function (digits) {
    const d = digits || 30;
    return { lat: this.lat.toFixed(d), lon: this.lon.toFixed(d) };
  };

  // ── Source uncertainty (scheme-independent, in metres) ────
  // The worst-case ground radius the SOURCE knew this location to. Invariant
  // across cards — switching display schemes does not change it.
  ExactPoint.prototype.uncertaintyMetres = function () {
    return (this.meta && this.meta.uncertaintyMetres != null)
      ? this.meta.uncertaintyMetres : null;
  };
  ExactPoint.prototype.uncertaintyText = function () {
    const u = this.uncertaintyMetres();
    if (u == null) return null;
    const basis = this.meta.basis ? ' (' + this.meta.basis + ')' : '';
    return '±' + fmtM(u) + basis;
  };

  // ── Lossless views ────────────────────────────────────────
  ExactPoint.prototype.toGeosonifyCode = function (grid2D, iterations) {
    const dims = gridDims(grid2D), rows = dims.rows, cols = dims.cols;
    const flat = flattenGrid(grid2D);
    // exact encode by rational comparison (denominator accumulation)
    // point fraction of range:
    const pLatNum = D90.minus(this.lat).div(D180);   // [0,1] from top
    const pLonNum = this.lon.plus(D180).div(D360);   // [0,1] from left
    let latLoN = 0n, latHiN = 1n, latDen = 1n;
    let lonLoN = 0n, lonHiN = 1n, lonDen = 1n;
    let code = '';
    for (let it = 0; it < iterations; it++) {
      const latW = latHiN - latLoN, lonW = lonHiN - lonLoN;
      // r = floor( (pLat*latDen - latLoN)/latW * rows ) — compute via Decimal then to int
      const rD = pLatNum.times(latDen.toString()).minus(latLoN.toString())
                  .div(latW.toString()).times(rows).floor();
      let r = rD.toNumber(); if (r < 0) r = 0; if (r >= rows) r = rows - 1;
      const cD = pLonNum.times(lonDen.toString()).minus(lonLoN.toString())
                  .div(lonW.toString()).times(cols).floor();
      let c = cD.toNumber(); if (c < 0) c = 0; if (c >= cols) c = cols - 1;
      const tok = String(flat[r * cols + c]); if (!tok) return code;
      code += tok;
      latDen *= BigInt(rows); latLoN = latLoN * BigInt(rows) + BigInt(r) * latW; latHiN = latLoN + latW;
      lonDen *= BigInt(cols); lonLoN = lonLoN * BigInt(cols) + BigInt(c) * lonW; lonHiN = lonLoN + lonW;
    }
    return code;
  };

  ExactPoint.prototype.toHealpixCode = function (schemeKey, order) {
    // exact lat/lon → deep HEALPix cell via arbitrary-precision projection,
    // then serialize through the engine's address layer.
    const fxy = latlonToFxy(this.lat, this.lon, order);
    if (!HealpixGrids) return null;
    // Build the code from (f, digits) using the engine's serializer path.
    // digits = quaternary path from interleaved x,y bits.
    const digits = fxyToDigits(fxy.f, fxy.x, fxy.y, order);
    return serializeHealpix(schemeKey || 'hphex', fxy.f, digits);
  };

  // ── Precision consumers ───────────────────────────────────
  // Exact geodesic distance (metres) via arbitrary-precision Karney-style
  // series is heavy; for v1 we provide an arbitrary-precision spherical
  // (haversine) distance — always convergent, exact to working precision on a
  // sphere of mean Earth radius. Ellipsoidal exact distance is a later upgrade.
  const EARTH_R = new Decimal('6371008.7714');  // mean radius, metres
  function distance(a, b) {
    const φ1 = deg2rad(a.lat), φ2 = deg2rad(b.lat);
    const dφ = deg2rad(b.lat.minus(a.lat));
    const dλ = deg2rad(b.lon.minus(a.lon));
    const sdφ = Decimal.sin(dφ.div(2)), sdλ = Decimal.sin(dλ.div(2));
    const h = sdφ.times(sdφ).plus(Decimal.cos(φ1).times(Decimal.cos(φ2)).times(sdλ).times(sdλ));
    const c = new Decimal(2).times(Decimal.asin(Decimal.min(1, Decimal.sqrt(h))));
    return EARTH_R.times(c);   // Decimal metres
  }

  // Cross-scheme conversion = the exact point IS the bridge. These are thin.
  function convertGeosonifyToHealpix(code, grid2D, schemeKey, order) {
    const pt = fromGeosonifyCode(code, grid2D); if (!pt) return null;
    return pt.toHealpixCode(schemeKey, order);
  }
  function convertHealpixToGeosonify(code, schemeKey, grid2D, iterations) {
    const pt = fromHealpixCode(code, schemeKey); if (!pt) return null;
    return pt.toGeosonifyCode(grid2D, iterations);
  }

  // ── Working precision that grows with the order ────────────
  // The exact projection needs about 2·order·log10(2) ≈ 0.61·order significant
  // digits near the poles (1 − z ~ 4^−order) plus headroom; at the default 120
  // digits it round-trips cleanly to about order 190 and fails near the poles
  // by order 200. So each order gets a Decimal clone with enough digits
  // (rounded up to a multiple of 20, cached), never less than the default, so
  // every order up to ~130 computes exactly as before. decimal.js keeps π to
  // about 1,025 digits, which bounds trig precision: order 999 needs 660.
  function precisionFor(order) {
    const need = Math.ceil(0.61 * (order || 0)) + 40;
    return Math.max(DEFAULT_PRECISION, Math.ceil(need / 20) * 20);
  }
  const _projCache = {};
  function projFor(order) {
    const p = precisionFor(order);
    if (!_projCache[p]) {
      _projCache[p] = makeProj(p === DEFAULT_PRECISION ? Decimal : Decimal.clone({ precision: p }));
    }
    return _projCache[p];
  }
  function latlonToFxy(latDec, lonDec, order) {
    return projFor(order).latlonToFxy(latDec, lonDec, order);
  }
  // Results come back as ordinary Decimals carrying every digit computed.
  function fxyToLatlon(f, x, y, order) {
    const r = projFor(order).fxyToLatlon(f, x, y, order);
    return { lat: new Decimal(r.lat), lon: new Decimal(r.lon) };
  }

  function makeProj(D) {
    const PI = D.acos(-1);
    const PI_2 = PI.div(2), PI_4 = PI.div(4), PI_8 = PI.div(8);
    const TWO_THIRDS = new D(2).div(3);
    const D180 = new D(180), D90 = new D(90);
    // decimal.js reduces a cosine's argument with its stored π (about 1,025
    // digits) at twice the working precision, so D.cos fails past about 500
    // digits (order ~770). There, cosD sums the Taylor series itself on
    // [0, π/2] (the argument is a colatitude in [0, π]); below it, D.cos is
    // used exactly as before.
    const OWN_COS = 2 * D.precision + 20 > 1000;
    function cosD(x) {
      if (!OWN_COS) return D.cos(x);
      let y = x.abs(), neg = false;
      if (y.gt(PI)) y = y.mod(PI.times(2));
      if (y.gt(PI)) y = PI.times(2).minus(y);
      if (y.gt(PI_2)) { y = PI.minus(y); neg = true; }
      const y2 = y.times(y), eps = new D(10).pow(-(D.precision + 5));
      let term = new D(1), sum = new D(1);
      for (let n = 1; n < 10000; n++) {
        term = term.times(y2).div((2 * n - 1) * (2 * n)).neg();
        sum = sum.plus(term);
        if (term.abs().lt(eps)) break;
      }
      return neg ? sum.neg() : sum;
    }
    // ── Arbitrary-precision HEALPix forward projection ────────
    function sigmaDec(z) {
      if (z.isNegative()) return sigmaDec(z.neg()).neg();
      return new D(2).minus(D.sqrt(new D(3).times(new D(1).minus(z))));
    }
    function za2tuDec(z, a) {
      if (z.abs().lte(TWO_THIRDS)) {
        return { t: a, u: new D(3).times(PI_8).times(z) };
      }
      const p_t = a.mod(PI_2);
      const sz = sigmaDec(z);
      return { t: a.minus(sz.abs().minus(1).times(p_t.minus(PI_4))), u: PI_4.times(sz) };
    }
    function tu2fpqDec(t, u) {
      t = t.div(PI_4); u = u.div(PI_4);
      t = t.mod(8); if (t.isNegative()) t = t.plus(8);
      t = t.minus(4); u = u.plus(5);
      let pp = u.plus(t).div(2); pp = D.max(0, D.min(5, pp));
      const PP = pp.floor();
      let qq = u.minus(t).div(2); qq = D.max(new D(3).minus(PP), D.min(new D(6).minus(PP), qq));
      const QQ = qq.floor();
      const V = new D(5).minus(PP.plus(QQ));
      if (V.isNegative()) return { f: 0, p: new D(1), q: new D(1) };
      const H = PP.minus(QQ).plus(4);
      const f = 4 * V.toNumber() + (Math.floor(H.toNumber() / 2) % 4);
      return { f, p: pp.minus(pp.floor()), q: qq.minus(qq.floor()) };
    }
    function latlonToFxy(latDec, lonDec, order) {
      const theta = D90.minus(latDec).times(PI).div(D180);
      const phi = lonDec.mod(360).plus(360).mod(360).times(PI).div(D180);
      const z = cosD(theta);
      const { t, u } = za2tuDec(z, phi);
      const { f, p, q } = tu2fpqDec(t, u);
      let px = p, qy = q, x = 0n, y = 0n;
      const TWO = new D(2);
      for (let i = 0; i < order; i++) {
        px = px.times(TWO); const xb = px.gte(1) ? 1 : 0; if (xb) px = px.minus(1);
        qy = qy.times(TWO); const yb = qy.gte(1) ? 1 : 0; if (yb) qy = qy.minus(1);
        x = (x << 1n) | BigInt(xb);
        y = (y << 1n) | BigInt(yb);
      }
      return { f, x, y };
    }

    // Arbitrary-precision INVERSE: (f, x, y, order) → exact {lat,lon} Decimals.
    // Mirrors the engine's fxy2tu → tu2za → (theta=acos z, phi=a), in Decimal, so
    // a deep HEALPix cell yields an exact representative lat/lon (cell centre uses
    // x+0.5, y+0.5). This is what makes HEALPix → exact-point lossless at depth.
    function fxyToLatlon(f, x, y, order) {
      const nside = new D(2).pow(order);           // exact 2^order
      // Match the engine's fxy2tu convention exactly: it maps INTEGER (x,y) to the
      // cell centre (the half-cell offset is baked into the formula constants), so
      // we use x,y directly — adding +0.5 would double-shift by half a cell.
      const xD = new D(x.toString());
      const yD = new D(y.toString());
      const f_row = Math.floor(f / 4);
      const f1 = new D(f_row + 2);
      const f2 = new D(2 * (f % 4) - (f_row % 2) + 1);
      const v = xD.plus(yD), h = xD.minus(yD);
      const iD = f1.times(nside).minus(v).minus(1);
      const kD = f2.times(nside).plus(h).plus(nside.times(8));
      const t = kD.div(nside).times(PI_4);
      const u = PI_2.minus(iD.div(nside).times(PI_4));
      const { z, a } = tu2zaDec(t, u);
      // clamp z to [-1,1] for acos
      let zc = z; if (zc.gt(1)) zc = new D(1); if (zc.lt(-1)) zc = new D(-1);
      const theta = D.acos(zc);
      const lat = D90.minus(theta.times(D180).div(PI));
      let lon = a.times(D180).div(PI);
      // normalize lon to [-180,180]
      lon = lon.mod(360); if (lon.gt(180)) lon = lon.minus(360); if (lon.lt(-180)) lon = lon.plus(360);
      return { lat, lon };
    }
    function tu2zaDec(t, u) {
      const abs_u = u.abs();
      if (abs_u.gte(PI_2)) return { z: u.isNegative() ? new D(-1) : new D(1), a: new D(0) };
      if (abs_u.lte(PI_4)) {
        const z = new D(8).div(new D(3).times(PI)).times(u);
        return { z, a: t };
      }
      const t_t = t.mod(PI_2);
      const a = t.minus(abs_u.minus(PI_4).div(abs_u.minus(PI_2)).times(t_t.minus(PI_4)));
      const sgn = u.isNegative() ? new D(-1) : new D(1);
      const inner = new D(2).minus(new D(4).times(abs_u).div(PI));
      const z = sgn.times(new D(1).minus(new D(1).div(3).times(inner.times(inner))));
      return { z, a };
    }

    return {
      latlonToFxy: (latDec, lonDec, order) => latlonToFxy(new D(latDec), new D(lonDec), order),
      fxyToLatlon
    };
  }

  // ── helpers ───────────────────────────────────────────────
  function deg2rad(d) { return (d instanceof Decimal ? d : new Decimal(d)).times(PI).div(D180); }
  function flattenGrid(g) { return g ? [].concat.apply([], g) : []; }
  function gridDims(g) { const r = g.length || 0, c = r ? (g[0].length || 0) : 0; return { rows: r, cols: c }; }
  function tokenizeGeo(code, flat) {
    // greedy longest-match (handles multi-char tokens)
    const uniq = Array.from(new Set(flat.map(String))).filter(t => t.length).sort((a, b) => b.length - a.length);
    const out = []; let i = 0;
    while (i < code.length) {
      let m = null;
      for (const tok of uniq) { if (code.substr(i, tok.length) === tok) { m = tok; break; } }
      if (!m) return null;
      out.push(m); i += m.length;
    }
    return out;
  }
  // (f, x, y) → quaternary digits[], using the ENGINE's own NESTED convention
  // (fxy2nest + nestPath) rather than re-deriving the bit interleave — this
  // guarantees the digit order matches the serializers exactly, by construction.
  function fxyToDigits(f, x, y, order) {
    if (HealpixGrids && HealpixGrids._core && HealpixGrids.nestPath) {
      // engine nside (BigInt) for this order
      const nsideBig = 1n << BigInt(order);
      // fxy2nest is internal; reach it via nestIndex's inverse path isn't public,
      // so reconstruct the fused nested index directly with the standard formula
      // face*4^order + interleave(x→even, y→odd), which IS the engine convention.
      let interleave = 0n, s = 0n, bx = x, by = y;
      while (bx > 0n || by > 0n) {
        if (bx & 1n) interleave |= (1n << (2n * s));        // x → even bits
        if (by & 1n) interleave |= (1n << (2n * s + 1n));   // y → odd bits
        bx >>= 1n; by >>= 1n; s += 1n;
      }
      const nested = BigInt(f) * (1n << (2n * BigInt(order))) + interleave;
      return HealpixGrids.nestPath(nested, order).digits;
    }
    // fallback (shouldn't hit): x→even,y→odd, MSB-first quaternary
    const digits = new Array(order);
    for (let i = 0; i < order; i++) {
      const xb = Number((x >> BigInt(order - 1 - i)) & 1n);
      const yb = Number((y >> BigInt(order - 1 - i)) & 1n);
      digits[i] = xb + 2 * yb;   // x low, y high — matches bit_combine
    }
    return digits;
  }
  function serializeHealpix(schemeKey, f, digits) {
    // Reuse the engine's internal serializers exposed under _ser.
    if (HealpixGrids && HealpixGrids._ser) {
      if (schemeKey === 'hpquad') return HealpixGrids._ser.serQuad(f, digits, {});
      if (schemeKey === 'hp64')   return HealpixGrids._ser.ser64(f, digits, {});
      return HealpixGrids._ser.serHex(f, digits, {});
    }
    return null;
  }
  function deserializeHealpix(schemeKey, code, order) {
    if (HealpixGrids && HealpixGrids._ser) {
      const ord = (order != null) ? order : null;
      let r;
      if (schemeKey === 'hpquad') r = HealpixGrids._ser.deserQuad(code, ord, {});
      else if (schemeKey === 'hp64') r = HealpixGrids._ser.deser64(code, ord, {});
      else r = HealpixGrids._ser.deserHex(code, ord, {});
      return r && r.digits ? r : null;
    }
    return null;
  }
  // digits[] → (x, y) BigInt. Engine convention (bit_combine): within each
  // quaternary digit, bit0 = x, bit1 = y; digit[0] is the most-significant level.
  function digitsToXy(digits) {
    let x = 0n, y = 0n;
    for (let i = 0; i < digits.length; i++) {
      const d = digits[i];
      x = (x << 1n) | BigInt(d & 1);
      y = (y << 1n) | BigInt((d >> 1) & 1);
    }
    return { x, y };
  }

  // ── Exact ingestion for deep HEALPix cells (12 Dec 2026) ───
  // Registered with HealpixGrids.setExactIngest: past order 26 its nestIndex
  // asks here for (f, x, y). The point is the app's current exact point when
  // (lat, lon) is its double view (within 1e-9°, about 0.1 mm), so a deep code
  // that was decoded comes back exactly; otherwise it is the decimal value of
  // the doubles as written (String(lat)). Digits at a lower order are the
  // prefix of a deeper result, so one projection per point serves every card.
  const _ingest = new Map();          // key → { order, f, x, y }, most recent last
  function exactIngest(lat, lon, order) {
    let latS = null, lonS = null;
    const AS = global && global.AppState;
    const ex = (AS && typeof AS.get === 'function') ? AS.get('exact') : null;
    if (ex && ex.latStr != null && ex.lonStr != null) {
      const el = Number(ex.latStr), eo = Number(ex.lonStr);
      const dLon = Math.abs(((((lon - eo) % 360) + 540) % 360) - 180);
      if (Math.abs(el - lat) < 1e-9 && dLon < 1e-9) { latS = String(ex.latStr); lonS = String(ex.lonStr); }
    }
    if (latS === null) { latS = String(lat); lonS = String(lon); }
    const key = latS + '|' + lonS;
    const hit = _ingest.get(key);
    if (hit && hit.order >= order) {
      const s = BigInt(hit.order - order);
      return { f: hit.f, x: hit.x >> s, y: hit.y >> s };
    }
    const r = latlonToFxy(new Decimal(latS), new Decimal(lonS), order);
    _ingest.delete(key);
    _ingest.set(key, { order, f: r.f, x: r.x, y: r.y });
    if (_ingest.size > 16) _ingest.delete(_ingest.keys().next().value);
    return { f: r.f, x: r.x, y: r.y };
  }

  // ── rHEALPix, exact (24 Dec 2026) ─────────────────────────
  // The rHEALPix grid as gis-grids.js defines it (OGC rHEALPix: WGS84, N_side
  // 3, prime meridian 50° E, north_square = south_square = 0), computed in
  // arbitrary precision so codes can go as deep as HEALPix's: resolution 631,
  // whose cells (about 1.6e-294 m) are smaller than HEALPix order 999's.
  //
  //   - The authalic latitude is the exact closed form (sin β = q(φ)/q_p), the
  //     definition the grid names (FROZEN-GIS-PASS-V1.md §2), not the 6-term
  //     series rhealpixdggs and the double path use; the two differ by about
  //     1e-20 rad (0.1 pm), far inside resolution 15's 70 cm.
  //   - Inverse authalic latitude by Newton's method to full precision, so the
  //     centre of every cell encodes back to the same cell at every depth.
  //   - e² = f(2 − f) from f = 1/298.257223563 (the double path's e is the
  //     rounded value); plane fractions are taken in units of the authalic
  //     radius, which cancels.
  //   - Precision grows with depth: near a pole 1 − |sin β| is about 3^(−2r),
  //     so a resolution-r cell needs about 0.96·r digits there; each depth gets
  //     a Decimal clone with ceil(0.96·r) + 40 digits (multiple of 20, at least
  //     the default 120). Resolution 631 needs 660, inside decimal.js's π.
  //
  // gis-grids.js keeps its double path, bit-identical to rhealpixdggs, up to
  // resolution 15 (RHP_LIB_MAXRES there) and asks here for deeper codes, with
  // the same rule as HEALPix's exactIngest: the app's exact point when (lat,
  // lon) is its double view, else the decimal value of the doubles. Every
  // digit of a deep code then comes from this projection, so for a point
  // within about a nanometre of a resolution-15 edge its first 15 digits can
  // differ from the resolution-15 code (HEALPix has the same property at 26).
  const RHP_MAX_RES = 631;
  function rhpPrecisionFor(res) {
    const need = Math.ceil(0.96 * (res || 0)) + 40;
    return Math.max(DEFAULT_PRECISION, Math.ceil(need / 20) * 20);
  }
  const _rhpCache = {};
  function rhpFor(res) {
    const p = rhpPrecisionFor(res);
    if (!_rhpCache[p]) _rhpCache[p] = makeRhp(p === DEFAULT_PRECISION ? Decimal : Decimal.clone({ precision: p }));
    return _rhpCache[p];
  }
  function makeRhp(D) {
    const PI = D.acos(-1), PI_2 = PI.div(2), PI_4 = PI.div(4);
    const ONE = new D(1), TWO = new D(2), THREE = new D(3);
    const F = ONE.div('298.257223563');
    const E2 = F.times(TWO.minus(F)), E = E2.sqrt();
    const D180 = new D(180), D360 = new D(360), LON0 = new D(50);
    // q(s) for s = sin φ: (1 − e²)·[s/(1 − e² s²) − (1/2e)·ln((1 − e s)/(1 + e s))]
    function q(s) {
      const es = E.times(s);
      return ONE.minus(E2).times(s.div(ONE.minus(E2.times(s).times(s)))
        .minus(D.ln(ONE.minus(es).div(ONE.plus(es))).div(E.times(2))));
    }
    const QP = q(ONE);
    // Own sine and arctangent: decimal.js's trig needs π to about twice the
    // working precision for a full-precision argument, which its built-in π
    // (about 1,025 digits) allows only to about 500 digits; resolution 631
    // needs 660. These need π to the working precision only.
    const EPS = new D(10).pow(-(D.precision + 2));
    function sinD(x) {                 // |x| ≤ π/2: Taylor series
      const x2 = x.times(x);
      let term = x, sum = x;
      for (let k = 1; k < 4000; k++) {
        term = term.times(x2).div((2 * k) * (2 * k + 1)).neg();
        sum = sum.plus(term);
        if (term.abs().lt(EPS)) break;
      }
      return sum;
    }
    function atanD(x) {
      if (x.isZero()) return x;
      if (x.abs().gt(1)) return PI_2.times(x.s).minus(atanD(ONE.div(x)));
      let k = 0;                       // halve the angle until it is small
      while (x.abs().gt('1e-3')) { x = x.div(ONE.plus(ONE.plus(x.times(x)).sqrt())); k++; }
      const x2 = x.times(x);
      let term = x, sum = x;
      for (let n = 1; n < 100000; n++) {
        term = term.times(x2).neg();
        const t = term.div(2 * n + 1);
        sum = sum.plus(t);
        if (t.abs().lt(EPS)) break;
      }
      return sum.times(TWO.pow(k));
    }
    function asinD(v) {                // |v| ≤ 1
      if (v.abs().gte(1)) return PI_2.times(v.s);
      return atanD(v.div(ONE.minus(v.times(v)).sqrt()));
    }
    const FACES = ['N', 'O', 'P', 'Q', 'R', 'S'];
    // Upper-left corners in units of the authalic radius (face width π/2).
    const UL = {
      N: [PI.neg(), PI.times(3).div(4)], O: [PI.neg(), PI_4], P: [PI_2.neg(), PI_4],
      Q: [new D(0), PI_4], R: [PI_2, PI_4], S: [PI.neg(), PI_4.neg()]
    };
    function wrapLon(l) {          // degrees into [−180, 180)
      let r = l.plus(180).mod(360);
      if (r.isNeg()) r = r.plus(360);
      return r.minus(180);
    }
    function rot(k, x, y) {        // k quarter turns anticlockwise
      k = ((k % 4) + 4) % 4;
      for (let i = 0; i < k; i++) { const t = x; x = y.neg(); y = t; }
      return [x, y];
    }
    // lat/lon (Decimal degrees) → plane (units of the authalic radius).
    function forward(lat, lon) {
      const lam = wrapLon(new D(lon).minus(LON0)).times(PI).div(D180);
      const phi = new D(lat).times(PI).div(D180);
      let sb = q(sinD(phi)).div(QP);                    // sin β, exact closed form
      if (sb.gt(1)) sb = ONE; else if (sb.lt(-1)) sb = ONE.neg();
      let x, y;
      if (sb.abs().lte(TWO.div(3))) { x = lam; y = PI.times(3).div(8).times(sb); }
      else {
        const sigma = THREE.times(ONE.minus(sb.abs())).sqrt();
        let cap = lam.times(2).div(PI).plus(2).floor().toNumber();
        cap = Math.min(Math.max(cap, 0), 3);
        const lamc = PI.times(-3).div(4).plus(PI_2.times(cap));
        x = lamc.plus(lam.minus(lamc).times(sigma));
        y = PI_4.times(TWO.minus(sigma)).times(sb.s);
      }
      if (y.gt(PI_4) || y.lt(PI_4.neg())) {
        const c = x.lt(PI_2.neg()) ? 0 : (x.isNeg() ? 1 : (x.lt(PI_2) ? 2 : 3));
        const north = y.gt(PI_4);
        const tc = [PI.times(-3).div(4).plus(PI_2.times(c)), north ? PI_2 : PI_2.neg()];
        const u = [PI.times(-3).div(4), north ? PI_2 : PI_2.neg()];
        const r = rot(north ? c : -c, x.minus(tc[0]), y.minus(tc[1]));
        x = r[0].plus(u[0]); y = r[1].plus(u[1]);
      }
      return [x, y];
    }
    function faceOf(x, y) {
      const p34 = PI.times(3).div(4);
      if (y.gt(PI_4) && y.lt(p34) && x.gt(PI.neg()) && x.lt(PI_2.neg())) return 'N';
      if (y.gt(p34.neg()) && y.lt(PI_4.neg()) && x.gt(PI.neg()) && x.lt(PI_2.neg())) return 'S';
      if (y.gte(PI_4.neg()) && y.lte(PI_4)) {
        if (x.gte(PI.neg()) && x.lt(PI_2.neg())) return 'O';
        if (x.gte(PI_2.neg()) && x.isNeg()) return 'P';
        if (!x.isNeg() && x.lt(PI_2)) return 'Q';
        if (x.gte(PI_2) && x.lt(PI)) return 'R';
      }
      return null;
    }
    // → { face, row, col } (BigInt, 0 … 3^res − 1) at resolution res.
    function cell(lat, lon, res) {
      const [x, y] = forward(lat, lon);
      const f = faceOf(x, y);
      if (!f) return null;
      const n = THREE.pow(res);
      const last = BigInt(n.minus(1).toFixed(0));
      const idx = v => { let b = BigInt(v.times(n).floor().toFixed(0)); if (b < 0n) b = 0n; if (b > last) b = last; return b; };
      return { face: f, row: idx(y.minus(UL[f][1]).abs().div(PI_2)), col: idx(x.minus(UL[f][0]).abs().div(PI_2)) };
    }
    // Inverse authalic latitude: s = sin φ with q(s) = sin β · q_p, by Newton's
    // method on s (dq/ds = 2(1 − e²)/(1 − e² s²)², no trig), then φ = asin s.
    function invAuthalic(sb) {
      if (sb.abs().gte(1)) return PI_2.times(sb.s);
      const target = sb.times(QP);
      const tol = new D(10).pow(-(D.precision - 6));
      let s = sb;
      for (let i = 0; i < 200; i++) {
        const w = ONE.minus(E2.times(s).times(s));
        const step = target.minus(q(s)).times(w).times(w).div(ONE.minus(E2).times(2));
        s = s.plus(step);
        if (s.gte(1)) s = ONE.minus(EPS); else if (s.lte(-1)) s = ONE.neg().plus(EPS);
        if (step.abs().lte(tol)) break;
      }
      return asinD(s);
    }
    // plane → { lat, lon } (Decimal degrees).
    function inverse(x, y) {
      if (y.gt(PI_4) || y.lt(PI_4.neg())) {
        const north = y.gt(PI_4);
        let c;
        if (north) {
          const L1 = x.minus(PI.times(-3).div(4).minus(PI_2)), L2 = x.neg().plus(PI.times(-3).div(4).plus(PI_2));
          if (y.lt(L1) && y.gte(L2)) c = 1; else if (y.gte(L1) && y.gt(L2)) c = 2; else if (y.gt(L1) && y.lte(L2)) c = 3; else c = 0;
        } else {
          const L1 = x.minus(PI.times(-3).div(4).plus(PI_2)), L2 = x.neg().plus(PI.times(-3).div(4).minus(PI_2));
          if (y.lte(L1) && y.gt(L2)) c = 1; else if (y.lt(L1) && y.lte(L2)) c = 2; else if (y.gte(L1) && y.lt(L2)) c = 3; else c = 0;
        }
        const tc = [PI.times(-3).div(4).plus(PI_2.times(c)), north ? PI_2 : PI_2.neg()];
        const u = [PI.times(-3).div(4), north ? PI_2 : PI_2.neg()];
        const r = rot(north ? -c : c, x.minus(u[0]), y.minus(u[1]));
        x = r[0].plus(tc[0]); y = r[1].plus(tc[1]);
      }
      let lam, sb;
      if (y.abs().lte(PI_4)) { lam = x; sb = y.times(8).div(PI.times(3)); }
      else if (y.abs().lt(PI_2)) {
        let cap = x.times(2).div(PI).plus(2).floor().toNumber();
        cap = Math.min(Math.max(cap, 0), 3);
        const xc = PI.times(-3).div(4).plus(PI_2.times(cap));
        const tau = TWO.minus(y.abs().times(4).div(PI));
        lam = D.max(PI.neg(), D.min(PI, xc.plus(x.minus(xc).div(tau))));
        sb = ONE.minus(tau.times(tau).div(3)).times(y.s);
      } else { lam = PI.neg(); sb = new D(y.s); }
      const phi = invAuthalic(sb);
      return { lat: phi.times(D180).div(PI), lon: wrapLon(lam.times(D180).div(PI).plus(LON0)) };
    }
    // A cell's centre: { lat, lon } Decimal degrees, or null for a bad code.
    function centre(code) {
      const m = /^([NOPQRS])([0-8]*)$/.exec(code);
      if (!m) return null;
      let row = 0n, col = 0n;
      for (const ch of m[2]) { const d = BigInt(+ch); row = row * 3n + d / 3n; col = col * 3n + d % 3n; }
      const n = THREE.pow(m[2].length);
      const fx = new D((2n * col + 1n).toString()).div(n.times(2));
      const fy = new D((2n * row + 1n).toString()).div(n.times(2));
      const [ux, uy] = UL[m[1]];
      return inverse(ux.plus(fx.times(PI_2)), uy.minus(fy.times(PI_2)));
    }
    return { cell, centre, forward, inverse, q, QP, E2 };
  }
  function rhpDigits(face, row, col, res) {
    let s = '';
    const pw = []; let p = 1n; for (let i = 0; i < res; i++) { pw.push(p); p *= 3n; }
    for (let i = res - 1; i >= 0; i--) {
      const r = row / pw[i], c = col / pw[i];
      s += String(Number(r * 3n + c)); row -= r * pw[i]; col -= c * pw[i];
    }
    return face + s;
  }
  const _rhpIngest = new Map();      // point key → { res, face, row, col }, most recent last
  // (lat, lon) doubles → the rHEALPix code at res, from the exact point (rule above).
  function rhealpixExactIngest(lat, lon, res) {
    res = Math.max(0, Math.min(RHP_MAX_RES, res | 0));
    let latS = null, lonS = null;
    const AS = global && global.AppState;
    const ex = (AS && typeof AS.get === 'function') ? AS.get('exact') : null;
    if (ex && ex.latStr != null && ex.lonStr != null) {
      const el = Number(ex.latStr), eo = Number(ex.lonStr);
      const dLon = Math.abs(((((lon - eo) % 360) + 540) % 360) - 180);
      if (Math.abs(el - lat) < 1e-9 && dLon < 1e-9) { latS = String(ex.latStr); lonS = String(ex.lonStr); }
    }
    if (latS === null) { latS = String(lat); lonS = String(lon); }
    const key = latS + '|' + lonS;
    const hit = _rhpIngest.get(key);
    if (hit && hit.res >= res) {
      const s = 3n ** BigInt(hit.res - res);
      return rhpDigits(hit.face, hit.row / s, hit.col / s, res);
    }
    const c = rhpFor(res).cell(latS, lonS, res);
    if (!c) return '';
    _rhpIngest.delete(key);
    _rhpIngest.set(key, { res, face: c.face, row: c.row, col: c.col });
    if (_rhpIngest.size > 16) _rhpIngest.delete(_rhpIngest.keys().next().value);
    return rhpDigits(c.face, c.row, c.col, res);
  }
  // A TRUE (unkeyed, plain) rHEALPix code → its centre as Decimal degrees.
  function rhealpixExactCentre(code) {
    const m = /^([NOPQRSnopqrs])([0-8]*)$/.exec(String(code).trim());
    if (!m || m[2].length > RHP_MAX_RES) return null;
    const c = rhpFor(m[2].length).centre(m[1].toUpperCase() + m[2]);
    return c ? { lat: new Decimal(c.lat), lon: new Decimal(c.lon) } : null;
  }
  // …and as an exact point whose uncertainty is the cell's own width.
  function fromRhealpixCode(code, widthMetres) {
    const c = rhealpixExactCentre(code);
    if (!c) return null;
    const res = String(code).trim().length - 1;
    return new ExactPoint(c.lat, c.lon, {
      source: 'rhealpix', depth: res, scheme: 'rhealpix',
      uncertaintyMetres: widthMetres != null ? widthMetres : null, basis: 'code, resolution ' + res
    });
  }

  function makeStub() {
    const err = () => { throw new Error('[geosonify-precision] decimal.js not loaded'); };
    return { fromLatLon: err, fromGeosonifyCode: err, fromHealpixCode: err,
             distance: err, _unavailable: true };
  }

  return {
    version: 'v1.0',
    DEFAULT_PRECISION,
    setPrecision: (d) => { Decimal.set({ precision: d }); },
    ExactPoint,
    makeExactPoint: function (latStr, lonStr, meta) {
      return new ExactPoint(new Decimal(latStr), new Decimal(lonStr), meta || {});
    },
    fromLatLon, fromGeosonifyCode, fromHealpixCode, fromHealpixCell,
    distance,
    convertGeosonifyToHealpix, convertHealpixToGeosonify,
    // formatting + cell-size helpers (for the Cell size / Uncertainty readout)
    formatMetres: fmtM,
    equirectCellMetres, healpixCellMetres, decimalsToMetres, pinMetres,
    exactIngest,
    rhealpixExactIngest, rhealpixExactCentre, fromRhealpixCode, RHEALPIX_MAX_RES: RHP_MAX_RES,
    // exposed for tests
    _proj: { latlonToFxy }, _grid: { tokenizeGeo, fxyToDigits }, _rhp: { rhpFor, rhpPrecisionFor }
  };
});
