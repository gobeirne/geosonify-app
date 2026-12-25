# geosonify (Python)

Read and write [Geosonify](https://geosonify.org) links. A Geosonify link holds a place, a path or a whole shape (with holes, labels and colours) in the URL itself, on the Earth or on the sky, so it needs no server, account or file. This package implements the [core profile v1.5](https://github.com/gobeirne/geosonify-app/blob/main/spec/CORE-PROFILE-V1.md) with the standard library alone.

```
pip install geosonify            # the core: no dependencies
pip install "geosonify[geo]"     # + Shapely and GeographicLib
pip install "geosonify[sky]"     # + Astropy
```

## Reading links

```python
import geosonify as gs

gs.decode_link('https://geosonify.org/?b64=v-dzcFN-')
# {'point': [-43.52250516414642, 172.58110642433167]}       latitude, longitude (WGS84)

gs.decode_link('b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf')
# {'groups': [{'pts': [[-43.5000, 172.6000], ...], 'modes': ['G', 'R', 'G', 'G'], 'hole': False}]}

gs.parse_annotations('b64d=...&lbl=0:Start&sty=s0:y,w3')
# {'labels': {'0': 'Start'}, 'styles': [{'on': 'sides', 'from': 0, 'to': 0, 'colour': 'facc15', 'width': 3, 'dash': False}]}
```

A point is the centre of its cell. `modes[i]` is how the side from vertex `i` to `i + 1` runs: G geodesic, R rhumb line, L linear (straight in latitude and longitude). A sky link adds `'frame'` (and `'epoch'`): its coordinates are then that frame's, such as declination and right ascension in ICRS. Obfuscated, passphrase-protected and encrypted links are outside the core profile and raise `ValueError`, as does a link with no Base64, HEALPix, rHEALPix or Alphanumeric code in it. Links from the app's other cards are read but not written (see below). A set of points (`b64=code~~~code`) comes back as one group per point.

## Writing links

```python
gs.encode_point(-43.5225, 172.5811)                            # 'b64=v-dzcFN-'
gs.encode_point(-43.5225, 172.5811, grid='hphex', order=24)    # a HEALPix code, with @24
gs.encode_path([(-43.5, 172.6), (-43.4, 172.8), (-43.3, 172.6)], modes='R')   # all rhumb lines
gs.encode_polygon([outer, hole], labels={0: 'Gate'}, styles=[{'on': 'sides', 'from': 0, 'to': 3, 'colour': 'y'}])
gs.encode_points(places)                                       # separate points in one link
gs.encode_circle(-43.5225, 172.5811, 500)                      # 'b64=v-dzcFN-~.0DW'
gs.link(query)               # 'https://geosonify.org/?...', or '#?...' if it is over 3,000 characters
gs.link(query, private=True) # 'https://geosonify.org/#?...' : browsers never send it to a server
```

The encoders write what the app writes: the Base64 grid at 8 levels (about 1.2 × 1.5 m at mid-latitudes) unless you choose otherwise, and paths in the shortest of the app's three payload forms that reads back exactly. Checked against the app itself: 150 random paths came out byte for byte the same, and 400 HEALPix codes. HEALPix codes can go to order 999; deep digits are computed in decimal arithmetic, never padded (pass coordinates as strings for more than a float holds).

A path that mixes geodesic and rhumb sides occasionally has no exact form in the format (core profile §6); the encoder then raises `ValueError` and says which side to change.

## Grid cells

```python
from geosonify import cells, rhealpix

rhealpix.code(-43.5225, 172.5811, 10)              # 'S3661086880': the OGC rHEALPix grid, resolutions 0 to 631
rhealpix.centre('S3661086880')                     # [latitude, longitude] of the cell's centre
gs.encode_path(points, grid='rhealpix', order=14)  # rhealpixd=…; decode_link reads these too

c = cells.parse('rhealpix=S36610&cell')            # or '95625281C9B@20', or parse('v-dzcFN-', 'b64')
cells.ring(c)                                      # its outline, [(latitude, longitude), …]
cells.children(c), cells.parent(c), cells.query(c)
cells.cover_shapely(area, 'rhealpix', 8, rule='centre')   # cells covering a Shapely area
cells.compact(found)                               # full sets of siblings merged into larger cells
```

The grids are `'healpix'` (NESTED; `cells.ipix(c)` is healpy's pixel number), `'rhealpix'`, `'b64'` and `'a'` (Alphanumeric). rHEALPix codes are the app's own at every depth: to resolution 15 by the arithmetic of the reference library rhealpixdggs, and beyond by exact decimal arithmetic. A link with `&cell` becomes the cell's polygon in `to_geojson`.

rHEALPix is outside the core profile, though its links use the profile's path and shape forms.

## GeoJSON and Shapely

```python
fc = gs.to_geojson(link)                     # a FeatureCollection
fc = gs.to_geojson(link, densify_m=500)      # with points added along geodesic and rhumb sides
gs.from_geojson(fc)                          # back to a link (lin=*: edges straight, as GeoJSON draws them)
gs.to_shapely(link); gs.from_shapely(geom)   # needs Shapely
```

## The sky (Astropy)

```python
from astropy.coordinates import SkyCoord
import astropy.units as u
from geosonify.sky import encode_sky, encode_sky_points, to_skycoord

encode_sky(SkyCoord(10.6847 * u.deg, 41.2690 * u.deg), order=24, labels={0: 'M31'})
# 'hphex=0A951204050BD@24&frame=icrs&lbl=0:M31'
to_skycoord('https://geosonify.org/?hphexd=01DA08C76E9C~...&frame=icrs')   # SkyCoord, every vertex
```

## The app's other cards

`decode_link` also reads, outside the core profile:

| Links | |
|---|---|
| `a=`, `ad=`, `adr=` | Alphanumeric |
| `h=`, `n=`, `e=` | HexByte, NATO, emoji |
| `m=`, `mionian=`, … | Music and the 36 scale cards |
| `bip=`, `bipes=`, … | BIP39 word grids in ten languages |
| `hpwen=`, `hpwde=`, … | HEALPix words in eleven languages |
| `hpquad=`, `hpquadd=` | HEALPix quaternary |
| `r=` | latitude and longitude, for places, paths, areas and shapes |
| `pluscode=`, `mgrs=`, `geohash=`, `utm=`, `nztm=`, `bng=`, `mga=`, `localgrid=` | one place (`geosonify.gridrefs`) |

A word code whose checksum disagrees raises `ValueError`. Paths and areas are read from HexByte, emoji, NATO and music links; one whose points were lost in the writing (possible where codes differ in length) is refused. The app shares paths from the word and scale cards in Base64. ChromaCoord, chess, H3 and custom grids are not read. The tables in `cards.json` are written from the app's own files by `tools/make-card-tables.js`, and the repository's tests fail if they differ.

## Private links (outside the core profile)

`geosonify.private` reads and writes the app's private forms for Base64 links, each a frozen format in the repository's `spec/`. The app's other vocabulary cards and HEALPix words are read in the same forms (`ao=`, `no=`, `hpwenj=`, `&pass`):

- **Grid passphrase:** the grid is shuffled by the passphrase at every level, so the code is still a real place, but the right place only with the passphrase. `&pass` asks the recipient for it, and the passphrase never travels. A wrong passphrase gives a wrong place, which cannot be detected.
- **Obfuscation** (`b64o=`, `b64od=`): a public jumble, so neighbouring places don't look alike. It needs no key.
- **rHEALPix passphrases** (rhealpix-pass-v1): `private.rhealpix_key(code, passphrase)` and `rhealpix_unkey`; `private.decode_link` reads such links.
- **Encryption** (`?enc=`): PBKDF2-HMAC-SHA256 and AES-256-GCM over the whole query (labels, colours and imagery included). This one gives real confidentiality. It uses the `cryptography` package if it is installed, and plain Python otherwise.

```python
from geosonify import private
q = private.encode_groups([{'pts': [(-43.52, 172.58), (-43.53, 172.60)], 'modes': ['G'], 'hole': False}],
                          passphrase='correct horse battery staple')          # 'b64d=…&pass'
private.decode_link(q, passphrase='correct horse battery staple')['groups']
blob = private.encrypt_query('b64=v-dzcFN-&lbl=0:Here', 'a long passphrase')  # the enc= value
private.decode_link('enc=' + blob, passphrase='a long passphrase')['point']
private.selftest()                                                           # the frozen vectors
```

## Command line

```
python -m geosonify decode 'https://geosonify.org/?b64=v-dzcFN-'     # GeoJSON
python -m geosonify encode -43.5225 172.5811 --label 'Cathedral Square'
python -m geosonify from-geojson shape.geojson
```

## Tests

`python -m unittest discover -s tests`: the core profile's vectors (generated from the JavaScript reference decoder), round trips, links the app wrote re-encoded byte for byte, and the sky helpers against Astropy (skipped without it). Licence: MPL 2.0.
