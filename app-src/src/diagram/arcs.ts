// The arc of an angle: a line that turns about the axis from where the angle is measured, with a head at its end and a line from the center to
// each end. It is drawn in the color of the text, over everything.
import { ConeGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, TorusGeometry, Vector3 } from 'three';
import { anglesOf, axisOf } from './euler';
import { type Arc, turnsOf } from './labels';
import type { Placement, SceneDescription } from './kinematics';

export interface Pose { center: Vector3; start: Vector3; axis: Vector3; sweep: number }

/** Where an arc is, for the coordinates [q] and what is placed by them */
export function poseOf(arc: Arc, scene: SceneDescription, placement: Placement, q: ArrayLike<number>): Pose | null {
  const frame = scene.frames.find((each) => each.key === arc.frame);
  if (!frame) return null;
  const value = (amount: unknown) => (typeof amount === 'number' ? amount
    : (amount as { c: number; q: [number, number][] }).q.reduce((sum, [i, factor]) => sum + factor * (q[i] ?? 0), (amount as { c: number }).c));
  const world = placement.rotation(frame.key);
  const parent = placement.rotation(frame.parent);
  let turns: { axis: Vector3; angle: number; constant: number }[];
  if (arc.sequence) {
    const angles = anglesOf(parent.clone().invert().multiply(world), arc.sequence, arc.start!);
    turns = [...arc.sequence].map((letter, i) => ({ axis: axisOf(letter), angle: angles[i]!, constant: 0 }));
  } else {
    turns = turnsOf(frame).map(({ axis, angle }) => ({
      axis: axis === 'axis' ? placement.vector(frame.axis ?? []).applyQuaternion(parent.clone().invert()).normalize() : axisOf(axis),
      angle: value(angle), constant: typeof angle === 'number' ? angle : angle.c,
    }));
  }
  const turn = turns[arc.turn];
  if (!turn || !(turn.axis.lengthSq() > 0.5)) return null;
  // The frame as it was before this turn: its parent, and the turns before. What of the angle does not change turns the start.
  const rotation = parent.clone();
  for (const before of turns.slice(0, arc.turn)) rotation.multiply(new Quaternion().setFromAxisAngle(before.axis, before.angle));
  rotation.multiply(new Quaternion().setFromAxisAngle(turn.axis, turn.constant));
  const turned = turn.angle - turn.constant;
  if (!Number.isFinite(turned)) return null;
  // Measured from x about z, from y about x, and from z about y, or what is nearest to that at a right angle to another axis
  const sizes = turn.axis.toArray().map(Math.abs);
  const main = sizes[2]! >= Math.max(sizes[0]!, sizes[1]!) ? 2 : sizes[0]! >= sizes[1]! ? 0 : 1;
  const next = new Vector3().setComponent((main + 1) % 3, 1);
  const start = next.addScaledVector(turn.axis, -next.dot(turn.axis)).normalize().applyQuaternion(rotation);
  return {
    center: placement.position(scene.objects[arc.object]!.point), start,
    axis: turn.axis.clone().multiplyScalar(turned < 0 ? -1 : 1).applyQuaternion(rotation),
    sweep: Math.abs(turned) % (2 * Math.PI), // (a full turn is back at nothing)
  };
}

/** Half way along an arc with a radius */
export const middleOf = ({ center, start, axis, sweep }: Pose, radius: number): Vector3 =>
  start.clone().applyAxisAngle(axis, sweep / 2).multiplyScalar(radius).add(center);

const STEP = (2 * Math.PI) / 72;
const HEAD = 0.24; // the angle that the head takes, for a radius of one

/** The drawing of one arc, with a radius of one */
export class ArcShape {
  readonly object = new Group();
  private readonly paint = new MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false });
  private readonly ring = new Mesh<TorusGeometry>(undefined, this.paint);
  private readonly head = new Mesh(new ConeGeometry(0.075, HEAD, 16), this.paint);
  private readonly end: Mesh;
  private steps = -1;

  constructor() {
    const spoke = new CylinderGeometry(0.012, 0.012, 1.15, 6).rotateZ(-Math.PI / 2).translate(0.575, 0, 0);
    this.end = new Mesh(spoke, this.paint);
    this.object.add(this.ring, this.head, new Mesh(spoke, this.paint), this.end);
    this.object.traverse((each) => { each.renderOrder = 2; });
  }

  set color(color: string) { this.paint.color.set(color); }

  show({ center, start, axis, sweep }: Pose, radius: number): void {
    this.object.position.copy(center);
    this.object.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(start, new Vector3().crossVectors(axis, start), axis));
    this.object.scale.setScalar(radius);
    const hasHead = sweep > 1.5 * HEAD; // (an arc too short for one is a line only)
    const steps = Math.round((hasHead ? sweep - 0.8 * HEAD : sweep) / STEP);
    if (steps !== this.steps) {
      this.steps = steps;
      this.ring.geometry.dispose();
      this.ring.geometry = new TorusGeometry(1, 0.02, 6, Math.max(steps, 1), Math.max(steps, 1) * STEP);
      this.ring.visible = steps > 0;
    }
    // The head points along the arc, where it ends
    const at = sweep - HEAD / 2;
    this.head.position.set(Math.cos(at), Math.sin(at), 0);
    this.head.rotation.set(0, 0, at);
    this.head.visible = hasHead;
    this.end.rotation.set(0, 0, sweep);
  }

  dispose(): void {
    this.object.traverse((each) => { if (each instanceof Mesh) each.geometry.dispose(); });
    this.paint.dispose();
  }
}
