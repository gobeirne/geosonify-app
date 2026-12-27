/*
  geosonify-picture.js v1.83 — a picture lined up on the Earth map, carried in the link

  WP3.10 (6 Dec 2026). Any picture on the web (an old plan, a scanned map, a
  drone photo) drawn on the map where it belongs, rotated and stretched, with
  an opacity slider. The picture stays where it is; the link carries only its
  address and where its corners go:

    pic=commons:<File name>        a Wikimedia Commons file (the short form)
    pic=<https URL>                any other picture
    picfit=<TL>~<TR>~<BL>          where the picture's top-left, top-right and
                                   bottom-left corners go, as 9-character codes
                                   of the core profile's Base64 grid (about
                                   0.2 m; core profile §2, decodable by any
                                   core decoder). Three corners fix position,
                                   size, rotation and skew: an affine fit, the
                                   same as a world file.

    picop=<0-100>                  optional: how opaque the picture opens (v1.2)
    picswipe=v50 | h40             optional: a ⇆ divider, the picture on the left
                                   (or above) of it, at that percentage (v1.6)

  Lining a picture up (v1.2, reworked in v1.3 after Greg's first try):
  add(address) puts a picture in the middle of the view at half opacity and
  starts Adjust. In Adjust, a drag that starts on the picture moves it;
  corner handles resize it with the opposite corner fixed (aspect locked by
  default; unlocked, they stretch); the round handle rotates it. Everything
  else is the map's own: pan, wheel zoom, pinch zoom. Match points: tap a
  place on the picture and a pair of pins appears, Pic 1 on it and Map 1
  beside it; drag Map 1 to where that place is on the map, and the picture
  follows.
  Both pins stay draggable. One pair shifts the picture; two or more also
  turn and scale it (a similarity, least squares); with the aspect free and
  four or more pairs, it also stretches and skews (an affine), and the panel
  shows how far each pair misses, in metres.

  A KML GroundOverlay (LatLonBox with rotation, or gx:LatLonQuad) reads in and
  writes out, so pictures aligned for Google Earth, or by Wikimedia's overlay
  tools, carry over.

  A world file reads in and writes out too (v1.5, js/lib/geosonify-worldfile.js),
  for GIS: the bar's ⤓ menu offers KML or a world file in degrees, with a GDAL
  .aux.xml naming the coordinate system. A world file is tied to the pixel size
  of the picture it was made for, so originalSize() asks Wikimedia Commons for
  the original's size (the map shows a copy at most 2560 pixels wide). The
  app's KML export puts the picture's GroundOverlay beside the shape.

  GeoTIFF (v1.82, 27 Dec): the ⤓ menu also saves the picture as one file with
  its place inside it, for GIS (js/lib/geosonify-geotiff.js, loaded when first
  used). A display link offers these files as buttons with export=tif, kmz or
  wld, and starts one by itself with dl=tif (index.html, buildViewerTag).

  ⇆ on the bar (v1.6) compares the picture with the map under a divider. The
  divider slides a window over the picture (v1.81) rather than changing a
  clip-path, which made phones redraw the whole picture for every movement.

  KMZ (v1.8, 24 Dec): the bar's ⤓ menu also saves a KMZ with the picture
  inside (js/lib/geosonify-kmz.js), and a picture can come from a KMZ on this
  device ('local:<file name>', shown from a blob: address). A local picture
  can be lined up, compared and saved like any other, but a link cannot
  carry it, so queryParams() leaves it out: to share it in a link, the
  picture must be on the web (Wikimedia Commons, or any https address).

  Handles work in metres (v1.7, 23 Dec). Moving, resizing and turning the
  picture used to be done in screen pixels, which are Web Mercator. A picture
  squared up there is not square in the local plane in metres that KML's
  LatLonBox uses, and for a large picture the two differ: the Waterloo
  campaign map (114 km tall) came out 0.013° from square after a KML import
  and some dragging, and lost 13 m at its corners when exported. Now every
  handle works in that plane in metres: a move keeps the picture's shape
  exactly, a turn and a resize keep its angles, so a square picture stays
  square and a picture skewed on purpose (a four-pair Match points fit with
  the aspect free, a world file, a gx:LatLonQuad) keeps its skew. Skew only
  arrives by those routes, the panel says how much there is, and KML export
  writes a gx:LatLonQuad instead of a LatLonBox when there is any (more than
  0.001°), so nothing is quietly dropped.

  KML's rotation is counter-clockwise about the box's centre. It is applied
  here in a local plane in metres (longitude scaled by cos latitude), the usual
  reading; over the few kilometres an overlay covers, the choice of plane
  changes corners by well under the 0.2 m the link keeps.

  Between its corners the picture is LINEAR IN LATITUDE AND LONGITUDE, as a
  KML GroundOverlay is (and a world file in degrees). The map is Mercator, so
  a picture spanning more than a few kilometres north to south is drawn in
  horizontal strips, each its own affine fit, enough of them that no row is
  more than half a screen pixel from where it belongs (at most 48). Without
  this a 500 km satellite picture would sit 1.8 km off in its middle.

  The picture is drawn as ordinary <img>s with CSS transforms, so its
  server need not allow cross-site reading (CORS): anything a web page can
  show, this can. Its server does see who opens the link.

  API (window.GeosonifyPicture):
    set(pic, corners, opts)   show it (map found when ready); corners {tl,tr,bl} as [lat,lon];
                              pic 'local:<name>' with opts.url (a blob: address) for a picture on this device
    fileName()                the picture's own file name
    clear()                   take it off
    get()                     { pic, corners, url, page, name, opacity } or null
    queryParams()             '' or '&pic=…&picfit=…' for links
    fromUrlParams(params)     read pic=/picfit= (URLSearchParams); true if set
    parseGroundOverlay(text)  { href, pic, name, description, corners } or null
    toKml()                   GroundOverlay KML of the shown picture
    originalSize(pic)         Promise of [width, height] of the picture's own file
    saveGeoTiff()             save the picture as a GeoTIFF (v1.82)
    saveKml() / saveKmz()     save its GroundOverlay, alone or with the picture inside
    downloadWorldFile()       save a world file and .aux.xml for the shown picture
    b64Encode / b64Decode     the core profile's Base64 grid
    boxToCorners / cornersToBox
    skewDeg(corners)          how far from square, in degrees, in the LatLonBox's plane (v1.7)
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.83';
  var MAX_STRIPS = 48;
  var A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var LEVELS = 9;
  var GEOTIFF_JS = 'js/lib/geosonify-geotiff.js?v=20261227';
  var COMMONS_WIDTH = 2560;           // a phone-sized copy; smaller originals come whole
  var M_PER_DEG = 111320;
  var D2R = Math.PI / 180;

  // ── Base64 grid (core profile §2): row from the north, column from the west ──
  function b64Encode(lat, lon, levels) {
    var la0 = -90, la1 = 90, lo0 = -180, lo1 = 180, out = '';
    for (var k = 0; k < (levels || LEVELS); k++) {
      var dl = (la1 - la0) / 8, dn = (lo1 - lo0) / 8;
      var row = Math.min(7, Math.max(0, Math.floor((la1 - lat) / dl)));
      var col = Math.min(7, Math.max(0, Math.floor((lon - lo0) / dn)));
      out += A64.charAt(row * 8 + col);
      la1 = la1 - dl * row; la0 = la1 - dl; lo0 = lo0 + dn * col; lo1 = lo0 + dn;
    }
    return out;
  }
  function b64Decode(code) {
    var la0 = -90, la1 = 90, lo0 = -180, lo1 = 180;
    for (var k = 0; k < code.length; k++) {
      var i = A64.indexOf(code.charAt(k));
      if (i < 0) return null;
      var dl = (la1 - la0) / 8, dn = (lo1 - lo0) / 8;
      la1 = la1 - dl * (i >> 3); la0 = la1 - dl; lo0 = lo0 + dn * (i & 7); lo1 = lo0 + dn;
    }
    return [(la0 + la1) / 2, (lo0 + lo1) / 2];
  }

  // ── Picture addresses ──
  function commonsName(url) {
    var m = /^https?:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^\/?#]+)/i.exec(String(url || ''));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function picFromUrl(url) {
    var n = commonsName(url);
    if (!n) {                                         // a Commons file page or Special:FilePath
      var m = /^https?:\/\/commons\.(?:m\.)?wikimedia\.org\/wiki\/(?:File:|Special:FilePath\/)([^?#]+)/i.exec(String(url || ''));
      if (m) n = decodeURIComponent(m[1]);
    }
    return n ? 'commons:' + n.replace(/ /g, '_') : String(url || '').replace(/^http:\/\//i, 'https://');
  }
  function resolve(pic) {
    var p = String(pic || '').trim();
    var m = /^commons:(.+)$/i.exec(p);
    if (m) {
      var name = m[1].replace(/ /g, '_');
      return { url: 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(name) + '?width=' + COMMONS_WIDTH,
               page: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(name),
               name: name.replace(/_/g, ' ').replace(/\.[a-z0-9]+$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2') };
    }
    if (/^https:\/\/[^\s]+$/i.test(p)) {
      return { url: p, page: p, name: decodeURIComponent(p.split(/[?#]/)[0].split('/').pop() || 'Picture') };
    }
    return null;                      // http: and anything else are refused
  }

  // ── Corners ⇄ KML LatLonBox ──
  // Local plane at (lat0, lon0): x east, y north, in metres.
  function toLocal(c, lat0, lon0) {
    return [(c[1] - lon0) * M_PER_DEG * Math.cos(lat0 * D2R), (c[0] - lat0) * M_PER_DEG];
  }
  function fromLocal(x, y, lat0, lon0) {
    return [lat0 + y / M_PER_DEG, lon0 + x / (M_PER_DEG * Math.cos(lat0 * D2R))];
  }
  function boxToCorners(b) {
    var lat0 = (b.north + b.south) / 2, lon0 = (b.east + b.west) / 2;
    var hw = (b.east - b.west) / 2 * M_PER_DEG * Math.cos(lat0 * D2R);
    var hh = (b.north - b.south) / 2 * M_PER_DEG;
    var t = (b.rotation || 0) * D2R, c = Math.cos(t), s = Math.sin(t);
    function at(x, y) { return fromLocal(x * c - y * s, x * s + y * c, lat0, lon0); }
    return { tl: at(-hw, hh), tr: at(hw, hh), bl: at(-hw, -hh) };
  }
  function cornersToBox(k) {
    var lat0 = (k.tr[0] + k.bl[0]) / 2, lon0 = (k.tr[1] + k.bl[1]) / 2;   // centre: middle of a diagonal
    var tl = toLocal(k.tl, lat0, lon0), tr = toLocal(k.tr, lat0, lon0), bl = toLocal(k.bl, lat0, lon0);
    var ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = tl[0] - bl[0], vy = tl[1] - bl[1];
    var w = Math.hypot(ux, uy), h = Math.hypot(vx, vy);
    var rot = Math.atan2(uy, ux) / D2R;
    var hwDeg = w / 2 / (M_PER_DEG * Math.cos(lat0 * D2R)), hhDeg = h / 2 / M_PER_DEG;
    return { north: lat0 + hhDeg, south: lat0 - hhDeg, east: lon0 + hwDeg, west: lon0 - hwDeg, rotation: rot };
  }

  // How far the picture is from square, in degrees, in the LatLonBox's
  // plane in metres (0 for a rectangle; positive or negative).
  function skewDeg(k) {
    var lat0 = (k.tr[0] + k.bl[0]) / 2, lon0 = (k.tr[1] + k.bl[1]) / 2;
    var tl = toLocal(k.tl, lat0, lon0), tr = toLocal(k.tr, lat0, lon0), bl = toLocal(k.bl, lat0, lon0);
    var ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = tl[0] - bl[0], vy = tl[1] - bl[1];
    var nu = Math.hypot(ux, uy), nv = Math.hypot(vx, vy);
    if (!nu || !nv) return 0;
    return 90 - Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (nu * nv)))) / D2R;
  }
  var SKEW_KML_DEG = 0.001;

  // ── Link values ──
  function picfitValue(k) {
    return [k.tl, k.tr, k.bl].map(function (c) { return b64Encode(c[0], c[1], LEVELS); }).join('~');
  }
  function parsePicfit(v) {
    var parts = String(v || '').split('~');
    if (parts.length !== 3) return null;
    var pts = parts.map(function (s) { return /^[A-Za-z0-9_-]{4,16}$/.test(s) ? b64Decode(s) : null; });
    if (pts.some(function (p) { return !p; })) return null;
    return { tl: pts[0], tr: pts[1], bl: pts[2] };
  }

  // ── KML GroundOverlay in ──
  function parseGroundOverlay(text) {
    var t = String(text || '');
    if (!/<GroundOverlay[\s>]/i.test(t)) return null;
    function tag(name, src) { var m = new RegExp('<(?:[a-z]+:)?' + name + '[^>]*>([\\s\\S]*?)</(?:[a-z]+:)?' + name + '>', 'i').exec(src || t); return m ? m[1].trim() : null; }
    var go = tag('GroundOverlay');
    var href = tag('href', go);
    if (!href) return null;
    href = href.replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/&amp;/g, '&');
    var corners = null;
    var quad = tag('LatLonQuad', go);
    if (quad) {
      // lower-left, lower-right, upper-right, upper-left (lon,lat[,alt])
      var q = (tag('coordinates', quad) || '').trim().split(/\s+/).map(function (s) { var a = s.split(','); return [+a[1], +a[0]]; });
      if (q.length >= 4 && q.every(function (p) { return isFinite(p[0]) && isFinite(p[1]); })) corners = { tl: q[3], tr: q[2], bl: q[0] };
    }
    var box = tag('LatLonBox', go);
    if (!corners && box) {
      var b = { north: +tag('north', box), south: +tag('south', box), east: +tag('east', box), west: +tag('west', box), rotation: +(tag('rotation', box) || 0) };
      if ([b.north, b.south, b.east, b.west].every(isFinite)) corners = boxToCorners(b);
    }
    if (!corners) return null;
    return { href: href, pic: picFromUrl(href), name: tag('name', go) || '', description: (tag('description', go) || '').replace(/<[^>]+>/g, ''), corners: corners };
  }

  // ── Drawing ──
  var state = null;      // { pic, corners, url, page, name, opacity, layer, map }
  var bar = null, barName = null, barOp = null, barKml = null, barAdj = null, barMenu = null, barSwipe = null;

  /*
    The picture's pixel (u, v) is at TL + (TR-TL)·u/W + (BL-TL)·v/H in
    latitude and longitude. Each strip of rows [r0, r1] gets the affine fit
    that is exact at its own three corners after projection; a wrapper div
    carries the opacity, so the strips' half-pixel overlaps leave no seams.
  */
  function makeLayer(L, url, corners, opacity) {
    var k0 = corners;
    function at(u, v, W, H) {
      var corners = k0;   // [lat, lon] of picture pixel (u, v)
      var tl = corners.tl, tr = corners.tr, bl = corners.bl;
      return [tl[0] + (tr[0] - tl[0]) * u / W + (bl[0] - tl[0]) * v / H,
              tl[1] + (tr[1] - tl[1]) * u / W + (bl[1] - tl[1]) * v / H];
    }
    var Layer = L.Layer.extend({
      onAdd: function (map) {
        this._map = map;
        var box = this._box = L.DomUtil.create('div', 'leaflet-zoom-hide gs-picture-layer');
        box.style.position = 'absolute'; box.style.left = '0px'; box.style.top = '0px';
        box.style.pointerEvents = 'none';
        box.style.opacity = String(opacity);
        // The strips sit in an inner box, which ⇆ holds still while the outer one slides.
        var inner = this._inner = L.DomUtil.create('div', 'gs-picture-inner', box);
        inner.style.position = 'absolute'; inner.style.left = '0px'; inner.style.top = '0px';
        this._strips = [];
        var probe = this._probe = new Image();         // one load; strips reuse the cached picture
        probe.onload = L.Util.bind(function () { this._place(); if (state && state.onLoad) state.onLoad(); }, this);
        probe.onerror = function () { if (state && state.onError) state.onError(); };
        probe.src = url;
        map.getPanes().overlayPane.appendChild(box);
        map.on('zoomend viewreset moveend resize', this._place, this);
        this._place();
      },
      onRemove: function (map) {
        map.off('zoomend viewreset moveend resize', this._place, this);
        if (this._box && this._box.parentNode) this._box.parentNode.removeChild(this._box);
        this._box = null; this._inner = null; this._strips = []; this._probe = null;
      },
      setOpacity: function (x) { if (this._box) this._box.style.opacity = String(x); },
      setCorners: function (k) { k0 = k; this._place(); },
      /*
        ⇆: show only the part of the picture inside a w × h window whose
        top-left corner is at layer point (x, y); null shows all of it. The box
        becomes the window and the inner box is moved back by the same amount.
        Only two transforms change as the divider moves, so the browser slides
        an already drawn picture instead of drawing it again.
      */
      setWindow: function (win) {
        var b = this._box && this._box.style, n = this._inner && this._inner.style;
        if (!b || !n) return;
        if (!win) {
          b.overflow = b.width = b.height = b.transform = b.willChange = n.transform = n.willChange = '';
          return;
        }
        var x = Math.round(win.x), y = Math.round(win.y);   // whole pixels: the two moves cancel exactly
        b.overflow = 'hidden'; b.width = win.w + 'px'; b.height = win.h + 'px';
        b.willChange = n.willChange = 'transform';
        b.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        n.transform = 'translate3d(' + (-x) + 'px,' + (-y) + 'px,0)';
      },
      size: function () { var pr = this._probe; return pr && pr.naturalWidth ? [pr.naturalWidth, pr.naturalHeight] : null; },
      _strip: function (i) {
        var img = this._strips[i];
        if (img) return img;
        img = this._strips[i] = L.DomUtil.create('img', 'gs-picture', this._inner);
        img.alt = '';
        img.style.position = 'absolute'; img.style.left = '0px'; img.style.top = '0px';
        img.style.transformOrigin = '0 0'; img.style.maxWidth = 'none'; img.style.pointerEvents = 'none';
        img.src = this._probe.src;
        return img;
      },
      _place: function () {
        var map = this._map, pr = this._probe;
        if (!map || !pr || !pr.naturalWidth) return;
        var W = pr.naturalWidth, H = pr.naturalHeight;
        function pt(ll) { return map.latLngToLayerPoint(ll); }
        // How far the middle row would sit from the straight affine, in pixels.
        var top = pt(at(W / 2, 0, W, H)), bot = pt(at(W / 2, H, W, H)), mid = pt(at(W / 2, H / 2, W, H));
        var bow = Math.hypot(mid.x - (top.x + bot.x) / 2, mid.y - (top.y + bot.y) / 2);
        var n = Math.max(1, Math.min(MAX_STRIPS, Math.ceil(Math.sqrt(bow / 0.5))));
        while (this._strips.length > n) { var x = this._strips.pop(); if (x.parentNode) x.parentNode.removeChild(x); }
        for (var i = 0; i < n; i++) {
          var img = this._strip(i);
          var r0 = H * i / n, r1 = H * (i + 1) / n;
          var q0 = pt(at(0, r0, W, H)), q1 = pt(at(W, r0, W, H)), q2 = pt(at(0, r1, W, H));
          var a = (q1.x - q0.x) / W, b = (q1.y - q0.y) / W, c = (q2.x - q0.x) / (r1 - r0), d = (q2.y - q0.y) / (r1 - r0);
          img.style.width = W + 'px'; img.style.height = H + 'px';
          img.style.transform = 'matrix(' + [a, b, c, d, q0.x - c * r0, q0.y - d * r0].join(',') + ')';
          img.style.clipPath = n === 1 ? '' : 'inset(' + Math.max(0, r0 - 0.5) + 'px 0 ' + Math.max(0, H - r1 - 0.5) + 'px 0)';
        }
        if (state && state.fitPending) { state.fitPending = false; fitTo(map); }
        if (state && state.layer === this) placeHandles();
      }
    });
    return new Layer();
  }

  function fitTo(map) {
    if (!state || !global.L) return;
    var k = state.corners;
    if (state.fitIf && !state.fitIf()) return;
    var br = [k.tr[0] + k.bl[0] - k.tl[0], k.tr[1] + k.bl[1] - k.tl[1]];
    try { map.fitBounds(global.L.latLngBounds([k.tl, k.tr, k.bl, br]), { padding: [16, 16], animate: false }); } catch (e) {}
  }

  function getMap() {
    try { return (global.MapManager && global.MapManager.getMap && global.MapManager.getMap()) || null; } catch (e) { return null; }
  }

  function buildBar(map) {
    if (bar && bar.parentNode === map.getContainer()) return;
    var L = global.L;
    bar = document.createElement('div');
    bar.className = 'gs-picture-bar';
    bar.setAttribute('style', 'position:absolute; left:54px; right:10px; top:10px; z-index:1000; display:none; align-items:center; gap:8px; ' +
      'padding:5px 6px 5px 10px; border-radius:10px; background:rgba(255,255,255,.94); color:#1c1c1e; ' +
      'font:12.5px/1.3 -apple-system,system-ui,"Segoe UI",sans-serif; box-shadow:0 1px 5px rgba(0,0,0,.3);');
    barName = document.createElement('a');
    barName.target = '_blank'; barName.rel = 'noopener';
    barName.setAttribute('style', 'flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#325756; text-decoration:none; font-weight:600;');
    barOp = document.createElement('input');
    barOp.type = 'range'; barOp.min = '0'; barOp.max = '100'; barOp.value = '100';
    barOp.title = 'Opacity: slide down to see the map under the picture';
    barOp.setAttribute('aria-label', 'Picture opacity');
    barOp.setAttribute('style', 'flex:0 1 76px; width:76px; min-width:44px;');
    var adj = barAdj = document.createElement('button');
    adj.type = 'button'; adj.textContent = '✎'; adj.title = 'Line the picture up: move, scale, rotate, or match points';
    var swp = barSwipe = document.createElement('button');
    swp.type = 'button'; swp.textContent = '⇆'; swp.title = 'Compare: the picture on one side of a divider, the map on the other';
    var kml = barKml = document.createElement('button');
    kml.type = 'button'; kml.textContent = '⤓'; kml.title = 'Save this alignment: GeoTIFF or a world file for GIS, or KML for Google Earth';
    kml.setAttribute('aria-haspopup', 'true');
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.title = 'Take the picture off';
    [adj, swp, kml, x].forEach(function (b) {
      b.setAttribute('style', 'flex:0 0 auto; height:28px; min-width:28px; padding:0 6px; border-radius:8px; border:1px solid #c6c6c8; background:#fff; color:#1c1c1e; cursor:pointer; font-size:12px;');
    });
    [barName, barOp, adj, swp, kml, x].forEach(function (n) { bar.appendChild(n); });
    swp.addEventListener('click', function () {
      if (!state) return;
      setSwipe(state.swipe ? null : { o: 'v', p: 50 });
    });
    adj.addEventListener('click', function () { if (adjusting) stopAdjust(); else startAdjust(); });
    if (L && L.DomEvent) { L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar); }
    barOp.addEventListener('input', function () {
      if (!state) return;
      state.opacity = (+barOp.value || 0) / 100;
      if (state.layer) state.layer.setOpacity(state.opacity);
    });
    barOp.addEventListener('change', function () { changed(); });
    // ⤓ opens a small menu: KML (Google Earth) or a world file (GIS).
    barMenu = document.createElement('div');
    barMenu.className = 'gs-picture-menu';
    barMenu.setAttribute('style', 'position:absolute; right:40px; top:42px; display:none; flex-direction:column; gap:4px; padding:6px; ' +
      'border-radius:10px; background:#fff; box-shadow:0 2px 8px rgba(0,0,0,.3); z-index:1001;');
    [['GeoTIFF for GIS', function () { saveGeoTiff(); }],
     ['KML for Google Earth', function () { saveKml(); }],
     ['KMZ, with the picture inside', function () { saveKmz(); }],
     ['World file for GIS', function () { downloadWorldFile(); }]].forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = it[0];
      b.setAttribute('style', 'text-align:left; padding:6px 10px; border-radius:8px; border:1px solid #c6c6c8; background:#fff; color:#1c1c1e; cursor:pointer; font-size:12.5px; white-space:nowrap;');
      b.addEventListener('click', function () { barMenu.style.display = 'none'; if (state) it[1](); });
      barMenu.appendChild(b);
    });
    bar.appendChild(barMenu);
    kml.addEventListener('click', function () {
      if (!state) return;
      barMenu.style.display = barMenu.style.display === 'none' ? 'flex' : 'none';
    });
    // A tap anywhere else closes the menu.
    document.addEventListener('pointerdown', function (e) {
      if (barMenu && barMenu.style.display !== 'none' && !bar.contains(e.target)) barMenu.style.display = 'none';
    }, true);
    x.addEventListener('click', function () { clear(); });
    map.getContainer().appendChild(bar);
  }
  function syncBar() {
    if (!bar) return;
    if (!state) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    var label = state.failed ? 'Picture not shown: it could not be loaded from ' + (state.url.split('/')[2] || 'its site')
                             : '🖼 ' + (state.name || 'Picture');
    barName.textContent = label;
    barName.href = state.page || state.url;
    barName.title = label + ' — open its page';
    barOp.style.display = state.failed ? 'none' : '';
    barKml.style.display = state.failed ? 'none' : '';
    barSwipe.style.display = state.failed ? 'none' : '';
    barSwipe.style.background = state.swipe ? '#325756' : '#fff';
    barSwipe.style.color = state.swipe ? '#fff' : '#1c1c1e';
    if (state.failed && barMenu) barMenu.style.display = 'none';
    // Lining up belongs to the editor, not to display links (viewers).
    var viewer = !!global.DISPLAY_MODE || !!(document.body && document.body.classList.contains('display-mode'));
    barAdj.style.display = (state.failed || viewer) ? 'none' : '';
    barAdj.style.background = adjusting ? '#325756' : '#fff';
    barAdj.style.color = adjusting ? '#fff' : '#1c1c1e';
    barOp.value = String(Math.round(state.opacity * 100));
  }

  // fromLink: the picture arrived with a link; nobody has lined it up here.
  function changed(fromLink) {
    try { if (global.dispatchEvent) global.dispatchEvent(new CustomEvent('geosonify:picture', { detail: Object.assign({ fromLink: !!fromLink }, get()) })); } catch (e) {}
  }

  var _waitTimer = null;
  function apply() {
    if (!state) return;
    var map = getMap(), L = global.L;
    if (!map || !L) {                                     // the map is not up yet: try again shortly
      if (!_waitTimer) _waitTimer = setTimeout(function () { _waitTimer = null; apply(); }, 300);
      return;
    }
    buildBar(map);
    if (state.layer && state.map === map) { syncBar(); return; }
    var mine = state;
    mine.onError = function () { if (state === mine) { mine.failed = true; syncBar(); changed(); } };
    mine.layer = makeLayer(L, mine.url, mine.corners, mine.opacity);
    mine.map = map;
    mine.layer.addTo(map);
    if (!map._gsPicSwipeHooked) {
      map._gsPicSwipeHooked = true;
      map.on('move zoomend viewreset resize', placeSwipe);
    }
    placeSwipe();
    syncBar();
  }

  // ════════════════════════════ ⇆ Compare (v1.6) ════════════════════════════
  /*
    A divider across the map: the picture shows on one side (left of a
    vertical divider, above a horizontal one) and the map on the other. Drag
    the divider; tap its knob to turn it between vertical and horizontal.
    Links carry it as picswipe=v50 or h40 (the divider's position, in percent
    of the map's width or height), added beside picop=. Hidden while lining up.
  */
  var swipeEl = null;
  function parseSwipe(v) {
    var m = /^([vh])(\d{1,3})$/.exec(String(v || ''));
    return m ? { o: m[1], p: Math.min(100, +m[2]) } : null;
  }
  function swipeString(sw) { return sw ? sw.o + Math.round(sw.p) : null; }
  function setSwipe(sw) {
    if (!state) return;
    state.swipe = sw;
    placeSwipe();
    syncBar();
    changed();
  }
  function ensureSwipeEl(map) {
    var c = map.getContainer();
    if (swipeEl && swipeEl.parentNode === c) return swipeEl;
    var el = swipeEl = document.createElement('div');
    el.className = 'gs-pic-swipe';
    var line = document.createElement('div'), knob = document.createElement('div');
    line.className = 'gs-pic-swipe-line'; knob.className = 'gs-pic-swipe-knob';
    knob.textContent = '⇆';
    knob.title = 'Drag to compare; tap to turn the divider';
    el.appendChild(line); el.appendChild(knob);
    c.appendChild(el);
    if (!document.getElementById('gs-pic-swipe-css')) {
      var st = document.createElement('style');
      st.id = 'gs-pic-swipe-css';
      st.textContent =
        '.gs-pic-swipe{position:absolute;z-index:640;will-change:left,top,transform;touch-action:none;-webkit-user-select:none;user-select:none;}' +
        '.gs-pic-swipe.v{top:0;bottom:0;width:44px;margin-left:-22px;cursor:ew-resize;}' +
        '.gs-pic-swipe.h{left:0;right:0;height:44px;margin-top:-22px;cursor:ns-resize;}' +
        '.gs-pic-swipe-line{position:absolute;background:#fff;box-shadow:0 0 3px rgba(0,0,0,.6);pointer-events:none;}' +
        '.gs-pic-swipe.v .gs-pic-swipe-line{top:0;bottom:0;left:20px;width:4px;}' +
        '.gs-pic-swipe.h .gs-pic-swipe-line{left:0;right:0;top:20px;height:4px;}' +
        '.gs-pic-swipe-knob{position:absolute;width:36px;height:36px;border-radius:50%;background:#fff;color:#325756;' +
        'box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:16px/1 system-ui,sans-serif;}' +
        '.gs-pic-swipe.v .gs-pic-swipe-knob{left:4px;top:62%;margin-top:-18px;}' +
        '.gs-pic-swipe.h .gs-pic-swipe-knob{top:4px;left:62%;margin-left:-18px;}' +
        '.gs-pic-swipe.h .gs-pic-swipe-knob{transform:rotate(90deg);}';
      document.head.appendChild(st);
    }
    var L = global.L;
    if (L && L.DomEvent) { L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el); }
    var drag = null;
    el.addEventListener('pointerdown', function (e) {
      if (!state || !state.swipe) return;
      e.preventDefault(); e.stopPropagation();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), moved: false, knob: e.target === knob };
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id || !state || !state.swipe) return;
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
      if (!drag.moved) return;
      var r = c.getBoundingClientRect();
      state.swipe.p = state.swipe.o === 'v'
        ? Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100))
        : Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100));
      placeSwipe();
    });
    var end = function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      if (!state || !state.swipe) return;
      if (!d.moved && d.knob && Date.now() - d.t < 400) state.swipe.o = state.swipe.o === 'v' ? 'h' : 'v';
      state.swipe.p = Math.round(state.swipe.p);
      placeSwipe();
      changed();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    return el;
  }
  function placeSwipe() {
    var on = !!(state && state.swipe && !state.failed && !adjusting && state.layer && state.map);
    var box = on ? state.layer._box : null;
    if (!on || !box) {
      if (swipeEl) swipeEl.style.display = 'none';
      if (state && state.layer) state.layer.setWindow(null);
      return;
    }
    var map = state.map, sz = map.getSize(), sw = state.swipe;
    var el = ensureSwipeEl(map);
    el.style.display = '';
    el.className = 'gs-pic-swipe ' + sw.o;
    // The window is the size of the map, with its right (or bottom) edge at the divider.
    var o = map.containerPointToLayerPoint([0, 0]);
    if (sw.o === 'v') {
      var x = sz.x * sw.p / 100;
      el.style.left = x + 'px'; el.style.top = '';
      state.layer.setWindow({ x: o.x + x - sz.x, y: o.y, w: sz.x, h: sz.y });
    } else {
      var y = sz.y * sw.p / 100;
      el.style.top = y + 'px'; el.style.left = '';
      state.layer.setWindow({ x: o.x, y: o.y + y - sz.y, w: sz.x, h: sz.y });
    }
  }

  /*
    set(pic, corners, opts): pic is 'commons:<name>' or an https URL; corners
    { tl, tr, bl } as [lat, lon]. opts: { name, page, opacity, fit } — fit
    true frames the map on the picture. Returns false if pic or corners are
    unusable.
  */
  function set(pic, corners, opts) {
    opts = opts || {};
    var r = resolve(pic);
    // A picture on this device (from a KMZ): shown from its blob: address.
    if (!r && /^local:./i.test(String(pic || '')) && /^blob:/i.test(String(opts.url || ''))) {
      r = { url: opts.url, page: null, name: String(pic).slice(6).replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ') };
    }
    if (!r || !corners || !corners.tl || !corners.tr || !corners.bl) return false;
    clear(true);
    state = { pic: String(pic).trim(), corners: corners, url: r.url, page: opts.page || r.page,
              name: opts.name || r.name, opacity: opts.opacity == null ? 1 : opts.opacity, layer: null, map: null, failed: false,
              // fit: frame the map on the picture now; fitIf: a test run once the
              // picture has loaded (a link with no place of its own is framed on it).
              fitPending: !!(opts.fit || opts.fitIf), fitIf: opts.fitIf || null, onLoad: opts.onLoad || null,
              swipe: opts.swipe || null };
    apply();
    var m = getMap();
    if (opts.fit && m) fitTo(m);
    changed(!!opts.fitIf);
    return true;
  }
  function clear(quiet) {
    if (adjusting) stopAdjust(true);
    if (state && state.layer && state.map) { try { state.map.removeLayer(state.layer); } catch (e) {} }
    state = null;
    placeSwipe();
    syncBar();
    if (!quiet) changed();
  }
  function get() {
    if (!state) return null;
    return { pic: state.pic, corners: state.corners, url: state.url, page: state.page, name: state.name,
             opacity: state.opacity, failed: state.failed, swipe: swipeString(state.swipe), local: isLocal() };
  }
  function isLocal() { return !!(state && /^local:/i.test(state.pic)); }
  function queryParams() {
    if (!state || state.failed || isLocal()) return '';
    var p = state.pic;
    var enc = /^commons:/i.test(p) ? 'commons:' + encodeURIComponent(p.slice(8)) : encodeURIComponent(p);
    var op = Math.round(state.opacity * 100);
    return '&pic=' + enc + '&picfit=' + picfitValue(state.corners) + (op < 100 ? '&picop=' + op : '') +
      (state.swipe ? '&picswipe=' + swipeString(state.swipe) : '');
  }
  function fromUrlParams(params, opts) {
    var pic = params.get('pic'), fit = params.get('picfit');
    if (!pic && !fit) return false;
    var corners = parsePicfit(fit);
    if (!pic || !corners || !resolve(pic)) return null;           // present but unusable
    var op = params.get('picop'), o = null;
    if (op != null && /^\d{1,3}$/.test(op)) o = Math.min(100, +op) / 100;
    return set(pic, corners, { fitIf: opts && opts.fitIf, opacity: o, swipe: parseSwipe(params.get('picswipe')) });
  }
  // ── Saving files ──
  function saveText(text, name, type) {
    if (!text) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  // The picture's own file name (a Commons file name, or the last part of its
  // address), for naming the files saved beside it.
  function fileName() {
    if (!state) return 'picture.jpg';
    var m = /^(?:commons|local):(.+)$/i.exec(state.pic);
    var n = m ? m[1] : decodeURIComponent((state.url.split('?')[0].split('#')[0].split('/').pop()) || 'picture.jpg');
    return n.replace(/ /g, '_').replace(/[^\w.\-]+/g, '_').slice(-80) || 'picture.jpg';
  }
  function fileBase() { return fileName().replace(/\.[a-z0-9]+$/i, '') || 'picture'; }

  /*
    [width, height] in pixels of the picture's own file. A Commons file is
    asked of Commons (the map shows a reduced copy); anything else is the
    picture as loaded.
  */
  function originalSize(pic) {
    var p = String(pic || (state && state.pic) || '');
    var m = /^commons:(.+)$/i.exec(p);
    var loaded = function () {
      return new Promise(function (ok, fail) {
        var r = resolve(p) || (state && state.pic === p ? { url: state.url } : null);
        if (!r) { fail(new Error('No picture')); return; }
        var im = new Image();
        im.onload = function () { ok([im.naturalWidth, im.naturalHeight]); };
        im.onerror = function () { fail(new Error('The picture could not be loaded from ' + (r.url.split('/')[2] || 'its site'))); };
        im.src = r.url;
      });
    };
    if (!m || typeof fetch !== 'function') return loaded();
    var url = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=size&format=json&origin=*&titles=' +
      encodeURIComponent('File:' + m[1].replace(/_/g, ' '));
    return fetch(url).then(function (res) { return res.json(); }).then(function (j) {
      var pages = (j && j.query && j.query.pages) || {}, pg = pages[Object.keys(pages)[0]];
      var ii = pg && pg.imageinfo && pg.imageinfo[0];
      if (ii && ii.width > 0 && ii.height > 0) return [ii.width, ii.height];
      throw new Error('no size');
    });
  }

  /*
    A world file in degrees for the shown picture, sized for its own file,
    and a GDAL .aux.xml naming the coordinate system (WGS84). Save both beside
    the picture: QGIS, ArcGIS and GDAL then open it in place.
  */
  function downloadWorldFile() {
    var WF = global.GeosonifyWorldFile;
    if (!state || !WF) return Promise.resolve(false);
    var name = fileName(), k = state.corners;
    return originalSize(state.pic).then(function (sz) {
      var w = WF.toWorldFile(k, sz[0], sz[1]);
      saveText(WF.format(w), fileBase() + '.' + WF.extensionFor(name), 'text/plain');
      setTimeout(function () { saveText(WF.auxXml(), name + '.aux.xml', 'application/xml'); }, 400);
      toast('World file for ' + name + ' (' + sz[0] + ' × ' + sz[1] + ' pixels), in degrees (WGS84). Save it and the .aux.xml beside the picture.');
      return true;
    }).catch(function () {
      toast('Could not find the size of the picture\u2019s own file, so no world file was saved', 'error');
      return false;
    });
  }
  function toast(msg, kind) {
    if (typeof global.showToast === 'function') global.showToast(msg, kind);
  }

  // The <GroundOverlay> element alone, for a KML that also holds other things
  // (the app's shape export puts it beside the shape).
  function groundOverlay(indent) {
    if (!state) return '';
    var t = indent || '';
    var b = cornersToBox(state.corners);
    var href = /^commons:/i.test(state.pic) ? state.url.replace(/\?width=\d+$/, '') : isLocal() ? fileName() : state.url;
    function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    return t + '<GroundOverlay>\n' +
      t + '\t<name>' + esc(state.name || 'Picture') + '</name>\n' +
      (state.opacity < 1 ? t + '\t<color>' + ('0' + Math.round(state.opacity * 255).toString(16)).slice(-2) + 'ffffff</color>\n' : '') +
      t + '\t<Icon><href>' + esc(href) + '</href></Icon>\n' +
      placement(t) + t + '</GroundOverlay>\n';
    // A LatLonBox holds a rectangle and a rotation only. A skewed picture is
    // written as a gx:LatLonQuad (its four corners, anticlockwise from the
    // bottom left; the picture is linear in latitude and longitude between
    // them, as here), with its namespace declared on the element itself so it
    // stays valid inside any KML.
    function placement(t) {
      var k = state.corners;
      if (Math.abs(skewDeg(k)) <= SKEW_KML_DEG) {
        return t + '\t<LatLonBox>\n' + t + '\t\t<north>' + b.north.toFixed(8) + '</north>\n' + t + '\t\t<south>' + b.south.toFixed(8) + '</south>\n' +
          t + '\t\t<east>' + b.east.toFixed(8) + '</east>\n' + t + '\t\t<west>' + b.west.toFixed(8) + '</west>\n' +
          t + '\t\t<rotation>' + b.rotation.toFixed(4) + '</rotation>\n' + t + '\t</LatLonBox>\n';
      }
      var br = [k.tr[0] + k.bl[0] - k.tl[0], k.tr[1] + k.bl[1] - k.tl[1]];
      var c = function (p) { return p[1].toFixed(8) + ',' + p[0].toFixed(8); };
      return t + '\t<gx:LatLonQuad xmlns:gx="http://www.google.com/kml/ext/2.2">\n' +
        t + '\t\t<coordinates>' + [k.bl, br, k.tr, k.tl].map(c).join(' ') + '</coordinates>\n' +
        t + '\t</gx:LatLonQuad>\n';
    }
  }
  // The picture's GroundOverlay as a KMZ with the picture inside (v1.8).
  function saveKmz() {
    var K = global.GeosonifyKMZ;
    if (!state || !K) return Promise.resolve(false);
    return K.bundlePicture(toKml()).then(function (b) {
      return K.write(b.kml, b.files).then(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = fileBase() + '.kmz';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        toast(b.bundled ? 'KMZ saved with the picture inside' : b.note, b.bundled ? undefined : 'error');
        return true;
      });
    }).catch(function (e) { toast('Could not make the KMZ: ' + (e && e.message || e), 'error'); return false; });
  }
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }
  function saveKml() {
    saveText(toKml(), fileBase() + '.kml', 'application/vnd.google-earth.kml+xml');
  }
  // The picture as a GeoTIFF (v1.82). One at a time: it can take a few seconds.
  var _tiffBusy = false;
  function saveGeoTiff() {
    if (!state || _tiffBusy) return Promise.resolve(false);
    if (!global.LazyLoad) { toast('Could not load the GeoTIFF writer', 'error'); return Promise.resolve(false); }
    _tiffBusy = true;
    var g = get(), name = fileBase() + '.tif';
    toast('Making the GeoTIFF\u2026');
    return global.LazyLoad.script(GEOTIFF_JS, { global: 'GeosonifyGeoTiff' }).then(function () {
      return global.GeosonifyGeoTiff.fromPicture(g, (g.name || 'Picture') + (g.page ? '. Source, credit and licence: ' + g.page : ''));
    }).then(function (r) {
      saveBlob(new Blob([r.bytes], { type: 'image/tiff' }), name);
      toast('GeoTIFF saved: ' + r.width + ' \u00d7 ' + r.height + ' pixels, ' + (r.bytes.length / 1048576).toFixed(1) + ' MB, WGS84' +
        (r.reduced && r.original ? '. This is a reduced copy: for the full ' + r.original[0] + ' \u00d7 ' + r.original[1] + ' pixels, use the world file with the original' : ''));
      return true;
    }).catch(function (e) {
      toast('Could not make the GeoTIFF (' + (e && e.message || e) + '). The world file works with the picture\u2019s own file instead.', 'error');
      return false;
    }).then(function (ok) { _tiffBusy = false; return ok; });
  }
  function toKml() {
    if (!state) return '';
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n' + groundOverlay('') + '</kml>\n';
  }


  // ════════════════════════════ Lining up (v1.2) ════════════════════════════
  var adjusting = false, matching = null, panel = null, panelText = null, panelBtns = null, panelChips = null;
  var lockAspect = true;        // corner handles and Match points keep the picture's shape
  var handles = null, gesture = null;
  var matchLayer = null;

  function cp(map, ll) { var p = map.latLngToContainerPoint(ll); return [p.x, p.y]; }
  function ll(map, p) { var q = map.containerPointToLatLng(global.L.point(p[0], p[1])); return [q.lat, q.lng]; }
  function cornersPx(map) { var k = state.corners; return { tl: cp(map, k.tl), tr: cp(map, k.tr), bl: cp(map, k.bl) }; }
  function setCornersPx(map, q) {
    state.corners = { tl: ll(map, q.tl), tr: ll(map, q.tr), bl: ll(map, q.bl) };
    if (state.layer) state.layer.setCorners(state.corners);
    placeHandles(); placeMatchMarks();
  }
  function setCornersLL(k) {
    state.corners = k;
    if (state.layer) state.layer.setCorners(k);
    placeHandles(); placeMatchMarks();
  }

  function ensurePanel(map) {
    if (panel && panel.parentNode === map.getContainer()) return;
    panel = document.createElement('div');
    panel.className = 'gs-picture-panel';
    panel.setAttribute('style', 'position:absolute; left:10px; right:10px; bottom:24px; z-index:1000; display:none; flex-wrap:wrap; align-items:center; gap:6px; ' +
      'padding:6px 8px; border-radius:10px; background:rgba(50,87,86,.95); color:#fff; font:12.5px/1.35 -apple-system,system-ui,"Segoe UI",sans-serif; box-shadow:0 1px 5px rgba(0,0,0,.3);');
    panelText = document.createElement('div');
    panelText.setAttribute('style', 'flex:1 1 160px; min-width:0;');
    panelBtns = document.createElement('div');
    panelBtns.setAttribute('style', 'display:flex; gap:6px; flex-wrap:wrap; margin-left:auto;');
    panelChips = document.createElement('div');
    panelChips.setAttribute('style', 'flex:1 1 100%; display:none; gap:5px; flex-wrap:wrap;');
    panel.appendChild(panelText); panel.appendChild(panelChips); panel.appendChild(panelBtns);
    if (global.L && global.L.DomEvent) { global.L.DomEvent.disableClickPropagation(panel); global.L.DomEvent.disableScrollPropagation(panel); }
    panel.addEventListener('click', function (ev) { ev.stopPropagation(); });
    map.getContainer().appendChild(panel);
  }
  function panelButtons(list) {
    panelBtns.innerHTML = '';
    list.forEach(function (b) {
      var el = document.createElement('button');
      el.type = 'button'; el.textContent = b[0];
      el.setAttribute('style', 'height:30px; padding:0 10px; border-radius:8px; border:1px solid rgba(255,255,255,.6); cursor:pointer; font-size:12.5px; ' +
        (b[2] ? 'background:#fff; color:#325756; font-weight:600;' : b[3] ? 'background:#e0573a; color:#fff; border-color:#fff; font-weight:600;' : 'background:transparent; color:#fff;'));
      el.addEventListener('click', b[1]);
      panelBtns.appendChild(el);
    });
  }
  function showPanel(text, buttons, chips) {
    panel.style.display = 'flex';
    panelText.textContent = text;
    panelChips.innerHTML = '';
    panelChips.style.display = chips && chips.length ? 'flex' : 'none';
    (chips || []).forEach(function (c) { panelChips.appendChild(c); });
    panelButtons(buttons);
  }

  // ── Handles: four corners (stretch) and one round handle (rotate) ──
  function ensureHandles(map) {
    if (handles && handles.tl.parentNode === map.getContainer()) return;
    handles = {};
    ['tl', 'tr', 'bl', 'br', 'rot'].forEach(function (key) {
      var h = document.createElement('div');
      h.className = 'gs-picture-handle';
      h.dataset.h = key;
      var round = key === 'rot';
      h.setAttribute('style', 'position:absolute; z-index:1001; width:26px; height:26px; margin:-13px 0 0 -13px; box-sizing:border-box; ' +
        'border:3px solid #fff; background:' + (round ? '#e0573a' : '#325756') + '; border-radius:' + (round ? '50%' : '5px') + '; ' +
        'box-shadow:0 1px 4px rgba(0,0,0,.5); touch-action:none; cursor:' + (round ? 'grab' : 'nwse-resize') + '; display:none;');
      h.title = round ? 'Drag to rotate' : 'Drag to stretch (the opposite corner stays put)';
      map.getContainer().appendChild(h);
      handles[key] = h;
    });
  }
  function placeHandles() {
    if (!handles) return;
    var show = !!(adjusting && !matching && state && state.map);
    Object.keys(handles).forEach(function (k) { handles[k].style.display = show ? 'block' : 'none'; });
    if (!show) return;
    var q = cornersPx(state.map);
    var br = [q.tr[0] + q.bl[0] - q.tl[0], q.tr[1] + q.bl[1] - q.tl[1]];
    var pos = { tl: q.tl, tr: q.tr, bl: q.bl, br: br };
    // Rotate handle: 34 px out from the middle of an edge, the first of top,
    // right, bottom, left that is on the map and clear of the bar and panel.
    var c = [(q.tr[0] + q.bl[0]) / 2, (q.tr[1] + q.bl[1]) / 2];
    var mids = [[(q.tl[0] + q.tr[0]) / 2, (q.tl[1] + q.tr[1]) / 2], [(q.tr[0] + br[0]) / 2, (q.tr[1] + br[1]) / 2],
                [(q.bl[0] + br[0]) / 2, (q.bl[1] + br[1]) / 2], [(q.tl[0] + q.bl[0]) / 2, (q.tl[1] + q.bl[1]) / 2]];
    var map = state.map, sz = map.getSize(), cr = map.getContainer().getBoundingClientRect();
    function blocked(p) {
      if (p[0] < 14 || p[1] < 14 || p[0] > sz.x - 14 || p[1] > sz.y - 14) return true;
      return [bar, panel].some(function (el) {
        if (!el || el.style.display === 'none') return false;
        var r = el.getBoundingClientRect();
        return p[0] + cr.left > r.left - 14 && p[0] + cr.left < r.right + 14 && p[1] + cr.top > r.top - 14 && p[1] + cr.top < r.bottom + 14;
      });
    }
    var cands = mids.map(function (m) { var dx = m[0] - c[0], dy = m[1] - c[1], l = Math.hypot(dx, dy) || 1; return [m[0] + dx / l * 34, m[1] + dy / l * 34]; });
    pos.rot = cands.filter(function (p) { return !blocked(p); })[0] || cands[0];
    Object.keys(pos).forEach(function (k) { handles[k].style.left = pos[k][0] + 'px'; handles[k].style.top = pos[k][1] + 'px'; });
  }

  // ── Adjust mode ──
  // On a phone the editor's map is short; while lining up it grows to about
  // 62% of the screen, and goes back on Done (not saved as the map height).
  var savedMapHeight = null;
  function mapBox() { var el = document.getElementById('mapContainerMobile'); return el && el.offsetParent !== null ? el : null; }
  function expandMap(map) {
    var el = mapBox();
    if (!el || savedMapHeight !== null || el.offsetHeight >= window.innerHeight * 0.55) return;
    savedMapHeight = el.style.height || '';
    el.style.height = Math.round(window.innerHeight * 0.62) + 'px';
    map.invalidateSize({ animate: false });
    try { var r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'start' }); } catch (e) {}
  }
  function restoreMap(map) {
    var el = mapBox();
    if (savedMapHeight === null) return;
    if (el) { el.style.height = savedMapHeight; if (map) map.invalidateSize({ animate: false }); }
    savedMapHeight = null;
  }
  function startAdjust() {
    var map = state && state.map;
    if (!map || state.failed) return;
    adjusting = true;
    // The map's own pin steps back: faint, and not in the way of a finger (v1.83).
    if (!document.getElementById('gs-pic-adjust-css')) {
      var css = document.createElement('style');
      css.id = 'gs-pic-adjust-css';
      css.textContent = '.gs-pic-adjusting .leaflet-marker-icon:not(.gs-picture-pin),.gs-pic-adjusting .leaflet-marker-shadow{pointer-events:none!important;opacity:.35!important;}';
      document.head.appendChild(css);
    }
    map.getContainer().classList.add('gs-pic-adjusting');
    expandMap(map);
    ensurePanel(map); ensureHandles(map);
    // The map keeps all its own gestures (pan, wheel and pinch zoom): only a
    // drag that starts on the picture or a handle is the picture's.
    map.getContainer().addEventListener('pointerdown', onDown, true);
    adjustPanel();
    syncBar(); placeHandles(); placeSwipe();
  }
  function lockButton() {
    return [lockAspect ? '🔒 Aspect locked' : '🔓 Aspect free', function () {
      lockAspect = !lockAspect;
      if (matching) { refit(); matchPanel(); } else adjustPanel();
    }];
  }
  function adjustPanel() {
    var sk = state ? skewDeg(state.corners) : 0, skewed = Math.abs(sk) > SKEW_KML_DEG;
    var btns = [lockButton(), ['📍 Match points', startMatch]];
    if (skewed) btns.push(['⊡ Square it up', function () { squareUp(); adjustPanel(); changed(); }]);
    btns.push(['Done', function () { stopAdjust(); }, true]);
    showPanel('Drag the picture to move it. Square handles resize' + (lockAspect ? '' : ' and stretch') + ', the round one rotates. Zoom the map with the wheel, a pinch, or + and \u2212.' +
      (skewed ? ' It is skewed by ' + Math.abs(sk).toFixed(Math.abs(sk) < 0.1 ? 3 : 1) + '\u00b0 (from a fit or an import).' : ''), btns);
  }
  // v1.7: make the picture square in the LatLonBox's plane, keeping its
  // centre, its top edge's direction and both side lengths.
  function squareUp() { var k = squared(state.corners); if (k) setCornersLL(k); }
  function squared(k) {
    var lat0 = (k.tr[0] + k.bl[0]) / 2, lon0 = (k.tr[1] + k.bl[1]) / 2;
    var tl = toLocal(k.tl, lat0, lon0), tr = toLocal(k.tr, lat0, lon0), bl = toLocal(k.bl, lat0, lon0);
    var U = [tr[0] - tl[0], tr[1] - tl[1]], V = [tl[0] - bl[0], tl[1] - bl[1]];
    var nu = Math.hypot(U[0], U[1]), nv = Math.hypot(V[0], V[1]);
    if (!nu || !nv) return null;
    var W = [-U[1] / nu * nv, U[0] / nu * nv];
    if (W[0] * V[0] + W[1] * V[1] < 0) W = [-W[0], -W[1]];
    var t2 = [-U[0] / 2 + W[0] / 2, -U[1] / 2 + W[1] / 2];
    return { tl: fromLocal(t2[0], t2[1], lat0, lon0), tr: fromLocal(t2[0] + U[0], t2[1] + U[1], lat0, lon0),
             bl: fromLocal(t2[0] - W[0], t2[1] - W[1], lat0, lon0) };
  }
  function stopAdjust(quiet) {
    var map = state && state.map;
    if (matching) stopMatch(true);
    endGesture();
    adjusting = false;
    if (map) { map.getContainer().removeEventListener('pointerdown', onDown, true); map.getContainer().classList.remove('gs-pic-adjusting'); }
    if (panel) panel.style.display = 'none';
    restoreMap(map);
    placeHandles(); placeSwipe();
    if (bar) syncBar();
    if (!quiet) changed();
  }

  function inUi(t) { return !!(t && t.closest && (t.closest('.gs-picture-bar') || t.closest('.gs-picture-panel') || t.closest('.leaflet-control') || t.closest('.gs-picture-pin'))); }
  function evPt(map, e) { var r = map.getContainer().getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function onPicture(map, p) {
    var f = fracAt(ll(map, p));
    return f[0] >= 0 && f[0] <= 1 && f[1] >= 0 && f[1] <= 1;
  }

  function onDown(e) {
    if (!adjusting || !state || inUi(e.target)) return;
    var map = state.map, p = evPt(map, e);
    var h = e.target && e.target.dataset && e.target.dataset.h;
    if (gesture && e.pointerId === gesture.id) return;
    if (gesture) {               // a second finger: the map's pinch, not ours
      if (gesture.kind === 'body') endGesture(true);
      return;
    }
    if (!h && (matching || !onPicture(map, p))) return;      // the map's own pan
    e.preventDefault(); e.stopPropagation();
    gesture = { kind: h ? (h === 'rot' ? 'rot' : 'corner') : 'body', corner: h, start: cornersPx(map), id: e.pointerId, from: p,
                startLL: { tl: state.corners.tl.slice(), tr: state.corners.tr.slice(), bl: state.corners.bl.slice() }, fromLL: ll(map, p),
                square: Math.abs(skewDeg(state.corners)) <= SKEW_KML_DEG };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }
  function onMove(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    e.preventDefault();
    var map = state.map, P = evPt(map, e), S = gesture.start;
    // v1.7: the shape changes in the LatLonBox's plane in metres, not on the
    // Mercator screen, so its angles are kept (see the header).
    var K = gesture.startLL, lat0 = (K.tr[0] + K.bl[0]) / 2, lon0 = (K.tr[1] + K.bl[1]) / 2;
    var M = { tl: toLocal(K.tl, lat0, lon0), tr: toLocal(K.tr, lat0, lon0), bl: toLocal(K.bl, lat0, lon0) }, q = null, at = null;
    if (gesture.kind === 'corner') {
      var Pll = ll(map, P);
      q = stretch(M, gesture.corner, toLocal(Pll, lat0, lon0));
    } else if (gesture.kind === 'rot') {
      // The screen's angle is the ground's (Mercator is conformal); the screen's
      // y runs down, so the turn is the other way round in metres.
      q = rotateAbout(M, [0, 0], -angleBetween(centre(S), gesture.from, P), 1);
    } else {
      // A move keeps the shape in metres around the new centre.
      var now = ll(map, P);
      lat0 += now[0] - gesture.fromLL[0]; lon0 += now[1] - gesture.fromLL[1];
      q = M;
    }
    if (!q) return;
    var k = { tl: fromLocal(q.tl[0], q.tl[1], lat0, lon0), tr: fromLocal(q.tr[0], q.tr[1], lat0, lon0), bl: fromLocal(q.bl[0], q.bl[1], lat0, lon0) };
    // The plane is centred on the picture, so when a resize moves the centre
    // of a large picture the plane moves too; a square picture is squared
    // again in its new plane, so it stays square there.
    if (gesture.square) k = squared(k) || k;
    setCornersLL(k);
  }
  function onUp(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    endGesture();
  }
  function endGesture(handOver) {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    var had = !!gesture;
    gesture = null;
    if (had && state) changed();
  }

  function mapPts(S, f) { return { tl: f(S.tl), tr: f(S.tr), bl: f(S.bl) }; }
  function centre(S) { return [(S.tr[0] + S.bl[0]) / 2, (S.tr[1] + S.bl[1]) / 2]; }
  function angleBetween(c, a, b) { return Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0]); }
  function rotateAbout(S, c, th, s) {
    return mapPts(S, function (p) { var x = p[0] - c[0], y = p[1] - c[1];
      return [c[0] + s * (x * Math.cos(th) - y * Math.sin(th)), c[1] + s * (x * Math.sin(th) + y * Math.cos(th))]; });
  }
  /*
    A corner handle: the opposite corner stays put. Aspect locked (the
    default): the picture scales evenly, by how far the finger has gone along
    the diagonal. Aspect free: each side follows the finger along the
    picture's own axes (stretch). Never through zero.
  */
  function stretch(S, corner, P) {
    var U = [S.tr[0] - S.tl[0], S.tr[1] - S.tl[1]], V = [S.bl[0] - S.tl[0], S.bl[1] - S.tl[1]];
    var ku = (corner === 'tr' || corner === 'br') ? 1 : 0, kv = (corner === 'bl' || corner === 'br') ? 1 : 0;
    var O = [S.tl[0] + U[0] * (1 - ku) + V[0] * (1 - kv), S.tl[1] + U[1] * (1 - ku) + V[1] * (1 - kv)];
    var d = [P[0] - O[0], P[1] - O[1]], fu, fv;
    if (lockAspect) {
      var K = [S.tl[0] + U[0] * ku + V[0] * kv - O[0], S.tl[1] + U[1] * ku + V[1] * kv - O[1]];
      var kk = K[0] * K[0] + K[1] * K[1]; if (!kk) return null;
      fu = fv = Math.max(0.05, (d[0] * K[0] + d[1] * K[1]) / kk);
    } else {
      var det = U[0] * V[1] - U[1] * V[0];
      if (!det) return null;
      var a = (d[0] * V[1] - d[1] * V[0]) / det, b = (U[0] * d[1] - U[1] * d[0]) / det;   // d = aU + bV
      fu = Math.max(0.05, a * (ku ? 1 : -1)); fv = Math.max(0.05, b * (kv ? 1 : -1));
    }
    var U2 = [U[0] * fu, U[1] * fu], V2 = [V[0] * fv, V[1] * fv];
    var tl = [O[0] - U2[0] * (1 - ku) - V2[0] * (1 - kv), O[1] - U2[1] * (1 - ku) - V2[1] * (1 - kv)];
    return { tl: tl, tr: [tl[0] + U2[0], tl[1] + U2[1]], bl: [tl[0] + V2[0], tl[1] + V2[1]] };
  }

  /*
    ── Match points (v1.3) ──
    Tap a place on the picture: a pair of pins appears, "Pic 1" (teal) on the
    tap, fixed to the picture, and "Map 1" (orange) a little to its right.
    Drag Map 1 to where that place really is (the picture fades while you
    drag, so the map shows); the picture follows at once. Either pin can be
    dragged again at any time: Pic to put it more exactly on the picture's
    feature, Map onto the map's. One pair moves the
    picture; two or more also turn and scale it; with the aspect free, four or
    more also stretch and skew it. The map can be panned and zoomed throughout.
  */
  function startMatch() {
    var map = state.map;
    endGesture();
    matching = { pairs: [], opacity: state.opacity, note: '', adding: true };   // the first pair straight away
    matchLayer = global.L.layerGroup().addTo(map);
    map.on('click', onMatchClick);
    placeHandles();
    matchPanel();
  }
  function stopMatch(quiet) {
    var map = state && state.map;
    if (map) map.off('click', onMatchClick);
    if (matching && state) { state.opacity = matching.opacity; if (state.layer) state.layer.setOpacity(state.opacity); syncBar(); }
    if (matchLayer && map) { try { map.removeLayer(matchLayer); } catch (e) {} }
    matchLayer = null;
    matching = null;
    placeHandles();
    if (!quiet && adjusting) adjustPanel();
  }
  /*
    v1.4 (8 Dec): pairs are added only on purpose. A tap on the picture drops
    a pair only after + Add pair (or straight after Match points opens), so a
    tap that was meant to pan or zoom the map no longer leaves stray pins.
    Every pair is listed in the panel with its miss and a ✕ to delete it;
    tapping its number shows it on the map.
  */
  function matchPanel() {
    var P = matching.pairs, last = P[P.length - 1];
    var text = matching.adding ? 'Tap a place on the picture you can also find on the map.'
      : !P.length ? 'Tap + Add pair, then a place on the picture.'
      : (!last.placed ? 'Drag Map ' + P.length + ' to where that place is on the map. (Pic ' + P.length + ' marks it on the picture.)'
      : '+ Add pair for another, or drag any pin to improve it.');
    if (matching.note) text = matching.note + ' ' + text;
    var chips = P.map(function (pr, i) { return pairChip(pr, i); });
    var btns = [[matching.adding ? 'Cancel adding' : '+ Add pair', function () { matching.adding = !matching.adding; matching.note = ''; matchPanel(); }, false, matching.adding],
                lockButton(), ['Done', function () { stopMatch(); }, true]];
    showPanel(text, btns, chips);
  }
  function pairChip(pr, i) {
    var c = document.createElement('span');
    c.setAttribute('style', 'display:inline-flex; align-items:center; height:26px; border-radius:13px; background:rgba(255,255,255,.14); border:1px solid rgba(255,255,255,.4); font-size:12px; overflow:hidden;');
    var go = document.createElement('button');
    go.type = 'button';
    go.textContent = (i + 1) + ' · ' + (!pr.placed ? 'Map pin not placed' : pr.res == null ? 'placed' : fmtM(pr.res));
    go.title = 'Show pair ' + (i + 1) + ' on the map';
    go.setAttribute('style', 'height:26px; padding:0 8px; border:0; background:transparent; color:#fff; cursor:pointer; font-size:12px;');
    go.addEventListener('click', function () { try { state.map.panTo(pr.mark.getLatLng()); } catch (e) {} });
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.title = 'Delete pair ' + (i + 1);
    x.setAttribute('aria-label', 'Delete pair ' + (i + 1));
    x.setAttribute('style', 'height:26px; width:26px; border:0; border-left:1px solid rgba(255,255,255,.35); background:transparent; color:#fff; cursor:pointer; font-size:12px;');
    x.addEventListener('click', function () { deletePair(pr); });
    c.appendChild(go); c.appendChild(x);
    return c;
  }
  function fracAt(latlng) {         // picture fraction (u, v) under a map point; exact in latitude/longitude
    var k = state.corners;
    var U = [k.tr[0] - k.tl[0], k.tr[1] - k.tl[1]], V = [k.bl[0] - k.tl[0], k.bl[1] - k.tl[1]];
    var d = [latlng[0] - k.tl[0], latlng[1] - k.tl[1]], det = U[0] * V[1] - U[1] * V[0];
    return [(d[0] * V[1] - d[1] * V[0]) / det, (U[0] * d[1] - U[1] * d[0]) / det];
  }
  function llAtFrac(u, v) {
    var k = state.corners;
    return [k.tl[0] + (k.tr[0] - k.tl[0]) * u + (k.bl[0] - k.tl[0]) * v, k.tl[1] + (k.tr[1] - k.tl[1]) * u + (k.bl[1] - k.tl[1]) * v];
  }
  /*
    A pin: a ring on the exact point, with a label tag beside it ("Pic 1"
    teal, to the left; "Map 1" orange, to the right), so the two of a pair
    never hide each other and say which is which. The whole pin drags.
  */
  function pinIcon(label, colour, side) {
    var left = side === 'left';
    var ring = '<div style="position:absolute;' + (left ? 'right:0' : 'left:0') + ';bottom:0;width:16px;height:16px;border-radius:50%;' +
      'border:3px solid ' + colour + ';background:rgba(255,255,255,.35);box-sizing:border-box;box-shadow:0 0 0 1.5px #fff,0 1px 4px rgba(0,0,0,.6)"></div>';
    var tag = '<div style="position:absolute;' + (left ? 'right:12px' : 'left:12px') + ';top:0;padding:1px 7px;border-radius:10px;background:' + colour +
      ';color:#fff;border:2px solid #fff;font:bold 11px/16px system-ui,sans-serif;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.5)">' + label + '</div>';
    return global.L.divIcon({ className: 'gs-picture-pin', iconSize: [66, 36], iconAnchor: left ? [58, 28] : [8, 28],
      html: '<div style="position:relative;width:66px;height:36px;cursor:grab;touch-action:none">' + ring + tag + '</div>' });
  }
  function onMatchClick(e) {
    if (!matching || !state || !matching.adding) return;      // only on purpose (+ Add pair)
    if (e.originalEvent && inUi(e.originalEvent.target)) return;   // a click on the panel or bar itself
    var at = [e.latlng.lat, e.latlng.lng], f = fracAt(at);
    if (!(f[0] >= 0 && f[0] <= 1 && f[1] >= 0 && f[1] <= 1)) { matching.note = 'That was off the picture.'; matchPanel(); return; }
    matching.adding = false;
    var L = global.L, n = matching.pairs.length + 1;
    // The Map pin starts a little to the right, so both of the pair show.
    var map = state.map, c = map.latLngToContainerPoint(at), m2 = map.containerPointToLatLng([c.x + 40, c.y]);
    var mat = [m2.lat, m2.lng];
    var pr = { u: f[0], v: f[1], at: mat, placed: false };
    pr.line = L.polyline([at, mat], { color: '#e0573a', weight: 2, dashArray: '4 4', interactive: false }).addTo(matchLayer);
    pr.pin = L.marker(at, { draggable: true, icon: pinIcon('Pic ' + n, '#325756', 'left'), zIndexOffset: 500, keyboard: false, title: 'On the picture: drag onto the feature' }).addTo(matchLayer);
    pr.mark = L.marker(mat, { draggable: true, icon: pinIcon('Map ' + n, '#e0573a', 'right'), zIndexOffset: 1000, keyboard: false, title: 'On the map: drag to where the feature really is' }).addTo(matchLayer);
    pr.pin.on('dragstart', function () { pr.pinDrag = true; });
    pr.pin.on('dragend', function () { pr.pinDrag = false; var q = pr.pin.getLatLng(), g = fracAt([q.lat, q.lng]); pr.u = g[0]; pr.v = g[1]; refit(); matchPanel(); });
    pr.pin.on('drag', function () { pr.line.setLatLngs([pr.pin.getLatLng(), pr.mark.getLatLng()]); });
    pr.mark.on('dragstart', function () { if (state.layer) state.layer.setOpacity(Math.min(0.3, matching.opacity)); });
    pr.mark.on('drag', function () { pr.line.setLatLngs([pr.pin.getLatLng(), pr.mark.getLatLng()]); });
    pr.mark.on('dragend', function () {
      var q = pr.mark.getLatLng(); pr.at = [q.lat, q.lng]; pr.placed = true;
      if (state.layer) state.layer.setOpacity(matching.opacity);
      refit(); matchPanel();
    });
    matching.pairs.push(pr);
    matching.note = '';
    matchPanel();
  }
  function deletePair(pr) {
    var k = matching.pairs.indexOf(pr);
    if (k < 0) return;
    matching.pairs.splice(k, 1);
    [pr.pin, pr.mark, pr.line].forEach(function (l) { if (l) matchLayer.removeLayer(l); });
    // Renumber the pins that follow.
    matching.pairs.forEach(function (q, i) {
      q.pin.setIcon(pinIcon('Pic ' + (i + 1), '#325756', 'left'));
      q.mark.setIcon(pinIcon('Map ' + (i + 1), '#e0573a', 'right'));
    });
    matching.note = 'Pair deleted.';
    refit(); matchPanel();
  }
  // Picture pins ride on the picture; Map pins stay where they were put.
  // A Map pin not yet dragged does not count in the fit.
  function placeMatchMarks() {
    if (!matching) return;
    matching.pairs.forEach(function (pr) {
      var a = llAtFrac(pr.u, pr.v);
      if (pr.pin && !pr.pinDrag) pr.pin.setLatLng(a);
      if (pr.line) pr.line.setLatLngs([a, pr.at]);
    });
  }
  function refit() {
    if (!matching) return;
    var note = fitPairs();
    matching.note = note;
    placeMatchMarks();
    changed();
  }

  /*
    Fit the picture to the placed pairs, in a local plane in metres around
    their centre (east, north). Picture coordinates are pixels with v pointing
    up, so the fit keeps the picture the right way round. One pair: a shift.
    Two or more: a similarity (position, size, rotation), least squares; with
    the aspect free and four or more pairs, an affine (also stretch and skew).
    Returns a note on the misfit.
  */
  function fitPairs() {
    var P = matching.pairs.filter(function (p) { return p.placed; }), n = P.length;
    matching.pairs.forEach(function (p) { p.res = null; });
    if (!n) return '';
    if (n === 1) {
      var a0 = llAtFrac(P[0].u, P[0].v), dl = [P[0].at[0] - a0[0], P[0].at[1] - a0[1]], k = state.corners;
      setCornersLL({ tl: [k.tl[0] + dl[0], k.tl[1] + dl[1]], tr: [k.tr[0] + dl[0], k.tr[1] + dl[1]], bl: [k.bl[0] + dl[0], k.bl[1] + dl[1]] });
      P[0].res = 0;
      return 'Moved to pair ' + (matching.pairs.indexOf(P[0]) + 1) + '.';
    }
    var sz = (state.layer && state.layer.size()) || [1, 1], W = sz[0], H = sz[1];
    var lat0 = 0, lon0 = 0;
    P.forEach(function (p) { lat0 += p.at[0] / n; lon0 += p.at[1] / n; });
    var kx = M_PER_DEG * Math.cos(lat0 * D2R), ky = M_PER_DEG;
    var pts = P.map(function (p) { return { u: p.u * W, v: -p.v * H, x: (p.at[1] - lon0) * kx, y: (p.at[0] - lat0) * ky }; });
    var affine = !lockAspect && n >= 4, f;   // f(u, v) → [x, y]
    if (!affine) {
      // x = a u - b v + c,  y = b u + a v + d
      var mu = 0, mv = 0, mx = 0, my = 0;
      pts.forEach(function (q) { mu += q.u / n; mv += q.v / n; mx += q.x / n; my += q.y / n; });
      var sxx = 0, sab = 0, sba = 0;
      pts.forEach(function (q) { var u = q.u - mu, v = q.v - mv, x = q.x - mx, y = q.y - my;
        sxx += u * u + v * v; sab += u * x + v * y; sba += u * y - v * x; });
      if (!sxx) return 'Those two pins are in the same place on the picture.';
      var a = sab / sxx, b = sba / sxx;
      f = function (u, v) { return [a * (u - mu) - b * (v - mv) + mx, b * (u - mu) + a * (v - mv) + my]; };
    } else {
      var M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
      pts.forEach(function (q) { var r = [q.u, q.v, 1];
        for (var i = 0; i < 3; i++) { bx[i] += r[i] * q.x; by[i] += r[i] * q.y; for (var j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; } });
      var cx = solve3(M, bx), cy = solve3(M, by);
      if (!cx || !cy) return 'Those pins are in a line; add one off to the side.';
      f = function (u, v) { return [cx[0] * u + cx[1] * v + cx[2], cy[0] * u + cy[1] * v + cy[2]]; };
    }
    function back(xy) { return [lat0 + xy[1] / ky, lon0 + xy[0] / kx]; }
    setCornersLL({ tl: back(f(0, 0)), tr: back(f(W, 0)), bl: back(f(0, -H)) });
    var res = pts.map(function (q) { var g = f(q.u, q.v); return Math.hypot(g[0] - q.x, g[1] - q.y); });
    P.forEach(function (p, i) { p.res = res[i]; });
    if (n === 2) return 'Fitted to 2 pairs.';
    var mean = res.reduce(function (s, r) { return s + r; }, 0) / n, worst = Math.max.apply(null, res);
    var bad = worst > 3 * mean ? matching.pairs.indexOf(P[res.indexOf(worst)]) + 1 : 0;
    return 'Fitted to ' + n + ' pairs' + (affine ? ' (with stretch and skew)' : '') + '; each pair\u2019s miss is listed below.' +
      (bad ? ' Pair ' + bad + ' misses far more than the rest: check it, or delete it.' : '');
  }
  function fmtM(m) { return m < 10 ? m.toFixed(1) + ' m' : m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'; }
  function solve3(M, b) {
    var A = M.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < 3; c++) {
      var piv = c; for (var r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      var t = A[c]; A[c] = A[piv]; A[piv] = t;
      for (var r2 = 0; r2 < 3; r2++) if (r2 !== c) { var k = A[r2][c] / A[c][c]; for (var j = c; j < 4; j++) A[r2][j] -= k * A[c][j]; }
    }
    return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
  }

  /*
    add(address, opts): put a new picture in the middle of the view, about
    60% of the map's width (less if the map is short), unrotated, at half
    opacity, and start Adjust. address: commons:<name>, File:<name>, a
    Commons page or upload address, or any https address. Returns a Promise
    resolving to true, or rejecting with an Error saying why.
  */
  function normaliseAddress(a) {
    a = String(a || '').trim();
    if (/^File:/i.test(a)) return 'commons:' + a.slice(5).replace(/ /g, '_');
    if (/^https?:\/\//i.test(a)) return picFromUrl(a);
    return a;
  }
  function add(address, opts) {
    opts = opts || {};
    return new Promise(function (resolveP, reject) {
      var pic = normaliseAddress(address);
      var r = resolve(pic);
      if (!r) { reject(new Error('Give a picture address: commons:<file name>, a Wikimedia Commons file page, or an https:// address.')); return; }
      var map = getMap();
      if (!map) { reject(new Error('The map is not ready yet.')); return; }
      var probe = new Image();
      probe.onload = function () {
        if (!global.DISPLAY_MODE) expandMap(map);
        var W = probe.naturalWidth, H = probe.naturalHeight, sz = map.getSize();
        // Clear of the bar at the top and the Adjust panel at the bottom.
        var top = 56, bottom = Math.max(top + 80, sz.y - 110);
        var w = Math.min(sz.x * 0.6, (bottom - top) * 0.85 * W / H), h = w * H / W;
        var c = [sz.x / 2, (top + bottom) / 2];
        var corners = { tl: ll(map, [c[0] - w / 2, c[1] - h / 2]), tr: ll(map, [c[0] + w / 2, c[1] - h / 2]), bl: ll(map, [c[0] - w / 2, c[1] + h / 2]) };
        set(pic, corners, { opacity: opts.opacity == null ? 0.5 : opts.opacity,
          onLoad: function () { if (!adjusting) startAdjust(); } });
        resolveP(true);
      };
      probe.onerror = function () { reject(new Error('That picture could not be loaded from ' + (r.url.split('/')[2] || 'its site') + '.')); };
      probe.src = r.url;
    });
  }

  var API = {
    VERSION: VERSION, set: set, clear: clear, get: get, queryParams: queryParams, fromUrlParams: fromUrlParams,
    parseGroundOverlay: parseGroundOverlay, toKml: toKml, resolve: resolve, picFromUrl: picFromUrl,
    originalSize: originalSize, downloadWorldFile: downloadWorldFile, groundOverlay: groundOverlay, fileName: fileName, saveKmz: saveKmz, saveKml: saveKml, saveGeoTiff: saveGeoTiff,
    b64Encode: b64Encode, b64Decode: b64Decode, boxToCorners: boxToCorners, cornersToBox: cornersToBox, skewDeg: skewDeg,
    picfitValue: picfitValue, parsePicfit: parsePicfit,
    add: add, normalise: normaliseAddress, startAdjust: startAdjust, stopAdjust: stopAdjust, isAdjusting: function () { return adjusting; },
    _fitPairs: function (pairs) { matching = { pairs: pairs.map(function (p) { return Object.assign({ placed: true }, p); }), opacity: state.opacity }; var n = fitPairs(); matching = null; return n; }
  };
  global.GeosonifyPicture = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
