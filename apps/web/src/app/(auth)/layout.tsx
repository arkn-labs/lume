import type { Viewport } from "next";
import { redirect } from "next/navigation";
import { APP_HOME_PATH } from "@/lib/access-paths";
import { getSession } from "@/lib/session";

export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#F4F4F0" };

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getSession()) redirect(APP_HOME_PATH);
  return children;
}
