// After the build: the list of files to keep in the browser, the licenses, and a check of what is about to be public.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const app = new URL('../app/', root);
const files = (await readdir(app, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(fileURLToPath(app), join(entry.parentPath, entry.name))).sort();

const keep = files.filter((f) => f.startsWith('vendor/') || f.startsWith('assets/'));
const worker = new URL('sw.js', app);
const text = await readFile(worker, 'utf8');
const place = '[/* the build writes the list here */]';
if (!text.includes(place)) throw new Error('sw.js has no place for the list of files');
await writeFile(worker, text.replace(place, JSON.stringify(keep)));

const lock = JSON.parse(await readFile(new URL('package-lock.json', root)));
const parts = [`MOMDYN in the browser uses the following software. Its own code is not covered by these licenses.

Pyodide and CPython
  Pyodide, https://github.com/pyodide/pyodide, Mozilla Public License 2.0, https://www.mozilla.org/MPL/2.0/
  The files are as published in the npm package "pyodide". The source is at the address above, under the tag of the version.
  It contains CPython, https://www.python.org, Python Software Foundation License, https://docs.python.org/3/license.html

sympy 1.14.0, https://www.sympy.org, and mpmath 1.3.0, https://mpmath.org, BSD 3-Clause
  packages.zip has the published packages without their tests, and with part of the modules compiled without documentation text.
  The licenses are in that file, in sympy-1.14.0.dist-info and mpmath-1.3.0.dist-info.

Kotlin and kotlinx.serialization by JetBrains, https://github.com/JetBrains/kotlin and https://github.com/Kotlin/kotlinx.serialization,
  Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0. Compiled into the MOMDYN library.

Material icons by Google, https://fonts.google.com/icons, and Material Design Icons by Pictogrammers, https://pictogrammers.com,
  Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0
`];
for (const [path, { version, license, dev, optional }] of Object.entries(lock.packages)) {
  if (!path || dev || optional || ['pyodide', 'ws'].includes(path.split('node_modules/').pop()) || path.includes('@types/')) continue;
  const folder = new URL(`${path}/`, root);
  if (!existsSync(folder)) continue;
  const name = (await readdir(folder)).find((f) => /^licen[sc]e/i.test(f));
  parts.push(`${path.split('node_modules/').pop()} ${version} (${license})\n\n${name ? (await readFile(new URL(name, folder), 'utf8')).trim() : ''}\n`);
}
await writeFile(new URL('licenses.txt', app), parts.join(`\n${'-'.repeat(80)}\n\n`));

const problems = files.filter((f) => f.endsWith('.map') || f.endsWith('.kt'));
if (problems.length) throw new Error(`These must not be published: ${problems.join(', ')}`);
let page = 0;
let python = 0;
for (const f of files) {
  const bytes = await readFile(new URL(f, app));
  const sent = /\.(zip|woff2|png)$/.test(f) ? bytes.length : gzipSync(bytes).length;
  if (f.startsWith('vendor/')) python += sent; else page += sent;
  console.log(`${f}  ${bytes.length}  (${sent} sent)`);
}
console.log(`Page ${(page / 1e3).toFixed(0)} kB, Python ${(python / 1e6).toFixed(1)} MB, as sent with gzip`);
