// What was pressed in the diagram: which component of the model an object of it is, and which were made with others.
import { nameOfKey } from './options';

export interface Found { kind: string; name: string; summary: string }

const SYMBOLS = ['Parameter', 'Generalized Coordinate', 'Generalized Speed']; // which have nothing in the diagram of their own

/**
 * The components that the objects with [keys] are of, nearest first. An object is named after its component, as `Rigid Body Box.Car`. Frames,
 * points and vectors are often made by something else, which has their name: `Frame.Pin` by the revolute joint Pin, `Point.cart` by the joint
 * Cart, and `Vector.r_{wall}` goes with the point wall. A parameter, coordinate or speed is no such thing, though it may have the name: a speed
 * `u` is not the frame `U`. [all] are the components of the model.
 */
export function componentsAt(keys: string[], all: Found[]): Found[] {
  const found = new Set<Found>();
  for (const key of keys) {
    const kind = key.slice(0, key.indexOf('.'));
    const name = nameOfKey(key);
    const inner = /^[^_{}]+_\{(.*)\}$/.exec(name)?.[1] ?? name;
    const same = (each: Found) => each.name === inner || each.name.toLowerCase() === inner.toLowerCase();
    const own = all.filter((each) => each.kind.toLowerCase() === kind.toLowerCase() && each.name === name);
    for (const each of own.length ? own : all.filter((each) => each.name !== '' && same(each) && !SYMBOLS.includes(each.kind))) found.add(each);
  }
  return [...found];
}
