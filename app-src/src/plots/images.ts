// The results of a simulation as files: the numbers as CSV, as the phone apps write them, and the plots as pictures.
import { axis, axisEnds, type CurveSet, curveSets, extent, nameParts, type Plotted, pointsToDraw, valueAt } from './curves';

/** A field of a CSV file. Names come from models: none may split its field, or be taken for a formula by a spreadsheet. */
const field = (text: string) => {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** Time, then the coordinates, the speeds, and the sensors */
export function csv({ times, states, names, sensors = [], sensorNames = [] }: Plotted): string {
  const lines = [['Time [sec]', ...names, ...sensorNames].map(field).join(',')];
  for (let i = 0; i < times.length; i++) {
    const row = [times[i]!];
    for (let j = 0; j < names.length; j++) row.push(states[i * names.length + j]!);
    for (let j = 0; j < sensorNames.length; j++) row.push(sensors[i * sensorNames.length + j]!);
    lines.push(row.join(','));
  }
  return `${lines.join('\n')}\n`;
}

// The colors of the light theme, as a picture goes onto a white page
const COLORS = ['#257de0', '#d95a14', '#009478', '#b57900', '#d9568c', '#008a17', '#6a4ce2', '#d93a3c'];
const WIDTH = 800;
const HEIGHT = 500;
const [LEFT, RIGHT, TOP, BOTTOM] = [70, 20, 46, 90];

/** A name with its subscripts and superscripts. Returns where it ends. */
function writeName(context: CanvasRenderingContext2D, name: string, x: number, y: number): number {
  for (const { text, place } of nameParts(name)) {
    context.font = `${place === 'line' ? 16 : 12}px serif`;
    context.fillText(text, x, y + (place === 'sub' ? 4 : place === 'sup' ? -7 : 0));
    x += context.measureText(text).width;
  }
  return x;
}

function draw(set: CurveSet, times: ArrayLike<number>): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [2 * WIDTH, 2 * HEIGHT];
  const context = canvas.getContext('2d')!;
  context.scale(2, 2);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#211a1b';
  context.font = '500 20px sans-serif';
  context.fillText(set.title, LEFT, 28);
  const range = { from: 0, to: times[times.length - 1] ?? 1 };
  const [low, high] = axisEnds(extent(set.curves, times, range) ?? [-1, 1]);
  const x = (time: number) => LEFT + (time / (range.to || 1)) * (WIDTH - LEFT - RIGHT);
  const y = (value: number) => TOP + ((high - value) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  const across = axis(range.from, range.to, 8);
  const up = axis(low, high, 6);
  context.font = '13px sans-serif';
  context.strokeStyle = '#d8c1c3';
  context.lineWidth = 1;
  const line = (a: number, b: number, c: number, d: number) => { context.beginPath(); context.moveTo(a, b); context.lineTo(c, d); context.stroke(); };
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (const { value, text } of up.ticks) { line(LEFT, y(value), WIDTH - RIGHT, y(value)); context.fillText(text, LEFT - 8, y(value)); }
  if (up.exponent) context.fillText(`×10^${up.exponent}`, LEFT - 8, TOP - 14);
  context.textAlign = 'center';
  context.textBaseline = 'top';
  for (const { value, text } of across.ticks) { line(x(value), TOP, x(value), HEIGHT - BOTTOM); context.fillText(text, x(value), HEIGHT - BOTTOM + 8); }
  context.fillText('Time (sec)', (LEFT + WIDTH - RIGHT) / 2, HEIGHT - BOTTOM + 28);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.lineWidth = 2;
  context.lineJoin = 'round';
  let [atX, atY] = [LEFT, HEIGHT - 22];
  set.curves.forEach((curve, k) => {
    const color = COLORS[k % COLORS.length]!;
    context.strokeStyle = color;
    context.beginPath();
    let isDrawing = false;
    for (const i of pointsToDraw(curve, times, range, 2 * WIDTH)) {
      if (i < 0) isDrawing = false;
      else if (isDrawing) context.lineTo(x(times[i]!), y(valueAt(curve, i)));
      else { context.moveTo(x(times[i]!), y(valueAt(curve, i))); isDrawing = true; }
    }
    context.stroke();
    if (atX > WIDTH - 140) [atX, atY] = [LEFT, atY + 18];
    context.fillStyle = color;
    context.fillRect(atX, atY - 6, 16, 3);
    context.fillStyle = '#211a1b';
    atX = writeName(context, curve.name, atX + 22, atY) + 24;
  });
  return canvas;
}

/** One picture for each group of curves, by the names of their files */
export async function plotImages(simulation: Plotted): Promise<[name: string, content: Uint8Array<ArrayBuffer>][]> {
  return Promise.all(curveSets(simulation).map(async (set): Promise<[string, Uint8Array<ArrayBuffer>]> => {
    const blob = await new Promise<Blob>((resolve, reject) => draw(set, simulation.times).toBlob((made) => (made ? resolve(made) : reject(new Error('The picture could not be made.'))), 'image/png'));
    return [`${set.title.replaceAll(/[^A-Za-z ]/g, '')}.png`, new Uint8Array(await blob.arrayBuffer())];
  }));
}
