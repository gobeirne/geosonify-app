"""
Expression functions (group "Geosonify"), for the field calculator, labels,
virtual fields, geometry generators and Processing:

  geosonify_link(geometry[, precision])   a link for a geometry in the layer's CRS
  geosonify_geometry(link)                a link's shapes as one geometry (EPSG:4326)
  geosonify_display(geometry, sides)      a geometry in EPSG:4326 with its geodesic (G)
                                          and rhumb (R) sides followed, for drawing
"""
from qgis.core import QgsExpression, QgsExpressionFunction, QgsCoordinateReferenceSystem, QgsGeometry

from . import core

NAMES = ('geosonify_link', 'geosonify_geometry', 'geosonify_display')


class _Function(QgsExpressionFunction):
    """An expression function without the qgsfunction decorator, whose
    arguments changed between QGIS 3 and 4: what that decorator builds,
    written out."""
    def __init__(self, name, nargs, help_html, fn, handles_null=False):
        super().__init__(name, nargs, 'Geosonify', help_html)
        self._fn, self._null = fn, handles_null

    def func(self, values, context, parent, node):
        if not self._null and any(v is None or (hasattr(v, 'isNull') and v.isNull()) for v in values):
            return None
        try:
            return self._fn(list(values), context, parent)
        except Exception as e:
            parent.setEvalErrorString(str(e))
            return None

    def usesGeometry(self, node):
        return False

    def referencedColumns(self, node):
        return []

    def handlesNull(self):
        return self._null


def _layer_crs(context):
    try:
        v = context.variable('layer_crs') if context is not None else None
        if v:
            c = QgsCoordinateReferenceSystem(str(v))
            if c.isValid():
                return c
    except Exception:
        pass
    return core.WGS84


def _link(values, context, parent):
    """
    A Geosonify link for a geometry, read in the layer's coordinate system.
    <h4>Syntax</h4>
    <p><b>geosonify_link</b>(<i>geometry</i>[, <i>precision</i>])</p>
    <h4>Arguments</h4>
    <p><i>geometry</i>: the geometry, usually <code>$geometry</code>.<br>
    <i>precision</i>: Base64 grid levels, 7 (about 10 m) to 10 (about 2 cm); 8 (about 1.3 m) if left out.</p>
    <h4>Example</h4>
    <p><b>geosonify_link($geometry)</b> → 'https://geosonify.org/?b64d=…'</p>
    """
    if not values or values[0] is None:
        return None
    g = values[0]
    if not isinstance(g, QgsGeometry) or g.isEmpty():
        return None
    levels = None
    if len(values) > 1 and values[1] is not None:
        levels = int(values[1])
        if not 1 <= levels <= 19:
            parent.setEvalErrorString('precision must be 1..19 levels')
            return None
    try:
        return core.geometry_link(g, _layer_crs(context), levels=levels)
    except Exception as e:
        parent.setEvalErrorString(str(e))
        return None


def _geometry(values, context, parent):
    """
    The places and shapes a Geosonify link holds, as one geometry in EPSG:4326
    (the link's own vertices).
    <h4>Syntax</h4>
    <p><b>geosonify_geometry</b>(<i>link</i>)</p>
    <h4>Example</h4>
    <p><b>geom_to_wkt(geosonify_geometry('https://geosonify.org/?b64=v-dzcFN-'))</b> → 'Point (172.58… -43.52…)'</p>
    """
    link = values[0]
    if link is None or str(link).strip() == '':
        return None
    try:
        return core.link_geometry(str(link))
    except Exception as e:
        parent.setEvalErrorString(str(e))
        return None


def _display(values, context, parent):
    """
    A line or area in EPSG:4326 with points added along its geodesic and rhumb
    sides, so it draws as they run. Layers opened from a link draw through this.
    <h4>Syntax</h4>
    <p><b>geosonify_display</b>(<i>geometry</i>, <i>sides</i>)</p>
    <h4>Arguments</h4>
    <p><i>sides</i>: one letter per side, G geodesic, R rhumb, L straight in latitude and longitude;
    the rings of an area separated by |.</p>
    """
    geom, sides = (values + [None, None])[:2]
    if not isinstance(geom, QgsGeometry):
        return geom
    return core.display_geometry(geom, sides)


def _help(fn):
    return (fn.__doc__ or '').strip()


FUNCTIONS = (
    _Function('geosonify_link', -1, _help(_link), _link, handles_null=True),
    _Function('geosonify_geometry', 1, _help(_geometry), _geometry),
    _Function('geosonify_display', 2, _help(_display), _display, handles_null=True),
)


def register():
    for f in FUNCTIONS:
        if QgsExpression.isFunctionName(f.name()):
            QgsExpression.unregisterFunction(f.name())
        QgsExpression.registerFunction(f)


def unregister():
    for f in FUNCTIONS:
        QgsExpression.unregisterFunction(f.name())
