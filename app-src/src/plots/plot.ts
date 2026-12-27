// One plot: curves over time, drawn as SVG. A curve is one path, drawn again only when the part of the time, the size, or what is
// shown changes. The marker is an element of its own, which is moved while the simulation plays.
import { axis, axisEnds, type CurveSet, extent, interpolated, MOST_POINTS, nameParts, pointsToDraw, type Range, shortNumber, valueAt } from './curves';

const SVG = 'http://www.w3.org/2000/svg';
const COLORS = 8;
const DASHES = ['', '9 4', '2 3', '10 3 2 3'];
const TOP = 20;
const BOTTOM = 24;
const RIGHT = 10;
let count = 0;

function svg<K extends keyof SVGElementTagNameMap>(name: K, attributes: Record<string, string | number> = {}, ...children: (Node | string)[]): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  element.append(...children);
  return element;
}
function html<K extends keyof HTMLElementTagNameMap>(name: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(name);
  if (className) element.className = className;
  element.append(...children);
  return element;
}
/** A name from the model, as text with subscripts */
const nameNodes = (name: string) => nameParts(name).map(({ text, place }) => (place === 'line' ? text : html(place, '', text)));
/** Each curve has a color and a pattern, so that it is not known by its color alone */
const styleOf = (i: number) => ({ class: `curve color-${i % COLORS}`, 'stroke-dasharray': DASHES[(i + Math.floor(i / COLORS)) % DASHES.length]! });

/** What the plots have in common: the times, the part of them that is shown, and what the user does */
export interface Shared {
  times: ArrayLike<number>;
  range: Range;
  onTime(time: number): void;
  /** A drag through the time begins, or ends */
  onHold(isHeld: boolean): void;
  onZoom(factor: number, center: number): void;
  onMove(start: number): void;
  onShowAll(): void;
}

export class Plot {
  readonly element: HTMLElement;
  private readonly area = html('div', 'plot-area');
  private readonly picture = svg('svg', { 'aria-hidden': 'true' });
  private readonly grid = svg('g', { class: 'grid' });
  private readonly lines = svg('g');
  private readonly marker = svg('g', { class: 'marker' });
  private readonly paths: SVGPathElement[];
  private readonly dots: SVGCircleElement[];
  private readonly readings: HTMLElement[] = [];
  private readonly clip = svg('rect', { y: 0 });
  private width = 0;
  private height = 0;
  private left = 40;
  private ends: [number, number] = [0, 1];
  private time = 0;

  constructor(private readonly set: CurveSet, private readonly shared: Shared, readonly hidden = new Set<number>()) {
    const id = `plot-${++count}`;
    const clipId = `${id}-clip`;
    this.paths = set.curves.map((_, i) => svg('path', styleOf(i)));
    this.dots = set.curves.map((_, i) => svg('circle', { r: 4, class: `dot color-${i % COLORS}` }));
    this.lines.append(...this.paths);
    this.lines.setAttribute('clip-path', `url(#${clipId})`);
    this.marker.append(svg('line', { class: 'now' }), ...this.dots);
    this.picture.append(svg('defs', {}, svg('clipPath', { id: clipId }, this.clip)), this.grid, this.lines, this.marker);
    const title = html('h3', '', set.title);
    title.id = id;
    this.area.append(this.picture);
    this.area.tabIndex = 0;
    this.area.setAttribute('role', 'slider');
    this.area.setAttribute('aria-label', `Time in the plot of ${set.title}`);
    this.area.setAttribute('aria-valuemin', '0');
    this.element = html('section', 'plot', title, this.area, this.legend(), this.table());
    this.element.setAttribute('aria-labelledby', id);
    new ResizeObserver(() => this.resize()).observe(this.area);
    this.listen();
  }

  private legend(): HTMLElement {
    const list = html('ul', 'legend');
    if (this.set.curves.length === 1) {
      // Nothing to tell apart, or to hide
      const reading = html('span', 'reading');
      this.readings.push(reading);
      list.append(html('li', 'single', html('span', 'name', ...nameNodes(this.set.curves[0]!.name)), reading));
      return list;
    }
    this.set.curves.forEach((curve, i) => {
      const swatch = svg('svg', { width: 28, height: 10, 'aria-hidden': 'true' }, svg('path', { ...styleOf(i), d: 'M0 5H28' }));
      const reading = html('span', 'reading');
      const button = html('button', '', swatch, html('span', 'name', ...nameNodes(curve.name)), reading);
      this.readings.push(reading);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(!this.hidden.has(i)));
      button.title = 'Show or hide this curve';
      button.addEventListener('click', () => {
        if (!this.hidden.delete(i)) this.hidden.add(i);
        button.setAttribute('aria-pressed', String(!this.hidden.has(i)));
        this.draw();
      });
      const emphasize = (on: boolean) => {
        this.lines.classList.toggle('one', on && !this.hidden.has(i));
        this.paths[i]!.classList.toggle('this', on);
      };
      button.addEventListener('pointerenter', () => emphasize(true));
      button.addEventListener('pointerleave', () => emphasize(false));
      button.addEventListener('focus', () => emphasize(button.matches(':focus-visible')));
      button.addEventListener('blur', () => emphasize(false));
      list.append(html('li', '', button));
    });
    return list;
  }

  /** The values in words, for whoever cannot see the curves, or wants the numbers */
  private table(): HTMLElement {
    const { times } = this.shared;
    const all = { from: 0, to: Infinity };
    const head = html('tr', '', ...['Name', 'Lowest', 'Highest', 'Last'].map((text) => {
      const cell = html('th', '', text);
      cell.scope = 'col';
      return cell;
    }));
    const rows = this.set.curves.map((curve) => {
      const name = html('th', '', ...nameNodes(curve.name));
      name.scope = 'row';
      const [low, high] = extent([curve], times, all) ?? [NaN, NaN];
      return html('tr', '', name, ...[low, high, valueAt(curve, times.length - 1)].map((value) => html('td', '', shortNumber(value))));
    });
    return html('details', '', html('summary', '', 'Lowest, highest and last values'), html('table', '', html('thead', '', head), html('tbody', '', ...rows)));
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.area;
    if (width === this.width && height === this.height) return;
    [this.width, this.height] = [width, height];
    this.draw();
  }

  private x(time: number): number {
    const { from, to } = this.shared.range;
    return this.left + ((time - from) / (to - from || 1)) * (this.width - this.left - RIGHT);
  }
  private y(value: number): number {
    const [low, high] = this.ends;
    return TOP + ((high - value) / (high - low)) * (this.height - TOP - BOTTOM);
  }
  private timeAt(x: number): number {
    const { from, to } = this.shared.range;
    const part = (x - this.left) / Math.max(this.width - this.left - RIGHT, 1);
    return from + Math.min(Math.max(part, 0), 1) * (to - from);
  }

  /** Draws the axes and the curves. A plot that is not on the page has no size, and is drawn when it gets one. */
  draw(): void {
    const { width, height, set } = this;
    if (!width || !height) return;
    const { times, range } = this.shared;
    const shown = set.curves.filter((_, i) => !this.hidden.has(i));
    this.ends = axisEnds(extent(shown, times, range) ?? [-1, 1]);
    const values = axis(...this.ends, (height - TOP - BOTTOM) / 34);
    this.left = Math.ceil(16 + 7 * Math.max(3, ...values.ticks.map(({ text }) => text.length)));
    const seconds = axis(range.from, range.to, (width - this.left) / 70);
    const [right, bottom] = [width - RIGHT, height - BOTTOM];
    this.picture.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.grid.replaceChildren(
      ...values.ticks.flatMap(({ value, text }) => {
        const y = this.y(value).toFixed(1);
        return [svg('line', { x1: this.left, x2: right, y1: y, y2: y }), svg('text', { x: this.left - 6, y, 'text-anchor': 'end', dy: '.32em' }, text)];
      }),
      ...seconds.ticks.map(({ value, text }) => svg('text', { x: this.x(value).toFixed(1), y: bottom + 17, 'text-anchor': 'middle' }, text)),
      svg('line', { x1: this.left, x2: right, y1: bottom, y2: bottom, class: 'base' }),
    );
    if (values.exponent) this.grid.append(svg('text', { x: 4, y: 12 }, '×10', svg('tspan', { dy: -4, 'font-size': '.8em' }, String(values.exponent).replace('-', '−'))));
    for (const [key, value] of Object.entries({ x: this.left, width: Math.max(right - this.left, 0), y: TOP - 4, height: Math.max(bottom - TOP + 8, 0) })) this.clip.setAttribute(key, String(value));
    this.paths.forEach((path, i) => {
      const curve = set.curves[i]!;
      let d = '';
      let isDrawing = false;
      if (!this.hidden.has(i)) {
        for (const k of pointsToDraw(curve, times, range, MOST_POINTS)) {
          if (k >= 0) d += `${isDrawing ? 'L' : 'M'}${this.x(times[k]!).toFixed(1)} ${this.y(valueAt(curve, k)).toFixed(1)}`;
          isDrawing = k >= 0;
        }
      }
      path.setAttribute('d', d);
    });
    const now = this.marker.firstElementChild!;
    now.setAttribute('y1', String(TOP - 4));
    now.setAttribute('y2', String(bottom));
    this.show(this.time);
  }

  /** Moves the marker to a time. No curve is drawn. A screen reader is told the time when it stands still, not for each picture. */
  show(time: number, isPlaying = false): void {
    this.time = time;
    const { times, range } = this.shared;
    const isInside = time >= range.from - 1e-9 && time <= range.to + 1e-9;
    this.marker.setAttribute('visibility', isInside && this.width ? 'visible' : 'hidden');
    this.marker.setAttribute('transform', `translate(${this.width ? this.x(time).toFixed(1) : 0})`);
    this.set.curves.forEach((curve, i) => {
      const value = interpolated(curve, times, time);
      const text = shortNumber(value);
      if (this.readings[i]!.textContent !== text) this.readings[i]!.textContent = text;
      const isShown = Number.isFinite(value) && !this.hidden.has(i);
      this.dots[i]!.style.display = isShown ? '' : 'none';
      if (isShown && this.width) this.dots[i]!.setAttribute('cy', this.y(value).toFixed(1));
    });
    if (isPlaying) return;
    this.area.setAttribute('aria-valuemax', String(times[times.length - 1] ?? 0));
    this.area.setAttribute('aria-valuenow', time.toFixed(3));
    this.area.setAttribute('aria-valuetext', `${time.toFixed(2)} seconds`);
  }

  private listen(): void {
    const { area, shared } = this;
    const pointers = new Map<number, { x: number; y: number }>();
    let doing: 'nothing' | 'time' | 'moving' | 'pinching' = 'nothing';
    let began = { x: 0, y: 0, from: 0 };
    const at = (event: MouseEvent) => {
      const box = area.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const start = (what: typeof doing) => {
      if ((what === 'time') !== (doing === 'time')) shared.onHold(what === 'time');
      doing = what;
    };
    const perPixel = () => (shared.range.to - shared.range.from) / Math.max(this.width - this.left - RIGHT, 1);

    area.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const place = at(event);
      pointers.set(event.pointerId, place);
      if (pointers.size === 2) { start('pinching'); return; }
      if (pointers.size > 2) return;
      began = { ...place, from: shared.range.from };
      // A finger may be about to scroll the page: it has to move sideways first, or be a tap
      if (event.pointerType === 'touch') { start('nothing'); return; }
      area.setPointerCapture(event.pointerId);
      start(event.shiftKey ? 'moving' : 'time');
      if (doing === 'time') shared.onTime(this.timeAt(place.x));
    });
    area.addEventListener('pointermove', (event) => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      const place = at(event);
      if (doing === 'pinching' && pointers.size === 2) {
        const [, other] = [...pointers.entries()].find(([id]) => id !== event.pointerId)!;
        const center = this.timeAt((before.x + other.x) / 2);
        const spread = (x: number) => Math.max(Math.abs(x - other.x), 24);
        const shift = ((before.x - place.x) / 2) * perPixel();
        shared.onZoom(spread(place.x) / spread(before.x), center);
        shared.onMove(shared.range.from + shift);
      } else if (doing === 'nothing' && Math.abs(place.x - began.x) > 6 && Math.abs(place.x - began.x) > Math.abs(place.y - began.y)) {
        start('time');
        area.setPointerCapture(event.pointerId);
      }
      if (doing === 'time') shared.onTime(this.timeAt(place.x));
      if (doing === 'moving') shared.onMove(began.from + (began.x - place.x) * perPixel());
      pointers.set(event.pointerId, place);
    });
    const end = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (event.type === 'pointerup' && event.pointerType === 'touch' && doing === 'nothing') shared.onTime(this.timeAt(at(event).x));
      if (pointers.size === 0 || doing !== 'pinching') start('nothing');
    };
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', end);
    area.addEventListener('wheel', (event) => {
      const { from, to } = shared.range;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        shared.onZoom(Math.exp(-Math.min(Math.max(event.deltaY, -240), 240) / 150), this.timeAt(at(event).x));
      } else if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && to - from < (shared.times[shared.times.length - 1] ?? 0)) {
        event.preventDefault();
        shared.onMove(from + event.deltaX * perPixel());
      }
    }, { passive: false });
    area.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const { from, to } = shared.range;
      const span = to - from;
      const sideways = (sign: number) => (event.shiftKey ? shared.onMove(from + 0.2 * sign * span) : shared.onTime(this.time + 0.01 * sign * span));
      const actions: Record<string, () => void> = {
        ArrowLeft: () => sideways(-1), ArrowRight: () => sideways(1), ArrowDown: () => sideways(-1), ArrowUp: () => sideways(1),
        PageDown: () => shared.onTime(this.time - 0.1 * span), PageUp: () => shared.onTime(this.time + 0.1 * span),
        Home: () => shared.onTime(0), End: () => shared.onTime(Infinity),
        '+': () => shared.onZoom(1.5, this.time), '=': () => shared.onZoom(1.5, this.time), '-': () => shared.onZoom(1 / 1.5, this.time), '0': () => shared.onShowAll(),
      };
      if (!Object.hasOwn(actions, event.key)) return;
      event.preventDefault();
      actions[event.key]!();
    });
  }
}
