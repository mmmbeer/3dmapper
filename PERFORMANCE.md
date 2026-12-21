# Hexgrove performance review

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

Scenery now has separate modules for instance batching, vegetation and roadside structures. The largest first-party script is overlay.js at 467 lines. The module graph test guards against dead imports, duplicate version keys and files over 500 lines.

## Evidence and limits

The CPU comparison alternated the old and new implementations of Emerald Reach in Node. The canvas stub tracked read sizes and returned an empty mask. Across nine measured passes after two warmups, the median CPU cost of refreshing the place layer fell from 572 ms to 344 ms. The process ran on a shared host. These figures exclude GPU rendering, actual canvas read time and mobile devices. This comparison preceded the river tuning. Before that tuning, terrain vertices, colors, layout data, instance transforms and instance colors matched the original example.

A route rebuild on the example requested 620,119 pixels instead of 9,437,184. An eraser regression test asserts that three route hits produce one rebuild, one scenery pass, one redraw request and one history entry.

The new river rules intentionally change derived terrain. Compare islands generated with seeds 1 through 6 using seedRivers followed by paths. Lake count fell from 17 to 9. Total flooded area fell from 123.64 to 37.52 square map units. A width-0.32 freehand stroke across the synthetic ridge in river-balance.test.mjs cut at most 0.077 map units after applying the display width, down from 1.822. These are fixed examples, not global guarantees.

## Remaining work by estimated impact

1. **Large map edits and history playback.** Changes to terrain, towns or routes can still require synchronous map-wide hydrology and settlement planning. Undo and redo reconstruct the entire scene. Measure connected drainage and settlement dependencies before moving planning to a worker or limiting regeneration to affected districts.
2. **Large painted regions and long guided routes.** Exact polygon operations, field layout and path searches can stall a preview. Record preview latency on dense imports. Move cancellable calculations off the input thread if needed.
3. **High-resolution graphics.** The route canvas still uploads a full texture after changes. Visible animation restores a full framebuffer and a shadow refresh renders a 2,048-square map. Measure GPU time on integrated and mobile devices before changing visual quality.
4. **Large saved histories.** The browser still synchronously writes the map and bounded history. Consider asynchronous history storage with a durable last-edit checkpoint.
