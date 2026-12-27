/*
  geosonify-geotiff.js  v0.1  — a picture on the map, saved as a GeoTIFF
  (27 Dec 2026)

  A GeoTIFF is an ordinary TIFF picture with its place on Earth written inside
  it, so one file opens in the right spot in QGIS, ArcGIS and GDAL. Loaded only
  when somebody saves one.

  WHERE IT GOES. A Geosonify picture is linear in latitude and longitude between
  its corners (geosonify-picture.js), which is exactly an affine transform in
  degrees. It is written as ModelTransformationTag (34264), which carries
  rotation and skew, in WGS84 (EPSG:4326). Nothing is resampled: the pixels are
  the picture's own, and the corners are the link's own.

  WHAT IS WRITTEN. TIFF 6.0, little-endian, 8 bits, RGB (RGBA if any pixel is
  not opaque), in strips. Compression is Deflate (8, zlib) with the horizontal
  predictor where the browser has CompressionStream, otherwise none. A
  JPEG's pixels are stored as decoded, so the file is larger than the JPEG.

  WHICH PIXELS. For a Wikimedia Commons picture, the original file if a browser
  can read it and it has at most MAX_PIXELS pixels (iPhones refuse canvases
  above about 16.7 million); otherwise the copy Commons makes, up to 2560
  pixels wide. For any other address, the picture itself, whose server must
  allow it to be read by another site (CORS).

  API (window.GeosonifyGeoTiff; encode() and tags also run in Node):
    encode({ width, height, data, corners, description, software })
                         data: RGBA bytes; Promise of a Uint8Array
    fromPicture(get, description)
                         get: GeosonifyPicture.get(); Promise of
                         { bytes, width, height, reduced, original }
*/
(function (global) {
  'use strict';

  var VERSION = 'v0.1';
  var MAX_PIXELS = 16.7e6;
  var COPY_WIDTH = 2560;
  var ROWS = 64;                       // rows per strip

  function deflate(bytes) {
    var cs = new CompressionStream('deflate');            // zlib wrapper, as TIFF compression 8 wants
    return new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer()
      .then(function (b) { return new Uint8Array(b); });
  }
  function canDeflate() {
    try { return typeof CompressionStream === 'function' && !!new CompressionStream('deflate'); } catch (e) { return false; }
  }

  // Pixel edge (col, row) to (lon, lat): the 4 x 4 matrix, row by row.
  function matrix(k, W, H) {
    var dlon = function (a, b) { return ((b - a) % 360 + 540) % 360 - 180; };
    return [dlon(k.tl[1], k.tr[1]) / W, dlon(k.tl[1], k.bl[1]) / H, 0, k.tl[1],
            (k.tr[0] - k.tl[0]) / W, (k.bl[0] - k.tl[0]) / H, 0, k.tl[0],
            0, 0, 0, 0,
            0, 0, 0, 1];
  }

  function encode(o) {
    var W = o.width, H = o.height, src = o.data;
    var bands = 3;
    for (var i = 3; i < W * H * 4; i += 4) if (src[i] !== 255) { bands = 4; break; }
    var z = canDeflate(), n = Math.ceil(H / ROWS), strips = [];

    function strip(s) {
      var r0 = s * ROWS, rows = Math.min(ROWS, H - r0), out = new Uint8Array(rows * W * bands), p = 0;
      for (var r = r0; r < r0 + rows; r++) {
        var q = r * W * 4, start = p;
        for (var c = 0; c < W; c++, q += 4) {
          out[p++] = src[q]; out[p++] = src[q + 1]; out[p++] = src[q + 2];
          if (bands === 4) out[p++] = src[q + 3];
        }
        // Horizontal predictor: each sample less the one a pixel to its left.
        if (z) for (var e = p - 1; e >= start + bands; e--) out[e] = (out[e] - out[e - bands]) & 255;
      }
      return z ? deflate(out) : Promise.resolve(out);
    }
    var chain = Promise.resolve();
    function add(s) { chain = chain.then(function () { return strip(s); }).then(function (b) { strips.push(b); }); }
    for (var s = 0; s < n; s++) add(s);

    return chain.then(function () {
      var utf8 = new TextEncoder();
      var text = function (t) { return Array.from(utf8.encode(String(t).replace(/\0/g, ''))).concat(0); };
      var SHORT = 3, LONG = 4, ASCII = 2, DOUBLE = 12, size = { 2: 1, 3: 2, 4: 4, 12: 8 };
      var tags = [
        [256, LONG, [W]], [257, LONG, [H]],
        [258, SHORT, bands === 4 ? [8, 8, 8, 8] : [8, 8, 8]],
        [259, SHORT, [z ? 8 : 1]],
        [262, SHORT, [2]],                                  // RGB
        [270, ASCII, text(o.description || '')],
        [273, LONG, strips.map(function () { return 0; })], // strip offsets, filled in below
        [274, SHORT, [1]],
        [277, SHORT, [bands]],
        [278, LONG, [ROWS]],
        [279, LONG, strips.map(function (b) { return b.length; })],
        [284, SHORT, [1]],
        [305, ASCII, text(o.software || 'Geosonify')],
        [317, SHORT, [z ? 2 : 1]]
      ];
      if (bands === 4) tags.push([338, SHORT, [2]]);        // unassociated alpha
      tags.push([34264, DOUBLE, matrix(o.corners, W, H)]);
      // GeoKeys: geographic, pixel-is-area, WGS84, degrees.
      tags.push([34735, SHORT, [1, 1, 0, 4, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326, 2054, 0, 1, 9102]]);

      var ifd = 8, at = ifd + 2 + tags.length * 12 + 4;
      tags.forEach(function (t) {
        var len = t[2].length * size[t[1]];
        if (len > 4) { at += at % 2; t.where = at; at += len; }
      });
      at += at % 2;
      var off = tags.filter(function (t) { return t[0] === 273; })[0];
      strips.forEach(function (b, j) { off[2][j] = at; at += b.length; });

      var out = new Uint8Array(at), v = new DataView(out.buffer);
      function put(p, type, list) {
        list.forEach(function (x, j) {
          if (type === ASCII) v.setUint8(p + j, x);
          else if (type === SHORT) v.setUint16(p + 2 * j, x, true);
          else if (type === LONG) v.setUint32(p + 4 * j, x, true);
          else v.setFloat64(p + 8 * j, x, true);
        });
      }
      v.setUint16(0, 0x4949, true); v.setUint16(2, 42, true); v.setUint32(4, ifd, true);
      v.setUint16(ifd, tags.length, true);
      tags.forEach(function (t, j) {
        var p = ifd + 2 + j * 12;
        v.setUint16(p, t[0], true); v.setUint16(p + 2, t[1], true); v.setUint32(p + 4, t[2].length, true);
        if (t.where) { v.setUint32(p + 8, t.where, true); put(t.where, t[1], t[2]); } else put(p + 8, t[1], t[2]);
      });
      strips.forEach(function (b, j) { out.set(b, off[2][j]); });
      return out;
    });
  }

  // ── The shown picture ──
  function source(g) {
    var m = /^commons:(.+)$/i.exec(g.pic);
    if (!m) return Promise.resolve({ url: g.url, reduced: false });
    var api = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url%7Csize%7Cmime&iiurlwidth=' + COPY_WIDTH +
      '&format=json&origin=*&titles=' + encodeURIComponent('File:' + m[1].replace(/_/g, ' '));
    return fetch(api).then(function (r) { return r.json(); }).then(function (j) {
      var pages = (j && j.query && j.query.pages) || {}, pg = pages[Object.keys(pages)[0]];
      var ii = pg && pg.imageinfo && pg.imageinfo[0];
      if (!ii || !ii.url) throw new Error('Commons did not give the picture\u2019s address');
      var whole = /^image\/(jpeg|png|webp|gif)$/.test(ii.mime || '') && ii.width * ii.height <= MAX_PIXELS;
      return whole || !ii.thumburl ? { url: ii.url, reduced: false, original: [ii.width, ii.height] }
                                   : { url: ii.thumburl, reduced: true, original: [ii.width, ii.height] };
    });
  }
  function pixels(blob) {
    var u = URL.createObjectURL(blob);
    return new Promise(function (ok, fail) {
      var im = new Image();
      im.onload = function () { ok(im); };
      im.onerror = function () { fail(new Error('the picture could not be read')); };
      im.src = u;
    }).then(function (im) {
      var W = im.naturalWidth, H = im.naturalHeight, f = Math.min(1, Math.sqrt(MAX_PIXELS / (W * H)));
      var c = document.createElement('canvas');
      c.width = Math.floor(W * f); c.height = Math.floor(H * f);
      var x = c.getContext('2d', { willReadFrequently: true });
      if (!x) throw new Error('the picture is too big for this device');
      x.drawImage(im, 0, 0, c.width, c.height);
      var d = x.getImageData(0, 0, c.width, c.height);
      var out = { width: d.width, height: d.height, data: d.data, reduced: f < 1 };
      c.width = c.height = 0;                               // give the memory back (iPhones count it)
      return out;
    }).finally(function () { URL.revokeObjectURL(u); });
  }
  function fromPicture(g, description) {
    return source(g).then(function (s) {
      return fetch(s.url, { mode: 'cors' }).then(function (r) {
        if (!r.ok) throw new Error('the picture\u2019s site answered ' + r.status);
        return r.blob();
      }).then(pixels).then(function (p) {
        return encode({ width: p.width, height: p.height, data: p.data, corners: g.corners, description: description })
          .then(function (bytes) {
            return { bytes: bytes, width: p.width, height: p.height, reduced: s.reduced || p.reduced, original: s.original || null };
          });
      });
    });
  }

  var api = { VERSION: VERSION, encode: encode, matrix: matrix, fromPicture: fromPicture };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GeosonifyGeoTiff = api;
})(typeof window !== 'undefined' ? window : globalThis);
