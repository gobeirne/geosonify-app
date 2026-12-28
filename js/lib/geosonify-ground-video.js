/*
  geosonify-ground-video.js  v0.2.1  — the ground grid as a video, for editing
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

  Around a step that shows nothing the camera holds while the grid leaves, then is
  already in the next step's place when it returns: the cut happens unseen.

  Frames are exact: frame i is time i / fps, whatever the computer's speed.
*/
(function (global) {
  'use strict';
  var VERSION = 'v0.2.1', GG = global.GeosonifyGroundGrid;
  // Editors' rates as fractions: 29.97 is 30000/1001.
  var RATES = { '24': [24000, 1000], '25': [25000, 1000], '29.97': [30000, 1001], '30': [30000, 1000], '50': [50000, 1000], '59.94': [60000, 1001], '60': [60000, 1000] };

  // ── The camera ───────────────────────────────────────────────────────
  function under(sc, L) {                                    // the cell of level L under the pin
    var cs = sc.sets[L], g = sc.g, key = null, q = sc.frame.to([sc.o.lat, sc.o.lon]).map(function (v) { return v * sc.factor; });
    try { key = g.at(sc.o.lat, sc.o.lon, L).k; } catch (e) {}
    return cs.filter(function (c) { return c.k === key; })[0] ||
      cs.reduce(function (a, b) { return Math.hypot(b.m[0] - q[0], b.m[1] - q[1]) < Math.hypot(a.m[0] - q[0], a.m[1] - q[1]) ? b : a; });
  }
  /* o: { W, H, a: turn in radians, when: 'with' | 'after' | 'before' the split, secs, weight }
     Returns at(t) → { x, y: metres in the middle of the frame, s: pixels a metre }. */
  function camera(sc, steps, o) {
    var ca = Math.cos(o.a), sa = Math.sin(o.a);
    function frame(pts, fill) {                              // the view that fits these points
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      pts.forEach(function (p) { var x = p[0] * ca + p[1] * sa, y = p[0] * sa - p[1] * ca; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
      var X = (x0 + x1) / 2, Y = (y0 + y1) / 2;
      return { x: X * ca + Y * sa, y: X * sa - Y * ca, s: Math.min(o.W / (x1 - x0), o.H / (y1 - y0)) * fill };
    }
    var pts = [sc.root].concat(sc.near).reduce(function (a, c) { return a.concat(c.P); }, []);
    if (sc.o.north !== false && sc.fx) pts = pts.concat([].concat.apply([], sc.fx.north));
    var all = frame(pts, 0.94), last = all;
    var views = steps.map(function (s) {
      if (s.none) return null;
      var c = s.cam || 'stay', cell = under(sc, s.level), v = last;
      if (c === 'all') v = all;
      else if (c === 'start') v = frame(sc.root.P, 0.86);
      else if (c === 'cell') v = frame(cell.P, 0.8);
      else if (c === 'near') v = cell === sc.root ? all : frame(cell.P, 0.3);
      else if (c === 'zoom') { v = frame(cell.P, 1); v.s = all.s * (s.zoom || 1); }
      return (last = v);
    });
    for (var h = 2 * steps.length - 1; h >= 0; h--) if (!views[h % steps.length]) views[h % steps.length] = views[(h + 1) % steps.length];
    var M = sc.marks, n = M.length, moves = [];
    function same(a, b) { return Math.abs(a.s / b.s - 1) < 1e-6 && Math.hypot(a.x - b.x, a.y - b.y) * a.s < 0.01; }
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n, home = j === 0; if (same(views[i], views[j])) continue;
      if (M[j].none) { if (!home) moves.push({ a: M[j].from, b: M[j].from, from: views[i], to: views[j] }); continue; }
      var a = M[i].to, b = home ? sc.total : M[j].from, when = o.when;
      if (home && when === 'after') when = 'with';           // the way back belongs to the end, not the opening
      if (when === 'with' && b - a < 0.05) when = home ? 'before' : 'after';   // no split here to go with
      if (when === 'after') { a = M[j].from; b = a + Math.min(o.secs, (M[j].to - a) * 0.9); }
      if (when === 'before') { b = a; a = b - Math.min(o.secs, (b - M[i].from) * 0.9); }
      moves.push({ a: a, b: b, from: views[i], to: views[j] });
    }
    moves.sort(function (p, q) { return p.a - q.a; });
    function at(t) {
      var v = views[0];
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i]; if (t < m.a) break;
        v = m.to; if (t >= m.b) continue;
        var u = (t - m.a) / (m.b - m.a), e = u * u * u * (u * (u * 6 - 15) + 10), p = m.from, q = m.to;
        var w0 = 1 / p.s, w1 = 1 / q.s, w = w0 * Math.pow(w1 / w0, e), f = Math.abs(w1 / w0 - 1) < 1e-3 ? e : (w - w0) / (w1 - w0);
        return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, s: 1 / w };
      }
      return v;
    }
    return { at: at, views: views, moves: moves, all: all };
  }

  /* The scene to film. b: what build() takes; o: as for camera(), with stop; cap: most
     cells in a level. With 'only the cell under the pin' chosen, that is what splits. */
  function scene(b, o, cap) {
    var thin = GG.build(Object.assign({}, b, { scope: 'pin' })), look = { weight: o.weight || 1, opacity: 0, fills: [] };
    if (b.scope === 'pin') return thin;
    ready(thin, look, o);
    var cam = camera(thin, b.steps, o), M = thin.marks, n = M.length, ca = Math.cos(o.a), sa = Math.sin(o.a), seen = {};
    thin.levels.forEach(function (L) {                       // the views while each level shows
      var S = seen[L] = [], last = null;
      M.forEach(function (m, i) {
        var next = M[(i + 1) % n], end = i + 1 < n ? next.from : thin.total;
        if (m.level >= L) take(m.from, m.to, 1);
        if (Math.max(m.level, next.level) >= L && !(o.stop && i === n - 1)) take(m.to, end, next.level < L ? 2 : 1);
      });
      function take(a, b, way) {
        for (var k = 0, K = Math.max(1, Math.ceil((b - a) * 12)); k <= K; k++) {
          var v = cam.at(Math.min(a + (b - a) * k / K, thin.total - 1e-6));
          if (!last || last.v.x !== v.x || last.v.y !== v.y || last.v.s !== v.s || last.way !== way) S.push(last = { v: v, way: way, w: o.W / 2 / v.s, h: o.H / 2 / v.s });
        }
      }
    });
    function see(c, L) {
      var r = Math.max.apply(null, c.P.map(function (p) { return Math.hypot(p[0] - c.m[0], p[1] - c.m[1]); })), best = 0;
      for (var S = seen[L], i = 0; i < S.length; i++) {
        var q = S[i], x = c.m[0] - q.v.x, y = c.m[1] - q.v.y;
        if (Math.abs(x * ca + y * sa) < q.w + r && Math.abs(x * sa - y * ca) < q.h + r) { if (q.way === 1) return 1; best = 2; }
      }
      return best;
    }
    function now(c, t) {
      var v = cam.at(t % thin.total), r = Math.max.apply(null, c.P.map(function (p) { return Math.hypot(p[0] - c.m[0], p[1] - c.m[1]); })), x = c.m[0] - v.x, y = c.m[1] - v.y;
      return Math.abs(x * ca + y * sa) < o.W / 2 / v.s + r && Math.abs(x * sa - y * ca) < o.H / 2 / v.s + r;
    }
    return GG.build(Object.assign({}, b, { film: { see: see, now: now, cap: cap || 150000 } }));
  }
  function ready(sc, look, o) {                              // sets sc.fx, which the camera reads
    GG.draw(document.createElement('canvas').getContext('2d'), sc, { inks: GG.inks(sc, look), W: 1, H: 1 }, look, 0, 1e-6, 0, 0, o.a);
  }

  /* Draws time t. back: a colour, or '' for transparent. */
  function shot(ctx, sc, inks, look, cam, t, W, H, a, back) {
    var v = cam.at(t), ca = Math.cos(a), sa = Math.sin(a);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    if (back) { ctx.fillStyle = back; ctx.fillRect(0, 0, W, H); }
    if ('textRendering' in ctx) ctx.textRendering = 'geometricPrecision';   // letters glide, not jitter
    GG.draw(ctx, sc, { inks: inks, W: W, H: H }, look, t, v.s, W / 2 - (v.x * ca + v.y * sa) * v.s, H / 2 - (v.x * sa - v.y * ca) * v.s, a);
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
          stop: end on the last step, name, progress(done, of), cancelled() } → { blob, frames, seconds } */
  async function make(sc, o) {
    var rate = RATES[o.fps], fps = rate[0] / rate[1], look = o.look, inks = GG.inks(sc, look);
    var length = o.stop ? sc.marks[sc.marks.length - 1].to : sc.total, N = Math.max(1, Math.round(length * fps));
    var cv = document.createElement('canvas'); cv.width = o.W; cv.height = o.H;
    var ctx = cv.getContext('2d', { alpha: o.form === 'png' });
    ready(sc, look, o);
    var cam = camera(sc, o.steps, o), blob, breath = performance.now();
    async function rest(i) {
      if (o.cancelled && o.cancelled()) { var e = new Error('Stopped.'); e.stopped = true; throw e; }
      if (performance.now() - breath > 60) { if (o.progress) o.progress(i, N); await new Promise(function (r) { setTimeout(r, 0); }); breath = performance.now(); }
    }
    if (o.form === 'png') {
      var zip = new Zip(), wide = String(N).length < 4 ? 4 : String(N).length;
      for (var i = 0; i < N; i++) {
        await rest(i); shot(ctx, sc, inks, look, cam, i / fps, o.W, o.H, o.a, '');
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
          shot(ctx, sc, inks, look, cam, j / fps, o.W, o.H, o.a, o.back);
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

  global.GeosonifyGroundVideo = { VERSION: VERSION, RATES: RATES, camera: camera, scene: scene, ready: ready, shot: shot, make: make, apartness: apartness, under: under };
})(typeof window !== 'undefined' ? window : globalThis);
