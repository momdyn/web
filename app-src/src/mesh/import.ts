// A 3D file that is made the shape of a body, as in the phone apps: an STL, OBJ or GLB file is read and measured, and kept with a plain copy
// of its triangles. Nothing in such a file is run, and nothing that it refers to is fetched.
import { Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { sha256 } from '../files/modelFile';
import { readSTL, type Triangles, triangleCount } from '../files/stl';
import { FileError } from '../files/zip';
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
}

/** How a shape can be packed, which this page does not unpack */
const COMPRESSIONS = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];

/** A GLB file without its pictures and materials, of which only the shape is used, with the matrices that its nodes are given by */
function shapeOnly(bytes: Uint8Array<ArrayBuffer>): { glb: ArrayBuffer; matrices: (number[] | undefined)[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = bytes.length >= 20 ? view.getUint32(12, true) : -1;
  if (length < 0 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a || 20 + length > bytes.length) throw new Error('not a GLB file');
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as Record<string, any>;
  if ((json.extensionsRequired ?? []).some((name: string) => COMPRESSIONS.includes(name))) throw new FileError('The shape is compressed. Export it again without compression.');
  if ((json.buffers ?? []).some((buffer: { uri?: unknown }) => typeof buffer.uri === 'string' && !buffer.uri.startsWith('data:'))) {
    throw new FileError('A part of the model is in another file. Export it as one GLB file.');
  }
  delete json.images;
  delete json.textures;
  delete json.samplers;
  delete json.materials;
  for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives ?? []) delete primitive.material;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = (text.length + 3) & ~3;
  const rest = bytes.subarray(20 + length);
  const result = new Uint8Array(20 + padded + rest.length).fill(0x20, 20, 20 + padded);
  result.set(bytes.subarray(0, 20));
  result.set(text, 20);
  result.set(rest, 20 + padded);
  const header = new DataView(result.buffer);
  header.setUint32(8, result.length, true);
  header.setUint32(12, padded, true);
  return { glb: result.buffer, matrices: (json.nodes ?? []).map((node: { matrix?: number[] }) => node.matrix) };
}

/**
 * The scene of a GLB file. A node that is given by a matrix is placed by that matrix as it is, as the phone apps do: the loader takes it apart
 * into a turn and a stretch, which loses a shear.
 */
async function sceneOf(bytes: Uint8Array<ArrayBuffer>): Promise<Object3D> {
  const { glb, matrices } = shapeOnly(bytes);
  const { scene, parser } = await new GLTFLoader().parseAsync(glb, '');
  scene.traverse((object) => {
    const matrix = matrices[parser.associations.get(object)?.nodes ?? -1];
    if (!matrix) return;
    object.matrix.fromArray(matrix);
    object.matrixAutoUpdate = false;
  });
  return scene;
}

/** The corners of all the triangles of a file, where its own transforms put them */
async function cornersOf(extension: string, bytes: Uint8Array<ArrayBuffer>): Promise<Float32Array> {
  const buffer = bytes.slice().buffer;
  if (extension === 'stl') return new Float32Array(new STLLoader().parse(buffer).getAttribute('position').array);
  const root = extension === 'obj' ? new OBJLoader().parse(new TextDecoder().decode(bytes))
    : await sceneOf(bytes);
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
  try {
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
  return { filename, asset, plain, files: isPlain ? [[asset, bytes]] : [[asset, bytes], [plain, copy]], triangles, properties, unit: extension === 'glb' ? 1 : 0.001 };
}
