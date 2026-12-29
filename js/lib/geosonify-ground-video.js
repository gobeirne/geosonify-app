/*
  geosonify-ground-video.js  v0.7  — the ground grid as a video, for editing
  (28 Dec 2026). Used by tools/ground-grid.html only; the app doesn't load it.

  WHAT IT DOES. Films a scene from geosonify-ground-grid.js from straight above,
  frame by frame, and hands back one file:
    mp4   H.264 on a solid colour to key out. Encoded by the browser (WebCodecs)
          and wrapped here, so nothing is uploaded and no library is loaded.
    png   a zip of numbered PNG frames with a transparent background.

  EVERY CELL IN VIEW. The AR file has to stay small, so past 1,600 cells it splits
  only the cell under the pin. scene() works out where the camera will be, then
  splits every cell that will be in the frame, up to a limit.

  THE CAMERA. Each step of the timeline may carry cam:
    'stay' where the step before left it (the first step: 'all')
    'all'  the start cell and its neighbours      'start' the start cell
    'cell' this level's cell under the pin        'near'  that cell and those round it
    'zoom' that cell, step.zoom times closer than 'all'
  Between two views the frame's width changes by equal ratios, eased, and the point
  the two views share holds still on screen, so a dive neither swerves nor rushes.

  With when: 'glide' it never stops: one zoom at a steady rate from the first step to
  the last, centred on the pin, passing each step's view in the middle of that step.

  Around a step that shows nothing the camera holds while the grid leaves, then is
  already in the next step's place when it returns: the cut happens unseen.

  THE SCALE BAR. True at the pin. Its length is the largest 1, 2 or 5 times a power
  of ten that fits, so in a zoom it grows and then steps down.

  Frames are exact: frame i is time i / fps, whatever the computer's speed.
*/
(function (global) {
  'use strict';
  var VERSION = 'v0.7', GG = global.GeosonifyGroundGrid;
  // Editors' rates as fractions: 29.97 is 30000/1001.
  var RATES = { '24': [24000, 1000], '25': [25000, 1000], '29.97': [30000, 1001], '30': [30000, 1000], '50': [50000, 1000], '59.94': [60000, 1001], '60': [60000, 1000] };

  var TEXT = { come: 0.6, go: 0.6, gone: 0.3 };
  /* A smooth curve through points [x, y], x rising, that never overshoots them (Fritsch and
     Carlson's monotone cubic). rest: starts and ends still. Level beyond the ends. */
  function curve(K, rest) {
    var n = K.length, d = [], m = [];
    for (var i = 0; i < n - 1; i++) d.push((K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]));
    for (var j = 0; j < n; j++) {
      if (j === 0 || j === n - 1) { m.push(rest || n < 2 ? 0 : d[j ? n - 2 : 0]); continue; }
      var a = d[j - 1], b = d[j], h = K[j][0] - K[j - 1][0], k = K[j + 1][0] - K[j][0], w = 2 * k + h, u = k + 2 * h; m.push(a * b <= 0 ? 0 : (w + u) / (w / a + u / b));
    }
    return function (x) {
      if (x <= K[0][0]) return K[0][1]; if (x >= K[n - 1][0]) return K[n - 1][1];
      var i = 0; while (x > K[i + 1][0]) i++;
      var h = K[i + 1][0] - K[i][0], t = (x - K[i][0]) / h, s = 1 - t;
      return K[i][1] * (1 + 2 * t) * s * s + m[i] * h * t * s * s + K[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * s;
    };
  }
  // ── The camera ───────────────────────────────────────────────────────
  function under(sc, L) {                                    // the cell of level L under the pin
    var own = sc.under(L); if (own) return own;
    var cs = sc.sets[L], g = sc.g, key = null, q = sc.frame.to([sc.o.lat, sc.o.lon]).map(function (v) { return v * sc.factor; });
    try { key = g.at(sc.o.lat, sc.o.lon, L).k; } catch (e) {}
    return cs.filter(function (c) { return c.k === key; })[0] ||
      cs.reduce(function (a, b) { return Math.hypot(b.m[0] - q[0], b.m[1] - q[1]) < Math.hypot(a.m[0] - q[0], a.m[1] - q[1]) ? b : a; });
  }
  /* o: { W, H, a: turn in radians, when: 'with' | 'after' | 'before' the split | 'glide', secs, weight }
     Returns at(t) → { x, y: metres in the middle of the frame, s: pixels a metre }. */
  function camera(sc, steps, o) {
    if (o.when === 'stops') o = Object.assign({}, o, { when: 'glide', rest: 'all' });
    var ca = Math.cos(o.a), sa = Math.sin(o.a);
    function frame(pts, fill) {                              // the view that fits these points
      if (!sc.bend) return fits(pts, fill);
      // The map's shape depends on how wide the view is, so settle on both.
      var f = null, B = sc.bend(1e8);
      for (var i = 0; i < 12; i++) { f = fits(pts.map(function (p) { return [B[0] * p[0] + B[1] * p[1], B[2] * p[0] + B[3] * p[1]]; }), fill); var C = sc.bend(o.W / f.s / sc.factor), D = B[0] * B[3] - B[1] * B[2]; f = { x: (B[3] * f.x - B[1] * f.y) / D, y: (B[0] * f.y - B[2] * f.x) / D, s: f.s }; B = C; }
      return f;
    }
    function fits(pts, fill) {
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      pts.forEach(function (p) { var x = p[0] * ca + p[1] * sa, y = p[0] * sa - p[1] * ca; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
      var X = (x0 + x1) / 2, Y = (y0 + y1) / 2;
      return { x: X * ca + Y * sa, y: X * sa - Y * ca, s: Math.min(o.W / (x1 - x0), o.H / (y1 - y0)) * fill };
    }
    var pts = [sc.root].concat(sc.near).reduce(function (a, c) { return a.concat(c.P); }, []);
    if (sc.o.north !== false && sc.fx && !sc.world) pts = pts.concat([].concat.apply([], sc.fx.north));
    var all = frame(pts, 0.94), last = all;
    var views = steps.map(function (s) {
      if (s.none) return null;
      var c = s.cam || 'stay', cell = under(sc, s.level), v = last;
      // a step that stands for the whole world shows all of it, whatever the camera does at the rest
      if (sc.world && s.level === sc.levels[0] && c !== 'zoom' && (sc.o.tour || !s.level && sc.g.words)) c = 'all';
      if (c === 'all') v = all;
      else if (c === 'start') v = frame(sc.root.P, 0.86);
      else if (c === 'cell') v = frame(cell.P, 0.8);
      else if (c === 'near') v = cell === sc.root ? all : frame(cell.P, 0.3);
      else if (c === 'zoom') { v = frame(cell.P, 1); v.s = all.s * (s.zoom || 1); }
      return (last = v);
    });
    for (var h = 2 * steps.length - 1; h >= 0; h--) if (!views[h % steps.length]) views[h % steps.length] = views[(h + 1) % steps.length];
    var M = sc.marks, n = M.length, moves = [], glides = [];
    if (o.when === 'glide') for (var g0 = 0; g0 < n; g0++) {   // each run of steps between nothings
      if (M[g0].none) continue; var g1 = g0; while (g1 + 1 < n && !M[g1 + 1].none) g1++;
      if (g1 > g0) glides.push(glide(g0, g1)); g0 = g1;
    }
    function same(a, b) { return Math.abs(a.s / b.s - 1) < 1e-6 && Math.hypot(a.x - b.x, a.y - b.y) * a.s < 0.01; }
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n, home = j === 0; if (!home && glides.length && !M[i].none && !M[j].none || same(views[i], views[j])) continue;
      if (M[j].none) { if (!home) moves.push({ a: M[j].from, b: M[j].from, from: views[i], to: views[j] }); continue; }
      var a = M[i].to, b = home ? sc.total : M[j].from, when = o.when;
      if (home && (when === 'after' || when === 'glide')) when = 'with';           // the way back belongs to the end, not the opening
      if (when === 'with' && b - a < 0.05) when = home ? 'before' : 'after';   // no split here to go with
      if (when === 'after') { a = M[j].from; b = a + Math.min(o.secs, (M[j].to - a) * 0.9); }
      if (when === 'before') { b = a; a = b - Math.min(o.secs, (b - M[i].from) * 0.9); }
      moves.push({ a: a, b: b, from: views[i], to: views[j] });
    }
    moves.sort(function (p, q) { return p.a - q.a; });
    function glide(p, q) {
      var K = [], pin = sc.frame.to([sc.o.lat, sc.o.lon]).map(function (v) { return v * sc.factor; });
      for (var i = p; i <= q; i++) {                         // [when, how close, which step]
        var z = Math.log(views[i].s), turn = o.rest === 'all' && steps[i].gap == null && i > p && i < q || o.rest && i > p && i < q && (views[i].s - views[i - 1].s) * (views[i + 1].s - views[i].s) <= 0;
        if (turn) K.push([M[i].from, z, i], [M[i].to, z, i]);  // on a tour, stop where it turns back
        else K.push([i === p ? M[i].to : i === q ? M[i].from : (M[i].from + M[i].to) / 2, z, i]);
      }
      var wide = K.reduce(function (a, k, i) { return k[1] < K[a][1] ? i : a; }, 0), run = curve(K, true);
      var top = views[K[wide][2]], next = Math.min.apply(null, K.map(function (k) { return k[1]; }).filter(function (v) { return v > K[wide][1] + 1e-6; }));
      return { a: M[p].from, b: M[q].to, K: K, first: p, at: function (t) {
        var l = run(t);
        if (o.rest === 'all') {                              // from one step's own view to the next; on a tour, straight back out at the end
          var k = 0; while (k < K.length - 2 && t > K[k + 1][0]) k++;
          var A = K[k][2], B = K[k + 1][2]; if (steps[A].gap != null || steps[B].gap != null) { A = p; for (var z = p; z <= q; z++) if (views[z].s > views[A].s) A = z; B = q; }
          var deep = views[A].s > views[B].s ? views[A] : views[B], wideV = deep === views[A] ? views[B] : views[A], u = Math.exp(-l), d = 1 / deep.s, W1 = 1 / wideV.s;
          var h = W1 / d - 1 > 1e-3 ? Math.max(0, Math.min(1, (u - d) / (W1 - d))) : (function () { var e = Math.max(0, Math.min(1, (t - K[k][0]) / (K[k + 1][0] - K[k][0]))); e = e * e * (3 - 2 * e); return deep === views[A] ? e : 1 - e; })();
          return { x: deep.x + (wideV.x - deep.x) * h, y: deep.y + (wideV.y - deep.y) * h, s: Math.exp(l) };
        }
        // the widest view may sit off the pin: leave its middle as the zoom's own geometry would
        var w = Math.exp(K[wide][1] - l), w1 = isFinite(next) ? Math.exp(K[wide][1] - next) : 0, f = Math.max(0, Math.min(1, (w - w1) / (1 - w1)));
        return { x: pin[0] + (top.x - pin[0]) * f, y: pin[1] + (top.y - pin[1]) * f, s: Math.exp(l) };
      } };
    }
    glides.forEach(function (g) { g.end = g.at(g.b); g.start = g.at(g.a); });
    // The ends of a glide are where the moves around it begin and finish.
    moves.forEach(function (m) { glides.forEach(function (g) { if (Math.abs(m.a - g.b) < 1e-6 || (m.a > g.b - 1e-6 && m.a < g.b + 1e-6)) m.from = g.end; if (Math.abs(m.b - sc.total) < 1e-6 && g.a === 0) m.to = g.start; }); });
    function at(t) {
      for (var q = 0; q < glides.length; q++) if (t >= glides[q].a && t <= glides[q].b) return glides[q].at(t);
      var v = views[0];
      glides.forEach(function (g) { if (t > g.b) v = g.end; });
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i]; if (t < m.a) break;
        v = m.to; if (t >= m.b) continue;
        var u = (t - m.a) / (m.b - m.a), e = u * u * u * (u * (u * 6 - 15) + 10), p = m.from, q = m.to;
        var w0 = 1 / p.s, w1 = 1 / q.s, w = w0 * Math.pow(w1 / w0, e), f = Math.abs(w1 / w0 - 1) < 1e-3 ? e : (w - w0) / (w1 - w0);
        return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, s: 1 / w };
      }
      return v;
    }
    /* Which two steps t lies between, and how far on: by zoom where the camera is moving
       from one to the other, so detail comes as the view closes in, and otherwise by time. */
    var made = [];                                           // each move between steps: when it starts and ends
    for (var u = 0; u < n - 1; u++) made.push({ i: u, j: u + 1, a: M[u].to, b: M[u + 1].from });
    glides.forEach(function (g) { g.K.slice(1).forEach(function (k, i) { if (k[2] === g.K[i][2]) return; var m = made[g.K[i][2]]; m.a = g.K[i][0]; m.b = k[0]; }); });
    function stage(t) {
      var s = now(t); s.text = o.text || TEXT;
      s.past = made.filter(function (m) { return m.b <= t && m.b > m.a && !(m.i === s.i && m.j === s.j); }).reverse().map(function (m) {
        // nothing follows the last step, so what is still leaving has to be gone before it ends
        var d = m.b - m.a, over = s.text.go + s.text.gone - 1; if (m.j === n - 1 && over > 0) d = Math.min(d, (M[m.j].to - m.b) * 0.8 / over);
        return { i: m.i, j: m.j, x: 1 + (t - m.b) / d }; }); return s;
    }
    function now(t) {
      for (var q = 0; q < glides.length; q++) if (t >= glides[q].a && t <= glides[q].b) {
        var K = glides[q].K, k = 0, z = K[K.length - 1][2]; if (t > K[K.length - 1][0]) return { i: z, j: z, e: 0, views: views };
        while (k < K.length - 2 && t >= K[k + 1][0]) k++;
        var a = K[k], b = K[k + 1]; if (a[2] === b[2]) return { i: a[2], j: a[2], e: 0, views: views };
        return { i: a[2], j: b[2], views: views, e: Math.abs(b[1] - a[1]) > 0.05 ? (Math.log(at(t).s) - a[1]) / (b[1] - a[1]) : (t - a[0]) / (b[0] - a[0]) };
      }
      for (var i = 0; i < n; i++) {
        if (t <= M[i].to) return { i: i, j: i, e: 0, views: views };
        var j = (i + 1) % n, end = i + 1 < n ? M[j].from : sc.total; if (t >= end) continue;
        var s0 = Math.log(at(M[i].to).s), s1 = Math.log(at(end - 1e-6).s), z = Math.abs(s1 - s0) > 0.05 && !M[i].none && !M[j].none;
        return { i: i, j: j, views: views, e: z ? (Math.log(at(t).s) - s0) / (s1 - s0) : (t - M[i].to) / (end - M[i].to) };
      }
      return { i: 0, j: 0, e: 0, views: views };
    }
    return { made: made, at: at, stage: stage, views: views, moves: moves, all: all };
  }

  /* The scene to film. b: what build() takes; o: as for camera(), with stop; cap: most
     cells in a level. With 'only the cell under the pin' chosen, that is what splits. */
  function scene(b, o, cap) {
    b = Object.assign({}, b, { exact: true });
    // Fading needs no cells made ahead, where the grid can name what is in view.
    if (o.fade && b.scope !== 'pin' && GG.GRIDS[b.grid].anchor) return GG.build(Object.assign({}, b, { scope: 'pin', film: { see: function () { return 1; }, now: function () { return true; }, cap: 1, fade: true } }));
    var thin = GG.build(Object.assign({}, b, { scope: 'pin' })), look = { weight: o.weight || 1 };
    if (b.scope === 'pin') { thin.cells = null; return thin; }
    ready(thin, look, o);
    var cam = camera(thin, b.steps, o), M = thin.marks, n = M.length, ca = Math.cos(o.a), sa = Math.sin(o.a), seen = {};
    // How a view reshapes the ground, and how much larger that could make a cell: null for not at all.
    function shape(v) { var B = thin.bend && thin.bend(o.W / v.s / thin.factor); return !B || (B[0] === 1 && B[3] === 1 && !B[1] && !B[2]) ? null : { B: B, grow: 1.01 * Math.max(1, Math.hypot(B[0], B[1], B[2], B[3])) }; }
    thin.levels.forEach(function (L) {                       // the views while each level shows
      var S = seen[L] = [], last = null;
      M.forEach(function (m, i) {
        var next = M[(i + 1) % n], end = i + 1 < n ? next.from : thin.total;
        if (m.level >= L) take(m.from, m.to, 1);
        if (Math.max(m.level, next.level) >= L && !(o.stop && i === n - 1)) take(m.to, end, next.level < L ? 2 : 1);
      });
      function take(a, b, way) {
        var z = Math.abs(Math.log(cam.at(Math.min(b, thin.total - 1e-6)).s / cam.at(a).s));
        for (var k = 0, K = Math.max(1, Math.ceil((b - a) * 12), Math.ceil(z * 4)); k <= K; k++) {
          var v = cam.at(Math.min(a + (b - a) * k / K, thin.total - 1e-6));
          if (!last || last.v.x !== v.x || last.v.y !== v.y || last.v.s !== v.s || last.way !== way) S.push(last = { v: v, way: way, w: o.W / 2 / v.s, h: o.H / 2 / v.s, b: shape(v) });
        }
      }
    });
    function see(c, L) {
      var r = Math.max.apply(null, c.P.map(function (p) { return Math.hypot(p[0] - c.m[0], p[1] - c.m[1]); })), best = 0;
      for (var S = seen[L], i = 0; i < S.length; i++) {
        var q = S[i], x = c.m[0] - q.v.x, y = c.m[1] - q.v.y;
        var R = r; if (q.b) { var B = q.b.B, X = B[0] * x + B[1] * y; y = B[2] * x + B[3] * y; x = X; R = r * q.b.grow; }
        if (Math.abs(x * ca + y * sa) < q.w + R && Math.abs(x * sa - y * ca) < q.h + R) { if (q.way === 1) return 1; best = 2; }
      }
      return best;
    }
    function now(c, t) {
      var v = cam.at(t % thin.total), b = shape(v), r = (b ? b.grow : 1) * Math.max.apply(null, c.P.map(function (p) { return Math.hypot(p[0] - c.m[0], p[1] - c.m[1]); })), x = c.m[0] - v.x, y = c.m[1] - v.y;
      if (b) { var B = b.B, X = B[0] * x + B[1] * y; y = B[2] * x + B[3] * y; x = X; }
      return Math.abs(x * ca + y * sa) < o.W / 2 / v.s + r && Math.abs(x * sa - y * ca) < o.H / 2 / v.s + r;
    }
    return GG.build(Object.assign({}, b, { film: { see: see, now: now, cap: cap || 150000, cap2: thin.levels.length < 6 ? cap || 150000 : (cap || 150000) * 1.6 / thin.levels.length } }));
  }
  function ready(sc, look, o) {                              // sets sc.fx, which the camera reads
    sc.fxw = look.weight; sc.fx = GG.fixed(sc, look.weight);
  }

  // ── The scale bar ────────────────────────────────────────────────────
  var UNITS = [[1e3, 'km'], [1, 'm'], [1e-2, 'cm'], [1e-3, 'mm'], [1e-6, '\u00b5m'], [1e-9, 'nm'], [1e-12, 'pm'], [1e-15, 'fm'], [1e-18, 'am'], [1e-21, 'zm'], [1e-24, 'ym'], [1e-27, 'rm'], [1e-30, 'qm']];
  function power(m, digits) {                                // 2 × 10⁻¹² m
    var e = Math.floor(Math.log10(m) + 1e-9), k = +(m / Math.pow(10, e)).toPrecision(digits || 2), up = String(e).replace('-', '\u207b').replace(/\d/g, function (d) { return '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079'[d]; });
    return (k === 1 ? '' : k + ' \u00d7 ') + '10' + up + ' m';
  }
  // A length in words. digits: how many figures to keep.
  function size(m, digits) {
    var u = UNITS.filter(function (u) { return m >= u[0] * 0.9999; })[0];
    if (!u) return power(m);
    return (+(m / u[0]).toPrecision(digits || 2)).toLocaleString('en') + ' ' + u[1];
  }
  /* The scale, on a solid plate so that it reads over the cells and keys cleanly.
     x: { form: 'bar', along an edge with its words running the same way; 'level', upright with
     level words; or 'cell', the present cell's size in words; edge: left, right, top, bottom }.
     An upright bar measures north and south: in latitude and longitude those lengths are right
     at the pin and to about 1% anywhere, however wide the view. A bar along the top or bottom
     measures east and west at the pin's latitude, as those lengths shrink towards the poles.
     On HEALPix's equal-area map, seen wide, both give the average scale. grow: 0 to 1, as the
     grid comes and goes. V: from GG.sight(). lift: room to leave for the map's credit. */
  function scale(ctx, sc, V, look, grow, x, L, lift) {
    var W = V.W, H = V.H, M = Math.min(W, H), g = M * 0.02, gap = M * 0.025, f = M * 0.036, h = M * 0.011, dark = lum(look.text) > 0.35 ? '#101418' : '#ffffff', edge = x.edge || 'left';
    var face = 'px -apple-system, "SF Pro Display", Inter, "Segoe UI", Roboto, "Noto Sans", sans-serif', side = edge === 'left' || edge === 'right';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'left'; ctx.font = '700 ' + f + face;
    function plate(P, Q) {
      ctx.scale(grow, grow); var c = g * 0.7; ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(c, 0); ctx.arcTo(P, 0, P, Q, c); ctx.arcTo(P, Q, 0, Q, c); ctx.arcTo(0, Q, 0, 0, c); ctx.arcTo(0, 0, P, 0, c); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle = look.text; ctx.lineWidth = h * 0.5; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    }
    if (x.form === 'cell') {
      var S = sc.tall || (sc.tall = {}), T = S[L] || (S[L] = (function () {
        var o = sc.o, m = GG.heightOf(sc.g, o.lat, o.lon, L), up = m != null; if (!up) m = GG.widthOf(sc.g, o.lat, o.lon, L);
        return 'Cell ' + (up ? 'height' : 'size') + ': ' + size(m, m >= 1e6 ? 4 : 3) + (m < 0.9e-3 && m > 0.9e-30 ? '  (' + power(m, 3) + ')' : '');
      })()), P = ctx.measureText(T).width + 2 * g, Q = f + 1.4 * g;
      ctx.translate(edge === 'left' ? gap : edge === 'right' ? W - gap - P : (W - P) / 2, edge === 'top' ? gap : H - gap - Q - (edge === 'left' && P < W / 3 ? 0 : lift));
      plate(P, Q); ctx.textBaseline = 'middle'; ctx.fillText(T, g, Q / 2 + f * 0.05); ctx.restore(); return;
    }
    var s = V.s * sc.factor * (side || sc.plane ? 1 : V.bend[0]), level = x.form === 'level', most = M * (level ? 0.28 : 0.35) / s, e = Math.pow(10, Math.floor(Math.log10(most)));
    var m = [5, 2, 1].filter(function (k) { return k * e <= most * 1.0001; })[0] * e, len = m * s, two = m < 0.9e-3 && m > 0.9e-30, q = h * 0.25;
    if (level) {
      var p = h * 2.6 + ctx.measureText('5 \u00d7 10\u207b\u00b3\u00b3 m').width + 2 * g, t = most * s + 2 * g;
      ctx.translate(edge === 'right' ? W - gap - p : gap, edge === 'top' ? gap : H - gap - t - (edge === 'right' ? lift : 0)); plate(p, t); ctx.translate(g, t - g);
      // the ends of the line itself are the length: the ticks lie just inside them
      ctx.beginPath(); ctx.moveTo(h * 1.3, -q); ctx.lineTo(q, -q); ctx.lineTo(q, q - len); ctx.lineTo(h * 1.3, q - len); ctx.stroke();
      ctx.textBaseline = 'middle'; ctx.fillText(size(m), h * 2.6, -len / 2 - (two ? f * 0.55 : 0));
      if (two) { ctx.font = '600 ' + f * 0.8 + face; ctx.fillText(power(m), h * 2.6, -len / 2 + f * 0.6); }
    } else {
      var p2 = Math.max(most * s, f * 9.8) + 2 * g, t2 = f * 1.75 + g * 1.4;
      if (side) { ctx.translate(edge === 'left' ? gap : W - gap - t2, H - gap - (edge === 'right' ? lift : 0)); ctx.rotate(-Math.PI / 2); }
      else ctx.translate(gap, edge === 'top' ? gap : H - gap - t2 - (W < 1.3 * M ? lift : 0));
      plate(p2, t2); ctx.translate(g, t2 - g * 0.8);
      ctx.beginPath(); ctx.moveTo(q, -h * 1.3); ctx.lineTo(q, -q); ctx.lineTo(len - q, -q); ctx.lineTo(len - q, -h * 1.3); ctx.stroke();
      ctx.textBaseline = 'alphabetic'; ctx.fillText(size(m) + (two ? '  (' + power(m) + ')' : ''), 0, -h * 2.2);
    }
    ctx.restore(); return m;
  }
  function lum(h) { return [0.2126, 0.7152, 0.0722].reduce(function (a, k, i) { return a + k * Math.pow(parseInt(h.substr(1 + 2 * i, 2), 16) / 255, 2.2); }, 0); }

  /* Draws time t. back: a colour, or '' for transparent. x: { scale: as scale() takes it, or null, fade:
     levels fade in rather than sweep, map: { coast: GeosonifyGroundCoast, line, land: colours,
     title: a name to show once close in, code: 'name' to show the pin's code beneath it, 'bottom' along the bottom, order: when it grows, as
     for caption(), dot: a colour, to mark the pin, land '' for coastlines alone, streets: GeosonifyGroundStreets, under: the map's colours
     to have it behind the cells, else '' and it is drawn over them in line } }. */
  function shot(ctx, sc, inks, look, cam, t, W, H, a, back, x) {
    x = x || {};
    var v = cam.at(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    if (back) { ctx.fillStyle = back; ctx.fillRect(0, 0, W, H); }
    if ('textRendering' in ctx) ctx.textRendering = 'geometricPrecision';   // letters glide, not jitter
    var under = x.map && x.map.streets && x.map.under, seen = GG.sight(sc, v, W, H, a), st = x.fade ? cam.stage(t) : null, there;
    if (under) {
      x.map.streets.ground(ctx, sc, seen, under);
      // where the map runs out, the cells turn solid
      if (look.opacity > 0) look = Object.assign({}, look, { opacity: 1 - (1 - look.opacity) * x.map.streets.strength(seen.wide, sc, under) });
    }
    // With a map behind, only the grid fades for a step of nothing.
    var S = st && sc.marks, whole = !under || !st || !S[st.i].none && !S[st.j].none;
    if (!whole) {
      var c2 = sc.sheet || (sc.sheet = document.createElement('canvas')), x2 = c2.getContext('2d'); if (c2.width !== W || c2.height !== H) { c2.width = W; c2.height = H; }
      x2.setTransform(1, 0, 0, 1, 0, 0); x2.clearRect(0, 0, W, H); there = GG.shoot(x2, sc, inks, look, t, v, W, H, a, x.map, st);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = there; ctx.drawImage(c2, 0, 0); ctx.globalAlpha = 1;
    } else there = GG.shoot(ctx, sc, inks, look, t, v, W, H, a, x.map, st);
    if (x.fade && whole && there < 1) {                               // the whole picture leaves together
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (back) { ctx.globalAlpha = 1 - there; ctx.fillStyle = back; } else { ctx.globalCompositeOperation = 'destination-in'; ctx.globalAlpha = there; }
      ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    if (!x.bare) over(ctx, sc, look, cam, t, W, H, a, x, there);
    return there;
  }
  // What stays sharp on top: the scale, and the map's credit.
  function over(ctx, sc, look, cam, t, W, H, a, x, there) {
    var seen = GG.sight(sc, cam.at(t), W, H, a), under = x.map && x.map.streets && x.map.under;
    if (x.map && x.map.streets) x.map.streets.credit(ctx, seen, look, under ? 1 : there);
    var show = under ? 1 : x.fade ? 1 : there;
    if (x.dot && there > 0.01) dot(ctx, sc, seen, x.dot, show);
    if ((x.scale || x.title || x.code) && there > 0.01) {
      var q = cam.stage(t);
      if (!x.fade) {                                         // sweeping keeps to the clock, not the zoom
        var S0 = sc.marks, i0 = 0; while (i0 < S0.length - 1 && t >= S0[i0 + 1].from) i0++;
        var j0 = (i0 + 1) % S0.length, end = i0 < S0.length - 1 ? S0[j0].from : sc.total; q = t <= S0[i0].to ? { i: i0, j: i0, e: 0 } : { i: i0, j: j0, e: (t - S0[i0].to) / (end - S0[i0].to) };
      }
      var a0 = sc.marks[q.i], b0 = sc.marks[q.j], m0 = a0.none ? b0 : b0.none || q.e < 0.5 ? a0 : b0;
      var lift = x.map && x.map.streets && x.map.streets.strength(seen.wide, sc, under) > 0 ? Math.min(W, H) * (x.map.lift || 0.045) : 0, own = Math.max(0, Math.min(1, Math.log(cam.at(t).s / cam.views[0].s) / Math.log(4)));
      if (x.scale) scale(ctx, sc, seen, look, show, x.scale, m0.level, lift);
      var edge = x.scale && x.scale.edge, top = edge === 'top' ? 0.13 : 0.04, foot = lift / Math.min(W, H) + (edge === 'bottom' ? 0.12 : 0.03), c = caption(sc, cam, t, x, there, own);
      // the longer of the two lies over the other as one becomes the next
      [[c.was, c.was.length > c.code.length ? 1 - c.f : c.f < 1 ? 1 : 0], [c.code, c.was.length > c.code.length ? 1 : c.f]].sort(function (p, q) { return p[0].length - q[0].length; }).forEach(function (d) {
        if (d[1] < 0.01) return;
        if (x.title || d[0] && x.code === 'name') title(ctx, W, H, look, x.title || '', x.code === 'name' ? d[0] : '', c.a * d[1], top, false);
        if (d[0] && x.code === 'bottom') title(ctx, W, H, look, '', d[0], c.a * d[1], foot, true);
      });
    }
  }

  /* What the title says at time t: { code, was: the one before it, f: how far one has become
     the other, a: how strongly to show it }. x.order: 'mid', the code grows halfway through
     each zoom; 'after', once there, as when working out a place's code; 'before', then the
     zoom follows, as when looking a code up. Going back out it always shrinks on the way. */
  function caption(sc, cam, t, x, there, own) {
    var M = sc.marks, order = x.order || 'mid', key = '_' + order, E = cam[key];
    if (!E) {
      var real = M.map(function (m, i) { return i; }).filter(function (i) { return !M[i].none; }), T = [];
      for (var k = 0; k + 1 < real.length; k++) {
        var i = real[k], j = real[k + 1], w = j === i + 1 ? cam.made[i] : { a: M[i].to, b: M[j].from }, mv = cam.moves.filter(function (m) { return m.to === cam.views[j] && m.a >= M[i].from - 1e-6 && m.b <= M[j].to + 1e-6; })[0]; if (mv) w = mv;
        T.push({ i: i, j: j, a: w.a, b: w.b, down: M[j].level >= M[i].level });
      }
      E = cam[key] = { list: [{ t: -1e9, m: real[0] }], out: Infinity };
      T.forEach(function (w, k) {
        var held = w.a - (k ? T[k - 1].b : 0), stay = (k + 1 < T.length ? T[k + 1].a : M[w.j].to) - w.b;
        if (!w.down && E.out === Infinity) E.out = w.a;
        E.list.push({ m: w.j, t: !w.down || order === 'mid' ? (w.a + w.b) / 2 : order === 'after' ? w.b + Math.max(0, Math.min(0.3, stay * 0.25)) : w.a - Math.max(0, Math.min(1.2, held * 0.5)) });
      });
      if (sc.total > M[M.length - 1].to + 1e-6) E.list.push({ t: (M[M.length - 1].to + sc.total) / 2, m: real[0] });
      E.first = codeAt(sc, M[real[0]]) || order !== 'before' ? 0 : (E.list[1] || { t: 0 }).t;
    }
    var n = 0; while (n + 1 < E.list.length && E.list[n + 1].t <= t) n++;
    var a = there; if (sc.o.tour) a = t >= E.out || order === 'mid' ? own : Math.max(0, Math.min(1, (t - E.first) / 0.3));
    if (!x.code) return { code: '', was: '', f: 1, a: a };
    return { code: codeAt(sc, M[E.list[n].m]), was: n ? codeAt(sc, M[E.list[n - 1].m]) : '', f: Math.min(1, (t - E.list[n].t) / 0.25), a: a };
  }
  // The place itself: a dot at the pin, the same size at every width.
  function dot(ctx, sc, V, colour, a) {
    var p = sc.frame.to([sc.o.lat, sc.o.lon]).map(function (v) { return v * sc.factor; }), x = p[0] - V.x, y = p[1] - V.y, r = Math.min(V.W, V.H) * 0.012;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, V.W / 2 + (V.m[0] * x + V.m[1] * y) * V.s, V.H / 2 + (V.m[2] * x + V.m[3] * y) * V.s); ctx.globalAlpha = a;
    [['#101418', 1.55], ['#ffffff', 1.4], [colour, 1]].forEach(function (d) { ctx.fillStyle = d[0]; ctx.beginPath(); ctx.arc(0, 0, r * d[1], 0, 2 * Math.PI); ctx.fill(); }); ctx.restore();
  }
  // The code of the cell under the pin at a step, as it is shown: words apart, other codes as written.
  function codeAt(sc, m) {
    var g = sc.g, S = sc.spoken || (sc.spoken = {}), k = m.level + '|' + m.code; if (S[k] != null) return S[k];
    var c = GG.display(g, under(sc, m.level), m.code); if (c.ix && !c.ix.length) return (S[k] = '');
    return (S[k] = (g.words && g.gap ? g.words(c).join(' ') : g.code(c)) || '');
  }
  /* A place's name with its code beneath, or either by itself, in the middle at the top or
     the bottom. from: how far in from that edge, as a share of the frame's shorter side. */
  function title(ctx, W, H, look, name, code, a, from, low) {
    if (a < 0.01) return;
    var M = Math.min(W, H), face = 'px -apple-system, "SF Pro Display", Inter, "Segoe UI", Roboto, "Noto Sans", sans-serif', most = W * 0.8, rows = [];
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    function add(words, f, bold) {                           // smaller if long, then over more lines
      function wide(t) { ctx.font = bold + ' ' + f + face; return ctx.measureText(t).width; }
      for (var n = 1; n < 5; n++) {
        for (var z = f; f > z * 0.62; f *= 0.94) {
          var T = words.split(' '), L = [], row = '', want = wide(words) / n; if (want > most) continue;
          T.forEach(function (w, i) { var next = row ? row + ' ' + w : w; if (row && (L.length < n - 1 && wide(next) > want * 1.04 || wide(next) > most)) { L.push(row); row = w; } else row = next; }); L.push(row);
          if (L.length <= n && L.every(function (l) { return wide(l) <= most; })) { L.forEach(function (l) { rows.push([l, f, bold, wide(l)]); }); return; }
        }
        f = z;
      }
      f *= 0.62; f *= Math.min(1, most / wide(words)); rows.push([words, f, bold, wide(words)]);
    }
    if (name) add(name, M * 0.05, 700); if (code) add(code, M * (name ? 0.038 : 0.042), 600);
    var g = M * 0.024, h = rows.reduce(function (s, r) { return s + r[1] * 1.28; }, 0) + g * 1.1, w = Math.max.apply(null, rows.map(function (r) { return r[3]; })) + 2 * g, y = low ? H - M * from - h : M * from;
    ctx.fillStyle = lum(look.text) > 0.35 ? '#101418' : '#ffffff'; ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, y, w, h, g * 0.6); ctx.fill(); ctx.fillStyle = look.text; y += g * 0.55;
    rows.forEach(function (r) { ctx.font = r[2] + ' ' + r[1] + face; ctx.fillText(r[0], W / 2, y + r[1] * 0.67); y += r[1] * 1.28; }); ctx.restore();
  }

  // ── Tours ────────────────────────────────────────────────────────────
  /* One timeline run at several places, each time from the whole world and back out to it, on
     one world map that stays put. places: [{ name, lat, lon }]; b: what build() takes; o: as
     for camera() (when: 'stops' to rest at each level going in), with out: seconds for each way back, and centre: the map's middle longitude,
     or null to put its edges in the widest gap between the places. Returns { length, at(t) },
     at() giving { sc, cam, inks, t: the time there, end, name, n }. Scenes are made as they are
     reached, and only two are kept. */
  function tour(places, b, o, look, quick) {
    var g = GG.GRIDS[b.grid], cant = function () { return new Error('A tour needs a grid that covers the whole world from its first level. ' + g.name + ' doesn\u2019t.'); }; if (!g.anchor) throw cant();
    var down = b.steps.filter(function (s) { return !s.none; }).map(function (s) { return Object.assign({}, s, { cam: !s.cam || s.cam === 'stay' ? 'near' : s.cam }); });
    if (down[0].level !== g.min) down.unshift({ level: g.min, secs: 1.5, code: down[0].code || 0, cam: 'near' });
    var deep = down[down.length - 1], code = deep.code || 0, D = Math.max(0.002, b.split == null ? 2 : b.split);
    var ups = down.map(function (s) { return s.level; }).filter(function (l, i, a) { return l < deep.level && l > g.min && a.indexOf(l) === i; }).sort(function (x, y) { return y - x; });
    var stops = o.when === 'stops', E = stops ? 0.002 : D, each = Math.max(0.01, (o.out - E * (ups.length + 1)) / Math.max(1, ups.length));
    var steps = down.concat(ups.map(function (l) { return { level: l, secs: each, gap: E, code: code, cam: down.filter(function (s) { return s.level === l; })[0].cam }; }), [{ level: g.min, secs: 0.02, gap: ups.length ? E : o.out, code: down[0].code || 0, cam: 'near' }]);
    var mid = o.centre; if (mid == null) {
      var L = places.map(function (p) { return p.lon; }).sort(function (x, y) { return x - y; }), best = -1;
      L.forEach(function (l, i) { var gap = (i + 1 < L.length ? L[i + 1] : L[0] + 360) - l; if (gap > best) { best = gap; mid = l + gap / 2 + 180; } }); mid = ((mid + 180) % 360 + 360) % 360 - 180;
    }
    var how = Object.assign({}, o, { fade: true, when: 'glide', stop: true, rest: stops ? 'all' : true }), kept = new Map(), len = 0;
    function part(i) {
      var had = kept.get(i); if (had) { kept.delete(i); kept.set(i, had); return had; }
      var p = places[i], sc = scene(Object.assign({}, b, { lat: p.lat, lon: p.lon, steps: steps, scope: 'all', neighbours: true, tour: true, centre: mid }), how);
      if (!sc.world) throw cant();
      ready(sc, look, how); had = { sc: sc, cam: camera(sc, steps, how), inks: GG.inks(sc, look, quick), name: p.name, n: i }; kept.set(i, had); if (kept.size > 2) kept.delete(kept.keys().next().value); return had;
    }
    len = part(0).sc.marks[steps.length - 1].to;
    return { length: len * places.length + down[0].secs, len: len, centre: mid, steps: steps, at: function (t) {
      var i = Math.max(0, Math.min(places.length - 1, Math.floor(t / len))); return Object.assign({ t: Math.max(0, Math.min(len, t - i * len)), end: len }, part(i));
    } };
  }

  // ── Motion blur ──────────────────────────────────────────────────────
  /* The moments that one frame blends, spread over the time its shutter is open; [t] for a
     sharp one. b: { open: that time as a share of a frame, most: moments at most, all: blur
     any movement, else only fast zooms, coming on as they pass 5% to 15% closer a frame }.
     gap: seconds a frame. end: the video's length, loop: whether it runs round. */
  function moments(cam, t, W, H, b, gap, end, loop) {
    if (!b || !(b.open > 0)) return [t];
    function fix(q) { return loop ? ((q % end) + end) % end : Math.max(0, Math.min(end - 1e-6, q)); }
    function moved(span) {                                   // how far the frame's corners travel, in half-diagonals
      var d = 0, was = cam.at(fix(t - span / 2)); for (var i = 1; i <= 6; i++) { var v = cam.at(fix(t - span / 2 + span * i / 6)); d += Math.abs(Math.log(v.s / was.s)) + (b.all ? Math.hypot(v.x - was.x, v.y - was.y) * Math.min(v.s, was.s) / (Math.hypot(W, H) / 2) : 0); was = v; } return d;
    }
    var open = b.open; if (!b.all) open *= Math.max(0, Math.min(1, (moved(gap) - 0.05) / 0.1));
    var n = Math.min(b.most, Math.ceil(moved(open * gap) * Math.hypot(W, H) / 2 / 3)), out = [];
    if (!(n > 1)) return [t];
    for (var i = 0; i < n; i++) out.push(fix(t + ((i + 0.5) / n - 0.5) * open * gap));
    return out;
  }
  // Adds pictures up in linear light, as a camera does. clear: keep transparency.
  var LIN = null, OUT = null;
  function Film(W, H, clear) {
    if (!LIN) {
      LIN = new Uint16Array(256); OUT = new Uint8Array(65536);
      for (var i = 0; i < 256; i++) { var c = i / 255; LIN[i] = Math.round(65535 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); }
      for (var k = 0; k < 65536; k++) { var l = k / 65535; OUT[k] = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); }
    }
    var S = new Uint32Array(W * H * 4), n = 0;
    this.add = function (ctx) {
      var d = ctx.getImageData(0, 0, W, H).data, L = d.length; if (!n) S.fill(0); n++;
      if (clear) for (var i = 0; i < L; i += 4) { var a = d[i + 3]; if (!a) continue; S[i] += LIN[d[i]] * a; S[i + 1] += LIN[d[i + 1]] * a; S[i + 2] += LIN[d[i + 2]] * a; S[i + 3] += a; }
      else for (var j = 0; j < L; j += 4) { S[j] += LIN[d[j]]; S[j + 1] += LIN[d[j + 1]]; S[j + 2] += LIN[d[j + 2]]; }
    };
    this.put = function (ctx) {
      var im = ctx.createImageData(W, H), d = im.data, L = d.length;
      for (var i = 0; i < L; i += 4) {
        var q = clear ? S[i + 3] : n; if (!q) continue;
        d[i] = OUT[S[i] / q | 0]; d[i + 1] = OUT[S[i + 1] / q | 0]; d[i + 2] = OUT[S[i + 2] / q | 0]; d[i + 3] = clear ? Math.round(q / n) : 255;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.putImageData(im, 0, 0); n = 0;
    };
  }
  /* A frame with its blur, for the preview: as shot(), then b, gap, end and loop as for moments(). */
  function blurred(ctx, sc, inks, look, cam, t, W, H, a, back, x, b, gap, end, loop) {
    var T = moments(cam, t, W, H, b, gap, end, loop); if (T.length < 2) return shot(ctx, sc, inks, look, cam, t, W, H, a, back, x);
    var F = new Film(W, H, !back), bare = Object.assign({}, x, { bare: true }), there = 0;
    T.forEach(function (q) { there += shot(ctx, sc, inks, look, cam, q, W, H, a, back, bare) / T.length; F.add(ctx); });
    F.put(ctx); over(ctx, sc, look, cam, t, W, H, a, x, there);
  }

  // ── The background to key out ────────────────────────────────────────
  // Keyers go by hue and strength, not brightness: distance in BT.709 Cb and Cr.
  function chroma(hex) { var c = [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16) / 255; }), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return [(c[2] - y) / 1.8556, (c[0] - y) / 1.5748]; }
  function apartness(back, used) { var k = chroma(back); return Math.min.apply(null, used.map(function (h) { var c = chroma(h); return Math.hypot(c[0] - k[0], c[1] - k[1]); })); }

  // ── MP4 ──────────────────────────────────────────────────────────────
  function bytes() { // numbers are 32-bit, strings are letters, arrays and Uint8Arrays bytes
    var L = 0, P = [].slice.call(arguments).map(function (v) {
      var b = typeof v === 'number' ? new Uint8Array([v >>> 24, v >>> 16, v >>> 8, v]) : typeof v === 'string' ? Uint8Array.from(v, function (c) { return c.charCodeAt(0); }) : v instanceof Uint8Array ? v : new Uint8Array(v);
      L += b.length; return b; }), o = new Uint8Array(L), at = 0;
    P.forEach(function (b) { o.set(b, at); at += b.length; }); return o;
  }
  function box(type) { var b = bytes.apply(null, [].slice.call(arguments, 1)); return bytes(b.length + 8, type, b); }
  function table(rows) { var o = new Uint8Array(rows.length * 4), d = new DataView(o.buffer); rows.forEach(function (v, i) { d.setUint32(i * 4, v); }); return o; }
  function runs(list) { var out = [], n = 0; list.forEach(function (v) { var l = out.length; if (l && out[l - 1] === v) out[l - 2]++; else { out.push(1, v); n++; } }); return [n, table(out)]; }
  /* S: samples in coding order { size, key, frame }; f: { W, H, rate, avcC, colour } */
  function mp4(S, data, f) {
    var T = Math.floor(Date.now() / 1000) + 2082844800;       // now, on MP4's clock: seconds since 1904, UTC
    var scale = f.rate[0], d = f.rate[1], n = S.length, dur = n * d;
    var late = Math.max.apply(null, S.map(function (s, i) { return i - s.frame; }).concat(0));   // for encoders that reorder
    var M = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
    var C = f.colour, two = function (v) { return [v >> 8, v & 255]; };
    function moov(at) {
      var off = [], p = at; S.forEach(function (s) { off.push(Math.floor(p / 4294967296), p >>> 0); p += s.size; });
      var keys = []; S.forEach(function (s, i) { if (s.key) keys.push(i + 1); });
      var avc1 = box('avc1', 0, two(0), two(1), 0, 0, 0, 0, two(f.W), two(f.H), 0x480000, 0x480000, 0, two(1), new Uint8Array(32), two(24), [255, 255],
        box('avcC', f.avcC), box('colr', 'nclx', two(C[0]), two(C[1]), two(C[2]), [C[3] ? 128 : 0]), box('pasp', 1, 1));
      var stbl = ['stbl', box('stsd', 0, 1, avc1), box('stts', 0, 1, n, d)];
      if (late || S.some(function (s, i) { return s.frame !== i; })) { var r = runs(S.map(function (s, i) { return (s.frame - i + late) * d; })); stbl.push(box('ctts', 0, r[0], r[1])); }
      stbl.push(box('stss', 0, keys.length, table(keys)), box('stsc', 0, 1, 1, 1, 1), box('stsz', 0, 0, n, table(S.map(function (s) { return s.size; }))), box('co64', 0, n, table(off)));
      return box('moov',
        box.apply(null, ['mvhd', 0, T, T, scale, dur, 0x10000, [1, 0], new Uint8Array(10)].concat(M, [new Uint8Array(24), 2])),
        box('trak', box.apply(null, ['tkhd', 3, T, T, 1, 0, dur, 0, 0, 0, 0].concat(M, [f.W * 65536, f.H * 65536])),
          box('edts', box('elst', 0, 1, dur, late * d, 0x10000)),
          box('mdia', box('mdhd', 0, T, T, scale, dur, [0x55, 0xc4, 0, 0]), box('hdlr', 0, 0, 'vide', 0, 0, 0, 'Video\0'),
            box('minf', box('vmhd', 1, 0, 0), box('dinf', box('dref', 0, 1, box('url ', 1))), box.apply(null, stbl)))));
    }
    var size = S.reduce(function (a, s) { return a + s.size; }, 0), ftyp = box('ftyp', 'isom', 512, 'isomiso2avc1mp41'), at = ftyp.length + moov(0).length + 16, big = size + 16;
    return new Blob([ftyp, moov(at), bytes(1, 'mdat', Math.floor(big / 4294967296), big >>> 0)].concat(data), { type: 'video/mp4' });
  }
  /* RGBA to I420 in BT.709 at video levels (16 to 235), what editors expect of an MP4.
     Left to themselves, browsers differ: Chrome writes full-range colour. Neighbouring
     pixels are mostly alike here, so each colour is worked out once per run. */
  function toYUV(px, W, H, out) {
    var p = new Uint32Array(px.buffer, px.byteOffset, W * H), n = W * H, w = W >> 1, last = -1, y = 0, i;
    for (i = 0; i < n; i++) {
      var v = p[i];
      if (v !== last) { last = v; y = 16.5 + 0.182586 * (v & 255) + 0.614231 * (v >>> 8 & 255) + 0.062007 * (v >>> 16 & 255) | 0; }
      out[i] = y;
    }
    var U = n, V = n + w * (H >> 1), a0 = -1, u = 0, q = 0;
    for (var r = 0; r < H; r += 2) for (var c = 0, k = r * W; c < W; c += 2, k += 2) {
      var a = p[k], b = p[k + 1], d = p[k + W], e = p[k + W + 1];
      if (a !== a0 || b !== a || d !== a || e !== a) {
        var R = ((a & 255) + (b & 255) + (d & 255) + (e & 255)) / 4, G = ((a >>> 8 & 255) + (b >>> 8 & 255) + (d >>> 8 & 255) + (e >>> 8 & 255)) / 4, B = ((a >>> 16 & 255) + (b >>> 16 & 255) + (d >>> 16 & 255) + (e >>> 16 & 255)) / 4;
        u = 128.5 - 0.100644 * R - 0.338572 * G + 0.439216 * B | 0; q = 128.5 + 0.439216 * R - 0.398942 * G - 0.040274 * B | 0;
        a0 = b === a && d === a && e === a ? a : -1;
      }
      out[U++] = u; out[V++] = q;
    }
  }
  // The best H.264 this browser can make at this size.
  async function encoderFor(W, H, fps) {
    if (!global.VideoEncoder) return null;
    var rate = Math.round(Math.min(120e6, Math.max(12e6, W * H * fps * 0.32)));
    for (var p of ['6400', '4d00', '42e0', '4200']) for (var l of ['28', '2a', '32', '33', '34', '3c', '3e'])
      for (var br of [rate, rate / 2]) {
        var c = { codec: 'avc1.' + p + l, width: W, height: H, bitrate: Math.round(br), framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } };
        try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch (e) {}
      }
    return null;
  }

  // ── Zip, for the frames ──────────────────────────────────────────────
  var CRC = null;
  function crc(b) {
    if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c; } }
    var r = -1; for (var i = 0; i < b.length; i++) r = CRC[(r ^ b[i]) & 255] ^ (r >>> 8); return (r ^ -1) >>> 0;
  }
  function Zip() {
    var parts = [], dir = [], at = 0, n = 0, d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
    function le() { var o = []; for (var i = 0; i < arguments.length; i += 2) for (var k = 0; k < arguments[i + 1]; k++) o.push(Math.floor(arguments[i] / Math.pow(256, k)) & 255); return new Uint8Array(o); }
    this.add = function (name, u8) {
      var N = bytes(name), c = crc(u8), mid = bytes(le(10, 2, 0, 2, 0, 2, time, 2, day, 2, c, 4, u8.length, 4, u8.length, 4, N.length, 2, 0, 2));
      if (at + u8.length > 4e9) throw new Error('The frames come to more than 4 GB. Choose a smaller size, fewer frames a second or a shorter timeline.');
      // each frame goes straight into a Blob, which the browser can keep on disk
      parts.push(new Blob([le(0x04034b50, 4), mid, N, u8]));
      dir.push(le(0x02014b50, 4, 20, 2), mid, le(0, 2, 0, 2, 0, 2, 0, 4, at, 4), N); at += 30 + N.length + u8.length; n++;
    };
    this.end = function () { var L = dir.reduce(function (a, b) { return a + b.length; }, 0); return new Blob(parts.concat(dir, le(0x06054b50, 4, 0, 2, 0, 2, n, 2, n, 2, L, 4, at, 4, 0, 2)), { type: 'application/zip' }); };
  }

  /* o: { form: 'mp4' | 'png', W, H, fps: a key of RATES, a, back, look, steps, when, secs,
          stop: end on the last step, blur: as for moments(), tour: from tour(), in place of sc and steps, name, progress(done, of), cancelled() } → { blob, frames, seconds } */
  async function make(sc, o) {
    var rate = RATES[o.fps], fps = rate[0] / rate[1], look = o.look, reel = o.tour;
    if (!reel) {
      ready(sc, look, o); var inks = GG.inks(sc, look), cam = camera(sc, o.steps, o), all = o.stop ? sc.marks[sc.marks.length - 1].to : sc.total;
      reel = { length: all, at: function (t) { return { sc: sc, cam: cam, inks: inks, t: t, end: all }; } };
    }
    var length = reel.length, N = Math.max(1, Math.round(length * fps));
    var cv = document.createElement('canvas'); cv.width = o.W; cv.height = o.H;
    var ctx = cv.getContext('2d', { alpha: o.form === 'png' });
    var blob, breath = performance.now();
    async function rest(i) {
      if (o.cancelled && o.cancelled()) { var e = new Error('Stopped.'); e.stopped = true; throw e; }
      if (performance.now() - breath > 60) { if (o.progress) o.progress(i, N); await new Promise(function (r) { setTimeout(r, 0); }); breath = performance.now(); }
    }
    // The street map for this frame, asking ahead for what the next few seconds need.
    function tiles(P, t) {
      var st = o.map && o.map.streets; if (!st) return;
      var at = function (q) { return GG.sight(P.sc, P.cam.at(Math.min(q, P.end)), o.W, o.H, o.a); };
      return st.wait(P.sc, at(t), [0.4, 0.8, 1.2, 1.6, 2.4].map(function (d) { return at(t + d); }), o.map.under, o.cancelled);
    }
    var film = null;
    async function frame(i, back) {
      var P = reel.at(i / fps), t = P.t, X = Object.assign({}, o, { title: P.name }), T = moments(P.cam, t, o.W, o.H, o.blur, 1 / fps, P.end, !o.stop && !o.tour);
      if (T.length < 2) { await tiles(P, t); shot(ctx, P.sc, P.inks, look, P.cam, t, o.W, o.H, o.a, back, X); return; }
      film = film || new Film(o.W, o.H, !back); var there = 0, bare = Object.assign({}, X, { bare: true });
      for (var k = 0; k < T.length; k++) { await rest(i); await tiles(P, T[k]); there += shot(ctx, P.sc, P.inks, look, P.cam, T[k], o.W, o.H, o.a, back, bare) / T.length; film.add(ctx); }
      film.put(ctx); over(ctx, P.sc, look, P.cam, t, o.W, o.H, o.a, X, there);
    }
    if (o.form === 'png') {
      var zip = new Zip(), wide = String(N).length < 4 ? 4 : String(N).length;
      for (var i = 0; i < N; i++) {
        await rest(i); await frame(i, '');
        var b = await new Promise(function (r) { cv.toBlob(r, 'image/png'); });
        if (!b) throw new Error('This device ran out of room for the frames. Try a smaller size.');
        zip.add(o.name + '/' + o.name + '_' + String(i + 1).padStart(wide, '0') + '.png', new Uint8Array(await b.arrayBuffer()));
      }
      blob = zip.end();
    } else {
      var conf = await encoderFor(o.W, o.H, fps);
      if (!conf) throw new Error(global.VideoEncoder ? 'This browser can’t make an MP4 this large. Try a smaller size, or PNG frames.' : 'This browser can’t make an MP4. Use an up-to-date Chrome, Edge or Safari, or choose PNG frames.');
      var S = [], data = [], avcC = null, yuv = new Uint8Array(o.W * o.H * 3 / 2), broke = null, every = Math.max(1, Math.round(fps / 2));
      var enc = new VideoEncoder({ error: function (e) { broke = e; }, output: function (c, meta) {
        var d = meta && meta.decoderConfig;
        if (d && d.description && !avcC) {
          var q = d.description; avcC = new Uint8Array(q.buffer ? q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength) : q.slice(0));
        }
        var u = new Uint8Array(c.byteLength); c.copyTo(u); data.push(new Blob([u])); S.push({ size: u.length, key: c.type === 'key', frame: Math.round(c.timestamp * fps / 1e6) });
      } });
      enc.configure(conf);
      try {
        for (var j = 0; j < N; j++) {
          await rest(j); if (broke) throw broke;
          await frame(j, o.back);
          toYUV(ctx.getImageData(0, 0, o.W, o.H).data, o.W, o.H, yuv);
          var f = new VideoFrame(yuv, { format: 'I420', codedWidth: o.W, codedHeight: o.H, timestamp: Math.round(j / fps * 1e6), duration: Math.round(1e6 / fps),
            colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
          enc.encode(f, { keyFrame: j % every === 0 }); f.close();
          while (enc.encodeQueueSize > 4 && !broke) await new Promise(function (r) { setTimeout(r, 2); });
        }
        await enc.flush(); if (broke) throw broke;
      } finally { if (enc.state !== 'closed') enc.close(); }
      if (!avcC || S.length !== N) throw new Error('The browser’s video encoder dropped frames. Try again, or choose PNG frames.');
      blob = mp4(S, data, { W: o.W, H: o.H, rate: rate, avcC: avcC, colour: [1, 1, 1, 0] });
    }
    cv.width = cv.height = 0; if (o.progress) o.progress(N, N);
    return { blob: blob, frames: N, seconds: N / fps };
  }

  global.GeosonifyGroundVideo = { VERSION: VERSION, RATES: RATES, camera: camera, scene: scene, ready: ready, size: size, shot: shot, blurred: blurred, tour: tour, moments: moments, Film: Film, make: make, curve: curve, apartness: apartness, under: under };
})(typeof window !== 'undefined' ? window : globalThis);
