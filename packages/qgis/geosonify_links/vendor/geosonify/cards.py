"""
geosonify.cards: read links made with the app's other cards, all outside the
core profile:

  vocabularies   h= HexByte, n= NATO, e= emoji, m= music and the scale cards
                 (mionian=, mdorian=, ...), bip= to bipzht= the BIP39 word
                 grids in ten languages: a square table split at every level,
                 as the Base64 and Alphanumeric grids are
  HEALPix words  hpwen= to hpwzht= (healpix-bip39-v1 and -long-v1)
  quaternary     hpquad=, hpquadd=
  coordinates    r=lat,lon and paths, areas and shapes in the same form (and the
                 QR and Data Matrix cards' r=<12 hexadecimal digits>)
  grid refs      pluscode, mgrs, geohash, utm, nztm, bng, mga, localgrid
                 (geosonify.gridrefs)

They are read, not written. A place, a set of points, a circle, a rectangle, a
graticule and a whole cell are read on every vocabulary, with a grid passphrase
or obfuscation. Paths and areas are read from HexByte, emoji, NATO and music. A
path's later codes are written as the END of a code, counted in characters, which
can fail where codes differ in length: the app shares a path in Base64 when it
does, and older links that lost points that way are refused here.

The tables are cards.json, written from the app's own files by
tools/make-card-tables.js. ChromaCoord, the chess boards, H3 and custom grids
are not read.

    >>> from geosonify import decode_link
    >>> decode_link('n=TangoHotelPapaNineEightSixBravoAlfaThree')['point']
    [-43.49998749714221, 172.60000500114308]
"""
import json
import os
import re
import unicodedata
from functools import lru_cache

from . import decode as D
from . import gridrefs

NOT_READ = {'c': 'ChromaCoord', 'hpc': 'ChromaCoord', 'fen': 'chess', 'chs': 'chess', 'hpfen': 'chess', 'hpchs': 'chess', 'h3': 'H3'}
HPW = {'en': 'english', 'es': 'spanish', 'fr': 'french', 'it': 'italian', 'pt': 'portuguese', 'cs': 'czech',
       'de': 'german', 'ja': 'japanese', 'ko': 'korean', 'zhs': 'chinese_simplified', 'zht': 'chinese_traditional'}
# healpix-bip39-v1 and -long-v1 (FROZEN): checksum weights for 1 to 182 words
WEIGHTS = [
    1, 140, 819, 343, 884, 825, 620, 515, 213, 951, 720, 264, 353, 233, 967, 390, 786, 417, 760, 959, 891, 122, 669, 171,
    823, 958, 856, 811, 402, 27, 320, 385, 896, 673, 48, 293, 628, 219, 21, 460, 591, 661, 850, 289, 750, 100, 659, 371,
    646, 167, 148, 133, 225, 861, 361, 126, 616, 5, 728, 568, 613, 319, 362, 6, 231, 395, 276, 621, 99, 215, 953, 270,
    623, 109, 330, 312, 263, 610, 64, 483, 806, 579, 769, 416, 407, 8, 666, 175, 536, 111, 36, 801, 521, 253, 562, 945,
    29, 629, 271, 681, 214, 80, 302, 570, 765, 477, 882, 489, 292, 892, 803, 532, 400, 560, 651, 688, 596, 102, 543, 49,
    73, 297, 545, 370, 153, 913, 977, 159, 711, 682, 592, 9, 741, 918, 510, 145, 589, 931, 414, 821, 329, 603, 278, 154,
    221, 69, 134, 758, 82, 938, 119, 718, 525, 366, 530, 398, 326, 307, 493, 972, 299, 468, 150, 397, 962, 912, 420, 497,
    317, 155, 817, 903, 475, 283, 942, 872, 473, 13, 246, 593, 619, 866]
FIRST_WORDS = 1536                                          # 12 faces x 128


# ── tables ──────────────────────────────────────────────────────────────
@lru_cache(maxsize=1)
def _tables():
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cards.json'), encoding='utf-8') as f:
        return json.load(f)


@lru_cache(maxsize=1)
def names():
    """{parameter: the card's name} for the vocabulary cards."""
    t = _tables()
    out = {k: g['name'] for k, g in t['grids'].items()}
    out.update({k: 'BIP39 ' + w['list'].replace('_', ' ').title() for k, w in t['words'].items()})
    return out


class Grid:
    """One vocabulary: side x side tokens, row by row."""
    def __init__(self, param):
        t = _tables()
        self.param, self.words = param, param in t['words']
        if self.words:
            w = t['words'][param]
            drop = set(w['drop'])
            lst = t['lists'][w['list']].split(' ')
            self.flat = [unicodedata.normalize('NFC', x) if w['nfc'] else x for i, x in enumerate(lst) if i not in drop]
            self.side = w['side']
        else:
            self.flat, self.side = list(t['grids'][param]['tokens']), t['grids'][param]['side']
        self.index = {x: i for i, x in reversed(list(enumerate(self.flat)))}
        self.lengths = sorted({len(x) for x in self.flat}, reverse=True)
        self.even = not self.words and len({_units(x) for x in self.flat}) == 1
        if self.words:
            self.prefix, self.whole, self.sharing = {}, {}, {}
            for i, x in enumerate(self.flat):
                self.whole[_plain(x.lower())] = i
                self.prefix.setdefault(_plain(x[:4].lower()), i)
                self.sharing.setdefault(_plain(x[:4].lower()), []).append(i)
            self.sep, self.dot = {'bipja': ('\u30FB', '.'), 'bipzhs': ('\u3001', '\u3002'),
                                  'bipzht': ('\u3001', '\u3002')}.get(param, ('-', '.'))

    def word(self, text):
        """A word's table index: the whole word, or one shortened or misspelt after
        its first four letters. None if there is no such word, or two would fit
        (four Japanese words share their first letters with another)."""
        t = _plain(text.lower())
        if t in self.whole:
            return self.whole[t]
        near = self.sharing.get(_plain(text[:4].lower()), [])
        if len(near) > 1:
            near = [i for i in near if _plain(self.flat[i].lower()).startswith(t)]
        return near[0] if len(near) == 1 else None

    def _old_sum(self, idx):
        # Until Dec 2026 the app ran the words together and split them again before
        # it summed them, and read a word by its first four letters alone.
        t = self.split(''.join(self.flat[i] for i in idx))
        t = t and self.split(''.join(self.flat[self.prefix[_plain(x[:4].lower())]] for x in t))
        return checksum([self.index[x] for x in t]) if t else None

    def split(self, text):
        """Text to tokens by longest match, as the app's codec does, or None."""
        out, i = [], 0
        while i < len(text):
            for n in self.lengths:
                if text[i:i + n] in self.index:
                    out.append(text[i:i + n]); i += n
                    break
            else:
                return None
        return out

    def tokens(self, code):
        """A code as written to its table indices. Words may be shortened to
        their first four letters and joined by hyphens, spaces or commas; their
        checksum, if there is one, must agree."""
        s, given = code.strip(), None
        if self.words:
            m = re.search('[.\u3002]([^.\u3002]*)$', s)
            if m:
                given, s = m.group(1), s[:m.start()]
            parts = [p for p in re.split('[-\u3001\uFF0C,\\s\u30FB\u3000]+', s) if p]
            idx = [self.word(p) for p in parts]
            if len(parts) == 1 or None in idx:              # written without separators
                t = self.split(s)
                if t is None and None in idx:
                    raise ValueError('not a word on this card: ' + next(p for p, i in zip(parts, idx) if i is None)[:40])
                idx = [self.index[x] for x in t] if t is not None else idx
        else:
            t = self.split(s)
            idx = [self.index[x] for x in t] if t else None
        if not idx:
            raise ValueError('not a %s code: %s' % (names()[self.param], code[:40]))
        if given is not None:
            # In the rare code where the app used to sum other words, either will do.
            sums = {checksum(idx), self._old_sum(idx)}
            word = self.word(given)
            if None not in sums and given not in sums and word not in {_crc32c(','.join(map(str, idx))) % len(self.flat)}:
                raise ValueError('these words and their checksum (%s) do not agree: check each word' % given)
        return idx

    def write(self, idx):
        """Table indices to a code, as the app writes a place."""
        t = [self.flat[i] for i in idx]
        return self.sep.join(t) + self.dot + checksum(idx) if self.words else ''.join(t)


@lru_cache(maxsize=None)
def grid(param):
    return Grid(param)


def _to16(s):
    b = s.encode('utf-16-le', 'surrogatepass')
    return ''.join(chr(b[i] | b[i + 1] << 8) for i in range(0, len(b), 2))


def _from16(s):
    return b''.join(ord(c).to_bytes(2, 'little') for c in s).decode('utf-16-le', 'surrogatepass')


def _units(s):
    return len(s.encode('utf-16-le')) // 2                  # characters as JavaScript counts them


def _plain(s):
    return re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFD', s))


@lru_cache(maxsize=1)
def _crc_table():
    out = []
    for i in range(256):
        c = i
        for _ in range(8):
            c = (0x82F63B78 ^ (c >> 1)) if c & 1 else c >> 1
        out.append(c)
    return out


def _crc32c(text):
    t, c = _crc_table(), 0xFFFFFFFF
    for b in text.encode('utf-8'):
        c = t[(c ^ b) & 255] ^ (c >> 8)
    return c ^ 0xFFFFFFFF


def checksum(idx):
    """The three digits after a BIP39 word-grid code."""
    return '%03d' % (_crc32c(','.join(map(str, idx))) % 1000)


# ── places ──────────────────────────────────────────────────────────────
def _centre(idx, side):
    la0, la1, lo0, lo1 = -90.0, 90.0, -180.0, 180.0
    for i in idx[:20]:                                       # as deep as the app reads
        dl, dn = (la1 - la0) / side, (lo1 - lo0) / side
        la1 = la1 - dl * (i // side); la0 = la1 - dl
        lo0 = lo0 + dn * (i % side); lo1 = lo0 + dn
    return [(la0 + la1) / 2, (lo0 + lo1) / 2]


def true_indices(param, code, passphrase='', obfuscated=False):
    """A code to the table indices of its true cell, undoing obfuscation and then
    the grid passphrase (grid-passphrase v1), whose formats do not depend on
    what the table holds."""
    from . import private as P
    g = grid(param)
    idx = g.tokens(code)
    n = len(g.flat)
    if obfuscated:
        if g.words:                                          # the app obfuscates the joined words
            t = g.split(''.join(g.flat[i] for i in idx))
            idx = [g.index[x] for x in t] if t else idx
        idx = _undo(g, idx, passphrase)
    if not passphrase:
        return idx
    out = []
    for i in idx:
        out.append(P._order(passphrase, ','.join(map(str, out)), n).index(i))
    return out


def decode_code(param, code, passphrase='', obfuscated=False):
    return _centre(true_indices(param, code, passphrase, obfuscated), grid(param).side)


# ── HEALPix words ───────────────────────────────────────────────────────
@lru_cache(maxsize=None)
def _hpw_keys(lang):
    return {_hpw_key(w): i for i, w in enumerate(_tables()['lists'][lang].split(' '))}


def _hpw_key(s):
    return re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFKD', s)).lower()


def words_to_indices(text, lang, obfuscated=False):
    """HEALPix words to their displayed indices (HEALPIX-BIP39-V1-SPEC.md §6):
    anything wrong refuses the whole code."""
    s, given = unicodedata.normalize('NFC', text).strip(), None
    m = re.search('[.\u3002\uFF0E]\\s*([0-9]+)\\s*$', s)
    if m:
        if len(m.group(1)) != 3:
            raise ValueError('a checksum has exactly three digits')
        given, s = m.group(1), s[:m.start()]
    toks = [t for t in re.split('[\\s\\-_,\u3001\u30FB\u00B7\u3000/|.\u3002\uFF0E]+', s) if t]
    if not 1 <= len(toks) <= len(WEIGHTS):
        raise ValueError('a HEALPix words code has 1 to %d words' % len(WEIGHTS))
    keys = _hpw_keys(lang)
    latin = lang not in ('japanese', 'korean', 'chinese_simplified', 'chinese_traditional')
    idx = []
    for t in toks:
        k = _hpw_key(t)
        i = keys.get(k)
        if i is None and latin and len(k) >= 4:
            hits = [v for w, v in keys.items() if w.startswith(k)]
            i = hits[0] if len(hits) == 1 else None
        if i is None:
            raise ValueError('not in the %s list: %s' % (lang.replace('_', ' '), t[:40]))
        idx.append(i)
    if idx[0] >= FIRST_WORDS and not obfuscated:
        raise ValueError('the first word is not a HEALPix face')
    if given is not None and given != words_checksum(idx):
        raise ValueError('these words and their checksum (%s) do not agree: check each word' % given)
    return idx


def words_checksum(idx):
    return '%03d' % ((120 + 101 * len(idx) + sum(w * i for w, i in zip(WEIGHTS, idx))) % 997)


def words_cell(text, lang, passphrase='', obfuscated=False):
    """HEALPix words to (face, [digits], half): half is None, or 0 or 1 for the
    half cell an odd number of words names."""
    from . import private as P
    idx = words_to_indices(text, lang, obfuscated)
    size = lambda i: 2048 if i else FIRST_WORDS
    if obfuscated:                                           # healpix-bip39-obf-v1
        for i in range(len(idx) - 2, -1, -1):
            o = P._order('geosonify-public-obfuscation', 'healpix-bip39-obf-v1:' + ','.join(map(str, idx[i + 1:])), size(i))
            if idx[i] >= len(o):
                raise ValueError('not an obfuscated HEALPix words code')
            idx[i] = o[idx[i]]
    if passphrase:                                           # healpix-bip39-pass-v1
        out = []
        for i, x in enumerate(idx):
            o = P._order(passphrase, 'healpix-bip39-pass-v1:' + ','.join(map(str, out)), size(i))
            if x >= len(o):
                raise ValueError('the first word is not a HEALPix face')
            out.append(o[x])
        idx = out
    if idx[0] >= FIRST_WORDS:
        raise ValueError('the first word is not a HEALPix face')
    v = 0
    for x in idx:
        v = v << 11 | x
    bits = 11 * len(idx) - 4
    face, rest = v >> bits, v & ((1 << bits) - 1)
    half = None
    if bits & 1:
        half, rest, bits = rest & 1, rest >> 1, bits - 1
    return face, [(rest >> s) & 3 for s in range(bits - 2, -1, -2)], half


def words_centre(text, lang, passphrase='', obfuscated=False):
    face, digits, half = words_cell(text, lang, passphrase, obfuscated)
    if half is None or len(digits) > 40:                     # past order 40 a half cell is below a double
        return D.healpix_centre(face, digits)
    from .cells import _hp_point
    x = y = 0
    for d in digits:
        x, y = x * 2 + (d & 1), y * 2 + (d >> 1)
    la, lo = _hp_point(face, x + 0.5, y + 0.25 + half / 2, 2 ** len(digits))
    return [la, (lo or 0.0) - 360 if (lo or 0.0) >= 180 else (lo or 0.0)]


# ── quaternary ──────────────────────────────────────────────────────────
def quad_digits(code):
    m = re.match(r'^f([0-9]{1,2})\.?([0-3]*)$', code.strip())
    if not m or int(m.group(1)) > 11:
        raise ValueError('not a HEALPix quaternary code: ' + code[:40])
    return int(m.group(1)), [int(c) for c in m.group(2)]


# ── coordinates ─────────────────────────────────────────────────────────
_LL = re.compile(r'^\s*(-?[0-9]+\.?[0-9]*)\s*,\s*(-?[0-9]+\.?[0-9]*)\s*$')


def _latlon(text):
    m = _LL.match(text)
    if not m or abs(float(m.group(1))) > 90 or abs(float(m.group(2))) > 540:
        raise ValueError('not a latitude and longitude: ' + text[:40])
    return [float(m.group(1)), float(m.group(2))]


def _raw_path(value):
    parts = value.split('~')
    pts, modes = [_latlon(parts[0])], []
    for p in parts[1:]:
        r = p.strip().startswith('R')
        pts.append(_latlon(p.strip()[1:] if r else p)); modes.append('R' if r else 'G')
    return {'pts': pts, 'modes': modes + ['G']}


def _raw(value, q):
    value = value.rstrip('~')
    if all(re.match(r'^[0-9A-F]{12}$', p) for p in value.split('~~~')):      # the QR and Data Matrix cards' HexByte codes
        return D._decode_grid(q, '', value, lambda c: decode_code('h', c))
    if '~~~' not in value:
        if '~' not in value:
            return {'point': _latlon(value)}
        head, rest = value.split('~', 1)
        if not _LL.match(rest.split('~')[0].lstrip('R')):
            grat = rest.startswith('~')
            return {'centre': _latlon(head), 'shape': D.decode_shape(rest[1:] if grat else rest, grat)}
    return {'groups': D._apply_linear(D._groups_of(value, _raw_path), D.parse_linear(q))}


# ── links ───────────────────────────────────────────────────────────────
@lru_cache(maxsize=1024)
def parse_name(name):
    """A parameter's name to (kind, key, flags), or None if it is not one of these."""
    if name == 'r':
        return 'raw', 'r', ''
    if name in gridrefs.SCHEMES:
        return 'ref', name, ''
    m = re.match(r'^hpw(en|es|fr|it|pt|cs|de|ja|ko|zhs|zht)(j?)$', name)
    if m:
        return 'words', m.group(1), m.group(2)
    m = re.match(r'^hpquad([odrcj]*)$', name)
    if m:
        return 'quad', 'hpquad', m.group(1)
    if name == 'moc':
        return None
    for base in sorted(names(), key=len, reverse=True):      # the longest name first, as the app matches them
        f = name[len(base):]
        if name.startswith(base) and re.match(r'^[odrc]*$', f) and len(set(f)) == len(f):
            return 'vocab', base, f
    return None


def left_out(query):
    """The card a link uses that is not read here ('chess', 'H3'...), or None."""
    for part in query.split('&'):
        n = part.split('=')[0]
        if n.startswith('z.'):
            return 'custom grid'
        m = re.match(r'^(hpc|fen|chs|hpfen|hpchs|h3|c)[odrcj]*$', n)
        if m and '=' in part:
            return NOT_READ[m.group(1)]
    return None


def read(q, name, value, passphrase='', private=False):
    """The point, groups or shape a link holds, and how it is hidden (a list).
    private: False refuses obfuscated codes, as geosonify.decode_link does."""
    kind, key, flags = parse_name(name)
    privacy = []
    hidden = ('o' in flags) or ('j' in flags)
    if hidden and not private:
        raise ValueError('obfuscated: outside the core profile')
    if kind == 'raw':
        return _raw(value, q), []
    if kind == 'ref':
        return {'point': gridrefs.decode(key, value)}, []
    if hidden:
        privacy.append('obfuscated')
    if passphrase:
        privacy.append('passphrase')
    if kind == 'words':
        if '~' in value:
            raise ValueError('HEALPix words hold one place')
        return {'point': words_centre(value, HPW[key], passphrase, hidden)}, privacy
    if kind == 'quad':
        if hidden or passphrase:
            raise ValueError('only the app reads HEALPix quaternary codes hidden with a passphrase or obfuscation')
        return D._decode_grid(q, flags, value, lambda c: D.healpix_centre(*quad_digits(c))), []
    g = grid(key)
    one = lambda c: decode_code(key, c, passphrase, hidden)
    if 'd' in flags:
        if key not in ('h', 'e', 'n', 'm'):
            raise ValueError('a path or area written in %s codes cannot be read back exactly. '
                             'Ask for the link again: the app writes these in Base64 now' % names()[key])
        if g.even and not hidden and not passphrase:
            return D._decode_grid(q, flags, value, one), []
        return {'groups': D._apply_linear(D._groups_of(value, lambda v: _hidden_group(v, key, 'r' in flags, passphrase, hidden)),
                                          D.parse_linear(q))}, privacy
    return D._decode_grid(q, flags, value, one), privacy


def _hidden_group(value, key, r_flag, passphrase, obf):
    """A path on an even vocabulary, obfuscated or keyed: its deltas are taken
    from the keyed codes and each is obfuscated on its own."""
    from . import private as P
    g = grid(key)
    deob = lambda s: _deobfuscate(g, s, passphrase)
    if g.even:
        codes, rh, glob = P._expand(value, obf, None, deob)
    else:
        # An emoji is one or two characters to the app, which counts as JavaScript does.
        codes, rh, glob = P._expand(_to16(value), obf, None, lambda s: _to16(deob(_from16(s))), (_from16, _to16))
        codes = [_from16(c) for c in codes]
        split = [g.split(c) for c in codes]
        if None in split or len({len(t) for t in split}) != 1:
            raise ValueError('this path was written in %s codes that do not read back: some of its points are lost. '
                             'Ask for the link again: the app writes such paths in Base64 now' % names()[key])
    pts = [decode_code(key, c, passphrase) for c in codes]
    modes = ['R' if (glob or r_flag) else 'G' for _ in pts]
    for i, r in enumerate(rh):
        if r:
            modes[i] = 'R'
    return {'pts': pts, 'modes': modes}


def _deobfuscate(g, s, passphrase):
    t = g.split(s)
    if not t:
        return s                                             # as the app: what does not split is left alone
    return ''.join(g.flat[i] for i in _undo(g, [g.index[x] for x in t], passphrase))


def _undo(g, idx, passphrase):
    """applyIndexObfuscation, decoding, on indices: both shuffles work on
    positions, never on what the table holds."""
    from . import private as P
    n = len(g.flat)
    flat = P._order(passphrase or '', '', n)
    at = {b: p for p, b in enumerate(flat)}
    pos = [at[i] for i in idx]
    order = P._obf_order(n, pos[-1])
    back = {b: p for p, b in enumerate(order)}
    sh = [back[p] for p in pos]
    return [flat[p] for p in [order[(p + len(sh) - 1 - k) % n] for k, p in enumerate(sh[:-1])] + [pos[-1]]]
