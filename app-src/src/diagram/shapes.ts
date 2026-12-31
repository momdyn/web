// What each object of a diagram looks like, and how it is placed. The sizes and colors are those of the phone apps.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, Curve, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial,
  NearestFilter, OctahedronGeometry, Quaternion, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import { plainName } from '../files/modelFile';
import type { Triangles } from '../files/stl';
import type { Kinematics, ObjectItem, Placement } from './kinematics';

const COLORS = new Map(Object.entries({
  'Red': '#f44336', 'Pink': '#e91e63', 'Purple': '#9c27b0', 'Deep Purple': '#673ab7', 'Indigo': '#3f51b5', 'Blue': '#2196f3',
  'Light Blue': '#03a9f4', 'Cyan': '#00bcd4', 'Teal': '#009688', 'Mint': '#00c7be', 'Green': '#4caf50', 'Light Green': '#8bc34a',
  'Lime': '#cddc39', 'Yellow': '#ffeb3b', 'Amber': '#ffc107', 'Orange': '#ff9800', 'Deep Orange': '#ff5722', 'Brown': '#795548',
  'Gray': '#9e9e9e', 'Blue Gray': '#607d8b', 'White': '#ffffff', 'Black': '#000000',
}));
export const colorOf = (name: string | null | undefined) => COLORS.get(name ?? '') ?? COLORS.get('Green')!;
const material = (color: string) => new MeshStandardMaterial({ color, roughness: 0.4, metalness: 0 });
/** A size that can be drawn: a model may have one that is zero, negative, or not a number */
const size = (value: number | null | undefined) => (typeof value === 'number' && value > 1e-6 && value < Infinity ? value : 1e-6);

const X = new Vector3(1, 0, 0);
const ALONG_X = new Matrix4().makeRotationZ(-Math.PI / 2); // three.js makes cylinders and cones along y

function alongX(geometry: BufferGeometry, x = 0): BufferGeometry {
  return geometry.applyMatrix4(ALONG_X).translate(x, 0, 0);
}
const rod = (from: number, to: number, radius: number) => alongX(new CylinderGeometry(radius, radius, to - from, 24), (from + to) / 2);

function arrow(length: number, color: string): Group {
  const paint = material(color);
  return new Group().add(
    new Mesh(rod(0, 0.8 * length, 0.03 * length), paint),
    new Mesh(alongX(new ConeGeometry(0.075 * length, 0.2 * length, 24), 0.9 * length), paint),
  );
}

class Coil extends Curve<Vector3> {
  constructor(private readonly radius: number, private readonly turns: number) { super(); }
  override getPoint(t: number, target = new Vector3()): Vector3 {
    // The ends run into the axis, where the spring is held
    const angle = 2 * Math.PI * this.turns * t;
    const radius = this.radius * Math.min(1, 12 * t, 12 * (1 - t));
    return target.set(t, radius * Math.cos(angle), radius * Math.sin(angle));
  }
}

/** The pattern of a center of mass: quarters of the color and of black */
function quarters(color: string): MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 2;
  const context = canvas.getContext('2d')!;
  for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) {
    context.fillStyle = (x + y) % 2 ? '#111111' : color;
    context.fillRect(x, y, 1, 1);
  }
  const map = new CanvasTexture(canvas);
  map.magFilter = NearestFilter;
  map.colorSpace = SRGBColorSpace;
  return new MeshStandardMaterial({ map, roughness: 0.4 });
}

/** The shape of an object, in its own axes. Vectors and springs are one long, along x, and are stretched as they are placed. */
export function shape(item: ObjectItem, scale: number, meshes?: Map<string, Triangles>): Group {
  const group = new Group();
  const color = colorOf(item.color);
  const add = (geometry: BufferGeometry, paint = material(color)) => group.add(new Mesh(geometry, paint));
  switch (item.kind) {
    case 'frame': {
      const length = scale * (item.point == null ? 0.4 : 0.3);
      const y = arrow(length, COLORS.get('Green')!);
      const z = arrow(length, COLORS.get('Blue')!);
      y.rotation.z = Math.PI / 2;
      z.rotation.y = -Math.PI / 2;
      group.add(arrow(length, COLORS.get('Red')!), y, z);
      break;
    }
    case 'point': add(new SphereGeometry(scale * (item.point == null ? 0.04 : 0.035), 24, 16), material(COLORS.get('Cyan')!)); break;
    case 'particle': add(new SphereGeometry(scale * 0.075, 32, 24), quarters(color)); break;
    case 'vector': add(rod(0, 1, 0.0075 * scale), material(COLORS.get('Gray')!)); break;
    case 'box': add(new BoxGeometry(size(item.length), size(item.width), size(item.height))); break;
    case 'cylinder': add(rod(-size(item.length) / 2, size(item.length) / 2, size(item.radius))); break;
    // Placed at its center of mass, a quarter of its height above the base
    case 'cone': add(alongX(new ConeGeometry(size(item.radius), size(item.length), 32), size(item.length) / 4)); break;
    case 'general': {
      const [a = 1, b = 1, c = 1] = item.moments ?? [];
      const side = (s: number) => (s > 0 ? Math.sqrt(s) : 0.001);
      const sides = new Vector3(side(b + c - a), side(a + c - b), side(a + b - c)).normalize().multiplyScalar(scale);
      const [first = [1, 0, 0], second = [0, 1, 0]] = item.axes ?? [];
      const u = new Vector3().fromArray(first);
      const v = new Vector3().fromArray(second);
      const diamond = add(new OctahedronGeometry(0.5).scale(sides.x, sides.y, sides.z)).children[0]!;
      diamond.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(u, v, new Vector3().crossVectors(u, v)));
      break;
    }
    case 'mesh': {
      const unit = typeof item.scale === 'number' && item.scale > 0 && item.scale < Infinity ? item.scale : 1;
      const triangles = meshes?.get(plainName(item) ?? '');
      if (triangles) {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(triangles.positions, 3));
        geometry.setAttribute('normal', new BufferAttribute(triangles.normals, 3));
        const paint = material(color);
        paint.side = DoubleSide; // (some files have triangles that face inward)
        add(geometry, paint).children[0]!.scale.setScalar(unit);
        break;
      }
      // The shape is not known: the box around it
      const low = item.bounds ? new Vector3().copy(item.bounds.min as Vector3).multiplyScalar(unit) : new Vector3().setScalar(-0.05 * scale);
      const high = item.bounds ? new Vector3().copy(item.bounds.max as Vector3).multiplyScalar(unit) : new Vector3().setScalar(0.05 * scale);
      const sides = high.clone().sub(low);
      const middle = high.add(low).multiplyScalar(0.5);
      add(new BoxGeometry(size(sides.x), size(sides.y), size(sides.z)).translate(middle.x, middle.y, middle.z));
      break;
    }
    case 'spring': {
      const radius = 0.04 * scale;
      const paint = material(COLORS.get('Orange')!);
      if (item.spring) add(new TubeGeometry(new Coil(radius, 8), 256, 0.12 * radius, 8), paint);
      if (item.damper) add(rod(0, 1, 0.25 * radius), paint).add(new Mesh(rod(0.5, 1, 0.5 * radius), paint));
      break;
    }
  }
  return group;
}

/** Puts an object where it is. One that would not be at a finite place stays where it was. */
export function put(object: Group, item: ObjectItem, kinematics: Kinematics, placement: Placement): void {
  let position = placement.position(item.point);
  let rotation = item.frame ? placement.rotation(item.frame) : new Quaternion();
  let length = 1;
  let along: Vector3 | null = null;
  if (item.kind === 'spring') {
    position = placement.position(item.from);
    along = placement.position(item.to).clone().sub(position);
  } else if (item.kind === 'vector') {
    const vector = kinematics.vectors.get(item.vector ?? '');
    position = placement.position(vector?.point);
    along = placement.vector(vector?.terms ?? []);
  }
  if (along) {
    length = Math.max(along.length(), 1e-6);
    rotation = new Quaternion().setFromUnitVectors(X, along.divideScalar(length));
  }
  if (![length, ...position, ...rotation].every(Number.isFinite)) return;
  object.position.copy(position);
  object.quaternion.copy(rotation);
  object.scale.x = length;
}

const WORDS: Record<ObjectItem['kind'], [string, string]> = {
  frame: ['reference frame', 'reference frames'], point: ['point', 'points'], vector: ['vector', 'vectors'],
  particle: ['particle', 'particles'], general: ['general rigid body', 'general rigid bodies'], box: ['box', 'boxes'],
  cylinder: ['cylinder', 'cylinders'], cone: ['cone', 'cones'], mesh: ['mesh body', 'mesh bodies'],
  spring: ['spring or damper', 'springs and dampers'],
};

/** The bodies that are drawn as a box because their shape is not there */
export function withoutShape(items: ObjectItem[], meshes?: Map<string, Triangles>): string[] {
  return items.filter((item) => item.kind === 'mesh' && !meshes?.has(plainName(item) ?? '')).map((item) => item.key.replace(/^Rigid Body Mesh\./, ''));
}

/** What the diagram shows, for a screen reader */
export function inWords(items: ObjectItem[]): string {
  const parts = Object.entries(WORDS).flatMap(([kind, [one, many]]) => {
    const count = items.filter((item) => item.kind === kind).length;
    return count ? [`${count} ${count === 1 ? one : many}`] : [];
  });
  return `3D diagram of the model, showing ${parts.join(', ') || 'nothing'}.`;
}
