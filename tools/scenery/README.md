# Rebuild Hexgrove scenery

The repository excludes the packed landscape. Follow these steps only if you want to build the optional local pack. Open the editor with `?models=1` to load it. The source meshes come from the owner's Fairway 3D Assets catalog. Keep the original files, textures and signed links outside the project.

1. Export each ID under `models` in `sources.json` as a GLB to a private scratch directory. Name each file after its key, such as `cottage.glb`. Use Fairway's default textures.
2. Copy this tools directory into a scratch checkout or install meshoptimizer 1.3.0 outside the project in an ancestor directory. Run the commands below from the project's `tools/scenery` directory. Python needs NumPy and Pillow.
3. Run `node --test` at the project root. Review the walls, foliage and bridge approaches in the editor before publishing.

```sh
python3 bake.py /path/to/exports /path/to/scratch
node pack.mjs /path/to/scratch
```

The reader targets the static, single-mesh Fairway exports listed here. It samples the color atlas at vertex UVs, applies the map palette, combines aligned parts and normalizes each model to its placement box. The packer simplifies the geometry, welds vertices, and stores indexed triangles and sRGB colors. The renderer reuses one geometry per model. Terrain, paths and water surfaces remain procedural.

## Road surfaces and castle gate

Export the GLBs for the five Fairway IDs listed in `dist/path-models.js`. Run `node tools/scenery/paths.mjs /path/to/paths/*.glb` from the repository root to rebuild the normalized geometry in `dist/paving-kit.js`. The build requires the complete set of four surfaces and the Knights castle gate. It rejects missing or duplicate models before writing the pack. The renderer supplies terrain lighting and bends each tile to meet the roadbed.

## Birds

The following models come from Poly Pizza under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Hexgrove simplifies the geometry, adjusts the poses, bakes the material colors and adds wing animation. The editor displays attribution and the original links in Help under Bird model credits.

| Artist | Model | Pose |
| --- | --- | --- |
| Poly by Google | [Bird](https://poly.pizza/m/8Ph79kHbt9s) | Flying |
| Poly by Google | [Parrot](https://poly.pizza/m/dpl7B31PqWX) | Flying |
| Poly by Google | [Flying gull](https://poly.pizza/m/eMNhHDZakYp) | Flying |
| Poly by Google | [Flying seagull](https://poly.pizza/m/6Tpj_vcWP3f) | Flying |
| Robert Mirabelle | [Eagle](https://poly.pizza/m/1Z5L1v0bfu7) | Flying |
| Poly by Google | [Parrot](https://poly.pizza/m/dfNjMLtO0pd) | Resting |
| Poly by Google | [Seagull](https://poly.pizza/m/0WRzrtCIIRp) | Resting |
| Poly by Google | [Eagle](https://poly.pizza/m/d7CSLvsHULY) | Resting |
| Poly by Google | [Penguin](https://poly.pizza/m/fBXvsC6pe_V) | Standing |

Save each GLB outside the project using the Poly Pizza model ID as its filename, such as `8Ph79kHbt9s.glb`. Run this command from the project root with Blender 4.3.2.

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/scenery/birds.py -- /path/to/birds
```

The bake writes indexed triangles, colors and source IDs to `dist/bird-models.js`. The app animates these models in `dist/bird-flight.js` without loading rigs or external textures.

## Caves and crystals

Place the original Fairway FBX files listed in `outcrops.py` in a private directory. Run `blender -b --factory-startup --python-exit-code 1 --python tools/scenery/outcrops.py -- /path/to/fbx` from the project root. The bake adapts the two entrances to the overhead camera, closes their backs and colors the crystal facets for instance tinting. Keep the generated `dist/outcrops.bin` local alongside `dist/landscape.bin`. Open the editor with `?models=1` to load both packs.

## Dragons, krakens and sharks

Download the GLBs to a separate folder and name each file after the linked model ID.

| Model | Creator | License | Adaptation |
| --- | --- | --- | --- |
| [Dragon](https://poly.pizza/m/VBvzjFIYws) | Quaternius | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Flying poses and brighter wing colors |
| [Octopus](https://poly.pizza/m/9-b6-yqrwEe) | Poly by Google | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Kraken colors and tentacle animation |
| [Shark](https://poly.pizza/m/YYsK3gRCBZ) | Quaternius | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Simplified mesh, adjusted colors and swimming poses |

Run the following command with Blender 4.3.2 to rebuild the indexed triangles and signed 8-bit poses in `dist/creature-models.js`. Keep the original files outside the project.

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/scenery/creatures.py -- /path/to/creatures
```

Open the editor with `?models=1` to use the optional creature pack.
