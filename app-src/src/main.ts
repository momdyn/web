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
import { coordinatesAt, type Motion, Player } from './diagram/player';
import { inWords } from './diagram/shapes';
import { Viewer } from './diagram/viewer';
import { Engine, EngineError } from './engine/client';
import type { EngineState } from './engine/protocol';
import { canCalculate, OLDEST } from './engine/support';
import { type Example, examples } from './examples';
import { setIcon } from './ui/icons';
import { chooseTheme, chosenTheme, startTheme, type Theme } from './ui/themeChoice';

function $<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
const engine = new Engine(describeEngine);
const app = $('app');
const canvas = $<HTMLCanvasElement>('diagram');
const play = $<HTMLButtonElement>('play');
const seek = $<WaSlider>('seek');
const drawer = $<WaDrawer>('drawer');
const menu = $<HTMLButtonElement>('menu');
const models = $('models');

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
  viewer.footer = $('controls').offsetHeight;
} catch (error) {
  console.error(error);
  // (`open` says so in its place)
}

// The theme
startTheme(() => {
  const dark = document.documentElement.classList.contains('wa-dark');
  setIcon($('theme').querySelector('button')!, dark ? 'dark_mode' : 'light_mode');
  viewer?.setBackground(getComputedStyle(document.documentElement).getPropertyValue('--diagram').trim());
});
const markTheme = () => $('theme').querySelectorAll<WaDropdownItem>('wa-dropdown-item').forEach((item) => { item.checked = item.value === chosenTheme(); });
markTheme();
$('theme').addEventListener('wa-select', (event) => {
  chooseTheme((event as CustomEvent<{ item: WaDropdownItem }>).detail.item.value as Theme);
  queueMicrotask(markTheme);
});

// Playing
const player = new Player(
  (time, coordinates) => {
    viewer?.move(coordinates);
    seek.value = time;
    $('time').textContent = `${time.toFixed(2)} / ${player.duration.toFixed(2)}`;
  },
  (isPlaying) => {
    setIcon(play, isPlaying ? 'pause' : 'play_arrow');
    play.setAttribute('aria-label', isPlaying ? 'Pause the animation' : 'Play the animation');
  },
);
play.addEventListener('click', () => player.toggle());
seek.addEventListener('input', () => player.seek(Number(seek.value)));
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

// The models
let current = examples[0]!;
let generation = 0; // counts the models that were opened: what is calculated for an earlier one is dropped

function open(example: Example): void {
  const { settings } = example.definition;
  const { recording } = example;
  current = example;
  generation += 1;
  $('title').textContent = settings.model_name ?? 'Model';
  for (const [i, button] of $('examples').querySelectorAll('button').entries()) {
    if (examples[i] === example) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
  }
  player.load(null);
  if (recording) {
    showScene(recording.scene);
    playable(recording.simulation);
  } else {
    viewer?.clear();
    canvas.setAttribute('aria-label', '3D diagram of the model, not ready yet');
    seek.value = 0;
    seek.disabled = play.disabled = true;
    $('time').textContent = '';
  }
  tell();
  requestCalculation();
}

/** The calculation that runs: for which opening of a model, and since when */
let running: { generation: number; since: number } | null = null;
const PATIENCE = 1500;

/**
 * Calculates the model that is open, once Python is there: until then nothing is asked, and `describeEngine` calls this again.
 * A calculation for an earlier model is waited for if it is short. A long one is stopped, which costs a new start of Python.
 */
function requestCalculation(): void {
  if (engine.state.step !== 'ready') return;
  if (!running) return void calculate();
  const earlier = running;
  setTimeout(() => {
    if (running === earlier && earlier.generation !== generation) engine.restart();
  }, Math.max(0, earlier.since + PATIENCE - performance.now()));
}

function showScene(scene: SceneDescription, keepsView = false): void {
  const { settings } = current.definition;
  canvas.setAttribute('aria-label', inWords(scene.objects));
  viewer?.show(scene, settings.approximate_size ?? 1, settings.gravity_direction, keepsView);
}

function playable(simulation: Motion, goesOn = false): void {
  seek.max = simulation.times[simulation.times.length - 1] ?? 1;
  if (goesOn) player.exchange(simulation); else player.load(simulation);
  const length = simulation.times[simulation.times.length - 1] ?? 0;
  viewer?.makeRoom(Array.from({ length: 60 }, (_, i) => coordinatesAt(simulation, (i / 59) * length)), coordinatesAt(simulation, player.time));
  seek.disabled = play.disabled = false;
}

/** The diagram, the equations, and the simulation of the model that is open. A recording is shown until they are there. */
async function calculate(): Promise<void> {
  const mine = generation;
  running = { generation: mine, since: performance.now() };
  const isRecorded = current.recording !== undefined;
  const isStale = () => mine !== generation;
  try {
    working('Preparing the diagram');
    const { scene } = await engine.ask('open', { definition: current.definition });
    if (isStale()) return;
    showScene(scene, isRecorded);
    if (isRecorded) player.seek(player.time);
    working('Generating the equations of motion');
    const began = performance.now();
    await engine.ask('solve', {});
    if (isStale()) return;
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
    running = null;
    if (isStale()) requestCalculation(); // for the last model that was opened meanwhile, and none before it
  }
}
$('examples').append(...examples.map((example) => {
  const { settings } = example.definition;
  const button = document.createElement('button');
  const about = document.createElement('span');
  about.textContent = settings.model_description ?? '';
  button.type = 'button';
  button.append(settings.model_name ?? 'Model', about);
  button.addEventListener('click', () => { open(example); drawer.open = false; });
  const row = document.createElement('li');
  row.append(button);
  return row;
}));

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
  const isOver = ['done', 'refused', 'failed', 'unsupported'].includes(step);
  $('engine').dataset.step = step;
  if ($('engine-text').textContent !== text) $('engine-text').textContent = text; // (a screen reader says each change)
  $('engine').title = title;
  setIcon($('engine-icon'), step === 'done' ? 'check_circle' : isOver ? 'error' : 'hourglass_top');
  bar.hidden = isOver;
  bar.indeterminate = part === undefined || part >= 1;
  if (part !== undefined) bar.value = Math.round(part * 100);
  $('retry').hidden = step !== 'failed';
}
function working(text: string, part?: number): void {
  if (engine.state.step === 'ready') pill('working', text, '', part);
}
function describeEngine(state: EngineState): void {
  performance.mark(`engine-${state.step}`);
  switch (state.step) {
    case 'idle': return pill('working', 'Waiting to start Python');
    case 'downloading': return pill('working', 'Loading Python', '', state.part);
    case 'loading': return pill('working', 'Loading the symbolic math');
    case 'ready':
      pill('working', 'Preparing the diagram', `Python ${state.python}, sympy ${state.sympy}, in ${state.seconds.toFixed(1)} s`);
      return requestCalculation();
    case 'failed': return pill('failed', 'Python could not be started', state.message);
    case 'unsupported':
      pill('unsupported', `This browser is too old to calculate. It needs ${OLDEST}, or newer. The first example is a recording, and plays here too.`);
      return tell();
  }
}
$('retry').addEventListener('click', () => engine.restart());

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

describeEngine(engine.state);
open(examples[0]!);
requestAnimationFrame(() => {
  performance.mark('usable');
  setTimeout(() => void keepFiles().then(() => engine.start()));
});
