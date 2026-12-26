# Geosonify specification v1.0

Published 28 November 2026. This folder is the specification of what a Geosonify link means: every format a link can carry, each with a reference implementation or oracle that loads no app code, and test vectors that any other implementation must reproduce. The app at geosonify.org is one implementation; the decoders in `packages/` are two more.

## Documents

| Document | What it specifies | Status | Check |
|---|---|---|---|
| [CORE-PROFILE-V1.md](CORE-PROFILE-V1.md) | The core profile, v1.5: Base64-grid and HEALPix points and paths, segment modes (geodesic, rhumb, and linear from `lin=`), `~~~` groups, holes, circle, rectangle and graticule suffixes, `lbl=`/`sty=` annotations, frames (`frame=`, `epoch=`), and the two link forms (`?…` and `#?…`) | Stable | `node spec/core-profile-v1-reference.js --selftest` (48 vectors, 11 refusals); `spec/core-profile-v1-vectors.json` |
| [FROZEN-AES-URL-V1.md](FROZEN-AES-URL-V1.md) | The `?enc=` carrier: AES-256 encryption of a whole link | Frozen | `node spec/aes-url-v1-reference.js --selftest` |
| [FROZEN-FORMAT-SPEC.md](FROZEN-FORMAT-SPEC.md) | The grid passphrase (keyed grid shuffle), v1 | Frozen | `node spec/grid-passphrase-v1-reference.js --selftest` |
| [FROZEN-GEOCODEC-OBFUSCATION.md](FROZEN-GEOCODEC-OBFUSCATION.md) | GeoCodec obfuscation (the `o` flag on grid codes) | Frozen | `node spec/geocodec-obfuscation-reference.js --selftest` |
| [FROZEN-HEALPIX-PASS-V1.md](FROZEN-HEALPIX-PASS-V1.md) | healpix-pass-v1: passphrase-keyed HEALPix codes | Frozen | `node spec/healpix-pass-v1-reference.js --selftest` |
| [HEALPIX-OBF-V2.md](HEALPIX-OBF-V2.md) | healpix-obf-v2 and healpix-bip39-obf-v1: HEALPix obfuscation | Frozen | `node spec/healpix-obf-v2-reference.js --selftest` |
| [FROZEN-GIS-PASS-V1.md](FROZEN-GIS-PASS-V1.md) | rhealpix-pass-v1 and h3-pass-v1: passphrase-keyed rHEALPix and H3 codes (frozen 5 December 2026) | Frozen | `node spec/gis-pass-v1-reference.js --selftest`; `python3 spec/gis-pass-v1-reference.py --selftest` |
| [RHEALPIX-OBF-V1.md](RHEALPIX-OBF-V1.md) | rhealpix-obf-v1: rHEALPix obfuscation, healpix-obf-v2's construction on rHEALPix identifiers (the `j` flag on `?rhealpix…=` links) | Draft (23 December 2026) | `node spec/rhealpix-obf-v1-reference.js --selftest` |
| [FROZEN-HEALPIX-KEYED-ORDERS-V1.md](FROZEN-HEALPIX-KEYED-ORDERS-V1.md) | healpix-keyed-orders-v1: passphrase and obfuscated HEALPix codes at orders 74–999, the frozen derivations continued (frozen 12 December 2026) | Frozen | `node spec/healpix-keyed-orders-v1-reference.js --selftest` |
| [HEALPIX-BIP39-V1-SPEC.md](HEALPIX-BIP39-V1-SPEC.md) | healpix-bip39-v1: HEALPix addresses as BIP39 words | Frozen (sections 2–7 and 9; each section is marked) | the vectors in the document |
| [FROZEN-HEALPIX-BIP39-LONG-V1.md](FROZEN-HEALPIX-BIP39-LONG-V1.md) | healpix-bip39-long-v1: word codes of 9 to 182 words (to order 999), with checksum weights w₈…w₁₈₁ (frozen 12 December 2026) | Frozen | `node spec/healpix-bip39-long-v1-reference.js --selftest` |

Outside the formats, the sky area MOCs Geosonify reads and writes follow IVOA MOC 2.0 (space, ICRS) in canonical form, as ASCII, JSON and FITS (written as MOCPy writes it, `ORDERING = 'RANGE'`; read in RANGE or NUNIQ ordering); `js/lib/geosonify-moc.js --selftest` checks them against `spec/moc-vectors.json`, generated once with MOCPy by `spec/moc-vectors-generate.py`, including MOCPy's own FITS files.

Statuses: **Frozen** means byte for byte final: no change of any kind, ever, because a change would not fail loudly but would silently decode old links to plausible wrong places. **Stable** means links that decode today keep decoding to the same result; new behaviour is added only as new parameters, flags or forms (below), with a new minor version of the document. A **draft** is marked as such: it may still change before it is frozen, so links made with it are not yet promised.

## Compatibility policy

1. **A link that decodes today decodes to the same place forever.** No change to the app, the decoders or this specification may move a vertex of an existing link.
2. **Frozen formats never change.** New behaviour is a new, versioned format beside the old one (healpix-obf-v2 beside the original obfuscation, for example), and the old decode path is kept forever.
3. **The link grammar only grows.** Parameters, flags and payload forms are added; none is ever repurposed or given a second meaning. A decoder ignores parameters it does not know, and refuses (rather than guesses at) payloads it does not support, such as an obfuscated code in a core-profile decoder.
4. **Both link forms are permanent.** The query may follow `?` or `#?` (core profile §1.1); a link in either form means the same.
5. **Corrections are rare, documented and conservative.** A correction is allowed only where the decoder disagreed with what the encoder had always written, and it must recover the encoder's meaning, not choose a new one. There have been four, all recorded in the core profile §6: B13 (which segments of a mixed path are rhumb lines; no vertex moved), B14 (shape suffixes that were refused or misread), B23 (stray characters in HEALPix codes) and B26 (a lower-case `r` read as the rhumb flag by the reference decoder, though never by the app). Where a reading had to be decided rather than recovered, the existing reading was kept (decision D7).
6. **Vectors are the arbiter.** Each document's vectors are generated from its reference implementation and checked in CI; an implementation conforms when it reproduces them exactly. Vectors are only ever added; a published vector is never edited or removed.

## Versions

The specification as a whole is versioned (this is v1.0); each document also carries its own version. A new parameter or form raises the minor version of the document it belongs to and is listed here; a new frozen format is a new document. Changes since v1.0:

- 29 November 2026, an added link parameter outside the core profile: `smoc=` carries an area of sky as a MOC 2.0 space MOC in its ASCII form (spaces as `+` or `%20`), parsed and checked like any MOC (`js/lib/geosonify-moc.js`); it implies the sky (ICRS) and opens on the area's centre with the area drawn. The single-cell `moc=` is unchanged.

- 5 December 2026, core profile v1.3: linear segments (§3.4), straight in latitude and longitude as in GeoJSON and WKT, listed in an added parameter `lin=` beside the code; 8 vectors added.
- 5 December 2026, a new frozen document: FROZEN-GIS-PASS-V1.md (rhealpix-pass-v1 and h3-pass-v1), marked in links by `&pass` on `?rhealpix=` and `?h3=`.
- 12 December 2026, core profile v1.4 (§7): a HEALPix `@k` suffix may have three digits, and the app writes HEALPix codes to order 999 (it stopped at 73). A decoder refuses a HEALPix code with a character outside its alphabet; the reference decoder had read one as extra digits (correction B23, under rule 5: no encoder ever wrote such a code). Past order 500 a decoder takes the centre of the order-500 ancestor, the same point in double precision. 4 vectors and 8 refusals added.
- 12 December 2026, a new frozen document: FROZEN-HEALPIX-KEYED-ORDERS-V1.md (healpix-keyed-orders-v1). Passphrase and obfuscated HEALPix codes run to order 999 with their derivations unchanged; the order-73 clamp of FROZEN-HEALPIX-PASS-V1.md §1.0 is lifted. Codes at orders 1–73 are byte-identical. A keyed code longer than order 73, which no encoder ever wrote, is read at its full order (decision D10).
- 13 December 2026, core profile v1.5: the core parameter may stand anywhere in the query (§1), as the app has always read it; `frame=` and `epoch=` are part of the core profile (§1.2), and a decoder returns the frame of a sky link and refuses an unknown one; only a capital `R` is the global rhumb flag (correction B26, §3, §6). 6 vectors and 3 refusals added.
- 26 December 2026, core profile v1.7 (§7): how a HEALPix path or set of points states its order. A point carries its own `@k`; a path carries one on its first code, which holds for the whole path. Nothing changes for a link with no `@k`: the reference decoder reads it as before. The same version specifies what the app already wrote without the `d` flag (§3.5): sets of points, paths of whole codes, and shapes centred on a HEALPix code, which the reference decoder had refused or misread. 14 vectors added.
- 12 December 2026, a new frozen document: FROZEN-HEALPIX-BIP39-LONG-V1.md. HEALPix BIP39 word codes run from 1 to 182 words (182 words = order 999), with 174 new checksum weights; codes of 1–8 words are unchanged, and a healpix-bip39-v1-only decoder refuses longer ones.

## Implementations

- `spec/core-profile-v1-reference.js`: the reference decoder for the core profile; `packages/js/geosonify-decode/index.js` is the same file, byte for byte (npm package `geosonify-decode`, version 1.5.2).
- `packages/python/geosonify`: a dependency-free Python package (PyPI package `geosonify`, version 1.6.4): a port of the reference decoder, passing the same vectors, with encoders that write what the app writes, rHEALPix codes and links at every resolution, grid cells as polygons, GeoJSON and Shapely conversion, and Astropy helpers for sky links.
- `tests/packages.test.js` fails if the npm copy, any copy of the vectors, or the vectors file itself drifts from the reference; `node tools/make-core-vectors.js` regenerates the vectors file.

## Running every check

    node spec/core-profile-v1-reference.js --selftest
    node spec/aes-url-v1-reference.js --selftest
    node spec/grid-passphrase-v1-reference.js --selftest
    node spec/geocodec-obfuscation-reference.js --selftest
    node spec/healpix-pass-v1-reference.js --selftest
    node spec/healpix-obf-v2-reference.js --selftest
    node spec/healpix-keyed-orders-v1-reference.js --selftest
    node spec/healpix-bip39-long-v1-reference.js --selftest
    node js/lib/geosonify-moc.js --selftest
    node tests/run-all.js          (everything, including the packages)

The specification, its reference implementations and its vectors are released under the Mozilla Public License 2.0, like the rest of the repository (see `LICENSE` and `COPYRIGHT`).
