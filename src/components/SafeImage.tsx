import { useState, type ImgHTMLAttributes, type ReactNode, type Ref } from "react";
import { resolveImageUrl } from "@/lib/image-url";

type SafeImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src?: string | null;
  bucket?: string;
  fallback?: ReactNode;
  ref?: Ref<HTMLImageElement>;
};

/** Failed image state belongs to its URL, so newly saved images retry immediately. */
export function SafeImage({ src, bucket, fallback = null, onError, ...props }: SafeImageProps) {
  const resolved = resolveImageUrl(src, bucket);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!resolved || failedUrl === resolved) return <>{fallback}</>;
  return <img {...props} src={resolved} onError={(event) => {
    setFailedUrl(resolved);
    onError?.(event);
  }} />;
}