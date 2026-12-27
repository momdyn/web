import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { helpBlocks } from '../src/editor/help';
import { endsEarly, mechanics, settingProblem } from '../src/editor/settings';
import { readModel } from '../src/files/modelFile';
import { fileName, writeModel } from '../src/files/writeModel';
import { mbdz, sha256, wedge, wedgeModel } from './archives.mjs';

const asFile = (bytes: BlobPart, name = 'a.mbdz') => new File([bytes], name);

it('writes a model that this page and other zip readers open, with the files of its meshes as they were', async () => {
  const original = Buffer.from('not a real usdz, but the bytes stay');
  const definition = wedgeModel();
  const mesh = (definition.components[1] as { args: { mesh: { asset: string; plain_asset: string } } }).args.mesh;
  mesh.asset = `${sha256(original)}.usdz`;
  const opened = await readModel(asFile(new Uint8Array(mbdz(definition, { [`assets/${mesh.asset}`]: original, [`assets/${mesh.plain_asset}`]: wedge(), 'assets/other.txt': 'left out' }))), (json) => json);
  (definition.settings as { model_name: string }).model_name = 'Ärm "1"';
  const json = JSON.stringify(definition);
  const { file, missing } = await writeModel(json, opened.archive, new Date('2026-01-02T03:04:05.678Z'));
  expect(missing).toEqual([]);
  const again = await readModel(asFile(file), (text) => text);
  expect(again.definition).toEqual(definition);
  expect([...again.meshes!.keys()]).toEqual([mesh.plain_asset]);

  const folder = mkdtempSync(join(tmpdir(), 'momdyn-'));
  try {
    writeFileSync(join(folder, 'a.mbdz'), new Uint8Array(await file.arrayBuffer()));
    const said = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json, zipfile, hashlib
z = zipfile.ZipFile(sys.argv[1])
m = json.loads(z.read('manifest.json'))
print(json.dumps([z.testzip(), z.namelist(), [i.compress_type for i in z.infolist()], m, [hashlib.sha256(z.read(f['path'])).hexdigest() == f['sha256'] and len(z.read(f['path'])) == f['size'] for f in m['files']]]))`, join(folder, 'a.mbdz')], { encoding: 'utf8' }));
    expect(said[0]).toBeNull();
    expect(said[1]).toEqual(['manifest.json', 'model.json', `assets/${mesh.asset}`, `assets/${mesh.plain_asset}`]);
    expect(said[2]).toEqual([0, 0, 0, 0]);
    expect(said[3]).toMatchObject({ format: 'momdyn-model', formatVersion: 1, definitionSchema: 2, name: 'Ärm "1"', created: '2026-01-02T03:04:05Z' });
    expect(said[4]).toEqual([true, true, true]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

it('says which files of meshes are missing, and leaves out one that is not what its name says', async () => {
  const definition = wedgeModel();
  expect((await writeModel(JSON.stringify(definition), undefined)).missing).toEqual(['part.usdz']);
  const wrong = new Uint8Array(mbdz(definition, { [`assets/${'0'.repeat(64)}.usdz`]: 'x', [`assets/${sha256(wedge())}.stl`]: wedge() }));
  const { file, missing } = await writeModel(JSON.stringify(definition), wrong);
  expect(missing).toEqual(['part.usdz']);
  expect((await readModel(asFile(file), (text) => text)).meshes!.size).toBe(1);
});

it('names a file in a way that every system takes', () => {
  expect(['Cart and Pendulum', '../a/b\\c:d*', '', '...', 'con', 'θ_1 <x>', `${'long '.repeat(40)}`].map((name) => fileName(name, 'py')))
    .toEqual(['Cart and Pendulum.py', 'a b c d.py', 'Model.py', 'Model.py', 'Model con.py', 'θ_1 x.py', `${'long '.repeat(16).trim()}.py`]);
});

it('reads the help of a component', () => {
  expect(helpBlocks('A **joint**.\n\n**Keyword Arguments**\n\n:param str name: Its name: any\n:param angle: An angle\n:type angle: str or numeric\n- one\n:return str: Message')).toEqual([
    { kind: 'paragraph', text: 'A joint.' }, { kind: 'heading', text: 'Keyword Arguments' }, { kind: 'argument', name: 'name', type: 'str', text: 'Its name: any' },
    { kind: 'argument', name: 'angle', type: 'str or numeric', text: 'An angle' }, { kind: 'paragraph', text: '- one' }]);
});

it('refuses settings that mean nothing at zero or below, and leaves the rest to the library', () => {
  for (const key of ['time_duration', 'simulation_rate', 'approximate_size', 'playback_speed']) {
    for (const text of ['0', '-1', ' -0.5 ', '0.0']) expect(settingProblem({ [key]: text })).toMatch(/ must be greater than zero\.$/);
    for (const text of ['', '1e-3', 'abc']) expect(settingProblem({ [key]: text })).toBeNull();
  }
  expect(settingProblem({ time_duration: '-1' })).toBe('Duration must be greater than zero.');
  expect(settingProblem({ gravity_constant: '-9.81', model_name: '0' })).toBeNull();
});

it('says when a simulation ends before its time', () => {
  expect(endsEarly(4.3891, 1e9)).toBe('The simulation stopped at 4.39 s of 1000000000 s.');
  expect([endsEarly(10, 10), endsEarly(9.9999999999, 10), endsEarly(1, undefined), endsEarly(2, '2.0')]).toEqual([null, null, null, null]);
  expect(endsEarly(0.5, undefined)).toBe('The simulation stopped at 0.5 s of 1 s.');
});

it('knows which settings need no calculation', () => {
  const of = (settings: object) => mechanics({ components: [], settings });
  expect(of({ tol: 1, model_name: 'A', playback_speed: 2 })).toBe(of({ model_name: 'B', tol: 1 }));
  expect(of({ tol: 1 })).not.toBe(of({ tol: 2 }));
});
