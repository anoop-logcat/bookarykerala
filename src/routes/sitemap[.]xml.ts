import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { bookParam } from "@/lib/book-url";
import { isIndexableDescription } from "@/lib/content-policy";

const BASE_URL = "https://bookary.in";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "weekly", priority: "1.0" },
          { path: "/search", changefreq: "weekly", priority: "0.8" },
          { path: "/libraries", changefreq: "weekly", priority: "0.8" },
          { path: "/genres", changefreq: "weekly", priority: "0.7" },
          { path: "/writers", changefreq: "weekly", priority: "0.7" },
          { path: "/languages", changefreq: "weekly", priority: "0.7" },
          { path: "/about", changefreq: "monthly", priority: "0.4" },
          { path: "/contact", changefreq: "monthly", priority: "0.4" },
          { path: "/privacy", changefreq: "yearly", priority: "0.3" },
          { path: "/terms", changefreq: "yearly", priority: "0.3" },
        ];

        try {
          const allBooks = async () => {
            const rows: Array<{ id: string; title: string | null; library_id: string | null; description: string | null }> = [];
            for (let from = 0; from < 20000; from += 1000) {
              const { data, error } = await supabase.from("books").select("id,title,library_id,description").order("id", { ascending: true }).range(from, from + 999);
              if (error) throw error;
              // Only books with a real synopsis are listed; thin entries stay out of search engines.
              rows.push(...((data ?? []) as typeof rows).filter((b) => isIndexableDescription(b.description)));
              if (!data || data.length < 1000) break;
            }
            return rows;
          };
          const [books, { data: genres }, { data: writers }, { data: libraries }] = await Promise.all([
            allBooks(),
            supabase.from("books").select("genre").not("genre", "is", null).limit(5000),
            supabase.from("books").select("author").not("author", "is", null).limit(5000),
            supabase.from("libraries").select("*"),
          ]);
          const libraryList = (libraries ?? []) as Array<{ id: string; slug: string | null; is_hidden?: boolean }>;
          const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9\u0D00-\u0D7F]+/g, "-").replace(/^-|-$/g, "");
          for (const b of books) entries.push({ path: `/books/${bookParam(b, libraryList)}`, changefreq: "monthly", priority: "0.9" });
          
          const gSet = new Set<string>();
          for (const g of genres ?? []) { const s = slugify(String((g as any).genre ?? "")); if (s) gSet.add(s); }
          for (const s of gSet) entries.push({ path: `/genres/${s}`, changefreq: "weekly", priority: "0.5" });
          
          const wSet = new Set<string>();
          for (const w of writers ?? []) { const s = slugify(String((w as any).author ?? "")); if (s) wSet.add(s); }
          for (const s of wSet) entries.push({ path: `/writers/${s}`, changefreq: "weekly", priority: "0.5" });

          // Added libraries to sitemap
          for (const l of libraryList.filter((x) => !x.is_hidden)) {
            if (l.slug) entries.push({ path: `/libraries/${l.slug}`, changefreq: "weekly", priority: "0.6" });
          }
        } catch (error) {
          console.error("Sitemap generation error:", error);
          // ignore — ship static entries only on error
        }

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ].filter(Boolean).join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" },
        });
      },
    },
  },
});
