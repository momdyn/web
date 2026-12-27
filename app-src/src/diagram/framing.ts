// Where the camera goes to see everything, as near as it can.
import { type Box3, Vector3 } from 'three';

const MARGIN = 1.08;

export const cornersOf = ({ min, max }: Box3): Vector3[] =>
  [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));

/**
 * The place of a camera, and the point that it looks at, for the points to fill the view. [toward]: from the model to the camera, a unit vector.
 * [halfAngle]: half of the vertical field of view, in radians. Up is y.
 */
export function framing(points: Vector3[], toward: Vector3, halfAngle: number, aspect: number): { target: Vector3; distance: number } {
  const right = new Vector3(0, 1, 0).cross(toward).normalize();
  const up = toward.clone().cross(right);
  const slopeY = Math.tan(halfAngle) / MARGIN;
  const slopeX = slopeY * aspect;
  // A point is in the view if |across| <= slope * (distance - depth), so each side of the view is a plane. The planes that
  // just hold all points give the middle and the distance: for one direction exactly, and the larger distance holds both.
  const fit = (axis: Vector3, slope: number) => {
    let high = -Infinity;
    let low = -Infinity;
    for (const point of points) {
      const across = point.dot(axis);
      const depth = point.dot(toward) * slope;
      high = Math.max(high, depth + across);
      low = Math.max(low, depth - across);
    }
    return { middle: (high - low) / 2, reach: (high + low) / 2 / slope }; // `reach` is the place of the camera along [toward]
  };
  const x = fit(right, slopeX);
  const y = fit(up, slopeY);
  const camera = Math.max(x.reach, y.reach);
  // It turns around a point in the middle of the depth of the model
  let [near, far] = [-Infinity, Infinity];
  for (const point of points) [near, far] = [Math.max(near, point.dot(toward)), Math.min(far, point.dot(toward))];
  const middle = (near + far) / 2;
  const target = right.multiplyScalar(x.middle).addScaledVector(up, y.middle).addScaledVector(toward, middle);
  return { target, distance: camera - middle };
}
