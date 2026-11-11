import "server-only";
import { cache } from "react";
import { accessPath, REQUESTED_PATH_HEADER, returnPath } from "./access-paths";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { database } from "./database";
import { ensureOfficeForUser, findOfficeForUser } from "./offices";

/** The office realm's session cookie, plain or with the `__Secure-` prefix used over HTTPS. */
const sessionCookie = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/;

/** A visit with no session cookie, such as an anonymous one to the landing, skips Better Auth. */
export const getSession = cache(async () => {
  const requestHeaders = await headers();
  if (!sessionCookie.test(requestHeaders.get("cookie") ?? "")) return null;
  return auth.api.getSession({ headers: requestHeaders, query: { disableRefresh: true } });
});

/**
 * The sign-in address for a request that has no session. Under /app the proxy names the page that
 * was asked for (src/proxy.ts), and signing in returns to it. Elsewhere the proxy does not run and
 * the header is whatever the client sent, so `returnPath` lets through a page of the app or nothing.
 */
export async function signInPath() {
  return accessPath("entrar", { returnTo: returnPath((await headers()).get(REQUESTED_PATH_HEADER)) });
}

export const requireWorkspace = cache(async () => {
  const session = await getSession();
  if (!session) redirect(await signInPath());
  if (session.user.accountKind === 'client' && !await findOfficeForUser(database, session.user.id)) redirect('/client');
  const office = await ensureOfficeForUser(database, session.user);
  // The session id travels with the context so a privileged step taken later in a long turn can
  // check that the session still exists, instead of trusting a check made minutes earlier.
  return { user: session.user, office, session: { id: session.session?.id } };
});
