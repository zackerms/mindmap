/*
 * The one IndexedDB store, for values localStorage cannot hold, such as file
 * handles.
 */

const STORE = "recent";

export async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open("mindmap", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const active = database.transaction(STORE, mode);
      const request = run(active.objectStore(STORE));
      active.oncomplete = () => resolve(request.result);
      active.onabort = () => reject(active.error);
    });
  } finally {
    database.close();
  }
}
