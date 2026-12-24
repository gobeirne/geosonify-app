"""
The GIS schema (SCHEMA.md): Geosonify links as ordinary GIS layers, and back.

Opening (build_layers): areas stay whole polygons; lines become one feature
per stretch of one style ("sections"); points are points. Labels and coloured
vertices of lines and areas go in a marks layer; an area's differently coloured
edges in an edges layer. Every feature carries gs_* fields that say where it
came from, so a link can be rebuilt from saved layers (GeoPackage) without the
plugin's memory of them.

In GIS-ready geometry (the default), points are added along geodesic and
rhumb sides until straight segments between them depart from the true side by
no more than a tolerance (0.5 m), so the geometry is right in any software and
for any analysis. In editable geometry, features hold only the link's own
vertices and draw their sides through geosonify_display().

Copying (collect): an unchanged feature gives back its link's own vertices,
side types and form; a changed one gives its geometry as it stands, straight
in its own coordinate system.
"""
import hashlib
import math
import re

from qgis.core import (QgsCoordinateTransform, QgsFeature, QgsFeatureRequest, QgsField, QgsGeometry, QgsPointXY,
                       QgsProject, QgsVectorLayer, QgsWkbTypes)

from . import compat as C
from . import core as K

SCHEMA_VERSION = 1
DEFAULT_TOLERANCE_M = 0.5
SAME_M = 0.01                      # a vertex counts as the link's own within this
BENDS = (0.5, 0.25, 0.75)          # where along a side its bend is looked for
JOIN_M = 0.001                     # sections join when their ends meet within this (exact, in effect)
AREA_OUTLINE_PX = 2                # the app's outline width
LINE_PX = 3                        # the app's line width
SIDE_PX = K.SIDE_WIDTH_PX          # the app's width for a coloured side with no w

GEOM_FIELDS = [('gs_id', C.STRING), ('gs_part', C.INT), ('gs_seq', C.INT), ('gs_first', C.INT),
               ('gs_sides', C.STRING), ('gs_shape', C.STRING), ('gs_link', C.STRING), ('gs_ver', C.INT)]
STYLE_FIELDS = [('stroke', C.STRING), ('stroke_w', C.DOUBLE), ('dash', C.BOOL)]
POINT_FIELDS = [('label', C.STRING), ('marker', C.STRING), ('marker_sz', C.DOUBLE)]
MARK_FIELDS = [('gs_id', C.STRING), ('gs_index', C.INT), ('label', C.STRING), ('marker', C.STRING),
               ('marker_sz', C.DOUBLE), ('dash', C.BOOL), ('gs_ver', C.INT)]
EDGE_FIELDS = [('gs_id', C.STRING), ('gs_from', C.INT), ('gs_to', C.INT), ('stroke', C.STRING),
               ('stroke_w', C.DOUBLE), ('dash', C.BOOL), ('gs_sides', C.STRING), ('gs_ver', C.INT)]
WITHIN_FIELDS = [('gs_id', C.STRING), ('gs_within', C.STRING), ('within_m', C.DOUBLE), ('gs_ver', C.INT)]
ALIASES = {'gs_within': 'Distance, as in the link', 'within_m': 'Distance (m)', 'gs_id': 'Link identity', 'gs_part': 'Part of link', 'gs_seq': 'Section', 'gs_first': 'First vertex in link',
           'gs_sides': 'Side types (G geodesic, R rhumb, L straight)', 'gs_shape': 'Original form',
           'gs_link': 'Link (query)', 'gs_ver': 'Schema version', 'stroke': 'Colour', 'stroke_w': 'Width (px)',
           'dash': 'Dashed', 'label': 'Label', 'marker': 'Marker colour', 'marker_sz': 'Marker size (px)',
           'gs_index': 'Vertex in link', 'gs_from': 'First side', 'gs_to': 'Last side'}


# ── sides as they run ───────────────────────────────────────────────────
def _psi(lat):
    lat = max(-89.9999999, min(89.9999999, lat))
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def true_point(a, b, mode, f=0.5):
    """The point a fraction f along side a -> b ((lat, lon), longitudes near
    each other) as it runs: G geodesic (QGIS's GeographicLib), R rhumb, L
    straight in latitude and longitude."""
    bl = K._near(b[1], a[1])
    if mode == 'G':
        da = K._da()
        pa, pb = QgsPointXY(a[1], a[0]), QgsPointXY(bl, b[0])
        length = da.measureLine(pa, pb)
        if not length:
            return a
        p = da.computeSpheroidProject(pa, length * f, da.bearing(pa, pb))
        return (p.y(), K._near(p.x(), a[1]))
    if mode == 'R':
        lat = a[0] + f * (b[0] - a[0])
        d = _psi(b[0]) - _psi(a[0])
        if abs(b[0] - a[0]) < 1e-12 or abs(d) < 1e-15:
            return (lat, a[1] + f * (bl - a[1]))
        return (lat, a[1] + (bl - a[1]) * (_psi(lat) - _psi(a[0])) / d)
    return (a[0] + f * (b[0] - a[0]), a[1] + f * (bl - a[1]))


def departure_m(a, b, mode):
    """How far a side runs from its straight lat/lon chord: the most at a
    quarter, half and three quarters along. The middle alone is not enough: a
    side bending both ways (across the equator, say) can cross its chord there."""
    if mode == 'L':
        return 0.0
    lat = max(abs(a[0]), abs(b[0]))
    if lat < 85:                                   # a short side cannot bend this far: no need to measure it
        most = K._approx_m(a, (b[0], K._near(b[1], a[1]))) ** 2 * (0.1 + math.tan(math.radians(lat))) / 4e7
        if most < 0.01:
            return most
    bl, worst = K._near(b[1], a[1]), 0.0
    for f in BENDS:
        m = true_point(a, b, mode, f)
        c = (a[0] + f * (b[0] - a[0]), a[1] + f * (bl - a[1]))
        worst = max(worst, K._approx_m(m, (c[0], K._near(c[1], m[1]))))
    return worst * 1.03                            # an S-bend peaks a little to either side of the quarters


def _densify_side(a, b, mode, tol, depth=0):
    if mode == 'L' or depth >= 14 or departure_m(a, b, mode) <= tol:
        return []
    m = true_point(a, b, mode)
    return _densify_side(a, m, mode, tol, depth + 1) + [m] + _densify_side(m, b, mode, tol, depth + 1)


def densify(pts, modes, tol=DEFAULT_TOLERANCE_M):
    """A line's or ring's vertices with points added along G and R sides until
    straight segments depart from them by no more than tol metres."""
    if len(pts) < 2:
        return list(pts)
    out = [tuple(pts[0])]
    for i in range(len(pts) - 1):
        a, b = tuple(pts[i]), tuple(pts[i + 1])
        m = modes[i] if i < len(modes) else 'G'
        out += _densify_side(a, b, m, tol)
        out.append(b)
    return out


def needs_drawing(pts, modes, tol=DEFAULT_TOLERANCE_M):
    """True if some side departs from its straight chord by more than tol."""
    return any(departure_m(tuple(pts[i]), tuple(pts[i + 1]), modes[i] if i < len(modes) else 'G') > tol
               for i in range(len(pts) - 1))


# ── opening ─────────────────────────────────────────────────────────────
def link_id(q):
    return hashlib.sha1(q.encode('utf-8')).hexdigest()[:12]


def _layer(kind, title, fields, role):
    lyr = QgsVectorLayer('%s?crs=EPSG:4326' % kind, title, 'memory')
    lyr.dataProvider().addAttributes([QgsField(n, t) for n, t in fields])
    lyr.updateFields()
    for i, fld in enumerate(lyr.fields()):
        if fld.name() in ALIASES:
            lyr.setFieldAlias(i, ALIASES[fld.name()])
    lyr.setCustomProperty(K.ROLE, role)
    return lyr


def _add(lyr, geom, values):
    f = QgsFeature(lyr.fields())
    f.setGeometry(geom)
    for k, v in values.items():
        f[k] = v
    lyr.dataProvider().addFeature(f)


def _style_of(st, default_w=None):
    if not st:
        return {'stroke': None, 'stroke_w': None, 'dash': False}
    w = st.get('width')
    return {'stroke': '#' + st['colour'], 'stroke_w': w if w is not None else default_w, 'dash': bool(st.get('dash'))}


def build_layers(info, title='Geosonify', geometry='gis', tol=DEFAULT_TOLERANCE_M):
    """A parsed link (core.parse_link) to layers in EPSG:4326: a dict with
    'areas', 'lines', 'points', 'marks', 'edges' (a layer or None each),
    'vertices' and 'gs_id'. geometry: 'gis' (points added along sides as
    needed) or 'editable' (the link's own vertices only)."""
    d, q = info['decoded'], info['q']
    gid = link_id(q)
    out = {'areas': None, 'lines': None, 'points': None, 'marks': None, 'edges': None, 'within': None, 'vertices': [], 'gs_id': gid}
    if d is None:
        return out
    L = {'areas': _layer('Polygon', '%s areas' % title, GEOM_FIELDS + STYLE_FIELDS, 'areas'),
         'lines': _layer('LineString', '%s lines' % title, GEOM_FIELDS + STYLE_FIELDS, 'lines'),
         'points': _layer('Point', '%s points' % title, GEOM_FIELDS + POINT_FIELDS, 'points')}
    base = {'gs_id': gid, 'gs_ver': SCHEMA_VERSION}
    link_given = [False]

    def common(part, seq, first, sides, shape=None):
        v = dict(base, gs_part=part, gs_seq=seq, gs_first=first, gs_sides=sides, gs_shape=shape)
        if not link_given[0]:
            v['gs_link'] = q; link_given[0] = True
        return v

    def geom_line(pts, modes):
        return QgsGeometry.fromPolylineXY(K._xy(densify(pts, modes, tol) if geometry == 'gis' else pts))

    def geom_ring(pts, modes):
        return K._xy(densify(pts, modes, tol) if geometry == 'gis' else pts)

    pstyle, sstyle = {}, {}
    for st in info['styles']:
        tgt = pstyle if st['on'] == 'points' else sstyle
        for i in range(st['from'], st['to'] + 1):
            tgt[i] = st
    vertices, area_sides = [], []                # area_sides: (side index, a, b, mode, area gs_part)

    if info.get('cell'):                         # a link that shares its code's whole cell
        from . import grids
        g = grids.cell_ring_geometry(info['cell'])
        _add(L['areas'], g, dict(common(0, 0, 0, 'L' * (len(g.asPolygon()[0]) - 1), K.gs.cells.query(info['cell'])),
                                 **_style_of(None)))
        vertices = [tuple(d['point'])]
    elif info.get('ellipse'):                    # an ellipse round the link's point
        from . import corridor
        ring = corridor.ellipse_ring(d['point'], info['ellipse'])
        core = next(p for p in q.split('&') if re.match(r'^(b64|hphex|hp64|rhealpix)', p))
        _add(L['areas'], QgsGeometry.fromPolygonXY([K._xy(ring)]),
             dict(common(0, 0, 0, 'L' * (len(ring) - 1), core + '&ell=' + info['ellipse']['text']), **_style_of(None)))
        vertices = [tuple(d['point'])]
    elif 'point' in d:
        vertices = [tuple(d['point'])]
        st = pstyle.get(0)
        _add(L['points'], QgsGeometry.fromPointXY(K._xy(vertices)[0]),
             dict(common(0, 0, 0, ''), label=info['labels'].get(0), marker=('#' + st['colour']) if st else None,
                  marker_sz=st.get('width') if st else None))
    elif 'shape' in d:
        ring = K.shape_ring(q)
        core = next((p for p in q.split('&') if re.match(r'^(b64[odrc]*|hphex[odrcj]*|hp64[odrcj]*)=', p)), q.split('&')[0])
        _add(L['areas'], QgsGeometry.fromPolygonXY([K._xy(ring)]),
             dict(common(0, 0, 0, 'L' * (len(ring) - 1), core), **_style_of(None)))
        vertices = [tuple(d['centre'])]
    else:
        idx, part = 0, 0
        groups = d['groups']
        k = 0
        while k < len(groups):
            g = groups[k]
            pts = K._unwrap(g['pts'])
            n = len(pts)
            modes = list(g['modes'][:max(0, n - 1)]) + ['G'] * max(0, n - 1 - len(g['modes']))
            if n == 1:
                st = pstyle.get(idx)
                _add(L['points'], QgsGeometry.fromPointXY(K._xy(pts)[0]),
                     dict(common(k, 0, idx, ''), label=info['labels'].get(idx),
                          marker=('#' + st['colour']) if st else None, marker_sz=st.get('width') if st else None))
                vertices += pts; idx += 1; k += 1
            elif n >= 4 and tuple(g['pts'][0]) == tuple(g['pts'][-1]):
                rings, sides, first, part0 = [pts], [''.join(modes)], idx, k
                ring_sides = [(idx + i, pts[i], pts[i + 1], modes[i]) for i in range(n - 1)]
                vertices += pts; idx += n; k += 1
                while k < len(groups) and groups[k]['hole']:
                    h = groups[k]
                    hp = K._unwrap(h['pts'], pts[0][1])
                    hm = list(h['modes'][:max(0, len(hp) - 1)]) + ['G'] * max(0, len(hp) - 1 - len(h['modes']))
                    rings.append(hp); sides.append(''.join(hm))
                    ring_sides += [(idx + i, hp[i], hp[i + 1], hm[i]) for i in range(len(hp) - 1)]
                    vertices += hp; idx += len(hp); k += 1
                styles = {sstyle.get(s[0]) and K._style_key(sstyle[s[0]]) for s in ring_sides}
                uniform = len(styles) == 1
                st = sstyle.get(ring_sides[0][0]) if uniform else None
                _add(L['areas'], QgsGeometry.fromPolygonXY([geom_ring(r, list(sides[j])) for j, r in enumerate(rings)]),
                     dict(common(part0, 0, first, '|'.join(sides)), **_style_of(st, SIDE_PX)))
                if not uniform:
                    area_sides += ring_sides
            else:
                # a line: one section per run of sides with one style
                def key(i, base=idx):
                    st = sstyle.get(base + i)
                    return K._style_key(st) if st else None
                start, seq = 0, 0
                for i in range(1, n):                      # vertex i ends side i-1
                    if i == n - 1 or key(i) != key(i - 1):
                        sec_modes = modes[start:i]
                        _add(L['lines'], geom_line(pts[start:i + 1], sec_modes),
                             dict(common(k, seq, idx + start, ''.join(sec_modes)), **_style_of(sstyle.get(idx + start), SIDE_PX)))
                        start, seq = i, seq + 1
                vertices += pts; idx += n; k += 1
            part += 1
    out['vertices'] = vertices

    # marks: labels and coloured vertices of lines and areas
    point_idx = set()
    for f in L['points'].getFeatures():
        point_idx.add(f['gs_first'])
    want = sorted(i for i in (set(info['labels']) | set(pstyle)) if i < len(vertices) and i not in point_idx)
    if want:                                     # a circle's, rectangle's or graticule's vertex 0 is its centre
        m = _layer('Point', '%s marks' % title, MARK_FIELDS, 'marks')
        for i in want:
            st = pstyle.get(i)
            _add(m, QgsGeometry.fromPointXY(K._xy([vertices[i]])[0]),
                 dict(gs_id=gid, gs_index=i, label=info['labels'].get(i), marker=('#' + st['colour']) if st else None,
                      marker_sz=st.get('width') if st else None, dash=bool(st and st.get('dash')), gs_ver=SCHEMA_VERSION))
        out['marks'] = m

    # edges: an area's differently coloured stretches of outline
    runs = []
    for s in area_sides:
        st = sstyle.get(s[0])
        if not st:
            continue
        if runs and runs[-1]['to'] == s[0] - 1 and K._style_key(runs[-1]['st']) == K._style_key(st):
            runs[-1]['to'] = s[0]; runs[-1]['pts'].append(s[2]); runs[-1]['modes'].append(s[3])
        else:
            runs.append({'from': s[0], 'to': s[0], 'st': st, 'pts': [s[1], s[2]], 'modes': [s[3]]})
    if runs:
        e = _layer('LineString', '%s edges' % title, EDGE_FIELDS, 'edges')
        for r in runs:
            _add(e, geom_line(r['pts'], r['modes']),
                 dict(gs_id=gid, gs_from=r['from'], gs_to=r['to'], gs_sides=''.join(r['modes']), gs_ver=SCHEMA_VERSION,
                      **_style_of(r['st'], SIDE_PX)))
        out['edges'] = e

    if info.get('within'):                       # every place within a distance of the shape
        from . import corridor
        w = _layer('MultiPolygon', '%s %s' % (title, corridor.describe_within(info['within'])), WITHIN_FIELDS, 'within')
        g = corridor.of_link(info)
        g.convertToMultiType()
        _add(w, g, dict(gs_id=gid, gs_within=info['within']['text'], within_m=info['within']['m'], gs_ver=SCHEMA_VERSION))
        out['within'] = w

    for key in ('areas', 'lines', 'points'):
        out[key] = L[key] if L[key].featureCount() else None
    for key in ('areas', 'lines', 'points', 'marks', 'edges', 'within'):
        if out[key] is not None:
            out[key].updateExtents()
            style_layer(out[key], key, editable=(geometry == 'editable'), tol=tol)
    return out


# ── symbols ─────────────────────────────────────────────────────────────
def style_layer(lyr, role, editable=False, tol=DEFAULT_TOLERANCE_M):
    """Symbols as the app draws them, from the layer's own fields, so they work
    without the plugin. Only editable geometry with a side that departs from
    its chord by more than tol draws through geosonify_display()."""
    from qgis.core import (QgsLineSymbol, QgsFillSymbol, QgsMarkerSymbol, QgsSingleSymbolRenderer, QgsProperty,
                           QgsGeometryGeneratorSymbolLayer, QgsPalLayerSettings, QgsVectorLayerSimpleLabeling,
                           QgsTextFormat, QgsTextBufferSettings)
    from qgis.PyQt.QtGui import QColor
    mm = K.PX_MM
    colour = 'coalesce("stroke", \'#800080\')'
    width = 'if("stroke" is null, %d, coalesce("stroke_w", %d)) * %.6f'
    dash = 'if("dash", \'dash\', \'solid\')'
    generator = editable and role in ('areas', 'lines', 'edges') and _any_drawing(lyr, tol)
    if role == 'within':
        lyr.setRenderer(QgsSingleSymbolRenderer(QgsFillSymbol.createSimple({'color': '128,0,128,70', 'outline_style': 'no'})))
    elif role in ('lines', 'edges'):
        sub = QgsLineSymbol.createSimple({'line_color': '128,0,128,255', 'line_width': str(LINE_PX * mm),
                                          'line_width_unit': 'MM', 'capstyle': 'round', 'joinstyle': 'round'})
        sl = sub.symbolLayer(0)
        sl.setDataDefinedProperty(C.P_STROKE_COLOR, QgsProperty.fromExpression(colour))
        sl.setDataDefinedProperty(C.P_STROKE_WIDTH, QgsProperty.fromExpression(width % (LINE_PX if role == 'lines' else SIDE_PX, SIDE_PX, mm)))
        sl.setDataDefinedProperty(C.P_STROKE_STYLE, QgsProperty.fromExpression(dash))
        if generator:
            gen = QgsGeometryGeneratorSymbolLayer.create({'geometryModifier': 'geosonify_display($geometry, "gs_sides")',
                                                          'SymbolType': 'Line'})
            gen.setSubSymbol(sub)
            sym = QgsLineSymbol(); sym.changeSymbolLayer(0, gen)
        else:
            sym = sub
        lyr.setRenderer(QgsSingleSymbolRenderer(sym))
    elif role == 'areas':
        sub = QgsFillSymbol.createSimple({'color': '128,0,128,77', 'outline_color': '128,0,128,255',
                                          'outline_width': str(AREA_OUTLINE_PX * mm), 'outline_width_unit': 'MM'})
        sl = sub.symbolLayer(0)
        sl.setDataDefinedProperty(C.P_STROKE_COLOR, QgsProperty.fromExpression(colour))
        sl.setDataDefinedProperty(C.P_STROKE_WIDTH, QgsProperty.fromExpression(width % (AREA_OUTLINE_PX, SIDE_PX, mm)))
        sl.setDataDefinedProperty(C.P_STROKE_STYLE, QgsProperty.fromExpression(dash))
        if generator:
            gen = QgsGeometryGeneratorSymbolLayer.create({'geometryModifier': 'geosonify_display($geometry, "gs_sides")',
                                                          'SymbolType': 'Fill'})
            gen.setSubSymbol(sub)
            sym = QgsFillSymbol(); sym.changeSymbolLayer(0, gen)
        else:
            sym = sub
        lyr.setRenderer(QgsSingleSymbolRenderer(sym))
    elif role in ('points', 'marks'):
        plain = role == 'points'
        sym = QgsMarkerSymbol.createSimple({'name': 'circle', 'color': '128,0,128,255' if plain else '255,255,255,242',
                                            'outline_color': '255,255,255,255' if plain else '31,41,55,255',
                                            'size': str((12 if plain else 6) * mm), 'outline_width': str(1.5 * mm)})
        sl = sym.symbolLayer(0)
        sl.setDataDefinedProperty(C.P_FILL_COLOR, QgsProperty.fromExpression(
            'coalesce("marker", \'%s\')' % ('#800080' if plain else '#ffffff')))
        if not plain:
            sl.setDataDefinedProperty(C.P_STROKE_COLOR, QgsProperty.fromExpression('coalesce("marker", \'#1f2937\')'))
        sl.setDataDefinedProperty(C.P_SIZE, QgsProperty.fromExpression(
            'if("marker" is null, %d, 2 * max(4, coalesce("marker_sz", 2) + 3)) * %.6f' % (12 if plain else 6, mm)))
        lyr.setRenderer(QgsSingleSymbolRenderer(sym))
        pal = QgsPalLayerSettings(); pal.fieldName = 'label'
        try:
            pal.placement = C.AROUND_POINT
        except Exception:
            pass
        fmt = QgsTextFormat(); fmt.setSize(10); fmt.setColor(QColor('#111827'))
        buf = QgsTextBufferSettings(); buf.setEnabled(True); buf.setSize(1.0); buf.setColor(QColor('white'))
        fmt.setBuffer(buf); pal.setFormat(fmt)
        lyr.setLabeling(QgsVectorLayerSimpleLabeling(pal)); lyr.setLabelsEnabled(True)


def _any_drawing(lyr, tol):
    for f in lyr.getFeatures():
        g = f.geometry()
        sides = str(f['gs_sides'] or '')
        if g is None or g.isEmpty() or not re.search('[GR]', sides):
            continue
        rings = g.asPolygon() if QgsWkbTypes.geometryType(g.wkbType()) == C.POLYGON else [g.asPolyline()]
        for k, r in enumerate(rings):
            modes = K.split_sides(sides, len(rings))[k]
            if needs_drawing([(p.y(), p.x()) for p in r], modes, tol):
                return True
    return False


# ── reading features ────────────────────────────────────────────────────
def _has(layer, name):
    try:
        return layer.fields().indexOf(name) >= 0
    except Exception:
        return False


def role_of(layer):
    """'marks', 'edges', 'within' (a link's corridor), 'gs' (a geometry layer of this schema), 'cells' (grid
    cells, from the Processing tools), 'app' (the app's GeoJSON export, old field names), or 'plain'."""
    if _has(layer, 'gs_index'):
        return 'marks'
    if _has(layer, 'gs_from'):
        return 'edges'
    if _has(layer, 'gs_within'):
        return 'within'
    if _has(layer, 'gs_id'):
        return 'gs'
    if _has(layer, 'gs_code') and _has(layer, 'gs_grid'):
        return 'cells'
    if _has(layer, 'geosonify_link') or _has(layer, 'geosonify_sides') or _has(layer, 'geosonify_index'):
        return 'app'
    return 'plain'


class Styler:
    """A feature's style: as drawn ('map'), from its fields ('fields'), or none."""
    def __init__(self, mode):
        self.mode = mode
        self.ctx = {}

    def start(self, layer):
        if self.mode != 'map' or layer.renderer() is None or id(layer) in self.ctx:
            return
        from qgis.core import QgsRenderContext, QgsExpressionContext, QgsExpressionContextUtils
        ctx = QgsRenderContext()
        ec = QgsExpressionContext(); ec.appendScopes(QgsExpressionContextUtils.globalProjectLayerScopes(layer))
        ctx.setExpressionContext(ec)
        try:
            layer.renderer().startRender(ctx, layer.fields())
            self.ctx[id(layer)] = (layer, ctx)
        except Exception:
            pass

    def stop(self):
        for layer, ctx in self.ctx.values():
            try:
                layer.renderer().stopRender(ctx)
            except Exception:
                pass
        self.ctx = {}

    def style(self, layer, f, kind, fields_only=False):
        """kind: 'side' (a line's or outline's sides) or 'point'. fields_only for
        features whose fields say what they are meant to look like (the app's
        GeoJSON export, opened with QGIS's own random colours)."""
        if self.mode == 'none':
            return None
        if self.mode == 'map' and id(layer) in self.ctx and not fields_only:
            st = self._drawn(layer, f, kind, self.ctx[id(layer)][1])
            if st is not False:
                return st
        return field_style(f, kind)

    def _drawn(self, layer, f, kind, ctx):
        try:
            ctx.expressionContext().setFeature(f)
            sym = layer.renderer().symbolForFeature(f, ctx)
            if sym is None:
                return None
            sl = None
            while True:
                sl = next((sym.symbolLayer(i) for i in range(sym.symbolLayerCount())
                           if sym.symbolLayer(i).enabled()), None)
                if sl is not None and sl.layerType() == 'GeometryGenerator' and sl.subSymbol() is not None:
                    sym = sl.subSymbol(); continue
                break
            if sl is None:
                return None
            ec = ctx.expressionContext()
            props = sl.dataDefinedProperties()

            def dd(key, getter, default):
                p = props.property(key)
                if p and p.isActive():
                    v, ok = getter(p, ec, default)
                    return v if ok else default
                return default
            t = sym.type()
            if t == C.SYMBOL_FILL:
                pen = sl.strokeStyle() if hasattr(sl, 'strokeStyle') else C.SOLID
                col = dd(C.P_STROKE_COLOR, lambda p, e, d: p.valueAsColor(e, d), sl.strokeColor()) \
                    if pen != C.NO_PEN and hasattr(sl, 'strokeColor') else sym.color()
                w = dd(C.P_STROKE_WIDTH, lambda p, e, d: p.valueAsDouble(e, d), sl.strokeWidth()) \
                    if hasattr(sl, 'strokeWidth') else None
                unit = sl.strokeWidthUnit() if hasattr(sl, 'strokeWidthUnit') else C.MM
                style = dd(C.P_STROKE_STYLE, lambda p, e, d: p.valueAsString(e, d), 'solid')
                dash = (pen not in (C.SOLID, C.NO_PEN)) or style not in ('solid', 'no', '')
                default = (K.SHAPE_COLOUR[1:], AREA_OUTLINE_PX)
            elif t == C.SYMBOL_LINE:
                col = dd(C.P_STROKE_COLOR, lambda p, e, d: p.valueAsColor(e, d), sl.color())
                w = dd(C.P_STROKE_WIDTH, lambda p, e, d: p.valueAsDouble(e, d), sl.width() if hasattr(sl, 'width') else sym.width())
                unit = sl.widthUnit() if hasattr(sl, 'widthUnit') else sym.outputUnit()
                style = dd(C.P_STROKE_STYLE, lambda p, e, d: p.valueAsString(e, d), 'solid')
                pen = sl.penStyle() if hasattr(sl, 'penStyle') else C.SOLID
                dash = (pen not in (C.SOLID, C.NO_PEN)) or style not in ('solid', 'no', '')
                default = (K.SHAPE_COLOUR[1:], LINE_PX)
            else:
                col = dd(C.P_FILL_COLOR, lambda p, e, d: p.valueAsColor(e, d), sl.color() if hasattr(sl, 'color') else sym.color())
                hexc = col.name()[1:].lower()
                if hexc in (K.SHAPE_COLOUR[1:], 'ffffff'):
                    return None
                return {'colour': hexc, 'width': K._width_px(_val(f, 'marker_sz')), 'dash': False}
            px = None
            if w is not None:
                if unit == C.MM:
                    px = w / K.PX_MM
                elif unit == C.PIXELS:
                    px = w
                elif unit == C.POINTS:
                    px = w * 96 / 72
            hexc = col.name()[1:].lower()
            px = K._width_px(px)
            if hexc == default[0] and not dash and (px is None or abs(px - default[1]) < 0.26):
                return None
            if px is not None and abs(px - SIDE_PX) < 0.26:
                px = None                              # the app's own width for a coloured side
            return {'colour': hexc, 'width': px, 'dash': bool(dash)}
        except Exception:
            return False


def _val(f, *names):
    for n in names:
        v = K._val(f, n)
        if v is not None:
            return v
    return None


def field_style(f, kind):
    """Style from fields: this schema's, the app's GeoJSON names, or the old plugin's."""
    if kind == 'point':
        col = _val(f, 'marker', 'marker-color')
        w = _val(f, 'marker_sz', 'marker-size')
    else:
        col = _val(f, 'stroke')
        w = _val(f, 'stroke_w', 'stroke-width')
    c = K.hex_colour(col) if col else None
    if not c:
        return None
    w = K._width_px(w)
    if kind == 'side' and w is not None and abs(w - SIDE_PX) < 0.26:
        w = None
    return {'colour': c, 'width': w, 'dash': K._truthy(_val(f, 'dash'))}


# ── collecting a selection ──────────────────────────────────────────────
class _Links:
    """gs_id -> the decoded link, found in any of the given layers."""
    def __init__(self, layers):
        self.layers = [l for l in layers if _has(l, 'gs_id') and _has(l, 'gs_link')]
        self.cache = {}

    def get(self, gid):
        if gid in self.cache:
            return self.cache[gid]
        found = None
        for l in self.layers:
            req = QgsFeatureRequest().setFilterExpression('"gs_id" = \'%s\' AND "gs_link" IS NOT NULL' % gid.replace("'", "''"))
            for f in l.getFeatures(req):
                found = str(f['gs_link']); break
            if found:
                break
        dec = None
        if found:
            try:
                dec = K.gs.decode_link(found)
            except Exception:
                try:
                    dec = K.gs.private.decode_link(found)
                except Exception:
                    dec = None
        if dec is not None and 'groups' in dec:
            flat, starts, base = [], [], 0
            for g in dec['groups']:
                starts.append(base); flat += K._unwrap(g['pts']); base += len(g['pts'])
            dec = {'groups': dec['groups'], 'starts': starts, 'flat': flat, 'query': found}
        elif dec is not None:
            dec = {'other': dec, 'query': found}
        self.cache[gid] = dec
        return dec


def _feature_rings(g):
    """A WGS84 geometry's lines or rings as [(lat, lon)] lists, and its kind."""
    t = QgsWkbTypes.geometryType(g.wkbType())
    multi = g.isMultipart()
    if t == C.POINT:
        return 'point', [[(p.y(), p.x())] for p in (g.asMultiPoint() if multi else [g.asPoint()])]
    if t == C.LINE:
        return 'line', [[(p.y(), p.x()) for p in line] for line in (g.asMultiPolyline() if multi else [g.asPolyline()])]
    if t == C.POLYGON:
        return 'area', [[[(p.y(), p.x()) for p in r] for r in poly] for poly in (g.asMultiPolygon() if multi else [g.asPolygon()])]
    return None, []


def _matches(have, want, modes, tol):
    """The link's own vertices (want) all in have, in order, and every other
    vertex of have on its side as it runs (within tol)."""
    j, pos = 0, []
    for w in want:
        while j < len(have) and K._approx_m(have[j], (w[0], K._near(w[1], have[j][1]))) > SAME_M:
            j += 1
        if j >= len(have):
            return False
        pos.append(j); j += 1
    if pos[0] != 0 or pos[-1] != len(have) - 1:
        return False
    for k in range(len(pos) - 1):
        for x in have[pos[k] + 1:pos[k + 1]]:
            if _off_side(x, want[k], want[k + 1], modes[k] if k < len(modes) else 'G') > tol + SAME_M:
                return False
    return True


def _off_side(x, a, b, mode):
    """Roughly how far x is from side a -> b as it runs (metres)."""
    best = None
    lo, hi = 0.0, 1.0
    for _ in range(3):                                  # coarse to fine search along the side
        n = 16
        cands = [lo + (hi - lo) * i / n for i in range(n + 1)]
        ds = [(K._approx_m(x, (p[0], K._near(p[1], x[1]))), c) for c in cands for p in [true_point(a, b, mode, c)]]
        d, c = min(ds)
        best = d if best is None else min(best, d)
        step = (hi - lo) / n
        lo, hi = max(0.0, c - step), min(1.0, c + step)
    return best


def _source_groups(rings_src, kind, crs, sides, tol, notes):
    """A changed or ordinary feature's geometry (in its own CRS) to groups,
    its sides straight in that CRS: lin (L) in latitude and longitude; geodesic,
    with points added where a straight side of the projection departs from
    the geodesic by more than tol, in a projected CRS."""
    xf = QgsCoordinateTransform(crs, K.WGS84, QgsProject.instance().transformContext())
    geographic = crs.isGeographic()
    mode = 'L' if (sides == 'linear' or (sides == 'auto' and geographic)) else 'G'
    reinterpret = sides in ('linear', 'geodesic')

    def to_ll(p):
        q = xf.transform(QgsPointXY(p[1], p[0]))
        return (q.y(), q.x())

    def line(src):
        if mode == 'L':
            out = [to_ll(src[0])]
            for i in range(len(src) - 1):
                out += _split_wide(src[i], src[i + 1], to_ll, geographic)
            return K._unwrap(out), [mode] * (len(out) - 1)
        if geographic or reinterpret:
            out = [to_ll(p) for p in src]
            return K._unwrap(out), [mode] * (len(out) - 1)
        out = [to_ll(src[0])]
        added = 0
        for i in range(len(src) - 1):
            seg = _split_projected(src[i], src[i + 1], to_ll, tol)
            added += len(seg) - 1
            out += seg
        if added and notes is not None:
            notes.append('added %d point%s where straight sides in %s would otherwise run more than %.1f m from '
                          'their geodesics' % (added, '' if added == 1 else 's', crs.authid() or 'the layer\'s system', tol))
        out = K._unwrap(out)
        return out, ['G'] * (len(out) - 1)

    groups = []
    if kind == 'point':
        for r in rings_src:
            groups.append({'pts': [to_ll(r[0])], 'modes': [], 'hole': False})
    elif kind == 'line':
        for r in rings_src:
            if len(r) >= 2:
                pts, modes = line(r)
                groups.append({'pts': pts, 'modes': modes, 'hole': False})
    elif kind == 'area':
        for poly in rings_src:
            for k, r in enumerate(poly):
                if len(r) >= 4:
                    pts, modes = line(r)
                    groups.append({'pts': pts, 'modes': modes, 'hole': k > 0})
    return groups


def _split_wide(p, q, to_ll, degrees, depth=0):
    """[points after p up to q] in lat/lon, with midpoints added to a side that
    runs the long way round the world: a link's side goes the short way, so one
    of 180 degrees or more needs points between to say which way it went.
    degrees: p and q are themselves latitude and longitude, so their longitudes
    say how wide the side is, at any latitude."""
    a, b = to_ll(p), to_ll(q)
    if depth < 6:
        mid = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        m, bl = to_ll(mid), K._near(b[1], a[1])
        if abs(q[1] - p[1]) > 150 if degrees else abs(bl - a[1]) > 150 or (abs(q[1] - p[1]) > 1e-9 and abs(a[0]) < 89.9 and abs(b[0]) < 89.9
                                    and abs(K._near(m[1], (a[1] + bl) / 2) - (a[1] + bl) / 2) > 90):
            return _split_wide(p, mid, to_ll, degrees, depth + 1) + _split_wide(mid, q, to_ll, degrees, depth + 1)
    return [b]


def _split_projected(p, q, to_ll, tol, depth=0):
    """[points after p up to q] in lat/lon, with midpoints of the straight
    projected segment added while its geodesic departs from it by more than tol
    (at a quarter, half and three quarters along)."""
    a, b = to_ll(p), to_ll(q)
    if depth < 14:
        mid_src = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)

        def off(f):
            m, g = to_ll((p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1]))), true_point(a, b, 'G', f)
            return K._approx_m(m, (g[0], K._near(g[1], m[1])))
        if any(off(f) > tol for f in BENDS):
            return _split_projected(p, mid_src, to_ll, tol, depth + 1) + _split_projected(mid_src, q, to_ll, tol, depth + 1)
    return [b]


def collect(selection, context_layers=(), styling='map', sides='auto', tol=DEFAULT_TOLERANCE_M, notes=None,
            join_m=JOIN_M):
    """[(layer, features)] to {'groups', 'labels', 'styles', 'core', 'features', 'layers', 'restored', 'changed'}.
    context_layers: other layers to look in for links (gs_link), marks and edges."""
    notes = notes if notes is not None else []
    layers_all = list({id(l): l for l in [s[0] for s in selection] + list(context_layers)}.values())
    links = _Links(layers_all)
    styler = Styler(styling)
    items, ann = [], []
    gids_selected = []
    # A corridor selected with the shape it belongs to travels as within=; on its
    # own it is an area like any other.
    shapes = {_val(f, 'gs_id') for l, fs in selection if role_of(l) == 'gs' for f in fs}
    for layer, feats in selection:
        role = role_of(layer)
        if role == 'within':
            feats = [f for f in feats if _val(f, 'gs_id') not in shapes]
            role = 'plain'
        styler.start(layer)
        xf = QgsCoordinateTransform(layer.crs(), K.WGS84, QgsProject.instance().transformContext())
        for f in feats:
            if role in ('marks', 'edges') or (role == 'app' and K._is_annotation(f)):
                ann.append((layer, f)); continue
            g0 = f.geometry()
            if g0 is None or g0.isEmpty():
                continue
            g0 = K._plain(g0)
            kind, rings_src = _feature_rings(g0)
            if kind is None:
                continue
            g = QgsGeometry(g0); g.transform(xf)
            _, rings = _feature_rings(g)
            item = {'layer': layer, 'f': f, 'kind': kind, 'gid': None, 'part': None, 'seq': 0, 'orig': None}
            if role == 'gs':
                item.update(gid=_val(f, 'gs_id'), part=_val(f, 'gs_part'), seq=_val(f, 'gs_seq') or 0)
                if item['gid'] and item['gid'] not in gids_selected:
                    gids_selected.append(item['gid'])
                restored = _restore(f, kind, rings, links.get(item['gid']) if item['gid'] else None, tol)
                if restored:
                    item['groups'], item['orig'], item['core'] = restored
            elif role == 'cells' and kind == 'area':
                restored = _restore_cell(str(_val(f, 'gs_code') or ''), str(_val(f, 'gs_grid') or ''), rings)
                if restored:
                    item['groups'], item['orig'], item['core'] = restored
            elif role == 'app' and _val(f, 'geosonify_link'):
                restored = K._link_groups_if_unchanged(str(_val(f, 'geosonify_link')),
                                                       [{'pts': r, 'modes': [], 'hole': False} for r in
                                                        (rings if kind != 'area' else [x for p in rings for x in p])])
                if restored:
                    item['groups'] = restored
            if 'groups' not in item:
                if role == 'gs':
                    item['groups'] = _changed_groups(f, kind, rings, sides)
                    item['changed'] = True
                else:
                    item['groups'] = _source_groups(rings_src, kind, layer.crs(), sides, tol, notes)
            item['style'] = styler.style(layer, f, 'point' if kind == 'point' else 'side', fields_only=(role == 'app'))
            if role == 'gs':
                item['label'] = str(_val(f, 'label')) if kind == 'point' and _val(f, 'label') is not None else None
            elif role == 'app':
                item['label'] = None
            else:
                v = _val(f, 'label', 'name', 'Name', 'NAME', 'title', 'Title')
                item['label'] = str(v) if v is not None else None
            if item['groups']:
                items.append(item)

    # annotations of the selected links, from the context layers
    seen = {id(f) for _, f in ann}
    for layer in layers_all:
        if role_of(layer) in ('marks', 'edges') and gids_selected:
            styler.start(layer)
            expr = '"gs_id" IN (%s)' % ','.join("'%s'" % g.replace("'", "''") for g in gids_selected)
            for f in layer.getFeatures(QgsFeatureRequest().setFilterExpression(expr)):
                if id(f) not in seen:
                    ann.append((layer, f))

    within = _within(layers_all, gids_selected, items, notes)

    # order: features of one link in link order, others as selected
    order = []
    for it in items:
        key = it['gid']
        if key not in [o[0] for o in order]:
            order.append((key, len(order)))
    rank = {k: i for k, i in order}
    items.sort(key=lambda it: (rank[it['gid']], it['part'] if it['part'] is not None else 0, it['seq'] or 0)
               if it['gid'] else (rank[None], 0, 0))

    # one unchanged circle, rectangle or graticule: its own form
    cell = len(items) == 1 and bool(items[0].get('core'))
    if len(items) == 1 and items[0].get('core') and (not ann or cell):
        labels = {}
        if cell:                                            # the label of a cell, ellipse, circle… is on its centre, vertex 0
            own = str(items[0]['label'] or '')
            labels = {0: str(_val(f, 'label')) for l, f in ann if _val(f, 'gs_index') == 0 and _val(f, 'label') is not None}
            if own and not labels:
                labels = {0: own[:60]}
            styler.stop()
        return {'core': items[0]['core'], 'groups': items[0]['groups'], 'labels': labels, 'styles': [], 'within': within, 'features': 1,
                'layers': 1, 'restored': 1, 'changed': 0}

    # join consecutive sections of one line
    joined = []
    for it in items:
        prev = joined[-1] if joined else None
        if (prev and it['kind'] == 'line' and prev['kind'] == 'line' and it['gid'] and it['gid'] == prev['gid']
                and it['part'] == prev['part'] and it['seq'] == prev['seq_last'] + 1 and len(it['groups']) == 1
                and len(prev['groups'][-1]['pts']) > 1):
            a, b = prev['groups'][-1], it['groups'][0]
            if prev['orig_last'] is not None and it['orig'] is not None and prev['orig_last'][-1][-1] == it['orig'][0][0]:
                ok = True
            else:
                ok = K._approx_m(a['pts'][-1], (b['pts'][0][0], K._near(b['pts'][0][1], a['pts'][-1][1]))) <= join_m
            if ok:
                a['pts'] = a['pts'] + b['pts'][1:]
                a['modes'] = a['modes'] + b['modes']
                prev['side_styles'] += [it['style']] * len(b['modes'])
                if prev['orig_last'] is not None and it['orig'] is not None:
                    prev['orig_last'][-1] = prev['orig_last'][-1] + it['orig'][0][1:]
                else:
                    prev['orig_last'] = None
                prev['seq_last'] = it['seq']
                prev['n'] += 1
                continue
        it = dict(it)
        it['seq_last'] = it['seq']
        it['orig_last'] = [list(o) for o in it['orig']] if it['orig'] is not None else None
        it['side_styles'] = [it['style']] * sum(len(g['modes']) for g in it['groups'])
        it['n'] = 1
        joined.append(it)

    # number the vertices; map the link's own indices to the new ones
    groups, labels, pst, sst, idx_map, base = [], {}, {}, {}, {}, 0
    for it in joined:
        if it['label']:
            labels[base] = it['label'][:60]
        k_side = 0
        for gi, g in enumerate(it['groups']):
            n = len(g['pts'])
            if it['kind'] == 'point':
                if it['style']:
                    pst[base] = dict(it['style'])
            else:
                for i in range(n - 1):
                    st = it['side_styles'][k_side] if k_side < len(it['side_styles']) else it['style']
                    if st:
                        sst[base + i] = dict(st)
                    k_side += 1
            if it['orig_last'] is not None and gi < len(it['orig_last']):
                for i, old in enumerate(it['orig_last'][gi]):
                    idx_map[(it['gid'], old)] = base + i
            groups.append(g); base += n
    sides_ok = {i for i in range(base)}
    bound = _bind_annotations(ann, groups, idx_map, labels, pst, sst, styler)
    styler.stop()
    styles = []
    for r in K._merge_ranges(pst, set(range(base))):
        styles.append({'on': 'points', 'from': r['from'], 'to': r['to'], 'colour': K._short(r['st']['colour']),
                       'width': r['st'].get('width'), 'dash': r['st'].get('dash')})
    for r in K._merge_ranges(sst, sides_ok):
        styles.append({'on': 'sides', 'from': r['from'], 'to': r['to'], 'colour': K._short(r['st']['colour']),
                       'width': r['st'].get('width'), 'dash': r['st'].get('dash')})
    return {'groups': groups, 'labels': labels, 'styles': styles, 'annotations': bound, 'within': within,
            'features': len(items), 'layers': len({id(it['layer']) for it in items}),
            'restored': sum(1 for it in items if it['orig'] is not None), 'changed': sum(1 for it in items if it.get('changed'))}


def _changed_groups(f, kind, rings, sides):
    """An edited feature of this schema (already in latitude and longitude): its
    vertices as they stand, each ring keeping its side types if it still has as
    many sides, else straight in latitude and longitude as drawn."""
    stored = str(_val(f, 'gs_sides') or '').split('|')
    flat = rings if kind != 'area' else [r for poly in rings for r in poly]
    holes = [False] * len(flat) if kind != 'area' else [k > 0 for poly in rings for k in range(len(poly))]
    out = []
    for k, r in enumerate(flat):
        if kind == 'point':
            out.append({'pts': K._unwrap(r), 'modes': [], 'hole': False}); continue
        kept = list(stored[k]) if k < len(stored) and len(stored[k]) == len(r) - 1 and sides == 'auto' else \
            ['G' if sides == 'geodesic' else 'L'] * (len(r) - 1)
        pts, ms = [r[0]], []
        for a, b, m in zip(r, r[1:], kept):
            seg = _split_wide(a, b, lambda p: p, True) if m == 'L' else [b]
            pts += seg; ms += [m] * len(seg)
        r = K._unwrap(pts)
        out.append({'pts': r, 'modes': ms, 'hole': holes[k]})
    return out


def _restore(f, kind, rings, link, tol):
    """An unchanged feature's groups from its link: (groups, original indices
    per group, core parameter of a shape or None), or None if it has changed."""
    if not link:
        return None
    if 'other' in link:                                    # a point or a shape
        d = link['other']
        if kind == 'point' and 'point' in d and rings and len(rings) == 1:
            p = rings[0][0]
            if K._approx_m(p, (d['point'][0], K._near(d['point'][1], p[1]))) <= SAME_M:
                return [{'pts': [tuple(d['point'])], 'modes': [], 'hole': False}], [[0]], None
        shape = _val(f, 'gs_shape')
        if kind == 'area' and shape and '&ell=' in str(shape):
            return _restore_ellipse(str(shape), d, rings)
        if kind == 'area' and shape and str(shape).endswith('&cell'):
            return _restore_cell(str(shape), '', rings)
        if kind == 'area' and shape and 'shape' in d:
            try:
                ref = K.shape_ring(shape)
                now = rings[0][0]
                if len(ref) == len(now) and all(K._approx_m(r, (p[0], K._near(p[1], r[1]))) <= SAME_M for r, p in zip(ref, now)):
                    return [{'pts': K._unwrap(now), 'modes': ['L'] * (len(now) - 1), 'hole': False}], [list(range(len(now)))], shape
            except Exception:
                return None
        return None
    first = _val(f, 'gs_first')
    sides = str(_val(f, 'gs_sides') or '')
    if first is None:
        return None
    first = int(first)
    flat = link['flat']
    if kind == 'point':
        if not rings or len(rings) != 1 or first >= len(flat):
            return None
        p = rings[0][0]
        w = flat[first]
        if K._approx_m(p, (w[0], K._near(w[1], p[1]))) > SAME_M:
            return None
        return [{'pts': [w], 'modes': [], 'hole': False}], [[first]], None
    ring_sides = sides.split('|')
    feature_rings = rings if kind == 'line' else (rings[0] if len(rings) == 1 else None)
    if feature_rings is None or len(feature_rings) != len(ring_sides):
        return None
    out, origs, start = [], [], first
    for k, (have, ms) in enumerate(zip(feature_rings, ring_sides)):
        n = len(ms) + 1
        if start + n > len(flat):
            return None
        want = flat[start:start + n]
        have = K._unwrap(have)
        if kind == 'area' and len(have) > 2 and abs(want[-1][1] - want[0][1]) > 1e-9 and \
                K._approx_m(have[-1], have[-2]) <= SAME_M:
            have = have[:-1]                   # a ring round a pole: QGIS closed it again at its first longitude
        if not _matches(have, want, list(ms), tol):
            return None
        out.append({'pts': list(want), 'modes': list(ms), 'hole': kind == 'area' and k > 0})
        origs.append(list(range(start, start + n)))
        start += n
    return out, origs, None


def _within(layers, gids, items, notes):
    """The within= of the link whose shape is being copied, from its corridor
    layer (a visible one: context layers are the visible ones), or None."""
    found = {}
    for l in layers:
        if role_of(l) == 'within':
            for f in l.getFeatures():
                if _val(f, 'gs_id') in gids and _val(f, 'gs_within'):
                    found[_val(f, 'gs_id')] = str(_val(f, 'gs_within'))
    if not found:
        return None
    from . import corridor
    one = set(found.values())
    if len(one) == 1 and {it['gid'] for it in items} == set(found) and corridor.parse_within(next(iter(one))):
        return next(iter(one))
    notes.append('a link has one within= distance for everything in it, so the corridor was left out of this mixed selection')
    return None


def _restore_ellipse(shape, d, rings):
    from . import corridor
    core, _, v = shape.partition('&ell=')
    e = corridor.parse_ellipse(v)
    if not e or 'point' not in d or len(rings) != 1 or len(rings[0]) != 1:
        return None
    want, now = corridor.ellipse_ring(d['point'], e), rings[0][0]
    if len(want) != len(now) or any(K._approx_m(a, (b[0], K._near(b[1], a[1]))) > SAME_M for a, b in zip(want, now)):
        return None
    return [{'pts': K._unwrap(now), 'modes': ['L'] * (len(now) - 1), 'hole': False}], [list(range(len(now)))], shape


def _restore_cell(code, grid, rings):
    """A grid cell's own form (its link, with &cell) if the polygon is still that
    cell; rings as _feature_rings gives an area's."""
    from . import grids
    cells = K.gs.cells
    try:
        cell = cells.parse(code, grids.grid_name(grid))
        now = [poly[0] for poly in rings if len(poly) == 1]
        if len(now) != len(rings):
            return None
        for want in (cells.polygons(cell), [cells.ring(cell)]):
            if [len(r) for r in want] == [len(r) for r in now] and \
                    all(K._approx_m(a, (b[0], K._near(b[1], a[1]))) <= SAME_M for w, n in zip(want, now) for a, b in zip(w, n)):
                groups = [{'pts': K._unwrap(r), 'modes': ['L'] * (len(r) - 1), 'hole': False} for r in now]
                return groups, [list(range(len(r))) for r in now], cells.query(cell)
    except ValueError:
        pass
    return None


def _bind_annotations(ann, groups, idx_map, labels, pst, sst, styler):
    """Marks and edges to the new link's vertices: by (gs_id, index) through
    idx_map where the feature they belong to is unchanged, else by position."""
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
        out = []
        key = (round(la * 1e4), round(((lo + 180) % 360) * 1e4))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for i in cell.get((key[0] + dy, key[1] + dx), ()):
                    d = K._approx_m(verts[i], (la, K._near(lo, verts[i][1])))
                    if d <= K.MATCH_M:
                        out.append((d, i))
        out.sort()
        return out

    def pick(cands, prefer=()):
        if not cands:
            return None
        for want in prefer:
            for d, i in cands:
                if i == want and d <= cands[0][0] + 0.5:
                    return i
        return cands[0][1]

    n = 0
    xfs = {}
    for layer, f in ann:
        if id(layer) not in xfs:
            xfs[id(layer)] = QgsCoordinateTransform(layer.crs(), K.WGS84, QgsProject.instance().transformContext())
        gid = _val(f, 'gs_id')
        index = _val(f, 'gs_index', 'geosonify_index')
        if index is not None:                                         # a mark
            i = idx_map.get((gid, int(index))) if gid else None
            if i is None:
                g = K._plain(f.geometry()); g.transform(xfs[id(layer)])
                p = g.asPoint()
                i = pick(candidates(p.y(), p.x()), (int(index),) if not gid else ())
            if i is None:
                continue
            lab = _val(f, 'label', 'name')
            if lab is not None:
                labels[i] = str(lab)[:60]
            st = styler.style(layer, f, 'point', fields_only=role_of(layer) == 'app')
            if st:
                pst[i] = st
            n += 1
            continue
        st = styler.style(layer, f, 'side', fields_only=role_of(layer) == 'app')    # an edge or a colour run
        if not st:
            continue
        a, b = _val(f, 'gs_from'), _val(f, 'gs_to')
        done = False
        if gid and a is not None and b is not None:
            hits = 0
            for old in range(int(a), int(b) + 1):
                j, k2 = idx_map.get((gid, old)), idx_map.get((gid, old + 1))
                if j is not None and k2 == j + 1 and group_of[j] == group_of[k2]:
                    sst[j] = st; hits += 1
            done = hits > 0
            n += hits
        if done:
            continue
        g = K._plain(f.geometry()); g.transform(xfs[id(layer)])
        lines = g.asMultiPolyline() if g.isMultipart() else [g.asPolyline()]
        for line in lines:
            seq = []
            for p in line:
                prev = seq[-1] if seq else None
                i = pick(candidates(p.y(), p.x()), (prev, prev + 1, prev - 1) if prev is not None else ())
                if i is not None:
                    seq.append(i)
            for x, y in zip(seq, seq[1:]):
                if abs(x - y) == 1 and group_of[x] == group_of[y]:
                    sst[min(x, y)] = st; n += 1
    return n
