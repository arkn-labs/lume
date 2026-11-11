/**
 * The office signs in and signs up on the landing. `acesso` names what the person came to do; the
 * card asks for the e-mail either way and opens the password or the sign-up from the answer.
 */
export type AccessMode = "entrar" | "criar";

/**
 * The landing's address with the access card in `mode`. String parameters travel along (an
 * invitation, a message claim); repeated or empty ones are dropped.
 */
export function accessPath(mode: AccessMode, params: Record<string, string | string[] | undefined> = {}) {
  const query = new URLSearchParams({ acesso: mode });
  for (const [key, value] of Object.entries(params)) if (key !== "acesso" && typeof value === "string" && value) query.set(key, value);
  return `/?${query}`;
}

/** Where a session that ended sends the person. */
export const SIGN_IN_PATH = accessPath("entrar");

/** Where a session that starts lands: Início itself, since /app only redirects there (one more round trip). */
export const APP_HOME_PATH = "/app/command-center";

/** The request header in which the proxy tells the /app layouts the address that was asked for. */
export const REQUESTED_PATH_HEADER = "x-lume-requested-path";

/** Resolves a path the way a browser on this site would; the host is never requested. */
const SITE = "https://lume.invalid";
const RETURN_PATH_MAX = 2000;

/**
 * The page of the app to open after signing in, as read from the `returnTo` parameter or the
 * proxy's header. Only a path under /app on this site passes. Another host, `//`, a backslash, a
 * space or a path that climbs out of /app gives undefined, and the person lands on Início. So does
 * an encoded `/` or `\` in the path, which Better Auth refuses in the sign-in's `callbackURL`. The
 * fragment is left out: the browser keeps it and the access card puts it back.
 */
export function returnPath(value: unknown) {
  if (typeof value !== "string" || value.length > RETURN_PATH_MAX || !/^\/app\/[^\\\s]*$/.test(value)) return undefined;
  let url: URL;
  try { url = new URL(value, SITE); } catch { return undefined; }
  if (url.origin !== SITE || !url.pathname.startsWith("/app/") || /%2f|%5c/i.test(url.pathname)) return undefined;
  return `${url.pathname}${url.search}`;
}
