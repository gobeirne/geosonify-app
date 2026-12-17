/*
  geosonify-starpin-target.js  v0.3 — the ONE place a Starpin target string is built.

  Why this exists: the sharing/handle layer keys a group folder on the EXACT
  string in target.starpin / target.cornerstone (see canonicalTarget() in
  geosonify-starpin-sharing.js — it ignores every other field). If the logging
  path and the sharing/viewing path build that string even slightly differently
  ("gaia" vs "gdr3", stripped digits, a different name fallback), a share silently
  keys to the wrong folder or to nothing. starpin-demo.html already hit this once:
  a /^\D+/ regex stopped at the "3" in "Gaia DR3" and mislabelled records as
  starpin:name: instead of starpin:gdr3:. So both paths MUST call this.

  This builds ONLY the identity string(s). Callers attach their own noisy fields
  (lat_1e7, ra_deg, catalogue, …) — those never affect the handle.

  NOTE: the string forms here ("starpin:gdr3:<id>", "starpin:name:<name>",
  cornerstone names) match what starpin-demo.html already writes. They are the
  identities existing provisional records use, so treat them as fixed for the
  provisional era; a change here is a target-format change (new records stop
  matching old ones) and needs the same care as any format change.

  RELEASES (v0.2, Dec 2026)
  -------------------------
  A Gaia source_id names a source WITHIN ONE RELEASE. ESA says the DR4 source
  list is independent of DR3's and that ids "may change or disappear", so the
  release is part of the identity: "starpin:gdr3:<id>" and "starpin:gdr4:<id>"
  are different starpins even when the digits agree. GAIA below is the single
  table of releases; the app's labels ("Gaia DR3 …", "DR3 …") come from it, so
  adding a release is a row here and a catalogue source in
  geosonify-sky-neighbour.js, not a hunt through every file that prints a name.

  Which release a STAR belongs to is read, in order, from star.release,
  star.catalogue (a release id such as "gaia-dr3" or a label such as
  "Gaia DR3"), then the "Gaia DRn " prefix of its display name. A star that
  says none of these is DR3, because every star the app has ever shown was. A
  star that names a release this table does not know is REFUSED, never guessed:
  a DR5 id filed as DR3 would be a wrong starpin with nothing to notice it.

  DR3 output is byte-identical to v0.1. Since v0.3 (Dec 2026) the game's star
  layer is DR4 (GAVO's gaia.dr4lite), so new finds are gdr4; DR3 finds stay
  valid and are re-identified as the map passes over them
  (geosonify-starpin-reidentify.js).
*/
(function (root) {
  'use strict';

  // The releases. `key` is the token inside the identity string and can never
  // change for a release once records use it; `label` is how the app names the
  // catalogue; `short` is the compact form used in tight lists.
  var GAIA = {
    'gaia-dr3': { key: 'gdr3', label: 'Gaia DR3', short: 'DR3' },
    'gaia-dr4': { key: 'gdr4', label: 'Gaia DR4', short: 'DR4' }
  };
  var DEFAULT_RELEASE = 'gaia-dr3';
  var BY_KEY = {}, BY_LABEL = {};
  Object.keys(GAIA).forEach(function (r) { BY_KEY[GAIA[r].key] = r; BY_LABEL[GAIA[r].label] = r; });

  // "Gaia DR3 5382…" -> "gaia-dr3". Any "Gaia DRn" is read, known or not, so
  // an unknown release is seen (and refused) rather than defaulted.
  function releaseFromLabel(s) {
    var m = /^Gaia DR(\d+)\b/.exec(String(s == null ? '' : s).trim());
    return m ? 'gaia-dr' + m[1] : null;
  }

  // The release a star-like object belongs to. Throws on an unknown release.
  function releaseOf(star) {
    var r = null;
    if (star) {
      if (star.release != null) r = String(star.release);
      else if (star.catalogue != null) {
        var c = String(star.catalogue);
        r = GAIA[c] ? c : (BY_LABEL[c] || releaseFromLabel(c) || null);
      }
      if (!r) r = releaseFromLabel(star.name);
    }
    if (!r) r = DEFAULT_RELEASE;
    if (!GAIA[r]) throw new Error('starpin target: unknown catalogue release "' + r + '"');
    return r;
  }

  // Extract the Gaia source id from a star-like object. The id is a long
  // trailing digit run in the display name (e.g. "Gaia DR3 5382128182680588160").
  // Require >=5 digits so the "3" in "DR3" can never be mistaken for the id.
  function gaiaIdFrom(star) {
    if (!star) return '';
    if (star.source_id != null && /^\d+$/.test(String(star.source_id))) return String(star.source_id);
    var name = String(star.name || '');
    var m = name.match(/(\d{5,})\s*$/);
    return m ? m[1] : '';
  }

  // The identity string that goes in target.starpin for a star.
  // Numeric id -> "starpin:<release key>:<id>"; otherwise a name identity fallback.
  function starpinIdentity(star) {
    var id = gaiaIdFrom(star);
    if (/^\d+$/.test(id)) return 'starpin:' + GAIA[releaseOf(star)].key + ':' + id;
    return 'starpin:name:' + (String(star && star.name || 'unknown'));
  }

  // "starpin:gdr4:123…" -> { release: 'gaia-dr4', key: 'gdr4', id: '123…' }.
  // null for anything that is not a catalogue identity (a starpin:name:
  // fallback, a cornerstone, an unknown key).
  function parseIdentity(s) {
    var m = /^starpin:([a-z0-9]+):(\d{5,})$/.exec(String(s == null ? '' : s));
    if (!m || !BY_KEY[m[1]]) return null;
    return { release: BY_KEY[m[1]], key: m[1], id: m[2] };
  }

  // The release a RECORD's target belongs to: its identity string first (the
  // part that cannot be wrong), then its catalogue field, then DR3.
  function releaseOfTarget(t) {
    if (!t) return DEFAULT_RELEASE;
    var p = parseIdentity(t.starpin);
    if (p) return p.release;
    if (t.catalogue && GAIA[t.catalogue]) return t.catalogue;
    return DEFAULT_RELEASE;
  }

  function catalogueLabel(release) { return (GAIA[release] || GAIA[DEFAULT_RELEASE]).label; }

  // How the app names a starpin from its identity string or target:
  //   "starpin:gdr3:5382…"           -> "Gaia DR3 5382…"
  //   "starpin:name:Somewhere"        -> "Somewhere"
  // The DR3 form is exactly the 'Gaia DR3 ' + id every caller used to type.
  function displayName(tOrS) {
    var t = (tOrS && typeof tOrS === 'object') ? tOrS : { starpin: tOrS };
    var s = String(t.starpin || '');
    var p = parseIdentity(s);
    if (p) return GAIA[p.release].label + ' ' + p.id;
    if (s.indexOf('starpin:name:') === 0) return s.slice('starpin:name:'.length);
    return s;
  }
  // The compact form: "DR3 5382…". Anything else passes through unchanged.
  function shortName(s) {
    var p = parseIdentity(s);
    return p ? GAIA[p.release].short + ' ' + p.id : String(s == null ? '' : s);
  }

  // The key "have I got this star?" compares, on both sides, with the release
  // in it: "gdr3:5382…" or "gdr4:5382…". Bare digits are not enough once two
  // releases are in play, because a DR3 id and a DR4 id can share digits
  // without being the same star. Accepts an identity string, a target, a star
  // object, or a display name ("Gaia DR4 5382…"); '' when there is no id.
  function keyOf(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'object') {
      if (v.starpin != null) return keyOf(String(v.starpin));
      var id0 = gaiaIdFrom(v);
      if (!id0) return '';
      var r0 = null;
      try { r0 = releaseOf(v); } catch (e) { return ''; }
      return GAIA[r0].key + ':' + id0;
    }
    var s = String(v);
    var p = parseIdentity(s);
    if (p) return p.key + ':' + p.id;
    if (s.indexOf('starpin:name:') === 0) return keyOf({ name: s.slice('starpin:name:'.length) });
    if (s.indexOf('starpin:') === 0) return '';
    return keyOf({ name: s });
  }

  // Full target object for a star: identity + optional noisy fields the caller
  // passes through (kept out of the handle by canonicalTarget). extra is merged
  // shallowly and never overrides the identity.
  function starTarget(star, extra) {
    var t = { starpin: starpinIdentity(star) };
    if (extra && typeof extra === 'object') {
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k) && k !== 'starpin') t[k] = extra[k];
    }
    return t;
  }

  // Cornerstone target: the identity is the cornerstone name verbatim.
  function cornerstoneTarget(name, extra) {
    if (!name) throw new Error('cornerstoneTarget: name required');
    var t = { cornerstone: String(name) };
    if (extra && typeof extra === 'object') {
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k) && k !== 'cornerstone') t[k] = extra[k];
    }
    return t;
  }

  var api = {
    VERSION: '0.3',
    GAIA: GAIA,
    DEFAULT_RELEASE: DEFAULT_RELEASE,
    releaseOf: releaseOf,
    releaseOfTarget: releaseOfTarget,
    parseIdentity: parseIdentity,
    catalogueLabel: catalogueLabel,
    displayName: displayName,
    shortName: shortName,
    gaiaIdFrom: gaiaIdFrom,
    keyOf: keyOf,
    starpinIdentity: starpinIdentity,
    starTarget: starTarget,
    cornerstoneTarget: cornerstoneTarget
  };

  root.GeosonifyStarpinTarget = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof self !== 'undefined' ? self : this);
