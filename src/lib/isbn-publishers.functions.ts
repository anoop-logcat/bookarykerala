import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { chinthaFirstProduct, parseChinthaProduct } from "./isbn-chintha";
import { findStoreMatch, searchStoreTitles } from "./publisher-title-match";
import type { BookMatch } from "./metadata-match";
import type { IsbnDetails } from "./isbn";

// Chintha's site blocks browser requests, so the app's server reads its public catalogue.
export const lookupChinthaIsbn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ isbn: z.string().regex(/^97[89]\d{10}$/) }).parse(d))
  .handler(async ({ data }): Promise<IsbnDetails | null> => {
    const init: RequestInit = { headers: { "User-Agent": "Mozilla/5.0 (Bookary ISBN lookup)" }, signal: AbortSignal.timeout(8000), redirect: "follow" };
    try {
      const search = await fetch(`https://www.chinthapublishers.com/ml/catalogsearch/result/?q=${data.isbn}`, init);
      if (!search.ok) return null;
      const url = chinthaFirstProduct(await search.text());
      if (!url) return null;
      const page = await fetch(url, init);
      return page.ok ? parseChinthaProduct(await page.text(), data.isbn) : null;
    } catch (error) {
      console.error("Chintha lookup failed", error);
      return null;
    }
  });

// Title search on Chintha and Mathrubhumi Books; both block browser requests, so the server reads them.
export const searchPublisherTitles = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ title: z.string().trim().min(2).max(200), source: z.enum(["chintha", "mathrubhumi"]) }).parse(d))
  .handler(async ({ data }): Promise<IsbnDetails[]> => {
    try {
      return (await searchStoreTitles(data.title, data.source)).map((h) => h.details);
    } catch (error) {
      console.error("Publisher title search failed", error);
      return [];
    }
  });

const text = z.string().max(300).nullable();
// Automatic check for books DC Books does not have: Chintha, then Mathrubhumi Books.
export const findStorePublisherMatch = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ title: text, title_ml: text, author: text, author_ml: text }).parse(d))
  .handler(async ({ data }): Promise<BookMatch> => {
    try {
      return await findStoreMatch(data);
    } catch (error) {
      console.error("Publisher match failed", error);
      throw new Error("Publisher stores could not be reached.");
    }
  });


// Other Kerala publishers (Don Books, Green Books, Current, NBS, Lipi, …) have no public catalogue; search Google Books and keep their titles.
export const searchOtherPublishers = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ title: z.string().trim().min(2).max(200) }).parse(d))
  .handler(async ({ data }): Promise<IsbnDetails[]> => {
    const { parseGoogleTitleSearch } = await import("./isbn");
    const key = process.env.GOOGLE_BOOKS_API_KEY;
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(`intitle:${data.title}`)}&maxResults=40${key ? `&key=${key}` : ""}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      return res.ok ? parseGoogleTitleSearch(await res.json()) : [];
    } catch (error) {
      console.error("Other publisher search failed", error);
      return [];
    }
  });
