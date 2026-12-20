"""
Pictures in links (pic=, picfit=, picop=), as the app reads and writes them
(js/lib/geosonify-picture.js v1.6):

    pic=commons:<File name>   a Wikimedia Commons file, or
    pic=<https URL>           any other picture
    picfit=<TL>~<TR>~<BL>     where the picture's top-left, top-right and
                              bottom-left corners go: 9-character codes of the
                              core profile's Base64 grid (about 0.2 m)
    picop=<0-100>             how opaque it opens

The corners are the picture's outer edges, and between them the picture is
linear in latitude and longitude (an affine fit, as a world file in degrees).
So in QGIS it is the picture itself with a GDAL geotransform in EPSG:4326,
which may be rotated and skewed; any copy of the picture fits, whatever its
size in pixels.

The other way, a georeferenced raster layer gives its three corners in
latitude and longitude. If its own coordinate system is projected, the middle
of the picture can sit a little off the lat/lon-linear fit; how far is
reported, in metres.
"""
import hashlib
import os
import re
from urllib.parse import quote, unquote

from qgis.core import (QgsCoordinateTransform, QgsPointXY, QgsProject, QgsRasterLayer, QgsApplication)

from . import core
from . import compat as C

LEVELS = 9
UA = 'GeosonifyLinks-QGIS/%s (https://geosonify.org)' % core.VERSION
BIG_ORIGINALS = ('svg', 'pdf', 'djvu', 'tif', 'tiff', 'webp', 'xcf')


def resolve(pic):
    """pic= to (download URL, page URL, display name), or None (http: and
    anything else are refused, as in the app). A Commons file comes whole,
    except kinds GDAL cannot read or that are usually huge, which come as a
    4000-pixel-wide rendering."""
    p = str(pic or '').strip()
    m = re.match(r'^commons:(.+)$', p, re.I)
    if m:
        name = unquote(m.group(1)).replace(' ', '_')
        ext = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
        url = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + quote(name, safe='')
        if ext in BIG_ORIGINALS:
            url += '?width=4000'
        page = 'https://commons.wikimedia.org/wiki/File:' + quote(name, safe='')
        nice = re.sub(r'([a-z])([A-Z])', r'\1 \2', re.sub(r'\.[a-z0-9]+$', '', name.replace('_', ' '), flags=re.I))
        return url, page, nice
    if re.match(r'^https://\S+$', p, re.I):
        nice = unquote(p.split('?')[0].split('#')[0].rstrip('/').split('/')[-1]) or 'Picture'
        return p, p, nice
    return None


def pic_from_url(url):
    """An address someone pastes to pic=: a Commons upload, file page or
    Special:FilePath becomes commons:<name>; http: becomes https:."""
    u = str(url or '').strip()
    m = re.match(r'^https?://upload\.wikimedia\.org/wikipedia/commons/(?:thumb/)?[0-9a-f]/[0-9a-f]{2}/([^/?#]+)', u, re.I)
    if not m:
        m = re.match(r'^https?://commons\.(?:m\.)?wikimedia\.org/wiki/(?:File:|Special:FilePath/)([^?#]+)', u, re.I)
    if m:
        return 'commons:' + unquote(m.group(1)).replace(' ', '_')
    if re.match(r'^commons:', u, re.I):
        return u
    return re.sub(r'^http://', 'https://', u, flags=re.I)


def parse_picfit(v):
    parts = str(v or '').split('~')
    if len(parts) != 3 or not all(re.fullmatch(r'[A-Za-z0-9_-]{4,16}', s) for s in parts):
        return None
    pts = [core.gs.decode_code(s) for s in parts]
    return {'tl': tuple(pts[0]), 'tr': tuple(pts[1]), 'bl': tuple(pts[2])}


def picfit_value(k):
    return '~'.join(core.gs.encode_code(c[0], c[1], LEVELS) for c in (k['tl'], k['tr'], k['bl']))


def query(pic, corners, opacity=1.0):
    """'&pic=…&picfit=…[&picop=…]' as the app writes it."""
    p = pic_from_url(pic)
    enc = ('commons:' + quote(p[8:], safe='')) if p.lower().startswith('commons:') else quote(p, safe='')
    op = int(round(max(0.0, min(1.0, opacity)) * 100))
    return '&pic=' + enc + '&picfit=' + picfit_value(corners) + ('&picop=%d' % op if op < 100 else '')


def geotransform(k, width, height):
    """GDAL geotransform (EPSG:4326) putting a width x height picture's outer
    corners at k: lon = GT0 + GT1 u + GT2 v, lat = GT3 + GT4 u + GT5 v."""
    tl, tr, bl = k['tl'], k['tr'], k['bl']
    tr_lon = core._near(tr[1], tl[1]); bl_lon = core._near(bl[1], tl[1])
    return (tl[1], (tr_lon - tl[1]) / width, (bl_lon - tl[1]) / height,
            tl[0], (tr[0] - tl[0]) / width, (bl[0] - tl[0]) / height)


# ── fetching ────────────────────────────────────────────────────────────
def cache_dir():
    try:
        base = QgsApplication.qgisSettingsDirPath()
    except Exception:
        base = None
    d = os.path.join(base or os.path.expanduser('~'), 'geosonify_links', 'pictures')
    os.makedirs(d, exist_ok=True)
    return d


def fetch(url):
    """Download url (through QGIS's network settings and proxy) into the
    cache, once; returns the local path. Raises ValueError on failure."""
    key = hashlib.sha1(url.encode('utf-8')).hexdigest()[:20]
    d = cache_dir()
    for name in os.listdir(d):
        if name.startswith(key + '.') and not name.endswith('.vrt'):
            return os.path.join(d, name)
    from qgis.core import QgsBlockingNetworkRequest
    from qgis.PyQt.QtCore import QUrl
    from qgis.PyQt.QtNetwork import QNetworkRequest
    req = QNetworkRequest(QUrl(url))
    req.setRawHeader(b'User-Agent', UA.encode())
    try:
        req.setAttribute(QNetworkRequest.Attribute.FollowRedirectsAttribute, True)
    except Exception:
        pass
    br = QgsBlockingNetworkRequest()
    err = br.get(req, True)
    if err != C.NET_OK:
        raise ValueError('the picture did not download (%s)' % (br.errorMessage() or 'network error'))
    rep = br.reply()
    data = bytes(rep.content())
    ctype = bytes(rep.rawHeader(b'Content-Type') or b'').decode('ascii', 'ignore').lower()
    ext = _ext(data, ctype, url)
    path = os.path.join(d, key + '.' + ext)
    with open(path, 'wb') as fh:
        fh.write(data)
    return path


def _ext(data, ctype, url):
    if data[:3] == b'\xff\xd8\xff':
        return 'jpg'
    if data[:8] == b'\x89PNG\r\n\x1a\n':
        return 'png'
    if data[:4] in (b'II*\x00', b'MM\x00*'):
        return 'tif'
    if data[:6] in (b'GIF87a', b'GIF89a'):
        return 'gif'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'webp'
    m = re.search(r'image/(\w+)', ctype)
    if m:
        return {'jpeg': 'jpg'}.get(m.group(1), m.group(1))
    m = re.search(r'\.(\w{3,4})(?:[?#]|$)', url)
    return m.group(1).lower() if m else 'img'


def picture_layer(pic, corners, opacity=1.0, getter=None, name=None):
    """A raster layer of the picture, placed by its corners. getter(url) gives
    a local file (default: fetch). Returns (layer, page URL)."""
    from osgeo import gdal, osr
    r = resolve(pic)
    if not r:
        raise ValueError('the picture\'s address must be commons:<file> or https://…')
    url, page, nice = r
    local = (getter or fetch)(url)
    src = gdal.Open(local)
    if src is None:
        raise ValueError('QGIS could not read the picture (%s)' % os.path.basename(local))
    w, h = src.RasterXSize, src.RasterYSize
    src = None
    vrt = os.path.splitext(local)[0] + '_' + hashlib.sha1(picfit_value(corners).encode()).hexdigest()[:10] + '.vrt'
    ds = gdal.Translate(vrt, local, format='VRT')
    ds.SetGeoTransform(geotransform(corners, w, h))
    sr = osr.SpatialReference(); sr.ImportFromEPSG(4326)
    ds.SetProjection(sr.ExportToWkt())
    ds = None
    lyr = QgsRasterLayer(vrt, name or nice, 'gdal')
    if not lyr.isValid():
        raise ValueError('QGIS could not open the placed picture')
    if lyr.renderer() is not None and opacity < 1:
        lyr.renderer().setOpacity(max(0.0, min(1.0, opacity)))
    lyr.setCustomProperty(core.ROLE, 'picture')
    lyr.setCustomProperty('geosonify/pic', pic_from_url(pic))
    lyr.setCustomProperty('geosonify/picfit', picfit_value(corners))
    return lyr, page


# ── raster layer -> picture link ────────────────────────────────────────
def web_address(layer):
    """The picture's address on the web, if the layer knows it."""
    v = layer.customProperty('geosonify/pic')
    if v:
        return str(v)
    src = layer.source() or ''
    m = re.match(r'^/vsicurl(?:_streaming)?/(https?://.+)$', src)
    if m:
        return pic_from_url(m.group(1))
    if re.match(r'^https?://', src):
        return pic_from_url(src)
    return None


def raster_corners(layer):
    """A georeferenced raster layer's outer corners in latitude and longitude,
    and how far (metres) its middle and edge midpoints are from where a
    lat/lon-linear picture with those corners puts them."""
    w = h = None
    gt = None
    try:
        from osgeo import gdal
        ds = gdal.Open(layer.dataProvider().dataSourceUri().split('|')[0])
        if ds is not None:
            w, h = ds.RasterXSize, ds.RasterYSize
            g = ds.GetGeoTransform(can_return_null=True)
            if g and tuple(g) != (0, 1, 0, 0, 0, 1):
                gt = g
            ds = None
    except Exception:
        pass
    if gt is None:
        e = layer.extent()
        if e.isEmpty():
            raise ValueError('this raster layer has no place on the map yet: georeference it first')
        w, h = layer.width() or 1, layer.height() or 1
        gt = (e.xMinimum(), e.width() / w, 0.0, e.yMaximum(), 0.0, -e.height() / h)

    def at(u, v):
        return QgsPointXY(gt[0] + gt[1] * u + gt[2] * v, gt[3] + gt[4] * u + gt[5] * v)
    xf = QgsCoordinateTransform(layer.crs(), core.WGS84, QgsProject.instance().transformContext())

    def ll(u, v):
        p = xf.transform(at(u, v))
        return (p.y(), p.x())
    k = {'tl': ll(0, 0), 'tr': ll(w, 0), 'bl': ll(0, h)}
    tl, tr, bl = k['tl'], k['tr'], k['bl']
    worst = 0.0
    for fu, fv in ((0.5, 0.5), (0.5, 0), (0, 0.5), (1, 0.5), (0.5, 1)):
        true = ll(fu * w, fv * h)
        lin = (tl[0] + fu * (tr[0] - tl[0]) + fv * (bl[0] - tl[0]),
               tl[1] + fu * (core._near(tr[1], tl[1]) - tl[1]) + fv * (core._near(bl[1], tl[1]) - tl[1]))
        worst = max(worst, core._approx_m(true, (lin[0], core._near(lin[1], true[1]))))
    return k, worst


def raster_query(layer, address=None, notes=None):
    """'&pic=…&picfit=…' for a raster layer. address: its web address when
    the layer does not know it."""
    pic = pic_from_url(address) if address else web_address(layer)
    if not pic:
        raise ValueError('a link needs the picture\'s address on the web (a Wikimedia Commons file, '
                         'or any https:// address)')
    if not resolve(pic):
        raise ValueError('the picture\'s address must be on the web: commons:<file> or https://…')
    k, worst = raster_corners(layer)
    if notes is not None and worst > 1.0:
        notes.append('the picture is in %s; between its corners the link spreads it evenly in latitude and '
                     'longitude, so its middle could be up to %s out' %
                     (layer.crs().authid() or 'its own coordinate system',
                      ('%.0f m' % worst) if worst >= 10 else ('%.1f m' % worst)))
    op = 1.0
    try:
        op = layer.renderer().opacity() if layer.renderer() else 1.0
    except Exception:
        pass
    return query(pic, k, op)
