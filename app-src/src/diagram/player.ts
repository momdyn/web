// Plays a simulation: which row of coordinates belongs to a time, and the clock.

/** As the engine's `simulate` gives it: a row of coordinates, then speeds, for each time */
export interface Simulation { times: number[]; states: (number | null)[][]; names: string[]; coordinateCount: number }

/** The coordinates at a time, between those of the two steps around it */
export function coordinatesAt({ times, states, coordinateCount }: Simulation, time: number): number[] {
  let low = 0;
  let high = times.length - 1;
  if (high < 0) return [];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= time) low = middle; else high = middle;
  }
  const span = times[high]! - times[low]!;
  const part = span > 0 ? Math.min(Math.max((time - times[low]!) / span, 0), 1) : 0;
  return Array.from({ length: coordinateCount }, (_, i) => {
    const before = states[low]![i] ?? NaN;
    return before + part * ((states[high]![i] ?? NaN) - before);
  });
}

export class Player {
  private simulation: Simulation | null = null;
  private request = 0;
  private last = 0;
  time = 0;

  constructor(private readonly onTime: (time: number, coordinates: number[]) => void, private readonly onState: (isPlaying: boolean) => void) {}

  get duration(): number { return this.simulation?.times.at(-1) ?? 0; }
  get isPlaying(): boolean { return this.request !== 0; }

  load(simulation: Simulation | null): void {
    this.pause();
    this.simulation = simulation;
    this.seek(0);
  }

  seek(time: number): void {
    this.time = Math.min(Math.max(time, 0), this.duration);
    if (this.simulation) this.onTime(this.time, coordinatesAt(this.simulation, this.time));
  }

  play(): void {
    if (!this.simulation || this.isPlaying) return;
    if (this.time >= this.duration) this.seek(0);
    this.last = performance.now();
    this.request = requestAnimationFrame(this.step);
    this.onState(true);
  }

  pause(): void {
    if (!this.isPlaying) return;
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.onState(false);
  }

  toggle(): void { if (this.isPlaying) this.pause(); else this.play(); }

  private readonly step = (now: number) => {
    // A page that was hidden goes on from where it was, and does not jump
    const elapsed = Math.min(Math.max(now - this.last, 0), 100) / 1000;
    this.last = now;
    this.request = requestAnimationFrame(this.step);
    this.seek(this.time + elapsed);
    if (this.time >= this.duration) this.pause();
  };
}
