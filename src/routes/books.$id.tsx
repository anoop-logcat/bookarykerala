import { BookLoaderPanel } from "@/components/BookLoader";
import { formatDMY } from "@/lib/utils";
import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { displayRating as catalogRating, fetchBook, fetchBookAvailability, fetchBookCopies, fetchTitleSiblingIds, genreEnglish, genreMalayalam, synopsisFor, slugify } from "@/lib/books";
import { BookCover } from "@/components/BookCover";
import {
  Heart, Star, Calendar, ArrowLeft, NotebookPen,
  Building2, MapPin, Globe, MessageSquare, Trash2, Pencil, Quote, X, Crosshair, Clock, Phone, Home, Lock,
  CheckCircle2, CircleDashed, Truck, PackageCheck, Undo2, Link2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  useFavorites, useRentals, useRentBook, useToggleFavorite,
  useWorkReviews, useUpsertReview, useDeleteReview, useProfile,
  useWaitlist, useJoinWaitlist, useLeaveWaitlist, useWaitlistPosition, useClaimReservation, useDeclineReservation, useRequestReturn, useCancelRentalRequest,
} from "@/lib/userdata";
import { ensureMembership } from "@/lib/memberships";
import { useSession } from "@/lib/auth";
import { useIsAdmin } from "@/lib/admin";
import { useLibrary } from "@/lib/library";
import { MergeReviewModal, type BookGroup } from "@/components/admin/DuplicatesTab";
import { toast } from "sonner";
import { AdSlot, AD_SLOTS } from "@/components/AdSlot";
import { AdBanner } from "@/components/AdBanner";
import { useMemo, useState, useEffect } from "react";
import { hasSubstantialDescription, isIndexableDescription } from "@/lib/content-policy";
import { resolveImageUrl } from "@/lib/image-url";
import { safeJsonLd } from "@/lib/json-ld";
import { cleanDescription } from "@/lib/isbn";
import { bookParam } from "@/lib/book-url";

export const Route = createFileRoute("/books/$id")({
  ssr: true,
  loader: async ({ params, context }) => {
    return context.queryClient.ensureQueryData({
      queryKey: ["book", params.id],
      queryFn: () => fetchBook(params.id),
    });
  },
  head: ({ params, loaderData }) => {
    const book = loaderData as any;
    if (!book) {
      return {
        meta: [
          { title: "Book not found · Bookary" },
          { name: "description", content: "This title is no longer in the Bookary catalogue. Browse the shelves to find another Malayalam book to borrow." },
          { property: "og:title", content: "Book not found · Bookary" },
          { property: "og:description", content: "This title is no longer in the Bookary catalogue. Browse the shelves to find another Malayalam book to borrow." },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary" },
          { property: "og:url", content: `https://bookary.in/books/${params.id}` },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const title = `${book.title}${book.title_ml ? ` (${book.title_ml})` : ""} · Bookary`;
    // Meta descriptions must stay within 50–160 characters, so the synopsis is
    // trimmed against the length of the lead sentence, not a fixed slice.
    const lead = `Borrow ${book.title} by ${book.author} from your local library.`;
    const extra = cleanDescription(book.description, 0).replace(/\s+/g, " ").trim();
    const room = 157 - lead.length - 1;
    const description =
      extra && room > 20
        ? `${lead} ${extra.length > room ? `${extra.slice(0, room).trimEnd()}…` : extra}`
        : lead;
    const pageUrl = `https://bookary.in/books/${bookParam(book, book.library_slug)}`;
    const resolvedImage = resolveImageUrl(book.cover_url, "book_covers");
    const image = resolvedImage?.startsWith("https://") ? resolvedImage : null;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        ...(image ? [{ property: "og:image", content: image }, { name: "twitter:image", content: image }] : []),
        { property: "og:type", content: "book" },
        { property: "og:url", content: pageUrl },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        // Pages without a real synopsis stay out of search engines until one is added.
        ...(isIndexableDescription(book.description) ? [] : [{ name: "robots", content: "noindex, follow" }]),
      ],
      links: [
        { rel: "canonical", href: pageUrl },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: safeJsonLd({
            "@context": "https://schema.org",
            "@type": "Book",
            name: book.title,
            alternateName: book.title_ml || undefined,
            author: { "@type": "Person", name: book.author },
            inLanguage: book.language || "ml",
            genre: book.genre || undefined,
            publisher: book.publisher ? { "@type": "Organization", name: book.publisher } : undefined,
            image,
            description,
            url: pageUrl,
          }),
        },
      ],
    };
  },
  component: BookPage,
});

// ----- Rental timeline -----
// Shows the rental lifecycle for the reader's own rental of this book:
// Requested → Approved → Delivered → Return available → Returned.
// Requested/Approved timestamps come from transaction_log because the
// rentals table doesn't store per-status timestamps. Delivered/returned
// come from the rental row itself (`rented_at`, `returned_at`).
function RentalTimeline({ rental, userId }: { rental: any; userId: string }) {
  // (realtime subscription below refetches this query as rental/log rows change)
  const { data: logs = [], refetch } = useQuery({
    queryKey: ["rental-timeline", userId, rental.book_id, rental.id],
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transaction_log")
        .select("action, metadata, created_at")
        .eq("subject_user_id", userId)
        .eq("book_id", rental.book_id)
        .in("action", ["rental_created", "rental_status"])
        .order("created_at", { ascending: true });
      if (error) return [];
      return data ?? [];
    },
  });

  // Realtime: refresh when this rental row or its log changes.
  useEffect(() => {
    const ch = supabase
      .channel(`rental-timeline-${rental.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rentals", filter: `id=eq.${rental.id}` }, () => { refetch(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "transaction_log", filter: `subject_user_id=eq.${userId}` }, (payload) => {
        if ((payload.new as any)?.book_id === rental.book_id) refetch();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [rental.id, rental.book_id, userId, refetch]);

  const status: string = rental.tracking_status;
  const isRequested = status === "requested";
  const isApproved = status === "approved";
  // Only trust delivered/return timestamps when the status has actually reached those stages.
  // Guards against stale rented_at/returned_at bleeding into a waitlist or fresh request row.
  const statusReachedDelivered = status === "delivered" || status === "returned";
  const statusReachedReturned = status === "returned";

  const requestedAt =
    logs.find((l: any) => l.action === "rental_created")?.created_at ?? rental.created_at ?? null;
  const approvedAt =
    logs.find((l: any) => l.action === "rental_status" && (l.metadata as any)?.to === "approved")?.created_at ?? null;
  const deliveredAt: string | null = statusReachedDelivered ? (rental.rented_at ?? null) : null;
  const returnRequestedAt: string | null = statusReachedDelivered ? (rental.return_requested_at ?? null) : null;
  const returnedAt: string | null = statusReachedReturned ? (rental.returned_at ?? null) : null;
  const dueAt: string | null = statusReachedDelivered ? (rental.due_at ?? null) : null;

  const isDelivered = statusReachedDelivered && !returnedAt;
  const isReturned = statusReachedReturned;

  const fmt = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(undefined, {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;

  type Step = {
    key: string;
    label: string;
    when: string | null;
    hint?: string;
    icon: React.ComponentType<{ className?: string }>;
    state: "done" | "current" | "upcoming";
  };

  const steps: Step[] = [
    {
      key: "requested",
      label: "Requested",
      when: fmt(requestedAt),
      icon: CircleDashed,
      state: isRequested ? "current" : "done",
    },
    {
      key: "approved",
      label: "Approved",
      when: fmt(approvedAt),
      hint: !approvedAt && isRequested ? "Waiting for librarian" : undefined,
      icon: CheckCircle2,
      state: isRequested ? "upcoming" : isApproved ? "current" : "done",
    },
    {
      key: "delivered",
      label: "Delivered",
      when: fmt(deliveredAt),
      hint:
        !deliveredAt && isApproved ? "Awaiting delivery" : undefined,
      icon: Truck,
      state: isDelivered ? "current" : deliveredAt ? "done" : "upcoming",
    },
    {
      key: "return",
      label: returnRequestedAt && !returnedAt ? "Return requested" : "Return available",
      when: returnRequestedAt ? fmt(returnRequestedAt) : dueAt ? `by ${fmt(dueAt)}` : null,
      hint:
        isDelivered && !returnRequestedAt
          ? "You can request a return anytime"
          : undefined,
      icon: PackageCheck,
      state: returnedAt ? "done" : returnRequestedAt ? "current" : isDelivered ? "upcoming" : "upcoming",
    },
    {
      key: "returned",
      label: "Returned",
      when: fmt(returnedAt),
      icon: Undo2,
      state: isReturned ? "done" : "upcoming",
    },
  ];

  return (
    <div className="mt-5 rounded-2xl border border-border/60 bg-surface/40 p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Clock className="h-3.5 w-3.5" /> Rental timeline
      </div>
      <ol className="relative space-y-3">
        {steps.map((s, i) => {
          const Icon = s.icon;
          const tone =
            s.state === "done"
              ? "text-emerald-300 border-emerald-400/40 bg-emerald-500/10"
              : s.state === "current"
                ? "text-primary border-primary/40 bg-primary/10"
                : "text-muted-foreground/70 border-border bg-surface";
          return (
            <li key={s.key} className="flex items-start gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={`grid h-7 w-7 place-items-center rounded-full border ${tone}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {i < steps.length - 1 && (
                  <span
                    className={`mt-1 h-6 w-px ${s.state === "done" ? "bg-emerald-400/40" : "bg-border"}`}
                  />
                )}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div
                  className={`text-sm font-semibold ${s.state === "upcoming" ? "text-muted-foreground/80" : "text-foreground"}`}
                >
                  {s.label}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {s.when ?? s.hint ?? "—"}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}



function BookPage() {
  const { id: linkId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useSession();
  const { data: profile } = useProfile();
  const { data: book, isLoading } = useQuery({ queryKey: ["book", linkId], queryFn: () => fetchBook(linkId) });
  // The address may be a readable link or an older full id; everything below uses the book's real id.
  const id = book?.id ?? "";
  // Older links move to the readable address without loading the book again.
  const readableId = book ? bookParam(book, book.library_slug) : null;
  useEffect(() => {
    if (!book || !readableId || readableId === linkId) return;
    queryClient.setQueryData(["book", readableId], book);
    navigate({ to: "/books/$id", params: { id: readableId }, replace: true });
  }, [book, readableId, linkId, navigate, queryClient]);
  const workId = (book as any)?.work_id ?? book?.id;
  const { data: copiesRaw = [] } = useQuery({
    enabled: !!workId,
    queryKey: ["book-copies", workId],
    queryFn: () => fetchBookCopies(workId as string),
  });
  const copies = useMemo(() => {
    const seen = new Set<string>();
    return copiesRaw.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  }, [copiesRaw]);
  const { data: availability } = useQuery({
    enabled: !!book && !!user && !!id,
    queryKey: ["book-availability", id],
    queryFn: () => fetchBookAvailability(id),
  });

  const { data: favorites } = useFavorites();
  const { data: rentals } = useRentals();
  // Reviews/ratings are global: pull every row for this title across all
  // libraries. Stock (rack, shelf code, serial, copies) stays library-scoped.
  const titleKey = (book as any)?.title_key as string | null | undefined;
  const { data: titleSiblingIds = [] } = useQuery({
    enabled: !!titleKey,
    queryKey: ["title-siblings", titleKey],
    queryFn: () => fetchTitleSiblingIds(titleKey as string),
  });
  const reviewBookIds = useMemo(
    () => [...new Set([id, ...copies.map((c) => c.id), ...titleSiblingIds])].filter(Boolean),
    [id, copies, titleSiblingIds],
  );
  const { data: rawReviews = [] } = useWorkReviews(reviewBookIds, id);
  // Dedupe: some readers have review rows on multiple sibling copies from an older bug.
  // Keep the newest row per author so the list never shows the same review twice.
  const reviews = useMemo(() => {
    const byUser = new Map<string, (typeof rawReviews)[number]>();
    for (const r of rawReviews) {
      const existing = byUser.get(r.user_id);
      if (!existing || new Date(r.created_at).getTime() > new Date(existing.created_at).getTime()) {
        byUser.set(r.user_id, r);
      }
    }
    return Array.from(byUser.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [rawReviews]);
  const { data: myWaitlist = [] } = useWaitlist();
  const { data: waitlistPos } = useWaitlistPosition(id);

  const rent = useRentBook();
  const joinWait = useJoinWaitlist();
  const leaveWait = useLeaveWaitlist();
  const claimReservation = useClaimReservation();
  const declineReservation = useDeclineReservation();
  const cancelRequest = useCancelRentalRequest();
  const requestReturn = useRequestReturn();
  const toggle = useToggleFavorite();
  const [showRent, setShowRent] = useState(false);
  const [showWait, setShowWait] = useState(false);
  const isAdmin = useIsAdmin();
  const [showMerge, setShowMerge] = useState(false);

  const avgRating = useMemo(() => {
    if (!reviews.length) return null;
    return reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  }, [reviews]);

  // Opening a book auto-enrolls the reader as a member of that book's library.
  const bookLibId = (book as any)?.library_id as string | undefined;
  useEffect(() => {
    if (user && bookLibId) ensureMembership(bookLibId);
  }, [user, bookLibId]);

  // Enforce library isolation: if the reader has picked a library, they may
  // only view books from that library. Prevents cross-library detail leaks.
  const { selectedId, libraries, setSelectedId } = useLibrary();
  const libMismatch = !!(book && selectedId && bookLibId && bookLibId !== selectedId);
  const bookLibName = libMismatch ? libraries.find((l) => l.id === bookLibId)?.name : null;

  if (isLoading) return <AppLayout><BookLoaderPanel label="Opening this book…" className="min-h-[16rem]" /></AppLayout>;
  if (!book) return <AppLayout><p>Book not found.</p></AppLayout>;
  if (libMismatch) {
    return (
      <AppLayout>
        <div className="glass-card mx-auto max-w-md rounded-2xl p-8 text-center">
          <Building2 className="mx-auto mb-3 h-10 w-10 text-amber-400" />
          <h1 className="text-xl font-bold">Different library</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{book.title}</span> belongs to
            {bookLibName ? <> <span className="font-medium text-foreground">{bookLibName}</span></> : " another library"}.
            Switch libraries to view its details and borrow it.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {bookLibId && (
              <button
                type="button"
                onClick={() => { setSelectedId(bookLibId); }}
                className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Switch to {bookLibName ?? "this library"}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate({ to: "/home" })}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm hover:bg-surface-elevated"
            >
              Back to catalogue
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }


  const isFav = !!favorites?.some((f) => f.book_id === book.id);
  // If this displayed copy is out but a sibling copy in the same work is available,
  // target the available copy so the reader can still request the book.
  const availableCopy = copies.find((c) => (c.availability ?? "available") === "available");
  const thisCopyAvailable = (book.availability ?? "available") === "available";
  const targetId = thisCopyAvailable ? book.id : (availableCopy?.id ?? book.id);
  const copyIds = new Set([book.id, targetId, ...copies.map((c) => c.id)]);
  const activeRental = rentals?.find((r: any) => copyIds.has(r.book_id) && !r.returned_at && r.tracking_status === "delivered");
  const pendingRequest = rentals?.find((r: any) => copyIds.has(r.book_id) && !r.returned_at && ["requested", "approved"].includes(r.tracking_status));
  const pendingReservation = rentals?.find((r: any) => copyIds.has(r.book_id) && !r.returned_at && r.tracking_status === "reserved");
  const onWaitlist = !!myWaitlist?.some((w: any) => w.book_id === book.id);
  // Only show "rented by another reader" when no copy in the work is free.
  const anyCopyAvailable = thisCopyAvailable || !!availableCopy;
  const otherRental = !anyCopyAvailable && !activeRental && !pendingReservation
    ? { due_at: availability?.due_at ?? null }
    : null;


  const displayRating = avgRating ?? catalogRating(book);
  const enGenre = genreEnglish(book);
  const mlGenre = genreMalayalam(book);
  const requireSignIn = (msg: string) => {
    toast.error(msg);
    navigate({ to: "/auth", search: { redirect: pathname } });
  };


  // Renders the primary action used both inline and in the fixed mobile bar.
  const PrimaryAction = ({ className = "" }: { className?: string }) => {
    if (pendingReservation) {
      return (
        <div className={`flex flex-col items-stretch gap-1.5 ${className}`}>
          <button
            type="button"
            onClick={() => claimReservation.mutate(pendingReservation.id)}
            disabled={claimReservation.isPending}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-emerald-950 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Clock className="h-4 w-4" /> Claim reservation
          </button>
          <button
            type="button"
            onClick={() => declineReservation.mutate(pendingReservation.id)}
            disabled={declineReservation.isPending}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-surface px-6 py-2 text-xs font-semibold hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-60"
          >
            Let next reader have it
          </button>
          {pendingReservation.reserved_until && (
            <span className="text-center text-[11px] text-emerald-200/80">Reserve before {new Date(pendingReservation.reserved_until).toLocaleString()}</span>
          )}
        </div>
      );
    }
    if (activeRental) {
      return (
        <div className={`flex flex-col items-stretch gap-1 ${className}`}>
          <span className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
            ✓ Rented · due {formatDMY(activeRental.due_at)}
          </span>
          <button
            type="button"
            onClick={() => requestReturn.mutate(activeRental.id)}
            disabled={requestReturn.isPending}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {requestReturn.isPending ? "Sending…" : "Request return"}
          </button>
        </div>
      );
    }
    if (pendingRequest) {
      const approved = pendingRequest.tracking_status === "approved";
      return (
        <div className={`flex flex-col items-stretch gap-1.5 ${className}`}>
          <span className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${approved ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-200"}`}>
            {approved ? "✓ Approved — awaiting delivery" : "Request sent — awaiting approval"}
          </span>
          <button
            type="button"
            onClick={() => { if (window.confirm("Cancel this request?")) cancelRequest.mutate(pendingRequest.id); }}
            disabled={cancelRequest.isPending}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cancelRequest.isPending ? "Cancelling…" : "Cancel request"}
          </button>
        </div>
      );
    }
    if (otherRental) {
      return onWaitlist ? (
        <div className={`flex flex-col items-stretch gap-1.5 ${className}`}>
          <button
            type="button"
            onClick={() => leaveWait.mutate(book.id)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-6 py-3 text-sm font-semibold text-amber-200 hover:bg-amber-500/20"
          >
            <Clock className="h-4 w-4" /> Cancel waitlist
          </button>
          {typeof waitlistPos === "number" && (
            <span className="text-center text-[11px] text-amber-200/80">You're #{waitlistPos} in line</span>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => user ? setShowWait(true) : requireSignIn("Sign in to join the waitlist")}
          className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-amber-950 hover:opacity-90 ${className}`}
        >
          <Clock className="h-4 w-4" /> Join waiting list
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => user ? setShowRent(true) : requireSignIn("Sign in to rent")}
        disabled={rent.isPending}
        className={`relative inline-flex cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-primary via-primary to-accent px-7 py-3.5 text-sm font-bold uppercase tracking-wide text-primary-foreground shadow-[0_18px_40px_-12px_hsl(var(--primary)/0.7)] transition hover:scale-[1.02] hover:shadow-[0_22px_50px_-12px_hsl(var(--primary)/0.85)] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
        {rent.isPending ? "Sending request…" : "Request Book"}
      </button>
    );
  };


  return (
    <AppLayout>
      <button onClick={() => navigate({ to: "/home" })} className="mb-5 inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to library
      </button>
      <div className="grid gap-5 md:grid-cols-[280px_1fr] md:gap-8">
        <div className="mx-auto w-full max-w-[220px] sm:max-w-[280px] md:mx-0">
          <BookCover book={book} className="w-full !aspect-[2/3] rounded-xl shadow-lg" />
          {isAdmin && book.shelf_code && (
            <div className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-surface px-4 py-2.5 text-sm">
              <MapPin className="h-4 w-4 text-primary" />
              <span className="font-medium">Rack #{book.shelf_code}</span>
            </div>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <Link
              to="/genres/$slug"
              params={{ slug: slugify(book.genre) }}
              className="cursor-pointer rounded-full bg-primary/10 px-2.5 py-0.5 text-primary hover:bg-primary/20"
            >
              {enGenre}
            </Link>
            {mlGenre && <>· <span className="font-mal text-accent">{mlGenre}</span></>}
          </div>
          <h1 className="mt-1 break-words text-2xl font-bold sm:text-3xl md:text-4xl">{book.title}</h1>
          {book.title_ml && <p className="font-mal mt-1 break-words text-lg text-accent sm:text-xl">{book.title_ml}</p>}
          <p className="mt-3 text-muted-foreground">
            by{" "}
            <Link
              to="/writers/$slug"
              params={{ slug: slugify(book.author) }}
              className="cursor-pointer font-medium text-foreground hover:text-primary hover:underline"
            >
              {book.author}
            </Link>
            {book.author_ml && <> · <Link to="/writers/$slug" params={{ slug: slugify(book.author) }} className="font-mal cursor-pointer hover:text-primary hover:underline">{book.author_ml}</Link></>}
          </p>
          {book.original_author && book.original_author !== book.author_ml && (
            <p className="mt-1 text-xs text-muted-foreground">Original author: <span className="font-mal">{book.original_author}</span></p>
          )}

          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1.5 text-amber-300">
              <Star className="h-3.5 w-3.5 fill-amber-300" />
              {displayRating.toFixed(1)}
              {reviews.length > 0 && <span className="text-xs text-amber-200/70">· {reviews.length} review{reviews.length !== 1 && "s"}</span>}
            </span>
            {isAdmin && book.shelf_code && <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1.5 text-primary"><MapPin className="h-3.5 w-3.5" />Rack {book.shelf_code}</span>}
            {book.published_year && <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5"><Calendar className="h-3.5 w-3.5" />{book.published_year}</span>}
            {book.publisher && <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5"><Building2 className="h-3.5 w-3.5" />{book.publisher}</span>}
            {book.language && <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5"><Globe className="h-3.5 w-3.5" />{book.language}</span>}
            {isAdmin && (
              <button
                onClick={() => setShowMerge(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-primary hover:bg-primary/20"
                title="Link this book as a copy of another book"
              >
                <Link2 className="h-3.5 w-3.5" />
                Merge as copy of…
              </button>
            )}
          </div>

          <div className="mt-6">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">About</h2>
            <p className="text-base leading-relaxed text-foreground/80">{synopsisFor(book)}</p>
          </div>

          {copies.length > 1 && (
            <div className="mt-6">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Copies in this library{isAdmin ? ` · ${copies.length}` : ""}
              </h2>
              <div className="flex flex-wrap gap-2">
                {copies.map((c) => {
                  const avail = (c.availability ?? "available") === "available";
                  const isCurrent = c.id === book.id;
                  return (
                    <Link
                      key={c.id}
                      to="/books/$id"
                      params={{ id: c.id }}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition hover:scale-[1.03] ${isCurrent ? "ring-2 ring-primary/50 " : ""}${
                        avail
                          ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                          : "border-rose-400/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      }`}
                      title={avail ? "Open this copy" : (c.availability ?? "unavailable").replace(/_/g, " ")}
                    >
                      <MapPin className="h-3 w-3" />
                      {isAdmin ? `Rack ${c.shelf_code ?? "—"}` : "Copy"}
                      <span className="opacity-70">· {avail ? "in" : "out"}</span>
                    </Link>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                You don't need to pick a copy — just tap <span className="font-semibold text-foreground">Request Book</span> and we'll auto-assign the next available serial for you.
                {!thisCopyAvailable && availableCopy && (
                  <> This copy is out; tap any <span className="font-semibold text-emerald-300">in</span> chip to browse another copy.</>
                )}
              </p>

            </div>
          )}


          {otherRental && !activeRental && (
            <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              Currently rented by another reader{otherRental.due_at ? ` — due ${formatDMY(otherRental.due_at)}` : ""}. Join the waiting list and you'll be auto-assigned when it's returned.
            </div>
          )}

          {pendingReservation && (
            <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              Good news — this book is available for you. Claim it before the reservation expires.
            </div>
          )}

          {user && (activeRental || pendingRequest) && (
            <RentalTimeline rental={(activeRental ?? pendingRequest)!} userId={user.id} />
          )}



          {/* Inline action row (hidden on mobile — fixed bar below) */}
          <div className="mt-7 hidden flex-wrap gap-3 md:flex">
            <PrimaryAction />
            <button
              type="button"
              onClick={() => user ? toggle.mutate({ bookId: book.id, currentlyFav: isFav }) : requireSignIn("Sign in to save favorites")}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold ${isFav ? "border-rose-500/40 bg-rose-500/10 text-rose-300" : "border-border bg-surface hover:bg-surface-elevated"}`}
            >
              <Heart className={`h-4 w-4 ${isFav ? "fill-rose-400" : ""}`} />
              {isFav ? "Loved" : "Add to Loved"}
            </button>
          </div>


          {!user && (
            <div className="mt-6 rounded-xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-200">
              <Link to="/auth" search={{ redirect: pathname }} className="cursor-pointer font-semibold underline underline-offset-2">Sign in</Link> to rent this book, save it to Loved, leave a review, and start a reading diary.
            </div>
          )}
        </div>
      </div>

      {/* Mobile fixed action bar */}
      <div className="fixed inset-x-0 bottom-14 z-30 border-t border-border/60 bg-background/95 px-3 py-3 backdrop-blur-xl md:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => user ? toggle.mutate({ bookId: book.id, currentlyFav: isFav }) : requireSignIn("Sign in to save favorites")}
            className={`grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-xl border ${isFav ? "border-rose-500/40 bg-rose-500/10 text-rose-300" : "border-border bg-surface"}`}
            aria-label="Loved"
          >
            <Heart className={`h-4 w-4 ${isFav ? "fill-rose-400" : ""}`} />
          </button>
          <div className="flex-1"><PrimaryAction className="w-full !py-3.5" /></div>
        </div>
      </div>

      {/* Rent confirmation modal */}
      {showRent && user && profile && (
        <RentModal
          defaultAddress={(profile as any).address ?? ""}
          defaultPhone={(profile as any).phone ?? ""}
          title={book.title}
          onClose={() => setShowRent(false)}
          onConfirm={(addr, phone) => {
            rent.mutate(
              { bookId: targetId, address: addr, phone },
              {
                onSuccess: () => {
                  setShowRent(false);
                  toast.success("Request sent — tracking saved to your profile", {
                    action: { label: "Track", onClick: () => navigate({ to: "/profile" }) },
                  });
                },
              },
            );
          }}
          pending={rent.isPending}
        />

      )}

      {/* Waitlist join modal */}
      {showWait && user && (
        <WaitlistModal
          title={book.title}
          defaultAddress={(profile as any)?.address ?? ""}
          onClose={() => setShowWait(false)}
          onConfirm={(addr) => {
            joinWait.mutate({ bookId: book.id, address: addr }, { onSuccess: () => setShowWait(false) });
          }}
          pending={joinWait.isPending}
        />
      )}

      <AdSlot
        contentReady={hasSubstantialDescription(book.description)}
        slot={AD_SLOTS.bookInArticle.slot}
      slotKey={AD_SLOTS.bookInArticle.key}
        format="fluid"
        layout="in-article"
        className="mt-10 overflow-hidden rounded-lg border border-border/60 bg-card/40 text-center"
      />

      <AdBanner position="middle" className="mt-10" />

      {/* Reviews section */}
      <section className="mt-12 pb-24 md:pb-0">
        <div className="mb-4 flex items-center gap-3">
          <MessageSquare className="h-5 w-5 text-accent" />
          <h2 className="text-xl font-bold">Reviews</h2>
          <span className="text-sm text-muted-foreground">({reviews.length})</span>
        </div>
        {user ? (
          <ReviewForm bookId={book.id} copyIds={reviewBookIds} existing={reviews.find((r) => r.user_id === user.id)} />
        ) : (
          <div className="glass-card mb-4 flex items-center justify-between gap-3 rounded-2xl p-4 text-sm">
            <span className="text-muted-foreground">Sign in to share your rating, review, and a favourite quote.</span>
            <Link to="/auth" search={{ redirect: pathname }} className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90">Sign in</Link>
          </div>
        )}
        {reviews.length === 0 ? (
          <p className="glass-card rounded-2xl p-6 text-center text-sm text-muted-foreground">
            No reviews yet. {user ? "Be the first to share what you thought." : ""}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {reviews.map((r) => (
              <article key={r.id} className="glass-card rounded-2xl p-5">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <Link
                    to="/u/$id"
                    params={{ id: r.user_id }}
                    className="flex cursor-pointer items-center gap-2 hover:opacity-90"
                  >
                    <div className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-primary to-accent text-xs font-bold text-white">
                      {(r.author_display_name ?? "R").slice(0, 1).toUpperCase()}
                    </div>
                    <span className="text-sm font-medium">
                      {r.user_id === user?.id ? "You" : (r.author_display_name ?? "Reader")}
                    </span>
                    {r.author_tag && (
                      <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-accent">{r.author_tag}</span>
                    )}
                    <span className="text-xs text-muted-foreground">· {formatDMY(r.created_at)}</span>
                  </Link>
                  <div className="flex">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className={`h-4 w-4 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />
                    ))}
                  </div>
                </div>
                {r.body && <p className="text-sm text-foreground/85">{r.body}</p>}
                {r.favorite_quote && (
                  <blockquote className="mt-3 flex gap-3 rounded-xl border-l-2 border-accent bg-accent/5 px-4 py-3 text-sm italic text-foreground/85">
                    <Quote className="h-4 w-4 shrink-0 text-accent" />
                    <span>{r.favorite_quote}</span>
                  </blockquote>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
      {showMerge && book && (
        <MergeReviewModal
          seed={{
            key: book.id,
            rows: [{
              id: book.id,
              title: book.title ?? null,
              title_ml: (book as any).title_ml ?? null,
              author: book.author ?? null,
              author_ml: (book as any).author_ml ?? null,
              library_id: (book as any).library_id ?? null,
              cover_url: (book as any).cover_url ?? null,
              copies_total: null,
              created_at: null,
              shelf_code: (book as any).shelf_code ?? null,
              shelf_no: (book as any).shelf_no ?? null,
              work_id: (book as any).work_id ?? null,
            }] as any,
          } as BookGroup}
          libMap={new Map()}
          onClose={() => setShowMerge(false)}
          onDone={() => { setShowMerge(false); toast.success("Copies linked"); }}
        />
      )}
    </AppLayout>
  );
}

function useGeolocateAddress(setAddress: (a: string) => void) {
  const [busy, setBusy] = useState(false);
  const detect = () => {
    if (!navigator.geolocation) return toast.error("Geolocation unsupported");
    setBusy(true);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const { latitude, longitude } = pos.coords;
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
        const j = await res.json();
        const addr = j.display_name || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        setAddress(addr);
        toast.success("Current location filled in");
      } catch {
        toast.error("Couldn't fetch address");
      } finally {
        setBusy(false);
      }
    }, () => { setBusy(false); toast.error("Location permission denied"); });
  };
  return { detect, busy };
}

function RentModal({
  defaultAddress, defaultPhone, title, onClose, onConfirm, pending,
}: {
  defaultAddress: string; defaultPhone: string; title: string;
  onClose: () => void; onConfirm: (addr: string, phone: string) => void; pending: boolean;
}) {
  const [address, setAddress] = useState(defaultAddress);
  const [phone, setPhone] = useState(defaultPhone);
  const [touched, setTouched] = useState(false);
  const { detect, busy } = useGeolocateAddress(setAddress);

  const addressTrim = address.trim();
  const phoneDigits = phone.replace(/\D/g, "");
  const addressError = addressTrim.length < 8 ? "Please enter a complete delivery address" : "";
  const phoneError = phoneDigits.length < 10 ? "Enter a valid 10-digit mobile number" : "";
  const canSubmit = !addressError && !phoneError && !pending;

  const submit = () => {
    setTouched(true);
    if (!canSubmit) return;
    onConfirm(addressTrim, phoneDigits);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl">
        {/* Header */}
        <div className="relative border-b border-border/60 bg-gradient-to-br from-primary/15 via-transparent to-accent/10 px-6 pb-5 pt-6">
          <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-surface-elevated hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
          <h2 className="text-lg font-bold">Confirm rental</h2>
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{title}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[10px] font-medium uppercase tracking-wider">
            <div className="rounded-lg bg-primary/20 px-2 py-1.5 text-primary">1. Details</div>
            <div className="rounded-lg bg-emerald-500/15 px-2 py-1.5 text-emerald-300">2. Free rental</div>
            <div className="rounded-lg bg-accent/15 px-2 py-1.5 text-accent">3. Tracking</div>
          </div>
        </div>

        <div className="space-y-5 px-6 py-5">
          {/* Address card */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
                <Home className="h-3.5 w-3.5 text-primary" />
                Delivery address <span className="text-destructive">*</span>
              </label>
              <button
                type="button"
                onClick={detect}
                disabled={busy}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface/60 px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-surface-elevated hover:text-foreground disabled:opacity-60"
              >
                <Crosshair className="h-3 w-3" /> {busy ? "Locating…" : "Auto-fill"}
              </button>
            </div>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onBlur={() => setTouched(true)}
              required
              placeholder="House / building, street, town, pincode"
              rows={3}
              className={`w-full resize-none rounded-xl border bg-background/60 px-3 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-primary/30 ${
                touched && addressError ? "border-destructive focus:border-destructive" : "border-border focus:border-primary"
              }`}
            />
            {touched && addressError ? (
              <p className="mt-1 text-[11px] text-destructive">{addressError}</p>
            ) : (
              <p className="mt-1 text-[11px] text-muted-foreground">Saved to your profile so future rentals pre-fill.</p>
            )}
          </div>

          {/* Phone card */}
          <div>
            <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
              <Phone className="h-3.5 w-3.5 text-primary" />
              Mobile number <span className="text-destructive">*</span>
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-surface/60 px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-muted-foreground">
                <Lock className="h-2.5 w-2.5" /> Private
              </span>
            </label>
            <div className={`flex items-center overflow-hidden rounded-xl border bg-background/60 transition focus-within:ring-2 focus-within:ring-primary/30 ${
              touched && phoneError ? "border-destructive" : "border-border focus-within:border-primary"
            }`}>
              <span className="border-r border-border/60 bg-surface/40 px-3 py-2.5 text-sm text-muted-foreground">+91</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => setTouched(true)}
                required
                maxLength={14}
                placeholder="98xxxxxxxx"
                inputMode="numeric"
                pattern="[0-9]{10}"
                className="w-full bg-transparent px-3 py-2.5 text-sm outline-none"
              />
            </div>
            {touched && phoneError ? (
              <p className="mt-1 text-[11px] text-destructive">{phoneError}</p>
            ) : (
              <p className="mt-1 text-[11px] text-muted-foreground">For courier updates only — never shown publicly.</p>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-surface/40 px-3 py-2.5 text-xs text-muted-foreground">
            <Clock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent" />
            <span>Return window: <span className="font-medium text-foreground">30 days</span>. Staff can update due and return status from the admin panel.</span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-2 border-t border-border/60 bg-surface/30 px-6 py-4">
          <button onClick={onClose} className="flex-1 cursor-pointer rounded-xl border border-border px-4 py-2.5 text-sm hover:bg-surface-elevated">Cancel</button>
          <button
            onClick={submit}
            disabled={!canSubmit}
            className="flex-1 cursor-pointer rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Confirming…" : "Confirm free rental"}
          </button>
        </div>
      </div>
    </div>
  );
}


function WaitlistModal({
  title, defaultAddress, onClose, onConfirm, pending,
}: {
  title: string; defaultAddress: string;
  onClose: () => void; onConfirm: (addr: string) => void; pending: boolean;
}) {
  const [address, setAddress] = useState(defaultAddress);
  const [touched, setTouched] = useState(false);
  const { detect, busy } = useGeolocateAddress(setAddress);
  const addressTrim = address.trim();
  const addressError = addressTrim.length < 8 ? "Please enter a complete delivery address" : "";
  const canSubmit = !addressError && !pending;
  const submit = () => {
    setTouched(true);
    if (!canSubmit) return;
    onConfirm(addressTrim);
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-border bg-popover p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Join the waiting list</h2>
            <p className="text-xs text-muted-foreground">{title}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <p className="mb-3 rounded-xl bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
          When the current reader returns this book, you'll be automatically assigned a free rental.
        </p>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Delivery address <span className="text-destructive">*</span>
          </label>
          <button type="button" onClick={detect} disabled={busy} className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface/60 px-2 py-0.5 text-[11px] hover:bg-surface-elevated disabled:opacity-60">
            <Crosshair className="h-3 w-3" /> {busy ? "Locating…" : "Use current location"}
          </button>
        </div>
        <textarea
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onBlur={() => setTouched(true)}
          rows={3}
          required
          placeholder="House, street, town, pincode"
          className={`w-full rounded-xl border bg-background/60 px-3 py-2.5 text-sm outline-none ${touched && addressError ? "border-destructive" : "border-border focus:border-primary"}`}
        />
        {touched && addressError && <p className="mt-1 text-[11px] text-destructive">{addressError}</p>}
        <div className="mt-5 flex gap-2">
          <button onClick={onClose} className="flex-1 cursor-pointer rounded-xl border border-border px-4 py-2.5 text-sm hover:bg-surface-elevated">Cancel</button>
          <button
            onClick={submit}
            disabled={!canSubmit}
            className="flex-1 cursor-pointer rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-amber-950 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Adding…" : "Join waiting list"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ReviewForm({ bookId, copyIds, existing }: { bookId: string; copyIds: string[]; existing?: { id: string; rating: number; body: string; favorite_quote?: string | null } }) {
  const upsert = useUpsertReview();
  const del = useDeleteReview();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [quote, setQuote] = useState(existing?.favorite_quote ?? "");
  const [editing, setEditing] = useState(!existing);

  // Sync local state when existing review changes (e.g. after upsert refetch).
  useEffect(() => {
    if (existing) {
      setRating(existing.rating);
      setBody(existing.body);
      setQuote(existing.favorite_quote ?? "");
    }
  }, [existing?.id, existing?.rating]);

  if (existing && !editing) {
    return (
      <div className="glass-card mb-4 rounded-2xl p-4">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">Your review:</span>
          <div className="flex">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star key={i} className={`h-4 w-4 ${i < existing.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />
            ))}
          </div>
          <span className="text-xs text-muted-foreground">{existing.rating}/5</span>
          <button onClick={() => setEditing(true)} className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface-elevated">
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
          <button onClick={() => del.mutate({ bookId, reviewId: existing.id })} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/10">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
        {existing.body && <p className="mt-2 text-sm text-foreground/85">{existing.body}</p>}
        {existing.favorite_quote && (
          <blockquote className="mt-2 rounded-lg border-l-2 border-accent bg-accent/5 px-3 py-2 text-xs italic text-foreground/80">
            "{existing.favorite_quote}"
          </blockquote>
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">Only one review per book — edit yours to update.</p>
      </div>
    );
  }

  const displayRatingPreview = hover || rating;

  return (
    <div className="glass-card mb-4 rounded-2xl p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-sm font-medium">Your rating:</span>
        <div onMouseLeave={() => setHover(0)} className="flex">
          {Array.from({ length: 5 }).map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setRating(i + 1)}
              onMouseEnter={() => setHover(i + 1)}
              className="cursor-pointer p-0.5"
              aria-label={`${i + 1} stars`}
            >
              <Star className={`h-6 w-6 transition ${i < displayRatingPreview ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30 hover:text-amber-200"}`} />
            </button>
          ))}
        </div>
        {rating > 0 && <span className="text-xs text-muted-foreground">{rating}/5</span>}
      </div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Share your thoughts (optional)…"
        rows={3}
        className="w-full rounded-xl border border-border bg-background/50 px-4 py-3 text-sm outline-none focus:border-primary"
      />
      <div className="mt-3">
        <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Quote className="h-3 w-3 text-accent" /> Favourite quote (optional)
        </label>
        <textarea
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
          placeholder="A line that stayed with you…"
          rows={2}
          className="w-full rounded-xl border border-border bg-background/50 px-4 py-3 text-sm italic outline-none focus:border-primary"
        />
      </div>
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => {
            if (rating === 0) return toast.error("Pick a star rating first");
            upsert.mutate({ bookId, copyIds, rating, body: body.trim(), quote: quote.trim() }, { onSuccess: () => setEditing(false) });
          }}
          disabled={upsert.isPending}
          className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {existing ? "Update review" : "Post review"}
        </button>
        {existing && (
          <button onClick={() => { setEditing(false); setRating(existing.rating); setBody(existing.body); setQuote(existing.favorite_quote ?? ""); }} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
