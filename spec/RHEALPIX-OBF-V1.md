# rhealpix-obf-v1: rHEALPix obfuscation

**Status: DRAFT, 23 December 2026.** Frozen when approved. Once frozen, nothing here changes: new behaviour gets a new version and this decoder is kept forever, because a wrong derivation does not fail. It silently decodes to a plausible wrong cell. Independent oracle: `node spec/rhealpix-obf-v1-reference.js --selftest`, written from this document and the frozen oracles it names, and loading no app code.

## 1. Purpose

Obfuscation gives neighbouring places unrelated-looking codes, so a casual reader cannot see that two codes are close or read a coarser place from the start of a code. It is not encryption: the key is public. Keyed privacy is the passphrase (rhealpix-pass-v1, `FROZEN-GIS-PASS-V1.md`); confidentiality is AES URL mode (`FROZEN-AES-URL-V1.md`).

rhealpix-obf-v1 is healpix-obf-v2 (`HEALPIX-OBF-V2.md` §2) applied to rHEALPix identifiers, changed only in its alphabet sizes and chain tag. Every obfuscated code is still a valid identifier of the OGC-registered rHEALPix grid at the same resolution, so other software reads it as a real, different cell. Obfuscated codes cannot be truncated.

## 2. Tokens

An rHEALPix identifier at resolution k is one face letter and k digits: `[face, d1 … dk]`, with face `N O P Q R S` = 0 … 5 (alphabet size 6) and each digit 0 … 8 (size 9). Only capital face letters are written.

## 3. Obfuscation

```
encode:  out[n−1] = in[n−1]                              (final token unchanged)
         for i = n−2 … 0:
           order  = GPV1_ORDER(size_i, P, "rhealpix-obf-v1:" + join(",", in[i+1 … n−1]))
           out[i] = position of in[i] in order
decode:  in[n−1] = out[n−1]
         for i = n−2 … 0:
           order  = GPV1_ORDER(size_i, P, "rhealpix-obf-v1:" + join(",", in[i+1 … n−1]))
           in[i]  = order[out[i]]
```

- `GPV1_ORDER(N, pass, chain)` is the frozen grid-passphrase v1 shuffle (`FROZEN-FORMAT-SPEC.md`) on a 1 × N row, used unchanged; tokens are decimal integers; `order[p]` is the token shown at position p.
- `P` = `"geosonify-public-obfuscation"`, the public constant healpix-obf-v2 uses.
- Every earlier token depends on all later tokens, so a change at the fine end re-jumbles the whole code.
- A code of one token (resolution 0) is unchanged.

## 4. Pipeline and links

True code → passphrase (rhealpix-pass-v1, if one is set) → obfuscation → shown. Decoding runs the other way.

A link carries an obfuscated code with the flag `j`, as healpix-obf-v2 links do: `?rhealpixj=` for a point, with `d` (delta path) and `r` (every side a rhumb line) as on HEALPix (`?rhealpixjd=`, `?rhealpixjdr=`). A passphrase is asked for with `&pass`, as before. Flags may come in any order, without repeats. These parameters are additions; `?rhealpix=` keeps its meaning.

## 5. Vectors

| True code | Passphrase | Shown |
|---|---|---|
| `S36610843` | | `N67087653` |
| `S36610843` | `Back Bay` | `R44461426` |
| `S36610843075` | | `P58585718825` |
| `S36610843075` | `correct horse battery staple` | `S15211353544` |
| `O14240727687182` | | `Q61721517824132` |
| `N5` | | `O5` |
| `R` | | `R` |
| `P888888888888888` | | `Q243312517382378` |

`S36610843` is Christchurch's Cathedral Square at resolution 8. The oracle also checks that obfuscation is a bijection on every cell at resolutions 1 and 2. On 400 random codes at resolutions 1 to 15, with four passphrases including one outside ASCII, the app's own pipeline (card-renderer's shuffle, `js/lib/geosonify-gis-pass.js`, `js/lib/geosonify-gis-obf.js`) gave the oracle's codes and decoded each back exactly.
