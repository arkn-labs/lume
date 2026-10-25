import { cn } from "@/lib/utils";

/**
 * The Lume's logo: Lady Justice, blindfolded, with a spark above her open hand, drawn in the text
 * colour. The supplied artwork's alpha (public/brand/lume-logo-claro.png) is the mask, so one file
 * serves every ground; the light and dark PNGs in public/brand are the same drawing in white and in
 * ink, for use outside the page. Its height comes from the class and the width follows the drawing's
 * 1368 by 1028. Given a square (`size-4`), the whole drawing fits inside it, never cropped. It never
 * moves: the Lume's work shows in words, the plan and the brand dot, not in the logo.
 */
export function LumeLogo({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-block aspect-[1368/1028] shrink-0 bg-current", className)}
      style={{ maskImage: "url(/brand/lume-logo-claro.png)", WebkitMaskImage: "url(/brand/lume-logo-claro.png)", maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskPosition: "center", WebkitMaskPosition: "center" }} />
  );
}
