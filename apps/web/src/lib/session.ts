import "server-only";
import { cache } from "react";
import { SIGN_IN_PATH } from "./access-paths";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { database } from "./database";
import { ensureOfficeForUser, findOfficeForUser } from "./offices";

export const getSession = cache(async () => {
  const jar = await cookies();
  const hasSessionCookie = jar.getAll().some(cookie => cookie.name === "better-auth.session_token" || cookie.name === "__Secure-better-auth.session_token");
  if (!hasSessionCookie) return null;
  return auth.api.getSession({ headers: await headers(), query: { disableRefresh: true } });
});

export const requireWorkspace = cache(async () => {
  const session = await getSession();
  if (!session) redirect(SIGN_IN_PATH);
  if (session.user.accountKind === 'client' && !await findOfficeForUser(database, session.user.id)) redirect('/client');
  const office = await ensureOfficeForUser(database, session.user);
  // The session id travels with the context so a privileged step taken later in a long turn can
  // check that the session still exists, instead of trusting a check made minutes earlier.
  return { user: session.user, office, session: { id: session.session?.id } };
});
