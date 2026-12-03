/*
  tests/gis-pass-harness.js — shared set-up for the gis-pass-v1 tests (not a test itself).

  Loads the browser module js/lib/geosonify-gis-pass.js the way the page does: with
  SHA3-512 from js-sha3 as a global, and with the app's own frozen grid-passphrase
  shuffle (shuffleGridAndOrder), lifted verbatim out of js/ui/card-renderer.js. So the
  tests exercise the code that actually runs in the browser, not a copy of it.

  Needs js-sha3 (npm install --no-save js-sha3@0.9.2, the version index.html loads).
*/
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');

const sha3 = require('js-sha3');
globalThis.sha3_512 = sha3.sha3_512;

// shuffleGridAndOrder and its prefix constant, exactly as card-renderer.js has them.
function appShuffle() {
  const src = fs.readFileSync(path.join(ROOT, 'js/ui/card-renderer.js'), 'utf8');
  const prefix = /const GRID_V1_PREFIX = '[^']*';/.exec(src);
  const start = src.indexOf('function shuffleGridAndOrder(');
  if (!prefix || start < 0) throw new Error('shuffleGridAndOrder not found in card-renderer.js');
  // The function ends at the first line that is exactly two spaces and a closing brace.
  const end = src.indexOf('\n  }\n', start);
  const body = src.slice(start, end + 4);
  const ctx = { sha3_512: sha3.sha3_512, TextEncoder };
  vm.createContext(ctx);
  vm.runInContext(prefix[0] + '\n' + body + '\nthis.shuffleGridAndOrder = shuffleGridAndOrder;', ctx);
  return ctx.shuffleGridAndOrder;
}

const shuffleFn = appShuffle();
const GisPass = require(path.join(ROOT, 'js/lib/geosonify-gis-pass.js'));
const Ref = require(path.join(ROOT, 'spec/gis-pass-v1-reference.js'));
const vectors = require(path.join(ROOT, 'spec/gis-pass-v1-vectors.json'));
const h3 = require(path.join(ROOT, 'js/lib/vendor/h3-js-4.5.0.umd.js'));

const app = {
  encode: (scheme, code, pass) => GisPass.encode(scheme, code, pass, shuffleFn),
  decode: (scheme, code, pass) => GisPass.decode(scheme, code, pass, shuffleFn),
  passUsable: GisPass.passUsable,
  swapTargets: GisPass._h3.swapTargets
};

// Small deterministic PRNG (mulberry32) so every run tests the same cases.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function counter() {
  let pass = 0, fail = 0;
  return {
    ok(cond, msg) { if (cond) pass++; else { fail++; if (fail <= 25) console.log('FAIL ' + msg); } },
    finish(label) {
      console.log(`${label}: ${pass} passed, ${fail} failed`);
      process.exit(fail ? 1 : 0);
    }
  };
}

module.exports = { ROOT, app, shuffleFn, Ref, vectors, h3, rng, counter };
