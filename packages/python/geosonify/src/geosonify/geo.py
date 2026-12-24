"""
geosonify.geo: Geosonify links to and from GeoJSON, and Shapely if installed.

GeoJSON (RFC 7946) writes positions as [longitude, latitude] and joins them
with straight lines in longitude and latitude. A Geosonify side can be a
geodesic or a rhumb line, so to_geojson(link, densify_m=...) can add points
along such sides until the straight GeoJSON edges follow them to within a few
metres. Geodesics and the corners of circles and rectangles use GeographicLib
(pip install geographiclib, the library the app uses) when it is installed,
and a sphere otherwise. Rhumb lines are computed on the WGS84 ellipsoid here.

from_geojson writes lin=* (linear edges), so the link draws the shape exactly
as the GeoJSON did.
"""
import math

from . import cells as _cells
from .decode import decode_link, parse_annotations, query_of
from .encode import (encode_point, encode_path, encode_polygon, encode_points, annotations_query,
                     _coder, _decoder, _check_order, _earth_only, _group, _closed, DEFAULT_LEVELS)

__all__ = ['to_geojson', 'from_geojson', 'to_shapely', 'from_shapely']

A_WGS, F_WGS = 6378137.0, 1 / 298.257223563
E2 = F_WGS * (2 - F_WGS); E = math.sqrt(E2)

try:
    from geographiclib.geodesic import Geodesic as _G
    _GEOD = _G.WGS84
except ImportError:                                   # pragma: no cover
    _GEOD = None


# ── lines on the ellipsoid ───────────────────────────────────────────────
def _direct(lat, lon, az, s):
    if _GEOD:
        r = _GEOD.Direct(lat, lon, az, s)
        return r['lat2'], r['lon2']
    R = 6371008.8; d = s / R; p1 = math.radians(lat); t = math.radians(az)
    p2 = math.asin(math.sin(p1) * math.cos(d) + math.cos(p1) * math.sin(d) * math.cos(t))
    l2 = math.radians(lon) + math.atan2(math.sin(t) * math.sin(d) * math.cos(p1), math.cos(d) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), (math.degrees(l2) + 540) % 360 - 180


def _geodesic_points(a, b, step):
    if _GEOD:
        line = _GEOD.InverseLine(a[0], a[1], b[0], b[1])
        n = max(1, int(math.ceil(line.s13 / step)))
        out = []
        for i in range(1, n):
            r = line.Position(line.s13 * i / n)
            out.append([r['lat2'], r['lon2']])
        return out
    p1, l1, p2, l2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    v1 = (math.cos(p1) * math.cos(l1), math.cos(p1) * math.sin(l1), math.sin(p1))
    v2 = (math.cos(p2) * math.cos(l2), math.cos(p2) * math.sin(l2), math.sin(p2))
    om = math.acos(max(-1, min(1, sum(x * y for x, y in zip(v1, v2)))))
    n = max(1, int(math.ceil(om * 6371008.8 / step)))
    out = []
    for i in range(1, n):
        f = i / n
        if om < 1e-12:
            break
        k1, k2 = math.sin((1 - f) * om) / math.sin(om), math.sin(f * om) / math.sin(om)
        x, y, z = (k1 * p + k2 * q for p, q in zip(v1, v2))
        out.append([math.degrees(math.atan2(z, math.hypot(x, y))), math.degrees(math.atan2(y, x))])
    return out


def _psi(phi):
    s = math.sin(phi)
    return math.asinh(math.tan(phi)) - E * math.atanh(E * s)


def _phi(psi):
    phi = math.atan(math.sinh(psi))
    for _ in range(20):
        s = math.sin(phi)
        nxt = math.atan(math.sinh(psi + E * math.atanh(E * s)))
        if abs(nxt - phi) < 1e-15:
            break
        phi = nxt
    return phi


def _rhumb_points(a, b, step):
    """Straight in isometric latitude and longitude (spec section 3.1), on WGS84."""
    if abs(a[0]) >= 90 or abs(b[0]) >= 90:
        return []
    dl = ((b[1] - a[1] + 540) % 360) - 180
    p1, p2 = _psi(math.radians(a[0])), _psi(math.radians(b[0]))
    approx = math.hypot((b[0] - a[0]) * 111320, dl * 111320 * math.cos(math.radians((a[0] + b[0]) / 2)))
    n = max(1, int(math.ceil(approx / step)))
    return [[math.degrees(_phi(p1 + (p2 - p1) * i / n)), a[1] + dl * i / n] for i in range(1, n)]


def _densify(pts, modes, step):
    if not step or len(pts) < 2:
        return pts
    out = [pts[0]]
    for i in range(len(pts) - 1):
        m = modes[i] if i < len(modes) else 'G'
        if m == 'G':
            out += _geodesic_points(pts[i], pts[i + 1], step)
        elif m == 'R':
            out += _rhumb_points(pts[i], pts[i + 1], step)
        out.append(pts[i + 1])
    return out


def _ll(pts):
    return [[p[1], p[0]] for p in pts]


def _shape_ring(centre, shape, n=72):
    la, lo = centre
    t = shape['type']
    if t == 'circle':
        r = shape['radius']
        return [list(_direct(la, lo, 360.0 * i / n, r)) for i in range(n)] + [list(_direct(la, lo, 0, r))]
    if t == 'rect':
        th = math.radians(shape['thetaDeg']); L, S = shape['L'], shape['S']
        u = (math.sin(th), math.cos(th)); v = (math.cos(th), -math.sin(th))
        ring = []
        for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1), (1, 1)):
            e = a * L / 2 * u[0] + b * S / 2 * v[0]; nn = a * L / 2 * u[1] + b * S / 2 * v[1]
            ring.append(list(_direct(la, lo, math.degrees(math.atan2(e, nn)), math.hypot(e, nn))))
        return ring
    if t == 'graticule':
        dlon = shape['lonSpanDeg'] / 2
        dlat = shape['latSpanDeg'] / 2 if shape.get('latSpanDeg') is not None else shape['nsMeters'] / 2 / 111320.0
        if shape.get('latSpanDeg') is None:          # metres north-south, measured along the meridian
            n_lat = _direct(la, lo, 0, shape['nsMeters'] / 2)[0]; s_lat = _direct(la, lo, 180, shape['nsMeters'] / 2)[0]
        else:
            n_lat, s_lat = la + dlat, la - dlat
        return [[n_lat, lo - dlon], [n_lat, lo + dlon], [s_lat, lo + dlon], [s_lat, lo - dlon], [n_lat, lo - dlon]]
    raise ValueError('unknown shape ' + t)


# ── link -> GeoJSON ──────────────────────────────────────────────────────
def to_geojson(link, densify_m=None):
    """A Geosonify link to a GeoJSON FeatureCollection.

    Vertices keep the link's order (RFC 7946 only recommends anticlockwise outer
    rings), so vertex indices, and the labels on them, survive a round trip.
    One feature per point, line or polygon (a polygon carries its holes;
    separate polygons stay separate features). Each feature's properties hold
    'segments' (G geodesic, R rhumb, L linear, one per side) and 'labels'
    {vertex index: text} for its own vertices; the collection's 'geosonify'
    member holds the link, its styles and, for a sky link, its frame (then the
    coordinates are that frame's longitude and latitude, not WGS84).
    A link that shares a whole cell (&cell) gives the cell's outline, cut at 180
    degrees if it crosses there, with 'cell', 'grid', 'level' and 'centre'.
    densify_m: add points along geodesic and rhumb sides at about this spacing."""
    q = query_of(link)
    d = decode_link(q)
    ann = parse_annotations(q)
    labels = {int(k): v for k, v in ann['labels'].items()}
    feats = []

    def props(start, n, modes):
        return {'segments': ''.join(modes), 'labels': {str(i - start): labels[i] for i in range(start, start + n) if i in labels}}
    cell = _cells.cell_of_link(q) if 'point' in d else None
    if cell is not None and cell[1] <= _cells.DRAW_LEVEL[cell[0]]:
        rings = [[_ll(r)] for r in _cells.polygons(cell)]
        p = props(0, 1, []); p.update(cell=_cells.code(cell), grid=cell[0], level=cell[1], centre=_ll([d['point']])[0])
        feats.append({'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': rings[0]} if len(rings) == 1 else
                      {'type': 'MultiPolygon', 'coordinates': rings}, 'properties': p})
    elif 'point' in d:
        feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': _ll([d['point']])[0]},
                      'properties': props(0, 1, [])})
    elif 'shape' in d:
        ring = _shape_ring(d['centre'], d['shape'])
        p = dict(d['shape']); p['centre'] = _ll([d['centre']])[0]
        feats.append({'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [_ll(ring)]}, 'properties': p})
    else:
        idx = 0; current = None
        for g in d['groups']:
            pts, modes, n = g['pts'], g['modes'], len(g['pts'])
            dense = _densify(pts, modes, densify_m)
            if g['hole'] and current is not None:
                current['geometry']['coordinates'].append(_ll(dense))
            elif n == 1:
                current = None
                feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': _ll(pts)[0]}, 'properties': props(idx, 1, [])})
            elif _closed(pts) and n >= 4:
                ring = _ll(dense)                         # vertex order kept, so labels keep their indices
                current = {'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [ring]}, 'properties': props(idx, n, modes)}
                feats.append(current)
            else:
                current = None
                feats.append({'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': _ll(dense)}, 'properties': props(idx, n, modes)})
            idx += n
    meta = {'link': q, 'styles': ann['styles']}
    if d.get('frame'):
        meta['frame'] = d['frame']
        if d.get('epoch'):
            meta['epoch'] = d['epoch']
    return {'type': 'FeatureCollection', 'features': feats, 'geosonify': meta}


# ── GeoJSON -> link ──────────────────────────────────────────────────────
def _geometry(obj):
    t = obj.get('type')
    if t == 'Feature':
        return obj['geometry']
    if t == 'FeatureCollection':
        geoms = [f['geometry'] for f in obj['features'] if f.get('geometry')]
        if len(geoms) == 1:
            return geoms[0]
        return {'type': 'GeometryCollection', 'geometries': geoms}
    return obj


def _split_wide(g):
    """Sides 180 degrees or more wide, with points added between: GeoJSON's run
    the way they are written, a link's always the short way round."""
    def line(cs):
        out = [cs[0]] if cs else []
        for a, b in zip(cs, cs[1:]):
            d = b[0] - a[0]
            n = math.ceil(abs(d) / 120) if abs(d) >= 179 else 1
            out += [[a[0] + d * k / n, a[1] + (b[1] - a[1]) * k / n] for k in range(1, n)] + [b]
        return out
    t = g['type']
    if t == 'GeometryCollection':
        return dict(g, geometries=[_split_wide(x) for x in g['geometries']])
    deep = {'LineString': 0, 'MultiLineString': 1, 'Polygon': 1, 'MultiPolygon': 2}.get(t)
    if deep is None:
        return g

    def walk(c, k):
        return line(c) if k == 0 else [walk(x, k - 1) for x in c]
    return dict(g, coordinates=walk(g['coordinates'], deep))


def from_geojson(obj, levels=DEFAULT_LEVELS, grid='b64', order=None, linear=True, **ann):
    """A GeoJSON geometry, Feature or FeatureCollection to a link's query.
    Point, MultiPoint, LineString, MultiLineString, Polygon (with holes),
    MultiPolygon, and collections of them all become one link. Edges are
    written linear (lin=*), as GeoJSON draws them; linear=False makes them
    geodesics instead."""
    g = _geometry(obj)
    if linear:
        g = _split_wide(g)
    t = g['type']
    rev = lambda cs: [(c[1], c[0]) for c in cs]
    if t == 'Point':
        return encode_point(g['coordinates'][1], g['coordinates'][0], levels, grid, order, **ann)
    if t == 'MultiPoint':
        return encode_points(rev(g['coordinates']), levels, grid, order, **ann)
    if t == 'LineString':
        return encode_path(rev(g['coordinates']), 'L' if linear else None, levels, grid, order, **ann)
    if t == 'Polygon':
        return encode_polygon([rev(r) for r in g['coordinates']], levels, grid, order, linear=linear, **ann)
    if t == 'MultiPolygon':
        return encode_polygon([[rev(r) for r in p] for p in g['coordinates']], levels, grid, order, linear=linear, **ann)
    if t in ('MultiLineString', 'GeometryCollection'):
        groups = []                                   # (points, is_hole, closed)
        def add(geom):
            tt = geom['type']
            if tt == 'Point':
                groups.append((rev([geom['coordinates']]), False))
            elif tt == 'MultiPoint':
                groups.extend((rev([c]), False) for c in geom['coordinates'])
            elif tt == 'LineString':
                groups.append((rev(geom['coordinates']), False))
            elif tt == 'MultiLineString':
                groups.extend((rev(c), False) for c in geom['coordinates'])
            elif tt == 'Polygon':
                for k, r in enumerate(geom['coordinates']):
                    groups.append((rev(r), k > 0))
            elif tt == 'MultiPolygon':
                for p in geom['coordinates']:
                    for k, r in enumerate(p):
                        groups.append((rev(r), k > 0))
            elif tt == 'GeometryCollection':
                for x in geom['geometries']:
                    add(x)
        add(g)
        coder, stem, per = _coder(grid, levels, order)
        _check_order(grid, order, per)
        _earth_only(grid, ann)
        dec = _decoder(grid, order)
        parts = [(':' if hole else '') + _group(pts, coder, dec) for pts, hole in groups]
        segs = sum(max(0, len(p) - 1) for p, h in groups)
        return stem + 'd=' + '~~~'.join(parts) + annotations_query(lin='*' if linear and segs else None, **ann)
    raise ValueError('unsupported GeoJSON type: ' + str(t))


# ── Shapely (optional) ───────────────────────────────────────────────────
def to_shapely(link, densify_m=None):
    """A link to one Shapely geometry (a GeometryCollection if it holds several)."""
    from shapely.geometry import shape, GeometryCollection
    feats = to_geojson(link, densify_m)['features']
    geoms = [shape(f['geometry']) for f in feats]
    return geoms[0] if len(geoms) == 1 else GeometryCollection(geoms)


def from_shapely(geom, **kw):
    """A Shapely geometry (in longitude/latitude degrees, EPSG:4326) to a link's query."""
    return from_geojson(geom.__geo_interface__, **kw)
