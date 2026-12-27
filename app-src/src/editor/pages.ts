// The pages of the editor, and the kinds of components on them, in the order and with the icons of the Android app.

export type PageName = 'menu' | 'settings' | 'export' | 'classic' | 'joints' | 'bodies' | 'loads' | 'sensors' | 'form';
export interface Page { title: string; icon?: string; group?: 'Controls' | 'Components'; kinds?: string[] }

/** A body with the shape of a 3D file, which cannot be imported here yet: it is only shown and deleted */
export const MESH = 'Rigid Body Mesh';

export const PAGES: Record<PageName, Page> = {
  menu: { title: 'Edit model' },
  settings: { title: 'Settings', icon: 'settings', group: 'Controls' },
  export: { title: 'Export', icon: 'file_download', group: 'Controls' },
  classic: { title: 'Classic', icon: 'graph_outline', group: 'Components', kinds: ['Parameter', 'Generalized Coordinate', 'Generalized Speed', 'Frame', 'Vector', 'Point', 'Rigid Translation', 'Rigid Rotation'] },
  joints: { title: 'Joints', icon: 'link_variant', group: 'Components', kinds: ['Prismatic', 'Revolute', 'Universal', 'Spherical', 'Cylindrical', 'Planar', 'Free Motion', 'Fixed'] },
  bodies: { title: 'Bodies', icon: 'cube_send', group: 'Components', kinds: ['Particle', 'General Rigid Body', 'Rigid Body Box', 'Rigid Body Cylinder', 'Rigid Body Cone', MESH] },
  loads: { title: 'Loads', icon: 'hammer', group: 'Components', kinds: ['External Force', 'Actuated Force', 'External Moment', 'Actuated Moment', 'Translational Spring', 'Rotational Spring'] },
  sensors: { title: 'Sensors', icon: 'sensors', group: 'Components', kinds: ['Position Sensor', 'Velocity Sensor', 'Accelerometer', 'DCM Sensor', 'Rate Gyro'] },
  form: { title: 'Component' },
};

/** The page that a kind of component is on */
export const pageOf = (kind: string): PageName => (Object.keys(PAGES) as PageName[]).find((name) => PAGES[name].kinds?.includes(kind)) ?? 'menu';

/** What the form of a component is called: `Revolute Joint`. (Its name is in the line below, as the title of a phone is short.) */
export const formTitle = (kind: string): string => (pageOf(kind) === 'joints' ? `${kind} Joint` : kind);
