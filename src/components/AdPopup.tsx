import { useEffect } from "react";
import { X } from "lucide-react";
import { trackAdEvent } from "@/lib/ads";
import { useSponsorAd } from "@/lib/use-sponsor-ad";
import { SafeImage } from "@/components/SafeImage";


const safeUrl = (u: string | null | undefined) =>
  u && /^https?:\/\//i.test(u) ? u : null;

/** Mobile popup sponsor ad — shown once per session per ad, only on its chosen pages. */
export function AdPopup() {
  const { ad, close } = useSponsorAd("popup");

  useEffect(() => {
    if (!ad) return;
    trackAdEvent(ad.id, "impression");
    const seconds = Number(ad.auto_close_seconds ?? 0);
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    const t = setTimeout(close, seconds * 1000);
    return () => clearTimeout(t);
  }, [ad, close]);

  if (!ad) return null;
  const href = safeUrl(ad.cta_url);
  const onClick = () => trackAdEvent(ad.id, "click");

  const media = (
    <div className="aspect-[9/16] w-full bg-black/40">
      <SafeImage src={ad.popup_image_url ?? ad.image_url} alt={ad.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm md:hidden"
      onClick={() => close()}
    >
      <div
        className="relative w-full max-w-xs overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close advertisement"
          onClick={() => close()}
          className="absolute -right-2 -top-2 z-20 grid h-10 w-10 cursor-pointer place-items-center rounded-full border-2 border-white bg-black text-white shadow-xl hover:bg-rose-600 active:scale-95"
        >
          <X className="h-5 w-5" strokeWidth={3} />
        </button>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className="block">
            {media}
          </a>
        ) : (
          media
        )}
      </div>
    </div>
  );
}
