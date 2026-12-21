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
