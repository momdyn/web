// Writes an expression, as sympy prints it, as mathematics: `0.5*l_{Rod}*ω_A**2` with subscripts, superscripts, and no asterisks.
// The result is a flat list of pieces, however long the expression is: one can have thousands of characters.
import { nameParts } from '../plots/curves';

export interface Piece { text: string; place: 'line' | 'sub' | 'sup'; isSymbol: boolean }

const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'atan2', 'acot', 'asec', 'acsc', 'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch',
  'asinh', 'acosh', 'atanh', 'exp', 'log', 'sqrt', 'Abs', 'sign', 'Min', 'Max', 'floor', 'ceiling', 'Piecewise', 'Derivative', 'DiracDelta', 'Heaviside', 'True', 'False']);
const SCRIPT = String.raw`[_^](?:\{(?:[^{}]|\{[^{}]*\})*\}|[\p{L}\p{N}])`;
const TOKEN = new RegExp(String.raw`(?<number>\d+(?:\.\d+)?(?:e[-+]?\d+)?)|(?<name>\p{L}[\p{L}\p{N}]*(?:${SCRIPT})*(?:[\p{L}\p{N}]+(?:${SCRIPT})*)*'*)|(?<power>\*\*)|(?<sign> [-+] )|(?<other>[\s\S])`, 'uy');

/** The symbols of an expression, as they are written in it */
export function symbolsOf(expression: string): Set<string> {
  const symbols = new Set<string>();
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(expression); match; match = TOKEN.exec(expression)) {
    const name = match.groups!.name;
    if (name && !FUNCTIONS.has(name) && name !== 'pi') symbols.add(name.replace(/'+$/, ''));
  }
  return symbols;
}

/** Where the group that opens at [start] has its end, or the end of the text */
function groupEnd(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return text.length;
}

export function pieces(expression: string, isRaised = false): Piece[] {
  const result: Piece[] = [];
  const add = (text: string, place: Piece['place'] = 'line', isSymbol = false) => {
    if (isRaised) place = 'sup';
    const last = result.at(-1);
    if (last && last.place === place && last.isSymbol === isSymbol) last.text += text;
    else if (text) result.push({ text, place, isSymbol });
  };
  let at = 0;
  while (at < expression.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(expression)!;
    const { number, name, power, sign, other } = match.groups!;
    at = TOKEN.lastIndex;
    if (number) add(number.replace('e-', 'e−'));
    else if (name === 'pi') add('π');
    else if (name === 'sqrt') add('√');
    else if (name && FUNCTIONS.has(name)) add(name);
    else if (name) {
      // (nothing is below or above within a power: what would be is written in the line, so that `n_1` is not taken for n times 1)
      for (const { text, place } of nameParts(name)) add(isRaised && place !== 'line' ? `${place === 'sub' ? '_' : '^'}${text}` : text, place, place === 'line');
    } else if (power) {
      const isGroup = expression[at] === '(';
      const end = isGroup ? groupEnd(expression, at) : at + (/^-?(?:\d+(?:\.\d+)?|\p{L}[^\s*+\-/(),]*)/u.exec(expression.slice(at))?.[0].length ?? 0);
      if (isRaised) add('^(');
      for (const piece of pieces(expression.slice(isGroup ? at + 1 : at, end), true)) add(piece.text, 'sup', piece.isSymbol);
      if (isRaised) add(')');
      at = isGroup ? end + 1 : end;
    } else if (sign) add(sign === ' - ' ? ' −\u00a0' : ' +\u00a0'); // so that a line breaks before the sign, and not after it
    else add(other === '*' ? (expression[at] === '(' ? '\u00a0' : ' ') : other === '-' ? '−' : other!);
  }
  return result;
}

/** A name or expression from a model as elements. It is only ever text. */
export function formula(expression: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const { text, place, isSymbol } of pieces(expression)) {
    if (place === 'line' && !isSymbol) { fragment.append(text); continue; }
    const element = document.createElement(place === 'line' ? 'i' : place);
    if (place !== 'line' && isSymbol) element.className = 'symbol';
    element.textContent = text;
    fragment.append(element);
  }
  return fragment;
}

/** A sentence with names in it, such as `mass of the box B_{1}`. Only what is in braces is taken as below or above the line. */
export function sentence(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  text.split(/([_^]\{(?:[^{}]|\{[^{}]*\})*\})/).forEach((part, i) => {
    if (i % 2 === 0) { fragment.append(part); return; }
    const element = document.createElement(part[0] === '_' ? 'sub' : 'sup');
    element.textContent = part.slice(1).replace(/[{}]/g, '');
    fragment.append(element);
  });
  return fragment;
}
