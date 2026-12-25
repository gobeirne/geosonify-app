"""
Grid cells in QGIS: codes to polygons, places to codes, and areas covered with
cells (HEALPix, rHEALPix and Geosonify's Base64 grid). The grids themselves are
geosonify.cells in the bundled package; this module gives them QGIS geometries
and coordinate systems. Used by processing_provider.py, expressions.py and, for
links that share a whole cell (&cell), core.py and gis.py.
"""
import math

from qgis.core import (QgsCoordinateTransform, QgsField, QgsGeometry, QgsPointXY, QgsProject, QgsRectangle, QgsWkbTypes)

from . import compat as C
from . import core as K
from geosonify import cells as G

GRIDS = [('healpix', 'HEALPix (each cell splits into 4)'), ('rhealpix', 'rHEALPix (each cell splits into 9; exactly equal areas)'),
         ('b64', 'Geosonify Base64 (each cell splits into 64; not equal areas)')]
RULES = [('touch', 'Every cell the features reach into'), ('centre', 'Cells whose centre is inside (neighbouring areas never share one)'),
         ('within', 'Only cells wholly inside')]
NAMES = {'healpix': 'HEALPix', 'rhealpix': 'rHEALPix', 'b64': 'Base64', 'a': 'Alphanumeric'}


def grid_title(grid):
    """A grid's name: one of the four, or one of the app's cards ('NATO')."""
    return NAMES.get(grid) or K.gs.cards.names()[grid]


FIELDS = [('gs_code', C.STRING), ('gs_grid', C.STRING), ('gs_level', C.INT), ('gs_width', C.DOUBLE), ('gs_ipix', C.LONGLONG),
          ('geosonify', C.STRING)]
LIMIT = 200000


# ── cells as geometries ─────────────────────────────────────────────────
def _polygon(rings):
    if len(rings) == 1:
        return QgsGeometry.fromPolygonXY([K._xy(rings[0])])
    return QgsGeometry.fromMultiPolygonXY([[K._xy(r)] for r in rings])


def cell_geometry(cell, tol=0.5):
    """The cell in EPSG:4326, in two parts if it crosses 180 degrees."""
    return _polygon(G.polygons(cell, tol))


def cell_ring_geometry(cell, tol=0.5):
    """The cell in EPSG:4326 as one polygon, drawn across 180 degrees, as links open."""
    return QgsGeometry.fromPolygonXY([K._xy(G.ring(cell, tol))])


def fields():
    return [QgsField(n, t) for n, t in FIELDS]


def attributes(cell):
    """The values of FIELDS for a cell."""
    grid, level = cell[0], cell[1]
    n = G.ipix(cell) if level <= 29 else None               # past order 29 it does not fit 64 bits
    return [G.code(cell), grid_title(grid), level, float('%.6g' % G.width_m(grid, level, G.centre(cell)[0])), n,
            K.gs.link(G.query(cell))]


def size(m):
    """A width in words: three figures, in km, m, cm or mm."""
    for unit, u in (('km', 1000.0), ('m', 1.0), ('cm', 0.01), ('mm', 0.001)):
        if m >= u:
            break
    v = m / u
    return ('%d' % round(v, -int(math.floor(math.log10(v))) + 2) if v >= 100 else '%.3g' % v) + ' ' + unit


def describe_cell(cell):
    return 'the %s cell %s (%s %d, about %s wide)' % (grid_title(cell[0]), G.code(cell), G.LEVEL_WORD[cell[0]], cell[1], size(G.width_m(cell[0], cell[1], G.centre(cell)[0])))


def parse(text, grid=None):
    """A code, or a link to one, to its cell on the Earth. A sky link's cell is
    on the sky, whatever its code would name here."""
    q = K.gs.query_of(str(text).strip())
    if '=' in q:
        frame = K.gs.parse_frame(q).get('frame')
        if frame:
            raise ValueError('this is a sky link (frame=%s): its cell is on the sky, not the Earth' % frame)
    return G.parse(text, grid)


def grid_name(text):
    """A grid's name as a person might write it, or None for 'work it out'."""
    t = str(text or '').strip().lower()
    if t in ('', 'auto'):
        return None
    t = {'base64': 'b64', 'hphex': 'healpix', 'alphanumeric': 'a'}.get(t, t)
    if t not in ('healpix', 'hp64', 'rhealpix', 'b64', 'a'):
        raise ValueError("the grid is 'healpix', 'rhealpix', 'b64' or 'alphanumeric'")
    return t


def level_for_width(grid, metres):
    """The level whose cells are nearest this wide, by ratio (as the app's Share
    less precisely chooses)."""
    if not metres > 0:
        raise ValueError('the cell width must be more than 0')
    return min(range(1, G.DRAW_LEVEL[grid] + 1), key=lambda k: abs(math.log(G.width_m(grid, k) / metres)))


def point_code(geom, crs, grid, level):
    """The code of the cell holding a point given in crs."""
    if geom is None or geom.isEmpty() or QgsWkbTypes.geometryType(geom.wkbType()) != C.POINT:
        raise ValueError('geosonify_code needs a point: use centroid($geometry) or point_on_surface($geometry)')
    g = QgsGeometry(geom)
    g.transform(QgsCoordinateTransform(crs, K.WGS84, QgsProject.instance().transformContext()))
    p = g.asMultiPoint()[0] if g.isMultipart() else g.asPoint()
    return G.code(G.cell_at(p.y(), p.x(), grid, level))


# ── geometries to latitude and longitude ────────────────────────────────
def _follow(src, ll, xf, tol):
    """A projected line's or ring's points in latitude and longitude, longitudes
    continuous, with points added where its straight sides bend by more than tol."""
    def to_ll(p):
        q = xf.transform(p)
        return (q.y(), q.x())

    def split(p, q, a, b, depth):
        # A side under a kilometre bends by centimetres at most, except near a pole.
        if depth >= 14 or (depth == 0 and K._approx_m(a, (b[0], K._near(b[1], a[1]))) < 1000 * math.sqrt(tol / 0.5)
                           and abs(a[0]) < 80):
            return []
        bl = K._near(b[1], a[1])

        def off(f):                                        # at three places: an S-bend crosses its chord in the middle
            m = to_ll(QgsPointXY(p.x() + f * (q.x() - p.x()), p.y() + f * (q.y() - p.y())))
            c = (a[0] + f * (b[0] - a[0]), a[1] + f * (bl - a[1]))
            return K._approx_m(m, (c[0], K._near(c[1], m[1])))
        if all(off(f) <= tol for f in (0.5, 0.25, 0.75)):
            return []
        mid = QgsPointXY((p.x() + q.x()) / 2, (p.y() + q.y()) / 2)
        m = to_ll(mid)
        return split(p, mid, a, m, depth + 1) + [m] + split(mid, q, m, b, depth + 1)
    out = [ll[0]]
    for i in range(len(src) - 1):
        out += split(src[i], src[i + 1], ll[i], ll[i + 1], 0)
        out.append(ll[i + 1])
    return K._unwrap(out)


def to_lonlat(geom, crs, tol=0.5):
    """A geometry in EPSG:4326 within [-180, 180], whose straight sides follow
    those of the layer it came from."""
    g = K._plain(geom)
    if g.isNull() or g.isEmpty():
        return None
    xf = QgsCoordinateTransform(crs, K.WGS84, QgsProject.instance().transformContext())
    if crs.isGeographic():
        g.transform(xf)
    else:
        kind = QgsWkbTypes.geometryType(g.wkbType())

        def ll(pts):
            return [(q.y(), q.x()) for q in (xf.transform(p) for p in pts)]
        if kind == C.POINT:
            g.transform(xf)
        elif kind == C.LINE:
            lines = g.asMultiPolyline() if g.isMultipart() else [g.asPolyline()]
            g = QgsGeometry.fromMultiPolylineXY([K._xy(_follow(l, ll(l), xf, tol)) for l in lines if len(l) > 1])
        else:
            polys = []
            for poly in (g.asMultiPolygon() if g.isMultipart() else [g.asPolygon()]):
                rings = []
                for r in poly:
                    if len(r) < 4:
                        continue
                    pts = _follow(r, ll(r), xf, tol)
                    pts = K.close_pole(pts)
                    if rings:                               # a hole beside its outer ring
                        mid = sum(p[1] for p in rings[0]) / len(rings[0])
                        k = round((mid - pts[0][1]) / 360)
                        pts = [(la, lo + 360 * k) for la, lo in pts]
                    rings.append(pts)
                if rings:
                    polys.append([K._xy(r) for r in rings])
            g = QgsGeometry.fromMultiPolygonXY(polys)
    if QgsWkbTypes.geometryType(g.wkbType()) == C.POLYGON and not g.isGeosValid():
        g = _only_areas(g.makeValid())
    return fold(g)


def fold(g):
    """A geometry with longitudes beyond 180 degrees, cut and brought within [-180, 180]."""
    box = g.boundingBox()
    if box.xMinimum() >= -180 and box.xMaximum() <= 180:
        return g
    parts = []
    for k in range(math.floor((box.xMinimum() + 180) / 360), math.floor((box.xMaximum() + 180) / 360) + 1):
        p = g.intersection(QgsGeometry.fromRect(QgsRectangle(-180 + 360 * k, -90, 180 + 360 * k, 90)))
        if not p.isEmpty():
            p.translate(-360 * k, 0)
            parts.append(p)
    return QgsGeometry.unaryUnion(parts)


def _only_areas(g):
    parts = [QgsGeometry(p.clone()) for p in g.constParts() if QgsWkbTypes.geometryType(p.wkbType()) == C.POLYGON]
    return QgsGeometry.collectGeometry(parts) if parts else g


# ── covering ────────────────────────────────────────────────────────────
def cover(geom, grid, level, rule='touch', limit=LIMIT, cancelled=None):
    """The cells of one level covering a geometry from to_lonlat, by the RULES.
    Points take the cell each lies in; lines, every cell they reach."""
    kind = QgsWkbTypes.geometryType(geom.wkbType())
    if kind == C.POINT:
        pts = geom.asMultiPoint() if geom.isMultipart() else [geom.asPoint()]
        cells = sorted({G.cell_at(p.y(), p.x(), grid, level) for p in pts})
        if len(cells) > limit:
            raise G.TooManyCells(limit)
        return cells
    area = kind == C.POLYGON
    if not area:
        rule = 'touch'
    engine = QgsGeometry.createGeometryEngine(geom.constGet())
    engine.prepareGeometry()

    def relate(rings, margin):
        p = _polygon(rings)
        if margin:
            p = p.buffer(margin, 2)
        a = p.constGet()
        if not engine.intersects(a):
            return G.OUT
        return G.ALL if area and engine.contains(a) else G.SOME

    def keep(cell, rings):
        if rule == 'centre':
            la, lo = G.centre(cell)
            g = QgsGeometry.fromPointXY(QgsPointXY(lo, la))  # held: constGet() does not keep its geometry alive
            return engine.intersects(g.constGet())
        g = _polygon(rings)
        a = g.constGet()
        if rule == 'within':
            return engine.contains(a)
        return engine.intersects(a) and not (area and engine.touches(a))
    return G.cover(grid, level, relate, keep, limit, cancelled=cancelled)
