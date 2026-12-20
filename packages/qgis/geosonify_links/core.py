"""
The plugin's work, without any of its buttons: Geosonify links to QGIS layers,
and QGIS features to links. Kept apart from plugin.py so that it can be tested
without the QGIS window.

Opening a link (open_link):
  * its points, lines and areas become memory layers in EPSG:4326 holding the
    link's own vertices. Each feature's 'sides' field says how each side runs
    (G geodesic, R rhumb, L straight in latitude and longitude; rings of an
    area separated by '|'), and the layers draw the sides that way through the
    geosonify_display() expression function, so editing a feature moves real
    vertices, not points added along the way.
  * labels and coloured points (lbl=, sty=p...) become a 'marks' layer, and
    coloured sides (sty=s...) a 'colours' layer, with the field names of the
    app's own GeoJSON export (name, geosonify_index, marker-color; stroke,
    stroke-width, dash, geosonify_sides), styled from those fields.
  * a picture (pic=, picfit=, picop=) becomes a georeferenced raster layer
    (picture.py), and the link's map imagery (basemap=) an XYZ tile layer.
  * circles, rectangles and graticules become areas that remember their own
    form, so an unchanged one is shared again as the same circle.

Making a link (features_to_link / selection_to_link):
  * any geometry, any CRS. Features from layers this plugin opened keep their
    side types; other layers' sides are straight in latitude and longitude
    (lin=*) when the layer is geographic, geodesic when it is projected, or as
    the options say.
  * labels: a 'label', 'name' or 'title' field labels a feature's first vertex.
  * colours: 'stroke', 'stroke-width', 'dash' and 'marker-color' fields, then
    (optionally) the layer's own symbol colours, become sty=. Marks and colour
    layers (from this plugin or the app's GeoJSON export) are matched to the
    link's vertices by position, so they survive a reordering.
  * the picture of a raster layer and the map imagery of an XYZ layer can go
    in too (picture.py, imagery_param).
"""
import math
import os
import re
import sys
from functools import lru_cache
from urllib.parse import quote, unquote

sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'vendor'))

import geosonify as gs                                     # noqa: E402  bundled copy
from geosonify.decode import PALETTE                       # noqa: E402
from geosonify.encode import _coder, _decoder, _payload, _mixed, _prefix, _ranges   # noqa: E402
from geosonify.geo import _rhumb_points                    # noqa: E402

from qgis.core import (QgsCoordinateReferenceSystem, QgsCoordinateTransform, QgsDistanceArea, QgsFeature,  # noqa: E402
                       QgsField, QgsGeometry, QgsPointXY, QgsProject, QgsVectorLayer, QgsWkbTypes,
                       QgsSettings, QgsRasterLayer, QgsGeometryCollection)
from qgis.PyQt.QtCore import QVariant                      # noqa: E402

VERSION = '0.2.0'
WGS84 = QgsCoordinateReferenceSystem('EPSG:4326')
SHAPE_COLOUR = '#800080'          # the app's shape colour (CSS purple)
SIDE_WIDTH_PX = 4                 # the app's width for a coloured side with no w
MATCH_M = 3.0                     # marks and colour runs bind to vertices within this
ROLE = 'geosonify/role'           # custom property on layers this plugin made
PX_MM = 25.4 / 96                 # CSS pixel in millimetres
SECRET = re.compile(r'[?&](token|apikey|api_key|key|access_token|signature)=', re.I)   # as the app

IMAGERY = {                       # the app's named imagery (js/features/map-manager.js)
    'osm': ('OpenStreetMap', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap contributors', 19),
    'aerial': ('Esri World Imagery', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
               'Imagery © Esri, Maxar, Earthstar Geographics', 19),
    'topo': ('Esri World Topographic Map', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
             '© Esri — World Topographic Map', 19),
}


# ── options ─────────────────────────────────────────────────────────────
DEFAULTS = {'levels': 8, 'sides': 'auto', 'colours': True, 'imagery': True, 'display': False,
            'private': False, 'open_picture': True, 'open_imagery': True, 'privacy': 'none', 'ask': True}
PRIVACY = ('none', 'passphrase', 'obfuscated', 'passphrase+obfuscated', 'encrypted')
LONG_WARN = 2000                  # some chat and mail apps cut links longer than this
FRAGMENT_AUTO_CHARS = 8000        # as the app: longer links go in #? form (servers refuse long queries)


def options():
    """The plugin's options (QgsSettings, under geosonify_links/)."""
    s = QgsSettings()
    out = {}
    for k, v in DEFAULTS.items():
        x = s.value('geosonify_links/' + k, v)
        if isinstance(v, bool):
            x = x if isinstance(x, bool) else str(x).lower() in ('true', '1', 'yes')
        elif isinstance(v, int):
            try:
                x = int(x)
            except (TypeError, ValueError):
                x = v
        out[k] = x
    return out


def set_options(**kw):
    s = QgsSettings()
    for k, v in kw.items():
        if k in DEFAULTS:
            s.setValue('geosonify_links/' + k, v)


# ── sides as they run ───────────────────────────────────────────────────
_DA = None


def _da():
    global _DA
    if _DA is None:
        _DA = QgsDistanceArea()
        _DA.setSourceCrs(WGS84, QgsProject.instance().transformContext())
        _DA.setEllipsoid('EPSG:7030')
    return _DA


def _near(lon, ref):
    while lon - ref > 180:
        lon -= 360
    while lon - ref < -180:
        lon += 360
    return lon


def _geodesic(a, b):
    """Points along the geodesic a -> b (QGIS's GeographicLib), without the ends; (lat, lon)."""
    da = _da()
    length = da.measureLine(QgsPointXY(a[1], a[0]), QgsPointXY(b[1], b[0]))
    if not length or length < 2000:
        return []
    parts = da.geodesicLine(QgsPointXY(a[1], a[0]), QgsPointXY(b[1], b[0]), max(2000.0, length / 256), False)
    pts = [p for part in parts for p in part][1:-1]
    out, ref = [], a[1]
    for p in pts:
        lon = _near(p.x(), ref); ref = lon
        out.append((p.y(), lon))
    return out


def follow(pts, modes):
    """A ring or line's vertices [(lat, lon)] with points added along its
    geodesic (G) and rhumb (R) sides, so straight lines between them follow
    the sides as they run. Longitudes stay continuous."""
    if len(pts) < 2:
        return list(pts)
    out = [pts[0]]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        m = modes[i] if i < len(modes) else 'G'
        if m == 'G':
            out += _geodesic(a, b)
        elif m == 'R':
            out += [(p[0], _near(p[1], a[1])) for p in _rhumb_points(a, b, max(2000.0, _approx_m(a, b) / 256))]
        out.append(b)
    return out


def _approx_m(a, b):
    return math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * math.cos(math.radians((a[0] + b[0]) / 2)))


def _unwrap(pts, ref=None):
    """Longitudes made continuous along the ring or line (so a shape across
    180 degrees is drawn across it, not round the world)."""
    out = []
    prev = ref
    for la, lo in pts:
        lo = float(lo) if prev is None else _near(float(lo), prev)
        out.append((float(la), lo)); prev = lo
    return out


def split_sides(sides, rings):
    """The 'sides' field ('GGR' or 'GGGG|LLL' for rings) to one list per ring."""
    parts = (sides or '').split('|')
    return [list(parts[k]) if k < len(parts) else [] for k in range(rings)]


@lru_cache(maxsize=2048)
def _display_wkb(wkb, sides):
    g = QgsGeometry()
    g.fromWkb(wkb)
    if g.isEmpty() or not re.search('[GR]', sides or ''):
        return None
    t = QgsWkbTypes.geometryType(g.wkbType())
    if t == QgsWkbTypes.LineGeometry and not g.isMultipart():
        pts = [(p.y(), p.x()) for p in g.asPolyline()]
        return QgsGeometry.fromPolylineXY(_xy(follow(pts, split_sides(sides, 1)[0]))).asWkb()
    if t == QgsWkbTypes.PolygonGeometry and not g.isMultipart():
        rings = g.asPolygon()
        modes = split_sides(sides, len(rings))
        return QgsGeometry.fromPolygonXY([_xy(follow([(p.y(), p.x()) for p in r], modes[k]))
                                          for k, r in enumerate(rings)]).asWkb()
    return None


def display_geometry(geom, sides):
    """geom (EPSG:4326, the link's vertices) drawn with its sides as they run."""
    if geom is None or geom.isEmpty():
        return geom
    try:
        wkb = _display_wkb(bytes(geom.asWkb()), str(sides or ''))
    except Exception:
        return geom
    if wkb is None:
        return geom
    out = QgsGeometry(); out.fromWkb(wkb)
    return out


def _xy(pts):
    return [QgsPointXY(p[1], p[0]) for p in pts]


# ── styles ──────────────────────────────────────────────────────────────
def hex_colour(c):
    c = str(c or '').strip().lower().lstrip('#')
    c = PALETTE.get(c, c)
    if re.fullmatch(r'[0-9a-f]{6}', c):
        return c
    if re.fullmatch(r'[0-9a-f]{3}', c):
        return ''.join(x * 2 for x in c)
    try:
        from qgis.PyQt.QtGui import QColor
        q = QColor(str(c))
        if q.isValid():
            return q.name()[1:].lower()
    except Exception:
        pass
    return None


def _short(col):
    """The palette letter for a palette colour, else the six hex digits."""
    for k, v in PALETTE.items():
        if v == col:
            return k
    return col


def _style_key(st):
    return (st['colour'], st.get('width'), bool(st.get('dash')))


def _merge_ranges(per, sides_ok):
    """{index: style} to sty= entries: consecutive indices of one style become
    one range; an index that is no side (between groups) does not break it."""
    out, cur = [], None
    for i in sorted(per):
        st = per[i]
        if cur and _style_key(cur['st']) == _style_key(st) and \
                all((j not in sides_ok) or (j in per and _style_key(per[j]) == _style_key(st)) for j in range(cur['to'] + 1, i)):
            if i - cur['from'] < 5000:
                cur['to'] = i; continue
        cur = {'from': i, 'to': i, 'st': st}
        out.append(cur)
    return out


def _width_px(w):
    if w is None:
        return None
    try:
        w = float(w)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(w) or w <= 0:
        return None
    return min(12.0, max(0.5, round(w * 2) / 2))


def _truthy(v):
    if v is None or (hasattr(v, 'isNull') and v.isNull()):
        return False
    if isinstance(v, str):
        return v.strip().lower() in ('1', 'true', 'yes', 'dash', 'dashed')
    return bool(v)


def _val(f, name):
    try:
        i = f.fieldNameIndex(name)
    except Exception:
        return None
    if i < 0:
        return None
    v = f.attributes()[i]
    if v is None or (hasattr(v, 'isNull') and v.isNull()) or v == '':
        return None
    return v


# ── link -> layers ──────────────────────────────────────────────────────
class NeedsPassphrase(ValueError):
    """The link is encrypted ('encrypted') or asks for its grid passphrase
    ('passphrase'), and none was given."""
    def __init__(self, kind):
        self.kind = kind
        super().__init__('this link is encrypted: it opens only with its passphrase' if kind == 'encrypted'
                         else 'this link was made with a grid passphrase: without it, it opens somewhere else')


def parse_link(link, passphrase=None):
    """What a link holds, for open_link: {'q' (the plain query: an encrypted
    link's decrypted one), 'decoded' or None, 'labels', 'styles', 'params',
    'privacy'}. passphrase opens an encrypted link, or keys the codes of a link
    made with a grid passphrase (a wrong one gives a wrong place: it cannot be
    detected). Raises NeedsPassphrase, or ValueError in words a person can act on."""
    q = gs.query_of(str(link).strip())
    need = gs.private.needs_passphrase(q)
    if need and not passphrase:
        raise NeedsPassphrase(need)
    core_name = ''
    for part in q.split('&'):
        k = part.partition('=')[0]
        if re.match(r'^(b64|hphex|hp64)[odrcj]*$', k):
            core_name = k; break
    obf = bool(re.match(r'^b64[drc]*o', core_name)) or (core_name.startswith('b64') and 'o' in core_name[3:])
    privacy = []
    try:
        if need or obf or passphrase:
            d = gs.private.decode_link(q, passphrase=passphrase)
            q = d.pop('query'); privacy = d.pop('privacy')
        else:
            d = gs.decode_link(q)
    except ValueError as e:
        msg = str(e)
        params = _params(q)
        if 'not a core parameter' in msg:
            if params.get('pic') and params.get('picfit'):
                d = None
            else:
                raise ValueError('this link holds no place or shape this plugin can read: it may use one of the app\'s '
                                 'cards (words, music, emoji) instead. Open it in the browser')
        elif 'wrong passphrase' in msg:
            raise ValueError('wrong passphrase (or the link is damaged)')
        elif 'only Base64' in msg or 'obfuscated' in msg:
            raise ValueError('this link\'s codes are HEALPix ones hidden with a passphrase or obfuscation, which only '
                             'the app reads. Open it in the browser')
        elif 'frame' in msg:
            raise ValueError(msg)
        else:
            raise ValueError('this does not read as a Geosonify link (%s)' % msg)
    params = _params(q)
    if d is not None and d.get('frame'):
        raise ValueError('this is a sky link (frame=%s): its coordinates are on the sky, not the Earth. '
                         'Open it in the browser' % d['frame'])
    if d is None and params.get('frame') not in (None, 'earth'):
        raise ValueError('this is a sky picture: open it in the browser')
    ann = gs.parse_annotations(q)
    return {'q': q, 'decoded': d, 'labels': {int(k): v for k, v in ann['labels'].items()},
            'styles': ann['styles'], 'params': params, 'privacy': privacy}


def _params(q):
    out = {}
    for kv in q.split('&'):
        if not kv:
            continue
        k, _, v = kv.partition('=')
        try:
            v = unquote(v)
        except Exception:
            pass
        out.setdefault(k, v)
    return out


def _new_layer(kind, title, fields, role):
    lyr = QgsVectorLayer('%s?crs=EPSG:4326' % kind, title, 'memory')
    lyr.dataProvider().addAttributes([QgsField(n, t) for n, t in fields])
    lyr.updateFields()
    lyr.setCustomProperty(ROLE, role)
    return lyr


BASE_FIELDS = [('part', QVariant.Int), ('sides', QVariant.String), ('first_vertex', QVariant.Int),
               ('shape', QVariant.String), ('geosonify_link', QVariant.String)]


def link_layers(info, title='Geosonify'):
    """The vector layers of a parsed link: a dict with 'areas', 'lines',
    'points', 'marks', 'colours' (each a layer or None), and 'vertices'."""
    d, q = info['decoded'], info['q']
    out = {'areas': None, 'lines': None, 'points': None, 'marks': None, 'colours': None, 'vertices': []}
    if d is None:
        return out
    L = {k: _new_layer(kind, '%s %s' % (title, k), BASE_FIELDS, k)
         for k, kind in (('areas', 'Polygon'), ('lines', 'LineString'), ('points', 'Point'))}

    def add(kind, geom, part, sides, first, shape=''):
        f = QgsFeature(L[kind].fields()); f.setGeometry(geom)
        f.setAttributes([part, sides, first, shape, q]); L[kind].dataProvider().addFeature(f)

    vertices, side_of = [], {}                         # side index -> (vertex a, vertex b, mode)
    if 'point' in d:
        vertices = [tuple(d['point'])]
        add('points', QgsGeometry.fromPointXY(_xy(vertices)[0]), 0, '', 0)
    elif 'shape' in d:
        fc = gs.to_geojson(q)
        ring = [(c[1], c[0]) for c in fc['features'][0]['geometry']['coordinates'][0]]
        core = q.split('&')[0] if '=' in q.split('&')[0] else q
        for part in q.split('&'):
            k = part.partition('=')[0]
            if re.match(r'^(b64[odrc]*|hphex[odrcj]*|hp64[odrcj]*)$', k):
                core = part; break
        add('areas', QgsGeometry.fromPolygonXY([_xy(_unwrap(ring))]), 0, 'L' * (len(ring) - 1), 0, core)
        vertices = [tuple(d['centre'])]
    else:
        idx, part, poly = 0, 0, None
        polys = []
        for g in d['groups']:
            pts, modes = g['pts'], list(g['modes'][:max(0, len(g['pts']) - 1)])
            n = len(pts)
            if g['hole'] and poly is not None:
                ring = _unwrap(pts, poly['rings'][0][0][1])
                poly['rings'].append(ring); poly['sides'].append(''.join(modes))
            elif n == 1:
                poly = None
                add('points', QgsGeometry.fromPointXY(_xy(pts)[0]), part, '', idx)
            elif n >= 4 and tuple(pts[0]) == tuple(pts[-1]):
                poly = {'rings': [_unwrap(pts)], 'sides': [''.join(modes)], 'part': part, 'first': idx}
                polys.append(poly)
            else:
                poly = None
                add('lines', QgsGeometry.fromPolylineXY(_xy(_unwrap(pts))), part, ''.join(modes), idx)
            u = _unwrap(pts) if n > 1 else [tuple(pts[0])]
            for i in range(n - 1):
                side_of[idx + i] = (u[i], u[i + 1], modes[i] if i < len(modes) else 'G')
            vertices += u; idx += n; part += 1
        for p in polys:
            add('areas', QgsGeometry.fromPolygonXY([_xy(r) for r in p['rings']]), p['part'], '|'.join(p['sides']), p['first'])
    out['vertices'] = vertices

    # Marks: labelled or coloured points (the app's GeoJSON export fields).
    pstyle = {}
    for st in info['styles']:
        if st['on'] == 'points':
            for i in range(st['from'], st['to'] + 1):
                pstyle[i] = st
    idxs = sorted(i for i in set(info['labels']) | set(pstyle) if i < len(vertices))
    if idxs:
        m = _new_layer('Point', '%s marks' % title, [('name', QVariant.String), ('geosonify_index', QVariant.Int),
                                                      ('marker-color', QVariant.String), ('marker-size', QVariant.Double),
                                                      ('dash', QVariant.Bool)], 'marks')
        for i in idxs:
            st = pstyle.get(i)
            f = QgsFeature(m.fields()); f.setGeometry(QgsGeometry.fromPointXY(_xy([vertices[i]])[0]))
            f.setAttributes([info['labels'].get(i), i, ('#' + st['colour']) if st else None,
                             st.get('width') if st else None, bool(st and st.get('dash'))])
            m.dataProvider().addFeature(f)
        out['marks'] = m

    # Colours: runs of sides in one style, each with its own vertices.
    sstyle = {}
    for st in info['styles']:
        if st['on'] == 'sides':
            for i in range(st['from'], st['to'] + 1):
                if i in side_of:
                    sstyle[i] = st
    if sstyle:
        c = _new_layer('LineString', '%s colours' % title, [('geosonify_sides', QVariant.String), ('stroke', QVariant.String),
                                                            ('stroke-width', QVariant.Double), ('dash', QVariant.Bool),
                                                            ('sides', QVariant.String)], 'colours')
        run = None

        def flush(r):
            if not r:
                return
            f = QgsFeature(c.fields()); f.setGeometry(QgsGeometry.fromPolylineXY(_xy(r['pts'])))
            st = r['st']
            f.setAttributes(['%d-%d' % (r['a'], r['b']) if r['b'] != r['a'] else str(r['a']), '#' + st['colour'],
                             st.get('width'), bool(st.get('dash')), ''.join(r['modes'])])
            c.dataProvider().addFeature(f)
        for i in sorted(sstyle):
            a, b, mode = side_of[i]
            st = sstyle[i]
            if run and run['b'] == i - 1 and _style_key(run['st']) == _style_key(st):
                run['pts'].append(b); run['b'] = i; run['modes'].append(mode)
            else:
                flush(run)
                run = {'a': i, 'b': i, 'st': st, 'pts': [a, b], 'modes': [mode]}
        flush(run)
        out['colours'] = c

    for k in ('areas', 'lines', 'points'):
        out[k] = L[k] if L[k].featureCount() else None
    for k in ('areas', 'lines', 'points', 'marks', 'colours'):
        if out[k] is not None:
            out[k].updateExtents()
            style_layer(out[k], k)
    return out


def style_layer(lyr, role):
    """Symbols as the app draws them; sides through geosonify_display()."""
    try:
        from qgis.core import (QgsLineSymbol, QgsFillSymbol, QgsMarkerSymbol, QgsSingleSymbolRenderer,
                               QgsGeometryGeneratorSymbolLayer, QgsSymbolLayer, QgsProperty,
                               QgsPalLayerSettings, QgsVectorLayerSimpleLabeling, QgsTextFormat, QgsTextBufferSettings)
        from qgis.PyQt.QtGui import QColor
    except Exception:
        return
    gen_expr = 'geosonify_display($geometry, "sides")'
    if role in ('lines', 'colours', 'areas'):
        if role == 'areas':
            sub = QgsFillSymbol.createSimple({'color': '128,0,128,77', 'outline_color': '128,0,128,255',
                                              'outline_width': str(2 * PX_MM), 'outline_width_unit': 'MM'})
            gen = QgsGeometryGeneratorSymbolLayer.create({'geometryModifier': gen_expr, 'SymbolType': 'Fill'})
            sym = QgsFillSymbol()
        else:
            if role == 'lines':
                sub = QgsLineSymbol.createSimple({'line_color': '128,0,128,255', 'line_width': str(3 * PX_MM),
                                                  'line_width_unit': 'MM', 'capstyle': 'round', 'joinstyle': 'round'})
            else:
                sub = QgsLineSymbol.createSimple({'line_color': '217,70,239,242', 'line_width': str(SIDE_WIDTH_PX * PX_MM),
                                                  'line_width_unit': 'MM', 'capstyle': 'round', 'joinstyle': 'round'})
                sl = sub.symbolLayer(0)
                sl.setDataDefinedProperty(QgsSymbolLayer.PropertyStrokeColor,
                                          QgsProperty.fromExpression('coalesce("stroke", \'#d946ef\')'))
                sl.setDataDefinedProperty(QgsSymbolLayer.PropertyStrokeWidth,
                                          QgsProperty.fromExpression('coalesce("stroke-width", %d) * %.6f' % (SIDE_WIDTH_PX, PX_MM)))
                sl.setDataDefinedProperty(QgsSymbolLayer.PropertyStrokeStyle,
                                          QgsProperty.fromExpression('if("dash", \'dash\', \'solid\')'))
            gen = QgsGeometryGeneratorSymbolLayer.create({'geometryModifier': gen_expr, 'SymbolType': 'Line'})
            sym = QgsLineSymbol()
        gen.setSubSymbol(sub)
        sym.changeSymbolLayer(0, gen)
        lyr.setRenderer(QgsSingleSymbolRenderer(sym))
    elif role == 'points':
        lyr.setRenderer(QgsSingleSymbolRenderer(QgsMarkerSymbol.createSimple(
            {'name': 'circle', 'color': '128,0,128,255', 'outline_color': '255,255,255,255', 'size': '3.2',
             'outline_width': '0.4'})))
    elif role == 'marks':
        sym = QgsMarkerSymbol.createSimple({'name': 'circle', 'color': '255,255,255,242', 'outline_color': '31,41,55,255',
                                            'size': str(6 * PX_MM), 'outline_width': str(1.5 * PX_MM)})
        sl = sym.symbolLayer(0)
        sl.setDataDefinedProperty(QgsSymbolLayer.PropertyFillColor,
                                  QgsProperty.fromExpression('coalesce("marker-color", \'#ffffff\')'))
        sl.setDataDefinedProperty(QgsSymbolLayer.PropertyStrokeColor,
                                  QgsProperty.fromExpression('coalesce("marker-color", \'#1f2937\')'))
        sl.setDataDefinedProperty(QgsSymbolLayer.PropertySize, QgsProperty.fromExpression(
            'if("marker-color" is null, 6, 2 * max(4, coalesce("marker-size", 2) + 3)) * %.6f' % PX_MM))
        lyr.setRenderer(QgsSingleSymbolRenderer(sym))
        pal = QgsPalLayerSettings(); pal.fieldName = 'name'; pal.enabled = True
        try:
            pal.placement = QgsPalLayerSettings.OrderedPositionsAroundPoint
        except Exception:
            pass
        fmt = QgsTextFormat(); fmt.setSize(10); fmt.setColor(QColor('#111827'))
        buf = QgsTextBufferSettings(); buf.setEnabled(True); buf.setSize(1.0); buf.setColor(QColor('white'))
        fmt.setBuffer(buf); pal.setFormat(fmt)
        lyr.setLabeling(QgsVectorLayerSimpleLabeling(pal)); lyr.setLabelsEnabled(True)


def link_to_layers(link, name=None):
    """A link to its vector layers (areas, lines, points, marks, colours: those
    with features), for callers that want only the vector part."""
    lay = link_layers(parse_link(link), name or 'Geosonify')
    return [lay[k] for k in ('areas', 'lines', 'points', 'colours', 'marks') if lay[k] is not None]


def title_for(info):
    d = info['decoded']
    first = info['labels'].get(0) or (sorted(info['labels'].items())[0][1] if info['labels'] else None)
    if first:
        return 'Geosonify: ' + first
    if d is None:
        return 'Geosonify picture'
    if 'point' in d:
        return 'Geosonify place'
    if 'shape' in d:
        return 'Geosonify ' + d['shape']['type']
    kinds = set()
    for g in d['groups']:
        if g['hole']:
            continue
        n = len(g['pts'])
        kinds.add('points' if n == 1 else ('area' if n >= 4 and tuple(g['pts'][0]) == tuple(g['pts'][-1]) else 'path'))
    return 'Geosonify ' + ('shapes' if len(kinds) > 1 else (kinds.pop() if kinds else 'link'))


# ── map imagery (basemap=) ──────────────────────────────────────────────
def imagery_layer(value):
    """The link's basemap= value to an XYZ tile layer, or (None, note)."""
    v = (value or '').strip()
    if not v or v.lower() == 'osm':
        return None, None
    m = re.match(r'^aerial@(\d{4}-\d{2}-\d{2})$', v, re.I)
    if m:
        v = 'aerial'
        note = 'the link asks for Esri aerial imagery of %s; QGIS shows the current imagery' % m.group(1)
    else:
        note = None
    if v.lower() in IMAGERY:
        name, url, attrib, zmax = IMAGERY[v.lower()]
    else:
        url = v
        if not re.match(r'^https://', url, re.I):
            return None, 'the link\'s map imagery is not a web address QGIS can use'
        if not (re.search(r'\{z\}', url) and re.search(r'\{x\}', url) and re.search(r'\{-?y\}', url)):
            return None, 'the link\'s map imagery (%s) is a service QGIS adds differently; open the link in the browser to see it' % _host(url)
        url = url.replace('{s}', 'a').replace('{r}', '')
        name, attrib, zmax = 'Imagery from ' + _host(url), '', 22
    src = 'type=xyz&url=%s&zmax=%d&zmin=0' % (quote(url, safe=''), zmax)
    lyr = QgsRasterLayer(src, name, 'wms')
    lyr.setCustomProperty(ROLE, 'imagery')
    lyr.setCustomProperty('geosonify/imagery', v)
    try:
        if attrib:
            lyr.setAttribution(attrib)
    except Exception:
        pass
    return lyr, note


def _host(url):
    m = re.match(r'^[a-z]+://([^/?#]+)', url or '', re.I)
    return m.group(1) if m else url


def xyz_url(layer):
    """The tile URL template of an XYZ layer, or None."""
    try:
        if layer.providerType() != 'wms':
            return None
        src = layer.source()
    except Exception:
        return None
    if 'type=xyz' not in src:
        return None
    for part in src.split('&'):
        if part.startswith('url='):
            return unquote(part[4:])
    return None


def imagery_param(project=None, canvas_layers=None):
    """basemap= for the lowest visible XYZ layer: ('&basemap=…' or '', note)."""
    layers = canvas_layers
    if layers is None:
        project = project or QgsProject.instance()
        root = project.layerTreeRoot()
        layers = [n.layer() for n in root.findLayers() if n.isVisible() and n.layer() is not None]
    urls = [u for u in (xyz_url(l) for l in layers) if u]
    if not urls:
        return '', None
    url = urls[-1]                                       # the bottom one: the base map
    norm = url.replace('{s}.', '')
    for k, (name, u, attrib, z) in IMAGERY.items():
        if norm == u or url == u:
            return ('' if k == 'osm' else '&basemap=' + k), None
    if SECRET.search(url):
        return '', 'the map imagery was left out of the link: its address holds a key (%s)' % _host(url)
    if not url.lower().startswith('https://'):
        return '', 'the map imagery was left out: the app takes only https:// imagery'
    return '&basemap=' + quote(url, safe=''), None


# ── features -> link ────────────────────────────────────────────────────
def _groups_of_geometry(g, modes_for):
    """A WGS84 geometry to groups [{pts, modes, hole}] (modes_for(k, nseg) gives
    a ring's or line's modes)."""
    out = []
    t = QgsWkbTypes.geometryType(g.wkbType())
    multi = g.isMultipart()
    if t == QgsWkbTypes.PointGeometry:
        pts = g.asMultiPoint() if multi else [g.asPoint()]
        for p in pts:
            out.append({'pts': [(p.y(), p.x())], 'modes': [], 'hole': False})
    elif t == QgsWkbTypes.LineGeometry:
        lines = g.asMultiPolyline() if multi else [g.asPolyline()]
        k = 0
        for line in lines:
            pts = [(p.y(), p.x()) for p in line]
            if len(pts) >= 2:
                out.append({'pts': pts, 'modes': modes_for(k, len(pts) - 1), 'hole': False})
            k += 1
    elif t == QgsWkbTypes.PolygonGeometry:
        polys = g.asMultiPolygon() if multi else [g.asPolygon()]
        k = 0
        for poly in polys:
            for r, ring in enumerate(poly):
                pts = [(p.y(), p.x()) for p in ring]
                if len(pts) >= 4:
                    out.append({'pts': pts, 'modes': modes_for(k, len(pts) - 1), 'hole': r > 0})
                k += 1
    return out


def _plain(g):
    g = QgsGeometry(g)
    if QgsWkbTypes.hasZ(g.wkbType()) or QgsWkbTypes.hasM(g.wkbType()):
        a = g.constGet().clone(); a.dropZValue(); a.dropMValue(); g = QgsGeometry(a)
    if QgsWkbTypes.isCurvedType(g.wkbType()):
        g = QgsGeometry(g.constGet().segmentize())
    return g


def encode_groups(groups, levels=8, labels=None, styles=None, notes=None):
    """Groups [{pts [(lat, lon)], modes ['G'|'R'|'L' per side], hole}] to a
    link's query, in the app's forms (core profile §3): the r flag when every
    non-straight side is rhumb, R before rhumb deltas when they are mixed,
    lin= for straight sides. A group that cannot be written exactly with its
    side types (core profile §6) is written geodesic, with a note."""
    if not groups:
        raise ValueError('nothing to share')
    if len(groups) == 1 and len(groups[0]['pts']) == 1:
        la, lo = groups[0]['pts'][0]
        return gs.encode_point(la, lo, levels, labels=labels or None, styles=styles or None)
    coder, stem, per = _coder('b64', levels, None)
    dec = _decoder('b64', None)
    allmodes, base = [], 0
    for g in groups:
        n = len(g['pts'])
        m = list(g['modes'] or [])[:max(0, n - 1)]
        m += ['G'] * (max(0, n - 1) - len(m))
        g['modes'] = [x if x in 'GRL' else 'G' for x in m]
        allmodes += [(base + i, x) for i, x in enumerate(g['modes'])]
        base += n
    lin = [i for i, m in allmodes if m == 'L']
    rest = [m for i, m in allmodes if m != 'L']
    flag = 'r' if rest and all(m == 'R' for m in rest) and not lin else ''
    parts = []
    for gi, g in enumerate(groups):
        codes = [coder(la, lo) for la, lo in g['pts']]
        if len(codes) == 1:
            body = codes[0]
        else:
            modes = ['G' if m == 'L' else m for m in g['modes']]
            body = None
            if flag or 'R' not in modes:
                body = codes[0] + '~' + _payload(codes, None, dec)
            else:
                try:
                    if all(m == 'R' for m in modes):
                        first = codes[0]
                        infos = []
                        for c in codes[1:]:
                            k = _prefix(first, c)
                            infos.append((c[k:] if k < len(c) else c, c))
                        body = codes[0] + '~' + _mixed(first, infos, modes, codes, dec)
                    else:
                        body = codes[0] + '~' + _payload(codes, modes, dec)
                except ValueError:
                    body = codes[0] + '~' + _payload(codes, None, dec)
                    if notes is not None:
                        notes.append('one line or ring could not keep its rhumb sides exactly (core profile §6), '
                                     'so it was written with geodesic sides')
        parts.append((':' if g['hole'] else '') + body)
    linq = None
    if lin:
        linq = '*' if len(lin) == len(allmodes) else _ranges(lin)
    return stem + 'd' + flag + '=' + '~~~'.join(parts) + gs.annotations_query(labels=labels or None, styles=styles or None, lin=linq)


def _is_annotation(f):
    return _val(f, 'geosonify_sides') is not None or _val(f, 'geosonify_index') is not None


def _symbol_style(layer, feature, ctx):
    """Colour, width (px) and dash of the symbol the layer draws feature with."""
    try:
        from qgis.PyQt.QtCore import Qt
        r = layer.renderer()
        sym = r.symbolForFeature(feature, ctx) if r else None
        if sym is None:
            return None
        sl = sym.symbolLayer(0) if sym.symbolLayerCount() else None
        while sl is not None and sl.layerType() == 'GeometryGenerator' and sl.subSymbol() is not None:
            sym = sl.subSymbol(); sl = sym.symbolLayer(0) if sym.symbolLayerCount() else None
        if sl is None:
            return None
        t = sym.type()
        from qgis.core import QgsSymbol, QgsUnitTypes
        if t == QgsSymbol.Fill:
            pen = sl.strokeStyle() if hasattr(sl, 'strokeStyle') else Qt.SolidLine
            col = sl.strokeColor() if hasattr(sl, 'strokeColor') and pen != Qt.NoPen else sym.color()
            w, unit = (sl.strokeWidth(), sl.strokeWidthUnit()) if hasattr(sl, 'strokeWidth') else (None, None)
            dash = pen not in (Qt.SolidLine, Qt.NoPen)
        elif t == QgsSymbol.Line:
            col = sl.color() if hasattr(sl, 'color') else sym.color()
            w, unit = (sym.width(), sym.outputUnit())
            dash = hasattr(sl, 'penStyle') and sl.penStyle() not in (Qt.SolidLine, Qt.NoPen)
        else:
            col = sym.color(); w, unit = None, None; dash = False
        px = None
        if w is not None:
            if unit == QgsUnitTypes.RenderMillimeters:
                px = w / PX_MM
            elif unit == QgsUnitTypes.RenderPixels:
                px = w
            elif unit == QgsUnitTypes.RenderPoints:
                px = w * 96 / 72
        return {'colour': col.name()[1:].lower(), 'width': _width_px(px), 'dash': dash}
    except Exception:
        return None


def collect(selection, sides='auto', colours=True, notes=None, extra_annotations=()):
    """selection: [(layer, [features])]. Returns (groups, labels, styles,
    summary). Annotation features (marks, colour runs) bind to the vertices by
    position; extra_annotations adds more [(layer, features)] of them."""
    notes = notes if notes is not None else []
    geoms, ann = [], []                                 # geoms: (layer, feature, groups, style)
    shape_core = None
    for layer, feats in selection:
        crs = layer.crs()
        xf = QgsCoordinateTransform(crs, WGS84, QgsProject.instance().transformContext())
        geographic = crs.isGeographic()
        ours = layer.customProperty(ROLE) in ('areas', 'lines', 'points')
        ctx = None
        if colours and not ours and layer.renderer() is not None:
            from qgis.core import QgsRenderContext, QgsExpressionContext, QgsExpressionContextUtils
            ctx = QgsRenderContext()
            ec = QgsExpressionContext(); ec.appendScopes(QgsExpressionContextUtils.globalProjectLayerScopes(layer))
            ctx.setExpressionContext(ec)
            try:
                layer.renderer().startRender(ctx, layer.fields())
            except Exception:
                ctx = None
        for f in feats:
            if _is_annotation(f):
                ann.append((layer, f)); continue
            g = f.geometry()
            if g is None or g.isEmpty():
                continue
            g = _plain(g)
            g.transform(xf)
            stored = _val(f, 'sides')

            def modes_for(k, nseg, stored=stored, ours=ours, geographic=geographic):
                if stored is not None:
                    parts = str(stored).split('|')
                    if k < len(parts) and len(parts[k]) == nseg and re.fullmatch('[GRL]*', parts[k]):
                        return list(parts[k])
                    if ours and k < len(parts) and parts[k]:
                        common = max('GRL', key=parts[k].count)
                        return [common] * nseg
                if sides == 'linear' or (sides == 'auto' and geographic and not ours):
                    return ['L'] * nseg
                return ['G'] * nseg
            groups = _groups_of_geometry(g, modes_for)
            if not groups:
                continue
            if not ours and _val(f, 'geosonify_link') is not None and _val(f, 'shape') is None:
                groups = _link_groups_if_unchanged(str(_val(f, 'geosonify_link')), groups) or groups
            if _val(f, 'shape') and _val(f, 'geosonify_link'):
                shape_core = (f, _val(f, 'shape'), groups)
            st = None
            col = _val(f, 'stroke') or _val(f, 'marker-color')
            if col and hex_colour(col):
                st = {'colour': hex_colour(col), 'width': _width_px(_val(f, 'stroke-width') or _val(f, 'marker-size')),
                      'dash': _truthy(_val(f, 'dash'))}
            elif ctx is not None and _val(f, 'geosonify_link') is None:
                st = _symbol_style(layer, f, ctx)
                if st and st['colour'] == SHAPE_COLOUR[1:]:
                    st = None
            label = None
            for n in ('label', 'name', 'Name', 'NAME', 'title', 'Title'):
                v = _val(f, n)
                if v is not None and not ours and _val(f, 'geosonify_link') is None:
                    label = str(v); break
            geoms.append((layer, f, groups, st, label))
        if ctx is not None:
            try:
                layer.renderer().stopRender(ctx)
            except Exception:
                pass
    for layer, feats in extra_annotations:
        for f in feats:
            if _is_annotation(f):
                ann.append((layer, f))

    # Features opened from one link go back in the link's own order.
    def order_key(item):
        f = item[1]
        fv = _val(f, 'first_vertex')
        return (0, fv) if fv is not None and _val(f, 'geosonify_link') is not None else (1, 0)
    if all(order_key(x)[0] == 0 for x in geoms) and geoms:
        geoms.sort(key=order_key)

    groups, labels, pst, sst, sides_ok, base = [], {}, {}, {}, set(), 0
    for layer, f, gg, st, label in geoms:
        if label:
            labels[base] = label[:60]
        for g in gg:
            n = len(g['pts'])
            if st:
                if n == 1:
                    pst[base] = dict(st)
                else:
                    for i in range(n - 1):
                        sst[base + i] = dict(st)
            for i in range(n - 1):
                sides_ok.add(base + i)
            groups.append(g); base += n

    # Unchanged circle, rectangle or graticule: keep its own form.
    if shape_core and len(geoms) == 1 and not ann:
        f, core, gg = shape_core
        try:
            ref = gs.to_geojson(core)['features'][0]['geometry']['coordinates'][0]
            now = gg[0]['pts']
            if len(ref) == len(now) and all(abs(r[1] - p[0]) < 1e-7 and abs(_near(r[0], p[1]) - p[1]) < 1e-7
                                            for r, p in zip(ref, now)):
                return {'core': core, 'labels': labels, 'styles': [], 'groups': groups, 'annotations': 0}
        except Exception:
            pass

    bound = _bind(groups, ann, labels, pst, sst)
    styles = []
    for r in _merge_ranges(pst, set(range(base))):
        styles.append({'on': 'points', 'from': r['from'], 'to': r['to'], 'colour': _short(r['st']['colour']),
                       'width': r['st'].get('width'), 'dash': r['st'].get('dash')})
    for r in _merge_ranges(sst, sides_ok):
        styles.append({'on': 'sides', 'from': r['from'], 'to': r['to'], 'colour': _short(r['st']['colour']),
                       'width': r['st'].get('width'), 'dash': r['st'].get('dash')})
    return {'groups': groups, 'labels': labels, 'styles': styles, 'annotations': bound,
            'features': len(geoms), 'layers': len({id(x[0]) for x in geoms})}


def _link_groups_if_unchanged(link, groups):
    """A feature that carries its link (the app's GeoJSON export does, with
    points added along its sides): if every vertex of the link is still among
    the feature's vertices, in order, the link's own groups (with their side
    types and holes) stand for it, not the added points."""
    try:
        d = gs.decode_link(gs.query_of(link))
    except Exception:
        return None
    if d.get('frame') or 'groups' not in d:
        return None
    want = []
    for g in d['groups']:
        want += [tuple(p) for p in g['pts']]
    have = [p for g in groups for p in g['pts']]
    j = 0
    for w in want:
        while j < len(have) and _approx_m(have[j], (w[0], _near(w[1], have[j][1]))) > 1.0:
            j += 1
        if j >= len(have):
            return None
        j += 1
    return [{'pts': _unwrap(g['pts']), 'modes': list(g['modes'][:max(0, len(g['pts']) - 1)]), 'hole': g['hole']}
            for g in d['groups']]


def _bind(groups, ann, labels, pst, sst):
    """Marks and colour runs to vertex indices, by position (within MATCH_M)."""
    if not ann:
        return 0
    verts, group_of = [], []
    for k, g in enumerate(groups):
        for p in g['pts']:
            verts.append(p); group_of.append(k)
    cell = {}
    for i, (la, lo) in enumerate(verts):
        cell.setdefault((round(la * 1e4), round(((lo + 180) % 360) * 1e4)), []).append(i)

    def candidates(la, lo):
        """Vertices within MATCH_M, nearest first (a track can pass one place twice)."""
        out = []
        key = (round(la * 1e4), round(((lo + 180) % 360) * 1e4))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for i in cell.get((key[0] + dy, key[1] + dx), ()):
                    d = _approx_m(verts[i], (la, _near(lo, verts[i][1])))
                    if d <= MATCH_M:
                        out.append((d, i))
        out.sort()
        return out

    def pick(cands, prefer=()):
        """The nearest, unless a preferred index is about as near (within 0.5 m)."""
        if not cands:
            return None
        for want in prefer:
            for d, i in cands:
                if i == want and d <= cands[0][0] + 0.5:
                    return i
        return cands[0][1]

    n = 0
    xf_cache = {}
    for layer, f in ann:
        key = id(layer)
        if key not in xf_cache:
            xf_cache[key] = QgsCoordinateTransform(layer.crs(), WGS84, QgsProject.instance().transformContext())
        g = _plain(f.geometry()); g.transform(xf_cache[key])
        if _val(f, 'geosonify_index') is not None:
            pts = g.asMultiPoint() if g.isMultipart() else [g.asPoint()]
            hint = _val(f, 'geosonify_index')
            for p in pts:
                i = pick(candidates(p.y(), p.x()), (int(hint),) if hint is not None else ())
                if i is None:
                    continue
                name = _val(f, 'name')
                if name is not None:
                    labels[i] = str(name)[:60]
                col = _val(f, 'marker-color')
                if col and hex_colour(col):
                    pst[i] = {'colour': hex_colour(col), 'width': _width_px(_val(f, 'marker-size')), 'dash': _truthy(_val(f, 'dash'))}
                n += 1
        else:
            col = hex_colour(_val(f, 'stroke'))
            if not col:
                continue
            st = {'colour': col, 'width': _width_px(_val(f, 'stroke-width')), 'dash': _truthy(_val(f, 'dash'))}
            lines = g.asMultiPolyline() if g.isMultipart() else [g.asPolyline()]
            for line in lines:
                seq = []
                for p in line:
                    prev = seq[-1] if seq else None
                    i = pick(candidates(p.y(), p.x()), (prev, prev + 1, prev - 1) if prev is not None else ())
                    if i is not None:
                        seq.append(i)
                for a, b in zip(seq, seq[1:]):
                    if abs(a - b) == 1 and group_of[a] == group_of[b]:
                        sst[min(a, b)] = st; n += 1
    return n


def selection_to_link(selection, levels=None, sides=None, colours=None, private=None, display=None,
                      picture=None, imagery=None, extra_annotations=(), notes=None, privacy=None,
                      passphrase=None, ask=None):
    """[(layer, features)] (and/or a picture query '&pic=…') to one full link.
    privacy: 'none', 'passphrase' (the grid shuffled by passphrase; ask adds
    &pass so the app asks the recipient for it), 'obfuscated', 'passphrase+
    obfuscated', or 'encrypted' (everything inside ?enc=). Options default to
    the plugin's options; the passphrase is never stored. Returns (link, summary)."""
    o = options()
    levels = o['levels'] if levels is None else levels
    sides = o['sides'] if sides is None else sides
    colours = o['colours'] if colours is None else colours
    private = o['private'] if private is None else private
    display = o['display'] if display is None else display
    privacy = o['privacy'] if privacy is None else privacy
    ask = o['ask'] if ask is None else ask
    if privacy not in PRIVACY:
        privacy = 'none'
    keyed = privacy in ('passphrase', 'passphrase+obfuscated')
    obf = privacy in ('obfuscated', 'passphrase+obfuscated')
    if (keyed or privacy == 'encrypted') and not passphrase:
        raise NeedsPassphrase('encrypted' if privacy == 'encrypted' else 'passphrase')
    notes = notes if notes is not None else []
    summary = {'features': 0, 'layers': 0, 'labels': 0, 'styles': 0, 'notes': notes, 'privacy': privacy}
    q = ''
    if selection:
        c = collect(selection, sides, colours, notes, extra_annotations)
        if c.get('core') and not (keyed or obf):
            q = c['core']
        elif c['groups']:
            if keyed or obf:
                q = gs.private.encode_groups([dict(g) for g in c['groups']], levels, passphrase if keyed else None, obf,
                                             ask=False, labels=c['labels'] or None, styles=c['styles'] or None)
                _check(q, c['groups'], levels, passphrase if keyed else None)
            else:
                q = encode_groups(c['groups'], levels, c['labels'], c['styles'], notes)
                _check(q, c['groups'], levels)
        summary.update(features=c.get('features', 1), layers=c.get('layers', 1), labels=len(c['labels']),
                       styles=len(c['styles']))
    if picture:
        q = (q + picture) if q else picture.lstrip('&')
        summary['picture'] = True
    if not q:
        raise ValueError('nothing to share: select features, or make a picture layer active')
    if imagery:
        q += imagery
        summary['imagery'] = True
    if (keyed or obf) and (picture or imagery):
        notes.append('the %s address is readable in the link and can show roughly where it is; '
                     'an encrypted link hides it' % ('picture\'s' if picture and not imagery else
                                                     'imagery\'s' if imagery and not picture else 'picture\'s and imagery\'s'))
    if keyed and ask:
        q += '&pass'
    if display:
        q += '&display'
    if privacy == 'encrypted':
        q = 'enc=' + gs.private.encrypt_query(q, passphrase)
    link = gs.link(q, private=private)
    if not private and len(link) > FRAGMENT_AUTO_CHARS:
        link = gs.link(q, private=True)
        notes.append('the link is %s characters, so it is in #? form, as the app writes long links '
                     '(servers refuse queries that long)' % format(len(link), ','))
    if len(link) > LONG_WARN:
        notes.append('at %s characters, some chat and mail apps may cut it short; a lower precision in Options, '
                     'or fewer vertices, makes it shorter' % format(len(link), ','))
    summary['length'] = len(link)
    return link, summary


def _check(q, groups, levels, passphrase=None):
    """The link must read back to the same number of vertices, each within its cell."""
    d = gs.private.decode_link(q, passphrase=passphrase) if (passphrase or re.match(r'^b64[drc]*o', q)) else gs.decode_link(q)
    got = [d['point']] if 'point' in d else [p for g in d['groups'] for p in g['pts']]
    want = [p for g in groups for p in g['pts']]
    if len(got) != len(want):
        raise ValueError('the link did not read back (%d vertices, %d expected)' % (len(got), len(want)))
    tol = 180.0 / 8 ** levels * 1.01
    for a, b in zip(got, want):
        if abs(a[0] - b[0]) > tol or abs(_near(a[1], b[1]) - b[1]) > tol * 2:
            raise ValueError('the link did not read back: a vertex moved')


def features_to_link(features, crs, label_field=None, linear=None, private=False, levels=gs.DEFAULT_LEVELS):
    """0.1 interface, kept: features of one layer in crs to one link."""
    class _L:                                              # a stand-in layer with the right CRS
        def __init__(self, crs):
            self._crs = crs

        def crs(self):
            return self._crs

        def customProperty(self, k, d=None):
            return d

        def renderer(self):
            return None

        def fields(self):
            return None
    fake = _L(crs)
    sel = [(fake, [_relabel(f, label_field) for f in features])]
    sides = 'auto' if linear is None else ('linear' if linear else 'geodesic')
    link, _ = selection_to_link(sel, levels=levels, sides=sides, colours=False, private=private, display=False)
    return link


def _relabel(f, label_field):
    if not label_field or f.fieldNameIndex(label_field) < 0 or label_field == 'label':
        return f
    from qgis.core import QgsFields
    fields = QgsFields(f.fields())
    if fields.indexOf('label') < 0:
        fields.append(QgsField('label', QVariant.String))
    g = QgsFeature(fields); g.setGeometry(f.geometry())
    attrs = list(f.attributes()) + [None] * (fields.count() - len(f.attributes()))
    attrs[fields.indexOf('label')] = f[label_field]
    g.setAttributes(attrs)
    return g


def point_link(x, y, crs, levels=None, private=None, privacy=None, passphrase=None, ask=None):
    """A point clicked on the map, in the map's CRS, to a link."""
    p = QgsGeometry.fromPointXY(QgsPointXY(x, y))
    p.transform(QgsCoordinateTransform(crs, WGS84, QgsProject.instance().transformContext()))
    pt = p.asPoint()
    lay = _PointLayer()
    f = QgsFeature(); f.setGeometry(QgsGeometry.fromPointXY(QgsPointXY(pt.x(), pt.y())))
    link, _ = selection_to_link([(lay, [f])], levels=levels, colours=False, private=private, display=False,
                                privacy=privacy, passphrase=passphrase, ask=ask)
    return link


class _PointLayer:
    def crs(self):
        return WGS84

    def customProperty(self, k, d=None):
        return d

    def renderer(self):
        return None


# ── links as geometries (expressions, Processing) ───────────────────────
def link_geometry(link, densify=False, passphrase=None):
    """One geometry (EPSG:4326) for a whole link: a point, line or polygon, a
    multi-geometry, or a collection when it mixes kinds. densify adds points
    along geodesic and rhumb sides."""
    info = parse_link(link, passphrase)
    d = info['decoded']
    if d is None:
        raise ValueError('this link holds only a picture')
    if 'point' in d:
        return QgsGeometry.fromPointXY(QgsPointXY(d['point'][1], d['point'][0]))
    if 'shape' in d:
        ring = [(c[1], c[0]) for c in gs.to_geojson(info['q'])['features'][0]['geometry']['coordinates'][0]]
        return QgsGeometry.fromPolygonXY([_xy(_unwrap(ring))])
    pts_, lines, polys = [], [], []
    for g in d['groups']:
        pts, modes = g['pts'], g['modes']
        u = _unwrap(pts) if not (g['hole'] and polys) else _unwrap(pts, polys[-1][0][0][1])
        if densify and len(u) > 1:
            u = follow(u, modes)
        if g['hole'] and polys:
            polys[-1].append(u)
        elif len(pts) == 1:
            pts_.append(u[0])
        elif len(pts) >= 4 and tuple(pts[0]) == tuple(pts[-1]):
            polys.append([u])
        else:
            lines.append(u)
    kinds = sum(1 for x in (pts_, lines, polys) if x)
    geoms = []
    if pts_:
        geoms.append(QgsGeometry.fromPointXY(_xy(pts_)[0]) if len(pts_) == 1 else QgsGeometry.fromMultiPointXY(_xy(pts_)))
    if lines:
        geoms.append(QgsGeometry.fromPolylineXY(_xy(lines[0])) if len(lines) == 1
                     else QgsGeometry.fromMultiPolylineXY([_xy(l) for l in lines]))
    if polys:
        geoms.append(QgsGeometry.fromPolygonXY([_xy(r) for r in polys[0]]) if len(polys) == 1
                     else QgsGeometry.fromMultiPolygonXY([[_xy(r) for r in p] for p in polys]))
    if kinds == 1:
        return geoms[0]
    coll = QgsGeometryCollection()
    for g in geoms:
        if g.isMultipart():
            for part in g.constParts():
                coll.addGeometry(part.clone())
        else:
            coll.addGeometry(g.constGet().clone())
    return QgsGeometry(coll)


def geometry_link(geom, crs=None, levels=None, sides=None, private=False):
    """One geometry (in crs, default EPSG:4326) to a link."""
    crs = crs or WGS84
    o = options()
    levels = o['levels'] if levels is None else levels
    sides = o['sides'] if sides is None else sides
    g = _plain(geom)
    g.transform(QgsCoordinateTransform(crs, WGS84, QgsProject.instance().transformContext()))
    lin = sides == 'linear' or (sides == 'auto' and crs.isGeographic())
    groups = _groups_of_geometry(g, lambda k, n: ['L' if lin else 'G'] * n)
    q = encode_groups(groups, levels)
    return gs.link(q, private=private)


# ── opening a whole link ────────────────────────────────────────────────
def open_link(link, title=None, picture=True, imagery=True, getter=None, passphrase=None):
    """Everything a link holds, as layers not yet added to a project:
    {'title', 'vectors' [top to bottom], 'picture', 'page', 'imagery',
    'notes', 'info', 'counts'}."""
    from . import picture as P
    info = parse_link(link, passphrase)
    title = title or title_for(info)
    lay = link_layers(info, title)
    notes = []
    pic_layer = page = None
    prm = info['params']
    if picture and prm.get('pic') and prm.get('picfit'):
        corners = P.parse_picfit(prm['picfit'])
        op = 1.0
        if re.fullmatch(r'\d{1,3}', prm.get('picop', '') or ''):
            op = min(100, int(prm['picop'])) / 100.0
        if corners:
            try:
                pic_layer, page = P.picture_layer(prm['pic'], corners, op, getter)
            except Exception as e:                      # the shape still opens
                notes.append('the picture did not open: %s' % e)
        else:
            notes.append('the picture\'s corners (picfit=) could not be read')
    img = None
    if imagery and prm.get('basemap'):
        img, note = imagery_layer(prm['basemap'])
        if note:
            notes.append(note)
    vectors = [lay[k] for k in ('marks', 'colours', 'points', 'lines', 'areas') if lay[k] is not None]
    counts = {k: (lay[k].featureCount() if lay[k] is not None else 0) for k in ('areas', 'lines', 'points', 'marks', 'colours')}
    counts['labels'] = len([i for i in info['labels'] if i < len(lay['vertices'])])
    return {'title': title, 'vectors': vectors, 'picture': pic_layer, 'page': page, 'imagery': img,
            'notes': notes, 'info': info, 'counts': counts}


def describe(opened):
    c = opened['counts']
    bits = []
    for k, one, many in (('areas', 'area', 'areas'), ('lines', 'line', 'lines'), ('points', 'point', 'points')):
        if c[k]:
            bits.append('%d %s' % (c[k], one if c[k] == 1 else many))
    if c['labels']:
        bits.append('%d label%s' % (c['labels'], '' if c['labels'] == 1 else 's'))
    if c['colours']:
        bits.append('coloured sides')
    if opened['picture'] is not None:
        bits.append('a picture')
    if opened['imagery'] is not None:
        bits.append('its map imagery')
    text = ', '.join(bits) or 'nothing to draw'
    pv = opened['info'].get('privacy') or []
    if pv:
        text += ' (%s)' % ', '.join(pv)
    return text
