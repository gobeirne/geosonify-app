// ============================================================
// shape-import.js  —  Geosonify Shape Import Module
// Supports: Wikidata QID, Place name, OSM Relation ID,
//           GeoJSON (URL/file), KML (URL/file), GPX (URL)
// ============================================================

const ShapeImport = (function () {
  'use strict';

  // ── Helpers ────────────────────────────────────────────────

  /**
   * Convert a flat array of {lat, lon} objects into the format
   * expected by the GPX preview pipeline (gpxOriginalCoords).
   * Populates cumulativeDistance but sets time fields to null.
   */
  function toGpxCoordArray(latLonArray) {
    const coords = [];
    let cumulativeDistance = 0;
    for (let i = 0; i < latLonArray.length; i++) {
      const p = latLonArray[i];
      let segDist = 0;
      if (i > 0 && typeof geodesicDistance === 'function') {
        segDist = geodesicDistance(
          [latLonArray[i - 1].lat, latLonArray[i - 1].lon],
          [p.lat, p.lon]
        );
        cumulativeDistance += segDist;
      }
      coords.push({
        lat: p.lat,
        lon: p.lon,
        time: null,
        cumulativeTime: null,
        cumulativeDistance: cumulativeDistance,
        segmentDistance: segDist
      });
    }
    return coords;
  }

  /**
   * Suggest an epsilon value based on the bounding-box diagonal of
   * a coordinate array.  Larger regions → higher epsilon so the
   * default simplification is visually reasonable.
   */
  function suggestEpsilon(coords) {
    if (!coords || coords.length < 2) return 0.0001;
    // Closed rings (property boundaries, parcels) must keep every vertex —
    // simplification trades away the exact corners that are the whole point.
    if (isClosedRing(coords) && coords.length <= 60) return 0;
    let minLat = Infinity, maxLat = -Infinity;
    let minLon = Infinity, maxLon = -Infinity;
    for (const c of coords) {
      if (c.lat < minLat) minLat = c.lat;
      if (c.lat > maxLat) maxLat = c.lat;
      if (c.lon < minLon) minLon = c.lon;
      if (c.lon > maxLon) maxLon = c.lon;
    }
    const diagDeg = Math.sqrt(
      Math.pow(maxLat - minLat, 2) + Math.pow(maxLon - minLon, 2)
    );
    // Heuristic: epsilon ≈ diagonal / 2000, clamped to slider range
    const eps = Math.max(0.00001, Math.min(0.01, diagDeg / 2000));
    return parseFloat(eps.toPrecision(2));
  }

  /**
   * Is this coordinate list a closed ring (first ≈ last)? Used to treat
   * property boundaries differently from open tracks: rings keep all
   * vertices (epsilon 0), tracks may be simplified.
   * Accepts [{lat,lon}] or [[lat,lon]].
   */
  function isClosedRing(coords) {
    if (!coords || coords.length < 4) return false;
    const a = coords[0], b = coords[coords.length - 1];
    const aLat = a.lat != null ? a.lat : a[0];
    const aLon = a.lon != null ? a.lon : a[1];
    const bLat = b.lat != null ? b.lat : b[0];
    const bLon = b.lon != null ? b.lon : b[1];
    return Math.abs(aLat - bLat) < 1e-5 && Math.abs(aLon - bLon) < 1e-5;
  }

  /**
   * Extract the largest ring from a GeoJSON geometry.
   * Returns array of {lat, lon}.
   */
  function extractLargestRing(geometry) {
    if (!geometry) return [];

    function ringToLatLon(ring) {
      // GeoJSON rings are [lon, lat] arrays
      return ring.map(c => ({ lat: c[1], lon: c[0] }));
    }

    function ringArea(ring) {
      // Shoelace formula on [lon, lat] for approximate area comparison
      let area = 0;
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        area += ring[i][0] * ring[j][1];
        area -= ring[j][0] * ring[i][1];
      }
      return Math.abs(area / 2);
    }

    let allRings = [];

    switch (geometry.type) {
      case 'Point':
        return [{ lat: geometry.coordinates[1], lon: geometry.coordinates[0] }];

      case 'MultiPoint':
        return geometry.coordinates.slice(0, 1).map(c => ({ lat: c[1], lon: c[0] }));

      case 'LineString':
        return geometry.coordinates.map(c => ({ lat: c[1], lon: c[0] }));

      case 'MultiLineString':
        // Concatenate all linestrings, or pick longest
        {
          let best = [];
          for (const line of geometry.coordinates) {
            if (line.length > best.length) best = line;
          }
          return best.map(c => ({ lat: c[1], lon: c[0] }));
        }

      case 'Polygon':
        // Outer ring is index 0
        return ringToLatLon(geometry.coordinates[0]);

      case 'MultiPolygon':
        // Find the outer ring with the largest area
        for (const polygon of geometry.coordinates) {
          allRings.push(polygon[0]); // outer ring of each polygon
        }
        if (allRings.length === 0) return [];
        allRings.sort((a, b) => ringArea(b) - ringArea(a));
        return ringToLatLon(allRings[0]);

      case 'GeometryCollection':
        // Pick the geometry with the most points
        {
          let best = [];
          for (const geom of geometry.geometries) {
            const pts = extractLargestRing(geom);
            if (pts.length > best.length) best = pts;
          }
          return best;
        }

      default:
        return [];
    }
  }

  /**
   * From a full GeoJSON object (FeatureCollection, Feature, or bare Geometry),
   * extract the best geometry's coordinates.
   */
  function extractFromGeoJSON(geojson) {
    if (!geojson) return [];

    let geometry = null;
    if (geojson.type === 'FeatureCollection') {
      // Pick the feature with the richest geometry
      let best = [];
      for (const feature of (geojson.features || [])) {
        if (isAnnotationFeature(feature)) continue;
        const pts = extractLargestRing(feature.geometry);
        if (pts.length > best.length) best = pts;
      }
      return best;
    } else if (geojson.type === 'Feature') {
      geometry = geojson.geometry;
    } else {
      // Bare geometry
      geometry = geojson;
    }
    return extractLargestRing(geometry);
  }

  // ── Geosonify's own labels and colours ──
  /*
    A Geosonify GeoJSON export puts the shape in features[0] and its labels
    and colours (lbl= / sty=) after it, as Point features carrying
    geosonify_index and line features carrying geosonify_sides
    (js/features/annotation-export.js). Those are not more shape: they are
    read back as annotations and matched to the shape's vertices by position.
  */
  function isAnnotationFeature(f) {
    const p = f && f.properties;
    return !!(p && (p.geosonify_index !== undefined || p.geosonify_sides !== undefined));
  }
  function readAnnotationFeature(f) {
    const p = f.properties || {}, g = f.geometry;
    if (!g) return null;
    const style = (colour) => {
      if (typeof colour !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(colour)) return null;
      const w = Number(p['stroke-width'] !== undefined ? p['stroke-width'] : p.geosonify_width);
      return { color: colour.replace('#', '').toLowerCase(),
               width: (isFinite(w) && w > 0) ? w : null, dash: p.dash === true };
    };
    if (p.geosonify_index !== undefined && g.type === 'Point') {
      return { kind: 'point', lat: g.coordinates[1], lon: g.coordinates[0],
               label: typeof p.name === 'string' ? p.name : null, style: style(p['marker-color']) };
    }
    if (p.geosonify_sides !== undefined) {
      const lines = g.type === 'LineString' ? [g.coordinates]
                  : g.type === 'MultiLineString' ? g.coordinates : [];
      const st = style(p.stroke);
      if (!st || !lines.length) return null;
      const first = lines[0][0], lastLine = lines[lines.length - 1], last = lastLine[lastLine.length - 1];
      if (!first || !last) return null;
      return { kind: 'sides', from: { lat: first[1], lon: first[0] }, to: { lat: last[1], lon: last[0] }, style: st };
    }
    return null;
  }

  // ── Multi-group extraction (preserves all rings / polygons) ──

  /**
   * Extract ALL rings/linestrings/points from a GeoJSON geometry as
   * separate groups.  Each group is an array of {lat, lon}.
   * Returns array of groups: [{lat,lon}[], {lat,lon}[], ...]
   */
  function extractAllRings(geometry) {
    if (!geometry) return [];

    function ringToLatLon(ring) {
      return ring.map(c => ({ lat: c[1], lon: c[0] }));
    }
    // A polygon's rings in order: outer, then holes marked ._hole = true.
    function polygonRings(rings) {
      const out = [];
      (rings || []).forEach((r, i) => {
        const ll = ringToLatLon(r || []);
        if (!ll.length) return;
        if (i > 0) { if (!out.length) return; ll._hole = true; }
        out.push(ll);
      });
      return out;
    }

    switch (geometry.type) {
      case 'Point':
        return [[{ lat: geometry.coordinates[1], lon: geometry.coordinates[0] }]];

      case 'MultiPoint':
        return geometry.coordinates.map(c => [{ lat: c[1], lon: c[0] }]);

      case 'LineString':
        return [geometry.coordinates.map(c => ({ lat: c[1], lon: c[0] }))];

      case 'MultiLineString':
        return geometry.coordinates
          .filter(line => line.length > 0)
          .map(line => line.map(c => ({ lat: c[1], lon: c[0] })));

      case 'Polygon':
        // Outer ring, then its holes, each hole marked (WP2.1: kept as holes).
        return polygonRings(geometry.coordinates);

      case 'MultiPolygon':
        // Each polygon's outer ring followed by its holes.
        return [].concat.apply([], geometry.coordinates.map(polygonRings));

      case 'GeometryCollection':
        {
          const groups = [];
          for (const geom of (geometry.geometries || [])) {
            groups.push(...extractAllRings(geom));
          }
          return groups;
        }

      default:
        return [];
    }
  }

  /**
   * From a full GeoJSON object, extract ALL geometries as separate groups.
   * Returns { groups: [{lat,lon}[],...], name: string }.
   * `groups` will have length > 1 for multi-geometry data.
   */
  function extractAllFromGeoJSON(geojson) {
    if (!geojson) return { groups: [], name: 'GeoJSON' };

    let name = 'GeoJSON';
    const groups = [];
    const annotations = [];

    if (geojson.type === 'FeatureCollection') {
      for (const feature of (geojson.features || [])) {
        if (isAnnotationFeature(feature)) {
          const a = readAnnotationFeature(feature);
          if (a) annotations.push(a);
          continue;
        }
        if (!name || name === 'GeoJSON') {
          if (feature.properties && feature.properties.name) {
            name = feature.properties.name;
          }
        }
        if (feature.geometry) {
          const rings = extractAllRings(feature.geometry);
          // A named point keeps its name, for a set of points (index.html importPointSet).
          const nm = feature.properties && feature.properties.name;
          if (typeof nm === 'string' && nm && /Point$/.test(feature.geometry.type) && rings.length) rings[0]._label = nm;
          groups.push(...rings);
        }
      }
    } else if (geojson.type === 'Feature') {
      if (geojson.properties && geojson.properties.name) {
        name = geojson.properties.name;
      }
      if (geojson.geometry) {
        groups.push(...extractAllRings(geojson.geometry));
      }
    } else {
      // Bare geometry
      groups.push(...extractAllRings(geojson));
    }

    return { groups, name, annotations };
  }

  // ── KML Parser ────────────────────────────────────────────

  function parseKML(kmlText) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(kmlText, 'text/xml');

    // Handle KMZ-style namespace or plain KML
    const coords = [];

    function parseCoordinateString(str) {
      // KML coordinates are "lon,lat,alt lon,lat,alt ..."
      const pts = [];
      const parts = str.trim().split(/\s+/);
      for (const part of parts) {
        const c = part.split(',');
        if (c.length >= 2) {
          const lon = parseFloat(c[0]);
          const lat = parseFloat(c[1]);
          if (!isNaN(lat) && !isNaN(lon)) {
            pts.push({ lat, lon });
          }
        }
      }
      return pts;
    }

    // Collect all <coordinates> elements
    const coordElements = xml.querySelectorAll('coordinates');
    let best = [];
    for (const el of coordElements) {
      const pts = parseCoordinateString(el.textContent);
      if (pts.length > best.length) best = pts;
    }
    return best;
  }

  // ── API Fetchers ──────────────────────────────────────────

  /**
   * Fetch the OSM relation ID for a Wikidata QID.
   * Uses the Wikidata SPARQL endpoint to find the linked OSM relation.
   * Falls back to direct Wikidata geometry if available.
   */
  /*
    Provenance of the last successful fetch, for exports (GeoJSON 'source'
    and licence). Set by each fetcher on success; read once by the importer.
  */
  let _lastSource = null;
  const OSM_LICENCE = '© OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright)';
  function setSource(s) { _lastSource = s; }
  function takeLastSource() { const s = _lastSource; _lastSource = null; return s; }

  /*
    WP2.2 (Nov 2026): a Wikipedia article to its outline. Accepts a title
    ("Lake Taupō"), "lang:Title" ("fr:Lac Taupo"), or an article link
    (https://mi.wikipedia.org/wiki/Taupō-nui-a-Tia). The Wikipedia API
    (CORS-enabled with origin=*) gives the article's Wikidata item; the Wikidata
    pipeline then finds the OpenStreetMap outline. Never a stand-in circle: if
    no outline exists, the error says so.
  */
  function parseWikipediaInput(input) {
    let s = String(input || '').trim(), lang = 'en';
    const url = /^https?:\/\/([a-z-]+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i.exec(s);
    if (url) { lang = url[1].toLowerCase(); s = decodeURIComponent(url[2]); }
    else { const m = /^([a-z]{2,3}(?:-[a-z]+)?):(.+)$/i.exec(s); if (m && !/^\s/.test(m[2])) { lang = m[1].toLowerCase(); s = m[2]; } }
    return { lang, title: s.replace(/_/g, ' ').trim() };
  }
  async function wikipediaToWikidata(input) {
    const { lang, title } = parseWikipediaInput(input);
    if (!title) throw new Error('Enter a Wikipedia article title or link');
    const url = 'https://' + lang + '.wikipedia.org/w/api.php?' + new URLSearchParams({
      action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1',
      titles: title, format: 'json', origin: '*'
    });
    const res = await fetch(url);
    if (!res.ok) throw new Error('Wikipedia did not answer (HTTP ' + res.status + ')');
    const data = await res.json();
    const pages = (data.query && data.query.pages) || {};
    const page = Object.values(pages)[0];
    if (!page || page.missing !== undefined) throw new Error('No ' + lang + '.wikipedia.org article called “' + title + '”');
    const qid = page.pageprops && page.pageprops.wikibase_item;
    if (!qid) throw new Error('The article “' + page.title + '” has no Wikidata item, so no outline can be found');
    return { qid, lang, title: page.title };
  }
  async function fetchWikipediaGeometry(input) {
    const w = await wikipediaToWikidata(input);
    let got;
    try { got = await fetchWikidataGeometry(w.qid); }
    catch (e) { throw new Error('“' + w.title + '” (' + w.qid + ') has no outline on OpenStreetMap, so it can’t be shown as a shape'); }
    if (_lastSource) _lastSource.source = 'Wikipedia “' + w.title + '” (' + w.lang + ') → ' + _lastSource.source;
    if (got && !got.name) got.name = w.title;
    return got;
  }

  async function fetchWikidataGeometry(qid) {
    // Normalise: accept 'Q123' or '123'
    qid = qid.toUpperCase().trim();
    if (!qid.startsWith('Q')) qid = 'Q' + qid;

    // Strategy 1: SPARQL to find OSM relation linked to this QID
    const sparql = `
      SELECT ?osmRelation WHERE {
        wd:${qid} wdt:P402 ?osmRelation .
      } LIMIT 1`;
    const sparqlUrl = 'https://query.wikidata.org/sparql?format=json&query=' +
      encodeURIComponent(sparql);

    try {
      const res = await fetch(sparqlUrl, {
        headers: { 'Accept': 'application/sparql-results+json' }
      });
      if (res.ok) {
        const data = await res.json();
        const bindings = data.results && data.results.bindings;
        if (bindings && bindings.length > 0 && bindings[0].osmRelation) {
          const osmId = bindings[0].osmRelation.value;
          return await fetchOSMRelation(osmId);
        }
      }
    } catch (e) {
      console.warn('[shape-import] Wikidata SPARQL failed:', e);
    }

    // Strategy 2: Try Nominatim with wikidata extratags
    try {
      const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&extratags=1&limit=1&q=wikidata:${qid}`;
      // Nominatim doesn't support wikidata: prefix in q param.
      // Instead use structured query or lookup
    } catch (e) {
      // Fall through
    }

    // Strategy 3: Nominatim lookup by wikidata tag via Overpass
    try {
      const overpassQuery = `
        [out:json][timeout:30];
        (
          relation["wikidata"="${qid}"];
          way["wikidata"="${qid}"];
        );
        out ids;`;
      const overpassUrl = 'https://overpass-api.de/api/interpreter?data=' +
        encodeURIComponent(overpassQuery);
      const res = await fetch(overpassUrl);
      if (res.ok) {
        const data = await res.json();
        const elements = data.elements || [];
        // Prefer relation over way
        const relation = elements.find(e => e.type === 'relation');
        const way = elements.find(e => e.type === 'way');
        const target = relation || way;
        if (target) {
          const got = target.type === 'relation' ? await fetchOSMRelation(target.id) : await fetchOSMWay(target.id);
          if (_lastSource) _lastSource.source = 'Wikidata ' + qid + ' → ' + _lastSource.source;
          return got;
        }
      }
    } catch (e) {
      console.warn('[shape-import] Overpass QID lookup failed:', e);
    }

    throw new Error(`No geometry found for Wikidata ${qid}. It may not be linked to an OSM feature.`);
  }

  /**
   * Fetch geometry for a place name using Nominatim.
   * Returns the polygon boundary where available.
   */
  async function fetchPlaceGeometry(placeName) {
    const url = 'https://nominatim.openstreetmap.org/search?' +
      new URLSearchParams({
        q: placeName,
        format: 'json',
        polygon_geojson: '1',
        limit: '1'
      });

    const res = await fetch(url, {
      headers: { 'User-Agent': 'Geosonify/1.0' }
    });
    if (!res.ok) throw new Error(`Nominatim returned HTTP ${res.status}`);

    const results = await res.json();
    if (!results || results.length === 0) {
      throw new Error(`No results found for "${placeName}"`);
    }

    const result = results[0];
    if (result.geojson) {
      const pts = extractLargestRing(result.geojson);
      if (pts.length > 0) {
        const groups = extractAllRings(result.geojson);
        setSource({ source: 'OpenStreetMap ' + (result.osm_type || 'feature') + ' ' + (result.osm_id || '') +
          ' via Nominatim search "' + placeName + '"', licence: OSM_LICENCE });
        return { coords: pts, name: result.display_name, type: result.type, groups };
      }
    }

    // Fallback: if only a point is returned
    if (result.lat && result.lon) {
      throw new Error(
        `"${placeName}" resolved to a point (${result.type}), not a shape boundary. ` +
        `Try a more specific name or use the OSM Relation ID.`
      );
    }

    throw new Error(`No geometry found for "${placeName}"`);
  }

  /**
   * Fetch multiple candidates for a place name search.
   * Returns an array of candidate objects, sorted with relations first,
   * then by descending point count (longest geometry first).
   * Each candidate: { display_name, osm_type, osm_id, type, pointCount,
   *                   lengthKm, coords }
   */
  async function fetchPlaceCandidates(placeName) {
    const url = 'https://nominatim.openstreetmap.org/search?' +
      new URLSearchParams({
        q: placeName,
        format: 'json',
        polygon_geojson: '1',
        limit: '10'
      });

    const res = await fetch(url, {
      headers: { 'User-Agent': 'Geosonify/1.0' }
    });
    if (!res.ok) throw new Error(`Nominatim returned HTTP ${res.status}`);

    const results = await res.json();
    if (!results || results.length === 0) {
      throw new Error(`No results found for "${placeName}"`);
    }

    const candidates = [];
    for (const r of results) {
      let coords = [];
      if (r.geojson) {
        coords = extractLargestRing(r.geojson);
      }
      // Estimate length in km via sampled segment sum
      let lengthKm = null;
      if (coords.length >= 2) {
        let totalDist = 0;
        const step = Math.max(1, Math.floor(coords.length / 200));
        for (let i = 0; i < coords.length - step; i += step) {
          const a = coords[i], b = coords[i + step];
          const dLat = (b.lat - a.lat) * 111320;
          const dLon = (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180);
          totalDist += Math.sqrt(dLat * dLat + dLon * dLon);
        }
        lengthKm = totalDist / 1000;
      }
      candidates.push({
        display_name: r.display_name,
        osm_type: r.osm_type,
        osm_id: r.osm_id,
        type: r.type,
        class: r.class,
        pointCount: coords.length,
        lengthKm: lengthKm,
        coords: coords,
        lat: parseFloat(r.lat),
        lon: parseFloat(r.lon)
      });
    }

    // Relations first (they capture whole trails), then longest
    candidates.sort((a, b) => {
      if (a.osm_type === 'relation' && b.osm_type !== 'relation') return -1;
      if (b.osm_type === 'relation' && a.osm_type !== 'relation') return 1;
      return b.pointCount - a.pointCount;
    });

    return candidates;
  }

  /**
   * Fetch an OSM relation's geometry via Overpass → GeoJSON.
   */
  async function fetchOSMRelation(relationId) {
    relationId = String(relationId).trim();

    // Use Overpass to get the full geometry
    const query = `
      [out:json][timeout:60];
      relation(${relationId});
      out geom;`;
    const url = 'https://overpass-api.de/api/interpreter?data=' +
      encodeURIComponent(query);

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Overpass returned HTTP ${res.status}`);

    const data = await res.json();
    if (!data.elements || data.elements.length === 0) {
      throw new Error(`OSM relation ${relationId} not found`);
    }

    const el = data.elements[0];
    const name = (el.tags && (el.tags.name || el.tags['name:en'])) || `Relation ${relationId}`;

    // Build coordinate array from the relation's members
    const coords = overpassRelationToCoords(el);
    if (coords.length === 0) {
      throw new Error(`OSM relation ${relationId} has no usable geometry`);
    }

    // Also extract separate groups for multi-polygon support
    const groups = overpassRelationToGroups(el);

    setSource({ source: 'OpenStreetMap relation ' + relationId + ' via Overpass API', licence: OSM_LICENCE });
    return { coords, name, type: el.tags && el.tags.type, groups };
  }

  /**
   * Fetch an OSM way's geometry via Overpass.
   */
  async function fetchOSMWay(wayId) {
    const query = `
      [out:json][timeout:30];
      way(${wayId});
      out geom;`;
    const url = 'https://overpass-api.de/api/interpreter?data=' +
      encodeURIComponent(query);

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Overpass returned HTTP ${res.status}`);

    const data = await res.json();
    if (!data.elements || data.elements.length === 0) {
      throw new Error(`OSM way ${wayId} not found`);
    }

    const el = data.elements[0];
    const name = (el.tags && (el.tags.name || el.tags['name:en'])) || `Way ${wayId}`;
    const coords = (el.geometry || []).map(n => ({ lat: n.lat, lon: n.lon }));

    setSource({ source: 'OpenStreetMap way ' + wayId + ' via Overpass API', licence: OSM_LICENCE });
    return { coords, name };
  }

  /**
   * Convert an Overpass relation element (with `out geom`) into a
   * flat coordinate array.  For multipolygons, picks the largest
   * outer ring.  For route relations, concatenates all ways.
   */
  function overpassRelationToCoords(element) {
    const members = element.members || [];
    const relType = element.tags && element.tags.type;

    if (relType === 'multipolygon' || relType === 'boundary') {
      // Collect outer ways
      const outerWays = members
        .filter(m => m.type === 'way' && (m.role === 'outer' || m.role === ''))
        .map(m => (m.geometry || []).map(n => ({ lat: n.lat, lon: n.lon })));

      if (outerWays.length === 0) {
        // Fallback: use any ways
        const anyWays = members
          .filter(m => m.type === 'way' && m.geometry)
          .map(m => m.geometry.map(n => ({ lat: n.lat, lon: n.lon })));
        return mergeWays(anyWays);
      }

      // Try to merge outer ways into closed rings
      const merged = mergeWays(outerWays);
      return merged;

    } else {
      // Route or other relation — concatenate all way geometries
      const allWays = members
        .filter(m => m.type === 'way' && m.geometry)
        .map(m => m.geometry.map(n => ({ lat: n.lat, lon: n.lon })));
      return mergeWays(allWays);
    }
  }

  /**
   * Convert an Overpass relation element into separate coordinate groups.
   * For multipolygons, each closed outer ring becomes its own group.
   * Returns array of {lat,lon}[] groups.
   */
  function overpassRelationToGroups(element) {
    const members = element.members || [];
    const relType = element.tags && element.tags.type;

    if (relType === 'multipolygon' || relType === 'boundary') {
      const outerWays = members
        .filter(m => m.type === 'way' && (m.role === 'outer' || m.role === ''))
        .map(m => (m.geometry || []).map(n => ({ lat: n.lat, lon: n.lon })));

      if (outerWays.length === 0) {
        const anyWays = members
          .filter(m => m.type === 'way' && m.geometry)
          .map(m => m.geometry.map(n => ({ lat: n.lat, lon: n.lon })));
        const merged = mergeWays(anyWays);
        return merged.length > 0 ? [merged] : [];
      }

      // Merge ways into separate closed rings
      const rings = mergeWaysToRings(outerWays).filter(r => r.length > 0);
      // Inner members are holes (WP2.1): each goes after the outer ring that
      // contains it, marked ._hole = true. One that fits no outer ring is left out.
      const innerWays = members
        .filter(m => m.type === 'way' && m.role === 'inner' && m.geometry)
        .map(m => m.geometry.map(n => ({ lat: n.lat, lon: n.lon })));
      if (!innerWays.length) return rings;
      const inners = mergeWaysToRings(innerWays).filter(r => r.length > 3);
      const inside = (pt, ring) => {
        let c = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i], b = ring[j];
          if ((a.lat > pt.lat) !== (b.lat > pt.lat) && pt.lon < (b.lon - a.lon) * (pt.lat - a.lat) / (b.lat - a.lat) + a.lon) c = !c;
        }
        return c;
      };
      const out = [];
      rings.forEach(outer => {
        out.push(outer);
        inners.forEach(h => { if (!h._used && inside(h[0], outer)) { h._used = true; h._hole = true; out.push(h); } });
      });
      return out;

    } else {
      // Route or other — concatenate all ways as a single group
      const allWays = members
        .filter(m => m.type === 'way' && m.geometry)
        .map(m => m.geometry.map(n => ({ lat: n.lat, lon: n.lon })));
      const merged = mergeWays(allWays);
      return merged.length > 0 ? [merged] : [];
    }
  }

  /**
   * Merge an array of way segments into a single continuous path.
   * Tries to join endpoints where they match.
   */
  function mergeWays(ways) {
    if (ways.length === 0) return [];
    if (ways.length === 1) return ways[0];

    // Deep-copy so we don't mutate
    const segments = ways.map(w => [...w]);
    const result = segments.shift();

    const EPSILON = 0.000001; // ~0.1m tolerance for joining

    function endpointsMatch(a, b) {
      return Math.abs(a.lat - b.lat) < EPSILON &&
             Math.abs(a.lon - b.lon) < EPSILON;
    }

    let maxIterations = segments.length * 2;
    while (segments.length > 0 && maxIterations-- > 0) {
      const tail = result[result.length - 1];
      const head = result[0];
      let found = false;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.length === 0) { segments.splice(i, 1); found = true; break; }

        const segHead = seg[0];
        const segTail = seg[seg.length - 1];

        if (endpointsMatch(tail, segHead)) {
          // Append seg (skip duplicate first point)
          result.push(...seg.slice(1));
          segments.splice(i, 1);
          found = true;
          break;
        } else if (endpointsMatch(tail, segTail)) {
          // Append reversed seg
          result.push(...seg.reverse().slice(1));
          segments.splice(i, 1);
          found = true;
          break;
        } else if (endpointsMatch(head, segTail)) {
          // Prepend seg
          result.unshift(...seg.slice(0, -1));
          segments.splice(i, 1);
          found = true;
          break;
        } else if (endpointsMatch(head, segHead)) {
          // Prepend reversed seg
          result.unshift(...seg.reverse().slice(0, -1));
          segments.splice(i, 1);
          found = true;
          break;
        }
      }

      if (!found) {
        // Can't connect — just append the next segment with a gap
        const next = segments.shift();
        if (next) result.push(...next);
      }
    }

    return result;
  }

  /**
   * Merge way segments into separate closed rings.
   * Each closed ring becomes its own group.
   * Unclosed leftover segments become a single merged path.
   */
  function mergeWaysToRings(ways) {
    if (ways.length === 0) return [];
    if (ways.length === 1) return [ways[0]];

    const EPSILON = 0.000001;
    function endpointsMatch(a, b) {
      return Math.abs(a.lat - b.lat) < EPSILON &&
             Math.abs(a.lon - b.lon) < EPSILON;
    }
    function isClosed(ring) {
      return ring.length >= 3 && endpointsMatch(ring[0], ring[ring.length - 1]);
    }

    // Deep-copy segments
    let segments = ways.map(w => [...w]);
    const rings = [];

    // First pass: any segment that's already a closed ring
    segments = segments.filter(seg => {
      if (isClosed(seg)) {
        rings.push(seg);
        return false;
      }
      return true;
    });

    // Iteratively merge remaining segments into chains, extract when closed
    let maxIter = segments.length * segments.length + 10;
    while (segments.length > 0 && maxIter-- > 0) {
      // Start a new chain from the first remaining segment
      let chain = segments.shift();

      let changed = true;
      while (changed && segments.length > 0) {
        changed = false;

        // Check if chain is now closed
        if (isClosed(chain)) {
          rings.push(chain);
          chain = null;
          break;
        }

        const tail = chain[chain.length - 1];
        const head = chain[0];

        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          if (seg.length === 0) { segments.splice(i, 1); changed = true; break; }

          const segHead = seg[0];
          const segTail = seg[seg.length - 1];

          if (endpointsMatch(tail, segHead)) {
            chain.push(...seg.slice(1));
            segments.splice(i, 1);
            changed = true;
            break;
          } else if (endpointsMatch(tail, segTail)) {
            chain.push(...seg.reverse().slice(1));
            segments.splice(i, 1);
            changed = true;
            break;
          } else if (endpointsMatch(head, segTail)) {
            chain.unshift(...seg.slice(0, -1));
            segments.splice(i, 1);
            changed = true;
            break;
          } else if (endpointsMatch(head, segHead)) {
            chain.unshift(...seg.reverse().slice(0, -1));
            segments.splice(i, 1);
            changed = true;
            break;
          }
        }
      }

      if (chain) {
        // Chain didn't close — add as its own group
        rings.push(chain);
      }
    }

    // Any leftover orphan segments
    for (const seg of segments) {
      if (seg.length > 0) rings.push(seg);
    }

    return rings;
  }

  /**
   * Fetch GeoJSON from a URL and extract coordinates.
   */
  async function fetchGeoJSON(url) {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    const geojson = await res.json();
    const pts = extractFromGeoJSON(geojson);
    if (pts.length === 0) throw new Error('No usable geometry found in GeoJSON');

    // Extract all groups for multi-polygon support
    const { groups, name: gjName, annotations } = extractAllFromGeoJSON(geojson);

    // Try to get a name from properties
    let name = gjName || url.split('/').pop().split('?')[0] || 'GeoJSON';
    if (geojson.type === 'Feature' && geojson.properties && geojson.properties.name) {
      name = geojson.properties.name;
    } else if (geojson.type === 'FeatureCollection' && geojson.features) {
      const f = geojson.features.find(f => f.properties && f.properties.name);
      if (f) name = f.properties.name;
    }

    setSource({ source: url });
    return { coords: pts, name, groups, annotations };
  }

  /**
   * Parse GeoJSON text (from file upload).
   */
  function parseGeoJSONText(text) {
    const geojson = JSON.parse(text);
    const pts = extractFromGeoJSON(geojson);
    if (pts.length === 0) throw new Error('No usable geometry found in GeoJSON');

    const { groups, name: gjName, annotations } = extractAllFromGeoJSON(geojson);

    let name = gjName || 'GeoJSON';
    if (geojson.type === 'Feature' && geojson.properties && geojson.properties.name) {
      name = geojson.properties.name;
    }
    return { coords: pts, name, groups, annotations };
  }

  /**
   * Fetch KML from a URL and extract coordinates.
   */
  async function fetchKML(url) {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    const text = await res.text();
    const pts = parseKML(text);
    if (pts.length === 0) throw new Error('No usable geometry found in KML');
    const name = url.split('/').pop().split('?')[0] || 'KML';
    setSource({ source: url });
    return { coords: pts, name };
  }

  /**
   * Parse KML text (from file upload).
   */
  function parseKMLText(text) {
    const pts = parseKML(text);
    if (pts.length === 0) throw new Error('No usable geometry found in KML');
    return { coords: pts, name: 'KML' };
  }

  /**
   * Fetch GPX from a URL — delegates to the existing GPX parser
   * but wraps in the same interface.
   */
  async function fetchGPX(url) {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    const text = await res.text();
    // Return raw text so the caller can use the existing parseGPX pipeline
    setSource({ source: url });
    return { gpxText: text, name: url.split('/').pop().split('?')[0] || 'GPX' };
  }

  // ── Public API ────────────────────────────────────────────

  return {
    takeLastSource: takeLastSource,
    fetchWikipediaGeometry: fetchWikipediaGeometry,
    parseWikipediaInput: parseWikipediaInput,
    // Core utilities
    toGpxCoordArray: toGpxCoordArray,
    suggestEpsilon: suggestEpsilon,
    isClosedRing: isClosedRing,
    extractFromGeoJSON: extractFromGeoJSON,
    extractAllFromGeoJSON: extractAllFromGeoJSON,
    extractAllRings: extractAllRings,
    isAnnotationFeature: isAnnotationFeature,
    parseKML: parseKML,

    // API fetchers (all return Promise<{coords, name, groups?}> except fetchGPX)
    fetchWikidataGeometry: fetchWikidataGeometry,
    fetchPlaceGeometry: fetchPlaceGeometry,
    fetchPlaceCandidates: fetchPlaceCandidates,
    fetchOSMRelation: fetchOSMRelation,
    fetchGeoJSON: fetchGeoJSON,
    fetchKML: fetchKML,
    fetchGPX: fetchGPX,

    // File parsers (synchronous, return {coords, name, groups?})
    parseGeoJSONText: parseGeoJSONText,
    parseKMLText: parseKMLText
  };
})();
