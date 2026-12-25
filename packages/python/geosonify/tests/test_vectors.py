"""Every core-profile vector decodes exactly as the reference decoder says."""
import json, math, os, sys, unittest
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'src'))
import geosonify as G

VECTORS = os.path.join(HERE, '..', 'src', 'geosonify', 'vectors.json')


def same(a, b, path='$'):
    if isinstance(a, float) or isinstance(b, float):
        if not (isinstance(a, (int, float)) and isinstance(b, (int, float)) and math.isclose(a, b, rel_tol=0, abs_tol=1e-12)):
            raise AssertionError('%s: %r != %r' % (path, a, b))
        return
    if isinstance(a, dict) and isinstance(b, dict):
        if sorted(a) != sorted(b):
            raise AssertionError('%s keys: %s != %s' % (path, sorted(a), sorted(b)))
        for k in a:
            same(a[k], b[k], path + '.' + str(k))
        return
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            raise AssertionError('%s length: %d != %d' % (path, len(a), len(b)))
        for i, (x, y) in enumerate(zip(a, b)):
            same(x, y, '%s[%d]' % (path, i))
        return
    if a != b:
        raise AssertionError('%s: %r != %r' % (path, a, b))


class Vectors(unittest.TestCase):
    def test_all(self):
        with open(VECTORS, encoding='utf-8') as f:
            data = json.load(f)
        self.assertGreaterEqual(len(data['vectors']), 48)
        for v in data['vectors']:
            with self.subTest(link=v['link']):
                same(G.decode_link(v['link']), v['decoded'])
                same(G.parse_annotations(v['link']), v['annotations'])

    def test_refuses_outside_core(self):
        for q in ['b64o=v-dzcFN-', 'hphexj=9562528335F', 'enc=abc',
                  # section 7 (v1.4, B23): characters outside the alphabet
                  'hp64=9ViUm2XE@A0', 'hphex=95625281C9B@A0', 'hphex=95625281C9B@1000',
                  'hp64=9ViUm2XE@1000', 'hphex=9562528335G@20', 'hp64=9ViUm2X!@18',
                  'hphex=95625281C9B@', 'hp64=9ViUm2XE@-5', 'hphex=9562528335F@٢٠',
                  # sections 1 and 1.2 (v1.5): no core parameter; an unknown frame or epoch
                  'zoom=15&fen=8/8/8/8/8/8/8/8', 'b64=v-dzcFN-&frame=moon', 'b64=v-dzcFN-&frame=icrs&epoch=J20']:
            with self.assertRaises(ValueError):
                G.decode_link(q)


if __name__ == '__main__':
    unittest.main(verbosity=1)
