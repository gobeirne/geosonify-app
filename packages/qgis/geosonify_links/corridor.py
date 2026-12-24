"""
Corridors and ellipses: a link's within= (every place within a distance of its
shape) and ell= (an ellipse round its point) as polygons.

The meanings are the app's (js/lib/geosonify-corridor.js, geosonify-ellipse.js).
Both are distances on the WGS84 ellipsoid. A corridor is built by buffering
stretches of the shape, each on an azimuthal equidistant projection centred on
it, and joining the results: within a few tenths of a metre, or a few parts in
10,000 of the distance if that is more.
"""
import math
import re

from qgis.core import QgsCoordinateReferenceSystem, QgsCoordinateTransform, QgsGeometry, QgsPointXY, QgsProject

from . import core as K
from . import gis, grids

R_EARTH = 6371008.8
MAX_WITHIN_M, MAX_AXIS_M = 1e6, 1e7


# ── the parameters ──────────────────────────────────────────────────────
def _metres(text, most):
    m = re.fullmatch(r'(\d+(?:\.\d+)?)\s*(m|km)?', str(text).strip(), re.I | re.A)
    if not m:
        return None
    v = float(m.group(1)) * (1000 if (m.group(2) or '').lower() == 'km' else 1)
    return v if 0 < v <= most else None


def parse_within(value):
    """within= to {'m': metres, 'text': the value as typed}, or None."""
    m = _metres(value or '', MAX_WITHIN_M)
    return {'m': m, 'text': re.sub(r'\s+', '', str(value)).lower()} if m else None


def parse_ellipse(value):
    """ell= to {'a', 'b' (semi-axes, metres, a the larger), 'pa' (its bearing), 'text'}, or None."""
    t = re.sub(r'(\d)\s+(km|m)\b', r'\1\2', str(value or '').strip(), flags=re.I).replace('°', '')
    parts = [p for p in re.split(r'[_\s,×x*]+', t) if p]
    if len(parts) != 3 or not re.fullmatch(r'-?\d+(\.\d+)?(deg)?', parts[2], re.I | re.A):
        return None
    a, b = _metres(parts[0], MAX_AXIS_M), _metres(parts[1], MAX_AXIS_M)
    pa = float(re.sub(r'deg$', '', parts[2], flags=re.I))
    if a is None or b is None:
        return None
    if b > a:
        a, b, pa = b, a, pa + 90
    return {'a': a, 'b': b, 'pa': pa % 180, 'text': '_'.join(p.lower() for p in parts)}


def describe_within(w):
    return 'within ' + grids_size(w['m'])


def describe_ellipse(e):
    return 'an ellipse (semi-axes %s and %s, bearing %g°)' % (grids_size(e['a']), grids_size(e['b']), round(e['pa'], 1))


def grids_size(m):
    return '%g km' % round(m / 1000, 3) if m >= 1000 else '%g m' % round(m, 2)


# ── ellipse ─────────────────────────────────────────────────────────────
def ellipse_ring(centre, e):
    """[(lat, lon)] closed, as the app draws it: the edge at angle t from the
    major axis is a b / sqrt((b cos t)^2 + (a sin t)^2) along the geodesic at pa + t."""
    n = max(96, min(720, round(e['a'] / 50)))
    da, c = K._da(), QgsPointXY(centre[1], centre[0])
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        rho = e['a'] * e['b'] / math.hypot(e['b'] * math.cos(t), e['a'] * math.sin(t))
        p = da.computeSpheroidProject(c, rho, math.radians(e['pa']) + t)
        out.append((p.y(), p.x()))
    out = K._unwrap(out, centre[1])
    return out + [out[0]]


# ── corridor ────────────────────────────────────────────────────────────
def _walk(pts, modes, step):
    """A line's points with its sides followed closely enough to buffer."""
    out = [tuple(pts[0])]
    for i in range(len(pts) - 1):
        a, b, m = tuple(pts[i]), tuple(pts[i + 1]), modes[i] if i < len(modes) else 'G'
        n = max(1, math.ceil(K._approx_m(a, b) / step))
        out += [gis.true_point(a, b, m, k / n) for k in range(1, n)] + [b]
    return out


def _buffer(piece, w, slack):
    """Everything within w metres of a short run of points, in latitude and longitude."""
    la, lo = piece[len(piece) // 2]
    crs = QgsCoordinateReferenceSystem.fromProj(
        '+proj=aeqd +lat_0=%.12f +lon_0=%.12f +datum=WGS84 +units=m +no_defs' % (la, ((lo + 180) % 360) - 180))
    ctx = QgsProject.instance().transformContext()
    fwd, back = QgsCoordinateTransform(K.WGS84, crs, ctx), QgsCoordinateTransform(crs, K.WGS84, ctx)
    xy = [fwd.transform(QgsPointXY(((p[1] + 180) % 360) - 180, p[0])) for p in piece]
    line = QgsGeometry.fromPolylineXY(xy) if len(xy) > 1 and any(p != xy[0] for p in xy) else QgsGeometry.fromPointXY(xy[0])
    corners = min(90, max(8, math.ceil(math.pi / 4 / math.sqrt(2 * slack / w))))
    g = line.buffer(w, corners)
    parts = []
    for poly in (g.asMultiPolygon() if g.isMultipart() else [g.asPolygon()]):
        rings = []
        for r in poly:
            ll = [(q.y(), q.x()) for q in (back.transform(p) for p in r)]
            pts = grids._follow(r, ll, back, slack)
            turn = pts[-1][1] - pts[0][1]
            if abs(turn) > 180:                             # round a pole: closed along it
                pole = 90.0 if pts[0][0] > 0 else -90.0
                pts += [(pole, pts[-1][1]), (pole, pts[0][1]), pts[0]]
            mid = (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2
            k = round((lo - mid) / 360)
            rings.append(K._xy([(a, b + 360 * k) for a, b in pts]))
        parts.append(QgsGeometry.fromPolygonXY(rings))
    return parts


def corridor(lines, areas, w):
    """Every place within w metres of lines [(points, side types)] (areas'
    outlines among them) and of areas (QgsGeometry, their insides), as one
    geometry in EPSG:4326, longitudes continuous."""
    slack = max(0.1, w * 1e-4)
    step = math.sqrt(8 * R_EARTH * slack)
    reach = max(50000.0, w)
    parts = [QgsGeometry(a) for a in areas]
    for pts, modes in lines:
        run = []
        for p in _walk(pts, modes, step):
            run.append(p)
            if len(run) > 1 and K._approx_m(run[0], p) > reach:
                parts += _buffer(run, w, slack)
                run = [p]
        if len(run) > 1 or not parts or len(pts) == 1:
            parts += _buffer(run, w, slack)
    parts = [p if p.isGeosValid() else grids._only_areas(p.makeValid()) for p in parts]
    return QgsGeometry.unaryUnion(parts)


def of_link(info):
    """The corridor of a parsed link that has one (core.parse_link), or None."""
    w, d = info.get('within'), info['decoded']
    if not w or d is None:
        return None
    lines, areas = [], []

    def ring(r):
        lines.append((r, ['L'] * (len(r) - 1)))
        areas.append(QgsGeometry.fromPolygonXY([K._xy(r)]))
    if info.get('cell'):
        ring(K.gs.cells.ring(info['cell']))
    elif info.get('ellipse'):
        ring(ellipse_ring(d['point'], info['ellipse']))
    elif 'point' in d:
        lines.append(([tuple(d['point'])], []))
    elif 'shape' in d:
        ring(K._unwrap([(c[1], c[0]) for c in K.gs.to_geojson(info['q'])['features'][0]['geometry']['coordinates'][0]]))
    else:
        outer = None
        for g in d['groups']:
            pts = K._unwrap(g['pts'], outer[0][0][1] if g['hole'] and outer else None)
            lines.append((pts, g['modes']))
            closed = len(pts) >= 4 and tuple(g['pts'][0]) == tuple(g['pts'][-1])
            if g['hole'] and outer:
                outer.append(gis.densify(pts, g['modes'], 0.5))
            elif closed:
                outer = [gis.densify(pts, g['modes'], 0.5)]
                areas.append(outer)
            else:
                outer = None
        areas = [QgsGeometry.fromPolygonXY([K._xy(r) for r in a]) for a in areas]
    return corridor(lines, areas, w['m'])
