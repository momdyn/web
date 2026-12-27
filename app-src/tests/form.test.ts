import { expect, it } from 'vitest';
import { formTitle, PAGES, pageOf } from '../src/editor/pages';
import { changedValues, shown } from '../src/editor/values';

it('sends only what differs from how the form opened, and the point with a new parent', () => {
  const opened = new Map([['name', 'A'], ['parent', 'inertial'], ['point', ''], ['dof.0.initial', '0.2']]);
  const typed = (values: Record<string, string>) => changedValues(opened, new Map([...opened, ...Object.entries(values)]));
  expect(typed({})).toEqual({});
  expect(typed({ 'dof.0.initial': '' })).toEqual({ 'dof.0.initial': '' });
  expect(typed({ parent: 'B' })).toEqual({ parent: 'B', point: '' });
  expect(typed({ point: 'p' })).toEqual({ point: 'p' });
  expect(shown({ key: 'name', kind: 'none', text: 'None', editor: { kind: 'text' } })).toBe('');
  expect(shown({ key: 'name', kind: 'text', text: 'None', editor: { kind: 'text' } })).toBe('None');
});

it('has each kind of component on one page, and names a form after it', () => {
  const kinds = Object.values(PAGES).flatMap((page) => page.kinds ?? []);
  expect(new Set(kinds).size).toBe(33);
  expect(kinds).toHaveLength(33);
  expect([pageOf('Revolute'), pageOf('Rate Gyro'), pageOf('Nothing')]).toEqual(['joints', 'sensors', 'menu']);
  expect([formTitle('Free Motion', 'A'), formTitle('Rigid Body Box', null)]).toEqual(['Free Motion Joint - A', 'Rigid Body Box']);
});
