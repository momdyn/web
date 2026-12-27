import '@awesome.me/webawesome/dist/styles/themes/default.css';
import '@awesome.me/webawesome/dist/components/drawer/drawer.js';
import '@awesome.me/webawesome/dist/components/dropdown/dropdown.js';
import '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js';
import '@awesome.me/webawesome/dist/components/progress-bar/progress-bar.js';
import '@awesome.me/webawesome/dist/components/slider/slider.js';
import type WaDrawer from '@awesome.me/webawesome/dist/components/drawer/drawer.js';
import type WaDropdownItem from '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js';
import type WaProgressBar from '@awesome.me/webawesome/dist/components/progress-bar/progress-bar.js';
import type WaSlider from '@awesome.me/webawesome/dist/components/slider/slider.js';
import type { SceneDescription } from './diagram/kinematics';
import { coordinatesAt, Player } from './diagram/player';
import { inWords, withoutShape } from './diagram/shapes';
import { Viewer } from './diagram/viewer';
import { Engine, EngineError } from './engine/client';
import type { EngineState, RequestName, Requests } from './engine/protocol';
import { EquationsPanel } from './equations/panel';
import { canCalculate, OLDEST } from './engine/support';
import { loadRules } from './engine/rules';
import { examples, first, type Model } from './examples';
import { readModel } from './files/modelFile';
import { FileError } from './files/zip';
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
setIcon(menu, 'menu');
setIcon(play, 'play_arrow');
setIcon($('view').querySelector('button')!, 'view_in_ar');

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
    setIcon(play, isPlaying ? 'pause' : 'play_arrow');
    play.setAttribute('aria-label', isPlaying ? 'Pause the animation' : 'Play the animation');
    if (!isPlaying) plots.show(player.time, false);
  },
);
play.addEventListener('click', () => player.toggle());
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
  if (value === 'everything') viewer?.showEverything(); else viewer?.zoom(value === 'in' ? 0.75 : 1 / 0.75);
});

// The diagram and the report, of which one is shown. The other stays as it is: the time, the camera, and the place in the report.
let place = 0;
report.addEventListener('scroll', () => { if (!report.hidden) place = report.scrollTop; }, { passive: true });
const tabs = new Tabs($('destinations'), (id) => {
  const isReport = id === 'report-tab';
  $('content').dataset.page = isReport ? 'report' : 'diagram';
  if (isReport) {
    player.pause(); // (what plays is not seen there)
    report.scrollTop = place;
  }
  makeRoom();
  plots.show(player.time, false);
  void fillReport();
});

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
let generation = 0; // counts the models that were opened: what is calculated for an earlier one is dropped

const buttons = new Map<Model, HTMLButtonElement>(); // in the list of models

function open(model: Model): void {
  const { recording } = model;
  current = model;
  generation += 1;
  isHalted = goesOn = false;
  if (engine.state.step !== 'ready') describeEngine(engine.state); // (it may have said that the model before was stopped)
  notice(null);
  $('title').textContent = $('current-model').textContent = model.definition.settings.model_name ?? 'Model';
  report.scrollTop = place = 0;
  buttons.forEach((button, of) => { if (of === model) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
  player.load(null);
  equations.reset();
  parts.reset(model.definition);
  if (recording) {
    showScene(recording.scene);
    playable(recording.simulation);
  } else {
    viewer?.clear();
    plots.load(null);
    canvas.setAttribute('aria-label', '3D diagram of the model, not ready yet');
    seek.value = 0;
    seek.disabled = play.disabled = true;
    $('time').textContent = '';
  }
  tell();
  working('Preparing the diagram'); // (it may have to wait for something of the model before)
  requestCalculation();
}

/** The calculation that runs: for which opening of a model, and since when */
let running: { generation: number; since: number } | null = null;
/** Whether the user stopped the calculation of the model that is open */
let isHalted = false;
const PATIENCE = 1500;
/** The opening whose results are on the page already: after a new start of the worker it is not calculated again by itself */
let finished = -1;
/** The opening whose model the worker has. Null after a new start. */
let solved: number | null = null;
/** Whether the equations of the model that is open could be derived */
let hasEquations = false;

/**
 * Calculates the model that is open, once Python is there: until then nothing is asked, and `describeEngine` calls this again.
 * A calculation for an earlier model is waited for if it is short. A long one is stopped, which costs a new start of Python.
 */
function requestCalculation(): void {
  if (engine.state.step !== 'ready' || isHalted || finished === generation) return;
  if (!running) return void calculate();
  const earlier = running;
  setTimeout(() => {
    if (running === earlier && earlier.generation !== generation) engine.restart();
  }, Math.max(0, earlier.since + PATIENCE - performance.now()));
}

function showScene(scene: SceneDescription, keepsView = false): void {
  const { settings } = current.definition;
  canvas.setAttribute('aria-label', inWords(scene.objects));
  viewer?.show(scene, settings.approximate_size ?? 1, settings.gravity_direction, current.meshes, keepsView);
  const boxes = withoutShape(scene.objects, current.meshes);
  if (boxes.length) notice(`The file does not have a shape that can be drawn for ${boxes.slice(0, 3).join(', ')}${boxes.length > 3 ? ' and others' : ''}. A box is drawn in its place.`);
}

function playable(simulation: Plotted, goesOn = false): void {
  const speed = current.definition.settings.playback_speed;
  seek.max = simulation.times[simulation.times.length - 1] ?? 1;
  plots.load(simulation);
  if (goesOn) player.exchange(simulation); else player.load(simulation, speed);
  const length = simulation.times[simulation.times.length - 1] ?? 0;
  viewer?.makeRoom(Array.from({ length: 60 }, (_, i) => coordinatesAt(simulation, (i / 59) * length)), coordinatesAt(simulation, player.time));
  seek.disabled = play.disabled = false;
}

/** The diagram, the equations, and the simulation of the model that is open. A recording is shown until they are there. */
async function calculate(): Promise<void> {
  const mine = generation;
  running = { generation: mine, since: performance.now() };
  equations.reset();
  parts.reset(current.definition);
  const isRecorded = current.recording !== undefined;
  const isStale = () => mine !== generation;
  const isLong = setTimeout(() => { $('stop').hidden = isStale(); }, 1000);
  try {
    working('Preparing the diagram');
    solved = null;
    hasEquations = false;
    const { scene } = await engine.ask('open', { definition: current.definition });
    if (isStale()) return;
    showScene(scene, isRecorded);
    if (isRecorded) player.seek(player.time);
    working('Generating the equations of motion');
    const began = performance.now();
    await engine.ask('solve', {});
    if (isStale()) return;
    solved = mine;
    hasEquations = true;
    working('Simulating');
    const simulation = await engine.ask('simulate', {}, (part) => { if (!isStale()) working('Simulating', part); });
    if (isStale()) return;
    playable(simulation, isRecorded);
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
      finished = solved = mine;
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
    if (solved !== of) {
      await engine.ask('open', { definition: current.definition }).catch(goOn);
      if (hasEquations) await engine.ask('solve', {});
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
function list(model: Model, where: HTMLElement, icon: string, name: string, description = ''): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'row';
  const picture = document.createElement('span');
  picture.className = 'icon';
  setIcon(picture, icon);
  const text = document.createElement('span');
  text.append(name);
  if (description) {
    const about = document.createElement('small');
    about.textContent = description;
    text.append(about);
  }
  button.append(picture, text);
  button.addEventListener('click', () => { open(model); drawer.open = false; });
  buttons.set(model, button);
  const row = document.createElement('li');
  row.append(button);
  where.append(row);
}
examples.forEach(({ name, model }) => list(model, $('examples'), 'description', name));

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
    const { model_name: name, model_description: description } = model.definition.settings;
    list(model, $('opened'), 'file_download', name ?? 'Model', description);
    $('opened-section').hidden = false;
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
  menu.setAttribute('aria-label', isShown ? 'Hide the list of models' : 'Open the list of models');
}
menu.addEventListener('click', () => {
  if (wide.matches) app.classList.toggle('no-sidebar'); else drawer.open = !drawer.open;
  describeMenu();
});
drawer.addEventListener('wa-after-hide', describeMenu);
wide.addEventListener('change', placeModels);
placeModels();

// What the engine is doing: the start of Python, and then the model that is open
function pill(step: string, text: string, title = '', part?: number): void {
  const bar = $<WaProgressBar>('engine-bar');
  plots.explain({
    halted: 'There are no plots, as the calculation was stopped.', refused: 'There are no plots, as this model could not be simulated.',
    failed: 'There are no plots, as Python could not be started.', unsupported: 'There are no plots, as this browser is too old to simulate the model.',
  }[step] ?? 'The plots come with the simulation.');
  parts.explain({
    halted: 'This is not written, as the calculation was stopped.', failed: 'This is not written, as Python could not be started.',
    unsupported: 'This is not written, as this browser is too old to work it out.',
  }[step] ?? 'This comes when the model has been simulated.');
  equations.explain({
    halted: 'There are no equations, as the calculation was stopped.', refused: 'There are no equations, as this model could not be made.',
    failed: 'There are no equations, as Python could not be started.', unsupported: 'There are no equations, as this browser is too old to derive them.',
  }[step] ?? 'The equations come when they are derived.');
  const isOver = ['done', 'refused', 'failed', 'halted', 'unsupported'].includes(step);
  $('engine').dataset.step = step;
  if ($('engine-text').textContent !== text) $('engine-text').textContent = text; // (a screen reader says each change)
  $('engine').title = title;
  setIcon($('engine-icon'), step === 'done' ? 'check_circle' : isOver ? 'error' : 'hourglass_top');
  bar.hidden = isOver;
  bar.indeterminate = part === undefined || part >= 1;
  if (part !== undefined) bar.value = Math.round(part * 100);
  $('retry').hidden = step !== 'failed' && step !== 'halted';
  $('retry').textContent = step === 'halted' ? 'Calculate again' : 'Try again';
}
function working(text: string, part?: number): void {
  if (engine.state.step === 'ready' && !isHalted) pill('working', text, '', part);
}
function describeEngine(state: EngineState): void {
  performance.mark(`engine-${state.step}`);
  if (state.step === 'idle') solved = null;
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
$('retry').addEventListener('click', () => {
  if (!isHalted) return engine.restart();
  isHalted = false;
  if (engine.state.step === 'failed') return engine.restart();
  describeEngine(engine.state); // which calculates it, if Python is ready
});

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
