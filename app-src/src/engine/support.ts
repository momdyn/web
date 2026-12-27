// Whether this browser can run the MOMDYN library and Python. Asked before anything large is downloaded.

/** What each of the two .wasm files needs beyond what every browser has, as the smallest module that uses it */
const NEEDED = [
  // garbage collection: a struct type (the MOMDYN library)
  [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 95, 1, 120, 0],
  // exceptions, in their first form: a function with try and catch_all (both)
  [0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 8, 1, 6, 0, 6, 64, 25, 11, 11],
];

/** The oldest versions that have both. README.md says where this is from. */
export const OLDEST = 'Safari 18.2 (iOS 18.2), Chrome 119 or Firefox 120';

export function canCalculate(): boolean {
  try {
    return NEEDED.every((bytes) => WebAssembly.validate(new Uint8Array(bytes)));
  } catch {
    return false;
  }
}
