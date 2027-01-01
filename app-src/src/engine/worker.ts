// The worker in which Python and the shared MOMDYN library run. The page never waits for it.
import library from './library-files.json';
import type { Mechanism } from './momdyn';
import type { Parts, Symbols } from '../report/describe';
import type { Call, EngineState, FromWorker, RequestName, Requests } from './protocol';
import files from './python-files.json';

const send = (message: FromWorker, moved: Transferable[] = []) => self.postMessage(message, { transfer: moved });
const state = (value: EngineState) => send({ type: 'state', state: value });
const vendor = new URL(self.name); // the folder of what is not bundled, which the page gives as the worker's name
const base = new URL(`${files.folder}/`, vendor);
const sizes = new Map(Object.entries(files.sizes));

// Count what arrives, whoever asks for it
const total = [...sizes.values()].reduce((sum, bytes) => sum + bytes, 0);
let received = 0;
let shown = 0;
const originalFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const response = await originalFetch(input, init);
  const url = input instanceof Request ? input.url : String(input);
  if (!response.ok || !response.body || !sizes.has(url.split('/').pop()!)) return response;
  const counted = response.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      received += chunk.length;
      const part = Math.min(received / total, 1);
      if (part - shown >= 0.01) state({ step: 'downloading', part: (shown = part) });
      controller.enqueue(chunk);
    },
  }));
  return new Response(counted, { status: response.status, headers: response.headers });
};

async function start(): Promise<typeof import('./momdyn')> {
  const began = performance.now();
  state({ step: 'downloading', part: 0 });
  const momdyn = await loadLibrary; // first, as it is small and says whether the browser is new enough
  const packages = fetch(new URL('packages.zip', base)).then((response) => {
    if (!response.ok) throw new Error(`packages.zip: ${response.status}`);
    return response.arrayBuffer();
  });
  packages.catch(() => {}); // (it is awaited below; this only keeps an early failure from being reported twice)
  const { loadPyodide } = (await import(/* @vite-ignore */ new URL('pyodide.mjs', base).href)) as typeof import('pyodide');
  const python = await loadPyodide({ indexURL: base.href });
  const archive = await packages;
  state({ step: 'loading' });
  const site: string = python.runPython('import site; site.getsitepackages()[0]');
  python.unpackArchive(archive, 'zip', { extractDir: site });
  // Fixed text of ours. No text of a model is ever run as Python.
  const versions: string = python.runPython('import platform, sympy, sympy.physics.mechanics; platform.python_version() + " " + sympy.__version__');
  momdyn.usePyodide(python);
  const [pythonVersion = '', sympy = ''] = versions.split(' ');
  state({ step: 'ready', python: pythonVersion, sympy, seconds: (performance.now() - began) / 1000 });
  return momdyn;
}

const loadLibrary = import(/* @vite-ignore */ new URL(`${library.folder}/momdyn.mjs`, vendor).href) as Promise<typeof import('./momdyn')>;
loadLibrary.catch(() => {}); // (`start` awaits it, and says so)
const started = start();
started.catch((error: unknown) => state(error instanceof WebAssembly.CompileError || error instanceof WebAssembly.LinkError ? { step: 'unsupported' } : { step: 'failed', message: error instanceof Error ? error.message : String(error) }));

let model: Mechanism | null = null;
let isSolved = false; // whether the equations of `model` were derived
let refusal: unknown = new Error('No model is open');
const opened = () => {
  if (!model) throw refusal;
  return model;
};

type Answers = { [N in RequestName]: (given: Requests[N]['arguments'], momdyn: typeof import('./momdyn'), id: number) => Requests[N]['result'] };
const answers: Answers = {
  open({ definition }, momdyn) {
    // Another duration, tolerance, or name leaves the equations as they are, and the model goes on with them
    const isUpdated = model?.update(definition) ?? false;
    if (!isUpdated) {
      isSolved = false;
      model?.close();
      model = null;
      try {
        model = new momdyn.Mechanism(definition);
      } catch (error) {
        refusal = error;
        throw error;
      }
    }
    model!.check();
    return { scene: model!.scene() as Requests['open']['result']['scene'], clashes: model!.clashes, isKept: isUpdated && isSolved };
  },
  speedChoices: () => opened().speedChoices(),
  script({ definition }, momdyn) {
    const given = new momdyn.Mechanism(definition);
    try {
      return given.script();
    } finally {
      given.close();
    }
  },
  solve() {
    opened().solve();
    isSolved = true;
    return null;
  },
  simulate(_, __, id) {
    let told = 0;
    return opened().simulate((part) => {
      if (part - told < 0.02) return;
      send({ type: 'progress', id, part: (told = part) });
    });
  },
  equations: () => opened().equations({ simplified: false }) as Requests['equations']['result'],
  simplify(place) {
    const { part, row } = place;
    if (part === 'kindiffdict') return opened().simplifiedEntry(part, row);
    return opened().simplifiedEntry(part, row, part === 'mass_matrix' ? place.column : undefined);
  },
  symbols() {
    // The parameters can be had of a model that cannot be made
    const result: Symbols = { states: null, constants: opened().constants(), bodies: [] };
    try {
      result.bodies = opened().bodyConstants();
      result.states = opened().states();
    } catch (error) {
      result.refusal = error instanceof Error ? error.message : String(error);
    }
    return result;
  },
  report: ({ part }) => (opened().report([part]) as Parts)[part],
};

self.onmessage = async ({ data: { id, name, arguments: given } }: MessageEvent<Call>) => {
  try {
    const momdyn = await started;
    const result = (answers[name] as (given: object, library: typeof momdyn, id: number) => unknown)(given, momdyn, id);
    // The numbers of a simulation are moved to the page, not copied
    const moved = result && typeof result === 'object' ? Object.values(result).filter((v) => v instanceof Float64Array).map((v) => v.buffer) : [];
    send({ type: 'result', id, result }, moved);
  } catch (error) {
    const kind = (error as { kind?: unknown } | null)?.kind;
    send({ type: 'refused', id, error: { kind: typeof kind === 'string' ? kind : 'badRequest', message: error instanceof Error ? error.message : String(error) } });
  }
};
