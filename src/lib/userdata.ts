import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "./auth";
import { toast } from "sonner";
import { queueMutation } from "./sync-manager";
import { resolveImageUrl, storageImagePath } from "./image-url";


// PROFILE
export function useProfile() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["profile", user?.id],
    staleTime: 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (error) throw error;
      if (data) return data;
      const metadata = user.user_metadata || {};
      const displayName = metadata.full_name || metadata.display_name || user.email?.split("@")[0] || "Reader";
      const avatarUrl = metadata.avatar_url || metadata.picture || null;
      
      const { data: created, error: createError } = await supabase
        .from("profiles")
        .insert({ 
          id: user.id, 
          display_name: displayName, 
          avatar_url: avatarUrl,
          wallet_balance: 0 
        } as any)
        .select("*")
        .single();
      if (createError) throw createError;
      return created;
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async (updates: { display_name?: string; tag?: string | null; phone?: string | null; address?: string | null; avatar_url?: string | null }) => {
      if (!user) throw new Error("Sign in");
      const { error } = await supabase.rpc("update_my_profile", { _updates: updates });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profile"] });
      qc.invalidateQueries({ queryKey: ["avatar-url"] });
      toast.success("Profile updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// Sign a private avatar object path into a temporary URL (1 hour).
export function useAvatarUrl(path: string | null | undefined) {
  return useQuery({
    enabled: !!path,
    queryKey: ["avatar-url", path],
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      if (!path) return null;
      const key = storageImagePath(path, "avatars");
      if (!key) return resolveImageUrl(path);
      const { data, error } = await supabase.storage.from("avatars").createSignedUrl(key, 60 * 60);
      if (error) return null;
      return data.signedUrl;
    },
  });
}


// FAVORITES
export function useFavorites() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["favorites", user?.id],
    staleTime: 5 * 60_000,
    refetchOnMount: "always",
    gcTime: 24 * 60 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("favorites")
        .select("book_id, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const seen = new Set<string>();
      const unique: { book_id: string; created_at: string }[] = [];
      for (const f of data ?? []) {
        if (seen.has(f.book_id)) continue;
        seen.add(f.book_id);
        unique.push(f);
      }
      return unique;
    },
  });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ bookId, currentlyFav }: { bookId: string; currentlyFav: boolean }) => {
      if (!user) throw new Error("Not signed in");
      
      const action = {
        type: currentlyFav ? "DELETE" : "INSERT",
        table: "favorites",
        data: { book_id: bookId, user_id: user.id }
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueMutation(action);
        return;
      }

      if (currentlyFav) {
        const { error } = await supabase.from("favorites").delete().eq("book_id", bookId).eq("user_id", user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("favorites").insert({ book_id: bookId, user_id: user.id });
        if (error && !String(error.message).includes("duplicate")) throw error;
      }
    },
    onMutate: async ({ bookId, currentlyFav }) => {
      if (!user) return;
      const key = ["favorites", user.id];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any[]>(key) ?? [];
      
      let next;
      if (currentlyFav) {
        next = prev.filter(f => f.book_id !== bookId);
      } else {
        next = [{ book_id: bookId, created_at: new Date().toISOString() }, ...prev];
      }
      
      qc.setQueryData(key, next);
      return { prev };
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["favorites"] });
      toast.success(vars.currentlyFav ? "Removed from Loved" : "Added to Loved");
    },
    onError: (e: Error, vars, context) => {
      if (user && context?.prev) {
        qc.setQueryData(["favorites", user.id], context.prev);
      }
      toast.error(e.message);
    },
  });
}



// RENTALS
export function useRentals() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["rentals", user?.id],
    staleTime: 60_000,
    refetchOnMount: "always",
    gcTime: 24 * 60 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rentals")
        .select("*, books(*)")
        .order("rented_at", { ascending: false });
      if (error) throw error;
      const rows = data ?? [];
      const { applyCatalogueCovers } = await import("./books");
      await applyCatalogueCovers(rows.map((r) => r.books).filter((b): b is NonNullable<typeof b> => !!b));
      return rows;
    },
  });
}

export function useRentBook() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ bookId, address, phone }: { bookId: string; address?: string; phone?: string }) => {
      if (!user) throw new Error("Sign in to rent");
      const { error } = await supabase.rpc("rent_book" as any, {
        _book_id: bookId,
        _address: address ?? null,
        _phone: phone ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rentals"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Request sent — tracking added to your profile");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// WAITLIST
export function useWaitlist(bookId?: string) {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["waitlist", user?.id, bookId ?? "all"],
    queryFn: async () => {
      let q = supabase.from("waitlist").select("*, books(*)").order("created_at", { ascending: true });
      if (bookId) q = q.eq("book_id", bookId);
      const { data, error } = await q;
      if (error) throw error;
      const rows = data ?? [];
      const { applyCatalogueCovers } = await import("./books");
      await applyCatalogueCovers(rows.map((r) => r.books).filter((b): b is NonNullable<typeof b> => !!b));
      return rows;
    },
  });
}

export function useJoinWaitlist() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ bookId, address }: { bookId: string; address?: string }) => {
      if (!user) throw new Error("Sign in");
      const { error } = await supabase.from("waitlist").insert({
        user_id: user.id, book_id: bookId, delivery_address: address?.trim() || null,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      qc.invalidateQueries({ queryKey: ["waitlist-position"] });
      toast.success("Added to the waiting list — you'll be assigned when it's returned.");
    },
    onError: (e: Error) => toast.error(e.message.includes("duplicate") ? "You're already on the waiting list." : e.message),
  });
}

export function useLeaveWaitlist() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async (bookId: string) => {
      if (!user) throw new Error("Sign in");
      const { error } = await supabase.from("waitlist").delete().eq("book_id", bookId).eq("user_id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      qc.invalidateQueries({ queryKey: ["waitlist-position"] });
      toast.success("Removed from waiting list");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// Position in the waitlist for a given book (1 = next).
export function useWaitlistPosition(bookId: string | undefined) {
  const { user } = useSession();
  return useQuery({
    enabled: !!user && !!bookId,
    queryKey: ["waitlist-position", user?.id, bookId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("waitlist_position" as any, { _book_id: bookId });
      if (error) throw error;
      return (data as number | null) ?? null;
    },
  });
}

// Claim / decline a reserved rental offered after a return.
export function useClaimReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rentalId: string) => {
      const { error } = await supabase.rpc("claim_reservation" as any, { _rental_id: rentalId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rentals"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Claimed — rental confirmed.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeclineReservation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rentalId: string) => {
      const { error } = await supabase.rpc("decline_reservation" as any, { _rental_id: rentalId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rentals"] });
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      toast.success("Reservation declined — offered to the next reader.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// Reader cancels their own request before the book is handed over.
export function useCancelRentalRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rentalId: string) => {
      const { error } = await supabase.rpc("cancel_rental_request" as any, { _rental_id: rentalId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rentals"] });
      qc.invalidateQueries({ queryKey: ["books"] });
      qc.invalidateQueries({ queryKey: ["book"] });
      toast.success("Request cancelled.");
    },
    onError: (e: Error) => {
      qc.invalidateQueries({ queryKey: ["rentals"] });
      toast.error(e.message);
    },
  });
}

export function useRequestReturn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rentalId: string | undefined | null) => {
      if (!rentalId) throw new Error("No active rental to return");
      const { error } = await supabase.rpc("request_return" as any, { _rental_id: rentalId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rentals"] });
      toast.success("Return requested — your librarian has been notified.");
    },
    onError: (e: Error) => {
      // Backend raises "Rental not found" when a stale UI clicks return on a rental
      // that no longer belongs to the user. Refresh silently instead of alarming them.
      if (/rental not found/i.test(e.message)) {
        qc.invalidateQueries({ queryKey: ["rentals"] });
        return;
      }
      toast.error(e.message);
    },
  });
}

// Notifications — rentals due within 30 days (and overdue).
export function useDueSoonRentals() {
  const { data: rentals = [] } = useRentals();
  const now = Date.now();
  const seen = new Set<string>();
  return (rentals as any[])
    .filter((r) => !r.returned_at && r.tracking_status === "delivered")
    .filter((r) => {
      const key = r.book_id ?? r.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((r) => {
      const due = r.due_at ? new Date(r.due_at).getTime() : NaN;
      const daysLeft = Math.ceil((due - now) / (1000 * 60 * 60 * 24));
      return { ...r, daysLeft, overdue: Number.isFinite(due) && due < now };
    })
    .filter((r) => Number.isFinite(r.daysLeft) && r.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}


// DIARY
export function useDiary() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["diary", user?.id],
    staleTime: 60_000,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reading_diary")
        .select("*, books(id, work_id, cover_url, title, author, cover_color, title_ml, author_ml, genre_ml, genre, shelf_code)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = data ?? [];
      const { applyCatalogueCovers } = await import("./books");
      await applyCatalogueCovers(rows.map((r) => r.books).filter((b): b is NonNullable<typeof b> => !!b));
      return rows;
    },
  });
}

export function useAddDiary() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ bookId, note, rating }: { bookId: string | null; note: string; rating?: number | null }) => {
      if (!user) throw new Error("Sign in");

      const action = {
        type: "UPSERT",
        table: "reading_diary",
        data: { user_id: user.id, book_id: bookId, note, rating: rating ?? null, progress_pct: 0 }
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueMutation(action);
        // Also queue the review if applicable
        if (bookId && rating && rating > 0) {
          await queueMutation({
            type: "UPSERT",
            table: "reviews",
            data: { book_id: bookId, user_id: user.id, rating, body: note }
          });
        }
        return;
      }

      if (bookId) {
        const { error } = await supabase
          .from("reading_diary")
          .upsert(
            { user_id: user.id, book_id: bookId, note, rating: rating ?? null, progress_pct: 0 } as any,
            { onConflict: "user_id,book_id" },
          );
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("reading_diary")
          .insert({ user_id: user.id, book_id: null, note, rating: rating ?? null, progress_pct: 0 } as any);
        if (error) throw error;
      }

      if (bookId && rating && rating > 0) {
        const { data: existingReview, error: reviewLookupError } = await supabase
          .from("reviews")
          .select("id")
          .eq("book_id", bookId)
          .eq("user_id", user.id)
          .maybeSingle();
        if (reviewLookupError) throw reviewLookupError;
        const { error: reviewError } = existingReview?.id
          ? await supabase.from("reviews").update({ rating, body: note } as any).eq("id", existingReview.id)
          : await supabase.from("reviews").insert({ book_id: bookId, user_id: user.id, rating, body: note } as any);
        if (reviewError) throw reviewError;
      }
    },
    // Optimistic insert so new logs appear instantly in the diary.
    onMutate: async (vars) => {
      if (!user) return;
      const key = ["diary", user.id];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any[]>(key) ?? [];
      const now = new Date().toISOString();
      // If linked book already exists, update it in place; else prepend a temp row.
      let bookRec: any = null;
      if (vars.bookId) {
        for (const cache of qc.getQueriesData<any[]>({ queryKey: ["books"] })) {
          const list = cache[1] as any[] | undefined;
          const found = list?.find?.((b) => b.id === vars.bookId);
          if (found) { bookRec = found; break; }
        }
      }
      const existingIdx = prev.findIndex((e) => vars.bookId && e.book_id === vars.bookId);
      let next: any[];
      if (existingIdx >= 0) {
        next = [...prev];
        next[existingIdx] = { ...next[existingIdx], note: vars.note, rating: vars.rating ?? null, updated_at: now };
        // move to top
        const [row] = next.splice(existingIdx, 1);
        next.unshift(row);
      } else {
        next = [
          {
            id: `optimistic-${Date.now()}`,
            user_id: user.id,
            book_id: vars.bookId,
            note: vars.note,
            rating: vars.rating ?? null,

            progress_pct: 0,
            created_at: now,
            updated_at: now,
            books: bookRec,
          },
          ...prev,
        ];
      }
      qc.setQueryData(key, next);
      return { prev };
    },
    onError: (e: Error, _vars, ctx) => {
      if (user && ctx?.prev) qc.setQueryData(["diary", user.id], ctx.prev);
      toast.error(e.message);
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["diary"] });
      if (vars.bookId) qc.invalidateQueries({ queryKey: ["reviews", vars.bookId] });
      toast.success("Diary entry saved");
    },
  });
}

export function useEditDiaryFull() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ id, note, rating, bookId }: { id: string; note: string; rating?: number | null; bookId?: string | null }) => {
      const { error } = await supabase.from("reading_diary").update({ note, rating: rating ?? null } as any).eq("id", id);
      if (error) throw error;
      if (user && bookId && rating && rating > 0) {
        const { data: existingReview, error: reviewLookupError } = await supabase
          .from("reviews")
          .select("id")
          .eq("book_id", bookId)
          .eq("user_id", user.id)
          .maybeSingle();
        if (reviewLookupError) throw reviewLookupError;
        const { error: reviewError } = existingReview?.id
          ? await supabase.from("reviews").update({ rating, body: note } as any).eq("id", existingReview.id)
          : await supabase.from("reviews").insert({ book_id: bookId, user_id: user.id, rating, body: note } as any);
        if (reviewError) throw reviewError;
      }
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["diary"] });
      if (vars.bookId) qc.invalidateQueries({ queryKey: ["reviews", vars.bookId] });
      toast.success("Entry updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useEditDiary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => {
      const { error } = await supabase.from("reading_diary").update({ note }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diary"] });
      toast.success("Entry updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteDiary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("reading_diary").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diary"] });
      toast.success("Entry removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// REVIEWS
export type Review = {
  id: string;
  book_id: string;
  user_id: string;
  rating: number;
  body: string;
  favorite_quote: string | null;
  created_at: string;
  updated_at: string;
};

export type ReviewWithAuthor = Review & {
  author_display_name: string | null;
  author_tag: string | null;
};

export function useReviews(bookId: string) {
  return useQuery({
    queryKey: ["reviews", bookId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("*")
        .eq("book_id", bookId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const reviews = (data ?? []) as Review[];
      if (reviews.length === 0) return [] as ReviewWithAuthor[];
      const ids = [...new Set(reviews.map((r) => r.user_id))];
      const { data: profiles } = await supabase
        .from("profiles_public" as any)
        .select("id, display_name, tag")
        .in("id", ids);
      const lookup = new Map<string, { display_name: string; tag: string | null }>();
      for (const p of (profiles ?? []) as any[]) lookup.set(p.id, { display_name: p.display_name, tag: p.tag });
      return reviews.map((r) => ({
        ...r,
        author_display_name: lookup.get(r.user_id)?.display_name ?? null,
        author_tag: lookup.get(r.user_id)?.tag ?? null,
      })) as ReviewWithAuthor[];
    },
  });
}

export function useWorkReviews(bookIds: string[], primaryBookId: string) {
  const idsKey = [...bookIds].sort().join(",");
  return useQuery({
    enabled: bookIds.length > 0,
    queryKey: ["reviews", "work", primaryBookId, idsKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("*")
        .in("book_id", bookIds)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      const byUser = new Map<string, Review>();
      for (const r of (data ?? []) as Review[]) {
        const cur = byUser.get(r.user_id);
        if (!cur || new Date(r.updated_at).getTime() > new Date(cur.updated_at).getTime()) byUser.set(r.user_id, r);
      }
      const reviews = [...byUser.values()].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
      if (reviews.length === 0) return [] as ReviewWithAuthor[];
      const ids = [...new Set(reviews.map((r) => r.user_id))];
      const { data: profiles } = await supabase
        .from("profiles_public" as any)
        .select("id, display_name, tag")
        .in("id", ids);
      const lookup = new Map<string, { display_name: string; tag: string | null }>();
      for (const p of (profiles ?? []) as any[]) lookup.set(p.id, { display_name: p.display_name, tag: p.tag });
      return reviews.map((r) => ({
        ...r,
        author_display_name: lookup.get(r.user_id)?.display_name ?? null,
        author_tag: lookup.get(r.user_id)?.tag ?? null,
      })) as ReviewWithAuthor[];
    },
  });
}

// PUBLIC PROFILE — safe columns only via profiles_public view
export function usePublicProfile(userId: string | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["public-profile", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles_public" as any)
        .select("id, display_name, tag, created_at")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      // Fire-and-forget audit log; ignored for anon/self by the RPC.
      supabase.rpc("log_profile_view" as any, { _profile_id: userId!, _context: "public" }).then(() => {}, () => {});
      return data as { id: string; display_name: string; tag: string | null; created_at: string } | null;
    },
  });
}

// NOTIFICATIONS
export function useNotifications() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["notifications", user?.id],
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications" as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      // Staff get many library rental alerts; fetch them separately so they are
      // never pushed out of the 50-row window by personal updates (and vice versa).
      const { data: staffRows } = await supabase
        .from("notifications" as any)
        .select("*")
        .eq("link_url", "/admin")
        .order("created_at", { ascending: false })
        .limit(50);
      const byId = new Map<string, any>();
      for (const n of [...(data ?? []), ...(staffRows ?? [])] as any[]) byId.set(n.id, n);
      return [...byId.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    },
    refetchInterval: 30_000,
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async () => {
      if (!user) return;
      const { error } = await supabase
        .from("notifications" as any)
        .update({ read_at: new Date().toISOString() } as any)
        .eq("user_id", user.id)
        .is("read_at", null);
      if (error) throw error;
    },
    // Clear the badge instantly; the server confirms in the background.
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: ["notifications"] });
      const now = new Date().toISOString();
      qc.setQueriesData({ queryKey: ["notifications"] }, (old: any) =>
        Array.isArray(old) ? old.map((n) => (n.read_at ? n : { ...n, read_at: now })) : old);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

export function useDismissNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Strip 'n-' prefix used in the merged inbox to reach the raw row id.
      const rowId = id.startsWith("n-") ? id.slice(2) : id;
      // Keep the alert in the list; just mark it read.
      const { error } = await supabase.from("notifications" as any).update({ read_at: new Date().toISOString() } as any).eq("id", rowId);
      if (error) throw error;
    },
    onMutate: async (id: string) => {
      const rowId = id.startsWith("n-") ? id.slice(2) : id;
      await qc.cancelQueries({ queryKey: ["notifications"] });
      qc.setQueriesData({ queryKey: ["notifications"] }, (old: any) =>
        Array.isArray(old) ? old.map((n) => (n.id === rowId && !n.read_at ? { ...n, read_at: new Date().toISOString() } : n)) : old);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}


export function useUpsertReview() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ bookId, rating, body, quote, copyIds }: { bookId: string; rating: number; body: string; quote?: string; copyIds?: string[] }) => {
      if (!user) throw new Error("Sign in to write a review");
      const candidates = [...new Set([bookId, ...(copyIds ?? [])])];
      const { data: existingReview, error: reviewLookupError } = await supabase
        .from("reviews")
        .select("id")
        .eq("user_id", user.id)
        .in("book_id", candidates)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (reviewLookupError) throw reviewLookupError;
      if (existingReview?.id) {
        const { error } = await supabase
          .from("reviews")
          .update({ rating, body, favorite_quote: quote?.trim() || null } as any)
          .eq("id", existingReview.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("reviews")
          .insert({ book_id: bookId, user_id: user.id, rating, body, favorite_quote: quote?.trim() || null } as any);
        if (error) throw error;
      }
      const { error: diaryError } = await supabase
        .from("reading_diary")
        .upsert(
          { user_id: user.id, book_id: bookId, note: body, rating, progress_pct: 0 } as any,
          { onConflict: "user_id,book_id" },
        );
      if (diaryError) throw diaryError;
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["diary"] });
      toast.success("Review saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteReview() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ bookId, reviewId }: { bookId: string; reviewId?: string }) => {
      if (!user) throw new Error("Sign in");
      const q = supabase.from("reviews").delete().eq("user_id", user.id);
      const { error } = reviewId ? await q.eq("id", reviewId) : await q.eq("book_id", bookId);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["reviews"] });
      toast.success("Review removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// BOOK SUGGESTIONS
export function useSuggestions() {
  const { user } = useSession();
  return useQuery({
    enabled: !!user,
    queryKey: ["suggestions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("book_suggestions")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useSuggestBook() {
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async ({ title, author, note, publisher }: { title: string; author?: string; note?: string; publisher?: string }) => {
      if (!user) throw new Error("Sign in to suggest a book");
      const { error } = await supabase.from("book_suggestions").insert({
        user_id: user.id,
        title: title.trim(),
        author: author?.trim() || null,
        note: note?.trim() || null,
        publisher: publisher?.trim() || null,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["suggestions"] });
      toast.success("Thanks! Suggestion sent to the library.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// INSIGHTS
export function useReadingInsights() {
  const { user } = useSession();
  const { data: diary = [] } = useDiary();
  const { data: favorites = [] } = useFavorites();
  const { data: rentals = [] } = useRentals();

  if (!user) return null;

  const dayKeys = new Set(
    (diary as any[]).map((e) => new Date(e.created_at).toISOString().slice(0, 10)),
  );
  let streak = 0;
  const cursor = new Date();
  if (!dayKeys.has(cursor.toISOString().slice(0, 10))) cursor.setDate(cursor.getDate() - 1);
  while (dayKeys.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const booksRead = new Set(
    (rentals as any[]).filter((r) => r.returned_at).map((r) => r.book_id),
  ).size;

  const genreCounts = new Map<string, number>();
  const authorCounts = new Map<string, number>();
  for (const r of rentals as any[]) {
    if (!r.books) continue;
    genreCounts.set(r.books.genre, (genreCounts.get(r.books.genre) ?? 0) + 1);
    authorCounts.set(r.books.author, (authorCounts.get(r.books.author) ?? 0) + 1);
  }
  const topGenre = [...genreCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const topAuthor = [...authorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return {
    streak,
    diaryCount: diary.length,
    lovedCount: favorites.length,
    booksRead,
    activeRentals: (rentals as any[]).filter((r) => !r.returned_at).length,
    topGenre,
    topAuthor,
  };
}
