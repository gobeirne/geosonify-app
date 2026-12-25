"""
Processing algorithms (Processing Toolbox → Geosonify), usable in models, in
batch mode and from Python:

  Links to features     a table or layer with a column of links → points,
                        lines and areas, each keeping its row's fields
  Features to links     a layer → the same features with a 'geosonify' link
                        field, or all of them as one link
  Cover with grid cells a layer → the HEALPix, rHEALPix or Base64 cells that
                        cover it, at a level or width you choose
  Codes to grid cells   a column of codes (or links) → their cells as polygons
"""
import os

from qgis.core import (QgsProcessingAlgorithm, QgsProcessingProvider, QgsProcessingParameterFeatureSource,
                       QgsProcessingParameterField, QgsProcessingParameterBoolean, QgsProcessingParameterEnum,
                       QgsProcessingParameterFeatureSink, QgsProcessingOutputString, QgsProcessingException,
                       QgsFeature, QgsFields, QgsField, QgsWkbTypes, QgsGeometry, QgsProcessingParameterNumber)
from . import compat as C
from qgis.PyQt.QtGui import QIcon

from . import core, corridor, grids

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
    INPUT, FIELD, DENSIFY, TOLERANCE, WITHIN = 'INPUT', 'FIELD', 'DENSIFY', 'TOLERANCE', 'WITHIN'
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
        self.addParameter(QgsProcessingParameterBoolean(self.WITHIN, 'For links with a distance (within=), give the area within it instead of the shape', False))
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
        widen = self.parameterAsBool(parameters, self.WITHIN, context)
        done = skipped = narrow = 0
        for n, f in enumerate(src.getFeatures()):
            if feedback.isCanceled():
                break
            feedback.setProgress(100.0 * n / total)
            link = f[field]
            if link is None or str(link).strip() == '':
                continue
            try:
                info = core.parse_link(str(link))
                g = corridor.of_link(info) if widen and info['within'] else core.link_geometry(str(link), densify=densify, tolerance=tol)
                narrow += bool(info['within'] and not widen)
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
        if narrow:
            feedback.pushInfo('%d of them carry a distance (within=): the shape alone was written. Tick the within= box for the area' % narrow)
        feedback.pushInfo('%d link%s read, %d skipped' % (done, '' if done == 1 else 's', skipped))
        return {k: v for k, v in ids.items() if v}


class FeaturesToLinks(_Alg):
    INPUT, MODE, PRECISION, SIDES_, LABEL, PRIVATE, OUTPUT, LINK = 'INPUT', 'MODE', 'PRECISION', 'SIDES', 'LABEL', 'PRIVATE', 'OUTPUT', 'LINK'
    COPY = 'COPY'
    _copy = None                                 # the link to put on the clipboard when the run is over

    def name(self):
        return 'featurestolinks'

    def displayName(self):
        return 'Features to links'

    def shortHelpString(self):
        return ('Makes Geosonify links from a layer, in any coordinate system: a link per feature, written to a '
                '"geosonify" field of a copy of the layer (in place of one already there), or one link holding every feature (with each feature\'s '
                'label, from the label field, on its first vertex), copied to the clipboard and given as the LINK output. '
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
        self.addParameter(QgsProcessingParameterBoolean(self.COPY, 'Copy the link to the clipboard (when there is just one)', True))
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
        copy = self.parameterAsBool(parameters, self.COPY, context)
        self._copy = None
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
                                                   private=private, display=False, notes=notes, privacy='none')
            for n in notes:
                feedback.pushWarning(n)
            feedback.pushInfo('%d features, %d characters:\n%s' % (summary['features'], len(link), link))
            result[self.LINK] = link
            self._copy = link if copy else None
            return result
        fields, kept = QgsFields(), []                         # a 'geosonify' field already there is written afresh
        for i, fld in enumerate(src.fields()):
            if fld.name().lower() != 'geosonify':
                fields.append(fld); kept.append(i)
        if len(kept) < src.fields().count():
            feedback.pushInfo('The layer already has a "geosonify" field: the output\'s holds the new links')
        fields.append(QgsField('geosonify', C.STRING))
        sink, dest = self.parameterAsSink(parameters, self.OUTPUT, context, fields, src.wkbType(), crs)
        total = src.featureCount() or 1
        made = []
        for n, f in enumerate(src.getFeatures()):
            if feedback.isCanceled():
                break
            feedback.setProgress(100.0 * n / total)
            link = None
            if f.hasGeometry():
                try:
                    link, _ = core.selection_to_link([(lay, [core._relabel(f, label)])], levels=levels, sides=sides,
                                                     styling='fields', private=private, display=False,
                                                     privacy='none')       # the toolbar's choice is the toolbar's
                except Exception as e:
                    feedback.pushWarning('feature %d: %s' % (f.id(), e))
            if link and len(made) < 2:
                made.append(link)
            out = QgsFeature(fields); out.setGeometry(f.geometry()); out.setAttributes([f.attributes()[i] for i in kept] + [link])
            if sink is not None:
                sink.addFeature(out, C.FAST_INSERT)
        if dest:
            result[self.OUTPUT] = dest
        if copy and len(made) == 1:
            self._copy = made[0]
        return result

    def postProcessAlgorithm(self, context, feedback):
        """In QGIS's main thread, once the run is over: the clipboard, and a
        message with a button to open the link. Nothing without a QGIS window."""
        link, self._copy = self._copy, None
        try:
            from qgis.utils import iface
        except ImportError:
            iface = None
        if link and iface is not None:
            from qgis.PyQt.QtCore import QUrl
            from qgis.PyQt.QtGui import QDesktopServices, QGuiApplication
            from qgis.PyQt.QtWidgets import QPushButton
            QGuiApplication.clipboard().setText(link)
            feedback.pushInfo('Link copied to the clipboard')
            bar = iface.messageBar()
            w = bar.createMessage('Geosonify', 'Link copied (%d characters).' % len(link))
            b = QPushButton('Open in browser')
            b.clicked.connect(lambda *_: QDesktopServices.openUrl(QUrl(link)))
            w.layout().addWidget(b)
            bar.pushWidget(w, C.SUCCESS, 12)
        return {}


class CoverWithCells(_Alg):
    INPUT, GRID, LEVEL, WIDTH, RULE, EACH, COMPACT, LIMIT, OUTPUT = (
        'INPUT', 'GRID', 'LEVEL', 'WIDTH', 'RULE', 'EACH', 'COMPACT', 'LIMIT', 'OUTPUT')

    def name(self):
        return 'coverwithcells'

    def displayName(self):
        return 'Cover with grid cells'

    def shortHelpString(self):
        def row(grid, levels):
            return ', '.join('%d: %s' % (k, grids.size(grids.G.width_m(grid, k))) for k in levels)
        return ('Covers the features of a layer (in any coordinate system) with cells of a global grid, as polygons in '
                'EPSG:4326, each with its code (<i>gs_code</i>) and a link that opens it on geosonify.org.\n\n'
                '<b>Grids.</b> rHEALPix cells all have exactly the same area on the ground, so counts per cell are '
                'densities anywhere on Earth. HEALPix cells are the same to within about 1% (the grid is equal-area on a '
                'sphere). Base64 is the grid of Geosonify\'s own links: boxes in latitude and longitude, narrower '
                'towards the poles.\n\n'
                '<b>Level.</b> A higher level means smaller cells. Widths are of the square with the same area. '
                'HEALPix order ' + row('healpix', (4, 6, 8, 10, 12, 14, 16, 18, 20)) + '. rHEALPix resolution ' +
                row('rhealpix', (2, 3, 4, 5, 6, 7, 8, 9, 10, 12)) + '. Base64 level, at the equator, ' +
                row('b64', (2, 3, 4, 5, 6, 7)) + '. Or give a <i>cell width</i> and the nearest level is used.\n\n'
                '<b>Which cells.</b> <i>Reach into</i> covers the features completely. <i>Centre inside</i> gives each cell to one '
                'side of a shared boundary only. <i>Wholly inside</i> leaves the edges uncovered. Lines always take every '
                'cell they reach, and points the cell each is in.\n\n'
                '<b>Merge full groups</b> replaces every complete set of cells by the larger cell they make up, so a big area '
                'needs far fewer, of mixed sizes.')

    def initAlgorithm(self, config=None):
        self.addParameter(QgsProcessingParameterFeatureSource(self.INPUT, 'Layer to cover', [C.SOURCE_ANY_GEOMETRY]))
        self.addParameter(QgsProcessingParameterEnum(self.GRID, 'Grid', [g[1] for g in grids.GRIDS], defaultValue=1))
        self.addParameter(QgsProcessingParameterNumber(self.LEVEL, 'Level (HEALPix order, rHEALPix resolution or Base64 level)',
                                                       C.NUMBER_INTEGER, 6, minValue=1, maxValue=42))
        self.addParameter(QgsProcessingParameterNumber(self.WIDTH, 'Or cell width wanted, in metres (used instead of the level)',
                                                       C.NUMBER_DOUBLE, None, optional=True, minValue=0.001))
        self.addParameter(QgsProcessingParameterEnum(self.RULE, 'Which cells', [r[1] for r in grids.RULES], defaultValue=0))
        self.addParameter(QgsProcessingParameterBoolean(self.EACH, 'Cover each feature separately, keeping its fields', False))
        self.addParameter(QgsProcessingParameterBoolean(self.COMPACT, 'Merge full groups of cells into larger ones', False))
        p = QgsProcessingParameterNumber(self.LIMIT, 'Stop if there would be more cells than', C.NUMBER_INTEGER, grids.LIMIT, minValue=1)
        p.setFlags(p.flags() | C.PARAM_ADVANCED)
        self.addParameter(p)
        self.addParameter(QgsProcessingParameterFeatureSink(self.OUTPUT, 'Cells'))

    def processAlgorithm(self, parameters, context, feedback):
        src = self.parameterAsSource(parameters, self.INPUT, context)
        if src is None:
            raise QgsProcessingException('no input')
        grid = grids.GRIDS[self.parameterAsEnum(parameters, self.GRID, context)][0]
        level = self.parameterAsInt(parameters, self.LEVEL, context)
        if parameters.get(self.WIDTH) not in (None, ''):
            level = grids.level_for_width(grid, self.parameterAsDouble(parameters, self.WIDTH, context))
        G = grids.G
        word = G.LEVEL_WORD[grid]
        if level > G.DRAW_LEVEL[grid]:
            raise QgsProcessingException('%s %s %d is too fine to outline: the finest is %d'
                                         % (grids.NAMES[grid], word, level, G.DRAW_LEVEL[grid]))
        feedback.pushInfo('%s %s %d, cells about %s wide' % (grids.NAMES[grid], word, level, grids.size(G.width_m(grid, level))))
        rule = grids.RULES[self.parameterAsEnum(parameters, self.RULE, context)][0]
        each = self.parameterAsBool(parameters, self.EACH, context)
        merge = self.parameterAsBool(parameters, self.COMPACT, context)
        limit = self.parameterAsInt(parameters, self.LIMIT, context)
        crs = src.sourceCrs()
        if not crs.isValid():
            raise QgsProcessingException('the layer has no coordinate system: set one first (Layer → Set Layer CRS)')

        extra = grids.fields()
        fields = QgsFields()
        kept = []                                            # the source's fields, less any this tool writes itself
        if each:
            names = {f.name().lower() for f in extra}
            for i, f in enumerate(src.fields()):
                if f.name().lower() not in names:
                    fields.append(f); kept.append(i)
        for f in extra:
            fields.append(f)
        sink, dest = self.parameterAsSink(parameters, self.OUTPUT, context, fields, C.WKB_MULTIPOLYGON, core.WGS84)
        if sink is None:
            raise QgsProcessingException('could not make the output layer')
        written = [0]

        def cells_of(geom, room):
            try:
                cells = grids.cover(geom, grid, level, rule, max(0, room), feedback.isCanceled)
            except G.TooManyCells:
                raise QgsProcessingException('more than %s cells at %s %d. Choose a lower %s, or raise the limit under '
                                             'Advanced parameters' % (format(limit, ','), word, level, word))
            except ValueError as e:
                raise QgsProcessingException(str(e))
            return cells

        def write(cells, attrs):
            for c in (G.compact(cells) if merge else cells):
                if feedback.isCanceled():
                    return
                out = QgsFeature(fields)
                g = grids.cell_geometry(c); g.convertToMultiType()
                out.setGeometry(g); out.setAttributes(attrs + grids.attributes(c))
                sink.addFeature(out, C.FAST_INSERT)
                written[0] += 1

        total = src.featureCount() or 1
        whole, point_cells, found, skipped = {}, set(), 0, 0
        for n, f in enumerate(src.getFeatures()):
            if feedback.isCanceled():
                break
            feedback.setProgress((95.0 if each else 30.0) * n / total)
            geom = grids.to_lonlat(f.geometry(), crs) if f.hasGeometry() else None
            if geom is None or geom.isEmpty():
                skipped += 1
                continue
            if each:
                cells = cells_of(geom, limit - found)
                found += len(cells)
                write(cells, [f.attributes()[i] for i in kept])
            else:
                whole.setdefault(QgsWkbTypes.geometryType(geom.wkbType()), []).append(geom)
        if not each and whole:
            cells = set()
            for kind, geoms in whole.items():
                g = QgsGeometry.collectGeometry(geoms) if kind == C.POINT else QgsGeometry.unaryUnion(geoms)
                cells.update(cells_of(g, limit))
            found = len(cells)
            write(sorted(cells), [])
        if skipped:
            feedback.pushWarning('%d feature%s with no geometry skipped' % (skipped, '' if skipped == 1 else 's'))
        feedback.pushInfo('%s cells%s' % (format(found, ','), (', merged into %s' % format(written[0], ',')) if merge else ''))
        if not found:
            feedback.pushWarning('No cells: with "%s", features smaller than a cell may get none. Try a higher %s, or "%s"'
                                 % (dict(grids.RULES)[rule], word, grids.RULES[0][1]))
        return {self.OUTPUT: dest}


class CodesToCells(_Alg):
    INPUT, FIELD, GRID, OUTPUT = 'INPUT', 'FIELD', 'GRID', 'OUTPUT'
    CHOICES = [(None, 'Work it out (links; rHEALPix codes; HEALPix codes with @order)'), ('healpix', 'HEALPix hexadecimal'),
               ('hp64', 'HEALPix Base64'), ('rhealpix', 'rHEALPix'), ('b64', 'Geosonify Base64'), ('a', 'Geosonify Alphanumeric')]

    def name(self):
        return 'codestocells'

    def displayName(self):
        return 'Codes to grid cells'

    def shortHelpString(self):
        return ('Reads a column of grid codes (a CSV works) and writes each one\'s cell as a polygon in EPSG:4326, keeping '
                'its row\'s fields. A code can be bare (S36610, or 95625281C9B@20 with its HEALPix order) or inside a '
                'Geosonify link or query. Name the grid when bare codes don\'t show it: a Base64 code and an rHEALPix code can '
                'look alike. Rows that can\'t be read are skipped and listed in the log. Cells too small to outline '
                'in latitude and longitude (finer than a micrometre or so) are skipped too.')

    def initAlgorithm(self, config=None):
        self.addParameter(QgsProcessingParameterFeatureSource(self.INPUT, 'Table or layer with codes', [C.SOURCE_VECTOR]))
        self.addParameter(QgsProcessingParameterField(self.FIELD, 'Field holding the codes', parentLayerParameterName=self.INPUT))
        self.addParameter(QgsProcessingParameterEnum(self.GRID, 'Grid', [c[1] for c in self.CHOICES], defaultValue=0))
        self.addParameter(QgsProcessingParameterFeatureSink(self.OUTPUT, 'Cells'))

    def processAlgorithm(self, parameters, context, feedback):
        src = self.parameterAsSource(parameters, self.INPUT, context)
        if src is None:
            raise QgsProcessingException('no input')
        field = self.parameterAsString(parameters, self.FIELD, context)
        grid = self.CHOICES[self.parameterAsEnum(parameters, self.GRID, context)][0]
        extra = grids.fields()
        names = {f.name().lower() for f in extra}
        fields, kept = QgsFields(), []
        for i, f in enumerate(src.fields()):
            if f.name().lower() not in names:
                fields.append(f); kept.append(i)
        for f in extra:
            fields.append(f)
        sink, dest = self.parameterAsSink(parameters, self.OUTPUT, context, fields, C.WKB_MULTIPOLYGON, core.WGS84)
        if sink is None:
            raise QgsProcessingException('could not make the output layer')
        total = src.featureCount() or 1
        done = skipped = 0
        for n, f in enumerate(src.getFeatures()):
            if feedback.isCanceled():
                break
            feedback.setProgress(100.0 * n / total)
            text = f[field]
            if text is None or (hasattr(text, 'isNull') and text.isNull()) or str(text).strip() == '':
                continue
            try:
                cell = grids.parse(text, grid)
                g = grids.cell_geometry(cell); g.convertToMultiType()
            except ValueError as e:
                skipped += 1
                feedback.pushWarning('row %d skipped: %s' % (f.id(), e))
                continue
            out = QgsFeature(fields); out.setGeometry(g)
            out.setAttributes([f.attributes()[i] for i in kept] + grids.attributes(cell))
            sink.addFeature(out, C.FAST_INSERT)
            done += 1
        feedback.pushInfo('%d cell%s, %d row%s skipped' % (done, '' if done == 1 else 's', skipped, '' if skipped == 1 else 's'))
        return {self.OUTPUT: dest}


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
        self.addAlgorithm(CoverWithCells())
        self.addAlgorithm(CodesToCells())
