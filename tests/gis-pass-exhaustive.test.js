#!/usr/bin/env node
/*
  tests/gis-pass-exhaustive.test.js — every cell, not a sample (tier 3 of three).

  For every H3 cell at resolutions 0..MAXRES (2 + 120·7^r cells each) and every
  rHEALPix cell at resolutions 0..MAXRES (6·9^r each), under two passphrases (one with
  a combining macron), using the app module js/lib/geosonify-gis-pass.js:
    - the keyed code is a valid cell at the same resolution (H3 validity per h3-js,
      the vendored copy the app loads),
    - keying is one-to-one (no two cells share a keyed code) and decoding undoes it,
    - H3: at most 38 cells per resolution have a keyed parent that is not the keyed
      code of their true parent (the spec's bound), and the regularisation Q is a
      bijection onto the 120·7^r + 2 virtual cells,
    - rHEALPix: keying keeps prefixes (the keyed parent is the keyed code's prefix).
  MAXRES defaults to 4 (about 670,000 H3 and 89,000 rHEALPix codings, some 15 seconds);
  set GIS_PASS_MAXRES to change it.
*/
'use strict';
const { app, Ref, h3, counter } = require('./gis-pass-harness.js');
const t = counter();
const MAXRES = +(process.env.GIS_PASS_MAXRES || 4);
const PASSES = ['correct horse battery staple', 'Māori ki Waitāha'];

const cellsAt = r => h3.getRes0Cells().flatMap(b => h3.cellToChildren(b, r));

for (let r = 0; r <= MAXRES; r++) {
  const cells = cellsAt(r);
  t.ok(cells.length === 2 + 120 * 7 ** r, 'H3 cell count at ' + r);
  const seen = new Set();
  let bad = 0;
  for (const c of cells) {
    const x = Ref.rank(Ref.Q(Ref.h3Parse(c)), r);
    seen.add(String(x));
    if (Ref.h3Format(Ref.Qinv(Ref.unrank(x, r), r)) !== c) bad++;
  }
  t.ok(seen.size === cells.length && bad === 0, `Q bijective at res ${r} (${seen.size} ranks, ${bad} bad round trips)`);
}

for (const pass of PASSES) {
  let prev = null;
  for (let r = 0; r <= MAXRES; r++) {
    const cells = cellsAt(r), map = new Map(), outs = new Set();
    let invalid = 0, back = 0, broken = 0;
    for (const c of cells) {
      const k = app.encode('h3', c, pass);
      map.set(c, k); outs.add(k);
      if (!h3.isValidCell(k) || h3.getResolution(k) !== r) invalid++;
      if (app.decode('h3', k, pass) === c) back++;
      if (r > 0 && h3.cellToParent(k, r - 1) !== prev.get(h3.cellToParent(c, r - 1))) broken++;
    }
    t.ok(invalid === 0 && back === cells.length && outs.size === cells.length && broken <= 38,
      `H3 ${JSON.stringify(pass)} res ${r}: ${outs.size}/${cells.length} distinct, ${invalid} invalid, ${back} decode back, ${broken} broken parent links`);
    console.log(`H3 ${JSON.stringify(pass).slice(0, 24)} res ${r}: ${cells.length} cells, ${broken} broken parent links (bound 38)`);
    prev = map;
  }
  let rc = ['N', 'O', 'P', 'Q', 'R', 'S'];
  for (let r = 0; r <= MAXRES; r++) {
    const outs = new Set(); let back = 0, prefix = 0;
    for (const c of rc) {
      const k = app.encode('rhealpix', c, pass); outs.add(k);
      if (app.decode('rhealpix', k, pass) === c) back++;
      if (r === 0 || app.encode('rhealpix', c.slice(0, -1), pass) === k.slice(0, -1)) prefix++;
    }
    t.ok(outs.size === rc.length && back === rc.length && prefix === rc.length,
      `rHEALPix ${JSON.stringify(pass)} res ${r}: ${outs.size}/${rc.length} distinct, ${back} decode back, ${prefix} keep prefix`);
    rc = rc.flatMap(c => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(d => c + d));
  }
}

t.finish(`gis-pass-v1 exhaustive to resolution ${MAXRES}`);
