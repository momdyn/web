// What the sections of the report are written with: equations that break over lines, matrices, and a button that copies an expression.
import type { Entry } from '../equations/equations';
import { formula } from '../equations/formula';
import { setIcon } from '../ui/icons';

/** The characters of an expression that are shown before a button for the rest */
const MOST = 6000;

export function html<K extends keyof HTMLElementTagNameMap>(name: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(name);
  if (className) element.className = className;
  element.append(...children);
  return element;
}
export const bold = (text: string) => html('b', 'math', text);

/** An expression as text that breaks over lines. One that is very long is cut, with a button that calls [onMore]. */
export function written(entry: Entry, isWhole: boolean, onMore: () => void, words?: Set<string>): (Node | string)[] {
  if (!entry) return ['(too long to be written)'];
  const text = entry[1];
  if (isWhole || text.length <= MOST) return [formula(text, words)];
  // Cut before a sign, so that what is shown is whole terms
  const cut = Math.max(text.lastIndexOf(' + ', MOST), text.lastIndexOf(' - ', MOST), 0) || MOST;
  const more = html('button', 'text-button', `Show all of it (${(text.length - cut).toLocaleString('en')} more characters)`);
  more.type = 'button';
  more.addEventListener('click', onMore);
  return [formula(text.slice(0, cut), words), ' … ', more];
}

/** A button that copies a text as sympy reads it. [text] is asked for when it is pressed. */
export function copyButton(what: string, text: () => string): HTMLButtonElement {
  const button = html('button', 'icon-button copy');
  button.type = 'button';
  button.title = 'Copy as text';
  button.setAttribute('aria-label', `Copy ${what} as text`);
  setIcon(button, 'content_copy');
  button.addEventListener('click', () => {
    navigator.clipboard.writeText(text()).then(() => 'check', () => 'error').then((icon) => {
      setIcon(button, icon);
      button.title = icon === 'check' ? 'Copied' : 'The browser did not allow copying';
      setTimeout(() => { setIcon(button, 'content_copy'); button.title = 'Copy as text'; }, 1500);
    });
  });
  return button;
}

export function equation(left: Node, right: Node, what: string, text: () => string): HTMLElement {
  return html('div', 'equation', html('span', 'math', left), html('span', 'equals', '='), right, copyButton(what, text));
}

/** A matrix between brackets. One that is too wide scrolls by itself. */
export function table(left: Node, rows: Node[][], what: string, matrix: Entry[][]): HTMLElement {
  const grid = html('table', 'matrix', html('tbody', '', ...rows.map((row) => html('tr', '', ...row.map((cell) => html('td', '', cell))))));
  const frame = html('div', 'matrix-frame', grid);
  frame.setAttribute('role', 'group');
  frame.setAttribute('aria-label', `The matrix ${what}`);
  frame.tabIndex = 0; // (so that the keyboard can scroll it)
  const plain = () => `${what} = Matrix([${matrix.map((row) => `[${row.map((entry) => entry?.[0] ?? '?').join(', ')}]`).join(', ')}])`;
  return html('div', 'equation whole-matrix', left, html('span', 'equals', '='), frame, copyButton(what, plain));
}
