// The page's side of the engine: starts the worker, passes on how far it is, and calls the shared library's functions.
import files from './python-files.json';
import type { EngineState, FromWorker } from './protocol';

export class EngineError extends Error {
  constructor(readonly kind: string, message: string) { super(message); }
}

export class Engine {
  private worker: Worker | null = null;
  private waiting = new Map<number, { resolve: (value: never) => void; reject: (error: EngineError) => void }>();
  private next = 1;
  state: EngineState = { step: 'idle' };

  constructor(private readonly onState: (state: EngineState) => void, private readonly onProgress: (part: number) => void = () => {}) {}

  start(): void {
    if (this.worker) return;
    const folder = new URL(`vendor/${files.folder}/`, document.baseURI).href;
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: folder });
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (worker !== this.worker) return;
      if (data.type === 'state') this.set(data.state);
      else if (data.type === 'progress') this.onProgress(data.part);
      else this.answer(data.id, data.result);
    };
    worker.onerror = (event) => { if (worker === this.worker) this.set({ step: 'failed', message: event.message || 'The worker did not start' }); };
  }

  /** Calls a function of the shared library. What it refuses is thrown as an [EngineError]. */
  call<T>(name: string, args: object): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      if (!this.worker) return reject(new EngineError('stopped', 'The engine is not running'));
      this.waiting.set(id, { resolve: resolve as (value: never) => void, reject });
      this.worker.postMessage({ id, function: name, arguments: JSON.stringify(args) });
    });
  }

  /** Python cannot be interrupted here, so to stop a calculation is to end the worker, and to start another */
  restart(): void {
    this.worker?.terminate();
    this.worker = null;
    this.waiting.forEach(({ reject }) => reject(new EngineError('stopped', 'The calculation was stopped')));
    this.waiting.clear();
    this.start();
  }

  private answer(id: number, text: string): void {
    const call = this.waiting.get(id);
    this.waiting.delete(id);
    const result = JSON.parse(text) as { error?: { kind: string; message: string } };
    if (result.error) call?.reject(new EngineError(result.error.kind, result.error.message));
    else call?.resolve(result as never);
  }

  private set(state: EngineState): void {
    this.state = state;
    this.onState(state);
  }
}
