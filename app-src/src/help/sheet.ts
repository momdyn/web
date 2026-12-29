// The Help sheet, as that of the phone apps: links to the website (the documentation and the two tutorials), then the help of every kind of
// component, in the five groups of the editor. A group opens the list of its components, and a component its help, each coming in from the end.
import { type PageName, PAGES } from '../editor/pages';
import { html } from '../report/writing';
import { setIcon } from '../ui/icons';

/** The pages of the website, which this app is a part of */
export const LINKS = [
  ['Documentation Site', '../docs/'],
  ['Pendulum Tutorial', '../docs/tutorials/pendulum/'],
  ['Oscillator Tutorial', '../docs/tutorials/oscillator/'],
] as const;

const GROUPS: PageName[] = ['classic', 'joints', 'bodies', 'loads', 'sensors'];

/** Where the help is: its first page, the components of a group, or the help of one */
interface Place { group?: PageName; kind?: string }

const icon = (name: string, className = 'icon') => {
  const picture = html('span', className);
  setIcon(picture, name);
  return picture;
};

export class HelpSheet {
  private place: Place = {};
  private readonly content: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly back: HTMLButtonElement;

  /** [read] gives the help of a kind of component, which is the documentation of the Python library, or null if it has none */
  constructor(element: HTMLElement, private readonly close: () => void, private readonly read: (kind: string) => Promise<Node[] | null>) {
    this.content = element.querySelector<HTMLElement>('#guide-page')!;
    this.heading = element.querySelector<HTMLElement>('#guide-title')!;
    this.back = element.querySelector<HTMLButtonElement>('#guide-back')!;
    this.back.addEventListener('click', () => this.up());
  }

  /** From the first page */
  reset(): void { this.show({}); }

  private up(): void {
    const { group, kind } = this.place;
    if (!group) return this.close();
    this.show(kind ? { group } : {}, -1);
    this.content.querySelector<HTMLElement>(`[data-to="${kind ?? group}"]`)?.focus();
  }

  /** [from]: the side that the page comes in from: 1 from the end, -1 from the start */
  private show(place: Place, from = 0): void {
    this.place = place;
    const { group, kind } = place;
    this.heading.textContent = kind ?? (group ? PAGES[group].title : 'Help');
    const label = group ? 'Back' : 'Close help';
    setIcon(this.back, group ? 'arrow_back' : 'close');
    this.back.title = label;
    this.back.setAttribute('aria-label', label);
    if (kind) this.component(kind);
    else if (group) this.content.replaceChildren(this.card(PAGES[group].kinds!.map((each) => this.row(each, PAGES[group].icon!, () => this.show({ group, kind: each }, 1)))));
    else this.content.replaceChildren(...this.first());
    this.content.scrollTop = 0;
    if (!from) return;
    this.heading.focus({ preventScroll: true });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.content.animate([{ translate: `${from * 30}% 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 250, easing: 'ease-out' });
  }

  private first(): HTMLElement[] {
    const links = LINKS.map(([name, href]) => {
      const link = html('a', 'row', html('span', '', name), icon('open_in_new', 'icon end'));
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener';
      return html('li', 'plain', link);
    });
    const groups = GROUPS.map((group) => this.row(PAGES[group].title, PAGES[group].icon!, () => this.show({ group }, 1), group));
    return [html('p', 'guide-intro', 'Getting started using MOMDYN'), html('h3', '', 'Online'), this.card(links), html('h3', '', 'In-App'), this.card(groups)];
  }

  private card(rows: HTMLElement[]): HTMLElement { return html('ul', 'card', ...rows); }

  private row(title: string, picture: string, press: () => void, to = title): HTMLElement {
    const button = html('button', 'row', icon(picture), html('span', '', title), icon('chevron_right', 'icon end'));
    button.type = 'button';
    button.dataset.to = to;
    button.addEventListener('click', press);
    return html('li', '', button);
  }

  private component(kind: string): void {
    const place = this.place;
    const text = html('div', 'guide-text', html('p', '', 'Loading…'));
    this.content.replaceChildren(text);
    void this.read(kind).then(
      (nodes) => nodes ?? [html('p', '', 'There is no help for this component yet.')],
      (error: unknown) => [html('p', '', error instanceof Error ? error.message : 'The help could not be loaded.')],
    ).then((nodes) => { if (this.place === place) text.replaceChildren(...nodes); });
  }
}
