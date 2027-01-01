// The settings of a model as a form. The titles are ours: the library has none for them.
import type { Arguments, Field, FieldEditor, rules, Section, Settings } from '../engine/momdyn';

type Key = keyof Settings;
const GROUPS: [title: string | null, fields: [Key, string][]][] = [
  [null, [['model_name', 'Name'], ['model_description', 'Description']]],
  ['Gravity', [['gravity_method', 'Gravity'], ['gravity_constant', 'Gravitational acceleration (m/s²)'], ['gravity_direction', 'Direction of gravity']]],
  ['Simulation', [['time_duration', 'Duration (s)'], ['simulation_rate', 'Steps per second'], ['integration_method', 'Integration method'], ['tol', 'Tolerance'],
    ['simplify_equations', 'Simplify the equations']]],
  ['Diagram', [['approximate_size', 'Approximate size (m)'], ['playback_speed', 'Playback speed']]],
];

export function settingFields(settings: Settings, choices: ReturnType<typeof rules.settingChoices>): Field[] {
  const editorOf = (key: Key): FieldEditor => {
    if (key === 'simplify_equations') return { kind: 'switch' };
    return key in choices ? { kind: 'choices', choices: choices[key as keyof typeof choices].map(String) } : { kind: 'text' };
  };
  return GROUPS.flatMap(([, fields]) => fields.map(([key]): Field => {
    const value = settings[key];
    return { key, kind: 'text', text: typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value), editor: editorOf(key) };
  }));
}

export const settingSections = (): Section[] => GROUPS.map(([title, fields], index) =>
  ({ kind: 'main', index, title, hasValues: true, isCollapsible: false, fields: fields.map(([key, label]) => ({ key, title: label })) }));

/** A title without its unit */
const bare = (title: string) => title.replace(/ \(.*\)$/, '');
/** What the library refuses of a setting, with the field named as the form names it: the library says `The gravity constant` */
export const inFormWords = (reason: string): string => GROUPS.flatMap(([, fields]) => fields).reduce(
  (words, [key, title]) => words.replace(`The ${key === 'tol' ? 'tolerance' : key.replaceAll('_', ' ')} must`, () => `${bare(title)} must`), reason);
/** Settings that mean nothing at zero or below. (The library takes them. An empty one is the default, and what is no number it refuses itself.) */
const POSITIVE: Key[] = ['time_duration', 'simulation_rate', 'approximate_size', 'playback_speed'];
export function settingProblem(values: Arguments): string | null {
  for (const [key, title] of GROUPS.flatMap(([, fields]) => fields)) {
    const text = String(values[key] ?? '').trim();
    if (POSITIVE.includes(key) && text !== '' && Number(text) <= 0) return `${bare(title)} must be greater than zero.`;
  }
  return null;
}

/** What to say of a simulation that ends before the time that it was asked for: the solver gives up where the steps become too small */
export function endsEarly(last: number, duration: unknown): string | null {
  const asked = Number(duration ?? 1); // (the default of the library, which a test compares)
  return asked > 0 && last < asked * (1 - 1e-6) ? `The simulation stopped at ${Number(last.toPrecision(3))} s of ${asked} s.` : null;
}

/** What of a model decides its equations, its motion and its picture. A change of the rest needs no calculation. */
export function mechanics({ components, settings }: { components: unknown; settings: object }): string {
  const { model_name: _, model_description: __, playback_speed: ___, simplify_equations: ____, ...rest } = settings as Record<string, unknown>;
  return JSON.stringify([components, Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))]);
}
