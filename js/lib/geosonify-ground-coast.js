/*
  geosonify-ground-coast.js  v0.2  — coastlines under and over the ground grid's video
  (29 Dec 2026). Used by tools/ground-grid.html only.

  Data: tools/coastline-10m.bin, from Natural Earth's 1:10m land (public domain); made by
  tools/make-coastline.js. True to a kilometre or two, so it fades out as the frame
  narrows from 120 km to 40 km, before that starts to show.

  Coasts go through the scene's own layout. For grids in latitude and longitude that is
  flat. For HEALPix it is HEALPix's own map, which is cut at the poles into gores, so the
  land is first cut along the same lines (BOXES, below) and each piece stays whole.
*/
(function (global) {
  'use strict';
  var D = Math.PI / 180, rings = null, job = null, FAR = 120e3, NEAR = 40e3;
  function load(url) {
    return job || (job = fetch(url).then(function (r) { if (!r.ok) throw new Error('The coastline file didn\u2019t load.'); return r.arrayBuffer(); }).then(function (b) {
      var u = new Uint8Array(b), i = 0, out = [];
      function num() { var v = 0, m = 1, c; do { c = u[i++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }
      function step() { var v = num(); return v % 2 ? -(v + 1) / 2 : v / 2; }
      for (var n = num(); n > 0; n--) { var k = num(), r = new Float64Array(k * 2), x = 0, y = 0; for (var j = 0; j < k; j++) { x += step(); y += step(); r[2 * j] = x / 2000; r[2 * j + 1] = y / 2000; } out.push(unroll(r)); }
      return (rings = out);
    }).catch(function (e) { job = null; throw e; }));
  }
  // The data jumps from 180 to -180 where land crosses the date line: carry on past it
  // instead. A ring that goes right round (Antarctica) is closed along the pole.
  function unroll(r) {
    var add = 0, n = r.length;
    for (var i = 2; i < n; i += 2) { var d = r[i] + add - r[i - 2]; if (d > 180) add -= 360; else if (d < -180) add += 360; r[i] += add; }
    var gap = r[0] - r[n - 2]; if (Math.abs(gap) < 180) return r;
    var p = r[1] < 0 ? -90 : 90, end = r[0] - 360 * Math.sign(gap); return Array.from(r).concat([end, r[1], end, p, r[0], p]);
  }
  // A ring cut to a box, as [lon, lat, lon, lat, …].
  function clip(r, box) {
    [[0, box[0], 1], [0, box[1], -1], [1, box[2], 1], [1, box[3], -1]].forEach(function (e) {
      var o = [], n = r.length, k = e[0];
      for (var i = 0; i < n; i += 2) {
        var j = (i + 2) % n, a = (r[i + k] - e[1]) * e[2] >= 0, b = (r[j + k] - e[1]) * e[2] >= 0; if (a) o.push(r[i], r[i + 1]);
        if (a !== b) { var f = (e[1] - r[i + k]) / (r[j + k] - r[i + k]), p = [0, 0]; p[k] = e[1]; p[1 - k] = r[i + 1 - k] + (r[j + 1 - k] - r[i + 1 - k]) * f; o.push(p[0], p[1]); }
      }
      r = o;
    });
    return r;
  }
  var MID = Math.asin(2 / 3) / D, BOXES = [[-900, 900, -MID, MID]];
  [-360, -270, -180, -90, 0, 90, 180, 270].forEach(function (l) { BOXES.push([l, l + 90, MID, 91], [l, l + 90, -91, -MID]); });
  // Does this edge run along the side of its box?
  function along(b, x, y, X, Y) { return [0, 1, 2, 3].some(function (e) { return e < 2 ? Math.abs(x - b[e]) < 1e-9 && Math.abs(X - b[e]) < 1e-9 : Math.abs(y - b[e]) < 1e-9 && Math.abs(Y - b[e]) < 1e-9; }); }
  /* Where the scene puts a longitude and latitude: { cut: whether shapes must first be cut to
     the boxes, boxes: [{ box: [west, east, south, north], put(lon, lat) → scene metres }],
     turn: metres from one copy of the world to the next }. */
  function layout(sc) {
    if (sc.layout) return sc.layout;
    var k = sc.factor, hp = sc.plane;
    if (!hp) {
      var l0 = sc.centre[1], la = sc.centre[0], kx = sc.frame.to([la, l0 + 1])[0] * k, ky = sc.frame.to([la + 1, l0])[1] * k;
      return (sc.layout = { cut: false, turn: [360 * kx, 0], boxes: [{ box: [-900, 900, -91, 91], put: function (x, y) { return [(x - l0) * kx, (y - la) * ky]; } }] });
    }
    var a0 = hp(0, 0), a1 = hp(4, -4);
    return (sc.layout = { cut: true, turn: [(a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k], boxes: BOXES.map(function (b, n) { return { box: b, put: function (x, y) {
      var z = Math.sin(y * D), t = x * D, u; if (!n) u = 3 * Math.PI / 8 * z; else { var s = 2 - Math.sqrt(3 * (1 - Math.abs(z))); t -= (s - 1) * (t - (b[0] + 45) * D); u = Math.PI / 4 * s * (z < 0 ? -1 : 1); }
      var p = hp((t + u) / (Math.PI / 2), (u - t) / (Math.PI / 2)); return [p[0] * k, p[1] * k];
    } }; }) });
  }
  /* The land in a scene's metres, once for each scene: pieces { X, Y, cut: 1 where the edge
     to the next point is the data's or a gore's edge and not a coast, box, runs }. */
  function lay(sc) {
    if (sc.coast) return sc.coast;
    var out = [];
    function piece(r, put, seam) {
      var n = r.length / 2; if (n < 3) return;
      var P = { X: new Float64Array(n), Y: new Float64Array(n), cut: new Uint8Array(n), box: [1e99, 1e99, -1e99, -1e99], runs: [] };
      for (var i = 0; i < n; i++) { var p = put(r[2 * i], r[2 * i + 1]), j = (i + 1) % n; P.X[i] = p[0]; P.Y[i] = p[1]; P.cut[i] = seam(r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1]) ? 1 : 0; }
      for (var a = 0; a < n; a += 48) {                      // short runs, so what is out of view is passed over
        var b = Math.min(n, a + 48), B = [1e99, 1e99, -1e99, -1e99];
        for (var q = a; q <= b; q++) { var m = q % n; B = [Math.min(B[0], P.X[m]), Math.min(B[1], P.Y[m]), Math.max(B[2], P.X[m]), Math.max(B[3], P.Y[m])]; }
        P.runs.push([a, b, B]); P.box = [Math.min(P.box[0], B[0]), Math.min(P.box[1], B[1]), Math.max(P.box[2], B[2]), Math.max(P.box[3], B[3])];
      }
      out.push(P);
    }
    function dataEdge(x, y, X, Y) { return (Math.abs(x - X) < 1e-9 && Math.abs(Y - y) > 3) || (y < -89.9 && Y < -89.9); }
    var Y = layout(sc);
    rings.forEach(function (r) {
      if (!Y.cut) return piece(r, Y.boxes[0].put, dataEdge);
      var x0 = 999, x1 = -999, y0 = 99, y1 = -99; for (var i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
      Y.boxes.forEach(function (o) {
        var b = o.box; if (x1 < b[0] || x0 > b[1] || y1 < b[2] || y0 > b[3]) return;
        piece(x0 >= b[0] && x1 <= b[1] && y0 >= b[2] && y1 <= b[3] ? r : clip(r, b), o.put, function (x, y, X, Y) { return dataEdge(x, y, X, Y) || along(b, x, y, X, Y); });
      });
    });
    sc.coast = { list: out, turn: Y.turn };
    return sc.coast;
  }
  // How strongly to show the coast when the frame is this many metres wide.
  function strength(m) { return Math.max(0, Math.min(1, Math.log(m / NEAR) / Math.log(FAR / NEAR))); }
  /* Adds the coast to the path. V: { x, y, s, m: [a, b, c, d] turning metres east and north
     into the frame's right and down, W, H }. fill: whole outlines, for land; else only the
     coasts themselves. */
  function trace(ctx, sc, V, fill) {
    var C = lay(sc), m = V.m, det = m[0] * m[3] - m[1] * m[2], w = V.W / 2 / V.s, h = V.H / 2 / V.s;
    var rx = (Math.abs(m[3]) * w + Math.abs(m[1]) * h) / Math.abs(det) * 1.02, ry = (Math.abs(m[2]) * w + Math.abs(m[0]) * h) / Math.abs(det) * 1.02;
    for (var q = -2; q < 3; q++) {                           // the pin can lie a turn and more from the map's far edge
      var ox = C.turn[0] * q - V.x, oy = C.turn[1] * q - V.y, out = function (B) { return B[2] + ox < -rx || B[0] + ox > rx || B[3] + oy < -ry || B[1] + oy > ry; };
      C.list.forEach(function (P) {
        if (out(P.box) || (P.box[2] - P.box[0] + P.box[3] - P.box[1]) * V.s < 1.2) return;
        var n = P.X.length, down = false, lx = 0, ly = 0;
        function to(i, force) {
          var x = P.X[i] + ox, y = P.Y[i] + oy, X = V.W / 2 + (m[0] * x + m[1] * y) * V.s, Y = V.H / 2 + (m[2] * x + m[3] * y) * V.s;
          if (!down) { ctx.moveTo(X, Y); down = true; } else if (!force && Math.abs(X - lx) + Math.abs(Y - ly) < 0.8) return; else ctx.lineTo(X, Y);
          lx = X; ly = Y;
        }
        P.runs.forEach(function (R) {
          var gone = out(R[2]), small = (R[2][2] - R[2][0] + R[2][3] - R[2][1]) * V.s < 1;
          if (gone && !fill) { down = false; return; }
          if (gone || (small && fill)) { to(R[0], true); return; }
          for (var i = R[0]; i < R[1]; i++) { to(i); if (!fill && P.cut[i]) { to(i, true); down = false; } }
          if (!fill && down) to(R[1] % n, true);
        });
        if (fill && down) ctx.closePath();
      });
    }
  }
  global.GeosonifyGroundCoast = { load: load, ready: function () { return !!rings; }, strength: strength, trace: trace, layout: layout, clip: clip, along: along };
})(typeof window !== 'undefined' ? window : globalThis);
