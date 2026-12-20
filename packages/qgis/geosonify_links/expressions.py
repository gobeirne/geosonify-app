"""
Expression functions (group "Geosonify"), for the field calculator, labels,
virtual fields, geometry generators and Processing:

  geosonify_link(geometry[, precision])   a link for a geometry in the layer's CRS
  geosonify_geometry(link)                a link's shapes as one geometry (EPSG:4326)
  geosonify_display(geometry, sides)      a geometry in EPSG:4326 with its geodesic (G)
                                          and rhumb (R) sides followed, for drawing
"""
from qgis.core import QgsExpression, QgsCoordinateReferenceSystem, QgsGeometry, qgsfunction

from . import core

NAMES = ('geosonify_link', 'geosonify_geometry', 'geosonify_display')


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


@qgsfunction(args=-1, group='Geosonify', register=False, usesgeometry=False, referenced_columns=[])
def geosonify_link(values, feature, parent, context):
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


@qgsfunction(args='auto', group='Geosonify', register=False, usesgeometry=False, referenced_columns=[])
def geosonify_geometry(link, feature, parent, context):
    """
    The places and shapes a Geosonify link holds, as one geometry in EPSG:4326
    (the link's own vertices).
    <h4>Syntax</h4>
    <p><b>geosonify_geometry</b>(<i>link</i>)</p>
    <h4>Example</h4>
    <p><b>geom_to_wkt(geosonify_geometry('https://geosonify.org/?b64=v-dzcFN-'))</b> → 'Point (172.58… -43.52…)'</p>
    """
    if link is None or str(link).strip() == '':
        return None
    try:
        return core.link_geometry(str(link))
    except Exception as e:
        parent.setEvalErrorString(str(e))
        return None


@qgsfunction(args='auto', group='Geosonify', register=False, usesgeometry=False, referenced_columns=[], handlesnull=True)
def geosonify_display(geom, sides, feature, parent, context):
    """
    A line or area in EPSG:4326 with points added along its geodesic and rhumb
    sides, so it draws as they run. Layers opened from a link draw through this.
    <h4>Syntax</h4>
    <p><b>geosonify_display</b>(<i>geometry</i>, <i>sides</i>)</p>
    <h4>Arguments</h4>
    <p><i>sides</i>: one letter per side, G geodesic, R rhumb, L straight in latitude and longitude;
    the rings of an area separated by |.</p>
    """
    if not isinstance(geom, QgsGeometry):
        return geom
    return core.display_geometry(geom, sides)


FUNCTIONS = (geosonify_link, geosonify_geometry, geosonify_display)


def register():
    for f in FUNCTIONS:
        if QgsExpression.isFunctionName(f.name()):
            QgsExpression.unregisterFunction(f.name())
        QgsExpression.registerFunction(f)


def unregister():
    for f in FUNCTIONS:
        QgsExpression.unregisterFunction(f.name())
