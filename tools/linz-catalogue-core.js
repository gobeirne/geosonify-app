/*
  linz-catalogue-core.js v1.1 — LINZ Basemaps layers as Geosonify catalogue entries

  v1.1 (2026-12-05): topographic maps (NZ Topo50/Topo250, NZOI and Pacific
  Islands Topo25/Topo50, gridless or not) go under Topographic (g: 'relief'),
  not the Aerial list; and the "all" layer is skipped: it is the virtual set
  that lists every layer, and as a tile address it drew nothing.

  Used by tools/linz-catalogue-builder.html (browser) and testable in Node:
    node tools/linz-catalogue-core.js --selftest

  INPUTS (both from LINZ Basemaps, the same two documents its own web page uses):
    1. https://basemaps.linz.govt.nz/v1/tiles/all/WMTSCapabilities.xml?api=<key>
       Every individually addressable imagery layer: its name (the `i=` in a
       Basemaps link), title, category, WGS84 box and tile-matrix sets. Built by
       the server from every raster layer except charts and layers with
       processing pipelines (elevation): createVirtualAllTileSet in
       linz/basemaps packages/config/src/memory/memory.config.ts.
    2. https://basemaps.linz.govt.nz/v1/tiles/all/WebMercatorQuad/attribution.json?api=<key>
       A single-file STAC: per layer, the FOOTPRINT (a MultiPolygon in WGS84,
       made from the outlines of the actual image files, not just a box), start
       and end dates, and the licensors. linz/basemaps
       packages/lambda-tiler/src/routes/attribution.ts. Its zoom summaries are
       NOT used: in the "all" tileset every layer is given minZoom 32, so they
       are meaningless there.
    The two are joined by title (the STAC items are keyed by an internal
    imagery id, the WMTS layers by name).

  OUTPUT: entries in the app's catalogue shape (js/lib/geosonify-imagery-catalogue.js):
    { r, l, y, u, k: 'xyz', b: [[s,w,n,e]…≤16], s: 'confirmed', a, al, a2, al2,
      lic, zr: [0, max], g? }
  The tile address in `u` carries NO key: map-manager.js adds it to tile
  requests only (TILE_KEYS), so links and the catalogue stay keyless.

  Nothing here touches a code or a frozen format.
*/
'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.LinzCatalogueCore = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const VERSION = 'v1.1';
  const TILE_BASE = 'https://basemaps.linz.govt.nz/v1/tiles/';
  const ATTRIBUTION_PAGE = 'https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-linz-basemaps-data';
  const BASEMAPS_SITE = 'https://basemaps.linz.govt.nz/';
  const MAX_BOXES = 16, GRID_COLS = 32;

  // ── WMTS capabilities ──────────────────────────────────────────────────────
  // A regular-expression reader, not a DOM parser, so the same code runs in
  // Node for the self-test. The capabilities document is machine-written by
  // linz/basemaps (wmts.capability.ts) and regular in shape.
  function _tag(block, name) {
    const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>').exec(block);
    return m ? _unxml(m[1].trim()) : null;
  }
  function _unxml(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  function parseWmtsLayers(xml) {
    const out = [];
    const contents = /<Contents>([\s\S]*?)<\/Contents>/.exec(String(xml || ''));
    const body = contents ? contents[1] : String(xml || '');
    const re = /<Layer>([\s\S]*?)<\/Layer>/g;
    let m;
    while ((m = re.exec(body))) {
      const b = m[1];
      const id = _tag(b, 'ows:Identifier');
      const title = _tag(b, 'ows:Title');
      if (!id || !title) continue;
      const wgs = /<ows:WGS84BoundingBox[^>]*>([\s\S]*?)<\/ows:WGS84BoundingBox>/.exec(b);
      let bbox = null;
      if (wgs) {
        const lo = (_tag(wgs[1], 'ows:LowerCorner') || '').split(/\s+/).map(Number);
        const up = (_tag(wgs[1], 'ows:UpperCorner') || '').split(/\s+/).map(Number);
        if (lo.length === 2 && up.length === 2 && lo.concat(up).every(Number.isFinite)) bbox = [lo[0], lo[1], up[0], up[1]]; // w,s,e,n
      }
      const tms = [];
      const tre = /<TileMatrixSet>([^<]*)<\/TileMatrixSet>/g;
      let t;
      while ((t = tre.exec(b))) tms.push(t[1].trim());
      out.push({ id, title, category: _tag(b, 'ows:Keyword'), bbox, tms });
    }
    return out;
  }

  // ── Titles ─────────────────────────────────────────────────────────────────
  // "Auckland 0.06m SN1411 (1961)", "Banks Peninsula 0.075m Urban Aerial Photos
  // (2019-2020)", "New Zealand 10m Satellite Imagery (2023-2024)".
  function parseTitle(title) {
    const t = String(title || '').trim();
    const m = /^(.*?)\s+(\d+(?:\.\d+)?)m\s+(.*?)\s*\(([^)]*)\)\s*$/.exec(t);
    if (!m) {
      const y = /\((\d{4})(?:\s*[-–]\s*(\d{4}))?\)\s*$/.exec(t);
      return { region: t.replace(/\s*\([^)]*\)\s*$/, ''), gsd: null, desc: '',
               years: y ? [+y[1], +(y[2] || y[1])] : null };
    }
    const yr = /^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/.exec(m[4].trim());
    return { region: m[1].trim(), gsd: +m[2], desc: m[3].trim(),
             years: yr ? [+yr[1], +(yr[2] || yr[1])] : null };
  }

  // v1.1: a topographic map's title, "NZ Topo250 New Zealand Mainland Gridless",
  // as { series: 'NZ Topo250 gridless', area: 'New Zealand Mainland' }; null
  // for anything else. The list then reads "NZ Topo250 · New Zealand Mainland
  // (LINZ)" instead of the whole title twice.
  function topoTitle(title) {
    const m = /^(.*?\bTopo\d+)\s+(.*?)(\s+Gridless)?\s*$/i.exec(String(title || '').trim());
    if (!m || !m[2]) return null;
    return { series: m[1] + (m[3] ? ' gridless' : ''), area: m[2] };
  }

  // A short description for the list: "urban", "rural", "satellite", or the
  // survey number as LINZ writes it ("SN1411").
  function shortDesc(desc) {
    const d = String(desc || '');
    if (/urban aerial/i.test(d)) return 'urban';
    if (/rural aerial/i.test(d)) return 'rural';
    if (/satellite/i.test(d)) return 'satellite';
    if (/aerial photos?/i.test(d)) return 'aerial';
    return d;
  }

  function yearsLabel(y) {
    if (!y) return '';
    return y[0] === y[1] ? String(y[0]) : y[0] + '–' + y[1];
  }

  // ── Zoom ───────────────────────────────────────────────────────────────────
  // The server draws any zoom from the source images, so the useful last level
  // is the one whose pixels are about the imagery's ground resolution; past it
  // the app enlarges (OverzoomTiles). Web Mercator ground resolution at zoom z
  // and latitude φ is 156543.03392·cos φ / 2^z metres per pixel.
  function maxZoomFor(gsd, lat) {
    if (!(gsd > 0)) return 20;
    const z = Math.log2(156543.03392 * Math.cos((lat || -41) * Math.PI / 180) / gsd);
    return Math.max(10, Math.min(22, Math.round(z)));
  }

  // ── Footprint → at most 16 boxes ───────────────────────────────────────────
  // Rasterise the MultiPolygon onto a grid over its own box (cells roughly
  // square on the ground), mark every cell the footprint touches, merge
  // runs into rectangles, and halve the grid until there are ≤16. A cell is
  // marked if any of three horizontal scan lines across it (top, middle,
  // bottom) is inside a ring, or a ring vertex lies in it, so the boxes always
  // contain the footprint: coarser, never smaller.
  function _ringsOf(mp) {
    const rings = [];
    (mp || []).forEach(poly => (poly || []).forEach(r => { if (r && r.length >= 3) rings.push(r); }));
    return rings;
  }
  function _bboxOfRings(rings) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    rings.forEach(r => r.forEach(p => {
      if (p[0] < w) w = p[0]; if (p[0] > e) e = p[0];
      if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1];
    }));
    return [w, s, e, n];
  }
  // x-intervals where the horizontal line y is inside (even-odd over all rings).
  function _spans(rings, y) {
    const xs = [];
    rings.forEach(r => {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[j], b = r[i];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
    });
    xs.sort((p, q) => p - q);
    const out = [];
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
    return out;
  }
  function _gridToRects(grid, cols, rows) {
    const rects = [], open = [];
    for (let r = 0; r < rows; r++) {
      const runs = [];
      for (let c = 0; c < cols; c++) if (grid[r][c]) { const a = c; while (c + 1 < cols && grid[r][c + 1]) c++; runs.push([a, c]); }
      const still = [];
      runs.forEach(([a, b]) => {
        const k = open.findIndex(o => o.a === a && o.b === b);
        if (k >= 0) { open[k].r1 = r; still.push(open.splice(k, 1)[0]); } else still.push({ a, b, r0: r, r1: r });
      });
      open.forEach(o => rects.push(o));
      open.length = 0; still.forEach(o => open.push(o));
    }
    open.forEach(o => rects.push(o));
    return rects;
  }
  const _r4 = v => Math.round(v * 1e4) / 1e4;
  function footprintBoxes(multiPolygon, maxBoxes) {
    const max = maxBoxes || MAX_BOXES;
    const rings = _ringsOf(multiPolygon);
    if (!rings.length) return [];
    const [w, s, e, n] = _bboxOfRings(rings);
    if (!(e > w) || !(n > s)) return [[_r4(s), _r4(w), _r4(n), _r4(e)]];
    const midLat = (s + n) / 2;
    const cols = GRID_COLS;
    const cw = (e - w) / cols;
    // Rows so that cells are about square on the ground.
    const rows = Math.max(1, Math.min(64, Math.round((n - s) / (cw * Math.cos(midLat * Math.PI / 180) || cw))));
    const ch = (n - s) / rows;
    let grid = Array.from({ length: rows }, () => new Array(cols).fill(false));
    const colOf = x => Math.max(0, Math.min(cols - 1, Math.floor((x - w) / cw)));
    for (let r = 0; r < rows; r++) {
      const top = n - r * ch, bottom = top - ch;
      [top - ch * 1e-6, top - ch / 2, bottom + ch * 1e-6].forEach(y => {
        _spans(rings, y).forEach(([x0, x1]) => {
          for (let c = colOf(x0); c <= colOf(x1); c++) grid[r][c] = true;
        });
      });
    }
    rings.forEach(rg => rg.forEach(p => {
      const r = Math.max(0, Math.min(rows - 1, Math.floor((n - p[1]) / ch)));
      grid[r][colOf(p[0])] = true;
    }));
    let gc = cols, gr = rows, cwi = cw, chi = ch;
    for (;;) {
      const rects = _gridToRects(grid, gc, gr);
      if (rects.length <= max || gc <= 2) {
        return rects.map(o => [_r4(n - (o.r1 + 1) * chi), _r4(w + o.a * cwi), _r4(n - o.r0 * chi), _r4(w + (o.b + 1) * cwi)]);
      }
      const c2 = Math.ceil(gc / 2), r2 = Math.ceil(gr / 2);
      const g = grid;
      grid = Array.from({ length: r2 }, (_, i) => Array.from({ length: c2 }, (_, j) =>
        !!(g[2 * i] && (g[2 * i][2 * j] || g[2 * i][2 * j + 1])) || !!(g[2 * i + 1] && (g[2 * i + 1][2 * j] || g[2 * i + 1][2 * j + 1]))));
      // A halved grid with an odd count overhangs the original box; keep
      // cells the same size and let the last ones hang over (harmless).
      gc = c2; gr = r2; cwi *= 2; chi *= 2;
    }
  }

  // ── Categories ─────────────────────────────────────────────────────────────
  // The "all" set already leaves out charts and elevation. Anything still not
  // photography is routed the way the app routes it: an old map goes under
  // Standard (g: 'map'); a topographic map under Topographic (g: 'relief',
  // v1.1). Elevation and hillshade are left out ('skip').
  function groupFor(category, title) {
    const t = (category || '') + ' ' + (title || '');
    if (/elevation|\bdem\b|\bdsm\b|hillshade|bathymetr/i.test(t)) return 'skip';
    if (/\btopo\s*\d+|topo(graphic)?\s*(raster|map)/i.test(t)) return 'relief';
    if (/\bmap\b|chart/i.test(t)) return 'map';
    return null;
  }

  function _licensors(collection) {
    const p = (collection && collection.providers) || [];
    const lic = p.filter(x => x && x.name && (x.roles || []).indexOf('licensor') >= 0).map(x => x.name.trim());
    return Array.from(new Set(lic));
  }

  // ── Build ──────────────────────────────────────────────────────────────────
  /**
   * @param {string} wmtsXml          the all-layers WMTS capabilities
   * @param {object} attribution      the all-layers attribution.json
   * @param {object} opts             { built: 'YYYY-MM-DD', composite: true }
   * @returns {{ catalogue: object, report: object[] }}
   */
  function build(wmtsXml, attribution, opts) {
    opts = opts || {};
    const layers = parseWmtsLayers(wmtsXml);
    const feats = (attribution && attribution.features) || [];
    const cols = (attribution && attribution.collections) || [];
    const colById = new Map(cols.map(c => [c.id, c]));
    const byTitle = new Map();
    feats.forEach(f => {
      const t = f && f.properties && f.properties.title;
      if (t && !byTitle.has(t)) byTitle.set(t, f);
    });

    const entries = [], report = [];
    layers.forEach(L => {
      const row = { id: L.id, title: L.title, category: L.category || '', status: '', boxes: 0 };
      report.push(row);
      if (L.tms.indexOf('WebMercatorQuad') < 0) { row.status = 'skipped: no Web Mercator tiles'; return; }
      // v1.1: the virtual "all" layer draws nothing as a tile address.
      if (L.id === 'all') { row.status = 'skipped: the all-layers set'; return; }
      const g = groupFor(L.category, L.title);
      if (g === 'skip') { row.status = 'skipped: elevation/relief'; return; }
      const pt = parseTitle(L.title);
      const f = byTitle.get(L.title);
      const col = f ? colById.get(f.collection) : null;

      let boxes = [];
      if (f && f.geometry && f.geometry.type === 'MultiPolygon') boxes = footprintBoxes(f.geometry.coordinates);
      else if (f && f.geometry && f.geometry.type === 'Polygon') boxes = footprintBoxes([f.geometry.coordinates]);
      if (!boxes.length && L.bbox) {
        const [w, s, e, n] = L.bbox;
        boxes = [[_r4(s), _r4(w), _r4(n), _r4(e)]];
        row.status = 'box only (no footprint)';
      }
      if (!boxes.length) { row.status = 'skipped: no coverage'; return; }

      let years = pt.years;
      if (!years && f && f.properties && f.properties.start_datetime) {
        const a = +String(f.properties.start_datetime).slice(0, 4), b = +String(f.properties.end_datetime || f.properties.start_datetime).slice(0, 4);
        if (a) years = [a, b || a];
      }
      const midLat = (boxes.reduce((t, b) => t + b[0] + b[2], 0)) / (2 * boxes.length);
      const desc = shortDesc(pt.desc);
      const label = [yearsLabel(years), desc, pt.gsd ? pt.gsd + ' m' : ''].filter(Boolean).join(' ');
      const lic = _licensors(col);

      const entry = {
        r: (pt.region || L.title) + ' (LINZ)',
        l: label || L.title,
        y: years ? years[0] : null,
        u: TILE_BASE + encodeURIComponent(L.id) + '/WebMercatorQuad/{z}/{x}/{y}.webp',
        k: 'xyz',
        b: boxes,
        s: 'confirmed',
        a: lic.length ? 'Sourced from LINZ, licensed by ' + lic.join(', ') + '. CC BY 4.0' : 'Sourced from LINZ. CC BY 4.0',
        al: ATTRIBUTION_PAGE,
        a2: 'LINZ Basemaps',
        al2: BASEMAPS_SITE,
        lic: 'CC BY 4.0',
        zr: [0, maxZoomFor(pt.gsd, midLat)],
        f: 'webp',
        linz: L.id
      };
      if (g) entry.g = g;
      const tt = g === 'relief' ? topoTitle(L.title) : null;
      if (tt) { entry.r = tt.area + ' (LINZ)'; entry.l = tt.series; }
      if (!entry.y) delete entry.y;
      entries.push(entry);
      row.boxes = boxes.length;
      if (!row.status) row.status = 'added' + (g ? ' (' + g + ')' : '');
    });

    if (opts.composite !== false) {
      // LINZ's own aerial basemap: the latest imagery everywhere it has any.
      entries.push({
        r: 'New Zealand (LINZ)',
        l: 'latest aerial basemap',
        y: +(String(opts.built || new Date().toISOString()).slice(0, 4)),
        u: TILE_BASE + 'aerial/WebMercatorQuad/{z}/{x}/{y}.webp',
        k: 'xyz',
        b: [[-47.4, 166.3, -34.3, 178.7], [-44.4, -177.0, -43.6, -176.1]],
        s: 'confirmed',
        a: 'Sourced from LINZ and its licensors. CC BY 4.0',
        al: ATTRIBUTION_PAGE,
        a2: 'LINZ Basemaps',
        al2: BASEMAPS_SITE,
        lic: 'CC BY 4.0',
        zr: [0, 22],
        f: 'webp',
        linz: 'aerial'
      });
    }

    const built = opts.built || new Date().toISOString().slice(0, 10);
    return {
      catalogue: {
        v: 1,
        built: built,
        note: 'Built by tools/linz-catalogue-builder.html (linz-catalogue-core.js ' + VERSION + ') from LINZ Basemaps ' +
              '/v1/tiles/all/WMTSCapabilities.xml and /v1/tiles/all/WebMercatorQuad/attribution.json. ' +
              'Tile addresses carry no key: map-manager.js adds it to tile requests (TILE_KEYS). ' +
              'Loaded by geosonify-imagery-catalogue.js only when the map is in New Zealand and a LINZ key is set.',
        entries: entries
      },
      report: report
    };
  }

  return { VERSION, parseWmtsLayers, parseTitle, topoTitle, shortDesc, maxZoomFor, footprintBoxes, groupFor, build,
           TILE_BASE, ATTRIBUTION_PAGE };
});

// ── Self-test ────────────────────────────────────────────────────────────────
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module &&
    process.argv.includes('--selftest')) {
  const C = module.exports;
  let fail = 0;
  const check = (name, cond, extra) => {
    if (!cond) fail++;
    console.log((cond ? '  ok   ' : '  FAIL ') + name + (extra ? '  ' + extra : ''));
  };

  // Titles
  const t1 = C.parseTitle('Auckland 0.06m SN1411 (1961)');
  check('title: survey', t1.region === 'Auckland' && t1.gsd === 0.06 && t1.desc === 'SN1411' && t1.years[0] === 1961 && t1.years[1] === 1961);
  const t2 = C.parseTitle('Banks Peninsula 0.075m Urban Aerial Photos (2019-2020)');
  check('title: urban range', t2.region === 'Banks Peninsula' && t2.gsd === 0.075 && C.shortDesc(t2.desc) === 'urban' && t2.years[1] === 2020);
  const t3 = C.parseTitle('Auckland 0.08m SN2751 (1974-1975)');
  check('title: survey range', t3.years[0] === 1974 && t3.years[1] === 1975);
  const t4 = C.parseTitle('Hawke’s Bay 0.1m Cyclone Gabrielle Aerial Photos (2023)');
  check('title: event', t4.region === 'Hawke’s Bay' && t4.desc === 'Cyclone Gabrielle Aerial Photos');

  // Zoom
  check('zoom: 0.06 m at -37° → 21', C.maxZoomFor(0.06, -37) === 21, String(C.maxZoomFor(0.06, -37)));
  check('zoom: 10 m satellite → 14', C.maxZoomFor(10, -41) === 14, String(C.maxZoomFor(10, -41)));
  check('zoom: 0.075 m clamps ≤22', C.maxZoomFor(0.075, -43.5) <= 22);

  // Footprints: an L-shape, two islands, and many small squares.
  const contains = (boxes, lon, lat) => boxes.some(b => lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3]);
  const L = [[[[174.0, -37.0], [174.2, -37.0], [174.2, -36.9], [174.1, -36.9], [174.1, -36.8], [174.0, -36.8], [174.0, -37.0]]]];
  const bL = C.footprintBoxes(L);
  check('L-shape: ≤16 boxes', bL.length <= 16, bL.length + ' boxes');
  check('L-shape: covers its points', [[174.05, -36.95], [174.15, -36.95], [174.05, -36.85], [174.001, -36.999], [174.199, -36.901]].every(p => contains(bL, p[0], p[1])));
  check('L-shape: excludes the notch', !contains(bL, 174.18, -36.82));
  const islands = [
    [[[172.6, -43.6], [172.7, -43.6], [172.7, -43.5], [172.6, -43.5], [172.6, -43.6]]],
    [[[173.9, -41.6], [174.0, -41.6], [174.0, -41.5], [173.9, -41.5], [173.9, -41.6]]]
  ];
  const bI = C.footprintBoxes(islands);
  check('islands: both covered', contains(bI, 172.65, -43.55) && contains(bI, 173.95, -41.55), bI.length + ' boxes');
  check('islands: gap excluded', !contains(bI, 173.3, -42.5));
  const many = [];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    if ((i + j) % 2) continue;
    const x = 170 + i * 0.3, y = -45 + j * 0.3;
    many.push([[[x, y], [x + 0.1, y], [x + 0.1, y + 0.1], [x, y + 0.1], [x, y]]]);
  }
  const bM = C.footprintBoxes(many);
  check('checkerboard: reduced to ≤16', bM.length <= 16, bM.length + ' boxes');
  check('checkerboard: every square covered', many.every(p => contains(bM, p[0][0][0] + 0.05, p[0][0][1] + 0.05)));
  const thin = [[[[175.0, -40.0], [175.5, -40.0], [175.5, -39.9995], [175.0, -39.9995], [175.0, -40.0]]]];
  check('thin strip covered', contains(C.footprintBoxes(thin), 175.25, -39.9997));

  // Build from synthetic documents shaped like linz/basemaps' output.
  const wmts = `<?xml version="1.0"?><Capabilities><Contents>
    <Layer><ows:Title>Auckland 0.06m SN1411 (1961)</ows:Title><ows:Abstract></ows:Abstract>
      <ows:Identifier>auckland-sn1411-1961-0.06m</ows:Identifier>
      <ows:Keywords><ows:Keyword>Scanned Aerial Imagery</ows:Keyword></ows:Keywords>
      <ows:WGS84BoundingBox crs="urn:ogc:def:crs:OGC:2:84"><ows:LowerCorner>174.8 -37.3</ows:LowerCorner><ows:UpperCorner>175.0 -37.1</ows:UpperCorner></ows:WGS84BoundingBox>
      <TileMatrixSetLink><TileMatrixSet>NZTM2000Quad</TileMatrixSet></TileMatrixSetLink>
      <TileMatrixSetLink><TileMatrixSet>WebMercatorQuad</TileMatrixSet></TileMatrixSetLink></Layer>
    <Layer><ows:Title>Banks Peninsula 0.075m Urban Aerial Photos (2019-2020)</ows:Title>
      <ows:Identifier>banks-peninsula-urban-2019-2020-0.075m</ows:Identifier>
      <ows:Keywords><ows:Keyword>Urban Aerial Photos</ows:Keyword></ows:Keywords>
      <ows:WGS84BoundingBox><ows:LowerCorner>172.6 -43.9</ows:LowerCorner><ows:UpperCorner>173.1 -43.5</ows:UpperCorner></ows:WGS84BoundingBox>
      <TileMatrixSetLink><TileMatrixSet>WebMercatorQuad</TileMatrixSet></TileMatrixSetLink></Layer>
    <Layer><ows:Title>Chatham Islands 0.5m Satellite Imagery (2014-2019)</ows:Title>
      <ows:Identifier>chatham-islands-satellite-2014-2019-0.5m</ows:Identifier>
      <ows:Keywords><ows:Keyword>Satellite Imagery</ows:Keyword></ows:Keywords>
      <ows:WGS84BoundingBox><ows:LowerCorner>-177.0 -44.4</ows:LowerCorner><ows:UpperCorner>-176.1 -43.6</ows:UpperCorner></ows:WGS84BoundingBox>
      <TileMatrixSetLink><TileMatrixSet>NZTM2000Quad</TileMatrixSet></TileMatrixSetLink></Layer>
  </Contents></Capabilities>`;
  const attr = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', id: 'im_a_item', collection: 'im_a',
        geometry: { type: 'MultiPolygon', coordinates: [[[[174.85, -37.25], [174.95, -37.25], [174.95, -37.15], [174.85, -37.15], [174.85, -37.25]]]] },
        properties: { title: 'Auckland 0.06m SN1411 (1961)', start_datetime: '1961-01-01T00:00:00.000Z', end_datetime: '1961-12-31T23:59:59.999Z' } }
    ],
    collections: [{ id: 'im_a', title: 'Auckland 0.06m SN1411 (1961)',
      providers: [{ name: 'Toitū Te Whenua Land Information New Zealand', roles: ['licensor'] }, { name: 'AAM NZ', roles: ['producer'] }] }]
  };
  const out = C.build(wmts, attr, { built: '2026-12-03' });
  const E = out.catalogue.entries;
  const ak = E.find(e => e.linz === 'auckland-sn1411-1961-0.06m');
  check('build: footprint layer added', !!ak && ak.k === 'xyz' && ak.s === 'confirmed');
  check('build: keyless webp tile URL', ak && ak.u === 'https://basemaps.linz.govt.nz/v1/tiles/auckland-sn1411-1961-0.06m/WebMercatorQuad/{z}/{x}/{y}.webp' && !/api=/.test(ak.u));
  check('build: region/label/year', ak && ak.r === 'Auckland (LINZ)' && ak.l === '1961 SN1411 0.06 m' && ak.y === 1961, ak && (ak.r + ' | ' + ak.l));
  check('build: footprint, not the WMTS box', ak && contains(ak.b, 174.9, -37.2) && !contains(ak.b, 174.81, -37.29));
  check('build: licensor credit linked', ak && /licensed by Toitū Te Whenua/.test(ak.a) && ak.al === C.ATTRIBUTION_PAGE && ak.a2 === 'LINZ Basemaps');
  check('build: zoom range', ak && ak.zr[0] === 0 && ak.zr[1] === 21);
  const bp = E.find(e => e.linz === 'banks-peninsula-urban-2019-2020-0.075m');
  check('build: no footprint → WMTS box', !!bp && bp.b.length === 1 && bp.l === '2019–2020 urban 0.075 m' && bp.y === 2019, bp && bp.l);
  check('build: NZTM-only layer skipped', !E.some(e => e.linz === 'chatham-islands-satellite-2014-2019-0.5m'));
  const comp = E.find(e => e.linz === 'aerial');
  check('build: LINZ composite entry', !!comp && comp.l === 'latest aerial basemap' && comp.b.length === 2);
  // v1.1: topographic maps under Topographic; the "all" layer skipped.
  check('group: NZ Topo50 → relief', C.groupFor('', 'NZ Topo50 New Zealand Mainland Gridless') === 'relief');
  check('group: PI Topo25 → relief', C.groupFor('', 'PI Topo25 Cook Islands Zone 3') === 'relief');
  check('group: hillshade skipped', C.groupFor('Elevation', 'Wellington Hillshade') === 'skip');
  check('group: aerial photos → none', C.groupFor('Urban Aerial Photos', 'Banks Peninsula 0.075m Urban Aerial Photos (2019-2020)') === null);
  const wmts2 = wmts.replace('</Contents>', `
    <Layer><ows:Title>All Imagery</ows:Title><ows:Identifier>all</ows:Identifier>
      <ows:WGS84BoundingBox><ows:LowerCorner>-180 -85</ows:LowerCorner><ows:UpperCorner>180 85</ows:UpperCorner></ows:WGS84BoundingBox>
      <TileMatrixSetLink><TileMatrixSet>WebMercatorQuad</TileMatrixSet></TileMatrixSetLink></Layer>
    <Layer><ows:Title>NZ Topo50 New Zealand Mainland</ows:Title><ows:Identifier>nz-topo50-new-zealand-mainland</ows:Identifier>
      <ows:WGS84BoundingBox><ows:LowerCorner>166 -47.5</ows:LowerCorner><ows:UpperCorner>179 -34</ows:UpperCorner></ows:WGS84BoundingBox>
      <TileMatrixSetLink><TileMatrixSet>WebMercatorQuad</TileMatrixSet></TileMatrixSetLink></Layer></Contents>`);
  const E2 = C.build(wmts2, attr, { built: '2026-12-05' }).catalogue.entries;
  check('build: "all" layer skipped', !E2.some(e => e.linz === 'all'));
  const topo = E2.find(e => e.linz === 'nz-topo50-new-zealand-mainland');
  check('build: Topo50 kept, under Topographic', !!topo && topo.g === 'relief');
  check('build: Topo50 listed by series and area', topo && topo.l === 'NZ Topo50' && topo.r === 'New Zealand Mainland (LINZ)', topo && (topo.l + ' | ' + topo.r));
  const tg = C.topoTitle('NZOI Topo25 Antipodes Islands Gridless');
  check('title: gridless topo', tg && tg.series === 'NZOI Topo25 gridless' && tg.area === 'Antipodes Islands');
  check('build: report rows', out.report.length === 3 && out.report.filter(r => /^added/.test(r.status)).length === 1, out.report.map(r => r.status).join('; '));

  console.log(fail ? '\nself-test: FAIL (' + fail + ')' : '\nself-test: PASS');
  process.exit(fail ? 1 : 0);
}
