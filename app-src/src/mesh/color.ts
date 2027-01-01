// The color of a mesh body whose file has materials of its own. The web's rule, in one place until the shared library has one:
// `None` keeps the file's colors, and so does a definition that says no color, or Green; another color takes their place.

export const NONE = 'None';

/** Whether a mesh file has materials of its own, which goes by the extension of its name, the same on every platform */
export const hasOwnMaterials = (asset: string | undefined): boolean => /\.(glb|gltf|usdz|usd|usda|usdc|dae|rka)$/i.test(asset ?? '');

/** What a new body of a file with materials starts with */
export const newColor = (hasMaterials: boolean): { color?: string } => (hasMaterials ? { color: NONE } : {});

/** Versions of the apps wrote this for every new body, so for a file with materials it was not chosen */
export const UNCHOSEN = 'Green';
const isNone = (color: string | undefined, hasMaterials: boolean) => color === NONE || (hasMaterials && (color === undefined || color === UNCHOSEN));

/** The color that takes the place of the file's own, or null to keep those */
export const chosenColor = (color: string | undefined, hasMaterials: boolean): string | null => (!color || isNone(color, hasMaterials) ? null : color);

/** What the form of a body shows where the library would say something else: null to leave that */
export const shownColor = (color: string | undefined, hasMaterials: boolean): string | null => (hasMaterials && isNone(color, true) ? NONE : null);
