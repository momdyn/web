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
import { Player } from './diagram/player';
import { inWords } from './diagram/shapes';
import { Viewer } from './diagram/viewer';
import { Engine } from './engine/client';
import type { EngineState } from './engine/protocol';
import { type Recording, recordings } from './examples';
import { setIcon } from './ui/icons';
import { chooseTheme, chosenTheme, startTheme, type Theme } from './ui/themeChoice';

function $<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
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

// The diagram
let viewer: Viewer | null = null;
try {
  viewer = new Viewer(canvas);
  viewer.footer = $('controls').offsetHeight;
} catch (error) {
  console.error(error);
  $('message').textContent = 'The 3D view needs WebGL, which this browser does not offer.';
  $('message').hidden = false;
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
function open(recording: Recording): void {
  $('title').textContent = recording.name;
  canvas.setAttribute('aria-label', inWords(recording.scene.objects));
  viewer?.show(recording.scene, recording.settings.approximate_size, recording.settings.gravity_direction);
  seek.max = recording.simulation.times.at(-1) ?? 1;
  player.load(recording.simulation);
  seek.disabled = play.disabled = false;
  for (const button of $('examples').querySelectorAll('button')) {
    if (button.dataset.name === recording.name) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
  }
}
$('examples').append(...recordings.map((recording) => {
  const button = document.createElement('button');
  const about = document.createElement('span');
  about.textContent = recording.description;
  button.type = 'button';
  button.dataset.name = recording.name;
  button.append(recording.name, about);
  button.addEventListener('click', () => { open(recording); drawer.open = false; });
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

// The engine starts once there is something to see
function show(state: EngineState): void {
  const bar = $<WaProgressBar>('engine-bar');
  const texts: Record<EngineState['step'], string> = {
    idle: 'Waiting to start Python',
    downloading: 'Loading Python',
    starting: 'Starting Python',
    loading: 'Loading the symbolic math',
    ready: 'Python is ready',
    failed: 'Python could not be started',
  };
  $('engine').dataset.step = state.step;
  $('engine-text').textContent = texts[state.step];
  $('engine').title = state.step === 'ready' ? `Python ${state.python}, sympy ${state.sympy}, in ${state.seconds.toFixed(1)} s` : state.step === 'failed' ? state.message : '';
  setIcon($('engine-icon'), state.step === 'ready' ? 'check_circle' : state.step === 'failed' ? 'error' : 'hourglass_top');
  bar.hidden = state.step === 'ready' || state.step === 'failed';
  bar.indeterminate = state.step !== 'downloading' || state.part >= 1;
  if (state.step === 'downloading') bar.value = Math.round(state.part * 100);
  $('retry').hidden = state.step !== 'failed';
  performance.mark(`engine-${state.step}`);
}
const engine = new Engine(show);
$('retry').addEventListener('click', () => engine.restart());

/** Keeps the files of Python in the browser, as GitHub Pages lets them expire after ten minutes */
async function keepFiles(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    await Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(resolve, 2000))]);
  } catch (error) {
    console.warn('The files of Python will not be kept', error);
  }
}

show(engine.state);
open(recordings[0]!);
requestAnimationFrame(() => {
  performance.mark('usable');
  setTimeout(() => void keepFiles().then(() => engine.start()));
});
