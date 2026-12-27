// What is being read stays at its place in the report, while something above it is drawn again.

/** The height of the title that stays at the top */
export const TITLE = 48;

/** The section that the report is scrolling to */
let goal: HTMLElement | null = null;
let forget = 0;

/** Scrolls to a section, which is also reached when something above it is drawn on the way */
export function goTo(report: HTMLElement, section: HTMLElement, isSmooth: boolean): void {
  goal = section;
  clearTimeout(forget);
  forget = window.setTimeout(leave, 1500); // (not every browser says when a scroll has ended)
  report.scrollTo({ top: section.offsetTop, behavior: isSmooth ? 'smooth' : 'auto' });
}
/** The user scrolls, or the section is reached */
const leave = () => { goal = null; };
export function watchScrolling(report: HTMLElement): void {
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) report.addEventListener(type, leave, { passive: true });
  // A browser can add a last step of its own to a smooth scroll that was corrected on the way
  report.addEventListener('scrollend', () => {
    if (goal && Math.abs(report.scrollTop - goal.offsetTop) > 1) report.scrollTop = goal.offsetTop; else leave();
  });
}

const isDrawn = (part: HTMLElement) => part.getClientRects().length > 0;

/** Changes the report, whose parts have a name in `data-key`. A part that is replaced by one with the same name is the same part. A plot is never replaced here. */
export function inPlace(report: HTMLElement, change: () => void): void {
  if (goal) {
    change();
    report.scrollTop = goal.offsetTop;
    return;
  }
  if (report.scrollTop <= 0) return change();
  const top = report.getBoundingClientRect().top + TITLE;
  const parts = () => [...report.querySelectorAll<HTMLElement>('[data-key], .plot, .note')];
  const first = parts().find((part) => isDrawn(part) && part.getBoundingClientRect().bottom > top);
  const before = first?.getBoundingClientRect().top;
  const key = first?.dataset.key;
  change();
  if (before === undefined) return;
  const after = (first!.isConnected && isDrawn(first!) ? first : parts().find((part) => part.dataset.key === key))?.getBoundingClientRect().top;
  if (after !== undefined) report.scrollTop += after - before;
}
