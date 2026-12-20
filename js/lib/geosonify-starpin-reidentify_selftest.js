/*
  geosonify-starpin-reidentify_selftest.js — node js/lib/geosonify-starpin-reidentify_selftest.js

  Holds the DR3 -> DR4 re-identification to its rules: exactly one DR4 star
  within 0.5" and 0.3 mag, inside the part of the cone really searched, or
  nothing at all; every live record of the find superseded, nothing else
  touched; the walk (event, fix, protocol) carried over; the change and its
  evidence in provenance.revision; and, through the real record builder and
  collect rule, no find gaining or losing a collection.
*/
'use strict';
var RI = require('./geosonify-starpin-reidentify.js');
var T = require('./geosonify-starpin-target.js');
var S = require('./geosonify-starpin.js');
var L = require('./geosonify-starpin-log.js');

var pass = 0, fail = 0;
function ok(c, msg, got) {
  if (c) { pass++; console.log('  PASS  ' + msg); }
  else { fail++; console.log('  FAIL  ' + msg + (got !== undefined ? '  (got ' + JSON.stringify(got) + ')' : '')); }
}
var ARC = 1 / 3600;
function addr(ra, dec) { return S.starpinAddress(String(ra), String(dec)); }

// A DR3 find in central Christchurch, logged as a visit from 20 m away, and a
// culmination attempt on the same star.
var RA = 172.6362, DEC = -43.5321, G = 14.20;
var ID3 = '5382128182680588160', ID4 = '5382128182680599999';
var a3 = addr(RA, DEC);
var t3 = { starpin: 'starpin:gdr3:' + ID3, catalogue: 'gaia-dr3', lat_1e7: a3.lat_1e7, lon_1e7: a3.lon_1e7,
           ra_deg: RA, dec_deg: DEC, mag_g: G, dist_ly: 4321, bp_rp: 0.8 };
var T0 = Date.UTC(2026, 10, 14, 7, 30);
var fix = { lat: a3.lat + 20 / 111320, lon: a3.lon, accuracy_m: 6, altitude_m: 14, altitude_accuracy_m: 3,
            time_ms: T0, source: 'web-geolocation' };
var prov = { app: 'starpin-demo', app_version: '0.1',
             protocol: { visit: 'visit-geometry-v1', culmination: 'culmination-v1' } };
var visit = L.build('visit', { target: t3, eventMs: T0, createdMs: T0, fix: fix, provenance: prov });
var culm = L.build('culmination-attempt', { target: t3, eventMs: T0 + 1000, createdMs: T0 + 1000, fix: fix, provenance: prov });
var cs = L.build('visit', { target: { cornerstone: 'V:f9.11032010321c3' }, eventMs: T0, createdMs: T0, fix: fix, provenance: prov });
var records = [visit, culm, cs];

function dr4(id, dRa, dDec, mag) {
  return { name: 'Gaia DR4 ' + id, ra: RA + dRa, dec: DEC + dDec, mag: mag == null ? G : mag, distLy: 4300 };
}
var cone = { ra: RA, dec: DEC, radiusArcmin: 1, limit: 40 };
function plan(stars, c, recs) {
  return RI.plan({ records: recs || records, stars: stars, cone: c || cone, T: T, address: addr, nowMs: 1797000000000 });
}

console.log('one clear match');
var good = dr4(ID4, 0.004 * ARC, -0.003 * ARC, G + 0.02);
var p = plan([good, dr4('5382128182680500001', 20 * ARC, 0, 15.1)]);
ok(p.length === 2, 'both live records of the find are superseded (visit and culmination)', p.length);
ok(p.every(function (x) { return x.old.target.starpin === t3.starpin; }), 'the cornerstone record is not touched');
var n = p[0].next;
ok(n.target.starpin === 'starpin:gdr4:' + ID4 && n.target.catalogue === 'gaia-dr4', 'new identity and release');
ok(n.supersedes === visit.record_id, 'supersedes the original');
ok(n.eventMs === T0 && n.approachReason === visit.approach_reason, 'same event');
ok(n.fix && Math.abs(n.fix.lat - fix.lat) < 1e-7 && n.fix.altitude_m === 14 && n.fix.source === 'web-geolocation',
   'same fix, altitude kept');
ok(JSON.stringify(n.provenance.protocol) === JSON.stringify(prov.protocol), 'capture protocol carried over');
var rv = n.provenance.revision;
ok(rv.by === RI.BY && rv.supersedes_target === t3.starpin, 'revision names the DR3 identity');
ok(rv.changes[0].field === 'target.starpin' && rv.changes[0].from === t3.starpin && rv.changes[0].to === n.target.starpin,
   'the change is recorded from -> to');
ok(rv.match.sep_arcsec > 0 && rv.match.sep_arcsec < 0.01 && Math.abs(rv.match.dg_mag - 0.02) < 1e-9, 'match evidence recorded', rv.match);
ok(n.target.ra_deg === good.ra && n.target.mag_g === good.mag && n.target.dist_ly === 4300, 'DR4 position, magnitude, distance');
var a4 = addr(good.ra, good.dec);
ok(n.target.lat_1e7 === a4.lat_1e7 && n.target.lon_1e7 === a4.lon_1e7, 'ground address follows the DR4 position');
ok(!('bp_rp' in n.target), 'the DR3 colour is dropped, not carried onto a DR4 star');
ok(visit.target.starpin === 'starpin:gdr3:' + ID3 && visit.target.mag_g === G, 'the original record is unchanged');

console.log('through the real builder and collect rule');
var built = p.map(function (x) { return L.build(x.old.kind, x.next); });
ok(built[0].schema === visit.schema && built[0].supersedes === visit.record_id, 'L.build accepts it');
ok(S.collects(visit) === S.collects(built[0]), 'collects before === after (' + S.collects(visit) + ')');
ok(T.keyOf(built[0].target.starpin) === 'gdr4:' + ID4, 'keyed as gdr4');

console.log('nothing written when it is not clear');
ok(plan([dr4(ID4, 0, 0.6 * ARC)]).length === 0, '0.6" away (north): no');
ok(plan([dr4(ID4, 0.1 * ARC, 0, G + 0.5)]).length === 0, '0.5 mag brighter/fainter: no');
ok(plan([dr4(ID4, 0.1 * ARC, 0), dr4('5382128182680500002', -0.2 * ARC, 0.1 * ARC)]).length === 0, 'two candidates: no');
ok(plan([{ name: 'Gaia DR3 ' + ID3, ra: RA, dec: DEC, mag: G }]).length === 0, 'a DR3 star in the list is never a DR4 match');
ok(plan([{ name: 'Gaia DR4 ' + ID4, ra: RA, dec: DEC, mag: null }]).length === 0, 'a DR4 star with no magnitude: no');
var noMag = L.build('visit', { target: Object.assign({}, t3, { mag_g: null }), eventMs: T0, createdMs: T0, fix: fix, provenance: prov });
ok(plan([good], null, [noMag]).length === 0, 'a find with no stored magnitude: left as it is');
var noPos = L.build('visit', { target: { starpin: t3.starpin, catalogue: 'gaia-dr3', lat_1e7: a3.lat_1e7, lon_1e7: a3.lon_1e7 },
                               eventMs: T0, createdMs: T0, fix: fix, provenance: prov });
ok(plan([good], null, [noPos]).length === 0, 'a find with no stored ra/dec: left as it is');
var already = L.build('visit', { target: { starpin: 'starpin:gdr4:' + ID4, catalogue: 'gaia-dr4', ra_deg: good.ra, dec_deg: good.dec, mag_g: good.mag },
                                 eventMs: T0, createdMs: T0, fix: fix, provenance: prov });
ok(plan([good], null, [already]).length === 0, 'a DR4 find is never re-identified');

console.log('the cone must cover every candidate position');
ok(plan([good], { ra: RA + 59.8 * ARC / Math.cos(DEC * Math.PI / 180), dec: DEC, radiusArcmin: 1, limit: 40 }).length === 0,
   'find 59.8" from the centre of a 60" cone: within 0.5" of the edge, not judged');
ok(plan([good], { ra: RA + 30 * ARC / Math.cos(DEC * Math.PI / 180), dec: DEC, radiusArcmin: 1, limit: 40 }).length === 2,
   'find 30" from the centre: judged');
var fullList = [good];
for (var i = 0; i < 39; i++) fullList.push(dr4('53821281826805' + (10000 + i), -(1 + i * 0.1) * ARC, 0, 18));
var offCentre = { ra: RA - 5 * ARC / Math.cos(DEC * Math.PI / 180), dec: DEC, radiusArcmin: 1, limit: 40 };
ok(plan(fullList, offCentre).length === 0, 'a full answer (40 of 40) only covers out to its farthest star: find beyond it not judged');
ok(plan(fullList.slice(0, 39), offCentre).length === 2, 'the same cone answered short covers its whole radius');

console.log('older records without a capture protocol (Dec 2026 bug)');
// Records written by the fill-in button carry provenance { app, app_version,
// note } and no protocol. v0.1 copied protocol: undefined, which cannot be
// hashed; once in the store, every later save failed without a word.
var oldProv = { app: 'starpin-demo', app_version: '0.1', note: 'star details filled in from the catalogue' };
var filled = L.build('visit', { target: t3, eventMs: T0, createdMs: T0, fix: fix, provenance: oldProv });
var pf = plan([good], null, [filled]);
ok(pf.length === 1 && !('protocol' in pf[0].next.provenance), 'no protocol key at all, not protocol: undefined');
var bf = L.build('visit', pf[0].next);
var hashed = true; try { L.contentHash(bf); } catch (e) { hashed = false; }
ok(hashed, 'the new record can be hashed, so the store can save it');

console.log('the store refuses a record it could not save');
var saved = null;
var store = L.open({ storage: { getItem: function () { return null; }, setItem: function (k, v) { saved = v; } } });
var bad = JSON.parse(JSON.stringify(visit));
bad.record_id = 'not-hashable'; bad.provenance = { app: 'x', protocol: undefined };
var threw = false; try { store.add(bad); } catch (e) { threw = /cannot be stored/.test(e.message); }
ok(threw, 'add() throws "cannot be stored" for an unhashable record');
ok(store.current().length === 0, '...and it is not in the store');
store.add(visit);
ok(saved && JSON.parse(saved).records.length === 1, 'saving still works afterwards');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
