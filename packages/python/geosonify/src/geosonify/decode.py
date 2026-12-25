"""
geosonify.decode: read Geosonify links (core profile v1.5).

A faithful port of spec/core-profile-v1-reference.js
(https://github.com/gobeirne/geosonify-app). It reads the core profile only:
Base64-grid and HEALPix (hphex, hp64) points and paths in every payload form,
groups, holes, linear segments (lin=), circle/rectangle/graticule suffixes,
lbl=/sty= annotations, and frame=/epoch= (v1.5).
It also reads rHEALPix links (rhealpix=, rhealpixd=, rhealpixdr=), which use
the profile's path and shape forms on another grid (geosonify.rhealpix), and
links from the app's Alphanumeric card (a=, ad=, adr=), the same on a 6 x 6
grid; sets of points in any of these (code~~~code~~~code); and the app's words,
NATO, emoji, music, HexByte, coordinates and grid references (geosonify.cards).
Obfuscated, passphrase and encrypted links are outside the core profile and
raise ValueError. Coordinates are [latitude, longitude] in degrees: WGS84 on
the Earth; in a sky frame, that frame's latitude and longitude (ICRS:
declination, and right ascension folded into [-180, 180)).

    >>> from geosonify import decode_link
    >>> decode_link('b64=v-dzcFN-')['point']
    [-43.52250516414642, 172.58110642433167]
"""
import math
import re
from urllib.parse import unquote

from . import rhealpix as _rhealpix

__all__ = ['decode_link', 'query_of', 'decode_code', 'decode_path', 'decode_shape', 'decode_healpix',
           'healpix_centre', 'parse_annotations', 'parse_linear', 'parse_frame']

A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
HEX = '0123456789abcdefABCDEF'
ALNUM = '0123456789abcdefghijklmnopqrstuvwxyz'      # the Alphanumeric card, 6 x 6, row-major


def _hex_digit(ch):
    return ch is not None and ch != '' and ch in HEX


def decode_code(code):
    """A Base64-grid code to the centre of its cell (spec section 2)."""
    la0, la1, lo0, lo1 = -90.0, 90.0, -180.0, 180.0
    for ch in code:
        i = A.find(ch)
        if i < 0:
            raise ValueError('not Base64: ' + ch)
        dl, dn = (la1 - la0) / 8, (lo1 - lo0) / 8
        la1 = la1 - dl * (i >> 3); la0 = la1 - dl
        lo0 = lo0 + dn * (i & 7); lo1 = lo0 + dn
    return [(la0 + la1) / 2, (lo0 + lo1) / 2]


def decode_alnum(code):
    """An Alphanumeric-card code to the centre of its cell. The app shows these
    in groups (thp-9da-hrg) and reads them in either case, so this does too."""
    code = plain_alnum(code)
    if not code:
        raise ValueError('empty code')
    la0, la1, lo0, lo1 = -90.0, 90.0, -180.0, 180.0
    for ch in code[:20]:                       # as deep as the app reads
        i = ALNUM.find(ch)
        if i < 0:
            raise ValueError('not an Alphanumeric code: ' + ch)
        dl, dn = (la1 - la0) / 6, (lo1 - lo0) / 6
        la1 = la1 - dl * (i // 6); la0 = la1 - dl
        lo0 = lo0 + dn * (i % 6); lo1 = lo0 + dn
    return [(la0 + la1) / 2, (lo0 + lo1) / 2]


def plain_alnum(code):
    return re.sub('[\\s\\-\u2010-\u2015\u00B7]+', '', code).lower()


def decode_path(value, r_flag=False, decode_one=None):
    """A path value: first code, then a payload in any of the four forms (section 3)."""
    parts = value.split('~')
    first, mark = _unmarked(parts[0])                # section 7: a HEALPix path states its order once
    L = len(first)
    codes = [first]; R = []
    glob = bool(r_flag)
    p = parts[1] if len(parts) > 1 else ''
    if p and re.match(r'^R[0-9A-Fa-f]', p):          # capital R only (B26)
        glob = True; p = p[1:]; parts[1] = p
    legacy = 0
    m = re.match(r'^([0-9A-Fa-f])(.+)$', p or '', re.S)
    if m:
        n = int(m.group(1), 16)
        if 0 < n < L and '=' not in p and len(m.group(2)) >= n and len(m.group(2)) % n == 0:
            legacy = n
    if re.match(r'^[0-9A-Fa-f]=', p or ''):                                  # fixed width
        w = int(p[0], 16); rest = ''.join(parts[1:])[2:]
        while rest:
            if rest[0] == '*':
                k = int(rest[1]) if len(rest) > 1 and rest[1].isdigit() else 0
                if not k > 0:
                    break
                d = rest[2:2 + k]; rest = rest[2 + k:]
            else:
                if not w > 0:
                    break
                d = rest[:w]; rest = rest[w:]
            codes.append(first[:L - len(d)] + d); R.append(False)
    elif (re.match(r'^d[0-9A-Fa-f]', p or '') and '=' not in p) or legacy:   # gear (and legacy gear)
        cur = first
        for s in parts[1:]:
            if s[:1] == 'd':
                K = 0
                while K < len(s) and s[K] == 'd':
                    K += 1
                try:
                    N = int(s[K:2 * K], 16)
                except ValueError:
                    N = 0
                pay = s[2 * K:]
                if not N > 0:
                    continue
            else:
                m = re.match(r'^([0-9A-Fa-f])(.+)$', s, re.S)
                n = int(m.group(1), 16) if m else 0
                if m and 0 < n < L and len(m.group(2)) % n == 0:
                    N = n; pay = m.group(2)
                else:                                                        # relative to the PREVIOUS code
                    cur = cur[:L - len(s)] + s; codes.append(cur); R.append(False); continue
            for j in range(0, len(pay), N):
                cur = cur[:L - N] + pay[j:j + N]; codes.append(cur); R.append(False)
    else:                                                                    # variable
        for s in parts[1:]:
            r = False
            if s[:1] == 'R' and len(s) > 1:
                r = True; s = s[1:]
            codes.append(first[:L - len(s)] + s); R.append(r)
    pts = [(decode_one or decode_code)(c + mark) for c in codes]
    modes = ['R' if glob else 'G' for _ in pts]
    for i, r in enumerate(R):                    # R on the delta for vertex i+1 = segment i -> i+1
        if r:
            modes[i] = 'R'
    return {'pts': pts, 'modes': modes}


UNIT = {'mm': 0.001, 'cm': 0.01, 'm': 1, 'km': 1000, 'ft': 0.3048, 'mi': 1609.344}
RES = {'2': 0.001, '1': 0.01, '0': 0.1, '7': 1, '4': 10, '5': 100, '6': 1000}


def _len(s):
    m = re.match(r'^([\d.]+)\s*(mm|cm|km|ft|mi|m)?$', str(s))
    return float(m.group(1)) * UNIT[m.group(2) or 'm'] if m else float('nan')


def _len_var(s, i):
    unit = 1
    if i < len(s) and s[i] == '!':
        unit = RES.get(s[i + 1] if i + 1 < len(s) else '', 1); i += 2
    p = 0
    while i < len(s) and s[i] in '.~':
        p += 1; i += 1
    n = s[i:i + 2 + p]
    if len(n) < 2 + p:
        raise ValueError('truncated')
    return int(n, 36) * unit, i + 2 + p


def _checksum_char(t):
    s = 0
    for c in t:
        s = (s + ord(c)) % 36
    return '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[s]


def _num(x):
    """JS-style number: whole floats become ints (so 500.0 compares as 500)."""
    return int(x) if isinstance(x, float) and x.is_integer() else x


def decode_shape(payload, graticule=False):
    """A shape suffix: circle, rectangle or graticule (section 4)."""
    if not graticule:                                                        # circles first, exact lengths
        if re.match(r'^[A-Za-z0-9_-][A-P]$', payload):
            return {'type': 'circle', 'radius': (A.find(payload[0]) << 4) | A.find(payload[1])}
        if re.match(r'^[0-9A-Z]{2}$', payload) and re.search(r'[A-Z]', payload):
            return {'type': 'circle', 'radius': int(payload, 36)}
        m = re.match(r'^([.~]+)([0-9A-Z]+)$', payload)
        if m and len(m.group(2)) == 2 + len(m.group(1)):
            return {'type': 'circle', 'radius': int(m.group(2), 36)}
    else:
        m = re.match(r'^(~*)([0-9A-Z]+)$', payload)
        if m and len(m.group(2)) == 3 + len(m.group(1)):
            return {'type': 'circle', 'radius': int(m.group(2), 36)}
    # A trailing checksum character is removed (section 4.3). B32 (v1.6): a
    # payload with no checksum can end, by chance, in the checksum of the rest
    # (the rectangle "7J!6ZP!6VJ"); if the shortened payload cannot be read,
    # the payload as written is read instead.
    if len(payload) > 3 and _checksum_char(payload[:-1]) == payload[-1]:
        try:
            return _shape_body(payload[:-1], graticule)
        except (ValueError, IndexError):
            pass
    return _shape_body(payload, graticule)


def _shape_body(payload, graticule):
    f = payload.split('_')
    if graticule:
        def ang(x):
            mm = re.match(r'^([\d.]+)deg$', x, re.I)
            if mm:
                return float(mm.group(1))
            mm = re.match(r"^([\d.]+)(?:'|\u2019|min)$", x, re.I)
            return float(mm.group(1)) / 60 if mm else None
        if len(f) == 2 and (ang(f[0]) or 0) > 0 and (ang(f[1]) or 0) > 0:
            return {'type': 'graticule', 'lonSpanDeg': _num(ang(f[0])), 'latSpanDeg': _num(ang(f[1]))}
        if len(f) == 2 and re.search(r'deg|^[\d.]+_', payload):
            return {'type': 'graticule', 'lonSpanDeg': _num(float(re.match(r'^[\d.]+', f[0]).group(0))), 'nsMeters': _num(_len(f[1]))}
        if re.match(r'^[A-Za-z0-9_-]{7}$', payload):
            v = 0
            for c in payload:
                v = (v << 6) | A.find(c)
            v >>= 1
            return {'type': 'graticule', 'lonSpanDeg': _num(((v >> 25) & 0xFFFF) / 100), 'nsMeters': v & 0x1FFFFFF}
        a, nxt = _len_var(payload, 0); b, _ = _len_var(payload, nxt)
        return {'type': 'graticule', 'lonSpanDeg': _num(a / 1000), 'nsMeters': _num(b)}
    if len(f) == 3:
        return {'type': 'rect', 'thetaDeg': _num(float(re.match(r'^[\d.]+', f[0]).group(0))), 'L': _num(_len(f[1])), 'S': _num(_len(f[2]))}
    if re.match(r'^\d+m?$', payload):
        return {'type': 'circle', 'radius': _num(float(payload.rstrip('m')))}
    if re.match(r'^[A-Za-z0-9_-]{5}$', payload):
        v = 0
        for c in payload:
            v = (v << 6) | A.find(c)
        v >>= 1
        return {'type': 'rect', 'thetaDeg': (v >> 20) & 0x1FF, 'L': (v >> 10) & 0x3FF, 'S': v & 0x3FF}
    a, nxt = _len_var(payload, 2); b, _ = _len_var(payload, nxt)
    return {'type': 'rect', 'thetaDeg': int(payload[:2], 36), 'L': _num(a), 'S': _num(b)}


JRLL = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]
JPLL = [1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7]


def healpix_centre(face, digits):
    """Centre of a NESTED HEALPix pixel given its face and quaternary digits (section 7)."""
    # v1.4: past order 500 the order-500 ancestor's centre is the same point to
    # double precision (and keeps the reference decoder's doubles finite).
    digits = digits[:500]
    ns = 2 ** len(digits); x = y = 0
    for d in digits:                       # x in the even bits, y in the odd
        x = x * 2 + (d & 1); y = y * 2 + (d >> 1)
    jr = JRLL[face] * ns - x - y - 1
    if jr < ns:
        nr = jr; z = 1 - nr * nr / (3 * ns * ns); ks = 0
    elif jr > 3 * ns:
        nr = 4 * ns - jr; z = nr * nr / (3 * ns * ns) - 1; ks = 0
    else:
        nr = ns; z = (2 * ns - jr) * 2 / (3 * ns); ks = (jr - ns) & 1
    jp = (JPLL[face] * nr + x - y + 1 + ks) / 2
    if jp > 4 * ns:
        jp -= 4 * ns
    if jp < 1:
        jp += 4 * ns
    lon = (jp - (ks + 1) * 0.5) * (90 / nr)
    if lon >= 180:
        lon -= 360
    return [90 - math.acos(z) * 180 / math.pi, lon]


def decode_healpix(code, scheme, order=None):
    """An hphex or hp64 code (optionally with @k) to its pixel centre."""
    s = code.strip(); k = order
    if not s:
        raise ValueError('empty code')
    at = s.rfind('@')
    if at > 0 and re.fullmatch(r'@[0-9]{1,3}', s[at:]):   # v1.4: up to 3 digits
        k = int(s[at + 1:]); s = s[:at]
    face = '0123456789AB'.find(s[0].upper())
    if face < 0:
        raise ValueError('bad face')
    d = []
    for ch in s[1:]:                    # v1.4 (B23): a character outside the alphabet is refused
        if scheme == 'hphex':
            if ch not in HEX:
                raise ValueError('not hex: %r' % ch)
            n = int(ch, 16); d += [n >> 2, n & 3]
        else:
            n = A.find(ch)
            if n < 0:
                raise ValueError('not Base64: %r' % ch)
            d += [n >> 4, (n >> 2) & 3, n & 3]
    if k is None:
        k = len(d)                      # no @k: the most the length allows
    return healpix_centre(face, d[:k])


PALETTE = {'r': 'ef4444', 'o': 'f97316', 'y': 'facc15', 'g': '22c55e', 'c': '06b6d4', 'b': '3b82f6',
           'v': '8b5cf6', 'm': 'd946ef', 'p': 'f9a8d4', 'n': '9ca3af', 'k': '111827', 'w': 'f9fafb'}
STRIP = re.compile('[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]')


def _uri_decode(s):
    """decodeURIComponent: '+' stays '+', bad escapes raise."""
    if re.search(r'%(?![0-9A-Fa-f]{2})', s):
        raise ValueError('bad escape')
    return unquote(s, errors='strict')


def query_of(link):
    """The query of a link (section 1.1): what follows "#?" if the link has one
    (the fragment carrier, which wins), else what follows the first "?", else
    the whole text (it is already a query)."""
    s = str(link)
    h = s.find('#?')
    if h >= 0:
        return s[h + 2:]
    i = s.find('?')
    return s[i + 1:] if i >= 0 else s


def parse_annotations(query):
    """lbl= and sty= parameters (section 8)."""
    labels, styles = {}, []
    for kv in query_of(query).split('&'):
        eq = kv.find('=')
        if eq < 0:
            continue
        key = kv[:eq]
        try:
            val = _uri_decode(kv[eq + 1:])
        except (ValueError, UnicodeDecodeError):
            continue
        c = val.find(':')
        if c < 0:
            continue
        head, body = val[:c], val[c + 1:]
        if key == 'lbl' and re.match(r'^\d{1,7}$', head) and len(labels) < 500:
            t = re.sub(r'\s+', ' ', STRIP.sub('', body)).strip()
            t = t[:60].strip()
            if t:
                labels[str(int(head))] = t
        elif key == 'sty' and len(styles) < 500:
            m = re.match(r'^([ps])(\d{1,7})(?:-(\d{1,7}))?$', head)
            if not m:
                continue
            a = int(m.group(2)); b = int(m.group(3)) if m.group(3) is not None else a
            if b < a or b - a >= 5000:
                continue
            bits = body.split(',')
            col = PALETTE.get(bits[0].lower()) or (bits[0].lower() if re.match(r'^[0-9a-fA-F]{6}$', bits[0]) else None)
            if not col:
                continue
            w, dash, ok = None, False, True
            for x in bits[1:]:
                wm = re.match(r'^w(\d{1,2}(?:\.\d)?)$', x)
                if x == 'dash' and not dash:
                    dash = True
                elif wm and w is None and 0.5 <= float(wm.group(1)) <= 12:
                    w = _num(float(wm.group(1)))
                else:
                    ok = False; break
            if ok:
                styles.append({'on': 'points' if m.group(1) == 'p' else 'sides', 'from': a, 'to': b,
                               'colour': col, 'width': w, 'dash': dash})
    return {'labels': labels, 'styles': styles}


def _closed_ring(pts):
    if len(pts) < 4:
        return False
    a, b = pts[0], pts[-1]
    dy = (a[0] - b[0]) * 111195
    dx = (a[1] - b[1]) * 111195 * math.cos(a[0] * math.pi / 180)
    return math.sqrt(dx * dx + dy * dy) <= 1


def _groups_of(value, decode_one):
    """Groups (section 3.2) and holes (3.3, v1.1): ':' marks a hole in the outer ring before it."""
    out, last_outer_closed = [], False
    for raw in value.split('~~~'):
        hole = raw[:1] == ':'
        g = decode_one(raw[1:] if hole else raw)
        if hole:
            if not last_outer_closed or not _closed_ring(g['pts']):
                continue
        else:
            last_outer_closed = _closed_ring(g['pts'])
        g['hole'] = hole
        out.append(g)
    return out


def parse_linear(query):
    """lin= (section 3.4, v1.3): {'all': True}, {'all': False, 'idx': set}, or None."""
    for kv in query_of(query).split('&'):
        if kv[:4] != 'lin=':
            continue
        try:
            v = _uri_decode(kv[4:]).strip()
        except (ValueError, UnicodeDecodeError):
            return None
        if v == '*':
            return {'all': True}
        if not re.match(r'^\d{1,6}(-\d{1,6})?(,\d{1,6}(-\d{1,6})?)*\Z', v):
            return None
        idx = set()
        for part in v.split(','):
            ab = [int(x) for x in part.split('-')]
            a = ab[0]; b = ab[1] if len(ab) > 1 else ab[0]
            if b < a or b - a > 100000:
                return None
            idx.update(range(a, b + 1))
        return {'all': False, 'idx': idx}
    return None


def _apply_linear(groups, spec):
    """Mark linear segments: whole or not at all (section 3.4)."""
    if not spec:
        return groups
    starts, base = set(), 0
    for g in groups:
        starts.update(base + i for i in range(len(g['pts']) - 1))
        base += len(g['pts'])
    if not starts:
        return groups
    if not spec['all'] and not spec['idx'] <= starts:
        return groups
    base = 0
    for g in groups:
        g['modes'] = ['L' if (spec['all'] or (base + i) in spec['idx']) else m for i, m in enumerate(g['modes'])]
        base += len(g['pts'])
    return groups


CORE_NAME = re.compile(r'^(?:b64[odrc]*|hphex[odrcj]*|hp64[odrcj]*|rhealpix[odrj]*|a[odrc]*)$')   # rHEALPix, Alphanumeric: beside the profile
FRAMES = ('earth', 'icrs', 'galactic', 'ecliptic', 'date')


def _core_param(q):
    """Section 1 (v1.5): the first parameter, anywhere in the query, with a core
    name, or the name of another card this package reads."""
    from . import cards
    for part in q.split('&'):
        eq = part.find('=')
        if eq > 0 and (CORE_NAME.match(part[:eq]) or cards.parse_name(part[:eq])):
            return part[:eq], _uri_decode(part[eq + 1:])
    raise ValueError('not a core parameter')


def parse_frame(query):
    """frame= and epoch= (section 1.2, v1.5). {} for the Earth (no frame, or
    frame=earth); otherwise {'frame': ...} and, if given, {'epoch': 'J2000'}.
    An unknown frame or a malformed epoch raises ValueError."""
    frame = epoch = None
    for part in query_of(query).split('&'):
        eq = part.find('=')
        if eq < 0:
            continue
        k, v = part[:eq], _uri_decode(part[eq + 1:]).strip()
        if k == 'frame' and frame is None:
            frame = v.lower()
        if k == 'epoch' and epoch is None:
            epoch = v
    if frame is None or frame == 'earth':
        return {}
    if frame not in FRAMES:
        raise ValueError('unknown frame: ' + frame)
    out = {'frame': frame}
    if epoch is not None:
        m = re.fullmatch(r'([JB]?)(\d{4}(?:\.\d+)?)', epoch)   # a bare year is Julian
        if not m or not (1000 <= float(m.group(2)) <= 3000):
            raise ValueError('bad epoch: ' + epoch)
        out['epoch'] = (m.group(1) or 'J') + m.group(2)
    return out


def decode_link(query):
    """A Geosonify link (or just its query) to a point, groups of paths, or a
    shape (section 1), with 'frame' (and 'epoch') added for a sky link."""
    q = query_of(query)
    out = _decode_core(q)
    out.update(parse_frame(q))
    return out


def _decode_core(q):
    name, value = _core_param(q)
    if not CORE_NAME.match(name):
        from . import cards
        return cards.read(q, name, value)[0]
    hp = re.match(r'^(hphex|hp64)([odrcj]*)$', name)
    if hp:
        if re.search(r'[oj]', hp.group(2)):
            raise ValueError('obfuscated: outside the core profile')
        one = lambda c: decode_healpix(c, hp.group(1))
        return _decode_grid(q, hp.group(2), value, one)
    rh = re.match(r'^rhealpix([odrj]*)$', name)
    if rh:
        if re.search(r'[oj]', rh.group(1)):
            raise ValueError('obfuscated: outside the core profile')
        return _decode_grid(q, rh.group(1), value, _rhealpix.centre)
    m = re.match(r'^(b64|a)([odrc]*)$', name)
    if 'o' in m.group(2):
        raise ValueError('obfuscated: outside the core profile')
    return _decode_grid(q, m.group(2), value, decode_code if m.group(1) == 'b64' else decode_alnum)


def _unmarked(code):
    """A code without its HEALPix order, and the order as written ('@22' or '')."""
    at = re.match(r'^([^@]+)(@[0-9]{1,3})\Z', code)
    return at.groups() if at else (code, '')


def _is_point_set(value):
    """code~~~code~~~...: a set of points, every code written whole. Two
    tildes and a "~" are also how a graticule's payload can begin, so a lone
    second part counts as a point only if it is as long as the first and could
    not be a long graticule circle (~ and four capitals or digits). A second
    part with an "@k" is always a point: no payload has one."""
    parts = value.split('~~~')
    if len(parts) < 2 or any(not p or '~' in p for p in parts):
        return False
    if len(parts) > 2 or '@' in parts[1]:
        return True
    return len(_unmarked(parts[0])[0]) == len(parts[1]) and not re.match(r'^[0-9A-Z]{4}$', parts[1])


def _is_full_path(value):
    """code~code~code...: a path written without deltas (the app's delta option
    off). Three codes or more, each as long as the first; R before a rhumb one."""
    p = value.split('~'); p[0] = _unmarked(p[0])[0]
    return len(p) > 2 and '' not in p and all(len(c) == len(p[0]) or (c[0] == 'R' and len(c) == len(p[0]) + 1) for c in p)


def _full_path(value, one):
    p = value.split('~'); p[0], mark = _unmarked(p[0]); n = len(p[0])     # the first code's order holds for the path
    return {'pts': [one(c[-n:] + mark) for c in p], 'modes': ['R' if len(c) > n else 'G' for c in p[1:]] + ['G']}


def _point_set(value, one):
    return {'groups': [{'pts': [one(c)], 'modes': ['G'], 'hole': False} for c in value.split('~~~')]}


def _decode_grid(q, flags, value, one):
    """A point, paths (flag d; r: every side rhumb) or a shape on the grid whose
    codes one() reads."""
    if 'd' in flags:
        return {'groups': _apply_linear(_groups_of(value, lambda g: decode_path(g, 'r' in flags, one)), parse_linear(q))}
    if _is_point_set(value):
        return _point_set(value, one)
    t = value.find('~')
    if t < 0:
        return {'point': one(value)}
    if _is_full_path(value):
        g = _full_path(value, one)
        g['modes'] = ['R' if 'r' in flags else x for x in g['modes']]
        return {'groups': _apply_linear([dict(g, hole=False)], parse_linear(q))}
    rest = value[t + 1:]; grat = rest.startswith('~')
    return {'centre': one(value[:t]), 'shape': decode_shape(rest[1:] if grat else rest, grat)}
