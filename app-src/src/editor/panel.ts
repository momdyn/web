// The editor: a menu, and a page for each of its entries. It is a panel beside the content on a very wide window, and in its place on others,
// where the title bar of the app has its title and the way back. Names and summaries come from models, so they are only ever text.
import type { Definition } from '../examples';
import type { Keys, Row } from '../engine/momdyn';
import { html } from '../report/writing';
import { setIcon } from '../ui/icons';
import { MESH, type PageName, PAGES, pageOf } from './pages';
import { withActions } from './swipe';

/** A form that is shown as a page. It says itself when it is done, and is told when it is left another way. */
export interface FormPage { readonly element: HTMLElement; readonly kind: string; readonly title: string; readonly subtitle: string; focus(): void; leave(): void; refuse(reason: string): void;
  /** Gives the form a button to delete what it edits. [run] is told what to do if the user says no. */
  offerDelete(run: (stay: () => void) => void): void;
  /** Closes the form without its changes */
  cancel(): void }

export interface Host {
  /** The model that is open, with the keys that the engine gave its components, if it knows them */
  model(): { definition: Definition; keys?: Keys };
  rows(definition: Definition, kind: string, keys?: Keys): Row[];
  /** Makes the form for a new component, or for the one with a [name]. [done]: it was closed by its own buttons. */
  form(kind: string, name: string | null, done: () => void): FormPage;
  remove(kind: string, name: string): Promise<void>;
  /** A message for the user */
  say(text: string): void;
  /** The form of the settings of the model */
  settings(done: () => void): FormPage;
  /** The page with what can be downloaded */
  exports(): HTMLElement;
  hasHelp(kind: string): boolean;
  help(kind: string): void;
  /** What is probably not meant in the model */
  warnings(): string[];
  /** The panel was opened or closed, or shows another page */
  onChange(): void;
  /** Puts the focus on the title of the page, for the keyboard and a screen reader */
  focusTitle(): void;
}

function button(className: string, icon: string | null, label: string, ...children: (Node | string)[]): HTMLButtonElement {
  const element = html('button', className);
  element.type = 'button';
  if (icon) {
    const picture = html('span', 'icon');
    setIcon(picture, icon);
    element.append(picture);
  }
  if (children.length) element.append(...children);
  else { element.title = label; element.setAttribute('aria-label', label); }
  return element;
}

/** One of the actions of a row: an icon over its word. Its label says what it acts on, too. */
function actionButton(className: string, icon: string, word: string, name: string): HTMLButtonElement {
  const element = button(className, icon, '', html('small', '', word));
  element.title = `${word} ${name}`;
  element.setAttribute('aria-label', element.title);
  return element;
}

/** The milliseconds that a panel or page slides for, as in the styles */
const SLIDE = 250;

export class EditorPanel {
  private page: PageName = 'menu';
  private form: FormPage | null = null;
  private formKind = '';
  private depth = 0; // of the page that is shown: the menu, a page, a form
  private readonly closed = new Map<string, boolean>(); // the cards that the user opened or closed
  private readonly content: HTMLElement;

  /** [askToDelete] asks the user, and says whether it was confirmed */
  constructor(private readonly element: HTMLElement, private readonly host: Host, private readonly askToDelete: (name: string) => Promise<boolean>) {
    this.content = element.querySelector<HTMLElement>('#editor-page')!;
  }

  get hasForm(): boolean { return this.form !== null; }
  get isOpen(): boolean { return !this.element.hidden; }
  get title(): string { return this.form?.title ?? PAGES[this.page].title; }
  get subtitle(): string { return this.form?.subtitle ?? ''; }
  /** Whether there is a page before this one, besides closing the editor */
  get hasBack(): boolean { return this.page !== 'menu'; }

  open(): void {
    if (this.isOpen) return;
    this.element.hidden = false;
    this.depth = 0; // (the panel slides in, not its page)
    this.show('menu');
  }
  close(): void {
    if (!this.isOpen) return;
    this.leaveForm();
    this.page = 'menu';
    this.element.hidden = true;
    this.host.onChange();
    // (its page is still seen while the panel slides out)
    setTimeout(() => { if (!this.isOpen) this.content.replaceChildren(); }, SLIDE);
  }
  /** To the page before: from a form to the page of its kind, from a page to the menu, and from there out of the editor */
  back(): void {
    if (this.page === 'menu') return this.close();
    const from = this.page;
    const kind = this.form?.kind;
    this.show(kind ? pageOf(kind) : 'menu');
    this.focus(kind === 'Settings' ? '[data-page-name=settings]' : kind ? `[data-new="${kind}"]` : `[data-page-name="${from}"]`);
  }
  private focus(selector: string): void { this.content.querySelector<HTMLElement>(selector)?.focus(); }

  /** The model was changed, or another one was opened */
  refresh(isOther = false): void {
    if (isOther) {
      this.closed.clear();
      this.form = null; // (whoever opened the model has left the form)
      if (this.page === 'form') this.page = pageOf(this.formKind);
    }
    if (!this.isOpen || this.page === 'form') return;
    this.draw(isOther);
    if (isOther) this.host.onChange();
  }
  /** Shows in the open form why the model could not be made. False if there is none. */
  refuse(reason: string): boolean {
    this.form?.refuse(reason);
    return this.form !== null;
  }
  /** Leaves an open form, which keeps what it changed */
  leaveForm(): void {
    const form = this.form;
    this.form = null;
    form?.leave();
  }

  show(page: PageName): void {
    if (page === 'settings') return this.showForm('Settings', (done) => this.host.settings(done), '[data-page-name=settings]');
    this.leaveForm();
    this.page = page;
    this.draw(true);
    this.host.onChange();
    this.slide(page === 'menu' ? 0 : 1);
    this.host.focusTitle();
  }

  /** Opens the panel at the form of a component, as from the diagram */
  editComponent(kind: string, name: string): void {
    this.open();
    this.show(pageOf(kind));
    this.openForm(kind, name);
  }

  private openForm(kind: string, name: string | null): void {
    this.showForm(kind, (done) => this.host.form(kind, name, done), `[data-new="${kind}"]`);
    const form = this.form;
    if (name === null || !form) return;
    form.offerDelete((stay) => void this.delete(kind, name, stay, () => form.cancel()));
  }
  /** [after]: what has the focus when the form is closed */
  private showForm(kind: string, make: (done: () => void) => FormPage, after: string): void {
    this.leaveForm();
    this.page = 'form';
    this.formKind = kind;
    this.form = make(() => {
      this.form = null;
      this.show(pageOf(kind));
      this.focus(after);
    });
    this.content.replaceChildren(this.form.element);
    this.content.scrollTop = 0;
    this.host.onChange();
    this.slide(2);
    // (on a phone, the keyboard would come up over the form)
    if (matchMedia('(pointer: coarse)').matches) this.host.focusTitle(); else this.form.focus();
  }

  /** A page comes in from the side that it is on: further in from the right, and on the way back from the left */
  private slide(depth: number): void {
    const from = Math.sign(depth - this.depth);
    this.depth = depth;
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.content.animate([{ translate: `${from * 30}% 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: SLIDE, easing: 'ease-out' });
  }

  private draw(fromTop: boolean): void {
    const { scrollTop } = this.content;
    const { kinds } = PAGES[this.page];
    if (kinds) {
      const { definition, keys } = this.host.model();
      this.content.replaceChildren(...kinds.flatMap((kind) => {
        const rows = this.host.rows(definition, kind, keys);
        return kind === MESH && !rows.length ? [] : [this.card(kind, rows)];
      }));
    } else this.content.replaceChildren(...(this.page === 'export' ? [this.host.exports()] : this.menu()));
    if (this.page !== 'export') this.content.prepend(...this.host.warnings().map((text) => {
      const icon = html('span', 'icon');
      setIcon(icon, 'warning');
      return html('p', 'warning', icon, html('span', '', text));
    }));
    this.content.scrollTop = fromTop ? 0 : scrollTop;
  }

  private menu(): HTMLElement[] {
    return (['Controls', 'Components'] as const).map((group) => {
      const list = html('ul', 'editor-menu');
      for (const [name, { title, icon, group: of }] of Object.entries(PAGES)) {
        if (of !== group) continue;
        const row = button('row', icon!, title, html('span', '', title));
        row.dataset.pageName = name;
        row.addEventListener('click', () => this.show(name as PageName));
        list.append(html('li', '', row));
      }
      return html('section', '', html('h3', '', group), list);
    });
  }

  /** One kind of component: how many there are, and the list, which opens and closes, with a line for a new one at its end */
  private card(kind: string, rows: Row[]): HTMLElement {
    const list = html('ul', 'components');
    list.id = `kind-${kind.replaceAll(' ', '-')}`;
    const isClosed = () => this.closed.get(kind) ?? rows.length === 0;
    const chevron = html('span', 'icon chevron');
    setIcon(chevron, 'expand_more');
    const hasHelp = kind !== MESH && this.host.hasHelp(kind);
    const count = rows.length ? [html('sup', 'count', String(rows.length))] : [];
    const title = button('card-title', null, '', html('span', 'kind-name', kind, ...count), chevron);
    title.setAttribute('aria-controls', list.id);
    const fold = html('div', 'fold', list);
    const toggle = () => {
      fold.classList.toggle('shut', isClosed());
      title.setAttribute('aria-expanded', String(!isClosed()));
    };
    title.addEventListener('click', () => { this.closed.set(kind, !isClosed()); toggle(); });

    const help = button('icon-button help', 'info', `Help on ${kind}`);
    help.addEventListener('click', () => this.host.help(kind));

    for (const { name, summary } of rows) list.append(this.componentRow(kind, name, summary));
    if (kind !== MESH) {
      const add = button('new', 'add', '', html('span', '', `New ${kind}`));
      add.dataset.new = kind;
      add.addEventListener('click', () => this.openForm(kind, null));
      list.append(html('li', '', add));
    }
    toggle();
    return html('section', hasHelp ? 'card kind has-help' : 'card kind', html('div', 'card-head', html('h3', '', title), ...(hasHelp ? [help] : [])), fold);
  }

  /** A press edits a component. Its actions are behind it, see `withActions`. */
  private componentRow(kind: string, name: string, summary: string): HTMLElement {
    const row = button('component', null, '', html('strong', '', name), ...(summary ? [html('small', '', summary)] : []));
    const edit = () => { if (kind === MESH) this.host.say('Mesh bodies cannot be edited here yet.'); else this.openForm(kind, name); };
    row.addEventListener('click', edit);
    const actions = html('div', 'actions');
    if (kind !== MESH) {
      const action = actionButton('edit', 'edit', 'Edit', name);
      action.addEventListener('click', edit);
      actions.append(action);
    }
    const remove = actionButton('delete', 'delete', 'Delete', name);
    remove.addEventListener('click', () => void this.delete(kind, name, () => remove.focus()));
    actions.append(remove);
    row.addEventListener('keydown', (event) => { if (event.key === 'Delete') void this.delete(kind, name, () => row.focus()); });
    const item = html('li', '', row, actions); // (the actions after their row, as Tab goes)
    withActions(item, row, actions);
    return item;
  }

  /** Asks first. [stay]: what to do if the user says no. [leave]: what goes before the component does. */
  private async delete(kind: string, name: string, stay: () => void, leave?: () => void): Promise<void> {
    if (!await this.askToDelete(name)) return stay();
    leave?.();
    this.closed.set(kind, false); // (the last one of its kind leaves its list open)
    await this.host.remove(kind, name);
    this.focus(`[data-new="${kind}"]`);
  }
}
