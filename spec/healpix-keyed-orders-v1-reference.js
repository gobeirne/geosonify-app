#!/usr/bin/env node
/*
  healpix-keyed-orders-v1-reference.js — oracle for spec/FROZEN-HEALPIX-KEYED-ORDERS-V1.md
  (frozen 12 December 2026). Passphrase and obfuscated HEALPix codes at orders
  74–999 use the frozen derivations unchanged, continued to every level:
  healpix-pass-v1 (spec/healpix-pass-v1-reference.js) and healpix-obf-v2
  (spec/healpix-obf-v2-reference.js), and the healpix-pass-v1 obfuscation for
  decoding legacy codes. This file loads only those two oracles; it adds no
  derivation of its own. Run:  node spec/healpix-keyed-orders-v1-reference.js --selftest
*/
'use strict';
const crypto = require('crypto');
const HP1 = require('./healpix-pass-v1-reference.js');
const O2 = require('./healpix-obf-v2-reference.js');

// The true paths behind the vectors: face then digits from SHA-256('<seed>:<i>')
// bytes, read in order (face = first byte mod 12, digit = byte & 3).
function pathOf(seed, k) {
  const bytes = []; let i = 0;
  while (bytes.length < k + 1) {
    for (const b of crypto.createHash('sha256').update(seed + ':' + (i++)).digest()) {
      bytes.push(b); if (bytes.length >= k + 1) break;
    }
  }
  return { f: bytes[0] % 12, digits: bytes.slice(1).map(b => b & 3) };
}
function encode(mode, scheme, f, digits, pass) {
  return mode === 'pass' ? HP1.encodeFromPath(scheme, f, digits, { pass, shuffleFn: HP1.shuffleFn })
                         : O2.hpEncode(scheme, f, digits, pass);
}
function decode(mode, scheme, code, order, pass) {
  return mode === 'pass' ? HP1.decodeToPath(scheme, code, order, { pass, shuffleFn: HP1.shuffleFn })
                         : O2.hpDecode(scheme, code, order, pass);
}
const seedOf = (mode, k) => 'keyed-orders-v1:' + mode + ':' + k;
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

// mode: 'pass' = healpix-pass-v1 passphrase; 'obf2' = healpix-obf-v2;
// 'pass+obf2' = both, in the frozen pipeline order (permute, then obfuscate).
const VECTORS = [
  { mode: 'pass', scheme: 'hp64', order: 100, pass: 'Back Bay', length: 35, sha256: '16df8de88d2ff77ae0347f81e9be859dddef97b20afb822d0abbc37bb333f57f', code: '9UxSLiCkjMb0xn-RByTKVe5cTfLpJRwFc1Q' },
  { mode: 'obf2', scheme: 'hpquad', order: 100, pass: null, length: 103, sha256: 'acdc800152f0e85419aa5dc6ab7bc26fee31ad2262aaccf69db839f9e85a0f9f', code: 'f8.2130210030233213112110033033100331212131230002103130223111302102121130001312303232201003023212330320' },
  { mode: 'pass+obf2', scheme: 'hphex', order: 137, pass: 'kia ora', length: 70, sha256: '56242a7a410ff3bb6d141c0b53948b814bc14b4539fc8f9e600e3d4c4f58c137', code: 'ACA49B105F6FE27C7C09D0C26D52F6B66252C44D33C0564A5CCEF2D8F508170E8410A8' },
  { mode: 'pass', scheme: 'hphex', order: 999, pass: 'Back Bay', length: 501, sha256: '06638bc21a9bca99172910f5b9d797ef155cde118cdddeb88646b91da72fcdb6' },
  { mode: 'obf2', scheme: 'hp64', order: 999, pass: null, length: 334, sha256: 'e47a6b0138dd6e4d71c238695a3cefb5d5a4291349e8c0711df20382888611de' },
  { mode: 'pass+obf2', scheme: 'hp64', order: 999, pass: 'kia ora', length: 334, sha256: '0c329ef7a0df902c3662464660b0cbf8a1b3480d61b64658978dccf20842b60f' },
];
// Legacy obfuscation (healpix-pass-v1 §5.3), decode only, at order 120.
const OBF1 = { order: 120,
  code:  'f3.130202031101332303013101102120122013000011213033213210013102201120320030111223203031102330113330021210210310231201223300',
  truth: 'f3.011230130311213331112311023112221223321003312203130202112312122112023200032211302201023322212100302202313120112233322110' };

function selfTest() {
  let bad = 0;
  const fail = m => { bad++; console.log('FAIL ' + m); };
  for (const v of VECTORS) {
    const t = pathOf(seedOf(v.mode, v.order), v.order);
    const code = encode(v.mode, v.scheme, t.f, t.digits, v.pass);
    const tag = v.mode + ' ' + v.scheme + ' order ' + v.order;
    if (code.length !== v.length || sha256(code) !== v.sha256 || (v.code && code !== v.code)) fail(tag + ' code');
    const back = decode(v.mode, v.scheme, code, v.order, v.pass);
    if (back.f !== t.f || back.digits.join('') !== t.digits.join('')) fail(tag + ' decode');
    // The levels above order 73 are the same derivation continued: the order-73
    // prefix of a passphrase code is the order-73 passphrase code.
    if (v.mode === 'pass') {
      const short = encode(v.mode, 'hpquad', t.f, t.digits.slice(0, 73), v.pass);
      const long = encode(v.mode, 'hpquad', t.f, t.digits, v.pass);
      if (!long.startsWith(short)) fail(tag + ' prefix');
    }
  }
  const d = HP1.deserQuad(OBF1.code), o = HP1.obfuscatePath(d.f, d.digits, 'decode');
  if (HP1.serQuad(o.f, o.digits) !== OBF1.truth) fail('obf v1 decode at order 120');
  console.log(bad ? 'self-test: FAIL (' + bad + ')' : 'self-test: PASS (' + VECTORS.length + ' vectors to order 999, legacy obfuscation at 120)');
  return !bad;
}

module.exports = { pathOf, seedOf, encode, decode, VECTORS, OBF1 };
if (require.main === module) process.exit(selfTest() ? 0 : 1);
