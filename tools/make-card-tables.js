#!/usr/bin/env node
/*
  tools/make-card-tables.js — the vocabulary tables of the app's cards, written
  out for the Python package (and the QGIS plugin, which bundles it).

    node tools/make-card-tables.js            writes cards.json in both places
    node tools/make-card-tables.js --check    fails if either differs

  Read from the files the app loads, so a table cannot drift and quietly move a
  place: tests/packages.test.js runs the check. The 45 x 45 word grids are the
  published lists with 23 words left out, so only what is left out is stored.
*/
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const OUT = ['packages/python/geosonify/src/geosonify/cards.json', 'packages/qgis/geosonify_links/vendor/geosonify/cards.json'];
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const ctx = { console: { log() {}, warn() {} } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(read('js/lib/geosonify-grids-data.js') + `
;var CARDS = { h: ['HexByte', hexByteArray], n: ['NATO', NATOArray], e: ['Emoji', emojiArray], m: ['Music', musicalArray] };
var WORDS = { bip: ['english', BIP39EnglishArray], bipes: ['spanish', BIP39SpanishArray], bipfr: ['french', BIP39FrenchArray],
  bipit: ['italian', BIP39ItalianArray], bippt: ['portuguese', BIP39PortugueseArray], bipcs: ['czech', BIP39CzechArray],
  bipja: ['japanese', BIP39JapaneseArray], bipko: ['korean', BIP39KoreanArray],
  bipzhs: ['chinese_simplified', BIP39ChineseSimplifiedArray], bipzht: ['chinese_traditional', BIP39ChineseTraditionalArray] };`, ctx);
vm.runInContext(read('js/lib/geosonify-scales-v1.js'), ctx);
const lists = require(path.join(ROOT, 'js/lib/bip39-official-wordlists.js')).lists;

const out = { grids: {}, words: {}, lists: {} };
const side = (k, g) => {
  if (!g || g.some(r => r.length !== g.length)) throw new Error(k + ' is not square');
  return g.length;
};
for (const [k, [name, g]] of Object.entries(ctx.CARDS)) out.grids[k] = { name, side: side(k, g), tokens: [].concat(...g) };
const params = ctx.GeoScales.paramMap();
for (const p of Object.keys(params).sort()) {
  const id = params[p].replace(/^scale_/, ''), g = ctx.GeoScales.gridFor(id);
  out.grids[p] = { name: ctx.GeoScales.SCALES[id].name || id, side: side(p, g), tokens: [].concat(...g) };
}
for (const [k, [lang, g]] of Object.entries(ctx.WORDS)) {
  const want = [].concat(...g).join(' '), have = new Set([].concat(...g));
  let done = false;
  for (const nfc of [false, true]) {
    const L = lists[lang].map(w => nfc ? w.normalize('NFC') : w), drop = [];
    L.forEach((w, i) => { if (!have.has(w)) drop.push(i); });
    if (L.filter(w => have.has(w)).join(' ') !== want) continue;
    out.words[k] = { list: lang, side: side(k, g), nfc, drop }; done = true; break;
  }
  if (!done) throw new Error(k + ' is not the published list with words left out');
}
for (const k of Object.keys(lists)) out.lists[k] = Array.from(lists[k]).join(' ');

const text = JSON.stringify(out) + '\n';
if (process.argv.includes('--check')) {
  const bad = OUT.filter(p => !fs.existsSync(path.join(ROOT, p)) || read(p) !== text);
  for (const p of bad) console.log('out of date: ' + p + ' (run node tools/make-card-tables.js)');
  if (!bad.length) console.log('card tables up to date');
  process.exit(bad.length ? 1 : 0);
}
for (const p of OUT) { fs.writeFileSync(path.join(ROOT, p), text); console.log('wrote ' + p + ' (' + Buffer.byteLength(text) + ' bytes)'); }
