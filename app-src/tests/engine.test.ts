// Runs the library and Python as the worker does, to compare what is drawn with what a model says.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Euler, type Mesh, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Kinematics, type SceneDescription } from '../src/diagram/kinematics';
import { put, shape } from '../src/diagram/shapes';
import { coordinatesAt } from '../src/diagram/player';
import { readSTL } from '../src/files/stl';
import { pieces, sentencePieces, symbolsOf } from '../src/equations/formula';
import { type Equations, type Place, put as replace, toSimplify } from '../src/equations/equations';
import { bodyBlocks, type Block, frameBlocks, loadBlocks, type Parts, pointBlocks, symbolBlocks, wordsOf } from '../src/report/describe';
import { endsEarly } from '../src/editor/settings';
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

describe('a load that is written as typed', () => {
  it('drops the "(t)" of the states, and of nothing else', () => {
    const states = ['q', 'θ_{Pin}'].map((name) => ({ name, symbol: name, equals: null, initial: 0, description: '' }));
    const [, load] = loadBlocks({ joint_loads: [], user_loads: [{ type: 'moment', plain: true, force: 'Moment = sq(t) + 2*q(t) + θ_{Pin}(t) + sin(t)*(t)' }] }, [], states);
    expect(load!.items[1]).toMatchObject({ label: 'Moment', right: ['sq(t) + 2*q + θ_{Pin} + sin(t)*(t)', expect.any(String)] });
  });
});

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

/** An expression without its spaces and braces, and what the page writes, turned back to that */
const bare = (text: string) => text.replaceAll('**', '^').replaceAll('*', '·').replace(/[{} ]/g, '').replace(/\^\(([^()]*)\)/g, '^$1').replace(/\bpi\b/g, 'π').replaceAll('sqrt', '√');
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

const examples = ['cart-and-pendulum', 'double-pendulum', 'tumbling-box', 'three-link-pendulum', 'spinning-box', 'drubble'];

describe('the equations of the examples', () => {
  it.each(examples)('are written without a loss, quick and simplified: %s', (name) => {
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

it('a model without a duration is simulated for the time that the page takes as the default', () => {
  const { time_duration: duration } = new momdyn.Editor({ schema: 2, settings: {}, components: [] }).settings;
  expect(endsEarly(duration, undefined)).toBeNull();
  expect(endsEarly(duration * 0.99, undefined)).not.toBeNull();
});

it('a frame named R moves a model as a frame with another name does', () => {
  // (R is also what the fixed frame is called: a model from before that was refused can have a frame of its own named so)
  const states = (name: string) => new momdyn.Mechanism({ schema: 2, settings: { gravity_method: 'Uniform', gravity_constant: 9.81, gravity_direction: '-Y', time_duration: 1 }, components: [
    { type: 'frame', args: { name, ref_frame: 'inertial', rotation_method: 'Body', rotation_sequence: 'XYZ', first_angle: 0.4 } },
    { type: 'frame', args: { name: 'G', ref_frame: 'inertial', rotation_method: 'Axis', angle: 0.5, axis: `${name}.y` } },
    { type: 'revolute_joint', args: { name: 'A', parent: 'G', axis: '+Z', dof: [{ initial: 0.7 }] } },
    { type: 'rigid_translation', args: { name: 'T', parent: 'A', x: 1 } },
    { type: 'particle', args: { name: 'P', mass: 1, parent: 'T' } },
  ] }).simulate().states;
  const [named, other] = [states('R'), states('F')];
  expect(named.length).toBeGreaterThan(20);
  expect(Math.abs(named.at(-2)! - 0.7)).toBeGreaterThan(0.1); // (it moved)
  named.forEach((value, i) => expect(value).toBeCloseTo(other[i]!, 8));
});

it('writes a simulation as CSV, the same as the other apps', () => {
  const simulation = { times: new Float64Array([0, 0.5]), states: new Float64Array([1, NaN, Infinity, -Infinity]), names: ['q(t)', '=a,b'], sensors: new Float64Array([2, 1 / 3]), sensorNames: ['r_{P}.x'] };
  expect(momdyn.rules.csv(simulation)).toBe('Time [sec],q(t),"\'=a,b",r_{P}.x\n0,1,nan,2\n0.5,inf,-inf,0.3333333333333333\n');
});

describe('the report of the examples', () => {
  it.each(examples)('has everything that the library says, without a loss: %s', (name) => {
    const text = readFileSync(new URL(`../src/examples/${name}.json`, import.meta.url), 'utf8');
    const mechanism = new momdyn.Mechanism(text);
    mechanism.solve(); // as the page does first: the rates of the coordinates are then written with the speeds
    const words = wordsOf(JSON.parse(text));
    const { frames, points, bodies, loads } = mechanism.report() as Parts;
    const constants = mechanism.constants();
    const made = {
      symbols: symbolBlocks({ states: mechanism.states(), constants, bodies: mechanism.bodyConstants() }),
      frames: frameBlocks(frames), points: pointBlocks(points), bodies: bodyBlocks(bodies), loads: loadBlocks(loads, constants, Object.values(mechanism.states()).flat()),
    };
    const keys = Object.values(made).flat().map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
    // One section at a time gives the same
    for (const part of ['frames', 'points', 'bodies', 'loads'] as const) expect((mechanism.report([part]) as Parts)[part]).toEqual({ frames, points, bodies, loads }[part]);

    const of = (blocks: Block[], key: string) => blocks.find((block) => block.key === key)!.items;
    const rights = (blocks: Block[], key: string): unknown[] => of(blocks, key).flatMap((item): unknown[] => (item.kind === 'equation' ? [item.right] : item.kind === 'matrix' ? [item.rows] : []));
    expect(made.frames.map(({ title }) => title)).toEqual(frames.map(({ key }) => key));
    for (const frame of frames.slice(1)) expect(rights(made.frames, `frames:${frame.key}`)).toEqual([frame.dcm, frame.omega]);
    for (const point of points.slice(1)) expect(rights(made.points, `points:${point.key}`)).toEqual([point.position, point.velocity]);
    const all = [...bodies.particles, ...bodies.general_rigid_bodies, ...bodies.solid_bodies];
    expect(made.bodies.filter(({ isGroup }) => !isGroup).map(({ title }) => title)).toEqual(all.map((body) => body.name[1]));
    for (const body of bodies.solid_bodies) {
      const numbers = of(made.bodies, `bodies:solid:${body.name[0]}`).flatMap((item) => (item.kind === 'equation' ? [[item.symbol, item.value]] : []));
      expect(numbers).toEqual([body.mass!, body.ixx!, body.iyy!, body.izz!].map(({ symbol, value }) => [symbol, value]));
    }
    // Every number of a load is there
    for (const { items } of made.loads) for (const item of items) if (item.kind === 'equation' && !item.right) expect(item.value).toBeTypeOf('number');
    // Every symbol that is a state or a number is explained once
    const explained = made.symbols.flatMap(({ items }) => items.flatMap((item) => (item.kind === 'symbol' ? [item.symbol] : [])));
    expect(explained).toHaveLength(constants.length + mechanism.bodyConstants().length + mechanism.states().coordinates.length + mechanism.states().speeds.length);
    expect(new Set(explained).size).toBe(explained.length);
    // What is written is the expression, whatever its symbols are
    const expressions = Object.values(made).flat().flatMap(({ items }) => items.flatMap((item) => (item.kind === 'equation' ? [item.right] : item.kind === 'matrix' ? item.rows.flat() : [])));
    for (const expression of expressions) if (expression) expect(back(expression[1])).toBe(bare(expression[1]));
    // and no sentence shows how it was marked
    for (const { items } of Object.values(made).flat()) for (const item of items) {
      if (item.kind === 'text') expect(sentencePieces(item.text, words).map((part) => part.text).join('')).not.toMatch(/[{}*_^]|undefined|null/);
    }
  });
});
