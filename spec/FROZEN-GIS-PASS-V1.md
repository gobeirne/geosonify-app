# Geosonify gis-pass-v1 — FROZEN FORMAT SPECIFICATION

**Status: FROZEN, 5 December 2026** (draft 3 of 4 December, approved unchanged after it shipped in the app on 4 December). Vectors: `spec/gis-pass-v1-vectors.json`, SHA-256 45a5143dcd8e1985a20937ae54d5b68e369d01d36c9133d8aa5d7fc6681e1dd3.
Two formats: `rhealpix-pass-v1` and `h3-pass-v1`.

**Purpose.** A passphrase turns an rHEALPix cell identifier, or an H3 cell
index, into a valid identifier of the same kind and resolution, generally
different from the original. Someone with the passphrase decodes it to the
true cell. Anyone else, including other rHEALPix or H3 software, reads a valid
cell, which is generally a different one. A keyed code made today must decode
identically in 30–100 years, so this document pins every input.

**Design stance.** As in `healpix-pass-v1` (`FROZEN-HEALPIX-PASS-V1.md`), no
new cryptography is invented. Every keyed choice of a token is made by the
frozen grid-passphrase v1 shuffle (`FROZEN-FORMAT-SPEC.md`,
`spec/grid-passphrase-v1-reference.js`), run on a one-row grid and chained on
the TRUE tokens chosen so far. `h3-pass-v1` adds one specified SHA3-512 draw,
for two swap targets.

**The core rule.** Everything below is immutable once shipped. Changing any
constant, string, ordering or step does not upgrade the scheme: it silently
decodes existing codes to a different valid cell. Codes carry no version field;
see §6 for how links identify the scheme. New behaviour means a new, explicitly
named scheme.

**What it protects, and what it doesn't.** Model the shuffle and the swap draws
as ideal, independent random choices. Under that model, every true cell is
equally likely to appear as any valid cell at the same resolution, so a single
code has no inherent bias that identifies its true pentagon or hexagon class.
This is not a guarantee of cryptographic confidentiality. Repeated
observations, known locations, hierarchical relationships, changes of
resolution and weak passphrases can all reveal information about the true
locations. Like every hierarchical passphrase format, several codes together
show whether places share an ancestor and at what level, and identical places
give identical codes. H3 keeps hierarchical relationships approximately, not
exactly (§3.7). As a result, publishing the same place at many resolutions can
reveal slightly more than the strictly hierarchical HEALPix and rHEALPix
formats do. In particular, the two exceptional lineages (§3.2) are relocated
independently at every resolution.

**Fixed points are allowed.** A permutation can map a cell onto itself. Under
the ideal model this happens with probability 1/(number of cells): 1 in 6 for
rHEALPix at resolution 0, 1 in 122 for H3 at resolution 0, and 1 in 2,016,842
for H3 at resolution 5. Excluding fixed points would itself leak information,
because the shown cell would then be known not to be the true one. A wrong
passphrase likewise gives a valid cell, never an error.

**Normative authority.** The algorithm in this document and the frozen vectors
(`spec/gis-pass-v1-vectors.json`) are both normative. The vectors alone can't
define the whole mapping. Two reference implementations reproduce every
vector: `spec/gis-pass-v1-reference.js` and `spec/gis-pass-v1-reference.py`,
the second written independently from this prose. Before shipping, a
disagreement is resolved by correcting whichever is wrong. After shipping, the
derivation that actually shipped, as embodied by the shipped implementation and
its vectors, is preserved, and the prose is corrected to match it. An
implementation that fails a vector is wrong.

---

## 1. Shared definitions

- **Hash:** SHA3-512 as defined in FIPS 202. Not Keccak-512 with the original
  padding, and not SHA-512.
- **Passphrase validity:** a passphrase is a string of Unicode scalar values.
  It must not contain a surrogate code point (an unpaired UTF-16 surrogate,
  General_Category Cs) or a code point unassigned in the implementation's own
  Unicode version (General_Category Cn, which includes the noncharacters).
  Such a passphrase is **rejected**, never repaired or replaced.
  - This follows Unicode's Normalization Process for Stabilized Strings. NFC is
    stable for assigned characters, but a character added in a later Unicode
    version can normalise differently in an implementation that predates it.
  - An older implementation therefore refuses a newer character rather than
    silently giving a different place. For example, the passphrase
    U+0041 U+0301 U+1E5EE U+0327 uses a combining mark added in Unicode 16.0:
    Python 3.13 (Unicode 15.1) rejects it, and Node 22 (Unicode 16 and later)
    accepts it.
  - These rules apply to these formats only. The frozen grid-passphrase v1 and
    healpix-pass-v1 are unchanged.
- **Passphrase encoding:** Unicode NFC normalisation, then UTF-8. Nothing else
  is done: no trimming, case folding or collapsing of whitespace. `" "`,
  `" Back Bay"` and `"Back Bay "` are three different, valid passphrases. The
  empty string means no passphrase: every keyed step, including T in §3.6, is
  bypassed, and the code is the public code.
- `order(N, pass, chain)` is the grid-passphrase v1 permutation of `N` cells.
  It sorts the cells by the 64-byte digest
  `SHA3-512(UTF-8("geosonify-grid-pass-v1|" + NFC(pass) + "|chain:" + chain) || u32le(i))`,
  compared byte by byte from byte 0, with ties going to the smaller `i`.
  `order[p]` is the true token now at displayed position `p`.
  Encode: `shown = order.indexOf(true)`. Decode: `true = order[shown]`.
- **Chains:** token `i` of a code is keyed with `order(N_i, pass, TAG + ':' + T)`,
  where `T` is the TRUE tokens 0…i−1 in decimal, joined by `,` (empty for
  token 0). The chains for an rHEALPix code are therefore `rhealpix-pass-v1:`,
  `rhealpix-pass-v1:5`, `rhealpix-pass-v1:5,3`, and so on.
- **Scheme tags:** the tag separates the hash inputs of these formats from every
  other Geosonify grid. That is domain separation, not a guarantee of different
  outputs: two independent shuffles of 7 symbols coincide with probability
  1/5,040. healpix-pass-v1 predates this convention, uses bare chains, and is
  not changed.
- **Prefixes** are prefixes of the token sequence (face or base cell, then
  digits), never of the written string. An H3 index string changes its
  resolution field and its unused digits (7s) with resolution, so the keyed
  resolution-12 parent of `8f5f96070bb2caa` is `8c5f96070bb2dff`, not a
  literal prefix of it.

## 2. rhealpix-pass-v1

**Grid:** the OGC-registered rHEALPix DGGS
(`https://www.opengis.net/def/dggrs/OGC/1.0/rHEALPix`) with these parameters:
- WGS84 ellipsoid (a = 6378137 m, f = 1/298.257223563), with authalic latitude;
- N_side = 3;
- prime meridian 50° E;
- north_square = 0 and south_square = 0;
- faces N, O, P, Q, R, S;
- child digits 0–8 numbered row by row, top to bottom and left to right, in the
  rHEALPix plane.

These parameters fix where a cell lies on Earth. The passphrase layer itself
acts only on identifiers.

**Identifiers (strict):** one ASCII letter `N O P Q R S` (upper or lower case),
then zero or more ASCII digits `0`–`8`. There is no trimming and no general
Unicode case mapping: `" S3"`, `"ſ3"` (long s) and full-width forms are
rejected. Output is upper case. An application may tidy pasted text before it
reaches this layer; that tidying is not part of the format.

1. Tokens: the face index `N=0, O=1, P=2, Q=3, R=4, S=5`, then each digit.
2. Sizes: 6 for the face, 9 for every digit. TAG = `rhealpix-pass-v1`.
3. Key each token as in §1, then write the result back as a letter and digits.

Every rHEALPix node has exactly 9 children and every face is the same size, so
this is a bijection on the cells at each resolution that keeps every prefix
(§1): the keyed parent of a cell is the parent of its keyed code, at every level.

## 3. h3-pass-v1

### 3.1 Index layout, tokens and validity
An H3 cell index is a 64-bit integer, with bit 63 the most significant:

| Bits | Meaning | Value |
|---|---|---|
| 63 | reserved | 0 |
| 62–59 | mode | 1 (cell) |
| 58–56 | mode-dependent | 0 |
| 55–52 | resolution r | 0–15 |
| 51–45 | base cell b | 0–121 |
| 44–42, 41–39, …, 2–0 | digits d₁ … d₁₅ | d₁…d_r in 0–6; unused digits = 7 |

**Written form (strict):** output is canonical lowercase hexadecimal, 15
digits, with no `0x`. Input is exactly 15 or 16 ASCII hexadecimal characters,
in either case, with no trimming. Rejected inputs:
- wrong mode;
- a reserved bit set;
- base cell above 121;
- a digit 7 within the resolution;
- an unused digit other than 7;
- a deleted pentagon branch.

As with rHEALPix, tidying pasted text belongs to the application.

**Pentagons:** the 12 pentagon base cells are
`4, 14, 24, 38, 49, 58, 63, 72, 83, 97, 107, 117`. Under a pentagon base cell,
an index is valid exactly when its first non-zero digit is not 1. Every other
digit sequence is valid. There are `2 + 120·7^r` cells at resolution r.

A tree-preserving permutation of H3 can't hide pentagons, because a hexagon has
7 children and a pentagon 6. h3-pass-v1 therefore works in four steps:
1. Q relabels H3 as 120 regular seven-child trees plus 2 single cells per resolution.
2. S keys that regular structure.
3. T hides the 2 single cells.
4. Q⁻¹ relabels back.

**F = Q⁻¹ ∘ T ∘ S ∘ Q,  F⁻¹ = Q⁻¹ ∘ S⁻¹ ∘ T⁻¹ ∘ Q.**

### 3.2 Q: regularise (no key)
Fixed groups, each with a **donor** and five **recipients** listed for donor
digits 2, 3, 4, 5, 6:

| Group | Donor | Recipients for digit 2, 3, 4, 5, 6 |
|---|---|---|
| 0 | 4 | 14, 24, 38, 49, 58 |
| 1 | 63 | 72, 83, 97, 107, 117 |

- **Donor cell with all digits 0** (including the bare base cell at resolution
  0): becomes exceptional cell **E₀** (group 0) or **E₁** (group 1). These
  are the two exceptional lineages.
- **Donor cell whose first non-zero digit is j, at position k** (j is 2–6):
  the base becomes the recipient for j, digit k becomes 1, and every other
  digit is unchanged.
- **Any other cell:** unchanged.

Q⁻¹ reverses it:
- a recipient cell whose first non-zero digit is 1, at position k, goes back to
  its donor, with digit k set to 2–6 by the recipient's place in the list;
- E₀ and E₁ become the donors' all-zero cells.

After Q, the 120 non-donor base cells each root a full seven-child tree. Their
**virtual base index** `vb` is their rank, 0–119, among the non-donor base
cells in ascending order.

### 3.3 S: the keyed regular shuffle
TAG = `h3-pass-v1`. The tokens are `[vb, d₁, …, d_r]` with sizes `[120, 7, …, 7]`.
They are keyed as in §1, with the chain built from the TRUE virtual tokens.
E₀ and E₁ pass through unchanged.

### 3.4 Ranking (no key)
At resolution r, with `P = 7^r` and `N_r = 120·P + 2`:
- a regular cell has `rank = vb·P + Σ dᵢ·7^(r−i)`, from 0 to 120·P − 1;
- `rank(E₀) = 120·P` and `rank(E₁) = 120·P + 1`.

The largest count, `N₁₅`, is 569,707,381,193,162, below 2^53. The packed H3
index and the 64-bit arithmetic of §3.5 are not, and need 64-bit or
arbitrary-precision integers.

### 3.5 Swap targets (keyed)
For draw `i = 0, 1, 2, …`:
`D = SHA3-512( UTF-8( "geosonify-h3-pass-v1-swap|" + NFC(pass) + "|res:" + r + "|draw:" + i ) )`,
with `r` and `i` in decimal and no padding. Let `u` be the first 8 bytes of
`D`, read as an unsigned big-endian integer.
- If `u < ⌊2^64 / N_r⌋·N_r`, the draw yields `u mod N_r`.
- Otherwise the draw is rejected, and no value is yielded.

`t₀` is the first value yielded. `t₁` is the next value yielded that differs
from `t₀`. The loop has no retry limit. Under the random-hash model, needing
more than a few draws is vanishingly rare, and a limit would change outputs.

### 3.6 T: hide the exceptional cells
T acts on ranks:
- `τ₁` swaps `rank(E₀)` with `t₀`;
- `a = τ₁(rank(E₁))`, which is E₁'s position after the first swap;
- `τ₂` swaps `a` with `t₁`.

`T = τ₂ ∘ τ₁` and `T⁻¹ = τ₁ ∘ τ₂`. Hence `T(E₀) = t₀` and `T(E₁) = t₁`, and at
most four positions move. The case where the first swap moves E₁ (`t₀ = rank(E₁)`)
is handled by using its current position. The vectors cover this, a duplicate
draw, both swaps being identities, and E₀ and E₁ exchanging places.

### 3.7 Properties
- **Proved:** F is a bijection on the valid cells at each resolution, and every
  keyed code is a valid H3 index. Each step is a bijection: Q is a relabelling,
  S permutes tokens, T is two transpositions.
- **Parent links:** at most 38 **immediate** parent–child links per resolution
  worldwide are not kept (10 from Q, 18 from T, 10 from Q⁻¹). Everywhere else,
  the keyed parent of a cell is the parent of its keyed code.
  - A broken link at a coarse resolution can affect truncation of its
    descendants past that level.
  - Truncating across several levels is guaranteed correct if every intervening
    parent link is kept. It can also be correct when broken links cancel: the
    `truncationCancel` vector has two broken links whose two-level truncation
    still gives the right keyed ancestor.
  - Without the passphrase, truncating a keyed code past a broken link gives a
    different cell from the keyed parent.
  - With the passphrase, the app decodes, truncates and re-encodes, which is
    always right. The `brokenParent` vectors show this.
  - For delta encoding, a broken link costs a longer delta, never a wrong decode.
- **Single-code uniformity:** under the ideal model, every true cell, including
  pentagon centres, donor branches and E₀ and E₁, maps to each of the N_r
  cells with probability 1/N_r.

## 4. Verification (4 December 2026)

**Agreement between implementations.**
- The JavaScript and Python implementations agree on all frozen vectors, and
  on 16,108 further cases in both directions:
  - 12,000 random H3 cells across all 16 resolutions;
  - every resolution-1 pentagon with its resolution-2 children, and every
    resolution-15 pentagon (H3 has no resolution 16);
  - 4,000 random rHEALPix cells;
  - seven passphrases, including `" "`, an emoji and a combining macron.
- The 10 swap-target vectors marked `independent` were computed separately
  (in Python, by ChatGPT) from the prose of §3.5. They include a rejected
  64-bit draw (`reject-16822`) and all four edge cases of §3.6. Both
  implementations reproduce them, including the raw draw values.

**Exhaustive tests** against h3-js 4.5.0, with two passphrases:
- **Every H3 cell at resolutions 0–4** (336,130 cells):
  - Q is a bijection and round-trips;
  - every keyed code is valid and at the same resolution;
  - all keyed codes are distinct and decode back;
  - broken immediate parent links at resolutions 1–4: 38, 38, 38, 38 for one
    passphrase, and 38, 37, 38, 38 for the other (bound 38).
- **Every rHEALPix cell at resolutions 0–4** (44,286 cells): bijective, decodes
  back, and every prefix kept.

**No class leak (statistical).** At resolution 3, over 4,000 passphrases, the
share of keyed codes under a pentagon base cell was 7.9–8.8% for four inputs: a
donor centre (E₀), a recipient centre, a moved donor branch and a hexagon. The
exact expectation is `p_r = (10·7^r + 2)/(120·7^r + 2)`, which is 8.34% at
resolution 3. The 95% interval for 4,000 draws is ±0.86 percentage points.
For other resolutions, p_r is 9.84% at 0, 8.55% at 1, 8.36% at 2, and 8.33% at
4 and finer.

**Regressions.** The grid-passphrase v1 and healpix-pass-v1 oracles still
reproduce their frozen vectors.

**ChatGPT's independent run (4 December).** It ran both supplied implementations
on all frozen vectors and on 786,512 further cases with its own harness: every
H3 and rHEALPix cell to resolution 4, pentagon branches at every depth, random
rHEALPix cells to resolution 30, and every resolution-0 cell under the four
awkward swap passphrases. It found no discrepancy. Its counts of broken parent
links for `Back Bay` (35, 38, 38, 38 at resolutions 1–4) match ours exactly.
It also found the Unicode-version and identifier-parsing issues fixed in draft
3, and the cancelling-links example.

## 5. Vectors
`spec/gis-pass-v1-vectors.json`. "Christchurch" means the cell containing
Cathedral Square (WGS84 latitude −43.530955, longitude 172.636645), computed
independently at each resolution from the point, not by taking index parents.
- **rHEALPix (34):**
  - Christchurch at every resolution 0–15 (`S366108436208270` at resolution 15);
  - passphrase handling: `""`, `" "`, leading and trailing spaces, emoji,
    Japanese, precomposed and combining macrons.
- **H3 (42):**
  - Christchurch at every resolution 0–15;
  - hexagon, donor, recipient and pentagon-centre cells;
  - both exceptional lineages, and the cells keyed onto them;
  - the same passphrase-handling cases.
- **Swap targets (18):** each with every raw 64-bit draw. 10 of them are
  independent, including the rejected draw and the four awkward cases of §3.6.
- **Resolution-0 maps (4):** all 122 cells, both directions, under each of the
  four awkward swap passphrases.
- **Broken parent links (2):** each with its decode–truncate–encode result.
- **Cancelling links (1):** described in §3.7.
- **Rejections (24):**
  - 12 malformed or invalid H3 inputs: lengths, spaces, non-hex and full-width
    characters, mode, reserved bits, base cell 122, digit 7 within the
    resolution, an unused digit other than 7, a deleted pentagon branch;
  - 8 malformed rHEALPix inputs;
  - 4 invalid passphrases: unpaired surrogates and noncharacters.

## 6. Dependencies, links and versions
- **Frozen dependencies:** this format relies on these files, archived in
  `spec/` with these SHA-256 hashes:
  - `spec/grid-passphrase-v1-reference.js`: 6755b1354c3075d317e271a13c49f7e02adec690277a5f2d0d1ffddfa8c70431
  - `spec/FROZEN-FORMAT-SPEC.md`: 8a04b98fd07ff9f5d791919b8e8969f5d48d5f0d588b03a137eddf98833c5046
- **Links:** keyed codes look exactly like public ones. That is deliberate,
  because it keeps them compatible with other GIS software, so links must say
  which they are. Geosonify's existing convention applies:
  - a keyed link carries a bare `&pass`, and the app asks for the passphrase
    before decoding;
  - a link without it is decoded as a public code;
  - a passphrase never travels in a link.

  So turning on a passphrase never reinterprets an existing public `?h3=` or
  `?rhealpix=` link.
- **Versions:** in Geosonify links, `&pass` on `?h3=` or `?rhealpix=` means
  version 1 of these formats. A future version must use a new, distinct link
  marker, so that a link made today can never be read with a later derivation.
