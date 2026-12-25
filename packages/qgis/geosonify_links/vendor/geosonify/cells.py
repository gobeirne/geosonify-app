"""
geosonify.cells: grid cells as polygons, and areas covered with cells.

Three grids, each a hierarchy whose cells nest exactly:

  'healpix'    HEALPix NESTED, 12 base cells, each split into 4 a level (orders).
               Codes are hphex with @k. Equal in area on the sphere. On the
               Earth Geosonify reads geodetic latitude as the sphere's, so real
               ground areas run from 0.4% under the mean (equator) to 0.9% over
               it (poles).
  'rhealpix'   the OGC rHEALPix grid, 6 faces, each split into 9 a level
               (resolutions). Exactly equal in area on the WGS84 ellipsoid.
  'b64'        Geosonify's Base64 grid, each cell split into 8 x 8 a level.
  'a'          Geosonify's Alphanumeric grid, 6 x 6 a level.
               Boxes in latitude and longitude, not equal in area.

A cell is a tuple (grid, level, base, row, column) of integers. Rings are
[(lat, lon), ...], closed, with points added along curved edges until straight
segments in latitude and longitude depart from them by no more than a
tolerance; two cells of one level get the same points on the edge they share.

    >>> c = parse('rhealpix=S36610')
    >>> code(c), code(parent(c)), len(children(c))
    ('S36610', 'S3661', 9)
"""
import math
import re
from urllib.parse import quote

from . import decode as D
from . import healpix as H
from . import rhealpix as R

__all__ = ['GRIDS', 'cell_at', 'parse', 'code', 'query', 'centre', 'ring', 'polygons', 'width_m', 'parent',
           'children', 'ipix', 'cell_of_link', 'cover', 'compact', 'cover_shapely', 'TooManyCells']

SPLIT = {'healpix': 2, 'rhealpix': 3, 'b64': 8, 'a': 6}            # rows (and columns) a cell is split into
BASES = {'healpix': 12, 'rhealpix': 6, 'b64': 1, 'a': 1}
MAX_LEVEL = {'healpix': H.MAX_ORDER, 'rhealpix': R.MAX_RESOLUTION, 'b64': 19, 'a': 20}
DRAW_LEVEL = {'healpix': 42, 'rhealpix': 27, 'b64': 14, 'a': 16}    # finest a double's latitude and longitude can outline
LEVEL_WORD = {'healpix': 'order', 'rhealpix': 'resolution', 'b64': 'level', 'a': 'level'}
GRIDS = tuple(SPLIT)
EARTH_AREA_M2 = 5.10065621724e14                          # WGS84 ellipsoid
PI = math.pi


class TooManyCells(ValueError):
    """A cover would hold more cells than allowed."""
    def __init__(self, limit):
        self.limit = limit
        super().__init__('more than %s cells' % format(limit, ','))


def _check(grid, level):
    if grid not in SPLIT:
        raise ValueError("grid must be 'healpix', 'rhealpix', 'b64' or 'a'")
    level = int(level)
    if not 1 <= level <= MAX_LEVEL[grid]:
        raise ValueError('%s must be 1..%d' % (LEVEL_WORD[grid], MAX_LEVEL[grid]))
    return level


# ── codes ───────────────────────────────────────────────────────────────
def cell_at(lat, lon, grid, level):
    """The cell holding a place."""
    level = _check(grid, level)
    if grid == 'rhealpix':
        f, r, c = R.cell(lat, lon, level)
        return (grid, level, R.FACES.index(f), r, c)
    if grid == 'healpix':
        f, digits = H.cell(lat, lon, level)
        x = y = 0
        for d in digits:
            x, y = x * 2 + (d & 1), y * 2 + (d >> 1)
        return (grid, level, f, y, x)
    if grid == 'a':
        la0, la1, lo0, lo1, row, col = -90.0, 90.0, -180.0, 180.0, 0, 0
        lon = (lon + 180) % 360 - 180
        for _ in range(level):
            dl, dn = (la1 - la0) / 6, (lo1 - lo0) / 6
            r = min(5, max(0, int((la1 - lat) / (la1 - la0) * 6))); c = min(5, max(0, int((lon - lo0) / (lo1 - lo0) * 6)))
            la1 = la1 - dl * r; la0 = la1 - dl
            lo0 = lo0 + dn * c; lo1 = lo0 + dn
            row, col = row * 6 + r, col * 6 + c
        return (grid, level, 0, row, col)
    from .encode import encode_code
    return _parse_b64(encode_code(lat, lon, level))


def _parse_alnum(text):
    s = D.plain_alnum(text)
    if not 1 <= len(s) <= MAX_LEVEL['a']:
        raise ValueError('an Alphanumeric cell has 1 to %d characters' % MAX_LEVEL['a'])
    row = col = 0
    for ch in s:
        i = D.ALNUM.find(ch)
        if i < 0:
            raise ValueError('not an Alphanumeric code: %r' % text[:40])
        row, col = row * 6 + i // 6, col * 6 + i % 6
    return ('a', len(s), 0, row, col)


def _parse_b64(text):
    row = col = 0
    if not 1 <= len(text) <= MAX_LEVEL['b64']:
        raise ValueError('a Base64 cell has 1 to %d characters' % MAX_LEVEL['b64'])
    for ch in text:
        i = D.A.find(ch)
        if i < 0:
            raise ValueError('not a Base64 code: %r' % text[:40])
        row, col = row * 8 + (i >> 3), col * 8 + (i & 7)
    return ('b64', len(text), 0, row, col)


def _parse_hp(text, scheme):
    s, k = text, None
    m = re.fullmatch(r'(.+)@([0-9]{1,3})', s, re.A)
    if m:
        s, k = m.group(1), int(m.group(2))
    face = '0123456789AB'.find(s[:1].upper()) if s else -1
    if face < 0:
        raise ValueError('not a HEALPix code: %r' % text[:40])
    digits = []
    for ch in s[1:]:
        n = (int(ch, 16) if ch in D.HEX else -1) if scheme == 'hphex' else D.A.find(ch)
        if n < 0:
            raise ValueError('not a HEALPix code: %r' % text[:40])
        digits += [n >> 2, n & 3] if scheme == 'hphex' else [n >> 4, (n >> 2) & 3, n & 3]
    if k is None:
        k = len(digits)
    if not 1 <= k <= len(digits):
        raise ValueError('a HEALPix code of %d characters cannot be order %d' % (len(s), k))
    x = y = 0
    for d in digits[:k]:
        x, y = x * 2 + (d & 1), y * 2 + (d >> 1)
    return ('healpix', k, face, y, x)


def parse(text, grid=None):
    """A code, or a one-code link or query, to its cell. A bare code is read as
    rHEALPix if it is a face letter and digits 0-8, as HEALPix hex if it ends in
    @k; any other bare code needs its grid named ('healpix' or 'hphex', 'hp64',
    'rhealpix', 'b64', 'a' for Alphanumeric), because the alphabets overlap."""
    s = str(text).strip()
    q = D.query_of(s)
    from . import cards
    if any(p.partition('=')[1] and (D.CORE_NAME.match(p.partition('=')[0]) or cards.parse_name(p.partition('=')[0])) for p in q.split('&')):
        c = cell_of_link(q, need_flag=False)
        if c is None:
            raise ValueError('this link holds a shape, a private code or a plain place, not one cell')
        return c
    if '=' in s or '/' in s:
        raise ValueError('not a link to a HEALPix, rHEALPix, Base64 or Alphanumeric code')
    g = grid
    if g in (None, '', 'auto'):
        g = 'rhealpix' if re.fullmatch(r'[NOPQRS][0-8]+', s, re.A) else ('hphex' if re.search(r'@[0-9]{1,3}$', s) else None)
        if g is None:
            raise ValueError('which grid is %r in? Name it: healpix, rhealpix, b64 or a (Alphanumeric)' % s[:40])
    return _parse_as(s, g)


def _parse_as(s, g):
    if g == 'rhealpix':
        f, r, c, k = R.parse(s)
        if k < 1:
            raise ValueError('an rHEALPix cell needs at least one digit')
        return ('rhealpix', k, R.FACES.index(f), r, c)
    if g in ('healpix', 'hphex', 'hp64'):
        return _parse_hp(s, 'hp64' if g == 'hp64' else 'hphex')
    if g == 'b64':
        return _parse_b64(s)
    if g == 'a':
        return _parse_alnum(s)
    raise ValueError("grid must be 'healpix', 'rhealpix', 'b64' or 'a'")


def cell_of_link(link, need_flag=True):
    """The cell of a link that shares a whole cell (a point link with &cell), or
    None. need_flag=False takes any plain HEALPix, rHEALPix or Base64 point link."""
    q = D.query_of(link)
    names = [p.split('=')[0] for p in q.split('&')]
    if (need_flag and 'cell' not in names) or 'pass' in names or 'enc' in names:
        return None
    from . import cards
    for p in q.split('&'):
        k, eq, v = p.partition('=')
        n = cards.parse_name(k) if eq and not D.CORE_NAME.match(k) else None
        if n and (n[0] == 'quad' or (n[0] == 'words' and not n[2]) or n[0] == 'vocab') and not set(n[2]) & set('odr'):
            return _card_cell(n[0], n[1], D._uri_decode(v).strip())
        if k in ('hphex', 'hp64', 'rhealpix', 'b64', 'a') and eq:
            v = D._uri_decode(v)
            return None if '~' in v else _parse_as(v.strip(), k)
    return None


def _card_cell(kind, key, v):
    """The cell of a code from one of the app's other cards (geosonify.cards).
    HEALPix words and quaternary codes name HEALPix cells (None for the half
    cell an odd number of words names); the rest have grids of their own."""
    from . import cards
    if '~' in v:
        return None
    if kind == 'vocab':
        g = cards.grid(key)
        idx = g.tokens(v)
        SPLIT.setdefault(key, g.side); BASES.setdefault(key, 1); LEVEL_WORD.setdefault(key, 'level')
        MAX_LEVEL.setdefault(key, 20); DRAW_LEVEL.setdefault(key, int(42 / math.log2(g.side)))
        row = col = 0
        for i in idx:
            row, col = row * g.side + i // g.side, col * g.side + i % g.side
        return (key, len(idx), 0, row, col)
    face, digits, half = cards.words_cell(v, cards.HPW[key]) if kind == 'words' else cards.quad_digits(v) + (None,)
    if half is not None or not digits:
        return None
    x = y = 0
    for d in digits:
        x, y = x * 2 + (d & 1), y * 2 + (d >> 1)
    return ('healpix', len(digits), face, y, x)


def code(cell):
    """A cell's code: hphex with @k, rHEALPix, Base64 or Alphanumeric, or as its card writes it."""
    grid, level, base, row, col = cell
    if grid not in GRIDS:
        from . import cards
        g, idx = cards.grid(grid), []
        for _ in range(level):
            idx.append(row % g.side * g.side + col % g.side); row //= g.side; col //= g.side
        return g.write(idx[::-1])
    if grid == 'rhealpix':
        return R.write(R.FACES[base], row, col, level)
    if grid == 'healpix':
        digits = [(((row >> b) & 1) << 1) | ((col >> b) & 1) for b in range(level - 1, -1, -1)]
        return H.serialise(base, digits) + '@%d' % level
    out = []
    if grid == 'a':
        for _ in range(level):
            out.append(D.ALNUM[row % 6 * 6 + col % 6])
            row //= 6; col //= 6
        return ''.join(reversed(out))
    for _ in range(level):
        out.append(D.A[((row & 7) << 3) | (col & 7)])
        row >>= 3; col >>= 3
    return ''.join(reversed(out))


def query(cell):
    """The query of a link that shares the whole cell: '...&cell'."""
    return ('hphex' if cell[0] == 'healpix' else cell[0]) + '=' + (code(cell) if cell[0] in GRIDS else quote(code(cell), safe=',')) + '&cell'


def ipix(cell):
    """A HEALPix cell's NESTED pixel number, as healpy, MOCs and Aladin use."""
    grid, level, base, row, col = cell
    if grid != 'healpix':
        return None
    n = base
    for b in range(level - 1, -1, -1):
        n = n * 4 + ((((row >> b) & 1) << 1) | ((col >> b) & 1))
    return n


# ── the hierarchy ───────────────────────────────────────────────────────
def parent(cell):
    grid, level, base, row, col = cell
    if level <= 1:
        return None
    s = SPLIT[grid]
    return (grid, level - 1, base, row // s, col // s)


def children(cell):
    grid, level, base, row, col = cell
    s = SPLIT[grid]
    return [(grid, level + 1, base, row * s + r, col * s + c) for r in range(s) for c in range(s)]


def width_m(grid, level, lat=None):
    """The side of the square with a cell's area, in metres (its mean area for
    HEALPix). A Base64 cell's size depends on its latitude."""
    if grid == 'rhealpix':
        return R.width_m(level)
    if grid == 'healpix':
        return math.sqrt(EARTH_AREA_M2 / 12) * 2.0 ** -level
    h = 180.0 / SPLIT[grid] ** level * 111195
    return h * math.sqrt(2 * max(0.0, math.cos(math.radians(lat or 0.0))))


# ── positions on a cell ─────────────────────────────────────────────────
def _hp_point(face, x, y, ns):
    """A point of a HEALPix face, x and y in units of a pixel, 0..ns. Returns
    (lat, lon); lon is None at a pole."""
    jr = D.JRLL[face] * ns - x - y
    if jr < ns or jr > 3 * ns:
        nr = (jr if jr < ns else 4 * ns - jr) / ns
        lat = 90 - 2 * math.degrees(math.asin(min(1.0, nr / math.sqrt(6))))
        if jr > 3 * ns:
            lat = -lat
        if nr <= 0:
            return lat, None
    else:
        nr = 1.0
        lat = math.degrees(math.asin((2 * ns - jr) / ns * 2 / 3))
    t = (D.JPLL[face] * nr + (x - y) / ns) % 8
    lon = 45.0 * t / nr
    return lat, ((lon + 180) % 360) - 180


_RUL = {'N': (-1.0, 0.75), 'O': (-1.0, 0.25), 'P': (-0.5, 0.25), 'Q': (0.0, 0.25), 'R': (0.5, 0.25), 'S': (-1.0, -0.25)}


def _rhp_point(face, x, y, ns, tri):
    """A point of an rHEALPix face, x (columns) and y (rows, down), 0..ns."""
    f = R.FACES[face]
    ux, uy = _RUL[f]
    X, Y = ux + 0.5 * x / ns, uy - 0.5 * y / ns              # in units of pi
    if f in 'NS':
        s = 1 if f == 'N' else -1
        X, Y = R._rot(-tri if s > 0 else tri, X + 0.75, Y - s * 0.5)
        X += -0.75 + 0.5 * tri
        Y += s * 0.5
    return R._unproject(X * PI, Y * PI)


def _rhp_triangle(face, x, y, ns):
    """The polar triangle (0-3) holding a point of the N or S square."""
    f = R.FACES[face]
    dx, dy = 2 * x - ns, ns - 2 * y                          # from the middle, up positive
    if f == 'N':
        return 2 if dy > abs(dx) else (0 if -dy > abs(dx) else (1 if dx > 0 else 3))
    if f == 'S':
        return 0 if dy > abs(dx) else (2 if -dy > abs(dx) else (1 if dx > 0 else 3))
    return None


def _edge(cell, a, b, tol):
    """Points along the edge from corner a to corner b (x, y in cells of the
    level), both ends included, worked out in one direction whichever way it is
    asked for, so that neighbours agree."""
    if b < a:
        return _edge(cell, b, a, tol)[::-1]
    grid, level, base, row, col = cell
    ns = SPLIT[grid] ** level
    if grid == 'healpix':
        def at(t):
            return _hp_point(base, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ns)
    else:
        tri = _rhp_triangle(base, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ns)

        def at(t):
            return _rhp_point(base, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ns, tri)
    mid = at(0.5)

    def fixed(p, near):                                     # a pole's longitude is that of the edge reaching it
        lat, lon = p
        lon = near if lon is None else lon
        while lon - near > 180:
            lon -= 360
        while lon - near < -180:
            lon += 360
        return lat, lon
    p0, p1 = fixed(at(0.0), mid[1]), fixed(at(1.0), mid[1])

    def off(p, q, t0, t1):
        worst = 0.0
        for k in (0.25, 0.5, 0.75):
            la, lo = fixed(at(t0 + (t1 - t0) * k), (p[1] + q[1]) / 2)
            dla, dlo = la - (p[0] + (q[0] - p[0]) * k), lo - (p[1] + (q[1] - p[1]) * k)
            worst = max(worst, math.hypot(dla * 111195, dlo * 111195 * math.cos(math.radians(la))))
        return worst

    def split(p, q, t0, t1, depth):
        if depth >= 12 or off(p, q, t0, t1) <= tol:
            return []
        t = (t0 + t1) / 2
        m = fixed(at(t), (p[1] + q[1]) / 2)
        return split(p, m, t0, t, depth + 1) + [m] + split(m, q, t, t1, depth + 1)
    return [p0] + split(p0, p1, 0.0, 1.0, 0) + [p1]


def tolerance_for(grid, level, tol=0.5):
    """The departure allowed along a cell's edges: tol metres, or 1/50,000 of
    the cell's width for large cells (keeping their areas right to about that)."""
    return max(tol, width_m(grid, level) * 2e-5)


def ring(cell, tol=0.5):
    """The cell's outline [(lat, lon), ...], closed, longitudes continuous (so
    a cell across 180 degrees runs past it). A cell round a pole is closed
    along the pole, its ring 360 degrees wide."""
    grid, level, base, row, col = cell
    if level > DRAW_LEVEL[grid]:
        raise ValueError('%s %d cells are too small to outline in latitude and longitude (the finest is %d)'
                         % (LEVEL_WORD[grid], level, DRAW_LEVEL[grid]))
    if grid not in ('healpix', 'rhealpix'):
        n = SPLIT[grid] ** level
        t, b = 90 - 180.0 * row / n, 90 - 180.0 * (row + 1) / n
        w, e = -180 + 360.0 * col / n, -180 + 360.0 * (col + 1) / n
        return [(t, w), (b, w), (b, e), (t, e), (t, w)]
    tol = tolerance_for(grid, level, tol)
    x, y = col, row
    corners = [(x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1), (x, y)]
    out = []
    for k in range(4):
        for la, lo in _edge(cell, corners[k], corners[k + 1], tol):
            if out:
                while lo - out[-1][1] > 180:
                    lo -= 360
                while lo - out[-1][1] < -180:
                    lo += 360
            p = (round(la, 12), round(lo, 12))
            if not out or abs(p[0] - out[-1][0]) > 2e-12 or abs(p[1] - out[-1][1]) > 2e-12:
                out.append(p)
    turn = out[-1][1] - out[0][1]
    if abs(turn) > 180:                                     # round a pole
        pole = 90.0 if out[0][0] > 0 else -90.0
        out[-1] = (out[0][0], out[0][1] + math.copysign(360.0, turn))
        out += [(pole, out[-1][1]), (pole, out[0][1])]
        out.append(out[0])
    elif abs(out[-1][0]) == 90 and abs(turn) > 1e-9:
        out.append(out[0])                                  # a corner at a pole, reached along two meridians
    else:
        out[-1] = out[0]
    if sum(p[1] * q[0] - q[1] * p[0] for p, q in zip(out, out[1:])) < 0:
        out.reverse()                                       # anticlockwise, as GeoJSON asks
    mid = (min(p[1] for p in out) + max(p[1] for p in out)) / 2
    shift = -360 * math.floor((mid + 180) / 360)
    return [(la, lo + shift) for la, lo in out] if shift else out


def _clip(r, lon, keep_east):
    """A closed ring cut at a meridian."""
    out = []
    inside = (lambda p: p[1] >= lon) if keep_east else (lambda p: p[1] <= lon)
    for p, q in zip(r, r[1:]):
        if inside(p):
            out.append(p)
        if inside(p) != inside(q) and p[1] != lon and q[1] != lon:
            out.append((p[0] + (q[0] - p[0]) * (lon - p[1]) / (q[1] - p[1]), lon))
    return out + out[:1]


def split_180(r):
    """A ring with continuous longitudes to rings within [-180, 180]."""
    lo, hi = min(p[1] for p in r), max(p[1] for p in r)
    if lo >= -180 and hi <= 180:
        return [r]
    out = []
    for k in range(math.floor((lo + 180) / 360), math.ceil((hi + 180) / 360)):
        west = -180 + 360 * k
        part = r
        if lo < west:
            part = _clip(part, west, True)
        if hi > west + 360:
            part = _clip(part, west + 360, False)
        if len(part) >= 4 and max(p[1] for p in part) - min(p[1] for p in part) > 1e-12:
            out.append([(la, lo_ - 360 * k) for la, lo_ in part])
    return out


def polygons(cell, tol=0.5):
    """The cell as one or more outer rings, cut at 180 degrees."""
    return split_180(ring(cell, tol))


def centre(cell):
    """The cell's centre [lat, lon] (for a point in it, and for links)."""
    grid, level, base, row, col = cell
    if grid == 'rhealpix':
        return R.centre(code(cell))
    if grid == 'healpix':
        return D.healpix_centre(base, [(((row >> b) & 1) << 1) | ((col >> b) & 1) for b in range(level - 1, -1, -1)])
    n = SPLIT[grid] ** level
    return [90 - 180.0 * (2 * row + 1) / (2 * n), -180 + 360.0 * (2 * col + 1) / (2 * n)]


# ── covering ────────────────────────────────────────────────────────────
OUT, SOME, ALL = 0, 1, 2


def _margin(cell, r):
    """How far (degrees) the drawn ring of a cell might miss what its children
    draw: twice the bow between its points, measured."""
    grid, level = cell[0], cell[1]
    if grid not in ('healpix', 'rhealpix'):
        return 0.0
    coslat = max(1e-6, min(math.cos(math.radians(p[0])) for p in r if abs(p[0]) < 90) if any(abs(p[0]) < 90 for p in r) else 1e-6)
    return 2 * tolerance_for(grid, level) / 111195 / coslat + 1e-11


def cover(grid, level, relate, keep, limit=200000, tol=0.5, cancelled=None):
    """The cells of one level that keep(cell, rings) accepts, found from the
    base cells down.

    relate(rings, margin): how an area lies with a larger cell whose outline is
    rings (within [-180, 180]), widened by margin degrees: OUT (apart), ALL (the
    area holds it whole) or SOME. keep(cell, rings) decides a cell of the level
    itself. Raises TooManyCells past limit."""
    level = _check(grid, level)
    if level > DRAW_LEVEL[grid]:
        raise ValueError('%s %d is too fine to outline (the finest is %d)' % (LEVEL_WORD[grid], level, DRAW_LEVEL[grid]))
    s = SPLIT[grid]
    out, count = [], 0
    stack = [(grid, 0, b, 0, 0) for b in range(BASES[grid] - 1, -1, -1)]
    while stack:
        if cancelled is not None and cancelled():
            break
        c = stack.pop()
        rings = polygons(c, tol)
        if c[1] == level:
            if keep(c, rings):
                out.append(c); count += 1
        else:
            how = relate(rings, _margin(c, ring(c, tol)))
            if how == OUT:
                continue
            if how == ALL:
                k = s ** (level - c[1])
                count += k * k
                if count <= limit:
                    out += [(grid, level, c[2], c[3] * k + r, c[4] * k + q) for r in range(k) for q in range(k)]
            else:
                stack += children(c)[::-1]
        if count > limit:
            raise TooManyCells(limit)
    return out


def compact(cells, top=1):
    """The same area in fewer cells: every full set of siblings becomes its
    parent, again and again, up to level top."""
    done, by_level = [], {}
    for c in set(cells):
        by_level.setdefault(c[1], set()).add(c)
    for level in range(max(by_level, default=0), top, -1):
        have = by_level.get(level, set())
        groups = {}
        for c in have:
            groups.setdefault(parent(c), []).append(c)
        for p, kids in groups.items():
            if len(kids) == SPLIT[p[0]] ** 2:
                by_level.setdefault(level - 1, set()).add(p)
            else:
                done += kids
    for level, have in by_level.items():
        if level <= top:
            done += have
    return sorted(done)


def cover_shapely(geom, grid, level, rule='touch', limit=200000, tol=0.5):
    """The cells covering a Shapely geometry in longitude and latitude (within
    [-180, 180]). rule: 'touch' (every cell the shape reaches into), 'centre'
    (cells whose centre is inside, so neighbouring areas never share a cell) or
    'within' (cells wholly inside). Lines always use 'touch'; for points use
    cell_at."""
    from shapely.geometry import MultiPolygon, Point, Polygon
    from shapely.prepared import prep
    pg = prep(geom)
    area = geom.area > 0
    if not area:
        rule = 'touch'

    def poly(rings):
        ps = [Polygon([(lo, la) for la, lo in r]) for r in rings]
        return ps[0] if len(ps) == 1 else MultiPolygon(ps)

    def relate(rings, margin):
        p = poly(rings).buffer(margin) if margin else poly(rings)
        if not pg.intersects(p):
            return OUT
        return ALL if area and pg.contains(p) else SOME

    def keep(c, rings):
        if rule == 'centre':
            la, lo = centre(c)
            return pg.intersects(Point(lo, la))
        p = poly(rings)
        if rule == 'within':
            return pg.covers(p)
        return pg.intersects(p) and not (area and pg.touches(p))
    return cover(grid, level, relate, keep, limit, tol)
