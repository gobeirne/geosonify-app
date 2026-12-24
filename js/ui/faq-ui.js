/*
  faq-ui.js
  Geosonify FAQ/Examples/Credits tab renderer.

  Reads from window.GEOSONIFY_FAQ (populated by faq-content.js or a translated equivalent).
  Call GeosonifyFAQ.init('container-element-id') after DOM ready.

  The tab in index.html needs:
    - The "Examples" tab renamed to "FAQ" in the nav (data-tab="examples", span text "FAQ")
    - The tab-content div #tab-examples to contain: <div id="faq-root"></div>
    - This script and faq-content.js (or translation) loaded before DOMContentLoaded fires,
      OR call GeosonifyFAQ.init() after load.

  v1.2: two sub-tabs at the top, FAQ and Examples. FAQ holds the questions,
  then the credits; Examples holds the example buttons. The last sub-tab
  chosen is remembered on the device. A link to a question (#faq-<id>)
  always opens the FAQ sub-tab.

  v1.3: the Map imagery controls (Standard / Aerial / Topographic / Sky) live
  on the main screen, in the collapsible card #mapImageryMount beside Encoding
  Mode and Precision. If that mount is missing they fall back to a card in the
  FAQ pane, so nothing is lost on an older index.html.

  v1.4: the main-screen card is the four chips and nothing else (minimalism:
  the explanation is in the FAQ's Sky and Map imagery answers). Pasting your
  own imagery URL is a small card at the bottom of the FAQ pane. Choosing
  Standard, Aerial or Topographic while the sky is showing turns back down to
  Earth with the same animation as the Earth button, with the chosen imagery
  already loading underneath, so the ground arrives in it.

  v1.28 (6 Dec 2026): SHOW ONE PICTURE. A picture from ESA/Hubble, ESA/Webb or
  ESO gets a Show button (and its thumbnail does the same): the sky view draws
  that picture by itself, framed, with its own bar (GeosonifySkyView.
  setPicture). Other observatories' pictures keep Centre, which only frames.

  v1.27 (5 Dec 2026): PICTURES HERE. Under the "Sky, here" list, a button
  lists the press pictures in the current sky view (GeosonifySkyPictures,
  loaded on first tap): which observatory's picture each patch probably is,
  its credit, year and page, and a Centre button. The Webb, Hubble and ESO
  imagery are single layers built by CDS, so the list is how a viewer finds
  out what a patch is; pictures from observatories without a layer here are
  listed separately. The layer's build date is read from its properties file.

  v1.26 (3 Dec 2026): LINZ BASEMAPS LAYERS. Every call that loads the imagery
  catalogue now says what it is for (the map's centre, or the imagery URL a
  link opens on), so in New Zealand the catalogue also brings in the LINZ
  Basemaps layers (geosonify-imagery-catalogue.js v1.4: only once the app has a
  LINZ key). The date list is redrawn when they arrive.

  v1.25 (1 Dec 2026): THE NUMBER IS THE TOTAL to choose from, the chip's own
  imagery included (Standard: OpenStreetMap + old maps; Topographic: the World
  Topographic Map + seabed layers; Aerial: today's photograph + earlier ones),
  shown only when there is a choice (2 or more). The lists' first entries are
  named: "OpenStreetMap" (was "Today") and "World Topographic Map" (was "Land").

  v1.24: COUNTS ON STANDARD AND TOPOGRAPHIC TOO. The Standard chip counts the
  old maps covering the centre and the Topographic chip the seabed layers,
  from the local catalogue (geosonify.org's own file: no outside lookup, so
  neither privacy mode nor zoom stops them). Aerial's count adds Esri's dates
  only where those may be looked up (below).

  v1.23: AERIAL DATES, FOUND AHEAD. On an ordinary link, once the Earth map has
  settled at zoom 10 or more, the dates Aerial would offer here are looked up
  in the background (the local-imagery catalogue, once; Esri Wayback's few
  "where did this tile change" requests for the spot, cached), and the Aerial
  chip shows how many there are, so they are seen before anyone opens Aerial.
  The list itself says "Latest (+N earlier)". Not while privacy mode is on
  (GeosonifyPrivacy.lookupsOff), and not when localStorage gsNoPreload is '1'
  (for a future "don't preload map data" setting).

  v1.22: EXAMPLES IN TWO HALVES. The Examples pane has its own Earth / Sky
  tabs (Earth first; the choice is remembered; #examples-sky opens the Sky
  half). An example category with sky: true goes under Sky; any category may
  carry an intro (one line, HTML) shown above its links.

  v1.21: HISTORICAL MAPS UNDER STANDARD. Catalogue layers marked g: 'map'
  (old maps and plans: the Black Maps, Dufour, Cassini, the OS five-foot plan
  …) leave the Aerial date list, which keeps only photographs, and are listed
  under the Standard chip, after "Today" (OpenStreetMap), only where they
  cover the map's centre. They count as Standard: the chip lights, a failing
  one falls back to Standard, leaving one's coverage goes back to Standard,
  and ⇆ offers the imagery of the family left (or today's Aerial). Tapping
  Standard itself always gives today's map. The Topographic list and this one
  share one list-row helper.

  v1.20: ⇆ ACROSS KINDS. The compare button now also appears while
  Topographic or a seabed layer is showing. What it offers, if it still covers
  the map's centre: within Aerial, an earlier date (as before); otherwise the
  imagery of the family left (a seabed map seen before moving to Aerial, or
  the historical layer seen before Topographic), ignoring today's photograph
  passed through on the way; within Topographic, the previous one there.
  Standard is never offered; with nothing else, today's Aerial.

  v1.19: SEABED UNDER TOPOGRAPHIC. Catalogue layers marked g: 'relief' (GEBCO,
  NOAA NCEI, EMODnet) are listed in a row under the Topographic chip while
  Topographic is showing, after "Land" (Esri's topographic map), only where
  they cover the map's centre (plus the one showing). They count as
  Topographic, not Aerial: the Topographic chip lights, they never appear in
  the Aerial date list, a failing one falls back to Topographic, and leaving
  one's coverage goes back to Topographic. The chip returns to the last one
  chosen while it still covers the centre. Links carry the layer itself.

  v1.18: HOLD ⇆ TO FLICK. Holding the button for 350 ms shows the comparison
  imagery over the whole map until it is let go (the earlier edition, or the
  divider's other imagery if it is open); a tap still opens or closes the
  divider. The imagery starts loading the moment the button is touched, so it
  is ready when the hold is. The button is no longer a link (iOS offered to
  open "#" on a long press), and it suppresses the touch callout.

  v1.17: ⇆ opens a horizontal divider when the map is taller than it is wide
  (a phone held upright) and a vertical one otherwise; the divider's handle
  turns it round (map-manager v1.13).

  v1.16: THE COMPARE BUTTON. A small ⇆ button under the map's zoom buttons,
  shown only while a dated Aerial edition or a historical layer is on the map
  (or a comparison is open), never on plain Latest, Standard, Topographic, the
  sky or a display link. Tapping it opens the swipe divider with the Aerial
  imagery shown before the current one on the left (Latest if there was
  none); tapping again closes it. So: choose 1950, then 1965, tap ⇆ to swipe
  between them. Links follow ('geosonify:compare').

  v1.15: COMPARISON LINKS. ?cmp=<imagery>&swipe=v50 (or h40) opens the map
  with a second imagery beside the first under a swipe divider
  (MapManager.setCompare). cmp takes Standard, Topographic, Aerial, a dated
  Aerial or a layer of the curated catalogue (not a pasted address, whose
  host would need the same warning as basemap=). swipe is a vertical (v) or
  horizontal (h) divider and its position in percent; without it the
  comparison is remembered but not drawn. shareInfo() reports both, so every
  kind of link carries them (index.html).

  v1.14: the Aerial chip goes back to the Aerial you last chose. Tapping
  Standard and then Aerial used to return to Latest, losing a dated edition or
  a local layer (a 1712 map of Flanders, say); now the last Aerial-family
  choice of this visit is restored, as long as it still covers the map's
  centre (a local layer) -- otherwise Latest, as before. "Latest" in the list
  still chooses Latest.

  v1.13: links in the FAQ answers and the credits use a teal light enough to
  read in dark mode (they were the page default blue, and dark teal on black).
  The Best-mode note names CDS when it is down.

  v1.12: the Sky list says why a source is not showing: "(loading…)",
  "(checking…)" while the coverage lookup is out, "(not checked)" when it did
  not answer, "(zoom in to check)" over 30°, "(not here)", "(unavailable)";
  and when the chosen source is not on screen, the line under the list gives
  the reason (from GeosonifySkyAladin v0.8's getImagery()).

  v1.11: SKY, HERE. While the sky is showing, a row under the chips lists its
  imagery the way the Aerial row lists editions: "Best" first (naming the
  source on top), then Webb, Hubble, ESO, Pan-STARRS1 and DSS2, each marked
  when it has no picture in the field, has not been checked yet, or is
  unavailable. Choosing one shows that source alone over DSS2, for comparing
  two telescopes' pictures of one object; the choice travels in links as
  ?skyimg= (built in index.html). A line under the list says what the chosen
  source is. The statuses come from GeosonifySkyView.getImagery() and are
  rebuilt on its 'imagery' event.

  v1.10: the Aerial list no longer jumps back to the top while it fills in:
  labels change in place, and any reordering waits until it is closed.
  A failing dated Aerial or local layer falls back to Aerial, not Standard.

  v1.9: a curated local layer gives way to plain Aerial when the map settles
  somewhere its coverage doesn't reach (no part of the view touches it).

  v1.8: the Aerial date list also offers the curated local historical layers
  covering the map's centre (js/lib/geosonify-imagery-catalogue.js),
  interleaved with Esri's editions by photograph date; choosing one keeps the
  Aerial chip and the list. The edition that is the current picture is no
  longer listed twice, and editions with the same capture date are merged.

  v1.7: the Aerial date list offers only the releases in which the imagery at
  the map's centre changed, labelled with when those photographs were taken
  (GeosonifyWayback.localChanges / captureInfo), rebuilt when the map settles
  while the list is showing; "Every release…" gives the full list.

  v1.6: imagery travels with every link (?basemap=, built in index.html from
  GeosonifyBasemap.shareInfo()); applyFromURL honours it on any link, not
  only display links. A pasted source is remembered on the device and offered
  as a Custom chip before Sky. While Aerial is showing, a row offers Esri
  World Imagery Wayback releases by date ('aerial@YYYY-MM-DD'). Holding the
  Standard chip shows the streets over the imagery (GeosonifySkyFlip.peekEarth).

  v1.5: a pasted ArcGIS …/MapServer URL is inspected by MapManager before it
  is drawn (any projection; see map-manager v1.1), so applying it can be
  pending: the card says it is checking, then reports the result. The active
  basemap is recorded only once it is actually showing, and cleared again if
  the source falls back to the standard map.

  No external dependencies.
*/

(function(global) {
  'use strict';

  const __FAQ_UI_VER__ = 'v1.28';
  try { console.log('[geosonify] faq-ui ' + __FAQ_UI_VER__ + ' loaded'); } catch(e) {}

  const SUBTAB_KEY = 'geosonify_faq_subtab';

  // ── Helpers ────────────────────────────────────────────────────────────────

  // An example too long for the server to take after "?" opens as "#?".
  function longHref(h) {
    h = String(h || '');
    return h.charAt(0) === '?' && h.length > (global.GS_FRAGMENT_AUTO_CHARS || 3000) ? global.location.pathname + '#' + h : h;
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ── CSS (injected once) ────────────────────────────────────────────────────

  const CSS = `
  #faq-root {
    padding: 0 0 32px 0;
    font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif;
    color: var(--ios-text, #000);
  }

  /* ── Sub-tabs (FAQ | Examples) ── */
  .faq-subtabs {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    gap: 2px;
    margin: 12px 16px 4px;
    padding: 2px;
    border-radius: 9px;
    background: var(--ios-light-gray, #f2f2f7);
    box-shadow: 0 0 0 0.5px var(--ios-separator, #c6c6c8);
  }
  .faq-subtab {
    flex: 1 1 0;
    padding: 8px 12px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--ios-secondary, #3c3c43);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .faq-subtab[aria-selected="true"] {
    background: var(--ios-card, #fff);
    color: var(--kereru-teal, #325756);
    box-shadow: 0 1px 3px rgba(0,0,0,0.12);
  }
  .faq-subtab:focus-visible { outline: 2px solid var(--kereru-teal, #325756); outline-offset: 1px; }
  /* v1.22: Earth / Sky inside Examples, a quieter second row */
  .ex-spheres { display:flex; gap:6px; margin: 2px 0 10px; }
  .ex-sphere { flex:1; padding:7px 10px; border-radius:9px; border:1px solid var(--ios-separator, #c6c6c8);
    background:transparent; font:600 14px system-ui, -apple-system, sans-serif; color:var(--kereru-teal, #325756); cursor:pointer; }
  .ex-sphere[aria-selected="true"] { background:var(--kereru-teal, #325756); color:#fff; border-color:transparent; }
  .ex-intro { margin: 0 0 10px; font-size: 13.5px; line-height: 1.45; color: var(--ios-secondary-label, #5f6368); }
  .faq-pane[hidden] { display: none; }

  /* ── Section headings ── */
  .faq-section-heading {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--kereru-teal, #325756);
    padding: 24px 16px 6px;
    margin: 0;
  }

  /* ── Accordion items ── */
  .faq-item {
    background: var(--ios-card, #fff);
    border-bottom: 0.5px solid var(--ios-separator, #c6c6c8);
  }
  .faq-item:first-of-type {
    border-top: 0.5px solid var(--ios-separator, #c6c6c8);
  }

  .faq-question {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    background: none;
    border: none;
    padding: 14px 16px;
    text-align: left;
    cursor: pointer;
    font-size: 15px;
    font-weight: 500;
    color: var(--ios-text, #000);
    line-height: 1.35;
    -webkit-tap-highlight-color: transparent;
    transition: background 0.15s;
  }
  .faq-question:active {
    background: var(--ios-light-gray, #f2f2f7);
  }

  .faq-chevron {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    color: var(--kereru-teal, #325756);
    transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .faq-item.open .faq-chevron {
    transform: rotate(180deg);
  }

  /* ── Answer panel ── */
  .faq-answer-wrap {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .faq-item.open .faq-answer-wrap {
    grid-template-rows: 1fr;
  }
  .faq-answer-inner {
    overflow: hidden;
  }
  .faq-answer {
    padding: 0 16px 18px 16px;
    font-size: 14px;
    line-height: 1.6;
    color: var(--ios-secondary, #3c3c43);
  }

  /* Answer typography */
  .faq-answer h4 {
    font-size: 13px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--kereru-teal, #325756);
    margin: 16px 0 6px;
  }
  .faq-answer p { margin: 0 0 10px; }
  .faq-answer ul, .faq-answer ol {
    margin: 0 0 10px;
    padding-left: 20px;
  }
  .faq-answer li { margin-bottom: 4px; }
  .faq-answer pre {
    background: var(--ios-light-gray, #f2f2f7);
    border-radius: 6px;
    padding: 10px 12px;
    font-size: 12px;
    font-family: 'SF Mono', ui-monospace, monospace;
    overflow-x: auto;
    margin: 8px 0 12px;
    white-space: pre-wrap;
    word-break: break-all;
  }
  .faq-answer code {
    font-family: 'SF Mono', ui-monospace, monospace;
    font-size: 12px;
    background: var(--ios-light-gray, #f2f2f7);
    padding: 1px 5px;
    border-radius: 4px;
  }
  .faq-answer pre code {
    background: none;
    padding: 0;
    font-size: inherit;
  }
  .faq-answer a, .faq-credits a {
    color: var(--kereru-teal, #325756);
    text-decoration: underline;
  }
  @media (prefers-color-scheme: dark) {
    .faq-answer a, .faq-credits a { color: #7CC4BC; }
    .faq-answer a:visited, .faq-credits a:visited { color: #A8D8D2; }
  }

  /* Answer tables */
  .faq-answer table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    margin: 10px 0 14px;
    overflow-x: auto;
    display: block;
  }
  .faq-answer th {
    background: var(--kereru-teal, #325756);
    color: #fff;
    font-weight: 600;
    padding: 7px 10px;
    text-align: left;
    white-space: nowrap;
  }
  .faq-answer td {
    padding: 6px 10px;
    border-bottom: 0.5px solid var(--ios-separator, #c6c6c8);
  }
  .faq-answer tr:last-child td { border-bottom: none; }
  .faq-answer tr:nth-child(even) td {
    background: var(--ios-light-gray, #f9f9f9);
  }

  /* ── Scope nth-child colour selectors to examples-section wrapper ──
     Overrides the unscoped .card:nth-child(n) rules in geosonify-styles.css
     so FAQ accordion items don't interfere with the colour cycle. ── */
  .examples-section { display: contents; }
  /* v1.22: the Earth / Sky halves hide with [hidden]; display:contents would
     otherwise override it and leave both halves on screen. */
  .examples-section[hidden] { display: none !important; }
  .examples-section .card:nth-child(1) .example-link { background: linear-gradient(135deg, var(--kereru-pink) 0%, var(--kereru-lavender) 100%); }
  .examples-section .card:nth-child(2) .example-link { background: linear-gradient(135deg, var(--kereru-green) 0%, var(--kereru-teal) 100%); }
  .examples-section .card:nth-child(3) .example-link { background: linear-gradient(135deg, var(--kereru-blue) 0%, var(--kereru-purple) 100%); }
  .examples-section .card:nth-child(4) .example-link { background: linear-gradient(135deg, var(--kereru-teal) 0%, var(--kereru-green) 100%); }
  .examples-section .card:nth-child(5) .example-link { background: linear-gradient(135deg, var(--kereru-purple) 0%, var(--kereru-pink) 100%); }
  .examples-section .card:nth-child(6) .example-link { background: linear-gradient(135deg, var(--kereru-blue) 0%, var(--kereru-teal) 100%); }
  .examples-section .card:nth-child(7) .example-link { background: linear-gradient(135deg, var(--kereru-pink) 0%, var(--kereru-green) 100%); }

  @media (prefers-color-scheme: dark) {
    .faq-answer pre,
    .faq-answer code {
      background: #2c2c2e;
    }
    .faq-answer tr:nth-child(even) td {
      background: #2c2c2e;
    }
  }

  /* ── Basemap / imagery control ── */
  .basemap-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0 0 14px;
  }
  .basemap-chip {
    flex: 1 1 auto;
    min-width: 88px;
    padding: 9px 12px;
    border-radius: 10px;
    border: 1.5px solid var(--ios-separator, #C6C6C8);
    background: var(--ios-card, #fff);
    color: var(--ios-text, #000);
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    text-align: center;
    transition: border-color .12s, background .12s;
  }
  .basemap-chip:hover { border-color: var(--kereru-teal, #325756); }
  .basemap-chip.active {
    border-color: var(--kereru-teal, #325756);
    background: var(--kereru-teal, #325756);
    color: #fff;
  }
  /* v1.23: how many Aerial dates are known here */
  .basemap-chip .chip-count { display:inline-block; min-width:16px; margin-left:5px; padding:0 5px; border-radius:8px;
    font-size:11px; line-height:16px; font-weight:700; background:var(--kereru-teal, #325756); color:#fff; vertical-align:1px; }
  .basemap-chip.active .chip-count { background:#fff; color:var(--kereru-teal, #325756); }
  .basemap-chip { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; touch-action: manipulation; }
  .basemap-chip.peeking { outline: 2px dashed var(--kereru-teal, #325756); outline-offset: 2px; }
  .basemap-wayback-row { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; font-size: 13px; color: var(--ios-secondary, #3C3C43); }
  .basemap-wayback-row select {
    flex: 1 1 auto; min-width: 0; padding: 6px 8px; font-size: 14px;
    border: 1.5px solid var(--ios-separator, #C6C6C8); border-radius: 8px;
    background: var(--ios-card, #fff); color: var(--ios-text, #000);
  }
  .basemap-sky-about { margin: 6px 0 0; font-size: 12px; line-height: 1.4; color: var(--ios-secondary, #3C3C43); }
  .basemap-sky-about:empty { display: none; }
  /* v1.27: Pictures here */
  .basemap-sky-pics { margin: 8px 0 0; }
  .basemap-sky-pics-btn {
    padding: 7px 12px; border-radius: 10px; font-size: 13.5px; cursor: pointer;
    border: 1.5px solid var(--ios-separator, #C6C6C8);
    background: var(--ios-card, #fff); color: var(--ios-text, #000);
  }
  .basemap-sky-pics-out { font-size: 12.5px; line-height: 1.4; color: var(--ios-secondary, #3C3C43); }
  .basemap-sky-pics-out:empty { display: none; }
  .basemap-sky-pics-out p { margin: 8px 0 4px; }
  .basemap-sky-pics-out h4 { margin: 10px 0 2px; font-size: 13px; color: var(--ios-text, #000); }
  .sky-pic-list { list-style: none; margin: 0; padding: 0; }
  .sky-pic { display: flex; gap: 8px; align-items: flex-start; padding: 6px 0; border-top: 0.5px solid var(--ios-separator, #C6C6C8); }
  .sky-pic img { width: 48px; height: 48px; object-fit: cover; border-radius: 6px; flex: 0 0 48px; background: #0b0f19; }
  .sky-pic .sky-pic-body { flex: 1 1 auto; min-width: 0; }
  .sky-pic a { font-weight: 600; color: var(--kereru-teal, #325756); text-decoration: none; word-break: break-word; }
  .sky-pic .sky-pic-meta { display: block; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
  .sky-pic .sky-pic-tag { display: inline-block; margin-left: 4px; padding: 0 5px; border-radius: 6px; font-size: 10.5px; background: rgba(251,191,36,0.2); }
  .sky-pic button { flex: 0 0 auto; padding: 4px 8px; font-size: 12px; border-radius: 8px; cursor: pointer;
    border: 1px solid var(--ios-separator, #C6C6C8); background: var(--ios-card, #fff); color: var(--ios-text, #000); }
  @media (prefers-color-scheme: dark) { .sky-pic a { color: #7dd3c0; } }
  .basemap-forget {
    padding: 9px 12px; border-radius: 10px; font-size: 14px; cursor: pointer;
    border: 1.5px solid var(--ios-separator, #C6C6C8);
    background: var(--ios-card, #fff); color: var(--ios-text, #000);
  }
  .basemap-paste-row { display: flex; gap: 8px; margin: 0 0 8px; }
  .basemap-paste-row input {
    flex: 1 1 auto;
    min-width: 0;
    padding: 9px 12px;
    font-size: 14px;
    border: 1.5px solid var(--ios-separator, #C6C6C8);
    border-radius: 10px;
    background: var(--ios-card, #fff);
    color: var(--ios-text, #000);
    box-sizing: border-box;
  }
  .basemap-apply {
    flex: 0 0 auto;
    padding: 9px 16px;
    border-radius: 10px;
    border: none;
    background: var(--kereru-teal, #325756);
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .basemap-note {
    font-size: 12px;
    line-height: 1.5;
    color: var(--ios-secondary, #3C3C43);
    margin: 0;
  }
  .basemap-warn {
    font-size: 12.5px;
    line-height: 1.5;
    color: #8a5a00;
    background: #fff5e0;
    border-radius: 8px;
    padding: 8px 10px;
    margin: 8px 0 0;
    display: none;
  }
  .basemap-warn.show { display: block; }
  @media (prefers-color-scheme: dark) {
    .basemap-warn { color: #ffcf80; background: #3a2e12; }
  }

  /* ── Social image (below credits) ── */
  .faq-social-image {
    text-align: center;
    padding: 28px 16px 40px;
  }
  .faq-social-image img {
    max-width: 100%;
    height: auto;
    border-radius: var(--border-radius-lg, 12px);
  }
  `;

  function injectCSS() {
    if (document.getElementById('faq-ui-styles')) return;
    const style = document.createElement('style');
    style.id = 'faq-ui-styles';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // ── Chevron SVG ────────────────────────────────────────────────────────────

  const CHEVRON = `<svg class="faq-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 8 10 13 15 8"/></svg>`;

  // ── Sub-tabs ───────────────────────────────────────────────────────────────

  function readSubtab() {
    // A link to a question always means the FAQ; #examples-sky the Examples.
    try { if (/^#faq-/.test(global.location.hash || '')) return 'faq'; } catch (e) {}
    try { if ((global.location.hash || '') === '#examples-sky') return 'examples'; } catch (e) {}
    try { return localStorage.getItem(SUBTAB_KEY) === 'examples' ? 'examples' : 'faq'; } catch (e) { return 'faq'; }
  }

  function showSubtab(rootEl, which) {
    which = which === 'examples' ? 'examples' : 'faq';
    rootEl.querySelectorAll('.faq-subtab').forEach(b => {
      const on = b.dataset.subtab === which;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    rootEl.querySelectorAll('.faq-pane').forEach(p => { p.hidden = p.dataset.pane !== which; });
    try { localStorage.setItem(SUBTAB_KEY, which); } catch (e) {}
  }

  // v1.22: Earth / Sky inside Examples.
  const SPHERE_KEY = 'gsExamplesSphere';
  // The FAQ is built when its tab first opens, so an #examples-sky address
  // (at load, or tapped later) opens that tab, and the build shows Sky.
  (function () {
    const open = () => { try { if (typeof switchToTab === 'function') switchToTab('examples'); } catch (e) {} };
    try {
      if ((global.location.hash || '') === '#examples-sky') {
        if (document.readyState === 'complete') setTimeout(open, 300);
        else global.addEventListener('load', () => setTimeout(open, 300));
      }
      global.addEventListener('hashchange', () => { if ((global.location.hash || '') === '#examples-sky') open(); });
    } catch (e) {}
  })();
  function showSphere(rootEl, which) {
    which = which === 'sky' ? 'sky' : 'earth';
    rootEl.querySelectorAll('.ex-sphere').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sphere === which)));
    rootEl.querySelectorAll('.examples-section[data-sphere]').forEach(sec => { sec.hidden = sec.dataset.sphere !== which; });
    try { localStorage.setItem(SPHERE_KEY, which); } catch (e) {}
  }
  function readSphere() {
    try { if ((global.location.hash || '') === '#examples-sky') return 'sky'; } catch (e) {}
    try { return localStorage.getItem(SPHERE_KEY) === 'sky' ? 'sky' : 'earth'; } catch (e) { return 'earth'; }
  }
  function wireSubtabs(rootEl) {
    rootEl.querySelectorAll('.ex-sphere').forEach(b => b.addEventListener('click', () => showSphere(rootEl, b.dataset.sphere)));
    if (rootEl.querySelector('.ex-sphere')) showSphere(rootEl, readSphere());
    // #examples-sky (in a link, or tapped inside the app) opens the Sky examples.
    const goSky = () => {
      try { if (typeof switchToTab === 'function') switchToTab('examples'); } catch (e) {}
      showSubtab(rootEl, 'examples'); showSphere(rootEl, 'sky');
    };
    try { if ((global.location.hash || '') === '#examples-sky') setTimeout(goSky, 0); } catch (e) {}
    global.addEventListener('hashchange', () => { if ((global.location.hash || '') === '#examples-sky') goSky(); });
    const tabs = Array.from(rootEl.querySelectorAll('.faq-subtab'));
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => showSubtab(rootEl, b.dataset.subtab));
      // Arrow keys move between tabs, as tablists do.
      b.addEventListener('keydown', e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        showSubtab(rootEl, next.dataset.subtab);
        next.focus();
      });
    });
    showSubtab(rootEl, readSubtab());
  }

  // ── Map imagery panel ──────────────────────────────────────────────────────
  // Sky is the fourth choice. It is NOT imagery: it changes what the codes
  // mean (the same digits name a direction in the sky), so unlike the other
  // three it travels in share links as ?frame=icrs. The note says so; the
  // full explanation is one tap away in the FAQ.

  const IMAGERY_MOUNT_ID = 'mapImageryMount';

  // The main-screen card: the chips (Custom joins them, before Sky, once
  // there is a custom source), the Aerial date row (shown only while Aerial
  // is the imagery), and a warning line that is empty (and takes no space)
  // unless something needs saying.
  function imageryChipsHTML() {
    return `
    <div class="basemap-presets" id="basemapPresets" style="margin:0;">
      <button class="basemap-chip active" data-basemap="osm" title="Tap for the street map. Hold to see the streets over other imagery.">Standard</button>
      <button class="basemap-chip" data-basemap="aerial">Aerial</button>
      <button class="basemap-chip" data-basemap="topo">Topographic</button>
      <button class="basemap-chip" data-basemap="sky">Sky</button>
    </div>
    <div class="basemap-wayback-row" id="basemapWaybackRow" style="display:none;">
      <label for="basemapWaybackSelect" id="basemapWaybackLabel">Aerial as published</label>
      <select id="basemapWaybackSelect"><option value="">Latest</option></select>
    </div>
    <div class="basemap-wayback-row" id="basemapMapRow" style="display:none;">
      <label for="basemapMapSelect" id="basemapMapLabel">Standard</label>
      <select id="basemapMapSelect"><option value="">OpenStreetMap</option></select>
    </div>
    <div class="basemap-wayback-row" id="basemapTopoRow" style="display:none;">
      <label for="basemapTopoSelect" id="basemapTopoLabel">Topographic</label>
      <select id="basemapTopoSelect"><option value="">World Topographic Map</option></select>
    </div>
    <div class="basemap-wayback-row" id="basemapSkyRow" style="display:none;">
      <label for="basemapSkySelect" id="basemapSkyLabel">Sky, here</label>
      <select id="basemapSkySelect"><option value="best">Best</option></select>
    </div>
    <p class="basemap-sky-about" id="basemapSkyAbout"></p>
    <div class="basemap-sky-pics" id="basemapSkyPics" style="display:none;">
      <button type="button" class="basemap-sky-pics-btn" id="basemapSkyPicsBtn">🖼 Pictures here</button>
      <div class="basemap-sky-pics-out" id="basemapSkyPicsOut"></div>
    </div>
    <p class="basemap-warn" id="basemapWarn"></p>`;
  }

  // In the FAQ pane: paste your own tile source.
  function ownImageryHTML() {
    return `
    <div class="basemap-paste-row">
      <input type="text" id="basemapPasteInput" placeholder="Paste imagery URL (…/{z}/{x}/{y} or …/MapServer)" autocomplete="off" spellcheck="false">
      <button class="basemap-apply" id="basemapApplyBtn">Apply</button>
      <button class="basemap-forget" id="basemapForgetBtn" style="display:none;">Forget</button>
    </div>
    <p class="basemap-note">Any XYZ tile URL, or an ArcGIS map service URL ending in /MapServer, in any projection. Once applied it stays on this device as <strong>Custom</strong> on the Map imagery card. Links you share carry the imagery you are showing.</p>
    <p class="basemap-warn" id="basemapPasteWarn"></p>`;
  }

  // Open one FAQ answer from elsewhere in the app: switch to the FAQ tab and
  // sub-tab, expand the answer and bring it into view.
  function openFaqItem(id) {
    try { if (typeof switchToTab === 'function') switchToTab('examples'); } catch (e) {}
    const rootEl = document.getElementById('faq-root');
    if (rootEl) showSubtab(rootEl, 'faq');
    const item = document.getElementById('faq-' + id);
    if (!item) return;
    item.classList.add('open');
    const q = item.querySelector('.faq-question');
    if (q) q.setAttribute('aria-expanded', 'true');
    setTimeout(() => { try { item.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {} }, 60);
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  function renderFAQ(rootEl, data) {
    if (!data) {
      rootEl.innerHTML = '<p style="padding:24px 16px;color:#888;">FAQ content not loaded.</p>';
      return;
    }

    const hasExamples = !!(data.examples && data.examples.length);
    const parts = [];

    if (hasExamples) {
      parts.push(`
<div class="faq-subtabs" role="tablist" aria-label="FAQ and examples">
  <button class="faq-subtab" role="tab" id="faq-subtab-faq" data-subtab="faq" aria-controls="faq-pane-faq" aria-selected="true">FAQ</button>
  <button class="faq-subtab" role="tab" id="faq-subtab-examples" data-subtab="examples" aria-controls="faq-pane-examples" aria-selected="false" tabindex="-1">Examples</button>
</div>`);
    }

    // ════ FAQ pane: questions, then Map imagery, then credits ════
    parts.push(`<div class="faq-pane" data-pane="faq" id="faq-pane-faq" role="tabpanel" aria-labelledby="faq-subtab-faq">`);

    for (const section of (data.sections || [])) {
      parts.push(`<p class="faq-section-heading" id="faq-sec-${esc(section.id)}">${esc(section.title)}</p>`);
      for (const item of (section.items || [])) {
        parts.push(`
<div class="faq-item" id="faq-${esc(item.id)}">
  <button class="faq-question" aria-expanded="false" data-faq-id="${esc(item.id)}">
    <span>${esc(item.q)}</span>
    ${CHEVRON}
  </button>
  <div class="faq-answer-wrap" id="faq-wrap-${esc(item.id)}">
    <div class="faq-answer-inner">
      <div class="faq-answer">${item.a}</div>
    </div>
  </div>
</div>`);
      }
    }

    // The chips live on the main screen when its mount exists (see init);
    // otherwise they come here. Pasting your own imagery is always here.
    if (!document.getElementById(IMAGERY_MOUNT_ID)) {
      parts.push(`
<div class="card">
  <div class="card-header">Map imagery</div>
  <div class="card-body">${imageryChipsHTML()}</div>
</div>`);
    }
    parts.push(`
<div class="card" id="faq-own-imagery">
  <div class="card-header">Your own map imagery</div>
  <div class="card-body">${ownImageryHTML()}</div>
</div>`);

    if (data.credits && data.credits.lines && data.credits.lines.length) {
      parts.push(`
<div class="card">
  <div class="card-header">Credits &amp; Attribution</div>
  <div class="card-body faq-credits" style="font-size:13px; line-height:1.6;">`);
      for (const line of data.credits.lines) {
        parts.push(`    <p style="margin:0 0 4px 0;">${line}</p>`);
      }
      parts.push(`  </div>
</div>`);
    }

    // ── Social image — its own section below the credits ──
    if (data.socialImage && data.socialImage.src) {
      parts.push(`
<div class="faq-social-image">
  <img src="${esc(data.socialImage.src)}" alt="${esc(data.socialImage.alt || '')}" loading="lazy">
</div>`);
    }

    parts.push(`</div>`);   // end FAQ pane

    // ════ Examples pane ════
    // Wrapped in its own container so .card:nth-child() colour selectors in
    // geosonify-styles.css fire correctly (count resets inside the wrapper).
    if (hasExamples) {
      parts.push(`<div class="faq-pane" data-pane="examples" id="faq-pane-examples" role="tabpanel" aria-labelledby="faq-subtab-examples" hidden>`);
      const hasSky = data.examples.some(c => c.sky);
      if (hasSky) {
        parts.push(`<div class="ex-spheres" role="tablist" aria-label="Earth or sky examples">
  <button class="ex-sphere" role="tab" data-sphere="earth" aria-selected="true">Earth</button>
  <button class="ex-sphere" role="tab" data-sphere="sky" aria-selected="false">Sky</button>
</div>`);
      }
      // One wrapper per half, so the .card:nth-child() colours count within it.
      for (const sphere of (hasSky ? ['earth', 'sky'] : ['earth'])) {
        parts.push(`<div class="examples-section" data-sphere="${sphere}"${sphere === 'sky' ? ' hidden' : ''}>`);
        for (const cat of data.examples) {
          if (!!cat.sky !== (sphere === 'sky')) continue;
          parts.push(`
<div class="card">
  <div class="card-header">${esc(cat.category)}</div>
  <div class="card-body">${cat.intro ? `\n    <p class="ex-intro">${cat.intro}</p>` : ''}
    <div class="examples-grid">`);
          for (const ex of cat.items) {
            parts.push(`      <a class="example-link" href="${esc(longHref(ex.href))}">${esc(ex.label)}<code>${esc(ex.code)}</code></a>`);
          }
          parts.push(`    </div>
  </div>
</div>`);
        }
        parts.push(`</div>`);
      }
      parts.push(`</div>`);   // end Examples pane
    }

    rootEl.innerHTML = parts.join('\n');

    if (hasExamples) wireSubtabs(rootEl);

    // ── Wire up accordions ──
    rootEl.querySelectorAll('.faq-question').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.faqId;
        const item = document.getElementById('faq-' + id);
        const isOpen = item.classList.contains('open');

        // Optionally close others in same section (comment out for multi-open)
        // const section = item.closest('.faq-section');
        // section.querySelectorAll('.faq-item.open').forEach(el => {
        //   el.classList.remove('open');
        //   el.querySelector('.faq-question').setAttribute('aria-expanded', 'false');
        // });

        item.classList.toggle('open', !isOpen);
        btn.setAttribute('aria-expanded', String(!isOpen));
      });
    });

    // ── Example links: let them navigate normally (href handles it) ──
    // Native <a href> navigation works without JS intervention.

  }

  // ── Sky: open / close the sky view ──────────────────────────────────────────
  // Always through GeosonifySkyView, never by setting the frame directly:
  // open()/close() call setFrame(), which is what tells the word-entry modules
  // to stop sending positions to the street geocoder, gates the Earth-only
  // cards, and makes share links carry ?frame=.

  function skyIsOpen() {
    return typeof GeosonifySkyView !== 'undefined' && GeosonifySkyView.isOpen && GeosonifySkyView.isOpen();
  }

  // Through the turn (geosonify-sky-flip.js) when it is loaded: it animates
  // when the map is on screen and switches straight over when it is not, and
  // either way keeps the map's scale for the way back.
  function _flip() {
    const F = global.GeosonifySkyFlip;
    return (F && F.isAvailable && F.isAvailable()) ? F : null;
  }

  function openSky() {
    if (typeof GeosonifySkyView === 'undefined' || !GeosonifySkyView.isAvailable || !GeosonifySkyView.isAvailable()) {
      return { ok: false, error: 'Sky view could not load.' };
    }
    const F = _flip();
    // Sky mode: the map gains its Sky / Earth button and the HEALPix lattice,
    // and the map turns over into the sky.
    if (F) { F.setSkyMode(true); F.toSky(); return { ok: true }; }
    return { ok: !!GeosonifySkyView.open() };
  }

  /*
    Leave Sky mode for an Earth imagery choice.

    `apply` sets the new imagery. If the sky is showing, the imagery is set
    FIRST (the map is hidden behind the sky, so nothing visibly changes) and
    then the view turns back down to Earth with the same animation as the
    Earth button: the tiles load during the turn and the ground arrives in the
    chosen imagery. Sky mode (its map button, its lattice) is switched off once
    the turn has finished. If the sky is not showing, or the turn is busy or
    unavailable, it simply switches straight over, as before.

    Returns apply()'s result immediately, so the caller can report an error.
  */
  function leaveSkyThen(apply) {
    const F = _flip();
    const open = skyIsOpen();
    if (F && open && !(F.isBusy && F.isBusy()) && F.toEarth) {
      const res = apply();
      if (res && res.ok === false) return res;          // bad URL: stay in the sky
      Promise.resolve(F.toEarth()).catch(() => {}).then(() => {
        try { F.setSkyMode(false); } catch (e) {}
        _resyncChips();
      });
      return res;
    }
    if (F) { try { F.setSkyMode(false); } catch (e) {} }
    else if (open) GeosonifySkyView.close();
    return apply();
  }

  function skyModeOn() {
    const F = _flip();
    return !!(F && F.isSkyMode && F.isSkyMode());
  }

  // ── Basemap: shared apply logic, used by UI and by URL param ───────────────

  // Heuristic: does this imagery URL carry a credential that would be exposed
  // to anyone the share link reaches?
  function _basemapHasSecret(url) {
    return /[?&](token|apikey|api_key|key|access_token|signature)=/i.test(String(url || ''));
  }

  // What kind of imagery a source string is.
  //   'osm' | 'aerial' | 'topo'  presets
  //   'wayback'                  'aerial@YYYY-MM-DD' (Esri World Imagery Wayback)
  //   'custom'                   a pasted URL
  function _kindOf(source) {
    const s = String(source || '').trim().toLowerCase();
    if (!s || s === 'osm') return 'osm';
    if (s === 'aerial' || s === 'topo') return s;
    if (/^aerial@\d{4}-\d{2}-\d{2}$/.test(s)) return 'wayback';
    return 'custom';
  }

  // A layer of the curated historical imagery catalogue counts as Aerial: the
  // Aerial chip stays lit and the date list stays open while one is showing.
  function _catEntry(url) {
    const C = global.GeosonifyImageryCatalogue;
    return (C && C.isLoaded() && url) ? C.byUrl(url) : null;
  }
  // v1.26: does the catalogue need loading for this centre or URL? (A
  // catalogue older than v1.4 has no needsLoad: then only "not loaded yet".)
  function _catNeeds(C, hint) {
    if (!C) return false;
    return C.needsLoad ? C.needsLoad(hint) : !C.isLoaded();
  }
  // v1.19: seabed and terrain relief layers (g: 'relief') belong to Topographic.
  const _isReliefEntry = e => !!(e && e.g === 'relief');
  // v1.21: historical maps and plans belong to Standard.
  const _isMapEntry = e => !!(e && e.g === 'map');
  function _isAerialFamily(source) {
    const k = _kindOf(source);
    if (k === 'custom') { const e = _catEntry(source); return !!e && !_isReliefEntry(e) && !_isMapEntry(e); }
    return k === 'aerial' || k === 'wayback';
  }
  function _isStdFamily(source) {
    const k = _kindOf(source);
    return k === 'osm' || (k === 'custom' && _isMapEntry(_catEntry(source)));
  }
  function _isTopoFamily(source) {
    const k = _kindOf(source);
    return k === 'topo' || (k === 'custom' && _isReliefEntry(_catEntry(source)));
  }

  function _hostOf(url) {
    try { return new URL(url).hostname; } catch (e) { return ''; }
  }

  // ── The remembered custom source (sticky across visits, this device only) ──
  //
  // Only a URL the person PASTED is remembered. Imagery arriving in a link is
  // shown (and lights the Custom chip) but never overwrites it; it stays the
  // Custom choice for the rest of the visit, so it can be toggled back to.
  const CUSTOM_KEY = 'geosonify_custom_basemap';
  function _loadCustom() {
    try {
      const v = JSON.parse(global.localStorage.getItem(CUSTOM_KEY) || 'null');
      return (v && typeof v.url === 'string' && v.url) ? v : null;
    } catch (e) { return null; }
  }
  function _saveCustom(url, label) {
    try { global.localStorage.setItem(CUSTOM_KEY, JSON.stringify({ url: url, label: label || '' })); } catch (e) {}
  }
  function _forgetCustom() {
    try { global.localStorage.removeItem(CUSTOM_KEY); } catch (e) {}
  }
  // A custom source shown from a link this visit, with its label once known.
  let _linkCustom = null;     // { url, label }
  // v1.14: the Aerial imagery last shown this visit ('aerial', 'aerial@date' or
  // a local layer's URL), which the Aerial chip goes back to.
  let _lastAerial = null;
  // v1.16: the Aerial imagery shown before _lastAerial (what ⇆ compares with).
  let _prevAerial = null;
  // v1.20: the imagery left on moving to another family (Aerial ↔ Topographic
  // and seabed), and the previous one within Topographic.
  let _lastAny = null, _prevOther = null, _prevTopo = null, _prevStd = null;
  const _familyOf = s => _isAerialFamily(s) ? 'aerial' : (_isTopoFamily(s) ? 'topo' : (_isStdFamily(s) ? 'std' : _kindOf(s)));
  // v1.19: the relief layer last chosen under Topographic (null: Land).
  let _lastTopo = null;

  // The custom source the Custom chip stands for right now: the one showing
  // (if custom), else this visit's linked one, else the remembered one.
  function _currentCustom() {
    const active = global.__GEOSONIFY_BASEMAP_ACTIVE;
    if (_kindOf(active) === 'custom' && !_catEntry(active)) {
      const mine = _loadCustom();
      if (mine && mine.url === active) return mine;
      if (_linkCustom && _linkCustom.url === active) return _linkCustom;
      return { url: active, label: '' };
    }
    return (_linkCustom && !_catEntry(_linkCustom.url) ? _linkCustom : null) || _loadCustom();
  }

  function _applyBasemap(source, attribution, ui) {
    if (typeof MapManager === 'undefined' || !MapManager.setBasemap) return { ok: false, error: 'Map not ready.' };
    // A dated Aerial or a local layer from the Aerial list that fails falls
    // back to plain Aerial (you were in Aerial); anything else to Standard.
    const ce = _catEntry(source);
    const fallback = _isReliefEntry(ce) ? 'topo' : (_isMapEntry(ce) ? 'osm' : ((_kindOf(source) === 'wayback' || ce) ? 'aerial' : 'osm'));
    const res = MapManager.setBasemap(source, {
      attribution: attribution,
      fallback: fallback,
      onError: (msg, fellBackTo) => {
        if (ui && ui.warn) { ui.warn.textContent = msg; ui.warn.classList.add('show'); }
        // The map went back: don't keep claiming the failed source.
        _writeBasemapParam(fellBackTo === 'aerial' || fellBackTo === 'topo' ? fellBackTo : null);
      }
    });
    return res;
  }

  // Which chip should look active: Sky in Sky mode (either face), otherwise
  // the Earth imagery in use. A dated Aerial lights Aerial; any pasted or
  // linked URL lights Custom.
  function syncChips(presets) {
    if (!presets) return;
    _renderCustomChip(presets);
    const chips = presets.querySelectorAll('.basemap-chip');
    chips.forEach(c => c.classList.remove('active'));
    let want = 'osm';
    if (skyIsOpen() || skyModeOn()) {
      want = 'sky';
    } else {
      // D12: while a link's imagery couldn't load, the chips show what is drawn.
      const a = global.__GEOSONIFY_BASEMAP_NOT_SHOWN ? _shownInstead : global.__GEOSONIFY_BASEMAP_ACTIVE;
      const k = _kindOf(a);
      want = _isAerialFamily(a) ? 'aerial' : (_isTopoFamily(a) ? 'topo' : (_isStdFamily(a) ? 'osm' : k));
      const nowAny = a || 'osm';
      if (nowAny !== _lastAny) {
        if (_lastAny && _lastAny !== 'osm') {
          if (_familyOf(_lastAny) !== _familyOf(nowAny)) _prevOther = _lastAny;
          else if (_familyOf(nowAny) === 'topo') _prevTopo = _lastAny;
          else if (_familyOf(nowAny) === 'std') _prevStd = _lastAny;
        }
        _lastAny = nowAny;
      }
      if (want === 'topo' && a && a !== 'topo') _lastTopo = a;
      if (want === 'topo' && a === 'topo') _lastTopo = null;
      if (want === 'aerial') {
        const now = a || 'aerial';
        if (now !== _lastAerial) { if (_lastAerial) _prevAerial = _lastAerial; _lastAerial = now; }
      }
    }
    chips.forEach(c => { if (c.dataset.basemap === want) c.classList.add('active'); });
    _syncWaybackRow();
    _hookPreload();
    _syncTopoRow();
    _syncMapRow();
    _syncSkyRow();
    _syncCompareButton();
  }

  // ── The compare button (v1.16) ─────────────────────────────────────────────
  let _cmpCtl = null;
  function _compareCSS() {
    if (document.getElementById('gs-cmp-ctl-css')) return;
    const st = document.createElement('style');
    st.id = 'gs-cmp-ctl-css';
    st.textContent =
      '.gs-cmp-ctl a{font:600 18px/30px system-ui,sans-serif;text-align:center;text-decoration:none;color:#325756;' +
      'cursor:pointer;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;touch-action:none;}' +
      '.gs-cmp-ctl a.on{background:#325756;color:#fff;}' +
      '.gs-cmp-ctl a.held{background:#7CC4BC;color:#fff;}';
    document.head.appendChild(st);
  }
  function _historicNow() {
    const a = global.__GEOSONIFY_BASEMAP_ACTIVE;
    return _isAerialFamily(a) && _kindOf(a) !== 'aerial';
  }
  function _compareTarget() {
    const a = global.__GEOSONIFY_BASEMAP_ACTIVE || 'aerial';
    // A local layer that does not reach the map's centre would show nothing.
    const usable = p => {
      if (!p || p === a || p === 'osm' || _kindOf(p) === 'sky') return false;
      if (_kindOf(p) === 'custom') {
        const C = global.GeosonifyImageryCatalogue, c = _wbCentre(), e = _catEntry(p);
        if (!e || !C || !C.covers || !c || !C.covers(e, c.lat, c.lon)) return false;
      }
      return true;
    };
    // v1.20. Within Aerial, an earlier date wins (then and now); today's
    // photograph passed through on the way does not count, so the imagery of
    // the family left (a seabed map, Topographic) is offered instead.
    if (_isTopoFamily(a)) {
      if (usable(_prevTopo)) return _prevTopo;
      if (usable(_prevOther)) return _prevOther;
    } else if (_isStdFamily(a)) {
      if (usable(_prevStd)) return _prevStd;
      if (usable(_prevOther)) return _prevOther;
    } else {
      if (usable(_prevAerial) && _prevAerial !== 'aerial') return _prevAerial;
      if (usable(_prevOther)) return _prevOther;
    }
    return a !== 'aerial' ? 'aerial' : null;
  }
  function _compareOpen() {
    try { const c = MapManager.getCompare && MapManager.getCompare(); return !!(c && c.swipe); } catch (e) { return false; }
  }
  function _ensureCompareButton() {
    if (_cmpCtl) return _cmpCtl;
    if (typeof L === 'undefined' || typeof MapManager === 'undefined' || !MapManager.getMap || !MapManager.setCompare) return null;
    const map = MapManager.getMap();
    if (!map) return null;
    _compareCSS();
    const Ctl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function () {
        const box = L.DomUtil.create('div', 'leaflet-bar gs-cmp-ctl');
        // Not a link: iOS offers to open a link's address on a long press.
        const a = L.DomUtil.create('a', '', box);
        a.setAttribute('role', 'button');
        a.tabIndex = 0;
        a.textContent = '\u21c6';
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);
        const HOLD_MS = 350;
        let timer = null, held = false, pressing = false, wasOpen = false;
        const fire = () => {
          try { global.dispatchEvent(new CustomEvent('geosonify:compare', { detail: MapManager.getCompare() })); } catch (e) {}
          _syncCompareButton();
        };
        const tap = () => {
          if (wasOpen) { MapManager.peekEnd(); MapManager.clearCompare(); }
          else {
            // The orientation that suits the map's shape.
            const sz = MapManager.getMap().getSize();
            MapManager.peekEnd({ open: sz.y > sz.x ? 'h50' : 'v50' });
          }
          fire();
        };
        a.addEventListener('pointerdown', (ev) => {
          if (ev.button != null && ev.button !== 0) return;
          ev.preventDefault();
          wasOpen = _compareOpen();
          const c = MapManager.getCompare();
          const target = wasOpen ? (c && c.source) : _compareTarget();
          if (!target) return;
          pressing = true; held = false;
          try { a.setPointerCapture(ev.pointerId); } catch (e) {}
          MapManager.peekPrepare(target);
          timer = setTimeout(() => { held = true; a.classList.add('held'); MapManager.peekShow(); }, HOLD_MS);
        });
        const release = (ev, cancelled) => {
          if (!pressing) return;
          pressing = false;
          clearTimeout(timer); timer = null;
          a.classList.remove('held');
          if (held || cancelled) { MapManager.peekEnd(); _syncCompareButton(); }
          else tap();
        };
        a.addEventListener('pointerup', (ev) => release(ev, false));
        a.addEventListener('pointercancel', (ev) => release(ev, true));
        a.addEventListener('contextmenu', (ev) => ev.preventDefault());
        a.addEventListener('click', (ev) => ev.preventDefault());
        a.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter' && ev.key !== ' ') return;
          ev.preventDefault();
          wasOpen = _compareOpen();
          const t = wasOpen ? null : _compareTarget();
          if (wasOpen) MapManager.clearCompare();
          else if (t) {
            const sz = MapManager.getMap().getSize();
            MapManager.setCompare(t, { swipe: sz.y > sz.x ? 'h50' : 'v50' });
          }
          fire();
        });
        return box;
      }
    });
    _cmpCtl = new Ctl();
    _cmpCtl.addTo(map);
    global.addEventListener('geosonify:compare', _syncCompareButton);
    return _cmpCtl;
  }
  function _syncCompareButton() {
    const display = document.documentElement.classList.contains('display-mode');
    const open = _compareOpen();
    const act = global.__GEOSONIFY_BASEMAP_ACTIVE;
    const want = !display && !skyIsOpen() && (open || ((_historicNow() || _isTopoFamily(act) || _isMapEntry(_catEntry(act))) && !!_compareTarget()));
    if (!want && !_cmpCtl) return;
    const ctl = _ensureCompareButton();
    if (!ctl || !ctl.getContainer()) return;
    const box = ctl.getContainer();
    box.style.display = want ? '' : 'none';
    const a = box.querySelector('a');
    a.classList.toggle('on', open);
    a.setAttribute('aria-pressed', open ? 'true' : 'false');
    let t = 'Compare';
    try {
      const tgt = open ? null : _compareTarget();
      t = open ? 'Close the comparison (hold to flick)' : 'Compare with ' + (MapManager.imageryLabel ? MapManager.imageryLabel(tgt) : tgt) + ' (hold to flick)';
    } catch (e) {}
    a.title = t; a.setAttribute('aria-label', t);
  }

  function _aerialToRestore() {
    const s = _lastAerial;
    if (!s || _kindOf(s) !== 'custom') return s || 'aerial';
    // A local layer only if it still covers the map's centre.
    const C = global.GeosonifyImageryCatalogue, c = _wbCentre(), e = _catEntry(s);
    if (!e || !C || !C.covers || !c) return 'aerial';
    return C.covers(e, c.lat, c.lon) ? s : 'aerial';
  }

  function _resyncChips() {
    syncChips(document.getElementById('basemapPresets'));
    _syncPasteCard();
  }

  // The Custom chip sits before Sky, and exists only while there is a custom
  // source to show (remembered, or arrived in a link).
  function _renderCustomChip(presets) {
    const cur = _currentCustom();
    let chip = presets.querySelector('.basemap-chip[data-basemap="custom"]');
    if (!cur) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = document.createElement('button');
      chip.className = 'basemap-chip';
      chip.dataset.basemap = 'custom';
      chip.textContent = 'Custom';
      const sky = presets.querySelector('.basemap-chip[data-basemap="sky"]');
      presets.insertBefore(chip, sky || null);
      _wireChip(chip, presets);
    }
    chip.title = cur.label || _hostOf(cur.url) || 'Your own imagery';
  }

  function _warner(el) {
    return (msg) => {
      if (!el) return;
      if (!msg) { el.classList.remove('show'); el.textContent = ''; return; }
      el.textContent = msg;
      el.classList.add('show');
    };
  }

  // Apply a source chosen in the UI (a chip, the date list, the paste box) and
  // report through `setWarn`. Records it as active only once it is showing.
  // `then(r)` runs after success (r is MapManager's result).
  function _choose(source, setWarn, ui, then) {
    const res = leaveSkyThen(() => _applyBasemap(source, '', ui));
    if (!res.ok) { setWarn(res.error); _resyncChips(); return; }
    const done = (r) => {
      _writeBasemapParam(_kindOf(source) === 'osm' ? null : source);
      if (then) then(r || res);
      _resyncChips();
    };
    if (!res.pending) { done(res); return; }
    res.promise.then(r => {
      if (!r || r.stale) return;
      if (!r.ok) { setWarn(r.error); _resyncChips(); return; }
      done(r);
    });
  }

  // ── Hold Standard: the streets over the imagery ────────────────────────────
  //
  // Holding the Standard chip while other imagery is showing draws the street
  // map over it (geosonify-sky-flip.js peekEarth) until released. A tap still
  // switches to Standard, as always.
  const HOLD_MS = 350;
  function _wireHoldPeek(chip) {
    let timer = null, peeking = false, suppressClick = false;
    const F = () => global.GeosonifySkyFlip;
    const canPeek = () => {
      if (skyIsOpen()) return false;
      const k = _kindOf(global.__GEOSONIFY_BASEMAP_ACTIVE);
      return k !== 'osm' && !!(F() && F().peekEarth);
    };
    const start = (e) => {
      if (e.button != null && e.button !== 0) return;
      if (!canPeek()) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        try { peeking = !!F().peekEarth(true); } catch (err) { peeking = false; }
        if (peeking) { suppressClick = true; chip.classList.add('peeking'); }
      }, HOLD_MS);
    };
    const end = () => {
      clearTimeout(timer); timer = null;
      if (!peeking) return;
      peeking = false;
      chip.classList.remove('peeking');
      try { F().peekEarth(false); } catch (err) {}
    };
    chip.addEventListener('pointerdown', start);
    ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach(ev => chip.addEventListener(ev, end));
    chip.addEventListener('contextmenu', e => { if (peeking || timer) e.preventDefault(); });
    // A hold that peeked is not also a tap.
    chip.addEventListener('click', e => {
      if (suppressClick) { suppressClick = false; e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }

  // One chip's tap.
  function _wireChip(chip, presets) {
    const scope = presets.parentNode || document;
    const warn = scope.querySelector('#basemapWarn');
    const setWarn = _warner(warn);
    const ui = { warn };
    chip.addEventListener('click', () => {
      const which = chip.dataset.basemap;
      if (which === 'sky') {
        const res = openSky();
        setWarn(res.ok ? '' : res.error);
        _resyncChips();
        return;
      }
      let source = which;
      if (which === 'aerial') source = _aerialToRestore();
      if (which === 'topo') source = _topoToRestore();
      if (which === 'custom') {
        const cur = _currentCustom();
        if (!cur) { _resyncChips(); return; }
        source = cur.url;
      }
      // Earth imagery: back down from the sky first (animated), then show it.
      setWarn(which === 'custom' ? 'Loading your imagery…' : '');
      _choose(source, setWarn, ui, (r) => {
        setWarn(which === 'custom' && _basemapHasSecret(source)
          ? 'Heads up: this imagery URL contains a key or token, and links you share include it.' : '');
        if (which === 'custom' && r && r.label) {
          const mine = _loadCustom();
          if (mine && mine.url === source && !mine.label) _saveCustom(source, r.label);
        }
      });
      // Light the chosen chip now; the sky one goes off when the turn ends.
      presets.querySelectorAll('.basemap-chip').forEach(c => c.classList.toggle('active', c === chip));
    });
    if (chip.dataset.basemap === 'osm') _wireHoldPeek(chip);
  }

  // The chips (main screen, or the FAQ fallback).
  function wireChips(scope) {
    const presets = scope.querySelector('#basemapPresets');
    if (!presets) return;
    presets.querySelectorAll('.basemap-chip').forEach(chip => _wireChip(chip, presets));
    _wireWayback(scope);
    _wireTopoRow(scope);
    _wireMapRow(scope);
    _wireSkyRow(scope);
    _resyncChips();
  }

  // ── Sky, here (v1.11) ──────────────────────────────────────────────────────
  //
  // The sky's imagery sources, like the Aerial editions: the best first, the
  // rest behind it, each marked when it has nothing in the field.
  const SKY_SUFFIX = {
    'not-here': ' (not here)',
    'unavailable': ' (unavailable)',
    'unknown': ''
  };
  let _skyHooked = false;

  function _skyView() {
    return (typeof GeosonifySkyView !== 'undefined' && GeosonifySkyView.getImagery) ? GeosonifySkyView : null;
  }

  function _hookSkyView() {
    const V = _skyView();
    if (_skyHooked || !V || !V.on) return;
    _skyHooked = true;
    ['imagery', 'open', 'close', 'renderer'].forEach(ev => V.on(ev, () => _syncSkyRow()));
  }

  function _wireSkyRow(scope) {
    const sel = scope.querySelector('#basemapSkySelect');
    if (!sel) return;
    sel.addEventListener('change', () => {
      const V = _skyView();
      if (!V) return;
      V.setImagery(sel.value || 'best');
      try { global.dispatchEvent(new CustomEvent('geosonify:skyimagery', { detail: { mode: sel.value } })); } catch (e) {}
      _syncSkyRow();
    });
    const picsBtn = scope.querySelector('#basemapSkyPicsBtn');
    if (picsBtn) picsBtn.addEventListener('click', _showSkyPictures);
    _hookSkyView();
  }

  // ── v1.27: Pictures here ─────────────────────────────────────────────────
  const SKY_PICS_SRC = 'js/lib/geosonify-sky-pictures.js?v=20261206';
  const SKY_LAYER_FROM = { jwst: 'ESA/Webb', hst: 'ESA/Hubble', eso: 'ESO' };
  let _skyPicsP = null;
  function _skyPicturesLib() {
    if (global.GeosonifySkyPictures) return Promise.resolve(global.GeosonifySkyPictures);
    if (_skyPicsP) return _skyPicsP;
    _skyPicsP = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = SKY_PICS_SRC;
      sc.onload = () => global.GeosonifySkyPictures ? resolve(global.GeosonifySkyPictures) : reject(new Error('not loaded'));
      sc.onerror = () => { _skyPicsP = null; reject(new Error('could not load')); };
      document.head.appendChild(sc);
    });
    return _skyPicsP;
  }
  function _skySize(deg) {
    if (deg >= 1) return deg.toFixed(deg >= 10 ? 0 : 1) + '\u00b0';
    const m = deg * 60;
    if (m >= 1) return m.toFixed(m >= 10 ? 0 : 1) + '\u2032';
    return Math.round(m * 60) + '\u2033';
  }
  function _skyPicItem(p, i, layerYear, canShow) {
    const newer = layerYear && p.year && p.year > layerYear;
    const credit = p.credit.length > 90 ? p.credit.slice(0, 88) + '\u2026' : p.credit;
    return '<li class="sky-pic">' +
      (p.thumb ? '<img src="' + _esc(p.thumb) + '" alt="" loading="lazy" onerror="this.remove()"' +
                 (canShow ? ' data-skyshow="' + i + '" style="cursor:pointer;" title="Show this picture on the sky"' : '') + '>' : '') +
      '<div class="sky-pic-body">' +
        (p.page ? '<a href="' + _esc(p.page) + '" target="_blank" rel="noopener">' + _esc(p.name || 'Untitled') + '</a>'
                : '<strong>' + _esc(p.name || 'Untitled') + '</strong>') +
        '<span class="sky-pic-meta" title="' + _esc(p.credit) + '">' + _esc(credit) +
          (p.year ? ' \u00b7 <span title="Year from the picture\u2019s ID">' + p.year + '</span>' : '') +
          ' \u00b7 up to ' + _skySize(p.sizeDeg) +
          (newer ? '<span class="sky-pic-tag" title="Released after the layer was built">newer than the layer</span>' : '') +
        '</span>' +
      '</div>' +
      (canShow
        ? '<button type="button" data-skyshow="' + i + '" title="Draw this picture by itself on the sky">Show</button>'
        : '<button type="button" data-skypic="' + i + '" title="Centre the view on this picture (its observatory has no layer here)">Centre</button>') +
    '</li>';
  }
  // The sky view's own "Pictures here" button: open the Map imagery card on
  // the home tab and fill the list there.
  if (global.addEventListener) global.addEventListener('geosonify:skypictures', () => {
    try { if (typeof global.switchToTab === 'function') global.switchToTab('home'); } catch (e) {}
    const mount = document.getElementById(IMAGERY_MOUNT_ID);
    const card = mount && mount.closest ? mount.closest('.collapsible-card') : null;
    if (card) card.classList.remove('is-collapsed');
    _syncSkyRow();
    _showSkyPictures();
    const pics = document.getElementById('basemapSkyPics');
    if (pics && pics.scrollIntoView) setTimeout(() => pics.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  });

  function _showSkyPictures() {
    const V = _skyView();
    const out = document.getElementById('basemapSkyPicsOut');
    const btn = document.getElementById('basemapSkyPicsBtn');
    if (!V || !out) return;
    out.textContent = 'Looking up the pictures here\u2026';
    _skyPicturesLib().then(P => P.load().then(cat => {
      const c = V.getCentre(), fov = V.getFovDeg() || 1;
      const list = P.here(cat, c[0], c[1], fov, 40);
      const st = V.getImagery() || {};
      const shown = (st.sources || []).filter(s => s.showing && SKY_LAYER_FROM[s.key])[0] || null;
      const mine = shown ? list.filter(p => p.family === shown.key) : [];
      const others = shown ? list.filter(p => p.family !== shown.key) : list;
      const render = layerDate => {
        const layerYear = layerDate ? +layerDate.slice(0, 4) : 0;
        let h = '';
        if (shown) {
          h += '<p>The ' + _esc(shown.label) + ' picture layer is built by CDS (Strasbourg) from ' +
               SKY_LAYER_FROM[shown.key] + '\u2019s press pictures, averaged where they overlap' +
               (layerDate ? ', and was last built on ' + _esc(layerDate) : '') +
               '. It cannot switch single pictures on or off, but <b>Show</b> draws one picture by itself. ' +
               (mine.length ? 'Its pictures at this spot are most likely these:' : 'None of its pictures in this list is at this spot.') + '</p>';
          if (mine.length) h += '<ul class="sky-pic-list">' + mine.map(p => _skyPicItem(p, list.indexOf(p), layerYear, !!P.pictureRef(p.page))).join('') + '</ul>';
          if (others.length) h += '<h4>Other pictures of this spot</h4><p>Not in this layer. <b>Show</b> draws one by itself where its observatory allows it; otherwise open it on its page.</p>';
        } else {
          h += '<p>' + (list.length ? 'Press pictures of this spot. <b>Show</b> draws one by itself on the sky (ESA/Hubble, ESA/Webb and ESO pictures); the others open on their pages:'
                                     : 'No press picture in the list is at this spot. Zoom in on an object and try again.') + '</p>';
        }
        if (others.length) h += '<ul class="sky-pic-list">' + others.map(p => _skyPicItem(p, list.indexOf(p), 0, !!P.pictureRef(p.page))).join('') + '</ul>';
        h += '<p style="font-size:11px;">From the AAS WorldWide Telescope catalogue (MIT licence; ' +
             cat.p.length.toLocaleString() + ' pictures). Sizes and footprints are approximate, and a layer may hold pictures this list lacks. The list is for the view when you tapped.</p>';
        out.innerHTML = h;
        out.querySelectorAll('button[data-skypic]').forEach(b => b.addEventListener('click', () => {
          const p = list[+b.getAttribute('data-skypic')];
          if (p && V.goTo) V.goTo(p.ra, p.dec, { fovDeg: Math.max(p.sizeDeg * 1.1, 0.002) });
        }));
        out.querySelectorAll('[data-skyshow]').forEach(b => b.addEventListener('click', () => {
          const p = list[+b.getAttribute('data-skyshow')];
          const ref = p && P.pictureRef(p.page);
          if (!ref || !V.setPicture) return;
          V.setPicture(ref, p);
          const hostEl = V.getHost && V.getHost();
          if (hostEl && hostEl.scrollIntoView) hostEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }));
        if (btn) btn.textContent = '\u21bb Pictures here';
      };
      render(null);
      if (shown) P.layerDate(shown.key).then(d => { if (d) render(d); });
    })).catch(e => { out.textContent = 'The picture list could not be loaded (' + (e && e.message || e) + ').'; });
  }

  function _syncSkyRow() {
    const row = document.getElementById('basemapSkyRow');
    const sel = document.getElementById('basemapSkySelect');
    const about = document.getElementById('basemapSkyAbout');
    if (!row || !sel) return;
    _hookSkyView();
    const V = _skyView();
    const show = !!V && skyIsOpen();
    row.style.display = show ? 'flex' : 'none';
    const pics = document.getElementById('basemapSkyPics');
    if (pics) {
      pics.style.display = show ? '' : 'none';
      if (!show) {
        const o = document.getElementById('basemapSkyPicsOut'), b = document.getElementById('basemapSkyPicsBtn');
        if (o) o.innerHTML = '';
        if (b) b.textContent = '\ud83d\uddbc Pictures here';
      }
    }
    if (!show) { if (about) about.textContent = ''; return; }
    const st = V.getImagery();
    // Before the photographic renderer is attached there is nothing to list
    // but the choice itself.
    const src = (st.sources && st.sources.length) ? st.sources : [];
    const cov = st.coverage || '';
    const top = st.mode === 'best' ? src.filter(s => s.showing && s.key !== 'dss')[0] || src.filter(s => s.showing)[0] : null;
    const note = s => {
      if (s.showing) return '';
      if (s.loading) return ' (loading\u2026)';
      if (s.status === 'unavailable') return ' (unavailable)';
      if (s.status === 'not-here') return ' (not here)';
      if (s.status === 'unknown') {
        if (cov === 'pending') return ' (checking\u2026)';
        if (cov === 'wide') return ' (zoom in to check)';
        if (cov === 'failed' || cov === 'off') return ' (not checked)';
      }
      return '';
    };
    const opts = [{ value: 'best', label: 'Best' + (top ? ' \u00b7 ' + top.label : ''), disabled: false }]
      .concat(src.map(s => ({
        value: s.key,
        label: s.label + note(s),
        disabled: s.status === 'unavailable' && st.mode !== s.key
      })));
    if (!src.length && st.mode !== 'best') opts.push({ value: st.mode, label: st.mode, disabled: false });
    const same = sel.options.length === opts.length && opts.every((o, i) => sel.options[i].value === o.value);
    if (same) {
      opts.forEach((o, i) => {
        if (sel.options[i].textContent !== o.label) sel.options[i].textContent = o.label;
        sel.options[i].disabled = o.disabled;
      });
    } else if (document.activeElement !== sel) {
      sel.innerHTML = opts.map(o => '<option value="' + _esc(o.value) + '"' + (o.disabled ? ' disabled' : '') + '>' + _esc(o.label) + '</option>').join('');
    }
    if (document.activeElement !== sel) sel.value = st.mode || 'best';
    if (about) {
      const chosen = st.mode === 'best' ? top : src.filter(s => s.key === st.mode)[0];
      let text = chosen ? chosen.about + '.' : '';
      // Say why a chosen source is not on screen, rather than fail silently.
      if (chosen && st.mode !== 'best' && !chosen.showing) {
        if (chosen.loading) text += ' Loading\u2026';
        else if (chosen.status === 'unavailable') text += ' Not available right now' + (chosen.why ? ': ' + chosen.why : '') + '.';
        else if (chosen.status === 'not-here') text += ' It has no picture in this view, so DSS2 is shown.';
      }
      const down = src.filter(s => s.status === 'unavailable' && /not answering/.test(s.why || ''))[0];
      if (st.mode === 'best' && down) text += (text ? ' ' : '') + 'Webb, Hubble, ESO and Pan-STARRS1 are hosted by CDS in Strasbourg, which is not answering at the moment, so DSS2 is shown from a mirror. They will be tried again in a few minutes.';
      else if (st.mode === 'best' && cov === 'failed') text += (text ? ' ' : '') + 'The coverage lookup at CDS did not answer, so the space-telescope pictures cannot be offered automatically; choose one from the list to try it.';
      about.textContent = text;
    }
  }

  // ── Aerial by date (Esri World Imagery Wayback) ────────────────────────────
  //
  // A row under the chips, shown while Aerial is the imagery: "Latest" or a
  // published release date. The list loads the first time it is needed.
  function _wireWayback(scope) {
    const row = scope.querySelector('#basemapWaybackRow');
    const sel = scope.querySelector('#basemapWaybackSelect');
    if (!row || !sel) return;
    const setWarn = _warner(scope.querySelector('#basemapWarn'));
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (v === '__all') { _wbShowAll = true; _wbKey = null; _syncWaybackRow(); return; }
      if (/^c:\d+$/.test(v)) {
        const e = _wbCatItems[v];
        if (!e) return;
        setWarn('Loading ' + e.l + ' · ' + e.r + '…');
        _choose(e.u, setWarn, {}, () => setWarn(''));
        return;
      }
      const source = v ? 'aerial@' + v : 'aerial';
      setWarn(v ? 'Loading Aerial imagery from ' + v + '…' : '');
      _choose(source, setWarn, {}, () => setWarn(''));
    });
  }

  /*
    The date list offers the releases in which the imagery at the MAP'S CENTRE
    actually changed (GeosonifyWayback.localChanges: one small request per real
    change), each labelled with when its photographs were taken there, where
    Esri says ("2019-06-26 · photos 2015-03"). It is rebuilt when the map
    settles, only while the row is showing, and cached per tile. "Every
    release…" switches to the full list. If the change service can't be
    reached, the full list is shown, as before.
  */
  /*
    v1.8: the list also holds the CURATED LOCAL LAYERS covering the map's centre
    (GeosonifyImageryCatalogue.near: a test against boxes baked into the
    catalogue, no network), interleaved with Esri's editions by when the
    photographs were taken: an Esri edition by its capture date where known
    (else its published date), a local layer by its year. Two tidy-ups: the
    edition whose picture is the current one is not listed again under Latest,
    and consecutive editions with the same capture date are one (the earliest
    kept: when that photography first appeared). Layers whose coverage could
    not be checked pixel by pixel ("loaded") are offered only if their boxes are
    small, so a national box does not put a rail-corridor layer everywhere.
  */
  let _wbShowAll = false, _wbKey = null, _wbSeq = 0, _wbTimer = null, _wbMapHooked = false;
  let _wbCatItems = {};
  const WB_LOADED_MAX_AREA = 0.5;           // deg² of boxes, for layers whose footprint is unverified

  function _wbCentre() {
    try {
      const m = (typeof MapManager !== 'undefined' && MapManager.getMap) ? MapManager.getMap() : null;
      if (!m) return null;
      const c = m.getCenter();
      return { lat: c.lat, lon: ((c.lng + 180) % 360 + 360) % 360 - 180, zoom: m.getZoom(), map: m };
    } catch (e) { return null; }
  }
  function _esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // Local layers to offer at (lat, lon), plus the one showing (even if the
  // map has moved off it).
  function _wbLocal(c, activeEntry) {
    const C = global.GeosonifyImageryCatalogue;
    if (!C || !C.isLoaded()) return activeEntry ? [activeEntry] : [];
    const area = e => (e.b || []).reduce((t, b) => t + Math.abs((b[2] - b[0]) * (b[3] - b[1])), 0);
    const list = C.near(c.lat, c.lon).filter(e => !_isReliefEntry(e) && !_isMapEntry(e) && (e.s !== 'loaded' || area(e) <= WB_LOADED_MAX_AREA));
    if (activeEntry && !_isReliefEntry(activeEntry) && !_isMapEntry(activeEntry) && !list.includes(activeEntry)) list.push(activeEntry);
    return list;
  }

  // Build the <select>. esri: [{date, label, photo}] newest first; local:
  // catalogue entries. wantValue: the value to keep selected.
  // note.final: every capture date has arrived. Until then the order and the
  // merging stay as first drawn (by published date), and only the labels
  // change, so the list does not reshuffle under someone scrolling it.
  function _wbRender(sel, esri, local, note, wantValue, c) {
    // Esri tidy-ups.
    let ed = esri.slice();
    if (ed.length && (!note.latestPhoto || !ed[0].photo || ed[0].photo === note.latestPhoto)) ed = ed.slice(1);   // = Latest
    if (note.final) ed = ed.filter((e, i) => !(e.photo && ed[i + 1] && ed[i + 1].photo === e.photo));         // keep the earliest of a run
    const rows = ed.map(e => ({ key: ((note.final && e.photo) || e.date).slice(0, 7), value: e.date, label: e.label }));
    _wbCatItems = {};
    local.forEach(e => {
      const v = 'c:' + e.i;
      _wbCatItems[v] = e;
      const out = c && !global.GeosonifyImageryCatalogue.covers(e, c.lat, c.lon);
      const zoomIn = c && e.zr && e.zr[0] != null && c.zoom < e.zr[0];
      rows.push({ key: e.year ? String(e.year) + '-07' : '9999', value: v,
        label: e.l + ' · ' + e.r + (out ? ' (not here)' : zoomIn ? ' (zoom in)' : '') });
    });
    rows.sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
    // v1.23: say there is more, before anyone opens the list.
    const more = rows.length ? ' (+' + rows.length + ' earlier)' : '';
    const opts = [{ value: '', label: (note.latest || 'Latest') + more }].concat(rows.map(r => ({ value: r.value, label: r.label })));
    if (wantValue && !rows.some(r => r.value === wantValue) && !/^c:/.test(wantValue)) {
      const current = esri.length && esri[0].date === wantValue;
      opts.splice(1, 0, { value: wantValue, label: wantValue + (current ? ' (the current picture)' : ' (no change here)') });
    }
    if (!_wbShowAll) opts.push({ value: '__all', label: 'Every release…' });
    _wbApply(sel, opts, wantValue);
  }

  /*
    Put the options into the list without moving it under the reader (v1.10).
    Same options in the same order: only labels change, in place. Different
    options while the list is open (being scrolled): held back and put in when
    it closes. Otherwise rebuilt.
  */
  let _wbPending = null, _wbBlurHooked = false;
  function _wbApply(sel, opts, want) {
    const open = document.activeElement === sel;
    const same = sel.options.length === opts.length && opts.every((o, i) => sel.options[i].value === o.value);
    if (same) {
      opts.forEach((o, i) => { if (sel.options[i].textContent !== o.label) sel.options[i].textContent = o.label; });
      if (!open) sel.value = want || '';
      _wbPending = null;
      return;
    }
    if (open) {
      _wbPending = { opts, want };
      if (!_wbBlurHooked) {
        _wbBlurHooked = true;
        const flush = () => { const p = _wbPending; _wbPending = null; if (p) _wbApply(sel, p.opts, sel.value && sel.value !== '__all' ? sel.value : p.want); };
        sel.addEventListener('blur', () => setTimeout(flush, 0));
      }
      return;
    }
    sel.innerHTML = opts.map(o => '<option value="' + _esc(o.value) + '">' + _esc(o.label) + '</option>').join('');
    sel.value = want || '';
    _wbPending = null;
  }

  function _fillWayback(sel, wantValue, activeEntry) {
    const W = global.GeosonifyWayback, C = global.GeosonifyImageryCatalogue;
    const lab = document.getElementById('basemapWaybackLabel');
    if (!W || !sel) return;
    const c = _wbCentre();
    if (c && !_wbMapHooked) {
      _wbMapHooked = true;
      c.map.on('moveend', () => {
        const row = document.getElementById('basemapWaybackRow');
        if (!row || row.style.display === 'none' || _wbShowAll) return;
        clearTimeout(_wbTimer);
        _wbTimer = setTimeout(_syncWaybackRow, 600);
      });
    }
    // The catalogue loads the first time the list is shown; draw again then.
    if (_catNeeds(C, c)) C.load(c).then(() => { _wbKey = null; _syncWaybackRow(); }, () => {});
    const all = () => {
      if (lab) lab.textContent = 'Aerial as published';
      const local = c ? _wbLocal(c, activeEntry) : (activeEntry ? [activeEntry] : []);
      const esri = W.list().map(r => ({ date: r.date, label: r.date }));
      _wbRender(sel, [{ date: '' }].concat(esri), local, {}, wantValue, c);   // full list: nothing is "Latest" twice
    };
    if (_wbShowAll || !c) { all(); return; }
    const tz = Math.max(10, Math.min(19, Math.round(c.zoom))), t = W._tileOf(c.lat, c.lon, tz);
    const key = t.z + '/' + t.y + '/' + t.x + '/' + (wantValue || '') + '/' + (C && C.isLoaded() ? 1 : 0) + (C && C.linzState ? C.linzState() : '');
    if (key === _wbKey) { sel.value = wantValue || ''; return; }
    _wbKey = key;
    const seq = ++_wbSeq;
    const local = _wbLocal(c, activeEntry);
    if (lab) lab.textContent = 'Aerial: finding changes here…';
    W.localChanges(c.lat, c.lon, c.zoom).then(list => {
      if (seq !== _wbSeq) return;
      if (lab) lab.textContent = 'Aerial, changes here';
      const items = list.map(r => ({ date: r.date, label: r.date, release: r.release, photo: '' }));
      const note = {};
      const draw = () => _wbRender(sel, items, local, note, sel.value && sel.value !== '__all' ? sel.value : wantValue, c);
      draw();
      if (!W.hasCaptureDates()) return;
      const latest = W.list()[0];
      const jobs = (latest ? [{ release: latest.release, latest: true }] : []).concat(items);
      let i = 0, done = 0;
      const next = () => {
        if (seq !== _wbSeq || i >= jobs.length) return;
        const j = jobs[i++];
        W.captureInfo(j.release, c.lat, c.lon, c.zoom).then(info => {
          if (seq !== _wbSeq) return;
          if (info && info.date) {
            const photos = 'photos ' + info.date.slice(0, 7);
            if (j.latest) { note.latest = 'Latest · ' + photos; note.latestPhoto = info.date.slice(0, 7); }
            else { j.label = j.date + ' · ' + photos; j.photo = info.date.slice(0, 7); }
          }
          if (++done === jobs.length) note.final = true;           // all in: order by photo date, merge
          draw();
          next();
        });
      };
      if (!jobs.length) { note.final = true; draw(); }
      next(); next();
    }).catch(() => {
      if (seq !== _wbSeq) return;
      all();                                             // change service unreachable: every release
    });
  }

  // ── v1.23: the Aerial dates here, found ahead and counted on the chip ──────
  // Started with the page as well as from the chips, whichever comes first.
  try {
    if (document.readyState === 'complete') setTimeout(() => _hookPreload(), 500);
    else global.addEventListener('load', () => setTimeout(() => _hookPreload(), 500));
  } catch (e) {}
  let _preTimer = null, _preKey = null, _preHooked = false;
  function _preloadAllowed() {
    try { if (localStorage.getItem('gsNoPreload') === '1') return false; } catch (e) {}
    try { if (global.GeosonifyPrivacy && global.GeosonifyPrivacy.lookupsOff()) return false; } catch (e) {}
    return !skyIsOpen() && !skyModeOn() && !!global.GeosonifyWayback;
  }
  const CHIP_WHAT = { aerial: 'pictures', osm: 'maps', topo: 'maps' };
  function _setChipCount(kind, n) {
    const chip = document.querySelector('#basemapPresets .basemap-chip[data-basemap="' + kind + '"]');
    if (!chip) return;
    let b = chip.querySelector('.chip-count');
    // n is the TOTAL to choose from; shown only when there is a choice.
    if (!(n >= 2)) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'chip-count'; chip.appendChild(b); }
    b.textContent = String(n);
    b.setAttribute('aria-label', n + ' ' + CHIP_WHAT[kind] + ' here');
  }
  function _setAerialCount(n) { _setChipCount('aerial', n); }
  // Standard's old maps and Topographic's seabed layers covering the centre.
  function _catalogueCounts(c) {
    const C = global.GeosonifyImageryCatalogue;
    if (!C || !C.isLoaded() || !c) return;
    const here = C.near(c.lat, c.lon).filter(e => C.covers(e, c.lat, c.lon));
    const area = e => (e.b || []).reduce((t, b) => t + Math.abs((b[2] - b[0]) * (b[3] - b[1])), 0);
    _setChipCount('osm', 1 + here.filter(e => _isMapEntry(e) && (e.s !== 'loaded' || area(e) <= WB_LOADED_MAX_AREA)).length);
    _setChipCount('topo', 1 + here.filter(_isReliefEntry).length);
  }
  function _preloadAerial() {
    const c = _wbCentre(), W = global.GeosonifyWayback, C = global.GeosonifyImageryCatalogue;
    // The catalogue is the site's own file: Standard and Topographic always count.
    if (c && C && !skyIsOpen() && !skyModeOn()) {
      if (!_catNeeds(C, c)) _catalogueCounts(c);
      else C.load(c).then(() => {
        _catalogueCounts(_wbCentre());
        _preKey = null; _preloadAerial();               // v1.26: count the LINZ layers too
      }, () => {});
    }
    if (!c || !_preloadAllowed() || c.zoom < 10) {
      // Esri may not be asked here: Aerial counts its local layers only.
      let local = [];
      try { local = (c && C && C.isLoaded() && !skyIsOpen()) ? _wbLocal(c, null) : []; } catch (e) {}
      _preKey = null;
      _setAerialCount(1 + local.length);                 // today's photograph + local layers
      return;
    }
    const t = W._tileOf(c.lat, c.lon, Math.max(10, Math.min(19, Math.round(c.zoom))));
    const key = t.z + '/' + t.y + '/' + t.x;
    if (key === _preKey) return;
    _preKey = key;
    const cat = _catNeeds(C, c) ? C.load(c).catch(() => {}) : Promise.resolve();
    Promise.all([cat, W.localChanges(c.lat, c.lon, c.zoom).catch(() => [])]).then(([, list]) => {
      if (key !== _preKey) return;
      let local = [];
      try { local = (C && C.isLoaded()) ? _wbLocal(c, null) : []; } catch (e) {}
      // Distinct earlier pictures: Esri's local changes (less the current one)
      // and the local and historical layers that cover this place.
      const esri = Math.max(0, (list || []).length - 1);
      _setAerialCount(1 + esri + local.length);          // today's photograph + every earlier one
    });
  }
  let _preWait = null;
  function _hookPreload() {
    const c = _wbCentre();
    if (_preHooked) return;
    if (!c) {                                            // the map is not up yet: try again shortly
      if (!_preWait) _preWait = setTimeout(() => { _preWait = null; _hookPreload(); }, 1000);
      return;
    }
    _preHooked = true;
    const go = () => { clearTimeout(_preTimer); _preTimer = setTimeout(_preloadAerial, 1500); };
    c.map.on('moveend', go);
    go();
  }

  function _syncWaybackRow() {
    const row = document.getElementById('basemapWaybackRow');
    const sel = document.getElementById('basemapWaybackSelect');
    if (!row || !sel) return;
    const active = global.__GEOSONIFY_BASEMAP_ACTIVE;
    const k = _kindOf(active);
    const show = _isAerialFamily(active) && !skyIsOpen() && !skyModeOn() && !!global.GeosonifyWayback;
    row.style.display = show ? 'flex' : 'none';
    if (!show) { _wbKey = null; return; }
    let want = '', entry = null;
    if (k === 'wayback') {
      const r = global.GeosonifyWayback.resolve(String(active).slice(7));
      want = r ? r.date : '';
    } else if (k === 'custom') {
      entry = _catEntry(active);
      if (entry) want = 'c:' + entry.i;
    }
    _fillWayback(sel, want, entry);
  }

  // ── Lists under a chip (v1.19 Topographic, v1.21 Standard) ────────────────
  // cfg: row/select ids, base (the chip's own source), baseLabel, isEntry
  // (which catalogue entries belong), isFamily, and a loaded-area filter.
  function _listRow(cfg) {
    let items = {}, hooked = false, timer = null;
    function wire(scope) {
      const sel = scope.querySelector('#' + cfg.selId);
      if (!sel) return;
      const setWarn = _warner(scope.querySelector('#basemapWarn'));
      sel.addEventListener('change', () => {
        const e = items[sel.value];
        if (!e) { setWarn(''); _choose(cfg.base, setWarn, {}, () => setWarn('')); return; }
        setWarn('Loading ' + e.l + '…');
        _choose(e.u, setWarn, {}, () => setWarn(''));
      });
    }
    function sync() {
      const row = document.getElementById(cfg.rowId);
      const sel = document.getElementById(cfg.selId);
      if (!row || !sel) return;
      const active = global.__GEOSONIFY_BASEMAP_ACTIVE;
      const C = global.GeosonifyImageryCatalogue, c = _wbCentre();
      let list = (C && C.isLoaded() && c) ? C.near(c.lat, c.lon).filter(cfg.isEntry) : [];
      if (cfg.areaLimit) list = list.filter(cfg.areaLimit);
      const activeEntry = _catEntry(active);
      if (cfg.isEntry(activeEntry) && !list.includes(activeEntry)) list.push(activeEntry);
      // Standard's row only appears when there is an old map to offer.
      const show = cfg.isFamily(active) && !skyIsOpen() && !skyModeOn() && (cfg.always || list.length > 0);
      row.style.display = show ? 'flex' : 'none';
      if (c && !hooked) {
        hooked = true;
        c.map.on('moveend', () => {
          if (!cfg.isFamily(global.__GEOSONIFY_BASEMAP_ACTIVE)) return;
          clearTimeout(timer);
          timer = setTimeout(sync, 400);
        });
      }
      if (_catNeeds(C, c) && cfg.isFamily(active)) { C.load(c).then(() => sync(), () => {}); }
      if (!show) return;
      items = {};
      const opts = [{ value: '', label: cfg.baseLabel }].concat(list.map(e => {
        const v = 'c:' + e.i;
        items[v] = e;
        const out = c && !C.covers(e, c.lat, c.lon);
        const zoomIn = c && e.zr && e.zr[0] != null && c.zoom < e.zr[0];
        return { value: v, label: e.l + ' · ' + e.r + (out ? ' (not here)' : zoomIn ? ' (zoom in)' : '') };
      }));
      const want = cfg.isEntry(activeEntry) ? 'c:' + activeEntry.i : '';
      if (document.activeElement === sel) return;           // don't rebuild under a finger
      sel.innerHTML = opts.map(o => '<option value="' + _esc(o.value) + '">' + _esc(o.label) + '</option>').join('');
      sel.value = want;
    }
    return { wire: wire, sync: sync };
  }
  function _topoToRestore() {
    const s = _lastTopo;
    if (!s) return 'topo';
    const C = global.GeosonifyImageryCatalogue, c = _wbCentre(), e = _catEntry(s);
    if (!e || !C || !C.covers || !c) return 'topo';
    return C.covers(e, c.lat, c.lon) ? s : 'topo';
  }
  const _topoRow = _listRow({ rowId: 'basemapTopoRow', selId: 'basemapTopoSelect', base: 'topo', baseLabel: 'World Topographic Map',
    isEntry: _isReliefEntry, isFamily: _isTopoFamily, always: true });
  const _mapRow = _listRow({ rowId: 'basemapMapRow', selId: 'basemapMapSelect', base: 'osm', baseLabel: 'OpenStreetMap',
    isEntry: _isMapEntry, isFamily: _isStdFamily,
    areaLimit: e => e.s !== 'loaded' || (Math.abs(e.b[0][2] - e.b[0][0]) * Math.abs(e.b[0][3] - e.b[0][1])) <= WB_LOADED_MAX_AREA });
  function _wireTopoRow(scope) { _topoRow.wire(scope); }
  function _syncTopoRow() { _topoRow.sync(); }
  function _wireMapRow(scope) { _mapRow.wire(scope); }
  function _syncMapRow() { _mapRow.sync(); }

  // ── The paste-your-own card in the FAQ pane ────────────────────────────────
  function wirePaste(scope) {
    const input = scope.querySelector('#basemapPasteInput');
    const applyBtn = scope.querySelector('#basemapApplyBtn');
    const forgetBtn = scope.querySelector('#basemapForgetBtn');
    if (!input || !applyBtn) return;
    const warn = scope.querySelector('#basemapPasteWarn');
    const setWarn = _warner(warn);
    const ui = { warn };

    const applyPasted = () => {
      const source = input.value.trim();
      if (!source) { setWarn('Paste an imagery URL first.'); return; }
      if (_kindOf(source) !== 'custom') { setWarn('That is one of the built-in choices: use its button on the main screen.'); return; }
      setWarn('Checking this imagery…');
      _choose(source, setWarn, ui, (r) => {
        _saveCustom(source, r && r.label);
        _linkCustom = null;          // your own paste is the Custom choice now
        const host = _hostOf(source);
        setWarn(_basemapHasSecret(source)
          ? 'Heads up: this URL contains a key or token. Links you share include it, so anyone you send one to can see it.'
          : ((r && r.note) || 'Applied. The map now shows this imagery.') +
            ' It stays available as Custom on the Map imagery card' +
            (host ? ', and links you share now show it too (from ' + host + ').' : '.'));
      });
    };
    applyBtn.addEventListener('click', applyPasted);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') applyPasted(); });
    if (forgetBtn) {
      forgetBtn.addEventListener('click', () => {
        const mine = _loadCustom();
        _forgetCustom();
        if (mine && _linkCustom && _linkCustom.url === mine.url) _linkCustom = null;
        if (mine && global.__GEOSONIFY_BASEMAP_ACTIVE === mine.url) {
          _choose('osm', setWarn, ui);
        }
        input.value = '';
        setWarn('Forgotten. Custom is gone from the Map imagery card.');
        _resyncChips();
      });
    }
    _syncPasteCard();
  }

  // The paste box shows the remembered source, and Forget only while there is one.
  function _syncPasteCard() {
    const input = document.getElementById('basemapPasteInput');
    const forgetBtn = document.getElementById('basemapForgetBtn');
    const mine = _loadCustom();
    if (forgetBtn) forgetBtn.style.display = mine ? '' : 'none';
    if (input && mine && !input.value && document.activeElement !== input) input.value = mine.url;
  }

  /*
    Keep the chips honest when the sky is opened or closed from somewhere else:
    the sky view's own close button, Escape, or a ?frame=icrs link. Every one of
    those goes through setFrame(), so watching the frame catches them all.
    Subscribed once for the page; finds the chips by id each time because the
    FAQ re-renders.
  */
  let _frameWatch = false;
  function watchFrame() {
    if (_frameWatch) return;
    try {
      if (global.AppState && global.AppState.subscribe) {
        global.AppState.subscribe('frame', _resyncChips);
        // Sky mode can stay on while the Earth face is showing.
        global.addEventListener('geosonify:skymode', _resyncChips);
        _frameWatch = true;
      }
    } catch (e) {}
  }

  // Record the active basemap in memory (null = back to default) and tell the
  // page: every share link and the address bar carry it as ?basemap= (built in
  // index.html from __GEOSONIFY_BASEMAP_ACTIVE), so they are rebuilt on each
  // change. (Sky is never recorded here: it is a frame, carried as ?frame=.)
  let _shownInstead = null;      // D12: the imagery drawn while a link's couldn't load
  function _writeBasemapParam(source) {
    const v = source || null;
    global.__GEOSONIFY_BASEMAP_NOT_SHOWN = null;     // D12: a choice made here replaces the link's
    const changed = global.__GEOSONIFY_BASEMAP_ACTIVE !== v;
    global.__GEOSONIFY_BASEMAP_ACTIVE = v;
    if (changed) {
      try { global.dispatchEvent(new CustomEvent('geosonify:basemap', { detail: { source: v } })); } catch (e) {}
    }
    if (_catEntry(v)) _hookLeaveCheck();
    _resyncChips();
  }

  /*
    Leaving a local layer's coverage (v1.9). When the map settles somewhere
    that a curated local layer doesn't cover at all (no part of the view
    touches its coverage — e.g. Track jumps from Cockburn to Christchurch),
    the imagery goes back to plain Aerial (Latest) rather than leaving a blank
    map, and says so. Only curated layers, whose coverage is known; a pasted
    source or a dated Aerial is never switched.
  */
  let _leaveHooked = false, _leaveTimer = null, _leaveNotBefore = 0;
  // A link applies its imagery while the map is still travelling to the shape
  // (and the display viewer re-fits), so give it a moment before judging.
  const LEAVE_SETTLE_MS = 3000;
  function _viewTouches(entry, m) {
    const b = m.getBounds(), c = m.getCenter();
    const shift = 360 * Math.round(c.lng / 360);                 // the world copy the view is on
    const s = b.getSouth(), n = b.getNorth(), w = b.getWest() - shift, e = b.getEast() - shift;
    return (entry.b || []).some(x => x[0] <= n && x[2] >= s && x[1] <= e && x[3] >= w);
  }
  function _leaveCheck() {
    const wait = _leaveNotBefore - Date.now();
    if (wait > 0) { clearTimeout(_leaveTimer); _leaveTimer = setTimeout(_leaveCheck, wait + 50); return; }
    const active = global.__GEOSONIFY_BASEMAP_ACTIVE;
    const entry = _catEntry(active);
    if (!entry || skyIsOpen()) return;
    const m = (typeof MapManager !== 'undefined' && MapManager.getMap) ? MapManager.getMap() : null;
    if (!m || _viewTouches(entry, m)) return;
    const warnEl = document.getElementById('basemapWarn');
    const setWarn = _warner(warnEl);
    const relief = _isReliefEntry(entry), oldMap = _isMapEntry(entry);
    _choose(relief ? 'topo' : (oldMap ? 'osm' : 'aerial'), setWarn, { warn: warnEl }, () => {
      const msg = relief ? 'Outside the ' + entry.l + ' (' + entry.r + ') — back to Topographic.'
                : oldMap ? 'Outside the ' + entry.l + ' (' + entry.r + ') — back to Standard.'
                         : 'Outside the ' + entry.l + ' ' + entry.r + ' imagery — back to Aerial.';
      if (typeof global.showToast === 'function') { try { global.showToast(msg); } catch (e) { setWarn(msg); } }
      else setWarn(msg);
    });
  }
  function _hookLeaveCheck() {
    if (_leaveHooked) return;
    const m = (typeof MapManager !== 'undefined' && MapManager.getMap) ? MapManager.getMap() : null;
    if (!m) return;
    _leaveHooked = true;
    m.on('moveend', () => { clearTimeout(_leaveTimer); _leaveTimer = setTimeout(_leaveCheck, 400); });
  }

  /**
   * Apply a basemap from the URL. ?basemap= is honoured on EVERY link (it
   * used to be display links only): the sender's imagery is part of what they
   * are showing. Call after MapManager.init, and again after an ?enc= link is
   * decrypted (its imagery is inside the blob).
   * Returns the source applied, or null.
   */
  function applyFromURL() {
    _leaveNotBefore = Date.now() + LEAVE_SETTLE_MS;
    let params;
    try {
      // The decrypted query while an encrypted link is open (B9), else the address bar.
      params = new URLSearchParams(typeof global.geosonifyAppQuery === 'function' ? global.geosonifyAppQuery() : window.location.search);
    } catch (e) { return null; }
    _applyCompareFromURL(params);
    const source = params.get('basemap');
    if (!source) return null;
    if (typeof MapManager === 'undefined' || !MapManager.setBasemap) return null;
    const kind = _kindOf(source);
    /*
      D12 (20 Dec 2026, B25): imagery a link asked for that doesn't load here
      (a server down, a blocked network) stays the link's choice. The map
      falls back to show something, but the address bar and every link made
      from this page keep basemap= (and the address keeps zoom=), so a
      temporary failure is never passed on to the next person. The page says
      so. Choosing imagery by hand replaces it as usual (_writeBasemapParam).
    */
    const keepForLinks = (msg, fallback) => {
      global.__GEOSONIFY_BASEMAP_ACTIVE = source;      // links still carry it; no address rewrite
      global.__GEOSONIFY_BASEMAP_NOT_SHOWN = source;
      _shownInstead = fallback && fallback !== 'osm' ? fallback : null;   // what the chips show
      _resyncChips();
      const what = _hostOf(source) ? 'The map imagery in this link (from ' + _hostOf(source) + ')' : 'The map imagery in this link';
      try {
        if (typeof global.showToast === 'function') {
          const instead = fallback === 'aerial' ? ', so this is Aerial' : fallback ? ', so this is the standard map' : '';
          global.showToast(what + ' didn\u2019t load here' + instead + (!fallback && msg ? ' (' + String(msg).replace(/[.\s]+$/, '') + ')' : '') +
            '. Links made here still carry it, for anyone it loads for.', 'error');
        }
      } catch (e) {}
    };
    const res = MapManager.setBasemap(source, {
      onError: (msg, fallback) => { keepForLinks(msg, fallback); }
    });
    const shown = (r) => {
      if (kind === 'custom') {
        _linkCustom = { url: source, label: (r && r.label) || '' };
        // Is it one of the curated layers? Then it is Aerial (chip, date list).
        const C = global.GeosonifyImageryCatalogue;
        if (_catNeeds(C, source)) C.load(source).then(() => { if (_catEntry(source)) _hookLeaveCheck(); _resyncChips(); }, () => {});
        const host = _hostOf(source);
        if (host && typeof global.showToast === 'function') {
          try { global.showToast('Showing map imagery from ' + host); } catch (e) {}
        }
      }
      _writeBasemapParam(kind === 'osm' ? null : source);
    };
    if (!res || res.ok === false) {
      try { console.warn('[geosonify] basemap from link not shown: ' + (res && res.error)); } catch (e) {}
      return null;
    }
    if (!res.pending) { shown(res); return source; }
    res.promise.then(r => {
      if (!r || r.stale) return;
      if (!r.ok) {
        try { console.warn('[geosonify] basemap from link not shown: ' + r.error); } catch (e) {}
        keepForLinks(r.error);                          // D12: a load that failed, not a refusal
        return;
      }
      shown(r);
    });
    return source;
  }

  /*
    v1.15: ?cmp= and ?swipe=. The comparison imagery must be one the app
    knows (a preset, a dated Aerial, or a catalogue layer); a pasted address
    is refused here, with a note in the console.
  */
  function _applyCompareFromURL(params) {
    const cmp = params.get('cmp');
    if (!cmp || typeof MapManager === 'undefined' || !MapManager.setCompare) return;
    if (/^(best|jwst|hst|eso|ps1|dss)$/i.test(cmp)) return;     // a sky survey comparison (the sky view's)
    const swipe = params.get('swipe');
    const go = () => {
      const k = _kindOf(cmp);
      if (k === 'custom' && !_catEntry(cmp)) {
        try { console.warn('[geosonify] cmp= ignored: only Standard, Topographic, Aerial, a dated Aerial or a catalogue layer can be compared from a link'); } catch (e) {}
        return;
      }
      const r = MapManager.setCompare(cmp, { swipe: swipe });
      if (r && r.ok === false) { try { console.warn('[geosonify] cmp= not shown: ' + r.error); } catch (e) {} }
    };
    const C = global.GeosonifyImageryCatalogue;
    if (_kindOf(cmp) === 'custom' && _catNeeds(C, cmp)) C.load(cmp).then(go, go);
    else go();
  }

  /** For index.html: what a share link should say about the imagery, and why it might leak. */
  function shareInfo() {
    const active = global.__GEOSONIFY_BASEMAP_ACTIVE;
    const kind = _kindOf(active);
    let compare = null;
    try { compare = (typeof MapManager !== 'undefined' && MapManager.getCompare) ? MapManager.getCompare() : null; } catch (e) {}
    return {
      source: kind === 'osm' ? null : active,
      kind: kind,
      host: kind === 'custom' ? _hostOf(active) : '',
      secret: kind === 'custom' && _basemapHasSecret(active),
      compare: compare        // v1.15: { source, swipe } or null
    };
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /*
    The FAQ and Examples text (js/lib/faq-data.js, 70 KB compressed) is not
    loaded with the page: index.html names it in window.GEOSONIFY_FAQ_SRC and it
    is fetched the first time the tab opens, or an answer is opened from
    elsewhere (WP1.3, Nov 2026). A page that loads the data itself (a
    translation, a test) has GEOSONIFY_FAQ already and renders at once.
  */
  let _rootId = null, _dataPromise = null, _rendered = false;
  function loadData() {
    if (global.GEOSONIFY_FAQ) return Promise.resolve(global.GEOSONIFY_FAQ);
    if (_dataPromise) return _dataPromise;
    const src = global.GEOSONIFY_FAQ_SRC || 'js/lib/faq-data.js';
    _dataPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve(global.GEOSONIFY_FAQ);
      s.onerror = () => { _dataPromise = null; reject(new Error('FAQ text could not be loaded')); };
      document.head.appendChild(s);
    });
    return _dataPromise;
  }
  function renderNow() {
    const rootEl = document.getElementById(_rootId || 'faq-root');
    if (!rootEl || _rendered || !global.GEOSONIFY_FAQ) return;
    _rendered = true;
    const mount = document.getElementById(IMAGERY_MOUNT_ID);
    renderFAQ(rootEl, global.GEOSONIFY_FAQ);
    if (!(mount && mount.querySelector('#basemapPresets'))) wireChips(rootEl);   // the mount was wired in init
    wirePaste(rootEl);
    watchFrame();
  }
  // Load the text (once) and draw the FAQ. Resolves when it is on the page.
  function load() {
    return loadData().then(renderNow).catch(err => {
      const rootEl = document.getElementById(_rootId || 'faq-root');
      if (rootEl && !_rendered) rootEl.innerHTML = '<p class="faq-loading">The FAQ could not be loaded. Check your connection and open this tab again.</p>';
      console.warn('[faq-ui]', err && err.message);
    });
  }

  function init(rootId) {
    injectCSS();
    _rootId = rootId || 'faq-root';
    const rootEl = document.getElementById(_rootId);
    if (!rootEl) {
      console.warn('[faq-ui] Root element not found:', rootId);
      return;
    }
    // Main-screen imagery card first, so renderFAQ knows not to add its own.
    // It needs no FAQ text, so it is drawn straight away.
    const mount = document.getElementById(IMAGERY_MOUNT_ID);
    if (mount && !mount.querySelector('#basemapPresets')) {
      mount.innerHTML = imageryChipsHTML();
      wireChips(mount);
    }
    if (global.GEOSONIFY_FAQ) renderNow();
    else rootEl.innerHTML = '<p class="faq-loading">Loading…</p>';
  }

  global.GeosonifyFAQ = {
    init,
    load,
    version: __FAQ_UI_VER__,
    // For other code that wants to send the reader to one side (e.g. a future
    // "see an example" link from an answer).
    // Open one answer from elsewhere in the app (switches to the FAQ tab).
    openItem: function (id) { return load().then(() => openFaqItem(id)); },
    showSubtab: function (which, rootId) {
      return load().then(() => {
        const rootEl = document.getElementById(rootId || 'faq-root');
        if (rootEl) showSubtab(rootEl, which);
      });
    }
  };
  global.GeosonifyBasemap = { applyFromURL: applyFromURL, shareInfo: shareInfo, kindOf: _kindOf,
    isRelief: function (src) { return _isReliefEntry(_catEntry(src)); } };

})(typeof window !== 'undefined' ? window : this);
