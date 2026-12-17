"""The encoders: everything they write decodes back, and re-encoding links the
app wrote reproduces them byte for byte."""
import json, math, os, random, sys, unittest
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'src'))
import geosonify as G
from geosonify import healpix as H

# Links written by the app (spec vectors and FAQ examples), re-encoded from their own vertices.
APP_LINKS = [
    'b64d=v-dzcFN-~4=dA8rdpn8lcKRl3Ot',
    'b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf',
    'b64dr=MqSvSsWo~d6Th4BPvTxc2LJSvSsWo',
    'b64d=THlmfTNW~8=UBatitSFMxjk5yhnMozrKjNwL3xTtCbITHlmfTNW&lin=*',
    'b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf&lin=0',
    'b64d=hJqH1oPR~rAycUM~fxfgW~rQo9JP~euENM',
    'hphexd=01DA08C76E9C~d9AA1C745BB8B95D1A4F8B25B5402~dACFDD8560CD~d8F66EF94CC916E2214FEA8545E53BC70E&frame=icrs&epoch=J2000',
]


def reencode(q):
    d = G.decode_link(q)
    core = q.split('&')[0]; name, value = core.split('=', 1)
    grid = 'b64' if name.startswith('b64') else name.rstrip('dr')
    first = value.split('~')[0]
    levels = len(first); order = (len(first) - 1) * (2 if grid == 'hphex' else 3)
    g = d['groups'][0]; m = ''.join(g['modes'][:-1])
    return G.encode_path([tuple(p) for p in g['pts']], None if set(m) == {'G'} else m, levels=levels, grid=grid,
                         order=order, frame=d.get('frame'), epoch=d.get('epoch'))


class Encode(unittest.TestCase):
    def test_app_links_reproduced(self):
        for q in APP_LINKS:
            with self.subTest(link=q):
                self.assertEqual(reencode(q), q)

    def test_points_round_trip_within_half_a_cell(self):
        random.seed(3)
        for _ in range(500):
            la, lo, n = random.uniform(-90, 90), random.uniform(-180, 180), random.randint(1, 12)
            p = G.decode_link(G.encode_point(la, lo, levels=n))['point']
            self.assertLessEqual(abs(p[0] - la), 180 / 8 ** n / 2 + 1e-12)
            self.assertLessEqual(abs(p[1] - lo), 360 / 8 ** n / 2 + 1e-12)

    def test_paths_decode_to_their_codes(self):
        random.seed(4)
        for _ in range(300):
            la, lo, sc = random.uniform(-80, 80), random.uniform(-170, 170), random.choice([1e-4, 1e-2, 1, 5])
            pts = [(la, lo)]
            for _ in range(random.randint(1, 25)):
                pts.append((max(-89, min(89, pts[-1][0] + random.gauss(0, sc))), max(-179, min(179, pts[-1][1] + random.gauss(0, sc)))))
            modes = random.choice([None, 'R', 'L', ''.join(random.choice('GRL') for _ in pts[1:])])
            try:
                q = G.encode_path(pts, modes)
            except ValueError as e:                # a rhumb first side the format cannot hold (see encode._mixed)
                self.assertIn('cannot be written exactly', str(e)); continue
            g = G.decode_link(q)['groups'][0]
            want = [G.decode_code(G.encode_code(a, b)) for a, b in pts]
            self.assertEqual(g['pts'], want)
            if modes:
                m = modes * (len(pts) - 1) if len(modes) == 1 else modes
                self.assertEqual(''.join(g['modes'][:-1]), m)

    def test_polygon_with_hole_and_annotations(self):
        outer = [(-43.5, 172.6), (-43.5, 172.7), (-43.6, 172.7), (-43.6, 172.6)]
        hole = [(-43.52, 172.62), (-43.58, 172.62), (-43.58, 172.68), (-43.52, 172.68)]
        q = G.encode_polygon([outer, hole], labels={0: 'NW corner', 5: 'Pond & reeds'},
                             styles=[{'on': 'sides', 'from': 0, 'to': 3, 'colour': 'y', 'width': 3}])
        d = G.decode_link(q)
        self.assertEqual([g['hole'] for g in d['groups']], [False, True])
        a = G.parse_annotations(q)
        self.assertEqual(a['labels'], {'0': 'NW corner', '5': 'Pond & reeds'})
        self.assertEqual(a['styles'][0]['colour'], 'facc15')

    def test_shapes(self):
        self.assertEqual(G.encode_circle(-43.5225, 172.5811, 500), 'b64=v-dzcFN-~.0DW')
        self.assertEqual(G.decode_link(G.encode_rectangle(0, 0, 30, 2000, 200))['shape'],
                         {'type': 'rect', 'thetaDeg': 30, 'L': 2000, 'S': 200})
        self.assertEqual(G.decode_link(G.encode_graticule(0, 0, 7, lat_span_deg=4))['shape'],
                         {'type': 'graticule', 'lonSpanDeg': 7, 'latSpanDeg': 4})

    def test_frames_and_private_links(self):
        q = G.encode_point(24.1, 56.9, grid='hphex', order=20, frame='icrs', epoch='J2000')
        self.assertEqual(G.decode_link(q)['frame'], 'icrs')
        self.assertTrue(G.link(q, private=True).startswith('https://geosonify.org/#?hphex='))
        with self.assertRaises(ValueError):
            G.encode_point(0, 0, frame='moon')

    def test_healpix_deep_orders_are_computed(self):
        # The two deep vectors in the spec were made by the app's exact path.
        self.assertEqual('hp64=' + H.code('-43.52250516414642', '172.58110642433167', 100, 'hp64'),
                         'hp64=9ViUoM136AhjHPpSZvvyzlwWvvRQ4FgjFdg@100')
        f1, d1 = H.cell(-43.5225, 172.5811, 999)
        f2, d2 = H.cell(-43.5225, 172.5811, 26)
        self.assertEqual((f1, d1[:26]), (f2, d2))
        self.assertNotEqual(d1[-40:], [0] * 40)

    def test_geojson_round_trip(self):
        q = 'b64d=v-dr27bv~egtwv~RLWjLn~V-AVgf'
        fc = G.to_geojson(q)
        self.assertEqual(fc['features'][0]['geometry']['type'], 'LineString')
        self.assertEqual(G.from_geojson(fc, linear=False), 'b64d=v-dr27bv~egtwv~LWjLn~V-AVgf')
        poly = {'type': 'Polygon', 'coordinates': [[[172.6, -43.5], [172.7, -43.5], [172.7, -43.6], [172.6, -43.5]]]}
        self.assertTrue(G.from_geojson(poly).endswith('&lin=*'))


if __name__ == '__main__':
    unittest.main(verbosity=1)
