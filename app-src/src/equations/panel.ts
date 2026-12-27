// The equations of motion. They show at once as they were derived, and are then replaced by simplified ones, an entry at a time, so
// that the worker is free between two of them. Nothing is asked of the engine before the page is opened.
import type { Requests } from '../engine/protocol';
import { shortNumber } from '../plots/curves';
import { setIcon } from '../ui/icons';
import { type Entry, type Equations, fits, keyOf, lines, type Place, put, toSimplify } from './equations';
import { formula, sentence, symbolsOf } from './formula';

/** The characters of an entry that are shown before a button for the rest */
const MOST = 6000;
/** How long an entry may still take after a stop, before the worker is ended */
const PATIENCE = 1500;

type Ask = <N extends 'equations' | 'symbols' | 'simplify'>(name: N, given: Requests[N]['arguments']) => Promise<Requests[N]['result']>;

function html<K extends keyof HTMLElementTagNameMap>(name: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(name);
  if (className) element.className = className;
  element.append(...children);
  return element;
}
const bold = (text: string) => html('b', 'math', text);

export class EquationsPanel {
  private equations: Equations | null = null;
  private symbols: Requests['symbols']['result'] | null = null;
  private waiting: Place[] = [];
  private total = 0;
  private isReady = false;
  private isShown = false;
  private isStopped = false;
  private isRunning = false;
  private opened = 0; // counts the models: what comes for an earlier one is dropped
  private readonly whole = new Set<string>(); // the places whose long entries were asked for in full
  private readonly refused = new Set<string>(); // those that could not be simplified
  private arrangement = ''; // of what is drawn: when it is the same, an entry can be replaced alone
  private readonly content: HTMLElement;
  private readonly status: HTMLElement;
  private readonly said: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly empty: HTMLElement;

  /** [cancel]: ends what the engine does for this page, however long it would take */
  constructor(private readonly element: HTMLElement, private readonly ask: Ask, private readonly cancel: () => void) {
    const part = <T extends HTMLElement>(id: string) => element.querySelector<T>(`#${id}`)!;
    this.content = part('equations-content');
    this.status = part('equations-status');
    this.said = part('equations-said');
    this.button = part('equations-simplify');
    this.empty = part('equations-empty');
    this.button.addEventListener('click', () => {
      this.isStopped = !this.isStopped;
      this.describe();
      if (!this.isStopped) return void this.work();
      // The entry that is being simplified may come soon. If not, only ending the worker stops it.
      const [entry, of] = [this.waiting[0], this.opened];
      setTimeout(() => { if (this.isStopped && this.isRunning && of === this.opened && entry === this.waiting[0]) this.cancel(); }, PATIENCE);
    });
    let width = 0;
    new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      this.draw();
    }).observe(element);
  }

  /** Another model was opened, or it is calculated again: its equations are not there yet */
  reset(): void {
    this.opened += 1;
    this.isReady = this.isStopped = this.isRunning = false;
    this.equations = this.symbols = null;
    this.waiting = [];
    this.total = 0;
    this.whole.clear();
    this.refused.clear();
    this.element.scrollTop = 0;
    this.draw();
    this.describe();
  }

  /** Says why there are no equations, for when there are none */
  explain(text: string): void { this.empty.textContent = text; }

  /** The engine has derived the equations of the model */
  ready(): void {
    this.isReady = true;
    void this.work();
  }

  show(isShown: boolean): void {
    this.isShown = isShown;
    void this.work();
  }

  /** Does what is left to do, while the page is shown and until it is stopped */
  private async work(): Promise<void> {
    if (!this.isReady || !this.isShown || this.isRunning) return;
    const mine = this.opened;
    const isCurrent = () => mine === this.opened;
    this.isRunning = true;
    try {
      if (!this.equations) {
        const equations = await this.ask('equations', {});
        if (!isCurrent()) return;
        this.equations = equations;
        this.waiting = toSimplify(equations);
        this.total = this.waiting.length;
        this.draw();
        this.describe();
      }
      if (!this.symbols) {
        const symbols = await this.ask('symbols', {});
        if (!isCurrent()) return;
        this.symbols = symbols;
        this.draw();
      }
      while (this.waiting.length > 0 && this.isShown && !this.isStopped) {
        const place = this.waiting[0]!;
        // One that sympy fails at stays as it was derived, and the next ones are still tried
        const entry = await this.ask('simplify', place).catch((error: { kind?: string }): Entry => {
          if (error.kind === undefined || error.kind === 'stopped' || error.kind === 'gone') throw error;
          console.warn('An entry could not be simplified', error);
          return null;
        });
        if (!isCurrent()) return;
        this.waiting.shift();
        if (!entry) this.refused.add(keyOf(place));
        put(this.equations, place, entry);
        this.replace(keyOf(place));
        this.describe();
      }
    } catch (error) {
      if (!isCurrent()) return;
      if ((error as { kind?: string }).kind === 'stopped') return this.describe();
      this.isStopped = true;
      this.describe();
      if (this.equations) this.status.textContent = 'Not all could be simplified';
      else this.explain(error instanceof Error ? error.message : String(error));
    } finally {
      if (isCurrent()) this.isRunning = false;
    }
  }

  private describe(): void {
    const isOver = this.waiting.length === 0;
    this.button.hidden = !this.equations || isOver;
    this.button.textContent = this.isStopped ? 'Simplify' : 'Stop';
    const done = this.total - this.waiting.length;
    this.status.textContent = !this.equations ? '' : isOver ? 'Simplified' : this.isStopped ? `${done} of ${this.total} simplified` : `Simplifying, ${done} of ${this.total}`;
    // A screen reader is told the beginning and the end, and not each entry
    const said = !this.equations ? '' : isOver ? 'The equations of motion are simplified.' : this.isStopped ? `Stopped, with ${done} of ${this.total} entries simplified.` : 'The equations of motion are shown, and are being simplified.';
    if (this.said.textContent !== said) this.said.textContent = said;
  }

  // Drawing

  /** The content of an entry: text that breaks over lines, and whether it is simplified yet */
  private inside(entry: Entry, key: string): (Node | string)[] {
    if (!entry) return ['(too long to be written)'];
    const text = entry[1];
    const isLong = text.length > MOST && !this.whole.has(key);
    // Cut before a sign, so that what is shown is whole terms
    const cut = isLong ? Math.max(text.lastIndexOf(' + ', MOST), text.lastIndexOf(' - ', MOST), 0) || MOST : text.length;
    const result: (Node | string)[] = [formula(text.slice(0, cut))];
    if (isLong) {
      const more = html('button', 'text-button', `Show all of it (${(text.length - cut).toLocaleString('en')} more characters)`);
      more.type = 'button';
      more.addEventListener('click', () => {
        this.whole.add(key);
        this.replace(key);
      });
      result.push(' … ', more);
    }
    const note = this.waiting.some((place) => keyOf(place) === key) ? 'not simplified yet' : this.refused.has(key) ? 'could not be simplified' : null;
    if (note) result.push(' ', html('small', 'state', note));
    return result;
  }

  private entry(entry: Entry, key: string): HTMLElement {
    const element = html('span', 'math entry', ...this.inside(entry, key));
    element.dataset.key = key;
    return element;
  }

  /** A button that copies a text as sympy reads it. [text] is asked for when it is pressed. */
  private copy(what: string, text: () => string): HTMLButtonElement {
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

  private line(left: Node, right: Node, what: string, text: () => string): HTMLElement {
    return html('div', 'equation', html('span', 'math', left), html('span', 'equals', '='), right, this.copy(what, text));
  }

  private get room(): number { return Math.max((this.content.clientWidth - 130) / 8.5, 20); }
  private isMatrix(matrix: Entry[][]): boolean { return matrix.length <= 12 && fits(matrix, this.room); }

  /** A matrix between brackets, or its entries one by one where they are long. [key] names an entry. */
  private matrix(symbol: string, matrix: Entry[][], isVector: boolean, key: (row: number, column: number) => string): Node[] {
    const plain = (entry: Entry | undefined) => entry?.[0] ?? '?';
    if (this.isMatrix(matrix)) {
      const rows = matrix.map((row, i) => html('tr', '', ...row.map((entry, j) => html('td', '', this.entry(entry, key(i, j))))));
      const table = html('table', 'matrix', html('tbody', '', ...rows));
      return [html('div', 'equation whole-matrix', bold(symbol), html('span', 'equals', '='), table,
        this.copy(symbol, () => `${symbol} = Matrix([${matrix.map((row) => `[${row.map(plain).join(', ')}]`).join(', ')}])`))];
    }
    const { lines: entries, hasZeros } = isVector
      ? { lines: matrix.map(([entry], i) => ({ names: [[i, 0]] as [number, number][], entry: entry ?? null })), hasZeros: false }
      : lines(matrix);
    const index = (row: number, column: number) => (isVector ? String(row + 1) : `${row + 1}${matrix.length > 9 ? ',' : ''}${column + 1}`);
    const result: Node[] = entries.map(({ names, entry }) => {
      const left = html('span');
      names.forEach(([i, j], k) => left.append(...(k ? [' = '] : []), html('b', '', symbol), html('sub', '', index(i, j))));
      const [i, j] = names[0]!;
      const name = `${symbol}${index(i, j)}`;
      return this.line(left, this.entry(entry, key(i, j)), name, () => `${name} = ${plain(matrix[i]![j])}`);
    });
    if (hasZeros) result.push(html('p', 'words', 'The other entries are zero.'));
    return result;
  }

  /** Does something to the page that leaves what is being read at its place */
  private inPlace(change: () => void): void {
    const { element, content } = this;
    const top = element.getBoundingClientRect().top + 48; // (below the bar)
    const all = () => [...content.querySelectorAll<HTMLElement>('[data-key]')];
    const first = element.scrollTop > 0 ? all().find((entry) => entry.getBoundingClientRect().bottom > top) : undefined;
    const before = first?.getBoundingClientRect().top;
    const key = first?.dataset.key;
    change();
    const after = key && all().find((entry) => entry.dataset.key === key)?.getBoundingClientRect().top;
    if (typeof after === 'number' && before !== undefined) element.scrollTop += after - before;
  }

  /** Draws one entry again, if the rest can stay as it is */
  private replace(key: string): void {
    if (!this.equations || !this.element.clientWidth) return;
    if (this.arrange() !== this.arrangement) return this.draw();
    const { kindiffdict, mass_matrix, forcing } = this.equations;
    const [row = 0, column = 0] = key.slice(1).split(',').map(Number);
    const entry = key[0] === 'q' ? this.pair(kindiffdict[row]!) : key[0] === 'F' ? forcing[row]![0]! : mass_matrix[row]![column]!;
    this.inPlace(() => {
      for (const element of this.content.querySelectorAll<HTMLElement>(`[data-key="${key}"]`)) element.replaceChildren(...this.inside(entry, key));
    });
  }
  private pair([, value]: [string, string]): Entry { return [value, value]; }

  /** What decides how the page is arranged: which are matrices, and which symbols are explained */
  private arrange(): string {
    const { equations, symbols } = this;
    return equations ? JSON.stringify([this.isMatrix(equations.mass_matrix), this.isMatrix(equations.forcing), lines(equations.mass_matrix).lines.length, symbols !== null, symbols ? [...this.used()] : []]) : '';
  }

  private draw(): void {
    const { equations, symbols, element } = this;
    this.empty.hidden = equations !== null;
    if (!equations) {
      this.arrangement = '';
      this.content.replaceChildren();
      return;
    }
    if (!element.clientWidth) return;
    const section = (title: string, ...children: Node[]) => html('section', '', html('h3', '', title), ...children);
    const words = (...children: (Node | string)[]) => html('p', 'words', ...children);
    // The whole of it first: M s' = F
    const sections: Node[] = [html('p', 'equation whole', html('span', 'math', html('b', '', 'M'), ' ', html('b', '', 's'), '′ = ', html('b', '', 'F')))];
    if (equations.kindiffdict.length) {
      sections.push(section('Kinematic Equations', words('The derivatives with respect to time of the generalized coordinates ', bold('q'), ' are'),
        ...equations.kindiffdict.map((equation, i) => this.line(formula(equation[0]), this.entry(this.pair(equation), `q${i}`), 'the equation', () => equations.kindiffdict[i]!.join(' = ')))));
    }
    // Two equal entries have one name, that of the upper one
    const mirrored = (i: number, j: number) => (j < i && equations.mass_matrix[i]![j]?.[1] === equations.mass_matrix[j]?.[i]?.[1] ? `M${j},${i}` : `M${i},${j}`);
    sections.push(section('Mass Matrix', words('The left hand side of the equations is formed by multiplying the mass matrix ', bold('M'), ' by the derivatives with respect to time of the generalized speeds ', bold('s'), ', where'),
      ...this.matrix('M', equations.mass_matrix, false, mirrored),
      ...(symbols ? [words('and'), ...this.matrix('s', symbols.speeds.map(({ name, symbol }): Entry[] => [[symbol, name]]), true, (i) => `s${i}`)] : [])));
    sections.push(section('Forcing', words('The right hand side of the equations is the forcing vector ', bold('F'), ', where'), ...this.matrix('F', equations.forcing, true, (i) => `F${i}`)));
    if (symbols) sections.push(this.meaning(symbols));
    this.arrangement = this.arrange();
    this.inPlace(() => this.content.replaceChildren(...sections));
  }

  /** The symbols that are in the equations, and those that are in what these are made of */
  private used(): Set<string> {
    const { kindiffdict, mass_matrix, forcing } = this.equations!;
    const used = new Set([...kindiffdict.flat(), ...[...mass_matrix, ...forcing].flat().map((entry) => entry?.[1] ?? '')].flatMap((text) => [...symbolsOf(text)]));
    // (an inertia is made with the mass, so the mass comes after it here)
    for (const { name, expression } of [...this.symbols!.bodies].reverse()) if (used.has(name)) symbolsOf(expression?.[1] ?? '').forEach((symbol) => used.add(symbol));
    return used;
  }

  private meaning({ coordinates, speeds, constants, bodies }: Requests['symbols']['result']): HTMLElement {
    const used = this.used();
    const list = html('dl', 'symbols');
    const add = (symbol: string, ...about: (Node | string)[]) => list.append(html('dt', 'math', formula(symbol)), html('dd', '', ...about));
    for (const { name, initial, description } of [...coordinates, ...speeds]) add(name, sentence(description), `, starts at ${shortNumber(initial)}`);
    for (const { name, value, description } of constants) if (used.has(name)) add(name, sentence(description), ', ', shortNumber(value));
    for (const { name, value, description, expression } of bodies) {
      if (used.has(name)) add(name, sentence(description), ', ', ...(expression ? [html('span', 'math', formula(expression[1])), ' = '] : []), shortNumber(value));
    }
    return html('section', '', html('h3', '', 'Symbols'), list);
  }
}
