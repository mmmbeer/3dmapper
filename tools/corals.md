# Reef geometry

The five meshes come from the Smithsonian Institution's [Coral Collection](https://sketchfab.com/Smithsonian/collections/coral-collection-916e2f4fe95f4bc995729415b0a07cfe). Each source is marked [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Links in the second column open the corresponding Smithsonian Voyager manifests.

| Specimen | Source triangles | Up | Base trimmed | Output triangles |
| --- | ---: | --- | ---: | ---: |
| [Madrepora humilis](https://sketchfab.com/3d-models/madrepora-humilis-3b0705ef74fb41fba4c9557277305335) | [20,000](https://3d-api.si.edu/content/document/c921c012-5a3e-4e6f-9c24-7dda761115f4/scene.svx.json) | Y | 20.5% | 658 |
| [Acropora cervicornis](https://sketchfab.com/3d-models/acropora-cervicornis-9753e14450564b558c95eaa1a6a461bc) | [20,000](https://3d-api.si.edu/content/document/31d1de41-2c76-46bd-8484-afb32e969431/scene.svx.json) | Y | 0.0% | 510 |
| [Madrepora conigera](https://sketchfab.com/3d-models/madrepora-conigera-d07474d657dd44108326a472b6484fb7) | [20,000](https://3d-api.si.edu/content/document/1003b2ed-7d72-44c7-9917-9273db332b38/scene.svx.json) | Z | 17.0% | 489 |
| [Gemmipora brassica](https://sketchfab.com/3d-models/gemmipora-brassica-8d7bbce5f0864f9c88f827dd3fe40430) | [19,982](https://3d-api.si.edu/content/document/dc07b41e-2a0e-4e76-a02b-ed36751fb0d0/scene.svx.json) | Z | 12.4% | 466 |
| [Astraea (Fissicella) favistella](https://sketchfab.com/3d-models/astraea-fissicella-favistella-8a93b3e5d6014ee69da1970e296e847c) | [20,000](https://3d-api.si.edu/content/document/3063aada-c389-4f9a-9ee7-455cd06079b9/scene.svx.json) | Z | 0.0% | 116 |
Use the Web3D Thumb GLB referenced in each manifest, decode Draco and weld coincident positions across UV seams. Rotate Z-up specimens by −90° about X. Remove faces touching the bottom fraction listed above to strip museum stands. Simplify with quadric edge collapse (fast-simplification, aggressiveness 6), discard degenerate faces and compact vertices. Normalize height to [0,1] and center the horizontal footprint in a unit diameter circle. Quantize XYZ to bytes with XZ biased by 0.5. Append triangle indices as little-endian uint16 and encode each record in base64 in dist/coral-scans.js. Colors, proportions and grouping are stylized for the map.
