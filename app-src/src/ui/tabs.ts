// The floating bar with the places a model is shown in. The arrow keys go from one to the next, as in any list of tabs.
export class Tabs {
  private readonly tabs: HTMLButtonElement[];

  constructor(list: HTMLElement, private readonly onChange: (id: string) => void) {
    this.tabs = [...list.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    this.tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => this.choose(tab.id));
      tab.addEventListener('keydown', (event) => {
        const last = this.tabs.length - 1;
        const to = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[event.key];
        if (to === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        this.tabs[to]!.focus();
        this.choose(this.tabs[to]!.id);
      });
    });
  }

  choose(id: string): void {
    for (const tab of this.tabs) {
      const isChosen = tab.id === id;
      tab.setAttribute('aria-selected', String(isChosen));
      tab.tabIndex = isChosen ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')!)!.hidden = !isChosen;
    }
    this.onChange(id);
  }
}
