// Makes public/vendor/python/: Pyodide as published, and one archive of sympy and mpmath made to start quickly.
//
// The archive has the published packages without their tests. The modules that the engine imports are compiled for the
// Python in Pyodide, without documentation text, which takes the import from about 3 s to 0.5 s. The rest stays as source.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const pyodide = new URL('node_modules/pyodide/', root);
const cache = new URL('.cache/', root);
const { version } = JSON.parse(await readFile(new URL('package.json', pyodide)));

const WHEELS = [
  ['https://files.pythonhosted.org/packages/a2/09/77d55d46fd61b4a135c444fc97158ef34a095e5681d0a6c10b75bf356191/sympy-1.14.0-py3-none-any.whl',
    'e091cc3e99d2141a0ba2847328f5479b05d94a6635cb96148ccb3f34671bd8f5'],
  ['https://files.pythonhosted.org/packages/43/e3/7d92a15f894aa0c9c4b49b8ee9ac9850d6e63b03c9c32c0367a13ae62209/mpmath-1.3.0-py3-none-any.whl',
    'a0b2b9fe80bbcd81a6647ff13108738cfb482d481d826cc0e02f5b35e5c88d2c'],
];
const FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
// The folder is named after everything that goes into it, so a browser can keep its files for good
const recipe = sha256([version, ...WHEELS.map((w) => w[1]), await readFile(fileURLToPath(import.meta.url), 'utf8')].join());
const folder = `python-${version}-${recipe.slice(0, 8)}`;
const vendor = new URL('public/vendor/', root);
const out = new URL(`${folder}/`, vendor);

if (existsSync(new URL('sizes.json', out))) {
  console.log(`${folder} is up to date`);
  process.exit(0);
}

await mkdir(cache, { recursive: true });
const wheels = [];
for (const [url, expected] of WHEELS) {
  const kept = new URL(url.split('/').pop(), cache);
  if (!existsSync(kept)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await writeFile(kept, new Uint8Array(await response.arrayBuffer()));
  }
  const bytes = new Uint8Array(await readFile(kept));
  if (sha256(bytes) !== expected) throw new Error(`${url} is not the file that is pinned`);
  wheels.push(bytes);
}

const { loadPyodide } = await import(new URL('pyodide.mjs', pyodide));
const python = await loadPyodide({ indexURL: fileURLToPath(pyodide) });
for (const wheel of wheels) python.unpackArchive(wheel, 'wheel', { extractDir: '/packages' });
python.runPython(`
import ast, importlib.util, os, shutil, sys, warnings, zipfile
from importlib._bootstrap_external import _code_to_hash_pyc

ROOT = '/packages/'
warnings.simplefilter('ignore')
sys.dont_write_bytecode = True
for folder, folders, _ in os.walk(ROOT):
    for name in [f for f in folders if f in ('tests', 'benchmarks')]:
        shutil.rmtree(os.path.join(folder, name))
        folders.remove(name)

sys.path.insert(0, ROOT)
import sympy, sympy.physics.mechanics
used = {m.__file__ for m in list(sys.modules.values()) if (getattr(m, '__file__', None) or '').startswith(ROOT)}

def compiled(path):
    source = open(path, 'rb').read()
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and ast.get_docstring(node, False) is not None:
            node.body[0].value.value = ''  # (not removed, because sympy joins some of these texts)
    code = compile(tree, path[len(ROOT):], 'exec', dont_inherit=True)
    return bytes(_code_to_hash_pyc(code, importlib.util.source_hash(source), False))

with zipfile.ZipFile('/packages.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for folder, folders, files in os.walk(ROOT):
        folders.sort()
        for name in sorted(files):
            path = os.path.join(folder, name)
            data = compiled(path) if path in used else open(path, 'rb').read()
            info = zipfile.ZipInfo(path[len(ROOT):] + ('c' if path in used else ''), (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, data)
`);

await rm(vendor, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const name of FILES) await cp(new URL(name, pyodide), new URL(name, out));
await writeFile(new URL('packages.zip', out), python.FS.readFile('/packages.zip'));

// The bytes of each file, for the progress bar: a server that compresses does not say them
const sizes = {};
for (const name of [...FILES, 'packages.zip']) sizes[name] = (await readFile(new URL(name, out))).length;
await writeFile(new URL('sizes.json', out), JSON.stringify(sizes));
await writeFile(new URL('src/engine/python-files.json', root), JSON.stringify({ folder, sizes }, null, 2) + '\n');
console.log(folder, sizes);
process.exit(0);
