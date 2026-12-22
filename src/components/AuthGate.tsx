import { useEffect, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useSession } from "@/lib/auth";
import { BookLoader } from "@/components/BookLoader";
import { isPublicCataloguePath } from "@/lib/content-policy";

// Routes that must stay reachable without a session.
const PUBLIC_PREFIXES = [
  "/auth",
  "/reset-password",
  "/privacy",
  "/terms",
  "/about",
  "/contact",
  "/api/",
  "/.mcp",
  "/.well-known",
  "/.lovable",
  "/mcp",
  "/sitemap.xml",
];

// Exact paths that are public without matching any prefix above.
const PUBLIC_EXACT = ["/"];

function isPublicPath(pathname: string) {
  if (isPublicCataloguePath(pathname)) return true;
  if (PUBLIC_EXACT.includes(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
}

export function AuthGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user, loading } = useSession();
  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const publicPath = isPublicPath(pathname);

  useEffect(() => {
    if (loading || user || publicPath) return;
    navigate({
      to: "/auth",
      search: { redirect: location.href },
      replace: true,
    });
  }, [loading, user, publicPath, navigate, location.href]);

  if (publicPath) return <>{children}</>;
  if (loading || !user) return <BookLoader />;
  return <>{children}</>;
}
