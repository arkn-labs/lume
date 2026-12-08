import type { ReactNode } from "react";
import { SiteHeader } from "@/components/landing/atelier/chrome";
import { AtelierFooter } from "@/components/landing/atelier/footer";
import { sans } from "@/components/landing/fonts";
import { BRAND_CANONICAL, BRAND_CONTACT_EMAIL } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** Shared public link and button tokens aligned with the landing's daylight atelier geometry. */
export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const colorShift = "transition-colors duration-150 ease-(--ease)";
export const quietLink = cn(
  "jx-chip min-h-11 px-4 text-[13.5px] font-medium",
  focusRing,
);
export const inkPill = cn(
  "jx-button jx-button-ink text-[14px]",
  focusRing,
);

/** The daylight atelier header bar held at the top of public pages. */
export function PublicHeader() {
  return <SiteHeader variant="page" />;
}

/** The daylight atelier footer shared across public pages. */
export function PublicFooter() {
  return <AtelierFooter contactEmail={BRAND_CONTACT_EMAIL} description={BRAND_CANONICAL} homePrefix="/" />;
}

/**
 * A public page outside the landing (legal pages, plans, comparisons, about, 404), unified under
 * the landing's daylight atelier visual language.
 */
export function PublicPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn(sans.className, "landing-atelier flex min-h-dvh flex-col")}>
      <PublicHeader />
      <div className={cn("flex-1", className)}>{children}</div>
      <PublicFooter />
    </div>
  );
}
