import type { SceneDescription } from '../diagram/kinematics';
import type { Triangles } from '../files/stl';
import cartAndPendulum from './cart-and-pendulum.json';
import cartRecording from './cart-and-pendulum.recording.json';
import doublePendulum from './double-pendulum.json';
import drubble from './drubble.json';
import spinningBox from './spinning-box.json';
import threeLinkPendulum from './three-link-pendulum.json';
import tumblingBox from './tumbling-box.json';

/** What the page itself reads of a model. The rest is for the engine. */
export interface Definition {
  schema: number;
  settings: { model_name?: string; model_description?: string; gravity_direction?: string; approximate_size?: number; playback_speed?: number; time_duration?: number };
  components: { type: string; args: object }[];
}

/** What the engine gave for a model earlier (scripts/record.mjs), to show before it has started */
export interface Recording {
  scene: SceneDescription;
  simulation: { times: number[]; states: number[]; names: string[]; coordinateCount: number };
}

/** A model that can be opened: an example, with its [name] in the list, or one from a file with the shapes of its mesh bodies, and that file */
export interface Model { name?: string; definition: Definition; recording?: Recording; meshes?: Map<string, Triangles>; archive?: Uint8Array<ArrayBuffer> }

/** Those of the phone apps, with the names that they have there, and then our own */
export const examples: Model[] = [
  { name: 'Three Link Pendulum', definition: threeLinkPendulum },
  { name: 'Spinning Box', definition: spinningBox },
  { name: 'dRuBbLe', definition: drubble },
  { name: 'Cart and Pendulum', definition: cartAndPendulum, recording: cartRecording as unknown as Recording },
  { name: 'Double Pendulum', definition: doublePendulum },
  { name: 'Tumbling Box', definition: tumblingBox },
];

/** The one that is open at the start: it has a recording, so it can be played before Python is there */
export const first = examples.find(({ recording }) => recording)!;
