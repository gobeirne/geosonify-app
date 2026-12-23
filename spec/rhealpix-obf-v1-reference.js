#!/usr/bin/env node
/**
 * rhealpix-obf-v1-reference.js — clean-room reference for rhealpix-obf-v1
 * (RHEALPIX-OBF-V1.md), written from that document only. It does NOT load
 * js/lib/geosonify-gis-obf.js; the only shared code is other FROZEN oracles
 * (the grid-passphrase v1 shuffle, and rhealpix-pass-v1 for the passphrase
 * layer that comes first).
 *
 * STATUS: DRAFT (23 December 2026). Frozen when approved; then never changed.
 *
 *   node spec/rhealpix-obf-v1-reference.js --selftest
 */
'use strict';
const { gridPassphraseOrderV1: GPV1 } = require('./grid-passphrase-v1-reference.js');
const GP = require('./gis-pass-v1-reference.js');          // frozen: rhealpix-pass-v1

const P = 'geosonify-public-obfuscation';
const TAG = 'rhealpix-obf-v1:';
const FACES = 'NOPQRS';

// §2 tokens: face (N…S = 0…5), then one digit 0–8 a resolution.
function parse(code) {
  const m = /^([NOPQRS])([0-8]*)$/.exec(code);
  if (!m) throw new Error('not an rHEALPix cell identifier: ' + code);
  return [FACES.indexOf(m[1]), ...Array.from(m[2], Number)];
}
function format(t) { return FACES[t[0]] + t.slice(1).join(''); }
const size = i => (i === 0 ? 6 : 9);

// §3 obfuscation: the last token is unchanged; each earlier token is replaced by
// its position in the order keyed by every later INPUT token.
function obfEncode(code) {
  const inp = parse(code), out = inp.slice();
  for (let i = inp.length - 2; i >= 0; i--) {
    const order = GPV1(size(i), P, TAG + inp.slice(i + 1).join(','));
    out[i] = order.indexOf(inp[i]);
  }
  return format(out);
}
function obfDecode(code) {
  const shown = parse(code), inp = shown.slice();
  for (let i = shown.length - 2; i >= 0; i--) {
    const order = GPV1(size(i), P, TAG + inp.slice(i + 1).join(','));
    inp[i] = order[shown[i]];
  }
  return format(inp);
}
// §4 pipeline: true code → passphrase (rhealpix-pass-v1) → obfuscation → shown.
function encode(code, pass) { return obfEncode(pass ? GP.rhpEncode(code, pass) : code); }
function decode(code, pass) { const c = obfDecode(code); return pass ? GP.rhpDecode(c, pass) : c; }

// §5 vectors.
const VECTORS = [
  // [true code, passphrase, shown code]
  ['S36610843', '', 'N67087653'],
  ['S36610843', 'Back Bay', 'R44461426'],
  ['S36610843075', '', 'P58585718825'],
  ['S36610843075', 'correct horse battery staple', 'S15211353544'],
  ['O14240727687182', '', 'Q61721517824132'],
  ['N5', '', 'O5'],
  ['R', '', 'R'],
  ['P888888888888888', '', 'Q243312517382378'],
];

function selfTest() {
  let ok = true;
  for (const v of VECTORS) {
    const [code, pass, want] = v;
    const shown = encode(code, pass);
    if (want !== null && shown !== want) { ok = false; console.log('FAIL encode', code, JSON.stringify(pass), shown, '!=', want); }
    if (decode(shown, pass) !== code) { ok = false; console.log('FAIL decode', shown, '->', decode(shown, pass), '!=', code); }
    if (shown.length !== code.length || shown[shown.length - 1] !== (pass ? GP.rhpEncode(code, pass) : code).slice(-1)) {
      ok = false; console.log('FAIL shape', code, shown);
    }
  }
  // Bijection at resolutions 1 and 2 (6·9 and 6·81 cells): every shown code once.
  for (const r of [1, 2]) {
    const seen = new Set(); let n = 0;
    const rec = (prefix, depth) => {
      if (depth === r) { const s = encode(prefix, ''); seen.add(s); n++; if (decode(s, '') !== prefix) ok = false; return; }
      for (let d = 0; d < 9; d++) rec(prefix + d, depth + 1);
    };
    for (const f of FACES) rec(f, 0);
    if (seen.size !== n) { ok = false; console.log('FAIL not a bijection at resolution', r); }
  }
  console.log(ok ? `rhealpix-obf-v1 selftest OK (${VECTORS.length} vectors, bijection at resolutions 1 and 2)` : 'rhealpix-obf-v1 selftest FAILED');
  return ok;
}

module.exports = { encode, decode, obfEncode, obfDecode, parse, format, VECTORS, P, TAG };
if (require.main === module && process.argv.includes('--selftest')) process.exit(selfTest() ? 0 : 1);
if (require.main === module && process.argv.includes('--print')) for (const [c, p] of VECTORS) console.log(c, JSON.stringify(p), encode(c, p));
