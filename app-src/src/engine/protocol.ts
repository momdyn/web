// What the page and the worker say to each other.
import type { SceneDescription } from '../diagram/kinematics';
import type { Entry, Equations, Place } from '../equations/equations';
import type { PartName, Parts, Symbols } from '../report/describe';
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
  /** Opens a model in place of the one before, and gives its diagram. If only settings differ from that one, its equations are kept. */
  open: { arguments: { definition: object | string }; result: { scene: SceneDescription; /** names that two components make, which the model goes on with */ clashes: string[]; /** whether the equations that were derived before are those of this model */ isKept: boolean } };
  /** A model as a Python script, whichever is open */
  script: { arguments: { definition: object | string }; result: string };
  /** What a speed can be equal to */
  speedChoices: { arguments: Record<never, never>; result: string[] };
  /** Derives the equations of motion of the open model */
  solve: { arguments: Record<never, never>; result: null };
  simulate: { arguments: Record<never, never>; result: Simulation };
  /** The equations of motion as they were derived, which is quick */
  equations: { arguments: Record<never, never>; result: Equations };
  /** One entry of them simplified, which can take long */
  simplify: { arguments: Place; result: Entry };
  /** What the symbols mean: coordinates and speeds, constants, and what is made of those for a body */
  symbols: { arguments: Record<never, never>; result: Symbols };
  /** One section of the report. The frames can take long. No equations are needed. */
  report: { arguments: { part: PartName }; result: Parts[PartName] };
}
export type RequestName = keyof Requests;
export interface Call { id: number; name: RequestName; arguments: object }
export interface Refusal { kind: string; message: string }

export type FromWorker =
  | { type: 'state'; state: EngineState }
  | { type: 'progress'; id: number; part: number }
  | { type: 'result'; id: number; result: unknown }
  | { type: 'refused'; id: number; error: Refusal };
