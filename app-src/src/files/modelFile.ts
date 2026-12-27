// Opens a model from a file of the apps: a .mbdz archive, or the JSON of its definition. The file is read in the browser and is sent
// nowhere. It may come from a stranger, so it is only data here: nothing in it is run, and only what a model needs is read.
import type { Definition, Model } from '../examples';
import { readSTL, triangleCount, type Triangles } from './stl';
import { FileError, isZip, Zip } from './zip';

const MB = 2 ** 20;
export const LIMITS = { file: 256 * MB, unpacked: 256 * MB, json: 16 * MB, mesh: 64 * MB, triangles: 2_000_000 };
const FORMAT_VERSION = 1;
const NO_MODEL = 'This file is not a MOMDYN model (it has no model definition in it).';
/** The apps name a mesh after the SHA-256 of its content */
const ASSET = /^([0-9a-f]{64})\.stl$/;

/** Reads a definition of any schema that the shared library knows, and gives it in the current one. Throws what is wrong, in words for the user. */
export type Migrate = (json: string) => string;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function parse(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes)); // (which leaves out a byte order mark)
  } catch {
    return undefined;
  }
}

export async function readModel(file: Blob & { name: string }, migrate: Migrate): Promise<Model> {
  if (file.size > LIMITS.file) throw new FileError(`This file is larger than the ${LIMITS.file / MB} MB that MOMDYN opens here.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const archive = isZip(bytes) ? await readArchive(bytes) : null;
  const json = archive?.model ?? bytes;
  if (json.length > LIMITS.json) throw new FileError('The model definition in this file is too large.');
  if (!isRecord(parse(json))) {
    const isPython = /\.py$/i.test(file.name) || /^\s*(?:import|from)\s+\w/m.test(new TextDecoder().decode(json.subarray(0, 4096)));
    if (isPython && !archive) {
      throw new FileError('This is a Python script, and MOMDYN opens .mbdz and .json files here. An early version of the app saved models as scripts: ' +
        'the current app turns its own into models when it is updated. Share the model from there as a .mbdz file.');
    }
    throw new FileError(NO_MODEL);
  }
  const definition = JSON.parse(migrate(new TextDecoder().decode(json))) as Definition;
  definition.settings ??= {};
  if (!definition.settings.model_name) definition.settings.model_name = file.name.replace(/\.(?:mbdz|json)$/i, '') || 'Model';
  const meshes = archive ? await readMeshes(archive.zip, archive.listed, definition) : new Map<string, Triangles>();
  // (the files of its meshes are read from the archive again when the model is saved)
  return { definition, meshes, ...(archive && definition.components.some(({ type }) => type === 'body_mesh') && { archive: bytes }) };
}

interface Listed { size: number; sha256: string }

async function readArchive(bytes: Uint8Array<ArrayBuffer>) {
  const zip = new Zip(bytes, LIMITS.unpacked);
  const given = await zip.read('manifest.json', LIMITS.json);
  const manifest = given && parse(given);
  if (!isRecord(manifest) || manifest.format !== 'momdyn-model' || !Number.isInteger(manifest.formatVersion) || !Array.isArray(manifest.files)) throw new FileError(NO_MODEL);
  if ((manifest.formatVersion as number) > FORMAT_VERSION) {
    throw new FileError(`This model file is from a newer version of MOMDYN (file format ${manifest.formatVersion as number}), which this page cannot open yet.`);
  }
  const listed = new Map<string, Listed>();
  for (const entry of manifest.files as unknown[]) {
    if (!isRecord(entry) || typeof entry.path !== 'string' || typeof entry.size !== 'number' || typeof entry.sha256 !== 'string') throw new FileError(NO_MODEL);
    // (every file is there, with its size. What is in it is checked when it is read.)
    if (zip.sizeOf(entry.path) !== entry.size) throw mismatch(entry.path);
    listed.set(entry.path, { size: entry.size, sha256: entry.sha256 });
  }
  const model = await readListed(zip, listed, 'model.json', LIMITS.json);
  if (!model) throw new FileError(NO_MODEL);
  return { zip, listed, model };
}

const mismatch = (path: string) => new FileError(`The file ${path} in this model does not match what the archive says it holds, and may be damaged.`);

async function readListed(zip: Zip, listed: Map<string, Listed>, path: string, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const record = listed.get(path);
  const content = record ? await zip.read(path, limit) : null;
  if (record && content && (await sha256(content)) !== record.sha256) throw mismatch(path);
  return content;
}

/** The name of the file with the plain shape of a mesh: its copy, or the file itself if that is a binary STL already */
export function plainName(mesh: { asset?: unknown; plain_asset?: unknown } | null | undefined): string | null {
  const name = mesh?.plain_asset ?? mesh?.asset;
  return typeof name === 'string' && ASSET.test(name) ? name : null;
}

/** The shapes that the bodies of the model refer to, by name. One that is missing is left out, and a box is drawn. */
async function readMeshes(zip: Zip, listed: Map<string, Listed>, definition: Definition): Promise<Map<string, Triangles>> {
  const names = new Set(definition.components.flatMap(({ type, args }) => (type === 'body_mesh' ? plainName((args as { mesh?: object }).mesh) ?? [] : [])));
  const meshes = new Map<string, Triangles>();
  let total = 0;
  for (const name of names) {
    const path = `assets/${name}`;
    const content = await readListed(zip, listed, path, LIMITS.mesh);
    if (!content) continue;
    if (listed.get(path)!.sha256 !== ASSET.exec(name)![1]) throw mismatch(path);
    total += triangleCount(content) ?? 0;
    if (total > LIMITS.triangles) throw new FileError(`The meshes of this model have more than the ${LIMITS.triangles.toLocaleString('en')} triangles that MOMDYN draws here.`);
    const triangles = readSTL(content);
    if (triangles) meshes.set(name, triangles);
  }
  return meshes;
}
