import { Project } from "../types/project";

const DB_NAME = "product-recording-app";
const DB_VERSION = 1;
const PROJECT_STORE = "projects";
const BLOB_STORE = "blobs";

let dbPromise: Promise<IDBDatabase> | null = null;

const openDb = () => {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECT_STORE)) db.createObjectStore(PROJECT_STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
};

const transact = async <T>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
) => {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const saveProject = (project: Project) => transact(PROJECT_STORE, "readwrite", (store) => store.put(project));

export const loadProjects = () => transact<Project[]>(PROJECT_STORE, "readonly", (store) => store.getAll());

export const saveBlob = async (id: string, blob: Blob) => {
  if (navigator.storage?.estimate) {
    const estimate = await navigator.storage.estimate();
    const remaining = (estimate.quota ?? 0) - (estimate.usage ?? 0);
    if (remaining > 0 && blob.size > remaining * 0.92) {
      throw new Error("Not enough browser storage remains to save this recording.");
    }
  }
  return transact(BLOB_STORE, "readwrite", (store) => store.put(blob, id));
};

export const loadBlob = (id: string) => transact<Blob | undefined>(BLOB_STORE, "readonly", (store) => store.get(id));

export const deleteBlob = async (id: string) => {
  await transact(BLOB_STORE, "readwrite", (store) => store.delete(id));
};
