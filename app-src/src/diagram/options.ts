// What the diagram shows: the choices of the view menu, as the phone apps have them, kept in the browser.
import type { ObjectItem, SceneDescription } from './kinematics';

/** In the groups and the order of the menu: what is drawn, and what is named */
export const CHOICES = {
  Show: [['points', 'Points'], ['vectors', 'Vectors'], ['frames', 'Frames']],
  Labels: [['coordinates', 'Coordinates'], ['names', 'Names'], ['masses', 'Masses'], ['springs', 'Springs and dampers']],
} as const;
export type Choice = (typeof CHOICES)[keyof typeof CHOICES][number][0];
export type ViewOptions = Record<Choice, boolean>;

const DEFAULTS: ViewOptions = { points: true, vectors: true, frames: true, coordinates: true, names: false, masses: false, springs: false };
const KEY = 'momdyn.view';

export function loadOptions(): ViewOptions {
  let kept: Partial<Record<Choice, unknown>> = {};
  try { kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* (storage can be switched off) */ }
  return Object.fromEntries((Object.keys(DEFAULTS) as Choice[]).map((key) => [key, typeof kept[key] === 'boolean' ? kept[key] : DEFAULTS[key]])) as ViewOptions;
}
export function saveOptions(options: ViewOptions): void {
  try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* it then lasts until the page is closed */ }
}

/** Whether a kind of object is drawn. Bodies, and springs and dampers, always are. */
export const isDrawn = ({ kind }: ObjectItem, options: ViewOptions): boolean =>
  kind === 'point' ? options.points : kind === 'vector' ? options.vectors : kind === 'frame' ? options.frames : true;

/** What an object is of: `Point.cart` is the point `cart`, and `Rigid Body Box.Car` the box `Car` */
export const nameOfKey = (key: string): string => key.slice(key.indexOf('.') + 1);

/** A label and what it is at: an object, or for a coordinate the point or frame that it moves */
export interface Label { text: string; kind: 'names' | 'coordinates' | 'masses' | 'springs'; object?: number; point?: [string, string] }

const uses = (value: unknown, index: number): boolean => typeof value === 'object' && value !== null
  && (Array.isArray(value) ? value.some((each) => uses(each, index)) : 'q' in value ? (value as { q: [number, number][] }).q.some(([i]) => i === index) : Object.values(value).some((each) => uses(each, index)));

/** All that can be written in a diagram. [masses] and springs are the symbols of the engine, as in `m_{Bob}`. */
export function labelsOf(scene: SceneDescription): Label[] {
  const objects = scene.objects as (ObjectItem & { mass?: string | null; k?: string | null; b?: string | null })[];
  const labels: Label[] = [];
  objects.forEach((item, object) => {
    if (item.kind === 'point' || item.kind === 'vector' || item.kind === 'frame') labels.push({ text: nameOfKey(item.key), kind: 'names', object });
    if (item.mass) labels.push({ text: item.mass, kind: 'masses', object });
    const spring = [item.k, item.b].filter(Boolean).join(', ');
    if (spring) labels.push({ text: spring, kind: 'springs', object });
  });
  // A coordinate is written where it turns a frame, or else half way along what it moves. Those of one place are written together.
  const places = new Map<string, Label>();
  scene.coordinates.forEach((coordinate, i) => {
    const text = coordinate.replace(/\(t\)$/, '');
    const frame = scene.frames.find((each) => uses(each.angle, i) || uses(each.angles, i));
    const drawn = frame ? objects.findIndex((item) => item.kind === 'frame' && item.frame === frame.key) : -1;
    const point = drawn < 0 ? scene.points.find((each) => each.offset.some((term) => uses(term.components, i))) : undefined;
    if (drawn < 0 && !point) return;
    const place = drawn < 0 ? `point ${point!.key}` : `object ${drawn}`;
    const label = places.get(place);
    if (label) label.text += `, ${text}`;
    else places.set(place, { text, kind: 'coordinates', ...(drawn < 0 ? { point: [point!.parent, point!.key] as [string, string] } : { object: drawn }) });
  });
  return [...labels, ...places.values()];
}
