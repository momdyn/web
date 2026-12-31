// A 3D file that is made the shape of a body, as in the phone apps: an STL, OBJ or GLB file is read and measured, and kept with a plain copy
// of its triangles. Nothing in such a file is run, and nothing that it refers to is fetched.
import { Mesh } from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { sha256 } from '../files/modelFile';
import { readSTL, type Triangles, triangleCount } from '../files/stl';
import { FileError } from '../files/zip';
import { sceneOf } from './glb';
import { measure, type Properties } from './measure';

const MOST_BYTES = 30 * 1024 * 1024;
const MOST_TRIANGLES = 500_000;

export interface Imported {
  filename: string;
  asset: string; // the names that the file and its plain copy are stored by
  plain: string;
  files: [name: string, content: Uint8Array<ArrayBuffer>][];
  triangles: Triangles;
  properties: Properties;
  unit: number; // what the file is most likely in
  hasMaterials: boolean; // colors and finishes of its own, which it is drawn with
}

/** The corners of all the triangles of a file, where its own transforms put them */
async function cornersOf(extension: string, bytes: Uint8Array<ArrayBuffer>): Promise<Float32Array> {
  const buffer = bytes.slice().buffer;
  if (extension === 'stl') return new Float32Array(new STLLoader().parse(buffer).getAttribute('position').array);
  const root = extension === 'obj' ? new OBJLoader().parse(new TextDecoder().decode(bytes))
    : (await sceneOf(bytes)).scene;
  root.updateMatrixWorld(true);
  const parts: Float32Array[] = [];
  let total = 0;
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = (object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone()).applyMatrix4(object.matrixWorld);
    const position = geometry.getAttribute('position');
    const corners = new Float32Array(3 * position.count);
    for (let i = 0; i < position.count; i++) corners.set([position.getX(i), position.getY(i), position.getZ(i)], 3 * i);
    // A mirrored part has its triangles facing inward: two corners of each change places
    if (object.matrixWorld.determinant() < 0) {
      for (let t = 0; t < corners.length; t += 9) {
        const second = corners.slice(t + 3, t + 6);
        corners.copyWithin(t + 3, t + 6, t + 9);
        corners.set(second, t + 6);
      }
    }
    total += corners.length;
    if (total > 9 * MOST_TRIANGLES) throw new FileError(TOO_MANY);
    parts.push(corners);
  });
  const all = new Float32Array(total);
  parts.reduce((at, part) => { all.set(part, at); return at + part.length; }, 0);
  return all;
}
const TOO_MANY = `The shape has more than ${MOST_TRIANGLES.toLocaleString('en')} triangles. Export it with less detail.`;

/** The triangles as a binary STL file, which every app can draw */
export function writeSTL(corners: Float32Array): Uint8Array<ArrayBuffer> {
  const count = corners.length / 9;
  const bytes = new Uint8Array(84 + 50 * count);
  bytes.set(new TextEncoder().encode('MOMDYN plain copy of a mesh')); // (it must not start as a text file does)
  const view = new DataView(bytes.buffer);
  view.setUint32(80, count, true);
  for (let t = 0; t < count; t++) for (let k = 0; k < 9; k++) view.setFloat32(84 + 50 * t + 12 + 4 * k, corners[9 * t + k]!, true);
  return bytes;
}

/** Reads and measures a file. What cannot be a body is refused with a reason. */
export async function importMesh(filename: string, bytes: Uint8Array<ArrayBuffer>): Promise<Imported> {
  const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  if (!['stl', 'obj', 'glb'].includes(extension)) throw new FileError('Choose an STL, OBJ, or GLB file.');
  if (bytes.length > MOST_BYTES) throw new FileError(`The file is larger than ${MOST_BYTES >> 20} MB. Simplify the shape, or use smaller textures.`);
  let corners: Float32Array;
  let hasMaterials = false;
  try {
    if (extension === 'glb') hasMaterials = (await sceneOf(bytes, true)).materials > 0;
    corners = await cornersOf(extension, bytes);
  } catch (error) {
    console.warn(error);
    throw error instanceof FileError ? error : new FileError(`${filename} could not be read.`);
  }
  if (corners.length > 9 * MOST_TRIANGLES) throw new FileError(TOO_MANY);
  const properties = measure(corners);
  if (!properties) throw new FileError(`${filename} has no surface to make a body of.`);
  const asset = `${await sha256(bytes)}.${extension}`;
  // A binary STL file is its own plain copy
  const isPlain = extension === 'stl' && triangleCount(bytes) !== null;
  const copy = isPlain ? bytes : writeSTL(corners);
  const plain = isPlain ? asset : `${await sha256(copy)}.stl`;
  const triangles = readSTL(copy);
  if (!triangles) throw new FileError(`${filename} has no surface to make a body of.`);
  return { filename, asset, plain, files: isPlain ? [[asset, bytes]] : [[asset, bytes], [plain, copy]], triangles, properties, unit: extension === 'glb' ? 1 : 0.001, hasMaterials };
}
