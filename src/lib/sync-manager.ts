import { openDB, type IDBPDatabase } from "idb";
import { useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

const DB_NAME = "bookary-sync";
const SYNC_STORE = "mutation-queue";
const CONNECTIVITY_STORE = "connectivity-status";

export type SyncAction = {
  id: string;
  timestamp: number;
  type: string;
  table: string;
  data: any;
  options?: any;
  retryCount: number;
};

let dbPromise: Promise<IDBPDatabase<any>> | null = null;

function getSyncDb() {
  if (typeof window === "undefined" || !("indexedDB" in window)) return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(SYNC_STORE)) {
          db.createObjectStore(SYNC_STORE, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(CONNECTIVITY_STORE)) {
          db.createObjectStore(CONNECTIVITY_STORE);
        }
      },
    });
  }
  return dbPromise;
}

export async function queueMutation(action: Omit<SyncAction, "id" | "timestamp" | "retryCount">) {
  const db = await getSyncDb();
  if (!db) return;

  const syncAction: SyncAction = {
    ...action,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    retryCount: 0,
  };

  await db.put(SYNC_STORE, syncAction);
  console.log(`[Sync] Queued mutation: ${action.type} on ${action.table}`);
  return syncAction.id;
}

export async function getQueuedMutations(): Promise<SyncAction[]> {
  const db = await getSyncDb();
  if (!db) return [];
  const mutations = await db.getAll(SYNC_STORE);
  return mutations.sort((a, b) => a.timestamp - b.timestamp);
}

export async function removeQueuedMutation(id: string) {
  const db = await getSyncDb();
  if (!db) return;
  await db.delete(SYNC_STORE, id);
}

export async function updateMutationRetry(id: string) {
  const db = await getSyncDb();
  if (!db) return;
  const mutation = await db.get(SYNC_STORE, id);
  if (mutation) {
    mutation.retryCount += 1;
    await db.put(SYNC_STORE, mutation);
  }
}

export function useSyncManager() {
  const isSyncing = useRef(false);

  const flushSyncQueue = useCallback(async () => {
    if (isSyncing.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const mutations = await getQueuedMutations();
    if (mutations.length === 0) return;

    isSyncing.current = true;
    console.log(`[Sync] Starting sync of ${mutations.length} mutations...`);

    for (const m of mutations) {
      try {
        let error;
        const table = m.table as any;
        if (m.type === "INSERT") {
          ({ error } = await supabase.from(table).insert(m.data));
        } else if (m.type === "UPSERT") {
          ({ error } = await supabase.from(table).upsert(m.data));
        } else if (m.type === "DELETE") {
          const query = supabase.from(table).delete();
          let q = query;
          for (const [key, val] of Object.entries(m.data)) {
            q = (q as any).eq(key, val as any);
          }
          ({ error } = await q);
        }

        if (error && !error.message.includes("duplicate")) {
          console.error(`[Sync] Failed mutation ${m.id}:`, error);
          await updateMutationRetry(m.id);
        } else {
          await removeQueuedMutation(m.id);
          console.log(`[Sync] Successfully synced ${m.id}`);
        }
      } catch (err) {
        console.error(`[Sync] Fatal error syncing ${m.id}:`, err);
        await updateMutationRetry(m.id);
      }
    }

    isSyncing.current = false;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => {
      console.log("[Sync] App back online, flushing queue...");
      void flushSyncQueue();
    };

    window.addEventListener("online", handleOnline);
    // Periodic check every minute
    const interval = setInterval(flushSyncQueue, 60000);
    
    // Initial flush
    void flushSyncQueue();

    return () => {
      window.removeEventListener("online", handleOnline);
      clearInterval(interval);
    };
  }, [flushSyncQueue]);

  return { flushSyncQueue };
}
