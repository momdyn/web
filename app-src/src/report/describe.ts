// The first five sections of the report, as what is to be written: texts, equations and matrices. The words are those of the phone apps.
import type { Definition } from '../examples';
import type { BodyConstant, Constant, State } from '../engine/momdyn';
import type { Entry } from '../equations/equations';

export type PartName = 'points' | 'frames' | 'bodies' | 'loads';
/** What the library says of a frame, a point, a body and a load. An expression is given plain, and as it is shown. */
interface Expressions { 0: string; 1: string }
interface FrameItem { key: string; name: string; description: string; made_by: string | null; dcm: Expressions[][]; omega: Expressions }
interface PointItem { key: string; name: string; description: string; made_by: string | null; position: Expressions; velocity: Expressions }
interface Inertia { symbol: string; expression?: string; value: number }
interface BodyItem {
  name: Expressions; description: string; ref_frame_key?: string; mass?: Inertia;
  ixx?: Inertia | null; iyy?: Inertia | null; izz?: Inertia | null; ixy?: Inertia | null; iyz?: Inertia | null; izx?: Inertia | null;
}
interface LoadItem {
  type: string; plain?: boolean; name?: Expressions; plain_name?: string; plain_description?: string; description?: { text: string } | { expression: Expressions };
  stiffness?: string | null; damping?: string | null; equilibrium?: string | null; vector?: string | null; force?: string | null; moment?: string | null;
}
export interface Parts {
  frames: FrameItem[];
  points: PointItem[];
  bodies: { particles: BodyItem[]; general_rigid_bodies: BodyItem[]; solid_bodies: BodyItem[] };
  loads: { joint_loads: LoadItem[]; user_loads: LoadItem[] };
}
/** [refusal]: why there are no states, for a model that cannot be made */
export interface Symbols { states: { coordinates: State[]; speeds: State[] } | null; refusal?: string; constants: Constant[]; bodies: BodyConstant[] }

export type Item =
  /** A sentence with names, symbols and short expressions in it */
  | { kind: 'text'; text: string }
  /** `symbol = value is the ...` */
  | { kind: 'symbol'; symbol: string; isState: boolean; equals: string | null; value: number; about: string }
  /** `symbol = right = value`, where the symbol is one of the model, or the bold name of a vector or matrix [of] something */
  | { kind: 'equation'; symbol: string; of?: string; label?: string; right: Entry; value?: number }
  | { kind: 'matrix'; symbol: string; of: string; rows: Entry[][] };
export interface Block { key: string; title: string; isGroup?: boolean; items: Item[] }

const text = (words: string): Item => ({ kind: 'text', text: words });
const entry = (given: Expressions): Entry => [given[0], given[1]];
const same = (expression: string): Entry => [expression, expression];

export function symbolBlocks({ states, constants, bodies }: Symbols): Block[] {
  const constant = ({ name, value, description }: Constant | BodyConstant): Item => ({ kind: 'symbol', symbol: name, isState: false, equals: null, value, about: description });
  const state = ({ name, initial, equals, description }: State): Item => ({ kind: 'symbol', symbol: name, isState: true, equals, value: initial, about: description });
  return [
    { key: 'symbols:constants', title: 'Constants', items: [...constants, ...bodies].map(constant) },
    { key: 'symbols:coordinates', title: 'Generalized Coordinates', items: (states?.coordinates ?? []).map(state) },
    { key: 'symbols:speeds', title: 'Generalized Speeds', items: (states?.speeds ?? []).map(state) },
  ].filter(({ items }) => items.length);
}

export function frameBlocks(frames: FrameItem[]): Block[] {
  return frames.map(({ key, name, description, made_by, dcm, omega }) => ({
    key: `frames:${key}`, title: key, items: [text(made_by ?? description), ...(key === 'inertial' ? [] : [
      text(`The direction cosine matrix for the ${name} frame,`), { kind: 'matrix', symbol: 'R', of: name, rows: dcm.map((row) => row.map(entry)) } as const,
      text(`The angular velocity for the ${name} frame,`), { kind: 'equation', symbol: 'ω', of: name, right: entry(omega) } as const,
    ])],
  }));
}

export function pointBlocks(points: PointItem[]): Block[] {
  return points.map(({ key, name, description, made_by, position, velocity }) => ({
    key: `points:${key}`, title: key, items: [text(made_by ?? description), ...(key === 'origin' ? [] : [
      text(`The position vector for ${name} is`), { kind: 'equation', symbol: 'r', of: name, right: entry(position) } as const,
      text(`The velocity vector for ${name} is`), { kind: 'equation', symbol: 'v', of: name, right: entry(velocity) } as const,
    ])],
  }));
}

export function bodyBlocks({ particles, general_rigid_bodies: general, solid_bodies: solid }: Parts['bodies']): Block[] {
  const group = (key: string, title: string, bodies: BodyItem[], items: (body: BodyItem) => Item[]): Block[] => (bodies.length ? [
    { key: `bodies:${key}`, title, isGroup: true, items: [] }, ...bodies.map((body) => ({ key: `bodies:${key}:${body.name[0]}`, title: body.name[1], items: items(body) })),
  ] : []);
  const inertia = (body: BodyItem): Item[] => {
    const { ixx, iyy, izz, ixy, iyz, izx } = body;
    const of = (part: Inertia | null | undefined): Entry => same(part?.symbol ?? '0');
    return [
      text(`and its inertia tensor, given in the ${body.ref_frame_key ?? 'inertial'} frame and evaluated about its center of gravity, is`),
      { kind: 'matrix', symbol: 'I', of: body.name[1], rows: [[of(ixx), of(ixy), of(izx)], [of(ixy), of(iyy), of(iyz)], [of(izx), of(iyz), of(izz)]] },
      text('where'), ...[ixx, iyy, izz, ixy, iyz, izx].flatMap((part) => (part && part.symbol !== '0' ? [value(part)] : [])),
    ];
  };
  const value = ({ symbol, expression, value: number }: Inertia): Item =>
    ({ kind: 'equation', symbol, right: expression === undefined ? null : same(expression), value: number });
  return [
    ...group('particles', 'Particles', particles, ({ description }) => [text(description)]),
    ...group('general', 'General Rigid Bodies', general, (body) => {
      // (its second sentence is what follows here)
      const first = `${body.ref_frame_key} frame.`;
      const end = body.description.indexOf(first);
      return [text(end < 0 ? body.description : body.description.slice(0, end + first.length)), ...(body.mass ? [text(`The mass of the ${body.name[1]} is`), value(body.mass)] : []), ...inertia(body)];
    }),
    ...group('solid', 'Solid Bodies', solid, (body) => [
      text(body.description), ...(body.mass ? [text(`The ${body.name[1]} mass is calculated from its dimensions and mass density, such that`), value(body.mass)] : []), ...inertia(body),
    ]),
  ];
}

/** The states of an expression without their "(t)". That of anything else stays, as in `sin(t)`. */
const withoutTime = (expression: string, states: State[]) => states.reduce((written, { name, symbol }) => [name, symbol].reduce((part, state) => {
  const bare = state.replace(/\(t\)$/, '');
  return part.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\(t\\)`, 'gu'), () => bare);
}, written), expression);

/** [constants]: for the numbers of the stiffnesses and dampings. [states]: the coordinates and speeds of the model. */
export function loadBlocks({ joint_loads: joints, user_loads: users }: Parts['loads'], constants: Constant[], states: State[] = []): Block[] {
  const values = new Map(constants.map(({ name, value }) => [name, value]));
  const block = (load: LoadItem, key: string, title: string): Block => {
    const { description, stiffness, damping, equilibrium, force, moment, vector } = load;
    if (load.plain) {
      const [, label = 'Force', is = ''] = /^(Force|Moment) = ([\s\S]*)$/.exec(force ?? '') ?? [];
      return { key, title, items: [text(load.plain_description ?? ''), { kind: 'equation', symbol: '', label, right: same(withoutTime(is, states)) }] };
    }
    const about = !description ? '' : 'text' in description ? description.text : description.expression[1];
    const items: Item[] = [text(about)];
    for (const [label, symbol] of [['Stiffness', stiffness], ['Damping', damping], ['Equilibrium', equilibrium]] as const) {
      if (symbol && symbol !== '0') items.push({ kind: 'equation', symbol, label, right: null, value: values.get(symbol) });
    }
    for (const [label, expression] of [['Force', force], ['Moment', moment], ['Vector', vector]] as const) {
      if (expression) items.push({ kind: 'equation', symbol: '', label, right: same(expression) });
    }
    return { key, title, items };
  };
  const group = (key: string, title: string, loads: LoadItem[], name: (load: LoadItem) => string): Block[] =>
    (loads.length ? [{ key: `loads:${key}`, title, isGroup: true, items: [] }, ...loads.map((load, i) => block(load, `loads:${key}:${i}`, name(load)))] : []);
  return [
    ...group('joints', 'Joint Loads', joints, ({ type, name, plain_name: plain }) => (name ? `${type[0]!.toUpperCase()}${type.slice(1)} joint ${name[1]}` : `${type[0]!.toUpperCase()}${type.slice(1)} ${plain ?? ''}`)),
    ...group('users', 'User-Defined Loads', users, ({ name, type }) => name?.[1] ?? type),
  ];
}

/**
 * The names of a model that are words in a sentence, and no symbols: `box_1` is not a box with a subscript, but the parameter `m_1` is an m with one.
 * The library makes the names of points and unit vectors from them in lowercase.
 */
export function wordsOf(definition: Definition): Set<string> {
  const named = (areSymbols: boolean) => definition.components.filter(({ type }) => ['param', 'coord', 'speed', 'vector'].includes(type) === areSymbols)
    .map(({ args }) => (args as { name?: unknown }).name).filter((name): name is string => typeof name === 'string');
  const words = new Set(named(false).flatMap((name) => [name, name.toLowerCase(), `o_${name.toLowerCase()}`, `b_${name.toLowerCase()}`, `O_${name}`, `o_${name}`, `B_${name}`, `b_${name}`]));
  for (const symbol of named(true)) words.delete(symbol); // (a parameter m_1 is one, also beside a joint M_1)
  return words;
}
