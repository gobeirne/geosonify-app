"""
Names that differ between QGIS 3 (Qt 5) and QGIS 4 (Qt 6).

QGIS 4 keeps only scoped enums (Qgis.GeometryType.Line, not
QgsWkbTypes.LineGeometry) and drops what QGIS 3 marked deprecated, while QGIS
3.34 does not have every scoped name yet. Each constant here is the first name
that exists, newest first, so the plugin runs on both.
"""
from qgis.core import (Qgis, QgsSymbolLayer, QgsProcessing, QgsProcessingParameterField, QgsFeatureSink,
                       QgsBlockingNetworkRequest, QgsProcessingParameterNumber, QgsProcessingParameterDefinition)
from qgis.PyQt.QtCore import Qt
from qgis.PyQt.QtNetwork import QNetworkRequest

try:                                            # Qt 6 moved QAction to QtGui
    from qgis.PyQt.QtGui import QAction         # noqa: F401
except ImportError:
    from qgis.PyQt.QtWidgets import QAction     # noqa: F401  (Qt 5)
from qgis.PyQt.QtWidgets import QLineEdit, QDialogButtonBox


def first(*paths):
    """The first of several dotted names (on their root objects) that exists."""
    for root, dotted in paths:
        obj = root
        try:
            for part in dotted.split('.'):
                obj = getattr(obj, part)
            return obj
        except AttributeError:
            continue
    raise AttributeError('none of %s' % ', '.join(d for _, d in paths))


# Geometry and symbols
LINE = Qgis.GeometryType.Line
POINT = Qgis.GeometryType.Point
POLYGON = Qgis.GeometryType.Polygon
WKB_MULTIPOINT = Qgis.WkbType.MultiPoint
WKB_MULTILINE = Qgis.WkbType.MultiLineString
WKB_MULTIPOLYGON = Qgis.WkbType.MultiPolygon
WKB_COLLECTION = Qgis.WkbType.GeometryCollection
SYMBOL_FILL = Qgis.SymbolType.Fill
SYMBOL_LINE = Qgis.SymbolType.Line
MM = Qgis.RenderUnit.Millimeters
PIXELS = Qgis.RenderUnit.Pixels
POINTS = Qgis.RenderUnit.Points


def _prop(name):
    return first((QgsSymbolLayer, 'Property.' + name), (QgsSymbolLayer, 'Property' + name))


P_STROKE_COLOR = _prop('StrokeColor')
P_FILL_COLOR = _prop('FillColor')
P_STROKE_WIDTH = _prop('StrokeWidth')
P_STROKE_STYLE = _prop('StrokeStyle')
P_SIZE = _prop('Size')
AROUND_POINT = first((Qgis, 'LabelPlacement.OrderedPositionsAroundPoint'))

# Messages
INFO = Qgis.MessageLevel.Info
WARNING = Qgis.MessageLevel.Warning
SUCCESS = Qgis.MessageLevel.Success

# Processing and network
SOURCE_VECTOR = first((Qgis, 'ProcessingSourceType.Vector'), (QgsProcessing, 'SourceType.TypeVector'), (QgsProcessing, 'TypeVector'))
SOURCE_ANY_GEOMETRY = first((Qgis, 'ProcessingSourceType.VectorAnyGeometry'),
                            (QgsProcessing, 'SourceType.TypeVectorAnyGeometry'), (QgsProcessing, 'TypeVectorAnyGeometry'))
FIELD_STRING = first((Qgis, 'ProcessingFieldParameterDataType.String'),
                     (QgsProcessingParameterField, 'DataType.String'), (QgsProcessingParameterField, 'String'))
FAST_INSERT = first((QgsFeatureSink, 'Flag.FastInsert'), (QgsFeatureSink, 'FastInsert'))
NUMBER_DOUBLE = first((Qgis, 'ProcessingNumberParameterType.Double'), (QgsProcessingParameterNumber, 'Type.Double'),
                      (QgsProcessingParameterNumber, 'Double'))
NUMBER_INTEGER = first((Qgis, 'ProcessingNumberParameterType.Integer'), (QgsProcessingParameterNumber, 'Type.Integer'),
                       (QgsProcessingParameterNumber, 'Integer'))
PARAM_ADVANCED = first((Qgis, 'ProcessingParameterFlag.Advanced'), (QgsProcessingParameterDefinition, 'Flag.FlagAdvanced'),
                       (QgsProcessingParameterDefinition, 'FlagAdvanced'))
NET_OK = first((QgsBlockingNetworkRequest, 'ErrorCode.NoError'), (QgsBlockingNetworkRequest, 'NoError'))

HTTP_STATUS = QNetworkRequest.Attribute.HttpStatusCodeAttribute

# Qt
SOLID = Qt.PenStyle.SolidLine
NO_PEN = Qt.PenStyle.NoPen
WAIT = Qt.CursorShape.WaitCursor
PASSWORD = QLineEdit.EchoMode.Password
NORMAL = QLineEdit.EchoMode.Normal
OK_CANCEL = QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel


# Field types: QMetaType from QGIS 3.38 (and only that in QGIS 4), QVariant before.
def _types():
    if Qgis.QGIS_VERSION_INT >= 33800:
        from qgis.PyQt.QtCore import QMetaType
        T = QMetaType.Type
        return T.QString, T.Int, T.Double, T.Bool, T.LongLong
    from qgis.PyQt.QtCore import QVariant
    return QVariant.String, QVariant.Int, QVariant.Double, QVariant.Bool, QVariant.LongLong


STRING, INT, DOUBLE, BOOL, LONGLONG = _types()


def exec_dialog(d):
    """QDialog.exec(): exec_() is gone in Qt 6."""
    return d.exec() if hasattr(d, 'exec') else d.exec_()
