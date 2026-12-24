# Hexgrove performance review

## Brush performance at a river crossing

A landscape brush such as Ridge, Pond or Wildflowers now recomputes up to 144 terrain vertices per hex on a warm worker. The earlier one-hex test at the origin recomputed 841. The worker still checks for changes to the finished riverbanks and roads beyond that area. Changes to the base biome, canopy, climate, scale or mountain layers still use the broader terrain calculation.

For terrain lines, the worker compares the old and new effects on each vertex, including overlaps and the direction of an escarpment. The vegetation pass checks both the old and new pond, lava, bridge and lake footprints so that erasing a feature can restore plants. Moving a crossing still requires new grading and may require a new route texture. The grading loop reuses segment lengths and squares the distance ratio twice.

### Reproduce the measurements

Run `node benchmark-brushes.mjs /path/to/v132` with Node 24. Each version runs in its own worker on the same forested island. The recorded timings use a private landscape pack. If either checkout lacks the pack, both runs use procedural scenery. The map contains a river, a lake, a mountain range and two roads. Each trial paints the feature and restores the original map. The benchmark alternates version order, discards two warmups and reports the median of eight placements. Add `--all` for a 77-case sweep covering the terrain palette, seabed, lines, a seven-hex brush and a segment. The sweep uses one measured placement per case, so use it for coverage only.

The preview column measures time until the first terrain patch. Ready time includes roads, water and scenery. Kelp updates the seabed directly and has no separate preview. The fixture uses synthetic route pixels. These measurements exclude browser canvas readback, GPU rendering and storage. Host load varies, particularly for short operations.

| Brush | Ready before (ms) | Ready after (ms) | Preview before (ms) | Preview after (ms) |
| --- | ---: | ---: | ---: | ---: |
| Canyon | 349.1 | 223.4 | 18.3 | 12.1 |
| Mountain pass | 241.7 | 142.9 | 12.8 | 11.5 |
| Escarpment | 292.3 | 218.5 | 17.1 | 9.1 |
| Fjord | 265.8 | 195.4 | 14.7 | 8.6 |
| Pond | 244.8 | 67.4 | 9.0 | 4.6 |
| Volcano | 292.6 | 113.6 | 11.2 | 9.7 |
| Ridge | 133.4 | 123.9 | 11.7 | 2.1 |
| Wildflowers | 43.7 | 25.8 | 15.5 | 2.3 |
| Taiga | 190.7 | 171.5 | 10.0 | 8.8 |
| Mountains | 194.5 | 181.0 | 18.7 | 20.5 |
| Ice | 155.7 | 154.8 | 8.0 | 11.6 |
| Kelp forest | 8.8 | 9.2 | N/A | N/A |
| Seven hills | 177.4 | 178.4 | 23.0 | 21.8 |
| Ridge segment | 97.1 | 98.8 | 8.5 | 2.3 |

The paired runner compares the terrain positions and colors, seabed depth, road heights, crossings, river channels, lakes, lava flows and settlement plans after each placement and restore. The generation tests also compare instance transforms and colors to fresh generation and check that all 19 landscape brushes and rerolls stay local.

## Forest brushes at river crossings

The alpine forest brush combines a mountain and a removable canopy. The mountain uses the same ridge solver as neighboring peaks. Newly generated maps use this combination too. Loading a saved snow forest keeps its original elevation. Repaint it with Alpine forest to raise it.

When a crossing moves or a lake changes, the worker keeps distant trees. It checks the old and new lake and bridge footprints, changed terrain and graded roads, and blocks of pixels where route clearance changed. Road and settlement reuse still requires a matching surface. A brush that touches no old or new mountain reuses the ridge graph. Ridge edits update the area within reach of each added or removed segment, including branches that change away from the stroke.

Run `node benchmark-forests.mjs /path/to/v131` with Node 24. The test paints a single hex near two roads, a river, a lake and a mountain range on a forested island. It alternates version order, restores the starting hex between edits, discards two warmups and measures ten placements per brush. Version 131 painted alpine forest as flat snow, so the comparison uses the equivalent mountain and forest layers submitted together in one update.

| Brush | Median ready time before | Median ready time after | Preview before | Preview after | Terrain vertices sent before and after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Taiga | 359.8 ms | 188.8 ms | 10.0 ms | 8.7 ms | 1,221 to 1,221 |
| Wooded mountain | 338.5 ms | 196.9 ms | 24.5 ms | 18.6 ms | 5,561 to 3,459 |

The recorded timings use a private landscape pack. If either checkout lacks that pack, the benchmark uses procedural scenery for both runs. The preview measures the initial terrain patch. Ready time includes the final road, water and scenery updates. The worker fixture uses a synthetic route canvas and excludes GPU rendering, browser readback and storage. Host load varies. In the final paired run, the full update took 48% less time for taiga and 42% less time for the wooded mountain.

The benchmark compares heights, bridges, channels, lake records and settlement plans after each change. Run `node --test generation.test.mjs ranges.test.mjs incremental-routes.test.mjs route-atlas.test.mjs` to check placement against clean generation, the shared crest, undo, shifted mask crops and separated edits.

## Local watershed updates in version 118

An inland elevation edit invalidates the changed vertices and every upstream vertex whose old escape route passes through them. The worker starts a priority flood at the intact boundary. If a lower outlet improves drainage beyond the old catchment, the search follows it until no better route remains. It rebuilds affected depressions in grid order and checks lake capacity and river paths again. It sends the renderer only the changed flood entries and basin records when both sides have the same prior snapshot.

The worker uses a full flood when it needs drainage but lacks a matching field, ocean connectivity may have changed, the brush touched more than 16,384 samples or the affected drainage area exceeds 8,192 vertices. An unaccepted worker reply prevents a partial transfer until the renderer receives a complete snapshot. Edits that require no drainage work can still skip the solve entirely.

Equal water levels use the shortest path across flat terrain, then the lower ground and finally the vertex index. This makes local and full solves agree regardless of queue order. On maps with tied outlets the derived route can differ from version 117. Saved strokes are unchanged.

Run `node benchmark-flood.mjs /path/to/v117` with Node 24. The benchmark raises and lowers an inland hill at 20 locations on two synthetic islands. It alternates execution order and measures 32 changes after eight warmups per map. Timings include the flood and basin labeling. They exclude transport, river drawing, other planning and rendering. The patch size counts grid entries and excludes separate pool records.

| Land vertices | Version 117 full | Version 118 full | Version 118 local | Median patch entries |
| ---: | ---: | ---: | ---: | ---: |
| 11,669 | 8.02 ms | 6.10 ms | 1.06 ms | 232 |
| 69,717 | 36.32 ms | 34.25 ms | 1.86 ms | 311 |

All 80 local results and reconstructed renderer snapshots matched a complete version 118 solve. Water levels and pool labels also matched version 117. Run `node --test flood.test.mjs generation.test.mjs incremental-routes.test.mjs` for repeat edits, changing and merging basins, opening a spillway, undo, shoreline changes and fallback on a large catchment.

Run `node benchmark-paired.mjs /path/to/v117 --lake --long` with matching scenery packs. Over 24 measured edits per brush, median land edit time on the seven-town map fell from 258.4 to 230.1 ms. Forest edits measured 152.3 and 137.0 ms respectively. Canopy edits that preserve elevations already skipped the flood in version 117. The benchmark compares plans, channels and lakes after each edit. All 56 comparisons matched, including warmups. This measures through the ready callback with a synthetic canvas and excludes GPU rendering, browser readback and storage. Host load varies. An earlier short run before the final optimizations measured 305.3 and 326.6 ms for land edits.

## Editing settlements on maps with river-fed lakes in version 117

A lake used to disable district and farm reuse even on a separate island. The worker now compares lake levels, depths and submerged cells in drawing order. It also checks the six neighboring vertices around each submerged vertex when elevations change. A new pool number alone has no effect on the painted shoreline.

If the lake, road and river masks still match, the worker uses its existing pixels and rechecks the affected districts. The renderer can also keep distant underwater scenery when wave, placement and terrain inputs still match. A changed shoreline triggers a fresh mask. Elevation edits still run the watershed calculation so an altered spillway can redirect or drain a lake.

Run `node benchmark-paired.mjs /path/to/v116 --lake` on Node 24 with matching scenery packs. The map has seven towns on one island and a river-fed lake on another. Both versions edit the same hex by the central town. The benchmark alternates workers and discards four warmups per brush and version. It checks the lakes, river channels and settlement plans after each edit. All 28 comparisons matched version 116, including warmups.

| Brush | Measured edits per version | Median before | Median after | Worker requests per edit |
| --- | ---: | ---: | ---: | ---: |
| Switch steppe and grassland | 10 | 502.9 ms | 186.1 ms | 2 to 1 |
| Add or remove forest | 10 | 389.5 ms | 157.8 ms | 2 to 1 |

Timings run from brush submission to the editor's ready callback. The benchmark uses a synthetic route canvas and excludes browser readback, GPU rendering and storage. Run `node --test generation.test.mjs incremental-routes.test.mjs` to compare local edits, lake removal and undo with a clean rebuild.

## Farm planning and river edits in version 116

The worker now reuses fields, tracks and farm buildings across district changes. It checks terrain samples, road grades, access lanes, ports, walls, nearby lots, previous fields and cottages in placement order. A changed input invalidates the affected district. A reused district contributes its terrain reads to the next edit. The cache retains one set of results with a two-million-byte budget for estimated comparison data.

A canopy edit can leave the entire height grid and ocean mask unchanged. In that case the worker keeps the watershed and rechecks inputs to the river and lake solver, including marsh capacity. A change to elevation on a map with active lakes still triggers the complete flood. Mesh updates outside lake rims, bridge landings and leveled town footprints can use local patches. A color change over a channel preserves its cut when the bed, ponds and bank tint inputs allow it.

The worker omits unchanged roads, channels and flood data only when the renderer has accepted the matching terrain and layout. The next complete reply restores missing data after a superseded edit. Undo and redo attach the retained graph to the current editable paths.

Run `node --test generation.test.mjs incremental-routes.test.mjs` to check the cache against clean generation. The tests cover a lake spillway opening, canopy edits and undo near an active lake, a graded town, a bridge, changing riverbank soil and skipped worker results.

### Paired timings

Run `node benchmark-paired.mjs /path/to/baseline` on Node 24. Add `--towns` to edit the central settlement in a ring of six other towns. That comparison checks every plan against the baseline after stopping the timer. Use the same scenery pack in both checkouts.

The baseline is version 115 (`2d23a95`). The table shows median milliseconds from brush submission to the editor's ready callback after four warmups per version. The workers run in alternating order with a synthetic route canvas. Timings exclude browser readback, GPU drawing and storage. The benchmark ran separately from the test suite. Small differences can reflect host load.

| Edit | Samples per version | Before (ms) | After (ms) |
| --- | ---: | ---: | ---: |
| Emerald Reach, switch steppe and grassland by the city | 16 | 206.5 | 204.9 |
| Emerald Reach, add or remove forest by the city | 16 | 72.6 | 63.0 |
| Emerald Reach, add grassland far from settlements | 10 | 47.5 | 45.0 |
| Erase a forest segment inside a large woodland | 10 | 29.5 | 29.5 |
| Add grassland on a blank map | 10 | 29.6 | 31.2 |
| Seven towns, switch steppe and grassland by the central town | 10 | 428.3 | 188.2 |
| Seven towns, add or remove forest by the central town | 10 | 262.0 | 130.0 |

The largest savings were on the seven-town map. The resulting plans matched version 115 for every edit, including warmups. The narrower city scenario showed a smaller change. Blank-map edits took 1.6 ms longer in this run. An earlier comparison overlapped the full test suite and produced noisy timings, including slower city edits.

### Remaining work

- Changes to active lake elevations still require a full watershed solve. Changes to the road mask, bridge layout or village definitions can still force complete district planning.
- The renderer still replaces scenery batches. Large forests and detailed underwater habitats can dominate the cost of local edits.
- The queue coalesces pending strokes. A running job can delay the next one, and an immediate export can require synchronous completion.

## Editing near cities and rivers

A CPU profile of the Emerald Reach benchmark showed that both land and canopy edits ran the street planner, graded roads, copied entire terrain arrays and read back the route canvas. In the canopy case, none of the 103,041 finished elevation samples changed. The worker now keeps the existing road and river mask when its inputs match and finishes planning in the same request. It tracks each settlement's terrain and road samples, including rejected sites. A changed port also invalidates later placements that could conflict with it.

When a grade remains valid, the renderer keeps its geometry and receives updated soil colors. A local brush sends the dry and finished vertex values it touched, including any river or town changes outside the brush. A skipped worker commit, large change or lava flow still requires a complete transfer. Forest placement shares its spatial index with ground generation. Unchanged plans keep their clearance data.

Run `node benchmark-paired.mjs /path/to/baseline` with the site source and model pack in both checkouts. This comparison used version 110 (`8dfcc6f`) and Node 24. Each version has a separate worker and scene. The runner reverses execution order every two actions and excludes four warmups per brush and version. Medians measure submission through the ready callback. The fixture includes worker messages and scene updates. It excludes GPU drawing, actual browser canvas readback and storage. Host load varied substantially, so use job counts and vertex counts as the more reproducible checks.

| Action | Samples per version | Before | Updated | Worker requests | Terrain vertices sent |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alternate steppe and grassland beside the city | 16 | 832.8 ms | 532.8 ms | 2 to 1 | 103,041 to 841 |
| Add and remove forest beside the city | 16 | 426.1 ms | 140.2 ms | 2 to 1 | 103,041 to 841 |
| Paint grassland away from settlements | 10 | 90.8 ms | 56.9 ms | 1 | 1,296 |
| Erase a segment in a 331-hex forest | 10 | 67.3 ms | 40.9 ms | 1 | 812 |
| Add land to a blank map | 10 | 25.7 ms | 21.6 ms | 1 | 1,296 |

The paired run preceded two follow-up changes. Remote edits now preserve underwater scenery when its terrain, waves, access and placement inputs remain valid. An immediate export stops a superseded worker and its timeout before synchronous completion. The timing table assigns no additional savings to these changes.

## Atmosphere during editing

The viewport cancels the pending placement survey and hides both atmosphere batches on pointer down. It also skips the survey during camera changes, terrain generation and hidden tabs. After 230 ms of inactivity, it checks the current terrain and camera. The survey yields between groups of locations and uses the map seed for stable placements. Only visible effects enter the animation loop. They share the existing cached landscape, motion clock and GPU fence. One reusable mesh holds moving geometry and a second holds the beacons and mill buildings.

Birds default to Match activity. Subtle, Standard and Lively allow up to 3, 5 and 8 flying or resting birds per view. Low quality uses 2, 3 and 4. Minimal keeps the previous one-bird limit. Rainforest hover can still add two parrots once every 45 seconds. At peak activity the birds use at most 2,350 triangles in the shared 5,120-triangle motion buffer. They need no extra draw call, animation mixer or texture load.

The idle survey reads existing rainforest tree transforms and tracks the highest crown per hex. Once the camera settles, the renderer favors birds near the focus, then adds other species in open areas of the view. It keeps the facet order for each resting bird until the camera direction changes.

Run `node --test atmosphere.test.mjs` for placement, settings, animation and cancellation checks. Run `node benchmark-atmosphere.mjs` separately with the site scenery pack available. The benchmark alternates Off and Subtle in balanced sets. Both groups have the same idle interval. Each burst paints 14 tiles on Emerald Reach and discards the first three samples. The output gives the sample count, median and 95th percentile in that order. Time measurements exclude real canvas readback, storage and GPU rendering.

| Setting | Measured edits | Median time to worker completion | Worker jobs per edit |
| --- | ---: | ---: | ---: |
| Off | 176 | 46.0 ms | 1 |
| Subtle | 176 | 50.0 ms | 1 |

The 95th percentile was 158.9 ms with activity off and 133.7 ms on Subtle. These measurements describe a single run on a shared host. The benchmark fails if the atmosphere updates or either batch remains visible during a brush stroke. Earlier runs with unequal idle intervals had more variable tail latencies.

## Terrain edits beside a city

The worker records which cells, features, variants and terrain samples the street planner uses before it plans farms. A canopy edit can now trigger a new farm layout while retaining the streets. Reuse also depends on matching road and river geometry, bridge positions, settlement inputs and route pixels. A new surface still checks the fine road elevations against the previous surface. Changed streets, parcels, stops, piers and route coverage invalidate nearby vegetation. The worker discards the pending cache on a superseding route request.

The road grader compares the complete ordered list of segments affecting each tile. It reuses projection weights and target grades while applying the latest terrain heights, water and soil colors. It keeps one pass, with a limit of 400,000 refined vertices. Town lots reject collisions before probing the route back to the plaza. Opposite fields share one road clearance calculation.

Run `node benchmark-city.mjs` on Node 24. On Emerald Reach, the benchmark alternates steppe and grassland at hex (2, 0), then adds and removes forest on that hex. Each process discards three warmup edits per brush. The comparison uses the previous release (`7732db7`), the update twice, then the previous release again. The table reports the median for 14 measured edits per brush per version. Timings include the worker and the editor ready callback with bundled models. The synthetic canvas excludes real browser readback, GPU rendering and storage. Shared host load varies.

| Brush | Previous | Updated | Time reduction |
| --- | ---: | ---: | ---: |
| Steppe and grassland | 1223.5 ms | 881 ms | 28.0% |
| Forest | 976 ms | 588 ms | 39.8% |

Edits that change street inputs still replan the towns. Active river-fed lakes and volcanoes use the conservative rebuild when a layout changes. The river solver now orients bypasses between junctions before accumulating flow. Currents check for reversals on the final terrain before placing rapids, waterfalls and spray. Saved strokes remain unchanged.

## Land and feature edits after version 67

The renderer retains river currents and paving when the layout, sampled heights and stone-road climate inputs still match. The generation worker marks the area used by the river mesh and bridge landings. When a small edit falls outside it and the renderer has the previous result, the worker can send only the changed terrain samples. Skipping a result during rapid painting forces a complete surface transfer on the next accepted commit.

The vegetation cache checks actual changes to soil, tree cover, elevation and moisture, plus the influence of the painted cells. It no longer regenerates every stand near every vertex considered by the terrain brush. The coast planner indexes neighboring ocean hexes once.

A stable volcano or lake can retain its district layout. The worker checks the lava routing samples, deposits, ocean connectivity, lake geometry and surrounding triangles before reusing the result. Changes to those inputs and growing lava outlets still require a fresh layout. River-fed lakes still trigger a watershed solve. Graded settlements and active lakes use the full mesh pass.

Run `node --test generation.test.mjs incremental-routes.test.mjs coast.test.mjs shelf.test.mjs performance.test.mjs` for the focused regression checks. The tests compare incremental edits with clean generation, including undo and skipped edits. They also verify retained rendering objects, changed terrain samples, wave reuse and river footprint invalidation.

Run `node benchmark-edits.mjs` under Node 24. The comparison uses the same seeds, bundled scenery and synthetic canvas in both versions. Run the original (`2c03154`), the update twice, then the original again in separate processes. Each pass discards three warmups per map. The table shows medians over 22 edits per version. Ready time runs from brush submission to the editor callback. First patch measures when the preview arrives. Both exclude GPU rendering, real canvas readback and local storage. Host load varies.

| Scenario | Before ready | After ready | Before first patch | After first patch |
| --- | ---: | ---: | ---: | ---: |
| Add grassland away from Emerald Reach settlements | 335.5 ms | 146 ms | 55 ms | 33.5 ms |
| Remove one forest segment within 331 wooded hexes | 216.5 ms | 141.5 ms | 35 ms | 34 ms |
| Add grassland starting from a blank sea | 98 ms | 71.5 ms | 31 ms | 16.5 ms |

## Route texture updates in version 58

The renderer keeps the 3,072 × 3,072 texture and its existing map coordinates. It compares the cropped road, river and lake pixels that placement already reads. It includes the previous and current bounds of lava, river outlets, streets, plazas and farms so removing a feature clears its old location. Farm and landmark edits restore the saved base pixels under these overlays and skip drawing all the roads and channels again.

For a WebGL check, start with grassland extending six hexes around the origin. Draw a dirt road of width 0.34 through (1, −1.4), (2, −1) and (3, −1.3). Move the middle point to (2, −1.5), then erase the road. Compare each frame with the same view after forcing a full texture update. The browser test used a 320 × 248 viewport. All three frames matched byte for byte.

| Edit | Uploaded rectangle | Base-level RGBA bytes |
| --- | --- | ---: |
| Add | 110 × 33 | 14,520 |
| Move | 104 × 32 | 13,312 |
| Erase | 110 × 24 | 10,560 |
| Full texture | 3,072 × 3,072 | 37,748,736 |

These figures measure upload size. They exclude GPU mipmap generation and say nothing about frame rate. Actual route changes still draw the base network into the canvas. For combined mask bounds over two million pixels, the renderer skips the pixel comparison and uses the combined bounds. The first upload and edits covering more than 40% of the texture use a full upload. Widely spaced settlements and farms can expand the upload area. Run `node --test route-atlas.test.mjs performance.test.mjs` to check the bounds, erasure, texture selection and layout reuse.

## Single-hex edits in version 56

The generation worker keeps the road graph for unchanged paths. It reuses the ocean mask when no vertex crosses sea level. For small shoreline changes it floods a box around those crossings and checks connectivity along its boundary. Splits, new connections to enclosed water, large changes and edits at the map edge use the full ocean flood.

For rivers without active lakes, the worker records sampled terrain, ocean queries, drainage paths, depression rims and map cells used for the last solve. If these inputs still match, it reuses the channels and skips the watershed calculation and transfer. A new spring computes the current watershed on demand. Changes to river inputs, villages, vents or paths and edits on maps with active river-fed lakes still require a fresh solve. Terrain carving, bridge checks and rendering still run.

Run `node --test incremental-routes.test.mjs mountain-rocks.test.mjs` to check reuse against clean solves, blocked outlets, strait connectivity and rock placement. Run `node benchmark-edits.mjs` to measure edit latency. Compare the same map and scenery mode across runs.

## Editing latency after version 54

A second stroke could run the unfinished worker job again on the UI thread. Painting now uses the displayed surface. Tools that require a current network or district wait for the worker and replay their samples in order. Ground changes near point settlements sample just the supporting triangles before saving. Short clicks can display a ground patch before the final scene arrives. Only the finished edit requests updated shadows.

The worker tracks terrain samples and cell values read during road grading, town planning and farm placement. It checks the completed layout revision, routes, bridges, local terrain and land use before reusing a roadbed, plan and painted atlas. This removes the second worker request on qualifying edits. Affected layouts, active volcanoes and river-fed lakes retain the complete pass. The renderer keeps the previous water and roads during a brush preview. Features that depend on the result can appear a frame or more after the initial ground.

Trees and ground cover reuse packed transforms by forest bin and hex. Reuse requires a matching layout and model mode. Changes to ridges, wetness, soil or adjacent cells invalidate nearby entries. The cache retains one layout and trades additional memory for lower placement time. Coast calculations reuse unchanged wave inputs and limit shoreline sweeps to the bounds of land and enclosed water with a margin for propagation and gradients.

### Reproduce the comparison

Run `node benchmark-edits.mjs` under Node 24. For the baseline, copy that script and `worker-fixture.mjs` beside the original dist directory at Site commit `ae86790`. Run baseline, updated, updated, baseline in separate processes. Each run discards the first three edits and measures the next eleven per map. The table shows medians over 22 edits per version on a shared host. Times start at brush submission. The first patch is available for display before the final ready callback.

| Scenario | Version 54 ready | Updated ready | Updated first patch |
| --- | ---: | ---: | ---: |
| Add grassland away from Emerald Reach settlements | 192.5 ms | 72 ms | 8.5 ms |
| Remove individual forest segments in 331 wooded hexes | 116.5 ms | 31 ms | 6 ms |
| Add grassland starting from a blank sea | 26.5 ms | 17 ms | 5 ms |

The recorded measurements use a real worker, a private landscape pack and synthetic canvas pixels. The benchmark runs with procedural scenery when the optional pack is absent. Compare runs that use the same scenery mode. It excludes GPU rendering, actual canvas readback, input handling and storage. Results vary with map content and device. The browser check covered painting land, adding forest and undoing both edits. Run `node --test --test-concurrency=3 *.test.mjs` for regressions. Tests compare worker results to clean generation and check invalidation, cancellation and ordered input.

### Remaining issues recorded at version 55

1. **Medium.** Hydrology still runs across the grid. Changes that affect routes, flooded basins, lava or settlement inputs can require complete planning. A new stroke can supersede a result but cannot interrupt a calculation already running.
2. **Medium.** Route changes still repaint and upload a 3,072 by 3,072 texture. Final shadow passes, paving and currents can cost more on integrated GPUs. Measure frame time and upload costs on target hardware.
3. **Low to medium.** Some full terrain arrays still cross the worker boundary. Dense imports increase peak memory. Profile retained buffers before changing transfer ownership.
4. **Low for routine painting.** Releasing complex route or region drawings before the preview is ready, seeding island rivers and exporting PNGs can still require synchronous work.
5. **Low for typical maps.** Saving the current map and bounded undo history still uses synchronous browser storage. Large imported maps and long stroke histories are the main cases to monitor.

## Earlier reviews

The baseline is Site version 33, commit `1481a10`. Reproduce the checks with Node 24 and `node --test *.test.mjs`. The application is a static browser editor. Its runtime has no separate service processes. All app modules are reachable from the entry point. The import map now gives each one a single versioned URL. No unused service or deprecated runtime script needed removal.

## Changes

| Area | Previous behavior | Current behavior |
| --- | --- | --- |
| Erase | Each successful hit rebuilt routes and sometimes scenery. Release repeated work. | Collect hits against a stable scene. Highlight them on the overlay. Apply one edit on release. Cancellation discards pending hits. |
| Terrain | Pointer events competed with draws and shadow passes. Each ground update scanned all 103,041 vertices for the bounding sphere. | Combine stamps per frame. Flush outstanding changes on release. Use conservative fixed bounds. Wait for a pause before rebuilding preview vegetation. |
| Farm and landmark edits | Rebuilt drainage, graded roads, bridge geometry and paving. | Reuse the route graph, mesh, water mask and paving. With volcanoes, replay the full pass to preserve the lava overlay. |
| Spatial queries | Repeatedly checked distant plots, lots, tracks and river segments. | Filter with padded spatial buckets before the exact geometric test. Keep an overflow list for long segments. |
| Route texture | Every route pass read 3,072 × 3,072 RGBA pixels from the canvas. | Read only the bounding rectangle of roads, junctions, river banks and lake triangles. Skip empty textures. |
| Scenery | Cloned a matrix and color object per instance. | Write transforms and colors to packed buffers per mesh type. |
| Editor | Repeated serializations, routing previews, and camera work. | Pass the completed snapshot through history and persistence. Reuse matching previews. Coalesce redraws and skip redundant size updates. |

## Module boundaries

| Original script | Lines before | Lines after | Responsibilities moved |
| --- | ---: | ---: | --- |
| editor.js | 1,308 | 38 | Viewport, input, picking, stroke editing, overlay, tool state, palette, DOM helpers, storage and file actions |
| terrain.js | 648 | 412 | Base height field and texture sampling |
| rivers.js | 622 | 416 | Drainage, common river geometry and priority queue |
| roads.js | 519 | 312 | Road network, drawing styles and stroke geometry |

Scenery now has separate modules for instance batching, vegetation and roadside structures. The largest first-party script in version 36 is overlay.js at 434 lines. Region drawing now has its own module. The module graph test guards against dead imports, duplicate version keys and files over 500 lines.

## Evidence and limits

The CPU comparison alternated the old and new implementations of Emerald Reach in Node. The canvas stub tracked read sizes and returned an empty mask. Across nine measured passes after two warmups, the median CPU cost of refreshing the place layer fell from 572 ms to 344 ms. The process ran on a shared host. These figures exclude GPU rendering, actual canvas read time and mobile devices. This comparison preceded the river tuning. Before that tuning, terrain vertices, colors, layout data, instance transforms and instance colors matched the original example.

A route rebuild on the example requested 620,119 pixels instead of 9,437,184. An eraser regression test asserts that three route hits produce one rebuild, one scenery pass, one redraw request and one history entry.

The new river rules intentionally change derived terrain. Compare islands generated with seeds 1 through 6 using seedRivers followed by paths. Lake count fell from 17 to 9. Total flooded area fell from 123.64 to 37.52 square map units. A width-0.32 freehand stroke across the synthetic ridge in river-balance.test.mjs cut at most 0.077 map units after applying the display width, down from 1.822. These are fixed examples, not global guarantees.

## Background generation in version 35

The editor sends committed changes to one module worker. The first pass builds the road graph, ocean connectivity, watershed and river channels. The editor grades the terrain and captures the route mask once. The worker uses the graded heights, mask and road patches to plan streets, buildings, ports and farms. The renderer retains ownership of WebGL resources. Newer edits replace queued work and obsolete replies cannot overwrite newer maps.

Place edits reuse the worker's district layouts and compare nearby landmarks, tracks, plots and cottage locations in generation order. Unaffected districts reuse generated fields, farm buildings and tracks. Replacing the route graph or terrain clears this cache. Up to 2 MB of neighborhood signatures are retained. Undo and redo compare map layers, preserve the editable objects linked to reused geometry, and update the affected terrain cells and dependent coastal and ridge bins. Changes to climate, the map seed or more than 128 cells use a full ground pass. Renaming the map does no scene work.

A separate Node 24 comparison alternated adding and removing a field at the origin on Emerald Reach. It used the test canvas in generation.test.mjs, two warmups and nine measured passes, alternating the run order of versions 34 and 35. The median main-thread CPU time fell from 136 ms to 39 ms. Median elapsed time fell from 143 ms to 52 ms. Every resulting place plan matched. This measures one edit on a shared host with synthetic pixels and excludes GPU rendering. The CPU numbers exclude the worker thread and are not directly comparable with the earlier process-wide measurement.

## Background generation in version 36

The worker owns the terrain cache. It compares each input with the last one it processed so a skipped pointer move cannot lose a map edit. Live brush replies transfer the indices, heights and colors of vertices touched since the last commit. The saved map remains the source of truth. The worker also calculates river cuts, wet banks, settlement valleys, bridges and road grading. It uses the browser's cropped route mask to compute lava paths, place scenery and pack instance transforms and colors. The renderer binds the instance arrays directly. A model pack that arrives during generation only requires another scenery pass.

Guided road and valley searches, spring previews, plot proposals and painted settlement layouts reuse the completed worker surface. Only the latest queued preview survives. Committed jobs take priority. Pointer release reuses a matching preview or resolves the final stroke synchronously. A terrain brush that might submerge a settlement checks the elevation before saving. WebGL rendering, canvas drawing, picking, smoke, currents and timed shoreline animation remain on the main thread.

### Measurements

On Node 24, alternate versions 35 and 36 in both orders using the generation.test.mjs canvas fixture. Rebuild Emerald Reach, toggle a field at the origin, then rebuild a copy with a volcano at the origin. Each version uses its own persistent worker. Discard two warmup cycles and take the median of seven more. CPU time uses process.threadCpuUsage on the main thread. Elapsed time runs through the ready callback.

| Operation | Main-thread CPU v35 | Main-thread CPU v36 | Elapsed v35 | Elapsed v36 |
| --- | ---: | ---: | ---: | ---: |
| Return to the original terrain | 378 ms | 79 ms | 641 ms | 351 ms |
| Toggle the field | 68 ms | 7 ms | 76 ms | 48 ms |
| Switch to the volcanic terrain | 887 ms | 61 ms | 887 ms | 337 ms |

These warm edits reuse the same map seed. An earlier implementation that rebuilt the full worker heightfield for every change increased elapsed time. Comparing actual terrain changes fixed that regression in this fixture. Host load varied substantially. The experiment uses synthetic mask pixels and excludes browser painting, model downloads, GPU rendering and cold starts. It does not establish frame rates on user devices.

Regression tests compare terrain heights and colors, rivers, lakes, bridges, place plans, lava paths, instance transforms and colors against synchronous generation. They exercise real worker messages, transferred buffers, coalesced brush samples, late replies, undo, town identity and final route endpoints.

## Remaining work recorded at version 36

1. **Large edits and cold starts.** A global route or terrain change can still trigger map-wide hydrology, grading and settlement work. A running job must finish before the worker takes the newest queued edit. Some large arrays are copied to keep both the worker and renderer able to sample the terrain. Profile interruption latency and peak memory on dense imports.
2. **Graphics and animation.** The browser still paints and uploads a full route texture, draws detailed paving and refreshes a 2,048-square shadow map. Visible effects restore a full framebuffer. Measure GPU time and texture transfer on integrated and mobile devices before changing visual quality.
3. **Immediate edits and exports.** New island spring seeding, early release of an unfinished route or region, nearby settlement checks and dependent actions during generation can run synchronous work. A failed, unavailable or stalled worker also falls back to local generation. Measure these cases separately from warm edits.
4. **Large saved histories.** The browser synchronously writes the map and bounded history. Consider asynchronous history storage with a durable last-edit checkpoint.
