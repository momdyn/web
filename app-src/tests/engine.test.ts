// Runs the library and Python as the worker does, to compare what is drawn with what a model says.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Euler, type Mesh, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Kinematics, type SceneDescription } from '../src/diagram/kinematics';
import { put, shape } from '../src/diagram/shapes';
import { coordinatesAt } from '../src/diagram/player';
import { readSTL } from '../src/files/stl';
import { pieces, symbolsOf } from '../src/equations/formula';
import { type Equations, type Place, put as replace, toSimplify } from '../src/equations/equations';
import { sha256, wedge, wedgeModel } from './archives.mjs';

const vendor = new URL('../../app/vendor/', import.meta.url);
const folder = (start: string) => new URL(`${readdirSync(vendor).find((name) => name.startsWith(start))!}/`, vendor);
let momdyn: typeof import('../src/engine/momdyn');
let python: Awaited<ReturnType<typeof import('pyodide').loadPyodide>>;

beforeAll(async () => {
  const files = folder('python-');
  const { loadPyodide } = (await import(/* @vite-ignore */ new URL('pyodide.mjs', files).href)) as typeof import('pyodide');
  python = await loadPyodide({ indexURL: fileURLToPath(files) });
  python.unpackArchive(new Uint8Array(readFileSync(new URL('packages.zip', files))), 'zip', { extractDir: python.runPython('import site; site.getsitepackages()[0]') });
  momdyn = (await import(/* @vite-ignore */ new URL('momdyn.mjs', folder('momdyn-')).href)) as typeof momdyn;
  momdyn.usePyodide(python);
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

describe('the equations of the examples', () => {
  /** An expression without its spaces and braces, and what the page writes, turned back to that */
  const bare = (text: string) => text.replaceAll('**', '^').replaceAll('*', '·').replace(/[{} ]/g, '').replace(/\^\(([^()]*)\)/g, '^$1').replaceAll('pi', 'π').replaceAll('sqrt', '√');
  const back = (text: string) => {
    let result = '';
    let before = 'line';
    for (const { text: t, place } of pieces(text)) {
      const plain = t.replace(/ ([+−])\u00a0/g, '$1').replace(/[ \u00a0]/g, '·').replaceAll('−', '-');
      result += (place === 'sub' ? '_' : place === 'sup' && before !== 'sup' ? '^' : '') + plain;
      before = place;
    }
    return result;
  };

  it.each(['cart-and-pendulum', 'double-pendulum', 'tumbling-box'])('are written without a loss, quick and simplified: %s', (name) => {
    const mechanism = new momdyn.Mechanism(readFileSync(new URL(`../src/examples/${name}.json`, import.meta.url), 'utf8'));
    const equations = mechanism.equations({ simplified: false }) as Equations;
    const plain = () => [...equations.mass_matrix, ...equations.forcing].flat().map((entry) => entry![0]);
    const quick = plain();
    const all = () => [...equations.kindiffdict.flat(), ...[...equations.mass_matrix, ...equations.forcing].flat().map((entry) => entry![1])];
    const check = () => all().forEach((text) => expect(back(text)).toBe(bare(text)));
    check();
    for (const place of toSimplify(equations)) replace(equations, place, simplified(mechanism, place));
    check();
    // The same numbers, whatever the symbols are. (These expressions are of our own examples: nothing of a user's is ever evaluated.)
    const symbols = [...new Set([...quick, ...plain()].flatMap((text) => [...symbolsOf(text)]))].sort((a, b) => b.length - a.length);
    const numbers = (texts: string[], values: number[]) => texts.map((text) => {
      let code = text.replaceAll('(t)', '');
      symbols.forEach((symbol, i) => { code = code.replaceAll(symbol, `[${i}]`); });
      return python.runPython(code.replace(/\[(\d+)\]/g, (_, i: string) => `(${values[Number(i)]})`), { globals: python.runPython('import math; dict(vars(math))') }) as number;
    });
    for (let k = 1; k <= 3; k++) {
      const values = symbols.map((_, i) => 0.3 + 2 * Math.abs(Math.sin(12.9898 * (i + 1) * k)));
      const [before, after] = [numbers(quick, values), numbers(plain(), values)];
      before.forEach((value, i) => expect(Math.abs(after[i]! - value)).toBeLessThan(1e-9 * Math.max(1, Math.abs(value))));
      expect(before.some((value) => Math.abs(value) > 0.01)).toBe(true);
    }
    // Every symbol is explained
    const explained = new Set([...mechanism.states().coordinates, ...mechanism.states().speeds, ...mechanism.constants(), ...mechanism.bodyConstants()].map((s) => s.name));
    expect(symbols.filter((symbol) => !explained.has(symbol) && symbol !== 't')).toEqual([]);
    // Entry by entry it is the same as all at once
    expect(equations).toEqual(mechanism.equations());
  });
  const simplified = (mechanism: InstanceType<typeof momdyn.Mechanism>, place: Place) =>
    place.part === 'kindiffdict' ? mechanism.simplifiedEntry(place.part, place.row) : mechanism.simplifiedEntry(place.part, place.row, place.part === 'mass_matrix' ? place.column : undefined);
});
