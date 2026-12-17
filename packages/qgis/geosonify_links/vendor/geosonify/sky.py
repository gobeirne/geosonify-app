"""
geosonify.sky: Geosonify sky links and Astropy SkyCoord (pip install astropy).

A sky link is an ordinary Geosonify link with frame= after the code
(core profile section 1.2). HEALPix suits the sky (equal-area cells, the
astronomers' own tessellation), so these helpers write hphex codes by default.
In ICRS, a code's latitude is declination and its longitude is right ascension
folded into [-180, 180); to_skycoord unfolds it.

    >>> from astropy.coordinates import SkyCoord
    >>> from geosonify.sky import encode_sky, to_skycoord
    >>> q = encode_sky(SkyCoord.from_name('M45'))      # needs the network
    >>> to_skycoord(q)                                 # back to a SkyCoord

ICRS and galactic links are supported. The ecliptic and equator-of-date frames
exist in the app's grammar but their exact definitions are not yet in the spec,
so they are refused here rather than guessed.
"""
from .decode import decode_link, parse_annotations, query_of
from .encode import encode_point, encode_path, encode_polygon, encode_points, DEFAULT_ORDER

__all__ = ['encode_sky', 'encode_sky_path', 'encode_sky_polygon', 'encode_sky_points', 'to_skycoord', 'cell_size']


def _astropy():
    try:
        import astropy.units as u
        from astropy.coordinates import SkyCoord, ICRS, Galactic
    except ImportError as e:                          # pragma: no cover
        raise ImportError('geosonify.sky needs Astropy: pip install astropy') from e
    return u, SkyCoord, ICRS, Galactic


def _radec(coord, frame):
    """A SkyCoord (any frame; converted), or (ra, dec) / (l, b) degrees, to [(lat, lon), ...]."""
    u, SkyCoord, ICRS, Galactic = _astropy()
    if isinstance(coord, SkyCoord):
        c = coord.transform_to(frame)
        if frame == 'icrs':
            lon, lat = c.ra.deg, c.dec.deg
        else:
            lon, lat = c.l.deg, c.b.deg
        try:
            return [(float(la), _fold(float(lo))) for lo, la in zip(lon, lat)]
        except TypeError:
            return [(float(lat), _fold(float(lon)))]
    lon, lat = coord
    return [(float(lat), _fold(float(lon)))]


def _fold(lon):
    return ((lon + 180) % 360) - 180


def _many(coords, frame):
    u, SkyCoord, ICRS, Galactic = _astropy()
    if isinstance(coords, SkyCoord):
        return _radec(coords, frame)
    out = []
    for c in coords:
        out += _radec(c, frame)
    return out


def _check(frame):
    if frame not in ('icrs', 'galactic'):
        raise ValueError("frame must be 'icrs' or 'galactic'")


def encode_sky(coord, order=DEFAULT_ORDER, grid='hphex', frame='icrs', epoch=None, **ann):
    """One position on the sky to a link's query. coord: a SkyCoord, or
    (ra, dec) in degrees (in the galactic frame, (l, b))."""
    _check(frame)
    (lat, lon), = _radec(coord, frame)
    return encode_point(lat, lon, grid=grid, order=order, frame=frame, epoch=epoch, **ann)


def encode_sky_points(coords, order=DEFAULT_ORDER, grid='hphex', frame='icrs', epoch=None, **ann):
    """Several positions in one link (a target list), labels optional: labels={0: 'M45', ...}."""
    _check(frame)
    return encode_points(_many(coords, frame), grid=grid, order=order, frame=frame, epoch=epoch, **ann)


def encode_sky_path(coords, order=DEFAULT_ORDER, grid='hphex', frame='icrs', epoch=None, modes=None, **ann):
    """A line on the sky (a constellation figure, a scan). Sides are great circles
    unless modes says otherwise. HEALPix paths need an even order for hphex."""
    _check(frame)
    return encode_path(_many(coords, frame), modes, grid=grid, order=order, frame=frame, epoch=epoch, **ann)


def encode_sky_polygon(rings, order=DEFAULT_ORDER, grid='hphex', frame='icrs', epoch=None, **ann):
    """An area on the sky: one ring of coordinates, or [outer, hole, ...]."""
    _check(frame)
    rings = [rings] if not isinstance(rings, (list, tuple)) or not isinstance(rings[0], (list, tuple)) or \
        (isinstance(rings[0], tuple) and len(rings[0]) == 2 and not isinstance(rings[0][0], (list, tuple))) else rings
    return encode_polygon([_many(r, frame) for r in rings], grid=grid, order=order, frame=frame, epoch=epoch, **ann)


def to_skycoord(link):
    """A sky link to a SkyCoord: one position, or an array of every vertex in
    decode order (labels in .info.meta? no: see geosonify.parse_annotations).
    Raises ValueError for an Earth link (no frame=)."""
    u, SkyCoord, ICRS, Galactic = _astropy()
    d = decode_link(link)
    frame = d.get('frame')
    if not frame:
        raise ValueError('not a sky link: it has no frame=, so it is a place on the Earth')
    if frame not in ('icrs', 'galactic'):
        raise ValueError('frame %r is not supported here yet' % frame)
    if 'point' in d:
        pts = [d['point']]
    elif 'centre' in d:
        pts = [d['centre']]
    else:
        pts = [p for g in d['groups'] for p in g['pts']]
    lat = [p[0] for p in pts]; lon = [p[1] % 360 for p in pts]
    if frame == 'icrs':
        c = SkyCoord(ra=lon * u.deg, dec=lat * u.deg, frame='icrs')
    else:
        c = SkyCoord(l=lon * u.deg, b=lat * u.deg, frame='galactic')
    return c[0] if len(pts) == 1 else c


def cell_size(order):
    """The side of a HEALPix cell at this order, as an astropy Angle (sqrt of its area)."""
    import math
    u, SkyCoord, ICRS, Galactic = _astropy()
    return (math.sqrt(4 * math.pi / (12 * 4 ** order)) * u.rad).to(u.arcsec)
