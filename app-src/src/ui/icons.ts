// The icons, from Google's Material icons (Apache 2.0). They are part of the page, so none is loaded from another site.
import { registerIconLibrary } from '@awesome.me/webawesome/dist/components/icon/library.js';

const files = import.meta.glob<string>('./icons/*.svg', { query: '?raw', import: 'default', eager: true });
const icons = new Map(Object.entries(files).map(([path, svg]) => [path.split('/').pop()!.replace('.svg', ''), svg]));

/** Puts an icon into an element. The text is a file of ours, never something from a model. */
export function setIcon(element: Element, name: string): void {
  element.innerHTML = icons.get(name) ?? '';
  element.firstElementChild?.setAttribute('aria-hidden', 'true');
}

// Web Awesome's own library would ask the servers of Font Awesome
registerIconLibrary('default', { resolver: (name) => `data:image/svg+xml,${encodeURIComponent(icons.get(name) ?? '<svg xmlns="http://www.w3.org/2000/svg"/>')}` });
