// The tips of the phone apps under the list of models, one at a time: the topics and their order are those of the Android app, and the words
// are about this page.
import { setIcon } from '../ui/icons';
import { html } from '../report/writing';

export const TIPS: readonly (readonly [title: string, ...lines: string[]])[] = [
  ['Welcome',
    'This is MOMDYN, a multibody dynamics simulator that runs in your browser. Create a new model, import one from a file, or open an example from the list of models. The menu button at the top left shows or hides the list. A model opens as two views, the diagram and the report, which you reach with the toolbar at the bottom. The question mark at the top right opens the help.',
    'Your models are in My models, and are kept in this browser as you work. Swipe a model to the left, press and hold it, or right-click it, to rename, duplicate, or delete it. An example becomes one of your models as soon as you change it.',
    'Press the arrows below to see more tips.'],
  ['Models',
    'The list of models has the ways to start a model: Create, Import, an example, or one of your own in My models.',
    'Press a model to open it. The one that is open is shown at the top.',
    'Your changes are kept a moment after you make them, so there is no save button. They are kept in this browser only, which can clear its storage, so download the models that you want to keep.',
    'Swipe a model of yours to the left, press and hold it, or right-click it, to rename, duplicate, or delete it. Deleting asks first, and cannot be undone.',
    'Examples are kept in My models as soon as you change them. Until then they are not copied, so you can look around freely.'],
  ['Create',
    'Create is your starting point for making a model of your own. Here you specify the settings of the new model. For example:',
    'The model name is the title of the model, and its name in My models. The model description explains what it does.',
    'Gravity is none (zero) or uniform. Uniform gravity applies a force on each body equal to its mass times the gravity constant, in a fixed direction.',
    'Simulation settings, such as those of the timing and precision of the results, change how the model is solved.'],
  ['Import',
    'Import opens the file chooser, where you choose a model file (.mbdz) that you downloaded earlier, or that someone sent you. You can also drop the file on the page. A model made with MOMDYN on a phone or a tablet opens here too, and so does a bare model definition (.json).',
    'If My models already has the same model, it opens instead of being added again.',
    'To send a model to a colleague, or to keep a copy, open it, and in the editor choose Export, then Save File. That downloads a .mbdz file.'],
  ['Editor',
    'The panel button at the top right opens the editor. On a wide window it opens beside the model, and otherwise it covers it. The close button shuts it, and the arrow goes back a page.',
    'Settings shows the same options as Create, which can be changed after the model is created. Press Done to apply them.',
    'Export downloads your model as a file, or as a Python script that runs on its own. Once the model has been simulated, it also offers the simulation data and plot images.',
    'The arrow buttons at the top undo and redo your changes (see Undo and Redo).',
    'Classic, Joints, Bodies, Loads, and Sensors add and change the components of your model.'],
  ['Undo and Redo',
    'The two arrows at the top undo and redo your changes to the model. The name of each button says which change it takes back. Ctrl+Z, or Command+Z on a Mac, does the same.',
    'A change that cannot be built, or that would give two components the same name, is refused with a message, and is not added to the history.',
    'The history lasts while the page is open. A model that is renamed in the list starts a new one. Text fields keep their own undo.'],
  ['Diagram',
    'The diagram is the main view of the model.',
    'Drag to rotate the model, and pinch or scroll to zoom. Double tap or double click to bring the whole model back into view. With the keyboard, use the arrow keys, plus, minus, and zero.',
    'The model is simulated by itself. The button in the lower left shows how far that is, and then plays the animation. Drag the slider to move through time.',
    'The eye button in the lower right chooses the style, and what the diagram shows and labels. Labels name the coordinates, with an arc for each angle, and also points, vectors, frames, masses, springs, and dampers.',
    'Tap or click a part to see what it is, and to edit it.'],
  ['Report',
    'The report has the text and the equations of the model.',
    'It is one page that scrolls, and the buttons at the right edge jump to a section. The button below them hides or shows them.',
    'It starts with the symbols: the coordinates and speeds that change with time, and the constant parameters.',
    'Next are the kinematics, with the rotating frames and the points, and then the bodies and loads, which together define the kinetics.',
    'The equations of motion follow, and then plots of the simulation. In a plot, press a name in the legend to hide its line, and press it again to show it.'],
  ['Components',
    'Classic, Joints, Bodies, Loads, and Sensors in the editor each open a page with a list for each kind of component.',
    'Press the name of a list to open or close it, and the line at its end to make a new component. The help button beside a name says what the kind is.',
    'Press a component to edit it. Swipe it to the left, press and hold it, or right-click it, to edit or delete it. Its form has a delete button too.',
    'A field that takes a quantity accepts a number or the name of a parameter. Type the name, such as m, to make the value follow that parameter.'],
  ['Classic Interface',
    'The classic interface has the basic parts that define kinematics: constant and time-varying symbols, frames for orientation, and vectors and points for location.',
    'Use it if you want fine control over the names of symbols and the details of the kinematics.',
    'Rigid translations and rotations are here too. A fixed joint, under Joints, does the work of both.'],
  ['Mechanical Joints',
    'Mechanical joints are those of modern multibody software, and combine the basic parts of the classic interface.',
    'Use them for convenience and speed.',
    'A joint or a body is attached to a parent: another joint, a frame, or the inertial frame. It starts where the parent is. To move or turn it from there, open Origin in its form.',
    'A fixed joint holds a point and a frame in place on its parent, such as the tip of a link. Attach a body, a spring, or a sensor to it.',
    'Each way that a joint can move has a section of its own in the form, with the initial position and rate, and a spring and damper. Locked holds the joint at its initial position.'],
  ['Bodies',
    'Bodies define the mass and inertia of the model. The simplest is a particle, a mass at a point, with no inertia. Rigid bodies have their mass at the mass center, and inertia that depends on their shape.',
    'Rigid Body Mesh takes the shape of a 3D file: STL, OBJ, or GLB, up to 30 MB. Choose the file, and check the units and the size that are shown: most CAD programs write STL and OBJ files in millimeters, and GLB files are in meters.',
    'The mass, center, and inertia of a mesh are calculated from its density, which starts at 1000 kg/m³ (water; steel is about 7850, and aluminum 2700). That needs a closed shape, with no gaps in its surface. For any other shape, set Mass from to Mass and inertia, and type the values from your CAD program.'],
  ['Loads',
    'Loads are the forces and moments on points and frames. An external load acts on one point or frame, or with equal and opposite amounts on a pair of them. Springs act along a line or about an axis.',
    'The force or moment can be a number, a parameter, or an expression, such as 5 + sin(t), k*exp(-t), or q**2, where t is the time and q a coordinate of the model.',
    'A spring can have a name, which its symbols in the report then use.'],
  ['Sensors',
    'Sensors measure the translation or rotation of points and frames. They are like the sensors of a test laboratory: a linear variable differential transformer measures the displacement of a point that moves along one axis, and a laser Doppler vibrometer measures the velocity of a point on a surface that it can see.',
    'The simulation does not have the limits that such instruments have in the real world.'],
];

/** Puts the tips in [place], with the buttons that step through them */
export function showTips(place: HTMLElement): void {
  let at = 0;
  const title = html('h3', '');
  const lines = html('div', 'tip-lines');
  const card = html('div', 'card tip', title, lines);
  card.tabIndex = 0; // (what does not fit is scrolled, by the keyboard too)
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', 'Tip');
  const status = html('p', 'tip-status');
  status.setAttribute('role', 'status');
  const [previous, next] = ([['arrow_back', 'Previous tip', -1], ['chevron_right', 'Next tip', 1]] as const).map(([icon, label, by]) => {
    const button = html('button', 'icon-button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    setIcon(button, icon);
    button.addEventListener('click', () => show(at + by));
    return button;
  });
  const show = (to: number) => {
    at = Math.max(0, Math.min(TIPS.length - 1, to));
    const [name, ...words] = TIPS[at]!;
    title.textContent = name;
    lines.replaceChildren(...words.map((line) => html('p', '', line)));
    card.scrollTop = 0;
    status.textContent = `Tip ${at + 1} of ${TIPS.length}`;
    // (a button with the focus keeps it at the end of the tips)
    previous!.setAttribute('aria-disabled', String(at === 0));
    next!.setAttribute('aria-disabled', String(at === TIPS.length - 1));
  };
  place.append(card, html('div', 'tip-steps', previous!, status, next!));
  show(0);
}
