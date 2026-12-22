import { useState, useEffect, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Eye, EyeOff, Mail, RefreshCw, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmationCallbackError, signupNeedsConfirmation } from "@/lib/signup-result";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in or Create an Account | Bookary" },
      { name: "description", content: "Sign in to Bookary to borrow library books and manage your reading." },
      { property: "og:title", content: "Sign in or Create an Account | Bookary" },
      { property: "og:description", content: "Sign in to Bookary to borrow library books and manage your reading." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const searchParams =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search)
      : null;
  const redirect = resolveRedirect(searchParams?.get("redirect") ?? null);

  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const isSignup = mode === "signup";

  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        const callbackError = confirmationCallbackError(window.location.search, window.location.hash);
        if (callbackError) {
          setError(callbackError);
          window.history.replaceState(null, "", `/auth?redirect=${encodeURIComponent(redirect)}`);
          return;
        }
        // 1. Explicitly parse #access_token and #refresh_token from OAuth redirect hash
        if (
          typeof window !== "undefined" &&
          window.location.hash.includes("access_token")
        ) {
          const hashParams = new URLSearchParams(
            window.location.hash.substring(1)
          );
          const access_token = hashParams.get("access_token");
          const refresh_token = hashParams.get("refresh_token");

          if (access_token && refresh_token) {
            const { data, error: sessionError } =
              await supabase.auth.setSession({
                access_token,
                refresh_token,
              });

            if (sessionError) throw sessionError;

            if (data.session && mounted) {
              // Drop tokens from the address bar before leaving.
              window.history.replaceState(null, "", window.location.pathname);
              finishSignIn(redirect);
              return;
            }
          }
        }

        // 2. Check if a valid session is already persisted
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session && mounted) {
          finishSignIn(redirect);
          return;
        }
      } catch (err: any) {
        if (mounted) {
          setError(err?.message || "Failed to complete authentication.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initAuth();

    // 3. Fallback listener for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && mounted) {
        finishSignIn(redirect);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [redirect]);

  const google = async () => {
    try {
      setBusy(true);
      setError(null);
      rememberRedirect(redirect);
      const redirectUri = `${window.location.origin}/auth`;
      if (import.meta.env.VITE_AUTH_OAUTH_MODE === "supabase") {
        // Self-hosted backend with its own Google OAuth credentials.
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: redirectUri },
        });
        if (error) throw error;
        return;
      }
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: redirectUri,
      });
      if (result.error) throw result.error;
      if ("redirected" in result && result.redirected) return;
      finishSignIn(resolveRedirect(null));
    } catch (err: any) {
      const message = err?.message || "";
      setError(
        /cancel/i.test(message)
          ? "Google sign-in was cancelled. Please try again."
          : /popup/i.test(message)
            ? "Your browser blocked the Google window. Allow pop-ups and try again."
            : message || "Failed to sign in with Google.",
      );
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    if (!confirmationEmail || busy) return;
    setBusy(true);
    setError(null);
    setResent(false);
    try {
      rememberRedirect(redirect);
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: confirmationEmail,
        options: { emailRedirectTo: `${window.location.origin}/auth` },
      });
      if (error) throw error;
      setResent(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not resend the confirmation email. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const sendResetLink = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setResetSent(false);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setResetSent(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not send the reset email. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      if (isSignup) {
        rememberRedirect(redirect);
        const signupEmail = email.trim();
        const { data, error } = await supabase.auth.signUp({
          email: signupEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth`,
            data: {
              full_name: name,
            },
          },
        });
        if (error) throw error;
        if (signupNeedsConfirmation(data)) {
          setConfirmationEmail(signupEmail);
          setPassword("");
          setShowPassword(false);
          setResent(false);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
      }
      finishSignIn(redirect);
    } catch (err: any) {
      setError(err?.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="text-sm text-muted-foreground">Verifying session...</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Left side brand banner */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 bg-gradient-to-br from-purple-950 via-slate-900 to-black border-r border-border/40">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="Bookary" className="h-9 w-auto" />
          <span className="text-xl font-bold tracking-tight">BOOKARY</span>
        </div>

        <div className="max-w-md space-y-4">
          <h2 className="text-4xl font-extrabold tracking-tight">
            <span className="text-primary">വായന</span> never ends.
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Sign in to rent volumes for 30 days, save the books you love, and keep a diary of your reading journey.
          </p>
        </div>

        <p className="text-xs text-muted-foreground">
          © Bookary — A reading sanctuary.
        </p>
      </div>

      {/* Right side form */}
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          {forgotMode ? (
            <section aria-labelledby="forgot-heading" className="space-y-6">
              <Mail aria-hidden="true" className="h-10 w-10 text-primary" />
              <div className="space-y-3">
                <h1 id="forgot-heading" className="text-2xl font-bold">Reset your password</h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Enter the email you use for Bookary and we'll send you a link to choose a new password.
                </p>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {resetSent && (
                <p role="status" className="text-sm text-primary">
                  Reset link sent to <strong className="break-all">{email}</strong>. Check your inbox and spam folder.
                </p>
              )}
              <form onSubmit={sendResetLink} className="space-y-4">
                <div>
                  <label htmlFor="forgot-email" className="text-xs font-medium text-muted-foreground">Email</label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-input bg-background/50 px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? "Sending..." : resetSent ? "Resend reset link" : "Send reset link"}
                </button>
              </form>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setForgotMode(false);
                  setResetSent(false);
                  setError(null);
                }}
              >
                <ArrowLeft aria-hidden="true" /> Back to Sign in
              </Button>
            </section>
          ) : confirmationEmail ? (
            <section aria-labelledby="confirmation-heading" className="space-y-6">
              <Mail aria-hidden="true" className="h-10 w-10 text-primary" />
              <div className="space-y-3" role="status">
                <h1 id="confirmation-heading" className="text-2xl font-bold">Check your email</h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  We've sent a confirmation link to <strong className="break-all text-foreground">{confirmationEmail}</strong>.
                  {" "}Click the link in your email to activate your Bookary account and start reading.
                </p>
                <p className="text-sm text-muted-foreground">Can't find it? Check your spam or junk folder.</p>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {resent && <p role="status" className="text-sm text-primary">Confirmation email resent. Please check your inbox.</p>}
              <div className="flex flex-col gap-3">
                <Button type="button" variant="outline" disabled={busy} onClick={resendConfirmation}>
                  <RefreshCw aria-hidden="true" />
                  {busy ? "Sending..." : "Resend confirmation email"}
                </Button>
                <Button type="button" disabled={busy} onClick={() => {
                  setEmail(confirmationEmail);
                  setConfirmationEmail(null);
                  setMode("signin");
                  setError(null);
                  setResent(false);
                }}>
                  <ArrowLeft aria-hidden="true" /> Back to Sign in
                </Button>
              </div>
            </section>
          ) : (
          <>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {isSignup ? "Create your Bookary account" : "Sign in to Bookary"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {isSignup
                ? "Just a few details to get started."
                : "Welcome back — pick how you'd like to sign in."}
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-lg bg-destructive/15 p-3 text-sm text-destructive border border-destructive/20">
              {error}
            </div>
          )}

          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={google}
            disabled={busy}
            className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-3 font-medium text-white shadow-lg transition-all hover:opacity-95 disabled:opacity-50"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or use email
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Email / Password Form */}
          <form onSubmit={submit} className="space-y-4">
            {isSignup && (
              <div>
                <label className="text-xs font-medium text-muted-foreground">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1 w-full rounded-lg border border-input bg-background/50 px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-muted-foreground">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-input bg-background/50 px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="text-xs font-medium text-muted-foreground">Password</label>
                {!isSignup && (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setError(null);
                      setResetSent(false);
                    }}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1">
                <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-input bg-background/50 pl-3 pr-12 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                  aria-controls="auth-password"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Loading..." : isSignup ? "Create account" : "Sign in"}
            </button>
          </form>

          <div className="text-center text-xs text-muted-foreground">
            {isSignup ? "Already have an account?" : "New to Bookary?"}{" "}
            <button
              type="button"
              onClick={() => {
                setMode(isSignup ? "signin" : "signup");
                setShowPassword(false);
                setError(null);
              }}
              className="font-medium text-primary hover:underline"
            >
              {isSignup ? "Sign in" : "Create account"}
            </button>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
const REDIRECT_KEY = "bookary:auth-redirect";

/** Only same-origin app paths are allowed as post-sign-in destinations. */
function safePath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.startsWith("/auth") || value.includes("oauth")) return null;
  return value;
}

function resolveRedirect(fromQuery: string | null): string {
  const direct = safePath(fromQuery);
  if (direct) return direct;
  if (typeof window !== "undefined") {
    try {
      const stored = safePath(window.sessionStorage.getItem(REDIRECT_KEY));
      if (stored) return stored;
    } catch {
      /* storage unavailable */
    }
  }
  return "/home";
}

function rememberRedirect(path: string) {
  try {
    window.sessionStorage.setItem(REDIRECT_KEY, path);
  } catch {
    /* storage unavailable */
  }
}

function finishSignIn(path: string) {
  try {
    window.sessionStorage.removeItem(REDIRECT_KEY);
  } catch {
    /* storage unavailable */
  }
  window.location.replace(path);
}
