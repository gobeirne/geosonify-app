/*
  Makes tools/coastline-10m.bin for tools/ground-grid.html.
  Source: Natural Earth 1:10m land (public domain), as world-atlas 2 packs it.
    npm i world-atlas@2 topojson-client@3 && node tools/make-coastline.js
  Format: varints. Number of rings; for each, its number of points, then longitude
  and latitude in 1/2000 degree, zigzag, each point as the change from the last.
*/
const fs = require('fs'), path = require('path'), topo = require('topojson-client');
const d = JSON.parse(fs.readFileSync(require.resolve('world-atlas/land-10m.json'))), g = topo.feature(d, d.objects.land), rings = [], out = [];
(g.features || [g]).forEach(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).forEach(p => rings.push(...p)));
const put = v => { v = v < 0 ? -v * 2 - 1 : v * 2; while (v > 127) { out.push(v % 128 + 128); v = Math.floor(v / 128); } out.push(v); }, count = v => { while (v > 127) { out.push(v % 128 + 128); v = Math.floor(v / 128); } out.push(v); };
const Q = rings.map(r => { const o = []; r.forEach(p => { const q = [Math.round(p[0] * 2000), Math.round(p[1] * 2000)], l = o[o.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) o.push(q); }); if (o.length > 1 && o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1]) o.pop(); return o; }).filter(r => r.length > 2);
count(Q.length); Q.forEach(r => { count(r.length); let a = 0, b = 0; r.forEach(p => { put(p[0] - a); put(p[1] - b); [a, b] = p; }); });
fs.writeFileSync(path.join(__dirname, 'coastline-10m.bin'), Buffer.from(out));
console.log(Q.length + ' rings, ' + Q.reduce((a, r) => a + r.length, 0) + ' points, ' + out.length + ' bytes');
