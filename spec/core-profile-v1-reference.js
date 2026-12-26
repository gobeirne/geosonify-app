#!/usr/bin/env node
/*
  core-profile-v1-reference.js — reference decoder for spec/CORE-PROFILE-V1.md
  (Base64 and HEALPix points, paths, groups, holes, linear segments, shape suffixes, annotations and frames; core profile v1.5). Independent of the app:
  no app code is loaded. Run:  node spec/core-profile-v1-reference.js --selftest
  The vectors below were produced by the live app (15 Nov 2026).
*/
'use strict';
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function decodeCode(code) {                       // §2
  let la0 = -90, la1 = 90, lo0 = -180, lo1 = 180;
  for (const ch of code) {
    const i = A.indexOf(ch); if (i < 0) throw new Error('not Base64: ' + ch);
    const dl = (la1 - la0) / 8, dn = (lo1 - lo0) / 8;
    la1 = la1 - dl * (i >> 3); la0 = la1 - dl; lo0 = lo0 + dn * (i & 7); lo1 = lo0 + dn;
  }
  return [(la0 + la1) / 2, (lo0 + lo1) / 2];
}

function decodePath(value, rFlag, decodeOne) {    // §3; decodeOne defaults to the Base64 grid
  const parts = value.split('~');
  const at = /^([^@]+)(@\d{1,3})$/.exec(parts[0]), mark = at ? at[2] : '';   // §7: a HEALPix path states its order once, on the first code
  const first = at ? at[1] : parts[0], L = first.length;
  const codes = [first], R = [];
  let global = !!rFlag, p = parts[1];
  if (p && /^R[0-9A-Fa-f]/.test(p)) { global = true; parts[1] = p = p.slice(1); }   // capital R only (B26)
  const legacy = (() => { if (!p) return 0; const m = p.match(/^([0-9A-Fa-f])(.+)$/); if (!m) return 0;
    const n = parseInt(m[1], 16); return (n > 0 && n < L && !p.includes('=') && m[2].length >= n && m[2].length % n === 0) ? n : 0; })();
  if (/^[0-9A-Fa-f]=/.test(p)) {                                         // fixed width
    const w = parseInt(p[0], 16); let rest = parts.slice(1).join('').slice(2);
    while (rest.length) { let d;
      if (rest[0] === '*') { const k = +rest[1]; if (!(k > 0)) break; d = rest.substr(2, k); rest = rest.slice(2 + k); }
      else { if (!(w > 0)) break; d = rest.slice(0, w); rest = rest.slice(w); }
      codes.push(first.slice(0, L - d.length) + d); R.push(false); }
  } else if ((/^d[0-9A-Fa-f]/.test(p) && !p.includes('=')) || legacy) {   // gear (and legacy gear)
    let cur = first;
    for (const s of parts.slice(1)) {
      let N, pay;
      if (s[0] === 'd') { let K = 0; while (s[K] === 'd') K++; N = parseInt(s.slice(K, 2 * K), 16); pay = s.slice(2 * K);
        if (!(N > 0)) continue; }
      else { const m = s.match(/^([0-9A-Fa-f])(.+)$/); const n = m ? parseInt(m[1], 16) : 0;
        if (m && n > 0 && n < L && m[2].length % n === 0) { N = n; pay = m[2]; }
        else { cur = cur.slice(0, L - s.length) + s; codes.push(cur); R.push(false); continue; } }  // relative to PREVIOUS
      for (let j = 0; j < pay.length; j += N) { cur = cur.slice(0, L - N) + pay.slice(j, j + N); codes.push(cur); R.push(false); }
    }
  } else {                                                               // variable
    for (const s0 of parts.slice(1)) { let s = s0, r = false;
      if (s[0] === 'R' && s.length > 1) { r = true; s = s.slice(1); }
      codes.push(first.slice(0, L - s.length) + s); R.push(r); }
  }
  const pts = codes.map(c => (decodeOne || decodeCode)(c + mark));
  const modes = pts.map(() => global ? 'R' : 'G');
  R.forEach((r, i) => { if (r) modes[i] = 'R'; });                       // R on delta for vertex i+1 = segment i → i+1
  return { pts, modes };
}

const UNIT = { mm: 0.001, cm: 0.01, m: 1, km: 1000, ft: 0.3048, mi: 1609.344 };
const RES = { '2': 0.001, '1': 0.01, '0': 0.1, '7': 1, '4': 10, '5': 100, '6': 1000 };
function len(s) { const m = String(s).match(/^([\d.]+)\s*(mm|cm|km|ft|mi|m)?$/); return m ? parseFloat(m[1]) * UNIT[m[2] || 'm'] : NaN; }
function lenVar(s, i) {                           // §4.2 length field
  let unit = 1; if (s[i] === '!') { unit = RES[s[i + 1]] || 1; i += 2; }
  let p = 0; while (s[i] === '.' || s[i] === '~') { p++; i++; }
  const n = s.slice(i, i + 2 + p); if (n.length < 2 + p) throw new Error('truncated');
  return { value: parseInt(n, 36) * unit, next: i + 2 + p };
}
function checksumChar(t) { let s = 0; for (const c of t) s = (s + c.charCodeAt(0)) % 36; return '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[s]; }

function decodeShape(payload, graticule) {        // §4
  let m;
  if (!graticule) {                               // §4.1 circles first, exact lengths
    if (/^[A-Za-z0-9_-][A-P]$/.test(payload)) return { type: 'circle', radius: (A.indexOf(payload[0]) << 4) | A.indexOf(payload[1]) };
    if (/^[0-9A-Z]{2}$/.test(payload) && /[A-Z]/.test(payload)) return { type: 'circle', radius: parseInt(payload, 36) };
    if ((m = payload.match(/^([.~]+)([0-9A-Z]+)$/)) && m[2].length === 2 + m[1].length) return { type: 'circle', radius: parseInt(m[2], 36) };
  } else if ((m = payload.match(/^(~*)([0-9A-Z]+)$/)) && m[2].length === 3 + m[1].length) {
    return { type: 'circle', radius: parseInt(m[2], 36) };
  }
  // A trailing checksum character is removed (§4.3). B32 (v1.6): a payload
  // with no checksum can end, by chance, in the checksum of the rest (the
  // rectangle "7J!6ZP!6VJ"); if the shortened payload cannot be read, the
  // payload as written is read instead.
  if (payload.length > 3 && checksumChar(payload.slice(0, -1)) === payload.slice(-1)) {
    try { return shapeBody(payload.slice(0, -1), graticule); } catch (e) { /* read as written */ }
  }
  return shapeBody(payload, graticule);
}
function shapeBody(payload, graticule) {
  const f = payload.split('_');
  if (graticule) {
    const ang = x => { let mm = x.match(/^([\d.]+)deg$/i); if (mm) return +mm[1]; mm = x.match(/^([\d.]+)(?:'|’|min)$/i); return mm ? mm[1] / 60 : null; };
    if (f.length === 2 && ang(f[0]) > 0 && ang(f[1]) > 0) return { type: 'graticule', lonSpanDeg: ang(f[0]), latSpanDeg: ang(f[1]) };
    if (f.length === 2 && /deg|^[\d.]+_/.test(payload)) return { type: 'graticule', lonSpanDeg: parseFloat(f[0]), nsMeters: len(f[1]) };
    if (/^[A-Za-z0-9_-]{7}$/.test(payload)) { let v = 0n; for (const c of payload) v = (v << 6n) | BigInt(A.indexOf(c)); v >>= 1n;
      return { type: 'graticule', lonSpanDeg: Number((v >> 25n) & 0xFFFFn) / 100, nsMeters: Number(v & 0x1FFFFFFn) }; }
    const a = lenVar(payload, 0), b = lenVar(payload, a.next);
    return { type: 'graticule', lonSpanDeg: a.value / 1000, nsMeters: b.value };
  }
  if (f.length === 3) return { type: 'rect', thetaDeg: parseFloat(f[0]), L: len(f[1]), S: len(f[2]) };
  if (/^\d+m?$/.test(payload)) return { type: 'circle', radius: parseFloat(payload) };
  if (/^[A-Za-z0-9_-]{5}$/.test(payload)) { const v = [...payload].reduce((x, c) => (x << 6) | A.indexOf(c), 0) >> 1;
    return { type: 'rect', thetaDeg: (v >> 20) & 0x1FF, L: (v >> 10) & 0x3FF, S: v & 0x3FF }; }
  const a = lenVar(payload, 2), b = lenVar(payload, a.next);
  return { type: 'rect', thetaDeg: parseInt(payload.slice(0, 2), 36), L: a.value, S: b.value };
}

// §7 HEALPix: (face, quaternary digits) -> NESTED pixel centre (Górski et al. 2005).
const JRLL = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4], JPLL = [1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7];
function healpixCentre(f, digits) {
  // v1.4: past order 500, 3·ns² overflows a double; the order-500 ancestor's
  // centre is the same point to double precision (2^-500 of a face).
  if (digits.length > 500) digits = digits.slice(0, 500);
  const ns = 2 ** digits.length; let x = 0, y = 0;
  for (const d of digits) { x = x * 2 + (d & 1); y = y * 2 + (d >> 1); }   // x in the even bits, y in the odd
  const jr = JRLL[f] * ns - x - y - 1; let nr, z, ks;
  if (jr < ns) { nr = jr; z = 1 - nr * nr / (3 * ns * ns); ks = 0; }
  else if (jr > 3 * ns) { nr = 4 * ns - jr; z = nr * nr / (3 * ns * ns) - 1; ks = 0; }
  else { nr = ns; z = (2 * ns - jr) * 2 / (3 * ns); ks = (jr - ns) & 1; }
  let jp = (JPLL[f] * nr + x - y + 1 + ks) / 2;
  if (jp > 4 * ns) jp -= 4 * ns; if (jp < 1) jp += 4 * ns;
  let lon = (jp - (ks + 1) * 0.5) * (90 / nr); if (lon >= 180) lon -= 360;
  return [90 - Math.acos(z) * 180 / Math.PI, lon];
}
function decodeHealpix(code, scheme, order) {
  let s = code.trim(), k = order;
  const at = s.lastIndexOf('@');
  if (at > 0 && /^@\d{1,3}$/.test(s.slice(at))) { k = +s.slice(at + 1); s = s.slice(0, at); }   // v1.4: up to 3 digits
  const f = '0123456789AB'.indexOf(s[0].toUpperCase()); if (f < 0) throw new Error('bad face');
  const d = [];
  for (const ch of s.slice(1)) {                   // v1.4 (B23): a character outside the alphabet is refused
    if (scheme === 'hphex') { if (!/^[0-9A-Fa-f]$/.test(ch)) throw new Error('not hex: ' + ch); const n = parseInt(ch, 16); d.push(n >> 2, n & 3); }
    else { const n = A.indexOf(ch); if (n < 0) throw new Error('not Base64: ' + ch); d.push(n >> 4, (n >> 2) & 3, n & 3); }
  }
  if (k == null) k = d.length;                    // no @k: the length's maximum order
  return healpixCentre(f, d.slice(0, k));
}

// §8 annotations: lbl=<i>:<text>, sty=p|s<i>[-j]:<colour>[,w<n>][,dash]
const PALETTE = { r: 'ef4444', o: 'f97316', y: 'facc15', g: '22c55e', c: '06b6d4', b: '3b82f6', v: '8b5cf6', m: 'd946ef', p: 'f9a8d4', n: '9ca3af', k: '111827', w: 'f9fafb' };
const STRIP = /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
// §1.1 The query of a link: what follows "#?" if the link has one (the
// fragment carrier, which wins), else what follows the first "?", else the
// whole text (it is already a query).
function queryOf(link) {
  const s = String(link), h = s.indexOf('#?');
  if (h >= 0) return s.slice(h + 2);
  const i = s.indexOf('?');
  return i >= 0 ? s.slice(i + 1) : s;
}

function parseAnnotations(query) {
  const labels = {}, styles = [];
  for (const kv of queryOf(query).split('&')) {
    const eq = kv.indexOf('='); if (eq < 0) continue;
    const key = kv.slice(0, eq); let val; try { val = decodeURIComponent(kv.slice(eq + 1)); } catch (e) { continue; }
    const c = val.indexOf(':'); if (c < 0) continue;
    const head = val.slice(0, c), body = val.slice(c + 1);
    if (key === 'lbl' && /^\d{1,7}$/.test(head) && Object.keys(labels).length < 500) {
      let t = body.replace(STRIP, '').replace(/\s+/g, ' ').trim(); t = Array.from(t).slice(0, 60).join('').trim();
      if (t) labels[+head] = t;
    } else if (key === 'sty' && styles.length < 500) {
      const m = /^([ps])(\d{1,7})(?:-(\d{1,7}))?$/.exec(head); if (!m) continue;
      const a = +m[2], b = m[3] !== undefined ? +m[3] : a; if (b < a || b - a >= 5000) continue;
      const bits = body.split(','); const col = PALETTE[bits[0].toLowerCase()] || (/^[0-9a-fA-F]{6}$/.test(bits[0]) ? bits[0].toLowerCase() : null);
      if (!col) continue; let w = null, dash = false, ok = true;
      for (const x of bits.slice(1)) { const wm = /^w(\d{1,2}(?:\.\d)?)$/.exec(x);
        if (x === 'dash' && !dash) dash = true; else if (wm && w === null && +wm[1] >= 0.5 && +wm[1] <= 12) w = +wm[1]; else { ok = false; break; } }
      if (ok) styles.push({ on: m[1] === 'p' ? 'points' : 'sides', from: a, to: b, colour: col, width: w, dash });
    }
  }
  return { labels, styles };
}

// §3.2 groups and §3.3 holes (v1.1): a group starting with ':' is a hole in
// the nearest outer ring before it; a hole that is not closed, or follows no
// closed outer ring, is dropped. Outer groups carry hole: false.
function closedRing(pts) {
  if (pts.length < 4) return false;
  const a = pts[0], b = pts[pts.length - 1], k = Math.PI / 180;
  const dy = (a[0] - b[0]) * 111195, dx = (a[1] - b[1]) * 111195 * Math.cos(a[0] * k);
  return Math.sqrt(dx * dx + dy * dy) <= 1;
}
function groupsOf(value, decodeOne) {
  const out = []; let lastOuterClosed = false;
  for (const raw of value.split('~~~')) {
    const hole = raw.charAt(0) === ':';
    const g = decodeOne(hole ? raw.slice(1) : raw);
    if (hole) { if (!lastOuterClosed || !closedRing(g.pts)) continue; }
    else lastOuterClosed = closedRing(g.pts);
    g.hole = hole; out.push(g);
  }
  return out;
}

// §3.4 linear segments (v1.3): lin=* (every segment) or lin=<i>[-j](,<i>[-j])*,
// where segment i leaves vertex i; vertices count from 0 in decode order
// straight through ~~~ groups (holes already dropped). Applied whole or not at
// all: a malformed value, or one naming anything but a segment, is ignored.
function parseLinear(query) {
  for (const kv of queryOf(query).split('&')) {
    if (kv.slice(0, 4) !== 'lin=') continue;
    let v; try { v = decodeURIComponent(kv.slice(4)).trim(); } catch (e) { return null; }
    if (v === '*') return { all: true };
    if (!/^\d{1,6}(-\d{1,6})?(,\d{1,6}(-\d{1,6})?)*$/.test(v)) return null;
    const idx = new Set();
    for (const part of v.split(',')) {
      const ab = part.split('-').map(Number), a = ab[0], b = ab.length > 1 ? ab[1] : ab[0];
      if (b < a || b - a > 100000) return null;
      for (let i = a; i <= b; i++) idx.add(i);
    }
    return { all: false, idx };
  }
  return null;
}
function applyLinear(groups, spec) {
  if (!spec) return groups;
  const starts = new Set(); let base = 0;
  for (const g of groups) { for (let i = 0; i + 1 < g.pts.length; i++) starts.add(base + i); base += g.pts.length; }
  if (!starts.size) return groups;
  if (!spec.all) for (const i of spec.idx) if (!starts.has(i)) return groups;
  base = 0;
  for (const g of groups) { g.modes = g.modes.map((m, i) => (spec.all || spec.idx.has(base + i)) ? 'L' : m); base += g.pts.length; }
  return groups;
}

// §1 (v1.5): the core parameter is the first parameter, anywhere in the
// query, whose name is a core name; parameters before it are skipped.
const CORE_NAME = /^(?:b64[odrc]*|hphex[odrcj]*|hp64[odrcj]*)$/;
function coreParam(q) {
  for (const part of q.split('&')) {
    const eq = part.indexOf('=');
    if (eq > 0 && CORE_NAME.test(part.slice(0, eq))) return { name: part.slice(0, eq), value: decodeURIComponent(part.slice(eq + 1)) };
  }
  throw new Error('not a core parameter');
}
// §1.2 (v1.5): frame= and epoch=. No frame (or frame=earth) is the Earth,
// WGS84; another frame is a sphere of the sky, where [latitude, longitude]
// is that frame's [latitude, longitude] (in ICRS: declination, and right
// ascension folded into [-180, 180)). An unknown frame or epoch is refused.
const FRAMES = ['earth', 'icrs', 'galactic', 'ecliptic', 'date'];
function frameOf(q) {
  let frame = null, epoch = null;
  for (const part of q.split('&')) {
    const eq = part.indexOf('='); if (eq < 0) continue;
    const k = part.slice(0, eq), v = decodeURIComponent(part.slice(eq + 1)).trim();
    if (k === 'frame' && frame === null) frame = v.toLowerCase();
    if (k === 'epoch' && epoch === null) epoch = v;
  }
  if (frame === null || frame === 'earth') return {};
  if (!FRAMES.includes(frame)) throw new Error('unknown frame: ' + frame);
  const out = { frame };
  if (epoch !== null) {
    const m = epoch.match(/^([JB])(\d{4}(?:\.\d+)?)$/) || (/^\d{4}(\.\d+)?$/.test(epoch) ? ['', 'J', epoch] : null);
    if (!m || +m[2] < 1000 || +m[2] > 3000) throw new Error('bad epoch: ' + epoch);
    out.epoch = m[1] + m[2];
  }
  return out;
}

function decodeLink(query) {                      // §1
  const q = queryOf(query);                        // a whole link (either form) or just its query
  return Object.assign(decodeCore(q), frameOf(q));
}
function decodeCore(q) {
  const { name, value } = coreParam(q);
  const hp = name.match(/^(hphex|hp64)([odrcj]*)$/);
  if (hp) {
    if (/[oj]/.test(hp[2])) throw new Error('obfuscated: outside the core profile');
    const first = value.split('~')[0];
    const one = c => decodeHealpix(c, hp[1]);
    if (hp[2].includes('d')) return { groups: applyLinear(groupsOf(value, g => decodePath(g, hp[2].includes('r'), one)), parseLinear(q)) };
    return decodeWhole(q, value, hp[2].includes('r'), one);
  }
  const m = name.match(/^b64([odrc]*)$/);
  if (m[1].includes('o')) throw new Error('obfuscated: outside the core profile');
  if (m[1].includes('d')) return { groups: applyLinear(groupsOf(value, g => decodePath(g, m[1].includes('r'))), parseLinear(q)) };
  return decodeWhole(q, value, m[1].includes('r'), decodeCode);
}
// Without the d flag: one code, a set of points, a path of whole codes (§3.5),
// or a centre and a shape (§4).
function decodeWhole(q, value, rFlag, one) {
  const unmarked = c => { const at = /^([^@]+)(@\d{1,3})$/.exec(c); return at ? [at[1], at[2]] : [c, '']; };
  const pts = value.split('~~~');
  if (pts.length > 1 && pts.every(p => p && !p.includes('~')) &&
      (pts.length > 2 || pts[1].includes('@') || (unmarked(pts[0])[0].length === pts[1].length && !/^[0-9A-Z]{4}$/.test(pts[1])))) {
    return { groups: pts.map(c => ({ pts: [one(c)], modes: ['G'], hole: false })) };
  }
  const t = value.indexOf('~');
  if (t < 0) return { point: one(value) };
  const p = value.split('~'), [first, mark] = unmarked(p[0]), n = first.length; p[0] = first;
  if (p.length > 2 && p.every((c, i) => c.length === n || (i > 0 && c.length === n + 1 && c[0] === 'R'))) {
    const modes = p.slice(1).map(c => (rFlag || c.length > n) ? 'R' : 'G').concat(rFlag ? 'R' : 'G');
    return { groups: applyLinear([{ pts: p.map(c => one(c.slice(-n) + mark)), modes, hole: false }], parseLinear(q)) };
  }
  const rest = value.slice(t + 1), grat = rest.startsWith('~');
  return { centre: one(value.slice(0, t)), shape: decodeShape(grat ? rest.slice(1) : rest, grat) };
}

const VECTORS = [
  ['b64=v-dzcFN-', { point: [-43.522505164, 172.581106424] }],
  ['b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot', { n: 5, last: [-43.532096744, 172.594989538] }],
  ['b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf', { n: 4, modes: 'GRGG' }],
  ['b64dr=MqSvSsWo~d6Th4BPvTxc2LJSvSsWo', { n: 4, modes: 'RRRR' }],
  ['b64d=MqSvSsWo~3h4B~1Pv', { n: 4 }],                            // legacy gear, built by hand; app's DeltaGear agrees
  ['b64d=v-dzcFN-~4=dA8r~~~MqSvSsWo~d6Th4BPv', { groups: 2 }],
  ['b64dr=v-dr27bv~d5s38ar8P0yz7Ozz3r27bv~~~:v-d0Rhi1~d4Umj10Or1xJq1Rhi1', { groups: 2, holes: 1 }],   // v1.1: a hole
  ['b64d=v-dzcFN-~4=dA8r~~~:MqSvSsWo~d6Th4BPv', { groups: 1, holes: 0 }],   // a hole after an open path is dropped
  ['b64=v-d0hZKV~.01I', { shape: { type: 'circle', radius: 54 } }],
  ['b64=v-d0hZKV~.0DW', { shape: { type: 'circle', radius: 500 } }],
  ['b64=v-d0hZKV~.3UW', { shape: { type: 'circle', radius: 5000 } }],
  ['b64=v-d0hZKV~DG', { shape: { type: 'circle', radius: 54 } }],
  ['b64=v-d0hZKV~4E', { shape: { type: 'circle', radius: 900 } }],
  ['b64=v-d0hZKV~DW', { shape: { type: 'circle', radius: 500 } }],   // older Base36 form
  ['b64=v-d0hZKV~~3UW', { shape: { type: 'circle', radius: 5000 } }],// older '~'-padded form
  ['b64=v-d0hZKV~1I', { shape: { type: 'circle', radius: 856 } }],   // D7 tie: Base64url reading
  ['b64=v-d0hZKV~0UDW5K', { shape: { type: 'rect', thetaDeg: 30, L: 500, S: 200 } }],
  ['b64=v-d0hZKV~0U!45K5K', { shape: { type: 'rect', thetaDeg: 30, L: 2000, S: 200 } }],
  ['b64=v-d0hZKV~Dz6GQ', { shape: { type: 'rect', thetaDeg: 30, L: 500, S: 200 } }],
  ['b64=v-d0hZKV~~AJYAw1A', { shape: { type: 'graticule', lonSpanDeg: 1.5, nsMeters: 100000 } }],
  ['b64=v-d0hZKV~~1.5deg_100km', { shape: { type: 'graticule', lonSpanDeg: 1.5, nsMeters: 100000 } }],
  ['b64=v-d0hZKV~~7deg_4deg', { shape: { type: 'graticule', lonSpanDeg: 7, latSpanDeg: 4 } }],
  ['hphex=9562528335F@20', { point: [-43.522490267319796, 172.58105911920643] }],
  ['hp64=3X1ddfS@18', { point: [51.4778150918667, -0.0014871257400272953] }],
  ['hphexd=956250A557F7~d69AAFB9~d4D71667F565925D30~d5B009F9CAEB~d38DBC22656~d5C0B23C09FAC09CD67B1E72895~d3B47BD3EDD~d43806391F5AC459D6~d695FFDFC0AC07C0B131C12A80C07DE3C10D196B6FB0~d46BD73FEC2F3722BA~d58FD578F2F68A284~d63DF5FA6888AE~d5833AF8454E2CDF326950261CF24DD43012F19BC816958028CB~d64A885F4884B41D554417F0FC~d4C0B7C123',
    { n: 55, first: [-43.555686896047234, 172.65106555881766], last: [-43.5775082453695, 172.70808127581552] }],
  // §1.1 the fragment carrier: the same query after "#?"; it wins over "?".
  ['https://geosonify.org/#?b64=v-dzcFN-', { point: [-43.522505164, 172.581106424] }],
  ['https://geosonify.org/#?b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot', { n: 5, last: [-43.532096744, 172.594989538] }],
  ['https://geosonify.org/?b64=MqSvSsWo#?b64=v-dzcFN-', { point: [-43.522505164, 172.581106424] }],
  ['https://geosonify.org/#?b64d=v-dzcFN-~4=dA8r&lbl=0:Start', { ann: { labels: { 0: 'Start' }, styles: 0 } }],
  ['b64d=v-dzcFN-~4=dA8r&lbl=0:Start&lbl=1:%E2%80%AEEnd&sty=s0:y,w3,dash&sty=p0-1:ff0000&sty=s0:q', { ann: { labels: { 0: 'Start', 1: 'End' }, styles: 2 } }],
  // §3.4 linear segments (v1.3, 5 December 2026): lin= beside the code.
  ['b64d=THlmfTNW~8=UBatitSFMxjk5yhnMozrKjNwL3xTtCbITHlmfTNW&lin=*', { n: 6, modes: 'LLLLLL' }],   // the app's GeoJSON import
  ['b64dr=MqSvSsWo~d6Th4BPvTxc2LJSvSsWo&lin=*', { n: 4, modes: 'LLLL' }],                         // lin= wins over r
  ['b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf&lin=0', { n: 4, modes: 'LRGG' }],                           // with a rhumb segment
  ['b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot&lin=1-2', { n: 5, modes: 'GLLGG' }],
  ['b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot&lin=4', { n: 5, modes: 'GGGGG' }],                         // 4 starts no segment: ignored
  ['b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot&lin=1-', { n: 5, modes: 'GGGGG' }],                        // malformed: ignored
  ['b64d=v-dzcFN-~4=dA8r~~~MqSvSsWo~d6Th4BPv&lin=2', { groups: 2, gmodes: 'GG|LG' }],            // counted through groups
  ['b64dr=v-dr27bv~d5s38ar8P0yz7Ozz3r27bv~~~:v-d0Rhi1~d4Umj10Or1xJq1Rhi1&lin=*', { groups: 2, holes: 1, gmodes: 'LLLLL|LLLLL' }],
  // §7 (v1.4, 12 December 2026): three-digit @k, and orders past 73. Made by the
  // app's exact path from a point typed to 60 decimal places; past order 500 the
  // centre is the order-500 ancestor's (§7).
  ['hphex=9562528335F@020', { point: [-43.522490267319796, 172.58105911920643] }],   // = @20
  ['hp64=9ViUoM136AhjHPpSZvvyzlwWvvRQ4FgjFdg@100', { point: [-43.52250516414642, 172.5811064243317] }],
  ['hphex=9562528335DFA0218C73E9499BEFCB39705AFBD14381608C5760390830BEABDC6009F1@138', { point: [-43.52250516414642, 172.5811064243317] }],
  ['hp64=9ViUoM136AhjHPpSZvvyzlwWvvRQ4FgjFdgOQgwvqvcYAnxHuP-yKNwpl7MkPjJd6sdKA1rQdLdeltcGU_gIZ_cz4fu8r19h0zmkLPVR2vwLuYg9IGpWWMyfHMI5r_2JfbkD5y6ZN0Jk9YWHATWFH9_G7oJggIL6qNNEF1QoNDrpLWtLMyyg2jqpQkLMoKiZjEqnOvlFZ4sfM3oQEbIXirNMjkhGfFBTYQWh_Uw4uFfwM0h8rthHT0OLfqzDsKoyr4_VxmtB4n2mY7Ega1k4ViJweGqo4sFaNe5AU0b84joczAdsg5WVyiVrYUckzG8LKdG3Le6GzZBIgP@999', { point: [-43.52250516414642, 172.5811064243317] }],
  // §3 (v1.5, B26): only a capital R is the global rhumb flag. Written by the app; a
  // lower-case r followed by a hex digit is the start of an ordinary delta.
  ['b64d=hJqH1oPR~rAycUM~fxfgW~rQo9JP~euENM', { n: 5, modes: 'GGGGG', first: [-4.606817364692688, -127.29735016822815], last: [-4.729716181755066, -127.3690402507782] }],
  // §7 (v1.7): a path states its order once, on its first code; each point of a
  // set states its own; no @ means the most the length allows.
  ['hp64d=9ViUm2XQA@22~hqnK4sg~nGl4A', { n: 3, first: [-43.49999674948998, 172.60001637258077], last: [-43.500045307426575, 172.6100397553283] }],
  ['hp64d=9ViUm2XQA~hqnK4sg~nGl4A', { n: 3, first: [-43.50000585410379, 172.60002332600038], last: [-43.50005441203871, 172.61004671060843] }],
  ['hphexd=95625281C9B@20~d3A1F0C7', { n: 3, last: [-43.52705428992928, 172.5869432851787] }],
  ['hp64dr=9ViUm2XQ@20~4=nK4snGl4', { n: 3, modes: 'RRR', last: [-43.500008888974946, 172.61001193423348] }],
  ['hp64d=9ViUm2XE@20~d5Rlv80RV030Um2XE~~~:9ViUgKPk@20~d5R0YaURd_psUgKPk', { groups: 2, holes: 1, gmodes: 'GGGG|GGGG' }],
  ['hp64d=9ViUm2XQA@22~~~9ViUm@11~~~9ViUm2', { groups: 3, gmodes: 'G|G|G' }],
  // §3.5 and §4 (v1.7): links without the d flag, all written by the app: paths of
  // whole codes (some begin with R themselves), sets of points, shapes on HEALPix.
  ['b64=v-dr27bv~v-degtwv~v-dr36ep', { n: 3, modes: 'GGG' }],
  ['b64=v-dr27bv~Rv-lEPMCz~v-degtwv~v-dKViNi', { n: 4, modes: 'RGGG' }],
  ['b64r=v-dr27bv~Rv-lEPMCz~Rv-degtwv', { n: 3, modes: 'RRR' }],
  ['b64=R0000000~R1000000~RR2000000', { n: 3, modes: 'GRG', first: [25.71428954601288, -109.28571581840515], last: [25.71428954601288, -98.03571581840515] }],
  ['hp64=9ViUm2XQA@22~9ViRV033Q~R9VhqnK4ug~9ViXbLROw', { n: 4, modes: 'GRGG' }],
  ['b64=v-dr27bv~~~v-dr36ep~~~v-dsw6Yr', { groups: 3, gmodes: 'G|G|G' }],
  ['hp64=9ViUm2XQA@22~~~9ViUnGl7A@22~~~9ViUl5V2w@22', { groups: 3, gmodes: 'G|G|G' }],
  ['hp64=9ViUm2XQ@20~.0DW', { centre: [-43.49996033103173, 172.59998855892792], shape: { type: 'circle', radius: 500 } }],
  // §1 (v1.5): the core parameter need not come first.
  ['zoom=15&b64=v-dzcFN-', { point: [-43.522505164, 172.581106424] }],
  ['https://geosonify.org/?basemap=aerial&lbl=0:Here&b64=v-dzcFN-', { point: [-43.522505164, 172.581106424], ann: { labels: { 0: 'Here' }, styles: 0 } }],
  // §1.2 (v1.5): frames. A sky link says which sphere; the Earth says nothing.
  ['b64=v-dzcFN-&frame=earth', { point: [-43.522505164, 172.581106424], frame: null }],
  ['hphexd=01DA08C76E9C~d9AA1C745BB8B95D1A4F8B25B5402~dACFDD8560CD~d8F66EF94CC916E2214FEA8545E53BC70E&frame=icrs&epoch=J2000&lbl=0:Matariki', { n: 9, frame: 'icrs', epoch: 'J2000', ann: { labels: { 0: 'Matariki' }, styles: 0 } }],
  ['frame=galactic&hphex=4AAAAAAAAAA@22', { frame: 'galactic' }],
  // §4.3 (v1.6, B32): a Base36 rectangle the app wrote whose last character is,
  // by chance, the checksum of the rest. Removing it leaves a field one digit
  // short, so the payload is read as written.
  ['b64=U1cg_m3M~7J!6ZP!6VJ', { shape: { type: 'rect', thetaDeg: 271, L: 1285000, S: 1135000 } }],
];
// §7 (v1.4, B23): links a decoder must refuse. A character outside the code's
// alphabet, including an "@k" it does not recognise, is refused, not read.
const REFUSALS = ['hp64=9ViUm2XE@A0', 'hphex=95625281C9B@A0', 'hphex=95625281C9B@1000', 'hp64=9ViUm2XE@1000',
  'hphex=9562528335G@20', 'hp64=9ViUm2X!@18', 'hphex=95625281C9B@', 'hp64=9ViUm2XE@-5',
  // §1, §1.2 (v1.5): no core parameter; an unknown frame or epoch.
  'zoom=15&a=9c7e88a7b', 'b64=v-dzcFN-&frame=moon', 'b64=v-dzcFN-&frame=icrs&epoch=J20'];
if (process.argv.includes('--selftest')) {
  let bad = 0;
  for (const [q, want] of VECTORS) {
    const got = decodeLink(q); let ok = true;
    if (want.point) ok = Math.abs(got.point[0] - want.point[0]) < 1e-8 && Math.abs(got.point[1] - want.point[1]) < 1e-8;
    if (want.n) { const g = got.groups[0]; ok = g.pts.length === want.n;
      if (want.first) ok = ok && Math.abs(g.pts[0][0] - want.first[0]) < 1e-9 && Math.abs(g.pts[0][1] - want.first[1]) < 1e-9;
      if (want.last) ok = ok && Math.abs(g.pts[want.n - 1][0] - want.last[0]) < 1e-8 && Math.abs(g.pts[want.n - 1][1] - want.last[1]) < 1e-8;
      if (want.modes) ok = ok && g.modes.join('') === want.modes; }
    if (want.groups) ok = got.groups.length === want.groups && (want.holes == null || got.groups.filter(g => g.hole).length === want.holes);
    if (want.gmodes) ok = ok && got.groups.map(g => g.modes.join('')).join('|') === want.gmodes;
    if (want.centre) ok = ok && Math.abs(got.centre[0] - want.centre[0]) < 1e-8 && Math.abs(got.centre[1] - want.centre[1]) < 1e-8;
    if (want.shape) ok = ok && Object.keys(want.shape).every(k => got.shape[k] === want.shape[k]);
    if ('frame' in want) ok = ok && (got.frame || null) === want.frame;
    if (want.epoch) ok = ok && got.epoch === want.epoch;
    if (want.ann) { const a = parseAnnotations(q); ok = ok && JSON.stringify(a.labels) === JSON.stringify(want.ann.labels) && a.styles.length === want.ann.styles; }
    if (!ok) { bad++; console.log('FAIL', q, JSON.stringify(got)); }
  }
  for (const q of REFUSALS) {
    let refused = false; try { decodeLink(q); } catch (e) { refused = true; }
    if (!refused) { bad++; console.log('FAIL not refused', q); }
  }
  console.log(bad ? `self-test: FAIL (${bad})` : `self-test: PASS (${VECTORS.length} vectors, ${REFUSALS.length} refusals)`);
  process.exit(bad ? 1 : 0);
}
module.exports = { decodeCode, decodePath, decodeShape, decodeLink, decodeHealpix, healpixCentre, parseAnnotations, parseLinear, queryOf, VECTORS, REFUSALS };
