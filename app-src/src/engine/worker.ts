// The worker in which Python runs, and later the shared library beside it. The page never waits for it.
import files from './python-files.json';
import type { Call, EngineState, FromWorker } from './protocol';

const send = (message: FromWorker) => self.postMessage(message);
const state = (value: EngineState) => send({ type: 'state', state: value });
const base = new URL(self.name); // the folder of Python, which the page gives as the worker's name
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

async function start(): Promise<void> {
  const began = performance.now();
  state({ step: 'downloading', part: 0 });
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
  const [pythonVersion = '', sympy = ''] = versions.split(' ');
  state({ step: 'ready', python: pythonVersion, sympy, seconds: (performance.now() - began) / 1000 });
}

const started = start();
started.catch((error: unknown) => state({ step: 'failed', message: error instanceof Error ? error.message : String(error) }));

self.onmessage = (event: MessageEvent<Call>) => {
  const { id } = event.data;
  // The shared library answers here once it is built for the browser
  send({ type: 'result', id, result: JSON.stringify({ error: { kind: 'badRequest', message: 'The engine is not part of this version yet' } }) });
};
