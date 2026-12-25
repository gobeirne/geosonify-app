# Geosonify Links (QGIS plugin)

Share places, paths and areas from QGIS as Geosonify links, and open such links as layers. A link carries the shape in its address, with its labels, colours, a picture lined up on the map and the map imagery to show it on. Anyone can open it on a phone with nothing installed, or paste it into QGIS and get the layers back with the same vertices. For QGIS 3.34 or later, including QGIS 4 (Qt 6); checked in QGIS 3.34. The names that differ between the two are in `compat.py`.

## Opening a link

**Open a Geosonify link…** (the box starts with the clipboard's link, if it holds one), or **drag a link** from a browser's address bar or a web page onto QGIS. Each link opens as a group of ordinary GIS layers in EPSG:4326, laid out in [SCHEMA.md](SCHEMA.md):

- **areas:** one polygon per area, holes included, whatever colours its outline has. Circles, rectangles and graticules remember their own form.
- **lines:** one feature per *section*, a stretch of a path drawn in one style. A path with a yellow start and a magenta remainder is two features, end to end, never drawn twice.
- **points**, and **marks** (labels and coloured vertices of lines and areas), labelled on the map.
- **edges:** only for an area whose outline has more than one style.
- **the picture** (`pic=`, `picfit=`, `picop=`): fetched once (Wikimedia Commons files come whole; SVG, PDF and TIFF as a 4,000-pixel rendering), then placed as a georeferenced raster at the link's opacity. The picture is affine in latitude and longitude between its corners, as in the app, so it can be turned and skewed.
- **the map imagery** (`basemap=`): an XYZ tile layer, placed just above any imagery already in the project so that it is the one you see. If LINZ or MapTiler refuses to serve a map without a key, the plugin asks for one of your own, says where to get it (both are free), and keeps it in QGIS on your computer. It never goes in a link, but a QGIS project you save holds it, so take care who you give one to. *Options…* shows the LINZ one.

**Geometry** (*Options…*, *Geometry when opening*; the tolerance is *Largest departure of a side*): *GIS-ready* (the default) adds points along geodesic and rhumb sides until no straight segment strays more than the tolerance (0.5 m) from the true side, so lengths, areas, buffers and other software all get it right. The link's own vertices are always kept. *Editable* keeps only the link's own vertices and draws the sides through `geosonify_display()`, for editing vertex by vertex. A shape that crosses 180° is drawn across it.

Every feature carries `gs_*` fields saying which link and which vertices it came from, and the colour, width and dash are plain fields (`stroke`, `stroke_w`, `dash`). The names are short enough for Shapefiles and ArcGIS. Saved to a GeoPackage with their styles, the layers still give back the same link after QGIS is closed and reopened, with no plugin memory needed.

A link with a **distance** (`within=100`, set with *Within* in the app) also gets a **within** layer: a polygon of every place within that distance of the shape, measured on the ground. It is an ordinary area layer, so it can be measured, overlaid, or covered with grid cells. A link with an **ellipse** (`ell=`) opens as the ellipse. Copying puts either back in the link (see below).

A link that shares a **whole cell** (`&cell`, as *Share less precisely* makes) opens as that cell's outline, with any label at its centre. Cells on every card the plugin reads open this way, except the half cells that HEALPix words of an odd number name, which open as their centre. An unchanged cell copies back as the same link.

**Which links:** every card in the app that writes a place: Base64, Alphanumeric, HEALPix, rHEALPix, HexByte, NATO, emoji, music and the scales, the word cards in each language, plain coordinates (`r=`), Plus Codes, MGRS, geohash, UTM, NZTM2000, OS grid references and MGA2020. A mistyped word is caught by the code's checksum. Paths and areas open from Base64, Alphanumeric, HexByte, HEALPix, rHEALPix, emoji, NATO and music links, and from coordinates; the app shares them in Base64 from the word and scale cards.

Sky links, and ChromaCoord, chess, H3 and custom-grid links, are refused with a button that opens them in the browser.

## Making a link

**Copy link for selection** puts one link for the selected features of **every** layer on the clipboard. The layers can be in any coordinate system.

- **Unchanged features give back their link exactly:** the link's own vertices, side types and form, without the points added for GIS. **Changed features** give their geometry as it stands. Consecutive sections of a line join back into one path; sections that aren't consecutive stay separate paths, with nothing invented between them.
- **Sides of other layers:** straight in latitude and longitude (`lin=*`) when the layer is in degrees, as QGIS draws it there. Geodesic when it is projected, with points added first wherever the projected straight line would stray from the geodesic by more than the tolerance (the message says so). *Options…* can make them all one kind.
- **Labels:** a `label`, `name` or `title` field labels each feature's first vertex. The labels and colours of a link's marks and edges come along with its features when those layers are visible, even if they aren't selected.
- **Colours** (*Options…*, *Colours, widths and dashes*): *the map* (the default) shares what you see: each feature's colour, width and dash as QGIS draws it, including categorised and rule-based styles. *Fields* uses only `stroke`, `stroke_w`, `dash` and `marker`. *None* shares geometry and labels only. A feature of the app's GeoJSON export reads back to the link it came from.
- **A distance:** while a shape's *within* layer is visible, copying the shape puts its `within=` back in the link. Hide the layer to leave it out. Selected by itself, the corridor copies as an ordinary area. A link has one distance for everything in it, so a selection that mixes links leaves it out and says so.
- **Precision:** the message gives the number of vertices and the largest distance any vertex moved at the chosen precision, and notes vertices that merged and areas that became invalid.
- **A picture:** with a placed raster layer active (from a link, a world file, or georeferenced in QGIS), the link carries the picture and any selected features drawn over it. A link gives the picture's web address, not the picture, so QGIS asks for that address once. Any copy will do: a Commons file page, or any `https://` address. If the raster is in a projected system and large enough that spreading it evenly in latitude and longitude moves its middle by more than a metre, the message gives the distance.
- **Map imagery:** the visible map that came with a link, or else the lowest visible XYZ layer, goes in as `basemap=` (Esri imagery and topographic maps by name). OpenStreetMap adds nothing, and an address holding a key or token never goes into a link.
- **Options…** also sets the precision (about 10 m, 1.3 m (the default), 16 cm or 2 cm), display links (read-only) and private links (`#?`, so the place never reaches a server).

**Click for a point link** gives a link for a point you click on the map. **Open last link in browser** shows the last link opened or made, on geosonify.org.

## Private links

These are the app's three private forms, read and written the same way. All three are frozen formats, implemented in the bundled package's `geosonify.private` and checked against the app:

- **Encrypted** (`?enc=`): the whole link is encrypted with a passphrase (PBKDF2 and AES-256-GCM), including its labels, colours, picture and imagery. Without the passphrase it shows nothing. This is the strongest of the three.
- **Grid passphrase:** the grid is shuffled by the passphrase, so the link still opens without it, but somewhere else, and nothing can tell. With *Ask the recipient* on, the link carries `&pass`, so the app (and this plugin) asks for the passphrase first. The picture's and imagery's addresses stay readable.
- **Obfuscated** (`b64o=`, `b64od=`): a public jumble, so nearby places don't look alike. It needs no passphrase, and anyone can undo it.

rHEALPix links made with a passphrase open too. Obfuscated rHEALPix links (`rhealpixj=`, still a draft format) and private HEALPix links open only in the app.

**Opening:** the Open box has a passphrase field. It asks again for an encrypted or `&pass` link, and after a wrong passphrase for an encrypted one. **Making:** choose the privacy under *Options…*. The passphrase is asked for once and kept until QGIS closes. It is never saved, and never put in a link, so send it another way. The Processing algorithms and expression functions don't take passphrases, because Processing keeps its parameters in its history. They do read obfuscated links.

**Long links:** links of more than 3,000 characters go in `#?` form, as the app writes them, because the server can refuse a query that long. Above 2,000 characters, the message warns that some apps cut links short.

## Grid cells

A global grid gives every place on Earth a cell, and every cell a code. Cells are useful for counting things in equal areas, for saying "somewhere in here" without giving the exact place, and for joining tables that share the same codes. Three grids:

| Grid | A cell splits into | Areas | Looks like |
|---|---|---|---|
| **rHEALPix** (an OGC-registered grid) | 9 | exactly equal on the ground | `S36610` |
| **HEALPix** (used throughout astronomy) | 4 | equal on a sphere; on the ground, within 1% of the mean | `95625281C9B@20` |
| **Geosonify Base64** (the grid of ordinary links) | 64 | boxes in latitude and longitude, smaller towards the poles | `v-dzcFN-` |

In all three, a cell's children fill it exactly.

**Cover with grid cells** (Processing Toolbox → Geosonify) takes any layer and writes the cells that cover it. To try it:

1. Load a polygon layer, such as a council boundary.
2. Open *Cover with grid cells* and choose the layer. Leave the grid on rHEALPix.
3. Type a *cell width wanted*, such as 1000 (metres). The nearest level is used, and the log says which.
4. Choose *Which cells*. *Reach into* covers the features completely. *Centre inside* never gives one cell to two neighbouring areas, so it suits statistics. *Wholly inside* leaves the edges uncovered.
5. Run it.

Each cell carries `gs_code`, `gs_grid`, `gs_level`, `gs_width` (metres, of the square with its area), `gs_ipix` (HEALPix only: the NESTED pixel number other HEALPix software uses) and `geosonify`, a link that opens the cell in a browser. *Cover each feature separately* keeps each feature's own fields. *Merge full groups* replaces every complete set of cells by the larger cell they make, so a big area takes far fewer. Straight sides of projected layers are followed as drawn, and areas across 180° or round a pole work. More than 200,000 cells stops with a message (*Advanced parameters* raises it).

**To count points in equal areas:** cover the area, then run QGIS's *Count points in polygon* with the cells and your points. Or add a field to the points with `geosonify_code($geometry, 'rhealpix', 8)`: points with the same code are in the same cell.

**Codes to grid cells** goes the other way: a column of codes or links (a CSV works) becomes polygons, keeping each row's fields.

## Processing (Toolbox → Geosonify)

- **Links to features:** a table or layer with a column of links (a CSV works) becomes points, lines and areas. Each feature keeps its row's fields. *Add points* (on by default) puts points along geodesic and rhumb sides to the tolerance given, so buffers and lengths follow them. For links with a distance, tick the *within=* box to get the area instead of the shape.
- **Features to links:** a layer becomes a copy with a `geosonify` link field (in place of one already there), or one link holding every feature (the `LINK` output). When there is just one link, it goes on the clipboard, with a button to open it. You choose the precision, the side type, a label field, and whether the links are private. Colours come from the fields, not the map.
- **Cover with grid cells** and **Codes to grid cells**: see *Grid cells* above.

## Expression functions (group Geosonify)

- `geosonify_link($geometry[, precision])`: a link for a geometry, read in the layer's coordinate system.
- `geosonify_geometry(link)`: the link's shapes as one geometry in EPSG:4326.
- `geosonify_cell(code[, grid])`: a grid cell's outline in EPSG:4326, from its code or a link. Name the grid (`'healpix'`, `'hp64'`, `'rhealpix'`, `'b64'`, `'alphanumeric'`) when a bare code doesn't show it.
- `geosonify_code(point, grid, level)`: the code of the cell a point is in, read in the layer's coordinate system.
- `geosonify_display(geometry, sides)`: the geometry with its geodesic and rhumb sides followed, for geometry generators.

## Files

`SCHEMA.md` (the layers and fields), `core.py` (links ⇄ layers, no buttons), `gis.py` (the schema: layers, added points, restoring unchanged features), `compat.py` (QGIS 3 and 4 names), `picture.py` (pictures), `grids.py` (grid cells), `corridor.py` (distances and ellipses), `expressions.py`, `processing_provider.py`, `plugin.py` (the buttons, options and drop handler), `icons/`. The links are read and written by the bundled copy of the `geosonify` Python package (`vendor/geosonify`, the same files as `packages/python/geosonify/src/geosonify`).

Install from the repository: zip this folder (the zip must contain the `geosonify_links` folder itself, without `__pycache__` folders). Then, in QGIS, choose Plugins → Manage and Install Plugins… → Install from ZIP. Under Settings in that window, tick *Show also experimental plugins*.
