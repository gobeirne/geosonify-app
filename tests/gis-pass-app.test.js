#!/usr/bin/env node
/*
  tests/gis-pass-app.test.js — the app's H3 and rHEALPix passphrase code against the
  frozen gis-pass-v1 vectors (spec/gis-pass-v1-vectors.json).

  Tier 1 of three: the browser module (js/lib/geosonify-gis-pass.js), driven by the
  app's own shuffleGridAndOrder, must reproduce every frozen vector, every swap draw,
  every resolution-0 map and every rejection. Tier 2 is gis-pass-crosslang.test.js,
  tier 3 gis-pass-exhaustive.test.js.
*/
'use strict';
const { app, vectors: V, counter } = require('./gis-pass-harness.js');
const t = counter();
const rejects = fn => { try { fn(); return false; } catch (e) { return true; } };

for (const v of V.rhealpix) {
  t.ok(app.encode('rhealpix', v.cell, v.pass) === v.keyed, `rHEALPix encode ${v.cell} ${JSON.stringify(v.pass)}`);
  t.ok(app.decode('rhealpix', v.keyed, v.pass) === v.cell.toUpperCase(), `rHEALPix decode ${v.keyed} ${JSON.stringify(v.pass)}`);
}
for (const v of V.h3) {
  t.ok(app.encode('h3', v.cell, v.pass) === v.keyed, `H3 encode ${v.what} ${v.cell} ${JSON.stringify(v.pass)}`);
  t.ok(app.decode('h3', v.keyed, v.pass) === v.cell.toLowerCase(), `H3 decode ${v.what} ${v.keyed} ${JSON.stringify(v.pass)}`);
}
for (const v of V.swaps) {
  const got = app.swapTargets(v.pass, v.res).map(String);
  t.ok(JSON.stringify(got) === JSON.stringify(v.targets), `swap targets ${JSON.stringify(v.pass)} res ${v.res}: ${got} vs ${v.targets}`);
}
for (const v of V.brokenParent || []) t.ok(app.encode('h3', v.cell, v.pass) === v.keyed, 'broken-parent vector ' + v.cell);
for (const v of V.truncationCancel || []) t.ok(app.encode('h3', v.cell, v.pass) === v.keyed, 'cancelling-link vector ' + v.cell);
for (const m of V.res0Maps || []) {
  const base = Array.from({ length: 122 }, (_, b) => (0x8001fffffffffffn | (BigInt(b) << 45n)).toString(16));
  const got = base.map(c => app.encode('h3', c, m.pass));
  t.ok(JSON.stringify(got) === JSON.stringify(m.keyed), 'resolution-0 map ' + m.pass);
}
for (const [x, why] of V.invalid.h3) t.ok(rejects(() => app.encode('h3', x, 'Back Bay')) && rejects(() => app.decode('h3', x, 'Back Bay')), 'accepted bad H3: ' + why);
for (const [x, why] of V.invalid.rhealpix) t.ok(rejects(() => app.encode('rhealpix', x, 'Back Bay')) && rejects(() => app.decode('rhealpix', x, 'Back Bay')), 'accepted bad rHEALPix: ' + why);
for (const [x, why] of V.invalid.passphrases) {
  t.ok(!app.passUsable(x), 'passUsable said yes: ' + why);
  t.ok(rejects(() => app.encode('h3', '8cda94b41cd99ff', x)) && rejects(() => app.encode('rhealpix', 'S3', x)), 'accepted bad passphrase: ' + why);
}
// Empty passphrase is the public code, unchanged.
t.ok(app.encode('h3', '8cda94b41cd99ff', '') === '8cda94b41cd99ff' && app.encode('rhealpix', 'S366', '') === 'S366', 'empty passphrase is the identity');
// NFC: precomposed and combining macron are the same passphrase.
t.ok(app.encode('h3', '8cda94b41cd99ff', 'Māori') === app.encode('h3', '8cda94b41cd99ff', 'Māori'), 'NFC (H3)');
t.ok(app.encode('rhealpix', 'S36610843', 'Māori') === app.encode('rhealpix', 'S36610843', 'Māori'), 'NFC (rHEALPix)');

t.finish('gis-pass-v1 app module');
