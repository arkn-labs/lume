import 'server-only';
import type { Pool } from 'pg';
import { createAuth, type AuthRealm } from './auth-core';
import { databaseBackend, database } from './database';
import { after } from 'next/server';
import { personalEmailSettings, sendPersonalEmail } from './personal-chat/email-transport';
import { captureOperationalError } from './observability/report';
import { turnstileEnabled, verifyTurnstile } from './turnstile';
import { emailChangeNotice, passwordResetEmail, verificationEmail } from './auth-email';
import { portalOtpEmail } from './client-portal/emails';
import { APIError } from 'better-auth/api';
import { authErrorMessage } from '@k5/contracts/auth-validation';

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret || secret.length < 32) throw new Error('Configure BETTER_AUTH_SECRET com pelo menos 32 caracteres. Em dev, execute pnpm db:setup.');
const idleSeconds = Number(process.env.SESSION_IDLE_SECONDS ?? 28800);
if (!Number.isInteger(idleSeconds) || idleSeconds < 60) throw new Error('SESSION_IDLE_SECONDS deve ser um inteiro de pelo menos 60 segundos.');

const settings = {
  emailVerification: { enabled: () => Boolean(personalEmailSettings()), send: async ({ user, url, change }: { user: { id: string; email: string }; url: string; change?: { previousEmail: string } }) => {
    after(async () => {
      const result = await sendPersonalEmail({ to: user.email, ...verificationEmail({ url, changeEmail: Boolean(change) }) });
      if (result.state !== 'accepted') captureOperationalError(new Error('Verification email was not accepted.'), 'auth.email-verification.delivery', { code: result.code });
      // The current address hears about the request, so a change nobody asked for is noticed.
      if (change) {
        const notice = await sendPersonalEmail({ to: change.previousEmail, ...emailChangeNotice({ newEmail: user.email, origin: new URL(url).origin }) });
        if (notice.state !== 'accepted') captureOperationalError(new Error('Email change notice was not accepted.'), 'auth.email-change.notice', { code: notice.code });
      }
    });
  } },
  passwordReset: { enabled: () => Boolean(personalEmailSettings()), send: async ({ user, url }: { user: { id: string; email: string }; url: string }) => {
    after(async () => {
      const result = await sendPersonalEmail({ to: user.email, ...passwordResetEmail({ url }) });
      if (result.state !== 'accepted') captureOperationalError(new Error('Password reset email was not accepted.'), 'auth.password-reset.delivery');
    });
  } },
  portalOtp: {
    enabled: () => Boolean(personalEmailSettings()),
    send: async ({ email, otp, minutes }: { email: string; otp: string; minutes: number }) => {
      const origin = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
      const result = await sendPersonalEmail({ to: email, ...portalOtpEmail({ otp, minutes, origin }) });
      if (result.state !== 'accepted') {
        captureOperationalError(new Error('Portal OTP email was not accepted.'), 'client-portal.otp-email', { code: result.code });
        throw new APIError('SERVICE_UNAVAILABLE', { code: 'EMAIL_DELIVERY_FAILED', message: authErrorMessage('EMAIL_DELIVERY_FAILED') });
      }
    },
  },
  signUpChallenge: { enabled: turnstileEnabled, verify: verifyTurnstile },
  secret, baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:3000', idleSeconds,
  extraOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(',').map(origin=>origin.trim()).filter(Boolean),
  // Cloudflare overwrites cf-connecting-ip at the edge. Anywhere else a client can send it, so the
  // header is only trusted when the operator names the one their own proxy overwrites.
  ipHeaders: process.env.K5_RUNTIME === 'cloudflare' ? ['cf-connecting-ip']
    : process.env.K5_CLIENT_IP_HEADER?.trim() ? [process.env.K5_CLIENT_IP_HEADER.trim().toLowerCase()] : [],
};
const instances = { office: new WeakMap<Pool, ReturnType<typeof createAuth>>(), portal: new WeakMap<Pool, ReturnType<typeof createAuth>>() };
function currentAuth(realm: AuthRealm = 'office') {
  const pool = databaseBackend().store;
  let instance = instances[realm].get(pool);
  if (!instance) { instance=createAuth(pool,database,{ ...settings, realm }); instances[realm].set(pool,instance); }
  return instance;
}
// No sockets, promises or auth adapter state cross Cloudflare request boundaries.
/** The office's sessions: the landing's access and everything under /app. */
export const auth = {
  get api() { return currentAuth().api; },
  handler(request: Request) { return currentAuth().handler(request); },
};
/** The client portal's sessions, apart from the office's (auth-core, AuthRealm). */
export const portalAuth = {
  get api() { return currentAuth('portal').api; },
  handler(request: Request) { return currentAuth('portal').handler(request); },
};

/** Checks the person's current password with Better Auth's own hashing, for steps that cannot be undone. */
export async function verifyCurrentPassword(userId: string, password: string) {
  const context = await currentAuth().$context;
  const account = await context.internalAdapter.findCredentialAccount(userId);
  return Boolean(account?.password && password && await context.password.verify({ hash: account.password, password }));
}
