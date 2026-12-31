import { Box3, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Texture, Vector2, Vector3 } from 'three';
import type { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { describe, expect, it } from 'vitest';
import { drawAs } from '../src/diagram/drawing';
import { cornersOf, framing } from '../src/diagram/framing';
import { type FrameItem, Kinematics, type SceneDescription, upward } from '../src/diagram/kinematics';
import { coordinatesAt } from '../src/diagram/player';
import { first } from '../src/examples';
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

describe('the camera', () => {
  const toward = new Vector3(0.5, 0.35, 1).normalize();
  const boxes: [string, Box3][] = [
    ['a cube', new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1))],
    ['wide, away from the origin', new Box3(new Vector3(3, 1, 0), new Vector3(9, 1.5, 0.5))],
    ['tall', new Box3(new Vector3(0, -8, 0), new Vector3(0.5, 0, 0.5))],
    ['deep', new Box3(new Vector3(0, 0, -5), new Vector3(1, 1, 5))],
    ['flat', new Box3(new Vector3(0, 0, 0), new Vector3(2, 1, 0))],
  ];
  it.each(boxes.flatMap(([name, box]) => [0.4, 1, 3.5].map((aspect) => [name, aspect, box] as const)))('sees all of what is %s and fills the view, at %s', (_, aspect, box) => {
    const points = cornersOf(box);
    const { target, distance } = framing(points, toward, (20 * Math.PI) / 180, aspect);
    const camera = new PerspectiveCamera(40, aspect, 0.01, 1000);
    camera.position.copy(target).addScaledVector(toward, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const seen = points.map((p) => p.clone().project(camera));
    const span = (axis: 'x' | 'y') => [Math.min(...seen.map((p) => p[axis])), Math.max(...seen.map((p) => p[axis]))] as const;
    const [left, right] = span('x');
    const [bottom, top] = span('y');
    // The same margin on both sides of the direction that is the tighter one, and no more in the other
    const tight = Math.max(right, top);
    expect(tight).toBeCloseTo(1 / 1.08, 6);
    expect(Math.min(left, bottom)).toBeGreaterThan(-0.95);
    expect(right === tight ? left : bottom).toBeCloseTo(-tight, 6);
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
  const { scene, simulation } = first.recording!;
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

describe('drawing style', () => {
  const [paper, ink, gold] = [new Color('#ffffff'), new Color('#000000'), new Color('#b08000')];
  const lineColor = (map: Texture | null, chosen?: Color) => {
    const surface = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: gold, map }));
    drawAs(new Group().add(surface), true, true, { paper, ink, size: new Vector2(100, 100), isSelected: false, color: chosen });
    return (surface.children[0] as LineSegments2).material.color.getHexString();
  };
  it('has lines in the color of a part, of the text for a part with a picture, and of a chosen color', () => {
    expect(lineColor(null)).toBe(gold.getHexString());
    expect(lineColor(new Texture())).toBe(ink.getHexString());
    expect(lineColor(new Texture(), new Color('#ff0000'))).toBe('ff0000');
  });
  it('has lines in the color of the text where a color would not show on the paper', () => {
    const on = (page: string, color: string) => {
      const surface = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: '#000000' }));
      drawAs(new Group().add(surface), true, true, { paper: new Color(page), ink: new Color('#123456'), size: new Vector2(100, 100), isSelected: false, color: new Color(color) });
      return (surface.children[0] as LineSegments2).material.color.getHexString();
    };
    expect(on('#f1f0f0', '#ffffff')).toBe('123456');
    expect(on('#f1f0f0', '#cccccc')).toBe('123456');
    expect(on('#f1f0f0', '#ffff00')).toBe('ffff00');
    expect(on('#121212', '#202020')).toBe('123456');
  });
});
