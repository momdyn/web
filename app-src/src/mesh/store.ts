// The files of the meshes that were imported while the page is open, by the names that they are stored by. A model that is downloaded takes
// those that it uses.
import type { Triangles } from '../files/stl';
import type { Imported } from './import';

export const importedFiles = new Map<string, Uint8Array<ArrayBuffer>>();
export const importedShapes = new Map<string, Triangles>(); // by the name of the plain copy

export function keepMesh({ files, plain, triangles }: Imported): void {
  for (const [name, content] of files) importedFiles.set(name, content);
  importedShapes.set(plain, triangles);
}
