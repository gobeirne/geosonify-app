# Geosonify Links (QGIS plugin)

Opens Geosonify links as layers, and makes Geosonify links from features. For QGIS 3.22 or later; nothing is sent anywhere.

- **Open a Geosonify link…**: paste a link (or just its query). Its points, lines and areas (with holes) become memory layers in EPSG:4326, with geodesic and rhumb sides drawn as they really run (points every 2 km along them), and a labels layer for any `lbl=` labels. Each feature keeps its sides (`G` geodesic, `R` rhumb, `L` linear) and the link in its attributes. Sky links are refused: their coordinates are on the sky.
- **Copy link for selection**: the selected features of the active layer, in any coordinate system, become one link on the clipboard. A field called `label`, `name` or `title` labels each feature's first vertex. From a layer in latitude and longitude the edges are written straight in latitude and longitude (`lin=*`), as QGIS draws them; from a projected layer they are written as geodesics.
- **Click for a point link**: click the map; a link for that point goes on the clipboard.
- **Open last link in browser**: the last link opened or made, on geosonify.org.

The links are made by the bundled copy of the `geosonify` Python package (`vendor/geosonify`, the same files as `packages/python/geosonify/src/geosonify`).

Install from the repository: zip this folder (the zip must contain the `geosonify_links` folder itself), then in QGIS choose Plugins → Manage and Install Plugins… → Install from ZIP.
