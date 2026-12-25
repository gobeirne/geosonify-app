"""
geosonify: read and write Geosonify links in Python (core profile v1.5).

    >>> import geosonify as gs
    >>> gs.encode_point(-43.5225, 172.5811)
    'b64=v-dzcFN-'
    >>> gs.decode_link('https://geosonify.org/?b64=v-dzcFN-')
    {'point': [-43.52250516414642, 172.58110642433167]}

Pure standard library. geosonify.geo converts to and from GeoJSON (and
Shapely, if installed); geosonify.sky works with Astropy, if installed.
geosonify.cells turns HEALPix, rHEALPix and Base64 codes into polygons and
covers areas with cells; geosonify.rhealpix is the OGC rHEALPix grid, to any depth.
geosonify.cards reads the app's word, NATO, emoji, music and HexByte links, and
geosonify.gridrefs Plus Codes, MGRS, NZTM and the like.
geosonify.private reads and writes the app's private links (grid passphrase,
obfuscation, encryption), which are outside the core profile.
"""
from .decode import (decode_link, query_of, decode_code, decode_path, decode_shape, decode_healpix,  # noqa
                     healpix_centre, parse_annotations, parse_linear, parse_frame)
from .encode import (encode_code, encode_point, encode_path, encode_polygon, encode_points,  # noqa
                     encode_circle, encode_rectangle, encode_graticule, annotations_query, link,
                     DEFAULT_LEVELS, DEFAULT_ORDER, SITE, LONG_LINK)
from . import rhealpix, cells  # noqa
from .geo import to_geojson, from_geojson, to_shapely, from_shapely  # noqa
from . import private, cards, gridrefs  # noqa

__version__ = '1.6.4'
