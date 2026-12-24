"""
geosonify.rhealpix: a place to its rHEALPix cell and back, at any resolution.

The grid is the OGC-registered rHEALPix DGGS
(https://www.opengis.net/def/dggrs/OGC/1.0/rHEALPix; Gibb, Raichev & Speth):
WGS84 ellipsoid, N_side 3, prime meridian 50 degrees E, north_square =
south_square = 0. A cell is a face letter (N, O, P, Q, R, S) and one digit 0-8
per resolution, row by row from the top left of its parent. Every cell at a
resolution has exactly the same area on the ellipsoid, and dropping digits
gives the cell that contains it.

This is a port of the app's own two paths, and gives the app's codes:

  resolutions 0-15    double precision (js/lib/gis-grids.js), itself a port of
                      the reference library rhealpixdggs 1.0.0, used under the
                      MIT option of its LGPL-3.0-or-MIT licence (Copyright (c)
                      2013-2026 Alexander Raichev, Robert Gibb, Richard Law, and
                      contributors; the notice is at the end of this file)
  resolutions 16-631  exact decimal arithmetic (js/lib/geosonify-precision.js):
                      closed-form authalic latitude, every digit computed

    >>> code(-43.5225, 172.5811, 10)
    'S3661086880'
    >>> [round(v, 4) for v in centre('S3661086880')]
    [-43.5227, 172.5817]
"""
import math
import re
from decimal import Decimal, localcontext, ROUND_FLOOR
from functools import lru_cache

__all__ = ['code', 'centre', 'parse', 'width_m', 'MAX_RESOLUTION', 'DEFAULT_RESOLUTION']

MAX_RESOLUTION = 631          # as the app: cells smaller than HEALPix order 999's
LIB_RESOLUTION = 15           # the reference library's finest, and the double path's
DEFAULT_RESOLUTION = 14       # the app's preset, cells about 1.9 m wide
FACES = 'NOPQRS'
PI = math.pi

# ── double precision, as js/lib/gis-grids.js ────────────────────────────
A, ECC, LON0 = 6378137.0, 0.08181919084262149, 50
RA = A * math.sqrt(0.5 * (1 - (1 - ECC * ECC) / (2 * ECC) * math.log((1 - ECC) / (1 + ECC))))   # authalic radius
W0 = RA * (PI / 2)            # the width of a face on the plane, metres

_n = (1 - math.sqrt(1 - ECC * ECC)) / (1 + math.sqrt(1 - ECC * ECC))


def _series(rows):
    out = []
    for lead, cs in rows:
        v = 0.0
        for c in reversed(cs):
            v = c + _n * v
        for _ in range(lead):
            v = _n * v
        out.append(v)
    return out


# Authalic latitude series, forward and inverse (6 terms).
_FWD = _series([
    (1, [-4 / 3, -4 / 45, 88 / 315, 538 / 4725, 20824 / 467775, -44732 / 2837835]),
    (2, [34 / 45, 8 / 105, -2482 / 14175, -37192 / 467775, -12467764 / 212837625]),
    (3, [-1532 / 2835, -898 / 14175, 54968 / 467775, 100320856 / 1915538625]),
    (4, [6007 / 14175, 24496 / 467775, -5884124 / 70945875]),
    (5, [-23356 / 66825, -839792 / 19348875]),
    (6, [570284222 / 1915538625])])
_INV = _series([
    (1, [4 / 3, 4 / 45, -16 / 35, -2582 / 14175, 60136 / 467775, 28112932 / 212837625]),
    (2, [46 / 45, 152 / 945, -11966 / 14175, -21016 / 51975, 251310128 / 638512875]),
    (3, [3044 / 2835, 3802 / 14175, -94388 / 66825, -8797648 / 10945935]),
    (4, [6059 / 4725, 41072 / 93555, -1472637812 / 638512875]),
    (5, [768272 / 467775, 455935736 / 638512875]),
    (6, [4210684958 / 1915538625])])


def _authalic(phi, inverse):
    c = _INV if inverse else _FWD
    return phi + (c[0] * math.sin(2 * phi) + c[1] * math.sin(4 * phi) + c[2] * math.sin(6 * phi) +
                  c[3] * math.sin(8 * phi) + c[4] * math.sin(10 * phi) + c[5] * math.sin(12 * phi))


def _wrap_lon(d):
    if d < -180 or d >= 180:
        d = math.fmod(math.fmod(d, 360) + 360, 360)
        if d >= 180:
            d -= 360
    return d


def _rot(k, x, y):
    for _ in range(k % 4):
        x, y = -y, x
    return x, y


def _forward(lat, lon):
    """Latitude and longitude (degrees) to the rHEALPix plane (metres)."""
    lam = _wrap_lon(lon - LON0) * (PI / 180)
    beta = _authalic(lat * (PI / 180), False)
    if abs(beta) <= math.asin(2.0 / 3):
        x, y = lam, 3 * PI / 8 * math.sin(beta)
    else:
        sigma = math.sqrt(3 * (1 - abs(math.sin(beta))))
        cap = min(max(math.floor(2 * lam / PI + 2), 0), 3)
        lamc = -3 * PI / 4 + (PI / 2) * cap
        x = lamc + (lam - lamc) * sigma
        y = math.copysign(1.0, beta) * PI / 4 * (2 - sigma)
    if y > PI / 4 or y < -PI / 4:                       # the polar triangles, into the N and S squares
        c = 0 if x < -PI / 2 else (1 if x < 0 else (2 if x < PI / 2 else 3))
        s = 1 if y > 0 else -1
        x, y = _rot(c if s > 0 else -c, x - (-3 * PI / 4 + c * PI / 2), y - s * PI / 2)
        x += -3 * PI / 4
        y += s * PI / 2
    return RA * x, RA * y


def _unproject(x, y):
    """A point of the HEALPix plane (radians) to latitude and longitude;
    longitude None at a pole."""
    if abs(y) <= PI / 4:
        lam, beta = x, math.asin(8 * y / (3 * PI))
    elif abs(y) < PI / 2:
        cap = min(max(math.floor(2 * x / PI + 2), 0), 3)
        xc = -3 * PI / 4 + (PI / 2) * cap
        tau = 2 - 4 * abs(y) / PI
        lam = max(-PI, min(PI, xc + (x - xc) / tau))
        beta = math.copysign(1.0, y) * math.asin(1 - tau * tau / 3)
    else:
        return math.copysign(90.0, y), None
    return _authalic(beta, True) * (180 / PI), _wrap_lon(lam * (180 / PI) + LON0)


def _triangle(x, y, north):
    """Which polar triangle (0-3) a point of the N or S square came from."""
    eps = 1e-15
    if north:
        l1, l2 = x - (-3 * PI / 4 - PI / 2), -x + (-3 * PI / 4 + PI / 2)
        if y < l1 - eps and y >= l2 - eps:
            return 1
        if y >= l1 - eps and y > l2 + eps:
            return 2
        if y > l1 + eps and y <= l2 + eps:
            return 3
        return 0
    l1, l2 = x - (-3 * PI / 4 + PI / 2), -x + (-3 * PI / 4 - PI / 2)
    if y <= l1 + eps and y > l2 + eps:
        return 1
    if y < l1 - eps and y <= l2 + eps:
        return 2
    if y >= l1 - eps and y < l2 - eps:
        return 3
    return 0


def _inverse(X, Y, triangle=None):
    """The rHEALPix plane (metres) to (latitude, longitude)."""
    x, y = X / RA, Y / RA
    if y > PI / 4 or y < -PI / 4:
        north = y > PI / 4
        c = _triangle(x, y, north) if triangle is None else triangle
        s = 1 if north else -1
        x, y = _rot(-c if north else c, x - (-3 * PI / 4), y - s * PI / 2)
        x += -3 * PI / 4 + c * PI / 2
        y += s * PI / 2
    lat, lon = _unproject(x, y)
    return lat, (_wrap_lon(-180.0 + LON0) if lon is None else lon)


_UL = {'N': (RA * (-PI), RA * (3 * PI / 4)), 'O': (RA * (-PI), RA * (PI / 4)), 'P': (RA * (-PI / 2), RA * (PI / 4)),
       'Q': (0.0, RA * (PI / 4)), 'R': (RA * (PI / 2), RA * (PI / 4)), 'S': (RA * (-PI), RA * (-PI / 4))}


def _face(x, y):
    if RA * PI / 4 < y < RA * 3 * PI / 4 and RA * -PI < x < RA * (-PI / 2):
        return 'N'
    if -RA * 3 * PI / 4 < y < -RA * PI / 4 and RA * -PI < x < RA * (-PI / 2):
        return 'S'
    if -RA * PI / 4 <= y <= RA * PI / 4:
        for f, a, b in (('O', -RA * PI, -RA * PI / 2), ('P', -RA * PI / 2, 0.0), ('Q', 0.0, RA * PI / 2), ('R', RA * PI / 2, RA * PI)):
            if a <= x < b:
                return f
    raise ValueError('not on the rHEALPix plane')


def _cell_float(lat, lon, res):
    x, y = _forward(lat, lon)
    f = _face(x, y)
    dx, dy = abs(x - _UL[f][0]) / W0, abs(y - _UL[f][1]) / W0
    smidgen = 0.5 * (W0 / 3.0 ** LIB_RESOLUTION) / W0
    if dx == 1:
        dx -= smidgen
    if dy == 1:
        dy -= smidgen
    p = 3.0 ** res
    return f, math.floor(dy * p), math.floor(dx * p)


# ── exact, as js/lib/geosonify-precision.js ─────────────────────────────
def _digits_for(res):
    # Near a pole 1 - |sin beta| is about 3^(-2 res), hence 0.96 digits a level.
    return max(120, int(math.ceil((math.ceil(0.96 * res) + 40) / 20.0)) * 20)


class _Exact:
    """The projection at one working precision (call inside its context)."""
    def __init__(self, prec):
        self.prec = prec
        with localcontext() as c:
            c.prec = prec + 10
            self.pi = 16 * self._atan_inv(5) - 4 * self._atan_inv(239)
            self.eps = Decimal(10) ** -(prec + 5)
            f = 1 / Decimal('298.257223563')
            self.e2 = f * (2 - f)
            self.e = self.e2.sqrt()
            self.qp = self.q(Decimal(1))

    @staticmethod
    def _atan_inv(n):
        """arctan(1/n) by its Taylor series (Machin's formula for pi)."""
        x = Decimal(1) / n
        x2, term, total, k = x * x, x, x, 1
        while True:
            term = -term * x2
            k += 2
            new = total + term / k
            if new == total:
                return total
            total = new

    def q(self, s):
        es = self.e * s
        return (1 - self.e2) * (s / (1 - es * es) - ((1 - es) / (1 + es)).ln() / (2 * self.e))

    def sin(self, x):
        x2, term, total, k = x * x, x, x, 1
        while abs(term) >= self.eps:
            term = -term * x2 / ((2 * k) * (2 * k + 1))
            total += term
            k += 1
        return total

    def atan(self, x):
        if x == 0:
            return x
        if abs(x) > 1:
            return (self.pi / 2).copy_sign(x) - self.atan(1 / x)
        k = 0
        while abs(x) > Decimal('0.001'):
            x = x / (1 + (1 + x * x).sqrt())
            k += 1
        x2, term, total, n = x * x, x, x, 1
        while True:
            term = -term * x2
            t = term / (2 * n + 1)
            total += t
            n += 1
            if abs(t) < self.eps:
                return total * 2 ** k

    def asin(self, v):
        if abs(v) >= 1:
            return (self.pi / 2).copy_sign(v)
        return self.atan(v / (1 - v * v).sqrt())

    def ul(self, face):
        pi = self.pi
        return {'N': (-pi, 3 * pi / 4), 'O': (-pi, pi / 4), 'P': (-pi / 2, pi / 4), 'Q': (Decimal(0), pi / 4),
                'R': (pi / 2, pi / 4), 'S': (-pi, -pi / 4)}[face]

    @staticmethod
    def wrap(d):
        r = (d + 180) % 360
        if r < 0:
            r += 360
        return r - 180

    def cell(self, lat, lon, res):
        pi = self.pi
        lam = self.wrap(lon - LON0) * pi / 180
        sb = self.q(self.sin(lat * pi / 180)) / self.qp
        sb = max(Decimal(-1), min(Decimal(1), sb))
        if abs(sb) <= Decimal(2) / 3:
            x, y = lam, 3 * pi / 8 * sb
        else:
            sigma = (3 * (1 - abs(sb))).sqrt()
            cap = min(max(int((lam * 2 / pi + 2).to_integral_value(ROUND_FLOOR)), 0), 3)
            lamc = -3 * pi / 4 + pi / 2 * cap
            x = lamc + (lam - lamc) * sigma
            y = (pi / 4 * (2 - sigma)).copy_sign(sb)
        if abs(y) > pi / 4:
            c = 0 if x < -pi / 2 else (1 if x < 0 else (2 if x < pi / 2 else 3))
            s = 1 if y > 0 else -1
            x, y = _rot(c if s > 0 else -c, x - (-3 * pi / 4 + pi / 2 * c), y - s * pi / 2)
            x += -3 * pi / 4
            y += s * pi / 2
            f = 'N' if s > 0 else 'S'
        else:
            f = 'O' if x < -pi / 2 else ('P' if x < 0 else ('Q' if x < pi / 2 else 'R'))
        n = 3 ** res
        ux, uy = self.ul(f)

        def index(v):
            return min(max(int((v * n).to_integral_value(ROUND_FLOOR)), 0), n - 1)
        return f, index(abs(y - uy) / (pi / 2)), index(abs(x - ux) / (pi / 2))

    def inverse_authalic(self, sb):
        if abs(sb) >= 1:
            return (self.pi / 2).copy_sign(sb)
        target, s, tol = sb * self.qp, sb, Decimal(10) ** -(self.prec - 6)
        for _ in range(200):                               # Newton on sin(phi)
            w = 1 - self.e2 * s * s
            step = (target - self.q(s)) * w * w / ((1 - self.e2) * 2)
            s += step
            if s >= 1:
                s = 1 - self.eps
            elif s <= -1:
                s = -1 + self.eps
            if abs(step) <= tol:
                break
        return self.asin(s)

    def centre(self, face, row, col, res):
        pi = self.pi
        n = 3 ** res
        ux, uy = self.ul(face)
        x = ux + Decimal(2 * col + 1) / (2 * n) * (pi / 2)
        y = uy - Decimal(2 * row + 1) / (2 * n) * (pi / 2)
        if face in 'NS':
            # The square's diagonals part the triangles; decided on integers.
            north = face == 'N'
            dx, dy = 2 * col + 1 - n, n - 2 * row - 1        # from the square's middle, y up
            if north:
                c = 1 if (dy < dx and dy >= -dx) else (2 if (dy >= dx and dy > -dx) else (3 if (dy > dx and dy <= -dx) else 0))
            else:
                c = 1 if (dy <= dx and dy > -dx) else (2 if (dy < dx and dy <= -dx) else (3 if (dy >= dx and dy < -dx) else 0))
            s = 1 if north else -1
            x, y = _rot(-c if north else c, x + 3 * pi / 4, y - s * pi / 2)
            x += -3 * pi / 4 + pi / 2 * c
            y += s * pi / 2
        if abs(y) <= pi / 4:
            lam, sb = x, y * 8 / (pi * 3)
        elif abs(y) < pi / 2 - self.eps:
            cap = min(max(int((x * 2 / pi + 2).to_integral_value(ROUND_FLOOR)), 0), 3)
            xc = -3 * pi / 4 + pi / 2 * cap
            tau = 2 - abs(y) * 4 / pi
            lam = max(-pi, min(pi, xc + (x - xc) / tau))
            sb = (1 - tau * tau / 3).copy_sign(y)
        else:
            lam, sb = -pi, Decimal(1).copy_sign(y)
        return self.inverse_authalic(sb) * 180 / pi, self.wrap(lam * 180 / pi + LON0)


@lru_cache(maxsize=8)
def _exact(prec):
    return _Exact(prec)


def _dec(v):
    """A coordinate's decimal value: a string or Decimal as given, a float by
    its shortest form (as the app reads a double)."""
    return v if isinstance(v, Decimal) else Decimal(v if isinstance(v, (str, int)) else repr(float(v)))


# ── cells ───────────────────────────────────────────────────────────────
def cell(lat, lon, res):
    """(face letter, row, column) of the cell holding a place."""
    res = int(res)
    if not 0 <= res <= MAX_RESOLUTION:
        raise ValueError('resolution must be 0..%d' % MAX_RESOLUTION)
    fla, flo = float(lat), float(lon)
    if not (math.isfinite(fla) and math.isfinite(flo)) or abs(fla) > 90:
        raise ValueError('latitude must be within [-90, 90]')
    if res <= LIB_RESOLUTION:
        return _cell_float(fla, flo, res)
    prec = _digits_for(res)
    ex = _exact(prec)
    with localcontext() as c:
        c.prec = prec
        return ex.cell(_dec(lat), _dec(lon), res)


def write(face, row, col, res):
    """The code of a cell given by its face letter, row and column."""
    out = []
    for _ in range(res):
        row, r = divmod(row, 3)
        col, k = divmod(col, 3)
        out.append(str(r * 3 + k))
    return face + ''.join(reversed(out))


def code(lat, lon, res=DEFAULT_RESOLUTION):
    """The rHEALPix code of a place. Past resolution 15 every digit is computed
    in exact arithmetic; give strings or Decimals for more than a float holds."""
    f, r, c = cell(lat, lon, res)
    return write(f, r, c, int(res))


def parse(text):
    """A code to (face letter, row, column, resolution)."""
    m = re.fullmatch(r'([NOPQRSnopqrs])([0-8]*)', str(text).strip(), re.A)
    if not m or len(m.group(2)) > MAX_RESOLUTION:
        raise ValueError('not an rHEALPix code: %s' % (str(text)[:40],))
    row = col = 0
    for ch in m.group(2):
        r, c = divmod(int(ch), 3)
        row, col = row * 3 + r, col * 3 + c
    return m.group(1).upper(), row, col, len(m.group(2))


def centre(text, exact=False):
    """A code to its cell's centre [latitude, longitude]. exact=True gives
    Decimals that encode back to the same code at any resolution."""
    f, row, col, res = parse(text)
    if exact or res > LIB_RESOLUTION:
        prec = _digits_for(res)
        ex = _exact(prec)
        with localcontext() as c:
            c.prec = prec
            la, lo = ex.centre(f, row, col, res)
        return [la, lo] if exact else [float(la), float(lo)]
    x, y = _UL[f]                                         # as gis-grids.js rhpSquare, so rounding matches
    w = W0
    for ch in str(text).strip()[1:]:
        r, c = divmod(int(ch), 3)
        w /= 3
        x += c * w
        y -= r * w
    return list(_inverse(x + w / 2, y - w / 2))


def width_m(res):
    """The side of the square with a cell's area on the ground, metres: the same
    everywhere. (On the projection's plane a cell is W0 / 3^res wide, 8.5% more:
    the plane keeps areas in proportion, 3 pi / 8 times their size.)"""
    return W0 * math.sqrt(8 / (3 * PI)) * float(Decimal(3) ** -int(res))


# The MIT licence of rhealpixdggs, from which the double-precision path derives:
#
# MIT License
#
# Copyright (c) 2013-2026 Alexander Raichev, Robert Gibb, Richard Law, and contributors
#
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
#
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.
