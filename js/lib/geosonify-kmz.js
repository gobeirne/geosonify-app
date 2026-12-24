/*
  geosonify-kmz.js — KMZ in and out (v1.0, 24 Dec 2026).

  A KMZ is a zip holding a KML (doc.kml by convention) and the files it uses.
  The app's KML export already writes the shape, its labels and styles, and
  a picture on the map as a GroundOverlay. A KMZ adds what a KML cannot: the
  picture itself, inside the file, so the overlay still shows when its web
  address has gone, and the file can be handed on as one deliverable.

  Out: write(kmlText, files) zips the KML as doc.kml with the files beside it
  (files/<name>); bundlePicture(kmlText) fetches the shown picture's bytes
  (a Commons picture as the 2,560-pixel copy the map shows, through the
  Commons API, which allows it; any other https picture if its site allows
  it; a picture that came from a KMZ from this device) and points the
  overlay's <href> at the bundled copy. If the bytes can't be had, the KMZ
  keeps the web address and says so.

  In: read(bytes) unzips, picks the KML as Google Earth does (doc.kml at the
  top, else the first .kml in the archive) and resolves the files it names,
  relative to that KML, to blob: addresses this page can show.

  The zip code is fflate 0.8.2 (MIT, about 12 KB compressed), loaded from
  jsDelivr with its integrity hash the first time a KMZ is read or written.

  API (window.GeosonifyKMZ):
    isZip(bytes)              true if the bytes start like a zip
    load()                    Promise of the fflate library
    read(bytes)               Promise of { kml, kmlPath, entries, urlFor(href), mimeFor(path) }
    write(kmlText, files)     Promise of a Blob (files: { 'files/x.jpg': Uint8Array })
    bundlePicture(kmlText)    Promise of { kml, files, bundled, note }
*/
(function (global) {
  'use strict';

  var VERSION = 'v1.0';
  var FFLATE_URL = 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js';
  var FFLATE_SRI = 'sha384-DT0Ls0mO7JmjTnT+oBuMhEJzYJO1zUqzuuMXNdnOmOQRIpN2BgSjvBV/j50NngIT';
  var COMMONS_WIDTH = 2560;

  var _loading = null;
  function load() {
    if (global.fflate && global.fflate.unzipSync) return Promise.resolve(global.fflate);
    if (_loading) return _loading;
    _loading = new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = FFLATE_URL; s.integrity = FFLATE_SRI; s.crossOrigin = 'anonymous'; s.async = true;
      s.onload = function () { global.fflate ? ok(global.fflate) : fail(new Error('The zip library did not load')); };
      s.onerror = function () { _loading = null; fail(new Error('The zip library could not be loaded (are you offline?)')); };
      document.head.appendChild(s);
    });
    return _loading;
  }

  function isZip(bytes) {
    var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    return u.length > 4 && u[0] === 0x50 && u[1] === 0x4b && u[2] === 0x03 && u[3] === 0x04;
  }

  var MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
               bmp: 'image/bmp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff' };
  function mimeFor(path) {
    var m = /\.([a-z0-9]+)$/i.exec(String(path || ''));
    return (m && MIME[m[1].toLowerCase()]) || 'application/octet-stream';
  }
  function extFor(mime) {
    for (var k in MIME) if (MIME[k] === mime) return k === 'jpeg' ? 'jpg' : k;
    return null;
  }

  // Resolve an href against the KML's folder inside the archive: "files/a.jpg",
  // "./a.jpg", "../x/a.jpg" (as far as the archive's top), percent-escapes.
  function joinPath(base, href) {
    var h = String(href || '').trim().replace(/\\/g, '/');
    try { h = decodeURIComponent(h); } catch (e) { /* keep as written */ }
    if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.charAt(0) === '/') return null;    // a URL or absolute path
    var parts = base ? base.split('/') : [];
    h.split('/').forEach(function (p) {
      if (p === '' || p === '.') return;
      if (p === '..') parts.pop(); else parts.push(p);
    });
    return parts.join('/');
  }

  function read(bytes) {
    return load().then(function (F) {
      var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      var entries = F.unzipSync(u);
      var names = Object.keys(entries).filter(function (n) { return !/\/$/.test(n); });
      var kmlPath = names.filter(function (n) { return n.toLowerCase() === 'doc.kml'; })[0] ||
                    names.filter(function (n) { return /\.kml$/i.test(n); })[0];
      if (!kmlPath) throw new Error('No KML inside this KMZ');
      var kml = F.strFromU8(entries[kmlPath]);
      var dir = kmlPath.indexOf('/') >= 0 ? kmlPath.slice(0, kmlPath.lastIndexOf('/')) : '';
      var urls = {};
      // A file the KML names, as a blob: address, or null if it isn't inside.
      function urlFor(href) {
        var p = joinPath(dir, href);
        if (p === null) return null;
        var key = names.filter(function (n) { return n === p || n.toLowerCase() === p.toLowerCase(); })[0];
        if (!key) return null;
        if (!urls[key]) urls[key] = URL.createObjectURL(new Blob([entries[key]], { type: mimeFor(key) }));
        return { url: urls[key], path: key, name: key.split('/').pop() };
      }
      return { kml: kml, kmlPath: kmlPath, entries: entries, urlFor: urlFor, mimeFor: mimeFor };
    });
  }

  function write(kmlText, files) {
    return load().then(function (F) {
      var z = { 'doc.kml': [F.strToU8(kmlText), { level: 6 }] };
      Object.keys(files || {}).forEach(function (p) { z[p] = [files[p], { level: 0 }]; });   // pictures are already compressed
      return new Blob([F.zipSync(z)], { type: 'application/vnd.google-earth.kmz' });
    });
  }

  // The bytes of the picture on the map: { bytes, mime } or a rejection.
  function pictureBytes() {
    var P = global.GeosonifyPicture;
    if (!P || !P.get()) return Promise.reject(new Error('No picture'));
    var g = P.get();
    var m = /^commons:(.+)$/i.exec(g.pic);
    var urlP;
    if (m) {
      var api = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url&iiurlwidth=' + COMMONS_WIDTH +
        '&format=json&origin=*&titles=' + encodeURIComponent('File:' + m[1].replace(/_/g, ' '));
      urlP = fetch(api).then(function (r) { return r.json(); }).then(function (j) {
        var pages = (j && j.query && j.query.pages) || {}, pg = pages[Object.keys(pages)[0]];
        var ii = pg && pg.imageinfo && pg.imageinfo[0];
        var u = ii && (ii.thumburl || ii.url);
        if (!u) throw new Error('Commons did not give the picture\u2019s address');
        return u;
      });
    } else urlP = Promise.resolve(g.url);
    return urlP.then(function (u) { return fetch(u, { mode: 'cors' }); }).then(function (r) {
      if (!r.ok) throw new Error('The picture\u2019s site answered ' + r.status);
      var type = (r.headers.get('content-type') || '').split(';')[0].trim();
      return r.arrayBuffer().then(function (b) { return { bytes: new Uint8Array(b), mime: type }; });
    });
  }

  function escXml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // The KML with its GroundOverlay pointing at a bundled copy of the picture.
  function bundlePicture(kmlText) {
    var P = global.GeosonifyPicture;
    var g = P && P.get();
    if (!g || !/<GroundOverlay[\s>]/.test(kmlText)) return Promise.resolve({ kml: kmlText, files: {}, bundled: false, note: '' });
    return pictureBytes().then(function (pb) {
      var base = (P.fileName ? P.fileName() : 'picture.jpg').replace(/\.[a-z0-9]+$/i, '');
      var ext = extFor(pb.mime) || (/\.([a-z0-9]+)$/i.exec(P.fileName ? P.fileName() : '') || [, 'jpg'])[1].toLowerCase();
      var path = 'files/' + base + '.' + ext;
      // Replace the href inside the (first) GroundOverlay only.
      var i = kmlText.search(/<GroundOverlay[\s>]/), j = kmlText.indexOf('</GroundOverlay>', i);
      var go = kmlText.slice(i, j).replace(/<href>[\s\S]*?<\/href>/, '<href>' + escXml(path) + '</href>');
      var files = {}; files[path] = pb.bytes;
      return { kml: kmlText.slice(0, i) + go + kmlText.slice(j), files: files, bundled: true, note: '' };
    }).catch(function (e) {
      return { kml: kmlText, files: {}, bundled: false,
               note: 'The picture could not be fetched to go inside (' + (e && e.message || e) + '), so the KMZ links to it on the web.' };
    });
  }

  var api = { VERSION: VERSION, isZip: isZip, load: load, read: read, write: write, bundlePicture: bundlePicture,
              mimeFor: mimeFor, _joinPath: joinPath };
  global.GeosonifyKMZ = api;
})(typeof window !== 'undefined' ? window : this);
