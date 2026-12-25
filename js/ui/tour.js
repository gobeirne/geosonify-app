/*
  tour.js — guided tours on the real controls (Nov 2026; many tours, Dec 2026)

  A tour is a list of steps. Each step points at one real control (or none, for
  a centred message), says what the person is about to discover, and can wait
  for them to do it. Everything around the control is dimmed; the control
  itself stays live, so people learn by tapping, not by reading.

  NON-DESTRUCTIVE: before a tour starts, localStorage and the page address are
  snapshotted. However the tour ends (Done, Skip, Escape, an error), the
  snapshot is put back and the page reloads at the address it had, so the
  person's cards, settings and place are exactly as before. A reload is the
  only way to be sure in-memory state the tour touched is gone too.

  ROBUST: a step whose control is missing or hidden falls back to a centred
  message instead of breaking. Steps that wait for an action can always be
  passed with Next. Escape skips; Enter / Space press the focused button.

  MANY TOURS (WP3.11, Dec 2026): the FAQ tab's ▶ Guided tours opens a list
  of every registered tour, with what it covers, its length and a ✓ once
  finished. The ✓ store (localStorage 'gsToursDone') is kept outside the
  snapshot, so finishing a tour is remembered after the restore.

  START AT: a tour with startAt (a query such as '?r=-43.531,172.6371') takes
  its snapshot, opens that link, and starts there once the page is ready, so
  it never depends on what the person had open. However it ends, the person
  is returned to the address and settings they had before.

  API
    GeosonifyTour.register(id, { title, description, minutes, startAt,
                                 ready(), restore, steps: [step, ...] })
    GeosonifyTour.start(id)            run a tour (one at a time)
    GeosonifyTour.list()               id, title, description, minutes, steps, done
    GeosonifyTour.check(id)            for tests: which step targets are visible
    GeosonifyTour.toggleList(button)   the FAQ tab's list of tours, after button
  step = {
    target: CSS selector or function returning an element (optional),
    title, text,                       strings (plain text, never markup)
    before(): run when the step opens (may scroll, open a tab…)
    done(): true once the person has done the thing (polled); optional
    primary / secondary: { label, action: 'next'|'end'|'skip' } for centred steps
    optional: true when the control appears only after the person has done
              the step before (a dialog they opened, a row a choice reveals);
              skipped with Next, such a step is a centred message, by design
  }
*/
(function (global) {
  'use strict';

  var tours = {}, active = null;
  // The link's query: geosonifyAppQuery() also covers "#?" links (WP3.3).
  function appQuery() { try { return (typeof window.geosonifyAppQuery === 'function' ? window.geosonifyAppQuery() : location.search) || ''; } catch (e) { return ''; } }
  var INITIAL_SEARCH = appQuery();
  var SNAP_KEY = 'gsTourSnapshot', DONE_KEY = 'gsTourJustEnded';
  var PENDING_KEY = 'gsTourPendingStart', FINISHED_KEY = 'gsToursDone';
  function finished() { try { return JSON.parse(localStorage.getItem(FINISHED_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function markFinished(id) {
    try { var f = finished(); var d = new Date(); f[id] = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); localStorage.setItem(FINISHED_KEY, JSON.stringify(f)); } catch (e) {}
  }

  function injectCSS() {
    if (document.getElementById('gs-tour-css')) return;
    var st = document.createElement('style');
    st.id = 'gs-tour-css';
    st.textContent = [
      '.gs-tour-shade{position:fixed;background:rgba(10,14,18,.62);z-index:30000;transition:all .2s ease;}',
      '.gs-tour-ring{position:fixed;z-index:30001;border-radius:12px;box-shadow:0 0 0 3px #5fd4c8,0 0 0 9px rgba(95,212,200,.35);pointer-events:none;transition:all .2s ease;}',
      '.gs-tour-tip{position:fixed;z-index:30002;max-width:min(340px,calc(100vw - 24px));background:#fff;color:#111;border-radius:14px;',
      'box-shadow:0 10px 30px rgba(0,0,0,.35);padding:14px 14px 10px;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
      '.gs-tour-tip h3{margin:0 0 4px;font-size:17px;}',
      '.gs-tour-tip p{margin:0 0 10px;}',
      '.gs-tour-row{display:flex;align-items:center;gap:8px;}',
      '.gs-tour-dots{flex:1;display:flex;gap:5px;}',
      '.gs-tour-dots i{width:7px;height:7px;border-radius:50%;background:#c9cfd4;display:block;}',
      '.gs-tour-dots i.on{background:#325756;}',
      '.gs-tour-tip button{font:inherit;border:0;border-radius:9px;padding:8px 12px;cursor:pointer;background:#eef1f3;color:#111;}',
      '.gs-tour-tip button.pri{background:#325756;color:#fff;font-weight:600;}',
      '.gs-tour-tip button.link{background:none;color:#555;padding:8px 4px;}',
      '.gs-tour-tip button:focus-visible{outline:3px solid #5fd4c8;outline-offset:2px;}',
      '.gs-tour-hint{font-size:13px;color:#2f6f69;margin:-4px 0 8px;}',
      '.gs-tour-list{margin:8px 16px 0;display:flex;flex-direction:column;gap:6px;}',
      '.gs-tour-item{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;font:inherit;cursor:pointer;',
      'padding:10px 12px;border-radius:12px;border:1px solid var(--ios-separator,#d1d1d6);background:var(--ios-card-bg,#fff);color:inherit;}',
      '.gs-tour-item:hover{border-color:#325756;}',
      '.gs-tour-item b{display:block;font-size:15px;}',
      '.gs-tour-item span{display:block;font-size:13px;line-height:1.4;opacity:.8;margin-top:2px;}',
      '.gs-tour-item small{display:block;font-size:12px;opacity:.6;margin-top:3px;}',
      '.gs-tour-tick{flex:0 0 22px;height:22px;border-radius:50%;border:2px solid #c9cfd4;display:flex;align-items:center;justify-content:center;font-size:13px;margin-top:1px;}',
      '.gs-tour-tick.on{background:#325756;border-color:#325756;color:#fff;}',
      '@media (prefers-color-scheme: dark){.gs-tour-tip{background:#1f2226;color:#f1f3f4;}.gs-tour-tip button{background:#2c3035;color:#f1f3f4;}',
      '.gs-tour-tip button.link{color:#a7adb3;}.gs-tour-hint{color:#7fd0c7;}.gs-tour-dots i{background:#4a5057;}.gs-tour-dots i.on{background:#5fa39f;}}'
    ].join('');
    document.head.appendChild(st);
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
  }
  function resolve(t) {
    try { return typeof t === 'function' ? t() : (t ? document.querySelector(t) : null); } catch (e) { return null; }
  }

  // ── snapshot / restore ──────────────────────────────────────────────
  function snapshot() {
    var data = {};
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k !== SNAP_KEY) data[k] = localStorage.getItem(k); } } catch (e) {}
    var snap = { href: location.href, data: data };
    try { sessionStorage.setItem(SNAP_KEY, JSON.stringify(snap)); } catch (e) {}
    return snap;
  }
  function restoreAndReload(snap) {
    try {
      // Tours finished are remembered, not rolled back with everything else.
      var done = localStorage.getItem(FINISHED_KEY);
      var keep = {}; keep[SNAP_KEY] = 1;
      var keys = []; for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach(function (k) { if (!keep[k]) localStorage.removeItem(k); });
      Object.keys(snap.data).forEach(function (k) { localStorage.setItem(k, snap.data[k]); });
      if (done) localStorage.setItem(FINISHED_KEY, done);
      sessionStorage.removeItem(SNAP_KEY);
      sessionStorage.setItem(DONE_KEY, '1');
    } catch (e) {}
    location.replace(snap.href);
  }
  // A tour that opened its own link (startAt) carries on in this page. Any
  // other leftover snapshot is a tour interrupted by a reload or a crash: put
  // things back. The start marker is used once, so a reload during the tour
  // still restores.
  var RESUME = null;
  try {
    var startMark = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    var pending = sessionStorage.getItem(SNAP_KEY);
    if (startMark && pending) RESUME = { id: startMark, snap: JSON.parse(pending) };
    else if (pending) restoreAndReload(JSON.parse(pending));
  } catch (e) {}

  // ── running a tour ───────────────────────────────────────────────────
  function Run(tour, id, snap) {
    this.tour = tour; this.id = id; this.i = 0; this.els = {}; this.poll = null;
    // Only tours that change settings (a passphrase, cards) or open their own
    // link snapshot and restore.
    this.snap = snap || ((tour.restore || tour.startAt) ? snapshot() : null);
    var self = this;
    this.onKey = function (e) { if (e.key === 'Escape') { e.preventDefault(); self.end(); } };
    this.onMove = function () { self.place(true); };   // scrolling moves the highlight, not the callout
  }
  Run.prototype.build = function () {
    injectCSS();
    var e = this.els;
    ['t', 'r', 'b', 'l'].forEach(function (k) { e[k] = document.createElement('div'); e[k].className = 'gs-tour-shade'; document.body.appendChild(e[k]); });
    e.ring = document.createElement('div'); e.ring.className = 'gs-tour-ring'; document.body.appendChild(e.ring);
    e.tip = document.createElement('div'); e.tip.className = 'gs-tour-tip';
    e.tip.setAttribute('role', 'dialog'); e.tip.setAttribute('aria-modal', 'false'); e.tip.setAttribute('aria-live', 'polite');
    document.body.appendChild(e.tip);
    document.addEventListener('keydown', this.onKey);
    global.addEventListener('resize', this.onMove);
    global.addEventListener('scroll', this.onMove, true);
  };
  Run.prototype.teardown = function () {
    clearInterval(this.poll);
    document.removeEventListener('keydown', this.onKey);
    global.removeEventListener('resize', this.onMove);
    global.removeEventListener('scroll', this.onMove, true);
    var e = this.els; Object.keys(e).forEach(function (k) { if (e[k] && e[k].remove) e[k].remove(); });
  };
  Run.prototype.end = function () {
    this.teardown(); active = null;
    // A tour that changes nothing itself just steps aside, leaving the person
    // where they are, free to explore (Greg, Nov 2026). Nothing can have
    // changed either if they left at the first step.
    if (!this.snap || (this.i === 0 && !this.touched && !this.tour.startAt)) { try { sessionStorage.removeItem(SNAP_KEY); } catch (e) {} return; }
    restoreAndReload(this.snap);
  };
  Run.prototype.go = function (i) {
    var self = this, steps = this.tour.steps;
    clearInterval(this.poll);
    if (i >= steps.length) return this.end();
    this.i = Math.max(0, i);
    if (this.i > 0) this.touched = true;
    if (this.i === steps.length - 1 && this.id) markFinished(this.id);
    var s = steps[this.i];
    try { if (s.before) s.before(); } catch (e) { console.warn('[tour]', e); }
    // Give layout a moment (tabs, scrolling) before measuring.
    setTimeout(function () { self.render(); }, s.delay || 250);
  };
  Run.prototype.render = function () {
    var self = this, s = this.tour.steps[this.i], tip = this.els.tip;
    var el = resolve(s.target);
    if (el && !visible(el)) { try { el.scrollIntoView({ block: 'center' }); } catch (e) {} }
    this.target = (el && visible(el)) ? el : null;
    tip.innerHTML = '';
    var h = document.createElement('h3'); h.textContent = s.title || ''; tip.appendChild(h);
    var p = document.createElement('p'); p.textContent = (typeof s.text === 'function' ? s.text() : s.text) || ''; tip.appendChild(p);
    var hint = null;
    if (s.done) { hint = document.createElement('div'); hint.className = 'gs-tour-hint'; hint.textContent = s.hint || ''; tip.appendChild(hint); }
    var row = document.createElement('div'); row.className = 'gs-tour-row';
    var dots = document.createElement('div'); dots.className = 'gs-tour-dots';
    var n = this.tour.steps.length;
    for (var k = 0; k < n; k++) { var d = document.createElement('i'); if (k === this.i) d.className = 'on'; dots.appendChild(d); }
    row.appendChild(dots);
    function btn(label, cls, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.onclick = fn; row.appendChild(b); return b; }
    var act = function (a) { return a === 'end' || a === 'skip' ? function () { self.end(); } : function () { self.go(self.i + 1); }; };
    if (s.secondary) btn(s.secondary.label, 'link', act(s.secondary.action));
    else if (this.i < n - 1) btn(s.skipLabel || 'Skip tour', 'link', function () { self.end(); });
    if (this.i > 0 && !s.primary) btn('Back', '', function () { self.go(self.i - 1); });
    var main = s.primary
      ? btn(s.primary.label, 'pri', act(s.primary.action))
      : btn(this.i === n - 1 ? 'Done' : 'Next', 'pri', function () { self.go(self.i + 1); });
    tip.appendChild(row);
    this.place();
    try { main.focus({ preventScroll: true }); } catch (e) {}
    if (s.done) {
      var base = null; try { base = s.snapshot ? s.snapshot() : null; } catch (e) {}
      this.poll = setInterval(function () {
        var ok = false; try { ok = s.done(base); } catch (e) {}
        if (ok) {
          clearInterval(self.poll);
          if (hint) hint.textContent = s.doneText || '✓ Nicely done';
          if (s.autoAdvance !== false) setTimeout(function () { if (self.tour.steps[self.i] === s) self.go(self.i + 1); }, s.pause || 1200);
        }
      }, 250);
    }
  };
  Run.prototype.place = function (ringOnly) {
    var e = this.els, el = this.target, W = innerWidth, H = innerHeight, pad = 6;
    var r = el ? el.getBoundingClientRect() : null;
    if (r) {
      var x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad), x2 = Math.min(W, r.right + pad), y2 = Math.min(H, r.bottom + pad);
      set(e.t, 0, 0, W, y); set(e.b, 0, y2, W, H - y2); set(e.l, 0, y, x, y2 - y); set(e.r, x2, y, W - x2, y2 - y);
      set(e.ring, x, y, x2 - x, y2 - y); e.ring.style.display = '';
    } else {
      set(e.t, 0, 0, W, H); set(e.b, 0, 0, 0, 0); set(e.l, 0, 0, 0, 0); set(e.r, 0, 0, 0, 0); e.ring.style.display = 'none';
    }
    if (ringOnly) return;
    var tip = e.tip, tw = tip.offsetWidth, th = tip.offsetHeight, left, top;
    if (!r) { left = (W - tw) / 2; top = (H - th) / 2; }
    else {
      left = Math.min(Math.max(12, r.left + r.width / 2 - tw / 2), W - tw - 12);
      top = (r.bottom + 14 + th < H - 12) ? r.bottom + 14 : (r.top - 14 - th > 12 ? r.top - 14 - th : Math.max(12, H - th - 12));
      top = Math.min(Math.max(12, top), Math.max(12, H - th - 12));   // always fully on screen
    }
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    function set(d, x, y, w, h) { d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.width = Math.max(0, w) + 'px'; d.style.height = Math.max(0, h) + 'px'; }
  };

  function run(id, snap) { active = new Run(tours[id], id, snap); active.build(); active.go(0); }
  // A tour's own link: snapshot first (the address and settings to come back
  // to), then open the link; the tour starts when that page is ready.
  function openStart(id) {
    var t = tours[id];
    snapshot();
    try { sessionStorage.setItem(PENDING_KEY, id); } catch (e) { return false; }
    var q = t.startAt.charAt(0) === '?' ? t.startAt : '?' + t.startAt;
    location.replace(location.pathname + q);
    return true;
  }
  function whenReady(id, snap) {
    var t = tours[id], n = 0;
    (function poll() {
      var ok = false;
      try {
        var splash = document.getElementById('splashScreen');
        ok = document.readyState === 'complete' && !(splash && visible(splash)) &&
             typeof global.MapManager !== 'undefined' && !!(global.MapManager.getMap && global.MapManager.getMap()) &&
             (!t.ready || !!t.ready());
      } catch (e) {}
      // Start anyway after 20 s: a step whose control is missing falls back
      // to a centred message, and the person can still leave.
      if (ok || ++n > 80) { setTimeout(function () { if (!active) run(id, snap); }, 600); return; }
      setTimeout(poll, 250);
    })();
  }

  // ── the FAQ tab's list of tours ──────────────────────────────────────
  function renderList(box) {
    box.innerHTML = '';
    var done = finished();
    API.list().forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'gs-tour-item';
      var tick = document.createElement('i'); tick.className = 'gs-tour-tick' + (done[t.id] ? ' on' : '');
      tick.textContent = done[t.id] ? '✓' : ''; tick.setAttribute('aria-hidden', 'true');
      var txt = document.createElement('div');
      var h = document.createElement('b'); h.textContent = t.title; txt.appendChild(h);
      if (t.description) { var d = document.createElement('span'); d.textContent = t.description; txt.appendChild(d); }
      var m = document.createElement('small');
      m.textContent = t.steps + ' steps' + (t.minutes ? ' · about ' + t.minutes + ' min' : '') + (done[t.id] ? ' · done' : '');
      txt.appendChild(m);
      b.appendChild(tick); b.appendChild(txt);
      b.setAttribute('aria-label', t.title + (done[t.id] ? ', done' : ''));
      b.onclick = function () { API.start(t.id); };
      box.appendChild(b);
    });
  }

  var API = {
    register: function (id, def) { tours[id] = def; },
    list: function () {
      var done = finished();
      return Object.keys(tours).map(function (k) {
        var t = tours[k];
        return { id: k, title: t.title, description: t.description || '', minutes: t.minutes || 0,
                 steps: t.steps.length, startAt: t.startAt || '', done: !!done[k] };
      });
    },
    start: function (id) {
      if (active || !tours[id]) return false;
      if (tours[id].startAt) return openStart(id);
      run(id); return true;
    },
    toggleList: function (button) {
      injectCSS();
      var box = document.getElementById('gsTourList');
      if (box) { var open = box.style.display === 'none'; box.style.display = open ? '' : 'none'; if (open) renderList(box); }
      else {
        box = document.createElement('div'); box.id = 'gsTourList'; box.className = 'gs-tour-list';
        if (button && button.parentNode) button.parentNode.insertBefore(box, button.nextSibling); else document.body.appendChild(box);
        renderList(box);
      }
      if (button) button.setAttribute('aria-expanded', box.style.display === 'none' ? 'false' : 'true');
    },
    isRunning: function () { return !!active; },
    justEnded: function () { try { var v = sessionStorage.getItem(DONE_KEY); sessionStorage.removeItem(DONE_KEY); return !!v; } catch (e) { return false; } },
    check: function (id) {
      var t = tours[id]; if (!t) return null;
      return t.steps.map(function (s) { var el = resolve(s.target); return { title: s.title, target: !!s.target, optional: !!s.optional, found: !!el, visible: visible(el) }; });
    }
  };
  global.GeosonifyTour = API;

  // ── the introductory tour: what Geosonify is for ─────────────────────
  // Interactive steps between a welcome and a finish: the place, then the same
  // place as letters, words, emoji, colours and music, then sharing. It shows
  // a result before naming anything, and uses the visitor's own place when a link
  // brought them here.
  function cards() { return document.querySelector('#cardsContainer .format-card'); }
  function card(key) { return document.querySelector('#cardsContainer .format-card[data-grid-key="' + key + '"]'); }
  function show(key) { var c = card(key); if (c) try { c.scrollIntoView({ block: 'start' }); } catch (e) {} }
  function speaker() { return document.querySelector('.audio-speaker-btn[data-grid="music"]') || document.querySelector('.audio-speaker-btn'); }
  function coordKey() { try { return currentCardCoord ? currentCardCoord.lat.toFixed(7) + ',' + currentCardCoord.lon.toFixed(7) : ''; } catch (e) { return ''; } }
  function home() { try { if (typeof switchToTab === 'function') switchToTab('home'); } catch (e) {} }

  // The intro changes no settings itself (the place, sounds and shares are the
  // person's own doing), so it does not restore: Done leaves them exploring.
  API.register('intro', {
    title: 'What Geosonify does',
    description: 'Choose a place, see it as letters, words, emoji, colours and music, hear it, and share it.',
    minutes: 2,
    restore: false,
    steps: [
      { title: 'Welcome to Geosonify!',
        text: 'Turn any place on Earth into words, colours, music or a code you can share.',
        primary: { label: 'Show me how', action: 'next' },
        secondary: { label: 'Explore myself', action: 'end' } },
      { title: 'Choose a place',
        text: function () { return global.__geohackLanding
          ? 'This is your place from Wikipedia. Tap anywhere on the map to try somewhere else.'
          : 'Tap anywhere on the map. Try somewhere you know.'; },
        hint: 'Waiting for a tap on the map…',
        before: function () { home(); try { global.scrollTo(0, 0); } catch (e) {} },
        target: function () { try { return map.getContainer(); } catch (e) { return document.querySelector('.leaflet-container'); } },
        snapshot: coordKey,
        done: function (was) { var now = coordKey(); return now && now !== was; },
        doneText: '✓ That place is now in every card below.' },
      { title: 'In letters and numbers',
        text: 'Every card is this same place, written a different way. Here it is in letters and numbers.',
        before: function () { show('alphanumeric'); }, target: function () { return card('alphanumeric'); } },
      { title: 'As words',
        text: 'Here it is as four ordinary words, easy to say over the phone. The same place can be written in eleven languages.',
        before: function () { show('hpbip39english'); }, target: function () { return card('hpbip39english'); } },
      { title: 'As emoji',
        text: 'And as a row of emoji.',
        before: function () { show('emoji'); }, target: function () { return card('emoji'); } },
      { title: 'As colours',
        text: 'And as a 4×4 block of colours you can scan: point Geosonify’s camera at it, on a screen or on paper, and it reads the place back.',
        before: function () { show('chromacoord'); }, target: function () { return card('chromacoord'); } },
      { title: 'As music',
        text: 'And as music: these notes are your place. Every place has its own tune.',
        before: function () { show('music'); }, target: function () { return card('music'); } },
      { title: 'Hear it',
        text: 'Tap the speaker to play it, and tap again to stop. No sound? Check your device isn’t on mute.',
        // The speaker is on the music card just shown: move only the highlight,
        // so it is clear the button belongs to that card. Scroll only if the
        // speaker is somehow off screen.
        before: function () {
          var b = speaker(); if (!b) return;
          var r = b.getBoundingClientRect();
          if (r.top < 0 || r.bottom > innerHeight) try { b.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        },
        delay: 50,
        target: speaker },
      { title: 'Share your place',
        text: 'Tap share on a card. The link opens exactly this place for anyone you send it to.',
        hint: 'Waiting for the share button…',
        before: function () { show('alphanumeric'); },
        target: function () { var c = card('alphanumeric') || cards(); return c && c.querySelector('.share-btn'); },
        snapshot: function () { return null; },
        done: function () { return !!global.__gsTourShared; },
        doneText: '✓ Shared. That is the heart of Geosonify.' },
      { title: 'That’s Geosonify!',
        text: 'Now try a place of your own. More guided tours, on passphrases, imagery, pictures, shapes, sharing and the sky, are under Guided tours on the FAQ tab.',
        primary: { label: 'Start exploring', action: 'end' } }
    ]
  });
  // Note any share press while a tour runs (the card's own handler still runs).
  document.addEventListener('click', function (e) {
    if (!active || !e.target || !e.target.closest) return;
    if (e.target.closest('.share-btn')) global.__gsTourShared = true;
  }, true);

  // ── WP3.11: more tours, each opening its own link (startAt) ───────────
  // Each one snapshots the person's address and settings, opens a fixed
  // place, and puts everything back when it ends.
  function tab(id) { try { if (typeof switchToTab === 'function') switchToTab(id); } catch (e) {} }
  // Open a collapsible card on the main screen (Encoding Mode, Map imagery)
  // without recording it as the person's choice; the restore undoes it anyway.
  function expand(key) {
    var c = document.querySelector('.collapsible-card[data-collapse-key="' + key + '"]');
    if (c) c.classList.remove('is-collapsed');
    return c;
  }
  function into(el, how) { if (el) try { el.scrollIntoView({ block: how || 'center' }); } catch (e) {} return el; }
  function placeCard() { return card('alphanumeric') || cards(); }
  function theMap() { try { return global.MapManager.getMap().getContainer(); } catch (e) { return document.querySelector('.leaflet-container'); } }
  function chip(kind) { return document.querySelector('#basemapPresets .basemap-chip[data-basemap="' + kind + '"]'); }
  function chipOn(kind) { var c = chip(kind); return !!(c && c.classList.contains('active')); }
  function shown(el) { return !!(el && visible(el)) ? el : null; }
  var CHRISTCHURCH = '?r=-43.53100,172.63710&zoom=16';

  // 2. Passphrases and obfuscation
  function passOn() { try { return !!CardRenderer.getPassphrase(); } catch (e) { return false; } }
  function passModal() { return document.querySelector('#passphraseModal'); }
  function closePassModal() { var m = passModal(); if (m && m.classList.contains('show')) { var x = document.getElementById('closePassModal'); if (x) x.click(); } }
  API.register('passphrase', {
    title: 'Passphrases and obfuscation',
    description: 'Make a place’s codes private with a passphrase, hide the pattern in nearby codes, or encrypt a whole link.',
    minutes: 2,
    startAt: CHRISTCHURCH,
    ready: function () { return !!placeCard(); },
    steps: [
      { title: 'Passphrases and obfuscation',
        text: 'Three ways to share a place more privately. Try anything: when the tour ends, your settings and the page go back exactly as they were.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'A code anyone can read',
        text: 'This is Cathedral Square, Christchurch, in letters and numbers. Anyone with Geosonify, or the published grid, can turn this code back into the place.',
        before: function () { tab('home'); into(placeCard(), 'start'); },
        target: placeCard },
      { title: 'Add a passphrase',
        text: 'Tap Passphrase.',
        hint: 'Waiting for Passphrase…',
        before: function () { tab('home'); expand('encoding'); into(document.getElementById('passphraseBtn')); },
        target: '#passphraseBtn',
        done: function () { var m = passModal(); return !!(m && m.classList.contains('show')); },
        doneText: '✓', pause: 400 },
      { title: 'Choose one', optional: true,
        text: 'Type a passphrase, or tap Fill in to take the suggestion. The cards’ grids are reshuffled by it as you type. The passphrase itself is never put in a link.',
        hint: 'Waiting for a passphrase…',
        target: function () { var m = passModal(); return m && m.classList.contains('show') ? m.querySelector('.modal') : null; },
        done: passOn,
        doneText: '✓ The grids are reshuffled.' },
      { title: 'Same place, a new code',
        text: function () {
          return passOn()
            ? 'The card shows a different code for the same place. Opened without the passphrase, it decodes to somewhere else, with nothing to say it is wrong. Only the same passphrase brings back this place.'
            : 'With a passphrase set, this card shows a different code for the same place. Opened without the passphrase, it decodes to somewhere else, with nothing to say it is wrong.';
        },
        before: function () { closePassModal(); tab('home'); into(placeCard(), 'start'); },
        target: placeCard },
      { title: 'Obfuscation',
        text: 'Codes for nearby places start the same way, so they show which places are close. Tap Hierarchical to switch to Obfuscated: neighbours then get unrelated-looking codes. It needs no secret and anyone can undo it, so it only stops casual reading.',
        hint: 'Waiting for a tap…',
        before: function () { closePassModal(); tab('home'); expand('encoding'); into(document.getElementById('obfuscateBtn')); },
        target: '#obfuscateBtn',
        snapshot: function () { var b = document.getElementById('obfuscateBtn'); return b ? b.textContent : ''; },
        done: function (was) { var b = document.getElementById('obfuscateBtn'); return !!(b && b.textContent !== was); },
        doneText: '✓ Look at the card: the code is scrambled.', pause: 2200 },
      { title: 'Ask for the passphrase', optional: true,
        text: function () {
          return shown(document.getElementById('sharePassRow'))
            ? 'Sharing a passphrase code? Switch this on and the link asks the recipient for the passphrase before it shows anything.'
            : 'With a passphrase set, the Output tab offers Ask recipient for the passphrase: the link then asks for it before it shows anything.';
        },
        before: function () { tab('output'); into(document.getElementById('sharePassRow')); },
        target: function () { return shown(document.getElementById('sharePassRow')); } },
      { title: 'Hide everything',
        text: 'For a link that gives nothing away, switch on Hard encrypt URL. The place, shapes, labels and map choice are sealed with AES-256 under a passphrase you choose, and the recipient needs it to see anything.',
        before: function () { tab('output'); var e = document.getElementById('encryptURL'); into(e && e.closest('.list-row')); },
        target: function () { var e = document.getElementById('encryptURL'); return e && e.closest('.list-row'); } },
      { title: 'In short',
        text: 'A passphrase keeps codes private. Obfuscation hides the pattern, not the place. Hard encryption hides the whole link. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // 3. Aerial imagery and old maps
  function waybackVal() { var s = document.getElementById('basemapWaybackSelect'); return s ? s.value : ''; }
  function mapVal() { var s = document.getElementById('basemapMapSelect'); return s ? s.value : ''; }
  function cmpBtn() { return shown(document.querySelector('.gs-cmp-ctl a')); }
  function cmpOpen() { try { var c = global.MapManager.getCompare && global.MapManager.getCompare(); return !!(c && c.swipe); } catch (e) { return false; } }
  function imagery() { tab('home'); var c = expand('imagery'); into(c); }
  API.register('imagery', {
    title: 'Aerial imagery and old maps',
    description: 'Earlier aerial photographs, old maps and topographic charts of the same place, and swiping between them.',
    minutes: 3,
    startAt: CHRISTCHURCH,
    ready: function () { return !!document.getElementById('basemapPresets'); },
    steps: [
      { title: 'Aerial imagery and old maps',
        text: 'The same place, as it looks today, as earlier aerial photographs showed it, and on old maps. When the tour ends, the page and your settings go back as they were.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'Four kinds of map',
        text: 'Standard, Aerial, Topographic and Sky. The number on a chip is how many versions of it there are for this spot.',
        before: imagery,
        target: '#basemapPresets' },
      { title: 'Aerial',
        text: 'Tap Aerial.',
        hint: 'Waiting for Aerial…',
        before: imagery,
        target: function () { return chip('aerial'); },
        done: function () { return chipOn('aerial'); },
        doneText: '✓', pause: 600 },
      { title: 'Earlier photographs', optional: true,
        text: 'This list holds the aerial photographs known for this spot, newest first: past editions of Esri’s world imagery, and in New Zealand the LINZ surveys. Choose an older one.',
        hint: 'Waiting for another date…',
        before: imagery,
        target: function () { return shown(document.getElementById('basemapWaybackRow')); },
        snapshot: waybackVal,
        done: function (was) { return waybackVal() !== was; },
        doneText: '✓ The map now shows that photograph.' },
      { title: 'Swipe between them', optional: true,
        text: function () {
          return cmpBtn()
            ? 'Tap ⇆ for a divider with the photograph you had before on one side; drag the divider to compare. Hold ⇆ instead to flick the whole map to the other one until you let go.'
            : 'Once an earlier photograph or an old map is showing, a ⇆ button appears under the zoom buttons: tap it for a divider to swipe between two, or hold it to flick between them.';
        },
        hint: 'Waiting for ⇆…',
        before: function () { tab('home'); into(theMap(), 'start'); },
        target: cmpBtn,
        done: cmpOpen,
        doneText: '✓ Drag the divider across.', pause: 2500 },
      { title: 'Old maps',
        text: 'Old maps live under Standard. Tap it. (Holding Standard instead shows the streets over any imagery while you hold.)',
        hint: 'Waiting for Standard…',
        before: imagery,
        target: function () { return chip('osm'); },
        done: function () { return chipOn('osm'); },
        doneText: '✓', pause: 600 },
      { title: 'Choose an old map', optional: true,
        text: 'Where old maps cover the spot, they are listed after today’s street map. Here: the Black Maps, Canterbury’s early survey maps, from 1848 to about 1870. Choose them.',
        hint: 'Waiting for a map…',
        before: imagery,
        target: function () { return shown(document.getElementById('basemapMapRow')); },
        snapshot: mapVal,
        done: function (was) { return mapVal() !== was; },
        doneText: '✓ Scroll up to see it on the map.' },
      { title: 'Topographic',
        text: 'Topographic holds topographic maps and seabed charts: in New Zealand the LINZ Topo50 and Topo250 maps, and worldwide the GEBCO and NOAA seabed models.',
        before: imagery,
        target: function () { return chip('topo'); } },
      { title: 'Links keep it',
        text: 'A link you share opens on the imagery you are showing, and on a comparison with its divider if one is open. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // 4. Pictures on the map
  function picBar() { return shown(document.querySelector('.gs-picture-bar')); }
  function picButton(label) {
    var b = picBar(); if (!b) return null;
    return [].filter.call(b.querySelectorAll('button'), function (x) { return x.textContent === label; })[0] || null;
  }
  function picPanel() { return shown(document.querySelector('.gs-picture-panel')); }
  function adjusting() { try { return !!global.GeosonifyPicture.isAdjusting(); } catch (e) { return false; } }
  function picOpacity() { var b = picBar(); var r = b && b.querySelector('input[type=range]'); return r ? r.value : ''; }
  function matching() { var p = picPanel(); return !!(p && /Add pair|Cancel adding/.test(p.textContent)); }
  function onMap() { tab('home'); into(theMap(), 'start'); }
  API.register('pictures', {
    title: 'Pictures on the map',
    description: 'Put an old plan or photograph over the map, line it up by hand or by matching points, and share it as a link.',
    minutes: 3,
    startAt: '?basemap=aerial&pic=commons:NewZealandInternationalExhibitionBuildings_Plan.jpg&picfit=v-d0gVCp7~v-d0YVZH4~v-d0hQCe7',
    ready: function () { return !!picBar(); },
    steps: [
      { title: 'Pictures on the map',
        text: 'This is the plan of the 1906 New Zealand International Exhibition, lined up over Hagley Park in Christchurch. The link holds only the picture’s address and where three of its corners go. When the tour ends, the page goes back as it was.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'See through it',
        text: 'Slide the opacity down to see the park under the plan.',
        hint: 'Waiting for the slider…',
        before: onMap,
        target: function () { var b = picBar(); return b && b.querySelector('input[type=range]'); },
        snapshot: picOpacity,
        done: function (was) { return picOpacity() !== was; },
        doneText: '✓', pause: 1500 },
      { title: 'Line it up',
        text: 'Tap ✎ to adjust the picture.',
        hint: 'Waiting for ✎…',
        before: onMap,
        target: function () { return picButton('✎'); },
        done: adjusting,
        doneText: '✓', pause: 600 },
      { title: 'Move, resize, rotate',
        text: 'Drag the picture to move it. The square corner handles resize it and the round one rotates it. Drag anywhere else to move the map; zoom with the wheel, a pinch, or + and −. 🔒 Aspect locked keeps the picture’s shape; tap it to stretch freely.',
        before: function () { onMap(); try { if (!adjusting()) global.GeosonifyPicture.startAdjust(); } catch (e) {} },
        target: theMap },
      { title: 'Match points',
        text: 'For a close fit, tap 📍 Match points, then a place on the picture you can also find on the map. Drag its orange Map pin to that place on the map and the picture follows. + Add pair adds another: two or more pairs turn and scale it, and each pair shows how far it misses.',
        hint: 'Waiting for Match points…',
        before: function () { onMap(); try { if (!adjusting()) global.GeosonifyPicture.startAdjust(); } catch (e) {} },
        target: theMap,
        done: matching,
        doneText: '✓ Now tap the picture.', autoAdvance: false },
      { title: 'Done', optional: true,
        text: 'Tap Done when it fits (twice if you are matching points: once to stop matching, once to finish).',
        hint: 'Waiting for Done…',
        before: onMap,
        target: function () { return picPanel() || theMap(); },
        done: function () { return !adjusting(); },
        doneText: '✓', pause: 600 },
      { title: 'Share it',
        text: 'The address now holds the picture and its fit: share it as it is. ⇆ compares it with the map under a divider, ⤓ saves the alignment as KML for Google Earth or as a world file for GIS, and ✕ takes the picture off. The picture stays on its own site, which sees who views it.',
        before: function () { onMap(); try { if (adjusting()) global.GeosonifyPicture.stopAdjust(); } catch (e) {} },
        target: picBar },
      { title: 'Your own picture',
        text: 'To place your own, tap 🖼 Picture here on the Shape tab and give its address: a Wikimedia Commons file, or any https picture. It appears mid-map, ready to line up. A KML GroundOverlay from Google Earth, or a world file from GIS, places it straight away.',
        before: function () { tab('input'); into(document.querySelector('.import-pill[data-source="picture"]')); },
        target: '.import-pill[data-source="picture"]' },
      { title: 'That’s pictures',
        text: 'An old map, a site plan or a drone photo, lined up and shared in one link, with no file to send. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // ── WP3.11 slice 2 (13 Dec 2026): shapes, imports, sharing, the sky ──
  function sol() { try { return (typeof lastSolution !== 'undefined' && lastSolution) || null; } catch (e) { return null; } }
  function solType() { var x = sol(); return x ? x.type : ''; }
  function pins() { try { return typeof markers !== 'undefined' && markers ? markers.length : 0; } catch (e) { return 0; } }
  function shapeMode() { var r = document.querySelector('input[name="shapeMode"]:checked'); return r ? r.value : ''; }
  function modeLabel(v) { var r = document.querySelector('input[name="shapeMode"][value="' + v + '"]'); return r ? r.parentNode : null; }
  function row(id) { var e = document.getElementById(id); return e ? e.closest('.list-row') : null; }
  function onTab(id, el) { tab(id); into(typeof el === 'string' ? document.querySelector(el) : el); }
  var HAGLEY = '?r=-43.53050,172.62200&zoom=15';

  // 5. Drawing shapes
  API.register('shapes', {
    title: 'Drawing shapes',
    description: 'Draw a path or an area on the map, close it, cut a hole, and put the whole shape in one link.',
    minutes: 3,
    startAt: HAGLEY,
    steps: [
      { title: 'Drawing shapes',
        text: 'A link can hold a whole shape, not just a point: a route, a boundary, a set of places. This tour draws one over Hagley Park. When it ends, the page goes back as it was.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'Four kinds of shape',
        text: 'Rectangle: tap three corners and the fourth is completed for you. Graticule: a box along lines of latitude and longitude. Path: as many points as you like, open or closed. Points: separate places, each encoded on its own.',
        before: function () { onTab('input', '#shapeModeCard'); },
        target: '#shapeModeCard .segmented-control' },
      { title: 'Path',
        text: 'Tap Path.',
        hint: 'Waiting for Path…',
        before: function () { onTab('input', '#shapeModeCard'); },
        target: function () { return modeLabel('pathpoly'); },
        done: function () { return shapeMode() === 'pathpoly'; },
        doneText: '✓', pause: 500 },
      { title: 'How the sides run',
        text: 'Geodesic sides take the shortest way over the globe. Rhumb sides keep one compass bearing, so they are straight on this map. Linear sides are straight in latitude and longitude, as GeoJSON, WKT and shapefiles read them. For a small shape like this one they all look the same.',
        before: function () { tab('input'); var r = document.querySelector('input[name="shapeMode"][value="pathpoly"]'); if (r && !r.checked) r.click(); into(document.getElementById('pathpolyInfo')); },
        target: function () { return shown(document.getElementById('pathpolyInfo')); } },
      { title: 'Tap the corners',
        text: 'Tap the map at four or more places around the park. Each tap drops a pin, which you can drag later. Pinch or use + and − to zoom.',
        hint: 'Waiting for three pins…',
        before: function () { tab('input'); var r = document.querySelector('input[name="shapeMode"][value="pathpoly"]'); if (r && !r.checked) r.click(); into(theMap(), 'start'); },
        target: theMap,
        done: function () { return pins() >= 3; },
        doneText: '✓ Add more if you like.', autoAdvance: false },
      { title: 'Close it, or keep it open', optional: true,
        text: 'To make an area, tap close to the first pin and say OK. To keep a route, tap Create Path/Polygon instead.',
        hint: 'Waiting for the shape…',
        before: function () { tab('input'); into(document.getElementById('calcBtn')); },
        target: function () { var b = document.getElementById('calcBtn'); return b && pins() >= 3 ? b.parentNode : null; },
        done: function () { return /path|polygon/.test(solType()); },
        doneText: '✓ The shape is made.' },
      { title: 'The pins as text',
        text: 'Every pin is here as latitude, longitude, one per line. You can type or paste points instead of tapping; a line with just “hole” starts a hole and “---” a separate part.',
        before: function () { onTab('input', '#inputCoords'); },
        target: '#inputCoords' },
      { title: 'Holes and parts',
        text: '◌ Start a hole: the next taps cut a hole out of the area, such as a lake in a park. ＋ Start a new part: the next taps make a separate piece of the same shape, such as an island.',
        before: function () { onTab('input', '#shapePartRow'); },
        target: '#shapePartRow' },
      { title: 'It’s all in the link',
        text: function () {
          return /path|polygon/.test(solType())
            ? 'Your shape is now this code: every point, packed small by storing each one as a step from the last. The Output tab shares it as a link, a QR code or a file.'
            : 'Once a shape is made, its code appears here: every point, packed small by storing each one as a step from the last. The Output tab shares it as a link, a QR code or a file.';
        },
        before: function () { onTab('output', '#compactOutput'); },
        target: '#compactOutput' },
      { title: 'That’s shapes',
        text: 'Draw, close, cut holes, add parts, and send the lot as one link. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // 6. Bringing shapes in
  var EXAMPLE_WKT = 'POLYGON ((172.6195 -43.5245, 172.6262 -43.5245, 172.6262 -43.5318, 172.6195 -43.5318, 172.6195 -43.5245))';
  API.register('imports', {
    title: 'Bringing shapes in',
    description: 'Fetch a real boundary by name, from Wikidata or OpenStreetMap, from a file, or pasted as GeoJSON or WKT.',
    minutes: 2,
    startAt: HAGLEY,
    steps: [
      { title: 'Bringing shapes in',
        text: 'Real boundaries and routes can come straight in, instead of being drawn by hand. When the tour ends, the page goes back as it was.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'Search by name',
        text: 'Type a place, such as a country, a city, a lake or a park, and tap Search. Its outline comes from OpenStreetMap; when several places match, you choose.',
        before: function () { onTab('input', '#importPanel_place'); },
        target: '#importPanel_place' },
      { title: 'Other sources',
        text: 'File: GPX, GeoJSON, KML or GeoPackage. URL: the same, from the web. Wikidata: a Wikipedia title or link, or a Q-number. OSM ID: an OpenStreetMap relation. Parcel: a property boundary at an address, where open cadastral data exists. Paste: GeoJSON, WKT or KML text.',
        before: function () { onTab('input', '#importSourcePills'); },
        target: '#importSourcePills' },
      { title: 'Paste',
        text: 'Tap Paste.',
        hint: 'Waiting for Paste…',
        before: function () { onTab('input', '#importSourcePills'); },
        target: '.import-pill[data-source="paste"]',
        done: function () { return !!shown(document.getElementById('importPanel_paste')); },
        doneText: '✓', pause: 500 },
      { title: 'Load it', optional: true,
        text: 'Here is a rectangle as WKT, longitude first, as WKT always is. Tap Load.',
        hint: 'Waiting for Load…',
        before: function () {
          tab('input');
          var t = document.getElementById('pasteShapeText');
          if (t && !t.value.trim()) t.value = EXAMPLE_WKT;
          into(document.getElementById('importPanel_paste'));
        },
        target: function () { return shown(document.getElementById('importPanel_paste')); },
        done: function () { return !!shown(document.getElementById('gpxPreviewContainer')); },
        doneText: '✓', pause: 700 },
      { title: 'Simplify, or keep every point', optional: true,
        text: 'Big outlines can have thousands of points. Epsilon smooths away the smallest wiggles: red shows what is kept, blue the original. Import Simplified keeps the smoothed one, Import All Points every point. Tap one.',
        hint: 'Waiting for an import…',
        before: function () { tab('input'); into(document.getElementById('importGpxBtn')); },
        target: function () { var c = shown(document.getElementById('gpxPreviewContainer')); return c ? document.getElementById('importGpxBtn').parentNode : null; },
        snapshot: solType,
        done: function () { return solType() === 'polygon' || solType() === 'path'; },
        doneText: '✓', pause: 700 },
      { title: 'How faithful is the link?', optional: true,
        text: 'This report compares the shape the link brings back with what came in: how many points, and how far any moved. Encoded at full precision, nothing moves.',
        before: function () { onTab('input', '#gpxInfo'); },
        target: function () { return shown(document.getElementById('gpxInfo')); } },
      { title: 'That’s importing',
        text: 'A name, a file, a Wikidata entry or pasted text: each ends as a shape in a link. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // 7. Sharing your place
  function genOpen() { return !!shown(document.getElementById('generaliseBox')); }
  API.register('sharing', {
    title: 'Sharing a place',
    description: 'Links, QR codes, display links, directions, sharing less precisely, files, and labels and colours.',
    minutes: 3,
    startAt: CHRISTCHURCH,
    steps: [
      { title: 'Sharing a place',
        text: 'Everything about sharing is on the Output tab. This tour uses Cathedral Square, Christchurch. When it ends, the page and your settings go back as they were.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'The code and the link',
        text: 'Copy copies the code itself. Share URL shares a link that reopens the place exactly. Visit opens that link here.',
        before: function () { onTab('output', '#copyURLBtn'); },
        target: function () { var b = document.getElementById('copyURLBtn'); return b && b.parentNode; } },
      { title: 'As a QR code',
        text: 'Share as QR code shows the link as a QR code, with its size and how large to print it. Scanning it opens the same link.',
        before: function () { onTab('output', '#shareQRBtn'); },
        target: function () { return shown(document.getElementById('shareQRBtn')); } },
      { title: 'Less precisely',
        text: 'Tap Share less precisely. Instead of the place, the link then holds an area around it, about 100 m to 100 km across, so you can say roughly where without saying exactly where.',
        hint: 'Waiting for a tap…',
        before: function () { onTab('output', '#generaliseToggle'); },
        target: '#generaliseToggle',
        done: genOpen,
        doneText: '✓', pause: 1500 },
      { title: 'Offer directions', optional: true,
        text: 'Switched on, the recipient sees the pin, then a small panel offering directions in Google Maps, Apple Maps or another maps app. Nothing opens until they tap.',
        before: function () { onTab('output', row('shareNavMode')); },
        target: function () { return shown(row('shareNavMode')); } },
      { title: 'A display link',
        text: 'Switch on Share as display link for a clean, read-only map of the place or shape: you choose the map, whether it shows measurements, which files the viewer may download, and the zoom it opens at.',
        hint: 'Waiting for the switch…',
        before: function () { onTab('output', row('shareDisplayMode')); },
        target: function () { return row('shareDisplayMode'); },
        done: function () { var c = document.getElementById('shareDisplayMode'); return !!(c && c.checked); },
        doneText: '✓', pause: 700 },
      { title: 'What the viewer sees', optional: true,
        text: 'Choose here. The link in the box above changes as you do.',
        before: function () { onTab('output', '#displaySharePanel'); },
        target: function () { return shown(document.getElementById('displaySharePanel')); } },
      { title: 'Files',
        text: 'For other software: GPX for GPS units and apps, KML for Google Earth, GeoJSON and WKT for GIS. In the sky, CSV, DS9 and MOC files for astronomers appear here too.',
        before: function () { onTab('output', '#exportGpxBtn'); },
        target: function () { var b = document.getElementById('exportGpxBtn'); return b && b.parentNode; } },
      { title: 'Labels and colours',
        text: 'Name points and colour sides, one per line, written as in a link: lbl=0:Home names point 0; sty=s0:y,w3 draws side 0 yellow and 3 pixels wide. They travel in the link and never change where it points.',
        before: function () { onTab('output', '#annotationsInput'); },
        target: '#annotationsInput' },
      { title: 'That’s sharing',
        text: 'A link, a QR code, a display link or a file, as precise or as vague as you choose. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // 8. The sky
  function skyBtn(start) {
    return [].filter.call(document.querySelectorAll('button'), function (b) {
      return visible(b) && b.textContent.replace(/^\s+/, '').indexOf(start) === 0;
    })[0] || null;
  }
  function skyHost() { var b = skyBtn('🖼 Pictures here') || skyBtn('Earth'); var h = b; while (h && h.parentNode && h.parentNode !== document.body && !/fixed|absolute/.test(h.style.position || '') ) h = h.parentNode; return h && h !== document.body ? h : null; }
  function skyOpen() { try { return !!(global.GeosonifySkyView && global.GeosonifySkyView.isOpen && global.GeosonifySkyView.isOpen()); } catch (e) { return false; } }
  API.register('sky', {
    title: 'The sky',
    description: 'Places in the sky as codes and links, like places on Earth: Matariki’s stars named, pictures, and astronomers’ files.',
    minutes: 2,
    startAt: '?hphexd=01DA08C76E9C~d9AA1C745BB8B95D1A4F8B25B5402~dACFDD8560CD~d8F66EF94CC916E2214FEA8545E53BC70E&frame=icrs&epoch=J2000&lbl=0:Matariki&lbl=1:P%C5%8Dhutukawa&lbl=2:Tupu%C4%81nuku&lbl=3:Tupu%C4%81rangi&lbl=4:Wait%C4%AB&lbl=5:Wait%C4%81&lbl=6:Waipuna-%C4%81-rangi&lbl=7:Ururangi&lbl=8:Hiwa-i-te-rangi&sty=p0:y,w3',
    ready: function () { return skyOpen() && !!skyBtn('Earth'); },
    steps: [
      { title: 'The sky',
        text: 'Geosonify addresses the sky the way it addresses the Earth: the same kinds of codes, in the frame astronomers use (ICRS). This link holds the nine stars of Matariki. When the tour ends, the page goes back as it was.',
        primary: { label: 'Show me', action: 'next' },
        secondary: { label: 'Not now', action: 'end' } },
      { title: 'Matariki',
        text: 'The link names each star, and draws Matariki itself in yellow. Drag to look around; pinch, scroll or use + and − to zoom.',
        before: function () { tab('home'); into(skyHost(), 'start'); },
        target: skyHost },
      { title: 'Pictures here',
        text: 'Lists the observatories’ press pictures (Webb, Hubble, ESO) that cover this view, with whose they are. Choose one to see it in place on the sky. Elsewhere, sky surveys fill in.',
        before: function () { tab('home'); into(skyHost(), 'start'); },
        target: function () { return skyBtn('🖼 Pictures here'); } },
      { title: 'A point in the sky',
        text: 'Tap the sky anywhere and that point is encoded on the cards, exactly as a place on Earth is: letters, words, emoji, colours, music. Its link opens on the same point of the sky.',
        before: function () { tab('home'); into(skyHost(), 'start'); },
        target: skyHost },
      { title: 'For astronomers',
        text: 'On the Output tab, the sky adds a CSV target list, a DS9 region file, and MOCs (the cells the points lie in, or the area a shape encloses) for Aladin, MOCPy, TOPCAT or an archive.',
        before: function () { onTab('output', '#skyExportRow'); },
        target: function () { return shown(document.getElementById('skyExportRow')); } },
      { title: 'Back to Earth',
        text: 'Earth returns to the map. Sky, on the map or under Map imagery, comes back here.',
        before: function () { tab('home'); into(skyHost(), 'start'); },
        target: function () { return skyBtn('Earth'); } },
      { title: 'That’s the sky',
        text: 'Stars, cells and shapes in the sky, named, coloured and shared in a link. Done puts everything back as it was.',
        primary: { label: 'Done', action: 'end' } }
    ]
  });

  // A first visit to the plain home page: offer the introduction once. The
  // flag is set before the tour starts, so the snapshot keeps it.
  function offerOnce() {
    try {
      // The address as the page opened: link pipelines strip their parameters
      // from the address bar on load, and must not count as a plain visit.
      if (INITIAL_SEARCH || appQuery().length > 1 || localStorage.getItem('gsIntroOffered') || API.justEnded()) return;
      localStorage.setItem('gsIntroOffered', '1');
      setTimeout(function () { if (!active && !(appQuery().length > 1)) API.start('intro'); }, 1500);
    } catch (e) {}
  }
  if (RESUME) whenReady(RESUME.id, RESUME.snap);
  else if (document.readyState === 'complete') offerOnce(); else global.addEventListener('load', offerOnce);

})(typeof window !== 'undefined' ? window : this);
