# healpix-bip39-long-v1 — HEALPix word codes of 9 to 182 words

**Status: FROZEN 12 December 2026.** Oracle: `node spec/healpix-bip39-long-v1-reference.js --selftest`, which loads only `spec/healpix-obf-v2-reference.js` and the pinned word lists, checks the weights and their guarantees, and must reproduce every vector below.

## 1. What this adds

healpix-bip39-v1 (HEALPIX-BIP39-V1-SPEC.md) defines codes of 1 to 8 words and leaves "N > 8" undefined (§3, §5, §10). This document defines **N = 9 to 182**. 182 words carry 2,002 bits: a 4-bit face and 999 levels of 2 bits, so 182 words name a cell at order 999 exactly, the deepest HEALPix order Geosonify writes (core profile §7).

Everything in healpix-bip39-v1 applies unchanged to every word count, with N now running from 1 to 182:

- the bitstream, the lists, and the first-index rule (index < 1536) (§2);
- effective order (11N − 4)/2, where odd N is an exact two-child half cell (§3);
- the checksum formula C = (D + 101·N + Σ wᵢ·xᵢ) mod 997, with D = 120 (§5), using the weights in §2 below;
- the parsing rules (§6), with rule 6 now reading "zero words or more than 182 → rejected";
- the passphrase layer healpix-bip39-pass-v1 (§7) and the obfuscation healpix-bip39-obf-v1 (HEALPIX-OBF-V2.md §3), applied word by word over all N words as written;
- links (§9). The word count is carried by the code.

**Compatibility.** Codes of 1–8 words are unchanged, byte for byte, with the same checksums. A decoder for healpix-bip39-v1 alone rejects 9 or more words under its rule 6. It refuses them rather than misreading them, as the compatibility policy requires.

## 2. Checksum weights (normative)

w₀ … w₇ are healpix-bip39-v1's own. w₈ … w₁₈₁ are new.

| Positions | Weights |
|---|---|
| 0–9 | 1, 140, 819, 343, 884, 825, 620, 515, 213, 951 |
| 10–19 | 720, 264, 353, 233, 967, 390, 786, 417, 760, 959 |
| 20–29 | 891, 122, 669, 171, 823, 958, 856, 811, 402, 27 |
| 30–39 | 320, 385, 896, 673, 48, 293, 628, 219, 21, 460 |
| 40–49 | 591, 661, 850, 289, 750, 100, 659, 371, 646, 167 |
| 50–59 | 148, 133, 225, 861, 361, 126, 616, 5, 728, 568 |
| 60–69 | 613, 319, 362, 6, 231, 395, 276, 621, 99, 215 |
| 70–79 | 953, 270, 623, 109, 330, 312, 263, 610, 64, 483 |
| 80–89 | 806, 579, 769, 416, 407, 8, 666, 175, 536, 111 |
| 90–99 | 36, 801, 521, 253, 562, 945, 29, 629, 271, 681 |
| 100–109 | 214, 80, 302, 570, 765, 477, 882, 489, 292, 892 |
| 110–119 | 803, 532, 400, 560, 651, 688, 596, 102, 543, 49 |
| 120–129 | 73, 297, 545, 370, 153, 913, 977, 159, 711, 682 |
| 130–139 | 592, 9, 741, 918, 510, 145, 589, 931, 414, 821 |
| 140–149 | 329, 603, 278, 154, 221, 69, 134, 758, 82, 938 |
| 150–159 | 119, 718, 525, 366, 530, 398, 326, 307, 493, 972 |
| 160–169 | 299, 468, 150, 397, 962, 912, 420, 497, 317, 155 |
| 170–179 | 817, 903, 475, 283, 942, 872, 473, 13, 246, 593 |
| 180–181 | 619, 866 |

All 182 weights are nonzero and distinct mod 997. So for every N:

- a single substitution is missed only when the index change is ±997 or ±1994;
- a swap of two different words is missed only when their index difference is a multiple of 997.

**Two-position errors.** Every error in two positions whose index shifts are both within ±B (nonzero) is detected, where B depends on N:

| N up to | 8 | 21 | 23 | 32 | 39 | 49 | 57 | 78 | 118 | 182 |
|---|---|---|---|---|---|---|---|---|---|---|
| B | 15 | 12 | 10 | 8 | 7 | 6 | 5 | 4 | 3 | 2 |

A 3-digit checksum misses about 1 random error in 997 at any length. Long codes cannot keep the 8-word bound, because 182 weights cannot all avoid one another's small ratios mod 997.

**How the weights were chosen (informative).** Candidates 1–996, excluding w₀…w₇, were ordered by SHA-256(`healpix-bip39-weights:<c>`). Weights were then added greedily, at each step taking the candidate that ruled out the fewest others. The requirement was relaxed tier by tier, B = 12, 10, 8, 7, 6, 5, 4, 3, 2, until there were 182 weights, so that shorter codes get the stronger guarantee. The table above, not this procedure, is normative.

## 3. Vectors (English list)

True indices come from the path whose face is the first byte mod 12 and whose digits are bytes & 3 of SHA-256(`bip39-long-v1:<mode>:<N>:<i>`), i = 0, 1, … (`pathOf` and `trueIndices` in the oracle). The passphrase is `correct horse battery staple`. Codes longer than 21 words are given by SHA-256.

| Mode | N | Code |
|---|---|---|
| plain | 9 | `profit-seek-proud-fiscal-grass-detail-lake-legend-pig.060` |
| plain | 21 | `boy-quarter-hundred-drastic-output-board-potato-remember-fence-outside-injury-misery-labor-cruel-skate-item-talent-champion-winner-click-bonus.374` |
| plain | 49 | SHA-256 `f314d40a18eadac4d9ad6908d9152e1285ee7ac127e483b2e208d5afaf35099e` |
| plain | 100 | SHA-256 `e1245498bd0d6fb64357bbc410a27da9dde50a63c668487d47786498864918cd` |
| plain | 182 | SHA-256 `f9f417f20ce47056c0fb67547059b3cbcdf0069cd529c3a517124c9f56edd9b9` |
| pass | 21 | `label-toilet-setup-cloud-sentence-kingdom-kiwi-tomato-hub-among-spend-random-curve-harvest-tiny-pipe-fitness-wise-legend-cereal-unlock.099` |
| obf | 21 | `another-super-proof-wonder-clog-song-myself-relief-glare-occur-chase-twelve-hidden-tomato-usual-wink-pact-later-post-response-private.470` |
| pass | 182 | SHA-256 `f76983e322973e4e153e146ec32a0a00dd34b54b50cd911729d2ebf47f87a646` |
| pass+obf | 182 | SHA-256 `0a0751b8a30453362b37f6e52ddc1a11c98c4d53562c64449bdeb235c8dadcde` |

## 4. Cost

The passphrase and obfuscation layers each reshuffle a 2,048-entry row for every word. In Node, 182 words take about 1.5 s per layer. Plain codes cost nothing extra.
