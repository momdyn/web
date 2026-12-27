// The equations of motion as the engine gives them, and how the page arranges them.

/** As sympy prints it, and as it is shown, without the "(t)". Null if it could not be written. */
export type Entry = [plain: string, shown: string] | null;
export interface Equations { kindiffdict: [rate: string, value: string][]; mass_matrix: Entry[][]; forcing: Entry[][] }

export type Place = { part: 'mass_matrix'; row: number; column: number } | { part: 'forcing'; row: number } | { part: 'kindiffdict'; row: number };

/** Whether there is nothing to simplify: one number or symbol */
const isPlain = (entry: Entry) => entry !== null && !/[-+*/( ]/.test(entry[1].replace(/\{[^}]*\}/g, ''));
const isZero = (entry: Entry) => entry?.[1] === '0';
const same = (a: Entry | undefined, b: Entry | undefined) => (a?.[1] ?? null) === (b?.[1] ?? null);
export const isSymmetric = (matrix: Entry[][]) => matrix.every((row, i) => row.every((entry, j) => same(entry, matrix[j]?.[i])));

/** The entries that are left to simplify, in the order in which it is done: short ones first, which are quick. Of two equal ones in the matrix there is one. */
export function toSimplify({ kindiffdict, mass_matrix, forcing }: Equations): Place[] {
  const half = isSymmetric(mass_matrix);
  const length = ({ part, row, ...rest }: Place) => {
    const entry = part === 'kindiffdict' ? kindiffdict[row]! : part === 'forcing' ? forcing[row]![0]! : mass_matrix[row]![(rest as { column: number }).column]!;
    return entry?.[1].length ?? Infinity;
  };
  const places: Place[] = [
    ...mass_matrix.flatMap((row, i) => row.flatMap((entry, j): Place[] => (isPlain(entry) || (half && j < i) ? [] : [{ part: 'mass_matrix', row: i, column: j }]))),
    ...kindiffdict.flatMap((equation, row): Place[] => (isPlain(equation) ? [] : [{ part: 'kindiffdict', row }])),
    ...forcing.flatMap(([entry], row): Place[] => (isPlain(entry ?? null) ? [] : [{ part: 'forcing', row }])),
  ];
  return places.map((place) => [length(place), place] as const).sort(([a], [b]) => (a === b ? 0 : a - b)).map(([, place]) => place);
}

/** The name of a place, the same for two equal entries of a symmetric matrix */
export const keyOf = (place: Place) => (place.part === 'mass_matrix' ? `M${place.row},${place.column}` : `${place.part === 'forcing' ? 'F' : 'q'}${place.row}`);

/** Puts a simplified entry in its place. One that could not be simplified (null) leaves what was there. */
export function put(equations: Equations, place: Place, entry: Entry): void {
  if (!entry) return;
  if (place.part === 'kindiffdict') equations.kindiffdict[place.row] = entry;
  else if (place.part === 'forcing') equations.forcing[place.row]![0] = entry;
  else {
    const { row, column } = place;
    const matrix = equations.mass_matrix;
    const mirrored = row !== column && same(matrix[row]![column], matrix[column]?.[row]);
    matrix[row]![column] = entry;
    if (mirrored) matrix[column]![row] = entry;
  }
}

/** About as many characters as an entry takes on the screen */
const widthOf = (entry: Entry) => (entry?.[1] ?? '?').replace(/[_^{}]|\*\*/g, '').length;

/** Whether a matrix can be drawn as one in a number of characters, and still be read */
export function fits(matrix: Entry[][], room: number): boolean {
  const columns = matrix[0]?.length ?? 0;
  let width = 0;
  for (let j = 0; j < columns; j++) width += 3 + Math.max(...matrix.map((row) => widthOf(row[j] ?? null)));
  return width <= room;
}

export interface Line { names: [row: number, column: number][]; entry: Entry }
/** The entries of a matrix one by one: equal ones of a symmetric matrix together, and zeros left out */
export function lines(matrix: Entry[][]): { lines: Line[]; hasZeros: boolean } {
  const half = isSymmetric(matrix);
  const result: Line[] = [];
  let hasZeros = false;
  matrix.forEach((row, i) => row.forEach((entry, j) => {
    if (isZero(entry)) hasZeros = true;
    else if (!half || j >= i) result.push({ names: half && j > i ? [[i, j], [j, i]] : [[i, j]], entry });
  }));
  return { lines: result, hasZeros };
}
