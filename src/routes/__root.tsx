import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportAppError } from "../lib/error-reporting";
import { safeJsonLd } from "@/lib/json-ld";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "sonner";
import { LibraryProvider } from "@/lib/library";
import { AdPopup } from "@/components/AdPopup";
import { AdBottomBanner } from "@/components/AdBottomBanner";
import { registerServiceWorker } from "@/lib/register-sw";
import { installOverlayBackHandler } from "@/lib/overlay-back";
import { InstallPrompt } from "@/components/InstallPrompt";
import { pingVisitor } from "@/lib/visitor-tracker";
import { setupOfflinePersistence } from "@/lib/query-persist";
import { useSyncManager } from "@/lib/sync-manager";
import { AuthGate } from "@/components/AuthGate";



function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for has wandered off the shelf.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Back to the library
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: import("@tanstack/react-router").ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportAppError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Something broke a spine</h1>
        <p className="mt-2 text-sm text-muted-foreground">An unexpected error occurred. Please try again.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => { router.invalidate(); reset(); }}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Try again
          </button>
          <a href="/" className="rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-accent/10">Home</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#1e1b4b" },
      { name: "google-adsense-account", content: "ca-pub-9114941752959106" },
      { name: "google-site-verification", content: "GZ04zJiDhxP3EemBySmJt2ws6WWlWVZQvcx7-3bljDo" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Bookary" },
      // Sitewide defaults only — page-specific title/description/og:title/og:url
      // live on each leaf route so shared links never resolve to the homepage.
      { property: "og:site_name", content: "Bookary" },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "ml_IN" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    // AdSense loader is injected by <GoogleAdsBottom /> for non-staff visitors only,
    // so admins/librarians never load ads. The verification meta tag above stays site-wide.

    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Serif+Malayalam:wght@500;700&family=Manjari:wght@400;700&display=swap" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/pwa-192.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/pwa-192.png" },
      // iOS PWA splash screens (apple-touch-startup-image)
      { rel: "apple-touch-startup-image", href: "/splash-1290x2796.png", media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)" },
      { rel: "apple-touch-startup-image", href: "/splash-1179x2556.png", media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)" },
      { rel: "apple-touch-startup-image", href: "/splash-1284x2778.png", media: "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)" },
      { rel: "apple-touch-startup-image", href: "/splash-1170x2532.png", media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)" },
      { rel: "apple-touch-startup-image", href: "/splash-1125x2436.png", media: "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)" },
      { rel: "apple-touch-startup-image", href: "/splash-828x1792.png", media: "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2)" },
      { rel: "apple-touch-startup-image", href: "/splash-750x1334.png", media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)" },
      { rel: "apple-touch-startup-image", href: "/splash-1640x2360.png", media: "(device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2)" },
      { rel: "apple-touch-startup-image", href: "/splash-2048x2732.png", media: "(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2)" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: safeJsonLd({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://bookary.in/#organization",
              name: "Bookary",
              url: "https://bookary.in/",
              logo: "https://bookary.in/logo.png",
            },
            {
              "@type": "WebSite",
              "@id": "https://bookary.in/#website",
              name: "Bookary",
              url: "https://bookary.in/",
              inLanguage: "ml",
              publisher: { "@id": "https://bookary.in/#organization" },
              potentialAction: {
                "@type": "SearchAction",
                target: {
                  "@type": "EntryPoint",
                  urlTemplate: "https://bookary.in/search?q={search_term_string}",
                },
                "query-input": "required name=search_term_string",
              },
            },
          ],
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ml" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  
  // Initialize background sync manager
  useSyncManager();


  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_OUT") queryClient.clear();
      else queryClient.invalidateQueries({ queryKey: ["profile"] });
    });
    return () => sub.subscription.unsubscribe();
  }, [queryClient]);

  // Register the service worker (guarded — production only, not in preview/iframe).
  useEffect(() => { 
    if (typeof window !== "undefined") {
      registerServiceWorker(); 
    }
  }, []);

  // Hardware/browser back closes any open modal, drawer or popup first.
  useEffect(() => installOverlayBackHandler(), []);


  // Old full-query persistence in localStorage could exceed Android WebView
  // quotas and break auth session writes. Clean it up, then restore the new
  // IndexedDB-backed offline cache (whitelisted heavy queries only).
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem("bookary-qc");
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith("bookary.offline.catalog-v"))
      .forEach((k) => window.localStorage.removeItem(k));
  }, []);

  useEffect(() => setupOfflinePersistence(queryClient), [queryClient]);


  // Anonymous + signed-in visitor tracking. Fires on mount and on route change,
  // deduped inside pingVisitor so repeat renders don't spam the table.
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Skip API/admin/preview paths — we only care about reader-facing pages.
    if (pathname.startsWith("/api/") || pathname.startsWith("/.lovable")) return;
    pingVisitor(pathname);
  }, [pathname]);



  return (
    <QueryClientProvider client={queryClient}>
      <LibraryProvider>
        <AuthGate>
          <Outlet />
        </AuthGate>
        <AdPopup />
        <AdBottomBanner />
        <InstallPrompt />
        <Toaster theme="dark" position="top-right" richColors />
      </LibraryProvider>
    </QueryClientProvider>
  );
}
