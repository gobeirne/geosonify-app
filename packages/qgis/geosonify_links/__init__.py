def classFactory(iface):  # noqa: N802  (QGIS calls this name)
    from .plugin import GeosonifyLinks
    return GeosonifyLinks(iface)
