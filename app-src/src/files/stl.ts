// Binary STL: 80 bytes of anything, the number of triangles, and 50 bytes for each. The apps keep such a copy of every mesh.

/** The corners of triangles, and for each corner the normal of its triangle: x, y, z after one another */
export interface Triangles { positions: Float32Array<ArrayBuffer>; normals: Float32Array<ArrayBuffer> }

/** The number of triangles, or null if this is not a binary STL file */
export function triangleCount(bytes: Uint8Array): number | null {
  if (bytes.length < 84) return null;
  const count = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
  return bytes.length === 84 + 50 * count ? count : null;
}

/** The triangles of a binary STL file, or null if it cannot be drawn */
export function readSTL(bytes: Uint8Array): Triangles | null {
  const count = triangleCount(bytes);
  if (!count) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const positions = new Float32Array(9 * count);
  const normals = new Float32Array(9 * count);
  for (let t = 0; t < count; t++) {
    const p = 9 * t;
    for (let k = 0; k < 9; k++) {
      const value = view.getFloat32(84 + 50 * t + 12 + 4 * k, true);
      if (!Number.isFinite(value)) return null;
      positions[p + k] = value;
    }
    // From the corners: the normals in the file are often left at zero
    const at = (k: number) => positions[p + k]!;
    const [ux, uy, uz] = [at(3) - at(0), at(4) - at(1), at(5) - at(2)];
    const [vx, vy, vz] = [at(6) - at(0), at(7) - at(1), at(8) - at(2)];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(x, y, z) || 1;
    for (let k = 0; k < 9; k += 3) {
      normals[p + k] = x / length;
      normals[p + k + 1] = y / length;
      normals[p + k + 2] = z / length;
    }
  }
  return { positions, normals };
}
