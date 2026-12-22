import { useState } from "react";
import type React from "react";
import type { Book } from "@/lib/books";
import { colorForBook } from "@/lib/books";
import { cn } from "@/lib/utils";
import { resolveImageUrl } from "@/lib/image-url";

function extractDriveId(s: string): string | null {
  const m1 = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = s.match(/drive\.google\.com\/(?:open|uc)\?[^ ]*id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  const m3 = s.match(/docs\.google\.com\/uc\?[^ ]*id=([a-zA-Z0-9_-]+)/);
  if (m3) return m3[1];
  const m4 = s.match(/drive\.usercontent\.google\.com\/download\?id=([a-zA-Z0-9_-]+)/);
  if (m4) return m4[1];
  return null;
}

/** Ordered list of embeddable URL candidates to try for a Google Drive cover. */
function coverCandidates(url: string): string[] {
  try {
    const clean = url.trim();
    const id = extractDriveId(clean);
    if (!id) return [clean];
    return [
      `https://lh3.googleusercontent.com/d/${id}=w800`,
      `https://drive.google.com/thumbnail?id=${id}&sz=w800`,
      `https://drive.usercontent.google.com/download?id=${id}&export=view`,
    ];
  } catch {
    return [url];
  }
}

function TextCover({ book, color, className }: { book: any; color: string; className?: string }) {
  return (
    <div className={cn("cover", `cover-${color}`, className)}>
      <div className="relative z-10">
        <span className="font-mal text-[10px] tracking-wide text-white/70 line-clamp-1" lang="ml">{book.genre_ml ?? ""}</span>
      </div>
      <div className="relative z-10 flex flex-col items-center gap-1.5 px-1 text-center">
        {book.title_ml && (
          <span className="font-mal text-[18px] font-bold leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)] line-clamp-3" lang="ml">
            {book.title_ml}
          </span>
        )}
        <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.7)] line-clamp-3 leading-snug" lang="en">
          {book.title}
        </span>
      </div>
      <div className="relative z-10 text-center">
        <span className="font-mal text-[11px] text-white/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)] line-clamp-1" lang="ml">
          {book.author_ml ?? book.author}
        </span>
      </div>
    </div>
  );
}

export function BookCover({
  book,
  className,
  colorOverride,
}: {
  book: Pick<Book, "id" | "title" | "title_ml" | "author" | "author_ml" | "genre_ml" | "cover_color"> & { cover_url?: string | null };
  className?: string;
  colorOverride?: string;
}) {
  return <BookCoverImage key={book.cover_url ?? ""} book={book} className={className} colorOverride={colorOverride} />;
}

function BookCoverImage({ book, className, colorOverride }: Parameters<typeof BookCover>[0]) {
  const color = colorOverride ?? colorForBook(book.id);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const resolved = resolveImageUrl(book.cover_url, "book_covers");
  if (resolved && !failed) {
    const candidates = coverCandidates(resolved);
    const src = candidates[Math.min(attempt, candidates.length - 1)];
    return (
      <div className={cn("cover relative overflow-hidden !p-0", `cover-${color}`, className)}>
        <img
          src={src}
          alt={`Cover for ${book.title}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (attempt < candidates.length - 1) setAttempt(attempt + 1);
            else setFailed(true);
          }}
          className="absolute inset-0 h-full w-full object-cover"
        />
        {/* Subtle vignette so image covers blend with the text-cover look */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/40 mix-blend-multiply" />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/5 rounded-[inherit]" />
      </div>
    );
  }
  return <TextCover book={book} color={color} className={className} />;
}

/**
 * Small cover for compact rows such as search suggestions. Shows the book's
 * cover image when it has one that loads, otherwise the given fallback.
 */
export function CoverThumb({
  book,
  className,
  children,
}: {
  book: { title: string; cover_url?: string | null };
  className?: string;
  children?: React.ReactNode;
}) {
  return <CoverThumbImage key={book.cover_url ?? ""} book={book} className={className}>{children}</CoverThumbImage>;
}

function CoverThumbImage({ book, className, children }: Parameters<typeof CoverThumb>[0]) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const resolved = resolveImageUrl(book.cover_url, "book_covers");
  if (!resolved || failed) return <>{children}</>;
  const candidates = coverCandidates(resolved);
  return (
    <img
      src={candidates[Math.min(attempt, candidates.length - 1)]}
      alt={`Cover for ${book.title}`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (attempt < candidates.length - 1) setAttempt(attempt + 1);
        else setFailed(true);
      }}
      className={cn("shrink-0 rounded object-cover", className)}
    />
  );
}
