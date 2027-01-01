// The models that are kept in this browser, in IndexedDB. Each is what its row in the list says, and its .mbdz file, which has the files
// of its meshes and is read back like any file: nothing in the store is trusted. The files are apart, so that the list does not load them.

export interface About {
  id: string; name: string; description: string; icon: string; created: number;
  /** Counts the writes, so that a tab can tell that another one wrote since */
  revision: number;
  /** Of the definition: the same model is not added twice */
  digest: string;
}

const DATABASE = 'momdyn';

let opened: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('about', { keyPath: 'id' });
      request.result.createObjectStore('files');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); opened = null; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opened = null;
    throw error;
  });
  return opened;
}

/** Runs requests in one transaction, and gives what [use] leaves once all of it is done */
async function within<T>(mode: IDBTransactionMode, use: (about: IDBObjectStore, files: IDBObjectStore, give: (value: T) => void) => void): Promise<T> {
  const transaction = (await database()).transaction(['about', 'files'], mode);
  return new Promise((resolve, reject) => {
    let result: T;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    use(transaction.objectStore('about'), transaction.objectStore('files'), (value) => { result = value; });
  });
}

/** Those that are kept, the oldest first */
export const allModels = async (): Promise<About[]> => (await within<About[]>('readonly', (about, _, give) => {
  const request = about.getAll();
  request.onsuccess = () => give(request.result as About[]);
})).sort((a, b) => a.created - b.created);

export const aboutModel = (id: string) => within<About | undefined>('readonly', (about, _, give) => {
  const request = about.get(id);
  request.onsuccess = () => give(request.result as About | undefined);
});

export const fileOf = (id: string) => within<Uint8Array<ArrayBuffer> | undefined>('readonly', (_, files, give) => {
  const request = files.get(id);
  request.onsuccess = () => give(request.result as Uint8Array<ArrayBuffer> | undefined);
});

/**
 * Writes a model. [known]: the revision that was read or written last, or null for a new one. Gives the new revision, or null, and nothing
 * is written, where the model was written or deleted since.
 */
export const writeStored = (about: Omit<About, 'revision'>, file: Uint8Array<ArrayBuffer>, known: number | null) =>
  within<number | null>('readwrite', (abouts, files, give) => {
    const request = abouts.get(about.id);
    request.onsuccess = () => {
      const old = request.result as About | undefined;
      if (known !== null && old?.revision !== known) return give(null);
      const revision = (old?.revision ?? 0) + 1;
      abouts.put({ ...about, created: old?.created ?? about.created, revision });
      files.put(file, about.id);
      give(revision);
    };
  });

export const removeStored = (id: string) => within<void>('readwrite', (about, files) => {
  about.delete(id);
  files.delete(id);
});
