/*
  geosonify-picture.js v1.0 — a picture lined up on the Earth map, carried in the link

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

  A KML GroundOverlay (LatLonBox with rotation, or gx:LatLonQuad) reads in and
  writes out, so pictures aligned for Google Earth, or by Wikimedia's overlay
  tools, carry over.

  KML's rotation is counter-clockwise about the box's centre. It is applied
  here in a local plane in metres (longitude scaled by cos latitude), the usual
  reading; over the few kilometres an overlay covers, the choice of plane
  changes corners by well under the 0.2 m the link keeps.

  The picture is drawn as an ordinary <img> with a CSS transform, so its
  server need not allow cross-site reading (CORS): anything a web page can
  show, this can. Its server does see who opens the link.

  API (window.GeosonifyPicture):
    set(pic, corners, opts)   show it (map found when ready); corners {tl,tr,bl} as [lat,lon]
    clear()                   take it off
    get()                     { pic, corners, url, page, name, opacity } or null
    queryParams()             '' or '&pic=…&picfit=…' for links
    fromUrlParams(params)     read pic=/picfit= (URLSearchParams); true if set
    parseGroundOverlay(text)  { href, pic, name, description, corners } or null
    toKml()                   GroundOverlay KML of the shown picture
    b64Encode / b64Decode     the core profile's Base64 grid
    boxToCorners / cornersToBox
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.0';
  var A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var LEVELS = 9;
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
    return n ? 'commons:' + n.replace(/ /g, '_') : String(url || '').replace(/^http:\/\//i, 'https://');
  }
  function resolve(pic) {
    var p = String(pic || '').trim();
    var m = /^commons:(.+)$/i.exec(p);
    if (m) {
      var name = m[1].replace(/ /g, '_');
      return { url: 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(name) + '?width=' + COMMONS_WIDTH,
               page: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(name),
               name: name.replace(/_/g, ' ').replace(/\.[a-z0-9]+$/i, '') };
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
  var bar = null, barName = null, barOp = null, barKml = null;

  function makeLayer(L, url, corners, opacity) {
    var Layer = L.Layer.extend({
      onAdd: function (map) {
        this._map = map;
        var img = this._img = L.DomUtil.create('img', 'leaflet-image-layer leaflet-zoom-hide gs-picture');
        img.alt = '';
        img.style.position = 'absolute';
        img.style.transformOrigin = '0 0';
        img.style.opacity = String(opacity);
        img.style.pointerEvents = 'none';
        img.style.maxWidth = 'none';
        img.onload = L.Util.bind(this._place, this);
        img.onerror = function () { if (state && state.onError) state.onError(); };
        img.src = url;
        map.getPanes().overlayPane.appendChild(img);
        map.on('zoomend viewreset moveend resize', this._place, this);
        this._place();
      },
      onRemove: function (map) {
        map.off('zoomend viewreset moveend resize', this._place, this);
        if (this._img && this._img.parentNode) this._img.parentNode.removeChild(this._img);
        this._img = null;
      },
      setOpacity: function (x) { if (this._img) this._img.style.opacity = String(x); },
      _place: function () {
        var img = this._img, map = this._map;
        if (!img || !map || !img.naturalWidth) return;
        var W = img.naturalWidth, H = img.naturalHeight;
        var p0 = map.latLngToLayerPoint(corners.tl), p1 = map.latLngToLayerPoint(corners.tr), p2 = map.latLngToLayerPoint(corners.bl);
        // Pixel (0,0) → top-left, (W,0) → top-right, (0,H) → bottom-left.
        var a = (p1.x - p0.x) / W, b = (p1.y - p0.y) / W, c = (p2.x - p0.x) / H, d = (p2.y - p0.y) / H;
        img.style.left = '0px'; img.style.top = '0px';
        img.style.width = W + 'px'; img.style.height = H + 'px';
        img.style.transform = 'matrix(' + [a, b, c, d, p0.x, p0.y].join(',') + ')';
      }
    });
    return new Layer();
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
    barOp.setAttribute('style', 'flex:0 0 76px; width:76px;');
    var kml = barKml = document.createElement('button');
    kml.type = 'button'; kml.textContent = 'KML'; kml.title = 'Download this alignment as a KML GroundOverlay (Google Earth)';
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.title = 'Take the picture off';
    [kml, x].forEach(function (b) {
      b.setAttribute('style', 'flex:0 0 auto; height:28px; min-width:28px; padding:0 6px; border-radius:8px; border:1px solid #c6c6c8; background:#fff; color:#1c1c1e; cursor:pointer; font-size:12px;');
    });
    [barName, barOp, kml, x].forEach(function (n) { bar.appendChild(n); });
    if (L && L.DomEvent) { L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar); }
    barOp.addEventListener('input', function () {
      if (!state) return;
      state.opacity = (+barOp.value || 0) / 100;
      if (state.layer) state.layer.setOpacity(state.opacity);
    });
    kml.addEventListener('click', function () {
      var k = toKml();
      if (!k) return;
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([k], { type: 'application/vnd.google-earth.kml+xml' }));
      a.download = (state.name || 'picture').replace(/[^\w.-]+/g, '_').slice(0, 60) + '.kml';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    });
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
    barOp.value = String(Math.round(state.opacity * 100));
  }

  function changed() {
    try { if (global.dispatchEvent) global.dispatchEvent(new CustomEvent('geosonify:picture', { detail: get() })); } catch (e) {}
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
    syncBar();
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
    if (!r || !corners || !corners.tl || !corners.tr || !corners.bl) return false;
    clear(true);
    state = { pic: String(pic).trim(), corners: corners, url: r.url, page: opts.page || r.page,
              name: opts.name || r.name, opacity: opts.opacity == null ? 1 : opts.opacity, layer: null, map: null, failed: false };
    apply();
    if (opts.fit) {
      var map = getMap();
      var br = [corners.tr[0] + corners.bl[0] - corners.tl[0], corners.tr[1] + corners.bl[1] - corners.tl[1]];
      if (map && global.L) { try { map.fitBounds(global.L.latLngBounds([corners.tl, corners.tr, corners.bl, br]), { padding: [20, 20] }); } catch (e) {} }
    }
    changed();
    return true;
  }
  function clear(quiet) {
    if (state && state.layer && state.map) { try { state.map.removeLayer(state.layer); } catch (e) {} }
    state = null;
    syncBar();
    if (!quiet) changed();
  }
  function get() {
    if (!state) return null;
    return { pic: state.pic, corners: state.corners, url: state.url, page: state.page, name: state.name,
             opacity: state.opacity, failed: state.failed };
  }
  function queryParams() {
    if (!state || state.failed) return '';
    var p = state.pic;
    var enc = /^commons:/i.test(p) ? 'commons:' + encodeURIComponent(p.slice(8)) : encodeURIComponent(p);
    return '&pic=' + enc + '&picfit=' + picfitValue(state.corners);
  }
  function fromUrlParams(params) {
    var pic = params.get('pic'), fit = params.get('picfit');
    if (!pic && !fit) return false;
    var corners = parsePicfit(fit);
    if (!pic || !corners || !resolve(pic)) return null;           // present but unusable
    return set(pic, corners, {});
  }
  function toKml() {
    if (!state) return '';
    var b = cornersToBox(state.corners);
    var href = /^commons:/i.test(state.pic) ? state.url.replace(/\?width=\d+$/, '') : state.url;
    function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<GroundOverlay>\n' +
      '\t<name>' + esc(state.name || 'Picture') + '</name>\n' +
      '\t<Icon><href>' + esc(href) + '</href></Icon>\n' +
      '\t<LatLonBox>\n\t\t<north>' + b.north.toFixed(8) + '</north>\n\t\t<south>' + b.south.toFixed(8) + '</south>\n' +
      '\t\t<east>' + b.east.toFixed(8) + '</east>\n\t\t<west>' + b.west.toFixed(8) + '</west>\n' +
      '\t\t<rotation>' + b.rotation.toFixed(4) + '</rotation>\n\t</LatLonBox>\n</GroundOverlay>\n</kml>\n';
  }

  var API = {
    VERSION: VERSION, set: set, clear: clear, get: get, queryParams: queryParams, fromUrlParams: fromUrlParams,
    parseGroundOverlay: parseGroundOverlay, toKml: toKml, resolve: resolve, picFromUrl: picFromUrl,
    b64Encode: b64Encode, b64Decode: b64Decode, boxToCorners: boxToCorners, cornersToBox: cornersToBox,
    picfitValue: picfitValue, parsePicfit: parsePicfit
  };
  global.GeosonifyPicture = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
