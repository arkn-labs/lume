/**
 * Dedicated office authentication routes (`/sign-in` and `/sign-up`).
 */
export type AccessMode = "entrar" | "criar";

/**
 * Builds the authentication route for `mode`. String parameters travel along (an invitation, a
 * message claim, a post-login destination); `acesso`, repeated, or empty ones are dropped.
 */
export function accessPath(mode: AccessMode, params: Record<string, string | string[] | undefined> = {}) {
  const base = mode === "criar" ? "/sign-up" : "/sign-in";
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key !== "acesso" && typeof value === "string" && value) query.set(key, value);
  }
  const search = query.toString();
  return search ? `${base}?${search}` : base;
}

/** Where a session that ended sends the person. */
export const SIGN_IN_PATH = accessPath("entrar");

/** Where a session that starts lands: Início itself, since /app only redirects there (one more round trip). */
export const APP_HOME_PATH = "/app/command-center";
