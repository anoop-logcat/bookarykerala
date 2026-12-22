import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchBooks, fetchGenreFacets, fetchHomeData } from "@/lib/books";

export type Library = {
  id: string;
  slug: string;
  name: string;
  name_ml: string | null;
  location: string | null;
  is_default: boolean;
};

const STORAGE_KEY = "bookary.library_id";

/**
 * Optional per-deployment default library (e.g. a separate Vercel copy can set
 * VITE_DEFAULT_LIBRARY_ID). Falls back to the library flagged is_default.
 */
const ENV_DEFAULT_LIBRARY_ID: string | undefined =
  (import.meta.env?.VITE_DEFAULT_LIBRARY_ID as string | undefined)?.trim() || undefined;

export function pickDefaultLibrary(libraries: Library[]): Library | null {
  if (libraries.length === 0) return null;
  return (
    (ENV_DEFAULT_LIBRARY_ID && libraries.find((l) => l.id === ENV_DEFAULT_LIBRARY_ID)) ||
    libraries.find((l) => l.is_default) ||
    libraries[0]
  );
}

async function fetchLibraries(): Promise<Library[]> {
  const { data, error } = await supabase
    .from("libraries")
    .select("*")
    .order("is_default", { ascending: false })
    .order("name");
  if (error) throw error;
  return ((data ?? []) as Library[]).filter((l) => !(l as { is_hidden?: boolean }).is_hidden);
}

type Ctx = {
  libraries: Library[];
  selected: Library | null;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
};

const LibraryContext = createContext<Ctx | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data: libraries = [] } = useQuery({
    queryKey: ["libraries"],
    queryFn: fetchLibraries,
    staleTime: 1000 * 60 * 10,
  });

  // Read the remembered library after hydration so server and browser render
  // the same first frame (reading storage in the initializer caused mismatches).
  const [selectedId, setSelectedIdState] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    setSelectedIdState(window.localStorage.getItem(STORAGE_KEY));
    setRestored(true);
  }, []);

  // Default to the configured/default library if nothing is chosen, and
  // recover when a remembered library no longer exists in this backend
  // (otherwise every catalogue query filters to an unknown id and returns []).
  useEffect(() => {
    if (!restored || libraries.length === 0) return;
    const stale = selectedId && !libraries.some((l) => l.id === selectedId);
    if (selectedId && !stale) return;
    if (!stale && typeof window !== "undefined" && window.location.pathname.startsWith("/admin")) return;
    const def = pickDefaultLibrary(libraries);
    if (def) {
      setSelectedIdState(def.id);
      window.localStorage.setItem(STORAGE_KEY, def.id);
      if (stale) {
        qc.removeQueries({ queryKey: ["books"] });
        qc.removeQueries({ queryKey: ["home-data"] });
        qc.removeQueries({ queryKey: ["books-page"] });
        qc.removeQueries({ queryKey: ["genre-facets"] });
      }
    }
  }, [restored, libraries, selectedId, qc]);

  // Warm the books cache in the background so navigating to Writers,
  // Languages, Genres, and Search is instant instead of hitting the network
  // on first click.
  useEffect(() => {
    if (!selectedId) return;

    // Prefetch high-priority home/genre data first
    qc.prefetchQuery({ queryKey: ["home-data", selectedId], queryFn: () => fetchHomeData(), staleTime: 60 * 60_000 });
    qc.prefetchQuery({ queryKey: ["genre-facets", selectedId], queryFn: fetchGenreFacets, staleTime: 60 * 60_000 });
    // Also prefetch the first page of books for the home grid
    qc.prefetchQuery({
      queryKey: ["books-page", { page: 1, sort: "rating", direction: "desc", pageSize: 30, libraryId: selectedId }],
      queryFn: () => import("@/lib/books").then(m => m.fetchBooksPage({ page: 1, pageSize: 30, sort: "rating", direction: "desc" })),
      staleTime: 60 * 60_000,
    });

    // Defer the heavy full-catalog fetch significantly to prioritize hero images and interactive paints
    const warmBooks = () => {
      qc.prefetchQuery({ queryKey: ["books", selectedId], queryFn: fetchBooks, staleTime: 60 * 60_000 });
    };

    if ("requestIdleCallback" in window) {
      // Use a much longer timeout (5s) for the 1.5MB+ catalog prefetch
      const id = (window as any).requestIdleCallback(warmBooks, { timeout: 10000 });
      return () => (window as any).cancelIdleCallback(id);
    }
    const id = setTimeout(warmBooks, 5000);
    return () => clearTimeout(id);
  }, [selectedId, qc]);

  const setSelectedId = (id: string | null) => {
    setSelectedIdState(id);
    if (id) {
      window.localStorage.setItem(STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    // Drop cached library-scoped data so we never render another library's
    // books while the new query is in flight.
    qc.removeQueries({ queryKey: ["books"] });
    qc.removeQueries({ queryKey: ["home-data"] });
    qc.removeQueries({ queryKey: ["books-page"] });
    qc.removeQueries({ queryKey: ["new-arrivals"] });
    qc.removeQueries({ queryKey: ["genre-facets"] });
    qc.removeQueries({ queryKey: ["popular-books"] });
  };

  const selected = libraries.find((l) => l.id === selectedId) ?? null;

  return (
    <LibraryContext.Provider value={{ libraries, selected, selectedId, setSelectedId }}>
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used within LibraryProvider");
  return ctx;
}

// Read selected library id outside React (used by query fetchers).
export function getSelectedLibraryId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEY);
}
