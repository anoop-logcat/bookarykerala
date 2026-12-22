import { formatDMY } from "@/lib/utils";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  Home, Search, BookMarked, PenLine, Heart, UserRound,
  Library, NotebookPen, LogOut, Bell, X, Truck, Languages as LangIcon,
  Building2, Lightbulb,


} from "lucide-react";
import { useState, useRef, useEffect, useMemo, type ReactNode } from "react";
import { useSession } from "@/lib/auth";
import { useAvatarUrl, useProfile, useDueSoonRentals, useNotifications, useMarkNotificationsRead, useDismissNotification, useRentals } from "@/lib/userdata";
import { useIsStaff } from "@/lib/admin";
import { Shield } from "lucide-react";
import { useHideBrowse, useHideShelves, useHidePref } from "@/lib/ui-prefs";
import { BookLoader } from "@/components/BookLoader";
import { AdBanner } from "@/components/AdBanner";

import { supabase } from "@/integrations/supabase/client";
import { autoEnableNotifications, removePushSubscription, showLocalNotification, playAlertSound } from "@/lib/push-notify";
import { isStaffAlert, openStaffAlertTab } from "@/lib/staff-alerts";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LibrarySwitcher } from "@/components/LibrarySwitcher";
import { useLibrary } from "@/lib/library";
import { CoverThumb } from "@/components/BookCover";
import { bookParam } from "@/lib/book-url";
import { fetchBooks, type Book } from "@/lib/books";

const navMain = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/search", label: "Search", icon: Search },
  { to: "/genres", label: "Genres", icon: Library },
  { to: "/writers", label: "Writers", icon: PenLine },
  { to: "/languages", label: "Languages", icon: LangIcon },
];

const navMine = [
  { to: "/diary", label: "Diary", icon: NotebookPen },
  { to: "/profile", label: "Profile", icon: UserRound },
];

// Mobile bottom-nav: 5 essentials, fixed at the bottom of the viewport.
const mobileNav = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/search", label: "Search", icon: Search },
  { to: "/diary", label: "Diary", icon: NotebookPen },
  { to: "/genres", label: "Genres", icon: Library },
  { to: "/profile", label: "Profile", icon: UserRound },
];

const TIPS: { title: string; body: string }[] = [
  { title: "Sort what you see", body: "Every list has a Sort menu and an Asc/Desc toggle." },
  { title: "Rate without typing", body: "Pick a star count on any book — even a silent rating helps other readers." },
  { title: "Thumbnails carry the title", body: "Every cover is illustrated with its Malayalam and English title." },
  { title: "Loved syncs everywhere", body: "Tap the heart anywhere — it shows up on your Loved tab instantly." },
];


export function AppLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const routerPending = useRouterState({ select: (s) => s.status === "pending" });
  // Debounce so quick client-side transitions don't flash the "Opening the next shelf…" toast,
  // and auto-hide after a max window so a stuck route loader never pins it on screen.
  const [isNavigating, setIsNavigating] = useState(false);
  useEffect(() => {
    if (!routerPending) { setIsNavigating(false); return; }
    const showT = setTimeout(() => setIsNavigating(true), 350);
    const hideT = setTimeout(() => setIsNavigating(false), 4000);
    return () => { clearTimeout(showT); clearTimeout(hideT); };
  }, [routerPending]);

  const { user } = useSession();
  const { data: profile } = useProfile();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const dueSoon = useDueSoonRentals();
  const { data: rentals = [] } = useRentals();
  const { data: notifs = [] } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const dismissNotif = useDismissNotification();
  const isStaff = useIsStaff();
  const { selected, selectedId, libraries } = useLibrary();
  const [bellOpen, setBellOpen] = useState(false);
  const [bellTab, setBellTab] = useState<"library" | "mine">("library");
  const { data: avatarSrc } = useAvatarUrl(
    (profile as any)?.avatar_url || (user?.user_metadata as any)?.avatar_url || (user?.user_metadata as any)?.picture || null,
  );
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => { setAvatarFailed(false); }, [avatarSrc]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hideBrowse, setHideBrowse] = useHideBrowse();
  const [hideShelves, setHideShelves] = useHideShelves();
  const [hideGenres, setHideGenres] = useHidePref("hideGenres");
  const [hideWriters, setHideWriters] = useHidePref("hideWriters");
  const [hideLanguages, setHideLanguages] = useHidePref("hideLanguages");
  
  const [searchValue, setSearchValue] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const { data: allBooks = [] } = useQuery({
    queryKey: ["books", selectedId],
    queryFn: fetchBooks,
    staleTime: 60 * 60_000,
    enabled: searchValue.trim().length >= 2,
  });

  const suggestions = useMemo<Book[]>(() => {
    const n = searchValue.trim().toLowerCase();
    if (n.length < 2) return [];
    const ranked: { b: Book; s: number }[] = [];
    for (const b of allBooks as Book[]) {
      const title = `${b.title ?? ""} ${b.title_ml ?? ""}`.toLowerCase();
      const author = `${b.author ?? ""} ${b.author_ml ?? ""} ${b.original_author ?? ""}`.toLowerCase();
      const copyRacks = Array.isArray((b as any).copy_racks) ? (b as any).copy_racks as Array<{ id?: string; shelf_code?: string | null; availability?: string | null }> : [];
      const shelfCodes = Array.from(new Set([
        b.shelf_code,
        ...(Array.isArray((b as any).copy_shelf_codes) ? (b as any).copy_shelf_codes : []),
        ...copyRacks.map((r) => r.shelf_code),
      ].filter(Boolean).map((s) => String(s))));
      const other = `${b.genre ?? ""} ${b.genre_ml ?? ""} ${b.publisher ?? ""}`.toLowerCase();
      let s = -1;
      let matchedShelf: string | null = null;
      let matchedCopyId: string | null = null;
      const racks = copyRacks.length ? copyRacks : shelfCodes.map((code) => ({ id: b.id, shelf_code: code, availability: b.availability }));
      const availableFirst = [...racks].sort((a, c) => Number((c.availability ?? "available") === "available") - Number((a.availability ?? "available") === "available"));
      for (const r of availableFirst) {
        const code = String(r.shelf_code ?? "").toLowerCase();
        if (code === n) { s = -3; matchedShelf = r.shelf_code ?? null; matchedCopyId = r.id ?? b.id; break; }
      }
      if (s < 0) {
        for (const r of availableFirst) {
          const code = String(r.shelf_code ?? "").toLowerCase();
          if (code.startsWith(n)) { s = -2; matchedShelf = r.shelf_code ?? null; matchedCopyId = r.id ?? b.id; break; }
        }
      }
      if (s < 0) {
        if (title.startsWith(n)) s = 0;
        else if (author.startsWith(n)) s = 1;
        else if (other.startsWith(n)) s = 2;
        else if (title.includes(` ${n}`)) s = 10;
        else if (author.includes(` ${n}`)) s = 11;
        else if (other.includes(` ${n}`)) s = 12;
        else if (title.includes(n)) s = 20;
        else if (author.includes(n)) s = 21;
        else if (shelfCodes.some((code) => code.toLowerCase().includes(n))) {
          s = 22;
          const r = availableFirst.find((copy) => String(copy.shelf_code ?? "").toLowerCase().includes(n));
          matchedShelf = r?.shelf_code ?? null;
          matchedCopyId = r?.id ?? b.id;
        } else if (other.includes(n)) s = 23;
      }
      if (s >= 0 || s === -3 || s === -2) ranked.push({ b: { ...b, matched_shelf_code: matchedShelf, matched_copy_id: matchedCopyId } as Book, s });
    }
    ranked.sort((x, y) => x.s - y.s || (x.b.title || "").localeCompare(y.b.title || ""));
    return ranked.slice(0, 8).map((r) => r.b);
  }, [allBooks, searchValue]);

  const bellRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const tip = TIPS[Math.floor(Date.now() / (1000 * 60 * 60 * 6)) % TIPS.length];

  // Due-soon reminders are computed, not stored; remember which ones were seen
  // so the badge clears when the bell is opened.
  const [seenDerived, setSeenDerived] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try { setSeenDerived(new Set(JSON.parse(localStorage.getItem("bookary-seen-due") ?? "[]"))); } catch { /* ignore */ }
  }, []);
  const markDerivedSeen = (itemId: string) => {
    const r = (dueSoon as any[]).find((x) => `due-${x.id}` === itemId);
    if (!r) return;
    const valid = new Set((dueSoon as any[]).map((x) => `due-${x.id}-${x.overdue ? "o" : x.daysLeft}`));
    const next = new Set([...seenDerived].filter((k) => valid.has(k)));
    next.add(`due-${r.id}-${r.overdue ? "o" : r.daysLeft}`);
    setSeenDerived(next);
    try { localStorage.setItem("bookary-seen-due", JSON.stringify([...next])); } catch { /* ignore */ }
  };

  // Merge persisted notifications + derived due-soon reminders + tracking updates into one inbox.
  const inbox = useMemo(() => {
    const items: { id: string; kind: string; title: string; body?: string; ts: number; unread: boolean; bookId?: string; linkUrl?: string }[] = [];
    for (const n of notifs as any[]) {
      items.push({
        id: `n-${n.id}`,
        kind: n.kind,
        title: n.title,
        body: n.body ?? undefined,
        ts: new Date(n.created_at).getTime(),
        unread: !n.read_at,
        bookId: n.book_id ?? undefined,
        linkUrl: n.link_url ?? undefined,
      });
    }
    for (const r of dueSoon as any[]) {
      items.push({
        id: `due-${r.id}`,
        kind: r.overdue ? "overdue" : "due_soon",
        title: r.overdue ? `${r.books?.title ?? "Book"} is overdue` : `${r.books?.title ?? "Book"} due in ${r.daysLeft}d`,
        body: `by ${r.books?.author ?? ""} · return by ${formatDMY(r.due_at)}`,
        ts: new Date(r.due_at).getTime(),
        unread: !seenDerived.has(`due-${r.id}-${r.overdue ? "o" : r.daysLeft}`),
        bookId: r.book_id,
      });
    }
    // Tracking updates for shipments that aren't yet delivered
    for (const r of rentals as any[]) {
      if (r.returned_at) continue;
      const status = r.tracking_status ?? "confirmed";
      if (status === "delivered" || status === "returned") continue;
      items.push({
        id: `track-${r.id}`,
        kind: "tracking",
        title: `Tracking · ${r.books?.title ?? "Your rental"}`,
        body: `Status: ${status.replace(/_/g, " ")}`,
        ts: new Date(r.rented_at).getTime(),
        unread: false,
        bookId: r.book_id,
      });
    }
    return items.sort((a, b) => b.ts - a.ts);
  }, [notifs, dueSoon, rentals, seenDerived]);

  const isLibraryItem = (i: { kind: string; linkUrl?: string }) =>
    isStaffAlert(i.kind, i.linkUrl);
  const libraryInbox = useMemo(() => (isStaff ? inbox.filter(isLibraryItem) : []), [inbox, isStaff]);
  const myInbox = useMemo(() => (isStaff ? inbox.filter((i) => !isLibraryItem(i)) : inbox), [inbox, isStaff]);
  const shownInbox = isStaff && bellTab === "library" ? libraryInbox : myInbox;
  const unreadCount = inbox.filter((i) => i.unread).length;
  const libraryUnread = libraryInbox.filter((i) => i.unread).length;

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Keep this device registered for background push (re-links after sign-in).
  useEffect(() => {
    if (!user) return;
    let stop: () => void = () => undefined;
    const t = window.setTimeout(() => { stop = autoEnableNotifications(); }, 3000);
    return () => { window.clearTimeout(t); stop(); };
  }, [user?.id]);

  // Realtime: live-refresh notifications/rentals for the signed-in user.
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`user-${user.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, (payload) => {
        qc.invalidateQueries({ queryKey: ["notifications"] });
        const row = (payload?.new ?? {}) as { id?: string; kind?: string; title?: string; body?: string; link_url?: string };
        if (!row?.title) return;
        const urgent = isStaffAlert(row.kind, row.link_url);
        void showLocalNotification(row.title, row.body ?? undefined, row.link_url ?? undefined, { tag: row.id ? `bookary-${row.id}` : "bookary-inbox", urgent });
        if (urgent) {
          // Alarm for library staff: a chime plus an on-screen alert, even when
          // this browser cannot show device notifications.
          playAlertSound();
          toast(row.title, {
            ...(row.body ? { description: row.body } : {}),
            duration: 20000,
            action: { label: "Open", onClick: () => { openStaffAlertTab(row.kind); navigate({ to: "/admin" }); } },
          });
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rentals", filter: `user_id=eq.${user.id}` }, () => {
        qc.invalidateQueries({ queryKey: ["rentals"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "waitlist", filter: `user_id=eq.${user.id}` }, () => {
        qc.invalidateQueries({ queryKey: ["waitlist"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, qc, navigate]);

  const openBell = () => {
    setBellOpen((o) => {
      // Opening the bell keeps the count; each alert clears only when opened.
      return !o;
    });
  };

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    // Unlink this phone so the next person signing in here gets their own alerts.
    await removePushSubscription();
    await supabase.auth.signOut();
    setMenuOpen(false);
    navigate({ to: "/" });
  };

  const goSearch = (q: string) => {
    navigate({ to: "/search", search: { q: q.trim() || undefined } });
  };

  return (
    <div className="min-h-screen text-foreground safe-x pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/70 backdrop-blur-xl safe-top">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-2 px-3 sm:h-16 md:h-20 md:gap-4 md:px-6">

          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <Link to="/home" className="flex min-w-0 shrink-0 cursor-pointer items-center gap-2" aria-label="Bookary Home">
              <img
                src="/bookary-wordmark.png"
                alt="Bookary"
                width={420}
                height={160}
                className="h-9 w-auto shrink-0 object-contain object-left sm:h-10 md:h-12"
              />
            </Link>
            <div className="hidden min-w-0 max-w-[220px] sm:block">
              <LibrarySwitcher compact />
            </div>
          </div>

          {pathname !== "/search" && (
            <div ref={searchRef} className="relative hidden flex-1 max-w-2xl md:block">
              <form onSubmit={(e) => { e.preventDefault(); setSearchOpen(false); goSearch(searchValue); }}>
                <div className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface/50 px-4 py-2.5 text-sm focus-within:border-primary/60">
                  <Search className="h-4 w-4 text-muted-foreground" />
                  <input
                    value={searchValue}
                    onChange={(e) => { setSearchValue(e.target.value); setSearchOpen(true); }}
                    onFocus={() => setSearchOpen(true)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setSearchOpen(false); goSearch(searchValue); } if (e.key === "Escape") setSearchOpen(false); }}
                    placeholder="Search titles, authors, genres, shelf codes…"
                    className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
                  />
                  {searchValue && (
                    <button type="button" aria-label="Clear search" onClick={() => { setSearchValue(""); setSearchOpen(false); }} className="cursor-pointer text-muted-foreground hover:text-foreground">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </form>
              {searchOpen && searchValue.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl">
                  {suggestions.length === 0 ? (
                    <div className="px-4 py-3 text-sm text-muted-foreground">No matches. Press Enter to search anyway.</div>
                  ) : (
                    <ul className="max-h-96 overflow-y-auto">
                      {suggestions.map((b) => (
                        <li key={b.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setSearchOpen(false);
                              setSearchValue("");
                              navigate({ to: "/books/$id", params: { id: bookParam({ id: (b as any).matched_copy_id ?? b.id, title: b.title, library_id: b.library_id ?? null }, libraries) } });
                            }}
                            className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-surface-elevated"
                          >
                            <CoverThumb book={b} className="h-11 w-8">
                              <div className="grid h-11 w-8 shrink-0 place-items-center rounded bg-gradient-to-br from-primary/30 to-accent/20 text-[10px] font-bold text-primary">
                                {(b as any).matched_shelf_code ?? b.shelf_code ?? "—"}
                              </div>
                            </CoverThumb>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium">{b.title}</div>
                              <div className="truncate text-xs text-muted-foreground">{b.author}{b.genre ? ` · ${b.genre}` : ""}{b.cover_url && ((b as any).matched_shelf_code ?? b.shelf_code) ? ` · #${(b as any).matched_shelf_code ?? b.shelf_code}` : ""}</div>
                            </div>
                          </button>
                        </li>
                      ))}
                      <li className="border-t border-border/40">
                        <button
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); setSearchOpen(false); goSearch(searchValue); }}
                          className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-sm font-medium text-primary hover:bg-surface-elevated"
                        >
                          <span>See all results for "{searchValue.trim()}"</span>
                          <Search className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 md:gap-3">
            {user && profile ? (
              <>
                {/* Notification bell — unified inbox */}
                <div ref={bellRef} className="relative">
                  <button
                    type="button"
                    onClick={openBell}
                    className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-surface/60 hover:bg-surface-elevated"
                    aria-label="Notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                  </button>
                  {bellOpen && (
                    <div className="fixed inset-x-2 top-16 z-50 max-w-sm rounded-2xl border border-border bg-popover p-2 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
                      <div className="flex items-center justify-between px-3 py-2">
                        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notifications</div>
                        <button onClick={() => setBellOpen(false)} aria-label="Close notifications" className="sm:hidden cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
                      </div>
                      {isStaff && (
                        <div role="tablist" aria-label="Notification type" className="mx-1 mb-2 grid grid-cols-2 gap-1 rounded-xl bg-surface/60 p-1">
                          {([["library", "Library rentals", libraryInbox], ["mine", "My updates", myInbox]] as const).map(([id, label, list]) => {
                            const unread = list.filter((i) => i.unread).length;
                            return (
                              <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={bellTab === id}
                                onClick={() => setBellTab(id)}
                                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium ${bellTab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                              >
                                {label}
                                {unread > 0 && <span className="rounded-full bg-background/30 px-1.5 text-[10px] font-bold">{unread}</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {shownInbox.length === 0 ? (
                        <p className="px-3 py-6 text-sm text-muted-foreground">{isStaff && bellTab === "library" ? "No new rental requests, returns or suggestions for your library." : "No new notifications. We'll ping you about rentals, tracking, returns, and waitlist openings."}</p>
                      ) : (
                        <ul className="max-h-[65vh] space-y-1 overflow-y-auto sm:max-h-96">
                          {shownInbox.map((item) => {
                            const tone =
                              item.kind === "waitlist_assigned" ? "bg-emerald-500/20 text-emerald-300" :
                              item.kind === "overdue" ? "bg-rose-500/20 text-rose-300" :
                              item.kind === "due_soon" ? "bg-amber-500/20 text-amber-300" :
                              item.kind === "rental_created" || item.kind === "rental_request" ? "bg-accent/20 text-accent" :
                              item.kind === "rental_cancelled" ? "bg-rose-500/20 text-rose-300" :
                              item.kind === "suggestion_new" ? "bg-amber-500/20 text-amber-300" :
                              item.kind === "tracking" || item.kind === "return_requested" || item.kind === "rental_returned" ? "bg-primary/15 text-primary" :
                              "bg-surface text-foreground/80";
                            const label =
                              item.kind === "rental_created" ? "New rental" :
                              item.kind === "rental_request" ? "Request" :
                              item.kind === "suggestion_new" ? "Suggestion" :
                              item.kind === "rental_cancelled" ? "Cancelled" :
                              item.kind === "rental_returned" ? "Returned" :
                              item.kind === "waitlist_assigned" ? "Available" :
                              item.kind === "overdue" ? "Overdue" :
                              item.kind === "due_soon" ? "Due soon" :
                              item.kind === "return_requested" ? "Return" :
                              item.kind === "tracking" ? "Tracking" :
                              "New";
                            const Inner = (
                              <div className="flex items-start justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-elevated">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${tone}`}>{label}</span>
                                    {item.unread && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                                  </div>
                                  <div className="mt-1 truncate text-sm font-medium">{item.title}</div>
                                  {item.body && <div className="truncate text-xs text-muted-foreground">{item.body}</div>}
                                </div>
                              </div>
                            );
                            const onOpen = () => {
                              setBellOpen(false);
                              if (item.linkUrl === "/admin") openStaffAlertTab(item.kind);
                              if (item.id.startsWith("n-")) { if (item.unread) dismissNotif.mutate(item.id); }
                              else if (item.id.startsWith("due-")) markDerivedSeen(item.id);
                            };
                            return (
                              <li key={item.id}>
                                {item.linkUrl === "/admin" ? (
                                  <Link to="/admin" onClick={onOpen} className="block cursor-pointer">{Inner}</Link>
                                ) : item.bookId ? (
                                  <Link to="/books/$id" params={{ id: item.bookId }} onClick={onOpen} className="block cursor-pointer">{Inner}</Link>
                                ) : (
                                  <Link to="/tracking" onClick={onOpen} className="block cursor-pointer">{Inner}</Link>
                                )}
                              </li>
                            );

                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {/* Staff: top-level Admin button (always visible, doesn't depend on dropdown) */}
                {isStaff && (
                  <Link
                    to="/admin"
                    className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-accent px-2.5 text-xs font-semibold text-primary-foreground shadow-lg shadow-primary/30 hover:opacity-90 sm:px-3"
                    title="Library admin"
                    aria-label="Library admin"
                  >
                    <Shield className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> <span className="hidden sm:inline">Library admin</span>
                    {libraryUnread > 0 && (
                      <span aria-label={`${libraryUnread} new library rental notifications`} className="grid h-4 min-w-[16px] place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                        {libraryUnread > 99 ? "99+" : libraryUnread}
                      </span>
                    )}
                  </Link>
                )}

                {/* Profile circle with dropdown menu (includes logout) */}
                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((o) => !o)}
                    className="flex cursor-pointer items-center gap-2 rounded-full bg-surface px-2 py-1 hover:bg-surface-elevated md:px-3 md:py-1.5"
                    aria-label="Profile menu"
                  >
                    {avatarSrc && !avatarFailed ? (
                      <img
                        src={avatarSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="h-7 w-7 rounded-full object-cover"
                      />
                    ) : (
                      <div className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-primary to-accent text-xs font-bold">
                        {profile.display_name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <span className="hidden text-sm font-medium md:inline">{profile.display_name}</span>
                  </button>
                  {menuOpen && (
                    <div className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl">
                      <div className="border-b border-border/60 px-3 py-3">
                        <div className="truncate text-sm font-semibold">{profile.display_name}</div>
                        {(profile as any).tag && (
                          <div className="mt-0.5 inline-block rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-accent">
                            {(profile as any).tag}
                          </div>
                        )}
                        <div className="mt-1 truncate text-xs text-muted-foreground">{user.email}</div>
                      </div>
                      <Link to="/profile" onClick={() => setMenuOpen(false)} className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm hover:bg-surface-elevated">
                        <UserRound className="h-4 w-4" /> Profile
                      </Link>
                      <Link to="/tracking" onClick={() => setMenuOpen(false)} className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm hover:bg-surface-elevated">
                        <Truck className="h-4 w-4" /> Tracking & waitlist
                      </Link>
                      <Link to="/diary" onClick={() => setMenuOpen(false)} className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm hover:bg-surface-elevated">
                        <Heart className="h-4 w-4" /> Reading Diary
                      </Link>
                      {selected?.slug && (
                        <Link to="/libraries/$slug" params={{ slug: selected.slug }} onClick={() => setMenuOpen(false)} className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm hover:bg-surface-elevated">
                          <Building2 className="h-4 w-4" /> Library profile
                        </Link>
                      )}
                      {isStaff && (
                        <Link
                          to="/admin"
                          onClick={() => setMenuOpen(false)}
                          className="flex cursor-pointer items-center gap-2 border-t border-border/60 bg-gradient-to-r from-primary/10 to-accent/10 px-3 py-2.5 text-sm font-semibold text-primary hover:from-primary/20 hover:to-accent/20"
                        >
                          <Shield className="h-4 w-4" /> Library admin
                          {libraryUnread > 0 && <span className="ml-auto rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">{libraryUnread > 99 ? "99+" : libraryUnread}</span>}
                        </Link>
                      )}
                      <button onClick={signOut} className="flex w-full cursor-pointer items-center gap-2 border-t border-border/60 px-3 py-2.5 text-sm text-rose-300 hover:bg-rose-500/10">
                        <LogOut className="h-4 w-4" /> Sign out
                      </button>
                    </div>
                  )}
                </div>

              </>
            ) : (
              <Link
                to="/auth"
                search={{ redirect: pathname !== "/auth" ? pathname : "/" }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 hover:opacity-90"
              >
                <UserRound className="h-4 w-4" /> Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="border-b border-border/60 bg-background/60 px-4 py-2 sm:hidden">
        <LibrarySwitcher compact />
      </div>

      <div className="mx-auto flex max-w-[1400px] gap-6 px-3 py-4 sm:px-4 md:px-6 md:py-6">
        <aside className="sticky top-20 hidden h-fit w-60 shrink-0 flex-col gap-6 self-start md:flex">
          <nav className="glass-card flex flex-col gap-1 rounded-2xl p-3">
            <div className="flex items-center justify-between px-3 pb-1 pt-2">
              <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Browse</span>
              <button
                type="button"
                onClick={() => setHideBrowse(!hideBrowse)}
                title={hideBrowse ? "Show Browse links" : "Hide Browse links"}
                className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
              >
                {hideBrowse ? "Show" : "Hide"}
              </button>
            </div>
            {!hideBrowse && navMain.map((n) => {
              const active = pathname === n.to;
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                    active ? "bg-primary/15 text-primary" : "text-foreground/80 hover:bg-surface-elevated hover:text-foreground"
                  }`}
                >
                  <n.icon className="h-4 w-4" />
                  {n.label}
                </Link>
              );
            })}
            {!hideBrowse && selected?.slug && (
              <Link
                to="/libraries/$slug"
                params={{ slug: selected.slug }}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  pathname.startsWith("/libraries/") ? "bg-primary/15 text-primary" : "text-foreground/80 hover:bg-surface-elevated hover:text-foreground"
                }`}
              >
                <Building2 className="h-4 w-4" />
                Library profile
              </Link>
            )}
            <div className="flex items-center justify-between px-3 pb-1 pt-3">
              <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Your shelf</span>
              <button
                type="button"
                onClick={() => setHideShelves(!hideShelves)}
                title={hideShelves ? "Show shelf links" : "Hide shelf links"}
                className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
              >
                {hideShelves ? "Show" : "Hide"}
              </button>
            </div>
            {!hideShelves && navMine.map((n) => {
              const active = pathname === n.to;
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                    active ? "bg-primary/15 text-primary" : "text-foreground/80 hover:bg-surface-elevated hover:text-foreground"
                  }`}
                >
                  <n.icon className="h-4 w-4" />
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="glass-card rounded-2xl p-4">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-accent">
              <Lightbulb className="h-3.5 w-3.5" />
              {tip.title}
            </div>
            <p className="mt-2 text-sm leading-snug text-foreground/80">{tip.body}</p>
          </div>
        </aside>

        <main className="min-w-0 max-w-full flex-1 overflow-x-clip">
          <AdBanner position="top" />
          {isNavigating && (
            <div className="pointer-events-none sticky top-16 z-20 -mx-1 mb-3 md:top-20">
              <div className="glass-card rounded-2xl px-3 py-2">
                <BookLoader label="Opening the next shelf…" className="!py-1" />
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="grid grid-cols-5">
          {mobileNav.map((n) => {
            const active = pathname === n.to;
            return (
              <li key={n.to}>
                <Link
                  to={n.to}
                  className={`flex cursor-pointer flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium ${
                    active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <n.icon className={`h-5 w-5 ${active ? "" : "opacity-80"}`} />
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <footer className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-center gap-x-4 px-4 pb-8 pt-4 text-[10px] text-muted-foreground md:px-6">
        <Link to="/about" className="hover:text-foreground hover:underline">About Us</Link>
        <span className="opacity-40">|</span>
        <Link to="/contact" className="hover:text-foreground hover:underline">Contact</Link>
        <span className="opacity-40">|</span>
        <Link to="/privacy" className="hover:text-foreground hover:underline">Privacy</Link>
        <span className="opacity-40">|</span>
        <Link to="/terms" className="hover:text-foreground hover:underline">Terms</Link>
      </footer>
    </div>
  );
}
