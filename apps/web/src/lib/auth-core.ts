import { betterAuth } from "better-auth";
import { expo } from "@better-auth/expo";
import { APIError, createAuthEndpoint, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import type { BetterAuthPlugin } from "better-auth";
import { z } from "zod";
import { authErrorMessage, signInSchema, signUpSchema } from "@k5/contracts/auth-validation";
import type { Database } from "./database";
import { withPostgres } from './database';
import type { Pool } from 'pg';
import { ensureOfficeForUser } from "./offices";
import { revokePushSubscriptionsForUser } from "./notifications/revocation";
import { clientRegistration } from './client-portal/registration';
import { portalInvitation, acceptPortalInvitation } from './client-portal/invitations';
import { recordAcceptance } from './legal-acceptance';
import { LEGAL_VERSION } from './legal-version';
import { authAudit, DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE, newDeviceCookie } from './office-audit/auth-events';
import { NATIVE_APP_ORIGIN } from './trusted-origins';

/**
 * The landing's access asks for the e-mail first and opens the password or the sign-up from the
 * answer. That answer tells whether an address has an account, so it sits behind Better Auth's
 * per-client rate limit (customRules below) like sign-in itself.
 */
const accessLookup = {
  id: "access-lookup",
  endpoints: {
    accessLookup: createAuthEndpoint("/access/lookup", { method: "POST", body: z.object({ email: z.string().max(320) }) }, async (ctx) => {
      const email = signInSchema.shape.email.safeParse(ctx.body.email);
      if (!email.success) throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Informe um e-mail válido." });
      return ctx.json({ exists: Boolean(await ctx.context.internalAdapter.findUserByEmail(email.data)) });
    }),
  },
} satisfies BetterAuthPlugin;

/** Better Auth uses the same PostgreSQL pool as the business-data adapter. */
export type AuthStore = Pool;

/**
 * Who a session belongs to. The office signs in on the landing (/api/auth, Better Auth's own cookie)
 * and the client portal on /client (/api/portal-auth, the `lume-portal` cookie). They share the
 * accounts but never a session: each instance marks the sessions it creates, reads only its own
 * cookie, refuses a session of the other realm and signs out only its own sessions.
 */
export type AuthRealm = "office" | "portal";
const realms = {
  office: { basePath: "/api/auth", cookiePrefix: "better-auth" },
  portal: { basePath: "/api/portal-auth", cookiePrefix: "lume-portal" },
} satisfies Record<AuthRealm, { basePath: string; cookiePrefix: string }>;

/** Whether a client account has no office of its own: such an account only ever enters the portal. */
async function portalOnly(db: Database, user: { id: string; accountKind?: unknown }) {
  return user.accountKind === "client" && !await db.prepare("SELECT 1 FROM office_member WHERE user_id=?").get(user.id);
}

/**
 * Better Auth owns its own tables and reaches them through `store`, while the office provisioning
 * hook writes Lume's tables through `db`. They are the same database; the two handles exist because
 * Better Auth needs a backend it recognises and Lume needs the async seam in `db/types.ts`.
 */
export function createAuth(store: AuthStore, db: Database, settings: { secret: string; baseURL: string; idleSeconds: number; extraOrigins?: string[]; ipHeaders?: string[];
  /** The office's instance unless told otherwise. */
  realm?: AuthRealm;
  passwordReset?: { enabled: () => boolean; send: (input: { user: { id: string; email: string }; url: string }) => Promise<void> };
  /** A human check on the sign-up form (Turnstile); the portal invitation is already bound to a token. */
  signUpChallenge?: { enabled: () => boolean; verify: (token: string, remoteIp: string | null) => Promise<boolean> };
  /** `change` is set when the link confirms a new address for an existing account. */
  emailVerification?: { enabled: () => boolean; send: (input: { user: { id: string; email: string }; url: string; change?: { previousEmail: string } }) => Promise<void> } }) {
  const realm = settings.realm ?? "office";
  const verifyEmail = settings.emailVerification?.enabled() ?? false;
  // Only the portal's instance takes the invitation's sign-up; the office's never makes a client account.
  const registration = () => realm === "portal" ? clientRegistration() : undefined;
  const audit = authAudit(db, settings.ipHeaders ?? ["cf-connecting-ip"]);
  // A reset link carries only its token; the person is read before Better Auth spends it.
  const resetting = new Map<string, string>();
  const instance = betterAuth({
    appName: "Signum",
    // The landing's e-mail lookup and the native app belong to the office's access; the portal stays web-only.
    plugins: realm === "office" ? [accessLookup, expo()] : [],
    database: store,
    secret: settings.secret,
    baseURL: settings.baseURL,
    basePath: realms[realm].basePath,
    trustedOrigins: [settings.baseURL, ...(realm === "office" ? [NATIVE_APP_ORIGIN] : []), ...(settings.extraOrigins ?? [])],
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true,
      requireEmailVerification: verifyEmail,
      sendResetPassword: settings.passwordReset ? settings.passwordReset.send : undefined },
    emailVerification: verifyEmail && settings.emailVerification ? {
      // A change of address reaches here with the new address; the account still has the old one
      // until the link is opened, which tells the two messages apart.
      sendVerificationEmail: async ({ user, url }) => {
        const current = await db.prepare('SELECT email FROM "user" WHERE id=?').get<{ email: string }>(user.id);
        const change = current && current.email.toLowerCase() !== user.email.toLowerCase() ? { previousEmail: current.email } : undefined;
        await settings.emailVerification!.send({ user: { id: user.id, email: user.email }, url, ...(change ? { change } : {}) });
      },
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 24 * 60 * 60,
    } : undefined,
    user: {
      // With e-mail delivery, a confirmed account keeps its address until the new one opens the
      // link sent to it. Without delivery (local, tests) the address changes at once. Either way the
      // hook below asks for the current password, so a borrowed session cannot move the account.
      changeEmail: { enabled: true, updateEmailWithoutVerification: true },
      additionalFields: {
        officeName: { type: "string", required: true, validator: { input: z.string().trim().min(2).max(160) } },
        accountKind: { type: 'string', required: false, defaultValue: 'office', input: false },
      },
    },
    session: {
      expiresIn: settings.idleSeconds,
      updateAge: 5 * 60,
      cookieCache: { enabled: false },
      additionalFields: { realm: { type: "string", required: false, defaultValue: "office", input: false } },
    },
    advanced: {
      cookiePrefix: realms[realm].cookiePrefix,
      ipAddress: {
        // Only a header the edge overwrites is safe for per-client rate limits. An empty list
        // means no trusted header: every client shares one bucket instead of spoofing its own.
        ipAddressHeaders: settings.ipHeaders ?? ["cf-connecting-ip"],
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/access/lookup": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 10 },
        '/send-verification-email': { window: 60, max: 3 },
        '/request-password-reset': { window: 60, max: 5 },
        '/reset-password': { window: 60, max: 10 },
        "/change-password": { window: 60, max: 10 },
        "/change-email": { window: 60, max: 10 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/request-password-reset' && !settings.passwordReset?.enabled())
          throw new APIError('SERVICE_UNAVAILABLE', { message: 'A recuperação por e-mail está indisponível. Entre em contato com o escritório.' });
        if (ctx.path === "/sign-in/email" && realm === "office") {
          // A portal account is told where to go, but only once its password is right: a wrong one
          // falls through to Better Auth's own answer, which tells nothing about the account.
          const email = signInSchema.shape.email.safeParse(ctx.body?.email);
          const found = email.success ? await ctx.context.internalAdapter.findUserByEmail(email.data, { includeAccounts: true }) : null;
          const credential = found?.accounts.find(account => account.providerId === "credential");
          if (found && credential?.password && typeof ctx.body?.password === "string" && await portalOnly(db, found.user as typeof found.user & { accountKind?: unknown })
            && await ctx.context.password.verify({ hash: credential.password, password: ctx.body.password }))
            throw new APIError("FORBIDDEN", { code: "PORTAL_ACCOUNT", message: authErrorMessage("PORTAL_ACCOUNT") });
        }
        if (ctx.path === "/sign-up/email") {
          // The portal has no open sign-up: an account is made there only from an invitation.
          if (realm === "portal" && !registration()) throw new APIError("FORBIDDEN", { code: "PORTAL_INVITATION_REQUIRED", message: "O acesso ao portal é criado pelo convite do escritório." });
          const result = signUpSchema.safeParse(ctx.body);
          if (!result.success) throw new APIError("BAD_REQUEST", { code: "INVALID_SIGN_UP", message: "Confira os dados do cadastro." });
          if (ctx.body?.acceptedLegalVersion !== LEGAL_VERSION)
            throw new APIError('BAD_REQUEST', { code: 'LEGAL_ACCEPTANCE_REQUIRED', message: authErrorMessage('LEGAL_ACCEPTANCE_REQUIRED') });
          const invited = registration();
          if (!invited && settings.signUpChallenge?.enabled()) {
            const token = ctx.headers?.get('x-captcha-response') ?? '';
            const ip = settings.ipHeaders?.map(header => ctx.headers?.get(header)).find(Boolean) ?? null;
            if (!token || !await settings.signUpChallenge.verify(token, ip))
              throw new APIError('BAD_REQUEST', { code: 'CAPTCHA_FAILED', message: 'Não foi possível confirmar a verificação. Tente de novo.' });
          }
          if (invited) {
            const invitation = await portalInvitation(db, invited.token);
            if (invitation.email.toLowerCase() !== result.data.email) throw new APIError('FORBIDDEN', { message: 'Use o e-mail do convite.' });
          }
          return { context: { body: { ...ctx.body, ...result.data } } };
        }
        if (ctx.path === "/change-email") {
          const currentPassword = typeof ctx.body?.currentPassword === "string" ? ctx.body.currentPassword : "";
          const session = await getSessionFromCtx(ctx, { disableCookieCache: true });
          const account = session && await ctx.context.internalAdapter.findCredentialAccount(session.user.id);
          if (!currentPassword || !account?.password || !await ctx.context.password.verify({ hash: account.password, password: currentPassword }))
            throw new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Senha atual incorreta." });
        }
        if (ctx.path === '/reset-password' && typeof ctx.body?.token === 'string') {
          const owner = await ctx.context.internalAdapter.findVerificationValue(`reset-password:${ctx.body.token}`);
          if (owner?.value) resetting.set(ctx.body.token, owner.value);
        }
        if (ctx.path === "/revoke-sessions") {
          const session = await getSessionFromCtx(ctx, { disableCookieCache: true });
          if (session) await audit.record(session.user.id, 'auth.sign_out_all', { request: audit.request(ctx.headers), sessionId: session.session.id });
        }
        if (ctx.path === "/sign-out") {
          const session = await getSessionFromCtx(ctx, { disableCookieCache: true });
          // Recorded before the sessions go: the audit row is the only trace of the address left.
          if (session) await audit.record(session.user.id, 'auth.sign_out', { request: audit.request(ctx.headers), sessionId: session.session.id });
          // Leaving ends every device of this realm at once, and leaves the other realm's alone.
          if (session) {
            try {
              if (realm === "office") await revokePushSubscriptionsForUser(db, session.user.id);
            } finally {
              await db.prepare('DELETE FROM session WHERE "userId"=? AND realm=?').run(session.user.id, realm);
            }
          }
        }
      }),
      // The account's own trail (docs/plano-auditoria-escritorio.md, frente 2): entries, failures,
      // password and e-mail changes. Recording never fails the request.
      after: createAuthMiddleware(async (ctx) => {
        const failed = ctx.context.returned instanceof APIError;
        const created = ctx.context.newSession;
        if ((ctx.path === '/sign-in/email' || ctx.path === '/sign-up/email') && !failed && created) {
          let cookie = ctx.getCookie(DEVICE_COOKIE);
          if (!cookie || !/^[A-Za-z0-9_-]{16,64}$/.test(cookie)) {
            cookie = newDeviceCookie();
            ctx.setCookie(DEVICE_COOKIE, cookie, { httpOnly: true, sameSite: 'lax', secure: settings.baseURL.startsWith('https:'), path: '/', maxAge: DEVICE_COOKIE_MAX_AGE });
          }
          const request = audit.request(ctx.headers, cookie);
          if (ctx.path === '/sign-up/email') await audit.record(created.user.id, 'auth.account_created', { request, sessionId: created.session.id, details: { legalVersion: LEGAL_VERSION } });
          else await audit.record(created.user.id, 'auth.sign_in', { request, sessionId: created.session.id, details: { newDevice: await audit.isNewDevice(created.user.id, request.deviceId) } });
          return;
        }
        if (ctx.path === '/sign-in/email' && failed && typeof ctx.body?.email === 'string') {
          // Only an address with an account here is recorded, and as the account, not as typed:
          // the trail never becomes a list of other people's e-mails.
          const email = signInSchema.shape.email.safeParse(ctx.body.email);
          const user = email.success ? await ctx.context.internalAdapter.findUserByEmail(email.data) : null;
          if (user) await audit.record(user.user.id, 'auth.sign_in_failed', { request: audit.request(ctx.headers), outcome: 'denied' });
          return;
        }
        if (ctx.path === '/reset-password' && typeof ctx.body?.token === 'string') {
          const userId = resetting.get(ctx.body.token);
          resetting.delete(ctx.body.token);
          if (userId && !failed) await audit.record(userId, 'auth.password_reset', { request: audit.request(ctx.headers) });
          return;
        }
        if (failed) return;
        if (ctx.path === '/change-password' || ctx.path === '/change-email') {
          // The session the endpoint authenticated; a password change may already have replaced it.
          const session = ctx.context.session ?? await getSessionFromCtx(ctx, { disableCookieCache: true });
          if (!session) return;
          await audit.record(session.user.id, ctx.path === '/change-password' ? 'auth.password_changed' : 'auth.email_change_requested', {
            request: audit.request(ctx.headers), sessionId: session.session.id,
            details: ctx.path === '/change-password' ? { revokedOthers: ctx.body?.revokeOtherSessions === true } : {} });
          return;
        }
        if (ctx.path === '/request-password-reset' && typeof ctx.body?.email === 'string') {
          const email = signInSchema.shape.email.safeParse(ctx.body.email);
          const user = email.success ? await ctx.context.internalAdapter.findUserByEmail(email.data) : null;
          if (user) await audit.record(user.user.id, 'auth.password_reset_requested', { request: audit.request(ctx.headers) });
          return;
        }
        if (ctx.path === '/verify-email') {
          const userId = ctx.context.newSession?.user.id ?? (await getSessionFromCtx(ctx, { disableCookieCache: true }))?.user.id;
          if (userId) await audit.record(userId, 'auth.email_verified', { request: audit.request(ctx.headers) });
        }
      }),
    },
    databaseHooks: {
      user: { create: { before: async (user) => ({ data: { ...user, accountKind: registration() ? 'client' : 'office' } }), after: async (user, ctx) => {
        if ((ctx?.body as { acceptedLegalVersion?: unknown } | undefined)?.acceptedLegalVersion === LEGAL_VERSION)
          await recordAcceptance(db, user.id, 'terms', ctx?.request?.headers ?? ctx?.headers);
        const invited = registration();
        if (invited) { await withPostgres(store, () => acceptPortalInvitation(db, invited.token, user)); return; }
        await ensureOfficeForUser(db, { id: user.id, officeName: (user as typeof user & { officeName: string }).officeName });
      } } },
      session: { create: {
        before: async (session) => ({ data: { ...session, realm } }),
        // The office sees when the client last came in. A failure here never stops the sign-in.
        after: async (session) => {
          if (realm !== "portal") return;
          await db.prepare("UPDATE client_portal_access SET last_access_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL AND accepted_at IS NOT NULL").run(session.userId).catch(() => undefined);
        },
      } },
    },
  });
  // A session of the other realm is no session here, wherever it came from.
  const { api } = instance;
  const getSession = (async (...args: Parameters<typeof api.getSession>) => {
    const session = await api.getSession(...args);
    return session && (session as { session?: { realm?: unknown } }).session?.realm === realm ? session : null;
  }) as typeof api.getSession;
  return { ...instance, realm, api: { ...api, getSession } };
}
