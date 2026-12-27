// The plots of a simulation, one under the other, with one time axis and one marker for all of them.
import { setIcon } from '../ui/icons';
import { curveSets, moved, type Plotted, zoomed } from './curves';
import { Plot, type Shared } from './plot';

export class PlotsPanel {
  private plots: Plot[] = [];
  private shared: Shared | null = null;
  private duration = 0;
  private names = '';
  private pending = 0;
  private time = 0;

  /** [onTime]: the user chose a time in a plot. [onHold]: a drag through the time begins, or ends. */
  constructor(private readonly element: HTMLElement, private readonly onTime: (time: number) => void, private readonly onHold: (isHeld: boolean) => void) {
    const zoom = (factor: number) => () => this.zoom(factor, this.time);
    for (const [id, icon, action] of [['plots-in', 'add', zoom(2)], ['plots-out', 'remove', zoom(0.5)], ['plots-all', 'zoom_out_map', () => this.showAll()]] as const) {
      const button = this.part(id);
      setIcon(button, icon);
      button.addEventListener('click', action);
    }
    this.describe();
  }

  private part(id: string): HTMLElement { return this.element.querySelector(`#${id}`)!; }

  /** Shows a simulation, or that there is none yet. One of the same model leaves the part of the time that is shown, and what is hidden, as it was. */
  load(simulation: Plotted | null): void {
    const duration = simulation?.times[simulation.times.length - 1] ?? 0;
    const names = JSON.stringify([simulation?.names, simulation?.sensorNames ?? [], duration]);
    const isSame = names === this.names && this.shared !== null;
    const range = isSame ? this.shared!.range : { from: 0, to: duration };
    const hidden = isSame ? this.plots.map((plot) => plot.hidden) : [];
    this.names = names;
    this.duration = duration;
    const list = this.part('plots-list');
    if (!simulation) {
      this.plots = [];
      this.shared = null;
      list.replaceChildren();
    } else {
      this.shared = {
        times: simulation.times, range, onTime: (time) => this.onTime(Math.min(Math.max(time, 0), this.duration)),
        onHold: this.onHold, onZoom: (factor, center) => this.zoom(factor, center), onMove: (start) => this.move(start), onShowAll: () => this.showAll(),
      };
      this.plots = curveSets(simulation).map((set, i) => new Plot(set, this.shared!, hidden[i]));
      list.replaceChildren(...this.plots.map((plot) => plot.element));
    }
    this.part('plots-empty').hidden = this.plots.length > 0;
    this.describe();
  }

  /** Says why there are no plots, for when there are none */
  explain(text: string): void { this.part('plots-empty').textContent = text; }

  /** Moves the marker. While the simulation plays, the part that is shown goes along with it. */
  show(time: number, isPlaying: boolean): void {
    this.time = time;
    if (!this.element.clientWidth || !this.shared) return;
    const { from, to } = this.shared.range;
    if (isPlaying && (time > to || time < from)) this.move(time);
    for (const plot of this.plots) plot.show(time, isPlaying);
  }

  private zoom(factor: number, center: number): void { this.change(this.shared && zoomed(this.shared.range, factor, center, this.duration)); }
  private move(start: number): void { this.change(this.shared && moved(this.shared.range, start, this.duration)); }
  private showAll(): void { this.change(this.shared && { from: 0, to: this.duration }); }

  private change(range: Shared['range'] | null): void {
    if (!this.shared || !range) return;
    this.shared.range = range;
    this.describe();
    this.pending ||= requestAnimationFrame(() => {
      this.pending = 0;
      for (const plot of this.plots) plot.draw();
    });
  }

  private describe(): void {
    const { from, to } = this.shared?.range ?? { from: 0, to: 0 };
    const isWhole = to - from >= this.duration * (1 - 1e-9);
    (this.part('plots-all') as HTMLButtonElement).disabled = (this.part('plots-out') as HTMLButtonElement).disabled = isWhole;
    (this.part('plots-in') as HTMLButtonElement).disabled = !this.shared;
    this.part('plots-range').textContent = this.shared ? `Time (sec), ${from.toFixed(2)} to ${to.toFixed(2)}` : '';
  }
}
