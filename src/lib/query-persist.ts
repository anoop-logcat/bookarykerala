import { openDB } from "idb";
import type { QueryClient } from "@tanstack/react-query";
import { persistQueryClient } from "@tanstack/query-persist-client-core";
import type { PersistedClient, Persister } from "@tanstack/query-persist-client-core";

const DB_NAME = "bookary-cache";
const STORE = "query-cache";
const KEY = "client-v1";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000; // keep a week of offline data

/**
 * Query keys worth keeping on disk. These are the heavy, slow-loading reads
 * (admin catalog, library profile, reader catalog) — everything else stays in
 * memory so we never blow past storage quotas the way localStorage did.
 */
const PERSISTED_PREFIXES = [
  "admin-books",
  "admin-library-inventory",
  "admin-overview-book-counts",
  "books",
  "books-page",
  "home-data",
  "libraries",
  "library-by-slug",
  "library-profile",
  "library-posts",
  "library-post-image",
  "favorites",
  "rentals",
  "diary",
  "profile",
  "my-roles",
  "my-role-rows",
  "genres",
  "writers",
  "languages",
  "reviews",
  "book",
  "waitlist",
  "waitlist-position",
  "notifications",
  "suggestions",
  "public-profile",
];


function shouldPersist(queryKey: readonly unknown[]) {
  const head = queryKey[0];
  return typeof head === "string" && PERSISTED_PREFIXES.includes(head);
}

function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    },
  });
}

const idbPersister: Persister = {
  persistClient: async (client: PersistedClient) => {
    try {
      const db = await getDb();
      await db.put(STORE, client, KEY);
    } catch {
      /* storage unavailable (private mode / quota) — cache stays in memory */
    }
  },
  restoreClient: async () => {
    try {
      const db = await getDb();
      return (await db.get(STORE, KEY)) as PersistedClient | undefined;
    } catch {
      return undefined;
    }
  },
  removeClient: async () => {
    try {
      const db = await getDb();
      await db.delete(STORE, KEY);
    } catch {
      /* ignore */
    }
  },
};

/** Restores the offline cache and keeps persisting it. Browser-only. */
export function setupOfflinePersistence(queryClient: QueryClient) {
  if (typeof window === "undefined" || !("indexedDB" in window)) return () => {};
  const [unsubscribe] = persistQueryClient({
    // Cast: the app and the persist package resolve slightly different
    // query-core copies; the runtime instance is the same.
    queryClient: queryClient as unknown as never,

    persister: idbPersister,
    maxAge: MAX_AGE,
    buster: "v1",
    dehydrateOptions: {
      shouldDehydrateQuery: (query) =>
        query.state.status === "success" && shouldPersist(query.queryKey as readonly unknown[]),
    },
  });
  return unsubscribe;
}

export function clearOfflinePersistence() {
  void idbPersister.removeClient();
}
