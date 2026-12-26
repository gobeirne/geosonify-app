# Geosonify core profile v1.7 — points, paths, holes, shapes, annotations and frames

Status: stable, part of Geosonify specification v1.0 (28 November 2026; see `spec/README.md`). First drafted 15 November 2026; v1.1 added holes (22 November), v1.2 the fragment carrier (§1.1, 28 November), v1.3 linear segments (§3.4, 5 December), v1.4 three-digit HEALPix orders and the refusal of stray characters (§7, 12 December), v1.5 the core parameter anywhere in the query (§1), frames (§1.2) and the capital-R rule (§3, 13 December), v1.6 the checksum fallback (§4.3, B32, 23 December), v1.7 the order of HEALPix paths and sets of points (§7, 26 December). Describes the live code with the B13 (segment modes), B14 (shape suffixes), B23 (HEALPix characters), B26 (rhumb flag) and B32 (checksum) fixes. Reference decoder: `spec/core-profile-v1-reference.js` (`node spec/core-profile-v1-reference.js --selftest`), which loads no app code. Everything in this document is covered by the reference decoder's vectors.

The `?enc=` carrier is already specified, byte for byte, in FROZEN-AES-URL-V1.md; the core profile adopts it unchanged. Obfuscation, grid passphrases, BIP39 words and the other grids are outside the core profile.

## 1. The query

A point or path is carried in one query parameter whose name is the grid code `b64` followed by zero or more flag letters, each at most once, in any order:

| Flag | Meaning |
|---|---|
| `d` | the value is a path (first code, then a delta payload) |
| `r` | every segment of the path is a rhumb line |
| `o` | obfuscated (outside the core profile; a core decoder must refuse it) |
| `c` | sonification only; never affects decoding |

Examples: `b64=`, `b64d=`, `b64dr=`. Parameters are only ever added to the grammar, never repurposed; a decoder ignores parameters it does not know.

The core parameter may stand anywhere in the query (v1.5): a decoder reads the first parameter whose name is a core name (`b64`, `hphex` or `hp64` with their flags, §7) and skips the parameters before it (`?basemap=aerial&b64=…`). The app has always read links this way; the reference decoder read only the first parameter until v1.5.

### 1.1 Link forms (v1.2, 28 November 2026)

The query may follow `?` or `#?`:

    https://geosonify.org/?b64=v-dzcFN-
    https://geosonify.org/#?b64=v-dzcFN-

Both mean the same; what follows `#?` is the same query, byte for byte. Browsers never send a fragment to a server, so the second form keeps the place from the site's host and any network in between, and has no server limit on its length (Geosonify writes it on request, and by itself for links over 3,000 characters). The query of a link is:

1. what follows the first `#?`, if the link contains `#?` (the fragment wins over any `?` query);
2. otherwise what follows the first `?`;
3. otherwise the whole text, which is then a bare query.

A fragment that does not begin with `?` (such as `#faq-offline`) is not a carrier. Decoders apply this to every parameter, the annotations of §8 included. Vectors: the four `https://geosonify.org/…` links.

### 1.2 Frames (v1.5, 13 December 2026)

A link with no `frame=` is a place on the Earth: latitude and longitude on WGS84. Every link written before sky links existed is one, and stays one; `frame=earth` means the same and is never written. Any other frame puts the same codes on a sphere of the sky:

| `frame=` | Latitude | Longitude |
|---|---|---|
| `icrs` | declination | right ascension |
| `galactic` | galactic latitude b | galactic longitude l |
| `ecliptic` | ecliptic latitude | ecliptic longitude |
| `date` | declination, equator of date | right ascension, equinox of date |

Longitudes are carried in [−180°, 180°), so a right ascension over 180° decodes as that value minus 360°. `epoch=` (`J2000`, `J2016.0`, `B1950`, or a bare year, which is Julian, between 1000 and 3000) says when the frame's orientation is taken; `date` needs one. A decoder returns the frame (and the epoch, if given) with the coordinates, and refuses an unknown frame or a malformed epoch rather than read the codes as Earth coordinates. The exact definitions of `ecliptic` and `date` are left to the app for now; ICRS and galactic are the standard IAU frames.

## 2. The Base64 grid

The alphabet is laid out as 8 rows × 8 columns, row 0 northernmost, column 0 westernmost:

```
A B C D E F G H
I J K L M N O P
Q R S T U V W X
Y Z a b c d e f
g h i j k l m n
o p q r s t u v
w x y z 0 1 2 3
4 5 6 7 8 9 - _
```

So the character with index i (0–63 in the string `A…Z a…z 0…9 - _`) is row ⌊i/8⌋, column i mod 8.

Decoding a code of n characters: start with latitude [−90, 90] and longitude [−180, 180]. For each character, split the current box into 8 equal rows and 8 equal columns and keep the cell at that row and column. The decoded point is the centre of the final box. Each level divides the box by 8 in both directions, so at n levels a cell is 180/8ⁿ degrees of latitude by 360/8ⁿ degrees of longitude (8 levels: 1.07 × 10⁻⁵ by 2.15 × 10⁻⁵ degrees, about 1.2 × 1.5 m at Berlin). All these bounds are exact in binary floating point.

Encoding is the same descent: at each level take row ⌊(latMax − lat)/(latMax − latMin) × 8⌋ and column ⌊(lon − lonMin)/(lonMax − lonMin) × 8⌋, each clamped to 0–7. A point therefore decodes to within half a cell of where it was encoded.

## 3. Paths

The value of a `d` parameter is the first vertex's code, then `~`, then a payload in one of the forms below. Every vertex code in one path has the same length L as the first.

If the first payload part begins with `R` followed by a hexadecimal digit, that `R` is a **global rhumb flag**: remove it; every segment is a rhumb line (as with the `r` flag). Only a capital `R` is the flag (B26, v1.5): a delta beginning with a lower-case `r` and a hexadecimal digit (`rAycUM`) is an ordinary delta, as the app has always read it.

The payload form is decided by the first payload part p (after removing a global `R`), in this order:

1. **Fixed width**: p begins with one hexadecimal digit w and `=`. Join all payload parts and drop the `w=`. Read the rest as consecutive deltas: normally w characters each; a delta written `*k…` is an escape of length k (one decimal digit) instead. Each delta replaces the last (its length) characters of the **first** code.
2. **Gear**: p begins with `d` followed by a hexadecimal digit and contains no `=`. Each payload part is a segment `d…d` (K letters `d`), then K hexadecimal digits giving a width N > 0, then a run of deltas N characters each. Each delta replaces the last N characters of the **previous** vertex's code. A segment with N = 0 or an unreadable N is skipped.
3. **Legacy gear** (decode only; never written now): p begins with a hexadecimal digit n with 0 < n < L, contains no `=`, and the rest of p has a length that is a positive multiple of n. It is read like the gear form, each payload part being either a `d` segment, or a legacy segment (one hexadecimal digit n, then deltas n characters each), or — when it is neither — a single delta. In this form every delta, including a single one, replaces the end of the **previous** code.
4. **Variable**: anything else. Each payload part is one delta, optionally prefixed with `R`; the delta replaces the last (its length) characters of the **first** code.

### 3.1 Segment modes

Segment i joins vertex i to vertex i + 1. It is a geodesic on the WGS84 ellipsoid unless marked as a rhumb line, or as linear (§3.4):

- all segments, by the `r` flag or a global `R`;
- one segment, by an `R` before a delta in the variable form: **the `R` on the delta for vertex k marks segment k − 1 → k, the segment arriving at that vertex.** This is how the encoder has always written it. Until 15 November 2026 the app's decoder applied it one segment later (B13); links decode as their creator drew them from that date.

The encoder uses the variable form whenever a path mixes geodesic and rhumb segments, because the fixed and gear forms have no per-segment flag.

A rhumb line is straight on Mercator: it is straight in isometric latitude ψ and longitude, on the WGS84 ellipsoid.

### 3.2 Polygons and groups

A path whose last vertex is within 1 m of its first is a polygon (a closed ring); otherwise it is a line. A value may carry several groups separated by `~~~`; each group after the first is a self-contained path (its own first code and payload). Each group is a polygon, a line or (one vertex) a point on its own.

### 3.3 Holes (v1.1, 22 November 2026)

A group that begins with `:` is a **hole** in the nearest outer group before it (`…~~~:CODE~deltas`). An outer ring may have any number of holes; the next group without `:` starts a new outer ring. A hole must be a closed ring and should lie wholly inside its outer ring (it may touch it at a point, never cross it); a decoder drops a `:` group that is not closed, or that follows no closed outer ring (for example the first group, or one after a line). `:` appears in no grid's output and nowhere else in the path grammar. A v1.0 decoder sees `:` as an invalid code and keeps only the outer rings, so a holed shape degrades to its outline. In GeoJSON and WKT a hole is an interior ring, wound clockwise.

### 3.4 Linear segments (v1.3, 5 December 2026)

A **linear** segment is straight in latitude and longitude: the point a fraction t along it, from (φ₁, λ₁) to (φ₂, λ₂), is (φ₁ + t(φ₂ − φ₁), λ₁ + tΔλ), where Δλ = λ₂ − λ₁ reduced to (−180°, 180°], so it takes the short way round. This is how GeoJSON (RFC 7946 §3.1.1), WKT and shapefiles in EPSG:4326 read an edge, so a shape imported from them keeps its edges. On a 141 km diagonal at 47° N a linear segment and a rhumb line are about 200 m apart; along a parallel or a meridian they coincide.

Linear segments are listed in one parameter beside the code, never in it:

    lin=*            every segment of the value is linear
    lin=0-4,9        segments 0 to 4, and 9

Segment i leaves vertex i. Vertices are numbered as in §8: from 0, in decode order, straight through `~~~` groups, after dropping holes that §3.3 rejects; the last vertex of each group starts no segment. The value is `*` or comma-separated indices and ranges `i-j` (i ≤ j, up to 6 digits each, a range spanning at most 100,000 indices). The first `lin` parameter is read. It applies whole or not at all: a malformed value, or one naming an index that starts no segment, is ignored, and so is `lin=*` on a value with no segments. A linear segment overrides `r`, a global `R` or a per-delta `R` (the encoder never writes both for one segment).

Because `lin=` never changes the code, it moves no vertex, and a decoder that predates it draws the same vertices with geodesic segments (or rhumb, where the code says so). It travels like `lbl=` and `sty=`: inside `?enc=` when a link is encrypted.

### 3.5 Whole codes: sets of points, and paths without deltas (v1.7)

Without the `d` flag, a value that is not one code is one of three things, tested in this order:

1. **A set of points**: codes joined by `~~~`, none of them containing `~`. With only two, the second must be as long as the first (leaving out any `@k`) and not four characters from `0–9A–Z`, which is a graticule's (§4); a second code with an `@k` is always a point.
2. **A path of whole codes**: three or more codes joined by `~`, each as long as the first, or one character longer and beginning with `R`. That extra `R` marks the segment arriving at the vertex as a rhumb line, as in §3.1. A Base64 code can itself begin with `R`; the length tells the two apart, and no `R` is ever removed from the first code. The `r` flag makes every segment a rhumb line.
3. **A centre and a shape suffix** (§4), on the Base64 grid or HEALPix.

The app writes such a path when its delta option is off. A path of two vertices is always written with the `d` flag, because its second code would look like a shape suffix.

## 4. Shape suffixes

A circle or rectangle is written as the centre's code, `~`, then a payload; a graticule as the centre's code, `~~`, then a payload (`b64=CODE~PAYLOAD`, `b64=CODE~~PAYLOAD`; no `d` flag). The centre is the decoded code (§2). Emoji payloads are outside the core profile.

### 4.1 Circles (decided first, by exact length; decision D7)

Radius r in metres, a geodesic circle round the centre. In order:

1. Two characters, the second `A`–`P`: Base64url, r = (index₁ × 16) + index₂ (r ≤ 1023). A two-character Base36 circle can match this pattern too; such a payload is read as Base64url.
2. Two Base36 characters `0-9A-Z` including a letter: Base36, r = the number in base 36. (Two digits only are a raw radius: rule 4.)
3. p padding characters (`.`, or `~` in older links) then p + 2 Base36 digits: Base36, r = those digits in base 36. **This is the form written now** (`.0DW` = 500 m, `.3UW` = 5,000 m): it matches no other rule and every earlier app version reads it.
4. Raw: digits, optionally followed by `m` (`500m`).
5. After `~~` (a graticule marker): t × `~` then t + 3 Base36 digits is a circle written by an older encoder with `~` padding (`~~3UW` = 5,000 m). No graticule has this form.

### 4.2 Length fields (Base36 forms)

A length field is: optionally `!` and one resolution character giving the unit (`2` 1 mm, `1` 1 cm, `0` 10 cm, `7` 1 m, `4` 10 m, `5` 100 m, `6` 1 km; default 1 m), then p padding characters (`.`, or `~` in older links), then p + 2 Base36 digits. The value is the number times the unit.

### 4.3 Checksum

A payload may end in one checksum character: the sum of the character codes of the rest of the payload, mod 36, as a digit of `0-9A-Z`. When the last character of a payload longer than 3 characters equals the checksum of the others, it is removed. Circles (§4.1) are decided before this step. If the payload without that character cannot be read, the payload as written is read instead (v1.6, B32): a payload with no checksum can end, by chance, in the checksum of the rest (the rectangle `7J!6ZP!6VJ`, 271°, 1,285 km, 1,135 km, which the app writes), and removing its last character leaves a length field one digit short.

### 4.4 Rectangles

Centre, rotation θ in whole degrees, and side lengths L and S in metres. θ is the bearing of side L, clockwise from north. With east/north offsets in metres u = (sin θ, cos θ) along L and v = (cos θ, −sin θ) along S, the corners are the points ±(L/2)u ± (S/2)v, each placed by a geodesic from the centre at bearing atan2(east, north) and distance √(east² + north²). Encodings:

- Raw: `θdeg_L_S` with units on the lengths (`30deg_500m_200m`; `deg` and `m` may be omitted).
- Base64url: 5 characters = 30 bits; drop the last (padding) bit; then θ = bits 28–20, L = bits 19–10, S = bits 9–0 (L, S ≤ 1023 m).
- Base36: θ as 2 Base36 digits, then L and S as length fields (§4.2) (`0UDW5K` = 30°, 500 m, 200 m; `0U!45K5K` = 30°, 2,000 m, 200 m). One extra trailing character is a checksum.

### 4.5 Graticules

Centre, longitude span in degrees, and north–south extent in metres:

- Angular: both fields are angles, each `Ndeg`, `N'` or `Nmin` (`7deg_4deg`, `20'_15'`): a longitude span and a latitude span, both in degrees. Tried before the metric form.
- Raw: `Xdeg_Y` with a unit on Y (`1.5deg_100km`).
- Base64url: 7 characters = 42 bits; drop the last (padding) bit; longitude span = bits 40–25 in units of 0.01°, extent = bits 24–0 in metres. Implementations must use 64-bit or arbitrary-precision integers.
- Base36: two length fields (§4.2): the longitude span in units of 0.001°, then the extent in metres.

The encoder never writes a value its chosen form cannot hold: a circle over 1023 m or a rectangle side over 1023 m in Base64url is written in Base36, and an out-of-range graticule raw.

## 5. Test vectors (generated from the live code, Base64, 8 levels)

| # | Case | Link value | Payload form | Vertices | Type |
|---|---|---|---|---|---|
| 1 | point | `b64=v-dzcFN-` | point | 1 | point |
| 2 | geodesic path | `b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot` | fixed | 5 | path |
| 3 | mixed rhumb path | `b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf` | variable | 4 | path |
| 4 | all-rhumb polygon | `b64dr=MqSvSsWo~d6Th4BPvTxc2LJSvSsWo` | gear | 4 | polygon |

Vector 1 decodes to: -43.522505164, 172.581106424
Vector 2 decodes to: -43.522505164, 172.581106424; -43.522998691, 172.584990263; -43.526195884, 172.586899996; -43.530004621, 172.590097189; -43.532096744, 172.594989538
Vector 3 decodes to: -43.499996066, 172.600010633; -43.400003314, 172.799996138; -43.299999833, 172.600010633; -43.199996352, 172.799996138 — segment modes GRGG
Vector 4 decodes to: 52.499998212, 13.299990892; 52.519996762, 13.450001478; 52.450001836, 13.499997854; 52.499998212, 13.299990892 — segment modes RRRR

Decoded values are cell centres, given to 9 decimal places. A decoder written from this document alone reproduced all four (to 5 × 10⁻¹⁰°, the rounding of this table) before it was published. The reference decoder carries these and more: a legacy gear path (checked against the app's own `DeltaGear`), two `~~~` groups, every circle form including the older ones and the D7 tie (`~1I` reads as Base64url, 856 m), Base36 and Base64url rectangles, and Base64url and raw graticules, and (v1.3) eight `lin=` vectors: all linear, with `r`, beside a per-delta `R`, a range, through `~~~` groups and holes, and two that must be ignored, and (v1.4) four HEALPix vectors (a three-digit `@020`, and codes at orders 100, 138 and 999 made by the app's exact path) and eight links a decoder must refuse (`REFUSALS`), and (v1.5) a path the app wrote whose first delta begins `rA` (B26), two links whose core parameter is not first, three frames, and three more refusals: no core parameter, an unknown frame and a malformed epoch, and (v1.6) the B32 rectangle.

## 6. Compatibility policy

A link that decodes today decodes to the same vertices forever. New behaviour is a new flag, parameter or payload form that older decoders either ignore or refuse; it never changes the meaning of an existing link. The one exception made so far is B13, which corrected the decoder to match what the encoder had always written; it moves no vertex, only which segment of a mixed path is drawn as a rhumb line. B14 (15 November 2026) made shape suffixes that were refused or misread decode as their encoder meant; the only links whose reading was decided rather than recovered are two-character circles valid in both Base36 and Base64url, which keep the Base64url reading they always had (D7). B23 (12 December 2026) made decoders refuse a HEALPix code containing a character outside its alphabet: the reference decoder had read such a character (an `@k` it did not recognise, say) as extra digits and returned a nearby point at the wrong order, where the app refused it. No encoder has ever written such a code, so refusing it moves no vertex of any link an encoder made; it is what lets §7's `@k` grow.

B26 (13 December 2026) corrected the reference decoder, and the Python port, to the app's own reading of the global rhumb flag. They matched `R` followed by a hexadecimal digit without regard to case, so a variable payload whose first delta begins with a lower-case `r` and a hexadecimal digit, which the app writes (`b64d=hJqH1oPR~rAycUM~…`), lost its `r`: the second vertex moved (by about 70 km in that example) and every segment became a rhumb line. The app always read such links correctly, and no decoder outside this repository has been published, so the correction moves no vertex as the app has drawn it.

One limit of the format, found while writing an encoder: a path that mixes geodesic and rhumb sides is written in the variable form with an `R` before each rhumb delta (§3.1), so a geodesic side whose delta can only begin with `R` (the vertex's whole code begins with `R`), or a rhumb first side whose delta can only begin with a hexadecimal digit (read as the global flag), has no exact form. The Python encoder refuses such a path and says why. The app (since 14 December, B27) writes it with every side geodesic, keeping every vertex exact; before, it wrote such paths as they came and read them back with a vertex moved or every side rhumb.

B32 (23 December 2026) corrected the app, the reference decoder and the Python port together. All three removed a last character that matched the checksum of the rest even when the payload had no checksum, about one payload in 36, and a Base36 rectangle or graticule written by the app then failed to read (the app showed only its centre). The payload as written is now read when the shortened one cannot be; a payload that read before reads the same, so no link that decoded changes.

B27 (14 December 2026) was in the app's encoder, not the format: in a path mixing geodesic and rhumb sides, a geodesic side whose delta began with `R` was written as it was, and read back as a rhumb flag with the delta's first character eaten, moving the vertex (by about 10 km in the example found). The app now lengthens such a delta and checks that the payload reads back with the same codes and side types, as it already did for unmixed paths. Links written before the fix stay as they are: what they say is legitimate in its own reading.

## 7. HEALPix codes

`hphex` and `hp64` codes serialize a HEALPix NESTED pixel (Górski et al. 2005), as specified in FROZEN-HEALPIX-PASS-V1.md §2: the first character is the base pixel (face) `0`–`9`, `A`, `B`; then each `hphex` character carries 2 quaternary digits and each `hp64` character 3 (Base64url, case-sensitive), most significant first. An optional `@k` suffix gives the order k as one to three ASCII digits (v1.4; one or two before); without it the order is the most the length allows (2 or 3 per character), and the digits are cut to k. Within a face, each quaternary digit d contributes bit d & 1 to x and bit d >> 1 to y. The decoded point is the pixel centre, computed with the standard HEALPix formulae (the reference decoder's `healpixCentre`). Flags are `d` and `r` as in §1; `j` and `o` (obfuscation) are outside the core profile. A HEALPix path uses the payload forms of §3 over the code's characters, every vertex at the order of the first code.

A decoder refuses a code with any character outside its alphabet (hex digits for `hphex`, Base64url for `hp64`, after the face), including an `@` whose suffix is not one to three digits (B23, v1.4). It never reads such a character as digits.

Orders (v1.4). The format has no order limit; the app writes orders 1 to 999, the most a three-digit `@k` names (at order 999 a cell is about 10⁻²⁹⁴ m on Earth). Passphrase and obfuscated codes, which are outside the core profile, run to 999 as well (FROZEN-HEALPIX-KEYED-ORDERS-V1.md). Past order 500, 3·nside² overflows a double, so `healpixCentre` computes the centre of the code's order-500 ancestor, which is the same point to double precision (the two differ by about 2⁻⁵⁰⁰ of a face). The app's exact decoder (`js/lib/geosonify-precision.js`) computes centres at any order to as many digits as the order needs.

**Stating the order (v1.7).** One rule covers points, sets of points and paths, and obfuscated and passphrase codes as well as plain ones: *no `@` means the largest order the length allows; any other order is stated.* The order is always taken from the link, never from a reader's settings.

- **A point** carries its own `@k`: `hp64=9ViUm2XQA@22`.
- **In a set of points**, each code is a point and carries its own where it needs one, so orders may be mixed: `hp64=9ViUm2XQA@22~~~9ViUm@11~~~9ViUm2` (§3.5).
- **A path** states its order once, on its first code, and it holds for every vertex of that path: `hp64d=9ViUm2XQA@22~hqnK4sg~nGl4A`. The `@k` is not part of the code: a decoder removes it before it rebuilds the later codes, whose deltas replace the end of the first code (§3), and then reads every one of them at that order.
- **Each group** of a multi-part shape is a path of its own (§3.2) and states its own order, after the `:` if it is a hole. A shape whose parts differ in order is written as groups. An `@` later in a path than its first code has no meaning in this version, and encoders do not write one.

An encoder writes `@k` exactly when k is not the largest order for the code's length, and without leading zeros; a decoder reads `@020` as order 20, and accepts an `@k` that was not needed. A plain code read too deep stays inside its own cell; an obfuscated or passphrase code read at the wrong order is a different place.

## 8. Annotations

Two repeatable parameters, outside the code, so they never move a point:

- `lbl=<i>:<text>` labels vertex i.
- `sty=p<i>[-j]:<colour>[,w<n>][,dash]` styles vertices i to j; `sty=s<i>[-j]:…` styles sides i to j (side i joins vertices i and i + 1).

Indices count from 0 across the whole value, straight through `~~~` groups, in decode order. A colour is one palette letter (`r` ef4444, `o` f97316, `y` facc15, `g` 22c55e, `c` 06b6d4, `b` 3b82f6, `v` 8b5cf6, `m` d946ef, `p` f9a8d4, `n` 9ca3af, `k` 111827, `w` f9fafb) or six hex digits without `#`; `w<n>` is a width of 0.5–12 px; `dash` makes the line dashed. Label text is plain text (never markup), cut to 60 characters after removing control, bidirectional-override and zero-width characters. Values are percent-encoded (`+ # & %` and spaces always escaped). A malformed entry is ignored on its own. Limits: 500 labels and 500 style entries; a range spans at most 5,000 indices.

## 9. Outside the core profile

Obfuscation, grid passphrases, BIP39 and HEALPix words, emoji payloads, the other grids, and display options (`display`, `area`, `zoom`, `basemap` and the rest), which change how a link is shown, never what it encodes.

The other grids include rHEALPix (`?rhealpix=`, the OGC-registered grid on WGS84). Its paths and areas (December 2026) use this profile's path forms unchanged (§3: a first code, then variable, fixed-width or gear deltas, `~~~` groups and `:` holes) and its shape suffixes (§4), with the flags `d` and `r` (`?rhealpixd=`, `?rhealpixdr=`) and `j` for rhealpix-obf-v1 (`RHEALPIX-OBF-V1.md`). An rHEALPix code is a face letter `N`–`S` and one digit 0–8 a resolution, so every code of a path has the same length and a delta replaces the end of the first code, as here; the decoder needs the rHEALPix projection, which this profile does not specify. One consequence of the face letters: a mixed geodesic and rhumb path whose vertex lies on face `R`, on another face than the first vertex, meets the limit described in §6.
