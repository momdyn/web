// What the page and the worker say to each other.
import type { SceneDescription } from '../diagram/kinematics';
import type { Simulation } from './momdyn';

/** Where the start of Python is. `part` is from 0 to 1. */
export type EngineState =
  | { step: 'idle' }
  | { step: 'downloading'; part: number }
  | { step: 'loading' }
  | { step: 'ready'; python: string; sympy: string; seconds: number }
  | { step: 'failed'; message: string }
  /** The browser is too old, which another try does not change */
  | { step: 'unsupported' };

/** What can be asked of the worker: the arguments, and what comes back. It keeps one model open. */
export interface Requests {
  /** Opens a model in place of the one before, and gives its diagram */
  open: { arguments: { definition: object | string }; result: { scene: SceneDescription } };
  /** Derives the equations of motion of the open model */
  solve: { arguments: Record<never, never>; result: null };
  simulate: { arguments: Record<never, never>; result: Simulation };
}
export type RequestName = keyof Requests;
export interface Call { id: number; name: RequestName; arguments: object }
export interface Refusal { kind: string; message: string }

export type FromWorker =
  | { type: 'state'; state: EngineState }
  | { type: 'progress'; id: number; part: number }
  | { type: 'result'; id: number; result: unknown }
  | { type: 'refused'; id: number; error: Refusal };
