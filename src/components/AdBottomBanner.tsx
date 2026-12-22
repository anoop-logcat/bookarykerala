import { useEffect } from "react";
import { X } from "lucide-react";
import { trackAdEvent } from "@/lib/ads";
import { useSponsorAd } from "@/lib/use-sponsor-ad";
import { SafeImage } from "@/components/SafeImage";


const safeUrl = (u: string | null | undefined) =>
  u && /^https?:\/\//i.test(u) ? u : null;

/**
 * Sticky sponsor card in the bottom corner on desktop (image only). Kept small
 * so it never covers page content.
 */
export function AdBottomBanner() {
  const { ad, close: dismiss } = useSponsorAd("bottom");

  useEffect(() => {
    if (!ad) return;
    trackAdEvent(ad.id, "impression");
    const secs = Number(ad.auto_close_seconds ?? 0);
    if (secs > 0) {
      const t = setTimeout(dismiss, secs * 1000);
      return () => clearTimeout(t);
    }
  }, [ad, dismiss]);

  if (!ad) return null;

  const onClick = () => trackAdEvent(ad.id, "click");
  const href = safeUrl(ad.cta_url);

  const media = (
    <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-black/40">
      <SafeImage src={ad.banner_image_url ?? ad.image_url} alt={ad.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
    </div>
  );

  return (
    <div className="fixed bottom-4 right-4 z-[90] hidden w-80 md:block lg:w-96" aria-label="Sponsored">
      <div className="relative shadow-2xl">
        <button
          type="button"
          aria-label="Dismiss advertisement"
          onClick={dismiss}
          className="absolute right-2 top-2 z-10 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
        >
          <X className="h-4 w-4" />
        </button>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="block cursor-pointer" onClick={onClick}>
            {media}
          </a>
        ) : (
          media
        )}
      </div>
    </div>
  );
}
