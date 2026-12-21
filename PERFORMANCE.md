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

Scenery now has separate modules for instance batching, vegetation and roadside structures. The largest first-party script in version 35 is overlay.js at 469 lines. The module graph test guards against dead imports, duplicate version keys and files over 500 lines.

## Evidence and limits

The CPU comparison alternated the old and new implementations of Emerald Reach in Node. The canvas stub tracked read sizes and returned an empty mask. Across nine measured passes after two warmups, the median CPU cost of refreshing the place layer fell from 572 ms to 344 ms. The process ran on a shared host. These figures exclude GPU rendering, actual canvas read time and mobile devices. This comparison preceded the river tuning. Before that tuning, terrain vertices, colors, layout data, instance transforms and instance colors matched the original example.

A route rebuild on the example requested 620,119 pixels instead of 9,437,184. An eraser regression test asserts that three route hits produce one rebuild, one scenery pass, one redraw request and one history entry.

The new river rules intentionally change derived terrain. Compare islands generated with seeds 1 through 6 using seedRivers followed by paths. Lake count fell from 17 to 9. Total flooded area fell from 123.64 to 37.52 square map units. A width-0.32 freehand stroke across the synthetic ridge in river-balance.test.mjs cut at most 0.077 map units after applying the display width, down from 1.822. These are fixed examples, not global guarantees.

## Background generation in version 35

The editor sends committed changes to one module worker. The first pass builds the road graph, ocean connectivity, watershed and river channels. The editor grades the terrain and captures the route mask once. The worker uses the graded heights, mask and road patches to plan streets, buildings, ports and farms. The renderer retains ownership of WebGL resources. Newer edits replace queued work and obsolete replies cannot overwrite newer maps.

Place edits reuse the worker's district layouts and compare nearby landmarks, tracks, plots and cottage locations in generation order. Unaffected districts reuse generated fields, farm buildings and tracks. Replacing the route graph or terrain clears this cache. Up to 2 MB of neighborhood signatures are retained. Undo and redo compare map layers, preserve the editable objects linked to reused geometry, and update the affected terrain cells and dependent coastal and ridge bins. Changes to climate, the map seed or more than 128 cells use a full ground pass. Renaming the map does no scene work.

A separate Node 24 comparison alternated adding and removing a field at the origin on Emerald Reach. It used the test canvas in generation.test.mjs, two warmups and nine measured passes, alternating the run order of versions 34 and 35. The median main-thread CPU time fell from 136 ms to 39 ms. Median elapsed time fell from 143 ms to 52 ms. Every resulting place plan matched. This measures one edit on a shared host with synthetic pixels and excludes GPU rendering. The CPU numbers exclude the worker thread and are not directly comparable with the earlier process-wide measurement.

## Remaining work by estimated impact

1. **Large terrain and route changes.** Watershed connections, bridges and towns can change far from a stroke. Those edits still rebuild the relevant map-wide plans. Mesh grading, texture drawing and scenery assembly still run on the main thread. New island spring seeding and maps with volcanoes use synchronous work. Exports and dependent edits that arrive before completion can finish pending work synchronously. The same fallback covers unsupported, failed or stalled workers.
2. **Large painted regions and long guided routes.** Exact polygon operations, field layout and path searches can stall a preview. Record preview latency on dense imports. Move cancellable calculations off the input thread if needed.
3. **High-resolution graphics.** The route canvas still uploads a full texture after changes. Visible animation restores a full framebuffer and a shadow refresh renders a 2,048-square map. Measure GPU time on integrated and mobile devices before changing visual quality.
4. **Large saved histories.** The browser still synchronously writes the map and bounded history. Consider asynchronous history storage with a durable last-edit checkpoint.
