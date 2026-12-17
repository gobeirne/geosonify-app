/*
  geosonify-starpin-target_selftest.js — node js/lib/geosonify-starpin-target_selftest.js

  Holds v0.2 to two things:
    1. every DR3 identity and label is byte-identical to what v0.1 and the
       app's hard-coded 'Gaia DR3 ' + id produced (v0.1 is re-stated below,
       verbatim, as the oracle);
    2. the release is part of the identity, read from the star, and an unknown
       release is refused rather than filed as DR3.
  No dependencies.
*/
'use strict';
var T = require('./geosonify-starpin-target.js');

var pass = 0, fail = 0;
function ok(c, msg, got) {
  if (c) { pass++; console.log('  PASS  ' + msg); }
  else { fail++; console.log('  FAIL  ' + msg + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); }
}
function eq(a, b, msg) { ok(a === b, msg, a); }
function throws(fn, msg) { var t = false; try { fn(); } catch (e) { t = true; } ok(t, msg); }

// ── v0.1, verbatim: the oracle ──────────────────────────────────────────────
function v1GaiaIdFrom(star) {
  if (!star) return '';
  if (star.source_id != null && /^\d+$/.test(String(star.source_id))) return String(star.source_id);
  var name = String(star.name || '');
  var m = name.match(/(\d{5,})\s*$/);
  return m ? m[1] : '';
}
function v1Identity(star) {
  var id = v1GaiaIdFrom(star);
  if (/^\d+$/.test(id)) return 'starpin:gdr3:' + id;
  return 'starpin:name:' + (String(star && star.name || 'unknown'));
}
function sourceIdOf(v) { return (String(v == null ? '' : v).match(/(\d{5,})\s*$/) || [])[1] || ''; }

console.log('v0.1 parity (DR3 identities)');
var battery = [
  { name: 'Gaia DR3 5382128182680588160' },
  { name: 'Gaia DR3 5382127323687128576 ' },
  { name: 'Gaia DR3 12345' },
  { source_id: '5382128178381506048' },
  { source_id: 5382128 },
  { name: 'Gaia DR3 5382128178381506048', catalogue: 'gaia-dr3' },
  { name: 'Gaia DR3 5382128178381506048', catalogue: 'Gaia DR3' },
  { name: 'Gaia DR3 5382128178381506048', release: 'gaia-dr3' },
  { name: '5382128182680588160' },
  { name: 'Somewhere nice' },
  { name: 'Gaia DR3 3' },
  { name: '' },
  {},
  null
];
battery.forEach(function (s) {
  eq(T.starpinIdentity(s), v1Identity(s), 'identity ' + JSON.stringify(s));
  eq(T.gaiaIdFrom(s), v1GaiaIdFrom(s), 'id ' + JSON.stringify(s));
});
eq(JSON.stringify(T.starTarget({ name: 'Gaia DR3 5382128182680588160' }, { mag_g: 12.3, starpin: 'x' })),
   JSON.stringify({ starpin: 'starpin:gdr3:5382128182680588160', mag_g: 12.3 }),
   'starTarget: same object, same key order, extra cannot override the identity');

console.log('DR3 labels match the old hard-coded forms');
['5382128182680588160', '5382127323687128576', '4711122233344455566'].forEach(function (id) {
  var s = 'starpin:gdr3:' + id;
  eq(T.displayName(s), 'Gaia DR3 ' + sourceIdOf(s), 'displayName ' + s);
  eq(T.displayName({ starpin: s }), 'Gaia DR3 ' + id, 'displayName of a target');
  eq(T.shortName(s), s.replace('starpin:gdr3:', 'DR3 '), 'shortName ' + s);
  eq(T.catalogueLabel(T.releaseOfTarget({ starpin: s })), 'Gaia DR3', 'card catalogue label');
});
eq(T.displayName('starpin:name:Somewhere nice'), 'Somewhere nice', 'displayName: name fallback');
eq(T.displayName(''), '', 'displayName: empty stays empty (caller supplies "a place")');
eq(T.shortName('V:f9.11032010321c3'), 'V:f9.11032010321c3', 'shortName: a cornerstone passes through');

console.log('releases');
eq(T.releaseOf({ name: 'Gaia DR4 5382128182680588160' }), 'gaia-dr4', 'release from the name prefix');
eq(T.releaseOf({ name: 'Gaia DR3 1', release: 'gaia-dr4' }), 'gaia-dr4', 'star.release wins over the name');
eq(T.releaseOf({ name: 'x', catalogue: 'Gaia DR4' }), 'gaia-dr4', 'catalogue label is read');
eq(T.releaseOf({ name: 'x', catalogue: 'gaia-dr4' }), 'gaia-dr4', 'catalogue id is read');
eq(T.releaseOf({ name: 'x' }), 'gaia-dr3', 'nothing said: DR3, as every star so far was');
eq(T.starpinIdentity({ name: 'Gaia DR4 5382128182680588160' }), 'starpin:gdr4:5382128182680588160',
   'a DR4 star gets a gdr4 identity');
ok(T.starpinIdentity({ name: 'Gaia DR4 5382128182680588160' }) !==
   T.starpinIdentity({ name: 'Gaia DR3 5382128182680588160' }),
   'same digits, different release: different starpins');
throws(function () { T.starpinIdentity({ name: 'Gaia DR5 5382128182680588160' }); },
       'an unknown release is refused, not filed as DR3');
throws(function () { T.releaseOf({ release: 'gaia-dr9' }); }, 'unknown star.release refused');
eq(T.displayName('starpin:gdr4:5382128182680588160'), 'Gaia DR4 5382128182680588160', 'DR4 label');
eq(T.shortName('starpin:gdr4:5382128182680588160'), 'DR4 5382128182680588160', 'DR4 short label');
eq(T.releaseOfTarget({ starpin: 'starpin:gdr4:5382128182680588160', catalogue: 'gaia-dr3' }), 'gaia-dr4',
   'a target\'s identity outranks its catalogue field');
eq(T.parseIdentity('starpin:gdr5:5382128182680588160'), null, 'unknown key does not parse');
eq(T.parseIdentity('starpin:name:Gaia DR3 5382128182680588160'), null, 'a name fallback is not a catalogue identity');
eq(T.displayName('starpin:gdr5:5382128182680588160'), 'starpin:gdr5:5382128182680588160',
   'an unknown key is shown as it is, not relabelled');

console.log('release-qualified keys (v0.3)');
eq(T.keyOf('starpin:gdr3:5382128182680588160'), 'gdr3:5382128182680588160', 'key of a DR3 identity');
eq(T.keyOf('Gaia DR4 5382128182680588160'), 'gdr4:5382128182680588160', 'key of a DR4 display name');
ok(T.keyOf('Gaia DR3 5382128182680588160') !== T.keyOf('Gaia DR4 5382128182680588160'), 'same digits, different keys');
eq(T.keyOf({ starpin: 'starpin:gdr4:123456' }), 'gdr4:123456', 'key of a target');
eq(T.keyOf({ name: 'Gaia DR3 123456' }), 'gdr3:123456', 'key of a star object');
eq(T.keyOf('starpin:name:Gaia DR3 5382127323687128576'), 'gdr3:5382127323687128576', 'key of a name fallback keeps its release');
eq(T.keyOf(T.displayName('starpin:gdr4:5382128182680588160')), T.keyOf('starpin:gdr4:5382128182680588160'),
   'a find and the star drawn for it key the same');
eq(T.keyOf('Gaia DR5 123456'), '', 'unknown release: no key');
eq(T.keyOf('starpin:gdr5:123456'), '', 'unknown identity key: no key');
eq(T.keyOf(''), '', 'empty: no key');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
