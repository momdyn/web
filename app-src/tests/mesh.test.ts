import { describe, expect, it } from 'vitest';
import { triangleCount } from '../src/files/stl';
import { importMesh, writeSTL } from '../src/mesh/import';
import { measure } from '../src/mesh/measure';
import { massFields, newMeshTexts } from '../src/mesh/section';
import { wedge, wedgeModel } from './archives.mjs';

const stl = () => new Uint8Array(wedge());

/** The box from (0,0,0) to (3,2,1), its triangles facing out */
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? 3 : 0, i & 2 ? 2 : 0, i & 4 ? 1 : 0]);
const FACES = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
/** A GLB file with that box at each of [nodes] */
function glb(nodes: object[], more: object = {}): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(96 + 72);
  data.set(new Uint8Array(new Float32Array(CORNERS).buffer));
  data.set(new Uint8Array(new Uint16Array(FACES).buffer), 96);
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes: nodes.map((node) => ({ mesh: 0, ...node })),
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: data.length }],
    bufferViews: [{ buffer: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [3, 2, 1] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
    ...more,
  }));
  const text = (json.length + 3) & ~3;
  const file = new Uint8Array(28 + text + data.length).fill(0x20, 20, 20 + text);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, text, 0x4e4f534a].forEach((value, i) => view.setUint32(4 * i, value, true));
  file.set(json, 20);
  view.setUint32(20 + text, data.length, true);
  view.setUint32(24 + text, 0x004e4942, true);
  file.set(data, 28 + text);
  return file;
}

describe('a GLB file', () => {
  it('measures a mirrored part as it measures the others', async () => {
    for (const [node, volume] of [[{ scale: [-1, 1, 1], translation: [-5, 0, 0] }, 12], [{ scale: [-0.5, 0.5, 0.5] }, 6.75],
      [{ matrix: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -5, 0, 0, 1] }, 12]] as const) {
      const { properties } = await importMesh('m.glb', glb([{}, node]));
      expect(properties.volume).toBeCloseTo(volume, 5);
      expect(properties.watertight).toBe(true);
      for (const key of ['ixx', 'iyy', 'izz'] as const) expect(properties.inertia![key]).toBeGreaterThan(0);
    }
    const small = await importMesh('m.glb', glb([{}, { scale: [-0.5, 0.5, 0.5] }]));
    expect(small.properties.center!.x).toBeCloseTo((6 * 1.5 - 0.75 * 0.75) / 6.75, 5);
  });

  it('places a node by its matrix as it is, with a shear', async () => {
    const { properties } = await importMesh('s.glb', glb([{ matrix: [1, 0, 0, 0, 0.5, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }]));
    expect(properties.volume).toBeCloseTo(6, 5);
    expect(properties.bounds.max.x).toBeCloseTo(4, 5);
  });

  it('says why a compressed one, or one with a part elsewhere, is refused', async () => {
    for (const name of ['KHR_draco_mesh_compression', 'EXT_meshopt_compression']) {
      await expect(importMesh('c.glb', glb([{}], { extensionsUsed: [name], extensionsRequired: [name] }))).rejects.toThrow('The shape is compressed.');
    }
    await expect(importMesh('e.glb', glb([{}], { buffers: [{ byteLength: 168, uri: 'part.bin' }] }))).rejects.toThrow('A part of the model is in another file.');
  });
});

describe('the shape of a 3D file', () => {
  it('is measured as the model of the tests says', async () => {
    const file = await importMesh('my wedge (1).stl', stl());
    const expected = (wedgeModel().components[1]!.args as { properties: any }).properties;
    expect(file.properties.volume).toBeCloseTo(expected.volume, 6);
    expect(file.properties.watertight).toBe(true);
    for (const key of ['x', 'y', 'z'] as const) expect(file.properties.center![key]).toBeCloseTo(expected.center[key], 6);
    for (const key of ['ixx', 'iyy', 'izz', 'ixy', 'iyz', 'izx'] as const) expect(file.properties.inertia![key]).toBeCloseTo(expected.inertia[key], 3);
    expect(file.files).toHaveLength(1); // (a binary STL file is its own plain copy)
    expect(file.unit).toBe(0.001);
    expect(newMeshTexts(file, ['my_wedge__1'])).toMatchObject({ name: 'my_wedge__1_2', density: '1000', mass_source: 'density' });
  });

  it('gives the mass in meters and kilograms', async () => {
    const { properties } = await importMesh('w.stl', stl());
    // 600 cubic centimeters of water
    expect(massFields(properties, 0.01, 1000)).toMatchObject({ mass: '0.6', 'center.x': '0.0666667', 'center.y': '0.05', 'center.z': '0.02', ixx: '0.00062', izx: '0.0002', ixy: '0' });
    expect(massFields(properties, 0.01, 0)).toEqual({});
  });

  it('reads OBJ and text STL, with a plain copy of each, and types in the mass of an open shape', async () => {
    const obj = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n';
    const solid = await importMesh('t.obj', new TextEncoder().encode(obj));
    expect(solid.properties.volume).toBeCloseTo(1 / 6, 6);
    expect(solid.files.map(([name]) => name.split('.')[1])).toEqual(['obj', 'stl']);
    expect(triangleCount(solid.files[1]![1])).toBe(4);
    const open = await importMesh('o.obj', new TextEncoder().encode(obj.replace('f 2 3 4\n', '')));
    expect(open.properties.watertight).toBe(false);
    expect(newMeshTexts(open, []).mass_source).toBe('explicit');
  });

  it('refuses what cannot be a body', async () => {
    await expect(importMesh('a.ply', stl())).rejects.toThrow('Choose an STL, OBJ, or GLB file.');
    await expect(importMesh('a.glb', stl())).rejects.toThrow('a.glb could not be read.');
    await expect(importMesh('a.obj', new TextEncoder().encode('nothing'))).rejects.toThrow('has no surface');
    expect(measure(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))).toMatchObject({ volume: 0, watertight: false });
    expect(triangleCount(writeSTL(new Float32Array(18)))).toBe(2);
  });
});
