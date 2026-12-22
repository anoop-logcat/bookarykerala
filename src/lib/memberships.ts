import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type Membership = {
  library_id: string;
  library_slug: string;
  library_name: string;
  library_name_ml: string | null;
  membership_number: string | null;
  joined_at: string;
};

/** All libraries the signed-in reader belongs to, with their per-library number. */
export function useMyMemberships() {
  return useQuery({
    queryKey: ["my-memberships"],
    staleTime: 60_000,
    queryFn: async (): Promise<Membership[]> => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return [];
      const { data, error } = await supabase.rpc("my_memberships" as any);
      if (error) throw error;
      return (data ?? []) as Membership[];
    },
  });
}

/**
 * Ensures the signed-in reader is a member of the given library.
 * Silently no-ops when signed-out or library is missing.
 */
export async function ensureMembership(libraryId: string | null | undefined) {
  if (!libraryId) return;
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return;
  try {
    await supabase.rpc("join_library_membership" as any, { _library_id: libraryId });
  } catch {
    // Membership is a background convenience — never throw to the UI.
  }
}

export function useSetMyMembershipNumber() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ libraryId, number }: { libraryId: string; number: string }) => {
      const { data, error } = await supabase.rpc("set_my_membership_number" as any, {
        _library_id: libraryId,
        _number: number,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) throw new Error(res.error || "Failed");
      return res;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-memberships"] });
      toast.success("Membership number saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useStaffSetMembershipNumber() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, libraryId, number }: { userId: string; libraryId: string; number: string }) => {
      const { data, error } = await supabase.rpc("staff_set_membership_number" as any, {
        _user_id: userId,
        _library_id: libraryId,
        _number: number,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) throw new Error(res.error || "Failed");
      return res;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["library-members"] });
      toast.success("Membership number saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
