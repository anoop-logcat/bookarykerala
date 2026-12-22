import { openDB } from "idb";
import { useEffect, useState } from "react";

/**
 * Tiny IndexedDB snapshot store used to paint heavy admin lists instantly.
 *
 * React Query's persister restores asynchronously *after* the first render, so
 * a big query (the 4.6k-row admin catalogue) still shows a spinner on every
 * cold navigation. Snapshots are read directly and handed to the query as
 * `placeholderData`, so the UI renders from disk immediately while the network
 * refresh happens in the background — and works fully offline.
 */

const DB_NAME = "bookary-snapshots";
const STORE = "snapshots";
const MAX_AGE = 14 * 24 * 60 * 60 * 1000;

type Envelope<T> = { at: number; data: T };

function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    },
  });
}

export async function readSnapshot<T>(key: string): Promise<T | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return null;
  try {
    const db = await getDb();
    const env = (await db.get(STORE, key)) as Envelope<T> | undefined;
    if (!env || Date.now() - env.at > MAX_AGE) return null;
    return env.data;
  } catch {
    return null;
  }
}

export async function writeSnapshot<T>(key: string, data: T): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  try {
    const db = await getDb();
    await db.put(STORE, { at: Date.now(), data } satisfies Envelope<T>, key);
  } catch {
    /* quota / private mode — stay in memory */
  }
}

/** Reads a snapshot once per key. Returns null until it has loaded. */
export function useSnapshot<T>(key: string | null): T | null {
  const [snap, setSnap] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    setSnap(null);
    if (!key) return;
    void readSnapshot<T>(key).then((v) => {
      if (live && v != null) setSnap(v);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return snap;
}
