// Writes a model as a .mbdz file, which the phone apps and this page open: a zip with plain entries, the manifest first.
import type { Definition } from '../examples';
import { crc32, Zip } from './zip';
import { LIMITS, sha256 } from './modelFile';

/** The name that the apps give to a stored file: the SHA-256 of its content, and what kind of file it is */
const ASSET = /^([0-9a-f]{64})\.[a-z0-9]{1,8}$/;

/** A zip archive with plain (stored) entries, in their order */
export function writeZip(entries: [path: string, content: Uint8Array<ArrayBuffer>][]): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const [path, content] of entries) {
    const name = new TextEncoder().encode(path);
    // What the entry and the directory both have: version 2.0, UTF-8 names, not compressed, 1980-01-01
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true);
    common.setUint16(2, 0x800, true);
    common.setUint16(8, 0x21, true);
    common.setUint32(10, crc32(content), true);
    common.setUint32(14, content.length, true);
    common.setUint32(18, content.length, true);
    common.setUint16(22, name.length, true);
    const shared = new Uint8Array(common.buffer);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), shared, name, content);
    directory.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), shared, new Uint8Array(tail.buffer), name);
    offset += 30 + name.length + content.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directory.reduce((sum, part) => sum + part.length, 0), true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, new Uint8Array(end.buffer)], { type: 'application/x-momdyn-model' });
}

/**
 * [json]: the definition as the library writes it. [archive]: the file that the model was opened from, which has the files of its meshes.
 * Gives the names of those that are missing too: the model works without them, and a box is drawn.
 */
export async function writeModel(json: string, archive: Uint8Array<ArrayBuffer> | undefined, now = new Date(), added?: Map<string, Uint8Array<ArrayBuffer>>): Promise<{ file: Blob; missing: string[] }> {
  const definition = JSON.parse(json) as Definition;
  const files: [string, Uint8Array<ArrayBuffer>][] = [['model.json', new TextEncoder().encode(json)]];
  const missing: string[] = [];
  const zip = archive && new Zip(archive, LIMITS.unpacked);
  const done = new Set<string>();
  for (const { type, args } of definition.components) {
    const mesh = type === 'body_mesh' ? (args as { mesh?: { asset?: unknown; plain_asset?: unknown; filename?: unknown } }).mesh : undefined;
    for (const name of [mesh?.asset, mesh?.plain_asset]) {
      if (typeof name !== 'string' || done.has(name)) continue;
      done.add(name);
      const hash = ASSET.exec(name)?.[1];
      const content = added?.get(name) ?? (hash && zip ? await zip.read(`assets/${name}`, LIMITS.unpacked).catch(() => null) : null);
      if (content && (await sha256(content)) === hash) files.push([`assets/${name}`, content]);
      else missing.push(typeof mesh?.filename === 'string' ? mesh.filename : name);
    }
  }
  const manifest = {
    format: 'momdyn-model', formatVersion: 1, appVersion: 'web', definitionSchema: definition.schema, name: definition.settings.model_name ?? 'Model',
    created: now.toISOString().replace(/\.\d+Z$/, 'Z'),
    files: await Promise.all(files.map(async ([path, content]) => ({ path, size: content.length, sha256: await sha256(content) }))),
  };
  return { file: writeZip([['manifest.json', new TextEncoder().encode(JSON.stringify(manifest, null, 2))], ...files]), missing: [...new Set(missing)] };
}

/** A name for a file that every system takes */
export const fileName = (name: string, extension: string): string => {
  const plain = [...name.normalize('NFC').replace(/[\p{C}\\/:*?"<>|]+/gu, ' ').trim().replace(/^\.+/, '').replace(/\s+/g, ' ')].slice(0, 80).join('').trim();
  return `${/^(?:con|prn|aux|nul|com\d|lpt\d)?$/i.test(plain) ? `Model ${plain}`.trim() : plain}.${extension}`;
};
