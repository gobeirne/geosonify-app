"""
The plugin's buttons. Under Plugins → Geosonify Links, and on its toolbar:

  Open a Geosonify link…     paste a link (the clipboard's, if it holds one): its
                             shapes, labels, colours, picture and map imagery
                             become layers, in a group of their own
  Copy link for selection    the selected features of every layer, with their
                             labels and colours; with a raster layer active, its
                             picture too, and the map imagery under them
  Click for a point link     click the map; a link for that point
  Open last link in browser  the last link made or opened, on geosonify.org
  Options…                   precision, sides, colours, imagery, display, #? form,
                             and privacy (encrypted, grid passphrase, obfuscated)

Also: drag a link from a browser onto the map to open it; the Processing
algorithms (Geosonify in the toolbox), which also cover areas with grid cells;
and the expression functions (geosonify_link(), geosonify_cell() and others).
"""
import os
import re

from qgis.core import (QgsProject, QgsVectorLayer, QgsRasterLayer, QgsApplication, QgsCoordinateTransform,
                       QgsLayerTreeLayer)
from qgis.gui import QgsMapToolEmitPoint, QgsCustomDropHandler
from qgis.PyQt.QtCore import QUrl
from qgis.PyQt.QtGui import QDesktopServices, QIcon, QGuiApplication
from qgis.PyQt.QtWidgets import (QInputDialog, QPushButton, QDialog, QFormLayout, QComboBox, QCheckBox,
                                 QDialogButtonBox, QLabel, QLineEdit, QDoubleSpinBox)

from . import core, expressions, picture
from . import compat as C
from .compat import QAction

MENU = '&Geosonify Links'
LINKISH = re.compile(r'(geosonify\.org|^\??(b64[odrc]*|hphex[odrcj]*|hp64[odrcj]*|rhealpix[dr]*|pic)=)', re.I)


def looks_like_link(text):
    t = (text or '').strip()
    return bool(t) and len(t) < 200000 and '\n' not in t and bool(LINKISH.search(t))


class DropHandler(QgsCustomDropHandler):
    """A link dragged from a browser (its address bar, or a link on a page)
    and dropped on QGIS opens as layers."""
    def __init__(self, plugin):
        super().__init__()
        self.plugin = plugin

    def customUriProviderKey(self):
        return 'geosonify'

    def _text(self, data):
        if data is None:
            return None
        if data.hasUrls():
            for u in data.urls():
                s = u.toString()
                if looks_like_link(s):
                    return s
        if data.hasText() and looks_like_link(data.text()):
            return data.text().strip()
        return None

    def canHandleMimeData(self, data):
        return self._text(data) is not None

    def handleMimeDataV2(self, data):
        t = self._text(data)
        if t is None:
            return False
        self._last = t
        self.plugin.open_link(link=t)
        return True

    def handleMimeData(self, data):
        """The same, under the name QGIS 4 may call; never opens one drop twice."""
        t = self._text(data)
        if t is None or t == getattr(self, '_last', None):
            self._last = None
            return t is not None
        done = self.handleMimeDataV2(data)
        self._last = None
        return done


class OpenDialog(QDialog):
    """A link, and its passphrase if it has one."""
    def __init__(self, parent=None, link='', note=None):
        super().__init__(parent)
        self.setWindowTitle('Open a Geosonify link')
        self.setMinimumWidth(520)
        form = QFormLayout(self)
        self.link = QLineEdit(link)
        self.link.setPlaceholderText('https://geosonify.org/?b64d=… (or just b64=v-dzcFN-)')
        form.addRow('Link', self.link)
        self.passphrase = QLineEdit()
        self.passphrase.setEchoMode(C.PASSWORD)
        self.passphrase.setPlaceholderText('only if the link was made with one')
        form.addRow('Passphrase', self.passphrase)
        self.show_pw = QCheckBox('Show passphrase')
        self.show_pw.toggled.connect(lambda on: self.passphrase.setEchoMode(C.NORMAL if on else C.PASSWORD))
        form.addRow(self.show_pw)
        hint = QLabel(note or 'An encrypted link opens only with its passphrase. A link made with a grid passphrase '
                      'opens without it too, but in the wrong place, and nothing can tell: if you were given a '
                      'passphrase, enter it. Obfuscated links need none.')
        hint.setWordWrap(True)
        form.addRow(hint)
        bb = QDialogButtonBox(C.OK_CANCEL)
        bb.accepted.connect(self.accept); bb.rejected.connect(self.reject)
        form.addRow(bb)
        if link:
            self.passphrase.setFocus()


class OptionsDialog(QDialog):
    def __init__(self, parent=None, passphrase=None):
        super().__init__(parent)
        self.setWindowTitle('Geosonify Links options')
        o = core.options()
        form = QFormLayout(self)
        self.levels = QComboBox()
        for v, text in ((7, 'about 10 m'), (8, 'about 1.3 m (the app\'s default)'), (9, 'about 16 cm'), (10, 'about 2 cm')):
            self.levels.addItem(text, v)
        self.levels.setCurrentIndex(max(0, self.levels.findData(o['levels'])))
        form.addRow('Precision of links', self.levels)
        self.sides = QComboBox()
        for v, text in (('auto', 'Automatic (as each layer draws them)'), ('linear', 'Straight in latitude and longitude'),
                        ('geodesic', 'Geodesic')):
            self.sides.addItem(text, v)
        self.sides.setCurrentIndex(max(0, self.sides.findData(o['sides'])))
        form.addRow('Sides of lines and areas', self.sides)
        note = QLabel('Automatic: each side stays straight in its layer\'s own coordinate system, as QGIS draws it '
                      '(points are added where a projected straight side would otherwise run more than the tolerance '
                      'from its geodesic). Unchanged features opened from a link keep their own sides.')
        note.setWordWrap(True)
        form.addRow(note)
        self.styling = QComboBox()
        for v, text in (('map', 'As drawn on the map'), ('fields', 'From style fields (stroke, stroke_w, dash, marker)'),
                        ('none', 'None: geometry, labels and imagery only')):
            self.styling.addItem(text, v)
        self.styling.setCurrentIndex(max(0, self.styling.findData(o['styling'])))
        form.addRow('Colours, widths and dashes', self.styling)
        self.geometry = QComboBox()
        for v, text in (('gis', 'GIS-ready: points added along long geodesic and rhumb sides'),
                        ('editable', 'Editable: only the link\'s own vertices')):
            self.geometry.addItem(text, v)
        self.geometry.setCurrentIndex(max(0, self.geometry.findData(o['geometry'])))
        form.addRow('Geometry when opening', self.geometry)
        self.tolerance = QDoubleSpinBox()
        self.tolerance.setRange(0.01, 100.0); self.tolerance.setDecimals(2); self.tolerance.setSuffix(' m')
        self.tolerance.setValue(float(o['tolerance']))
        form.addRow('Largest departure of a side', self.tolerance)
        self.imagery = QCheckBox('Carry the map imagery (a link\'s own map, or the lowest visible XYZ tile layer)')
        self.imagery.setChecked(o['imagery'])
        form.addRow(self.imagery)
        self.privacy = QComboBox()
        for v, text in (('none', 'None: anyone with the link sees the place'),
                        ('encrypted', 'Encrypted: the whole link, with a passphrase (the strongest)'),
                        ('passphrase', 'Grid passphrase: wrong place without it'),
                        ('passphrase+obfuscated', 'Grid passphrase and obfuscated'),
                        ('obfuscated', 'Obfuscated: jumbled, but anyone can undo it')):
            self.privacy.addItem(text, v)
        self.privacy.setCurrentIndex(max(0, self.privacy.findData(o['privacy'])))
        form.addRow('Privacy of links', self.privacy)
        self.ask = QCheckBox('Ask the recipient for the grid passphrase (&&pass in the link)')
        self.ask.setChecked(o['ask'])
        form.addRow(self.ask)
        self.passphrase = QLineEdit(passphrase or '')
        self.passphrase.setEchoMode(C.PASSWORD)
        self.passphrase.setPlaceholderText('kept until QGIS closes, never saved')
        form.addRow('Passphrase', self.passphrase)
        pnote = QLabel('The passphrase never goes in a link; send it another way. Use six or more random words: '
                       'an encrypted link is only as strong as its passphrase.')
        pnote.setWordWrap(True)
        form.addRow(pnote)
        self.display = QCheckBox('Display links (open read-only, just the shape)')
        self.display.setChecked(o['display'])
        form.addRow(self.display)
        self.private = QCheckBox('Fragment links (#?: the place never reaches a web server)')
        self.private.setChecked(o['private'])
        form.addRow(self.private)
        self.open_picture = QCheckBox('When opening a link, add its picture')
        self.open_picture.setChecked(o['open_picture'])
        form.addRow(self.open_picture)
        self.open_imagery = QCheckBox('When opening a link, add its map imagery')
        self.open_imagery.setChecked(o['open_imagery'])
        form.addRow(self.open_imagery)
        self.linz = QLineEdit(core.tile_key('basemaps.linz.govt.nz'))
        self.linz.setPlaceholderText('only if LINZ asks for one')
        self.linz.setToolTip(core.KEYED['basemaps.linz.govt.nz']['where'])
        form.addRow('LINZ Basemaps key', self.linz)
        bb = QDialogButtonBox(C.OK_CANCEL)
        bb.accepted.connect(self.accept); bb.rejected.connect(self.reject)
        form.addRow(bb)

    def save(self):
        try:
            core.set_tile_key('basemaps.linz.govt.nz', self.linz.text())
        except ValueError:
            pass                                               # not a key: the one before stays
        core.set_options(levels=self.levels.currentData(), sides=self.sides.currentData(),
                         styling=self.styling.currentData(), geometry=self.geometry.currentData(),
                         tolerance=self.tolerance.value(), imagery=self.imagery.isChecked(),
                         display=self.display.isChecked(), private=self.private.isChecked(),
                         open_picture=self.open_picture.isChecked(), open_imagery=self.open_imagery.isChecked(),
                         privacy=self.privacy.currentData(), ask=self.ask.isChecked())


class GeosonifyLinks:
    def __init__(self, iface):
        self.iface = iface
        self.actions = []
        self.last = None
        self.tool = None
        self.drop = None
        self.provider = None
        self.passphrase = None                 # for links made here; this session only, never saved

    # ── set-up ─────────────────────────────────────────────────────────
    def initGui(self):  # noqa: N802
        expressions.register()
        try:
            from .processing_provider import Provider
            self.provider = Provider()
            QgsApplication.processingRegistry().addProvider(self.provider)
        except Exception:
            self.provider = None
        here = os.path.dirname(__file__)
        self.toolbar = self.iface.addToolBar('Geosonify Links')
        self.toolbar.setObjectName('GeosonifyLinks')
        for text, slot, tip, bar, ico in (
                ('Open a Geosonify link…', self.open_link, 'Paste a Geosonify link: its places, shapes, picture and imagery become layers', True, 'open'),
                ('Copy link for selection', self.copy_selection, 'A Geosonify link for the selected features (and the active picture layer)', True, 'copy'),
                ('Click for a point link', self.click_point, 'Click the map: a Geosonify link for that point', True, 'point'),
                ('Open last link in browser', self.open_browser, 'Open the last link on geosonify.org', True, 'browser'),
                ('Options…', self.show_options, 'Precision, sides, colours, imagery, display and private links', False, 'options')):
            a = QAction(QIcon(os.path.join(here, 'icons', ico + '.svg')), text, self.iface.mainWindow())
            a.setToolTip(tip); a.triggered.connect(slot)
            self.iface.addPluginToVectorMenu(MENU, a)
            if bar:
                self.toolbar.addAction(a)
            self.actions.append(a)
        self.drop = DropHandler(self)
        self.iface.registerCustomDropHandler(self.drop)

    def unload(self):
        for a in self.actions:
            self.iface.removePluginVectorMenu(MENU, a)
        del self.toolbar
        if self.tool and self.iface.mapCanvas().mapTool() is self.tool:
            self.iface.mapCanvas().unsetMapTool(self.tool)
        if self.drop:
            self.iface.unregisterCustomDropHandler(self.drop); self.drop = None
        if self.provider:
            QgsApplication.processingRegistry().removeProvider(self.provider); self.provider = None
        expressions.unregister()

    # ── helpers ────────────────────────────────────────────────────────
    def _say(self, text, level=C.INFO, link=None, seconds=8):
        bar = self.iface.messageBar()
        w = bar.createMessage('Geosonify', text)
        if link:
            b = QPushButton('Open in browser'); b.clicked.connect(lambda: QDesktopServices.openUrl(QUrl(self._web(link))))
            w.layout().addWidget(b)
        bar.pushWidget(w, level, seconds)

    def _web(self, link):
        return link if link.startswith('http') else core.gs.link(core.gs.query_of(link))

    def _copied(self, link, what='', notes=()):
        QGuiApplication.clipboard().setText(link)
        self.last = link
        extra = (' ' + '; '.join(n[0].upper() + n[1:] for n in notes) + '.') if notes else ''
        self._say('Link copied (%d characters%s).%s' % (len(link), (': ' + what) if what else '', extra),
                  C.WARNING if notes else C.SUCCESS, link, 12 if notes else 8)

    # ── actions ────────────────────────────────────────────────────────
    def open_link(self, checked=False, link=None, passphrase=None):
        if link is None:
            clip = (QGuiApplication.clipboard().text() or '').strip()
            d = OpenDialog(self.iface.mainWindow(), clip if looks_like_link(clip) else '')
            if not C.exec_dialog(d) or not d.link.text().strip():
                return None
            link, passphrase = d.link.text().strip(), (d.passphrase.text() or None)
        link = link.strip()
        o = core.options()
        while True:
            try:
                QGuiApplication.setOverrideCursor(Qt_wait())
                try:
                    opened = core.open_link(link, picture=o['open_picture'], imagery=o['open_imagery'],
                                            passphrase=passphrase)
                finally:
                    QGuiApplication.restoreOverrideCursor()
                break
            except core.NeedsPassphrase as e:
                d = OpenDialog(self.iface.mainWindow(), link, note=str(e)[0].upper() + str(e)[1:] + '.')
                d.link.setReadOnly(True)
                if not C.exec_dialog(d) or not d.passphrase.text():
                    return None
                passphrase = d.passphrase.text()
            except ValueError as e:
                if 'wrong passphrase' in str(e):
                    d = OpenDialog(self.iface.mainWindow(), link, note='Wrong passphrase (or the link is damaged). Try again.')
                    d.link.setReadOnly(True)
                    if not C.exec_dialog(d) or not d.passphrase.text():
                        return None
                    passphrase = d.passphrase.text()
                    continue
                self._say('Could not open that link: %s.' % e, C.WARNING, link if 'browser' in str(e) else None)
                return None
        opened['link'] = link
        self._keyed_imagery(opened)
        self.add_to_project(opened)
        self.last = link
        msg = 'Opened %s.' % core.describe(opened)
        if opened['notes']:
            msg += ' ' + '; '.join(n[0].upper() + n[1:] for n in opened['notes']) + '.'
        self._say(msg, C.WARNING if opened['notes'] else C.SUCCESS)
        return opened

    def _keyed_imagery(self, opened):
        """Map imagery from a service that may want a key (LINZ, MapTiler): the
        person's own is asked for only if the service refuses."""
        value, img = opened['info']['params'].get('basemap'), opened['imagery']
        host = core._host(value or '').lower() if img is not None else ''
        if host not in core.KEYED or not core.key_refused(core.xyz_url(img)):
            return
        why = 'needs a key of your own.'
        if core.tile_key(host):                                # the kept key has run out: without one, then
            core.set_tile_key(host, '')
            img, _ = core.imagery_layer(value)
            if not core.key_refused(core.xyz_url(img)):
                opened['imagery'] = img
                return
            why = 'no longer accepts the key kept here.'
        k = core.KEYED[host]
        while True:
            text, ok = QInputDialog.getText(self.iface.mainWindow(), 'A key for the map in this link',
                                            'This link shows its shape on a %s map, which %s\n\n%s\n\nThe key is kept in QGIS on this '
                                            'computer. It never goes in a link, but a project you save holds it. Cancel opens the link without its map.'
                                            % (k['name'], why, k['where']))
            if not ok or not text.strip():
                opened['imagery'] = None
                opened['notes'].append('its map is not shown: %s needs a key (open the link again to give one)' % k['name'])
                return
            try:
                core.set_tile_key(host, text)
                img, _ = core.imagery_layer(value)
            except ValueError as e:
                why = 'needs a key: %s.' % e
                continue
            if core.key_refused(core.xyz_url(img)):
                core.set_tile_key(host, '')
                why = 'did not accept that key.'
                continue
            opened['imagery'] = img
            return

    def add_to_project(self, opened, project=None, canvas=None):
        project = project or QgsProject.instance()
        root = project.layerTreeRoot()
        layers = list(opened['vectors']) + ([opened['picture']] if opened['picture'] is not None else [])
        group = None
        if layers:
            group = root.insertGroup(0, opened['title'])
            group.setCustomProperty('geosonify/link', opened.get('link') or opened['info']['q'])
        for lyr in layers:
            project.addMapLayer(lyr, False)
            group.addLayer(lyr)
        img = opened['imagery']
        if img is not None:
            # Just above the imagery already there (else at the bottom), so the
            # link's map is the one seen. One from an earlier link is replaced.
            url = core.without_key(core.xyz_url(img))
            old = [l for l in project.mapLayers().values() if core.xyz_url(l) and core.without_key(core.xyz_url(l)) == url]
            if any(l.customProperty(core.ROLE) != 'imagery' for l in old):
                opened['imagery'] = None                       # the person's own layer of it is here already
                img = None
            else:
                for i in [l.id() for l in old]:
                    project.removeMapLayer(i)
        if img is not None:
            kids = root.children()
            at = next((i for i, n in enumerate(kids) if any(core.xyz_url(t.layer()) for t in
                       (n.findLayers() if hasattr(n, 'findLayers') else [n]) if t.layer() is not None)), len(kids))
            project.addMapLayer(img, False)
            root.insertChildNode(at, QgsLayerTreeLayer(img))
        canvas = canvas if canvas is not None else (self.iface.mapCanvas() if self.iface else None)
        if canvas is not None and layers:
            ext = None
            for lyr in layers:
                e = QgsRectangleCopy(lyr.extent())
                if ext is None:
                    ext = e
                else:
                    ext.combineExtentWith(e)
            xf = QgsCoordinateTransform(core.WGS84, canvas.mapSettings().destinationCrs(), project)
            r = xf.transformBoundingBox(ext)
            if r.width() == 0 and r.height() == 0:
                r.grow(500 if not canvas.mapSettings().destinationCrs().isGeographic() else 0.005)
            r.scale(1.3)
            canvas.setExtent(r); canvas.refresh()
        return group

    def _passphrase_for(self, o):
        """The session passphrase, asked for once when the options need one."""
        if o['privacy'] not in ('passphrase', 'passphrase+obfuscated', 'encrypted'):
            return None
        if self.passphrase:
            return self.passphrase
        what = 'encrypt links' if o['privacy'] == 'encrypted' else 'shuffle the grid of links'
        p, ok = QInputDialog.getText(self.iface.mainWindow(), 'Passphrase',
                                     'The passphrase to %s made here, until QGIS closes (never saved, never in a link):' % what,
                                     C.PASSWORD)
        if not ok or not p:
            return False
        self.passphrase = p
        return p

    def copy_selection(self, checked=False):
        project = QgsProject.instance()
        o = core.options()
        pw = self._passphrase_for(o)
        if pw is False:
            return None
        notes = []
        selection, context = [], []
        for node in project.layerTreeRoot().findLayers():
            lyr = node.layer()
            if not isinstance(lyr, QgsVectorLayer):
                continue
            feats = list(lyr.selectedFeatures())
            if feats:
                selection.append((lyr, feats))
            if node.isVisible() or feats:
                context.append(lyr)          # where the links, marks and edges of the selection are found
        active = self.iface.activeLayer()
        if not selection and isinstance(active, QgsVectorLayer) and active.featureCount() == 1:
            selection = [(active, list(active.getFeatures()))]
        pic = None
        if isinstance(active, QgsRasterLayer) and core.xyz_url(active) is None:
            address = picture.web_address(active)
            if not address:
                address, ok = QInputDialog.getText(
                    self.iface.mainWindow(), 'The picture\'s web address',
                    'A link carries the picture\'s address, not the picture. Where is this picture on the web?\n'
                    '(a Wikimedia Commons file or page, or any https:// address; any size of it will do)')
                if not ok or not address.strip():
                    return None
                active.setCustomProperty('geosonify/pic', picture.pic_from_url(address.strip()))
            try:
                pic = picture.raster_query(active, None, notes)
            except ValueError as e:
                self._say('Could not make a link: %s.' % e, C.WARNING); return None
        if not selection and not pic:
            self._say('Select the features to share first (in any layers), or make a placed picture the active layer.',
                      C.WARNING)
            return None
        imagery, inote = ('', None)
        if o['imagery']:
            canvas_layers = [n.layer() for n in project.layerTreeRoot().findLayers() if n.isVisible() and n.layer()]
            imagery, inote = core.imagery_param(canvas_layers=canvas_layers)
            if inote:
                notes.append(inote)
        try:
            link, s = core.selection_to_link(selection, picture=pic, imagery=imagery, notes=notes,
                                             context_layers=context, passphrase=pw)
        except ValueError as e:
            self._say('Could not make a link: %s.' % e, C.WARNING); return None
        bits = []
        if s.get('features'):
            bits.append('%d feature%s%s' % (s['features'], '' if s['features'] == 1 else 's',
                                             (' from %d layers' % s['layers']) if s.get('layers', 1) > 1 else ''))
        if s.get('labels'):
            bits.append('%d label%s' % (s['labels'], '' if s['labels'] == 1 else 's'))
        if s.get('styles'):
            bits.append('colours')
        if s.get('vertices') and s.get('precision') is not None:
            bits.append('%d vertices, largest shift %s' % (s['vertices'], ('%.2f m' % s['precision']) if s['precision'] < 1
                                                            else ('%.1f m' % s['precision'])))
        if s.get('within'):
            bits.append('within ' + s['within'])
        if s.get('picture'):
            bits.append('the picture')
        if s.get('imagery'):
            bits.append('the map imagery')
        if s.get('privacy') and s['privacy'] != 'none':
            bits.append({'encrypted': 'encrypted', 'passphrase': 'grid passphrase', 'obfuscated': 'obfuscated',
                         'passphrase+obfuscated': 'grid passphrase, obfuscated'}[s['privacy']])
        self._copied(link, ', '.join(bits), notes)
        return link

    def click_point(self, checked=False):
        canvas = self.iface.mapCanvas()
        self.tool = QgsMapToolEmitPoint(canvas)

        o = core.options()
        pw = self._passphrase_for(o)
        if pw is False:
            return

        def got(pt, button):
            link = core.point_link(pt.x(), pt.y(), canvas.mapSettings().destinationCrs(), passphrase=pw)
            self._copied(link)
            canvas.unsetMapTool(self.tool)
        self.tool.canvasClicked.connect(got)
        canvas.setMapTool(self.tool)
        self._say('Click the map where you want a link.')

    def open_browser(self, checked=False):
        if not self.last:
            self._say('No link yet: open or copy one first.', C.WARNING); return
        QDesktopServices.openUrl(QUrl(self._web(self.last)))

    def show_options(self, checked=False):
        d = OptionsDialog(self.iface.mainWindow(), self.passphrase)
        if C.exec_dialog(d):
            d.save()
            self.passphrase = d.passphrase.text() or None


def Qt_wait():
    return C.WAIT


def QgsRectangleCopy(e):
    from qgis.core import QgsRectangle
    return QgsRectangle(e)
