"""
The plugin's buttons. Under Plugins (and on its toolbar), Geosonify Links:

  Open a Geosonify link...      paste a link; its shapes become layers
  Copy link for selection       the selected features of the active layer
  Click for a point link        click the map; a link for that point
  Open last link in browser     the last link made or opened, on geosonify.org
"""
import os

from qgis.core import QgsProject, QgsVectorLayer, Qgis
from qgis.gui import QgsMapToolEmitPoint
from qgis.PyQt.QtCore import QUrl
from qgis.PyQt.QtGui import QDesktopServices, QIcon, QGuiApplication
from qgis.PyQt.QtWidgets import QAction, QInputDialog, QPushButton

from . import core

MENU = '&Geosonify Links'


class GeosonifyLinks:
    def __init__(self, iface):
        self.iface = iface
        self.actions = []
        self.last = None
        self.tool = None

    # ── set-up ─────────────────────────────────────────────────────────
    def initGui(self):  # noqa: N802
        icon = QIcon(os.path.join(os.path.dirname(__file__), 'icon.svg'))
        self.toolbar = self.iface.addToolBar('Geosonify Links')
        for text, slot, tip in (
                ('Open a Geosonify link…', self.open_link, 'Paste a Geosonify link: its places and shapes become layers'),
                ('Copy link for selection', self.copy_selection, 'A Geosonify link for the selected features of the active layer'),
                ('Click for a point link', self.click_point, 'Click the map: a Geosonify link for that point'),
                ('Open last link in browser', self.open_browser, 'Open the last link on geosonify.org')):
            a = QAction(icon, text, self.iface.mainWindow())
            a.setToolTip(tip); a.triggered.connect(slot)
            self.iface.addPluginToVectorMenu(MENU, a)
            self.toolbar.addAction(a)
            self.actions.append(a)

    def unload(self):
        for a in self.actions:
            self.iface.removePluginVectorMenu(MENU, a)
        del self.toolbar
        if self.tool and self.iface.mapCanvas().mapTool() is self.tool:
            self.iface.mapCanvas().unsetMapTool(self.tool)

    # ── helpers ────────────────────────────────────────────────────────
    def _say(self, text, level=Qgis.Info, link=None):
        bar = self.iface.messageBar()
        w = bar.createMessage('Geosonify', text)
        if link:
            b = QPushButton('Open in browser'); b.clicked.connect(lambda: QDesktopServices.openUrl(QUrl(link)))
            w.layout().addWidget(b)
        bar.pushWidget(w, level, 8)

    def _copied(self, link):
        QGuiApplication.clipboard().setText(link)
        self.last = link
        self._say('Link copied (%d characters).' % len(link), Qgis.Success, link)

    # ── actions ────────────────────────────────────────────────────────
    def open_link(self, checked=False, link=None):
        if link is None:
            link, ok = QInputDialog.getText(self.iface.mainWindow(), 'Open a Geosonify link',
                                            'Paste a Geosonify link (or just its query, such as b64=v-dzcFN-):')
            if not ok or not link.strip():
                return []
        try:
            layers = core.link_to_layers(link.strip())
        except ValueError as e:
            self._say('Could not open that link: %s.' % e, Qgis.Warning)
            return []
        for lyr in layers:
            QgsProject.instance().addMapLayer(lyr)
        if layers:
            ext = layers[0].extent()
            for lyr in layers[1:]:
                ext.combineExtentWith(lyr.extent())
            canvas = self.iface.mapCanvas()
            from qgis.core import QgsCoordinateTransform
            xf = QgsCoordinateTransform(core.WGS84, canvas.mapSettings().destinationCrs(), QgsProject.instance())
            r = xf.transformBoundingBox(ext); r.scale(1.3)
            canvas.setExtent(r); canvas.refresh()
        self.last = link.strip()
        return layers

    def copy_selection(self, checked=False, private=False):
        lyr = self.iface.activeLayer()
        if not isinstance(lyr, QgsVectorLayer):
            self._say('Choose a vector layer first.', Qgis.Warning); return None
        feats = list(lyr.selectedFeatures()) or (list(lyr.getFeatures()) if lyr.featureCount() == 1 else [])
        if not feats:
            self._say('Select the features to share first.', Qgis.Warning); return None
        names = [n for n in ('label', 'name', 'Name', 'NAME', 'title') if lyr.fields().indexOf(n) >= 0]
        try:
            link = core.features_to_link(feats, lyr.crs(), label_field=names[0] if names else None, private=private)
        except ValueError as e:
            self._say('Could not make a link: %s.' % e, Qgis.Warning); return None
        self._copied(link)
        return link

    def click_point(self, checked=False):
        canvas = self.iface.mapCanvas()
        self.tool = QgsMapToolEmitPoint(canvas)

        def got(pt, button):
            link = core.point_link(pt.x(), pt.y(), canvas.mapSettings().destinationCrs())
            self._copied(link)
            canvas.unsetMapTool(self.tool)
        self.tool.canvasClicked.connect(got)
        canvas.setMapTool(self.tool)
        self._say('Click the map where you want a link.')

    def open_browser(self, checked=False):
        if not self.last:
            self._say('No link yet: open or copy one first.', Qgis.Warning); return
        link = self.last if self.last.startswith('http') else core.gs.link(core.gs.query_of(self.last))
        QDesktopServices.openUrl(QUrl(link))
