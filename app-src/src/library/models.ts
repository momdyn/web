// "My models": each is kept in the browser after it is added, and again after each change. Two tabs do not write over each other: the one
// that comes second keeps its version as another model, and says so. Nothing leaves the device.
import type { Model } from '../examples';
import { plainName, sha256 } from '../files/modelFile';
import { writeModel } from '../files/writeModel';
import { type About, aboutModel, allModels, fileOf, removeStored, writeStored } from './db';

const PAUSE = 400;

interface Entry {
  id: string;
  /** Null until it was written */
  revision: number | null;
  icon: string;
  /** Whether only what the list says is here, and the model is still to be read */
  isUnread: boolean;
  digest?: string;
  /** What [Host.mark] said of what was written last */
  mark?: string;
  timer?: number;
}

export interface Host {
  nameOf(model: Model): string;
  /** A name that no model in the lists has */
  freeName(name: string): string;
  /** Tells one state of a model from another, for the question before the page is left */
  mark(model: Model): string | undefined;
  files: Map<string, Uint8Array<ArrayBuffer>>;
  /** Another tab wrote or deleted the model: this one is kept beside it, under [name] */
  parted(model: Model, was: string, name: string): void;
  failed(error: unknown): void;
}

const named = (model: Model, name: string) => ({ ...model.definition, settings: { ...model.definition.settings, model_name: name } });
/** Of a definition and the shapes of its meshes that are not there: the same model with more of its files is another one */
export function digestOf(definition: Model['definition'], has: (name: string) => boolean): Promise<string> {
  const lacking = definition.components.flatMap(({ type, args }) => (type === 'body_mesh' ? plainName((args as { mesh?: object }).mesh) ?? [] : [])).filter((name) => !has(name));
  return sha256(new TextEncoder().encode(JSON.stringify([definition, lacking])));
}

export class MyModels {
  private readonly entries = new Map<Model, Entry>();
  private writing: Promise<unknown> = Promise.resolve(); // one write at a time, so that each knows the revision before it
  private isAsked = false;

  constructor(private readonly host: Host) {}

  /** Those that were kept before, as far as the list needs them */
  async stored(): Promise<{ model: Model; icon: string }[]> {
    return (await allModels()).map(({ id, name, description, icon, revision, digest }) => {
      const model: Model = { name, definition: { schema: 2, settings: { model_name: name, model_description: description }, components: [] } };
      this.entries.set(model, { id, revision, icon, digest, isUnread: true });
      return { model, icon };
    });
  }

  has(model: Model): boolean { return this.entries.has(model); }
  isUnread(model: Model): boolean { return this.entries.get(model)?.isUnread ?? false; }
  markOf(model: Model): string | undefined { return this.entries.get(model)?.mark; }
  /** The one of them that has this definition */
  same(digest: string): Model | undefined { return [...this.entries].find(([, entry]) => entry.digest === digest)?.[0]; }

  /** Keeps a model that is new to the list */
  add(model: Model, icon: string): Promise<void> {
    this.entries.set(model, { id: crypto.randomUUID(), revision: null, icon, isUnread: false });
    return this.write(model);
  }

  /** The model was changed: it is written after a moment */
  changed(model: Model): void {
    const entry = this.entries.get(model);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.timer = window.setTimeout(() => void this.write(model), PAUSE);
  }

  /** Writes what still waits */
  async flush(): Promise<void> {
    for (const [model, entry] of this.entries) if (entry.timer !== undefined) void this.write(model);
    await this.writing;
  }

  write(model: Model): Promise<void> {
    const entry = this.entries.get(model);
    if (!entry) return Promise.resolve();
    clearTimeout(entry.timer);
    entry.timer = undefined;
    const done = this.writing.then(async () => {
      if (this.entries.get(model) !== entry || entry.isUnread) return;
      // (asked once: a browser that offers it may then clear other sites first, and Firefox asks the user)
      if (!this.isAsked) void navigator.storage?.persist?.().catch(() => false);
      this.isAsked = true;
      const mark = this.host.mark(model);
      const name = this.host.nameOf(model);
      if (await this.put(model, entry, name)) {
        entry.mark = mark;
        return;
      }
      const other = this.host.freeName(name);
      entry.id = crypto.randomUUID();
      entry.revision = null;
      model.name = other;
      await this.put(model, entry, other);
      entry.mark = mark;
      this.host.parted(model, name, other);
    }).catch((error) => this.host.failed(error));
    this.writing = done;
    return done;
  }

  private async put(model: Model, entry: Entry, name: string): Promise<boolean> {
    const definition = named(model, name);
    const { file } = await writeModel(JSON.stringify(definition), model.archive, new Date(), this.host.files);
    const digest = await digestOf(definition, (mesh) => model.meshes?.has(mesh) === true || this.host.files.has(mesh));
    const revision = await writeStored(
      { id: entry.id, name, description: definition.settings.model_description ?? '', icon: entry.icon, created: Date.now(), digest },
      new Uint8Array(await file.arrayBuffer()), entry.revision,
    );
    if (revision === null) return false;
    entry.revision = revision;
    entry.digest = digest;
    return true;
  }

  /** What another tab wrote since, or what was not read yet: the file to read the model from. Null where what is here is the model. */
  async newer(model: Model): Promise<{ about: About; file: File } | null> {
    const entry = this.entries.get(model);
    if (!entry || entry.timer !== undefined) return null;
    await this.writing;
    const about = await aboutModel(entry.id);
    if (!about || (!entry.isUnread && about.revision === entry.revision)) return null;
    const bytes = await fileOf(entry.id);
    return bytes ? { about, file: new File([bytes], `${about.name}.mbdz`) } : null;
  }

  /** The model was read from the file that [newer] gave */
  read(model: Model, about: About): void {
    const entry = this.entries.get(model);
    if (entry) Object.assign(entry, { isUnread: false, revision: about.revision, digest: about.digest, mark: undefined });
  }

  async remove(model: Model): Promise<void> {
    const entry = this.entries.get(model);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.entries.delete(model);
    await this.writing;
    try {
      await removeStored(entry.id);
    } catch (error) {
      this.entries.set(model, entry);
      throw error;
    }
  }
}
