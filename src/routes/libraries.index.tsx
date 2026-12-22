import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { BookLoader, BookLoaderInline } from "@/components/BookLoader";
import { Building2, MapPin, Search as SearchIcon, ArrowRight } from "lucide-react";

type LibraryRow = {
  id: string;
  slug: string;
  name: string;
  name_ml: string | null;
  location: string | null;
};

async function fetchLibraryDirectory(): Promise<LibraryRow[]> {
  const { data, error } = await supabase
    .from("libraries")
    .select("*")
    .order("name");
  if (error) throw error;
  return ((data ?? []) as Array<LibraryRow & { is_hidden?: boolean }>).filter((l) => !l.is_hidden);
}

export const Route = createFileRoute("/libraries/")({
  ssr: true,
  head: () => ({
    meta: [
      { title: "Library Directory — Reading Libraries in Kerala · Bookary" },
      { name: "description", content: "Browse every reading library on Bookary. Find a local library by name or place, then explore its Malayalam book catalogue and activities." },
      { property: "og:title", content: "Library Directory — Reading Libraries in Kerala · Bookary" },
      { property: "og:description", content: "Find a local reading library by name or place and explore its Malayalam book catalogue on Bookary." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/libraries" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Library Directory · Bookary" },
      { name: "twitter:description", content: "Find a local reading library by name or place and explore its Malayalam book catalogue." },
    ],
    links: [{ rel: "canonical", href: "https://bookary.in/libraries" }],
  }),
  component: LibraryDirectory,
});

function LibraryDirectory() {
  const { data: libraries = [], isLoading } = useQuery({
    queryKey: ["library-directory"],
    queryFn: fetchLibraryDirectory,
    staleTime: 10 * 60_000,
  });
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return libraries;
    return libraries.filter((l) =>
      [l.name, l.name_ml ?? "", l.location ?? ""].some((s) => s.toLowerCase().includes(n)),
    );
  }, [libraries, q]);

  return (
    <AppLayout>
      <h1 className="mb-1 text-2xl font-bold">Library directory</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        {isLoading
          ? <BookLoaderInline label="Loading libraries…" />
          : `${libraries.length} reading librar${libraries.length === 1 ? "y" : "ies"} on Bookary — pick one to browse its shelves and activities.`}
      </p>

      <div className="glass-card mb-6 flex items-center gap-3 rounded-2xl px-4 py-3">
        <SearchIcon className="h-5 w-5 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search libraries"
          placeholder="Search by library name or place…"
          className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>

      {isLoading ? (
        <BookLoader label="Opening the directory…" />
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">No libraries match "{q}".</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((l) => (
            <li key={l.id}>
              <Link
                to="/libraries/$slug"
                params={{ slug: l.slug }}
                className="group flex h-full cursor-pointer flex-col gap-2 rounded-2xl border border-border/60 bg-surface/30 p-4 transition hover:border-primary/40 hover:bg-surface/60"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-accent">
                    <Building2 className="h-5 w-5 text-white" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold group-hover:text-primary">{l.name}</h2>
                    {l.name_ml && <p className="font-mal text-sm text-accent">{l.name_ml}</p>}
                  </div>
                </div>
                {l.location && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" /> {l.location}
                  </p>
                )}
                <span className="mt-auto inline-flex items-center gap-1.5 pt-2 text-xs font-medium text-primary">
                  View library profile <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppLayout>
  );
}
