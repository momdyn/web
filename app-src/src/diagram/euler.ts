// The three angles of a rotation in a sequence of axes, each turn about an axis as the ones before it have left it. Two sets of angles give every
// rotation: the one that is given is the nearest to the angles that the joint started at.
import { Matrix4, Quaternion, Vector3 } from 'three';

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;
const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const axisOf = (letter: string) => AXES['XYZ'.indexOf(letter)]!;

export function rotationOf(sequence: string, angles: number[]): Quaternion {
  const rotation = new Quaternion();
  [...sequence].forEach((letter, i) => rotation.multiply(new Quaternion().setFromAxisAngle(axisOf(letter), angles[i] ?? 0)));
  return rotation;
}

function sets(rotation: Quaternion, sequence: string): [number[], number[]] {
  const e = new Matrix4().makeRotationFromQuaternion(rotation).elements;
  const R = (row: number, column: number) => e[4 * column + row]!;
  const [i, j, last] = [...sequence].map((letter) => 'XYZ'.indexOf(letter)) as [number, number, number];
  const isRepeated = i === last; // as in ZYZ
  const k = isRepeated ? 3 - i - j : last;
  const s = (j - i + 3) % 3 === 1 ? 1 : -1; // whether i, j, k run forward
  const middle = isRepeated ? Math.acos(Math.min(1, Math.max(-1, R(i, i)))) : Math.asin(Math.min(1, Math.max(-1, s * R(i, k))));
  const isLocked = isRepeated ? Math.abs(Math.sin(middle)) < 1e-6 : Math.abs(Math.cos(middle)) < 1e-6;
  // Where the first and last turn are about the same line, only their sum is known: it is all in the first
  const angles = isLocked ? [Math.atan2(s * R(k, j), R(j, j)), middle, 0]
    : isRepeated ? [Math.atan2(R(j, i), -s * R(k, i)), middle, Math.atan2(R(i, j), s * R(i, k))]
      : [Math.atan2(-s * R(j, k), R(k, k)), middle, Math.atan2(-s * R(i, j), R(i, i))];
  return [angles, [wrapped(angles[0]! + Math.PI), wrapped(isRepeated ? -middle : Math.PI - middle), wrapped(angles[2]! + Math.PI)]];
}

export function anglesOf(rotation: Quaternion, sequence: string, start: number[]): number[] {
  const far = (angles: number[]) => angles.reduce((sum, angle, i) => sum + Math.abs(wrapped(angle - (start[i] ?? 0))), 0);
  const [first, second] = sets(rotation, sequence);
  // (which of the two sets it is, is as it was at the start)
  const [atStart, other] = sets(rotationOf(sequence, start), sequence);
  return far(other) < far(atStart) - 1e-9 ? second : first;
}
