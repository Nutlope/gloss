/**
 * The reader's Together key, for the service worker only. It is kept encrypted
 * (AES-GCM) with a key the browser made and will not hand out again, so the
 * words of it are never written to disk as they are. The storage it sits in is
 * closed to pages as well (see background.ts).
 */

type Sealed = { iv: string; data: string };

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("gloss", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("keys");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const r = make(db.transaction("keys", mode).objectStore("keys"));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

let sealer: Promise<CryptoKey> | null = null;
/** The browser's own key for sealing ours, made on first use. It can't be exported. */
function sealKey(): Promise<CryptoKey> {
  sealer ??= (async () => {
    const db = await open();
    try {
      const had = await run<CryptoKey | undefined>(db, "readonly", (s) => s.get("seal"));
      if (had) return had;
      const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      await run(db, "readwrite", (s) => s.put(made, "seal"));
      return made;
    } finally {
      db.close();
    }
  })();
  sealer.catch(() => (sealer = null));
  return sealer;
}

export async function writeKey(key: string): Promise<void> {
  if (!key) return chrome.storage.local.remove(["key", "apiKey"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(), new TextEncoder().encode(key)));
  await chrome.storage.local.set({ key: { iv: b64(iv), data: b64(data) } satisfies Sealed });
  await chrome.storage.local.remove("apiKey");
}

/** The key, or "" when there is none (or it can no longer be opened, which is the same to the reader). */
export async function readKey(): Promise<string> {
  const s = (await chrome.storage.local.get(["key", "apiKey"])) as { key?: Sealed; apiKey?: string };
  // Version 1.0 kept it as it was typed: sealed the first time it is read.
  if (typeof s.apiKey === "string" && s.apiKey.trim()) {
    const old = s.apiKey.trim();
    await writeKey(old).catch(() => {});
    return old;
  }
  if (!s.key?.iv || !s.key.data) return "";
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(s.key.iv) }, await sealKey(), bytes(s.key.data));
    return new TextDecoder().decode(plain);
  } catch {
    return "";
  }
}
