# Hexgrove

Hexgrove is a browser-based 3D hex map editor. Paint biomes, draw roads and rivers, and generate settlements with optional walls. Save editable maps as JSON or export a PNG.

## Run locally

From the repository root, start a static file server.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000) in a WebGL 2 browser. The editor saves your latest map in that browser. Export JSON to keep a separate copy.

The application uses vendored JavaScript and fonts. It runs without a build step. To host it, serve the contents of `dist/`.

## Export a map

Choose **Export → Hand-drawn map** to preview the current view in one of ten styles. Choose ink and watercolor, black ink, woodcut, a portolan chart, a topographic survey, a classic hexcrawl, a storybook, an illuminated manuscript, a moonlit atlas or an ink wash. Color styles remember your palette choice. Edit colors by feature or reuse a swatch.

Both PNG exports let you set dimensions, add a grid and scale, and choose **Top down**, **North up** and **Fit to dimensions**. Water and grid lines extend to the image edges.

## Terrain and places

- Paint **Snow** for flat snowfields. Use **Features** to add snowy hills or mountains. **Glacier** adds a higher ice sheet with translucent blue shading.

- Open **Terrain → Features** and filter by Landforms, Water & wetlands, Vegetation, or Rock & ice. Paint a segment, one hex, or seven hexes. Hover over a tile or press and hold to select a height, depth, size, or density.
- Click a painted feature again with the same setting to rearrange it. This works for a segment, one hex or seven hexes. Drag to extend the feature without rearranging existing patches. Undo restores the previous arrangement.
- Combine brushes such as a pond and a reed bed. Choose **Remove** and the matching brush to clear one layer without losing the others.
- Choose **Erase → Forest** to clear a segment, one hex, or seven hexes while keeping the land.
- In **Map settings**, increase **Miles per hex** to fit more peaks and denser vegetation. **Scenery size** adjusts natural models from 50% to 125% of their scaled size.
- Hover over a tile marked with three dots or press and hold it. Compare mountain heights or set a volcano’s maximum number of lava flows. The Down Arrow opens the choices from the keyboard.
- Under **Places → Towns**, select **Castle** or **Fort**. Click for a single stronghold or drag to draw its boundary. In Single mode, click the same stronghold again to regenerate it. Leave space between strongholds and towns.

## Mountains and routes

Paint adjacent mountains in **Terrain → Features** to create branching ridges. Foothills and valleys adjust as you paint.

- **River → Valley** follows low ground near your drag. You can drag in either direction. Choose **Spring** to trace downhill to a channel, lake or coast.
- **Road → Route** keeps your bends and seeks passes between peaks. Paved roads take longer switchbacks than footpaths on steep slopes. **Connect places** uses the same routing.
- Choose **Draw** to place a road or river by hand. If raised land blocks a river mouth, the river looks for a nearby route around it to the sea. Lowering the land restores the original stroke.

## Coastlines

Open **Map settings** next to the map name to adjust **Climate**. Enable the equator to grow reefs in warm shallows.

In **Features**, a mountain marks land and waves mark water. Choose a tile with both icons to paint either surface. Underwater hills, mountains, ridges, ravines, mesas, craters and sand drifts shape the seabed. Add boulders, stone pillars or a **Kelp forest** on top. Changing the water depth preserves these layers.

Choose **Water → Coral reef** to paint colonies that follow the shoreline and thin out in deeper water. Turn on wildlife and zoom in to see fish. Reefs use procedural geometry by default. To use [optional coral scans](tools/corals.md), supply `dist/coral-scans.js` locally and open the editor with `?models=1`.

Choose **Water → Ice** to paint frozen water. Small islands near ice or snow inherit the surrounding cover.

Choose **Water → Icebergs** or **Features → Water & wetlands → Icebergs**. Choose a shape and 1, 3 or 8 per hex. Crowded shores may fit fewer. Click again to rearrange them or use **Remove** to clear the ice while keeping the water depth.

Paint hills or mountains next to water. Gradual slopes form rocky shores. Steep drops can form cliffs. Extend a ridge into open water to create a headland. Some headlands produce a chain of two to five small islands.

Use **Water → Tiny island** to place an island by hand. Paint **Water** over a generated island to submerge it. Deep water, coral reefs and enclosed lakes exclude new chains. Maps with older painted cliffs and rocky shores still load.

The editor derives the coast from the map seed and neighboring hexes. It uses relief, open water distance and local coastline shape as approximations. It does not simulate erosion over time.

The placement rules draw on [procedural rock modeling](https://perso.liris.cnrs.fr/apeytavi/website/publication/hal-04360946/), [graph-based archipelago generation](https://www.dangsch.at/2017/05/procedural-generation-of-3d-maps/) and [drowned coastal hills in Maine](https://www.nps.gov/articles/000/upload/TwHP-Lessons_16maineisland.pdf).

## Castles, forts and surface detail

Open **Places → Towns** and select **Castle** or **Fort**. Click on dry ground to place one. Click again to change its layout. Both have permanent walls and can connect to roads. Keep them outside painted settlement regions.

Grass, marsh, gravel and road wear use procedural textures. The editor generates road surfaces and fortifications even without the optional model pack. Marsh pools are visual details and do not change river flow.

## Atmosphere

Open **Map settings → Atmosphere** to adjust wildlife, settlement activity, wind and weather. Birds use procedural shapes by default. To use detailed birds, [build the optional bird pack](tools/scenery/README.md#birds) and open the editor with `?models=1`.

To see dragons, krakens and sharks, [build the optional creature pack](tools/scenery/README.md#dragons-krakens-and-sharks) and open the editor with `?models=1`. Under **Map settings → Atmosphere**, enable **Wildlife** and choose how often dragons and krakens appear. Sharks use medium water and shallows.

## Scenery

The editor uses procedural scenery by default. The private 3D assets and compiled model pack are excluded from Git. The [scenery tools](tools/scenery/README.md) describe how to rebuild the optional pack with authorized access to the source assets. To load a local pack, put it in `dist/landscape.bin` and open [the editor with detailed scenery](http://localhost:8000/?models=1).

## Test

Run `node --test` from the repository root with Node.js 24. Tests that require optional models skip automatically when the corresponding pack is absent.

## License

See [LICENSE](LICENSE) for the source code. Third-party libraries and fonts have their own license files in [dist/lib](dist/lib). The code license grants no rights to external model assets.
