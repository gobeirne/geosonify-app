/*
  geosonify-sky-view.js  v0.13  — the in-app sky view

  v0.20 (2026-12-23): setExtras() draws a link's ell= ellipse and within=
  corridor on the sky, as the map draws them on the Earth.

  v0.19 (2026-12-06): YOUR OWN PICTURE ON THE SKY (WP3.9 step 3).
  setOwnPicture({ pic, corners | header }) draws any picture whose pixels can
  be read (commons: files via upload.wikimedia.org), placed by three corners
  (pic= / picfit= on a sky link; GeosonifySkyPicfit), by a WCS header
  (astrometry.net's wcs.fits), or in the middle of the view. On the bar,
  📍 Match stars: tap a star on the picture (centred on its brightest pixels),
  then the same star on the sky (snapped to the nearest catalogued star
  within ~12 screen pixels, among those within 2.5 mag of the brightest there: the bright-star list, and Gaia DR3 at VizieR
  unless outside lookups are off); 2–3 stars fit position, scale and
  rotation, 4+ also stretch and skew, with each star's miss in arcseconds.
  ⇅ flips a mirrored picture.

  v0.18 (2026-12-06): ONE PRESS PICTURE (WP3.9 step 2). setPicture(skypic)
  ('esahubble:heic1501a', or a reference from GeosonifySkyPictures) reads the
  picture's screen JPEG once, places it from its AVM tags, and draws it over
  the sky (Aladin renderer only), framed. A small bar over the top of the sky
  names it, with an opacity slider (slide down to see the survey layer under
  it), a link to its page and ✕. getPicture() for links (skypic=). The
  built-in renderer cannot draw pictures: the bar says so, and the picture
  appears once the imagery renderer takes over.

  v0.17 (2026-12-05): PICTURES HERE. A small "🖼 Pictures here" button in the
  footer, there from the first draw (so the canvas never shifts), asks the app
  which press pictures are in view: it fires 'geosonify:skypictures' on
  window, and faq-ui v1.27 opens the Map imagery card on the list.

  v0.14 (2026-11-29): A VIEW FRAMED ON A MOC STAYS FRAMED. setMoc(…, {frame})
  now counts as framing on a shape, so Aladin's arrival no longer re-matches
  the zoom to the Earth map's cell (which zoomed far in or far out).

  v0.16 (2026-11-30): SWIPE BETWEEN SKY SURVEYS. setCompare(key, swipe) shows
  a second survey (jwst | hst | eso | ps1 | dss | best) behind a divider, as
  the Earth map compares imagery: a second Aladin renderer, kept in lock-step
  with the first on every pan and zoom, clipped to one side of the divider;
  every touch goes to the first. Drag the divider; tap its handle to turn it
  between vertical and horizontal. A ⇆ button under the zoom buttons starts a
  comparison with the survey shown before (or DSS2) and ends one. Only with
  Aladin (survey imagery); getCompare() for links (cmp= and swipe=, which a
  sky link carries). SKY_SWIPE turns it all off if it proves too clunky.

  v0.15 (2026-11-30): ♪ HEAR IT PLAYS THE LOCATION. The star's position as
  its music code on the active music card (the classic Music card unless a
  scale card is active), each comma-separated group in its own octave exactly
  as the Earth engine voices it (its octave compression and transpose
  included), with Starpin's signature voice. (v0.13 played a run built from
  the HEALPix digits, which is not the location's sound.)

  v0.13 (2026-11-29): ♪ HEAR THIS POINT. Only on a link that carries &hear (the
  FAQ's "Say it, hear it" examples): a small button after the cell's digits
  plays Starpin's culmination run for them: an ascending arpeggio whose steps
  are the cell's HEALPix digits, landing on a chord (geosonify-starpin-
  feedback.js, loaded on the first tap; no tracking, nothing sent). Hidden
  while privacy mode redacts the position.

  v0.12 (2026-11-27): A MOC ON THE SKY. setMoc(moc, opts) draws a MOC (from
  js/lib/geosonify-moc.js: one read from a file or pasted, or the area MOC of
  the shape) as filled HEALPix cells under the shapes; setMoc(null) removes it.
  Only cells near the field are drawn, and when more than MOC_MAX_DRAW would
  be, the MOC is shown at a coarser order (widened outward, so it never looks
  smaller than it is) until it fits. Orders past 24 are shown at 24.

  A full-screen overlay. Deliberately NOT a change to the map pane: it mounts
  itself over everything, and closing it leaves the app exactly as it was. One
  script tag, no mount div, no edits to card-renderer.js, no change to layout.

  Composition, not inheritance from anything:
    geosonify-sky-renderer.js   the canvas and the projection
    geosonify-sky-overlay.js    geometry -> screen paths
    geosonify-sky.js            the maths and the cell addresses

  The renderer is behind a contract, so an Aladin-backed renderer can be dropped
  in later without touching a line of this file. Geosonify owns the chrome, the
  readouts, the styling and the depth honesty; a renderer only ever answers
  "where on screen is this (ra, dec)?".

  v0.11: which imagery the sky shows. setImagery('best' | 'jwst' | 'hst' |
  'eso' | 'ps1' | 'dss') may be called before the view opens (a ?skyimg= link
  does that) and survives renderer swaps and closing; it is handed to the
  Aladin renderer whenever one is attached. getImagery() passes through what
  the renderer reports (each source's status at the current field) with the
  mode added, and the view emits 'imagery' when that changes. The credit line
  follows the same event, so a source is credited while it is on screen.

  v0.7: three things.
    * IMAGERY THAT CANNOT GO THIS DEEP IS NOT SWAPPED IN. A ?moc=26/... link
      opens framed on a 3-milliarcsecond cell; Aladin cannot show a field that
      small, clamped it, and the view jumped far out a moment after opening.
      Now the swap measures the field Aladin actually gives: if it is wider
      than the one asked for, the built-in chart stays, and imagery is tried
      again once the person zooms out past where Aladin stopped.
    * READ-ONLY for display links (?display): the order stepper, the close
      and Earth buttons are hidden and a click no longer moves the mark (it
      still identifies what was tapped).
    * LABELS AND STYLES (lbl= / sty=, geosonify-annotations.js) on shapes
      added with { annotate: true }: coloured / wider / dashed sides, coloured
      points, and labels drawn as SVG text (textContent, never markup).

  v0.9: &bare on a display link hides the header and the readouts (the
  imagery credit moves into the picture's corner). After a view is framed on
  a shape, or zoomed by hand, the imagery no longer re-matches the field to
  the Earth map's cell.

  v0.8: shapes and their labels are drawn in a layer of their own (z-index 6),
  ABOVE the HEALPix lattice canvas (z-index 5), which used to cross them.
  getShapeLayer() returns that SVG; the renderer's overlayGroup() keeps the
  cells and the mark.

  v0.2: Sky is a public mode, chosen beside Standard / Aerial / Topographic in
  the Map imagery panel. Opening it no longer opens the separate read-only Sky
  panel. And the view now follows the frame: whenever the frame becomes the sky
  (a ?frame=icrs link, a ?radec= link), the view opens, so a received sky link
  lands in Sky.

  v0.3: the view can be opened hidden and centred somewhere other than the
  pin, so geosonify-sky-flip.js can turn the map over into it; it reports its
  renderer and its moves to listeners (on('view'), on('renderer')); closing can
  leave the map's scale to the caller (close({skipZoomMatch:true})). It has its
  own "Earth" button (tap: back; hold: the streets over the sky) and a scale
  bar in angle. It emits on("open") and on("close") too. The close
  button and Escape go back through the turn when that module is loaded.

  v0.6: the swap to sky imagery no longer nudges the view. Aladin's own centre
  sits ~16 px off the middle of its box, so the swap moved the picture and the
  flip module moved it back a moment later. The imagery is now placed by
  measurement while still invisible, over the old chart, and only then shown.

  v0.5: shapes with long sides (a constellation, a target list) no longer
  break up or vanish when zoomed in. Each side is filled in along its great
  circle near the view (see viewRuns), so the overlay's wrap test, which splits
  any jump over half the screen, never mistakes a real side for a seam.

  v0.4: the first open no longer makes the RA / Dec card visible. The coord bar
  already reads RA / Dec in the sky (where it read lat / lon on Earth), so the
  card repeated it; it stays one tap away in "+ Add Mode". And a click on the
  sky is now reported to listeners as on('click', {ra, dec, radiusArcsec}),
  where radiusArcsec is a few screen pixels at the current zoom: what
  geosonify-sky-lookup.js asks the catalogue about.

  PRIVACY: the view shows the true cell of the current pin, so it redacts under
  passphrase or obfuscation exactly as the sky cards do. Same rule, same
  reason, and it is the whole reason a "just show the sky" view cannot skip it.
*/
(function (global) {
  'use strict';

  var VERSION = 'v0.11';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var RAMP = ['#475569', '#64748b', '#94a3b8', '#cbd5e1', '#e2e8f0'];
  var ACCENT = '#f87171';
  // The starred card's cell. Distinct from ACCENT so the graticule box is never
  // mistaken for the HEALPix cell the footer numbers actually describe.
  var CARD_ACCENT = '#4ade80';
  var REDACT = '████████';
  var D2R = Math.PI / 180;
  var ancestryLevels = 6;          // parents drawn above the deepest cell
  // 999 (was 52, the double-ingestion limit): HealpixGrids.nestIndex now takes
  // deep digits from the exact projection (12 Dec 2026), and codes run to 999.
  var MIN_ORDER = 1, MAX_ORDER = 999;

  var MAP_CONTAINER_ID = 'mapContainerMobile';

  // How far from a click counts as "on" an object, in screen pixels.
  var CLICK_PICK_PX = 12;

  // Aladin is asked for a field and measured afterwards; if it gives back a
  // field this much wider than asked, it could not go that deep (bug 4).
  var IMAGERY_FOV_SLACK = 1.25;

  var host = null, renderer = null, els = null, styleTag = null;

  // Who wants to know when the view moves or the renderer changes. Used by
  // geosonify-sky-flip.js to keep its street lines on the stars, and by
  // geosonify-sky-lookup.js to identify what was clicked.
  var _listeners = { view: [], renderer: [], open: [], close: [], click: [], imagery: [], compare: [] };

  // v0.11: the imagery mode, kept here so it outlives any one renderer.
  var imageryMode = 'best';
  var prevImagery = null;
  function _imageryValid(m) {
    var Al = _Aladin();
    if (Al && Al.imageryMode) return Al.imageryMode(m);
    var k = String(m == null ? '' : m).trim().toLowerCase();
    return ['best', 'jwst', 'hst', 'eso', 'ps1', 'dss'].indexOf(k) >= 0 ? k : null;
  }
  function getImagery() {
    var st = (renderer && typeof renderer.getImagery === 'function') ? renderer.getImagery() : null;
    if (!st) return { mode: imageryMode, sources: [], credits: [], live: false };
    st.mode = imageryMode; st.live = true;
    return st;
  }
  function setImagery(m) {
    var k = _imageryValid(m);
    if (!k) return false;
    if (k !== imageryMode) prevImagery = imageryMode;      // for ⇆ (v0.16)
    imageryMode = k;
    if (renderer && typeof renderer.setImagery === 'function') renderer.setImagery(k);
    // A comparison against the survey now shown would compare it with itself.
    if (cmpWanted && cmpWanted.key === k) { cmpWanted = null; removeCompare(); emit('compare', null); }
    else if (cmp) applyClip();
    syncCmpButton();
    emit('imagery', getImagery());
    return true;
  }
  function emit(evt, payload) {
    (_listeners[evt] || []).slice().forEach(function (fn) { try { fn(payload); } catch (e) {} });
  }
  function on(evt, fn) {
    if (!_listeners[evt] || typeof fn !== 'function') return function () {};
    _listeners[evt].push(fn);
    return function () { _listeners[evt] = _listeners[evt].filter(function (f) { return f !== fn; }); };
  }

  // Leave the sky: through the turn when it is loaded, directly otherwise.
  function requestClose() {
    if (readOnly()) return;                      // a display link has no way back
    var Flip = global.GeosonifySkyFlip;
    if (Flip && Flip.toEarth && Flip.isAvailable && Flip.isAvailable()) {
      if (Flip.isBusy && Flip.isBusy()) return;
      Flip.toEarth();
      return;
    }
    closeView();
  }
  var order = 16;
  var provenance = null;          // what the last click actually justified
  var shapes = [];                // drawn shapes, in sky coordinates
  var rendererKind = 'builtin';   // 'builtin' | 'aladin'
  var orderIsManual = false;      // did the user override the justified order?
  var mark = null;
  var mapEl = null;
  // Set when imagery was declined because the field is deeper than Aladin can
  // show; holds the narrowest field (deg) it was measured to give. Imagery is
  // tried again once the view is zoomed out past it.
  var imageryFloorDeg = null;
  var imageryTrying = false;
  var _deepToastShown = false;

  function readOnly() { return !!(opts && opts.readOnly) || !!global.DISPLAY_MODE; }
  function bareView() { return !!(opts && opts.bare) || !!(global.DISPLAY_OPTS && global.DISPLAY_OPTS.bare); }

  function _Sky() {
    try { if (typeof GeosonifySky !== 'undefined' && GeosonifySky) return GeosonifySky; } catch (e) {}
    return global.GeosonifySky || null;
  }
  function _Overlay() { return global.GeosonifySkyOverlay || null; }
  function _Shapes() { return global.GeosonifySkyShapes || null; }
  function _Aladin() { return global.GeosonifySkyAladin || null; }
  function _RendererLib() { return global.GeosonifySkyRenderer || null; }
  function _Ann() { return global.GeosonifyAnnotations || null; }
  function _HP() {
    var S = _Sky();
    if (S && S.getEngine && S.getEngine()) return S.getEngine();
    try { if (typeof HealpixGrids !== 'undefined' && HealpixGrids) return HealpixGrids; } catch (e) {}
    return global.HealpixGrids || null;
  }
  function _privacyOn() {
    var cr = global.CardRenderer;
    if (!cr) return false;
    var p = '', o = false;
    try { p = cr.getPassphrase ? (cr.getPassphrase() || '') : ''; } catch (e) {}
    try { o = cr.isObfuscated ? !!cr.isObfuscated() : false; } catch (e) {}
    return !!(p || o);
  }
  // Outside lookups (the position sent to CDS): off under the display rule
  // above, and also whenever index.html's GeosonifyPrivacy says so (Hard
  // encrypt URL on, or the page opened from an encrypted link). Redaction
  // stays on _privacyOn alone: an encrypted link's receiver sees the place.
  function _lookupsOff() {
    if (_privacyOn()) return true;
    var P = global.GeosonifyPrivacy;
    try { return !!(P && P.lookupsOff && P.lookupsOff()); } catch (e) { return false; }
  }

  function isAvailable() {
    return !!(_Sky() && _Overlay() && _RendererLib() && _HP());
  }

  function el(tag, style, text) {
    var e = document.createElement(tag);
    if (style) e.setAttribute('style', style);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /*
    Hide the Earth-only cards while the sky is showing.

    A card with gridDef.gis is a GIS scheme -- MGRS, Plus Codes, NZTM and the
    rest -- and those mean nothing on the celestial sphere. Showing them would be
    silently wrong, which is the failure this project exists to avoid.

    Done with an injected stylesheet keyed on [data-grid-key], NOT by editing
    card-renderer.js: the scheme list comes from GISGrids.SCHEMES, so it stays
    correct as schemes are added, and leaving the highest-risk file untouched is
    worth more than the tidiness of doing it "properly".

    Honest caveat: this hides them, it does not remove them from card state. That
    is acceptable only while sky mode emits no URLs. The moment it does, this
    needs to become a real capability flag.
  */
  /*
    Card gating.

    Delegates to GeosonifySkyFrames, which derives each card's valid frames from
    what the definition already declares (gis: -> earth, sky: -> sky, healpix: /
    grid: -> both) rather than from a hardcoded list of GIS scheme names. Three
    things the old stylesheet could not do and now matters: it hides sky-only
    cards on EARTH as well, it can answer "valid here?" to code before any DOM
    exists, and it cannot go stale against a card added later.

    The stylesheet remains the mechanism -- still the cheapest way to hide cards
    without touching renderCards() -- but it is generated from the capability.
    The old GISGrids path is kept as a fallback so this degrades rather than
    failing open if the module is absent.
  */
  function gateEarthOnlyCards(on) {
    var Frames = global.GeosonifySkyFrames;
    if (Frames) {
      if (!on) { Frames.clearGate(); styleTag = null; return; }
      Frames.applyGate('sky');
      styleTag = document.getElementById(Frames.STYLE_ID);
      return;
    }

    if (styleTag) { styleTag.parentNode.removeChild(styleTag); styleTag = null; }
    if (!on) return;
    var keys = [];
    try {
      if (typeof GISGrids !== 'undefined' && GISGrids.SCHEMES) keys = Object.keys(GISGrids.SCHEMES);
      else if (global.GISGrids && global.GISGrids.SCHEMES) keys = Object.keys(global.GISGrids.SCHEMES);
    } catch (e) {}
    if (!keys.length) return;
    var sel = keys.map(function (k) { return '[data-grid-key="' + k + '"]'; }).join(',');
    styleTag = document.createElement('style');
    styleTag.id = 'gs-sky-card-gate';
    styleTag.textContent = sel + '{display:none !important;}';
    document.head.appendChild(styleTag);
  }

  /*
    (v0.4) surfaceReadoutCard() used to live here: the first time Sky opened on
    a device it made the RA / Dec card visible. Removed, because the coord bar
    already shows RA / Dec in the sky, in the place lat / lon is shown on Earth,
    so the card was a second copy of the same line. The card itself is
    unchanged and still in "+ Add Mode". The old one-time flag
    (geosonify_sky_readout_card_added) is simply no longer read; a device that
    already has the card visible keeps it.
  */

  var _mapRO = null;

  /*
    Match the host to the map element's box: same top offset within the wrapper,
    same height. Left/right stay 0 because the map is full-width.

    offsetTop rather than 0: the map is the wrapper's first child today, but
    pinning to its measured position survives anything being inserted above it.
  */
  function syncHostToMap() {
    if (!host || !mapEl) return;
    host.style.top = (mapEl.offsetTop || 0) + 'px';
    var h = mapEl.offsetHeight || mapEl.clientHeight || 0;
    if (h) host.style.height = h + 'px';
  }

  function watchMapSize() {
    if (_mapRO || !mapEl || typeof global.ResizeObserver !== 'function') return;
    try {
      _mapRO = new global.ResizeObserver(function () {
        syncHostToMap();
        // The renderer reads its container's box on resize; tell it the box moved.
        if (renderer && renderer.redrawChrome) { try { renderer.redrawChrome(); } catch (e) {} }
        draw();
      });
      _mapRO.observe(mapEl);
    } catch (e) { _mapRO = null; }
  }

  function unwatchMapSize() {
    if (!_mapRO) return;
    try { _mapRO.disconnect(); } catch (e) {}
    _mapRO = null;
  }

  function build() {
    mapEl = document.getElementById(MAP_CONTAINER_ID);

    /*
      Sit exactly over the map pane rather than over the whole screen. The coord
      bar, the cards and the tabs all stay put and stay usable --
      Geosonify with a sky canvas, rather than a sky app that took the screen.

      Absolute inside the map's own offset parent, so nothing is reparented and
      Leaflet never learns it has been covered. Falls back to full-screen only if
      the map pane cannot be found.
    */
    var mounted = false;
    if (mapEl && mapEl.parentNode) {
      var cs = global.getComputedStyle ? global.getComputedStyle(mapEl.parentNode) : null;
      if (cs && cs.position === 'static') mapEl.parentNode.style.position = 'relative';
      /*
        Size to the MAP, not the wrapper.

        The DOM is

            #sharedMapContainer
              #mapContainerMobile     <- Leaflet
              #mapResizeHandle        <- 12px drag bar, BELOW the map
              #mapResizeHandleH

        so `inset:0` on a child of the wrapper spanned the handle as well and
        buried it. The symptom: the handle vanishes in sky mode, and you have to
        switch to Earth, drag, and switch back -- which worked only because the
        host is rebuilt on open() and re-read the wrapper's new height.

        Pinned to the map's own box instead, and kept in sync with a
        ResizeObserver so dragging the handle resizes the sky view live, exactly
        as it resizes the map.
      */
      host = el('div',
        'position:absolute; left:0; right:0; top:0; background:#0b0f19; color:#e5e7eb; ' +
        'display:flex; flex-direction:column; overflow:hidden; ' +
        'font:13px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;');

      /*
        z-index must clear Leaflet's CONTROLS, not just its panes.

        Leaflet's panes top out at 700 (.leaflet-popup-pane), so 500 looked
        sufficient. But leaflet.css also carries

            .leaflet-top, .leaflet-bottom { position: absolute; z-index: 1000; }

        and .leaflet-container gets position:relative with NO z-index and no
        isolation -- so it does not open a stacking context, and those control
        containers compete directly against this host in the shared parent.
        At 500 they won: the zoom control and the attribution painted straight
        through the sky, giving two overlapping sets of +/- and an OpenStreetMap
        credit on a star field.

        1001 is the smallest value that clears them. The app's own scale jumps
        from 500 to 1200, so this sits in an empty gap and nothing else moves.
      */
      host.style.zIndex = '1001';
      syncHostToMap();
      mapEl.parentNode.appendChild(host);
      watchMapSize();
      mounted = true;
    }
    if (!mounted) {
      host = el('div',
        'position:fixed; inset:0; z-index:9999; background:#0b0f19; color:#e5e7eb; ' +
        'display:flex; flex-direction:column; ' +
        'font:13px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;');
    }

    // ── header: Geosonify's chrome, not the renderer's ──
    var bar = el('div', 'display:flex; align-items:center; gap:10px; padding:9px 12px; ' +
                        'border-bottom:1px solid #1f2937; flex:0 0 auto;');
    bar.appendChild(el('span', 'font-weight:600;', 'Sky'));
    var frameTag = el('span', 'font-size:11px; color:#94a3b8;');
    bar.appendChild(frameTag);
    // Credit appears only when something is actually borrowed.
    var attrib = document.createElement('a');
    attrib.setAttribute('style', 'font-size:10.5px; color:#64748b; text-decoration:none;');
    bar.appendChild(attrib);

    var stepWrap = el('div', 'margin-left:auto; display:flex; align-items:center; gap:6px;');
    var btnStyle = 'width:30px; height:30px; border:1px solid #1f2937; border-radius:6px; ' +
                   'background:transparent; color:#e5e7eb; font-size:16px; line-height:1; cursor:pointer;';
    var minus = el('button', btnStyle, '−');
    var plus = el('button', btnStyle, '+');
    var orderTxt = el('span', 'font-size:12px; min-width:62px; text-align:center; color:#cbd5e1;');
    minus.setAttribute('aria-label', 'Coarser cell');
    plus.setAttribute('aria-label', 'Finer cell');
    stepWrap.appendChild(minus); stepWrap.appendChild(orderTxt); stepWrap.appendChild(plus);
    var close = el('button', btnStyle + ' margin-left:6px;', '✕');
    close.setAttribute('aria-label', 'Back to the Earth map');
    stepWrap.appendChild(close);
    bar.appendChild(stepWrap);
    host.appendChild(bar);

    // ── the renderer's container ──
    var canvasWrap = el('div', 'flex:1 1 auto; min-height:0; position:relative;');
    host.appendChild(canvasWrap);

    /*
      Zoom controls.

      The map's own +/- are Leaflet's, inside mapContainerMobile. They sit at
      z-index 1000 (leaflet.css .leaflet-top), so this host must clear that --
      see the z-index note in build(). Once it does they are covered and
      unclickable, and Geosonify draws its own in the same place and the same
      shape, wired to the renderer's field of view. Consistent with the rest of
      this: we own the chrome.

      Zooming IN recentres on the marked cell, because "zoom in" here means
      "look closer at the thing I selected", not "magnify the middle of wherever
      I happen to have dragged to".
    */
    var zoomBox = el('div', 'position:absolute; top:10px; left:10px; z-index:10; ' +
                            'display:flex; flex-direction:column; border-radius:6px; overflow:hidden; ' +
                            'box-shadow:0 1px 5px rgba(0,0,0,.65);');
    var zStyle = 'width:32px; height:32px; border:none; background:#1f2937; color:#e5e7eb; ' +
                 'font-size:19px; line-height:1; cursor:pointer; display:block;';
    var zIn = el('button', zStyle + ' border-bottom:1px solid #374151;', '+');
    var zOut = el('button', zStyle, '−');
    zIn.setAttribute('aria-label', 'Zoom in');
    zOut.setAttribute('aria-label', 'Zoom out');
    zoomBox.appendChild(zIn); zoomBox.appendChild(zOut);
    canvasWrap.appendChild(zoomBox);
    // v0.16: ⇆ compare surveys (shown once survey imagery is on).
    var cmpBtn = el('button', 'position:absolute; top:84px; left:10px; z-index:10; width:32px; height:32px; ' +
      'border:none; border-radius:6px; background:#1f2937; color:#e5e7eb; font-size:16px; cursor:pointer; ' +
      'box-shadow:0 1px 5px rgba(0,0,0,.65); display:none;', '\u21c6');
    cmpBtn.setAttribute('aria-label', 'Compare two sky surveys');
    cmpBtn.addEventListener('click', function (ev) { ev.stopPropagation(); toggleCompare(); });
    canvasWrap.appendChild(cmpBtn);

    /*
      Back to Earth, in the same place and the same shape as the map's Sky
      button, so the way out is where the way in was.
    */
    var earthBtn = el('button',
      'position:absolute; left:10px; bottom:10px; z-index:10; display:flex; align-items:center; ' +
      'gap:6px; height:34px; padding:0 13px 0 10px; border:none; border-radius:17px; ' +
      'background:#e5e7eb; color:#0b0f19; font:600 13px/1 ui-sans-serif,system-ui,-apple-system,' +
      '"Segoe UI",sans-serif; box-shadow:0 1px 5px rgba(0,0,0,.65); cursor:pointer;');
    earthBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/>' +
      '<path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9M12 3c-2.6 2.6-3.8 5.6-3.8 9s1.2 6.4 3.8 9"/></svg>' +
      '<span>Earth</span>';
    canvasWrap.appendChild(earthBtn);

    // v0.18: the shown press picture's bar, over the top of the sky.
    var picBar = el('div',
      'position:absolute; left:56px; right:8px; top:8px; z-index:11; display:none; align-items:center; gap:8px; ' +
      'padding:5px 6px 5px 10px; border-radius:10px; background:rgba(11,15,25,.82); color:#e5e7eb; ' +
      'font:12.5px/1.3 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; box-shadow:0 1px 5px rgba(0,0,0,.5);');
    var picName = el('a', 'flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#e5e7eb; text-decoration:none;');
    picName.target = '_blank'; picName.rel = 'noopener';
    var picOp = el('input', 'flex:0 0 76px; width:76px; accent-color:#fbbf24;');
    picOp.type = 'range'; picOp.min = '0'; picOp.max = '100'; picOp.value = '100';
    picOp.title = 'Opacity: slide down to see the sky layer under the picture';
    picOp.setAttribute('aria-label', 'Picture opacity');
    var picX = el('button', 'flex:0 0 auto; width:28px; height:28px; border-radius:8px; border:1px solid #334155; ' +
      'background:#111827; color:#e5e7eb; cursor:pointer; font-size:14px; line-height:1;');
    picX.type = 'button'; picX.textContent = '\u2715'; picX.title = 'Take the picture off';
    // v0.19: lining up your own picture (pic= on a sky link): match stars, flip.
    var picMatchBtn = el('button', 'flex:0 0 auto; height:28px; padding:0 8px; border-radius:8px; border:1px solid #334155; ' +
      'background:#111827; color:#e5e7eb; cursor:pointer; font-size:12.5px; line-height:1; display:none;');
    picMatchBtn.type = 'button'; picMatchBtn.textContent = '\ud83d\udccd Match stars';
    picMatchBtn.title = 'Line the picture up: tap a star on the picture, then the same star on the sky';
    var picFlipBtn = el('button', 'flex:0 0 auto; width:28px; height:28px; border-radius:8px; border:1px solid #334155; ' +
      'background:#111827; color:#e5e7eb; cursor:pointer; font-size:14px; line-height:1; display:none;');
    picFlipBtn.type = 'button'; picFlipBtn.textContent = '\u21c5'; picFlipBtn.title = 'Flip the picture top to bottom (for a mirrored picture, or a header read the wrong way up)';
    // v0.20: ⤓ saves the picture's alignment for astronomy software.
    var picSaveBtn = el('button', 'flex:0 0 auto; width:28px; height:28px; border-radius:8px; border:1px solid #334155; ' +
      'background:#111827; color:#e5e7eb; cursor:pointer; font-size:14px; line-height:1; display:none;');
    picSaveBtn.type = 'button'; picSaveBtn.textContent = '\u2913';
    picSaveBtn.title = 'Save this alignment: a FITS WCS header, AVM tags, or the picture with its AVM tags';
    var picSaveMenu = el('div', 'position:absolute; right:40px; top:42px; display:none; flex-direction:column; gap:4px; padding:6px; ' +
      'border-radius:10px; background:#111827; box-shadow:0 2px 8px rgba(0,0,0,.6); z-index:12;');
    picSaveBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      _fillSaveMenu(picSaveMenu);
      picSaveMenu.style.display = picSaveMenu.style.display === 'none' ? 'flex' : 'none';
    });
    picMatchBtn.addEventListener('click', function (ev) { ev.stopPropagation(); if (picMatch) stopPicMatch(); else startPicMatch(); });
    picFlipBtn.addEventListener('click', function (ev) { ev.stopPropagation(); flipOwnPicture(); });
    [picName, picOp, picMatchBtn, picFlipBtn, picSaveBtn, picX, picSaveMenu].forEach(function (n) { picBar.appendChild(n); });
    document.addEventListener('pointerdown', function (e) {
      if (picSaveMenu.style.display !== 'none' && !picBar.contains(e.target)) picSaveMenu.style.display = 'none';
    }, true);
    ['pointerdown', 'touchstart', 'mousedown', 'wheel'].forEach(function (t) {
      picBar.addEventListener(t, function (ev) { ev.stopPropagation(); }, { passive: true });
    });
    picOp.addEventListener('input', function () {
      if (!picWanted) return;
      picWanted.opacity = (+picOp.value || 0) / 100;
      if (renderer && typeof renderer.setPictureOpacity === 'function') renderer.setPictureOpacity(picWanted.opacity);
    });
    picOp.addEventListener('change', function () { if (picWanted && picWanted.own) emit('picture', getPicture()); });
    picX.addEventListener('click', function (ev) { ev.stopPropagation(); setPicture(null); });
    canvasWrap.appendChild(picBar);

    /*
      Scale bar, in angle on the sky: this is the sky, so sky distances only.
      Measured from the renderer, like the cells, so it cannot disagree with
      what is drawn.
    */
    var scaleBox = el('div', 'position:absolute; right:10px; bottom:10px; z-index:10; ' +
      'pointer-events:none; text-align:right; color:#e5e7eb; ' +
      'font:11px/1.25 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; ' +
      'text-shadow:0 0 3px #000,0 0 3px #000;');
    var scaleTxt = el('div', 'white-space:nowrap;');
    var scaleBar = el('div', 'height:5px; margin-top:3px; margin-left:auto; border:1.5px solid #e5e7eb; ' +
      'border-top:none; box-shadow:0 1px 2px rgba(0,0,0,.8);');
    scaleBox.appendChild(scaleTxt); scaleBox.appendChild(scaleBar);
    canvasWrap.appendChild(scaleBox);

    // ── readouts ──
    var foot = el('div', 'flex:0 0 auto; border-top:1px solid #1f2937; padding:8px 12px; ' +
                         'display:flex; flex-wrap:wrap; gap:4px 18px; align-items:baseline;');
    var mono = 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12.5px;';
    var posTxt = el('span', mono);
    var quadTxt = el('span', mono + ' color:' + ACCENT + '; word-break:break-all;');
    // Only for a link that asks (&hear), and set before the first draw: a
    // control appearing later would change the footer's height and shift the
    // sky canvas under the overlay. No taller than a line of the readout.
    var hearOn = !!global.__gsHearIt;
    var hearBtn = el('button', 'font-size:12px; line-height:16px; height:18px; padding:0 7px; border-radius:6px; ' +
                     'border:1px solid #334155; background:#111827; color:#e5e7eb; cursor:pointer; ' +
                     'vertical-align:baseline;' + (hearOn ? '' : ' display:none;'));
    hearBtn.type = 'button'; hearBtn.textContent = '\u266a Hear it';
    hearBtn.title = 'Play this point of the sky: its music code on the active music card';
    hearBtn.addEventListener('click', function (ev) { ev.stopPropagation(); hearCell(); });
    var mocTxt = el('span', mono + ' color:#94a3b8;');
    var sizeTxt = el('span', 'font-size:11.5px; color:#94a3b8;');
    var picsBtn = el('button', 'font-size:12px; line-height:16px; height:18px; padding:0 7px; border-radius:6px; ' +
                     'border:1px solid #334155; background:#111827; color:#e5e7eb; cursor:pointer; vertical-align:baseline;');
    picsBtn.type = 'button'; picsBtn.textContent = '\ud83d\uddbc Pictures here';
    picsBtn.title = 'Which press pictures are in this view, whose they are, and where to see them';
    picsBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      try { global.dispatchEvent(new CustomEvent('geosonify:skypictures')); } catch (e) {}
    });
    var legTxt = el('span', 'font-size:11.5px; color:#94a3b8; flex-basis:100%;');
    var cardTxt = el('span', 'font-size:11.5px; color:' + CARD_ACCENT + '; flex-basis:100%;');
    var provTxt = el('span', 'font-size:11.5px; flex-basis:100%;');
    [posTxt, quadTxt, hearBtn, mocTxt, sizeTxt, picsBtn, legTxt, cardTxt, provTxt].forEach(function (n) { foot.appendChild(n); });
    host.appendChild(foot);

    if (!host.parentNode) document.body.appendChild(host);

    els = {
      host: host, canvasWrap: canvasWrap, frameTag: frameTag, orderTxt: orderTxt,
      posTxt: posTxt, quadTxt: quadTxt, hearBtn: hearBtn, cmpBtn: cmpBtn, mocTxt: mocTxt, sizeTxt: sizeTxt, legTxt: legTxt,
      cardTxt: cardTxt,
      provTxt: provTxt, attrib: attrib,
      minus: minus, plus: plus, close: close, zIn: zIn, zOut: zOut,
      earthBtn: earthBtn, scaleTxt: scaleTxt, scaleBar: scaleBar,
      picBar: picBar, picName: picName, picOp: picOp, picMatchBtn: picMatchBtn, picFlipBtn: picFlipBtn,
      picSaveBtn: picSaveBtn, picSaveMenu: picSaveMenu
    };
    syncPicBar();

    // Display links are read-only: no way to change the cell, no way out.
    if (readOnly()) {
      [minus, plus, close, earthBtn].forEach(function (b) { b.style.display = 'none'; });
      provTxt.style.display = 'none';
    }
    /*
      BARE (v0.9): a display link with &bare shows the sky alone -- no header,
      no readouts. The imagery credit is not optional (LGPL, and plain
      courtesy to CDS), so it moves into a corner of the picture instead.
    */
    if (readOnly() && bareView()) {
      bar.style.display = 'none';
      foot.style.display = 'none';
      attrib.setAttribute('style', 'position:absolute; left:10px; bottom:8px; z-index:10; ' +
        'font-size:10px; color:#cbd5e1; text-decoration:none; text-shadow:0 0 3px #000,0 0 3px #000;');
      canvasWrap.appendChild(attrib);
    }

    zIn.onclick = function (ev) {
      ev.stopPropagation();
      if (!renderer) return;
      renderer.setCenter(mark.ra, mark.dec);      // zoom toward the selected cell
      userZoomed = true;
      renderer.setFovDeg(renderer.getFovDeg() / 2);
    };
    zOut.onclick = function (ev) {
      ev.stopPropagation();
      userZoomed = true;
      if (renderer) renderer.setFovDeg(renderer.getFovDeg() * 2);
    };

    minus.onclick = function () { orderIsManual = true; order = Math.max(MIN_ORDER, order - 1); draw(); };
    plus.onclick = function () { orderIsManual = true; order = Math.min(MAX_ORDER, order + 1); draw(); };
    close.onclick = function () { requestClose(); };
    /*
      TAP to go back to Earth; HOLD to see the Earth's streets over the sky
      without leaving it (they fade in, and out again on release). The hold is
      geosonify-sky-flip.js's; without it the button is a plain tap.

      Pointer events, not click: a hold must not also count as a tap. click
      is still handled for the keyboard (Enter / Space), which has no hold.
    */
    var HOLD_MS = 280;
    var holdTimer = null, held = false, viaPointer = false;
    function canPeek() {
      var F = global.GeosonifySkyFlip;
      return !!(F && F.peek && F.isAvailable && F.isAvailable());
    }
    function endHold(go) {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (held) { held = false; global.GeosonifySkyFlip.peek(false); return; }
      if (go) requestClose();
    }
    earthBtn.style.touchAction = 'none';
    earthBtn.style.userSelect = 'none';
    earthBtn.style.webkitUserSelect = 'none';
    earthBtn.style.webkitTouchCallout = 'none';
    earthBtn.addEventListener('pointerdown', function (ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.stopPropagation();
      viaPointer = true;
      held = false;
      try { earthBtn.setPointerCapture(ev.pointerId); } catch (e) {}
      if (!canPeek()) return;
      holdTimer = setTimeout(function () {
        holdTimer = null; held = true;
        global.GeosonifySkyFlip.peek(true);
      }, HOLD_MS);
    });
    earthBtn.addEventListener('pointerup', function (ev) { ev.stopPropagation(); endHold(true); });
    earthBtn.addEventListener('pointercancel', function () { endHold(false); });
    earthBtn.addEventListener('lostpointercapture', function () { if (held || holdTimer) endHold(false); });
    earthBtn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    earthBtn.onclick = function (ev) {
      ev.stopPropagation();
      if (viaPointer) { viaPointer = false; return; }   // already handled on pointerup
      requestClose();
    };
    earthBtn.title = 'Tap: back to the Earth map. Hold: see its streets over the sky';
    earthBtn.setAttribute('aria-label', 'Earth: back to the Earth map (hold to see its streets over the sky)');

    /*
      A pinch is a zoom the PERSON made, like the buttons and the wheel. Without
      this, on a phone (where pinching is the only way to zoom) the way back to
      Earth ignored the zoom entirely.
    */
    canvasWrap.addEventListener('touchmove', function (ev) {
      if (ev.touches && ev.touches.length > 1) userZoomed = true;
    }, { capture: true, passive: true });
  }

  /*
    Arcseconds per CSS pixel, measured: project the centre and a point a known
    angle north of it. null when the renderer cannot say.
  */
  function measuredAsp() {
    if (!renderer) return null;
    try {
      var c = renderer.getCenter();
      var d = Math.max(1e-10, Math.min(1, renderer.getFovDeg() * 0.05));
      var dec2 = c[1] + (c[1] > 0 ? -d : d);
      var p0 = renderer.project(c[0], c[1]), p1 = renderer.project(c[0], dec2);
      if (!p0 || !p1) return null;
      var px = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      return px > 0 ? d * 3600 / px : null;
    } catch (e) { return null; }
  }

  function niceAngle(arcsec) {
    // 1-2-5 steps, in whichever unit reads naturally.
    var e = Math.pow(10, Math.floor(Math.log(arcsec) / Math.LN10)), f = arcsec / e;
    return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * e;
  }
  // Short, for a scale bar: 20″, 5′, 2°, 500 mas.
  function angleLabel(a) {
    function r(x) { return String(+x.toPrecision(3)); }
    if (a >= 3600) return r(a / 3600) + '°';
    if (a >= 60) return r(a / 60) + '′';
    if (a >= 1) return r(a) + '″';
    if (a >= 1e-3) return r(a * 1e3) + ' mas';
    return r(a * 1e6) + ' µas';
  }
  // Snap to the unit boundaries too, so a bar reads 1' rather than 60".
  function snapAngle(a) {
    if (a >= 3600) return niceAngle(a / 3600) * 3600;
    if (a >= 60) return niceAngle(a / 60) * 60;
    return niceAngle(a);
  }
  function drawScale() {
    if (!els || !els.scaleTxt) return;
    var asp = measuredAsp();
    if (!asp || !isFinite(asp)) { els.scaleTxt.textContent = ''; els.scaleBar.style.width = '0'; return; }
    var a = snapAngle(asp * 90);
    var px = a / asp;
    if (px > 140) { a = snapAngle(a / 2.5); px = a / asp; }
    els.scaleBar.style.width = Math.round(px) + 'px';
    els.scaleTxt.textContent = angleLabel(a);
  }

  /*
    Push a sky direction into the app as its coordinate. Dec -> lat, RA -> lon:
    the same numbers the HEALPix construction already uses.

    MUST go through CardRenderer.setCoordinate, NOT AppState.set.

    index.html declares `let currentCardCoord` at the top level of a classic
    script. A top-level `let` creates a binding in the global LEXICAL
    environment, which is not a property of window -- so main.js's
    AppState.subscribe('coordinate') bridge, which does
    `global.currentCardCoord = ...`, writes a DIFFERENT variable that the inline
    script never reads. renderCards() then re-renders from the stale value and
    nothing visibly changes. (This is why the first version of this handler
    appeared correct and did nothing.)

    CardRenderer.setCoordinate fires callbacks.onCoordChange, and the inline
    script's handler assigns the lexical currentCardCoord directly, then updates
    the display, the pin and the cards. That is the path a real map click takes,
    so it is the path a sky click should take too.

    Verified: onCoordChange does not call renderCards, so there is no recursion
    with renderCards -> CardRenderer.setCoordinate -> onCoordChange.
  */
  /*
    Did the USER change the zoom while in the sky?

    Only the +/- buttons and the wheel can do it. Aladin also changes the field
    on its own -- it quantises to its own zoom levels and settles there after we
    have set and measured -- and a measurement cannot tell the two apart. Without
    this flag Aladin's settling was read as a deliberate 0.566x zoom and applied
    to the Earth map on every flip, compounding.
  */
  var userZoomed = false;
  /*
    Set when the view was framed on a shape (frameOn with more than one
    vertex): the field then shows that shape on purpose, and nothing that
    matches the scale to the Earth map's cell may take it back. Cleared on
    open and close.
  */
  var framedOnShape = false;

  var _coordUnsub = null;
  var _pushing = false;

  /*
    FOLLOW THE APP'S COORDINATE.

    pushCoordinate below sends sky -> app. Nothing sent app -> sky, so a GPS fix
    or a retyped card code moved the pin and the cards and left the sphere
    sitting exactly where it was.

    Recentres only when the new position falls OUTSIDE the current field. Moving
    the mark always is right -- it is the same cell the cards describe -- but
    yanking the view on every tracking tick would make the sky unusable while
    walking. Following when it needs to is what the Earth map does.

    _pushing guards the echo: a sky click calls pushCoordinate, which sets
    AppState, which fires this. Without the flag every click would re-enter and
    redraw twice.
  */
  function onExternalCoordinate(c) {
    if (_pushing || !host || !renderer || !c) return;
    if (typeof c.lat !== 'number' || typeof c.lon !== 'number') return;
    if (!isFinite(c.lat) || !isFinite(c.lon)) return;

    var ra = ((c.lon % 360) + 360) % 360;
    if (Math.abs(c.lat - mark.dec) < 1e-12 &&
        Math.abs(ra - mark.ra) < 1e-12) return;          // already there

    mark = { ra: ra, dec: c.lat };

    var centre = renderer.getCenter();
    var half = renderer.getFovDeg() / 2;
    var sep = 180;
    try {
      var S = _Sky();
      if (S && S.separationDeg) sep = S.separationDeg(centre[0], centre[1], ra, c.lat);
    } catch (e) {}
    if (sep > half * 0.8) renderer.setCenter(ra, c.lat);

    draw();
  }

  function watchCoordinate() {
    if (_coordUnsub) return;
    try {
      if (global.AppState && global.AppState.subscribe) {
        _coordUnsub = global.AppState.subscribe('coordinate', onExternalCoordinate);
      }
    } catch (e) { _coordUnsub = null; }
  }

  function unwatchCoordinate() {
    if (!_coordUnsub) return;
    try { if (typeof _coordUnsub === 'function') _coordUnsub(); } catch (e) {}
    _coordUnsub = null;
  }

  function pushCoordinate(decDeg, raDeg) {
    var lon = raDeg > 180 ? raDeg - 360 : raDeg;
    var pushed = false;
    _pushing = true;                     // suppress the echo through AppState
    try {
      if (global.CardRenderer && global.CardRenderer.setCoordinate) {
        global.CardRenderer.setCoordinate(decDeg, lon);
        pushed = true;
      }
    } catch (e) {}
    // Keep AppState coherent for anything that reads it directly.
    // Harmless if CardRenderer already ran; the bridge is idempotent.
    try {
      if (global.AppState && global.AppState.set) {
        global.AppState.set('coordinate', { lat: decDeg, lon: lon });
        pushed = true;
      }
    } catch (e) {}
    _pushing = false;
    return pushed;
  }

  /*
    Declare which sphere we are on, so other modules can stop volunteering
    Earth-specific information. geosonify-bip39-entry.js reads this to suppress
    its region hints and — more importantly — to avoid sending a celestial
    position to Nominatim.

    AppState is the right home for this: the URL parser already writes the same
    shape from ?frame=, so a URL-set frame and a UI-set frame are read
    identically by everything downstream.
  */
  function setFrame(key, sphere) {
    try {
      if (global.AppState && global.AppState.set) {
        global.AppState.set('frame', {
          key: key, sphere: sphere, epoch: sphere === 'sky' ? 'J2000' : null, explicit: false
        });
      }
    } catch (e) {}
  }

  /*
    Shapes.

    Everything here is angular, because on a sphere everything IS. A shape is
    stored as its PARAMETERS, not as a baked vertex list, so it can be re-drawn
    at any zoom without resampling error and so it can later be written to a URL
    as a handful of numbers rather than a polygon.

    Rendering goes through the same overlay projector the cells use, which means
    a shape is clipped at the limb, split at a projection wrap, and never closed
    across a chord — for free, and identically whichever renderer is live.

    { annotate: true, indexOffset: k } marks a shape whose vertices are the
    shape's points k, k+1, ... in the numbering lbl= and sty= use; only those
    shapes carry labels and styles.
  */
  function addShape(spec) {
    if (!_Shapes()) return null;
    spec.id = spec.id || ('s' + (shapes.length + 1));
    shapes.push(spec);
    draw();
    return spec.id;
  }

  function clearShapes() { shapes = []; draw(); }

  // ── ♪ hear this point (v0.13) ───────────────────────────────────────────
  var FEEDBACK_SRC = 'js/lib/geosonify-starpin-feedback.js?v=20261130c';
  var _fbLoading = null;
  function _feedback() {
    if (global.GeosonifyStarpinFeedback) return Promise.resolve(global.GeosonifyStarpinFeedback);
    if (_fbLoading) return _fbLoading;
    _fbLoading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = FEEDBACK_SRC; s.async = true;
      s.onload = function () { global.GeosonifyStarpinFeedback ? res(global.GeosonifyStarpinFeedback) : rej(new Error('not loaded')); };
      s.onerror = function () { _fbLoading = null; rej(new Error('could not load')); };
      document.head.appendChild(s);
    });
    return _fbLoading;
  }
  // The active music card, as a card key and its scale: a Suggested card
  // resolves to the scale card it shows; any non-music card means the classic
  // Music card (C major), whose code every place has.
  function activeMusicCard() {
    try {
      var CR = global.CardRenderer, cs = CR && CR.getCardState ? CR.getCardState() : null;
      var k = (cs && cs.active) || '';
      if (CR && CR.resolveMusicCardKey) k = CR.resolveMusicCardKey(k) || k;
      if (k.indexOf('scale_') === 0) return { key: k, scale: k.slice(6) };
    } catch (e) {}
    return { key: 'music', scale: 'cmajor' };
  }
  // The Earth engine's octave for group i of n (audio-service.js
  // compressOctave plus transpose), read from AudioService when it is loaded;
  // otherwise its defaults (no compression, no transpose): group i, octave i.
  function engineOctaveOf(n) {
    var AS = global.AudioService, f = 1, tr = 0;
    try { if (AS && AS.getOctaveCompression) f = Math.max(1, AS.getOctaveCompression() || 1); } catch (e) {}
    try { if (AS && AS.getTranspose) tr = AS.getTranspose() || 0; } catch (e) {}
    var span = Math.max(0, n - 1), lift = f > 1 ? Math.floor((span - Math.floor(span / f)) / 2) : 0;
    return function (i) { return (f > 1 ? Math.floor(i / f) + lift : i) + tr; };
  }
  // ♪ Hear it: the star's location as its music code on that card, voiced as
  // the Earth engine voices a place: each comma-separated group in its own
  // octave (30 Nov 2026; it first played an invented run, then crammed every
  // group into one octave).
  function hearCell() {
    if (!mark || typeof global.encodeCardCoordinate !== 'function') return;
    var card = activeMusicCard(), code = '';
    try { code = global.encodeCardCoordinate(card.key, mark.dec, mark.ra > 180 ? mark.ra - 360 : mark.ra) || ''; } catch (e) {}
    if (!code) return;
    // unlock() must run inside the tap, before any await, for iOS.
    var fb = global.GeosonifyStarpinFeedback;
    if (fb && fb.unlock) { try { fb.unlock(); } catch (e) {} }
    _feedback().then(function (F) {
      try { if (F.unlock) F.unlock(); } catch (e) {}
      var n = String(code).split(',').filter(function (g) { return g.trim(); }).length;
      setTimeout(function () { F.playPlaceCode(code, card.scale, { octaveOf: engineOctaveOf(n) }); }, 120);
    }, function () {
      try { if (typeof global.showToast === 'function') global.showToast('Sound could not be loaded', 'error'); } catch (e) {}
    });
  }

  // ── compare two surveys behind a divider (v0.16) ────────────────────────
  var SKY_SWIPE = true;                 // false turns the sky comparison off everywhere
  var cmpWanted = null;                 // { key, o: 'v'|'h', pct }
  var cmp = null;                       // { r2, el, div, tagA, tagB, ready }
  var CMP_KEYS = ['best', 'jwst', 'hst', 'eso', 'ps1', 'dss'];
  function _surveyLabel(k) {
    if (k === 'best') return 'Best';
    var Al = _Aladin(), src = Al && Al.imagerySource ? Al.imagerySource(k) : null;
    return (src && src.label) || String(k).toUpperCase();
  }
  function _parseSwipe(sw) {
    var m = /^([vh])(\d{1,2})$/.exec(String(sw || 'v50'));
    var pct = m ? Math.max(5, Math.min(95, parseInt(m[2], 10))) : 50;
    return { o: m ? m[1] : 'v', pct: pct };
  }
  // ── v0.18: one press picture ─────────────────────────────────────────
  var picWanted = null;   // { ref, rec, state: 'loading'|'shown'|'failed'|'waiting', loaded, opacity, why }
  var PICS_SRC = 'js/lib/geosonify-sky-pictures.js?v=20261206';
  var _picsLibP = null;
  function _picsLib() {
    if (global.GeosonifySkyPictures) return Promise.resolve(global.GeosonifySkyPictures);
    if (_picsLibP) return _picsLibP;
    _picsLibP = new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = PICS_SRC;
      sc.onload = function () { global.GeosonifySkyPictures ? res(global.GeosonifySkyPictures) : rej(new Error('not loaded')); };
      sc.onerror = function () { _picsLibP = null; rej(new Error('could not load the picture code')); };
      document.head.appendChild(sc);
    });
    return _picsLibP;
  }
  function _picLabel() {
    if (!picWanted) return '';
    if (picWanted.own) return picWanted.ref.name;
    var r = picWanted.rec, L = picWanted.loaded;
    var name = (r && r.name) || (L && L.title) || picWanted.ref.id;
    var who = (r && r.credit) || (L && L.credit) || '';
    return name + (who ? ' \u00b7 ' + who : '') + (r && r.year ? ' \u00b7 ' + r.year : '');
  }
  function syncPicBar() {
    if (!els || !els.picBar) return;
    if (!picWanted) { els.picBar.style.display = 'none'; return; }
    els.picBar.style.display = 'flex';
    var st = picWanted.state;
    var label = st === 'loading' ? 'Loading picture\u2026 ' + (picWanted.own ? picWanted.ref.name : picWanted.ref.id)
              : st === 'failed' ? 'Picture not shown: ' + (picWanted.why || 'it could not be loaded')
              : st === 'waiting' ? _picLabel() + ' (shown once the sky imagery is on)'
              : '\ud83d\uddbc ' + _picLabel();
    els.picName.textContent = label;
    els.picName.title = label + ' \u2014 open its page';
    els.picName.href = picWanted.ref.page;
    els.picOp.style.display = st === 'shown' ? '' : 'none';
    var canLine = !!(picWanted.own && st === 'shown' && !readOnly());
    els.picMatchBtn.style.display = canLine ? '' : 'none';
    els.picFlipBtn.style.display = canLine && !picMatch ? '' : 'none';
    var canSave = !!((st === 'shown' || st === 'waiting') && picWanted.loaded && picWanted.loaded.wcs && !picMatch);
    els.picSaveBtn.style.display = canSave ? '' : 'none';
    if (!canSave) els.picSaveMenu.style.display = 'none';
    els.picMatchBtn.textContent = picMatch ? 'Done' : '\ud83d\udccd Match stars';
    els.picMatchBtn.style.background = picMatch ? '#fbbf24' : '#111827';
    els.picMatchBtn.style.color = picMatch ? '#0b0f19' : '#e5e7eb';
    els.picOp.value = String(Math.round((picWanted.opacity == null ? 1 : picWanted.opacity) * 100));
  }
  // The picture's centre and a field that frames it, from its WCS.
  function _picFrame(w) {
    var D = Math.PI / 180, cr = (w.CROTA2 || 0) * D;
    var dx = (w.NAXIS1 / 2 + 0.5) - w.CRPIX1, dy = (w.NAXIS2 / 2 + 0.5) - w.CRPIX2;
    var x = (w.CDELT1 * Math.cos(cr) * dx - w.CDELT2 * Math.sin(cr) * dy) * D;
    var y = (w.CDELT1 * Math.sin(cr) * dx + w.CDELT2 * Math.cos(cr) * dy) * D;
    var a0 = w.CRVAL1 * D, d0 = w.CRVAL2 * D;            // gnomonic (TAN) inverse
    var den = Math.cos(d0) - y * Math.sin(d0);
    var ra = a0 + Math.atan2(x, den);
    var dec = Math.atan2(Math.sin(d0) + y * Math.cos(d0), Math.sqrt(x * x + den * den));
    var size = Math.max(Math.abs(w.CDELT1) * w.NAXIS1, Math.abs(w.CDELT2) * w.NAXIS2);
    return { ra: ((ra / D) % 360 + 360) % 360, dec: dec / D, fovDeg: size * 1.15 };
  }
  function applyPicture(frame) {
    if (!picWanted || !picWanted.loaded) return;
    if (!renderer || rendererKind !== 'aladin' || typeof renderer.showPicture !== 'function') {
      picWanted.state = 'waiting'; syncPicBar();
      // v0.19: the imagery renderer refuses a view zoomed in past its floor (a
      // point's cell, say), and only it can draw pictures: frame the picture
      // on the chart now, so the imagery can take over and show it.
      // v0.20: press pictures too (a skypic= link opened at the Earth map's
      // zoom, 20 degrees wide, once the imagery arrived: Greg, 20 Dec).
      if (frame && !renderer) picWanted.frameWanted = true;   // framed once the view opens
      if (frame && renderer && (picWanted.own || picWanted.loaded.wcs)) {
        picWanted.frameWanted = false;
        framedOnShape = true;           // a field chosen on purpose: no re-match into the cell
        try { var f0 = picWanted.own ? _ownFrame(picWanted) : _picFrame(picWanted.loaded.wcs); renderer.setCenter(f0.ra, f0.dec); renderer.setFovDeg(f0.fovDeg); draw(); retryImageryIfShallowEnough(renderer); } catch (e) {}
      }
      return;
    }
    var mine = picWanted;
    if (frame) {
      var f = mine.own ? _ownFrame(mine) : _picFrame(mine.loaded.wcs);
      framedOnShape = true;             // v0.20: press pictures too, so the imagery swap keeps this field
      try { renderer.setCenter(f.ra, f.dec); renderer.setFovDeg(f.fovDeg); } catch (e) {}
    }
    renderer.showPicture({ blobUrl: mine.loaded.blobUrl, wcs: mine.loaded.wcs, name: _picLabel(), imgFormat: mine.loaded.imgFormat }).then(function () {
      if (picWanted !== mine) return;
      mine.state = 'shown';
      if (typeof renderer.setPictureOpacity === 'function') renderer.setPictureOpacity(picMatch && picMatch.pending ? Math.min(0.15, mine.opacity) : mine.opacity);
      syncPicBar(); emit('picture', getPicture());
      if (mine.matchWhenShown) { mine.matchWhenShown = false; if (!picMatch) startPicMatch(); }
    }, function (e) {
      if (picWanted !== mine || (e && e.message === 'replaced')) return;
      mine.state = 'failed'; mine.why = 'the sky viewer could not place it (' + (e && e.message || e) + ')';
      syncPicBar(); emit('picture', getPicture());
    });
  }
  /*
    setPicture(v, rec): v is 'site:id' (a skypic= value) or a reference from
    GeosonifySkyPictures.pictureRef; null takes the picture off. rec, the
    catalogue entry, names it (looked up when not given). Returns false for
    something that is not a picture we can fetch.
  */
  function setPicture(v, rec) {
    if (picMatch) stopPicMatch(true);
    if (picWanted) {
      if (renderer && typeof renderer.hidePicture === 'function') renderer.hidePicture();
      if (picWanted.loaded && picWanted.loaded.blobUrl) { try { URL.revokeObjectURL(picWanted.loaded.blobUrl); } catch (e) {} }
      picWanted = null;
    }
    if (!v) { syncPicBar(); emit('picture', null); return true; }
    if (typeof v === 'string' && !/^(esahubble|esawebb|eso):[a-z0-9_-]{2,40}$/i.test(v.trim())) return false;
    var mine = picWanted = { ref: typeof v === 'string' ? { id: v.split(':')[1], page: '#' } : v, rec: rec || null,
                             state: 'loading', loaded: null, opacity: 1, why: '' };
    syncPicBar();
    _picsLib().then(function (P) {
      if (picWanted !== mine) return;
      if (typeof v === 'string') mine.ref = P.parseSkypic(v);
      syncPicBar();
      if (!mine.rec) P.load().then(function (cat) { if (picWanted === mine) { mine.rec = P.findRef(cat, mine.ref); syncPicBar(); } }, function () {});
      return P.loadPicture(mine.ref.jpeg).then(function (loaded) {
        if (picWanted !== mine) { try { URL.revokeObjectURL(loaded.blobUrl); } catch (e) {} return; }
        mine.loaded = loaded;
        applyPicture(true);
      });
    }).catch(function (e) {
      if (picWanted !== mine) return;
      mine.state = 'failed'; mine.why = (e && e.message) || String(e);
      syncPicBar(); emit('picture', getPicture());
    });
    emit('picture', getPicture());
    return true;
  }
  /* ── v0.20: saving the alignment (GeosonifySkyPicfit v1.1) ──
     A FITS WCS header (text, bottom-origin) and AVM tags (XMP sidecar) for
     the picture's own file: a Commons picture is read here as a copy at most
     2,560 pixels wide, so Commons is asked for the original's size and the
     WCS scaled to it. And, for your own JPEG picture, a copy of the very
     bytes shown, with AVM tags written in, which WorldWide Telescope, Aladin
     and PyAVM (and Geosonify) place by themselves. */
  function _saveText(text, name, type) {
    if (!text) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: type || 'text/plain' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  function _toast(msg, kind) { try { if (global.showToast) global.showToast(msg, kind); } catch (e) {} }
  function _picFileName() {
    var mine = picWanted; if (!mine) return 'picture.jpg';
    var p = mine.own ? mine.ref.pic : (mine.ref.jpeg || mine.ref.id || 'picture.jpg');
    var m = /^commons:(.+)$/i.exec(p);
    var n = m ? m[1] : decodeURIComponent(String(p).split(/[?#]/)[0].split('/').pop() || 'picture.jpg');
    n = n.replace(/ /g, '_').replace(/[^\w.\-]+/g, '_').slice(-80);
    return /\.[a-z0-9]{2,4}$/i.test(n) ? n : n + '.jpg';
  }
  function _picBase() { return _picFileName().replace(/\.[a-z0-9]+$/i, '') || 'picture'; }
  function _shareLink() { try { return String(global.location.href).replace(/#(?!\?).*$/, ''); } catch (e) { return ''; } }
  // The WCS for the picture's own file: [wcs, note].
  function _wcsForFile() {
    var mine = picWanted, PF = global.GeosonifySkyPicfit, w = mine.loaded.wcs;
    var m = mine.own && /^commons:(.+)$/i.exec(mine.ref.pic);
    if (!m || typeof fetch !== 'function') return Promise.resolve([w, mine.loaded.width + ' \u00d7 ' + mine.loaded.height + ' pixels']);
    var url = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=size&format=json&origin=*&titles=' +
      encodeURIComponent('File:' + m[1].replace(/_/g, ' '));
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var pages = (j && j.query && j.query.pages) || {}, pg = pages[Object.keys(pages)[0]];
      var ii = pg && pg.imageinfo && pg.imageinfo[0];
      if (!(ii && ii.width > 0 && ii.height > 0)) throw new Error('no size');
      return [PF.scaleWcs(w, ii.width, ii.height), ii.width + ' \u00d7 ' + ii.height + ' pixels, the original on Commons'];
    });
  }
  function _fillSaveMenu(menu) {
    menu.innerHTML = '';
    var mine = picWanted, PF = global.GeosonifySkyPicfit;
    if (!mine || !mine.loaded || !mine.loaded.wcs || !PF || !PF.wcsHeaderText) return;
    var items = [
      ['FITS WCS header', function () {
        _wcsForFile().then(function (r) {
          _saveText(PF.wcsHeaderText(r[0], { name: _picFileName(), link: _shareLink(), date: new Date().toISOString().slice(0, 10) }), _picBase() + '.wcs.txt');
          _toast('FITS WCS header for ' + _picFileName() + ' (' + r[1] + ')');
        }).catch(function () { _toast('Could not find the size of the picture\u2019s own file, so nothing was saved', 'error'); });
      }],
      ['AVM tags (.xmp)', function () {
        _wcsForFile().then(function (r) {
          _saveText(PF.avmXmp(r[0], { name: _picLabel(), link: _shareLink() }), _picBase() + '.xmp', 'application/rdf+xml');
          _toast('AVM tags for ' + _picFileName() + ' (' + r[1] + ')');
        }).catch(function () { _toast('Could not find the size of the picture\u2019s own file, so nothing was saved', 'error'); });
      }]
    ];
    if (mine.own && mine.loaded.imgFormat === 'jpeg') {
      items.push(['This picture with AVM tags (.jpg)', function () {
        fetch(mine.loaded.blobUrl).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
          var out = PF.jpegWithXmp(new Uint8Array(buf), PF.avmXmp(mine.loaded.wcs, { name: _picLabel(), link: _shareLink() }));
          if (!out) throw new Error('not a JPEG');
          _saveText(new Blob([out], { type: 'image/jpeg' }), _picBase() + '_avm.jpg');
          _toast('The picture as shown here (' + mine.loaded.width + ' \u00d7 ' + mine.loaded.height + ' pixels), with AVM tags written in');
        }).catch(function () { _toast('Could not write the tags into this picture', 'error'); });
      }]);
    }
    items.forEach(function (it) {
      var b = el('button', 'text-align:left; padding:6px 10px; border-radius:8px; border:1px solid #334155; background:#0b0f19; ' +
        'color:#e5e7eb; cursor:pointer; font-size:12.5px; white-space:nowrap;');
      b.type = 'button'; b.textContent = it[0];
      b.addEventListener('click', function (ev) { ev.stopPropagation(); menu.style.display = 'none'; it[1](); });
      menu.appendChild(b);
    });
  }

  function getPicture() {
    if (picWanted && picWanted.own) {
      var PF = global.GeosonifySkyPicfit;
      return { own: true, pic: picWanted.ref.pic, picfit: PF && picWanted.corners ? PF.picfitValue(picWanted.corners) : null,
               picop: Math.round((picWanted.opacity == null ? 1 : picWanted.opacity) * 100),
               state: picWanted.state, page: picWanted.ref.page, label: _picLabel(), opacity: picWanted.opacity, why: picWanted.why };
    }
    if (!picWanted || !picWanted.ref || !picWanted.ref.skypic) return null;
    return { skypic: picWanted.ref.skypic, state: picWanted.state, page: picWanted.ref.page, label: _picLabel(),
             opacity: picWanted.opacity, why: picWanted.why };
  }


  /* ── v0.19: YOUR OWN PICTURE ON THE SKY (pic= / picfit= on a sky link) ──
     WP3.9 step 3. Any picture whose server lets its pixels be read (Aladin
     draws pictures by reading them: Wikimedia's upload server, ESA/Hubble,
     ESA/Webb and ESO do). Placed by three corners (GeosonifySkyPicfit: a TAN
     plane at the picture's middle), lined up by Match stars, or read from a
     WCS header such as astrometry.net's. */
  var PICFIT_SRC = 'js/lib/geosonify-sky-picfit.js?v=20261220';
  var _picfitP = null;
  function _picfitLib() {
    if (global.GeosonifySkyPicfit) return Promise.resolve(global.GeosonifySkyPicfit);
    if (_picfitP) return _picfitP;
    _picfitP = new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = PICFIT_SRC;
      sc.onload = function () { global.GeosonifySkyPicfit ? res(global.GeosonifySkyPicfit) : rej(new Error('not loaded')); };
      sc.onerror = function () { _picfitP = null; rej(new Error('could not load the picture code')); };
      document.head.appendChild(sc);
    });
    return _picfitP;
  }
  function _ownFrame(mine) {
    var PF = global.GeosonifySkyPicfit, k = mine.corners, W = mine.loaded.width, H = mine.loaded.height;
    var c = PF.atFrac(k, W, H, 0.5, 0.5);
    var d = Math.max(PF.sepArcsec(k.tr, k.bl), PF.sepArcsec(k.tl, PF.atFrac(k, W, H, 1, 1))) / 3600;
    return { ra: c[0], dec: c[1], fovDeg: Math.max(d * 1.1, 1 / 60) };
  }
  // Read a picture's pixels (CORS), trying each address in turn.
  function _loadPixels(urls) {
    var i = 0;
    function next(lastErr) {
      if (i >= urls.length) return Promise.reject(lastErr || new Error('no address to read it from'));
      var url = urls[i++];
      var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var t = ctl ? setTimeout(function () { ctl.abort(); }, 30000) : null;
      return fetch(url, ctl ? { mode: 'cors', signal: ctl.signal } : { mode: 'cors' }).then(function (r) {
        if (t) clearTimeout(t);
        if (!r.ok) throw new Error('the picture is not there (HTTP ' + r.status + ')');
        return r.blob();
      }).then(function (blob) {
        var type = blob.type || (/\.png($|\?)/i.test(url) ? 'image/png' : 'image/jpeg');
        var blobUrl = URL.createObjectURL(blob);
        return new Promise(function (res, rej) {
          var im = new Image();
          im.onload = function () { res({ blobUrl: blobUrl, width: im.naturalWidth, height: im.naturalHeight, im: im, url: url,
                                         imgFormat: /png/i.test(type) ? 'png' : 'jpeg' }); };
          im.onerror = function () { URL.revokeObjectURL(blobUrl); rej(new Error('the picture would not decode')); };
          im.src = blobUrl;
        });
      }, function (e) {
        if (t) clearTimeout(t);
        var why = e && e.name === 'AbortError' ? new Error('the picture took too long to arrive')
                : e instanceof TypeError ? new Error((url.split('/')[2] || 'its site') + ' does not let other sites read its pictures, which the sky viewer needs')
                : e;
        throw why;
      }).catch(function (e) { return next(e); });
    }
    return next(null);
  }
  /*
    setOwnPicture(spec): spec = { pic, corners?, header?, opacity?, fit?,
    match? }. pic: 'commons:<file>' or an https address. corners { tl, tr,
    bl } as [ra, dec]; or header { wcs, width, height, origin } from
    GeosonifySkyPicfit.parseHeader; or neither, and the picture is put in the
    middle of the view, 60% of its width, north up, ready to Match stars.
    Returns false for an address that cannot be used.
  */
  function setOwnPicture(spec) {
    spec = spec || {};
    var pic = String(spec.pic || '').trim();
    if (!/^commons:.+/i.test(pic) && !/^https:\/\/\S+$/i.test(pic)) return false;
    setPicture(null);
    var name = /^commons:/i.test(pic) ? pic.slice(8).replace(/_/g, ' ').replace(/\.[a-z0-9]+$/i, '')
             : decodeURIComponent(pic.split(/[?#]/)[0].split('/').pop() || 'Picture');
    var page = /^commons:/i.test(pic) ? 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(pic.slice(8).replace(/ /g, '_')) : pic;
    var mine = picWanted = { own: true, ref: { pic: pic, name: name, page: page, id: name }, rec: null, state: 'loading',
                             loaded: null, corners: spec.corners || null, opacity: spec.opacity == null ? 1 : spec.opacity, why: '' };
    syncPicBar();
    _picfitLib().then(function (PF) {
      if (picWanted !== mine) return;
      return _loadPixels(PF.pixelUrls(pic)).then(function (L) {
        if (picWanted !== mine) { try { URL.revokeObjectURL(L.blobUrl); } catch (e) {} return; }
        mine.loaded = L;
        // v0.20: a picture that carries AVM tags (WorldWide Telescope's and
        // observatories' format, or one saved from here) places itself.
        var avmP = (!mine.corners && !spec.header) ? _avmCorners(L, PF) : Promise.resolve(null);
        return avmP.then(function (k) {
        if (picWanted !== mine) return;
        if (k) { mine.corners = k; spec = Object.assign({}, spec, { fit: true }); mine.fromAvm = true; }
        if (!mine.corners && spec.header) {
          var h = spec.header;
          mine.corners = PF.wcsToCorners(h.wcs, h.width || L.width, h.height || L.height, h.origin);
          if (!mine.corners) throw new Error('the header does not place the picture');
        }
        var placed = !mine.corners;
        // B28 (20 Dec): a sky link with pic= and no picfit= arrives before the
        // sky has a centre (no renderer, no mark yet); wait for one.
        return (placed ? _whenCentre() : Promise.resolve()).then(function () {
        if (picWanted !== mine) return;
        if (placed) {
          var c = renderer ? renderer.getCenter() : [mark.ra, mark.dec], f = renderer ? renderer.getFovDeg() : 1;
          mine.corners = PF.cornersInView(c[0], c[1], f || 1, L.width, L.height);
        }
        L.wcs = PF.cornersToWcs(mine.corners, L.width, L.height);
        applyPicture(!!spec.fit && !placed);
        emit('picture', getPicture());
        if (mine.fromAvm) _toast('Placed from the picture\u2019s own AVM tags');
        if (spec.match || placed) mine.matchWhenShown = true;
        });
        });
      });
    }).catch(function (e) {
      if (picWanted !== mine) return;
      mine.state = 'failed'; mine.why = (e && e.message) || String(e);
      syncPicBar(); emit('picture', getPicture());
    });
    emit('picture', getPicture());
    return true;
  }
  // Resolves once the sky has a centre to put a picture in (30 s at most).
  function _whenCentre() {
    return new Promise(function (res, rej) {
      var t0 = Date.now();
      (function poll() {
        if (renderer || mark) return res();
        if (Date.now() - t0 > 30000) return rej(new Error('the sky view never opened'));
        setTimeout(poll, 250);
      })();
    });
  }
  // Corners from AVM tags in the picture's bytes (JPEG XMP), or null.
  function _avmCorners(L, PF) {
    if (!L.blobUrl || typeof fetch !== 'function') return Promise.resolve(null);
    var xmp = null;
    return fetch(L.blobUrl).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var text = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, Math.min(buf.byteLength, 1000000))));
      var i = text.indexOf('<x:xmpmeta'), j = text.indexOf('</x:xmpmeta>');
      if (i < 0 || j < 0 || text.indexOf('avm:Spatial.') < 0) return null;
      xmp = text.slice(i, j);
      return _picsLib();
    }).then(function (P) {
      if (!P || !xmp) return null;
      var w = P.wcsFromAvm(xmp, L.width, L.height);
      if (!w || !/^RA---TAN/.test(w.CTYPE1)) return null;
      // Spatial.CDMatrix (deprecated in AVM 1.2, written here) keeps a skewed fit exactly.
      var cdm = P.avmValues(xmp, 'Spatial.CDMatrix'), dim = P.avmValues(xmp, 'Spatial.ReferenceDimension');
      if (cdm && cdm.length === 4 && cdm.every(function (x) { return isFinite(+x) && x !== ''; })) {
        var fx = dim && +dim[0] ? L.width / +dim[0] : 1, fy = dim && +dim[1] ? L.height / +dim[1] : fx;
        w.CD1_1 = +cdm[0] / fx; w.CD1_2 = +cdm[1] / fy; w.CD2_1 = +cdm[2] / fx; w.CD2_2 = +cdm[3] / fy;
      }
      return PF.wcsToCorners(w, L.width, L.height, 'bottom');
    }).catch(function () { return null; });
  }
  function setOwnCorners(k) {
    var mine = picWanted, PF = global.GeosonifySkyPicfit;
    if (!mine || !mine.own || !mine.loaded || !PF) return;
    mine.corners = k;
    mine.loaded.wcs = PF.cornersToWcs(k, mine.loaded.width, mine.loaded.height);
    applyPicture(false);
    placePicMarks();
    emit('picture', getPicture());
  }
  function flipOwnPicture() {
    var PF = global.GeosonifySkyPicfit;
    if (picWanted && picWanted.own && picWanted.corners && PF) setOwnCorners(PF.flipVertical(picWanted.corners));
  }

  // ── Match stars ──
  var picMatch = null;      // { pairs: [{u, v, ra, dec, snapped}], pending: {u, v}|null, opacity, note }
  var picMatchBox = null, picMarks = null;
  function _matchUi() {
    if (!els) return;
    if (!picMatchBox) {
      picMatchBox = el('div', 'position:absolute; left:8px; right:8px; bottom:34px; z-index:11; display:none; flex-wrap:wrap; align-items:center; gap:6px; ' +
        'padding:6px 8px; border-radius:10px; background:rgba(251,191,36,.95); color:#0b0f19; ' +
        'font:12.5px/1.35 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; box-shadow:0 1px 5px rgba(0,0,0,.5);');
      ['pointerdown', 'touchstart', 'mousedown', 'wheel', 'click'].forEach(function (t) {
        picMatchBox.addEventListener(t, function (ev) { ev.stopPropagation(); }, { passive: true });
      });
      els.canvasWrap.appendChild(picMatchBox);
      picMarks = el('div', 'position:absolute; left:0; top:0; right:0; bottom:0; z-index:10; pointer-events:none;');
      els.canvasWrap.appendChild(picMarks);
    }
    if (!picMatch) { picMatchBox.style.display = 'none'; picMarks.innerHTML = ''; return; }
    picMatchBox.style.display = 'flex';
    var n = picMatch.pairs.length;
    var txt = picMatch.busy ? 'Finding the star…'
      : picMatch.pending ? (n + 1) + ': now tap the same star on the sky (the picture is faded; pan and zoom as you need).'
      : (n === 0 ? '1: tap a star on the picture.' : (n + 1) + ': tap another star on the picture, or Done.');
    picMatchBox.innerHTML = '';
    var t = el('div', 'flex:1 1 180px; min-width:0;');
    t.textContent = (picMatch.note ? picMatch.note + ' ' : '') + txt;
    picMatchBox.appendChild(t);
    if (n || picMatch.pending) {
      var u = el('button', 'height:28px; padding:0 10px; border-radius:8px; border:1px solid rgba(0,0,0,.35); background:transparent; color:#0b0f19; cursor:pointer;');
      u.type = 'button'; u.textContent = '↶ Undo'; u.addEventListener('click', function (ev) { ev.stopPropagation(); undoPicMatch(); });
      picMatchBox.appendChild(u);
    }
    var d = el('button', 'height:28px; padding:0 12px; border-radius:8px; border:0; background:#0b0f19; color:#fbbf24; font-weight:600; cursor:pointer;');
    d.type = 'button'; d.textContent = 'Done'; d.addEventListener('click', function (ev) { ev.stopPropagation(); stopPicMatch(); });
    picMatchBox.appendChild(d);
    placePicMarks();
  }
  // On a phone the editor's map box is short: while matching stars it grows
  // to about 62% of the screen, and goes back on Done (as on the Earth map).
  var _savedBoxH = null;
  function _growBox() {
    var b = document.getElementById('mapContainerMobile');
    if (!b || b.offsetParent === null || _savedBoxH !== null || b.offsetHeight >= global.innerHeight * 0.55) return;
    _savedBoxH = b.style.height || '';
    b.style.height = Math.round(global.innerHeight * 0.62) + 'px';
    try { global.dispatchEvent(new Event('resize')); } catch (e) {}
    try { var r = b.getBoundingClientRect(); if (r.top < 0 || r.bottom > global.innerHeight) b.scrollIntoView({ block: 'start' }); } catch (e) {}
  }
  function _shrinkBox() {
    if (_savedBoxH === null) return;
    var b = document.getElementById('mapContainerMobile');
    if (b) b.style.height = _savedBoxH;
    _savedBoxH = null;
    try { global.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  function startPicMatch() {
    if (!picWanted || !picWanted.own || picWanted.state !== 'shown' || readOnly()) return;
    _growBox();
    picMatch = { pairs: [], pending: null, opacity: picWanted.opacity, note: '' };
    syncPicBar(); _matchUi();
  }
  function stopPicMatch(quiet) {
    if (!picMatch) return;
    var op = picMatch.opacity;
    picMatch = null;
    _shrinkBox();
    if (picWanted) { picWanted.opacity = op; if (renderer && renderer.setPictureOpacity) renderer.setPictureOpacity(op); }
    syncPicBar(); _matchUi();
    if (!quiet) emit('picture', getPicture());
  }
  function undoPicMatch() {
    if (!picMatch) return;
    if (picMatch.pending) { picMatch.pending = null; _fade(false); }
    else if (picMatch.pairs.length) { picMatch.pairs.pop(); if (picMatch.pairs.length >= 2) _refit(); }
    picMatch.note = '';
    _matchUi();
  }
  function _fade(on) {
    if (!picWanted || !renderer || !renderer.setPictureOpacity) return;
    renderer.setPictureOpacity(on ? Math.min(0.15, picMatch.opacity) : picMatch.opacity);
  }
  function _screenDeg() { var a = measuredAsp(); return a ? a / 3600 : null; }
  /*
    The star in the picture: the brightest pixel near the tap, then the
    brightness-weighted centre of the 5 × 5 pixels around it, above their
    floor. Needs the picture's pixels (read already, so no new request).
  */
  function _starInPicture(u, v) {
    var L = picWanted.loaded, PF = global.GeosonifySkyPicfit;
    try {
      if (!L.data) {
        var cv = document.createElement('canvas'); cv.width = L.width; cv.height = L.height;
        var cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(L.im, 0, 0);
        L.data = cx.getImageData(0, 0, L.width, L.height).data;
      }
      var scr = _screenDeg(), w = L.wcs, cd = PF.cdOf(w);
      var picDeg = Math.sqrt(Math.abs(cd[0] * cd[3] - cd[1] * cd[2]));
      var r = Math.max(3, Math.min(60, Math.round((scr ? 14 * scr : 0) / picDeg) || 8));
      var x0 = Math.round(u * L.width), y0 = Math.round(v * L.height), best = -1, bx = x0, by = y0;
      function lum(x, y) { var i = (y * L.width + x) * 4, d = L.data; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
      for (var y = Math.max(0, y0 - r); y <= Math.min(L.height - 1, y0 + r); y++)
        for (var x = Math.max(0, x0 - r); x <= Math.min(L.width - 1, x0 + r); x++) {
          if ((x - x0) * (x - x0) + (y - y0) * (y - y0) > r * r) continue;
          var l = lum(x, y); if (l > best) { best = l; bx = x; by = y; }
        }
      var floor = Infinity, pts = [];
      for (var yy = by - 2; yy <= by + 2; yy++) for (var xx = bx - 2; xx <= bx + 2; xx++) {
        if (xx < 0 || yy < 0 || xx >= L.width || yy >= L.height) continue;
        var ll = lum(xx, yy); pts.push([xx, yy, ll]); if (ll < floor) floor = ll;
      }
      var sw = 0, sx = 0, sy = 0;
      pts.forEach(function (p) { var wgt = p[2] - floor; sw += wgt; sx += wgt * (p[0] + 0.5); sy += wgt * (p[1] + 0.5); });
      if (!sw) return [u, v];
      return [sx / sw / L.width, sy / sw / L.height];
    } catch (e) { return [u, v]; }     // a picture that cannot be read back: the tap as it was
  }
  /*
    The star on the sky: the brightest catalogued star within about 14 screen
    pixels of the tap, from the bright-star list (to magnitude 5) and, unless
    outside lookups are off, Gaia DR3 at CDS VizieR (to G 19). Resolves
    { ra, dec, label } or null (nothing near: the tap is used as it is).
  */
  function _starOnSky(ra, dec) {
    var scr = _screenDeg() || (renderer ? renderer.getFovDeg() / 400 : 0.01);
    var rad = Math.max(1 / 3600, 12 * scr);
    var cands = [];
    try {
      var S = global.GeosonifySkyStars;
      if (S && S.near) S.near(ra, dec, rad).forEach(function (s) {
        var a = s.ra != null ? s : { ra: s[0], dec: s[1], mag: s[2], label: s[3] };
        cands.push({ ra: +a.ra, dec: +a.dec, mag: +a.mag, label: a.label || a.name || '' });
      });
    } catch (e) {}
    var pick = function () { return _pickStar(cands, ra, dec); };
    if (_lookupsOff()) return Promise.resolve(pick());
    var url = 'https://vizier.cds.unistra.fr/viz-bin/asu-tsv?-source=I/355/gaiadr3&-c=' +
      encodeURIComponent(ra.toFixed(6) + (dec >= 0 ? ' +' : ' ') + dec.toFixed(6)) + '&-c.rs=' + (rad * 3600).toFixed(2) +
      '&-out=RA_ICRS,DE_ICRS,Gmag&-sort=Gmag&-out.max=20&Gmag=%3C19';
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : null;
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.ok ? r.text() : ''; }).then(function (txt) {
      if (t) clearTimeout(t);
      String(txt || '').split('\n').forEach(function (line) {
        if (!line || line.charAt(0) === '#') return;
        var f = line.split('\t');
        if (f.length >= 3 && isFinite(parseFloat(f[0])) && isFinite(parseFloat(f[1])) && isFinite(parseFloat(f[2])) && /^\s*[\d.+-]/.test(f[0]))
          cands.push({ ra: parseFloat(f[0]), dec: parseFloat(f[1]), mag: parseFloat(f[2]), label: 'Gaia G ' + parseFloat(f[2]).toFixed(1) });
      });
      return pick();
    }, function () { if (t) clearTimeout(t); return pick(); });
  }
  /*
    Which catalogued star was meant: the nearest to the tap among those within
    2.5 magnitudes of the brightest there. A faint star beside a bright one
    can still be chosen by tapping it; a crowd of faint stars too faint to
    show in the picture cannot pull the tap away from the one that shows.
  */
  function _pickStar(c, ra, dec) {
    c = c.filter(function (s) { return isFinite(s.ra) && isFinite(s.dec); });
    if (!c.length) return null;
    var top = Math.min.apply(null, c.map(function (s) { return isFinite(s.mag) ? s.mag : 99; }));
    var PF = global.GeosonifySkyPicfit;
    c = c.filter(function (s) { return (isFinite(s.mag) ? s.mag : 99) <= top + 2.5; });
    c.sort(function (a, b) { return PF.sepArcsec([a.ra, a.dec], [ra, dec]) - PF.sepArcsec([b.ra, b.dec], [ra, dec]); });
    return c[0];
  }

  function picMatchTap(p) {
    var mine = picWanted, PF = global.GeosonifySkyPicfit;
    if (!picMatch || !mine || !mine.own || !mine.loaded || !PF || picMatch.busy) return;
    var L = mine.loaded;
    if (!picMatch.pending) {
      var f = PF.fracOf(mine.corners, L.width, L.height, p.ra, p.dec);
      if (!f || f[0] < -0.02 || f[0] > 1.02 || f[1] < -0.02 || f[1] > 1.02) { picMatch.note = 'That was off the picture.'; _matchUi(); return; }
      var s = _starInPicture(f[0], f[1]);
      picMatch.pending = { u: s[0], v: s[1] };
      picMatch.note = '';
      _fade(true); _matchUi();
      return;
    }
    picMatch.busy = true; _matchUi();
    _starOnSky(p.ra, p.dec).then(function (star) {
      if (!picMatch || picWanted !== mine) return;
      picMatch.busy = false;
      var pr = { u: picMatch.pending.u, v: picMatch.pending.v, ra: star ? star.ra : p.ra, dec: star ? star.dec : p.dec, snapped: star ? (star.label || 'a star') : null };
      picMatch.pairs.push(pr);
      picMatch.pending = null;
      _fade(false);
      picMatch.note = (star ? 'Snapped to ' + (star.label || 'a catalogued star') + '.' : 'No catalogued star there: used the tap.') +
        (picMatch.pairs.length >= 2 ? ' ' + _refit() : '');
      _matchUi();
    });
  }
  function _refit() {
    var PF = global.GeosonifySkyPicfit, L = picWanted.loaded, P = picMatch.pairs;
    var r = PF.fitPairs(P, L.width, L.height);
    if (!r) return 'Those stars are in a line: add one off to the side.';
    setOwnCorners(r.corners);
    function fmt(a) { return a < 10 ? a.toFixed(1) + '"' : a < 600 ? Math.round(a) + '"' : (a / 60).toFixed(1) + "'"; }
    return 'Fitted to ' + P.length + ' stars' + (P.length < 4 ? ' (position, scale, rotation)' : ' (also stretch and skew)') +
      (P.length > 2 ? '; misses: ' + r.residualsArcsec.map(fmt).join(', ') + '.' : '.');
  }
  function placePicMarks() {
    if (!picMarks) return;
    picMarks.innerHTML = '';
    if (!picMatch || !picWanted || !picWanted.loaded || !renderer) return;
    var PF = global.GeosonifySkyPicfit, L = picWanted.loaded, k = picWanted.corners;
    function mark(ra, dec, label, colour) {
      var q = renderer.project(ra, dec); if (!q) return;
      var d = el('div', 'position:absolute; width:18px; height:18px; margin:-9px 0 0 -9px; border-radius:50%; box-sizing:border-box; ' +
        'border:2px solid ' + colour + '; color:' + colour + '; font:bold 10px/14px system-ui,sans-serif; text-align:center; text-shadow:0 0 3px #000;');
      d.style.left = q[0] + 'px'; d.style.top = q[1] + 'px'; d.textContent = label;
      picMarks.appendChild(d);
    }
    picMatch.pairs.forEach(function (p, i) {
      var a = PF.atFrac(k, L.width, L.height, p.u, p.v);
      if (a) mark(a[0], a[1], i + 1, '#38bdf8');
      mark(p.ra, p.dec, i + 1, '#fbbf24');
    });
    if (picMatch.pending) { var b = PF.atFrac(k, L.width, L.height, picMatch.pending.u, picMatch.pending.v); if (b) mark(b[0], b[1], picMatch.pairs.length + 1, '#38bdf8'); }
  }

  function setCompare(key, swipe) {
    if (!SKY_SWIPE) return false;
    var k = key == null ? null : String(key).toLowerCase();
    if (!k) { cmpWanted = null; removeCompare(); emit('compare', null); return true; }
    if (CMP_KEYS.indexOf(k) < 0 || k === imageryMode) return false;
    var sw = _parseSwipe(swipe);
    cmpWanted = { key: k, o: sw.o, pct: sw.pct };
    removeCompare();
    if (host && rendererKind === 'aladin') buildCompare();
    emit('compare', getCompare());
    return true;
  }
  function getCompare() {
    return cmpWanted ? { key: cmpWanted.key, swipe: cmpWanted.o + Math.round(cmpWanted.pct) } : null;
  }
  /*
    What ⇆ would compare with (30 Nov 2026): only surveys confirmed HERE. If
    every survey but the DSS2 base is "not here" (or unavailable, or not yet
    known), there is nothing worth comparing and ⇆ is not offered.
  */
  function _hereKeys() {
    var st = getImagery(), out = [];
    (st.sources || []).forEach(function (x) {
      if (x.key !== 'dss' && x.status === 'here') out.push(x.key);
    });
    return out;
  }
  function _compareChoice() {
    var here = _hereKeys();
    if (!here.length) return null;
    // A named survey, never "Best": the one seen before if it is here, else
    // the finest that is here (Webb, Hubble, ESO, Pan-STARRS1), else DSS2.
    var order = ['jwst', 'hst', 'eso', 'ps1'];
    var cands = [];
    if (prevImagery && prevImagery !== imageryMode && prevImagery !== 'best') cands.push(prevImagery);
    order.forEach(function (k) { if (here.indexOf(k) >= 0) cands.push(k); });
    cands.push('dss');
    for (var i = 0; i < cands.length; i++) {
      var k = cands[i];
      if (k === imageryMode) continue;
      if (k === 'dss' || here.indexOf(k) >= 0) return k;
    }
    return null;
  }
  function toggleCompare() {
    if (cmpWanted) { setCompare(null); return; }
    var other = _compareChoice();
    if (other) setCompare(other, 'v50');
  }
  function syncCmpButton() {
    if (!els || !els.cmpBtn) return;
    var choice = cmpWanted ? null : _compareChoice();
    var show = SKY_SWIPE && rendererKind === 'aladin' && (!!cmpWanted || !!choice);
    els.cmpBtn.style.display = show ? 'block' : 'none';
    els.cmpBtn.style.background = cmpWanted ? '#325756' : '#1f2937';
    els.cmpBtn.title = cmpWanted ? 'End the comparison' : (choice ? 'Compare with ' + _surveyLabel(choice) : '');
  }
  function applyClip() {
    if (!cmp || !cmpWanted) return;
    var p = cmpWanted.pct, v = cmpWanted.o === 'v';
    cmp.el.style.clipPath = v ? 'inset(0 0 0 ' + p + '%)' : 'inset(' + p + '% 0 0 0)';
    cmp.el.style.webkitClipPath = cmp.el.style.clipPath;
    var d = cmp.div.style;
    if (v) { d.left = p + '%'; d.top = '0'; d.width = '0'; d.height = '100%'; }
    else { d.top = p + '%'; d.left = '0'; d.height = '0'; d.width = '100%'; }
    cmp.line.style.cssText = 'position:absolute; background:rgba(255,255,255,.9); box-shadow:0 0 3px rgba(0,0,0,.8); ' +
      (v ? 'left:-1px; top:0; bottom:0; width:2px;' : 'top:-1px; left:0; right:0; height:2px;');
    cmp.handle.style.left = v ? '-15px' : 'calc(50% - 15px)';
    cmp.handle.style.top = v ? 'calc(50% - 15px)' : '-15px';
    cmp.tagA.textContent = _surveyLabel(imageryMode);
    cmp.tagB.textContent = _surveyLabel(cmpWanted.key);
    cmp.tagA.style.cssText = TAG + (v ? 'right:calc(' + (100 - p) + '% + 8px); bottom:52px;' : 'left:52px; bottom:calc(' + (100 - p) + '% + 8px);');
    cmp.tagB.style.cssText = TAG + (v ? 'left:calc(' + p + '% + 8px); bottom:52px;' : 'left:52px; top:calc(' + p + '% + 8px);');
  }
  var TAG = 'position:absolute; z-index:8; pointer-events:none; padding:2px 7px; border-radius:6px; ' +
            'background:rgba(11,15,25,.78); color:#e5e7eb; font:600 11px/1.4 ui-sans-serif,system-ui,sans-serif;';
  function buildCompare() {
    if (!cmpWanted || !host || !els || rendererKind !== 'aladin' || cmp) return;
    var Al = _Aladin();
    if (!Al || !Al.createAladinRenderer) return;
    var wrap = els.canvasWrap;
    if (!document.getElementById('gs-sky-cmp-style')) {
      var st = document.createElement('style'); st.id = 'gs-sky-cmp-style';
      // The second view never takes a touch: every gesture goes to the first.
      st.textContent = '.gs-sky-cmp, .gs-sky-cmp * { pointer-events: none !important; } .gs-sky-cmp .gs-sky-svg { display: none !important; }';
      document.head.appendChild(st);
    }
    var holder = document.createElement('div');
    holder.className = 'gs-sky-cmp';
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:absolute; inset:0; z-index:1;';
    wrap.appendChild(holder);
    var div = document.createElement('div');
    div.className = 'gs-sky-cmp-divider';
    div.style.cssText = 'position:absolute; z-index:7; touch-action:none;';
    var line = document.createElement('div'), handle = document.createElement('div');
    handle.style.cssText = 'position:absolute; width:30px; height:30px; border-radius:50%; background:#fff; color:#0b0f19; ' +
      'box-shadow:0 1px 5px rgba(0,0,0,.6); display:flex; align-items:center; justify-content:center; font-size:15px; cursor:grab;';
    handle.textContent = '\u21c6';
    handle.setAttribute('role', 'slider'); handle.setAttribute('aria-label', 'Divider between the two surveys; tap to turn it');
    div.appendChild(line); div.appendChild(handle);
    wrap.appendChild(div);
    var tagA = document.createElement('div'), tagB = document.createElement('div');
    wrap.appendChild(tagA); wrap.appendChild(tagB);
    var c = renderer.getCenter();
    var r2 = Al.createAladinRenderer(holder, {
      ra: c[0], dec: c[1], fovDeg: renderer.getFovDeg(),
      background: '#0b0f19', src: opts.aladinSrc, imagery: cmpWanted.key,
      coverageAllowed: function () { return !_lookupsOff(); }
    });
    cmp = { r2: r2, el: holder, div: div, line: line, handle: handle, tagA: tagA, tagB: tagB, ready: false };
    applyClip();
    // Drag the divider; a tap (no drag) turns it.
    var down = null;
    function pos(ev) {
      var r = wrap.getBoundingClientRect();
      return cmpWanted.o === 'v' ? (ev.clientX - r.left) / r.width * 100 : (ev.clientY - r.top) / r.height * 100;
    }
    div.addEventListener('pointerdown', function (ev) {
      ev.stopPropagation(); ev.preventDefault();
      down = { x: ev.clientX, y: ev.clientY, moved: false };
      try { div.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    div.addEventListener('pointermove', function (ev) {
      if (!down) return;
      if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) down.moved = true;
      if (!down.moved) return;
      cmpWanted.pct = Math.max(5, Math.min(95, pos(ev)));
      applyClip();
    });
    div.addEventListener('pointerup', function (ev) {
      if (!down) return;
      ev.stopPropagation();
      if (!down.moved) cmpWanted.o = cmpWanted.o === 'v' ? 'h' : 'v';
      down = null;
      applyClip();
      emit('compare', getCompare());
    });
    r2.init().then(function () {
      if (!cmp || cmp.r2 !== r2) { try { r2.destroy(); } catch (e) {} return; }
      cmp.ready = true;
      syncCompare();
    }, function () {
      removeCompare();
      cmpWanted = null;
      emit('compare', null);
      try { if (global.showToast) global.showToast('The comparison could not be shown on this device', 'error'); } catch (e) {}
    });
    syncCmpButton();
  }
  function syncCompare() {
    if (!cmp || !cmp.ready || !renderer) return;
    try {
      var c = renderer.getCenter();
      cmp.r2.setCenter(c[0], c[1]);
      cmp.r2.setFovDeg(renderer.getFovDeg());
      applyClip();
    } catch (e) {}
  }
  function removeCompare(keepWanted) {
    if (cmp) {
      try { cmp.r2.destroy(); } catch (e) {}
      [cmp.el, cmp.div, cmp.tagA, cmp.tagB].forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
      cmp = null;
    }
    if (!keepWanted) syncCmpButton();
  }

  // ── a MOC layer (v0.12) ─────────────────────────────────────────────────
  var MOC_MAX_DRAW = 3000;
  var mocLayer = null;                 // { levels: [{order, cells}] finest first, style }
  function setMoc(moc, style) {
    var M = global.GeosonifyMOC;
    if (!moc || !M) { mocLayer = null; draw(); return null; }
    var base = moc.maxOrder > 24 ? M.degrade(moc, 24) : moc;
    var levels = [], cur = base, cells = M.cells(cur);
    levels.push({ order: cur.maxOrder, cells: cells });
    // Coarser stand-ins, for when the whole MOC is in view and too many cells.
    while (cells.length > MOC_MAX_DRAW && cur.maxOrder > 0) {
      cur = M.degrade(cur, cur.maxOrder - 1);
      cells = M.cells(cur);
      levels.push({ order: cur.maxOrder, cells: cells });
    }
    mocLayer = { levels: levels, style: style || {} };
    if (style && style.frame) frameMoc(levels[levels.length - 1].cells);
    draw();
    return { order: base.maxOrder, cells: levels[0].cells.length };
  }
  // Point the view at the MOC without moving the mark (the place itself).
  function frameMoc(cells) {
    var S = _Sky(); if (!S || !renderer || !cells.length) return;
    var V = [];
    cells.slice(0, 400).forEach(function (c) {
      try { S.cellBoundary(c.order, c.ipix, { frame: 'sky', step: 1, close: false }).forEach(function (p) { V.push(p); }); } catch (e) {}
    });
    var sx = 0, sy = 0, sz = 0;
    V.forEach(function (p) { var v = _vec(p[0], p[1]); sx += v[0]; sy += v[1]; sz += v[2]; });
    var n = Math.sqrt(sx * sx + sy * sy + sz * sz); if (!n) return;
    var C = [sx / n, sy / n, sz / n], rad = 0;
    V.forEach(function (p) { var v = _vec(p[0], p[1]); rad = Math.max(rad, Math.acos(Math.max(-1, Math.min(1, v[0] * C[0] + v[1] * C[1] + v[2] * C[2])))); });
    var dec = Math.asin(C[2]) * 180 / Math.PI, ra = Math.atan2(C[1], C[0]) * 180 / Math.PI;
    if (ra < 0) ra += 360;
    renderer.setCenter(ra, dec);
    renderer.setFovDeg(Math.max(1e-6, Math.min(180, rad * 180 / Math.PI * 2 * 1.4)));
    // A view framed on a MOC is chosen on purpose, like one framed on a shape:
    // no later re-match to the Earth map's cell (which zoomed a gravitational-
    // wave region into a 3-arcsecond cell, or the Wow! strips out to the whole
    // sky, once Aladin took over; 29 Nov 2026).
    framedOnShape = true;
  }
  function _cellCentre(core, c) {
    return core.pixcoord2vec_nest(Math.pow(2, c.order), Number(c.ipix), 0.5, 0.5);
  }
  function drawMoc(g) {
    var Overlay = _Overlay(), S = _Sky(), hp = _HP();
    if (!mocLayer || !Overlay || !S || !hp || !hp._core) return;
    var vp = renderer.getSize(), centre = null, fovDeg = 180;
    try { centre = renderer.getCenter(); fovDeg = renderer.getFovDeg(); } catch (e) {}
    var cv = (centre && isFinite(centre[0]) && isFinite(centre[1])) ? _vec(centre[1], centre[0]) : null;   // getCenter() is [ra, dec]
    var reach = Math.min(Math.PI, (isFinite(fovDeg) ? fovDeg : 180) * Math.PI / 180 * 0.9);
    var core = hp._core, pick = null;
    for (var li = 0; li < mocLayer.levels.length; li++) {
      var L = mocLayer.levels[li], seen = [];
      var side = 1.0233267079464885;                    // order-0 cell side, radians
      for (var i = 0; i < L.cells.length; i++) {
        var c = L.cells[i];
        if (cv) {
          var r = 1.5 * side / Math.pow(2, c.order);
          var d = Math.acos(Math.max(-1, Math.min(1, (function (v) { return v[0] * cv[0] + v[1] * cv[1] + v[2] * cv[2]; })(_cellCentre(core, c)))));
          if (d > reach + r) continue;
        }
        seen.push(c);
        if (seen.length > MOC_MAX_DRAW) break;
      }
      if (seen.length <= MOC_MAX_DRAW || li === mocLayer.levels.length - 1) { pick = seen.slice(0, MOC_MAX_DRAW); break; }
    }
    if (!pick || !pick.length) return;
    var st = mocLayer.style, parts = [];
    pick.forEach(function (c) {
      var ring;
      try { ring = S.cellBoundary(c.order, c.ipix, { frame: 'sky', step: c.order < 5 ? 8 : 2 }); } catch (e) { return; }
      var pr = Overlay.projectRing(ring, renderer.project, { viewport: vp });
      if (!pr.visible) return;
      var d = Overlay.ringToPath(pr, { close: true });
      if (d) parts.push(d);
    });
    if (!parts.length) return;
    var p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', parts.join(' '));
    p.setAttribute('fill', st.fill || 'rgba(236, 72, 153, 0.28)');
    p.setAttribute('stroke', st.stroke || 'rgba(236, 72, 153, 0.75)');
    p.setAttribute('stroke-width', st.strokeWidth || 0.6);
    p.setAttribute('stroke-linejoin', 'round');
    g.appendChild(p);
  }

  function shapeRing(spec) {
    var S = _Shapes();
    switch (spec.type) {
      case 'circle':    return S.circle(spec.ra, spec.dec, spec.radiusArcsec, spec);
      case 'ellipse':   return S.ellipse(spec.ra, spec.dec, spec.aArcsec, spec.bArcsec, spec.paDeg, spec);
      case 'rectangle': return S.rectangle(spec.ra, spec.dec, spec.widthArcsec, spec.heightArcsec, spec.paDeg, spec);
      case 'polygon':   return S.polygon(spec.vertices, spec);
      case 'path':      return S.path(spec.vertices);
      case 'point':     return [[spec.dec, spec.ra]];
      default:          return null;
    }
  }

  /*
    LONG SIDES, SEEN UP CLOSE.

    A path's vertices can be tens of degrees apart (Gacrux to the Pointers),
    while a zoomed-in view spans a fraction of a degree. Projected, one side
    then jumps far more than half the screen between its two ends, and the
    overlay -- correctly, for cells, which are densely sampled -- reads that as
    a projection wrap and drops it. So the line broke up or vanished on zoom.

    So each side is resampled along its great circle, but only where it passes
    near the view: a coarse pass (at most COARSE samples a side) finds which
    stretches come within reach of the field, and only those are filled in
    finely (about FINE_PER_FOV samples per field width). The cost is bounded at
    any zoom, and what is far away is simply not drawn. The result is a list of
    runs of [dec, ra]; each is projected and drawn on its own.
  */
  var COARSE = 256, FINE_PER_FOV = 24;
  function _vec(dec, ra) {
    var d = dec * Math.PI / 180, r = ra * Math.PI / 180, c = Math.cos(d);
    return [c * Math.cos(r), c * Math.sin(r), Math.sin(d)];
  }
  function _ll(v) {
    var n = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    var dec = Math.asin(Math.max(-1, Math.min(1, v[2] / n))) * 180 / Math.PI;
    var ra = Math.atan2(v[1], v[0]) * 180 / Math.PI;
    return [dec, ((ra % 360) + 360) % 360];
  }
  function _ang(a, b) {        // radians, haversine-stable via the chord
    var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
    return 2 * Math.asin(Math.min(1, Math.sqrt(dx * dx + dy * dy + dz * dz) / 2));
  }
  function _slerp(a, b, om, t) {
    if (om < 1e-12) return a.slice();
    var s = Math.sin(om), k0 = Math.sin((1 - t) * om) / s, k1 = Math.sin(t * om) / s;
    return [k0 * a[0] + k1 * b[0], k0 * a[1] + k1 * b[1], k0 * a[2] + k1 * b[2]];
  }
  function viewRuns(vertices, closed, centreRaDec, fovDeg) {
    var pts = vertices.slice();
    if (closed && pts.length > 2) pts.push(pts[0]);
    if (pts.length < 2) return [];
    var C = _vec(centreRaDec[1], centreRaDec[0]);
    var fov = Math.max(1e-9, fovDeg) * Math.PI / 180;
    var reach = fov * 1.2;                      // half-diagonal plus margin
    var fine = fov / FINE_PER_FOV;
    var runs = [], cur = [];
    function flush() { if (cur.length > 1) runs.push(cur); cur = []; }
    for (var i = 0; i + 1 < pts.length; i++) {
      var A = _vec(pts[i][0], pts[i][1]), B = _vec(pts[i + 1][0], pts[i + 1][1]);
      var om = _ang(A, B);
      // Short side, or a field wide enough to hold it: keep it as it is.
      if (om <= fine * 4) {
        if (!cur.length) cur.push(pts[i]);
        cur.push(pts[i + 1]);
        continue;
      }
      var nC = Math.min(COARSE, Math.max(2, Math.ceil(om / fine)));
      var step = om / nC, slack = step;         // a coarse step can skip the view
      var near = [];
      for (var j = 0; j <= nC; j++) near.push(_ang(_slerp(A, B, om, j / nC), C) <= reach + slack);
      for (var j2 = 0; j2 < nC; j2++) {
        if (!(near[j2] || near[j2 + 1])) { flush(); continue; }
        var t0 = j2 / nC, t1 = (j2 + 1) / nC;
        var nF = Math.max(1, Math.ceil(step / fine));
        if (!cur.length) cur.push(_ll(_slerp(A, B, om, t0)));
        for (var f = 1; f <= nF; f++) cur.push(_ll(_slerp(A, B, om, t0 + (t1 - t0) * f / nF)));
      }
    }
    flush();
    return runs;
  }

  /*
    ABOVE THE GRID (v0.8). The HEALPix lattice is a canvas at z-index 5 over the
    picture (geosonify-healpix-lattice.js), above the renderer's own overlay,
    so it was drawn across every shape and label. Shapes and their labels now
    go in a layer of their own at z-index 6: over the lattice, under the
    view's controls (z-index 10). Same pixels as the renderer's overlay (both
    start at the picture's top left), so nothing moves.
  */
  var TOP_Z = 6;
  function topLayer() {
    if (!els || !els.canvasWrap || !renderer) return null;
    var svg = els.topSvg;
    if (!svg || svg.parentNode !== els.canvasWrap) {
      svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('class', 'gs-sky-shapes');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('style', 'position:absolute; left:0; top:0; pointer-events:none; overflow:visible; z-index:' + TOP_Z + ';');
      els.canvasWrap.appendChild(svg);
      els.topSvg = svg;
    }
    var s = renderer.getSize();
    svg.setAttribute('width', s.width);
    svg.setAttribute('height', s.height);
    svg.setAttribute('viewBox', '0 0 ' + s.width + ' ' + s.height);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    return svg;
  }
  // The layer shapes and labels are drawn in (for tests and tools).
  function shapeLayer() { return (els && els.topSvg) || null; }

  /*
    Extras from the link (23 Dec 2026): ell= puts an ellipse round the point
    (sky semi-axes in degrees, position angle north through east), and
    within= gives every shape a width, an angle, drawn as on the map: each
    shape stroked with a round pen as wide as the corridor, an outline pen 3
    pixels wider first, all in one see-through group. The pen's width comes
    from the view's own scale at its centre, so it follows every zoom.
      setExtras({ withinDeg, ellipse: { ra, dec, aDeg, bDeg, pa }, point: { ra, dec } })
  */
  var extras = null;
  function setExtras(x) { extras = x || null; try { draw(); } catch (e) {} }
  function extraSpecs() {
    var out = [];
    if (extras && extras.ellipse) {
      var e = extras.ellipse;
      out.push({ type: 'ellipse', ra: e.ra, dec: e.dec, aArcsec: e.aDeg * 3600, bArcsec: e.bDeg * 3600, paDeg: e.pa,
                 stroke: '#f0abfc', strokeWidth: 1.6, fill: 'rgba(240, 171, 252, 0.12)', extra: true });
    }
    return out;
  }
  function drawCorridor(g, list, Overlay, vp) {
    var w = extras && extras.withinDeg;
    if (!(w > 0)) return;
    var c = null; try { c = renderer.getCenter(); } catch (e) {}
    if (!c) return;
    var p1 = null, p2 = null;
    try { p1 = renderer.project(c[0], c[1]); p2 = renderer.project(c[0], Math.max(-89.9, Math.min(89.9, c[1] + (c[1] > 80 ? -0.05 : 0.05)))); } catch (e) {}
    if (!p1 || !p2) return;
    var pxPerDeg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.05;
    var px = Math.max(1, 2 * w * pxPerDeg);
    var cg = document.createElementNS(SVGNS, 'g');
    cg.setAttribute('opacity', '0.32');
    cg.setAttribute('pointer-events', 'none');
    var EDGE = '#3c1361', FILL = '#9d4edd';
    var pieces = [];
    list.forEach(function (spec) {
      var ring = shapeRing(spec);
      if (!ring || !ring.length) return;
      if (ring.length === 1) {                // a point: a circle of that radius
        var S = _Shapes(), cr = S && S.circle(ring[0][1], ring[0][0], w * 3600, {});
        if (cr) pieces.push({ ring: cr, closed: true });
        return;
      }
      pieces.push({ ring: ring, closed: spec.type !== 'path' });
    });
    if (!list.length && extras.point) {
      var S2 = _Shapes(), cr2 = S2 && S2.circle(extras.point.ra, extras.point.dec, w * 3600, {});
      if (cr2) pieces.push({ ring: cr2, closed: true });
    }
    [[EDGE, px + 3], [FILL, px]].forEach(function (pen) {
      pieces.forEach(function (pc) { drawRun(cg, {}, Overlay, pc.ring, vp, pc.closed, { color: pen[0], width: pen[1] }); });
    });
    pieces.forEach(function (pc) { if (pc.closed) drawRun(cg, { fill: FILL, stroke: FILL, strokeWidth: 0.1 }, Overlay, pc.ring, vp, true); });
    g.appendChild(cg);
  }

  function drawShapes(g) {
    var Overlay = _Overlay();
    var list = shapes.concat(extraSpecs());
    if (!Overlay || (!list.length && !(extras && extras.point))) return;
    var vp = renderer.getSize();
    var centre = null, fovDeg = null;
    try { centre = renderer.getCenter(); fovDeg = renderer.getFovDeg(); } catch (e) {}
    var A = _Ann(), ann = (A && A.get) ? A.get() : null;
    var labelLayer = [];
    try { drawCorridor(g, list, Overlay, vp); } catch (e) {}
    list.forEach(function (spec) {
      var ring = shapeRing(spec);
      if (!ring || ring.length < 2) return;
      var vertexShape = (spec.type === 'path' || spec.type === 'polygon');
      var runs = (vertexShape && centre && isFinite(fovDeg))
        ? viewRuns(ring, spec.type === 'polygon', centre, fovDeg) : null;
      if (runs) {
        runs.forEach(function (run) { drawRun(g, spec, Overlay, run, vp); });
      } else {
        drawRun(g, spec, Overlay, ring, vp, spec.type !== 'path');
      }
      if (ann && spec.annotate && vertexShape && spec.vertices) {
        drawAnnotations(g, spec, ann, Overlay, vp, centre, fovDeg, labelLayer);
      }
    });
    // Labels last, so no line is drawn across one.
    labelLayer.forEach(function (n) { g.appendChild(n); });
  }

  function drawRun(g, spec, Overlay, ring, vp, close, style) {
      var pr = Overlay.projectRing(ring, renderer.project, { viewport: vp });
      if (!pr.visible) return;
      var d = Overlay.ringToPath(pr, { close: !!close });
      if (!d) return;
      var p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', (style ? 'none' : spec.fill) || 'none');
      p.setAttribute('stroke', (style && style.color) || spec.stroke || '#60a5fa');
      p.setAttribute('stroke-width', (style && style.width) || spec.strokeWidth || 1.4);
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('stroke-linecap', 'round');
      var dash = style ? (style.dash ? '6 4' : null) : spec.dash;
      if (dash) p.setAttribute('stroke-dasharray', dash);
      g.appendChild(p);
  }

  /*
    lbl= and sty= on one shape. Side k of the shape is lbl/sty side
    (indexOffset + k). Styled sides are drawn again, over the plain line, in
    their own colour, width and dash; points with a style get a dot; labels are
    SVG text set with textContent, outlined in the background colour so they
    read over stars and lines alike.
  */
  function drawAnnotations(g, spec, ann, Overlay, vp, centre, fovDeg, labelLayer) {
    var V = spec.vertices, off = spec.indexOffset || 0;
    for (var k = 0; k + 1 < V.length; k++) {
      var st = ann.segments[off + k];
      if (!st) continue;
      var seg = [V[k], V[k + 1]];
      var runs = (centre && isFinite(fovDeg)) ? viewRuns(seg, false, centre, fovDeg) : [seg];
      runs.forEach(function (run) { drawRun(g, spec, Overlay, run, vp, false, st); });
    }
    for (var i = 0; i < V.length; i++) {
      var ps = ann.points[off + i], text = ann.labels[off + i];
      if (!ps && !text) continue;
      var p = renderer.project(V[i][1], V[i][0]);
      if (!p || !isFinite(p[0]) || !isFinite(p[1])) continue;
      if (p[0] < -50 || p[1] < -50 || p[0] > vp.width + 50 || p[1] > vp.height + 50) continue;
      if (ps) {
        var c = document.createElementNS(SVGNS, 'circle');
        c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]);
        c.setAttribute('r', Math.max(2.5, (ps.width || 2) + 1.5));
        c.setAttribute('fill', ps.color);
        c.setAttribute('stroke', '#0b0f19'); c.setAttribute('stroke-width', '1');
        if (ps.dash) { c.setAttribute('fill-opacity', '0.25'); c.setAttribute('stroke', ps.color); c.setAttribute('stroke-dasharray', '2 2'); }
        g.appendChild(c);
      }
      if (text) {
        var t = document.createElementNS(SVGNS, 'text');
        t.setAttribute('x', p[0] + 7); t.setAttribute('y', p[1] - 6);
        t.setAttribute('fill', (ps && ps.color) || '#e5e7eb');
        t.setAttribute('stroke', '#0b0f19'); t.setAttribute('stroke-width', '3');
        t.setAttribute('paint-order', 'stroke');
        t.setAttribute('style', 'font:600 12px ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;');
        t.textContent = text;                       // never markup
        labelLayer.push(t);
      }
    }
  }

  function boundaryOf(cell) {
    return _Sky().cellBoundary(cell.order, cell.ipix, { step: 6, close: true, frame: 'sky' });
  }

  function _Cards() { return global.GeosonifySkyCards || null; }

  /*
    The starred card's own cell.

    Star a card on the Earth map and MapManager.updateHierarchicalGrid() draws
    THAT card's grid. In sky mode nothing happened, because draw() below is
    unconditional HEALPix and never reads cardState.active.

    Additive rather than replacing: the HEALPix ancestry stays, because the whole
    footer readout -- order, MOC, cell size, provenance, the overclaim warning --
    is computed from it, and drawing one thing while reporting another is exactly
    the kind of quiet disagreement this project keeps getting bitten by. So the
    graticule cell is drawn in its own colour, and labelled, on top of the
    HEALPix frame it is measured against.

    HEALPix cards need nothing here: their cell IS the drawing already. GIS cards
    return null from the module (no celestial meaning) and are hidden in sky mode
    anyway. Wrapped whole: a decoration must never cost the view.
  */
  function drawCardCell(g) {
    var Cards = _Cards(), Overlay = _Overlay();
    var clear = function () { if (els && els.cardTxt) els.cardTxt.textContent = ''; };

    // Every bail-out clears the label. Leaving the previous card's name and
    // size on screen while drawing a different card's cell is the same class of
    // quiet disagreement this whole feature exists to avoid.
    if (!Cards || !Overlay || _privacyOn()) { clear(); return false; }   // redacted like a GIS card

    var got;
    try { got = Cards.activeCardRings(mark.dec, mark.ra); } catch (e) { clear(); return false; }
    if (!got || !got.rings || !got.rings.length) { clear(); return false; }

    var vp = renderer.getSize();
    var drew = null;

    got.rings.forEach(function (entry, i) {
      var pr;
      try { pr = Overlay.projectRing(entry.ring, renderer.project, { viewport: vp }); }
      catch (e) { return; }
      if (!pr || !pr.visible) return;

      // Sub-pixel cells are a dot claiming a precision the screen cannot show;
      // pickVisible applies the same floor to the HEALPix chain.
      if (!entry.deepest && pr.maxPx < 5) return;

      var p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', Overlay.ringToPath(pr));
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', CARD_ACCENT);
      p.setAttribute('stroke-width', entry.deepest ? 1.6 : 0.9);
      p.setAttribute('stroke-opacity', entry.deepest ? 0.95 : Math.max(0.18, 0.55 - i * 0.1));
      p.setAttribute('stroke-linejoin', 'round');
      g.appendChild(p);
      if (entry.deepest) drew = entry;
    });

    if (els.cardTxt) {
      var label = '';
      if (drew) {
        label = got.card.name + ' · ' + got.card.iterations;
        var size = null;
        try {
          if (global.GeosonifySkyUnits) {
            size = global.GeosonifySkyUnits.cellText(got.card.key, got.card.def,
                                                     got.card.iterations, { lat: mark.dec, lon: mark.ra });
          }
        } catch (e) {}
        if (size) label += '  —  ' + size;
      }
      els.cardTxt.textContent = label;
    }
    // Whether a card grid was drawn. The HEALPix chain is skipped when it was,
    // so the sky shows exactly one grid, like the Earth map.
    return !!drew;
  }

  /*
    Frame the view on a set of vertices, rather than on the first of them.

    GeosonifySkyFigures.bounds() does this for NAMED figures, but its own comment
    admits the limitation: "figures here do not straddle RA 0, so a plain min/max
    is safe; a general implementation would need to unwrap first." Anything
    arriving from a URL or a GPX track is not covered by that assumption -- a
    path crossing RA 0 would take a plain min/max of 359 and 1 and centre on 180,
    the opposite side of the sky.

    So the centre is a circular mean of unit vectors, which has no seam, and the
    radius is the greatest haversine separation from it. Haversine, never arccos:
    the precision floor of arccos is coarser than a HEALPix cell above order 22.

    vertices: [[dec, ra], ...] -- the order toPaths() produces and addShape takes.
  */
  function frameOn(vertices, opts) {
    if (!vertices || vertices.length === 0) return false;
    opts = opts || {};

    var sx = 0, sy = 0, sz = 0, i;
    for (i = 0; i < vertices.length; i++) {
      var d = vertices[i][0] * D2R, r = vertices[i][1] * D2R;
      sx += Math.cos(d) * Math.cos(r);
      sy += Math.cos(d) * Math.sin(r);
      sz += Math.sin(d);
    }
    var norm = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (!norm) return false;
    sx /= norm; sy /= norm; sz /= norm;

    var decC = Math.asin(Math.max(-1, Math.min(1, sz))) / D2R;
    var raC = Math.atan2(sy, sx) / D2R;
    if (raC < 0) raC += 360;

    var radius = 0;
    for (i = 0; i < vertices.length; i++) {
      var dp = (vertices[i][0] - decC) * D2R, dl = (vertices[i][1] - raC) * D2R;
      var a = Math.sin(dp / 2) * Math.sin(dp / 2) +
              Math.cos(decC * D2R) * Math.cos(vertices[i][0] * D2R) * Math.sin(dl / 2) * Math.sin(dl / 2);
      var s = 2 * Math.asin(Math.min(1, Math.sqrt(a))) / D2R;
      if (s > radius) radius = s;
    }

    // A single point has no extent; leave the field alone rather than zooming to
    // the floor. Otherwise pad so the outermost vertex is not on the very edge.
    var fov = radius > 0 ? radius * 2 * (opts.pad || 1.6) : null;
    if (fov && vertices.length > 1) framedOnShape = true;

    mark.dec = decC; mark.ra = raC;
    if (renderer) {
      renderer.setCenter(raC, decC);
      if (fov) renderer.setFovDeg(Math.max(1e-9, Math.min(180, fov)));
    }
    draw();
    return true;
  }

  function draw() {
    if (!renderer || !els) return;
    drawScale();
    var Sky = _Sky(), Overlay = _Overlay(), HP = _HP();
    var g = renderer.overlayGroup();
    while (g.firstChild) g.removeChild(g.firstChild);

    var redact = _privacyOn();

    // Dec -> lat, RA -> lon: the same HEALPix construction, celestial frame.
    var ipix = BigInt(HP.nestIndex(mark.dec, mark.ra, order));
    var cell = Sky.ipixToCell(order, ipix);
    var moc = Sky.toMoc(cell);
    /*
      Ancestry depth. Seven levels by default (order-6 .. order), pruned further
      by pickVisible's 5px floor -- the celestial twin of the Earth map's faded
      parent cells, so the two frames show the same hierarchy the same way.

      Exposed because the canvas got busier: the deepest cell in ACCENT, up to
      six parents in RAMP, the starred card's cell in green, carried shapes in
      pink and the mark cross in red. Someone who wants just the cell and its
      parent can now say so, without the default changing under anyone.
    */
    var chain = Sky.ancestry(order, ipix, { fromOrder: Math.max(0, order - ancestryLevels) });

    /*
      ONE GRID AT A TIME — WHICHEVER CARD IS ACTIVE.

      The Earth map draws only the active card's grid. Sky was drawing the
      HEALPix cell AS WELL AS the card's, so a BIP39 box sat inside a HEALPix
      diamond inside six faded parents, and flipping between the two frames
      compared a cluttered picture with a clean one -- which defeats the whole
      point of flipping, which is to feel the scale.

      So the card cell is drawn FIRST, and it reports whether it drew. If it did,
      the HEALPix chain is suppressed and the two views show the same single
      cell, at the same size, in both frames.

      The footer still reports the HEALPix order, MOC and cell size, because that
      is the sky view's own address and the readout is labelled. What must never
      happen is two grids drawn at once with nothing saying which is which.
    */
    var drewCard = drawCardCell(g);

    /*
      pickVisible runs either way: the legibility readout below reports whether
      the CELL is resolvable at this zoom, which is true of the sky view's own
      address regardless of which grid is drawn. Only the drawing is conditional.
    */
    var picked = Overlay.pickVisible(chain, boundaryOf, renderer.project,
                                     { viewport: renderer.getSize(), minPx: 5 });

    if (!drewCard) {
      picked.draw.forEach(function (entry, i) {
        var deepest = entry === picked.deepest;
        var p = document.createElementNS(SVGNS, 'path');
        p.setAttribute('d', Overlay.ringToPath(entry.projected));
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke', deepest ? ACCENT : RAMP[Math.min(RAMP.length - 1, i)]);
        p.setAttribute('stroke-width', deepest ? 1.8 : 1.1);
        p.setAttribute('stroke-linejoin', 'round');
        g.appendChild(p);
      });
    }

    // A MOC (v0.12) under the shapes; shapes and labels go in their own
    // layer, above the HEALPix lattice.
    // topLayer() empties the layer each time it is called: call it once.
    var top = topLayer() || g;
    drawMoc(top);
    drawShapes(top);

    var mp = renderer.project(mark.ra, mark.dec);
    if (mp) {
      ['M' + (mp[0] - 7) + ' ' + mp[1] + 'H' + (mp[0] + 7),
       'M' + mp[0] + ' ' + (mp[1] - 7) + 'V' + (mp[1] + 7)].forEach(function (d) {
        var l = document.createElementNS(SVGNS, 'path');
        l.setAttribute('d', d);
        l.setAttribute('stroke', ACCENT);
        l.setAttribute('stroke-width', '1');
        g.appendChild(l);
      });
    }

    var dp = Sky.autoDecimals(order, mark.dec);
    els.orderTxt.textContent = 'order ' + order;
    els.sizeTxt.textContent = Sky.cellSize(order).text + ' cell';
    els.frameTag.textContent = 'ICRS · shown on a Geosonify canvas';

    if (redact) {
      els.posTxt.textContent = REDACT;
      els.quadTxt.textContent = REDACT;
      if (els.hearBtn) els.hearBtn.style.display = 'none';
      els.mocTxt.textContent = 'Hidden while privacy mode is active';
      els.legTxt.textContent = '';
      return;
    }

    els.posTxt.textContent = Sky.formatRA(mark.ra, { decimals: dp.ra }) + '  ' +
                             Sky.formatDec(mark.dec, { decimals: dp.dec, unicode: true });
    els.quadTxt.textContent = cell.quaternary;
    if (els.hearBtn) els.hearBtn.style.display = global.__gsHearIt ? '' : 'none';
    els.mocTxt.textContent = moc.moc + (moc.standard ? '' : '  ← past order 29');
    els.legTxt.textContent = Overlay.legibility(picked, order, {
      maxResolvableOrder: renderer.capabilities().maxResolvableOrder
    });

    if (!provenance) {
      els.provTxt.textContent = 'Click the sky to place a cell';
      els.provTxt.style.color = '#94a3b8';
    } else {
      var over = Sky.overclaims(order, provenance);
      if (over) {
        els.provTxt.textContent = over.text;
        els.provTxt.style.color = '#fbbf24';        // amber: over-claiming
      } else {
        els.provTxt.textContent = 'Click accurate to ' + provenance.text +
          ' at this zoom — order ' + provenance.order + ' is what it justifies' +
          (order < provenance.order ? ', showing coarser' : '');
        els.provTxt.style.color = '#94a3b8';
      }
    }
  }

  var opts = {};
  /*
    RENDERER SELECTION — built-in first, Aladin as an upgrade.

    Deliberately NOT "try Aladin, fall back if it fails". Aladin is 2.3 MB over
    the network with an async WASM init, so that ordering means a blank panel
    for however long the download takes, and a blank panel forever if the user
    is offline. Instead the built-in renderer draws immediately — it needs
    nothing and always works — and Aladin swaps in behind it if and when it
    arrives.

    So the failure mode of "no network / no WebGL2 / CDN down / import blocked"
    is not a broken sky view. It is a working sky view without imagery, which is
    what the built-in renderer was for.

    On a successful swap the centre, field of view, marked cell and shapes all
    carry over, and the attribution line appears — CDS's work is credited the
    moment it is on screen, not before.
  */
  function attachRenderer(r) {
    r.on('move', syncCompare); r.on('zoom', syncCompare); r.on('resize', syncCompare);   // v0.16
    r.on('move', function () { emit('view'); });
    r.on('zoom', function () { emit('view'); });
    r.on('resize', function () { emit('view'); });
    r.on('move', draw);
    r.on('move', placePicMarks); r.on('zoom', placePicMarks); r.on('resize', placePicMarks);   // v0.19
    r.on('zoom', function () {
      if (provenance) {
        var Sky2 = _Sky();
        var sz = r.getSize();
        provenance = Sky2.clickProvenance(r.getFovDeg(), Math.min(sz.width, sz.height),
                                          opts.pointerPixels || 1);
        if (!orderIsManual) order = Math.max(MIN_ORDER, Math.min(MAX_ORDER, provenance.order));
      }
      draw();
      retryImageryIfShallowEnough(r);
    });
    r.on('resize', draw);
    // v0.11: optional event; the built-in renderer never emits it.
    if (typeof r.setImagery === 'function') r.setImagery(imageryMode);
    r.on('imagery', function () { showAttribution(); emit('imagery', getImagery()); syncCmpButton(); });
    r.on('click', function (p) {
      if (picMatch) { picMatchTap(p); return; }      // v0.19: lining up a picture
      var asp = measuredAsp();
      var radius = (asp && isFinite(asp)) ? asp * CLICK_PICK_PX : null;
      if (readOnly()) {
        // A display link only looks: the mark and the app stay where the link
        // put them. Identifying what was tapped is still allowed.
        emit('click', { ra: p.ra, dec: p.dec, radiusArcsec: radius });
        return;
      }
      mark.ra = p.ra; mark.dec = p.dec;
      var Sky = _Sky();
      var s = r.getSize();
      provenance = Sky.clickProvenance(r.getFovDeg(), Math.min(s.width, s.height),
                                       opts.pointerPixels || 1);
      if (!orderIsManual) order = Math.max(MIN_ORDER, Math.min(MAX_ORDER, provenance.order));
      draw();
      pushCoordinate(p.dec, p.ra);
      // Tell listeners what was clicked, with a pick radius of a few screen
      // pixels at this zoom (what "on" an object means to a finger).
      emit('click', { ra: p.ra, dec: p.dec, radiusArcsec: radius });
    });
  }

  // Imagery declined for depth: try again once the field is wider than the
  // narrowest one Aladin was measured to give.
  function retryImageryIfShallowEnough(r) {
    if (imageryFloorDeg === null || imageryTrying || rendererKind !== 'builtin' || !host) return;
    if (opts.renderer === 'builtin') return;
    var f = null;
    try { f = r.getFovDeg(); } catch (e) {}
    if (!(f > imageryFloorDeg)) return;
    imageryFloorDeg = null;
    tryAladin().then(function (ok) {
      if (ok && global.showToast) global.showToast('Sky imagery loaded');
    });
  }

  function tryAladin() {
    var Al = _Aladin();
    if (!Al || !Al.isAvailable()) return Promise.resolve(false);
    if (imageryTrying) return Promise.resolve(false);
    imageryTrying = true;
    var centre = renderer ? renderer.getCenter() : [mark.ra, mark.dec];
    var fov = renderer ? renderer.getFovDeg() : 1.5;
    var candidate = Al.createAladinRenderer(els.canvasWrap, {
      ra: centre[0], dec: centre[1], fovDeg: fov,
      background: '#0b0f19', src: opts.aladinSrc, imagery: imageryMode,
      // No coverage lookup (a position sent to CDS) while privacy is on.
      coverageAllowed: function () { return !_lookupsOff(); }
    });
    // The candidate's own DOM, so it can be kept invisible until it is placed.
    var wrapBefore = Array.prototype.slice.call(els.canvasWrap.children);
    return candidate.init().then(function () {
      if (!host) { candidate.destroy(); return false; }   // view closed while loading
      var layers = Array.prototype.slice.call(els.canvasWrap.children)
        .filter(function (n) { return wrapBefore.indexOf(n) === -1; });
      layers.forEach(function (n) { n.style.opacity = '0'; });

      /*
        RE-READ THE VIEW AT SWAP TIME, NOT AT REQUEST TIME.

        `centre` and `fov` above were captured BEFORE candidate.init(), which
        downloads 2.3 MB of Aladin and can take seconds. Anything that changed
        the view in the meantime was then thrown away when the swap applied the
        stale values.

        That is exactly what broke the Earth/Sky zoom carry. The sequence was:

          openView -> tryAladin captures fov = 1.5 (the default)
          openView -> zoom carry sets the built-in to 0.000607 deg
          ...seconds pass...
          Aladin resolves -> swap applies the captured 1.5 deg

        The console showed it plainly: earth->sky reported fovReadBack 0.000607,
        and the following sky->earth reported skyVertSpanDeg 1.4969574 -- the
        default, restored behind the carry's back. The map then returned at zoom
        8 and every later flip compounded from there.

        The same staleness would also discard a user's own zoom or pan performed
        while the imagery downloaded, which is a long enough window to matter.
      */
      var liveCentre = renderer ? renderer.getCenter() : centre;
      var liveFov = renderer ? renderer.getFovDeg() : fov;
      // The sky point in the middle of the old chart: the one that must stay put.
      var mid = null;
      try {
        var os = renderer.getSize();
        mid = renderer.unproject(os.width / 2, os.height / 2);
      } catch (e) { mid = null; }

      candidate.setCenter(liveCentre[0], liveCentre[1]);
      candidate.setFovDeg(liveFov);

      // Place it by measurement while invisible: Aladin applies a move only
      // once it has drawn, so measure across frames, at most a few rounds.
      return placeHidden(candidate, mid).then(function () {
        if (!host) { candidate.destroy(); return false; }
        /*
          TOO DEEP FOR THE IMAGERY (bug 4). Aladin has a smallest field it will
          show and silently widens anything narrower, so a ?moc=26/... link,
          opened framed on a 3-mas cell, jumped far out the moment the imagery
          arrived. Measure what Aladin actually gives; if it is wider than the
          field the view is showing, keep the built-in chart (which can go
          that deep) and remember the field Aladin managed, to try again once
          the view is zoomed out past it.
        */
        var gotFov = null;
        try { gotFov = candidate.getFovDeg(); } catch (e) {}
        var nowFov = renderer ? renderer.getFovDeg() : liveFov;
        if (gotFov && nowFov && gotFov > nowFov * IMAGERY_FOV_SLACK) {
          try { candidate.destroy(); } catch (e) {}
          imageryFloorDeg = gotFov;
          if (!_deepToastShown && global.showToast) {
            _deepToastShown = true;
            global.showToast('Sky imagery cannot zoom in this far; showing the chart. Zoom out to see the photography.');
          }
          return false;
        }
        var old = renderer;
        renderer = candidate;
        rendererKind = 'aladin';
        attachRenderer(renderer);
        layers.forEach(function (n) { n.style.opacity = ''; });
        if (old) { try { old.destroy(); } catch (e) {} }
        if (cmpWanted) buildCompare();                       // v0.16
        syncCmpButton();
        if (picWanted && picWanted.loaded) applyPicture(picWanted.state === 'waiting');   // v0.18
        syncPicBar();
        return afterSwap();
      });
    }).catch(function (err) {
      try { candidate.destroy(); } catch (e) {}
      console.warn('[geosonify] sky imagery unavailable, staying on the built-in renderer:',
                   err && err.message);
      return false;
    }).then(function (ok) { imageryTrying = false; return ok; },
            function (err) { imageryTrying = false; throw err; });
  }

  function _frames(n) {
    return new Promise(function (resolve) {
      (function next(k) {
        if (k <= 0 || !global.requestAnimationFrame) return resolve();
        global.requestAnimationFrame(function () { next(k - 1); });
      })(n);
    });
  }

  // Move r until `mid` sits in the middle of its box (within half a pixel).
  function placeHidden(r, mid) {
    if (!mid) return _frames(2);
    var rounds = 0;
    function round() {
      return _frames(2).then(function () {
        var sz = r.getSize(), p = r.project(mid[0], mid[1]);
        if (!p || !sz) return;
        var dx = p[0] - sz.width / 2, dy = p[1] - sz.height / 2;
        if (Math.hypot(dx, dy) < 0.5 || ++rounds > 4) return;
        var c = r.getCenter(), q = r.project(c[0], c[1]);
        var to = q ? r.unproject(q[0] + dx, q[1] + dy) : null;
        if (!to) return;
        r.setCenter(to[0], to[1]);
        return round();
      });
    }
    return round();
  }

  // After the imagery is on screen: the scale re-match, then tell listeners.
  function afterSwap() {
      /*
        Re-match against Aladin by MEASUREMENT.

        Handing the field across is a request, and Aladin applies its own clamps
        and its own idea of which axis a field names -- the console showed a
        7.4x jump appearing only on flips where Aladin had loaded. Measuring the
        cell after the swap makes the outcome independent of all of that: if
        Aladin lands somewhere else, the loop corrects it; if Aladin refuses to
        move, the log says so rather than the scale silently drifting.
      */
      /*
        Not when the field was chosen on purpose (v0.8): a view framed on a
        shape (a link's path, a camera footprint) or zoomed by hand keeps its
        field, and the imagery takes over exactly that. Re-matching there
        zoomed straight into the cell at the shape's centre (an order-22 cell
        is 50 milliarcseconds across) the moment the imagery arrived.
      */
      if (!opts.noRematch && !framedOnShape && !userZoomed &&
          global.GeosonifySkyZoom && global.__geosonifyMap &&
          global.GeosonifySkyZoom.matchCellEarthToSky &&
          global.GeosonifySkyZoom.REMATCH_AFTER_IMAGERY) {
        try {
          global.GeosonifySkyZoom.matchCellEarthToSky(
            global.__geosonifyMap, renderer, mark.dec, mark.ra, order);
        } catch (e) {}
      }
      showAttribution();
      draw();
      emit('renderer');
      return true;
  }

  function showAttribution() {
    if (!els || !renderer) return;
    var a = renderer.attribution();
    if (!a) { els.attrib.textContent = ''; els.attrib.removeAttribute('href'); return; }
    els.attrib.textContent = a.text;
    if (a.href) { els.attrib.setAttribute('href', a.href); els.attrib.setAttribute('target', '_blank'); }
  }

  function openView(o) {
    // ♪ Hear it (links with &hear only): have the sound ready by the first tap
    // (iOS wants the audio unlocked inside the tap, before anything is awaited).
    if (global.__gsHearIt) setTimeout(function () { try { _feedback().catch(function () {}); } catch (e) {} }, 1500);
    opts = o || {};
    if (!isAvailable()) {
      if (global.showToast) global.showToast('Sky modules not loaded', 'error');
      return false;
    }
    if (host) return true;
    framedOnShape = false;

    /*
      Register the sky-only cards on first open rather than at load. They are
      meaningless on Earth and the gate would only have to hide them; deferring
      also means a user who never finds sky mode never carries them.
      register() is idempotent and never clobbers an existing key.
    */
    if (global.GeosonifySkyCardDefs) {
      try { global.GeosonifySkyCardDefs.register(); } catch (e) {}
    }

    // Start from the current pin, read as a celestial direction.
    var c = (global.AppState && global.AppState.get) ? global.AppState.get('coordinate') : null;
    var lat = opts.dec !== undefined ? opts.dec : (c && c.lat !== null && c.lat !== undefined ? c.lat : 0);
    var lon = opts.ra !== undefined ? opts.ra : (c && c.lon !== null && c.lon !== undefined ? c.lon : 0);
    mark = { ra: ((lon % 360) + 360) % 360, dec: lat };
    if (opts.order) { order = Math.max(MIN_ORDER, Math.min(MAX_ORDER, opts.order)); orderIsManual = true; }
    imageryFloorDeg = null;

    build();
    /*
      Hidden: laid out at full size (so the renderer measures its box) but
      invisible and untouchable, for geosonify-sky-flip.js to reveal after the
      turn. Whoever asks for hidden is responsible for showing it.
    */
    if (opts.hidden) { host.style.opacity = '0'; host.style.pointerEvents = 'none'; }

    // The view can look somewhere other than the pin (the turn centres it on
    // the middle of the map); the pin and the cards stay where they are.
    var ctrRa = mark.ra, ctrDec = mark.dec;
    if (opts.centre && isFinite(opts.centre.ra) && isFinite(opts.centre.dec)) {
      ctrRa = ((opts.centre.ra % 360) + 360) % 360; ctrDec = opts.centre.dec;
    }
    renderer = _RendererLib().createBuiltInRenderer(els.canvasWrap, {
      ra: ctrRa, dec: ctrDec, fovDeg: opts.fovDeg || 1.5, background: '#0b0f19'
    });
    renderer.init();
    rendererKind = 'builtin';
    attachRenderer(renderer);
    showAttribution();

    // Upgrade to sky imagery if we can. Never blocks; never breaks the view.
    if (opts.renderer !== 'builtin') {
      tryAladin().then(function (ok) {
        if (ok && global.showToast) global.showToast('Sky imagery loaded');
      });
    }

    document.addEventListener('keydown', onKey);
    gateEarthOnlyCards(true);
    setFrame('icrs', 'sky');

    draw();

    /*
      Whatever is drawn on the Earth map comes with you. A shape is a list of
      lat/lon vertices and the sky reads latitude as declination, so nothing is
      converted -- the Berlin Wall, written on the stars.

      After the first draw() deliberately: a working view is already on screen,
      so a failure here costs a decoration rather than the view. lastSolution is
      a LEXICAL binding in index.html's inline script, not a global, so the app
      publishes it as __geosonifyLastSolution rather than this module reaching
      for something that is not there. Absent means nothing to carry, which is
      the common case.
    */
    if (global.GeosonifySkyCarry && global.__geosonifyLastSolution) {
      try { global.GeosonifySkyCarry.carryToSky(global.__geosonifyLastSolution); } catch (e) {}
    }

    /*
      Carry the map's zoom across, so the sky opens showing the same amount of
      sky the map was showing of ground. Matched on the VERTICAL, where
      declination is latitude with no scaling at all -- see geosonify-sky-zoom.js
      for why the horizontal cannot be made to agree.

      After the first draw() so a working view exists first; a failure here costs
      the scale continuity, not the view. An explicit opts.fovDeg wins, since a
      caller that named a field meant it.
    */
    if (!opts.order && global.GeosonifySkyZoom && global.GeosonifySkyZoom.orderForActiveCard) {
      /*
        ADOPT THE ACTIVE CARD'S ORDER BEFORE DRAWING.

        The sky view's `order` defaulted to its own value (16) while the Earth
        map draws the active card's cell at the card's depth. Opening
        ?hphex=956250B00834 -- order 22 -- meant a 1.56 m cell on the map beside a
        99.6 m cell in the sky, 64x apart, which is the five or six manual zoom
        stops it took to reconcile them.

        Set here rather than after, because drawing one cell and then measuring
        another is the mistake that produced a log full of near-zero errors while
        the screen plainly disagreed.
      */
      try {
        var wantOrder = global.GeosonifySkyZoom.orderForActiveCard(order);
        if (wantOrder > 0 && wantOrder !== order) {
          order = Math.max(MIN_ORDER, Math.min(MAX_ORDER, wantOrder));
        }
      } catch (e) {}
    }

    // v0.20: a picture that arrived before the view opened is framed now.
    if (picWanted && picWanted.loaded && picWanted.frameWanted && renderer) {
      try { applyPicture(true); } catch (e) {}
    }

    // Not over a carried shape the view has just been framed on (v0.8): the
    // shape is what was asked to be seen, not the cell at its centre.
    if (!opts.fovDeg && !framedOnShape && global.GeosonifySkyZoom && global.__geosonifyMap) {
      try {
        if (global.GeosonifySkyZoom.matchCellEarthToSky(
              global.__geosonifyMap, renderer, mark.dec, mark.ra, order) !== null) {
          draw();
        }
      } catch (e) {}
    }

    /*
      The wheel is the other way the user can zoom, and it is handled inside the
      renderer, so the flag is set from a listener here. Capture phase, passive,
      so it observes without interfering with the renderer's own handler.
    */
    userZoomed = false;
    try {
      if (els && els.canvasWrap) {
        els.canvasWrap.addEventListener('wheel', function () { userZoomed = true; },
                                        { capture: true, passive: true });
      }
    } catch (e) {}

    watchCoordinate();      // GPS fixes and card-code edits move the sphere too
    emit('open');
    try { if (global.__geosonifyRefreshExtras) global.__geosonifyRefreshExtras(); } catch (e) {}   // ell=, within= (v0.20)
    return true;
  }

  function onKey(ev) { if (ev.key === 'Escape') requestClose(); }

  function closeView(closeOpts) {
    closeOpts = closeOpts || {};
    if (!host) return true;
    document.removeEventListener('keydown', onKey);
    /*
      And the reverse: draw Orion, hit Earth, and Orion is laid across the globe.

      Read the shapes BEFORE the teardown below clears them. Longitudes are
      made continuous inside the carry module, so a shape across RA 0h is
      drawn across the date line, not round the world.
    */
    if (global.GeosonifySkyCarry && global.__geosonifyMap) {
      try { global.GeosonifySkyCarry.carryToEarth(global.__geosonifyMap); } catch (e) {}
    }
    /*
      And zoom back the other way: whatever field you zoomed the sky to, the map
      opens showing the same latitude span. Read BEFORE the teardown below
      destroys the renderer.
    */
    if (!closeOpts.skipZoomMatch && global.GeosonifySkyZoom && global.__geosonifyMap && renderer) {
      try {
        global.GeosonifySkyZoom.matchCellSkyToEarth(
          renderer, global.__geosonifyMap, mark.dec, mark.ra, order,
          { userZoomed: userZoomed });
      } catch (e) {}
    }
    unwatchCoordinate();
    unwatchMapSize();          // else the observer outlives the view it feeds
    gateEarthOnlyCards(false);
    setFrame('earth', 'earth');
    removeCompare(true);                                   // v0.16
    if (renderer) { try { renderer.destroy(); } catch (e) {} renderer = null; }
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null; els = null; mapEl = null;
    provenance = null; orderIsManual = false; shapes = [];
    rendererKind = 'builtin';
    imageryFloorDeg = null;
    framedOnShape = false;
    emit('close');
    try { if (global.__geosonifyRefreshExtras) setTimeout(global.__geosonifyRefreshExtras, 0); } catch (e) {}   // back to the map's own drawing (v0.20)
    return true;
  }

  function isOpen() { return !!host; }

  /*
    FOLLOW THE FRAME.

    The frame is the truth about which sphere the codes are on. The URL parser
    sets it from ?frame=icrs (and from sky-only inputs such as ?radec=), and
    until now only a path link opened the view to match -- a single-point sky
    link set the frame to sky and left the Earth map showing, with the Earth-only
    cards still visible. Now any sky frame opens the view.

    Deferred a tick: the URL parser sets the frame before it sets the
    coordinate, and open() starts from the current coordinate. Ignored while the
    view is already open, so open() calling setFrame() does not re-enter.
    Leaving the sky is always through close(), which sets the frame itself.

    ICRS ONLY. The view draws ICRS (its imagery, its readouts and its own
    setFrame call all assume it). Opening it for frame=galactic or
    frame=ecliptic would relabel those coordinates as ICRS: the wrong-sky
    error the frame parameter exists to prevent. Those frames keep their
    previous behaviour until the view can show them honestly.
  */
  function onFrameChange(f) {
    if (!f || f.sphere !== 'sky' || f.key !== 'icrs' || host) return;
    setTimeout(function () {
      var now = null;
      try { now = global.AppState.get('frame'); } catch (e) {}
      if (!host && now && now.sphere === 'sky' && now.key === 'icrs') openView();
    }, 0);
  }

  try {
    if (global.AppState && global.AppState.subscribe) {
      global.AppState.subscribe('frame', onFrameChange);
    }
  } catch (e) {}

  var API = {
    VERSION: VERSION,
    isAvailable: isAvailable,
    open: openView,
    close: closeView,
    requestClose: requestClose,
    isOpen: isOpen,
    isReadOnly: readOnly,
    on: on,
    getRenderer: function () { return renderer; },
    setImagery: setImagery,
    getImagery: getImagery,
    setCompare: setCompare,
    getCompare: getCompare,
    setPicture: setPicture,
    getPicture: getPicture,
    setOwnPicture: setOwnPicture,
    flipPicture: flipOwnPicture,
    isMatchingStars: function () { return !!picMatch; },
    _picMatchTap: function (p) { picMatchTap(p); },          // for tests
    _ownPicture: function () { return picWanted && picWanted.own ? picWanted : null; },   // for tests
    _compareRenderer: function () { return cmp && cmp.ready ? cmp.r2 : null; },   // for tests
    getHost: function () { return host; },
    getCanvasWrap: function () { return els ? els.canvasWrap : null; },
    getShapeLayer: shapeLayer,
    isUserZoomed: function () { return userZoomed; },
    isFramedOnShape: function () { return framedOnShape; },
    isPrivacyOn: _privacyOn,
    isLookupOff: _lookupsOff,
    measuredAsp: measuredAsp,
    redraw: draw,
    setOrder: function (k) { order = Math.max(MIN_ORDER, Math.min(MAX_ORDER, k)); draw(); },
    pushCoordinate: pushCoordinate,
    /* Move the marked cell to a sky position, recentre on it, and tell the app
       — so the cards follow a "go to Vega" the same way they follow a click. */
    goTo: function (raDeg, decDeg, opts) {
      if (!renderer) return false;
      opts = opts || {};
      mark = { ra: ((raDeg % 360) + 360) % 360, dec: decDeg };
      renderer.setCenter(mark.ra, mark.dec);
      if (opts.fovDeg) renderer.setFovDeg(opts.fovDeg);
      pushCoordinate(mark.dec, mark.ra);
      draw();
      return true;
    },
    getOrder: function () { return order; },
    getAncestryLevels: function () { return ancestryLevels; },
    setAncestryLevels: function (n) {
      ancestryLevels = Math.max(0, Math.min(12, n | 0));
      draw();
      return ancestryLevels;
    },
    getProvenance: function () { return provenance; },
    addShape: addShape,
    setExtras: setExtras,
    frameOn: frameOn,
    clearShapes: clearShapes,
    setMoc: setMoc,
    hasMoc: function () { return !!mocLayer; },
    getShapes: function () { return shapes.slice(); },
    _viewRuns: viewRuns,
    shapeRing: shapeRing,
    /* Draw a named figure and frame it. The figures are stick diagrams, not
       catalogue data — see geosonify-sky-figures.js for the caveat. */
    showFigure: function (name, opts) {
      var F = global.GeosonifySkyFigures;
      if (!F || !F.FIGURES[name]) return false;
      var fig = F.FIGURES[name];
      opts = opts || {};
      F.toPaths(name).forEach(function (seg) {
        addShape({ type: 'path', vertices: seg, stroke: opts.stroke || '#93c5fd', strokeWidth: 1.6 });
      });
      if (opts.frame !== false && renderer) {
        var b = F.bounds(name);
        renderer.setCenter(b.raCentre, b.decCentre);
        renderer.setFovDeg(Math.max(b.spanDeg * 1.4, 0.5));
      }
      draw();
      return true;
    },
    isOrderManual: function () { return orderIsManual; },
    getRendererKind: function () { return rendererKind; },
    getImageryFloorDeg: function () { return imageryFloorDeg; },
    getFovDeg: function () { return renderer ? renderer.getFovDeg() : null; },
    getCentre: function () { return renderer ? renderer.getCenter() : [mark.ra, mark.dec]; },
    useAladin: function () { return tryAladin(); },
    useBuiltIn: function () {
      if (rendererKind === 'builtin') return false;
      var centre = renderer.getCenter(), fov = renderer.getFovDeg();
      try { renderer.destroy(); } catch (e) {}
      renderer = _RendererLib().createBuiltInRenderer(els.canvasWrap, {
        ra: centre[0], dec: centre[1], fovDeg: fov, background: '#0b0f19'
      });
      renderer.init();
      rendererKind = 'builtin';
      attachRenderer(renderer);
      showAttribution();
      draw();
      emit('renderer');
      return true;
    }
  };

  global.GeosonifySkyView = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
