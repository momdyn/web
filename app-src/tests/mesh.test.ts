import { describe, expect, it } from 'vitest';
import { triangleCount } from '../src/files/stl';
import { importMesh, writeSTL } from '../src/mesh/import';
import { measure } from '../src/mesh/measure';
import { massFields, newMeshTexts } from '../src/mesh/section';
import { wedge, wedgeModel } from './archives.mjs';

const stl = () => new Uint8Array(wedge());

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
