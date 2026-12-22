/**
 * BookLoader — a lightweight CSS-only "book opening" loading animation.
 * Use anywhere data is loading and a plain skeleton feels too flat.
 */
type Size = "xs" | "sm" | "md";

const sizeClass: Record<Size, string> = {
  xs: "book-loader--xs",
  sm: "book-loader--sm",
  md: "",
};

export function BookLoader({
  label = "Loading your books…",
  className = "",
  size = "md",
}: {
  label?: string | null;
  className?: string;
  size?: Size;
}) {
  return (
    <div className={`flex flex-col items-center justify-center gap-4 py-10 ${className}`}>
      <div className={`book-loader ${sizeClass[size]}`} aria-hidden="true">
        <div className="book-loader__cover book-loader__cover--back" />
        <div className="book-loader__page book-loader__page--1" />
        <div className="book-loader__page book-loader__page--2" />
        <div className="book-loader__page book-loader__page--3" />
        <div className="book-loader__cover book-loader__cover--front" />
        <div className="book-loader__spine" />
      </div>
      {label && <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">{label}</p>}
    </div>
  );
}

/** Compact inline loader: tiny book + text on one row. For rows, cells, buttons, headers. */
export function BookLoaderInline({
  label = "Loading…",
  className = "",
}: {
  label?: string | null;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 text-xs text-muted-foreground ${className}`}>
      <span className="book-loader book-loader--xs" aria-hidden="true">
        <span className="book-loader__cover book-loader__cover--back" />
        <span className="book-loader__page book-loader__page--1" />
        <span className="book-loader__page book-loader__page--2" />
        <span className="book-loader__page book-loader__page--3" />
        <span className="book-loader__cover book-loader__cover--front" />
        <span className="book-loader__spine" />
      </span>
      {label && <span>{label}</span>}
    </span>
  );
}

/** Full-panel loader that fills a card/section with a soft surface behind the book. */
export function BookLoaderPanel({
  label = "Loading…",
  className = "",
  size = "sm",
}: {
  label?: string | null;
  className?: string;
  size?: Size;
}) {
  return (
    <div className={`flex items-center justify-center rounded-2xl border border-border/40 bg-surface/40 ${className}`}>
      <BookLoader label={label} size={size} className="!py-6" />
    </div>
  );
}
