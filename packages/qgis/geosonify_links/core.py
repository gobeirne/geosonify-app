"""
The plugin's work, without any of its buttons: a Geosonify link to QGIS
features, and QGIS features to a link. Kept apart from plugin.py so that it
can be tested without the QGIS window.
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'vendor'))

import geosonify as gs                                     # noqa: E402  bundled copy
from geosonify.geo import _rhumb_points                    # noqa: E402

from qgis.core import (QgsCoordinateReferenceSystem, QgsCoordinateTransform, QgsDistanceArea, QgsFeature,  # noqa: E402
                       QgsField, QgsGeometry, QgsPointXY, QgsProject, QgsVectorLayer, QgsWkbTypes)
from qgis.PyQt.QtCore import QVariant                      # noqa: E402

WGS84 = QgsCoordinateReferenceSystem('EPSG:4326')
STEP_M = 2000          # spacing of the points added along geodesic and rhumb sides


def _geodesic(a, b, da):
    """Points along the geodesic a -> b (QGIS's own GeographicLib), without the ends."""
    parts = da.geodesicLine(QgsPointXY(a[1], a[0]), QgsPointXY(b[1], b[0]), STEP_M)
    pts = [p for part in parts for p in part]
    return [[p.y(), p.x()] for p in pts[1:-1]]


def _follow(pts, modes, da):
    out = [pts[0]]
    for i in range(len(pts) - 1):
        m = modes[i] if i < len(modes) else 'G'
        if m == 'G':
            out += _geodesic(pts[i], pts[i + 1], da)
        elif m == 'R':
            out += _rhumb_points(pts[i], pts[i + 1], STEP_M)
        out.append(pts[i + 1])
    return out


def _xy(pts):
    return [QgsPointXY(p[1], p[0]) for p in pts]


def link_to_layers(link, name=None):
    """A link to memory layers in EPSG:4326: up to three (points, lines,
    polygons) holding the link's shapes, with each side drawn as it runs, and a
    'Geosonify labels' layer of labelled vertices. Returns the layers that have
    features. Raises ValueError for a link outside the core profile, and for a
    sky link (its coordinates are on the sky, not the Earth)."""
    q = gs.query_of(link)
    d = gs.decode_link(q)
    if d.get('frame'):
        raise ValueError('this is a sky link (frame=%s): its coordinates are on the sky, not the Earth' % d['frame'])
    ann = gs.parse_annotations(q)
    labels = {int(k): v for k, v in ann['labels'].items()}
    title = name or 'Geosonify'
    da = QgsDistanceArea(); da.setSourceCrs(WGS84, QgsProject.instance().transformContext()); da.setEllipsoid('EPSG:7030')

    def layer(kind, suffix):
        lyr = QgsVectorLayer('%s?crs=EPSG:4326' % kind, '%s %s' % (title, suffix), 'memory')
        lyr.dataProvider().addAttributes([QgsField('part', QVariant.Int), QgsField('sides', QVariant.String),
                                          QgsField('first_vertex', QVariant.Int), QgsField('link', QVariant.String)])
        lyr.updateFields()
        return lyr
    L = {'Point': layer('Point', 'points'), 'LineString': layer('LineString', 'lines'),
         'Polygon': layer('Polygon', 'areas'), 'labels': None}

    def add(kind, geom, part, sides, first):
        f = QgsFeature(L[kind].fields()); f.setGeometry(geom)
        f.setAttributes([part, sides, first, link]); L[kind].dataProvider().addFeature(f)

    vertices = []
    if 'point' in d:
        add('Point', QgsGeometry.fromPointXY(_xy([d['point']])[0]), 0, '', 0); vertices = [d['point']]
    elif 'shape' in d:
        fc = gs.to_geojson(q)
        ring = [[c[1], c[0]] for c in fc['features'][0]['geometry']['coordinates'][0]]
        add('Polygon', QgsGeometry.fromPolygonXY([_xy(ring)]), 0, d['shape']['type'], 0); vertices = [d['centre']]
    else:
        idx, part, current = 0, 0, None
        for g in d['groups']:
            pts, modes = g['pts'], g['modes']
            line = _follow(pts, modes, da)
            closed = len(pts) >= 4 and pts[0] == pts[-1]
            if g['hole'] and current is not None:
                current.append(_xy(line))
            elif len(pts) == 1:
                current = None; add('Point', QgsGeometry.fromPointXY(_xy(pts)[0]), part, '', idx)
            elif closed:
                current = [_xy(line)]; L.setdefault('_polys', []).append((current, part, ''.join(modes[:-1]), idx))
            else:
                current = None; add('LineString', QgsGeometry.fromPolylineXY(_xy(line)), part, ''.join(modes[:-1]), idx)
            vertices += pts; idx += len(pts); part += 1
        for rings, p, sides, first in L.pop('_polys', []):
            add('Polygon', QgsGeometry.fromPolygonXY(rings), p, sides, first)
    if labels:
        lab = QgsVectorLayer('Point?crs=EPSG:4326', '%s labels' % title, 'memory')
        lab.dataProvider().addAttributes([QgsField('vertex', QVariant.Int), QgsField('label', QVariant.String)])
        lab.updateFields()
        for i, text in sorted(labels.items()):
            if i < len(vertices):
                f = QgsFeature(lab.fields()); f.setGeometry(QgsGeometry.fromPointXY(_xy([vertices[i]])[0]))
                f.setAttributes([i, text]); lab.dataProvider().addFeature(f)
        try:                                                # show the labels, not just their points
            from qgis.core import QgsPalLayerSettings, QgsVectorLayerSimpleLabeling
            pal = QgsPalLayerSettings(); pal.fieldName = 'label'; pal.enabled = True
            lab.setLabeling(QgsVectorLayerSimpleLabeling(pal)); lab.setLabelsEnabled(True)
        except Exception:
            pass
        L['labels'] = lab
    out = [L[k] for k in ('Polygon', 'LineString', 'Point', 'labels') if L[k] is not None and L[k].featureCount()]
    for lyr in out:
        lyr.updateExtents()
    return out


def features_to_link(features, crs, label_field=None, linear=None, private=False, levels=gs.DEFAULT_LEVELS):
    """Features (any geometry, any CRS) to one link. Edges are written linear
    (lin=*) when the layer is in a geographic CRS, as QGIS draws them there;
    geodesic otherwise (a projected layer's straight edges are close to
    geodesics over short distances). label_field: a field whose values label
    the features' first vertices (points: each point)."""
    xf = QgsCoordinateTransform(crs, WGS84, QgsProject.instance().transformContext())
    geoms, labels, vertex = [], {}, 0
    for f in features:
        g = QgsGeometry(f.geometry())
        if g.isEmpty():
            continue
        g.transform(xf)
        if QgsWkbTypes.hasZ(g.wkbType()) or QgsWkbTypes.hasM(g.wkbType()):
            g = QgsGeometry(g.constGet().clone()); g.get().dropZValue(); g.get().dropMValue()
        import json
        gj = json.loads(g.asJson(9))
        if label_field and f.fieldNameIndex(label_field) >= 0 and f[label_field] not in (None, ''):
            labels[vertex] = str(f[label_field])
        vertex += _count(gj)
        geoms.append(gj)
    if not geoms:
        raise ValueError('no geometry to share')
    lin = crs.isGeographic() if linear is None else linear
    obj = geoms[0] if len(geoms) == 1 else {'type': 'GeometryCollection', 'geometries': geoms}
    return gs.link(gs.from_geojson(obj, levels=levels, linear=lin, labels=labels or None), private=private)


def _count(gj):
    t = gj['type']; c = gj.get('coordinates')
    if t == 'Point':
        return 1
    if t in ('MultiPoint', 'LineString'):
        return len(c)
    if t in ('MultiLineString', 'Polygon'):
        return sum(len(r) for r in c)
    if t == 'MultiPolygon':
        return sum(len(r) for p in c for r in p)
    return sum(_count(x) for x in gj.get('geometries', []))


def point_link(x, y, crs, levels=gs.DEFAULT_LEVELS):
    """A point clicked on the map, in the map's CRS, to a link."""
    p = QgsGeometry.fromPointXY(QgsPointXY(x, y))
    p.transform(QgsCoordinateTransform(crs, WGS84, QgsProject.instance().transformContext()))
    pt = p.asPoint()
    return gs.link(gs.encode_point(pt.y(), pt.x(), levels))
