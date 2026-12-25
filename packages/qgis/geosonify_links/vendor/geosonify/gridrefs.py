"""
geosonify.gridrefs: grid references and codes in general use, read as the app
reads them (js/lib/gis-grids.js), in plain Python: Plus Codes, MGRS, geohash,
UTM, NZTM2000, OS grid references (OSGB36 by the 7-parameter shift, good to
about 3 m) and MGA2020. A code gives the centre of its square.

    >>> from geosonify import gridrefs
    >>> gridrefs.decode('nztm', '1570000 mE 5180000 mN')
    [-43.5323..., 172.6287...]
"""
import math
import re

WGS84 = (6378137.0, 1 / 298.257223563)
GRS80 = (6378137.0, 1 / 298.257222101)
AIRY = (6377563.396, 1 / 299.3249646)
OLC = '23456789CFGHJMPQRVWX'
GEOHASH = '0123456789bcdefghjkmnpqrstuvwxyz'
BANDS = 'CDEFGHJKLMNPQRSTUVWX'
COLS = ('ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ')
ROWS = 'ABCDEFGHJKLMNPQRSTUV'
LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ'


class TM:
    """Transverse Mercator by the Krueger series to n^4, as the app has it."""
    def __init__(self, ell, lat0, lon0, k0, fe, fn):
        n = ell[1] / (2 - ell[1])
        self.n, self.lon0, self.fe, self.fn = n, lon0, fe, fn
        self.kA = k0 * ell[0] / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64)
        self.alpha = [n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16 + 41 * n ** 4 / 180,
                      13 * n ** 2 / 48 - 3 * n ** 3 / 5 + 557 * n ** 4 / 1440,
                      61 * n ** 3 / 240 - 103 * n ** 4 / 140, 49561 * n ** 4 / 161280]
        self.beta = [n / 2 - 2 * n ** 2 / 3 + 37 * n ** 3 / 96 - n ** 4 / 360,
                     n ** 2 / 48 + n ** 3 / 15 - 437 * n ** 4 / 1440,
                     17 * n ** 3 / 480 - 37 * n ** 4 / 840, 4397 * n ** 4 / 161280]
        self.m0 = self.kA * self._xi(math.radians(lat0))

    def _t(self, phi):
        s, c = math.sin(phi), 2 * math.sqrt(self.n) / (1 + self.n)
        return math.sinh(math.atanh(s) - c * math.atanh(c * s))

    def _xi(self, phi):
        x = math.atan(self._t(phi))
        return x + sum(a * math.sin(2 * j * x) for j, a in enumerate(self.alpha, 1))

    def northing(self, lat):
        """On the central meridian."""
        return self.fn + self.kA * self._xi(math.radians(lat)) - self.m0

    def inverse(self, e, n):
        xi, eta = (n - self.fn + self.m0) / self.kA, (e - self.fe) / self.kA
        x = xi - sum(b * math.sin(2 * j * xi) * math.cosh(2 * j * eta) for j, b in enumerate(self.beta, 1))
        y = eta - sum(b * math.cos(2 * j * xi) * math.sinh(2 * j * eta) for j, b in enumerate(self.beta, 1))
        sh = math.sinh(y)
        chi = math.atan(math.sin(x) / math.hypot(sh, math.cos(x)))
        phi = chi
        for _ in range(8):
            d = chi - math.atan(self._t(phi))
            phi += d
            if abs(d) < 1e-14:
                break
        return [math.degrees(phi), self.lon0 + math.degrees(math.atan2(sh, math.cos(x)))]


NZTM = TM(GRS80, 0, 173, 0.9996, 1600000, 10000000)
BNG = TM(AIRY, 49, -2, 0.9996012717, 400000, -100000)


def _utm(zone, south):
    if not 1 <= zone <= 60:
        raise ValueError('not a UTM zone: %d' % zone)
    return TM(WGS84, 0, zone * 6 - 183, 0.9996, 500000, 10000000 if south else 0)


def _osgb36_to_wgs84(lat, lon):
    a, f = AIRY
    e2, p, q = f * (2 - f), math.radians(lat), math.radians(lon)
    nu = a / math.sqrt(1 - e2 * math.sin(p) ** 2)
    x, y, z = nu * math.cos(p) * math.cos(q), nu * math.cos(p) * math.sin(q), nu * (1 - e2) * math.sin(p)
    rx, ry, rz = (math.radians(v / 3600) for v in (0.1502, 0.2470, 0.8421))
    s = 1 - 20.4894e-6
    x, y, z = (446.448 + s * (x - rz * y + ry * z), -125.157 + s * (rz * x + y - rx * z), 542.060 + s * (-ry * x + rx * y + z))
    a, f = WGS84
    e2, r = f * (2 - f), math.hypot(x, y)
    phi = math.atan2(z, r * (1 - e2))
    for _ in range(10):
        nu = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
        nxt = math.atan2(z + e2 * nu * math.sin(phi), r)
        done, phi = abs(nxt - phi) < 1e-13, nxt
        if done:
            break
    return [math.degrees(phi), math.degrees(math.atan2(y, x))]


def _pluscode(s):
    s = s.strip().upper()
    if not re.match(r'^[23456789CFGHJMPQRVWX0]+\+?[23456789CFGHJMPQRVWX]*$', s):
        return None
    s = s.replace('+', '').split('0')[0]
    if len(s) < 2 or (len(s) < 10 and len(s) % 2):
        return None
    la, lo, h, w = -90.0, -180.0, 400.0, 400.0
    for i in range(0, min(len(s), 10), 2):
        h /= 20; w /= 20
        la += OLC.index(s[i]) * h; lo += OLC.index(s[i + 1]) * w
    for ch in s[10:]:
        h /= 5; w /= 4
        i = OLC.index(ch)
        la += (i // 4) * h; lo += (i % 4) * w
    return [la + h / 2, lo + w / 2]


def _geohash(s):
    s = s.strip().lower()
    if not s or any(c not in GEOHASH for c in s):
        return None
    box, axis = [[-180.0, 180.0], [-90.0, 90.0]], 0
    for c in s:
        i = GEOHASH.index(c)
        for b in range(4, -1, -1):
            mid = (box[axis][0] + box[axis][1]) / 2
            box[axis][0 if i >> b & 1 else 1] = mid
            axis ^= 1
    return [sum(box[1]) / 2, sum(box[0]) / 2]


def _mgrs(s):
    m = re.match(r'^([0-9]{1,2})([CDEFGHJKLMNPQRSTUVWX])([A-HJ-NP-Z])([A-HJ-NP-V])([0-9]*)$', re.sub(r'\s+', '', s.upper()))
    if not m or len(m.group(5)) % 2:
        return None
    zone, band, d = int(m.group(1)), BANDS.index(m.group(2)), m.group(5)
    col = COLS[(zone - 1) % 3].find(m.group(3))
    if col < 0:
        return None
    row = (ROWS.index(m.group(4)) - (0 if zone % 2 else 5)) % 20
    k = len(d) // 2
    unit = 10.0 ** (5 - k)
    e = (col + 1) * 100000 + (int(d[:k]) * unit if k else 0) + unit / 2
    n = row * 100000 + (int(d[k:]) * unit if k else 0) + unit / 2
    tm = _utm(zone, band < 10)
    base = tm.northing(-80 + band * 8)
    while n < base - 100000:
        n += 2000000
    return tm.inverse(e, n)


def _bng(s):
    m = re.match(r'^([A-HJ-Z]{2})\s*((?:[0-9]+\s*)*)$', s.strip().upper())
    if not m:
        return None
    d = re.sub(r'\s+', '', m.group(2))
    if len(d) % 2:
        return None
    i, j = (LETTERS.index(c) for c in m.group(1))
    e, n = (math.fmod(i - 2, 5) * 5 + j % 5) * 100000, (19 - i // 5 * 5 - j // 5) * 100000
    k = len(d) // 2
    unit = 10.0 ** (5 - k)
    if k:
        e += int(d[:k]) * unit; n += int(d[k:]) * unit
    return _osgb36_to_wgs84(*BNG.inverse(e + unit / 2, n + unit / 2))


def _nztm(s):
    m = re.match(r'^([0-9.]+)\s*(?:mE)?\s*[, ]\s*([0-9.]+)\s*(?:mN)?$', s.strip(), re.I)
    if not m:
        return None
    e, n = float(m.group(1)), float(m.group(2))
    return NZTM.inverse(e, n) if 1000000 <= e <= 2200000 and 4700000 <= n <= 6300000 else None


def _utm_text(s):
    m = re.match(r'^([0-9]{1,2})\s*([CDEFGHJKLMNPQRSTUVWX])\s+([0-9.]+)\s*E?\s*[, ]\s*([0-9.]+)\s*N?$', s.strip().upper())
    return _utm(int(m.group(1)), BANDS.index(m.group(2)) < 10).inverse(float(m.group(3)), float(m.group(4))) if m else None


def _mga(s):
    m = re.match(r'^(?:MGA)?\s*([0-9]{2})\s+([0-9.]+)\s*E?\s*[, ]\s*([0-9.]+)\s*N?$', s.strip().upper())
    return _utm(int(m.group(1)), True).inverse(float(m.group(2)), float(m.group(3))) if m else None


def _local(s):
    s = re.sub(r'^(NZTM2000|OS Grid Ref|MGA2020|Local Grid)\s+', '', s, flags=re.I)
    return _nztm(s) or _bng(s) or _mga(s) or _utm_text(s)


SCHEMES = {'pluscode': ('Plus Code', _pluscode), 'mgrs': ('MGRS', _mgrs), 'geohash': ('geohash', _geohash),
           'utm': ('UTM', _utm_text), 'nztm': ('NZTM2000', _nztm), 'bng': ('OS Grid Ref', _bng),
           'mga': ('MGA2020', _mga), 'localgrid': ('local grid', _local)}


def decode(scheme, text):
    """A code to the [lat, lon] (WGS84) of the centre of its square."""
    name, fn = SCHEMES[scheme]
    try:
        p = fn(text)
    except (ValueError, OverflowError):
        p = None
    if p is None or not all(math.isfinite(v) for v in p) or abs(p[0]) > 90 or abs(p[1]) > 180:
        raise ValueError('not a valid %s code: %s' % (name, text[:40]))
    return p
