// Records what the engine gives for the example that is shown first: its diagram and simulation, so that the page has
// something to play before Python has started. After `npm run vendor`: node scripts/record.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const python = new URL(`public/vendor/${(await read('src/engine/python-files.json')).folder}/`, root);
const { Mechanism, usePyodide } = await import(new URL(`public/vendor/${(await read('src/engine/library-files.json')).folder}/momdyn.mjs`, root));
const { loadPyodide } = await import(new URL('pyodide.mjs', python));
const pyodide = await loadPyodide({ indexURL: fileURLToPath(python) });
pyodide.unpackArchive(new Uint8Array(await readFile(new URL('packages.zip', python))), 'zip', { extractDir: pyodide.runPython('import site; site.getsitepackages()[0]') });
usePyodide(pyodide);

const mechanism = new Mechanism(await read('src/examples/cart-and-pendulum.json'));
const { times, states, names, coordinateCount } = mechanism.simulate();
const rounded = (values) => Array.from(values, (v) => Number(v.toPrecision(10)));
const recording = { scene: mechanism.scene(), simulation: { times: Array.from(times), states: rounded(states), names, coordinateCount } };
await writeFile(new URL('src/examples/cart-and-pendulum.recording.json', root), JSON.stringify(recording) + '\n');
console.log(`${times.length} times of ${names.join(', ')}`);
process.exit(0);
