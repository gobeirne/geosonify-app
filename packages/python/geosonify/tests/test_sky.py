"""geosonify.sky against Astropy (skipped when Astropy is not installed)."""
import os, sys, unittest
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'src'))
try:
    import astropy.units as u
    from astropy.coordinates import SkyCoord
except ImportError:
    SkyCoord = None
import geosonify as G

MATARIKI = ('hphexd=01DA08C76E9C~d9AA1C745BB8B95D1A4F8B25B5402~dACFDD8560CD~d8F66EF94CC916E2214FEA8545E53BC70E'
            '&frame=icrs&epoch=J2000&lbl=0:Matariki')


@unittest.skipIf(SkyCoord is None, 'Astropy not installed')
class Sky(unittest.TestCase):
    def test_matariki_is_alcyone(self):
        from geosonify.sky import to_skycoord
        c = to_skycoord(MATARIKI)
        self.assertEqual(len(c), 9)
        alcyone = SkyCoord('03h47m29.08s +24d06m18.5s')          # Matariki is Alcyone (eta Tauri)
        self.assertLess(alcyone.separation(c[0]).arcsec, 1)

    def test_round_trip_within_a_cell(self):
        from geosonify.sky import encode_sky, to_skycoord, cell_size
        for ra, dec in [(10.6847, 41.2690), (83.8221, -5.3911), (266.4168, -29.0078), (359.99, 89.9), (0.01, -89.9)]:
            c = SkyCoord(ra * u.deg, dec * u.deg)
            back = to_skycoord(encode_sky(c, order=24))
            self.assertLess(c.separation(back).to(u.mas).value, cell_size(24).to(u.mas).value)

    def test_galactic(self):
        from geosonify.sky import encode_sky, to_skycoord
        q = encode_sky(SkyCoord(l=0 * u.deg, b=0 * u.deg, frame='galactic'), frame='galactic', order=20)
        self.assertIn('&frame=galactic', q)
        self.assertLess(to_skycoord(q).icrs.separation(SkyCoord(266.40499 * u.deg, -28.93617 * u.deg)).arcsec, 1)

    def test_earth_link_refused(self):
        from geosonify.sky import to_skycoord
        with self.assertRaises(ValueError):
            to_skycoord('b64=v-dzcFN-')


if __name__ == '__main__':
    unittest.main(verbosity=1)
