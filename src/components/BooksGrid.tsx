import { Fragment } from "react";
import { type Book, colorAt } from "@/lib/books";
import { BookCard, BookRow } from "./BookCard";
import { AdSlot, AD_SLOTS } from "./AdSlot";
import { AdBanner } from "./AdBanner";

export type ViewMode = "tile" | "list";

const AD_EVERY = 12;

function FeedAd() {
  return (
    <AdSlot
      slot={AD_SLOTS.catalogueInFeed.slot}
      slotKey={AD_SLOTS.catalogueInFeed.key}
      format="fluid"
      layoutKey={AD_SLOTS.catalogueInFeed.layoutKey}
      className="col-span-full my-2 overflow-hidden rounded-lg border border-border/60 bg-card/40"
    />
  );
}

export function BooksGrid({
  books,
  view = "tile",
  hideShelf = false,
  middleAd = true,
}: {
  books: Book[];
  view?: ViewMode;
  hideShelf?: boolean;
  /** Show the "middle of page" sponsor banner after the first row block. */
  middleAd?: boolean;
}) {
  if (view === "list") {
    return (
      <div className="space-y-2">
        {books.map((b, i) => (
          <Fragment key={b.id}>
            <BookRow book={b} hideShelf={hideShelf} />
            {i > 0 && (i + 1) % AD_EVERY === 0 && i < books.length - 1 ? <FeedAd /> : null}
            {middleAd && i === AD_EVERY - 1 && i < books.length - 1 ? <AdBanner position="middle" className="my-4" /> : null}
          </Fragment>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {books.map((b, i) => (
        <Fragment key={b.id}>
          <BookCard book={b} coverColor={colorAt(i)} hideShelf={hideShelf} />
          {i > 0 && (i + 1) % AD_EVERY === 0 && i < books.length - 1 ? <FeedAd /> : null}
          {middleAd && i === AD_EVERY - 1 && i < books.length - 1 ? (
            <div className="col-span-full"><AdBanner position="middle" className="my-2" /></div>
          ) : null}
        </Fragment>
      ))}
    </div>
  );
}
