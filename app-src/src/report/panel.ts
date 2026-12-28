// The first five sections of the report: symbols, frames, points, bodies and loads. Each is asked for by itself, so that the worker is free
// between two of them, and shown when it is there.
import type { Requests } from '../engine/protocol';
import { type Entry, fits } from '../equations/equations';
import { formula, sentence, sentencePieces } from '../equations/formula';
import type { Definition } from '../examples';
import { shortNumber } from '../plots/curves';
import { bodyBlocks, type Block, frameBlocks, type Item, loadBlocks, type PartName, type Parts, pointBlocks, symbolBlocks, type Symbols, wordsOf } from './describe';
import { inPlace } from './place';
import { equation, html, table, written } from './writing';

export type SectionName = 'symbols' | PartName;
/** The order in which they are asked for: the frames can take long */
export const SECTIONS: SectionName[] = ['symbols', 'points', 'bodies', 'loads', 'frames'];
/** The characters of a row of a matrix above which its entries are written one by one, as nobody would read it by scrolling */
const WIDEST = 400;

type Ask = <N extends 'symbols' | 'report'>(name: N, given: Requests[N]['arguments']) => Promise<Requests[N]['result']>;

export class PartsPanel {
  private symbols: Symbols | null = null;
  private words = new Set<string>();
  private had = new Set<SectionName>();
  private opened = 0; // counts the models: what comes for an earlier one is dropped

  /** [report]: what scrolls. [onSymbols]: the speeds are known, which the equations need too. */
  constructor(private readonly report: HTMLElement, private readonly ask: Ask, private readonly onSymbols: (symbols: Symbols) => void) {}

  private part(name: SectionName, what: 'note' | 'content'): HTMLElement { return this.report.querySelector<HTMLElement>(`#${name}-${what}`)!; }

  private isEmpty = false;

  /** Another model was opened, or it is calculated again */
  reset(definition: Definition): void {
    this.opened += 1;
    this.had.clear();
    this.symbols = null;
    this.words = wordsOf(definition);
    this.isEmpty = !definition.components.length; // (of which nothing is wrong: there is just nothing yet)
    for (const name of SECTIONS) {
      this.part(name, 'content').replaceChildren();
      this.part(name, 'note').hidden = false;
    }
  }

  /** Says why the sections are empty that are */
  explain(text: string): void { for (const name of SECTIONS) if (!this.had.has(name)) this.say(name, text); }
  private say(name: SectionName, text: string): void { this.part(name, 'note').textContent = text; }

  /** Asks for the sections that are not there yet, while [isShown] */
  async fill(names: SectionName[], isShown: () => boolean): Promise<void> {
    const mine = this.opened;
    for (const name of names) {
      if (this.had.has(name) || !isShown()) continue;
      this.say(name, `The ${name} are being written.`);
      let blocks: Block[] = [];
      let nothing = `The model has no ${name}.`;
      try {
        blocks = await this.blocks(name, mine);
      } catch (error) {
        if (mine !== this.opened) return;
        const { kind, message } = error as { kind?: string; message: string };
        if (kind === 'stopped' || kind === 'gone') {
          this.say(name, `The ${name} are not written yet.`);
          return;
        }
        nothing = `There are no ${name}: ${message}`;
      }
      if (mine !== this.opened) return;
      this.had.add(name);
      if (name === 'symbols' && this.symbols?.refusal && !this.isEmpty) blocks.push({ key: 'symbols:refusal', title: 'Generalized Coordinates', items: [{ kind: 'text', text: `There are none: ${this.symbols.refusal}` }] });
      inPlace(this.report, () => {
        this.part(name, 'note').hidden = blocks.length > 0;
        this.say(name, nothing);
        this.part(name, 'content').replaceChildren(...blocks.map((block) => this.block(block)));
      });
    }
  }

  private async blocks(name: SectionName, mine: number): Promise<Block[]> {
    if (name === 'symbols') {
      const symbols = await this.ask('symbols', {});
      if (mine !== this.opened) return [];
      this.symbols = symbols;
      this.onSymbols(symbols);
      return symbolBlocks(symbols);
    }
    const part = await this.ask('report', { part: name });
    switch (name) {
      case 'frames': return frameBlocks(part as Parts['frames']);
      case 'points': return pointBlocks(part as Parts['points']);
      case 'bodies': return bodyBlocks(part as Parts['bodies']);
      case 'loads': return loadBlocks(part as Parts['loads'], this.symbols?.constants ?? [], Object.values(this.symbols?.states ?? {}).flat());
    }
  }

  // Drawing. The names and texts can come from a file, so they are only ever text.

  private block({ key, title, isGroup, items }: Block): HTMLElement {
    const isSymbols = key.startsWith('symbols:');
    const block = html('div', isGroup ? 'block group' : 'block', html(isGroup || isSymbols || /^(frames|points):/.test(key) ? 'h3' : 'h4', '', title), ...items.map((item) => this.item(item)));
    block.dataset.key = key;
    return block;
  }

  /** A sentence of the library, with subscripts for its symbols */
  private text(words: string): DocumentFragment {
    const fragment = document.createDocumentFragment();
    for (const { text, place } of sentencePieces(words, this.words)) fragment.append(place === 'line' ? text : html(place, '', text));
    return fragment;
  }

  private item(item: Item): HTMLElement {
    switch (item.kind) {
      case 'text': return html('p', 'words', this.text(item.text));
      case 'symbol': {
        const { symbol, isState, equals, value, about } = item;
        const math = (text: string) => html('span', 'math', formula(text));
        const line = html('p', 'words', math(symbol));
        if (isState) {
          line.append(html('span', 'math', '(t)'));
          if (equals) line.append(' = ', math(equals));
          line.append(', with initial value ', math(symbol), html('span', 'math', '(0)'), ` = ${shortNumber(value, true)}`, about ? ', is the ' : '');
        } else line.append(` = ${shortNumber(value, true)}`, about ? ' is the ' : '');
        if (about) line.append(sentence(about));
        if (!about.trimEnd().endsWith('.')) line.append('.');
        return line;
      }
      case 'equation': {
        const { symbol, of, label, right, value } = item;
        const left = html('span', '');
        if (label) left.append(html('span', 'label', symbol ? `${label}: ` : label));
        if (of !== undefined) left.append(html('b', '', symbol), html('sub', '', of));
        else if (symbol) left.append(formula(symbol));
        const name = of !== undefined ? `${symbol}_${of}` : symbol || label || '';
        const inside = html('span', 'math entry');
        const write = (isWhole: boolean): void => {
          const number = value === undefined ? null : shortNumber(value, true);
          const parts = right ? written(right, isWhole, () => write(true), this.words) : [];
          inside.replaceChildren(...parts, ...(number === null ? [] : [right ? ` = ${number}` : number]));
        };
        write(false);
        return equation(left, inside, name, () => `${name} = ${right?.[0] ?? value ?? ''}`);
      }
      case 'matrix': return this.matrix(item.symbol, item.of, item.rows);
    }
  }

  private matrix(symbol: string, of: string, rows: Entry[][]): HTMLElement {
    const name = (index = '') => html('span', 'math', html('b', '', symbol), html('sub', '', of), index);
    const cell = (entry: Entry) => {
      const inside = html('span', 'math entry');
      const write = (isWhole: boolean): void => inside.replaceChildren(...written(entry, isWhole, () => write(true), this.words));
      write(false);
      return inside;
    };
    if (fits(rows, WIDEST)) return table(name(), rows.map((row) => row.map(cell)), `${symbol}_${of}`, rows);
    return html('div', '', ...rows.flatMap((row, i) => row.map((entry, j) =>
      equation(name(`[${i + 1}, ${j + 1}]`), cell(entry), `${symbol}_${of}[${i + 1}, ${j + 1}]`, () => entry?.[0] ?? ''))));
  }
}
