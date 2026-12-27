import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type FrameItem, Kinematics, type SceneDescription, upward } from '../src/diagram/kinematics';
import { coordinatesAt } from '../src/diagram/player';
import { examples } from '../src/examples';
import reference from './cart-and-pendulum.reference.json';

const empty: SceneDescription = { schema: 1, coordinates: [], initial: [], frames: [], points: [], vectors: [], objects: [], warnings: [] };
const near = (v: Vector3, x: number, y: number, z: number) => expect(v.distanceTo(new Vector3(x, y, z))).toBeLessThan(1e-9);
/** Where a frame puts its own x axis and y axis */
const axesOf = (frame: Omit<FrameItem, 'key' | 'parent'>, q: number[] = []) => {
  const turn = new Kinematics({ ...empty, frames: [{ key: 'A', parent: 'inertial', ...frame }] }).place(q).rotation('A');
  return [new Vector3(1, 0, 0).applyQuaternion(turn), new Vector3(0, 1, 0).applyQuaternion(turn)] as const;
};
const right = Math.PI / 2;

describe('kinematics', () => {
  it('turns about an axis by a multiple of a coordinate', () => {
    const [x, y] = axesOf({ method: 'Axis', angle: { c: right, q: [[0, 2]] }, axis: [{ frame: 'inertial', components: [0, 0, 5] }] }, [right]);
    near(x, 0, -1, 0); // 90 + 2 * 90 degrees
    near(y, 1, 0, 0);
  });

  it('tells body rotations, about axes that have turned, from space rotations', () => {
    const [body] = axesOf({ method: 'Body', order: 'ZYX', angles: [right, right, 0] });
    near(body, 0, 0, -1);
    const [space] = axesOf({ method: 'Space', order: 'ZYX', angles: [right, right, 0] });
    near(space, 0, 1, 0);
  });

  it('reads a quaternion with its scalar first', () => {
    const [x] = axesOf({ method: 'Quaternion', angles: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] });
    near(x, 0, 1, 0);
  });

  it('places what is listed before its parent', () => {
    const placed = new Kinematics({
      ...empty,
      points: [
        { key: 'b', parent: 'a', offset: [{ frame: 'B', components: [1, 0, 0] }] },
        { key: 'a', parent: 'origin', offset: [{ frame: 'inertial', components: [{ c: 1, q: [[0, 1]] }, 0, 0] }] },
      ],
      frames: [
        { key: 'B', parent: 'A', method: 'Body', order: 'ZYX', angles: [right, 0, 0] },
        { key: 'A', parent: 'inertial', method: 'Body', order: 'ZYX', angles: [right, 0, 0] },
      ],
    }).place([2]);
    near(placed.position('b'), 2, 0, 0); // 1 + 2 along x, then one back
  });

  it('refuses a loop, an unknown name, and another format', () => {
    const point = (key: string, parent: string) => ({ key, parent, offset: [] });
    expect(() => new Kinematics({ ...empty, points: [point('a', 'b'), point('b', 'a')] })).toThrow('depends on itself');
    expect(() => new Kinematics({ ...empty, points: [point('a', '__proto__')] })).toThrow('no point named');
    expect(() => new Kinematics({ ...empty, schema: 2 })).toThrow('format 2');
  });

  it('has up against gravity', () => {
    near(upward('-Y'), 0, 1, 0);
    near(upward('+Z'), 0, 0, -1);
    near(upward(null), 0, 1, 0);
  });
});

describe('playing', () => {
  const simulation = { times: [0, 1, 3], states: [0, 9, 10, 9, 30, 9], names: ['a', 'b'], coordinateCount: 1 };
  it('gives the coordinates between two steps', () => {
    expect([-1, 0, 0.5, 1, 2, 3, 4].map((t) => coordinatesAt(simulation, t)[0])).toEqual([0, 0, 5, 10, 20, 30, 30]);
    expect(coordinatesAt({ ...simulation, times: [], states: [] }, 0)).toEqual([]);
  });
});

describe('the recorded example', () => {
  const { scene, simulation } = examples[0]!.recording!;
  it('agrees with a solution that was made without MOMDYN', () => {
    expect(reference).toHaveLength(simulation.times.length);
    const width = simulation.names.length;
    const errors = reference.flatMap((row, i) => row.map((value, j) => Math.abs(simulation.states[i * width + j]! - value)));
    expect(Math.max(...errors)).toBeLessThan(1e-3);
  });

  it('can be placed at every time, with the bob one length from the cart', () => {
    const kinematics = new Kinematics(scene);
    for (const time of simulation.times) {
      const placed = kinematics.place(coordinatesAt(simulation, time));
      expect(placed.position('tip').distanceTo(placed.position('cart'))).toBeCloseTo(1, 9);
    }
  });
});
