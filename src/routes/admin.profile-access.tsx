import { BookLoaderInline } from "@/components/BookLoader";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/lib/admin";
import { useState, useMemo } from "react";
import { Eye, Search, ArrowLeft, Shield } from "lucide-react";
import { formatDMY } from "@/lib/utils";

type Row = {
  id: string;
  viewer_id: string | null;
  viewer_name: string | null;
  viewer_email: string | null;
  viewed_profile_id: string;
  viewed_name: string | null;
  viewed_email: string | null;
  context: string;
  created_at: string;
};

export const Route = createFileRoute("/admin/profile-access")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Profile access log · Bookary Admin" },
    { name: "description", content: "Review reader-profile access records in Bookary administration." },
    { property: "og:title", content: "Profile access log · Bookary Admin" },
    { property: "og:description", content: "Review reader-profile access records in Bookary administration." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: ProfileAccessLogPage,
});

function ProfileAccessLogPage() {
  const isAdmin = useIsAdmin();
  const [days, setDays] = useState(30);
  const [q, setQ] = useState("");

  const { data = [], isLoading } = useQuery({
    enabled: isAdmin,
    queryKey: ["admin-profile-view-log", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_profile_view_log" as any, { _days: days, _limit: 1000 });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return data;
    return data.filter((r) =>
      [r.viewer_name, r.viewer_email, r.viewed_name, r.viewed_email, r.context]
        .filter(Boolean).some((v) => (v as string).toLowerCase().includes(needle))
    );
  }, [data, q]);

  if (!isAdmin) {
    return (
      <AppLayout>
        <div className="glass-card rounded-2xl p-8 text-center text-sm text-muted-foreground">
          Admins only.
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Admin
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <Shield className="h-5 w-5 text-accent" /> Profile access log
        </h1>
      </div>

      <div className="glass-card mb-4 flex flex-wrap items-center gap-3 rounded-2xl p-3 text-sm">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email, or context"
            className="w-full rounded-xl border border-border bg-surface pl-9 pr-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Window
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
          >
            <option value={1}>24h</option>
            <option value={7}>7d</option>
            <option value={30}>30d</option>
            <option value={90}>90d</option>
            <option value={365}>1y</option>
          </select>
        </label>
        <span className="text-xs text-muted-foreground">
          {isLoading ? <BookLoaderInline label="Loading…" /> : `${filtered.length.toLocaleString()} of ${data.length.toLocaleString()} entries`}
        </span>
      </div>

      <div className="glass-card overflow-x-auto rounded-2xl">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Viewer</th>
              <th className="px-3 py-2">Viewed profile</th>
              <th className="px-3 py-2">Context</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-t border-border/60">
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                  {formatDMY(r.created_at)} · {new Date(r.created_at).toLocaleTimeString()}
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{r.viewer_name ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">{r.viewer_email ?? (r.viewer_id ? r.viewer_id.slice(0, 8) : "anonymous")}</div>
                </td>
                <td className="px-3 py-2">
                  <Link to="/u/$id" params={{ id: r.viewed_profile_id }} className="inline-flex items-center gap-1 font-medium hover:text-primary">
                    <Eye className="h-3 w-3" /> {r.viewed_name ?? "—"}
                  </Link>
                  <div className="text-xs text-muted-foreground">{r.viewed_email ?? r.viewed_profile_id.slice(0, 8)}</div>
                </td>
                <td className="px-3 py-2">
                  <span className="inline-flex rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {r.context}
                  </span>
                </td>
              </tr>
            ))}
            {!isLoading && filtered.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-10 text-center text-sm text-muted-foreground">No profile views recorded in this window.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </AppLayout>
  );
}
