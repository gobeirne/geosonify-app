#!/usr/bin/env node
/*
  tests/gis-pass-crosslang.test.js — three implementations of gis-pass-v1 must agree.

  Tier 2 of three. Generates the same pseudo-random cases on every run (fixed seeds):
  H3 cells at every resolution 0-15 (weighted towards the pentagon bases, the two
  donor groups and all-zero lineages, where the format does its special work) and
  rHEALPix cells at resolutions 0-15, under a mix of passphrases (ASCII, macrons
  precomposed and combining, CJK, emoji, spaces and punctuation). Each case is encoded
  and decoded by
    the app module   js/lib/geosonify-gis-pass.js (with the app's own shuffle),
    the JS oracle    spec/gis-pass-v1-reference.js, and
    the Python oracle spec/gis-pass-v1-reference.py (python3, standard library only),
  and all three must give identical results, and decoding must undo encoding.
  Also runs the Python oracle's own --selftest against the frozen vectors.
*/
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const { ROOT, app, Ref, rng, counter } = require('./gis-pass-harness.js');
const t = counter();

const PASSES = [
  'Back Bay', 'correct horse battery staple', 'Māori ki Waitāha', 'Māori ki Waitāha',
  '北京市', 'kōrero 🌏', '  two  spaces  ', 'x', 'P@ss/w0rd|res:3|draw:1'
];
const PENT = [4, 14, 24, 38, 49, 58, 63, 72, 83, 97, 107, 117];

function h3Cell(rand) {
  for (;;) {
    const res = Math.floor(rand() * 16);
    const pick = rand();
    const base = pick < 0.35 ? PENT[Math.floor(rand() * 12)] : Math.floor(rand() * 122);
    const zeros = rand() < 0.25;        // all-zero lineage, or a long zero prefix
    const digits = [];
    for (let i = 0; i < res; i++) digits.push(zeros && rand() < 0.85 ? 0 : Math.floor(rand() * 7));
    if (PENT.includes(base) && digits.find(d => d !== 0) === 1) continue;   // deleted branch
    let v = (1n << 59n) | (BigInt(res) << 52n) | (BigInt(base) << 45n);
    for (let r = 1; r <= 15; r++) v |= BigInt(r <= res ? digits[r - 1] : 7) << BigInt((15 - r) * 3);
    return v.toString(16).padStart(15, '0');
  }
}
function rhpCell(rand) {
  const res = Math.floor(rand() * 16);
  let s = 'NOPQRS'[Math.floor(rand() * 6)];
  for (let i = 0; i < res; i++) s += Math.floor(rand() * 9);
  return s;
}

const N_CASES = +(process.env.GIS_PASS_CASES || 1500);
const rand = rng(20261204);
const cases = [];
for (let i = 0; i < N_CASES; i++) {
  const pass = PASSES[i % PASSES.length];
  cases.push({ scheme: 'h3', cell: h3Cell(rand), pass });
  cases.push({ scheme: 'rhealpix', cell: rhpCell(rand), pass });
}

// The app and the JS oracle.
const js = cases.map(c => {
  const enc = c.scheme === 'h3' ? Ref.h3Encode : Ref.rhpEncode;
  const dec = c.scheme === 'h3' ? Ref.h3Decode : Ref.rhpDecode;
  const keyed = enc(c.cell, c.pass);
  t.ok(app.encode(c.scheme, c.cell, c.pass) === keyed, `app vs JS oracle, encode ${c.scheme} ${c.cell} ${JSON.stringify(c.pass)}`);
  t.ok(app.decode(c.scheme, keyed, c.pass) === c.cell, `app decode ${c.scheme} ${keyed} ${JSON.stringify(c.pass)}`);
  t.ok(dec(keyed, c.pass) === c.cell, `JS oracle decode ${c.scheme} ${keyed}`);
  return keyed;
});

// The Python oracle, on the same cases in one process.
const py = String.raw`
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('gp', sys.argv[1])
gp = importlib.util.module_from_spec(spec); spec.loader.exec_module(gp)
out = []
for c in json.load(sys.stdin):
    f = gp.h3 if c['scheme'] == 'h3' else gp.rhealpix
    k = f(c['cell'], c['pass'])
    out.append([k, f(k, c['pass'], decode=True)])
json.dump(out, sys.stdout)
`;
const pyRef = path.join(ROOT, 'spec/gis-pass-v1-reference.py');
const self = spawnSync('python3', [pyRef, '--selftest'], { encoding: 'utf8' });
t.ok(self.status === 0, 'Python oracle selftest: ' + (self.stdout + self.stderr).trim().split('\n').pop());
const run = spawnSync('python3', ['-I', '-B', '-c', py, pyRef], { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 26 });
if (run.status !== 0) { t.ok(false, 'Python oracle did not run: ' + run.stderr); }
else {
  const res = JSON.parse(run.stdout);
  cases.forEach((c, i) => {
    t.ok(res[i][0] === js[i], `Python vs JS, encode ${c.scheme} ${c.cell} ${JSON.stringify(c.pass)}: ${res[i][0]} vs ${js[i]}`);
    t.ok(res[i][1] === c.cell, `Python decode ${c.scheme} ${res[i][0]}`);
  });
}

t.finish(`gis-pass-v1 cross-language (${cases.length} cases)`);
