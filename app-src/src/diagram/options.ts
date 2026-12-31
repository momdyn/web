// What the diagram shows: the choices of the view menu, as the phone apps have them, kept in the browser.
import type { ObjectItem } from './kinematics';

/** In the groups and the order of the menu: what is drawn, and what is named */
export const CHOICES = {
  Show: [['points', 'Points'], ['vectors', 'Vectors'], ['frames', 'Frames']],
  Labels: [['coordinates', 'Coordinates'], ['names', 'Names'], ['masses', 'Masses'], ['springs', 'Springs and dampers']],
} as const;
export type Choice = (typeof CHOICES)[keyof typeof CHOICES][number][0];
export type ViewOptions = Record<Choice, boolean> & { drawing: boolean }; // lit bodies, or lines on paper

const DEFAULTS: ViewOptions = { points: true, vectors: true, frames: true, coordinates: true, names: false, masses: false, springs: false, drawing: false };
const KEY = 'momdyn.view';

export function loadOptions(): ViewOptions {
  let kept: Partial<Record<keyof ViewOptions, unknown>> = {};
  try { kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* (storage can be switched off) */ }
  return Object.fromEntries((Object.keys(DEFAULTS) as (keyof ViewOptions)[]).map((key) => [key, typeof kept[key] === 'boolean' ? kept[key] : DEFAULTS[key]])) as ViewOptions;
}
export function saveOptions(options: ViewOptions): void {
  try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* it then lasts until the page is closed */ }
}

/** Whether a kind of object is drawn. Bodies, and springs and dampers, always are. */
export const isDrawn = ({ kind }: ObjectItem, options: ViewOptions): boolean =>
  kind === 'point' ? options.points : kind === 'vector' ? options.vectors : kind === 'frame' ? options.frames : true;

/** What an object is of: `Point.cart` is the point `cart`, and `Rigid Body Box.Car` the box `Car` */
export const nameOfKey = (key: string): string => key.slice(key.indexOf('.') + 1);
