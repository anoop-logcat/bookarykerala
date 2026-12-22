import { useAdsenseStats, useAdPreview, estimateEarnings, REVENUE_MODEL } from "@/lib/adsense-analytics";
import { Eye, MousePointerClick, Monitor, Smartphone, IndianRupee } from "lucide-react";

const LABELS: Record<string, string> = {
  catalogue_in_feed: "Catalogue in-feed",
  profile_in_feed: "Library profile in-feed",
  book_in_article: "Book detail in-article",
  home_display: "Home display banner",
};

const inr = (n: number) =>
  `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export function AdsensePanel() {
  const [preview, setPreview] = useAdPreview();
  const { data: stats = [], isLoading } = useAdsenseStats(30);

  // Always list every unit, even ones with no recorded activity yet.
  const rows = Object.keys(LABELS).map(
    (key) => stats.find((s) => s.slot_key === key) ?? { slot_key: key, impressions: 0, clicks: 0, desktop: 0, mobile: 0 },
  ).concat(stats.filter((s) => !(s.slot_key in LABELS)));

  const totals = stats.reduce(
    (a, s) => ({ impressions: a.impressions + Number(s.impressions), clicks: a.clicks + Number(s.clicks) }),
    { impressions: 0, clicks: 0 },
  );
  const est = estimateEarnings(totals.impressions, totals.clicks);

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">Google ad slots · last 30 days</h3>
          <p className="text-xs text-muted-foreground">
            Live ad performance metrics
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={preview}
            onChange={(e) => setPreview(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-primary"
          />
          Preview slots
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={Eye} label="Impressions" value={totals.impressions.toLocaleString()} />
        <Stat icon={MousePointerClick} label="Clicks" value={totals.clicks.toLocaleString()} />
        <Stat
          icon={IndianRupee}
          label="Est. earnings"
          value={`${inr(est.totalLow)} – ${inr(est.totalHigh)}`}
        />
        <Stat
          icon={Monitor}
          label="CTR"
          value={`${totals.impressions ? ((totals.clicks / totals.impressions) * 100).toFixed(2) : "0.00"}%`}
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="mobile-stack w-full text-sm">
          <thead className="bg-surface/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Slot</th>
              <th className="px-3 py-2 text-right">Views</th>
              <th className="px-3 py-2 text-right">Clicks</th>
              <th className="px-3 py-2 text-right">CTR</th>
              <th className="px-3 py-2 text-right"><Monitor className="ml-auto h-3.5 w-3.5" /></th>
              <th className="px-3 py-2 text-right"><Smartphone className="ml-auto h-3.5 w-3.5" /></th>
              <th className="px-3 py-2 text-right">Est. ₹</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="px-3 py-5 text-center text-xs text-muted-foreground">Loading…</td></tr>
            ) : (
              rows.map((s) => {
                const imp = Number(s.impressions);
                const clk = Number(s.clicks);
                const e = estimateEarnings(imp, clk);
                return (
                  <tr key={s.slot_key} className="border-t border-border/60">
                    <td className="px-3 py-2">{LABELS[s.slot_key] ?? s.slot_key}</td>
                    <td className="px-3 py-2 text-right">{imp.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">{clk.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">{imp ? ((clk / imp) * 100).toFixed(2) : "0.00"}%</td>
                    <td className="px-3 py-2 text-right">{Number(s.desktop).toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">{Number(s.mobile).toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">{inr(e.totalLow)} – {inr(e.totalHigh)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Rough guide for Indian traffic: about <strong>{inr(REVENUE_MODEL.rpmLow)}–{inr(REVENUE_MODEL.rpmHigh)}</strong> per
        1,000 views (so roughly ₹0.02–₹0.06 per view), and <strong>{inr(REVENUE_MODEL.cpcLow)}–{inr(REVENUE_MODEL.cpcHigh)}</strong> per
        click, with about 1 click per 100 views. Google pays on views or clicks depending on the advertiser, so treat these numbers as an
        estimate — AdSense reporting stays the source of truth.
      </p>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface/60 p-3">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1 text-base font-bold">{value}</div>
    </div>
  );
}
