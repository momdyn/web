// The editor: a menu, and a page for each of its entries. It is a panel beside the content on a very wide window, and in its place on others,
// where the title bar of the app has its title and the way back. Names and summaries come from models, so they are only ever text.
import type { Definition } from '../examples';
import type { Keys, Row } from '../engine/momdyn';
import { html } from '../report/writing';
import { setIcon } from '../ui/icons';
import { MESH, type PageName, PAGES, pageOf } from './pages';

/** A form that is shown as a page. It says itself when it is done, and is told when it is left another way. */
export interface FormPage { readonly element: HTMLElement; readonly kind: string; readonly title: string; readonly subtitle: string; focus(): void; leave(): void; refuse(reason: string): void }

export interface Host {
  /** The model that is open, with the keys that the engine gave its components, if it knows them */
  model(): { definition: Definition; keys?: Keys };
  rows(definition: Definition, kind: string, keys?: Keys): Row[];
  /** Makes the form for a new component, or for the one with a [name]. [done]: it was closed by its own buttons. */
  form(kind: string, name: string | null, done: () => void): FormPage;
  remove(kind: string, name: string): Promise<void>;
  /** A message for the user */
  say(text: string): void;
  /** The other pages, which are not lists of components */
  page(name: 'settings' | 'export'): HTMLElement | null;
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

export class EditorPanel {
  private page: PageName = 'menu';
  private form: FormPage | null = null;
  private formKind = '';
  private readonly closed = new Map<string, boolean>(); // the cards that the user opened or closed
  private readonly content: HTMLElement;

  /** [askToDelete] asks the user, and says whether it was confirmed */
  constructor(private readonly element: HTMLElement, private readonly host: Host, private readonly askToDelete: (name: string) => Promise<boolean>) {
    this.content = element.querySelector<HTMLElement>('#editor-page')!;
  }

  get isOpen(): boolean { return !this.element.hidden; }
  get title(): string { return this.form?.title ?? PAGES[this.page].title; }
  get subtitle(): string { return this.form?.subtitle ?? ''; }
  /** Whether there is a page before this one, besides closing the editor */
  get hasBack(): boolean { return this.page !== 'menu'; }

  open(): void {
    if (this.isOpen) return;
    this.element.hidden = false;
    this.show('menu');
  }
  close(): void {
    if (!this.isOpen) return;
    this.leaveForm();
    this.page = 'menu';
    this.element.hidden = true;
    this.content.replaceChildren();
    this.host.onChange();
  }
  /** To the page before: from a form to the page of its kind, from a page to the menu, and from there out of the editor */
  back(): void {
    if (this.page === 'menu') return this.close();
    const from = this.page;
    const kind = this.form?.kind;
    this.show(kind ? pageOf(kind) : 'menu');
    this.focus(kind ? `[data-new="${kind}"]` : `[data-page-name="${from}"]`);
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
    this.leaveForm();
    this.page = page;
    this.draw(true);
    this.host.onChange();
    this.host.focusTitle();
  }

  private openForm(kind: string, name: string | null): void {
    this.leaveForm();
    this.page = 'form';
    this.formKind = kind;
    this.form = this.host.form(kind, name, () => {
      this.form = null;
      this.show(pageOf(kind));
      this.focus(`[data-new="${kind}"]`);
    });
    this.content.replaceChildren(this.form.element);
    this.content.scrollTop = 0;
    this.host.onChange();
    // (on a phone, the keyboard would come up over the form)
    if (matchMedia('(pointer: coarse)').matches) this.host.focusTitle(); else this.form.focus();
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
    } else if (this.page === 'settings' || this.page === 'export') {
      this.content.replaceChildren(...[this.host.page(this.page)].filter((page) => page !== null));
    } else this.content.replaceChildren(...this.menu());
    this.content.scrollTop = fromTop ? 0 : scrollTop;
  }

  private menu(): HTMLElement[] {
    return (['Controls', 'Components'] as const).flatMap((group) => {
      const list = html('ul', 'editor-menu');
      for (const [name, { title, icon, group: of }] of Object.entries(PAGES)) {
        if (of !== group || ((name === 'settings' || name === 'export') && !this.host.page(name))) continue;
        const row = button('row', icon!, title, html('span', '', title));
        row.dataset.pageName = name;
        row.addEventListener('click', () => this.show(name as PageName));
        list.append(html('li', '', row));
      }
      return list.childElementCount ? [html('section', '', html('h3', '', group), list)] : [];
    });
  }

  /** One kind of component: how many there are, a button for a new one, and the list, which opens and closes */
  private card(kind: string, rows: Row[]): HTMLElement {
    const list = html('ul', 'components');
    const isClosed = () => this.closed.get(kind) ?? rows.length === 0;
    const chevron = html('span', 'icon chevron');
    setIcon(chevron, 'expand_more');
    const title = button('card-title', null, '', html('span', '', `${kind} (${rows.length})`), chevron);
    const toggle = () => {
      list.hidden = isClosed();
      title.setAttribute('aria-expanded', String(!list.hidden));
    };
    title.addEventListener('click', () => { this.closed.set(kind, !isClosed()); toggle(); });
    const add = button('icon-button', 'add', `New ${kind}`);
    add.dataset.new = kind;
    add.addEventListener('click', () => this.openForm(kind, null));

    if (!rows.length) list.append(html('li', 'none', 'None yet. Press + to add one.'));
    for (const { name, summary } of rows) {
      const row = button('component', null, '', html('strong', '', name), ...(summary ? [html('small', '', summary)] : []));
      row.addEventListener('click', () => { if (kind === MESH) this.host.say('Mesh bodies cannot be edited here yet.'); else this.openForm(kind, name); });
      const edit = button('icon-button', 'edit', `Edit ${name}`);
      edit.addEventListener('click', () => this.openForm(kind, name));
      const remove = button('icon-button', 'delete', `Delete ${name}`);
      remove.addEventListener('click', async () => {
        if (!await this.askToDelete(name)) return remove.focus();
        await this.host.remove(kind, name);
        this.focus(`[data-new="${kind}"]`);
      });
      list.append(html('li', '', row, ...(kind === MESH ? [] : [edit]), remove));
    }
    toggle();
    const heading = html('h3', '', title);
    return html('section', 'card kind', html('div', 'card-head', heading, ...(kind === MESH ? [] : [add])), list);
  }
}
