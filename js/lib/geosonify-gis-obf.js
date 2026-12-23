/*
 * geosonify-gis-obf.js — obfuscation for the rHEALPix GIS card.
 *
 * FORMAT: rhealpix-obf-v1, specified in spec/RHEALPIX-OBF-V1.md, with an
 * independent oracle in spec/rhealpix-obf-v1-reference.js. STATUS: DRAFT
 * (23 Dec 2026). It becomes frozen when Greg approves it; from then on nothing
 * here may change, because a change does not error: it silently decodes every
 * obfuscated code ever made to a different, valid-looking cell.
 *
 * The construction is healpix-obf-v2's (spec/HEALPIX-OBF-V2.md §2), unchanged
 * except for the alphabet sizes and the chain tag:
 *   tokens = [face, d1 … dk]   sizes 6 (faces N O P Q R S), then 9 (digits 0–8)
 *   the FINAL token is unchanged;
 *   for i = n−2 down to 0, token i is replaced by its position in
 *     GPV1_ORDER(size_i, P, "rhealpix-obf-v1:" + comma-joined input tokens i+1 … n−1)
 *   P = "geosonify-public-obfuscation" (public: this is casual-observer
 *   obfuscation, not encryption; keyed privacy is the passphrase).
 * Decode runs back to front, recovering the later tokens first.
 *
 * Pipeline, as on every card: true code → passphrase (rhealpix-pass-v1, if
 * any) → obfuscation → displayed. Every obfuscated code is still a valid
 * rHEALPix identifier of the same resolution, so other software reads it as
 * a real (different) cell; links mark it with the j flag (?rhealpixj=), as
 * HEALPix's obf-v2 links do. Obfuscated codes cannot be truncated.
 *
 * shuffleFn(grid, pass, chain) -> { order } is card-renderer's frozen
 * grid-passphrase v1 shuffle (shuffleGridAndOrder), injected as gis-pass does.
 */
(function (global) {
  'use strict';

  const P = 'geosonify-public-obfuscation';
  const RHP_TAG = 'rhealpix-obf-v1';
  const FACES = 'NOPQRS';

  function rowGrid(n) { const r = new Array(n); for (let i = 0; i < n; i++) r[i] = i; return [r]; }
  const orderCache = new Map();
  function order(shuffleFn, N, chain) {
    const k = N + '\u0000' + chain;
    let o = orderCache.get(k);
    if (!o) {
      o = shuffleFn(rowGrid(N), P, chain).order;
      if (orderCache.size > 20000) orderCache.clear();
      orderCache.set(k, o);
    }
    return o;
  }

  function rhpTokens(code) {
    const m = /^([NOPQRSnopqrs])([0-8]*)$/.exec(String(code));
    if (!m) throw new Error('not an rHEALPix cell identifier');
    return ['NOPQRSnopqrs'.indexOf(m[1]) % 6].concat(Array.from(m[2], Number));
  }
  function rhpSize(i) { return i === 0 ? 6 : 9; }
  function rhpWrite(t) { return FACES[t[0]] + t.slice(1).join(''); }

  function rhealpixEncode(code, shuffleFn) {
    if (typeof shuffleFn !== 'function') throw new Error('rhealpix-obf-v1 needs the frozen shuffle');
    const inp = rhpTokens(code), out = inp.slice();
    for (let i = inp.length - 2; i >= 0; i--) {
      out[i] = order(shuffleFn, rhpSize(i), RHP_TAG + ':' + inp.slice(i + 1).join(',')).indexOf(inp[i]);
    }
    return rhpWrite(out);
  }
  function rhealpixDecode(code, shuffleFn) {
    if (typeof shuffleFn !== 'function') throw new Error('rhealpix-obf-v1 needs the frozen shuffle');
    const shown = rhpTokens(code), inp = shown.slice();
    for (let i = shown.length - 2; i >= 0; i--) {
      inp[i] = order(shuffleFn, rhpSize(i), RHP_TAG + ':' + inp.slice(i + 1).join(','))[shown[i]];
    }
    return rhpWrite(inp);
  }

  const api = {
    FORMAT: { rhealpix: RHP_TAG },
    capable(scheme) { return scheme === 'rhealpix'; },
    encode(scheme, code, shuffleFn) {
      if (scheme === 'rhealpix') return rhealpixEncode(code, shuffleFn);
      throw new Error('no obfuscation format for ' + scheme);
    },
    decode(scheme, code, shuffleFn) {
      if (scheme === 'rhealpix') return rhealpixDecode(code, shuffleFn);
      throw new Error('no obfuscation format for ' + scheme);
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GisObf = api;
})(typeof window !== 'undefined' ? window : globalThis);
