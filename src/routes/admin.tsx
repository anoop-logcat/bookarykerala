import { useStackedTableLabels } from "@/hooks/use-stacked-table-labels";
import { BookLoaderPanel, BookLoaderInline } from "@/components/BookLoader";
import { BookCover } from "@/components/BookCover";
import { SafeImage } from "@/components/SafeImage";
import { resolveImageUrl, storageImagePath } from "@/lib/image-url";
import { formatDMY } from "@/lib/utils";
import { createFileRoute, Link, useNavigate, useRouterState, redirect } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";
import { useSession } from "@/lib/auth";
import {
  useIsStaff, useIsAdmin, useMyRoles, useMyLibraryScope, useMyLibrarianScope, useMyLibraryScopeReady, useAllRentals, useUpdateRentalStatus, useMarkReturned,
  getAdminViewMode, setAdminViewMode,
  useAllWaitlist, useRemoveWaitlistEntry, useAllSuggestions, useDecideSuggestion,
  useUpdateBook, useDeleteBook, useCreateBook,
  useAdminLibraries, useCreateLibrary, useUpdateLibrary, useDeleteLibrary,
  useStaffRoles, useSetUserRole, useLibraryMembers,
  useGrantLibrarianForLibrary, useRevokeLibrarianForLibrary,
  useStaffUserSummary, useUserRentalHistory, useReadingInsights,
  useBulkImportBooks, useLibraryBookCounts, type BookImportRow, type ImportMode,
  useAdminUsers, useTransactionLog, useSetUserRestriction,
} from "@/lib/admin";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchBooks, displayRating } from "@/lib/books";
import { adminStock, openLoansByBook, type AdminStock, type AdminStockKind, type OpenLoan } from "@/lib/admin-stock";
import { useLibrary } from "@/lib/library";

// First word of a library's name — used to prefix labels like
// "Safdar Admin dashboard" / "Cherukad Profile".
function libFirstName(name?: string | null): string {
  if (!name) return "Library";
  const w = name.trim().split(/\s+/)[0]?.replace(/[,.;:]+$/, "");
  return w || "Library";
}

import { supabase } from "@/integrations/supabase/client";
import React, { useEffect, useMemo, useState, useRef, Suspense } from "react";
import Papa from "papaparse";
import * as XLSX from "@e965/xlsx";
import { toast } from "sonner";
import {
  Shield, Library as LibIcon, Package, Clock, Lightbulb,
  Search as SearchIcon, Trash2, Eye, EyeOff, CheckCircle2, Plus, Pencil, X, Save,
  Upload, Grid3x3, List as ListIcon, Rows3, Building2, Users, Mail, Star, Activity,
  FileText, FileDown, ArrowUpDown, ArrowUp, ArrowDown, Megaphone, Ban, ShieldCheck, Copy, Gauge,
  MessageCircle, Image as ImageIcon, MapPin, Phone,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { exportCsv, exportPdf } from "@/lib/pdf-export";
import { useStaffSetMembershipNumber } from "@/lib/memberships";
import { PopularBooksTab } from "@/components/admin/PopularBooksTab";
import { SeedCatalogueButton } from "@/components/admin/SeedCatalogueButton";
import { OverviewTab } from "@/components/admin/OverviewTab";
import { StaffAlertsBanner } from "@/components/admin/StaffAlertsBanner";
import { MigrationExportTool } from "@/components/admin/MigrationExportTool";
import { IsbnLookup } from "@/components/admin/IsbnLookup";
import { isbn13 } from "@/lib/isbn";

import { useSnapshot, readSnapshot, writeSnapshot } from "@/lib/offline-snapshot";


async function fetchAllPaged<T>(
  make: (from: number, to: number) => any,
  pageSize = 1000,
): Promise<T[]> {
  // First page: fetch rows + exact total count in one round trip, then
  // fan out the remaining pages in parallel. For a 4-5k row table this
  // cuts 5 serial requests down to 1 + 1 parallel batch.
  const first = await make(0, pageSize - 1);
  if (first?.error) throw first.error;
  const firstRows = (first?.data ?? []) as T[];
  const total: number | null =
    typeof first?.count === "number" ? first.count : null;

  if (firstRows.length < pageSize && total === null) return firstRows;
  if (total !== null && firstRows.length >= total) return firstRows;

  const out: T[] = [...firstRows];
  if (total !== null) {
    const ranges: Array<[number, number]> = [];
    for (let from = pageSize; from < total && from <= 200000; from += pageSize) {
      ranges.push([from, Math.min(from + pageSize - 1, total - 1)]);
    }
    const results = await Promise.all(ranges.map(([f, t]) => make(f, t)));
    for (const r of results) {
      if (r?.error) throw r.error;
      out.push(...((r?.data ?? []) as T[]));
    }
    return out;
  }

  // Fallback: no count available — walk sequentially.
  let from = pageSize;
  while (true) {
    const r = await make(from, from + pageSize - 1);
    if (r?.error) throw r.error;
    const rows = (r?.data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
    if (from > 200000) break;
  }
  return out;
}

function useLibrarianHiddenTabs() {
  return useQuery({
    queryKey: ["app_settings", "librarian_hidden_tabs"],
    queryFn: async () => {
      const { data } = await (supabase.from("app_settings" as any) as any)
        .select("value").eq("key", "librarian_hidden_tabs").maybeSingle();
      const v = (data as any)?.value;
      return Array.isArray(v) ? (v as string[]) : [];
    },
    staleTime: 30_000,
  });
}

const LIBRARIAN_TOGGLABLE_TABS: { id: any; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "books", label: "Books" },
  { id: "rentals", label: "Rentals" },
  { id: "popular", label: "Popular" },
  { id: "waitlist", label: "Waitlist" },
  { id: "suggestions", label: "Suggestions" },
  { id: "enrich", label: "Enrich" },
  { id: "metadata", label: "Metadata" },
  { id: "reports", label: "Reports" },
  { id: "ads", label: "Ads" },
  { id: "profile", label: "Library profile" },
  { id: "users", label: "Members" },
];

function LibrarianTabVisibilityCard() {
  const qc = useQueryClient();
  const { data: hidden = [] } = useLibrarianHiddenTabs();
  const [saving, setSaving] = useState<string | null>(null);

  const toggle = async (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setSaving(id);
    const { error } = await (supabase.from("app_settings" as any) as any)
      .upsert({ key: "librarian_hidden_tabs", value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    setSaving(null);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["app_settings", "librarian_hidden_tabs"] });
    toast.success("Tab visibility updated");
  };

  return (
    <div className="glass-card mb-4 rounded-xl p-4">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Shield className="h-4 w-4 text-accent" /> Library Admin dashboard tabs
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Toggle which dashboard tabs are visible to Library Admins. Admins always see every tab.
      </p>
      <div className="flex flex-wrap gap-2">
        {LIBRARIAN_TOGGLABLE_TABS.map((t) => {
          const on = !hidden.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              disabled={saving === t.id}
              onClick={() => toggle(t.id)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition ${
                on
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                  : "border-border bg-surface text-muted-foreground"
              }`}
            >
              {on ? "✓ " : "✗ "}{t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}



type Tab = "overview" | "books" | "popular" | "rentals" | "waitlist" | "suggestions" | "reports" | "ads" | "enrich" | "metadata" | "libraries" | "profile" | "roles" | "users" | "activity" | "reviews" | "duplicates" | "datacosts" | "library-profile";

export const Route = createFileRoute("/admin")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { metaQueue?: string; metaSort?: string; metaQuality?: string; metaPublisher?: string; metaSearch?: string } => ({
    ...(typeof search["metaQueue"] === "string" ? { metaQueue: search["metaQueue"] } : {}),
    ...(typeof search["metaSort"] === "string" ? { metaSort: search["metaSort"] } : {}),
    ...(typeof search["metaQuality"] === "string" ? { metaQuality: search["metaQuality"] } : {}),
    ...(typeof search["metaPublisher"] === "string" ? { metaPublisher: search["metaPublisher"] } : {}),
    ...(typeof search["metaSearch"] === "string" ? { metaSearch: search["metaSearch"] } : {}),
  }),
  head: () => ({ meta: [
    { title: "Admin · Bookary" },
    { name: "description", content: "Bookary library administration and catalogue management." },
    { property: "og:title", content: "Admin · Bookary" },
    { property: "og:description", content: "Bookary library administration and catalogue management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: async ({ location, cause }) => {
    // Changing a filter or search inside Admin keeps the visitor on this page: the check already
    // passed on entry, and repeating it per keystroke could bounce staff to sign-in on a slow network.
    if (cause === "stay") return;
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      throw redirect({ to: "/auth", search: { redirect: location.pathname } });
    }
    
    // Check roles server-side or at least before rendering to avoid flashes
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);
    
    const isStaff = (roles || []).some(r => r.role === 'admin' || r.role === 'librarian');
    if (!isStaff) {
      throw redirect({ to: "/home" });
    }
  },

  component: AdminPage,
});

function AdminPage() {
  useStackedTableLabels();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user, loading } = useSession();
  const { data: roles = [], isLoading: rolesLoading } = useMyRoles();
  const isStaff = useIsStaff();
  const isAdminRole = useIsAdmin();
  const isLibrarianRole = roles.includes("librarian");
  const { data: hiddenTabs = [] } = useLibrarianHiddenTabs();
  const { selected: selectedLib, libraries: allLibs } = useLibrary();
  const scopeForPrefix = useMyLibraryScope();
  // Librarian header should reflect the library they actually admin, not the
  // reader-side library picker. Admins fall back to the selected library.
  const scopedLibName = useMemo(() => {
    if (isAdminRole) return selectedLib?.name ?? null;
    if (scopeForPrefix && scopeForPrefix.length >= 1) {
      const first = allLibs.find((l) => l.id === scopeForPrefix[0]);
      return first?.name ?? null;
    }
    return selectedLib?.name ?? null;
  }, [isAdminRole, scopeForPrefix, allLibs, selectedLib]);
  const libPrefix = libFirstName(scopedLibName);
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "overview";
    const saved = window.sessionStorage.getItem("admin:tab");
    return (saved as Tab) || "overview";
  });
  useEffect(() => {
    if (typeof window !== "undefined") window.sessionStorage.setItem("admin:tab", tab);
  }, [tab]);

  const [metadataVisited, setMetadataVisited] = useState(tab === "metadata");
  useEffect(() => { if (tab === "metadata") setMetadataVisited(true); }, [tab]);

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"admin" | "librarian">(() => getAdminViewMode());
  const isAdmin = isAdminRole && viewMode === "admin";

  // Pending-work counters, shown as coloured badges on the tab strip.
  const { data: badgeRentals = [] } = useAllRentals();
  const { data: badgeWaitlist = [] } = useAllWaitlist();
  const { data: badgeSuggestions = [] } = useAllSuggestions();
  const tabCounts = useMemo(() => {
    const rows = badgeRentals as any[];
    const newRequests = rows.filter((r) => !r.returned_at && r.tracking_status === "requested").length;
    const returnRequests = rows.filter((r) => !r.returned_at && r.return_requested_at).length;
    return {
      rentals: newRequests + returnRequests,
      waitlist: (badgeWaitlist as any[]).length,
      suggestions: (badgeSuggestions as any[]).filter((s) => {
        const isOnboarding = s.author === "Library Onboarding" || s.note?.includes("[NEW LIBRARY ONBOARDING SUGGESTION]");
        return (s.status ?? "pending") === "pending" && (isAdmin || !isOnboarding);
      }).length,
    } as Record<string, number>;
  }, [badgeRentals, badgeWaitlist, badgeSuggestions, isAdmin]);


  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("admin:viewMode");
      if (saved === "admin" && isAdminRole) setViewMode("admin");
      else setViewMode("librarian");
    }
  }, [isAdminRole]);

  useEffect(() => {
    setAdminViewMode(viewMode);
  }, [viewMode]);

  
  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth", search: { redirect: pathname } });
  }, [user, loading, navigate, pathname]);

  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id) setTab(id as Tab);
    };
    window.addEventListener("admin:setTab", handler as EventListener);
    return () => window.removeEventListener("admin:setTab", handler as EventListener);
  }, []);

  if (loading || rolesLoading) {
    return <AppLayout><BookLoaderPanel label="Checking credentials…" className="min-h-[16rem]" /></AppLayout>;
  }




  if (!isStaff && !rolesLoading) {
    return (
      <AppLayout>
        <div className="glass-card mx-auto max-w-md rounded-2xl p-8 text-center">
          <Shield className="mx-auto mb-3 h-10 w-10 text-rose-400" />
          <h1 className="text-xl font-bold">Access restricted</h1>
          <div className="mt-4 space-y-3">
            <p className="text-sm text-muted-foreground">
              You are signed in as <span className="font-medium text-foreground">{user?.email}</span>, 
              but you don't have librarian or admin permissions.
            </p>
            <p className="text-xs text-muted-foreground">
              Wait a few seconds if you recently received access, or contact the head admin.
            </p>
          </div>
          <div className="mt-6 flex flex-col gap-2">
            <button 
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-lg bg-surface px-4 py-2 text-sm font-medium hover:bg-surface/80 transition cursor-pointer"
            >
              Refresh access
            </button>
            <Link to="/home" className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition cursor-pointer">
              Back to library
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }


  const tabs: { id: Tab; label: string; icon: any; adminOnly?: boolean }[] = [
    
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "books", label: "Books", icon: LibIcon },
    { id: "rentals", label: "Rentals", icon: Package },
    { id: "popular", label: "Popular", icon: Star },
    { id: "waitlist", label: "Waitlist", icon: Clock },
    { id: "suggestions", label: "Suggestions", icon: Lightbulb },
    { id: "enrich", label: "Enrich", icon: ImageIcon },
    { id: "metadata", label: "Metadata", icon: FileText },
    { id: "reports", label: "Reports", icon: FileText },
    { id: "ads", label: "Ads", icon: Megaphone },
    
    { id: "profile", label: "Library Profile", icon: Building2 },
    { id: "libraries", label: "Libraries", icon: Building2, adminOnly: true },
    { id: "users", label: "Members", icon: Users },
    { id: "reviews", label: "Reviews", icon: Star },
    { id: "roles", label: "Roles", icon: Shield, adminOnly: true },
    { id: "activity", label: "Activity log", icon: Activity, adminOnly: true },
    { id: "duplicates", label: "Duplicates", icon: Copy, adminOnly: true },
    { id: "datacosts", label: "Costs", icon: Gauge, adminOnly: true },
    { id: "library-profile", label: "Library Details", icon: Building2 },
  ];

const DataCostsTab = React.lazy(() => import("@/components/admin/DataCostsTab").then(m => ({ default: m.DataCostsTab })));
const DuplicatesTab = React.lazy(() => import("@/components/admin/DuplicatesTab").then(m => ({ default: m.DuplicatesTab })));
const MetadataTab = React.lazy(() => import("@/components/admin/MetadataReview").then(m => ({ default: m.MetadataReview })));
const EnrichTab = React.lazy(() => import("@/components/admin/EnrichTab").then(m => ({ default: m.EnrichTab })));
const AdsTab = React.lazy(() => import("@/components/admin/AdsTab").then(m => ({ default: m.AdsTab })));
const LibraryAdminProfileTab = React.lazy(() => import("@/components/admin/LibraryAdminProfileTab").then(m => ({ default: m.LibraryAdminProfileTab })));


  return (
    <AppLayout>
      <div className="mb-6 grid w-full max-w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:flex sm:flex-wrap">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-accent shadow-lg shadow-primary/30">
          <Shield className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0">

          <h1 className="truncate text-lg font-bold sm:text-2xl">{isAdmin ? "Admin" : `${libPrefix} Admin`} dashboard</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Active view: <span className="font-semibold text-foreground">
              {isAdmin ? "Admin" : isLibrarianRole ? `${libPrefix} Librarian` : "Staff"}
            </span>
          </p>
        </div>

        <div className="col-span-2 flex w-full flex-wrap items-center gap-2 sm:col-span-1 sm:ml-auto sm:w-auto">
          {/* Role view switcher */}
          <div
            role="tablist"
            aria-label="Switch role view"
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface/60 p-1"
          >
            {isAdminRole && (
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "admin"}
                onClick={() => setViewMode("admin")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === "admin"
                    ? "bg-primary text-primary-foreground shadow"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="View as Admin (all libraries + admin tools)"
              >
                <Shield className="h-3.5 w-3.5" /> Admin
              </button>
            )}
            {(isLibrarianRole || isAdminRole) && (
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "librarian"}
                onClick={() => setViewMode("librarian")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === "librarian"
                    ? "bg-accent text-white shadow"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title={`View as ${libPrefix} Librarian`}
              >
                <Building2 className="h-3.5 w-3.5" /> Librarian
              </button>
            )}
            <Link
              to="/home"
              role="tab"
              aria-selected={false}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted-foreground transition hover:text-foreground"
              title="Switch to Reader home"
            >
              <Users className="h-3.5 w-3.5" /> Reader
            </Link>
          </div>

          <SeedCatalogueButton isAdmin={isAdmin} />
          {isAdmin && <MigrationExportTool />}
          <button
            type="button"
            onClick={() => setAddMemberOpen(true)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 sm:text-sm"
          >
            <Users className="h-4 w-4" /> Add member
          </button>
        </div>
      </div>
      {addMemberOpen && <AddMemberDialog onClose={() => setAddMemberOpen(false)} />}
      <StaffAlertsBanner />

      {/* Tabs wrap on every screen size — never scroll sideways. */}
      <div className="mb-5 w-full max-w-full">
        <div className="flex w-full flex-wrap gap-1.5 rounded-xl border border-border bg-surface/40 p-1.5">
          {tabs.filter((t) => (!t.adminOnly || isAdmin) && (isAdmin || !hiddenTabs.includes(t.id))).map((t) => {
            const active = tab === t.id;
            const count = tabCounts[t.id] ?? 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition sm:gap-2 sm:px-3 sm:text-sm ${
                  active ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
                }`}
              >
                <t.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.label}</span>
                {count > 0 && (
                  <span
                    className={`ml-0.5 grid h-4 min-w-[16px] shrink-0 place-items-center rounded-full px-1 text-[10px] font-bold ${
                      active ? "bg-white text-rose-600" : "bg-rose-500 text-white"
                    }`}
                    title={`${count} need${count === 1 ? "s" : ""} attention`}
                  >
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>



      {tab === "overview" && <OverviewTab isAdmin={isAdmin} />}
      {tab === "books" && <BooksTab />}
      {tab === "popular" && <PopularBooksTab />}
      {tab === "rentals" && <RentalsTab />}
      {tab === "waitlist" && <WaitlistTab />}
      {tab === "suggestions" && <SuggestionsTab isAdmin={isAdmin} />}
      {tab === "reports" && <ReportsTab />}
      {tab === "enrich" && (
        <Suspense fallback={<BookLoaderPanel label="Opening catalog enrichment…" />}>
          <EnrichTab />
        </Suspense>
      )}
      {metadataVisited && <div hidden={tab !== "metadata"}>
        <Suspense fallback={<BookLoaderPanel label="Opening metadata…" />}>
          <MetadataTab />
        </Suspense>
      </div>}
      {tab === "ads" && (
        <Suspense fallback={<BookLoaderPanel label="Loading ads…" />}>
          <AdsTab />
        </Suspense>
      )}
      {tab === "profile" && <LibraryProfileTab />}
      {tab === "library-profile" && (
        <Suspense fallback={<BookLoaderPanel label="Loading profile editor…" />}>
          <LibraryAdminProfileTab />
        </Suspense>
      )}
      {tab === "libraries" && isAdmin && <LibrariesTab />}
      {tab === "users" && (isAdmin ? <UsersTab /> : <LibrarianMembersTab />)}
      {tab === "roles" && isAdmin && <StaffRolesTab />}
      {tab === "activity" && isAdmin && <ActivityLogTab />}
      {tab === "reviews" && <ReviewsTab />}
      {tab === "duplicates" && isAdmin && (
        <Suspense fallback={<BookLoaderPanel label="Scanning for duplicates…" />}>
          <DuplicatesTab />
        </Suspense>
      )}
      {tab === "datacosts" && isAdmin && (
        <Suspense fallback={<BookLoaderPanel label="Measuring data…" />}>
          <DataCostsTab />
        </Suspense>
      )}
      

      
      <RealtimeStaffToasts enabled={isStaff} />
    </AppLayout>
  );
}


function Stat({ label, value, onClick }: { label: string; value: number | string | null | undefined; onClick?: () => void }) {
  const num = Number(value || 0);
  return (
    <div 
      onClick={onClick}
      className={`glass-card flex flex-col items-center rounded-2xl p-4 text-center ${onClick ? "cursor-pointer transition hover:bg-surface-elevated" : ""}`}
    >
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold">{num.toLocaleString()}</div>
    </div>
  );
}

// ===== BOOKS =====
type BooksView = "grid" | "table" | "cards";

type BookSortKey =
  | "shelf_code" | "title" | "title_ml" | "author" | "author_ml" | "original_author"
  | "genre" | "genre_ml" | "language" | "publisher" | "rating"
  | "pages" | "published_year" | "created_at";

// Every column the admin table/exports need EXCEPT `description`, which is by
// far the heaviest field (bilingual blurbs on ~4.6k rows). It is loaded on
// demand when a book is opened for editing or when a CSV export runs.
const ADMIN_BOOK_COLUMNS =
  "id, shelf_code, shelf_code_num, shelf_no, title, title_ml, author, author_ml, original_author, " +
  "genre, genre_ml, language, publisher, published_year, pages, rating, rent_price, availability, " +
  "is_popular, cover_url, cover_color, library_id, work_id, title_key, created_at, updated_at";

function BooksTab() {
  const scope = useMyLibraryScope();
  const scopeKey = scope === null ? "all" : (scope.join(",") || "none");
  const snapshotKey = `admin-books.${scopeKey}`;
  const snapshot = useSnapshot<any[]>(snapshotKey);
  const { data: books = [], isLoading } = useQuery({
    queryKey: ["admin-books", scopeKey],
    staleTime: 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    // Paint instantly from the on-disk snapshot while the refresh runs.
    placeholderData: snapshot ?? undefined,
    queryFn: async () => {
      const load = async () => {
        if (scope === null) {
          return await fetchAllPaged<any>((from, to) =>
            supabase.from("books").select(ADMIN_BOOK_COLUMNS, { count: "exact" }).range(from, to)
          );
        }
        if (!scope.length) return [];
        return await fetchAllPaged<any>((from, to) =>
          supabase.from("books").select(ADMIN_BOOK_COLUMNS, { count: "exact" }).in("library_id", scope).range(from, to)
        );
      };
      try {
        const rows = await load();
        void writeSnapshot(snapshotKey, rows);
        return rows;
      } catch (err) {
        const cached = await readSnapshot<any[]>(snapshotKey);
        if (cached) return cached;
        throw err;
      }
    },
  });
  const { data: libs = [] } = useAdminLibraries();
  const { data: allRentals = [] } = useAllRentals();
  const { selected } = useLibrary();

  const [q, setQ] = useState("");
  const isMobile = useIsMobile();
  const [view, setView] = useState<BooksView>(isMobile ? "cards" : "table");
  // Pagination
  const [page, setPage] = useState(0);
  const pageSize = 500;
  
  // Force cards on mobile if user picked table (unusable at narrow widths).
  const effectiveView: BooksView = isMobile && view === "table" ? "cards" : view;
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [libFilter, setLibFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<BookSortKey>("shelf_code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  // Real open loans decide "rented out"; the saved stock label alone cannot tell rented from out of stock.
  const loans = useMemo(() => openLoansByBook(allRentals as any[]), [allRentals]);
  const [stockFilter, setStockFilter] = useState<"all" | AdminStockKind>("all");

  const rackCompare = (a: string | null | undefined, b: string | null | undefined) => {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  };

  const libNameById = useMemo(() => {
    const m = new Map<string, string>();
    libs.forEach((l) => m.set(l.id, l.name));
    return m;
  }, [libs]);

  const scopedBooks = useMemo(() => {
    if (scope === null) return books as any[];
    const set = new Set(scope);
    return (books as any[]).filter((b) => b.library_id && set.has(b.library_id));
  }, [books, scope]);

  const filtered = useMemo(() => {
    let pool = scopedBooks;
    if (libFilter === "__unassigned") pool = pool.filter((b) => !b.library_id);
    else if (libFilter !== "all") pool = pool.filter((b) => b.library_id === libFilter);
    if (stockFilter !== "all") pool = pool.filter((b) => adminStock(b, loans.get(b.id)).kind === stockFilter);

    // Prefix-first search: any-field STARTS-WITH beats any-field CONTAINS.
    // "aadu" surfaces "Aadujeevitham" and author "Aadu" before "Kaadu".
    // Shelf exact/prefix keeps top priority so "311" ranks rack 311 above 1311.
    const needle = q.trim().toLowerCase();
    if (needle) {
      const searchRanked: { b: any; s: number }[] = [];
      for (const b of pool) {
        const title = (b.title || "").toLowerCase();
        const titleMl = (b.title_ml || "").toLowerCase();
        const author = (b.author || "").toLowerCase();
        const authorMl = (b.author_ml || "").toLowerCase();
        const shelf = String(b.shelf_code || "").toLowerCase();
        
        let s = -1;
        if (shelf === needle) s = -3;
        else if (shelf.startsWith(needle)) s = -2;
        else if (title.startsWith(needle) || titleMl.startsWith(needle)) s = 0;
        else if (author.startsWith(needle) || authorMl.startsWith(needle)) s = 1;
        else if (title.includes(" " + needle) || titleMl.includes(" " + needle)) s = 10;
        else if (author.includes(" " + needle) || authorMl.includes(" " + needle)) s = 11;
        else if (title.includes(needle) || titleMl.includes(needle)) s = 20;
        else if (author.includes(needle) || authorMl.includes(needle)) s = 21;
        else if (shelf.includes(needle)) s = 22;

        if (s !== -1) searchRanked.push({ b, s });
      }
      return searchRanked
        .sort((x, y) => x.s - y.s || (x.b.title || "").localeCompare(y.b.title || ""))
        .map((r) => r.b);
    }


    const dir = sortDir === "asc" ? 1 : -1;
    const numericKeys: BookSortKey[] = ["rating", "pages", "published_year"];
    pool = [...pool].sort((a, b) => {
      if (sortKey === "shelf_code") return rackCompare(a.shelf_code, b.shelf_code) * dir;
      if (sortKey === "created_at") {
        return (new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime()) * dir;
      }
      if (numericKeys.includes(sortKey)) {
        const av = Number(a[sortKey] ?? 0);
        const bv = Number(b[sortKey] ?? 0);
        return (av - bv) * dir;
      }
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      return av.localeCompare(bv) * dir;
    });
    return pool;
  }, [scopedBooks, q, libFilter, stockFilter, loans, sortKey, sortDir]);

  const shown = useMemo(() => filtered.slice(page * pageSize, (page + 1) * pageSize), [filtered, page, pageSize]);
  const totalPages = Math.ceil(filtered.length / pageSize);

  // Reset page when filters or search changes
  useEffect(() => {
    setPage(0);
  }, [q, libFilter, stockFilter, sortKey, sortDir]);

  const stockCounts = useMemo(() => {
    const counts: Record<AdminStockKind, number> = { available: 0, reserved: 0, rented: 0, out: 0 };
    for (const b of scopedBooks) {
      if (libFilter === "__unassigned" ? b.library_id : libFilter !== "all" && b.library_id !== libFilter) continue;
      counts[adminStock(b, loans.get(b.id)).kind] += 1;
    }
    return counts;
  }, [scopedBooks, libFilter, loans]);

  const totalForScope = useMemo(() => {
    if (libFilter === "all") return scopedBooks.length;
    if (libFilter === "__unassigned") return scopedBooks.filter((b) => !b.library_id).length;
    return scopedBooks.filter((b) => b.library_id === libFilter).length;
  }, [scopedBooks, libFilter]);

  const exportColumns = [
    { header: "ID", get: (b: any) => b.id ?? "" },
    { header: "Stock #", get: (b: any) => b.shelf_code ?? "" },
    { header: "Title (EN)", get: (b: any) => b.title ?? "" },
    { header: "Title (ML)", get: (b: any) => b.title_ml ?? "" },
    { header: "Author (EN)", get: (b: any) => b.author ?? "" },
    { header: "Author (ML)", get: (b: any) => b.author_ml ?? "" },
    { header: "Original author", get: (b: any) => b.original_author ?? "" },
    { header: "Genre (EN)", get: (b: any) => b.genre ?? "" },
    { header: "Genre (ML)", get: (b: any) => b.genre_ml ?? "" },
    { header: "Language", get: (b: any) => b.language ?? "" },
    { header: "Publisher", get: (b: any) => b.publisher ?? "" },
    { header: "Year", get: (b: any) => b.published_year ?? "" },
    { header: "Pages", get: (b: any) => b.pages ?? "" },
    { header: "Rating", get: (b: any) => Number(displayRating(b).toFixed(2)) },
    { header: "Rent price", get: (b: any) => b.rent_price ?? "" },
    { header: "Availability", get: (b: any) => b.availability ?? "" },
    { header: "Popular", get: (b: any) => (b.is_popular ? "yes" : "no") },
    { header: "Cover URL", get: (b: any) => b.cover_url ?? "" },
    { header: "Cover color", get: (b: any) => b.cover_color ?? "" },
    { header: "Description", get: (b: any) => b.description ?? "" },
    { header: "Library", get: (b: any) => (b.library_id ? libNameById.get(b.library_id) ?? "" : "") },
    { header: "Library ID", get: (b: any) => b.library_id ?? "" },
    { header: "Work ID", get: (b: any) => b.work_id ?? "" },
    { header: "Created at", get: (b: any) => formatDMY(b.created_at) },
    { header: "Updated at", get: (b: any) => formatDMY(b.updated_at) },
  ];

  /** Descriptions are excluded from the list query — fetch them just for exports. */
  const withDescriptions = async (rows: any[]) => {
    const ids = rows.map((r) => r.id).filter(Boolean);
    const map = new Map<string, string | null>();
    const chunk = 500;
    for (let i = 0; i < ids.length; i += chunk) {
      const { data } = await supabase.from("books").select("id, description").in("id", ids.slice(i, i + chunk));
      for (const row of data ?? []) map.set((row as any).id, (row as any).description);
    }
    return rows.map((r) => ({ ...r, description: map.get(r.id) ?? r.description ?? "" }));
  };



  return (
    <div>
      {/* Prominent full-width catalog search */}
      <div className="mb-3 flex items-center gap-3 rounded-2xl border-2 border-primary/30 bg-surface/60 px-5 py-4 shadow-lg shadow-primary/5 focus-within:border-primary/60">
        <SearchIcon className="h-5 w-5 text-primary" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search title, author, stock number, publisher…"
          className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        {q && <button onClick={() => setQ("")} className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Clear</button>}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={libFilter}
          onChange={(e) => setLibFilter(e.target.value)}
          className="cursor-pointer rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs font-medium max-w-[220px] truncate"
          title="Filter by library"
        >
          <option value="all">All libraries</option>
          {libs.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
          {scope === null && <option value="__unassigned">Unassigned</option>}
        </select>
        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value as "all" | AdminStockKind)}
          className="cursor-pointer rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs font-medium"
          title="Filter by stock status"
          aria-label="Filter by stock status"
        >
          <option value="all">All stock</option>
          <option value="available">Available ({stockCounts.available.toLocaleString()})</option>
          <option value="rented">Rented out ({stockCounts.rented.toLocaleString()})</option>
          <option value="reserved">Reserved ({stockCounts.reserved.toLocaleString()})</option>
          <option value="out">Out of stock ({stockCounts.out.toLocaleString()})</option>
        </select>
        <select
          value={`${sortKey}:${sortDir}`}
          onChange={(e) => {
            const [k, d] = e.target.value.split(":") as [BookSortKey, "asc" | "desc"];
            setSortKey(k); setSortDir(d);
          }}
          className="cursor-pointer rounded-xl border border-border bg-surface/50 px-3 py-2.5 text-sm"
          title="Sort"
        >
          <option value="shelf_code:asc">Stock # ↑</option>
          <option value="shelf_code:desc">Stock # ↓</option>
          <option value="title:asc">Title A→Z</option>
          <option value="title:desc">Title Z→A</option>
          <option value="author:asc">Author A→Z</option>
          <option value="author:desc">Author Z→A</option>
          <option value="genre:asc">Genre A→Z</option>
          <option value="genre:desc">Genre Z→A</option>
          <option value="language:asc">Language A→Z</option>
          <option value="publisher:asc">Publisher A→Z</option>
          <option value="rating:desc">Rating ↓</option>
          <option value="published_year:desc">Year ↓</option>
          <option value="pages:desc">Pages ↓</option>
          <option value="created_at:desc">Newest</option>
          <option value="created_at:asc">Oldest</option>
        </select>
        <div className="flex gap-1 rounded-xl border border-border bg-surface/40 p-1">
          <button
            type="button"
            onClick={() => setView("table")}
            title={isMobile ? "Table view is hidden on small screens — showing Cards instead" : "Table view"}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${view === "table" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            <ListIcon className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Table</span>
          </button>
          <button
            type="button"
            onClick={() => setView("cards")}
            title="Compact card list (mobile friendly)"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${view === "cards" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Rows3 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setView("grid")}
            title="Grid view"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${view === "grid" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Grid3x3 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Grid</span>
          </button>
        </div>
        <button
          type="button"
          onClick={async () => exportCsv({ filename: `books-${Date.now()}.csv`, columns: exportColumns, rows: await withDescriptions(filtered) })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface/50 px-3 py-2.5 text-sm font-semibold hover:bg-surface-elevated"
          title="Export filtered books to CSV"
        >
          <FileDown className="h-4 w-4" /> CSV
        </button>
        <button
          type="button"
          onClick={async () => exportCsv({ filename: `books-all-${Date.now()}.csv`, columns: exportColumns, rows: await withDescriptions(scopedBooks) })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary/20"
          title={`Export ALL ${scopedBooks.length.toLocaleString()} books (ignores filters) with cover URLs`}
        >
          <FileDown className="h-4 w-4" /> Export all ({scopedBooks.length.toLocaleString()})
        </button>
        <button
          type="button"
          onClick={() => exportPdf({ filename: `books-${Date.now()}.pdf`, title: "Books", subtitle: `${filtered.length} rows${q ? ` · matching "${q}"` : ""}`, columns: exportColumns, rows: filtered })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface/50 px-3 py-2.5 text-sm font-semibold hover:bg-surface-elevated"
          title="Export filtered books to PDF"
        >
          <FileText className="h-4 w-4" /> PDF
        </button>
        <button
          type="button"
          onClick={() => setImporting(true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/50 px-3 py-2.5 text-sm font-semibold hover:bg-surface-elevated"
        >
          <Upload className="h-4 w-4" /> Import CSV/Excel
        </button>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-accent px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> Add book
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <BookLoaderPanel label="Loading books…" className="min-h-[12rem] col-span-full" />
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Showing {(page * pageSize + 1).toLocaleString()}-{Math.min((page + 1) * pageSize, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()} matched · {totalForScope.toLocaleString()} total{q && ` · search "${q}"`} · sort: {sortKey} {sortDir === "asc" ? "↑" : "↓"}.
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="rounded-lg bg-surface px-2 py-1 text-xs font-medium hover:bg-surface-elevated disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-xs font-medium">Page {page + 1} of {totalPages}</span>
                <button
                  onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="rounded-lg bg-surface px-2 py-1 text-xs font-medium hover:bg-surface-elevated disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          {effectiveView === "table" ? (
            <BooksTable books={shown} editing={editing} setEditing={setEditing} sortKey={sortKey} sortDir={sortDir} setSort={(k) => { if (k === sortKey) setSortDir((d) => d === "asc" ? "desc" : "asc"); else { setSortKey(k); setSortDir("asc"); } }} libNameById={libNameById} loans={loans} />
          ) : effectiveView === "cards" ? (
            <BooksCardsAdmin books={shown} setEditing={setEditing} loans={loans} libNameById={libNameById} />
          ) : (
            <BooksGridAdmin books={shown} setEditing={setEditing} loans={loans} />
          )}
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-4">
              <button
                onClick={() => {
                  setPage(p => Math.max(0, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                disabled={page === 0}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/50 px-4 py-2 text-sm font-semibold hover:bg-surface-elevated disabled:opacity-50"
              >
                Previous Page
              </button>
              <span className="text-sm font-medium">Page {page + 1} of {totalPages}</span>
              <button
                onClick={() => {
                  setPage(p => Math.min(totalPages - 1, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                disabled={page >= totalPages - 1}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/50 px-4 py-2 text-sm font-semibold hover:bg-surface-elevated disabled:opacity-50"
              >
                Next Page
              </button>
            </div>
          )}
        </>
      )}

      {adding && <AddBookModal onClose={() => setAdding(false)} defaultLibraryId={libFilter !== "all" && libFilter !== "__unassigned" ? libFilter : undefined} />}
      {importing && <ImportBooksModal onClose={() => setImporting(false)} defaultLibraryId={libFilter !== "all" && libFilter !== "__unassigned" ? libFilter : undefined} />}
      {editing && (
        <EditBookModal
          book={books.find((b: any) => b.id === editing)!}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SortableHeader({ label, k, sortKey, sortDir, setSort, className = "" }: { label: string; k: BookSortKey; sortKey: BookSortKey; sortDir: "asc" | "desc"; setSort: (k: BookSortKey) => void; className?: string }) {
  const Icon = sortKey !== k ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button onClick={() => setSort(k)} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
      {label} <Icon className="h-3 w-3" />
    </button>
  );
}

// Column definitions for the admin books table.
type ColKey =
  | "title" | "title_ml" | "author" | "author_ml"
  | "genre" | "genre_ml" | "language" | "published_year"
  | "pages" | "rating" | "publisher" | "library" | "stock";

type ColDef = {
  key: ColKey;
  label: string;
  sortKey?: BookSortKey;
  defaultWidth: number;
  render: (b: any, ctx: { libName?: string; isOut?: boolean; stock?: AdminStock }) => any;
};

const TITLE_CELL_CLASS = "max-w-[280px] truncate";
const BOOK_COLUMNS: (ColDef & { cellClass?: string })[] = [
  { key: "title", label: "Title", sortKey: "title", defaultWidth: 220, cellClass: TITLE_CELL_CLASS,
    render: (b) => <Link to="/books/$id" params={{ id: b.id }} title={b.title} className="cursor-pointer block truncate font-medium hover:text-primary">{b.title}</Link> },
  { key: "title_ml", label: "Title (ML)", sortKey: "title_ml", defaultWidth: 220, cellClass: TITLE_CELL_CLASS,
    render: (b) => <span title={b.title_ml ?? undefined} className="font-mal text-accent block truncate">{b.title_ml ?? "—"}</span> },
  { key: "author", label: "Author", sortKey: "author", defaultWidth: 140, cellClass: "max-w-[180px] truncate",
    render: (b) => <span title={b.author ?? undefined} className="block truncate text-foreground/80">{b.author}</span> },
  { key: "author_ml", label: "Author (ML)", sortKey: "author_ml", defaultWidth: 140, cellClass: "max-w-[180px] truncate",
    render: (b) => <span title={b.author_ml ?? undefined} className="font-mal text-foreground/70 block truncate">{b.author_ml ?? "—"}</span> },
  { key: "genre", label: "Genre", sortKey: "genre", defaultWidth: 130,
    render: (b) => <span className="text-muted-foreground">{b.genre}</span> },
  { key: "genre_ml", label: "Genre (ML)", sortKey: "genre_ml", defaultWidth: 130,
    render: (b) => <span className="font-mal text-muted-foreground">{b.genre_ml ?? "—"}</span> },
  { key: "language", label: "Lang", sortKey: "language", defaultWidth: 80,
    render: (b) => <span className="text-muted-foreground">{b.language ?? "—"}</span> },
  { key: "published_year", label: "Year", sortKey: "published_year", defaultWidth: 70,
    render: (b) => <span className="text-muted-foreground">{b.published_year ?? "—"}</span> },
  { key: "pages", label: "Pages", sortKey: "pages", defaultWidth: 70,
    render: (b) => <span className="text-muted-foreground">{b.pages ?? "—"}</span> },
  { key: "rating", label: "Rating", sortKey: "rating", defaultWidth: 80,
    render: (b) => (
      <span className="inline-flex items-center gap-1">
        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
        {displayRating(b).toFixed(1)}
      </span>
    ) },
  { key: "publisher", label: "Publisher", sortKey: "publisher", defaultWidth: 150,
    render: (b) => <span className="text-muted-foreground">{b.publisher ?? "—"}</span> },
  { key: "library", label: "Library", defaultWidth: 140,
    render: (_b, ctx) => <span className="text-[11px] text-muted-foreground/80">{ctx.libName ?? "—"}</span> },
  { key: "stock", label: "Stock", defaultWidth: 230,
    render: (b, ctx) => (
      <span className="flex items-center gap-1.5">
        {ctx.stock && <StockBadge stock={ctx.stock} />}
        <AvailabilitySelect book={b} isOut={!!ctx.isOut} />
      </span>
    ) },
];




function BooksTable({ books, editing, setEditing, sortKey, sortDir, setSort, libNameById, loans }: { books: any[]; editing: string | null; setEditing: (id: string | null) => void; sortKey: BookSortKey; sortDir: "asc" | "desc"; setSort: (k: BookSortKey) => void; libNameById: Map<string, string>; loans: Map<string, OpenLoan> }) {
  const stickyLeft = "sticky left-0 z-20 bg-surface";
  const stickyRight = "sticky right-0 z-20 bg-surface";
  const stickyRightBody = "sticky right-0 z-10 bg-background";
  const stickyLeftBody = "sticky left-0 z-10 bg-background";

  return (
    <div className="rounded-xl border border-border">
      <div className="overflow-x-auto">
        <table className="mobile-stack w-auto text-xs">
          <thead className="sticky top-0 z-30 bg-surface text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className={`whitespace-nowrap px-2 py-2.5 text-left ${stickyLeft} shadow-[1px_0_0_0_hsl(var(--border))]`}>
                <SortableHeader label="Stock #" k="shelf_code" sortKey={sortKey} sortDir={sortDir} setSort={setSort} />
              </th>
              {BOOK_COLUMNS.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-2 py-2.5 text-left ${c.cellClass ?? ""}`}>
                  {c.sortKey ? (
                    <SortableHeader label={c.label} k={c.sortKey} sortKey={sortKey} sortDir={sortDir} setSort={setSort} />
                  ) : (
                    <span>{c.label}</span>
                  )}
                </th>
              ))}
              <th className={`whitespace-nowrap px-2 py-2.5 text-right ${stickyRight} shadow-[-1px_0_0_0_hsl(var(--border))]`}>
                Actions
              </th>
            </tr>
          </thead>

          <tbody>
            {books.map((b) => {
              const stock = adminStock(b, loans.get(b.id), formatDMY);
        const isOut = stock.kind !== "available";
              const libName = b.library_id ? libNameById.get(b.library_id) : undefined;
              const isEditing = editing === b.id;
              if (isEditing) {
                return (
                  <tr key={b.id} className="border-t border-border/40 bg-primary/5">
                    <td colSpan={BOOK_COLUMNS.length + 2} className="px-3 py-2 text-xs text-muted-foreground">Opening editor…</td>
                  </tr>
                );
              }
              return (
                <tr key={b.id} className="group border-t border-border/40 hover:bg-surface/40" onDoubleClick={() => setEditing(b.id)}>
                  <td className={`px-2 py-2 text-xs font-bold text-primary ${stickyLeftBody} group-hover:bg-surface/40 shadow-[1px_0_0_0_hsl(var(--border))]`}>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <span title={stockTitle(stock)} className={`inline-block h-2 w-2 shrink-0 rounded-full ${STOCK_DOT[stock.kind]}`} />
                      <span className="truncate">{b.shelf_code ?? "—"}</span>
                    </span>
                  </td>
                  {BOOK_COLUMNS.map((c) => (
                    <td key={c.key} className={`px-2 py-2 align-middle ${c.cellClass ?? ""}`}>
                      <div className="truncate">{c.render(b, { libName, isOut: !!isOut, stock })}</div>
                    </td>
                  ))}
                  <td className={`px-2 py-2 text-right ${stickyRightBody} group-hover:bg-surface/40 shadow-[-1px_0_0_0_hsl(var(--border))]`}>
                    <button onClick={() => setEditing(b.id)} className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/20">
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}



function BooksGridAdmin({ books, setEditing, loans }: { books: any[]; setEditing: (id: string) => void; loans: Map<string, OpenLoan> }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {books.map((b) => {
        const stock = adminStock(b, loans.get(b.id), formatDMY);
        const isOut = stock.kind !== "available";
        return (
        <div key={b.id} className="glass-card flex flex-col gap-1.5 rounded-xl p-3">
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
              <span title={stockTitle(stock)} className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${STOCK_DOT[stock.kind]}`} />
              {b.shelf_code ?? "—"}
            </span>
            <button
              onClick={() => setEditing(b.id)}
              className="cursor-pointer rounded-md border border-border p-1 text-muted-foreground hover:text-foreground"
              title="Edit"
            >
              <Pencil className="h-3 w-3" />
            </button>
          </div>
          <Link to="/books/$id" params={{ id: b.id }} className="cursor-pointer">
            <div className="line-clamp-2 text-sm font-semibold hover:text-primary">{b.title}</div>
            {b.title_ml && <div className="line-clamp-1 font-mal text-xs text-accent">{b.title_ml}</div>}
          </Link>
          <div className="line-clamp-1 text-[11px] text-foreground/80">{b.author}</div>
          {b.author_ml && <div className="line-clamp-1 font-mal text-[11px] text-foreground/60">{b.author_ml}</div>}

          <div className="line-clamp-1 text-[10px] uppercase tracking-wider text-muted-foreground/80">
            {b.genre}{b.genre_ml ? <span className="font-mal normal-case"> · {b.genre_ml}</span> : null}
          </div>
          <StockBadge stock={stock} showDetail />
          <AvailabilitySelect book={b} isOut={isOut} compact />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
            {b.language && <span>{b.language}</span>}
            {b.published_year && <span>· {b.published_year}</span>}
            {b.pages && <span>· {b.pages}p</span>}
            <span className="inline-flex items-center gap-0.5">· <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />{displayRating(b).toFixed(1)}</span>
          </div>
          {b.publisher && <div className="line-clamp-1 text-[10px] text-muted-foreground/70">{b.publisher}</div>}
        </div>
        );
      })}
    </div>
  );
}

// Compact single-column card list — optimized for phones. One row per book
// with cover code + title + author, meta, an availability control, and edit.
function BooksCardsAdmin({ books, setEditing, loans, libNameById }: { books: any[]; setEditing: (id: string) => void; loans: Map<string, OpenLoan>; libNameById: Map<string, string> }) {
  return (
    <div className="space-y-2">
      {books.map((b) => {
        const stock = adminStock(b, loans.get(b.id), formatDMY);
        const isOut = stock.kind !== "available";
        const libName = b.library_id ? libNameById.get(b.library_id) : undefined;
        return (
          <div key={b.id} className="glass-card flex flex-col gap-2 rounded-xl p-3">
            <div className="flex items-start gap-2">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                <span title={stockTitle(stock)} className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${STOCK_DOT[stock.kind]}`} />
                {b.shelf_code ?? "—"}
              </span>
              <div className="min-w-0 flex-1">
                <Link to="/books/$id" params={{ id: b.id }} className="cursor-pointer">
                  <div className="line-clamp-1 text-sm font-semibold hover:text-primary">{b.title}</div>
                  {b.title_ml && <div className="line-clamp-1 font-mal text-xs text-accent">{b.title_ml}</div>}
                </Link>
                <div className="line-clamp-1 text-[11px] text-foreground/80">
                  {b.author}
                  {b.author_ml && <span className="font-mal text-foreground/60"> · {b.author_ml}</span>}
                </div>
              </div>
              <button
                onClick={() => setEditing(b.id)}
                className="shrink-0 cursor-pointer rounded-md border border-primary/40 bg-primary/10 p-1.5 text-primary hover:bg-primary/20"
                title="Edit"
                aria-label="Edit book"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              {b.genre && <span>{b.genre}</span>}
              {b.language && <span>· {b.language}</span>}
              {b.published_year && <span>· {b.published_year}</span>}
              {b.pages && <span>· {b.pages}p</span>}
              <span className="inline-flex items-center gap-0.5 normal-case">· <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />{displayRating(b).toFixed(1)}</span>
              {libName && <span className="normal-case">· {libName}</span>}
            </div>
            <div className="flex items-center justify-between gap-2">
              {b.publisher ? <div className="line-clamp-1 min-w-0 flex-1 text-[10px] text-muted-foreground/70">{b.publisher}</div> : <span />}
              <div className="flex shrink-0 items-center gap-1.5"><StockBadge stock={stock} showDetail /><AvailabilitySelect book={b} isOut={isOut} compact /></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const STOCK_DOT: Record<AdminStockKind, string> = {
  available: "bg-emerald-500",
  reserved: "bg-sky-400",
  rented: "bg-amber-400",
  out: "bg-rose-500",
};
const STOCK_BADGE: Record<AdminStockKind, string> = {
  available: "bg-emerald-500/15 text-emerald-300",
  reserved: "bg-sky-500/15 text-sky-300",
  rented: "bg-amber-500/15 text-amber-300",
  out: "bg-rose-500/15 text-rose-300",
};
const stockTitle = (stock: AdminStock) => (stock.detail ? `${stock.label} — ${stock.detail}` : stock.label);

function StockBadge({ stock, showDetail = false }: { stock: AdminStock; showDetail?: boolean }) {
  return (
    <span title={stockTitle(stock)} className={`inline-flex max-w-[14rem] shrink-0 items-center gap-1 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${STOCK_BADGE[stock.kind]}`}>
      {stock.label}
      {showDetail && stock.kind !== "out" && stock.detail && <span className="truncate font-normal opacity-80">· {stock.detail}</span>}
    </span>
  );
}

function AvailabilitySelect({ book, isOut, compact = false }: { book: any; isOut?: boolean; compact?: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const value = book.availability ?? (isOut ? "out_of_stock" : "available");

  const change = async (next: string) => {
    if (next === value) return;
    setBusy(true);
    const { error } = await supabase.rpc("librarian_set_availability", { _book_id: book.id, _availability: next });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Stock set to ${next.replace(/_/g, " ")}`);
    qc.invalidateQueries({ queryKey: ["books"] });
    qc.invalidateQueries({ queryKey: ["home-data"] });
    qc.invalidateQueries({ queryKey: ["books-page"] });
    qc.invalidateQueries({ queryKey: ["book"] });
  };

  return (
    <select
      value={value}
      disabled={busy}
      onChange={(e) => change(e.target.value)}
      className={`cursor-pointer rounded-md border border-border bg-surface px-1.5 py-1 text-[11px] disabled:opacity-60 ${compact ? "w-full" : "min-w-28"}`}
      title="Change stock status"
    >
      <option value="available">Available</option>
      <option value="out_of_stock">Out of stock</option>
    </select>
  );
}

// Description edits are kept as a private draft (staff-only table) until
// marked for review and published; only publishing touches books.description.
function DescriptionDraftPanel({ bookId, published, onPublished, fld }: { bookId: string; published: string; onPublished: (v: string) => void; fld: string }) {
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<"none" | "draft" | "in_review">("none");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void supabase.from("book_description_drafts").select("draft, status").eq("book_id", bookId).maybeSingle()
      .then(({ data }) => {
        if (!live) return;
        if (data) { setDraft(data.draft); setStatus(data.status as "draft" | "in_review"); }
      });
    return () => { live = false; };
  }, [bookId]);

  useEffect(() => { if (status === "none" && !draft) setDraft(published); }, [published]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveAs = async (next: "draft" | "in_review") => {
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("book_description_drafts").upsert({
      book_id: bookId, draft, status: next, updated_by: u.user?.id ?? null, updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setStatus(next);
    toast.success(next === "draft" ? "Draft saved (not public)" : "Marked ready for review");
  };
  const publish = async () => {
    if (!confirm("Publish this description to the public catalogue?")) return;
    setBusy(true);
    const { error } = await supabase.rpc("publish_book_description", { _book_id: bookId });
    setBusy(false);
    if (error) return toast.error(error.message);
    onPublished(draft.trim()); setStatus("none");
    toast.success("Description published");
  };
  const discard = async () => {
    setBusy(true);
    const { error } = await supabase.from("book_description_drafts").delete().eq("book_id", bookId);
    setBusy(false);
    if (error) return toast.error(error.message);
    setDraft(published); setStatus("none");
  };

  const btn = "cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface-elevated disabled:opacity-50";
  return (
    <div className="space-y-2 text-xs sm:col-span-2">
      <div>
        <span className="mb-1 block text-muted-foreground">Published description (public)</span>
        <p className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-background/30 px-3 py-2 text-sm text-muted-foreground">{published || "—"}</p>
      </div>
      <label className="block">
        <span className="mb-1 flex items-center gap-2 text-muted-foreground">
          Draft description
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide">
            {status === "none" ? "No draft" : status === "draft" ? "Draft" : "In review"}
          </span>
        </span>
        <textarea value={draft} onChange={(e) => { setDraft(e.target.value); if (status === "in_review") setStatus("draft"); }} rows={4} className={fld} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => saveAs("draft")} className={btn}>Save draft</button>
        <button type="button" disabled={busy} onClick={() => saveAs("in_review")} className={btn}>Mark ready for review</button>
        <button type="button" disabled={busy || status !== "in_review"} onClick={publish} className={`${btn} border-primary/50 text-primary`}>Publish</button>
        {status !== "none" && <button type="button" disabled={busy} onClick={discard} className={btn}>Discard draft</button>}
      </div>
    </div>
  );
}

function EditBookModal({ book, onClose }: { book: any; onClose: () => void }) {
  const update = useUpdateBook();
  const del = useDeleteBook();
  const [title, setTitle] = useState(book.title ?? "");
  const [titleMl, setTitleMl] = useState(book.title_ml ?? "");
  const [author, setAuthor] = useState(book.author ?? "");
  const [authorMl, setAuthorMl] = useState(book.author_ml ?? "");
  
  const [genre, setGenre] = useState(book.genre ?? "");
  const [genreMl, setGenreMl] = useState(book.genre_ml ?? "");
  const [shelf, setShelf] = useState(book.shelf_code ?? "");
  const [publisher, setPublisher] = useState(book.publisher ?? "");
  const [language, setLanguage] = useState(book.language ?? "");
  const [pages, setPages] = useState(book.pages != null ? String(book.pages) : "");
  const [year, setYear] = useState(book.published_year != null ? String(book.published_year) : "");
  const [coverUrl, setCoverUrl] = useState(book.cover_url ?? "");
  const [description, setDescription] = useState(book.description ?? "");
  const [availability, setAvailability] = useState<string>(book.availability ?? "available");

  // The catalogue list omits `description` (heavy column); pull it for this
  // single row when the editor opens.
  useEffect(() => {
    if (book.description != null) return;
    let live = true;
    void supabase
      .from("books")
      .select("description")
      .eq("id", book.id)
      .maybeSingle()
      .then(({ data }) => {
        if (live && data?.description) setDescription(data.description);
      });
    return () => { live = false; };
  }, [book.id, book.description]);

  const save = async () => {
    // Update availability via staff RPC (writes books.availability with the check-in enum).
    if (availability !== (book.availability ?? "available")) {
      const { error } = await supabase.rpc("librarian_set_availability", { _book_id: book.id, _availability: availability });
      if (error) { toast.error(error.message); return; }
    }
    update.mutate(
      {
        id: book.id,
        patch: {
          title: title.trim() || book.title,
          title_ml: titleMl.trim() || null,
          author: author.trim() || book.author,
          author_ml: authorMl.trim() || null,
          original_author: null,
          genre: genre.trim() || book.genre,
          genre_ml: genreMl.trim() || null,
          shelf_code: shelf.trim() || null,
          publisher: publisher.trim() || null,
          language: language.trim() || null,
          pages: pages.trim() ? Number(pages) : null,
          published_year: year.trim() ? Number(year) : null,
          cover_url: coverUrl.trim() || null,
          // A cover staff change here counts as reviewed, so readers can see it.
          ...(coverUrl.trim() && coverUrl.trim() !== (book.cover_url ?? "") ? { cover_reviewed_at: new Date().toISOString() } : {}),
        },
      },
      { onSuccess: onClose },
    );
  };

  const fld = "w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Edit book</h2>
          <button onClick={onClose} className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Stock #</span><input value={shelf} onChange={(e) => setShelf(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Title (English)</span><input value={title} onChange={(e) => setTitle(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Title (Malayalam)</span><input value={titleMl} onChange={(e) => setTitleMl(e.target.value)} className={`${fld} font-mal`} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Author (English)</span><input value={author} onChange={(e) => setAuthor(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Author (Malayalam)</span><input value={authorMl} onChange={(e) => setAuthorMl(e.target.value)} className={`${fld} font-mal`} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Genre (English)</span><input value={genre} onChange={(e) => setGenre(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Genre (Malayalam)</span><input value={genreMl} onChange={(e) => setGenreMl(e.target.value)} className={`${fld} font-mal`} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Language</span><input value={language} onChange={(e) => setLanguage(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Publisher</span><input value={publisher} onChange={(e) => setPublisher(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Published Year</span><input type="number" value={year} onChange={(e) => setYear(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Pages</span><input type="number" value={pages} onChange={(e) => setPages(e.target.value)} className={fld} /></label>
          <label className="text-xs sm:col-span-2">
            <span className="mb-1 block text-muted-foreground">Availability</span>
            <select value={availability} onChange={(e) => setAvailability(e.target.value)} className={`${fld} cursor-pointer`}>
              <option value="available">Available</option>
              <option value="out_of_stock">Out of stock</option>
            </select>
          </label>
          <label className="text-xs sm:col-span-2"><span className="mb-1 block text-muted-foreground">Cover image URL</span><input value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} className={fld} /></label>
          <DescriptionDraftPanel bookId={book.id} published={description} onPublished={setDescription} fld={fld} />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => { if (confirm(`Delete "${book.title}"? This cannot be undone.`)) del.mutate(book.id, { onSuccess: onClose }); }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">Cancel</button>
            <button
              disabled={update.isPending}
              onClick={save}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-r from-primary to-accent px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddBookModal({ onClose, defaultLibraryId }: { onClose: () => void; defaultLibraryId?: string }) {
  const create = useCreateBook();
  const { selectedId } = useLibrary();
  const { data: libs = [] } = useAdminLibraries();
  const scope = useMyLibraryScope();
  const [title, setTitle] = useState("");
  const [titleMl, setTitleMl] = useState("");
  const [author, setAuthor] = useState("");
  const [authorMl, setAuthorMl] = useState("");
  
  const [genre, setGenre] = useState("");
  const [genreMl, setGenreMl] = useState("");
  const [shelf, setShelf] = useState("");
  const [publisher, setPublisher] = useState("");
  const [language, setLanguage] = useState("");
  const [pages, setPages] = useState("");
  const [year, setYear] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [description, setDescription] = useState("");
  const [isbn, setIsbn] = useState("");
  const fallbackLib = defaultLibraryId ?? selectedId ?? (scope && scope.length ? scope[0] : "") ?? "";
  const [libraryId, setLibraryId] = useState<string>(fallbackLib);

  const fld = "w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Add a book" onClick={(e) => e.stopPropagation()} className="glass-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Add a book</h2>
          <button aria-label="Close add book" onClick={onClose} className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <IsbnLookup onApply={(details) => {
          // Never overwrite staff edits, translate names, or invent absent fields.
          const malayalam = /[\u0D00-\u0D7F]/;
          setIsbn(isbn13(details.isbn));
          setTitle(value => value.trim() ? value : details.title);
          setAuthor(value => value.trim() ? value : details.author);
          if (malayalam.test(details.title)) setTitleMl(value => value.trim() ? value : details.title);
          if (malayalam.test(details.author)) setAuthorMl(value => value.trim() ? value : details.author);
          setGenre(value => value.trim() ? value : details.genre);
          setPublisher(value => value.trim() ? value : details.publisher);
          setLanguage(value => value.trim() ? value : details.language);
          setPages(value => value.trim() ? value : details.pages);
          setYear(value => value.trim() ? value : details.year);
          setCoverUrl(value => value.trim() ? value : details.coverUrl);
          setDescription(value => value.trim() ? value : details.description);
        }} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs sm:col-span-2"><span className="mb-1 block text-muted-foreground">Library</span>
            <select value={libraryId} onChange={(e) => setLibraryId(e.target.value)} className={`${fld} cursor-pointer`}>
              {scope === null && <option value="">— No library (unassigned) —</option>}
              {libs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Stock #</span><input value={shelf} onChange={(e) => setShelf(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Title (English)</span><input value={title} onChange={(e) => setTitle(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Title (Malayalam)</span><input value={titleMl} onChange={(e) => setTitleMl(e.target.value)} className={`${fld} font-mal`} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Author (English)</span><input value={author} onChange={(e) => setAuthor(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Author (Malayalam)</span><input value={authorMl} onChange={(e) => setAuthorMl(e.target.value)} className={`${fld} font-mal`} /></label>
          
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Genre (English)</span><input value={genre} onChange={(e) => setGenre(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Genre (Malayalam)</span><input value={genreMl} onChange={(e) => setGenreMl(e.target.value)} className={`${fld} font-mal`} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Language</span><input value={language} onChange={(e) => setLanguage(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Publisher</span><input value={publisher} onChange={(e) => setPublisher(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Published Year</span><input type="number" value={year} onChange={(e) => setYear(e.target.value)} className={fld} /></label>
          <label className="text-xs"><span className="mb-1 block text-muted-foreground">Pages</span><input type="number" value={pages} onChange={(e) => setPages(e.target.value)} className={fld} /></label>
          <label className="text-xs sm:col-span-2"><span className="mb-1 block text-muted-foreground">Cover image URL</span><input value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} className={fld} /></label>
          <label className="text-xs sm:col-span-2"><span className="mb-1 block text-muted-foreground">Description</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={fld} /></label>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">Cancel</button>
          <button
            disabled={create.isPending || !title.trim() || !author.trim() || !genre.trim()}
            onClick={() => create.mutate(
              {
                title, author, genre,
                title_ml: titleMl, author_ml: authorMl, genre_ml: genreMl,
                shelf_code: shelf, publisher, library_id: libraryId || undefined,
                language,
                pages: pages.trim() ? Number(pages) : null,
                published_year: year.trim() ? Number(year) : null,
                cover_url: coverUrl, description, isbn,
              },
              { onSuccess: onClose },
            )}
            className="cursor-pointer rounded-lg bg-gradient-to-r from-primary to-accent px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:opacity-90 disabled:opacity-50"
          >
            {create.isPending ? "Adding…" : "Add book"}
          </button>
        </div>
      </div>
    </div>
  );
}


// ===== IMPORT MODAL =====
function normalizeKey(k: string): string {
  // strip BOM, accents, all non-alphanumerics → lowercase
  return String(k)
    .replace(/^\uFEFF/, "")
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();
}
const FIELD_MAP: Record<string, keyof BookImportRow> = {
  // English title
  title: "title", titleen: "title", englishtitle: "title", booktitle: "title",
  bookname: "title", nameen: "title", englishname: "title",
  // Malayalam title
  titleml: "title_ml", malayalamtitle: "title_ml", titlemal: "title_ml",
  mltitle: "title_ml", titlemalayalam: "title_ml", nameml: "title_ml", malayalamname: "title_ml",
  // Author
  author: "author", authoren: "author", englishauthor: "author", writer: "author",
  writeren: "author", authorname: "author",
  // Author Malayalam
  authorml: "author_ml", malayalamauthor: "author_ml", writerml: "author_ml", mlauthor: "author_ml",
  // Genre
  genre: "genre", category: "genre", type: "genre", subject: "genre",
  // Shelf / stock code — only explicit headers, never bare "no"/"number" (those collide with serial numbers)
  shelf: "shelf_code", shelfcode: "shelf_code", shelfno: "shelf_code", shelfnumber: "shelf_code",
  rack: "shelf_code", rackcode: "shelf_code", rackno: "shelf_code", racknumber: "shelf_code",
  bookno: "shelf_code", bookcode: "shelf_code", booknumber: "shelf_code",
  accession: "shelf_code", accessionno: "shelf_code", accessionnumber: "shelf_code",
  acc: "shelf_code", accno: "shelf_code", callno: "shelf_code", callnumber: "shelf_code",
  code: "shelf_code",
  // Publisher
  publisher: "publisher", publication: "publisher", publishers: "publisher",
};

function mapRow(raw: Record<string, any>, mapping: Record<string, keyof BookImportRow | "">): BookImportRow | null {
  const mapped: any = {};
  for (const [k, v] of Object.entries(raw)) {
    const target = mapping[k];
    if (target && v != null && String(v).trim() !== "") {
      mapped[target] = target === "shelf_code" ? String(v).trim() : v;
    }
  }
  if (!mapped.title || !mapped.author) return null;
  if (!mapped.genre) mapped.genre = "നോവൽ";
  return mapped as BookImportRow;
}

const IMPORT_FIELDS: { value: keyof BookImportRow | ""; label: string }[] = [
  { value: "", label: "— Ignore —" },
  { value: "title", label: "Title (English)" },
  { value: "title_ml", label: "Title (Malayalam)" },
  { value: "author", label: "Author (English)" },
  { value: "author_ml", label: "Author (Malayalam)" },
  { value: "genre", label: "Genre" },
  { value: "shelf_code", label: "Stock number / Shelf code" },
  { value: "publisher", label: "Publisher" },
];

function ImportBooksModal({ onClose, defaultLibraryId }: { onClose: () => void; defaultLibraryId?: string }) {
  const importMut = useBulkImportBooks();
  const { selectedId } = useLibrary();
  const { data: libs = [] } = useAdminLibraries();
  const scope = useMyLibraryScope();
  const [rawRecords, setRawRecords] = useState<Record<string, any>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, keyof BookImportRow | "">>({});
  const [filename, setFilename] = useState<string>("");
  const [mode, setMode] = useState<ImportMode>("append");
  const [libraryId, setLibraryId] = useState<string>(defaultLibraryId ?? selectedId ?? (scope && scope.length ? scope[0] : ""));
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    setFilename(file.name);
    setRawRecords([]);
    setHeaders([]);
    setMapping({});
    try {
      let records: Record<string, any>[] = [];
      if (file.name.toLowerCase().endsWith(".csv")) {
        const text = await file.text();
        const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
        records = parsed.data as Record<string, any>[];
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        records = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
      }
      const hdrs = records[0] ? Object.keys(records[0]) : [];
      const auto: Record<string, keyof BookImportRow | ""> = {};
      for (const h of hdrs) auto[h] = (FIELD_MAP[normalizeKey(h)] ?? "") as keyof BookImportRow | "";
      setHeaders(hdrs);
      setMapping(auto);
      setRawRecords(records);
    } catch (e: any) {
      toast.error(`Couldn't read file: ${e?.message ?? e}`);
    }
  };

  const { rows, skipped } = useMemo(() => {
    if (!rawRecords.length) return { rows: [] as BookImportRow[], skipped: 0 };
    const mapped: BookImportRow[] = [];
    let skip = 0;
    for (const r of rawRecords) {
      const m = mapRow(r, mapping);
      if (m) mapped.push(m); else skip++;
    }
    return { rows: mapped, skipped: skip };
  }, [rawRecords, mapping]);



  const overwriteCount = rows.filter((r) => !!r.shelf_code).length;
  const libName = libs.find((l) => l.id === libraryId)?.name ?? "Unassigned";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Import books from CSV / Excel</h2>
          <button onClick={onClose} className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        <div className="mb-3 grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Target library</span>
            <select value={libraryId} onChange={(e) => setLibraryId(e.target.value)} className="w-full cursor-pointer rounded-lg border border-border bg-background/50 px-3 py-2 text-sm">
              {scope === null && <option value="">— Unassigned —</option>}
              {libs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Import mode</span>
            <div className="flex gap-1.5 rounded-lg border border-border bg-surface/40 p-1">
              <button
                type="button"
                onClick={() => setMode("append")}
                className={`flex-1 cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium ${mode === "append" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                Append
              </button>
              <button
                type="button"
                onClick={() => setMode("upsert")}
                className={`flex-1 cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium ${mode === "upsert" ? "bg-emerald-500 text-emerald-950" : "text-muted-foreground hover:text-foreground"}`}
              >
                Update + add
              </button>
              <button
                type="button"
                onClick={() => setMode("overwrite")}
                className={`flex-1 cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium ${mode === "overwrite" ? "bg-amber-500 text-amber-950" : "text-muted-foreground hover:text-foreground"}`}
              >
                Overwrite
              </button>
            </div>
          </div>
        </div>
        <p className="mb-3 text-[11px] text-muted-foreground">
          {mode === "append"
            ? "Append: every row becomes a new book. Existing books are untouched. Use this for a separate CSV of new books only."
            : mode === "upsert"
            ? `Update + add: rows with a stock number that already exists in ${libName} are updated in place (preserves rentals, reviews, waitlist, diary). Rows with new or missing stock numbers are inserted.`
            : `Overwrite: existing books in ${libName} with matching stock numbers are deleted and re-created. ⚠ This breaks links from past rentals/reviews to those books — use Update + add instead unless you really want fresh ids.`}
        </p>

        <div className="rounded-xl border border-dashed border-border bg-surface/30 p-6 text-center">
          <Upload className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm">Drop a .csv, .xlsx, or .xls file — or pick one below.</p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            Choose file
          </button>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Recognized columns: <code>title, title_ml, author, author_ml, genre, shelf_code, publisher</code>.
            Synonyms like <em>Stock No, Writer, Category</em> also work.
          </p>
        </div>

        {filename && (
          <div className="mt-4 rounded-xl border border-border bg-surface/40 p-3 text-sm">
            <div className="font-medium">{filename}</div>
            {headers.length > 0 && (
              <div className="mt-2 rounded-md border border-border/50 bg-background/40 p-2 text-xs">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="font-semibold uppercase tracking-wider text-[10px] text-muted-foreground">Column mapping</div>
                  <button
                    type="button"
                    onClick={() => {
                      const reset: Record<string, keyof BookImportRow | ""> = {};
                      for (const h of headers) reset[h] = (FIELD_MAP[normalizeKey(h)] ?? "") as keyof BookImportRow | "";
                      setMapping(reset);
                    }}
                    className="cursor-pointer rounded border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    Auto-detect
                  </button>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {headers.map((h, i) => (
                    <div key={`${h}-${i}`} className="flex items-center gap-2 rounded-md border border-border/50 bg-surface/40 px-2 py-1.5">
                      <span className="min-w-0 flex-1 truncate font-medium" title={h}>{h || "(blank)"}</span>
                      <span className="text-muted-foreground">→</span>
                      <select
                        value={mapping[h] ?? ""}
                        onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value as keyof BookImportRow | "" }))}
                        className="cursor-pointer rounded border border-border bg-background/60 px-1.5 py-0.5 text-[11px]"
                      >
                        {IMPORT_FIELDS.map((f) => (
                          <option key={f.value} value={f.value}>{f.label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {!Object.values(mapping).includes("shelf_code") && mode !== "append" && (
                  <div className="mt-2 rounded bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300">
                    ⚠ No column is mapped to <code>Stock number / Shelf code</code>. {mode === "upsert" ? "Update + add" : "Overwrite"} mode needs this to match existing books.
                  </div>
                )}
                {(!Object.values(mapping).includes("title") || !Object.values(mapping).includes("author")) && (
                  <div className="mt-2 rounded bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300">
                    ⚠ Map at least one column to <code>Title</code> and one to <code>Author</code>.
                  </div>
                )}
              </div>
            )}


            <div className="text-xs text-muted-foreground">
              {rows.length.toLocaleString()} ready to import{skipped > 0 && ` · ${skipped} skipped (missing title/author)`} · target: <span className="font-semibold text-primary">{libName}</span>
              {mode === "overwrite" && overwriteCount > 0 && ` · will replace up to ${overwriteCount} existing stock numbers`}
              {mode === "upsert" && overwriteCount > 0 && ` · ${overwriteCount} rows have a stock number (existing → update, new → insert)`}
            </div>
            {rows.length > 0 && (
              <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-border/50 text-xs">
                <table className="w-full">
                  <thead className="sticky top-0 bg-surface text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr><th className="px-2 py-1.5 text-left">Title</th><th className="px-2 py-1.5 text-left">Author</th><th className="px-2 py-1.5 text-left">Stock #</th></tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 50).map((r, i) => (
                      <tr key={i} className="border-t border-border/30">
                        <td className="px-2 py-1">{r.title}</td>
                        <td className="px-2 py-1">{r.author}</td>
                        <td className="px-2 py-1">{r.shelf_code ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 50 && <div className="bg-surface/40 px-2 py-1 text-[10px] text-muted-foreground">…and {rows.length - 50} more</div>}
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">Cancel</button>
          <button
            disabled={importMut.isPending || rows.length === 0}
            onClick={() => {
              if (mode === "overwrite" && !confirm(`Overwrite books with matching stock numbers in ${libName}? This DELETES and re-creates them, breaking links from past rentals/reviews. Continue?`)) return;
              importMut.mutate({ rows, libraryId: libraryId || null, mode }, { onSuccess: onClose });
            }}
            className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold shadow-lg disabled:opacity-50 ${mode === "overwrite" ? "bg-amber-500 text-amber-950 shadow-amber-500/20 hover:opacity-90" : mode === "upsert" ? "bg-emerald-500 text-emerald-950 shadow-emerald-500/20 hover:opacity-90" : "bg-gradient-to-r from-primary to-accent text-primary-foreground shadow-primary/20 hover:opacity-90"}`}
          >
            {importMut.isPending ? "Importing…" : `${mode === "overwrite" ? "Overwrite" : mode === "upsert" ? "Update + add" : "Import"} ${rows.length.toLocaleString()} books`}
          </button>
        </div>

      </div>
    </div>
  );
}

// ===== RENTALS =====
type RentalSort = "rented_at" | "due_at" | "returned_at" | "member" | "book" | "tracking_status";
function RentalsTab() {
  const { data: rentals = [], isLoading } = useAllRentals();
  const update = useUpdateRentalStatus();
  const markReturned = useMarkReturned();
  const [filter, setFilter] = useState<"active" | "returned" | "all">("active");
  const [viewingUser, setViewingUser] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<RentalSort>("rented_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [logOpen, setLogOpen] = useState(false);
  const [q, setQ] = useState("");
  const qc = useQueryClient();

  const setReturnDate = async (rentalId: string, iso: string | null) => {
    const { error } = await supabase.rpc("librarian_set_return", { _rental_id: rentalId, _returned_at: iso as any });
    if (error) { toast.error(error.message); return; }
    toast.success("Return date updated");
    qc.invalidateQueries({ queryKey: ["admin-rentals"] });
    qc.invalidateQueries({ queryKey: ["all-rentals"] });
  };

  const markRented = async (rentalId: string) => {
    const { error } = await supabase.rpc("librarian_mark_rented" as any, { _rental_id: rentalId });
    if (error) { toast.error(error.message); return; }
    toast.success("Marked as rented / out");
    qc.invalidateQueries({ queryKey: ["admin-rentals"] });
    qc.invalidateQueries({ queryKey: ["all-rentals"] });
  };

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = (rentals as any[]).filter((r) => {
      if (filter === "active" && r.returned_at) return false;
      if (filter === "returned" && !r.returned_at) return false;
      if (!needle) return true;
      const hay = `${r.member_name ?? ""} ${r.member_phone ?? ""} ${r.books?.title ?? ""} ${r.books?.author ?? ""} ${r.books?.shelf_code ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
    const dir = sortDir === "asc" ? 1 : -1;
    const get = (r: any): any => {
      if (sortKey === "member") return r.member_name ?? "";
      if (sortKey === "book") return r.books?.title ?? "";
      if (sortKey === "tracking_status") return r.tracking_status ?? "";
      const v = r[sortKey]; return v ? new Date(v).getTime() : 0;
    };
    return [...filtered].sort((a, b) => {
      const va = get(a), vb = get(b);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }, [rentals, filter, q, sortKey, sortDir]);

  const exportColumns = [
    { header: "Member", get: (r: any) => r.member_name ?? r.user_id },
    { header: "Phone", get: (r: any) => r.member_phone ?? "" },
    { header: "Book", get: (r: any) => r.books?.title ?? "" },
    { header: "Author", get: (r: any) => r.books?.author ?? "" },
    { header: "Stock #", get: (r: any) => r.books?.shelf_code ?? "" },
    { header: "Rented", get: (r: any) => formatDMY(r.rented_at) },
    { header: "Due", get: (r: any) => formatDMY(r.due_at) },
    { header: "Returned", get: (r: any) => r.returned_at ? formatDMY(r.returned_at) : "" },
    { header: "Status", get: (r: any) => r.tracking_status ?? "" },
  ];

  const STATUSES = ["requested", "approved", "delivered"];

  const SortableTh = ({ k, children, className = "" }: { k: RentalSort; children: any; className?: string }) => {
    const Icon = sortKey !== k ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th className={`px-2 py-2.5 text-left ${className}`}>
        <button onClick={() => { if (sortKey === k) setSortDir((d) => d === "asc" ? "desc" : "asc"); else { setSortKey(k); setSortDir("desc"); } }}
          className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
          {children} <Icon className="h-3 w-3" />
        </button>
      </th>
    );
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 rounded-lg border border-border bg-surface/40 p-1">
          {(["active", "returned", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium ${filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <div className="flex flex-1 min-w-[200px] max-w-md items-center gap-2 rounded-lg border border-border bg-surface/50 px-3 py-1.5">
          <SearchIcon className="h-3.5 w-3.5 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search member / book / stock #…" className="w-full bg-transparent text-xs outline-none" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setLogOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
          ><Plus className="h-3.5 w-3.5" /> Log rental</button>
          <button
            onClick={() => exportCsv({ filename: `rentals-${Date.now()}.csv`, columns: exportColumns, rows: shown })}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs hover:bg-surface-elevated"
          ><FileDown className="h-3.5 w-3.5" /> CSV</button>
          <button
            onClick={() => exportPdf({ filename: `rentals-${Date.now()}.pdf`, title: "Rentals", subtitle: `Filter: ${filter} · ${shown.length} rows`, columns: exportColumns, rows: shown })}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs hover:bg-surface-elevated"
          ><FileText className="h-3.5 w-3.5" /> PDF</button>
        </div>
      </div>

      {logOpen && <LogRentalDialog onClose={() => setLogOpen(false)} onCreated={() => { qc.invalidateQueries({ queryKey: ["admin-rentals"] }); qc.invalidateQueries({ queryKey: ["all-rentals"] }); }} />}

      {isLoading ? (
        <BookLoaderPanel label="Loading…" className="min-h-[160px]" />
      ) : shown.length === 0 ? (
        <p className="glass-card rounded-2xl p-8 text-center text-sm text-muted-foreground">No rentals to show.</p>
      ) : (
        <RentalsByMonth
          rentals={shown}
          STATUSES={STATUSES}
          setViewingUser={setViewingUser}
          setReturnDate={setReturnDate}
          onStatus={(id: string, status: string) => update.mutate({ id, status })}
          onReturn={(r: any) => { if (confirm(`Mark "${r.books?.title}" as returned?`)) markReturned.mutate(r.id); }}
          onMarkRented={markRented}
          SortableTh={SortableTh}
        />
      )}

      {viewingUser && <UserDashboardModal userId={viewingUser} onClose={() => setViewingUser(null)} />}
    </div>
  );
}

function LogRentalDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [memberQuery, setMemberQuery] = useState("");
  const [member, setMember] = useState<{ user_id: string; email: string; display_name: string | null } | null>(null);
  const [bookQuery, setBookQuery] = useState("");
  const [bookId, setBookId] = useState<string | null>(null);
  const [rentedAt, setRentedAt] = useState(new Date().toISOString().slice(0, 10));
  const [dueAt, setDueAt] = useState("");
  const [returnedAt, setReturnedAt] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: memberMatches = [] } = useQuery({
    queryKey: ["log-rental-member-search", memberQuery],
    enabled: memberQuery.trim().length >= 2 && !member,
    queryFn: async () => {
      const { data } = await supabase.rpc("staff_search_members" as any, { _query: memberQuery.trim(), _limit: 8 });
      return (data ?? []) as Array<{ user_id: string; email: string; display_name: string | null; phone: string | null }>;
    },
  });

  // Search books by title, author, or shelf code (client-side OR filter).
  const { data: bookMatches = [] } = useQuery({
    queryKey: ["log-rental-book-search", bookQuery],
    enabled: bookQuery.trim().length >= 2,
    queryFn: async () => {
      const q = bookQuery.trim();
      const { data } = await supabase
        .from("books")
        .select("id,title,author,shelf_code")
        .or(`title.ilike.%${q}%,author.ilike.%${q}%,shelf_code.ilike.%${q}%`)
        .limit(10);
      return data ?? [];
    },
  });

  const submit = async () => {
    if (!member || !bookId) { toast.error("Member and book are required"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("librarian_log_rental", {
      _user_id: member.user_id,
      _book_id: bookId,
      _rented_at: new Date(rentedAt + "T12:00:00Z").toISOString(),
      _due_at: dueAt ? new Date(dueAt + "T12:00:00Z").toISOString() : (null as any),
      _returned_at: returnedAt ? new Date(returnedAt + "T12:00:00Z").toISOString() : (null as any),
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Rental logged");
    onCreated();
    onClose();
  };

  const fld = "w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass-card w-full max-w-lg rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Log a rental</h2>
          <button onClick={onClose} className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3">
          <label className="block text-xs">
            <span className="mb-1 block text-muted-foreground">Member (search by name or email)</span>
            <input
              value={member ? (member.display_name ?? member.email) : memberQuery}
              onChange={(e) => { setMember(null); setMemberQuery(e.target.value); }}
              className={fld}
              placeholder="Type a member's name…"
            />
            {memberMatches.length > 0 && !member && (
              <div className="mt-1 max-h-40 overflow-auto rounded-lg border border-border bg-surface">
                {memberMatches.map((m: any) => (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() => { setMember({ user_id: m.user_id, email: m.email, display_name: m.display_name }); setMemberQuery(""); }}
                    className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs hover:bg-surface-elevated"
                  >
                    <span className="font-semibold">{m.display_name ?? m.email}</span>
                    {m.display_name && <span className="text-muted-foreground"> · {m.email}</span>}
                  </button>
                ))}
              </div>
            )}
          </label>
          <label className="block text-xs">
            <span className="mb-1 block text-muted-foreground">Book (search by title, author, or stock number)</span>
            <input value={bookQuery} onChange={(e) => { setBookQuery(e.target.value); setBookId(null); }} className={fld} placeholder="Search title / author / stock #…" />
            {bookMatches.length > 0 && !bookId && (
              <div className="mt-1 max-h-40 overflow-auto rounded-lg border border-border bg-surface">
                {(bookMatches as any[]).map((b) => (
                  <button key={b.id} type="button" onClick={() => { setBookId(b.id); setBookQuery(b.title); }} className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs hover:bg-surface-elevated">
                    {b.title} <span className="text-muted-foreground">· {b.author} · Stock #{b.shelf_code ?? "—"}</span>
                  </button>
                ))}
              </div>
            )}
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-xs"><span className="mb-1 block text-muted-foreground">Rented</span><input type="date" value={rentedAt} onChange={(e) => setRentedAt(e.target.value)} className={fld} /></label>
            <label className="block text-xs"><span className="mb-1 block text-muted-foreground">Due</span><input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={fld} /></label>
            <label className="block text-xs"><span className="mb-1 block text-muted-foreground">Returned</span><input type="date" value={returnedAt} onChange={(e) => setReturnedAt(e.target.value)} className={fld} /></label>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">Cancel</button>
          <button disabled={busy || !member || !bookId} onClick={submit} className="cursor-pointer rounded-lg bg-gradient-to-r from-primary to-accent px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? "Saving…" : "Log rental"}
          </button>
        </div>
      </div>
    </div>
  );
}





// Groups rentals into month sections newest-first with a collapsible <details> wrapper.
function RentalsByMonth({
  rentals, STATUSES, setViewingUser, setReturnDate, onStatus, onReturn, onMarkRented, SortableTh,
}: {
  rentals: any[];
  STATUSES: string[];
  setViewingUser: (id: string) => void;
  setReturnDate: (id: string, iso: string | null) => void;
  onStatus: (id: string, status: string) => void;
  onReturn: (r: any) => void;
  onMarkRented: (id: string) => void;
  SortableTh: any;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; rows: any[] }>();
    for (const r of rentals) {
      const d = new Date(r.rented_at ?? r.created_at ?? Date.now());
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const g = m.get(key) ?? { label, rows: [] };
      g.rows.push(r);
      m.set(key, g);
    }
    return [...m.entries()]
      .sort(([a], [b]) => (a > b ? -1 : a < b ? 1 : 0))
      .map(([key, v]) => ({ key, ...v }));
  }, [rentals]);

  return (
    <div className="space-y-3">
      {groups.map((g, idx) => (
        <details key={g.key} open={idx === 0} className="glass-card group rounded-xl">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-surface/40">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">{g.label}</span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">{g.rows.length}</span>
            </div>
            <span className="text-xs text-muted-foreground group-open:hidden">Expand</span>
            <span className="hidden text-xs text-muted-foreground group-open:inline">Collapse</span>
          </summary>
          <ul className="divide-y divide-border/40 border-t border-border/40 md:hidden">
            {g.rows.map((r: any) => {
              const isOut = !r.returned_at && r.tracking_status === "delivered";
              const strip = !r.returned_at && isOut && !r.return_requested_at ? "border-l-4 border-rose-500 bg-rose-500/10" : !r.returned_at ? "border-l-4 border-emerald-500 bg-emerald-500/10" : "";
              return (
                <li key={r.id} className={`space-y-2 p-3 ${strip}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link to="/books/$id" params={{ id: r.books?.id ?? "" }} className="block break-words text-sm font-semibold hover:text-primary">{r.books?.title ?? "Book"}</Link>
                      <div className="text-[11px] text-muted-foreground">by {r.books?.author ?? "—"} · Stock #{r.books?.shelf_code ?? "—"}</div>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${isOut ? "bg-rose-500/15 text-rose-300" : "bg-emerald-500/15 text-emerald-300"}`}>{isOut ? "Out" : "In"}</span>
                  </div>
                  <button onClick={() => setViewingUser(r.user_id)} className="cursor-pointer text-left text-xs font-medium hover:text-primary">
                    {r.member_name ?? "—"}{r.member_phone ? ` · 📞 ${r.member_phone}` : ""}
                  </button>
                  <div className="grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
                    <div><div className="uppercase tracking-wider text-[9px]">Rented</div>{formatDMY(r.rented_at)}</div>
                    <div><div className="uppercase tracking-wider text-[9px]">Due</div>{formatDMY(r.due_at)}</div>
                    <div><div className="uppercase tracking-wider text-[9px]">Returned</div>{r.returned_at ? formatDMY(r.returned_at) : r.return_requested_at ? "Requested" : "—"}</div>
                  </div>
                  {!r.returned_at ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={r.tracking_status ?? "requested"}
                        onChange={(e) => onStatus(r.id, e.target.value)}
                        aria-label="Rental status"
                        className="min-h-9 flex-1 cursor-pointer rounded-md border border-border bg-surface px-2 text-xs"
                      >
                        {STATUSES.map((st) => <option key={st} value={st}>{st.replace(/_/g, " ")}</option>)}
                      </select>
                      <button
                        onClick={() => onReturn(r)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md bg-emerald-500 px-3 text-xs font-semibold text-emerald-950 hover:opacity-90"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Return
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300"><CheckCircle2 className="h-3 w-3" /> Returned</span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto border-t border-border/40 md:block">
            <table className="w-full text-sm">
              <thead className="bg-surface text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-2 py-2.5 text-left">In / Out</th>
                  <SortableTh k="member">Member</SortableTh>
                  <SortableTh k="book">Book</SortableTh>
                  <SortableTh k="rented_at">Rented</SortableTh>
                  <SortableTh k="due_at">Due</SortableTh>
                  <SortableTh k="returned_at">Returned</SortableTh>
                  <SortableTh k="tracking_status">Status</SortableTh>
                  <th className="px-2 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r: any) => {
                  const isOut = !r.returned_at && r.tracking_status === "delivered";
                  // Row-wide color strip so a librarian can scan status at a glance:
                  //   red  = book physically out, waiting for the reader to return
                  //   green = pre-delivery states and return-requested (ready to move)
                  const rowClass = !r.returned_at && r.tracking_status === "delivered" && !(r as any).return_requested_at
                    ? "bg-rose-500/10 hover:bg-rose-500/15 border-l-4 border-rose-500"
                    : !r.returned_at
                    ? "bg-emerald-500/10 hover:bg-emerald-500/15 border-l-4 border-emerald-500"
                    : "hover:bg-surface/40";
                  return (
                  <tr key={r.id} className={`border-t border-border/40 ${rowClass}`}>
                    <td className="px-2 py-2">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Out
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> In
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <button onClick={() => setViewingUser(r.user_id)} className="cursor-pointer text-left font-semibold hover:text-primary">
                        {r.member_name ?? "—"}
                      </button>
                      {r.member_phone && <div className="text-[10px] text-muted-foreground">📞 {r.member_phone}</div>}
                    </td>
                    <td className="px-2 py-2">
                      <Link to="/books/$id" params={{ id: r.books?.id ?? "" }} className="cursor-pointer font-medium hover:text-primary">{r.books?.title ?? "Book"}</Link>
                      <div className="text-[10px] text-muted-foreground">by {r.books?.author ?? "—"} · Stock #{r.books?.shelf_code ?? "—"}</div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs text-muted-foreground">{formatDMY(r.rented_at)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs text-muted-foreground">{formatDMY(r.due_at)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs text-muted-foreground">
                      {r.returned_at ? (
                        <input
                          type="date"
                          defaultValue={new Date(r.returned_at).toISOString().slice(0, 10)}
                          onBlur={(e) => {
                            const v = e.target.value;
                            const iso = v ? new Date(v + "T12:00:00Z").toISOString() : null;
                            const cur = new Date(r.returned_at).toISOString().slice(0, 10);
                            if (v !== cur) setReturnDate(r.id, iso);
                          }}
                          className="cursor-pointer rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px]"
                        />
                      ) : (r as any).return_requested_at ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          Return requested
                        </span>
                      ) : r.tracking_status === "delivered" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                          Waiting for return
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                          Waiting for delivery
                        </span>
                      )}
                    </td>

                    <td className="px-2 py-2">
                      {!r.returned_at ? (
                        <select
                          value={r.tracking_status ?? "requested"}
                          onChange={(e) => onStatus(r.id, e.target.value)}
                          className="cursor-pointer rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px]"
                        >
                          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Returned
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {!r.returned_at && (
                        <div className="flex justify-end gap-1">

                          <button
                            onClick={() => onReturn(r)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-emerald-950 hover:opacity-90"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Return
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );})}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}




// ===== WAITLIST =====
function WaitlistTab() {
  const { data: list = [], isLoading } = useAllWaitlist();
  const remove = useRemoveWaitlistEntry();
  const [viewingUser, setViewingUser] = useState<string | null>(null);

  // Pull pending (reserved-but-unclaimed) rentals so staff can see who is in their 24-hour claim window.
  const { data: reservations = [] } = useQuery({
    queryKey: ["admin-reservations"],
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rentals")
        .select("id, user_id, book_id, reserved_until, created_at, books(id, title, author)")
        .eq("tracking_status", "reserved")
        .is("returned_at", null)
        .order("reserved_until", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  // Fetch reader profiles (display_name + email) for every user_id in waitlist + reservations.
  const userIds = useMemo(() => {
    const s = new Set<string>();
    for (const w of list as any[]) if (w.user_id) s.add(w.user_id);
    for (const r of reservations as any[]) if (r.user_id) s.add(r.user_id);
    return [...s];
  }, [list, reservations]);

  const { data: profileMap = {} } = useQuery({
    queryKey: ["admin-waitlist-profiles", userIds.join(",")],
    enabled: userIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      // Staff-only RPC returns display_name + email + phone for the batch of reader ids.
      const { data, error } = await supabase.rpc("staff_users_by_ids" as any, { _ids: userIds });
      if (error) throw error;
      const map: Record<string, { display_name: string | null; email: string | null; phone: string | null }> = {};
      for (const p of (data ?? []) as any[]) map[p.user_id] = { display_name: p.display_name ?? (p.email ? p.email.split("@")[0] : null), email: p.email, phone: p.phone };
      return map;
    },
  });

  // Group queue entries by book so staff can see "this book has 3 readers waiting, in this order".
  const grouped = useMemo(() => {
    const m = new Map<string, { book: any; rows: any[] }>();
    for (const w of list as any[]) {
      const id = w.books?.id ?? "unknown";
      const g = m.get(id) ?? { book: w.books, rows: [] };
      g.rows.push(w);
      m.set(id, g);
    }
    // rows already arrive sorted by created_at ASC, so queue order is preserved.
    return [...m.values()].sort((a, b) => b.rows.length - a.rows.length);
  }, [list]);

  if (isLoading) return <BookLoaderPanel label="Loading…" className="min-h-[160px]" />;

  const totalQueued = (list as any[]).length;
  const totalReserved = (reservations as any[]).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Books with a queue" value={grouped.length} />
        <Stat label="Total readers waiting" value={totalQueued} />
        <Stat label="Pending 24h reservations" value={totalReserved} />
      </div>

      {totalReserved > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-300">
            <Clock className="h-4 w-4" /> Pending reservations · auto-expire if not claimed
          </h2>
          <div className="space-y-2">
            {(reservations as any[]).map((r) => {
              const left = r.reserved_until ? Math.max(0, Math.round((new Date(r.reserved_until).getTime() - Date.now()) / 3_600_000)) : null;
              return (
                <div key={r.id} className="glass-card flex items-center justify-between gap-3 rounded-xl p-3">
                  <div className="min-w-0">
                    <Link to="/books/$id" params={{ id: r.books?.id ?? "" }} className="cursor-pointer text-sm font-semibold hover:text-primary">
                      {r.books?.title ?? "Book"}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      Reader: <span className="font-medium text-foreground/80">{(profileMap as any)[r.user_id]?.display_name ?? "Unknown"}</span>
                      {(profileMap as any)[r.user_id]?.email && <> · <a href={`mailto:${(profileMap as any)[r.user_id].email}`} className="cursor-pointer hover:text-primary">{(profileMap as any)[r.user_id].email}</a></>}
                      {" · "}Offered {new Date(r.created_at).toLocaleString()} · {left !== null ? `${left}h left` : "no expiry"}
                    </p>
                    <button onClick={() => setViewingUser(r.user_id)} className="cursor-pointer text-[11px] text-primary hover:underline">View reader →</button>
                  </div>
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300">Awaiting claim</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Clock className="h-4 w-4" /> Waiting lists by book
        </h2>
        {grouped.length === 0 ? (
          <p className="glass-card rounded-2xl p-8 text-center text-sm text-muted-foreground">No waitlist entries.</p>
        ) : (
          <div className="space-y-3">
            {grouped.map(({ book, rows }) => (
              <div key={book?.id ?? "u"} className="glass-card rounded-xl p-3">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <Link to="/books/$id" params={{ id: book?.id ?? "" }} className="cursor-pointer text-sm font-semibold hover:text-primary">
                    {book?.title ?? "Book"}
                  </Link>
                  <span className="text-xs text-muted-foreground">{rows.length} in queue</span>
                </div>
                <ol className="space-y-1.5">
                  {rows.map((w: any, i: number) => (
                    <li key={w.id} className="flex items-center justify-between gap-3 rounded-lg bg-surface/40 px-3 py-2 text-xs">
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">{i + 1}</span>
                        <div className="min-w-0">
                          <button onClick={() => setViewingUser(w.user_id)} className="cursor-pointer text-left text-primary hover:underline">
                            {(profileMap as any)[w.user_id]?.display_name ?? "Reader"}
                          </button>
                          <div className="text-[10px] text-muted-foreground">
                            {(profileMap as any)[w.user_id]?.email ?? "—"} · joined {formatDMY(w.created_at)}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => remove.mutate(w.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </section>

      {viewingUser && <UserDashboardModal userId={viewingUser} onClose={() => setViewingUser(null)} />}
    </div>
  );
}

// ===== SUGGESTIONS =====
function SuggestionsTab({ isAdmin }: { isAdmin: boolean }) {
  const { data: list = [], isLoading } = useAllSuggestions();
  const decide = useDecideSuggestion();
  const [viewingUser, setViewingUser] = useState<string | null>(null);

  const onboardingList = useMemo(() => 
    (list as any[]).filter(s => s.author === "Library Onboarding" || s.note?.includes("[NEW LIBRARY ONBOARDING SUGGESTION]")),
    [list]
  );
  const bookSuggestions = useMemo(() => 
    (list as any[]).filter(s => s.author !== "Library Onboarding" && !s.note?.includes("[NEW LIBRARY ONBOARDING SUGGESTION]")),
    [list]
  );
  const visibleSuggestions = isAdmin ? (list as any[]) : bookSuggestions;

  const userIds = Array.from(new Set(visibleSuggestions.map((s) => s.user_id).filter(Boolean)));
  const { data: readers = {} } = useQuery({
    queryKey: ["suggestion-readers", userIds.sort().join(",")],
    enabled: userIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const [{ data: profs }, { data: rents }] = await Promise.all([
        supabase.rpc("staff_users_by_ids" as any, { _ids: userIds }),
        supabase.from("rentals").select("user_id").in("user_id", userIds).is("returned_at", null),
      ]);
      const counts: Record<string, number> = {};
      (rents ?? []).forEach((r: any) => { counts[r.user_id] = (counts[r.user_id] ?? 0) + 1; });
      const map: Record<string, { name: string; active: number }> = {};
      (profs ?? []).forEach((p: any) => {
        map[p.user_id] = { name: p.display_name ?? (p.email ? p.email.split("@")[0] : "Reader"), active: counts[p.user_id] ?? 0 };
      });
      return map;
    },
  });

  if (isLoading) return <BookLoaderPanel label="Loading…" className="min-h-[160px]" />;

  const STATUS: Record<string, string> = {
    pending: "bg-amber-500/15 text-amber-300",
    approved: "bg-emerald-500/15 text-emerald-300",
    rejected: "bg-rose-500/15 text-rose-300",
    available: "bg-primary/15 text-primary",
  };

  const renderSuggestionList = (items: any[], title: string) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{title} ({items.length})</h3>
      </div>
      {items.length === 0 ? (
        <p className="glass-card rounded-2xl p-6 text-center text-xs text-muted-foreground">No items in this category.</p>
      ) : (
        items.map((s) => (
          <div key={s.id} className="glass-card rounded-xl p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold">{s.title}</h3>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${STATUS[s.status ?? "pending"] ?? STATUS.pending}`}>
                  {s.status ?? "pending"}
                </span>
                <span className="text-xs text-muted-foreground">{formatDMY(s.created_at)}</span>
              </div>
            </div>
            {s.author && s.author !== "Library Onboarding" && <p className="text-xs text-muted-foreground">by {s.author}</p>}
            {s.note && (
              <div className="mt-1 whitespace-pre-wrap text-sm text-foreground/80">
                {s.note}
              </div>
            )}
            {s.decision_note && (
              <p className="mt-1 rounded-md bg-surface/60 px-2 py-1 text-xs text-muted-foreground">Librarian note: {s.decision_note}</p>
            )}
            {(readers as any)[s.user_id] && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Reader: <span className="text-foreground/80">{(readers as any)[s.user_id].name}</span>
                {" · "}{(readers as any)[s.user_id].active} active rental{(readers as any)[s.user_id].active === 1 ? "" : "s"}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button onClick={() => setViewingUser(s.user_id)} className="cursor-pointer text-[11px] text-primary hover:underline">View reader →</button>
              {(s.status ?? "pending") === "pending" && (
                <div className="flex gap-2">
                  <button 
                    onClick={() => decide.mutate({ id: s.id, decision: "approved" })}
                    className="cursor-pointer rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                  >
                    Approve
                  </button>
                  <button 
                    onClick={() => decide.mutate({ id: s.id, decision: "rejected" })}
                    className="cursor-pointer rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/30"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="flex justify-end gap-2">
        <button
          onClick={() => exportCsv({ filename: `suggestions-${Date.now()}.csv`, columns: [{ header: "Title", get: (r: any) => r.title }, { header: "Note", get: (r: any) => r.note }], rows: visibleSuggestions })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs hover:bg-surface-elevated"
        ><FileDown className="h-3.5 w-3.5" /> CSV</button>
      </div>
      
      {isAdmin && renderSuggestionList(onboardingList, "Library Onboarding Requests")}
      {isAdmin && <hr className="border-border/30" />}
      {renderSuggestionList(bookSuggestions, "Book Suggestions")}
      
      {viewingUser && <UserDashboardModal userId={viewingUser} onClose={() => setViewingUser(null)} />}
    </div>
  );
}

// ===== LIBRARIES (admin) =====
function LibrariesTab() {
  const { data: libs = [], isLoading } = useAdminLibraries();
  const { data: counts = {} } = useLibraryBookCounts();
  const create = useCreateLibrary();
  const update = useUpdateLibrary();
  const del = useDeleteLibrary();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [nameMl, setNameMl] = useState("");
  const [location, setLocation] = useState("");
  const [regNo, setRegNo] = useState("");
  const [editingReg, setEditingReg] = useState<string | null>(null);
  const [regDraft, setRegDraft] = useState("");

  const totalBooks = Object.values(counts as Record<string, number>).reduce((a, b) => a + b, 0);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{libs.length} branches · {totalBooks.toLocaleString()} books total{(counts.__unassigned ?? 0) > 0 && ` · ${(counts.__unassigned as number).toLocaleString()} unassigned`}</p>
        <div className="flex items-center gap-2">
          <button
            onClick={() => exportCsv({
              filename: `libraries-${Date.now()}.csv`,
              columns: [
                { header: "Name", get: (l: any) => l.name },
                { header: "Name (ML)", get: (l: any) => l.name_ml ?? "" },
                { header: "Slug", get: (l: any) => l.slug },
                { header: "Location", get: (l: any) => l.location ?? "" },
                { header: "Books", get: (l: any) => (counts[l.id] ?? 0) },
                { header: "Registration", get: (l: any) => l.registration_number ?? "" },
                { header: "Default", get: (l: any) => l.is_default ? "Yes" : "No" },
                { header: "Created", get: (l: any) => formatDMY(l.created_at) },
              ],
              rows: libs as any[]
            })}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs hover:bg-surface-elevated"
          ><FileDown className="h-3.5 w-3.5" /> CSV</button>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-accent px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Add library
          </button>
        </div>
      </div>

      {isLoading ? (
        <BookLoaderPanel label="Loading…" className="min-h-[160px]" />
      ) : (
        <div className="space-y-2">
          {libs.map((lib) => (
            <div key={lib.id} className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="font-semibold">{lib.name}</h3>
                  {lib.is_default && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-primary">Default</span>}
                  {(lib as any).is_hidden && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">Hidden from users</span>}
                </div>
                {lib.name_ml && <p className="font-mal text-xs text-accent">{lib.name_ml}</p>}
                <p className="mt-0.5 text-[11px] text-muted-foreground">slug: <code>{lib.slug}</code>{lib.location && ` · ${lib.location}`} · <span className="font-semibold text-primary">{(counts[lib.id] ?? 0).toLocaleString()} books</span></p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-muted-foreground">Reg. no:</span>
                  {editingReg === lib.id ? (
                    <>
                      <input
                        value={regDraft}
                        onChange={(e) => setRegDraft(e.target.value)}
                        placeholder="e.g. KL/KNR/1234"
                        className="w-40 rounded-md border border-border bg-background/50 px-2 py-1 text-[11px]"
                      />
                      <button
                        onClick={() => update.mutate(
                          { id: lib.id, patch: { registration_number: regDraft.trim() || null } as any },
                          { onSuccess: () => setEditingReg(null) },
                        )}
                        className="cursor-pointer rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground"
                      >
                        Save
                      </button>
                      <button onClick={() => setEditingReg(null)} className="cursor-pointer rounded-md border border-border px-2 py-1 text-[11px]">Cancel</button>
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-foreground">{(lib as any).registration_number || "—"}</span>
                      <button
                        onClick={() => { setEditingReg(lib.id); setRegDraft((lib as any).registration_number ?? ""); }}
                        className="cursor-pointer rounded-md border border-border px-2 py-0.5 text-[10px] hover:bg-surface-elevated"
                      >
                        {(lib as any).registration_number ? "Edit" : "Add"}
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                {!lib.is_default && (
                  <button
                    onClick={() => update.mutate({ id: lib.id, patch: { is_default: true } })}
                    className="cursor-pointer rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-surface-elevated"
                  >
                    Make default
                  </button>
                )}
                <button
                  onClick={() => update.mutate({ id: lib.id, patch: { is_hidden: !(lib as any).is_hidden } as any })}
                  title={(lib as any).is_hidden ? "Show this library to users" : "Hide this library from users"}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-surface-elevated"
                >
                  {(lib as any).is_hidden ? <><Eye className="h-3 w-3" /> Show</> : <><EyeOff className="h-3 w-3" /> Hide</>}
                </button>
                <button
                  onClick={() => { if (confirm(`Remove "${lib.name}"?`)) del.mutate(lib.id); }}
                  className="cursor-pointer rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur" onClick={() => setAdding(false)}>
          <div onClick={(e) => e.stopPropagation()} className="glass-card w-full max-w-md rounded-2xl p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Add library</h2>
              <button onClick={() => setAdding(false)} className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (English)" className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" />
              <input value={nameMl} onChange={(e) => setNameMl(e.target.value)} placeholder="Name (Malayalam)" className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm font-mal" />
              <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Slug (e.g. naduvil)" className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" />
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" />
              <input value={regNo} onChange={(e) => setRegNo(e.target.value)} placeholder="Registration number (e.g. KL/KNR/1234)" className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setAdding(false)} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">Cancel</button>
              <button
                disabled={create.isPending || !name.trim() || !slug.trim()}
                onClick={() => create.mutate(
                  { name, slug: slug.trim().toLowerCase(), name_ml: nameMl, location, registration_number: regNo },
                  { onSuccess: () => { setAdding(false); setName(""); setSlug(""); setNameMl(""); setLocation(""); setRegNo(""); } },
                )}
                className="cursor-pointer rounded-lg bg-gradient-to-r from-primary to-accent px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {create.isPending ? "Adding…" : "Add"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== ROLE MANAGEMENT (admin) =====
function StaffRolesTab() {
  const { data: list = [], isLoading } = useStaffRoles();
  const { data: libraries = [] } = useAdminLibraries();
  const setRole = useSetUserRole();
  const grantForLib = useGrantLibrarianForLibrary();
  const revokeForLib = useRevokeLibrarianForLibrary();
  const [email, setEmail] = useState("");
  const [role, setRoleValue] = useState<"admin" | "librarian">("librarian");
  const [libraryId, setLibraryId] = useState<string>("");

  const submit = () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) return;
    if (role === "librarian") {
      if (!libraryId) {
        toast.error("Pick a library for the Library Admin");
        return;
      }
      grantForLib.mutate({ email: cleanEmail, libraryId }, { onSuccess: () => { setEmail(""); } });
    } else {
      setRole.mutate({ email: cleanEmail, role: "admin", enabled: true }, { onSuccess: () => setEmail("") });
    }
  };

  return (
    <div>
      <LibrarianTabVisibilityCard />

      <div className="glass-card mb-4 rounded-xl p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Mail className="h-4 w-4 text-accent" /> Grant staff access by email
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          The user must have signed in at least once. <span className="font-semibold text-foreground">Admins</span> manage every library and grant staff. <span className="font-semibold text-foreground">Library Admins</span> are scoped to a single library — pick which one when granting access. Only Admins can grant either role.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="user@example.com"
            className="flex-1 min-w-[200px] rounded-lg border border-border bg-background/50 px-3 py-2 text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRoleValue(e.target.value as "admin" | "librarian")}
            className="rounded-lg border border-border bg-background/50 px-3 py-2 text-sm"
          >
            <option value="librarian">Library Admin</option>
            <option value="admin">Admin</option>
          </select>
          {role === "librarian" && (
            <select
              value={libraryId}
              onChange={(e) => setLibraryId(e.target.value)}
              className="rounded-lg border border-border bg-background/50 px-3 py-2 text-sm"
            >
              <option value="">Select library…</option>
              {libraries.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={setRole.isPending || grantForLib.isPending || !email.trim() || (role === "librarian" && !libraryId)}
            onClick={submit}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-gradient-to-r from-primary to-accent px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Grant
          </button>
        </div>
      </div>

      {isLoading ? (
        <BookLoaderPanel label="Loading staff…" className="min-h-[160px]" />
      ) : list.length === 0 ? (
        <div className="glass-card flex flex-col items-center justify-center rounded-2xl p-12 text-center">
          <Shield className="mb-4 h-12 w-12 text-muted-foreground/30" />
          <h3 className="text-lg font-semibold">No staff roles found</h3>
          <p className="max-w-xs text-sm text-muted-foreground">
            Use the form above to grant Admin or Library Admin access to users by their email address.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {list.map((l) => {
            const labelFor = (r: string) => (r === "admin" ? "Admin" : r === "librarian" ? "Library Admin" : r);
            const isLibrarian = l.roles.includes("librarian");
            const isAdminRole = l.roles.includes("admin");
            // Library scopes attached to this librarian (filtering nulls = global)
            const scopedLibs = l.libraries.filter((lib) => lib.id);
            // Libraries this user is NOT yet a librarian for — candidates to add
            const remaining = libraries.filter((lib) => !scopedLibs.some((s) => s.id === lib.id));
            return (
              <div key={l.user_id} className="glass-card flex flex-col gap-3 rounded-xl p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{l.display_name ?? l.email}</div>
                    <div className="text-xs text-muted-foreground">{l.email}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {l.roles.map((r) => (
                        <span key={r} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${r === "admin" ? "bg-amber-500/20 text-amber-300" : r === "librarian" ? "bg-primary/15 text-primary" : "bg-surface text-muted-foreground"}`}>
                          {labelFor(r)}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground/70">First granted {formatDMY(l.granted_at)}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isAdminRole && (
                      <button
                        onClick={() => {
                          if (confirm(`Revoke Admin access for ${l.email}?`)) {
                            setRole.mutate({ email: l.email, role: "admin", enabled: false });
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" /> Revoke Admin
                      </button>
                    )}
                    {!isAdminRole && (
                      <button
                        onClick={() => setRole.mutate({ email: l.email, role: "admin", enabled: true })}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-surface-elevated"
                      >
                        <Plus className="h-3 w-3" /> Grant Admin
                      </button>
                    )}
                  </div>
                </div>

                {isLibrarian && (
                  <div className="rounded-lg border border-border/60 bg-surface/30 p-3">
                    <div className="mb-2 text-xs font-semibold text-muted-foreground">Library Admin scopes</div>
                    {scopedLibs.length === 0 ? (
                      <p className="mb-2 text-xs text-amber-300">No library assigned — this librarian cannot access any library's tools.</p>
                    ) : (
                      <div className="mb-2 grid gap-2 sm:grid-cols-2">
                        {scopedLibs.map((lib) => {
                          const full = libraries.find((x) => x.id === lib.id) as any;
                          return (
                            <div key={lib.id!} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg border border-border/60 bg-background/30 p-2.5">
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold">{full?.name ?? lib.name ?? "Library"}</div>
                                {full?.name_ml && <div className="truncate font-mal text-[11px] text-malayalam">{full.name_ml}</div>}
                                {full?.location && (
                                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                                    <Building2 className="h-3 w-3 shrink-0" /> <span className="truncate">{full.location}</span>
                                  </div>
                                )}
                                {full?.registration_number && (
                                  <div className="text-[11px] text-muted-foreground">Reg. no. {full.registration_number}</div>
                                )}
                                <div className="text-[11px] text-muted-foreground/70">Access from {formatDMY(lib.granted_at ?? l.granted_at)}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Remove ${l.email} from ${lib.name ?? "this library"}?`)) {
                                    revokeForLib.mutate({ email: l.email, libraryId: lib.id! });
                                  }
                                }}
                                className="shrink-0 cursor-pointer rounded-md border border-rose-500/40 p-1 text-rose-300 hover:bg-rose-500/10"
                                aria-label="Remove from library"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {remaining.length > 0 && (
                      <AddLibraryScope
                        email={l.email}
                        libraries={remaining.map((lib) => ({ id: lib.id, name: lib.name }))}
                        onAdd={(libId) => grantForLib.mutate({ email: l.email, libraryId: libId })}
                      />
                    )}
                  </div>
                )}

                {!isLibrarian && (
                  <AddLibraryScope
                    email={l.email}
                    libraries={libraries.map((lib) => ({ id: lib.id, name: lib.name }))}
                    onAdd={(libId) => grantForLib.mutate({ email: l.email, libraryId: libId })}
                    label="Grant Library Admin for"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AddLibraryScope({
  email: _email,
  libraries,
  onAdd,
  label = "Add another library",
}: {
  email: string;
  libraries: { id: string; name: string }[];
  onAdd: (libraryId: string) => void;
  label?: string;
}) {
  const [pick, setPick] = useState("");
  if (libraries.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{label}:</span>
      <select
        value={pick}
        onChange={(e) => setPick(e.target.value)}
        className="rounded-lg border border-border bg-background/50 px-2 py-1 text-xs"
      >
        <option value="">Select library…</option>
        {libraries.map((l) => (
          <option key={l.id} value={l.id}>{l.name}</option>
        ))}
      </select>
      <button
        type="button"
        disabled={!pick}
        onClick={() => { if (pick) { onAdd(pick); setPick(""); } }}
        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs hover:bg-surface-elevated disabled:opacity-50"
      >
        <Plus className="h-3 w-3" /> Add
      </button>
    </div>
  );
}

function MembershipEditorRow({ userId, libraryId, libraryName, initialNumber }: { userId: string; libraryId: string; libraryName: string; initialNumber: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initialNumber);
  const [current, setCurrent] = useState(initialNumber);
  const setNum = useStaffSetMembershipNumber();
  useEffect(() => { setCurrent(initialNumber); setValue(initialNumber); }, [initialNumber]);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface/40 px-3 py-2 text-xs">
      <div className="min-w-0">
        <div className="truncate font-medium">{libraryName}</div>
        {!editing && (
          <div className="mt-0.5 text-muted-foreground">
            {current ? <>Member <span className="font-mono text-foreground">#{current}</span></> : <span className="italic">No membership number</span>}
          </div>
        )}
      </div>
      {editing ? (
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. 1042"
            className="w-28 rounded-md border border-border bg-background px-2 py-1 text-xs"
          />
          <button
            disabled={setNum.isPending || !value.trim()}
            onClick={() => setNum.mutate({ userId, libraryId, number: value.trim() }, {
              onSuccess: () => { setCurrent(value.trim()); setEditing(false); },
            })}
            className="rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
          >Save</button>
          <button onClick={() => { setValue(current); setEditing(false); }} className="rounded-md border border-border px-2 py-1 text-[11px]">Cancel</button>
        </div>
      ) : (
        <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-surface-elevated">
          <Pencil className="h-3 w-3" /> {current ? "Edit" : "Add"}
        </button>
      )}
    </div>
  );
}



// ===== USER DASHBOARD MODAL (staff) =====
function UserDashboardModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { data, isLoading } = useStaffUserSummary(userId);
  const { data: history } = useUserRentalHistory(userId);
  const { data: insights } = useReadingInsights(userId);
  const { data: userLibraries = [] } = useQuery({
    queryKey: ["user-libraries", userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("library_memberships")
        .select("library_id, membership_number, joined_at, libraries(name, name_ml, slug)")
        .eq("user_id", userId);
      return (data ?? []) as any[];
    },
  });


  const historyRentals: any[] = (history?.rentals ?? []) as any[];
  const stats = history?.stats ?? {};

  const exportUserRentals = () => {
    const cols = [
      { header: "Book", get: (r: any) => r.book?.title ?? "" },
      { header: "Author", get: (r: any) => r.book?.author ?? "" },
      { header: "Stock #", get: (r: any) => r.book?.shelf_code ?? "" },
      { header: "Genre", get: (r: any) => r.book?.genre ?? "" },
      { header: "Rented", get: (r: any) => formatDMY(r.rented_at) },
      { header: "Due", get: (r: any) => formatDMY(r.due_at) },
      { header: "Returned", get: (r: any) => (r.returned_at ? formatDMY(r.returned_at) : "") },
      { header: "Status", get: (r: any) => r.tracking_status ?? "" },
    ];
    const name = (data?.profile?.display_name ?? data?.email ?? userId).toString().replace(/[^a-z0-9]+/gi, "_").toLowerCase();
    exportCsv({ filename: `rentals-${name}-${Date.now()}.csv`, columns: cols, rows: historyRentals });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass-card max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Reader dashboard</h2>
          <button onClick={onClose} className="cursor-pointer text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        {isLoading || !data ? (
          <BookLoaderPanel label="Loading…" className="min-h-[10rem]" />
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface/40 p-4">
              <div className="grid h-14 w-14 place-items-center rounded-xl bg-gradient-to-br from-primary to-accent text-xl font-bold text-white">
                {(data.profile?.display_name ?? data.email ?? "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{data.profile?.display_name ?? (data.email ? data.email.split("@")[0] : "Reader")}</div>

                <div className="text-xs text-muted-foreground">{data.email}</div>
                {data.profile?.phone && <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Phone className="h-3 w-3" /> {data.profile.phone}</div>}
                {data.profile?.address && <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3 w-3" /> {data.profile.address}</div>}
              </div>
              <button
                onClick={exportUserRentals}
                disabled={historyRentals.length === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-3 py-1.5 text-xs hover:bg-surface-elevated disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5" /> Export rentals CSV
              </button>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Total rentals" value={Number(stats.total ?? historyRentals.length)} />
              <Stat label="Active" value={Number(stats.active ?? (data.active_rentals ?? []).length)} />
              <Stat label="Reviews" value={Number(stats.reviews ?? data.reviews_count ?? 0)} />
              <Stat label="Books read" value={Number(stats.books_read ?? 0)} />
            </div>

            <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Reading" value={Number(insights?.reading ?? 0)} />
              <Stat label="Want to read" value={Number(insights?.want ?? 0)} />
              <Stat label="Favorite genre" value={insights?.favorite_genre ?? "—"} />
              <Stat label="Streak (days)" value={Number(insights?.streak ?? 0)} />
            </div>

            <h3 className="mb-2 text-sm font-semibold">Libraries <span className="text-xs font-normal text-muted-foreground">({userLibraries.length})</span></h3>
            {userLibraries.length === 0 ? (
              <p className="mb-4 rounded-lg bg-surface/40 p-3 text-xs text-muted-foreground">Not enrolled in any library yet.</p>
            ) : (
              <div className="mb-4 space-y-2">
                {userLibraries.map((m: any) => (
                  <MembershipEditorRow
                    key={m.library_id}
                    userId={userId}
                    libraryId={m.library_id}
                    libraryName={m.libraries?.name ?? "Library"}
                    initialNumber={m.membership_number ?? ""}
                  />
                ))}
              </div>
            )}


            <h3 className="mb-2 text-sm font-semibold">Rental history <span className="text-xs font-normal text-muted-foreground">({historyRentals.length})</span></h3>

            {historyRentals.length === 0 ? (
              <p className="rounded-lg bg-surface/40 p-3 text-xs text-muted-foreground">No rentals yet.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {historyRentals.map((r) => (
                  <div key={r.id} className="rounded-lg border border-border/60 bg-surface/30 p-2.5 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="font-medium">{r.book?.title ?? "Book"}</div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${r.returned_at ? "bg-slate-500/15 text-slate-300" : "bg-emerald-500/15 text-emerald-300"}`}>
                        {r.returned_at ? "Returned" : r.tracking_status ?? "Active"}
                      </span>
                    </div>
                    <div className="text-muted-foreground">
                      {r.book?.author ?? ""}{r.book?.shelf_code ? ` · Stock #${r.book.shelf_code}` : ""}
                    </div>
                    <div className="text-muted-foreground">
                      Rented {formatDMY(r.rented_at)} · Due {formatDMY(r.due_at)}
                      {r.returned_at && ` · Returned ${formatDMY(r.returned_at)}`}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(data.waitlist ?? []).length > 0 && (
              <>
                <h3 className="mb-2 mt-4 text-sm font-semibold">On waitlist</h3>
                <div className="space-y-2">
                  {(data.waitlist as any[]).map((w) => (
                    <div key={w.id} className="rounded-lg border border-border/60 bg-surface/30 p-2.5 text-xs">
                      <div className="font-medium">{w.book?.title ?? "Book"}</div>
                      <div className="text-muted-foreground">Joined {formatDMY(w.created_at)}</div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="mt-5 flex justify-end">
              <Link
                to="/u/$id"
                params={{ id: userId }}
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated"
              >
                Open public profile →
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}



// ===== USERS (admin) =====
type UserSortKey = "name" | "email" | "active" | "total" | "joined";

function UsersTab() {
  const { data: users = [], isLoading } = useAdminUsers();
  const setRestriction = useSetUserRestriction();
  const [viewingUser, setViewingUser] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState<UserSortKey>("total");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [showRestrictedOnly, setShowRestrictedOnly] = useState(false);

  const toggleRestriction = (u: any) => {
    const isAdminUser = u.roles?.includes("admin");
    if (isAdminUser && !u.restricted_at) {
      toast.error("Revoke admin role before restricting this user.");
      return;
    }
    if (u.restricted_at) {
      if (!confirm(`Remove restriction on ${u.display_name ?? u.email}?`)) return;
      setRestriction.mutate({ email: u.email, restricted: false });
    } else {
      const reason = prompt(`Restrict ${u.display_name ?? u.email}?\nOptional reason (shown in log):`, "");
      if (reason === null) return;
      setRestriction.mutate({ email: u.email, restricted: true, reason });
    }
  };


  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = needle
      ? users.filter(
          (u) =>
            u.email.toLowerCase().includes(needle) ||
            (u.display_name ?? "").toLowerCase().includes(needle),
        )
      : users.slice();
    if (showRestrictedOnly) list = list.filter((u) => (u as any).restricted_at);
    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      switch (sortKey) {
        case "name":
          return (a.display_name ?? a.email).localeCompare(b.display_name ?? b.email) * dir;
        case "email":
          return a.email.localeCompare(b.email) * dir;
        case "active":
          return (Number(a.active_rentals) - Number(b.active_rentals)) * dir;
        case "total":
          return (Number(a.total_rentals) - Number(b.total_rentals)) * dir;
        case "joined":
          return (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * dir;
      }
    });
    return list;
  }, [users, q, sortKey, sortDir, showRestrictedOnly]);


  const setSort = (k: UserSortKey) => {
    if (k === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(k); setSortDir(k === "name" || k === "email" || k === "joined" ? "asc" : "desc"); }
  };

  const SortH = ({ k, label, className = "" }: { k: UserSortKey; label: string; className?: string }) => {
    const Icon = sortKey !== k ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th className={`px-3 py-2.5 text-left ${className}`}>
        <button onClick={() => setSort(k)} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
          {label} <Icon className="h-3 w-3" />
        </button>
      </th>
    );
  };

  if (isLoading) return <BookLoaderPanel label="Loading…" className="min-h-[160px]" />;

  const restrictedCount = users.filter((u: any) => u.restricted_at).length;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-border bg-surface/50 px-4 py-2.5">
          <SearchIcon className="h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name or email…"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        <button
          onClick={() => setShowRestrictedOnly((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${showRestrictedOnly ? "border-red-500/50 bg-red-500/10 text-red-300" : "border-border bg-surface/50 text-muted-foreground hover:text-foreground"}`}
        >
          <Ban className="h-3.5 w-3.5" />
          Restricted only ({restrictedCount})
        </button>
        <p className="text-xs text-muted-foreground">{users.length.toLocaleString()} total · sorted by {sortKey} {sortDir === "asc" ? "↑" : "↓"}</p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="mobile-stack w-full text-sm">
          <thead className="sticky top-0 z-10 bg-surface text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <SortH k="name" label="Member" />
              <SortH k="email" label="Email" />
              <th className="px-3 py-2.5 text-left">Roles</th>
              <SortH k="active" label="Active" />
              <SortH k="total" label="Total rentals" />
              <SortH k="joined" label="Joined" />
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u: any) => {
              const isRestricted = !!u.restricted_at;
              return (
                <tr key={u.user_id} className={`border-t border-border/40 hover:bg-surface/40 ${isRestricted ? "bg-red-500/5" : ""}`}>
                  <td className="px-3 py-2 font-medium">
                    <div className="flex items-center gap-2">
                      <span>{u.display_name ?? u.email.split("@")[0]}</span>
                      {isRestricted && (
                        <span
                          title={u.restricted_reason || "Restricted by an admin"}
                          className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-300"
                        >
                          <Ban className="h-3 w-3" /> Restricted
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{u.email}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {u.roles.length === 0 ? (
                        <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] text-muted-foreground">reader</span>
                      ) : (
                        u.roles.map((r: string) => (
                          <span key={r} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${r === "admin" ? "bg-amber-500/20 text-amber-300" : r === "librarian" ? "bg-primary/15 text-primary" : "bg-surface text-muted-foreground"}`}>
                            {r === "admin" ? "Admin" : r === "librarian" ? "Library Admin" : r}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {Number(u.active_rentals) > 0 ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">{u.active_rentals}</span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{u.total_rentals}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{formatDMY(u.created_at)}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => toggleRestriction(u)}
                        disabled={setRestriction.isPending}
                        title={isRestricted ? "Remove restriction" : "Restrict this user"}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold disabled:opacity-50 ${isRestricted ? "border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10" : "border-red-500/40 text-red-300 hover:bg-red-500/10"}`}
                      >
                        {isRestricted ? <><ShieldCheck className="h-3 w-3" /> Unrestrict</> : <><Ban className="h-3 w-3" /> Restrict</>}
                      </button>
                      <button
                        onClick={() => setViewingUser(u.user_id)}
                        className="cursor-pointer rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-elevated"
                      >
                        Open
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {viewingUser && <UserDashboardModal userId={viewingUser} onClose={() => setViewingUser(null)} />}
    </div>
  );
}





// ===== MEMBERS (library-admin view, scoped to their library) =====
function LibrarianMembersTab() {
  const scope = useMyLibraryScope();
  const { libraries, selectedId } = useLibrary();
  const scopedLibs = useMemo(
    () => libraries.filter((l) => (scope ?? []).includes(l.id)),
    [libraries, scope],
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (activeId && scopedLibs.some((l) => l.id === activeId)) return;
    if (selectedId && scopedLibs.some((l) => l.id === selectedId)) setActiveId(selectedId);
    else if (scopedLibs.length > 0) setActiveId(scopedLibs[0].id);
    else setActiveId(null);
  }, [selectedId, scopedLibs, activeId]);
  const { data: members = [], isLoading } = useLibraryMembers(activeId ?? undefined);
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return members;
    return members.filter(
      (m: any) =>
        (m.display_name ?? "").toLowerCase().includes(needle) ||
        (m.email ?? "").toLowerCase().includes(needle) ||
        (m.membership_number ?? "").toLowerCase().includes(needle) ||
        (m.phone ?? "").toLowerCase().includes(needle),
    );
  }, [members, q]);

  if (scopedLibs.length === 0) {
    return (
      <p className="glass-card rounded-2xl p-8 text-center text-sm text-muted-foreground">
        No library assigned to your account yet.
      </p>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {scopedLibs.length > 1 && (
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface/40 p-1.5">
            {scopedLibs.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setActiveId(l.id)}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium ${activeId === l.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {l.name}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-border bg-surface/50 px-4 py-2.5">
          <SearchIcon className="h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email, phone, or membership #…"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        <p className="text-xs text-muted-foreground">{members.length.toLocaleString()} members</p>
      </div>

      {isLoading ? (
        <BookLoaderPanel label="Loading members…" className="min-h-[160px]" />
      ) : filtered.length === 0 ? (
        <div className="glass-card flex flex-col items-center justify-center rounded-2xl p-12 text-center">
          <Users className="mb-4 h-12 w-12 text-muted-foreground/30" />
          <h3 className="text-lg font-semibold">No members match</h3>
          <p className="max-w-xs text-sm text-muted-foreground">
            {q ? "Try a different search term." : "No members have joined this library yet."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="mobile-stack w-full text-sm">
            <thead className="sticky top-0 z-10 bg-surface text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 text-left">Member</th>
                <th className="px-3 py-2.5 text-left">Email</th>
                <th className="px-3 py-2.5 text-left">Phone</th>
                <th className="px-3 py-2.5 text-left">Membership #</th>
                <th className="px-3 py-2.5 text-left">Roles</th>
                <th className="px-3 py-2.5 text-left">Rentals</th>

                <th className="px-3 py-2.5 text-left">Last rental</th>
                <th className="px-3 py-2.5 text-left">Joined</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m: any) => (
                <tr key={m.user_id} className="border-t border-border/40 hover:bg-surface/40">
                  <td className="px-3 py-2 font-medium">{m.display_name ?? m.email?.split("@")[0] ?? "—"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{m.email ?? "—"}</td>
                  <td className="px-3 py-2 text-xs">{m.phone ?? "—"}</td>
                  <td className="px-3 py-2 text-xs"><InlineMembershipCell userId={m.user_id} libraryId={activeId!} initialNumber={m.membership_number ?? ""} /></td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {(m.roles || ["reader"]).map((r: string) => (
                        <span key={r} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${r === "admin" ? "bg-amber-500/20 text-amber-300" : r === "librarian" ? "bg-primary/15 text-primary" : "bg-surface text-muted-foreground"}`}>
                          {r === "admin" ? "Admin" : r === "librarian" ? "Library Admin" : "Reader"}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs">{Number(m.rental_count ?? 0)}</td>

                  <td className="px-3 py-2 text-xs text-muted-foreground">{m.last_rental ? formatDMY(m.last_rental) : "—"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{m.joined_at ? formatDMY(m.joined_at) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function InlineMembershipCell({ userId, libraryId, initialNumber }: { userId: string; libraryId: string; initialNumber: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initialNumber);
  const [current, setCurrent] = useState(initialNumber);
  const setNum = useStaffSetMembershipNumber();
  useEffect(() => { setCurrent(initialNumber); setValue(initialNumber); }, [initialNumber]);
  if (editing) {
    return (
      <span className="inline-flex items-center gap-1">
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="e.g. 1042"
          className="w-24 rounded-md border border-border bg-background px-2 py-1 text-xs"
        />
        <button
          disabled={setNum.isPending}
          onClick={() => setNum.mutate({ userId, libraryId, number: value.trim() }, {
            onSuccess: () => { setCurrent(value.trim()); setEditing(false); },
          })}
          className="rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
        >Save</button>
        <button onClick={() => { setValue(current); setEditing(false); }} className="rounded-md border border-border px-2 py-1 text-[11px]">Cancel</button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      {current ? <span className="font-mono">#{current}</span> : <span className="italic text-muted-foreground">—</span>}
      <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[10px] hover:bg-surface-elevated">
        <Pencil className="h-2.5 w-2.5" /> {current ? "Edit" : "Add"}
      </button>
    </span>
  );
}




// ===== ACTIVITY LOG (admin) =====
const ACTION_STYLE: Record<string, { label: string; cls: string }> = {
  rental_created: { label: "Rented", cls: "bg-emerald-500/15 text-emerald-300" },
  rental_returned: { label: "Returned", cls: "bg-blue-500/15 text-blue-300" },
  rental_cancelled: { label: "Cancelled", cls: "bg-rose-500/15 text-rose-300" },
  rental_status: { label: "Tracking", cls: "bg-slate-500/15 text-slate-300" },
  fine_charged: { label: "Return note", cls: "bg-slate-500/15 text-slate-300" },
  suggestion_decided: { label: "Suggestion", cls: "bg-accent/15 text-accent" },
  waitlist_joined: { label: "Waitlisted", cls: "bg-amber-500/15 text-amber-300" },
  waitlist_cancelled: { label: "Wait cancel", cls: "bg-rose-500/15 text-rose-300" },
  waitlist_assigned: { label: "Wait → rented", cls: "bg-violet-500/15 text-violet-300" },
  role_granted: { label: "Role +", cls: "bg-primary/15 text-primary" },
  role_revoked: { label: "Role −", cls: "bg-rose-500/15 text-rose-300" },
  book_created: { label: "Book +", cls: "bg-emerald-500/15 text-emerald-300" },
  book_updated: { label: "Book ✎", cls: "bg-slate-500/15 text-slate-300" },
  book_deleted: { label: "Book −", cls: "bg-rose-500/15 text-rose-300" },
};

function ActivityLogTab() {
  const { data: log = [], isLoading } = useTransactionLog(300);
  const [filter, setFilter] = useState<string>("all");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const ACTIONS = ["all", ...Object.keys(ACTION_STYLE)];
  const filtered = filter === "all" ? log : log.filter((l) => l.action === filter);
  const shown = [...filtered].sort((a, b) => (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * (sortDir === "asc" ? 1 : -1));

  const exportColumns = [
    { header: "When", get: (r: any) => new Date(r.created_at).toLocaleString() },
    { header: "Action", get: (r: any) => ACTION_STYLE[r.action]?.label ?? r.action },
    { header: "User", get: (r: any) => r.subject_user_name ?? r.actor_name ?? "system" },
    { header: "Book", get: (r: any) => r.book_title ?? "" },
    { header: "Details", get: (r: any) => r.metadata ? Object.entries(r.metadata).map(([k, v]) => `${k}: ${v}`).join("; ") : "" },
  ];

  if (isLoading) return <BookLoaderPanel label="Loading…" className="min-h-[160px]" />;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface/40 p-1.5">
          {ACTIONS.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setFilter(a)}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium ${filter === a ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {a === "all" ? "All" : ACTION_STYLE[a]?.label ?? a}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={() => exportCsv({ filename: `activity-${Date.now()}.csv`, columns: exportColumns, rows: shown })} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs hover:bg-surface-elevated"><FileDown className="h-3.5 w-3.5" /> CSV</button>
          <button onClick={() => exportPdf({ filename: `activity-${Date.now()}.pdf`, title: "Activity log", subtitle: `${shown.length} rows · filter: ${filter}`, columns: exportColumns, rows: shown })} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-2.5 py-1.5 text-xs hover:bg-surface-elevated"><FileText className="h-3.5 w-3.5" /> PDF</button>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="glass-card rounded-2xl p-8 text-center text-sm text-muted-foreground">No activity yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="mobile-stack w-full text-sm">
            <thead className="sticky top-0 z-10 bg-surface text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 text-left">
                  <button onClick={() => setSortDir((d) => d === "asc" ? "desc" : "asc")} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
                    When {sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-left">Action</th>
                <th className="px-3 py-2.5 text-left">User</th>
                <th className="px-3 py-2.5 text-left">Book</th>
                <th className="px-3 py-2.5 text-left">Details</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const style = ACTION_STYLE[row.action] ?? { label: row.action, cls: "bg-surface text-muted-foreground" };
                const dt = new Date(row.created_at);
                return (
                  <tr key={row.id} className="border-t border-border/40 hover:bg-surface/40">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                      {formatDMY(dt)} <span className="text-foreground/60">{dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </td>
                    <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${style.cls}`}>{style.label}</span></td>
                    <td className="px-3 py-2 text-xs font-medium">{row.subject_user_name ?? row.actor_name ?? "system"}</td>
                    <td className="px-3 py-2 text-xs">
                      {row.book_id ? (
                        <Link to="/books/$id" params={{ id: row.book_id }} className="cursor-pointer hover:text-primary">{row.book_title ?? "Book"}</Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-muted-foreground">
                      {row.metadata && Object.keys(row.metadata).length > 0
                        ? Object.entries(row.metadata).filter(([k]) => k !== "fine" && k !== "price_paid").map(([k, v]) => `${k}: ${String(v)}`).join(" · ")
                        : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ===== REALTIME STAFF TOASTS + LIVE CACHE INVALIDATION =====
function RealtimeStaffToasts({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const bumpDashboard = () => {
      qc.invalidateQueries({ queryKey: ["admin-rentals"] });
      qc.invalidateQueries({ queryKey: ["admin-waitlist"] });
      qc.invalidateQueries({ queryKey: ["admin-overview-books"] });
      qc.invalidateQueries({ queryKey: ["admin-overview-rentals"] });
      qc.invalidateQueries({ queryKey: ["admin-overview-waitlist"] });
      qc.invalidateQueries({ queryKey: ["admin-overview-requests"] });
      qc.invalidateQueries({ queryKey: ["admin-reservations"] });
      qc.invalidateQueries({ queryKey: ["library-members"] });
      qc.invalidateQueries({ queryKey: ["admin-books"] });
    };
    const ch = supabase
      .channel("staff-activity")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "transaction_log" }, (payload) => {
        const row = payload.new as any;
        const style = ACTION_STYLE[row.action];
        toast(`${style?.label ?? row.action} · ${row.subject_user_name ?? row.actor_name ?? ""}`, {
          description: row.book_title ?? undefined,
        });
        qc.invalidateQueries({ queryKey: ["admin-transaction-log"] });
        bumpDashboard();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rentals" }, (payload) => {
        const newRow = payload.new as any;
        if (payload.eventType === "INSERT" && newRow?.tracking_status === "requested") {
          toast("New rental request", { description: "A reader just requested a book." });
        }
        bumpDashboard();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "waitlist" }, bumpDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "books" }, () => {
        qc.invalidateQueries({ queryKey: ["admin-overview-books"] });
        qc.invalidateQueries({ queryKey: ["admin-books"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [enabled, qc]);
  return null;
}


// ===== ADD MEMBER DIALOG =====
function AddMemberDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim()) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("librarian_add_member", {
      _email: email.trim(),
      _display_name: displayName.trim() || undefined,
      _phone: phone.trim() || undefined,
      _address: address.trim() || undefined,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    const r = data as any;
    if (!r?.ok) { toast.error(r?.error ?? "Could not add member"); return; }
    toast.success("Member added");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div className="glass-card w-full max-w-md rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">Add member</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">The person must sign in once with this email before you can attach them.</p>
        <div className="space-y-3">
          <input type="email" placeholder="Email *" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm" />
          <input placeholder="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm" />
          <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm" />
          <textarea placeholder="Address" value={address} onChange={(e) => setAddress(e.target.value)} rows={2} className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm" />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="cursor-pointer rounded-lg px-4 py-2 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
          <button onClick={submit} disabled={busy || !email.trim()} className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy ? "Adding…" : "Add member"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== REPORTS =====
// One hub tab that lets staff download filtered CSV/PDF reports for all four datasets.
function ReportsTab() {
  const { data: rentals = [] } = useAllRentals();
  const { data: books = [] } = useQuery({ queryKey: ["books"], queryFn: fetchBooks });
  const { data: suggestions = [] } = useAllSuggestions();
  const { data: users = [] } = useAdminUsers();
  const { selectedId } = useLibrary();
  const scope = useMyLibraryScope();
  // Librarians can only pull reports for a library they actually manage.
  // If they picked another library in the switcher, clamp back to their scope.
  const reportLibraryId = scope === null
    ? selectedId
    : (selectedId && scope.includes(selectedId) ? selectedId : (scope[0] ?? null));
  const { data: topReaders = [] } = useQuery({
    queryKey: ["top-readers", reportLibraryId ?? "all"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("library_top_readers" as any, { _library_id: reportLibraryId, _limit: 200 });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const [from, setFrom] = useState<string>(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 3); return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState<string>(() => new Date().toISOString().slice(0, 10));

  const fromTs = new Date(from + "T00:00:00Z").getTime();
  const toTs = new Date(to + "T23:59:59Z").getTime();

  const rentalRows = useMemo(() => (rentals as any[]).filter((r) => {
    const t = new Date(r.rented_at ?? 0).getTime();
    return t >= fromTs && t <= toTs;
  }), [rentals, fromTs, toTs]);
  const suggestionRows = useMemo(() => (suggestions as any[]).filter((s) => {
    const t = new Date(s.created_at ?? 0).getTime();
    return t >= fromTs && t <= toTs;
  }), [suggestions, fromTs, toTs]);

  const rentalCols = [
    { header: "Member", get: (r: any) => r.member_name ?? r.user_id },
    { header: "Phone", get: (r: any) => r.member_phone ?? "" },
    { header: "Book", get: (r: any) => r.books?.title ?? "" },
    { header: "Author", get: (r: any) => r.books?.author ?? "" },
    { header: "Stock #", get: (r: any) => r.books?.shelf_code ?? "" },
    { header: "Rented", get: (r: any) => formatDMY(r.rented_at) },
    { header: "Due", get: (r: any) => formatDMY(r.due_at) },
    { header: "Returned", get: (r: any) => r.returned_at ? formatDMY(r.returned_at) : "" },
    { header: "Status", get: (r: any) => r.tracking_status ?? "" },
  ];
  const bookCols = [
    { header: "Stock #", get: (b: any) => b.shelf_code ?? "" },
    { header: "Title", get: (b: any) => b.title ?? "" },
    { header: "Author", get: (b: any) => b.author ?? "" },
    { header: "Publisher", get: (b: any) => b.publisher ?? "" },
    { header: "Language", get: (b: any) => b.language ?? "" },
    { header: "Genre", get: (b: any) => b.genre ?? "" },
    { header: "Availability", get: (b: any) => b.availability ?? "available" },
  ];
  const suggestionCols = [
    { header: "Title", get: (s: any) => s.title ?? "" },
    { header: "Author", get: (s: any) => s.author ?? "" },
    { header: "Status", get: (s: any) => s.status ?? "pending" },
    { header: "Note", get: (s: any) => s.note ?? "" },
    { header: "Created", get: (s: any) => formatDMY(s.created_at) },
  ];
  const memberCols = [
    { header: "Name", get: (u: any) => u.display_name ?? (u.email?.split("@")[0] ?? "") },
    { header: "Email", get: (u: any) => u.email ?? "" },
    { header: "Active rentals", get: (u: any) => Number(u.active_rentals ?? 0) },
    { header: "Total rentals", get: (u: any) => Number(u.total_rentals ?? 0) },
    { header: "Joined", get: (u: any) => formatDMY(u.created_at) },
  ];
  const topReaderCols = [
    { header: "Reader", get: (u: any) => u.display_name ?? (u.email?.split("@")[0] ?? "") },
    { header: "Email", get: (u: any) => u.email ?? "" },
    { header: "Rentals", get: (u: any) => Number(u.rental_count ?? 0) },
    { header: "Books read", get: (u: any) => Number(u.books_read ?? 0) },
    { header: "Reviews", get: (u: any) => Number(u.reviews_count ?? 0) },
    { header: "Favorite genre", get: (u: any) => u.favorite_genre ?? "" },
  ];

  const Card = ({ title, count, onCsv, onPdf, extra }: { title: string; count: number; onCsv: () => void; onPdf: () => void; extra?: React.ReactNode }) => (
    <div className="glass-card rounded-2xl p-5">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-sm font-bold">{title}</h3>
        <span className="text-xs text-muted-foreground">{count.toLocaleString()} rows</span>
      </div>
      {extra}
      <div className="mt-3 flex gap-2">
        <button onClick={onCsv} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-3 py-1.5 text-xs hover:bg-surface-elevated"><FileDown className="h-3.5 w-3.5" /> CSV</button>
        <button onClick={onPdf} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-3 py-1.5 text-xs hover:bg-surface-elevated"><FileText className="h-3.5 w-3.5" /> PDF</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="glass-card flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">From</div>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cursor-pointer rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm" />
        </div>
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">To</div>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cursor-pointer rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm" />
        </div>
        <p className="ml-auto text-xs text-muted-foreground">Date range filters rentals and suggestions. Books &amp; members export the full current set.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Card
          title="Rentals report"
          count={rentalRows.length}
          onCsv={() => exportCsv({ filename: `rentals-${from}_${to}.csv`, columns: rentalCols, rows: rentalRows })}
          onPdf={() => exportPdf({ filename: `rentals-${from}_${to}.pdf`, title: "Rentals", subtitle: `${from} → ${to} · ${rentalRows.length} rows`, columns: rentalCols, rows: rentalRows })}
        />
        <Card
          title="Suggestions report"
          count={suggestionRows.length}
          onCsv={() => exportCsv({ filename: `suggestions-${from}_${to}.csv`, columns: suggestionCols, rows: suggestionRows })}
          onPdf={() => exportPdf({ filename: `suggestions-${from}_${to}.pdf`, title: "Suggestions", subtitle: `${from} → ${to} · ${suggestionRows.length} rows`, columns: suggestionCols, rows: suggestionRows })}
        />
        <PerUserRentalsCard users={users as any[]} rentals={rentals as any[]} />
        <Card
          title="Books catalogue"
          count={(books as any[]).length}
          onCsv={() => exportCsv({ filename: `books-${Date.now()}.csv`, columns: bookCols, rows: books as any[] })}
          onPdf={() => exportPdf({ filename: `books-${Date.now()}.pdf`, title: "Books catalogue", subtitle: `${(books as any[]).length} books`, columns: bookCols, rows: books as any[] })}
        />
        <Card
          title="Members directory"
          count={(users as any[]).length}
          onCsv={() => exportCsv({ filename: `members-${Date.now()}.csv`, columns: memberCols, rows: users as any[] })}
          onPdf={() => exportPdf({ filename: `members-${Date.now()}.pdf`, title: "Members", subtitle: `${(users as any[]).length} readers`, columns: memberCols, rows: users as any[] })}
        />
        <Card
          title="Top readers"
          count={(topReaders as any[]).length}
          extra={<p className="text-xs text-muted-foreground">Readers ranked by rentals, books read and reviews for this library.</p>}
          onCsv={() => exportCsv({ filename: `top-readers-${Date.now()}.csv`, columns: topReaderCols, rows: topReaders as any[] })}
          onPdf={() => exportPdf({ filename: `top-readers-${Date.now()}.pdf`, title: "Top readers", subtitle: `${(topReaders as any[]).length} readers`, columns: topReaderCols, rows: topReaders as any[] })}
        />
      </div>
    </div>
  );
}

function PerUserRentalsCard({ users, rentals }: { users: any[]; rentals: any[] }) {
  const [uid, setUid] = useState<string>("");
  const scoped = useMemo(() => rentals.filter((r) => r.user_id === uid), [rentals, uid]);
  const selectedUser = users.find((u) => u.user_id === uid);
  const cols = [
    { header: "Book", get: (r: any) => r.books?.title ?? "" },
    { header: "Author", get: (r: any) => r.books?.author ?? "" },
    { header: "Stock #", get: (r: any) => r.books?.shelf_code ?? "" },
    { header: "Genre", get: (r: any) => r.books?.genre ?? "" },
    { header: "Rented", get: (r: any) => formatDMY(r.rented_at) },
    { header: "Due", get: (r: any) => formatDMY(r.due_at) },
    { header: "Returned", get: (r: any) => (r.returned_at ? formatDMY(r.returned_at) : "") },
    { header: "Status", get: (r: any) => r.tracking_status ?? "" },
  ];
  const nameSlug = (selectedUser?.display_name ?? selectedUser?.email ?? "user").toString().replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  const disabled = !uid || scoped.length === 0;
  return (
    <div className="glass-card rounded-2xl p-5">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-sm font-bold">Per-user rentals</h3>
        <span className="text-xs text-muted-foreground">{scoped.length.toLocaleString()} rows</span>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">Pick a member to export just their rental history.</p>
      <select
        value={uid}
        onChange={(e) => setUid(e.target.value)}
        className="w-full cursor-pointer rounded-lg border border-border bg-background/50 px-3 py-2 text-sm"
      >
        <option value="">Select a member…</option>
        {users
          .slice()
          .sort((a, b) => Number(b.total_rentals ?? 0) - Number(a.total_rentals ?? 0))
          .map((u) => (
            <option key={u.user_id} value={u.user_id}>
              {(u.display_name ?? u.email)} — {Number(u.total_rentals ?? 0)} rentals
            </option>
          ))}
      </select>
      <div className="mt-3 flex gap-2">
        <button
          disabled={disabled}
          onClick={() => exportCsv({ filename: `rentals-${nameSlug}-${Date.now()}.csv`, columns: cols, rows: scoped })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-3 py-1.5 text-xs hover:bg-surface-elevated disabled:opacity-50"
        >
          <FileDown className="h-3.5 w-3.5" /> CSV
        </button>
        <button
          disabled={disabled}
          onClick={() => exportPdf({ filename: `rentals-${nameSlug}-${Date.now()}.pdf`, title: `Rentals — ${selectedUser?.display_name ?? selectedUser?.email ?? ""}`, subtitle: `${scoped.length} rentals`, columns: cols, rows: scoped })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface/50 px-3 py-1.5 text-xs hover:bg-surface-elevated disabled:opacity-50"
        >
          <FileText className="h-3.5 w-3.5" /> PDF
        </button>
      </div>
    </div>
  );
}


// ===== LIBRARY PROFILE (activities) =====
function LibraryProfileTab() {
  const { user } = useSession();
  const { data: libs = [] } = useAdminLibraries();
  const [libId, setLibId] = useState<string | null>(null);
  const qc = useQueryClient();

  const activeLibId = libId ?? libs[0]?.id ?? null;

  const { data: posts = [] } = useQuery({
    queryKey: ["library-posts-admin", activeLibId],
    enabled: !!activeLibId,
    queryFn: async () => {
      const { data, error } = await supabase.from("library_posts").select("*").eq("library_id", activeLibId!).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!user || !activeLibId) return;
    if (!title.trim() && !body.trim() && !photo) return;
    setBusy(true);
    let image_url: string | null = null;
    if (photo) {
      const safe = photo.name.toLowerCase().replace(/[^a-z0-9.\-_]+/g, "-");
      const path = `${activeLibId}/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from("library-posts").upload(path, photo, { upsert: false, contentType: photo.type || "image/jpeg" });
      if (upErr) { setBusy(false); toast.error(upErr.message); return; }
      image_url = `library-posts/${path}`;
    }
    const { error } = await supabase.from("library_posts").insert({
      library_id: activeLibId, author_id: user.id,
      title: title.trim() || null, body: body.trim() || null, image_url,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setTitle(""); setBody(""); setPhoto(null);
    toast.success("Posted");
    qc.invalidateQueries({ queryKey: ["library-posts-admin", activeLibId] });
  };

  const activeLib = libs.find((l) => l.id === activeLibId);

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-2xl p-5">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-lg font-bold">Library Profile</h2>
            <p className="text-xs text-muted-foreground">Share activities and photos from your library. Members can like and comment.</p>
          </div>
          {libs.length > 1 && (
            <select
              value={activeLibId ?? ""}
              onChange={(e) => setLibId(e.target.value || null)}
              className="ml-auto rounded-lg border border-border bg-background/50 px-3 py-2 text-sm"
            >
              {libs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
          {activeLib?.slug && (
            <Link to="/libraries/$slug" params={{ slug: activeLib.slug }} className="cursor-pointer rounded-lg border border-border px-3 py-2 text-xs hover:bg-surface-elevated">
              Open public page →
            </Link>
          )}
        </div>

        <div className="space-y-2 rounded-xl border border-border/60 bg-surface/30 p-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What's happening at the library?" rows={3} className="w-full rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" />
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-background/40 px-3 py-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{photo ? photo.name : "Attach photo (optional)"}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex justify-end">
            <button disabled={busy || !activeLibId} onClick={submit} className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
              {busy ? "Posting…" : "Post activity"}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {posts.length === 0 && <p className="text-sm text-muted-foreground">No activity posts yet.</p>}
        {(posts as any[]).map((p) => (
          <div key={p.id} className="glass-card rounded-2xl p-4">
            {p.title && <h3 className="font-manjari mb-1 text-base font-semibold">{p.title}</h3>}
            {p.image_url && <AdminPostImage src={p.image_url} alt={p.title ?? "Library activity"} />}
            {p.body && <p className="font-manjari whitespace-pre-wrap text-sm text-muted-foreground">{p.body}</p>}
            <div className="mt-2 text-[11px] text-muted-foreground">{formatDMY(p.created_at)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminPostImage({ src, alt }: { src: string; alt: string }) {
  const { data: resolved } = useQuery({
    queryKey: ["library-post-image", src],
    queryFn: async () => {
      const path = storageImagePath(src, "library-posts");
      if (!path) return resolveImageUrl(src);
      const { data, error } = await supabase.storage.from("library-posts").createSignedUrl(path, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const loading = !resolved || (loadedSrc !== resolved && failedSrc !== resolved);
  if (resolved && failedSrc === resolved) return null;
  return (
    <div className="relative mb-3 min-h-[8rem] overflow-hidden rounded-xl bg-surface/40">
      {loading && (
        <div className="absolute inset-0 grid place-items-center">
          <BookLoaderPanel label="Loading photo…" className="!min-h-0 !border-0 !bg-transparent" />
        </div>
      )}
      {resolved && (
        <SafeImage src={resolved} alt={alt}
          className={`max-h-80 w-full object-cover transition-opacity duration-300 ${loading ? "opacity-0" : "opacity-100"}`}
          loading="lazy"
          ref={(img: HTMLImageElement | null) => { if (img?.complete && img.naturalWidth > 0 && loadedSrc !== resolved) setLoadedSrc(resolved); }}
          onLoad={() => setLoadedSrc(resolved)}
          onError={() => setFailedSrc(resolved)} />
      )}
    </div>
  );
}

function ReviewsTab() {
  const scope = useMyLibraryScope();
  const scopeKey = scope === null ? "all" : (scope.join(",") || "none");

  const { data: reviews = [], isLoading } = useQuery({
    queryKey: ["admin-reviews", scopeKey],
    staleTime: 30_000,
    queryFn: async () => {
      let q = supabase
        .from("reviews")
        .select("id, rating, body, favorite_quote, created_at, user_id, book_id, books:book_id(id, title, title_ml, author, shelf_code, library_id)")
        .order("created_at", { ascending: false })
        .limit(500);
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data ?? []) as any[];
      if (scope === null) return rows;
      const set = new Set(scope);
      return rows.filter((r) => r.books?.library_id && set.has(r.books.library_id));
    },
  });

  const userIds = useMemo(() => {
    const s = new Set<string>();
    for (const r of reviews as any[]) if (r.user_id) s.add(r.user_id);
    return [...s];
  }, [reviews]);

  const { data: profileMap = {} } = useQuery({
    queryKey: ["admin-reviews-profiles", userIds.join(",")],
    enabled: userIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_users_by_ids" as any, { _ids: userIds });
      if (error) throw error;
      const map: Record<string, { display_name: string | null; email: string | null }> = {};
      for (const p of (data ?? []) as any[]) map[p.user_id] = { display_name: p.display_name ?? (p.email ? p.email.split("@")[0] : null), email: p.email };
      return map;
    },
  });

  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return reviews;
    return (reviews as any[]).filter((r) => {
      const t = `${r.books?.title ?? ""} ${r.books?.title_ml ?? ""} ${r.books?.author ?? ""} ${r.body ?? ""} ${profileMap[r.user_id]?.display_name ?? ""} ${profileMap[r.user_id]?.email ?? ""}`.toLowerCase();
      return t.includes(n);
    });
  }, [reviews, q, profileMap]);

  if (isLoading) return <BookLoaderPanel label="Loading…" className="min-h-[160px]" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search reviews by book, member, or text…"
          className="min-w-64 flex-1 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <span className="text-xs text-muted-foreground">{filtered.length} review{filtered.length === 1 ? "" : "s"}</span>
      </div>
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface/40 p-8 text-center text-sm text-muted-foreground">No reviews yet.</div>
      ) : (
        <ul className="space-y-3">
          {(filtered as any[]).map((r) => {
            const prof = profileMap[r.user_id];
            const name = prof?.display_name ?? prof?.email ?? "Member";
            return (
              <li key={r.id} className="rounded-xl border border-border bg-surface/40 p-4">
                <div className="mb-1 flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold text-sm">{name}</span>
                  <span className="text-xs text-muted-foreground">on</span>
                  <a href={`/books/${r.books?.id}`} className="text-sm font-medium text-primary hover:underline">
                    {r.books?.title ?? "Unknown book"}
                  </a>
                  {r.books?.shelf_code && <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">Stock #{r.books.shelf_code}</span>}
                  <span className="ml-auto flex items-center gap-0.5 text-amber-400">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className={`h-3.5 w-3.5 ${i < (r.rating ?? 0) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
                    ))}
                  </span>
                </div>
                {r.body && <p className="whitespace-pre-wrap text-sm text-foreground/90">{r.body}</p>}
                {r.favorite_quote && <p className="mt-2 border-l-2 border-primary/40 pl-2 text-xs italic text-muted-foreground">"{r.favorite_quote}"</p>}
                <div className="mt-2 text-[10px] text-muted-foreground">{formatDMY(r.created_at)}</div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
