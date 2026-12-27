import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ObjectItem } from '../src/diagram/kinematics';
import { shape, withoutShape } from '../src/diagram/shapes';
import { LIMITS, readModel } from '../src/files/modelFile';
import { readSTL, triangleCount } from '../src/files/stl';
import { crc32, Zip } from '../src/files/zip';
import { mbdz, sha256, wedge, wedgeModel, zip } from './archives.mjs';

const asIs = (json: string) => json;
const file = (bytes: Uint8Array | string, name = 'model.mbdz') => new File([bytes as Uint8Array<ArrayBuffer>], name);
const open = (bytes: Uint8Array | string, name?: string, migrate = asIs) => readModel(file(bytes, name), migrate);
const name = `${sha256(wedge())}.stl`;
const assets = { [`assets/${name}`]: wedge() };
const refused = (bytes: Uint8Array | string, message: RegExp, name?: string) => expect(open(bytes, name)).rejects.toThrow(message);

describe('a model archive', () => {
  it.each([false, true])('gives the model and its shape (deflated: %s)', async (deflate) => {
    const model = await open(mbdz(wedgeModel(), assets, { deflate }));
    expect(model.definition).toEqual(wedgeModel());
    expect([...model.meshes!.keys()]).toEqual([name]);
    expect(model.meshes!.get(name)!.positions).toHaveLength(72);
  });

  it('is read with a comment, a folder, and files that its manifest does not list', async () => {
    const bytes = mbdz(wedgeModel());
    const withComment = Buffer.concat([bytes, Buffer.from('a comment')]);
    withComment.writeUInt16LE(9, bytes.length - 2);
    expect((await open(withComment)).definition.schema).toBe(2);
    const model = Buffer.from('{"schema":2,"settings":{},"components":[]}');
    const manifest = { format: 'momdyn-model', formatVersion: 1, extra: 1, files: [{ path: 'model.json', size: model.length, sha256: sha256(model) }] };
    expect((await open(zip([['manifest.json', manifest], ['model.json', model], ['assets/', ''], ['notes.txt', 'x']]), 'Arm.mbdz')).definition.settings.model_name).toBe('Arm');
  });

  it('works without a shape, which is then a box', async () => {
    expect((await open(mbdz(wedgeModel()))).meshes!.size).toBe(0);
    expect((await open(mbdz(wedgeModel(), { [`assets/${sha256('no STL')}.stl`]: 'no STL' }))).meshes!.size).toBe(0);
    const text = 'solid x\nendsolid x';
    const model = await open(mbdz(wedgeModel(`${sha256(text)}.stl`), { [`assets/${sha256(text)}.stl`]: text }));
    expect(model.meshes!.size).toBe(0);
  });

  it('is refused when it is not one', async () => {
    await refused(zip([['a.txt', 'x']]), /not a MOMDYN model/);
    await refused(mbdz(wedgeModel(), {}, { manifest: { format: 'other' } }), /not a MOMDYN model/);
    await refused(mbdz(wedgeModel(), {}, { manifest: { files: [] } }), /not a MOMDYN model/);
    await refused(mbdz(wedgeModel(), {}, { manifest: { formatVersion: 2 } }), /newer version of MOMDYN \(file format 2\)/);
    await refused(mbdz('[1]'), /not a MOMDYN model/);
  });

  it('is refused when it is damaged', async () => {
    const good = mbdz(wedgeModel(), assets);
    for (const length of [4, 30, 500, good.length - 30, good.length - 1]) await refused(good.subarray(0, length), /incomplete or damaged/);
    const changed = Buffer.from(good);
    changed[good.indexOf('9.81')]! ^= 1;
    await refused(changed, /model\.json in the archive is damaged/);
    await refused(mbdz(wedgeModel(), {}, { manifest: { files: [{ path: 'model.json', size: JSON.stringify(wedgeModel()).length, sha256: 'a'.repeat(64) }] } }), /model\.json .* does not match/);
    await refused(mbdz(wedgeModel(), {}, { manifest: { files: [{ path: 'model.json', size: 3, sha256: '' }] } }), /does not match/);
    // A mesh that is not the one that its name says
    const other = `${'a'.repeat(64)}.stl`;
    await refused(mbdz(wedgeModel(other), { [`assets/${other}`]: wedge() }), /does not match/);
    // Any byte changed anywhere gives a model or a message, and no other error
    for (let i = 0; i < good.length; i += 37) {
      const bytes = Buffer.from(good);
      bytes[i]! ^= 0xff;
      await open(bytes).catch((error: Error) => expect(error.constructor.name).toMatch(/^(FileError|SyntaxError)$/));
    }
  });

  it('cannot unpack more than is allowed', async () => {
    const zeros = Buffer.alloc(LIMITS.json + 1);
    await refused(zip([['manifest.json', zeros, { deflate: true }]]), /more data than MOMDYN will open/);
    // One that says that it is small
    await refused(zip([['manifest.json', zeros, { deflate: true, size: 100 }]]), /incomplete or damaged/);
    const archive = new Zip(new Uint8Array(zip([['a', '12345678'], ['b', '12345678']])), 10);
    expect(await archive.read('a', 100)).toHaveLength(8);
    await expect(archive.read('b', 100)).rejects.toThrow(/more data/);
  });

  it('is refused with unsafe or double names, encryption, and other methods', async () => {
    for (const path of ['../a', '/a', 'a//b', 'a\\b', './a', 'a\0', '']) await refused(zip([[path, 'x']]), /unsafe name/);
    await refused(zip([['a', 'x'], ['a', 'y']]), /two files named a/);
    await refused(zip([['a', 'x', { flags: 1 }]]), /encryption/);
    await refused(zip([['manifest.json', 'x', { method: 12 }]]), /compression method 12/);
    await refused(zip(Array.from({ length: 10_001 }, (_, i) => [String(i), ''])), /too many files/);
  });
});

describe('a definition as JSON', () => {
  it('is opened, with the name of the file if it has none', async () => {
    const { definition } = await open('\ufeff{"schema":2,"settings":{},"components":[]}', 'My arm.json');
    expect(definition.settings.model_name).toBe('My arm');
  });
  it('goes through the shared library, whose message is passed on', async () => {
    await expect(open('{"schema":9}', 'a.json', () => { throw new Error('newer'); })).rejects.toThrow('newer');
  });
  it('is not a script, or anything else', async () => {
    await refused('import mechanism\nm = mechanism.Mechanism()', /Python script/, 'momdyn_model.py');
    await refused('from mechanism import Mechanism', /Python script/, 'model.txt');
    await refused('', /not a MOMDYN model/);
    await refused('[]', /not a MOMDYN model/);
    await refused(new Uint8Array([1, 2, 3]), /not a MOMDYN model/);
  });
});

describe('a mesh', () => {
  const item: ObjectItem = { kind: 'mesh', key: 'Rigid Body Mesh.Part', plain_asset: name, asset: 'x.usdz', scale: 0.01, bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 10, z: 6 } } };
  const meshes = new Map([[name, readSTL(wedge())!]]);
  it('is where the box of its bounds is, in meters', () => {
    const drawn = new Box3().setFromObject(shape(item, 1, meshes));
    const box = new Box3().setFromObject(shape(item, 1));
    for (const corners of [drawn, box]) {
      expect(corners.min.distanceTo(new Vector3(0, 0, 0))).toBeLessThan(1e-6);
      expect(corners.max.distanceTo(new Vector3(0.2, 0.1, 0.06))).toBeLessThan(1e-6);
    }
    expect(withoutShape([item], meshes)).toEqual([]);
    expect(withoutShape([item])).toEqual(['Part']);
  });
  it('has normals that face outward, and is refused with a corner that is not a number', () => {
    const { positions, normals } = meshes.get(name)!;
    const center = new Vector3(20 / 3, 5, 2);
    for (let i = 0; i < positions.length; i += 9) {
      expect(new Vector3().fromArray(normals, i).dot(new Vector3().fromArray(positions, i).sub(center))).toBeGreaterThan(0);
    }
    const bytes = wedge();
    bytes.writeFloatLE(NaN, 84 + 12);
    expect(readSTL(bytes)).toBeNull();
    expect(triangleCount(wedge().subarray(0, 200))).toBeNull();
  });
});

it('has the checksum of zip files', () => expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926));
