#!/usr/bin/env node
/*
  sky-pictures-build.js v1.0 — the "Pictures here" list for the sky view

  Builds js/lib/geosonify-sky-pictures.json from the sky imagesets of the
  AAS WorldWide Telescope core catalogue (github.com/WorldWideTelescope/
  wwt-core-catalogs, MIT licence): the press pictures of Hubble, Webb, ESO,
  NOIRLab, Chandra, Spitzer and others, each with the position, size and
  rotation WWT uses to place it on the sky, its credit and its web page.

  Usage:
    git clone --depth 1 https://github.com/WorldWideTelescope/wwt-core-catalogs.git /tmp/wwt
    node tools/sky-pictures-build.js /tmp/wwt [js/lib/geosonify-sky-pictures.json]
    node tools/sky-pictures-build.js --selftest

  What goes in: every ImageSet with DataSetType "Sky" and Projection "Tan" (a
  "study": one picture on a tangent plane) in imagesets/sky__*.xml, one record
  per tile URL. All-sky surveys (Toast, HiPS) are left out: they are the
  backgrounds, not pictures.

  Record: [raDeg, decDeg, sizeDeg, rotationDeg, name, creditIndex, pageIndex,
           pageTail, thumbTail, year]
    sizeDeg      BaseDegreesPerTile: the width of the picture's tile pyramid,
                 which is the picture padded out to a square. So it is an upper
                 bound on the picture's longer side, and the footprint used is a
                 circle of that diameter around the centre: generous at the
                 corners, never too small.
    pageIndex    index into "pages" (a URL prefix); pageTail completes it.
    thumbTail    the thumbnail's path on data1.wwtassets.org, '' if none there
                 (always fetched over https by the app).
    year         the release year read from ESA, ESO and Webb picture IDs
                 (heic0506a → 2005, potm2308b → 2023, eso1235a → 2012), else 0.
                 It is only the ID's convention, said so where it is shown.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const VERSION = 'v1.0';

function unescapeXml(s) {
  return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
}

// Some catalogue text was escaped twice ("&amp;amp;"): undo a second layer only
// when one is left.
function unescapeTwice(s) {
  const once = unescapeXml(s);
  return /&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/i.test(once) ? unescapeXml(once) : once;
}

// Every <ImageSet ...> ... </ImageSet> block: attributes plus the three child texts.
function parseImageSets(xml) {
  const out = [];
  const re = /<ImageSet\b([^>]*)>([\s\S]*?)<\/ImageSet>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = {};
    const ar = /([A-Za-z_][\w.-]*)="([^"]*)"/g;
    let a;
    while ((a = ar.exec(m[1]))) attrs[a[1]] = unescapeTwice(a[2]);
    const child = tag => {
      const c = new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>').exec(m[2]);
      return c ? unescapeTwice(c[1]).trim() : '';
    };
    out.push({ attrs, credits: child('Credits'), creditsUrl: child('CreditsUrl'), thumb: child('ThumbnailUrl') });
  }
  return out;
}

// Release year from an ESA/ESO/Webb-style picture ID in the page URL.
function yearOf(pageUrl) {
  const m = /\/(?:images\/)?((?:heic|weic|opo|potm|potw|ann|sci|eso|noirlab|noao|esahubble|esawebb)[a-z]*?)(\d{2})(\d{2})[a-z0-9_-]*\/?$/i.exec(pageUrl || '');
  if (!m) return 0;
  const yy = +m[2];
  return yy >= 90 ? 1900 + yy : 2000 + yy;
}

// WWT's Credits often carry the picture's description after the credit, joined
// by "; " ("ESA/Hubble & NASA; A spectacular section of ..."). Keep the first
// part, and any later part short enough to be a credit (X-ray: ...; Optical: ...).
function creditOnly(text) {
  const parts = String(text || '').replace(/\s+/g, ' ').trim().split(/;\s*/);
  const keep = [parts[0]];
  for (let i = 1; i < parts.length; i++) {
    if (parts[i].split(' ').length > 8 || /[.?!]\s/.test(parts[i]) || /^(A|An|This|These|Here|In)\s/.test(parts[i])) break;
    keep.push(parts[i]);
  }
  return keep.join('; ').slice(0, 200);
}

function round(x, dp) { const f = Math.pow(10, dp); return Math.round(x * f) / f; }
function sig(x, n) { return x === 0 ? 0 : +x.toPrecision(n); }

function build(files, meta) {
  const credits = [], creditIdx = new Map();
  const pages = [], pageIdx = new Map();
  const seen = new Set();
  const rows = [];
  const stats = { imagesets: 0, kept: 0, notTan: 0, notSky: 0, dup: 0, badPos: 0, huge: 0 };
  for (const f of files) {
    for (const s of parseImageSets(f.xml)) {
      stats.imagesets++;
      const A = s.attrs;
      if ((A.DataSetType || '') !== 'Sky') { stats.notSky++; continue; }
      if ((A.Projection || '') !== 'Tan') { stats.notTan++; continue; }
      const key = A.Url || (A.Name + '|' + s.creditsUrl);
      if (seen.has(key)) { stats.dup++; continue; }
      seen.add(key);
      const ra = +A.CenterX, dec = +A.CenterY, size = +A.BaseDegreesPerTile, rot = +A.Rotation || 0;
      if (!isFinite(ra) || !isFinite(dec) || !(size > 0) || Math.abs(dec) > 90) { stats.badPos++; continue; }
      if (size > 30) { stats.huge++; continue; }
      const credit = creditOnly(s.credits);
      if (!creditIdx.has(credit)) { creditIdx.set(credit, credits.length); credits.push(credit); }
      // Page: split after the host and first path segment, so the prefix is shared.
      let page = (s.creditsUrl || '').replace(/^http:\/\/(esahubble\.org|esawebb\.org|www\.eso\.org|noirlab\.edu|chandra\.harvard\.edu|hubblesite\.org|www\.spitzer\.caltech\.edu)/, 'https://$1');
      const pm = /^(https?:\/\/[^/]+\/(?:[^/]+\/)?)(.*)$/.exec(page);
      const prefix = pm ? pm[1] : '', tail = pm ? pm[2] : page;
      if (!pageIdx.has(prefix)) { pageIdx.set(prefix, pages.length); pages.push(prefix); }
      const tm = /^https?:\/\/data1\.wwtassets\.org\/(.+)$/.exec(s.thumb || '');
      rows.push([round(((ra % 360) + 360) % 360, 5), round(dec, 5), sig(size, 3), round(rot, 1),
                 (A.Name || '').replace(/\s+/g, ' ').trim(), creditIdx.get(credit), pageIdx.get(prefix), tail,
                 tm ? tm[1] : '', yearOf(page)]);
      stats.kept++;
    }
  }
  rows.sort((a, b) => a[1] - b[1] || a[0] - b[0]);      // by declination: easy to scan
  return {
    catalogue: {
      version: 1,
      built: meta.built,
      source: meta.source,
      licence: 'Metadata from the AAS WorldWide Telescope core catalogue (MIT licence). The pictures belong to the credited observatories.',
      note: 'Built by tools/sky-pictures-build.js ' + VERSION + '. Record: [ra, dec, sizeDeg (tile-pyramid width, an upper bound), rotationDeg, name, creditIndex, pageIndex, pageTail, thumbTail on data1.wwtassets.org, year from the picture ID or 0].',
      credits, pages, p: rows
    },
    stats
  };
}

function selftest() {
  let fails = 0;
  const check = (name, ok, info) => { console.log((ok ? 'ok    ' : 'FAIL  ') + name + (ok || info === undefined ? '' : ' — ' + info)); if (!ok) fails++; };
  const xml = `<Folder>
  <ImageSet BandPass="Visible" BaseDegreesPerTile="0.0059100739518464" CenterX="83.8654727234" CenterY="-69.2690540602"
    DataSetType="Sky" Name="SN 1987A fades &amp; more" Projection="Tan" Rotation="-2.48" Url="http://data1.wwtassets.org/feeds/eso/03_sn/L{1}X{2}Y{3}.png">
    <Credits>ESO/M.McCaughrean &amp;amp; M.Andersen</Credits>
    <CreditsUrl>https://www.eso.org/public/images/eso1235a/</CreditsUrl>
    <ThumbnailUrl>http://data1.wwtassets.org/feeds/eso/03_sn/thumb.jpg</ThumbnailUrl>
  </ImageSet>
  <ImageSet BaseDegreesPerTile="180" CenterX="0" CenterY="0" DataSetType="Sky" Name="DSS" Projection="Toast" Url="x">
    <Credits>DSS</Credits></ImageSet>
  <ImageSet BaseDegreesPerTile="0.1" CenterX="10" CenterY="5" DataSetType="Sky" Name="Dup" Projection="Tan" Url="http://data1.wwtassets.org/feeds/eso/03_sn/L{1}X{2}Y{3}.png">
    <Credits>ESO</Credits></ImageSet>
  <ImageSet BaseDegreesPerTile="0.18" CenterX="202.4674" CenterY="47.2001" DataSetType="Sky" Name="M51 (NIRCam image)" Projection="Tan" Rotation="-49.22" Url="u2">
    <Credits>ESA/Webb</Credits><CreditsUrl>https://esawebb.org/images/potm2308b/</CreditsUrl>
    <ThumbnailUrl>http://www.worldwidetelescope.org/wwtweb/thumbnail.aspx?name=x</ThumbnailUrl></ImageSet>
</Folder>`;
  const r = build([{ name: 't', xml }], { built: '2026-12-05', source: 'test' });
  const P = r.catalogue.p;
  check('two pictures kept (Toast and duplicate left out)', P.length === 2, P.length);
  check('stats', r.stats.notTan === 1 && r.stats.dup === 1, JSON.stringify(r.stats));
  const sn = P.find(x => /SN 1987A/.test(x[4]));
  check('name unescaped', sn && sn[4] === 'SN 1987A fades & more', sn && sn[4]);
  check('position', sn && sn[0] === 83.86547 && sn[1] === -69.26905, sn && sn.slice(0, 2).join());
  check('credit escaped twice is read once', sn && r.catalogue.credits[sn[5]] === 'ESO/M.McCaughrean & M.Andersen', sn && r.catalogue.credits[sn[5]]);
  check('size and rotation', sn && sn[2] === 0.00591 && sn[3] === -2.5, sn && sn.slice(2, 4).join());
  check('page split', sn && r.catalogue.pages[sn[6]] + sn[7] === 'https://www.eso.org/public/images/eso1235a/', sn && (r.catalogue.pages[sn[6]] + sn[7]));
  check('thumb tail on data1', sn && sn[8] === 'feeds/eso/03_sn/thumb.jpg', sn && sn[8]);
  check('year from eso1235a', sn && sn[9] === 2012, sn && sn[9]);
  const m51 = P.find(x => /M51/.test(x[4]));
  check('year from potm2308b', m51 && m51[9] === 2023, m51 && m51[9]);
  check('thumb elsewhere dropped', m51 && m51[8] === '', m51 && m51[8]);
  check('credit: description dropped', creditOnly('ESA/Hubble & NASA; A spectacular section of the well-known Eagle Nebula has been targeted') === 'ESA/Hubble & NASA');
  check('credit: band credits kept', creditOnly('X-ray: NASA/CXC/SAO; Optical: NASA/STScI; This composite shows the galaxy. It is big.') === 'X-ray: NASA/CXC/SAO; Optical: NASA/STScI');
  check('year: heic0506a', yearOf('https://esahubble.org/images/heic0506a/') === 2005);
  check('year: opo9617a', yearOf('https://esahubble.org/images/opo9617a/') === 1996);
  check('year: weic2216b', yearOf('https://esawebb.org/images/weic2216b/') === 2022);
  check('year: noirlab2301a', yearOf('https://noirlab.edu/public/images/noirlab2301a/') === 2023);
  check('year: potw1234a', yearOf('https://www.eso.org/public/images/potw1234a/') === 2012);
  check('year: none for hubblesite', yearOf('http://hubblesite.org/contents/news-releases/1995/news-1995-44.html') === 0);
  console.log(fails ? fails + ' failed' : 'all passed');
  return fails === 0;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--selftest') process.exit(selftest() ? 0 : 1);
  const root = args[0];
  if (!root) { console.error('usage: node tools/sky-pictures-build.js <wwt-core-catalogs dir> [out.json] | --selftest'); process.exit(2); }
  const out = args[1] || path.join(__dirname, '..', 'js', 'lib', 'geosonify-sky-pictures.json');
  const dir = path.join(root, 'imagesets');
  const files = fs.readdirSync(dir).filter(n => /^sky__.*\.xml$/.test(n)).sort()
    .map(n => ({ name: n, xml: fs.readFileSync(path.join(dir, n), 'utf8') }));
  let sha = '';
  try { sha = require('child_process').execSync('git -C ' + JSON.stringify(root) + ' log -1 --format=%h,%cs', { encoding: 'utf8' }).trim(); } catch (e) {}
  const r = build(files, {
    built: new Date().toISOString().slice(0, 10),
    source: 'github.com/WorldWideTelescope/wwt-core-catalogs' + (sha ? ' @ ' + sha.replace(',', ' (') + ')' : '') + ', imagesets/sky__*.xml'
  });
  fs.writeFileSync(out, JSON.stringify(r.catalogue));
  console.log(JSON.stringify(r.stats), 'credits', r.catalogue.credits.length, 'pages', r.catalogue.pages.length,
              'bytes', fs.statSync(out).size, '->', out);
}

module.exports = { VERSION, parseImageSets, build, yearOf, creditOnly };
