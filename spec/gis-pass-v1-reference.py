#!/usr/bin/env python3
"""
gis-pass-v1-reference.py — second, independent reference implementation of
rhealpix-pass-v1 and h3-pass-v1 (spec/FROZEN-GIS-PASS-V1.md).

Written from the specification, not translated from the JavaScript oracle, so
that the two can check each other. Standard library only (hashlib SHA3-512,
unicodedata). Run:  python3 spec/gis-pass-v1-reference.py --selftest
"""
import hashlib, json, os, sys, unicodedata

# ---- passphrase validity (spec section 1) -------------------------------------
def check_pass(passphrase):
    """Reject unassigned (Cn, incl. noncharacters) and surrogate (Cs) code points,
    per this Python's Unicode database: an older database refuses a newer
    character instead of normalising it differently (Unicode NPSS)."""
    if not isinstance(passphrase, str):
        raise ValueError("passphrase must be a string")
    if any(unicodedata.category(ch) in ("Cn", "Cs") for ch in passphrase):
        raise ValueError("passphrase contains an unassigned or surrogate code point")
    return passphrase

# ---- grid-passphrase v1 (FROZEN-FORMAT-SPEC.md) ------------------------------
_cache = {}
def gp_order(n, passphrase, chain):
    """order[p] = original index now at shuffled position p."""
    if passphrase == "":
        return list(range(n))
    key = (n, passphrase, chain)
    if key in _cache:
        return _cache[key]
    pre = ("geosonify-grid-pass-v1|" + unicodedata.normalize("NFC", passphrase) + "|chain:" + chain).encode("utf-8")
    digests = [hashlib.sha3_512(pre + i.to_bytes(4, "little")).digest() for i in range(n)]
    order = sorted(range(n), key=lambda i: (digests[i], i))
    _cache[key] = order
    return order

def key_tokens(tag, sizes, tokens, passphrase, decode=False):
    if passphrase == "":
        return list(tokens)
    true_so_far, out = [], []
    for size, tok in zip(sizes, tokens):
        order = gp_order(size, passphrase, tag + ":" + ",".join(str(t) for t in true_so_far))
        if decode:
            t = order[tok]; out.append(t); true_so_far.append(t)
        else:
            out.append(order.index(tok)); true_so_far.append(tok)
    return out

# ---- rhealpix-pass-v1 --------------------------------------------------------
FACES = "NOPQRS"
def _rhp_tokens(code):
    # Strict: one ASCII letter N O P Q R S (either case), then ASCII digits 0-8. No trimming.
    letters = "NOPQRSnopqrs"
    if not code or code[0] not in letters or any(c not in "012345678" for c in code[1:]):
        raise ValueError("not an rHEALPix cell identifier: %r" % code)
    return [letters.index(code[0]) % 6] + [int(c) for c in code[1:]]
def rhealpix(code, passphrase, decode=False):
    check_pass(passphrase)
    t = _rhp_tokens(code)
    k = key_tokens("rhealpix-pass-v1", [6] + [9] * (len(t) - 1), t, passphrase, decode)
    return FACES[k[0]] + "".join(str(d) for d in k[1:])

# ---- h3-pass-v1 --------------------------------------------------------------
PENTAGONS = [4, 14, 24, 38, 49, 58, 63, 72, 83, 97, 107, 117]
GROUPS = [(4, [14, 24, 38, 49, 58]), (63, [72, 83, 97, 107, 117])]
DONORS = [g[0] for g in GROUPS]
REGULAR = [b for b in range(122) if b not in DONORS]

def h3_parse(s):
    # Strict: exactly 15 or 16 ASCII hexadecimal characters, either case. No trimming.
    if len(s) not in (15, 16) or any(c not in "0123456789abcdefABCDEF" for c in s):
        raise ValueError("not an H3 index")
    v = int(s, 16)
    if v >> 63 or (v >> 59) & 15 != 1 or (v >> 56) & 7:
        raise ValueError("not an H3 cell index")
    res, base = (v >> 52) & 15, (v >> 45) & 127
    if base > 121:
        raise ValueError("bad base cell")
    digits = []
    for r in range(1, 16):
        d = (v >> ((15 - r) * 3)) & 7
        if r <= res:
            if d == 7: raise ValueError("bad digit")
            digits.append(d)
        elif d != 7:
            raise ValueError("bad unused digit")
    if base in PENTAGONS:
        nz = [d for d in digits if d]
        if nz and nz[0] == 1: raise ValueError("deleted pentagon branch")
    return res, base, digits

def h3_format(res, base, digits):
    v = (1 << 59) | (res << 52) | (base << 45)
    for r in range(1, 16):
        v |= (digits[r - 1] if r <= res else 7) << ((15 - r) * 3)
    return format(v, "x").rjust(15, "0")

def regularise(base, digits):
    """Q: returns ('E', group) or ('R', virtual_base, digits)."""
    if base in DONORS:
        g = DONORS.index(base)
        nz = [i for i, d in enumerate(digits) if d]
        if not nz: return ("E", g)
        k = nz[0]; j = digits[k]
        d2 = list(digits); d2[k] = 1
        return ("R", REGULAR.index(GROUPS[g][1][j - 2]), d2)
    return ("R", REGULAR.index(base), list(digits))

def deregularise(v, res):
    if v[0] == "E": return DONORS[v[1]], [0] * res
    base, digits = REGULAR[v[1]], list(v[2])
    for donor, recips in GROUPS:
        if base in recips:
            nz = [i for i, d in enumerate(digits) if d]
            if nz and digits[nz[0]] == 1:
                digits[nz[0]] = recips.index(base) + 2
                return donor, digits
    return base, digits

def to_rank(v, res):
    if v[0] == "E": return 120 * 7 ** res + v[1]
    x = v[1]
    for d in v[2]: x = x * 7 + d
    return x

def from_rank(x, res):
    P = 7 ** res
    if x >= 120 * P: return ("E", x - 120 * P)
    digits = []
    for _ in range(res): digits.append(x % 7); x //= 7
    return ("R", x, digits[::-1])

def swap_draws(passphrase, res):
    check_pass(passphrase)
    n = 120 * 7 ** res + 2
    limit = (2 ** 64 // n) * n
    out, draws, i = [], [], 0
    while len(out) < 2:
        msg = "geosonify-h3-pass-v1-swap|" + unicodedata.normalize("NFC", passphrase) + "|res:%d|draw:%d" % (res, i)
        u = int.from_bytes(hashlib.sha3_512(msg.encode("utf-8")).digest()[:8], "big")
        draws.append(u); i += 1
        if u >= limit: continue
        t = u % n
        if out and t == out[0]: continue
        out.append(t)
    return out, draws

def swap_targets(passphrase, res):
    return swap_draws(passphrase, res)[0]

def _swap(x, a, b): return b if x == a else (a if x == b else x)

def h3(code, passphrase, decode=False):
    check_pass(passphrase)
    res, base, digits = h3_parse(code)
    if passphrase == "":
        return h3_format(res, base, digits)
    n = 120 * 7 ** res + 2; e0, e1 = n - 2, n - 1
    t0, t1 = swap_targets(passphrase, res)
    a2 = _swap(e1, e0, t0)
    v = regularise(base, digits)
    sizes = lambda d: [120] + [7] * len(d)
    if not decode:
        if v[0] == "R":
            k = key_tokens("h3-pass-v1", sizes(v[2]), [v[1]] + v[2], passphrase)
            v = ("R", k[0], k[1:])
        x = _swap(_swap(to_rank(v, res), e0, t0), a2, t1)
        b, d = deregularise(from_rank(x, res), res)
    else:
        x = _swap(_swap(to_rank(v, res), a2, t1), e0, t0)
        v = from_rank(x, res)
        if v[0] == "R":
            k = key_tokens("h3-pass-v1", sizes(v[2]), [v[1]] + v[2], passphrase, decode=True)
            v = ("R", k[0], k[1:])
        b, d = deregularise(v, res)
    return h3_format(res, b, d)

def selftest():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "gis-pass-v1-vectors.json")
    V = json.load(open(path, encoding="utf-8"))
    bad = 0
    for v in V["rhealpix"]:
        if rhealpix(v["cell"], v["pass"]) != v["keyed"] or rhealpix(v["keyed"], v["pass"], True) != v["cell"]:
            bad += 1; print("FAIL rhealpix", v)
    for v in V["h3"]:
        if h3(v["cell"], v["pass"]) != v["keyed"] or h3(v["keyed"], v["pass"], True) != v["cell"]:
            bad += 1; print("FAIL h3", v)
    for v in V["swaps"]:
        t, d = swap_draws(v["pass"], v["res"])
        if [str(x) for x in t] != v["targets"] or ("draws" in v and [str(x) for x in d] != v["draws"]):
            bad += 1; print("FAIL swaps", v)
    for m in V.get("res0Maps", []):
        for b, k in enumerate(m["keyed"]):
            cell = h3_format(0, b, [])
            if h3(cell, m["pass"]) != k or h3(k, m["pass"], True) != cell:
                bad += 1; print("FAIL res0Map", m["pass"], b)
    def parent_of(hx, r):
        _, b, d = h3_parse(hx); return h3_format(r, b, d[:r])
    for t in V.get("truncationCancel", []):
        if (h3(t["cell"], t["pass"]) != t["keyed"] or h3(parent_of(t["cell"], 1), t["pass"]) != t["keyedRes1OfTrueParent"]
                or h3(parent_of(t["cell"], 0), t["pass"]) != t["keyedRes0OfTrueAncestor"]
                or parent_of(t["keyed"], 1) != t["nativeRes1ParentOfKeyed"] or parent_of(t["keyed"], 0) != t["nativeRes0AncestorOfKeyed"]
                or t["nativeRes1ParentOfKeyed"] == t["keyedRes1OfTrueParent"] or t["nativeRes0AncestorOfKeyed"] != t["keyedRes0OfTrueAncestor"]):
            bad += 1; print("FAIL truncationCancel", t)
    def rejects(f):
        try: f(); return False
        except (ValueError, UnicodeError): return True
    inv = V.get("invalid", {"h3": [], "rhealpix": [], "passphrases": []})
    for x, why in inv["h3"]:
        if not rejects(lambda: h3(x, "Back Bay")): bad += 1; print("FAIL accepted H3", why)
    for x, why in inv["rhealpix"]:
        if not rejects(lambda: rhealpix(x, "Back Bay")): bad += 1; print("FAIL accepted rHEALPix", why)
    for x, why in inv["passphrases"]:
        if not (rejects(lambda: h3("8cda94b41cd99ff", x)) and rejects(lambda: rhealpix("S3", x))): bad += 1; print("FAIL accepted passphrase", why)
    for b in V.get("brokenParent", []):
        res, _, _ = h3_parse(b["cell"])
        r2, base, digits = h3_parse(h3(b["keyed"], b["pass"], True))
        _, kb, kd = h3_parse(b["keyed"])
        if (h3(b["cell"], b["pass"]) != b["keyed"] or h3_format(res - 1, kb, kd[:res - 1]) != b["nativeParentOfKeyed"]
                or h3(h3_format(res - 1, base, digits[:res - 1]), b["pass"]) != b["keyedOfTrueParent"]
                or b["nativeParentOfKeyed"] == b["keyedOfTrueParent"]):
            bad += 1; print("FAIL brokenParent", b)
    print("gis-pass-v1 Python selftest", "OK" if not bad else "FAILED",
          "(%d rHEALPix, %d H3, %d swap, %d broken-parent, %d resolution-0 maps, %d cancelling-link, %d rejection vectors)" % (
              len(V["rhealpix"]), len(V["h3"]), len(V["swaps"]), len(V.get("brokenParent", [])), len(V.get("res0Maps", [])),
              len(V.get("truncationCancel", [])), sum(len(x) for x in V.get("invalid", {}).values())))
    return bad == 0

if __name__ == "__main__" and "--selftest" in sys.argv:
    sys.exit(0 if selftest() else 1)
