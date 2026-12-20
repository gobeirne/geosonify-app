/*
  annotation-export.js — labels and colours (lbl= / sty=) in the Earth exports
  (Dec 2026)

  A link's labels and styles ride beside its code (js/lib/geosonify-annotations.js).
  Until now only the sky exports (CSV, DS9) carried them; the GeoJSON, KML and
  GPX exports dropped them. This module turns them into each format's own way
  of saying the same thing:

    GeoJSON  The shape stays features[0], unchanged. After it come:
               - one Point feature per labelled or styled point, with
                 "name" (the label), "geosonify_index" (its number in the link)
                 and, if styled, "marker-color" (simplestyle-spec 1.1.0);
               - one LineString (or MultiLineString, across 180°) per run of
                 consecutive sides with the same style, with "stroke",
                 "stroke-width" (pixels, as in the link), "dash" when dashed,
                 and "geosonify_sides" ("4-9"). Its edges are densified exactly
                 as the shape's are (geodesic or rhumb, within the same
                 tolerance), so they lie on the shape's own line.
             geojson.io, Mapbox and many viewers read simplestyle; QGIS shows
             the properties and can style by them.
    KML      A Style per distinct style, a Placemark per labelled or styled
             point (name, styleUrl) and a Placemark per styled run of sides
             (LineStyle colour and width), inside the shape's Document.
             The run's line is the shape's own vertices: KML draws edges as
             geodesics, the app's default.
    GPX      A <wpt> per labelled point, with its label as <name>. GPX has no
             styles, so colours are left out.

  Numbering is the link's: points count from 0 straight through every part of
  a multi-part shape; side i joins point i and point i+1 within one part.

  Pure functions, no DOM. Browser: window.GeosonifyAnnotationExport.
  Node: module.exports.
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.0';

  function ll(p) { return Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lon]; }

  function styleKey(st) {
    return st ? [st.color, st.width == null ? '' : st.width, st.dash ? 1 : 0].join('|') : '';
  }

  /*
    What to export, from the annotations and the shape's parts.
      ann     { labels: {i: text}, points: {i: style}, segments: {i: style} }
      groups  [[ [lat, lon] | {lat, lon}, ... ], ...]  in decode order
      modes   one segment mode per vertex, flattened like the groups
              ('G' geodesic, 'R' rhumb, 'L' linear), or null
    Returns { points: [{ i, lat, lon, label, style }],
              runs:   [{ from, to, coords, modes, style }] }
    where a run covers sides from..to (inclusive), all in one part.
  */
  function collect(ann, groups, modes) {
    var out = { points: [], runs: [] };
    if (!ann || !groups || !groups.length) return out;
    var base = 0;
    groups.forEach(function (g) {
      var pts = g.map(ll);
      for (var i = 0; i < pts.length; i++) {
        var k = base + i, label = ann.labels[k], st = ann.points[k];
        if (label === undefined && !st) continue;
        out.points.push({ i: k, lat: pts[i][0], lon: pts[i][1], label: label === undefined ? null : label, style: st || null });
      }
      var run = null;
      for (var s = 0; s + 1 < pts.length; s++) {
        var gs = base + s, sst = ann.segments[gs];
        if (run && sst && styleKey(sst) === styleKey(run.style) && run.to === gs - 1) {
          run.to = gs;
          run.coords.push(pts[s + 1]);
          run.modes.push(modes ? (modes[gs] || 'G') : 'G');
          continue;
        }
        if (run) { out.runs.push(run); run = null; }
        if (sst) {
          run = { from: gs, to: gs, coords: [pts[s], pts[s + 1]],
                  modes: [modes ? (modes[gs] || 'G') : 'G'], style: sst };
        }
      }
      if (run) out.runs.push(run);
      base += pts.length;
    });
    return out;
  }

  function range(a, b) { return a === b ? String(a) : a + '-' + b; }

  /*
    GeoJSON features for collect()'s result. build is GeosonifyGeoJSON.build,
    used so a run is densified and split at 180° exactly like the shape.
  */
  function geojsonFeatures(c, build, opts) {
    opts = opts || {};
    var feats = [];
    c.points.forEach(function (p) {
      var props = { geosonify_index: p.i };
      if (p.label) props.name = p.label;
      if (p.style) {
        props['marker-color'] = p.style.color;
        if (p.style.width != null) props.geosonify_width = p.style.width;
        if (p.style.dash) props.dash = true;
      }
      feats.push({ type: 'Feature', properties: props,
                   geometry: { type: 'Point', coordinates: [round(wrap180(p.lon)), round(p.lat)] } });
    });
    c.runs.forEach(function (r) {
      var fc = build([{ kind: 'line', coords: r.coords, modes: r.modes.concat(['G']) }],
                     { geod: opts.geod, toleranceM: opts.toleranceM, properties: {} });
      var geom = fc && fc.features && fc.features[0] && fc.features[0].geometry;
      if (!geom) return;
      var props = { geosonify_sides: range(r.from, r.to), stroke: r.style.color };
      if (r.style.width != null) props['stroke-width'] = r.style.width;
      if (r.style.dash) props.dash = true;
      feats.push({ type: 'Feature', properties: props, geometry: geom });
    });
    return feats;
  }

  function wrap180(x) { x = ((x + 180) % 360 + 360) % 360 - 180; return x === -180 ? 180 : x; }
  function round(x) { return Math.round(x * 1e8) / 1e8; }

  function xml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  // '#d946ef' -> KML 'ffef46d9' (aabbggrr).
  function kmlColour(css) {
    var h = String(css || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return 'ff000000';
    return ('ff' + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2)).toLowerCase();
  }

  /*
    KML for collect()'s result: { styles, placemarks } to place inside a
    <Document>. Styles first (KML wants them before use in practice).
  */
  function kml(c) {
    var ids = {}, styles = [], marks = [];
    function styleId(st, kind) {
      var key = kind + ':' + styleKey(st);
      if (ids[key]) return ids[key];
      var id = 'gs-' + kind + '-' + (Object.keys(ids).length + 1);
      ids[key] = id;
      if (kind === 'line') {
        styles.push('  <Style id="' + id + '"><LineStyle><color>' + kmlColour(st.color) + '</color><width>' +
          (st.width != null ? st.width : 4) + '</width></LineStyle></Style>');
      } else {
        styles.push('  <Style id="' + id + '"><IconStyle><color>' + kmlColour(st.color) +
          '</color></IconStyle><LabelStyle><color>' + kmlColour(st.color) + '</color></LabelStyle></Style>');
      }
      return id;
    }
    c.points.forEach(function (p) {
      var s = '  <Placemark>\n';
      s += '    <name>' + xml(p.label || ('Point ' + p.i)) + '</name>\n';
      s += '    <description>Point ' + p.i + ' of the Geosonify link</description>\n';
      if (p.style) s += '    <styleUrl>#' + styleId(p.style, 'point') + '</styleUrl>\n';
      s += '    <Point><coordinates>' + wrap180(p.lon).toFixed(7) + ',' + p.lat.toFixed(7) + ',0</coordinates></Point>\n';
      s += '  </Placemark>';
      marks.push(s);
    });
    c.runs.forEach(function (r) {
      var s = '  <Placemark>\n';
      s += '    <name>Sides ' + range(r.from, r.to) + '</name>\n';
      s += '    <styleUrl>#' + styleId(r.style, 'line') + '</styleUrl>\n';
      s += '    <LineString><tessellate>1</tessellate><coordinates>' +
        r.coords.map(function (q) { return wrap180(q[1]).toFixed(7) + ',' + q[0].toFixed(7) + ',0'; }).join(' ') +
        '</coordinates></LineString>\n';
      s += '  </Placemark>';
      marks.push(s);
    });
    return { styles: styles, placemarks: marks };
  }

  // GPX <wpt> elements for the labelled points (styles have no GPX form).
  function gpxWaypoints(c) {
    return c.points.filter(function (p) { return p.label; }).map(function (p) {
      return '  <wpt lat="' + p.lat.toFixed(7) + '" lon="' + wrap180(p.lon).toFixed(7) + '"><name>' +
        xml(p.label) + '</name><desc>Point ' + p.i + ' of the Geosonify link</desc></wpt>';
    });
  }

  var api = {
    VERSION: VERSION,
    collect: collect,
    geojsonFeatures: geojsonFeatures,
    kml: kml,
    gpxWaypoints: gpxWaypoints,
    xml: xml,
    kmlColour: kmlColour
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GeosonifyAnnotationExport = api;
})(typeof window !== 'undefined' ? window : this);
