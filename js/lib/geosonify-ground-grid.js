/*
  geosonify-ground-grid.js  v0.6  — labelled grid cells for augmented reality
  (27 Dec 2026). Used by tools/ground-grid.html only; the app doesn't load it.

  WHAT IT DOES. Takes a place, a grid and a timeline of levels, and makes a USDZ
  file: the cells lying flat at true size, labelled, splitting and rejoining in
  a loop. An iPhone opens it in its own AR viewer, with no app or account.

  GRIDS. Every cell comes from the app's own code or tables:
    Alphanumeric, Base64   geosonify-grids-data.js
    other vocabulary cards packages/python/geosonify/.../cards.json, written
                           from the app's files by tools/make-card-tables.js
    HEALPix, HEALPix words geosonify-healpix.js, geosonify-hpwords.js
    H3, rHEALPix, Plus Code, Geohash, MGRS, UTM, NZTM2000, OS Grid Ref, MGA2020
                           gis-grids.js
  A cell is { k: key, ring: [[lat, lon], ...] (open), c: [lat, lon], s: shade }.
  A grid is { name, group, min, max, four, at(lat, lon, L), sub(cell, L),
  code(cell), tail(cell, dl), levelName(L), decode(text) }: sub() gives the
  cells of a finer level L inside a cell, in reading or code order; tail() is
  what the last dl levels added to the code.

  UTM, NZTM2000 and MGA2020 codes are rounded coordinates, so a cell is centred
  on its code and finer cells straddle its edges; H3's hexagons nest only
  roughly. Both are drawn as they are.

  CODES. Each step of the timeline shows plain codes (0), or codes with a grid
  passphrase (1), obfuscation (2) or both (3), for the grids that have them:
  modes lists them. disp(cell, mode) gives a stand-in cell that code(), words()
  and tail() read. The formats are the app's frozen ones: grid-passphrase v1
  (shuffle() below follows spec/FROZEN-FORMAT-SPEC.md section 1),
  GeoCodec.applyObfuscation, HealpixGrids._perm, HealpixWords.toDisplayed,
  GisPass and GisObf. A passphrase keeps the parent's code as the start of the
  child's, so the big label is still what the level adds. Obfuscation changes
  everything but the last symbol, so there the label is the whole code.

  METRES. East and north of the start cell's centre on the WGS84 ellipsoid,
  with the scale there. Good to about a millimetre across tens of metres.

  SEE-THROUGH PARTS. The file carries two pictures a level: levelN.png, the
  colours, solid; and levelNa.png, how opaque each point is, as grey. With both
  in one picture (v0.2) black labels vanished on the iPhone, as if its viewer
  took opacity from the red channel, where black is 0. Grey reads the same in
  every channel (28 Dec 2026).

  THE VIDEO. geosonify-ground-video.js films the same scene from above for video
  editors. It draws with inks(), which holds each cell's label as letters and not
  as a picture, so a zoom stays sharp. The layout is the AR file's. Its scene is
  larger: build() given film splits every cell the camera will see, not only the
  one under the pin, and each cell gives way to its own children.

  NOTHING. A step { none: true, secs } empties the scene: the cells sweep out as
  they do at any split, then the frame, neighbours and north arrow close up, and
  all of it returns the same way. Inside, it is a level above every other (NONE).

  ANY DEPTH. Doubles run out near a nanometre, so the video measures from the pin:
  anchored() keeps the pin's digits at every level, worked out exactly from its
  decimals, and names a cell by how many cells it lies from the pin's own. Its
  corners in metres from the pin are then exact at any size. For the Geosonify,
  music and BIP39 grids and HEALPix, down to the Planck length. The grids are laid
  out flat at the pin's own scale, so distances far away are only rough.

  FADING. The video's other style: instead of sweeping in, each level's cells fade in
  over the last, all together, as the view closes in. Nothing is built ahead for it;
  sc.cells(L, …) names whatever cells are in the frame. When the start level has few
  enough cells to show the whole world, it does (sc.world).

  THE SHAPE OF THE MAP. No flat map is right for both the world and a street. Near the pin
  cells have their true shape on the ground there. In latitude and longitude that alone
  would squeeze the world to cos(latitude) of its width, so seen wide the video uses the
  usual equirectangular map, a degree each way the same length, and eases between the two
  as the frame goes from 6,000 to 600 km wide (sc.bend, a plain stretch). HEALPix does the
  same with its own flat map, on which the 12 base cells are equal diamonds and neighbours
  run on from one to the next; there both shapes are equal in area.

  THE SCENE. Each level's cells are grouped into units that grow or shrink
  together. If a level would have more than MAX_ALL cells, only the cell under
  the pin splits, and the rest stay. scaleAt(keys, t) drives both the preview
  and the file, so they agree.
*/
(function (global) {
  'use strict';
  var VERSION = 'v0.6', D2R = Math.PI / 180;
  var MAX_ALL = 1600, MAX_ONE = 2100, FPS = 30, TINY = 0.0001, NONE = -1e6;

  // ── Private codes ────────────────────────────────────────────────────
  var PASS = '', memo = new Map(), shown = new Map();
  var TRIM = false;                     // H3 labels without the f's that fill them out
  function setTrim(t) { TRIM = !!t; }
  function setPass(p) { p = String(p || ''); if (p !== PASS) { PASS = p; shown.clear(); } }
  // Frozen grid-passphrase v1, on row by row lists. order[p] is the base index
  // now at place p. Kept for reuse: neighbouring cells share most of theirs.
  function shuffle(grid, pass, chain) {
    var n = grid.length * grid[0].length, key = n + '|' + chain + '|' + pass, order = memo.get(key);
    if (!order) {
      if (!pass) { order = []; for (var j = 0; j < n; j++) order.push(j); }
      else {
        var pre = new TextEncoder().encode('geosonify-grid-pass-v1|' + pass.normalize('NFC') + '|chain:' + (chain || '')), keys = [];
        for (var i = 0; i < n; i++) keys.push(sha3_512.create().update(pre).update(new Uint8Array([i & 255, i >>> 8 & 255, i >>> 16 & 255, i >>> 24])).hex());
        order = keys.map(function (k, i) { return i; }).sort(function (a, b) { return keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b; });
      }
      if (memo.size > 2e5) memo.clear(); memo.set(key, order);
    }
    return { order: order };
  }
  /* ── Cells as codes ──
     look.art = { kind, fit, levels } paints the cells of those levels with their own codes, by
     geosonify-ground-codes.js: ChromaCoords, QR, Data Matrix or staves. 'square' puts each as
     large as fits squarely in its cell; 'fill' stretches it to the cell's edges. Round it is the
     cell as usual, see-through or not, unless look.art.back is 'paper'; staves are always on paper. */
  function tiled(sc, look, L) { var C = global.GeosonifyGroundCodes; return !!(look.art && C && look.art.levels.indexOf(L) >= 0 && C.fits(look.art.kind, sc.g, L)); }
  function paperOf(look) { return global.GeosonifyGroundCodes.KINDS[look.art.kind].paper; }
  function papered(sc, look, L) { return tiled(sc, look, L) && !!(look.art.back === 'paper' || global.GeosonifyGroundCodes.KINDS[look.art.kind].wide); }
  // Lines over such cells: greyed by k, 0 to 1, if they would otherwise be lost on the paper.
  function lineOn(look, tile, k) {
    if (!tile || k <= 0) return look.line; var v = function (h, i) { return parseInt(h.substr(i, 2), 16); }, light = function (h) { return (v(h, 1) * 0.3 + v(h, 3) * 0.59 + v(h, 5) * 0.11) / 255; }, p = paperOf(look);
    if (Math.abs(light(look.line) - light(p)) > 0.3) return look.line;
    return '#' + [1, 3, 5].map(function (i) { return Math.round(v(look.line, i) + (150 - v(look.line, i)) * k).toString(16).padStart(2, '0'); }).join('');
  }
  /* Where one goes in its cell, as a canvas transform from its unit square (x right, y down)
     to metres east and south of the cell's middle. B is the bend of a wide view's map, so that
     a square is square as drawn there too. */
  function berth(sc, c, how, B) {
    B = B || [1, 0, 0, 1]; var P = c.P.map(function (p) { var e = p[0] - c.m[0], n = p[1] - c.m[1]; return [B[0] * e + B[1] * n, -(B[2] * e + B[3] * n)]; });
    if (how === 'fill' && P.length === 4) {                  // its top left at the cell's north-west corner, or a diamond's north
      var k = P.reduce(function (a, p, i) { return p[1] + 0.3 * p[0] < P[a][1] + 0.3 * P[a][0] ? i : a; }, 0), O = P[k], A = P[(k + 1) % 4], B = P[(k + 3) % 4];
      if ((A[0] - O[0]) * (B[1] - O[1]) - (A[1] - O[1]) * (B[0] - O[0]) < 0) { var s = A; A = B; B = s; }
      return [A[0] - O[0], A[1] - O[1], B[0] - O[0], B[1] - O[1], O[0], O[1]];
    }
    function half(th) {                                      // the largest square turned by th, half its side
      var x = Math.cos(th), y = Math.sin(th), best = 1e99; P.forEach(function (p, i) {
        var q = P[(i + 1) % P.length], n = [q[1] - p[1], p[0] - q[0]], l = Math.hypot(n[0], n[1]); if (l > 0) best = Math.min(best, Math.abs(n[0] * p[0] + n[1] * p[1]) / l / ((Math.abs(n[0] * x + n[1] * y) + Math.abs(n[1] * x - n[0] * y)) / l)); }); return best;
    }
    // One turn for them all, so neighbours match: upright in a rectangle, about an eighth in a diamond.
    var key = B.map(function (b) { return b.toFixed(4); }).join(), t = sc.slants || (sc.slants = {});
    if (t[key] == null) {
      var a = 0; for (var d = 1, top = half(0) * 1.002; d < 70; d++) { var h = half(d * D2R); if (h > top) { top = h * 1.002; a = d; } }
      if (a) for (var w = 1; w > 0.004; w /= 2) a = half((a - w) * D2R) > half(a * D2R) ? a - w : half((a + w) * D2R) > half(a * D2R) ? a + w : a;
      t[key] = a * D2R;
    }
    var th = t[key], r = half(th), x = 2 * r * Math.cos(th), y = 2 * r * Math.sin(th);
    return [x, y, -y, x, (y - x) / 2, -(x + y) / 2];
  }
  function stamp(ctx, sc, c, mode, look, px, room, B) {           // onto a canvas set to metres east and south of the cell's middle
    var C = global.GeosonifyGroundCodes, K = C.KINDS[look.art.kind], T = berth(sc, c, K.wide ? 'fill' : look.art.fit, B), a = Math.hypot(T[0], T[1]), b = Math.hypot(T[2], T[3]), q = a / b;
    var seen = K.least ? Math.min(1, Math.min(a, b) * px / K.least - 1) : 1; if (seen <= 0) return;   // too small to make out: the cell alone
    var s = K.spec(sc.g, display(sc.g, c, mode), mode, c.L, q); s.trim = !K.wide && look.art.fit === 'fill';
    if (s.aspect > q * 1.02) { var f = s.aspect / q; T = [T[0], T[1], T[2] / f, T[3] / f, T[4] + T[2] * (1 - 1 / f) / 2, T[5] + T[3] * (1 - 1 / f) / 2]; }   // a cell too narrow for a stave
    var cv = C.picture(look.art.kind, s, K.wide ? a * px : Math.max(a, b) * px, room); if (!cv) return;
    ctx.save(); ctx.globalAlpha *= seen; ctx.transform(T[0], T[1], T[2], T[3], T[4], T[5]); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cv, 0, 0, 1, 1); ctx.restore();
  }
  function row(n) { return [{ length: n }]; }                // shuffle() reads only the size
  function options(mode) { var o = { shuffleFn: function (g, p, c) { return shuffle([g.flat()], p, c || ''); } }; if (mode & 1) o.pass = PASS; if (mode & 2) o.obf = true; return o; }
  function display(g, c, mode) {
    if (!mode) return c;
    var key = g.id + '|' + mode + '|' + c.k, d = shown.get(key);
    if (!d) { d = g.disp(c, mode); d.L = c.L; if (shown.size > 3e4) shown.clear(); shown.set(key, d); }
    return d;
  }

  // ── Grids ────────────────────────────────────────────────────────────
  var GRIDS = {};
  function add(id, g) { g.id = id; GRIDS[id] = g; }
  function chars(s) { return Array.from(s); }

  /* A grid of rectangles on a plane: fwd/inv to (u east, v north), size(L) the
     cell's sides, off(L) where cell 0 starts. */
  function plane(o) {
    function make(L, i, j) {
      var d = o.size(L), f = o.off(L), u = f[0] + i * d[0], v = f[1] + j * d[1];
      return { k: L + ':' + i + ':' + j, L: L, i: i, j: j, s: (((i + j) % 2) + 2) % 2,
        ring: [o.inv(u, v + d[1]), o.inv(u + d[0], v + d[1]), o.inv(u + d[0], v), o.inv(u, v)],
        c: o.inv(u + d[0] / 2, v + d[1] / 2) };
    }
    return {
      at: function (lat, lon, L) {
        var p = o.fwd(lat, lon), d = o.size(L), f = o.off(L);
        return make(L, Math.floor((p[0] - f[0]) / d[0]), Math.floor((p[1] - f[1]) / d[1]));
      },
      sub: function (cell, L) {
        var D = o.size(cell.L), F = o.off(cell.L), d = o.size(L), f = o.off(L), out = [];
        var u0 = F[0] + cell.i * D[0], v0 = F[1] + cell.j * D[1];
        // cells whose centre is inside, counting the west and south edges
        var first = function (lo, f, d) { return Math.ceil((lo - f) / d - 0.5 - 1e-6); };
        var i0 = first(u0, f[0], d[0]), i1 = first(u0 + D[0], f[0], d[0]), j0 = first(v0, f[1], d[1]), j1 = first(v0 + D[1], f[1], d[1]);
        if ((i1 - i0) * (j1 - j0) > MAX_ONE) return null;
        for (var j = j1 - 1; j >= j0; j--) for (var i = i0; i < i1; i++) out.push(make(L, i, j));
        return out;
      }
    };
  }
  var same = { fwd: function (lat, lon) { return [lon, lat]; }, inv: function (u, v) { return [v, u]; } };

  var PLANCK = 1.6e-35, anchors = 0;
  // The first n digits, in this base, of (sign x + add) / whole: x as its decimals say.
  function digitsOf(x, sign, add, whole, base, n) {
    var m = /^(-?)(\d+)(?:\.(\d+))?(?:e([-+]\d+))?$/.exec(String(x)), f = m[3] || '', e = +(m[4] || 0) - f.length;
    var num = BigInt(m[2] + f) * BigInt(m[1] ? -sign : sign), den = 1n; if (e > 0) num *= 10n ** BigInt(e); else den = 10n ** BigInt(-e);
    num += BigInt(add) * den; den *= BigInt(whole); num = ((num % den) + den) % den;
    var out = [], b = BigInt(base); for (var i = 0; i < n; i++) { num *= b; out.push(Number(num / den)); num %= den; } return out;
  }
  /* o: { side, x, y: the pin's digits across and along, e1, e2: metres east and north of a
     whole unit each way, wrap: whether across goes round the world, name(cell, xs, ys),
     face(a, b): which face lies a across and b along from the pin's own, or -1;
     dx, dy(L): how many of those digits level L takes each way, if not L;
     order(cell): where it comes in a split, if not row by row }.
     Cells run down e2 row by row. */
  function anchored(o) {
    var id = 'p' + (++anchors) + ':', n = o.side, N = o.x.length, fx = [], fy = [], X = 0, Y = 0;
    for (var i = N; i >= 0; i--) { fx[i] = X; fy[i] = Y; if (i) { X = (o.x[i - 1] + X) / n; Y = (o.y[i - 1] + Y) / n; } }
    function count(d, a, b) { var v = 0; for (; a < b; a++) v = v * n + d[a]; return v; }
    var dx = o.dx || function (L) { return L; }, dy = o.dy || dx;
    function nx(L) { return Math.pow(n, dx(L)); } function ny(L) { return Math.pow(n, dy(L)); }
    // How many cells of level L fit across one of level K: from the powers' difference, as dividing one power by the other can miss the whole number.
    function tx(K, L) { return Math.pow(n, dx(L) - dx(K)); } function ty(K, L) { return Math.pow(n, dy(L) - dy(K)); }
    function cx(a, b) { return count(o.x, dx(a), dx(b)); } function cy(a, b) { return count(o.y, dy(a), dy(b)); }
    function run(d, L, by) {                                  // the pin's digits moved on by so many cells
      var out = new Array(L); for (var l = L - 1; l >= 0; l--) { var v = d[l] + by; by = Math.floor(v / n); out[l] = v - by * n; }
      out.over = by; return out;                             // and how many whole faces that crossed
    }
    function face(L, i, j) { return o.face(run(o.x, dx(L), i).over, run(o.y, dy(L), j).over); }
    // On the one copy of the world that has the pin in the middle, or that centre() asked for?
    // (The hair's breadth settles which side a cell exactly on the map's edge goes.)
    var shift = 0;
    function here(L, i, j) { var a = (i - fx[dx(L)] + 0.5) / nx(L), b = (j - fy[dy(L)] + 0.5) / ny(L), t = o.round(a, b) + shift + 1e-9; return t > -0.5 && t <= 0.5 && face(L, i, j) >= 0; }
    // The same, by the cell of level K that holds it, so that finer cells cover just what K's do.
    function within(K, L, i, j) { return K === L ? here(L, i, j) : here(K, Math.floor((i + cx(K, L)) / tx(K, L)), Math.floor((j + cy(K, L)) / ty(K, L))); }
    function world(L) { var out = [], r = o.reach.map(function (v, k) { return Math.ceil(v * (k ? ny : nx)(L)) + 1; }); for (var j = -r[1]; j <= r[1]; j++) for (var i = -r[0]; i <= r[0]; i++) if (here(L, i, j)) out.push(make(L, i, j)); return out; }
    function make(L, i, j) {
      var X = fx[dx(L)], Y = fy[dy(L)], hx = Math.pow(n, -dx(L)), hy = Math.pow(n, -dy(L)), c = { k: id + L + ':' + i + ':' + j, L: L, di: i, dj: j };
      c.at = [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (q) { var a = (i - X + q[0]) * hx, b = (j - Y + q[1]) * hy; return [o.e1[0] * a + o.e2[0] * b, o.e1[1] * a + o.e2[1] * b]; });
      return o.name(c, function () { return run(o.x, dx(L), i); }, function () { return run(o.y, dy(L), j); });
    }
    return {
      at: function (L) { return make(L, 0, 0); },
      // Puts this longitude in the middle of the world map. How far round the pin is: by HEALPix's own map, or as longitude.
      centre: function (lon) { shift = (o.plane ? (o.plane[0] + fx[0] - o.plane[1] - fy[0]) / 8 : fx[0] - 0.5) - lon / 360; shift -= Math.round(shift); },
      sub: function (c, L) {
        var mx = tx(c.L, L), my = ty(c.L, L), m = mx, a = c.di * mx - cx(c.L, L), b = c.dj * my - cy(c.L, L), out = [];
        if (mx * my > MAX_ONE) return null;
        for (var j = 0; j < my; j++) for (var i = 0; i < mx; i++) out.push([i, j]);
        if (o.nest) out.sort(function (p, q) { return z(p) - z(q); });   // HEALPix's own order
        function z(p) { var v = 0; for (var h = m / 2; h >= 1; h /= 2) v = v * 4 + (p[0] & h ? 1 : 0) + (p[1] & h ? 2 : 0); return v; }
        out = out.map(function (p) { return make(L, a + p[0], b + p[1]); });
        return o.order ? out.sort(function (p, q) { return o.order(p) - o.order(q); }) : out;
      },
      near: function (L) { var out = []; for (var j = -1; j < 2; j++) for (var i = -1; i < 2; i++) if ((i || j) && face(L, i, j) >= 0) out.push(make(L, i, j)); return out; },
      world: function (L, most) { return o.faces * nx(L) * ny(L) <= most ? world(L) : null; },
      // The cell of level K that holds this one.
      up: function (c, K) { return make(K, Math.floor((c.di + cx(K, c.L)) / tx(K, c.L)), Math.floor((c.dj + cy(K, c.L)) / ty(K, c.L))); },
      /* Every cell of level L in the box of corners Q (metres from the pin): all over the
         world, as its cells of level base cover it, or inside the pin's cell of level K. make2(L, i, j) makes or finds one. */
      view: function (L, Q, K, make2, most, base) {
        var mx = nx(L), my = ny(L), D = o.e1[0] * o.e2[1] - o.e1[1] * o.e2[0], lo = [1 / 0, 1 / 0], hi = [-1 / 0, -1 / 0], out = [];
        Q.forEach(function (q) { var a = (q[0] * o.e2[1] - q[1] * o.e2[0]) / D * mx + fx[dx(L)], b = (q[1] * o.e1[0] - q[0] * o.e1[1]) / D * my + fy[dy(L)]; lo = [Math.min(lo[0], a), Math.min(lo[1], b)]; hi = [Math.max(hi[0], a), Math.max(hi[1], b)]; });
        lo = lo.map(Math.floor); hi = hi.map(Math.floor);
        if (K != null) { var w = tx(K, L), h = ty(K, L), x = -cx(K, L), y = -cy(K, L); lo = [Math.max(lo[0], x), Math.max(lo[1], y)]; hi = [Math.min(hi[0], x + w - 1), Math.min(hi[1], y + h - 1)]; }
        else { lo = lo.map(function (v, k) { return Math.max(v, -Math.ceil(o.reach[k] * (k ? my : mx)) - 1); }); hi = hi.map(function (v, k) { return Math.min(v, Math.ceil(o.reach[k] * (k ? my : mx)) + 1); }); }
        if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) > most) return null;
        for (var j = lo[1]; j <= hi[1]; j++) for (var i = lo[0]; i <= hi[0]; i++) if (K != null || within(base, L, i, j)) out.push(make2(L, i, j));
        return out;
      },
      make: make, plane: o.plane && function (P, Q) { var a = P - o.plane[0] - fx[0], b = Q - o.plane[1] - fy[0]; return [o.e1[0] * a + o.e2[0] * b, o.e1[1] * a + o.e2[1] * b]; },
      bend: o.plane && (function () {                         // see THE SHAPE OF THE MAP, above
        var D = o.e1[0] * o.e2[1] - o.e1[1] * o.e2[0], c = Math.sqrt(Math.abs(D) / 2), B = [c * (o.e2[1] + o.e1[1]) / D, -c * (o.e2[0] + o.e1[0]) / D, c * (o.e2[1] - o.e1[1]) / D, c * (o.e1[0] - o.e2[0]) / D];
        return easeTo(B);
      })(),
      width: function (L) { return Math.sqrt(Math.abs(o.e1[0] * o.e2[1] - o.e1[1] * o.e2[0])) / Math.sqrt(nx(L) * ny(L)); }
    };
  }
  // From no change in frames up to 600 km wide to the matrix B in those over 6,000.
  function easeTo(B) { return function (wide) { var f = Math.max(0, Math.min(1, Math.log(wide / 6e5) / Math.LN10)); f = f * f * (3 - 2 * f); return B.map(function (b, i) { return b * f + (i % 3 ? 0 : 1 - f); }); }; }
  function lazy(c, k, f) { Object.defineProperty(c, k, { configurable: true, enumerable: true, get: function () { var v = f(); Object.defineProperty(c, k, { value: v }); return v; } }); }

  function vocab(id, name, group, side, flat, o) {
    o = o || {};
    var show = o.show || function (t) { return t; }, sep = o.sep || '', max = Math.floor(Math.log(Math.pow(2, 50)) / Math.log(side));
    var g = plane({ fwd: same.fwd, inv: same.inv,
      size: function (L) { var n = Math.pow(side, L); return [360 / n, 180 / n]; }, off: function () { return [-180, -90]; } });
    function idx(c) {
      if (c.ix) return c.ix;
      var n = Math.pow(side, c.L), row = n - 1 - c.j, col = c.i, out = [];
      for (var k = 0; k < c.L; k++) { out.unshift((row % side) * side + col % side); row = Math.floor(row / side); col = Math.floor(col / side); }
      return out;
    }
    var sorted = flat.map(function (t, i) { return [t.normalize('NFC'), i]; }).sort(function (a, b) { return b[0].length - a[0].length; });
    g.name = name; g.group = group; g.min = 1; g.max = max;
    g.deep = Math.ceil(Math.log(3e7 / PLANCK) / Math.log(side));
    g.upright = true;
    g.anchor = function (lat, lon) {
      var F = frameAt(lat, lon), a = F.to([lat, lon + 1])[0], b = F.to([lat + 1, lon])[1], N = g.deep + Math.ceil(40 / Math.log2(side));
      return anchored({ side: side, x: digitsOf(lon, 1, 180, 360, side, N), y: digitsOf(lat, -1, 90, 180, side, N), e1: [360 * a, 0], e2: [0, -180 * b],
        faces: 1, reach: [1, 1], round: function (a) { return a; }, face: function (a, b) { return b ? -1 : 0; }, name: function (c, xs, ys) {
        lazy(c, 'ix', function () { var y = ys(); return xs().map(function (x, l) { return y[l] * side + x; }); });
        // the same chequer as plane() gives: column plus row counted from the south
        lazy(c, 's', function () { var p = 0, q = 1; c.ix.forEach(function (v) { p = (p * side + v % side + Math.floor(v / side)) % 2; q = q * side % 2; }); return (p + q + 1) % 2; });
        return c;
      } });
    };
    g.levelName = function (L) { return 'level ' + L; };
    g.code = function (c) { return idx(c).map(function (i) { return flat[i]; }).join(sep); };
    g.words = function (c) { return idx(c).map(function (i) { return show(flat[i]); }); };
    if (id === 'h') g.chroma = { L: 6, hex: function (c) { return g.code(c); }, kind: 'standard' };
    g.modes = [0, 1, 2, 3]; g.heavy = flat.length > 256;
    g.disp = function (c, mode) {
      var p = idx(c), chain = [], key = mode & 1 ? PASS : '';
      var d = p.map(function (i) { var o = shuffle(row(flat.length), key, chain.join(',')).order; chain.push(i); return o[i]; });
      if (!(mode & 2)) return { ix: d };
      // Worked out only when a whole code is wanted: slow with hundreds of symbols.
      var all = null; return { last: d, get ix() { return all || (all = hide()); } };
      function hide() {
      // The app obfuscates the joined symbols over the first level's grid, and
      // reads the result back by longest match.
      var first = shuffle(row(flat.length), key, '').order.map(function (i) { return flat[i]; });
      var code = GeoCodec.applyObfuscation('encode', d.map(function (i) { return flat[i]; }).join(''), first);
      return (GeoCodec.tokenizeCode(code, flat) || []).map(function (t) { return flat.indexOf(t); });
      }
    };
    g.sep = sep; g.gap = sep || o.gap || '';
    g.tail = function (c, dl) { return (c.last || idx(c)).slice(-dl).map(function (i) { return show(flat[i]); }).join(g.gap); };
    g.decode = function (text) {
      var s = text.trim().normalize('NFC'), out = [];
      if (sep) s = s.replace(/[.\u3002][^.\u3002]*$/, '');
      while (s) {
        s = s.replace(/^[-\s\u3001\u30fb]+/, function (m) { return sep || /\s/.test(m) ? '' : m; });
        if (!s) break;
        var hit = null;
        for (var k = 0; k < sorted.length && !hit; k++) if (s.indexOf(sorted[k][0]) === 0) hit = sorted[k];
        if (!hit) return null;
        out.push(hit[1]); s = s.slice(hit[0].length);
      }
      if (!out.length || out.length > max) return null;
      var row = 0, col = 0, n = Math.pow(side, out.length);
      out.forEach(function (i) { row = row * side + Math.floor(i / side); col = col * side + i % side; });
      return { at: [90 - (row + 0.5) * 180 / n, -180 + (col + 0.5) * 360 / n], level: out.length };
    };
    add(id, g);
  }

  /* HEALPix's twelve faces about a pin, to so many orders: x and y are each digit's low and
     high bit. o: as for anchored(), but name() also gets of(a, b), the face number. */
  function onSphere(lat, lon, deep, o) {
    var H = HealpixGrids, N = deep + (deep > 26 ? 45 : 0), p = H.nestPath(H.nestIndex(lat, lon, N), N), F = frameAt(lat, lon), K = 18, d = p.digits.slice(0, K);
    var row = 1 - (p.f >> 2), col = p.f % 4, A0 = row + col + (row < 0 ? 1 : 0), at0 = [A0, row - A0];
    function of(a, b) { a += at0[0]; var q = a + b + at0[1]; return q > 1 || q < -1 ? -1 : q === 1 ? (((a - 1) % 4) + 4) % 4 : (4 + 4 * -q) + ((a % 4) + 4) % 4; }
    // how the face lies here, from the middles of four neighbouring order 19 cells
    var m = [0, 1, 2].map(function (q) { return F.to(H.nestCentre(H.pathToNest(p.f, d.concat(q)), K + 1)); }), z = Math.pow(2, K + 1), e = function (q) { return [(m[q][0] - m[0][0]) * z, (m[q][1] - m[0][1]) * z]; };
    return anchored(Object.assign({ side: 2, nest: true, x: p.digits.map(function (v) { return v & 1; }), y: p.digits.map(function (v) { return v >> 1; }), e1: e(1), e2: e(2),
      // Faces lie on a lattice: north ones where a + b = 1, middle ones 0, south ones -1; four across and four back is once round.
      faces: 12, reach: [6, 6], round: function (a, b) { return (a - b) / 8; }, face: of, plane: [at0[0] - 0.5, at0[1] - 0.5] }, o, { name: function (c, xs, ys) { return o.name(c, xs, ys, of); } }));
  }

  function healpix(id, name) {
    var H = HealpixGrids, S = H.SCHEMES[id];
    function make(f, d) {
      var L = d.length, ns = H._core.order2nside(L), ip = H.pathToNest(f, d), c = H.nestCentre(ip, L);
      var ring = H.cellCorners(id, c[0], c[1], L, 1).slice(0, 4);
      return { k: f + ':' + d.join(''), L: L, f: f, d: d, s: L ? d[L - 1] : f >> 2, ring: ring, c: c, ns: ns };
    }
    function hexed(c, dl) { return (id === 'hphex' && c.L % 2 === 0 && dl % 2 === 0) ? dl / 2 : (id === 'hp64' && c.L % 3 === 0 && dl % 3 === 0) ? dl / 3 : 0; }
    add(id, { name: name, group: 'HEALPix', chroma: { L: 22, hex: function (c) { return H._ser.serHex(c.f, c.d); }, kind: 'healpix' }, min: 0, max: 26, deep: global.Decimal && global.GeoPrecision ? 138 : 26, four: true, modes: [0, 1, 2, 3],
      anchor: function (lat, lon) { return onSphere(lat, lon, this.deep, { name: function (c, xs, ys, of) {
          var both = null, get = function () { return both || (both = [xs(), ys()]); };
          lazy(c, 'f', function () { var q = get(); return of(q[0].over, q[1].over); });
          lazy(c, 'd', function () { var q = get(); return Array.from(q[0], function (x, l) { return x + 2 * q[1][l]; }); }); lazy(c, 's', function () { return c.L ? c.d[c.L - 1] : c.f >> 2; }); return c;
        } }); },
      disp: function (c, mode) {
        var o = options(mode), p = { f: c.f, digits: c.d };
        if (mode & 1) p = H._perm.permutePath(p.f, p.digits, o.pass, o.shuffleFn);
        if (mode & 2) p = H._perm.obfuscatePathV2(p.f, p.digits, 'encode', o.shuffleFn);
        return { f: p.f, d: p.digits };
      },
      levelName: function (L) { return L ? 'order ' + L : 'base cell'; },
      at: function (lat, lon, L) { var p = H.nestPath(H.nestIndex(lat, lon, L), L); return make(p.f, p.digits); },
      sub: function (c, L) {
        var n = Math.pow(4, L - c.L), out = [];
        if (n > MAX_ONE) return null;
        for (var i = 0; i < n; i++) { var d = c.d.slice(), q = []; for (var k = L - c.L, r = i; k > 0; k--) { q.unshift(r & 3); r >>= 2; } out.push(make(c.f, d.concat(q))); }
        return out;
      },
      // From the digits, not a re-encoded centre, so depth costs nothing.
      hexed: function (c) { return H._ser.serHex(c.f, c.d).replace(/@\d+$/, '') + (c.d.length % 2 ? '@' + c.d.length : ''); },
      code: function (c) {
        var ser = H._ser, s = id === 'hpquad' ? ser.serQuad(c.f, c.d) : id === 'hp64' ? ser.ser64(c.f, c.d) : ser.serHex(c.f, c.d);
        s = s.replace(/@\d+$/, '');
        return (id === 'hphex' && c.L % 2) || (id === 'hp64' && c.L % 3) ? s + '@' + c.L : s;
      },
      tail: function (c, dl) { var h = hexed(c, dl); return h ? this.code(c).slice(-h) : c.d.slice(-dl).join(''); },
      decode: function (text) {
        var s = text.trim(), m = /@(\d+)$/.exec(s), b = s.replace(/@\d+$/, '');
        var L = m ? +m[1] : id === 'hpquad' ? b.replace(/^f\d+\.?/, '').length : id === 'hphex' ? 2 * (b.length - 1) : 3 * (b.length - 1);
        if (!(L >= 1 && L <= 26)) return null;
        var r = H.decode(id, b, L); return r ? { at: [r[0], r[1]], level: L } : null;
      }
    });
    if (!S) delete GRIDS[id];
  }

  function hpwords(lang, label) {
    var W = HealpixWords, cfg = W.LANGS[lang];
    function make(ix) {
      return { k: ix.join('.'), L: ix.length, ix: ix, s: ix[ix.length - 1] % 4, ring: W.ringForIndices(ix, 1).slice(0, 4), c: W.centreForIndices(ix) };
    }
    add('hpw_' + lang, { name: 'HEALPix words, ' + label, group: 'HEALPix words', min: 0, max: 5, deep: global.Decimal && global.GeoPrecision ? 25 : 5, four: true,
      /* A word is 11 bits: the first starts with the face's four, then each order's two, high
         bit first. So an odd number of words ends halfway through an order, on half cells. */
      anchor: function (lat, lon) {
        var bits = function (L) { return L ? 11 * L - 4 : 0; };   // no words: the 12 base cells, for the whole world
        return onSphere(lat, lon, this.deep > 5 ? 138 : 26, { nest: false, dx: function (L) { return Math.floor(bits(L) / 2); }, dy: function (L) { return Math.ceil(bits(L) / 2); },
          order: function (c) { return c.ix[c.L - 1]; }, name: function (c, xs, ys, of) {
          lazy(c, 'ix', function () {
            if (!c.L) return [];
            var x = xs(), y = ys(), f = of(x.over, y.over), b = [f >> 3 & 1, f >> 2 & 1, f >> 1 & 1, f & 1], out = [];
            y.forEach(function (v, l) { b.push(v); if (l < x.length) b.push(x[l]); });
            for (var i = 0; i < b.length; i += 11) out.push(b.slice(i, i + 11).reduce(function (a, v) { return a * 2 + v; }, 0)); return out;
          });
          lazy(c, 's', function () { return c.L ? c.ix[c.L - 1] % 4 : of(xs().over, ys().over) >> 2; }); return c;
        } });
      }, sep: cfg.delim, gap: cfg.delim, modes: [0, 1, 2, 3], heavy: true,
      disp: function (c, mode) {
        // Obfuscating a word needs 2,048 hashes for each word before it, so that
        // waits until a whole code is wanted; the last word never changes.
        var o = options(mode), k = W.protect(c.ix, o), all = null;
        return mode & 2 ? { last: k, get ix() { return all || (all = W.obfuscate(k, o)); } } : { ix: k };
      },
      levelName: function (L) { return L ? L + (L > 1 ? ' words' : ' word') : 'whole world'; },
      at: function (lat, lon, L) { if (L) return make(W.encodeIndices(lat, lon, L)); var c = GRIDS.hphex.at(lat, lon, 0); return { k: 'f' + c.f, L: 0, ix: [], s: c.f >> 2, ring: c.ring, c: c.c }; },
      sub: function (c, L) { if (L !== c.L + 1 || !c.L) return null; var out = []; for (var i = 0; i < 2048; i++) out.push(make(c.ix.concat(i))); return out; },
      code: function (c) { return c.ix.length ? W.format(lang, c.ix) : ''; },
      words: function (c) { return c.ix.map(function (i) { return W.displayWord(lang, i); }); },
      tail: function (c, dl) { return (c.last || c.ix).slice(-dl).map(function (i) { return W.displayWord(lang, i); }).join(cfg.delim); },
      decode: function (text) { var p = W.parse(text, lang); if (!p || !p.valid) return null; return { at: W.centreForIndices(p.indices), level: p.indices.length }; }
    });
  }

  function gis(id, g) {
    var S = GISGrids.SCHEMES[id];
    g.name = S.name; g.group = 'Map and GIS grids'; g.min = g.min || S.minIterations; g.max = g.max || S.maxIterations;
    g.levelName = g.levelName || function (L) { return S.iterLabel(L); };
    g.modes = g.modes || [0];
    g.code = g.code || function (c) { return GISGrids.encode(id, c.c[0], c.c[1], c.L); };
    g.decode = function (text) {
      var r = GISGrids.decode(id, text); if (!r) return null;
      for (var L = g.min; L <= g.max; L++) if (GISGrids.encode(id, r[0], r[1], L).replace(/\s/g, '').toUpperCase() === text.replace(/\s/g, '').toUpperCase()) return { at: r, level: L };
      return { at: r, level: null };
    };
    add(id, g);
  }
  function gisGrids() {
    var G = GISGrids, OLC = [2, 4, 6, 8, 10, 11, 12, 13, 14, 15];
    var olc = plane({ fwd: same.fwd, inv: same.inv, off: function () { return [-180, -90]; }, size: function (L) {
      var n = OLC[L - 1], d = 20 / Math.pow(20, Math.min(n, 10) / 2 - 1), x = Math.max(0, n - 10); return [d / Math.pow(4, x), d / Math.pow(5, x)]; } });
    olc.upright = true;
    olc.tail = function (c, dl) { var s = this.code(c).replace(/[+]|0+(?=\+?$)/g, ''); return s.slice(-(OLC[c.L - 1] - OLC[c.L - 1 - dl])); };
    gis('pluscode', olc);
    var gh = plane({ fwd: same.fwd, inv: same.inv, off: function () { return [-180, -90]; }, size: function (L) {
      var b = 5 * L; return [360 / Math.pow(2, Math.ceil(b / 2)), 180 / Math.pow(2, Math.floor(b / 2))]; } });
    gh.upright = true;
    gh.tail = function (c, dl) { return this.code(c).slice(-dl); };
    gis('geohash', gh);

    // Eastings and northings. The projection is fixed by the first cell asked
    // for, so neighbours over a zone boundary stay in one zone.
    function metric(id, res, rounded, tm, o) {
      var T = null, P = plane({ size: function (L) { return [res(L), res(L)]; }, off: function (L) { return rounded ? [-res(L) / 2, -res(L) / 2] : [0, 0]; },
        fwd: function (lat, lon) { var p = T.fwd(lat, lon); return [p.e, p.n]; }, inv: function (e, n) { var p = T.inv(e, n); return [p.lat, p.lon]; } });
      var at = P.at;
      P.at = function (lat, lon, L) { if (o && o.ok && !o.ok(lat, lon)) return null; if (!P.hold) T = tm(lat, lon); return at(lat, lon, L); };
      P.tail = function (c, dl) { var m = Math.pow(10, dl), z = function (x) { return String(((x % m) + m) % m).padStart(dl, '0'); }; return z(c.i) + ' ' + z(c.j); };
      Object.assign(P, o || {}); gis(id, P);
    }
    var utm = function (lat, lon) { var u = G._tm.wgs84ToUTM(lat, lon), t = G._tm.utmTM(u.zone, u.south); return { fwd: t.forward, inv: t.inverse }; };
    var EN = function (L) { return Math.pow(10, 5 - L); }, TEN = function (L) { return Math.pow(10, 6 - L); };
    metric('mgrs', TEN, false, utm, { ok: function (lat) { return lat >= -80 && lat <= 84; } });
    metric('utm', EN, true, utm, { ok: function (lat) { return lat >= -80 && lat <= 84; } });
    metric('nztm', EN, true, function () { return { fwd: G._tm.NZTM.forward, inv: G._tm.NZTM.inverse }; },
      { ok: function (lat, lon) { return lat > -48.5 && lat < -33 && lon > 165 && lon < 180; } });
    metric('mga', EN, true, utm, { ok: function (lat, lon) { return lat > -44.5 && lat < -9 && lon > 108 && lon < 156; } });
    metric('bng', TEN, false, function () { return {
      fwd: function (lat, lon) { var o = G._datum.wgs84ToOSGB36(lat, lon); return G._tm.BNG_TM.forward(o.lat, o.lon); },
      inv: function (e, n) { var o = G._tm.BNG_TM.inverse(e, n); return G._datum.osgb36ToWGS84(o.lat, o.lon); } }; },
      { ok: function (lat, lon) { return !/—/.test(G.encode('bng', lat, lon, 1)); } });

    function rhp(code) {
      var c = G._rhealpix.decode(code), L = code.length - 1, r = G._rhealpix.ring(c[0], c[1], L), n = (r.length - 1) / 4;
      return { k: code, L: L, s: (+code.slice(-1)) % 2, c: c, ring: [r[0], r[n], r[2 * n], r[3 * n]] };
    }
    gis('rhealpix', { max: 15, modes: [0, 1, 2, 3],
      disp: function (c, mode) { var o = options(mode), k = c.k; if (mode & 1) k = GisPass.encode('rhealpix', k, o.pass, o.shuffleFn); if (mode & 2) k = GisObf.encode('rhealpix', k, o.shuffleFn); return { k: k }; },
      code: function (c) { return c.k; }, tail: function (c, dl) { return c.k.slice(-dl); },
      at: function (lat, lon, L) { return rhp(G.encode('rhealpix', lat, lon, L)); },
      sub: function (c, L) { var n = Math.pow(9, L - c.L), out = []; if (n > MAX_ONE) return null; for (var i = 0; i < n; i++) out.push(rhp(c.k + i.toString(9).padStart(L - c.L, '0'))); return out; } });

    function hex(k) { var h = global.h3, L = h.getResolution(k); return { k: k, L: L, s: L ? h.cellToChildPos(k, L - 1) % 4 : 0, c: h.cellToLatLng(k), ring: h.cellToBoundary(k) }; }
    gis('h3', { four: true, lib: 'h3', modes: [0, 1],
      disp: function (c, mode) { var o = options(mode); return { k: GisPass.encode('h3', c.k, o.pass, o.shuffleFn) }; },
      // An H3 index is always 15 digits, with the finer levels it doesn't use filled with 1s: f after f.
      // Labels can leave those off (setTrim). Nothing is lost, as the second digit gives the resolution, and
      // filling back up with f's gives the index again (decode, below).
      code: function (c) { return TRIM ? c.k.replace(/f+$/, '') : c.k; }, full: function (c) { return c.k; },
      tail: function (c, dl) { var h = global.h3, o = ''; for (var i = 0; i < dl; i++) o = h.cellToChildPos(h.cellToParent(c.k, c.L - i), c.L - i - 1) + o; return o; },
      at: function (lat, lon, L) { return hex(global.h3.latLngToCell(lat, lon, L)); },
      sub: function (c, L) { return Math.pow(7, L - c.L) > MAX_ONE ? null : global.h3.cellToChildren(c.k, L).map(hex); } });
    var whole = GRIDS.h3.decode; GRIDS.h3.decode = function (text) { var t = text.trim(); return whole(/^8[0-9a-f]{2,13}$/i.test(t) ? t.padEnd(15, 'f') : text); };
  }

  function init(cards) {
    vocab('a', 'Alphanumeric', 'Geosonify', 6, [].concat.apply([], alphanumericArray));
    vocab('b64', 'Base64', 'Geosonify', 8, [].concat.apply([], base64Array));
    var note = function (t) { return t.replace(/,$/, '').replace(/([A-Z])s/g, '$1\u266f').replace(/([A-Z])b/g, '$1\u266d'); };
    var G = cards.grids, first = ['h', 'n', 'e', 'm'];
    first.concat(Object.keys(G).filter(function (k) { return first.indexOf(k) < 0; })).forEach(function (k) {
      var t = G[k], music = k[0] === 'm';
      vocab(k, music && k !== 'm' ? 'Music: ' + t.name : t.name, music ? 'Music' : 'Geosonify', t.side, typeof t.tokens === 'string' ? chars(t.tokens) : t.tokens,
        music ? { show: note, gap: ' ' } : k === 'n' ? { gap: ' ' } : null);
    });
    Object.keys(cards.words).forEach(function (k) {
      var w = cards.words[k], drop = {}, sep = k === 'bipja' ? '\u30fb' : /^bipzh/.test(k) ? '\u3001' : '-';
      [].concat(w.drop).forEach(function (i) { drop[i] = 1; });
      var flat = cards.lists[w.list].split(' ').filter(function (x, i) { return !drop[i]; }).map(function (x) { return w.nfc ? x.normalize('NFC') : x; });
      vocab(k, 'Words, ' + w.list.replace('_', ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }), 'BIP39 words', w.side, flat, { sep: sep });
    });
    healpix('hphex', 'HEALPix hex'); healpix('hpquad', 'HEALPix quaternary'); healpix('hp64', 'HEALPix Base64');
    Object.keys(HealpixWords.LANGS).forEach(function (l) { hpwords(l, l.replace('_', ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); })); });
    gisGrids();
    return GRIDS;
  }

  // ── Geometry ─────────────────────────────────────────────────────────
  function frameAt(lat0, lon0) {
    var p = lat0 * D2R, a = 6378137, e2 = 0.00669437999014, w = 1 - e2 * Math.pow(Math.sin(p), 2);
    var kx = D2R * a * Math.cos(p) / Math.sqrt(w), ky = D2R * a * (1 - e2) / Math.pow(w, 1.5);
    return { to: function (ll) { return [(((ll[1] - lon0) % 360 + 540) % 360 - 180) * kx, (ll[0] - lat0) * ky]; },
             from: function (p) { return [lat0 + p[1] / ky, lon0 + p[0] / kx]; } };
  }
  function area(P) { var s = 0; for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; }
  function middle(P) {
    var A = area(P), x = 0, y = 0;
    for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length], c = a[0] * b[1] - a[1] * b[0]; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; }
    return [x / (6 * A), y / (6 * A)];
  }
  function inside(P, x, y) {                                 // convex, anticlockwise
    for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; }
    return true;
  }
  /* How high the cell of level L is, in metres along the meridian on WGS84, for grids whose
     cells stand upright in latitude and longitude; for the rest, null. */
  function heightOf(g, lat, lon, L) {
    if (!g.upright) return null;
    var A = g.anchor && g.anchor(lat, lon), F = frameAt(lat, lon), Y = (A ? A.at(L).at : g.at(lat, lon, L).ring.map(F.to)).map(function (p) { return p[1]; });
    // drawn heights use the pin's own scale; weigh each part by its true one
    var lo = Math.min.apply(null, Y), hi = Math.max.apply(null, Y), ky = F.to([lat + 1, lon])[1], s = 0, M = function (p) { return Math.pow(1 - 0.00669437999014 * Math.pow(Math.sin(p * D2R), 2), -1.5); };
    for (var i = 0; i < 100; i++) s += M(lat + (lo + (hi - lo) * (i + 0.5) / 100) / ky) / 100;
    return (hi - lo) * s / M(lat);
  }
  function widthOf(g, lat, lon, L) {
    if (L > g.max) return g.anchor(lat, lon).width(L);
    var c = g.at(lat, lon, L); if (!c) return NaN;
    var F = frameAt(c.c[0], c.c[1]); return Math.sqrt(Math.abs(area(c.ring.map(F.to))));
  }

  // ── The scene ────────────────────────────────────────────────────────
  /* o: { grid, lat, lon, steps: [{ level, secs, code }], split: seconds, scope: 'all' | 'pin',
          factor: model size over true size, neighbours, north,
          film: for the video, { see(cell, L): 0 never in view while level L shows, 1 in view
                on the way down, 2 only on the way back; now(cell, t): in view at t; cap: most cells in a level } } */
  function build(o) {
    var g = GRIDS[o.grid], notes = [];
    if (!g) throw new Error('Choose a grid.');
    var steps = o.steps.map(function (s) { return s.none ? { none: true, level: NONE, code: 0, secs: s.secs } : s; }), shows = steps.filter(function (s) { return !s.none; });
    if (!shows.length) throw new Error('Add a level to the timeline.');
    shows.forEach(function (s) {
      if (g.modes.indexOf(s.code || 0) < 0) throw new Error(g.name + (g.modes.length > 1 ? ' has a passphrase form but no obfuscated one.' : ' is a public standard, so it has no passphrase or obfuscated form.'));
      if (s.code & 1 && !PASS) throw new Error('Type a passphrase to show passphrase codes.');
    });
    var Ls = shows.map(function (s) { return s.level; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var A = o.exact && g.anchor ? g.anchor(o.lat, o.lon) : null; if (A && o.centre != null) A.centre(o.centre); var pinned = function (L) { return A ? A.at(L) : g.at(o.lat, o.lon, L); };
    if (!A && Ls[Ls.length - 1] > g.max) throw new Error('Only the video goes this deep.');
    var root = pinned(Ls[0]);
    if (!root) throw new Error(g.name + ' doesn\u2019t cover this place.');
    g.hold = true;
    try {
      var c0 = o.exact ? [o.lat, o.lon] : root.c, F = frameAt(c0[0], c0[1]), k = o.factor || 1;
      if (o.wide) k = o.wide / (A ? A.width(Ls[0]) : widthOf(g, o.lat, o.lon, Ls[0]));
      var prep = function (c, L, i) {
        c.L = L; c.i0 = i; c.P = (c.at || c.ring.map(F.to)).map(function (p) { return [p[0] * k, p[1] * k]; });
        if (area(c.P) < 0) c.P.reverse();
        c.m = middle(c.P); return c;
      };
      var cut = null, sets = {}; sets[Ls[0]] = [prep(root, Ls[0], 0)];
      root.fill = 0; root.up = null;
      for (var n = 1; n < Ls.length; n++) {
        if (A && o.film && o.film.fade) { sets[Ls[n]] = [prep(pinned(Ls[n]), Ls[n], 0)]; continue; }   // cells() gives the rest
        var par = sets[Ls[n - 1]], L = Ls[n], sub = function (c) { return A ? A.sub(c, L) : g.sub(c, L); }, one = sub(par[0]), pin = o.scope === 'pin';
        if (!one) throw new Error('Too many cells between ' + g.levelName(Ls[n - 1]) + ' and ' + g.levelName(L) + '. Add a level in between.');
        if (!pin && !o.film && one.length * par.length > MAX_ALL && par.length > 1) {
          pin = true; notes.push('From ' + g.levelName(Ls[n - 1]) + ' only the cell under the pin splits: splitting them all would make ' + (one.length * par.length).toLocaleString() + ' cells.');
        }
        var who = par;
        if (pin && par.length > 1) {
          var key = pinned(Ls[n - 1]).k, hit = par.filter(function (c) { return c.k === key; })[0];
          if (!hit) { var q = F.to([o.lat, o.lon]); hit = par.slice().sort(function (a, b) { return Math.hypot(a.m[0] - q[0] * k, a.m[1] - q[1] * k) - Math.hypot(b.m[0] - q[0] * k, b.m[1] - q[1] * k); })[0]; }
          who = [hit];
        }
        var all = [], film = o.film && !pin;
        if (film) {
          who = par.length < 2 ? par : par.filter(function (p) { return (p.see = o.film.see(p, L)); });
          // up to cap cells for those in view on the way down; those seen only on the way
          // back share what is left of the smaller cap2
          var ways = who.filter(function (p) { return p.see === 1; }).length, most = Math.max(1, Math.min(Math.floor(o.film.cap / one.length), Math.max(ways, Math.floor((o.film.cap2 || o.film.cap) / one.length))));
          if (who.length > most) {                           // keep those nearest the pin
            var z = F.to([o.lat, o.lon]).map(function (v) { return v * k; }), d2 = function (c) { return Math.hypot(c.m[0] - z[0], c.m[1] - z[1]); };
            var onWay = ways > most;
            if (!cut || (onWay && !cut.onWay)) cut = { L: L, onWay: onWay };
            var keep = new Set(who.slice().sort(function (a, b) { return a.see - b.see || d2(a) - d2(b); }).slice(0, most)); who = who.filter(function (p) { return keep.has(p); });
          }
          // The split sweeps over the cells in view, and separately over the rest.
          [1, 2].forEach(function (w) { var l = who.filter(function (p) { return (p.see || 1) === w; }); l.forEach(function (p, j) { p.g = [j / l.length, (j + 1) / l.length]; }); });
        }
        who.forEach(function (p) {
          p.covered = !film && who.length < par.length ? 'one' : 'all';
          (p === par[0] ? one : sub(p)).forEach(function (c) { c.up = p; c.fill = g.four ? c.s : (c.s % 2) + 2 * (p.fill % 2); all.push(c); });
        });
        sets[L] = all.map(function (c, i) { return prep(c, L, i); });
      }

      if (cut) notes.push(cut.onWay ? 'There are too many cells to split them all, so from ' + g.levelName(cut.L) + ' those furthest from the pin stay whole.' :
        'On the way back out, only the cells nearest the pin still show ' + g.levelName(cut.L) + (cut.L === Ls[Ls.length - 1] ? '.' : ' and finer.'));

      // Neighbours of the start cell: step a little out over every side and corner.
      var near = [], world = false, seen = {}; seen[root.k] = 1;
      if (o.neighbours !== false) {
        var R = sets[Ls[0]][0], out = [];
        R.P.forEach(function (p, i) { var b = R.P[(i + 1) % R.P.length]; out.push(p, [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2]); });
        if (A) { world = A.world(Ls[0], o.film && o.film.fade && Ls[0] <= Math.max(1, g.min) ? 2100 : 64); near = (world ? world.filter(function (c) { return c.di || c.dj; }) : A.near(Ls[0])).map(function (c) { return prep(c, Ls[0], 0); }); world = !!world; if (world && o.film && o.film.fade) root.fill = g.four ? root.s : root.s % 2; }
        else out.forEach(function (p) {
          var v = [R.m[0] + (p[0] - R.m[0]) * 1.08, R.m[1] + (p[1] - R.m[1]) * 1.08], ll = F.from([v[0] / k, v[1] / k]);
          var c = null; try { c = g.at(ll[0], ll[1], Ls[0]); } catch (e) {}
          if (c && !seen[c.k]) { seen[c.k] = 1; near.push(prep(c, Ls[0], 0)); }
        });
      }
    } finally { g.hold = false; }

    // Units: what grows and shrinks together.
    var units = [];
    Ls.forEach(function (L, rank) {
      var cs = sets[L], N = cs.length, groups = [];
      if (o.film && cs.some(function (c) { return c.up && c.up.g; }) || o.film && !rank) return filmed(L, rank, cs);
      if (N <= 64) groups = cs.map(function (c) { return [c]; });
      else {
        var ups = {}, order = [];
        cs.forEach(function (c) { var u = c.up ? c.up.k : ''; if (!ups[u]) { ups[u] = []; order.push(u); } ups[u].push(c); });
        var runs = order.map(function (u) { return ups[u]; });
        if (runs.length < 2 || runs.length > 64) {           // no useful parents: runs of cells in order
          var size = runs.length > 64 ? runs[0].length * Math.ceil(runs.length / 48) : Math.max(1, Math.round(N / 48)); runs = [];
          for (var i = 0; i < N; i += size) runs.push(cs.slice(i, i + size));
        }
        runs.forEach(function (r) {                          // the one cell that splits stands alone
          var a = r.filter(function (c) { return c.covered !== 'one'; }), b = r.filter(function (c) { return c.covered === 'one'; });
          if (a.length) groups.push(a); if (b.length) groups.push(b);
        });
      }
      groups.forEach(function (cells) {
        var x = 0, y = 0; cells.forEach(function (c) { x += c.m[0]; y += c.m[1]; });
        var one = cells[0].covered === 'one';
        units.push({ L: L, rank: rank, cells: cells, covered: !!cells[0].covered, o: [x / cells.length, y / cells.length],
          f0: one ? 0 : cells[0].i0 / N, f1: one ? 1 : (cells[cells.length - 1].i0 + 1) / N });
      });
    });

    /* The video's units. Cells grow in as their parent's block, or one by one when there
       is only one parent; each cell that splits gives way by itself, at its own time (g). */
    function filmed(L, rank, cs) {
      var N = cs.length, blocks = new Map();
      cs.forEach(function (c) { var l = blocks.get(c.up); if (l) l.push(c); else blocks.set(c.up, [c]); });
      blocks.forEach(function (b, up) {
        var x = 0, y = 0, plain = b.filter(function (c) { return !c.g; }); b.forEach(function (c) { x += c.m[0] / b.length; y += c.m[1] / b.length; });
        var add = function (cells, i) {
          var lone = blocks.size === 1;
          units.push({ L: L, rank: rank, cells: cells, covered: !!cells[0].covered, o: lone ? cells[0].m : [x, y], o2: cells.length === 1 ? cells[0].m : null, g: cells[0].g,
            f0: lone ? i / N : up.g[0], f1: lone ? (i + 1) / N : up.g[1] });
        };
        if (blocks.size === 1) b.forEach(function (c, i) { add([c], i); });
        else { b.forEach(function (c) { if (c.g) add([c]); }); if (plain.length) add(plain); }
      });
    }

    // The timeline, then each unit's keys.
    var t = 0, D = Math.max(o.exact ? 0.002 : 0.4, o.split == null ? 2 : o.split), S = steps, many = S.some(function (s) { return s.level !== S[0].level || (s.code || 0) !== (S[0].code || 0); }), marks = S.map(function (s, at0) { var m = { level: s.level, code: s.code || 0, from: t, to: t + s.secs }; if (s.none) m.none = true; t += s.secs + (many ? (S[at0 + 1] && S[at0 + 1].gap != null ? S[at0 + 1].gap : D) : 0); return m; });
    var total = Math.max(t, 0.5);
    /* Leaving for nothing, or coming back, in the video: the sweep runs over the cells in
       view, so the wait is the length asked for, and a coarser cell's lines go with the
       last of its cells and return with the first. */
    var sweeps = S.map(function (s, i) {
      var j = (i + 1) % S.length, away = !!S[j].none; if (!o.film || !s.none === !away) return null;
      var L = away ? s.level : S[j].level, at = away ? marks[i].to : marks[j].from, when = new Map(), chain = new Map();
      var leaves = units.filter(function (u) { return u.L === L || (u.L < L && !u.covered); }), lists = [[], []];
      leaves.forEach(function (u) { lists[u.cells.some(function (c) { return o.film.now(c, at); }) ? 0 : 1].push(u); });
      lists.forEach(function (l, off) { l.forEach(function (u, n) {
        var f = n / Math.max(1, l.length - 1); when.set(u, f); if (off) return;
        for (var c = u.cells[0].up; c; c = c.up) { var was = chain.get(c); if (was == null || (away ? f > was : f < was)) chain.set(c, f); }
      }); });
      units.forEach(function (u) { if (!when.has(u) && chain.has(u.cells[0])) when.set(u, chain.get(u.cells[0])); });
      return when;
    });
    units.forEach(function (u) {
      u.plates = {};
      S.forEach(function (s) {
        var m = s.code || 0, vis = function (q) { return (q.code || 0) === m && (u.L === q.level || (u.L < q.level && !u.covered)); };
        if (!u.plates[m] && S.some(vis)) u.plates[m] = keys(vis, u);
      });
      u.line = u.rank ? keys(function (q) { return u.L <= q.level; }, u) : null;
    });
    function keys(vis, u) {
      var K = [[0, vis(S[0]) ? 1 : TINY]];
      if (!many) return K;
      S.forEach(function (s, i) {
        var next = S[(i + 1) % S.length], a = vis(s), b = vis(next), at = marks[i].to;
        if (a === b) return;
        var f = !b ? (u.g && next.level > s.level ? u.g[0] : u.f0) : next.level >= s.level ? u.f0 : u.g ? u.g[1] : u.f1;
        if (sweeps[i] && sweeps[i].has(u)) f = sweeps[i].get(u);
        var t0 = at + D * 0.7 * f;
        if (b) K.push([t0 + D * 0.04, TINY], [t0 + D * 0.3, 1]); else K.push([t0, 1], [t0 + D * 0.12, TINY]);
      });
      K.push([total, K[0][1]]); return K;
    }
    // The frame, neighbours and arrow: last out, first back.
    var still = [[0, S[0].none ? TINY : 1]];
    if (many && shows.length < S.length) {
      S.forEach(function (s, i) {
        var b = !S[(i + 1) % S.length].none, at = marks[i].to; if (!s.none === b) return;
        if (b) still.push([at, TINY], [at + D * 0.22, 1]); else still.push([at + D * 0.78, 1], [at + D, TINY]);
      });
      still.push([total, still[0][1]]);
    }
    var W = Math.sqrt(Math.abs(area(sets[Ls[0]][0].P))), box = [1e9, 1e9, -1e9, -1e9];
    [sets[Ls[0]][0]].concat(near).forEach(function (c) { c.P.forEach(function (p) { box = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])]; }); });
    var layers = [];                                         // one picture for each level and kind of code shown
    Ls.forEach(function (L) { [0, 1, 2, 3].forEach(function (m) { if (units.some(function (u) { return u.L === L && u.plates[m]; })) layers.push({ id: L + (m ? '_' + m : ''), L: L, m: m, rank: Ls.indexOf(L) }); }); });
    if (g.heavy && Ls.length > 1 && S.some(function (s) { return s.code & 2; })) notes.push('Obfuscation never changes the last ' + (g.sep ? 'word' : 'symbol') + ', which is all that fits here, so the cells look the same as without it. A smaller grid such as Alphanumeric shows it better.');
    // Cells wanted while fading: made when first seen, and kept while they may be again.
    var made = new Map(), kept = 0;
    function cellAt(L, i, j) {
      if (L === Ls[0] && !i && !j) return root;
      var M = made.get(L), k = i + ':' + j; if (!M) made.set(L, M = new Map()); var c = M.get(k); if (c) return c;
      c = A.make(L, i, j); c.P = c.at.map(function (p) { return [p[0] * k0, p[1] * k0]; }); if (area(c.P) < 0) c.P.reverse(); c.m = middle(c.P);
      var r = Ls.indexOf(L); c.fill = g.four ? c.s : c.s % 2 + (r > 0 ? 2 * (parity(A.up(c, Ls[r - 1])) % 2) : 0); M.set(k, c); kept++; return c;
    }
    function parity(p) { return cellAt(p.L, p.di, p.dj).s; }
    var k0 = k, ready = A && {
      cells: function (L, Q, most) { return A.view(L, Q.map(function (q) { return [q[0] / k0, q[1] / k0]; }), world ? null : Ls[0], cellAt, most, Ls[0]); },
      tidy: function (L) { if (kept > 9e4) made.forEach(function (M, l) { if (Math.abs(Ls.indexOf(l) - Ls.indexOf(L)) > 2) { kept -= M.size; made.delete(l); } }); }
    };
    return { g: g, o: o, cells: ready ? ready.cells : null, tidy: ready ? ready.tidy : null, world: world, plane: A && A.plane, bend: A && A.bend || (o.exact ? easeTo([F.to([c0[0] + 1, c0[1]])[1] / F.to([c0[0], c0[1] + 1])[0], 0, 0, 1]) : null), under: function (L) { return A ? sets[L].filter(function (c) { return !c.di && !c.dj; })[0] : null; }, layers: layers, anim: many, levels: Ls, sets: sets, root: sets[Ls[0]][0], near: near, units: units, still: still, marks: marks, total: total, factor: k,
             width: W, box: box, centre: c0, frame: F, notes: notes, count: Ls.reduce(function (a, L) { return a + sets[L].length; }, 0) };
  }
  function scaleAt(K, t) {
    if (t <= K[0][0]) return K[0][1];
    for (var i = 1; i < K.length; i++) if (t <= K[i][0]) { var a = K[i - 1], b = K[i]; return b[0] === a[0] ? b[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
    return K[K.length - 1][1];
  }
  function lineWidth(cellWidth, weight) { return 0.0125 * Math.sqrt(cellWidth) * weight; }

  // ── Labels ───────────────────────────────────────────────────────────
  var FONT = '700 100px -apple-system, "SF Pro Display", Inter, "Segoe UI", Roboto, "Noto Sans", "Noto Sans CJK SC", "Noto Color Emoji", sans-serif';
  // Codes with digits are drawn a character at a time: some fonts, the iPhone's
  // and Inter among them, turn the x in 8x9 into a multiplication sign.
  function apart(l) { return /^[\x20-\x7e]*\d[\x20-\x7e]*$/.test(l) ? chars(l) : [l]; }
  function textWidth(ctx, l) { return apart(l).reduce(function (a, c) { return a + ctx.measureText(c).width; }, 0); }
  function put(ctx, l, y, how) { var x = -textWidth(ctx, l) / 2; ctx.textAlign = 'left'; apart(l).forEach(function (c) { ctx[how](c, x, y); x += ctx.measureText(c).width; }); }
  // Ways to break a code over lines: at its words, or in even runs of characters.
  function breaks(parts, sep, most) {
    var out = [];
    for (var n = 1; n <= Math.min(most, parts.length); n++) {
      var per = Math.ceil(parts.length / n), L = [];
      for (var i = 0; i < parts.length; i += per) L.push(parts.slice(i, i + per).join(sep) + (sep && i + per < parts.length ? sep : ''));
      out.push(L);
    }
    return out;
  }
  function fit(ctx, P, m, lines, up, cap, a) {
    // the largest letter size (in the polygon's units) at which every line is inside P
    var w = lines.map(function (l) { return textWidth(ctx, l) / 100; }), n = lines.length, lo = 0, hi = cap, ca = Math.cos(a), sa = Math.sin(a);
    function ok(s) {
      for (var i = 0; i < n; i++) {
        var y = up + ((n - 1) / 2 - i) * s * 1.12;
        for (var q = 0; q < 4; q++) {
          var x = (q & 1 ? 1 : -1) * w[i] * s / 2, v = y + (q & 2 ? 1 : -1) * s * 0.4;
          var e = x * ca + v * sa, nn = -x * sa + v * ca;    // turned clockwise by a
          if (!inside(P, m[0] + e / 0.9, m[1] + nn / 0.9)) return false;
        }
      }
      return true;
    }
    if (ok(hi)) return hi;
    for (var i = 0; i < 18; i++) { var mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    return lo;
  }
  function best(ctx, P, m, options, up, cap, a) {
    var b = { s: 0, lines: [] };
    options.forEach(function (l) { var s = fit(ctx, P, m, l, up, cap, a); if (s > b.s * 1.08) b = { s: s, lines: l }; });
    return b;
  }
  function pieces(sc, c, m) {
    c = display(sc.g, c, m); var g = sc.g, w = g.words ? g.words(c) : null;
    if (w && g.gap) return breaks(w, g.gap, 5);
    var code = w ? w.join('') : g.code(c); if (/\s/.test(code)) return breaks(code.split(/\s+/), ' ', 4);
    var ch = chars(code), out = [[code]];
    [2, 3].forEach(function (n) { if (ch.length >= 8 * n) { var per = Math.ceil(ch.length / n), L = []; for (var i = 0; i < ch.length; i += per) L.push(ch.slice(i, i + per).join('')); out.push(L); } });
    return out;
  }

  /* A cell's labels: [{ s: letter size in metres, lines, up: metres north of its middle }].
     sharp: pixels a metre in the picture, for leaving out what would be too small.
     lite: only the big label, while the whole code would be too small to see. */
  function labels(x, sc, look, c, big, k, sharp, lite) {
    var P = c.P, m = c.m, side = Math.sqrt(area(P)), a = look.turn || 0, out = [], solo = !k.full || !look.big;
    var add = function (b, up) { if (b.lines.length) out.push({ s: b.s, lines: b.lines, up: up }); };
    x.save(); x.font = FONT;
    if (!k.L && sc.g.words) return x.restore(), out;         // the whole world, before any words
    if (!k.rank) {
      if (look.big || look.small) { add(best(x, P, m, pieces(sc, c, k.mode), side * 0.05, side * 0.3, a), side * 0.05); }
      if (!sc.o.tour && (!sc.world || c === sc.root)) add(best(x, P, m, [[sc.g.levelName(k.L) + ['', ', passphrase', ', obfuscated', ', passphrase + obfuscated'][k.mode]]], -side * 0.3, side * 0.07, a), -side * 0.3);
    } else if (k.whole) add(best(x, P, m, pieces(sc, c, k.mode), 0, side * 0.45, a), 0);
    else {
      if (look.big) add(best(x, P, m, breaks(big.split(sc.g.gap || ' '), sc.g.gap || ' ', 3), solo ? 0 : side * 0.13, side * (solo ? 0.6 : 0.42), a), solo ? 0 : side * 0.13);
      if (k.film && k.full && look.big && lite) return x.restore(), out;
      if (k.film && k.full && look.big) {
        // A long code over several lines hangs from a fixed height, clear of the letter above.
        var top = null; pieces(sc, c, k.mode).forEach(function (l) {
          for (var z = side * 0.1, i = 0; i < 30; i++, z *= 0.93) { var up = -side * 0.14 - z * (0.45 + 0.56 * (l.length - 1)); if (l.length < 2) up = Math.min(up, -side * 0.2); if (fit(x, P, m, l, up, z, a) === z) break; }
          if (i < 30 && (!top || z > top.s * 1.08)) top = { s: z, lines: l, up: up };
        });
        if (top) add(top, top.up);
      } else if (k.full) { var s = best(x, P, m, pieces(sc, c, k.mode), look.big ? -side * 0.2 : 0, side * (look.big ? 0.1 : 0.4), a); if (s.s * sharp > 7) add(s, look.big ? -side * 0.2 : 0); }
    }
    x.restore(); return out;
  }
  // Draws one label, with the canvas set to metres and its origin at the cell's middle.
  // z: pixels a metre, for a canvas set to pixels.
  function letter(x, b, look, z) {
    z = b.s * (z || 1) / 100; x.save(); x.rotate(look.turn || 0); x.scale(z, z);
    x.font = FONT; x.textBaseline = 'middle';
    b.lines.forEach(function (l, i) {
      var yy = -b.up * 100 / b.s - ((b.lines.length - 1) / 2 - i) * 112 + 6;
      if (look.halo) { x.strokeStyle = look.halo; x.lineWidth = 16; x.lineJoin = 'round'; put(x, l, yy, 'strokeText'); }
      x.fillStyle = look.text; put(x, l, yy, 'fillText');
    });
    x.restore();
  }
  /* Every cell's labels as letters, for the video: get(cell, kind of code), worked out
     when first needed. Every cell carries its whole code here, however many there are;
     quick, for the small preview, leaves that out where obfuscation makes it slow. */
  function inks(sc, look, quick) {
    var x = document.createElement('canvas').getContext('2d'), all = new WeakMap(), how = {};
    sc.layers.forEach(function (Y) {
      var cs = sc.sets[Y.L], whole = Y.rank && Y.m & 2 && !sc.g.heavy && look.big, dl = Y.rank ? Y.L - sc.levels[Y.rank - 1] : 0;
      var k = { L: Y.L, film: !!sc.o.film, rank: Y.rank, mode: Y.m, whole: whole, full: !whole && look.small && (sc.o.film && !(quick && sc.g.heavy && Y.m & 2) || cs.length <= 256 || !Y.rank) };
      how[Y.id] = function (c, lite) {
        // The cells that make up the world map are lettered to fit them as that map shows them.
        if (sc.world && !Y.rank && sc.bend && !sc.plane) { var kx = sc.bend(1e9)[0], real = c; c = Object.create(real); c.P = real.P.map(function (p) { return [p[0] * kx, p[1]]; }); c.m = [real.m[0] * kx, real.m[1]]; }
        var ys = c.P.map(function (p) { return p[1]; }), h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
        return labels(x, sc, look, c, Y.rank && !whole ? sc.g.tail(display(sc.g, c, Y.m), dl) : null, k, 512 / h, lite);
      };
    });
    return { get: function (c, m, lite) {
      var o = all.get(c); if (!o) all.set(c, o = {});
      var q = lite && !o[m] ? m + 'b' : m; return o[q] || (o[q] = how[c.L + (m ? '_' + m : '')](c, lite));
    } };
  }

  /* One picture per level, holding each different cell once. look: { fills: [4 colours],
     opacity, text, halo ('' for none), big, small (booleans), turn: label turn, radians
     clockwise from the grid's north }. quality 1 for the file, less for the preview. */
  function atlases(sc, look, quality) {
    var out = {};
    sc.layers.forEach(function (Y) {
      var L = Y.L, rank = Y.rank, mode = Y.m, cs = sc.sets[L], dl = rank ? L - sc.levels[rank - 1] : 0, tiles = {}, list = [];
      var whole = rank && mode & 2 && !sc.g.heavy && look.big, full = !whole && look.small && (cs.length <= 256 || !rank), tile = tiled(sc, look, L), paper = papered(sc, look, L);
      cs.forEach(function (c) {
        var A = Math.sqrt(area(c.P)), sig = c.P.map(function (p) { return Math.round((p[0] - c.m[0]) / A * 60) + ',' + Math.round((p[1] - c.m[1]) / A * 60); }).join(' ');
        var big = rank && !whole ? sc.g.tail(display(sc.g, c, mode), dl) : null, key = [rank && !whole ? big : c.k, full || tile ? c.k : '', c.fill, sig].join('|');
        if (!tiles[key]) { tiles[key] = { c: c, big: big, n: list.length }; list.push(tiles[key]); }
        (c.tiles = c.tiles || {})[mode] = tiles[key];
      });
      var n = list.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      var px = Math.max(40, Math.round(Math.min(n === 1 ? 1536 : full || whole || tile ? 512 : 192, 4096 / cols) * (quality || 1)));
      var cv = document.createElement('canvas'); cv.width = cols * px; cv.height = rows * px;
      var x = cv.getContext('2d'), tmp = document.createElement('canvas'); tmp.width = tmp.height = px;
      var y = tmp.getContext('2d'); x.font = FONT;
      list.forEach(function (t) {
        var c = t.c, P = c.P, m = c.m, X = P.map(function (p) { return p[0]; }), Y = P.map(function (p) { return p[1]; });
        var x0 = Math.min.apply(null, X), x1 = Math.max.apply(null, X), y0 = Math.min.apply(null, Y), y1 = Math.max.apply(null, Y), w = x1 - x0, h = y1 - y0;
        t.u = t.n % cols * px; t.v = Math.floor(t.n / cols) * px; t.px = px;
        if (look.opacity > 0 || paper) {
          // a little over the edge, so the cut-out never shows a fringe
          y.clearRect(0, 0, px, px); y.fillStyle = paper ? paperOf(look) : look.fills[c.fill % 4]; y.beginPath();
          P.forEach(function (p) { y.lineTo((m[0] + (p[0] - m[0]) * (1 + 6 / px) - x0) / w * px, (y1 - m[1] - (p[1] - m[1]) * (1 + 6 / px)) / h * px); }); y.fill();
          x.globalAlpha = paper ? 1 : look.opacity; x.drawImage(tmp, t.u, t.v); x.globalAlpha = 1;
        }
        x.save(); x.beginPath(); x.rect(t.u, t.v, px, px); x.clip();
        x.translate(t.u, t.v); x.scale(px / w, px / h); x.translate(m[0] - x0, y1 - m[1]);
        if (tile) stamp(x, sc, c, mode, look, px / Math.min(w, h), 0); else labels(x, sc, look, c, t.big, { L: L, rank: rank, mode: mode, whole: whole, full: full }, px / h).forEach(function (b) { letter(x, b, look); });
        x.restore();
        t.box = [x0 - m[0], y0 - m[1], x1 - m[0], y1 - m[1]];
      });
      out[Y.id] = cv;
    });
    return out;
  }

  // ── Flat shapes for the lines ────────────────────────────────────────
  function strip(p, q, w) {
    var dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), ex = dx / l * w / 2, ey = dy / l * w / 2;
    return [[p[0] - ex + ey, p[1] - ey - ex], [q[0] + ex + ey, q[1] + ey - ex], [q[0] + ex - ey, q[1] + ey + ex], [p[0] - ex - ey, p[1] - ey + ex]];
  }
  function outline(cells, w) {                               // each shared side once
    var seen = {}, out = [], r = function (v) { return Math.round(v * 2e3 / 1); };
    cells.forEach(function (c) { c.P.forEach(function (p, i) {
      var q = c.P[(i + 1) % c.P.length], a = r(p[0]) + ',' + r(p[1]), b = r(q[0]) + ',' + r(q[1]), key = a < b ? a + ';' + b : b + ';' + a;
      if (!seen[key]) { seen[key] = 1; out.push(strip(p, q, w)); }
    }); });
    return out;
  }
  function fixed(sc, weight) {
    var W = sc.width, B = sc.box, x = 0, y = -1e9;
    [sc.root].concat(sc.near).forEach(function (c) { c.P.forEach(function (p) { if (p[1] > y + 1e-6 * W) { y = p[1]; x = p[0]; } }); });
    var flat = [sc.root].concat(sc.near).reduce(function (a, c) { return a.concat(c.P.filter(function (p) { return p[1] > y - 0.01 * W; })); }, []);
    x = flat.length > 1 ? (Math.min.apply(null, flat.map(function (p) { return p[0]; })) + Math.max.apply(null, flat.map(function (p) { return p[0]; }))) / 2 : x;
    var a = W * 0.09, b = y + W * 0.06, n = b + W * 0.27, h = W * 0.13, t = W * 0.028;
    return { frame: outline([sc.root], lineWidth(W, weight) * 1.7), near: outline(sc.near, lineWidth(W, weight)),
      north: [[[x - a, b], [x, b + a * 0.55], [x, b + a * 2.4]], [[x, b + a * 0.55], [x + a, b], [x, b + a * 2.4]],
        strip([x - h / 2, n], [x - h / 2, n + h], t), strip([x + h / 2, n], [x + h / 2, n + h], t), strip([x - h / 2, n + h], [x + h / 2, n], t)], top: n + h, box: B };
  }

  // ── USDZ ─────────────────────────────────────────────────────────────
  function num(v) { return String(+v.toFixed(5)); }
  function lin(hex) { return [1, 3, 5].map(function (i) { var c = parseInt(hex.substr(i, 2), 16) / 255; return num(c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); }).join(', '); }

  /* look adds: line, frame (colours), weight. pose: turn and facing, degrees. */
  function usda(sc, look, pose, files) {
    var a = (pose.turn - pose.facing) * D2R, ca = Math.cos(a), sa = Math.sin(a), out = [], w = function (s) { out.push(s); };
    var X = function (p, y) { return '(' + num(p[0] * ca + p[1] * sa) + ', ' + num(y) + ', ' + num(p[0] * sa - p[1] * ca) + ')'; };
    var anim = sc.anim;
    w('#usda 1.0\n(\n  defaultPrim = "Root"\n  metersPerUnit = 1\n  upAxis = "Y"' + (anim ? '\n  startTimeCode = 0\n  endTimeCode = ' + Math.round(sc.total * FPS) + '\n  timeCodesPerSecond = ' + FPS + '\n  framesPerSecond = ' + FPS : '') + '\n)\n');
    w('def Xform "Root" (\n  prepend apiSchemas = ["Preliminary_AnchoringAPI"]\n)\n{');
    w('uniform token preliminary:anchoring:type = "plane"\nuniform token preliminary:planeAnchoring:alignment = "horizontal"');
    w('def Scope "Materials"\n{');
    function plain(n, hex) {
      w('def Material "' + n + '"\n{\ntoken outputs:surface.connect = </Root/Materials/' + n + '/S.outputs:surface>\ndef Shader "S"\n{\nuniform token info:id = "UsdPreviewSurface"\ncolor3f inputs:diffuseColor = (0, 0, 0)\ncolor3f inputs:emissiveColor = (' + lin(hex) + ')\nfloat inputs:roughness = 1\nfloat inputs:metallic = 0\ntoken outputs:surface\n}\n}');
    }
    plain('Line', look.line); plain('Frame', look.frame);
    sc.layers.forEach(function (Y) {
      var L = Y.id, p = '/Root/Materials/L' + L;
      w('def Material "L' + L + '"\n{\ntoken outputs:surface.connect = <' + p + '/S.outputs:surface>\ndef Shader "S"\n{\nuniform token info:id = "UsdPreviewSurface"\ncolor3f inputs:diffuseColor = (0, 0, 0)\ncolor3f inputs:emissiveColor.connect = <' + p + '/T.outputs:rgb>\nfloat inputs:opacity.connect = <' + p + '/A.outputs:r>\nfloat inputs:roughness = 1\nfloat inputs:metallic = 0\ntoken outputs:surface\n}');
      w('def Shader "R"\n{\nuniform token info:id = "UsdPrimvarReader_float2"\nstring inputs:varname = "st"\nfloat2 outputs:result\n}');
      w('def Shader "T"\n{\nuniform token info:id = "UsdUVTexture"\nasset inputs:file = @' + files[L].name + '@\nfloat2 inputs:st.connect = <' + p + '/R.outputs:result>\ntoken inputs:sourceColorSpace = "sRGB"\ntoken inputs:wrapS = "clamp"\ntoken inputs:wrapT = "clamp"\nfloat3 outputs:rgb\n}');
      w('def Shader "A"\n{\nuniform token info:id = "UsdUVTexture"\nasset inputs:file = @' + files[L].alpha + '@\nfloat2 inputs:st.connect = <' + p + '/R.outputs:result>\ntoken inputs:sourceColorSpace = "raw"\ntoken inputs:wrapS = "clamp"\ntoken inputs:wrapT = "clamp"\nfloat outputs:r\n}\n}');
    });
    w('}');
    function mesh(name, mat, polys, y, o, uvs) {
      if (!polys.length) return;
      var pts = [], idx = [], n = 0, lo = [1e9, 1e9], hi = [-1e9, -1e9];
      polys.forEach(function (P) {
        P.forEach(function (p) { var q = [p[0] - o[0], p[1] - o[1]], ex = q[0] * ca + q[1] * sa, ez = q[0] * sa - q[1] * ca; pts.push(X(q, y)); lo = [Math.min(lo[0], ex), Math.min(lo[1], ez)]; hi = [Math.max(hi[0], ex), Math.max(hi[1], ez)]; });
        for (var i = 1; i < P.length - 1; i++) idx.push(n, n + i, n + i + 1);
        n += P.length;
      });
      w('def Mesh "' + name + '" (\n  prepend apiSchemas = ["MaterialBindingAPI"]\n)\n{\nuniform bool doubleSided = 1\nuniform token subdivisionScheme = "none"\nrel material:binding = </Root/Materials/' + mat + '>');
      w('float3[] extent = [(' + num(lo[0]) + ', ' + num(y) + ', ' + num(lo[1]) + '), (' + num(hi[0]) + ', ' + num(y) + ', ' + num(hi[1]) + ')]');
      w('int[] faceVertexCounts = [' + new Array(idx.length / 3).fill(3).join(', ') + ']\nint[] faceVertexIndices = [' + idx.join(', ') + ']\npoint3f[] points = [' + pts.join(', ') + ']');
      w('normal3f[] normals = [' + new Array(n).fill('(0, 1, 0)').join(', ') + '] (\n  interpolation = "vertex"\n)');
      if (uvs) w('texCoord2f[] primvars:st = [' + uvs.join(', ') + '] (\n  interpolation = "vertex"\n)');
      w('}');
    }
    function xform(name, o, K, inner) {
      w('def Xform "' + name + '"\n{\ndouble3 xformOp:translate = ' + X(o, 0));
      if (K.length > 1) w('float3 xformOp:scale.timeSamples = {\n' + K.map(function (k) { var s = num(k[1]); return num(k[0] * FPS) + ': (' + s + ', ' + s + ', ' + s + ')'; }).join(',\n') + '\n}');
      else w('float3 xformOp:scale = (1, 1, 1)');
      w('uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:scale"]'); inner(); w('}');
    }
    var fx = fixed(sc, look.weight), H = Math.min(1, Math.max(0.15, sc.width / 2)) * 0.001, Z = [0, 0];
    function kept() { mesh('Neighbours', 'Line', fx.near, 7 * H, Z); mesh('Frame', 'Frame', fx.frame, 15 * H, Z); if (sc.o.north !== false) mesh('North', 'Frame', fx.north, 12 * H, Z); }
    if (sc.still.length > 1) { Z = sc.root.m; xform('Fixed', Z, sc.still, kept); }
    else { w('def Xform "Fixed"\n{'); kept(); w('}'); }
    sc.units.forEach(function (u, i) {
      var r = u.rank;
      if (look.opacity > 0 || look.big || look.small) Object.keys(u.plates).forEach(function (md) { var id = u.L + (+md ? '_' + md : ''), at = files[id]; xform('Cells_' + i + '_' + md, u.o, u.plates[md], function () {
        var uv = [];
        u.cells.forEach(function (c) { var T = c.tiles[md], b = T.box, q = T.px; c.P.forEach(function (p) {
          var s = (T.u + 1 + (p[0] - c.m[0] - b[0]) / (b[2] - b[0]) * (q - 2)) / at.w, t = 1 - (T.v + 1 + (b[3] - p[1] + c.m[1]) / (b[3] - b[1]) * (q - 2)) / at.h;
          uv.push('(' + (+s.toFixed(6)) + ', ' + (+t.toFixed(6)) + ')'); }); });
        mesh('Plate', 'L' + id, u.cells.map(function (c) { return c.P; }), (3 + r * 0.5 + md * 0.12) * H, u.o, uv);
      }); });
      if (u.line) xform('Lines_' + i, u.o, u.line, function () { mesh('Line', 'Line', outline(u.cells, lineWidth(Math.sqrt(area(u.cells[0].P)), look.weight)), (11.5 - r * 0.5) * H, u.o); });
    });
    w('}\n'); return out.join('\n');
  }

  var CRC = null;
  function crc(b) {
    if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c; } }
    var r = -1; for (var i = 0; i < b.length; i++) r = CRC[(r ^ b[i]) & 255] ^ (r >>> 8); return (r ^ -1) >>> 0;
  }
  // A USDZ is a zip with nothing compressed and every file starting on a 64-byte boundary.
  function zip(files) {
    var parts = [], dir = [], at = 0, E = new TextEncoder();
    files.forEach(function (f) {
      var n = E.encode(f.name), pad = (64 - (at + 30 + n.length) % 64) % 64; if (pad && pad < 4) pad += 64;
      var h = new DataView(new ArrayBuffer(30)), c = crc(f.data);
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 10, true); h.setUint16(12, 0x5b9b, true); h.setUint32(14, c, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, n.length, true); h.setUint16(28, pad, true);
      var x = new Uint8Array(pad); if (pad) { new DataView(x.buffer).setUint16(0, 0x1986, true); new DataView(x.buffer).setUint16(2, pad - 4, true); }
      var d = new DataView(new ArrayBuffer(46));
      d.setUint32(0, 0x02014b50, true); d.setUint16(4, 10, true); d.setUint16(6, 10, true); d.setUint16(14, 0x5b9b, true); d.setUint32(16, c, true); d.setUint32(20, f.data.length, true); d.setUint32(24, f.data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, at, true);
      dir.push(new Uint8Array(d.buffer), n); parts.push(new Uint8Array(h.buffer), n, x, f.data); at += 30 + n.length + pad + f.data.length;
    });
    var len = dir.reduce(function (a, b) { return a + b.length; }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, len, true); e.setUint32(16, at, true);
    return new Blob(parts.concat(dir, new Uint8Array(e.buffer)), { type: 'model/vnd.usdz+zip' });
  }
  /* Splits a picture in two, a band at a time to spare a phone's memory: returns its
     opacity as grey, and leaves its colours solid. Where it was clear it takes the
     labels' own edge colour, so they get no fringe. */
  function split(cv, edge) {
    var W = cv.width, H = cv.height, g = document.createElement('canvas'); g.width = W; g.height = H;
    var x = cv.getContext('2d'), y = g.getContext('2d'), e = [1, 3, 5].map(function (i) { return parseInt(edge.substr(i, 2), 16); });
    for (var t = 0; t < H; t += 256) {
      var h = Math.min(256, H - t), c = x.getImageData(0, t, W, h), a = y.createImageData(W, h), C = c.data, A = a.data;
      for (var i = 0; i < C.length; i += 4) {
        var o = C[i + 3];
        A[i] = A[i + 1] = A[i + 2] = o; A[i + 3] = 255;
        if (o < 24) { C[i] = e[0]; C[i + 1] = e[1]; C[i + 2] = e[2]; }
        C[i + 3] = 255;
      }
      x.putImageData(c, 0, t); y.putImageData(a, 0, t);
    }
    return g;
  }
  function png(cv) {
    return new Promise(function (ok, no) { cv.toBlob(function (b) { b ? ok(b) : no(new Error('This device ran out of room for the labels. Try fewer levels.')); }, 'image/png'); })
      .then(function (b) { return b.arrayBuffer(); }).then(function (b) { cv.width = cv.height = 0; return new Uint8Array(b); });
  }
  function usdz(sc, look, pose) {
    var cv = atlases(sc, look, 1), files = {}, list = [];
    return sc.layers.reduce(function (p, Y) {
      var L = Y.id;
      return p.then(function () {
        files[L] = { name: 'level' + L + '.png', alpha: 'level' + L + 'a.png', w: cv[L].width, h: cv[L].height };
        return png(split(cv[L], look.halo || look.text));
      }).then(function (d) { list.push({ name: files[L].alpha, data: d }); return png(cv[L]); })
        .then(function (d) { list.push({ name: files[L].name, data: d }); });
    }, Promise.resolve()).then(function () {
      return zip([{ name: 'model.usda', data: new TextEncoder().encode(usda(sc, look, pose, files)) }].concat(list));
    });
  }

  // ── Drawing, for the preview and stills ──────────────────────────────
  /* Draws the scene at time t: s pixels a metre, (cx, cy) where the start cell's
     centre goes, a the turn in radians clockwise. */
  function draw(ctx, sc, cv, look, t, s, cx, cy, a) {
    var fx = sc.fx && sc.fxw === look.weight ? sc.fx : (sc.fxw = look.weight, sc.fx = fixed(sc, look.weight));
    function polys(list, colour) { ctx.fillStyle = colour; ctx.beginPath(); list.forEach(function (P) { P.forEach(function (p, i) { i ? ctx.lineTo(p[0], -p[1]) : ctx.moveTo(p[0], -p[1]); }); ctx.closePath(); }); ctx.fill('nonzero'); }
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.scale(s, s);
    // The fixed parts close up about the start cell's middle when a step shows nothing.
    var sv = scaleAt(sc.still, t), rm = sc.root.m;
    function kept(paint) { if (sv < 0.01) return; ctx.save(); ctx.translate(rm[0], -rm[1]); ctx.scale(sv, sv); ctx.translate(-rm[0], rm[1]); paint(); ctx.restore(); }
    kept(function () { polys(fx.near, look.line); });
    sc.units.forEach(function (u) {
      Object.keys(u.plates).forEach(function (md) {
      var v = scaleAt(u.plates[md], t); if (v < 0.01) return;
      ctx.save(); ctx.translate(u.o[0], -u.o[1]); ctx.scale(v, v);
      u.cells.forEach(function (c) { var T = c.tiles[md], b = T.box; ctx.drawImage(cv[u.L + (+md ? '_' + md : '')], T.u, T.v, T.px, T.px, c.m[0] - u.o[0] + b[0], -(c.m[1] - u.o[1]) - b[3], b[2] - b[0], b[3] - b[1]); });
      ctx.restore(); });
    });
    for (var r = sc.levels.length - 1; r > 0; r--) sc.units.forEach(function (u) {
      if (u.rank !== r) return; var v = scaleAt(u.line, t); if (v < 0.01) return;
      var full = lineWidth(Math.sqrt(area(u.cells[0].P)), look.weight);
      u.lp = u.lw === look.weight ? u.lp : (u.lw = look.weight, outline(u.cells, full));
      ctx.save(); ctx.translate(u.o[0], -u.o[1]); ctx.scale(v, v); ctx.translate(-u.o[0], u.o[1]); polys(u.lp, look.line); ctx.restore();
    });
    kept(function () {
    polys(fx.frame, look.frame);
    if (sc.o.north !== false) polys(fx.north, look.frame);
    });
    ctx.restore();
  }

  /* The video's drawing. Everything is worked out here in pixels, in doubles, and cut to
     the frame before the canvas sees it: a dive passes edges 1e40 pixels long.
     v: { x, y: metres in the middle of the frame, s: pixels a metre }. */
  /* How metres land in the frame: { x, y, s, W, H, m: [a, b, c, d] taking metres east and
     north to right and down, wide: metres of ground across it, bend }. */
  function sight(sc, v, W, H, a) {
    var ca = Math.cos(a), sa = Math.sin(a), wide = W / v.s / sc.factor, B = sc.bend ? sc.bend(wide) : [1, 0, 0, 1];
    return { x: v.x, y: v.y, s: v.s, W: W, H: H, bend: B, wide: wide, m: [ca * B[0] + sa * B[2], ca * B[1] + sa * B[3], sa * B[0] - ca * B[2], sa * B[1] - ca * B[3]] };
  }
  // Keeps drawing to the cells, where they cover the whole world.
  function globe(ctx, sc, V) {
    ctx.beginPath(); [sc.root].concat(sc.near).forEach(function (c) { c.P.forEach(function (p, i) {
      var x = p[0] - V.x, y = p[1] - V.y, lim = 1e6; ctx[i ? 'lineTo' : 'moveTo'](Math.max(-lim, Math.min(lim, V.W / 2 + (V.m[0] * x + V.m[1] * y) * V.s)), Math.max(-lim, Math.min(lim, V.H / 2 + (V.m[2] * x + V.m[3] * y) * V.s)));
    }); ctx.closePath(); }); ctx.clip();
  }
  function shoot(ctx, sc, ink, look, t, v, W, H, a, map, stage) {
    var ca = Math.cos(a), sa = Math.sin(a), M = Math.min(W, H), lowest = -1e9, pad = 80;
    if (sc.fxw !== look.weight || !sc.fx) { sc.fxw = look.weight; sc.fx = fixed(sc, look.weight); }
    // Is a split under way between two levels at or below a cell's own? Then the cell is
    // giving way to its children, about its own middle.
    sc.marks.forEach(function (m, i) { var n = sc.marks[(i + 1) % sc.marks.length], end = i + 1 < sc.marks.length ? n.from : sc.total; if (t >= m.to && t < end) lowest = Math.min(m.level, n.level); });
    var V = sight(sc, v, W, H, a), B = V.bend, m0 = V.m[0], m1 = V.m[1], m2 = V.m[2], m3 = V.m[3];
    var stretch = sc.bend ? Math.max(1, Math.hypot(B[0], B[1], B[2], B[3]) / Math.SQRT2 * 1.42) : 1;   // the most a length can grow in the bend
    function pix(p, o, z) { var x = (z === 1 ? p[0] : o[0] + (p[0] - o[0]) * z) - v.x, y = (z === 1 ? p[1] : o[1] + (p[1] - o[1]) * z) - v.y;   // at full size o, which may be far off, would only cost digits
      return [W / 2 + (m0 * x + m1 * y) * v.s, H / 2 + (m2 * x + m3 * y) * v.s]; }
    function off(q, r) { return !(q[0] > -r && q[1] > -r && q[0] < W + r && q[1] < H + r); }
    function far(c) { return stretch * raw(c); }
    function raw(c) { return c.far == null ? (c.far = Math.max.apply(null, c.P.map(function (p) { return Math.hypot(p[0] - c.m[0], p[1] - c.m[1]); }))) : c.far; }
    function wideOf(c) { return c.wd == null ? (c.wd = Math.sqrt(area(c.P))) : c.wd; }
    function cut(Q) {                                         // a polygon, to a little beyond the frame
      [[0, -pad, 1], [0, W + pad, -1], [1, -pad, 1], [1, H + pad, -1]].forEach(function (e) {
        var k = e[0], out = []; Q.forEach(function (p, i) {
          var q = Q[(i + 1) % Q.length], A = (p[k] - e[1]) * e[2] >= 0, B = (q[k] - e[1]) * e[2] >= 0; if (A) out.push(p);
          if (A !== B) { var f = (e[1] - p[k]) / (q[k] - p[k]), w = [0, 0]; w[k] = e[1]; w[1 - k] = p[1 - k] + (q[1 - k] - p[1 - k]) * f; out.push(w); }
        }); Q = out;
      }); return Q;
    }
    function big(Q) { return Q.some(function (p) { return Math.abs(p[0]) > 2e4 || Math.abs(p[1]) > 2e4; }); }
    function trace(Q) { Q.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); if (Q.length) ctx.closePath(); }
    function side(p, q, g) {                                  // one edge of a huge cell, cut to the frame
      var u0 = 0, u1 = 1, d = [q[0] - p[0], q[1] - p[1]], lo = [-g, -g], hi = [W + g, H + g];
      for (var k = 0; k < 2; k++) {
        if (d[k] === 0) { if (p[k] < lo[k] || p[k] > hi[k]) return; continue; }
        var x = (lo[k] - p[k]) / d[k], y = (hi[k] - p[k]) / d[k]; u0 = Math.max(u0, Math.min(x, y)); u1 = Math.min(u1, Math.max(x, y));
      }
      if (u0 >= u1) return;
      // from the nearer end each time, so a long edge keeps its place
      var at = function (u) { return u < 0.5 ? [p[0] + d[0] * u, p[1] + d[1] * u] : [q[0] - d[0] * (1 - u), q[1] - d[1] * (1 - u)]; }, A = at(u0), B = at(u1);
      ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
    }
    /* Lines are true to size in the middle range of sizes, and otherwise held to a share of
       the frame, so that they neither vanish nor cover the labels. Coarser ones are a
       little heavier. */
    function thick(c, z, more) {
      var w = wideOf(c) * v.s * z, k = wideOf(c) / sc.factor, real = 0.0125 * Math.sqrt(Math.min(50, Math.max(0.02, k))) * (k < 0.02 ? k / 0.02 : k > 50 ? k / 50 : 1) * sc.factor * v.s * z;
      var most = M * 0.0045 * (1 + 0.35 * Math.min(3, Math.max(0, Math.log(w / (0.3 * M)) / Math.log(6)))) * (more || 1);
      return look.weight * Math.min(0.08 * w, Math.max(M * 0.0012, Math.min(most, real * (more || 1))));
    }
    function edges(cells, o, z, colour, more) {
      var any = false; ctx.beginPath();
      cells.forEach(function (c) {
        if (off(pix(c.m, o, z), far(c) * v.s * z + 10)) return; any = true;
        var Q = c.P.map(function (p) { return pix(p, o, z); });
        if (!big(Q)) trace(Q); else Q.forEach(function (p, i) { side(p, Q[(i + 1) % Q.length], pad); });
      });
      if (any) { ctx.strokeStyle = colour; ctx.lineWidth = thick(cells[0], z, more); ctx.lineJoin = 'miter'; ctx.stroke(); }
    }
    function plate(c, o, z, alpha, fill) {
      var Q = c.P.map(function (p) { return pix(p, o, z); }); if (big(Q)) Q = cut(Q);
      ctx.globalAlpha = alpha; ctx.fillStyle = fill || look.fills[c.fill % 4]; ctx.beginPath(); trace(Q); ctx.fill();
      // solid cells lap over half a pixel, so nothing shows between them
      if (alpha === 1) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.lineJoin = 'miter'; ctx.stroke(); }
      ctx.globalAlpha = 1; return Q;
    }
    // A cell as its code, on paper. Too wide for the canvas's reach, it is left blank.
    function paint(c, md, o, z, alpha) { if (alpha < 0.004) return; plate(c, o, z, alpha, paperOf(look)); code(c, md, pix(c.m, o, z), z, alpha); }
    function code(c, md, q, z, alpha) {                      // the code alone
      var k = v.s * z; if (alpha < 0.004 || far(c) * k > 2e4) return;
      ctx.save(); ctx.globalAlpha = alpha; ctx.transform(ca * k, sa * k, -sa * k, ca * k, q[0], q[1]); stamp(ctx, sc, c, md, look, k, W * H, B); ctx.restore();
    }
    // Labels fade in between 2 and 4 pixels high, so none pops; fading, one outgrowing the frame goes.
    function words(c, md, q, z, alpha) {
      var R = raw(c) * v.s * z; if (R <= 3 || R >= 30 * M) return;
      if (stage && sc.g.heavy && (md & 2)) { var lim = Math.max(16, 0.03 * M); if (R <= lim) return; alpha *= Math.min(1, (R / lim - 1) * 3); }   // slow to work out, so not while too small to read
      ink.get(c, md, R < 16).forEach(function (b) {
        var px = b.s * v.s * z; if (px <= 2 || (stage && px > 1.2 * M)) return;
        ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(a); ctx.globalAlpha = alpha * Math.min(1, (px - 2) / 2) * (stage ? Math.min(1, (1.2 - px / M) / 0.5) : 1); letter(ctx, b, look, v.s * z); ctx.restore();
      });
    }
    // Coastlines: land behind the grid, a tint of it on the cells, and the coast itself over them.
    var sea = map && map.coast ? map.coast.strength(V.wide) : 0, streets = map && map.streets && !map.under ? map.streets.strength(V.wide) : 0, over = sea || streets;
    function land(alpha, colour) { ctx.globalAlpha = sea * alpha; ctx.fillStyle = colour; ctx.beginPath(); map.coast.trace(ctx, sc, V, true); ctx.fill('evenodd'); if (alpha === 1) { ctx.strokeStyle = colour; ctx.lineWidth = 1; ctx.stroke(); } ctx.globalAlpha = 1; }
    function coast() { ctx.save(); if (sc.world) globe(ctx, sc, V); if (streets) map.streets.lines(ctx, sc, V, map.line, streets); if (!sea) { ctx.restore(); return; } ctx.globalAlpha = sea; ctx.strokeStyle = map.line; ctx.lineWidth = M * 0.0028; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); map.coast.trace(ctx, sc, V, false); ctx.stroke(); ctx.restore(); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (sea && map.land && !(sc.world && stage)) { ctx.save(); if (sc.world) globe(ctx, sc, V); land(1, map.land); ctx.restore(); }
    if (stage) return reveal();
    var sv = scaleAt(sc.still, t), rm = sc.root.m;
    if (over) coast();
    if (sv >= 0.01) edges(sc.near.concat(), rm, sv, look.line);
    // Level by level: cells, then any coast over them, then their labels.
    sc.levels.forEach(function (L, rank) {
      var shown = [], cover = [];
      sc.units.forEach(function (u) {
        if (u.rank !== rank) return;
        Object.keys(u.plates).forEach(function (md) {
          var z = scaleAt(u.plates[md], t); if (z < 0.01) return;
          var o = u.o2 && lowest >= u.L ? u.o2 : u.o;
          u.cells.forEach(function (c) {
            var q = pix(c.m, o, z); if (off(q, far(c) * v.s * z + 2)) return;
            if (papered(sc, look, L)) return paint(c, +md, o, z, 1);
            if (look.opacity > 0) { var Q = plate(c, o, z, look.opacity); if (sea && map.land) cover.push(Q); }
            if (over) shown.push([c, +md, q, z]); else (tiled(sc, look, L) ? code : words)(c, +md, q, z, 1);
          });
        });
      });
      if (!shown.length) return;
      if (cover.length) { ctx.save(); ctx.beginPath(); cover.forEach(trace); ctx.clip(); land(0.3, map.line); ctx.restore(); }
      coast(); shown.forEach(function (s) { (tiled(sc, look, s[0].L) ? code : words)(s[0], s[1], s[2], s[3], 1); });
    });
    for (var r = sc.levels.length - 1; r > 0; r--) sc.units.forEach(function (u) {
      if (u.rank !== r) return; var z = scaleAt(u.line, t); if (z >= 0.01) edges(u.cells, u.o, z, lineOn(look, papered(sc, look, sc.levels[r]), 1));
    });
    if (sv >= 0.01) {
      edges([sc.root], rm, sv, look.frame, 1.7);
      if (sc.o.north !== false && !sc.world) { ctx.fillStyle = look.frame; ctx.beginPath(); sc.fx.north.forEach(function (P) { trace(cut(P.map(function (p) { return pix(p, rm, sv); }))); }); ctx.fill('nonzero'); }
    }
    return sv;

    /* Fading. stage: { i, j: the steps we are between, e: how far, 0 to 1, views, past:
       moves already made, latest first, text: when labels change over, as parts of a move:
       come, new ones fully in; go, bigger ones start to leave; gone, how long that takes }. A finer
       level goes over a coarser one that stays solid beneath it, so nothing shows through. */
    function reveal() {
      var S = sc.marks, p = S[stage.i], q = S[stage.j], ease = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, e = ease(stage.e), Ls = sc.levels;
      var there = (p.none ? 0 : 1) + ((q.none ? 0 : 1) - (p.none ? 0 : 1)) * e, from = p.none ? q : p, to = q.none ? p : q;
      if (there <= 0 || (p.none && q.none)) return 0;
      var hw = W / 2 / v.s, hh = H / 2 / v.s, D = m0 * m3 - m1 * m2, box = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { var X = c[0] * hw, Y = c[1] * hh; return [v.x + (m3 * X - m1 * Y) / D, v.y + (m0 * Y - m2 * X) / D]; });
      var wide = Ls.map(function (L) { return wideOf(sc.under(L) || sc.sets[L][0]); });
      // How far in each level is. One whose cells are still specks waits, unless that is how its own step shows it.
      var lim = Ls.map(function () { return 1; }), on = Ls.map(function (L, r) {
        var x = (L <= from.level ? 1 : 0) + ((L <= to.level ? 1 : 0) - (L <= from.level ? 1 : 0)) * e; if (!r || !x) return x;
        var w = wide[r] * v.s, hi = 0.028 * M, lo = 0.012 * M; S.forEach(function (m, i) { if (m.level === L) { var ws = wide[r] * stage.views[i].s; if (ws * 0.9 < hi) { hi = ws * 0.9; lo = hi / 2; } } });
        return x * (lim[r] = ease(Math.log(w / lo) / Math.log(hi / lo)));
      });
      var top = 0; on.forEach(function (x, r) { if (x > 0.004) top = r; });
      var first = top; while (first > 0 && on[first] < 0.998) first--;
      // Where some cells never split, they stay, label and all, beside those that do.
      var split = null; if (!sc.cells) { first = 0; split = sc.split || (sc.split = new Set([].concat.apply([], Ls.map(function (L) { return sc.sets[L].map(function (c) { return c.up; }); })))); }
      var got = Ls.map(function (L, r) {
        if (r > top) return []; if (sc.cells) return sc.cells(L, box, 7e4) || [];
        return sc.sets[L].filter(function (c) { return !off(pix(c.m, c.m, 1), far(c) * v.s + 2); });
      });
      // Cells of a level as codes: each fades with its level, and from one mode's code to the next.
      var codes = function (r, draw, always) {
        var l = Ls[r], now = from.level === l ? from.code : to.level === l ? to.code : S.filter(function (m) { return m.level === l; })[0].code, next = from.level === l && to.level === l ? to.code : now;
        got[r].forEach(function (c) { var al = ((always || look.opacity < 1) && r < top && (!split || split.has(c)) ? 1 - on[r + 1] : 1) * (r > first ? on[r] : 1); draw(c, now, al); if (next !== now) draw(c, next, al * e); });
      };
      for (var r = first; r <= top; r++) if (papered(sc, look, Ls[r])) codes(r, function (c, md, a) { paint(c, md, c.m, 1, a); }); else if (look.opacity > 0) { got[r].forEach(function (c) { var al = look.opacity < 1 && r < top && (!split || split.has(c)) ? look.opacity * (1 - on[r + 1]) : look.opacity; if (al > 0) plate(c, c.m, 1, al * (r > first ? on[r] : 1)); }); }
      if (over) {
        if (sea && map.land && look.opacity > 0) { ctx.save(); if (sc.world && sc.cells) globe(ctx, sc, V); else { var Q = sc.root.P.map(function (p) { return pix(p, sc.root.m, 1); }); if (big(Q)) Q = cut(Q); ctx.beginPath(); trace(Q); ctx.clip(); } land(0.3, map.line); ctx.restore(); }
        coast();
      }
      for (r = first; r <= top; r++) if (tiled(sc, look, Ls[r]) && !papered(sc, look, Ls[r])) codes(r, function (c, md, a) { code(c, md, pix(c.m, c.m, 1), 1, a); }, true);
      if (!sc.world || !sc.cells) edges(sc.near, sc.root.m, 1, look.line);
      for (r = top; r >= 0; r--) { if (wide[r] * v.s > 300 * M && r < top) break; if (!r && !sc.world) break; ctx.globalAlpha = on[r]; edges(got[r], sc.root.m, 1, lineOn(look, papered(sc, look, Ls[top]), on[top])); }
      ctx.globalAlpha = sc.o.tour ? 0 : sc.world ? 1 - (on[1] || 0) : 1; if (ctx.globalAlpha > 0.01) edges([sc.root], sc.root.m, 1, look.frame, 1.7); ctx.globalAlpha = 1;
      if (sc.o.north !== false && !sc.world) { ctx.fillStyle = look.frame; ctx.beginPath(); sc.fx.north.forEach(function (P) { trace(cut(P.map(function (p) { return pix(p, sc.root.m, 1); }))); }); ctx.fill('nonzero'); }
      // Labels, by how far each move between steps has got: 0 to 1, and on past 1 for one just finished.
      var T = stage.text, show = {}, put = function (m, a) { if (a > 0.01) { var k = m.level + '|' + m.code; show[k] = Math.max(show[k] || 0, a); } };
      var come = function (x) { return ease(x / T.come); }, stay = function (x) { return 1 - ease((x - T.go) / T.gone); };
      if (from.level === to.level) { if (from.code === to.code) put(to, 1); else { put(from, 1 - ease(e / 0.6)); put(to, ease((e - 0.35) / 0.65)); } }
      else if (to.level > from.level) { put(to, come(stage.e)); put(from, stay(stage.e)); }
      else { put(from, come(1 - stage.e)); put(to, 1 - ease((1 - stage.e - Math.min(T.go, Math.max(0, 1 - T.gone))) / T.gone)); }
      if (!p.none) for (var o = 0, low = Math.min(p.level, q.none ? p.level : q.level); o < stage.past.length; o++) {   // ones still leaving from before
        var was = stage.past[o], m = S[was.i]; if (m.none || S[was.j].none || m.level >= low || m.level >= S[was.j].level) break;
        low = m.level; put(m, stay(was.x));
      }
      // Finer first, so a bigger label stays on top until it has gone.
      for (r = top; r >= 0; r--) {
        var L = Ls[r], held = split && r < top; if (tiled(sc, look, L)) continue;
        Object.keys(show).concat(held ? [''] : []).forEach(function (k) {
          var a = k.split('|'), whole = held && k === ''; if (!whole && +a[0] !== L) return;
          var code = whole ? S.filter(function (m) { return m.level === L; })[0].code : +a[1], f = whole ? on[r] : show[k] * lim[r]; if (f < 0.01) return;
          got[r].forEach(function (c) { if (!held || split.has(c) !== whole) words(c, code, pix(c.m, c.m, 1), 1, f); });
        });
      }
      if (sc.tidy) sc.tidy(Ls[top]); return there;
    }
  }

  global.GeosonifyGroundGrid = { VERSION: VERSION, GRIDS: GRIDS, init: init, build: build, atlases: atlases, inks: inks, usdz: usdz, usda: usda, draw: draw, shoot: shoot, sight: sight, globe: globe, fixed: fixed, heightOf: heightOf, setPass: setPass, setTrim: setTrim, shuffle: shuffle, display: display, scaleAt: scaleAt,
    widthOf: widthOf, frameAt: frameAt, area: area, middle: middle };
})(typeof window !== 'undefined' ? window : globalThis);
