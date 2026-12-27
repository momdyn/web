// The arithmetic of the plots: which curves there are, the part of the time that is shown, the points to draw, and the numbers on the axes.
import type { Motion } from '../diagram/player';

/** One curve: value `i` is `data[i * width + column]` */
export interface Curve { name: string; data: ArrayLike<number>; width: number; column: number }
export interface CurveSet { title: string; curves: Curve[] }
/** A simulation, with the sensors if it has any (a recording does not) */
export type Plotted = Motion & { sensors?: ArrayLike<number>; sensorNames?: string[]; sensorTypes?: string[] };

export const valueAt = ({ data, width, column }: Curve, i: number) => data[i * width + column] ?? NaN;

const SENSORS: Record<string, string> = {
  'Position Sensor': 'Positions', 'Velocity Sensor': 'Velocities', 'Accelerometer': 'Accelerations', 'Rate Gyro': 'Angular Rates', 'DCM Sensor': 'Direction Cosines',
};

/** The curves as the apps group them: the coordinates, the speeds, and each kind of sensor */
export function curveSets(simulation: Plotted): CurveSet[] {
  const { states, names, coordinateCount, sensors = [], sensorNames = [], sensorTypes = [] } = simulation;
  const short = (name: string) => name.replace(/\(t\)$/, '');
  const curves = names.map((name, column) => ({ name: short(name), data: states, width: names.length, column }));
  const sets = [
    { title: 'Generalized Coordinates', curves: curves.slice(0, coordinateCount) },
    { title: 'Generalized Speeds', curves: curves.slice(coordinateCount) },
  ];
  for (const type of new Set(sensorTypes)) {
    const columns = sensorNames.map((name, column) => ({ name: short(name), data: sensors, width: sensorNames.length, column }));
    sets.push({ title: SENSORS[type] ?? type, curves: columns.filter((_, i) => sensorTypes[i] === type) });
  }
  return sets.filter((set) => set.curves.length > 0);
}

/** The last index whose time is not after [time], or 0 */
export function indexAt(times: ArrayLike<number>, time: number): number {
  let low = 0;
  let high = times.length;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= time) low = middle; else high = middle;
  }
  return low;
}

/** The value of a curve at a time, between those of the two steps around it */
export function interpolated(curve: Curve, times: ArrayLike<number>, time: number): number {
  const i = indexAt(times, time);
  const before = valueAt(curve, i);
  if (i + 1 >= times.length || time <= times[i]!) return before;
  return before + ((time - times[i]!) / (times[i + 1]! - times[i]!)) * (valueAt(curve, i + 1) - before);
}

/** The part of the time that the plots show */
export interface Range { from: number; to: number }
const SMALLEST = 1 / 500;

/** Nearer for a factor above one. The time [center] stays at its place. */
export function zoomed({ from, to }: Range, factor: number, center: number, duration: number): Range {
  const span = Math.min(Math.max((to - from) / factor, duration * SMALLEST), duration);
  const part = to > from ? Math.min(Math.max((center - from) / (to - from), 0), 1) : 0.5;
  return moved({ from: 0, to: span }, from + part * (to - from) - part * span, duration);
}

/** The same length of time from another start, inside the simulation */
export function moved({ from, to }: Range, start: number, duration: number): Range {
  const span = to - from;
  const first = Math.max(Math.min(start, duration - span), 0);
  return { from: first, to: first + span };
}

export const MOST_POINTS = 600;

/**
 * The indices of the points to draw a curve in a part of the time, with one point beyond each side. Of a curve with more than [limit] points
 * there, it is the lowest and the highest in each of many equal parts, so that every peak is drawn. -1 is a gap: a value is not finite there.
 */
export function pointsToDraw(curve: Curve, times: ArrayLike<number>, { from, to }: Range, limit = MOST_POINTS): number[] {
  const first = indexAt(times, from);
  const last = Math.min(indexAt(times, to) + 1, times.length - 1);
  const points: number[] = [];
  const add = (i: number) => {
    if (i >= 0 || (points.length > 0 && points.at(-1) !== -1)) points.push(i);
  };
  if (last - first + 1 <= limit) {
    for (let i = first; i <= last; i++) add(Number.isFinite(valueAt(curve, i)) ? i : -1);
    return points;
  }
  const parts = Math.max(Math.floor((limit - 2) / 2), 1);
  const start = times[first]!;
  const length = times[last]! - start;
  const partOf = (i: number) => Math.min(Math.floor((parts * (times[i]! - start)) / length), parts - 1);
  add(Number.isFinite(valueAt(curve, first)) ? first : -1);
  for (let i = first + 1; i < last;) {
    const part = partOf(i);
    let low = -1;
    let high = -1;
    let gap = -1;
    for (; i < last && partOf(i) === part; i++) {
      const value = valueAt(curve, i);
      if (!Number.isFinite(value)) gap = i;
      else {
        if (low < 0 || value < valueAt(curve, low)) low = i;
        if (high < 0 || value > valueAt(curve, high)) high = i;
      }
    }
    for (const k of [...new Set([low, high, gap])].filter((k) => k >= 0).sort((a, b) => a - b)) add(k === gap ? -1 : k);
  }
  add(Number.isFinite(valueAt(curve, last)) ? last : -1);
  return points;
}

/** The lowest and highest finite value of curves in a part of the time, or null if there is none */
export function extent(curves: Curve[], times: ArrayLike<number>, { from, to }: Range): [low: number, high: number] | null {
  let low = Infinity;
  let high = -Infinity;
  const last = Math.min(indexAt(times, to) + 1, times.length - 1);
  for (const curve of curves) for (let i = indexAt(times, from); i <= last; i++) {
    const value = valueAt(curve, i);
    if (!Number.isFinite(value)) continue;
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return low <= high ? [low, high] : null;
}

/** The ends of the axis for values: some room around them, and a height for a curve that is flat but for rounding */
export function axisEnds([low, high]: [number, number]): [low: number, high: number] {
  const size = Math.max(Math.abs(low), Math.abs(high));
  if (high - low <= Math.max(size * 1e-9, 1e-12)) {
    const room = size > 1e-12 ? size * 0.05 : 1;
    return [low - room, high + room];
  }
  return [low - (high - low) * 0.05, high + (high - low) * 0.05];
}

export interface Axis { ticks: { value: number; text: string }[]; exponent: number }
/** Round numbers between two ends. Very large and very small ones share a power of ten, which is said once. */
export function axis(low: number, high: number, about: number): Axis {
  const rough = (high - low) / Math.max(about, 1);
  if (!(rough > 0) || !Number.isFinite(rough)) return { ticks: [], exponent: 0 };
  const power = Math.floor(Math.log10(rough));
  const lead = rough / 10 ** power;
  const times = lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10;
  const step = times * 10 ** power;
  const size = Math.floor(Math.log10(Math.max(Math.abs(low), Math.abs(high))));
  const exponent = size >= 5 || size <= -4 ? size : 0;
  const digits = Math.min(Math.max(exponent - Math.floor(Math.log10(step * 1.0000001)), 0), 12);
  const ticks = [];
  for (let k = Math.ceil(low / step - 1e-9); k * step <= high + step * 1e-9; k++) {
    ticks.push({ value: k * step, text: ((k * step) / 10 ** exponent).toFixed(digits).replace(/^-(?=0\.?0*$)/, '').replace('-', '−') });
  }
  return { ticks, exponent };
}

/** A number for a table or a legend, with four digits */
export function shortNumber(value: number, isExact = false): string {
  if (!Number.isFinite(value)) return 'not a number';
  if (value === 0 || (!isExact && Math.abs(value) < 1e-12)) return '0';
  const size = Math.abs(value);
  const text = size >= 1e5 || size < 1e-3 ? value.toExponential(2).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(Number(value.toPrecision(4)));
  return text.replaceAll('-', '−');
}

export interface Part { text: string; place: 'line' | 'sub' | 'sup' }
/** The parts of a name such as `θ_{Pin}`: what is on the line, below, and above. What is in braces is one part: `m_{spin_frame}` has one below. */
export function nameParts(name: string): Part[] {
  const parts: Part[] = [];
  let rest = name;
  while (rest) {
    const match = /([_^])(?:\{((?:[^{}]|\{[^{}]*\})*)\}|([^\s{}_^]))/.exec(rest);
    if (!match) { parts.push({ text: rest, place: 'line' }); break; }
    if (match.index) parts.push({ text: rest.slice(0, match.index), place: 'line' });
    parts.push({ text: (match[2] ?? match[3] ?? '').replace(/[{}]/g, ''), place: match[1] === '_' ? 'sub' : 'sup' });
    rest = rest.slice(match.index + match[0].length);
  }
  return parts;
}
