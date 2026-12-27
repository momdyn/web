// What the page and the worker say to each other.

/** Where the start of the engine is. `part` is from 0 to 1, for a step whose length is known. */
export type EngineState =
  | { step: 'idle' }
  | { step: 'downloading'; part: number }
  | { step: 'starting' }
  | { step: 'loading' }
  | { step: 'ready'; python: string; sympy: string; seconds: number }
  | { step: 'failed'; message: string };

/** A function of the shared library, with its arguments and result as JSON */
export interface Call { id: number; function: string; arguments: string }

export type FromWorker =
  | { type: 'state'; state: EngineState }
  | { type: 'progress'; part: number }
  | { type: 'result'; id: number; result: string };
