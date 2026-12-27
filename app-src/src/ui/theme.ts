// Light or dark, as the system, also when that changes while the page is open.
const system = matchMedia('(prefers-color-scheme: dark)');

export function followSystem(onChange: () => void): void {
  try { localStorage.removeItem('momdyn.theme'); } catch { /* a choice of an earlier version, which has no effect any more */ }
  const apply = () => {
    document.documentElement.classList.toggle('wa-dark', system.matches); // (which the components read too)
    onChange();
  };
  system.addEventListener('change', apply);
  apply();
}
