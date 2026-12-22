import { useEffect } from "react";
import { X } from "lucide-react";
import { trackAdEvent, type BannerPosition } from "@/lib/ads";
import { useSponsorAd } from "@/lib/use-sponsor-ad";
import { SafeImage } from "@/components/SafeImage";

const safeUrl = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);

/** Inline sponsor banner (top of page or between sections). Desktop only. */
export function AdBanner({ position, className = "" }: { position: Exclude<BannerPosition, "bottom">; className?: string }) {
  const { ad, close } = useSponsorAd(position);

  useEffect(() => {
    if (!ad) return;
    trackAdEvent(ad.id, "impression");
    const secs = Number(ad.auto_close_seconds ?? 0);
    if (secs > 0) {
      const t = setTimeout(close, secs * 1000);
      return () => clearTimeout(t);
    }
  }, [ad, close]);

  if (!ad) return null;
  const href = safeUrl(ad.cta_url);

  const img = (
    <div className="aspect-[16/9] w-full overflow-hidden rounded-2xl border border-border bg-black/30">
      <SafeImage
        src={ad.banner_image_url ?? ad.image_url}
        alt={ad.name}
        decoding="async"
        className="h-full w-full object-cover"
      />
    </div>
  );

  return (
    <section aria-label="Sponsored" className={`relative mx-auto mb-6 hidden max-w-3xl md:block ${className}`}>
      <button
        type="button"
        aria-label="Dismiss advertisement"
        onClick={close}
        className="absolute right-2 top-2 z-10 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
      >
        <X className="h-4 w-4" />
      </button>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="block cursor-pointer"
          onClick={() => trackAdEvent(ad.id, "click")}
        >
          {img}
        </a>
      ) : (
        img
      )}
    </section>
  );
}
