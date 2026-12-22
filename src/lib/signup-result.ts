/** A successful signup without a session still needs email confirmation. */
export function signupNeedsConfirmation(result: { session: unknown | null }): boolean {
  return result.session === null;
}

/** Confirmation failures must not silently look like an ordinary sign-in visit. */
export function confirmationCallbackError(query: string, hash: string): string | null {
  for (const value of [query, hash.replace(/^#/, "")]) {
    const params = new URLSearchParams(value);
    if (!params.has("error") && !params.has("error_code")) continue;
    if (params.get("error_code") === "otp_expired") {
      return "This email link has expired or has already been used. Try signing in if you already confirmed your account, or create your account again to request a new confirmation link.";
    }
    return params.get("error_description") || "Could not confirm your email. Please try again.";
  }
  return null;
}