"""
The plugin's work, without any of its buttons: Geosonify links to QGIS layers,
and QGIS features to links. Kept apart from plugin.py so that it can be tested
without the QGIS window. The layers and fields are those of the GIS schema
(gis.py, SCHEMA.md).

Opening a link (open_link): parse_link reads it (private forms too), then
gis.build_layers makes areas, line sections, points, marks and edges in
EPSG:4326, GIS-ready or editable; a picture (pic=, picfit=, picop=) becomes a
georeferenced raster (picture.py) and the map imagery (basemap=) an XYZ layer.

Making a link (selection_to_link / features_to_link): gis.collect gives the
groups, labels and styles of a selection from any layers in any CRS (unchanged
features restored from their link, changed ones as they stand, styles as drawn,
from fields, or none); this module checks the result at the chosen precision,
adds the picture and imagery, and writes the link, private if asked.
"""
import importlib
import math
import os
import re
import sys
from functools import lru_cache
from urllib.parse import quote, unquote

# The bundled package, and only that. QGIS keeps modules from outside the plugin
# folder's own package in memory when a plugin is upgraded, so without this a new
# version would run on the old version's copy until QGIS restarts.
_VENDOR = os.path.join(os.path.dirname(__file__), 'vendor')
sys.path[:] = [p for p in sys.path if os.path.normcase(os.path.normpath(p or '.')) != os.path.normcase(os.path.normpath(_VENDOR))]
sys.path.insert(0, _VENDOR)
for _m in [m for m in sys.modules if m == 'geosonify' or m.startswith('geosonify.')]:
    del sys.modules[_m]
importlib.invalidate_caches()

import geosonify as gs                                     # noqa: E402  bundled copy
from geosonify.decode import PALETTE                       # noqa: E402
from geosonify.encode import _coder, _decoder, _payload, _mixed, _prefix, _ranges   # noqa: E402

from qgis.core import (QgsCoordinateReferenceSystem, QgsCoordinateTransform, QgsDistanceArea, QgsFeature,  # noqa: E402
                       QgsField, QgsGeometry, QgsPointXY, QgsProject, QgsVectorLayer, QgsWkbTypes,
                       QgsSettings, QgsRasterLayer, QgsGeometryCollection)
from . import compat as C                                  # noqa: E402

VERSION = '0.6.8'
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
DEFAULTS = {'levels': 8, 'sides': 'auto', 'styling': 'map', 'imagery': True, 'display': False,
            'private': False, 'open_picture': True, 'open_imagery': True, 'privacy': 'none', 'ask': True,
            'geometry': 'gis', 'tolerance': 0.5}
STYLING = ('map', 'fields', 'none')
PRIVACY = ('none', 'passphrase', 'obfuscated', 'passphrase+obfuscated', 'encrypted')
LONG_WARN = 2000                  # some chat and mail apps cut links longer than this
FRAGMENT_AUTO_CHARS = gs.LONG_LINK   # as the app: longer links go in #? form (the server refuses long queries)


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
        elif isinstance(v, float):
            try:
                x = float(x)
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


def follow(pts, modes, tol=0.5):
    """A ring or line's vertices [(lat, lon)] with points added along its
    geodesic (G) and rhumb (R) sides until straight segments depart from them
    by no more than tol metres. Longitudes stay continuous."""
    from . import gis
    return gis.densify(_unwrap(pts), modes, tol)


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
    if t == C.LINE and not g.isMultipart():
        pts = [(p.y(), p.x()) for p in g.asPolyline()]
        return QgsGeometry.fromPolylineXY(_xy(follow(pts, split_sides(sides, 1)[0]))).asWkb()
    if t == C.POLYGON and not g.isMultipart():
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


def code_part(q):
    """The part of a query that holds its codes ('b64d=...'), or ''. """
    for part in q.split('&'):
        k, eq, _ = part.partition('=')
        if eq and (gs.decode.CORE_NAME.match(k) or gs.cards.parse_name(k)):
            return part
    return ''


def code_is_hidden(q):
    """Whether a query's codes are obfuscated in a form geosonify.private reads."""
    k = code_part(q).partition('=')[0]
    if re.match(r'^(b64|a)[drc]*o', k):
        return True
    n = None if not k or gs.decode.CORE_NAME.match(k) else gs.cards.parse_name(k)
    return bool(n and set(n[2]) & set('oj'))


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
    core_name = code_part(q).partition('=')[0]
    obf = code_is_hidden(q)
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
                card = gs.cards.left_out(q)
                raise ValueError(('this link uses %s codes, which this plugin does not read' % card if card
                                  else 'this link holds no place or shape') + '. Open it in the browser')
        elif not gs.decode.CORE_NAME.match(core_name):
            raise ValueError(msg)                       # the app's other cards say what is wrong in words
        elif 'wrong passphrase' in msg:
            raise ValueError('wrong passphrase (or the link is damaged)')
        elif 'rHEALPix' in msg:
            raise ValueError('this link\'s codes are rHEALPix ones this plugin cannot read (%s). Open it in the browser' % msg)
        elif core_name.startswith('rhealpix') and 'obfuscated' in msg:
            raise ValueError('this link\'s rHEALPix codes are obfuscated, in a draft format that only the app reads. '
                             'Open it in the browser')
        elif 'only Base64,' in msg or 'obfuscated' in msg:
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
    cell = gs.cells.cell_of_link(q) if d is not None and 'point' in d else None      # &cell: the whole cell is shared
    if cell is not None and cell[1] > gs.cells.DRAW_LEVEL[cell[0]]:
        cell = None                                         # too small to outline: its centre
    from . import corridor                              # within= and ell= (Dec 2026)
    within = corridor.parse_within(params.get('within')) if d is not None else None
    ell = corridor.parse_ellipse(params.get('ell')) if d is not None and 'point' in d and cell is None else None
    unread = [k for k, v in (('within', within), ('ell', ell)) if d is not None and params.get(k) and v is None
              and (k == 'within' or ('point' in d and cell is None))]
    return {'within': within, 'ellipse': ell, 'unread': unread, 'cell': cell, 'q': q, 'decoded': d, 'labels': {int(k): v for k, v in ann['labels'].items()},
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


def link_to_layers(link, name=None):
    """A link to its vector layers (those with features), for callers that want only the vector part."""
    from . import gis
    lay = gis.build_layers(parse_link(link), name or 'Geosonify', options()['geometry'], options()['tolerance'])
    return [lay[k] for k in ('areas', 'lines', 'points', 'edges', 'marks', 'within') if lay[k] is not None]


def close_pole(ring):
    """A closed ring made of continuous longitudes; one that goes round a pole
    is taken along it, so that the polygon holds the pole."""
    r = _unwrap(ring)
    if abs(r[-1][1] - r[0][1]) > 180:
        pole = 90.0 if r[0][0] > 0 else -90.0
        r += [(pole, r[-1][1]), (pole, r[0][1]), r[0]]
    return r


def shape_ring(q):
    """A circle's, rectangle's or graticule's outline [(lat, lon)], closed."""
    return close_pole([(c[1], c[0]) for c in gs.to_geojson(q)['features'][0]['geometry']['coordinates'][0]])


def title_for(info):
    d = info['decoded']
    first = info['labels'].get(0) or (sorted(info['labels'].items())[0][1] if info['labels'] else None)
    if first:
        return 'Geosonify: ' + first
    if d is None:
        return 'Geosonify picture'
    if info.get('cell'):
        return 'Geosonify cell ' + gs.cells.code(info['cell'])
    if info.get('ellipse'):
        return 'Geosonify ellipse'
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
# Tile services that may ask for a key: the parameter it goes in, and where a
# person gets one. LINZ serves QGIS without one (seen 24 Dec 2026), so a key is
# asked for only if the service refuses. A link never holds a key; a person's
# own is kept in QGIS's settings on their computer.
KEYED = {
    'basemaps.linz.govt.nz': {'param': 'api', 'name': 'LINZ Basemaps', 'where':
                              'Open basemaps.linz.govt.nz, open its menu, and copy the XYZ address it shows. Paste the whole '
                              'address here (or just the key: the part after api=). It is free, with no sign-up, and lasts 90 days.'},
    'api.maptiler.com': {'param': 'key', 'name': 'MapTiler', 'where':
                         'MapTiler gives a free key with an account, at cloud.maptiler.com under API keys.'},
}


def tile_key(host):
    return str(QgsSettings().value('geosonify_links/key/' + host, '') or '')


def set_tile_key(host, text):
    """Keep a person's own key for a tile service; text may be a whole address
    holding it. Returns the key ('' clears it)."""
    t = str(text or '').strip()
    m = re.search(r'[?&]%s=([^&\s]+)' % KEYED[host]['param'], t)
    key = unquote(m.group(1)) if m else t
    if key and not re.fullmatch(r'[A-Za-z0-9_-]{8,100}', key):
        raise ValueError('that does not look like a %s key' % KEYED[host]['name'])
    QgsSettings().setValue('geosonify_links/key/' + host, key)
    return key


def _with_key(url):
    h = (_host(url) or '').lower()
    k = tile_key(h) if h in KEYED else ''
    return url + ('&' if '?' in url else '?') + KEYED[h]['param'] + '=' + quote(k, safe='') if k else url


def without_key(url):
    """A tile address as a link may carry it: a known service's key taken out."""
    h = (_host(url or '') or '').lower()
    if h not in KEYED:
        return url
    base, _, q = url.partition('?')
    q = '&'.join(p for p in q.split('&') if p and not p.lower().startswith(KEYED[h]['param'] + '='))
    return base + ('?' + q if q else '')


def key_refused(url):
    """True if the tile service turns this address's key away (one small tile is asked for)."""
    from qgis.core import QgsBlockingNetworkRequest
    from qgis.PyQt.QtCore import QUrl
    from qgis.PyQt.QtNetwork import QNetworkRequest
    r = QgsBlockingNetworkRequest()
    r.get(QNetworkRequest(QUrl(url.replace('{z}', '6').replace('{x}', '62').replace('{y}', '40'))))
    code = r.reply().attribute(C.HTTP_STATUS)
    return code in (400, 401, 403)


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
    url = _with_key(url)
    src = 'type=xyz&url=%s&zmax=%d&zmin=0' % (quote(url, safe=''), zmax)
    lyr = QgsRasterLayer(src, name, 'wms')
    lyr.setCustomProperty(ROLE, 'imagery')
    lyr.setCustomProperty('geosonify/imagery', v)
    if attrib:
        try:                                            # QGIS 3.38 and later, and 4
            lyr.serverProperties().setAttribution(attrib)
        except Exception:
            try:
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
    """basemap= for the map under the shapes: the topmost visible one that came
    with a link, else the lowest visible XYZ layer: ('&basemap=…' or '', note)."""
    layers = canvas_layers
    if layers is None:
        project = project or QgsProject.instance()
        root = project.layerTreeRoot()
        layers = [n.layer() for n in root.findLayers() if n.isVisible() and n.layer() is not None]
    layers = [l for l in layers if xyz_url(l)]
    own = [l for l in layers if l.customProperty(ROLE) == 'imagery']
    urls = [without_key(xyz_url(l)) for l in (own[:1] or layers)]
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
    if t == C.POINT:
        pts = g.asMultiPoint() if multi else [g.asPoint()]
        for p in pts:
            out.append({'pts': [(p.y(), p.x())], 'modes': [], 'hole': False})
    elif t == C.LINE:
        lines = g.asMultiPolyline() if multi else [g.asPolyline()]
        k = 0
        for line in lines:
            pts = [(p.y(), p.x()) for p in line]
            if len(pts) >= 2:
                out.append({'pts': pts, 'modes': modes_for(k, len(pts) - 1), 'hole': False})
            k += 1
    elif t == C.POLYGON:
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


def selection_to_link(selection, levels=None, sides=None, colours=None, private=None, display=None,
                      picture=None, imagery=None, extra_annotations=(), notes=None, privacy=None,
                      passphrase=None, ask=None, styling=None, context_layers=(), tolerance=None):
    """[(layer, features)] (and/or a picture query '&pic=…') to one full link.
    privacy: 'none', 'passphrase' (the grid shuffled by passphrase; ask adds
    &pass so the app asks the recipient for it), 'obfuscated', 'passphrase+
    obfuscated', or 'encrypted' (everything inside ?enc=). Options default to
    the plugin's options; the passphrase is never stored. Returns (link, summary)."""
    o = options()
    levels = o['levels'] if levels is None else levels
    sides = o['sides'] if sides is None else sides
    if styling is None:
        styling = o['styling'] if colours is None else ('map' if colours else 'none')
    if styling not in STYLING:
        styling = 'map'
    tolerance = o['tolerance'] if tolerance is None else tolerance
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
        from . import gis
        ctx = list(context_layers) + [l for l, _ in extra_annotations]
        c = gis.collect(selection, ctx, styling, sides, tolerance, notes)
        if c.get('core') and not (keyed or obf):
            q = c['core'] + gs.annotations_query(labels=c['labels'] or None)
        elif c['groups']:
            if keyed or obf:
                q = gs.private.encode_groups([dict(g) for g in c['groups']], levels, passphrase if keyed else None, obf,
                                             ask=False, labels=c['labels'] or None, styles=c['styles'] or None)
                summary['precision'] = _check(q, c['groups'], levels, passphrase if keyed else None, notes)
            else:
                q = encode_groups(c['groups'], levels, c['labels'], c['styles'], notes)
                summary['precision'] = _check(q, c['groups'], levels, None, notes)
        if q and c.get('within'):
            q += '&within=' + c['within']
            summary['within'] = c['within']
        summary.update(features=c.get('features', 1), layers=c.get('layers', 1), labels=len(c['labels']),
                       styles=len(c['styles']), restored=c.get('restored', 0), changed=c.get('changed', 0),
                       vertices=sum(len(g['pts']) for g in c['groups']))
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
        notes.append('the link is %s characters, so it is in #? form, which opens at any length '
                     '(the server can refuse a plain ? link that long)' % format(len(link), ','))
    if len(link) > LONG_WARN:
        notes.append('at %s characters, some chat and mail apps may cut it short; a lower precision in Options, '
                     'or fewer vertices, makes it shorter' % format(len(link), ','))
    summary['length'] = len(link)
    return link, summary


def _check(q, groups, levels, passphrase=None, notes=None):
    """The link must read back to the same number of vertices, each within its
    cell. Returns the largest shift (metres) the precision made, and notes
    vertices that became one and areas that became invalid."""
    d = gs.private.decode_link(q, passphrase=passphrase) if (passphrase or code_is_hidden(q)) else gs.decode_link(q)
    got_groups = [{'pts': [d['point']]}] if 'point' in d else d['groups']
    got = [p for g in got_groups for p in g['pts']]
    want = [p for g in groups for p in g['pts']]
    if len(got) != len(want):
        raise ValueError('the link did not read back (%d vertices, %d expected)' % (len(got), len(want)))
    tol = 180.0 / 8 ** levels * 1.01
    worst = 0.0
    for a, b in zip(got, want):
        if abs(a[0] - b[0]) > tol or abs(_near(a[1], b[1]) - b[1]) > tol * 2:
            raise ValueError('the link did not read back: a vertex moved')
        worst = max(worst, _approx_m(a, (b[0], _near(b[1], a[1]))))
    if notes is not None:
        merged = 0
        for g in got_groups:
            pts = g['pts']
            merged += sum(1 for i in range(len(pts) - 1) if tuple(pts[i]) == tuple(pts[i + 1]))
        if merged:
            notes.append('%d pair%s of neighbouring vertices became one at this precision; a higher precision in '
                         'Options keeps them apart' % (merged, '' if merged == 1 else 's'))
        bad = 0
        for g, w in zip(got_groups, groups):
            if len(g['pts']) >= 4 and tuple(g['pts'][0]) == tuple(g['pts'][-1]) and not w.get('hole'):
                poly = QgsGeometry.fromPolygonXY([_xy([tuple(p) for p in g['pts']])])
                if not poly.isGeosValid():
                    bad += 1
        if bad:
            notes.append('%d area%s became invalid at this precision (a sliver or a self-crossing); a higher precision '
                         'in Options may help' % (bad, '' if bad == 1 else 's'))
    return worst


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
        fields.append(QgsField('label', C.STRING))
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
def link_geometry(link, densify=False, passphrase=None, tolerance=0.5):
    """One geometry (EPSG:4326) for a whole link: a point, line or polygon, a
    multi-geometry, or a collection when it mixes kinds. densify adds points
    along geodesic and rhumb sides."""
    info = parse_link(link, passphrase)
    d = info['decoded']
    if d is None:
        raise ValueError('this link holds only a picture')
    if info.get('cell'):
        from . import grids
        return grids.cell_geometry(info['cell'])
    if info.get('ellipse'):
        from . import corridor
        return QgsGeometry.fromPolygonXY([_xy(corridor.ellipse_ring(d['point'], info['ellipse']))])
    if 'point' in d:
        return QgsGeometry.fromPointXY(QgsPointXY(d['point'][1], d['point'][0]))
    if 'shape' in d:
        return QgsGeometry.fromPolygonXY([_xy(shape_ring(info['q']))])
    pts_, lines, polys = [], [], []
    for g in d['groups']:
        pts, modes = g['pts'], g['modes']
        u = _unwrap(pts) if not (g['hole'] and polys) else _unwrap(pts, polys[-1][0][0][1])
        if densify and len(u) > 1:
            u = follow(u, modes, tolerance)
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
    from . import gis                                  # as Copy link for selection reads a layer's features
    kind, rings = gis._feature_rings(_plain(geom))
    groups = gis._source_groups(rings, kind, crs, sides, o['tolerance'], None) if kind else []
    q = encode_groups(groups, levels)
    return gs.link(q, private=private or None)              # None: #? if it is long


# ── opening a whole link ────────────────────────────────────────────────
def open_link(link, title=None, picture=True, imagery=True, getter=None, passphrase=None, geometry=None, tolerance=None):
    """Everything a link holds, as layers not yet added to a project:
    {'title', 'vectors' [top to bottom], 'picture', 'page', 'imagery',
    'notes', 'info', 'counts'}. geometry: 'gis' (points added along long
    geodesic and rhumb sides, within tolerance metres) or 'editable'."""
    from . import picture as P
    from . import gis
    o = options()
    geometry = o['geometry'] if geometry is None else geometry
    tolerance = o['tolerance'] if tolerance is None else tolerance
    info = parse_link(link, passphrase)
    title = title or title_for(info)
    lay = gis.build_layers(info, title, geometry, tolerance)
    notes = ['the link\'s %s= could not be read, so it is not shown' % k for k in info['unread']]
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
    vectors = [lay[k] for k in ('marks', 'edges', 'points', 'lines', 'areas', 'within') if lay[k] is not None]
    counts = {k: (lay[k].featureCount() if lay[k] is not None else 0) for k in ('areas', 'lines', 'points', 'marks', 'edges')}
    counts['labels'] = len([i for i in info['labels'] if i < len(lay['vertices'])])
    counts['paths'] = len({f['gs_part'] for f in lay['lines'].getFeatures()}) if lay['lines'] is not None else 0
    return {'title': title, 'vectors': vectors, 'picture': pic_layer, 'page': page, 'imagery': img,
            'notes': notes, 'info': info, 'counts': counts, 'gs_id': lay['gs_id']}


def describe(opened):
    c = opened['counts']
    bits = []
    if opened['info'].get('cell'):
        from . import grids
        bits.append(grids.describe_cell(opened['info']['cell']))
    elif opened['info'].get('ellipse'):
        from . import corridor
        bits.append(corridor.describe_ellipse(opened['info']['ellipse']))
    elif c['areas']:
        bits.append('%d area%s' % (c['areas'], '' if c['areas'] == 1 else 's'))
    if c['paths']:
        bits.append('%d path%s' % (c['paths'], '' if c['paths'] == 1 else 's') +
                    (' in %d coloured sections' % c['lines'] if c['lines'] > c['paths'] else ''))
    if c['points']:
        bits.append('%d point%s' % (c['points'], '' if c['points'] == 1 else 's'))
    if c['labels']:
        bits.append('%d label%s' % (c['labels'], '' if c['labels'] == 1 else 's'))
    if c['edges']:
        bits.append('coloured edges')
    if opened['info'].get('within'):
        from . import corridor
        bits.append('the area ' + corridor.describe_within(opened['info']['within']))
    if opened['picture'] is not None:
        bits.append('a picture')
    if opened['imagery'] is not None:
        bits.append('its map imagery')
    text = ', '.join(bits) or 'nothing to draw'
    pv = opened['info'].get('privacy') or []
    if pv:
        text += ' (%s)' % ', '.join(pv)
    return text
