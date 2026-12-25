"""
geosonify.private: the three ways the app keeps a place private, outside the
core profile, each a frozen format of the app (spec/ in the repository):

  grid passphrase   FROZEN-FORMAT-SPEC.md (grid-passphrase v1). A passphrase
                    shuffles the Base64 grid at every level, chained on the
                    cells chosen before, so a code is still a real place, but
                    the right one only with the same passphrase. A link that
                    asks for it carries &pass; the passphrase never travels.
  obfuscation       FROZEN-GEOCODEC-OBFUSCATION.md. A public, self-keyed jumble
                    (flag 'o': b64o=, b64od=) so neighbouring places do not look
                    alike. Anyone can undo it; it hides nothing from this module.
  encryption        FROZEN-AES-URL-V1.md (?enc=). PBKDF2-HMAC-SHA256 and
                    AES-256-GCM over the whole query: the place, labels, colours,
                    picture and imagery. Real confidentiality.

The Base64 grid of the core profile is handled in all three, and links from the
app's Alphanumeric, word, NATO, emoji, music and HexByte cards, and HEALPix words,
are read in all three (geosonify.cards). rHEALPix codes
made with a passphrase are too (rhealpix-pass-v1, FROZEN-GIS-PASS-V1.md:
rhealpix_key and rhealpix_unkey, and decode_link). HEALPix hex, Base64
and quaternary keyed codes, H3, and obfuscated rHEALPix codes (rhealpix-obf-v1,
still a draft) are not.

    >>> from geosonify import private
    >>> q = private.encode_point(-43.5225, 172.5811, passphrase='correct horse')
    >>> private.decode_link(q, passphrase='correct horse')['point']
    [-43.52250516414642, 172.58110642433167]

Checked against the frozen vectors in spec/ (selftest()) and against the
app itself, both ways.
"""
import base64
import hashlib
import os
import re
import struct
import unicodedata
from functools import lru_cache
from urllib.parse import quote, unquote

from . import decode as D
from . import encode as E
from . import rhealpix as R

__all__ = ['decode_link', 'needs_passphrase', 'encode_point', 'encode_groups', 'encrypt_query',
           'decrypt_query', 'keyed_code', 'keyed_decode', 'obfuscate', 'keyed_flat', 'rhealpix_key', 'rhealpix_unkey']

A = D.A                                       # the Base64 grid, 8 x 8, row-major
ROWS = COLS = 8
GRID_V1_PREFIX = 'geosonify-grid-pass-v1|'    # FROZEN
ENC_VERSION = 1                               # FROZEN (blob byte 0)
ENC_ITERATIONS = 600000                       # the app's default (travels in the blob)


# ── grid passphrase v1 (FROZEN-FORMAT-SPEC.md §1) ───────────────────────
@lru_cache(maxsize=4096)
def _order(passphrase, chain, n=64):
    """order[p]: the base-grid index at shuffled position p."""
    if not passphrase:
        return tuple(range(n))
    pre = (GRID_V1_PREFIX + unicodedata.normalize('NFC', passphrase) + '|chain:' + chain).encode('utf-8')
    keys = [hashlib.sha3_512(pre + struct.pack('<I', i)).digest() for i in range(n)]
    return tuple(sorted(range(n), key=lambda i: (keys[i], i)))


def keyed_flat(passphrase, chain='', alphabet=A):
    """The Base64 grid (or another square one, given row by row) shuffled by
    passphrase at the level after chain."""
    o = _order(passphrase or '', chain, len(alphabet))
    return ''.join(alphabet[i] for i in o)


def keyed_code(lat, lon, levels, passphrase):
    """A point to its Base64 code with a grid passphrase (card-renderer.js
    _encodeCardCoordinateInternal, the chained path, with its own bounds
    arithmetic). An empty passphrase gives the plain code."""
    if not passphrase:
        return E.encode_code(lat, lon, levels)
    la0, la1, lo0, lo1 = -90.0, 90.0, -180.0, 180.0
    code, chain = [], ''
    for _ in range(levels):
        flat = keyed_flat(passphrase, chain)
        rf = (la1 - lat) / (la1 - la0)
        cf = (lon - lo0) / (lo1 - lo0)
        r = min(ROWS - 1, int(_floor(rf * ROWS)))
        c = min(COLS - 1, int(_floor(cf * COLS)))
        idx = r * COLS + c
        code.append(flat[idx])
        chain += (',' if chain else '') + str(idx)
        dl, dn = (la1 - la0) / ROWS, (lo1 - lo0) / COLS
        la1 = la1 - dl * r; la0 = la1 - dl
        lo0 = lo0 + dn * c; lo1 = lo0 + dn
    return ''.join(code)


def _floor(x):
    import math
    return math.floor(x)


def keyed_decode(code, passphrase, alphabet=A):
    """A Base64 (or, with alphabet=decode.ALNUM, Alphanumeric) code made with a
    grid passphrase to the centre of its cell."""
    side = 8 if len(alphabet) == 64 else 6
    la0, la1, lo0, lo1 = -90.0, 90.0, -180.0, 180.0
    chain = ''
    for ch in code:
        flat = keyed_flat(passphrase, chain, alphabet)
        idx = flat.find(ch)
        if idx < 0:
            raise ValueError('not %s: %s' % ('Base64' if side == 8 else 'an Alphanumeric code', ch))
        r, c = idx // side, idx % side
        dl, dn = (la1 - la0) / side, (lo1 - lo0) / side
        la1 = la1 - dl * r; la0 = la1 - dl
        lo0 = lo0 + dn * c; lo1 = lo0 + dn
        chain += (',' if chain else '') + str(idx)
    return [(la0 + la1) / 2, (lo0 + lo1) / 2]


# ── rhealpix-pass-v1 (FROZEN-GIS-PASS-V1.md §1, §2) ─────────────────────
def _usable(passphrase):
    if any(unicodedata.category(ch) in ('Cs', 'Cn') for ch in passphrase):
        raise ValueError('this passphrase has characters Unicode does not define, so it cannot key an rHEALPix code')
    return passphrase


def _rhp_walk(code, passphrase, back):
    if str(code) != str(code).strip():                      # the frozen format takes the code alone (§2)
        raise ValueError('not an rHEALPix code: %r' % (str(code)[:40],))
    f, row, col, res = R.parse(code)
    if not passphrase:
        return R.write(f, row, col, res)
    _usable(passphrase)
    tokens = [R.FACES.index(f)] + [int(ch) for ch in str(code)[1:]]
    true, out = [], []
    for i, t in enumerate(tokens):
        order = _order(passphrase, 'rhealpix-pass-v1:' + ','.join(map(str, true)), 9 if i else 6)
        v = order[t] if back else order.index(t)
        out.append(v)
        true.append(v if back else t)
    return R.FACES[out[0]] + ''.join(map(str, out[1:]))


def rhealpix_key(code, passphrase):
    """An rHEALPix code keyed with a passphrase: still a valid code of the same
    resolution, somewhere else. Dropping digits still gives the larger cell's."""
    return _rhp_walk(code, passphrase, False)


def rhealpix_unkey(code, passphrase):
    """The true rHEALPix code of a keyed one."""
    return _rhp_walk(code, passphrase, True)


# ── obfuscation (FROZEN-GEOCODEC-OBFUSCATION.md §1) ─────────────────────
_R = [0, 36, 3, 41, 18, 1, 44, 10, 45, 2, 62, 6, 43, 15, 61, 28, 55, 25, 21, 56, 27, 20, 39, 8, 14]
_RC = [1, 0, 0, 89, 0, 28, 0, 169, 0, 2, 0, 7, 0, 0x8000000a, 0, 0x80000008, 0, 0x80000001, 0, 0x80000080,
       0, 0x8b, 0, 0x8a, 0, 0x81, 0, 0x80000081, 0, 0x80000008, 0, 0x83, 0, 0x8000000b, 0, 0x8000001b, 0, 0x1b]
M32 = 0xffffffff


def _rotl64(hi, lo, n):
    n &= 63
    if n == 0:
        return hi, lo
    if n < 32:
        return ((hi << n) | (lo >> (32 - n))) & M32, ((lo << n) | (hi >> (32 - n))) & M32
    n -= 32
    return ((lo << n) | (hi >> (32 - n))) & M32, ((hi << n) | (lo >> (32 - n))) & M32


def _keccakf(a):
    for rnd in range(24):
        C = [0] * 10; Dd = [0] * 10; B = [0] * 50
        for x in range(5):
            lo = hi = 0
            for y in range(5):
                i = 2 * (x + 5 * y); lo ^= a[i]; hi ^= a[i + 1]
            C[2 * x] = lo; C[2 * x + 1] = hi
        for x in range(5):
            r, s = (x + 4) % 5, (x + 1) % 5
            rh, rl = _rotl64(C[2 * s + 1], C[2 * s], 1)
            Dd[2 * x] = C[2 * r] ^ rl; Dd[2 * x + 1] = C[2 * r + 1] ^ rh
        for y in range(5):
            for x in range(5):
                i = 2 * (x + 5 * y); a[i] ^= Dd[2 * x]; a[i + 1] ^= Dd[2 * x + 1]
        for y in range(5):
            for x in range(5):
                i2 = x + 5 * y; j = y + ((2 * x + 3 * y) % 5) * 5
                rh, rl = _rotl64(a[2 * i2 + 1], a[2 * i2], _R[i2])
                B[2 * j] = rl; B[2 * j + 1] = rh
        for y in range(5):
            for x in range(5):
                i3 = 2 * (x + 5 * y); iN = 2 * (((x + 1) % 5) + 5 * y); iNN = 2 * (((x + 2) % 5) + 5 * y)
                a[i3] = (B[i3] ^ ((~B[iN]) & B[iNN])) & M32
                a[i3 + 1] = (B[i3 + 1] ^ ((~B[iN + 1]) & B[iNN + 1])) & M32
        if 2 * rnd < len(_RC):
            a[0] ^= _RC[2 * rnd]; a[1] ^= _RC[2 * rnd + 1]


def geocodec_hash_hex(s):
    """The codec engine's hash (NOT SHA3-512: see the spec, §1.0)."""
    a = [0] * 50
    pos, block = 0, 72
    for t in s.encode('utf-8'):
        a[(pos >> 2) * 2] ^= (t & 0xff) << ((pos & 3) * 8)
        pos += 1
        if pos == block:
            _keccakf(a); pos = 0
    a[(pos >> 2) * 2] ^= 0x06 << ((pos & 3) * 8)
    a[((block - 1) >> 2) * 2] ^= 0x80 << (((block - 1) & 3) * 8)
    _keccakf(a)
    out, p = [], 0
    for _ in range(64):
        out.append('%02x' % ((a[(p >> 2) * 2] >> ((p & 3) * 8)) & 0xff))
        p += 1
        if p == block:
            _keccakf(a); p = 0
    return ''.join(out)


@lru_cache(maxsize=4096)
def _obf_order(n, last):
    """order[p]: which symbol the shuffled grid holds at position p."""
    h = geocodec_hash_hex(','.join(str(i) for i in range(n)) + '|' + str(last))
    while len(h) < 3 * n:
        h += geocodec_hash_hex(h)
        if len(h) > 10000:
            break
    seed = h[:3 * n]
    w = len(seed) // n or 1
    keys = [int(seed[i * w:i * w + w], 16) for i in range(n)]
    return tuple(sorted(range(n), key=lambda i: (keys[i], i)))


@lru_cache(maxsize=4096)
def _obf_shuffled(flat, last):
    return ''.join(flat[i] for i in _obf_order(len(flat), last))


def obfuscate(mode, code, flat):
    """applyIndexObfuscation: mode 'encode' or 'decode'; flat is the 64
    characters the code was written in (the passphrase's first-level grid
    when there is one). The last character never changes."""
    if not code:
        return code
    n = len(flat)
    if any(ch not in flat for ch in code):
        return code
    last = flat.find(code[-1])
    sh = _obf_shuffled(flat, last)
    idx = [sh.find(ch) for ch in code]
    tail = idx.pop()
    out = []
    for j, p in enumerate(idx):
        d = len(idx) - j
        q = (p - d + n) % n if mode == 'encode' else (p + d) % n
        if mode == 'encode' and p - d + n < 0:          # JS remainder of a negative: the left part is dropped
            return sh[tail]
        out.append(sh[q])
    return ''.join(out) + sh[tail]


# ── paths (index.html encodeDeltaPath / expandDeltaPayloadRaw) ──────────
def _gear_suffix(mode, suffix, flat, undo=None):
    """obfuscateGearSuffix / deobfuscateGearSuffix, as shipped: a part's first
    character read as a hex chunk width N (so a 'd' header is read as 13)."""
    fn = undo or (lambda s: obfuscate(mode, s, flat))
    out = []
    for part in [p for p in suffix.split('~') if p]:
        h = part[0]
        try:
            n = int(h, 16)
        except ValueError:
            n = 0
        pay = part[1:]
        if 1 <= n <= 15:
            s = ''
            for j in range(0, len(pay), n):
                d = pay[j:j + n]
                s += fn(d) if len(d) == n else d
            out.append(h + s)
        else:
            out.append(fn(part))
    return '~'.join(out)


def _expand(value, obf, flat, undo=None, gear_text=None):
    """A group's value to its raw (de-obfuscated, still keyed) codes and per-side
    rhumb flags, reading the payload form from what is written (as the app does)."""
    parts = value.split('~')
    glob = False
    if len(parts) > 1:
        s = parts[1].strip()
        if s.startswith('R') and len(s) > 1 and re.match(r'^[0-9a-f]', s[1:], re.I):
            glob = True; parts[1] = s[1:]
    first = parts[0]
    deob = (undo or (lambda s: obfuscate('decode', s, flat))) if obf else (lambda s: s)
    first_raw = deob(first)
    second = parts[1].strip() if len(parts) > 1 else ''
    fixed = bool(re.match(r'^[0-9A-Fa-f]=', second))
    gm = re.match(r'^([0-9A-Fa-f])(.+)$', second, re.S)
    n = int(gm.group(1), 16) if gm else 0
    old_gear = bool(gm) and 0 < n < len(first) and '=' not in second and len(gm.group(2)) >= n and len(gm.group(2)) % n == 0
    new_gear = bool(re.match(r'^d[0-9A-Fa-f]', second)) and '=' not in second
    codes, rh = [first_raw], []
    if len(parts) == 1:
        pass
    elif fixed:
        w = int(second[0], 16)
        rest = second[2:] + ''.join(parts[2:])
        while rest:
            if rest[0] == '*':
                k = int(rest[1]) if len(rest) > 1 and rest[1].isdigit() else 0
                if not k > 0:
                    break
                d = rest[2:2 + k]; rest = rest[2 + k:]; back_by = len(d)
            else:
                if not w > 0:
                    break
                d = rest[:w]; rest = rest[w:]; back_by = w       # the stated width, even if the last is shorter
            codes.append(first_raw[:max(0, len(first_raw) - back_by)] + deob(d)); rh.append(False)
    elif old_gear or new_gear:
        suffix = '~'.join(parts[1:])
        raw = first_raw + '~' + (_gear_suffix('decode', suffix, flat, undo) if obf else suffix)
        to, back = gear_text or ((lambda s: s), (lambda s: s))      # gears count symbols; the other forms count as JavaScript does
        g = D.decode_path(to(raw), False, lambda c: c)
        codes = [back(c) for c in g['pts']]; rh = [False] * (len(codes) - 1)
    else:
        for s in parts[1:]:
            s = s.strip()
            if not s:
                continue
            r = False
            if s.startswith('R') and len(s) > 1:
                r = True; s = s[1:]
            codes.append(first_raw[:max(0, len(first_raw) - len(s))] + deob(s)); rh.append(r)
    return codes, rh, glob


def _decode_group(value, r_flag, passphrase, obf, alphabet=A):
    flat = keyed_flat(passphrase, '', alphabet)
    codes, rh, glob = _expand(value, obf, flat)
    pts = [keyed_decode(c, passphrase, alphabet) for c in codes]
    glob = glob or r_flag
    modes = ['R' if glob else 'G' for _ in pts]
    for i, r in enumerate(rh):
        if r:
            modes[i] = 'R'
    return {'pts': pts, 'modes': modes}


# ── links ───────────────────────────────────────────────────────────────
def needs_passphrase(query):
    """'encrypted' for ?enc=, 'passphrase' for a link that asks for one
    (&pass), else None."""
    q = D.query_of(query)
    names = [p.split('=')[0] for p in q.split('&')]
    if 'enc' in names:
        return 'encrypted'
    if 'pass' in names:
        return 'passphrase'
    return None


def decode_link(query, passphrase=None, grid_passphrase=None):
    """Like geosonify.decode_link, but also reads obfuscated Base64 and Alphanumeric links (b64o,
    b64od, ao, aod…), links made with a grid passphrase (a wrong one gives a
    wrong place, which cannot be detected), and encrypted links (?enc=; a wrong
    passphrase raises ValueError). passphrase opens an encrypted link and, for
    any other link, keys its codes; grid_passphrase keys the codes inside an
    encrypted link when that is a different passphrase (by default the same
    one, if the decrypted link asks for one with &pass). Returns the decoded
    link with 'query' (the plain query read: for an encrypted link, the
    decrypted one) and 'privacy' (any of 'encrypted', 'passphrase', 'obfuscated').
    """
    q = D.query_of(query)
    privacy = []
    enc = _param(q, 'enc')
    if enc is not None:
        if not passphrase:
            raise ValueError('this link is encrypted: it needs its passphrase')
        plain = decrypt_query(enc, passphrase)
        if plain is None:
            raise ValueError('wrong passphrase (or a damaged link)')
        q = plain.lstrip('?')
        privacy.append('encrypted')
        passphrase_grid = grid_passphrase or (passphrase if _param(q, 'pass') is not None else None)
    else:
        passphrase_grid = grid_passphrase or passphrase
    name, value = D._core_param(q)
    m = re.match(r'^(b64|a)([odrc]*)$', name)
    if not D.CORE_NAME.match(name):                     # the app's other cards (geosonify.cards)
        from . import cards
        out, hidden = cards.read(q, name, value, passphrase_grid or '', private=True)
        privacy += hidden
        out.update(D.parse_frame(q))
    elif not m:
        rh = re.match(r'^rhealpix([odrj]*)$', name)
        if rh and re.search(r'[oj]', rh.group(1)):
            raise ValueError('obfuscated rHEALPix links (rhealpixj=) are still a draft format, which only the app reads')
        if rh and passphrase_grid:
            privacy.append('passphrase')
            out = D._decode_grid(q, rh.group(1), value, lambda c: R.centre(rhealpix_unkey(c, passphrase_grid)))
            out.update(D.parse_frame(q))
        elif re.search(r'[oj]', name[4:] if name.startswith('hp') else '') or passphrase_grid:
            raise ValueError('only Base64, Alphanumeric and rHEALPix links can be read here with a passphrase, and only the '
                             'first two with obfuscation')
        else:
            out = D.decode_link(q)
    else:
        flags = m.group(2)
        grid = A if m.group(1) == 'b64' else D.ALNUM
        clean = (lambda c: c) if grid is A else D.plain_alnum
        obf = 'o' in flags
        pw = passphrase_grid or ''
        if not obf and not pw:
            out = D.decode_link(q)
        else:
            if obf:
                privacy.append('obfuscated')
            if pw:
                privacy.append('passphrase')
            if 'd' in flags:
                one = lambda g: _decode_group(g, 'r' in flags, pw, obf, grid)
                out = {'groups': D._apply_linear(D._groups_of(value, one), D.parse_linear(q))}
            else:
                flat = keyed_flat(pw, '', grid)

                def one(code):
                    code = clean(code)
                    return keyed_decode(obfuscate('decode', code, flat) if obf else code, pw, grid)
                t = value.find('~')
                if D._is_point_set(value):
                    out = D._point_set(value, one)
                elif t < 0:
                    out = {'point': one(value)}
                else:
                    c = one(value[:t])
                    rest = value[t + 1:]; grat = rest.startswith('~')
                    out = {'centre': c, 'shape': D.decode_shape(rest[1:] if grat else rest, grat)}
            out.update(D.parse_frame(q))
    out['query'] = q
    out['privacy'] = privacy
    return out


def _param(q, key):
    for part in q.split('&'):
        k, eq, v = part.partition('=')
        if k == key:
            return unquote(v) if eq else ''
    return None


def encode_point(lat, lon, levels=8, passphrase=None, obfuscated=False, ask=True, labels=None, styles=None):
    """A point with a grid passphrase and/or obfuscation. ask adds &pass, so the
    app asks the recipient for the passphrase (it never goes in the link)."""
    code = keyed_code(lat, lon, levels, passphrase or '')
    if obfuscated:
        code = obfuscate('encode', code, keyed_flat(passphrase or '', ''))
    q = 'b64' + ('o' if obfuscated else '') + '=' + code
    q += E.annotations_query(labels=labels or None, styles=styles or None)
    if passphrase and ask:
        q += '&pass'
    return q


def encode_groups(groups, levels=8, passphrase=None, obfuscated=False, ask=True, labels=None, styles=None):
    """Groups [{pts [(lat, lon)], modes ['G'|'R'|'L'], hole}] with a grid
    passphrase and/or obfuscation, written as the app writes them: each code
    keyed, deltas taken from the keyed codes, then each delta (and each group's
    first code) obfuscated on its own. Only the variable delta form is written,
    lengthened where needed until the whole value reads back with this module."""
    pw = passphrase or ''
    flat = keyed_flat(pw, '')
    if len(groups) == 1 and len(groups[0]['pts']) == 1:
        la, lo = groups[0]['pts'][0]
        return encode_point(la, lo, levels, passphrase, obfuscated, ask, labels, styles)
    allmodes, base = [], 0
    for g in groups:
        n = len(g['pts'])
        m = list(g.get('modes') or [])[:max(0, n - 1)]
        m += ['G'] * (max(0, n - 1) - len(m))
        g['modes'] = [x if x in 'GRL' else 'G' for x in m]
        allmodes += [(base + i, x) for i, x in enumerate(g['modes'])]
        base += n
    lin = [i for i, m in allmodes if m == 'L']
    rest = [m for i, m in allmodes if m != 'L']
    rflag = bool(rest) and all(m == 'R' for m in rest) and not lin
    enc = (lambda s: obfuscate('encode', s, flat)) if obfuscated else (lambda s: s)
    parts = []
    for g in groups:
        raw = [keyed_code(la, lo, levels, pw) for la, lo in g['pts']]
        modes = ['G' if m == 'L' else m for m in g['modes']]
        want_r = [False] * (len(raw) - 1) if rflag else [m == 'R' for m in modes]
        body = _group_value(raw, want_r, enc, obfuscated, flat, pw, rflag)
        if body is None:                                         # core profile §6: no exact form
            body = _group_value(raw, [False] * (len(raw) - 1), enc, obfuscated, flat, pw, rflag)
        parts.append((':' if g.get('hole') else '') + body)
    stem = 'b64' + ('o' if obfuscated else '') + 'd' + ('r' if rflag else '')
    linq = None
    if lin:
        linq = '*' if len(lin) == len(allmodes) else E._ranges(lin)
    q = stem + '=' + '~~~'.join(parts) + E.annotations_query(labels=labels or None, styles=styles or None, lin=linq)
    if passphrase and ask:
        q += '&pass'
    return q


def _group_value(raw, want_r, enc, obf, flat, pw, rflag):
    first = raw[0]
    if len(raw) == 1:
        return enc(first)

    def delta(code, w):
        return enc(code[-w:])

    ws = []
    for c in raw[1:]:
        k = 0
        while k < min(len(first), len(c)) and first[k] == c[k]:
            k += 1
        ws.append(max(1, len(c) - k))

    def build(ws):
        pieces = []
        for i, (c, w) in enumerate(zip(raw[1:], ws)):
            pieces.append(('R' if want_r[i] else '') + delta(c, w))
        return enc(first) + '~' + '~'.join(pieces)

    def ok(v):
        try:
            codes, rh, glob = _expand(v, obf, flat)
        except Exception:
            return False
        if glob or codes != raw:
            return False
        return [bool(x) for x in rh] == [bool(x) for x in want_r]

    ws = list(ws)
    for _ in range(64):
        v = build(ws)
        if ok(v):
            return v
        changed = False
        for i, c in enumerate(raw[1:]):                       # a geodesic delta must not begin with R
            if not want_r[i] and delta(c, ws[i]).startswith('R') and ws[i] < len(c):
                ws[i] += 1; changed = True
        if not changed:
            if ws[0] < len(raw[1]):                           # the first must not read as a header
                ws[0] += 1
            else:
                return None
    return None


# ── encryption (FROZEN-AES-URL-V1.md) ───────────────────────────────────
def _b64url(b):
    return base64.urlsafe_b64encode(b).decode('ascii').rstrip('=')


def _unb64url(s):
    s = s.replace('-', '+').replace('_', '/').replace(' ', '+')
    return base64.b64decode(s + '=' * (-len(s) % 4))


def _key(passphrase, salt, iterations):
    return hashlib.pbkdf2_hmac('sha256', unicodedata.normalize('NFC', passphrase).encode('utf-8'), salt, iterations, 32)


def encrypt_query(query, passphrase, iterations=ENC_ITERATIONS, _salt=None, _iv=None, _pad=None):
    """A query string (no '?') to the enc= value (base64url)."""
    if not passphrase:
        raise ValueError('an encrypted link needs a passphrase')
    pt = query.lstrip('?').encode('utf-8')
    if len(pt) > 65535:
        raise ValueError('too long to encrypt (over 65,535 bytes)')
    if not 1 <= iterations <= 0xFFFFFF:
        raise ValueError('iterations out of range')
    salt = _salt if _salt is not None else os.urandom(16)
    iv = _iv if _iv is not None else os.urandom(12)
    inner = struct.pack('>H', len(pt)) + pt
    padn = (-len(inner)) % 32
    inner += (_pad[:padn] if _pad is not None else os.urandom(padn))
    header = bytes([ENC_VERSION]) + iterations.to_bytes(3, 'big') + salt + iv
    ct = _gcm_encrypt(_key(passphrase, salt, iterations), iv, inner, header)
    return _b64url(header + ct)


def decrypt_query(blob, passphrase):
    """The enc= value to its query string, or None on any failure."""
    try:
        b = _unb64url(blob)
    except Exception:
        return None
    if len(b) < 48 or b[0] != ENC_VERSION:
        return None
    try:
        it = int.from_bytes(b[1:4], 'big')
        key = _key(passphrase, b[4:20], it)
        plain = _gcm_decrypt(key, b[20:32], b[32:], b[:32])
    except Exception:
        return None
    if plain is None or len(plain) < 2:
        return None
    n = struct.unpack('>H', plain[:2])[0]
    if n > len(plain) - 2:
        return None
    return plain[2:2 + n].decode('utf-8', 'replace')


def _gcm_encrypt(key, iv, data, aad):
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        return AESGCM(key).encrypt(iv, data, aad)
    except ImportError:
        return _AesGcm(key).encrypt(iv, data, aad)


def _gcm_decrypt(key, iv, ct, aad):
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        try:
            return AESGCM(key).decrypt(iv, ct, aad)
        except Exception:
            return None
    except ImportError:
        return _AesGcm(key).decrypt(iv, ct, aad)


# A plain AES-256-GCM (FIPS 197, SP 800-38D), for Pythons without the
# 'cryptography' package (QGIS's, often). Slow, but links are short.
_SBOX = None


def _sbox():
    global _SBOX
    if _SBOX is None:
        s = [0] * 256
        p = q = 1
        while True:
            p = p ^ ((p << 1) & 0xff) ^ (0x1b if p & 0x80 else 0)
            q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff
            if q & 0x80:
                q ^= 0x09
            x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4))
            s[p] = (x ^ 0x63) & 0xff
            if p == 1:
                break
        s[0] = 0x63
        _SBOX = s
    return _SBOX


def _xt(b):
    return ((b << 1) ^ 0x1b) & 0xff if b & 0x80 else b << 1


class _AesGcm:
    def __init__(self, key):
        S = _sbox()
        nk, nr = len(key) // 4, {16: 10, 24: 12, 32: 14}[len(key)]
        w = [list(key[4 * i:4 * i + 4]) for i in range(nk)]
        rc = 1
        for i in range(nk, 4 * (nr + 1)):
            t = list(w[i - 1])
            if i % nk == 0:
                t = [S[b] for b in t[1:] + t[:1]]; t[0] ^= rc; rc = _xt(rc)
            elif nk > 6 and i % nk == 4:
                t = [S[b] for b in t]
            w.append([a ^ b for a, b in zip(w[i - nk], t)])
        self.rk = [sum(w[4 * r:4 * r + 4], []) for r in range(nr + 1)]
        self.nr = nr
        self.H = int.from_bytes(self.block(bytes(16)), 'big')

    def block(self, b):
        S = _sbox()
        s = [x ^ k for x, k in zip(b, self.rk[0])]
        for r in range(1, self.nr + 1):
            s = [S[x] for x in s]
            s = [s[(i + 4 * (i % 4)) % 16] for i in range(16)]           # ShiftRows (column-major state)
            if r != self.nr:
                t = []
                for c in range(4):
                    a = s[4 * c:4 * c + 4]
                    x = a[0] ^ a[1] ^ a[2] ^ a[3]
                    t += [a[i] ^ x ^ _xt(a[i] ^ a[(i + 1) % 4]) for i in range(4)]
                s = t
            s = [x ^ k for x, k in zip(s, self.rk[r])]
        return bytes(s)

    def _gmul(self, x):
        y, v = 0, self.H
        for i in range(127, -1, -1):
            if (x >> i) & 1:
                y ^= v
            v = (v >> 1) ^ (0xe1 << 120) if v & 1 else v >> 1
        return y

    def _ghash(self, aad, ct):
        y = 0
        for data in (aad, ct):
            for i in range(0, len(data), 16):
                blk = data[i:i + 16]
                y = self._gmul(y ^ int.from_bytes(blk + bytes(16 - len(blk)), 'big'))
        y = self._gmul(y ^ ((len(aad) * 8) << 64 | (len(ct) * 8)))
        return y

    def _ctr(self, j0, data):
        out = bytearray()
        c = int.from_bytes(j0, 'big')
        for i in range(0, len(data), 16):
            c = (c & ~0xffffffff) | ((c + 1) & 0xffffffff)
            ks = self.block(c.to_bytes(16, 'big'))
            out += bytes(a ^ b for a, b in zip(data[i:i + 16], ks))
        return bytes(out)

    def encrypt(self, iv, data, aad):
        j0 = iv + b'\x00\x00\x00\x01'
        ct = self._ctr(j0, data)
        tag = (self._ghash(aad, ct) ^ int.from_bytes(self.block(j0), 'big')).to_bytes(16, 'big')
        return ct + tag

    def decrypt(self, iv, data, aad):
        if len(data) < 16:
            return None
        ct, tag = data[:-16], data[-16:]
        j0 = iv + b'\x00\x00\x00\x01'
        want = (self._ghash(aad, ct) ^ int.from_bytes(self.block(j0), 'big')).to_bytes(16, 'big')
        if not _eq(want, tag):
            return None
        return self._ctr(j0, ct)


def _eq(a, b):
    r = 0
    for x, y in zip(a, b):
        r |= x ^ y
    return r == 0 and len(a) == len(b)


# ── the frozen vectors (spec/) ──────────────────────────────────────────
def selftest():
    """True if this module reproduces the frozen vectors of the three specs."""
    ok = _order('Back Bay', '', 36)[:12] == (21, 1, 14, 10, 26, 24, 20, 22, 29, 7, 27, 33)
    ok &= _order('Patriots', '3,17', 36)[:8] == (3, 17, 34, 12, 16, 7, 15, 13)
    ok &= _order('Patriots', '', 256)[:8] == (232, 44, 171, 216, 169, 109, 16, 63)
    ok &= _order('Ma\u0304ori', '', 36) == _order('M\u0101ori', '', 36)
    ok &= geocodec_hash_hex(','.join(str(i) for i in range(36)) + '|0')[:32] == 'b0e83a15b65bd2211ac48165392f9590'
    salt, iv = bytes(range(16)), bytes(range(16, 28))
    ok &= encrypt_query('c=urban-vivid-magnet-obtain-xy', 'Back Bay', 600000, salt, iv, b'') == (
        'AQknwAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhszg4VRt78Ysjb58M_IIcKq05SfnfoPZMpyX11MXgEc1hVJf_7juuDAOtVfjQ7Ti1o')
    ok &= encrypt_query('p=hello', 'Ma\u0304ori ta\u0304onga', 1000, salt, iv, bytes(range(32))) == (
        'AQAD6AABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhuvu7jCCfz92l70gX1zYvgaWOZs2Xl9iQE8zn4YtPffF3kscT30B0M0s6jHVhDfrrQ')
    ok &= _AesGcm(bytes(32)).decrypt(bytes(12), _AesGcm(bytes(32)).encrypt(bytes(12), b'x' * 40, b'a'), b'a') == b'x' * 40
    return bool(ok)


if __name__ == '__main__':
    import sys
    good = selftest()
    print('geosonify.private: frozen vectors ' + ('reproduced' if good else 'NOT reproduced'))
    sys.exit(0 if good else 1)
