import type { SceneDescription } from '../diagram/kinematics';
import type { Triangles } from '../files/stl';
import cartAndPendulum from './cart-and-pendulum.json';
import cartRecording from './cart-and-pendulum.recording.json';
import doublePendulum from './double-pendulum.json';
import tumblingBox from './tumbling-box.json';

/** What the page itself reads of a model. The rest is for the engine. */
export interface Definition {
  schema: number;
  settings: { model_name?: string; model_description?: string; gravity_direction?: string; approximate_size?: number; playback_speed?: number };
  components: { type: string; args: object }[];
}

/** What the engine gave for a model earlier (scripts/record.mjs), to show before it has started */
export interface Recording {
  scene: SceneDescription;
  simulation: { times: number[]; states: number[]; names: string[]; coordinateCount: number };
}

/** A model that can be opened: an example, or one from a file with the shapes of its mesh bodies */
export interface Model { definition: Definition; recording?: Recording; meshes?: Map<string, Triangles> }

export const examples: Model[] = [
  { definition: cartAndPendulum, recording: cartRecording as unknown as Recording },
  { definition: doublePendulum },
  { definition: tumblingBox },
];
