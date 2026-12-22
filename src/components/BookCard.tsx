import React from "react";
import { Link } from "@tanstack/react-router";
import { Heart, Star, MapPin, Shield } from "lucide-react";
import { displayRating, genreEnglish, stockState, type Book } from "@/lib/books";
import { bookParam } from "@/lib/book-url";
import { useLibrary } from "@/lib/library";
import { BookCover } from "./BookCover";
import { useFavorites, useToggleFavorite, useRentals, useRequestReturn } from "@/lib/userdata";
import { useIsStaff } from "@/lib/admin";
import { useSession } from "@/lib/auth";

type Props = {
  book: Book;
  minimal?: boolean;
  index?: number;
  coverColor?: string;
  /** Hide the rack/shelf code chip (e.g. on the home grid). */
  hideShelf?: boolean;
};

export const BookCard = React.memo(function BookCard({ book, minimal = false, coverColor, hideShelf = true }: Props) {
  const { user } = useSession();
  const isAdmin = useIsStaff();
  const { data: favorites } = useFavorites();
  const { data: rentals } = useRentals();
  const toggle = useToggleFavorite();
  const requestReturn = useRequestReturn();
  const isFav = !!favorites?.some((f) => f.book_id === book.id);
  const { libraries } = useLibrary();
  const detailId = book.matched_copy_id || book.id;
  const linkId = bookParam({ id: detailId, title: book.title, library_id: book.library_id ?? null }, libraries);
  const displayShelf = book.matched_shelf_code || book.shelf_code;
  const stock = stockState(book);
  const isAvailable = stock === "in";
  // Match a rental to this card by real copy id OR by same work+library, so users
  // who rented a sibling copy still see their own "Request return" button on the
  // grouped work card (never on other users' cards — rentals only contains their own).
  const myActiveRental = (rentals as any[] | undefined)?.find((r) => {
    if (r.returned_at || r.return_requested_at) return false;
    if (r.tracking_status && !["requested", "approved", "delivered"].includes(r.tracking_status)) return false;
    if (r.book_id === detailId || r.book_id === book.id) return true;
    const rb: any = r.books;
    if (!rb) return false;
    const sameWork = book.work_id && rb.work_id && rb.work_id === book.work_id;
    const sameLib = (rb.library_id ?? null) === (book.library_id ?? null);
    return !!sameWork && sameLib;
  });
  // Only the delivered rental exposes a "Request return"; earlier states are still
  // being processed and would confuse the user with a return button that noop-fails.
  const canRequestReturn = myActiveRental?.tracking_status === "delivered";

  return (
    <Link
      to="/books/$id"
      params={{ id: linkId }}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border/60 bg-surface/30 transition hover:-translate-y-1 hover:border-primary/40 hover:bg-surface/60 hover:shadow-[0_18px_40px_-20px_rgba(99,102,241,0.55)]"
    >
      <div className="relative">
        <BookCover
          book={book}
          colorOverride={coverColor}
          className="!rounded-none !rounded-t-2xl"
        />
        {/* Stock indicator — green = on the shelf, amber = lent out, red = out of stock. */}
        <span
          title={stock === "in" ? "Available" : stock === "rented" ? "Rented out" : "Out of stock"}
          className={`absolute right-2.5 bottom-2.5 z-10 h-3 w-3 rounded-full ring-2 ring-black/50 ${
            stock === "in"
              ? "bg-emerald-400 shadow-[0_0_0_2px_rgba(16,185,129,0.35)]"
              : stock === "rented"
                ? "bg-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.4)]"
                : "bg-rose-500 shadow-[0_0_0_2px_rgba(244,63,94,0.4)]"
          }`}
        />

        {!minimal && (
          <>
            {user ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  toggle.mutate({ bookId: book.id, currentlyFav: isFav });
                }}
                className="absolute right-2.5 top-2.5 z-10 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-black/55 hover:bg-black/70"
                aria-label="Favorite"
              >
                <Heart className={`h-4 w-4 ${isFav ? "fill-rose-500 text-rose-500" : "text-white/85"}`} />
              </button>
            ) : null}
            <div className={`absolute right-2.5 z-10 chip ${user ? "top-12" : "top-2.5"}`}>
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <span className="text-white">{displayRating(book).toFixed(1)}</span>
            </div>
          </>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-3 py-2.5">
        <div className="text-[9px] uppercase tracking-wider text-muted-foreground" lang="en">{genreEnglish(book)}</div>
        <h3 className="line-clamp-1 text-xs font-semibold text-foreground group-hover:text-primary">{book.title}</h3>
        <p className="line-clamp-1 text-[11px] text-muted-foreground" lang="en">by {book.author}</p>
        {!minimal && !hideShelf && displayShelf && isAdmin && (
          <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0 text-primary" />
            <span className="truncate">Rack #{displayShelf}</span>
          </div>
        )}
        <div className="mt-2">
          {user ? (
            myActiveRental ? (
              canRequestReturn ? (
                <button
                  type="button"
                  disabled={requestReturn.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    requestReturn.mutate(myActiveRental.id);
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-md bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-300 ring-1 ring-inset ring-rose-400/40 hover:bg-rose-500/25 disabled:opacity-60"
                >
                  {requestReturn.isPending ? "Requesting…" : "Request return"}
                </button>
              ) : (
                <span className="inline-flex w-full items-center justify-center rounded-md bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-sky-300 ring-1 ring-inset ring-sky-400/30">
                  {myActiveRental.tracking_status === "approved" ? "Approved — awaiting delivery" : "Request pending"}
                </span>
              )
            ) : isAvailable ? (
              <span className="inline-flex w-full items-center justify-center rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-primary-foreground shadow-md transition group-hover:opacity-90">
                Request Book
              </span>
            ) : (
              <span className="inline-flex w-full items-center justify-center rounded-md bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-300 ring-1 ring-inset ring-amber-400/30">
                Join waitlist
              </span>
            )
          ) : (
            <span className="inline-flex w-full items-center justify-center rounded-md border border-border bg-background/40 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground group-hover:border-primary/50 group-hover:text-primary">
              View details
            </span>
          )}
        </div>

      </div>


    </Link>
  );
});

export const BookRow = React.memo(function BookRow({ book, hideShelf = false }: { book: Book; hideShelf?: boolean }) {
  const { user } = useSession();
  const isAdmin = useIsStaff();
  const { data: favorites } = useFavorites();
  const toggle = useToggleFavorite();
  const isFav = !!favorites?.some((f) => f.book_id === book.id);
  const { libraries } = useLibrary();
  const detailId = bookParam({ id: book.matched_copy_id || book.id, title: book.title, library_id: book.library_id ?? null }, libraries);
  const displayShelf = book.matched_shelf_code || book.shelf_code;
  return (
    <div className="glass-card flex items-center gap-4 rounded-xl p-3">
      <Link to="/books/$id" params={{ id: detailId }} className="block w-12 shrink-0 cursor-pointer">
        <BookCover book={book} className="!p-1.5 !rounded-md text-[8px]" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to="/books/$id" params={{ id: detailId }} className="block cursor-pointer">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="truncate text-sm font-semibold hover:text-primary">{book.title}</h3>
            {book.title_ml && <span className="font-mal text-sm text-accent" lang="ml">{book.title_ml}</span>}
          </div>
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {book.author} · {genreEnglish(book)}
          {book.publisher && ` · ${book.publisher}`}
        </p>
      </div>
      <span className="hidden items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300 sm:inline-flex">
        <Star className="h-3 w-3 fill-amber-300" /> {displayRating(book).toFixed(1)}
      </span>
      {!hideShelf && displayShelf && isAdmin && (
        <span className="hidden items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">
          <MapPin className="h-3 w-3" /> {displayShelf}
        </span>
      )}
      {user && (
        <button
          type="button"
          onClick={() => toggle.mutate({ bookId: book.id, currentlyFav: isFav })}
          className="cursor-pointer rounded-full p-2 hover:bg-surface-elevated"
          aria-label="Favorite"
        >
          <Heart className={`h-4 w-4 ${isFav ? "fill-rose-500 text-rose-500" : "text-muted-foreground"}`} />
        </button>
      )}
      <Link
        to="/books/$id"
        params={{ id: detailId }}
        className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
      >
        {user ? "Request Book" : "Sign in"}
      </Link>
    </div>
  );
});
