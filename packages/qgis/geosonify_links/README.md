# Geosonify Links (QGIS plugin)

Share places, paths and areas from QGIS as Geosonify links, and open such links as layers. A link carries the shape in its address, with its labels, colours, a picture lined up on the map and the map imagery to show it on. Anyone can open it on a phone with nothing installed, or paste it into QGIS and get the layers back with the same vertices. For QGIS 3.34 or later, including QGIS 4 (Qt 6); checked in QGIS 3.34. The names that differ between the two are in `compat.py`.

## Opening a link

**Open a Geosonify link…** (the box starts with the clipboard's link, if it holds one), or **drag a link** from a browser's address bar or a web page onto QGIS. Each link opens as a group of layers in EPSG:4326:

- **areas, lines and points:** the link's own vertices, holes included. The `sides` field gives each side's type: `G` geodesic, `R` rhumb, or `L` straight in latitude and longitude, with an area's rings separated by `|`. The layers draw each side the way it runs, through `geosonify_display()`, so editing moves real vertices, never points added for drawing. A shape that crosses 180° is drawn across it. Circles, rectangles and graticules open as areas that remember their own form.
- **marks:** labelled and coloured points (`name`, `geosonify_index`, `marker-color`, `marker-size`, `dash`), labelled on the map.
- **colours:** runs of sides drawn in one style (`geosonify_sides`, `stroke`, `stroke-width` in pixels, `dash`).
- **the picture** (`pic=`, `picfit=`, `picop=`): fetched once (Wikimedia Commons files come whole; SVG, PDF and TIFF as a 4,000-pixel rendering), then placed as a georeferenced raster at the link's opacity. The picture is affine in latitude and longitude between its corners, as in the app, so it can be turned and skewed.
- **the map imagery** (`basemap=`): an XYZ tile layer at the bottom of the layer list. Imagery already in the project is not added twice.

The field names match the app's own GeoJSON export, so an exported file opened in QGIS behaves the same as a link. Sky links, and links only the app can read (passphrases, encryption, word and music cards), are refused with a button that opens them in the browser.

## Making a link

**Copy link for selection** puts one link for the selected features of **every** layer on the clipboard. The layers can be in any coordinate system.

- **Sides:** layers opened from a link keep their own side types. For other layers, sides are straight in latitude and longitude (`lin=*`) when the layer is in degrees, as QGIS draws it there, and geodesic when it is projected. *Options…* can make them all one kind.
- **Labels:** a `label`, `name` or `title` field labels each feature's first vertex.
- **Colours:** `stroke`, `stroke-width`, `dash` and `marker-color` fields come first. Without them, the layer's own symbol colour, width and dash are used (the option can turn this off). Visible marks and colour layers are matched to the link's vertices by position, so they still apply after layers are reordered or merged. A feature of the app's GeoJSON export reads back to the link it came from, and the points the export added along its sides are dropped.
- **A picture:** with a placed raster layer active (from a link, a world file, or georeferenced in QGIS), the link carries the picture and any selected features drawn over it. A link gives the picture's web address, not the picture, so QGIS asks for that address once. Any copy will do: a Commons file page, or any `https://` address. If the raster is in a projected system and large enough that spreading it evenly in latitude and longitude moves its middle by more than a metre, the message gives the distance.
- **Map imagery:** the lowest visible XYZ layer goes in as `basemap=` (Esri imagery and topographic maps by name). OpenStreetMap adds nothing, and an address holding a key or token never goes into a link.
- **Options…** sets the precision (about 10 m, 1.3 m (the default), 16 cm or 2 cm), display links (read-only) and private links (`#?`, so the place never reaches a server).

**Click for a point link** gives a link for a point you click on the map. **Open last link in browser** shows the last link opened or made, on geosonify.org.

## Private links

These are the app's three private forms, read and written the same way. All three are frozen formats, implemented in the bundled package's `geosonify.private` and checked against the app:

- **Encrypted** (`?enc=`): the whole link is encrypted with a passphrase (PBKDF2 and AES-256-GCM), including its labels, colours, picture and imagery. Without the passphrase it shows nothing. This is the strongest of the three.
- **Grid passphrase:** the grid is shuffled by the passphrase, so the link still opens without it, but somewhere else, and nothing can tell. With *Ask the recipient* on, the link carries `&pass`, so the app (and this plugin) asks for the passphrase first. The picture's and imagery's addresses stay readable.
- **Obfuscated** (`b64o=`, `b64od=`): a public jumble, so nearby places don't look alike. It needs no passphrase, and anyone can undo it.

**Opening:** the Open box has a passphrase field. It asks again for an encrypted or `&pass` link, and after a wrong passphrase for an encrypted one. **Making:** choose the privacy under *Options…*. The passphrase is asked for once and kept until QGIS closes. It is never saved, and never put in a link, so send it another way. The Processing algorithms and expression functions don't take passphrases, because Processing keeps its parameters in its history. They do read obfuscated links.

**Long links:** links of more than 8,000 characters go in `#?` form, as the app writes them, because servers refuse queries that long. Above 2,000 characters, the message warns that some apps cut links short.

## Processing (Toolbox → Geosonify)

- **Links to features:** a table or layer with a column of links (a CSV works) becomes points, lines and areas. Each feature keeps its row's fields. Turn on *Add points* to put points along geodesic and rhumb sides, so buffers and lengths follow them.
- **Features to links:** a layer becomes a copy with a `geosonify` link field, or one link holding every feature (the `LINK` output). You choose the precision, the side type, a label field, and whether the links are private.

## Expression functions (group Geosonify)

- `geosonify_link($geometry[, precision])`: a link for a geometry, read in the layer's coordinate system.
- `geosonify_geometry(link)`: the link's shapes as one geometry in EPSG:4326.
- `geosonify_display(geometry, sides)`: the geometry with its geodesic and rhumb sides followed, for geometry generators.

## Files

`core.py` (links ⇄ layers, no buttons), `compat.py` (QGIS 3 and 4 names), `picture.py` (pictures), `expressions.py`, `processing_provider.py`, `plugin.py` (the buttons, options and drop handler), `icons/`. The links are read and written by the bundled copy of the `geosonify` Python package (`vendor/geosonify`, the same files as `packages/python/geosonify/src/geosonify`).

Install from the repository: zip this folder (the zip must contain the `geosonify_links` folder itself, without `__pycache__` folders). Then, in QGIS, choose Plugins → Manage and Install Plugins… → Install from ZIP. Under Settings in that window, tick *Show also experimental plugins*.
