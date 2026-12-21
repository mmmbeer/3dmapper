# Hexgrove

Hexgrove is a browser-based 3D hex map editor. Paint biomes, draw roads and rivers, and generate settlements with optional walls. Save editable maps as JSON or export a PNG.

## Run locally

From the repository root, start a static file server.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000) in a WebGL 2 browser. The editor saves your latest map in that browser. Export JSON to keep a separate copy.

The application uses vendored JavaScript and fonts. It runs without a build step. To host it, serve the contents of `dist/`.

## Scenery

The editor uses procedural scenery by default. The private 3D assets and compiled model pack are excluded from Git. The [scenery tools](tools/scenery/README.md) describe how to rebuild the optional pack with authorized access to the source assets. To load a local pack, put it in `dist/landscape.bin` and open [the editor with detailed scenery](http://localhost:8000/?models=1).

## Test

Run `node --test` from the repository root with Node.js 24. Tests that require the private pack skip automatically when that file is absent.

## License

See [LICENSE](LICENSE) for the source code. Third-party libraries and fonts have their own license files in [dist/lib](dist/lib). The code license grants no rights to external model assets.
