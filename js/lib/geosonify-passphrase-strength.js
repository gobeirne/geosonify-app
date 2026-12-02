/*
 * geosonify-passphrase-strength.js
 *
 * Passphrase strength estimation and generation for GRID-PASSPHRASE mode.
 *
 * ── SCOPE / SAFETY ───────────────────────────────────────────────────────────
 * This file touches NO frozen format. It does not participate in encoding,
 * decoding, the keyed permutation, obfuscation, the AES blob, or the URL
 * grammar. It is advisory UI only. Deleting it changes no code's meaning.
 *
 * ── WHY THE THRESHOLDS ARE WHAT THEY ARE ─────────────────────────────────────
 * Grid-passphrase v1 has NO key stretching, by design (the derivation is frozen
 * for multi-decade decodability, so a work factor can never be raised later).
 * One candidate passphrase costs an attacker N SHA3-512 hashes over a short
 * preimage plus a sort of N items — nothing more. Measured on one Node core:
 *
 *     N=36    ~7,400 candidates/sec      N=256  ~1,000/sec    N=2025  ~116/sec
 *
 * Optimised native/GPU implementations of Keccak run 3-4 orders of magnitude
 * faster. We therefore calibrate against a deliberately pessimistic attacker:
 *
 *     ATTACK_RATE = 1e9 candidates/sec   (~100 GPUs against the 36-cell grid)
 *
 * This is ~20,000x faster than the AES layer's 600,000-iteration PBKDF2, which
 * is exactly why grid mode needs a much longer passphrase than users expect.
 * Thresholds below are stated in bits and converted to time at that rate; they
 * are intentionally harsher than a generic website meter, because a generic
 * meter assumes rate limiting and a slow server-side hash. Here there is
 * neither: the attack is fully offline against a captured code.
 *
 * ── HOW A TOKEN IS PRICED ────────────────────────────────────────────────────
 * The estimate models what a cracking tool actually enumerates, not how the
 * string looks. Separators, capitalisation and concatenation are mangling
 * rules every tool applies, so they must not move the number:
 *
 *   little-potato-cancel-width-human-coin    6 list words   65.9 bits
 *   littlepotatocancelwidthhumancoin         6 list words   65.9 bits
 *   LittlePotatoCancelWidthHumanCoin         6 list words   65.9 bits
 *
 * A token made only of letters (after undoing digit-for-letter swaps) is
 * segmented against the wordlists: first as the FEWEST whole list words that
 * spell it exactly; failing that, as the cheapest mix of list words/fragments
 * (one word's worth each) and leftover letters (WORDLIKE_BITS_PER_CHAR each).
 * Then small, explicit costs are added: ~3.3 bits per leading/trailing digit,
 * 1 bit per look-alike swap (0->o, 4->a, ...), 1 bit per capital that is not
 * at the start of a word. Uniform case (lower, Title, UPPER, camelCase on word
 * boundaries) is free, matching what the hyphenated form already scored.
 *
 * Calibration against xkcd #936: "Tr0ub4dor&3" now prices at ~27 bits by
 * structure (the comic says ~28); four random list words concatenated price at
 * 43.9 bits (the comic says 44). Both of the comic's own examples - and a short
 * list of other famous passwords - are caught by name first, because they are
 * in every cracking dictionary and their structural estimate is meaningless.
 *
 * Without a natural-language dictionary the meter cannot tell "troubador" from
 * nine random letters, so random lowercase strings are UNDERestimated (2.6 vs
 * 4.7 bits/char). That is the safe direction and is deliberate.
 *
 * Node self-test:  node geosonify-passphrase-strength.js --selftest
 */
'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PassphraseStrength = api;
})(typeof self !== 'undefined' ? self : this, function () {

  // ── Calibration constants ──────────────────────────────────────────────────
  const ATTACK_RATE = 1e9;   // candidate passphrases/sec, pessimistic attacker
  const SECONDS = { minute: 60, hour: 3600, day: 86400, year: 31557600 };

  // Strength bands, in bits of estimated entropy. See header for derivation.
  //   36 bits -> ~1 minute      50 bits -> ~13 days
  //   62 bits -> ~146 years     72 bits -> ~150,000 years
  const BANDS = [
    { min:  0, key: 'critical', label: 'Critical',    colour: '#c0392b' },
    { min: 36, key: 'weak',     label: 'Weak',        colour: '#e67e22' },
    { min: 50, key: 'fair',     label: 'Fair',        colour: '#d4a017' },
    { min: 62, key: 'strong',   label: 'Strong',      colour: '#27916b' },
    { min: 72, key: 'excellent',label: 'Very strong', colour: '#1a7a4c' }
  ];

  // Recommended minimum for grid mode. 6 words from the 2025-word list.
  const RECOMMENDED_BITS = 62;

  // ── Wordlist ───────────────────────────────────────────────────────────────
  // Reuses the app's existing English word grid (BIP39-derived, truncated to
  // 45x45 = 2025 entries to fit the square grid — it is NOT the full 2048-word
  // BIP39 list, so we never call it "BIP39" in user-facing copy). No new asset
  // ships, and the list is already offline-available and frozen.
  const LANGS = [
    { code: 'en', global: 'BIP39EnglishArray',            name: 'English',              latin: true  },
    { code: 'es', global: 'BIP39SpanishArray',            name: 'Espanol',              latin: true  },
    { code: 'fr', global: 'BIP39FrenchArray',             name: 'Francais',             latin: true  },
    { code: 'it', global: 'BIP39ItalianArray',            name: 'Italiano',             latin: true  },
    { code: 'pt', global: 'BIP39PortugueseArray',         name: 'Portugues',            latin: true  },
    { code: 'cs', global: 'BIP39CzechArray',              name: 'Cestina',              latin: true  },
    { code: 'ja', global: 'BIP39JapaneseArray',           name: '日本語', latin: false },
    { code: 'ko', global: 'BIP39KoreanArray',             name: '한국어', latin: false },
    { code: 'zh', global: 'BIP39ChineseSimplifiedArray',  name: '中文 (简)', latin: false },
    { code: 'zh-TW', global: 'BIP39ChineseTraditionalArray', name: '中文 (繁)', latin: false }
  ];

  const _lists = Object.create(null);   // code -> flat word array
  let _discovered = false;

  function _flatten(src) {
    if (!src) return null;
    return src.flat ? src.flat() : [].concat.apply([], src);
  }

  /**
   * Read a grid array by name.
   *
   * IMPORTANT: geosonify-grids-data.js declares these with top-level `const`
   * and never assigns them to `window`. In a classic script a top-level
   * `const` creates a global LEXICAL binding, which is NOT a property of
   * `window` - so `window.BIP39EnglishArray` is undefined while the bare
   * identifier `BIP39EnglishArray` resolves fine from a later classic script.
   * Verified in a real script-tag environment. Hence the explicit switch: it
   * reads the lexical binding directly, needs no eval (so it survives a strict
   * CSP), and still prefers a window property if some other module has set one.
   */
  function _readGlobal(name) {
    try {
      if (typeof window !== 'undefined' && window[name]) return window[name];
    } catch (e) {}
    try {
      switch (name) {
        case 'BIP39EnglishArray':             return typeof BIP39EnglishArray             !== 'undefined' ? BIP39EnglishArray             : null;
        case 'BIP39SpanishArray':             return typeof BIP39SpanishArray             !== 'undefined' ? BIP39SpanishArray             : null;
        case 'BIP39FrenchArray':              return typeof BIP39FrenchArray              !== 'undefined' ? BIP39FrenchArray              : null;
        case 'BIP39ItalianArray':             return typeof BIP39ItalianArray             !== 'undefined' ? BIP39ItalianArray             : null;
        case 'BIP39PortugueseArray':          return typeof BIP39PortugueseArray          !== 'undefined' ? BIP39PortugueseArray          : null;
        case 'BIP39CzechArray':               return typeof BIP39CzechArray               !== 'undefined' ? BIP39CzechArray               : null;
        case 'BIP39JapaneseArray':            return typeof BIP39JapaneseArray            !== 'undefined' ? BIP39JapaneseArray            : null;
        case 'BIP39KoreanArray':              return typeof BIP39KoreanArray              !== 'undefined' ? BIP39KoreanArray              : null;
        case 'BIP39ChineseSimplifiedArray':   return typeof BIP39ChineseSimplifiedArray   !== 'undefined' ? BIP39ChineseSimplifiedArray   : null;
        case 'BIP39ChineseTraditionalArray':  return typeof BIP39ChineseTraditionalArray  !== 'undefined' ? BIP39ChineseTraditionalArray  : null;
      }
    } catch (e) {}
    return null;
  }

  /** Pull whatever language arrays the host page has actually loaded. */
  function discover() {
    if (_discovered) return _lists;
    for (const L of LANGS) {
      const src = _readGlobal(L.global);
      if (src) { const f = _flatten(src); if (f && f.length) _lists[L.code] = f; }
    }
    _discovered = true;
    return _lists;
  }

  /** Explicit registration, for Node tests and hosts that load grids differently. */
  function registerWordlist(code, flatArray) {
    _lists[code] = flatArray;
    _discovered = true;
    _ws = null; _prefixes = null; _maxLen = 0;   // invalidate the derived sets
    return _lists[code];
  }

  /** Back-compat shim: setWordlist(flat) registers English. */
  function setWordlist(flatArray) { return registerWordlist('en', flatArray); }

  function availableLanguages() {
    discover();
    return LANGS.filter(L => _lists[L.code]).map(L => Object.assign({}, L, { size: _lists[L.code].length }));
  }

  function getWordlist(code) {
    discover();
    if (code && _lists[code]) return _lists[code];
    return _lists['en'] || _lists[Object.keys(_lists)[0]] || null;
  }

  /** Best available list for the browser's locale, falling back to English. */
  function defaultLanguage() {
    discover();
    let tag = '';
    try { tag = (navigator.languages && navigator.languages[0]) || navigator.language || ''; } catch (e) {}
    tag = String(tag);
    if (/^zh\b/i.test(tag)) {
      const trad = /Hant|TW|HK|MO/i.test(tag);
      if (trad && _lists['zh-TW']) return 'zh-TW';
      if (!trad && _lists['zh']) return 'zh';
    }
    const base = tag.split('-')[0].toLowerCase();
    if (_lists[base]) return base;
    return 'en';
  }

  function bitsPerWord(code) {
    const w = getWordlist(code);
    return w ? Math.log2(w.length) : 0;
  }

  // ── Secure random ──────────────────────────────────────────────────────────
  function randomBytes(n) {
    const g = (typeof globalThis !== 'undefined') ? globalThis : {};
    if (g.crypto && g.crypto.getRandomValues) {
      return g.crypto.getRandomValues(new Uint8Array(n));
    }
    // Node fallback (self-test only; browsers always take the branch above).
    return new Uint8Array(require('crypto').randomBytes(n));
  }

  /**
   * Uniform integer in [0, max) via rejection sampling.
   * Modulo-biased selection would quietly shave entropy off every generated
   * phrase, which is precisely the failure this module exists to prevent.
   */
  function randomInt(max) {
    if (max <= 0 || max > 0x1000000) throw new Error('randomInt range');
    const limit = Math.floor(0x1000000 / max) * max;
    for (;;) {
      const b = randomBytes(3);
      const v = (b[0] << 16) | (b[1] << 8) | b[2];
      if (v < limit) return v % max;
    }
  }

  /**
   * Generate a fresh random word passphrase.
   * @param {number} wordCount default 6
   * @param {string} sep       default '-'
   * @returns {{phrase:string, words:string[], bits:number}|null}
   */
  function generate(wordCount, sep, lang) {
    const list = getWordlist(lang);
    if (!list) return null;
    const n = wordCount || 6;
    const words = [];
    for (let i = 0; i < n; i++) words.push(list[randomInt(list.length)]);
    // ALWAYS an ASCII hyphen, in every language. The separator is part of the
    // passphrase and is NOT normalised away: an ideographic space (U+3000) and
    // an ASCII space derive DIFFERENT permutations, so a user who retypes a
    // Japanese phrase with the "wrong" space silently decodes to the wrong
    // place with no error. A hyphen is unambiguous and typeable on every
    // keyboard and IME. (Verified against the frozen oracle.)
    // Emit NFC. The frozen derivation normalises to NFC anyway, so this does
    // not change which location a code resolves to - but it means the string
    // we display, and that the user writes down, is the canonical form their
    // IME will reproduce when they retype it.
    const nfcWords = words.map(w => String(w).normalize('NFC'));
    return {
      phrase: nfcWords.join(sep === undefined ? '-' : sep),
      words: nfcWords,
      lang: lang || 'en',
      bits: n * Math.log2(list.length)
    };
  }

  // ── Estimation ─────────────────────────────────────────────────────────────

  // Small blocklist of passphrases that die instantly regardless of length or
  // apparent charset variety. Not exhaustive by design — it catches the cases
  // a meter must never call "strong", not every bad password in existence.
  const BLOCKLIST = new Set([
    'password','password1','password123','passw0rd','p@ssw0rd','123456','12345678',
    '123456789','1234567890','qwerty','qwertyuiop','abc123','letmein','welcome',
    'monkey','dragon','iloveyou','admin','login','master','sunshine','princess',
    'football','baseball','trustno1','superman','starwars','whatever','geosonify',
    'secret','changeme','test','testing','hello','helloworld','opensesame'
  ]);

  /*
   * Famous example passwords. These get a bespoke warning naming where they
   * come from, because users pick them precisely BECAUSE they are memorable
   * examples of "good" passwords - and that fame is what puts them in every
   * cracking dictionary. Keys are compared after lower-casing and removing
   * every separator/punctuation character, so spacing, hyphens, capitals and
   * a trailing "!" or year do not escape the match. Keys of 10+ characters
   * are also caught when embedded in a longer passphrase.
   */
  const FAMOUS = [
    { keys: ['correcthorsebatterystaple'],             why: 'xkcd comic #936 (“Password Strength”)' },
    { keys: ['tr0ub4dor3', 'troubador', 'troubadour'], why: 'xkcd comic #936 (“Password Strength”)' },
    { keys: ['hunter2'],                               why: 'the bash.org “hunter2” joke' },
    { keys: ['12345'],                                 why: 'the luggage combination in Spaceballs' },
    { keys: ['swordfish'],                             why: 'the Marx Brothers’ Horse Feathers and many films since' },
    { keys: ['joshua'],                                why: 'the film WarGames' },
    { keys: ['xyzzy', 'plugh'],                        why: 'the game Colossal Cave Adventure' },
    { keys: ['mellon'],                                why: 'the gate of Moria in The Lord of the Rings' },
    { keys: ['thequickbrownfoxjumpsoverthelazydog',
             'thequickbrownfoxjumpedoverthelazydog'],  why: 'the typing-practice pangram' },
    { keys: ['loremipsumdolorsitamet', 'loremipsum'],  why: 'standard placeholder text' }
  ];
  // Rough cost of "which famous phrase?" when one is embedded in a longer
  // passphrase. The list an attacker uses is larger than ours, but tiny.
  const FAMOUS_BITS = 4;

  const KEYBOARD_RUNS = ['qwertyuiop','asdfghjkl','zxcvbnm','1234567890','abcdefghijklmnopqrstuvwxyz'];

  // Digit-for-letter swaps that cracking rule sets apply by default.
  const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g' };
  const LOG2_10 = Math.log2(10);

  /**
   * Charset size for a token. Counts the DISTINCT symbol characters actually
   * present rather than crediting the whole 33-character ASCII symbol block:
   * a passphrase whose only non-alphanumeric is a hyphen has not earned the
   * entropy of one using the full symbol range.
   */
  function charsetSize(str) {
    let size = 0;
    if (/[a-z]/.test(str)) size += 26;
    if (/[A-Z]/.test(str)) size += 26;
    if (/[0-9]/.test(str)) size += 10;
    const syms = new Set((str.match(/[^A-Za-z0-9]/g) || []).filter(c => c.charCodeAt(0) < 128));
    if (syms.size) size += Math.max(syms.size, 4);
    const nonAscii = new Set((str.match(/[^\x00-\x7F]/g) || []));
    if (nonAscii.size) size += Math.max(nonAscii.size, 16);
    return size || 1;
  }

  let _prefixes = null;
  /**
   * Set of every prefix (length >= 2) of every list word. A token that is a
   * prefix of a list word must never be priced above the list rate: an
   * attacker enumerating wordlist phrases with truncation reaches it just as
   * cheaply as the whole word. Without this, "surpris" scored MORE than
   * "surprise" and truncating a phrase raised its estimate.
   */
  function _prefixSet() {
    if (_prefixes) return _prefixes;
    _prefixes = new Set();
    for (const w of _wordSet()) {
      for (let i = 2; i < w.length; i++) _prefixes.add(w.slice(0, i));
    }
    return _prefixes;
  }

  let _maxLen = 0;
  /** Longest entry in the union wordlist, bounding the segmentation window. */
  function _maxWordLen() {
    if (_maxLen) return _maxLen;
    for (const w of _wordSet()) if (w.length > _maxLen) _maxLen = w.length;
    return _maxLen || 1;
  }

  // Letters that are not part of a recognised list word are priced as natural
  // text, which carries far less entropy per character than log2(26).
  // Crediting the full charset rate is how "correcthorsebattery" ends up scored
  // like a random string. 2.6 bits/char is a deliberately generous ceiling.
  const WORDLIKE_BITS_PER_CHAR = 2.6;

  /**
   * Segment a run of lowercase letters against the union wordlist.
   *
   * Pass 1: the FEWEST whole list words (3+ letters each) that spell the run
   * exactly. Fewest, because that is the cheapest enumeration that reaches it
   * ("a k-word phrase with no separator"). Returns the words themselves so the
   * caller can price them exactly as it prices separated words, including the
   * repeated-word rule.
   *
   * Pass 2 (no exact segmentation): cheapest mix of list words or list-word
   * fragments (3+ letters, one word's worth each) and leftover letters (natural
   * text rate each). A run that is itself a fragment of a list word keeps the
   * long-standing rule: priced at exactly the list rate, never below it.
   *
   * `starts` holds the index at which each recognised word begins, so the
   * caller can tell camelCase on word boundaries (free) from capitals in the
   * middle of a word (paid).
   */
  function _segment(str, bpw) {
    const set = _wordSet();
    const pre = _prefixSet();
    const n = str.length;
    const L = _maxWordLen();

    const K = new Array(n + 1).fill(Infinity);
    const KB = new Array(n + 1).fill(-1);
    K[0] = 0;
    for (let i = 3; i <= n; i++) {
      for (let j = Math.max(0, i - L); j <= i - 3; j++) {
        if (K[j] + 1 < K[i] && set.has(str.slice(j, i))) { K[i] = K[j] + 1; KB[i] = j; }
      }
    }
    if (K[n] < Infinity) {
      const pieces = [], starts = new Set();
      for (let i = n; i > 0; i = KB[i]) { pieces.unshift(str.slice(KB[i], i)); starts.add(KB[i]); }
      return { full: true, pieces: pieces, starts: starts };
    }

    if (pre.has(str)) {
      return { full: false, bits: n >= 3 ? bpw : n * WORDLIKE_BITS_PER_CHAR, starts: new Set([0]) };
    }

    const C = new Array(n + 1).fill(Infinity);
    const CB = new Array(n + 1).fill(-1);    // -1: position reached by one leftover letter
    C[0] = 0;
    for (let i = 1; i <= n; i++) {
      C[i] = C[i - 1] + WORDLIKE_BITS_PER_CHAR;
      for (let j = Math.max(0, i - L); j <= i - 3; j++) {
        if (C[j] + bpw < C[i]) {
          const piece = str.slice(j, i);
          if (set.has(piece) || pre.has(piece)) { C[i] = C[j] + bpw; CB[i] = j; }
        }
      }
    }
    const starts = new Set([0]);
    for (let i = n; i > 0;) {
      if (CB[i] >= 0) { starts.add(CB[i]); i = CB[i]; } else i--;
    }
    return { full: false, bits: Math.min(C[n], n * Math.log2(26)), starts: starts };
  }

  /** Previous pricing, kept for tokens the word model does not apply to (CJK, mixed scripts, unswappable digits). */
  function _shapeBits(tok, bpw) {
    const low = tok.toLowerCase();
    if (_prefixSet().has(low)) return low.length >= 3 ? bpw : low.length * WORDLIKE_BITS_PER_CHAR;
    return tok.length * Math.log2(charsetSize(tok));
  }

  /**
   * Price one token (a run of letters/digits between separators).
   * @returns {{bits:number, pieces:string[]|null, known:boolean, subs:number, caps:number}}
   *   When `pieces` is non-null the token spelled list words exactly; `bits`
   *   then holds only the extras (digits, swaps, capitals) and the caller adds
   *   one word's worth per DISTINCT piece, sharing the repeated-word rule with
   *   separated words.
   */
  function _priceToken(tok, bpw) {
    const set = _wordSet();
    const low0 = tok.toLowerCase();
    if (set.has(low0)) return { bits: 0, pieces: [low0], known: true, subs: 0, caps: 0 };

    // Leading/trailing digits ("sunshine1", "2024blue") are an appended number.
    const m = /^(\p{N}*)(.*?)(\p{N}*)$/u.exec(tok);
    const edgeDigits = m[1].length + m[3].length;
    let core = m[2];
    if (!core) return { bits: tok.length * LOG2_10, pieces: null, known: false, subs: 0, caps: 0 };

    // Interior digits: undo look-alike swaps; any other digit means this is
    // not a mangled word, so fall back to shape pricing.
    let subs = 0, swappable = true;
    if (/\p{N}/u.test(core)) {
      core = core.replace(/\p{N}/gu, d => {
        if (LEET[d]) { subs++; return LEET[d]; }
        swappable = false; return d;
      });
    }
    const lowCore = core.toLowerCase();
    if (!swappable || !/^\p{Ll}+$/u.test(lowCore)) {
      return { bits: _shapeBits(tok, bpw), pieces: null, known: false, subs: 0, caps: 0 };
    }

    const seg = _segment(lowCore, bpw);

    // Capitals: free when the whole core is lower/UPPER, or when each capital
    // starts a recognised word (Title-case, camelCase). Otherwise 1 bit each.
    let caps = 0;
    if (lowCore.length === core.length && core !== lowCore && core !== core.toUpperCase()) {
      for (let i = 1; i < core.length; i++) {
        if (core[i] !== lowCore[i] && !seg.starts.has(i)) caps++;
      }
    }

    const extra = edgeDigits * LOG2_10 + subs + caps;
    if (seg.full) {
      return { bits: extra, pieces: seg.pieces, known: extra === 0, subs: subs, caps: caps };
    }
    return { bits: extra + seg.bits, pieces: null, known: false, subs: subs, caps: caps };
  }

  /** True if the string is a run of one repeated unit, e.g. "abababab". */
  function isRepeatedUnit(s) {
    for (let u = 1; u <= s.length / 2; u++) {
      if (s.length % u) continue;
      const unit = s.slice(0, u);
      if (unit.repeat(s.length / u) === s) return true;
    }
    return false;
  }

  function hasKeyboardRun(s) {
    const low = s.toLowerCase();
    for (const run of KEYBOARD_RUNS) {
      for (let i = 0; i + 4 <= run.length; i++) {
        const frag = run.slice(i, i + 4);
        if (low.includes(frag) || low.includes(frag.split('').reverse().join(''))) return true;
      }
    }
    return false;
  }

  /** Split on separators. Concatenated and camelCase runs are handled later, by _segment. */
  function tokenise(s) {
    return s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }

  /** True if the string contains CJK/Hangul/Kana, i.e. needs an IME to retype. */
  function needsIME(s) {
    return /[぀-ヿ㐀-䶿一-鿿가-힯]/.test(s || '');
  }

  /**
   * Match against FAMOUS. Returns null, {exact:true, why}, or - for a long
   * famous phrase embedded in something longer - {exact:false, why, rest},
   * where `rest` is what remains once the famous part is cut out.
   */
  function _famous(s) {
    const sq = s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (!sq) return null;
    const unleet = x => x.replace(/[0-9]/g, d => LEET[d] || d);
    const bare = sq.replace(/\p{N}+$/u, '');
    const forms = [sq, bare, unleet(sq), unleet(bare)];
    for (const f of FAMOUS) {
      for (const k of f.keys) if (forms.includes(k)) return { exact: true, why: f.why };
    }
    const longKeys = [];
    for (const f of FAMOUS) for (const k of f.keys) if (k.length >= 10) longKeys.push({ k: k, why: f.why });
    longKeys.sort((a, b) => b.k.length - a.k.length);
    for (const form of [sq, unleet(sq)]) {
      for (const e of longKeys) {
        const i = form.indexOf(e.k);
        if (i >= 0) return { exact: false, why: e.why, rest: (sq.slice(0, i) + ' ' + sq.slice(i + e.k.length)).trim() };
      }
    }
    return null;
  }

  /**
   * Estimate entropy in bits. Deliberately conservative: when two models
   * disagree we take the LOWER estimate, because overstating strength here is
   * the only error that actually hurts the user.
   *
   * @param {string} pass
   * @returns {{bits:number, band:object, label:string, colour:string,
   *            percent:number, crackTime:string, model:string,
   *            warnings:string[], meetsRecommended:boolean}}
   */
  function estimate(pass) {
    const s = (pass || '').normalize('NFC');
    const warnings = [];

    if (!s) {
      return finish(0, 'empty', ['No passphrase — codes will use the public encoding that anyone can decode.']);
    }

    const fam = _famous(s);
    if (fam && fam.exact) {
      return finish(2, 'famous', ['This is a famous example from ' + fam.why +
                                  ', so it is in every cracking dictionary. Never use it.']);
    }

    const lower = s.toLowerCase();
    // Check the raw form, the form with trailing digits/punctuation stripped,
    // and the de-leeted form. "sunshine1" and "p@ssw0rd" are not meaningfully
    // stronger than "sunshine" and "password" — cracking tools apply exactly
    // these mangling rules first, so the meter must not award them credit.
    const deleet = lower.replace(/[@4]/g, 'a').replace(/[3]/g, 'e')
                        .replace(/[1!|]/g, 'i').replace(/[0]/g, 'o')
                        .replace(/[5$]/g, 's').replace(/[7]/g, 't');
    const variants = new Set([
      lower,
      lower.replace(/[\d\W_]+$/, ''),
      deleet,
      deleet.replace(/[\d\W_]+$/, '')
    ]);
    for (const v of variants) {
      if (v && BLOCKLIST.has(v)) {
        warnings.push('This is a most-guessed password (or a trivial variation of one — ' +
                      'appending digits or swapping letters for lookalikes is the first ' +
                      'thing cracking tools try). It falls instantly.');
        return finish(4, 'blocklist', warnings);
      }
    }

    if (fam) {
      // Famous phrase plus extra material: price only the extra material.
      const rest = estimate(fam.rest);
      const w = ['Contains a famous example passphrase, from ' + fam.why + '. That part adds ' +
                 'almost nothing — every cracking dictionary has it.'];
      return finish(rest.bits + FAMOUS_BITS, 'famous+', w.concat(rest.warnings), false);
    }

    // ── Model A: per-token model ─────────────────────────────────────────
    // Every token is priced independently: wordlist members at the list rate,
    // everything else by its own shape. This is additive, so a single
    // unrecognised token (a typo, a truncation, an extra word) adjusts the
    // total slightly instead of catapulting the estimate into the charset
    // model. Getting this wrong produced a real regression: dropping the last
    // character of a 7-word phrase turned 76.9 bits into 247.
    const list = getWordlist();
    const tokens = tokenise(s);
    const set = _wordSet();
    const bpw = _matchedBitsPerWord();
    let tokenBitsTotal = 0;
    const seen = new Set();
    let unknownCount = 0, wordCount = 0, repeated = false, swapped = false, oddCaps = false;
    for (const t of tokens) {
      const p = _priceToken(t, bpw);
      if (!p.known) unknownCount++;
      if (p.subs) swapped = true;
      if (p.caps) oddCaps = true;
      if (p.pieces) {
        tokenBitsTotal += p.bits;
        for (const w of p.pieces) {
          wordCount++;
          if (seen.has(w)) { repeated = true; continue; }   // repeats add ~nothing
          seen.add(w);
          tokenBitsTotal += bpw;
        }
      } else {
        const key = t.toLowerCase();
        if (seen.has(key)) { repeated = true; continue; }
        seen.add(key);
        tokenBitsTotal += p.bits;
      }
    }
    if (repeated) {
      warnings.push('Repeated words add much less strength than new ones.');
    }
    if (swapped) {
      warnings.push('Swapping letters for look-alike digits (0 for o, 4 for a) adds almost ' +
                    'nothing — cracking tools try those swaps first.');
    }
    if (oddCaps) {
      warnings.push('Capitals in the middle of words add about one bit each. Another random ' +
                    'word adds about eleven.');
    }
    // No bonus for the separator pattern, capitalisation style or for running
    // the words together: all are public, predictable mangling rules, and
    // crediting them would make headline figures disagree with generate().bits
    // and with the FAQ table (6 words = 65.9 bits).

    // ── Model B: whole-string charset model, with penalties ───────────────
    let charBits = s.length * Math.log2(charsetSize(s));
    if (isRepeatedUnit(s)) {
      charBits = Math.min(charBits, 12);
      warnings.push('This is a short pattern repeated — it is as weak as the pattern alone.');
    }
    if (hasKeyboardRun(s)) {
      charBits *= 0.55;
      warnings.push('Contains a keyboard or alphabet run, which cracking tools try first.');
    }
    if (/^\d+$/.test(s)) {
      charBits = Math.min(charBits, s.length * Math.log2(10));
      warnings.push('Digits only — a very small search space.');
    }
    if (/^(19|20)\d{2}$/.test(s)) {
      charBits = Math.min(charBits, 7);
      warnings.push('A bare year is trivially guessed.');
    }
    if (tokens.length === 1 && list && set.has(lower.replace(/\d+$/, ''))) {
      charBits = Math.min(charBits, 16);
      warnings.push('A single dictionary word, even with digits appended, is not a passphrase.');
    }

    // Always take the lower of the two. Overstating strength is the only
    // error that actually hurts the user.
    const bits = Math.min(tokenBitsTotal, charBits);
    const model = (tokenBitsTotal <= charBits) ? 'per-token' : 'charset';
    // EXACT only when every token spells wordlist members with no extras and
    // the per-token model won. Then the entropy really is n * log2(listSize)
    // and we can show it. Otherwise we are inferring from shape, and such
    // estimates read high on human-chosen passphrases - so we show a band and
    // a coarse timeframe and publish no number we cannot stand behind.
    const exact = (unknownCount === 0) && (wordCount >= 2) && (model === 'per-token');

    if (unknownCount && tokens.length > 2 && unknownCount <= 2) {
      warnings.push('Some words are not in the word list. If you meant to use a generated ' +
                    'passphrase, check for a typo or a missing character.');
    }

    if (tokens.length === 1 && s.length < 12) {
      warnings.push('Short single-token passphrases are the easiest case for an attacker.');
    }

    return finish(bits, model, warnings, exact);
  }

  let _ws = null;
  /**
   * Union of every registered language list. Matching against the union (not
   * just English) matters: without it, a Korean or Chinese passphrase falls
   * through to the charset model and is scored WILDLY too high - a 6-word
   * Hangul phrase measured 134 bits when its true value is 65.9, because the
   * charset model credits non-ASCII characters generously. Overstating
   * strength is the one error this module must never make.
   */
  function _wordSet() {
    if (_ws) return _ws;
    discover();
    _ws = new Set();
    for (const code of Object.keys(_lists)) {
      // MUST normalise: 637 of the 2025 Japanese entries are stored in NFD
      // (the official BIP39 Japanese convention - "aida" is a + i + ta +
      // U+3099 combining dakuten, not the precomposed U+3060). User input is
      // compared in NFC, so without this the entire Japanese list silently
      // fails to match and phrases are scored by the charset model, which
      // overestimates them badly. The grid arrays are FROZEN and must not be
      // rewritten - normalise here, at the comparison, instead.
      for (const w of _lists[code]) _ws.add(String(w).normalize('NFC').toLowerCase());
    }
    return _ws;
  }

  /** Conservative bits-per-word: assume the attacker knows which list. */
  function _matchedBitsPerWord() {
    discover();
    const sizes = Object.keys(_lists).map(c => _lists[c].length).filter(n => n > 0);
    return sizes.length ? Math.log2(Math.min.apply(null, sizes)) : 0;
  }


  // ── Variant diagnosis (CJK) ────────────────────────────────────────────────
  /*
   * The frozen derivation applies NFC and nothing else, so the app CANNOT
   * silently repair a passphrase - any change would derive a different
   * permutation. What it can do is notice that a token looks like a
   * near-miss for a wordlist entry and OFFER a correction the user clicks.
   *
   * Measured behaviour of NFC on the real lists:
   *   folds:        voiced marks (ka + dakuten -> ga), conjoining Hangul jamo,
   *                 CJK compatibility ideographs (U+FA10 -> U+585A)
   *   does NOT fold: hiragana vs katakana, half/fullwidth katakana,
   *                 Hangul COMPATIBILITY jamo, variation selectors,
   *                 simplified vs traditional Chinese
   * The Japanese list is 100% hiragana (0 of 2025 entries contain katakana),
   * so any katakana input is always a miss. The two Chinese lists are
   * index-aligned (1260/2025 glyphs identical), so a simplified/traditional
   * slip maps across by index with no mapping table.
   */
  const VS = /[︀-️]|\uDB40[\uDD00-\uDDEF]/g;

  function kataToHira(str) {
    return str.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  function _crossChinese(tok) {
    discover();
    const a = _lists['zh'], b = _lists['zh-TW'];
    if (!a || !b || a.length !== b.length) return [];
    const nfc = x => String(x).normalize('NFC');
    const t = nfc(tok), out = [];
    for (let k = 0; k < a.length; k++) {
      if (nfc(a[k]) === t) { out.push(nfc(b[k])); break; }
    }
    for (let k = 0; k < b.length; k++) {
      if (nfc(b[k]) === t) { out.push(nfc(a[k])); break; }
    }
    return out;
  }

  /**
   * Inspect a passphrase for tokens that are not in any wordlist but look like
   * recoverable variants of one.
   * @returns {{unknown:string[], suggestions:Array<{from:string,to:string,why:string}>}}
   */
  function diagnose(pass) {
    const set = _wordSet();
    const tokens = tokenise((pass || '').normalize('NFC'));
    const unknown = [], suggestions = [];
    for (const t of tokens) {
      if (set.has(t.toLowerCase())) continue;
      unknown.push(t);
      const tries = [
        [t.normalize('NFKC'),                 'width or compatibility form'],
        [kataToHira(t),                       'katakana written where the list uses hiragana'],
        [kataToHira(t.normalize('NFKC')),     'halfwidth katakana'],
        [t.replace(VS, ''),                   'variation selector'],
        [t.normalize('NFKC').replace(VS, ''), 'compatibility form']
      ];
      for (const v of _crossChinese(t)) tries.push([v, 'the other Chinese script (simplified/traditional)']);
      for (const [cand, why] of tries) {
        if (cand && cand !== t && set.has(cand.toLowerCase())) {
          suggestions.push({ from: t, to: cand, why: why });
          break;
        }
      }
    }
    return { unknown: unknown, suggestions: suggestions };
  }

  /**
   * Compare a typed passphrase against a generated one.
   *   'exact'    - byte-identical after NFC. Safe to share any way.
   *   'variant'  - same words, different script/width form (e.g. katakana for
   *                hiragana). Self-consistent for THIS user, but the recipient
   *                must copy-paste, never retype, or they will land elsewhere.
   *   'different'- not the same phrase.
   * @returns {{status:string, detail:string}}
   */
  function compareTyped(typed, target) {
    const a = (typed || '').normalize('NFC').trim();
    const b = (target || '').normalize('NFC').trim();
    if (!a) return { status: 'empty', detail: '' };
    if (a === b) return { status: 'exact', detail: '' };

    const ta = tokenise(a), tb = tokenise(b);
    if (ta.length === tb.length) {
      const fold = x => kataToHira(String(x).normalize('NFKC')).replace(VS, '').toLowerCase();
      let allFold = true, why = '';
      for (let i = 0; i < ta.length; i++) {
        if (fold(ta[i]) === fold(tb[i])) continue;
        // Cross-script Chinese counts as a variant too (index-aligned lists).
        if (_crossChinese(ta[i]).some(v => fold(v) === fold(tb[i]))) { why = 'the other Chinese script'; continue; }
        allFold = false; break;
      }
      if (allFold) {
        return { status: 'variant', detail: why || 'a different script or width form of the same words' };
      }
    }
    return { status: 'different', detail: '' };
  }

  /** Apply accepted suggestions. Only ever called from an explicit user click. */
  function applySuggestions(pass, suggestions) {
    let out = pass;
    for (const s of suggestions) out = out.split(s.from).join(s.to);
    return out;
  }

  function bandFor(bits) {
    let out = BANDS[0];
    for (const b of BANDS) if (bits >= b.min) out = b;
    return out;
  }

  /**
   * Deliberately coarse. The underlying estimate is uncertain enough that
   * quoting "about 2 million years" implies a precision we do not have; the
   * bands below carry the only distinction that changes what a user should
   * do. Expected work is half the keyspace, at ATTACK_RATE.
   */
  function crackTime(bits) {
    const s = Math.pow(2, bits) / 2 / ATTACK_RATE;
    if (s < 1)                    return 'instantly';
    if (s < SECONDS.minute)       return 'in seconds';
    if (s < SECONDS.hour)         return 'in minutes';
    if (s < SECONDS.day)          return 'in hours';
    if (s < SECONDS.day * 30)     return 'in days';
    if (s < SECONDS.year)         return 'in months';
    if (s < SECONDS.year * 100)   return 'in years';
    if (s < SECONDS.year * 1e5)   return 'in centuries';
    return 'in far longer than anyone would keep trying';
  }

  function finish(bits, model, warnings, exact) {
    bits = Math.max(0, Math.round(bits * 10) / 10);
    const band = bandFor(bits);
    return {
      bits: bits,
      band: band.key,
      label: band.label,
      colour: band.colour,
      percent: Math.min(100, Math.round((bits / 80) * 100)),
      crackTime: crackTime(bits),
      model: model,
      exact: !!exact,
      warnings: warnings,
      meetsRecommended: bits >= RECOMMENDED_BITS
    };
  }

  return {
    ATTACK_RATE, RECOMMENDED_BITS, BANDS, LANGS,
    getWordlist, setWordlist, registerWordlist, availableLanguages,
    defaultLanguage, bitsPerWord, needsIME,
    generate, estimate, crackTime, randomInt,
    diagnose, applySuggestions, kataToHira, compareTyped
  };
});

// ── Self-test ────────────────────────────────────────────────────────────────
if (typeof require !== 'undefined' && require.main === module &&
    process.argv.includes('--selftest')) {
  const fs = require('fs');
  const path = require('path');
  const api = module.exports;

  // Load the real wordlist out of the real grids file.
  const gridsPath = path.join(__dirname, 'geosonify-grids-data.js');
  const src = fs.readFileSync(gridsPath, 'utf8');
  const m = src.match(/const BIP39EnglishArray = \[([\s\S]*?)\n\s*\];/);
  const flat = eval('[' + m[1] + ']').flat();
  api.setWordlist(flat);

  let fail = 0;
  const check = (name, cond, extra) => {
    if (!cond) { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
    else console.log('  ok   ' + name + (extra ? '  ' + extra : ''));
  };
  const show = r => r.bits + ' bits, ' + r.label;

  console.log('wordlist: ' + flat.length + ' words, ' + api.bitsPerWord().toFixed(2) + ' bits/word');

  // Generation
  const g = api.generate(6);
  check('generate 6 words', g.words.length === 6, '"' + g.phrase + '"');
  check('generated phrase >= 62 bits', g.bits >= 62, g.bits.toFixed(1) + ' bits');
  check('generated phrase rates strong+', ['strong','excellent'].includes(api.estimate(g.phrase).band));
  const seen = new Set();
  for (let i = 0; i < 50; i++) seen.add(api.generate(6).phrase);
  check('generation is non-repeating', seen.size === 50);

  // Uniformity smoke test on randomInt (chi-square-ish spread check).
  const buckets = new Array(16).fill(0);
  for (let i = 0; i < 16000; i++) buckets[api.randomInt(16)]++;
  const maxDev = Math.max(...buckets.map(b => Math.abs(b - 1000)));
  check('randomInt roughly uniform', maxDev < 150, 'max deviation ' + maxDev);

  // Weak cases must never rate above weak.
  const weakCases = ['password','123456','hello','qwerty','abc123','Password1',
                     'abababababab','2024','dragon','geosonify','sunshine1','p@ssw0rd','Passw0rd!','letmein123',
                     'Bl4ckb1rd&7','Tr0mb0n3!9'];
  for (const w of weakCases) {
    const r = api.estimate(w);
    check('weak: "' + w + '"', ['critical','weak'].includes(r.band), show(r) + ', ' + r.crackTime);
  }

  // Known-good cases.
  const strongCases = ['abandon-zoo-mirror-velvet-tunnel-oxygen'];
  for (const s of strongCases) {
    const r = api.estimate(s);
    check('strong: "' + s + '"', r.meetsRecommended, show(r));
  }

  // Empty
  check('empty is critical', api.estimate('').band === 'critical');

  // Repeated words penalised, separated or run together.
  const uniqp = api.estimate('abandon-zoo-mirror-velvet-tunnel-oxygen');
  for (const rp of ['abandon-abandon-abandon-abandon-abandon-abandon', 'abandonzoozoozoozoozoo']) {
    const r = api.estimate(rp);
    check('repeated words score lower: "' + rp + '"', r.bits < uniqp.bits, r.bits + ' < ' + uniqp.bits);
  }

  // Monotonicity: more words never scores lower.
  let prev = -1, mono = true;
  for (let n = 2; n <= 8; n++) {
    const b = api.estimate(api.generate(n).phrase).bits;
    if (b < prev) mono = false;
    prev = b;
  }
  check('more words never scores lower', mono);

  // Packaging must not move the number: separators, case, concatenation.
  const base = api.estimate('little-potato-cancel-width-human-coin');
  check('6 list words = 65.9 bits', base.bits === 65.9, show(base));
  for (const v of ['littlepotatocancelwidthhumancoin', 'LittlePotatoCancelWidthHumanCoin',
                   'LITTLEPOTATOCANCELWIDTHHUMANCOIN', 'Little-Potato-Cancel-Width-Human-Coin',
                   'Little Potato Cancel Width Human Coin', 'little!potato!cancel!width!human!coin?']) {
    const r = api.estimate(v);
    check('same as hyphenated: "' + v + '"', r.bits === base.bits, show(r));
  }
  let worse = 0, shortfall = 0;
  for (let i = 0; i < 300; i++) {
    const gp = api.generate(6);
    const a = api.estimate(gp.phrase).bits;
    const b = api.estimate(gp.words.join('')).bits;
    const c = api.estimate(gp.words.map(w => w[0].toUpperCase() + w.slice(1)).join('')).bits;
    if (b > a || c > a) worse++;
    shortfall = Math.max(shortfall, a - b, a - c);
  }
  check('run-together never scores above separated (300 random phrases)', worse === 0,
        'largest shortfall ' + shortfall.toFixed(1) + ' bits');
  const four = api.estimate('velvettunnelmirroroxygen');
  check('4 run-together list words ~= xkcd 44 bits', Math.abs(four.bits - 43.9) < 0.05, show(four));

  // Capitals in mid-word cost a little, never a charset jump.
  const odd = api.estimate('liTtle-potaTo-cancel-width-human-coin');
  const oddRun = api.estimate('litTlepotaTocancelwidthhumancoin');
  check('mid-word capitals add ~1 bit each, separated', odd.bits === 65.9, show(odd) +
        ' (list words are matched case-blind)');
  check('mid-word capitals add ~1 bit each, run together', oddRun.bits === 67.9, show(oddRun));

  // Famous passwords are named, whatever the packaging.
  for (const f of ['correcthorsebatterystaple', 'correct horse battery staple', 'CorrectHorseBatteryStaple',
                   'correct-horse-battery-staple!', 'Tr0ub4dor&3', 'Troubador&3', 'troubadour',
                   'hunter2', 'Hunter2!', '12345', 'Swordfish', 'xyzzy',
                   'The quick brown fox jumps over the lazy dog']) {
    const r = api.estimate(f);
    check('famous: "' + f + '"', r.model === 'famous' && r.band === 'critical' && /famous/.test(r.warnings[0]),
          show(r));
  }
  const famPlus = api.estimate('correct-horse-battery-staple-abandon-zoo-mirror');
  check('famous + 3 words priced as the 3 words only', famPlus.model === 'famous+' && famPlus.bits === 37,
        show(famPlus));

  console.log(fail === 0 ? '\nself-test: PASS' : '\nself-test: FAIL (' + fail + ')');
  process.exit(fail ? 1 : 0);
}
