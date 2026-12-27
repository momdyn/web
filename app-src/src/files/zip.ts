// Reads a zip archive that may come from a stranger: only what is asked for is unpacked, up to a limit, and checked.

/** Why a file cannot be opened, in words for the user */
export class FileError extends Error {}

interface Entry { path: string; method: number; crc: number; packed: number; size: number; offset: number }

const NOT_WHOLE = 'The file is incomplete or damaged.';
const TOO_LARGE = 'The file holds more data than MOMDYN will open.';
const MAX_ENTRIES = 10_000;
const END_LENGTH = 22;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Whether a file begins as a zip archive does */
export const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** A name that could be outside the folder that it is unpacked to, or that is none. (Nothing is written here, but the apps refuse it too.) */
function isUnsafe(path: string): boolean {
  return /[\\\0]/.test(path) || path.replace(/\/$/, '').split('/').some((part) => part === '' || part === '.' || part === '..');
}

export class Zip {
  private readonly view: DataView;
  private readonly entries = new Map<string, Entry>();

  /** [allowance]: the bytes that may be unpacked in all */
  constructor(private readonly bytes: Uint8Array<ArrayBuffer>, private allowance: number) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    try {
      this.readDirectory();
    } catch (error) {
      throw error instanceof RangeError ? new FileError(NOT_WHOLE) : error; // (a place outside the file)
    }
  }

  private readDirectory(): void {
    const { view, bytes } = this;
    // The end record is last, before a comment of up to 65535 bytes
    let end = bytes.length - END_LENGTH;
    const first = Math.max(0, end - 0xffff);
    while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < first) throw new FileError(NOT_WHOLE);
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    if (count === 0xffff || at === 0xffffffff) throw new FileError('The archive uses a feature that MOMDYN does not read (zip64).');
    if (count > MAX_ENTRIES) throw new FileError('The archive has too many files.');
    const text = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw new FileError(NOT_WHOLE);
      const nameLength = view.getUint16(at + 28, true);
      const path = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));
      if (isUnsafe(path)) throw new FileError(`The archive has a file with an unsafe name (${path}).`);
      if (this.entries.has(path)) throw new FileError(`The archive has two files named ${path}.`);
      if (view.getUint16(at + 8, true) & 1) throw new FileError('The archive uses a feature that MOMDYN does not read (encryption).');
      this.entries.set(path, {
        path, method: view.getUint16(at + 10, true), crc: view.getUint32(at + 16, true),
        packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true),
      });
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
  }

  /** The size that the archive gives for a file, or undefined if it has no such file */
  sizeOf(path: string): number | undefined { return this.entries.get(path)?.size; }

  /** The content of a file, or null if it is not there */
  async read(path: string, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
    const entry = this.entries.get(path);
    if (!entry) return null;
    const most = Math.min(limit, this.allowance);
    if (entry.size > most) throw new FileError(TOO_LARGE);
    const { view, bytes } = this;
    if (entry.offset + 30 > bytes.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw new FileError(NOT_WHOLE);
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    if (start + entry.packed > bytes.length) throw new FileError(NOT_WHOLE);
    const packed = bytes.subarray(start, start + entry.packed);
    let content: Uint8Array<ArrayBuffer>;
    if (entry.method === 0) content = packed.slice();
    else if (entry.method === 8) content = await inflate(packed, entry.size);
    else throw new FileError(`The archive uses a feature that MOMDYN does not read (compression method ${entry.method}).`);
    if (content.length !== entry.size || crc32(content) !== entry.crc) throw new FileError(`The file ${path} in the archive is damaged.`);
    this.allowance -= content.length;
    return content;
  }
}

/** Unpacks into the size that the archive gives, and stops when there is more */
async function inflate(packed: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array<ArrayBuffer>> {
  const content = new Uint8Array(size);
  let length = 0;
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > size) throw new FileError(NOT_WHOLE);
      content.set(value, length);
      length += value.length;
    }
  } catch {
    void reader.cancel().catch(() => {});
    throw new FileError(NOT_WHOLE);
  }
  return content.subarray(0, length);
}
