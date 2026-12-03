#!/usr/bin/env node
/*
 * gis-pass-v1-reference.js
 *
 * FROZEN reference implementation (DRAFT until Greg approves the spec) of the
 * passphrase layer for two GIS grids:
 *
 *   rhealpix-pass-v1  — OGC rHEALPix cell identifiers (N/O/P/Q/R/S + digits 0–8)
 *   h3-pass-v1        — H3 cell indexes (15-hex-digit form)
 *
 * Specification: spec/FROZEN-GIS-PASS-V1.md. This file is the executable oracle:
 * a clean-room implementation in any language must reproduce its vectors.
 *
 * Design stance (as healpix-pass-v1): no new cryptography. Every keyed choice
 * comes from the frozen grid-passphrase v1 shuffle (SHA3-512, NFC passphrase;
 * spec/grid-passphrase-v1-reference.js), run on one-row grids and chained on
 * the TRUE tokens chosen so far. The two swap targets of h3-pass-v1 come from a
 * separate SHA3-512 draw, specified byte for byte below.
 *
 * Dependency-free apart from Node's crypto (SHA3-512) and BigInt.
 * Run `node spec/gis-pass-v1-reference.js --selftest`.
 *
 * THE DERIVATION IS IMMUTABLE ONCE SHIPPED. A wrong derivation does not error:
 * it silently decodes to a different, valid-looking cell.
 */
'use strict';
const crypto = require('crypto');
const { gridPassphraseOrderV1 } = require('./grid-passphrase-v1-reference.js');

// ---- shared ------------------------------------------------------------------
// Passphrase validity (section 1): a string of Unicode scalar values with no code
// point unassigned in this implementation's Unicode version (General_Category Cn,
// which includes noncharacters) and no surrogate code point (Cs, i.e. an unpaired
// UTF-16 surrogate). Rejected, never repaired: an implementation whose Unicode
// database predates a character must refuse it rather than normalise it
// differently (Unicode's Normalization Process for Stabilized Strings).
function checkPass(pass) {
  if (typeof pass !== 'string') throw new Error('passphrase must be a string');
  if (/[\p{Cs}\p{Cn}]/u.test(pass)) throw new Error('passphrase contains an unassigned or surrogate code point');
  return pass;
}
const cache = new Map();
// order[p] = true token now at displayed position p (grid-passphrase v1 convention).
function order(N, pass, chain) {
  const k = N + '\u0000' + pass + '\u0000' + chain;
  let o = cache.get(k);
  if (!o) { o = gridPassphraseOrderV1(N, pass, chain); cache.set(k, o); if (cache.size > 2e6) cache.clear(); }
  return o;
}
// Keyed permutation of a token sequence. sizes[i] = alphabet size of token i.
// The chain for token i is TAG + ':' + the TRUE tokens 0..i-1 in decimal, joined by ','.
function permuteTokens(TAG, sizes, tokens, pass) {
  if (!pass) return tokens.slice();
  const out = [], trueSoFar = [];
  for (let i = 0; i < tokens.length; i++) {
    const o = order(sizes[i], pass, TAG + ':' + trueSoFar.join(','));
    out.push(o.indexOf(tokens[i]));        // displayed position of the true token
    trueSoFar.push(tokens[i]);
  }
  return out;
}
function unpermuteTokens(TAG, sizes, shown, pass) {
  if (!pass) return shown.slice();
  const trueSoFar = [];
  for (let i = 0; i < shown.length; i++) {
    const o = order(sizes[i], pass, TAG + ':' + trueSoFar.join(','));
    trueSoFar.push(o[shown[i]]);           // true token at that displayed position
  }
  return trueSoFar;
}

// ---- rhealpix-pass-v1 --------------------------------------------------------
const RHP_TAG = 'rhealpix-pass-v1';
const RHP_FACES = 'NOPQRS';
// Strict: one ASCII letter N O P Q R S (either case), then ASCII digits 0-8.
// No trimming and no Unicode case mapping (the app tidies pasted text first).
function rhpParse(code) {
  const m = /^([NOPQRSnopqrs])([0-8]*)$/.exec(String(code));
  if (!m) throw new Error('not an rHEALPix cell: ' + code);
  return ['NOPQRSnopqrs'.indexOf(m[1]) % 6].concat([...m[2]].map(Number));
}
function rhpFormat(t) { return RHP_FACES[t[0]] + t.slice(1).join(''); }
function rhpSizes(n) { const s = [6]; for (let i = 1; i < n; i++) s.push(9); return s; }
function rhpEncode(code, pass) { checkPass(pass); const t = rhpParse(code); return rhpFormat(permuteTokens(RHP_TAG, rhpSizes(t.length), t, pass)); }
function rhpDecode(code, pass) { checkPass(pass); const t = rhpParse(code); return rhpFormat(unpermuteTokens(RHP_TAG, rhpSizes(t.length), t, pass)); }

// ---- h3-pass-v1 --------------------------------------------------------------
const H3_TAG = 'h3-pass-v1';
// The 12 pentagon base cells (H3 v4), ascending.
const PENTAGONS = [4, 14, 24, 38, 49, 58, 63, 72, 83, 97, 107, 117];
// Two donor groups. Donor's first non-zero digit j (2..6) moves to RECIPIENT[j-2].
const GROUPS = [
  { donor: 4,  recipients: [14, 24, 38, 49, 58] },
  { donor: 63, recipients: [72, 83, 97, 107, 117] }
];
const DONORS = GROUPS.map(g => g.donor);
// The 120 regular virtual base cells: every base cell except the two donors, ascending.
const REGULAR = []; for (let b = 0; b < 122; b++) if (!DONORS.includes(b)) REGULAR.push(b);
const VBASE = new Map(REGULAR.map((b, i) => [b, i]));

// H3 index <-> { res, base, digits } (mode 1 = cell; unused digits are 7).
function h3Parse(hex) {
  // Strict: exactly 15 or 16 ASCII hexadecimal characters, either case; no trimming.
  if (!/^[0-9A-Fa-f]{15,16}$/.test(String(hex))) throw new Error('not an H3 index: ' + hex);
  const v = BigInt('0x' + String(hex));
  if (((v >> 59n) & 15n) !== 1n || (v >> 63n) !== 0n || ((v >> 56n) & 7n) !== 0n) throw new Error('not an H3 cell index: ' + hex);
  const res = Number((v >> 52n) & 15n), base = Number((v >> 45n) & 127n), digits = [];
  if (base > 121) throw new Error('bad base cell');
  for (let r = 1; r <= 15; r++) {
    const d = Number((v >> BigInt((15 - r) * 3)) & 7n);
    if (r <= res) { if (d > 6) throw new Error('bad digit'); digits.push(d); }
    else if (d !== 7) throw new Error('bad unused digit');
  }
  if (PENTAGONS.includes(base)) { const f = digits.find(d => d !== 0); if (f === 1) throw new Error('deleted pentagon branch'); }
  return { res, base, digits };
}
function h3Format(c) {
  let v = (1n << 59n) | (BigInt(c.res) << 52n) | (BigInt(c.base) << 45n);
  for (let r = 1; r <= 15; r++) v |= BigInt(r <= c.res ? c.digits[r - 1] : 7) << BigInt((15 - r) * 3);
  return v.toString(16).padStart(15, '0');
}

// Q: a real H3 cell -> a virtual cell: { ex: 0|1 } (exceptional lineage of donor group 0|1)
// or { vb: 0..119, digits } (one of 120 regular seven-child trees).
function Q(c) {
  const gi = DONORS.indexOf(c.base);
  if (gi >= 0) {
    const k = c.digits.findIndex(d => d !== 0);
    if (k < 0) return { ex: gi };                          // donor's all-zero lineage
    const j = c.digits[k];                                 // 2..6 (1 is the deleted branch)
    const digits = c.digits.slice(); digits[k] = 1;
    return { vb: VBASE.get(GROUPS[gi].recipients[j - 2]), digits };
  }
  return { vb: VBASE.get(c.base), digits: c.digits.slice() };
}
function Qinv(v, res) {
  if (v.ex !== undefined) return { res, base: DONORS[v.ex], digits: new Array(res).fill(0) };
  const base = REGULAR[v.vb];
  for (const g of GROUPS) {
    const ri = g.recipients.indexOf(base);
    if (ri >= 0) {
      const k = v.digits.findIndex(d => d !== 0);
      if (k >= 0 && v.digits[k] === 1) {                   // the filled-in branch: back to the donor
        const digits = v.digits.slice(); digits[k] = ri + 2;
        return { res, base: g.donor, digits };
      }
    }
  }
  return { res, base, digits: v.digits.slice() };
}
// Virtual integer ranking at resolution r: regular cells 0 .. 120·7^r − 1, then E0, E1.
function rank(v, r) {
  const P = 7n ** BigInt(r);
  if (v.ex !== undefined) return 120n * P + BigInt(v.ex);
  let x = BigInt(v.vb);
  for (const d of v.digits) x = x * 7n + BigInt(d);
  return x;
}
function unrank(x, r) {
  const P = 7n ** BigInt(r);
  if (x >= 120n * P) return { ex: Number(x - 120n * P) };
  const digits = new Array(r);
  for (let i = r - 1; i >= 0; i--) { digits[i] = Number(x % 7n); x /= 7n; }
  return { vb: Number(x), digits };
}
// S: the keyed regular-tree shuffle (1×120 base, then chained 1×7 per digit).
function S(v, pass) {
  if (v.ex !== undefined) return v;
  const t = permuteTokens(H3_TAG, [120].concat(v.digits.map(() => 7)), [v.vb].concat(v.digits), pass);
  return { vb: t[0], digits: t.slice(1) };
}
function Sinv(v, pass) {
  if (v.ex !== undefined) return v;
  const t = unpermuteTokens(H3_TAG, [120].concat(v.digits.map(() => 7)), [v.vb].concat(v.digits), pass);
  return { vb: t[0], digits: t.slice(1) };
}
// Swap targets t0 != t1, uniform on [0, N_r), N_r = 120·7^r + 2.
// Draw i = 0, 1, 2, ...: D = SHA3-512( UTF-8("geosonify-h3-pass-v1-swap|" + NFC(pass) + "|res:" + r + "|draw:" + i) ).
// u = first 8 bytes of D as an unsigned big-endian 64-bit integer. Accept u if
// u < floor(2^64 / N_r) · N_r, giving the value u mod N_r; skip a value equal to t0.
const SWAP_PREFIX = 'geosonify-h3-pass-v1-swap|';
const swapCache = new Map();
// Returns [t0, t1]; swapDraws() also returns every raw draw u, for the vectors.
function swapDraws(pass, r) {
  checkPass(pass);
  const N = 120n * 7n ** BigInt(r) + 2n, lim = ((1n << 64n) / N) * N, out = [], draws = [];
  for (let i = 0; out.length < 2; i++) {
    const D = crypto.createHash('sha3-512').update(Buffer.from(SWAP_PREFIX + pass.normalize('NFC') + '|res:' + r + '|draw:' + i, 'utf8')).digest();
    const u = D.readBigUInt64BE(0);
    draws.push(u);
    if (u >= lim) continue;
    const t = u % N;
    if (out.length === 1 && t === out[0]) continue;
    out.push(t);
  }
  return { targets: out, draws };
}
function swapTargets(pass, r) {
  const key = pass + '\u0000' + r;
  if (!swapCache.has(key)) swapCache.set(key, swapDraws(pass, r).targets);
  return swapCache.get(key);
}
// T = tau2 ∘ tau1 on ranks: tau1 swaps E0's rank with t0; tau2 swaps tau1(E1's rank) with t1.
// So T(E0) = t0 and T(E1) = t1. Each tau is its own inverse; T^-1 = tau1 ∘ tau2.
function swapPair(x, a, b) { return x === a ? b : (x === b ? a : x); }
function Tfwd(x, pass, r) {
  if (!pass) return x;
  const N = 120n * 7n ** BigInt(r) + 2n, e0 = N - 2n, e1 = N - 1n, [t0, t1] = swapTargets(pass, r);
  const a2 = swapPair(e1, e0, t0);
  return swapPair(swapPair(x, e0, t0), a2, t1);
}
function Tinv(y, pass, r) {
  if (!pass) return y;
  const N = 120n * 7n ** BigInt(r) + 2n, e0 = N - 2n, e1 = N - 1n, [t0, t1] = swapTargets(pass, r);
  const a2 = swapPair(e1, e0, t0);
  return swapPair(swapPair(y, a2, t1), e0, t0);
}
// F = Q^-1 ∘ T ∘ S ∘ Q, and its inverse.
function h3Encode(hex, pass) {
  checkPass(pass);
  const c = h3Parse(hex);
  if (!pass) return h3Format(c);
  const r = c.res, v = S(Q(c), pass);
  return h3Format(Qinv(unrank(Tfwd(rank(v, r), pass, r), r), r));
}
function h3Decode(hex, pass) {
  checkPass(pass);
  const c = h3Parse(hex);
  if (!pass) return h3Format(c);
  const r = c.res, v = unrank(Tinv(rank(Q(c), r), pass, r), r);
  return h3Format(Qinv(Sinv(v, pass), r));
}

// ---- frozen vectors (spec/gis-pass-v1-vectors.json) ---------------------------
const VECTORS = require('fs').existsSync(__dirname + '/gis-pass-v1-vectors.json')
  ? require('./gis-pass-v1-vectors.json') : null;

function selfTest() {
  if (!VECTORS) { console.log('no vectors file'); return false; }
  let ok = true;
  for (const v of VECTORS.rhealpix) {
    const e = rhpEncode(v.cell, v.pass), d = rhpDecode(v.keyed, v.pass);
    if (e !== v.keyed || d !== v.cell) { ok = false; console.log('FAIL rhealpix', v, e, d); }
  }
  for (const v of VECTORS.h3) {
    const e = h3Encode(v.cell, v.pass), d = h3Decode(v.keyed, v.pass);
    if (e !== v.keyed || d !== v.cell) { ok = false; console.log('FAIL h3', v, e, d); }
  }
  for (const p of VECTORS.swaps) {
    const d = swapDraws(p.pass, p.res);
    if (d.targets.map(String).join(',') !== p.targets.join(',') || (p.draws && d.draws.map(String).join(',') !== p.draws.join(','))) { ok = false; console.log('FAIL swaps', p, d); }
  }
  // Whole resolution-0 maps under the awkward swap passphrases, both directions.
  for (const m of VECTORS.res0Maps || []) m.keyed.forEach((k, b) => {
    const cell = h3Format({ res: 0, base: b, digits: [] });
    if (h3Encode(cell, m.pass) !== k || h3Decode(k, m.pass) !== cell) { ok = false; console.log('FAIL res0Map', m.pass, b); }
  });
  // Two broken links that cancel.
  const parentOf = (hex, r) => { const c = h3Parse(hex); return h3Format({ res: r, base: c.base, digits: c.digits.slice(0, r) }); };
  for (const t of VECTORS.truncationCancel || []) {
    if (h3Encode(t.cell, t.pass) !== t.keyed || h3Encode(parentOf(t.cell, 1), t.pass) !== t.keyedRes1OfTrueParent ||
        h3Encode(parentOf(t.cell, 0), t.pass) !== t.keyedRes0OfTrueAncestor || parentOf(t.keyed, 1) !== t.nativeRes1ParentOfKeyed ||
        parentOf(t.keyed, 0) !== t.nativeRes0AncestorOfKeyed || t.nativeRes1ParentOfKeyed === t.keyedRes1OfTrueParent ||
        t.nativeRes0AncestorOfKeyed !== t.keyedRes0OfTrueAncestor) { ok = false; console.log('FAIL truncationCancel', t); }
  }
  // Inputs that must be rejected.
  const rejects = f => { try { f(); return false; } catch (e) { return true; } };
  if (VECTORS.invalid) {
    for (const [x, why] of VECTORS.invalid.h3) if (!rejects(() => h3Encode(x, 'Back Bay'))) { ok = false; console.log('FAIL accepted H3', why); }
    for (const [x, why] of VECTORS.invalid.rhealpix) if (!rejects(() => rhpEncode(x, 'Back Bay'))) { ok = false; console.log('FAIL accepted rHEALPix', why); }
    for (const [x, why] of VECTORS.invalid.passphrases) if (!rejects(() => h3Encode('8cda94b41cd99ff', x)) || !rejects(() => rhpEncode('S3', x))) { ok = false; console.log('FAIL accepted passphrase', why); }
  }
  // A broken parent link: the keyed parent differs, and decode -> truncate -> encode gives it.
  for (const b of VECTORS.brokenParent || []) {
    const r = h3Parse(b.cell).res, dec = h3Parse(h3Decode(b.keyed, b.pass));
    const parent = h3Format({ res: r - 1, base: dec.base, digits: dec.digits.slice(0, r - 1) });
    const kp = h3Parse(b.keyed), nativeParent = h3Format({ res: r - 1, base: kp.base, digits: kp.digits.slice(0, r - 1) });
    if (h3Encode(b.cell, b.pass) !== b.keyed || nativeParent !== b.nativeParentOfKeyed ||
        h3Encode(parent, b.pass) !== b.keyedOfTrueParent || b.keyedOfTrueParent !== b.decodeTruncateEncode ||
        nativeParent === b.keyedOfTrueParent) { ok = false; console.log('FAIL brokenParent', b); }
  }
  console.log(ok ? `gis-pass-v1 selftest OK (${VECTORS.rhealpix.length} rHEALPix, ${VECTORS.h3.length} H3, ${VECTORS.swaps.length} swap, ${(VECTORS.brokenParent || []).length} broken-parent, ${(VECTORS.res0Maps || []).length} resolution-0 maps, ${(VECTORS.truncationCancel || []).length} cancelling-link, ${VECTORS.invalid ? VECTORS.invalid.h3.length + VECTORS.invalid.rhealpix.length + VECTORS.invalid.passphrases.length : 0} rejection vectors)` : 'gis-pass-v1 selftest FAILED');
  return ok;
}

module.exports = {
  rhpEncode, rhpDecode, h3Encode, h3Decode, h3Parse, h3Format, rhpParse, checkPass,
  Q, Qinv, S, Sinv, rank, unrank, Tfwd, Tinv, swapTargets, swapDraws,
  PENTAGONS, GROUPS, REGULAR, RHP_TAG, H3_TAG, SWAP_PREFIX
};
if (require.main === module && process.argv.includes('--selftest')) process.exit(selfTest() ? 0 : 1);
