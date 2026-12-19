# Vendored Stockfish build

These files are third-party work under the **GNU General Public License v3** (full text in `Copying.txt`). They are unmodified copies from the npm package `stockfish@19.0.2`.

| File                            | SHA-256                                                            |
| ------------------------------- | ------------------------------------------------------------------ |
| `stockfish-19-lite-single.js`   | `2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c` |
| `stockfish-19-lite-single.wasm` | `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` |

- **Project:** Stockfish.js 19, (c) 2026 Chess.com, LLC, by Nathan Rugg. Based on Stockfish, (c) T. Romstad, M. Costalba, J. Kiiski, G. Linscott and other contributors.
- **Corresponding source:** https://github.com/nmrugg/stockfish.js, tag `v19.0.2`, commit `6ab3d63f7fe06d609b113f1caff2eac039542843`. It holds the C++ source, the emscripten glue and the build script.
- **Upstream:** https://github.com/official-stockfish/Stockfish
- **Build configuration (per the project's README and build.js):** emscripten 6.0.9, `./build.js --lite --single-threaded`, Syzygy probing stripped (the default). We did not rebuild it ourselves.
- **Neural network (embedded in the WASM file):** `nn-61e7af4bb97d.nnue` by Chris Bao (sscg13), from https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d

`scripts/build_engine_html.mjs` embeds both files, byte for byte, in `assets/engine/engine.html`. A test checks that the copies match the hashes above.

See `docs/LICENSES.md` for what this means for distributing the app.
