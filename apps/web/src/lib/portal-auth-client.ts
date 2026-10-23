"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "./auth";

/** The client portal's own sign-in, sign-out and password recovery (auth-core, AuthRealm). */
export const portalAuthClient = createAuthClient({
  basePath: "/api/portal-auth",
  plugins: [inferAdditionalFields<typeof auth>()],
});
