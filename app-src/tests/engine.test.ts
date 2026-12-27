// Runs the library and Python as the worker does, to compare what is drawn with what a model says.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Euler, type Mesh, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Kinematics, type SceneDescription } from '../src/diagram/kinematics';
import { put, shape } from '../src/diagram/shapes';
import { coordinatesAt } from '../src/diagram/player';
import { readSTL } from '../src/files/stl';
import { sha256, wedge, wedgeModel } from './archives.mjs';

const vendor = new URL('../../app/vendor/', import.meta.url);
const folder = (start: string) => new URL(`${readdirSync(vendor).find((name) => name.startsWith(start))!}/`, vendor);
let momdyn: typeof import('../src/engine/momdyn');

beforeAll(async () => {
  const python = folder('python-');
  const { loadPyodide } = (await import(/* @vite-ignore */ new URL('pyodide.mjs', python).href)) as typeof import('pyodide');
  const pyodide = await loadPyodide({ indexURL: fileURLToPath(python) });
  pyodide.unpackArchive(new Uint8Array(readFileSync(new URL('packages.zip', python))), 'zip', { extractDir: pyodide.runPython('import site; site.getsitepackages()[0]') });
  momdyn = (await import(/* @vite-ignore */ new URL('momdyn.mjs', folder('momdyn-')).href)) as typeof momdyn;
  momdyn.usePyodide(pyodide);
}, 60000);

describe('a mesh body, turned, moved and in centimeters', () => {
  it('is drawn where its model puts it, while it swings', () => {
    const name = `${sha256(wedge())}.stl`;
    const triangles = readSTL(wedge())!;
    const mechanism = new momdyn.Mechanism(wedgeModel(name));
    const scene = mechanism.scene() as SceneDescription;
    const simulation = mechanism.simulate();
    const item = scene.objects.find((o) => o.kind === 'mesh')!;
    const drawn = shape(item, 0.2, new Map([[name, triangles]]));
    const kinematics = new Kinematics(scene);
    const angles = new Set<number>();
    for (const time of [0, 0.3, 1.1, 2]) {
      const q = coordinatesAt(simulation, time);
      angles.add(q[0]!);
      put(drawn, item, kinematics, kinematics.place(q));
      drawn.updateMatrixWorld(true);
      // By hand from the model: turned by roll, moved along the frame of the pin, and turned with the pin
      const roll = new Quaternion().setFromEuler(new Euler(0.4, 0, 0));
      const pin = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), q[0]!);
      for (let i = 0; i < triangles.positions.length; i += 3) {
        const corner = new Vector3().fromArray(triangles.positions, i);
        const expected = corner.clone().multiplyScalar(0.01).applyQuaternion(roll).add(new Vector3(0.05, 0, 0)).applyQuaternion(pin);
        expect((drawn.children[0] as Mesh).localToWorld(corner).distanceTo(expected)).toBeLessThan(1e-9);
      }
    }
    expect(angles.size).toBe(4);
  });
});
