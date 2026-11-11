import { NextResponse, type NextRequest } from "next/server";
import { REQUESTED_PATH_HEADER } from "@/lib/access-paths";

/**
 * A layout cannot read the address it renders for. The proxy writes it in a request header, and
 * the /app layouts, which decide whether the visit has a session, send it along to the sign-in so
 * the person returns to the page they asked for. Under /app the header is always overwritten, so
 * a value sent by the client does not reach them; `returnPath` checks it again where it is read.
 */
export function proxy(request: NextRequest) {
  const url = new URL(request.nextUrl);
  // The router's own parameter on a navigation inside the app; it is not part of the page's address.
  url.searchParams.delete("_rsc");
  const headers = new Headers(request.headers);
  headers.set(REQUESTED_PATH_HEADER, `${url.pathname}${url.search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/app/:path*" };
