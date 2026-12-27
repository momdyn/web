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
