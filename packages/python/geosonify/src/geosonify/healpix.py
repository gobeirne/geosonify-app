"""
geosonify.healpix: a place to its HEALPix NESTED cell, at any order.

Orders up to 26 use the standard double-precision projection, the same
arithmetic as the app (and as reference HEALPix). Deeper orders redo the same
projection in decimal arithmetic with enough digits for the order, starting
from the exact value of the input; so every digit of a deep code is computed,
none padded. A float carries about 16 significant digits, so past roughly
order 50 the extra digits pin down the float you gave, not your real place;
pass the latitude and longitude as strings or Decimals to go further.
"""
import math
from decimal import Decimal, getcontext, localcontext, ROUND_FLOOR

MAX_ORDER = 999
PROJECTION_EXACT_ORDER = 26


# ── double precision (orders 0..26), as js/lib/geosonify-healpix.js ──────
def _wrap(a, b):
    return b - (-a % b) if a < 0 else a % b


def _clip(z, a, b):
    return a if z < a else (b if z > b else z)


def _fpq_float(lat, lon):
    D2R = math.pi / 180
    theta = (90 - lat) * D2R
    phi = (((math.fmod(lon, 360)) + 360) % 360) * D2R
    z = math.cos(theta)
    PI_2, PI_4, PI_8 = math.pi / 2, math.pi / 4, math.pi / 8
    if abs(z) <= 2.0 / 3.0:
        t, u = phi, 3 * PI_8 * z
    else:
        p_t = phi % PI_2
        s = (2 - math.sqrt(3 * (1 - z))) if z >= 0 else -(2 - math.sqrt(3 * (1 + z)))
        t = phi - (abs(s) - 1) * (p_t - PI_4)
        u = PI_4 * s
    return _tu2fpq(t / PI_4, u / PI_4, math.floor)


def _tu2fpq(t, u, floor):
    t = _wrap(t, 8)
    t += -4
    u += 5
    pp = _clip((u + t) / 2, 0, 5)
    PP = floor(pp)
    qq = _clip((u - t) / 2, 3 - PP, 6 - PP)
    QQ = floor(qq)
    V = 5 - (PP + QQ)
    if V < 0:
        return 0, 1, 1
    H = PP - QQ + 4
    f = 4 * V + (int(H) >> 1) % 4
    return int(f), pp % 1, qq % 1


# ── decimal (any order) ──────────────────────────────────────────────────
def _pi():
    """pi to the current precision (the decimal module's own recipe)."""
    getcontext().prec += 2
    three = Decimal(3)
    lasts, t, s, n, na, d, da = 0, three, 3, 1, 0, 0, 24
    while s != lasts:
        lasts = s
        n, na = n + na, na + 8
        d, da = d + da, da + 32
        t = (t * n) / d
        s += t
    getcontext().prec -= 2
    return +s


def _sin(x):
    getcontext().prec += 2
    i, lasts, s, fact, num, sign = 1, 0, x, 1, x, 1
    while s != lasts:
        lasts = s
        i += 2
        fact *= i * (i - 1)
        num *= x * x
        sign *= -1
        s += num / fact * sign
    getcontext().prec -= 2
    return +s


def _fpq_decimal(lat, lon, order):
    with localcontext() as c:
        c.prec = int(order * 0.302) + 40
        pi = _pi()
        lat = Decimal(lat); lon = Decimal(lon)
        z = _sin(lat * pi / 180)                       # cos(colatitude)
        lon = lon % 360
        if lon < 0:
            lon += 360
        phi = lon * pi / 180
        PI_2, PI_4, PI_8 = pi / 2, pi / 4, pi / 8
        if abs(z) <= Decimal(2) / 3:
            t, u = phi, 3 * PI_8 * z
        else:
            p_t = phi % PI_2
            s = (2 - (3 * (1 - z)).sqrt()) if z >= 0 else -(2 - (3 * (1 + z)).sqrt())
            t = phi - (abs(s) - 1) * (p_t - PI_4)
            u = PI_4 * s
        f, p, q = _tu2fpq(t / PI_4, u / PI_4, lambda v: v.to_integral_value(rounding=ROUND_FLOOR))
        return f, Decimal(p), Decimal(q)


def cell(lat, lon, order):
    """(face, digits): the NESTED cell holding (lat, lon) at this order.
    face is 0..11; digits are `order` quaternary digits, most significant first."""
    order = int(order)
    if not 0 <= order <= MAX_ORDER:
        raise ValueError('order must be 0..%d' % MAX_ORDER)
    if isinstance(lat, float) or isinstance(lat, int):
        if not (math.isfinite(lat) and math.isfinite(lon)) or abs(lat) > 90:
            raise ValueError('latitude must be within [-90, 90]')
    if order <= PROJECTION_EXACT_ORDER:
        f, p, q = _fpq_float(float(lat), float(lon))
        n = 2 ** order
        x = int(_clip(math.floor(n * p), 0, n - 1)); y = int(_clip(math.floor(n * q), 0, n - 1))
    else:
        f, p, q = _fpq_decimal(lat, lon, order)
        n = 2 ** order
        with localcontext() as c:
            c.prec = int(order * 0.302) + 40
            x = min(max(int((p * n).to_integral_value(rounding=ROUND_FLOOR)), 0), n - 1)
            y = min(max(int((q * n).to_integral_value(rounding=ROUND_FLOOR)), 0), n - 1)
    digits = [(((y >> b) & 1) << 1) | ((x >> b) & 1) for b in range(order - 1, -1, -1)]
    return f, digits


HEX = '0123456789ABCDEF'
B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'


def serialise(face, digits, scheme='hphex'):
    """A cell as an hphex (2 levels per character) or hp64 (3 per character)
    code, without @k. The last character is padded with zero digits on the right."""
    per, alpha = (2, HEX) if scheme == 'hphex' else (3, B64)
    if scheme not in ('hphex', 'hp64'):
        raise ValueError('scheme must be hphex or hp64')
    out = '0123456789AB'[face]
    for i in range(0, len(digits), per):
        v = 0
        for j in range(per):
            v = v * 4 + (digits[i + j] if i + j < len(digits) else 0)
        out += alpha[v]
    return out


def code(lat, lon, order, scheme='hphex', suffix=True):
    """The hphex or hp64 code of (lat, lon) at this order, with @k by default
    (core profile section 7: only @k codes decode identically everywhere)."""
    f, d = cell(lat, lon, order)
    s = serialise(f, d, scheme)
    return s + ('@%d' % int(order) if suffix else '')
