import { BookLoaderInline } from "@/components/BookLoader";
import { SafeImage } from "@/components/SafeImage";
import { useState } from "react";
import { toast } from "sonner";
import {
  Plus, Pencil, Trash2, X, Save, Upload, Megaphone, Eye,
  BarChart3, MonitorSmartphone, Monitor,
} from "lucide-react";
import {
  useAllAds, useUpsertAd, useDeleteAd, uploadAdImage,
  type Advertisement, type AdType, type AdStatus, type BannerPosition,
} from "@/lib/ads";
import { useAdminLibraries } from "@/lib/admin";
import { AdPreview, type AdPreviewData } from "./AdPreview";
import { AdInsights } from "./AdInsights";
import { AdsensePanel } from "./AdsensePanel";
import { AdPlacementMap } from "./AdPlacementMap";
import { AD_PAGES, describePlacements, normalizePlacements, type AdPageKey } from "@/lib/ad-placements";

export const BANNER_POSITION_LABELS: Record<BannerPosition, string> = {
  top: "Top of page",
  middle: "Middle of page (between sections)",
  bottom: "Sticky corner card",
};

type FormState = {
  name: string;
  popup_image_url: string;
  popup_image_path: string | null;
  banner_image_url: string;
  banner_image_path: string | null;
  cta_url: string;
  status: AdStatus;
  start_date: string;
  end_date: string;
  banner_position: BannerPosition;
  auto_close_seconds: number;
  library_id: string | null;
  placements: AdPageKey[];
};

function makeEmpty(): FormState {
  const pad = (n: number) => String(n).padStart(2, "0");
  const toLocal = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const now = new Date();
  const end = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    name: "",
    popup_image_url: "",
    popup_image_path: null,
    banner_image_url: "",
    banner_image_path: null,
    cta_url: "",
    status: "active",
    start_date: toLocal(now),
    end_date: toLocal(end),
    banner_position: "top",
    auto_close_seconds: 3,
    library_id: null,
    placements: [],
  };
}

function toFormState(ad: Advertisement): FormState {
  const toLocal = (s: string | null) => {
    if (!s) return "";
    const d = new Date(s);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  // Legacy fallback: rows saved before the two-slot upgrade only have image_url + type.
  const legacyPopup = ad.type === "popup" ? ad.image_url : "";
  const legacyPopupPath = ad.type === "popup" ? ad.image_path : null;
  const legacyBanner = ad.type === "banner" ? ad.image_url : "";
  const legacyBannerPath = ad.type === "banner" ? ad.image_path : null;
  return {
    name: ad.name,
    popup_image_url: ad.popup_image_url ?? legacyPopup ?? "",
    popup_image_path: ad.popup_image_path ?? legacyPopupPath ?? null,
    banner_image_url: ad.banner_image_url ?? legacyBanner ?? "",
    banner_image_path: ad.banner_image_path ?? legacyBannerPath ?? null,
    cta_url: ad.cta_url ?? "",
    status: ad.status,
    start_date: toLocal(ad.start_date),
    end_date: toLocal(ad.end_date),
    banner_position: (ad.banner_position ?? "top") as BannerPosition,
    auto_close_seconds: ad.auto_close_seconds,
    library_id: ad.library_id ?? null,
    placements: normalizePlacements(ad.placements),
  };
}

type EffectiveStatus = "live" | "scheduled" | "expired" | "paused";
function effectiveStatus(ad: Advertisement): EffectiveStatus {
  if (ad.status !== "active") return "paused";
  const now = Date.now();
  if (ad.start_date && new Date(ad.start_date).getTime() > now) return "scheduled";
  if (ad.end_date && new Date(ad.end_date).getTime() < now) return "expired";
  return "live";
}

const STATUS_META: Record<EffectiveStatus, { label: string; cls: string; dot: string }> = {
  live:      { label: "Live now", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", dot: "bg-emerald-400 animate-pulse" },
  scheduled: { label: "Scheduled", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30", dot: "bg-sky-400" },
  expired:   { label: "Expired",   cls: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30", dot: "bg-zinc-400" },
  paused:    { label: "Paused",    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30", dot: "bg-amber-400" },
};

function fmtDT(s: string | null) {
  if (!s) return "—";
  return new Date(s).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
}

export function AdsTab() {
  const { data: ads = [], isLoading } = useAllAds();
  const { data: libraries = [] } = useAdminLibraries();
  const libraryName = (id: string | null) =>
    id ? (libraries.find((l) => l.id === id)?.name ?? "—") : "All libraries";
  const [editing, setEditing] = useState<Advertisement | null>(null);
  const [creating, setCreating] = useState(false);
  const [insightsFor, setInsightsFor] = useState<Advertisement | null>(null);
  const [previewFor, setPreviewFor] = useState<Advertisement | null>(null);
  const del = useDeleteAd();


  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2"><Megaphone className="h-5 w-5 text-primary" /> Advertisements</h2>
          <p className="text-xs text-muted-foreground">
            Upload a 9:16 image for the mobile popup, or a 16:9 image for the desktop banner — the system places it automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setEditing(null); setCreating(true); }}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> New ad
        </button>
      </div>

      <AdPlacementMap ads={ads} />

      <AdsensePanel />

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="mobile-stack w-full text-sm">
          <thead className="bg-surface/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Placement</th>
              <th className="px-3 py-2">Audience</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Starts</th>
              <th className="px-3 py-2">Ends</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center"><BookLoaderInline label="Loading advertisements…" /></td></tr>
            ) : ads.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">No advertisements yet.</td></tr>
            ) : ads.map((ad) => {
              const eff = effectiveStatus(ad);
              const meta = STATUS_META[eff];
              const slots = [
                ad.popup_image_url || (!ad.banner_image_url && ad.type === "popup") ? "Mobile popup" : null,
                ad.banner_image_url || (!ad.popup_image_url && ad.type === "banner")
                  ? `Desktop · ${BANNER_POSITION_LABELS[(ad.banner_position ?? "top") as BannerPosition]}`
                  : null,
              ].filter(Boolean).join(" + ");
              return (
                <tr key={ad.id} className="border-t border-border/60">
                  <td className="px-3 py-2 font-medium">{ad.name}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    <div className="font-medium text-foreground/90">{slots}</div>
                    <div>{describePlacements(ad.placements)}</div>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{libraryName(ad.library_id)}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${meta.cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                      {meta.label}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{fmtDT(ad.start_date)}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{fmtDT(ad.end_date)}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewFor(ad)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-elevated"
                      >
                        <Eye className="h-3 w-3" /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => setInsightsFor(ad)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-elevated"
                      >
                        <BarChart3 className="h-3 w-3" /> Insights
                      </button>

                      <button
                        type="button"
                        onClick={() => { setCreating(false); setEditing(ad); }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-elevated"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirm(`Delete "${ad.name}"?`)) return;
                          del.mutate(ad, {
                            onSuccess: () => toast.success("Ad deleted"),
                            onError: (e: any) => toast.error(e.message || "Delete failed"),
                          });
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/40 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(editing || creating) && (
        <AdEditor
          initial={editing ? toFormState(editing) : makeEmpty()}
          editingId={editing?.id}
          onClose={() => { setEditing(null); setCreating(false); }}
        />
      )}

      {insightsFor && (
        <Modal title={`Insights · ${insightsFor.name}`} onClose={() => setInsightsFor(null)} wide>
          <AdInsights adId={insightsFor.id} />
        </Modal>
      )}

      {previewFor && (
        <Modal title={`Preview · ${previewFor.name}`} onClose={() => setPreviewFor(null)} wide>
          <AdPreview ad={{
            name: previewFor.name,
            popup_image_url: (previewFor as any).popup_image_url ?? "",
            banner_image_url: (previewFor as any).banner_image_url ?? "",
            banner_position: (previewFor as any).banner_position ?? null,
          }} />
        </Modal>
      )}
    </div>
  );
}


function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className={`max-h-[90vh] w-full ${wide ? "max-w-3xl" : "max-w-xl"} overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">{title}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer rounded-lg p-1 hover:bg-surface-elevated">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Detects the aspect ratio of an uploaded image and returns "popup" (9:16 tall)
 * or "banner" (16:9 wide). If unclear, undefined.
 */
async function detectSlot(file: File): Promise<"popup" | "banner" | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const ratio = img.width / img.height;
      if (ratio < 0.9) resolve("popup");
      else if (ratio > 1.1) resolve("banner");
      else resolve(undefined);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(undefined); };
    img.src = url;
  });
}

function AdEditor({ initial, editingId, onClose }: { initial: FormState; editingId?: string; onClose: () => void }) {
  const [form, setForm] = useState<FormState>(initial);
  const [uploading, setUploading] = useState<null | "popup" | "banner">(null);
  const upsert = useUpsertAd();
  const { data: libraries = [] } = useAdminLibraries();

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const onFile = async (slot: "popup" | "banner", file: File) => {
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5MB"); return; }
    // Warn (but don't block) if the aspect ratio doesn't match the slot.
    const detected = await detectSlot(file);
    if (detected && detected !== slot) {
      const want = slot === "popup" ? "9:16 (portrait)" : "16:9 (landscape)";
      const got = detected === "popup" ? "portrait" : "landscape";
      toast.warning(`This image looks ${got}. The ${slot === "popup" ? "mobile popup" : "desktop banner"} slot expects ${want}.`);
    }
    setUploading(slot);
    try {
      const { url, path } = await uploadAdImage(file);
      setForm((f) =>
        slot === "popup"
          ? { ...f, popup_image_url: url, popup_image_path: path }
          : { ...f, banner_image_url: url, banner_image_path: path },
      );
      toast.success(`Uploaded — ${slot === "popup" ? "9:16 mobile popup" : "16:9 desktop banner"}`);
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(null);
    }
  };

  const clearSlot = (slot: "popup" | "banner") =>
    setForm((f) =>
      slot === "popup"
        ? { ...f, popup_image_url: "", popup_image_path: null }
        : { ...f, banner_image_url: "", banner_image_path: null },
    );

  const submit = () => {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    if (!form.popup_image_url && !form.banner_image_url) {
      toast.error("Upload at least one image — portrait for mobile or landscape for desktop");
      return;
    }
    const ctaTrimmed = form.cta_url.trim();
    if (ctaTrimmed && !/^https?:\/\//i.test(ctaTrimmed)) {
      toast.error("Link URL must start with http:// or https://");
      return;
    }
    if (form.start_date && form.end_date && new Date(form.end_date) <= new Date(form.start_date)) {
      toast.error("End time must be after start time");
      return;
    }
    // `type` is a legacy column — pick the type that reflects the primary creative;
    // consumers now read popup_image_url / banner_image_url directly.
    const primaryType: AdType = form.popup_image_url ? "popup" : "banner";
    const legacyImageUrl = form.popup_image_url || form.banner_image_url;
    const legacyImagePath =
      (form.popup_image_url ? form.popup_image_path : form.banner_image_path) ?? null;
    const values = {
      name: form.name.trim(),
      type: primaryType,
      image_url: legacyImageUrl,
      image_path: legacyImagePath,
      popup_image_url: form.popup_image_url || null,
      popup_image_path: form.popup_image_path,
      banner_image_url: form.banner_image_url || null,
      banner_image_path: form.banner_image_path,
      title: null,
      description: null,
      cta_text: null,
      cta_url: form.cta_url.trim() || null,
      status: form.status,
      start_date: form.start_date ? new Date(form.start_date).toISOString() : null,
      end_date: form.end_date ? new Date(form.end_date).toISOString() : null,
      banner_position: form.banner_image_url ? form.banner_position : null,
      auto_close_seconds: Math.max(0, Math.min(120, Number(form.auto_close_seconds) || 0)),
      library_id: form.library_id,
      placements: form.placements,
    };
    upsert.mutate({ id: editingId, values: values as any }, {
      onSuccess: () => { toast.success(editingId ? "Ad updated" : "Ad created"); onClose(); },
      onError: (e: any) => toast.error(e.message || "Save failed"),
    });
  };

  const previewData: AdPreviewData = {
    name: form.name || "Untitled ad",
    popup_image_url: form.popup_image_url,
    banner_image_url: form.banner_image_url,
    banner_position: form.banner_image_url ? form.banner_position : null,
  };

  const fld = "w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm outline-none focus:border-primary";
  const lbl = "block text-xs font-medium text-muted-foreground mb-1";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="my-6 max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">{editingId ? "Edit advertisement" : "New advertisement"}</h3>
            <p className="text-xs text-muted-foreground">Upload a portrait image for mobile popups and a landscape image for desktop banners — you can upload one or both.</p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer rounded-lg p-1 hover:bg-surface-elevated">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* FORM */}
          <div className="min-w-0 space-y-5">
            {/* Name */}
            <label className="block">
              <span className={lbl}>Name (internal) *</span>
              <input value={form.name} onChange={(e) => set("name", e.target.value)} className={fld} placeholder="e.g. Onam special" />
            </label>

            {/* Two upload slots */}
            <div>
              <span className={lbl}>Creative images</span>
              <div className="grid gap-3 sm:grid-cols-2">
                <UploadSlot
                  label="9:16 · Mobile popup"
                  hint="Portrait — 1080×1920"
                  Icon={MonitorSmartphone}
                  aspect="aspect-[9/16]"
                  active={!!form.popup_image_url}
                  uploading={uploading === "popup"}
                  imageUrl={form.popup_image_url}
                  onFile={(f) => onFile("popup", f)}
                  onClear={() => clearSlot("popup")}
                />
                <UploadSlot
                  label="16:9 · Desktop banner"
                  hint="Landscape — 1920×1080"
                  Icon={Monitor}
                  aspect="aspect-[16/9]"
                  active={!!form.banner_image_url}
                  uploading={uploading === "banner"}
                  imageUrl={form.banner_image_url}
                  onFile={(f) => onFile("banner", f)}
                  onClear={() => clearSlot("banner")}
                />
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                The portrait image appears as a popup on mobile. The landscape image appears as a banner on desktop. PNG/JPG, up to 5&nbsp;MB.
              </p>
            </div>

            {/* Library scope */}
            <label className="block">
              <span className={lbl}>Show ad to</span>
              <select
                value={form.library_id ?? ""}
                onChange={(e) => set("library_id", e.target.value || null)}
                className={fld}
              >
                <option value="">All libraries (global)</option>
                {libraries.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Global ads appear to everyone. Library ads only appear to readers viewing that library.
              </p>
            </label>

            {/* Optional link */}
            <label className="block">
              <span className={lbl}>Link when tapped (optional)</span>
              <input value={form.cta_url} onChange={(e) => set("cta_url", e.target.value)} placeholder="https://…" className={fld} />
            </label>

            {/* Placement details */}
            {form.banner_image_url && (
              <label className="block">
                <span className={lbl}>Desktop banner position</span>
                <select value={form.banner_position} onChange={(e) => set("banner_position", e.target.value as BannerPosition)} className={fld}>
                  {(Object.keys(BANNER_POSITION_LABELS) as BannerPosition[]).map((p) => (
                    <option key={p} value={p}>{BANNER_POSITION_LABELS[p]}</option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Middle banners appear on Home, Book pages and book lists (Search, Writers, Genres, Languages). Pages without a middle spot skip it.
                </p>
              </label>
            )}

            {/* Pages */}
            <div>
              <span className={lbl}>Show on pages</span>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.placements.length === 0}
                    onChange={(e) => set("placements", e.target.checked ? [] : ["home"])}
                    className="h-4 w-4 cursor-pointer accent-primary"
                  />
                  <span className="font-semibold">All reader pages</span>
                </label>
                {AD_PAGES.map((pg) => {
                  const on = form.placements.length === 0 || form.placements.includes(pg.key);
                  return (
                    <label
                      key={pg.key}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                        on ? "border-primary/50 bg-primary/5" : "border-border bg-surface-elevated"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => {
                          const current = form.placements.length === 0 ? AD_PAGES.map((x) => x.key) : form.placements;
                          let next = e.target.checked ? [...new Set([...current, pg.key])] : current.filter((k) => k !== pg.key);
                          if (next.length === AD_PAGES.length) next = [];
                          if (next.length === 0 && !e.target.checked) {
                            toast.error("Pick at least one page");
                            return;
                          }
                          set("placements", next);
                        }}
                        className="mt-0.5 h-4 w-4 cursor-pointer accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">{pg.label}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{pg.paths}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Ads never show on Admin, Sign-in or Password reset pages.
              </p>
            </div>


            {/* Auto-close (applies to both popup and banner) */}
            <label className="block">
              <span className={lbl}>
                Auto-close after
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  (0 = stays until dismissed)
                </span>
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={form.auto_close_seconds}
                  onChange={(e) => set("auto_close_seconds", Number(e.target.value))}
                  className={`${fld} flex-1`}
                />
                <select
                  value={form.auto_close_seconds}
                  onChange={(e) => set("auto_close_seconds", Number(e.target.value))}
                  className={`${fld} w-40`}
                >
                  <option value={0}>Manual close</option>
                  <option value={3}>3 seconds</option>
                  <option value={5}>5 seconds</option>
                  <option value={10}>10 seconds</option>
                  <option value={15}>15 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={60}>1 minute</option>
                </select>
              </div>
            </label>


            {/* Schedule + status */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={lbl}>Start date & time</span>
                <input type="datetime-local" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} className={fld} />
              </label>
              <label className="block">
                <span className={lbl}>End date & time</span>
                <input type="datetime-local" value={form.end_date} onChange={(e) => set("end_date", e.target.value)} className={fld} />
              </label>
              <div className="block sm:col-span-2">
                <span className={lbl}>Status</span>
                <div className="flex gap-2">
                  {(["active", "inactive"] as AdStatus[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => set("status", s)}
                      className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold capitalize transition ${
                        form.status === s
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-surface-elevated text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Leave dates empty for an always-on ad. "Inactive" pauses immediately.
                </p>
              </div>
            </div>
          </div>

          {/* LIVE PREVIEW */}
          <div className="lg:sticky lg:top-0 lg:self-start">
            <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
              <Eye className="h-3.5 w-3.5" /> Live preview
            </div>
            <AdPreview ad={previewData} />
            {editingId && (
              <div className="mt-4 rounded-xl border border-border bg-surface/40 p-4">
                <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
                  <BarChart3 className="h-3.5 w-3.5" /> Insights
                </div>
                <AdInsights adId={editingId} />
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-elevated">
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={upsert.isPending || !!uploading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <Save className="h-4 w-4" /> {upsert.isPending ? "Saving…" : "Save advertisement"}
          </button>
        </div>
      </div>
    </div>
  );
}

function UploadSlot({
  label, hint, Icon, aspect, active, uploading, imageUrl, onFile, onClear,
}: {
  label: string;
  hint: string;
  Icon: React.ComponentType<{ className?: string }>;
  aspect: string;
  active: boolean;
  uploading: boolean;
  imageUrl: string;
  onFile: (f: File) => void;
  onClear: () => void;
}) {
  return (
    <div
      className={`rounded-xl border p-3 transition ${
        active ? "border-primary bg-primary/5" : "border-border bg-surface-elevated"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="h-4 w-4" /> {label}
        </div>
        {active && (
          <button type="button" onClick={onClear} className="text-xs text-rose-300 hover:underline">
            Remove
          </button>
        )}
      </div>
      <div className={`${aspect} w-full overflow-hidden rounded-lg border border-border bg-black/30`}>
        {imageUrl ? (
          <SafeImage src={imageUrl} alt={label} className="h-full w-full object-cover" fallback={<div className="grid h-full w-full place-items-center text-center text-[11px] text-muted-foreground">{hint}</div>} />
        ) : (
          <div className="grid h-full w-full place-items-center text-center text-[11px] text-muted-foreground">
            {hint}
          </div>
        )}
      </div>
      <label className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold hover:bg-surface-elevated">
        <Upload className="h-3.5 w-3.5" />
        {uploading ? "Uploading…" : imageUrl ? "Replace" : "Upload"}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          disabled={uploading}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }}
        />
      </label>
    </div>
  );
}
