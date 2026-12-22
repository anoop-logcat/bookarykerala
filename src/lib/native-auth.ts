// Native Google sign-in support for the Capacitor (Android/iOS) wrapper.
//
// On the web we keep using the managed OAuth redirect flow. Inside the packaged
// app the WebView cannot run Google's web OAuth page (Google blocks embedded
// user agents), so we call the native GoogleAuth plugin through the Capacitor
// bridge, get a Google ID token, and exchange it for a Supabase session.
//
// The plugin is registered by the native project (see ANDROID.md); we access it
// through `window.Capacitor.Plugins` so the web bundle never imports it.
import { supabase } from "@/integrations/supabase/client";

type GoogleAuthPlugin = {
  signIn: () => Promise<{
    authentication?: { idToken?: string; accessToken?: string };
    idToken?: string;
  }>;
  signOut?: () => Promise<void>;
  initialize?: (opts: Record<string, unknown>) => Promise<void>;
};

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: Record<string, unknown> & { GoogleAuth?: GoogleAuthPlugin };
};

function cap(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/** True when running inside the Android/iOS wrapper (not a normal browser). */
export function isNativeApp(): boolean {
  const c = cap();
  return Boolean(c?.isNativePlatform?.());
}

/** True when the native Google sign-in plugin is available in this build. */
export function hasNativeGoogle(): boolean {
  return isNativeApp() && Boolean(cap()?.Plugins?.GoogleAuth);
}

/**
 * Runs the native Google account picker and signs the user into Supabase with
 * the returned ID token. Returns false when native sign-in is unavailable, so
 * the caller can fall back to the web OAuth flow.
 */
export async function signInWithNativeGoogle(): Promise<boolean> {
  const plugin = cap()?.Plugins?.GoogleAuth;
  if (!plugin) return false;

  try {
    await plugin.initialize?.({
      scopes: ["profile", "email"],
      grantOfflineAccess: false,
    });
  } catch {
    // initialize() is optional on some plugin versions — ignore failures.
  }

  const res = await plugin.signIn();
  const idToken = res?.authentication?.idToken ?? res?.idToken;
  if (!idToken) throw new Error("Google did not return an ID token");

  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: idToken,
  });
  if (error) throw error;
  return true;
}
