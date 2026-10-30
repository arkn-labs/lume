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
