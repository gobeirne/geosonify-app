/*
  geosonify-starpin-feedback.js v0.6 — arrival, and the reward

  Two jobs, and they are the same job: make being there FEEL like being there.

  Design rules this file follows, in order of importance:

  1. ONCE YOU ARE INSIDE R, STOP SHOWING METRES. A residual distance invites
     someone to shuffle back and forth chasing a number that means nothing —
     and "precision below the safety threshold earns nothing" is a safety rule,
     not a slogan. Inside R the answer is "you are standing on it", full stop.

  2. THE SINGLE THING IS THE REWARD. Bagging one cornerstone must justify the
     walk on its own. A set-completion counter as the headline makes the one
     you just earned feel like 25% of something instead of 100% of itself.

  3. THE CELEBRATION SCALES WITH RARITY, and rarity is a fact, not a mood.
     A vertex's intrinsic order determines exactly how many exist on Earth:
     12*4^n + 2. That number goes in the banner.

  4. The sound is DERIVED FROM THE THING. This is a sonification app; a stock
     chime would be a missed opportunity. The arpeggio comes from the vertex's
     own quaternary digits, and the root pitch drops an octave for every six
     orders coarser — so rarer cornerstones literally sound deeper.

  Call unlock() from a user gesture before any sound is expected (iOS requires
  it). Respects prefers-reduced-motion: no confetti, no motion, banner only.
*/
'use strict';

var GeosonifyStarpinFeedback = (function () {

  var CSS_ID = 'starpin-feedback-css';
  var ctx = null;
  // Replay routes a sound through its own gain so it can be stopped; every
  // synthesis path connects to sink(), which is ctx.destination otherwise.
  var sinkNode = null;
  function sink() { return sinkNode || ctx.destination; }
  // `global` does not exist in a browser. composeCulminationRun reached for it
  // inside a try; playCulminationRun reached for it bare, which throws a
  // ReferenceError unless something else on the page defines `global`.
  var G = (typeof global !== 'undefined') ? global
        : (typeof window !== 'undefined') ? window : {};

  // ── rarity ────────────────────────────────────────────────────────────────

  // Vertices on the whole sphere at order n: V = F + 2 = 12*4^n + 2.
  function vertexCount(order) { return 12 * Math.pow(4, order) + 2; }

  var EARTH_KM2 = 510.1e6;

  // How many exist within a given radius of anywhere. This is the number that
  // decides whether a cornerstone is worth walking to, and it is the reason
  // the floor below exists rather than a tighter radius.
  function nearbyCount(order, radiusKm) {
    return Math.round(vertexCount(order) / EARTH_KM2 * Math.PI * radiusKm * radiusKm);
  }
  function spacingM(order) { return Math.sqrt(EARTH_KM2 / (12 * Math.pow(4, order))) * 1000; }

  // ── how rare is THIS crossing, not just this order ────────────────────────
  //
  // A vertex at order i sits on a lattice point (x, y). The line x = const
  // survives to the coarsest order i − v2(x), where v2 is the 2-adic
  // valuation, and likewise for y. So
  //
  //     intrinsic = i − min(v2(x), v2(y))      cross = i − max(v2(x), v2(y))
  //
  // and the CLASS "an order-c line crossing an order-i line" is exactly a pair
  // of valuations, whose density is therefore exact rather than estimated:
  //
  //     c = i   ->  both v2 = 0            ->  1 in 4
  //     c < i   ->  one 0, other i−c, either way round  ->  1 in 2^(i−c+1)
  //
  // This matters: quoting the plain order-13 figure for a vertex that also
  // lies on an order-10 line understated its rarity SIXTEENFOLD.
  function crossShare(cross, intrinsic) {
    var k = Math.round(intrinsic) - Math.round(cross);
    if (!(k >= 0)) return 1;
    return k === 0 ? 0.25 : Math.pow(2, -(k + 1));
  }
  function crossCount(cross, intrinsic, radiusKm) {
    return Math.round(nearbyCount(Math.round(intrinsic), radiusKm) *
                      crossShare(cross, intrinsic));
  }
  // How many of THIS crossing class exist on the whole planet, EXACTLY. The
  // honest headline for a crossing must count the same population its spacing
  // describes. Deriving it as round(vertexCount * crossShare) is off by one for
  // classes where crossShare*vertexCount is a half-integer (e.g. 6x7 gives
  // 49,152.5 -> 49,153, but the true count is 49,152). This closed form is
  // exact and was checked by brute-force enumeration of every order-i vertex on
  // the sphere, classified by the same 2-adic rule the lattice uses:
  //
  //   C(c,i) = 12 * 4^(i-1)      when c == i        (both lines at the finest order)
  //          = 12 * 2^(i+c-1)    when 2 <= c < i    (a coarser line crosses a finer)
  //          = 24 * 2^i          when c == 1 < i    (base-face edges; the classifier
  //                                                  starts at order 1, folding the
  //                                                  order-0 great circles in here)
  //
  // It is consistent with crossSpacingM by construction to within rounding:
  // sqrt(EARTH_KM2 / crossOnEarth) matches crossSpacingM. crossShare is NOT
  // changed by this — it remains correct (49,152/196,610 ~ 0.25); only the
  // on-Earth headline is made an exact integer instead of a rounded product.
  function crossOnEarth(cross, intrinsic) {
    var i = Math.round(intrinsic), c = Math.round(cross);
    if (!(i >= 1) || c > i) return Math.round(vertexCount(i) * crossShare(cross, intrinsic));
    if (c === i) return 12 * Math.pow(4, i - 1);
    if (c === 1) return 24 * Math.pow(2, i);
    return 12 * Math.pow(2, i + c - 1);
  }
  // Mean pitch. HEALPix cells are equal-AREA but not equal-shape, so real
  // neighbour distances vary around this; it is an average, not a guarantee.
  function crossSpacingM(cross, intrinsic) {
    return spacingM(Math.round(intrinsic)) / Math.sqrt(crossShare(cross, intrinsic));
  }

  // Rarity as a single number, derived from the EXACT population of the crossing
  // class rather than from the mean of the two line orders. This is the fix for
  // the deeper issue behind the whole "6x7 vs 7x7" thread: tierOrder = (c+i)/2
  // measures the coarseness/prominence of the constituent lines, NOT how rare
  // the crossing is. Those disagree — 6x7 and 7x7 have identical populations
  // (49,152) yet different (c+i)/2 — and the celebration is explicitly a RARITY
  // scale, so it must key off population.
  //
  //   rarityOrder = 1 + log4(crossOnEarth / 12)
  //
  // Inverts vertexCount: an N-by-N symmetric vertex has ~12*4^N of them, so its
  // rarityOrder is N, matching the old scale where the two agree. Asymmetric
  // crossings now land by how many exist: 6x7 -> 7.0 (same as 7x7, same
  // population), 4x7 -> 6.0 (same as 6x6, same population). Fewer on Earth =>
  // lower number => rarer, monotonically. The line orders (crossOrder x
  // intrinsicOrder) are kept everywhere as DESCRIPTIVE GEOMETRY — they tell you
  // a 4x7 and a 6x6 have different character even though they are equally rare —
  // but they no longer set the rarity tier.
  function rarityOrder(cross, intrinsic) {
    var pop = crossOnEarth(cross, intrinsic);
    if (!(pop > 0)) return (Number(cross) + Number(intrinsic)) / 2;   // defensive
    return 1 + Math.log(pop / 12) / Math.log(4);
  }

  // Finest order treated as a collectible. At order 14 there are ~50,000
  // within 50 km and 17% of all ground lies within the acceptance radius of
  // one — too common to mean anything. Order 12 puts that at 1.07%, which is
  // less than starpins. Tightening R would have been the wrong lever: R is
  // about GPS uncertainty and about not making anyone climb a fence, and it
  // should stay one rule for every kind of target.
  var COLLECTIBLE_FLOOR = 12;

  // order may be fractional: a crossing of a rare line and a common one sits
  // between the two, so its tier does too.
  //
  // cross/intrinsic (optional): when the caller knows the two crossing orders,
  // the count and spacing are computed with the SAME cross-aware model the
  // claim card and log use (crossCount / crossSpacingM), instead of the plain
  // intrinsic-order figure. Without them the old plain-order text is kept, so
  // nothing that did not pass them changes. This is the fix for the "the
  // celebration said 2 within 50 km / 196,610 on Earth but the log said 1
  // within 50 km / 101.9 km apart" disagreement: a 6x7 crossing is a quarter as
  // dense as order-7 vertices in general, and only the cross-aware model knew
  // that. The card is the source of truth; the celebration now agrees with it.
  function tierOf(order, degree, cross, intrinsic) {
    order = Math.round(Number(order) * 2) / 2;
    if (degree === 3) return {
      key: 'exceptional', label: 'one of only eight',
      rarity: 1, particles: 400,
      blurb: 'A three-cell vertex. There are eight on the planet, at every ' +
             'order, forever. They are worth no points at all.'
    };

    // Cross-aware figures when available, else the plain intrinsic-order ones.
    var haveCross = cross != null && intrinsic != null &&
                    isFinite(cross) && isFinite(intrinsic);
    // RARITY is population-derived when we have the orders; the passed-in `order`
    // (tierOrder = (c+i)/2) is only a fallback for callers without them. Buckets
    // and the exceptional gate read rOrd, so equal populations get equal tiers.
    var rOrd = haveCross ? rarityOrder(cross, intrinsic) : order;
    var within50 = haveCross ? crossCount(cross, intrinsic, 50) : nearbyCount(order, 50);
    function spacingText() {
      var m = haveCross ? crossSpacingM(cross, intrinsic) : spacingM(order);
      return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
    }

    var n = vertexCount(Math.round(order)), r;
    if (rOrd > COLLECTIBLE_FLOOR) return {
      key: 'commonplace', rarity: 0.04, particles: 0,
      label: 'about ' + within50.toLocaleString() + ' within 50 km of here',
      blurb: 'Order ' + order + ', one every ' + spacingText() + '. ' +
             'Logged, but too common to be worth a walk — try order ' +
             COLLECTIBLE_FLOOR + ' or coarser.'
    };
    if      (rOrd <= 6)  r = { key: 'exceptional', rarity: 1.00 };
    else if (rOrd <= 8)  r = { key: 'very rare',   rarity: 0.80 };
    else if (rOrd <= 10) r = { key: 'rare',        rarity: 0.58 };
    else if (rOrd <= 12) r = { key: 'uncommon',    rarity: 0.36 };
    else                 r = { key: 'everyday',    rarity: 0.16 };
    // Headline stays the impressive, correct on-Earth total. Only the LOCAL
    // density is made cross-aware, because that is the figure that was
    // contradicting the log (a 6x7 crossing is a quarter as dense near you as
    // order-7 vertices in general). "about 1" reads oddly, so the singular gets
    // its own phrasing.
    var localCount = haveCross
      ? (within50 <= 1 ? 'the only one within 50 km of here'
                       : 'about ' + within50.toLocaleString() + ' within 50 km')
      : 'about ' + within50.toLocaleString() + ' within 50 km';
    // Headline counts the SAME population the spacing describes. With the
    // crossing orders that is the crossing class (crossOnEarth); without them,
    // the plain intrinsic-order total. Never mix the two in one sentence.
    var onEarth = haveCross ? crossOnEarth(cross, intrinsic) : n;
    // Lead with the crossing GEOMETRY when we have it ("a 6x7 crossing"): that
    // is the find's character, and it is honest next to a population-derived
    // rarity. Without the orders, fall back to the mean order.
    var geom = haveCross
      ? 'A ' + Math.round(cross) + '×' + Math.round(intrinsic) + ' crossing'
      : 'Order ' + order;
    return {
      key: r.key, rarity: r.rarity,
      particles: Math.round(20 + r.rarity * 260),
      label: 'one of ' + onEarth.toLocaleString() + ' on Earth',
      blurb: geom + ', ' + localCount + ', ~' + spacingText() +
             ' apart. It is a corner at every finer order too, and always will be.'
    };
  }

  // ── how loud should the party be ──────────────────────────────────────────
  //
  // tierOf() sorts a vertex into five NAMED buckets, and the card prints those
  // names -- that is a semantic contract and is left exactly as it is. But the
  // named buckets are the wrong quantity to drive CONFETTI and SOUND off: they
  // flatten a continuous fact into five steps and, worse, saturate at the top,
  // so an order-6 crossing and an order-3 crossing throw the identical party.
  //
  // intensity() is a SEPARATE, continuous 0..1 read for the fanfare only. It is
  // additive: nothing outside celebrate() reads it, and tierOf/rarity/keys are
  // untouched. Two inputs, because both are already computed at the call site:
  //
  //   tierOrder   fractional coarseness. A visit's headline uses tierOrder, so
  //               a rare line crossing a common one is placed between the two.
  //   crossShare  the EXACT density of this crossing class (see crossShare()).
  //               Where it is known it sharpens the estimate; where it is not
  //               the tierOrder alone still gives a sane answer.
  //
  // Coarseness maps through the collectible band [EXCEPTIONAL_ORDER..FLOOR]:
  // order 12 (the commonplace edge) sits near the bottom, order 6 near the top,
  // and anything at or below EXCEPTIONAL_ORDER pins to 1. The curve is gentle
  // in the middle and steep at the rare end, because the whole point is to open
  // up the ceiling the five buckets had closed.
  var EXCEPTIONAL_ORDER = 7;   // tierOrder <= this earns the special treatment
  function intensity(tierOrder, degree, crossShare) {
    // The three-cell eight are off the scale by definition.
    if (degree === 3) return 1;
    var o = Number(tierOrder);
    if (!isFinite(o)) o = 14;
    // Below the exceptional line the party is already maxed; above the floor it
    // is a formality. Map the band between onto 0..1, coarse = high.
    var lo = EXCEPTIONAL_ORDER, hi = COLLECTIBLE_FLOOR;   // 7 .. 12
    var t = (hi - o) / (hi - lo);                          // 12->0, 7->1
    t = Math.max(0, Math.min(1, t));
    // Ease so the rare end climbs hardest.
    var base = Math.pow(t, 0.72);
    // A crossing scarcer than its own order deserves a nudge: crossShare 0.25
    // is the common 1-in-4 vertex, smaller is rarer. Fold in up to +0.15.
    var cs = (crossShare != null && isFinite(crossShare)) ? crossShare : 0.25;
    var sharp = Math.max(0, Math.min(1, (0.25 - cs) / 0.25)) * 0.15;
    return Math.max(0, Math.min(1, base + sharp * (1 - base)));
  }

  // The fanfare knobs, all derived from one intensity so they move together.
  // Kept out of celebrate() so a test can read them without a browser.
  function fanfareFor(intens, exceptional) {
    return {
      // Particle count opens WELL past the old 300 ceiling for the rarest.
      particles: Math.round(40 + intens * intens * 620) + (exceptional ? 160 : 0),
      // Spread velocity, so the rarest fill the screen rather than just adding
      // more confetti in the same patch.
      spread: 1 + intens * 1.6 + (exceptional ? 0.6 : 0),
      // Banner dwell, ms of body copy time. Rare finds linger.
      dwellMs: Math.round(3200 + intens * 4200),
      // Sound: extra shimmer octaves layered in, and a longer ring-out.
      shimmer: intens,                       // 0..1, was a hard 0.5 switch
      ringTail: 0.5 + intens * 1.3,
      exceptional: !!exceptional
    };
  }

  // Stars are not vertices, and their rarity is NOT vertex arithmetic. Feeding
  // a starpin a made-up HEALPix order produced sentences like "one every 398 m,
  // try order 12 or coarser" about a Gaia source — true of the lattice,
  // nonsense about a star.
  //
  // What the data actually supports here is OBSERVABILITY, and even that is
  // hedged: Gaia G is a broad passband, not a visual magnitude, and what you
  // can see depends on sky brightness, moon, altitude and eyes. So the wording
  // says "around" and never promises a sighting. No badge is minted here.
  function starTier(mag) {
    if (mag == null || !isFinite(mag)) return {
      key: 'unmeasured', rarity: 0.3, particles: 70,
      label: 'brightness unknown',
      blurb: 'No usable magnitude in the catalogue. The address is exact all the same.'
    };
    if (mag < 6.5) return {
      key: 'unaided', rarity: 1, particles: 300,
      label: 'G ≈ ' + mag.toFixed(1) + ' — around the unaided-eye limit',
      blurb: 'Only a few thousand stars on the whole sky are this bright, so ' +
             'their starpins are scattered thousands of kilometres apart. ' +
             'Whether you can actually see it depends on the sky, not the catalogue.'
    };
    if (mag < 10) return {
      key: 'binocular', rarity: 0.65, particles: 190,
      label: 'G ≈ ' + mag.toFixed(1) + ' — binocular range',
      blurb: 'Too faint for the unaided eye in most skies, easy in binoculars ' +
             'once you know where to point them.'
    };
    if (mag < 14) return {
      key: 'telescopic', rarity: 0.4, particles: 110,
      label: 'G ≈ ' + mag.toFixed(1) + ' — a small telescope',
      blurb: 'A backyard telescope will show it. You are standing on its address ' +
             'either way.'
    };
    return {
      key: 'deep', rarity: 0.22, particles: 60,
      label: 'G ≈ ' + mag.toFixed(1) + ' — camera or a serious telescope',
      blurb: 'Far too faint to see by eye. Its place on Earth is no less exact.'
    };
  }

  // ── sound ─────────────────────────────────────────────────────────────────

  function unlock() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    } catch (e) { return false; }
  }

  // Major pentatonic, in semitones. Quaternary digits are 0..3, so four of them.
  var PENT = [0, 2, 4, 7, 9, 12, 14, 16];

  // fan: the fanfareFor() object. Older callers may still pass a bare rarity
  // number; a shim below keeps that working.
  function ring(quaternaryDigits, order, fan) {
    if (!ctx || ctx.state !== 'running') return;
    if (typeof fan === 'number') fan = { shimmer: fan, ringTail: 0.5 + fan * 0.8,
                                         exceptional: false };
    fan = fan || { shimmer: 0.3, ringTail: 0.8, exceptional: false };
    var shimmer = fan.shimmer == null ? 0.3 : fan.shimmer;
    var tail = fan.ringTail == null ? 0.8 : fan.ringTail;

    var digits = String(quaternaryDigits || '0123').slice(-5).split('')
                   .map(function (d) { return parseInt(d, 10) || 0; });
    // Root drops an octave every six orders coarser. Rare sounds deeper.
    var root = 261.626 / Math.pow(2, (14 - order) / 6);
    var t0 = ctx.currentTime + 0.01;
    var master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(sink());
    master.gain.setValueAtTime(0.28 + shimmer * 0.06, t0);

    // A sustained low drone ONLY for the exceptional — the sound-floor of the
    // special treatment, so the rarest are audibly a different event.
    if (fan.exceptional) {
      var drone = ctx.createOscillator(), dg = ctx.createGain();
      drone.type = 'sine'; drone.frequency.value = root / 2;
      dg.gain.setValueAtTime(0.0001, t0);
      dg.gain.exponentialRampToValueAtTime(0.12, t0 + 0.25);
      dg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2 + tail);
      drone.connect(dg); dg.connect(sink());
      drone.start(t0); drone.stop(t0 + 2 + tail);
    }

    // Shimmer used to be a hard on/off at rarity 0.5. Now the number of layered
    // octaves rises with intensity: the fundamental always sounds; the octave
    // fades in from ~0.35; the double-octave only for the genuinely rare.
    var layers = [{ mult: 1, type: 'sine',     peak: 0.22, gate: 0 },
                  { mult: 2, type: 'triangle', peak: 0.10, gate: 0.35 },
                  { mult: 4, type: 'triangle', peak: 0.05, gate: 0.7 }];

    digits.forEach(function (d, i) {
      var when = t0 + i * 0.075;
      var semis = PENT[(d + i) % PENT.length];
      layers.forEach(function (L) {
        if (shimmer < L.gate) return;
        // Fade the layer in over its gate..gate+0.25 window rather than popping.
        var lvl = L.peak * Math.max(0, Math.min(1, (shimmer - L.gate) / 0.25 || 1));
        if (L.gate === 0) lvl = L.peak;
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = L.type;
        o.frequency.value = root * L.mult * Math.pow(2, semis / 12);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(lvl, when + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.55 + tail);
        o.connect(g); g.connect(master);
        o.start(when); o.stop(when + 1.2 + tail);
      });
    });
  }

  // ── the starpin lead: four bars of Dorian ────────────────────────────────
  //
  // A cornerstone gets a four-note arpeggio. A starpin gets a TUNE, because a
  // star gave you an address and you went there.
  //
  //   * four bars of 4/4 at 112 bpm, melody line only
  //   * Dorian, and every degree of it sounds at least once
  //   * detuned saws through a resonant filter, into a dotted-eighth delay
  //     with feedback — the 1983 lead patch, and the cross-rhythm between
  //     dotted eighths and straight eighths is the whole character of it
  //
  // Deterministic: the same source_id always plays the same tune, so a star's
  // melody is as much its own as its coordinates.

  var DORIAN = [0, 2, 3, 5, 7, 9, 10];        // i ii bIII IV V vi bVII
  var BPM = 112;

  function seededRng(str) {
    var h = 2166136261 >>> 0, t = String(str || 'starpin');
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return function () {
      h ^= h << 13; h >>>= 0; h ^= h >> 17; h ^= h << 5; h >>>= 0;
      return h / 4294967296;
    };
  }

  // 32 eighth-note slots. Returns [{slot, semis, dur}] with every Dorian
  // degree guaranteed present.
  function composeDorian(seed) {
    var rng = seededRng(seed);
    var SLOTS = 32, chosen = [], used = {};

    // Slot 0 always sounds: a tune that starts on a rest sounds like a bug.
    var picks = [0];
    while (picks.length < 19) {
      var s = Math.floor(rng() * SLOTS);
      // favour on-beat and the and-of-two; skip the last slot so it can ring
      if (s === SLOTS - 1) continue;
      if (picks.indexOf(s) === -1) picks.push(s);
    }
    picks.sort(function (a, b) { return a - b; });

    // Guarantee the whole mode: seven of the picked slots are dealt one
    // degree each, shuffled, before anything else is chosen.
    var order = DORIAN.slice();
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1)), tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    var seats = picks.slice();
    for (var k = seats.length - 1; k > 0; k--) {
      var m = Math.floor(rng() * (k + 1)), t2 = seats[k]; seats[k] = seats[m]; seats[m] = t2;
    }
    var assigned = {};
    order.forEach(function (deg, idx) { assigned[seats[idx]] = deg; used[deg] = 1; });

    var last = order[0];
    picks.forEach(function (slot) {
      var semis;
      if (assigned[slot] != null) { semis = assigned[slot]; }
      else {
        // stepwise motion most of the time, with the occasional leap
        var li = DORIAN.indexOf(last);
        var step = rng() < 0.72 ? (rng() < 0.5 ? -1 : 1) : (rng() < 0.5 ? -2 : 3);
        var ni = Math.max(0, Math.min(DORIAN.length - 1, li + step));
        semis = DORIAN[ni];
      }
      last = semis;
      // lift the top of the phrase an octave now and then
      var oct = (rng() < 0.16 && slot > 8) ? 12 : 0;
      chosen.push({ slot: slot, semis: semis + oct });
    });

    // Each note rings until the next one, capped, so the delay does the rest.
    for (var n = 0; n < chosen.length; n++) {
      var next = (n + 1 < chosen.length) ? chosen[n + 1].slot : SLOTS;
      chosen[n].dur = Math.min(3, next - chosen[n].slot);
    }
    return chosen;
  }

  function playDorianLead(seed, rootHz) {
    if (!ctx || ctx.state !== 'running') return 0;
    var eighth = 60 / BPM / 2;
    var dotted = eighth * 1.5;
    var notes = composeDorian(seed);
    var t0 = ctx.currentTime + 0.06;
    var root = rootHz || 261.626;

    var out = ctx.createGain(); out.gain.value = 0.9; out.connect(sink());

    // dotted-eighth delay with feedback — the signature
    var delay = ctx.createDelay(2.0); delay.delayTime.value = dotted;
    var fb = ctx.createGain(); fb.gain.value = 0.38;
    var wet = ctx.createGain(); wet.gain.value = 0.34;
    var damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2600;
    delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(out);

    var bus = ctx.createGain(); bus.gain.value = 0.26;
    bus.connect(out); bus.connect(delay);

    notes.forEach(function (n) {
      var when = t0 + n.slot * eighth;
      var len = Math.max(0.16, n.dur * eighth * 0.92);
      var hz = root * Math.pow(2, n.semis / 12);

      var amp = ctx.createGain();
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass'; flt.Q.value = 6;
      flt.frequency.setValueAtTime(Math.min(9000, hz * 9), when);
      flt.frequency.exponentialRampToValueAtTime(Math.max(320, hz * 2.4), when + len * 0.7);

      amp.gain.setValueAtTime(0.0001, when);
      amp.gain.exponentialRampToValueAtTime(0.55, when + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.22, when + len * 0.45);
      amp.gain.exponentialRampToValueAtTime(0.0001, when + len);

      [[0, 'sawtooth', 1], [7, 'sawtooth', 0.85], [-1200, 'square', 0.28]]
        .forEach(function (v) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = v[1];
          o.frequency.value = hz;
          o.detune.value = v[0];
          g.gain.value = v[2];
          o.connect(g); g.connect(flt);
          o.start(when); o.stop(when + len + 0.12);
        });
      flt.connect(amp); amp.connect(bus);
    });

    return 32 * eighth;                          // seconds of music
  }

  // ── the culmination run ───────────────────────────────────────────────────
  //
  // An ascending arpeggio derived from WHERE YOU ARE, climaxing in a chord at
  // the instant of culmination. The run-up must be *this place's*, not a
  // generic one, so the intervals come from the HEALPix quaternary digits of
  // the spot -- the same digits `ring()` already sonifies, and the same idea
  // as every other Geosonify sonification.
  //
  // Each digit 0..3 is a step of 1..4 scale degrees, so the line always rises
  // and its shape is the address. Two people a kilometre apart hear different
  // run-ups; the same person at the same starpin hears the same one every time.
  //
  // Returns [{ t, cents }] with t in SECONDS RELATIVE TO CULMINATION, negative
  // before it. Separated from the audio so it can be tested without a
  // browser -- the timing is the part that has to be right.
  /*
    v0.3 (29 Nov 2026): THE CARD'S OWN NOTES, EACH ONCE. The run plays every
    note of the scale it is given (the music card's: Dorian for Starpin, the
    active card for the sky's ♪ Hear it) exactly once, rising: the place's
    digits choose which note it starts on, and it climbs through the whole set
    into the next octave. No closing chord. About 0.3 s a note (shorter on
    cards with many notes, so a run stays under about 3 s), with a lilt the
    digits set: the same place always sounds the same, and two places differ
    in their starting note, their lilt, or both. Plucked music-box voices.
  */
  var NOTE_GAP = 0.3, RUN_MAX = 3.0;
  function composeCulminationRun(quaternary, scaleId, runSeconds) {
    var digits = String(quaternary || '0123').replace(/[^0-3]/g, '');
    if (!digits) digits = '0123';
    digits = digits.slice(-12);

    var sc = null;
    try { sc = G.GeoScales && G.GeoScales.get(scaleId || 'dorian'); } catch (e) {}
    var cents = (sc && sc.cents) || [0, 200, 300, 500, 700, 900, 1000];   // Dorian
    var tonicPc = (sc && sc.tonicPc) || 0;
    // The card's notes as pitches above its tonic, each once, low to high.
    var pcs = [];
    cents.forEach(function (c) { var v = ((c % 1200) + 1200) % 1200; if (pcs.indexOf(v) < 0) pcs.push(v); });
    pcs.sort(function (x, y) { return x - y; });
    var n = pcs.length;

    var sum = 0;
    for (var d = 0; d < digits.length; d++) sum += Number(digits.charAt(d)) * (d + 1);
    var start = sum % n;                                     // the place's first note
    var gap = runSeconds ? runSeconds / Math.max(1, n - 1) : Math.min(NOTE_GAP, RUN_MAX / Math.max(1, n - 1));

    // Times back from the instant: the last note lands on 0. Each gap is
    // stretched or shortened by up to a fifth by a digit (the lilt).
    var gaps = [];
    for (var g = 0; g < n - 1; g++) gaps.push(gap * (1 + 0.2 * (Number(digits.charAt(g % digits.length)) - 1.5) / 1.5));
    var notes = [], t = -gaps.reduce(function (x, y) { return x + y; }, 0);
    for (var k = 0; k < n; k++) {
      var i = start + k, oct = 5 + Math.floor(i / n);        // from about middle C
      notes.push({ t: k === n - 1 ? 0 : t, cents: tonicPc * 100 + pcs[i % n] + 1200 * oct });
      if (k < n - 1) t += gaps[k];
    }
    return { notes: notes, chord: [], twinkles: [], runSeconds: -notes[0].t };
  }

  // Schedules the run so its last note sounds AT culmination. msUntil is measured
  // fresh by the caller against the recomputed culmination time -- the sidereal
  // day is 23h56m04s and a cached countdown drifts four minutes a day.
  function playCulminationRun(quaternary, scaleId, msUntil) {
    if (!ctx || ctx.state !== 'running') return 0;
    var plan = composeCulminationRun(quaternary, scaleId);
    var zero = ctx.currentTime + Math.max(0.05, msUntil / 1000);

    var out = ctx.createGain(); out.gain.value = 0.9; out.connect(sink());
    // A short slapback, for sparkle rather than drama.
    var delay = ctx.createDelay(1.0); delay.delayTime.value = 0.09;
    var fb = ctx.createGain(); fb.gain.value = 0.18;
    var wet = ctx.createGain(); wet.gain.value = 0.22;
    var damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 6000;
    delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(out);
    var bus = ctx.createGain(); bus.gain.value = 0.34;
    bus.connect(out); bus.connect(delay);

    // A plucked music-box voice: a sine with soft overtones at 2x and 3x, a
    // tiny downward "bloop" into the pitch, and a quick decay.
    function voice(hz, when, len, gain) {
      var amp = ctx.createGain();
      amp.gain.setValueAtTime(0.0001, when);
      amp.gain.exponentialRampToValueAtTime(gain, when + 0.004);
      amp.gain.exponentialRampToValueAtTime(0.0001, when + len);
      [[1, 'sine', 1], [2, 'triangle', 0.22], [3, 'sine', 0.08]].forEach(function (v) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        var f = hz * v[0];
        o.type = v[1];
        o.frequency.setValueAtTime(f * 1.03, when);
        o.frequency.exponentialRampToValueAtTime(f, when + 0.03);
        g.gain.value = v[2];
        o.connect(g); g.connect(amp);
        o.start(when); o.stop(when + len + 0.05);
      });
      amp.connect(bus);
    }

    var hzOf = (G.GeoScales && G.GeoScales.centsToHz) ||
               function (c) { return 440 * Math.pow(2, (c - 6900) / 1200); };

    plan.notes.forEach(function (nt, i) {
      var when = zero + nt.t;
      if (when <= ctx.currentTime) return;                 // late arrival: skip, never rush
      var last = i === plan.notes.length - 1;
      voice(hzOf(nt.cents), when, last ? 1.1 : 0.4, last ? 0.55 : 0.5);   // the last note rings
    });
    return zero;
  }

  /*
    v0.5 (30 Nov 2026): A PLACE'S CODE ON A MUSIC CARD, PLAYED AS ON EARTH.
    `code` is the place's music code as the card shows it ("EF,DB,CA,…");
    each comma-separated group is ONE OCTAVE, as the Earth engine voices it
    (audio-service.js setMusicalCode: group i in octave i, through its octave
    compression and transpose; opts.octaveOf overrides). Played with the
    signature's voice, echo and hall (composePlaceSteps / playPlan): the sky's
    ♪ Hear it uses this, so a star's location sounds as a place on Earth does.
  */
  function composePlaceCode(code, scaleId, opts) {
    opts = opts || {};
    var GS = G.GeoScales, sid = scaleId || 'cmajor';
    if (!GS || !GS.get(sid)) return { code: [], notes: [], seconds: 0 };
    var groups = String(code || '').split(',').map(function (g) { return g.trim(); }).filter(Boolean);
    var steps = groups.map(function (g) { return { token: g, symbols: GS.tokenize(sid, g) || [] }; });
    var octaveOf = opts.octaveOf || function (i) { return i; };
    return composePlaceSteps(steps, { cents: function (sym, oct) { return GS.centsFor(sid, sym, oct); } },
                             opts.seed || String(code), octaveOf);
  }
  function playPlaceCode(code, scaleId, opts) {
    if (!ctx || ctx.state !== 'running') return 0;
    return playPlan(composePlaceCode(code, scaleId, opts), ctx.currentTime + 0.06);
  }
  /*
    Starpin's culmination (v0.5): the signature of where you stand, scheduled
    so its last note sounds AT culmination (msUntil from now). Notes already
    past when it is armed late are skipped.
  */
  function playCulminationSignature(lat, lon, msUntil, seed) {
    if (!ctx || ctx.state !== 'running') return 0;
    var plan = composeSignature(lat, lon, seed || 'culmination', 'grand');
    if (!plan.notes.length) return 0;
    var lastT = plan.notes[plan.notes.length - 1].t;
    var t0 = ctx.currentTime + Math.max(0.05, msUntil / 1000) - lastT;
    playPlan(plan, t0);
    return t0 + lastT;
  }

  function blip(good) {                                   // arrival, not logging
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime + 0.01;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(good ? 660 : 330, t);
    o.frequency.exponentialRampToValueAtTime(good ? 990 : 300, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + 0.3);
  }

  // ── the pulse: proximity you can feel ─────────────────────────────────────
  //
  // The magnet feeling. Ticks get faster and higher as you close in, and at
  // arrival they fuse into a steady shimmer — the sensation of an invisible
  // thing having presence.
  //
  // PLATFORM TRUTH: navigator.vibrate() does not exist in Safari on iOS, so on
  // an iPhone this is audio only. Haptics are layered on where the platform
  // allows rather than assumed. Audio is the channel that works everywhere,
  // which is also the right channel for a sonification app.

  var pulse = { on: false, timer: null, lastD: null, arrived: false };

  function tick(freq, dur, gain) {
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime + 0.005;
    var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 2;
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain == null ? 0.07 : gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.05));
    o.connect(f); f.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + (dur || 0.05) + 0.05);
  }

  function buzz(ms) {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms);
    } catch (e) {}
  }

  function schedulePulse() {
    if (!pulse.on) return;
    var d = pulse.lastD, R = pulse.R || 92.77;
    if (d == null || d > 4 * R) {                  // out of range: say nothing
      pulse.timer = setTimeout(schedulePulse, 700);
      return;
    }
    var ratio = Math.max(0, Math.min(1, d / (4 * R)));
    if (pulse.arrived) {
      tick(1180, 0.10, 0.045);                     // fused shimmer, no gaps
      buzz(12);
      pulse.timer = setTimeout(schedulePulse, 110);
      return;
    }
    tick(300 + (1 - ratio) * 780, 0.045, 0.06);
    buzz(10);
    pulse.timer = setTimeout(schedulePulse, 95 + ratio * ratio * 1500);
  }

  function setPulse(on) {
    pulse.on = !!on;
    if (pulse.timer) { clearTimeout(pulse.timer); pulse.timer = null; }
    if (pulse.on) { unlock(); schedulePulse(); }
    return pulse.on;
  }
  function pulseEnabled() { return pulse.on; }

  // True only where the platform actually has a vibration API. iOS Safari does
  // not, and pretending otherwise would make the feature look broken.
  function hapticsAvailable() {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  // ── styles ────────────────────────────────────────────────────────────────

  var CSS = [
    '.spf-prox{display:flex;flex-direction:column;align-items:center;gap:.35rem;',
    '  padding:.75rem 0}',
    '.spf-ring{position:relative;width:min(56vw,190px);aspect-ratio:1;',
    '  display:grid;place-items:center}',
    '.spf-ring i{position:absolute;border-radius:50%;display:block;',
    '  transition:width .45s cubic-bezier(.2,.8,.2,1),height .45s cubic-bezier(.2,.8,.2,1),',
    '  background-color .45s,box-shadow .45s,opacity .45s}',
    '.spf-halo{width:100%;height:100%;background:currentColor;opacity:.10}',
    '.spf-you{width:14%;height:14%;background:currentColor;opacity:.9}',
    '.spf-word{font-size:.95rem;font-weight:600;text-align:center;line-height:1.25}',
    '.spf-dial{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}',
    '.spf-dial g{transition:transform .35s cubic-bezier(.2,.8,.2,1)}',
    '.spf-card,.spf-card-n{font-family:"SF Mono",ui-monospace,monospace;font-size:8px;',
    '  font-weight:600;fill:currentColor;opacity:.5}',
    '.spf-card-n{opacity:.95;font-size:9.5px}',
    '.spf-here .spf-dial{opacity:.35}',
    '.spf-sub{font-size:.75rem;opacity:.7;font-family:"SF Mono",ui-monospace,monospace}',
    '.spf-here .spf-word{font-size:1.15rem}',
    // the other needle's reading: its own colour at FULL opacity (a 55% green
    // is ~2:1 on the light surface, unreadable outdoors), smaller and lighter.
    '.spf-alt{margin-top:.2rem;text-align:center;font-size:.74rem;font-weight:500;line-height:1.3}',
    '.spf-alt span{display:block}',
    '@keyframes spf-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}',
    '.spf-here .spf-halo{animation:spf-pulse 1.8s ease-in-out infinite;opacity:.22}',
    '.spf-banner{position:fixed;left:50%;top:22%;transform:translate(-50%,-8px);',
    '  z-index:9999;max-width:min(90vw,22rem);padding:1.1rem 1.25rem;border-radius:16px;',
    '  background:var(--ios-card,#fff);color:var(--ios-text,#000);text-align:center;',
    '  box-shadow:0 18px 50px rgba(0,0,0,.28);opacity:0;pointer-events:none;',
    '  transition:opacity .28s,transform .28s}',
    '.spf-banner.on{opacity:1;transform:translate(-50%,0)}',
    '.spf-kicker{font-size:.6rem;letter-spacing:.16em;text-transform:uppercase;',
    '  opacity:.6;margin-bottom:.35rem}',
    '.spf-name{font-family:"SF Mono",ui-monospace,monospace;font-size:1.05rem;',
    '  font-weight:600;word-break:break-all;line-height:1.3}',
    '.spf-rare{margin-top:.5rem;font-size:.82rem;font-weight:600}',
    '.spf-blurb{margin-top:.4rem;font-size:.72rem;opacity:.7;line-height:1.45}',
    '.spf-canvas{position:fixed;inset:0;z-index:9998;pointer-events:none}',
    // Exceptional find: a gold radial bloom that ordinary bags never get.
    '.spf-flash{position:fixed;inset:0;z-index:9997;pointer-events:none;opacity:0;',
    '  background:radial-gradient(circle at 50% 34%,',
    '    rgba(220,201,73,.55),rgba(205,136,98,.22) 38%,transparent 68%);',
    '  transition:opacity .5s ease-out}',
    '.spf-flash.on{opacity:1}',
    // The banner leans gold when the find is exceptional.
    '.spf-banner.spf-exceptional{box-shadow:0 18px 60px rgba(180,140,20,.42),',
    '  0 0 0 1px rgba(220,201,73,.5) inset}',
    '.spf-banner.spf-exceptional .spf-kicker{opacity:.9;color:var(--kakapo-gold,#8a6d12)}',
    '@media (prefers-reduced-motion:reduce){',
    '  .spf-ring i{transition:none}.spf-here .spf-halo{animation:none}',
    '  .spf-flash{transition:opacity .25s}',
    '  .spf-banner{transition:opacity .2s}}'
  ].join('');

  function injectCss(doc) {
    if (doc.getElementById(CSS_ID)) return;
    var st = doc.createElement('style');
    st.id = CSS_ID; st.textContent = CSS;
    doc.head.appendChild(st);
  }

  function reduced(doc) {
    try { return doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }

  // ── the proximity ring ────────────────────────────────────────────────────

  // Multiple targets on one dial, with cardinal marks so an arrow is never
  // mistaken for "up is where I am facing".
  //
  //   heading == null  -> the dial is a MAP: north is up, arrows are true
  //                       bearings, and N/E/S/W sit where they always sit.
  //   heading given    -> the dial is a COMPASS: everything counter-rotates by
  //                       the device heading, so an arrow points at the thing.
  //
  // Without the letters the first mode is a lie by omission, because a bearing
  // arrow on a screen looks exactly like a compass needle.
  function proximity(container, opts) {
    opts = opts || {};
    var doc = container.ownerDocument || document;
    injectCss(doc);
    var NS = 'http://www.w3.org/2000/svg';

    var wrap = doc.createElement('div'); wrap.className = 'spf-prox';
    var ring = doc.createElement('div'); ring.className = 'spf-ring';
    var halo = doc.createElement('i');   halo.className = 'spf-halo';
    var you  = doc.createElement('i');   you.className  = 'spf-you';
    ring.appendChild(halo); ring.appendChild(you);

    var dial = doc.createElementNS(NS, 'svg');
    dial.setAttribute('viewBox', '0 0 100 100');
    dial.setAttribute('class', 'spf-dial');
    var rose = doc.createElementNS(NS, 'g');            // rotates in compass mode
    dial.appendChild(rose);
    var labels = [];
    [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(function (c) {
      var a = (c[1] - 90) * Math.PI / 180;
      var x = 50 + Math.cos(a) * 44, y = 50 + Math.sin(a) * 44;
      var t = doc.createElementNS(NS, 'text');
      t.setAttribute('x', x.toFixed(2));
      t.setAttribute('y', (y + 2.6).toFixed(2));
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('class', c[0] === 'N' ? 'spf-card-n' : 'spf-card');
      t.textContent = c[0];
      rose.appendChild(t);
      // The rose turns; the letters must not. A sideways or upside-down "S" is
      // unreadable exactly when you most need to read it.
      labels.push({ el: t, x: x, y: y });
    });
    var arrows = doc.createElementNS(NS, 'g');
    rose.appendChild(arrows);
    ring.appendChild(dial);

    var word = doc.createElement('div'); word.className = 'spf-word';
    var sub  = doc.createElement('div'); sub.className  = 'spf-sub';
    var alt  = doc.createElement('div'); alt.className  = 'spf-alt';
    wrap.appendChild(ring); wrap.appendChild(word); wrap.appendChild(sub);
    wrap.appendChild(alt);
    container.appendChild(wrap);

    var wasHere = false;
    var ARRIVE_FLOOR_M = 15;      // how close counts as "on it"
    var ARRIVE_MAX_ACC = 30;      // a fix worse than this cannot claim arrival

    function drawArrows(targets, heading) {
      while (arrows.firstChild) arrows.removeChild(arrows.firstChild);
      rose.setAttribute('transform',
        heading == null ? '' : 'rotate(' + (-heading).toFixed(1) + ' 50 50)');
      labels.forEach(function (l) {
        l.el.setAttribute('transform', heading == null ? ''
          : 'rotate(' + heading.toFixed(1) + ' ' + l.x.toFixed(2) + ' ' + l.y.toFixed(2) + ')');
      });
      targets.forEach(function (t, i) {
        if (t.bearingDeg == null) return;
        var g = doc.createElementNS(NS, 'g');
        g.setAttribute('transform', 'rotate(' + t.bearingDeg.toFixed(1) + ' 50 50)');
        if (t.thin) { drawThin(g, t); arrows.appendChild(g); return; }
        var p = doc.createElementNS(NS, 'path');
        // A thin needle (thin-needle-v1) is full length and narrow, so it is
        // told from a thick one by width alone, not by colour.
        var scale = (t.primary || t.thin) ? 1 : 0.72;
        var tip = 50 - 26 * scale, base = 50 - 4 * scale;
        var half = (t.thin ? 3.4 : 8.5) * scale, notch = t.thin ? 2 : 5 * scale;
        p.setAttribute('d', 'M50 ' + tip + ' L' + (50 + half) + ' ' + base +
                            ' L50 ' + (base - notch) + ' L' + (50 - half) + ' ' + base + ' Z');
        p.setAttribute('fill', t.colour || 'currentColor');
        p.setAttribute('opacity', t.primary ? '1' : t.thin ? '.6' : '.55');
        // The active arrow sits on a tinted disc in its own colour, so without
        // an outline it can vanish into the very fill that marks it active.
        if (t.primary) {
          p.setAttribute('stroke', 'rgba(0,0,0,.75)');
          p.setAttribute('stroke-width', '1.1');
          p.setAttribute('stroke-linejoin', 'round');
        }
        g.appendChild(p);
        arrows.appendChild(g);
      });
    }

    // The thin needle (thin-needle-v1). First drawn as a narrow, translucent
    // copy of the thick arrow in the same green: on the green proximity disc
    // it all but vanished (field test, 12 Nov 2026). Now it is a long shaft
    // with a hollow diamond head -- the readout's own glyph -- reaching out
    // past the disc into the pale rim, so its tip is always on pale ground.
    // A light under-stroke and a dark over-stroke keep it legible on both the
    // disc and the rim, in light and dark themes alike.
    function drawThin(g, t) {
      var shaft = 'M50 44 L50 21', head = 'M50 11 L53.2 16.5 L50 22 L46.8 16.5 Z';
      [['rgba(255,255,255,.8)', 3.4], [t.primary ? '#1f2a0b' : '#3C5117', 1.5]].forEach(function (st) {
        var a = doc.createElementNS(NS, 'path');
        a.setAttribute('d', shaft + ' ' + head);
        a.setAttribute('fill', 'none');
        a.setAttribute('stroke', st[0]);
        a.setAttribute('stroke-width', String(st[1]));
        a.setAttribute('stroke-linejoin', 'round');
        a.setAttribute('stroke-linecap', 'round');
        g.appendChild(a);
      });
      var f = doc.createElementNS(NS, 'path');
      f.setAttribute('d', head);
      f.setAttribute('fill', t.colour || 'currentColor');
      f.setAttribute('opacity', t.primary ? '1' : '.85');
      g.appendChild(f);
      // the outline again on top, so the fill does not eat its inner half
      var o = doc.createElementNS(NS, 'path');
      o.setAttribute('d', head);
      o.setAttribute('fill', 'none');
      o.setAttribute('stroke', t.primary ? '#1f2a0b' : '#3C5117');
      o.setAttribute('stroke-width', '1.5');
      o.setAttribute('stroke-linejoin', 'round');
      g.appendChild(o);
    }

    // targets: [{ key, label, colour, result, bearingDeg, primary }]
    // heading: device heading in degrees, or null for a north-up map dial.
    // A target may carry altLabel; every non-primary target that does gets a
    // reading line under the main one ("\u25C7 180 m SW \u00B7 corner"), in its colour.
    function fmtM(d) { return d < 1000 ? d.toFixed(0) + ' m' : (d / 1000).toFixed(2) + ' km'; }
    function drawAlt(targets) {
      while (alt.firstChild) alt.removeChild(alt.firstChild);
      targets.forEach(function (t) {
        if (t.primary || !t.altLabel || !t.result || t.result.distanceM == null) return;
        var sp = doc.createElement('span');
        sp.style.color = t.colour || 'inherit';
        sp.textContent = (t.thin ? '\u25C7 ' : '\u25C6 ') + fmtM(t.result.distanceM) +
          (t.compassText ? ' ' + t.compassText : '') + ' \u00B7 ' + t.altLabel;
        alt.appendChild(sp);
      });
    }
    function update(targets, heading) {
      targets = [].concat(targets || []).filter(Boolean);
      if (!targets.length) {
        word.textContent = 'no fix yet'; sub.textContent = '';
        drawAlt([]);
        drawArrows([], heading); return false;
      }
      if (!targets.some(function (t) { return t.primary; })) targets[0].primary = true;
      var main = targets.filter(function (t) { return t.primary; })[0];
      var r = main.result || {};
      drawArrows(targets, heading);
      drawAlt(targets);
      if (r.distanceM == null) { word.textContent = 'no fix yet'; sub.textContent = ''; return false; }

      var d = r.distanceM, a = r.accuracyM, R = r.radiusM || 92.77;
      var acc = (a == null) ? Infinity : a;
      var arrived = d <= ARRIVE_FLOOR_M && acc <= ARRIVE_MAX_ACC;
      var withinError = !arrived && d <= acc;
      var accepted = r.verdict === 'well-supported';

      var frac = Math.max(0.08, Math.min(1, (4 * R - d) / (4 * R)));
      you.style.width = you.style.height = (10 + frac * 76) + '%';
      wrap.style.setProperty('--spf-accent', main.colour || 'var(--kakapo-bark,#775B24)');

      if (arrived) {
        wrap.classList.add('spf-here');
        wrap.style.color = 'var(--kakapo-moss,#7D9D33)';
        word.textContent = 'You’re standing on it';
        sub.textContent = accepted ? 'well-supported' : r.verdict;
      } else if (withinError) {
        wrap.classList.remove('spf-here');
        wrap.style.color = main.colour || 'var(--kakapo-bark,#775B24)';
        word.textContent = 'Within device error';
        sub.textContent = d.toFixed(0) + ' m away, fix ±' + acc.toFixed(0) + ' m';
      } else {
        wrap.classList.remove('spf-here');
        wrap.style.color = main.colour || 'var(--kakapo-lichen,#CED38C)';
        word.textContent = (d < 1000 ? d.toFixed(0) + ' m' : (d / 1000).toFixed(2) + ' km') +
                           (main.compassText ? ' ' + main.compassText : '');
        sub.textContent = accepted ? 'already close enough to count'
                        : r.verdict === 'fix-too-coarse' ? 'your fix is too rough to tell'
                        : r.verdict === 'compatible' ? 'might already count — get closer to be sure'
                        : 'keep going';
      }

      pulse.lastD = d; pulse.R = R; pulse.arrived = arrived;
      if (arrived && !wasHere) {
        blip(true);
        try { if (doc.defaultView.navigator.vibrate) doc.defaultView.navigator.vibrate(30); }
        catch (e) {}
      }
      wasHere = arrived;
      return arrived;
    }

    return { update: update, el: wrap,
             destroy: function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); } };
  }

  // ── confetti ──────────────────────────────────────────────────────────────

  function confetti(doc, count, spread) {
    spread = spread || 1;
    var w = doc.defaultView;
    var cv = doc.createElement('canvas');
    cv.className = 'spf-canvas';
    var dpr = w.devicePixelRatio || 1;
    cv.width = w.innerWidth * dpr; cv.height = w.innerHeight * dpr;
    cv.style.width = w.innerWidth + 'px'; cv.style.height = w.innerHeight + 'px';
    doc.body.appendChild(cv);
    var g = null;
    try { g = cv.getContext('2d'); } catch (e) {}
    if (!g) { if (cv.parentNode) cv.parentNode.removeChild(cv); return; }
    g.scale(dpr, dpr);

    var COLS = ['#7D9D33', '#CED38C', '#DCC949', '#BCA888', '#CD8862', '#775B24'];
    var cx = w.innerWidth / 2, cy = w.innerHeight * 0.3, ps = [];
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 9) * spread;
      ps.push({ x: cx, y: cy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4 * spread,
                r: 2 + Math.random() * 4, c: COLS[i % COLS.length],
                rot: Math.random() * 6.3, vr: (Math.random() - .5) * .4, life: 1 });
    }
    var t0 = w.performance ? w.performance.now() : Date.now();
    (function frame(now) {
      var el = ((now || Date.now()) - t0) / 1000;
      g.clearRect(0, 0, w.innerWidth, w.innerHeight);
      var alive = 0;
      ps.forEach(function (p) {
        p.vy += 0.28; p.vx *= 0.995;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        p.life = Math.max(0, 1 - el / 2.6);
        if (p.life <= 0) return;
        alive++;
        g.save(); g.globalAlpha = p.life; g.translate(p.x, p.y); g.rotate(p.rot);
        g.fillStyle = p.c; g.fillRect(-p.r, -p.r * .6, p.r * 2, p.r * 1.2);
        g.restore();
      });
      if (alive) w.requestAnimationFrame(frame);
      else if (cv.parentNode) cv.parentNode.removeChild(cv);
    })(t0);
  }

  // A one-off gold vignette/flash for the exceptional. Motion, so it is skipped
  // entirely under prefers-reduced-motion (the caller gates it).
  function flash(doc) {
    var w = doc.defaultView;
    var fl = doc.createElement('div');
    fl.className = 'spf-flash';
    doc.body.appendChild(fl);
    w.requestAnimationFrame(function () { fl.classList.add('on'); });
    w.setTimeout(function () {
      fl.classList.remove('on');
      w.setTimeout(function () { if (fl.parentNode) fl.parentNode.removeChild(fl); }, 900);
    }, 1400);
  }

  // ── the starpin signature ────────────────────────────────────────────────
  //
  // A starpin's sound is WHERE IT IS. Its ground address (dec as latitude, RA
  // as longitude) is written as a Geosonify Dorian code -- the same recursive
  // 7x7 grid the Dorian card uses, rows counted down from the north, columns
  // across from the west, no passphrase -- and EVERY note of that code is
  // played, coarse step low, fine step high, one octave per step.
  //
  //   steps   7  (cells ~24 x 35 m at Christchurch, a third of the 92.8 m
  //              visit radius; octaves 1..7)
  //   feel    "straight": every note in quick even 16ths at 112 bpm, the saw
  //           lead patch, each note panned by where the point lies east-west
  //           inside that step's cell
  //   space   ping-pong dotted-eighth echo and a hall, both deterministic
  //
  // The source_id seeds ONLY the order of the notes inside each step (rising
  // most often, sometimes falling or from the middle). Nothing is dropped, so
  // the code can be read back from the sound. Chosen by ear on the
  // starpin-signatures test page, 9 Oct 2026.
  var SIG = { scale: 'dorian', steps: 7, width: 0.85, echo: 0.34, hall: 0.38,
              gap: 0.6, len: 1.4, gain: 0.42 };
  // Frozen Dorian card data (geosonify-scales-v1.js). Used only if GeoScales
  // is not on the page, so the signature never goes silent for want of it.
  var DORIAN_FALLBACK = {
    symbols: ['C','D','Eb','F','G','A','Bb'],
    cents: [0, 200, 300, 500, 700, 900, 1000], tonicPc: 0,
    grid: [
      ['CC,','CD,','CEb,','CF,','CG,','CA,','CBb,'],
      ['CDBb,','DD,','DEb,','DF,','DG,','DA,','DBb,'],
      ['CEbG,','DEbG,','EbEb,','EbF,','EbG,','EbA,','EbBb,'],
      ['CFG,','DFG,','EbFG,','FF,','FG,','FA,','FBb,'],
      ['CDG,','DGBb,','EbGBb,','FGBb,','GG,','GA,','GBb,'],
      ['CDA,','DFA,','EbFA,','CFA,','CGA,','AA,','ABb,'],
      ['CEbBb,','DFBb,','EbFBb,','CFBb,','CGBb,','CABb,','BbBb,']
    ]
  };
  function sigScale() {
    var GS = G.GeoScales, sc = GS && GS.get && GS.get(SIG.scale);
    if (sc && GS.gridFor(SIG.scale)) return {
      grid: GS.gridFor(SIG.scale),
      tokenize: function (t) { return GS.tokenize(SIG.scale, t); },
      cents: function (sym, oct) { return GS.centsFor(SIG.scale, sym, oct); }
    };
    var F = DORIAN_FALLBACK, byLen = F.symbols.slice().sort(function (a, b) { return b.length - a.length; });
    return {
      grid: F.grid,
      tokenize: function (t) {
        var out = [], i = 0;
        while (i < t.length) {
          var hit = null;
          for (var k = 0; k < byLen.length; k++) if (t.lastIndexOf(byLen[k], i) === i) { hit = byLen[k]; break; }
          if (!hit) return null;
          out.push(hit); i += hit.length;
        }
        return out;
      },
      cents: function (sym, oct) {
        var pc = (F.tonicPc * 100 + F.cents[F.symbols.indexOf(sym)]) % 1200;
        return 1200 * (oct + 1) + pc;
      }
    };
  }

  // The Geosonify recursive grid code, as card-renderer.js encodes it.
  function signatureCode(lat, lon, steps) {
    var sc = sigScale(), grid = sc.grid, rows = grid.length, cols = grid[0].length;
    var minLat = -90, maxLat = 90, minLon = -180, maxLon = 180, out = [];
    for (var i = 0; i < steps; i++) {
      var dLat = (maxLat - minLat) / rows, dLon = (maxLon - minLon) / cols;
      var r = Math.max(0, Math.min(rows - 1, Math.floor((maxLat - lat) / (maxLat - minLat) * rows)));
      var c = Math.max(0, Math.min(cols - 1, Math.floor((lon - minLon) / (maxLon - minLon) * cols)));
      var tok = String(grid[r][c]).replace(/,$/, '');
      out.push({ token: tok, symbols: sc.tokenize(tok), row: r, col: c, rows: rows, cols: cols });
      maxLat = maxLat - dLat * r; minLat = maxLat - dLat;
      minLon = minLon + dLon * c; maxLon = minLon + dLon;
    }
    return out;
  }

  // Note order inside a step: rising twice as often as anything else.
  var SIG_ORDERS = { 2: [[0, 1], [0, 1], [1, 0]],
                     3: [[0, 1, 2], [0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0], [0, 2, 1]] };

  // Pure: (lat, lon, seed) -> every note, timed and placed. Testable in Node.
  /*
    v0.6 (30 Nov 2026): one octave per step EXACTLY AS ON EARTH (group i in
    octave i, as audio-service.js voices a place; it was 1 + i), and three
    timings of the same notes: 'normal' (a starpin, the sky's ♪), 'brief' (a
    cornerstone: the whole code inside about 1.2 s) and 'grand' (the
    culmination: about 7-9 s, long notes, the last step ringing, more hall).
  */
  var SIG_STYLES = {
    normal: { note: null, group: 0, len: null, last: 1, hall: 1, echo: 1, gain: 1 },
    // brief: little echo and hall, so the whole celebration is over in 1-2 s
    brief:  { note: 0.05, group: 0.03, len: 0.32, last: 1.6, hall: 0.15, echo: 0.08, gain: 0.9, span: 1.2 },
    grand:  { note: 0.22, group: 0.45, len: 2.2, last: 1.6, hall: 1.7, echo: 1, gain: 1.15 }
  };
  function composeSignature(lat, lon, seed, style) {
    var sc = sigScale(), code = signatureCode(lat, lon, SIG.steps);
    return composePlaceSteps(code, sc, seed, function (i) { return i; }, style);
  }
  // v0.5 (30 Nov 2026): shared by the signature and by a music card's code.
  // steps: [{ token, symbols, col?, cols? }]; sc: { cents(sym, oct) };
  // octaveOf(i): the octave of step i (one octave per step).
  function composePlaceSteps(code, sc, seed, octaveOf, style) {
    var rng = seededRng('order:' + seed), e16 = 60 / BPM / 4, notes = [];
    code.forEach(function (st, i) {
      var oct = octaveOf(i);                             // one octave per step
      var ps = (st.symbols || []).map(function (sym) {
        return { sym: sym, step: i, cents: sc.cents(sym, oct),
                 pan: st.cols > 1 ? (st.col / (st.cols - 1)) * 2 - 1 : 0 };
      }).filter(function (x) { return x.cents !== null && x.cents !== undefined; })
        .sort(function (a, b) { return a.cents - b.cents; });
      var opts = SIG_ORDERS[ps.length];
      var ord = opts ? opts[Math.floor(rng() * opts.length)] : ps.map(function (_, k) { return k; });
      ord.forEach(function (j) { notes.push(ps[j]); });
    });
    var st = SIG_STYLES[style] || SIG_STYLES.normal;
    var noteGap = st.note == null ? e16 * SIG.gap : st.note, groupGap = st.group || 0;
    var len = st.len == null ? e16 * SIG.len : st.len;
    if (st.span && notes.length > 1) {                     // brief: fit inside the span
      var steps = notes.length - 1, groups = notes[notes.length - 1].step;
      var need = steps * noteGap + groups * groupGap;
      if (need > st.span) { var f = st.span / need; noteGap *= f; groupGap *= f; }
    }
    var t = 0;
    notes.forEach(function (n, k) {
      if (k > 0) t += noteGap + (n.step !== notes[k - 1].step ? groupGap : 0);
      var last = n.step === notes[notes.length - 1].step;
      n.t = t; n.dur = len * (last ? st.last : 1); n.pan *= SIG.width;
    });
    return { code: code.map(function (s) { return s.token; }), notes: notes, style: style || 'normal',
             hallMul: st.hall, echoMul: st.echo, gainMul: st.gain,
             seconds: notes.length ? notes[notes.length - 1].t + notes[notes.length - 1].dur : 0 };
  }

  // The hall's impulse, generated once per audio context from a fixed seed.
  var hallIr = null, hallCtx = null;
  function hallImpulse() {
    if (hallIr && hallCtx === ctx) return hallIr;
    var len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var r = seededRng('starpin-hall-' + ch), data = ir.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        var t = i / ctx.sampleRate;
        data[i] = t < 0.012 ? 0 : (r() * 2 - 1) * Math.pow(1 - i / len, 3.2) * Math.exp(-t * 1.4);
      }
    }
    hallIr = ir; hallCtx = ctx;
    return ir;
  }

  function playSignature(lat, lon, seed, style) {
    if (!ctx || ctx.state !== 'running') return 0;
    return playPlan(composeSignature(lat, lon, seed, style), ctx.currentTime + 0.06);
  }
  // Plays a composed place (signature or card code) from t0; notes whose time
  // has already passed are skipped, never rushed.
  function playPlan(plan, t0) {
    if (!ctx || ctx.state !== 'running' || !plan || !plan.notes.length) return 0;
    var hzOf = (G.GeoScales && G.GeoScales.centsToHz) ||
               function (c) { return 440 * Math.pow(2, (c - 6900) / 1200); };

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(sink());
    var master = ctx.createGain(); master.gain.value = 0.85; master.connect(comp);

    var hall = ctx.createConvolver(); hall.buffer = hallImpulse();
    var hallIn = ctx.createGain(), hallOut = ctx.createGain(), hallTone = ctx.createBiquadFilter();
    hallTone.type = 'lowpass'; hallTone.frequency.value = 5200;
    hallOut.gain.value = SIG.hall * 1.6 * (plan.hallMul || 1);
    hallIn.connect(hallTone); hallTone.connect(hall); hall.connect(hallOut); hallOut.connect(master);

    // ping-pong dotted-eighth echo: left repeats return on the right and back
    var eighth = 60 / BPM / 2;
    var split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
    var dL = ctx.createDelay(2), dR = ctx.createDelay(2), fbL = ctx.createGain(), fbR = ctx.createGain();
    var dampL = ctx.createBiquadFilter(), dampR = ctx.createBiquadFilter();
    [dampL, dampR].forEach(function (f) { f.type = 'lowpass'; f.frequency.value = 2600; });
    dL.delayTime.value = eighth * 1.5; dR.delayTime.value = eighth * 1.5;
    fbL.gain.value = 0.42; fbR.gain.value = 0.42;
    var echoIn = ctx.createGain(), echoOut = ctx.createGain();
    echoOut.gain.value = SIG.echo * 1.1 * (plan.echoMul == null ? 1 : plan.echoMul);
    echoIn.connect(split); split.connect(dL, 0); split.connect(dR, 1);
    dL.connect(dampL); dampL.connect(fbL); fbL.connect(dR);
    dR.connect(dampR); dampR.connect(fbR); fbR.connect(dL);
    dampL.connect(merge, 0, 0); dampR.connect(merge, 0, 1);
    merge.connect(echoOut); echoOut.connect(master); echoOut.connect(hallIn);

    var bus = ctx.createGain(); bus.connect(master); bus.connect(echoIn); bus.connect(hallIn);

    plan.notes.forEach(function (n) {
      var when = t0 + n.t, len = n.dur, hz = hzOf(n.cents);
      if (when < ctx.currentTime) return;
      var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { pan.pan.value = Math.max(-1, Math.min(1, n.pan)); pan.connect(bus); }
      var amp = ctx.createGain(); amp.connect(pan || bus);
      var flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.Q.value = 6; flt.connect(amp);
      flt.frequency.setValueAtTime(Math.min(9000, hz * 9), when);
      flt.frequency.exponentialRampToValueAtTime(Math.max(320, hz * 2.4), when + len * 0.7);
      amp.gain.setValueAtTime(0.0001, when);
      var pk = SIG.gain * (plan.gainMul || 1);
      amp.gain.exponentialRampToValueAtTime(pk, when + 0.008);
      amp.gain.exponentialRampToValueAtTime(pk * 0.45, when + len * 0.45);
      amp.gain.exponentialRampToValueAtTime(0.0001, when + len);
      [[0, 'sawtooth', 1], [7, 'sawtooth', 0.85], [-1200, 'square', 0.28]].forEach(function (v) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = v[1]; o.frequency.value = hz; o.detune.value = v[0]; g.gain.value = v[2];
        o.connect(g); g.connect(flt);
        o.start(when); o.stop(when + len + 0.3);
      });
    });
    return plan.seconds;
  }

  // ── one sound per find, for the bag AND the replay ────────────────────────
  //
  // fanOf: the fanfare for celebrate() opts. Continuous intensity for
  // cornerstones (population-derived rarity where the orders are known);
  // stars keep their brightness-driven tier.
  function fanOf(opts, tier) {
    var isStar = opts.kind === 'starpin';
    tier = tier || (isStar ? starTier(opts.mag)
                           : tierOf(opts.order == null ? 14 : opts.order, opts.degree,
                                    opts.crossOrder, opts.intrinsicOrder));
    var cs = null, rOrd = opts.order == null ? 14 : opts.order;
    if (!isStar && opts.crossOrder != null && opts.intrinsicOrder != null) {
      cs = crossShare(opts.crossOrder, opts.intrinsicOrder);
      rOrd = rarityOrder(opts.crossOrder, opts.intrinsicOrder);
    }
    var intens = isStar ? (tier.rarity == null ? 0.4 : tier.rarity)
                        : intensity(rOrd, opts.degree, cs);
    var exceptional = !isStar &&
      (opts.degree === 3 || (rOrd != null && Number(rOrd) <= EXCEPTIONAL_ORDER));
    return { intens: intens, exceptional: exceptional, fan: fanfareFor(intens, exceptional) };
  }

  // soundOf: celebrate() opts -> a plain description of the sound. Pure, so a
  // test can prove the bag and the replay ask for the identical thing.
  //   { kind:'lead', seed, rootHz }       a starpin's four bars of Dorian
  //   { kind:'ring', digits, order, fan } a cornerstone's arpeggio
  // seconds/tail say how long it lasts, for the replay's "playing" state.
  function soundOf(opts) {
    opts = opts || {};
    if (opts.kind === 'starpin' && opts.lat_1e7 != null && opts.lon_1e7 != null) {
      // The signature: this starpin's place, played. See composeSignature.
      var lat = opts.lat_1e7 / 1e7, lon = opts.lon_1e7 / 1e7;
      var seed = opts.digits || opts.name || 'starpin';
      return { kind: 'signature', lat: lat, lon: lon, seed: seed,
               seconds: composeSignature(lat, lon, seed).seconds, tail: 3 };
    }
    if (opts.kind === 'starpin') {
      // No ground address to hand (an old record): the four-bar Dorian tune.
      // Root pitch from brightness: a bright star sounds lower and grander.
      var mg = (opts.mag == null) ? 13 : opts.mag;
      var semis = Math.max(-12, Math.min(7, Math.round((mg - 11) * 1.5)));
      return { kind: 'lead', seed: opts.digits || opts.name || 'starpin',
               rootHz: 261.626 * Math.pow(2, semis / 12),
               seconds: 32 * (60 / BPM / 2), tail: 2.5 };
    }
    var fo = fanOf(opts);
    // v0.6: a cornerstone with its place plays that place, briefly.
    var clat = opts.lat != null ? opts.lat : (opts.lat_1e7 != null ? opts.lat_1e7 / 1e7 : null);
    var clon = opts.lon != null ? opts.lon : (opts.lon_1e7 != null ? opts.lon_1e7 / 1e7 : null);
    if (opts.kind === 'cornerstone' && clat != null && clon != null) {
      var cseed = opts.digits || opts.name || 'cornerstone';
      return { kind: 'signature', lat: clat, lon: clon, seed: cseed, style: 'brief',
               seconds: composeSignature(clat, clon, cseed, 'brief').seconds, tail: 0.6 };
    }
    return { kind: 'ring',
             digits: opts.digits || (opts.name || '').replace(/\D/g, ''),
             order: opts.order == null ? 14 : opts.order, fan: fo.fan,
             seconds: 1.6 + fo.fan.ringTail + (fo.fan.exceptional ? 0.8 : 0), tail: 0.3 };
  }

  function playSound(spec) {
    if (!spec) return;
    if (spec.kind === 'signature') playSignature(spec.lat, spec.lon, spec.seed, spec.style);
    else if (spec.kind === 'lead') playDorianLead(spec.seed, spec.rootHz);
    else if (spec.kind === 'ring') ring(spec.digits, spec.order, spec.fan);
    else if (spec.kind === 'run') playCulminationRun(spec.quaternary, spec.scaleId, spec.leadMs);
  }

  // replay(specOrOpts, onEnd) -> { stop() } or null.
  // Accepts a soundOf() spec, celebrate() opts, or a culmination run
  // { kind:'run', quaternary, scaleId }. One replay at a time: a new one stops
  // the last. Call from a gesture on iOS; if the context is still waking, the
  // sound starts the moment it is running.
  var replaying = null;
  function stopReplay() {
    var h = replaying; replaying = null;
    if (!h) return;
    if (h.timer) clearTimeout(h.timer);
    h.stopped = true;
    if (h.bus) {
      try {
        var t = ctx.currentTime;
        h.bus.gain.cancelScheduledValues(t);
        h.bus.gain.setValueAtTime(h.bus.gain.value, t);
        h.bus.gain.linearRampToValueAtTime(0.0001, t + 0.08);
        setTimeout(function () { try { h.bus.disconnect(); } catch (e) {} }, 160);
      } catch (e) {}
    }
  }
  function replay(spec, onEnd) {
    if (!spec) return null;
    if (spec.kind === 'starpin' || spec.kind === 'cornerstone') spec = soundOf(spec);
    if (spec.kind === 'signature' && spec.seconds == null) {
      spec = Object.assign({}, spec, { seconds: composeSignature(spec.lat, spec.lon, spec.seed, spec.style).seconds, tail: 3 });
    }
    if (spec.kind === 'run') {
      spec = Object.assign({ scaleId: 'dorian', leadMs: RUN_MAX * 1000 + 200 }, spec);
      spec.seconds = spec.leadMs / 1000 + 1.3; spec.tail = 1;
    }
    if (!unlock() || !ctx) return null;
    stopReplay();
    var h = { stopped: false };
    h.stop = function () { if (replaying === h) stopReplay(); };
    replaying = h;
    function start() {
      if (h.stopped || replaying !== h) return;
      var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(ctx.destination);
      h.bus = bus;
      sinkNode = bus;
      try { playSound(spec); } finally { sinkNode = null; }
      h.timer = setTimeout(function () {
        if (replaying !== h) return;
        replaying = null;
        try { bus.disconnect(); } catch (e) {}
        if (onEnd) onEnd();
      }, ((spec.seconds || 3) + (spec.tail || 0)) * 1000);
    }
    if (ctx.state === 'running') start();
    else {
      try { Promise.resolve(ctx.resume()).then(start, function () {
        if (replaying === h) { replaying = null; if (onEnd) onEnd(); } }); }
      catch (e) { replaying = null; return null; }
    }
    return h;
  }

  // ── the moment ────────────────────────────────────────────────────────────
  //
  // opts: { kind: 'cornerstone'|'starpin', name, digits, kicker, doc,
  //          small                    (a step, not a find: no confetti, no
  //                                    sound, short dwell -- thin-needle-v1)
  //          order, degree            (cornerstone)
  //          mag                      (starpin) }
  function celebrate(opts) {
    opts = opts || {};
    var doc = opts.doc || document;
    injectCss(doc);
    var isStar = opts.kind === 'starpin';
    var tier = isStar ? starTier(opts.mag)
                      : tierOf(opts.order == null ? 14 : opts.order, opts.degree,
                               opts.crossOrder, opts.intrinsicOrder);
    var quiet = reduced(doc) || !!opts.small;   // small: a step, not a find

    // Continuous fanfare intensity, cornerstones only. Stars keep their own
    // brightness-driven treatment untouched (they are not lattice-rare).
    // Rarity is population-derived (rarityOrder), NOT (c+i)/2, so the fanfare
    // scales with how rare the find actually is: 6x7 and 7x7 throw the same
    // party because there are equally many of each. crossShare still sharpens
    // the continuous curve where the orders are known.
    var fo = fanOf(opts, tier);
    var intens = fo.intens, exceptional = fo.exceptional, fan = fo.fan;

    var b = doc.createElement('div');
    b.className = 'spf-banner' + (exceptional ? ' spf-exceptional' : '');
    b.setAttribute('role', 'status');
    function line(cls, text) {
      var d = doc.createElement('div'); d.className = cls; d.textContent = text;
      b.appendChild(d); return d;
    }
    line('spf-kicker', opts.kicker ||
         (exceptional ? 'an exceptional find' : 'cornerstone bagged'));
    line('spf-name', opts.name || '');
    // label / blurb may be overridden: a commonplace corner bagged for a cell,
    // or a completed cell, is not described by the vertex-rarity copy
    // ("too common to be worth a walk").
    line('spf-rare', opts.label || tier.label);
    line('spf-blurb', opts.blurb || tier.blurb);
    // A second moment while the first is still up (a corner that completes a
    // cell, a star that starlights one) stacks below it instead of printing
    // over it. If there is no room left, the older banners make way.
    var prev = typeof doc.querySelectorAll === 'function'
      ? [].slice.call(doc.querySelectorAll('.spf-banner')).filter(function (x) {
          return typeof x.getBoundingClientRect === 'function'; })
      : [];
    if (prev.length) {
      var low = Math.max.apply(null, prev.map(function (x) { return x.getBoundingClientRect().bottom; }));
      if (low + 12 < doc.defaultView.innerHeight * 0.62) b.style.top = (low + 12) + 'px';
      else prev.forEach(function (x) { if (x.parentNode) x.parentNode.removeChild(x); });
    }
    doc.body.appendChild(b);
    doc.defaultView.requestAnimationFrame(function () { b.classList.add('on'); });

    // The exceptional gold bloom, behind the banner, motion-gated.
    if (!quiet && exceptional && !isStar) flash(doc);

    if (!quiet) confetti(doc, isStar ? tier.particles : fan.particles,
                         isStar ? 1 : fan.spread);
    if (!opts.small) playSound(soundOf(opts));
    try {
      if (doc.defaultView.navigator.vibrate)
        doc.defaultView.navigator.vibrate(opts.small ? [20] :
          exceptional ? [50, 40, 60, 40, 120] : intens > 0.5 ? [40, 60, 90] : [35]);
    } catch (e) {}

    doc.defaultView.setTimeout(function () {
      b.classList.remove('on');
      doc.defaultView.setTimeout(function () {
        if (b.parentNode) b.parentNode.removeChild(b);
      }, 400);
    }, isStar ? 9200 : opts.small ? 2600 : fan.dwellMs);

    return tier;
  }

  return {
    VERSION: '0.2',
    unlock: unlock, proximity: proximity, celebrate: celebrate,
    setPulse: setPulse, pulseEnabled: pulseEnabled, hapticsAvailable: hapticsAvailable,
    tierOf: tierOf, starTier: starTier, vertexCount: vertexCount, nearbyCount: nearbyCount,
    intensity: intensity, fanfareFor: fanfareFor, EXCEPTIONAL_ORDER: EXCEPTIONAL_ORDER,
    crossShare: crossShare, crossCount: crossCount, crossSpacingM: crossSpacingM,
    crossOnEarth: crossOnEarth, rarityOrder: rarityOrder,
    composeDorian: composeDorian, playDorianLead: playDorianLead, DORIAN: DORIAN, BPM: BPM,
    composeCulminationRun: composeCulminationRun, playCulminationRun: playCulminationRun,
    composePlaceCode: composePlaceCode, playPlaceCode: playPlaceCode,
    playCulminationSignature: playCulminationSignature,
    fanOf: fanOf, soundOf: soundOf, replay: replay, stopReplay: stopReplay,
    composeSignature: composeSignature, signatureCode: signatureCode, playSignature: playSignature,
    SIGNATURE: SIG,
    spacingM: spacingM, COLLECTIBLE_FLOOR: COLLECTIBLE_FLOOR
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GeosonifyStarpinFeedback;
