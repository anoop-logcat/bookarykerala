import { LayoutGrid } from "lucide-react";
import type { Advertisement, BannerPosition } from "@/lib/ads";
import { AD_PAGES, normalizePlacements, type AdPageKey } from "@/lib/ad-placements";
import { AD_SLOTS } from "@/components/AdSlot";

type SponsorSlot = "popup" | BannerPosition;

/** Pages that have a "middle of page" spot for sponsor banners. */
const MIDDLE_PAGES = new Set<AdPageKey>(["home", "book", "search", "writers", "genres", "languages"]);

type GoogleUnit = { name: string; slot: string; where: string; live: boolean; note: string };

const PAUSED_NOTE = "Paused — Google ads run on book pages only until AdSense approves the site";

/** Google AdSense units placed on each page, and whether they can serve today. */
const GOOGLE_UNITS: Partial<Record<AdPageKey, GoogleUnit[]>> = {
  home: [
    { name: "Home display banner", slot: AD_SLOTS.homeDisplay.slot, where: "Above “The full collection”", live: false, note: PAUSED_NOTE },
    { name: "Catalogue in-feed", slot: AD_SLOTS.catalogueInFeed.slot, where: "After every 12 books", live: false, note: PAUSED_NOTE },
  ],
  search: [{ name: "Catalogue in-feed", slot: AD_SLOTS.catalogueInFeed.slot, where: "After every 12 books", live: false, note: PAUSED_NOTE }],
  writers: [{ name: "Catalogue in-feed", slot: AD_SLOTS.catalogueInFeed.slot, where: "After every 12 books", live: false, note: PAUSED_NOTE }],
  genres: [{ name: "Catalogue in-feed", slot: AD_SLOTS.catalogueInFeed.slot, where: "After every 12 books", live: false, note: PAUSED_NOTE }],
  languages: [{ name: "Catalogue in-feed", slot: AD_SLOTS.catalogueInFeed.slot, where: "After every 12 books", live: false, note: PAUSED_NOTE }],
  libraries: [{ name: "Library profile in-feed", slot: AD_SLOTS.profileInFeed.slot, where: "After every 4 posts", live: false, note: PAUSED_NOTE }],
  book: [
    {
      name: "Book in-article",
      slot: AD_SLOTS.bookInArticle.slot,
      where: "Below the description, above Reviews",
      live: true,
      note: "Shows when the book has a description of 300+ characters",
    },
  ],
};

function usable(ad: Advertisement) {
  if (ad.status !== "active") return false;
  return !(ad.end_date && new Date(ad.end_date).getTime() < Date.now());
}

function slotOf(ad: Advertisement): SponsorSlot[] {
  const out: SponsorSlot[] = [];
  if (ad.popup_image_url || (!ad.banner_image_url && ad.type === "popup")) out.push("popup");
  if (ad.banner_image_url || (!ad.popup_image_url && ad.type === "banner")) out.push((ad.banner_position ?? "top") as BannerPosition);
  return out;
}

function SponsorCell({ names, available = true }: { names: string[]; available?: boolean }) {
  if (!available) return <span className="text-muted-foreground/60">No spot</span>;
  if (names.length === 0) return <span className="text-muted-foreground">Empty</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {names.map((n, i) => (
        <span
          key={n + i}
          className={`rounded-full border px-2 py-0.5 text-[11px] ${
            i === 0 ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground line-through"
          }`}
          title={i === 0 ? "Showing here" : "Waiting — only the newest ad shows in a spot"}
        >
          {n}
        </span>
      ))}
    </div>
  );
}

/**
 * Admin overview: every reader page, every ad spot on it, and which ad fills it.
 */
export function AdPlacementMap({ ads }: { ads: Advertisement[] }) {
  const live = ads.filter(usable);
  const namesFor = (page: AdPageKey, slot: SponsorSlot) =>
    live
      .filter((ad) => {
        const chosen = normalizePlacements(ad.placements);
        return slotOf(ad).includes(slot) && (chosen.length === 0 || chosen.includes(page));
      })
      .map((ad) => ad.name);

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface/40 p-4">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <LayoutGrid className="h-4 w-4 text-primary" /> Where ads appear
        </h3>
        <p className="text-xs text-muted-foreground">
          Every page readers can open, each ad spot on it, and what fills it. Edit an ad to change its pages. Admin, Sign-in and
          Password reset pages never show ads. Struck-through names are waiting because a newer ad already fills that spot.
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="mobile-stack w-full text-sm">
          <thead className="bg-surface/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Page</th>
              <th className="px-3 py-2">Mobile popup</th>
              <th className="px-3 py-2">Top of page</th>
              <th className="px-3 py-2">Middle of page</th>
              <th className="px-3 py-2">Corner card</th>
              <th className="px-3 py-2">Google ads</th>
            </tr>
          </thead>
          <tbody>
            {AD_PAGES.map((pg) => {
              const google = GOOGLE_UNITS[pg.key] ?? [];
              return (
                <tr key={pg.key} className="border-t border-border/60 align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{pg.label}</div>
                    <div className="text-[11px] text-muted-foreground">{pg.paths}</div>
                  </td>
                  <td className="px-3 py-2 text-xs"><SponsorCell names={namesFor(pg.key, "popup")} /></td>
                  <td className="px-3 py-2 text-xs"><SponsorCell names={namesFor(pg.key, "top")} /></td>
                  <td className="px-3 py-2 text-xs">
                    <SponsorCell names={namesFor(pg.key, "middle")} available={MIDDLE_PAGES.has(pg.key)} />
                  </td>
                  <td className="px-3 py-2 text-xs"><SponsorCell names={namesFor(pg.key, "bottom")} /></td>
                  <td className="px-3 py-2 text-xs">
                    {google.length === 0 ? (
                      <span className="text-muted-foreground/60">None</span>
                    ) : (
                      <ul className="space-y-1.5">
                        {google.map((g) => (
                          <li key={g.name}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`h-1.5 w-1.5 rounded-full ${g.live ? "bg-emerald-400" : "bg-amber-400"}`} />
                              <span className="font-medium">{g.name}</span>
                              <span className="text-muted-foreground">· {g.slot}</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground">{g.where}</div>
                            <div className={`text-[11px] ${g.live ? "text-emerald-300" : "text-amber-300"}`}>{g.note}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Popups show on phones once per visit. Banners and corner cards show on computers and stay closed for the visit once a
        reader closes them. Google ads are hidden from staff accounts — turn on “Preview slots” below to see them while signed in.
      </p>
    </div>
  );
}
