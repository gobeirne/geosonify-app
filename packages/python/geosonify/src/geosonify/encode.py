"""
geosonify.encode: write Geosonify links (core profile v1.5).

The inverse of geosonify.decode. It writes what the app writes: the Base64
grid (8 levels by default, about 1.2 x 1.5 m at mid-latitudes) or HEALPix
codes with @k; paths in the shortest of the app's three payload forms that
reads back exactly (fixed width, variable, gear); groups, holes, segment
modes, circles, rectangles, graticules, labels, styles and sky frames.
Coordinates are (latitude, longitude) in degrees, WGS84 on the Earth.

    >>> from geosonify import encode_point
    >>> encode_point(-43.5225, 172.5811)
    'b64=v-dzcFN-'

Every function returns a query ('b64=...&lbl=...'); link() puts a site in
front of it. Nothing here needs the network.
"""
import math
import re
from urllib.parse import quote

from . import healpix as _hp
from . import rhealpix as _rhp
from .decode import A, decode_path, decode_code, decode_healpix

__all__ = ['encode_code', 'encode_point', 'encode_path', 'encode_polygon', 'encode_points',
           'encode_circle', 'encode_rectangle', 'encode_graticule', 'annotations_query', 'link',
           'DEFAULT_LEVELS', 'DEFAULT_ORDER', 'SITE', 'LONG_LINK']

DEFAULT_LEVELS = 8          # the app's Base64 card default
DEFAULT_ORDER = 22          # the app's HEALPix card default (about 1.5 m)
SITE = 'https://geosonify.org/'
LONG_LINK = 3000            # longer links go in '#?' form, as the app writes them: the server refuses long queries
FRAMES = ('icrs', 'galactic', 'ecliptic', 'date')


# ── single codes ─────────────────────────────────────────────────────────
def encode_code(lat, lon, levels=DEFAULT_LEVELS):
    """(lat, lon) to a Base64-grid code of `levels` characters (spec section 2)."""
    lat, lon = float(lat), float(lon)
    if not (math.isfinite(lat) and math.isfinite(lon)) or abs(lat) > 90:
        raise ValueError('latitude must be within [-90, 90]')
    if not 1 <= int(levels) <= 19:
        raise ValueError('levels must be 1..19')
    lon = ((lon + 180) % 360) - 180 if not -180 <= lon <= 180 else lon
    la0, la1, lo0, lo1 = -90.0, 90.0, -180.0, 180.0
    out = ''
    for _ in range(int(levels)):
        r = min(max(math.floor((la1 - lat) / (la1 - la0) * 8), 0), 7)
        c = min(max(math.floor((lon - lo0) / (lo1 - lo0) * 8), 0), 7)
        out += A[r * 8 + c]
        dl, dn = (la1 - la0) / 8, (lo1 - lo0) / 8
        la1 = la1 - dl * r; la0 = la1 - dl
        lo0 = lo0 + dn * c; lo1 = lo0 + dn
    return out


def _coder(grid, levels, order):
    """One function (lat, lon) -> code for the chosen grid, and the parameter stem."""
    order = _order_for(grid, order)
    if grid == 'b64':
        return (lambda la, lo: encode_code(la, lo, levels)), 'b64', None
    if grid in ('hphex', 'hp64'):
        per = 2 if grid == 'hphex' else 3
        return (lambda la, lo: _hp.code(la, lo, order, grid, suffix=False)), grid, per
    if grid == 'rhealpix':
        return (lambda la, lo: _rhp.code(la, lo, order)), grid, None
    raise ValueError("grid must be 'b64', 'hphex', 'hp64' or 'rhealpix'")


def _order_for(grid, order):
    """The order asked for, or the grid's default (HEALPix order 22, rHEALPix resolution 14)."""
    if order is not None:
        return int(order)
    return _rhp.DEFAULT_RESOLUTION if grid == 'rhealpix' else DEFAULT_ORDER


# ── paths: the app's payload forms (index.html encodeDeltaPath) ──────────
def _prefix(a, b):
    i = 0
    while i < len(a) and i < len(b) and a[i] == b[i]:
        i += 1
    return i


def _gear(codes):
    """DP-optimal gear-change payload (js/core/delta-gear.js encodeGearPath), without the first code."""
    L, S = len(codes[0]), len(codes) - 1
    hk = lambda N: max(1, len('%x' % N))
    hlen = lambda N: 1 + 2 * hk(N)
    need = [0] + [max(1, L - _prefix(codes[s - 1], codes[s])) for s in range(1, S + 1)]
    INF = 1e15
    dp = [[INF] * (L + 1) for _ in range(S + 1)]
    back = [[-1] * (L + 1) for _ in range(S + 1)]
    for g in range(need[1], L + 1):
        dp[1][g] = hlen(g) + g
    for s in range(2, S + 1):
        for g in range(need[s], L + 1):
            best, arg = INF, -1
            for pg in range(1, L + 1):
                if dp[s - 1][pg] >= INF:
                    continue
                cost = dp[s - 1][pg] + (g if pg == g else hlen(g) + g)
                if cost < best:
                    best, arg = cost, pg
            dp[s][g], back[s][g] = best, arg
    gbest = 1
    for g in range(1, L + 1):
        if dp[S][g] < dp[S][gbest]:
            gbest = g
    gear = [0] * (S + 1); gear[S] = gbest
    for s in range(S, 1, -1):
        gear[s - 1] = back[s][gear[s]]
    out, cur, payload = [], 0, ''
    for s in range(1, S + 1):
        if gear[s] != cur:
            if cur:
                out.append('d' * hk(cur) + ('%X' % cur).rjust(hk(cur), '0') + payload)
            cur, payload = gear[s], ''
        payload += codes[s][L - cur:]
    out.append('d' * hk(cur) + ('%X' % cur).rjust(hk(cur), '0') + payload)
    return '~'.join(out)


def _fixed(first, infos):
    """tryFixedWidthDeltasV2: one width for every delta, with *k escapes."""
    if len(infos) < 2:
        return None
    lens = [len(d) for d, full in infos]
    mx, mn = max(lens), min(lens)
    if mx == mn and 1 <= mx <= 15:
        return '%X=' % mx + ''.join(full[-mx:] for d, full in infos)
    best = None
    for w in range(max(1, mn), min(15, mx + 2) + 1):
        out, ok = '%X=' % w, True
        for d, full in infos:
            if len(d) <= w:
                out += full[-w:]
            elif len(d) <= 9:
                out += '*%d%s' % (len(d), full[-len(d):])
            else:
                ok = False; break
        if ok and (best is None or len(out) < len(best)):
            best = out
    variable = '~'.join(d for d, full in infos)
    return best if best is not None and len(best) < len(variable) + 2 else None


def _payload(codes, modes, decode_one):
    """The shortest payload that decodes back to exactly these codes."""
    first = codes[0]
    infos = []
    for c in codes[1:]:
        m = _prefix(first, c)
        infos.append((c[m:] if m < len(c) else c, c))     # JS slice(-0) is the whole code
    if modes and 'R' in modes and not all(x == 'R' for x in modes):
        return _mixed(first, infos, modes, codes, decode_one)
    cands = []
    f = _fixed(first, infos)
    if f:
        cands.append(f)
    cands.append('~'.join(d for d, full in infos))
    if len(codes) >= 3:
        cands.append(_gear(codes))

    def reads_back(enc):
        if not enc or (enc[0] == 'R' and len(enc) > 1 and enc[1] in '0123456789abcdefABCDEF'):
            return False
        try:
            g = decode_path(first + '~' + enc, False, decode_one)
        except Exception:
            return False
        return 'R' not in g['modes'] and len(g['pts']) == len(codes) and \
            all(_same(p, decode_one(c)) for p, c in zip(g['pts'], codes))
    safe = [c for c in cands if reads_back(c)]
    if not safe and len(codes) >= 2:
        g = _gear(codes)
        if reads_back(g):
            safe.append(g)
    if not safe:
        pieces = []
        for d, full in infos:
            for w in range(max(1, len(d)), len(full) + 1):
                if not full[-w:].startswith('R'):
                    pieces.append(full[-w:]); break
            else:
                pieces = None; break
        if pieces:
            d0, full0 = infos[0]
            for w in range(max(1, len(d0)), len(full0) + 1):
                enc = '~'.join([full0[-w:]] + pieces[1:])
                if reads_back(enc):
                    safe.append(enc); break
    if not safe:
        raise ValueError('no payload form of this path reads back exactly')
    return min(safe, key=len)                       # first of the shortest, as the app


def _mixed(first, infos, modes, codes, decode_one):
    """Geodesic and rhumb sides mixed: the variable form with an R before each
    rhumb delta (section 3.1). A delta of a geodesic side that happens to begin
    with R would be read as a flag, so it is lengthened (a longer end of the
    same code is still a correct delta) until it does not; then the first is
    lengthened until the payload cannot be read as another form. (The app
    writes such deltas as they are: B27.)"""
    pieces = []
    for i, (d, full) in enumerate(infos):
        if modes[i] == 'R':
            pieces.append('R' + d); continue
        for w in range(max(1, len(d)), len(full) + 1):
            if not full[-w:].startswith('R'):
                pieces.append(full[-w:]); break
        else:
            raise ValueError('this path cannot be written exactly: side %d is geodesic but the code of '
                             'vertex %d begins with R, which the format reads as "rhumb" in a path mixing '
                             'the two (section 3.1). Make that side rhumb too, or all sides geodesic' % (i, i + 1))
    want_modes = list(modes)

    def ok(enc):
        try:
            g = decode_path(first + '~' + enc, False, decode_one)
        except Exception:
            return False
        return len(g['pts']) == len(codes) and all(_same(p, decode_one(c)) for p, c in zip(g['pts'], codes)) \
            and g['modes'][:len(want_modes)] == want_modes
    enc = '~'.join(pieces)
    if ok(enc):
        return enc
    d0, full0 = infos[0]
    for w in range(len(d0) + 1, len(full0) + 1):
        p0 = full0[-w:]
        if modes[0] == 'R':
            p0 = 'R' + p0
        elif p0.startswith('R'):
            continue
        enc = '~'.join([p0] + pieces[1:])
        if ok(enc):
            return enc
    raise ValueError('this path cannot be written exactly: its first side is a rhumb line and the '
                     'first delta begins with a hexadecimal digit, which the format reads as "every side '
                     'is rhumb". Make the first side geodesic, or start the path at its other end')


def _same(a, b):
    return a[0] == b[0] and a[1] == b[1]


def _closed(pts):
    return list(pts[0]) == list(pts[-1])


def _group(points, coder, decode_one, modes=None):
    codes = [coder(la, lo) for la, lo in points]
    if len(codes) == 1:
        return codes[0]
    return codes[0] + '~' + _payload(codes, modes, decode_one)


def _decoder(grid, order):
    if grid == 'b64':
        return decode_code
    if grid == 'rhealpix':
        return _rhp.centre
    order = _order_for(grid, order)
    return lambda c: decode_healpix(c, grid, order)


def _state_order(value, grid, order):
    """A code or path with its HEALPix order stated on the first code ('@22'), where
    the code's length alone would be read as a deeper one (core profile section 7)."""
    if grid not in ('hphex', 'hp64'):
        return value
    k = _order_for(grid, order)
    first, sep, rest = value.partition('~')
    if (len(first) - 1) * (2 if grid == 'hphex' else 3) == k:
        return value
    return '%s@%d%s%s' % (first, k, sep, rest)


def _earth_only(grid, ann):
    if grid == 'rhealpix' and ann.get('frame') not in (None, 'earth'):
        raise ValueError('rHEALPix is a grid on the Earth: use b64, hphex or hp64 on the sky')


def _segment_flags(modes, nseg):
    """('d' or 'dr', lin= value or None, per-segment modes for the payload)."""
    if modes is None:
        return '', None, None
    if isinstance(modes, str) and len(modes) == 1:
        modes = modes * nseg
    modes = list(modes)
    if len(modes) == nseg + 1:                    # as decode_link gives them: one per vertex, the last unused
        modes = modes[:nseg]
    if len(modes) != nseg or any(m not in 'GRL' for m in modes):
        raise ValueError('modes must be one of G, R, L per segment (%d segments)' % nseg)
    lin = [i for i, m in enumerate(modes) if m == 'L']
    rest = ['G' if m == 'L' else m for m in modes]
    flag = 'r' if rest and all(m == 'R' for m in rest) and not lin else ''
    linq = None
    if lin:
        linq = '*' if len(lin) == nseg else _ranges(lin)
    return flag, linq, (None if flag else rest)


def _ranges(idx):
    out, i = [], 0
    while i < len(idx):
        j = i
        while j + 1 < len(idx) and idx[j + 1] == idx[j] + 1:
            j += 1
        out.append(str(idx[i]) if i == j else '%d-%d' % (idx[i], idx[j]))
        i = j + 1
    return ','.join(out)


# ── public encoders ──────────────────────────────────────────────────────
def encode_point(lat, lon, levels=DEFAULT_LEVELS, grid='b64', order=None, **ann):
    """A point. grid='hphex' or 'hp64' writes a HEALPix code at `order` (with @k;
    22 if not given); grid='rhealpix' an rHEALPix code at resolution `order` (14)."""
    order = _order_for(grid, order)
    _earth_only(grid, ann)
    if grid == 'b64':
        q = 'b64=' + encode_code(lat, lon, levels)
    elif grid in ('hphex', 'hp64'):
        q = grid + '=' + _hp.code(lat, lon, order, grid)
    elif grid == 'rhealpix':
        q = grid + '=' + _rhp.code(lat, lon, order)
    else:
        raise ValueError("grid must be 'b64', 'hphex', 'hp64' or 'rhealpix'")
    return q + annotations_query(**ann)


def encode_path(points, modes=None, levels=DEFAULT_LEVELS, grid='b64', order=None, **ann):
    """A line through `points` [(lat, lon), ...]. modes: None (all geodesic),
    one letter for every segment ('G' geodesic, 'R' rhumb, 'L' linear), or one
    letter per segment. Repeat the first point at the end to close it."""
    pts = [tuple(p) for p in points]
    if len(pts) < 2:
        raise ValueError('a path needs at least two points')
    coder, stem, _ = _coder(grid, levels, order)
    _earth_only(grid, ann)
    flag, linq, payload_modes = _segment_flags(modes, len(pts) - 1)
    value = _state_order(_group(pts, coder, _decoder(grid, order), payload_modes), grid, order)
    return stem + 'd' + flag + '=' + value + annotations_query(lin=linq, **ann)


def encode_polygon(rings, levels=DEFAULT_LEVELS, grid='b64', order=None, linear=False, **ann):
    """An area. `rings` is one ring [(lat, lon), ...], or [outer, hole, hole, ...],
    or a list of such polygons (a multipolygon). Rings are closed for you.
    linear=True writes lin=* (edges straight in latitude and longitude, as
    GeoJSON, WKT and shapefiles read them); otherwise edges are geodesics."""
    polys = _as_polygons(rings)
    coder, stem, _ = _coder(grid, levels, order)
    _earth_only(grid, ann)
    dec = _decoder(grid, order)
    parts = []
    for poly in polys:
        for k, ring in enumerate(poly):
            r = [tuple(p) for p in ring]
            if not _closed(r):
                r.append(r[0])
            if len(r) < 4:
                raise ValueError('a ring needs at least three distinct points')
            parts.append((':' if k else '') + _state_order(_group(r, coder, dec), grid, order))
    return stem + 'd=' + '~~~'.join(parts) + annotations_query(lin='*' if linear else None, **ann)


def _as_polygons(rings):
    """One ring, one polygon [outer, holes...], or many polygons -> many polygons."""
    def depth(x):
        d = 0
        while isinstance(x, (list, tuple)) and x and not isinstance(x, (str, bytes)):
            x = x[0]; d += 1
        return d
    k = depth(rings)
    if k == 2:
        return [[rings]]
    if k == 3:
        return [rings]
    if k == 4:
        return rings
    raise ValueError('rings: a ring of (lat, lon), a list of rings, or a list of polygons')


def encode_points(points, levels=DEFAULT_LEVELS, grid='b64', order=None, **ann):
    """Separate points in one link (each a one-vertex group, section 3.2)."""
    coder, stem, _ = _coder(grid, levels, order)
    _earth_only(grid, ann)
    return stem + 'd=' + '~~~'.join(_state_order(coder(la, lo), grid, order) for la, lo in points) + annotations_query(**ann)


def _b36(n, width):
    s = ''
    while True:
        n, r = divmod(n, 36); s = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[r] + s
        if not n:
            break
    return s.rjust(width, '0')


def _len_field(m):
    """A whole number of metres as a section 4.2 length field ('.'-padded Base36)."""
    m = int(round(m))
    if m < 36 ** 2:
        return _b36(m, 2)
    d = 3
    while m >= 36 ** d:
        d += 1
    return '.' * (d - 2) + _b36(m, d)


def encode_circle(lat, lon, radius_m, levels=DEFAULT_LEVELS, **ann):
    """A geodesic circle, radius in whole metres (the '.'-padded Base36 form the app writes)."""
    r = int(round(radius_m))
    if r < 0:
        raise ValueError('radius must not be negative')
    d = 3
    while r >= 36 ** d:
        d += 1
    return 'b64=' + encode_code(lat, lon, levels) + '~' + '.' * (d - 2) + _b36(r, d) + annotations_query(**ann)


def encode_rectangle(lat, lon, bearing_deg, length_m, width_m, levels=DEFAULT_LEVELS, **ann):
    """A rectangle round its centre: side `length_m` runs at `bearing_deg`
    (whole degrees clockwise from north), side `width_m` across it; whole metres."""
    a = int(round(bearing_deg)) % 360
    return ('b64=' + encode_code(lat, lon, levels) + '~' + _b36(a, 2) + _len_field(length_m) + _len_field(width_m)
            + annotations_query(**ann))


def encode_graticule(lat, lon, lon_span_deg, lat_span_deg=None, ns_m=None, levels=DEFAULT_LEVELS, **ann):
    """A box along meridians and parallels round its centre: a longitude span in
    degrees, and either a latitude span in degrees or a north-south extent in metres."""
    if (lat_span_deg is None) == (ns_m is None):
        raise ValueError('give lat_span_deg or ns_m')
    g = lambda x: ('%.6f' % x).rstrip('0').rstrip('.')
    tail = g(lat_span_deg) + 'deg' if lat_span_deg is not None else '%dm' % int(round(ns_m))
    return 'b64=' + encode_code(lat, lon, levels) + '~~' + g(lon_span_deg) + 'deg_' + tail + annotations_query(**ann)


# ── annotations, frames and links ────────────────────────────────────────
PALETTE = {'ef4444': 'r', 'f97316': 'o', 'facc15': 'y', '22c55e': 'g', '06b6d4': 'c', '3b82f6': 'b',
           '8b5cf6': 'v', 'd946ef': 'm', 'f9a8d4': 'p', '9ca3af': 'n', '111827': 'k', 'f9fafb': 'w'}


def _esc(s):
    """As the app (js/lib/geosonify-annotations.js enc): encodeURIComponent, then
    ':' and ',' put back. + # & % = and spaces stay escaped (section 8)."""
    return quote(s, safe="-_.!~*'()").replace('%3A', ':').replace('%2C', ',')


def annotations_query(labels=None, styles=None, frame=None, epoch=None, lin=None):
    """The parameters after the code, in the app's order: frame=/epoch= (the
    sky), lbl= (labels {index: text}), sty= (styles), lin=. A style is a dict
    {'on': 'points'|'sides', 'from': i, 'to': j, 'colour': 'y' or 'facc15',
    'width': 3, 'dash': False}, or the raw form 's0-3:y,w3'."""
    out = ''
    if frame is not None and frame != 'earth':
        if frame not in FRAMES:
            raise ValueError('frame must be one of ' + ', '.join(FRAMES))
        out += '&frame=' + frame
        if epoch:
            if not re.fullmatch(r'[JB]\d{4}(\.\d+)?', str(epoch)):
                raise ValueError('epoch like J2000, J2016.0 or B1950')
            out += '&epoch=' + str(epoch)
    for i, text in sorted((labels or {}).items(), key=lambda kv: int(kv[0])):
        t = re.sub(r'\s+', ' ', str(text)).strip()[:60]
        if t:
            out += '&lbl=' + _esc('%d:%s' % (int(i), t))
    for st in styles or []:
        if isinstance(st, str):
            out += '&sty=' + _esc(st); continue
        a, b = int(st['from']), int(st.get('to', st['from']))
        col = str(st['colour']).lower().lstrip('#')
        col = PALETTE.get(col, col)
        if not (col in PALETTE.values() or re.fullmatch(r'[0-9a-f]{6}', col)):
            raise ValueError('colour must be a palette letter or six hex digits')
        s = ('p' if st.get('on', 'sides') == 'points' else 's') + str(a) + ('-%d' % b if b != a else '') + ':' + col
        if st.get('width') is not None:
            w = float(st['width'])
            if not 0.5 <= w <= 12:
                raise ValueError('width must be 0.5..12 px')
            s += ',w' + (('%d' % w) if w == int(w) else ('%.1f' % w))
        if st.get('dash'):
            s += ',dash'
        out += '&sty=' + _esc(s)
    if lin:
        out += '&lin=' + lin
    return out


def link(query, site=SITE, private=None):
    """A full link: site + '?' + query, or the private '#?' form (never sent to
    a server). By default, '#?' only when the link would be longer than
    LONG_LINK, which the server can refuse; True or False chooses."""
    if private is None:
        private = len(site) + 1 + len(query) > LONG_LINK
    return site + ('#?' if private else '?') + query
