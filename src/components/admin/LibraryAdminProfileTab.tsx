import { useState } from "react";
import { SafeImage } from "@/components/SafeImage";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLibrary } from "@/lib/library";
import { BookLoaderPanel } from "@/components/BookLoader";
import { Building2, Save, Activity, Heart, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { useIsAdmin, useMyLibraryScope } from "@/lib/admin";

function resizeToDataUrl(file: File, max: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function LibraryAdminProfileTab() {
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const scope = useMyLibraryScope();
  const { selected, libraries } = useLibrary();

  // Scoped library ID for this tab.
  const targetId = isAdmin ? selected?.id : scope?.[0];

  const { data: library, isLoading } = useQuery({
    enabled: !!targetId,
    queryKey: ["admin-library-profile", targetId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("libraries")
        .select("*")
        .eq("id", targetId!)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const update = useMutation({
    mutationFn: async (patch: any) => {
      const { error } = await supabase.from("libraries").update(patch).eq("id", targetId!);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-library-profile"] });
      qc.invalidateQueries({ queryKey: ["libraries"] });
      toast.success("Profile updated");
    },
  });

  if (!targetId) return <div className="p-8 text-center text-muted-foreground">Select a library to manage its profile.</div>;
  if (isLoading) return <BookLoaderPanel label="Loading profile…" />;
  if (!library) return <div className="p-8 text-center">Library not found.</div>;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_350px]">
      <div className="space-y-6">
        <div className="glass-card rounded-2xl p-6">
          <div className="mb-4 flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            <h3 className="text-lg font-bold">Library Details</h3>
          </div>
          
          <div className="mb-5 flex items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface">
              {(library as any).logo_url ? (
                <SafeImage src={(library as any).logo_url} bucket="library_assets" alt="Library logo" className="h-full w-full object-contain" fallback={<Building2 className="h-8 w-8 text-muted-foreground" />} />
              ) : (
                <Building2 className="h-8 w-8 text-muted-foreground" />
              )}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Library logo</div>
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:opacity-90">
                  {(library as any).logo_url ? "Change logo" : "Upload logo"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const url = await resizeToDataUrl(file, 256);
                        update.mutate({ logo_url: url });
                      } catch {
                        toast.error("Couldn't read that image");
                      }
                    }}
                  />
                </label>
                {(library as any).logo_url && (
                  <button
                    type="button"
                    onClick={() => update.mutate({ logo_url: null })}
                    className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-surface-elevated"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Library name (English)</label>
              <input
                defaultValue={library.name}
                onBlur={(e) => update.mutate({ name: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Library name (Malayalam)</label>
              <input
                defaultValue={library.name_ml || ""}
                onBlur={(e) => update.mutate({ name_ml: e.target.value })}
                className="w-full font-mal rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Location / Address</label>
              <input
                defaultValue={library.location || ""}
                onBlur={(e) => update.mutate({ location: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registration Number</label>
              <input
                defaultValue={library.registration_number || ""}
                onBlur={(e) => update.mutate({ registration_number: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-6">
           <div className="mb-4 flex items-center gap-2">
            <Activity className="h-5 w-5 text-accent" />
            <h3 className="text-lg font-bold">Activity Feed Preview</h3>
          </div>
          <p className="text-sm text-muted-foreground">
            Manage your library's public activities, photos, and engagement from the reader profile view. 
            Engagement metrics below show total interactions across all your library's posts.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-4">
             <div className="rounded-xl border border-border bg-surface/50 p-4 text-center">
                <Heart className="mx-auto h-5 w-5 text-rose-500 mb-1" />
                <div className="text-2xl font-bold">0</div>
                <div className="text-xs text-muted-foreground">Total Likes</div>
             </div>
             <div className="rounded-xl border border-border bg-surface/50 p-4 text-center">
                <MessageCircle className="mx-auto h-5 w-5 text-sky-500 mb-1" />
                <div className="text-2xl font-bold">0</div>
                <div className="text-xs text-muted-foreground">Total Comments</div>
             </div>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <div className="glass-card rounded-2xl p-6">
          <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted-foreground">Quick Actions</h3>
          <div className="space-y-2">
            <button 
              onClick={() => toast.info("Activity feed management is available on the public library profile page.")}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Post Activity
            </button>
            <a 
              href={`/libraries/${library.slug}`}
              target="_blank"
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-border bg-surface py-2 text-sm font-semibold hover:bg-surface-elevated"
            >
              View Public Page
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}