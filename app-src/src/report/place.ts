// What is being read stays at its place in the report, while something above it is drawn again.

/** The height of the title that stays at the top */
export const TITLE = 48;

/** Changes the report, whose parts have a name in `data-key`. A part that is replaced by one with the same name is the same part. A plot is never replaced here. */
export function inPlace(report: HTMLElement, change: () => void): void {
  if (report.scrollTop <= 0) return change();
  const top = report.getBoundingClientRect().top + TITLE;
  const parts = () => [...report.querySelectorAll<HTMLElement>('[data-key], .plot')];
  const first = parts().find((part) => part.getBoundingClientRect().bottom > top);
  const before = first?.getBoundingClientRect().top;
  const key = first?.dataset.key;
  change();
  if (before === undefined) return;
  const after = (first!.isConnected ? first : parts().find((part) => part.dataset.key === key))?.getBoundingClientRect().top;
  if (after !== undefined) report.scrollTop += after - before;
}
