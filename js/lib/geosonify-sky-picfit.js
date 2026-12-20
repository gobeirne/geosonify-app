/*
  geosonify-sky-picfit.js v1.1 — a picture lined up on the sky: the maths

  WP3.9 step 3 (6 Dec 2026). The sky form of WP3.10's pic= / picfit=. On a
  sky link (frame=icrs) the three picfit= codes are the picture's top-left,
  top-right and bottom-left corners on the celestial sphere, ICRS, as the sky
  frame's codes always are: latitude = declination, longitude = right
  ascension folded into [-180, 180] (the core profile's Base64 grid, 9
  characters, about 0.005" in declination).

  WHAT THE CORNERS MEAN. Between its corners the picture is linear in the
  gnomonic (TAN) plane touching the sphere at the picture's middle, defined as
  the normalised sum of the unit vectors of the top-right and bottom-left
  corners. That is exactly a FITS TAN world coordinate system with a CD
  matrix: cornersToWcs() and wcsToCorners() convert both ways without loss
  (beyond the codes' own rounding). SIP distortion terms, if a header has
  them, are not carried: over a press picture or a phone photo of the sky
  they are typically under a pixel or two.

  PIXEL CONVENTIONS. FITS and AVM count pixel rows from the BOTTOM; Aladin
  draws a JPEG with that convention, so WCS made here are bottom-origin.
  astrometry.net, given a JPEG or PNG, counts from the TOP (Dustin Lang,
  astrometry mailing list, Jan 2019: "(1,1) is the top-left corner" for those
  files), so headers from it are read top-origin. Pixel centres are integers;
  a picture W wide spans x = 0.5 .. W + 0.5.

  FITTING. Match points pairs are fitted in the tangent plane at the pairs'
  mean direction, with the plane's x running WEST (-xi): a sky picture shown
  normally has east on the left, so in that plane it is an ordinary rotation
  and scale. Two or three pairs: a similarity (position, scale, rotation);
  four or more: an affine (also stretch, skew and a mirrored picture), both
  least squares. Residuals are reported in arcseconds.

  EXPORT (v1.1, Dec 2026). The alignment goes out in the two forms astronomy
  software reads:
    - a FITS WCS header as text (wcsHeaderText): one 80-character card per
      line, bottom-origin, RA---TAN/DEC--TAN with a CD matrix, NAXIS1/NAXIS2
      the picture's size. DS9 (WCS > Replace), Astropy and parseHeader() here
      read it.
    - AVM 1.2 tags (avmXmp), as an XMP sidecar or written into a copy of the
      JPEG itself (jpegWithXmp), which WorldWide Telescope, Aladin, PyAVM and
      Geosonify's own press-picture reader place automatically. AVM states
      Scale and Rotation (FITS CDELT and CROTA2); a fitted picture with skew
      (Match stars with four or more pairs) keeps it only in Spatial.CDMatrix,
      which AVM 1.2 still defines, deprecated.
  scaleWcs() carries a WCS to another pixel size of the same picture (a
  Commons original is often larger than the 2,560-pixel copy read here).

  Pure functions, no DOM: runs in node (see the scratch tests).
*/
(function (global) {
  'use strict';
  var VERSION = 'v1.1';
  var D = Math.PI / 180;

  function unit(ra, dec) { var r = ra * D, d = dec * D; return [Math.cos(d) * Math.cos(r), Math.cos(d) * Math.sin(r), Math.sin(d)]; }
  function radec(v) {
    var n = Math.hypot(v[0], v[1], v[2]);
    var ra = Math.atan2(v[1], v[0]) / D, dec = Math.asin(v[2] / n) / D;
    return [(ra % 360 + 360) % 360, dec];
  }
  // Gnomonic projection about (ra0, dec0): [xi, eta] in degrees, xi east.
  function tanProject(ra, dec, ra0, dec0) {
    var a = (ra - ra0) * D, d = dec * D, d0 = dec0 * D;
    var cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(a);
    if (cosc <= 1e-9) return null;                         // behind the tangent plane
    return [Math.cos(d) * Math.sin(a) / cosc / D,
            (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(a)) / cosc / D];
  }
  function tanDeproject(xi, eta, ra0, dec0) {
    var x = xi * D, y = eta * D, a0 = ra0 * D, d0 = dec0 * D;
    var den = Math.cos(d0) - y * Math.sin(d0);
    var ra = a0 + Math.atan2(x, den);
    var dec = Math.atan2(Math.sin(d0) + y * Math.cos(d0), Math.sqrt(x * x + den * den));
    return [((ra / D) % 360 + 360) % 360, dec / D];
  }
  function sepArcsec(a, b) {   // haversine, never arccos
    var d1 = a[1] * D, d2 = b[1] * D, dd = d2 - d1, dr = (b[0] - a[0]) * D;
    var h = Math.sin(dd / 2) * Math.sin(dd / 2) + Math.cos(d1) * Math.cos(d2) * Math.sin(dr / 2) * Math.sin(dr / 2);
    return 2 * Math.asin(Math.min(1, Math.sqrt(h))) / D * 3600;
  }

  // The tangent point for a set of corners: middle of the TR–BL diagonal.
  function middle(k) {
    var a = unit(k.tr[0], k.tr[1]), b = unit(k.bl[0], k.bl[1]);
    return radec([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  }

  /*
    cornersToWcs(k, W, H): k = { tl, tr, bl } as [ra, dec] degrees; W, H the
    picture's pixel size. Returns a FITS TAN WCS (bottom-origin, CD matrix).
  */
  function cornersToWcs(k, W, H) {
    var c = middle(k);
    var p = { tl: tanProject(k.tl[0], k.tl[1], c[0], c[1]), tr: tanProject(k.tr[0], k.tr[1], c[0], c[1]), bl: tanProject(k.bl[0], k.bl[1], c[0], c[1]) };
    if (!p.tl || !p.tr || !p.bl) return null;
    var cd11 = (p.tr[0] - p.tl[0]) / W, cd21 = (p.tr[1] - p.tl[1]) / W;
    var cd12 = (p.tl[0] - p.bl[0]) / H, cd22 = (p.tl[1] - p.bl[1]) / H;
    var det = cd11 * cd22 - cd12 * cd21;
    if (!det) return null;
    // Pixel of the tangent point: TL corner (0.5, H + 0.5) minus CD^-1 · (xi, eta) of TL.
    var ix = ( cd22 * p.tl[0] - cd12 * p.tl[1]) / det, iy = (-cd21 * p.tl[0] + cd11 * p.tl[1]) / det;
    return { NAXIS: 2, NAXIS1: W, NAXIS2: H, CTYPE1: 'RA---TAN', CTYPE2: 'DEC--TAN', RADESYS: 'ICRS',
             CRVAL1: c[0], CRVAL2: c[1], CRPIX1: 0.5 - ix, CRPIX2: H + 0.5 - iy,
             CD1_1: cd11, CD1_2: cd12, CD2_1: cd21, CD2_2: cd22 };
  }

  // Any of CD, PC + CDELT, or CDELT + CROTA2, as a CD matrix.
  function cdOf(w) {
    if (isFinite(w.CD1_1) || isFinite(w.CD2_2)) return [+w.CD1_1 || 0, +w.CD1_2 || 0, +w.CD2_1 || 0, +w.CD2_2 || 0];
    var c1 = +w.CDELT1, c2 = isFinite(w.CDELT2) ? +w.CDELT2 : Math.abs(c1);
    if (!isFinite(c1)) return null;
    if (isFinite(w.PC1_1) || isFinite(w.PC2_2)) {
      return [c1 * (isFinite(w.PC1_1) ? +w.PC1_1 : 1), c1 * (+w.PC1_2 || 0), c2 * (+w.PC2_1 || 0), c2 * (isFinite(w.PC2_2) ? +w.PC2_2 : 1)];
    }
    var r = (+w.CROTA2 || 0) * D;
    return [c1 * Math.cos(r), -c2 * Math.sin(r), c1 * Math.sin(r), c2 * Math.cos(r)];
  }
  function pixToWorld(w, x, y) {
    var cd = cdOf(w); if (!cd) return null;
    var dx = x - w.CRPIX1, dy = y - w.CRPIX2;
    return tanDeproject(cd[0] * dx + cd[1] * dy, cd[2] * dx + cd[3] * dy, +w.CRVAL1, +w.CRVAL2);
  }
  function worldToPix(w, ra, dec) {
    var cd = cdOf(w); if (!cd) return null;
    var p = tanProject(ra, dec, +w.CRVAL1, +w.CRVAL2); if (!p) return null;
    var det = cd[0] * cd[3] - cd[1] * cd[2];
    return [w.CRPIX1 + (cd[3] * p[0] - cd[1] * p[1]) / det, w.CRPIX2 + (-cd[2] * p[0] + cd[0] * p[1]) / det];
  }
  /*
    wcsToCorners(w, W, H, origin): the corners of a W × H picture described by
    w; origin 'bottom' (FITS, AVM: the default) or 'top' (astrometry.net for a
    JPEG or PNG).
  */
  function wcsToCorners(w, W, H, origin) {
    var top = origin === 'top';
    var tl = pixToWorld(w, 0.5, top ? 0.5 : H + 0.5), tr = pixToWorld(w, W + 0.5, top ? 0.5 : H + 0.5), bl = pixToWorld(w, 0.5, top ? H + 0.5 : 0.5);
    return tl && tr && bl ? { tl: tl, tr: tr, bl: bl } : null;
  }
  // Picture fraction (u from the left, v from the top) of a sky position, and back.
  function fracOf(k, W, H, ra, dec) {
    var w = cornersToWcs(k, W, H); if (!w) return null;
    var p = worldToPix(w, ra, dec); if (!p) return null;
    return [(p[0] - 0.5) / W, (H + 0.5 - p[1]) / H];
  }
  function atFrac(k, W, H, u, v) {
    var w = cornersToWcs(k, W, H); if (!w) return null;
    return pixToWorld(w, 0.5 + u * W, H + 0.5 - v * H);
  }
  function flipVertical(k) {     // the picture upside down in place: rows reversed
    var br = brOf(k);
    return { tl: k.bl, tr: br, bl: k.tl };
  }
  function brOf(k) {
    var c = middle(k);
    var a = tanProject(k.tr[0], k.tr[1], c[0], c[1]), b = tanProject(k.bl[0], k.bl[1], c[0], c[1]), t = tanProject(k.tl[0], k.tl[1], c[0], c[1]);
    return tanDeproject(a[0] + b[0] - t[0], a[1] + b[1] - t[1], c[0], c[1]);
  }

  /*
    A FITS header, as text (pasted, one card per line) or as the bytes of a
    header-only FITS file such as astrometry.net's wcs.fits (80-character
    cards, no line breaks). Returns { cards, wcs, width, height, origin,
    solver, sip } or throws an Error saying what is missing.
  */
  function parseHeader(src) {
    var text = typeof src === 'string' ? src
      : new TextDecoder('latin1').decode(src instanceof ArrayBuffer ? new Uint8Array(src) : src);
    var lines = /\r|\n/.test(text.slice(0, 2880)) ? text.split(/\r\n|\r|\n/) : (text.match(/[\s\S]{1,80}/g) || []);
    var cards = {};
    lines.forEach(function (l) {
      var m = /^\s*([A-Z0-9_-]{1,8})\s*=\s*('(?:[^']|'')*'|[^\/]*)/.exec(l);
      if (!m || cards[m[1]] !== undefined) return;
      var v = m[2].trim();
      if (/^'/.test(v)) v = v.slice(1, -1).replace(/''/g, "'").trim();
      else if (/^[TF]$/.test(v)) v = v === 'T';
      else if (v !== '' && isFinite(+v.replace(/D/i, 'E'))) v = +v.replace(/D/i, 'E');
      cards[m[1]] = v;
    });
    var ct1 = String(cards.CTYPE1 || ''), ct2 = String(cards.CTYPE2 || '');
    if (!ct1 || !ct2) throw new Error('No CTYPE1/CTYPE2 in that header: is it a WCS header?');
    if (!/^RA---TAN/.test(ct1) || !/^DEC--TAN/.test(ct2)) throw new Error('Only RA---TAN / DEC--TAN headers can be read (this one is ' + ct1 + ', ' + ct2 + ').');
    if (!isFinite(cards.CRVAL1) || !isFinite(cards.CRVAL2) || !isFinite(cards.CRPIX1) || !isFinite(cards.CRPIX2)) throw new Error('The header lacks CRVAL1/2 or CRPIX1/2.');
    var w = {};
    ['CRVAL1', 'CRVAL2', 'CRPIX1', 'CRPIX2', 'CD1_1', 'CD1_2', 'CD2_1', 'CD2_2', 'CDELT1', 'CDELT2', 'CROTA2', 'PC1_1', 'PC1_2', 'PC2_1', 'PC2_2']
      .forEach(function (k) { if (isFinite(cards[k]) && cards[k] !== '') w[k] = +cards[k]; });
    if (!cdOf(w)) throw new Error('The header has no scale (CD or CDELT).');
    var solver = /astrometry\.net/i.test(text) || isFinite(cards.IMAGEW);
    var width = +(cards.IMAGEW || cards.NAXIS1 || 0), height = +(cards.IMAGEH || cards.NAXIS2 || 0);
    var radesys = String(cards.RADESYS || cards.RADECSYS || '').toUpperCase();
    return { cards: cards, wcs: w, width: width || null, height: height || null,
             origin: solver ? 'top' : 'bottom', solver: solver ? 'astrometry.net' : null,
             sip: /SIP/.test(ct1) || isFinite(cards.A_ORDER), frameNote: radesys && radesys !== 'ICRS' && radesys !== 'FK5' ? radesys : '' };
  }

  /*
    fitPairs(pairs, W, H): pairs [{ u, v, ra, dec }], u, v the picture
    fraction from the top left. Returns { corners, residualsArcsec, model } or
    null for fewer than two pairs or a degenerate set.
  */
  function fitPairs(pairs, W, H) {
    var n = pairs.length;
    if (n < 2) return null;
    var s = [0, 0, 0];
    pairs.forEach(function (p) { var q = unit(p.ra, p.dec); s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; });
    var c = radec(s);
    var pts = pairs.map(function (p) { var t = tanProject(p.ra, p.dec, c[0], c[1]); return { x: p.u * W, y: -p.v * H, X: -t[0], Y: t[1] }; });
    var f;
    if (n < 4) {
      var mx = 0, my = 0, mX = 0, mY = 0;
      pts.forEach(function (q) { mx += q.x / n; my += q.y / n; mX += q.X / n; mY += q.Y / n; });
      var sxx = 0, sa = 0, sb = 0;
      pts.forEach(function (q) { var x = q.x - mx, y = q.y - my, X = q.X - mX, Y = q.Y - mY; sxx += x * x + y * y; sa += x * X + y * Y; sb += x * Y - y * X; });
      if (!sxx) return null;
      var a = sa / sxx, b = sb / sxx;
      f = function (x, y) { return [a * (x - mx) - b * (y - my) + mX, b * (x - mx) + a * (y - my) + mY]; };
    } else {
      var M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
      pts.forEach(function (q) { var r = [q.x, q.y, 1];
        for (var i = 0; i < 3; i++) { bx[i] += r[i] * q.X; by[i] += r[i] * q.Y; for (var j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; } });
      var cx = solve3(M, bx), cy = solve3(M, by);
      if (!cx || !cy) return null;
      f = function (x, y) { return [cx[0] * x + cx[1] * y + cx[2], cy[0] * x + cy[1] * y + cy[2]]; };
    }
    function sky(x, y) { var g = f(x, y); return tanDeproject(-g[0], g[1], c[0], c[1]); }
    var corners = { tl: sky(0, 0), tr: sky(W, 0), bl: sky(0, -H) };
    var res = pairs.map(function (p) { return sepArcsec(sky(p.u * W, -p.v * H), [p.ra, p.dec]); });
    return { corners: corners, residualsArcsec: res, model: n < 4 ? 'similarity' : 'affine' };
  }
  function solve3(M, b) {
    var A = M.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < 3; c++) {
      var piv = c; for (var r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      var t = A[c]; A[c] = A[piv]; A[piv] = t;
      for (var r2 = 0; r2 < 3; r2++) if (r2 !== c) { var k = A[r2][c] / A[c][c]; for (var j = c; j < 4; j++) A[r2][j] -= k * A[c][j]; }
    }
    return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
  }

  // A new picture in the middle of a view: fovDeg wide at most 60%, north up, east left.
  function cornersInView(ra0, dec0, fovDeg, W, H) {
    var w = fovDeg * 0.6, h = w * H / W;
    if (h > fovDeg * 0.6) { h = fovDeg * 0.6; w = h * W / H; }
    return { tl: tanDeproject(w / 2, h / 2, ra0, dec0), tr: tanDeproject(-w / 2, h / 2, ra0, dec0), bl: tanDeproject(w / 2, -h / 2, ra0, dec0) };
  }

  // Link values: corners as the sky frame's codes (lat = dec, lon = RA in [-180, 180]).
  function codecOf() { return global.GeosonifyPicture || null; }
  function picfitValue(k) {
    var P = codecOf();
    return ['tl', 'tr', 'bl'].map(function (c) { var ra = k[c][0] > 180 ? k[c][0] - 360 : k[c][0]; return P.b64Encode(k[c][1], ra, 9); }).join('~');
  }
  function parsePicfit(v) {
    var P = codecOf(); if (!P) return null;
    var g = P.parsePicfit(v); if (!g) return null;
    function rd(p) { return [((p[1] % 360) + 360) % 360, p[0]]; }
    return { tl: rd(g.tl), tr: rd(g.tr), bl: rd(g.bl) };
  }

  // ── Wikimedia Commons: the file's own address on upload.wikimedia.org ──
  // (a sky picture's pixels are read, so the address must allow it: the
  // upload server does; commons.wikimedia.org's Special:FilePath redirect is
  // not relied on). md5 of the file name picks the folder.
  function md5(str) {
    function rh(n) { var s = '', j; for (j = 0; j <= 3; j++) s += ((n >> (j * 8 + 4)) & 15).toString(16) + ((n >> (j * 8)) & 15).toString(16); return s; }
    function ad(x, y) { var l = (x & 0xFFFF) + (y & 0xFFFF), m = (x >> 16) + (y >> 16) + (l >> 16); return (m << 16) | (l & 0xFFFF); }
    function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
    function cm(q, a, b, x, s, t) { return ad(rl(ad(ad(a, q), ad(x, t)), s), b); }
    function ff(a, b, c, d, x, s, t) { return cm((b & c) | ((~b) & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cm((b & d) | (c & (~d)), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cm(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cm(c ^ (b | (~d)), a, b, x, s, t); }
    var bytes = unescape(encodeURIComponent(str));
    var nb = ((bytes.length + 8) >> 6) + 1, x = new Array(nb * 16), i;
    for (i = 0; i < nb * 16; i++) x[i] = 0;
    for (i = 0; i < bytes.length; i++) x[i >> 2] |= bytes.charCodeAt(i) << ((i % 4) * 8);
    x[i >> 2] |= 0x80 << ((i % 4) * 8); x[nb * 16 - 2] = bytes.length * 8;
    var a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (i = 0; i < x.length; i += 16) {
      var oa = a, ob = b, oc = c, od = d;
      a = ff(a, b, c, d, x[i], 7, -680876936); d = ff(d, a, b, c, x[i + 1], 12, -389564586); c = ff(c, d, a, b, x[i + 2], 17, 606105819); b = ff(b, c, d, a, x[i + 3], 22, -1044525330);
      a = ff(a, b, c, d, x[i + 4], 7, -176418897); d = ff(d, a, b, c, x[i + 5], 12, 1200080426); c = ff(c, d, a, b, x[i + 6], 17, -1473231341); b = ff(b, c, d, a, x[i + 7], 22, -45705983);
      a = ff(a, b, c, d, x[i + 8], 7, 1770035416); d = ff(d, a, b, c, x[i + 9], 12, -1958414417); c = ff(c, d, a, b, x[i + 10], 17, -42063); b = ff(b, c, d, a, x[i + 11], 22, -1990404162);
      a = ff(a, b, c, d, x[i + 12], 7, 1804603682); d = ff(d, a, b, c, x[i + 13], 12, -40341101); c = ff(c, d, a, b, x[i + 14], 17, -1502002290); b = ff(b, c, d, a, x[i + 15], 22, 1236535329);
      a = gg(a, b, c, d, x[i + 1], 5, -165796510); d = gg(d, a, b, c, x[i + 6], 9, -1069501632); c = gg(c, d, a, b, x[i + 11], 14, 643717713); b = gg(b, c, d, a, x[i], 20, -373897302);
      a = gg(a, b, c, d, x[i + 5], 5, -701558691); d = gg(d, a, b, c, x[i + 10], 9, 38016083); c = gg(c, d, a, b, x[i + 15], 14, -660478335); b = gg(b, c, d, a, x[i + 4], 20, -405537848);
      a = gg(a, b, c, d, x[i + 9], 5, 568446438); d = gg(d, a, b, c, x[i + 14], 9, -1019803690); c = gg(c, d, a, b, x[i + 3], 14, -187363961); b = gg(b, c, d, a, x[i + 8], 20, 1163531501);
      a = gg(a, b, c, d, x[i + 13], 5, -1444681467); d = gg(d, a, b, c, x[i + 2], 9, -51403784); c = gg(c, d, a, b, x[i + 7], 14, 1735328473); b = gg(b, c, d, a, x[i + 12], 20, -1926607734);
      a = hh(a, b, c, d, x[i + 5], 4, -378558); d = hh(d, a, b, c, x[i + 8], 11, -2022574463); c = hh(c, d, a, b, x[i + 11], 16, 1839030562); b = hh(b, c, d, a, x[i + 14], 23, -35309556);
      a = hh(a, b, c, d, x[i + 1], 4, -1530992060); d = hh(d, a, b, c, x[i + 4], 11, 1272893353); c = hh(c, d, a, b, x[i + 7], 16, -155497632); b = hh(b, c, d, a, x[i + 10], 23, -1094730640);
      a = hh(a, b, c, d, x[i + 13], 4, 681279174); d = hh(d, a, b, c, x[i], 11, -358537222); c = hh(c, d, a, b, x[i + 3], 16, -722521979); b = hh(b, c, d, a, x[i + 6], 23, 76029189);
      a = hh(a, b, c, d, x[i + 9], 4, -640364487); d = hh(d, a, b, c, x[i + 12], 11, -421815835); c = hh(c, d, a, b, x[i + 15], 16, 530742520); b = hh(b, c, d, a, x[i + 2], 23, -995338651);
      a = ii(a, b, c, d, x[i], 6, -198630844); d = ii(d, a, b, c, x[i + 7], 10, 1126891415); c = ii(c, d, a, b, x[i + 14], 15, -1416354905); b = ii(b, c, d, a, x[i + 5], 21, -57434055);
      a = ii(a, b, c, d, x[i + 12], 6, 1700485571); d = ii(d, a, b, c, x[i + 3], 10, -1894986606); c = ii(c, d, a, b, x[i + 10], 15, -1051523); b = ii(b, c, d, a, x[i + 1], 21, -2054922799);
      a = ii(a, b, c, d, x[i + 8], 6, 1873313359); d = ii(d, a, b, c, x[i + 15], 10, -30611744); c = ii(c, d, a, b, x[i + 6], 15, -1560198380); b = ii(b, c, d, a, x[i + 13], 21, 1309151649);
      a = ii(a, b, c, d, x[i + 4], 6, -145523070); d = ii(d, a, b, c, x[i + 11], 10, -1120210379); c = ii(c, d, a, b, x[i + 2], 15, 718787259); b = ii(b, c, d, a, x[i + 9], 21, -343485551);
      a = ad(a, oa); b = ad(b, ob); c = ad(c, oc); d = ad(d, od);
    }
    return rh(a) + rh(b) + rh(c) + rh(d);
  }
  /*
    Where to read a picture's pixels from: for commons:<name>, a 2560-pixel
    copy on upload.wikimedia.org, then the original if that copy does not
    exist (the picture is narrower); for an https address, itself.
  */
  function pixelUrls(pic) {
    var m = /^commons:(.+)$/i.exec(String(pic || '').trim());
    if (!m) return /^https:\/\//i.test(pic) ? [pic] : [];
    var name = m[1].replace(/ /g, '_'), h = md5(name), dir = h.charAt(0) + '/' + h.slice(0, 2) + '/';
    var enc = encodeURIComponent(name).replace(/%2C/g, ',').replace(/%28/g, '(').replace(/%29/g, ')');
    var thumb = 'https://upload.wikimedia.org/wikipedia/commons/thumb/' + dir + enc + '/2560px-' + enc + (/\.(svg|tiff?)$/i.test(name) ? '.png' : '');
    return [thumb, 'https://upload.wikimedia.org/wikipedia/commons/' + dir + enc];
  }

  // ── Export (v1.1) ──
  // The same picture at another pixel size: pixel edges scale, centres move.
  function scaleWcs(w, W2, H2) {
    var cd = cdOf(w); if (!cd) return null;
    var sx = W2 / w.NAXIS1, sy = H2 / w.NAXIS2;
    return { NAXIS: 2, NAXIS1: W2, NAXIS2: H2, CTYPE1: 'RA---TAN', CTYPE2: 'DEC--TAN', RADESYS: 'ICRS',
             CRVAL1: w.CRVAL1, CRVAL2: w.CRVAL2,
             CRPIX1: (w.CRPIX1 - 0.5) * sx + 0.5, CRPIX2: (w.CRPIX2 - 0.5) * sy + 0.5,
             CD1_1: cd[0] / sx, CD1_2: cd[1] / sy, CD2_1: cd[2] / sx, CD2_2: cd[3] / sy };
  }
  /*
    CD matrix to FITS CDELT1, CDELT2 and CROTA2 (degrees), the inverse of
    cdOf()'s CROTA2 form, plus the skew left over (0 for a similarity).
  */
  function scaleRotation(w) {
    var cd = cdOf(w); if (!cd) return null;
    var c2 = Math.hypot(cd[1], cd[3]), r = Math.atan2(-cd[1], cd[3]);
    var c1 = cd[0] * Math.cos(r) + cd[2] * Math.sin(r);
    var back = [c1 * Math.cos(r), -c2 * Math.sin(r), c1 * Math.sin(r), c2 * Math.cos(r)];
    var skew = Math.max(Math.abs(back[0] - cd[0]), Math.abs(back[2] - cd[2])) / Math.max(Math.abs(c1), 1e-300);
    return { cdelt1: c1, cdelt2: c2, crota2: ((r / D) % 360 + 360) % 360, skew: skew };
  }
  function fitsNum(x) {
    if (Number.isInteger(x) && Math.abs(x) < 1e15) return String(x);
    var s = (Math.abs(x) >= 1e-4 && Math.abs(x) < 1e7) || x === 0 ? Number(x).toPrecision(15) : Number(x).toExponential(14).replace('e', 'E');
    if (/\./.test(s) && !/E/.test(s)) s = s.replace(/0+$/, '').replace(/\.$/, '.0');
    return s;
  }
  function card(key, value, comment) {
    var v = typeof value === 'string' ? "'" + value.replace(/'/g, "''") + "'" + Array(Math.max(0, 9 - value.length)).join(' ') : value === true ? 'T' : value === false ? 'F' : fitsNum(value);
    var c = (key + '        ').slice(0, 8) + '= ' + (typeof value === 'string' ? (v + '                    ').slice(0, 20) : ('                    ' + v).slice(-20));
    if (comment) c += ' / ' + comment;
    return (c + Array(81).join(' ')).slice(0, 80);
  }
  function commentCard(key, text) {
    var out = [], t = String(text);
    while (t.length) { out.push((key + '        ').slice(0, 8) + ' ' + t.slice(0, 71)); t = t.slice(71); }
    return out.map(function (l) { return (l + Array(81).join(' ')).slice(0, 80); });
  }
  /*
    A FITS WCS header as text, one card per line. meta: { name, link, date }.
  */
  function wcsHeaderText(w, meta) {
    meta = meta || {};
    var cd = cdOf(w); if (!cd) return '';
    var lines = [
      card('WCSAXES', 2, 'Number of WCS axes'),
      card('NAXIS1', w.NAXIS1, 'Picture width, pixels'),
      card('NAXIS2', w.NAXIS2, 'Picture height, pixels'),
      card('CTYPE1', 'RA---TAN', 'Gnomonic projection'),
      card('CTYPE2', 'DEC--TAN', 'Gnomonic projection'),
      card('RADESYS', 'ICRS', 'International Celestial Reference System'),
      card('CUNIT1', 'deg'), card('CUNIT2', 'deg'),
      card('CRVAL1', w.CRVAL1, 'RA of the reference point, degrees'),
      card('CRVAL2', w.CRVAL2, 'Dec of the reference point, degrees'),
      card('CRPIX1', w.CRPIX1, 'Reference pixel, x (from the left)'),
      card('CRPIX2', w.CRPIX2, 'Reference pixel, y (from the BOTTOM)'),
      card('CD1_1', cd[0], 'Degrees per pixel'), card('CD1_2', cd[1], 'Degrees per pixel'),
      card('CD2_1', cd[2], 'Degrees per pixel'), card('CD2_2', cd[3], 'Degrees per pixel')
    ];
    lines = lines.concat(commentCard('COMMENT', 'Rows count from the bottom of the picture as displayed (FITS convention).'));
    if (meta.name) lines = lines.concat(commentCard('COMMENT', 'Picture: ' + meta.name));
    if (meta.link) lines = lines.concat(commentCard('COMMENT', 'Lined up in Geosonify: ' + meta.link));
    if (meta.date) lines.push(card('DATE', meta.date, 'When this header was written'));
    lines.push((('END') + Array(81).join(' ')).slice(0, 80));
    return lines.join('\n') + '\n';
  }
  function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function num(x) { return String(+Number(x).toPrecision(15)); }
  /*
    AVM 1.2 spatial tags as an XMP packet. meta: { name, link }.
  */
  function avmXmp(w, meta) {
    meta = meta || {};
    var cd = cdOf(w), sr = scaleRotation(w); if (!cd || !sr) return '';
    function seq(tag, vals) {
      return '   <avm:' + tag + '>\n    <rdf:Seq>\n' + vals.map(function (v) { return '     <rdf:li>' + num(v) + '</rdf:li>\n'; }).join('') +
        '    </rdf:Seq>\n   </avm:' + tag + '>\n';
    }
    function one(tag, v) { return '   <avm:' + tag + '>' + xmlEsc(v) + '</avm:' + tag + '>\n'; }
    var notes = 'Lined up in Geosonify' + (meta.link ? ': ' + meta.link : '') +
      (sr.skew > 1e-6 ? '. The fit has some skew, held exactly only in Spatial.CDMatrix.' : '');
    return '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>\n' +
      '<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n' +
      '  <rdf:Description rdf:about=""\n    xmlns:avm="http://www.communicatingastronomy.org/avm/1.0/"' +
      (meta.name ? '\n    xmlns:dc="http://purl.org/dc/elements/1.1/"' : '') + '>\n' +
      one('MetadataVersion', '1.2') +
      (meta.name ? '   <dc:title>\n    <rdf:Alt>\n     <rdf:li xml:lang="x-default">' + xmlEsc(meta.name) + '</rdf:li>\n    </rdf:Alt>\n   </dc:title>\n' : '') +
      one('Spatial.CoordinateFrame', 'ICRS') +
      one('Spatial.CoordsystemProjection', 'TAN') +
      seq('Spatial.ReferenceDimension', [w.NAXIS1, w.NAXIS2]) +
      seq('Spatial.ReferenceValue', [w.CRVAL1, w.CRVAL2]) +
      seq('Spatial.ReferencePixel', [w.CRPIX1, w.CRPIX2]) +
      seq('Spatial.Scale', [sr.cdelt1, sr.cdelt2]) +
      one('Spatial.Rotation', num(sr.crota2)) +
      seq('Spatial.CDMatrix', cd) +
      one('Spatial.Quality', 'Full') +
      one('Spatial.Notes', notes) +
      '  </rdf:Description>\n </rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="w"?>';
  }
  /*
    A copy of a JPEG (Uint8Array) with this XMP packet in an APP1 segment,
    after any JFIF/EXIF header; earlier XMP segments are dropped so readers
    see only these tags. null if the bytes are not a JPEG or the packet is too
    long for one segment (64 KB).
  */
  function jpegWithXmp(bytes, xmp) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
    var NS = 'http://ns.adobe.com/xap/1.0/\u0000';
    var payload = new TextEncoder().encode(NS + xmp);
    if (payload.length + 2 > 0xFFFF) return null;
    var keep = [], i = 2, insertAt = 2;
    while (i + 4 <= b.length && b[i] === 0xFF) {
      var mk = b[i + 1];
      if (mk === 0xDA || mk === 0xD9) break;                  // image data begins
      var len = (b[i + 2] << 8) | b[i + 3], seg = b.subarray(i, i + 2 + len);
      var isXmp = mk === 0xE1 && len > 30 && String.fromCharCode.apply(null, b.subarray(i + 4, i + 4 + 28)) === 'http://ns.adobe.com/xap/1.0/';
      if (!isXmp) keep.push(seg);
      if (mk === 0xE0 || (mk === 0xE1 && !isXmp)) insertAt = keep.length;   // after JFIF / EXIF
      i += 2 + len;
    }
    var app1 = new Uint8Array(4 + payload.length);
    app1[0] = 0xFF; app1[1] = 0xE1; app1[2] = ((payload.length + 2) >> 8) & 0xFF; app1[3] = (payload.length + 2) & 0xFF;
    app1.set(payload, 4);
    var head = keep.slice(0, insertAt), tail = keep.slice(insertAt), rest = b.subarray(i);
    var parts = [new Uint8Array([0xFF, 0xD8])].concat(head, [app1], tail, [rest]);
    var n = parts.reduce(function (a, p) { return a + p.length; }, 0), out = new Uint8Array(n), o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }

  var API = {
    VERSION: VERSION, scaleWcs: scaleWcs, scaleRotation: scaleRotation, wcsHeaderText: wcsHeaderText, avmXmp: avmXmp, jpegWithXmp: jpegWithXmp, tanProject: tanProject, tanDeproject: tanDeproject, sepArcsec: sepArcsec,
    cornersToWcs: cornersToWcs, wcsToCorners: wcsToCorners, pixToWorld: pixToWorld, worldToPix: worldToPix, cdOf: cdOf,
    fracOf: fracOf, atFrac: atFrac, flipVertical: flipVertical, parseHeader: parseHeader, fitPairs: fitPairs,
    cornersInView: cornersInView, picfitValue: picfitValue, parsePicfit: parsePicfit, md5: md5, pixelUrls: pixelUrls
  };
  global.GeosonifySkyPicfit = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
