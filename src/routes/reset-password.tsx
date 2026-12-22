import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset your password | Bookary" },
      { name: "description", content: "Choose a new password for your Bookary account." },
      { property: "og:title", content: "Reset your password | Bookary" },
      { property: "og:description", content: "Choose a new password for your Bookary account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        // Recovery links arrive with tokens in the URL hash.
        if (window.location.hash.includes("access_token")) {
          const hashParams = new URLSearchParams(window.location.hash.substring(1));
          const access_token = hashParams.get("access_token");
          const refresh_token = hashParams.get("refresh_token");
          if (access_token && refresh_token) {
            const { error: sessionError } = await supabase.auth.setSession({
              access_token,
              refresh_token,
            });
            if (sessionError) throw sessionError;
            window.history.replaceState(null, "", window.location.pathname);
            if (mounted) setReady(true);
            return;
          }
        }
        // Fallback: a recovery session may already be persisted.
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session && mounted) {
          setReady(true);
          return;
        }
        if (mounted) setInvalidLink(true);
      } catch {
        if (mounted) setInvalidLink(true);
      }
    };

    init();
    return () => {
      mounted = false;
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
      window.setTimeout(() => window.location.replace("/home"), 1500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not update your password. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="Bookary" className="h-9 w-auto" />
          <span className="text-xl font-bold tracking-tight">BOOKARY</span>
        </div>

        {invalidLink ? (
          <section aria-labelledby="invalid-heading" className="space-y-4">
            <h1 id="invalid-heading" className="text-2xl font-bold">This reset link has expired</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Password reset links work only once and expire after a short time. Request a fresh link from the sign-in page.
            </p>
            <Button asChild>
              <Link to="/auth">Back to Sign in</Link>
            </Button>
          </section>
        ) : done ? (
          <section aria-labelledby="done-heading" className="space-y-4" role="status">
            <h1 id="done-heading" className="text-2xl font-bold">Password updated</h1>
            <p className="text-sm text-muted-foreground">You're signed in with your new password. Taking you to Bookary…</p>
          </section>
        ) : ready ? (
          <section aria-labelledby="reset-heading" className="space-y-6">
            <div className="space-y-2">
              <KeyRound aria-hidden="true" className="h-10 w-10 text-primary" />
              <h1 id="reset-heading" className="text-2xl font-bold">Choose a new password</h1>
              <p className="text-sm text-muted-foreground">Enter a new password for your Bookary account.</p>
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/15 p-3 text-sm text-destructive">
                {error}
              </div>
            )}

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label htmlFor="new-password" className="text-xs font-medium text-muted-foreground">New password</label>
                <div className="relative mt-1">
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-lg border border-input bg-background/50 py-2 pl-3 pr-12 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                    aria-controls="new-password"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </Button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="text-xs font-medium text-muted-foreground">Confirm new password</label>
                <input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat the new password"
                  className="mt-1 w-full rounded-lg border border-input bg-background/50 px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Updating..." : "Update password"}
              </button>
            </form>
          </section>
        ) : (
          <p className="text-sm text-muted-foreground">Verifying your reset link…</p>
        )}
      </div>
    </div>
  );
}
