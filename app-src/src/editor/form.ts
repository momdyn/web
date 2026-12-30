// The form of a component as a page of the editor. What is typed is made to the model after a pause, and the diagram follows. Done keeps it as
// one change, and so does leaving the form; Cancel takes it back.
import type { Arguments, Field, FieldEditor, Section } from '../engine/momdyn';
import { html } from '../report/writing';
import { setIcon } from '../ui/icons';
import { formTitle } from './pages';
import type { FormPage } from './panel';
import { changedValues, shown } from './values';

const PAUSE = 400;

export interface FormHost {
  /** The fields as the form opens */
  fields: Field[];
  sections(texts: Record<string, string>): Section[];
  names(of: string): string[];
  /** What can be typed for the rate that a speed is equal to, which only the engine knows */
  speedChoices(): Promise<string[]>;
  colors(): { name: string; hex: string }[];
  optionTitle(key: string, value: string): string;
  /** Whether nothing is made before the form is closed */
  waits?: boolean;
  /** Makes what the form says now. Gives why it cannot be made. */
  apply(values: Arguments): string | null;
  /** Resolves when the engine has looked at the last change: null, or why it refused it */
  checked(): Promise<string | null>;
  commit(): void;
  cancel(): void;
  /** Texts that a new component starts with, besides those of its fields */
  preset?: Record<string, string>;
  /** A part of the form that is not made of its fields, and reads and changes them */
  extra?(texts: { get(key: string): string; put(values: Record<string, string>): void }): { element: HTMLElement; changed(key: string): void };
}

let count = 0; // for ids

export class ComponentForm implements FormPage {
  readonly element = html('form', 'form');
  readonly title: string;
  readonly subtitle: string;
  private readonly opened = new Map<string, string>();
  private readonly texts = new Map<string, string>();
  private readonly inputs = new Map<string, HTMLElement>();
  private readonly labels = new Map<string, HTMLElement>();
  private readonly setters = new Map<string, (text: string) => void>();
  private readonly open = new Map<string, boolean>();
  private readonly body = html('div', 'form-body');
  private readonly refusal = html('p', 'refusal');
  private readonly finishing = html('button', 'filled-button', 'Done');
  private structure = '';
  private made = '{}';
  private pause = 0;
  private isOver = false;
  private isTouched = false;
  private typedIn = ''; // the field that was changed last
  private extra: ReturnType<NonNullable<FormHost['extra']>> | null = null;

  /** [name]: of the component that is edited, or null for a new one. The settings are a form without either. */
  constructor(readonly kind: string, name: string | null | undefined, private readonly host: FormHost, private readonly done: () => void) {
    this.title = formTitle(kind);
    this.subtitle = name === undefined ? '' : name === null ? 'New' : `Edit ${name}`;
    for (const field of host.fields) {
      this.opened.set(field.key, shown(field));
      this.texts.set(field.key, shown(field));
      this.inputs.set(field.key, this.input(field));
    }
    this.refusal.setAttribute('role', 'status');
    const cancel = html('button', 'text-button', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.cancel());
    this.finishing.type = 'submit';
    this.element.noValidate = true;
    this.element.append(this.body, html('div', 'form-foot', this.refusal, html('div', 'dialog-buttons', cancel, this.finishing)));
    this.element.addEventListener('submit', (event) => { event.preventDefault(); void this.finish(); });
    this.element.setAttribute('aria-label', this.title);
    if (name === null && host.preset) for (const [key, text] of Object.entries(host.preset)) this.assign(key, text);
    this.extra = host.extra?.({ get: (key) => this.texts.get(key) ?? '', put: (values) => this.put(values) }) ?? null;
    if (this.extra) this.element.prepend(this.extra.element);
    this.arrange();
    if (name === null) { // a new one is there at once
      this.made = JSON.stringify(this.values);
      this.tell(host.apply(this.values));
      if (this.refusal.textContent) this.made = '';
    }
  }

  focus(): void { this.body.querySelector<HTMLElement>('input, select')?.focus({ preventScroll: true }); }

  /** The engine refused what was typed last */
  refuse(reason: string): void {
    this.made = ''; // (so that Done asks again)
    this.tell(reason);
  }

  private tell(reason: string | null): void {
    if (this.refusal.textContent !== (reason ?? '')) this.refusal.textContent = reason ?? '';
    // What a new component still lacks is a hint, and not an error, before anything was typed. Done can be pressed all the same: it may have
    // been completed within the pause.
    this.refusal.classList.toggle('hint', !this.isTouched);
    this.finishing.classList.toggle('unready', reason !== null);
    if (reason !== null && this.isTouched) this.uncover();
  }

  /** The reason takes room at the foot: the field that it is about is kept in view above it */
  private uncover(): void {
    const field = this.inputs.get(this.typedIn);
    const foot = this.refusal.parentElement;
    if (!field?.isConnected || !foot) return;
    field.style.scrollMarginBottom = `${foot.offsetHeight + 8}px`;
    field.scrollIntoView({ block: 'nearest' });
  }

  private get values(): Arguments { return changedValues(this.opened, this.texts); }

  private assign(key: string, text: string): void {
    this.texts.set(key, text);
    this.setters.get(key)?.(text);
  }
  /** Changes several fields at once, and makes that soon */
  private put(values: Record<string, string>): void {
    for (const [key, text] of Object.entries(values)) this.assign(key, text);
    this.isTouched = true;
    this.arrange();
    this.schedule();
    this.extra?.changed('');
  }
  private schedule(): void {
    clearTimeout(this.pause);
    if (!this.host.waits) this.pause = window.setTimeout(() => this.make(), PAUSE);
  }

  private set(key: string, text: string): void {
    if (this.texts.get(key) === text) return;
    this.texts.set(key, text);
    this.isTouched = true;
    this.typedIn = key;
    // Attached to something else, a component is where that is until the user says otherwise
    if (key === 'parent' && this.texts.has('point')) {
      this.texts.set('point', '');
      this.setters.get('point')?.('');
    }
    this.arrange();
    this.schedule();
    this.extra?.changed(key);
  }

  /** Makes what was typed to the model */
  private make(): string | null {
    clearTimeout(this.pause);
    const values = this.values;
    const now = JSON.stringify(values);
    if (now === this.made) return null;
    this.made = now;
    const reason = this.host.apply(values);
    if (reason) this.made = ''; // (so that Done asks again)
    this.tell(reason);
    return reason;
  }

  private async finish(): Promise<void> {
    this.isTouched = true;
    const reason = this.make() ?? await this.host.checked();
    if (this.isOver) return;
    if (reason) return this.tell(reason);
    this.isOver = true;
    this.host.commit();
    this.done();
  }
  offerDelete(run: (stay: () => void) => void): void {
    const button = html('button', 'text-button delete-component', 'Delete');
    button.type = 'button';
    button.addEventListener('click', () => run(() => button.focus()));
    this.element.querySelector('.dialog-buttons')!.prepend(button);
  }
  cancel(): void {
    this.isOver = true;
    clearTimeout(this.pause);
    this.host.cancel();
    this.done();
  }
  leave(): void {
    if (this.isOver) return;
    this.make();
    this.isOver = true;
    this.host.commit();
  }

  /** Puts the fields in their sections. Their titles follow what is chosen, such as the axis of a joint. */
  private arrange(): void {
    const sections = this.host.sections(Object.fromEntries(this.texts));
    const structure = JSON.stringify(sections.map(({ kind, index, title, isCollapsible, fields }) => [kind, index, title, isCollapsible, fields]));
    if (structure === this.structure) return;
    this.structure = structure;
    const focused = document.activeElement;
    this.body.replaceChildren(...sections.map((section) => this.section(section)));
    if (focused instanceof HTMLElement && this.body.contains(focused)) focused.focus({ preventScroll: true });
  }

  private section({ kind, index, title, hasValues, isCollapsible, fields }: Section): HTMLElement {
    const id = `form-${++count}`;
    const content = html('div', 'fields');
    content.id = id;
    if (kind === 'origin') content.append(html('p', 'words', 'Offset and rotation from the parent. Lengths are in meters and angles are in radians.'));
    for (const { key, title: label } of fields) {
      const input = this.inputs.get(key);
      if (!input) continue;
      this.labels.get(key)!.textContent = label;
      content.append(input);
    }
    const element = html('section', '');
    if (title !== null) {
      const heading = html('h3', 'form-title');
      if (isCollapsible) {
        const name = `${kind}${index ?? ''}`;
        const isOpen = () => this.open.get(name) ?? this.open.set(name, hasValues).get(name)!;
        const chevron = html('span', 'icon chevron');
        setIcon(chevron, 'expand_more');
        const toggle = html('button', '', html('span', '', title), chevron);
        toggle.type = 'button';
        toggle.setAttribute('aria-controls', id);
        const show = () => {
          content.hidden = !isOpen();
          toggle.setAttribute('aria-expanded', String(isOpen()));
        };
        toggle.addEventListener('click', () => { this.open.set(name, !isOpen()); show(); });
        show();
        heading.append(toggle);
      } else heading.append(title);
      element.append(heading);
    }
    element.append(content);
    return element;
  }

  // The inputs. Names and texts come from models, so they are only ever values and text.

  private input({ key, editor }: Field): HTMLElement {
    const id = `field-${++count}`;
    const label = html('label', '');
    label.htmlFor = id;
    this.labels.set(key, label);
    const text = this.texts.get(key)!;
    const control = this.control(key, editor, text);
    control.id = id;
    control.dataset.key = key;
    if (editor.kind === 'switch') return html('div', 'field switch', label, control);
    const extra: Node[] = [];
    if (control instanceof HTMLInputElement && control.dataset.list) {
      const list = html('datalist');
      list.id = `${id}-list`;
      control.setAttribute('list', list.id);
      const fill = (names: string[]) => list.replaceChildren(...names.map((name) => Object.assign(html('option'), { value: name })));
      if (control.dataset.list === 'equates_to') void this.host.speedChoices().then(fill, () => {});
      else fill(this.host.names(control.dataset.list));
      extra.push(list);
    }
    if (editor.kind === 'color') {
      const swatch = html('span', 'swatch');
      const colors = new Map(this.host.colors().map(({ name, hex }) => [name, hex]));
      const paint = () => { swatch.style.background = colors.get((control as HTMLSelectElement).value) ?? 'none'; };
      control.addEventListener('change', paint);
      paint();
      extra.push(swatch);
    }
    return html('div', `field ${editor.kind}`, label, control, ...extra);
  }

  private control(key: string, editor: FieldEditor, text: string): HTMLInputElement | HTMLSelectElement {
    if (editor.kind === 'switch') {
      const box = html('input');
      box.type = 'checkbox';
      box.setAttribute('role', 'switch');
      box.checked = /^true$/i.test(text);
      box.addEventListener('change', () => this.set(key, box.checked ? 'True' : 'False'));
      return box;
    }
    const isChosen = editor.kind === 'choices' || editor.kind === 'color' || (editor.kind === 'names' && editor.of !== 'Symbol' && editor.of !== 'equates_to');
    if (isChosen) {
      const select = html('select');
      const names = editor.kind === 'choices' ? editor.choices : editor.kind === 'color' ? this.host.colors().map(({ name }) => name) : this.host.names((editor as { of: string }).of);
      // What the model has is there too, and nothing, where the form opened with nothing or can go back to it
      const all = [...new Set([...(key === 'point' || text === '' ? [''] : []), ...names, text])];
      select.append(...all.map((value) => Object.assign(html('option', '', this.host.optionTitle(key, value)), { value })));
      select.value = text;
      select.addEventListener('change', () => this.set(key, select.value));
      this.setters.set(key, (value) => { select.value = value; });
      return select;
    }
    const input = html(key === 'model_description' ? 'textarea' : 'input') as HTMLInputElement;
    if (key !== 'model_description') input.type = 'text';
    input.value = text;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    if (editor.kind === 'number') input.dataset.list = 'Parameter';
    if (editor.kind === 'names') input.dataset.list = editor.of;
    input.addEventListener('input', () => this.set(key, input.value));
    this.setters.set(key, (value) => { input.value = value; });
    return input;
  }
}
