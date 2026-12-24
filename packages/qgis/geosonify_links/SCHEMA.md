# Geosonify GIS schema, version 1

How the Geosonify Links plugin turns a link into ordinary GIS layers, and how it turns those layers back into a link. The aim: the layers look and behave like any other GIS data in QGIS, ArcGIS Pro or anything that reads a GeoPackage. Saved and reopened, they still give back the link they came from. Every feature carries `gs_ver = 1`.

This describes what is implemented since plugin 0.4.0 (`gis.py`), with grid cells added in 0.5.0 and corridors and ellipses in 0.6.0. The link format itself is the Geosonify core profile and is not changed by any of this.

## Layers

Opening a link gives one group with up to six vector layers, all in EPSG:4326. A layer is only made if the link has something for it.

| Layer | Geometry | One feature per | Fields |
|---|---|---|---|
| **areas** | Polygon | area, holes included | geometry fields, `stroke`, `stroke_w`, `dash` |
| **lines** | LineString | *section*: a stretch of a path drawn in one style | geometry fields, `stroke`, `stroke_w`, `dash` |
| **points** | Point | single-point group | geometry fields, `label`, `marker`, `marker_sz` |
| **marks** | Point | labelled or coloured vertex of a line or area | `gs_id`, `gs_index`, `label`, `marker`, `marker_sz`, `dash`, `gs_ver` |
| **edges** | LineString | run of an area's outline in one style, when the outline is not all one style | `gs_id`, `gs_from`, `gs_to`, `stroke`, `stroke_w`, `dash`, `gs_sides`, `gs_ver` |
| **within** | MultiPolygon | link with `within=`: every place within the distance of its shape | `gs_id`, `gs_within` (the distance as written in the link), `within_m` (metres), `gs_ver` |

So an area stays one polygon, whatever colours its outline has: its area, holes and topology are never split. A path whose sides have different colours becomes several line features, one per colour run, and no line is drawn twice. Each layer's `geosonify/role` custom property names its role, but the schema does not depend on it. The roles are read from the fields (below), so a layer saved to a GeoPackage and reopened without the plugin's memory still works.

### Geometry fields (areas, lines, points)

| Field | Type | Meaning |
|---|---|---|
| `gs_id` | text | the link's identity: the first 12 hex digits of the SHA-1 of its query. All the features of one link share it. |
| `gs_part` | integer | the group the feature came from (its position in the link). |
| `gs_seq` | integer | the section's position within its line, from 0. Always 0 for areas and points. |
| `gs_first` | integer | the link vertex index of the feature's first vertex. |
| `gs_sides` | text | how each side runs between the link's vertices: `G` geodesic, `R` rhumb, `L` straight in latitude and longitude. An area's rings are separated by `\|`. Empty for points. |
| `gs_shape` | text | for a circle, rectangle, graticule, ellipse or whole grid cell, its own parameter (e.g. `b64c=…`, `b64=…&ell=1.2km_400_35`, `rhealpix=S36610&cell`), so an unchanged one is shared again in that form. Otherwise empty. |
| `gs_link` | text | the link's query, on the **first feature of the link only**. It is the reference for telling whether features have changed. |
| `gs_ver` | integer | schema version, 1. |

### Corridors

The **within** layer is worked out from the link when it opens: geodesic distances on WGS84, right to a few tenths of a metre, or a few parts in 10,000 of the distance if that is more. When a shape is copied while its **within** layer is visible, `gs_within` goes back in the link. The polygon itself is not read back, so editing it changes nothing in the shape's link.

### Grid cells

A link with `&cell` opens as one feature in **areas**: the cell's outline, with `gs_shape` holding the cell's own query. A label goes in **marks** at the cell's centre (`gs_index` 0).

The Processing tools *Cover with grid cells* and *Codes to grid cells* write their own MultiPolygon layer, not one of those above. Cells that cross 180° are cut there, into two parts. Its fields: `gs_code` (text), `gs_grid` (`HEALPix`, `rHEALPix` or `Base64`), `gs_level` (integer), `gs_width` (real, metres: the side of the square with the cell's area), `gs_ipix` (64-bit integer, the HEALPix NESTED pixel number, to order 29) and `geosonify` (the link). One such feature, unchanged, copies as its cell link. Several copy as areas.

### Style fields

| Field | Type | Meaning |
|---|---|---|
| `stroke` | text | colour as `#rrggbb`, or empty for the app's default (purple). |
| `stroke_w` | real | width in screen pixels, as in the app (`w` in `sty=`). |
| `dash` | boolean | dashed. |
| `label` | text | the vertex's label (`lbl=`). |
| `marker`, `marker_sz` | text, real | the point's colour and size (`sty=p…`). |
| `gs_index` (marks) | integer | the link vertex index the mark belongs to. |
| `gs_from`, `gs_to` (edges) | integer | the first and last side index of the run (side *i* runs from vertex *i* to *i*+1). |

All names are lower case, 10 characters or fewer, with no hyphens, so they survive a Shapefile and ArcGIS without being renamed. Readable aliases (e.g. *Side types (G geodesic, R rhumb, L straight)*) are set as field aliases.

## Geometry: GIS-ready or editable

**GIS-ready** (the default). Points are added along geodesic and rhumb sides until no straight segment between them strays more than the tolerance (default 0.5 m, set in *Options…*) from the true side. The tolerance is sampled, not proved: each segment is checked at a quarter, half and three quarters of the way along, so a side that bends both ways is caught too. The geometry is then right in any software and for any analysis: lengths, areas, buffers, overlays, reprojection. The link's own vertices are always kept exactly; points are only ever added between them. A side that is already within the tolerance as a straight segment gets nothing added, so short sides stay as they are. A side that is straight in latitude and longitude (`L`) needs nothing added in EPSG:4326.

**Editable**. Features hold only the link's own vertices. A layer draws its sides through the `geosonify_display()` expression function (a geometry generator) only where some side strays from its chord by more than the tolerance. This is for editing the shape vertex by vertex in QGIS, and it needs the plugin installed to draw correctly.

Shapes that cross 180° are unwrapped (longitudes run continuously past 180), and a ring round a pole runs from its first longitude to that longitude plus 360°.

## Making a link from features

Any selection, from any layers, in any coordinate system, can be copied as one link. For each feature:

1. **Restored if unchanged.** A feature with `gs_id` is looked up in the link held in `gs_link` (searching the layers with a selection and the visible layers). If every one of the link's own vertices between `gs_first` and the end of the feature is still in the geometry, within 1 cm, and every vertex added between them is still within the tolerance of its side, the feature gives back exactly the link's own vertices, side types and (for a shape) form.
2. **Kept as it stands if changed.** A feature that fails that test gives back its geometry as it now is: every vertex, with straight sides (`L`) in EPSG:4326. Nothing is guessed about which vertices were "original".
3. **Other layers.** Features without `gs_id` are read in their own coordinate system. In a geographic layer, the sides are straight in latitude and longitude, as QGIS draws them; a side 180° wide or more gets points between, because a link's sides go the short way round. In a projected layer, the sides are geodesic, and points are added before reprojecting wherever the projected straight line would otherwise stray from the geodesic by more than the tolerance. The message says when that happened. *Options…* can make every side one type instead.

**Joining sections.** Consecutive sections of one line (same `gs_id` and `gs_part`, `gs_seq` one apart, ends meeting within 1 mm or at the same link vertex) join back into one path. Sections that aren't consecutive in the selection stay separate paths: the plugin never invents a side between them.

**Labels and colours.** Marks and edges belonging to the selected links are found by `gs_id` in the visible layers (a hidden marks layer is left out, as it is from the map) and applied by `gs_index` / `gs_from`–`gs_to` through the map from the link's old vertex indices to the new link's. Where that map has no entry (the feature was changed), the nearest new vertex within 1 cm is used instead. So selecting a path brings its labels, even if the marks layer isn't selected.

**Styling** (*Options…*, *Colours, widths and dashes*):

- **map** (the default): what you see is what you share. Each feature's colour, width and dash are read from its layer's renderer as QGIS would draw it, including categorised, graduated and rule-based styles and data-defined properties. A width or colour equal to the app's default is left out of the link.
- **fields**: only the `stroke`, `stroke_w`, `dash`, `marker` and `label` fields (and the app's own GeoJSON names).
- **none**: geometry and labels only.

Features from the app's GeoJSON export always use their fields, because QGIS opens them with random colours.

**Precision report.** After copying, the message gives the number of vertices and the largest distance any vertex moved when written at the chosen precision. It also notes vertices that merged into one and areas that became invalid at that precision.

## Formats

- **GeoPackage** is the full-fidelity format. Save each layer to one GeoPackage, and save its style in the GeoPackage too (*Save style → In database*), so the layers look the same when reopened and *map* styling gives back the same colours. Reopened layers give back the same link.
- **Shapefile** works with two limits: text fields hold at most 254 bytes, so a long `gs_link` is cut short and the features read as changed (geometry kept as it stands); and each layer is a separate file set.
- **GeoJSON, KML** and the like keep geometry and fields, but not styles.

A layer with none of these fields is an ordinary layer, and is read as one.
