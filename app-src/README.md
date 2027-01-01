# MOMDYN in the browser

The sources of https://momdyn.dc-engineer.com/app/. The built app is in `../app/`, which GitHub Pages serves as it is, so both are committed. Do not edit `../app/` by hand.

The app is a preview, and search engines may find it: the home page links to it, and the sitemap of the website has it.

## Build

Needs Node 22.

```
npm ci
npm run dev                    # while working on it
npm test                       # the motion of the diagram, playing, and reading files. Uses the Python and library in ../app/.
npm run build                  # checks the types and writes ../app/
npm run e2e [folder]           # opens the built app in Chromium, desktop and phone size; screenshots go to the folder. Needs Playwright.
```

`npm run vendor`, which the build runs, downloads the pinned sympy and mpmath from PyPI, checks them, and packs them with Pyodide in `public/vendor/` (not committed there, only in `../app/vendor/`). The folder is named after its content. It adds about 13 MB to the repository each time it changes, so change versions, or `scripts/vendor.mjs`, only with a reason.

The compiled MOMDYN library is public, but its sources are not. `scripts/library.mjs` takes a new build from a checkout next to this repository, or else the one that is in `../app/` already.

Commit a new `../app/` only at a milestone or when someone has to try it, because each build stays in the history of the repository.

`scripts/record.mjs` records what the engine gives for Cart and Pendulum, which is open at the start, to have something to play before Python has started. `scripts/solve_reference.py` solves the same model with Lagrange's equations and scipy, without MOMDYN. `npm test` compares the two.

## Structure

```
page                                         web worker
  src/main.ts      wires it together           src/engine/worker.ts
  src/ui/          theme, icons, tabs            Pyodide with sympy and mpmath
  src/diagram/     three.js view, player         the shared MOMDYN library, as WebAssembly
  src/plots/       curves over time, as SVG
  src/equations/   the equations of motion, as text
  src/editor/      the panel of the editor, its pages and forms
  src/report/      the other sections of the report, and its buttons
  src/mesh/        reads and measures the 3D files of mesh bodies
  src/library/     keeps "My models" in the browser
  src/help/        the Help sheet: links to the website and the documentation of the components; and the tips under the list
  src/files/       opens .mbdz and JSON
  src/engine/client.ts   <-- messages -->
```

- The page shows the 3D view first and starts Python afterwards. Nothing that is calculated holds up the page.
- The engine describes the diagram once, as frames and points that follow the coordinates. The page moves it without Python (`src/diagram/kinematics.ts`). A simulation is a row of coordinates for each time.
- GitHub Pages cannot send the headers that shared memory needs, so Python cannot be interrupted. Stopping a calculation ends the worker and starts another.
- The layout, the words and the icons are those of the Android app: a list of models, and a floating bar with two tabs, the diagram and the report. The page follows the light or dark setting of the system.
- The report is written while it is open, one thing after the other in the worker: symbols, the equations as they were derived, points, bodies, loads, frames, and last the simplifying, where the settings ask for it. What arrives does not move what is being read (`src/report/place.ts`).
- The rules of editing are those of the shared library (`Editor` and `rules`), which run on the page. A change is made at once. Whether the engine can make the model is asked in the worker, and the change is taken back if it cannot. While a form is open only the diagram follows.
- An example that is edited becomes a copy under "My models". The history of changes lasts while the page is open.
- The models under "My models" are kept in the browser (IndexedDB, `src/library/`): each as its `.mbdz` file, which is read back like a file from a stranger. They are written after each change. A tab that finds that another one wrote or deleted a model since keeps its own version as another model, and says so. A browser can clear its storage, so a download is the safe copy.
- `src/files/writeModel.ts` writes `.mbdz` files. The files of meshes are taken from the archive that the model came from, which stays in memory. Before the page is left, the browser asks if there are changes that are neither kept in it nor downloaded.
- `public/sw.js` keeps the large files in the browser, because GitHub Pages lets them expire after ten minutes.

Rules: text of a model is never run as code and never put in the page as HTML, because models can come from strangers. Nothing is loaded from or sent to another site. The page's content security policy enforces this for the page, not for the worker, and the browser test checks both. There are no accounts and no tracking, and models stay on the device.

## Files

`src/files/` reads the `.mbdz` files of the apps, and the JSON of a definition. It treats a file as something from a stranger:

- Only `manifest.json`, `model.json` and the shapes that the bodies refer to are unpacked. Their checksums, sizes and SHA-256 are checked.
- There are limits on the file (256 MB), the number of entries (10,000), what is unpacked (256 MB, and 64 MB for a mesh) and the triangles (2 million). Unpacking stops at the size that the archive gives.
- Unsafe or double names, encryption, and zip64 are refused.
- The definition goes through the shared library, which also brings an older schema up to date. Its messages are shown as text.
- A file that cannot be read leaves the model that is open as it is.

The shape of a mesh body is drawn from the plain copy (binary STL) that the apps put in the archive, in the color of the body. Materials, textures and other formats are not read. Without that copy a box is drawn, and the page says so.

The tests make their own files (`tests/archives.mjs`). Never commit a model of a user.

## Browsers

To calculate, the app needs **Safari 18.2 (iOS 18.2), Chrome 119 or Firefox 120**, or newer. An older one is told so before the download, and still plays the recorded example (`src/engine/support.ts`).

These versions are the first with [garbage collection in WebAssembly](https://caniuse.com/wf-wasm-garbage-collection), which the MOMDYN library needs. The library and Pyodide both use the first form of WebAssembly exceptions, which is older. The versions are from published tables, and have not been tried: the tests run only in the Chromium that is installed.

## Choices

| What | Why |
|---|---|
| TypeScript and HTML, without a framework | The page is a 3D view with panels around it. Text can be selected, and screen readers and keyboards work as in any page. |
| [three.js](https://threejs.org) | The 3D view |
| [Web Awesome](https://webawesome.com) | Sliders, menus, dialogs and form fields that work without a framework, are maintained, and take their colors from CSS. Google's own Material Web is in maintenance mode, MUI needs React, and Vuetify needs Vue. Its default icons come from another site, so `src/ui/icons.ts` replaces them. |
| Plots of our own, as SVG (`src/plots/`) | Each curve is one path of at most 600 points, which keep every peak and are picked again after a zoom, so there is little left for a library to do. Text, subscripts, the keyboard and screen readers work as in the rest of the page. |
| Equations as plain HTML, without KaTeX (`src/equations/`) | An equation of a 3D model can have tens of thousands of characters. It is a flat line of text here, which breaks over lines and is drawn quickly. |
| Material Design 3 colors (`src/ui/theme.css`) | The pink, indigo and green of the Android app, light and dark, as `--md-sys-color-*` tokens |
| [Pyodide](https://pyodide.org) with sympy and mpmath only | Python in the browser, for the algebra |
| sympy without its tests, and partly compiled in advance | In Node, the import took 0.5 s instead of 3.3 s, with a slightly smaller download |
| [Vite](https://vite.dev) | The build |

## Milestones

1. **A thin slice** (done): the page opens an example, makes its equations of motion, simulates it and plays it in 3D, all in the browser.
2. **Opening files** (done): `.mbdz` files and their JSON, by a button or by dropping them on the page. Opened files are kept in the browser.
3. **Plots** (done): the coordinates, speeds and sensors over time, with a marker that goes with the diagram
4. **Equations of motion** (done): shown as they are derived, then, where the settings ask for it, simplified one entry at a time.
5. **The layout of the phone apps**: the bar with the tabs, the list, and their three examples beside ours, and the full report (done)
6. **The editor** (done): components with their forms, settings, undo and redo, help, warnings, and downloads as a `.mbdz` file or a Python script. A new model is made from "Create a New Model". Mesh bodies are made from STL, OBJ or GLB files (`src/mesh/`). The diagram's view menu chooses what is shown and labeled, a tap on a part says what it is, and the results download as CSV and PNG.
7. **Saving models in the browser** (done): "My models" can be renamed, duplicated and deleted
8. Help
