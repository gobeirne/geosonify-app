/*
  geosonify-starpin-reidentify.js  v0.2 — moving DR3 finds to Gaia DR4, honestly

  Browser: window.GeosonifyStarpinReidentify.   Node: require('./geosonify-starpin-reidentify.js')

  THE SITUATION
  -------------
  Starpin's star layer moved from Gaia DR3 to Gaia DR4 in December 2026. ESA
  treats DR4's source list as independent of DR3's: the same star can have a
  different source_id, and the same digits can name a different star. So a find
  logged as "starpin:gdr3:<id>" is not automatically the DR4 star drawn on the
  map at the same spot, and the map would show both: your old DR3 find, and an
  uncollected DR4 star a few millimetres away.

  WHAT THIS DOES
  --------------
  As you go, never in a batch. Each time the map fetches DR4 stars around a
  place, plan() looks at your live DR3 finds inside that cone and, for each one,
  at the DR4 stars that could be the same star:

      within MATCH_ARCSEC (0.5") of the find's stored DR3 position, AND
      within MATCH_DG (0.3 mag) of its stored G magnitude.

  If there is EXACTLY ONE, every live record for that find gets a superseding
  record naming the DR4 star. If there are none, or two, nothing is written and
  the find stays a DR3 find, shown as it always was. No extra request is ever
  made: this only reads stars the map already asked for.

  0.5" IS GENEROUS. For the stars in the log (3,000 to 6,700 light years away)
  proper motion over the 1.5 years between the DR3 and DR4 epochs is a few
  milliarcseconds; a real counterpart sits far inside 0.5". The bound exists to
  catch a WRONG match, and the magnitude test does most of that work.

  THE CONE MUST BE COMPLETE AROUND THE FIND. A cone search returns the nearest
  N stars to its centre. If it came back full (N rows), the stars beyond the
  last one were never fetched, so a second candidate could exist unseen. A find
  is judged only if every point within MATCH_ARCSEC of it lies inside the part
  of the cone that was really searched: the full radius when the answer was
  short, the farthest returned star when it was full.

  HOW IT IS RECORDED (the precedent: starpin-migrate-cornerstone-names.js)
  -------------------------------------------------------------------------
  The original record is never edited. The new one copies its event, fix,
  approach reason, observation, evidence and capture provenance (app, version,
  protocol), because it describes the same walk, assessed by the same rules.
  What is new goes in provenance.revision:

      by                 'starpin-reidentify-dr4/1'
      changes            target.starpin and target.catalogue, from -> to, why
      supersedes_target  the DR3 identity, so it is never lost
      match              { sep_arcsec, dg_mag }: the evidence for the match

  and the target carries DR4's own position (and so its ground address),
  magnitude and distance. The caller builds the record with
  GeosonifyStarpinLog.build() and must check that S.collects() gives the same
  answer for the new record as for the old one before adding it: a re-labelled
  find must never gain or lose a collection.

  Pure: no DOM, no network, no storage.
*/
(function (root) {
  'use strict';

  var MATCH_ARCSEC = 0.5;
  var MATCH_DG = 0.3;
  var BY = 'starpin-reidentify-dr4/1';
  var D2R = Math.PI / 180;

  // Only the keys that have a value. Older records (those the fill-in button
  // wrote) carry no provenance.protocol, and an undefined value cannot be
  // hashed, so it must be left out rather than copied as undefined.
  function defined(o) {
    var out = {};
    Object.keys(o).forEach(function (k) { if (o[k] !== undefined) out[k] = o[k]; });
    return out;
  }

  // Great-circle separation in arcseconds (haversine: stable at tiny angles).
  function sepArcsec(ra1, dec1, ra2, dec2) {
    var p1 = dec1 * D2R, p2 = dec2 * D2R;
    var dp = p2 - p1, dl = (ra2 - ra1) * D2R;
    var a = Math.sin(dp / 2) * Math.sin(dp / 2) +
            Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * Math.asin(Math.min(1, Math.sqrt(a))) / D2R * 3600;
  }

  /*
    o.records   log.current(): the live records
    o.stars     the stars the map just fetched: [{ name, ra, dec, mag, distLy }]
                (names "Gaia DR4 <id>")
    o.cone      { ra, dec, radiusArcmin, limit } as sent to the lookup
    o.T         GeosonifyStarpinTarget
    o.address   function (ra, dec) -> { lat_1e7, lon_1e7 }  (S.starpinAddress)
    o.nowMs     optional, for the revision stamp

    Returns [{ old, next, dr3, dr4, sep, dg }] where `next` is the argument
    object for GeosonifyStarpinLog.build(old.kind, next).
  */
  function plan(o) {
    var T = o.T, out = [];
    var stars = (o.stars || []).filter(function (s) {
      return s && isFinite(s.ra) && isFinite(s.dec) && T.releaseOf(s) === 'gaia-dr4';
    });
    if (!stars.length || !o.cone) return out;

    // The part of the cone that was really searched.
    var cRa = Number(o.cone.ra), cDec = Number(o.cone.dec);
    var searched = Number(o.cone.radiusArcmin) * 60;
    if (o.cone.limit && (o.stars || []).length >= o.cone.limit) {
      searched = 0;
      stars.forEach(function (s) { searched = Math.max(searched, sepArcsec(cRa, cDec, s.ra, s.dec)); });
    }

    // Live DR3 finds with a stored position, grouped by identity.
    var groups = {}, order = [];
    (o.records || []).forEach(function (r) {
      var t = r && r.target, p = t && T.parseIdentity(t.starpin);
      if (!p || p.release !== 'gaia-dr3') return;
      if (t.ra_deg == null || t.dec_deg == null) return;
      if (!groups[t.starpin]) { groups[t.starpin] = []; order.push(t.starpin); }
      groups[t.starpin].push(r);
    });

    order.forEach(function (ident) {
      var recs = groups[ident], t0 = recs[0].target;
      var ra0 = Number(t0.ra_deg), dec0 = Number(t0.dec_deg);
      var g0 = t0.mag_g == null ? null : Number(t0.mag_g);
      // Every candidate position must lie inside what was searched.
      if (sepArcsec(cRa, cDec, ra0, dec0) + MATCH_ARCSEC > searched) return;
      if (g0 == null) return;                       // no magnitude to check against: leave it
      var cands = stars.filter(function (s) {
        return s.mag != null && sepArcsec(ra0, dec0, s.ra, s.dec) <= MATCH_ARCSEC &&
               Math.abs(Number(s.mag) - g0) <= MATCH_DG;
      });
      if (cands.length !== 1) return;
      var s = cands[0];
      var dr4 = T.starpinIdentity(s);
      var sep = sepArcsec(ra0, dec0, s.ra, s.dec), dg = Number(s.mag) - g0;
      var addr = o.address(s.ra, s.dec);
      var why = 'Gaia DR4 replaces DR3 as the star catalogue. Matched by position and ' +
                'brightness: ' + sep.toFixed(3) + '\u2033 apart, \u0394G ' +
                (dg >= 0 ? '+' : '') + dg.toFixed(3) + ' mag. Position, magnitude and ' +
                'distance are now DR4\u2019s.';

      recs.forEach(function (r) {
        var t = {};
        Object.keys(r.target).forEach(function (k) { t[k] = r.target[k]; });
        t.starpin = dr4;
        t.catalogue = 'gaia-dr4';
        t.lat_1e7 = addr.lat_1e7; t.lon_1e7 = addr.lon_1e7;
        t.ra_deg = Number(s.ra); t.dec_deg = Number(s.dec);
        t.mag_g = Number(s.mag);
        if (s.distLy != null) t.dist_ly = Number(s.distLy); else delete t.dist_ly;
        delete t.bp_rp;                             // a DR3 colour does not belong to a DR4 star

        var pv = r.provenance || {};
        var next = {
          target: t,
          supersedes: r.record_id,
          eventMs: r.event.time_ms,
          eventUncertaintyMs: r.event.time_uncertainty_ms,
          membership: r.membership,
          approachReason: r.approach_reason,
          observation: r.observation,
          evidence: r.evidence,
          provenance: defined({
            app: pv.app, app_version: pv.app_version, protocol: pv.protocol,
            revision: {
              by: BY,
              at_ms: o.nowMs != null ? o.nowMs : Date.now(),
              reason: 'target.starpin, target.catalogue re-identified in Gaia DR4',
              changes: [
                { field: 'target.starpin', from: ident, to: dr4, why: why },
                { field: 'target.catalogue', from: r.target.catalogue || 'gaia-dr3', to: 'gaia-dr4',
                  why: 'the release the identity belongs to' }
              ],
              supersedes_target: ident,
              match: { sep_arcsec: Math.round(sep * 1e4) / 1e4, dg_mag: Math.round(dg * 1e4) / 1e4 }
            }
          })
        };
        if (r.fix) {
          next.fix = {
            lat: r.fix.lat_1e7 / 1e7, lon: r.fix.lon_1e7 / 1e7,
            accuracy_m: r.fix.accuracy_m, altitude_m: r.fix.altitude_m,
            altitude_accuracy_m: r.fix.altitude_accuracy_m,
            time_ms: r.fix.time_ms, source: r.fix.source
          };
        }
        out.push({ old: r, next: next, dr3: ident, dr4: dr4, sep: sep, dg: dg });
      });
    });
    return out;
  }

  var api = { VERSION: '0.2', MATCH_ARCSEC: MATCH_ARCSEC, MATCH_DG: MATCH_DG, BY: BY,
              plan: plan, sepArcsec: sepArcsec };
  root.GeosonifyStarpinReidentify = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
