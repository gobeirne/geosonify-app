/*
 * geosonify-gis-pass.js — passphrases for the H3 and rHEALPix GIS cards.
 *
 * FROZEN FORMATS: rhealpix-pass-v1 and h3-pass-v1, specified byte for byte in
 * spec/FROZEN-GIS-PASS-V1.md. Reference oracles: spec/gis-pass-v1-reference.js
 * and spec/gis-pass-v1-reference.py; vectors: spec/gis-pass-v1-vectors.json.
 * Nothing here may change. A change does not error: it silently decodes every
 * keyed code ever made to a different, valid-looking cell.
 *
 * This is the browser implementation of the same derivation. Two things are
 * injected so that it shares the app's frozen primitives instead of copying them:
 *   shuffleFn(grid, pass, chain) -> { order }   grid-passphrase v1
 *                                               (card-renderer's shuffleGridAndOrder)
 *   sha3_512 (js-sha3, global)                  for the H3 swap-target draws
 *
 * Keyed codes are written exactly like public ones (that keeps them valid H3
 * indexes and rHEALPix identifiers for other software), so links mark them
 * with a bare &pass, as for every other Geosonify passphrase code.
 */
(function (global) {
  'use strict';

  // ── Passphrase validity (spec §1) ─────────────────────────────────────────
  // Reject, never repair: unassigned code points (Cn, incl. noncharacters) and
  // unpaired surrogates (Cs). A newer character than this browser's Unicode
  // database knows is refused rather than normalised differently.
  let BAD_CP = null;
  try { BAD_CP = new RegExp('[\\p{Cs}\\p{Cn}]', 'u'); } catch (e) { BAD_CP = null; }
  function passUsable(pass) {
    if (typeof pass !== 'string') return false;
    if (!BAD_CP) return false;            // no Unicode property support: refuse rather than guess
    return !BAD_CP.test(pass);
  }
  function checkPass(pass) {
    if (!passUsable(pass)) {
      const e = new Error('passphrase not usable for this format');
      e.code = 'GIS_PASS_UNUSABLE';
      throw e;
    }
    return pass;
  }

  // ── Shared keyed token permutation (spec §1) ──────────────────────────────
  function rowGrid(n) { const r = new Array(n); for (let i = 0; i < n; i++) r[i] = i; return [r]; }
  const orderCache = new Map();
  function order(shuffleFn, N, pass, chain) {
    const k = N + '\u0000' + pass + '\u0000' + chain;
    let o = orderCache.get(k);
    if (!o) {
      o = shuffleFn(rowGrid(N), pass, chain).order;
      if (orderCache.size > 20000) orderCache.clear();
      orderCache.set(k, o);
    }
    return o;
  }
  function permute(shuffleFn, tag, sizes, tokens, pass) {
    const out = [], trueSoFar = [];
    for (let i = 0; i < tokens.length; i++) {
      const o = order(shuffleFn, sizes[i], pass, tag + ':' + trueSoFar.join(','));
      out.push(o.indexOf(tokens[i]));
      trueSoFar.push(tokens[i]);
    }
    return out;
  }
  function unpermute(shuffleFn, tag, sizes, shown, pass) {
    const trueSoFar = [];
    for (let i = 0; i < shown.length; i++) {
      const o = order(shuffleFn, sizes[i], pass, tag + ':' + trueSoFar.join(','));
      trueSoFar.push(o[shown[i]]);
    }
    return trueSoFar;
  }

  // ── rhealpix-pass-v1 (spec §2) ────────────────────────────────────────────
  const RHP_TAG = 'rhealpix-pass-v1';
  function rhpTokens(code) {
    const m = /^([NOPQRSnopqrs])([0-8]*)$/.exec(String(code));
    if (!m) throw new Error('not an rHEALPix cell identifier');
    return ['NOPQRSnopqrs'.indexOf(m[1]) % 6].concat(Array.from(m[2], Number));
  }
  function rhpSizes(n) { const s = [6]; for (let i = 1; i < n; i++) s.push(9); return s; }
  function rhpWrite(t) { return 'NOPQRS'[t[0]] + t.slice(1).join(''); }
  function rhealpixEncode(code, pass, shuffleFn) {
    const t = rhpTokens(code);
    if (!pass) return rhpWrite(t);
    checkPass(pass);
    return rhpWrite(permute(shuffleFn, RHP_TAG, rhpSizes(t.length), t, pass));
  }
  function rhealpixDecode(code, pass, shuffleFn) {
    const t = rhpTokens(code);
    if (!pass) return rhpWrite(t);
    checkPass(pass);
    return rhpWrite(unpermute(shuffleFn, RHP_TAG, rhpSizes(t.length), t, pass));
  }

  // ── h3-pass-v1 (spec §3) ──────────────────────────────────────────────────
  const H3_TAG = 'h3-pass-v1';
  const PENTAGONS = [4, 14, 24, 38, 49, 58, 63, 72, 83, 97, 107, 117];
  const GROUPS = [
    { donor: 4,  recipients: [14, 24, 38, 49, 58] },
    { donor: 63, recipients: [72, 83, 97, 107, 117] }
  ];
  const DONORS = [4, 63];
  const REGULAR = [];
  for (let b = 0; b < 122; b++) if (DONORS.indexOf(b) < 0) REGULAR.push(b);

  function h3Read(hex) {
    const s = String(hex);
    if (!/^[0-9A-Fa-f]{15,16}$/.test(s)) throw new Error('not an H3 index');
    const v = BigInt('0x' + s);
    if (((v >> 59n) & 15n) !== 1n || (v >> 63n) !== 0n || ((v >> 56n) & 7n) !== 0n) throw new Error('not an H3 cell index');
    const res = Number((v >> 52n) & 15n), base = Number((v >> 45n) & 127n), digits = [];
    if (base > 121) throw new Error('bad base cell');
    for (let r = 1; r <= 15; r++) {
      const d = Number((v >> BigInt((15 - r) * 3)) & 7n);
      if (r <= res) { if (d > 6) throw new Error('bad digit'); digits.push(d); }
      else if (d !== 7) throw new Error('bad unused digit');
    }
    if (PENTAGONS.indexOf(base) >= 0) {
      for (let i = 0; i < digits.length; i++) if (digits[i] !== 0) { if (digits[i] === 1) throw new Error('deleted pentagon branch'); break; }
    }
    return { res, base, digits };
  }
  function h3Write(c) {
    let v = (1n << 59n) | (BigInt(c.res) << 52n) | (BigInt(c.base) << 45n);
    for (let r = 1; r <= 15; r++) v |= BigInt(r <= c.res ? c.digits[r - 1] : 7) << BigInt((15 - r) * 3);
    return v.toString(16).padStart(15, '0');
  }
  function firstNonZero(d) { for (let i = 0; i < d.length; i++) if (d[i] !== 0) return i; return -1; }
  // Q (spec §3.2)
  function regularise(c) {
    const gi = DONORS.indexOf(c.base);
    if (gi >= 0) {
      const k = firstNonZero(c.digits);
      if (k < 0) return { ex: gi };
      const digits = c.digits.slice(), j = digits[k];
      digits[k] = 1;
      return { vb: REGULAR.indexOf(GROUPS[gi].recipients[j - 2]), digits };
    }
    return { vb: REGULAR.indexOf(c.base), digits: c.digits.slice() };
  }
  function deregularise(v, res) {
    if (v.ex !== undefined) return { res, base: DONORS[v.ex], digits: new Array(res).fill(0) };
    const base = REGULAR[v.vb];
    for (let g = 0; g < 2; g++) {
      const ri = GROUPS[g].recipients.indexOf(base);
      if (ri >= 0) {
        const k = firstNonZero(v.digits);
        if (k >= 0 && v.digits[k] === 1) {
          const digits = v.digits.slice(); digits[k] = ri + 2;
          return { res, base: GROUPS[g].donor, digits };
        }
      }
    }
    return { res, base, digits: v.digits.slice() };
  }
  // Ranking (spec §3.4)
  function rank(v, r) {
    const P = 7n ** BigInt(r);
    if (v.ex !== undefined) return 120n * P + BigInt(v.ex);
    let x = BigInt(v.vb);
    for (let i = 0; i < v.digits.length; i++) x = x * 7n + BigInt(v.digits[i]);
    return x;
  }
  function unrank(x, r) {
    const P = 7n ** BigInt(r);
    if (x >= 120n * P) return { ex: Number(x - 120n * P) };
    const digits = new Array(r);
    for (let i = r - 1; i >= 0; i--) { digits[i] = Number(x % 7n); x /= 7n; }
    return { vb: Number(x), digits };
  }
  // Swap targets (spec §3.5)
  const SWAP_PREFIX = 'geosonify-h3-pass-v1-swap|';
  const swapCache = new Map();
  function sha3Bytes(str) {
    const h = global.sha3_512;
    if (!h) throw new Error('SHA3-512 (js-sha3) not loaded');
    const bytes = new TextEncoder().encode(str);   // explicit UTF-8
    return h.array ? h.array(bytes) : Array.from(new Uint8Array(h.arrayBuffer(bytes)));
  }
  function swapTargets(pass, r) {
    const key = pass + '\u0000' + r;
    if (swapCache.has(key)) return swapCache.get(key);
    const N = 120n * 7n ** BigInt(r) + 2n, lim = ((1n << 64n) / N) * N, out = [];
    const np = pass.normalize('NFC');
    for (let i = 0; out.length < 2; i++) {
      const D = sha3Bytes(SWAP_PREFIX + np + '|res:' + r + '|draw:' + i);
      let u = 0n;
      for (let b = 0; b < 8; b++) u = (u << 8n) | BigInt(D[b]);
      if (u >= lim) continue;
      const t = u % N;
      if (out.length === 1 && t === out[0]) continue;
      out.push(t);
    }
    swapCache.set(key, out);
    return out;
  }
  function swapPair(x, a, b) { return x === a ? b : (x === b ? a : x); }
  function h3Encode(hex, pass, shuffleFn) {
    const c = h3Read(hex);
    if (!pass) return h3Write(c);
    checkPass(pass);
    const r = c.res;
    let v = regularise(c);
    if (v.ex === undefined) {
      const t = permute(shuffleFn, H3_TAG, [120].concat(v.digits.map(() => 7)), [v.vb].concat(v.digits), pass);
      v = { vb: t[0], digits: t.slice(1) };
    }
    const N = 120n * 7n ** BigInt(r) + 2n, e0 = N - 2n, e1 = N - 1n, tt = swapTargets(pass, r);
    const a2 = swapPair(e1, e0, tt[0]);
    const x = swapPair(swapPair(rank(v, r), e0, tt[0]), a2, tt[1]);
    return h3Write(deregularise(unrank(x, r), r));
  }
  function h3Decode(hex, pass, shuffleFn) {
    const c = h3Read(hex);
    if (!pass) return h3Write(c);
    checkPass(pass);
    const r = c.res;
    const N = 120n * 7n ** BigInt(r) + 2n, e0 = N - 2n, e1 = N - 1n, tt = swapTargets(pass, r);
    const a2 = swapPair(e1, e0, tt[0]);
    let v = unrank(swapPair(swapPair(rank(regularise(c), r), a2, tt[1]), e0, tt[0]), r);
    if (v.ex === undefined) {
      const t = unpermute(shuffleFn, H3_TAG, [120].concat(v.digits.map(() => 7)), [v.vb].concat(v.digits), pass);
      v = { vb: t[0], digits: t.slice(1) };
    }
    return h3Write(deregularise(v, r));
  }

  const api = {
    passUsable,
    encode(scheme, code, pass, shuffleFn) {
      if (scheme === 'h3') return h3Encode(code, pass, shuffleFn);
      if (scheme === 'rhealpix') return rhealpixEncode(code, pass, shuffleFn);
      throw new Error('no passphrase format for ' + scheme);
    },
    decode(scheme, code, pass, shuffleFn) {
      if (scheme === 'h3') return h3Decode(code, pass, shuffleFn);
      if (scheme === 'rhealpix') return rhealpixDecode(code, pass, shuffleFn);
      throw new Error('no passphrase format for ' + scheme);
    },
    _h3: { read: h3Read, write: h3Write, swapTargets }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GisPass = api;
})(typeof window !== 'undefined' ? window : globalThis);
