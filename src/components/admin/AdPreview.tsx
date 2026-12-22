import { X } from "lucide-react";
import { SafeImage } from "@/components/SafeImage";
import { MonitorSmartphone, Monitor } from "lucide-react";

export type AdPreviewData = {
  name: string;
  popup_image_url: string;
  banner_image_url: string;
  banner_position: "top" | "middle" | "bottom" | null;
};

/**
 * Shows both creatives side-by-side:
 *  - 9:16 portrait mockup (as it appears on mobile as a popup)
 *  - 16:9 landscape mockup (as it appears on desktop as a banner)
 */
export function AdPreview({ ad }: { ad: AdPreviewData }) {
  return (
    <div className="space-y-4">
      <PreviewCard
        title="Mobile · popup"
        Icon={MonitorSmartphone}
        hint="9:16 portrait"
      >
        {ad.popup_image_url ? (
          <PopupPreview name={ad.name} imageUrl={ad.popup_image_url} />
        ) : (
          <Empty label="Upload a portrait image" />
        )}
      </PreviewCard>

      <PreviewCard
        title={`Desktop · banner${ad.banner_position ? ` · ${ad.banner_position}` : ""}`}
        Icon={Monitor}
        hint="16:9 landscape"
      >
        {ad.banner_image_url ? (
          ad.banner_position === "bottom" ? (
            <BottomBannerPreview name={ad.name} imageUrl={ad.banner_image_url} />
          ) : (
            <InlineBannerPreview
              name={ad.name}
              imageUrl={ad.banner_image_url}
              position={ad.banner_position ?? "top"}
            />
          )
        ) : (
          <Empty label="Upload a landscape image" />
        )}
      </PreviewCard>
    </div>
  );
}

function PreviewCard({
  title, Icon, hint, children,
}: {
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-[11px] uppercase tracking-wider text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5" /> {title}
        </span>
        <span>{hint}</span>
      </div>
      {children}
    </div>
  );
}

function Empty({ label }: { label: string }) {
  return (
    <div className="grid h-40 place-items-center rounded-xl border border-dashed border-border bg-surface/40 text-xs text-muted-foreground">
      {label}
    </div>
  );
}

function Frame({ children, tall }: { children: React.ReactNode; tall?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-gradient-to-br from-zinc-900 to-zinc-800">
      <div className={`relative w-full overflow-hidden bg-[linear-gradient(135deg,#1a1a2e_0%,#16213e_100%)] ${tall ? "h-80" : "h-56"}`}>
        {children}
      </div>
    </div>
  );
}

function PopupPreview({ name, imageUrl }: { name: string; imageUrl: string }) {
  return (
    <Frame tall>
      <div className="absolute inset-0 grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
        <div className="relative w-[45%] max-w-[190px] overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
          <button type="button" className="absolute right-2 top-2 z-10 grid h-6 w-6 place-items-center rounded-full bg-black/50 text-white">
            <X className="h-3 w-3" />
          </button>
          <div className="aspect-[9/16] w-full overflow-hidden bg-black/40">
            <SafeImage src={imageUrl} alt={name} className="h-full w-full object-cover" />
          </div>
        </div>
      </div>
    </Frame>
  );
}

function InlineBannerPreview({
  name, imageUrl, position,
}: { name: string; imageUrl: string; position: "top" | "middle" | "bottom" }) {
  return (
    <Frame>
      <div className="flex h-full flex-col gap-2 p-3">
        {position !== "top" && <FakeBlock h="h-6" />}
        {position === "middle" && <FakeBlock h="h-4" />}
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="aspect-[16/9] w-full bg-black/30">
            <SafeImage src={imageUrl} alt={name} className="h-full w-full object-cover" />
          </div>
        </div>
        {position !== "bottom" && <FakeBlock h="h-4" />}
      </div>
    </Frame>
  );
}

function BottomBannerPreview({ name, imageUrl }: { name: string; imageUrl: string }) {
  return (
    <Frame>
      <div className="flex h-full flex-col justify-between p-3">
        <div className="flex flex-col gap-2">
          <FakeBlock h="h-6" />
          <FakeBlock h="h-10" />
        </div>
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="aspect-[16/9] w-full bg-black/40">
            <SafeImage src={imageUrl} alt={name} className="h-full w-full object-cover" />
          </div>
        </div>
      </div>
    </Frame>
  );
}

function FakeBlock({ h }: { h: string }) {
  return <div className={`${h} rounded-md bg-white/5`} />;
}
