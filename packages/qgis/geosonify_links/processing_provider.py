"""
Processing algorithms (Processing Toolbox → Geosonify), usable in models, in
batch mode and from Python:

  Links to features     a table or layer with a column of links → points,
                        lines and areas, each keeping its row's fields
  Features to links     a layer → the same features with a 'geosonify' link
                        field, or all of them as one link
"""
import os

from qgis.core import (QgsProcessingAlgorithm, QgsProcessingProvider, QgsProcessingParameterFeatureSource,
                       QgsProcessingParameterField, QgsProcessingParameterBoolean, QgsProcessingParameterEnum,
                       QgsProcessingParameterFeatureSink, QgsProcessingOutputString, QgsProcessingException,
                       QgsFeature, QgsFields, QgsField, QgsWkbTypes, QgsGeometry, QgsProcessingParameterNumber)
from . import compat as C
from qgis.PyQt.QtGui import QIcon

from . import core

ICON = os.path.join(os.path.dirname(__file__), 'icon.svg')
PRECISIONS = [(7, 'about 10 m (7 levels)'), (8, 'about 1.3 m (8 levels, the app\'s default)'),
              (9, 'about 16 cm (9 levels)'), (10, 'about 2 cm (10 levels)')]
SIDES = [('auto', 'Automatic: straight in lat/lon from a geographic layer, geodesic from a projected one'),
         ('linear', 'Straight in latitude and longitude (lin=*)'), ('geodesic', 'Geodesic')]


class _Alg(QgsProcessingAlgorithm):
    def icon(self):
        return QIcon(ICON)

    def group(self):
        return ''

    def groupId(self):
        return ''

    def createInstance(self):
        return type(self)()


class LinksToFeatures(_Alg):
    INPUT, FIELD, DENSIFY, TOLERANCE = 'INPUT', 'FIELD', 'DENSIFY', 'TOLERANCE'
    POINTS, LINES, AREAS = 'POINTS', 'LINES', 'AREAS'

    def name(self):
        return 'linkstofeatures'

    def displayName(self):
        return 'Links to features'

    def shortHelpString(self):
        return ('Reads a column of Geosonify links (a CSV of links works) and writes their places and shapes as '
                'points, lines and areas in EPSG:4326, each feature keeping its row\'s fields and its link. A link '
                'holding several shapes gives multi-part features. By default points are added along geodesic and '
                'rhumb sides until no straight segment departs from its side by more than the tolerance, so buffers, '
                'lengths and overlays follow the sides as they run (a north-south geodesic needs none); turn it off '
                'to keep only the link\'s own vertices. Sky links, and links that only the app can read (passphrases, '
                'encryption), are skipped and listed in the log. Obfuscated links are read.')

    def initAlgorithm(self, config=None):
        self.addParameter(QgsProcessingParameterFeatureSource(self.INPUT, 'Table or layer with links', [C.SOURCE_VECTOR]))
        self.addParameter(QgsProcessingParameterField(self.FIELD, 'Field holding the links', parentLayerParameterName=self.INPUT,
                                                      type=C.FIELD_STRING))
        self.addParameter(QgsProcessingParameterBoolean(self.DENSIFY, 'Add points along geodesic and rhumb sides (GIS-ready)', True))
        self.addParameter(QgsProcessingParameterNumber(self.TOLERANCE, 'Largest departure of a side from its true path (m)',
                                                       C.NUMBER_DOUBLE, 0.5, minValue=0.01))
        for key, label in ((self.POINTS, 'Points'), (self.LINES, 'Lines'), (self.AREAS, 'Areas')):
            self.addParameter(QgsProcessingParameterFeatureSink(key, label, optional=True, createByDefault=True))

    def processAlgorithm(self, parameters, context, feedback):
        src = self.parameterAsSource(parameters, self.INPUT, context)
        if src is None:
            raise QgsProcessingException('no input')
        field = self.parameterAsString(parameters, self.FIELD, context)
        densify = self.parameterAsBool(parameters, self.DENSIFY, context)
        tol = self.parameterAsDouble(parameters, self.TOLERANCE, context)
        fields = QgsFields(src.fields())
        sinks, ids = {}, {}
        for key, wkb in ((self.POINTS, C.WKB_MULTIPOINT), (self.LINES, C.WKB_MULTILINE),
                         (self.AREAS, C.WKB_MULTIPOLYGON)):
            sink, dest = self.parameterAsSink(parameters, key, context, fields, wkb, core.WGS84)
            sinks[key] = sink; ids[key] = dest
        total = src.featureCount() or 1
        done = skipped = 0
        for n, f in enumerate(src.getFeatures()):
            if feedback.isCanceled():
                break
            feedback.setProgress(100.0 * n / total)
            link = f[field]
            if link is None or str(link).strip() == '':
                continue
            try:
                g = core.link_geometry(str(link), densify=densify, tolerance=tol)
            except Exception as e:
                skipped += 1
                feedback.pushWarning('row %d skipped: %s' % (f.id(), e))
                continue
            parts = {self.POINTS: [], self.LINES: [], self.AREAS: []}
            for part in (g.constParts() if g.isMultipart() or g.wkbType() == C.WKB_COLLECTION else [g.constGet()]):
                t = QgsWkbTypes.geometryType(part.wkbType())
                key = {C.POINT: self.POINTS, C.LINE: self.LINES,
                       C.POLYGON: self.AREAS}.get(t)
                if key:
                    parts[key].append(part.clone())
            for key, items in parts.items():
                if not items or sinks[key] is None:
                    continue
                geom = QgsGeometry.collectGeometry([QgsGeometry(x) for x in items])
                geom.convertToMultiType()
                out = QgsFeature(fields); out.setGeometry(geom); out.setAttributes(f.attributes())
                sinks[key].addFeature(out, C.FAST_INSERT)
            done += 1
        feedback.pushInfo('%d link%s read, %d skipped' % (done, '' if done == 1 else 's', skipped))
        return {k: v for k, v in ids.items() if v}


class FeaturesToLinks(_Alg):
    INPUT, MODE, PRECISION, SIDES_, LABEL, PRIVATE, OUTPUT, LINK = 'INPUT', 'MODE', 'PRECISION', 'SIDES', 'LABEL', 'PRIVATE', 'OUTPUT', 'LINK'

    def name(self):
        return 'featurestolinks'

    def displayName(self):
        return 'Features to links'

    def shortHelpString(self):
        return ('Makes Geosonify links from a layer, in any coordinate system: a link per feature, written to a '
                '"geosonify" field of a copy of the layer, or one link holding every feature (with each feature\'s '
                'label, from the label field, on its first vertex), given as the LINK output and in the log. '
                'A link is the place or shape itself, in the address: no server, account or file. Open one on any '
                'phone, or in QGIS with Links to features or the Geosonify Links toolbar.')

    def initAlgorithm(self, config=None):
        self.addParameter(QgsProcessingParameterFeatureSource(self.INPUT, 'Input layer', [C.SOURCE_ANY_GEOMETRY]))
        self.addParameter(QgsProcessingParameterEnum(self.MODE, 'Links', ['One link per feature', 'One link for all features'],
                                                     defaultValue=0))
        self.addParameter(QgsProcessingParameterEnum(self.PRECISION, 'Precision', [p[1] for p in PRECISIONS], defaultValue=1))
        self.addParameter(QgsProcessingParameterEnum(self.SIDES_, 'Sides', [s[1] for s in SIDES], defaultValue=0))
        self.addParameter(QgsProcessingParameterField(self.LABEL, 'Label field', parentLayerParameterName=self.INPUT,
                                                      optional=True))
        self.addParameter(QgsProcessingParameterBoolean(self.PRIVATE, 'Private links (#?: the place never reaches a server)', False))
        self.addParameter(QgsProcessingParameterFeatureSink(self.OUTPUT, 'Features with links', optional=True,
                                                            createByDefault=True))
        self.addOutput(QgsProcessingOutputString(self.LINK, 'One link for all features'))

    def processAlgorithm(self, parameters, context, feedback):
        src = self.parameterAsSource(parameters, self.INPUT, context)
        if src is None:
            raise QgsProcessingException('no input')
        one = self.parameterAsEnum(parameters, self.MODE, context) == 1
        levels = PRECISIONS[self.parameterAsEnum(parameters, self.PRECISION, context)][0]
        sides = SIDES[self.parameterAsEnum(parameters, self.SIDES_, context)][0]
        label = self.parameterAsString(parameters, self.LABEL, context) or None
        private = self.parameterAsBool(parameters, self.PRIVATE, context)
        crs = src.sourceCrs()

        class _Src:                                         # what core.collect needs of a layer
            def crs(self_):
                return crs

            def customProperty(self_, k, d=None):
                return d

            def renderer(self_):
                return None
        lay = _Src()
        result = {}
        if one:
            feats = [core._relabel(f, label) for f in src.getFeatures()]
            notes = []
            link, summary = core.selection_to_link([(lay, feats)], levels=levels, sides=sides, styling='fields',
                                                   private=private, display=False, notes=notes)
            for n in notes:
                feedback.pushWarning(n)
            feedback.pushInfo('%d features, %d characters:\n%s' % (summary['features'], len(link), link))
            result[self.LINK] = link
            return result
        fields = QgsFields(src.fields())
        fields.append(QgsField('geosonify', C.STRING))
        sink, dest = self.parameterAsSink(parameters, self.OUTPUT, context, fields, src.wkbType(), crs)
        total = src.featureCount() or 1
        for n, f in enumerate(src.getFeatures()):
            if feedback.isCanceled():
                break
            feedback.setProgress(100.0 * n / total)
            link = None
            if f.hasGeometry():
                try:
                    link, _ = core.selection_to_link([(lay, [core._relabel(f, label)])], levels=levels, sides=sides,
                                                     styling='fields', private=private, display=False)
                except Exception as e:
                    feedback.pushWarning('feature %d: %s' % (f.id(), e))
            out = QgsFeature(fields); out.setGeometry(f.geometry()); out.setAttributes(list(f.attributes()) + [link])
            if sink is not None:
                sink.addFeature(out, C.FAST_INSERT)
        if dest:
            result[self.OUTPUT] = dest
        return result


class Provider(QgsProcessingProvider):
    def id(self):
        return 'geosonify'

    def name(self):
        return 'Geosonify'

    def icon(self):
        return QIcon(ICON)

    def loadAlgorithms(self):
        self.addAlgorithm(LinksToFeatures())
        self.addAlgorithm(FeaturesToLinks())
