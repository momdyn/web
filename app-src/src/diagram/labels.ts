// What is written in the diagram, as the iPhone app writes it. An angle has an arc, with its symbol half way along it. Every other coordinate is
// written once, at the vector that it moves along. Points, the axes of frames, masses, springs and dampers have their symbols.
import type { Amount, FrameItem, ObjectItem, SceneDescription } from './kinematics';

/** A symbol: a letter or a word, and a subscript */
export interface Symbol { base: string; sub: string }
export type Kind = 'names' | 'coordinates' | 'masses' | 'springs';
export interface Label {
  id: string;
  text: Symbol;
  kinds: Kind[]; // it is written if one of these is chosen
  object?: number; // the object that it belongs to, and is hidden with
  arc?: number; // or the arc that it is on
  along?: 0 | 1 | 2; // the axis of a frame that it is at the end of
}
/** The angle of one turn of a frame */
export interface Arc { object: number; frame: string; turn: number; size: number; sequence?: string; start?: number[] }

/** A base, then `_` and either one character or what is in braces, to the end of the name */
const SUBSCRIPTED = /^([^_^]+)_(?:\{((?:[^{}]|\{[^{}]*\})*)\}|([^\s{}_^]))$/;

/** A name of the engine, such as `θ_{Pin}(t)`, as a symbol. Any other name, such as a typed `p_left` or `p_1_2`, stays as it is written. */
export function symbolOf(name: string): Symbol {
  const text = name.replace(/\(t\)$/, '');
  const match = /[*+() ]/.test(text) ? null : SUBSCRIPTED.exec(text);
  return match ? { base: match[1]!, sub: (match[2] ?? match[3]!).replace(/[{}]/g, '') } : { base: text, sub: '' };
}

const termsOf = (amount: Amount | undefined): [number, number][] => (typeof amount === 'object' ? amount.q : []);

/** The turns of a frame, in the order in which they are made about the axes as they have turned. None for a quaternion, or an axis that moves. */
export function turnsOf(frame: FrameItem): { axis: string | 'axis'; angle: Amount }[] {
  if (frame.method === 'Body' || frame.method === 'Space') {
    const turns = [...(frame.order ?? '')].map((axis, i) => ({ axis: axis.toUpperCase(), angle: frame.angles?.[i] ?? 0 }));
    return frame.method === 'Body' ? turns : turns.reverse(); // (about fixed axes is about moving ones in the other order)
  }
  if (frame.method === 'Axis' && (frame.axis ?? []).every((term) => term.frame === frame.parent)) return [{ axis: 'axis', angle: frame.angle ?? 0 }];
  return [];
}

/** The joints of a model that turn by a quaternion, with the sequence of angles that each is given in, and the angles that it starts at */
export function sequencesOf(components: { type: string; args: object }[]): Map<string, { sequence: string; start: number[] }> {
  const found = new Map<string, { sequence: string; start: number[] }>();
  for (const { type, args } of components) {
    const { name, rotation_sequence: sequence = 'ZYX', dof = [] } = args as { name?: string; rotation_sequence?: string; dof?: { initial?: unknown }[] };
    const first = type === 'free_motion_joint' ? 3 : 0; // (after its three translations)
    if (name && (type === 'spherical_joint' || type === 'free_motion_joint') && /^(?!.*(.)\1)[XYZ]{3}$/i.test(sequence)) {
      found.set(name, { sequence: sequence.toUpperCase(), start: [0, 1, 2].map((i) => Number(dof[first + i]?.initial) || 0) });
    }
  }
  return found;
}

/** The size of a factor as it is written before a symbol: nothing for one */
const times = (factor: number) => (Math.abs(factor) === 1 ? '' : String(Number(Math.abs(factor).toPrecision(4))));

/** A sum of coordinates, each with its sign and factor: `q_1 - 2q_2` */
const sumOf = (terms: [number, number][], coordinates: string[]) => terms.map(([i, factor], n) => {
  const sign = factor < 0 ? (n ? ' - ' : '-') : n ? ' + ' : '';
  return sign + times(factor) + (coordinates[i] ?? '').replace(/\(t\)$/, '');
}).join('');

export function labelsOf(scene: SceneDescription, sequences = new Map<string, { sequence: string; start: number[] }>()): { labels: Label[]; arcs: Arc[] } {
  const labels: Label[] = [];
  const arcs: Arc[] = [];
  const written = new Set<number>(); // the coordinates that have a label
  const coordinate = (i: number) => symbolOf(scene.coordinates[i] ?? `q_${i}`);

  // The angles first: a coordinate that is one is not written at a vector too
  scene.objects.forEach((item, object) => {
    const frame = item.kind === 'frame' ? scene.frames.find((each) => each.key === item.frame) : undefined;
    if (!frame) return;
    // (the arcs of a frame have different sizes)
    const add = (turn: number, count: number, text: Symbol, more: Partial<Arc> = {}) => {
      arcs.push({ object, frame: frame.key, turn, size: 0.2 - 0.035 * count, ...more });
      labels.push({ id: `${item.key}.arc${turn}`, text, kinds: ['coordinates'], arc: arcs.length - 1 });
    };
    const given = sequences.get(frame.key);
    if (frame.method === 'Quaternion') {
      if (given) ['φ', 'θ', 'ψ'].forEach((base, turn) => add(turn, turn, { base, sub: frame.key }, given));
      return;
    }
    let count = 0;
    turnsOf(frame).forEach(({ angle }, turn) => {
      const terms = termsOf(angle);
      if (!terms.length) return;
      const [[index, factor] = [0, 1]] = terms;
      const one = coordinate(index);
      // (of one coordinate the way that the arc goes says the sign)
      add(turn, count++, terms.length === 1 ? { base: times(factor) + one.base, sub: one.sub } : { base: sumOf(terms, scene.coordinates), sub: '' });
      terms.forEach(([i]) => written.add(i));
    });
  });

  scene.objects.forEach((item, object) => {
    const add = (what: string, text: Symbol, kinds: Kind[], more: Partial<Label> = {}) => labels.push({ id: `${item.key}.${what}`, text, kinds, object, ...more });
    const given = item as ObjectItem & { mass?: string | null; k?: string | null; c?: string | null };
    if (item.kind === 'point') add('name', symbolOf(item.point ?? 'O'), ['names']);
    else if (item.kind === 'vector') {
      const terms = scene.vectors.find((each) => each.key === item.vector)?.terms ?? [];
      const moving = [...new Set(terms.flatMap((term) => term.components.flatMap((part) => termsOf(part).map(([i]) => i))))].filter((i) => !written.has(i)).sort((a, b) => a - b);
      moving.forEach((i) => written.add(i));
      const name = symbolOf(item.vector ?? '');
      const isName = (i: number) => coordinate(i).base === name.base && coordinate(i).sub === name.sub;
      // The vector of a prismatic joint has the name of its coordinate, which is written once
      add('name', name, moving.some(isName) ? ['names', 'coordinates'] : ['names']);
      for (const i of moving) if (!isName(i)) add(`coordinate${i}`, coordinate(i), ['coordinates']);
    } else if (item.kind === 'frame') {
      (['x', 'y', 'z'] as const).forEach((base, along) => add(base, { base, sub: item.point == null ? '' : item.frame ?? '' }, ['names'], { along: along as 0 | 1 | 2 }));
    } else if (item.kind === 'spring') {
      if (given.k) add('k', symbolOf(given.k), ['springs']);
      if (given.c) add('c', symbolOf(given.c), ['springs']);
    } else if (given.mass) add('mass', symbolOf(given.mass), ['masses']);
  });
  return { labels, arcs };
}
