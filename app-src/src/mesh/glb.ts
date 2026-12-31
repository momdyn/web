// A GLB file as a scene, for what is measured of it and for how it looks. Nothing in it is run, and nothing that it refers to is fetched.
import type { Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FileError } from '../files/zip';

/** How a shape can be packed, which this page does not unpack */
const COMPRESSIONS = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];
const elsewhere = (uri: unknown) => typeof uri === 'string' && !uri.startsWith('data:');

/** The file without what is not used of it, with the matrices that its nodes are given by */
function prepared(bytes: Uint8Array<ArrayBuffer>, hasMaterials: boolean): { glb: ArrayBuffer; matrices: (number[] | undefined)[]; materials: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = bytes.length >= 20 ? view.getUint32(12, true) : -1;
  if (length < 0 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a || 20 + length > bytes.length) throw new Error('not a GLB file');
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as Record<string, any>;
  if ((json.extensionsRequired ?? []).some((name: string) => COMPRESSIONS.includes(name))) throw new FileError('The shape is compressed. Export it again without compression.');
  if ((json.buffers ?? []).some((buffer: { uri?: unknown }) => elsewhere(buffer.uri))) throw new FileError('A part of the model is in another file. Export it as one GLB file.');
  const materials: number = json.materials?.length ?? 0;
  // (a picture that is in another file is left out, with the textures that use it)
  if (!hasMaterials || (json.images ?? []).some((image: { uri?: unknown }) => elsewhere(image.uri))) {
    delete json.images;
    delete json.textures;
    delete json.samplers;
    for (const material of json.materials ?? []) {
      for (const holder of [material, material.pbrMetallicRoughness ?? {}, ...Object.values<any>(material.extensions ?? {})]) {
        for (const key of Object.keys(holder)) if (key.endsWith('Texture')) delete holder[key];
      }
    }
  }
  if (!hasMaterials) {
    delete json.materials;
    for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives ?? []) delete primitive.material;
  }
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
  return { glb: result.buffer, matrices: (json.nodes ?? []).map((node: { matrix?: number[] }) => node.matrix), materials };
}

/**
 * The scene of a GLB file, and how many materials it has. A node that is given by a matrix is placed by that matrix as it is, as the phone apps
 * do: the loader takes it apart into a turn and a stretch, which loses a shear.
 */
export async function sceneOf(bytes: Uint8Array<ArrayBuffer>, hasMaterials = false): Promise<{ scene: Object3D; materials: number }> {
  const { glb, matrices, materials } = prepared(bytes, hasMaterials);
  const { scene, parser } = await new GLTFLoader().parseAsync(glb, '');
  scene.traverse((object) => {
    const matrix = matrices[parser.associations.get(object)?.nodes ?? -1];
    if (!matrix) return;
    object.matrix.fromArray(matrix);
    object.matrixAutoUpdate = false;
  });
  scene.updateMatrixWorld(true);
  return { scene, materials };
}
