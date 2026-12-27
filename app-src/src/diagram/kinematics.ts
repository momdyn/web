// The motion of a model, from the engine's description of its diagram (format 1): frames turned relative to a parent
// frame and points offset from a parent point, by amounts that are constants plus multiples of the coordinates.
// Placing everything needs no Python, so it can be done for each picture.
import { Quaternion, Vector3 } from 'three';

export type Amount = number | { c: number; q: [index: number, coefficient: number][] };
export interface Term { frame: string; components: [Amount, Amount, Amount] }
export interface FrameItem {
  key: string; parent: string; method: 'Body' | 'Space' | 'Axis' | 'Quaternion';
  order?: string; angles?: Amount[]; angle?: Amount; axis?: Term[];
}
export interface PointItem { key: string; parent: string; offset: Term[] }
export interface VectorItem { key: string; point: string; terms: Term[] }
export interface ObjectItem {
  kind: 'frame' | 'vector' | 'point' | 'particle' | 'box' | 'cylinder' | 'cone' | 'general' | 'mesh' | 'spring';
  key: string; frame?: string | null; point?: string | null; vector?: string | null; color?: string | null;
  length?: number; width?: number; height?: number; radius?: number;
  moments?: number[]; axes?: number[][]; from?: string; to?: string; spring?: boolean; damper?: boolean;
  bounds?: { min: Corner; max: Corner } | null; scale?: number; asset?: string | null; plain_asset?: string | null;
}
interface Corner { x: number; y: number; z: number }
export interface SceneDescription {
  schema: number; coordinates: string[]; initial: number[];
  frames: FrameItem[]; points: PointItem[]; vectors: VectorItem[]; objects: ObjectItem[]; warnings: string[];
}

const INERTIAL = 'inertial';
const ORIGIN = 'origin';
const AXES: Record<string, Vector3> = {
  X: new Vector3(1, 0, 0), Y: new Vector3(0, 1, 0), Z: new Vector3(0, 0, 1),
  1: new Vector3(1, 0, 0), 2: new Vector3(0, 1, 0), 3: new Vector3(0, 0, 1),
};

function amount(value: Amount, q: ArrayLike<number>): number {
  if (typeof value === 'number') return value;
  return value.q.reduce((sum, [index, coefficient]) => sum + coefficient * (q[index] ?? 0), value.c);
}

/** Items in an order in which each comes after those that it needs */
function sorted<T extends { key: string }>(items: T[], what: string, root: string, needs: (item: T) => string[]): T[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const result = new Set<T>();
  const open = new Set<T>();
  const visit = (key: string) => {
    if (key === root) return;
    const item = byKey.get(key);
    if (!item) throw new Error(`The diagram has no ${what} named ${key}`);
    if (result.has(item)) return;
    if (open.has(item)) throw new Error(`The ${what} ${key} depends on itself`);
    open.add(item);
    needs(item).forEach(visit);
    result.add(item);
  };
  items.forEach((item) => visit(item.key));
  return [...result];
}

/** Where the frames and points are, for one set of coordinates */
export class Placement {
  readonly rotations = new Map<string, Quaternion>([[INERTIAL, new Quaternion()]]);
  readonly positions = new Map<string, Vector3>([[ORIGIN, new Vector3()]]);

  constructor(private readonly q: ArrayLike<number>) {}

  rotation(frame: string | null | undefined): Quaternion {
    return this.rotations.get(frame ?? INERTIAL) ?? this.rotations.get(INERTIAL)!;
  }

  position(point: string | null | undefined): Vector3 {
    return this.positions.get(point ?? ORIGIN) ?? this.positions.get(ORIGIN)!;
  }

  /** The sum of the parts of a vector, in the inertial frame */
  vector(terms: Term[]): Vector3 {
    const sum = new Vector3();
    for (const { frame, components: [x, y, z] } of terms) {
      sum.add(new Vector3(amount(x, this.q), amount(y, this.q), amount(z, this.q)).applyQuaternion(this.rotation(frame)));
    }
    return sum;
  }

  /** The turn of a frame from its parent */
  turn(frame: FrameItem): Quaternion {
    const angles = (frame.angles ?? []).map((a) => amount(a, this.q));
    if (frame.method === 'Quaternion') {
      const [w = 1, x = 0, y = 0, z = 0] = angles;
      return new Quaternion(x, y, z, w).normalize();
    }
    if (frame.method === 'Axis') {
      const axis = this.vector(frame.axis ?? []).applyQuaternion(this.rotation(frame.parent).clone().invert());
      return axis.lengthSq() > 0 ? new Quaternion().setFromAxisAngle(axis.normalize(), amount(frame.angle ?? 0, this.q)) : new Quaternion();
    }
    const total = new Quaternion();
    [...(frame.order ?? 'ZYX')].forEach((letter, i) => {
      const step = new Quaternion().setFromAxisAngle(AXES[letter.toUpperCase()] ?? AXES.Z!, angles[i] ?? 0);
      // Body: about the axes as they have turned. Space: about the axes of the parent.
      if (frame.method === 'Body') total.multiply(step); else total.premultiply(step);
    });
    return total;
  }
}

export class Kinematics {
  private readonly frames: FrameItem[];
  private readonly points: PointItem[];
  readonly vectors: Map<string, VectorItem>;

  constructor(readonly scene: SceneDescription) {
    if (scene.schema !== 1) throw new Error(`This version cannot draw diagrams of format ${scene.schema}`);
    this.frames = sorted(scene.frames, 'frame', INERTIAL, (f) => [f.parent, ...(f.axis ?? []).map((t) => t.frame)]);
    this.points = sorted(scene.points, 'point', ORIGIN, (p) => [p.parent]);
    this.vectors = new Map(scene.vectors.map((v) => [v.key, v]));
  }

  place(q: ArrayLike<number>): Placement {
    const placement = new Placement(q);
    for (const frame of this.frames) {
      placement.rotations.set(frame.key, placement.rotation(frame.parent).clone().multiply(placement.turn(frame)));
    }
    for (const point of this.points) {
      placement.positions.set(point.key, placement.vector(point.offset).add(placement.position(point.parent)));
    }
    return placement;
  }
}

/** Which way is up, against gravity */
export function upward(gravity: string | null | undefined): Vector3 {
  const match = /^([+-])([XYZ])$/.exec(gravity ?? '');
  return match ? AXES[match[2]!]!.clone().multiplyScalar(match[1] === '-' ? 1 : -1) : AXES.Y!.clone();
}
