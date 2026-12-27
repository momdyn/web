// Writes an expression, as sympy prints it, as mathematics: `0.5*l_{Rod}*ω_A**2` with subscripts, superscripts, and no asterisks.
// The result is a flat list of pieces, however long the expression is: one can have thousands of characters.
import { nameParts, type Part } from '../plots/curves';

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

/** Where an exponent that starts at [start] ends: a group in brackets, a number, a symbol, or a function with all that it is of, as in 2**cos(x) */
function operandEnd(text: string, start: number): number {
  const end = start + (/^-?(?:\d+(?:\.\d+)?(?:e[-+]?\d+)?|\p{L}[^\s*+\-/(),]*)?/u.exec(text.slice(start, start + 400))![0].length);
  return text[end] === '(' ? Math.min(groupEnd(text, end) + 1, text.length) : end;
}

/** The parts of a unit vector of a frame that has an underscore in its name, as in gyro_frame_x. [words]: the names of the model. */
function unitVector(name: string, words?: Set<string>): Part[] | null {
  const [, frame, axis] = /^([^{}]*_[^{}]*)_([xyz])$/.exec(name) ?? [];
  return frame && words?.has(frame) ? [{ text: frame, place: 'line' }, { text: axis!, place: 'sub' }] : null;
}

export function pieces(expression: string, isRaised = false, words?: Set<string>): Piece[] {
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
      for (const { text, place } of unitVector(name, words) ?? nameParts(name)) add(isRaised && place !== 'line' ? `${place === 'sub' ? '_' : '^'}${text}` : text, place, place === 'line');
    } else if (power) {
      let end = operandEnd(expression, at);
      // Powers go from the right: a**2**b is a to the power of 2**b
      while (expression.startsWith('**', end)) end = operandEnd(expression, end + 2);
      const isGroup = expression[at] === '(' && groupEnd(expression, at) + 1 >= end;
      const inner = isGroup ? expression.slice(at + 1, groupEnd(expression, at)) : expression.slice(at, end);
      if (isRaised) add('^(');
      for (const piece of pieces(inner, true, words)) add(piece.text, 'sup', piece.isSymbol);
      if (isRaised) add(')');
      at = end;
    } else if (sign) add(sign === ' - ' ? ' −\u00a0' : ' +\u00a0'); // so that a line breaks before the sign, and not after it
    else add(other === '*' ? (expression[at] === '(' ? '\u00a0' : ' ') : other === '-' ? '−' : other!);
  }
  return result;
}

/** A name or expression from a model as elements. It is only ever text. */
export function formula(expression: string, words?: Set<string>): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const { text, place, isSymbol } of pieces(expression, false, words)) {
    if (place === 'line' && !isSymbol) { fragment.append(text); continue; }
    const element = document.createElement(place === 'line' ? 'i' : place);
    if (place !== 'line' && isSymbol) element.className = 'symbol';
    element.textContent = text;
    fragment.append(element);
  }
  return fragment;
}

/** A sentence with names in it, such as `mass of the box B_{1}`. Only what is in braces is taken as below or above the line, and the
 * axes of a frame, as in `about the a_x axis` or `in the a_x axis` for the frame A: other names can have an underscore. */
export function sentence(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  text.split(/([_^]\{(?:[^{}]|\{[^{}]*\})*\}|(?<=(?:about|in) the \S+)_[xyz](?= axis))/).forEach((part, i) => {
    if (i % 2 === 0) { fragment.append(part); return; }
    const element = document.createElement(part[0] === '_' ? 'sub' : 'sup');
    element.textContent = part.slice(1).replace(/[{}]/g, '');
    fragment.append(element);
  });
  return fragment;
}

const IN_TEXT = /(?<script>[_^]\{(?:[^{}]|\{[^{}]*\})*\})|\*\*(?<power>\d+|\([^()]*\))|(?<times>\*)|(?<base>[\p{L}\p{M}\p{N}_]+)_(?<below>[\p{L}\p{N}])(?![\p{L}\p{M}\p{N}_{])/gu;
/** The pieces of a sentence that the library wrote, with symbols, unit vectors and short products in it, such as `at the vector x_T i + 2*L pin_x`.
 * [words]: the names in the model, which are not split. */
export function sentencePieces(text: string, words: Set<string>): Part[] {
  const parts: Part[] = [];
  let at = 0;
  const add = (part: string, place: Part['place'] = 'line') => { if (part) parts.push({ text: part, place }); };
  for (const match of text.matchAll(IN_TEXT)) {
    const { script, power, times, base, below } = match.groups!;
    if (base && words.has(match[0])) continue;
    add(text.slice(at, match.index));
    at = match.index + match[0].length;
    if (script) add(script.slice(1).replace(/[{}]/g, ''), script[0] === '_' ? 'sub' : 'sup');
    else if (power) add(power.replace(/^\(|\)$/g, ''), 'sup');
    else if (times) add('\u00a0');
    else { add(base!); add(below!, 'sub'); }
  }
  add(text.slice(at));
  return parts;
}
