// The page's side of the engine: starts the worker, passes on how far it is, and asks it for things.
import { canCalculate } from './support';
import type { EngineState, FromWorker, RequestName, Requests } from './protocol';

export class EngineError extends Error {
  constructor(readonly kind: string, message: string) { super(message); }
}

interface Waiting { resolve: (value: never) => void; reject: (error: EngineError) => void; onProgress?: (part: number) => void }

export class Engine {
  private worker: Worker | null = null;
  private waiting = new Map<number, Waiting>();
  private next = 1;
  state: EngineState = { step: 'idle' };

  constructor(private readonly onState: (state: EngineState) => void) {}

  start(): void {
    if (this.worker) return;
    if (!canCalculate()) return this.set({ step: 'unsupported' });
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: new URL('vendor/', document.baseURI).href });
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (worker !== this.worker) return;
      if (data.type === 'state') return this.set(data.state);
      const call = this.waiting.get(data.id);
      if (data.type === 'progress') return call?.onProgress?.(data.part);
      this.waiting.delete(data.id);
      if (data.type === 'result') call?.resolve(data.result as never);
      else call?.reject(new EngineError(data.error.kind, data.error.message));
    };
    worker.onerror = (event) => {
      if (worker !== this.worker) return;
      this.set({ step: 'failed', message: event.message || 'The worker did not start' });
      this.refuse('python', 'Python could not be started');
    };
  }

  /** Asks the worker for something. What it refuses is thrown as an [EngineError], with a message for the user. */
  ask<N extends RequestName>(name: N, given: Requests[N]['arguments'], onProgress?: (part: number) => void): Promise<Requests[N]['result']> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      if (!this.worker) return reject(new EngineError('stopped', 'The engine is not running'));
      this.waiting.set(id, { resolve: resolve as (value: never) => void, reject, onProgress });
      this.worker.postMessage({ id, name, arguments: given });
    });
  }

  /** Python cannot be interrupted here, so to stop a calculation is to end the worker, and to start another */
  restart(): void {
    this.worker?.terminate();
    this.worker = null;
    this.set({ step: 'idle' });
    this.refuse('stopped', 'The calculation was stopped');
    this.start();
  }

  private refuse(kind: string, message: string): void {
    const calls = [...this.waiting.values()];
    this.waiting.clear();
    calls.forEach(({ reject }) => reject(new EngineError(kind, message)));
  }

  private set(state: EngineState): void {
    this.state = state;
    this.onState(state);
  }
}
