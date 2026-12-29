// What a body of uniform density with the shape of some triangles weighs and how it turns: the volume, the center of mass and the inertia,
// in the units of the triangles and for a density of one. The integrals over the volume are sums over the tetrahedra that the triangles make
// with one point (F. Tonon, "Explicit exact formulas for the 3-D tetrahedron inertia tensor", 2004).

export type Vector = { x: number; y: number; z: number };
export interface Properties {
  bounds: { min: Vector; max: Vector };
  volume: number; // zero for a shape that encloses nothing, which has no center and inertia
  watertight: boolean; // whether the triangles close, so that the volume is not only an estimate
  center?: Vector;
  inertia?: { ixx: number; iyy: number; izz: number; ixy: number; iyz: number; izx: number };
}

/** Whether each edge is run along as often one way as the other. Corners at one place, within a small part of [size], are one. */
function isClosed(corners: Float32Array, size: number): boolean {
  const step = size * 1e-5;
  const places = new Map<string, number>();
  const at = new Uint32Array(corners.length / 3);
  for (let i = 0; i < at.length; i++) {
    const key = `${Math.round(corners[3 * i]! / step)},${Math.round(corners[3 * i + 1]! / step)},${Math.round(corners[3 * i + 2]! / step)}`;
    let place = places.get(key);
    if (place === undefined) places.set(key, place = places.size);
    at[i] = place;
  }
  const edges = new Map<number, number>();
  for (let t = 0; t < at.length; t += 3) {
    const [a, b, c] = [at[t]!, at[t + 1]!, at[t + 2]!];
    if (a === b || b === c || c === a) continue;
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
      const key = from < to ? from * places.size + to : to * places.size + from;
      edges.set(key, (edges.get(key) ?? 0) + (from < to ? 1 : -1));
    }
  }
  return edges.size > 0 && [...edges.values()].every((balance) => balance === 0);
}

/** [corners]: x, y and z of the three corners of each triangle. Null if there are none, or one is not a number. */
export function measure(corners: Float32Array): Properties | null {
  if (!corners.length || corners.length % 9 || !corners.every(Number.isFinite)) return null;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < corners.length; i++) {
    low[i % 3] = Math.min(low[i % 3]!, corners[i]!);
    high[i % 3] = Math.max(high[i % 3]!, corners[i]!);
  }
  const vector = ([x, y, z]: number[]): Vector => ({ x: x!, y: y!, z: z! });
  const bounds = { min: vector(low), max: vector(high) };
  // From the middle of the shape, for accuracy
  const middle = low.map((value, k) => (value + high[k]!) / 2);
  const size = Math.max(...high.map((value, k) => value - low[k]!));
  if (!(size > 0)) return { bounds, volume: 0, watertight: false };

  let six = 0; // six times the volume
  const first = [0, 0, 0]; // of the position, over the volume
  const second = [0, 0, 0, 0, 0, 0]; // of xx, yy, zz, xy, yz, zx
  const p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let t = 0; t < corners.length; t += 9) {
    for (let k = 0; k < 9; k++) p[(k / 3) | 0]![k % 3] = corners[t + k]! - middle[k % 3]!;
    const [a, b, c] = p as [number[], number[], number[]];
    const d = a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
    const sum = [0, 1, 2].map((k) => a[k]! + b[k]! + c[k]!);
    six += d;
    for (let k = 0; k < 3; k++) first[k]! += d * sum[k]!;
    [[0, 0], [1, 1], [2, 2], [0, 1], [1, 2], [2, 0]].forEach(([i, j], n) => {
      second[n]! += d * (sum[i!]! * sum[j!]! + a[i!]! * a[j!]! + b[i!]! * b[j!]! + c[i!]! * c[j!]!);
    });
  }
  const sign = six < 0 ? -1 : 1; // (a shape whose triangles all face inward is measured as if they faced out)
  const volume = (sign * six) / 6;
  // A flat shape encloses nothing but the rounding of the sums
  if (!(volume > 1e-9 * size ** 3)) return { bounds, volume: 0, watertight: false };
  const center = first.map((value) => (sign * value) / 24 / volume);
  // About the center of mass, by the parallel axis theorem
  const [xx, yy, zz, xy, yz, zx] = second.map((value, n) => {
    const [i, j] = [[0, 0], [1, 1], [2, 2], [0, 1], [1, 2], [2, 0]][n]!;
    return (sign * value) / 120 - volume * center[i!]! * center[j!]!;
  }) as [number, number, number, number, number, number];
  return {
    bounds, volume, watertight: isClosed(corners, size),
    center: vector(center.map((value, k) => value + middle[k]!)),
    inertia: { ixx: yy + zz, iyy: zz + xx, izz: xx + yy, ixy: -xy, iyz: -yz, izx: -zx },
  };
}
