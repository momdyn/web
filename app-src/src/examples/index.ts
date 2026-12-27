import type { SceneDescription } from '../diagram/kinematics';
import cartAndPendulum from './cart-and-pendulum.json';
import cartRecording from './cart-and-pendulum.recording.json';
import doublePendulum from './double-pendulum.json';
import tumblingBox from './tumbling-box.json';

/** What the page itself reads of a model. The rest is for the engine. */
export interface Definition {
  schema: number;
  settings: { model_name?: string; model_description?: string; gravity_direction?: string; approximate_size?: number };
  components: { type: string; args: object }[];
}

/** What the engine gave for a model earlier (scripts/record.mjs), to show before it has started */
export interface Recording {
  scene: SceneDescription;
  simulation: { times: number[]; states: number[]; names: string[]; coordinateCount: number };
}

export interface Example { definition: Definition; recording?: Recording }

export const examples: Example[] = [
  { definition: cartAndPendulum, recording: cartRecording as unknown as Recording },
  { definition: doublePendulum },
  { definition: tumblingBox },
];
