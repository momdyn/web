// The rules of the shared library on the page itself. They need no Python, and do not wait for a calculation in the worker.
import library from './library-files.json';

let loading: Promise<typeof import('./momdyn')> | null = null;

export function loadRules(): Promise<typeof import('./momdyn')> {
  loading ??= import(/* @vite-ignore */ new URL(`vendor/${library.folder}/momdyn.mjs`, document.baseURI).href) as Promise<typeof import('./momdyn')>;
  loading.catch(() => { loading = null; }); // (another try may do better)
  return loading;
}
