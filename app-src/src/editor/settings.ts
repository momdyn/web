// The settings of a model as a form. The titles are ours: the library has none for them.
import type { Field, FieldEditor, rules, Section, Settings } from '../engine/momdyn';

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

/** What of a model decides its equations, its motion and its picture. A change of the rest needs no calculation. */
export function mechanics({ components, settings }: { components: unknown; settings: object }): string {
  const { model_name: _, model_description: __, playback_speed: ___, ...rest } = settings as Record<string, unknown>;
  return JSON.stringify([components, Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))]);
}
