// Pictures kept on this device beside the drafts they belong to, which
// localStorage is too small for. Like a draft, each call is best-effort, but
// this one says when it didn't work, so the person can be told.

const NAME = "amorae-drafts";
const STORE = "files";
/** A store that never answers mustn't hold up whoever is waiting for it. */
const PATIENCE_MS = 4000;

// Bytes and not a Blob: some versions of Safari lose a stored Blob.
type Kept = { type: string; bytes: ArrayBuffer };

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const ask = indexedDB.open(NAME, 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore(STORE);
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => fail(ask.error);
  });
}

async function using<T>(
  mode: IDBTransactionMode,
  act: (files: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((done, fail) => {
      const work = db.transaction(STORE, mode);
      const ask = act(work.objectStore(STORE));
      // Only once the whole of it is down, not just asked for.
      work.oncomplete = () => done(ask.result);
      work.onabort = () => fail(work.error);
      work.onerror = () => fail(work.error);
    });
  } finally {
    db.close();
  }
}

// One at a time, so the last picture chosen is the one that stays.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(act: () => Promise<T>): Promise<T> {
  const mine = last.then(() => {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error("storage didn't answer")), PATIENCE_MS);
    });
    return Promise.race([act(), late]).finally(() => clearTimeout(timer));
  });
  last = mine.catch(() => undefined);
  return mine;
}

/** False when it couldn't be kept; then nothing older is left in its place. */
export async function keepFile(key: string, file: Blob): Promise<boolean> {
  try {
    await inTurn(async () => {
      const kept: Kept = { type: file.type, bytes: await file.arrayBuffer() };
      await using("readwrite", (files) => files.put(kept, key));
    });
    return true;
  } catch {
    await dropFile(key);
    return false;
  }
}

export async function keptFile(key: string): Promise<Blob | null> {
  try {
    const kept = await inTurn(() =>
      using("readonly", (files) => files.get(key) as IDBRequest<Kept | undefined>),
    );
    return kept ? new Blob([kept.bytes], { type: kept.type }) : null;
  } catch {
    return null;
  }
}

export async function dropFile(key: string): Promise<void> {
  await inTurn(() => using("readwrite", (files) => files.delete(key))).catch(() => undefined);
}

/** All of them, at sign-out. */
export async function dropAllFiles(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await inTurn(() => using("readwrite", (files) => files.clear())).catch(() => undefined);
}
