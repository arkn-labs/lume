import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { portalAuth } from "@/lib/auth";

/** The portal's session for this request; the office's session never counts here. */
export const getPortalSession = cache(async () => portalAuth.api.getSession({ headers: await headers(), query: { disableRefresh: true } }));
