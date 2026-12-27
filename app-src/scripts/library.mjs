// Puts the compiled MOMDYN library into public/vendor/. Its sources are not public: whoever has them runs their
// scripts/build-web.sh, and this takes the result from ../../shared/build/web, or from the folder in MOMDYN_LIBRARY.
// Without either it takes the one that is in ../app already.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const vendor = new URL('public/vendor/', root);
const note = new URL('src/engine/library-files.json', root);
const FILES = ['momdyn.mjs', 'momdyn-kotlin.mjs', 'momdyn-kotlin.import-object.mjs', 'momdyn-kotlin.js-builtins.mjs', 'momdyn-kotlin.wasm'];

const given = process.env.MOMDYN_LIBRARY;
const built = given ? pathToFileURL(`${resolve(given)}/`) : new URL('../../shared/build/web/', root);
if (given && !existsSync(built)) throw new Error(`There is no ${fileURLToPath(built)}`);
await mkdir(vendor, { recursive: true });

if (!existsSync(built)) {
  const { folder } = JSON.parse(await readFile(note, 'utf8'));
  await cp(new URL(`../app/vendor/${folder}/`, root), new URL(`${folder}/`, vendor), { recursive: true });
  console.log(`${folder}, from ../app`);
} else {
  const hash = createHash('sha256');
  for (const name of FILES) {
    const bytes = await readFile(new URL(name, built));
    if (/sourceMappingURL|\/home\/|\/Users\/|\/root\//.test(bytes.toString('latin1'))) throw new Error(`${name} has a path or a source map of its sources`);
    hash.update(bytes);
  }
  const folder = `momdyn-${hash.digest('hex').slice(0, 8)}`;
  for (const name of await readdir(vendor)) if (name.startsWith('momdyn-') && name !== folder) await rm(new URL(name, vendor), { recursive: true });
  for (const name of FILES) await cp(new URL(name, built), new URL(`${folder}/${name}`, vendor));
  await cp(new URL('momdyn.d.mts', built), new URL('src/engine/momdyn.d.ts', root));
  await writeFile(note, JSON.stringify({ folder }, null, 2) + '\n');
  console.log(folder);
}
