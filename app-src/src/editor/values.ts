// What the texts of a form say to the library: only what differs from how the form opened, as the texts were typed.
import type { Arguments, Field } from '../engine/momdyn';

/** The text of a field as a person sees it: nothing, where the library writes None */
export const shown = ({ kind, text }: Field): string => (kind === 'none' ? '' : text);

export function changedValues(opened: Map<string, string>, texts: Map<string, string>): Arguments {
  const values: Arguments = {};
  for (const [key, text] of texts) if (text !== opened.get(key)) values[key] = text;
  // The point goes with the parent: without it, the component would stay at a point of the parent before
  if ('parent' in values && texts.has('point')) values.point = texts.get('point')!;
  return values;
}
