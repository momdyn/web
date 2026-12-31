// The part of the form of a mesh body that is about its file: what it is and how large, the unit it is in, and the mass that comes of it.
// The form's fields `mesh` and `properties` hold that as JSON, and are not shown as they are.
import { html } from '../report/writing';
import { hasOwnMaterials, newColor } from './color';
import type { Imported } from './import';
import type { Properties } from './measure';

/** The meters that one unit of a file is */
const UNITS = [['Meters', 1], ['Centimeters', 0.01], ['Millimeters', 0.001], ['Inches', 0.0254], ['Feet', 0.3048]] as const;

/** What the section reads and changes of its form */
export interface FormTexts { get(key: string): string; put(values: Record<string, string>): void }

interface File { asset: string; filename: string; plain_asset: string; scale: number }
const parse = <T>(text: string): T | null => {
  try { return (JSON.parse(text) as T | null) ?? null; } catch { return null; }
};

/** A number to write into a field: six digits, and nothing where it is only the rounding of the calculation */
const written = (value: number, largest: number) => (Math.abs(value) <= 1e-6 * largest ? '0' : String(Number(value.toPrecision(6))));

/** The fields of a mass that is typed in, with what comes of the density. Empty if nothing comes of it. */
export function massFields(properties: Properties | null, scale: number, density: number): Record<string, string> {
  if (!properties?.center || !properties.inertia || !(properties.volume > 0) || !(density > 0) || !(scale > 0)) return {};
  const { volume, center, inertia } = properties;
  const mass = density * volume * scale ** 3;
  const turns = Object.entries(inertia).map(([key, value]): [string, number] => [key, value * density * scale ** 5]);
  const most = Math.max(...turns.map(([, value]) => Math.abs(value)));
  const far = Math.max(Math.abs(center.x), Math.abs(center.y), Math.abs(center.z), Math.sqrt(Math.abs(inertia.ixx) / volume)) * scale;
  return {
    mass: written(mass, mass),
    'center.x': written(center.x * scale, far), 'center.y': written(center.y * scale, far), 'center.z': written(center.z * scale, far),
    ...Object.fromEntries(turns.map(([key, value]) => [key, written(value, most)])),
  };
}

/** The form's texts for a new body of a file, which [taken] names are not available for */
export function newMeshTexts(file: Imported, taken: string[]): Record<string, string> {
  // A name from that of the file, of letters, digits and underscores
  let stem = file.filename.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9]/g, '_').slice(0, 30).replace(/^_+|_+$/g, '');
  if (!/^[A-Za-z]/.test(stem)) stem = stem ? `Mesh_${stem}` : 'Mesh';
  let name = stem;
  for (let n = 2; taken.includes(name); n += 1) name = `${stem}_${n}`;
  const isSolid = file.properties.watertight && file.properties.volume > 0;
  return {
    name, density: '1000', mass_source: isSolid ? 'density' : 'explicit', ...fileTexts(file, file.unit),
    ...newColor(hasOwnMaterials(file.asset)),
    ...(isSolid ? {} : massFields(file.properties, file.unit, 1000)),
  };
}
const fileTexts = ({ asset, filename, plain, properties }: Imported, scale: number) => ({
  mesh: JSON.stringify({ asset, filename, plain_asset: plain, scale }), properties: JSON.stringify(properties),
});

const length = (meters: number[]) => {
  const largest = Math.max(...meters);
  const [factor, unit] = largest >= 1000 ? [0.001, 'km'] : largest >= 1 ? [1, 'm'] : [1000, 'mm'];
  return `${meters.map((value) => Number((value * factor).toPrecision(4))).join(' × ')} ${unit}`;
};

export class MeshSection {
  readonly element = html('section', 'mesh-shape');
  private readonly facts = html('dl', '');
  private readonly unit = html('select', '');
  private readonly warning = html('p', 'refusal hint');

  /** [replace] asks for another file, and gives it */
  constructor(private readonly form: FormTexts, replace: (use: (file: Imported) => void) => void) {
    for (const [title, scale] of UNITS) this.unit.append(new Option(title, String(scale)));
    this.unit.addEventListener('change', () => this.follow({ mesh: JSON.stringify({ ...this.file, scale: Number(this.unit.value) }) }));
    const another = html('button', 'text-button', 'Replace file…');
    another.type = 'button';
    another.addEventListener('click', () => replace((file) => {
      this.follow(fileTexts(file, this.file?.scale ?? file.unit));
      if (!(file.properties.volume > 0)) this.form.put({ mass_source: 'explicit' });
    }));
    this.element.append(html('h3', 'form-title', 'Shape'), this.facts, html('label', 'mesh-unit', 'Units of the file', this.unit),
      html('p', 'words', 'If the size is wrong, choose the units that the file was made in.'), another, this.warning);
    this.describe();
  }

  private get file(): File | null { return parse<File>(this.form.get('mesh')); }
  private calculated(): Record<string, string> {
    return massFields(parse<Properties>(this.form.get('properties')), this.file?.scale ?? 1, Number(this.form.get('density')));
  }

  /** Changes the file or its unit. A typed mass follows, if it is still what was calculated. */
  private follow(changes: Record<string, string>): void {
    const before = Object.entries(this.calculated());
    const isUntouched = before.length > 0 && before.every(([key, value]) => Number(this.form.get(key)) === Number(value));
    this.form.put(changes);
    if (isUntouched) this.form.put(this.calculated());
  }

  /** A field of the form was changed */
  changed(key: string): void {
    if (key === 'mass_source') {
      if (this.form.get(key) === 'explicit') this.form.put(this.calculated());
      else if (!Number(this.form.get('density'))) this.form.put({ density: '1000' });
    }
    this.describe();
  }

  describe(): void {
    const file = this.file;
    const properties = parse<Properties>(this.form.get('properties'));
    this.element.hidden = !file || !properties;
    if (!file || !properties) return;
    const { min, max } = properties.bounds;
    const facts: [string, string][] = [['File', String(file.filename)], ['Size', length([max.x - min.x, max.y - min.y, max.z - min.z].map((side) => side * file.scale))]];
    const isTyped = this.form.get('mass_source') === 'explicit';
    const mass = isTyped ? {} : this.calculated();
    if (mass.mass) {
      facts.push(['Mass', `${mass.mass} kg`], ['Mass center', `${mass['center.x']}, ${mass['center.y']}, ${mass['center.z']} m`],
        ['Inertia xx, yy, zz', `${mass.ixx}, ${mass.iyy}, ${mass.izz} kg·m²`]);
    }
    this.facts.replaceChildren(...facts.flatMap(([title, value]) => [html('dt', '', title), html('dd', '', value)]));
    this.unit.value = String(file.scale);
    this.warning.textContent = !(properties.volume > 0) ? (isTyped ? 'This shape has no volume, so its mass cannot be calculated.' : 'This shape has no volume. Choose “Mass and inertia” and type them in.')
      : !isTyped && !properties.watertight ? 'This shape is not closed, so what is calculated from its density is only an estimate.' : '';
  }
}
