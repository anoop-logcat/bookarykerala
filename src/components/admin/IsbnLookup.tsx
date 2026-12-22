import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Camera, ScanBarcode } from "lucide-react";
import { SafeImage } from "@/components/SafeImage";
import { lookupIsbn, normalizeIsbn, type IsbnDetails } from "@/lib/isbn";
import { lookupChinthaIsbn } from "@/lib/isbn-publishers.functions";
import { supabase } from "@/integrations/supabase/client";

async function fromCatalogue(isbn: string): Promise<IsbnDetails | null> {
  const { data, error } = await supabase.from("books").select("title,title_ml,author,author_ml,publisher,genre,language,pages,published_year,description,cover_url").eq("isbn", isbn).limit(1).maybeSingle();
  if (error || !data) return null;
  const b = data as Record<string, string | number | null>;
  const str = (k: string) => (b[k] == null ? "" : String(b[k]));
  return { isbn, title: str("title_ml") || str("title"), author: str("author_ml") || str("author"), publisher: str("publisher"), genre: str("genre"), language: str("language"), pages: str("pages"), year: str("published_year"), description: str("description"), coverUrl: str("cover_url"), source: "Bookary catalogue" };
}

export function IsbnLookup({ onApply }: { onApply: (details: IsbnDetails) => void }) {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [applied, setApplied] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef<AbortController | null>(null);
  const lookup = useMutation({ mutationFn: (isbn: string) => {
    request.current?.abort();
    request.current = new AbortController();
    return lookupIsbn(isbn, request.current.signal, { catalogue: fromCatalogue, chintha: (code) => lookupChinthaIsbn({ data: { isbn: code } }) });
  } });
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!scanning) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    const element = video.current;
    const run = async () => {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("Camera needs HTTPS and a supported browser. You can type the ISBN instead.");
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (cancelled || !element) return;
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: "environment" } }, audio: false }, element, (result, _error, controls) => {
          if (cancelled || !result) return;
          const isbn = normalizeIsbn(result.getText());
          if (!isbn) { setCameraError("This code is not a valid book ISBN. Try the 978/979 barcode or type the ISBN."); return; }
          controls.stop();
          cancelled = true;
          setCode(isbn);
          setScanning(false);
          setApplied(false);
          lookup.mutate(isbn);
        });
        stop = () => controls.stop();
        if (cancelled) stop();
      } catch (error) {
        if (cancelled) return;
        const denied = error instanceof Error && error.name === "NotAllowedError";
        setCameraError(denied ? "Camera access was denied. Allow camera access in your browser, or type the ISBN." : error instanceof Error && error.message.includes("HTTPS") ? error.message : "Could not start the camera. Close other camera apps, try another browser, or type the ISBN.");
        setScanning(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
      stop?.();
      const stream = element?.srcObject;
      if (stream instanceof MediaStream) stream.getTracks().forEach(track => track.stop());
      if (element) element.srcObject = null;
    };
  }, [scanning]);
  const details = lookup.data?.details;
  return <section aria-label="ISBN lookup" className="mb-4 rounded-xl border border-border bg-background/50 p-3 space-y-3">
    <h3 className="flex items-center gap-2 text-sm font-semibold"><ScanBarcode className="h-4 w-4 text-primary" /> Scan or enter ISBN</h3>
    <p className="text-xs text-muted-foreground">Scan the book’s ISBN barcode (978/979) or an ISBN-bearing QR code. Availability varies, especially for Malayalam books.</p>
    <div className="flex flex-wrap gap-2">
      <input aria-label="ISBN" placeholder="e.g. 9780753555194" value={code} disabled={lookup.isPending || scanning} onChange={e => { setCode(e.target.value); lookup.reset(); setApplied(false); }} onKeyDown={e => { if (e.key === "Enter" && code.trim()) { e.preventDefault(); setApplied(false); lookup.mutate(code); } }} className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      <button type="button" disabled={!code.trim() || lookup.isPending || scanning} onClick={() => { setApplied(false); lookup.mutate(code); }} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">{lookup.isPending ? "Looking up…" : "Look up ISBN"}</button>
      <button type="button" disabled={lookup.isPending} onClick={() => { setCameraError(""); setScanning(s => !s); }} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"><Camera className="h-4 w-4" />{scanning ? "Stop camera" : "Scan with camera"}</button>
    </div>
    {scanning && <div className="space-y-2"><video ref={video} autoPlay muted playsInline aria-label="Barcode camera preview" className="aspect-video w-full rounded-lg bg-background object-cover" /><p className="text-xs text-muted-foreground">Hold the barcode steady in good light. The camera stops after a valid ISBN is read.</p></div>}
    {cameraError && <p role="alert" className="text-xs text-destructive">{cameraError}</p>}
    {lookup.isError && <p role="alert" className="text-xs text-destructive">{lookup.error instanceof Error ? lookup.error.message : "Lookup failed. Please try again."}</p>}
    {lookup.data && <p role="status" className="text-xs text-muted-foreground">{lookup.data.message}</p>}
    {details && <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex gap-3">
        <SafeImage src={details.coverUrl} alt={`Cover of ${details.title}`} width={64} height={96} className="h-24 w-16 shrink-0 rounded object-cover" fallback={<div className="flex h-24 w-16 shrink-0 items-center justify-center rounded bg-surface text-xs text-muted-foreground">No cover</div>} />
        <div className="min-w-0 text-xs space-y-1"><p className="text-sm font-semibold">{details.title}</p><p>{details.author || "Author not supplied"}</p><p>{details.publisher || "Publisher not supplied"}</p><p>{[details.year, details.pages && `${details.pages} pages`, details.language].filter(Boolean).join(" · ")}</p><p className="text-muted-foreground">ISBN {details.isbn} · Source: {details.source}</p></div>
      </div>
      <button type="button" disabled={applied} onClick={() => { onApply(details); setApplied(true); }} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">{applied ? "Details filled — review below" : "Fill empty fields"}</button>
    </div>}
  </section>;
}
