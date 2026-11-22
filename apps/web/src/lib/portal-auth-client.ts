"use client";

import { createAuthClient } from "better-auth/react";
import { emailOTPClient, inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "./auth";

/** The client portal's own sign-in (6-digit e-mail code or password), sign-out and password recovery (auth-core, AuthRealm). */
export const portalAuthClient = createAuthClient({
  basePath: "/api/portal-auth",
  plugins: [inferAdditionalFields<typeof auth>(), emailOTPClient()],
});
