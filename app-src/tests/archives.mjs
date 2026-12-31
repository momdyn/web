// Makes model files for the tests, as the apps write them, and with things wrong in them.
import { createHash } from 'node:crypto';
import { crc32, deflateRawSync } from 'node:zlib';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bytesOf = (value) => (typeof value === 'string' ? Buffer.from(value) : Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value)));

/** `entries`: [path, content, options]. The options deflate it, or say something untrue of it. */
export function zip(entries) {
  const locals = [];
  const directory = [];
  let offset = 0;
  for (const [path, value, { deflate = false, size, crc, method, flags = 0x800 } = {}] of entries) {
    const content = bytesOf(value);
    const packed = deflate ? deflateRawSync(content) : content;
    const name = Buffer.from(path);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(flags, 2);
    common.writeUInt16LE(method ?? (deflate ? 8 : 0), 4);
    common.writeUInt32LE(crc ?? crc32(content), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(size ?? content.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, name]));
    locals.push(local);
    offset += local.length;
  }
  const list = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, list, end]);
}

/** A model archive. `files` are the assets by path; `manifest` changes what the manifest says. */
export function mbdz(definition, files = {}, { manifest = {}, deflate = false } = {}) {
  const contents = Object.entries({ 'model.json': definition, ...files }).map(([path, value]) => [path, bytesOf(value)]);
  const about = {
    format: 'momdyn-model', formatVersion: 1, appVersion: 'test', definitionSchema: 2, name: 'Test', created: '2026-01-01T00:00:00Z',
    files: contents.map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha256(bytes) })), ...manifest,
  };
  return zip([['manifest.json', about, { deflate }], ...contents.map(([path, bytes]) => [path, bytes, { deflate }])]);
}

/** A binary STL file of a wedge: 20 long (x), 10 wide (y), and 6 high (z) at x = 0, from a corner at the origin */
export function wedge() {
  const [a, b, c, d, e, f] = [[0, 0, 0], [20, 0, 0], [0, 0, 6], [0, 10, 0], [20, 10, 0], [0, 10, 6]];
  const triangles = [[a, b, c], [d, f, e], [a, d, e], [a, e, b], [a, c, f], [a, f, d], [b, e, f], [b, f, c]];
  const bytes = Buffer.alloc(84 + 50 * triangles.length);
  bytes.write('a wedge');
  bytes.writeUInt32LE(triangles.length, 80);
  triangles.forEach((corners, t) => corners.flat().forEach((value, k) => bytes.writeFloatLE(value, 84 + 50 * t + 12 + 4 * k)));
  return bytes;
}

/** A pendulum whose body is the wedge, in centimeters, turned and moved from its pin */
export function wedgeModel(name = `${sha256(wedge())}.stl`) {
  return {
    schema: 2,
    settings: { model_name: 'Wedge', model_description: '<img src=x onerror=alert(1)>', gravity_method: 'Uniform', gravity_constant: 9.81, gravity_direction: '-Y', time_duration: 2, approximate_size: 0.2 },
    components: [
      { type: 'revolute_joint', args: { name: 'A', axis: '+Z', dof: [{ initial: 0.3 }] } },
      { type: 'body_mesh', args: {
        name: 'Part', parent: 'A', origin: { x: 0.05, roll: 0.4 }, attach_to: 'mesh_origin', density: 1000, color: 'Amber',
        mesh: { asset: `${'0'.repeat(64)}.usdz`, plain_asset: name, filename: 'part.usdz', scale: 0.01 },
        properties: {
          volume: 600, center: { x: 20 / 3, y: 5, z: 2 }, watertight: true,
          inertia: { ixx: 6200, iyy: 14533.333333333334, izz: 18333.333333333332, ixy: 0, iyz: 0, izx: 2000 },
          bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 10, z: 6 } },
        },
      } },
    ],
  };
}

/** A GLB file of a ring about z, of gold, with a radius of 10 and a thickness of 2 */
export function ring({ plain = false } = {}) {
  const [around, across] = [48, 16];
  const positions = [];
  const normals = [];
  const indices = [];
  for (let i = 0; i < around; i++) for (let j = 0; j < across; j++) {
    const [a, b] = [(2 * Math.PI * i) / around, (2 * Math.PI * j) / across];
    normals.push(Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b));
    positions.push((10 + 2 * Math.cos(b)) * Math.cos(a), (10 + 2 * Math.cos(b)) * Math.sin(a), 2 * Math.sin(b));
    const at = (p, q) => (p % around) * across + (q % across);
    indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  }
  const parts = [Buffer.from(new Float32Array(positions).buffer), Buffer.from(new Float32Array(normals).buffer), Buffer.from(new Uint16Array(indices).buffer)];
  const data = Buffer.concat(parts);
  const offsets = parts.map((_, i) => parts.slice(0, i).reduce((sum, part) => sum + part.length, 0));
  const count = around * across;
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    ...(!plain && { materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.72, 0.25, 1], metallicFactor: 1, roughnessFactor: 0.25 } }] }),
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, ...(!plain && { material: 0 }) }] }], buffers: [{ byteLength: data.length }],
    bufferViews: parts.map((part, i) => ({ buffer: 0, byteOffset: offsets[i], byteLength: part.length })),
    accessors: [{ bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [-12, -12, -2], max: [12, 12, 2] }, { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' }],
  }));
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = (length, kind) => { const bytes = Buffer.alloc(8); bytes.writeUInt32LE(length, 0); bytes.writeUInt32LE(kind, 4); return bytes; };
  const file = Buffer.concat([Buffer.alloc(12), head(text.length, 0x4e4f534a), text, head(data.length, 0x004e4942), data]);
  [0x46546c67, 2, file.length].forEach((value, i) => file.writeUInt32LE(value, 4 * i));
  return file;
}
