#!/usr/bin/env node
/*
  healpix-bip39-long-v1-reference.js — oracle for spec/FROZEN-HEALPIX-BIP39-LONG-V1.md
  (frozen 12 December 2026): HEALPix BIP39 word codes of 9 to 182 words.
  Loads only spec/healpix-obf-v2-reference.js (whose word helpers implement
  HEALPIX-BIP39-V1-SPEC.md §2, §7 and HEALPIX-OBF-V2.md §3 for any word count)
  and the pinned word lists. Run:  node spec/healpix-bip39-long-v1-reference.js --selftest
*/
'use strict';
const path = require('path');
const crypto = require('crypto');
const O = require('./healpix-obf-v2-reference.js');
const WL = require(path.join(__dirname, '..', 'js', 'lib', 'bip39-official-wordlists.js'));

const P = 997, D = 120;                       // D = CRC32C("healpix-bip39-v1") mod 997, unchanged
// Checksum weights w_0 … w_181 (normative copy of the document's table).
// w_0 … w_7 are healpix-bip39-v1's own, unchanged.
const W = [
  1, 140, 819, 343, 884, 825, 620, 515, 213, 951, 720, 264, 353, 233, 967, 390,
  786, 417, 760, 959, 891, 122, 669, 171, 823, 958, 856, 811, 402, 27, 320, 385,
  896, 673, 48, 293, 628, 219, 21, 460, 591, 661, 850, 289, 750, 100, 659, 371,
  646, 167, 148, 133, 225, 861, 361, 126, 616, 5, 728, 568, 613, 319, 362, 6,
  231, 395, 276, 621, 99, 215, 953, 270, 623, 109, 330, 312, 263, 610, 64, 483,
  806, 579, 769, 416, 407, 8, 666, 175, 536, 111, 36, 801, 521, 253, 562, 945,
  29, 629, 271, 681, 214, 80, 302, 570, 765, 477, 882, 489, 292, 892, 803, 532,
  400, 560, 651, 688, 596, 102, 543, 49, 73, 297, 545, 370, 153, 913, 977, 159,
  711, 682, 592, 9, 741, 918, 510, 145, 589, 931, 414, 821, 329, 603, 278, 154,
  221, 69, 134, 758, 82, 938, 119, 718, 525, 366, 530, 398, 326, 307, 493, 972,
  299, 468, 150, 397, 962, 912, 420, 497, 317, 155, 817, 903, 475, 283, 942, 872,
  473, 13, 246, 593, 619, 866
];
const checksum = idx => String((D + 101 * idx.length + idx.reduce((s, x, i) => s + W[i] * x, 0)) % P).padStart(3, '0');
const english = idx => idx.map(i => WL.lists.english[i]).join('-') + '.' + checksum(idx);
const orderOf = n => (11 * n - 4) / 2;

// True paths: face and digits from SHA-256('<seed>:<i>') bytes (face = byte mod 12, digit = byte & 3).
function pathOf(seed, k) {
  const bytes = []; let i = 0;
  while (bytes.length < k + 1) {
    for (const b of crypto.createHash('sha256').update(seed + ':' + (i++)).digest()) { bytes.push(b); if (bytes.length >= k + 1) break; }
  }
  return { f: bytes[0] % 12, digits: bytes.slice(1).map(b => b & 3) };
}
function trueIndices(mode, n) {
  const t = pathOf('bip39-long-v1:' + mode + ':' + n, Math.ceil(orderOf(n)));
  return O.indicesFromPath(t.f, t.digits, n);
}
const PASS = 'correct horse battery staple';
function displayed(mode, tru) {
  let x = tru;
  if (mode.includes('pass')) x = O.passEncode(x, PASS);
  if (mode.includes('obf')) x = O.wObfEncode(x);
  return x;
}
function recovered(mode, disp) {
  let x = disp;
  if (mode.includes('obf')) x = O.wObfDecode(x);
  if (mode.includes('pass')) x = O.passDecode(x, PASS);
  return x;
}
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

// Two-position guarantee: with N words, every error in two positions whose
// index shifts are both within ±B (nonzero) is detected.
const TIERS = [[8, 15], [21, 12], [23, 10], [32, 8], [39, 7], [49, 6], [57, 5], [78, 4], [118, 3], [182, 2]];

const VECTORS = [
  { mode: 'plain', n: 9, sha256: 'a199517bb2e8c67428a8255ba875250f36376c3e57c59a3b67b1436df9e44015', code: 'profit-seek-proud-fiscal-grass-detail-lake-legend-pig.060' },
  { mode: 'plain', n: 21, sha256: '255b034f5d2d464f8665bd61af3c6d207d9c9682998e2da90ad38321c3bea48a', code: 'boy-quarter-hundred-drastic-output-board-potato-remember-fence-outside-injury-misery-labor-cruel-skate-item-talent-champion-winner-click-bonus.374' },
  { mode: 'plain', n: 49, sha256: 'f314d40a18eadac4d9ad6908d9152e1285ee7ac127e483b2e208d5afaf35099e' },
  { mode: 'plain', n: 100, sha256: 'e1245498bd0d6fb64357bbc410a27da9dde50a63c668487d47786498864918cd' },
  { mode: 'plain', n: 182, sha256: 'f9f417f20ce47056c0fb67547059b3cbcdf0069cd529c3a517124c9f56edd9b9' },
  { mode: 'pass', n: 21, sha256: '354b66507278059882143665531e48217318b50a8801fca929a5a714c8aeff31', code: 'label-toilet-setup-cloud-sentence-kingdom-kiwi-tomato-hub-among-spend-random-curve-harvest-tiny-pipe-fitness-wise-legend-cereal-unlock.099' },
  { mode: 'obf', n: 21, sha256: '977e968bf9441fb614ad554b61d0511abd5cf52ea228cfbe5891c2fb08aa7bb0', code: 'another-super-proof-wonder-clog-song-myself-relief-glare-occur-chase-twelve-hidden-tomato-usual-wink-pact-later-post-response-private.470' },
  { mode: 'pass', n: 182, sha256: 'f76983e322973e4e153e146ec32a0a00dd34b54b50cd911729d2ebf47f87a646' },
  { mode: 'pass+obf', n: 182, sha256: '0a0751b8a30453362b37f6e52ddc1a11c98c4d53562c64449bdeb235c8dadcde' },
];

function selfTest() {
  let bad = 0; const fail = m => { bad++; console.log('FAIL ' + m); };
  if (W.length !== 182) fail('182 weights');
  if (W.slice(0, 8).join(',') !== '1,140,819,343,884,825,620,515') fail('w_0..w_7 are v1\'s');
  if (new Set(W.map(w => w % P)).size !== 182 || W.some(w => w % P === 0)) fail('weights nonzero and distinct mod 997');
  const inv = a => { let r = 1, b = ((a % P) + P) % P, e = P - 2; while (e) { if (e & 1) r = r * b % P; b = b * b % P; e >>= 1; } return r; };
  for (const [n, B] of TIERS) {
    const S = new Set();
    for (let a = -B; a <= B; a++) for (let b = -B; b <= B; b++) if (a && b) S.add((((-a * inv(b)) % P) + P) % P);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (S.has(W[j] * inv(W[i]) % P)) { fail('tier ' + n + ' words, ±' + B + ' at ' + i + ',' + j); i = n; break; }
  }
  for (const v of VECTORS) {
    const tru = trueIndices(v.mode, v.n), disp = displayed(v.mode, tru), code = english(disp);
    const tag = v.mode + ' ' + v.n + ' words';
    if (code.split('.')[0].split('-').length !== v.n || sha256(code) !== v.sha256 || (v.code && code !== v.code)) fail(tag + ' code');
    if (recovered(v.mode, disp).join(',') !== tru.join(',')) fail(tag + ' decode');
    if (tru[0] >= 1536) fail(tag + ' first index');
  }
  console.log(bad ? 'self-test: FAIL (' + bad + ')' : 'self-test: PASS (182 weights, ' + TIERS.length + ' guarantee tiers, ' + VECTORS.length + ' vectors to 182 words)');
  return !bad;
}

module.exports = { W, checksum, english, orderOf, pathOf, trueIndices, displayed, recovered, TIERS, VECTORS, PASS };
if (require.main === module) process.exit(selfTest() ? 0 : 1);
