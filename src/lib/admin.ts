import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "./auth";
import { toast } from "sonner";

export type AppRole = "admin" | "librarian" | "reader";

function useMyRoleRows() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["my-role-rows", user?.id],
    staleTime: 5000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("user_roles")
        .select("role, library_id")
        .eq("user_id", user.id);
      // Throw so a failed re-check keeps the roles already loaded instead of locking staff out mid-work.
      if (error) {
        console.error("Error fetching roles:", error);
        throw new Error("Could not check your access.");
      }
      return (data ?? []) as Array<{ role: AppRole; library_id: string | null }>;
    },
  });
}

export function useMyRoles() {
  const q = useMyRoleRows();
  return { ...q, data: (q.data ?? []).map((r) => r.role) };
}

export function useIsStaff() {
  const { data: roles = [] } = useMyRoles();
  return roles.includes("admin") || roles.includes("librarian");
}

export function useIsAdmin() {
  const { data: roles = [] } = useMyRoles();
  return roles.includes("admin");
}

const VIEW_MODE_KEY = "admin:viewMode";
const VIEW_MODE_EVENT = "admin:viewmode-change";
export type AdminViewMode = "admin" | "librarian";

export function getAdminViewMode(): AdminViewMode {
  if (typeof window === "undefined") return "librarian";
  return window.localStorage.getItem(VIEW_MODE_KEY) === "admin" ? "admin" : "librarian";
}

export function setAdminViewMode(mode: AdminViewMode) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(VIEW_MODE_KEY, mode);
  window.dispatchEvent(new Event(VIEW_MODE_EVENT));
}

/** Reactive read of the admin/librarian view switcher. */
export function useAdminViewMode(): AdminViewMode {
  const [mode, setMode] = useState<AdminViewMode>(() => getAdminViewMode());
  useEffect(() => {
    const sync = () => setMode(getAdminViewMode());
    sync();
    window.addEventListener(VIEW_MODE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(VIEW_MODE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return mode;
}

/**
 * Library scope for the signed-in user.
 *  - `null` → full access (admin viewing as admin, OR legacy librarian with no specific library).
 *  - `string[]` → restricted to these library ids only (library admin scope).
 *
 * An admin who switches the header role-switcher to "librarian" is scoped to
 * the libraries they are actually librarian of, so the librarian view never
 * leaks other libraries' data.
 */
export function useMyLibraryScope(): string[] | null {
  const { data: rows = [] } = useMyRoleRows();
  const viewMode = useAdminViewMode();
  try {
    const libRows = rows.filter((r) => r.role === "librarian");
    const libIds = Array.from(new Set(libRows.map((r) => r.library_id).filter(Boolean) as string[]));
    const isAdmin = rows.some((r) => r.role === "admin");

    if (isAdmin) {
      // Viewing as librarian: restrict to their own librarian libraries (if any).
      if (viewMode === "librarian" && libIds.length > 0) return libIds;
      return null;
    }
    if (libRows.length === 0) return [];
    if (libRows.some((r) => r.library_id === null)) return null;
    return libIds;
  } catch (e) {
    console.error("Error computing library scope:", e);
    return [];
  }
}


/**
 * True once the signed-in user's role rows have actually loaded. Scoped admin
 * queries must wait for this: before the rows land `useMyLibraryScope()` looks
 * like "no libraries", which made librarians see an empty overview / no rental
 * requests / no per-library breakdown until a manual refresh.
 */
export function useMyLibraryScopeReady(): boolean {
  const { user } = useSession();
  const { isSuccess } = useMyRoleRows();
  return !!user && isSuccess;
}

/**
 * Scope to use when the user is *viewing as a librarian* (role switcher),
 * ignoring any admin row they may also hold.
 *  - `string[]` → the libraries they are librarian of.
 *  - `null`     → no library-specific librarian row (legacy/global) → all.
 */
export function useMyLibrarianScope(): string[] | null {
  const { data: rows = [] } = useMyRoleRows();
  try {
    const ids = rows
      .filter((r) => r.role === "librarian" && r.library_id)
      .map((r) => r.library_id as string)
      .filter(Boolean);
    if (ids.length === 0) return null;
    return Array.from(new Set(ids));
  } catch (e) {
    console.error("Error computing librarian scope:", e);
    return null;
  }
}



// ===== BOOK MANAGEMENT =====
export function useUpdateBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<{
        title: string;
        title_ml: string | null;
        author: string;
        author_ml: string | null;
        original_author: string | null;
        genre: string;
        genre_ml: string | null;
        shelf_code: string | null;
        rent_price: number;
        publisher: string | null;
        language: string | null;
        pages: number | null;
        published_year: number | null;
        description: string | null;
        cover_url: string | null;
        cover_reviewed_at: string;
      }>;
    }) => {
      const { error } = await supabase.from("books").update(patch as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["books"] });
      qc.invalidateQueries({ queryKey: ["book"] });
      qc.invalidateQueries({ queryKey: ["new-arrivals"] });
      toast.success("Book updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("books").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["books"] });
      qc.invalidateQueries({ queryKey: ["new-arrivals"] });
      toast.success("Book removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useCreateBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (book: {
      title: string;
      author: string;
      genre: string;
      title_ml?: string;
      author_ml?: string;
      original_author?: string;
      genre_ml?: string;
      shelf_code?: string;
      publisher?: string;
      library_id?: string;
      language?: string;
      pages?: number | null;
      published_year?: number | null;
      rent_price?: number;
      description?: string;
      cover_url?: string;
      isbn?: string;
    }) => {
      const row: Record<string, unknown> = {
        title: book.title,
        author: book.author,
        genre: book.genre,
        title_ml: book.title_ml || null,
        author_ml: book.author_ml || null,
        original_author: book.original_author || null,
        genre_ml: book.genre_ml || null,
        shelf_code: book.shelf_code || null,
        publisher: book.publisher || null,
        library_id: book.library_id || null,
        language: book.language || null,
        pages: book.pages ?? null,
        published_year: book.published_year ?? null,
        description: book.description || null,
        cover_url: book.cover_url || null,
        rent_price: book.rent_price ?? 10,
      };
      // A cover staff add with a new book counts as reviewed, so readers can see it.
      if (book.cover_url) row["cover_reviewed_at"] = new Date().toISOString();
      if (book.isbn) row["isbn"] = book.isbn;
      let { error } = await supabase.from("books").insert(row as any);
      // A backend without the isbn column still saves the book.
      if (error && book.isbn && /isbn/i.test(error.message)) {
        delete row["isbn"];
        ({ error } = await supabase.from("books").insert(row as any));
      }
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["books"] });
      qc.invalidateQueries({ queryKey: ["new-arrivals"] });
      toast.success("Book added");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ===== RENTAL MANAGEMENT =====
export function useAllRentals() {
  const scope = useMyLibraryScope();
  const scopeReady = useMyLibraryScopeReady();
  return useQuery({
    enabled: scopeReady,
    queryKey: ["admin-rentals", scope ? scope.join(",") : "all"],
    staleTime: 15 * 60_000,
    gcTime: 24 * 60 * 60_000,

    queryFn: async () => {
      let query = supabase
        .from("rentals")
        .select("*, books!inner(id, title, author, shelf_code, library_id)")
        .order("rented_at", { ascending: false })
        .limit(500);
      // Don't restrict super-admins (scope === null)
      if (scope !== null) {
        query = query.in("books.library_id", scope.length ? scope : ["00000000-0000-0000-0000-000000000000"]);
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const userIds = [...new Set(rows.map((r) => r.user_id))];
      if (userIds.length) {
        const { data: profs } = await supabase.rpc("staff_users_by_ids" as any, { _ids: userIds });
        const map = new Map<string, { display_name: string | null; phone: string | null; email: string | null }>();
        for (const p of (profs ?? []) as any[]) map.set(p.user_id, { display_name: p.display_name, phone: p.phone, email: p.email });
        for (const r of rows) {
          const p = map.get(r.user_id);
          r.member_name = p?.display_name ?? (p?.email ? p.email.split("@")[0] : null);
          r.member_phone = p?.phone ?? null;
          r.member_email = p?.email ?? null;
        }
      }

      return rows;
    },
  });
}


export function useUpdateRentalStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      if (status === "delivered") {
        const { error } = await supabase.rpc("librarian_mark_rented" as any, { _rental_id: id });
        if (error) throw error;
        return;
      }
      const { error } = await supabase
        .from("rentals")
        .update({ tracking_status: status } as any)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-rentals"] });
      qc.invalidateQueries({ queryKey: ["rentals"] });
      toast.success("Tracking updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useMarkReturned() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("librarian_mark_returned" as any, { _rental_id: id });
      if (error) throw error;
      return data as { ok: boolean; error?: string };
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin-rentals"] });
      qc.invalidateQueries({ queryKey: ["rentals"] });
      qc.invalidateQueries({ queryKey: ["admin-waitlist"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Marked returned — next waitlist reader auto-assigned");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDecideSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, decision, note }: { id: string; decision: "approved" | "rejected" | "available"; note?: string }) => {
      const { error } = await supabase.rpc("librarian_decide_suggestion" as any, { _id: id, _decision: decision, _note: note ?? null });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-suggestions"] });
      qc.invalidateQueries({ queryKey: ["suggestions"] });
      toast.success("Suggestion updated — reader notified");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useLibraryMembers(libraryId: string | null | undefined) {
  return useQuery({
    enabled: !!libraryId,
    queryKey: ["library-members", libraryId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("library_members" as any, { _library_id: libraryId });
      if (error) throw error;
      const rows = (data ?? []) as any[];
      if (rows.length === 0) return [];

      // Fetch roles for these users to show in the UI - ensure we get all roles for context
      const userIds = rows.map(r => r.user_id);
      const { data: roleData, error: roleError } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .in("user_id", userIds);

      const roleMap = new Map<string, AppRole[]>();
      if (!roleError && roleData) {
        roleData.forEach(rd => {
          const existing = roleMap.get(rd.user_id) || [];
          const role = rd.role as AppRole;
          if (!existing.includes(role)) {
            roleMap.set(rd.user_id, [...existing, role]);
          }
        });
      }

      rows.forEach(r => {
        const userRoles = roleMap.get(r.user_id) || [];
        // If they have any role in user_roles, show those, otherwise default to reader
        r.roles = userRoles.length > 0 ? userRoles : ["reader"];
      });

      return rows as Array<{ user_id: string; display_name: string; email: string; phone: string | null; rental_count: number; last_rental: string | null; roles: string[] }>;
    },

  });
}

// ===== WAITLIST MANAGEMENT =====
export function useAllWaitlist() {
  const scope = useMyLibraryScope();
  const scopeReady = useMyLibraryScopeReady();
  return useQuery({
    enabled: scopeReady,
    queryKey: ["admin-waitlist", scope ? scope.join(",") : "all"],
    staleTime: 15 * 60_000,
    gcTime: 24 * 60 * 60_000,

    queryFn: async () => {
      let q = supabase
        .from("waitlist")
        .select("*, books!inner(id, title, author, library_id)")
        .order("created_at", { ascending: true })
        .limit(200);
      // Don't restrict super-admins (scope === null)
      if (scope !== null) {
        q = q.in("books.library_id", scope.length ? scope : ["00000000-0000-0000-0000-000000000000"]);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useRemoveWaitlistEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("waitlist").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-waitlist"] });
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      toast.success("Waitlist entry removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ===== SUGGESTIONS MANAGEMENT =====
export function useAllSuggestions() {
  return useQuery({
    queryKey: ["admin-suggestions"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("book_suggestions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ===== LIBRARIES MANAGEMENT =====
export type LibraryRow = {
  id: string;
  slug: string;
  name: string;
  name_ml: string | null;
  location: string | null;
  is_default: boolean;
};

export function useAdminLibraries() {
  const scope = useMyLibraryScope();
  const scopeReady = useMyLibraryScopeReady();
  return useQuery({
    enabled: scopeReady,
    queryKey: ["admin-libraries", scope ? scope.join(",") : "all"],
    staleTime: 30 * 60_000,

    queryFn: async () => {
      let q = supabase.from("libraries").select("*").order("is_default", { ascending: false }).order("name");
      // Don't restrict super-admins (scope === null) so they can see global stats breakdown
      if (scope !== null) q = q.in("id", scope.length ? scope : ["00000000-0000-0000-0000-000000000000"]);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as LibraryRow[];
    },
  });
}


export function useCreateLibrary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (lib: { name: string; slug: string; name_ml?: string; location?: string; registration_number?: string; is_default?: boolean }) => {
      const { error } = await supabase.from("libraries").insert({
        name: lib.name,
        slug: lib.slug,
        name_ml: lib.name_ml || null,
        location: lib.location || null,
        registration_number: lib.registration_number?.trim() || null,
        is_default: !!lib.is_default,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-libraries"] });
      qc.invalidateQueries({ queryKey: ["libraries"] });
      toast.success("Library added");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateLibrary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<LibraryRow> }) => {
      const { error } = await supabase.from("libraries").update(patch as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-libraries"] });
      qc.invalidateQueries({ queryKey: ["libraries"] });
      toast.success("Library updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteLibrary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("libraries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-libraries"] });
      qc.invalidateQueries({ queryKey: ["libraries"] });
      toast.success("Library removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useLibraryBookCounts() {
  return useQuery({
    queryKey: ["admin-library-book-counts"],
    staleTime: 15 * 60_000,
    queryFn: async () => {
      const { data: libs, error: libErr } = await supabase.from("libraries").select("id");
      if (libErr) throw libErr;
      const ids = (libs ?? []).map((l: any) => l.id);
      const counts: Record<string, number> = {};
      await Promise.all(
        ids.map(async (id: string) => {
          const { count } = await supabase.from("books").select("id", { count: "exact", head: true }).eq("library_id", id);
          counts[id] = count ?? 0;
        }),
      );
      const { count: unassigned } = await supabase.from("books").select("id", { count: "exact", head: true }).is("library_id", null);
      counts.__unassigned = unassigned ?? 0;
      return counts;
    },
  });
}

// ===== STAFF ROLE MANAGEMENT =====

export type StaffRoleRow = {
  user_id: string;
  email: string;
  display_name: string | null;
  roles: AppRole[];
  libraries: Array<{ id: string | null; name: string | null; granted_at?: string | null }>;
  granted_at: string;
};

export function useStaffRoles() {
  return useQuery({
    queryKey: ["admin-staff-roles"],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_staff_roles" as any);
      if (error) throw error;
      const map = new Map<string, StaffRoleRow>();
      for (const r of (data ?? []) as any[]) {
        const userId = r.user_id;
        if (!userId) continue;

        const cur = map.get(userId) ?? {
          user_id: userId, 
          email: r.email || "Unknown", 
          display_name: r.display_name,
          roles: [] as AppRole[], 
          libraries: [] as StaffRoleRow["libraries"],
          granted_at: r.granted_at,
        };

        const role = r.role as AppRole;
        if (role && !cur.roles.includes(role)) {
          cur.roles.push(role);
        }

        if (r.library_id && !cur.libraries.some((l) => l.id === r.library_id)) {
          cur.libraries.push({ id: r.library_id, name: r.library_name, granted_at: r.granted_at });
        }
        
        map.set(userId, cur);
      }
      return Array.from(map.values());
    },
  });
}

export function useSetUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, role, enabled }: { email: string; role: "admin" | "librarian"; enabled: boolean }) => {
      const { data, error } = await supabase.rpc("admin_set_user_role" as any, {
        _email: email.trim().toLowerCase(),
        _role: role,
        _enabled: enabled,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res?.ok) throw new Error(res?.error || "Failed to update role");
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["admin-staff-roles"] });
      qc.invalidateQueries({ queryKey: ["admin-librarians"] });
      qc.invalidateQueries({ queryKey: ["my-roles"] });
      toast.success(`${vars.role === "admin" ? "Admin" : "Librarian"} access ${vars.enabled ? "granted" : "revoked"}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useLibrarians() {
  const roles = useStaffRoles();
  return { ...roles, data: (roles.data ?? []).filter((u) => u.roles.includes("librarian")) };
}

export function useGrantLibrarian() {
  const setRole = useSetUserRole();
  return { ...setRole, mutate: (email: string, options?: any) => setRole.mutate({ email, role: "librarian", enabled: true }, options) };
}

export function useRevokeLibrarian() {
  const setRole = useSetUserRole();
  return { ...setRole, mutate: (email: string, options?: any) => setRole.mutate({ email, role: "librarian", enabled: false }, options) };
}

export function useGrantLibrarianForLibrary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, libraryId }: { email: string; libraryId: string }) => {
      const { data, error } = await supabase.rpc("admin_grant_librarian_for_library" as any, {
        _email: email.trim().toLowerCase(),
        _library_id: libraryId,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; library_name?: string };
      if (!res?.ok) throw new Error(res?.error || "Failed to grant access");
      return res;
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin-staff-roles"] });
      qc.invalidateQueries({ queryKey: ["admin-librarians"] });
      qc.invalidateQueries({ queryKey: ["my-roles"] });
      toast.success(`Library Admin access granted${res.library_name ? ` for ${res.library_name}` : ""}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useRevokeLibrarianForLibrary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, libraryId }: { email: string; libraryId: string }) => {
      const { data, error } = await supabase.rpc("admin_revoke_librarian_for_library" as any, {
        _email: email.trim().toLowerCase(),
        _library_id: libraryId,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res?.ok) throw new Error(res?.error || "Failed to revoke access");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-staff-roles"] });
      qc.invalidateQueries({ queryKey: ["admin-librarians"] });
      qc.invalidateQueries({ queryKey: ["my-roles"] });
      toast.success("Library access revoked");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ===== STAFF USER DASHBOARD =====
export function useStaffUserSummary(userId: string | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["staff-user-summary", userId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_user_summary" as any, { _user_id: userId });
      if (error) throw error;
      // Fire-and-forget audit log for staff viewing a member profile.
      supabase.rpc("log_profile_view" as any, { _profile_id: userId, _context: "staff_summary" }).then(() => {}, () => {});
      return data as any;
    },
  });
}

export function useUserRentalHistory(userId: string | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["user-rental-history", userId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("user_rental_history" as any, { _user_id: userId, _library_id: null });
      if (error) throw error;
      return data as any;
    },
  });
}

export function useReadingInsights(userId: string | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["reading-insights-admin", userId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("reading_insights" as any, { _user_id: userId });
      if (error) throw error;
      return data as any;
    },
  });
}

// ===== BULK BOOK UPLOAD =====
export type BookImportRow = {
  title: string;
  author: string;
  genre: string;
  title_ml?: string | null;
  author_ml?: string | null;
  shelf_code?: string | null;
  publisher?: string | null;
  rent_price?: number;
};

export type ImportMode = "append" | "overwrite" | "upsert";

export type BulkImportResult = { inserted: number; updated: number; deleted: number };

export function useBulkImportBooks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rows, libraryId, mode = "append" }: { rows: BookImportRow[]; libraryId: string | null; mode?: ImportMode }): Promise<BulkImportResult> => {
      if (rows.length === 0) throw new Error("No rows to import");
      const payload = rows.map((r) => ({
        title: String(r.title).trim(),
        author: String(r.author).trim(),
        genre: String(r.genre || "നോവൽ").trim(),
        title_ml: r.title_ml?.toString().trim() || null,
        author_ml: r.author_ml?.toString().trim() || null,
        shelf_code: r.shelf_code?.toString().trim() || null,
        publisher: r.publisher?.toString().trim() || null,
        rent_price: Number(r.rent_price) > 0 ? Number(r.rent_price) : 10,
        library_id: libraryId,
      }));

      let inserted = 0;
      let updated = 0;
      let deleted = 0;
      const chunkSize = 200;

      if (mode === "overwrite") {
        const codes = Array.from(new Set(payload.map((p) => p.shelf_code).filter((c): c is string => !!c)));
        for (let i = 0; i < codes.length; i += chunkSize) {
          const slice = codes.slice(i, i + chunkSize);
          let q = supabase.from("books").delete().in("shelf_code", slice);
          q = libraryId ? q.eq("library_id", libraryId) : q.is("library_id", null);
          const { error: delErr, count } = await q;
          if (delErr) throw new Error(`Overwrite step failed: ${delErr.message}`);
          deleted += count ?? 0;
        }
      }

      if (mode === "upsert") {
        // Look up existing book ids by (library_id, shelf_code) so we UPDATE in place
        // — this preserves rentals, reviews, waitlist, diary, favourites references.
        const codes = Array.from(new Set(payload.map((p) => p.shelf_code).filter((c): c is string => !!c)));
        const existing = new Map<string, string>(); // shelf_code -> book id
        for (let i = 0; i < codes.length; i += chunkSize) {
          const slice = codes.slice(i, i + chunkSize);
          let q = supabase.from("books").select("id, shelf_code").in("shelf_code", slice);
          q = libraryId ? q.eq("library_id", libraryId) : q.is("library_id", null);
          const { data, error } = await q;
          if (error) throw new Error(`Lookup failed: ${error.message}`);
          for (const row of data ?? []) {
            if (row.shelf_code) existing.set(row.shelf_code, row.id);
          }
        }

        const toUpdate: { id: string; patch: Record<string, any> }[] = [];
        const toInsert: typeof payload = [];
        for (const p of payload) {
          const id = p.shelf_code ? existing.get(p.shelf_code) : undefined;
          if (id) {
            const { library_id: _omit, ...patch } = p;
            toUpdate.push({ id, patch });
          } else {
            toInsert.push(p);
          }
        }

        for (const { id, patch } of toUpdate) {
          const { error } = await supabase.from("books").update(patch as any).eq("id", id);
          if (error) throw new Error(`Update ${patch.shelf_code ?? id}: ${error.message}`);
          updated++;
        }

        for (let i = 0; i < toInsert.length; i += chunkSize) {
          const chunk = toInsert.slice(i, i + chunkSize);
          const { error } = await supabase.from("books").insert(chunk as any);
          if (error) throw new Error(`Insert row ${i + 1}: ${error.message}`);
          inserted += chunk.length;
        }
      } else {
        for (let i = 0; i < payload.length; i += chunkSize) {
          const chunk = payload.slice(i, i + chunkSize);
          const { error } = await supabase.from("books").insert(chunk as any);
          if (error) throw new Error(`Row ${i + 1}: ${error.message}`);
          inserted += chunk.length;
        }
      }
      return { inserted, updated, deleted };
    },
    onSuccess: ({ inserted, updated, deleted }) => {
      qc.invalidateQueries({ queryKey: ["books"] });
      qc.invalidateQueries({ queryKey: ["new-arrivals"] });
      qc.invalidateQueries({ queryKey: ["admin-library-book-counts"] });
      const parts = [];
      if (updated) parts.push(`${updated} updated`);
      if (inserted) parts.push(`${inserted} added`);
      if (deleted) parts.push(`${deleted} replaced`);
      toast.success(parts.length ? parts.join(" · ") : "Import complete");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ===== ADMIN USERS LIST =====
export type AdminUserRow = {
  user_id: string;
  email: string;
  display_name: string | null;
  wallet_balance: number;
  roles: AppRole[];
  created_at: string;
  active_rentals: number;
  total_rentals: number;
  restricted_at: string | null;
  restricted_reason: string | null;
};

export function useAdminUsers() {
  return useQuery({
    queryKey: ["admin-users"],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_users" as any);
      if (error) throw error;
      return (data ?? []) as AdminUserRow[];
    },
  });
}

export function useSetUserRestriction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, restricted, reason }: { email: string; restricted: boolean; reason?: string }) => {
      const { data, error } = await supabase.rpc("admin_set_user_restriction" as any, {
        _email: email,
        _restricted: restricted,
        _reason: reason ?? null,
      });
      if (error) throw error;
      const res = data as any;
      if (res && res.ok === false) throw new Error(res.error || "Failed");
      return res;
    },
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(vars.restricted ? "User restricted" : "Restriction removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}


// ===== TRANSACTION LOG =====
export type TxLogRow = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  subject_user_id: string | null;
  subject_user_name: string | null;
  book_id: string | null;
  book_title: string | null;
  library_id: string | null;
  action: string;
  metadata: Record<string, any>;
  created_at: string;
};

export function useTransactionLog(limit = 200) {
  return useQuery({
    queryKey: ["admin-transaction-log", limit],
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transaction_log" as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as unknown as TxLogRow[];
    },
  });
}

