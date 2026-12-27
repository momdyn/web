import type { SceneDescription } from '../diagram/kinematics';
import type { Simulation } from '../diagram/player';
import cartAndPendulum from './cart-and-pendulum.json';

/** An example with its diagram and simulation recorded, so that it shows before the engine has started */
export interface Recording {
  name: string; description: string;
  settings: { approximate_size: number; gravity_direction: string; time_duration: number };
  scene: SceneDescription; simulation: Simulation;
}

export const recordings = [cartAndPendulum as unknown as Recording];
