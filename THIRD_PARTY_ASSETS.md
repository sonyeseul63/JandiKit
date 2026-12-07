# Third-party assets

## Included in the E3a.1 comparison

[Kenney Nature Kit](https://kenney.nl/assets/nature-kit) by Kenney is offered under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The four untextured GLBs came from the [Vestige redistribution](https://github.com/milnet01/Vestige/blob/main/ASSET_LICENSES.md#nature-props--assetsmodelsnature), which identifies them as Kenney Nature Kit 2.1. The GLB bytes in this repository are unchanged. At load time JandiKit bakes mesh transforms and material colors, adjusts the palette, and normalizes height, footprint, and base position. Original GLBs have a Y-up basis.

| File in `public/models/kenney-nature` | Comparison slot | Bytes | SHA-256 |
|---|---|---:|---|
| `grass.glb` | Grass, 1–3 | 11,496 | `260e41d3e5f2472492ed7b475c5b92a30b13ce2bad408535b5ff50574d4575e7` |
| `plant_flatTall.glb` | Tall leaf plant in the fern slot, 4–9 | 3,480 | `b192523736f32754788de4dc7a5dcf30a58322b260ec8969120c91432a10b633` |
| `tree_detailed.glb` | Broadleaf tree in the birch slot, 10–19 | 31,412 | `c041daf2f0fb1d49e4325227cbcd58667adbe51e9b55e8c1f0a94b74cc521b3b` |
| `tree_pineDefaultA.glb` | Pine, 20+ | 17,220 | `60d8f352fa3659ed275e06cbddfecf8f92c8effe2977c2f2d7b29b6c9b582e46` |

## Added for E3b

The following files have the same Kenney Nature Kit CC0 source and use the same Vestige redistribution as the E3a.1 files. JandiKit scales `tree_default.glb` for the sapling slot, applies an autumn foliage palette to `tree_fat.glb`, and uses the alternate pine silhouette in the fir-style slot.

| File | Bytes | SHA-256 |
|---|---:|---|
| `flower_yellowA.glb` | 7,120 | `8a3b08cd2ca411c21f9c581d5bda651d78b13c50cba45ad8fa0389398ead6d1d` |
| `plant_bush.glb` | 4,396 | `ae7b1beb39e242b13f5f29e3ec23ef21034b814f82297b8aa00a9bf4e1b09590` |
| `tree_default.glb` | 9,428 | `562d29638c902de3c7bee465d3a53bb77117efbc392ae04ed894faf6b5dc691d` |
| `tree_fat.glb` | 5,576 | `84b262c5dda3a91ac6c95f9d8b23a0ebbb1951d678c0e1375d3e32623cc43ee2` |
| `tree_oak.glb` | 14,644 | `d7fd8773674928c50c11b66d12c636d49bdcc15a8b1c7fbb98e6f63a3439a3f3` |
| `tree_pineDefaultB.glb` | 18,180 | `a752ea5775c6fb17513f764d57ead534f44dfdd85188b842995ac9ba0e7065c1` |

## Reviewed candidates

- [Quaternius Ultimate Stylized Nature Pack](https://quaternius.com/packs/ultimatestylizednature.html). CC0 and 63 models. Textured glTF and normal maps make it a candidate for a richer look and for closer species matches. Its model and texture costs need to be measured from selected files.
- [Quaternius Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html). CC0 and 116 models across the full kit. The free tier provides a subset. The full kit’s species list and the Source tier’s shaders do not establish availability in the free archive.
- [Kenney Nature Kit](https://kenney.nl/assets/nature-kit). CC0. The four verified GLBs provide a lightweight visual baseline and cover the four contribution bands with two species substitutions.

The Quaternius findings are based on the official pack pages. No Quaternius files are bundled, and the two Quaternius packs have no measured render or loading results in this comparison.
