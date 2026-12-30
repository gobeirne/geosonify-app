/**
 * geosonify-card-renderer.js v1.2
 * 
 * Card rendering and interaction system for Geosonify.
 * Handles encoding modes, card display, and user interactions.
 * 
 * v1.2 Changes:
 * - Chinese BIP39 grids now use Chinese punctuation delimiters:
 *   Word delimiter: 、 (Chinese comma U+3001) [formerly ， (Chinese fullwidth comma U+FF0C)]
 *   Checksum delimiter: 。 (Chinese period U+3002)
 *   Example: 填、模、世、睛。672
 * - ASCII fallbacks supported for decoding: comma (,) and period (.)
 * - Fullscreen landscape mode now breaks CJK codes at delimiters
 * - Japanese uses middle dot (・ U+30FB), Korean uses hyphen (-)
 * 
 * Dependencies:
 * - GeoCodec (geosonify-codec-engine)
 * - RGB111Lib (geosonify-rgb111-lib)
 * - VexFlowLib (geosonify-vexflow-lib)
 * - sha3_512 (js-sha3)
 * 
 * Usage:
 *   CardRenderer.init({ map, onCoordChange, onCompactUpdate });
 *   CardRenderer.setCoordinate(lat, lon);
 *   CardRenderer.render();
 */

(function(global) {
  'use strict';

  // ============== CARD ACTION ICONS ==============
  // Inline SVG line icons, matching the app's native tab-bar style
  // (viewBox 0 0 24 24, fill:none, stroke:currentColor) so they inherit the
  // button's white colour and stay crisp at any scale — replacing the old emoji
  // glyphs (📤📋📷🖼️🔗) which rendered inconsistently across platforms.
  const _svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    share:  _svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>'),
    copy:   _svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    camera: _svg('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>'),
    image:  _svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),
    link:   _svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    decode: _svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
    key:    _svg('<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2"/>'),
    shuffle:_svg('<path d="M16 3h5v5M21 3l-7 7M4 20l7-7M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
    settings:_svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    info:   _svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
    pin:    _svg('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    map:    _svg('<path d="M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2zM9 3v16M15 5v16"/>')
  };

  // ============== GRID DEFINITIONS ==============
  
  const CARD_GRIDS = {
    alphanumeric: { 
      name: 'Alphanumeric', 
      grid: typeof alphanumericArray !== 'undefined' ? alphanumericArray : null, 
      defaultIterations: 9, 
      maxIterations: 21, 
      // DISPLAY ONLY: shown in groups of three (thp-9da-hrg) for reading aloud
      // and remembering. The code itself and share URLs are unchanged; Copy
      // follows the a-b switch; every decode path strips the hyphens first
      // (see normaliseGroupedInput).
      displayGroup: 3,
      isEmoji: false 
    },
    emoji: { 
      name: 'Emoji', 
      grid: typeof emojiArray !== 'undefined' ? emojiArray : null, 
      defaultIterations: 5, 
      maxIterations: 12, 
      display: 'emoji', 
      isEmoji: true 
    },
    chromacoord: { 
      name: 'ChromaCoord', 
      grid: typeof hexByteArray !== 'undefined' ? hexByteArray : null, 
      fixedIterations: 6, 
      display: 'chroma', 
      isEmoji: false 
    },
    music: { 
      name: 'Music', 
      grid: typeof musicalArray !== 'undefined' ? musicalArray : null, 
      defaultIterations: 8, 
      maxIterations: 20, 
      display: 'music', 
      isEmoji: false 
    },
    hexbyte: { 
      name: 'HexByte', 
      grid: typeof hexByteArray !== 'undefined' ? hexByteArray : null, 
      defaultIterations: 6, 
      maxIterations: 14, 
      isEmoji: false 
    },
    nato: { 
      name: 'NATO', 
      grid: typeof NATOArray !== 'undefined' ? NATOArray : null, 
      defaultIterations: 9, 
      maxIterations: 21, 
      isEmoji: false 
    },
    bip39english: { 
      name: 'BIP39 EN', 
      grid: typeof BIP39EnglishArray !== 'undefined' ? BIP39EnglishArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki'
    },
    bip39spanish: { 
      name: 'BIP39 ES', 
      grid: typeof BIP39SpanishArray !== 'undefined' ? BIP39SpanishArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/spanish.txt'
    },
    bip39french: { 
      name: 'BIP39 FR', 
      grid: typeof BIP39FrenchArray !== 'undefined' ? BIP39FrenchArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/french.txt'
    },
    bip39italian: { 
      name: 'BIP39 IT', 
      grid: typeof BIP39ItalianArray !== 'undefined' ? BIP39ItalianArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/italian.txt'
    },
    bip39portuguese: { 
      name: 'BIP39 PT', 
      grid: typeof BIP39PortugueseArray !== 'undefined' ? BIP39PortugueseArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/portuguese.txt'
    },
    bip39czech: { 
      name: 'BIP39 CS', 
      grid: typeof BIP39CzechArray !== 'undefined' ? BIP39CzechArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/czech.txt'
    },
    bip39japanese: { 
      name: 'BIP39 JA', 
      grid: typeof BIP39JapaneseArray !== 'undefined' ? BIP39JapaneseArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '\u30FB',  // Middle dot ・ for Japanese
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/japanese.txt'
    },
    bip39korean: { 
      name: 'BIP39 KO', 
      grid: typeof BIP39KoreanArray !== 'undefined' ? BIP39KoreanArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '-',  // Hyphen between words
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/korean.txt'
    },
    bip39chinesesimplified: { 
      name: 'BIP39 ZH-S', 
      grid: typeof BIP39ChineseSimplifiedArray !== 'undefined' ? BIP39ChineseSimplifiedArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '、',  // Chinese dùnhào comma between words
      checksumDelimiter: '。',  // Chinese period before checksum (e.g., 填、模、世、睛。672)
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/chinese_simplified.txt'
    },
    bip39chinesetraditional: { 
      name: 'BIP39 ZH-T', 
      grid: typeof BIP39ChineseTraditionalArray !== 'undefined' ? BIP39ChineseTraditionalArray : null, 
      defaultIterations: 4, 
      maxIterations: 9, 
      isEmoji: false,
      prefixLength: 4,
      delimiter: '、',  // Chinese dùnhào comma between words
      checksumDelimiter: '。',  // Chinese period before checksum (e.g., 填、模、世、睛。672)
      link: 'https://github.com/bitcoin/bips/blob/master/bip-0039/chinese_traditional.txt'
    },
    base64: { 
      name: 'Base64', 
      grid: typeof base64Array !== 'undefined' ? base64Array : null, 
      defaultIterations: 8, 
      maxIterations: 19, 
      isEmoji: false 
    },
    // Mono barcode cards (hexByteArray-based, like ChromaCoord)
    qrhex: {
      name: 'QR Hex',
      grid: typeof hexByteArray !== 'undefined' ? hexByteArray : null,
      defaultIterations: 8,
      minIterations: 3,   // 6 hex chars
      maxIterations: 12,  // 24 hex chars — QR V1 byte-mode limit
      display: 'qrhex',
      isEmoji: false
    },
    qrbin: {
      name: 'QR Binary',
      grid: typeof hexByteArray !== 'undefined' ? hexByteArray : null,
      defaultIterations: 12,
      minIterations: 3,   // 6 hex chars / 3 raw bytes
      // Was 17 (the QR V1-L byte cap), but the 16x16 encoder works in floating
      // point and returns "undefined" from level 15 on (B21), so 15-17 gave
      // broken codes. 14 is the deepest it encodes correctly.
      maxIterations: 14,
      display: 'qrbin',
      isEmoji: false
    },
    qrurl: {
      name: 'QR URL',
      grid: typeof hexByteArray !== 'undefined' ? hexByteArray : null,
      // Default/max computed dynamically from URL length — see getQRUrlIterations()
      // User can reduce with − button; max is the dynamic cap
      defaultIterations: 7,
      minIterations: 3,
      display: 'qrurl',
      isEmoji: false,
      dynamicIterations: true // flag for adaptive max iteration logic
    },
    datamatrix: {
      name: 'Data Matrix',
      grid: typeof hexByteArray !== 'undefined' ? hexByteArray : null,
      defaultIterations: 8,
      minIterations: 3,   // 6 hex chars / 3 bytes — fits 10×10 ECC 200
      maxIterations: 12,  // 24 hex chars / 12 bytes — fits 16×16 ECC 200
      display: 'datamatrix',
      isEmoji: false
    }
  };

  // ============== DATA MATRIX MODE SIGNIFIERS ==============
  // A bare-hex Data Matrix carries only "4789F820EB4C" — no URL, no param name,
  // so a COLD scan (no card context) can't tell which codec/obfuscation produced
  // it. We prepend ONE leading letter from outside the hex alphabet (hex uses
  // 0-9A-F, so G-Z are unambiguous) as a self-describing mode signifier. One
  // character = one DM codeword, the cheapest envelope that fits (a ?hphex= param
  // would cost ~2 size tiers). This is DM-LOCAL and deliberately NOT the URL param
  // vocabulary (?h=/?hphex=) — different carrier, different cost structure — but
  // both must resolve to the same internal codec, which SIGNIFIER_TO_MODE centralises.
  // Backward-compat: a bare hex with NO signifier reads as standard Geosonify hex
  // (the historical default), so pre-existing codes keep working; the signifier is
  // purely additive. mode = { gridKey, obf }: gridKey picks the codec card; obf
  // says the hex is obfuscated and must be de-obfuscated on decode (mirrors ?oh=).
  const MODE_TO_SIGNIFIER = {
    'datamatrix|false': 'G',   // Geosonify hex (standard)
    'datamatrix|true' : 'O',   // Geosonify obfuscated hex
    'hpmatrix|false'  : 'H',   // HEALPix hex
    'hpmatrix|true'   : 'Q'    // HEALPix obfuscated hex (healpix-obf-v2); 'P' = legacy v1, decode only
    // future families: Q, R, S, … (any unused G-Z letter)
  };
  const SIGNIFIER_TO_MODE = {
    'G': { gridKey: 'datamatrix', obf: false },
    'O': { gridKey: 'datamatrix', obf: true  },
    'H': { gridKey: 'hpmatrix',   obf: false },
    'P': { gridKey: 'hpmatrix',   obf: 'v1' },          // legacy healpix-pass-v1 obfuscation
    'Q': { gridKey: 'hpmatrix',   obf: true  }
  };

  // Prepend the mode signifier at GENERATE time. Applied OUTSIDE
  // withHealpixOrderMark, so the envelope is [sig][hex][@order]. Only the two
  // matrix cards get a signifier; other barcodes are untouched.
  function withMatrixSignifier(gridKey, code) {
    if (typeof code !== 'string' || !code) return code;
    if (gridKey !== 'datamatrix' && gridKey !== 'hpmatrix') return code;
    const sig = MODE_TO_SIGNIFIER[gridKey + '|' + (obfuscated ? 'true' : 'false')];
    return sig ? sig + code : code;
  }

  // Read a leading signifier off a scanned Data-Matrix string. Returns
  // { gridKey, obf, code } with the signifier stripped, or null if none (caller
  // then falls back to the scanning card's context — the legacy path).
  function readMatrixSignifier(rawText) {
    if (typeof rawText !== 'string') return null;
    const m = rawText.match(/^\s*([G-Z])(.*)$/i);  // tolerate leading quiet-zone noise
    if (!m) return null;
    const mode = SIGNIFIER_TO_MODE[m[1].toUpperCase()];
    if (!mode) return null;
    return { gridKey: mode.gridKey, obf: mode.obf, code: m[2] };
  }

  // ============== INTERNAL STATE ==============
  
  let cardState = {
    // Word cards: HEALPix words in English by default; autoAddWordCardsByLanguage()
    // adds the device-language list in front of it. The legacy 45×45 BIP39 cards
    // stay available (and decodable forever) via "+ Add Mode", but are not shown
    // by default.
    // Base64 is a default card (Dec 2026): it carries every shape, and is the one imports use.
    visible: ['alphanumeric', 'base64', 'chromacoord', 'emoji', 'music', 'datamatrix', 'qrurl', 'hpbip39english', 'hphex'],   // QR URL replaces QR Hex: a QR is expected to open a link (Nov 2026)
    order: ['alphanumeric', 'base64', 'chromacoord', 'emoji', 'music', 'datamatrix', 'qrhex', 'qrbin', 'qrurl',
      'hpbip39english', 'hpbip39spanish', 'hpbip39french', 'hpbip39italian', 'hpbip39portuguese',
      'hpbip39czech', 'hpbip39german', 'hpbip39japanese', 'hpbip39korean',
      'hpbip39chinesesimplified', 'hpbip39chinesetraditional',
      'bip39english', 'bip39spanish', 'bip39french', 'bip39italian', 'bip39portuguese', 'bip39czech', 'bip39japanese', 'bip39korean', 'bip39chinesesimplified', 'bip39chinesetraditional', 'hexbyte', 'nato', 'hphex', 'hpquad', 'hp64', 'hpmatrix', 'chessboard', 'hpchessboard'],
    iterations: {},
    active: 'alphanumeric',
    checksumEnabled: {}  // Track which grids have checksum enabled (currently just bip39english)
  };

  // Chessboard cards: render pieces as Unicode symbols (false) or letters K/Q/R/B/N/P (true).
  let chessUseLetters = false;
  
  // Initialize default iterations
  Object.keys(CARD_GRIDS).forEach(key => {
    if (CARD_GRIDS[key].dynamicIterations) {
      // Dynamic iteration cards (e.g. qrurl) — computed at render time
      // Set a sensible default; actual value comes from getQRUrlIterations()
      cardState.iterations[key] = CARD_GRIDS[key].defaultIterations || 7;
    } else {
      cardState.iterations[key] = CARD_GRIDS[key].fixedIterations || CARD_GRIDS[key].defaultIterations;
    }
  });
  
  let passphrase = '';
  let obfuscated = false;
  let rawModeActive = false;
  let currentCardCoord = null;
  
  const gridCache = new Map();
  
  // ============== CRC32C (Castagnoli) ==============
  // Used for BIP39 checksum words
  
  const CRC32C_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let crc = i;
      for (let j = 0; j < 8; j++) {
        crc = (crc & 1) ? (0x82F63B78 ^ (crc >>> 1)) : (crc >>> 1);
      }
      table[i] = crc;
    }
    return table;
  })();
  
  function crc32c(str) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < str.length; i++) {
      crc = CRC32C_TABLE[(crc ^ str.charCodeAt(i)) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  
  /**
   * Convert a (possibly delimited/prefixed) code to a comma-separated string of
   * base-grid flat indices.  This is grid-vocabulary-agnostic — the same location
   * encoded in English BIP39 and Spanish BIP39 will produce identical index strings,
   * so checksums computed from this value are cross-grid consistent.
   * Falls back to the raw code string if tokenization fails (legacy safety).
   */
  function codeToIndexString(code, gridKey) {
    const gridDef = CARD_GRIDS[gridKey];
    if (!gridDef || !gridDef.grid) return code;
    const baseGrid = gridDef.grid;
    const flat = baseGrid.flat();

    // Word grids (BIP39): canonical words, split where the code's own delimiters
    // say (B42). Other grids: delimiters are only for reading.
    let normalized = code;
    if (gridDef.prefixLength) {
      normalized = canonicalWords(code, gridDef, flat) || stripDelimiters(code, gridDef);
    } else {
      normalized = stripDelimiters(code, gridDef);
    }

    // Tokenize to symbols, then map each to its flat index in the base grid
    let tokens;
    if (typeof GeoCodec !== 'undefined' && GeoCodec.tokenizeCode) {
      tokens = GeoCodec.tokenizeCode(normalized, flat);
    }
    if (!tokens || !tokens.length) return code; // fallback: raw string

    const indices = tokens.map(sym => flat.indexOf(sym));
    if (indices.some(i => i < 0)) return code; // fallback if any symbol not found
    return indices.join(',');
  }

  function stripDelimiters(code, gridDef) {
    if (!gridDef || !gridDef.delimiter) return code;
    let s = code.split(gridDef.delimiter).join('');
    if (gridDef.delimiter === '、') s = s.split(',').join('');   // ASCII fallback for CJK
    return s;
  }

  // A word code's canonical words, for the codec. The delimiters decide where
  // words end; a code whose delimiters are mixed is read with them taken out.
  function canonicalWords(code, gridDef, flat) {
    return normalizeByPrefix(code, flat, gridDef.prefixLength, gridDef.delimiter) ||
      normalizeByPrefix(stripDelimiters(code, gridDef), flat, gridDef.prefixLength, null);
  }

  // Until Dec 2026 the words were run together and split again before a checksum
  // was taken, and a word sharing its first letters with another was read as the
  // first of them, so for a few codes ("win-emerge", "wine-merge") the number was
  // another code's. Those numbers are still accepted (B42, B53).
  function legacyChecksumInput(words, gridDef) {
    const joined = words.split(GeoCodec.TOKEN_SEP).join('');
    const flat = gridDef.grid.flat(), key = w => normalizeAccents(w.slice(0, gridDef.prefixLength).toLowerCase());
    const toks = GeoCodec.tokenizeCode(joined, flat);
    if (!toks) return joined;
    const first = toks.map(t => flat.find(w => key(w) === key(t))).join('');
    const again = GeoCodec.tokenizeCode(first, flat);
    return again ? again.map(t => flat.indexOf(t)).join(',') : joined;
  }

  /**
   * Compute numeric checksum (3-digit number like CVC on credit card).
   * When gridKey is supplied, hashes the index sequence (cross-grid consistent).
   * @param {string} code
   * @param {string} [gridKey]
   * @returns {string} 3-digit string "000" to "999"
   */
  function computeChecksumNumeric(code, gridKey) {
    const input = gridKey ? codeToIndexString(code, gridKey) : code;
    const checksum = crc32c(input) % 1000;
    return checksum.toString().padStart(3, '0');
  }

  function computeChecksumWord(code, gridKey) {
    const gridDef = CARD_GRIDS[gridKey];
    if (!gridDef || !gridDef.grid) return null;
    const flat = gridDef.grid.flat();
    const indexString = codeToIndexString(code, gridKey);
    const checksum = crc32c(indexString) % flat.length;
    return flat[checksum];
  }
  
  function validateChecksum(codeWithChecksum, gridKey) {
    // Returns { valid: boolean, code: string (without checksum), checksumWord: string|null }
    const gridDef = CARD_GRIDS[gridKey];
    
    // Find the checksum separator - could be ASCII period (.) or Chinese period (。)
    let dotIdx = codeWithChecksum.lastIndexOf('.');
    let checksumSep = '.';
    
    // Check for Chinese period (。) as checksum separator
    const chinesePeriodIdx = codeWithChecksum.lastIndexOf('。');
    if (chinesePeriodIdx > dotIdx) {
      dotIdx = chinesePeriodIdx;
      checksumSep = '。';
    }
    
    if (dotIdx < 0) {
      return { valid: null, code: codeWithChecksum, checksumWord: null }; // No checksum present
    }
    
    let code = codeWithChecksum.slice(0, dotIdx);
    const providedChecksum = codeWithChecksum.slice(dotIdx + checksumSep.length);
    
    let normalizedCode = stripDelimiters(code, gridDef);
    
    // If grid uses prefix matching, normalize code to canonical form
    if (gridDef && gridDef.prefixLength && gridDef.grid) {
      const flat = gridDef.grid.flat();
      const normalized = canonicalWords(code, gridDef, flat);
      if (normalized) {
        normalizedCode = normalized;
      } else {
        return { valid: false, code: code, checksumWord: providedChecksum };
      }
    }
    
    // Check if checksum is numeric (3 digits) or word
    const isNumericChecksum = /^\d{3}$/.test(providedChecksum);
    
    let isValid;
    if (isNumericChecksum) {
      const expectedNumeric = computeChecksumNumeric(normalizedCode, gridKey);
      isValid = providedChecksum === expectedNumeric ||
        (!!(gridDef && gridDef.prefixLength && gridDef.grid) && normalizedCode.includes(GeoCodec.TOKEN_SEP) &&
          providedChecksum === String(crc32c(legacyChecksumInput(normalizedCode, gridDef)) % 1000).padStart(3, '0'));
    } else if (gridDef && gridDef.prefixLength) {
      // Word checksum with prefix matching
      const expectedWord = computeChecksumWord(normalizedCode, gridKey);
      const prefixLen = gridDef.prefixLength;
      const providedPrefix = normalizeAccents(providedChecksum.slice(0, prefixLen).toLowerCase());
      const expectedPrefix = expectedWord ? normalizeAccents(expectedWord.slice(0, prefixLen).toLowerCase()) : '';
      isValid = providedPrefix === expectedPrefix;
    } else {
      const expectedWord = computeChecksumWord(normalizedCode, gridKey);
      isValid = providedChecksum === expectedWord;
    }
    
    return {
      valid: isValid,
      code: normalizedCode,  // Return normalized code for decoding (without delimiters)
      checksumWord: providedChecksum
    };
  }
  
  // Refresh grid references - call this at init in case arrays weren't available at load time
  function refreshGridReferences() {
    const gridArrayMap = {
      alphanumeric: 'alphanumericArray',
      emoji: 'emojiArray',
      chromacoord: 'hexByteArray',
      music: 'musicalArray',
      hexbyte: 'hexByteArray',
      nato: 'NATOArray',
      // BIP39 wordlists - all languages
      bip39english: 'BIP39EnglishArray',
      bip39spanish: 'BIP39SpanishArray',
      bip39french: 'BIP39FrenchArray',
      bip39italian: 'BIP39ItalianArray',
      bip39portuguese: 'BIP39PortugueseArray',
      bip39czech: 'BIP39CzechArray',
      bip39japanese: 'BIP39JapaneseArray',
      bip39korean: 'BIP39KoreanArray',
      bip39chinesesimplified: 'BIP39ChineseSimplifiedArray',
      bip39chinesetraditional: 'BIP39ChineseTraditionalArray',
      base64: 'base64Array',
      // Barcode cards (all use hexByteArray)
      qrhex: 'hexByteArray',
      qrurl: 'hexByteArray',
      datamatrix: 'hexByteArray'
    };
    
    for (const [gridKey, arrayName] of Object.entries(gridArrayMap)) {
      if (CARD_GRIDS[gridKey] && !CARD_GRIDS[gridKey].grid && typeof window[arrayName] !== 'undefined') {
        CARD_GRIDS[gridKey].grid = window[arrayName];
        console.log(`[CardRenderer] Late-bound grid: ${gridKey} from ${arrayName}`);
      }
    }
  }
  
  // External dependencies (set via init)
  let callbacks = {
    onCoordChange: null,
    onCompactUpdate: null,
    getMap: null
  };

  // ============== STATE PERSISTENCE ==============
  
  // Device-language tag (BCP 47, e.g. "es-ES", "zh-Hant-HK") → HEALPix-words
  // card key, or null when no list exists for that language. Chinese is decided
  // by SCRIPT first (Hant/Hans), then by region (TW, HK, MO use Traditional), so
  // a tag like "zh-Hant-HK" or "zh-MO" never falls back to Simplified.
  const LANG_TO_HPWORDS = {
    en: 'hpbip39english', es: 'hpbip39spanish', fr: 'hpbip39french', it: 'hpbip39italian',
    pt: 'hpbip39portuguese', cs: 'hpbip39czech', de: 'hpbip39german',
    ja: 'hpbip39japanese', ko: 'hpbip39korean'
  };
  function hpWordsKeyForLanguage(tag) {
    const parts = String(tag || '').replace(/_/g, '-').toLowerCase().split('-').filter(Boolean);
    if (!parts.length) return null;
    const base = parts[0];
    if (base === 'zh') {
      if (parts.includes('hant')) return 'hpbip39chinesetraditional';
      if (parts.includes('hans')) return 'hpbip39chinesesimplified';
      if (parts.some(p => p === 'tw' || p === 'hk' || p === 'mo')) return 'hpbip39chinesetraditional';
      return 'hpbip39chinesesimplified';
    }
    return LANG_TO_HPWORDS[base] || null;
  }

  /**
   * Auto-add BIP39 card based on device language (first load only)
   */
  // Register GIS reference grids into CARD_GRIDS. All GIS cards (incl. Plus
  // Code) are available via "+ Add Mode"; none are surfaced by default.
  function registerGISCards() {
    if (typeof GISGrids === 'undefined') return;
    const defs = GISGrids.cardDefs();
    const order = ['pluscode', 'mgrs', 'geohash', 'h3', 'rhealpix', 'utm', 'nztm', 'bng', 'mga', 'localgrid'];
    for (const key of order) {
      if (!defs[key]) continue;
      CARD_GRIDS[key] = defs[key];
      if (cardState.iterations[key] === undefined) {
        cardState.iterations[key] = defs[key].defaultIterations;
      }
      if (!cardState.order.includes(key)) cardState.order.push(key);
    }
  }

  // Register HEALPix reference grids (equal-area, hierarchical). Three
  // serializations of one nested index: hphex (default-visible, robust),
  // hpquad and hp64 (added via "+ Add Mode"). Marked `healpix:<key>` so the
  // renderer routes encode/decode to HealpixGrids while keeping them eligible
  // for the trademark features the `gis` flag disables.
  // Register scale cards (the music family: modes, pentatonics, blues,
  // maqams, non-12-TET). Mirrors registerGISCards above. Excludes cmajor —
  // the existing 'music' card already covers it and must not be redefined.
  function registerScaleCards() {
    if (typeof GeoScales === 'undefined') return;
    const defs = GeoScales.cardDefs();
    for (const key of Object.keys(defs)) {
      CARD_GRIDS[key] = defs[key];
      if (cardState.iterations[key] === undefined) {
        cardState.iterations[key] = defs[key].defaultIterations;
      }
      if (!cardState.order.includes(key)) cardState.order.push(key);
    }
  }

  // Register at MODULE LOAD, not only from init(). A shared URL such as
  // ?mhirajoshi=... is parsed during app startup, and decodeCardCode() bails
  // with a bare `return null` when CARD_GRIDS has no entry for the card yet:
  // no throw, no console error, just a blank map and no cards. Populating
  // CARD_GRIDS as this file evaluates removes the ordering dependency.
  // geosonify-scales-v1.js loads before this file, so GeoScales is already
  // present; the guard covers the case where it is not. Idempotent — init()
  // calls it again and it only fills gaps.
  try { registerScaleCards(); } catch (e) {
    console.warn('[card-renderer] scale card registration deferred:', e);
  }

  // HEALPix addresses encoded with BIP39 wordlists (healpix-bip39-v1, FROZEN).
  // Ten cards, one per OFFICIAL 2048-word list. Own family flag `hpwords` (NOT
  // `healpix`): card iterations are WORD COUNTS (1–8), not HEALPix orders, so
  // none of the order-based healpix paths (@k suffixes, fromHealpixCode, hex
  // sibling logic) may see them. Not visible by default; point links are
  // ?hpw<lang>[j]= links (index.html); passphrase and obfuscation supported.
  function registerHpWordsCards() {
    if (typeof HealpixWords === 'undefined' || typeof BIP39_OFFICIAL_WORDLISTS === 'undefined') return;
    const defs = HealpixWords.cardDefs();
    for (const [key, d] of Object.entries(defs)) {
      CARD_GRIDS[key] = d;
      if (cardState.iterations[key] === undefined) cardState.iterations[key] = d.defaultIterations;
      if (!cardState.order.includes(key)) cardState.order.push(key);
    }
  }

  // hpwords decode: parse words (+ optional checksum) → centre of the word
  // cell; the ENTERED word count becomes the card's precision.
  let _lastWordsDecode = null;
  function decodeHpWordsCode(gridKey, code, deobfuscate) {
    const gd = CARD_GRIDS[gridKey];
    if (!gd || !gd.hpwords || typeof HealpixWords === 'undefined') return null;
    const wOpt = hpWordsOpt(deobfuscate);
    // Spec §6: invalid input (incl. a checksum MISMATCH) is rejected outright.
    // An absent checksum decodes as an UNCHECKED address (no ✓ toast).
    const r = HealpixWords.parse(code, gd.hpwords, null, !!(wOpt && wOpt.obf));  // DISPLAYED indices (+ checksum)
    if (!r || !r.valid || !r.indices) {
      if (r && r.error && typeof console !== 'undefined') console.warn('[hpwords] rejected:', r.error);
      return null;
    }
    const tru = HealpixWords.fromDisplayed(r.indices, wOpt);
    if (tru[0] >= HealpixWords.FIRST_WORD_LIMIT) return null;   // face rule on the TRUE index
    const c = HealpixWords.centreForIndices(tru);
    if (!c) return null;
    // Remember the cell exactly, so the provenance stamp can hold the exact
    // point (a double cannot carry a deep word cell; see stampDecodedProvenance).
    const cells = HealpixWords.cellsForIndices ? HealpixWords.cellsForIndices(tru) : null;
    _lastWordsDecode = (cells && cells[0]) ? { gridKey, code, cell: cells[0] } : null;
    cardState.iterations[gridKey] = r.indices.length;
    saveCardState();
    const out = [c[0], c[1]];
    if (r.checksumStatus === 'verified') out.checksumValid = true;
    return out;
  }

  // ℹ️ for hpwords: reuse the shared resolution popup (GISGrids renderer), one
  // level per word count. Odd counts are labelled ½ and are two-cell half-levels.
  // Size of an n-word cell for display: an ANGLE in the sky frame (via the
  // shared GeosonifySkyUnits ladder, which takes arcseconds), a LENGTH on Earth.
  // Square-equivalent width either way: the side of a square of equal area.
  function hpWordsSizeText(n) {
    if (typeof GeosonifySkyUnits !== 'undefined' && GeosonifySkyUnits.isSky && GeosonifySkyUnits.isSky()
        && GeosonifySkyUnits.formatAngle) {
      const a = GeosonifySkyUnits.formatAngle(HealpixWords.cellArcsec(n));
      if (a) return a;
    }
    return formatLength(HealpixWords.cellMetres(n).w);
  }

  function showHpWordsInfo(gridKey, n, uncertaintyLine) {
    const gd = CARD_GRIDS[gridKey];
    if (!gd || !currentCardCoord || typeof GISGrids === 'undefined' || !GISGrids.renderResolutionPopup) return;
    const lat = currentCardCoord.lat, lon = currentCardCoord.lon;
    const levels = [];
    for (let k = HealpixWords.MIN_WORDS; k <= HealpixWords.MAX_WORDS; k++) {
      levels.push({
        label: `${k} word${k > 1 ? 's' : ''} · ${HealpixWords.orderLabel(k)}`,
        code: HealpixWords.encode(lat, lon, k, gd.hpwords, hpWordsOpt(false)),
        dims: `${hpWordsSizeText(k)} cell (equal-area)`,
        here: k === n
      });
    }
    const listNote = gd.hpwords === 'german'
      ? 'the 2048-word German list de-2048-v1 (dys2p; there is no official German BIP39 list)'
      : 'the official 2048-word BIP39 list';
    GISGrids.renderResolutionPopup({
      title: gd.name,
      note: 'A HEALPix NESTED address written as 11-bit words from ' + listNote + ': ' +
        '4 bits of base face + 2 bits per level. Every two words add exactly 11 ' +
        'HEALPix orders (4 words = order 20). Odd word counts end halfway through a ' +
        'level: an exact equal-area half cell (two child cells side by side, roughly 1:2), ' +
        'never a single child. Sizes are square-equivalent widths (the side of a square of ' +
        'the same area). Dropping a word always gives the containing parent. ' +
        (passphrase ? 'PASSPHRASE ACTIVE: each word is shuffled by your key (the receiver needs the ' +
          'same passphrase). The checksum covers the shown words, so a valid checksum does NOT ' +
          'confirm the passphrase. ' : '') +
        (obfuscated ? 'OBFUSCATED: every word except the last is re-jumbled by the words after it, so ' +
          'neighbouring places look unrelated; the rows above cannot be shortened into each other. ' : '') +
        'The words, checksum, passphrase and obfuscation modes and ?hpw links are frozen: ' +
        'a code will always mean the same place.',
      uncertaintyLine: uncertaintyLine || null,
      levels,
      detail: null,
      compareLine: HealpixWords.beyondMeasured(n)
        ? 'Words beyond order 26 are an exact contained-cell refinement, not extra measured precision.'
        : null
    });
  }

  // HEALPix obfuscation option. mode: falsy → none; 'v1' → FROZEN
  // healpix-pass-v1 obfuscation (decode of legacy codes only: ?hphexo=,
  // ?hpchso=, ?hpco=, matrix 'P'); anything else truthy → healpix-obf-v2, which
  // every NEW obfuscated HEALPix code uses. v2 needs the frozen shuffle.
  function hpObfOpt(opt, mode) {
    if (!mode) return opt;
    opt.obf = true;
    opt.obfV = (mode === 'v1') ? 1 : 2;
    opt.shuffleFn = shuffleGridAndOrder;
    return opt;
  }

  // Passphrase + obfuscation option for hpwords: the FROZEN shuffle, used
  // unchanged as the primitive of healpix-bip39-pass-v1 and healpix-bip39-obf-v1
  // (see geosonify-hpwords.js). null when neither is active.
  function hpWordsOpt(deobfuscate) {
    const obf = !!(obfuscated || deobfuscate);
    if (!passphrase && !obf) return null;
    const o = { shuffleFn: shuffleGridAndOrder };
    if (passphrase) o.pass = passphrase;
    if (obf) o.obf = true;
    return o;
  }
  const hpWordsPassOpt = () => hpWordsOpt(false);

  // Words with the checksum greyed, like the legacy BIP39 display.
  function hpWordsDisplayHTML(code) {
    const m = /^(.*?)([.\u3002])(\d{3})$/.exec(code || '');
    if (!m) return code;
    return `${m[1]}<span style="font-size:0.85em;opacity:0.5">${m[2]}${m[3]}</span>`;
  }

  // ============== SUGGESTED SCALE CARD ==============
  //
  // "Suggested (Dorian)": shows the place in a scale chosen for its
  // couple of streets by GeoScaleSuggest.choose() — one that is at its own best
  // here AND in the smoother half of all scales here, with the place itself
  // choosing among those, so every scale gets neighbourhoods of its own
  // without ever sounding rough (rule and measurements in that module's
  // header). It is a PRESENTATION, like
  // Chessboard — no grid, no encoder, no URL param of its own. Its code is the
  // winning scale card's code, and every delegation point (encode, decode,
  // precision, share, provenance, info box) resolves through presentationOf().
  //
  // That is deliberate, not a shortcut. A code whose alphabet depended on the
  // location could never be decoded, because you would need the location to
  // know the alphabet. So a shared link always names the concrete scale
  // (?mdorian=…) and a receiver never runs the ranking.
  //
  // WHAT IS SCORED: each scale card's code at GeoScaleSuggest.LEVELS
  // iterations, WITH the passphrase permutation but WITHOUT obfuscation.
  //  - Not the true location's cells: with a passphrase on, the winner (which
  //    is visible in the shared param) would then be a function of the hidden
  //    location alone, and the link would tell anyone a little about the
  //    region. Ranked on permuted tokens, the winner looks unrelated to the
  //    place unless you hold the passphrase. It is NOT zero information: it
  //    depends on every scale's permuted tokens, so someone guessing
  //    passphrases gets a small extra check (at most log2(37) ≈ 5.2 bits, far
  //    less in practice) — the same kind of side detail as the code's length.
  //  - Not the obfuscated code: obfuscation is seeded by the FINAL token, so
  //    every symbol changes whenever the deepest cell does — the suggestion
  //    would flip every few metres instead of once per block.
  //    Obfuscation is publicly reversible, so the pre-obfuscation tokens
  //    reveal nothing the obfuscated code does not.
  //
  // Iterations: the card keeps its own stepper value, but it resets to the new
  // winner's default whenever the winner changes, because a step count means
  // a different cell size in a 5-note scale than in a 12-note one.
  //
  // HOLDING THE WINNER: choose() is memoryless, and at block scale a GPS fix
  // wobbling across a region edge would flip the card (and the music) every
  // few seconds, and clean riding would still change it every ~250 m.
  // GeoScaleSuggest.makeFollower() holds the current winner for at least
  // 700 m of travel (then needs the fix ~20 m inside the new area or 10
  // updates in a row), so a ride hears a new scale every ~800 m; a jump (a
  // pin, a pan, a link) switches at once.
  // Rule and measurements in that module. A shared link is unaffected: it
  // names the held scale and carries that scale's own code.
  const SUGGESTED_KEY = 'suggested';
  const _suggest = { memo: null, key: 'music', scaleId: 'cmajor', follow: null, sizes: null };

  function suggestCandidates() {
    if (typeof GeoScales === 'undefined') return [];
    const out = [];
    GeoScales.ids().forEach(id => {
      const key = (id === 'cmajor') ? 'music' : 'scale_' + id;
      const def = CARD_GRIDS[key];
      if (def && def.grid) out.push({ key, scaleId: id });
    });
    return out;
  }

  function suggestedTargetKey() {
    if (typeof GeoScaleSuggest === 'undefined' || !currentCardCoord) return _suggest.key;
    const lat = currentCardCoord.lat, lon = currentCardCoord.lon;
    const memo = lat + '|' + lon + '|' + (passphrase || '');
    if (memo === _suggest.memo) return _suggest.key;

    // Deep enough for both the scoring (LEVELS) and the place's dice
    // (DICE_LEVELS, one deeper); choose() slices what each needs.
    const levels = GeoScaleSuggest.CODE_LEVELS || GeoScaleSuggest.LEVELS;
    const savedObf = obfuscated;
    let cands;
    obfuscated = false;
    try {
      cands = suggestCandidates().map(c => ({
        key: c.key, scaleId: c.scaleId,
        code: _encodeCardCoordinateInternal(c.key, lat, lon, levels)
      }));
    } finally {
      obfuscated = savedObf;
    }
    const best = cands.length ? GeoScaleSuggest.choose(GeoScales, cands) : null;
    _suggest.memo = memo;
    let held = best;
    if (typeof GeoScaleSuggest.makeFollower === 'function') {
      if (!_suggest.follow) _suggest.follow = GeoScaleSuggest.makeFollower();
      if (!_suggest.sizes) {
        // Distinct grid sizes in play: the region edges the follower measures to.
        _suggest.sizes = Array.from(new Set(cands.map(c => {
          const g = CARD_GRIDS[c.key] && CARD_GRIDS[c.key].grid;
          return g ? g.length : 0;
        }).filter(Boolean)));
      }
      _suggest.follow(best, lat, lon, passphrase || '', _suggest.sizes);
      held = _suggest.follow.held();
    }
    if (held && isFinite(held.score) && held.key !== _suggest.key) {
      _suggest.key = held.key;
      _suggest.scaleId = held.scaleId;
      delete cardState.iterations[SUGGESTED_KEY];   // fall back to the new winner's default
    }
    return _suggest.key;
  }

  // PLACE SEED for place-locked sound (AudioService.setPlaceSeeds): the
  // C-major ('music') card's code at depths 5, 6 and 7 — about 1.2 km,
  // 170 m and 25 m tall cells — WITH the passphrase permutation and WITHOUT
  // obfuscation, for the same reasons as the Suggested card's scoring above:
  // with a passphrase on, the seed (and so the soundtrack) looks unrelated to
  // the place to anyone without it; obfuscation would change every symbol
  // whenever the last cell does. No passphrase = the public grid, so a place
  // has one public soundtrack. Sonification only: nothing is encoded or
  // shared with these codes.
  function placeSeedCodes(lat, lon) {
    if (!isFinite(lat) || !isFinite(lon) || !CARD_GRIDS.music || !CARD_GRIDS.music.grid) return null;
    const savedObf = obfuscated;
    obfuscated = false;
    try {
      return {
        n: _encodeCardCoordinateInternal('music', lat, lon, 5),
        b: _encodeCardCoordinateInternal('music', lat, lon, 6),
        s: _encodeCardCoordinateInternal('music', lat, lon, 7)
      };
    } finally {
      obfuscated = savedObf;
    }
  }

  // Resolve a music-family card key to the concrete card that encodes it.
  // Identity for everything except the suggested card. Exported for audio-ui,
  // map-manager and the inline share code, which key off the concrete scale.
  function resolveMusicCardKey(key) {
    const def = CARD_GRIDS[key];
    return (def && def.suggestScale) ? suggestedTargetKey() : key;
  }

  function registerSuggestedCard() {
    if (typeof GeoScales === 'undefined' || typeof GeoScaleSuggest === 'undefined') return;
    if (!CARD_GRIDS[SUGGESTED_KEY]) {
      CARD_GRIDS[SUGGESTED_KEY] = {
        suggestScale: true,
        display: 'music',
        // The "+ Add Mode" list names the card, not today's pick: the pick
        // depends on where you are, so "Suggested (Dorian)" there would be a
        // promise the card might not keep. The card's own title shows it.
        listName: 'Suggested',
        isEmoji: false,
        get name() {
          return 'Suggested (' + GeoScaleSuggest.shortName(GeoScales, _suggest.scaleId) + ')';
        },
        // Read through to the winner so steppers, presets and the precision
        // ladder all use the real card's range.
        get defaultIterations() {
          const d = CARD_GRIDS[_suggest.key];
          return d ? d.defaultIterations : 8;
        },
        get maxIterations() {
          const d = CARD_GRIDS[_suggest.key];
          return d ? d.maxIterations : 20;
        },
        // The winner's grid, for code that reads a card's grid directly: the
        // map's cell overlay and the inline delta-path encoder. Encode and
        // decode never use it — presentationOf() routes them to the winner
        // before any grid is touched.
        get grid() {
          const d = CARD_GRIDS[_suggest.key];
          return d ? d.grid : null;
        },
        // scaleIdFor() reads this. null = the frozen C-major 'music' path.
        get scaleId() {
          return _suggest.scaleId === 'cmajor' ? null : _suggest.scaleId;
        }
      };
    }
    // Offered via "+ Add Mode", not shown by default. Sits right after the
    // original Music card in the list.
    if (!cardState.order.includes(SUGGESTED_KEY)) {
      const i = cardState.order.indexOf('music');
      if (i >= 0) cardState.order.splice(i + 1, 0, SUGGESTED_KEY);
      else cardState.order.push(SUGGESTED_KEY);
    }
  }

  // Module load, for the same reason as registerScaleCards above.
  try { registerSuggestedCard(); } catch (e) {
    console.warn('[card-renderer] suggested card registration deferred:', e);
  }

  function registerHealpixCards() {
    if (typeof HealpixGrids === 'undefined') return;
    const defs = HealpixGrids.cardDefs();
    const order = ['hphex', 'hpquad', 'hp64'];
    for (const key of order) {
      if (!defs[key]) continue;
      CARD_GRIDS[key] = defs[key];
      if (cardState.iterations[key] === undefined) {
        cardState.iterations[key] = defs[key].defaultIterations;
      }
      if (!cardState.order.includes(key)) cardState.order.push(key);
    }

    // HEALPix Matrix (hpmatrix): the SAME hphex code, rendered as a Data Matrix
    // barcode instead of text. It reuses the hphex engine wholesale via
    // `healpix:'hphex'` (so passphrase + obfuscation + encode/decode all work
    // identically) and `display:'datamatrix'` (so every existing
    // display==='datamatrix' render/scan path picks it up). hphex is case-free
    // and URL-safe, so it sits cleanly in the symbol with no case hazard.
    //
    // EVERY ORDER 1..73 is reachable (femtometre-scale at the deep end). hphex
    // left-pads when packing, so ODD orders are length-ambiguous; the symbol
    // therefore carries an "@k" order suffix ONLY when the order is odd (even
    // orders are self-describing and stay clean). This lets someone address an
    // EXACT cell at any order — including odd ones — while the common, even-order
    // case shows no suffix. HealpixGrids.decode/inferOrder strip "@k" natively.
    if (defs.hphex) {
      CARD_GRIDS.hpmatrix = {
        name: 'HEALPix Matrix',
        healpix: 'hphex',
        grid: null,
        defaultIterations: 22,           // even → 1.6 m, clean (no suffix)
        minIterations: 1,
        // Data Matrix capacity cap: order 46 → 24 hex chars, the most this
        // symbol size holds. Beyond 46 the encoder silently caps the data and
        // the rendered image stops changing, so clicking deeper is meaningless
        // (and would imply precision the symbol can't carry). 46 is even, so the
        // code stays clean with no @k order suffix.
        maxIterations: 46,
        display: 'datamatrix',
        link: defs.hphex.link,
        isEmoji: false,
        curvedCell: true
      };
      if (cardState.iterations.hpmatrix === undefined) {
        cardState.iterations.hpmatrix = CARD_GRIDS.hpmatrix.defaultIterations;
      }
      if (!cardState.order.includes('hpmatrix')) cardState.order.push('hpmatrix');
    }
  }

  // Register the two Chessboard cards. Like hpmatrix, these are PRESENTATIONS of an existing
  // hex code (chessOf: which sibling supplies the hex) rendered as a chess board, NOT new
  // coordinate encoders. `display:'chessboard'` routes render/scan to the chessboard paths.
  //   - chessboard      : standard Geosonify hex   (chessOf: 'hexbyte')
  //   - hpchessboard    : HEALPix hex              (chessOf: 'hphex')
  // Both reuse the sibling's encode/decode/passphrase/obfuscation untouched. The chess engine
  // (ChessboardLib) caps usable precision at 23 hex (session 8 bishop fix restored the bishop
  // layer's entropy: maxHex 19→23); the sibling's iterations are clamped so a card never asks
  // for a code the board can't hold (refused-not-truncated is the backstop).
  function registerChessboardCards() {
    if (typeof ChessboardLib === 'undefined') return;
    // Per-card precision caps — set to the MAXIMUM that still fits the board with zero
    // round-trip failures (verified 20k samples/length, 0 corrupt at the cap, refusal just past it).
    //   standard Chessboard: HexByte is a 16×16 grid (256 symbols) — each iteration emits one
    //     BYTE = 2 hex chars, so output length is always EVEN. 11 iterations = 22 hex, the
    //     largest even length that fits the 23-hex board (~1.65 µm × 1.14 µm cell). 12 iters = 24
    //     hex exceeds the board and would be refused, so 11 is the guaranteed-fit ceiling.
    //   HEALPix Chessboard: the stepper is HEALPix order k directly; hphex packs 2 levels/hex char
    //     (hex length = ceil(k/2)+1, validated vs order 36→19 and order 46→24 elsewhere). Order 44
    //     = 23 hex (~5.9 µm cell), the deepest order that fits; order 45 = 24 hex would be refused.
    // ChessboardLib's refusal remains the hard backstop if a sibling ever exceeds these.
    CARD_GRIDS.chessboard = {
      name: 'Chessboard',
      chessOf: 'hexbyte',
      chessFormat: 'standard',
      grid: null,
      defaultIterations: 9,
      minIterations: 1,
      maxIterations: 11,
      display: 'chessboard',
      isEmoji: false
    };
    CARD_GRIDS.hpchessboard = {
      name: 'HEALPix · Chessboard',
      chessOf: 'hphex',
      chessFormat: 'healpix',
      healpixLabel: true,
      grid: null,
      defaultIterations: 36,
      minIterations: 1,
      maxIterations: 44,
      display: 'chessboard',
      link: (typeof HealpixGrids !== 'undefined' && HealpixGrids.cardDefs && HealpixGrids.cardDefs().hphex)
        ? HealpixGrids.cardDefs().hphex.link : null,
      isEmoji: false
    };
    for (const key of ['chessboard', 'hpchessboard']) {
      if (cardState.iterations[key] === undefined) {
        cardState.iterations[key] = CARD_GRIDS[key].defaultIterations;
      }
      if (!cardState.order.includes(key)) cardState.order.push(key);
    }

    // HEALPix ChromaCoord — an RGB111 colour swatch that PRESENTS an hphex code
    // (chromaOf: 'hphex'), exactly as the HEALPix Chessboard presents one as a
    // board. RGB111 is rigidly 48 bits = 12 hex chars (4×4 grid × 3 bits). The
    // only hphex order whose hex form is exactly 12 chars is order 22 (face nibble
    // + ceil(22/2)=11 body chars), and a bare 12-char hphex string length-infers
    // back to order 22 — so the swatch needs no "@k" order suffix and is a clean
    // fixed-resolution (~1.6 m equal-area cell) bijection. fixedIterations pins
    // the order; the +/- stepper doesn't apply (fixed-precision, like the standard
    // ChromaCoord). The standard ChromaCoord stays a real hexByte encoder; only
    // this HEALPix one is a presentation.
    if (typeof RGB111Lib !== 'undefined' && typeof HealpixGrids !== 'undefined') {
      CARD_GRIDS.hpchromacoord = {
        name: 'HEALPix · ChromaCoord',
        chromaOf: 'hphex',
        healpixLabel: true,
        grid: null,
        fixedIterations: 22,
        display: 'chroma',
        link: (HealpixGrids.cardDefs && HealpixGrids.cardDefs().hphex)
          ? HealpixGrids.cardDefs().hphex.link : null,
        isEmoji: false
      };
      if (cardState.iterations.hpchromacoord === undefined) {
        cardState.iterations.hpchromacoord = CARD_GRIDS.hpchromacoord.fixedIterations;
      }
      if (!cardState.order.includes('hpchromacoord')) cardState.order.push('hpchromacoord');
    }
  }

  // One-time: surface the HEALPix hex card by default (incl. existing users
  // whose saved state predates it). Runs AFTER loadCardState so it doesn't get
  // overwritten by the restore. hpquad/hp64 stay add-on only.
  function surfaceHealpixDefault() {
    if (typeof HealpixGrids === 'undefined') return;
    try {
      if (!localStorage.getItem('geosonify_hphex_default_added')) {
        if (!cardState.visible.includes('hphex')) cardState.visible.push('hphex');
        localStorage.setItem('geosonify_hphex_default_added', '1');
        saveCardState();
      }
    } catch (e) { /* private mode */ }
  }

  // One-time: surface the HEALPix Chessboard by default (the square, HexByte-backed
  // Chessboard is now add-on only, via "+ Add Mode").
  //
  // Devices that already ran the older one-time default were given the SQUARE board
  // automatically (flag 'geosonify_chessboard_default_added'). For them the square
  // board is swapped for the HEALPix one IN PLACE, so it keeps its slot in the deck.
  // That cannot tell an auto-added square board from one the person chose to keep,
  // so it runs once only: re-adding the square board afterwards sticks. New devices
  // just get the HEALPix board. Display only: no code, URL or format is involved.
  function surfaceChessboardDefault() {
    if (typeof ChessboardLib === 'undefined') return;
    try {
      if (localStorage.getItem('geosonify_hpchessboard_default_added')) return;
      if (!CARD_GRIDS.hpchessboard) return;               // not registered yet: next load
      const hadOldDefault = !!localStorage.getItem('geosonify_chessboard_default_added');
      const sq = cardState.visible.indexOf('chessboard');
      if (!cardState.visible.includes('hpchessboard')) {
        if (hadOldDefault && sq >= 0) {
          cardState.visible.splice(sq, 1, 'hpchessboard');
          const oi = cardState.order.indexOf('chessboard');
          const hi = cardState.order.indexOf('hpchessboard');
          if (oi >= 0 && hi >= 0) {
            cardState.order.splice(hi, 1);
            cardState.order.splice(cardState.order.indexOf('chessboard'), 0, 'hpchessboard');
          }
          if (cardState.active === 'chessboard') cardState.active = 'hpchessboard';
        } else {
          cardState.visible.push('hpchessboard');
        }
      }
      localStorage.setItem('geosonify_chessboard_default_added', '1');   // retire the old default
      localStorage.setItem('geosonify_hpchessboard_default_added', '1');
      saveCardState();
    } catch (e) { /* private mode */ }
  }

  /*
    One-time word-card setup per device: HEALPix words in English, plus the
    device-language list placed directly in front of it when that language has
    one. Uses the phone's LANGUAGE SETTING, never its location.

    Runs for new and existing users alike (its own flag, so devices that already
    ran the old legacy-BIP39 auto-add get this too). It only ADDS: legacy cards a
    user already shows stay where they are, and a card hidden after this has run
    is never re-added. Needs registerHpWordsCards() to have run first.
  */
  function autoAddWordCardsByLanguage() {
    const STORAGE_KEY = 'geosonify_hpwords_lang_checked';
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch (e) { return; }                          // private mode: defaults only
    const EN = 'hpbip39english';
    if (!CARD_GRIDS[EN]) return;                     // HealpixWords not loaded: retry next time
    try {
      const prefs = (navigator.languages && navigator.languages.length)
        ? navigator.languages : [navigator.language || navigator.userLanguage || ''];
      let local = null;
      for (const tag of prefs) {
        local = hpWordsKeyForLanguage(tag);
        if (local) break;
      }
      const want = (local && local !== EN && CARD_GRIDS[local]) ? [local, EN] : [EN];
      // Position: the local card directly in front of English, both where the
      // English card already sits in the order (or at the end if it is absent).
      want.forEach(k => {
        const i = cardState.order.indexOf(k);
        if (i >= 0) cardState.order.splice(i, 1);
      });
      let at = cardState.order.indexOf('bip39english');
      if (at < 0) at = cardState.order.length;
      cardState.order.splice(at, 0, ...want);
      want.forEach(k => { if (!cardState.visible.includes(k)) cardState.visible.push(k); });
      saveCardState();
      localStorage.setItem(STORAGE_KEY, '1');
      console.log('[CardRenderer] Word cards for device language:', want.join(', '));
    } catch (e) {
      console.warn('[CardRenderer] Word-card language setup failed:', e);
      try { localStorage.setItem(STORAGE_KEY, '1'); } catch (_) {}
    }
  }
  
  function loadCardState() {
    try {
      const saved = localStorage.getItem('geosonify_card_state');
      if (saved) {
        const p = JSON.parse(saved);
        if (p.visible) cardState.visible = p.visible;
        if (p.order) cardState.order = p.order;
        if (p.iterations) Object.assign(cardState.iterations, p.iterations);
        if (p.active && CARD_GRIDS[p.active]) cardState.active = p.active;
        if (p.checksumEnabled) cardState.checksumEnabled = p.checksumEnabled;
        
        // Ensure any built-in grids missing from saved order get added
        // (handles new grids added after user's state was first saved)
        Object.keys(CARD_GRIDS).forEach(key => {
          if (!cardState.order.includes(key)) {
            cardState.order.push(key);
          }
        });
      } else {
        // FIRST-EVER RUN (no saved state): seed every adjustable card with its
        // human-scale preset, so the app opens at sensible ~human resolutions.
        // Mode stays 'custom' (the default) — so steppers show and the user owns
        // these values — it just happens to start at the Human presets, not the
        // raw defaultIterations. ChromaCoord/fixed cards untouched.
        Object.keys(CARD_GRIDS).forEach(key => {
          const gd = CARD_GRIDS[key];
          if (isAdjustableCard(gd)) {
            cardState.iterations[key] = humanIterationsFor(key);
          }
        });
      }
      
      // Default speaker (per-word) view OFF for BIP39 grids, so cards open in
      // the compact view. The ✓ tick switches to the per-word view.
      Object.keys(CARD_GRIDS).forEach(key => {
        if (CARD_GRIDS[key].prefixLength && cardState.checksumEnabled[key] === undefined) {
          cardState.checksumEnabled[key] = false;
        }
      });
    } catch (e) {
      console.warn('[CardRenderer] Failed to load card state:', e);
    }
  }
  
  /*
    D3 (Nov 2026): a path or polygon made in the app uses the Base64 card, the
    most compact carrier, unless the person has chosen a card themselves (by
    starring one). Only when the active card is still the default
    (Alphanumeric) and was never chosen; a card set by an opened link counts
    as that link's choice and is left alone by the caller. Returns true if it
    switched, so the caller can say so once.

    A GIS card (Plus Code, MGRS, H3…) is different: its code holds one point
    and has no shape form, so a shape made while one is active came
    out as "code~" with nothing after it (Dec 2026). The Base64 card takes over
    whether or not the GIS card was chosen. Returns 'gis' then, so the caller
    can say why every time. Raw mode carries shapes itself and is left alone.
    rHEALPix is the exception among GIS cards: its cells nest exactly, so it
    carries shapes as HEALPix does (Dec 2026) and is treated like any card.

    force: the caller has found that the active card cannot carry this shape
    (index.html _keepShapeOffGisCard). Returns 'forced'.
  */
  function adoptShapeCarrier(force) {
    if (rawModeActive) return false;
    if (typeof CARD_GRIDS === 'undefined' || !CARD_GRIDS.base64) return false;
    const gd = cardState.active && CARD_GRIDS[cardState.active];
    // rHEALPix carries shapes itself (GISGrids.carriesShapes), like HEALPix,
    // except on the sky, where every GIS card (an Earth grid) is hidden.
    const onSky = (() => { try { const f = typeof AppState !== 'undefined' && AppState.get && AppState.get('frame'); return !!(f && f.sphere === 'sky'); } catch (e) { return false; } })();
    const fromGis = !!(gd && gd.gis && (onSky || !(typeof GISGrids !== 'undefined' && GISGrids.carriesShapes && GISGrids.carriesShapes(gd.gis))));
    if (!fromGis && !force) {
      if (cardState.activeChosen) return false;
      if (cardState.active && cardState.active !== 'alphanumeric') return false;
    }
    if (Array.isArray(cardState.visible) && cardState.visible.indexOf('base64') < 0) {
      const i = cardState.visible.indexOf('alphanumeric');
      cardState.visible.splice(i >= 0 ? i + 1 : 0, 0, 'base64');
    }
    cardState.active = 'base64';
    saveCardState();
    renderCards();
    if (typeof MapManager !== 'undefined' && MapManager.refreshHierarchicalGrid) MapManager.refreshHierarchicalGrid();
    return fromGis ? 'gis' : (force ? 'forced' : true);
  }

  function saveCardState() {
    try { 
      localStorage.setItem('geosonify_card_state', JSON.stringify(cardState)); 
    } catch (e) {
      console.warn('[CardRenderer] Failed to save card state:', e);
    }
  }

  // ============== GRID SHUFFLING (PASSPHRASE) — FROZEN FORMAT v1 ==============
  //
  // ⚠ FROZEN — DO NOT CHANGE, EVER. A passphrase code generated today must still
  // decode decades from now, and a bare code carries no version field, so a wrong
  // derivation yields a different valid-looking location rather than an error.
  // Permanently immutable: this prefix string (exact spelling/case/hyphens/trailing
  // pipe), NFC normalisation, the "|chain:" join, the comma-joined chain indices,
  // SHA3-512 as the hash, the little-endian u32 index, the sort + tie-break, and the
  // base grids in geosonify-grids-data.js. To strengthen privacy, use AES URL mode
  // (which carries its own version + parameters); never mutate this. See
  // grid-passphrase-v1-reference.js and FROZEN-FORMAT-SPEC.md.
  const GRID_V1_PREFIX = 'geosonify-grid-pass-v1|';

  function shuffleGridAndOrder(grid, pass, chainPrefix = '') {
    if (!pass || pass.length === 0) {
      return { grid, order: grid.flat().map((_, i) => i) };
    }
    
    const enc = new TextEncoder();
    // Frozen v1 preimage: prefix + NFC(passphrase) + "|chain:" + chain.
    // NFC makes visually identical passphrases (accents, Māori macrons, CJC) decode
    // the same on any device/OS; the prefix domain-separates this SHA3 use from any
    // other. The "|chain:" marker is always present (even for the empty first chain).
    const seedString = GRID_V1_PREFIX + pass.normalize('NFC') + '|chain:' + chainPrefix;
    const passBytes = enc.encode(seedString);
    
    function u32le(n) { 
      return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]); 
    }
    
    const w = grid[0].length;
    const flat = grid.flat().map((val, idx) => ({ val, idx }));
    const N = flat.length;
    const keys = new Array(N);
    
    for (let i = 0; i < N; i++) { 
      const h = sha3_512.create(); 
      h.update(passBytes); 
      h.update(u32le(i)); 
      keys[i] = new Uint8Array(h.arrayBuffer()); 
    }
    
    function cmpKey(aIdx, bIdx) { 
      const ka = keys[aIdx], kb = keys[bIdx]; 
      for (let j = 0; j < ka.length; j++) { 
        if (ka[j] !== kb[j]) return ka[j] - kb[j]; 
      } 
      return 0; 
    }
    
    flat.sort((a, b) => cmpKey(a.idx, b.idx) || a.idx - b.idx);
    const order = flat.map(o => o.idx);
    const out = [];
    
    for (let i = 0; i < N; i += w) {
      out.push(flat.slice(i, i + w).map(o => o.val));
    }
    
    return { grid: out, order };
  }
  
  // ── GIS cards and privacy ──────────────────────────────────
  // GIS cards are real, interoperable standards, so most can't be
  // privacy-transformed and are redacted under a passphrase or obfuscation.
  // H3 and rHEALPix take a passphrase (frozen gis-pass-v1, keyed codes stay
  // valid cells), so they're redacted only under obfuscation. rHEALPix also
  // takes obfuscation (rhealpix-obf-v1, Dec 2026: healpix-obf-v2's
  // construction; every code still a valid cell), so it is never redacted.
  function gisKeyable(gridDef) {
    return !!(gridDef && gridDef.gis && typeof GISGrids !== 'undefined' &&
              GISGrids.passphraseCapable && GISGrids.passphraseCapable(gridDef.gis));
  }
  function gisObfuscable(gridDef) {
    return !!(gridDef && gridDef.gis && typeof GISGrids !== 'undefined' &&
              GISGrids.obfuscationCapable && GISGrids.obfuscationCapable(gridDef.gis));
  }
  function gisRedacted(gridDef) {
    return !!(gridDef && gridDef.gis && ((obfuscated && !gisObfuscable(gridDef)) || (passphrase && !gisKeyable(gridDef))));
  }
  // obfMode: whether to apply (encode) or undo (decode) obfuscation; the app's
  // switch unless a caller (a link's j flag) says otherwise.
  function gisPassOpt(obfMode) {
    const obf = (obfMode === undefined) ? obfuscated : !!obfMode;
    if (!passphrase && !obf) return undefined;
    const o = { shuffleFn: shuffleGridAndOrder };
    if (passphrase) o.pass = passphrase;
    if (obf) o.obf = true;
    return o;
  }

  function getShuffledGrid(gridKey, chainPrefix = '') {
    // The suggested card borrows the winning scale's grid. Resolve FIRST so the
    // cache key names the concrete scale: keyed on 'suggested' it would keep
    // serving the previous winner's grid after the winner changed.
    if (CARD_GRIDS[gridKey] && CARD_GRIDS[gridKey].suggestScale) gridKey = suggestedTargetKey();
    const gridDef = CARD_GRIDS[gridKey];
    const base = gridDef?.grid;
    if (!base) return null;
    
    // For position-dependent shuffling, include chainPrefix in cache key
    const cacheKey = `${gridKey}|${passphrase}|${chainPrefix}`;
    if (gridCache.has(cacheKey)) return gridCache.get(cacheKey);
    
    const result = shuffleGridAndOrder(base, passphrase, chainPrefix);
    gridCache.set(cacheKey, result);
    return result;
  }
  
  function clearGridCache() { 
    gridCache.clear(); 
  }

  // ============== ENCODING/DECODING ==============

  // A "presentation" card has no coordinate encoder of its own: it renders a
  // SIBLING card's hex code in another alphabet (chess board, colour swatch, …).
  // The sibling key lives in chessOf / chromaOf; this accessor returns it (or
  // null for a real encoder), so every delegation point treats all presentation
  // cards uniformly instead of special-casing each field.
  //   chessOf  → Chessboard / HEALPix-Chessboard (FEN view of a hex)
  //   chromaOf → HEALPix ChromaCoord (RGB111 swatch view of an hphex code)
  // The standard ChromaCoord is NOT a presentation — it's a real hexByte encoder;
  // only the HEALPix one borrows hphex via chromaOf.
  /*
    Grouped display (gridDef.displayGroup = n): split a code into runs of n
    characters, counted from the LEFT, so the groups never shift when the code
    is truncated or extended — the start of the code is the coarse part, and it
    keeps its shape at every precision. Codes shorter than two full groups are
    left alone. Display only: the separator is a styled span, never part of the
    code, so URLs, copies, checksums and every frozen derivation see the bare
    string exactly as before.
  */
  /*
    The a-b button on a grouped card turns the hyphens off and on, for every
    grouped card at once, remembered across visits. Off by default (Nov 2026). Copy
    follows the screen (what you see is what you paste); share links and
    every frozen derivation always use the bare code.
  */
  const CODE_GROUPS_KEY = 'geosonify_code_groups';
  function codeGroupsOn() {
    // Off by default (Greg, Nov 2026): codes show bare until the a-b switch turns grouping on.
    try { return localStorage.getItem(CODE_GROUPS_KEY) === 'on'; } catch (e) { return false; }
  }
  function setCodeGroupsOn(on) {
    try { localStorage.setItem(CODE_GROUPS_KEY, on ? 'on' : 'off'); } catch (e) { /* this session only */ }
  }
  // Whether this code would be shown grouped (setting aside the a-b switch).
  function groupable(gridDef, code) {
    const n = gridDef && gridDef.displayGroup;
    const str = String(code == null ? '' : code);
    return !!n && str.length >= 2 * n && !/[^0-9A-Za-z]/.test(str);
  }
  function codeGroups(gridDef, code) {
    const n = gridDef.displayGroup, str = String(code), parts = [];
    for (let i = 0; i < str.length; i += n) parts.push(str.slice(i, i + n));
    return parts;
  }
  function groupedCodeHTML(gridDef, code) {
    const str = String(code == null ? '' : code);
    if (gridDef && gridDef.healpix) return str.replace(/@\d{1,3}$/, '<span style="font-size:0.85em;opacity:0.5">$&</span>');
    if (!groupable(gridDef, str) || !codeGroupsOn()) return str;
    return codeGroups(gridDef, str).join('<span class="code-group-sep" aria-hidden="true" style="opacity:0.4;padding:0 0.08em;">-</span>');
  }
  // The same, as plain text, for Copy.
  function groupedCodeText(gridDef, code) {
    const str = String(code == null ? '' : code);
    if (!groupable(gridDef, str) || !codeGroupsOn()) return str;
    return codeGroups(gridDef, str).join('-');
  }
  // The other half: a grouped code typed or pasted back in (thp-9da-hrg,
  // "thp 9da hrg", THP9DAHRG) decodes to the same cell. Only for grids that
  // display grouped, whose symbols are all single lowercase characters with
  // no '-' or space among them, so nothing valid can be misread.
  function normaliseGroupedInput(gridDef, code) {
    if (!gridDef || !gridDef.displayGroup || typeof code !== 'string') return code;
    return code.replace(/[\s\-\u2010-\u2015\u00B7]+/g, '').toLowerCase();
  }

  function presentationOf(gridDef) {
    if (!gridDef) return null;
    // Suggested music card: a presentation of whichever scale card wins for
    // the current place. Unlike chessOf/chromaOf the sibling is not fixed, so
    // it is resolved (memoised per coordinate + passphrase) rather than read.
    if (gridDef.suggestScale) return suggestedTargetKey();
    return gridDef.chessOf || gridDef.chromaOf || null;
  }

  function _encodeCardCoordinateInternal(gridKey, lat, lon, iterations) {
    const gridDef = CARD_GRIDS[gridKey];
    // Presentation card (Chessboard / HEALPix ChromaCoord): a view of a sibling's
    // hex code (presentationOf), not a coordinate encoder of its own. Encode the
    // sibling's hex (reusing its passphrase/obfuscation pipeline wholesale); the
    // board/swatch is produced at render time. iterations is in the sibling's terms.
    const _presEnc = presentationOf(gridDef);
    if (_presEnc) {
      return _encodeCardCoordinateInternal(_presEnc, lat, lon, iterations);
    }
    /*
      Sky-only cards (RA/Dec, IAU designation, MOC, NUNIQ, Sky neighbours) have
      no vocabulary grid and no encoder — their value comes from a formatter in
      GeosonifySkyCardDefs, which reads the cell the app already has and says it
      a different way. Without this branch the render loop calls through to the
      grid path, gets null, and draws an empty card: exactly the "ticked but
      nothing appears" symptom.

      REDACTED UNDER PRIVACY, like the GIS cards and for the same reason. These
      are real interoperable standards that cannot be privacy-transformed — a
      sexagesimal coordinate or a MOC token IS the position in clear text, so
      showing one beside an obfuscated code would hand back what the obfuscation
      just hid. The sky VIEW already redacts on this rule; the cards must match.

      lat/lon are read as dec/RA: the same identity the rest of sky mode uses.
    */
    if (gridDef && gridDef.sky) {
      if (passphrase || obfuscated) return '████████';
      const SD = (typeof GeosonifySkyCardDefs !== 'undefined') ? GeosonifySkyCardDefs
               : (typeof window !== 'undefined' ? window.GeosonifySkyCardDefs : null);
      if (!SD || !SD.valueFor) return null;
      return SD.valueFor(gridKey, lat, ((lon % 360) + 360) % 360, iterations);
    }
    // HEALPix words: passphrase + obfuscation via HealpixWords (frozen formats).
    if (gridDef && gridDef.hpwords && typeof HealpixWords !== 'undefined') {
      return HealpixWords.encode(lat, lon, iterations, gridDef.hpwords, hpWordsOpt(false));
    }
    // HEALPix reference grids (hphex/hpquad/hp64) — own engine, hierarchical.
    // Tier 2: keyed permutation (passphrase) + position-shift (obfuscation),
    // both at the quaternary tree level, conforming to the vocabulary-grid
    // model. Passphrase permutes via the injected frozen shuffle; obfuscation
    // is the same index-shift principle as GeoCodec.applyObfuscation, adapted
    // to HEALPix's per-position alphabets (face=12, levels=4).
    if (gridDef && gridDef.healpix && typeof HealpixGrids !== 'undefined') {
      const opt = {};
      if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
      hpObfOpt(opt, !!obfuscated);                     // new codes: ALWAYS healpix-obf-v2
      return HealpixGrids.encode(gridDef.healpix, lat, lon, iterations, opt);
    }
    // GIS reference grids (Plus Codes, MGRS, UTM, NZTM, …) — own engine, no
    // obfuscation; H3 and rHEALPix also take a passphrase (gis-pass-v1).
    if (gridDef && gridDef.gis && typeof GISGrids !== 'undefined') {
      return GISGrids.encode(gridDef.gis, lat, lon, iterations, gisPassOpt());
    }
    const baseGrid = gridDef?.grid;
    if (!baseGrid) return '';
    
    const rows = baseGrid.length;
    const cols = baseGrid[0].length;
    
    // No passphrase: use original single-shuffle approach (fast path)
    if (!passphrase) {
      const shuffled = getShuffledGrid(gridKey);
      if (!shuffled) return '';
      
      const grid = shuffled.grid;
      
      if (typeof GeoCodec !== 'undefined' && GeoCodec.encodeHierarchical) {
        let code = GeoCodec.encodeHierarchical(lat, lon, grid, iterations, gridDef.delimiter ? GeoCodec.TOKEN_SEP : '');
        if (obfuscated && code) {
          const flat = grid.flat();
          code = GeoCodec.applyObfuscation('encode', code, flat);
        }
        
        // For CJK grids with delimiter, insert delimiter between tokens
        if (code && gridDef && gridDef.delimiter) {
          const flat = grid.flat();
          const tokens = GeoCodec.tokenizeCode(code, flat);
          if (tokens && tokens.length > 0) {
            code = tokens.join(gridDef.delimiter);
          }
        }
        
        return code;
      }
      return '';
    }
    
    // Position-dependent shuffle: encode one iteration at a time
    // Each iteration's permutation depends on all previous encoded flat indices
    let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
    let code = '';
    let chainPrefix = '';  // Index-based chain — grid-vocabulary-independent
    
    for (let it = 0; it < iterations; it++) {
      // Get shuffled grid for THIS iteration, based on flat indices so far
      const shuffled = getShuffledGrid(gridKey, chainPrefix);
      const grid = shuffled.grid;
      const flat = grid.flat();
      
      // Find cell for current position
      const rFrac = (latMax - lat) / (latMax - latMin);
      const cFrac = (lon - lonMin) / (lonMax - lonMin);
      const r = Math.min(rows - 1, Math.floor(rFrac * rows));
      const c = Math.min(cols - 1, Math.floor(cFrac * cols));
      
      // Get symbol from shuffled grid
      const flatIdx = r * cols + c;
      const symbol = flat[flatIdx];
      code += (code && gridDef.delimiter && typeof GeoCodec !== 'undefined' && GeoCodec.TOKEN_SEP || '') + symbol;
      
      // Append flat index to chain (comma-separated to avoid e.g. 2+9 == 29 collision)
      chainPrefix += (chainPrefix ? ',' : '') + String(flatIdx);
      
      // Update bounds for next iteration
      const dLat = (latMax - latMin) / rows;
      const dLon = (lonMax - lonMin) / cols;
      latMax = latMax - dLat * r;
      latMin = latMax - dLat;
      lonMin = lonMin + dLon * c;
      lonMax = lonMin + dLon;
    }
    
    // Apply obfuscation if enabled (using layer-1 shuffle for consistency)
    if (obfuscated && code && typeof GeoCodec !== 'undefined') {
      const shuffled = getShuffledGrid(gridKey, '');
      const flat = shuffled.grid.flat();
      code = GeoCodec.applyObfuscation('encode', code, flat);
    }
    
    // For CJK grids with delimiter, insert delimiter between tokens
    if (code && gridDef && gridDef.delimiter) {
      const shuffled = getShuffledGrid(gridKey, '');
      const flat = shuffled.grid.flat();
      const tokens = GeoCodec.tokenizeCode(code, flat);
      if (tokens && tokens.length > 0) {
        code = tokens.join(gridDef.delimiter);
      }
    }
    
    return code;
  }
  
  function encodeCardCoordinate(gridKey, lat, lon, iterations) {
    return _encodeCardCoordinateInternal(gridKey, lat, lon, iterations);
  }
  
  function decodeCardCoordinate(gridKey, code, iterations) {
    const gridDef = CARD_GRIDS[gridKey];
    const _presDecCo = presentationOf(gridDef);
    if (_presDecCo) {
      return decodeCardCoordinate(_presDecCo, code, iterations);
    }
    if (gridDef && gridDef.hpwords) return decodeHpWordsCode(gridKey, code, false);
    if (gridDef && gridDef.healpix && typeof HealpixGrids !== 'undefined') {
      const opt = {};
      if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
      hpObfOpt(opt, !!obfuscated);
      return HealpixGrids.decode(gridDef.healpix, code, iterations, opt);
    }
    if (gridDef && gridDef.gis && typeof GISGrids !== 'undefined') {
      return GISGrids.decode(gridDef.gis, code, gisPassOpt());
    }
    const baseGrid = gridDef?.grid;
    if (!baseGrid || !code) return null;
    code = normaliseGroupedInput(gridDef, code);
    
    const rows = baseGrid.length;
    const cols = baseGrid[0].length;
    
    // No passphrase: use original single-shuffle approach (fast path)
    if (!passphrase) {
      const shuffled = getShuffledGrid(gridKey);
      if (!shuffled) return null;
      
      const grid = shuffled.grid;
      let codeToUse = code;
      
      if (obfuscated && typeof GeoCodec !== 'undefined') {
        const flat = grid.flat();
        codeToUse = GeoCodec.applyObfuscation('decode', code, flat);
      }
      
      if (typeof GeoCodec !== 'undefined' && GeoCodec.decodeHierarchical) {
        return GeoCodec.decodeHierarchical(codeToUse, grid, iterations);
      }
      return null;
    }
    
    // Handle obfuscation first if enabled (using layer-1 shuffle)
    let codeToUse = code;
    if (obfuscated && typeof GeoCodec !== 'undefined') {
      const shuffled = getShuffledGrid(gridKey, '');
      const flat = shuffled.grid.flat();
      codeToUse = GeoCodec.applyObfuscation('decode', code, flat);
    }
    
    // Tokenize the code using base grid
    const baseFlat = baseGrid.flat();
    let tokens;
    if (typeof GeoCodec !== 'undefined' && GeoCodec.tokenizeCode) {
      tokens = GeoCodec.tokenizeCode(codeToUse, baseFlat);
    }
    if (!tokens || tokens.length < iterations) {
      return null;
    }
    
    // Position-dependent decode: decode one iteration at a time
    // Each iteration's permutation depends on all previous encoded symbols
    let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
    let chainPrefix = '';
    
    for (let it = 0; it < iterations; it++) {
      // Get shuffled grid for THIS iteration
      const shuffled = getShuffledGrid(gridKey, chainPrefix);
      const grid = shuffled.grid;
      const flat = grid.flat();
      
      // Find the symbol in the shuffled grid
      const symbol = tokens[it];
      const idx = flat.indexOf(symbol);
      if (idx < 0) return null;
      
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      
      // Update bounds
      const dLat = (latMax - latMin) / rows;
      const dLon = (lonMax - lonMin) / cols;
      latMax = latMax - dLat * r;
      latMin = latMax - dLat;
      lonMin = lonMin + dLon * c;
      lonMax = lonMin + dLon;
      
      // Build chain for next iteration using flat index (grid-vocabulary-independent)
      chainPrefix += (chainPrefix ? ',' : '') + String(idx);
    }
    
    // Return center of final cell
    const lat = (latMin + latMax) / 2;
    const lon = (lonMin + lonMax) / 2;
    return [lat, lon];
  }
  
  function decodeCardCode(gridKey, code, deobfuscate) {
    const gridDef = CARD_GRIDS[gridKey];
    const _presDC = presentationOf(gridDef);
    if (_presDC) {
      // A board or a set of colours can't carry "@k", so these keep the
      // sibling card's order (B46).
      const sib = CARD_GRIDS[_presDC];
      if (sib && sib.healpix && typeof code === 'string' && !/@\d{1,3}$/.test(code)) {
        const k = cardState.iterations[_presDC] || sib.defaultIterations;
        if (k) code = code + '@' + k;
      }
      return decodeCardCode(_presDC, code, deobfuscate);
    }
    if (gridDef && gridDef.hpwords) return decodeHpWordsCode(gridKey, code, deobfuscate);
    if (gridDef && gridDef.healpix && typeof HealpixGrids !== 'undefined') {
      const opt = {};
      if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
      // Honour the caller's deobfuscate flag (URL/scan paths pass it; previously
      // ignored here, so ?hphexo= links decoded un-deobfuscated on a cold load).
      // deobfuscate === 'v1' marks a LEGACY healpix-pass-v1 code ('o' params, 'P').
      hpObfOpt(opt, deobfuscate || obfuscated);
      // The order is the code's own: its "@k", or the most its length allows.
      // Never this card's setting (CORE-PROFILE-V1.md §7).
      const order = HealpixGrids.inferOrder(gridDef.healpix, code);
      return HealpixGrids.decode(gridDef.healpix, code, order, opt);
    }
    if (gridDef && gridDef.gis && typeof GISGrids !== 'undefined') {
      return GISGrids.decode(gridDef.gis, code, gisPassOpt(deobfuscate || obfuscated));
    }
    if (!gridDef || !gridDef.grid) return null;
    
    const baseGrid = gridDef.grid;
    const rows = baseGrid.length;
    const cols = baseGrid[0].length;
    
    try {
      code = normaliseGroupedInput(gridDef, code);
      // Handle checksum if present (BIP39 codes with .ChecksumWord)
      let workingCode = code;
      let checksumValidation = null;
      let alreadyNormalized = false;
      
      if (gridDef.prefixLength && /[.。]/.test(code)) {   // 。 before a Chinese checksum
        checksumValidation = validateChecksum(code, gridKey);
        workingCode = checksumValidation.code;
        alreadyNormalized = true;  // validateChecksum already normalized
      }
      
      // Get layer-1 shuffled grid for normalization (always use empty chainPrefix for this)
      const shuffled = getShuffledGrid(gridKey, '');
      const grid2D = shuffled.grid;
      const flat = grid2D.flat();
      
      // If grid uses prefix matching and not already normalized, normalize words to canonical forms
      if (!alreadyNormalized) {
        if (gridDef.prefixLength) {
          workingCode = canonicalWords(workingCode, gridDef, flat);
          if (!workingCode) return null; // Invalid word found
        } else if (gridDef.delimiter) {
          // Non-prefix grid with delimiter: just strip the delimiter
          workingCode = workingCode.split(gridDef.delimiter).join('');
        }
      }
      
      // Handle deobfuscation (always uses layer-1 shuffle)
      if (deobfuscate && typeof GeoCodec !== 'undefined' && GeoCodec.applyObfuscation) {
        workingCode = GeoCodec.applyObfuscation('decode', workingCode, flat);
      }
      
      // If no passphrase, use fast path with GeoCodec
      if (!passphrase) {
        if (typeof GeoCodec !== 'undefined' && GeoCodec.decodeHierarchical) {
          const result = GeoCodec.decodeHierarchical(workingCode, grid2D, 20);
          if (result && checksumValidation) {
            result.checksumValid = checksumValidation.valid;
            result.checksumWord = checksumValidation.checksumWord;
          }
          return result;
        }
        return null;
      }
      
      // Position-dependent decode with passphrase
      // Tokenize the code using base grid symbols
      const baseFlat = baseGrid.flat();
      let tokens;
      if (typeof GeoCodec !== 'undefined' && GeoCodec.tokenizeCode) {
        tokens = GeoCodec.tokenizeCode(workingCode, baseFlat);
      }
      if (!tokens || tokens.length === 0) {
        return null;
      }
      
      // Decode one iteration at a time with position-dependent shuffling
      let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
      let chainPrefix = '';
      
      for (let it = 0; it < tokens.length; it++) {
        // Get shuffled grid for THIS iteration
        const iterShuffled = getShuffledGrid(gridKey, chainPrefix);
        const iterFlat = iterShuffled.grid.flat();
        
        // Find the symbol in the shuffled grid
        const symbol = tokens[it];
        const idx = iterFlat.indexOf(symbol);
        if (idx < 0) return null;
        
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        
        // Update bounds
        const dLat = (latMax - latMin) / rows;
        const dLon = (lonMax - lonMin) / cols;
        latMax = latMax - dLat * r;
        latMin = latMax - dLat;
        lonMin = lonMin + dLon * c;
        lonMax = lonMin + dLon;
        
        // Build chain for next iteration using flat index (grid-vocabulary-independent)
        chainPrefix += (chainPrefix ? ',' : '') + String(idx);
      }
      
      // Return center of final cell as array with optional checksum info
      const lat = (latMin + latMax) / 2;
      const lon = (lonMin + lonMax) / 2;
      const result = [lat, lon];
      
      if (checksumValidation) {
        result.checksumValid = checksumValidation.valid;
        result.checksumWord = checksumValidation.checksumWord;
      }
      return result;
    } catch (e) {
      console.error('[CardRenderer] Decode error:', e);
    }
    return null;
  }
  
  /**
   * Normalize accented characters to their base form for prefix matching.
   * E.g., "ábaco" → "abaco", "éléphant" → "elephant"
   */
  function normalizeAccents(str) {
    return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  
  /**
   * Normalize words in a code to their canonical forms using prefix matching.
   * E.g., "abando" → "abandon" (matches on first 4 chars)
   * 
   * INPUT TOLERANCE: Handles various input formats:
   * - "sand-gas-cash-number" (hyphen-delimited)
   * - "sand gas cash number" (space-separated)
   * - "sandgascashnumber" (concatenated)
   * - "ひろい・つけね・せめる" (middle-dot delimited Japanese)
   * - "出就分對" (concatenated Chinese)
   * 
   * @param {string} code - Input code (various formats accepted)
   * @param {string[]} flat - Flat array of canonical words
   * @param {number} prefixLen - Number of prefix characters that are unique
   * @param {string} [delimiter] - The grid's canonical delimiter (for reference)
   * @returns {string|null} - Normalized code (concatenated for codec), or null if invalid
   */
  function normalizeByPrefix(code, flat, prefixLen, delimiter) {
    // A whole word is itself; only a shortened or misspelt one goes by its first
    // letters. Four Japanese words share theirs with another word, and until
    // Dec 2026 each was read as whichever came first in the list, so 1 four-word
    // code in 125 opened somewhere else (B53).
    const wholeMap = new Map(), prefixMap = new Map();
    for (const word of flat) {
      wholeMap.set(normalizeAccents(word.toLowerCase()), word);
      // Normalize accents for prefix matching (Spanish, French)
      const prefix = normalizeAccents(word.slice(0, prefixLen).toLowerCase());
      if (prefixMap.has(prefix)) prefixMap.get(prefix).push(word);
      else prefixMap.set(prefix, [word]);
    }
    
    let words;
    
    // STEP 1: Try to split input into words using various delimiters
    // Try common delimiters: hyphen, space, middle dot, ideographic space, Chinese punctuation
    // Also handle ASCII fallbacks for Chinese (comma and period)
    if (code.includes('-')) {
      words = code.split('-').filter(w => w.length > 0);
    } else if (code.includes('、')) {  // Chinese dùnhào comma (primary Chinese delimiter)
      words = code.split('、').filter(w => w.length > 0);
    } else if (code.includes('，')) {  // Chinese fullwidth comma (primary Chinese delimiter)
      words = code.split('，').filter(w => w.length > 0);
    } else if (code.includes(',') && !code.match(/^\d+\.\d+,\d+\.\d+/)) {  // ASCII comma fallback (but not coordinates)
      words = code.split(',').filter(w => w.length > 0);
    } else if (code.includes(' ')) {
      words = code.split(/\s+/).filter(w => w.length > 0);
    } else if (code.includes('\u30FB')) {  // Middle dot ・ (Japanese)
      words = code.split('\u30FB').filter(w => w.length > 0);
    } else if (code.includes('\u3000')) {  // Ideographic space
      words = code.split('\u3000').filter(w => w.length > 0);
    } else if (delimiter && delimiter !== '' && code.includes(delimiter)) {
      words = code.split(delimiter).filter(w => w.length > 0);
    } else {
      // No delimiter found - try codec tokenization for concatenated input
      if (typeof GeoCodec !== 'undefined') {
        words = GeoCodec.tokenizeCode(code, flat);
      }
    }
    
    if (!words || words.length === 0) return null;
    
    // STEP 2: Normalize each word to canonical form via prefix matching
    const normalized = [];
    for (const word of words) {
      // Normalize accents and case for matching
      const prefix = normalizeAccents(word.slice(0, prefixLen).toLowerCase());
      const whole = normalizeAccents(word.toLowerCase());
      let canonical = wholeMap.get(whole);
      if (!canonical) {
        let near = prefixMap.get(prefix) || [];
        if (near.length > 1) near = near.filter(w => normalizeAccents(w.toLowerCase()).startsWith(whole));
        if (near.length === 1) canonical = near[0];        // two that fit: refuse, not guess
      }
      if (!canonical) {
        console.warn(`[CardRenderer] Unknown word prefix: "${word}" (prefix: "${prefix}")`);
        return null;
      }
      normalized.push(canonical);
    }
    
    // STEP 3: Return the words for the codec, with its own separator between them
    return normalized.join(typeof GeoCodec !== 'undefined' && GeoCodec.TOKEN_SEP || '');
  }

  // ============== HELPERS ==============
  
  /**
   * Open coordinates in the device's native maps application
   * @param {number} lat - Latitude
   * @param {number} lon - Longitude  
   * @param {string} label - Optional label for the pin
   */
  function openInMaps(lat, lon, label = 'Decoded Location') {
    // One maps hand-off for the whole app (js/ui/geosonify-nav.js): Apple Maps
    // on iPhone/iPad, Google Maps elsewhere — the same URLs as before. Pages
    // that load card-renderer without the nav module (starpin.html,
    // starpin-demo.html) get the same pin directly.
    if (typeof GeosonifyNav !== 'undefined') return GeosonifyNav.openPin(lat, lon, label);
    const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
    if (isApple) window.location.href = `maps://maps.apple.com/?q=${encodeURIComponent(label)}&ll=${lat},${lon}`;
    else window.open(`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`, '_blank');
  }
  
  function showToast(msg, style = 'default') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    
    // Apply style-specific colors
    if (style === 'success') {
      t.style.background = '#4CAF50';
    } else if (style === 'error') {
      t.style.background = '#f44336';
    }
    
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2000);
  }
  
  function formatMetric(m) {
    if (!isFinite(m) || m <= 0) return '0';
    if (m >= 1000) return (m/1000).toFixed(1) + ' km';
    if (m >= 1) return m.toFixed(1) + ' m';
    if (m >= 1e-2) return (m*1e2).toFixed(1) + ' cm';
    if (m >= 1e-3) return (m*1e3).toFixed(1) + ' mm';
    if (m >= 1e-6) return (m*1e6).toFixed(1) + ' µm';
    if (m >= 1e-9) return (m*1e9).toFixed(1) + ' nm';
    if (m >= 1e-12) return (m*1e12).toFixed(1) + ' pm';
    if (m >= 1e-15) return (m*1e15).toFixed(1) + ' fm';
    if (m >= 1e-18) return (m*1e18).toFixed(1) + ' am';
    return m.toExponential(1) + ' m';
  }

  // Imperial / US-survey ladder, mirroring formatMetric's one-decimal convention.
  // Thresholds at the canonical unit boundaries: mile (1609.344 m), foot
  // (0.3048 m), inch (0.0254 m), then thou/mil (1 inch = 1000 thou) and µin for
  // the micron range. Below that, scientific inches (parallels formatMetric's
  // toExponential fallback) so deep-iteration cells still render honestly.
  function formatImperial(m) {
    if (!isFinite(m) || m <= 0) return '0';
    const inch = m / 0.0254;
    if (m >= 1609.344) return (m/1609.344).toFixed(1) + ' mi';
    if (m >= 0.3048)   return (m/0.3048).toFixed(1) + ' ft';
    if (m >= 0.0254)   return inch.toFixed(1) + ' in';
    if (inch >= 1e-3)  return (inch*1e3).toFixed(1) + ' thou';   // 1 in = 1000 thou (mil)
    if (inch >= 1e-6)  return (inch*1e6).toFixed(1) + ' µin';
    return inch.toExponential(1) + ' in';
  }

  // Single funnel for ALL resolution rendering. One toggle (unitSystem) flips the
  // Precision readout, every card's .precision-display, and the ℹ️ line together.
  function formatLength(m) {
    return (getUnitSystem() === 'us') ? formatImperial(m) : formatMetric(m);
  }
  
  // Build the "Measurement uncertainty" line for the ℹ️ box from the source-of-
  // truth exact point's provenance. Returns null if no exact point / no module,
  // so callers simply omit the line. Scheme-independent (a property of how the
  // location was captured, not how it's displayed).
  function buildUncertaintyLine() {
    try {
      const getEx = (typeof GeosonifyMain !== 'undefined' && GeosonifyMain.getExact)
        ? GeosonifyMain.getExact
        : (typeof geosonify !== 'undefined' && geosonify.getExact ? geosonify.getExact : null);
      if (!getEx) {
        console.warn('[provenance] ℹ️ open: GeosonifyMain.getExact not available — uncertainty line skipped.');
        return null;
      }
      const pt = getEx();
      if (!pt || typeof pt.uncertaintyText !== 'function') {
        console.warn('[provenance] ℹ️ open: no exact point stored yet (drop a pin / get GPS first).');
        return null;
      }
      // Funnel the ±value through formatLength so the metric⇄US toggle flips the
      // ℹ️ line too. Rebuild from raw metres + basis rather than the module's own
      // hard-metric uncertaintyText(). Basis label kept verbatim (it's descriptive,
      // e.g. "map pin @ z18" / "typed, 6 dp"); only the leading ±metres is reunit-ed.
      let txt = null;
      try {
        const u = (typeof pt.uncertaintyMetres === 'function') ? pt.uncertaintyMetres() : null;
        if (u != null && isFinite(u) && u > 0) {
          const basis = (pt.meta && pt.meta.basis) ? ' (' + pt.meta.basis + ')' : '';
          txt = '±' + formatLength(u) + basis;
        } else {
          txt = pt.uncertaintyText();   // fallback to module's own text
        }
      } catch (e) { txt = pt.uncertaintyText(); }
      console.log('%c[provenance]%c ℹ️ uncertainty line:', 'color:#ffd54f;font-weight:bold', 'color:inherit', txt);
      return txt ? ('Measurement uncertainty: ' + txt) : null;
    } catch (e) {
      console.warn('[provenance] buildUncertaintyLine error:', e && e.message);
      return null;
    }
  }

  // ---- Precision-control state accessors (backed by AppState.encoding) -------
  // Safe before AppState exists (Node gate harness) and before any pin: default
  // to metric / custom so nothing downstream breaks if state isn't ready.
  function getUnitSystem() {
    try {
      if (typeof AppState !== 'undefined') {
        const u = AppState.get('encoding.unitSystem');
        if (u === 'us' || u === 'metric') return u;
      }
    } catch (e) {}
    return 'metric';
  }
  function getPrecisionMode() {
    try {
      if (typeof AppState !== 'undefined') {
        const m = AppState.get('encoding.precisionMode');
        if (m === 'auto' || m === 'human' || m === 'custom') return m;
      }
    } catch (e) {}
    return 'custom';
  }

  // INVERSE of getPrecisionText: target metres → fewest iterations whose cell is
  // equal-or-finer than target (never coarser than source), clamped to the card's
  // real [min,max]. "Cell size" = the LARGER of the two axes, so BOTH axes end up
  // ≤ target. Mirrors getPrecisionText's three families:
  //   • chess  → delegate to chessOf sibling (board inherits sibling's resolution)
  //   • vocab  → closed-form log inverse of the base^iterations formula
  //   • HEALPix / GIS → walk cellMetres({w,h}) over [min,max] (discrete standards;
  //     a card pinned at its max may be COARSER than target — that's correct, the
  //     standard simply can't express finer, exactly like HexByte's even-length cap)
  function resolutionToIterations(gridKey, targetMetres) {
    // Inverse of getPrecisionText, used by AUTO only: fewest iterations whose cell
    // is ≤ target (equal-or-finer; never coarser than source provenance), clamped
    // to the card's real [min,max]. "Cell size" = the LARGER of the two axes so
    // BOTH axes end up ≤ target. HUMAN does NOT use this — it applies fixed per-card
    // presets (HUMAN_PRESETS) independent of any metres target.
    const gd = CARD_GRIDS[gridKey];
    if (!gd) return 1;
    if (presentationOf(gd)) return resolutionToIterations(presentationOf(gd), targetMetres);
    // Fixed-iteration cards (ChromaCoord) are never re-iterated by Auto/Human:
    // the invert returns their immutable count regardless of target. applyPrecisionMode
    // also skips them (not adjustable), but guarding here makes the function itself
    // safe to call on a fixed card.
    if (gd.fixedIterations !== undefined) return gd.fixedIterations;

    // Effective clamp for this card, computed once so EVERY return path respects it
    // (incl. garbage targets and the null-grid fallback). Mirrors the per-family
    // min/max sources used below.
    let cMin, cMax;
    if (gd.healpix && typeof HealpixGrids !== 'undefined' && HealpixGrids.SCHEMES && HealpixGrids.SCHEMES[gd.healpix]) {
      cMin = HealpixGrids.SCHEMES[gd.healpix].minIterations; cMax = HealpixGrids.SCHEMES[gd.healpix].maxIterations;
    } else if (gd.gis && typeof GISGrids !== 'undefined' && GISGrids.SCHEMES && GISGrids.SCHEMES[gd.gis]) {
      cMin = GISGrids.SCHEMES[gd.gis].minIterations; cMax = GISGrids.SCHEMES[gd.gis].maxIterations;
    } else {
      cMin = gd.minIterations || 1;
      cMax = gd.dynamicIterations ? (typeof getQRUrlIterations === 'function' ? getQRUrlIterations() : (gd.maxIterations || cMin))
                                  : (gd.maxIterations || cMin);
    }
    const clamp = (n) => Math.max(cMin, Math.min(cMax, n));

    if (!isFinite(targetMetres) || targetMetres <= 0) {
      return clamp(gd.defaultIterations || cMin);
    }

    // HEALPix & GIS: discrete cellMetres({w,h}) ladder — find finest iter whose
    // larger axis ≤ target; if none qualifies (target finer than the standard),
    // return max (finest the standard offers). Both expose min/maxIterations on a
    // per-scheme object, and for HEALPix iterations IS the order (precisionText
    // does clampOrder(iterations) then cellMetres(order)).
    const ladder =
      (gd.healpix && typeof HealpixGrids !== 'undefined' && HealpixGrids.SCHEMES && HealpixGrids.SCHEMES[gd.healpix])
        ? (() => { const s = HealpixGrids.SCHEMES[gd.healpix];
            return { min: s.minIterations, max: s.maxIterations,
                     cell: (it) => s.cellMetres(it) }; })()
      : (gd.gis && typeof GISGrids !== 'undefined' && GISGrids.SCHEMES && GISGrids.SCHEMES[gd.gis])
        ? (() => { const s = GISGrids.SCHEMES[gd.gis];
            const lat = currentCardCoord ? currentCardCoord.lat : 0;
            const lon = currentCardCoord ? currentCardCoord.lon : 0;
            return { min: s.minIterations, max: s.maxIterations,
                     cell: (it) => s.cellMetres(it, lat, lon) }; })()
        : (gd.hpwords && typeof HealpixWords !== 'undefined')
          ? { min: HealpixWords.MIN_WORDS, max: HealpixWords.MAX_WORDS, cell: (it) => HealpixWords.cellMetres(it) }
        : null;
    if (ladder) {
      const EPS_L = 1e-9;
      let chosen = ladder.max;          // default: finest the standard offers
      for (let it = ladder.min; it <= ladder.max; it++) {
        const d = ladder.cell(it);
        const side = Math.max(d.w, d.h);
        if (side <= targetMetres * (1 + EPS_L)) { chosen = it; break; }  // finest that covers source
      }
      return clamp(chosen);
    }

    // Vocabulary grids: closed-form inverse of
    //   axisM = exp( ln(span° × m/°) − iterations·ln(base) )
    // The LARGER cell axis is the binding constraint (if the bigger side ≤ target,
    // the smaller side is too). Both axes shrink monotonically with iterations, so
    // the fewest iters with BOTH axes ≤ target is ceil(max(itLat, itLon)). A tiny
    // epsilon absorbs floating-point error so a target that lands exactly on an
    // iteration boundary (e.g. itLon = 3.0000000000000004) rounds to that equal
    // iteration rather than one needlessly-finer step (gate 2 "never needlessly finer").
    const grid = gd.grid;
    if (!grid) return clamp(gd.defaultIterations || cMin);   // data not bound: safe clamped default
    const rows = grid.length, cols = grid[0].length;
    const lat = currentCardCoord ? currentCardCoord.lat : 0;
    const mPerDegLat = 111319.9;
    const mPerDegLon = 111319.9 * Math.cos(lat * Math.PI / 180);
    const lnTarget = Math.log(targetMetres);
    const itLat = (Math.log(180 * mPerDegLat) - lnTarget) / Math.log(rows);
    const itLon = (Math.log(360 * mPerDegLon) - lnTarget) / Math.log(cols);
    const binding = Math.max(itLat, itLon);   // larger axis governs
    const EPS = 1e-9;
    let iters = Math.ceil(binding - EPS);     // fewest iters with both axes ≤ target
    if (!isFinite(iters)) iters = cMin;
    return clamp(iters);
  }

  // HUMAN mode = a FIXED preset of iteration counts per card — "the size of a human
  // with arms outstretched" (~1–2 m for most), hand-tuned, NOT derived from the pin's
  // precision. The metres shown drift slightly with latitude; that's fine and intended.
  // BIP39 is special: always 4 words, because 4 words is the human-communication-
  // friendly unit (not a metres target). Music is fine sub-metre. Keyed by gridKey;
  // chess inherits via chessOf so isn't listed. ChromaCoord (fixed) is never included.
  // Anchors confirmed at ChCh (~-43.5°): alphanumeric→2.0×2.9 m, hex-based→1.2×1.7 m,
  // music→~0.5–0.7 m, bip39→4 words, hphex→1.6 m.
  const HUMAN_PRESETS = {
    // vocabulary grids
    alphanumeric: 9,   // 6×6  → ~2 m
    nato:         9,   // 6×6  → ~2 m
    emoji:        5,   // 28×28→ ~1 m
    music:        8,   // 7×7  → ~3.5×5 m (8 octaves), confirmed
    base64:       8,   // 8×8  → ~1–2 m
    hexbyte:      6,   // 16×16→ ~1.2×1.7 m
    // BIP39 family — always 4 words (human-communication unit)
    bip39english: 4, bip39spanish: 4, bip39french: 4, bip39italian: 4,
    bip39portuguese: 4, bip39czech: 4, bip39japanese: 4, bip39korean: 4,
    bip39chinesesimplified: 4, bip39chinesetraditional: 4,
    // barcode cards (16×16 like hexbyte; qrurl is dynamic)
    qrhex: 6, qrbin: 6, datamatrix: 6, qrurl: 6,
    // HEALPix (order) — ~1.6 m
    hphex: 22, hpquad: 22, hp64: 22, hpmatrix: 22,
    // HEALPix words — 4 words = order 20 ≈ 6.2 m, the human unit
    hpbip39english: 4, hpbip39spanish: 4, hpbip39french: 4, hpbip39italian: 4,
    hpbip39portuguese: 4, hpbip39czech: 4, hpbip39japanese: 4, hpbip39korean: 4,
    hpbip39chinesesimplified: 4, hpbip39chinesetraditional: 4,
    hpbip39german: 4,
    // GIS — each standard's ~1–2 m level
    pluscode: 6, mgrs: 6, geohash: 9, h3: 15, rhealpix: 14, utm: 5, nztm: 5, bng: 6, mga: 5, localgrid: 5
  };

  // A card is ADJUSTABLE if it has a max and is not fixed. ChromaCoord
  // (fixedIterations) is excluded — Auto/Human never touch it. BIP39 family is
  // marked by prefixLength (shared by all 10 BIP39 grids, none else).
  function isAdjustableCard(gd) {
    return !!gd && gd.fixedIterations === undefined &&
           (gd.maxIterations !== undefined || gd.dynamicIterations);
  }
  function isBip39Card(gd) { return !!gd && gd.prefixLength !== undefined; }

  // Human preset for a card: explicit HUMAN_PRESETS entry, else fall back to the
  // card's defaultIterations (clamped). Chess delegates to its sibling.
  function humanIterationsFor(gridKey) {
    let gd = CARD_GRIDS[gridKey];
    if (!gd) return 1;
    if (presentationOf(gd)) return humanIterationsFor(presentationOf(gd));
    if (gd.fixedIterations !== undefined) return gd.fixedIterations;
    let n = (HUMAN_PRESETS[gridKey] !== undefined) ? HUMAN_PRESETS[gridKey]
          : (gd.defaultIterations || gd.minIterations || 1);
    // clamp to the card's real range
    const min = gd.minIterations || (gd.healpix && typeof HealpixGrids !== 'undefined' && HealpixGrids.SCHEMES[gd.healpix] && HealpixGrids.SCHEMES[gd.healpix].minIterations)
              || (gd.gis && typeof GISGrids !== 'undefined' && GISGrids.SCHEMES[gd.gis] && GISGrids.SCHEMES[gd.gis].minIterations) || 1;
    let max = (gd.healpix && typeof HealpixGrids !== 'undefined' && HealpixGrids.SCHEMES[gd.healpix] && HealpixGrids.SCHEMES[gd.healpix].maxIterations)
            || (gd.gis && typeof GISGrids !== 'undefined' && GISGrids.SCHEMES[gd.gis] && GISGrids.SCHEMES[gd.gis].maxIterations)
            || (gd.dynamicIterations ? (typeof getQRUrlIterations === 'function' ? getQRUrlIterations() : gd.maxIterations) : gd.maxIterations)
            || min;
    return Math.max(min, Math.min(max, n));
  }

  // Apply the current precision mode to every adjustable card, then re-render.
  //   custom → no-op on iterations (user-owned); just re-render so steppers show.
  //   auto   → target = getExact().meta.uncertaintyMetres (fallback Human if no pin).
  //   human  → per-card named target (BIP39 4 m, else 1.5 m).
  // Only cardState.iterations is touched; encode/decode/render read from it, so a
  // re-render flows everything downstream unchanged. defaultIterations is never
  // mutated (cold-start/Custom starting points stay put).
  function applyPrecisionMode() {
    const mode = getPrecisionMode();
    if (mode === 'custom') { renderCards(); return; }

    // Auto's source resolution from provenance (null-pin → fall back to Human presets).
    let autoTarget = null;
    if (mode === 'auto') {
      try {
        const getEx = (typeof GeosonifyMain !== 'undefined' && GeosonifyMain.getExact)
          ? GeosonifyMain.getExact
          : (typeof geosonify !== 'undefined' && geosonify.getExact ? geosonify.getExact : null);
        const pt = getEx ? getEx() : null;
        const u = pt && pt.meta && pt.meta.uncertaintyMetres;
        if (isFinite(u) && u > 0) autoTarget = u;
      } catch (e) {}
    }
    const useAuto = (mode === 'auto' && autoTarget != null);

    Object.keys(CARD_GRIDS).forEach(key => {
      const gd = CARD_GRIDS[key];
      if (!isAdjustableCard(gd)) return;            // ChromaCoord & non-steppable skip
      // Auto: finest cell still covering source (never coarser). Human (and Auto's
      // no-pin fallback): the card's FIXED human preset, latitude-independent.
      cardState.iterations[key] = useAuto
        ? resolutionToIterations(key, autoTarget)
        : humanIterationsFor(key);
    });
    saveCardState();
    renderCards();
    // Mode change (or, in Match mode, a provenance refinement) can change the
    // active card's iteration count → redraw its grid overlay on the map, same as
    // the steppers do. Safe no-op if the active card isn't a hierarchical grid.
    if (typeof MapManager !== 'undefined' && MapManager.refreshHierarchicalGrid) {
      try { MapManager.refreshHierarchicalGrid(); } catch (e) {}
    }
  }

  function getPrecisionText(gridKey, iterations) {
    const gd = CARD_GRIDS[gridKey];
    // Presentation cards (Chessboard / HEALPix ChromaCoord) borrow a sibling's
    // code: their resolution is the sibling's.
    const _presP = presentationOf(gd);
    if (_presP) {
      return getPrecisionText(_presP, iterations);
    }
    // Sky mode: a cell's resolution is an ANGLE, not a length. GeosonifySkyUnits
    // returns null on Earth — and null whenever a dependency is missing — so
    // every path below is untouched and the metric/US ladder stays the only
    // Earth behaviour. Placed after the presentation recursion deliberately:
    // Chessboard / HEALPix ChromaCoord borrow a sibling's code, so they must
    // resolve to the sibling first and then take the sibling's angle.
    if (typeof GeosonifySkyUnits !== 'undefined') {
      const skyText = GeosonifySkyUnits.cellText(gridKey, gd, iterations, currentCardCoord);
      if (skyText) return skyText;
    }
    if (gd && gd.hpwords && typeof HealpixWords !== 'undefined') {
      if (typeof GeosonifySkyUnits !== 'undefined' && GeosonifySkyUnits.isSky && GeosonifySkyUnits.isSky()
          && GeosonifySkyUnits.formatAngle) {
        // formatAngle takes ARCSECONDS (it previously received degrees here,
        // understating every sky size ×3600: 1 word read "5.18 arcsec", not 5.18°).
        const a = GeosonifySkyUnits.formatAngle(HealpixWords.cellArcsec(iterations));
        if (a) return `${a} × ${a} · ${HealpixWords.orderLabel(iterations)}`;
      }
      const d = HealpixWords.cellMetres(iterations);
      return `${formatLength(d.w)} × ${formatLength(d.h)} · ${HealpixWords.orderLabel(iterations)}`;
    }
    if (gd && gd.healpix && typeof HealpixGrids !== 'undefined') {
      // Funnel through formatLength (metric/US) instead of the module's own
      // hard-metric precisionText, so one toggle flips every card. cellMetres
      // returns {w,h} equal-area side (w===h).
      const s = HealpixGrids.SCHEMES && HealpixGrids.SCHEMES[gd.healpix];
      if (s && typeof s.cellMetres === 'function') {
        const k = (typeof HealpixGrids.clampOrder === 'function') ? HealpixGrids.clampOrder(iterations) : iterations;
        const d = s.cellMetres(k);
        return `${formatLength(d.w)} × ${formatLength(d.h)}`;
      }
      return HealpixGrids.precisionText(gd.healpix, iterations, currentCardCoord);
    }
    if (gd && gd.gis && typeof GISGrids !== 'undefined') {
      const s = GISGrids.SCHEMES && GISGrids.SCHEMES[gd.gis];
      if (s && typeof s.cellMetres === 'function') {
        const lat = currentCardCoord ? currentCardCoord.lat : 0;
        const lon = currentCardCoord ? currentCardCoord.lon : 0;
        const d = s.cellMetres(iterations, lat, lon);
        return `${formatLength(d.w)} × ${formatLength(d.h)}`;
      }
      return GISGrids.precisionText(gd.gis, iterations, currentCardCoord);
    }
    const grid = CARD_GRIDS[gridKey]?.grid;
    if (!grid) return '';
    const rows = grid.length, cols = grid[0].length;
    const lat = currentCardCoord ? currentCardCoord.lat : 0;
    const metersPerDegLat = 111319.9;
    const metersPerDegLon = 111319.9 * Math.cos(lat * Math.PI / 180);
    // Cell size = (degrees span / base^iterations) × metres-per-degree. At deep
    // iterations base^iterations overflows a double, so compute in log-space and
    // exponentiate — finite and accurate to fm and far below. The address itself
    // is exact (BigInt codec); this is just the on-screen measurement.
    const latM = Math.exp(Math.log(180 * metersPerDegLat) - iterations * Math.log(rows));
    const lonM = Math.exp(Math.log(360 * metersPerDegLon) - iterations * Math.log(cols));

    return `${formatLength(latM)} × ${formatLength(lonM)}`;
  }
  
  function getActiveEncoding(lat, lon) {
    if (rawModeActive) {
      return `${lat.toFixed(6)},${lon.toFixed(6)}`;
    }
    
    const gridKey = cardState.active;
    if (!gridKey || !CARD_GRIDS[gridKey]) {
      return `${lat.toFixed(6)},${lon.toFixed(6)}`;
    }
    
    const gridDef = CARD_GRIDS[gridKey];
    // GIS reference cards can't be privacy-transformed → redact under privacy mode
    // (H3 and rHEALPix take a passphrase, so only obfuscation redacts them).
    // HEALPix now PERMUTES (passphrase) and OBFUSCATES (index-shift) properly, so it
    // never redacts — it emits a real transformed code that decodes back with the key.
    if (gisRedacted(gridDef)) {
      return '████████';
    }
    // HEALPix words: compact output stays raw lat/lon so shapes/paths keep
    // working; a single point is shared as ?hpw<lang>[j]= by index.html
    // (hpwordsPointShare), overriding this.
    if (gridDef.hpwords) {
      return `${lat.toFixed(6)},${lon.toFixed(6)}`;
    }
    const isBarcodeCard = (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
    const iterations = isBarcodeCard ? getBarcodeIterations(gridKey)
      : (gridDef.fixedIterations !== undefined ? gridDef.fixedIterations 
        : (cardState.iterations[gridKey] || gridDef.defaultIterations));
    let code = encodeCardCoordinate(gridKey, lat, lon, iterations);
    
    // Add numeric checksum for BIP39 grids (always shown; tick button controls speaker readout only)
    if (CARD_GRIDS[gridKey]?.prefixLength && code) {
      // Strip delimiter for checksum calculation
      const gridDef = CARD_GRIDS[gridKey];
      const checksumNum = computeChecksumNumeric(code, gridKey);
      // Use checksumDelimiter if defined (Chinese uses 。), otherwise use ASCII period
      const checksumSep = gridDef?.checksumDelimiter || '.';
      code = `${code}${checksumSep}${checksumNum}`;
    }
    
    return code;
  }
  
  function isActiveCardEmoji() {
    if (rawModeActive) return false;
    return CARD_GRIDS[cardState.active]?.isEmoji || false;
  }

  // ============== TEXT BALANCING ==============
  
  function parseEmoji(str) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
      return Array.from(segmenter.segment(str), s => s.segment);
    }
    return [...str];
  }
  
  function splitIntoBalancedLines(items, maxPerLine) {
    const total = items.length;
    if (total <= maxPerLine) return [items];
    
    const numLines = Math.ceil(total / maxPerLine);
    const lines = [];
    let index = 0;
    
    for (let line = 0; line < numLines && index < total; line++) {
      const remaining = total - index;
      const linesLeft = numLines - line;
      const lineLength = Math.ceil(remaining / linesLeft);
      lines.push(items.slice(index, index + lineLength));
      index += lineLength;
    }
    return lines;
  }
  
  /**
   * Format a code for display with checksum.
   * Code has delimiters (hyphens, middle dots, Chinese commas, etc.)
   * If wrapping needed, break at middle delimiter for symmetry.
   * @param {string} code - The code with delimiters
   * @param {string} gridKey - Grid key
   * @param {string} checksumValue - The checksum (numeric)
   * @returns {string} HTML string
   */
  function formatCodeForDisplay(code, gridKey, checksumValue) {
    const gridDef = CARD_GRIDS[gridKey];
    const delimiter = gridDef?.delimiter;
    const checksumSep = gridDef?.checksumDelimiter || '.';
    
    // For grids with no delimiter, just display as-is with checksum
    if (delimiter === '' || delimiter === undefined || delimiter === null) {
      if (checksumValue) {
        return `${code}<span style="font-size:0.85em;opacity:0.5">${checksumSep}${checksumValue}</span>`;
      }
      return code;
    }
    
    // Split into segments
    const segments = code.split(delimiter);
    
    // If short enough, just display on one line
    const fullText = checksumValue ? `${code}${checksumSep}${checksumValue}` : code;
    if (fullText.length <= 28) {
      if (checksumValue) {
        return `${code}<span style="font-size:0.85em;opacity:0.5">${checksumSep}${checksumValue}</span>`;
      }
      return code;
    }
    
    // Need to wrap - find middle break point for symmetry
    // Include checksum as part of second half
    const midPoint = Math.ceil(segments.length / 2);
    const firstHalf = segments.slice(0, midPoint);
    const secondHalf = segments.slice(midPoint);
    
    // Build first line with trailing delimiter
    const firstLine = firstHalf.join(delimiter) + delimiter;
    
    // Build second line
    let secondLine = secondHalf.join(delimiter);
    if (checksumValue) {
      secondLine += `<span style="font-size:0.85em;opacity:0.5">${checksumSep}${checksumValue}</span>`;
    }
    
    return `${firstLine}<br>${secondLine}`;
  }
  
  /*
    Full-screen line plan for text codes with natural break points. Returns
    { lines: [{ text, html }], maxVw } or null (null = the old character wrap).
    text is for measuring; html carries the grey group separators.
  */
  function fullscreenLines(code, gridKey, gridDef) {
    if (typeof code !== 'string' || !code) return null;
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const portrait = (window.innerHeight || 0) > (window.innerWidth || 0);
    const SEP = '<span style="opacity:0.4;padding:0 0.08em;">-</span>';
    // groups -> lines: one group a line when upright and few enough, else two
    // or more a line, balanced; joined by a grey hyphen while groups are on.
    function fromGroups(groups, opts) {
      opts = opts || {};
      const sepOn = opts.sep !== false && codeGroupsOn();
      let per;
      if (portrait) per = groups.length <= (opts.maxLines || 4) ? 1 : Math.ceil(groups.length / (opts.maxLines || 4));
      else per = groups.length <= (opts.maxPerLandscape || 4) ? groups.length : Math.ceil(groups.length / 2);
      const lines = splitIntoBalancedLines(groups, Math.max(1, per)).map(g => ({
        text: g.join(sepOn ? '-' : ''),
        html: g.map(esc).join(sepOn ? SEP : '')
      }));
      return lines;
    }
    const hp = gridDef && gridDef.healpix;
    // 1. Grouped cards (alphanumeric thp-9da-hrg): break between groups.
    if (groupable(gridDef, code)) {
      return { lines: fromGroups(codeGroups(gridDef, code)), maxVw: 18 };
    }
    // 2. HEALPix quaternary f3.0123...: the face, then blocks of 4 digits.
    const q = hp === 'hpquad' ? /^(f\d{1,2}\.)([0-3]*)$/.exec(code) : null;
    if (q) {
      const g = [];
      for (let i = 0; i < q[2].length; i += 4) g.push(q[2].slice(i, i + 4));
      const body = fromGroups(g, { sep: false, maxLines: 3, maxPerLandscape: 3 });
      if (!g.length) return null;
      // join a line's blocks with a thin space so the blocks stay readable
      body.forEach((l, i) => { l.html = esc(l.text.replace(/(.{4})(?=.)/g, '$1 ')); l.text = l.text.replace(/(.{4})(?=.)/g, '$1 '); });
      return { lines: [{ text: q[1], html: esc(q[1]) }].concat(body), maxVw: 14 };
    }
    // 3. Hex-family codes (hex, HEALPix hex / base64, base64): fixed groups from
    //    the start, only when one line would be small. A trailing "@k" or
    //    ".face" stays with the last group.
    const hexFamily = hp === 'hphex' || hp === 'hp64' || gridKey === 'hexbyte' || gridKey === 'base64';
    if (hexFamily) {
      const m = /^([0-9A-Za-z_-]+)((?:[@.][0-9A-Za-z]+)?)$/.exec(code);
      if (!m) return null;
      const body = m[1], tail = m[2];
      if (body.length + tail.length <= (portrait ? 10 : 20)) return null;   // one line is already large
      const size = body.length > 16 ? 4 : 3;
      const g = [];
      for (let i = 0; i < body.length; i += size) g.push(body.slice(i, i + size));
      if (g.length > 1 && g[g.length - 1].length === 1) { g[g.length - 2] += g.pop(); }   // never a lone character
      g[g.length - 1] += tail;
      return { lines: fromGroups(g, { sep: false, maxLines: 5 }), maxVw: 16 };
    }
    // 4. Codes with spaces (RA / Dec, MGRS, ...): break only at the spaces.
    if (/\s/.test(code.trim())) {
      const toks = code.trim().split(/\s+/);
      const per = portrait ? Math.max(1, Math.ceil(toks.length / 3)) : Math.max(1, Math.ceil(toks.length / 2));
      const lines = splitIntoBalancedLines(toks, per).map(t => ({ text: t.join(' '), html: esc(t.join(' ')) }));
      return { lines, maxVw: 12 };
    }
    // 5. Long codes with separators but no spaces (22/164249523571503,
    //    J113020.2-433126): break after a separator, keeping it on the line above.
    if (code.length > (portrait ? 12 : 24)) {
      const parts = code.match(/[^/+\-]+[/+\-]?|[/+\-]/g) || [code];
      if (parts.length > 1) {
        const lines = splitIntoBalancedLines(parts, Math.ceil(parts.length / 2)).map(t => ({ text: t.join(''), html: esc(t.join('')) }));
        return { lines, maxVw: 12 };
      }
    }
    return null;
  }

  function renderBalancedCode(container, code, gridKey) {
    const gridDef = CARD_GRIDS[gridKey];
    const isEmoji = gridDef?.display === 'emoji';
    const isMusic = gridDef?.display === 'music';
    // PascalCase word-based grids (BIP39 grids have prefixLength). HEALPix
    // words are word cards too: without them here, nice-barely-parrot-thought.358
    // fell to the character wrap below and broke mid-word.
    const isHpWords = !!gridDef?.hpwords;
    const isWordBased = gridDef?.prefixLength || gridKey === 'nato' || isHpWords;
    const delimiter = gridDef?.delimiter;
    
    // Check if checksum should be displayed
    const supportsChecksum = gridDef?.prefixLength;
    const checksumOn = supportsChecksum;
    let checksumValue = null;
    if (checksumOn && code) {
      // Strip delimiter for checksum calculation
      checksumValue = computeChecksumNumeric(code, gridKey);
    }
    // HEALPix words carry their checksum IN the code (".358", or "。358" after
    // Chinese words): take it off so the words split cleanly, and show it the
    // way the BIP39 cards show theirs.
    if (isHpWords && code) {
      const m = /^(.*?)([.\u3002])(\d{3})$/.exec(code);
      if (m) { code = m[1]; checksumValue = m[3]; }
    }
    
    if (isEmoji) {
      const emojis = parseEmoji(code);
      let maxPerLine;
      if (emojis.length <= 3) maxPerLine = emojis.length;
      else if (emojis.length <= 6) maxPerLine = 3;
      else if (emojis.length <= 9) maxPerLine = 4;
      else maxPerLine = 5;
      
      const lines = splitIntoBalancedLines(emojis, maxPerLine);
      const widest = Math.max(...lines.map(l => l.length));
      const fontSize = Math.min(18, 85 / widest);
      
      container.style.fontSize = fontSize + 'vw';
      container.style.lineHeight = '1.2';
      container.style.textAlign = 'center';
      container.innerHTML = lines.map(line => `<div>${line.join('')}</div>`).join('');
      
    } else if (isMusic) {
      const notes = code.split(',').filter(n => n.trim());
      let notesPerLine;
      if (notes.length <= 3) notesPerLine = notes.length;
      else if (notes.length <= 6) notesPerLine = 3;
      else notesPerLine = 4;
      
      const lines = splitIntoBalancedLines(notes, notesPerLine);
      const lineStrings = lines.map(line => line.join(','));
      const maxLen = Math.max(...lineStrings.map(l => l.length));
      const fontSize = Math.min(10, 50 / Math.max(1, maxLen / 8));
      
      container.style.fontSize = fontSize + 'vw';
      container.style.lineHeight = '1.3';
      container.style.textAlign = 'center';
      container.innerHTML = lineStrings.map(line => `<div>${line}</div>`).join('');
      
    } else if (isWordBased) {
      // Split into words using delimiter or tokenization
      let words;
      if (delimiter) {
        // Has delimiter (hyphen, middle dot, Chinese comma)
        words = code.split(delimiter).filter(w => w.length > 0);
      } else if (typeof GeoCodec !== 'undefined') {
        // No delimiter - use tokenization with shuffled grid
        const shuffled = getShuffledGrid(gridKey);
        if (shuffled && shuffled.grid) {
          const flat = shuffled.grid.flat();
          words = GeoCodec.tokenizeCode(code, flat);
        }
        if (!words || words.length === 0) {
          words = [code];
        }
      } else {
        words = [code];
      }
      
      // Check orientation - portrait means each word on its own line
      const isPortrait = window.innerHeight > window.innerWidth;
      
      // Determine checksum separator for display
      const checksumSep = gridDef?.checksumDelimiter || '.';
      
      // Check if this is a CJK script (Japanese, Korean, Chinese)
      const isCJK = gridKey.startsWith('bip39japanese') || 
                    gridKey.startsWith('bip39korean') || 
                    gridKey.startsWith('bip39chinese') ||
                    (isHpWords && /^(japanese|korean|chinese)/.test(gridDef.hpwords));
      
      if (isPortrait && words.length > 1) {
        // Portrait: each word on its own line
        const fontSize = Math.min(12, 80 / Math.max(1, Math.max(...words.map(w => w.length))));
        
        container.style.fontSize = fontSize + 'vw';
        container.style.lineHeight = '1.4';
        container.style.textAlign = 'center';
        
        let html = words.map(w => `<div>${w}</div>`).join('');
        
        // Add checksum on its own line, smaller and grey
        if (checksumValue) {
          html += `<div style="font-size:0.7em;opacity:0.5;margin-top:0.3em">${checksumValue}</div>`;
        }
        
        container.innerHTML = html;
      } else {
        // Landscape mode
        const displayDelim = delimiter || '';
        const displayCode = words.join(displayDelim);
        const fullCode = checksumValue ? `${displayCode}${checksumSep}${checksumValue}` : displayCode;
        
        // For CJK scripts, check if we need to break into multiple lines
        // Break at delimiter positions if code is too long
        const maxCharsPerLine = isCJK ? 12 : 24;  // CJK characters are wider
        // Width per character, for capping the size so a line never runs off
        // the screen (NATO's TangoHotelPapa... did, at 10vw).
        const advance = isCJK ? 1.0 : 0.62;
        
        if (displayCode.length > maxCharsPerLine && words.length > 1) {
          // Find middle break point for balanced lines
          const midPoint = Math.ceil(words.length / 2);
          const firstHalf = words.slice(0, midPoint);
          const secondHalf = words.slice(midPoint);
          
          const firstLine = firstHalf.join(displayDelim) + (displayDelim || '');
          let secondLine = secondHalf.join(displayDelim);
          
          const maxLen = Math.max(firstLine.length, secondLine.length + (checksumValue ? checksumValue.length + 1 : 0));
          const fontSize = Math.min(10, 70 / Math.max(1, maxLen / 6), 88 / Math.max(1, maxLen * advance));
          
          container.style.fontSize = fontSize + 'vw';
          container.style.lineHeight = '1.4';
          container.style.textAlign = 'center';
          
          let html = `<div>${firstLine}</div><div>${secondLine}`;
          if (checksumValue) {
            html += `<span style="font-size:0.85em;opacity:0.5">${checksumSep}${checksumValue}</span>`;
          }
          html += '</div>';
          
          container.innerHTML = html;
        } else {
          // Single line
          const fontSize = Math.min(10, 70 / Math.max(1, fullCode.length / 10), 88 / Math.max(1, fullCode.length * advance));
          
          container.style.fontSize = fontSize + 'vw';
          container.style.lineHeight = '1.3';
          container.style.textAlign = 'center';
          
          let html = displayCode;
          if (checksumValue) {
            html += `<span style="font-size:0.85em;opacity:0.5">${checksumSep}${checksumValue}</span>`;
          }
          
          container.innerHTML = html;
        }
      }
      
    } else if (fullscreenLines(code, gridKey, gridDef)) {
      /*
        Text codes that have natural break points (v. 14 Oct 2026): grouped
        codes break between their groups, hex-family codes into fixed groups
        counted from the start (so the coarse part keeps its shape at every
        precision, as on the card), HEALPix quaternary after its face, and codes
        with spaces only at their spaces. Never inside a group or a number.
      */
      const plan = fullscreenLines(code, gridKey, gridDef);
      const widest = Math.max(...plan.lines.map(l => l.text.length));
      const CH_ADVANCE = 0.62;
      const W = window.innerWidth || 400, H = window.innerHeight || 700;
      // Fit the width, and the height (lines at 1.3em, in 70% of the screen).
      let fontSize = Math.min(plan.maxVw, 88 / Math.max(1, widest * CH_ADVANCE),
                              (0.7 * H / (plan.lines.length * 1.3)) / W * 100);
      fontSize = Math.max(3, fontSize);
      container.style.fontSize = fontSize + 'vw';
      container.style.lineHeight = '1.3';
      container.style.textAlign = 'center';
      container.style.overflowWrap = 'anywhere';
      container.innerHTML = plan.lines.map(l => `<div>${l.html}</div>`).join('');
    } else {
      let fontSize, charsPerLine;
      if (code.length > 60) { fontSize = 5; charsPerLine = 12; }
      else if (code.length > 40) { fontSize = 7; charsPerLine = 10; }
      else if (code.length > 25) { fontSize = 9; charsPerLine = 8; }
      else { fontSize = Math.min(14, 80 / Math.max(1, code.length / 12)); charsPerLine = 20; }
      
      /*
        CAP THE SIZE BY THE WIDTH THE LINE ACTUALLY NEEDS.

        The table above sets 14vw for anything up to 25 characters and only
        splits past 20, which assumes about ten characters fit across the screen.
        A monospace glyph advances roughly 0.62em, so 18 characters at 14vw wants
        156vw and simply ran off the edge — MOC and NUNIQ lost their trailing
        digits, which for a code is not a cosmetic problem: a truncated MOC is a
        different cell, silently.

        Measured for the four sky formats:
            22/164249523571503   18 ch  ->  156vw   overflowed
            234618267749167      15 ch  ->  130vw   overflowed
            J113020.2-433126     16 ch  ->  139vw   overflowed
            11h 30m ... 19.61s   31 ch  ->   45vw   was already fine

        Shrinking to fit is applied to the LONGEST line after splitting, and only
        ever reduces, so nothing that previously fitted changes size.
      */
      const lines = (code.length <= charsPerLine)
        ? [code]
        : (() => {
            const numLines = Math.ceil(code.length / charsPerLine);
            const perLine = Math.ceil(code.length / numLines);
            const out = [];
            for (let i = 0; i < code.length; i += perLine) out.push(code.slice(i, i + perLine));
            return out;
          })();

      const widest = Math.max(...lines.map(l => l.length));
      const CH_ADVANCE = 0.62;              // monospace em advance, measured
      fontSize = Math.min(fontSize, 88 / Math.max(1, widest * CH_ADVANCE));

      container.style.fontSize = fontSize + 'vw';
      container.style.lineHeight = '1.3';
      container.style.textAlign = 'center';
      // Belt and braces: if a glyph is wider than assumed, break rather than
      // clip. Losing a line break is survivable; losing digits is not.
      container.style.overflowWrap = 'anywhere';
      container.style.wordBreak = 'break-all';
      container.innerHTML = lines.map(line => `<div>${line}</div>`).join('');
    }
  }
  
  function balanceCodeForCell(code, gridKey, maxCharsPerLine) {
    if (!code) return '';
    const gridDef = CARD_GRIDS[gridKey];
    const isEmoji = gridDef?.display === 'emoji';
    const isMusic = gridDef?.display === 'music';
    // PascalCase word-based grids (BIP39 grids have prefixLength)
    const isWordBased = gridDef?.prefixLength || gridKey === 'nato';
    const delimiter = gridDef?.delimiter;
    
    if (isEmoji) {
      const emojis = parseEmoji(code);
      if (emojis.length <= 3) return code;
      const lines = splitIntoBalancedLines(emojis, Math.min(maxCharsPerLine, 3));
      return lines.map(line => line.join('')).join('\n');
    } else if (isMusic) {
      const notes = code.split(',').filter(n => n.trim());
      if (notes.length <= 2) return notes.join(',');
      const lines = splitIntoBalancedLines(notes, 3);
      return lines.map(line => line.join(',')).join('\n');
    } else if (isWordBased) {
      // Code already has delimiters - just return as-is
      return code;
    } else {
      if (code.length <= maxCharsPerLine) return code;
      const numLines = Math.ceil(code.length / maxCharsPerLine);
      const perLine = Math.ceil(code.length / numLines);
      const lines = [];
      for (let i = 0; i < code.length; i += perLine) {
        lines.push(code.slice(i, i + perLine));
      }
      return lines.join('\n');
    }
  }

  // ============== SPECIAL RENDERERS ==============
  
  /*
    The Sky neighbours card: a patch of the real sky with your dot on it, and a
    list of the stars standing at your address.

    Two things happen here that cannot happen in the synchronous formatter:

      THE PICTURE. CDS's hips2fits renders a cutout of any HiPS survey at any
      position and returns it as an ordinary image, so this needs no library and
      no canvas -- an <img>, with markers positioned over it. The image is
      appended only on load, so a failed request leaves no broken-image icon and
      no gap; the list stands on its own.

      THE DEEP CATALOGUE. The formatter is synchronous, so it can only reach the
      1,765-star embedded catalogue -- where the typical neighbour is 269 km away
      read as ground distance. A VizieR lookup gets within about a kilometre, but
      it is a promise. So the local answer renders immediately and the remote one
      replaces it if and when it lands. Same progressive pattern the sky view
      uses for Aladin imagery: something correct at once, better shortly.

    Redacts wholesale under passphrase/obfuscation. A thumbnail centred on your
    position IS your position, drawn at a few hundred metres per pixel -- it
    would defeat privacy mode more completely than the coordinate it sits beside.
  */
  // No escaper exists in this module, and the sky-neighbours list carries star
  // names straight from a remote catalogue into innerHTML. Escaping is not
  // optional there.
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /*
    The anchor the sky thumbnail is currently drawn at, so a repaint can tell
    whether the picture actually needs re-requesting. Module-level rather than
    per-card because only one Sky neighbours card can exist.
  */
  let _skyThumbState = { _card: null, _fs: null };
  // The last successfully painted neighbours, so a rebuilt card can show the
  // right thing at the right height before its lookup resolves.
  let _skyLastEntries = null;

  /*
    WHAT THE CARD ACTUALLY SAID, kept so the copy button has something to copy.

    Every other card's clipboard content is its `code`, and the copy handler
    ends in writeText(plainCodeWithChecksum). This card's code is the literal
    '\u2026' placeholder from the skystar formatter -- the real content arrives
    asynchronously and is written straight into the DOM -- so copy was faithfully
    putting an ellipsis on the clipboard.

    Recorded here rather than scraped back out of the DOM because there are two
    DOMs (card and fullscreen) showing the same answer, and the fullscreen
    long-press fires against whichever exists. One record, both paths.
  */
  let _skyLastCopy = null;

  /*
    Written for logging a visit, not for reading in place: coordinates first so
    the entry is anchored, then one line per star with the walk and the
    distance, then the picture's URL so the sky you saw can be recovered later.
  */
  function skyNeighboursCopyText() {
    const c = _skyLastCopy;
    if (!c || !c.lines || !c.lines.length) return null;
    const head = 'Sky neighbours \u2014 ' +
                 c.lat.toFixed(6) + ', ' + c.lon.toFixed(6);
    return [head].concat(c.lines)
                 .concat([c.caption, c.url])
                 .filter(Boolean).join('\n');
  }

  function renderSkyNeighbours(card, coord, redacted, opts) {
    opts = opts || {};
    const thumb = card.querySelector('.skyneighbours-thumb');
    const list = card.querySelector('.skyneighbours-list');
    if (!thumb || !list || !coord) return;

    if (redacted) { thumb.innerHTML = ''; return; }
    // The lookup sends the position to VizieR and hips2fits, so none while
    // outside lookups are off (window.GeosonifyPrivacy in index.html).
    const _priv = (typeof window !== 'undefined') ? window.GeosonifyPrivacy : null;
    if (_priv && _priv.lookupsOff && _priv.lookupsOff()) {
      thumb.innerHTML = '';
      list.innerHTML = '<div class="skyneighbours-note">Star lookup is off: this place is private, so it is not sent to the star catalogues.</div>';
      return;
    }

    const N = (typeof GeosonifySkyNeighbour !== 'undefined')
      ? GeosonifySkyNeighbour
      : (typeof window !== 'undefined' ? window.GeosonifySkyNeighbour : null);
    if (!N) return;

    const dec = coord.lat;
    const ra = ((coord.lon % 360) + 360) % 360;
    // Fullscreen passes a larger size. Its own anchor state, so opening
    // fullscreen never invalidates the card's picture behind it.
    const PX = opts.px || 120;
    const stateKey = opts.px ? '_fs' : '_card';

    /*
      FIELD SIZED TO THE DATA, not fixed.

      A 20 arcsec field is the right frame for a Gaia neighbour (~8.6 arcsec,
      266 m) but wrong for everything else: a UCAC4 neighbour sits near 34
      arcsec and would fall outside it, and an embedded-catalogue one is degrees
      away and will never fit at any sane zoom. A fixed field would show your dot
      alone and look broken.

      So: 2.5x the nearest separation, clamped to 20..300 arcsec (620 m .. 9.3 km
      of ground). The clamp is what keeps it honest -- when the nearest star is
      genuinely 4 degrees off, the picture becomes "the sky at your address" with
      your dot on it, which is true, rather than a zoomed-out starfield
      pretending the neighbours are nearby. The caption states the field so the
      scale is never guessed.
    */
    /*
      FRAME THE FURTHEST NEIGHBOUR, NOT THE NEAREST.

      Sizing on the nearest star gave a 20 arcsec field -- 618 m of ground --
      which cropped the other two out entirely and showed a patch too small to
      place yourself in. The interesting picture is the one that holds all three
      and enough sky around them to be a neighbourhood.

      So: the furthest neighbour must sit inside the half-field with margin.
      half >= furthest, and 1.8x margin gives field = 3.6 x furthest. With the
      three stars at 226/363/443 m that is 51 arcsec -- 1.6 km of ground -- which
      is the frame worth looking at.

      Uses star.sepDeg, the separation measured AT THE QUERY POINT, so it does
      not drift as you walk; the offsets change but the field does not.
    */
    function fovFor(entries) {
      const furthest = entries.reduce((m, e) => {
        const s = e.star && typeof e.star.sepDeg === 'number' ? e.star.sepDeg : null;
        return (s !== null && s > m) ? s : m;
      }, 0);
      if (!furthest) return 60;
      return Math.max(40, Math.min(300, furthest * 3600 * 3.6));
    }

    function fovCaption(fovArcsec, dec) {
      const metres = fovArcsec / 3600 * 111319.9;
      const ground = metres < 1000 ? Math.round(metres) + ' m'
                                   : (metres / 1000).toFixed(1) + ' km';
      const ang = fovArcsec < 60 ? fovArcsec.toFixed(0) + '\u2033'
                                 : (fovArcsec / 60).toFixed(1) + '\u2032';
      return ang + ' across \u00b7 ' + ground + ' on the ground';
    }

    /*
      Re-anchor when the dot reaches 35% of the half-field from the anchor, so it
      never gets near the edge. Compared in ANGLE, not metres, because the frame
      is an angular field -- converting to ground and back would drag cos(dec) in
      for no reason.
    */
    function state() { return _skyThumbState[stateKey]; }

    function needsReanchor() {
      if (!state()) return true;
      const a = state().anchor;
      const dRa = ((ra - a.ra + 540) % 360 - 180) * Math.cos(dec * Math.PI / 180);
      const dDec = dec - a.dec;
      const offArcsec = Math.sqrt(dRa * dRa + dDec * dDec) * 3600;
      return offArcsec > (state().fov / 2) * 0.35;
    }

    function paint(entries) {
      /*
        Deterministic from the entries, never retained. Retaining it meant the
        card kept a field computed from an OLDER entry set while fullscreen
        computed a fresh one, so the two showed different scales for the same
        stars. Since sepDeg is fixed at query time and the entries are cached,
        recomputing is already stable -- the retention bought nothing and cost
        agreement.
      */
      const FOV = fovFor(entries);
      const lines = entries.map(e => N.describe(e));
      const note = entries.some(e => e.coarse) ? N.coarseNote() : '';
      list.innerHTML = lines.map(l =>
        '<div class="skyneighbours-line">' + escapeHtml(l) + '</div>').join('') +
        (note ? '<div class="skyneighbours-note">' + escapeHtml(note) + '</div>' : '');

      /*
        THE IMAGE IS ANCHORED, NOT RECENTRED.

        Centring the cutout on your LIVE position meant a new URL on every GPS
        tick, so the image was re-requested and re-decoded continuously -- the
        strobe. It also hammered CDS for pictures of almost the same patch of
        sky.

        The anchor is the point the star list was fetched for, and it holds as
        long as the list does. Your dot then MOVES INSIDE the frame, which is
        both cheaper and better: you can see yourself crossing the field toward a
        star instead of the star jumping to stay centred.

        Re-anchor only when the dot approaches the edge -- 35% of the half-field,
        so it never actually leaves. The <img> element is replaced only when the
        URL genuinely changes; on every other tick the markers move and the
        picture stays put.
      */
      const anchor = (state() && state().url && !needsReanchor())
        ? state().anchor
        : { dec: dec, ra: ra };
      const url = N.thumbnailUrl(anchor.dec, anchor.ra, { px: PX, fovArcsec: FOV });
      /*
        The URL stays the hips2fits one: it is the state key and what Copy
        reports. The PICTURE comes through GeosonifySkyCutout when it is loaded,
        which makes it on the device from a working DSS2 copy (CSIRO, ESA,
        MAST) and falls back to this URL. Added in the 2026 CDS outage, when
        hips2fits was down and every thumbnail was black.
      */
      const skySrc = (u) => (window.GeosonifySkyCutout ? window.GeosonifySkyCutout.src(u) : Promise.resolve(u));

      /*
        The height-reserving placeholder is a plain div, so the frame lookup
        below does not find it and would append the real picture BENEATH it --
        two black squares stacked, which is exactly what appeared on first load
        and vanished on the next tick once a frame existed. Remove it first.
      */
      const ph = thumb.querySelector('.skyneighbours-placeholder');
      if (ph) ph.remove();

      let wrap = thumb.querySelector('.skyneighbours-frame');
      const freshDom = !wrap;
      if (freshDom) {
        wrap = document.createElement('div');
        wrap.className = 'skyneighbours-frame';
        wrap.style.cssText = 'position:relative;width:' + PX + 'px;height:' + PX +
          'px;border-radius:8px;overflow:hidden;background:#0b0f19;';
        const img = document.createElement('img');
        img.className = 'skyneighbours-img';
        img.width = PX; img.height = PX;
        img.alt = 'sky at these coordinates';
        img.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover;';
        /*
          SET THE SRC IMMEDIATELY ON A FRESH ELEMENT.

          renderCards() replaces the entire card on every coordinate change, so
          `thumb` is a brand new node each GPS tick while _skyThumbState survives
          in the closure. The result: a new empty <img>, then the URL-changed
          test below sees the SAME url as last time and skips the preload — so
          nothing ever assigned a src and the picture went black after the first
          fix. State outliving the DOM it describes.

          Assigning here is free: the browser has the image cached from the
          previous tick, so it paints from cache without a request.
        */
        skySrc(url).then((u) => { img.src = u; });
        wrap.appendChild(img);
        thumb.appendChild(wrap);
      }

      if (!freshDom && (!state() || state().url !== url)) {
        /*
          PRELOAD, THEN SWAP. Assigning a new src directly clears the element
          while the replacement downloads, so every re-anchor flashed the dark
          background -- a slower strobe, but a strobe. Fetching into a detached
          Image first means the swap happens from cache and is instantaneous.

          The isConnected guard matters because renderCards() replaces the whole
          card: a load resolving afterwards must not write into an orphan.
        */
        // document.createElement rather than new Image(): the Image constructor
        // is a window global, and this module is also exercised in contexts that
        // provide a document without it. A throw here would kill the whole
        // paint, taking the markers and the list down with the picture.
        const pre = document.createElement('img');
        skySrc(url).then((u) => {
          pre.onload = () => {
            if (!wrap.isConnected) return;
            const live = wrap.querySelector('.skyneighbours-img');
            if (live) live.src = u;
          };
          pre.onerror = () => { /* keep whatever is showing; dark is fine */ };
          pre.src = u;
        });
      }
      _skyThumbState[stateKey] = { url: url, anchor: anchor, fov: FOV };

      // Markers are rebuilt every tick; the picture underneath is not.
      const oldSvg = wrap.querySelector('svg');
      if (oldSvg) oldSvg.remove();

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', PX);
      svg.setAttribute('height', PX);
      svg.style.cssText = 'position:absolute;inset:0;pointer-events:none;';

      /*
        CALLOUTS, NOT LABELS PINNED TO THE RINGS.

        The first version put each name beside its own marker. That is fine
        until the markers are close together, which is exactly the case that
        matters: the field of view is computed as the furthest star times 3.6,
        so the stars ALWAYS cluster in the middle third of the picture, and the
        nearer they are to you the tighter they cluster. Three nineteen-digit
        designations then land on top of each other and on the stars, and the
        one picture that was supposed to answer "which ring do I walk to"
        answers nothing.

        The fix is the one a field guide or an exploded diagram uses: put the
        text where there is room, and draw a stem back to the thing it names.
        Here the room is guaranteed -- the same 3.6x framing that crowds the
        centre leaves the outer band empty sky, every time.

        Three parts to it:

          1. MEASURE. Text is placed by its real width (getComputedTextLength),
             not an estimate, so the right-hand column can be right-aligned to
             the frame edge without guessing where a proper-font designation
             ends.
          2. STACK. Each callout wants to sit at its marker's height; when two
             want the same band, they are pushed apart and the whole column
             slides back inside the frame if it overflows.
          3. STEM. A two-segment leader -- a diagonal from the marker to a
             shoulder at the label's height, then a short horizontal run into
             the text. The bend reads as deliberate; a single slanted line into
             the middle of a word does not.

        The designation is what you log and the offset is what you walk, so
        both stay, on two lines. The offset is taken from the entry rather than
        recomputed, so the stem's text and the list below can never disagree.
      */
      const LABELS = PX >= 240;
      const SVG_NS = 'http://www.w3.org/2000/svg';
      const PAD = 6;
      const FS = PX >= 420 ? 11 : 10;     // designation
      const FS2 = FS - 1;                 // offset line
      const LINE = FS + 2;

      /*
        Halo via paint-order, not a duplicated shadow element. These sit on a
        photograph of a starfield whose local brightness is unknown and varies
        across the label itself -- a drop shadow is legible over the dark parts
        and invisible over a bright star, which is precisely where a label is
        most likely to land. A stroke drawn under the fill is legible over
        anything.
      */
      function labelLine(text, fill, size) {
        const t = document.createElementNS(SVG_NS, 'text');
        t.setAttribute('font-size', size);
        t.setAttribute('font-family', 'ui-monospace,SFMono-Regular,Menlo,monospace');
        t.setAttribute('fill', fill);
        t.setAttribute('stroke', '#000');
        t.setAttribute('stroke-width', 3);
        t.setAttribute('stroke-linejoin', 'round');
        t.setAttribute('opacity', 0.95);
        t.style.paintOrder = 'stroke fill';
        // textContent, never innerHTML: these names arrive from a remote
        // catalogue, and this is the one place in the card that could put them
        // into the document unescaped.
        t.textContent = text;
        return t;
      }

      // The SVG has to be in the document before any text can be measured.
      wrap.appendChild(svg);

      const marks = [];
      N.thumbnailMarkers(anchor.dec, anchor.ra,
                         entries.concat([{ star: { ra: ra, dec: dec, name: 'you' }, __self: true }]),
                         { px: PX, fovArcsec: FOV }).forEach((m, i, all) => {
        // thumbnailMarkers puts the ANCHOR at index 0; the real "you" is the
        // extra entry appended above, since the anchor is no longer where you
        // are standing.
        if (i === 0) return;
        m.self = (i === all.length - 1);
        if (!m.self && m.inFrame === false) return;
        m.entry = m.self ? null : entries[i - 1];
        marks.push(m);
      });

      if (LABELS && marks.length) {
        const leaderLayer = document.createElementNS(SVG_NS, 'g');
        const textLayer = document.createElementNS(SVG_NS, 'g');

        // ---- 1. build and measure ----
        marks.forEach(m => {
          const g = document.createElementNS(SVG_NS, 'g');
          const off = m.entry && m.entry.offset;
          m.lines = [];
          if (m.self) {
            m.lines.push(labelLine('you are here', '#fca5a5', FS));
          } else {
            m.lines.push(labelLine(m.label || '', '#86efac', FS));
            if (off) m.lines.push(labelLine(
              N.formatDistance(off.metres) + ' ' + off.compass, '#e2e8f0', FS2));
          }
          m.lines.forEach(t => g.appendChild(t));
          textLayer.appendChild(g);
          m.g = g;
        });
        svg.appendChild(leaderLayer);
        svg.appendChild(textLayer);

        marks.forEach(m => {
          m.w = m.lines.reduce((max, t) => {
            // getComputedTextLength throws or returns 0 on a detached node;
            // monospace makes the fallback estimate reliable enough to lay out.
            let w = 0;
            try { w = t.getComputedTextLength(); } catch (e) { w = 0; }
            if (!w) w = (t.textContent || '').length * FS * 0.6;
            return Math.max(max, w);
          }, 0);
          m.h = (m.lines.length - 1) * LINE;
        });

        /*
          One column or two? Two long designations facing each other across a
          narrow picture would collide in the middle no matter how carefully
          each side is stacked, because the stacking is per-side. So if the
          widest label cannot fit in half the frame, everything goes into a
          single column on the emptier side.
        */
        const widest = marks.reduce((a, m) => Math.max(a, m.w), 0);
        const twoSided = widest <= (PX - 3 * PAD) / 2;
        const centroidX = marks.reduce((a, m) => a + m.x, 0) / marks.length;

        marks.forEach(m => {
          m.side = twoSided ? (m.x < PX / 2 ? 'left' : 'right')
                            : (centroidX > PX / 2 ? 'left' : 'right');
        });

        // ---- 2. stack, per side ----
        ['left', 'right'].forEach(side => {
          const col = marks.filter(m => m.side === side)
                           .sort((a, b) => a.y - b.y);
          if (!col.length) return;
          const top = PAD + FS, bottom = PX - PAD;
          let cursor = top;
          col.forEach(m => {
            m.ly = Math.max(m.y, cursor);
            cursor = m.ly + m.h + LINE * 0.7;
          });
          const overflow = (cursor - LINE * 0.7) - bottom;
          if (overflow > 0) col.forEach(m => { m.ly = Math.max(top, m.ly - overflow); });
        });

        // ---- 3. place text, then draw the stem to it ----
        marks.forEach(m => {
          const lx = m.side === 'left' ? PAD : PX - PAD - m.w;
          m.lines.forEach((t, k) => {
            t.setAttribute('x', lx);
            t.setAttribute('y', m.ly + k * LINE);
          });

          const attachX = m.side === 'left' ? lx + m.w + 5 : lx - 5;
          const attachY = m.ly - FS * 0.35 + m.h / 2;
          // A stem shorter than the marker itself is just clutter.
          if (Math.hypot(attachX - m.x, attachY - m.y) < 14) return;
          const shoulderX = attachX + (m.side === 'left' ? 14 : -14);
          const pts = m.x + ',' + m.y + ' ' +
                      shoulderX + ',' + attachY + ' ' +
                      attachX + ',' + attachY;
          [['#000', 3, 0.55], [m.self ? '#fca5a5' : '#4ade80', 1, 0.85]]
            .forEach(([stroke, w, op]) => {
              const p = document.createElementNS(SVG_NS, 'polyline');
              p.setAttribute('points', pts);
              p.setAttribute('fill', 'none');
              p.setAttribute('stroke', stroke);
              p.setAttribute('stroke-width', w);
              p.setAttribute('stroke-linejoin', 'round');
              p.setAttribute('stroke-linecap', 'round');
              p.setAttribute('opacity', op);
              leaderLayer.appendChild(p);
            });
        });
      }

      // Rings last, so a stem always tucks under the marker it points at.
      marks.forEach(m => {
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('cx', m.x); c.setAttribute('cy', m.y);
        c.setAttribute('r', m.self ? 3.5 : 2.5);
        c.setAttribute('fill', m.self ? '#f87171' : 'none');
        c.setAttribute('stroke', m.self ? '#fff' : '#4ade80');
        c.setAttribute('stroke-width', m.self ? 1 : 1.4);
        svg.appendChild(c);
      });

      const oldCap = thumb.querySelector('.skyneighbours-scale');
      if (oldCap) oldCap.remove();
      const cap = document.createElement('div');
      cap.className = 'skyneighbours-scale';
      cap.style.cssText = 'font-size:10.5px;opacity:0.55;margin-top:4px;text-align:center;';
      cap.textContent = fovCaption(FOV, dec);
      thumb.appendChild(cap);

      _skyLastCopy = {
        lat: coord.lat, lon: coord.lon,
        lines: lines, caption: cap.textContent, url: url
      };
    }

    /*
      REMOTE FIRST. The embedded catalogue is not used as a fallback here.

      A neighbour 450 km away reads the same from one side of a city to the
      other, so it never changes and never tells you anything -- but it looks
      like an answer, which is worse than an empty card. When the deep catalogue
      cannot be reached, the card says so.
    */
    /*
      Only announce a lookup when one is actually going to happen. While
      tracking, the cached answer is reused for a suburb's worth of walking (see
      the validity rule in geosonify-sky-neighbour.js), so replacing the list
      with "Looking up..." on every GPS tick made the card strobe. If the cache
      still holds, the previous lines stay on screen and are simply repainted
      with fresh distances.
    */
    if (!N.lookup) return;

    /*
      PAINT THE LAST KNOWN ANSWER SYNCHRONOUSLY, BEFORE THE PROMISE.

      renderCards() rebuilds the card on every GPS tick, and even a cached lookup
      resolves a microtask later. So for one frame the card was an empty box, then
      three lines and a picture — and because a card growing by ~150 px pushes
      everything below it, the whole list JERKED on every refresh. That is the
      scroll jump: not a scroll bug, a layout one.

      Repainting the remembered entries first means the fresh DOM is the right
      height immediately. The promise then overwrites it with the same or better
      content, and nothing moves.
    */
    const willFetch = !(N.cacheValid && N.cacheValid(dec, coord.lon, { limit: 3 }));
    if (_skyLastEntries && _skyLastEntries.length) {
      try { paint(_skyLastEntries); } catch (e) {}
    } else if (willFetch) {
      list.innerHTML = '<div class="skyneighbours-note">Looking up the stars at ' +
                       'your address\u2026</div>';
      // Reserve the picture's height so the card does not grow when it arrives.
      thumb.innerHTML = '<div class="skyneighbours-placeholder" style="width:' + PX +
                        'px;height:' + PX + 'px;border-radius:8px;background:#0b0f19;"></div>';
    }
    try {
      N.lookup(dec, coord.lon, { limit: 3 }).then(res => {
        if (!card.isConnected) return;        // renderCards() replaced us
        if (res && res.status === 'ok' && res.entries.length) {
          _skyLastEntries = res.entries;
          paint(res.entries);
          return;
        }
        _skyLastEntries = null;
        _skyLastCopy = null;
        const why = (res && res.status === 'none') ? N.emptyNote(1) : N.offlineNote();
        list.innerHTML = '<div class="skyneighbours-note">' + escapeHtml(why) + '</div>';
        thumb.innerHTML = '';
      }).catch(() => {
        if (!card.isConnected) return;
        list.innerHTML = '<div class="skyneighbours-note">' +
                         escapeHtml(N.offlineNote()) + '</div>';
      });
    } catch (e) {}
  }

  function renderChromaCoord(hexCode, container, variant) {
    if (!container) return;
    container.innerHTML = '';
    if (typeof RGB111Lib !== 'undefined' && RGB111Lib.generateCanvas) {
      const canvas = RGB111Lib.generateCanvas(hexCode, { size: 120, borderWidth: 0.5, notchSize: 0.5, variant: variant || 'standard' });
      canvas.className = 'chroma-canvas';
      container.appendChild(canvas);
    }
  }
  // Map a card key to its ChromaCoord variant (the HEALPix ChromaCoord draws the
  // black centre diamond; the standard one doesn't).
  function chromaVariantFor(gridKey) {
    const def = CARD_GRIDS[gridKey];
    return (def && def.chromaOf === 'hphex') ? 'healpix' : 'standard';
  }

  // ============== BARCODE RENDERERS ==============

  /**
   * Get QR-URL iteration count from BarcodeLib, with fallback
   */
  function getQRUrlIterations() {
    if (typeof BarcodeLib !== 'undefined' && BarcodeLib.getQRUrlIterations) {
      return BarcodeLib.getQRUrlIterations();
    }
    // Fallback: calculate locally
    const loc = window.location;
    const baseUrl = (loc.origin === 'null' || !loc.origin)
      ? loc.href.split('?')[0] + '?'
      : loc.origin + loc.pathname + '?';
    const worstPrefix = baseUrl + 'oh=';
    const caps = [0, 17, 32, 53, 78, 106, 134, 154, 192, 230, 271];
    for (let v = 1; v <= 10; v++) {
      const spare = caps[v] - worstPrefix.length;
      const iters = Math.floor(spare / 2);
      if (iters >= 6) return iters;
    }
    return 6;
  }

  /**
   * Get iterations for a barcode card (handles dynamic qrurl)
   */
  // A HEALPix code with its order, wherever a card shows, copies or prints it:
  // "@k" when the length alone would be read as a deeper order (odd orders for
  // hphex, orders not a multiple of 3 for hp64), nothing when it would not.
  // The same rule as links (withHealpixOrder in index.html).
  function withHealpixOrderMark(gridKey, code) {
    const gd = CARD_GRIDS[gridKey];
    if (!gd || !gd.healpix || typeof HealpixGrids === 'undefined') return code;
    if (typeof code !== 'string' || !code || code.indexOf('@') !== -1) return code;
    const k = cardState.iterations[gridKey] || gd.defaultIterations;
    if (!k) return code;
    try {
      if (HealpixGrids.inferOrder(gd.healpix, code) === k) return code; // even: clean
    } catch (e) { /* fall through to suffixed form */ }
    return code + '@' + k;
  }

  function getBarcodeIterations(gridKey) {
    const gridDef = CARD_GRIDS[gridKey];
    if (!gridDef) return 6;
    if (gridDef.dynamicIterations) {
      // QR-URL: max is computed from URL length, user can reduce with ±
      const dynMax = getQRUrlIterations();
      const userIter = cardState.iterations[gridKey];
      const min = gridDef.minIterations || 3;
      if (userIter !== undefined && userIter < dynMax) {
        return Math.max(min, userIter);
      }
      return dynMax;
    }
    return gridDef.fixedIterations || cardState.iterations[gridKey] || gridDef.defaultIterations || 6;
  }

  /**
   * Render a QR code barcode into a container element
   * @param {string} content - Text to encode (hex for qrhex, URL for qrurl)
   * @param {HTMLElement} container
   * @param {string} gridKey - 'qrhex' or 'qrurl'
   */
  async function renderBarcodeQR(content, container, gridKey) {
    if (!container) return;
    container.innerHTML = '';

    if (typeof BarcodeLib === 'undefined') {
      container.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">BarcodeLib not loaded</div>';
      return;
    }

    // Ensure QR generator is loaded
    try {
      await BarcodeLib.ensureQRGenLoaded();
    } catch (e) {
      container.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">QR lib loading...</div>';
      return;
    }

    const canvas = BarcodeLib.generateQRCanvas(content, { size: 160, eccLevel: 'L' });
    canvas.className = 'barcode-canvas';
    canvas.style.cssText = 'display:block;border-radius:4px;';
    container.appendChild(canvas);
  }

  /**
   * Render a Data Matrix barcode into a container element
   * @param {string} hex - 16 hex characters
   * @param {HTMLElement} container
   */
  async function renderBarcodeDataMatrix(hex, container) {
    if (!container) return;
    container.innerHTML = '';

    if (typeof BarcodeLib === 'undefined') {
      container.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">BarcodeLib not loaded</div>';
      return;
    }

    // Try to load bwip-js for ISO-compliant DM (commercial scanner readable)
    try { await BarcodeLib.ensureBwipLoaded(); } catch(e) { /* native fallback */ }

    const canvas = BarcodeLib.generateDataMatrixCanvas(hex, { size: 160 });
    canvas.className = 'barcode-canvas';
    canvas.style.cssText = 'display:block;border-radius:4px;';
    container.appendChild(canvas);
  }

  /**
   * Render a QR Binary barcode — packs hex as raw bytes for smaller QR codes.
   * 12 hex chars = 6 raw bytes (fits QR V1-L which holds 17 bytes).
   * Compare: QR Hex sends "BFDAEC83DA32" as 12 ASCII chars = 12 bytes.
   * @param {string} hex - Hex string (variable length)
   * @param {HTMLElement} container
   */
  async function renderBarcodeQRBinary(hex, container) {
    if (!container) return;
    container.innerHTML = '';

    if (typeof BarcodeLib === 'undefined') {
      container.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">BarcodeLib not loaded</div>';
      return;
    }

    try {
      await BarcodeLib.ensureQRGenLoaded();
    } catch (e) {
      container.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">QR lib loading...</div>';
      return;
    }

    // Convert hex string to raw binary string (each pair of hex chars → one byte)
    const canvas = BarcodeLib.generateQRBinaryCanvas(hex, { size: 160, eccLevel: 'L' });
    canvas.className = 'barcode-canvas';
    canvas.style.cssText = 'display:block;border-radius:4px;';
    container.appendChild(canvas);
  }

  /**
   * Shared handler for barcode scan results
   * Extracts hex, validates length, decodes coordinate, sets map position
   */
  function decodeBarcodeResult(rawText, gridKey) {
    // ── Cold-scan codec/obfuscation overrides ──
    // A scanned symbol can self-declare its codec and obfuscation, overriding the
    // scanning card's context:
    //   • Data Matrix: a leading G/O/H/P mode signifier (readMatrixSignifier).
    //   • QR-URL: the URL param name (?h=/?oh=/?hphex=/… via parseGeosonifyURL).
    // Either may temporarily flip the module obfuscation state so the correct
    // de-obfuscation runs; we ALWAYS restore it in the finally so a cold scan never
    // permanently changes the user's mode. No marker ⇒ legacy behaviour (card
    // context + current obfuscation); a bare hex still reads as standard.
    const _obfStateSaved = obfuscated;
    let marked = false;
    if ((gridKey === 'datamatrix' || gridKey === 'hpmatrix') && typeof rawText === 'string') {
      const sigInfo = readMatrixSignifier(rawText);
      if (sigInfo) {
        gridKey = sigInfo.gridKey;
        rawText = sigInfo.code;
        obfuscated = sigInfo.obf;
        marked = true;
      }
    }
    try {
      return _decodeBarcodeResultInner(rawText, gridKey, marked);
    } finally {
      obfuscated = _obfStateSaved;
    }
  }

  function _decodeBarcodeResultInner(rawText, gridKey, marked) {
    let hex = rawText;

    // For QR-URL, extract hex from URL
    if (gridKey === 'qrurl') {
      if (typeof BarcodeLib !== 'undefined') {
        const parsed = BarcodeLib.parseGeosonifyURL(rawText);
        if (!parsed) { showToast('Not a Geosonify URL'); return; }
        // The URL param names the codec (?h= standard, ?hphex= HEALPix, etc).
        // Switch to that codec and adopt its obfuscation so the right decoder runs
        // (the outer finally restores the user's mode). A HEALPix URL routes to the
        // hpmatrix branch below; standard continues to the byte model.
        if (parsed.gridKey) gridKey = parsed.gridKey;
        if (typeof parsed.obfuscated === 'boolean') obfuscated = parsed.obfuscated;
        hex = parsed.hex;
        rawText = parsed.hex;
      } else {
        showToast('BarcodeLib not loaded'); return;
      }
    }

    // For QR Binary, the scanned result is raw bytes — convert back to hex
    if (gridKey === 'qrbin') {
      if (typeof BarcodeLib !== 'undefined' && BarcodeLib.rawBytesToHex) {
        hex = BarcodeLib.rawBytesToHex(rawText);
      } else {
        // Fallback: try to interpret as already-hex
        hex = rawText;
      }
    }

    const gridDefEarly = CARD_GRIDS[gridKey];

    // ── HEALPix Matrix (hpmatrix) ─────────────────────────────
    // The scanned symbol carries a plain hphex string (face nibble 0–B + hex
    // levels). It is NOT the byte model below: hphex codes are legitimately
    // odd-length (odd orders), and order ≠ length/2 — it's recovered by
    // HealpixGrids.inferOrder. So we skip the even-nibble drop and the ÷2
    // mapping entirely and decode the raw code at its own precision, with the
    // active passphrase + obfuscation (decodeCardCoordinate handles those via
    // the card's `healpix` flag). A scanned symbol is treated as HEALPix purely
    // because THIS card's scanner produced it; the symbol itself is unmarked.
    if (gridDefEarly && gridDefEarly.healpix && typeof HealpixGrids !== 'undefined') {
      // hphex alphabet is 0-9 A-B (case-free). Preserve an optional "@k" order
      // suffix: even-order codes are self-describing and carry none, but ODD
      // orders are length-ambiguous and carry "@k" so an EXACT cell at any order
      // round-trips. Keep [0-9A-F] plus a trailing "@<digits>"; strip the rest
      // (scanner noise / quiet-zone artefacts).
      const raw = String(rawText).toUpperCase();
      const m = raw.match(/^[^0-9A-F]*([0-9A-F]+(?:@\d{1,3})?)/);
      let code = m ? m[1] : raw.replace(/[^0-9A-F@]/g, '');
      if (!code) { showToast('No HEALPix code found in symbol'); return; }
      let order;
      try { order = HealpixGrids.inferOrder(gridDefEarly.healpix, code); }
      catch (e) { order = null; }
      if (!order || order < 1) { showToast('Code too short to decode'); return; }
      const maxK = gridDefEarly.maxIterations || 73;
      if (order > maxK) order = maxK;
      const result = decodeCardCoordinate(gridKey, code, order);
      if (result) {
        setCoordinate(result[0], result[1]);
        const map = callbacks.getMap ? callbacks.getMap() : null;
        if (map) map.setView(result, 16, { animate: true });
        const prec = getPrecisionText(gridKey, order);
        showToast(prec ? `✓ Decoded — ${prec}` : '✓ Decoded', 'success');
        // banner shows the clean code without the @k machinery
        showDecodeBanner(gridKey, code.replace(/@\d+$/, ''), result[0], result[1]);
      } else {
        showToast('Invalid code (wrong passphrase?)');
      }
      return;
    }

    // Normalize
    hex = hex.toUpperCase().replace(/[^0-9A-F]/g, '');
    // Drop a dangling nibble — each cell is exactly 2 hex chars
    if (hex.length % 2 !== 0) hex = hex.slice(0, -1);

    const gridDef = CARD_GRIDS[gridKey];

    // The scanned code is self-describing: its length IS its precision.
    // Decode at the code's own precision rather than forcing the card's
    // current iteration setting. The card setting governs what the user
    // GENERATES; a one-off scan shouldn't override it (and isn't changed here).
    // A Data Matrix with a mode letter is one of ours, however short: the ground
    // grids' top levels are one or two bytes.
    const minIter = marked ? 1 : (gridDef.minIterations || 3);
    const maxIter = gridDef.dynamicIterations
      ? getQRUrlIterations()
      : (gridDef.maxIterations || 12);

    let scannedIterations = hex.length / 2;

    if (scannedIterations < minIter) {
      showToast(`Code too short to decode (${hex.length} hex chars)`);
      return;
    }
    // Clamp to the grid's supported precision (beyond this the coordinate
    // math loses meaning); the reported precision reflects the clamped value.
    if (scannedIterations > maxIter) {
      scannedIterations = maxIter;
      hex = hex.slice(0, maxIter * 2);
    }

    // Decode using existing pipeline (handles passphrase + obfuscation)
    const result = decodeCardCoordinate(gridKey, hex, scannedIterations);
    if (result) {
      setCoordinate(result[0], result[1]);
      const map = callbacks.getMap ? callbacks.getMap() : null;
      if (map) map.setView(result, 16, { animate: true });
      // Name the resolved precision in human units — the whole point of the
      // scan is "where does this point", so say how precisely we landed.
      const prec = getPrecisionText(gridKey, scannedIterations);
      showToast(prec ? `✓ Decoded — ${prec}` : '✓ Decoded', 'success');
      showDecodeBanner(gridKey, hex, result[0], result[1]);
    } else {
      showToast('Invalid code (wrong passphrase?)');
    }
  }

  /**
   * Show barcode scan modal (camera or photo upload)
   * @param {string} mode - 'camera' or 'upload'
   * @param {string} gridKey - 'qrhex', 'qrurl', or 'datamatrix'
   */
  function showBarcodeScanModal(mode, gridKey) {
    console.log('[CardRenderer] showBarcodeScanModal called:', mode, gridKey);
    const isDataMatrix = (gridKey === 'datamatrix' || gridKey === 'hpmatrix');
    const cardName = CARD_GRIDS[gridKey]?.name || gridKey;
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;';

    if (mode === 'camera') {
      modal.innerHTML = `
        <div style="color:white;text-align:center;margin-bottom:16px;">Point camera at ${cardName}</div>
        <video id="bcScanVideo" autoplay playsinline style="max-width:90vw;max-height:60vh;border-radius:12px;"></video>
        <canvas id="bcScanCanvas" style="display:none;"></canvas>
        <div id="bcScanStatus" style="color:#aaa;margin-top:12px;font-size:14px;">Initializing camera...</div>
        <button id="bcCloseScanBtn" style="margin-top:20px;padding:12px 24px;border-radius:10px;border:none;background:#333;color:white;font-size:16px;">Cancel</button>
      `;
      document.body.appendChild(modal);

      const video = modal.querySelector('#bcScanVideo');
      const canvas = modal.querySelector('#bcScanCanvas');
      const status = modal.querySelector('#bcScanStatus');
      let stream = null;
      let scanning = true;

      // Load decoder libs
      const loadPromise = (typeof BarcodeLib !== 'undefined')
        ? (isDataMatrix 
            ? BarcodeLib.ensureZxingLoaded()
            : BarcodeLib.ensureJsQRLoaded())
        : Promise.reject('No BarcodeLib');

      Promise.all([
        loadPromise,
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      ]).then(([_, s]) => {
        stream = s;
        video.srcObject = stream;
        if (isDataMatrix && typeof ZXingBrowser === 'undefined') {
          status.textContent = 'DM decoder failed to load — check connection';
          status.style.color = '#f44';
        } else {
          status.textContent = isDataMatrix
            ? 'Point at Data Matrix — will lock on when decoded'
            : 'Scanning...';
        }
        scanLoop();
      }).catch(err => {
        console.error('[CardRenderer] Scan modal error:', err);
        status.textContent = isDataMatrix
          ? 'DM decoder library failed to load'
          : 'Error: ' + (err.message || err);
        status.style.color = '#f44';
      });

      var scanBusy = false; // prevent async scan stacking
      
      async function scanLoop() {
        if (!scanning) return;
        if (video.videoWidth === 0) {
          requestAnimationFrame(scanLoop);
          return;
        }
        
        // Don't start a new decode if the previous async one is still running
        if (scanBusy) {
          requestAnimationFrame(scanLoop);
          return;
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        let decoded = null;
        if (typeof BarcodeLib !== 'undefined') {
          if (isDataMatrix) {
            // Use STRICT zxing-js decoder for DM camera scanning
            // Only returns a result when zxing genuinely finds a valid DM with correct ECC
            scanBusy = true;
            try {
              const dmResult = await BarcodeLib.decodeDataMatrixStrict(imageData);
              if (dmResult && dmResult.hex) {
                decoded = dmResult.hex;
              }
            } catch (e) {
              // decode error — keep scanning
            }
            scanBusy = false;
          }
          // Try QR decode (jsQR, synchronous — for qrhex/qrurl)
          if (!decoded && !isDataMatrix) {
            const qrResult = BarcodeLib.decodeQRFromImageData(imageData);
            if (qrResult) decoded = qrResult.text;
          }
        }

        if (decoded) {
          scanning = false;
          if (stream) stream.getTracks().forEach(t => t.stop());
          modal.remove();
          decodeBarcodeResult(decoded, gridKey);
          return;
        }

        if (scanning) requestAnimationFrame(scanLoop);
      }

      modal.querySelector('#bcCloseScanBtn').onclick = () => {
        scanning = false;
        if (stream) stream.getTracks().forEach(t => t.stop());
        modal.remove();
      };

    } else {
      // Photo upload mode
      modal.innerHTML = `
        <div style="color:white;text-align:center;margin-bottom:16px;">Select ${cardName} image</div>
        <input type="file" id="bcFileInput" accept="image/*" style="display:none;">
        <button id="bcSelectFileBtn" style="padding:16px 32px;border-radius:10px;border:none;background:#007AFF;color:white;font-size:16px;cursor:pointer;">Choose Image</button>
        <canvas id="bcUploadCanvas" style="display:none;"></canvas>
        <div id="bcUploadStatus" style="color:#aaa;margin-top:12px;font-size:14px;"></div>
        <button id="bcCloseUploadBtn" style="margin-top:20px;padding:12px 24px;border-radius:10px;border:none;background:#333;color:white;font-size:16px;">Cancel</button>
      `;
      document.body.appendChild(modal);

      const fileInput = modal.querySelector('#bcFileInput');
      const canvas = modal.querySelector('#bcUploadCanvas');
      const status = modal.querySelector('#bcUploadStatus');

      modal.querySelector('#bcSelectFileBtn').onclick = () => fileInput.click();
      modal.querySelector('#bcCloseUploadBtn').onclick = () => modal.remove();

      fileInput.onchange = async () => {
        const file = fileInput.files[0];
        if (!file) return;

        status.textContent = 'Loading decoder...';

        try {
          if (typeof BarcodeLib !== 'undefined') {
            if (isDataMatrix) {
              await BarcodeLib.ensureZxingLoaded();
            } else {
              await BarcodeLib.ensureJsQRLoaded();
            }
          }
        } catch (e) {
          status.textContent = 'Failed to load decoder';
          return;
        }

        status.textContent = 'Processing...';
        const img = new Image();
        img.onload = async () => {
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

          let decoded = null;
          if (typeof BarcodeLib !== 'undefined') {
            if (isDataMatrix) {
              // Async zxing-js decode for DM
              const dmResult = await BarcodeLib.decodeDataMatrixFromImageData(imageData);
              if (dmResult && dmResult.hex) decoded = dmResult.hex;
            }
            if (!decoded) {
              // Try async multi-format decode (QR + DM)
              const anyResult = await BarcodeLib.decodeBarcodesFromImageData(imageData);
              if (anyResult && anyResult.text) decoded = anyResult.text;
            }
            if (!decoded) {
              // Synchronous jsQR fallback
              const qrResult = BarcodeLib.decodeQRFromImageData(imageData);
              if (qrResult) decoded = qrResult.text;
            }
          }

          if (decoded) {
            modal.remove();
            decodeBarcodeResult(decoded, gridKey);
          } else {
            status.textContent = isDataMatrix
              ? 'Could not decode Data Matrix'
              : 'Could not decode image';
          }
        };
        img.src = URL.createObjectURL(file);
      };
    }
  }
  
  // Which scale (if any) a card is voiced in. Scale cards carry scaleId from
  // GeoScales.cardDefs(); the frozen 'music' card returns null and takes the
  // v1 character-walk path unchanged.
  // The music-family card that currently owns the piano roll. Falls back to
  // the original music card. Hardcoding [data-grid-key="music"] here is why a
  // scale card's roll jumped back to the music card after a rebuild.
  function findRollHostCard(scope) {
    const root = scope || document;
    const owner = (typeof AudioUI !== 'undefined' && AudioUI.getAudioSourceCard)
      ? AudioUI.getAudioSourceCard() : null;
    return (owner && root.querySelector('[data-grid-key="' + owner + '"]'))
        || root.querySelector('[data-grid-key="music"]');
  }

  function scaleIdFor(gridKey) {
    const def = CARD_GRIDS[gridKey];
    return (def && def.scaleId) || null;
  }

  // Raw token column, for scales the Western staff cannot honestly express.
  // No pitch is claimed and no notation is imitated — this is the code the
  // card already encodes, stacked by octave. Reads bottom-to-top like the
  // staff and the piano roll: LOWEST octave at the BOTTOM.
  function renderTokenColumn(code, whiteBox, gridKey) {
    const tokens = String(code || '').replace(/,\s*$/, '').split(',')
      .map(t => t.trim()).filter(Boolean);
    if (!tokens.length) {
      whiteBox.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">No notes</div>';
      return;
    }
    const col = document.createElement('div');
    col.style.cssText = 'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;' +
      'font-size:13px;line-height:1.6;color:#111;text-align:center;padding:10px 16px;' +
      'letter-spacing:0.06em;white-space:pre;';
    tokens.slice().reverse().forEach(t => {
      const row = document.createElement('div');
      row.textContent = t;
      col.appendChild(row);
    });
    whiteBox.appendChild(col);
  }

  // True when this card should use the column rather than a staff.
  function usesTokenColumn(gridKey) {
    const sid = scaleIdFor(gridKey);
    return !!sid && typeof GeoScales !== 'undefined'
        && typeof GeoScales.usesTokenColumn === 'function'
        && GeoScales.usesTokenColumn(sid);
  }

  function renderMusicNotation(code, container, gridKey) {
    if (!container) return;
    container.innerHTML = '';
    const whiteBox = document.createElement('div');
    whiteBox.style.cssText = 'background:white;border-radius:6px;padding:4px;width:fit-content;margin:0 auto;';
    container.appendChild(whiteBox);

    if (usesTokenColumn(gridKey)) {
      renderTokenColumn(code, whiteBox, gridKey);
      return;
    }

    if (typeof VexFlowLib !== 'undefined' && VexFlowLib.renderToElement) {
      const notes = VexFlowLib.parseMusicalCode(code, 0, scaleIdFor(gridKey));
      if (notes.length === 0) {
        whiteBox.innerHTML = '<div style="color:#888;font-size:11px;padding:20px;">No notes</div>';
        return;
      }
      VexFlowLib.renderToElement(whiteBox, notes, { width: 140, height: 280, scale: 0.45 });
    }
  }

  // ============== CARD REORDERING ==============
  
  function reorderCards(fromKey, toKey) {
    if (fromKey === toKey) return;
    const fromIdx = cardState.order.indexOf(fromKey);
    const toIdx = cardState.order.indexOf(toKey);
    if (fromIdx < 0 || toIdx < 0) return;
    cardState.order.splice(fromIdx, 1);
    cardState.order.splice(toIdx, 0, fromKey);
    saveCardState();
    renderCards();
  }

  // ============== MAIN RENDER FUNCTION ==============
  
  // ============== LIGHTWEIGHT CODE-ONLY UPDATE ==============
  // Updates just the code text/canvas on existing cards without rebuilding DOM.
  // Keeps all event handlers, hover states, and button states intact.
  // Used during GPX playback and high-frequency coordinate changes.
  
  function updateCardCodes() {
    const container = document.getElementById('cardsContainer');
    if (!container || !currentCardCoord) return;
    
    const cards = container.querySelectorAll('[data-grid-key]');
    if (cards.length === 0) return;

    // The suggested card's title, staff and stepper range all belong to the
    // winning scale, so a change of winner needs the full rebuild, not a
    // code-only patch. Resolve before any card reads the winner's iterations.
    if (container.querySelector('[data-grid-key="' + SUGGESTED_KEY + '"]')) {
      const before = _suggest.key;
      if (suggestedTargetKey() !== before) { renderCards(); return; }
    }

    cards.forEach(card => {
      const gridKey = card.dataset.gridKey;
      if (!gridKey) return;
      const gridDef = CARD_GRIDS[gridKey];
      if (!gridDef || (!gridDef.grid && !gridDef.gis && !gridDef.healpix && !gridDef.hpwords && !presentationOf(gridDef))) return;
      // Redacted GIS card under privacy mode: leave the blurred block alone.
      // HEALPix now transforms properly under both passphrase and obfuscation,
      // so it always re-renders (never skipped for privacy).
      if (gisRedacted(gridDef)) return;
      
      const isBarcodeCard = (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
      const isFixed = gridDef.fixedIterations !== undefined;
      const iterations = isBarcodeCard ? getBarcodeIterations(gridKey)
        : (gridDef.fixedIterations !== undefined ? gridDef.fixedIterations : (cardState.iterations[gridKey] || gridDef.defaultIterations));
      const code = withHealpixOrderMark(gridKey, encodeCardCoordinate(gridKey, currentCardCoord.lat, currentCardCoord.lon, iterations));
      if (!code) return;
      
      const isActive = cardState.active === gridKey;
      card.classList.toggle('active-card', isActive);
      
      const supportsChecksum = !!gridDef.prefixLength;
      const checksumOn = supportsChecksum;
      let checksumValue = null;
      if (checksumOn) {
        const delimiter = gridDef.delimiter;
        checksumValue = computeChecksumNumeric(code, gridKey);
      }
      const isWordBased = gridDef.prefixLength || gridKey === 'nato';
      const isBarcodeDisplay = (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
      
      // Update code display
      if (gridDef.display === 'music') {
        const el = card.querySelector('.music-raw');
        const newText = code.replace(/,\s*$/, '');
        if (el && el.textContent !== newText) {
          el.textContent = newText;
          // Only re-render VexFlow notation if piano roll isn't active
          // (piano roll updates itself via AudioService event bus)
          if (typeof PianoRoll === 'undefined' || !PianoRoll.isVisible) {
            renderMusicNotation(code, card.querySelector('.music-notation'), gridKey);
          }
        }
      } else if (gridDef.display === 'chroma') {
        const hexEl = card.querySelector('.chroma-hex');
        const chromaStr = (typeof RGB111Lib !== 'undefined' && RGB111Lib.hexToColorString)
          ? RGB111Lib.hexToColorString(code, 'ink', true) : code;
        if (hexEl && hexEl.dataset.code !== code) {
          hexEl.dataset.code = code;
          hexEl.innerHTML = checksumValue
            ? `${chromaStr}<span style="font-size:0.85em;opacity:0.5">.${checksumValue}</span>`
            : chromaStr;
          const ctrEl = card.querySelector('.chroma-container');
          if (ctrEl) {
            ctrEl.dataset.code = code;
            renderChromaCoord(code, ctrEl, chromaVariantFor(gridKey));
          }
        }
      } else if (isBarcodeDisplay) {
        const hexEl = card.querySelector('.barcode-hex');
        if (hexEl && hexEl.textContent !== code) {
          hexEl.textContent = code;
          const ctrEl = card.querySelector('.barcode-container');
          if (ctrEl) {
            ctrEl.dataset.code = code;
            if (gridDef.display === 'qrhex') {
              renderBarcodeQR(code, ctrEl, 'qrhex');
            } else if (gridDef.display === 'qrbin') {
              renderBarcodeQRBinary(code, ctrEl);
            } else if (gridDef.display === 'qrurl') {
              const qrUrlContent = (typeof BarcodeLib !== 'undefined')
                ? BarcodeLib.buildGeosonifyURL(code, null, obfuscated)
                : code;
              renderBarcodeQR(qrUrlContent, ctrEl, 'qrurl');
            } else if (gridDef.display === 'datamatrix') {
              renderBarcodeDataMatrix(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, code)), ctrEl);
            }
          }
        }
      } else if (gridDef.display === 'chessboard') {
        const disp = card.querySelector('.chess-display');
        if (disp && disp.dataset.code !== code) {
          const fmt = disp.dataset.fmt || gridDef.chessFormat || 'standard';
          disp.dataset.code = code;
          const linkEl = card.querySelector('.chess-fen-link');
          const ctrEl = card.querySelector('.chess-board-container');
          try {
            const fen = ChessboardLib.toFEN(code, fmt);
            if (linkEl) linkEl.setAttribute('href', 'https://lichess.org/editor/' + fen);
            if (ctrEl) ChessboardLib.renderBoard(code, ctrEl, { format: fmt, letters: chessUseLetters });
            disp.classList.remove('chess-toobig');
          } catch (e) {
            if (ctrEl) ctrEl.innerHTML = '';
            if (linkEl) linkEl.removeAttribute('href');
          }
        }
      } else {
        const el = card.querySelector('.code-display');
        if (el) {
          const newHTML = gridDef.hpwords
            ? hpWordsDisplayHTML(code)
            : isWordBased 
            ? `<span>${formatCodeForDisplay(code, gridKey, checksumValue)}</span>`
            : (checksumValue 
                ? `${groupedCodeHTML(gridDef, code)}<span style="font-size:0.85em;opacity:0.5">.${checksumValue}</span>` 
                : groupedCodeHTML(gridDef, code));
          el.innerHTML = newHTML;
        }
      }
      
      // Update precision text
      const precEl = card.querySelector('.precision-display');
      if (precEl) precEl.textContent = getPrecisionText(gridKey, iterations);
      if (gridDef.hpwords && typeof HPWordsEntry !== 'undefined') HPWordsEntry.onCoordUpdate(gridKey);
      
      // Dispatch fullscreen update
      if (document.getElementById('fs-overlay')) {
        window.dispatchEvent(new CustomEvent('geosonify:coordUpdate', {
          detail: { gridKey, code }
        }));
      }
    });
  }

  /*
    Show the HEALPix lattice on the map while a HEALPix card is starred.

    "HEALPix card" is read from the definitions, through presentations: hphex,
    hpquad, hp64, the HEALPix words cards, and the presentations of hphex (the
    HEALPix Chessboard, Data Matrix and ChromaCoord). The lattice keeps its own
    reasons (GeosonifyHealpixLattice.setReason), so this never turns off the
    lattice Sky mode asked for, and Sky mode never turns off this one.
    Display only: nothing here touches a code.
  */
  function isHealpixFamily(key) {
    let def = CARD_GRIDS[key], guard = 0;
    while (def && guard++ < 4) {
      if (def.healpix || def.hpwords) return true;
      const sib = presentationOf(def);
      if (!sib || !CARD_GRIDS[sib]) return false;
      def = CARD_GRIDS[sib];
    }
    return false;
  }
  function syncHealpixLattice() {
    try {
      if (typeof GeosonifyHealpixLattice === 'undefined' || !GeosonifyHealpixLattice.setReason) return;
      GeosonifyHealpixLattice.setReason('starred', !!(cardState.active && isHealpixFamily(cardState.active)));
    } catch (e) { /* a decoration must never cost the cards */ }
  }

  function renderCards() {
    const container = document.getElementById('cardsContainer');
    syncHealpixLattice();
    if (!container || !currentCardCoord) return;

    // Settle the suggested card's winner first: its iterations, name and
    // stepper range are read from the winner before its code is encoded.
    if (cardState.visible.includes(SUGGESTED_KEY)) suggestedTargetKey();
    const visibleCards = cardState.order.filter(k => 
      cardState.visible.includes(k) && CARD_GRIDS[k] && (CARD_GRIDS[k].grid || CARD_GRIDS[k].gis || CARD_GRIDS[k].healpix || CARD_GRIDS[k].hpwords || CARD_GRIDS[k].sky || presentationOf(CARD_GRIDS[k]))
    );
    
    container.innerHTML = '';
    
    visibleCards.forEach((gridKey, cardIndex) => {
      const gridDef = CARD_GRIDS[gridKey];
      const isBarcodeCard = (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
      const isFixed = gridDef.fixedIterations !== undefined;
      const iterations = isBarcodeCard ? getBarcodeIterations(gridKey)
        : (gridDef.fixedIterations !== undefined ? gridDef.fixedIterations : (cardState.iterations[gridKey] || gridDef.defaultIterations));
      let code = withHealpixOrderMark(gridKey, encodeCardCoordinate(gridKey, currentCardCoord.lat, currentCardCoord.lon, iterations));
      // GIS reference cards are real, interoperable standards (Plus Code, MGRS, …)
      // that can't be privacy-transformed → redact under any privacy mode.
      // HEALPix transforms properly (permute + obfuscate) so it is NEVER redacted.
      const gisRedact = gisRedacted(gridDef);
      if (gisRedact) {
        code = '████████';
      }
      const isActive = cardState.active === gridKey;
      const isChroma = gridDef.display === 'chroma';
      const supportsChecksum = !!gridDef.prefixLength;  // BIP39 grids have prefixLength
      const checksumOn = supportsChecksum;
      
      // Build display code with grey numeric checksum if enabled
      let checksumValue = null;
      if (checksumOn && code) {
        // Strip delimiter for checksum calculation
        const delimiter = gridDef.delimiter;
        checksumValue = computeChecksumNumeric(code, gridKey);
      }
      
      const card = document.createElement('div');
      card.className = `format-card ${isActive ? 'active-card' : ''}`;
      
      const lockIcon = passphrase ? `<span class="card-title-icon">${ICONS.key}</span>` : '';
      const obfIcon = obfuscated ? `<span class="card-title-icon">${ICONS.shuffle}</span>` : '';
      const precision = getPrecisionText(gridKey, iterations);
      
      // Format display with grey checksum (smaller font)
      const codeWithChecksum = checksumValue 
        ? `${groupedCodeHTML(gridDef, code)}<span style="font-size:0.85em;opacity:0.5">.${checksumValue}</span>`
        : groupedCodeHTML(gridDef, code);
      const plainCodeWithChecksum = checksumValue ? `${code}.${checksumValue}` : code;
      
      // For word-based grids, use formatted HTML with line breaks
      const isWordBased = gridDef.prefixLength || gridKey === 'nato';
      const formattedCode = gridDef.hpwords
        ? hpWordsDisplayHTML(code)
        : isWordBased 
        ? formatCodeForDisplay(code, gridKey, checksumValue)
        : codeWithChecksum;
      
      let bodyContent = '';
      const isBarcode = (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
      if (gridDef.display === 'emoji') {
        bodyContent = `<div class="code-display emoji" data-editable="true" title="Click to edit">${codeWithChecksum}</div>`;
      } else if (isChroma) {
        // Show the colour-string spelling (slash form) rather than raw hex —
        // it's the natural way to read the colours in and out. Hex still lives
        // in data-code / URLs. Fall back to hex if the lib isn't present.
        const chromaStr = (typeof RGB111Lib !== 'undefined' && RGB111Lib.hexToColorString)
          ? RGB111Lib.hexToColorString(code, 'ink', true) : code;
        const chromaText = checksumValue
          ? `${chromaStr}<span style="font-size:0.85em;opacity:0.5">.${checksumValue}</span>`
          : chromaStr;
        bodyContent = `<div class="chroma-display"><div class="chroma-container" data-code="${code}"></div><div class="chroma-hex" data-editable="true" title="Click to edit">${chromaText}</div></div>`;
      } else if (isBarcode) {
        bodyContent = `<div class="barcode-display"><div class="barcode-container" data-code="${code}" data-grid="${gridKey}"></div><div class="barcode-hex" data-editable="true" title="Click to edit">${code}</div></div>`;
      } else if (gridDef.display === 'music') {
        bodyContent = `<div class="music-display"><div class="music-notation"></div><div class="music-pianoroll" style="display:none;"></div><div class="music-raw" data-editable="true" title="Click to edit">${code.replace(/,\s*$/, '')}</div></div>`;
      } else if (gridDef.display === 'skyneighbours') {
        /*
          Its own body because this card is a list plus a picture, not a code.
          The container is filled after append by renderSkyNeighbours(), which
          needs the coordinate rather than the encoded string -- and which also
          fires the deep-catalogue lookup, so the text has to be replaceable
          after the fact.
        */
        bodyContent = '<div class="skyneighbours-display">' +
          '<div class="skyneighbours-thumb"></div>' +
          '<div class="skyneighbours-list">' + (code || '') + '</div>' +
          '</div>';
      } else if (isWordBased) {
        // Wrap in span so flex treats code+checksum as single item, not separate columns
        bodyContent = `<div class="code-display" data-editable="true" title="Click to edit"><span>${formattedCode}</span></div>`;
      } else if (gridDef.display === 'chessboard') {
        // Chess board view of the hex `code`, plus FEN (as a lichess link) + an inline ASCII
        // board, both copyable and decodable. data-code carries the hex; board/FEN/ASCII are
        // (re)rendered in updateCardCodes. The ASCII <pre> is collapsed by default and toggled
        // inline (NOT below the card edge).
        const fmt = gridDef.chessFormat || 'standard';
        let fen = '', ascii = '', tooBig = false;
        try { fen = ChessboardLib.toFEN(code, fmt); ascii = ChessboardLib.toASCII(code, fmt); }
        catch (e) { tooBig = true; }
        if (tooBig) {
          bodyContent = `<div class="chess-display chess-toobig" data-code="${code}" data-grid="${gridKey}">` +
            `<div class="chess-error">Code too precise for a chess board (max ${ChessboardLib.maxHexDigits(fmt)} hex digits). Reduce precision.</div></div>`;
        } else {
          const lichess = 'https://lichess.org/editor/' + fen;
          bodyContent = `<div class="chess-display" data-code="${code}" data-grid="${gridKey}" data-fmt="${fmt}">` +
            `<div class="chess-board-container"></div>` +
            `<div class="chess-textforms">` +
              `<div class="chess-row">` +
                `<a class="chess-label chess-fen-link" href="${lichess}" target="_blank" rel="noopener" title="Open in lichess board editor">FEN ↗</a>` +
                `<button class="card-btn chess-copy-fen" title="Copy FEN">${ICONS.copy}</button>` +
                `<button class="card-btn chess-edit-fen" title="Edit / paste a FEN to decode">✎</button>` +
                `<span class="chess-label chess-ascii-label" title="ASCII board">ASCII</span>` +
                `<button class="card-btn chess-copy-ascii" title="Copy ASCII board">${ICONS.copy}</button>` +
                `<button class="card-btn chess-edit-ascii" title="Edit / paste an ASCII board to decode">✎</button>` +
              `</div>` +
            `</div></div>`;
        }
      } else if (gisRedact) {
        // Redacted GIS card: show blurred block, not editable, not copyable
        bodyContent = `<div class="code-display gis-redacted" title="Hidden while privacy mode is active" style="filter:blur(4px);user-select:none;opacity:0.55;letter-spacing:2px;cursor:not-allowed;">████████</div>`;
      } else {
        bodyContent = `<div class="code-display" data-editable="true" title="Click to edit">${formattedCode}</div>`;
      }
      
      const chromaActions = isChroma ? `
        <button class="card-btn camera-btn" title="Scan with camera">${ICONS.camera}</button>
        <button class="card-btn photo-btn" title="Decode from image">${ICONS.image}</button>
      ` : '';
      
      const barcodeActions = isBarcode ? `
        <button class="card-btn bc-camera-btn" title="Scan with camera">${ICONS.camera}</button>
        <button class="card-btn bc-photo-btn" title="Decode from image">${ICONS.image}</button>
      ` : '';
      
      const chessActions = '';

      const groupsShown = codeGroupsOn();
      const groupBtn = groupable(gridDef, code) ? `
        <button class="card-btn group-btn ${groupsShown ? 'group-active' : ''}" aria-pressed="${groupsShown}" title="${groupsShown ? 'Hide the hyphens' : 'Show the hyphens'}">a-b</button>
      ` : '';

      const checksumBtn = supportsChecksum ? `
        <button class="card-btn checksum-btn ${checksumOn ? 'checksum-active' : ''}" title="Toggle checksum word">✓</button>
      ` : '';
      
      const linkIcon = gridDef.link ? `<a href="${gridDef.link}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;text-decoration:none;opacity:0.6;margin-left:4px;color:currentColor;" title="About ${gridDef.name}">${ICONS.link}</a>` : '';
      
      card.innerHTML = `
        <div class="card-header-row">
          <div class="card-nav-btns">
            <button class="card-nav-btn move-up-btn" title="Move up">^</button>
            <button class="card-nav-btn move-down-btn" title="Move down">⌄</button>
          </div>
          <div class="card-title">${lockIcon}${obfIcon}${gridDef.name}${linkIcon}</div>
          <div class="card-actions">
            ${(gridDef.readOnly || gridDef.noStar) ? '' : `<button class="card-btn active-btn ${isActive ? 'active-indicator' : ''}" title="Set active">★</button>`}
            ${groupBtn}
            ${chromaActions}
            ${barcodeActions}
            ${chessActions}
            ${checksumBtn}
            ${gridDef.readOnly ? '' : `<button class="card-btn share-btn" title="Share">${ICONS.share}</button>`}
            <button class="card-btn copy-btn" title="Copy">${ICONS.copy}</button>
            <button class="card-btn close-btn" title="Hide">×</button>
          </div>
        </div>
        <div class="card-body-inner">${bodyContent}</div>
        <div class="card-footer-row">
          <div class="precision-row">
            <span class="precision-display">${precision}</span>
            ${(isFixed || getPrecisionMode() !== 'custom') ? '' : `
              <div class="precision-controls">
                <button class="precision-btn minus-btn" ${iterations <= (gridDef.minIterations || 1) ? 'disabled' : ''}>−</button>
                <button class="precision-btn plus-btn" ${iterations >= (gridDef.dynamicIterations ? getQRUrlIterations() : gridDef.maxIterations) ? 'disabled' : ''}>+</button>
              </div>
            `}
          </div>
          <div class="footer-buttons">
            <button class="action-btn info-btn" title="Cell info">${ICONS.info}</button>
            ${gridDef.display === 'chessboard' ? `<button class="action-btn chess-letters-btn" title="Toggle Symbols / Letters">${chessUseLetters ? 'Aa' : '♟'}</button>` : ''}
            ${/*
                 3x3 shows the eight cells AROUND yours in the same vocabulary.
                 A formatter has no vocabulary and no neighbouring cells to show:
                 RA/Dec, IAU designation, MOC and NUNIQ are spellings of one
                 position, and Sky neighbours is a lookup of what is nearby --
                 for which the thumbnail already IS the neighbourhood view.
                 gridDef.sky covers all five.
              */''}
            ${(gridDef.gis || gridDef.healpix || gridDef.hpwords || gridDef.sky || gridDef.display === 'chessboard') ? '' : '<button class="action-btn grid3x3 grid3x3-btn">3×3</button>'}
            <button class="action-btn fullscreen-btn">Full</button>
          </div>
        </div>
      `;
      
      // Enable drag and drop
      card.draggable = true;
      card.dataset.gridKey = gridKey;
      
      card.ondragstart = (e) => {
        card.classList.add('dragging');
        e.dataTransfer.setData('text/plain', gridKey);
        e.dataTransfer.effectAllowed = 'move';
      };
      card.ondragend = () => card.classList.remove('dragging');
      card.ondragover = (e) => e.preventDefault();
      card.ondrop = (e) => {
        e.preventDefault();
        const fromKey = e.dataTransfer.getData('text/plain');
        reorderCards(fromKey, gridKey);
      };
      
      /*
        READ-ONLY CARDS HAVE NO STAR AND NO SHARE.

        Starring a card means "encode the position in THIS format for the map
        grid and the URL". Sky neighbours cannot: it is a lookup of what is
        nearby, not an encoding of where you are, so there is nothing for the
        star to select. The interoperability cards (RA/Dec, IAU designation,
        MOC, NUNIQ) can be encoded but have no URL parameter, so starring them
        fell through to raw mode and produced links that cannot be opened:

            ?r=22/164249523571720
            ?r=J113020.3-433126
            ?r=11h 30m 20.310s -43d 31m 26.96s

        Their job is to be COPIED OUT -- into SIMBAD, Aladin, a paper -- not to
        round-trip through Geosonify's own URL, which already carries the same
        cell as hphex. So the copy button stays and the other two go.

        Giving them real URL params (?moc=, ?nuniq=, ?radec=) is possible and
        additive, but the query grammar is a public contract and that is a
        deliberate decision, not a bug fix.
      */
      // Event handlers
      if (card.querySelector('.active-btn')) card.querySelector('.active-btn').onclick = () => {
        cardState.active = gridKey;
        cardState.activeChosen = true;   // the person's own choice: shapes keep it (D3)
        rawModeActive = false;
        updateRawModeUI();
        saveCardState();
        renderCards();
        // Switching the active card is a deliberate re-encode — release the
        // URL-suppress flag (set true on URL load) so the shareable URL updates
        // to the newly-selected format (e.g. switching to a HEALPix card with
        // delta on must let the ?hphexd=… URL be written).
        if (callbacks.onUserInteraction) callbacks.onUserInteraction();
        if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
        // Active card changed but the pin didn't move, so the map's grid box
        // won't refresh on its own — nudge it directly.
        if (typeof MapManager !== 'undefined' && MapManager.refreshHierarchicalGrid) {
          MapManager.refreshHierarchicalGrid();
        }
      };
      
      card.querySelector('.copy-btn').onclick = async () => {
        if (gisRedact) {
          showToast('Hidden while privacy mode is active', 'error');
          return;
        }
        /*
          This card's `code` is the '\u2026' placeholder, so it must never reach
          the writeText at the bottom of this handler. The list is the content.

          Text and not an image: the thumbnail is a cross-origin <img> from
          hips2fits, so drawing it to a canvas taints the canvas and toBlob
          throws. The URL is included in the text instead, which is better for
          logging anyway -- it is the picture, reproducible, rather than a copy
          of it.
        */
        if (gridDef?.display === 'skyneighbours') {
          if (passphrase || obfuscated) {
            showToast('Hidden while privacy mode is active', 'error');
            return;
          }
          const skyText = skyNeighboursCopyText();
          if (!skyText) { showToast('Still looking up the stars\u2026', 'error'); return; }
          await navigator.clipboard.writeText(skyText);
          showToast('Copied!');
          return;
        }
        if (gridDef?.display === 'chroma' && typeof RGB111Lib !== 'undefined') {
          const canvas = RGB111Lib.generateCanvas(code, { size: 400, borderWidth: 0.5, notchSize: 0.5, variant: chromaVariantFor(gridKey) });
          const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
          
          if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
            try {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
              showToast('Image copied!');
              return;
            } catch (e) {
              console.log('[CardRenderer] Clipboard write failed:', e);
            }
          }
          
          if (navigator.share && navigator.canShare) {
            const file = new File([blob], `chromacoord-${code}.png`, { type: 'image/png' });
            const shareData = { files: [file] };
            if (navigator.canShare(shareData)) {
              try {
                await navigator.share(shareData);
                return;
              } catch (e) {
                if (e.name !== 'AbortError') {
                  console.log('[CardRenderer] Share failed:', e);
                }
              }
            }
          }
          
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `chromacoord-${code}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showToast('Image downloaded');
          return;
        }
        // Barcode cards: copy barcode image (hi-res, matching ChromaCoord)
        if (isBarcode && typeof BarcodeLib !== 'undefined') {
          let bcCanvas;
          try {
            if (gridDef.display === 'datamatrix') {
              await BarcodeLib.ensureBwipLoaded();
              bcCanvas = BarcodeLib.generateDataMatrixCanvas(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, code)), { size: 1024 });
            } else {
              await BarcodeLib.ensureQRGenLoaded();
              let content = code;
              if (gridDef.display === 'qrurl') {
                content = BarcodeLib.buildGeosonifyURL(code, null, obfuscated);
              }
              bcCanvas = BarcodeLib.generateQRCanvas(content, { size: 1024, eccLevel: 'L' });
            }
          } catch (e) {
            console.log('[CardRenderer] Barcode canvas error:', e);
          }
          if (bcCanvas) {
            const blob = await new Promise(resolve => bcCanvas.toBlob(resolve, 'image/png'));
            
            if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
              try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                showToast('Image copied!');
                return;
              } catch (e) {
                console.log('[CardRenderer] Clipboard write failed:', e);
              }
            }
            
            if (navigator.share && navigator.canShare) {
              const file = new File([blob], `${gridKey}-${code.slice(0,8)}.png`, { type: 'image/png' });
              const shareData = { files: [file] };
              if (navigator.canShare(shareData)) {
                try {
                  await navigator.share(shareData);
                  return;
                } catch (e) {
                  if (e.name !== 'AbortError') {
                    console.log('[CardRenderer] Share failed:', e);
                  }
                }
              }
            }
            
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${gridKey}-${code.slice(0,8)}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('Image downloaded');
            return;
          }
        }
        navigator.clipboard.writeText(groupedCodeText(gridDef, plainCodeWithChecksum));
        showToast('Copied!');
      };
      
      if (card.querySelector('.share-btn')) card.querySelector('.share-btn').onclick = () => {
        if (gisRedact) {
          showToast('Hidden while privacy mode is active', 'error');
          return;
        }
        shareCard(gridKey, plainCodeWithChecksum);
      };
      
      // a-b: hyphens off/on on every grouped card (display and Copy only).
      const groupBtnEl = card.querySelector('.group-btn');
      if (groupBtnEl) {
        groupBtnEl.onclick = () => {
          setCodeGroupsOn(!codeGroupsOn());
          renderCards();
          if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
        };
      }

      // Checksum toggle button (BIP39 only)
      const checksumBtnEl = card.querySelector('.checksum-btn');
      if (checksumBtnEl) {
        checksumBtnEl.onclick = () => {
          cardState.checksumEnabled[gridKey] = !cardState.checksumEnabled[gridKey];
          saveCardState();
          renderCards();
          if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
        };
      }
      
      card.querySelector('.close-btn').onclick = () => {
        cardState.visible = cardState.visible.filter(k => k !== gridKey);
        saveCardState();
        renderCards();
      };
      
      card.querySelector('.fullscreen-btn').onclick = () => {
        if (gisRedact) {
          showToast('Hidden while privacy mode is active', 'error');
          return;
        }
        showCardFullscreen(gridKey, code);
      };
      const g3 = card.querySelector('.grid3x3-btn');
      if (g3) g3.onclick = () => show3x3Grid(gridKey, code);
      card.querySelector('.info-btn').onclick = () => {
        if (gisRedact) {
          showToast('Hidden while privacy mode is active', 'error');
          return;
        }
        // Measurement uncertainty line — read from the source-of-truth exact
        // point's provenance (scheme-independent, invariant across cards). Shown
        // in the ℹ️ box only; the clicker stays clean (cell size only).
        const uncertaintyLine = buildUncertaintyLine();
        // Chess cards present a sibling code — show the sibling's info (HEALPix dialog or cell info).
        const _presInfo = presentationOf(gridDef);
        const infoDef = (_presInfo && CARD_GRIDS[_presInfo]) ? CARD_GRIDS[_presInfo] : gridDef;
        const infoKey = _presInfo || gridKey;
        if (infoDef.hpwords && typeof HealpixWords !== 'undefined') {
          showHpWordsInfo(infoKey, iterations, uncertaintyLine);
        } else if (infoDef.healpix && typeof HealpixGrids !== 'undefined') {
          let compareLine = null;
          const activeKey = cardState.active;
          const activeDef = CARD_GRIDS[activeKey];
          if (activeDef && activeDef.grid && currentCardCoord) {
            const aIter = activeDef.fixedIterations !== undefined
              ? activeDef.fixedIterations
              : (cardState.iterations[activeKey] || activeDef.defaultIterations);
            const aPrec = getPrecisionText(activeKey, aIter);
            compareLine = `Your active ${activeDef.name} card at ${aIter} iterations: ${aPrec} cell`;
          }
          HealpixGrids.showInfo(infoDef.healpix, iterations, currentCardCoord, { compareLine, uncertaintyLine });
        } else if (infoDef.gis && typeof GISGrids !== 'undefined') {
          let compareLine = null;
          const activeKey = cardState.active;
          const activeDef = CARD_GRIDS[activeKey];
          if (activeDef && activeDef.grid && currentCardCoord) {
            const aIter = activeDef.fixedIterations !== undefined
              ? activeDef.fixedIterations
              : (cardState.iterations[activeKey] || activeDef.defaultIterations);
            const aPrec = getPrecisionText(activeKey, aIter);
            compareLine = `Your active ${activeDef.name} card at ${aIter} iterations: ${aPrec} cell`;
          }
          GISGrids.showInfo(infoDef.gis, iterations, currentCardCoord,
            { compareLine, uncertaintyLine, codeOpt: gisPassOpt(), redact: gisRedacted(infoDef) });
        } else {
          // When info is shown on behalf of a presentation card (e.g. the standard
          // Chessboard, backed by HexByte), pass the presentation's display so the
          // note can add the "the board itself isn't a visual hierarchy" caveat.
          const presentDisplay = _presInfo ? gridDef.display : null;
          showCellInfo(infoKey, code, iterations, uncertaintyLine, presentDisplay);
        }
      };
      
      // Move up/down buttons
      const moveUpBtn = card.querySelector('.move-up-btn');
      const moveDownBtn = card.querySelector('.move-down-btn');
      
      if (cardIndex === 0) moveUpBtn.disabled = true;
      if (cardIndex === visibleCards.length - 1) moveDownBtn.disabled = true;
      
      moveUpBtn.onclick = (e) => {
        e.stopPropagation();
        if (cardIndex > 0) {
          const prevKey = visibleCards[cardIndex - 1];
          reorderCards(gridKey, prevKey);
        }
      };
      
      moveDownBtn.onclick = (e) => {
        e.stopPropagation();
        if (cardIndex < visibleCards.length - 1) {
          const nextKey = visibleCards[cardIndex + 1];
          const currentIdx = cardState.order.indexOf(gridKey);
          const nextIdx = cardState.order.indexOf(nextKey);
          if (currentIdx >= 0 && nextIdx >= 0) {
            cardState.order.splice(currentIdx, 1);
            const insertIdx = cardState.order.indexOf(nextKey) + 1;
            cardState.order.splice(insertIdx, 0, gridKey);
            saveCardState();
            renderCards();
          }
        }
      };
      
      // ChromaCoord camera/photo buttons
      if (isChroma) {
        card.querySelector('.camera-btn')?.addEventListener('click', () => {
          showChromaScanModal('camera');
        });
        card.querySelector('.photo-btn')?.addEventListener('click', () => {
          if (typeof ScannerUI !== 'undefined') {
            ScannerUI.showPhotoScanner();
          } else {
            showChromaScanModal('upload');
          }
        });
      }
      
      // Barcode card camera/photo buttons
      if (isBarcode) {
        const camBtn = card.querySelector('.bc-camera-btn');
        const photoBtn = card.querySelector('.bc-photo-btn');
        if (camBtn) {
          camBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            console.log('[CardRenderer] Barcode camera btn clicked, gridKey:', gridKey);
            showBarcodeScanModal('camera', gridKey);
          });
        } else {
          console.warn('[CardRenderer] No .bc-camera-btn found for', gridKey);
        }
        if (photoBtn) {
          photoBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            console.log('[CardRenderer] Barcode photo btn clicked, gridKey:', gridKey);
            showBarcodeScanModal('upload', gridKey);
          });
        } else {
          console.warn('[CardRenderer] No .bc-photo-btn found for', gridKey);
        }
      }
      
      // Music-family speaker and settings. Gated on display, not on the
      // literal 'music' key, so every scale card (modes, maqams, pelog...)
      // gets the same speaker / sound-design / piano-roll / waypoint controls.
      if (gridDef?.display === 'music' && typeof AudioUI !== 'undefined') {
        const titleEl = card.querySelector('.card-title');
        if (titleEl) {
          const speakerBtn = AudioUI.createSpeakerButton(gridKey);
          speakerBtn.style.marginLeft = '8px';
          titleEl.appendChild(speakerBtn);
          
          const settingsBtn = document.createElement('button');
          settingsBtn.className = 'audio-speaker-btn';
          settingsBtn.innerHTML = ICONS.settings;
          settingsBtn.title = 'Sound Design Settings';
          settingsBtn.style.marginLeft = '4px';
          settingsBtn.onclick = (e) => {
            e.stopPropagation();
            AudioUI.showSoundDesign();
          };
          titleEl.appendChild(settingsBtn);

          // 🗜️ Compressed octaves (ON by default, remembered, app-wide):
          // lush, with the lead floating above, vs the full one-octave-per-
          // iteration spread where the background is the pattern. Lives in
          // AudioUI so every card's button and the Sound Design panel agree.
          if (typeof AudioUI.createOctaveCompressionToggle === 'function') {
            const compBtn = AudioUI.createOctaveCompressionToggle();
            compBtn.style.marginLeft = '4px';
            titleEl.appendChild(compBtn);
          }

          // 📍 Place-locked sound (OFF by default, remembered, app-wide): the
          // tempo, drums, lead voice, effect and melody become a function of
          // where you are rather than of time. Lives in AudioUI, like 🗜️.
          if (typeof AudioUI.createPlaceLockToggle === 'function') {
            const placeBtn = AudioUI.createPlaceLockToggle();
            placeBtn.style.marginLeft = '4px';
            titleEl.appendChild(placeBtn);
          }

          // Piano roll toggle button (▦ / 🎼)
          if (typeof PianoRoll !== 'undefined') {
            const rollToggle = document.createElement('button');
            rollToggle.className = 'audio-speaker-btn piano-roll-toggle';
            rollToggle.innerHTML = '▦';
            rollToggle.title = 'Toggle piano roll view';
            rollToggle.style.marginLeft = '4px';
            rollToggle.style.fontFamily = "'SF Mono', ui-monospace, monospace";
            rollToggle.style.fontWeight = '700';
            rollToggle.style.fontSize = '16px';
            rollToggle.onclick = (e) => {
              e.stopPropagation();
              const notation = card.querySelector('.music-notation');
              const pianoroll = card.querySelector('.music-pianoroll');
              if (!notation || !pianoroll) return;
              
              if (PianoRoll.isVisible) {
                // Switch to VexFlow staff
                PianoRoll.hide();
                notation.style.display = '';
                rollToggle.innerHTML = '▦';
                rollToggle.title = 'Show piano roll';
              } else {
                // Switch to piano roll
                notation.style.display = 'none';
                pianoroll.style.display = 'block';
                // Init if not yet done
                if (!PianoRoll.isVisible) {
                  PianoRoll.init({
                    container: pianoroll,
                    audioService: global.AudioService
                  });
                }
                PianoRoll.show();
                rollToggle.innerHTML = '🎼';
                rollToggle.title = 'Show grand staff';
              }
            };
            titleEl.appendChild(rollToggle);
          }
          
          if (typeof createWaypointButton === 'function') {
            const waypointBtn = createWaypointButton();
            waypointBtn.style.marginLeft = '4px';
            waypointBtn.style.padding = '4px 8px';
            waypointBtn.style.fontSize = '14px';
            waypointBtn.style.background = 'transparent';
            titleEl.appendChild(waypointBtn);
          }
        }
      }
      
      // Editable code on click
      const editableEl = card.querySelector('[data-editable="true"]');
      if (editableEl) {
        editableEl.style.cursor = 'pointer';
        editableEl.onclick = () => showEditCodeModal(gridKey, code);
      }
      
      // Precision controls
      if (!isFixed) {
        card.querySelector('.minus-btn')?.addEventListener('click', () => {
          const min = gridDef.minIterations || 1;
          const step = gridDef.iterStep || 1;
          const prevIter = cardState.iterations[gridKey] || gridDef.defaultIterations;
          cardState.iterations[gridKey] = Math.max(min, prevIter - step);
          saveCardState();
          // Persist iterations for custom grids
          if (gridDef.isCustom && typeof CustomGridLoader !== 'undefined' && CustomGridLoader.updateStoredIterations) {
            CustomGridLoader.updateStoredIterations(gridKey, cardState.iterations[gridKey]);
          }
          renderCards();
          if (cardState.active === gridKey && typeof MapManager !== 'undefined' && MapManager.refreshHierarchicalGrid) {
            MapManager.refreshHierarchicalGrid();
          }
          // A loaded path or shape follows its card (B1): index.html re-encodes it.
          if (typeof window.geosonifyPrecisionChanged === 'function') window.geosonifyPrecisionChanged(gridKey, prevIter, cardState.iterations[gridKey]);
        });
        card.querySelector('.plus-btn')?.addEventListener('click', () => {
          const step = gridDef.iterStep || 1;
          const prevIter = cardState.iterations[gridKey] || gridDef.defaultIterations;
          const newIter = prevIter + step;
          const max = gridDef.dynamicIterations ? getQRUrlIterations() : gridDef.maxIterations;
          let nextIter = max ? Math.min(max, newIter) : newIter;
          // A shape from a link or an import can't be made finer than it was
          // captured (decision D1): index.html says how far it may go.
          if (typeof window.geosonifyPrecisionLimit === 'function') {
            const lim = window.geosonifyPrecisionLimit(gridKey, prevIter, nextIter);
            if (lim != null) nextIter = lim;
          }
          cardState.iterations[gridKey] = nextIter;
          saveCardState();
          // Persist iterations for custom grids
          if (gridDef.isCustom && typeof CustomGridLoader !== 'undefined' && CustomGridLoader.updateStoredIterations) {
            CustomGridLoader.updateStoredIterations(gridKey, cardState.iterations[gridKey]);
          }
          renderCards();
          if (cardState.active === gridKey && typeof MapManager !== 'undefined' && MapManager.refreshHierarchicalGrid) {
            MapManager.refreshHierarchicalGrid();
          }
          if (typeof window.geosonifyPrecisionChanged === 'function') window.geosonifyPrecisionChanged(gridKey, prevIter, cardState.iterations[gridKey]);
        });
      }
      
      container.appendChild(card);
      
      // Render special displays
      if (gridDef.display === 'skyneighbours') {
        renderSkyNeighbours(card, currentCardCoord, !!(passphrase || obfuscated));
      } else if (gridDef.display === 'chroma') {
        renderChromaCoord(code, card.querySelector('.chroma-container'), chromaVariantFor(gridKey));
      } else if (gridDef.display === 'music') {
        renderMusicNotation(code, card.querySelector('.music-notation'), gridKey);
      } else if (gridDef.display === 'qrhex') {
        renderBarcodeQR(code, card.querySelector('.barcode-container'), 'qrhex');
      } else if (gridDef.display === 'qrbin') {
        renderBarcodeQRBinary(code, card.querySelector('.barcode-container'));
      } else if (gridDef.display === 'qrurl') {
        // Build URL for QR-URL card
        const qrUrlContent = (typeof BarcodeLib !== 'undefined')
          ? BarcodeLib.buildGeosonifyURL(code, null, obfuscated)
          : code;
        renderBarcodeQR(qrUrlContent, card.querySelector('.barcode-container'), 'qrurl');
      } else if (gridDef.display === 'datamatrix') {
        renderBarcodeDataMatrix(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, code)), card.querySelector('.barcode-container'));
      } else if (gridDef.display === 'chessboard') {
        const fmt = gridDef.chessFormat || 'standard';
        const ctrEl = card.querySelector('.chess-board-container');
        if (ctrEl) {
          try { ChessboardLib.renderBoard(code, ctrEl, { format: fmt, letters: chessUseLetters }); }
          catch (e) { ctrEl.innerHTML = ''; }
        }
        // Copy FEN
        card.querySelector('.chess-copy-fen')?.addEventListener('click', async (e) => {
          e.stopPropagation();
          try { await navigator.clipboard.writeText(ChessboardLib.toFEN(code, fmt)); showToast("Copied!"); }
          catch (err) { /* clipboard unavailable */ }
        });
        // Copy ASCII board
        card.querySelector('.chess-copy-ascii')?.addEventListener('click', async (e) => {
          e.stopPropagation();
          try { await navigator.clipboard.writeText(ChessboardLib.toASCII(code, fmt)); showToast("Copied!"); }
          catch (err) { /* clipboard unavailable */ }
        });
        // Edit/paste FEN (the ✎ button) — opens the decode modal, pre-seeded with the FEN.
        card.querySelector('.chess-edit-fen')?.addEventListener('click', (e) => {
          e.stopPropagation();
          let seed = ''; try { seed = ChessboardLib.toFEN(code, fmt); } catch (_) {}
          showChessDecodeModal(gridKey, seed);
        });
        // Edit/paste ASCII (the ✎ button) — opens the decode modal, pre-seeded with the
        // current ASCII board. The modal already accepts either FEN or ASCII.
        card.querySelector('.chess-edit-ascii')?.addEventListener('click', (e) => {
          e.stopPropagation();
          let seed = ''; try { seed = ChessboardLib.toASCII(code, fmt); } catch (_) {}
          showChessDecodeModal(gridKey, seed);
        });
        // Symbols / Letters toggle (applies to all chess cards at once)
        card.querySelector('.chess-letters-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          chessUseLetters = !chessUseLetters;
          renderCards();
        });
      }
	  
	  // BIP39 entry view (like piano roll for music)
if (gridDef.prefixLength && typeof BIP39Entry !== 'undefined') {
  BIP39Entry.attach(card, gridKey);
}
if (gridDef.hpwords && typeof HPWordsEntry !== 'undefined' && !gisRedact) {
  HPWordsEntry.attach(card, gridKey);
}
      
      // Dispatch update event for fullscreen listeners
      if (document.getElementById('fs-overlay')) {
        window.dispatchEvent(new CustomEvent('geosonify:coordUpdate', {
          detail: { gridKey, code }
        }));
      }
    });
    
    // Add "+Add" card at the bottom
    const addCard = document.createElement('div');
    addCard.className = 'format-card add-card';
    addCard.style.cssText = 'border: 2px dashed rgba(0,255,255,0.4); background: rgba(0,255,255,0.05); display: flex; align-items: center; justify-content: center; cursor: pointer; min-height: 100px;';
    addCard.innerHTML = '<div style="font-size: 24px; color: rgba(0,255,255,0.7); font-weight: 300;">+ Add Mode</div>';
    addCard.onclick = () => showAddFormatModal();
    container.appendChild(addCard);
    
    // Re-attach piano roll if it was active before the DOM rebuild
    // BUT skip if it's currently in a fullscreen overlay (don't yank it out)
    if (typeof PianoRoll !== 'undefined' && PianoRoll.isVisible && !document.getElementById('fs-overlay')) {
      const musicCard = findRollHostCard(container);
      if (musicCard) {
        const notation = musicCard.querySelector('.music-notation');
        const pianoroll = musicCard.querySelector('.music-pianoroll');
        const toggle = musicCard.querySelector('.piano-roll-toggle');
        if (notation && pianoroll) {
          notation.style.display = 'none';
          pianoroll.style.display = 'block';
          // Re-attach to new container, preserving note history
          PianoRoll.reattach(pianoroll);
          PianoRoll.show();
          if (toggle) {
            toggle.innerHTML = '🎼';
            toggle.title = 'Show grand staff';
            toggle.classList.add('active');
          }
        }
      }
    }
    // Keep the PRECISION readout in sync with whatever just re-rendered (stepper
    // change, mode switch, pin move). Hook is installed by the control wiring.
    if (typeof window !== 'undefined' && typeof window.refreshPrecisionReadout === 'function') {
      try { window.refreshPrecisionReadout(); } catch (e) {}
    }
  }

  // ============== FULLSCREEN PIANO ROLL ==============

  function showPianoRollFullscreen(code, gridKey) {
    const overlay = document.createElement('div');
    overlay.id = 'fs-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:#0a0f0f;color:#fff;z-index:2000;display:flex;flex-direction:column;touch-action:none;padding-top:calc(env(safe-area-inset-top, 20px) + 12px);padding-bottom:env(safe-area-inset-bottom, 0px);';

    // Hint (fades out)
    const hint = document.createElement('div');
    hint.style.cssText = 'padding:8px 16px 4px;font-size:11px;color:rgba(255,255,255,0.3);text-align:center;flex-shrink:0;transition:opacity 1s;';
    hint.textContent = 'Tap to close';

    // Status bar
    const status = document.createElement('div');
    status.style.cssText = 'padding:2px 16px 6px;font-size:10px;color:rgba(255,255,255,0.35);font-family:"SF Mono",ui-monospace,monospace;border-bottom:1px solid rgba(255,255,255,0.06);flex-shrink:0;text-align:center;';

    // Piano roll container — fills remaining space with explicit height
    const rollContainer = document.createElement('div');
    rollContainer.className = 'music-pianoroll';
    rollContainer.style.cssText = 'flex:1;display:block;background:#0a0f0f;overflow:hidden;min-height:100px;';

    // Footer with code
    const footer = document.createElement('div');
    footer.style.cssText = 'padding:6px 16px;font-size:11px;color:rgba(255,255,255,0.35);font-family:"SF Mono",ui-monospace,monospace;border-top:1px solid rgba(255,255,255,0.06);flex-shrink:0;text-align:center;transition:opacity 1s;';
    footer.textContent = code.replace(/,\s*$/, '');

    overlay.appendChild(hint);
    overlay.appendChild(status);
    overlay.appendChild(rollContainer);
    overlay.appendChild(footer);
    document.body.appendChild(overlay);

    // Fade hint and footer
    setTimeout(() => {
      hint.style.opacity = '0';
      footer.style.opacity = '0.15';
    }, 3000);

    // Move piano roll to the fullscreen container
    PianoRoll.reattach(rollContainer);
    PianoRoll.show();

    // Close function
    function closeFullscreen() {
      clearInterval(statusInterval);
      window.removeEventListener('geosonify:coordUpdate', onCoordUpdate);
      // Restore piano roll to the card container
      const musicCard = findRollHostCard();
      if (musicCard) {
        const cardPianoroll = musicCard.querySelector('.music-pianoroll');
        if (cardPianoroll) {
          PianoRoll.reattach(cardPianoroll);
          cardPianoroll.style.display = 'block';
          PianoRoll.show();
        }
      }
      overlay.remove();
    }

    // Tap to close (with long-press guard)
    let pressTimer = null, longPressed = false;
    overlay.addEventListener('mousedown', () => {
      longPressed = false;
      pressTimer = setTimeout(() => { longPressed = true; }, 400);
    });
    overlay.addEventListener('touchstart', (e) => {
      longPressed = false;
      pressTimer = setTimeout(() => { longPressed = true; }, 400);
    }, { passive: true });
    overlay.addEventListener('mouseup', () => {
      if (pressTimer) clearTimeout(pressTimer);
      if (!longPressed) closeFullscreen();
    });
    overlay.addEventListener('touchend', (e) => {
      if (pressTimer) clearTimeout(pressTimer);
      if (!longPressed) closeFullscreen();
    });

    // Update status bar periodically
    const statusInterval = setInterval(() => {
      if (!document.body.contains(overlay)) {
        clearInterval(statusInterval);
        return;
      }
      const AS = global.AudioService;
      if (!AS) return;
      const bar = AS.getCurrentBar();
      const beat = AS.getCurrentBeat();
      const pool = AS.getNotePool();
      const noteCount = pool.reduce((sum, arr) => sum + (arr ? arr.length : 0), 0);
      status.textContent = '♩ ' + (AS.getSoundParams?.()?.A?.bpm || '?') + 
        '   Bar ' + (bar + 1) + '   Beat ' + (beat + 1) +
        '   ' + pool.length + ' octaves   ' + noteCount + ' notes';
    }, 250);

    // Update footer code on coordinate change
    function onCoordUpdate(e) {
      if (e.detail && e.detail.gridKey === (gridKey || 'music') && e.detail.code) {
        footer.textContent = e.detail.code.replace(/,\s*$/, '');
      }
    }
    window.addEventListener('geosonify:coordUpdate', onCoordUpdate);
  }

  // ============== MODALS ==============
  
  function showCardFullscreen(gridKey, code) {
    const gridDef = CARD_GRIDS[gridKey];
    
    // If piano roll is active for music card, show fullscreen piano roll instead
    if (gridDef?.display === 'music' && typeof PianoRoll !== 'undefined' && PianoRoll.isVisible) {
      showPianoRollFullscreen(code, gridKey);
      return;
    }
    
    let displayCode = gridDef?.display === 'music' ? code.replace(/,\s*$/, '') : code;
    const isBarcodeFS = (gridDef?.display === 'qrhex' || gridDef?.display === 'qrbin' || gridDef?.display === 'qrurl' || gridDef?.display === 'datamatrix');
    const isChessFS = (gridDef?.display === 'chessboard');
    
    const overlay = document.createElement('div');
    overlay.id = 'fs-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:#000;color:#fff;z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;touch-action:none;';
    
    const hint = document.createElement('div');
    hint.style.cssText = 'position:absolute;top:40px;font-size:12px;opacity:0.35;transition:opacity 1s;';
    hint.textContent = 'Tap to close • Hold to copy';
    
    let codeEl;
    let fsCanvas = null;
    
    function refreshDisplay(newCode) {
      displayCode = gridDef?.display === 'music' ? newCode.replace(/,\s*$/, '') : newCode;
      
      if (gridDef?.display === 'skyneighbours') {
        /*
          Fullscreen for Sky neighbours is the PICTURE, large. The card's 120 px
          thumbnail is a thumbnail; at full size the same cutout is worth
          looking at, and the star markers stop being dots.

          Rebuilt from the live coordinate rather than reusing the card's DOM, so
          it is correct even if it opens mid-tracking.
        */
        codeEl.innerHTML = '';
        const holder = document.createElement('div');
        holder.className = 'skyneighbours-display';
        holder.innerHTML = '<div class="skyneighbours-thumb"></div>' +
                           '<div class="skyneighbours-list"></div>';
        holder.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:10px;max-width:92vw;';
        codeEl.appendChild(holder);
        renderSkyNeighbours(holder, currentCardCoord, !!(passphrase || obfuscated), {
          px: Math.min(Math.floor(Math.min(window.innerWidth, window.innerHeight) * 0.7), 520)
        });
      } else if (gridDef?.display === 'chroma') {
        codeEl.innerHTML = '';
        if (typeof RGB111Lib !== 'undefined' && RGB111Lib.generateCanvas) {
          const vmin = Math.min(window.innerWidth, window.innerHeight);
          const displaySize = Math.min(Math.floor(vmin * 0.8), 600);
          fsCanvas = RGB111Lib.generateCanvas(displayCode, { 
            size: displaySize, borderWidth: 0.5, notchSize: 0.5, showChecksum: true, variant: chromaVariantFor(gridKey)
          });
          codeEl.appendChild(fsCanvas);
        }
      } else if (isBarcodeFS) {
        codeEl.innerHTML = '';
        const vmin = Math.min(window.innerWidth, window.innerHeight);
        const displaySize = Math.min(Math.floor(vmin * 0.8), 600);
        if (typeof BarcodeLib !== 'undefined') {
          if (gridDef?.display === 'datamatrix') {
            fsCanvas = BarcodeLib.generateDataMatrixCanvas(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, displayCode)), { size: displaySize });
          } else if (gridDef?.display === 'qrbin') {
            fsCanvas = BarcodeLib.generateQRBinaryCanvas(displayCode, { size: displaySize, eccLevel: 'L' });
          } else {
            let content = displayCode;
            if (gridDef?.display === 'qrurl') {
              content = BarcodeLib.buildGeosonifyURL(displayCode, null, obfuscated);
            }
            fsCanvas = BarcodeLib.generateQRCanvas(content, { size: displaySize, eccLevel: 'L' });
          }
          if (fsCanvas) {
            fsCanvas.style.borderRadius = '8px';
            codeEl.appendChild(fsCanvas);
          }
        }
      } else if (isChessFS) {
        codeEl.innerHTML = '';
        const fmt = gridDef.chessFormat || 'standard';
        try {
          ChessboardLib.renderBoard(displayCode, codeEl, { format: fmt, letters: chessUseLetters });
          const grid = codeEl.querySelector('.gschess-boardgrid');
          if (grid) grid.style.maxWidth = 'none';
        } catch (e) {
          codeEl.innerHTML = '<div style="color:#888;font-size:16px;">Code too precise for a board</div>';
        }
      } else if (gridDef?.display === 'music') {
        codeEl.innerHTML = '';
        if (typeof VexFlowLib !== 'undefined' && VexFlowLib.renderToElement) {
          if (usesTokenColumn(gridKey)) {
            codeEl.innerHTML = '';
            renderTokenColumn(displayCode, codeEl, gridKey);
            return;
          }
          const notes = VexFlowLib.parseMusicalCode(displayCode, 0, scaleIdFor(gridKey));
          if (notes.length > 0) {
            // octaveRange() understands accidentals; the old inline regex
            // silently skipped any note carrying one.
            const _r = VexFlowLib.octaveRange(notes);
            const minOctave = _r.min, maxOctave = _r.max;
            const baseHeight = 340;
            const extraTopSpace = Math.max(0, maxOctave - 8) * 40;
            const extraBottomSpace = Math.max(0, 1 - minOctave) * 40;
            const totalHeight = baseHeight + extraTopSpace + extraBottomSpace;
            const vw = Math.min(window.innerWidth * 0.85, 400);
            const vh = Math.min(window.innerHeight * 0.6, 500);
            const scale = Math.min(vw / 160, vh / totalHeight, 2.5);
            VexFlowLib.renderToElement(codeEl, notes, { 
              width: 160, height: totalHeight, scale, extraTopSpace, extraBottomSpace
            });
          }
        }
      } else {
        codeEl.innerHTML = '';
        renderBalancedCode(codeEl, displayCode, gridKey);
      }
      
      // Hide coordinates when passphrase is active
      if (currentCardCoord && !passphrase) {
        footer.textContent = `${currentCardCoord.lat.toFixed(6)}, ${currentCardCoord.lon.toFixed(6)}`;
      } else {
        footer.textContent = '';
      }
    }
    
    if (gridDef?.display === 'skyneighbours') {
      /*
        codeEl is built by THIS chain, not by refreshDisplay — which is why the
        fullscreen branch added to refreshDisplay never ran on open and the
        overlay showed the placeholder "..." that the synchronous formatter
        returns. The picture has to be built here.
      */
      codeEl = document.createElement('div');
      codeEl.id = 'fs-skyneighbours';
      codeEl.style.cssText = 'display:flex;align-items:center;justify-content:center;max-width:92vw;';
      const holder = document.createElement('div');
      holder.className = 'skyneighbours-display';
      holder.innerHTML = '<div class="skyneighbours-thumb"></div>' +
                         '<div class="skyneighbours-list" style="font-size:13px;line-height:1.5;' +
                         'max-width:92vw;overflow-wrap:anywhere;"></div>';
      holder.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:12px;';
      codeEl.appendChild(holder);
      setTimeout(() => {
        renderSkyNeighbours(holder, currentCardCoord, !!(passphrase || obfuscated), {
          px: Math.min(Math.floor(Math.min(window.innerWidth, window.innerHeight) * 0.62), 460)
        });
      }, 10);

    } else if (gridDef?.display === 'chroma') {
      codeEl = document.createElement('div');
      codeEl.id = 'fs-chroma';
      codeEl.style.cssText = 'display:flex;align-items:center;justify-content:center;';
      
      setTimeout(() => {
        if (typeof RGB111Lib !== 'undefined' && RGB111Lib.generateCanvas) {
          const vmin = Math.min(window.innerWidth, window.innerHeight);
          const displaySize = Math.min(Math.floor(vmin * 0.8), 600);
          fsCanvas = RGB111Lib.generateCanvas(displayCode, { 
            size: displaySize, borderWidth: 0.5, notchSize: 0.5, showChecksum: true, variant: chromaVariantFor(gridKey)
          });
          codeEl.appendChild(fsCanvas);
        }
      }, 10);
      
    } else if (isBarcodeFS) {
      codeEl = document.createElement('div');
      codeEl.id = 'fs-barcode';
      codeEl.style.cssText = 'display:flex;align-items:center;justify-content:center;';
      
      setTimeout(async () => {
        const vmin = Math.min(window.innerWidth, window.innerHeight);
        const displaySize = Math.min(Math.floor(vmin * 0.8), 600);
        if (gridDef?.display === 'datamatrix') {
          if (typeof BarcodeLib !== 'undefined') {
            fsCanvas = BarcodeLib.generateDataMatrixCanvas(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, displayCode)), { size: displaySize });
            fsCanvas.style.borderRadius = '8px';
            codeEl.appendChild(fsCanvas);
          }
        } else if (gridDef?.display === 'qrbin') {
          if (typeof BarcodeLib !== 'undefined') {
            try { await BarcodeLib.ensureQRGenLoaded(); } catch(e) {}
            fsCanvas = BarcodeLib.generateQRBinaryCanvas(displayCode, { size: displaySize, eccLevel: 'L' });
            fsCanvas.style.borderRadius = '8px';
            codeEl.appendChild(fsCanvas);
          }
        } else {
          // QR codes
          if (typeof BarcodeLib !== 'undefined') {
            try { await BarcodeLib.ensureQRGenLoaded(); } catch(e) {}
            let content = displayCode;
            if (gridDef?.display === 'qrurl') {
              content = BarcodeLib.buildGeosonifyURL(displayCode, null, obfuscated);
            }
            fsCanvas = BarcodeLib.generateQRCanvas(content, { size: displaySize, eccLevel: 'L' });
            fsCanvas.style.borderRadius = '8px';
            codeEl.appendChild(fsCanvas);
          }
        }
      }, 10);
      
    } else if (gridDef?.display === 'music') {
      codeEl = document.createElement('div');
      codeEl.style.cssText = 'background:white;border-radius:12px;padding:16px;display:flex;align-items:center;justify-content:center;';
      
      setTimeout(() => {
        if (typeof VexFlowLib !== 'undefined' && VexFlowLib.renderToElement) {
          if (usesTokenColumn(gridKey)) {
            codeEl.innerHTML = '';
            renderTokenColumn(displayCode, codeEl, gridKey);
            return;
          }
          const notes = VexFlowLib.parseMusicalCode(displayCode, 0, scaleIdFor(gridKey));
          if (notes.length > 0) {
            // octaveRange() understands accidentals; the old inline regex
            // silently skipped any note carrying one.
            const _r = VexFlowLib.octaveRange(notes);
            const minOctave = _r.min, maxOctave = _r.max;
            const baseHeight = 340;
            const extraTopSpace = Math.max(0, maxOctave - 8) * 40;
            const extraBottomSpace = Math.max(0, 1 - minOctave) * 40;
            const totalHeight = baseHeight + extraTopSpace + extraBottomSpace;
            const vw = Math.min(window.innerWidth * 0.85, 400);
            const vh = Math.min(window.innerHeight * 0.6, 500);
            const scale = Math.min(vw / 160, vh / totalHeight, 2.5);
            VexFlowLib.renderToElement(codeEl, notes, { 
              width: 160, height: totalHeight, scale, extraTopSpace, extraBottomSpace
            });
          } else {
            codeEl.innerHTML = '<div style="color:#888;font-size:18px;padding:40px;">No valid notes</div>';
          }
        }
      }, 10);
      
    } else if (isChessFS) {
      codeEl = document.createElement('div');
      // Fullscreen board: let the fluid board grow to a large square (override the in-card
      // 340px cap). The board sizes off .gschess-boardgrid width, so we widen that here.
      codeEl.style.cssText = 'display:flex;align-items:center;justify-content:center;width:min(86vw,86vh,560px);';
      setTimeout(() => {
        const fmt = gridDef.chessFormat || 'standard';
        try {
          ChessboardLib.renderBoard(displayCode, codeEl, { format: fmt, letters: chessUseLetters });
          const grid = codeEl.querySelector('.gschess-boardgrid');
          if (grid) grid.style.maxWidth = 'none';   // remove the in-card cap for fullscreen
        }
        catch (e) { codeEl.innerHTML = '<div style="color:#888;font-size:16px;">Code too precise for a board</div>'; }
      }, 10);

    } else {
      codeEl = document.createElement('div');
      codeEl.style.cssText = "font-family:'SF Mono',ui-monospace,monospace;font-weight:600;text-align:center;max-width:90vw;";
      renderBalancedCode(codeEl, displayCode, gridKey);
    }
    
    const footer = document.createElement('div');
    footer.style.cssText = 'position:absolute;bottom:40px;font-size:14px;opacity:0.5;transition:opacity 1s;';
    // Hide coordinates when passphrase is active (would compromise security)
    footer.textContent = (currentCardCoord && !passphrase) ? `${currentCardCoord.lat.toFixed(6)}, ${currentCardCoord.lon.toFixed(6)}` : '';
    
    overlay.appendChild(hint);
    overlay.appendChild(codeEl);
    overlay.appendChild(footer);
    document.body.appendChild(overlay);
    
    function onCoordUpdate(e) {
      if (e.detail && e.detail.gridKey === gridKey && e.detail.code) {
        refreshDisplay(e.detail.code);
      }
    }
    window.addEventListener('geosonify:coordUpdate', onCoordUpdate);
    
    setTimeout(() => {
      hint.style.opacity = '0';
      footer.style.opacity = '0.25';
    }, 5000);
    
    let pressTimer = null, copied = false;
    const startPress = () => {
      copied = false;
      pressTimer = setTimeout(async () => {
        // Same reasoning as the card's copy button: displayCode here is the
        // '\u2026' placeholder, and both else-branches below end in writeText.
        if (gridDef?.display === 'skyneighbours') {
          const skyText = skyNeighboursCopyText();
          if (skyText) {
            await navigator.clipboard.writeText(skyText);
            showToast('Copied!');
            copied = true;
          } else {
            showToast('Still looking up the stars\u2026', 'error');
          }
          return;
        }
        if (gridDef?.display === 'chroma' && fsCanvas && typeof RGB111Lib !== 'undefined') {
          try {
            const hiResCanvas = RGB111Lib.generateCanvas(displayCode, { 
              size: 1024, borderWidth: 0.5, notchSize: 0.5, showChecksum: true, variant: chromaVariantFor(gridKey)
            });
            hiResCanvas.toBlob(async (blob) => {
              if (blob) {
                try {
                  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                  showToast('Image copied!');
                } catch (e) {
                  await navigator.clipboard.writeText(displayCode);
                  showToast('Code copied');
                }
              }
            }, 'image/png');
          } catch (e) {
            await navigator.clipboard.writeText(displayCode);
            showToast('Copied!');
          }
        } else if (isBarcodeFS && typeof BarcodeLib !== 'undefined') {
          try {
            let hiResCanvas;
            if (gridDef?.display === 'datamatrix') {
              await BarcodeLib.ensureBwipLoaded();
              hiResCanvas = BarcodeLib.generateDataMatrixCanvas(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, displayCode)), { size: 1024 });
            } else if (gridDef?.display === 'qrbin') {
              await BarcodeLib.ensureQRGenLoaded();
              hiResCanvas = BarcodeLib.generateQRBinaryCanvas(displayCode, { size: 1024, eccLevel: 'L' });
            } else {
              await BarcodeLib.ensureQRGenLoaded();
              let content = displayCode;
              if (gridDef?.display === 'qrurl') {
                content = BarcodeLib.buildGeosonifyURL(displayCode, null, obfuscated);
              }
              hiResCanvas = BarcodeLib.generateQRCanvas(content, { size: 1024, eccLevel: 'L' });
            }
            const blob = await new Promise(resolve => hiResCanvas.toBlob(resolve, 'image/png'));
            if (blob) {
              // Try clipboard
              if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
                try {
                  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                  showToast('Image copied!');
                  return;
                } catch (e) { /* fall through */ }
              }
              // Try share
              if (navigator.share && navigator.canShare) {
                const file = new File([blob], `${gridKey}-${displayCode.slice(0,8)}.png`, { type: 'image/png' });
                const shareData = { files: [file] };
                if (navigator.canShare(shareData)) {
                  try { await navigator.share(shareData); return; } catch (e) { /* fall through */ }
                }
              }
              // Download fallback
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${gridKey}-${displayCode.slice(0,8)}.png`;
              document.body.appendChild(a); a.click(); document.body.removeChild(a);
              URL.revokeObjectURL(url);
              showToast('Image downloaded');
              return;
            }
          } catch (e) {
            await navigator.clipboard.writeText(displayCode);
            showToast('Copied!');
          }
        } else {
          await navigator.clipboard.writeText(displayCode);
          showToast('Copied!');
        }
        copied = true;
      }, 600);
    };
    
    const cancelPress = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
    const exit = () => { 
      if (!copied) {
        window.removeEventListener('geosonify:coordUpdate', onCoordUpdate);
        overlay.remove(); 
      }
    };
    
    overlay.addEventListener('mousedown', startPress);
    overlay.addEventListener('touchstart', (e) => { e.stopPropagation(); startPress(); }, { passive: false });
    overlay.addEventListener('mouseup', () => { cancelPress(); exit(); });
    overlay.addEventListener('touchend', (e) => { e.stopPropagation(); cancelPress(); exit(); });
    // Prevent any touch-through
    overlay.addEventListener('click', (e) => { e.stopPropagation(); });
    overlay.addEventListener('touchmove', (e) => { e.stopPropagation(); }, { passive: false });
  }
  
  function show3x3Grid(gridKey, centerCode) {
    const codes = get3x3Codes(gridKey, centerCode);
    const gridDef = CARD_GRIDS[gridKey];
    const isEmoji = gridDef?.display === 'emoji';
    const isChroma = gridDef?.display === 'chroma';
    const isBarcode3x3 = (gridDef?.display === 'qrhex' || gridDef?.display === 'qrbin' || gridDef?.display === 'qrurl' || gridDef?.display === 'datamatrix');
    const isWordBased = gridDef?.prefixLength || gridKey === 'nato';
    const delimiter = gridDef?.delimiter;
    const checksumOn = !!gridDef?.prefixLength;
    
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:#000;color:#fff;z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;touch-action:none;';
    
    const hint = document.createElement('div');
    hint.style.cssText = 'position:absolute;top:20px;font-size:12px;opacity:0.35;transition:opacity 1s;';
    hint.textContent = 'Tap cell to copy code • Long-press centre for all 9 codes';
    
    const vmin = Math.min(window.innerWidth, window.innerHeight);
    const gridSize = Math.min(vmin * 0.95, 800);
    
    const grid = document.createElement('div');
    grid.style.cssText = `display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:6px;width:${gridSize}px;height:${gridSize}px;position:relative;`;
    
    let baseFontSize = 3;
    let maxCharsPerLine = 6;
    
    if (!isChroma) {
      const maxLen = Math.max(...codes.filter(c => c.code).map(c => c.code.length));
      if (isEmoji) {
        const maxEmoji = Math.max(...codes.filter(c => c.code).map(c => parseEmoji(c.code).length));
        baseFontSize = Math.min(8, Math.max(3.5, 22 / Math.max(1, maxEmoji)));
        maxCharsPerLine = 3;
      } else {
        if (maxLen > 40) { baseFontSize = 1.8; maxCharsPerLine = 12; }
        else if (maxLen > 30) { baseFontSize = 2.0; maxCharsPerLine = 10; }
        else if (maxLen > 20) { baseFontSize = 2.3; maxCharsPerLine = 8; }
        else if (maxLen > 12) { baseFontSize = 2.8; maxCharsPerLine = 7; }
        else { baseFontSize = 3.5; maxCharsPerLine = 6; }
      }
    }
    
    const dirLabels = ['NW', 'N', 'NE', 'W', '', 'E', 'SW', 'S', 'SE'];
    
    codes.forEach((item, idx) => {
      const cell = document.createElement('div');
      const isCenter = item.isCenter;
      cell.style.cssText = `display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,${isCenter ? 0.1 : 0.02});position:relative;overflow:hidden;`;
      if (isCenter) {
        cell.style.outline = '2px solid rgba(255,255,255,0.5)';
        cell.style.outlineOffset = '-2px';
      }
      
      const label = dirLabels[idx];
      if (label) {
        const labelEl = document.createElement('div');
        labelEl.style.cssText = 'position:absolute;font-size:11px;opacity:0.4;';
        if (idx === 0) { labelEl.style.top = '4px'; labelEl.style.left = '4px'; }
        else if (idx === 2) { labelEl.style.top = '4px'; labelEl.style.right = '4px'; }
        else if (idx === 6) { labelEl.style.bottom = '4px'; labelEl.style.left = '4px'; }
        else if (idx === 8) { labelEl.style.bottom = '4px'; labelEl.style.right = '4px'; }
        else if (idx === 1) { labelEl.style.top = '4px'; labelEl.style.left = '50%'; labelEl.style.transform = 'translateX(-50%)'; }
        else if (idx === 7) { labelEl.style.bottom = '4px'; labelEl.style.left = '50%'; labelEl.style.transform = 'translateX(-50%)'; }
        else if (idx === 3) { labelEl.style.left = '4px'; labelEl.style.top = '50%'; labelEl.style.transform = 'translateY(-50%)'; }
        else if (idx === 5) { labelEl.style.right = '4px'; labelEl.style.top = '50%'; labelEl.style.transform = 'translateY(-50%)'; }
        labelEl.textContent = label;
        cell.appendChild(labelEl);
      }
      
      if (item.code) {
        if (isChroma && typeof RGB111Lib !== 'undefined' && RGB111Lib.generateCanvas) {
          const cellSize = Math.floor(gridSize / 3 - 6);
          const canvas = RGB111Lib.generateCanvas(item.code, {
            size: cellSize, borderWidth: 0.5, notchSize: 0.5, showChecksum: true, variant: chromaVariantFor(gridKey)
          });
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          canvas.style.objectFit = 'contain';
          cell.appendChild(canvas);
        } else if (isBarcode3x3 && typeof BarcodeLib !== 'undefined') {
          const cellSize = Math.floor(gridSize / 3 - 6);
          let canvas;
          if (gridDef?.display === 'datamatrix') {
            canvas = BarcodeLib.generateDataMatrixCanvas(withMatrixSignifier(gridKey, withHealpixOrderMark(gridKey, item.code)), { size: cellSize });
          } else if (gridDef?.display === 'qrbin') {
            canvas = BarcodeLib.generateQRBinaryCanvas(item.code, { size: cellSize, eccLevel: 'L' });
          } else {
            let content = item.code;
            if (gridDef?.display === 'qrurl') {
              content = BarcodeLib.buildGeosonifyURL(item.code, null, obfuscated);
            }
            canvas = BarcodeLib.generateQRCanvas(content, { size: cellSize, eccLevel: 'L' });
          }
          if (canvas) {
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.objectFit = 'contain';
            cell.appendChild(canvas);
          }
        } else {
          const codeEl = document.createElement('div');
          codeEl.style.cssText = `font-family:'SF Mono',ui-monospace,monospace;font-weight:500;text-align:center;line-height:1.2;`;
          
          // Split into words for vertical display
          let words = [];
          let checksumValue = null;
          
          if (isWordBased && item.code) {
            if (delimiter) {
              words = item.code.split(delimiter).filter(w => w.length > 0);
            } else if (typeof GeoCodec !== 'undefined') {
              // Chinese - tokenize
              const shuffled = getShuffledGrid(gridKey);
              if (shuffled && shuffled.grid) {
                const flat = shuffled.grid.flat();
                words = GeoCodec.tokenizeCode(item.code, flat) || [item.code];
              } else {
                words = [item.code];
              }
            } else {
              words = [item.code];
            }
            
            if (checksumOn) {
              checksumValue = computeChecksumNumeric(item.code, gridKey);
            }
          } else {
            words = [item.code];
          }
          
          // Calculate font size to fit all words in cell
          // Cell is roughly gridSize/3 - need to fit words.length + 1 lines (if checksum)
          const numLines = words.length + (checksumValue ? 1 : 0);
          const maxWordLen = Math.max(...words.map(w => w.length));
          // Scale font based on number of lines and longest word
          const cellFontSize = Math.min(
            baseFontSize,
            baseFontSize * 4 / numLines,  // Scale down for more lines
            baseFontSize * 8 / maxWordLen  // Scale down for longer words
          );
          codeEl.style.fontSize = `${Math.max(1.2, cellFontSize)}vw`;
          
          // Build vertical display - each word on own line
          let html = words.map(w => `<div>${w}</div>`).join('');
          if (checksumValue) {
            html += `<div style="font-size:0.8em;opacity:0.5;margin-top:2px">${checksumValue}</div>`;
          }
          
          codeEl.innerHTML = html;
          cell.appendChild(codeEl);
        }
      } else {
        const emptyEl = document.createElement('div');
        emptyEl.style.cssText = 'color:#444;font-size:20px;';
        emptyEl.textContent = '—';
        cell.appendChild(emptyEl);
      }
      
      cell.onclick = (e) => {
        e.stopPropagation();
        if (item.code) {
          // Copy full code with checksum if enabled
          let copyCode = item.code;
          if (isWordBased && checksumOn) {
            copyCode = `${item.code}.${computeChecksumNumeric(item.code, gridKey)}`;
          }
          navigator.clipboard.writeText(copyCode);
          showToast(`Copied ${item.label || 'center'}!`);
        }
      };
      
      grid.appendChild(cell);
    });
    
    // Location dot
    const locationDot = document.createElement('div');
    locationDot.style.cssText = `position:absolute;width:12px;height:12px;background:rgba(255,80,80,0.9);border-radius:50%;border:2px solid rgba(255,255,255,0.9);transform:translate(-50%,-50%);z-index:100;pointer-events:none;box-shadow:0 0 8px rgba(255,80,80,0.8);display:none;`;
    grid.appendChild(locationDot);
    
    // Position dot in center cell
    if (currentCardCoord) {
      const shuffled = getShuffledGrid(gridKey);
      if (shuffled) {
        const grid2D = shuffled.grid;
        const flat = grid2D.flat();
        const tokens = [];
        let remaining = centerCode;
        while (remaining.length > 0) {
          let found = false;
          for (const sym of flat) {
            if (remaining.startsWith(sym)) { tokens.push(sym); remaining = remaining.slice(sym.length); found = true; break; }
          }
          if (!found) break;
        }
        if (tokens.length > 0) {
          const rows = grid2D.length;
          const cols = grid2D[0].length;
          
          let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
          for (const token of tokens) {
            const i = flat.indexOf(token);
            if (i < 0) break;
            const r = Math.floor(i / cols);
            const c = i % cols;
            const dLat = (latMax - latMin) / rows;
            const dLon = (lonMax - lonMin) / cols;
            latMax = latMax - r * dLat;
            latMin = latMax - dLat;
            lonMin = lonMin + c * dLon;
            lonMax = lonMin + dLon;
          }
          
          const xRatio = Math.max(0, Math.min(1, (currentCardCoord.lon - lonMin) / (lonMax - lonMin)));
          const yRatio = Math.max(0, Math.min(1, 1 - (currentCardCoord.lat - latMin) / (latMax - latMin)));
          
          const cellWidth = gridSize / 3;
          const cellHeight = gridSize / 3;
          const dotX = cellWidth + (xRatio * cellWidth);
          const dotY = cellHeight + (yRatio * cellHeight);
          
          locationDot.style.left = dotX + 'px';
          locationDot.style.top = dotY + 'px';
          locationDot.style.display = 'block';
        }
      }
    }
    
    const footer = document.createElement('div');
    footer.style.cssText = 'position:absolute;bottom:20px;font-size:14px;opacity:0.5;transition:opacity 1s;';
    // Hide coordinates when passphrase is active
    footer.textContent = (currentCardCoord && !passphrase) ? `${currentCardCoord.lat.toFixed(6)}, ${currentCardCoord.lon.toFixed(6)}` : '';
    
    overlay.appendChild(hint);
    overlay.appendChild(grid);
    overlay.appendChild(footer);
    document.body.appendChild(overlay);
    
    setTimeout(() => { hint.style.opacity = '0'; }, 5000);
    
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
    // Prevent touch-through
    overlay.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: false });
    overlay.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: false });
    overlay.addEventListener('touchend', (e) => e.stopPropagation(), { passive: false });
    
    // Long press center to copy all
    const centerCell = grid.children[4];
    let longTimer = null;
    const startLong = () => {
      longTimer = setTimeout(() => {
        const allCodes = codes.filter(c => c.code).map(c => `${c.label || '•'}: ${c.code}`).join('\n');
        navigator.clipboard.writeText(allCodes);
        showToast('Copied all 9!');
      }, 600);
    };
    const cancelLong = () => { if (longTimer) clearTimeout(longTimer); };
    
    centerCell.addEventListener('mousedown', startLong);
    centerCell.addEventListener('mouseup', cancelLong);
    centerCell.addEventListener('touchstart', startLong, { passive: true });
    centerCell.addEventListener('touchend', cancelLong);
  }
  
  function get3x3Codes(gridKey, centerCode) {
    const directions = [
      { dRow: 1, dCol: -1, label: 'NW' },
      { dRow: 1, dCol: 0, label: 'N' },
      { dRow: 1, dCol: 1, label: 'NE' },
      { dRow: 0, dCol: -1, label: 'W' },
      { dRow: 0, dCol: 0, label: '•' },
      { dRow: 0, dCol: 1, label: 'E' },
      { dRow: -1, dCol: -1, label: 'SW' },
      { dRow: -1, dCol: 0, label: 'S' },
      { dRow: -1, dCol: 1, label: 'SE' }
    ];
    
    return directions.map(d => ({
      code: d.dRow === 0 && d.dCol === 0 ? centerCode : getAdjacentCodeViaCoords(gridKey, centerCode, d.dRow, d.dCol),
      label: d.label,
      isCenter: d.dRow === 0 && d.dCol === 0
    }));
  }
  
  function getAdjacentCodeViaCoords(gridKey, centerCode, dRow, dCol) {
    const gridDef = CARD_GRIDS[gridKey];
    if (!gridDef || !gridDef.grid) return null;
    
    const shuffled = getShuffledGrid(gridKey);
    const grid2D = shuffled.grid;
    const flat = grid2D.flat();
    const rows = grid2D.length;
    const cols = grid2D[0].length;
    
    const tokens = [];
    let remaining = centerCode;
    while (remaining.length > 0) {
      let found = false;
      for (const sym of flat) {
        if (remaining.startsWith(sym)) {
          tokens.push(sym);
          remaining = remaining.slice(sym.length);
          found = true;
          break;
        }
      }
      if (!found) break;
    }
    if (tokens.length === 0) return null;
    
    let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
    for (const token of tokens) {
      const idx = flat.indexOf(token);
      if (idx < 0) return null;
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const dLat = (latMax - latMin) / rows;
      const dLon = (lonMax - lonMin) / cols;
      latMax = latMax - r * dLat;
      latMin = latMax - dLat;
      lonMin = lonMin + c * dLon;
      lonMax = lonMin + dLon;
    }
    
    const lastDLat = (latMax - latMin);
    const lastDLon = (lonMax - lonMin);
    
    const adjCenterLat = (latMin + latMax) / 2 + dRow * lastDLat;
    const adjCenterLon = (lonMin + lonMax) / 2 + dCol * lastDLon;
    
    const wrappedLon = ((adjCenterLon + 180) % 360 + 360) % 360 - 180;
    const clampedLat = Math.max(-89.999, Math.min(89.999, adjCenterLat));
    
    return encodeCardCoordinate(gridKey, clampedLat, wrappedLon, tokens.length);
  }
  
  function showCellInfo(gridKey, code, iterations, uncertaintyLine, presentDisplay) {
    const gridDef = CARD_GRIDS[gridKey];
    if (!gridDef || !gridDef.grid || !currentCardCoord) return;

    const shuffled = getShuffledGrid(gridKey);
    const grid2D = shuffled.grid;
    const dms = GeoCodec.gridDims(grid2D);
    const rows = dms.rows, cols = dms.cols;
    const flat = grid2D.flat();

    // Cell bounds for an arbitrary iteration count, walking from the code's tokens.
    // For levels beyond the current code length we extend by re-encoding the pin.
    function boundsAtLevel(nIter) {
      let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
      // Encode the pin to nIter to get the cell path (raw, obfuscation-independent)
      let raw = '';
      if (typeof GeoCodec !== 'undefined' && GeoCodec.encodeHierarchical) {
        raw = GeoCodec.encodeHierarchical(currentCardCoord.lat, currentCardCoord.lon, grid2D, nIter);
      }
      const toks = GeoCodec.tokenizeCode(raw, flat);
      if (toks) {
        for (let i = 0; i < toks.length && i < nIter; i++) {
          const idx = flat.indexOf(toks[i]);
          if (idx < 0) break;
          const r = Math.floor(idx / cols), c = idx % cols;
          const b = GeoCodec.boundsForCell(rows, cols, r, c, latMin, latMax, lonMin, lonMax);
          latMin = b.latMin; latMax = b.latMax; lonMin = b.lonMin; lonMax = b.lonMax;
        }
      }
      return { latMin, latMax, lonMin, lonMax };
    }

    function dimsText(b) {
      const cLat = (b.latMin + b.latMax) / 2;
      const h = (b.latMax - b.latMin) * 111319.9;
      const w = (b.lonMax - b.lonMin) * 111319.9 * Math.cos(cLat * Math.PI / 180);
      return `${formatLength(w)} × ${formatLength(h)}`;
    }

    // Build the ladder: a window of levels around the current one.
    // Fixed-precision grids (e.g. ChromaCoord) have no +/- stepper, so a ladder
    // is misleading — show only the single level the card is locked to.
    const isFixedPrecision = gridDef.fixedIterations !== undefined;
    const maxIter = gridDef.maxIterations || (iterations + 2);
    const minIter = gridDef.minIterations || 1;
    const loadStart = isFixedPrecision ? iterations : Math.max(minIter, iterations - 3);
    const loadEnd = isFixedPrecision ? iterations : Math.min(maxIter, iterations + 2);
    const levels = [];
    for (let it = loadStart; it <= loadEnd; it++) {
      const b = boundsAtLevel(it);
      // Sample code at this level (display form, honouring current obfuscation)
      let sample = encodeCardCoordinate(gridKey, currentCardCoord.lat, currentCardCoord.lon, it);
      // ChromaCoord displays the colour-string spelling, not hex — match it here.
      if (gridDef.display === 'chroma' && typeof RGB111Lib !== 'undefined' && RGB111Lib.hexToColorString
          && /^[0-9A-Fa-f]{12}$/.test((sample || '').split('.')[0])) {
        sample = RGB111Lib.hexToColorString(sample.split('.')[0], 'ink', true);
      }
      levels.push({
        label: `${it} char${it === 1 ? '' : 's'}`,
        code: sample,
        dims: dimsText(b),
        here: it === iterations
      });
    }

    // Detail for the current level
    const cur = boundsAtLevel(iterations);
    const cLat = (cur.latMin + cur.latMax) / 2, cLon = (cur.lonMin + cur.lonMax) / 2;
    const heightM = (cur.latMax - cur.latMin) * 111319.9;
    const widthM = (cur.lonMax - cur.lonMin) * 111319.9 * Math.cos(cLat * Math.PI / 180);
    let errorM = null;
    if (typeof geodesic !== 'undefined' && geodesic.Geodesic) {
      errorM = geodesic.Geodesic.WGS84.Inverse(currentCardCoord.lat, currentCardCoord.lon, cLat, cLon).s12;
    }
    const totalCells = Math.pow(rows * cols, iterations);

    const detail = {
      corners: [[cur.latMax, cur.lonMin], [cur.latMax, cur.lonMax], [cur.latMin, cur.lonMax], [cur.latMin, cur.lonMin]],
      widthM, heightM,
      centroid: [cLat, cLon],
      errorM,
      coverage: isFinite(totalCells) ? totalCells : null,
      coverageLabel: `${iterations} iteration${iterations === 1 ? '' : 's'}`
    };

    if (typeof GISGrids !== 'undefined' && GISGrids.renderResolutionPopup) {
      // A chessboard PRESENTS this hex as a position: the hex is hierarchical (so
      // the +/− stepper refines the cell), but the board is not a visual hierarchy
      // — a finer code re-ranks the whole position rather than refining one corner.
      const chessHierNote = 'The underlying hex code is hierarchical — each character refines the cell, which is what the +/− stepper changes. The board itself isn\u2019t a visual hierarchy: it re-ranks as a whole, so a finer code redraws the whole position rather than refining one corner.';
      // RGB111 ChromaCoord: 16 cells, each a 3-bit RGB primary (8 colours), so
      // 48 bits total — NOT "256 colours / N cells". The generic fixed-precision
      // wording (rows*cols colours) is wrong for chroma, so give it its own note.
      const isChromaDisplay = (gridDef && gridDef.display === 'chroma') || presentDisplay === 'chroma';
      const chromaFixedNote = 'Fixed precision — 16 RGB111 cells, each one of 8 colours (3 bits), for 48 bits total. The whole swatch encodes the location at once; it isn\u2019t a hierarchy, so there\u2019s no +/− refinement.';
      const baseNote = isFixedPrecision
          ? (isChromaDisplay ? chromaFixedNote
             : 'Fixed precision — ' + (rows * cols) + ' colours, ' + iterations + ' cells. Each cell refines the location ' + (rows * cols) + '× (a ' + cols + '×' + rows + ' split).')
          : (presentDisplay === 'chessboard' ? chessHierNote
             : 'Hierarchical — each character refines the cell ' + (rows * cols) + '× (a ' + cols + '×' + rows + ' split).');
      GISGrids.renderResolutionPopup({
        title: gridDef.name,
        subtitle: isFixedPrecision ? 'cell size' : 'resolution levels',
        note: baseNote,
        uncertaintyLine: uncertaintyLine || null,
        levels,
        detail
      });
    }
  }
  
  /*
    Frame parameters for a link built here. A sky code and an Earth code are
    the same digits, so a link made while the sky is showing must say so, or
    the receiver lands on Earth with no error. Earth adds nothing, ever: absent
    frame means earth, so every existing link stays byte-identical. Mirrors
    getFrameShareParams() in index.html (the Output tab's share link).
  */
  function frameShareSuffix() {
    try {
      if (typeof AppState === 'undefined' || !AppState.get || typeof GeosonifySkyUrl === 'undefined') return '';
      const f = AppState.get('frame');
      if (!f || f.sphere !== 'sky') return '';
      const out = GeosonifySkyUrl.serialize(f.key, f.epoch || null);
      return Object.keys(out).map(k => '&' + k + '=' + encodeURIComponent(out[k])).join('');
    } catch (e) { return ''; }
  }

  /*
    Imagery for a link built here: ?basemap=<what is showing>, as every
    Output-tab link carries it (index.html basemapShareParams). Standard adds
    nothing; a sky link carries none (its frame says where it opens).
  */
  function basemapShareSuffix() {
    try {
      if (typeof AppState !== 'undefined' && AppState.get) {
        const f = AppState.get('frame');
        if (f && f.sphere === 'sky') return '';
      }
      const B = window.GeosonifyBasemap;
      const info = B && B.shareInfo ? B.shareInfo() : null;
      return (info && info.source) ? '&basemap=' + encodeURIComponent(info.source) : '';
    } catch (e) { return ''; }
  }
  function linkSuffix() { return frameShareSuffix() + basemapShareSuffix(); }

  // HEALPix-words link suffix per list (?hpw<suffix>[j]=). Same table as
  // index.html's HPW_LANG_BY_SUFFIX, read the other way.
  const HPW_SUFFIX = { english: 'en', spanish: 'es', french: 'fr', italian: 'it', portuguese: 'pt',
    czech: 'cs', german: 'de', japanese: 'ja', korean: 'ko',
    chinese_simplified: 'zhs', chinese_traditional: 'zht' };

  function shareURLOut(url) {
    if (navigator.share) {
      navigator.share({ title: 'Geosonify Location', url })
        .catch(() => navigator.clipboard.writeText(url).then(() => showToast('URL copied!')).catch(() => showToast('Copy failed')));
    } else {
      navigator.clipboard.writeText(url).then(() => showToast('URL copied!')).catch(() => showToast('Copy failed'));
    }
  }

  function shareCard(gridKey, code) {
    // HEALPix words: a point link in the card's own list, ?hpwen=words.NNN
    // (j = obfuscated). Without this branch the words fell through to the raw
    // fallback below and produced ?r=nice-barely-parrot-need.091, which cannot
    // be opened.
    {
      const wd = CARD_GRIDS[gridKey];
      const sfx = wd && wd.hpwords ? HPW_SUFFIX[wd.hpwords] : null;
      if (sfx) {
        const base = window.location.origin + window.location.pathname;
        shareURLOut(`${base}?hpw${sfx}${obfuscated ? 'j' : ''}=${encodeURIComponent(code)}${linkSuffix()}`);
        return;
      }
    }
    // Presentation cards share AS THEMSELVES, exactly as the main app's share
    // link does (index.html getURLParamForActiveCard + withChessFEN), so the link
    // opens the board or swatch rather than the sibling hex card. Before this the
    // loop below resolved them to the sibling and shared ?h= / ?hphex=.
    //   Chessboard          ?fen=<FEN placement>    obfuscated ?feno=
    //   HEALPix Chessboard  ?hpfen=<FEN placement>  obfuscated ?hpfenj= (obf-v2)
    //   HEALPix ChromaCoord ?hpc=<hex>              obfuscated ?hpcj=   (the decoder takes hex or ink)
    {
      const pd = CARD_GRIDS[gridKey];
      const base = window.location.origin + window.location.pathname;
      if (pd && pd.display === 'chessboard' && typeof ChessboardLib !== 'undefined') {
        const hp = pd.chessOf === 'hphex';
        try {
          const fen = ChessboardLib.toFEN(String(code).split('@')[0], pd.chessFormat || (hp ? 'healpix' : 'standard'));
          if (fen) {
            const param = (hp ? 'hpfen' : 'fen') + (obfuscated ? (hp ? 'j' : 'o') : '');
            // A FEN is query-safe as it stands ('/' and digits and letters), and
            // keeping the slashes is what makes the link read as a chess position.
            shareURLOut(`${base}?${param}=${fen}${linkSuffix()}`);
            return;
          }
        } catch (e) { /* not a board this family can hold: fall through to the sibling's link */ }
      }
      if (pd && pd.display === 'chroma' && pd.chromaOf) {
        shareURLOut(`${base}?${obfuscated ? 'hpcj' : 'hpc'}=${encodeURIComponent(code)}${linkSuffix()}`);
        return;
      }
    }

    // GIS reference cards: the code is itself a portable, universal location
    // reference (that's the point of these standards), so share/copy the code.
    const gd = CARD_GRIDS[gridKey];
    // Except a keyed H3 or rHEALPix code: it is still a valid cell, but the
    // wrong one for anyone without the passphrase, so it goes as a link that
    // asks for the passphrase (&pass), never as a bare code.
    if (gd && gd.gis && passphrase && gisKeyable(gd)) {
      if (/—/.test(code)) { showToast('This passphrase can’t key this card'); return; }
      const base = window.location.origin + window.location.pathname;
      const jf = (obfuscated && gisObfuscable(gd)) ? 'j' : '';
      shareURLOut(`${base}?${gd.gis}${jf}=${encodeURIComponent(code)}&pass${linkSuffix()}`);
      return;
    }
    // An obfuscated rHEALPix code is likewise a valid cell, but the wrong one
    // for anyone reading it as plain: it goes as a link with the j flag.
    if (gd && gd.gis && obfuscated && gisObfuscable(gd)) {
      if (/—/.test(code)) { showToast('Obfuscation isn’t available for this card here'); return; }
      const base = window.location.origin + window.location.pathname;
      shareURLOut(`${base}?${gd.gis}j=${encodeURIComponent(code)}${linkSuffix()}`);
      return;
    }
    if (gd && gd.gis) {
      const label = `${gd.name}: ${code}`;
      if (navigator.share) {
        navigator.share({ title: 'Geosonify Location', text: label })
          .catch(() => navigator.clipboard.writeText(code).then(() => showToast('Code copied!')).catch(() => showToast('Copy failed')));
      } else {
        navigator.clipboard.writeText(code).then(() => showToast('Code copied!')).catch(() => showToast('Copy failed'));
      }
      return;
    }
    // QR-URL card: share the actual Geosonify URL (the whole point of this card)
    if (gridKey === 'qrurl' && typeof BarcodeLib !== 'undefined') {
      const shareURL = BarcodeLib.buildGeosonifyURL(code, null, obfuscated);
      if (navigator.share) {
        navigator.share({ title: 'Geosonify Location', url: shareURL }).catch(() => {
          navigator.clipboard.writeText(shareURL).then(() => showToast('URL copied!')).catch(() => showToast('Copy failed'));
        });
      } else {
        navigator.clipboard.writeText(shareURL).then(() => showToast('URL copied!')).catch(() => showToast('Copy failed'));
      }
      return;
    }

    const prefixMap = {
      alphanumeric: 'a', emoji: 'e', hexbyte: 'h', chromacoord: 'c',
      music: 'm', nato: 'n', bip39english: 'bip', base64: 'b64',
      bip39spanish: 'bipes', bip39french: 'bipfr', bip39italian: 'bipit',
      bip39portuguese: 'bippt', bip39czech: 'bipcs', bip39japanese: 'bipja',
      bip39korean: 'bipko', bip39chinesesimplified: 'bipzhs', bip39chinesetraditional: 'bipzht',
      // Scale cards. This map is SEPARATE from index.html's GRID_TO_URL_PARAM
      // and drives the per-card share button; without these entries a scale
      // card fell through to the raw 'r' fallback below and produced a link
      // that could not be decoded.
      ...(typeof GeoScales !== 'undefined'
        ? Object.fromEntries(Object.entries(GeoScales.paramMap()).map(function (e) { return [e[1], e[0]]; }))
        : {}),
      qrhex: 'h', datamatrix: 'h'  // barcode hex cards use hexbyte param
    };
    // Chess AND Chroma cards are a PRESENTATION of a sibling's code (chessOf /
    // chromaOf), so they share with the SIBLING's param, not raw. chessboard→hexbyte
    // ('h'); hpchessboard→hphex; chromacoord→hexbyte; hpchromacoord→hphex (HEALPix).
    // Resolve the sibling recursively through whichever presentation link exists.
    // (hpchromacoord used chromaOf:'hphex' but only chessOf was followed here, so it
    // missed the HEALPix branch below and fell through to prefix='r' → ?r=<hphex>.)
    let prefixKey = gridKey;
    {
      // presentationOf() also resolves the Suggested music card to the scale
      // card that won, so its link carries that scale's own param.
      let g = CARD_GRIDS[gridKey], guard = 0;
      while (g && presentationOf(g) && guard++ < 4) {
        prefixKey = presentationOf(g);
        g = CARD_GRIDS[prefixKey];
      }
    }

    // HEALPix-backed card (e.g. hphex itself, or hpchessboard via chessOf→hphex):
    // share exactly as the main app does — the param IS the healpix key, with the
    // 'o' obfuscation flag, and an "@k" order suffix appended when the code's length
    // alone can't recover the order (hphex/hp64 left-pad on packing). Mirrors
    // index.html's getURLParamForActiveCard + withHealpixOrder so the URL decodes.
    const sibDef = CARD_GRIDS[prefixKey];
    if (sibDef && sibDef.healpix) {
      let hp = sibDef.healpix;                 // 'hphex' | 'hpquad' | 'hp64'
      let value = code;
      try {
        if ((hp === 'hphex' || hp === 'hp64') &&
            typeof value === 'string' &&
            value.indexOf('@') === -1 && value.indexOf('~') === -1 && value.indexOf(',') === -1) {
          const k = cardState.iterations[prefixKey] ||
                    cardState.iterations[gridKey] ||
                    (CARD_GRIDS[prefixKey] && CARD_GRIDS[prefixKey].defaultIterations);
          if (k && typeof HealpixGrids !== 'undefined' && HealpixGrids.inferOrder &&
              HealpixGrids.inferOrder(hp, value) !== k) {
            value = value + '@' + k;           // append only when ambiguous
          }
        }
      } catch (e) {}
      // Obfuscated HEALPix codes are healpix-obf-v2, whose flag is 'j' (as in
      // index.html). 'o' means the legacy v1 obfuscation and is decode-only: a
      // v2 code sent as ?hphexo= decoded, without error, to a different place.
      let hpPrefix = hp + (obfuscated ? 'j' : '');
      const hpBase = window.location.origin + window.location.pathname;
      const hpURL = `${hpBase}?${hpPrefix}=${encodeURIComponent(value)}${linkSuffix()}`;
      if (navigator.share) {
        navigator.share({ title: 'Geosonify Location', url: hpURL })
          .catch(() => navigator.clipboard.writeText(hpURL).then(() => showToast('URL copied!')).catch(() => showToast('Copy failed')));
      } else {
        navigator.clipboard.writeText(hpURL).then(() => showToast('URL copied!')).catch(() => showToast('Copy failed'));
      }
      return;
    }

    let prefix = prefixMap[prefixKey];
    if (!prefix) {
      // Custom grid — use z.GridName format
      const gridDef = CARD_GRIDS[gridKey];
      if (gridDef && gridDef.isCustom && gridDef.name) {
        const safeName = gridDef.name.replace(/[^a-zA-Z0-9_\-]/g, '_');
        prefix = 'z.' + safeName;
        const flags = (obfuscated ? 'o' : '');
        if (flags) prefix = prefix + '.' + flags;
      } else {
        prefix = 'r'; // fallback to raw
      }
    } else {
      if (obfuscated) prefix = prefix + 'o';
    }
    
    const baseURL = window.location.origin + window.location.pathname;
    const shareURL = `${baseURL}?${prefix}=${encodeURIComponent(code)}${linkSuffix()}`;
    
    if (navigator.share) {
      navigator.share({
        title: 'Geosonify Location',
        url: shareURL
      }).catch(() => {
        navigator.clipboard.writeText(shareURL).then(() => {
          showToast('URL copied!');
        }).catch(() => {
          showToast('Copy failed');
        });
      });
    } else {
      navigator.clipboard.writeText(shareURL).then(() => {
        showToast('URL copied!');
      }).catch(() => {
        showToast('Copy failed');
      });
    }
  }
  
  function showEditCodeModal(gridKey, currentCode) {
    // Suggested music card: pin the dialog to the scale that is winning NOW,
    // for the dialog's whole life. Otherwise the decode would use whatever
    // scale wins at the moment Decode is pressed — and a code pasted from a
    // different scale with an overlapping alphabet (Ionian vs C major, say)
    // would decode to a plausible wrong place instead of failing.
    let pinnedNote = '';
    if (CARD_GRIDS[gridKey] && CARD_GRIDS[gridKey].suggestScale) {
      gridKey = suggestedTargetKey();
      const nm = CARD_GRIDS[gridKey] ? CARD_GRIDS[gridKey].name : gridKey;
      pinnedNote = '<p style="margin:0 0 10px;font-size:13px;color:#555;">Decodes as <strong>' + nm +
        '</strong>, the scale suggested here. A code from another scale belongs in that scale\u2019s own card.</p>';
    }
    // GIS reference grids (Plus Codes, MGRS, UTM, …) have their own engine
    // with no grid-shuffle or obfuscation. Deobfuscate / Enter Passphrase
    // are meaningless there and would imply a false sense of security, so
    // they're hidden for GIS cards — except Enter Passphrase on H3 and
    // rHEALPix, which take one (gis-pass-v1).
    const _gd = CARD_GRIDS[gridKey];
    const isGis = !!(_gd && _gd.gis);
    const noDeobf = isGis && !gisObfuscable(_gd);
    const noPassBtn = isGis && !gisKeyable(_gd);
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px;';
    // For ChromaCoord, pre-fill the editable field with the colour-string
    // spelling the user sees on the card (they can also paste hex — decode
    // accepts either).
    let prefillCode = currentCode;
    if (_gd && _gd.display === 'chroma' && typeof RGB111Lib !== 'undefined' && RGB111Lib.hexToColorString) {
      const hexOnly = (currentCode || '').toString().split('.')[0];
      if (/^[0-9A-Fa-f]{12}$/.test(hexOnly)) prefillCode = RGB111Lib.hexToColorString(hexOnly, 'ink');
    }
    
    const dialog = document.createElement('div');
    dialog.style.cssText = 'background:white;border-radius:12px;padding:20px;max-width:90vw;width:360px;';
    dialog.innerHTML = `
      <h3 style="margin:0 0 12px;font-size:18px;">Edit Code</h3>
      ${pinnedNote}
      <input type="text" id="editCodeInput" value="${prefillCode}" style="width:100%;padding:10px;font-size:16px;font-family:'SF Mono',monospace;border:1px solid #ccc;border-radius:8px;box-sizing:border-box;">
      <div style="display:flex;gap:8px;margin-top:12px;">
        <button id="decodeBtn" style="flex:1;padding:10px;border-radius:8px;border:1px solid #007AFF;background:#007AFF;color:white;font-size:15px;cursor:pointer;">Decode</button>
        ${noDeobf ? '' : '<button id="deobfuscateBtn" style="flex:1;padding:10px;border-radius:8px;border:1px solid #5856D6;background:#5856D6;color:white;font-size:15px;cursor:pointer;">Deobfuscate</button>'}
      </div>
      ${noPassBtn ? '' : '<button id="passphraseDecodeBtn" style="width:100%;padding:10px;margin-top:8px;border-radius:8px;border:1px solid #FF9500;background:#FF9500;color:white;font-size:15px;cursor:pointer;">🔑 Enter Passphrase</button>'}
      <button id="cancelEditBtn" style="width:100%;padding:10px;margin-top:8px;border-radius:8px;border:1px solid #ccc;background:#f5f5f5;font-size:15px;cursor:pointer;">Cancel</button>
    `;
    modal.appendChild(dialog);
    document.body.appendChild(modal);
    
    const input = dialog.querySelector('#editCodeInput');
    input.select();
    
    dialog.querySelector('#cancelEditBtn').onclick = () => modal.remove();
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    
    const passphraseDecodeBtnEl = dialog.querySelector('#passphraseDecodeBtn');
    if (passphraseDecodeBtnEl) passphraseDecodeBtnEl.onclick = () => {
      const code = input.value.trim();
      if (!code) return;
      modal.remove();
      showPassphraseDecodeModal(gridKey, code);
    };
    
    dialog.querySelector('#decodeBtn').onclick = () => {
      let code = input.value.trim();
      if (!code) return;
      // A grouped code (thp-9da-hrg) is the same code: strip the grouping
      // here, before provenance counts its characters as precision.
      code = normaliseGroupedInput(CARD_GRIDS[gridKey], code);
      // Music codes use comma-delimited, prefix-ambiguous tokens (F, FG, FGB…);
      // a trailing comma closes off the final token. Normalize so the user
      // doesn't have to remember to type it.
      if (CARD_GRIDS[gridKey]?.display === 'music') code = code.replace(/,\s*$/, '') + ',';
      // ChromaCoord accepts its colour-string spelling (slash or ink form) as
      // well as raw hex; convert to hex before decoding.
      if (CARD_GRIDS[gridKey]?.display === 'chroma' && typeof RGB111Lib !== 'undefined'
          && RGB111Lib.looksLikeColorString(code)) {
        const h = RGB111Lib.colorStringToHex(code);
        if (h) code = h;
      }
      const result = decodeCardCode(gridKey, code, false);
      if (result) {
        if (callbacks.onUserInteraction) callbacks.onUserInteraction();
        setCoordinate(result[0], result[1]);
        // Stamp provenance FROM the pasted code (must run after setCoordinate, whose
        // onCoordChange bridge would otherwise overwrite it with typed-precision).
        // In Match mode this also re-runs Match against the code's precision.
        stampDecodedProvenance(gridKey, code, result[0], result[1]);
        const map = callbacks.getMap ? callbacks.getMap() : null;
        if (map) map.panTo([result[0], result[1]]);
        modal.remove();
        
        // Show checksum validation if applicable
        if (result.checksumValid === true) {
          showToast('✓ Checksum valid!', 'success');
        } else if (result.checksumValid === false) {
          showToast('✗ Invalid checksum!', 'error');
        }
        
        showDecodeBanner(gridKey, code, result[0], result[1]);
      } else {
        showToast('Invalid code');
      }
    };
    
    const deobfuscateBtnEl = dialog.querySelector('#deobfuscateBtn');
    if (deobfuscateBtnEl) deobfuscateBtnEl.onclick = () => {
      let code = input.value.trim();
      if (!code) return;
      if (CARD_GRIDS[gridKey]?.display === 'music') code = code.replace(/,\s*$/, '') + ',';
      if (CARD_GRIDS[gridKey]?.display === 'chroma' && typeof RGB111Lib !== 'undefined'
          && RGB111Lib.looksLikeColorString(code)) {
        const h = RGB111Lib.colorStringToHex(code);
        if (h) code = h;
      }
      const result = decodeCardCode(gridKey, code, true);
      if (result) {
        if (callbacks.onUserInteraction) callbacks.onUserInteraction();
        setCoordinate(result[0], result[1]);
        stampDecodedProvenance(gridKey, code, result[0], result[1]);
        const map = callbacks.getMap ? callbacks.getMap() : null;
        if (map) map.panTo([result[0], result[1]]);
        modal.remove();
        
        // Show checksum validation if applicable
        if (result.checksumValid === true) {
          showToast('✓ Checksum valid!', 'success');
        } else if (result.checksumValid === false) {
          showToast('✗ Invalid checksum!', 'error');
        }
        
        showDecodeBanner(gridKey, code, result[0], result[1]);
      } else {
        showToast('Invalid code');
      }
    };
  }
  
  /*
    opts (all optional, from a code link's decode banner):
      obf        the obfuscation the link declared (true | 'v1' | false). Without
                 it the code is decoded unobfuscated, as it always has been for a
                 typed code; with it an obfuscated link (?oa=, ?hpwenj=, ?hpchso=)
                 is re-decoded the way it was sent.
      hideSwitch hide "Switch to …" (HEALPix links: the param names the variant)
      onDecoded  (lat, lon) after a successful re-decode (index.html offers
                 directions here for a &nav link)
  */
  function showPassphraseDecodeModal(gridKey, code, opts = {}) {
    const tildeIdx = code.indexOf('~');
    const hasTilde = tildeIdx > 0;
    const centroidCode = hasTilde ? code.substring(0, tildeIdx) : code;
    const shapeSuffix = hasTilde ? code.substring(tildeIdx) : '';
    // Detect ALL delta path formats (not just fixed-width d5=)
    const suffixAfterTilde = hasTilde ? code.substring(tildeIdx + 1) : '';
    const isDeltaFixedWidth = /^d\d=/.test(suffixAfterTilde);
    const isGearChange = /^d+[0-9A-Fa-f]/.test(suffixAfterTilde) && !suffixAfterTilde.includes('=');
    const hasMultipleTildes = (shapeSuffix.match(/~/g) || []).length > 1;
    const isDeltaPath = isDeltaFixedWidth || isGearChange || hasMultipleTildes;
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px;';
    
    const dialog = document.createElement('div');
    dialog.style.cssText = 'background:white;border-radius:12px;padding:20px;max-width:90vw;width:360px;';
    dialog.innerHTML = `
      <h3 style="margin:0 0 12px;font-size:18px;">Decode with Passphrase</h3>
      <p style="font-size:14px;color:#666;margin:0 0 12px;">Code: <code style="font-family:monospace;background:#f0f0f0;padding:2px 6px;border-radius:4px;">${centroidCode.length > 20 ? centroidCode.substring(0, 20) + '...' : centroidCode}</code></p>
      <input type="text" id="passphraseDecodeInput" placeholder="Enter passphrase..." style="width:100%;padding:10px;font-size:16px;border:1px solid #ccc;border-radius:8px;box-sizing:border-box;margin-bottom:12px;">
      <button id="decodeWithPassBtn" style="width:100%;padding:10px;border-radius:8px;border:1px solid #FF9500;background:#FF9500;color:white;font-size:15px;cursor:pointer;">Decode</button>
      <button id="cancelPassBtn" style="width:100%;padding:10px;margin-top:8px;border-radius:8px;border:1px solid #ccc;background:#f5f5f5;font-size:15px;cursor:pointer;">Cancel</button>
    `;
    modal.appendChild(dialog);
    document.body.appendChild(modal);
    
    const input = dialog.querySelector('#passphraseDecodeInput');
    input.focus();
    
    dialog.querySelector('#cancelPassBtn').onclick = () => modal.remove();
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    
    dialog.querySelector('#decodeWithPassBtn').onclick = () => {
      const tempPassphrase = input.value;
      
      const oldPassphrase = passphrase;
      passphrase = tempPassphrase;
      clearGridCache();
      
      const result = decodeCardCode(gridKey, centroidCode, opts.obf !== undefined ? opts.obf : false);
      
      if (result) {
        if (callbacks.onUserInteraction) callbacks.onUserInteraction();
        setCoordinate(result[0], result[1]);
        updatePassphraseUI();
        
        if (hasTilde) {
          const redrawInput = document.getElementById('redrawString');
          if (redrawInput) {
            if (isDeltaPath) {
              redrawInput.value = code;
            } else {
              const rawCentroid = `${result[0].toFixed(6)},${result[1].toFixed(6)}`;
              redrawInput.value = rawCentroid + shapeSuffix;
            }
            if (typeof redrawFromString === 'function') {
              redrawFromString();
            }
            if (typeof switchToTab === 'function') {
              switchToTab('output');
            }
          }
        } else {
          const map = callbacks.getMap ? callbacks.getMap() : null;
          if (map) map.panTo([result[0], result[1]]);
        }
        modal.remove();
        showDecodeBanner(gridKey, code, result[0], result[1], opts);
        if (typeof opts.onDecoded === 'function' && !hasTilde) {
          try { opts.onDecoded(result[0], result[1]); } catch (e) {}
        }
      } else {
        passphrase = oldPassphrase;
        clearGridCache();
        showToast('Decode failed - check code format');
      }
    };
  }
  
  function showDecodeBanner(gridKey = null, code = null, decodedLat = null, decodedLon = null, opts = {}) {
    opts = opts || {};
    document.querySelectorAll('.decode-banner').forEach(b => b.remove());
    
    const banner = document.createElement('div');
    banner.className = 'decode-banner';
    
    const switchBtnText = obfuscated ? 'Switch to Hierarchical' : 'Switch to Obfuscated';
    
    // Show coordinates if available, with Open in Maps button
    const hasCoords = decodedLat !== null && decodedLon !== null;
    const coordsHtml = hasCoords 
      ? `<span style="font-family:monospace;font-size:12px;opacity:0.8;">${decodedLat.toFixed(6)}, ${decodedLon.toFixed(6)}</span>
         <button class="open-maps-btn" style="background:#34C759;border:none;color:white;font-size:14px;cursor:pointer;padding:4px 10px;border-radius:12px;margin-left:6px;display:inline-flex;align-items:center;gap:5px;">${ICONS.map}<span>Maps</span></button>`
      : `<span style="display:inline-flex;align-items:center;gap:4px;">${ICONS.pin}<span>Not where you expected? </span></span>`;
    
    banner.innerHTML = `
      ${coordsHtml}
      <button class="try-passphrase-btn" style="background:#FF9500;border:none;color:white;font-size:14px;cursor:pointer;padding:4px 10px;border-radius:12px;margin-left:6px;">Try passphrase</button>
      ${opts.hideSwitch ? '' : `<button class="switch-mode-btn" style="background:#5856D6;border:none;color:white;font-size:14px;cursor:pointer;padding:4px 10px;border-radius:12px;margin-left:6px;">${switchBtnText}</button>`}
      <button class="close-btn" style="background:none;border:none;color:white;font-size:18px;cursor:pointer;margin-left:10px;">×</button>
    `;
    banner.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.85);color:white;padding:10px 16px;border-radius:20px;font-size:14px;z-index:1500;display:flex;align-items:center;flex-wrap:wrap;gap:6px;justify-content:center;';
    
    banner.querySelector('.close-btn').onclick = () => banner.remove();
    
    // Open in Maps button handler
    const openMapsBtn = banner.querySelector('.open-maps-btn');
    if (openMapsBtn && hasCoords) {
      openMapsBtn.onclick = () => {
        openInMaps(decodedLat, decodedLon, 'Decoded Location');
      };
    }
    
    const switchBtn = banner.querySelector('.switch-mode-btn');
    if (switchBtn) switchBtn.onclick = () => {
      banner.remove();
      obfuscated = !obfuscated;
      const obfBtn = document.getElementById('obfuscateBtn');
      if (obfBtn) obfBtn.textContent = obfuscated ? '🔀 Obfuscated' : '🔀 Hierarchical';
      const obfWarning = document.getElementById('obfWarning');
      if (obfWarning) obfWarning.style.display = obfuscated ? 'block' : 'none';
      
      if (gridKey && code) {
        // Parse the code to find centroid vs shape suffix
        const tildeIdx = code.indexOf('~');
        const hasTilde = tildeIdx > 0;
        const centroidCode = hasTilde ? code.substring(0, tildeIdx) : code;
        
        const result = decodeCardCode(gridKey, centroidCode, obfuscated);
        if (result) {
          setCoordinate(result[0], result[1]);
          showToast(obfuscated ? 'Decoded as obfuscated' : 'Decoded as hierarchical');
          
          if (hasTilde) {
            // Re-decode the full shape (centroid + deltas)
            const redrawInput = document.getElementById('redrawString');
            if (redrawInput) {
              redrawInput.value = code;
              if (typeof redrawFromString === 'function') {
                redrawFromString();
              }
              if (typeof switchToTab === 'function') {
                switchToTab('output');
              }
            }
          } else {
            const map = callbacks.getMap ? callbacks.getMap() : null;
            if (map) map.setView([result[0], result[1]], 16, { animate: true });
          }
          // A link's declared obfuscation follows the switch from here on.
          showDecodeBanner(gridKey, code, result[0], result[1],
            opts.obf !== undefined ? Object.assign({}, opts, { obf: obfuscated }) : opts);
        }
      }
    };
    
    banner.querySelector('.try-passphrase-btn').onclick = () => {
      banner.remove();
      if (gridKey && code) {
        showPassphraseDecodeModal(gridKey, code, opts);
      } else {
        const passphraseModal = document.getElementById('passphraseModal');
        if (passphraseModal) {
          passphraseModal.classList.add('show');
          const passphraseInput = document.getElementById('passphraseInput');
          if (passphraseInput) passphraseInput.focus();
        }
      }
    };
    
    banner.dataset.gridKey = gridKey || '';
    banner.dataset.code = code || '';
    
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 12000);  // Extended to 12s since it now has useful actions
  }
  
  /*
    "+ Add Mode" picker, in views.

    The flat list grew past forty entries (scales, GIS schemes, two generations
    of word cards), so it now opens on the everyday cards with sub-menus for the
    families people go looking for on purpose. Each sub-menu has a Back button.

    Grouping reads each definition's own flags, never a list of keys, so a new
    scale, GIS scheme or legacy grid files itself:
      music  : display === 'music'  (the C-major card, Suggested, every scale_*)
      gis    : def.gis               (external standards; no privacy features)
      legacy : def.prefixLength      (the original 45x45 BIP39 cards; decodable
                                      forever, superseded by the HEALPix words)
    Everything else is on the main view. Selection behaviour is unchanged.
  */
  const ADD_MODE_GROUPS = [
    { id: 'music',  title: 'Music',  blurb: 'Scales, modes and the suggested scale',
      test: def => def.display === 'music' },
    { id: 'gis',    title: 'GIS',    blurb: 'Plus Codes, MGRS, UTM, national grids',
      test: def => !!def.gis },
    { id: 'legacy', title: 'Legacy', blurb: 'Original BIP39 word grids (still decode)',
      test: def => !!def.prefixLength }
  ];
  function addModeGroupOf(def) {
    for (const g of ADD_MODE_GROUPS) { if (g.test(def)) return g.id; }
    return 'main';
  }

  function showAddFormatModal() {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.8);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px;';
    
    const panel = document.createElement('div');
    panel.style.cssText = 'background:#1c1c1e;border-radius:16px;padding:20px;max-width:320px;width:100%;max-height:80vh;overflow-y:auto;';
    modal.appendChild(panel);
    document.body.appendChild(modal);

    const TAG = t => ' <span style="font-size:11px;opacity:0.5;">(' + t + ')</span>';

    // The cards the picker can offer at all, in CARD_GRIDS order.
    function offerable() {
      const out = [];
      Object.entries(CARD_GRIDS).forEach(([key, def]) => {
        /*
          `!def.sky` was the missing clause. Sky-only cards (RA/Dec, IAU
          designation, MOC, NUNIQ, Sky neighbours) carry no `grid`, no `gis`, no
          `healpix` and no presentation sibling — their value comes from a
          formatter, not a vocabulary array — so every one of them was filtered
          out of this list and could never be enabled. Registration was working;
          the picker simply never showed them.
        */
        if ((!def.grid && !def.gis && !def.healpix && !def.hpwords && !def.sky && !presentationOf(def)) || def.deprecated) return;
        /*
          And only offer what the CURRENT frame can actually display. Enabling a
          card here that the frame gate then hides would look like the toggle was
          broken. GeosonifySkyFrames.worksIn() answers from each definition's own
          capability, so this needs no list. Absent module: everything is offered,
          which is the pre-sky behaviour.
        */
        if (typeof GeosonifySkyFrames !== 'undefined' &&
            !GeosonifySkyFrames.worksIn(key)) return;
        out.push([key, def]);
      });
      return out;
    }

    function optionHtml(key, def, inGroup) {
      const isVisible = cardState.visible.includes(key);
      const isCustom = !!def.isCustom;
      const isGis = !!def.gis;
      const isHealpix = !!def.healpix;
      const isChess = !!def.chessOf;
      // A presentation card backed by an hphex sibling (the HEALPix ChromaCoord)
      // reads as HEALPix to the user; tag it that way, not "(Chess)".
      const isHpPresentation = !isChess && def.chromaOf === 'hphex';
      const isMusic = def.display === 'music';
      const isSky = !!def.sky;
      // Inside a sub-menu the family tag is the heading, so it is not repeated.
      const tag = def.hpwords ? TAG('HEALPix')
                : def.prefixLength ? (inGroup ? '' : TAG('legacy'))
                : isCustom ? TAG('custom')
                : isSky ? TAG('Sky')
                : isGis ? (inGroup ? '' : TAG('GIS'))
                : isChess ? (def.chessOf === 'hphex' ? TAG('HEALPix') : TAG('Chess'))
                : (isHealpix || isHpPresentation) ? TAG('HEALPix')
                : isMusic ? (inGroup ? '' : TAG('Music')) : '';
      const label = (def.listName || def.name) + tag;
      return `
        <div class="format-option" data-key="${key}" style="display:flex;align-items:center;justify-content:space-between;padding:12px;margin:4px 0;background:${isVisible ? 'rgba(0,255,255,0.1)' : 'rgba(255,255,255,0.05)'};border-radius:8px;cursor:pointer;border:1px solid ${isVisible ? 'rgba(0,255,255,0.3)' : 'transparent'};">
          <span style="color:white;">${label}</span>
          <span style="display:flex;align-items:center;gap:8px;">
            ${isCustom ? `<span class="custom-delete-btn" data-key="${key}" style="color:#dc3545;font-size:18px;padding:0 4px;cursor:pointer;" title="Delete custom grid">×</span>` : ''}
            <span class="vis-indicator" style="color:${isVisible ? 'cyan' : '#666'};">${isVisible ? '✓' : ''}</span>
          </span>
        </div>`;
    }

    function render(view) {
      const all = offerable();
      const group = ADD_MODE_GROUPS.find(g => g.id === view) || null;
      let html = '';
      if (group) {
        html += `<button class="addmode-back" type="button" style="display:flex;align-items:center;gap:6px;background:none;border:none;color:cyan;font-size:15px;padding:0 0 12px;cursor:pointer;">‹ Back</button>`;
        html += `<div style="font-size:18px;font-weight:600;margin-bottom:4px;color:white;">${group.title}</div>`;
        html += `<div style="font-size:13px;color:#888;margin-bottom:12px;">${group.blurb}</div>`;
        all.filter(([, d]) => addModeGroupOf(d) === group.id)
           .forEach(([k, d]) => { html += optionHtml(k, d, true); });
      } else {
        html += '<div style="font-size:18px;font-weight:600;margin-bottom:16px;color:white;">Add Mode</div>';
        html += '<div style="font-size:13px;color:#888;margin-bottom:12px;">Select formats to display:</div>';
        all.filter(([, d]) => addModeGroupOf(d) === 'main')
           .forEach(([k, d]) => { html += optionHtml(k, d, false); });
        // Sub-menu rows: only for families that have something to offer here
        // (in Sky, for example, GIS offers nothing and its row is left out).
        ADD_MODE_GROUPS.forEach(g => {
          const members = all.filter(([, d]) => addModeGroupOf(d) === g.id);
          if (!members.length) return;
          const on = members.filter(([k]) => cardState.visible.includes(k)).length;
          html += `
        <div class="addmode-group" data-group="${g.id}" style="display:flex;align-items:center;justify-content:space-between;padding:12px;margin:4px 0;background:rgba(255,255,255,0.05);border-radius:8px;cursor:pointer;border:1px solid rgba(255,255,255,0.12);">
          <span style="color:white;">${g.title}<span style="display:block;font-size:11px;color:#888;margin-top:2px;">${g.blurb}</span></span>
          <span style="display:flex;align-items:center;gap:8px;color:#888;font-size:13px;white-space:nowrap;">${on ? `<span style="color:cyan;">${on} on</span>` : ''}<span style="font-size:20px;line-height:1;">›</span></span>
        </div>`;
        });
      }
      html += '<button id="closeAddFormat" style="width:100%;margin-top:16px;padding:12px;border-radius:8px;border:none;background:#333;color:white;font-size:15px;cursor:pointer;">Done</button>';
      panel.innerHTML = html;
      panel.scrollTop = 0;
      bind(view);
    }

    function bind(view) {
      panel.querySelectorAll('.format-option').forEach(opt => {
        opt.onclick = (e) => {
          // Don't toggle visibility if clicking the delete button
          if (e.target.classList.contains('custom-delete-btn')) return;
          
          const key = opt.dataset.key;
          const isVisible = cardState.visible.includes(key);
          const visInd = opt.querySelector('.vis-indicator');
          if (isVisible) {
            cardState.visible = cardState.visible.filter(k => k !== key);
            opt.style.background = 'rgba(255,255,255,0.05)';
            opt.style.borderColor = 'transparent';
            if (visInd) { visInd.textContent = ''; visInd.style.color = '#666'; }
          } else {
            cardState.visible.push(key);
            /*
              renderCards() iterates cardState.ORDER and filters by visible, so a
              key absent from order can be ticked here and still never render —
              which is exactly how it looks: the checkmark appears, the deck does
              not change. Every register* function above pushes to order for this
              reason; this is the backstop for any that forgets.
            */
            if (!cardState.order.includes(key)) cardState.order.push(key);
            opt.style.background = 'rgba(0,255,255,0.1)';
            opt.style.borderColor = 'rgba(0,255,255,0.3)';
            if (visInd) { visInd.textContent = '✓'; visInd.style.color = 'cyan'; }
          }
          saveCardState();
          renderCards();
        };
      });

      panel.querySelectorAll('.addmode-group').forEach(row => {
        row.onclick = () => render(row.dataset.group);
      });
      const back = panel.querySelector('.addmode-back');
      if (back) back.onclick = () => render('main');
      
      // Custom grid delete buttons
      panel.querySelectorAll('.custom-delete-btn').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const key = btn.dataset.key;
          const def = CARD_GRIDS[key];
          if (!def) return;
          if (confirm('Delete custom grid "' + def.name + '"?')) {
            // Use CardRenderer's own unregisterGrid to clean everything up
            CardRenderer.unregisterGrid(key);
            // Also remove from CustomGridLoader's localStorage if available
            if (typeof CustomGridLoader !== 'undefined' && CustomGridLoader.unregisterGrid) {
              CustomGridLoader.unregisterGrid(key);
            }
            // Remove the option from the modal
            const optEl = btn.closest('.format-option');
            if (optEl) optEl.remove();
            showToast('"' + def.name + '" removed');
          }
        };
      });
      
      panel.querySelector('#closeAddFormat').onclick = () => modal.remove();
    }

    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    render('main');
  }
  
  // Decode a chess board (FEN placement field OR the ASCII board form) back to its hex code,
  // then move the map to the decoded coordinate. Uses ChessboardLib.scan, which verifies the
  // board is in the encoder's image (re-encode match) — a hand-edited/illegal board is rejected
  // as "not a valid card" rather than silently mis-read (the scanner caveat from the handover).
  function showChessDecodeModal(gridKey, seedText) {
    const gridDef = CARD_GRIDS[gridKey];
    const fmt = gridDef.chessFormat || 'standard';
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;';
    modal.innerHTML = `
      <div style="background:var(--paper,#fff);color:#222;border-radius:14px;padding:20px;max-width:480px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,0.4);">
        <div style="font-weight:600;margin-bottom:6px;">Decode a ${gridDef.name}</div>
        <div style="font-size:13px;color:#666;margin-bottom:12px;">Paste a FEN placement field or an ASCII board. It will be checked and decoded to its location.</div>
        <textarea id="chessDecodeIn" rows="6" placeholder="e.g. 3R4/2p2pq1/... or the ASCII board" style="width:100%;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;padding:10px;border:1px solid #ccc;border-radius:8px;box-sizing:border-box;resize:vertical;"></textarea>
        <div id="chessDecodeMsg" style="font-size:13px;margin-top:10px;min-height:18px;"></div>
        <div style="margin-top:14px;display:flex;gap:10px;justify-content:flex-end;">
          <button id="chessDecodeCancel" style="padding:10px 18px;border-radius:9px;border:1px solid #ccc;background:#f4f4f4;font-size:14px;cursor:pointer;">Cancel</button>
          <button id="chessDecodeGo" style="padding:10px 18px;border-radius:9px;border:none;background:#2b6;color:white;font-size:14px;cursor:pointer;">Decode</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    const inEl = modal.querySelector('#chessDecodeIn');
    if (seedText) { inEl.value = seedText; setTimeout(() => { try { inEl.focus(); inEl.select && inEl.select(); } catch (_) {} }, 0); }
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#chessDecodeCancel').onclick = close;
    modal.querySelector('#chessDecodeGo').onclick = () => {
      const raw = modal.querySelector('#chessDecodeIn').value;
      const msg = modal.querySelector('#chessDecodeMsg');
      if (!raw || !raw.trim()) { msg.textContent = 'Paste a board first.'; msg.style.color = '#c33'; return; }
      let res;
      try { res = ChessboardLib.scan(raw.trim(), fmt); }
      catch (e) { res = { ok: false, reason: e.message }; }
      if (!res.ok) {
        msg.textContent = res.reason || 'Not a valid card board.';
        msg.style.color = '#c33';
        return;
      }
      // res.hex is the recovered Geosonify hex. Decode it to a coordinate via the sibling engine.
      const coord = decodeCardCode(gridKey, res.hex, false);
      if (!coord || !Array.isArray(coord)) {
        msg.textContent = 'Recovered code ' + res.hex + ' but could not decode to a location.';
        msg.style.color = '#c33';
        return;
      }
      msg.textContent = 'Decoded ' + res.hex + ' → ' + coord[0].toFixed(6) + ', ' + coord[1].toFixed(6);
      msg.style.color = '#2a7';
      if (callbacks.onUserInteraction) callbacks.onUserInteraction();
      setCoordinate(coord[0], coord[1]);
      // Stamp provenance from the decoded code (res.hex is the sibling hex). In
      // Match mode this re-runs Match against the board's precision.
      stampDecodedProvenance(gridKey, res.hex, coord[0], coord[1]);
      // Move the map to the decoded location (setCoordinate only drops the pin /
      // updates the marker; it does NOT recenter the viewport). Match the other
      // code-decode paths which setView at zoom 15.
      const _map = callbacks.getMap ? callbacks.getMap() : null;
      if (_map) { try { _map.setView([coord[0], coord[1]], 15, { animate: true }); } catch (e) {} }
      setTimeout(close, 700);
    };
  }

  function showChromaScanModal(mode) {
    // The scanner library loads on demand (WP1.3); frames before it arrives
    // simply retry, as they already do while OpenCV loads.
    try { if (window.geosonifyLoadScanner) window.geosonifyLoadScanner().catch(() => {}); } catch (e) {}
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;';
    
    if (mode === 'camera') {
      modal.innerHTML = `
        <div style="color:white;text-align:center;margin-bottom:12px;">Centre the ChromaCoord in the crosshair</div>
        <div id="scanVideoWrap" style="position:relative;display:inline-block;max-width:90vw;max-height:60vh;">
          <video id="scanVideo" autoplay playsinline style="max-width:90vw;max-height:60vh;border-radius:12px;display:block;"></video>
          <div id="scanCrosshair" style="position:absolute;inset:0;pointer-events:none;"></div>
          <canvas id="scanOverlay" style="position:absolute;inset:0;pointer-events:none;border-radius:12px;"></canvas>
        </div>
        <canvas id="scanCanvas" style="display:none;"></canvas>
        <div id="scanStatus" style="color:#aaa;margin-top:12px;font-size:14px;">Initializing camera...</div>
        <div id="scanDebug" style="color:#888;margin-top:6px;font-size:10px;font-family:monospace;max-width:90vw;text-align:left;line-height:1.4;max-height:30vh;overflow-y:auto;display:none;background:rgba(0,0,0,0.6);padding:8px;border-radius:8px;white-space:pre-wrap;"></div>
        <div style="margin-top:12px;display:flex;gap:12px;">
          <button id="closeScanBtn" style="padding:12px 24px;border-radius:10px;border:none;background:#333;color:white;font-size:16px;">Cancel</button>
          <button id="toggleDebugBtn" style="padding:12px 16px;border-radius:10px;border:none;background:#222;color:#666;font-size:12px;">Debug</button>
        </div>
      `;
      document.body.appendChild(modal);
      
      const video = modal.querySelector('#scanVideo');
      const canvas = modal.querySelector('#scanCanvas');
      const overlay = modal.querySelector('#scanOverlay');
      const crosshairDiv = modal.querySelector('#scanCrosshair');
      const status = modal.querySelector('#scanStatus');
      const videoWrap = modal.querySelector('#scanVideoWrap');
      const debugDiv = modal.querySelector('#scanDebug');
      let stream = null;
      let scanning = true;
      let debugMode = false;
      let debugFrameCount = 0;
      let debugLastUpdate = 0;
      
      // Debug toggle
      modal.querySelector('#toggleDebugBtn').onclick = function() {
        debugMode = !debugMode;
        debugDiv.style.display = debugMode ? 'block' : 'none';
        this.style.color = debugMode ? '#0ff' : '#666';
        this.style.background = debugMode ? '#003' : '#222';
      };
      
      // Draw crosshair SVG
      crosshairDiv.innerHTML = `<svg style="width:100%;height:100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <line x1="50" y1="20" x2="50" y2="40" stroke="rgba(0,255,255,0.6)" stroke-width="0.3"/>
        <line x1="50" y1="60" x2="50" y2="80" stroke="rgba(0,255,255,0.6)" stroke-width="0.3"/>
        <line x1="20" y1="50" x2="40" y2="50" stroke="rgba(0,255,255,0.6)" stroke-width="0.3"/>
        <line x1="60" y1="50" x2="80" y2="50" stroke="rgba(0,255,255,0.6)" stroke-width="0.3"/>
        <circle cx="50" cy="50" r="8" fill="none" stroke="rgba(0,255,255,0.4)" stroke-width="0.2"/>
      </svg>`;
      
      // Load OpenCV in background
      let cvReady = (typeof cv !== 'undefined' && typeof cv.Mat !== 'undefined');
      
      if (!cvReady) {
        // Set callback for builds that support it
        window.onOpenCvReady = function() { 
          cvReady = true; 
          console.log('[ChromaScan] OpenCV ready (callback)');
          if (scanning) status.textContent = 'Scanning — or tap the code to decode';
        };
        
        // Load script if needed
        if (!document.querySelector('script[src*="opencv"]')) {
          const cvScript = document.createElement('script');
          // Back on 4.x (15 Nov 2026): the pinned 4.10.0 build never became ready on
          // Greg's iPhone (still loading after a minute), while 4.x always had.
          // Pin again only to a version tested on an iPhone (B12, reopened).
          cvScript.src = 'https://docs.opencv.org/4.x/opencv.js';
          cvScript.async = true;
          document.head.appendChild(cvScript);
        }
        
        // ALWAYS poll — covers Safari/iOS where onOpenCvReady may not fire,
        // and cases where the script tag existed but cv loaded while we weren't listening.
        // Checks both cv.Mat (WASM ready) and handles cv-as-Promise (module builds).
        /*
          OpenCV is about 10 MB. The poll used to give up after 30 s, so a first
          download on a phone (or after its URL changed, as when it was pinned
          to 4.10.0) could finish after the poll had stopped, leaving the
          scanner on "Loading perspective engine..." for good. Now it keeps
          polling while the scanner is open (up to 3 minutes) and says how
          long it has been waiting. In OpenCV 4.10 `cv` is a thenable whose
          functions appear once the WebAssembly is ready, so cv.Mat is the test.
        */
        var cvPollStart = Date.now();
        var cvPoll = setInterval(function() {
          if (cvReady || !modal.isConnected) { clearInterval(cvPoll); return; }
          try {
            if (typeof cv !== 'undefined' && cv && typeof cv.Mat === 'function') {
              cvReady = true;
              clearInterval(cvPoll);
              console.log('[ChromaScan] OpenCV detected (poll)');
              if (scanning) status.textContent = 'Scanning — or tap the code to decode';
              return;
            }
          } catch(e) { /* cv may be a Promise that throws on property access */ }
          var waited = (Date.now() - cvPollStart) / 1000;
          if (waited > 180) {
            clearInterval(cvPoll);
            if (scanning) status.textContent = 'The perspective engine did not load. Check your connection, then close and reopen the scanner.';
          } else if (waited > 6 && scanning) {
            status.textContent = 'Loading perspective engine (about 10 MB, first time only)… ' + Math.round(waited) + ' s';
          }
        }, 300);
      }
      
      // === Exposure/WB lock for iPhone stability ===
      // Let the camera auto-adjust for a settling period, then lock exposure
      // and white balance so colors stay consistent during scanning.
      var cameraSettled = false;
      var SETTLE_MS = 1500; // let auto-exposure/WB adjust for 1.5s
      
      function tryLockCameraSettings(track) {
        try {
          var capabilities = track.getCapabilities ? track.getCapabilities() : {};
          var constraints = {};
          var locked = [];
          
          // Lock exposure mode if supported
          if (capabilities.exposureMode && capabilities.exposureMode.indexOf('manual') >= 0) {
            constraints.exposureMode = 'manual';
            locked.push('exposure');
          } else if (capabilities.exposureMode && capabilities.exposureMode.indexOf('continuous') >= 0) {
            // 'continuous' is next best — avoids sudden jumps
            constraints.exposureMode = 'continuous';
            locked.push('exposure(continuous)');
          }
          
          // Lock white balance if supported
          if (capabilities.whiteBalanceMode && capabilities.whiteBalanceMode.indexOf('manual') >= 0) {
            constraints.whiteBalanceMode = 'manual';
            locked.push('WB');
          }
          
          // Lock focus if supported (prevents hunting)
          if (capabilities.focusMode && capabilities.focusMode.indexOf('manual') >= 0) {
            constraints.focusMode = 'manual';
            locked.push('focus');
          }
          
          if (Object.keys(constraints).length > 0) {
            track.applyConstraints({ advanced: [constraints] })
              .then(function() { 
                console.log('[ChromaScan] Locked camera: ' + locked.join(', ')); 
              })
              .catch(function(e) { 
                console.log('[ChromaScan] Camera lock partial/failed: ' + e.message);
              });
          } else {
            console.log('[ChromaScan] No lockable camera capabilities detected');
          }
        } catch (e) {
          console.log('[ChromaScan] Camera lock not supported: ' + e.message);
        }
      }
      
      // Manual tap handler — probe from tap point
      videoWrap.style.cursor = 'crosshair';
      videoWrap.addEventListener('click', function(e) {
        if (!scanning) return;
        const rect = video.getBoundingClientRect();
        const scaleX = video.videoWidth / rect.width;
        const scaleY = video.videoHeight / rect.height;
        const tapX = (e.clientX - rect.left) * scaleX;
        const tapY = (e.clientY - rect.top) * scaleY;
        tryDecode(tapX, tapY, true);
      });
      
      // Detect mobile for camera-lock strategy
      var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      
      // Camera start. The barcode scanner (which works) requests only
      // { facingMode: 'environment' }; adding width/height ideal constraints here
      // caused "Timeout starting video source" on some devices because the source
      // renegotiates resolution. Request the simple constraints first; only if that
      // somehow fails do we retry with an even barer constraint.
      function onStream(s) {
        stream = s;
        video.srcObject = stream;
        video.onloadedmetadata = () => {
          if (cvReady) {
            status.textContent = 'Scanning — or tap the code to decode';
          } else {
            status.textContent = 'Loading perspective engine... point camera at code';
          }
          
          // On mobile: let auto-exposure settle, then lock camera settings.
          // Scanning starts immediately (no blocking delay) but camera lock 
          // helps stabilize colors once the auto-exposure has adapted.
          // On desktop: skip entirely (USB cameras don't benefit from this).
          if (isMobile) {
            cameraSettled = false;
            setTimeout(function() {
              cameraSettled = true;
              var videoTrack = stream.getVideoTracks()[0];
              if (videoTrack) tryLockCameraSettings(videoTrack);
              console.log('[ChromaScan] Camera settled after ' + SETTLE_MS + 'ms — exposure locked');
            }, SETTLE_MS);
          } else {
            cameraSettled = true; // desktop: no settle needed
          }
          
          autoScanLoop();
        };
      }
      
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        .then(onStream)
        .catch(err => {
          console.warn('[ChromaScan] environment camera failed (' + err.message + '), retrying with any camera');
          // Fallback: any available camera, no facing/resolution constraints.
          navigator.mediaDevices.getUserMedia({ video: true })
            .then(onStream)
            .catch(err2 => {
              status.textContent = 'Camera error: ' + err2.message;
            });
        });
      
      var recentDecodes = []; // rolling window for confidence tracking
      var fusedFrames = [];   // last few perspective-corrected frames (temporal fusion)
      var lastFusedQuad = null; // quad of the previous frame — fusion buffer resets when the pose jumps
      
      // Warp a source-frame quad to a 400x400 corrected image (OpenCV). Used by
      // the main decode path and by geometry refinement re-warps.
      function warpQuadTo400(frameData, q, outSize) {
        const srcC = document.createElement('canvas');
        srcC.width = frameData.width; srcC.height = frameData.height;
        srcC.getContext('2d').putImageData(frameData, 0, 0);
        const src = cv.imread(srcC);
        const dst = new cv.Mat();
        const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [
          q.TL.x, q.TL.y, q.TR.x, q.TR.y, q.BR.x, q.BR.y, q.BL.x, q.BL.y
        ]);
        const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, outSize, 0, outSize, outSize, 0, outSize]);
        const M = cv.getPerspectiveTransform(srcPts, dstPts);
        cv.warpPerspective(src, dst, M, new cv.Size(outSize, outSize));
        const corrC = document.createElement('canvas');
        corrC.width = outSize; corrC.height = outSize;
        cv.imshow(corrC, dst);
        src.delete(); dst.delete(); srcPts.delete(); dstPts.delete(); M.delete();
        return corrC.getContext('2d').getImageData(0, 0, outSize, outSize);
      }
      
      // Adjust a detected quad by the residual measured in corrected-image
      // space (RGB111Scanner.estimateGridResidual). Corner detection can lock
      // onto a quad rotated/offset relative to the real card (glare and screen
      // reflections skew the ray-cast hull — observed in the field on a glossy
      // laptop display); the warp then faithfully "corrects" a rotated crop
      // and every cell sample walks diagonally across the grid, reading
      // confidently from the wrong places. The corrected image betrays the
      // error: its grid boundaries must sit at exactly 1/4-1/2-3/4. This maps
      // that residual back onto the source quad: rotate corners about the quad
      // centroid, then translate via the linearized warp axes. Signs and the
      // iteration behaviour are validated in tests/geometry.js.
      function adjustQuadForResidual(q, est, outSize) {
        function rotPt(p, c, deg) {
          const t = deg * Math.PI / 180, co = Math.cos(t), si = Math.sin(t);
          return { x: c.x + (p.x - c.x) * co - (p.y - c.y) * si,
                   y: c.y + (p.x - c.x) * si + (p.y - c.y) * co };
        }
        const c = { x: (q.TL.x + q.TR.x + q.BR.x + q.BL.x) / 4,
                    y: (q.TL.y + q.TR.y + q.BR.y + q.BL.y) / 4 };
        const q2 = { TL: rotPt(q.TL, c, est.thetaDeg), TR: rotPt(q.TR, c, est.thetaDeg),
                     BR: rotPt(q.BR, c, est.thetaDeg), BL: rotPt(q.BL, c, est.thetaDeg) };
        const ex = { x: (q2.TR.x - q2.TL.x) / outSize, y: (q2.TR.y - q2.TL.y) / outSize };
        const ey = { x: (q2.BL.x - q2.TL.x) / outSize, y: (q2.BL.y - q2.TL.y) / outSize };
        const sx = ex.x * est.dx + ey.x * est.dy, sy = ex.y * est.dx + ey.y * est.dy;
        ['TL', 'TR', 'BR', 'BL'].forEach(function(k) { q2[k].x += sx; q2[k].y += sy; });
        return q2;
      }
      
      function residualSignificant(est) {
        return est && (Math.abs(est.thetaDeg) >= 1.4 || Math.abs(est.dx) >= 3 || Math.abs(est.dy) >= 3);
      }
      
      function tryDecode(probeX, probeY, isManualTap) {
        if (!scanning) return false;
        if (!video.videoWidth) return false;
        
        debugFrameCount++;
        var dbg = []; // collect debug lines
        
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        
        dbg.push('Frame #' + debugFrameCount + ' | ' + imageData.width + '×' + imageData.height);
        
        const Scanner = window.ScannerService || window.RGB111Scanner;
        if (!Scanner) {
          if (isManualTap) status.textContent = 'Scanner service not loaded';
          dbg.push('⛔ No scanner loaded');
          updateDebug(dbg);
          return false;
        }
        
        try {
          // 1. Cast rays
          const edgePoints = Scanner.castRays(imageData, probeX, probeY, 360);
          const outlierCount = edgePoints.filter(p => p.isOutlier).length;
          const outlierPct = (outlierCount / edgePoints.length * 100).toFixed(0);
          dbg.push('Rays: ' + outlierCount + '/' + edgePoints.length + ' outliers (' + outlierPct + '%)');
          
          if (outlierCount / edgePoints.length > 0.3) {
            if (isManualTap) status.textContent = 'Edge detection unclear — try closer or better lighting';
            dbg.push('⛔ Too many outliers (>30%)');
            updateDebug(dbg);
            return false;
          }
          
          // 2. Fit quad
          const quad = Scanner.fitQuadrilateral(edgePoints);
          if (!quad) {
            if (isManualTap) status.textContent = 'Could not detect grid corners — tap inside the code';
            dbg.push('⛔ No quad fitted');
            updateDebug(dbg);
            return false;
          }
          
          // 3. Sanity checks — reject bad quads early
          const edgeLens = [
            Math.hypot(quad.TR.x - quad.TL.x, quad.TR.y - quad.TL.y),
            Math.hypot(quad.BR.x - quad.TR.x, quad.BR.y - quad.TR.y),
            Math.hypot(quad.BL.x - quad.BR.x, quad.BL.y - quad.BR.y),
            Math.hypot(quad.TL.x - quad.BL.x, quad.TL.y - quad.BL.y)
          ];
          const maxEdge = Math.max(...edgeLens);
          const minEdge = Math.min(...edgeLens);
          const edgeRatio = (maxEdge / minEdge).toFixed(1);
          
          dbg.push('Quad: ' + Math.round(minEdge) + '-' + Math.round(maxEdge) + 'px (ratio ' + edgeRatio + ')');
          dbg.push('  TL(' + Math.round(quad.TL.x) + ',' + Math.round(quad.TL.y) + ') TR(' + Math.round(quad.TR.x) + ',' + Math.round(quad.TR.y) + ')');
          dbg.push('  BL(' + Math.round(quad.BL.x) + ',' + Math.round(quad.BL.y) + ') BR(' + Math.round(quad.BR.x) + ',' + Math.round(quad.BR.y) + ')');
          
          if (maxEdge / minEdge > 2.5) {
            if (isManualTap) status.textContent = 'Detected shape too irregular — try again';
            dbg.push('⛔ Edge ratio too high (>2.5)');
            updateDebug(dbg);
            return false;
          }
          
          if (minEdge < 60) {
            if (isManualTap) status.textContent = 'Card too small — move closer';
            dbg.push('⛔ Edges too small (<60px)');
            updateDebug(dbg);
            return false;
          }
          
          var qCorners = [quad.TL, quad.TR, quad.BR, quad.BL];
          var outOfBounds = qCorners.some(function(c) {
            return c.x < 0 || c.y < 0 || c.x >= imageData.width || c.y >= imageData.height;
          });
          if (outOfBounds) {
            if (isManualTap) status.textContent = 'Card partially outside frame — reposition';
            dbg.push('⛔ Corner(s) out of bounds');
            updateDebug(dbg);
            return false;
          }
          
          // Show detection on overlay
          overlay.width = video.videoWidth;
          overlay.height = video.videoHeight;
          overlay.style.width = video.getBoundingClientRect().width + 'px';
          overlay.style.height = video.getBoundingClientRect().height + 'px';
          const oCtx = overlay.getContext('2d');
          oCtx.clearRect(0, 0, overlay.width, overlay.height);
          oCtx.strokeStyle = 'rgba(0,255,255,0.7)';
          oCtx.lineWidth = 2;
          oCtx.beginPath();
          oCtx.moveTo(quad.TL.x, quad.TL.y);
          oCtx.lineTo(quad.TR.x, quad.TR.y);
          oCtx.lineTo(quad.BR.x, quad.BR.y);
          oCtx.lineTo(quad.BL.x, quad.BL.y);
          oCtx.closePath();
          oCtx.stroke();
          
          // 4. Perspective-correct
          if (!cvReady) {
            try {
              if (typeof cv !== 'undefined' && cv && typeof cv.Mat === 'function') cvReady = true;
            } catch(e) {}
          }
          if (!cvReady) {
            if (isManualTap) status.textContent = 'Perspective engine still loading... try again shortly';
            dbg.push('⛔ OpenCV not ready');
            updateDebug(dbg);
            return false;
          }
          
          const outSize = 400;
          
          // 5. Decode with CRC-8 validation.
          // allowRecovery: the CRC-guided flip searches (bruteForced /
          // crcCorrected results) are only enabled for deliberate single-shot
          // reads (manual tap). On the auto loop they measurably add zero
          // correct locks (normalized/fused passes lock within a few frames
          // anyway) while being the one source of systematically-repeatable
          // WRONG locks under heavy degradation — the loop can afford to wait
          // for a clean read instead of guessing.
          const corrData = warpQuadTo400(imageData, quad, outSize);
          let result = Scanner.decodeFromCorrectedImage(corrData, { allowRecovery: !!isManualTap });
          
          // Geometry refinement: if the decode failed and the corrected image's
          // own grid boundaries sit off their canonical 1/4-1/2-3/4 positions,
          // the detected quad was rotated/offset relative to the real card.
          // Adjust the quad by the measured residual and re-warp — the second
          // warp recovers the actual card pixels a skewed quad had cut off
          // (in-image resampling alone cannot; validated in tests/geometry.js
          // at 97% across ±16° rotation and large offsets).
          if (!(result && result.valid) && typeof Scanner.estimateGridResidual === 'function') {
            try {
              let refQuad = quad, refData = corrData;
              for (let ri = 0; ri < 2; ri++) {
                // first iteration: reuse the residual the failed decode already
                // computed (result.gridResidual) rather than re-estimating
                const est = (ri === 0 && result && result.gridResidual)
                  ? result.gridResidual
                  : Scanner.estimateGridResidual(refData);
                if (!residualSignificant(est)) break;
                refQuad = adjustQuadForResidual(refQuad, est, outSize);
                refData = warpQuadTo400(imageData, refQuad, outSize);
                const refRes = Scanner.decodeFromCorrectedImage(refData, { allowRecovery: !!isManualTap, allowReRegistration: false });
                dbg.push('Geometry refine #' + (ri + 1) + ': θ=' + est.thetaDeg.toFixed(1) + '° d=(' + est.dx + ',' + est.dy + ') → ' + (refRes && refRes.valid ? 'VALID' : 'invalid'));
                if (refRes && refRes.valid) {
                  refRes.reWarped = true;
                  result = refRes;
                  break;
                }
              }
            } catch (e) { dbg.push('Geometry refine failed: ' + e.message); }
          }
          
          // Temporal fusion (auto-exposure varies frame to frame, so noise and
          // exposure flicker average out across frames): keep the last few
          // perspective-corrected frames and, when a single frame fails, decode
          // their per-pixel average. The buffer resets whenever the detected
          // quad jumps (user re-aimed), so only same-pose frames are fused.
          if (typeof Scanner.averageImageData === 'function') {
            var quadMoved = false;
            if (lastFusedQuad) {
              var maxShift = Math.max(
                Math.hypot(quad.TL.x - lastFusedQuad.TL.x, quad.TL.y - lastFusedQuad.TL.y),
                Math.hypot(quad.TR.x - lastFusedQuad.TR.x, quad.TR.y - lastFusedQuad.TR.y),
                Math.hypot(quad.BR.x - lastFusedQuad.BR.x, quad.BR.y - lastFusedQuad.BR.y),
                Math.hypot(quad.BL.x - lastFusedQuad.BL.x, quad.BL.y - lastFusedQuad.BL.y)
              );
              quadMoved = maxShift > minEdge * 0.15;
            }
            if (quadMoved) fusedFrames.length = 0;
            lastFusedQuad = {
              TL: { x: quad.TL.x, y: quad.TL.y }, TR: { x: quad.TR.x, y: quad.TR.y },
              BR: { x: quad.BR.x, y: quad.BR.y }, BL: { x: quad.BL.x, y: quad.BL.y }
            };
            fusedFrames.push(corrData);
            if (fusedFrames.length > 4) fusedFrames.shift();
            
            if (!(result && result.valid) && fusedFrames.length >= 2) {
              var fusedRes = Scanner.decodeFromCorrectedImage(
                Scanner.averageImageData(fusedFrames), { allowRecovery: false });
              if (fusedRes && fusedRes.valid) {
                fusedRes.fused = true;
                dbg.push('Fused decode over ' + fusedFrames.length + ' frames succeeded');
                result = fusedRes;
              }
            }
          }
          
          // Build debug info from result
          if (result) {
            var colorGrid = '';
            var nullCount = 0;
            var ambigCount = 0;
            if (result.samples) {
              for (var si = 0; si < result.samples.length; si++) {
                var s = result.samples[si];
                var cName = s.name || s.color || '?';
                if (cName === 'null' || !s.bits) { cName = '·'; nullCount++; }
                if (s.ambiguous) ambigCount++;
                colorGrid += (cName.length > 1 ? cName.charAt(0) : cName);
                if ((si + 1) % 4 === 0 && si < 15) colorGrid += '|';
              }
            }
            
            var nDet = result.notchResult ? result.notchResult.notches : {};
            var nExp = result.expectedNotches || {};
            var notchStr = 'T:' + (nDet.top >= 0 ? nDet.top : '?') + (nDet.top === nExp.top ? '✓' : '✗') +
                           ' R:' + (nDet.right >= 0 ? nDet.right : '?') + (nDet.right === nExp.right ? '✓' : '✗') +
                           ' B:' + (nDet.bottom >= 0 ? nDet.bottom : '?') + (nDet.bottom === nExp.bottom ? '✓' : '✗') +
                           ' L:' + (nDet.left >= 0 ? nDet.left : '?') + (nDet.left === nExp.left ? '✓' : '✗');
            
            dbg.push('Grid: [' + colorGrid + '] (' + nullCount + ' null, ' + ambigCount + ' ambig)');
            dbg.push('Notch: ' + notchStr + ' → ' + (result.matches || 0) + '/' + (result.comparisons || 0));
            dbg.push('Hex: ' + (result.hex || '—') + (result.valid ? ' ✓ VALID' : ' ✗ invalid') +
                     (result.normalized ? ' [norm]' : '') + (result.fused ? ' [fused]' : '') +
                     (result.bruteForced ? ' [bruteForced]' : '') + (result.crcCorrected ? ' [crc-fix]' : '') +
                     (result.reWarped ? ' [re-warp]' : '') + (result.reRegistered ? ' [re-reg]' : ''));
            
            // Show top-level Lab values for each cluster (compact)
            if (result.samples) {
              var labSummary = [];
              var seen = {};
              for (var li = 0; li < result.samples.length; li++) {
                var ls = result.samples[li];
                var lc = ls.name || ls.color || '?';
                if (lc === 'null' || seen[lc] || !ls.lab) continue;
                seen[lc] = true;
                labSummary.push(lc + ':L' + Math.round(ls.lab[0]) + ',a' + Math.round(ls.lab[1]) + ',b' + Math.round(ls.lab[2]));
              }
              if (labSummary.length > 0) {
                dbg.push('Lab: ' + labSummary.join(' | '));
              }
            }
          } else {
            dbg.push('⛔ No result from decoder');
          }
          
          updateDebug(dbg);
          
          if (result && result.valid && result.hex) {
            const hex = result.hex;
            const now = Date.now();
            const via = (result.bruteForced || result.crcCorrected) ? 'recovered'
                      : result.reWarped ? 'geometry'
                      : result.fused ? 'fused'
                      : result.reRegistered ? 'reregistered'
                      : result.normalized ? 'normalized' : 'clean';
            
            // Acceptance policy:
            //  - CLEAN read (raw image validated 4/4 with no correction): accept
            //    on first read, exactly as before. CRC-8 with 4 notches on an
            //    un-normalized, un-fused, un-corrected frame is the same gate
            //    that has always shipped; requiring double-read here caused
            //    iPhone failures because auto-exposure shifts colors between
            //    frames. Nothing changes for the good-conditions path.
            //  - RESCUE-PATH read (needed colour normalization, temporal
            //    fusion, or a CRC-guided correction): require a second
            //    identical hex within 4s before accepting. These paths only
            //    engage on degraded frames, where CRC-8 collisions were
            //    measured to occasionally validate a wrong grid; demanding the
            //    same 12-hex payload twice from independent frames makes a
            //    coincidental collision vanishingly unlikely while costing
            //    ~one extra frame (~50-100ms) in bad light.
            const needsConfirm = (via !== 'clean');
            recentDecodes = recentDecodes.filter(function(d) { return now - d.time < 4000; });
            const confirmed = !needsConfirm || recentDecodes.some(function(d) { return d.hex === hex; });
            recentDecodes.push({ hex: hex, time: now, via: via });
            
            if (!confirmed) {
              // First rescue-path read: show progress, keep scanning for the confirm.
              oCtx.strokeStyle = 'rgba(255,220,0,0.8)';
              oCtx.lineWidth = 3;
              oCtx.beginPath();
              oCtx.moveTo(quad.TL.x, quad.TL.y); oCtx.lineTo(quad.TR.x, quad.TR.y);
              oCtx.lineTo(quad.BR.x, quad.BR.y); oCtx.lineTo(quad.BL.x, quad.BL.y);
              oCtx.closePath(); oCtx.stroke();
              status.textContent = 'Reading ' + hex + '… hold steady to confirm';
              status.style.color = '#fd0';
              dbg.push('Valid via ' + via + ' — awaiting confirming read');
              console.log('[ChromaScan] valid read via ' + via + ' (' + hex + ') — awaiting confirmation');
              updateDebug(dbg);
              return false;
            }
            
            // Show detection feedback — green quad overlay
            oCtx.strokeStyle = 'rgba(0,255,0,0.8)';
            oCtx.lineWidth = 3;
            oCtx.beginPath();
            oCtx.moveTo(quad.TL.x, quad.TL.y); oCtx.lineTo(quad.TR.x, quad.TR.y);
            oCtx.lineTo(quad.BR.x, quad.BR.y); oCtx.lineTo(quad.BL.x, quad.BL.y);
            oCtx.closePath(); oCtx.stroke();
            
            console.log('[ChromaScan] CRC-valid decode: ' + hex + ' via ' + via +
              (recentDecodes.length > 1 ? ' (read #' + recentDecodes.length + ')' : ''));
            
            scanning = false;
            if (stream) stream.getTracks().forEach(t => t.stop());
            status.textContent = 'Decoded: ' + hex + ' ✓';
            status.style.color = '#0f0';
            setTimeout(function() {
              modal.remove();
              decodeChromaResult(hex, result.variant);
            }, 400);
            return true;
          } else {
            if (isManualTap) {
              status.textContent = result && result.hex 
                ? 'Partial: ' + result.hex + ' (CRC failed — try again)'
                : 'Could not decode — try better angle/lighting';
            }
          }
        } catch (e) {
          if (isManualTap) status.textContent = 'Decode error — try again';
          dbg.push('⛔ Exception: ' + e.message);
          updateDebug(dbg);
        }
        return false;
      }
      
      function updateDebug(lines) {
        if (!debugMode) return;
        var now = Date.now();
        // Throttle updates to every 200ms to avoid flicker
        if (now - debugLastUpdate < 200) return;
        debugLastUpdate = now;
        debugDiv.textContent = lines.join('\n');
      }
      
      function autoScanLoop() {
        if (!scanning) return;
        if (!video.videoWidth) { requestAnimationFrame(autoScanLoop); return; }
        
        const cx = video.videoWidth / 2, cy = video.videoHeight / 2;
        
        // On mobile during settling: show aiming feedback but don't decode yet
        if (isMobile && !cameraSettled) {
          try {
            const Scanner = window.ScannerService || window.RGB111Scanner;
            if (Scanner && cvReady) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              ctx.drawImage(video, 0, 0);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const edgePoints = Scanner.castRays(imageData, cx, cy, 360);
              const outlierRatio = edgePoints.filter(p => p.isOutlier).length / edgePoints.length;
              if (outlierRatio <= 0.3) {
                const quad = Scanner.fitQuadrilateral(edgePoints);
                if (quad) {
                  overlay.width = video.videoWidth;
                  overlay.height = video.videoHeight;
                  overlay.style.width = video.getBoundingClientRect().width + 'px';
                  overlay.style.height = video.getBoundingClientRect().height + 'px';
                  const oCtx = overlay.getContext('2d');
                  oCtx.clearRect(0, 0, overlay.width, overlay.height);
                  oCtx.strokeStyle = 'rgba(255,255,0,0.5)';
                  oCtx.lineWidth = 2;
                  oCtx.setLineDash([6, 4]);
                  oCtx.beginPath();
                  oCtx.moveTo(quad.TL.x, quad.TL.y);
                  oCtx.lineTo(quad.TR.x, quad.TR.y);
                  oCtx.lineTo(quad.BR.x, quad.BR.y);
                  oCtx.lineTo(quad.BL.x, quad.BL.y);
                  oCtx.closePath();
                  oCtx.stroke();
                  oCtx.setLineDash([]);
                  status.textContent = 'Adjusting camera... hold steady';
                }
              }
            }
          } catch(e) { /* settling preview is best-effort */ }
          requestAnimationFrame(autoScanLoop);
          return;
        }
        
        // Full decode attempt
        tryDecode(cx, cy, false);
        
        // Keep scanning — throttle slightly on mobile to reduce CPU
        if (scanning) {
          if (isMobile) {
            setTimeout(function() { requestAnimationFrame(autoScanLoop); }, 50);
          } else {
            requestAnimationFrame(autoScanLoop);
          }
        }
      }
      
      modal.querySelector('#closeScanBtn').onclick = () => {
        scanning = false;
        if (stream) stream.getTracks().forEach(t => t.stop());
        modal.remove();
      };
    } else {
      // FILE / SAVED-IMAGE PATH.
      // Delegate to ScannerUI.showPhotoScanner — the SAME clustering engine the
      // live camera path uses (ray-cast corners → OpenCV perspective-correct →
      // colour clustering → notch/CRC validation → rotation → detectCentreVariant).
      // The old code here called RGB111Lib.decodeFromCanvas, a naive
      // single-pixel-per-cell sampler that cannot read ChromaCoord's split-diagonal
      // cells, notch markers, or the HEALPix centre diamond — it returned garbage
      // hex (standard swatch "failed", HEALPix swatch decoded to the wrong place).
      // RGB111Lib.decodeFromCanvas remains only as a last-ditch fallback below.
      if (typeof ScannerUI !== 'undefined' && ScannerUI.showPhotoScanner && ScannerUI.onDecode) {
        // showPhotoScanner builds its own modal; don't show ours.
        // Results are delivered via the onDecode-registered callback.
        ScannerUI.onDecode(function(hex, result) {
          if (hex) {
            decodeChromaResult(hex, result && result.variant);
          }
        });
        ScannerUI.showPhotoScanner();
        return;
      }

      // Fallback only if ScannerUI is unavailable.
      modal.innerHTML = `
        <div style="color:white;text-align:center;margin-bottom:16px;">Select ChromaCoord image</div>
        <input type="file" id="chromaFileInput" accept="image/*" style="display:none;">
        <button id="selectFileBtn" style="padding:16px 32px;border-radius:10px;border:none;background:#007AFF;color:white;font-size:16px;cursor:pointer;">Choose Image</button>
        <canvas id="uploadCanvas" style="display:none;"></canvas>
        <div id="uploadStatus" style="color:#aaa;margin-top:12px;font-size:14px;"></div>
        <button id="closeUploadBtn" style="margin-top:20px;padding:12px 24px;border-radius:10px;border:none;background:#333;color:white;font-size:16px;">Cancel</button>
      `;
      document.body.appendChild(modal);
      
      const fileInput = modal.querySelector('#chromaFileInput');
      const canvas = modal.querySelector('#uploadCanvas');
      const status = modal.querySelector('#uploadStatus');
      
      modal.querySelector('#selectFileBtn').onclick = () => fileInput.click();
      modal.querySelector('#closeUploadBtn').onclick = () => modal.remove();
      
      fileInput.onchange = () => {
        const file = fileInput.files[0];
        if (!file) return;
        
        status.textContent = 'Processing...';
        const img = new Image();
        img.onload = () => {
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          
          if (typeof RGB111Lib !== 'undefined' && RGB111Lib.decodeFromCanvas) {
            const result = RGB111Lib.decodeFromCanvas(canvas, { gridSize: 4 });
            if (result && result.hex) {
              modal.remove();
              decodeChromaResult(result.hex, result.variant);
            } else {
              status.textContent = 'Could not decode image';
            }
          } else {
            status.textContent = 'RGB111Lib not available';
          }
        };
        img.src = URL.createObjectURL(file);
      };
    }
  }
  
  // Decode a 12-hex code recovered from a scanned RGB111 swatch. `variant`
  // selects which codec the 48 bits belong to: 'standard' (default) → standard
  // ChromaCoord (hexByte hierarchical); 'healpix' → HEALPix ChromaCoord (the hex
  // IS an order-22 hphex code, routed through the hpchromacoord card). The swatch
  // carries no codec marker, so the caller decides — from the centre black
  // diamond detected at scan time. Until detected it passes 'standard'.
  function decodeChromaResult(hexCode, variant) {
    variant = variant || 'standard';
    // The swatch carries no obfuscation marker, so the live `obfuscated` toggle is
    // the user's declaration of how to read it: with obfuscation ON, a scanned
    // swatch is de-obfuscated (the deliberate "scan something I know is obfuscated"
    // use case); with it OFF, the hex is read literally. This mirrors how typing a
    // code behaves, so scan and type stay consistent.
    if (variant === 'healpix') {
      const hpKey = 'hpchromacoord';
      const hpDef = CARD_GRIDS[hpKey];
      if (!hpDef) { showToast('HEALPix ChromaCoord not configured'); return; }
      try {
        // A HEALPix ChromaCoord swatch is ALWAYS an order-22 hphex (its
        // fixedIterations). Decode at that fixed order — do NOT route through
        // decodeCardCode, which inherits cardState.iterations[hpKey] (the card's
        // live stepper). On a scan that stepper is whatever the card was last left
        // at, so a correctly-read hex (e.g. 0B2F28FDD22E) would decode at the wrong
        // order and land in the wrong place — exactly the reported bug, and why
        // TYPING into the card (order already correct) worked while scanning didn't.
        const scheme = hpDef.healpix || 'hphex';
        const order = hpDef.fixedIterations || 22;
        const opt = {};
        if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
        hpObfOpt(opt, obfuscated);                     // 'v1' while a legacy 'P' scan is decoding
        const coord = (typeof HealpixGrids !== 'undefined')
          ? HealpixGrids.decode(scheme, hexCode.toUpperCase(), order, opt)
          : null;
        if (coord && Array.isArray(coord)) {
          setCoordinate(coord[0], coord[1]);
          const map = callbacks.getMap ? callbacks.getMap() : null;
          if (map) map.setView([coord[0], coord[1]], 16, { animate: true });
          showToast('Decoded: ' + hexCode);
          showDecodeBanner(hpKey, hexCode, coord[0], coord[1]);
          return;
        }
        showToast('Invalid HEALPix ChromaCoord');
      } catch (e) {
        console.error('[CardRenderer] HEALPix ChromaCoord decode error:', e);
        showToast('Decode error');
      }
      return;
    }
    const gridKey = 'chromacoord';
    const gridDef = CARD_GRIDS[gridKey];
    if (!gridDef) {
      showToast('ChromaCoord not configured');
      return;
    }
    
    try {
      const shuffled = getShuffledGrid(gridKey);
      const grid2D = shuffled.grid;
      const flat = grid2D.flat();
      
      let workingCode = hexCode.toUpperCase();
      
      if (obfuscated && typeof GeoCodec !== 'undefined' && GeoCodec.applyObfuscation) {
        workingCode = GeoCodec.applyObfuscation('decode', workingCode, flat);
      }
      
      if (typeof GeoCodec !== 'undefined' && GeoCodec.decodeHierarchical) {
        const result = GeoCodec.decodeHierarchical(workingCode, grid2D, gridDef.fixedIterations || gridDef.defaultIterations || 6);
        if (result) {
          setCoordinate(result[0], result[1]);
          
          const map = callbacks.getMap ? callbacks.getMap() : null;
          if (map) map.setView([result[0], result[1]], 16, { animate: true });
          
          showToast('Decoded: ' + hexCode);
          showDecodeBanner(gridKey, hexCode, result[0], result[1]);
          return;
        }
      }
      showToast('Invalid ChromaCoord');
    } catch (e) {
      console.error('[CardRenderer] ChromaCoord decode error:', e);
      showToast('Decode error');
    }
  }

  // ============== RAW MODE UI ==============
  
  function updateRawModeUI() {
    const btn = document.getElementById('rawModeBtn');
    const shareBtn = document.getElementById('rawShareBtn');
    if (btn) btn.classList.toggle('active', rawModeActive);
    if (shareBtn) shareBtn.style.display = rawModeActive ? 'inline-block' : 'none';
  }
  
  function updatePassphraseUI() {
    const btn = document.getElementById('passphraseBtn');
    const reminder = document.getElementById('passphraseReminder');
    if (passphrase) {
      if (btn) btn.textContent = '🔑 Passphrase';
      if (reminder) reminder.style.display = 'block';
    } else {
      if (btn) btn.textContent = '🔓 Passphrase';
      if (reminder) reminder.style.display = 'none';
    }
  }

  // ============== COORDINATE MANAGEMENT ==============

  // When a code is pasted/decoded (or arrives via URL), the code IS the source of
  // truth — its precision is its own cell size at that depth. Build an exact point
  // FROM the code so getExact().meta.uncertaintyMetres reflects the pasted code's
  // length, stamp it through GeosonifyMain (the provenance store), and — if the
  // user is in Match mode — re-run Match so every card tracks the decoded precision.
  // basis is normalised to "decoded code" for the readout. Safe no-op if the
  // precision stack isn't loaded. gridKey may be a chess card (resolved to sibling).
  function stampDecodedProvenance(gridKey, code, lat, lon) {
    try {
      let gd = CARD_GRIDS[gridKey];
      const viaSibling = !!presentationOf(gd);
      const sameplace = q => {
        const dLat = Math.abs(Number(q.lat) - lat), dLon = Math.abs(((Number(q.lon) - lon) % 360 + 540) % 360 - 180);
        return dLat < 1e-9 && dLon * Math.cos(lat * Math.PI / 180) < 1e-9;
      };
      while (gd && presentationOf(gd)) { gridKey = presentationOf(gd); gd = CARD_GRIDS[gridKey]; }
      if (typeof GeoPrecision === 'undefined' || GeoPrecision._unavailable) return false;
      let pt = null;
      if (gd && gd.healpix && GeoPrecision.fromHealpixCell) {
        // The cell itself, with obfuscation and passphrase undone, so its centre
        // is exact at any order (B43). Which obfuscation the link declared isn't
        // known here: the reading that gives the decoded place is the one.
        const k = viaSibling ? (cardState.iterations[gridKey] || gd.defaultIterations) : null;
        const c0 = (k && !/@\d{1,3}$/.test(code)) ? code + '@' + k : code;
        for (const mode of [obfuscated ? true : false, true, false, 'v1']) {
          const opt = {};
          if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
          hpObfOpt(opt, mode);
          const cell = HealpixGrids.decodeCell(gd.healpix, c0, opt);
          pt = cell ? GeoPrecision.fromHealpixCell(cell.order, cell.ipix, {}) : null;
          if (pt && sameplace(pt)) break;
        }
      } else if (gd && gd.hpwords && typeof HealpixWords !== 'undefined') {
        // Word cell (incl. odd-count half cells): uncertainty = its square-equivalent width.
        // The exact point is the centre of the word cell (for a half cell, of
        // its first child), so deep word codes come back exactly.
        const wc = (_lastWordsDecode && _lastWordsDecode.gridKey === gridKey && _lastWordsDecode.code === code) ? _lastWordsDecode.cell : null;
        pt = (wc && GeoPrecision.fromHealpixCell) ? GeoPrecision.fromHealpixCell(wc.order, wc.ipix, {})
                                                 : GeoPrecision.fromLatLon(lat, lon, {});
        const n = cardState.iterations[gridKey] || gd.defaultIterations;
        if (pt && pt.meta) pt.meta.uncertaintyMetres = HealpixWords.cellMetres(n).w;
      } else if (gd && gd.gis) {
        // GIS schemes are externally-defined; fall back to lat/lon-derived point
        // but tag basis as decoded code (uncertainty ≈ the scheme cell at its iters).
        // A deep rHEALPix cell (resolution > 15) has an exact centre the double
        // can't carry; GISGrids kept it from the decode, so it becomes the exact
        // point and the code reads back at any depth (24 Dec 2026).
        const ex = (typeof GISGrids !== 'undefined' && GISGrids.exactCentreFor) ? GISGrids.exactCentreFor(lat, lon) : null;
        pt = ex ? GeoPrecision.makeExactPoint(ex.latStr, ex.lonStr, { source: 'rhealpix', depth: ex.res, scheme: gd.gis })
                : GeoPrecision.fromLatLon(lat, lon, {});
        if (pt && typeof GISGrids !== 'undefined' && GISGrids.SCHEMES && GISGrids.SCHEMES[gd.gis]) {
          const it = cardState.iterations[gridKey] || gd.defaultIterations;
          const d = GISGrids.SCHEMES[gd.gis].cellMetres(it, lat, lon);
          if (pt.meta) { pt.meta.uncertaintyMetres = Math.max(d.w, d.h); }
        }
      } else if (gd && gd.grid && GeoPrecision.fromGeosonifyCode) {
        pt = GeoPrecision.fromGeosonifyCode(code, gd.grid);
        if (!(pt && sameplace(pt)) && !passphrase && typeof GeoCodec !== 'undefined' && GeoCodec.applyObfuscation) {
          const plain = GeoPrecision.fromGeosonifyCode(GeoCodec.applyObfuscation('decode', code, gd.grid.flat()), gd.grid);
          if (plain && sameplace(plain)) pt = plain;
        }
      }
      if (!pt) return false;
      // A code none of those could undo (a passphrase on a vocabulary grid):
      // the decoded place is the truth, and a double holds it to about 10 nm,
      // so claim no better than that however long the code is.
      if (!sameplace(pt)) {
        const u = pt.meta && pt.meta.uncertaintyMetres;
        pt = GeoPrecision.fromLatLon(lat, lon, {});
        if (pt && pt.meta && u > 0) pt.meta.uncertaintyMetres = Math.max(u, 1e-8);
      }
      if (pt.meta) pt.meta.basis = 'decoded code';   // normalise the readout source label
      if (typeof GeosonifyMain !== 'undefined' && GeosonifyMain.setCoordinate) {
        GeosonifyMain.setCoordinate(lat, lon, { exactPoint: pt, quiet: true });
      }
      // If in Match mode, recompute every card from the freshly-stamped provenance.
      if (getPrecisionMode() === 'auto') applyPrecisionMode();
      // A code deeper than the double projection (order > 26): the cards were
      // drawn from the double before this exact point existed. Draw them again
      // so their deep digits come from it, and the code just read comes back.
      else if (pt.meta && (pt.meta.depth > 26 || (pt.meta.source === 'rhealpix' && pt.meta.depth > 15))) renderCards();
      return true;
    } catch (e) { return false; }
  }

  function setCoordinate(lat, lon) {
    currentCardCoord = { lat, lon };
    
    // Update coord display
    const display = document.getElementById('coordDisplay');
    if (display) {
      display.textContent = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    }
    
    // Notify external handlers
    if (callbacks.onCoordChange) {
      callbacks.onCoordChange(lat, lon);
    }
    
    // Render cards
    renderCards();
    
    // Update compact outputs if callback provided
    if (callbacks.onCompactUpdate) {
      callbacks.onCompactUpdate();
    }
  }

  // ============== GRID PREVIEW ==============
  
  function updateGridPreview() {
    const preview = document.getElementById('gridPreview');
    if (!preview) return;
    
    const activeKey = cardState.active;
    const gridDef = CARD_GRIDS[activeKey];
    // HEALPix cards have no 2D vocabulary grid to draw. Show what the
    // passphrase actually does to them instead of the (misleading) "No grid".
    if (gridDef && gridDef.healpix) {
      preview.innerHTML =
        '<div style="font-size:11px;color:#888;line-height:1.5;">' +
        '<b>' + gridDef.name + '</b><br>' +
        (passphrase
          ? 'Passphrase active — the location is permuted at the tree level: ' +
            'the base pixel (1 of 12) and every level (1 of 4) are shuffled by your key. ' +
            'The code scrambles; it decodes back only with the same passphrase.'
          : 'Enter a passphrase to permute this HEALPix code. The base pixel and ' +
            'each level shuffle by your key; the same passphrase reverses it.') +
        '</div>';
      return;
    }
    if (gridDef && gridDef.hpwords) {
      preview.innerHTML =
        '<div style="font-size:11px;color:#888;line-height:1.5;">' +
        '<b>' + gridDef.name + '</b><br>' +
        (passphrase
          ? 'Passphrase active — each word is shuffled by your key, conditioned on the words ' +
            'before it, so shorter codes stay prefixes of longer ones. The receiver needs the same ' +
            'passphrase. The checksum covers the shown words: a valid checksum does not confirm the passphrase.'
          : 'Enter a passphrase to shuffle these words. Each word position is permuted by your key; ' +
            'the same passphrase reverses it.') +
        (obfuscated ? ' Obfuscation is ON: every word except the last is re-jumbled by the words after it.' : '') +
        '</div>';
      return;
    }
    if (!gridDef || !gridDef.grid) {
      preview.innerHTML = '<div style="color:#888;font-size:11px;">No grid selected</div>';
      return;
    }
    
    const shuffled = getShuffledGrid(activeKey);
    const grid = shuffled.grid;
    const cols = grid[0].length, rows = grid.length;
    const cellWidth = Math.max(12, Math.min(24, 180 / cols));
    const fontSize = Math.max(6, Math.min(10, cellWidth * 0.6));
    
    let html = `<div style="font-size:11px;color:#888;margin-bottom:6px;">${gridDef.name} (${passphrase ? 'shuffled' : 'original'}) ${cols}×${rows}:</div>`;
    html += `<table style="border-collapse:collapse;font-size:${fontSize}px;">`;
    grid.forEach(row => {
      html += '<tr>' + row.map(c => {
        const display = String(c).length > 3 ? String(c).substring(0, 2) + '…' : c;
        return `<td style="padding:1px;min-width:${cellWidth}px;max-width:${cellWidth}px;">${display}</td>`;
      }).join('') + '</tr>';
    });
    preview.innerHTML = html + '</table>';
  }

  // ============== PUBLIC API ==============
  
  const CardRenderer = {
    /**
     * Concrete music-family card behind a key: the winning scale card for
     * 'suggested', the key itself for everything else. Audio, the map grid
     * and the main share URL use this to work with the real scale.
     */
    resolveMusicCardKey,

    /**
     * Seed codes for place-locked sound: { n, b, s } = the music card's
     * passphrase-permuted, un-obfuscated code at depths 5, 6 and 7.
     */
    placeSeedCodes,

    /**
     * Initialize the card renderer
     * @param {Object} options - Configuration options
     * @param {Function} options.onCoordChange - Callback when coordinate changes: (lat, lon) => void
     * @param {Function} options.onCompactUpdate - Callback to update compact outputs
     * @param {Function} options.getMap - Function that returns the Leaflet map instance
     */
    init(options = {}) {
      callbacks.onCoordChange = options.onCoordChange || null;
      callbacks.onCompactUpdate = options.onCompactUpdate || null;
      callbacks.onUserInteraction = options.onUserInteraction || null;
      callbacks.getMap = options.getMap || null;
      
      // Refresh grid references in case arrays weren't available at module load time
      refreshGridReferences();

      // Register reference grids BEFORE loading saved state, so that
      // loadCardState() can reconcile saved order/visibility/active against a
      // fully-populated CARD_GRIDS (otherwise GIS/HEALPix cards aren't known
      // yet and saved additions/ordering for them are dropped on reload).
      registerGISCards();
      registerHealpixCards();
      registerHpWordsCards();
      registerScaleCards();
      registerSuggestedCard();
      registerChessboardCards();

      // Load saved state
      loadCardState();

      // One-time HEALPix-hex default visibility (after load so it isn't clobbered)
      surfaceHealpixDefault();
      // Engine fix landed (session 8): bishops vary, all 9 gates green, maxHex now 23.
      surfaceChessboardDefault();

      // One-time: HEALPix word cards in English + the device language
      autoAddWordCardsByLanguage();
      
      // Initialize UI elements
      initCardUIHandlers();
      
      console.log('[geosonify] card-renderer v1.0 loaded');
    },
    
    /**
     * Set the current coordinate and re-render
     * @param {number} lat - Latitude
     * @param {number} lon - Longitude
     */
    setCoordinate,
    
    /**
     * Get current coordinate
     * @returns {{ lat: number, lon: number } | null}
     */
    getCoordinate() {
      return currentCardCoord ? { ...currentCardCoord } : null;
    },
    
    /**
     * Re-render all cards
     */
    render: renderCards,

    // Stamp provenance from a decoded code (paste or URL), set basis "decoded code",
    // and re-run Match if active. Call after the coordinate is set from a URL code.
    stampDecodedProvenance: stampDecodedProvenance,
    normaliseGroupedInput: normaliseGroupedInput,

    // --- Precision control surface (used by the PRECISION control + gates) ---
    // Pure math (exposed for the precision round-trip gate):
    getPrecisionText: getPrecisionText,
    adoptShapeCarrier: adoptShapeCarrier,
    resolutionToIterations: resolutionToIterations,
    // Length formatting funnel (one toggle drives metric/US everywhere):
    formatLength: formatLength,
    formatMetric: formatMetric,
    formatImperial: formatImperial,
    getUnitSystem: getUnitSystem,
    getPrecisionMode: getPrecisionMode,
    // Apply the current precision mode: repopulate cardState.iterations for every
    // ADJUSTABLE card from the mode's target, then re-render. Custom = no-op
    // (leaves user-set iterations; just re-renders so steppers reappear). Auto
    // uses the pin's source resolution; Human uses named human-friendly targets.
    applyPrecisionMode: applyPrecisionMode,
    setPrecisionMode(mode) {
      if (mode !== 'auto' && mode !== 'human' && mode !== 'custom') return;
      if (typeof AppState !== 'undefined') AppState.set('encoding.precisionMode', mode);
      applyPrecisionMode();
    },
    setUnitSystem(sys) {
      if (sys !== 'metric' && sys !== 'us') return;
      if (typeof AppState !== 'undefined') {
        AppState.set('encoding.unitSystem', sys);
        AppState.set('encoding.unitSystemUserSet', true);  // explicit choice; locale no longer overrides
      }
      renderCards();   // re-render flips every .precision-display through formatLength
    },
    toggleUnitSystem() {
      this.setUnitSystem(getUnitSystem() === 'metric' ? 'us' : 'metric');
      return getUnitSystem();
    },
    // First-run only: if the user hasn't explicitly chosen units, derive from the
    // device locale. The three measurement-system holdouts are US, Liberia (LR),
    // Myanmar (MM); everyone else is metric. Respects a prior explicit choice and
    // never overrides it. Call once at startup (after state restore).
    initUnitsFromLocale() {
      try {
        if (typeof AppState === 'undefined') return;
        if (AppState.get('encoding.unitSystemUserSet')) return;   // user already chose
        let region = '';
        try {
          const loc = (typeof Intl !== 'undefined' && Intl.NumberFormat)
            ? Intl.NumberFormat().resolvedOptions().locale : '';
          const fromNav = (typeof navigator !== 'undefined' && (navigator.language || (navigator.languages && navigator.languages[0]))) || '';
          const tag = (loc || fromNav || '').toUpperCase();
          // region subtag after '-' (e.g. en-US → US); fall back to whole tag
          const parts = tag.split('-');
          region = parts.length > 1 ? parts[parts.length - 1] : '';
          // some tags are just language; also catch 'EN-US' style and bare 'US'
          if (!region && (tag === 'US' || tag === 'LR' || tag === 'MM')) region = tag;
        } catch (e) {}
        const us = (region === 'US' || region === 'LR' || region === 'MM');
        AppState.set('encoding.unitSystem', us ? 'us' : 'metric');
        // NOTE: do NOT set unitSystemUserSet — this is a locale default, still
        // overridable silently if the locale changes before any manual toggle.
      } catch (e) {}
    },
    // Measurement precision from PROVENANCE (the pin's source uncertainty), routed
    // through formatLength (metric/US). This is what the PRECISION readout shows —
    // the resolution of the underlying MEASUREMENT, NOT any single card's cell size,
    // in every mode (Auto/Human/Custom). Live-updates as the pin/fix is refined.
    getUncertainty() {
      try {
        const getEx = (typeof GeosonifyMain !== 'undefined' && GeosonifyMain.getExact)
          ? GeosonifyMain.getExact
          : (typeof geosonify !== 'undefined' && geosonify.getExact ? geosonify.getExact : null);
        const pt = getEx ? getEx() : null;
        if (!pt) return null;
        let u = null;
        if (typeof pt.uncertaintyMetres === 'function') u = pt.uncertaintyMetres();
        else if (pt.meta && pt.meta.uncertaintyMetres != null) u = pt.meta.uncertaintyMetres;
        if (u == null || !isFinite(u) || u <= 0) return null;
        let basis = (pt.meta && pt.meta.basis) ? pt.meta.basis : null;
        const value = formatLength(u);                       // unit-toggled, e.g. "183.0 m"
        // Some bases bake the magnitude in ("device fix ±183 m", "GPS ±3.2 m"),
        // which then reads redundantly beside the value: "±183.0 m (device fix ±183 m)".
        // Strip a trailing ±<number><unit> from the basis so it shows just the source
        // ("device fix", "GPS"). Only strips the magnitude tail; descriptive bases that
        // don't repeat the value ("map pin @ z21", "typed, 6 dp") are left untouched.
        if (basis) {
          const stripped = basis.replace(/\s*[±\u00b1~]\s*[\d.,]+\s*[a-zµμ]*\.?$/i, '').trim();
          if (stripped) basis = stripped;
        }
        return {
          metres: u,
          value: value,
          basis: basis,                                      // e.g. "device fix", "map pin @ z21"
          line: 'Measurement uncertainty: ±' + value + (basis ? ' (' + basis + ')' : '')
        };
      } catch (e) { return null; }
    },
    getSourceResolutionText() {
      const u = this.getUncertainty();
      return u ? u.value : '';
    },
    // Back-compat alias (older callers); returns the source resolution value.
    getActiveResolutionText() { return this.getSourceResolutionText(); },

    /**
     * Set a card's iteration count, persist it, and re-render. Used by
     * the import-accuracy readout to flow an accepted resolution through
     * to the active card and the front panel.
     */
    setIterations(gridKey, n) {
      if (!CARD_GRIDS[gridKey]) return;
      cardState.iterations[gridKey] = n;
      saveCardState();
      if (gridKey === cardState.active &&
          typeof MapManager !== 'undefined' && MapManager.refreshHierarchicalGrid) {
        MapManager.refreshHierarchicalGrid();
      }
      renderCards();
    },
    
    /**
     * Lightweight code-only update (no DOM rebuild).
     * Updates code text, checksums, and special displays on existing cards.
     * Use during high-frequency coordinate changes (GPX playback, animations).
     * @param {number} lat - Latitude
     * @param {number} lon - Longitude
     */
    updateCodes(lat, lon) {
      currentCardCoord = { lat, lon };
      updateCardCodes();
    },
    
    /**
     * Register a custom grid (adds to internal CARD_GRIDS and cardState)
     * @param {string} key - Unique grid key
     * @param {Object} gridDef - Grid definition { name, grid, defaultIterations, maxIterations, isCustom, ... }
     * @param {boolean} makeVisible - Whether to make it visible immediately (default true)
     */
    registerGrid(key, gridDef, makeVisible = true) {
      CARD_GRIDS[key] = gridDef;
      if (!cardState.iterations[key]) {
        cardState.iterations[key] = gridDef.fixedIterations || gridDef.defaultIterations || 4;
      }
      if (!cardState.order.includes(key)) {
        cardState.order.push(key);
      }
      if (makeVisible && !cardState.visible.includes(key)) {
        cardState.visible.push(key);
      }
      saveCardState();
      if (currentCardCoord) renderCards();
    },
    
    /**
     * Unregister a custom grid
     * @param {string} key - Grid key to remove
     */
    unregisterGrid(key) {
      cardState.visible = cardState.visible.filter(k => k !== key);
      cardState.order = cardState.order.filter(k => k !== key);
      delete cardState.iterations[key];
      if (cardState.active === key) cardState.active = cardState.visible[0] || 'alphanumeric';
      delete CARD_GRIDS[key];
      saveCardState();
      if (currentCardCoord) renderCards();
    },
    
    /**
     * Get the active grid key
     * @returns {string | null}
     */
    getActiveGridKey() {
      return rawModeActive ? null : cardState.active;
    },
    
    /**
     * Get encoding for current coordinate
     * @param {number} lat
     * @param {number} lon
     * @returns {string}
     */
    getActiveEncoding,
    
    /**
     * Check if active card uses emoji
     * @returns {boolean}
     */
    isActiveCardEmoji,
    
    /**
     * Encode a coordinate with specific grid
     * @param {string} gridKey
     * @param {number} lat
     * @param {number} lon
     * @param {number} [iterations]
     * @returns {string}
     */
    encode(gridKey, lat, lon, iterations) {
      const gridDef = CARD_GRIDS[gridKey];
      const isBarcodeCard = gridDef && (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
      const iters = iterations || (isBarcodeCard ? getBarcodeIterations(gridKey)
        : (gridDef?.fixedIterations || cardState.iterations[gridKey] || gridDef?.defaultIterations || 8));
      return _encodeCardCoordinateInternal(gridKey, lat, lon, iters);
    },
    
    /**
     * Decode a code with specific grid
     * @param {string} gridKey
     * @param {string} code
     * @param {number} [iterations]
     * @returns {[number, number] | null}
     */
    decode: decodeCardCoordinate,
    
    /**
     * Encode coordinates to a code WITHOUT obfuscation.
     * Uses passphrase-based position-dependent encode if passphrase is active.
     * This is used by delta encode paths where obfuscation is handled separately.
     */
    encodeRaw(gridKey, lat, lon, iterations) {
      const gridDef = CARD_GRIDS[gridKey];

      // HEALPix schemes encode via projection but otherwise behave exactly like
      // vocabulary grids. HEALPix applies passphrase AND obfuscation at the tree
      // level inside its own encode (position-shift on face/digits, same
      // algorithm as GeoCodec's index obfuscation). Crucially, HEALPix's
      // obfuscation PRESERVES shared prefixes for nearby points, so obfuscated
      // full codes still delta-compress well — we apply obf here and the delta
      // machinery's per-segment string-obfuscation is skipped for HEALPix
      // (its `flat` is null), giving one uniform, correct path.
      if (gridDef && gridDef.healpix && typeof HealpixGrids !== 'undefined') {
        const opt = {};
        if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
        // B34 (Dec 2026): obfuscation also needs the frozen shuffle (obf-v2).
        // Without a passphrase it was missing here, so every vertex of an
        // obfuscated HEALPix path encoded to '' and the link lost them.
        hpObfOpt(opt, !!obfuscated);
        return HealpixGrids.encode(gridDef.healpix, lat, lon, iterations, opt) || '';
      }

      // A GIS card that carries shapes (rHEALPix): its own code, keyed by any
      // passphrase (gis-pass-v1 keeps every prefix, so paths still share them).
      // Never obfuscated: such a card is hidden while obfuscation is on.
      if (gridDef && gridDef.gis && typeof GISGrids !== 'undefined' && GISGrids.carriesShapes && GISGrids.carriesShapes(gridDef.gis)) {
        const c = GISGrids.encode(gridDef.gis, lat, lon, iterations, gisPassOpt()) || '';
        return /—/.test(c) ? '' : c;
      }

      const baseGrid = gridDef?.grid;
      if (!baseGrid) return '';
      
      const rows = baseGrid.length;
      const cols = baseGrid[0].length;
      
      if (!passphrase) {
        // No passphrase: simple encode with shuffled grid (no obfuscation)
        const shuffled = getShuffledGrid(gridKey);
        if (!shuffled) return '';
        if (typeof GeoCodec !== 'undefined' && GeoCodec.encodeHierarchical) {
          return GeoCodec.encodeHierarchical(lat, lon, shuffled.grid, iterations);
        }
        return '';
      }
      
      // Passphrase active: position-dependent encode (no obfuscation applied)
      let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
      let code = '';
      let chainPrefix = '';  // Index-based chain — grid-vocabulary-independent
      
      for (let it = 0; it < iterations; it++) {
        const shuffled = getShuffledGrid(gridKey, chainPrefix);
        const flat = shuffled.grid.flat();
        const rFrac = (latMax - lat) / (latMax - latMin);
        const cFrac = (lon - lonMin) / (lonMax - lonMin);
        const r = Math.min(rows - 1, Math.floor(rFrac * rows));
        const c = Math.min(cols - 1, Math.floor(cFrac * cols));
        const flatIdx = r * cols + c;
        code += flat[flatIdx];
        chainPrefix += (chainPrefix ? ',' : '') + String(flatIdx);
        const dLat = (latMax - latMin) / rows;
        const dLon = (lonMax - lonMin) / cols;
        latMax = latMax - dLat * r;
        latMin = latMax - dLat;
        lonMin = lonMin + dLon * c;
        lonMax = lonMin + dLon;
      }
      
      return code;
    },
    
    /**
     * Decode a code that has ALREADY been de-obfuscated.
     * Uses passphrase-based position-dependent decode if passphrase is active,
     * otherwise falls back to simple hierarchical decode.
     * This is used by delta decode paths where obfuscation was already handled.
     */
    decodeRaw(gridKey, code, iterations) {
      const gridDef = CARD_GRIDS[gridKey];

      // HEALPix: decode via projection, applying passphrase + obfuscation
      // symmetrically to encodeRaw. Mirrors the vocabulary-grid contract.
      if (gridDef && gridDef.healpix && typeof HealpixGrids !== 'undefined') {
        if (!code) return null;
        const opt = {};
        if (passphrase) { opt.pass = passphrase; opt.shuffleFn = shuffleGridAndOrder; }
        hpObfOpt(opt, !!obfuscated);                    // B34, as in encodeRaw
        const ll = HealpixGrids.decode(gridDef.healpix, code, iterations, opt);
        return ll ? [ll[0], ll[1]] : null;
      }

      // rHEALPix: the code names its own resolution, so iterations is not needed.
      if (gridDef && gridDef.gis && typeof GISGrids !== 'undefined' && GISGrids.carriesShapes && GISGrids.carriesShapes(gridDef.gis)) {
        if (!code) return null;
        const ll = GISGrids.decode(gridDef.gis, code, gisPassOpt());
        return ll ? [ll[0], ll[1]] : null;
      }

      const baseGrid = gridDef?.grid;
      if (!baseGrid || !code) return null;
      
      const rows = baseGrid.length;
      const cols = baseGrid[0].length;
      
      console.log('[decodeRaw] passphrase:', !!passphrase, 'iterations:', iterations);
      
      if (!passphrase) {
        // No passphrase: simple decode with shuffled grid (no obfuscation step)
        const shuffled = getShuffledGrid(gridKey);
        if (!shuffled) return null;
        if (typeof GeoCodec !== 'undefined' && GeoCodec.decodeHierarchical) {
          return GeoCodec.decodeHierarchical(code, shuffled.grid, iterations);
        }
        return null;
      }
      
      // Passphrase active: position-dependent decode (code already de-obfuscated)
      const baseFlat = baseGrid.flat();
      let tokens;
      if (typeof GeoCodec !== 'undefined' && GeoCodec.tokenizeCode) {
        tokens = GeoCodec.tokenizeCode(code, baseFlat);
      }
      if (!tokens || tokens.length < iterations) return null;
      
      let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
      let chainPrefix = '';
      
      for (let it = 0; it < iterations; it++) {
        const shuffled = getShuffledGrid(gridKey, chainPrefix);
        const flat = shuffled.grid.flat();
        const symbol = tokens[it];
        const idx = flat.indexOf(symbol);
        if (idx < 0) return null;
        
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const dLat = (latMax - latMin) / rows;
        const dLon = (lonMax - lonMin) / cols;
        latMax = latMax - dLat * r;
        latMin = latMax - dLat;
        lonMin = lonMin + dLon * c;
        lonMax = lonMin + dLon;
        chainPrefix += (chainPrefix ? ',' : '') + String(idx);
      }
      
      const rawResult = [(latMin + latMax) / 2, (lonMin + lonMax) / 2];
      console.log('[decodeRaw] result for', code, ':', rawResult);
      return rawResult;
    },
    
    /**
     * Set passphrase for grid shuffling
     * @param {string} pass
     */
    setPassphrase(pass) {
      passphrase = pass;
      clearGridCache();
      updatePassphraseUI();
      renderCards();
      if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
    },
    
    /**
     * Get current passphrase
     * @returns {string}
     */
    getPassphrase() {
      return passphrase;
    },

    /** Passphrase/obfuscation option for the HEALPix-words cards ({pass?, obf?, shuffleFn} or null). */
    getHpWordsOpt() {
      return hpWordsOpt(false);
    },
    
    /**
     * Set obfuscation mode
     * @param {boolean} enabled
     */
    setObfuscated(enabled) {
      obfuscated = enabled;
      const obfBtn = document.getElementById('obfuscateBtn');
      if (obfBtn) obfBtn.textContent = obfuscated ? '🔀 Obfuscated' : '🔀 Hierarchical';
      const obfWarning = document.getElementById('obfWarning');
      if (obfWarning) obfWarning.style.display = obfuscated ? 'block' : 'none';
      renderCards();
      if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
    },
    
    /**
     * Get obfuscation state
     * @returns {boolean}
     */
    isObfuscated() {
      return obfuscated;
    },
    
    /**
     * Set raw mode
     * @param {boolean} enabled
     */
    setRawMode(enabled) {
      rawModeActive = enabled;
      if (rawModeActive) {
        cardState.active = null;
        saveCardState();
      }
      updateRawModeUI();
      renderCards();
      if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
    },
    
    /**
     * Get raw mode state
     * @returns {boolean}
     */
    isRawMode() {
      return rawModeActive;
    },
    
    /**
     * Get card state
     * @returns {Object}
     */
    getCardState() {
      return cardState;  // Return live reference — external code may read/write this
    },
    
    /**
     * Persist card state to localStorage
     */
    saveCardState() {
      saveCardState();
    },
    
    /**
     * Get grid definitions
     * @returns {Object}
     */
    getGridDefinitions() {
      return CARD_GRIDS;  // Return live reference
    },
    
    /**
     * Show toast notification
     * @param {string} message
     */
    showToast,
    
    /**
     * Show fullscreen view for a grid
     * @param {string} gridKey
     * @param {string} code
     */
    showFullscreen: showCardFullscreen,
    
    /**
     * Show 3x3 grid view
     * @param {string} gridKey
     * @param {string} code
     */
    show3x3: show3x3Grid,
    
    /**
     * Show cell info modal
     * @param {string} gridKey
     * @param {string} code
     * @param {number} iterations
     */
    showCellInfo,
    
    /**
     * Update grid preview in passphrase modal
     */
    updateGridPreview,
    
    /**
     * Decode ChromaCoord scan result
     * @param {string} hexCode - Hex code from scanner
     */
    decodeChromaResult,
    
    /**
     * Show decode banner with passphrase/mode options
     * @param {string} [gridKey] - Grid key that was decoded
     * @param {string} [code] - Code that was decoded
     * @param {number} [decodedLat] - Decoded latitude
     * @param {number} [decodedLon] - Decoded longitude
     */
    showDecodeBanner,
    
    /**
     * Open coordinates in the device's native maps application
     * @param {number} lat - Latitude
     * @param {number} lon - Longitude
     * @param {string} [label] - Optional label for the pin
     */
    openInMaps,
    
    /**
     * Decode a code with optional deobfuscation (for URL parsing)
     * @param {string} gridKey
     * @param {string} code
     * @param {boolean} deobfuscate
     * @returns {[number, number] | null}
     */
    decodeCardCode,
    
    /**
     * Get shuffled grid for a grid key (used by delta encoding)
     * @param {string} gridKey
     * @param {string} [chainPrefix] - Chain prefix for position-dependent shuffling
     * @returns {{ grid: Array, order: Array } | null}
     */
    getShuffledGrid,
    
    /**
     * Clear the grid cache (used when passphrase changes)
     */
    clearGridCache,
    
    /**
     * Compute numeric checksum for a code (3-digit CVC-style)
     * @param {string} code - The code to compute checksum for
     * @returns {string} 3-digit checksum string "000" to "999"
     */
    computeChecksumNumeric,
    
    /**
     * Compute checksum word for a code
     * @param {string} code - The code to compute checksum for
     * @param {string} gridKey - The grid key (e.g., 'bip39english')
     * @returns {string|null} The checksum word
     */
    computeChecksumWord,
    
    /**
     * Validate checksum in a code
     * @param {string} codeWithChecksum - Code with .ChecksumWord
     * @param {string} gridKey - The grid key
     * @returns {{ valid: boolean|null, code: string, checksumWord: string|null }}
     */
    validateChecksum,
    
    /**
     * Check if checksum is enabled for a grid
     * @param {string} gridKey
     * @returns {boolean}
     */
    isChecksumEnabled(gridKey) {
      return !!cardState.checksumEnabled[gridKey];
    },
    
    /**
     * Set checksum enabled for a grid
     * @param {string} gridKey
     * @param {boolean} enabled
     */
    setChecksumEnabled(gridKey, enabled) {
      cardState.checksumEnabled[gridKey] = enabled;
      saveCardState();
      renderCards();
      if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
    }
  };
  
  // ============== INTERNAL UI HANDLERS ==============
  
  function initCardUIHandlers() {
    // Obfuscate button
    const obfBtn = document.getElementById('obfuscateBtn');
    if (obfBtn) {
      obfBtn.addEventListener('click', () => {
        obfuscated = !obfuscated;
        obfBtn.textContent = obfuscated ? '🔀 Obfuscated' : '🔀 Hierarchical';
        const obfWarning = document.getElementById('obfWarning');
        if (obfWarning) obfWarning.style.display = obfuscated ? 'block' : 'none';
        renderCards();
        if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
      });
    }
    
    // Passphrase button
    const passBtn = document.getElementById('passphraseBtn');
    if (passBtn) {
      passBtn.addEventListener('click', () => {
        const modal = document.getElementById('passphraseModal');
        if (modal) {
          modal.classList.add('show');
          const input = document.getElementById('passphraseInput');
          if (input) {
            input.value = passphrase;
            input.focus();
          }
          updateGridPreview();
        }
      });
    }
    
    // Close passphrase modal
    const closePassBtn = document.getElementById('closePassModal');
    if (closePassBtn) {
      closePassBtn.addEventListener('click', () => {
        const modal = document.getElementById('passphraseModal');
        if (modal) modal.classList.remove('show');
      });
    }
    
    // Click outside passphrase modal to close
    const passphraseModal = document.getElementById('passphraseModal');
    if (passphraseModal) {
      passphraseModal.addEventListener('click', (e) => {
        if (e.target.id === 'passphraseModal') {
          passphraseModal.classList.remove('show');
        }
      });
    }
    
    // Passphrase input
    const passInput = document.getElementById('passphraseInput');
    if (passInput) {
      passInput.addEventListener('input', (e) => {
        passphrase = e.target.value;
        clearGridCache();
        updateGridPreview();
        updatePassphraseUI();
        renderCards();
        if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
      });
    }
    
    // Raw mode button
    const rawBtn = document.getElementById('rawModeBtn');
    if (rawBtn) {
      rawBtn.addEventListener('click', () => {
        rawModeActive = !rawModeActive;
        if (rawModeActive) {
          cardState.active = null;
          saveCardState();
        }
        updateRawModeUI();
        renderCards();
        if (callbacks.onCompactUpdate) callbacks.onCompactUpdate();
      });
    }
    
    // Raw share button
    const rawShareBtn = document.getElementById('rawShareBtn');
    if (rawShareBtn) {
      rawShareBtn.addEventListener('click', () => {
        if (!currentCardCoord) {
          showToast('No coordinates to share');
          return;
        }
        const rawCoords = `${currentCardCoord.lat.toFixed(6)},${currentCardCoord.lon.toFixed(6)}`;
        const shareURL = `${window.location.origin}${window.location.pathname}?r=${rawCoords}`;
        const shareText = `${rawCoords}\n${shareURL}`;
        navigator.clipboard.writeText(shareText).then(() => {
          showToast('Raw coords + URL copied!');
        }).catch(() => {
          showToast('Copy failed');
        });
      });
    }
    
    // Coord display click - enter coordinates
    const coordDisplay = document.getElementById('coordDisplay');
    if (coordDisplay) {
      coordDisplay.addEventListener('click', showEnterCoordsModal);
    }
  }
  
  function showEnterCoordsModal() {
    const currentVal = currentCardCoord ? 
      `${currentCardCoord.lat.toFixed(6)}, ${currentCardCoord.lon.toFixed(6)}` : '';
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px;';
    
    const dialog = document.createElement('div');
    dialog.style.cssText = 'background:white;border-radius:12px;padding:20px;max-width:90vw;width:360px;';
    dialog.innerHTML = `
      <h3 style="margin:0 0 12px;font-size:18px;">Enter Coordinates</h3>
      <input type="text" id="rawCoordsInput" placeholder="lat, lon (e.g. 48.8584, 2.2945)" 
        value="${currentVal}"
        style="width:100%;padding:12px;font-size:16px;border:1px solid #ccc;border-radius:8px;box-sizing:border-box;margin-bottom:12px;">
      <div style="display:flex;gap:8px;">
        <button id="goToCoords" style="flex:1;padding:10px;border-radius:8px;border:none;background:#007AFF;color:white;font-size:15px;cursor:pointer;">Go</button>
        <button id="cancelCoords" style="flex:1;padding:10px;border-radius:8px;border:1px solid #ccc;background:#f5f5f5;font-size:15px;cursor:pointer;">Cancel</button>
      </div>
    `;
    modal.appendChild(dialog);
    document.body.appendChild(modal);
    
    const input = dialog.querySelector('#rawCoordsInput');
    input.focus();
    input.select();
    
    dialog.querySelector('#cancelCoords').onclick = () => modal.remove();
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    
    dialog.querySelector('#goToCoords').onclick = () => {
      const val = input.value.trim();
      const match = val.match(/(-?\d+\.?\d*)[,\s]+(-?\d+\.?\d*)/);
      if (match) {
        const lat = parseFloat(match[1]);
        const lon = parseFloat(match[2]);
        if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
          setCoordinate(lat, lon);
          const map = callbacks.getMap ? callbacks.getMap() : null;
          if (map) map.setView([lat, lon], 16, { animate: true });
          modal.remove();
          return;
        }
      }
      showToast('Invalid coordinates');
    };
    
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        dialog.querySelector('#goToCoords').click();
      } else if (e.key === 'Escape') {
        modal.remove();
      }
    });
  }

  // ============== EXPORT ==============
  
  // Expose globally
  global.CardRenderer = CardRenderer;
  
  // Also expose encodeCardCoordinate for AudioUI compatibility
  global.encodeCardCoordinate = function(gridKey, lat, lon, iterations) {
    const gridDef = CARD_GRIDS[gridKey];
    const isBarcodeCard = gridDef && (gridDef.display === 'qrhex' || gridDef.display === 'qrbin' || gridDef.display === 'qrurl' || gridDef.display === 'datamatrix');
    const iters = iterations || (isBarcodeCard ? getBarcodeIterations(gridKey)
      : (gridDef?.fixedIterations || cardState.iterations[gridKey] || gridDef?.defaultIterations || 8));
    return _encodeCardCoordinateInternal(gridKey, lat, lon, iters);
  };
  
  // Expose CARD_GRIDS for external use
  global.CARD_GRIDS = CARD_GRIDS;

})(typeof window !== 'undefined' ? window : this);
