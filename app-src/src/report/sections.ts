// The buttons at the right edge of the report: each goes to a section, and that of the section being read is marked.
import { setIcon } from '../ui/icons';
import { goTo, TITLE, watchScrolling } from './place';

const KEY = 'momdyn.section-buttons';
/** The sections, by their ids, with the icons of the phone apps */
const ICONS = { symbols: 'hdr_auto', frames: 'axis', points: 'circle', bodies: 'cube_outline', loads: 'hammer', equations: 'equal', plots: 'chart_bell_curve' };

/** The section that is read: the last one whose title has reached the top. [tops] are the distances of the titles from it. */
export const currentSection = (tops: number[]): number => Math.max(tops.filter((top) => top <= TITLE).length - 1, 0);

export function sectionButtons(report: HTMLElement, column: HTMLElement): void {
  const sections = Object.keys(ICONS).map((id) => document.getElementById(id)!);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const list = column.querySelector<HTMLElement>('#section-list')!;
  const buttons = Object.entries(ICONS).map(([id, icon], i) => {
    const title = document.getElementById(`${id}-title`)!;
    const button = document.createElement('button');
    button.type = 'button';
    button.title = title.textContent!;
    button.setAttribute('aria-label', `Go to ${title.textContent}`);
    setIcon(button, icon);
    button.addEventListener('click', () => {
      goTo(report, sections[i]!, !calm.matches);
      title.focus({ preventScroll: true }); // so that the keyboard and a screen reader go on from there
    });
    return button;
  });
  list.append(...buttons);
  watchScrolling(report);

  const mark = () => {
    if (!report.clientHeight) return;
    const at = report.getBoundingClientRect().top;
    const current = currentSection(sections.map((section) => section.getBoundingClientRect().top - at));
    buttons.forEach((button, i) => { if (i === current) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
  };
  let pending = 0;
  const later = () => { pending ||= requestAnimationFrame(() => { pending = 0; mark(); }); };
  report.addEventListener('scroll', later, { passive: true });
  // What is above can grow while nobody scrolls
  const sizes = new ResizeObserver(later);
  [report, ...sections].forEach((element) => sizes.observe(element));

  const toggle = column.querySelector<HTMLButtonElement>('#section-toggle')!;
  setIcon(toggle, 'unfold_more');
  const show = (isShown: boolean) => {
    list.hidden = !isShown;
    report.classList.toggle('has-buttons', isShown);
    toggle.setAttribute('aria-expanded', String(isShown));
    toggle.title = isShown ? 'Hide the section buttons' : 'Show the section buttons';
    toggle.setAttribute('aria-label', toggle.title);
  };
  let isShown = true;
  try { isShown = localStorage.getItem(KEY) !== 'hidden'; } catch { /* (storage can be switched off) */ }
  show(isShown);
  toggle.addEventListener('click', () => {
    show(isShown = !isShown);
    try { if (isShown) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'hidden'); } catch { /* it then lasts until the page is closed */ }
  });
}
