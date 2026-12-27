/*
  faq-data.js  -  js/lib/faq-data.js
  Geosonify FAQ content - translatable data file.

  To translate: copy this file, change GEOSONIFY_FAQ.lang,
  replace all 'q' and 'a' strings, keep the structure identical.
  Load your translated file INSTEAD of this one (not in addition to).

  Structure:
    GEOSONIFY_FAQ = {
      lang: string,           // BCP-47 language tag e.g. 'en', 'fr', 'es'
      sections: [
        {
          id: string,         // unique kebab-case, used as DOM anchor
          title: string,      // section heading
          items: [
            {
              id: string,     // unique kebab-case, used as DOM anchor
              q: string,      // question (plain text)
              a: string,      // answer (HTML allowed)
            }, ...
          ]
        }, ...
      ],
      examples: [
        {
          category: string,
          items: [
            { label: string, href: string, code: string }, ...
          ]
        }, ...
      ],
      credits: {
        lines: [ string, ... ]  // HTML allowed
      }
    }
*/

(function(global) {
  'use strict';

  global.GEOSONIFY_FAQ = {
    lang: 'en',

    sections: [

      // =================================================================
      // The reader sees the plain-language FAQ. Every place where the old
      // version carried precise technical detail, that detail is preserved
      // verbatim inside a collapsible <details> block ("The details are
      // here"), hidden from casual readers but one tap away for the curious.
      // =================================================================

      {
        id: 'about',
        title: 'About Geosonify',
        items: [

          {
            id: 'what-is-geosonify',
            q: 'What is Geosonify?',
            a: `<p>Geosonify is an open framework for representing geographic locations in human-friendly ways. It was first developed by Greg O'Beirne in 2012, and is released under the Mozilla Public License 2.0.</p>
<p>Most location systems give you one way to describe a place. Geosonify separates the geography from the representation. The same location can be expressed as letters and numbers, words and phrases, colours and visual patterns, musical notation, emoji, QR codes, or entirely custom vocabularies. Each representation refers to the same underlying location.</p>
<ul>
<li>Alphanumeric coordinates</li>
<li>Words and phrases</li>
<li>Blocks of colour</li>
<li>Musical notation</li>
<li>Emoji</li>
<li>QR codes and Data Matrix symbols</li>
<li>Custom vocabularies</li>
</ul>`
          },

          {
            id: 'how-does-it-work',
            q: 'How does it work?',
            a: `<p><a href="https://geosonify.org/b%C2%B2s%C2%B2%20bounding%20box%20shortcut%20scheme.pdf">Imagine dividing the Earth into a 6×6 grid.</a> Each cell gets a label. Find the cell containing your location and record its label. Then divide that cell into another 6×6 grid and repeat. Every additional character narrows the location further. After enough iterations, any location on Earth can be represented to any level of precision.</p>
<p>The resulting coordinate is hierarchical. The first character identifies a broad region; each successive character narrows it further. Remove characters from the right and you don't get the wrong location - you get the same location at lower precision. This makes it possible to shorten a code without changing its location.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The precise encoding details are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>The grid does not have to be 6×6. The same recursive subdivision works for any grid dimension, and Geosonify uses different grid sizes for different vocabularies - for example a 6×6 (36-cell) grid for the alphanumeric vocabulary and a 28×28 (784-cell) grid for emoji. Each iteration selects exactly one cell, so the information added per character is log₂(grid size): for a 6×6 alphanumeric grid that is log₂(36) ≈ 5.17 bits per character, and an 8-character code over a 36-symbol grid corresponds to roughly 41 bits of positional search space.</p>
<p>Because each character selects one cell and the next character subdivides only that cell, codes are strict prefixes of one another. <code>thp9dahrg</code> and <code>thp9dah</code> describe the same point at different precisions - the shorter code is the larger enclosing cell. Truncating a code from the right never moves the location; it only enlarges the cell.</p>
<p>The HEALPix cards, including the word cards, divide the globe differently: into 12 equal-area cells, each of which is split into four again and again. The principle is the same - each step picks one cell inside the last - but every cell at a given level has exactly the same area, wherever it is.</p>
<p>The encoding is purely client-side and deterministic: the same coordinate always produces the same code for a given grid, with no server lookup and no randomness, so coordinates never leave your device unless you choose to share the resulting code.</p>
</div>
</details>`
          }

        ]
      },

      // ================================================================
      {
        id: 'using',
        title: 'Using the App',
        items: [

          {
            id: 'the-tabs',
            q: 'How is the app laid out?',
            a: `<p>There are four tabs. <strong>geosonify!</strong> is the main map view: tap anywhere on the map to drop a point, and the coordinate is encoded straight away in the vocabularies you have chosen. From here you can also click the star on a card to switch which grid is displayed (alphanumeric, words, colours, music, and so on), turn on obfuscation, set a passphrase, choose how precisely the codes pin the location with the <strong>Precision</strong> control, or start GPS tracking. It is meant to be self-explanatory, so just tap the map and watch the codes appear.</p>
<p>The other three tabs are <strong>Shape</strong> (for building rectangles, paths, polygons, and for importing real-world boundaries), <strong>Output</strong> (for choosing how a code is written and shared), and <strong>FAQ</strong> (this page). The two below explain the Shape and Output tabs in more detail.</p>`
          },

          {
            id: 'shape-tab',
            q: 'The Shape tab',
            a: `<p>The Shape tab is where you build anything more than a single point: a rectangle, a graticule, a path, a polygon, or a set of separate points. It is also where you bring real-world boundaries and routes into Geosonify.</p>
<p>At the top is a row of shape modes: <strong>Rectangle</strong>, <strong>Graticule</strong>, <strong>Path</strong>, and <strong>Points</strong>. Choose one, then click on the map to add corners or waypoints. A rectangle needs three corners and completes the fourth for you; a path or polygon takes as many points as you like, and a path becomes a polygon when you close it by returning to the first point. You can choose whether path segments follow <strong>geodesic</strong> lines (the shortest path on the globe), <strong>rhumb</strong> lines (a constant bearing, straight on a Mercator map) or <strong>linear</strong> lines (straight in latitude and longitude, the way GeoJSON, WKT and shapefiles read an edge; imported shapes use these). When you are happy, press <strong>Calculate</strong> to encode the shape, or <strong>Clear</strong> to start again.</p>
<p>If you would rather not draw by hand, the same tab can import shapes. As described in detail below, you can search for a place by name, or use the File, URL, Wikidata, and OSM ID options to pull in a GeoJSON, KML, GPX, or GeoPackage file, a Wikidata entity, or an OpenStreetMap relation. Imported routes can be played back as sound from here too (see the route-playback entry under Music &amp; Sonification). There are also boxes for pasting coordinates directly (one latitude, longitude pair per line) and for pasting a compact code to decode and redraw it. Some codes are valid both as Alphanumeric and as Base64 (only lower-case letters and digits, say) and point to different places; if the starred card doesn't settle it, Geosonify asks which place you meant, naming both. Finding those names sends the two positions to OpenStreetMap's Nominatim, so with a passphrase or obfuscation on it shows coordinates instead.</p>`
          },

          {
            id: 'output-tab',
            q: 'The Output tab',
            a: `<p>The Output tab controls how the current location or shape is written down and shared. The encoding on the map does not change; only its presentation does.</p>
<p>Pick a representation from the codec selector: <strong>Raw</strong> (human-readable), <strong>Base36</strong>, <strong>Base64url</strong>, or <strong>Emoji</strong>. For a path or polygon you can switch on <strong>delta compression</strong> to shorten the code while keeping full precision. A <strong>checksum</strong> option adds a verification character so a recipient can tell whether the code was copied correctly, and a <strong>rounded</strong> option produces tidier values.</p>
<p>When the code looks right, use <strong>Copy</strong> to copy the code itself, <strong>Share URL</strong> to copy a link that reopens the location, or <strong>Visit</strong> to open that link. For a private link, switch on <strong>hard encrypt URL</strong>, which wraps everything in AES-256 so the recipient needs the passphrase to see anything. The tab also offers GPX, KML, GeoJSON and WKT export, marker visibility, path reversal, and a few smaller tools.</p>
<p>The <strong>Labels &amp; colours</strong> box names points and colours sides of the shape, and the names and colours travel in the link (see <em>Can I name points and colour the sides of a shape?</em>). While the sky is showing, three more exports appear for astronomy software: a <strong>CSV</strong> target list, a <strong>DS9</strong> region file, a <strong>Target-cell MOC</strong> (the cells the points lie in) and an <strong>Area MOC</strong>, as text, JSON or FITS (the area a closed shape encloses).</p>`
          },

          {
            id: 'precision-control',
            q: 'What does the Precision control do?',
            a: `<p>Next to <strong>Encoding Mode</strong> on the main view sits the <strong>Precision</strong> control. Every card encodes the same point, but each can do so at a different level of detail - a longer code pins the location more tightly. The Precision button decides how that level of detail is chosen, and it rotates through three modes each time you tap it: <strong>Match</strong>, <strong>Human</strong>, and <strong>Custom</strong>.</p>
<p>Beside the button is a small live readout of your <strong>measurement uncertainty</strong> - how precisely the current point is actually known, drawn from where it came from (a GPS fix, a map tap, typed coordinates, or a decoded code). It might read something like <em>Measurement uncertainty: ±5.4 cm (map pin @ z21)</em> or <em>±183.0 m (device fix)</em>, and it updates by itself as a GPS fix sharpens. Tap the value to switch between metric and US units; that single tap also flips the units shown on every card and in the ℹ️ box.</p>
<p>In short: <strong>Match</strong> tracks how precisely you actually know the point, <strong>Human</strong> uses friendly human-scale presets, and <strong>Custom</strong> hands each card its own <code>+/-</code> stepper so you can dial them in yourself.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;How the three modes differ</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p><strong>Match</strong> keeps all the precision your measurement actually carries, and no more code than that needs. Because each grid only comes in discrete steps, it picks the <em>coarsest</em> step whose cell is still fine enough to hold your measurement - never coarser than the source (which would throw away precision you have), but not needlessly finer either. Drop a pin from a phone GPS good to ±3 m and a card whose steps land near there settles on the first step at or below 3 m - so the code is just long enough to preserve that 3 m, and no longer. Refine the fix and the cards follow it down, redrawing the grid on the map as they go. The idea is that a Match code never loses what you knew, while staying as short as it can.</p>
<p><strong>Human</strong> ignores the measurement and instead uses a fixed, hand-picked level per card - roughly the size of a person with their arms outstretched, a metre or two, comfortable for reading aloud or jotting down. These presets don't drift with where you are on the globe; the metres shown might wobble a little by latitude, but the level of detail stays put. A couple of cards have their own sensible quirk - the music card opens a touch coarser, so a melody changes with genuine movement rather than jittering on every wobble of a GPS fix, and the word cards always land on <strong>four words</strong>, because four words is the friendly unit for saying a place out loud.</p>
<p><strong>Custom</strong> is the hands-on mode: each adjustable card shows a <code>+/-</code> stepper beside its resolution, and you set each one wherever you like. Match and Human hide those steppers (the level is chosen for you); Custom brings them back. When you first ever open Geosonify it starts in Custom, already set to the Human presets, so you get sensible codes straight away with the steppers right there to adjust.</p>
<p>One card sits out of all this: <strong>ChromaCoord</strong> has a fixed resolution by design, so it shows its level in every mode but never takes a stepper and is never changed by Match or Human. Chess boards aren't adjusted directly either - each mirrors a sibling card (the standard board follows the hex card, the HEALPix board follows HEALPix-hex), so setting the sibling sets the board for free.</p>
<p>Your chosen mode and units are remembered between visits. If you reload while in Match, the cards recompute against wherever your point is then; in Custom, your exact per-card settings come back as you left them.</p>
</div>
</details>`
          },

          {
            id: 'map-imagery',
            q: 'Can I change what the map shows underneath my codes?',
            a: `<p>Yes. The <strong>Map imagery</strong> panel on the main screen, beside Encoding Mode and Precision, has four choices. <strong>Standard</strong> is the OpenStreetMap street map, <strong>Aerial</strong> is worldwide satellite imagery, and <strong>Topographic</strong> shows terrain. <strong>Sky</strong> swaps the Earth for the sky: the same codes, read as directions among the stars (see <em>What is Sky mode?</em>). While Sky is chosen, a <strong>Sky</strong> button in the corner of the map turns between the two.</p>
<p>While <strong>Aerial</strong> is showing, a date list appears under the buttons: <strong>Latest</strong>, or an earlier edition of the same worldwide imagery as Esri published it, back to February 2014 (Esri's <em>World Imagery Wayback</em> archive). Esri republishes the whole mosaic every few weeks, but the photographs of any one place change only every few years, so the list offers just the editions in which the imagery <em>at the centre of the map</em> actually changed, and labels each with when those photographs were taken ("2019-06-26 · photos 2015-03"). An edition's own date is when it was published; its photographs can be years older, and other parts of the view may come from different years. <strong>Every release…</strong> at the end of the list shows them all.</p>
<p>In many places the same list also holds older local photography published by councils, regional and national mapping agencies and libraries — Christchurch and Canterbury back to the 1940s, Marlborough, the Bay of Plenty, Wellington and Dunedin, Sydney and New South Wales, Tasmania, Toronto, Calgary, Ottawa, New York, Belgium, Catalonia, Vienna, Switzerland and more — interleaved with Esri's editions in the order the photographs were taken. Only layers that cover the centre of the map are offered, so the list changes as you move. Each one is drawn by its provider's own server, which reprojects it to fit the map where needed; choosing one keeps you in Aerial, so you can step from the 1940s to today without leaving the list.</p>
<p>Scanned historical maps have their own list, under <strong>Standard</strong>: while Standard is showing and an old map covers the centre of the map, a list appears under the buttons with <strong>OpenStreetMap</strong> and the maps, by the year they show (tapping Standard itself always gives today's map). They include Canterbury's Black Maps, the first survey plans of 1848 to about 1870; Switzerland's Dufour map and its national map year by year from 1864; France's Cassini and État-major maps and its 1950 map; Flanders' maps from Pourbus in 1571 to Vandermaelen in the 1850s; and, from the National Library of Scotland, Britain's Ordnance Survey six-inch map of 1888 to 1913 and London's five-foot plan of 1893 to 1896 (1:1,056), detailed enough to show the inside of churches and railway stations. A map shows what a place was called and how it was divided, which a photograph cannot: roads, boundaries, names and land use, often from before there were any aerial photographs at all. The ⇆ button compares an old map with today's aerial photograph, or with the imagery you were looking at before it.</p>
<p>While <strong>Topographic</strong> is showing, a list under the buttons offers the seabed as well as the land: <strong>World Topographic Map</strong> is Esri's topographic map; the GEBCO 2026 grid shows the shape of the sea floor worldwide at about 15 arc-seconds (roughly 460 m); NOAA's elevation models cover the world too and are far finer along the coasts of the United States; and EMODnet's grid shows Europe's seas at about 115 m. Only those covering the centre of the map are offered. These are pictures of the sea floor for exploring and teaching, not charts: they must never be used for navigation, and close to shore they can be coarse or out of date.</p>
<p>While <strong>Sky</strong> is showing, the same place lists the sky's pictures instead: the best available first, then each telescope's own (see <em>Which pictures of the sky can I see?</em>).</p>
<p>Imagery you paste yourself (see below) is kept on this device and appears as a <strong>Custom</strong> button before Sky, so you can switch between it and the others. <strong>Hold Standard</strong> while any other imagery is showing to see the streets drawn over it, and let go to hide them again; a tap still switches to the street map. Over old photography, that answers "where is that street now?"</p>
<p>Every link carries the imagery you are showing, so the recipient sees it too: Aerial (with its date, if you chose one), Topographic, or your own. Standard is the default and adds nothing to a link. Sky changes what a code means, so every link made in Sky says so instead, and a display link made in Sky opens on the sky, read-only. If a link's imagery doesn't load where it is opened (its server is down, say), Geosonify shows another map and says so, but keeps the link's imagery in the address and in any link made from that page, so the next person still gets it.</p>
<p>Shapes change colour to stay visible: purple on the street and topographic maps, and a high-contrast yellow on aerial photography, where purple tends to vanish. That happens automatically.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;Choosing imagery in a link, and pasting your own</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>A link carries its imagery in the <code>?basemap=</code> parameter. The presets have short names, so a shared aerial link stays tidy:</p>
<pre>?basemap=aerial              (satellite / aerial imagery, latest)
?basemap=aerial@2016-04-20   (the edition published on or before that date)
?basemap=topo                (topographic)
?basemap=osm                 (standard street map - the default)</pre>
<p>Any link reads it, whether it carries a plain code, an obfuscated one, or a display view. For example, a parcel shown on satellite imagery:</p>
<pre>?address_a=thp9el4j1&amp;auto=1&amp;display&amp;basemap=aerial</pre>
<p>A link can also show two kinds of imagery side by side under a swipe divider, for then and now: <code>cmp=</code> names the second imagery (with the same values as <code>basemap=</code>: a preset, a dated Aerial or a layer from the Aerial list) and <code>swipe=</code> places the divider, <code>v</code> for vertical or <code>h</code> for horizontal, then its position in percent. The <code>cmp=</code> imagery is shown to the left of a vertical divider, or above a horizontal one; each side is labelled, the divider can be dragged, and shapes and labels sit on top of both. For example, the Louvre today beside the État-major map of 1820–1866:</p>
<pre>?b64=MwrCME34&amp;zoom=17&amp;basemap=&lt;État-major map&gt;&amp;cmp=aerial&amp;swipe=v50&amp;display</pre>
<p>In the app, once a dated Aerial edition or a historical map is showing, a small <strong>⇆</strong> button appears under the zoom buttons. Tap it to swipe between the current imagery and the one you were looking at before it (or the latest aerial, if there was none); tap it again to close. The divider runs across the map when the map is taller than it is wide, as on a phone, and up and down otherwise; tap its round handle to turn it. Or press and hold ⇆ to flick: the other imagery fills the map while you hold it and goes away when you let go. So to compare two editions, choose one, then the other, then tap ⇆. A link made while the divider is open opens with it. See <em>Then and now (swipe)</em> in the Examples.</p>
<p>A dated Aerial resolves to the edition published on that date, or the latest one before it, so a link can name any date. A sky link carries no <code>basemap=</code>: its <code>frame=icrs&amp;epoch=J2000</code> is what opens it on the sky, and its choice of pictures travels as <code>skyimg=</code>.</p>
<p>The imagery address is readable in an ordinary link, and a source that covers only one region (a city council's historical photography, say) gives away roughly where the code is, even when the code itself is obfuscated. An <strong>encrypted</strong> link keeps <code>basemap=</code> inside the encryption, along with everything else, so it reveals nothing. When a link includes your own imagery, the Output tab says so under the code.</p>

<h4>Pasting your own imagery</h4>
<p>The <strong>Your own map imagery</strong> card at the bottom of the FAQ tab has a paste field for any tile source of your own. Once applied, it is kept on this device (and only here) as the <strong>Custom</strong> button; <strong>Forget</strong> on the same card removes it. Two URL shapes work:</p>
<ul>
  <li>An <strong>XYZ tile template</strong> - a URL containing the <code>{z}/{x}/{y}</code> placeholders, the standard web-map tile format.</li>
  <li>An <strong>ArcGIS map service URL</strong> - one ending in <code>/MapServer</code>, in any projection.</li>
</ul>
<p>For an ArcGIS map service, Geosonify first reads the service's own description. If it is cached as standard web-map tiles, those tiles are loaded directly. If it uses another projection - many national and regional imagery services do, such as New Zealand Transverse Mercator (NZTM2000) - or has no tile cache at all, Geosonify asks the ArcGIS server for one image of the view at a time, already reprojected to fit the map, so it lines up with the streets, grids and shapes with no setup. A service that offers only tiles in another projection, and won't draw images on request, is declined with a note explaining why. A single layer of a map service (<code>…/MapServer/3</code>) shows just that layer, which is how services holding one layer per year are used; pasting the whole of such a service, with every layer switched off, gives a list of its layers to choose from. Image services (<code>/ImageServer</code>) and bare REST directories are declined, with a note on what to paste instead. If a source you paste contains an access key or token, Geosonify warns you, because a link carrying it shows the key to anyone you share it with. A source with a key is also stored on this device as part of Custom. If imagery never loads, the map falls back to the standard street map rather than going blank.</p>

<table>
  <tr><th>Value</th><th>Shows</th></tr>
  <tr><td><code>aerial</code></td><td>Worldwide satellite / aerial (Esri)</td></tr>
  <tr><td><code>topo</code></td><td>Topographic / terrain (Esri)</td></tr>
  <tr><td><code>osm</code> or omitted</td><td>Standard street map (default)</td></tr>
  <tr><td>a pasted URL</td><td>Your own XYZ tile source or ArcGIS map service</td></tr>
</table>
<p>When a link brings imagery from somewhere other than the built-in choices, Geosonify names the source as it opens. Loading imagery means your browser asks that server for it, as it would for any picture on a web page.</p>
<p>A note on imagery rights: the built-in aerial (including its dated editions) and topographic layers come from Esri's public basemap services, free for this kind of use with attribution shown on the map. Anything you paste carries its own provider's terms - worth a glance if you're publishing widely.</p>

<h4>A picture lined up on the map</h4>
<p>A single picture - a scanned plan, an old map, a drone photo - can sit on the map where it belongs, rotated and stretched to fit, with a slider to fade it against the map beneath. The picture stays where it is on the web; the link carries only its address and where three of its corners go:</p>
<ul>
  <li><code>pic=</code> - the picture: <code>commons:</code> and a Wikimedia Commons file name, or any <code>https://</code> address.</li>
  <li><code>picop=</code> - optional: how opaque the picture opens, 0 to 100.</li>
  <li><code>picfit=</code> - where its top-left, top-right and bottom-left corners go, as three nine-character Base64 grid codes joined by <code>~</code> (each about 0.2 m). Three corners fix the position, size, rotation and any skew. Between them the picture is spread evenly in latitude and longitude, as in KML; a picture covering a large area is drawn in strips so that holds on the map, which uses a different projection.</li>
</ul>
<p><strong>Lining one up yourself:</strong> on the Shape tab's import section, choose <strong>🖼 Picture</strong> and give its address (<code>commons:</code> and a file name, a Commons page, or any <code>https://</code> address). It lands in the middle of the map, half faded, ready to adjust. Drag the picture to move it; drag a square corner handle to resize it (the opposite corner stays put) and the round handle to rotate it. Meanwhile the map can still be panned, and zoomed with the mouse wheel, a pinch or the + and − buttons, so you can look closely at what you are matching. <strong>🔒 Aspect locked</strong>, the default, keeps the picture's shape; unlock it to let the corners stretch it. For precision, <strong>📍 Match points</strong>: tap a place on the picture you can also find on the map, and a pair of pins appears: <strong>Pic 1</strong> (teal) where you tapped, fixed to the picture, and <strong>Map 1</strong> (orange) just beside it. Drag Map 1 to where that place really is on the map (the picture fades while you drag), and the picture follows. Either pin can be dragged again at any time: Pic onto the picture's feature, Map onto the map's. For the next pair tap <strong>+ Add pair</strong> first, so a tap meant to move the map never drops pins by mistake. Every pair is listed in the panel with how far it misses; tap its number to find it on the map, or its ✕ to delete it. One pair moves the picture; two or more also turn and scale it; with the aspect unlocked, four or more also stretch and skew it, and each pair's miss is shown in metres, so a mistaken pin stands out. <strong>Done</strong> gives the map back, and ✎ on the picture's bar returns to adjusting. The link follows as you go, with <code>picop=</code> recording the fade.</p>
<p><strong>On the sky, lined up by its stars.</strong> In the sky view, <strong>🖼 Picture</strong> puts the picture on the sky instead, and <strong>📍 Match stars</strong> starts at once: tap a star on the picture (Geosonify centres the tap on the star's brightest pixels), then the same star on the sky, where it snaps to the nearest catalogued star (the bright-star list, and Gaia DR3 from CDS VizieR unless outside lookups are off). Two or three stars fit position, scale and rotation; four or more also stretch and skew, and each star's miss is shown in arcseconds. ⇅ on the picture's bar flips a mirrored picture. A picture already solved by <a href="https://nova.astrometry.net/" target="_blank" rel="noopener">astrometry.net</a> needs no tapping: give its address, then load the solution's <code>wcs.fits</code> (or paste a FITS header) under <em>Already solved?</em>, and it goes straight onto the sky. On a sky link the same <code>pic=</code>, <code>picfit=</code> and <code>picop=</code> apply, with the three corners in ICRS, coded as the sky frame codes are (declination for latitude, right ascension for longitude); between them the picture is flat in the gnomonic (TAN) plane at its middle, which is exactly a FITS world coordinate system, so nothing is lost either way. One difference from the map: the sky viewer reads a picture's pixels to draw it, so the picture's server has to allow that. Wikimedia Commons, ESA/Hubble, ESA/Webb and ESO do; many sites do not, and the bar says so.</p>
<p><strong>Taking the alignment elsewhere.</strong> <strong>⤓</strong> on the sky picture's bar saves the alignment in astronomy's own formats:</p>
<ul>
  <li><strong>A FITS WCS header,</strong> which DS9 (WCS → Replace), Astropy and most astronomy software read.</li>
  <li><strong>AVM tags,</strong> the Astronomy Visualization Metadata that observatories put in their press pictures, as an <code>.xmp</code> file to keep beside the picture.</li>
  <li><strong>For your own JPEG, a copy of the picture with AVM tags written into it.</strong> WorldWide Telescope, Aladin and PyAVM then place it by themselves, and so does Geosonify: a sky picture with AVM tags goes straight onto the sky with no tapping.</li>
</ul>
<p>The header and the <code>.xmp</code> are sized for the picture's own file, which for a Commons picture is its full-size original. The tagged copy is the picture as shown here. A fit with skew (Match stars with four or more stars) is held exactly in the header and in AVM's CD matrix; AVM's scale and rotation alone can't carry skew.</p>
<p>A link need not hold a place or a shape: one with only <code>pic=</code> and <code>picfit=</code> opens framed on the picture, and with <code>display</code> it is just the picture over the map. When you line a picture up here, the link’s place moves to the middle of the picture if it was somewhere else. To choose another, press <strong>Done</strong>, then tap the map. To line up a picture someone has already placed, load or paste a KML file holding a <strong>GroundOverlay</strong> (the format Google Earth uses, and Wikimedia Commons' overlay tools) on the Import tab: the picture goes on the map and into the link. The bar over the map names the picture and links to its page, and <strong>✕</strong> takes the picture off. <strong>⇆</strong> puts a divider across the map, with the picture on one side and the map on the other: drag it, or tap its knob to turn it, and the link keeps it (<code>picswipe=v50</code>). <strong>⤓</strong> on the bar saves the picture as a <strong>GeoTIFF</strong> for GIS, or the alignment as a KML GroundOverlay for Google Earth, as a <strong>KMZ</strong> with the picture itself inside, or as a <strong>world file</strong> for GIS. Because the picture is drawn as an ordinary image, any picture a web page could show will work, and its server sees who opens the link, as it would for any picture on a web page. See <em>Pictures lined up on the map</em> in the Examples.</p>
<p><strong>GeoTIFF, for GIS.</strong> A GeoTIFF is one picture file with its place on Earth written inside it, so it opens in the right spot in QGIS, ArcGIS and GDAL with nothing else to load. Geosonify makes it on your own device, in degrees (WGS84), with the corners exactly as the link has them, rotation included. A Wikimedia Commons picture is saved at full size up to about 16 megapixels; a larger one is saved from a copy up to 2560 pixels wide, and Geosonify says so. For the full size, use the world file with the original. A picture on another site can be saved this way only if that site lets other pages read it.</p>
<p><strong>Links that offer or start a download.</strong> A display link can carry a button for each file: <code>&amp;export=tif</code> for the GeoTIFF, <code>&amp;export=kmz</code> for a KMZ, <code>&amp;export=wld</code> for the world file, one <code>export=</code> for each. <code>&amp;dl=tif</code> also starts that download as the page opens, for a link whose whole purpose is the file. It takes any one <code>export=</code> value, a shape's <code>gpx</code>, <code>kml</code> or <code>geojson</code> included. The page still shows the picture and a link to its credit, and the button stays in case the browser blocks a download that nobody tapped for.</p>
<p><strong>World files, for GIS.</strong> A world file is the six-number file GIS software keeps beside a picture (<code>.jgw</code> for a JPEG, <code>.pgw</code> for a PNG, <code>.tfw</code> for a TIFF, or <code>.wld</code>) to say where its pixels go. QGIS, ArcGIS and GDAL all read and write them. Geosonify saves one in degrees (WGS84). Because a picture here runs evenly in latitude and longitude between its corners, the world file is exact. It comes with an <code>.aux.xml</code> file that names the coordinate system, and both are named to sit beside the picture's own file. The app's own KML export carries the picture too, as a GroundOverlay beside the shape, and <strong>Export KMZ</strong> zips the two together with a copy of the picture, so the file still works if the picture's web address ever goes. A KMZ also imports: a picture inside it goes on the map from your device, but a link can only carry a picture that is on the web, so upload it to Wikimedia Commons to share it. A world file depends on the picture's size in pixels. A Wikimedia Commons picture is shown here as a smaller copy, so the world file is made for the original, whose size Geosonify asks Commons for. To go the other way, open <em>Already placed in GIS?</em> under 🖼 Picture on the Import tab. Give the picture's address, then load its world file, along with its <code>.prj</code> or <code>.aux.xml</code> if it has one, and the picture goes straight onto the map. A world file names no coordinate system of its own, so Geosonify takes it from the <code>.prj</code> or <code>.aux.xml</code>, or from the list there: degrees, NZTM2000, Web Mercator, the British National Grid, or a UTM or MGA zone. With nothing to go on, it can only tell degrees and NZTM2000 from the numbers themselves. In a projected system, the corners are placed exactly. Between them the picture is spread evenly in latitude and longitude, which is within a few centimetres of the projected grid for a picture a few kilometres across. For a picture much larger than that, Geosonify says how far its middle could be out.</p>
</div>
</details>`
          },

          {
            id: 'cell-outline',
            q: 'Can I share the whole cell a code names, not just a point?',
            a: `<p>Yes. Every Geosonify code names a cell: a box on the lat/lon grids, a curved diamond for HEALPix, and an exact half cell for an odd number of HEALPix words. A normal link drops a pin in the middle of it. A <strong>cell link</strong> draws the cell itself, as an outline in the shape colour (purple on the street and topographic maps, yellow on aerial photography), so the recipient sees the area you mean: the paddock to search, the square a find came from, or the patch of sky you are surveying tonight.</p>
<p>In the <strong>Output</strong> tab, with a point on a cell-based card, switch on <strong>Share as cell outline</strong>. The link gains <code>&amp;cell</code>, for example <code>?hphex=95625281F&amp;cell</code>. It combines with everything else a link can carry: <code>&amp;display</code> for the read-only viewer (where <strong>Show measurements</strong> gives the cell's area and the GPX and KML downloads give its boundary), <code>basemap=</code> for the imagery, including historical photography, and <code>frame=icrs</code> for the sky, where the cell is outlined on the sky view.</p>
<p>The cell is the one the code itself names, at the precision you shared: its number of symbols or words, or a HEALPix code's order. The recipient's own settings do not change it. Cell links are offered for the lat/lon grids, the HEALPix cards and the HEALPix words. They are not offered for GIS references such as MGRS or Plus Codes, whose cells follow their own standards, or for shapes. A link without <code>&amp;cell</code> opens exactly as it always has.</p>`
          },

          {
            id: 'directions-links',
            q: 'Can a link offer directions to the place?',
            a: `<p>Yes. Add <code>&amp;nav</code> to a link for a single point, for example <code>?hpwen=nice-barely-parrot-need&amp;nav</code>. The recipient sees the pin on the map first, then a small panel offering directions in <strong>Google Maps</strong> or <strong>Apple Maps</strong>, and on Android in <strong>another app</strong> such as OsmAnd, Organic Maps or Waze. The maps app chooses the route and asks how they are travelling; nothing opens until they tap. <code>&amp;nav=g</code>, <code>&amp;nav=a</code> or <code>&amp;nav=geo</code> lists Google, Apple or the other app first.</p>
<p>Directions go to the middle of the cell the code names. When the code is coarse (a cell more than about a kilometre across, such as two HEALPix words) the panel says so, because the middle of a large area is rarely where anyone means. Links that make a shape, and links in the sky, do not offer directions. To make one, switch on <strong>Offer directions</strong> in the <strong>Output</strong> tab, or add <code>&amp;nav</code> to a link from another tool.</p>
<p>A link with <code>&amp;nav</code> is treated as one a tool has generated: it opens without the <em>Not where you expected?</em> prompt. If the code was made with a grid passphrase, add <code>&amp;pass</code> as well (or switch on <strong>Ask recipient for the passphrase</strong>). The recipient is asked for the passphrase before anything is decoded, and offered directions after. The passphrase itself never goes in the link: one written as <code>pass=…</code> is ignored and removed from the address bar. A wrong passphrase cannot be detected, since it still names a real place, so check the pin before you set off. To send the key with the link, use an encrypted link instead (see <em>What is the difference between obfuscation, passphrases and encryption?</em>).</p>
<p>Obfuscated codes need nothing extra: the link already says how to read them.</p>`
          },

          {
            id: 'sky-mode',
            q: 'What is Sky mode?',
            a: `<p>Every Geosonify code names a point on a sphere. Usually that sphere is the Earth, but the same code works just as well on the sky. In Sky mode, latitude becomes <strong>declination</strong> and longitude becomes <strong>right ascension</strong>, so a code names a direction among the stars instead of a place on the ground. Nothing is converted: the digits, words, colours and notes are exactly the same.</p>
<p>Choose <strong>Sky</strong> in the Map imagery panel and the map turns over: its streets, coastlines and borders flip as though you were looking up at them from underneath, and the stars with the same coordinates appear beneath them. Then the streets fade, leaving the sky, with the active card's cell drawn on it. Tap anywhere in the sky to move there, and the cards follow, just as they do on the map.</p>
<p>In Sky mode the map keeps a <strong>Sky</strong> button in its corner, and the sky an <strong>Earth</strong> button, so you can turn back and forth. Tap <strong>Earth</strong> to go back to the place and zoom you left, or hold it to see the Earth's streets over the sky until you let go. Choosing Standard, Aerial or Topographic leaves Sky mode, turning back down to Earth in that map.</p>
<p>Sky mode also draws the HEALPix grid, on the map and on the sky alike. (So does starring any HEALPix card, in any map mode.) Several levels show at once, and the coarsest boundary on screen is drawn heaviest, because it is the rarest. It is one grid: a cell on the ground and the patch of sky with the same code are bounded by the same lines, mirrored. The grid is drawn beneath your own shapes and labels, so it never crosses them. To fade it, or turn it off, use the <strong>HEALPix grid</strong> slider in the <strong>Map imagery</strong> card; the setting is remembered on this device. A display link can show it fainter, or not at all (see <em>Display links in the sky</em>).</p>
<p>Tap a star, galaxy or nebula and a small panel says what it is: its name, its type, its brightness and a link to its SIMBAD page. In the <strong>Shape</strong> tab, the search box finds objects instead of places while the sky is showing: try <em>Vega</em>, <em>M31</em> or <em>Orion Nebula</em>.</p>
<p>Seen from below, east and west swap places, so the sky is the map's mirror image: with north at the top, east is on the left.</p>
<p>Cards that only make sense on Earth - Plus Codes, MGRS, UTM, the national grids - are hidden while the sky is showing. Cards made for the sky take their place under <strong>+ Add Mode</strong>: <strong>RA / Dec</strong>, the <strong>IAU designation</strong>, and the <strong>MOC</strong> and <strong>NUNIQ</strong> forms used by astronomy software. They are for copying into other tools.</p>
<p>A link made while the sky is showing carries <code>frame=icrs</code>, so whoever opens it lands in Sky mode too. Without it, the same code would quietly name a place on Earth.</p>
<p>A shape on the sky - a constellation, tonight's targets - can carry names and colours (see <em>Can I name points and colour the sides of a shape?</em>), and the Output tab writes it out for astronomy software: a <strong>CSV</strong> target list, a <strong>DS9</strong> region file, a <strong>Target-cell MOC</strong> of the cells its points lie in, or an <strong>Area MOC</strong> of the area it encloses. A MOC from elsewhere (an archive, Aladin, MOCPy) can be shown on the sky too. A <strong>display link</strong> made in Sky opens on the sky, read-only, measures in angles, and can offer the viewer the same downloads.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;The details - frames, imagery and sky links - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Sky mode uses <strong>ICRS</strong>, the standard reference system for star positions. ICRS is a set of fixed axes, not a date. A link records it as <code>frame=icrs</code>, and usually also <code>epoch=J2000</code>: the epoch is <em>when</em> the positions in the link apply. That matters only for things that move. Stars drift slowly across the sky (their proper motion), so a star's position is always given for a date: catalogue positions such as Gaia DR3's are for J2016.0, and the star examples here use positions for J2000. A fixed direction - a patch of sky, a camera footprint - needs no epoch, and a link without one is read as J2000. A link with no <code>frame=</code> always means Earth, so every link made before Sky mode existed keeps its meaning. An unknown frame is refused with an error rather than guessed.</p>
<p>The view draws a plain chart straight away and needs nothing to download. When the network allows, sky photography from <a href="https://aladin.cds.unistra.fr/" target="_blank" rel="noopener">Aladin Lite</a> (CDS, Strasbourg) replaces it: the Digitized Sky Survey everywhere, with sharper surveys and space-telescope pictures over it where they exist (see <em>Which pictures of the sky can I see?</em>). Offline, or on a device without WebGL2, the chart stays. Geosonify draws its own cells on top, which is why it can show cells finer than astronomy tools usually go. The photography cannot zoom in as far as the chart can: when a link opens on something smaller than Aladin can show (a MOC cell at order 26 is 3 milliarcseconds across), the chart stays, and the photography appears once you zoom out far enough.</p>
<p>The base photography is old. The Digitized Sky Survey is scanned from photographic plates, taken between the 1970s and the 1990s, and its colour picture combines a red-light plate and a blue-light plate taken at different times. A fast-moving star is therefore shown where it was then, and can appear twice: Barnard's Star, which moves 10 arcseconds a year, shows as an orange image and a blue image about half a minute of arc apart, a few years of its motion. In the <a href="?hphexd=7C2510C176BF~8=13C97AB41E518351609A6F82638EDCAD6E1C153EC518D435D20F14B8&amp;frame=icrs&amp;lbl=0:1888%20Harvard%20plate&amp;lbl=1:1916%20Barnard&amp;lbl=2:1950&amp;lbl=3:1991%20Hipparcos&amp;lbl=4:2016%20Gaia&amp;lbl=5:2050%20(projected)&amp;lbl=6:2075%20(projected)&amp;lbl=7:2100%20(projected)&amp;sty=p0-1:y,w3&amp;sty=p3-4:y,w3&amp;sty=p5-7:c,dash&amp;sty=s4-6:c,dash"><em>Barnard's Star, 1888–2100</em></a> example the orange image sits on the 1991 point, close to when the red plate was taken. Today the star is about six arcminutes further north, near the 2016 and 2050 points.</p>
<p>Links can also start from an astronomer's notation. These four parameters each open a single position:</p>
<pre>?radec=...    right ascension and declination
?desig=...    an IAU designation such as J113020.2-433126
?moc=...      a MOC token, order/index
?nuniq=...    a NUNIQ integer</pre>
<p><code>radec=</code> and <code>desig=</code> can only mean the sky, so they open in Sky mode by themselves. <code>moc=</code> and <code>nuniq=</code> are HEALPix cells that could be on either sphere, so like every other code they follow <code>frame=</code> and mean Earth without it. A MOC or NUNIQ link stars the <strong>HEALPix · hex</strong> card at the cell's order, so the cell you are shown is the cell the link names. An IAU designation names a small box rather than a point, so it opens at the centre of that box.</p>
<p>Sizes are shown as angles while the sky is showing. At HEALPix order 22 a cell is about 0.05 arcseconds across; four HEALPix words are about 0.2 arcseconds. In the sky the scale bar is an angle; one arcsecond of declination corresponds to about 31 metres of latitude on the ground.</p>
<p>The turn keeps the scale: an arcsecond of sky takes up the same space on screen as an arcsecond of latitude did on the map, so each street lands on its own patch of sky, and the sky stays at that scale until you zoom it yourself. Close in, the sky photography is softer than the map, because the Digitized Sky Survey records about 0.8 arcseconds (roughly 25 metres of latitude) per pixel, unless Pan-STARRS1 or a space-telescope picture covers the view.</p>
<p>The streets shown during the turn are OpenStreetMap data served by <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a>, kept on your device for 30 days, so turning over the same area again needs no download. Fetching them tells OpenFreeMap which area you are looking at, in the same way the map's own tiles tell their provider. When the view is wider than about 60 degrees, or your device asks for reduced motion, the map and the sky simply crossfade.</p>
<p>Object lookups use <a href="https://simbad.cds.unistra.fr/" target="_blank" rel="noopener">SIMBAD</a> and the Sesame name resolver (CDS, Strasbourg). A tap sends the tapped position to SIMBAD; because a sky position and an Earth position are the same numbers, that is also a place on Earth. Nothing is sent until you tap, and nothing at all while a passphrase or obfuscation is on. A name search sends only the name you typed.</p>
<p>Privacy works as it does on Earth. With a passphrase or obfuscation on, the sky view and the sky cards hide the position, because RA / Dec and MOC are the position in plain text.</p>

<h4>Exports for astronomy software</h4>
<p>While the sky is showing, the Output tab offers three downloads of the current shape (or point):</p>
<table>
  <tr><th>Button</th><th>File</th><th>What it holds</th></tr>
  <tr><td>CSV</td><td><code>geosonify-sky.csv</code></td><td>One row per point: index, name (from <code>lbl=</code>), RA and Dec in degrees and in sexagesimal (ICRS)</td></tr>
  <tr><td>DS9</td><td><code>geosonify-sky.reg</code></td><td>A SAOImage DS9 region file in ICRS: a point for each vertex, named by its label, and a line for each side, in its <code>sty=</code> colour, width and dash</td></tr>
  <tr><td>Target-cell MOC</td><td><code>geosonify-sky-target-cells.moc.txt</code></td><td><strong>The cells the points lie in, not the area a polygon encloses.</strong> A MOC is usually a coverage footprint; this one is a list of targets: one HEALPix cell per point, as an ASCII MOC (IVOA MOC 2.0) for Aladin or mocpy, at the HEALPix card's order (at most 29, MOC's limit). Use the DS9 region for the outline, or the Area MOC for the area.</td></tr>
  <tr><td>Area MOC</td><td><code>geosonify-sky-area.moc.txt</code></td><td><strong>The area a closed shape encloses</strong> (a polygon, rectangle or circle; holes are left out), as a MOC 2.0 ASCII file: whole HEALPix cells where the area is solid and finer ones along its edge, down to the order at which the edge takes about 3,000 cells (at most order 24, about 12 milliarcseconds, and never finer than the HEALPix card's order). Every cell the area touches is included, so the MOC contains the whole area. It is written in MOC 2.0's canonical form, exactly as MOCPy writes it, and has been checked against MOCPy's own coverage of the same polygons.</td></tr>
  <tr><td>Area MOC (JSON)</td><td><code>geosonify-sky-area.moc.json</code></td><td>The same MOC in MOC 2.0's JSON form: each order with its list of cells.</td></tr>
  <tr><td>Area MOC (FITS)</td><td><code>geosonify-sky-area.moc.fits</code></td><td>The same MOC as a MOC 2.0 FITS file, the form archives, Aladin, MOCPy and TOPCAT trade in, written exactly as MOCPy writes it (a binary table of cell ranges).</td></tr>
</table>
<p><strong>Showing a MOC on the sky.</strong> Below the export buttons, paste a MOC (MOC 2.0 text such as <code>5/1-3 6/40</code>, or JSON), or open a MOC file (FITS, text or JSON), and it is drawn on the sky as filled HEALPix cells under your shape, with its order, number of cells and area. <strong>Show this shape's area MOC</strong> draws the MOC the Area MOC button would save, so you can see what an archive will be sent. A large MOC seen whole is drawn at a coarser order until it fits; zoom in for its full detail.</p>
<p><strong>An area of sky in a link.</strong> A link can carry a whole area as <code>?smoc=</code> followed by a MOC 2.0 string, with <code>+</code> for its spaces, for example <code>?smoc=5/1-3+6/40</code>. It opens on the sky with the area drawn and the view framed on it, over whatever imagery the link asks for; the place becomes the area's centre, so its codes, words and sound describe that. The value is the same MOC text Aladin, MOCPy and the archives use, so it can be copied straight out of a link into them, and the Area MOC downloads work from it too. An area needs no <code>frame=</code>: a sky MOC is always ICRS. Large areas make long links, and very long ones use the <code>#?</code> form, which has no length limit. The Sky examples include a gravitational-wave alert's search region, the footprint of the Sloan Digital Sky Survey and the two possible strips of the 1977 <q>Wow!</q> signal. (A single cell is still <code>?moc=</code>, as before.)</p>
<p>A name that begins with <code>=</code>, <code>+</code>, <code>-</code> or <code>@</code> is written to the CSV with a leading apostrophe, so a spreadsheet shows it rather than running it.</p>

<h4>Display links in the sky</h4>
<p>Switch on <strong>Share as display link</strong> while the sky is showing and the Map choice is <strong>Sky</strong>. The link carries <code>frame=icrs&amp;epoch=J2000</code>, so the viewer opens on the sky with the shape drawn, and nothing in it can be moved or changed. <strong>Show measurements</strong> gives the solid angle a closed shape encloses (square degrees, arcminutes or arcseconds) and the length of its sides as angles along great circles, never in metres. <strong>Let viewer export</strong> offers CSV, DS9, the Target-cell MOC and the Area MOC, any or all of them, written in the link as <code>export=csv</code>, <code>export=reg</code>, <code>export=moc</code>, <code>export=amoc</code>, <code>export=amocjson</code> and <code>export=amocfits</code>; tick all three and the link carries <code>&amp;export=csv&amp;export=reg&amp;export=moc</code>, and the viewer shows a download button for each (try <a href="?hphexd=29EBDA955ED2~B65FAB4A723~BC257F7545E~BB916D04625~17EE8A93258E~17C2EEF32B49~15FFAEEB4719~BB916D04625&amp;frame=icrs&amp;epoch=J2000&amp;lbl=0:Alkaid&amp;lbl=1:Mizar&amp;lbl=2:Alioth&amp;lbl=3:Megrez&amp;lbl=4:Dubhe&amp;lbl=5:Merak&amp;lbl=6:Phecda&amp;sty=s4:y,w3&amp;display&amp;area&amp;export=csv&amp;export=reg&amp;export=moc">the Big Dipper as a display link</a>). On Earth the same works for GPX and KML. <code>export=gpx</code> and <code>export=kml</code> keep their meaning; an older copy of the app offers just the first format in the link, and no button at all for a value it does not know.</p>
<p>While the HEALPix grid is showing, the panel also has a <strong>HEALPix grid</strong> control: untick <strong>Show</strong> to hide it on the viewer, or slide it fainter. The slider previews on your own screen as you move it. (For your own viewing, the same control sits in the <strong>Map imagery</strong> card on the main screen, and is remembered on this device.) The link carries it as <code>lattice=</code> with a value from 0 (hidden) to 1 (as drawn), for example <code>lattice=0.4</code>; without it the grid is drawn as usual. This works on Earth display links too, when the grid is on.</p>
<p><strong>Zoom</strong> sets how close the viewer starts: <strong>Fit the shape</strong> (the default), <strong>As now</strong> (the zoom you are looking at when you copy the link) or a <strong>Level</strong> you type. The link carries it as <code>zoom=</code>, the map's zoom level, centred on the shape. In the sky the same number means the same scale: the arcseconds per pixel that the map would show of the ground at that zoom and the shape's declination, so a sky link at <code>zoom=16</code> is as close as a map of city streets. <strong>Just the sky</strong> (<code>bare</code>) leaves out the sky view's header and readouts, so the viewer sees only the sky and your shape; the imagery credit moves to a corner of the picture.</p>
</div>
</details>`
          },

          {
            id: 'sky-imagery',
            q: 'Which pictures of the sky can I see?',
            a: `<p>The sky shows the best picture available at each place, choosing in this order:</p>
<ul>
  <li><strong>Webb</strong> - press images from the James Webb Space Telescope (ESA/Webb), in near- and mid-infrared light.</li>
  <li><strong>Hubble</strong> - press images from the Hubble Space Telescope (NASA/ESA), mostly in visible light.</li>
  <li><strong>ESO</strong> - press images from the European Southern Observatory's telescopes in Chile.</li>
  <li><strong>Pan-STARRS1</strong> - a modern digital survey of the whole sky north of declination −30°, about four times sharper than DSS2.</li>
  <li><strong>DSS2</strong> - the Digitized Sky Survey, scanned from photographic plates of the whole sky taken between the 1970s and the 1990s.</li>
</ul>
<p>The press images are placed on the sky at their true position, size and orientation, so a Webb picture sits exactly where Webb was pointing, with DSS2 around it and your cells and shapes drawn on top. One picture is shown at a time, which keeps the sky light enough for a phone. They appear by themselves once you zoom in to within about three degrees.</p>
<p>While the sky is showing, the <strong>Map imagery</strong> card lists these under the buttons, the way Aerial lists its dates. <strong>Best</strong> comes first and names the picture it is showing. A source with nothing in view is marked <em>(not here)</em>. Choose one to see it on its own over DSS2, and switch between them to compare how two telescopes saw the same object. The line under the list says what the chosen source is, and the credit line on the sky names every picture on screen.</p>
<p>Comparing two is often the point. Hubble sees mostly visible light, so dust clouds show as dark silhouettes. Webb sees infrared, which passes through much of that dust, so the same clouds turn translucent and the young stars inside them appear. The Pillars of Creation and the Cosmic Cliffs in Carina show this most clearly (see the Sky examples, <em>One position, every telescope</em>). To see two side by side, tap <strong>⇆</strong> under the sky's zoom buttons: the survey you looked at before (or DSS2) appears behind a divider, which you can drag, or tap to turn between vertical and horizontal; tap ⇆ again to end it. A link carries the comparison as <code>cmp=</code> (the second survey: <code>jwst</code>, <code>hst</code>, <code>eso</code>, <code>ps1</code>, <code>dss</code> or <code>best</code>) and <code>swipe=</code> (for example <code>v50</code>).</p>
<p>A link carries the choice as <code>skyimg=</code>, with <code>jwst</code>, <code>hst</code>, <code>eso</code>, <code>ps1</code> or <code>dss</code>; Best is the default and adds nothing. Together with labels, colours and a display link, that makes a ready-made view for a class or a talk:</p>
<pre>?moc=12/…&amp;frame=icrs&amp;epoch=J2000&amp;skyimg=hst</pre>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;Where the pictures come from, and what to bear in mind</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<table>
  <tr><th>Source</th><th><code>skyimg=</code></th><th>Covers</th><th>Credit</th></tr>
  <tr><td>Webb press images</td><td><code>jwst</code></td><td>Images released on esawebb.org up to April 2025</td><td>ESA/Webb, NASA, CSA, STScI</td></tr>
  <tr><td>Hubble press images</td><td><code>hst</code></td><td>Images released up to mid-2022, about 0.08% of the sky</td><td>NASA, ESA</td></tr>
  <tr><td>ESO press images</td><td><code>eso</code></td><td>Images released up to mid-2022, about 4% of the sky</td><td>ESO</td></tr>
  <tr><td>Pan-STARRS1 DR1 colour</td><td><code>ps1</code></td><td>Declination −30° northwards, about 0.25 arcseconds per pixel</td><td>PS1 Science Consortium</td></tr>
  <tr><td>Digitized Sky Survey 2 colour</td><td><code>dss</code></td><td>The whole sky, about 1 arcsecond per pixel</td><td>STScI</td></tr>
</table>
<p>All five are served as <em>HiPS</em> (Hierarchical Progressive Surveys) by CDS, Strasbourg, which also places the press images on the sky. Where several press images of one object were published, CDS combines them, so the picture you see can blend more than one release. The DSS2 base also comes from copies held by CSIRO in Australia, ESA in Spain and MAST in the United States, so if Strasbourg is unreachable the sky still shows DSS2; the other sources simply do not appear, and nothing is credited that is not on screen.</p>
<p>A press image is made to be looked at. Its colours are chosen by the image processor, often for light the eye cannot see (Webb's are all infrared), and its contrast is stretched to show faint detail. It is a true picture of where things are, not of what you would see through an eyepiece. The surveys are processed uniformly, which makes them the better choice for comparing brightness from one place to another.</p>
<p>Which sources have a picture in view is checked with the CDS MocServer, which is sent the centre and size of the view; like a SIMBAD lookup, that position is also a place on Earth. Nothing is sent while a passphrase or obfuscation is on, because the sky view hides the position then.</p>
<p>Hubble, ESO and Webb press images are free to use in teaching with the credit above; check each provider's image-use terms before publishing.</p>
</div>
</details>`
          }

        ]
      },
      // ================================================================
      {
        id: 'comparisons',
        title: 'How It Compares',
        items: [

          {
            id: 'vs-pluscodes-w3w',
            q: "Don't Plus Codes and what3words already solve this problem?",
            a: `<p>They solve related problems, and Geosonify shares ground with both. Latitude/longitude, eastings/northings, Plus Codes and what3words are all valid ways to represent locations, and like Plus Codes, Geosonify produces hierarchical coordinates: nearby locations share common prefixes, and truncating a coordinate yields the same location at lower precision rather than a wrong one. (what3words works differently - its three words are deliberately unordered, so neighbouring squares get unrelated words and a coordinate can't be shortened.)</p>
<p>Where Geosonify differs is what that hierarchy is made of. In Plus Codes the hierarchy is expressed through a fixed alphanumeric code; in Geosonify the same hierarchical coordinate can be expressed as letters, words, colours, musical notes, QR codes, emoji, or an entirely custom vocabulary. Each representation retains the same hierarchical geography: words may suit radio communication, colour for a poster or printed tag, and music for a journey.</p>`
          },

          {
            id: 'gis-reference-grids',
            q: 'Can I see my location as a Plus Code, MGRS, UTM or national grid reference?',
            a: `<p>Yes - and they sit right alongside Geosonify's own codes as cards, so you can compare them directly. Add them from <strong>+ Add Mode → GIS</strong>. Each is a real, standards-compliant reference you can paste into other GIS tools, read over the radio, or type back in to jump to that spot.</p>
<p>The global ones work anywhere: <strong>Plus Codes</strong> (Open Location Code), <strong>MGRS</strong> (the NATO military grid), <strong>Geohash</strong>, <strong>H3</strong> (Uber's hexagonal grid), <strong>rHEALPix</strong> (the OGC-registered equal-area grid), and <strong>UTM</strong> eastings/northings. The national ones appear where they apply: <strong>NZTM2000</strong> in New Zealand, <strong>OS grid references</strong> in Great Britain, and <strong>MGA2020</strong> in Australia. There's also a <strong>Local Grid</strong> card that automatically shows whichever national grid fits your current location, falling back to UTM elsewhere.</p>
<p>Two of these are close cousins of Geosonify codes. A Plus Code is base-20 and hierarchical - every two characters refine the location 20x, exactly the principle Geosonify uses. An OS grid reference works the same way: the letters name a 100 km square and each pair of figures zooms in 10x. So the +/- buttons on those cards do the same job as Geosonify's iteration stepper - more characters, finer cell. On the plain easting/northing cards (UTM, NZTM, MGA) the +/- buttons change the rounding instead, from 10 km down to the millimetre.</p>
<p><strong>H3</strong> is different again: its cells are hexagons, and its +/- buttons step through H3's resolutions, each a seventh the area of the one before. The card shows H3's own 15-character index, the form analytics tools and databases use, so you can paste an index from one of them to see where it is, or share a link such as <code>?h3=8cda94b45a049ff</code>. Starring the card draws the hexagon on the map. H3 was built for grouping and comparing data rather than for writing places down: a finer hexagon only roughly sits inside the coarser one, so an H3 index can't be shortened the way a Geosonify code can, and its hexagons vary in size by up to about two to one across the globe. H3 is open source (Apache 2.0) from Uber; Geosonify loads it only when an H3 card or link needs it.</p>
<p><strong>rHEALPix</strong> is a cousin of the HEALPix cards, registered as a standard grid by the Open Geospatial Consortium. It unfolds the globe onto the six faces of a cube, named N, O, P, Q, R and S, and splits each square face into nine smaller squares again and again, so a cell is a letter followed by one digit from 0 to 8 per level, such as <code>S3661084362</code>. Every cell at a level has exactly the same area, and dropping digits from the end gives the larger cell that contains the same place, just as with a Geosonify code. The card follows the registered definition exactly (the WGS84 ellipsoid, with the grid's prime meridian at 50° E), so its codes match other rHEALPix software; a link looks like <code>?rhealpix=S3661084362</code>. Because its cells nest exactly, the rHEALPix card does everything the HEALPix cards do. It carries paths, areas with holes, several parts, circles, rectangles and graticules, written as a first code and then only the digits that change (<code>?rhealpixd=</code>); a <strong>cell outline</strong> link (<code>&amp;cell</code>) draws the cell itself; and <strong>Share less precisely</strong> shares an rHEALPix cell of about the size you choose while this card is in use, so the link is just the code with digits dropped. rHEALPix codes use ten characters where Base64 uses sixty-four, so its links are longer: the Port Hills hike in the examples takes about 1,700 characters instead of 1,200. On the sky, where its cells would not be equal in area, the card is hidden like the other GIS grids.</p>
<p>The rHEALPix reference library stops at resolution 15, cells 64 cm across, because its default is to go no finer than about a square metre; the grid itself has no last level. The rHEALPix card goes to resolution 631, whose cells are smaller than HEALPix order 999's. Up to resolution 15 its codes are computed exactly as the reference library computes them, digit for digit. Deeper digits come from the same projection worked in decimal arithmetic with as many digits as the depth needs (about 660 at resolution 631), using the exact formula for the authalic latitude the grid is defined by and whole-number arithmetic for the digits, so a deep code you open shows again exactly as it was sent. As with HEALPix, deep digits name the cell your position really lies in but cannot add knowledge the position never had.</p>
<p><strong>Passphrases.</strong> Most of these cards are blanked while a passphrase or obfuscation is on: they are public standards, and a scrambled Plus Code or MGRS reference would simply be a wrong one. H3 and rHEALPix are the exception for passphrases. With a passphrase set, their cards show a keyed code that is still a genuine cell of the same size, so other software accepts it and places it somewhere else; only someone with the same passphrase gets back to the right cell. A keyed rHEALPix code still drops digits cleanly: shortening it gives the keyed code of the larger cell. H3 can't promise that, because of its twelve pentagons: at each resolution up to 38 cells, out of the 842 or more there are, have a keyed parent that differs from the keyed code of their true parent, so treat a keyed H3 index as a whole. Shared links carry <code>&amp;pass</code>, so the recipient is asked for the passphrase first, as with every other card. Obfuscation blanks H3, but not rHEALPix: there it works as on the HEALPix cards, jumbling every digit before the last so that neighbouring cells look unrelated, and the jumbled code is still a genuine cell, so links mark it with <code>j</code> (<code>?rhealpixj=</code>) and other software will place it somewhere else. The keying is a frozen format, published with reference implementations in JavaScript and Python in the <a href="https://github.com/gobeirne/geosonify-app/blob/main/spec/FROZEN-GIS-PASS-V1.md" target="_blank">gis-pass-v1 specification</a>.</p>
<p>The information button on each card shows the cell size at every precision level for that scheme <em>and</em> the cell size of your currently-active Geosonify card, side by side - so you can see exactly how, say, an 8-digit Plus Code (around 14 m) compares to your alphanumeric code at a given number of iterations.</p>
<p>A note on accuracy: the projections are computed in-app and match the official EPSG definitions to the centimetre. British grid references use a standard datum transformation that's accurate to roughly 3 metres against the definitive Ordnance Survey model - perfect for mapping and navigation, but not a substitute for survey-grade tools.</p>`
          },

          {
            id: 'healpix-grids',
            q: 'What are the HEALPix cards?',
            a: `<p>HEALPix is a way of dividing the sphere into cells that all have <strong>exactly the same area</strong>, used widely in astronomy and Earth science to tile a globe without the distortion you get from squares of latitude and longitude. Geosonify offers it as a coordinate vocabulary, so you can name any location by the HEALPix cell it falls in.</p>
<p>It comes in three card forms, all describing the same HEALPix geography in different alphabets: <strong>HEALPix · hex</strong> (compact, case-free, URL-safe), <strong>HEALPix · quaternary</strong> (the raw 0-3 subdivision path), and <strong>HEALPix · base64</strong> (shortest of the three). There is also a <strong>HEALPix Matrix</strong> card that renders the hex form as a Data Matrix barcode, and <strong>HEALPix · words</strong>, which writes the same address as words you can say aloud (see <em>Words &amp; Speech</em>).</p>
<p>Like every Geosonify code, HEALPix codes are <strong>hierarchical and gracefully truncating</strong>: each character refines the cell, and dropping characters from the end gives you the same place at a coarser resolution, never a wrong place. The +/- buttons step the resolution exactly as they do on the other cards.</p>
<p>Geosonify's HEALPix has <strong>no built-in depth limit</strong>. Standard HEALPix software stops at a fixed resolution because of how computers store whole numbers; Geosonify removes that ceiling, so you can specify a cell as finely as you like - down to nanometre and even femtometre scales - and it will be represented exactly. (How precisely such a code pins down a spot on the real Earth still depends on how precise the coordinate you started from was - but the code itself loses nothing.)</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;The details - arbitrary-depth HEALPix and how we extend it - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Geosonify uses the standard <strong>HEALPix NESTED</strong> scheme, in which the sphere is split into 12 equal-area base cells and each cell is recursively quartered. A cell at order <em>k</em> is identified by its base face and its position within that face, and the NESTED index is the reference HEALPix bit-interleaving of that position. The mean cell size follows <code>L &#8776; R&#183;&#8730;(&#960;/3) / 2<sup>k</sup></code>: order 25 &#8776; 19 cm, order 53 &#8776; 0.7 nm, order 73 &#8776; 0.7 fm.</p>
<p>Reference HEALPix libraries stop near order 29 because they pack the cell index into a 64-bit integer (12&#183;4<sup>29</sup> is about as large as a 64-bit value holds). The tessellation itself has no such limit; it arises from the integer storage format. Geosonify represents the cell as <code>(face, x, y, order)</code> using JavaScript <strong>BigInt</strong> arbitrary-precision integers throughout the address layer - the hex, quaternary and base64 serializers, parent/child operations, and NUNIQ export all run in BigInt from order 1 - so there is no order-25/29 ceiling at all. The app offers orders 1 to 999, the most a three-digit <code>@k</code> order suffix can name: order 138 is about the Planck length on Earth, and on the sky, where a code names a direction, no radius sets a floor. Codes with a passphrase or obfuscation go just as deep. Both directions are done in decimal arithmetic with as many digits as the order needs (about 660 at order 999): past order 26 every digit of a code comes from that exact calculation rather than from the map's ordinary floating-point position, so no deep digit is filler, and a deep code you open shows again exactly as it was sent.</p>
<p>This follows the standard HEALPix construction <strong>exactly</strong>. The BigInt construction is a direct transcription of the reference NESTED index, and is verified <strong>bit-identical to the reference implementation (healpy) at every shared order</strong>; beyond the reference's ceiling it is the same construction continued.</p>
<p>What a deep code cannot do is add knowledge. A tapped map point or a GPS fix is known to a few metres at best; Geosonify computes its deep digits exactly from the position as given, so they name the cell that position really lies in, but they say nothing more about where you actually were. The Precision readout shows how well the source knew the place. Two people who tap the same spot will agree only down to the precision their positions actually carried, so to reproduce a deep code exactly, share the code itself.</p>
</div>
</details>`
          },

          {
            id: 'why-hierarchy',
            q: 'Why is hierarchy useful?',
            a: `<p>Because both computers and humans benefit from it, though in different ways.</p>
<p>Computers can use the hierarchy for efficient storage, routing and compression. Humans start recognising patterns.</p>
<p>Someone living in Christchurch, New Zealand, will quickly notice that many local coordinates begin with the same prefix. The same applies to word-based coordinates. In HEALPix words, most of the central city and the northern suburbs begin <code>nice barely…</code>, while Cashmere and Halswell to the south begin <code>nice banana…</code>. An emergency responder working there soon stops needing to concentrate on the first two words, and listens for the last two.</p>
<p>The hierarchy lets humans compress information in much the same way computers do. Nearby places feel related because they are related.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The details - how hierarchy enables compression - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>The shared-prefix property is exactly what Geosonify's path compression exploits. Geographically nearby points tend to share long hierarchical prefixes. A full 9-character alphanumeric code like <code>91v91qsxr</code> encodes a location to roughly 2-metre precision. A nearby point - say, 66 metres away - might encode to <code>91v91qz8d</code>. These two codes share a long common prefix: <code>91v91q</code>. The only difference is the final three characters.</p>
<p>Delta encoding exploits this directly: instead of transmitting the full second code, you only transmit what changed - <code>z8d</code>. The receiver, who already has the first code, reconstructs the second by replacing the last 3 characters of <code>91v91qsxr</code> with <code>z8d</code>. See <em>What is delta encoding?</em> for the full mechanism.</p>
</div>
</details>`
          },

          {
            id: 'coordinate-languages',
            q: 'What coordinate languages does Geosonify support?',
            a: `<p>Geosonify includes several built-in coordinate vocabularies:</p>
<ul>
<li>Alphanumeric</li>
<li>NATO phonetics</li>
<li>Emoji</li>
<li>Words, in eleven languages</li>
<li>ChromaCoord colour grids</li>
<li>Musical grids, in many scales</li>
<li>Hexadecimal</li>
<li>HEALPix equal-area cells</li>
<li>Chess positions</li>
<li>QR and Data Matrix outputs</li>
</ul>
<p>Alongside these, Geosonify can display established GIS reference grids - Plus Codes, MGRS, Geohash, H3, rHEALPix, UTM, and national grids like NZTM2000, OS grid references and MGA2020 - as cards next to its own, for comparison and interoperability with other mapping tools.</p>
<p>All of these represent the same underlying geography. They are alternative representations of the same location.</p>`
          }

        ]
      },

      // ================================================================
      {
        id: 'words',
        title: 'Words & Speech',
        items: [

          {
            id: 'why-words',
            q: 'Why use words?',
            a: `<p>Some locations need to be spoken rather than displayed. Radio, phone calls and emergencies all present this challenge, often under difficult conditions: a word may be misheard, a character mistyped, or a location copied incorrectly from one system to another. Words are easier to say, hear and write down than strings of letters and numbers, and Geosonify's word cards use lists designed to be told apart when spoken.</p>`
          },

          {
            id: 'healpix-bip39-words',
            q: 'How do the word cards work?',
            a: `<p>The <strong>HEALPix · words</strong> cards write a location as a few words, such as <code>nice-barely-parrot-need.091</code>. Each word narrows the place down, and four words pin it to a cell about 6 metres across - the same size anywhere on Earth, because HEALPix cells all have equal area. Five words reach about 14 cm, eight about 1.5 µm, and a code can run to 182 words, the deepest cell Geosonify names (order 999). Longer codes keep the checksum, but the longer the code, the fewer two-word slips it is guaranteed to catch.</p>
<p>Like every Geosonify code, the words are hierarchical. Drop the last word and you get the larger area that contains the same place, never a different place. Nearby places share their first words, so a familiar area quickly becomes a familiar prefix.</p>
<p>The three digits at the end are a <strong>checksum</strong>. They catch a word that was misheard or mistyped; they never correct it. If the <strong>📥 RECEIVE</strong> panel suggests a replacement word that fits the sender's checksum, read it back to the sender before relying on it. The <strong>✓</strong> button shows the code one word at a time, with a running checksum after each word for the sender to read out.</p>
<p>The same words work on the sky: in Sky mode they name a direction among the stars.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;The details - how words become cells - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Each word list has 2048 = 2<sup>11</sup> words, so each word carries exactly 11 bits. The first 4 bits pick one of HEALPix's 12 base cells, and every further 2 bits pick one of four equal-area children. Every two words therefore add exactly 11 HEALPix levels, and four words land exactly on HEALPix order 20.</p>
<p>An odd number of words ends halfway through a level. The region is then an exact equal-area <em>half</em> of the parent cell - two child cells side by side, about twice as long as it is wide - rather than a single child. Dropping a word always gives the containing parent.</p>
<table>
  <tr><th>Words</th><th>HEALPix order</th><th>On Earth</th><th>On the sky</th></tr>
  <tr><td>1</td><td>3½</td><td>576 km</td><td>5.18°</td></tr>
  <tr><td>2</td><td>9</td><td>12.7 km</td><td>6.87′</td></tr>
  <tr><td>3</td><td>14½</td><td>281 m</td><td>9.11″</td></tr>
  <tr><td>4</td><td>20</td><td>6.22 m</td><td>0.201″</td></tr>
  <tr><td>5</td><td>25½</td><td>13.7 cm</td><td>4.45 mas</td></tr>
  <tr><td>6</td><td>31</td><td>3.04 mm</td><td>98.3 µas</td></tr>
</table>
<p>Sizes are <em>square-equivalent widths</em>: the side of a square with the same area as the cell. HEALPix cells are curved diamonds, not squares, and the odd-word halves are longer than they are wide. Up to eight words are accepted.</p>
<p>The checksum is <code>(120 + 101·N + Σ w<sub>i</sub>·x<sub>i</sub>) mod 997</code>, where <em>x<sub>i</sub></em> is each word's position in its list, <em>N</em> is the number of words, and the weights <em>w</em> are fixed. It catches every single wrong word unless the slip happens to move the word's position by exactly 997, and it is the same in every language, because it is computed from word positions, not spellings.</p>
<p>With a <strong>passphrase</strong>, each word is shuffled by the passphrase, so the receiver needs the same passphrase to place it. The checksum covers the words as written, so a matching checksum confirms the words were copied correctly, not that the passphrase is right. With <strong>obfuscation</strong>, every word except the last is re-jumbled by the words after it, so neighbouring places look unrelated. An obfuscated code can't be shortened, and the place appears only once every word is in.</p>
<p>A single point can be shared as a link such as <code>?hpwen=nice-barely-parrot-need.091</code> (<code>hpwes</code>, <code>hpwja</code> and so on for other languages; an extra <code>j</code> marks an obfuscated code). The words, checksum, passphrase and obfuscation modes and these links are fixed permanently, so a code made today will always mean the same place.</p>
<p style="margin-top:14px;padding-top:12px;border-top:1px solid var(--ios-separator,#c6c6c8);font-size:13px;color:var(--ios-secondary,#3c3c43);"><strong>Related work.</strong> <a href="https://arxiv.org/abs/2603.29584" target="_blank" rel="noopener">StarHash</a> (T. L. Killestein, 2026) is another open system that names positions with HEALPix cells and words: three English words for each patch of sky about 3.2 arcseconds across. It deliberately scrambles the relationship between neighbouring cells, so nearby objects get unrelated names. Geosonify's word addresses were developed independently and make the opposite choice by default: they are hierarchical, so dropping words gives the containing area, with scrambling available as an option. They also take a variable number of words, come in several languages, work on Earth as well as on the sky, and carry a checksum. We acknowledge StarHash as important related work.</p>
</div>
</details>`
          },

          {
            id: 'why-bip39',
            q: 'Where do the words come from?',
            a: `<p>From the <strong>BIP39</strong> word lists, published as part of a widely used standard for writing down long numbers as words. They suited Geosonify for three reasons. The words were chosen to be easy to tell apart, and in the Latin-script lists no two words share their first four letters, so four letters are always enough to type a word. Each list has exactly 2048 words, which divides HEALPix's levels evenly. And they exist in many languages, openly published and widely tested.</p>
<p>Geosonify uses the official lists unchanged, in <strong>English, Spanish, French, Italian, Portuguese, Czech, Japanese, Korean, Simplified Chinese and Traditional Chinese</strong>. There is no official German list, so German uses the community list <em>de-2048-v1</em> from dys2p, built to the same rules.</p>
<p>When Geosonify first opens on a device, it shows the English word card, plus the card for your device's language if there is one, placed first. Every other language is under <strong>+ Add Mode</strong>. The same place has the same position in every list, so a code can be read out in one language and entered in another.</p>
<p>Chinese has not yet been tested for reading aloud: many characters share a pronunciation, so it works well in writing but may be ambiguous when spoken.</p>`
          },

          {
            id: 'checksum',
            q: 'What is the checksum used for?',
            a: `<p>Coordinates are sometimes communicated under difficult conditions. A word may be misheard, a character mistyped, or a location copied incorrectly from one system to another. Many Geosonify coordinate systems include a checksum that allows the recipient to verify that the coordinate arrived intact before attempting to use it. This is particularly useful when coordinates are relayed through multiple people or communicated in noisy environments.</p>`
          },

          {
            id: 'legacy-word-cards',
            q: 'What are the legacy word cards?',
            a: `<p>Before the HEALPix word cards, Geosonify wrote places with words on a latitude/longitude grid: 2025 words from the BIP39 lists, arranged 45 by 45, in ten languages. Those cards are under <strong>+ Add Mode → Legacy</strong> and aren't shown by default. Every code and <code>?bip…</code> link made with them will always decode to the same place.</p>
<p>The HEALPix word cards replace them because their cells have equal area everywhere, they use the official word lists unchanged, and their checksum is stronger.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;The details - the legacy grid - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>The legacy cards trim each BIP39 list to 2025 words and arrange them in a 45×45 grid, so each word contributes log₂(2025) ≈ 10.98 bits - roughly the same as two alphanumeric characters. Because the grid divides latitude and longitude evenly, cells are narrower towards the poles. The codes are hierarchical and can be shortened, and their checksum is three digits computed with CRC32C from the word positions.</p>
</div>
</details>`
          }

        ]
      },

      // ================================================================
      {
        id: 'visual',
        title: 'Visual & Machine-Readable Codes',
        items: [

          {
            id: 'chromacoord',
            q: 'What is ChromaCoord?',
            a: `<p>ChromaCoord is a visual coordinate system. A location is encoded as hexadecimal values and rendered as a colour pattern. It resembles abstract artwork while remaining machine-readable: a Geosonify-compatible decoder can recover the original location from the image. Every location produces a distinct visual fingerprint, making ChromaCoord useful in contexts where a scannable image is more convenient than a string of characters, but you don't want the result to look like a binary QR-style code.</p>`
          },

          {
            id: 'chessboard',
            q: 'What are the Chessboard cards?',
            a: `<p>The Chessboard cards render a location as a <strong>chess position</strong> - a full board of 32 pieces that looks like a real game, but is actually a coordinate in disguise. Like ChromaCoord, it presents the coordinate in a familiar visual form while remaining fully machine-readable: a Geosonify decoder turns the board back into the exact same code it came from. There are two flavours, sharing identical board mechanics and differing only in which code they portray: <strong>Chessboard</strong> (a standard Geosonify hex code) and <strong>HEALPix &middot; Chessboard</strong> (a HEALPix hex code).</p>
<p>Every position the card draws is a <strong>legal-looking, settled diagram</strong>: both kings are present and neither is in check, so it passes a chess player's glance rather than reading as a glitch. The same code always produces the same board, and the board converts back to the code precisely - including any leading zeros, which are part of the code, not decoration. Each card offers its position as a <strong>FEN</strong> string (the standard text form chess software uses - the FEN label links straight to the lichess board editor) and as a copyable <strong>ASCII board</strong>, and either form can be pasted back in to recover the location. Codes finer than a single board can hold are refused rather than silently shortened.</p>
<p>A share link carries the board itself, as that same FEN: <a href="?hpfen=NBB5/p3p1pp/2p2p2/1P2Pnn1/1pPp2PP/qbb1Q3/P1RPKPrN/k1r4R"><code>?hpfen=NBB5/p3p1pp/…</code></a> for the HEALPix board and <a href="?fen=3r4/n1Rpp3/1Q6/PNp1PpPp/ppr2Pp1/BbPB1q1P/1PnPNR2/1K1kb3"><code>?fen=3r4/n1Rpp3/…</code></a> for the standard one. Anyone can paste the position into chess software, and Geosonify opens it as the board and its location. The two boards use the same pieces for the same code, so the parameter name is what says which code a board portrays. A whole FEN pasted from a chess site works too (everything after the first space is ignored). With obfuscation on the links are <code>?feno=</code> and <code>?hpfenj=</code>. Links made before October 2026 used <code>?chs=</code> and <code>?hpchs=</code>; they still open.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;The details - how a coordinate becomes a legal chess board, and back - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p><a href="chessboard-explainer.html?mode=healpix&amp;code=95625281C9B5" target="_blank" rel="noopener"><strong>Watch it happen, step by step &rarr;</strong></a> An interactive walkthrough runs the real encoder on a code and shows every decision it makes, from the hex digits to the last king, and then reads the board back.</p>
<p>The card is a <strong>bijection between a hex string and a chess position</strong> - a reversible mapping where every code gives exactly one board and every valid board gives back exactly one code. It works in layers. First the hex string is packed into a single integer in a way that <strong>preserves length</strong>: the codes <code>96E</code>, <code>096E</code> and <code>0096E</code> are three different inputs and must yield three different boards, so the packing enumerates strings in (length, then value) order rather than collapsing to a bare number. That integer is then mapped to an arrangement of the 32 pieces using a mixed-radix <strong>ranking/unranking</strong> scheme: pawns, bishops, and the remaining material are each placed by an exact counting argument, so the integer and the board are two views of the same thing.</p>
<p>A naive version of this freezes the high-information squares - small codes leave the kings sitting on e1/g1 every time, which is the one tell a casual viewer catches. Two things prevent that. A <strong>whitening step</strong> spreads any code across the board's full capacity (a modular multiply by a coprime stride, inverted on decode), so even a short code reaches deep into the arrangement rather than hugging zero; and the layers are <strong>ordered by significance</strong> so that each piece group - including the bishops - is handed a genuinely varying digit rather than a starved one. Both steps are exact bijections, so nothing is lost, and every piece moves at the family's natural rate.</p>
<p>Keeping both kings out of check requires a separate step. Rather than filter out positions where a king is attacked (which would make the piece-counting depend on placement and break the exact capacity), the kings <strong>carry no information at all</strong>. The code determines every other piece; then the two kings are dropped onto the first pair of empty squares that are non-adjacent and unattacked, by a fixed rule the decoder can reverse by simply removing them. The kings carry no encoded data, so they can be placed deterministically on safe squares without affecting the round trip. (For full-material boards a safe pair always exists - measured at dozens of options per board, never zero.)</p>
<p>Capacity follows from the material: a single 32-piece board of this family holds about <strong>96 bits</strong>, which is up to <strong>23 hex digits</strong>. The standard Chessboard card encodes to 18 hex (nine HexByte pairs); the HEALPix card to 19. That is far more than real coordinates need - a HEALPix cell at this depth is well under a tenth of a millimetre - so the limit is comfortable, and a code too precise to fit one board is <strong>refused, never truncated</strong>.</p>
<p>When reading a board back, only positions produced by the encoder are guaranteed to round-trip, so a hand-edited or arbitrary legal position might decode to a code that re-encodes to a different board. So the scanner <strong>verifies on decode</strong>: after reading a code it re-encodes it and checks the result matches what was scanned, rejecting anything that doesn't as "not a valid card." The scanner therefore rejects a doctored board, such that a king nudged off its canonical safe square causes the board to be correctly refused rather than silently misread.</p>
<p style="margin-top:14px;padding-top:12px;border-top:1px solid var(--ios-separator,#c6c6c8);font-size:13px;color:var(--ios-secondary,#3c3c43);"><strong>Related work.</strong> Numbering chess positions with an invertible ranking - mapping integers to boards and back - is well-explored ground. The best-known example is John Tromp's <a href="https://github.com/tromp/ChessPositionRanking" target="_blank" rel="noopener">ChessPositionRanking</a>, which ranks a superset of chess positions to estimate how many legal ones exist. Geosonify's chess board codec uses the same general technique, ranking and unranking by counting, for a narrower job: carrying a code in one fixed-material family of boards. It claims no originality for the method, and makes no claim that its boards could arise in a real game. The codec was developed collaboratively by Claude and ChatGPT, to G.O'B.'s functional specification and iterative feedback.</p>
</div>
</details>`
          },

          {
            id: 'qr-datamatrix',
            q: 'Can Geosonify generate QR codes and Data Matrix symbols?',
            a: `<p>Yes. Geosonify coordinates can be embedded into standard machine-readable formats including QR codes and Data Matrix symbols. This allows locations to be attached to physical objects - geological samples, museum artefacts, survey markers, field equipment, manufactured components - in a printed symbol only a few millimetres across.</p>
<p>Any share link can also be shown as a QR code: a point, a path, a polygon, several shapes, a display link with labels, or an encrypted link. In the Output tab, tap <strong>Share as QR code</strong>. The note under the code gives its size, its QR version and how large to print it; scanning it opens the same link. A QR code holds at most 2,953 bytes, which is room for a polygon of several hundred points at metre precision, but small codes scan more easily: a few dozen points makes a code a phone reads at a glance from a field sheet or a poster.</p>`
          }

        ]
      },

      // ================================================================
      {
        id: 'routes',
        title: 'Routes, Shapes & Compression',
        items: [

          {
            id: 'routes-polygons',
            q: 'How are routes and polygons represented?',
            a: `<p>Routes are represented as sequences of coordinates. To keep them compact, Geosonify uses hierarchical delta encoding: nearby points often share long coordinate prefixes, so only the changing suffixes need to be stored rather than each full code in sequence. This reduces the size of route descriptions substantially while preserving full precision at every point. Polygons are simply closed routes - if the final point matches the first, the system recognises the geometry as an area rather than a path.</p>`
          },

          {
            id: 'holes-and-parts',
            q: 'Can a shape have holes or several parts?',
            a: `<p>Yes. A shape can be several separate parts (islands, parcels, a route in pieces), and a polygon can have holes (a lake with islands, a country with an enclave such as Lesotho within South Africa). The area leaves the holes out, they are drawn as holes, and the GeoJSON and WKT exports write them as the polygon's inner rings.</p>
<p><strong>Drawing one.</strong> In the Shape tab, with <strong>Path/Polygon</strong> chosen, draw the outer ring by tapping the map and close it on its first point. Then tap <strong>◌ Start a hole</strong> and tap round the hole; it is closed for you. <strong>＋ Start a new part</strong> begins a separate part the same way. In the coordinate list these show as a line <code>hole</code> or <code>---</code> before the points they start, so a shape can be typed or pasted too:</p>
<pre>-43.52, 172.62
-43.52, 172.64
-43.54, 172.64
-43.54, 172.62
hole
-43.525, 172.625
-43.525, 172.635
-43.535, 172.635</pre>
<p>A hole belongs to the outer ring before it. In a shape with a hole, every ring is closed for you.</p>
<p><strong>In a link</strong>, parts are separated by <code>~~~</code>, and a part that begins with <code>:</code> is a hole. Imports keep holes too: GeoJSON and WKT inner rings, and OpenStreetMap multipolygons with their inner members. A copy of Geosonify from before holes existed shows such a link's outer polygons without the holes, rather than anything wrong.</p>`
          },

          {
            id: 'geojson-export',
            q: 'How faithful is the GeoJSON export?',
            a: `<p>The Output tab exports any Earth shape as GeoJSON (RFC 7946), the format most GIS software, web maps and geojson.io read directly, and as WKT (Well-Known Text) with exactly the same geometry. A display link can offer the GeoJSON download with <code>&amp;export=geojson</code>. Going the other way, the Shape tab's <strong>Paste</strong> import takes GeoJSON or WKT text and turns it into a link, then reports how many vertices came in, how many the link keeps, the cell size, and the largest distance between any original vertex and the shape the link decodes to.</p>
<p>The file keeps every vertex exactly where the shape has it, so re-importing it changes nothing. What needs care is the edges between vertices. In Geosonify an edge is a geodesic on the WGS84 ellipsoid unless the link says otherwise: it can also be a rhumb line, or a linear edge, straight in longitude and latitude. In GeoJSON every edge is linear. On a short edge the difference is negligible, but on a long one it is not: a geodesic from Wellington to Sydney runs up to 80 km from the straight lon/lat line between them, and on a 141 km diagonal across France a rhumb line and a linear edge are 200 m apart. So the export adds points along each geodesic and rhumb edge until every straight piece is within 1 m of the true edge. Linear edges, and graticule sides (parallels and meridians), are already straight in lon/lat and are left alone.</p>
<p><strong>GeoPackage</strong> (<code>.gpkg</code>) is the usual file for map layers from QGIS, and one of the formats LINZ and Stats NZ offer. Load one with <strong>File</strong> on the Shape tab, still in its <code>.zip</code> if it came in one, and Geosonify lists what is inside. Pick a layer, find a feature by name or tick <strong>Only those on the map now</strong>, and load one feature or several. Points become a Points set, with their names as labels (up to 100). The file is read on your device and sent nowhere. Layers in degrees, NZTM2000, the New Zealand circuits, UTM, MGA, British National Grid and Web Mercator are converted; for any other coordinate system, save the layer from QGIS in EPSG:4326 first. A layer saved by the Geosonify QGIS plugin also offers the link it came from.</p>
<p><strong>Imported shapes are linear.</strong> A shape pasted or loaded as GeoJSON, WKT or a file, or fetched from OpenStreetMap, keeps its edges linear, as its source means them, so it round-trips: GeoJSON to link to GeoJSON gives back the same vertices, each to within half a cell, with nothing added. The link says so with <code>&amp;lin=*</code> (or, for a shape with only some linear edges, a list such as <code>&amp;lin=0-4,9</code>, counting edges from 0 like <code>sty=s…</code>). It sits beside the code, like the labels, so it never moves a vertex, and a copy of Geosonify from before 5 December 2026 draws the same shape with geodesic edges instead. Change the <strong>Line type</strong> on the Shape tab to draw an imported shape another way. A circle becomes a polygon with enough vertices to stay within 1 m of the true circle (at least 64), and its file records how many.</p>
<p>Two places on the globe need explicit rules. A shape that crosses the 180° meridian is cut there, as RFC 7946 asks, so Fiji or Chukotka arrives as a MultiPolygon whose parts meet along 180°. A ring that runs all the way round the globe encloses a pole; it is closed through the pole on the side of its mean latitude, and the file says which. Polygon rings are written anticlockwise. Several shapes in one link become a MultiPolygon, a MultiLineString or, if they are of different kinds, a GeometryCollection.</p>
<p>Each file carries its provenance as properties: where the shape came from (for an OpenStreetMap import, the relation or way and the ODbL licence notice that must travel with OpenStreetMap data, plus the vertex count before simplification), the grid and number of levels of the active card, the cell size that implies, the densification tolerance, and the Geosonify link it came from. Each vertex is accurate to about half a cell, and the coordinates are written to eight decimal places only so that rounding never adds error; they are no more precise than the cell. Holes are kept: a lake with islands or a park around a reservoir, imported from GeoJSON, WKT or OpenStreetMap, keeps its holes in the link (written as a part starting with <code>:</code>), in the area, which subtracts them, and in GeoJSON and WKT exports, as interior rings.</p>`
          },

          {
            id: 'display-my-location',
            q: 'Can a display link show where I am?',
            a: `<p>Yes. Every display link of a place on Earth has the standard location button under its zoom buttons. Tap it and your position appears as a blue dot, with a lighter circle showing how accurate the fix is, and the map follows you as you move, which makes a shared route usable for finding your way. Drag the map to look elsewhere and it stops following; tap the button again to come back to yourself, and tap it once more to turn your location off.</p>
<p>Your browser asks for permission the first time. Your position is used only to draw the dot on your own screen: it is not sent anywhere and never becomes part of the link. Adding <code>&amp;gps</code> to a display link shows the dot as soon as it opens, without moving the map.</p>
<p>A display link also has <strong>↓ Export</strong>, which downloads the shape (GPX, KML, GeoJSON or WKT on Earth; CSV, DS9 or a MOC in the sky), and <strong>Make your own</strong>, which opens it in the full app to change it or start from it. An encrypted display link carries on into the app without the place ever appearing in the address bar.</p>`
          },

          {
            id: 'share-less-precisely',
            q: 'How do I share a place without giving it away exactly?',
            a: `<p>For a nest, a rare plant, an archaeological find or a home, use <strong>Share less precisely</strong> on the Output tab. Choose a size (about 100 m, 1 km, 10 km or 100 km) and copy the link. It carries only the HEALPix cell of that size that contains the place, and it opens showing that cell's outline, so the recipient sees the area, not the spot. The exact place is not in the link, so it cannot be recovered from it or from anything exported from it; an exported GeoJSON file is the cell's outline, labelled as generalised.</p>
<p>HEALPix cells at one level all have the same area, wherever they are on Earth, so "about 1 km" means the same uncertainty in Fiji as in Finland. Remember that the cell still says roughly where the place is: choose a size large enough for what you are protecting.</p>`
          },

          {
            id: 'labels-colours',
            q: 'Can I name points and colour the sides of a shape?',
            a: `<p>Yes. A link can carry a <strong>label</strong> for any point of a shape, and a <strong>colour</strong>, <strong>width</strong> or <strong>dash</strong> for any point or side - the names of the stars in a constellation, say, with the two Pointers drawn in yellow. Labels and colours ride beside the code, never inside it, so they never change where a code points, and a link without them means exactly what it always did.</p>
<p>Type them in the <strong>Labels &amp; colours</strong> box on the Output tab, one per line, written just as they appear in a link. They are drawn on the map and on the sky, and they follow their points when you reverse or simplify a path. They also go into the exports: GeoJSON, KML and GPX on Earth, CSV and DS9 on the sky. When a GeoJSON or GPX file exported from Geosonify is imported again, its labels and colours come back with it.</p>
<p>Two of the Sky examples show what this is for. <a href="?hphexd=01DA08C76E9C~d9AA1C745BB8B95D1A4F8B25B5402~dACFDD8560CD~d8F66EF94CC916E2214FEA8545E53BC70E&amp;frame=icrs&amp;epoch=J2000&amp;lbl=0:Matariki&amp;lbl=1:P%C5%8Dhutukawa&amp;lbl=2:Tupu%C4%81nuku&amp;lbl=3:Tupu%C4%81rangi&amp;lbl=4:Wait%C4%AB&amp;lbl=5:Wait%C4%81&amp;lbl=6:Waipuna-%C4%81-rangi&amp;lbl=7:Ururangi&amp;lbl=8:Hiwa-i-te-rangi&amp;sty=p0:y,w3"><strong>Matariki</strong></a> names all nine stars of the cluster, with Matariki itself in yellow. <a href="?hphexd=7C2510C176BF~8=13C97AB41E518351609A6F82638EDCAD6E1C153EC518D435D20F14B8&amp;frame=icrs&amp;lbl=0:1888%20Harvard%20plate&amp;lbl=1:1916%20Barnard&amp;lbl=2:1950&amp;lbl=3:1991%20Hipparcos&amp;lbl=4:2016%20Gaia&amp;lbl=5:2050%20(projected)&amp;lbl=6:2075%20(projected)&amp;lbl=7:2100%20(projected)&amp;sty=p0-1:y,w3&amp;sty=p3-4:y,w3&amp;sty=p5-7:c,dash&amp;sty=s4-6:c,dash"><strong>Barnard's Star, 1888–2100</strong></a> follows the fastest-moving star in our sky across 212 years: the years it was photographed or measured (a Harvard plate in 1888, Barnard's own plate in 1916, Hipparcos, Gaia) in yellow, and the years still to come dashed in cyan. Every point, past and future, is the same calculation: the Gaia DR3 position and motion carried to that date, including the star's motion towards us. The past points mark the dates of those observations; they are not positions measured from the old plates. Because each point is a different date, that link carries no single <code>epoch=</code>: the dates are in the labels. A straight-line calculation would be about 10 arcseconds out by 1888, two hundred times the size of the cells in the link.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">&#9656;&nbsp;The details - lbl= and sty= - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Two parameters, each repeatable:</p>
<pre>lbl=&lt;i&gt;:&lt;text&gt;                        a label on point i
sty=p&lt;i&gt;[-j]:&lt;colour&gt;[,w&lt;n&gt;][,dash]   points i to j
sty=s&lt;i&gt;[-j]:&lt;colour&gt;[,w&lt;n&gt;][,dash]   sides i to j</pre>
<p>Points count from 0, in the order the link's points decode, straight through every part of a multi-part shape. Side <em>i</em> joins point <em>i</em> to point <em>i</em>+1. A colour is one letter - <code>r</code> red, <code>o</code> orange, <code>y</code> yellow, <code>g</code> green, <code>c</code> cyan, <code>b</code> blue, <code>v</code> violet, <code>m</code> magenta, <code>p</code> pink, <code>n</code> grey, <code>k</code> black, <code>w</code> white - or six hex digits without the <code>#</code>. <code>w</code> sets a width in pixels from 0.5 to 12, and <code>dash</code> draws the line dashed. For example, <a href="?hphexd=29EBDA955ED2~B65FAB4A723~BC257F7545E~BB916D04625~17EE8A93258E~17C2EEF32B49~15FFAEEB4719~BB916D04625&amp;frame=icrs&amp;epoch=J2000&amp;lbl=0:Alkaid&amp;lbl=1:Mizar&amp;lbl=2:Alioth&amp;lbl=3:Megrez&amp;lbl=4:Dubhe&amp;lbl=5:Merak&amp;lbl=6:Phecda&amp;sty=s4:y,w3&amp;sty=p4-5:y">the Big Dipper with its stars named and the Pointers in yellow</a>:</p>
<pre>?hphexd=…&amp;frame=icrs&amp;epoch=J2000&amp;lbl=4:Dubhe&amp;lbl=5:Merak&amp;sty=s4:y,w3</pre>
<p>The rules are strict, so a label can never disturb anything else in a link:</p>
<ul>
  <li>An entry that cannot be read is ignored on its own; the rest of the link still applies.</li>
  <li>A label is plain text, at most 60 characters. Control characters, invisible characters and the characters that reverse the direction of text are removed, so a label cannot reorder or hide what is around it.</li>
  <li>Labels are always written with full percent-encoding, so a <code>+</code>, <code>#</code>, <code>&amp;</code> or space in a label stays in the label.</li>
  <li>When the shape changes, a label stays with its point: reversing a path renumbers it, and a label whose point is removed is dropped rather than moved to another point. A coloured run of sides stays coloured when points inside it are removed.</li>
</ul>
<p><strong>In exported files.</strong> Each format says it in its own way:</p>
<ul>
  <li><strong>GeoJSON:</strong> the shape is the first feature, unchanged. After it, each labelled or coloured point is a Point feature, with the label as <code>name</code>, its number in the link as <code>geosonify_index</code> and its colour as <code>marker-color</code>. Each run of sides in one style is a line with <code>stroke</code>, <code>stroke-width</code>, <code>dash</code> and <code>geosonify_sides</code> (such as <code>4-9</code>). The colour names are the common <em>simplestyle</em> ones that geojson.io and many web maps read. In QGIS, each one is a field you can style by.</li>
  <li><strong>KML:</strong> a placemark for each labelled or coloured point, and a coloured line for each run of sides, which Google Earth draws as they look in Geosonify.</li>
  <li><strong>GPX:</strong> a waypoint for each label. GPX has no colours, so they are left out.</li>
</ul>
<p>Importing reads them back. In a GeoJSON file, the label and colour features are matched to the shape's points by position, so they don't become extra parts of the shape. In a GPX file, a named waypoint labels the nearest point of the track, if one is within 20 m. That works for any GPX file, so a walk's waypoints, such as a car park or a hut, become labels. Simplifying on import always keeps the labelled points, the coloured points and the ends of each coloured run. A link that already carries its own labels and colours keeps those instead of the file's.</p>
<p><strong>Privacy:</strong> labels and colours are not hidden by a passphrase or by obfuscation - they travel as plain text beside the code, and a label can say more about a place than its code does. With <strong>Hard encrypt URL</strong> on, they go inside the encrypted blob with everything else.</p>
</div>
</details>`
          },

          {
            id: 'rectangles',
            q: 'What about rectangles?',
            a: `<p>A great many real-world areas are rectangles: property boundaries, paddocks and fields, survey plots, building footprints, car parks, exclusion zones. Storing one as a four-point polygon works, but it wastes space - four full coordinates to describe a shape that only has a few degrees of freedom. So Geosonify treats the rectangle as a shape in its own right, with its own compact notation.</p>
<p>Drawing one is easy: click <strong>three corners</strong> and Geosonify auto-completes the fourth. Three corners are all a rectangle needs - the fourth is wherever it must be to close the shape - so you never have to place it by hand.</p>
<p>Under the notation, a rectangle is just three numbers: which way it is turned, how long it is, and how wide it is. Those three numbers can be written four different ways - as plain readable text, as two compact code styles, or as emoji - and all four describe exactly the same rectangle. All four notations describe identical geometry.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The four ways to describe a rectangle are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<h4>The three numbers</h4>
<p>Every Geosonify rectangle reduces to a centroid plus three values:</p>
<ul>
  <li><strong>Angle</strong> - the bearing (0–359°, clockwise from north) along which the rectangle's <em>long</em> axis points.</li>
  <li><strong>L</strong> - the length of the <strong>long</strong> side, in metres.</li>
  <li><strong>S</strong> - the length of the <strong>short</strong> side, in metres.</li>
</ul>
<p>The centroid lives in the part of the URL before the <code>~</code>; the rectangle suffix carries only these three values. From them, the app rebuilds all four corners geodesically - it walks half the long side along the angle and half the short side perpendicular to it, then mirrors to get the opposite pair. This is also how the three-corner drawing works in reverse: the three corners you click are fitted to the best centroid, orientation and side-lengths, and that fitted <code>(angle, L, S)</code> triple is what gets encoded.</p>

<p>We'll use the <strong>Parthenon</strong> as the running example. Its rectangle is <strong>257°</strong> orientation, <strong>70 m</strong> long side, <strong>31 m</strong> short side. Here is that exact same rectangle in all four notations:</p>

<h4>1. Raw - human-readable</h4>
<pre>~257deg_70m_31m</pre>
<p>Reads exactly as written: angle <code>257deg</code>, long side <code>70m</code>, short side <code>31m</code>. In high-precision mode the angle can carry decimals (e.g. <code>257.41deg</code>). It is the most legible form and the longest.</p>
<p>Units are flexible too. Lengths can be written in millimetres, centimetres, metres or kilometres, and the unit is just a label on the same underlying distance - so the same side can be spelled whichever way reads best. <strong>Singapore</strong>'s rectangle is <strong>256.5°</strong>, a <strong>50,700 m</strong> long side and a <strong>26,100 m</strong> short side, and these two are the identical shape:</p>
<pre>~256.5deg_50700m_26100m
~256.5deg_50.7km_26.1km</pre>
<p>Both parse to exactly the same metre values; <code>50.7km</code> is simply a tidier way of saying <code>50700m</code>. When Geosonify generates a code it picks a sensible unit automatically, but either spelling decodes to the same rectangle. Note that Singapore's sides are both well over 1000 m, so this rectangle has no base64url form (see below) - it lives only in raw and base36.</p>

<h4>2. Base36 - compact variable-length</h4>
<pre>~751Y0V</pre>
<p>The same three numbers, each written in base-36 (digits <code>0–9</code> then <code>A–Z</code>). For the Parthenon, reading it in pairs: <code>75</code> → <strong>257°</strong>, <code>1Y</code> → <strong>70 m</strong>, <code>0V</code> → <strong>31 m</strong>. The angle is always two characters. Each length is two characters too when it's small enough to count directly in metres (up to 1295 m), which is why the Parthenon's sides need no special markers.</p>
<p>Longer distances use two kinds of marker. Counting a continental distance in raw metres would need many digits, so base36 lengths can switch to a coarser unit and can grow extra digits when needed:</p>
<ul>
  <li><strong><code>!</code> + one digit - a unit switch.</strong> It means "the number that follows is counted in this unit, not in metres." The digit is a resolution code: <code>!6</code> = kilometres (×1000 m), <code>!5</code> = ×100 m, <code>!4</code> = ×10 m, and finer codes exist for centimetres and millimetres. Without a <code>!</code>, the number is plain metres.</li>
  <li><strong><code>.</code> - a digit-count spill.</strong> A length normally uses two base-36 characters; each leading <code>.</code> adds one more character, so the value can exceed 1295 in its chosen unit.</li>
</ul>
<p><strong>Cuba</strong> shows the unit marker in action. Its rectangle is <strong>107°</strong>, a <strong>1170 km</strong> long side and a <strong>270 km</strong> short side:</p>
<pre>~107deg_1170km_270km
~2Z!6WI!67I</pre>
<p>Reading the compact form: <code>2Z</code> → angle <strong>107°</strong>; then <code>!6</code> announces kilometre units and <code>WI</code> → 1170, giving <strong>1170 km</strong>; then <code>!6</code> again for kilometres and <code>7I</code> → 270, giving <strong>270 km</strong>. Switching to kilometres keeps each side at just two digits instead of the seven it would take to write 1,170,000 metres directly. Because of the unit switch and digit spill, base36 has no fixed ceiling - it scales from millimetres to continental distances - which is exactly why the only-fixed-size base64url form below can't always be used.</p>

<h4>3. Base64url - smallest fixed-width</h4>
<pre>~gIjA-</pre>
<p>The tightest form. All three values are bit-packed into a single 29-bit integer laid out as <code>angle (9 bits) | L (10 bits) | S (10 bits)</code>, then written as exactly <strong>5 characters</strong> from the URL-safe base64 alphabet (<code>A–Z a–z 0–9 - _</code>). Decoding <code>gIjA-</code> recovers angle <strong>257</strong>, L <strong>70</strong>, S <strong>31</strong> - the same Parthenon rectangle.</p>
<p>There is one limit worth keeping in mind: because L and S each get only 10 bits, this format only works when <em>both</em> sides are <strong>under 1023 m</strong>. If either side is longer, the base64url form can't represent it and Geosonify falls back to base36 or raw, which have no such ceiling.</p>
<p><em>(One implementation detail worth noting if you ever decode these by hand: a 29-bit value isn't a whole number of 6-bit base64 characters, so the encoder left-pads it by one bit to reach 30 bits = 5 characters. To unpack, decode the 5 characters to a 30-bit integer and shift right by 1 before reading the angle/L/S fields. Skip that shift and the numbers come out wrong.)</em></p>

<h4>4. Emoji - pictographic</h4>
<pre>~🕤🚃⛵</pre>
<p>The same packing idea as base64url, but the "digits" are drawn from Geosonify's emoji alphabet instead of base64 characters. <code>🕤🚃⛵</code> is the Parthenon rectangle as three emoji, each standing for a chunk of the packed value and decodable straight back into the angle-and-two-sides triple. It trades raw character count for something glanceable and memorable while carrying identical geometry.</p>

<table>
  <tr><th>Notation</th><th>Parthenon</th><th>Form</th><th>Length limit</th></tr>
  <tr><td>Raw</td><td><code>257deg_70m_31m</code></td><td>Readable text</td><td>None</td></tr>
  <tr><td>Base36</td><td><code>751Y0V</code></td><td>Variable-length</td><td>None (spills)</td></tr>
  <tr><td>Base64url</td><td><code>gIjA-</code></td><td>Fixed 5 chars</td><td>Each side &lt; 1023 m</td></tr>
  <tr><td>Emoji</td><td><code>🕤🚃⛵</code></td><td>Fixed (emoji)</td><td>Each side &lt; 1023 m</td></tr>
</table>
<p>All four are losslessly interconvertible, because underneath they are the same centroid plus <code>(angle, L, S)</code>. Choose raw when readability matters, base36 for a compact number with no size ceiling, base64url for the shortest fixed code within the 1023 m limit, and emoji when you want it to be glanceable.</p>
</div>
</details>`
          },

          {
            id: 'graticules',
            q: 'What is a graticule?',
            a: `<p>A graticule is a box whose edges follow the lines of latitude and longitude - the parallels and meridians themselves - rather than being tilted at an arbitrary angle. It is defined by angular extent pinned to that grid: so many degrees of longitude wide, so many of latitude tall, around a centre point, so it needs no rotation angle. That is what sets it apart from a rotated rectangle, which is defined by metric side lengths that could sit anywhere on the globe. Map grid squares, administrative bounding boxes and many regional outlines are naturally graticules.</p>
<p>Because meridians converge toward the poles, a graticule is usually not a true rectangle on the ground: both side edges span the same degrees of longitude, but the pole-ward edge covers less distance than the equator-ward one, so the real footprint is a slight trapezoid. A full coordinate gives the centre point first - as a hierarchical code or as raw coordinates - then a double-tilde (<code>~~</code>), then the two spans. Those spans can be angles or a mix of angle and distance, whichever describes the box most naturally: Colorado is almost exactly <strong>7 degrees</strong> of longitude by <strong>4 degrees</strong> of latitude, written <code>~~7deg_4deg</code>, while South Australia pairs an angular width with a metric height as <code>t1fcio60c~~12deg_1341km</code>.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The details - angular and metric graticules - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>A graticule is a centroid plus two spans: an east–west longitude span and a north–south latitude span. There is no orientation field, because the box is locked to the lat/lon grid. The <code>~~</code> double-tilde prefix is what distinguishes a graticule from a rotated rectangle (single <code>~</code>) in a coordinate string.</p>

<h4>Fully angular</h4>
<p>When both spans are clean angular values, the graticule is written as two angles. <strong>Colorado</strong> is <code>~~7deg_4deg</code> - 7° of longitude by 4° of latitude. Sub-degree spans can use arcminutes (e.g. <code>20'</code>) instead of fractional degrees, whichever comes out cleaner. Angular spans are natural for boxes that follow the map grid, and they don't depend on where on Earth the box sits.</p>

<h4>Mixed angular + metric</h4>
<p>Longitude lines stay a fixed number of degrees apart, but the ground distance between them shrinks toward the poles - so a degree of longitude is not a fixed number of metres. A graticule can therefore mix units: an angular longitude span paired with a metric north–south extent. <strong>South Australia</strong> is <code>~~12deg_1341km</code> - 12° of longitude wide, and about 1341 km tall north-to-south. The latitude side is given in distance here because that reads more naturally than a fractional degree.</p>
<p>Internally, the north–south distance and a latitude span are interchangeable at roughly 111,320 metres per degree of latitude (latitude degrees being very nearly constant in ground length, unlike longitude). When a metric north–south extent happens to correspond to a clean angular value within tolerance, Geosonify will prefer the tidier angular spelling; otherwise it keeps the metric form.</p>

<h4>Compact and emoji forms</h4>
<p>Like rectangles, graticules also have base36, base64url and emoji encodings of the same two spans. In the example sets you'll see South Australia as <code>~~💗💜🔗❎🐡</code> and Colorado as <code>~~🧰🦮🤲📺</code> - the same boxes as their text forms, just spelled in emoji. The base64url graticule form uses a wider bit budget than the rectangle form (it has no rotation field to store and must cover continental spans), so its size limits are far larger than the rectangle's 1023 m per side.</p>

<table>
  <tr><th>Example</th><th>Notation</th><th>Longitude span</th><th>Latitude span</th></tr>
  <tr><td>Colorado</td><td><code>~~7deg_4deg</code></td><td>7° (angular)</td><td>4° (angular)</td></tr>
  <tr><td>South Australia</td><td><code>~~12deg_1341km</code></td><td>12° (angular)</td><td>≈1341 km (metric)</td></tr>
</table>
<p>Unlike a rectangle, a graticule has no orientation angle. A rectangle stores orientation + long side + short side; a graticule stores width + height around a grid-aligned box.</p>
</div>
</details>`
          },

          {
            id: 'what-is-delta',
            q: 'What is delta encoding?',
            a: `<p>When you share a single location, the code is self-contained. But when you share a path or polygon - a route, a perimeter, a patrol area - you could have dozens or hundreds of points, each requiring a full code. Delta encoding is the compression scheme Geosonify uses to make multi-point shapes substantially more compact. For example, <a href="?b64dr=MqS9R69O~d4ZKPIZJa9ZIB1YX1s~d3W9WeMueSddXUdNYdasd_UlXOmqt~d4Zoi9ZxiVZ5FfhKUR~d3K_6T3wclHlGgnYjnzq~d4iwIAiwkiixwYi5BFi5idqBFL~d3JXMKqgK9xTp_bWvkbYk2htWQvYt~d4roAc~d3hYiZfeE8hNtSWOHWW1U1Vlgfmicnyj~d4zDnbzaBCyePFy2Mcy_Ud~d2rozWdb~d47JbZ7Juh7Liez7fAzh8ozS2izEqkr2TbrvTVsgdwsa0asjgrssjNs3E9txfzt-wYu8KT~d39JFvSfXYjXNjPkBWJUFVg~d4mdtomFlle936e-KQe203~d5-RhV_~d3xDzyJ4iDvPV9~d4LGqFLHpGMIHdMMQ7MMEzMFnoMHrYNFLDNeiKNu08VfwIdGv7dPZZde95e4Y2lHIflHzze43Aey1Le0Lie2JKf4BfnCdo~d3LHtNR4OR2~d5_gIJo~d4gCh7Y8Z1YuS8Rl2wRfa3SJ28SrdKaWjPjBdqrFM6j2Wsjv5ijvsjkgnjkaaZkTWtdwzRdWT2W52gWziyW0izecxAnRTr~d3R_ea_PsiX-af~d6T4oIIg~d3I-HaBOb0h~d4p555w_3n5DNX5FPuy55hy8qF6s-E~d6bACF4w~d3MnhVgpdAYcn0kPZsX71Ah9Jq~d4D6gpD9_jMAcrMCj4MMGhMOWjNKjv~d3Sm2TZxKm9Mt-~d6T4-Zsk~d4-R0a-BpOdjo4dafqdLYsdDZndDOEV9qWV-LaV3qeWpukWk2GXJ9mXKyRXLSiXD-3P92qP3um~d55Io7v~d3h_mjC9VwOPpd~d4JIGeJDWNJPwNaTU1as-SiF81iO41iW41i2PRi_IOqHBYqn17raaurUs8rXMtsKGQsEzBk-_el6LJlz5Vlu2xmoE_miYBmEyyemawW_SJ~d334Cv7zvQfnzznigf0SfPNWW_WOFO8mHYv~d4O2MZOmNzOVdIONrKOFqbOFQ0G8_Y~d380b0oLrmuU2rNAmFKN~d5x-94U~d4-6k3-4Om938D92bC9sUD9a--qGmqZ9aHZs5mZjbrZaG7QHoBSOeoSPAMSEyUK0Wv~d3l2BuLkm1olXtO-3Gvy~d4C-9VCl5bCcqk~d5p6x2R~d46gUs6YTky5AHoP_bomLToCDMg65l~d5onvcP~d39nziD1akwaNS~d4fu4F~d2iQMnHP~d3n67vGU~d5pYoAO~d3gytK6JKXkLDSD_FE_GNPjGK2~d5oXXwk~d3erfeZLP5S~d4Pyb3PxHCOWBEG7htOCe0~d3CuvC3-Kl9KslZ2bhbYhwqoUp~d4Nvvx~d3v5r2Cnt96t7utwtrFlrzFr7AzBByHDyG76SXwLwwK4wiI~d4M_fC~d32J22Cju4c2A5cPejL_JL3I29It3IaH~d4LHrrD9lHLNY5KWNv~d2FHCdK-~d4JeJkJNYsJMAgB0rhBcFGBUNO~d5g59AB~d30vk0bEsplsCPkfcclmE2aNSeOp_PxgH4jG8rG5nF3pFjIFRhEHt~d4x8uo~d301-0EGsTZj3EjTvb4hajZ~d4p6Sn~d36Epyt9yPwq3SqfIi27idpiDkR1sJoS~d4h47wg3VD~d3m3Cmf7VnKNADGBJOGY~d4Zq4hZy1IZ7IiZWusZfg2Zn25iBMKikQUisEHik2qikmPiO6Vbw2dbqtscQpiTN2mTNWJLs3v~d3cfSdMaVroVwKN4S~d5Y7rso~d47bod7KQWz4HbydV1yVG9yFBNqZq6qgdCpevsh8zphqY5gf2CYzr3Yy3sYgCz~d6SfWXLBSfXJYs~d3KDxE4nE_2Hs5~d6TYQBYbTYBYcSTQ5EaS~d4xcczxEh4pjwEgflqgGiVY1dKYkjzYg9S~d6SXflB7~d4fqS6eufV~d3acQZYFYxko2EwO6wju~d4d-WWd1x2d0_nd8-HlEUOlEhFd6VXdyw_dwWacv6T~d3um1uQGsFmjw6ischCfY9P~d4bfdZ~d3W_hW0CWpMVtES__aQPYmA~d4amFpaelgaeXHbQi3~d3RA5J7DLRFD2GEY0EBH~d4T8Bq~d30YtrvqrHoj2tb8SbSzS3fK1SCpI~d4LxiZ~d3xJkqAbZHbSBSKddKG1CWo~d4D7ab~d3rc2bjdaNL~d5Pyt7I~d4zEJMrz6drqz5rh37qvNuqucmqtRsqpUoqoM8pkWqpjeJpjStpa9vpYJaw38Fx5Hj5JW-~d3hFYpKAp7H~d5XB43e~d29I4t~d4IGSk~d3LMPJHXIqT~d5WPO9B~d3BZlJiARz4ZcCqTZ7Q7~d4XLb0filcfYPmeX6jeYvNdflD~d3e2Od3kdqJcNxTlbTQTSR0~d4cfOOceIzcciWcawdcYuIbVH-bQVXiP5CiuRMqEyOqMwlqjW8qiYzqhtep_0zxHTN~d3PTGXl4Xs9Xx-eXEe2VmmnuGqulo2C182R~d45Ea6~d3E5ZMgpTuNT-qjeNj2VzKXzqX7WS~d5eBEhD~d3UsCdAylyztvJu6U29I-XN~d4KAcWKTxxK1K_SNTQSuQiSkxwShqAS4WFRcoORRrZQXSSQNW9I8xMIyY4IpQM~d5dPnRh~d3UwpTwsRn5QPY~d4OPHROGSVG8pEGqY3F8NDNKziNhYyM_ggUTMjUZH3TfuNTmNjT1APTyv8Tx2MS3GXS_7BanTGjKTCjKXwjE3fjGDLjHUXc4ir~d3ypezgbr1wf5XnqMvVn~d4dw5GlJxxlhsttx5Ct4bN0XeS0f8D02wM09eC8FNV~d3d7ksDb09e~d5lElbZlMELI~d3B61JaAJyyy2J7wg~d4UDYjULoQUaGncapHcxNecwEQcwjFcxtUkJl0kZk-kpy1k4m_sBPosL9usjxw0SVv0Sj28CsN8c6F8lV2~d5tFD6b~d4FVQPFVmDGpKgG95NOE5UOTpFVOZ6VrRJdISacXpKyXuoye97ymaIywSsywpi6Ixi5eh65mQo5uyM~d51BCH8~d4BCmABSFZJA8eJQ1JJgvIJpY0JwnwQPxOQXJ_QXrGQX1XRQhy~d3Jk6CxaCyACyfLLbjSzjeOko_~d4ZDVcZTA_ZayUZpG8hmiEhvJLiw_MqAvRpO8ppl7Apy2CwfSG~d3nnj3vp_bG_Q81lv16K~d44Eor~d3LzuroqyNnyzn~d59ACzw~d3B_HJE-In5Qk_YI6~d58HeaE~d3dIOKeMB-TIQz~d4GWGnGlACGlwXGk0fGkVUGJp6NGUgNHw-OIaR~d3JDjDQTDqULScSfNamMi_1zlg8OF8X1~d4WHQBXJwW~d3ROMSLrTxNbKwbawb5wiPuiWYirkqSJqxl6dD61z~d4fCE-fChyfKMIX0t3~d59YJJ1~d3RRwSlPTu4TedTKRLp4CwfBlBBfY~d4Q6i7~d36LYyyTxDfY8KT5dT9XjFKzH07uP~d4YGzHYGnIYPDjYH_hZAxSZAalRw6H~d3oUhgbsYyKYjqYmSiJAykZzUo7tk69O">a Base64 delta-encoding of the 862-point Berlin Wall polygon</a> is 73.3% smaller than the <a href="https://commons.wikimedia.org/w/index.php?title=Data:Berlin_Wall.map&action=raw">5-decimal-place raw coordinates</a> while improving coordinate quantization from approximately 0.68 m × 1.11 m to 0.18 m × 0.15 m.</p>
<p>It's a simple idea: Nearby points share long prefixes, so Geosonify transmits the first code in full and then only the part of each subsequent code that changes.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The full delta-encoding details are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Take two codes 66 metres apart: <code>91v91qsxr</code> and <code>91v91qz8d</code>. Six characters in, they're identical - only the last three differ. Instead of transmitting the second code in full, delta encoding sends only what changed: <code>z8d</code>. The receiver replaces the last 3 characters of the previous code with that suffix and recovers <code>91v91qz8d</code> exactly.</p>
<p>The format looks like this:</p>
<pre>91v91qsxr~z8d~trv~ropf~1x1a2~…</pre>
<p>The first code is transmitted in full. Each subsequent tilde-separated segment is a suffix delta - just the characters that differ from the previous code, always from the right. The receiver reconstructs each full code by taking the appropriate prefix from the previous code and appending the delta.</p>

<h4>Gear changes</h4>
<p>The number of characters that need to change between consecutive points is not fixed. Points very close together might differ by only 1 character (a "high gear" - many points sharing a long prefix). Points further apart might differ by 4 or 5 characters (a "low gear"). If all your waypoints are clustered in a small area, almost every point shares the same long prefix and deltas are tiny. If you have a transcontinental route, gear may change frequently.</p>
<p>Geosonify handles this with a self-describing gear header in the delta stream. Rather than assuming a fixed delta width, each gear run is prefixed with a header indicating how many characters each delta in that run occupies. A <code>d</code> followed by a single hex digit means the deltas in this segment are each that many characters wide: <code>d3</code> = 3 characters each, <code>d4</code> = 4. If the gear value requires two hex digits (16 or above), two <code>d</code>s precede two hex digits: <code>dd10</code> = gear 16. The number of <code>d</code>s always equals the number of hex digits that follow, so the decoder always knows exactly where the header ends and the payload begins.</p>
<p>A real example - 54 full codes compresses to a gear-change stream:</p>
<pre style="font-size:0.8em;word-break:break-all;">91v91qsxr~d4qz8dqtrvropfx1a2x2tzx3qprybix5e9y07dx5lkrziesipt~d3j1ojrsk7rkf4kt1qfyq8zr86m7rhrp~d4t6si~d3d1b8jkksglr7m2obn05yz~d52iuux1nyb9~d3tousmzklmk02edd~d4hm2mhgu8~d2wnm8~d526opn~d3odnkz4fljabi~d40y420snd0myw0hi00s4i6ah06aoh6fr0</pre>
<p>Reading this: the first code is <code>91v91qsxr</code>. Then <code>d4</code> announces a run of 4-character deltas - <code>qz8d</code>, <code>qtrv</code>, <code>ropf</code>, <code>x1a2</code>, <code>x2tz</code>, <code>x3qp</code>, <code>rybi</code>, <code>x5e9</code>, <code>y07d</code>, <code>x5lk</code>, <code>rzie</code>, <code>sipt</code> - 12 points from a single gear-4 run. Then <code>d3</code> announces 3-character deltas for the next cluster, and so on. Each gear change is introduced by a new <code>d</code>-prefixed header; everything between headers is concatenated payload at a fixed width.</p>
<p>54 full codes × 9 characters = 486 characters. The delta-encoded form is around 160 characters - roughly 67% compression, achieved entirely from the prefix-sharing structure of geographically clustered points.</p>

<h4>How gear is chosen</h4>
<p>The encoder uses dynamic programming across the whole path to find the gear-run partition that minimises total encoded length, including the overhead of each gear-change header. Each gear-change header introduces overhead, so the DP weighs whether breaking a run and changing gear saves more than the header costs. The decoder doesn't need to know any of this - it just reads whatever headers appear.</p>
<p>The encoder always tries all three formats - fixed-width, variable-width tilde-separated, and gear-change - and picks the shortest one that reads back exactly as written. That check matters because the formats are told apart by their shape alone: a run of plain deltas can begin with something that looks like a gear header, and would then be read as one. Any candidate that would decode to different points is set aside, so a short path occasionally comes out a few characters longer than it could have been. For short paths or paths with inconsistent prefix lengths, simple tilde-separated variable-width deltas sometimes win over gear-change.</p>

<h4>What delta encoding doesn't do</h4>
<p>Delta encoding is <strong>lossless</strong>. Every point in the path is encoded to full precision - nothing is approximated or averaged. The first code carries the full location, and every delta reconstructs the full code for its point. Truncating a delta stream loses the trailing points but leaves the earlier ones intact and fully decodable.</p>
<p>Delta encoding replaces the end of one code with the end of the next, so it suits cards whose codes keep one length: Alphanumeric, Base64, HexByte, HEALPix, rHEALPix and nearly all emoji. NATO words and musical notes vary in length. Geosonify reads each path back before sharing it, and if a card cannot carry the path exactly it uses Base64 instead and says so. Paths on the BIP39 and HEALPix word cards always use Base64. Single places, sets of points, circles and rectangles are written with whole codes, so they can use any of them.</p>

<h4>Obfuscation and delta encoding</h4>
<p>Because each delta's final character is always identical to the final character of the full code it represents - the one character obfuscation never shifts - each delta carries its own de-obfuscation seed and can be processed independently. In practice, the encoder computes all deltas on raw unobfuscated codes, then obfuscates the first code and each delta segment separately as a final step. The receiver reverses each piece independently before reconstructing the path. The gear-change structure is applied to raw codes before obfuscation, so the gear headers themselves are never obfuscated and the decoder can always parse the stream structure.</p>

<table>
  <tr><th>Property</th><th>Value</th></tr>
  <tr><td>Compression method</td><td>Suffix deltas with self-describing gear headers (or variable tilde-separated, whichever is shorter)</td></tr>
  <tr><td>Header format</td><td><code>d</code> × K followed by K hex digits giving delta width</td></tr>
  <tr><td>Gear selection</td><td>Dynamic programming, optimal per path</td></tr>
  <tr><td>Typical saving (dense path)</td><td>60–80% vs full codes</td></tr>
  <tr><td>Precision loss</td><td>None - fully lossless</td></tr>
  <tr><td>Works with obfuscation</td><td>✓ (each delta obfuscated independently)</td></tr>
  <tr><td>Works with passphrase</td><td>✓ (deltas computed on raw codes; passphrase applied at encode/decode)</td></tr>
  <tr><td>Works across grid types</td><td>✓</td></tr>
</table>
</div>
</details>`
          },

          {
            id: 'shape-import',
            q: 'Can I import real-world boundaries instead of drawing them?',
            a: `<p>Yes. Rather than clicking out a shape by hand, you can name a real place - a city, a lake, a country, a hiking trail - and Geosonify fetches its actual boundary or route from open geographic databases and turns it into a Geosonify shape. A country becomes a polygon; a trail becomes a path; a lake becomes its coastline. Behind the scenes it draws on the same open data that powers OpenStreetMap, so the geometry is real rather than approximated.</p>
<p>There are three main ways to say what you want - by name, by Wikidata entity, or by an exact OpenStreetMap ID (you can also load a GeoJSON, KML or GPX file) - plus an optional automatic mode that produces a finished, shareable code from any of them in a single link.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The import sources and pipeline details are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Shape Import bridges authoritative open geodata and Geosonify's encoding. Several independent sources all feed the same internal representation, and whatever comes out - an administrative area, a lake, a microstate, a long-distance trail - becomes an ordinary Geosonify shape you can then encode in any vocabulary. The three lookup sources below are the headline ones; you can also point Geosonify at a GeoJSON, KML or GPX file by URL (<code>?geojson=</code>, <code>?kml=</code>, <code>?gpx=</code>) or upload one directly.</p>

<h4>1. By place name</h4>
<pre>?place=Budapest
?place=Lake Geneva
?place=Vatican City</pre>
<p>The simplest entry point. Geosonify queries Nominatim (OpenStreetMap's geocoder) for the name, retrieves the matching boundary, and extracts the largest outer ring as the shape. The three examples span the range deliberately: <strong>Budapest</strong> is an administrative city boundary, <strong>Lake Geneva</strong> is a natural feature with an irregular coastline, and <strong>Vatican City</strong> is an entire sovereign state - a tiny one. All resolve from nothing but their name.</p>
<p>When a name is ambiguous, Geosonify gathers several candidates and sorts them sensibly - full boundary <em>relations</em> first, then by how detailed they are - so you tend to get the real outline rather than a single dropped pin. If a name only resolves to a point rather than an area, it tells you so instead of inventing a shape.</p>

<h4>2. By Wikidata entity</h4>
<pre>?wikidata=Q4902980</pre>
<p>When a name is ambiguous or you want to pin down one exact entity, reference its Wikidata QID. Geosonify asks Wikidata's SPARQL endpoint which OpenStreetMap relation that entity is linked to, then fetches that relation's geometry. <strong>Q4902980</strong> is the <strong>Bibbulmun Track</strong>, a roughly 1000&nbsp;km walking trail in Western Australia - a linear route made of many connected segments, which the importer stitches end-to-end into one continuous path. If the direct Wikidata-to-OSM link is missing, it falls back to other lookup channels rather than failing outright.</p>

<h4>3. By OSM relation</h4>
<pre>?osmrelation=54391</pre>
<p>The most direct and precise option. If you already know the OpenStreetMap relation ID, you skip name-guessing entirely and fetch that exact relation through the Overpass API. <strong>54391</strong> is <strong>Stockholm</strong>. For complex boundaries (multipolygons) the importer collects the outer rings and merges them into closed shapes; for routes it concatenates the member ways - so you get clean, joined geometry rather than scattered fragments.</p>

<h4>The automatic pipeline</h4>
<pre>?place=Manhattan, New York&auto=1&grid=a&result=s
?place=Carkfree&auto=1&grid=a&result=s</pre>
<p>Adding pipeline parameters turns a lookup into a one-shot, end-to-end conversion - fetch, simplify, encode, and deliver - with no clicks in between. The two main controls are how far to run and what to do with the result:</p>
<ul>
  <li><strong><code>auto</code></strong> - how much to automate. <code>auto=0</code> (the default) just loads the shape and shows a preview for you to adjust; <code>auto=1</code> skips the preview and runs the whole chain immediately; <code>auto=2</code> shows a brief two-second preview, then proceeds on its own.</li>
  <li><strong><code>grid</code></strong> - which vocabulary to encode into, given as a short code: <code>a</code> alphanumeric, <code>e</code> emoji, <code>n</code> NATO, <code>m</code> music, <code>c</code> ChromaCoord, <code>bip</code> the legacy English word grid (with <code>bipfr</code>, <code>bipja</code> and the other languages), and several more. <code>grid=a</code> selects the alphanumeric grid used in the examples.</li>
  <li><strong><code>result</code></strong> - what to do once the code exists. <code>result=r</code> (the default) redirects to the encoded URL for the full decode experience; <code>result=s</code> stays on the page and shows the output, updating the address bar; <code>result=c</code> copies the share URL to your clipboard.</li>
</ul>
<p>The <strong>Manhattan</strong> link instructs Geosonify to find Manhattan, fetch its boundary, encode it in the alphanumeric grid, and display the result on the current page. <strong>Carkfree</strong> runs the identical pipeline on a different name. These use the same machinery as the plain <code>?place=</code> examples, just with the brakes off: The Budapest example stops after importing the shape, whereas the Manhattan example continues through encoding and displays the finished shareable code.</p>

<h4>Further pipeline controls</h4>
<p>Four more optional parameters shape the encoding rather than the flow:</p>
<ul>
  <li><strong><code>epsilon</code></strong> - the simplification tolerance, in degrees of latitude (<code>0.0001</code> is about 11 m; the importer's own slider shows metres). A larger value drops more points for a coarser, shorter code; <code>epsilon=0</code> keeps every point. Omit it and Geosonify picks one for you: about a two-thousandth of the shape's size, at least 3 m for a GPS track (finer would only trace the GPS wandering), and every point of a small closed shape such as a property parcel.</li>
  <li><strong><code>pass</code></strong> - a grid passphrase, applying passphrase mode to the encoded shape.</li>
  <li><strong><code>obf=1</code></strong> - turns on obfuscation.</li>
  <li><strong><code>enc_pass</code></strong> - asks for hard encryption: Geosonify prompts for the passphrase, and the output becomes an encrypted <code>?enc=</code> URL instead of a plain code. A passphrase written into the link (<code>enc_pass=…</code>) is ignored, so the encryption passphrase never travels in a link.</li>
</ul>
<p>One safety consideration: because a pipeline link can carry a grid passphrase (<code>pass</code>), Geosonify strips these parameters out of the browser's address bar and history the instant it reads them, so secrets in a one-time link don't linger in your history. The grid passphrase still travels in the link you were given, so share such links over a trusted channel. The encryption passphrase is never read from a link: <code>enc_pass</code> always asks for it.</p>

<h4>What it does behind the scenes</h4>
<p>The importer also handles the largest meaningful ring in a multipolygon, merges fragmented ways into continuous paths, sorts ambiguous matches, and scales simplification to the size of the region. And because every stage is expressible as a URL parameter, the whole "name in, shape code out" pipeline fits in a single shareable link.</p>

<table>
  <tr><th>Source</th><th>Parameter</th><th>Example</th><th>Resolved via</th></tr>
  <tr><td>Place name</td><td><code>?place=</code></td><td>Budapest, Lake Geneva, Vatican City</td><td>Nominatim geocoder</td></tr>
  <tr><td>Wikidata entity</td><td><code>?wikidata=</code></td><td>Q4902980 (Bibbulmun Track)</td><td>Wikidata SPARQL → OSM</td></tr>
  <tr><td>Wikipedia article</td><td><code>?wikipedia=</code></td><td>Lake Taupō, <code>fr:Lac Taupo</code>, or an article link</td><td>Wikipedia → Wikidata → OSM (holes kept; an honest message if there is no outline)</td></tr>
  <tr><td>OSM relation</td><td><code>?osmrelation=</code></td><td>54391 (Stockholm)</td><td>Overpass API</td></tr>
  <tr><td>File by URL</td><td><code>?geojson= ?kml= ?gpx=</code></td><td>any hosted geometry file</td><td>Direct fetch / upload</td></tr>
</table>
<table>
  <tr><th>Pipeline param</th><th>Values</th><th>Effect</th></tr>
  <tr><td><code>auto</code></td><td>0 / 1 / 2</td><td>Manual preview / run now / brief preview then run</td></tr>
  <tr><td><code>grid</code></td><td>a, e, n, m, c, bip, …</td><td>Encoding vocabulary</td></tr>
  <tr><td><code>result</code></td><td>r / s / c</td><td>Redirect / stay / copy URL</td></tr>
  <tr><td><code>epsilon</code></td><td>degrees (0 = all points)</td><td>Simplification tolerance (0.0001 ≈ 11 m)</td></tr>
  <tr><td><code>pass</code></td><td>passphrase</td><td>Passphrase mode</td></tr>
  <tr><td><code>obf</code></td><td>1</td><td>Obfuscation</td></tr>
  <tr><td><code>enc_pass</code></td><td>no value</td><td>Hard AES encryption (<code>?enc=</code> output); asks for the passphrase</td></tr>
</table>
</div>
</details>`
          },


          {
            id: 'contains-it-all',
            q: 'Can I put one box, circle or ellipse round a whole shape?',
            a: `<p>Yes. Whatever you import (a lake, a country with its islands, a day's walk), the import panel offers, under <strong>Contains it all</strong>, the smallest <strong>rectangle</strong>, <strong>square</strong>, <strong>circle</strong>, <strong>ellipse</strong> and <strong>graticule</strong> (a box of latitude and longitude, the usual GIS bounding box) that hold every point of it. Each one gives its size, how much of it the shape fills, and how long its link is; a click imports it instead of the shape. A rectangle or circle link is a few dozen characters, however detailed the outline.</p>
<p>Every point is inside the shape the link draws, not just inside the shape before the link rounds things: the centre's code is decoded again, sizes are whole metres and a rectangle's bearing is a whole degree, and the box is checked and grown until nothing pokes out. Long edges are filled in first, so an edge cannot leave the box between its ends. The circle is exact on the ellipsoid: its radius is the distance to the farthest point.</p>
<p>For a shape in several parts, <strong>Leave out parts smaller than</strong> drops the small ones from the box (New Zealand without the Chatham Islands, say). To put several places in one box, import the first, tick <strong>Add the next import to this one</strong>, and import the next: Ireland and Northern Ireland, for example, become two parts of one import, and the offers bound them together.</p>
<p>The same works for any shape you draw, import or open from a link, on the map or on the sky: <strong>⬚ Enclose it</strong> on the Output tab offers them for the shape showing. On the sky the ellipse is in arcseconds, arcminutes or degrees with a position angle, as astronomers give them; for the Southern Cross, for example, it is a 10.7° × 3.4° ellipse.</p>
<p>Separately, when an outline is <em>nearly</em> a rectangle or a circle (a city block, a round lake), the panel says so and offers it as the shape itself, with how far the outline sits from it.</p>`
          },

          {
            id: 'corridor',
            q: 'Can a link mean "within 50 m of this route"?',
            a: `<p>Yes. On the Output tab, <strong>↔ Within</strong> gives the shape a width: type a distance (<code>50</code>, or <code>2.5 km</code>) and the link means every place within that distance of the shape: along a route, a corridor; round a boundary, a zone; round a point, a circle. It is drawn as a band around the shape, and a display link says it beside the length or area.</p>
<pre>&amp;within=50
&amp;within=2.5km</pre>
<p>On the sky the distance is an angle (<code>within=30arcsec</code>, <code>within=1.5deg</code>), and the sky view draws the band the same way.</p>
<p>The distance is measured on the ellipsoid from the shape as the link defines it, its geodesic, rhumb or straight sides included. It travels with the shape like labels and colours, inside an encrypted link too, and an older copy of Geosonify simply shows the shape without it. On the map the band is drawn at the scale of the shape's middle latitude, so one that runs a long way north or south is a little too wide or narrow at its ends (about 1% per degree of latitude); the link itself is exact.</p>`
          },
          {
            id: 'ellipse',
            q: 'Can a link draw an ellipse, on the map or on the sky?',
            a: `<p>Yes. On the Output tab, <strong>⬭ Ellipse</strong> puts an ellipse round the point: two semi-axes (half the length and half the width) and the bearing of the long axis, clockwise from north. On the map that suits an oval lake, a stadium, a fishing ground or a GPS fix's uncertainty; on the sky, a galaxy's outline or the error ellipse of a gamma-ray, X-ray, neutrino or gravitational-wave alert.</p>
<pre>&amp;ell=1.2km_400_35
&amp;ell=95.25arcmin_30.85arcmin_35</pre>
<p>The form follows astronomy's own: semi-axes and a position angle from north through east, as in IVOA STC-S, DS9 and CASA region files and published error ellipses, so values can be copied straight in. (A catalogue that lists a galaxy's major and minor <em>diameters</em>, such as RC3's D25, needs halving.) On the map the semi-axes are metres or kilometres; on the sky, degrees, arcminutes or arcseconds. The ellipse lies in the plane that keeps true distances from its centre: its edge is exactly that far away, in every direction, on the ellipsoid or the celestial sphere. A link with <code>ell=</code> opens framed on it, and <strong>within</strong> works round an ellipse too.</p>
<p>The import panel's <strong>Contains it all</strong> also offers the smallest ellipse that holds a whole shape, which often hugs it more closely than a circle or a rectangle.</p>`
          },


          {
            id: 'parcel-import',
            q: 'Can I import the legal boundary of a property from its address?',
            a: `<p>Yes. The <strong>🏠 Parcel</strong> source in Shape Import takes a street address or a raw <code>lat, lon</code> pair and fetches the legal cadastral parcel polygon returned by the relevant official service. It becomes an ordinary Geosonify shape: simplify it, encode it in any vocabulary, share it as a link.</p>
<p>It works in two steps: the address is geocoded to a point (using the same OpenStreetMap geocoder as place search), or you can import directly from the pin location, then the official cadastral service for that country is asked <em>"which parcel contains this point?"</em>. If several parcels sit at <a href="?address=-31.982097,115.819166">that point</a> - cross-leases, unit titles, an ambiguous address - a picker lets you choose. You can also share the whole thing as <a href="?address=-31.982097,115.819166&auto=1&grid=a&result=s">a single link</a> with <code>?address=...</code>, including the full automatic pipeline (<code>&amp;auto=1&amp;grid=a&amp;result=s</code> and friends, exactly as for <code>?place=</code>).</p>
<p>Only <strong>free, open</strong> cadastral sources are used. Most sources need no key at all; New Zealand's LINZ needs a free API key (no payment details involved), which you paste once and which is stored only on your device, never in shared links. Coverage so far: New Zealand (LINZ), the Netherlands (Kadaster/PDOK), France (IGN cadastre), New South Wales (Spatial Services), Massachusetts (MassGIS) and North Carolina (NC OneMap) - with more one-registry-entry-each to come. Anywhere else, the Advanced field accepts any public ArcGIS parcel layer URL, which covers thousands of councils and US counties.</p>
<p>Cadastral agencies caution that these polygons are <em>indicative</em> records of where the boundaries lie, not survey-accurate legal definitions. They are suitable for mapping, art and sonification, but should not be used in place of a cadastral survey.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;Loading parcels from codes, and many at once</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>The plain <code>?address=</code> takes a street address or a <code>lat, lon</code> pair. But a parcel can also be seeded from a Geosonify code in any vocabulary - so a location you already have as alphanumeric, emoji, legacy words, MGRS, or a Plus Code can pull its parcel directly, with no address lookup in between.</p>

<h4>Seeding from a code</h4>
<p>Add the format as a suffix on the parameter name. The suffix says how to read the value, so nothing has to be guessed:</p>
<pre>?address_a=thp9el4j1        (alphanumeric)
?address_e=🐊🎲🚝🏁🎏           (emoji)
?address_bip=word word word…   (legacy English words)
?address_mgrs=59GMK1234567     (MGRS)
?address_pluscode=4VCH+W9       (Plus Code)</pre>
<p>The suffix is the same short code used everywhere else in the app: <code>a</code> alphanumeric, <code>e</code> emoji, <code>h</code> hex, <code>n</code> NATO, <code>bip</code> (and <code>bipfr</code>, <code>bipja</code>, …) for the legacy word grids, plus the GIS reference grids by their own names - <code>pluscode</code>, <code>mgrs</code>, <code>geohash</code>, <code>h3</code>, <code>rhealpix</code>, <code>utm</code>, <code>nztm</code>, <code>bng</code>, <code>mga</code>. Geosonify decodes the seed to a point on your own device, then asks the cadastral service which parcel sits there - the reliable point-in-parcel path, the same one a dropped pin uses. Plain <code>?address=</code> (no suffix) still means a free-text address or raw coordinates, exactly as before.</p>

<h4>Many parcels in one link</h4>
<p>Join several seeds with <code>~~~</code> and a single link loads every parcel and combines them into one shape - each parcel its own disjoint piece, ready to encode, sonify or display together:</p>
<pre>?address_a=t8khb28ja~~~t8khb2pny~~~t8khb8jl1&amp;auto=1</pre>
<p>All the seeds share the one format declared in the suffix. This is built for embedded real-estate and portfolio maps, so partial failures are reported explicitly: if some titles load and others don't, you get the ones that resolved plus a clear "<em>n of m titles loaded</em>" so the displayed map is not mistaken for a complete result. Each parcel is resolved independently, so one bad seed never sinks the whole import.</p>

<h4>The same pipeline applies</h4>
<p>Everything from the automatic pipeline works here too - <code>&amp;auto=1</code> to run end-to-end, <code>&amp;grid=</code> to choose the output vocabulary, <code>&amp;result=s</code> to stay and show it, <code>&amp;iters=</code> to set the encoding precision, <code>&amp;basemap=aerial</code> to show it on satellite imagery. So a portfolio of titles can become a finished, shareable, satellite-backed map in one URL.</p>

<table>
  <tr><th>Form</th><th>Means</th><th>Example value</th></tr>
  <tr><td><code>?address=</code></td><td>Free-text address or lat,lon</td><td>12 Example St, or -43.5,172.6</td></tr>
  <tr><td><code>?address_a=</code></td><td>One alphanumeric-coded location</td><td>thp9el4j1</td></tr>
  <tr><td><code>?address_&lt;fmt&gt;=</code></td><td>One seed in any vocabulary</td><td>e, bip, mgrs, pluscode, …</td></tr>
  <tr><td><code>~~~</code> between seeds</td><td>Several parcels, combined</td><td>seed1~~~seed2~~~seed3</td></tr>
</table>
</div>
</details>`
          }
        ]
      },

      // ================================================================
      {
        id: 'privacy',
        title: 'Obfuscation, Passphrases & Encryption',
        items: [

          {
            id: 'what-is-obfuscation',
            q: 'What is obfuscation?',
            a: `<p>Hierarchical coordinates intentionally contain visible structure - that's one of their strengths. Obfuscation is a tool for removing that visible structure when you'd rather nearby locations not look related. Two locations separated by only a few metres may appear completely unrelated after obfuscation, making casual pattern recognition much harder.</p>
<p>Obfuscation is reversible and requires no secret key. Anyone with Geosonify can decode an obfuscated code immediately. It hides visible patterns but provides no security or confidentiality.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The full details - how obfuscation works - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Obfuscation is a reversible visual scrambling layer and provides no cryptographic protection. Anyone with the app can reverse it without a shared secret. Its purpose is to remove the hierarchical pattern that makes a plain code visually guessable, without requiring a shared secret.</p>

<h4>What obfuscation does</h4>
<p>A plain hierarchical code like <code>thp9dahrg</code> has a subtle structural property: the first character constrains you to a large region of the world, the second narrows it, and so on. Someone who knows the grid could in principle narrow down a code's location by recognising common prefixes between nearby codes. The structure is also visually regular in a way that might flag a code as a location reference.</p>
<p>Obfuscation scrambles the characters so that no such structure is visible, while preserving the property that the code can be deterministically reversed to its original. For example: <code>thp9dahrg</code> obfuscates to <code>hw8n0s8wg</code>.</p>
<p>Here's what happens step by step:</p>
<ol>
  <li><strong>The final character is the seed.</strong> The last character - <code>g</code> - is not obfuscated. It stays in place. This is intentional and important: <code>g</code> has a fixed flat index in the grid. That index becomes the seed for everything that follows.</li>
  <li><strong>A deterministic hash-derived shuffle is generated from that seed.</strong> The hash output is expanded deterministically (by repeatedly re-hashing the whole accumulated string) until there is enough material to permute all N cells of the grid, which are then sorted into a new order. <strong>Note:</strong> this layer does <em>not</em> use SHA3-512, despite the function in the codec engine being named as though it does. It uses a bespoke Keccak-shaped hash that deviates from FIPS 202 in two ways (nonstandard round constants, and a sponge that only fills the low half of each lane). This is a historical quirk, now frozen: the derivation cannot be corrected without silently relocating every obfuscated code ever made. It is harmless here precisely because obfuscation provides no security at all — nothing rests on the hash being sound. Grid-passphrase mode and AES mode are separate code paths and use genuine, standard primitives. A re-implementer must port the bespoke hash exactly; reaching for a stock SHA3-512 library produces wrong locations with no error.</li>
  <li><strong>Each non-final character is shifted by its distance from the end.</strong> The first 8 characters (<code>thp9dahr</code>) are looked up in the shuffled grid to get their indices. Then each one is shifted modulo N by its distance from the final character: the second-to-last shifts by 1, the third-to-last by 2, and so on. The character in position 0 (furthest from the end) shifts the most. This position-dependent shifting means the same character in two different positions produces two different output characters, which destroys the hierarchical prefix structure.</li>
  <li><strong>Shifted indices are mapped back through the shuffled grid to output symbols.</strong> The final character is appended unchanged.</li>
</ol>
<p>The result is <code>hw8n0s8wg</code>: every character except the last is different, and no prefix relationship between the obfuscated code and any other obfuscated nearby code is preserved.</p>
<p>Reversing it is exactly the same process run backwards: take the final character, regenerate the same shuffle, reverse the position-dependent shifts, and recover <code>thp9dahrg</code>.</p>

<h4>The final character is critical</h4>
<p>This is the most important operational property of obfuscation: <strong>the final character must be intact for the code to be decodable.</strong> In plain hierarchical mode, you can truncate a code from the right and simply lose precision - <code>thp9dahrg</code> becomes <code>thp9dah</code> which is a valid code for a slightly less precise location. This is useful for sharing approximate locations.</p>
<p>Obfuscated codes do not have this property. The final character is the seed that the entire decode depends on. Strip it, and the shuffle used to encode the code can no longer be reconstructed. Without the final character, the original code cannot be reconstructed - it is not a less-precise location, but an undecodable one.</p>
<p>Obfuscation hides prefix patterns but prevents codes from being safely truncated.</p>

<h4>Obfuscation and delta encoding</h4>
<p>Each delta's final character is always identical to its unobfuscated counterpart's - obfuscation never shifts it. Delta codes are suffixes - they share the same final character as the full code they belong to. This means each delta can be obfuscated and de-obfuscated independently, using its own last character as the seed, without any knowledge of the full code it was derived from. In practice, delta encoding operates on raw unobfuscated codes internally, and obfuscation is applied to the first code and to each delta segment separately as a final step. The recipient reverses this: de-obfuscate each piece independently, then reconstruct the full codes from the deltas.</p>

<h4>What obfuscation is and isn't</h4>
<p>Obfuscation is fully reversible and one-to-one: every valid unobfuscated code maps deterministically to exactly one obfuscated form and back again. It is a permutation, not a lossy encoding or a hash.</p>
<ul>
  <li>It doesn't require a shared key - anyone with Geosonify can decode any obfuscated code immediately.</li>
  <li>It doesn't hide the fact that a code is a Geosonify code. The length, character set, and structure are all the same.</li>
  <li>It doesn't add any bits of security. Think of it like pig latin: it's not a cipher, it's a reversible cosmetic transform. Useful for making something look less immediately readable to a casual glance, not useful against anyone who knows what they're looking at.</li>
  <li>It doesn't protect against an observer who records the code and later obtains Geosonify - obfuscation provides no forward secrecy.</li>
</ul>

<h4>When obfuscation is and isn't appropriate</h4>
<p>Use obfuscation when you want nearby locations to look unrelated, when you're stacking it on top of a passphrase (the passphrase handles the real security; obfuscation adds surface scrambling on top), or when you'd rather a code not look like an obvious grid reference to a casual observer.</p>
<p>Don't use it when you need actual confidentiality - use a passphrase or AES URL encryption instead. Also avoid it when codes may need to be truncated for precision reduction, since obfuscated codes can't be safely truncated. Delta encoding is unaffected: it always operates on raw codes internally and obfuscates each delta segment separately.</p>

<table>
  <tr><th>Property</th><th>Hierarchical</th><th>Obfuscated</th></tr>
  <tr><td>Requires key to decode</td><td>✗</td><td>✗</td></tr>
  <tr><td>Visually reveals prefix structure</td><td>✓</td><td>✗</td></tr>
  <tr><td>Safely truncatable from right</td><td>✓</td><td>✗</td></tr>
  <tr><td>Provides confidentiality</td><td>✗</td><td>✗</td></tr>
  <tr><td>Compatible with delta encoding</td><td>✓</td><td>✓</td></tr>
  <tr><td>Compatible with passphrase</td><td>✓</td><td>✓</td></tr>
</table>
</div>
</details>`
          },

          {
            id: 'what-is-passphrase-mode',
            q: 'What is passphrase mode?',
            a: `<p>Passphrase mode creates a private coordinate language shared by a group. A shared passphrase rearranges the coordinate vocabulary so that people using the same passphrase decode coordinates consistently, while people using a different passphrase - or no passphrase - decode them to entirely different locations.</p>
<p>This lets a group publish coordinates openly while restricting their meaning to members who share the passphrase. Typical uses include geocaching groups, treasure hunts, archaeological projects, field survey crews, and similar teams who need to share locations within a group without broadcasting them to everyone.</p>
<p>Each coordinate produced this way is valid on its own - it's just that only people with the correct passphrase will arrive at the intended location.</p>
<p>For example, a random 2 m × 3 m spot inside Hut 8 at Bletchley Park encodes as <code>8bnljtbu9</code>. With obfuscation enabled, this becomes <code>7i737y789</code>. If someone attempts to decode that obfuscated coordinate as an ordinary hierarchical coordinate, they end up in rural Oregon near the Idaho border. Move only three metres west and the next coordinate becomes <code>8bnljtbu8</code>, which obfuscates to <code>imjd7ga58</code>, ordinarily floating off the Marquesas Islands in the middle of the Pacific.</p>
<p>Passphrases create similar effects. Using the passphrase <strong>RejewskiBomba</strong>, the original Hut 8 location becomes <code>5y9imm71w</code>, which would normally place you in far eastern Siberia. Using <strong>TuringBanburismus</strong> produces <code>friptx6b0</code>, which would normally decode to rural South Sudan.</p>
<p>People using the same passphrase decode both of these to Hut 8. People using a different passphrase decode them to somewhere else entirely. The passphrase selects a different symbol-to-location mapping, so the same nine characters name a different point for each passphrase.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The details — how the keyed shuffle works — are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>When you add a passphrase, the symbol-to-cell mapping becomes dependent on it. The passphrase is first Unicode-normalised (NFC), so canonically equivalent Unicode representations of a passphrase — accented text, Māori macrons, CJK input — behave identically on any device or operating system. At each encoding iteration the grid is permuted from a fixed domain-separation prefix, the normalised passphrase, and the sequence of cell indices chosen so far (the "chain"): each cell is assigned an independent <strong>SHA3-512</strong> digest computed over that preimage plus the cell index, and cells are sorted by those digests to give a keyed permutation. The chaining couples each iteration to previous choices, so symbols can't be peeled off and decoded one at a time.</p>
<p>This is intentionally simple — a keyed <em>coordinate language</em>, not an encryption scheme:</p>
<ul>
  <li>People with the passphrase decode consistently; everyone else decodes elsewhere. It protects the coordinate value from casual observers and from people outside the passphrase group.</li>
  <li>It does not hide metadata. An observer can see a code exists, see its length (hence approximate precision), often recognise its grid vocabulary, and — because the mapping is deterministic — tell when two codes point to the same place.</li>
  <li>There is no key-stretching, by design. A strong passphrase is what protects the location; a guessable one offers little protection, and this version of the grid format deliberately freezes the derivation so that historical codes keep mapping to identical locations. That is a compatibility choice, not a cryptographic necessity — a future <em>versioned</em> grid format could add key-stretching while keeping the old decode path, exactly as the AES layer already carries its own iteration count so it can be raised later. Within v1, though, the passphrase itself is the only defence, so use a high-entropy one (a multi-word generated phrase).</li>
  <li>For confidentiality beyond "a casual observer can't read it" — or to hide the location and the entire internal structure of the payload — use AES URL encryption.</li>
</ul>
<p>The "information per character" figures (~5.17 bits for a 36-cell grid, ~41 bits for an 8-character code) describe how precisely the <em>coordinate</em> is pinned down, not an attacker's workload. The scheme is bespoke and has not had formal cryptanalysis; its derivation is frozen permanently so that codes made today remain decodable far into the future, and anything needing real confidentiality should use AES mode.</p>
</div>
</details>`
          },

          {
            id: 'passphrase-brute-force',
            q: 'How hard is a grid passphrase to guess?',
            a: `<p><strong>Your passphrase is the only thing protecting the location. Use six or more random words — the passphrase box will generate one.</strong></p>
<p>Grid-passphrase mode has <strong>no key-stretching</strong>, deliberately and permanently: the derivation is frozen so codes stay decodable for decades, which means a work factor can never be raised later. Testing one candidate costs an attacker only a short hash computation and a sort. By comparison, every guess against the AES URL layer costs 600,000 PBKDF2-HMAC-SHA256 iterations by design — orders of magnitude more expensive per guess. The exact ratio depends on hardware and implementation, but the direction is not in doubt: grid mode makes guessing cheap, AES mode makes it deliberately costly.</p>
<p>There is also no per-code salt, so work on likely passphrases — especially the first-character mappings — can be reused across codes that share a grid, making multi-target attacks cheaper. A passphrase that appears in any wordlist or breach dump is unsuitable.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;Why context makes guessing much easier</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">

<p>A wrong passphrase produces no error — just a different valid-looking location. Nothing in the code says whether a guess was right, and you cannot attack the passphrase one character at a time, because the whole passphrase enters every hash and a wrong prefix gives an unrelated result. Against someone with no context at all, that is a real protection.</p>

<p>It weakens sharply once an attacker knows anything about where the code points, because hierarchical codes are read outside-in. Suppose they suspect New Zealand. They guess a passphrase, decode <em>only the first character</em>, and check whether it lands on the cell containing the South Island. If not, discard and move on — the rest of the code is never touched. With a 36-cell grid the first character alone rejects about 35 of every 36 wrong guesses; each further character rejects most of the rest. This does not shrink a large search to near-certainty — a six-word phrase still leaves billions of candidates after several characters — but it makes each guess far <em>cheaper</em> to reject, because the attacker abandons it after decoding one or two symbols instead of the whole code. Against a small dictionary of likely passphrases, a few characters can single one out; against a large random-passphrase space they cannot. Two further consequences:</p>
<ul>
  <li><strong>Extra precision does not help.</strong> A code pinning a spot to the millimetre contains thousands of possibilities within one block, but the attacker stops long before those digits. The trailing precision makes the confirmed answer fuzzy; it does not make the passphrase harder to find.</li>
  <li><strong>Chaining does not prevent this.</strong> It stops symbols being <em>decoded</em> independently. It does not stop a candidate being <em>rejected</em> early.</li>
</ul>

<p>Even with no context, guesses are not all equally believable. <strong>A decode landing mid-Pacific is far less likely to be right than one landing in a town.</strong> People encode places that mean something — homes, trailheads, meeting spots, caches — and those sit on land, clustered where people are. Discarding sea hits removes about seven in ten wrong guesses; narrowing to populated land is worth a few bits more. It is probabilistic rather than decisive, it wrongly discards genuine offshore targets like dive sites and moorings, and it will not break a strong passphrase — but it shrinks a weak one's survivors to a shortlist someone can eyeball on a map.</p>

<h4>What this means in numbers</h4>
<p>Assuming a generator drawing uniformly from the ~2,025-word list and an intentionally aggressive hypothetical rate of one billion complete candidate tests per second (not a benchmarked figure for this algorithm), against an attacker who knows the rough region:</p>
<table>
  <tr><th>Passphrase</th><th>Time to find</th></tr>
  <tr><td>A common password, or one word plus digits</td><td>Instantly</td></tr>
  <tr><td>3 random words</td><td>Seconds</td></tr>
  <tr><td>4 random words</td><td>Hours</td></tr>
  <tr><td>5 random words</td><td>Months</td></tr>
  <tr><td><strong>6 random words</strong></td><td><strong>Centuries</strong></td></tr>
  <tr><td>7 random words</td><td>Far longer</td></tr>
</table>
<p>These assume words chosen <em>at random by the app</em>. Words you pick yourself are worth far less — human-chosen words cluster heavily, and a phrase from a song or film is worth almost nothing. The attacker knowing which wordlist was used is already accounted for: strength comes from the random selection, not from the list being secret, which is why the generator runs entirely offline and never contacts a server.</p>
<p>A long passphrase of your own can be perfectly strong. Two cautions: the strength meter is exact only for phrases built from the word list, and reads high on human-chosen ones; and nothing in the app can detect <strong>reuse</strong>, which for grid mode — no rate limiting, no way to rotate after codes are shared — matters more than cleverness.</p>

<h4>Practical guidance</h4>
<ul>
  <li><strong>Six random words is the floor</strong>; seven if the location is sensitive and the region guessable.</li>
  <li><strong>Assume the region is known.</strong> Design for an attacker who can guess the country from who sent the code and why.</li>
  <li><strong>If disclosure would cause real harm, use AES URL encryption instead.</strong> Grid mode is a private coordinate language for groups, not a cipher.</li>
</ul>
<p>The scheme is bespoke and has not had formal cryptanalysis. This is the documented trade-off of a format that must stay byte-reproducible for a century, not a defect disclosed reluctantly.</p>
</div>
</details>`
          },

          {
            id: 'obfuscation-vs-passphrase-vs-encryption',
            q: 'What is the difference between obfuscation, passphrases and encryption?',
            a: `<p>They serve different purposes and provide different guarantees.</p>
<h4>Obfuscation</h4>
<p>Removes visible patterns from coordinates. No key is required to reverse it, and anyone with Geosonify can decode an obfuscated code immediately. Useful when you'd rather nearby locations not look visually related, but not suitable when actual confidentiality is needed.</p>
<h4>Passphrase Mode</h4>
<p>Creates a private coordinate language for a group. Coordinates are valid but only decode to the intended location for people who share the passphrase. Everyone else decodes to somewhere else entirely. Appropriate for geocaching groups, field teams, and similar shared-access use cases.</p>
<h4>Encryption</h4>
<p>Encrypts the entire coordinate payload using AES-256-GCM. Routes, shapes, metadata and coordinates are all protected. This hides not only the location values but the structure of what is being communicated — the grid type, the encoding, and the coordinate data itself. Payload length is padded to a 32-byte band, which removes fine-grained detail but does not fully conceal size: a long route still produces a visibly larger blob than a single point.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The full security breakdown — all three layers — is here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<div style="background:var(--ios-light-gray,#f2f2f7);border-radius:8px;padding:12px 14px;margin-bottom:14px;font-size:13px;line-height:1.5;">
<strong>TL;DR</strong><br>
No passphrase → public encoding, anyone can read it.<br>
Grid passphrase → a keyed private coordinate language; protects the coordinate value, not metadata; strength = passphrase strength.<br>
AES URL encryption → standard authenticated encryption, recommended for sensitive use.
</div>
<p>It depends entirely on which mode you use.</p>
<h4>The three layers — and what each one actually does</h4>
<p><strong>1. Hierarchical encoding (no passphrase)</strong></p>
<p>Without a passphrase, Geosonify codes are <em>not</em> secret — an open, deterministic mapping from coordinates to symbols that anyone with the app can decode. Think of it like a grid reference: a notation system, not a cipher. Use it for compact, readable, grid-agnostic codes you don't mind anyone decoding.</p>
<p><strong>2. Grid passphrase (a keyed coordinate language)</strong></p>
<p>Adding a passphrase makes the mapping depend on it. The passphrase is Unicode-normalised (NFC) so it behaves identically across devices, then combined with a fixed domain-separation prefix and the chain of cell indices chosen so far; each cell gets an independent <strong>SHA3-512</strong> digest over that preimage plus the cell index, and cells are sorted by those digests to form a keyed permutation. The chaining stops symbols being decoded independently. It is deliberately simple — no stretching, salt, or authentication — because the format must stay byte-reproducible for decades.</p>
<p><em>What it does not do:</em> it does not hide metadata (a code's existence, length and therefore approximate precision, and often its grid vocabulary remain visible, and identical locations produce identical codes); it is not authenticated; and it cannot protect a weak passphrase. A strong, high-entropy passphrase is the whole of its security. It protects the coordinate value from people outside the passphrase group — not the fact that a location is being communicated.</p>
<p><strong>3. Hard URL encryption (AES-256-GCM)</strong></p>
<p>The URL encryption layer hides the coordinates, grid type, encoding and other structure. Length is blurred rather than hidden — see the padding note below. It uses:</p>
<ul>
  <li><strong>PBKDF2</strong> with HMAC-SHA-256, <strong>600,000</strong> iterations, and a fresh random 16-byte salt per encryption, so each guess costs 600,000 iterations and an attacker must repeat that work for every blob.</li>
  <li><strong>AES-256-GCM</strong> authenticated encryption: a wrong passphrase yields a detectable authentication failure (the 128-bit tag won't verify), not plausible garbage. Each guess gets only a binary success/failure result — there is no "getting warmer" signal, and the PBKDF2 work factor is what makes repeated guesses expensive.</li>
  <li>A random 12-byte IV per encryption, so identical plaintexts differ.</li>
  <li>A <strong>self-describing, versioned blob</strong>: a format-version byte and the iteration count travel inside the blob, and the whole header (version, iterations, salt, IV) is bound as GCM additional authenticated data — tamper-evident, and the iteration count can be raised later without breaking existing links.</li>
  <li>Payload padding up to a 32-byte multiple, which blurs plaintext length to a 32-byte band (it removes fine-grained length detail but a long route still yields a larger blob than a point).</li>
</ul>
<p>Blob layout: <code>BASE64URL( version[1] | iterations[3] | salt[16] | iv[12] | ciphertext+tag )</code>, emitted as <code>?enc=…</code>. Without the passphrase it is an opaque blob revealing no plaintext or structure. AES-256-GCM with a salted PBKDF2-derived key is a standard authenticated-encryption construction with no known practical attacks when correctly implemented. Note that "AES-256" does not give a weak passphrase 256 bits of security: the PBKDF2 layer raises the cost per guess, but it cannot manufacture entropy the passphrase never had. A weak passphrase is weak in AES mode too — just far more expensive to attack than in grid mode.</p>
<h4>The trust question: "how do I verify this?"</h4>
<p>Geosonify is a client-side web app — the code that runs is the code you can read. No server is involved in encoding or decoding; coordinates never leave your device unless you share a code. You can:</p>
<ul>
  <li>Open DevTools → Sources and read every function. The key ones are <code>shuffleGridAndOrder</code> in <code>card-renderer.js</code> (grid passphrase) and <code>deriveEncryptionKey</code> / <code>encryptQueryString</code> in <code>index.html</code> (AES). They are unminified and commented.</li>
  <li>Watch the Network tab to confirm no requests during encode/decode.</li>
  <li>Save the page and run it offline — it works fully disconnected.</li>
  <li>Cross-check the primitives: the grid-passphrase shuffle uses genuine SHA3-512 from the <code>js-sha3</code> library directly; AES-256-GCM and the AES-layer PBKDF2 use the browser's native <code>crypto.subtle</code> (WebCrypto), implemented in the browser engine rather than in JavaScript. The obfuscation layer is the one exception — it uses a bespoke non-FIPS-202 hash internal to the codec engine (see the obfuscation entry). Since obfuscation is not a security feature, no confidentiality claim depends on it.</li>
</ul>
<p>You are not relying on a bespoke cipher — the primitives are standard and widely analysed, though their composition and implementation are still Geosonify-specific. You are trusting SHA3-512 (NIST FIPS 202), AES-256-GCM (FIPS 197 / SP 800-38D), PBKDF2 (SP 800-132), and your browser's WebCrypto.</p>
<h4>Limitations</h4>
<ul>
  <li><strong>Grid-passphrase mode is a coordinate language, not a cipher.</strong> It is a bespoke keyed encoding, not independently audited or formally cryptanalysed. The AES layer, by contrast, relies on widely trusted standard primitives.</li>
  <li><strong>Intended threat model.</strong> Geosonify protects against casual observation, accidental disclosure, and offline interception of shared codes — not nation-state adversaries or compromised devices.</li>
  <li><strong>Passphrase strength is everything in grid mode.</strong> There is no stretching to slow a guessing attack, so a weak passphrase is weak. "hello" is not a passphrase; a 6-word diceware phrase or a random 20-character string is.</li>
  <li><strong>Determinism.</strong> The same passphrase and location always produce the same code, so identical locations are detectable as identical codes.</li>
  <li>Grid mode does not hide that a code exists, its approximate length, or its likely grid vocabulary. To hide the location and the entire internal structure of the payload, use AES URL encryption.</li>
  <li>Labels and colours (<code>lbl=</code>, <code>sty=</code>) are never hidden by a grid passphrase or obfuscation: they travel as plain text beside the code. Only AES URL encryption hides them.</li>
  <li>Obfuscation is explicitly <em>not</em> a security feature — cosmetic, reversible by anyone with the app.</li>
  <li>Key management is your responsibility; sharing a passphrase over an insecure channel is the weakest link.</li>
  <li><strong>Long-term decodability</strong> is guaranteed by freezing the grid-passphrase derivation and the base grids permanently; see the frozen-format specification.</li>
</ul>
<table>
  <tr><th>Mode</th><th>Hides coordinates</th><th>Hides structure</th><th>Cryptographic primitive</th></tr>
  <tr><td>No passphrase</td><td>✗</td><td>✗</td><td>None (public encoding)</td></tr>
  <tr><td>Grid passphrase</td><td>✓</td><td>✗</td><td>bespoke passphrase-dependent permutation derived with SHA3-512 (NFC + domain-separated)</td></tr>
  <tr><td>AES URL encryption</td><td>✓</td><td>✓ (length blurred to a 32-byte band, not hidden)</td><td>PBKDF2-HMAC-SHA256 (600k) + AES-256-GCM</td></tr>
</table>
<p>For most cases where you just don't want a casual observer to read the location, the grid passphrase is sufficient. For high-stakes use where even the existence of structured location data should be hidden, use AES URL encryption with a strong passphrase. For public, shareable codes, use no passphrase.</p>
</div>
</details>`
          },

          {
            id: 'how-encryption-works',
            q: 'How does the encryption work?',
            a: `<p>Geosonify uses AES-256-GCM encryption with keys derived from user passphrases. The implementation protects coordinate data, routes and associated metadata when confidentiality is required. Most users will never need this feature - for many applications, passphrase mode provides a simpler and more convenient solution.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The cryptographic details are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>The URL encryption layer hides the coordinates, grid type, encoding and other structure. Length is blurred rather than hidden — see the padding note below. It uses:</p>
<ul>
  <li><strong>PBKDF2</strong> with HMAC-SHA-256, <strong>600,000</strong> iterations, and a fresh random 16-byte salt per encryption. Each guess costs 600,000 iterations, and the per-message salt forces an attacker to repeat that work for every blob.</li>
  <li><strong>AES-256-GCM</strong> authenticated encryption: a wrong passphrase produces a detectable authentication failure rather than plausible garbage, so there is no "getting warmer" oracle.</li>
  <li>A random 12-byte IV per encryption, so identical plaintexts encrypt differently.</li>
  <li>A <strong>self-describing, versioned blob</strong>: a format-version byte and the iteration count are stored inside the blob, and the whole header (version, iterations, salt, IV) is bound as GCM additional authenticated data — tamper-evident, and the iteration count can be raised later without breaking existing links.</li>
  <li>Payload padding up to a 32-byte multiple, which blurs plaintext length to a 32-byte band.</li>
</ul>
<p>Blob layout: <code>BASE64URL( version[1] | iterations[3] | salt[16] | iv[12] | ciphertext+tag )</code>, emitted as <code>?enc=…</code>. AES-256-GCM with a salted PBKDF2-derived key is a standard construction with no known practical attacks when correctly implemented. The key-derivation function is <code>deriveEncryptionKey</code> and the entry point is <code>encryptQueryString</code>, both in <code>index.html</code>; AES-GCM and PBKDF2 use the browser's native <code>crypto.subtle</code> (WebCrypto) rather than a JavaScript implementation.</p>
<p>The encrypted text is the link's whole query: the code, and with it the frame of a sky link (<code>frame=icrs&amp;epoch=J2000</code>) and any labels and colours (<code>lbl=</code>, <code>sty=</code>). None of them is repeated outside the blob, so an encrypted link does not reveal that it points at the sky, or what its points are called. A display link's own options (<code>display</code>, <code>area</code>, <code>export=</code>, <code>lattice=</code>, <code>zoom=</code>, <code>bare</code>) go inside too, so an encrypted display link looks like any other encrypted link: nothing outside <code>?enc=</code> says it is a display link, or of the sky. The person opening it enters the passphrase first, and the page then becomes the display view. (Encrypted display links made before October 2026 kept those options outside the blob; they still open as they always did.)</p>
</div>
</details>`
          },

          {
            id: 'specification',
            q: 'Can other software read Geosonify links?',
            a: `<p>Yes. What a link means is written down in the <a href="https://github.com/gobeirne/geosonify-app/blob/main/spec/README.md" target="_blank">Geosonify specification</a> (version 1.0, November 2026), with a reference implementation and test vectors for every format, so anyone can write a decoder and check it gives exactly the right places. Two small decoders for the core of it (points, routes, shapes with holes, circles, rectangles and labels, in either link form), one in JavaScript and one in Python, need nothing else installed; they are in the <a href="https://github.com/gobeirne/geosonify-app/tree/main/packages" target="_blank">packages folder</a> of the repository.</p>
<p>The specification's first rule is that a link that opens today opens at the same place forever: formats that are finished are frozen, new features are added as new parameters, and no parameter is ever given a new meaning. So a link you share now will still work, in Geosonify or in any program that follows the specification.</p>`
          },

          {
            id: 'private-links',
            q: 'Can a link keep the place away from servers?',
            a: `<p>Yes. Any Geosonify link can carry its contents after <code>#?</code> instead of <code>?</code>:</p>
<pre>https://geosonify.org/#?hphex=95625281C9B5&amp;zoom=17</pre>
<p>Browsers never send anything after a <code>#</code> to a server. So when this link is opened, GitHub Pages (which hosts geosonify.org), and any network on the way such as a workplace or school proxy, learn only that someone opened geosonify.org, never which place. It behaves exactly like the <code>?</code> form in every other way: everything after <code>#?</code> is the same text, and every option works.</p>
<p>To make a link this way, put <code>#</code> before its <code>?</code>. A page opened from a <code>#?</code> link keeps using that form for the links it makes. Very long links (over 3,000 characters, such as detailed shapes) use it automatically, because the server can refuse a query that long and a fragment has no such limit.</p>
<p>This is not encryption, and it does not keep the place off your own devices. The link is still saved in your browser's history (the browser records every address you open, before Geosonify can do anything), in the message or email you send it in, and on the device of whoever opens it, and anyone with the link sees the place. To leave no history on your own device, open links in a private or incognito window. For a place that must stay secret, use a passphrase or hard encryption; an encrypted link can use the <code>#?</code> form as well, so a server never even receives the scrambled version. Map tiles still reveal roughly which area is on screen to the map service, as with any web map.</p>`
          },

          {
            id: 'offline',
            q: 'Does Geosonify work offline?',
            a: `<p>Yes, for decoding. After you have opened geosonify.org once with a connection, the app's own code is kept on your device, so a Geosonify link opens with no coverage at all: the place is decoded, every card shows its code, and the words, sounds, barcodes and sky positions all work. A message says when you are offline.</p>
<p>What still needs a connection: map imagery and the sky's survey pictures (tiles you have not seen before cannot be drawn), and anything that asks an outside service, such as place names, Wikipedia, or what object is at a point in the sky. Open the places you will need while you still have coverage, and their tiles may still be in your browser's ordinary cache.</p>
<p>How it works: a small service worker (<code>sw.js</code>) keeps the page and the files it uses, about 2 MB to download once (less with Data Saver on, when only what you have used is kept). With a connection, the current site is always fetched first, and replaced files are dropped, so you never run an old version while online. It never stores the address you opened, so no place is kept by it, and it stores nothing from map or imagery servers. Clearing the site's data in your browser removes it.</p>
<p>On an iPhone or iPad, Safari deletes a website's stored files, these included, after seven days of using Safari without visiting it. To keep Geosonify ready for the field, add it to the home screen (Share, then Add to Home Screen) and open it from there, or visit it once a week.</p>`
          },

          {
            id: 'what-is-sent',
            q: 'What does Geosonify send to other servers?',
            a: `<p>Geosonify runs in your browser. There is no Geosonify server, account or analytics: geosonify.org is a set of static files on GitHub Pages, which receives each page request, including the link's query string. For an encrypted link that is only the ciphertext.</p>
<p>To draw a map, the browser fetches imagery tiles from the map services you choose (OpenStreetMap, Esri and others; in the sky, survey tiles from CDS in Strasbourg and its mirrors). Tile servers therefore learn roughly which area is on screen, as with any web map. That cannot be avoided while a map is shown.</p>
<p>A few features ask an outside service about the position itself: place names (OpenStreetMap's Nominatim), which sky surveys cover the view and Aladin Lite's start-up log (CDS), what object is at a tapped point (SIMBAD), and the nearest catalogued stars (VizieR). These lookups are switched off whenever the position is meant to be private: while a grid passphrase or obfuscation is on, while Hard encrypt URL is on, and for the rest of the visit after an encrypted link is opened. Only the tiles still load. Searches you type yourself, such as a place name, a Wikidata ID or a file's address, go to the service that answers them.</p>
<p>Visits may be counted by GoatCounter, which receives only the kind of page (home, a Wikipedia arrival, a display, encrypted or other shared link), the referring site and the screen size, never the address and so never a place; nothing is counted if your browser asks not to be tracked. The full <a href="geosonify-privacy.html">privacy statement</a> lists every outside service.</p>
<p>Requests to other sites carry only geosonify.org as the referrer, never the page's address. Once an encrypted link is opened, the address bar keeps showing the encrypted link: the place is never written there in the clear, so it does not reach the browser's history or a copied address, and reloading the page asks for the passphrase again.</p>`
          }

        ]
      },

      // ================================================================
      {
        id: 'music',
        title: 'Music & Sonification',
        items: [

          {
            id: 'why-music',
            q: 'Why does Geosonify make music?',
            a: `<p>Because Greg wanted <a href="https://youtu.be/hPuu4iEMzdA">a soundtrack for a bike ride</a>.</p>
<p>In 2021, a GoPro timelapse of a bicycle commute prompted the question of whether geographic movement could be converted into sound. To make this possible, Geosonify needed a musical grid where neighbouring cells were deliberately designed to differ by musically coherent intervals, so that small geographic movements would produce musically related changes rather than arbitrary jumps. This became the Geosonify sonification engine.</p>`
          },

          {
            id: 'how-sonification-works',
            q: 'How does the sonification work?',
            a: `<p>The hierarchical structure of the coordinate system maps onto musical octaves. Broad geographic regions influence the lower octaves; more precise location details influence the higher ones. As you move, the highest notes change with small movements while the lower notes shift more slowly as larger geographic boundaries are crossed. Standing still produces a sustained chord; moving produces a melodic line in the upper voices over a slower-moving harmonic foundation.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The details - how position maps to pitch - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Each character of a code selects one of N cells within its parent cell, so that position's value maps directly onto a pitch within an octave - the cell index becomes a scale degree. Stack the positions across a full code and you get several simultaneous voices at different octaves: a chord whose lower notes hold steady while the upper notes move as you travel. Standing still produces a sustained harmony; moving produces a melodic line in the upper voices over a slowly shifting harmonic foundation. This is a direct consequence of the hierarchical encoding - the same property that makes nearby places share prefixes makes nearby places sound similar.</p>
</div>
</details>`
          },

          {
            id: 'suggested-scale',
            q: 'What does the Suggested music card do?',
            a: `<p>Geosonify can play a place in many scales - major and minor modes, pentatonics, blues scales, maqams and more - and each has its own music card under <strong>+ Add Mode → Music</strong>. The <strong>Suggested</strong> card picks one for the few streets you are in, and names it in brackets: <em>Suggested (Dorian)</em>.</p>
<p>As you walk or cycle across town the scale changes every 700 to 900 metres or so - every two or three minutes on a bike - so each stretch has its own sound without the key changing under you every few streets. Every scale gets places of its own, and the card only ever picks a scale that sounds smooth at that spot, never a rough one.</p>
<p>It is a suggestion, not a new kind of code: the card shows that scale's own code, and a shared link names the scale, so whoever opens it hears exactly what you heard.</p>
<p>While you are playing, a change of scale waits for the lead melody to finish its phrase, so a tune never switches key halfway through.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;How it chooses - the details are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p><strong>Scoring.</strong> For each scale, Geosonify takes the first five groups of notes in that scale's code - one octave each, with cells from about 100 m across for the 12-note chromatic scale to about 6 km for five-note scales. Where all those cells overlap decides which scales are smooth enough there - usually several of them. Each note is given six harmonics, and every pair of harmonics is scored for how much it beats against the other, using the Plomp-Levelt roughness curve in Sethares' formulation. Lower means smoother. Every scale is scored as if it were rooted on C, so a scale built on D or E doesn't look smoother just because it sits a little higher.</p>
<p><strong>Choosing.</strong> Simply taking the smoothest scale would hand most of the map to a few naturally smooth scales and leave others, such as Dorian, almost nowhere. Instead a scale qualifies at a place when two things are true: it is at its own best there - in the smoothest quarter of all the places that scale could be - and it is in the smoother half of all the scales at that spot. The place itself then chooses among the scales that qualify, using its own code - one level deeper, so there is a fresh roll every couple of streets - as a fair, repeatable roll of the dice. The chosen scale is typically the second smoothest of all 37 at that spot, smoother than nine in ten of the others. The same place always gets the same choice, whichever way you arrive - except right at an edge.</p>
<p><strong>Pacing.</strong> Those rolls would change the scale every couple of hundred metres, which is unsettling on a bike. So once a scale is chosen, the card keeps it until you have gone about 700 m from where it started, and then until you are clearly into the next area - GPS readings wander by several metres, and standing on a line between two areas must not flip the scale back and forth. So the scale you hear depends a little on the way you came. Dropping a pin somewhere new or opening a link switches straight away.</p>
<p>Measured over thousands of random places, every one of the 37 scales is chosen somewhere, none takes more than about 9%, and the chosen scale is typically within a few percent of the smoothest possible at that spot.</p>
<p>This is a rule of thumb for consonance, not a model of the app's own instruments: it ignores the synth's timbre, the lead line, the drone and octave compression.</p>
<p><strong>Privacy.</strong> With a passphrase on, the choice is made from the passphrase-shuffled notes - the same ones the code shows - so to anyone without the passphrase the suggested scale looks unrelated to the place. It does give someone guessing passphrases a small extra check, like any other detail shared alongside a code. Obfuscation is ignored for the choice, because it changes every symbol whenever the last one changes and would otherwise switch the suggestion every few metres.</p>
<p>A code typed into the Suggested card is read as the scale it names at that moment. A code from a different scale belongs in that scale's own card.</p>
</div>
</details>`
          },

          {
            id: 'octave-compression',
            q: 'What does the 🗜️ button on the music cards do?',
            a: `<p>It switches <strong>compressed octaves</strong> on and off, for every music card at once. It is on by default.</p>
<p>Each character of a music code is played an octave higher than the one before, so a long code climbs a long way. With compression on, two characters share each octave instead, which pulls the top of the stack down: the sound is fuller and more piano-like, with the lead melody floating freely above it. With compression off, every character keeps its own octave, so the whole pattern of the code spreads out across the range and the background itself is the pattern.</p>
<p>Your choice is remembered. The same setting, plus how many characters share each octave (two to four), is in the <strong>Sound Design</strong> panel under <em>Compress octaves</em>. It changes only the pitch you hear, never where a code points.</p>`
          },

          {
            id: 'place-locked-sound',
            q: 'What does the 📍 button on the music cards do?',
            a: `<p>It switches on <strong>place-locked sound</strong>, for every music card at once. It is off by default, and Geosonify remembers your choice.</p>
<p>Normally the notes come from where you are, but the rest of the music - the tempo, the drum kit, which lead instrument plays, its effect and the tune it composes - is chosen at random as it goes, so no two visits sound quite the same. With 📍 on, those choices come from the place instead. Stand in the same spot and you hear the same piece; anyone with the same passphrase hears the same piece there too. With no passphrase, every place has one public soundtrack.</p>
<p>The music is built in layers, each one changing at its own scale as you move:</p>
<ul>
<li><strong>Neighbourhood</strong> (about 1 km): tempo - always within a tenth of your own tempo, so it is nudged, never dragged - and the drum kit.</li>
<li><strong>Block</strong> (about 200 m): the lead instrument, its style and its effect.</li>
<li><strong>Street</strong> (about 30 m): the tune and the patterns in the background.</li>
</ul>
<p>Nothing changes abruptly. A new tempo eases in over a few bars, a new lead voice waits until the melody rests, and a new tune starts at the next phrase. Standing still, the piece keeps unfolding and the tune comes round again every few minutes.</p>
<p>It works with any music card. With the <strong>Suggested</strong> card the scale is chosen by the place as well, so the whole soundtrack belongs to where you are. Your own sound settings are left alone: turn 📍 off and your tempo, drums and lead voice come back.</p>
<p>Two visits to the same spot give the same tempo, drums, instrument and tune, though not a note-perfect recording: exactly when each part changes depends on when you arrived relative to the beat. Like 🗜️, it only shapes what you hear; it never changes a code or where one points.</p>`
          },

          {
            id: 'play-back-route',
            q: 'Can I play back a route as music?',
            a: `<p>Yes. Once you've imported a route - a GPX track from a walk, ride or run, or any path you've drawn - the sonification engine can play it back, sounding out the coordinate as it travels along the path so you literally hear the journey unfold. A marker traces the route on the map in step with the music.</p>
<p>There are two ways to play it. <strong>Real-time</strong> follows the track's own timestamps, so a thirty-minute walk takes thirty minutes and sounds exactly as it happened. <strong>Compressed</strong> squeezes the whole journey into a short duration you choose - turning hours of travel into a half-minute piece - and there's an optional tempo (BPM) setting that locks the movement to a musical beat.</p>

<details class="faq-details" style="margin-top:16px;border:1px solid var(--ios-separator,#c6c6c8);border-radius:8px;overflow:hidden;">
<summary class="faq-details-summary" style="cursor:pointer;padding:11px 14px;font-weight:600;font-size:14px;background:var(--ios-light-gray,#f2f2f7);list-style:none;display:flex;align-items:center;gap:8px;user-select:none;">▸&nbsp;The playback details - real-time, compressed and BPM - are here</summary>
<div class="faq-details-body" style="padding:2px 14px 6px;font-size:13.5px;line-height:1.55;">
<p>Playback walks through the route point by point. At each step it sets the current coordinate, re-renders the codes, and updates the music card - so what you hear is the sonified position moving continuously along the path, with a marker tracking on the map and a progress bar showing elapsed time. It is the same sonification described above, driven by a moving location instead of a stationary one.</p>

<h4>Real-time</h4>
<p>Real-time playback uses the track's own recorded timestamps. The journey plays at its true duration - a 30-minute commute takes 30 minutes - so the pacing, the pauses, the fast and slow stretches all sound exactly as they happened on the ground. This mode needs a track that carries time data; a GPX recording from a phone or watch has it, but a bare list of coordinates does not, in which case real-time is unavailable and you use compressed instead.</p>

<h4>Compressed</h4>
<p>Compressed playback maps the entire journey onto a target <strong>Duration</strong> you set (defaulting to about 30 seconds, adjustable from a few seconds up to several minutes). Every gap in the original is scaled by the same factor, so the shape of the journey is preserved - the relative timing of each leg stays intact - but the whole thing is condensed into a listenable piece. Compressed mode also works when the track has <em>no</em> timestamps at all: in that case Geosonify paces the playback by distance travelled (or, failing that, evenly across the points), so any path can still be turned into a composition.</p>

<h4>Tempo (BPM)</h4>
<p>By default the playback follows the route's natural timing, but you can give it a <strong>beat</strong>. Set a BPM and Geosonify quantises the journey to that tempo - sampling the position at each beat across the chosen duration - so the movement falls on a regular musical pulse instead of flowing freely. Leave BPM at zero to keep the natural, unmetered timing. A tempo turns a route into a rhythmic, almost danceable sequence; no tempo keeps it as a flowing, rubato line.</p>

<table>
  <tr><th>Mode</th><th>Timing source</th><th>Duration</th><th>Needs timestamps?</th></tr>
  <tr><td>Real-time</td><td>Track's recorded times</td><td>The journey's true length</td><td>Yes</td></tr>
  <tr><td>Compressed</td><td>Scaled to your target</td><td>You choose (≈5 s–several min)</td><td>No (falls back to distance)</td></tr>
  <tr><td>+ BPM</td><td>Quantised to a beat grid</td><td>As above, on the pulse</td><td>No</td></tr>
</table>
<p>Between them, the same imported route can be experienced two ways: relived at its real pace, or compressed into a short, optionally rhythmic composition you can share.</p>
</div>
</details>`
          }

        ]
      },

      // ================================================================
      {
        id: 'custom',
        title: 'Custom Grids',
        items: [

          {
            id: 'create-own-language',
            q: 'Can I create my own coordinate language?',
            a: `<p>Yes. You can upload your own grid as a CSV file. You can upload your own grid as a CSV file. The symbols can be almost anything: words, emoji, scientific terminology, star names, minerals, educational vocabulary, fictional locations, DNA nucleotides, amino acids. The grid structure provides the geography; the symbols are yours to choose.</p>
<p>A coordinate system built from amino acids, nucleotides, geological periods, Māori vocabulary, or bird species would work just as well as the built-in ones. So would a grid designed for a specific curriculum, research project, or game. The geography comes from the structure; the vocabulary is entirely open.</p>`
          },

          {
            id: 'custom-grid-permission',
            q: 'Do I need permission to create custom grids?',
            a: `<p>No. Custom grids are intended to be created, shared and experimented with freely. Many of Geosonify's existing coordinate systems - the musical grid, the word grids, the colour systems - began as experiments in finding alternative ways to express the same geography. If you can imagine it, you can build it.</p>`
          }

        ]
      },

      // ================================================================
      {
        id: 'project',
        title: 'The Project',
        items: [

          {
            id: 'is-it-free',
            q: 'Is Geosonify free?',
            a: `<p>Yes. Geosonify is free, open source software released under the Mozilla Public License 2.0. The project is intended to remain free and open.</p>`
          },

          {
            id: 'long-term-goal',
            q: 'What is the long-term goal?',
            a: `<p>The website is one implementation of the Geosonify framework. The larger goal is to maintain an open, extensible way of representing location that others can build on.</p>
<p>Researchers, artists, educators, emergency responders, surveyors, geocachers and developers are encouraged to create new vocabularies and explore new applications. The framework is open, the rules are public, and the tools are free. The most interesting use of Geosonify may be something nobody has thought of yet.</p>`
          }

        ]
      }

    ], // end sections

    // ================================================================
    examples: [
      {
        category: 'Paths',
        intro: "Routes and outlines: the first point in full, then each step as a small offset, so long shapes stay short.",
        items: [
          { label: 'CHC → LHR great circle',    href: '?ad=thp90sdoq66~8btae6172ue', code: '2 pts' },
          { label: 'Taronga Zoo ferry',          href: '?ad=t3omq4xzk9r~6=ad4uvdaiwyje9zd1ut9yeoxx9w75a58zdxpx8ywaple8vzt5eof8stj840i5jda5m4johdp5p0f7jppo8p0x', code: '15 pts' },
          { label: 'Copenhagen walk',            href: '?ad=91v91qsxr9e~d6qz8d4gqtrvc3ropf2lx1a2h4x2tzfrx3qpc3rybisxx5e97cy07d9ox5lk60rzie1hsipt73~d5j1oc7jrsnrk7r58kf4ackt1hkqfyykq8zzvr8601m7r8whrpc4~d6t6sitd~d5d1b6k8jkg1ksgr0lr7ymm2ozhbn0465yz3q~d72iuuxsq1nyb9vo~d5touxysmzwjklmvpk02i3eddch~d6hm2myvhgu8g8~d4wnn2m8id~d726opn8q~d5odncikz4niflji5abi36~d60y42ef0sndo10mywoc0hi0oc0s4in66ah07s6aohuh6fr01a', code: '55 pts' },
          { label: 'Heathrow taxi',              href: '?ad=8btaedormod~d5irtprd97nq~d7e7vy14i8vvvts5~d5v89h6pmy4m266rj~d6ppb4l1p7ksrijp6nr8jdcxgzdjdnv6dca540d6g4fqd1qzrld8l5fgfp4bbwn54vbt~d79i483f1~d6j8y7oxq5xpisr6gqq9r8rysxrh44ajs8p83o~d7aiq9npu~d6j2kfttdxpe4rdss05lej9v1oegnnvwg6nkrzg9tet0hcqecqhrx0zln5diu8~d7biey90u~d6itoq0ejudbzgjwjxoyjyj6k3jyborckjb6aikfivwimcgtpbm3pj5tm4aje9m5f7w1n0yys6~d8b6o1e7ap~d5aqdh4afr3lbcjk6~d6pe6vbppf69evphewnvqe8wteri7sjirk0ef8ref5l4mpe2x3mhj0zhndcthi~d5elih7m0qiogy75whz3gm~d77ii5v40~d6ies6whjeceqmjft4cujnfimbki7e6aknwa3llibcd9lk2rjdlg9iiwm01l4wgl9bymhiu6a7~d5isqyij71yjljq6un0ldo~d78cdqu3i~d5dllfi7slcg1xi1o19pgh~d66v88py~d5potfnsdfszmkiyvfb160alv69brny4~d6773v2c782rkg1wkegg~d5q65wke6mkz847az2h6jw~d72vx1mi4~d4fgh8', code: '106 pts' },
          { label: 'Büyükada → İstanbul',       href: '?ad=9ktwtc4981l~d54ks5uctufv~d7shm7213~d6hqnw67hwl2erne1pv2nequ6knrj1ret8g6jh~d5kel5zkpb4ojxmvgose6du4qyevcnauw0qssxdzdx~d6za5u3qzngqkz~d4xj02tjxd~d7tuopzywz00m1r1~d5d8z1qdzo3hkmul6rvzkp9vywh~d7tuxfwe6~d6umhvnjpuvvmepp44qmjxigs2jlllkyjmeks6jhv8oijbzcqsk0pfereukjqjeocehzdgb23qda46xi7xb5kx~d5qhq5akqglheotijdkd02df62qdlzp9dadgzd5vw1e7tje8q71s7nyea7a8sy6a9jj6fekicvylu~d66nz3pw7iv7ek7i14ow7cpucz6n5arw7cu3ni7cvrpo6s90uz~d5s1jytmw7gvs14ums82izmdw1ns36aus1ftxmwm5d~d60tquo90me5b208hauu~d7mzbrlqkmtysqj8m94i4lem3ef8zxf5luhm09zu6ylv9zu65an9yf3p6w9y82ycl9dbgjut3u7lf863u1cte03oomm432t5wnw6~d6nmgd4rnarc0yhyxdmlhmqld9h4a014bszkezbmz1ddbn0gezbh6kdgbbphgi5ng5sx~d8qwmrk6cx~d6g6krr4fbbf2o9zfrcb3734fd~d7qky8gekqkg6iszqk3qhldqex8r3wqerd965kwedzw2~d6jb6xs2j5p6a3dz018zdtctpz7zpuul7s4fmm7lnqhi', code: '121 pts' },
          { label: 'Berlin Wall',               href: '?b64dr=MqS9R69O~d4ZKPQZJa0ZIB1YX1r~d3W9eeMleSldXUdNYdasd_UlXOmqt~d4Zoi-ZxiUZ5FehKUY~d3K_7T3wclHlGgnYknzr~d4iwIAiwkaiw3Xi5BNi5idqBFT~d3JXTKpvK9wTp2bWnkbRk2gtWJvYu~d4roAV~d3hYqZffE8ZNtSWPAWWtU1dlgXmicnyb~d4zDnazS55yePNy2Mcy_UV~d2rozfdb~d47JbZ7Jug7Limz7eHzh7vzS2hzEqkr2TarvTVsgdwsa0asjgrssjNs3E9txfzt-wQu8KT~d39B9vTYXYjXNcPkJWJUFUn~d4mdtomFlle936e-JXe202~d5-RhV_~d3xDzyJ4iDmPV9~d4LGqFLHpGMIHWMMQ8MMEzMFnhMHrZNFLCNeiJNu08VfwJdGv0dPZhde94e4Y1lHIflHz0e43Aey1Ke0Lae2JKf4BXnCdo~d3LHuNR4ORv~d5_gIJo~d4gCh0Y8Z1YuS8Rl25Rfa3SJ27SrdJaWjPjBdqrFM7j2Wkjv5ijvsakgnrkaaZkTWldwzZdWT2W52gWzi6W0izecwHnRTq~d3R_da_PsiX-bY~d6T4oIIo~d3I34aBOb0i~d4p555w_3n5DOQ5FPvy55hy8qE6s-M~d6bACF4w~d3MniVgxdAYcn8kPasfD1Aa9Jp~d4D6gpD9_rMAczMCqHMMGgMOWiNKjv~d3Sm2TZpKm0Mt-~d6T4-Zss~d4-R0j-BpWdjo5dafqdLYrdDZndDOEV9qWV-LTV3qdWpulWku9XJ9mXKyKXLSjXD-3P92qP3ul~d55Io73~d3h_ujKFVwGPpV~d4JIGVJDWNJPwWaTU1as-SiF8tiO41iW49i2PRi_INqHAfqn16raa2rUs0rXMlsKGYsEzAk-_dl6LRlz5Vlu2qmoE_miYBmEyqemaxW_SJ~d334Dv78vQfnz0nigf0TfPNWW_WOEO8uHZo~d4O2MaOmNsOVdQONrKOFqbOFQsG8_Z~d380b0oLrmuU2jNAmFKU~d5x-94d~d4-6l4-4Om938C92bB9sUM9a--qGmqZ9S_Zs5nZjbrZaGyQHoBSOehSPAESEyUK0W3~d3lu5uLlm1olXtO_oGvq~d4C-9WCl5aCcqs~d5p6x2Q~d46gU16YTsy5AHoP_comLMoCDUg65l~d5onvcP~d39n6iD2akwaNS~d4fu4F~d2iYMnHO~d3n67vGc~d5pYoAP~d3gyuK6RKXjLDaD_FE_GNPkGK1~d5oXXwk~d3erneZMP5a~d4Pyb-PxHKOWBMG7htOCe0~d3CunC32Kl9KsdZ2ahbQhwqoUo~d4Nvvq~d3v5q2Cnt95t7utwurFmrzFr6HzBByHLyG66SPwLpwRHwiQ~d4M_fC~d32J22Cbu4U2A4cPVjL3JL3I-FItvIaH~d4LHrsD9d_LNYwKWOw~d2GICVSG~d4JeJrJNYjJLHnB0roBcFHBUNH~d5g59AB~d30vk0bFsptsCPkfUcleE2iNSnOp-PxgH4jG8zG5mF3yFjIFRhEHt~d4x8ux~d3012s8-sTYjv9jTvb4gajY~d4p6Sf~d36Eqy1FyPwq3SqfAi26idqiDcR1zJoT~d4h47wg3VD~d3mv6mnEVnLNAMGBKOFn~d4Zq4hZy1AZ7IiZWusZfguZn25iBMTikQUisEHik2iikmPiO6dbw2cbqttcQpZTN2tTNWJLs3n~d3cfRdMhVrxVwKN4a~d5Y7rsw~d47boe7KQWz4HcydV8yVG9yFBMqZq7qgV5pevsh8zwhqY5gf2BYzr3Yy3sYgCr~d6SfWXLBSfXJYz~d3KDxE4fE_uHs4~d6TYQBYbTYBYcSTQ5Eaa~d4xccrxEhxpjwFgfligGiVY1dKYkj0Yg9a~d6SXflB7~d4fqS5eufd~d3acRZYFYxsou8wWCwjn~d4d-WNd1xud0_vd8-HlEUPlEZ-d6VOdyw-dwWZcv6L~d3umtuQGsFmjw6isbhCfY-I~d4bfdi~d3W_hW0BWpMVtFT44aQPYlH~d4amFyaelYaeXHbQi_~d3RAxJz8LJ8D2GEYsEBH~d4T8By~d30YtrvyrG3j2kb8TbSzTwQK1RCpJ~d4Lxih~d3xJkqAcZHUSBRKddKG1CWw~d4D7ab~d3rc2bjdaNM~d5Pyt6P~d4zEJMrz6lrqz6rh38qvN1quclqtRzqpUoqoMzpkWjpjeKpjSupa9upYJiw38Fx5Hj5JW_~d3hFIpC4p7P~d5XB43e~d29I4l~d4IGSk~d3LMOKAYIqT~d5WPO14~d3BZsJhPRzxZcCqTi7Qz~d4XLb0filcfYPleX6keYvFdflL~d3e2Pd3kdqBcN5TlTTQLSR1~d4cfOHceI0cciWcawdcYuAbVH1bQVWiP5BiuRFqEyOqMwuqjeEqiY0qhtep_07xHTN~d3PTHXl5Xs9X5GeXDe2NmmmuGqulo2C282Z~d45Ea6~d3E5ZMggTuFT-qjeOj2NzLQzrI7WS~d5eBEhD~d3UsDdA6lyytvRu6b29I-XN~d4KAcVKTxxK1K_SNTRSuQaSkxoShpHS4WGRcoWRRrhQXSaQNW-I8xVIxnHIpQL~d5dPnRa~d3UwoTwrRn4QPY~d4OPHJOGSNG8pDGqY3F8NCNKzqNhYqM-nnUTMjUZHuTfuMTmNkT1APTyv8Tx2DS3GXS_7KanTGjKL6jKW3jE3fjGDTjHUXc4iz~d3ypWzgSr1wf6YnqLvVu~d4dw5HlJxxlhsttx5Kt4bO0Xeb0f0602wD09eK8FNV~d3d7ksDi09l~d5lElbYlMELI~d3B6uJaBJyyy2Q7wZ~d4UDYcULoRUaHYcai4cxNWcwEQcwjMcxtUkJl0kZk2kpytk4m3sBPosL9vsjxw0SVv0Sj28CsV8c6E8lVv~d5tFD6S~d4FVQXFVmLGpKYG95OOE5TOTpFVOZ6VrRCdISRcXpTyXupye97ymaQywSlywpa6Ixi5eh65mQp5uyE~d51BCH0~d4BCe5BSFaJA8VJQ1SJgvIJpY8Jwm3QPxOQXJ_QXrGQX1PRQhx~d3Jk5CxaCyICyfLLbjSrjeOko2~d4ZDVUZTIHZayUZpG8hmiEhvJLiw_EqAvJpO8ppl7Apy2CwfK-~d3nnj3vx_bG_Q71lu16C~d44Eoi~d3LzmroqyNvyzv~d59ACzx~d3B_HJE1In6QsHYI6~d58HeaE~d3dINKeTB-TIQr~d4GWGvGlACGlwPGk1gGkVMGJp7NGUhNHw_OIaS~d3JDjDQTDqMLSkSfWamMi_9zlg8OE8Xt~d4WHI4XJwW~d3RONSLqTxVbKwbawb5oiPliWgirlqSJqxl6dD610~d4fCE_fChyfKMIX0t3~d59YJJ-~d3RRoSlPTu4TeVTKRLxACxgBd6BfY~d4Q6i7~d36LYyyMxDfY8KT5lT9XjFJzH07uO~d4YG0IYGnQYPDcYH_hZAxSZAakRw6H~d3oUpgbsYyDYjqYmRiB4ykQzUx7tt69O', code: '862 pts' },
          { label: 'Port Hills hike: GPS track on LINZ Topo50', href: '?b64d=v-d85ixt~d3iw_hng~d2mme8epNbEeMJD9~d3Z6TZxRZg0ZQSYPF~d2GFEWMID_LSC_~d3QxnYBQYIP~d44fX6~d3fOnfHMX3A~d2nK3p2-utmxu5uCuS2q~d3fNBfE3X8zfLrX7pXy2X7ofKhfCSX6QX6hfBmfJIX4_fASX4qX4QeHPeHDW_heHBeGVW-aeFXW-4eWJedNelXe8Ge8_mENe07~d20tssc4U5D6Ds~d3W76eDzeDaW74eCP~d2qn6K6JqgxSxBgdoHhQgXg3oNgmYsAxIK~d3df0~d2nRmPePOkOlG9GD~d3V2nVuuVvoV-UdGc~d2UzcpT-bYaNSdL5D4RVRRYmo8~d3c3_d4pkPCkPqkWik16sVxsln0WG0XI0fR0fc1w115p9B6~d2a_imz2~d6lEAFtT~d3OZYO6FOy-WcDW2ZnEU~d2lr2r_l~d4BoML~d2VNeR-W-U-9~d3wOCwWYwmiw2d4P_5Qr5pR~d4JByh~d3JbEJ7GJ8wRTWRkgRkrRssRs_R1zZM2ZyLZxuZpbZg1YXdYO9YOKQ1L~d2jlbRSJIO~d4IP3V~d2uFm6mId8cHTASfTAaO~d3WG_WVlWU9WTeWL-WLYOw1OwxN3U~d22dtpagZsgtokgy~d3M3NMnnNgh~d2oCgqoKgtgqoDgrg5~d3Mvu~d22ns-jzyOyixb5J4H~d3UiGcLhcz4kDpksfsWAsn9sv-tw61Jw~d2aJa8a0qlys6Y~d4I9AyI8X7QEHC~d3EXMFg8NQHNqKN69VCsVKWVKtV0wdMLdMCdtAd9ZlO5mpIm5duRPuisur6uz82dn_Zg_-x~d4ZApM~d2qrk9kttB~d3BYi~d2bBVMPI~d4R5_3~d364n6ix6T86F3z4gzpyzhFzaKzKVrW7rW3rfTr3cr_us4Q~d4BSMMBK0VBKDn~d6d856rL~d2jJiEaDSp~d3y59yxIyhAyYWyItq5qqxLqpXqjUi8q~d2797azJj8pvpZi4a5iAjYYi&display&export=gpx&basemap=https%3A%2F%2Fbasemaps.linz.govt.nz%2Fv1%2Ftiles%2Fnz-topo50-new-zealand-mainland-gridless%2FWebMercatorQuad%2F%7Bz%7D%2F%7Bx%7D%2F%7By%7D.webp&sty=s0-4999:ff00ff,w4', code: 'GPX · Topo50 · sty=' },
          { label: 'The same hike, within 100 m of the track', href: '?b64d=v-d85ixt~d3iw_hng~d2mme8epNbEeMJD9~d3Z6TZxRZg0ZQSYPF~d2GFEWMID_LSC_~d3QxnYBQYIP~d44fX6~d3fOnfHMX3A~d2nK3p2-utmxu5uCuS2q~d3fNBfE3X8zfLrX7pXy2X7ofKhfCSX6QX6hfBmfJIX4_fASX4qX4QeHPeHDW_heHBeGVW-aeFXW-4eWJedNelXe8Ge8_mENe07~d20tssc4U5D6Ds~d3W76eDzeDaW74eCP~d2qn6K6JqgxSxBgdoHhQgXg3oNgmYsAxIK~d3df0~d2nRmPePOkOlG9GD~d3V2nVuuVvoV-UdGc~d2UzcpT-bYaNSdL5D4RVRRYmo8~d3c3_d4pkPCkPqkWik16sVxsln0WG0XI0fR0fc1w115p9B6~d2a_imz2~d6lEAFtT~d3OZYO6FOy-WcDW2ZnEU~d2lr2r_l~d4BoML~d2VNeR-W-U-9~d3wOCwWYwmiw2d4P_5Qr5pR~d4JByh~d3JbEJ7GJ8wRTWRkgRkrRssRs_R1zZM2ZyLZxuZpbZg1YXdYO9YOKQ1L~d2jlbRSJIO~d4IP3V~d2uFm6mId8cHTASfTAaO~d3WG_WVlWU9WTeWL-WLYOw1OwxN3U~d22dtpagZsgtokgy~d3M3NMnnNgh~d2oCgqoKgtgqoDgrg5~d3Mvu~d22ns-jzyOyixb5J4H~d3UiGcLhcz4kDpksfsWAsn9sv-tw61Jw~d2aJa8a0qlys6Y~d4I9AyI8X7QEHC~d3EXMFg8NQHNqKN69VCsVKWVKtV0wdMLdMCdtAd9ZlO5mpIm5duRPuisur6uz82dn_Zg_-x~d4ZApM~d2qrk9kttB~d3BYi~d2bBVMPI~d4R5_3~d364n6ix6T86F3z4gzpyzhFzaKzKVrW7rW3rfTr3cr_us4Q~d4BSMMBK0VBKDn~d6d856rL~d2jJiEaDSp~d3y59yxIyhAyYWyItq5qqxLqpXqjUi8q~d2797azJj8pvpZi4a5iAjYYi&display&export=gpx&basemap=https%3A%2F%2Fbasemaps.linz.govt.nz%2Fv1%2Ftiles%2Fnz-topo50-new-zealand-mainland-gridless%2FWebMercatorQuad%2F%7Bz%7D%2F%7Bx%7D%2F%7By%7D.webp&sty=s0-4999:ff00ff,w4&within=100', code: 'within=100' },
          { label: 'The same hike as rHEALPix cells (OGC standard grid)', href: '?rhealpixd=S36610854011130~d41404400640333284352637183767614464106650~d54006532548~d4271426885311567580558057840383577884~d562045~d3055486731377~d418721780185418854213~d26047373851~d45325535456105764803272858035~d3401315334332356628643~d6302012~d205344477~d3308314372604642640476727576~d5106721065510760130111067305222~d3264183387380610384378616641582~d513615136180585816005160310851008280~d27073728677~d3506387385807843865787~d532134~d3131054074~d412541270124320612048275028365120~d3182421414162321714771863~d543663~d460173687617161566534746775578048~d55360053364~d25623~d4083808121364~d527774~d4778475575823~d6400277167463~d10~d564857651434382144156418504230015627151651512620614~d3641624732755587~d41350~d71787862~d478158321~d6863488~d4402218502600~d3467531502283251~d54666470112~d41374165016673282348761126135~d718685824202237~d424182731508348167154~d3184414470652~d531341~d25341~d41433534857388144~d3435433627~d561578~d418454213427748347764~d6501132~d3420500450573475~d2485153522053272654~d41564184745627123~d3246511577824850~d50578813474~d44351441223802221~d6286401~d4617562064605~d3085132131122211254~d456115746~d75063620~d43448322718072045~d53878438864~d24348~d54615743888462244448644553450241886826602~d464456256466246261850~d72766340~d560565371753478734174~d27318~d53105207080~d443353221083205340058~d6466633388230~d454445053422818751756~d556782~d467276560731771637057~d71761530~d413563101~d6684566~d447184778710470556526~d3725730680~d740122221678860~d3770652077~d47171~d3418470621365~d74011018~d41311100802270251~d716776304010815&sty=s0-4999:ff00ff,w4&basemap=https%3A%2F%2Fbasemaps.linz.govt.nz%2Fv1%2Ftiles%2Fnz-topo50-new-zealand-mainland-gridless%2FWebMercatorQuad%2F%7Bz%7D%2F%7Bx%7D%2F%7By%7D.webp', code: 'rHEALPix res 14' },
    ]
      },
      {
        category: 'Shape Import',
        intro: "Real boundaries fetched by name, OSM relation or file, then encoded, all from the link itself.",
        items: [
          { label: 'Budapest',       href: '?place=Budapest',                                   code: 'Place name' },
          { label: 'Lake Geneva',    href: '?place=Lake Geneva',                                code: 'Place name' },
          { label: 'Vatican City',   href: '?place=Vatican City',                               code: 'Place name' },
          { label: 'Bibbulmun Track', href: '?wikidata=Q4902980',                               code: 'Wikidata' },
          { label: 'Stockholm',      href: '?osmrelation=54391',                                code: 'OSM Relation' },
          { label: 'Manhattan',      href: '?place=Manhattan,%20New%20York&auto=1&grid=a&result=s', code: 'Auto pipeline' },
          { label: 'Carkfree',       href: '?place=Carkfree&auto=1&grid=a&result=s',            code: 'Auto pipeline' },
        ]
      },
      {
        category: 'Then and now (swipe)',
        intro: "Old maps and aerial photographs against today's, with a divider to drag.",
        items: [
          { label: "The Louvre: today | État-major map 1820–1866", href: "?b64=MwrCME34&basemap=https%3A%2F%2Fdata.geopf.fr%2Fwmts%3FSERVICE%3DWMTS%26REQUEST%3DGetTile%26VERSION%3D1.0.0%26STYLE%3Dnormal%26LAYER%3DGEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40%26TILEMATRIXSET%3DPM_6_15%26FORMAT%3Dimage%2Fjpeg%26TILEMATRIX%3D%7Bz%7D%26TILEROW%3D%7By%7D%26TILECOL%3D%7Bx%7D&cmp=aerial&swipe=v50&zoom=17", code: "cmp=aerial&swipe=v50" },
          { label: "The Louvre, as a display link", href: "?b64=MwrCME34&basemap=https%3A%2F%2Fdata.geopf.fr%2Fwmts%3FSERVICE%3DWMTS%26REQUEST%3DGetTile%26VERSION%3D1.0.0%26STYLE%3Dnormal%26LAYER%3DGEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40%26TILEMATRIXSET%3DPM_6_15%26FORMAT%3Dimage%2Fjpeg%26TILEMATRIX%3D%7Bz%7D%26TILEROW%3D%7By%7D%26TILECOL%3D%7Bx%7D&cmp=aerial&swipe=v50&zoom=17&display", code: "display" },
          { label: "Île de la Cité: today above, 1950s below", href: "?b64=MwrCVnpR&basemap=https%3A%2F%2Fdata.geopf.fr%2Fwmts%3Fservice%3DWMTS%26request%3DGetTile%26version%3D1.0.0%26tilematrixset%3DPM%26tilematrix%3D%7Bz%7D%26tilecol%3D%7Bx%7D%26tilerow%3D%7By%7D%26layer%3DORTHOIMAGERY.ORTHOPHOTOS.1950-1965%26format%3Dimage%2Fpng%26style%3Dnormal&cmp=aerial&swipe=h50&zoom=16&display", code: "swipe=h50" },
          { label: "Ghent: today | Ferraris map 1771–1778", href: "?b64=Mo1yKy3T&basemap=https%3A%2F%2Fgeo.api.vlaanderen.be%2Fhistcart%2Fwms%3Flayers%3Dferraris&cmp=aerial&swipe=v50&zoom=16", code: "cmp=aerial" },
          { label: "St Paul's, London: today | OS five-foot plan 1893–1896", href: "?b64=Lvve3Iil&basemap=https%3A%2F%2Fapi.maptiler.com%2Ftiles%2Fuk-oslondon1k1893%2F%7Bz%7D%2F%7Bx%7D%2F%7By%7D.jpg&cmp=aerial&swipe=v50&zoom=17", code: "cmp=aerial" },
          { label: "Christchurch: today | Black Maps 1848–c.1870", href: "?b64=v-d0hmj_&basemap=https%3A%2F%2Fgis.ecan.govt.nz%2Farcgis%2Frest%2Fservices%2FPublic%2FBlackMaps_Originals%2FMapServer&cmp=aerial&swipe=v50&zoom=16", code: "cmp=aerial" },
        ]
      },
      {
        category: 'Pictures lined up on the map',
        intro: "Old maps, plans and photographs from Wikimedia Commons, each placed, rotated and stretched over today's map by its link alone. Fade them with the slider, or drag the divider across the first one.",
        items: [
          { label: "Dunedin: the wharves in 1967 against today's", href: "?b64=3GSjHPjL&display&zoom=15&basemap=aerial&pic=commons:Dunedin_wharves_1967_(37296179526).jpg&picfit=3GSb_a3y7~3GSc4d9oD~3GSjHy2PC&picswipe=h80", code: "picswipe=h80" },
          { label: "Christchurch: the 1906 Exhibition plan over Hagley Park", href: "?basemap=aerial&pic=commons:NewZealandInternationalExhibitionBuildings_Plan.jpg&picfit=v-d0gVCp7~v-d0YVZH4~v-d0hQCe7&display", code: "pic=commons" },
          { label: "Washington: Latrobe's White House site plan", href: "?basemap=aerial&pic=commons:Latrobe_White_House_cropa2.jpg&picfit=SSKT04ow7~SSKTz_rw8~SSKT0wYo7&display", code: "pic=commons" },
          { label: "Istanbul: Byzantine Constantinople", href: "?pic=commons:Byzantine_Constantinople_eng.png&picfit=UNZQHmECB~UNZRHgVU3~UNZYXeK2X&display", code: "pic=commons" },
          { label: "Mumbai: Bombay in 1909", href: "?basemap=aerial&pic=commons:Bombay_1909.jpg&picfit=dMPzXrqk5~dMP1TqMZX~dMXTP7VMu&display", code: "pic=commons" },
          { label: "Harpers Ferry: Jackson's attack, 12–15 September 1862", href: "?basemap=topo&pic=commons:Attack_on_Harper%27s_Ferrypass5.jpg&picfit=SSBDYx7Bk~SSBDeVTYX~SSBTANwCc&display", code: "pic=commons" },
          { label: "Siena: the railway yards after Allied bombing, 1944", href: "?basemap=aerial&pic=commons:Italybombing4.jpg&picfit=UCgo_PRUf~UCgwPSGZ_~UCgo2mc1q&display", code: "pic=commons" },
          { label: "New York: Lower Manhattan from the air, 23 September 2001", href: "?basemap=aerial&pic=commons:Wtc-photo.jpg&picfit=SKmNmw_qw~SKmNW36Mw~SKmN3DsYS&display", code: "pic=commons" },
          { label: "Belgium: the Waterloo campaign, 15–18 June 1815", href: "?basemap=topo&pic=commons:Waterloo_Campaign_map-alt3.svg&picfit=Mo9CO_t1o~Mo_KXxu3t~MwN5fYr8i&display", code: "pic=commons" },
          { label: "Gulf of Mexico: sediment off the Yucatán, from space", href: "?basemap=aerial&pic=commons:Sediment_off_the_Yucatan_Peninsula.jpg&picfit=ZHBotscr_~aABpuvfp7~ZPpgNEMrv&display", code: "pic=commons" },
        ]
      },
      {
        category: 'Rectangles',
        intro: "A rectangle at any angle: centre, length, width and bearing, in one short suffix.",
        items: [
          { label: 'Aotearoa',        href: '?b64=v22Q3Y-K~200.5deg_1525km_630km',  code: '1525km×630km' },
          { label: 'Four Aves',       href: '?b64=v-d0hazo~🤼🐙🍉🦂',              code: '🤼🐙🍉🦂' },
          { label: 'Parthenon',       href: '?b64=UUZ9_d58~257deg_70m_31m',           code: '70×31m' },
          { label: 'Hoddle Grid',     href: '?b64=vpeha2_9~🚰🔗🏓🌠',              code: '🚰🔗🏓🌠' },
          { label: 'Central Park',    href: '?b64=SKe-7zXb~3BN4.36H',                code: '3BN4.36H' },
          { label: 'Brooklyn Bridge', href: '?b64=SKmOosP3~136.4deg_1834m_26m',      code: '1834×26m' },
          { label: 'Liberty Island',  href: '?b64=SKmVEh_x~🌼🧩🍥',                 code: '🌼🧩🍥' },
          { label: 'Aotearoa (emoji)', href: '?b64=v22ZBhGI~⚓🍰🍏🥔', code: '⚓🍰🍏🥔' },
          { label: 'Iceland',     href: '?b64=LE9Iiv5I~🐴🦁🛀💒',  code: '🐴🦁🛀💒' },
          { label: 'Egypt',       href: '?b64=U1cg_m3M~🧺🍰🧸😚',   code: '🧺🍰🧸😚' },
          { label: 'Montenegro',  href: '?b64=UDzarEnm~🍆🧒💺🎲',   code: '🍆🧒💺🎲' },
          { label: 'Nigeria',     href: '?b64=ch0SZCRW~🧺🍰👅👟',     code: '🧺🍰👅👟' },
          { label: 'Ireland',     href: '?b64=LuEDqqfq~🏀🦁💭🧷',   code: '🏀🦁💭🧷' },
          { label: 'Singapore',   href: '?b64=e6jNI3pf~🔰🧙🎽🤠',   code: '🔰🧙🎽🤠' },
          { label: 'Switzerland', href: '?b64=M5T1dU4g~💼💾💟🧓',    code: '💼💾💟🧓' },
          { label: 'Panama',      href: '?b64=apGAdpbC~🌿🦁🦦🥰',   code: '🌿🦁🦦🥰' },
          { label: 'Cuba',        href: '?b64=aBXof8Hw~🤰🍰🌊👃',  code: '🤰🍰🌊👃' },
          { label: 'Turkey',      href: '?b64=UWKNgQAn~🧻🍰🦮🚃',   code: '🧻🍰🦮🚃' },
        ]
      },
      {
        category: 'Graticules',
        intro: "A box of latitude and longitude, given by its centre and its size, in degrees or kilometres.",
        items: [
          { label: 'South Australia',               href: '?b64=vYYAw4Ag~~💗💜🔗❎🐡',             code: '~~💗💜🔗❎🐡' },
          { label: 'Colorado',                      href: '?b64=RVJHgXKA~~7deg_4deg',    code: '~~7deg_4deg' },
          { label: 'Colorado (emoji)',               href: '?b64=RVJHgXKA~~🧰🦮🤲📺',           code: '~~🧰🦮🤲📺' },
          { label: 'Hormuz Exclusion Zone Apr 2026', href: '?b64=VygiGO4K~~20min_15min', code: '~~20min_15min' },
        ]
      },
      {
        category: 'Circles',
        intro: "A centre and a radius, carried as a short suffix on the code: in metres, or packed into emoji.",
        items: [
          { label: 'Kingsley Lake, Florida: a circle fitted to the shore', href: '?b64=SpTzICJ0~.13X&display&basemap=aerial', code: '~.13X' },
          { label: 'Mt Taranaki',            href: '?b64=vu_0LugD~9656m', code: '~9656m' },
          { label: 'Mt Taranaki (emoji)',    href: '?b64=vu_0LugD~🚋🔕',  code: '~🚋🔕' },
        ]
      },
      {
        category: "Areas of sky in one link",
        sky: true,
        intro: "A whole area of sky travels in one link: drawn on the sky over the imagery of your choice, and ready to save as a MOC (text, JSON or FITS) for Aladin, MOCPy, TOPCAT or an archive. The value is a standard MOC 2.0 string, so it can be pasted straight into those tools too.",
        items: [
          { label: "Gravitational-wave alert S200129m: where to look (90% region)", href: "?smoc=5/3079+3098+4782+6/12304-12305+12307-12308+12310-12311+12313+12340-12341+12343+12362+12384+12386-12387+12398+12481+12484+12486-12487+12493+12495+12506+12528+13088+13090+13097+13099+13185+13187+13190+13196+13198+19109+19111+19117+19120+19122+19134+7/49173+49224-49225+49227+49236+49238-49239+49249+49260-49261+49263+49369+49396-49397+49399+49418+49440+49442-49443+49454+49540+49542-49543+49562+49584+49586-49587+49598+49921+49932-49933+49935+49940+49942-49943+49968-49969+49971+49977+50016+50018+50069+50071+50118+50120-50121+50123-50124+50126+50148+50150+51583+51669+52266+52364+52366+52385+52387+52393+52395+52408+52410+52752+52754-52755+52773+52775+52790+52796+52798+52880-52881+52883-52884+52886+52889+52892+76345+76347-76348+76350-76351+76394+76433+76435+76441+76443+76465+76476-76477+76479+76492+76494-76495+76528+76530+76542", code: "smoc · 62 deg²" },
          { label: "The same alert, display link: MOC downloads (text, FITS)", href: "?smoc=5/3079+3098+4782+6/12304-12305+12307-12308+12310-12311+12313+12340-12341+12343+12362+12384+12386-12387+12398+12481+12484+12486-12487+12493+12495+12506+12528+13088+13090+13097+13099+13185+13187+13190+13196+13198+19109+19111+19117+19120+19122+19134+7/49173+49224-49225+49227+49236+49238-49239+49249+49260-49261+49263+49369+49396-49397+49399+49418+49440+49442-49443+49454+49540+49542-49543+49562+49584+49586-49587+49598+49921+49932-49933+49935+49940+49942-49943+49968-49969+49971+49977+50016+50018+50069+50071+50118+50120-50121+50123-50124+50126+50148+50150+51583+51669+52266+52364+52366+52385+52387+52393+52395+52408+52410+52752+52754-52755+52773+52775+52790+52796+52798+52880-52881+52883-52884+52886+52889+52892+76345+76347-76348+76350-76351+76394+76433+76435+76441+76443+76465+76476-76477+76479+76492+76494-76495+76528+76530+76542&display&export=amoc&export=amocfits", code: "display + FITS" },
          { label: "Everything the Sloan Digital Sky Survey imaged", href: "?smoc=1/4-5+8+10+19+27+2/25+28+36+38+44+49+69-71+73-75+103+107+3/10-11+16+26+32-34+40-41+97+99+116+118+148+150+156+159+184+186+192-193+208-209+223+229+269+271+275+291+341+343+349+355+357+405-407+409-411+421-423+425-427+469+486+489-492+494-495+506-507+767+4/0-2+6-8+17-21+24+26+32+34-35+37-39+51+56-58+63+73+78+87+99+110-111+122-123+126-127+140+142-144+151+157+168+176-177+180-181+192+230-231+242-243+247+384-385+387+393-394+418-421+427-428+447+468-470+477+479+484-486+489+501+510+597-599+604-605+607+629-634+720+722-725+727-728+730+733+735+740+742+757+776-777+782-783+800-802+808+811+818+820+824+826-827+840-842+844-845+847-848+853+855+861+863+869+878+885-887+898-899+909+912+921+932+937-939+959-960+964+966+971+980-981+983+989+993+1000+1009+1011+1017-1018+1043+1049-1051+1061-1062+1065+1081-1083+1093-1095+1097-1099+1157-1159+1161+1163+1303+1305+1339+1346-1347+1349+1360-1361+1363+1369-1371+1381+1385-1386+1389+1402-1403+1405-1407+1416+1425-1427+1432-1434+1436-1437+1440-1441+1444-1446+1449-1454+1459+1462-1463+1472-1473+1476-1477+1480+1489+1503+1506-1507+1515+1518-1521+1529+1532-1533+1555-1556+1564+1567+1576-1577+1583+1594+1599+1605+1607+1615+1619+1632+1635+1679+1681+1683+1699+1818+1831+1837+1839+1868+1870+1881+1887+1891+1897-1899+1909+1911+1918+1922-1923+1925-1927+1934-1935+1938-1939+1941-1942+1955+1974-1975+1986+1992+1994+1998+2004+2006-2007+2009+2011+2018+2023+2034+2040+2042-2043+2047+2239+2270-2271+2279+2282-2284+2286-2287+2289+2295+2298-2300+2302-2303+2559+2774-2775+2780+2782+2796+2804+2806+2815+3035+3046-3047+3053+3055-3056+3058-3060+3062-3063+5/12-14+16-18+20-21+36+40+48-49+52+61+63-65+88-90+92-93+100+102+132+134+192+194+197+199+208+210+216+218+236-238+242-243+246-249+272-274+276+288-289+301+304+306-307+316+318+343+347+369+371-374+387+389-391+393+395+400+402+408+434-435+438-439+498-499+502-503+564-566+584+597-599+603+618-619+622+625-627+632-633+676-677+688-689+712-714+716+732-733+772+776-778+800+896+898-899+902-905+908-909+914-915+918+984+986-987+993+996-997+1008-1009+1012-1013+1545+1547+1570-1571+1580-1581+1670-1671+1688-1689+1691+1694+1696-1697+1703+1707+1716+1720+1722+1728-1729+1732-1733+1744-1745+1748-1749+1787+1884-1885+1887+1906+1912+1920-1921+1924-1925+1933-1935+1948+1953-1955+1960-1962+1964+1968+2003+2009+2011-2012+2014+2029-2031+2033-2036+2038+2044+2386+2424+2513+2515+2540+2542+2884+2886-2887+2904-2905+2907+2931+2937+2939+2964-2966+2992+2994+3002+3008-3009+3025+3027+3033+3035-3036+3038+3057+3060+3112-3114+3116+3118-3121+3124-3125+3127+3216-3217+3220+3236+3238+3241+3243+3263+3265+3267-3270+3276+3278+3284-3285+3300+3302+3320+3322-3323+3326-3327+3372-3373+3385+3387+3396-3398+3400-3402+3408-3409+3411+3417+3419+3441+3443+3449+3451+3473+3475+3481+3483-3486+3497-3500+3502+3505+3507-3508+3510+3516+3518+3537-3539+3585+3588-3590+3605+3607+3613-3616+3635+3641-3646+3652-3653+3655-3656+3658+3661-3663+3680-3681+3696+3719+3725-3727+3732+3736-3738+3747+3760+3770-3771+3774-3775+3818+3831+3835+3844+3848+3853+3855+3877+3879+3888-3890+3896+3898+3911+3917+3919+3928-3930+3941+3943+3949+3951-3952+3954+3960+3962+3964-3966+3971+3977-3982+3984+4004+4008-4010+4031+4048+4050+4065+4067+4076+4157-4159+4169+4171+4177+4180-4181+4193-4195+4208+4210+4216+4218+4221-4223+4239+4241-4243+4252+4259+4264-4265+4267-4270+4272+4274+4285+4287-4288+4293+4295+4301-4303+4321-4323+4352-4353+4356-4357+4366-4369+4371+4385-4387+4623+4627+4643+4649-4651+5199+5210-5211+5217+5219+5232-5234+5236-5237+5370+5373-5375+5379+5382-5383+5394-5395+5400-5401+5404-5405+5437-5439+5448+5473-5475+5519+5523+5528+5530-5533+5535+5537-5539+5548-5550+5552-5554+5565-5570+5600+5602-5603+5617+5619+5658-5659+5662-5663+5669+5671-5673+5675+5677-5679+5697-5699+5740-5742+5768-5770+5773-5775+5788-5790+5793-5795+5820+5822-5826+5833-5835+5856-5857+5860-5861+5866-5867+5870-5873+5876+5882-5883+5886-5887+5896-5898+5900-5901+5912+5926+5928-5929+5932+5952-5954+5964-5965+5967-5968+5970+5976+5978+5999+6010-6011+6022-6023+6034-6035+6037-6042+6044-6045+6057-6059+6071+6088-6089+6096-6098+6100-6101+6110-6111+6113-6115+6120-6122+6124-6125+6136+6214-6215+6217+6219+6228+6230+6232+6234+6241+6244-6245+6247+6262+6264-6265+6267+6282+6316-6317+6320+6322-6323+6326-6329+6356-6357+6380+6382-6383+6389-6391+6393-6395+6417+6419+6442+6453-6455+6457-6459+6469+6471-6472+6474-6475+6533-6535+6537-6539+6711+6715+6721+6729-6731+6791+6795+7229+7231+7317-7319+7353+7355+7360+7362+7368+7370+7421-7423+7441+7443-7446+7449-7452+7454+7469+7471+7476+7492-7493+7495+7501+7503+7523+7528-7529+7531-7534+7536-7538+7541-7543+7557+7559+7568-7570+7576+7578+7587+7600+7602+7641+7643+7665+7667-7670+7676+7678+7697+7699+7729+7731-7734+7761+7763+7772+7774-7775+7792-7793+7796-7797+7799+7802+7805+7807+7815+7819+7888+7890-7891+7893-7895+7936-7937+7939-7942+7948+7950-7951+7962-7963+7966-7967+7972-7973+7984-7985+7988-7989+7996+7998+8010-8011+8013-8015+8020+8032-8033+8043+8048-8050+8052-8053+8056+8064+8066-8067+8076+8078-8079+8081+8083-8084+8086-8087+8089+8129+8131-8134+8140+8142+8166+8187+8955+9070-9071+9078-9079+9111+9113-9115+9123+9125-9127+9140+9153-9155+9160-9162+9168-9169+9175+9177-9179+9189-9191+9204-9206+9695+9717+9719+10223+10231+10234-10235+11003+11006+11085-11087+11091+11094+11108-11109+11124-11126+11143+11149+11151+11154+11160+11162-11163+11173+11190+11192-11193+11195-11196+11198+11207+11213+11215+11237+11239+11245+11247-11250+11255-11256+11258-11259+12134+12137+12139+12154+12167+12173+12178-12179+12182-12183+12219+12228-12229+12231+12245-12247+12256+12258+12263+12269-12271", code: "smoc · SDSS footprint" },
        ]
      },
      {
        category: "One position, every telescope",
        sky: true,
        intro: "One position in the link, and each telescope's picture of it at the right place and zoom: Webb, Hubble, ESO, Pan-STARRS1 and the photographic plates of DSS2. Change the imagery and the same link compares them.",
        items: [
          { label: "Pillars of Creation · Webb, Oct 2022", href: "?moc=12/120681922&frame=icrs&epoch=J2000&skyimg=jwst", code: "Webb" },
          { label: "Pillars of Creation · Hubble", href: "?moc=12/120681922&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Pillars of Creation · DSS2 plates", href: "?moc=12/120681922&frame=icrs&epoch=J2000&skyimg=dss", code: "DSS2" },
          { label: "Cosmic Cliffs, Carina · Webb, Jul 2022", href: "?moc=11/38931335&frame=icrs&epoch=J2000&skyimg=jwst", code: "Webb" },
          { label: "Cosmic Cliffs, Carina · Hubble", href: "?moc=11/38931335&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Stephan's Quintet · Webb, Jul 2022", href: "?moc=12/55344917&frame=icrs&epoch=J2000&skyimg=jwst", code: "Webb" },
          { label: "Stephan's Quintet · Pan-STARRS1", href: "?moc=12/55344917&frame=icrs&epoch=J2000&skyimg=ps1", code: "Pan-STARRS1" },
          { label: "Tarantula Nebula · Webb, Sep 2022", href: "?moc=10/8472280&frame=icrs&epoch=J2000&skyimg=jwst", code: "Webb" },
          { label: "Tarantula Nebula · ESO", href: "?moc=10/8472280&frame=icrs&epoch=J2000&skyimg=eso", code: "ESO" },
          { label: "Ring Nebula · Webb, Aug 2023", href: "?moc=13/243364674&frame=icrs&epoch=J2000&skyimg=jwst", code: "Webb" },
          { label: "Ring Nebula · Hubble", href: "?moc=13/243364674&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Ring Nebula · Pan-STARRS1", href: "?moc=13/243364674&frame=icrs&epoch=J2000&skyimg=ps1", code: "Pan-STARRS1" },
          { label: "Crab Nebula · Webb, Oct 2023", href: "?moc=11/24766036&frame=icrs&epoch=J2000&skyimg=jwst", code: "Webb" },
          { label: "Crab Nebula · Hubble", href: "?moc=11/24766036&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Whirlpool Galaxy · Hubble", href: "?moc=10/2823051&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Whirlpool Galaxy · Pan-STARRS1", href: "?moc=10/2823051&frame=icrs&epoch=J2000&skyimg=ps1", code: "Pan-STARRS1" },
          { label: "Whirlpool Galaxy · DSS2 plates", href: "?moc=10/2823051&frame=icrs&epoch=J2000&skyimg=dss", code: "DSS2" },
          { label: "Helix Nebula · ESO", href: "?moc=9/3014462&frame=icrs&epoch=J2000&skyimg=eso", code: "ESO" },
          { label: "Helix Nebula · Hubble", href: "?moc=9/3014462&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Horsehead Nebula · Hubble", href: "?moc=12/93611557&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Horsehead Nebula · ESO", href: "?moc=12/93611557&frame=icrs&epoch=J2000&skyimg=eso", code: "ESO" },
          { label: "Cat's Eye Nebula · Hubble", href: "?moc=14/760576343&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
          { label: "Spirograph Nebula (IC 418) · Hubble", href: "?moc=14/1390366414&frame=icrs&epoch=J2000&skyimg=hst", code: "Hubble" },
        ]
      },
      {
        category: "Guided views",
        sky: true,
        intro: "Several named points, a path and a chosen picture in one link: a small tour you can send, or show full screen as a display link.",
        items: [
          { label: "Eagle Nebula: the Pillars and their cluster, best pictures", href: "?hphexd=73175C2A9034~E0FA97F&frame=icrs&epoch=J2000&lbl=0:Pillars%20of%20Creation&lbl=1:Eagle%20Nebula%20cluster%2C%20NGC%206611&sty=s0:y,dash", code: "lbl=, Best" },
          { label: "Eagle Nebula: the same view in Hubble", href: "?hphexd=73175C2A9034~E0FA97F&frame=icrs&epoch=J2000&lbl=0:Pillars%20of%20Creation&lbl=1:Eagle%20Nebula%20cluster%2C%20NGC%206611&sty=s0:y,dash&skyimg=hst", code: "skyimg=hst" },
          { label: "Eagle Nebula, display link: just the sky", href: "?hphexd=73175C2A9034~E0FA97F&frame=icrs&epoch=J2000&lbl=0:Pillars%20of%20Creation&lbl=1:Eagle%20Nebula%20cluster%2C%20NGC%206611&sty=s0:y,dash&display&bare&lattice=0", code: "display, bare" },
          { label: "Carina: from the Cosmic Cliffs to Eta Carinae", href: "?hphexd=9482E1CCB145~095913A1C&frame=icrs&epoch=J2000&lbl=0:Cosmic%20Cliffs%20(Webb%2C%20July%202022)&lbl=1:Eta%20Carinae&sty=s0:y,dash&display", code: "display" },
          { label: "Carina, display link: just the sky", href: "?hphexd=9482E1CCB145~095913A1C&frame=icrs&epoch=J2000&lbl=0:Cosmic%20Cliffs%20(Webb%2C%20July%202022)&lbl=1:Eta%20Carinae&sty=s0:y,dash&display&bare&lattice=0", code: "display, bare" },
        ]
      },
      {
        category: "History, recomputed",
        sky: true,
        intro: "Worked out in your browser from the date (nothing is fetched), so any moment can be shared: the planets and the Sun from astronomy-engine, stars from their Gaia positions and motions.",
        items: [
          { label: "Galileo's Jupiter, 7–12 January 1610", href: "?wander=jupiter,from:1610-01-07T18:00,for:5d,step:1d,utc:1", code: "wander · 1610" },
          { label: "The Sun among the Hyades, eclipse of 29 May 1919", href: "?wander=sun,from:1919-05-29T12:00,for:2h,step:30m", code: "wander · 1919" },
          { label: "The “Wow!” signal, 15 August 1977: its two possible strips", href: "?smoc=10/12306789+12306791+12306802+12306808-12306809+12306811+12306814+12306853+12306855+12306866+12306872-12306873+12306875+12306878+12306900-12306901+12306903+12307220-12307221+12307223+12307266+12307272-12307273+12307275+12307278+12307300+12307586+12307592-12307593+12307595+12307598+12307620+11/49227155+49227161+49227189+49227200+49227202-49227203+49227212+49227214-49227215+49227241+49227248+49227250-49227251+49227260+49227262-49227263+49227411+49227417+49227445+49227458+49227470+49227497+49227506+49227518+49227589+49227609+49227637+49228869+49228889+49228917+49229058+49229070+49229097+49229106+49229118+49229189+49229204-49229206+49229209+49230336+49230338-49230339+49230348+49230350-49230351+49230377+49230384+49230386-49230387+49230396+49230398-49230399+49230469+49230484-49230486+49230489", code: "smoc · Big Ear" },
          { label: "Mars turns back, 2024–25", href: "?hphexd=5D7E8C23A25C~dC18221398D253~dB80C9C8149A8810323527EC2BC08338F60~dAB549648407C92292B4F8C4B0AC9FDD6F91A496077887A84FCC7851EAF31373B8B135F2791F8B940C7B11170FACD05FA1DAA7D2AD747A8ACFB809D6CFEC023732D2~dB8406624BF4B~dA1D2ED276443172A7E64832E826EF4D2F15575237~d9ED89DA327EB9791963E9A862850E1DA0CD79C7483E93B742CF2E1C~dA1A9C9814D313BEB19A18144296810D~dB2BD457DB10E2CBA0CC14102C63C2B7F0026DF8094B7D2710EB362702566AE409F40FDDC52C06C18B98EE71BC184CC2DE3FA&frame=icrs&epoch=J2000", code: "41 nights" },
          { label: "Barnard's Star, 1888–2100: seen, then projected", href: "?hphexd=7C2510C176BF~8=13C97AB41E518351609A6F82638EDCAD6E1C153EC518D435D20F14B8&frame=icrs&lbl=0:1888%20Harvard%20plate&lbl=1:1916%20Barnard&lbl=2:1950&lbl=3:1991%20Hipparcos&lbl=4:2016%20Gaia&lbl=5:2050%20(projected)&lbl=6:2075%20(projected)&lbl=7:2100%20(projected)&sty=p0-1:y,w3&sty=p3-4:y,w3&sty=p5-7:c,dash&sty=s4-6:c,dash", code: "212 years, lbl=" },
        ]
      },
      {
        category: "Stars, shapes and names",
        sky: true,
        intro: "Constellations, named stars, coloured sides and observing lists, to any precision: a single cell can be milliarcseconds across.",
        items: [
          { label: "Southern Cross & Pointers", href: "?hphexd=A885D1959FBD~06E5236548~17A1CF2BC~1B94F679CF~2D970CB85F7~323EA2B82AF&frame=icrs&epoch=J2000", code: "6 stars" },
          { label: "Matariki, the nine stars named", href: "?hphexd=01DA08C76E9C~d9AA1C745BB8B95D1A4F8B25B5402~dACFDD8560CD~d8F66EF94CC916E2214FEA8545E53BC70E&frame=icrs&epoch=J2000&lbl=0:Matariki&lbl=1:P%C5%8Dhutukawa&lbl=2:Tupu%C4%81nuku&lbl=3:Tupu%C4%81rangi&lbl=4:Wait%C4%AB&lbl=5:Wait%C4%81&lbl=6:Waipuna-%C4%81-rangi&lbl=7:Ururangi&lbl=8:Hiwa-i-te-rangi&sty=p0:y,w3", code: "9 stars, lbl=" },
          { label: "Big Dipper", href: "?hphexd=29EBDA955ED2~B65FAB4A723~BC257F7545E~BB916D04625~17EE8A93258E~17C2EEF32B49~15FFAEEB4719~BB916D04625&frame=icrs&epoch=J2000", code: "8 stars" },
          { label: "Andromeda Galaxy (M31): its catalogue outline as an ellipse", href: "?b64=UJXh8UCP&frame=icrs&epoch=J2000&ell=95.25arcmin_30.85arcmin_35&skyimg=dss", code: "ell=" },
          { label: "Big Dipper, named, Pointers in yellow", href: "?hphexd=29EBDA955ED2~B65FAB4A723~BC257F7545E~BB916D04625~17EE8A93258E~17C2EEF32B49~15FFAEEB4719~BB916D04625&frame=icrs&epoch=J2000&lbl=0:Alkaid&lbl=1:Mizar&lbl=2:Alioth&lbl=3:Megrez&lbl=4:Dubhe&lbl=5:Merak&lbl=6:Phecda&sty=s4:y,w3&sty=p4-5:y", code: "lbl= sty=" },
          { label: "Big Dipper, display link: CSV, DS9 and MOC downloads", href: "?hphexd=29EBDA955ED2~B65FAB4A723~BC257F7545E~BB916D04625~17EE8A93258E~17C2EEF32B49~15FFAEEB4719~BB916D04625&frame=icrs&epoch=J2000&lbl=0:Alkaid&lbl=1:Mizar&lbl=2:Alioth&lbl=3:Megrez&lbl=4:Dubhe&lbl=5:Merak&lbl=6:Phecda&sty=s4:y,w3&display&area&export=csv&export=reg&export=moc", code: "display, 3 exports" },
          { label: "Cassiopeia", href: "?hphexd=0BBDBB514403~dBB9DFDA4154EBD6E1594137E29393B40D0E35CC3A815A&frame=icrs&epoch=J2000", code: "5 stars" },
          { label: "Barnard's Star's Gaia cell", href: "?moc=12/130176548&frame=icrs&epoch=J2000", code: "MOC 12/130176548" },
          { label: "3C 273 to 3 milliarcseconds", href: "?moc=26/28909272840397966&frame=icrs&epoch=J2000", code: "MOC order 26" },
          { label: "A night's targets", href: "?hphexd=B7FCFBF264D9~dC410F558CF7238229E42E8F6B820FBED37B948146D8A88CCC53BFA948593C&frame=icrs&epoch=J2000", code: "6 targets" },
          { label: "Camera footprint on M51", href: "?hphexd=2B138AE52A4E~d7B0A0DE3B4DEE9DBB43541AE52A4E&frame=icrs&epoch=J2000", code: "4 corners" },
        ]
      },
      {
        category: "Say it, hear it",
        sky: true,
        intro: "A point of the sky as four words you can say aloud, or as a short tune: these links add ♪ Hear it under the sky, which plays the point's own music code on your music card (Sirius on the Music card is EF, DB, CA, CEA, DEA, DA, CEG, DGB), each group in its own octave, just as a place on Earth sounds (any sky link can ask for it with &amp;hear).",
        items: [
          { label: "M87* in four words", href: "?hpwen=hockey-question-magnet-tail.271&frame=icrs&epoch=J2000", code: "hockey-question-magnet-tail.271" },
          { label: "Sirius, to hear", href: "?moc=12/85770460&frame=icrs&epoch=J2000&skyimg=ps1&hear", code: "♪ Hear it" },
          { label: "Betelgeuse, to hear", href: "?moc=12/96710937&frame=icrs&epoch=J2000&skyimg=ps1&hear", code: "♪ Hear it" },
          { label: "Sagittarius A*, the black hole at the Galaxy's centre", href: "?moc=12/118088263&frame=icrs&epoch=J2000&skyimg=dss&hear", code: "♪ Hear it" },
        ]
      },
    ],

    credits: {
      lines: [
        'Created and developed by <a href="https://profiles.canterbury.ac.nz/Greg-O-Beirne" target="_blank">Greg O\'Beirne</a>, <a href="b%C2%B2s%C2%B2%20bounding%20box%20shortcut%20scheme.pdf" target="_blank">2012</a>–2026.',
        '© 2026 Greg O\'Beirne. Licensed under the <a href="https://www.mozilla.org/en-US/MPL/2.0/" target="_blank">Mozilla Public License 2.0</a>.',
        '<strong>Map Data</strong> - © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors (ODbL)',
        '<strong>Geocoding</strong> - <a href="https://nominatim.org/" target="_blank">Nominatim</a> (OpenStreetMap Foundation)',
        '<strong>Boundaries</strong> - <a href="https://overpass-api.de/" target="_blank">Overpass API</a> &amp; <a href="https://www.wikidata.org/" target="_blank">Wikidata</a> SPARQL',
		'<strong>Property parcels</strong> - <a href="https://data.linz.govt.nz/" target="_blank">LINZ Data Service</a> (CC&nbsp;BY&nbsp;4.0), <a href="https://www.pdok.nl/" target="_blank">Kadaster via PDOK</a>, <a href="https://apicarto.ign.fr/" target="_blank">IGN API Carto</a> / DGFiP (Licence Ouverte), <a href="https://www.spatial.nsw.gov.au/" target="_blank">NSW Spatial Services</a> (CC&nbsp;BY&nbsp;3.0&nbsp;AU), <a href="https://www.mass.gov/orgs/massgis-bureau-of-geographic-information" target="_blank">MassGIS</a>, <a href="https://www.nconemap.gov/" target="_blank">NC OneMap</a>',
        '<strong>Map Library</strong> - <a href="https://leafletjs.com/" target="_blank">Leaflet</a> (BSD-2-Clause)',
        '<strong>Geodesic Maths</strong> - <a href="https://geographiclib.sourceforge.io/" target="_blank">GeographicLib</a> by Charles Karney (MIT)',
        '<strong>H3</strong> - <a href="https://github.com/uber/h3-js" target="_blank">h3-js</a> by Uber Technologies (Apache 2.0)',
        '<strong>rHEALPix</strong> - ported from <a href="https://github.com/manaakiwhenua/rhealpixdggs-py" target="_blank">rhealpixdggs</a> by Alexander Raichev, Robert Gibb, Richard Law and contributors (MIT)',
        '<strong>Music Notation</strong> - <a href="https://www.vexflow.com/" target="_blank">VexFlow</a> (MIT)',
        '<strong>SHA3-512</strong> - <a href="https://github.com/emn178/js-sha3" target="_blank">js-sha3</a> by Yi-Cyuan Chen',
        '<strong>Map Tiles</strong> - <a href="https://www.openstreetmap.org/" target="_blank">OpenStreetMap</a>',
        '<strong>Street vectors</strong> (the turn to Sky) - <a href="https://openfreemap.org/" target="_blank">OpenFreeMap</a>, OpenMapTiles schema, © OpenStreetMap contributors',
        '<strong>Historical maps</strong> - Black Maps: Te Rūnanga o Ngāi Tahu, Environment Canterbury, LINZ and Archives New Zealand; <a href="https://www.swisstopo.admin.ch/" target="_blank">swisstopo</a>; <a href="https://www.ign.fr/" target="_blank">IGN</a> and the <a href="https://www.bnf.fr/" target="_blank">BnF</a> (Cassini map); <a href="https://www.vlaanderen.be/digitaal-vlaanderen" target="_blank">Digitaal Vlaanderen</a>; Great Britain 1888–1913 and London 1893–1896: reproduced with the permission of the <a href="https://maps.nls.uk/" target="_blank">National Library of Scotland</a>, served by <a href="https://www.maptiler.com/copyright/" target="_blank">MapTiler</a>',
        '<strong>Sky examples</strong> - gravitational-wave alert S200129m: sky map (BAYESTAR) from the LIGO Scientific Collaboration and the Virgo Collaboration public alerts, as distributed with <a href="https://github.com/cds-astro/mocpy" target="_blank">MOCPy</a>; SDSS footprint from the CDS HiPS coverage of SDSS DR9; the <q>Wow!</q> signal\'s two beam positions (J2000) from J. R. Ehman, Big Ear Radio Observatory, Ohio State University; Galileo\'s Jupiter and the 1919 Sun computed with <a href="https://github.com/cosinekitty/astronomy" target="_blank">Astronomy Engine</a>.',
        '<strong>Seabed</strong> - imagery reproduced from the GEBCO_2026 Grid, GEBCO Compilation Group (2026) GEBCO 2026 Grid (doi:10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa), <a href="https://www.gebco.net/" target="_blank">GEBCO</a>; <a href="https://www.ncei.noaa.gov/" target="_blank">NOAA National Centers for Environmental Information</a>; <a href="https://emodnet.ec.europa.eu/en/bathymetry" target="_blank">EMODnet Bathymetry Consortium</a>. Not for navigation.',
        '<strong>Sky imagery</strong> - <a href="https://aladin.cds.unistra.fr/" target="_blank">Aladin Lite</a> (CDS, Strasbourg; LGPL), showing the Digitized Sky Survey (STScI), Pan-STARRS1 DR1 (PS1 Science Consortium), and press images from the NASA/ESA <a href="https://esahubble.org/" target="_blank">Hubble</a> and NASA/ESA/CSA <a href="https://esawebb.org/" target="_blank">Webb</a> space telescopes and from <a href="https://www.eso.org/public/" target="_blank">ESO</a>, placed on the sky as HiPS by CDS (ODbL)',
        '<strong>Sky object names</strong> - <a href="https://simbad.cds.unistra.fr/" target="_blank">SIMBAD</a> and Sesame (CDS, Strasbourg)',
        '<strong>Palette</strong> - <a href="https://g-thomson.github.io/Manu/" target="_blank">Kererū</a> by Geoffrey Thomson',
        '<strong>BIP39 word lists</strong> from the <a href="https://github.com/bitcoin/bips/blob/master/bip-0039" target="_blank">BIP-39 specification</a>.',
		'<strong>German (DE-2048) word list</strong> - <a href="https://github.com/dys2p/wordlists-de" target="_blank">dys2p/wordlists-de</a> by <a href="https://github.com/dys2p" target="_blank">dys2p</a> (Unlicense / CC0 / BSD-3)',
        '<strong>NATO phonetic alphabet</strong> per ICAO Annex 10.',
      ]
    },
	socialImage: {
  src: 'geosonify.png',
  alt: 'geosonify!'  // ← translators replace this with their language's equivalent
}

  }; // end GEOSONIFY_FAQ

})(typeof window !== 'undefined' ? window : this);
