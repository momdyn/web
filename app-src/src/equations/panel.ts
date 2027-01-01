// The equations of motion. They show at once as they were derived. Where the settings or the button ask for it, they are then replaced by simplified ones,
// an entry at a time, so that the worker is free between two of them. The report says when each of the two is asked for.
import type { Requests } from '../engine/protocol';
import { inPlace } from '../report/place';
import { bold, equation, html, table, written } from '../report/writing';
import { type Entry, type Equations, fits, keyOf, lines, type Place, put, toSimplify } from './equations';
import { formula } from './formula';

/** How long an entry may still take after a stop, before the worker is ended */
const PATIENCE = 1500;

type Ask = <N extends 'equations' | 'simplify'>(name: N, given: Requests[N]['arguments']) => Promise<Requests[N]['result']>;

export class EquationsPanel {
  private derived: Equations | null = null;
  private equations: Equations | null = null; // with the entries that were simplified so far
  private isWanted = false; // by the settings of the model
  private isAsked = false; // by the button, though the settings do not
  private speeds: Entry[] | null = null;
  private waiting: Place[] = [];
  private total = 0;
  private isStopped = false;
  private isRunning = false; // an entry is being simplified
  private opened = 0; // counts the models: what comes for an earlier one is dropped
  private readonly whole = new Set<string>(); // the places whose long entries were asked for in full
  private readonly refused = new Set<string>(); // those that could not be simplified
  private isStale = false; // something changed while the page was hidden, and is still to be drawn
  private arrangement = ''; // of what is drawn: when it is the same, an entry can be replaced alone
  private readonly content: HTMLElement;
  private readonly status: HTMLElement;
  private readonly said: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly empty: HTMLElement;

  /** [report]: what scrolls. [resume]: goes on with what is left to do for the report. [cancel]: ends what the engine does for this section, however long it would take. */
  constructor(private readonly element: HTMLElement, private readonly report: HTMLElement, private readonly ask: Ask, private readonly resume: () => void, private readonly cancel: () => void) {
    const part = <T extends HTMLElement>(id: string) => element.querySelector<T>(`#${id}`)!;
    this.content = part('equations-content');
    this.status = part('equations-status');
    this.said = part('equations-said');
    this.button = part('equations-simplify');
    this.empty = part('equations-empty');
    this.button.addEventListener('click', () => {
      if (!this.isSimplifying) {
        this.isAsked = true;
        this.isStopped = false;
        this.draw();
        this.describe();
        return this.resume();
      }
      this.isStopped = !this.isStopped;
      this.describe();
      if (!this.isStopped) return this.resume();
      // The entry that is being simplified may come soon. If not, only ending the worker stops it.
      const [entry, of] = [this.waiting[0], this.opened];
      setTimeout(() => { if (this.isStopped && this.isRunning && of === this.opened && entry === this.waiting[0]) this.cancel(); }, PATIENCE);
    });
    let width = 0;
    new ResizeObserver(() => {
      if (!element.clientWidth || (element.clientWidth === width && !this.isStale)) return;
      width = element.clientWidth;
      this.draw();
    }).observe(element);
  }

  /** Another model was opened, or it is calculated again: its equations are not there yet. [isWanted]: the settings ask for them simplified. */
  reset(isWanted = this.isWanted): void {
    this.opened += 1;
    this.isWanted = isWanted;
    this.isAsked = this.isStopped = this.isRunning = false;
    this.derived = this.equations = this.speeds = null;
    this.waiting = [];
    this.total = 0;
    this.whole.clear();
    this.refused.clear();
    this.draw();
    this.describe();
  }

  /** The setting was switched, and nothing else: the equations are as they were, and what was simplified of them before is kept */
  want(isWanted: boolean): void {
    if (isWanted === this.isWanted) return;
    this.isWanted = isWanted;
    this.isAsked = this.isStopped = false;
    this.draw();
    this.describe();
    if (isWanted) this.resume();
  }

  private get isSimplifying(): boolean { return this.isWanted || this.isAsked; }
  private get shown(): Equations | null { return this.isSimplifying ? this.equations : this.derived; }

  /** Says why there are no equations, for when there are none */
  explain(text: string): void { if (!this.equations) this.empty.textContent = text; }

  /** The generalized speeds, for the vector of them */
  setSpeeds(speeds: Entry[]): void {
    this.speeds = speeds;
    if (this.equations) this.draw();
  }

  /** Shows the equations as they were derived, which is quick */
  async derive(): Promise<void> {
    if (this.equations) return;
    const mine = this.opened;
    try {
      const equations = await this.ask('equations', {});
      if (mine !== this.opened) return;
      this.derived = equations;
      this.equations = structuredClone(equations);
      this.waiting = toSimplify(equations);
      this.total = this.waiting.length;
      this.draw();
      this.describe();
    } catch (error) {
      if (mine === this.opened && (error as { kind?: string }).kind !== 'stopped') this.explain(error instanceof Error ? error.message : String(error));
    }
  }

  /** Simplifies what is left, while [isShown] and until it is stopped */
  async simplify(isShown: () => boolean): Promise<void> {
    if (!this.equations || !this.isSimplifying) return;
    const mine = this.opened;
    const isCurrent = () => mine === this.opened;
    this.isRunning = true;
    try {
      while (this.waiting.length > 0 && isShown() && this.isSimplifying && !this.isStopped) {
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
        put(this.equations!, place, entry);
        this.replace(keyOf(place));
        this.describe();
      }
    } catch (error) {
      if (!isCurrent()) return;
      if ((error as { kind?: string }).kind === 'stopped') return this.describe();
      this.isStopped = true;
      this.describe();
      this.status.textContent = 'Not all could be simplified';
    } finally {
      if (isCurrent()) this.isRunning = false;
    }
  }

  private describe(): void {
    const isOver = this.waiting.length === 0;
    const isSaid = this.isSimplifying && this.equations !== null; // (nothing is said of simplifying where it is not asked for)
    this.button.hidden = !this.equations || (this.isSimplifying ? isOver : this.total === 0);
    this.button.textContent = !this.isSimplifying || this.isStopped ? 'Simplify' : 'Stop';
    const done = this.total - this.waiting.length;
    this.status.textContent = !isSaid ? '' : isOver ? 'Simplified' : this.isStopped ? `${done} of ${this.total} simplified` : `Simplifying, ${done} of ${this.total}`;
    // A screen reader is told the beginning and the end, and not each entry
    const said = !isSaid ? '' : isOver ? 'The equations of motion are simplified.' : this.isStopped ? `Stopped, with ${done} of ${this.total} entries simplified.` : 'The equations of motion are shown, and are being simplified.';
    if (this.said.textContent !== said) this.said.textContent = said;
  }

  // Drawing

  /** The content of an entry: text that breaks over lines, and whether it is simplified yet */
  private inside(entry: Entry, key: string): (Node | string)[] {
    const result = written(entry, this.whole.has(key), () => {
      this.whole.add(key);
      this.replace(key);
    });
    if (!entry) return result;
    const note = !this.isSimplifying ? null : this.waiting.some((place) => keyOf(place) === key) ? 'not simplified yet' : this.refused.has(key) ? 'could not be simplified' : null;
    if (note) result.push(' ', html('small', 'state', note));
    return result;
  }

  private entry(entry: Entry, key: string): HTMLElement {
    const element = html('span', 'math entry', ...this.inside(entry, key));
    element.dataset.key = key;
    return element;
  }

  private get room(): number { return Math.max((this.content.clientWidth - 130) / 8.5, 20); }
  private isMatrix(matrix: Entry[][]): boolean { return matrix.length <= 12 && fits(matrix, this.room); }

  /** A matrix between brackets, or its entries one by one where they are long. [key] names an entry. */
  private matrix(symbol: string, matrix: Entry[][], isVector: boolean, key: (row: number, column: number) => string): Node[] {
    const plain = (entry: Entry | undefined) => entry?.[0] ?? '?';
    if (this.isMatrix(matrix)) {
      return [table(bold(symbol), matrix.map((row, i) => row.map((entry, j) => this.entry(entry, key(i, j)))), symbol, matrix)];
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
      return equation(left, this.entry(entry, key(i, j)), name, () => `${name} = ${plain(matrix[i]![j])}`);
    });
    if (hasZeros) result.push(html('p', 'words', 'The other entries are zero.'));
    return result;
  }

  /** Draws one entry again, if the rest can stay as it is */
  private replace(key: string): void {
    const equations = this.shown;
    if (!equations) return;
    if (!this.element.clientWidth) return void (this.isStale = true);
    if (this.arrange() !== this.arrangement) return this.draw();
    const { kindiffdict, mass_matrix, forcing } = equations;
    const [row = 0, column = 0] = key.slice(1).split(',').map(Number);
    const entry = key[0] === 'q' ? this.pair(kindiffdict[row]!) : key[0] === 'F' ? forcing[row]![0]! : mass_matrix[row]![column]!;
    inPlace(this.report, () => {
      for (const element of this.content.querySelectorAll<HTMLElement>(`[data-key="${key}"]`)) element.replaceChildren(...this.inside(entry, key));
    });
  }
  private pair([, value]: [string, string]): Entry { return [value, value]; }

  /** What decides how the page is arranged: which are matrices */
  private arrange(): string {
    const { shown: equations, speeds } = this;
    return equations ? JSON.stringify([this.isMatrix(equations.mass_matrix), this.isMatrix(equations.forcing), lines(equations.mass_matrix).lines.length, speeds !== null]) : '';
  }

  private draw(): void {
    const { shown: equations, speeds, element } = this;
    this.empty.hidden = equations !== null;
    if (!equations) {
      this.arrangement = '';
      this.content.replaceChildren();
      return;
    }
    this.isStale = !element.clientWidth;
    if (this.isStale) return;
    const section = (title: string, ...children: Node[]) => html('section', '', html('h3', '', title), ...children);
    const words = (...children: (Node | string)[]) => html('p', 'words', ...children);
    // The whole of it first: M s' = F
    const sections: Node[] = [html('p', 'equation whole', html('span', 'math', html('b', '', 'M'), ' ', html('b', '', 's'), '′ = ', html('b', '', 'F')))];
    if (equations.kindiffdict.length) {
      sections.push(section('Kinematic Equations', words('The derivatives with respect to time of the generalized coordinates ', bold('q'), ' are'),
        ...equations.kindiffdict.map((pair, i) => equation(formula(pair[0]), this.entry(this.pair(pair), `q${i}`), 'the equation', () => equations.kindiffdict[i]!.join(' = ')))));
    }
    // Two equal entries have one name, that of the upper one
    const mirrored = (i: number, j: number) => (j < i && equations.mass_matrix[i]![j]?.[1] === equations.mass_matrix[j]?.[i]?.[1] ? `M${j},${i}` : `M${i},${j}`);
    sections.push(section('Mass Matrix', words('The left hand side of the equations is formed by multiplying the mass matrix ', bold('M'), ' by the derivatives with respect to time of the generalized speeds ', bold('s'), ', where'),
      ...this.matrix('M', equations.mass_matrix, false, mirrored),
      ...(speeds ? [words('and'), ...this.matrix('s', speeds.map((speed) => [speed]), true, (i) => `s${i}`)] : [])));
    sections.push(section('Forcing', words('The right hand side of the equations is the forcing vector ', bold('F'), ', where'), ...this.matrix('F', equations.forcing, true, (i) => `F${i}`)));
    this.arrangement = this.arrange();
    inPlace(this.report, () => this.content.replaceChildren(...sections));
  }
}
