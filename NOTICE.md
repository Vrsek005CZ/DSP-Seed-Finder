# Licences and origin

This project is a fork of [DoubleUTH/DSP-Seed-Finder](https://github.com/DoubleUTH/DSP-Seed-Finder) and combines it with parts of [zoujack018/dsp-handcraft](https://github.com/zoujack018/dsp-handcraft) (dspbp.com). As a whole it is distributed under the GNU General Public License, version 3 only: see [LICENSES/GPL-3.0.txt](LICENSES/GPL-3.0.txt).

| Part | Origin | Licence |
| --- | --- | --- |
| Everything outside `web/src/finder/` | DoubleUTH/DSP-Seed-Finder; changed files are marked in the git history | Apache-2.0, see [LICENSE.txt](LICENSE.txt) |
| `web/src/finder/dspbp/` | dsp-handcraft, `web/src/seed-nebula.js`, `web/src/seed-real.js` and, for `starmap.ts`, the map in `web/src/seed-app.js`, commit eeac3a3 | GPL-3.0-only |
| Colours and type in `web/src/finder/finder.css` | dsp-handcraft, `web/next/ui/tokens.css` | GPL-3.0-only |
| `web/src/finder/icons/` | dsp-handcraft, `icons/`, which took them from [122474363/DSQ](https://github.com/122474363/DSQ) (GPL-3.0) | Artwork of the game Dyson Sphere Program; it belongs to its authors |
| The rest of `web/src/finder/` | written for this fork | GPL-3.0-only |

The program for Windows also contains libraries with licences of their own. `licences.mjs` collects their texts into `LICENSES.txt`, which belongs next to the program wherever it is offered for download. [LICENSES/WebView2.txt](LICENSES/WebView2.txt) is the one of the WebView2 loader by Microsoft.

Nothing comes from the `rust/` folder or `dsp-engine.wasm` of dsp-handcraft, which have a licence of their own.

This is an unofficial fan project. It is not affiliated with the developers of Dyson Sphere Program.
