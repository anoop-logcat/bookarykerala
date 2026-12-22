import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MigrationExportTool } from "./MigrationExportTool";
import { supabase } from "@/integrations/supabase/client";

import { BookLoaderPanel } from "@/components/BookLoader";
import { toast } from "sonner";
import {
  Database,
  HardDrive,
  Users,
  Package,
  Coins,
  RefreshCw,
  Plus,
  Trash2,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Download,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

// ---------- helpers ----------

function formatBytes(n: number | null | undefined) {
  const b = Number(n || 0);
  if (b <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(b) / Math.log(1024)), units.length - 1);
  const v = b / Math.pow(1024, i);
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

function formatNum(n: number | null | undefined) {
  return Number(n || 0).toLocaleString("en-IN");
}

function monthLabel(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
}

// Provider-independent headroom guides. Purely advisory, not plan limits.
const DB_HEADROOM_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB comfort zone
const STORAGE_HEADROOM_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB comfort zone
const CREDIT_HEADROOM = 20; // credits/month of cloud+AI spend

type Snapshot = {
  db_size_bytes: number;
  public_schema_bytes: number;
  tables: { name: string; bytes: number; rows: number }[];
  storage: { bucket: string; files: number; bytes: number }[];
  counts: Record<string, number>;
  generated_at: string;
};

type GrowthRow = {
  month: string;
  new_members: number;
  new_rentals: number;
  new_reviews: number;
  cum_members: number;
  cum_rentals: number;
};

type CreditRow = {
  id: string;
  month: string;
  credits_used: number;
  credits_remaining: number | null;
  note: string | null;
};

// ---------- small UI pieces ----------

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = "default",
}: {
  icon: any;
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "good" | "warn";
}) {
  const toneRing =
    tone === "warn"
      ? "border-amber-500/40 bg-amber-500/5"
      : tone === "good"
        ? "border-emerald-500/30 bg-emerald-500/5"
        : "border-border bg-surface/50";
  return (
    <div className={`rounded-xl border p-3 sm:p-4 ${toneRing}`}>
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className="h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
      </div>
      <p className="mt-1.5 text-xl font-bold leading-tight sm:text-2xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function UsageBar({ label, used, limit, hint }: { label: string; used: number; limit: number; hint: string }) {
  const pct = Math.min(100, (used / limit) * 100);
  const tone = pct >= 80 ? "bg-rose-500" : pct >= 50 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{pct < 1 ? "<1" : Math.round(pct)}% of comfort zone</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-elevated">
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${Math.max(pct, 1.5)}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

// ---------- main ----------

function BackupCard() { return <MigrationExportTool />; }

export function DataCostsTab() {

  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ month: "", used: "", remaining: "", note: "" });

  const snapQ = useQuery({
    queryKey: ["admin-data-snapshot"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("admin_data_snapshot");
      if (error) throw error;
      return data as Snapshot;
    },
  });

  const growthQ = useQuery({
    queryKey: ["admin-growth-series"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("admin_growth_series");
      if (error) throw error;
      return (data || []) as GrowthRow[];
    },
  });

  const creditsQ = useQuery({
    queryKey: ["admin-credit-usage"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("credit_usage_log")
        .select("id, month, credits_used, credits_remaining, note")
        .order("month", { ascending: true });
      if (error) throw error;
      return (data || []) as CreditRow[];
    },
  });

  const snap = snapQ.data;
  const storageBytes = useMemo(
    () => (snap?.storage || []).reduce((s, b) => s + Number(b.bytes || 0), 0),
    [snap],
  );
  const storageFiles = useMemo(
    () => (snap?.storage || []).reduce((s, b) => s + Number(b.files || 0), 0),
    [snap],
  );

  const growthChart = useMemo(
    () =>
      (growthQ.data || []).map((r) => ({
        month: monthLabel(r.month),
        Members: Number(r.new_members),
        Rentals: Number(r.new_rentals),
        Reviews: Number(r.new_reviews),
        "Total members": Number(r.cum_members),
      })),
    [growthQ.data],
  );

  const creditChart = useMemo(
    () =>
      (creditsQ.data || []).map((r) => ({
        month: monthLabel(r.month),
        Used: Number(r.credits_used),
        Remaining: r.credits_remaining == null ? null : Number(r.credits_remaining),
      })),
    [creditsQ.data],
  );

  const latestCredit = (creditsQ.data || []).at(-1);

  async function saveCredit() {
    if (!form.month) {
      toast.error("Pick a month");
      return;
    }
    const month = `${form.month}-01`;
    const { error } = await (supabase as any).from("credit_usage_log").upsert(
      {
        month,
        credits_used: Number(form.used || 0),
        credits_remaining: form.remaining === "" ? null : Number(form.remaining),
        note: form.note || null,
      },
      { onConflict: "month" },
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Credit entry saved");
    setForm({ month: "", used: "", remaining: "", note: "" });
    setAddOpen(false);
    qc.invalidateQueries({ queryKey: ["admin-credit-usage"] });
  }

  async function deleteCredit(id: string) {
    const { error } = await (supabase as any).from("credit_usage_log").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["admin-credit-usage"] });
  }

  if (snapQ.isLoading) return <BookLoaderPanel label="Measuring your data…" />;

  if (snapQ.error) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm">
          <p className="font-semibold text-rose-500">Couldn't load the snapshot</p>
          <p className="mt-1 text-muted-foreground">{(snapQ.error as any)?.message || "Admin access required."}</p>
        </div>
      </div>
    );
  }

  const counts = snap?.counts || {};
  const dbPct = ((snap?.db_size_bytes || 0) / DB_HEADROOM_BYTES) * 100;
  const stPct = (storageBytes / STORAGE_HEADROOM_BYTES) * 100;
  const crPct = ((latestCredit?.credits_used || 0) / CREDIT_HEADROOM) * 100;
  const anyWarn = dbPct >= 70 || stPct >= 70 || crPct >= 70;

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h2 className="text-base font-bold sm:text-lg">Data &amp; costs snapshot</h2>
          <p className="mt-2 text-[10px] text-muted-foreground uppercase tracking-wider">
            Updated {snap ? new Date(snap.generated_at).toLocaleString("en-GB") : "—"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            qc.invalidateQueries({ queryKey: ["admin-data-snapshot"] });
            qc.invalidateQueries({ queryKey: ["admin-growth-series"] });
          }}
          className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-surface-elevated"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* verdict */}
      <div
        className={`flex items-start gap-3 rounded-xl border p-3 sm:p-4 ${
          anyWarn ? "border-amber-500/40 bg-amber-500/5" : "border-emerald-500/30 bg-emerald-500/5"
        }`}
      >
        {anyWarn ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
        )}
        <div className="min-w-0 text-sm">
          <p className="font-semibold">
            {anyWarn ? "Worth reviewing your hosting soon" : "Comfortably within Cloud limits"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {anyWarn
              ? "One or more of the gauges below is past 70% of its comfort zone. Consider compressing images, archiving old visitor pings, or resizing compute."
              : "Usage is within the advisory comfort zones. Compare these figures with your hosting plan's actual limits."}
          </p>
        </div>
      </div>

      {/* headline stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Database} label="Database size" value={formatBytes(snap?.db_size_bytes)} sub={`Tables: ${formatBytes(snap?.public_schema_bytes)}`} />
        <StatCard icon={HardDrive} label="Storage used" value={formatBytes(storageBytes)} sub={`${formatNum(storageFiles)} files`} />
        <StatCard icon={Users} label="Members" value={formatNum(counts.members)} sub={`${formatNum(counts.memberships)} library memberships`} />
        <StatCard icon={Package} label="Rentals" value={formatNum(counts.rentals_total)} sub={`${formatNum(counts.rentals_open)} currently open`} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Database} label="Book copies" value={formatNum(counts.book_copies)} sub={`${formatNum(counts.unique_titles)} unique titles`} />
        <StatCard icon={Users} label="Libraries" value={formatNum(counts.libraries)} />
        <StatCard icon={TrendingUp} label="Reviews" value={formatNum(counts.reviews)} sub={`${formatNum(counts.waitlist)} on waitlists`} />
        <StatCard icon={Coins} label="Credits last logged" value={latestCredit ? String(latestCredit.credits_used) : "—"} sub={latestCredit ? monthLabel(latestCredit.month) : "Log a month below"} />
      </div>

      {/* gauges */}
      <div className="rounded-xl border border-border bg-surface/40 p-4">
        <h3 className="mb-3 text-sm font-semibold">Headroom</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <UsageBar label="Database" used={snap?.db_size_bytes || 0} limit={DB_HEADROOM_BYTES} hint={`${formatBytes(snap?.db_size_bytes)} of a ~2 GB comfort zone`} />
          <UsageBar label="Storage (images)" used={storageBytes} limit={STORAGE_HEADROOM_BYTES} hint={`${formatBytes(storageBytes)} of a ~5 GB comfort zone`} />
          <UsageBar label="Monthly credits" used={latestCredit?.credits_used || 0} limit={CREDIT_HEADROOM} hint={`${latestCredit?.credits_used ?? 0} of ~20 credits/month`} />
        </div>
      </div>

      {/* growth over time */}
      <div className="rounded-xl border border-border bg-surface/40 p-4">
        <h3 className="mb-3 text-sm font-semibold">Growth over the last 24 months</h3>
        {growthQ.isLoading ? (
          <BookLoaderPanel label="Loading growth…" />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthChart} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--surface-elevated, var(--background)))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="Members" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="Rentals" stroke="hsl(var(--accent))" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="Reviews" stroke="#f59e0b" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* credits over time */}
      <div className="rounded-xl border border-border bg-surface/40 p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Credit usage over time</h3>
            <p className="text-xs text-muted-foreground">
              Monthly credit usage is recorded manually from your provider's billing page, not measured automatically by Bookary.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> Log month
          </button>
        </div>

        {addOpen && (
          <div className="mb-4 grid gap-2 rounded-lg border border-border bg-surface/60 p-3 sm:grid-cols-5">
            <input
              type="month"
              value={form.month}
              onChange={(e) => setForm({ ...form, month: e.target.value })}
              className="rounded-lg border border-border bg-background px-2 py-2 text-base sm:text-sm"
              aria-label="Month"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Credits used"
              value={form.used}
              onChange={(e) => setForm({ ...form, used: e.target.value })}
              className="rounded-lg border border-border bg-background px-2 py-2 text-base sm:text-sm"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Remaining"
              value={form.remaining}
              onChange={(e) => setForm({ ...form, remaining: e.target.value })}
              className="rounded-lg border border-border bg-background px-2 py-2 text-base sm:text-sm"
            />
            <input
              type="text"
              placeholder="Note (optional)"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className="rounded-lg border border-border bg-background px-2 py-2 text-base sm:text-sm"
            />
            <button
              type="button"
              onClick={saveCredit}
              className="cursor-pointer rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Save
            </button>
          </div>
        )}

        {creditChart.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No credit months logged yet.</p>
        ) : (
          <>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={creditChart} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--surface-elevated, var(--background)))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Used" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Remaining" fill="hsl(var(--accent))" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 space-y-1">
              {(creditsQ.data || [])
                .slice()
                .reverse()
                .map((r) => (
                  <div key={r.id} className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs">
                    <span className="w-20 shrink-0 font-semibold">{monthLabel(r.month)}</span>
                    <span className="shrink-0">{r.credits_used} used</span>
                    {r.credits_remaining != null && (
                      <span className="shrink-0 text-muted-foreground">{r.credits_remaining} left</span>
                    )}
                    <span className="truncate text-muted-foreground">{r.note}</span>
                    <button
                      type="button"
                      onClick={() => deleteCredit(r.id)}
                      aria-label="Delete entry"
                      className="ml-auto cursor-pointer rounded p-1 text-muted-foreground hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          </>
        )}
      </div>

      {/* footprint breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface/40 p-4">
          <h3 className="mb-3 text-sm font-semibold">Largest tables</h3>
          <div className="space-y-1.5">
            {(snap?.tables || []).map((t) => {
              const max = Number(snap?.tables?.[0]?.bytes || 1);
              const pct = Math.max(2, (Number(t.bytes) / max) * 100);
              return (
                <div key={t.name}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{t.name}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {formatBytes(t.bytes)} · ~{formatNum(t.rows)} rows
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-elevated">
                    <div className="h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface/40 p-4">
          <h3 className="mb-3 text-sm font-semibold">Storage buckets</h3>
          {(snap?.storage || []).length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">No stored files yet.</p>
          ) : (
            <div className="space-y-1.5">
              {(snap?.storage || []).map((b) => (
                <div
                  key={b.bucket}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium">{b.bucket}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {formatNum(b.files)} files · {formatBytes(b.bytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">
            Images are usually the fastest-growing cost. Compressing covers on upload stretches this several times over.
          </p>
        </div>
      </div>

      <BackupCard />
    </div>
  );
}

