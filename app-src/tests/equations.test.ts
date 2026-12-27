import { describe, expect, it } from 'vitest';
import { type Entry, type Equations, fits, lines, put, toSimplify } from '../src/equations/equations';
import { pieces, symbolsOf } from '../src/equations/formula';

/** The pieces with below as _x, above as ^x, and symbols in guillemets */
const written = (text: string) => pieces(text).map(({ text: t, place, isSymbol }) => ({ line: '', sub: '_', sup: '^' })[place] + (isSymbol ? `«${t}»` : t)).join('|').replaceAll('\u00a0', '~');
const e = (text: string): Entry => [text, text];

describe('a formula', () => {
  it('has subscripts, powers and signs, and no asterisks', () => {
    expect(written('-0.5*l_{Rod}*sin(θ_{Pin})')).toBe('−0.5 |«l»|_Rod| sin(|«θ»|_Pin|)');
    expect(written('ω_A**2*cos(θ_B) + g')).toBe('«ω»|_A|^2| cos(|«θ»|_B|) +~|«g»');
    expect(written("q_{0.S}' - 2*pi")).toBe("«q»|_0.S|«'»| −~2 π");
    expect(written('sqrt(x)/12 - 1.5e-5')).toBe('√(|«x»|)/12 −~1.5e−5');
  });
  it('has powers of more than a number', () => {
    expect(written('x**(a_1 + 2)*y')).toBe('«x»|^«a»|^_1 +~2| |«y»');
    expect(written('x**-2 + y')).toBe('«x»|^−2| +~|«y»');
    expect(written('(a*(b + c))**2')).toBe('(|«a»|~(|«b»| +~|«c»|))|^2');
    expect(written('2**(x**(y))')).toBe('2|^«x»|^^(|^«y»|^)');
    expect(written('x**(')).toBe('«x»');
  });
  it('has a function in an exponent with all that it is of', () => {
    expect(written('2**cos(θ_B)')).toBe('2|^cos(|^«θ»|^_B)');
    expect(written('x**sin(t)*y')).toBe('«x»|^sin(|^«t»|^)| |«y»');
    expect(written('x**-exp(a*(b + c)) - y')).toBe('«x»|^−exp(|^«a»|^~(|^«b»|^ +~|^«c»|^))| −~|«y»');
    expect(written('x**Abs(sin(y) + 1)/2')).toBe('«x»|^Abs(sin(|^«y»|^) +~1)|/2');
    expect(written('2**(1 - x**cos(y))*z')).toBe('2|^1 −~|^«x»|^^(cos(|^«y»|^))| |«z»');
    expect(written('sin(x)**2**cos(y)')).toBe('sin(|«x»|)|^2^(cos(|^«y»|^))');
    expect(written('x**(a)**b + 1')).toBe('«x»|^(|^«a»|^)^(|^«b»|^)| +~1');
    expect(written('x**1.5e-3 + x**cos(')).toBe('«x»|^1.5e−3| +~|«x»|^cos(');
  });
  it('keeps what is in braces together, with underscores and braces in it', () => {
    expect(written('m_{spin_frame}*x')).toBe('«m»|_spin_frame| |«x»');
    expect(written('m_{a_{b}}**2 + I_{zz.spin_frame}')).toBe('«m»|_a_b|^2| +~|«I»|_zz.spin_frame');
    expect([...symbolsOf('m_{spin_frame}*m_{a_{b}} + k_1')]).toEqual(['m_{spin_frame}', 'm_{a_{b}}', 'k_1']);
  });
  it('leaves nothing out, whatever it is', () => {
    const odd = '<b>&"[x], {y} ∞ 𝑥 é_{ü}';
    expect(pieces(odd).map((p) => p.text).join('')).toBe('<b>&"[x], {y} ∞ 𝑥 éü');
  });
  it('is flat and quick for a long expression', () => {
    const long = Array.from({ length: 20_000 }, (_, i) => `m_{B${i}}*ω_{A}**2`).join(' + ');
    const began = performance.now();
    expect(pieces(long).length).toBeLessThan(200_000);
    expect(performance.now() - began).toBeLessThan(2000);
  });
  it('names its symbols, and not its functions', () => {
    expect([...symbolsOf("0.5*l_{Rod}*sin(θ_{Pin}) + l_{Rod}*h_{Cart}' - pi*x1**2 + 1e5")]).toEqual(['l_{Rod}', 'θ_{Pin}', 'h_{Cart}', 'x1']);
  });
});

describe('the equations', () => {
  const equations = (): Equations => ({ kindiffdict: [["q'", 'u - v']], mass_matrix: [[e('a + 1'), e('2*b')], [e('2*b'), e('0')]], forcing: [[e('f*g + 1')], [e('0')]] });
  it('are simplified with the short ones first, without zeros, and equal entries once', () => {
    const uneven: Equations = { kindiffdict: [["q'", 'u + v']], mass_matrix: [[e('a + b + c')]], forcing: [[e('f*g')]] };
    expect(toSimplify(uneven).map(({ part }) => part)).toEqual(['forcing', 'kindiffdict', 'mass_matrix']);
    expect(toSimplify(equations())).toEqual([
      { part: 'mass_matrix', row: 0, column: 1 }, { part: 'mass_matrix', row: 0, column: 0 }, { part: 'kindiffdict', row: 0 }, { part: 'forcing', row: 0 },
    ]);
    // Nor what is one symbol or number already
    expect(toSimplify({ kindiffdict: [["θ_A'", 'ω_{A - B}']], mass_matrix: [[e('I_{xx.Box}')]], forcing: [[e('0.5')]] })).toEqual([]);
  });
  it('take a simplified entry on both sides of a symmetric matrix, and keep what could not be simplified', () => {
    const these = equations();
    put(these, { part: 'mass_matrix', row: 0, column: 1 }, e('B'));
    put(these, { part: 'mass_matrix', row: 0, column: 0 }, null);
    put(these, { part: 'forcing', row: 0 }, e('F'));
    put(these, { part: 'kindiffdict', row: 0 }, ["q'", 'U']);
    expect(these).toEqual({ kindiffdict: [["q'", 'U']], mass_matrix: [[e('a + 1'), e('B')], [e('B'), e('0')]], forcing: [[e('F')], [e('0')]] });
  });
  it('are listed one by one when a matrix is too wide', () => {
    expect(fits(equations().mass_matrix, 20)).toBe(true);
    expect(fits([[e('a'.repeat(30))]], 20)).toBe(false);
    expect(lines(equations().mass_matrix)).toEqual({ hasZeros: true, lines: [{ names: [[0, 0]], entry: e('a + 1') }, { names: [[0, 1], [1, 0]], entry: e('2*b') }] });
    expect(lines([[e('a'), e('b')], [e('c'), null]]).lines).toHaveLength(4);
  });
});
