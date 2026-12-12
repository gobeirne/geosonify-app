# healpix-keyed-orders-v1 — passphrase and obfuscated HEALPix codes past order 73

**Status: FROZEN 12 December 2026.** Oracle: `node spec/healpix-keyed-orders-v1-reference.js --selftest`, which loads only the healpix-pass-v1 and healpix-obf-v2 oracles and must reproduce every vector below.

## 1. What this changes

FROZEN-HEALPIX-PASS-V1.md §1.0 clamps the order of passphrase and obfuscated HEALPix codes to 1–73 on encode and decode. That bound was the app's order cap when the format was frozen; nothing in the derivation depends on it. From 12 December 2026 the bound is **1–999**, the same as plain HEALPix codes (core profile §7, v1.4), for:

- the healpix-pass-v1 keyed permutation (FROZEN-HEALPIX-PASS-V1.md §1.1–1.3);
- healpix-obf-v2 (HEALPIX-OBF-V2.md §2);
- the healpix-pass-v1 obfuscation, which is decode-only (FROZEN-HEALPIX-PASS-V1.md §5.3, HEALPIX-OBF-V2.md §1).

Every derivation, chain, shift, pipeline order and serialization is unchanged. Each simply continues for every level up to the code's order k. HEALPix BIP39 word codes (1–8 words, at most order 42) are not affected.

## 2. Compatibility

- **Orders 1–73.** Every code is byte for byte what it was. Every published vector in FROZEN-HEALPIX-PASS-V1.md and HEALPIX-OBF-V2.md is unchanged, and their oracles still reproduce them.
- **Orders 74–999.** These codes are new. No encoder has written one before: the app clamped to 73 when encoding, and a decoder clamped to 73 when decoding.
- **Overlong keyed codes (decision D10).** A keyed code with more than 73 levels, or with `@k` above 73, used to decode at order 73. It now decodes at its full order. For a passphrase code this moves the point only within its order-73 cell, because the permutation of a level depends only on the levels above it. For an obfuscated code the whole path changes, because obfuscation is keyed by the levels below. No encoder ever produced such a code, so no code anyone made changes meaning. This reading was decided, not recovered, as in core profile D7.
- **Prefixes.** The order-73 prefix of a deep passphrase code is the order-73 passphrase code of the same place (the oracle checks this). Obfuscated codes have no prefix property at any order (FROZEN-HEALPIX-PASS-V1.md; HEALPIX-OBF-V2.md).

## 3. Vectors

True paths: the face is the first byte mod 12, and each digit is a byte & 3, of the stream SHA-256(`keyed-orders-v1:<mode>:<order>:<i>`), i = 0, 1, … (`pathOf` in the oracle). Passphrases: `Back Bay` (pass) and `kia ora` (pass+obf2). The pipeline is permute, then obfuscate, then serialize, as frozen. Codes above order 137 are given by length and SHA-256.

| Mode | Scheme | Order | Code (or length · SHA-256) |
|---|---|---|---|
| pass | hp64 | 100 | `9UxSLiCkjMb0xn-RByTKVe5cTfLpJRwFc1Q` |
| obf2 | hpquad | 100 | `f8.2130210030233213112110033033100331212131230002103130223111302102121130001312303232201003023212330320` |
| pass+obf2 | hphex | 137 | `ACA49B105F6FE27C7C09D0C26D52F6B66252C44D33C0564A5CCEF2D8F508170E8410A8` |
| pass | hphex | 999 | 501 · `06638bc21a9bca99172910f5b9d797ef155cde118cdddeb88646b91da72fcdb6` |
| obf2 | hp64 | 999 | 334 · `e47a6b0138dd6e4d71c238695a3cefb5d5a4291349e8c0711df20382888611de` |
| pass+obf2 | hp64 | 999 | 334 · `0c329ef7a0df902c3662464660b0cbf8a1b3480d61b64658978dccf20842b60f` |

Legacy obfuscation, decode only, order 120: the oracle's `OBF1` (code and true path, as hpquad).

## 4. Cost

Encoding is linear in the order for a passphrase and quadratic for obfuscation, because each level's key string includes every level below it. In the app, a keyed code at order 999 takes about 60 ms to encode.
