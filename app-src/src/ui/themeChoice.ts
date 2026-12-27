// Light, dark, or as the system. The choice stays in this browser.
export type Theme = 'system' | 'light' | 'dark';
const KEY = 'momdyn.theme';
const system = matchMedia('(prefers-color-scheme: dark)');

export function chosenTheme(): Theme {
  try {
    const kept = localStorage.getItem(KEY);
    return kept === 'light' || kept === 'dark' ? kept : 'system';
  } catch {
    return 'system'; // (storage can be switched off)
  }
}

export function chooseTheme(theme: Theme): void {
  try { localStorage.setItem(KEY, theme); } catch { /* it then lasts until the page is closed */ }
  apply(theme);
}

let notify = () => {};
let current: Theme = 'system';
function apply(theme: Theme): void {
  current = theme;
  document.documentElement.classList.toggle('wa-dark', theme === 'dark' || (theme === 'system' && system.matches));
  notify();
}

export function startTheme(onChange: () => void): void {
  notify = onChange;
  system.addEventListener('change', () => apply(current));
  apply(chosenTheme());
}
