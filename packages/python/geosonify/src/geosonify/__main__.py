"""Command line: python -m geosonify decode|encode|from-geojson ...

  python -m geosonify decode 'https://geosonify.org/?b64=v-dzcFN-'      GeoJSON out
  python -m geosonify decode --densify 500 LINK                       with geodesic sides followed
  python -m geosonify encode -43.5225 172.5811                        a point link
  python -m geosonify encode -43.5225 172.5811 --grid hphex --order 24
  python -m geosonify encode -43.5225 172.5811 --grid rhealpix --resolution 14
  python -m geosonify from-geojson shape.geojson                      a link for a GeoJSON file ('-' reads stdin)
"""
import argparse, json, sys

from . import encode_point, link, to_geojson, from_geojson, DEFAULT_LEVELS


def main(argv=None):
    ap = argparse.ArgumentParser(prog='python -m geosonify', description='Read and write Geosonify links.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    d = sub.add_parser('decode', help='a link to GeoJSON')
    d.add_argument('link'); d.add_argument('--densify', type=float, metavar='METRES')
    e = sub.add_parser('encode', help='a point to a link')
    e.add_argument('lat', type=float); e.add_argument('lon', type=float)
    e.add_argument('--grid', default='b64', choices=['b64', 'hphex', 'hp64', 'rhealpix'])
    e.add_argument('--levels', type=int, default=DEFAULT_LEVELS); e.add_argument('--order', '--resolution', type=int, default=None)
    e.add_argument('--label'); e.add_argument('--private', action='store_true', help="write the '#?' form")
    g = sub.add_parser('from-geojson', help='a GeoJSON file to a link')
    g.add_argument('file'); g.add_argument('--grid', default='b64', choices=['b64', 'hphex', 'hp64', 'rhealpix'])
    g.add_argument('--levels', type=int, default=DEFAULT_LEVELS); g.add_argument('--order', '--resolution', type=int, default=None)
    g.add_argument('--geodesic', action='store_true', help='geodesic sides instead of linear (lin=*)')
    g.add_argument('--private', action='store_true')
    a = ap.parse_args(argv)
    try:
        if a.cmd == 'decode':
            print(json.dumps(to_geojson(a.link, a.densify), ensure_ascii=False, indent=1))
        elif a.cmd == 'encode':
            ann = {'labels': {0: a.label}} if a.label else {}
            print(link(encode_point(a.lat, a.lon, a.levels, a.grid, a.order, **ann), private=a.private or None))
        else:
            src = sys.stdin if a.file == '-' else open(a.file, encoding='utf-8')
            with src:
                obj = json.load(src)
            print(link(from_geojson(obj, a.levels, a.grid, a.order, linear=not a.geodesic), private=a.private or None))
    except ValueError as err:
        print('geosonify: ' + str(err), file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
