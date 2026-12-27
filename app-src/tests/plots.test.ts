import { describe, expect, it } from 'vitest';
import { axis, axisEnds, type Curve, curveSets, extent, interpolated, moved, nameParts, pointsToDraw, shortNumber, valueAt, zoomed } from '../src/plots/curves';

const curve = (values: number[]): Curve => ({ name: 'x', data: values, width: 1, column: 0 });
const N = 20_000;
// Steps of different lengths, as an adaptive solver takes them, with one short peak and one short dip
const times = Array.from({ length: N }, (_, i) => 10 * (i / (N - 1)) ** 1.5);
const values = times.map((t) => Math.sin(40 * t) * Math.exp(-t / 5));
values[7_003] = 7;
values[15_001] = -5;
const all = { from: 0, to: 10 };

describe('the points of a curve', () => {
  it('are at most 600, in order, with the ends, and with every peak', () => {
    const points = pointsToDraw(curve(values), times, all);
    expect(points.length).toBeLessThanOrEqual(600);
    expect(points.length).toBeGreaterThan(500);
    expect([points[0], points.at(-1)]).toEqual([0, N - 1]);
    expect(points.every((k, i) => i === 0 || k > points[i - 1]!)).toBe(true);
    expect(points).toContain(7_003);
    expect(points).toContain(15_001);
    // The lowest and highest of any stretch of time are drawn, to within one part of it
    for (let from = 0; from < 9; from += 0.7) {
      const inside = (i: number) => times[i]! >= from && times[i]! <= from + 1;
      const drawn = points.filter(inside).map((i) => values[i]!);
      const real = values.filter((_, i) => times[i]! >= from + 0.04 && times[i]! <= from + 0.96);
      expect(Math.max(...drawn)).toBeGreaterThanOrEqual(Math.max(...real));
      expect(Math.min(...drawn)).toBeLessThanOrEqual(Math.min(...real));
    }
  });

  it('are picked again from all of them for a part of the time', () => {
    const points = pointsToDraw(curve(values), times, { from: 5, to: 5.1 });
    const inside = times.flatMap((t, i) => (t >= 5 && t <= 5.1 ? [i] : []));
    expect(points).toEqual([inside[0]! - 1, ...inside, inside.at(-1)! + 1]);
  });

  it('leave a gap where a value is not finite', () => {
    expect(pointsToDraw(curve([1, NaN, Infinity, 2, 3, NaN]), [0, 1, 2, 3, 4, 5], { from: 0, to: 5 })).toEqual([0, -1, 3, 4, -1]);
    const broken = values.map((v, i) => (i >= 9_000 && i < 12_000 ? NaN : v));
    const points = pointsToDraw(curve(broken), times, all);
    expect(points.filter((k) => k === -1)).toHaveLength(1);
    expect(points.every((k) => k === -1 || Number.isFinite(broken[k]!))).toBe(true);
    expect(pointsToDraw(curve([NaN, NaN]), [0, 1], { from: 0, to: 1 })).toEqual([]);
  });

  it('give the value between two steps', () => {
    expect([0, 0.5, 1, 2.5, 9].map((t) => interpolated(curve([0, 10, 10, 20]), [0, 1, 2, 3], t))).toEqual([0, 5, 10, 15, 20]);
  });
});

describe('the axes', () => {
  const texts = (low: number, high: number) => axis(low, high, 5).ticks.map(({ text }) => text);
  it('have round numbers', () => {
    expect(texts(0, 10)).toEqual(['0', '2', '4', '6', '8', '10']);
    expect(texts(-0.13, 0.42)).toEqual(['−0.0', '0.2', '0.4'].map((t) => t.replace('−0.0', '0.0')));
    expect(texts(-3, 3)).toEqual(['−2', '0', '2']);
  });
  it('share a power of ten when they are very large or small', () => {
    expect(axis(0, 3e8, 5)).toMatchObject({ exponent: 8 });
    expect(texts(0, 3e8)).toEqual(['0', '1', '2', '3']);
    expect(axis(-2e-7, 4e-7, 5)).toMatchObject({ exponent: -7 });
    expect(texts(-2e-7, 4e-7)).toEqual(['−2', '0', '2', '4']);
    expect(axis(0, 3001, 5).exponent).toBe(0);
  });
  it('tell apart values that differ by little', () => {
    const ticks = texts(1000, 1000.004);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(ticks[1]).toBe('1000.001');
  });
  it('have a height for a flat curve, also one that is flat but for rounding', () => {
    expect(axisEnds([5, 5])).toEqual([4.75, 5.25]);
    expect(axisEnds([0, 0])).toEqual([-1, 1]);
    expect(axisEnds([1, 1 + 1e-15])[0]).toBeCloseTo(0.95);
    expect(axisEnds([-1e-15, 1e-16])[1]).toBeCloseTo(1);
    expect(axisEnds([0, 100])).toEqual([-5, 105]);
  });
  it('are not broken by what is not finite', () => {
    expect(extent([curve([NaN, 1, Infinity, 3])], [0, 1, 2, 3], { from: 0, to: 3 })).toEqual([1, 3]);
    expect(extent([curve([NaN])], [0], { from: 0, to: 0 })).toBeNull();
    expect(axis(NaN, 1, 5).ticks).toEqual([]);
    expect(axis(1, 1, 5).ticks).toEqual([]);
  });
});

describe('the part of the time', () => {
  it('is zoomed about a time that stays at its place, and does not leave the simulation', () => {
    expect(zoomed({ from: 0, to: 10 }, 2, 4, 10)).toEqual({ from: 2, to: 7 });
    expect(zoomed({ from: 2, to: 7 }, 0.1, 4, 10)).toEqual({ from: 0, to: 10 });
    const small = zoomed({ from: 0, to: 10 }, 1e9, 10, 10);
    expect(small.to).toBeCloseTo(10);
    expect(small.to - small.from).toBeCloseTo(0.02);
    expect(moved({ from: 2, to: 4 }, -3, 10)).toEqual({ from: 0, to: 2 });
    expect(moved({ from: 2, to: 4 }, 30, 10)).toEqual({ from: 8, to: 10 });
  });
});

describe('the names and numbers', () => {
  it('group the curves as the apps do', () => {
    const sets = curveSets({
      times: [0, 1], states: [1, 2, 3, 4], names: ['θ_{Pin}(t)', 'ω_{Pin}(t)'], coordinateCount: 1,
      sensors: [5, 6, 7, 8, 9, 10], sensorNames: ['a(t)', 'b(t)', 'c(t)'], sensorTypes: ['Rate Gyro', 'Position Sensor', 'Rate Gyro'],
    });
    expect(sets.map(({ title, curves }) => [title, ...curves.map((c) => `${c.name}: ${valueAt(c, 1)}`)])).toEqual([
      ['Generalized Coordinates', 'θ_{Pin}: 3'], ['Generalized Speeds', 'ω_{Pin}: 4'], ['Angular Rates', 'a: 8', 'c: 10'], ['Positions', 'b: 9'],
    ]);
  });
  it('split a name into what is on the line, below and above', () => {
    expect(nameParts('q_{0.S}')).toEqual([{ text: 'q', place: 'line' }, { text: '0.S', place: 'sub' }]);
    expect(nameParts('x_1^{2}y')).toEqual([{ text: 'x', place: 'line' }, { text: '1', place: 'sub' }, { text: '2', place: 'sup' }, { text: 'y', place: 'line' }]);
    expect(nameParts('<b>_')).toEqual([{ text: '<b>_', place: 'line' }]);
  });
  it('are short', () => {
    expect([0, 1e-15, 1.23456, -3001.4, 123456, 1.5e-7, NaN].map((value) => shortNumber(value))).toEqual(['0', '0', '1.235', '−3001', '1.23e5', '1.5e−7', 'not a number']);
    // In the report only nothing is 0, as an inertia can be very small
    expect([0, -5.98e-13, 1e-15].map((value) => shortNumber(value, true))).toEqual(['0', '−5.98e−13', '1e−15']);
  });
});
