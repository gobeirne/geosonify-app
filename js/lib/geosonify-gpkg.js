/*
  geosonify-gpkg.js  v1.0  — GeoPackage import (25 Dec 2026)

  A GeoPackage (.gpkg) is an SQLite database holding map layers: the usual
  file for vector data from QGIS and from agencies such as LINZ and Stats NZ.
  This module lists a file's layers and features and turns the chosen ones into
  GeoJSON in latitude and longitude, which then takes the same path as any
  GeoJSON import. Read only, and nothing leaves the device.

  NO LIBRARY. The app needs only to read rows from tables, and SQLite's file
  format is documented and will not change (https://www.sqlite.org/fileformat2.html),
  so a small reader is enough: about 350 KB less to fetch than a full SQLite,
  it works offline, and it reads only the pages it needs through File.slice(),
  so a file larger than memory still opens. It does not run SQL. What it cannot
  read, it says so: a layer that is a database view, a WITHOUT ROWID table, or
  an encrypted file. Changes still waiting in a -wal file beside the .gpkg (the
  file open in QGIS) are not in the file, so isWal says when to mention it.

  GEOMETRY. GeoPackageBinary: a short header, usually with the bounds, then
  WKB. Points, lines, polygons, their multis and collections, with or without
  Z and M (dropped); circular arcs and curve polygons are drawn as short sides.

  COORDINATES. GeoPackage stores x, y = east, north, whatever the system.
  Read here: degrees on WGS84, NZGD2000, GDA and other systems within a metre
  or two of it; Web Mercator; British National Grid; and any Transverse
  Mercator on the WGS84 or GRS80 ellipsoid (NZTM2000, the New Zealand circuits,
  UTM, MGA…), from the definition stored in the file. In a projected layer a
  side is straight on that projection, so points are added where it would
  otherwise leave the true line by more than TOL_M (checked at a quarter, half
  and three quarters along).

  API (window.GeosonifyGpkg; Node: exports):
    isSqlite(bytes)            true if the first 16 bytes are SQLite's
    open(blob)                 Promise of a file: { layers, isWal, … }
      layer: { name, title, type, count, srs, crs, labelColumn, problem, savedLink }
    list(file, layer, opts)    Promise of { rows, more }: { id, label, type, box, empty }
    geojson(file, layer, ids)  Promise of { collection, added, skipped } (ids null: all)
    crsFrom(srs)               { label, geographic, toLatLon } or { problem }
    wkbToGeoJSON(bytes, at)    geometry in the file's own coordinates
    chooser(container, blob, name, onShape)   the picker on the Import tab
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.0';
  var TOL_M = 0.25;
  var CHUNK = 262144, CHUNKS = 96;          // pages are read 256 KB at a time; about 24 MB kept
  var LIST_MAX = 50000, SHOWN = 200;
  var LOAD_FEATURES = 1000, LOAD_POINTS = 400000;    // more than a link could ever hold, or the page draw quickly

  // ── SQLite, read only ───────────────────────────────────────────────────
  function isSqlite(b) {
    var u = b instanceof Uint8Array ? b : new Uint8Array(b || []);
    return u.length >= 16 && String.fromCharCode.apply(null, u.subarray(0, 15)) === 'SQLite format 3' && u[15] === 0;
  }

  function Db(blob) { this.blob = blob; this.chunks = new Map(); }

  Db.prototype.bytes = async function (at, len) {
    if (at < 0 || at + len > this.blob.size) throw new Error('The file is damaged or incomplete');
    var first = Math.floor(at / CHUNK), last = Math.floor((at + len - 1) / CHUNK);
    if (first === last) {
      var c = await this.chunk(first), o = at - first * CHUNK;
      return c.subarray(o, o + len);
    }
    var out = new Uint8Array(len), done = 0;
    for (var i = first; i <= last; i++) {
      var k = await this.chunk(i), from = i === first ? at - first * CHUNK : 0;
      var part = k.subarray(from, Math.min(k.length, from + len - done));
      out.set(part, done); done += part.length;
    }
    return out;
  };
  Db.prototype.chunk = async function (i) {
    var c = this.chunks.get(i);
    if (c) { this.chunks.delete(i); this.chunks.set(i, c); return c; }
    c = new Uint8Array(await this.blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
    this.chunks.set(i, c);
    if (this.chunks.size > CHUNKS) this.chunks.delete(this.chunks.keys().next().value);
    return c;
  };

  Db.prototype.start = async function () {
    if (this.blob.size < 100) throw new Error('Not a GeoPackage');
    var h = await this.bytes(0, 100);
    if (!isSqlite(h)) throw new Error('Not a GeoPackage (or an encrypted one)');
    var size = u16(h, 16);
    this.pageSize = size === 1 ? 65536 : size;
    if (this.pageSize < 512 || (this.pageSize & (this.pageSize - 1))) throw new Error('The file is damaged');
    this.usable = this.pageSize - h[20];
    this.isWal = h[19] === 2;
    var enc = u32(h, 56);
    this.text = new TextDecoder(enc === 2 ? 'utf-16le' : enc === 3 ? 'utf-16be' : 'utf-8');
    this.tables = {};
    var self = this;
    await this.scan(1, 5, null, function (id, v) {
      self.tables[String(v[1]).toLowerCase()] = { type: v[0], name: v[1], root: v[3], sql: v[4] || '' };
    });
    return this;
  };

  function u16(b, i) { return (b[i] << 8) | b[i + 1]; }
  function u32(b, i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }

  // A varint at i: [value, next i]. Values past 2^53 lose their last digits; none is an address here.
  function varint(b, i) {
    var v = 0;
    for (var k = 0; k < 8; k++) {
      var c = b[i++];
      if (c === undefined) throw new Error('The file is damaged');
      v = v * 128 + (c & 127);
      if (c < 128) return [v, i];
    }
    var n = BigInt.asIntN(64, BigInt(v) * 256n + BigInt(b[i++]));
    return [Number(n), i];
  }

  // One row's payload, its overflow pages followed only as far as is asked for.
  function Payload(db, page, at, size) {
    var U = db.usable, X = U - 35, local = size;
    if (size > X) {
      var M = Math.floor((U - 12) * 32 / 255) - 23, K = M + (size - M) % (U - 4);
      local = K <= X ? K : M;
      this.next = u32(page, at + local);
    } else this.next = 0;
    this.db = db; this.size = size; this.buf = page.subarray(at, at + local); this.len = local; this.owned = false;
  }
  Payload.prototype.need = async function (n) {
    n = Math.min(n, this.size);
    while (this.len < n) {
      if (!this.next) throw new Error('The file is damaged');
      var p = await this.db.page(this.next), take = Math.min(this.db.usable - 4, this.size - this.len);
      if (!this.owned || this.buf.length < this.len + take) {
        var bigger = new Uint8Array(Math.min(this.size, Math.max(n, (this.len + take) * 2)));
        bigger.set(this.buf.subarray(0, this.len)); this.buf = bigger; this.owned = true;
      }
      this.buf.set(p.subarray(4, 4 + take), this.len);
      this.len += take; this.next = u32(p, 0);
    }
    return this.buf;
  };

  Db.prototype.page = function (n) {
    if (!(n >= 1)) return Promise.reject(new Error('The file is damaged'));
    return this.bytes((n - 1) * this.pageSize, this.pageSize);
  };

  // Every row of a table in id order: each(id, values) for the first `cols`
  // columns (only those in `want`, if given; the rest undefined). `blobs` maps a
  // column to how many of its bytes are enough. each may return false to stop.
  Db.prototype.scan = async function (root, cols, want, each, blobs, seen) {
    var stack = [root], depth = 0, visited = seen || new Set();
    while (stack.length) {
      var n = stack.pop();
      if (visited.has(n)) throw new Error('The file is damaged');
      visited.add(n);
      var p = await this.page(n), h = n === 1 ? 100 : 0, kind = p[h], cells = u16(p, h + 3);
      if (kind === 5) {
        stack.push(u32(p, h + 8));
        for (var i = cells - 1; i >= 0; i--) stack.push(u32(p, u16(p, h + 12 + 2 * i)));
      } else if (kind === 13) {
        for (var j = 0; j < cells; j++) {
          var a = varint(p, u16(p, h + 8 + 2 * j)), b = varint(p, a[1]);
          var v = await this.row(new Payload(this, p, b[1], a[0]), cols, want, blobs);
          if (each(b[0], v) === false) return false;
        }
      } else throw new Error(kind === 2 || kind === 10 ? 'This layer is stored in a way that can\u2019t be read here (WITHOUT ROWID)' : 'The file is damaged');
    }
    return true;
  };

  // The row with one id, or null.
  Db.prototype.find = async function (root, id, cols, want) {
    var n = root;
    for (var depth = 0; depth < 40; depth++) {
      var p = await this.page(n), h = n === 1 ? 100 : 0, kind = p[h], cells = u16(p, h + 3), lo = 0, hi = cells, m;
      if (kind === 5) {
        while (lo < hi) { m = (lo + hi) >> 1; if (varint(p, u16(p, h + 12 + 2 * m) + 4)[0] < id) lo = m + 1; else hi = m; }
        n = lo < cells ? u32(p, u16(p, h + 12 + 2 * lo)) : u32(p, h + 8);
      } else if (kind === 13) {
        while (lo < hi) { m = (lo + hi) >> 1; if (varint(p, varint(p, u16(p, h + 8 + 2 * m))[1])[0] < id) lo = m + 1; else hi = m; }
        if (lo >= cells) return null;
        var a = varint(p, u16(p, h + 8 + 2 * lo)), b = varint(p, a[1]);
        return b[0] === id ? this.row(new Payload(this, p, b[1], a[0]), cols, want) : null;
      } else break;
    }
    throw new Error('The file is damaged');
  };

  var INT_LEN = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0];
  Db.prototype.row = async function (pl, cols, want, blobs) {
    var b = await pl.need(9), t = varint(b, 0), end = t[0], i = t[1], at = end, out = new Array(cols);
    b = await pl.need(end);
    for (var c = 0; c < cols && i < end; c++) {
      t = varint(b, i); i = t[1];
      var s = t[0], len = s >= 12 ? (s - 12 - (s & 1)) / 2 : INT_LEN[s] || 0;
      if (!want || want.indexOf(c) >= 0) {
        var get = len;
        if (blobs && blobs[c] !== undefined) get = Math.min(len, blobs[c]);
        b = await pl.need(at + get);
        out[c] = value(b, at, s, get, this.text);
      }
      at += len;
    }
    for (; c < cols; c++) out[c] = null;                    // added to the table after this row was written
    return out;
  };
  function value(b, at, s, len, text) {
    if (s === 0) return null;
    if (s === 8 || s === 9) return s - 8;
    if (s >= 12) { var u = b.subarray(at, at + len); return s & 1 ? text.decode(u) : u.slice(); }
    var dv = new DataView(b.buffer, b.byteOffset + at, len);
    if (s === 7) return dv.getFloat64(0);
    if (s === 6) return Number(dv.getBigInt64(0));
    var v = dv.getInt8(0);
    for (var k = 1; k < len; k++) v = v * 256 + b[at + k];
    return v;
  }

  // A CREATE TABLE statement's columns: [{ name, type }], and which one is the row's id.
  function columnsOf(sql) {
    var s = String(sql).replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
    var i = 0, n = s.length, parts = [], cur = '', depth = 0, tail = '';
    while (i < n) {
      var ch = s[i];
      if (ch === '"' || ch === "'" || ch === '`' || ch === '[') {
        var close = ch === '[' ? ']' : ch, j = i + 1;
        while (j < n && (s[j] !== close || (close !== ']' && s[j + 1] === close))) j += s[j] === close ? 2 : 1;
        if (depth) cur += s.slice(i, j + 1);
        i = j + 1; continue;
      }
      if (ch === '(') { depth++; if (depth > 1) cur += ch; }
      else if (ch === ')') { depth--; if (depth === 0) { parts.push(cur); tail = s.slice(i + 1); break; } cur += ch; }
      else if (ch === ',' && depth === 1) { parts.push(cur); cur = ''; }
      else if (depth) cur += ch;
      i++;
    }
    var cols = [], pk = -1;
    parts.forEach(function (p) {
      var m = /^\s*(?:"((?:[^"]|"")*)"|`((?:[^`]|``)*)`|\[([^\]]*)\]|'((?:[^']|'')*)'|([^\s(]+))\s*([\s\S]*)$/.exec(p);
      if (!m) return;
      if (m[5] && /^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)$/i.test(m[5])) {
        var q = /PRIMARY\s+KEY\s*\(\s*["`[]?([^"`\])\s,]+)["`\]]?\s*(?:ASC\s*|AUTOINCREMENT\s*)?\)/i.exec(p);
        if (q) cols.forEach(function (c, k) { if (c.name.toLowerCase() === q[1].toLowerCase() && /^INTEGER$/i.test(c.type)) pk = k; });
        return;
      }
      var name = m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2] !== undefined ? m[2].replace(/``/g, '`')
        : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4].replace(/''/g, "'") : m[5];
      var rest = m[6].replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g, ' ');
      if (/\bGENERATED\s+ALWAYS\b|\bAS\s*\(/i.test(rest) && !/\bSTORED\b/i.test(rest)) return;   // worked out when read, so not stored
      var type = (/^([A-Za-z_][\w ]*?)(?=\s*\(|\s+(?:NOT|NULL|PRIMARY|UNIQUE|DEFAULT|CHECK|COLLATE|REFERENCES|CONSTRAINT|GENERATED|AS)\b|\s*$)/i.exec(rest) || [, ''])[1].trim();
      if (/^(NOT|NULL|PRIMARY|UNIQUE|DEFAULT|CHECK|COLLATE|REFERENCES|CONSTRAINT)$/i.test(type.split(' ')[0])) type = '';
      cols.push({ name: name, type: type });
      if (/\bPRIMARY\s+KEY\b(?!\s+DESC)/i.test(rest) && /^INTEGER$/i.test(type)) pk = cols.length - 1;
    });
    return { cols: cols, pk: pk, rowid: !/\bWITHOUT\s+ROWID\b/i.test(tail) };
  }

  // All of a small table's rows as objects.
  Db.prototype.all = async function (name) {
    var t = this.tables[name.toLowerCase()], out = [];
    if (!t || t.type !== 'table') return out;
    var d = columnsOf(t.sql);
    if (!d.rowid) return out;
    await this.scan(t.root, d.cols.length, null, function (id, v) {
      var o = {};
      d.cols.forEach(function (c, i) { o[c.name.toLowerCase()] = i === d.pk ? id : v[i]; });
      out.push(o);
    });
    return out;
  };

  // ── coordinate systems ──────────────────────────────────────────────────
  function dep(name) {
    if (typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports && deps[name]) return deps[name];
    if (name === 'GISGrids') { try { if (typeof GISGrids !== 'undefined') return GISGrids; } catch (e) {} }   // a const, not on window
    return global[name] || null;
  }
  var deps = {};

  function crsFrom(srs, sample) {
    var W = dep('GeosonifyWorldFile'), G = dep('GISGrids');
    var wkt = String((srs && srs.definition) || ''), code = srs && /^epsg$/i.test(srs.organization || '') ? Number(srs.organization_coordsys_id) : null;
    var name = (/^\s*(?:PROJCS|GEOGCS|PROJCRS|GEOGCRS|GEODCRS|COMPD_CS)\s*\[\s*"([^"]*)"/i.exec(wkt) || [])[1] || (srs && srs.srs_name) || '';
    var label = (name ? name.replace(/_/g, ' ') : '') + (code ? (name ? ' (' : '') + 'EPSG:' + code + (name ? ')' : '') : '');
    function via(key, what) {
      return { label: what || label || W.label(key), geographic: key === 'wgs84', toLatLon: function (x, y) { return W.toLatLon(key, x, y); } };
    }
    if (!srs || Number(srs.srs_id) === 0 || Number(srs.srs_id) === -1) {          // "undefined": the numbers may still tell
      if (sample && Math.abs(sample[0]) <= 180 && Math.abs(sample[1]) <= 90) return Object.assign(via('wgs84', 'degrees (assumed: the file doesn\u2019t say)'), { guessed: true });
      if (sample && sample[0] > 1.0e6 && sample[0] < 2.2e6 && sample[1] > 4.7e6 && sample[1] < 6.3e6) return Object.assign(via('nztm', 'NZTM2000 (assumed: the file doesn\u2019t say)'), { guessed: true });
      return { label: 'not stated', problem: 'the file doesn\u2019t say what coordinate system it is in' };
    }
    var key = code ? W.fromEpsg(code) : null;
    if (key && W.known(key)) return via(key);
    var ell = /(?:SPHEROID|ELLIPSOID)\s*\[\s*"[^"]*"\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(wkt);
    var near = ell && Math.abs(+ell[1] - 6378137) < 0.01 && Math.abs(+ell[2] - 298.257223) < 0.001;
    var shift = /TOWGS84\s*\[([^\]]*)\]/i.exec(wkt);
    if (shift && shift[1].split(',').slice(0, 3).some(function (v) { return Math.abs(Number(v)) > 3; })) near = false;
    if (/^\s*(GEOGCS|GEOGCRS|GEODCRS)/i.test(wkt)) {
      if (near) return via('wgs84');
    } else if (near && G && G._tm && G._tm.makeTM && /PROJECTION\s*\[\s*"Transverse_Mercator"/i.test(wkt) && !/^\s*COMPD_CS/i.test(wkt)) {
      var par = function (n) { var m = new RegExp('PARAMETER\\s*\\[\\s*"' + n + '"\\s*,\\s*(-?[\\d.eE+-]+)', 'i').exec(wkt); return m ? Number(m[1]) : null; };
      var cm = par('central_meridian'), k = par('scale_factor'), lat0 = par('latitude_of_origin'), fe = par('false_easting'), fn = par('false_northing');
      var after = wkt.slice(wkt.toUpperCase().lastIndexOf('PARAMETER')), unit = /UNIT\s*\[\s*"[^"]*"\s*,\s*([\d.eE+-]+)/i.exec(after);
      var u = unit ? Number(unit[1]) : 1;
      if (cm !== null && k && u > 0) {
        var tm = G._tm.makeTM({ a: +ell[1], f: 1 / +ell[2] }, lat0 || 0, cm, k, (fe || 0) * u, (fn || 0) * u);
        return { label: label, geographic: false, toLatLon: function (x, y) { var p = tm.inverse(x * u, y * u); return [p.lat, p.lon]; } };
      }
    }
    return { label: label || 'unknown', problem: 'its coordinate system (' + (label || 'unknown') + ') can\u2019t be converted here' };
  }

  // ── geometry ────────────────────────────────────────────────────────────
  var ENV = [0, 32, 48, 48, 64];
  // GeoPackageBinary's header: { at (where the WKB starts), empty, box } or null.
  function gpHeader(b) {
    if (!b || b.length < 8 || b[0] !== 0x47 || b[1] !== 0x50) return null;
    var f = b[3], le = !!(f & 1), kind = (f >> 1) & 7, n = ENV[kind];
    if (n === undefined) return null;
    var box = null;
    if (n && b.length >= 40) {
      var dv = new DataView(b.buffer, b.byteOffset, b.length);
      box = [dv.getFloat64(8, le), dv.getFloat64(24, le), dv.getFloat64(16, le), dv.getFloat64(32, le)];   // minx miny maxx maxy
      if (box.some(function (v) { return !isFinite(v); })) box = null;
    }
    return { at: 8 + n, empty: !!(f & 16), box: box, extended: !!(f & 32) };
  }

  var KIND = { 1: 'Point', 2: 'LineString', 3: 'Polygon', 4: 'MultiPoint', 5: 'MultiLineString', 6: 'MultiPolygon', 7: 'GeometryCollection',
               8: 'CircularString', 9: 'CompoundCurve', 10: 'CurvePolygon', 11: 'MultiCurve', 12: 'MultiSurface', 15: 'PolyhedralSurface', 16: 'TIN', 17: 'Triangle' };

  function arc(a, m, b) {                                    // points after a, up to b, on the circle through a, m, b
    var ax = a[0] - m[0], ay = a[1] - m[1], bx = b[0] - m[0], by = b[1] - m[1];
    var full = a[0] === b[0] && a[1] === b[1], cx, cy, d = 2 * (ax * by - ay * bx);
    if (full) { cx = (a[0] + m[0]) / 2; cy = (a[1] + m[1]) / 2; }
    else {
      if (Math.abs(d) < 1e-12 * (ax * ax + ay * ay + bx * bx + by * by)) return [m, b];
      var A = ax * ax + ay * ay, B = bx * bx + by * by;
      cx = m[0] + (by * A - ay * B) / d; cy = m[1] + (ax * B - bx * A) / d;
    }
    var r = Math.hypot(a[0] - cx, a[1] - cy), s = Math.atan2(a[1] - cy, a[0] - cx);
    var tm = Math.atan2(m[1] - cy, m[0] - cx) - s, tb = Math.atan2(b[1] - cy, b[0] - cx) - s, T = 2 * Math.PI;
    tm = ((tm % T) + T) % T; tb = full ? T : ((tb % T) + T) % T;
    var sweep = tm <= tb ? tb : tb - T, n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 90))), out = [];   // two degrees a side
    for (var i = 1; i < n; i++) out.push([cx + r * Math.cos(s + sweep * i / n), cy + r * Math.sin(s + sweep * i / n)]);
    out.push(b);
    return out;
  }

  function wkbToGeoJSON(b, start) {
    var dv = new DataView(b.buffer, b.byteOffset, b.length), at = start || 0;
    function count(le) { var n = dv.getUint32(at, le); at += 4; if (n > b.length) throw new Error('damaged geometry'); return n; }
    function geom(depth) {
      if (depth > 12) throw new Error('damaged geometry');
      var le = dv.getUint8(at) === 1, t = dv.getUint32(at + 1, le); at += 5;
      var extra = 0;
      if (t & 0xE0000000) { extra = (t & 0x80000000 ? 1 : 0) + (t & 0x40000000 ? 1 : 0); if (t & 0x20000000) at += 4; t &= 0x1FFFFFFF; }   // EWKB
      var dims = Math.floor(t / 1000), k = t % 1000;
      if (dims === 1 || dims === 2) extra = 1; else if (dims === 3) extra = 2;
      function pt() { var p = [dv.getFloat64(at, le), dv.getFloat64(at + 8, le)]; at += 16 + 8 * extra; return p; }
      function pts() { for (var n = count(le), o = [], i = 0; i < n; i++) o.push(pt()); return o; }
      function many() { for (var n = count(le), o = [], i = 0; i < n; i++) { var g = geom(depth + 1); if (g) o.push(g); } return o; }
      function poly() { for (var n = count(le), o = [], i = 0; i < n; i++) o.push(pts()); return o; }
      switch (KIND[k]) {
        case 'Point': { var p = pt(); return isFinite(p[0]) && isFinite(p[1]) ? { type: 'Point', coordinates: p } : null; }
        case 'LineString': return { type: 'LineString', coordinates: pts() };
        case 'Triangle': case 'Polygon': return { type: 'Polygon', coordinates: poly() };
        case 'MultiPoint': return { type: 'MultiPoint', coordinates: many().map(function (g) { return g.coordinates; }) };
        case 'MultiLineString': case 'MultiCurve': return { type: 'MultiLineString', coordinates: many().map(function (g) { return g.coordinates; }) };
        case 'MultiPolygon': case 'MultiSurface': case 'PolyhedralSurface': case 'TIN':
          return { type: 'MultiPolygon', coordinates: many().map(function (g) { return g.coordinates; }) };
        case 'GeometryCollection': return { type: 'GeometryCollection', geometries: many() };
        case 'CircularString': {
          var q = pts(), line = q.slice(0, 1);
          for (var i = 0; i + 2 < q.length; i += 2) line = line.concat(arc(q[i], q[i + 1], q[i + 2]));
          return { type: 'LineString', coordinates: line };
        }
        case 'CompoundCurve': {
          var joined = [];
          many().forEach(function (g) { joined = joined.concat(joined.length ? g.coordinates.slice(1) : g.coordinates); });
          return { type: 'LineString', coordinates: joined };
        }
        case 'CurvePolygon': return { type: 'Polygon', coordinates: many().map(function (g) { return g.coordinates; }) };
      }
      throw new Error('a kind of geometry (' + t + ') that can\u2019t be read here');
    }
    return geom(0);
  }

  function metres(a, b) {
    var d = ((b[1] - a[1] + 540) % 360) - 180, c = Math.cos((a[0] + b[0]) / 2 * Math.PI / 180);
    return Math.hypot((b[0] - a[0]) * 111195, d * 111195 * c);
  }
  // A geometry in the layer's coordinates to longitude, latitude. tally.added counts the points put along bent sides.
  function toLonLat(g, crs, tally) {
    function ll(p) {
      var q = crs.toLatLon(p[0], p[1]);
      if (!q || !isFinite(q[0]) || !isFinite(q[1]) || Math.abs(q[0]) > 90.0000001) throw new Error('coordinates that are not a place on Earth');
      return q;
    }
    function along(p, q, a, b, depth) {
      if (depth > 12 || (depth === 0 && Math.abs(a[0]) < 80 && metres(a, b) < 1000)) return [];
      var bl = b[1]; while (bl - a[1] > 180) bl -= 360; while (bl - a[1] < -180) bl += 360;
      var bent = [0.5, 0.25, 0.75].some(function (f) {
        return metres(ll([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]), [a[0] + f * (b[0] - a[0]), a[1] + f * (bl - a[1])]) > TOL_M;
      });
      if (!bent) return [];
      var m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], c = ll(m);
      tally.added++;
      return along(p, m, a, c, depth + 1).concat([c], along(m, q, c, b, depth + 1));
    }
    function line(ps) {
      var out = [];
      for (var i = 0; i < ps.length; i++) {
        var a = ll(ps[i]);
        if (i && !crs.geographic) along(ps[i - 1], ps[i], out[out.length - 1], a, 0).forEach(function (c) { out.push(c); });
        out.push(a);
      }
      return out.map(function (c) { return [c[1], c[0]]; });
    }
    function one(p) { var c = ll(p); return [c[1], c[0]]; }
    switch (g.type) {
      case 'Point': return { type: g.type, coordinates: one(g.coordinates) };
      case 'MultiPoint': return { type: g.type, coordinates: g.coordinates.map(one) };
      case 'LineString': return { type: g.type, coordinates: line(g.coordinates) };
      case 'MultiLineString': case 'Polygon': return { type: g.type, coordinates: g.coordinates.map(line) };
      case 'MultiPolygon': return { type: g.type, coordinates: g.coordinates.map(function (p) { return p.map(line); }) };
      default: return { type: g.type, geometries: g.geometries.map(function (x) { return toLonLat(x, crs, tally); }) };
    }
  }

  // ── GeoPackage ──────────────────────────────────────────────────────────
  function labelColumn(cols, geom, pk) {
    var ok = [];
    cols.forEach(function (c, i) { if (i !== geom && i !== pk && !/BLOB/i.test(c.type) && !/^gs_/i.test(c.name)) ok.push(i); });
    var tests = [/^(name|label|title)$/i, /(^|_)name$/i, /name/i, /^(label|title|descr)/i];
    for (var t = 0; t < tests.length; t++)
      for (var k = 0; k < ok.length; k++) if (tests[t].test(cols[ok[k]].name)) return ok[k];
    for (k = 0; k < ok.length; k++) if (/CHAR|TEXT|CLOB/i.test(cols[ok[k]].type)) return ok[k];
    return ok.length ? ok[0] : -1;
  }

  async function open(blob) {
    var db = await new Db(blob).start();
    if (!db.tables.gpkg_contents) throw new Error('This is a database, but not a GeoPackage');
    var contents = await db.all('gpkg_contents'), geoms = await db.all('gpkg_geometry_columns'), srs = await db.all('gpkg_spatial_ref_sys');
    var counts = {};
    (await db.all('gpkg_ogr_contents')).forEach(function (r) { counts[String(r.table_name).toLowerCase()] = r.feature_count; });
    var file = { db: db, isWal: db.isWal, layers: [], others: 0 };
    for (var i = 0; i < contents.length; i++) {
      var c = contents[i], key = String(c.table_name).toLowerCase();
      if (String(c.data_type).toLowerCase() !== 'features') { if (/tiles|coverage/i.test(c.data_type)) file.others++; continue; }
      var g = geoms.filter(function (x) { return String(x.table_name).toLowerCase() === key; })[0], t = db.tables[key];
      var L = { name: c.table_name, title: c.identifier || c.table_name, type: g ? String(g.geometry_type_name || '') : '', count: counts[key] };
      file.layers.push(L);
      if (!g || !t) { L.problem = 'its table is missing'; continue; }
      if (t.type !== 'table') { L.problem = 'it is a database view, not a table'; continue; }
      var d = columnsOf(t.sql);
      if (!d.rowid || !(t.root > 0)) { L.problem = 'it is stored in a way that can\u2019t be read here'; continue; }
      L.cols = d.cols; L.pk = d.pk; L.root = t.root;
      L.geom = d.cols.map(function (x) { return x.name.toLowerCase(); }).indexOf(String(g.column_name).toLowerCase());
      if (L.geom < 0) { L.problem = 'its geometry column is missing'; continue; }
      L.labelColumn = labelColumn(d.cols, L.geom, d.pk);
      L.srs = srs.filter(function (s) { return Number(s.srs_id) === Number(g.srs_id); })[0] || null;
      var first = await firstPoint(db, L);
      L.crs = crsFrom(L.srs, first);
      if (L.crs.problem) L.problem = L.crs.problem;
      L.savedLink = await savedLink(db, L);
    }
    return file;
  }
  async function firstPoint(db, L) {
    var out = null, blobs = {}; blobs[L.geom] = 61;
    await db.scan(L.root, L.geom + 1, [L.geom], function (id, v) {
      var h = v[L.geom] && gpHeader(v[L.geom]);
      if (!h || h.empty) return true;
      out = h.box ? [h.box[0], h.box[1]] : pointAt(v[L.geom], h.at);
      return !out;
    }, blobs);
    return out;
  }
  function pointAt(b, at) {                                  // the WKB's coordinates, if it is a point
    if (b.length < at + 21) return null;
    var dv = new DataView(b.buffer, b.byteOffset, b.length), le = dv.getUint8(at) === 1;
    if ((dv.getUint32(at + 1, le) & 0x1FFFFFFF) % 1000 !== 1) return null;
    var p = [dv.getFloat64(at + 5, le), dv.getFloat64(at + 13, le)];
    return isFinite(p[0]) && isFinite(p[1]) ? p : null;
  }
  // A layer saved by the Geosonify QGIS plugin keeps its link on its first feature.
  async function savedLink(db, L) {
    var i = L.cols.map(function (c) { return c.name.toLowerCase(); }).indexOf('gs_link'), found = null, n = 0;
    if (i < 0) return null;
    await db.scan(L.root, i + 1, [i], function (id, v) { found = v[i]; return !found && ++n < 1000; });
    return found && /^[a-z0-9]+=[^\s#<>"]+$/i.test(found) ? found : null;
  }

  function boxLatLon(box, crs) {
    try {
      var c = [[0, 1], [0, 3], [2, 1], [2, 3]].map(function (k) { return crs.toLatLon(box[k[0]], box[k[1]]); });
      var la = c.map(function (p) { return p[0]; }), lo = c.map(function (p) { return p[1]; });
      if (Math.max.apply(null, lo) - Math.min.apply(null, lo) > 180 && !crs.geographic) lo = lo.map(function (v) { return v < 0 ? v + 360 : v; });
      return [Math.min.apply(null, la), Math.min.apply(null, lo), Math.max.apply(null, la), Math.max.apply(null, lo)];   // south west north east
    } catch (e) { return null; }
  }

  async function list(file, L, opts) {
    opts = opts || {};
    var rows = [], more = false, max = opts.max || LIST_MAX, blobs = {}; blobs[L.geom] = 93;
    var want = [L.geom], cols = L.geom + 1;
    if (L.labelColumn >= 0) { want.push(L.labelColumn); cols = Math.max(cols, L.labelColumn + 1); }
    await file.db.scan(L.root, cols, want, function (id, v) {
      if (opts.cancelled && opts.cancelled()) return false;
      if (rows.length >= max) { more = true; return false; }
      var b = v[L.geom], h = b && gpHeader(b), p = h && !h.box && !h.empty ? pointAt(b, h.at) : null;
      var label = L.labelColumn >= 0 && v[L.labelColumn] !== null && v[L.labelColumn] !== undefined ? String(v[L.labelColumn]).trim() : '';
      rows.push({ id: id, label: label, empty: !h || h.empty, box: h && !h.empty && !L.crs.problem ? (h.box ? boxLatLon(h.box, L.crs) : p ? boxLatLon([p[0], p[1], p[0], p[1]], L.crs) : null) : null });
      return true;
    }, blobs);
    return { rows: rows, more: more };
  }

  async function geojson(file, L, ids) {
    if (L.problem) throw new Error('This layer can\u2019t be read: ' + L.problem);
    var features = [], tally = { added: 0 }, skipped = [], names = L.labelColumn;
    var want = names >= 0 ? [L.geom, names] : [L.geom], cols = Math.max(L.geom, names) + 1;
    function add(id, v) {
      try {
        var h = v && v[L.geom] && gpHeader(v[L.geom]);
        if (!h || h.empty) return;
        if (h.extended) throw new Error('a kind of geometry that can\u2019t be read here');
        var g = wkbToGeoJSON(v[L.geom], h.at);
        if (!g) return;
        var label = names >= 0 && v[names] !== null && v[names] !== undefined ? String(v[names]).trim() : '';
        features.push({ type: 'Feature', id: id, properties: label ? { name: label } : {}, geometry: toLonLat(g, L.crs, tally) });
      } catch (e) { skipped.push(id + ': ' + e.message); }
    }
    if (ids) for (var i = 0; i < ids.length; i++) add(ids[i], await file.db.find(L.root, ids[i], cols, want));
    else await file.db.scan(L.root, cols, want, add);
    return { collection: { type: 'FeatureCollection', features: features }, added: tally.added, skipped: skipped };
  }

  function countPoints(g) {
    if (g.type === 'GeometryCollection') return g.geometries.reduce(function (n, x) { return n + countPoints(x); }, 0);
    return (function f(c) { return typeof c[0] === 'number' ? 1 : c.reduce(function (n, x) { return n + f(x); }, 0); })(g.coordinates);
  }

  // ── the picker ──────────────────────────────────────────────────────────
  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function plural(n, w) { return Number(n).toLocaleString() + ' ' + w + (n === 1 ? '' : 's'); }

  /*
    Shows what is in a GeoPackage and hands over what is chosen:
    onShape(geojsonText, name, info). A file with one feature needs no choice.
    view(): the map's [south, west, north, east], for "On the map now".
  */
  async function chooser(box, blob, name, onShape, view) {
    box.textContent = ''; box.style.display = 'block';
    box._gpkg = (box._gpkg || 0) + 1;
    var run = box._gpkg, gone = function () { return box._gpkg !== run; };
    var status = el('div', 'font-size:12px; color:#888; margin-bottom:6px;', 'Reading ' + name + '\u2026');
    status.setAttribute('role', 'status');
    box.appendChild(status);
    var file = await open(blob);
    if (gone()) return;
    var good = file.layers.filter(function (l) { return !l.problem; });
    if (!file.layers.length) {
      throw new Error(file.others ? 'That GeoPackage holds map tiles, not shapes' : 'There are no map layers in that GeoPackage');
    }
    if (!good.length) {
      throw new Error('\u201c' + file.layers[0].title + '\u201d can\u2019t be read: ' + file.layers[0].problem +
        (/coordinate/.test(file.layers[0].problem) ? '. In QGIS, save the layer again in EPSG:4326' : ''));
    }
    var css = 'padding:5px 7px; border:1px solid #ccc; border-radius:4px; font-size:13px; max-width:100%; box-sizing:border-box;';
    var pick = el('select', css + ' width:100%; margin-bottom:6px;');
    pick.setAttribute('aria-label', 'Layer');
    file.layers.forEach(function (l, i) {
      var o = el('option', '', l.title + (l.problem ? ' \u2014 can\u2019t be read: ' + l.problem : typeof l.count === 'number' ? ' (' + plural(l.count, 'feature') + ')' : ''));
      o.value = i; o.disabled = !!l.problem; pick.appendChild(o);
    });
    pick.value = file.layers.indexOf(good[0]);
    var saved = el('div', 'display:none; font-size:12px; margin-bottom:6px;');
    var find = el('input', css + ' width:100%; margin-bottom:6px;');
    find.type = 'search'; find.placeholder = 'Find by name'; find.setAttribute('aria-label', 'Find by name');
    var nearL = el('label', 'display:none; font-size:12px; margin-bottom:6px;'), near = el('input', 'margin-right:5px; vertical-align:middle;');
    near.type = 'checkbox'; nearL.appendChild(near); nearL.appendChild(document.createTextNode('Only those on the map now'));
    var rowsBox = el('div', 'max-height:220px; overflow-y:auto; border:1px solid #ddd; border-radius:6px; margin-bottom:6px;');
    rowsBox.setAttribute('role', 'group'); rowsBox.setAttribute('aria-label', 'Features');
    var foot = el('div', 'display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px;');
    var go = el('button', 'padding:6px 14px; font-size:13px; font-weight:600;', 'Load'); go.className = 'btn btn-primary'; go.type = 'button';
    var close = el('button', 'padding:6px 12px; font-size:13px;', '\u2715 Close'); close.className = 'btn btn-secondary'; close.type = 'button';
    foot.appendChild(go); foot.appendChild(close);
    if (file.layers.length > 1) box.insertBefore(pick, status);
    [saved, find, nearL, rowsBox, foot].forEach(function (e) { box.appendChild(e); });
    close.addEventListener('click', function () { box._gpkg++; box.textContent = ''; box.style.display = 'none'; });

    var L = null, rows = [], more = false, chosen = new Set(), turn = 0, about = '';
    function matches() {
      var q = find.value.trim().toLowerCase(), v = near.checked && view ? view() : null;
      return rows.filter(function (r) {
        if (r.empty) return false;
        if (q && r.label.toLowerCase().indexOf(q) < 0 && String(r.id) !== q) return false;
        if (v && r.box) {
          var hit = [-360, 0, 360].some(function (s) { return r.box[1] + s <= v[3] && r.box[3] + s >= v[1]; });
          if (!hit || r.box[0] > v[2] || r.box[2] < v[0]) return false;
        }
        return true;
      });
    }
    function button(m) {
      var n = chosen.size;
      go.textContent = n ? 'Load ' + plural(n, 'feature') : m.length === 1 ? 'Load it' : 'Load all ' + Number(m.length).toLocaleString();
      go.disabled = !n && !m.length;
    }
    function draw() {
      var m = matches();
      rowsBox.textContent = '';
      m.slice(0, SHOWN).forEach(function (r) {
        var line = el('label', 'display:flex; gap:8px; align-items:center; padding:7px 9px; font-size:13px; border-bottom:1px solid #eee; cursor:pointer;');
        var c = el('input', 'flex:none;'); c.type = 'checkbox'; c.checked = chosen.has(r.id);
        c.addEventListener('change', function () { if (c.checked) chosen.add(r.id); else chosen.delete(r.id); button(matches()); });
        line.appendChild(c); line.appendChild(el('span', 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0;', r.label || 'Feature ' + r.id));
        rowsBox.appendChild(line);
      });
      if (!m.length) rowsBox.appendChild(el('div', 'padding:9px; font-size:12px; color:#888;', 'Nothing matches'));
      if (m.length > SHOWN) rowsBox.appendChild(el('div', 'padding:9px; font-size:12px; color:#888;', 'The first ' + SHOWN + ' of ' + m.length.toLocaleString() + ': type part of a name to narrow them down'));
      var many = rows.length > 1;
      find.style.display = many ? '' : 'none'; rowsBox.style.display = many ? '' : 'none';
      nearL.style.display = many && view ? 'block' : 'none';
      button(m);
    }
    async function load() {
      var m = matches(), ids = chosen.size ? Array.from(chosen).sort(function (a, b) { return a - b; }) : m.map(function (r) { return r.id; });
      if (!ids.length) return;
      if (ids.length > LOAD_FEATURES) throw new Error(ids.length.toLocaleString() + ' features are too many for one shape. Tick the ones you want, or narrow the list to ' + LOAD_FEATURES.toLocaleString() + ' or fewer');
      go.disabled = true; go.textContent = 'Reading\u2026'; status.textContent = about;
      try {
        var whole = !more && ids.length === rows.length, r = await geojson(file, L, whole ? null : ids);
        if (gone()) return;
        if (!r.collection.features.length) throw new Error(r.skipped.length ? r.skipped[0] : 'no shapes in what was chosen');
        var points = r.collection.features.reduce(function (n, f) { return n + countPoints(f.geometry); }, 0);
        if (points > LOAD_POINTS) throw new Error('those have ' + points.toLocaleString() + ' points between them, too many for one shape. Choose fewer features');
        var one = ids.length === 1 ? r.collection.features[0].properties.name : null;
        onShape(JSON.stringify(r.collection), one || L.title, { features: r.collection.features.length, added: r.added, skipped: r.skipped, crs: L.crs.label });
      } finally { if (!gone()) button(matches()); }
    }
    async function show() {
      var t = ++turn; L = file.layers[Number(pick.value)];
      chosen.clear(); find.value = ''; near.checked = false; rows = [];
      status.textContent = 'Reading \u201c' + L.title + '\u201d\u2026'; go.disabled = true;
      var r = await list(file, L, { cancelled: function () { return gone() || t !== turn; } });
      if (gone() || t !== turn) return;
      rows = r.rows; more = r.more;
      var n = rows.filter(function (x) { return !x.empty; }).length;
      status.textContent = '\u201c' + L.title + '\u201d: ' + (more ? 'the first ' : '') + plural(n, 'feature') + ', ' + L.crs.label +
        (!n && file.isWal ? '. If it is open in QGIS, close it there first: changes may not be in the file yet' : '');
      about = status.textContent;
      saved.textContent = ''; saved.style.display = 'none';
      if (L.savedLink) {
        saved.style.display = 'block';
        saved.appendChild(document.createTextNode('Saved from a Geosonify link. '));
        var a = el('a', '', 'Open the original link'); a.href = global.location.pathname + (L.savedLink.length > (global.GS_FRAGMENT_AUTO_CHARS || 3000) ? '#?' : '?') + L.savedLink;
        saved.appendChild(a);
      }
      draw();
    }
    function fail(e) { if (!gone()) { status.textContent = e.message.charAt(0).toUpperCase() + e.message.slice(1) + '.'; console.warn('[gpkg]', e); } }
    var wait = 0;
    find.addEventListener('input', function () { clearTimeout(wait); wait = setTimeout(draw, 120); });
    near.addEventListener('change', draw);
    pick.addEventListener('change', function () { show().catch(fail); });
    go.addEventListener('click', function () { load().catch(fail); });
    await show();
    if (!gone() && file.layers.length === 1 && rows.length === 1 && !L.savedLink) await load();
  }

  var api = { VERSION: VERSION, isSqlite: isSqlite, open: open, list: list, geojson: geojson, crsFrom: crsFrom, wkbToGeoJSON: wkbToGeoJSON,
              chooser: chooser, _columnsOf: columnsOf, _deps: deps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GeosonifyGpkg = api;
})(typeof window !== 'undefined' ? window : globalThis);
