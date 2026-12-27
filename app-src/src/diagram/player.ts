// Plays a simulation: which row of coordinates belongs to a time, and the clock.

/** What is played of the engine's `simulate`: state `j` at time `i` is `states[i * names.length + j]`, and the coordinates come first */
export interface Motion { times: ArrayLike<number>; states: ArrayLike<number>; names: string[]; coordinateCount: number }

/** The coordinates at a time, between those of the two steps around it */
export function coordinatesAt({ times, states, names, coordinateCount }: Motion, time: number): number[] {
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
    const before = states[low * names.length + i] ?? NaN;
    return before + part * ((states[high * names.length + i] ?? NaN) - before);
  });
}

export class Player {
  private simulation: Motion | null = null;
  private request = 0;
  private last = 0;
  time = 0;
  /** Seconds of the simulation for each second that is played */
  speed = 1;

  constructor(private readonly onTime: (time: number, coordinates: number[]) => void, private readonly onState: (isPlaying: boolean) => void) {}

  get duration(): number { return this.simulation?.times[this.simulation.times.length - 1] ?? 0; }
  get isPlaying(): boolean { return this.request !== 0; }

  load(simulation: Motion | null, speed: unknown = 1): void {
    this.pause();
    this.simulation = simulation;
    this.time = 0;
    this.setSpeed(speed);
  }

  setSpeed(speed: unknown): void {
    this.speed = typeof speed === 'number' && speed > 0 && speed < Infinity ? speed : 1;
    this.seek(this.time);
  }

  /** Goes on with another simulation of the same model, from the time where it is */
  exchange(simulation: Motion): void {
    this.simulation = simulation;
    this.seek(this.time);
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
    this.seek(this.time + elapsed * this.speed);
    if (this.time >= this.duration) this.pause();
  };
}
