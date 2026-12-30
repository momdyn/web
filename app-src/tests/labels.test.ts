import { Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { anglesOf, rotationOf } from '../src/diagram/euler';
import { labelsOf, sequencesOf, symbolOf, turnsOf } from '../src/diagram/labels';
import { place } from '../src/diagram/layout';
import type { SceneDescription } from '../src/diagram/kinematics';

describe('the labels of the diagram', () => {
  it('reads a name of the engine as a letter and its subscript', () => {
    expect([symbolOf('θ_A(t)'), symbolOf('x_{Slide}'), symbolOf('p'), symbolOf('2*m_a')]).toEqual([{ base: 'θ', sub: 'A' }, { base: 'x', sub: 'Slide' }, { base: 'p', sub: '' }, { base: '2*m_a', sub: '' }]);
  });

  it('writes each coordinate once: an angle at its arc, and another at the vector that it moves along', () => {
    const along = (i: number) => ({ c: 0, q: [[i, 1]] as [number, number][] });
    const scene: SceneDescription = {
      schema: 1, coordinates: ['x(t)', 'θ(t)'], initial: [1, 0.5], warnings: [], points: [],
      frames: [{ key: 'E', parent: 'inertial', method: 'Body', order: 'ZYX', angles: [along(1), 0, 0] }],
      vectors: [{ key: 'x', point: 'origin', terms: [{ frame: 'inertial', components: [along(0), 0, 0] }] },
        { key: 'r', point: 'origin', terms: [{ frame: 'inertial', components: [along(0), along(1), 0] }] }],
      objects: [{ kind: 'frame', key: 'Frame.E', frame: 'E', point: 's' }, { kind: 'vector', key: 'Vector.x', vector: 'x' }, { kind: 'vector', key: 'Vector.r', vector: 'r' },
        { kind: 'point', key: 'Point.origin', point: null }, { kind: 'spring', key: 'damper.d', from: 'origin', to: 's', ...{ c: 'c_x' } }],
    };
    const { labels, arcs } = labelsOf(scene);
    expect(arcs).toEqual([{ object: 0, frame: 'E', turn: 0, size: 0.2 }]);
    const of = (kind: 'coordinates' | 'names' | 'springs') => labels.filter((label) => label.kinds.includes(kind)).map(({ text }) => text.base + (text.sub && `_${text.sub}`));
    expect(of('coordinates')).toEqual(['θ', 'x']); // (x is the name of its vector, and is one label)
    expect(of('names')).toEqual(['x_E', 'y_E', 'z_E', 'x', 'r', 'O']);
    expect(of('springs')).toEqual(['c_x']);
  });

  it('takes the turns about fixed axes in the other order, and finds the angles of a quaternion', () => {
    expect(turnsOf({ key: 'A', parent: 'inertial', method: 'Space', order: 'xyz', angles: [1, 2, 3] })).toEqual([{ axis: 'Z', angle: 3 }, { axis: 'Y', angle: 2 }, { axis: 'X', angle: 1 }]);
    for (const sequence of ['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX', 'XYX', 'XZX', 'YXY', 'YZY', 'ZXZ', 'ZYZ']) {
      for (let k = 0; k < 20; k++) {
        const angles = [3 * Math.sin(7 * k + 1), 3 * Math.sin(3 * k + 2), 3 * Math.sin(5 * k + 3)];
        const rotation = rotationOf(sequence, angles);
        const found = anglesOf(rotation, sequence, angles);
        expect(Math.abs(rotationOf(sequence, found).dot(rotation)), sequence).toBeCloseTo(1, 6);
        found.forEach((angle, i) => expect(Math.cos(angle - angles[i]!), `${sequence} ${angles}`).toBeCloseTo(1, 5));
      }
      // Where the first and the last turn are about one line
      const locked = rotationOf(sequence, [0.4, sequence[0] === sequence[2] ? 0 : Math.PI / 2, 0.3]);
      expect(Math.abs(rotationOf(sequence, anglesOf(locked, sequence, [0, 0, 0])).dot(locked))).toBeCloseTo(1, 6);
      expect(anglesOf(new Quaternion(), sequence, [0, 0, 0]).map((angle) => Math.abs(angle))).toEqual([0, 0, 0]);
    }
    expect(sequencesOf([{ type: 'free_motion_joint', args: { name: 'F', rotation_sequence: 'ZYZ', dof: [{}, {}, {}, { initial: 0.2 }] } }]).get('F')).toEqual({ sequence: 'ZYZ', start: [0.2, 0, 0] });
  });

  it('puts labels beside their anchors, clear of each other, and leaves them on their sides', () => {
    const items = ['a', 'b', 'c'].map((id) => ({ id, x: 100, y: 100, width: 30, height: 20 }));
    const sides = new Map<string, number>();
    const centers = [...place(items, sides).values()];
    for (const [i, a] of centers.entries()) for (const b of centers.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 30 || Math.abs(a.y - b.y) >= 20).toBe(true);
    const before = new Map(sides);
    place(items, sides);
    expect(sides).toEqual(before);
  });
});
