import '@awesome.me/webawesome/dist/styles/themes/default.css';
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import '@awesome.me/webawesome/dist/components/divider/divider.js';
import '@awesome.me/webawesome/dist/components/drawer/drawer.js';
import '@awesome.me/webawesome/dist/components/dropdown/dropdown.js';
import '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js';
import '@awesome.me/webawesome/dist/components/progress-bar/progress-bar.js';
import '@awesome.me/webawesome/dist/components/slider/slider.js';
import type WaDialog from '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import type WaDrawer from '@awesome.me/webawesome/dist/components/drawer/drawer.js';
import type WaDropdownItem from '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js';
import type WaProgressBar from '@awesome.me/webawesome/dist/components/progress-bar/progress-bar.js';
import type WaSlider from '@awesome.me/webawesome/dist/components/slider/slider.js';
import type { SceneDescription } from './diagram/kinematics';
import { coordinatesAt, Player } from './diagram/player';
import { inWords, withoutShape } from './diagram/shapes';
import { Viewer } from './diagram/viewer';
import { ComponentForm } from './editor/form';
import { helpBlocks } from './editor/help';
import { HelpSheet } from './help/sheet';
import { showTips } from './help/tips';
import { plotImages } from './plots/images';
import type { Object3D } from 'three';
import { hasOwnMaterials, NONE, shownColor, UNCHOSEN } from './mesh/color';
import type { Imported } from './mesh/import';
import { MeshSection, newMeshTexts } from './mesh/section';
import { importedFiles, importedShapes, keepMesh } from './mesh/store';
import { componentsAt, type Found } from './diagram/pick';
import { formTitle, MESH, PAGES } from './editor/pages';
import { type Choice, CHOICES, loadOptions, saveOptions } from './diagram/options';
import { endsEarly, mechanics, inFormWords, settingFields, settingProblem, settingSections } from './editor/settings';
import { EditorPanel } from './editor/panel';
import { Engine, EngineError } from './engine/client';
import type { EngineState, RequestName, Requests } from './engine/protocol';
import type { Change, Editor, Simulation } from './engine/momdyn';
import { EquationsPanel } from './equations/panel';
import { canCalculate, OLDEST } from './engine/support';
import { loadRules } from './engine/rules';
import { type Definition, examples, first, type Model } from './examples';
import { LIMITS, readModel, sha256 } from './files/modelFile';
import { digestOf, MyModels } from './library/models';
import { withActions } from './editor/swipe';
import { fileName, writeModel, writeZip } from './files/writeModel';
import { FileError, Zip } from './files/zip';
import { html } from './report/writing';
import type { Plotted } from './plots/curves';
import { PlotsPanel } from './plots/panel';
import { PartsPanel, SECTIONS } from './report/panel';
import { sectionButtons } from './report/sections';
import { setIcon } from './ui/icons';
import { Tabs } from './ui/tabs';
import { followSystem } from './ui/theme';

function $<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
const engine = new Engine(describeEngine);
const app = $('app');
const canvas = $<HTMLCanvasElement>('diagram');
const play = $<HTMLButtonElement>('play');
const seek = $<WaSlider>('seek');
const drawer = $<WaDrawer>('drawer');
const menu = $<HTMLButtonElement>('menu');
const models = $('models');

document.querySelectorAll<HTMLElement>('[data-icon]').forEach((element) => setIcon(element, element.dataset.icon!));
setIcon($('logo'), 'momdyn_logo');
setIcon($('view').querySelector('button')!, 'visibility');

/** Says why there is no diagram, in its place */
function tell(): void {
  let text = '';
  if (!viewer) text = 'The 3D view needs WebGL, which this browser does not offer.';
  else if (engine.state.step === 'unsupported' && !current.recording) text = 'This example has to be calculated, which this browser is too old for.';
  $('message').textContent = text;
  $('message').hidden = !text;
}

// The diagram
let viewer: Viewer | null = null;
try {
  viewer = new Viewer(canvas);
} catch (error) {
  console.error(error);
  // (`open` says so in its place)
}

followSystem(() => viewer?.setBackground(getComputedStyle(document.documentElement).getPropertyValue('--diagram').trim()));

// The report
const report = $('report');
const plots = new PlotsPanel($('plots'), (time) => player.seek(time), (isHeld) => hold(isHeld));
const equations = new EquationsPanel($('equations'), report, (name, given) => askBetween(name, given), () => void fillReport(), () => { if (running) engine.restart(); });
const parts = new PartsPanel(report, (name, given) => askBetween(name, given), ({ states }) => { if (states) equations.setSpeeds(states.speeds.map(({ symbol, name }) => [symbol, name])); });
sectionButtons(report, $('sections'));

// Playing
const player = new Player(
  (time, coordinates) => {
    viewer?.move(coordinates);
    seek.value = time;
    plots.show(time, player.isPlaying);
    $('time').textContent = `${time.toFixed(2)} / ${player.duration.toFixed(2)}${player.speed === 1 ? '' : ` at ${Number(player.speed.toPrecision(3))}× speed`}`;
  },
  (isPlaying) => {
    describePlay();
    if (!isPlaying) plots.show(player.time, false);
  },
);
play.addEventListener('click', () => (play.dataset.state === 'retry' ? retry() : player.toggle()));
/** Whether there is a simulation, or a recording, to play */
let isAnimated = false;
/**
 * The button at the left of the slider says how far the model is, as in the phone apps: the equations are made, it is simulated, or it can be
 * played. It tries again where that is all that is left to do.
 */
function describePlay(): void {
  const { step = 'working' } = $('engine').dataset;
  const [state, icon, label] = isAnimated
    ? (player.isPlaying ? ['play', 'pause', 'Pause the animation'] : ['play', 'play_arrow', 'Play the animation'])
    : step === 'halted' || step === 'failed' ? ['retry', 'refresh', step === 'halted' ? 'Calculate again' : 'Try again']
      : step !== 'working' ? ['off', 'play_disabled', 'Play the animation, not available']
        : $('engine-text').textContent === 'Simulating' ? ['busy', 'hourglass_bottom', 'Simulating, the animation is not ready']
          : ['busy', 'hourglass_top', 'Preparing the equations, the animation is not ready'];
  play.disabled = state === 'busy' || state === 'off';
  play.title = label!;
  play.setAttribute('aria-label', label!);
  if (play.dataset.icon === icon) return;
  play.dataset.state = state;
  play.dataset.icon = icon;
  setIcon(play, icon!);
}
/** The simulation waits while a time is chosen, and goes on afterwards if it was playing */
let goesOn = false;
function hold(isHeld: boolean): void {
  if (isHeld) {
    goesOn ||= player.isPlaying;
    player.pause();
  } else if (goesOn) {
    goesOn = false;
    if (player.time < player.duration) player.play();
  }
}
seek.addEventListener('input', () => { hold(true); player.seek(Number(seek.value)); });
seek.addEventListener('change', () => hold(false));
seek.valueFormatter = (value: number) => `${value.toFixed(2)} seconds`;
canvas.addEventListener('keydown', (event) => {
  if (event.key !== ' ') return;
  event.preventDefault();
  player.toggle();
});
$('view').addEventListener('wa-select', (event) => {
  const { value } = (event as CustomEvent<{ item: WaDropdownItem }>).detail.item;
  if (value === 'everything') return viewer?.showEverything();
  if (value === 'in' || value === 'out') return viewer?.zoom(value === 'in' ? 0.75 : 1 / 0.75);
  // The style, or one of what is shown or labeled. The menu stays, for the next one.
  event.preventDefault();
  const isStyle = value === 'solid' || value === 'drawing';
  options = { ...options, ...(isStyle ? { drawing: value === 'drawing' } : { [value as Choice]: !options[value as Choice] }) };
  saveOptions(options);
  describeOptions();
  viewer?.setOptions(options);
});
let options = loadOptions();
function describeOptions(): void {
  $('view').querySelectorAll<WaDropdownItem>('wa-dropdown-item').forEach((item) => {
    if (item.value === 'solid' || item.value === 'drawing') item.checked = options.drawing === (item.value === 'drawing');
    else if (Object.hasOwn(options, item.value)) item.checked = options[item.value as Choice];
  });
}
const menuGroups = { Style: [['solid', 'Solid'], ['drawing', 'Drawing']], ...CHOICES } as const;
for (const [group, choices] of Object.entries(menuGroups)) {
  $('view').append(document.createElement('wa-divider'), html('h3', 'menu-title', group), ...choices.map(([key, title]) => {
    const item = document.createElement('wa-dropdown-item') as WaDropdownItem;
    item.type = 'checkbox';
    item.value = key;
    item.textContent = title;
    item.checked = key === 'solid' || key === 'drawing' ? options.drawing === (key === 'drawing') : options[key];
    return item;
  }));
}

// The diagram and the report, of which one is shown. The other stays as it is: the time, the camera, and the place in the report.
let place = 0;
report.addEventListener('scroll', () => { if (!report.hidden) place = report.scrollTop; }, { passive: true });
const tabs = new Tabs($('destinations'), (id) => {
  const isReport = id === 'report-tab';
  $('content').dataset.page = isReport ? 'report' : 'diagram';
  if (!isBeside.matches) editorPanel.close(); // (it covers what was asked for)
  if (isReport) {
    player.pause(); // (what plays is not seen there)
    report.scrollTop = place;
  }
  makeRoom();
  plots.show(player.time, false);
  void fillReport();
});

/** Whether the settings ask for simplified equations. (A file of an early version of the app says it in words.) */
function asksForSimplified({ settings }: Definition): boolean {
  return /^(true|1|yes)$/i.test(String((settings as { simplify_equations?: unknown }).simplify_equations));
}

/**
 * Does what is left of the report while it is shown, one thing after the other: the symbols and the equations as they were derived first,
 * which are quick, then the other sections, and last the simplifying, which can take minutes.
 */
let filling: number | null = null;
async function fillReport(): Promise<void> {
  const mine = generation;
  if (report.hidden || finished !== mine || filling === mine) return;
  filling = mine;
  const isShown = () => !report.hidden && mine === generation;
  try {
    await parts.fill(SECTIONS.slice(0, 1), isShown);
    if (isShown() && hasEquations) await equations.derive();
    await parts.fill(SECTIONS.slice(1), isShown);
    if (isShown() && hasEquations) await equations.simplify(isShown);
  } finally {
    if (filling === mine) filling = null;
  }
}

/** Tells the diagram, and the messages, how much of the foot the controls and the bar cover */
function makeRoom(): void {
  const height = $('controls').offsetHeight;
  $('content').style.setProperty('--covered', report.hidden && height ? `${height}px` : '');
  if (height) viewer?.setInset(height);
}
new ResizeObserver(makeRoom).observe($('controls'));

// The models
let current = first;
/** The model as it is shown: that of `current`, or what an open form has made of it */
let live = first.definition;
let generation = 0; // counts the models that were opened: what is calculated for an earlier one is dropped

const buttons = new Map<Model, HTMLButtonElement>(); // in the list of models
const rows = new Map<Model, () => void>(); // which write their names and descriptions again

const nameOf = ({ name, definition }: Model) => name ?? definition.settings.model_name ?? 'Model';
function open(model: Model): void {
  editorPanel.leaveForm(); // (which keeps what was changed in the model before)
  unpick();
  const { recording } = model;
  current = model;
  live = model.definition;
  opens += 1;
  lost.clear();
  isHeld = hasEquations = false;
  isNew = true;
  showsRecording = recording !== undefined;
  generation += 1;
  isHalted = goesOn = false;
  if (engine.state.step !== 'ready') describeEngine(engine.state); // (it may have said that the model before was stopped)
  notice(null);
  $('title').textContent = $('current-model').textContent = nameOf(model);
  report.scrollTop = place = 0;
  buttons.forEach((button, of) => { if (of === model) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
  player.load(null);
  equations.reset(asksForSimplified(model.definition));
  parts.reset(model.definition);
  editorPanel.refresh(true);
  describeHistory();
  if (recording) {
    showScene(recording.scene);
    playable(recording.simulation);
  } else {
    viewer?.clear();
    canvas.setAttribute('aria-label', '3D diagram of the model, not ready yet');
    unload();
  }
  tell();
  working('Preparing the diagram'); // (it may have to wait for something of the model before)
  requestCalculation();
}

/** There is no simulation of the model as it is now */
function unload(): void {
  player.load(null);
  plots.load(null);
  seek.value = 0;
  seek.disabled = true;
  isAnimated = false;
  $('time').textContent = '';
  describePlay();
}

/** The calculation that runs: for which opening of a model, and since when */
let running: { generation: number; since: number } | null = null;
/** Whether the user stopped the calculation of the model that is open */
let isHalted = false;
const PATIENCE = 1500;
/** The opening whose results are on the page already: after a new start of the worker it is not calculated again by itself */
let finished = -1;
/** The opening whose model the worker has. Null after a new start. */
let prepared: number | null = null;
/** The opening whose equations the worker has too */
let solved: number | null = null;
/** The opening whose equations the worker had already, from the model before */
let kept: number | null = null;
/** Whether the equations of the model that is open could be derived */
let hasEquations = false;
/** Whether a form is open that has changed the model: only the diagram follows it then, until the form is closed */
let isHeld = false;
/** Whether the model that was opened has not been drawn yet: the camera is put where it sees all of it */
let isNew = true;
let showsRecording = true;

/**
 * Calculates the model that is open, once Python is there: until then nothing is asked, and `describeEngine` calls this again.
 * A calculation for an earlier model is waited for if it is short. A long one is stopped, which costs a new start of Python.
 */
function requestCalculation(): void {
  if (engine.state.step !== 'ready' || isHalted || finished === generation || (isHeld && prepared === generation)) return;
  if (!running) return void calculate();
  const earlier = running;
  setTimeout(() => {
    if (running === earlier && earlier.generation !== generation) engine.restart();
  }, Math.max(0, earlier.since + PATIENCE - performance.now()));
}

function showScene(scene: SceneDescription, keepsView = false): void {
  const { settings } = live;
  canvas.setAttribute('aria-label', inWords(scene.objects));
  const meshes = new Map([...importedShapes, ...(current.meshes ?? [])]);
  viewer?.know(knownLooks());
  viewer?.show(scene, settings.approximate_size ?? 1, settings.gravity_direction, meshes, keepsView, live.components);
  const showing = ++showings;
  // A body without a plain copy of its shape may still be drawn from its GLB file: the boxes are named when that is known
  const tell = () => {
    const boxes = withoutShape(scene.objects.filter((item) => !looks.get(item.asset ?? '')), meshes);
    if (boxes.length) notice(`The file does not have a shape that can be drawn for ${boxes.slice(0, 3).join(', ')}${boxes.length > 3 ? ' and others' : ''}. A box is drawn in its place.`);
  };
  const reading = readLooks(scene);
  if (reading) void reading.then(() => { if (showing === showings) tell(); });
  else tell();
}
let showings = 0;

/** The shapes of GLB files, by their names, with their materials; one without any is marked as plain */
const looks = new Map<string, Object3D>();
/** Those that the model that is open refers to and cannot be had, until another one is opened or a file is chosen */
const lost = new Set<string>();
let opens = 0;
const knownLooks = () => new Map<string, Object3D | null>([...looks, ...[...lost].map((name) => [name, null] as const)]);
function readLooks(scene: SceneDescription): Promise<void> | null {
  const names = new Set(scene.objects.flatMap((item) => (item.kind === 'mesh' && item.asset?.endsWith('.glb') && !looks.has(item.asset) && !lost.has(item.asset) ? [item.asset] : [])));
  return names.size ? fetchLooks(names) : null;
}
async function fetchLooks(names: Set<string>): Promise<void> {
  const { archive } = current;
  const of = opens;
  for (const name of names) {
    try {
      // The file that was imported here, or the one in the file that the model was opened from
      const bytes = importedFiles.get(name) ?? (archive ? await new Zip(archive, LIMITS.unpacked).read(`assets/${name}`, LIMITS.mesh) : null);
      if (!bytes || `${await sha256(bytes)}.glb` !== name) {
        if (of === opens) lost.add(name);
        continue;
      }
      const { sceneOf } = await import('./mesh/glb'); // (the loader is fetched when there is such a file)
      const { scene: shape, materials } = await sceneOf(bytes, true);
      shape.userData.isPlain = !materials; // (it has the color of the body, and is drawn only where there is no plain copy)
      looks.set(name, shape);
    } catch (error) {
      console.warn(error);
      if (of === opens) lost.add(name);
    }
  }
  viewer?.dress(knownLooks());
}

function playable(simulation: Plotted, goesOn = false): void {
  const speed = live.settings.playback_speed;
  seek.max = simulation.times[simulation.times.length - 1] ?? 1;
  plots.load(simulation);
  if (goesOn) player.exchange(simulation); else player.load(simulation, speed);
  const length = simulation.times[simulation.times.length - 1] ?? 0;
  viewer?.makeRoom(Array.from({ length: 60 }, (_, i) => coordinatesAt(simulation, (i / 59) * length)), coordinatesAt(simulation, player.time));
  seek.disabled = false;
  isAnimated = true;
  describePlay();
}

/** The diagram, the equations, and the simulation of the model that is open. A recording is shown until they are there. */
async function calculate(): Promise<void> {
  const mine = generation;
  running = { generation: mine, since: performance.now() };
  equations.reset(asksForSimplified(live));
  parts.reset(live);
  const isRecorded = showsRecording;
  const isStale = () => mine !== generation;
  const isLong = setTimeout(() => { $('stop').hidden = isStale(); }, 1000);
  try {
    if (prepared !== mine) {
      working('Preparing the diagram');
      prepared = solved = null;
      const { scene, clashes, isKept } = await engine.ask('open', { definition: live }).catch((error: EngineError) => {
        if (!isStale() && error.kind !== 'stopped' && error.kind !== 'gone') takeBack(error.message);
        throw error;
      });
      if (isStale()) return;
      prepared = mine;
      if (isKept) kept = mine;
      unmade.delete(current);
      showScene(scene, !isNew || isRecorded);
      if (clashes.length) notice(clashes.join(' '));
      isNew = false;
      if (isRecorded) player.seek(player.time);
      settle(null);
    }
    // A new model has nothing to calculate yet: what to do first is said, and nothing is wrong
    if (!live.components.length) return pill('empty', 'Add a joint and a body to start');
    if (isHeld) return pill('held', 'Waiting until the form is closed');
    if (kept !== mine) working('Generating the equations of motion');
    const began = performance.now();
    await engine.ask('solve', {});
    if (isStale()) return;
    solved = mine;
    hasEquations = true;
    working('Simulating');
    const simulation = await engine.ask('simulate', {}, (part) => { if (!isStale()) working('Simulating', part); });
    if (isStale()) return;
    results = { of: mine, simulation };
    playable(simulation, isRecorded);
    const stopped = endsEarly(simulation.times[simulation.times.length - 1] ?? 0, live.settings.time_duration);
    if (stopped) notice([$('notice-text').textContent, stopped].filter(Boolean).join(' '));
    const took = ((performance.now() - began) / 1000).toFixed(1);
    pill('done', 'Simulated in your browser', `The equations and ${simulation.times.length} time steps, in ${took} s`);
    performance.mark('simulated');
  } catch (error) {
    if (isStale() || engine.state.step === 'failed' || (error instanceof EngineError && error.kind === 'stopped')) return;
    const message = error instanceof Error ? error.message : String(error);
    pill('refused', message, message);
  } finally {
    clearTimeout(isLong);
    $('stop').hidden = true;
    running = null;
    if (isStale()) requestCalculation(); // for the last model that was opened meanwhile, and none before it
    else if (engine.state.step === 'ready' && !isHalted) { // (a model that cannot be simulated has a report too, as far as it can be written)
      prepared = mine; // (one that was refused is not opened again)
      if (isHeld) return;
      finished = mine;
      void fillReport();
    }
  }
}

/** Resolves when Python is ready, which it may have to become again */
function whenReady(): Promise<void> {
  if (engine.state.step === 'failed') engine.restart(); // it was asked for again
  return new Promise((resolve, reject) => {
    const look = () => {
      const { step } = engine.state;
      if (step === 'ready') resolve();
      else if (step === 'failed' || step === 'unsupported') reject(new EngineError('gone', 'Python could not be started'));
      else waitingForPython.push(look);
    };
    look();
  });
}
let waitingForPython: (() => void)[] = [];

/**
 * Asks for something of the open model beside its calculation. A worker that was started again gets the model first. Another model that is
 * opened meanwhile waits for it only as long as for a calculation.
 */
async function askBetween<N extends RequestName>(name: N, given: Requests[N]['arguments']): Promise<Requests[N]['result']> {
  const of = generation;
  await whenReady();
  if (of !== generation || running) throw new EngineError('stopped', 'Another model was opened');
  const mine = { generation, since: performance.now() };
  /** What cannot be made was said before, and each section says what it lacks */
  const goOn = (error: EngineError) => { if (hasEquations || error.kind === 'stopped' || error.kind === 'gone') throw error; };
  running = mine;
  try {
    if (prepared !== of) {
      const opening = await engine.ask('open', { definition: live }).catch(goOn);
      if (opening?.isKept) kept = of;
      prepared = of;
    }
    if (hasEquations && solved !== of) {
      await engine.ask('solve', {});
      solved = of;
    }
    return await engine.ask(name, given);
  } finally {
    if (running === mine) {
      running = null;
      if (mine.generation !== generation) requestCalculation();
    }
  }
}
$('stop').addEventListener('click', () => {
  isHalted = true;
  engine.restart();
});

/** Adds a model to a list. Its texts can come from a file, so they are only ever text. */
function list(model: Model, where: HTMLElement, icon: string, hasDescription = false): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'row';
  const picture = document.createElement('span');
  picture.className = 'icon';
  setIcon(picture, icon);
  const text = document.createElement('span');
  const describe = () => {
    const { model_description: description } = model.definition.settings;
    text.replaceChildren(nameOf(model));
    if (!hasDescription || !description) return;
    const about = document.createElement('small');
    about.textContent = description;
    text.append(about);
  };
  describe();
  rows.set(model, describe);
  button.append(picture, text);
  button.addEventListener('click', () => void choose(model));
  buttons.set(model, button);
  const row = document.createElement('li');
  row.append(button);
  // One that is the user's can be renamed, duplicated and deleted, by swiping it, a long press, or the context menu
  if (where.id === 'opened') {
    const actions = html('div', 'actions', ...([['edit', 'Rename', renameModel], ['content_copy', 'Duplicate', duplicateModel], ['delete', 'Delete', deleteModel]] as const).map(([name, title, run]) => {
      const action = html('button', title === 'Delete' ? 'delete' : 'edit', html('span', 'icon'), html('small', '', title));
      action.type = 'button';
      action.setAttribute('aria-label', `${title} ${nameOf(model)}`);
      setIcon(action.firstElementChild as HTMLElement, name);
      action.addEventListener('click', () => { row.classList.remove('open'); void run(model); });
      return action;
    }));
    row.append(actions);
    withActions(row, button, actions);
  }
  where.append(row);
}
examples.forEach((model) => list(model, $('examples'), 'description'));
showTips($('tips'));

// My models: kept in this browser, and read again as a file is
const myModels = new MyModels({
  nameOf, files: importedFiles,
  freeName,
  mark: (model) => edits.get(model)?.kept,
  parted: (model, was, name) => {
    rows.get(model)?.();
    if (current === model) $('title').textContent = $('current-model').textContent = name;
    notice(`“${was}” was also changed or deleted in another tab. The version of this tab is kept as “${name}”.`);
  },
  failed: (error) => {
    console.warn(error);
    if (isKept) notice('The model could not be kept in this browser: its storage is full or not allowed, as in a private window. Download it to keep it.');
    describeKeeping(false);
  },
});
let isKept = true;
function describeKeeping(works: boolean): void {
  isKept = works;
  $('kept').textContent = works ? 'These are kept only in this browser, which can clear them: a download is the safe copy.' : 'These are not kept in this browser: download the ones that you want to keep.';
}
describeKeeping(true);

function freeName(asked: string): string {
  const taken = new Set([...buttons.keys()].map(nameOf));
  let name = asked;
  for (let n = 2; taken.has(name); n += 1) name = `${asked} ${n}`;
  return name;
}

/** Adds a model to "My models", and keeps it */
function addToMine(model: Model, icon: string): void {
  list(model, $('opened'), icon, true);
  $('opened-section').hidden = false;
  void myModels.add(model, icon);
}

void myModels.stored().then((stored) => {
  stored.forEach(({ model, icon }) => list(model, $('opened'), icon, true));
  if (stored.length) $('opened-section').hidden = false;
}).catch((error) => {
  console.warn(error);
  describeKeeping(false);
});

/** Reads a model that was kept, if it was not read yet or another tab wrote it since. False: it cannot be read, which was said. */
async function bringUp(model: Model): Promise<boolean> {
  try {
    const found = await myModels.newer(model);
    if (!found) {
      if (myModels.isUnread(model)) throw new FileError('It is no longer in this browser.');
      return true;
    }
    if (!canCalculate()) throw new FileError(`This browser is too old to open models. It needs ${OLDEST}, or newer.`);
    const { rules } = await loadRules();
    const read = await readModel(found.file, (json) => rules.migrate(json));
    delete model.archive;
    Object.assign(model, read, { name: found.about.name });
    edits.delete(model);
    myModels.read(model, found.about);
    rows.get(model)?.();
    return true;
  } catch (error) {
    console.warn(error);
    if (!myModels.isUnread(model)) return true; // (what is here can still be used)
    const why = error instanceof FileError || (error instanceof Error && error.name === 'MomdynError') ? ` ${error.message}` : '';
    notice(`“${nameOf(model)}” could not be read.${why} It is kept as it is.`);
    return false;
  }
}

let chosen = 0; // counts the presses on the lists: a model that is read after a later one was chosen is not opened
async function choose(model: Model): Promise<void> {
  drawer.open = false;
  notice(null);
  const mine = ++chosen;
  if (myModels.has(model)) editorPanel.leaveForm();
  if (myModels.isUnread(model)) {
    if ((await bringUp(model)) && mine === chosen) open(model);
    return;
  }
  // What is here is shown at once, and read again if another tab wrote it since
  open(model);
  if (await myModels.newer(model).catch(() => null) && mine === chosen && (await bringUp(model)) && mine === chosen) open(model);
}

/** A model with another name, and so without its history */
function rename(model: Model, name: string): void {
  model.name = name;
  model.definition = { ...model.definition, settings: { ...model.definition.settings, model_name: name } };
  edits.delete(model);
}

async function renameModel(model: Model): Promise<void> {
  if (current === model) editorPanel.leaveForm();
  const name = await askForName(nameOf(model));
  if (!name || name === nameOf(model) || !(await bringUp(model))) return;
  rename(model, name);
  rows.get(model)?.();
  buttons.get(model)?.closest('li')?.querySelectorAll('.actions button').forEach((action) => action.setAttribute('aria-label', `${action.textContent!.trim()} ${name}`));
  if (current === model) open(model);
  await myModels.write(model);
}

async function duplicateModel(model: Model): Promise<void> {
  if (current === model) editorPanel.leaveForm();
  await myModels.flush();
  if (!(await bringUp(model))) return;
  const name = freeName(nameOf(model));
  const copy: Model = { ...model };
  rename(copy, name);
  addToMine(copy, 'account_box');
}

async function deleteModel(model: Model): Promise<void> {
  if (!(await ask(`Delete ${nameOf(model)}?`, 'This removes the model from this device. It cannot be undone, but a copy you shared or exported is not affected.'))) return;
  if (current === model) editorPanel.leaveForm();
  try {
    await myModels.remove(model);
  } catch (error) {
    console.warn(error);
    return notice(`“${nameOf(model)}” could not be deleted from this browser.`);
  }
  buttons.get(model)?.closest('li')?.remove();
  buttons.delete(model);
  rows.delete(model);
  edits.delete(model);
  $('opened-section').hidden = !$('opened').childElementCount;
  if (current === model) open(first);
}

// Editing. The rules are those of the shared library, and run on the page. A change is made at once, and taken back if the engine cannot make
// the model of it.
type Library = typeof import('./engine/momdyn');
let library: Library | null = null; // there when the editor is open
/** The editor of a model, with its history, the changes that the engine could make, and the definition that the model has, as the editor writes it */
interface Edits { editor: Editor; made: Set<number>; kept: string; /** as it was opened or downloaded last */ saved: string; /** as it is shown */ shown: string }
const edits = new Map<Model, Edits>();

function edit(): Edits {
  let mine = edits.get(current);
  if (!mine) {
    const editor = new library!.Editor(current.definition);
    mine = { editor, made: new Set([editor.change]), kept: editor.definition, saved: editor.definition, shown: editor.definition }; // (the model as it was opened is never taken back)
    edits.set(current, mine);
  }
  return mine;
}

/** The model is another one after a change, an undo, or a change that was taken back */
function follow({ definition }: Change): void {
  const mine = edit();
  const { editor } = mine;
  const before = JSON.parse(mine.shown) as Definition; // (as the editor writes it, which can differ from the file)
  mine.shown = definition;
  live = JSON.parse(definition) as Definition;
  // Another name, speed of playing, or whether the equations are simplified leaves them and the motion as they are
  if (!editor.isEditing && !isHeld && finished === generation && mechanics(live) === mechanics(before)) {
    mine.made.add(editor.change);
    player.setSpeed(live.settings.playback_speed);
    equations.want(asksForSimplified(live));
    keep();
    describeHistory();
    describeEditor();
    return editorPanel.refresh();
  }
  generation += 1;
  unpick(); // (it may be of a part that is gone)
  if (live.settings.gravity_direction !== before.settings.gravity_direction) isNew = true; // (which way is up)
  isHeld = editor.isEditing;
  isHalted = goesOn = showsRecording = hasEquations = false;
  unload();
  equations.reset(asksForSimplified(live));
  parts.reset(live);
  if (!isHeld) keep();
  describeHistory();
  editorPanel.refresh();
  working('Preparing the diagram');
  requestCalculation();
}

/** Makes a change. Gives why it was refused. */
function change(make: () => Change | null): string | null {
  let outcome: Change | null;
  try {
    outcome = make();
  } catch (error) {
    console.warn(error); // (a mistake of ours: the model is as it was)
    return 'Something went wrong, and the change was not made.';
  }
  if (!outcome) return null;
  if (!outcome.applied) return outcome.reason ?? 'The change could not be made.';
  notice(null);
  follow(outcome);
  return null;
}

/** The changes are the model's from now on. Those of an example make a copy of it, and the example stays as it was. */
function keep(): void {
  const mine = edit();
  if (mine.editor.definition === mine.kept) return;
  mine.kept = mine.editor.definition;
  if (examples.includes(current)) {
    const { name } = current;
    const isRenamed = live.settings.model_name !== current.definition.settings.model_name;
    const copy: Model = { definition: live, ...(name !== undefined && !isRenamed && { name }) };
    edits.set(copy, mine);
    edits.delete(current);
    current = copy;
    addToMine(copy, 'account_box');
    buttons.forEach((button, of) => { if (of === copy) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
  } else {
    if (live.settings.model_name !== current.definition.settings.model_name) delete current.name;
    current.definition = live;
    myModels.changed(current);
  }
  $('current-model').textContent = nameOf(current);
  describeEditor();
  rows.get(current)?.();
}

/**
 * The models that could not be made as they were opened. Where the reason is a name that two components make, a change is kept though another
 * name still clashes: it takes one rename for each.
 */
const CLASH = /would be used twice/;
const unmade = new WeakSet<Model>();

/** The engine cannot make the model of the last change: the model goes back to the one before, and the reason is said */
function takeBack(reason: string): void {
  const mine = edits.get(current);
  if (!mine || mine.made.has(mine.editor.change)) return void unmade.add(current);
  if (unmade.has(current) && CLASH.test(reason)) return settle(null);
  const outcome = mine.editor.refuse(mine.editor.change, reason);
  if (!outcome) return;
  const why = outcome.reason ?? reason;
  const isSaid = editorPanel.refuse(why);
  follow(outcome);
  if (!isSaid) notice(why);
  settle(why);
}

/** Those who wait for what the engine says of the last change */
let waitingForCheck: ((reason: string | null) => void)[] = [];
function settle(reason: string | null): void {
  if (reason === null && engine.state.step === 'ready') edits.get(current)?.made.add(edits.get(current)!.editor.change);
  const waiting = waitingForCheck;
  waitingForCheck = [];
  waiting.forEach((tell) => tell(reason));
}

const checkedChange = (): Promise<string | null> =>
  (engine.state.step === 'ready' && prepared !== generation ? new Promise((resolve) => waitingForCheck.push(resolve)) : Promise.resolve(null));

function describeHistory(): void {
  const editor = edits.get(current)?.editor;
  for (const [id, words, label] of [['undo', 'Undo', editor?.undoLabel], ['redo', 'Redo', editor?.redoLabel]] as const) {
    const button = $<HTMLButtonElement>(id);
    button.disabled = !label;
    button.title = label ? `${words} ${label}` : words;
    button.setAttribute('aria-label', button.title);
  }
}
function step(name: 'undo' | 'redo'): void {
  const editor = edits.get(current)?.editor;
  if (!editor || editor.isEditing) return;
  const reason = change(() => editor[name]());
  if (reason) notice(reason);
}
setIcon($('undo'), 'undo');
setIcon($('redo'), 'redo');
$('undo').addEventListener('click', () => step('undo'));
$('redo').addEventListener('click', () => step('redo'));
document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  const name = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' && event.ctrlKey && !event.shiftKey ? 'redo' : null;
  // (in a text field these are the field's own)
  if (!name || (event.target as Element).closest?.('input:not([type=checkbox]), textarea, wa-dialog') || $<HTMLButtonElement>(name).disabled) return;
  event.preventDefault();
  step(name);
});

const typeOf = (kind: string) => kind === MESH ? 'body_mesh' : library!.rules.forms().find(({ form }) => form === kind)!.type;

/** The form for a new component, or for the one with a name. What it says is always made to the model as it was when it opened. */
function componentForm(kind: string, name: string | null, done: () => void): ComponentForm {
  const { rules } = library!;
  const { editor } = edit();
  const { definition, keys } = editor;
  const type = typeOf(kind);
  const fields = (name === null ? rules.newFormFields(kind, kind === 'Frame' ? 'Body' : undefined) : rules.formFields(definition, kind, name, keys)) ?? [];
  editor.beginSession();
  describeHistory();
  const file = kind === MESH && name === null ? chosenMesh : null;
  // The body of a file with materials of its own can have no color of the model's: it then has those of the file, as also when none is said
  const body = kind === MESH && name !== null ? live.components.find(({ type, args }) => type === 'body_mesh' && (args as { name?: string }).name === name) : undefined;
  const given = body?.args as { color?: string; mesh?: { asset?: string; filename?: string } } | undefined;
  const hasOwn = hasOwnMaterials(file ? file.asset : given?.mesh?.asset ?? given?.mesh?.filename);
  const instead = given ? shownColor(given.color, hasOwn) : null;
  if (instead) fields.forEach((field) => { if (field.key === 'color') field.text = instead; });
  return new ComponentForm(kind, name, {
    ...(file && { preset: newMeshTexts(file, (rules.pickerNames(definition, 'all_parents') ?? []).concat(rules.rows(definition, MESH, keys).map((row) => row.name))) }),
    ...(kind === MESH && { extra: (texts) => new MeshSection(texts, chooseMeshFile) }),
    fields,
    sections: (texts) => rules.formSections(kind, texts),
    names: (of) => (rules.pickerNames(definition, of, { keys }) ?? []).filter((other) => other !== name || !['Frame', 'Point', 'all_frames', 'all_points', 'all_parents'].includes(of)),
    speedChoices,
    colors: () => (hasOwn ? [{ name: NONE, hex: 'transparent' }, ...rules.bodyColors().filter((color) => color.name !== UNCHOSEN)] : rules.bodyColors()),
    optionTitle: (key, value) => rules.optionTitle(kind, key, value),
    apply: (values) => change(() => name === null ? editor.createInSession(type, values) : editor.editInSession(type, name, values)),
    checked: checkedChange,
    commit: () => endForm(() => editor.commitSession()),
    cancel: () => endForm(() => { change(() => editor.cancelSession()); }),
  }, done);
}
/** The settings are changed when their form is closed, as one change */
function settingsForm(done: () => void): ComponentForm {
  const { rules } = library!;
  const { editor } = edit();
  const fields = settingFields(editor.settings, rules.settingChoices());
  return new ComponentForm('Settings', undefined, {
    fields, waits: true, sections: settingSections, names: () => [], speedChoices: () => Promise.resolve([]), colors: () => [],
    optionTitle: (_, value) => value,
    apply: (values) => {
      const reason = settingProblem(values) ?? (Object.keys(values).length ? change(() => editor.applySettings(values)) : null);
      return reason && inFormWords(reason);
    },
    checked: checkedChange, commit: () => {}, cancel: () => {},
  }, done);
}

/** The form is closed: what waited for it is calculated now */
function endForm(end: () => void): void {
  end();
  if (isHeld) {
    isHeld = false;
    keep();
    requestCalculation();
  }
  describeHistory();
}

const speedChoices = () => whenFree('speedChoices', {});
/** Asks for something when no calculation runs, and waits for that as long as it takes */
async function whenFree<N extends 'speedChoices' | 'script'>(name: N, given: Requests[N]['arguments']): Promise<Requests[N]['result']> {
  const of = generation;
  while (engine.state.step !== 'ready' || running) {
    if (engine.state.step === 'failed' || engine.state.step === 'unsupported') throw new EngineError('gone', 'Python could not be started.');
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (of !== generation) throw new EngineError('stopped', 'The model was changed meanwhile.');
  }
  return askBetween(name, given);
}

// The 3D file of a mesh body is chosen, read and measured before its form opens
let chosenMesh: Imported | null = null;
const meshChooser = $<HTMLInputElement>('mesh-file');
meshChooser.accept = '.stl,.obj,.glb';
let useMesh: ((file: Imported) => void) | null = null;
function chooseMeshFile(use: (file: Imported) => void): void {
  useMesh = use;
  meshChooser.value = ''; // so that the same file can be chosen again
  meshChooser.click();
}
meshChooser.addEventListener('change', async () => {
  const [file, use, of] = [meshChooser.files?.[0], useMesh, generation];
  if (!file || !use) return;
  notice(null);
  try {
    const { importMesh } = await import('./mesh/import'); // (the loaders are fetched when a file is chosen)
    const imported = await importMesh(file.name, new Uint8Array(await file.arrayBuffer()));
    if (of !== generation && !editorPanel.hasForm) return; // (another model was opened meanwhile)
    keepMesh(imported);
    lost.clear();
    use(imported);
  } catch (error) {
    console.warn(error);
    notice(error instanceof FileError ? error.message : `${file.name} could not be read.`);
  }
});

// Downloads. They are made in the browser, and nothing is sent.
function download(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
/** The last simulation, and of which opening of a model: what the files of results are made from */
let results: { of: number; simulation: Simulation } | null = null;
/** The results of the model as it is now */
function resultsNow(): Simulation {
  if (results?.of !== generation) throw new Error('The model has no finished simulation. Try again when it has one.');
  return results.simulation;
}

function exportPage(): HTMLElement {
  const said = html('p', 'words');
  said.setAttribute('role', 'status');
  const choice = (title: string, about: string, make: () => Promise<string>): HTMLElement => {
    const button = html('button', 'filled-button', title);
    button.type = 'button';
    button.addEventListener('click', async () => {
      button.disabled = true;
      said.textContent = 'Preparing the file';
      said.textContent = await make().catch((error: Error) => `The file could not be made. ${error.message}`);
      button.disabled = false;
    });
    return html('section', 'export', html('p', '', about), button);
  };
  return html('div', '',
    choice('Save File', `The model as a .mbdz file, which this page and the MOMDYN apps open.${live.components.some(({ type }) => type === 'body_mesh') ? ' The files of its meshes are in it.' : ''}`, async () => {
      const mine = edit();
      const { definition } = mine.editor;
      const { file, missing } = await writeModel(definition, current.archive, new Date(), importedFiles);
      download(file, fileName(nameOf(current), 'mbdz'));
      mine.saved = definition;
      return `The file was downloaded.${missing.length ? ` It is without ${missing.join(', ')}, which was not in the file that the model came from.` : ''}`;
    }),
    choice('Python File', 'A script that simulates the model without MOMDYN. It needs Python with sympy, scipy and matplotlib.', async () => {
      if (engine.state.step !== 'ready') said.textContent = 'Waiting for Python';
      const name = fileName(nameOf(current), 'py');
      download(new Blob([await whenFree('script', { definition: edit().editor.definition })], { type: 'text/x-python' }), name);
      return 'The file was downloaded.';
    }),
    choice('Simulation Data (CSV)', 'The coordinates, speeds and sensors at each time step, for a spreadsheet or a script.', async () => {
      const { rules } = await loadRules(); // (the library writes it, the same in every app)
      download(new Blob([rules.csv(resultsNow())], { type: 'text/csv' }), fileName(`${nameOf(current)} simulation`, 'csv'));
      return 'The file was downloaded.';
    }),
    choice('Plot Images', 'The plots as PNG pictures, one for each group of curves. More than one come together in a zip file.', async () => {
      const images = await plotImages(resultsNow());
      if (!images.length) return 'There are no curves to draw.';
      if (images.length === 1) download(new Blob([images[0]![1]], { type: 'image/png' }), fileName(`${nameOf(current)} plots`, 'png'));
      else download(new Blob([writeZip(images)], { type: 'application/zip' }), fileName(`${nameOf(current)} plots`, 'zip'));
      return 'The file was downloaded.';
    }), said);
}
/** Whether something was changed that is neither kept in this browser nor downloaded */
const isUnsaved = () => [...edits].some(([model, { editor, saved }]) => editor.definition !== saved && editor.definition !== myModels.markOf(model));
addEventListener('beforeunload', (event) => {
  void myModels.flush();
  if (isUnsaved()) event.preventDefault();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void myModels.flush(); });

/** The documentation of a kind of component, to be read */
const helpText = (doc: string) => helpBlocks(doc).map((block) => {
  if (block.kind === 'argument') return html('p', '', html('b', '', block.name), ' ', ...(block.type ? [html('i', '', `(${block.type})`), ' '] : []), block.text);
  return html(block.kind === 'heading' ? 'h3' : 'p', '', block.text);
});
function showHelp(kind: string): void {
  $('help-content').replaceChildren(...helpText(library!.rules.help(kind) ?? ''));
  $<WaDialog>('help').label = kind;
  $<WaDialog>('help').open = true;
}

// The panel of the editor: a sidebar at the right, beside the content on a very wide window, and over it on others
const isBeside = matchMedia('(min-width: 1200px)');
const editorPanel = new EditorPanel($('editor'), {
  model: () => ({ definition: live, keys: edit().editor.keys }),
  rows: (definition, kind, keys) => library!.rules.rows(definition, kind, keys),
  say: notice,
  chooseMesh: (then) => chooseMeshFile((file) => {
    chosenMesh = file;
    then();
  }),
  form: componentForm,
  remove: async (kind, name) => {
    const reason = change(() => edit().editor.delete(typeOf(kind), name));
    if (reason) notice(reason);
  },
  settings: settingsForm,
  exports: exportPage,
  hasHelp: (kind) => library!.rules.help(kind) !== null,
  help: showHelp,
  warnings: () => library!.rules.warnings(live),
  onChange: describeEditor,
  focusTitle: () => $('editor-title').focus({ preventScroll: true }),
}, askToDelete);
/** Whether the panel is over the content, which then waits behind it */
const isOver = () => editorPanel.isOpen && !isBeside.matches;

function describeEditor(): void {
  if (editorPanel.isOpen && picked) unpick();
  const { title, subtitle, isOpen, hasBack, hasForm } = editorPanel;
  const over = isOver();
  if (over) player.pause();
  $('title').textContent = nameOf(current);
  $('editor-title').textContent = title;
  $('editor-subtitle').textContent = subtitle;
  $('editor-subtitle').hidden = !subtitle;
  $('editor-back').hidden = !hasBack;
  $('scrim').hidden = !over;
  document.querySelector('main')!.inert = $('sidebar').inert = over;
  // Undo, redo and messages go where they can be reached: on the panel while it covers their places
  const history = [$('undo'), $('redo')];
  if (over) $('editor-close').before(...history); else $('guide-open').before(...history); // (help, then the panel, stay at the end)
  history.forEach((button) => { button.hidden = over && hasForm; }); // (they wait for the form, and its title needs the room)
  (over ? $('editor') : $('messages')).append($('notice'));
  $('editor-toggle').setAttribute('aria-expanded', String(isOpen));
  const label = isOpen ? 'Close the editor' : 'Edit the model';
  $('editor-toggle').setAttribute('aria-label', label);
  $('editor-toggle').title = label;
}
function placeEditor(): void {
  $('editor').classList.toggle('over', !isBeside.matches);
  describeEditor();
}
isBeside.addEventListener('change', placeEditor);
for (const [id, icon] of [['editor-toggle', 'panel_right'], ['editor-back', 'arrow_back'], ['editor-close', 'close']] as const) setIcon($(id), icon);
$('editor-back').addEventListener('click', () => editorPanel.back());
function closeEditor(): void {
  editorPanel.close();
  $('editor-toggle').focus();
}
$('editor-close').addEventListener('click', closeEditor);
$('scrim').addEventListener('click', closeEditor);
$('editor').addEventListener('keydown', (event) => { if (event.key === 'Escape' && isOver()) closeEditor(); });
$('editor-toggle').addEventListener('click', async () => {
  if (editorPanel.isOpen) return editorPanel.close();
  if (!canCalculate()) return notice(`This browser is too old to edit models. It needs ${OLDEST}, or newer.`);
  try {
    library = await loadRules();
    editorPanel.open();
  } catch (error) {
    console.warn(error);
    notice('The editor could not be loaded.');
  }
});

/** Asks before something is deleted */
function ask(title: string, about: string): Promise<boolean> {
  const dialog = $<WaDialog>('delete');
  $('delete-title').textContent = title;
  $('delete-about').textContent = about;
  dialog.label = title;
  dialog.open = true;
  return new Promise((resolve) => {
    let isSure = false;
    $('delete-yes').onclick = () => { isSure = true; dialog.open = false; };
    $('delete-no').onclick = () => { dialog.open = false; };
    dialog.addEventListener('wa-after-hide', () => resolve(isSure), { once: true });
  });
}
function askToDelete(name: string): Promise<boolean> { return ask(`Delete ${name}?`, 'This removes it from the model. Undo brings it back.'); }

/** The new name of a model, or null */
function askForName(name: string): Promise<string | null> {
  const dialog = $<WaDialog>('rename');
  // (made when it is asked for: the settings have a field of the same name)
  const field = html('input', '');
  field.id = 'rename-name';
  field.autocomplete = 'off';
  field.maxLength = 200;
  $('rename-field').replaceChildren(html('label', '', 'Name', field));
  dialog.label = 'Rename model';
  const yes = $<HTMLButtonElement>('rename-yes');
  field.value = name;
  yes.disabled = false;
  field.oninput = () => { yes.disabled = !field.value.trim(); };
  dialog.open = true;
  return new Promise((resolve) => {
    let given: string | null = null;
    $<HTMLFormElement>('rename-form').onsubmit = (event) => {
      event.preventDefault();
      given = field.value.trim() || null;
      dialog.open = false;
    };
    $('rename-no').onclick = () => { dialog.open = false; };
    dialog.addEventListener('wa-after-show', () => field.select(), { once: true });
    dialog.addEventListener('wa-after-hide', () => { $('rename-field').replaceChildren(); dialog.label = ''; resolve(given); }, { once: true });
  });
}

// What is tapped in the diagram, as on the iPhone: a card says what it is, and leads to its form. Where the editor is beside, the form opens.
let picked: { found: Found[]; keys: string[]; at: number } | null = null;
function unpick(): void {
  picked = null;
  $('picked').hidden = true;
  viewer?.highlight([]);
}
function showPicked(): void {
  if (!picked) return;
  const { kind, name, summary } = picked.found[picked.at]!;
  $('picked-name').textContent = name;
  $('picked-kind').textContent = formTitle(kind);
  $('picked-summary').textContent = summary || 'Every value is at its default.';
  $('picked-next').hidden = picked.found.length < 2;
  $('picked').hidden = false;
  viewer?.highlight(picked.keys.filter((key) => componentsAt([key], picked!.found).includes(picked!.found[picked!.at]!)));
}
function editPicked(found: Found): void {
  unpick();
  editorPanel.editComponent(found.kind, found.name);
}
async function pick(keys: string[]): Promise<void> {
  if (!keys.length || !canCalculate()) return unpick();
  const of = generation;
  try {
    library = await loadRules();
  } catch (error) {
    console.warn(error);
    return notice('The part could not be looked up. Check the connection, and try again.');
  }
  if (of !== generation || editorPanel.hasForm) return; // (a form that is open is finished first)
  const all = Object.values(PAGES).flatMap(({ kinds = [] }) => kinds).flatMap((kind) =>
    library!.rules.rows(live, kind, edit().editor.keys).map(({ name, summary }): Found => ({ kind, name, summary })));
  const found = componentsAt(keys, all);
  if (!found.length) return unpick();
  if (isBeside.matches) return editPicked(found[0]!);
  picked = { found, keys, at: 0 };
  showPicked();
}
if (viewer) viewer.onTap = (keys) => void pick(keys);
for (const [id, icon] of [['picked-close', 'close'], ['picked-next', 'unfold_more'], ['picked-edit', 'edit']] as const) setIcon($(id), icon);
$('picked-close').addEventListener('click', () => { unpick(); canvas.focus(); });
$('picked-next').addEventListener('click', () => {
  if (!picked) return;
  picked.at = (picked.at + 1) % picked.found.length;
  showPicked();
});
$('picked-edit').addEventListener('click', () => {
  const found = picked?.found[picked.at];
  if (found) editPicked(found);
});
$('picked').addEventListener('keydown', (event) => { if (event.key === 'Escape') { unpick(); canvas.focus(); } });

// The help, at the right end of the bar
const guide = $<WaDrawer>('guide');
const helpSheet = new HelpSheet(guide, () => { guide.open = false; }, async (kind) => {
  if (!canCalculate()) throw new Error(`This browser is too old to show this help. It needs ${OLDEST}, or newer.`);
  const loaded = await loadRules().catch(() => { throw new Error('The help could not be loaded. Check the connection, and try again.'); });
  const doc = loaded.rules.help(kind);
  return doc === null ? null : helpText(doc);
});
setIcon($('guide-open'), 'help_outline');
$('guide-open').addEventListener('click', () => {
  helpSheet.reset();
  guide.open = true;
});

// A new model: its settings are asked for first, in a sheet from the bottom, as on the phones
const sheet = $<WaDrawer>('create');
// (its form goes with it: the fields of the settings must be on the page once)
sheet.addEventListener('wa-after-hide', (event) => { if (event.target === sheet && !sheet.open) $('create-form').replaceChildren(); });
async function createModel(): Promise<void> {
  drawer.open = false;
  notice(null);
  if (!canCalculate()) return notice(`This browser is too old to create models. It needs ${OLDEST}, or newer.`);
  try {
    library = await loadRules();
  } catch (error) {
    console.warn(error);
    return notice('A model could not be created. Check the connection, and try again.');
  }
  const { Editor, rules } = library;
  const editor = new Editor({ schema: 2, settings: {}, components: [] });
  let isMade = false;
  const form = new ComponentForm('Settings', undefined, {
    fields: settingFields(editor.settings, rules.settingChoices()), waits: true, sections: settingSections,
    names: () => [], speedChoices: () => Promise.resolve([]), colors: () => [], optionTitle: (_, value) => value,
    apply: (values) => {
      const problem = settingProblem(values);
      if (problem || !Object.keys(values).length) return problem;
      const outcome = editor.applySettings(values);
      // (nothing is being changed here, so only what is wrong is said)
      return outcome && !outcome.applied ? inFormWords(outcome.reason ?? 'The settings could not be used.').replace(/^Could not change the settings\. /, '') : null;
    },
    checked: () => Promise.resolve(null), commit: () => { isMade = true; }, cancel: () => {},
  }, () => {
    sheet.open = false;
    if (isMade) addNew(editor);
  });
  form.element.setAttribute('aria-label', 'Settings of the new model');
  form.element.querySelector('[type=submit]')!.textContent = 'Create';
  $('create-form').replaceChildren(form.element);
  sheet.open = true;
}

/** The new model goes to "My models", with a name that no other in the lists has, and is opened */
function addNew(editor: Editor): void {
  const asked = editor.settings.model_name;
  const name = freeName(asked);
  if (name !== asked) editor.applySettings({ model_name: name });
  const model: Model = { name, definition: JSON.parse(editor.definition) as Definition };
  addToMine(model, 'account_box');
  open(model);
}
$('create-model').addEventListener('click', () => void createModel());

// Files
function notice(text: string | null): void {
  $('notice-text').textContent = text;
  $('notice').hidden = text === null;
}
setIcon($('notice-close'), 'close');
$('notice-close').addEventListener('click', () => notice(null));

/** Opens a model from a file. One that cannot be read leaves the model that is open as it is. */
async function openFile(file: File): Promise<void> {
  drawer.open = false;
  notice(null);
  try {
    if (!canCalculate()) throw new FileError(`This browser is too old to open models. It needs ${OLDEST}, or newer.`);
    const { rules } = await loadRules();
    const model = await readModel(file, (json) => rules.migrate(json));
    // A model that is kept already is opened, and not added again
    const same = myModels.same(await digestOf(model.definition, (mesh) => model.meshes?.has(mesh) === true));
    if (same) return void choose(same);
    addToMine(model, 'file_download');
    open(model);
  } catch (error) {
    console.warn(error);
    const isOurs = error instanceof FileError || (error instanceof Error && error.name === 'MomdynError');
    // (the library's own words are for the apps, which can be updated)
    const schema = (error as { kind?: string; schema?: number } | null)?.kind === 'newerThanApp' ? (error as { schema?: number }).schema : null;
    if (schema) return notice(`This model was made with a newer version of MOMDYN (model format ${schema}), which this page cannot open yet.`);
    notice(isOurs ? (error as Error).message : 'The file could not be read.');
  }
}
const chooser = $<HTMLInputElement>('file');
$('open-file').addEventListener('click', () => chooser.click());
// (It takes any file: phones do not know what a .mbdz is, and would not let it be chosen)
chooser.addEventListener('change', () => {
  const file = chooser.files?.[0];
  chooser.value = ''; // so that the same file can be chosen again
  if (file) void openFile(file);
});
const hasFile = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
document.addEventListener('dragover', (event) => {
  if (!hasFile(event)) return;
  event.preventDefault();
  $('drop').hidden = false;
});
document.addEventListener('dragleave', (event) => { if (!event.relatedTarget) $('drop').hidden = true; });
document.addEventListener('drop', (event) => {
  $('drop').hidden = true;
  if (!hasFile(event)) return;
  event.preventDefault();
  const files = event.dataTransfer!.files;
  if (files.length > 1) notice('One file can be opened at a time.');
  else if (files[0]) void openFile(files[0]);
});

// The list of models is a pane on a wide window, and a drawer on a narrow one
const wide = matchMedia('(min-width: 840px)');
function placeModels(): void {
  drawer.open = false;
  (wide.matches ? $('sidebar') : drawer).append(models);
  describeMenu();
}
function describeMenu(): void {
  const isShown = wide.matches ? !app.classList.contains('no-sidebar') : drawer.open;
  menu.setAttribute('aria-expanded', String(isShown));
  setIcon(menu, isShown ? 'menu_open' : 'menu'); // (the icons of the Android app: open, it says that it closes)
  menu.setAttribute('aria-label', isShown ? 'Hide the list of models' : 'Open the list of models');
}
menu.addEventListener('click', () => {
  if (wide.matches) {
    app.classList.add('slides'); // (from now on, so that the sidebar does not slide in as the page loads)
    app.classList.toggle('no-sidebar');
  } else drawer.open = !drawer.open;
  describeMenu();
});
drawer.addEventListener('wa-after-hide', describeMenu);
wide.addEventListener('change', placeModels);
placeModels();
placeEditor();

// What the engine is doing: the start of Python, and then the model that is open
function pill(step: string, text: string, title = '', part?: number): void {
  const bar = $<WaProgressBar>('engine-bar');
  plots.explain({
    empty: 'There are no plots yet. Add a joint and a body to start.', halted: 'There are no plots, as the calculation was stopped.', refused: 'There are no plots, as this model could not be simulated.',
    failed: 'There are no plots, as Python could not be started.', unsupported: 'There are no plots, as this browser is too old to simulate the model.',
  }[step] ?? 'The plots come with the simulation.');
  parts.explain({
    halted: 'This is not written, as the calculation was stopped.', failed: 'This is not written, as Python could not be started.',
    unsupported: 'This is not written, as this browser is too old to work it out.',
  }[step] ?? 'This comes when the model has been simulated.');
  equations.explain({
    empty: 'There are no equations yet. Add a joint and a body to start.', halted: 'There are no equations, as the calculation was stopped.', refused: 'There are no equations, as this model could not be made.',
    failed: 'There are no equations, as Python could not be started.', unsupported: 'There are no equations, as this browser is too old to derive them.',
  }[step] ?? 'The equations come when they are derived.');
  const isOver = ['done', 'empty', 'refused', 'failed', 'halted', 'held', 'unsupported'].includes(step);
  const isNews = $('engine').dataset.step !== step || $('engine-text').textContent !== text;
  $('engine').dataset.step = step;
  if ($('engine-text').textContent !== text) $('engine-text').textContent = text; // (a screen reader says each change)
  $('engine').title = title;
  setIcon($('engine-icon'), step === 'done' ? 'check_circle' : step === 'empty' ? 'info' : isOver && step !== 'held' ? 'error' : 'hourglass_top');
  bar.hidden = isOver;
  bar.indeterminate = part === undefined || part >= 1;
  if (part !== undefined) bar.value = Math.round(part * 100);
  // The button of the message is for where that of the slider is taken, to play a recording
  const hasRetry = (step === 'failed' || step === 'halted') && isAnimated;
  $('retry').hidden = !hasRetry;
  $('retry').textContent = step === 'halted' ? 'Calculate again' : 'Try again';
  // Why there is nothing to play stays in the place of the time, when the message has gone
  if ((step === 'refused' || step === 'empty') && !isAnimated) $('time').textContent = text.length > 160 ? `${text.slice(0, 157)}...` : text;
  describePlay();
  if (!isNews) return;
  // A message goes away after a moment, as in the phone apps. One about work that goes on stays, and one with a button to press.
  clearTimeout(fading);
  $('engine').classList.remove('gone');
  const lasts = step === 'done' ? 2000 : step === 'unsupported' ? 8000 : 4000;
  if (isOver && !hasRetry) fading = window.setTimeout(() => $('engine').classList.add('gone'), lasts);
}
let fading = 0;
function working(text: string, part?: number): void {
  if (engine.state.step === 'ready' && !isHalted) pill('working', text, '', part);
}
function describeEngine(state: EngineState): void {
  performance.mark(`engine-${state.step}`);
  if (state.step === 'idle') prepared = solved = null;
  if (state.step === 'failed') settle(null);
  const waiting = waitingForPython;
  waitingForPython = [];
  waiting.forEach((look) => look());
  // The results of the model are on the page: that Python starts again for its equations does not change them
  if (finished === generation && !isHalted) return;
  // (Python starts again after a stop, which is not for this model)
  if (isHalted && state.step !== 'failed') return pill('halted', 'Stopped');
  switch (state.step) {
    case 'idle': return pill('working', 'Waiting to start Python');
    case 'downloading': return pill('working', 'Loading Python', '', state.part);
    case 'loading': return pill('working', 'Loading the symbolic math');
    case 'ready':
      pill('working', 'Preparing the diagram', `Python ${state.python}, sympy ${state.sympy}, in ${state.seconds.toFixed(1)} s`);
      return requestCalculation();
    case 'failed': return pill('failed', 'Python could not be started', state.message);
    case 'unsupported':
      pill('unsupported', `This browser is too old to calculate. It needs ${OLDEST}, or newer. Cart and Pendulum is a recording, and plays here too.`);
      return tell();
  }
}
function retry(): void {
  if (!isHalted) return engine.restart();
  isHalted = false;
  if (engine.state.step === 'failed') return engine.restart();
  describeEngine(engine.state); // which calculates it, if Python is ready
}
$('retry').addEventListener('click', retry);

/** Keeps the files of Python in the browser, as GitHub Pages lets them expire after ten minutes */
async function keepFiles(): Promise<void> {
  if (!canCalculate()) return;
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    await Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(resolve, 2000))]);
  } catch (error) {
    console.warn('The files of Python will not be kept', error);
  }
}

tabs.choose('diagram-tab');
open(first);
requestAnimationFrame(() => {
  performance.mark('usable');
  setTimeout(() => void keepFiles().then(() => engine.start()));
});
