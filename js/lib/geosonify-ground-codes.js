/*
  geosonify-ground-codes.js
  Cells drawn as codes, for the ground grids and their videos: ChromaCoords, QR codes that
  open the place, Data Matrix codes, chessboards, and music on staves. Each is made by the library the
  app's own card uses, so a cell shows what its card would:

    chroma   RGB111Lib.generateCanvas. Twelve hex digits as colours, so it belongs to one
             level of one grid: HexByte's sixth, and HEALPix's order 22 (g.chroma).
    qr       A geosonify.org link in the public ?param=code grammar, for any grid that has a
             parameter. Obfuscated codes use its o or j flag. A passphrase is never in the
             link: &pass has the app ask for it.
    dm       The app's Data Matrix text: a letter for the mode (G or O for HexByte, H or Q
             for HEALPix, the capital O and Q obfuscated), the hex, and @order where the
             length alone doesn't give it.
    chess    ChessboardLib's board for the cell's hex: HexByte to level 11, HEALPix to order 44.
             A board has no room for @order, so, as on the app's card, one of an odd order
             reads as the first quarter of its cell.
    stave    VexFlowLib's grand stave: each symbol of the code is one to three notes, an octave
             up from the last. Not for scales more than half a
             semitone from the piano's notes, which the app doesn't put on a stave either.

  The caller passes look.art = { kind, fit: 'square' | 'fill', back: 'clear' | 'paper', levels: [..] }: plain data, so
  that it can be copied. ready(kind) fetches what a kind needs; until then its cells are blank.
*/
(function (global) {
  'use strict';
  var BASE = 'https://geosonify.org/?';
  var SUFFIX = { english: 'en', spanish: 'es', french: 'fr', italian: 'it', portuguese: 'pt', czech: 'cs', german: 'de', japanese: 'ja', korean: 'ko', chinese_simplified: 'zhs', chinese_traditional: 'zht' };

  // ── What each says ──
  function hp(g) { return g.group === 'HEALPix'; }
  function param(g, mode) {
    var obf = mode & 2, id = g.id;
    if (/^hpw_/.test(id)) return SUFFIX[id.slice(4)] ? 'hpw' + SUFFIX[id.slice(4)] + (obf ? 'j' : '') : '';
    if (hp(g) || g.group === 'Map and GIS grids') return id + (obf ? 'j' : '');
    return id + (obf ? 'o' : '');
  }
  function link(g, shown, mode) { return BASE + param(g, mode) + '=' + encodeURIComponent((g.full || g.code).call(g, shown)) + (mode & 1 ? '&pass' : ''); }
  function matrix(g, shown, mode) { return (hp(g) ? mode & 2 ? 'Q' : 'H' : mode & 2 ? 'O' : 'G') + (hp(g) ? g.hexed(shown) : g.code(shown)); }
  /* A board as the app's card shows it, in its style sheet's colours. A white piece is its
     solid shape in white with its outline over that; \uFE0E stops phones drawing emoji. */
  function board(s, n) {
    var B = global.ChessboardLib.toBoard(s.text, s.variant), cv = document.createElement('canvas'), x = cv.getContext('2d'), e = n * 0.04, k = (n - 2 * e) / 8; cv.width = cv.height = n;
    x.fillStyle = KINDS.chess.paper; x.fillRect(0, 0, n, n); x.fillStyle = '#6a5f4c'; x.fillRect(e * 0.7, e * 0.7, n - e * 1.4, n - e * 1.4);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.font = k * 0.86 + 'px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", sans-serif';
    var m = x.measureText('\u265A\uFE0E'), low = ((m.actualBoundingBoxAscent || k * 0.65) - (m.actualBoundingBoxDescent || 0)) / 2;
    for (var r = 7; r >= 0; r--) for (var f = 0; f < 8; f++) {
      var X = e + f * k, Y = e + (7 - r) * k, c = B[r * 8 + f]; x.fillStyle = (r + f) & 1 ? '#efe5cf' : '#b9a07d'; x.fillRect(X, Y, k + 0.5, k + 0.5);
    }
    for (r = 7; r >= 0; r--) for (f = 0; f < 8; f++) {
      c = B[r * 8 + f]; if (!c) continue; X = e + (f + 0.5) * k; Y = e + (7.5 - r) * k + low;
      var white = c <= 6, solid = String.fromCharCode(0x265A + (c - 1) % 6) + '\uFE0E';
      x.strokeStyle = white ? '#1c1c1c' : '#e6e6e6'; x.lineWidth = k * (white ? 0.07 : 0.05); x.strokeText(solid, X, Y); x.fillStyle = white ? '#fcfcfc' : '#161616'; x.fillText(solid, X, Y);
      if (white) { x.fillStyle = '#1c1c1c'; x.fillText(String.fromCharCode(0x2654 + c - 1) + '\uFE0E', X, Y); }
    }
    return cv;
  }
  function scale(g) {                                        // the app's name for a music grid's scale; null for plain C major; false if it has no stave
    if (g.group !== 'Music') return false; if (g.id === 'm') return null;
    var S = global.GeoScales, k = S && S.paramMap()[g.id]; if (!k) return false; k = k.replace(/^scale_/, ''); return S.usesTokenColumn(k) ? false : k;
  }

  // ── Drawings, as shapes, so that they stay sharp at any size: { w, h, ops: [[path, fill, stroke, width]] } ──
  /* One path for the lot, each row's runs joined, so no seams show. One white module goes round
     it, and past that to the quiet zone's width is clear, for the cell to show through. */
  function modules(n, m, quiet, dark) {
    var white = new Path2D(); white.rect(quiet - 1, quiet - 1, n + 2, m + 2);
    var p = new Path2D(); for (var r = 0; r < m; r++) for (var c = 0; c < n; c++) { if (!dark(r, c)) continue; var e = c; while (e < n && dark(r, e)) e++; p.rect(c + quiet, r + quiet, e - c, 1); c = e; }
    return { w: n + 2 * quiet, h: m + 2 * quiet, ops: [[white, '#ffffff', null, 0], [p, '#000000', null, 0]] };
  }
  function traced(svg, box) {                                // VexFlow's own shapes
    var ops = [], get = function (el, name) { for (; el && el.getAttribute; el = el.parentNode) { var v = el.getAttribute(name); if (v != null && v !== '') return v; } return null; };
    svg.querySelectorAll('path, rect').forEach(function (el) {
      var p, f = get(el, 'fill'), s = get(el, 'stroke'), A = function (n) { return +el.getAttribute(n) || 0; };
      if (el.tagName === 'rect') { p = new Path2D(); p.rect(A('x'), A('y'), A('width'), A('height')); } else p = new Path2D(el.getAttribute('d'));
      ops.push([p, f === 'none' ? null : f || '#000000', s && s !== 'none' ? s : null, parseFloat(get(el, 'stroke-width')) || 1]);
    });
    return { x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1], ops: ops };
  }
  /* The part of the app's stave (treble from 150 to 190, bass from 210 to 250, 5 a step) that
     L octaves use: the same for every cell of a level, so that neighbours' lines meet. */
  function room(L) { var up = Math.max(0, L - 8) * 40; return { up: up, top: 125 - Math.max(0, L * 7 + 6 - 38) * 5 + up, foot: 330 + up }; }
  function stave(spec) {
    var V = global.VexFlowLib, r = room(spec.L), H = r.foot - r.top, W = Math.max(NARROW * H, spec.aspect * H), div = document.createElement('div');
    if (!V.renderToElement(div, V.parseMusicalCode(spec.text, 0, spec.scale), { width: W + 40 - 2 * EDGE, height: 340, scale: 1, extraTopSpace: r.up })) return null;
    return traced(div, [20 - EDGE, r.top, 20 - EDGE + W, r.foot]);
  }
  var NARROW = 0.55, EDGE = 14;                              // the narrowest stave for its height; paper either side

  var KINDS = {
    chess: { paper: '#2f2a22', least: 14, fits: function (g, L) { return g.id === 'h' ? L >= 1 && L <= 11 : hp(g) && L <= 44; },
      spec: function (g, shown) { return { text: hp(g) ? g.hexed(shown).replace(/@.*/, '') : g.code(shown), variant: hp(g) ? 'healpix' : 'standard' }; }, canvas: board },
    chroma: { paper: '#000000', least: 0, fits: function (g, L) { return !!g.chroma && g.chroma.L === L; },
      spec: function (g, shown) { return { text: g.chroma.hex(shown), variant: g.chroma.kind }; },
      canvas: function (s, n) { return global.RGB111Lib.generateCanvas(s.text, { size: n, borderWidth: 0.5, notchSize: 0.5, variant: s.variant }); } },
    qr: { paper: '#ffffff', least: 20, fits: function (g, L) { return !!param(g, 0) && L >= Math.max(1, g.min) && L <= (hp(g) ? 60 : g.max); },
      load: function () { return global.BarcodeLib.ensureQRGenLoaded().then(function () { return typeof qrcode !== 'undefined'; }); },
      spec: function (g, shown, mode) { return { text: link(g, shown, mode) }; },
      shapes: function (s) { if (typeof qrcode === 'undefined') return null; var q = qrcode(0, 'L'); q.addData(s.text, 'Byte'); q.make(); var n = q.getModuleCount(); return modules(n, n, s.trim ? 1 : 4, function (r, c) { return q.isDark(r, c); }); } },
    dm: { paper: '#ffffff', least: 20, fits: function (g, L) { return g.id === 'h' ? L >= 1 && L <= 12 : hp(g) && L >= 1 && L <= 44; },
      load: function () { return global.BarcodeLib.ensureBwipLoaded(); },
      spec: function (g, shown, mode) { return { text: matrix(g, shown, mode) }; },
      shapes: function (s) { if (typeof bwipjs === 'undefined') return null; var d = bwipjs.raw('datamatrix', s.text, {})[0]; return modules(d.pixx, d.pixy, s.trim ? 1 : 3, function (r, c) { return d.pixs[r * d.pixx + c]; }); } },
    stave: { paper: '#ffffff', least: 44, fits: function (g, L) { return scale(g) !== false && L >= 1 && L <= 14; },
      load: function () { return global.VexFlowLib.ensureVexFlow(); }, wide: true,
      spec: function (g, shown, mode, L, aspect) { aspect = Math.max(NARROW, Math.round(aspect * 50) / 50); return { text: g.code(shown), scale: scale(g), L: L, aspect: aspect, id: g.id + L + '|' + aspect }; },
      shapes: function (s) { return global.VexFlowLib.hasVexFlow() ? stave(s) : null; } }
  };

  // ── Pictures of them, kept up to a limit, least recently used first to go ──
  var drawn = new Map(), kept = new Map(), held = 0;
  function picture(kind, s, px, frame) {
    var K = KINDS[kind], n = 32; while (n < px && n < 2048) n *= 2;
    var id = kind + '|' + (s.id || s.variant || (s.trim ? 't' : '')) + '|' + s.text, key = id + '|' + n, cv = kept.get(key); if (cv) { kept.delete(key); kept.set(key, cv); return cv; }
    if (K.canvas) cv = K.canvas(s, n);
    else {
      var D = drawn.get(id); if (!D) { D = K.shapes(s); if (!D) return null; if (drawn.size > 3000) drawn.clear(); drawn.set(id, D); }
      cv = document.createElement('canvas'); cv.width = n; cv.height = Math.max(1, Math.round(n * D.h / D.w)); var x = cv.getContext('2d');
      if (K.wide) { x.fillStyle = K.paper; x.fillRect(0, 0, cv.width, cv.height); }
      x.scale(n / D.w, cv.height / D.h); x.translate(-(D.x || 0), -(D.y || 0));
      D.ops.forEach(function (o) { if (o[1]) { x.fillStyle = o[1]; x.fill(o[0]); } if (o[2]) { x.strokeStyle = o[2]; x.lineWidth = o[3]; x.stroke(o[0]); } });
    }
    kept.set(key, cv); held += cv.width * cv.height;
    var most = Math.max(2.4e7, 5 * (frame || 0)), it = kept.entries();
    while (held > most || kept.size > 4000) { var old = it.next().value; if (old[1] === cv) break; kept.delete(old[0]); held -= old[1].width * old[1].height; old[1].width = old[1].height = 0; }
    return cv;
  }

  var got = {};
  function ready(kind) {
    var K = KINDS[kind]; if (!K || !K.load) return Promise.resolve(true);
    return Promise.resolve().then(K.load).then(function (ok) { got[kind] = !!ok; return !!ok; }, function () { return false; });
  }
  global.GeosonifyGroundCodes = { KINDS: KINDS, picture: picture, ready: ready, has: function (kind) { return !KINDS[kind] || !KINDS[kind].load || !!got[kind]; },
    fits: function (kind, g, L) { return !!KINDS[kind] && KINDS[kind].fits(g, L); }, link: link, matrix: matrix };
})(typeof window !== 'undefined' ? window : globalThis);
