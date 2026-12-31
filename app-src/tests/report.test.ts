import { describe, expect, it } from 'vitest';
import { pieces, sentencePieces } from '../src/equations/formula';
import { bodyBlocks, loadBlocks, wordsOf, wordsOf } from '../src/report/describe';
import { currentSection } from '../src/report/sections';

const marked = (parts: { text: string; place: string }[]) => parts.map(({ text, place }) => (place === 'line' ? text : `<${place}>${text}</${place}>`)).join('');
const words = wordsOf({ schema: 2, settings: {}, components: [
  { type: 'revolute_joint', args: { name: 'Spin_frame' } }, { type: 'body_box', args: { name: 'box_1' } }, { type: 'param', args: { name: 'm_1' } }, { type: 'fixed_joint', args: { name: 'W_1' } }] });

describe('a sentence of the library', () => {
  it('has the symbols and unit vectors below the line, and the names as they are', () => {
    const write = (text: string) => marked(sentencePieces(text, words));
    expect(write('The box box_1 at the point O has mass m_1.')).toBe('The box box_1 at the point O has mass m<sub>1</sub>.');
    expect(write('about the spin_frame_z axis of the Spin_frame frame')).toBe('about the spin_frame<sub>z</sub> axis of the Spin_frame frame');
    expect(write('at 2*x_{T.a}(t)*ê_x + l**2*ê_{lbowy}, and pin_x, or o_w_1')).toBe('at 2\u00a0x<sub>T.a</sub>(t)\u00a0ê<sub>x</sub> + l<sup>2</sup>\u00a0ê<sub>lbowy</sub>, and pin<sub>x</sub>, or o_w_1');
    expect(write('<b>a_x</b> b_Mesh')).toBe('<b>a<sub>x</sub></b> b_Mesh'); // (the page puts it in as text)
  });
  it('has the unit vectors of a frame with an underscore in an expression too', () => {
    expect(marked(pieces('ω_{y.G}*spin_frame_y + m_1', false, words))).toBe('ω<sub>y.G</sub> spin_frame<sub>y</sub> +\u00a0m<sub>1</sub>');
  });
});

it('the section that is read is the last one whose title has reached the top', () => {
  expect(currentSection([0, 900, 1800])).toBe(0);
  expect(currentSection([60, 900, 1800])).toBe(0); // before the first
  expect(currentSection([-880, 48, 900])).toBe(1);
  expect(currentSection([-880, 49, 900])).toBe(0);
  expect(currentSection([-1900, -900, 0])).toBe(2);
});

describe('the words of a model', () => {
  it('are the names of its components, and not those of its symbols', () => {
    const named = (type: string, name: string) => ({ type, args: { name } });
    const words = wordsOf({ schema: 2, settings: {}, components: [named('revolute_joint', 'M_1'), named('body_box', 'gyro_frame'), named('param', 'm_1'), named('coord', 'gyro_frame_q'), named('vector', 'o_m_1')] });
    expect([words.has('M_1'), words.has('gyro_frame'), words.has('m_1'), words.has('o_m_1'), words.has('gyro_frame_q')]).toEqual([true, true, false, false, false]);
  });
});

describe('bodies and loads', () => {
  it('writes a body with given numbers without saying them twice', () => {
    const blocks = bodyBlocks({ particles: [], solid_bodies: [], general_rigid_bodies: [{
      name: ['G', 'G'], description: 'The rigid body G has orientation defined in the A frame. The mass of G is m_G.', ref_frame_key: 'A',
      mass: { symbol: 'm_G', value: 2 }, ixx: { symbol: 'I_{xx.G}', value: 1 }, iyy: { symbol: 'I_{yy.G}', value: 1 }, izz: { symbol: 'I_{zz.G}', value: 1 }, ixy: { symbol: 'I_{xy.G}', value: 0.1 }, iyz: null, izx: { symbol: '0', value: 0 } }] });
    expect(blocks.map(({ title, isGroup }) => [title, isGroup])).toEqual([['General Rigid Bodies', true], ['G', undefined]]);
    const [first, , mass, , tensor, , ...inertias] = blocks[1]!.items;
    expect(first).toEqual({ kind: 'text', text: 'The rigid body G has orientation defined in the A frame.' });
    expect(mass).toMatchObject({ symbol: 'm_G', right: null, value: 2 });
    expect(tensor!.kind === 'matrix' && tensor!.rows.map((row) => row.map((entry) => entry![1]))).toEqual([['I_{xx.G}', 'I_{xy.G}', '0'], ['I_{xy.G}', 'I_{yy.G}', '0'], ['0', '0', 'I_{zz.G}']]);
    expect(inertias).toHaveLength(4);
  });
  it('writes the loads of joints, also those that the library gives as one text', () => {
    const blocks = loadBlocks({ user_loads: [], joint_loads: [
      { type: 'prismatic', name: ['P', 'P'], description: { text: 'Internal force' }, stiffness: 'k_P', damping: '0', vector: 'j', force: 'k_P*h_P' },
      { plain: true, type: 'planar Moment', plain_name: 'M_N', plain_description: 'Internal moment', force: 'Moment = c*ω_N(t)*R.y' }] }, [{ name: 'k_P', value: 5, description: '', isOwned: true }],
      [{ name: 'ω_N', symbol: 'ω_N', equals: null, initial: 0, description: '' }]);
    expect(blocks.map(({ title }) => title)).toEqual(['Joint Loads', 'Prismatic joint P', 'Planar Moment M_N']);
    expect(blocks[1]!.items.slice(1)).toEqual([{ kind: 'equation', symbol: 'k_P', label: 'Stiffness', right: null, value: 5 },
      { kind: 'equation', symbol: '', label: 'Force', right: ['k_P*h_P', 'k_P*h_P'] }, { kind: 'equation', symbol: '', label: 'Vector', right: ['j', 'j'] }]);
    expect(blocks[2]!.items[1]).toMatchObject({ label: 'Moment', right: ['c*ω_N*R.y', 'c*ω_N*R.y'] });
  });
});
