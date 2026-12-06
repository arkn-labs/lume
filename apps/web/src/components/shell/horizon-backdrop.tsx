import { cn } from "@/lib/utils";

export function HorizonBackdrop({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 select-none overflow-hidden",
        compact ? "h-[180px] md:h-[210px]" : "h-[310px] md:h-[360px]",
        className,
      )}
    >
      {/* Base zenith-to-canvas tone */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#CFE2F7] via-[#E1ECF8] to-[var(--background)] dark:from-[#0C1933] dark:via-[#111E38] dark:to-[var(--background)]" />

      {/* Justisia sky cloud photography, atmospherically graded per theme */}
      <div
        className="absolute inset-0 bg-cover bg-no-repeat opacity-[0.58] brightness-[1.06] contrast-[0.95] saturate-[0.85] dark:opacity-[0.42] dark:brightness-[0.34] dark:contrast-[1.35] dark:saturate-[1.35] dark:hue-rotate-[-8deg]"
        style={{
          backgroundImage: "url('/media/nuvens-dia.webp')",
          backgroundPosition: "center 35%",
        }}
      />

      {/* Light mode: sunlit morning scatter and quiet atmospheric haze */}
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          background:
            "radial-gradient(50% 45% at 22% 28%, rgb(255 255 255 / 0.62) 0%, transparent 72%), radial-gradient(45% 40% at 80% 18%, rgb(186 218 250 / 0.36) 0%, transparent 72%), linear-gradient(180deg, rgb(246 247 250 / 0.12) 0%, rgb(246 247 250 / 0.28) 48%, rgb(246 247 250 / 0.78) 78%, var(--background) 100%)",
        }}
      />

      {/* Dark mode: nocturnal indigo/cobalt sky over dark water horizon */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(75% 65% at 50% 0%, rgb(36 86 178 / 0.34) 0%, rgb(16 32 68 / 0.28) 52%, transparent 82%), linear-gradient(180deg, rgb(9 18 38 / 0.32) 0%, rgb(15 31 64 / 0.24) 44%, rgb(10 14 24 / 0.62) 66%, rgb(19 20 23 / 0.92) 86%, var(--background) 100%)",
        }}
      />

      {/* Dark mode: quiet warm horizon beacon glow on the left-third + subtle cobalt drift */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(28% 34% at 22% 54%, rgb(232 174 69 / 0.22) 0%, rgb(212 142 54 / 0.08) 42%, transparent 76%), radial-gradient(4% 6% at 22% 52%, rgb(255 232 184 / 0.36) 0%, transparent 100%), radial-gradient(45% 40% at 78% 28%, rgb(79 143 247 / 0.16) 0%, transparent 72%)",
        }}
      />

      {/* Subtle halftone dot-matrix texture fading softly into the horizon */}
      <div
        className="horizon-dither absolute inset-0 text-[#1E3A5F]/[0.07] dark:text-[#C8DCFF]/[0.11]"
        style={{
          maskImage:
            "linear-gradient(180deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.65) 50%, transparent 94%)",
          WebkitMaskImage:
            "linear-gradient(180deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.65) 50%, transparent 94%)",
        }}
      />

      {/* Seamless multi-stop bottom dissolve into var(--background) */}
      <div
        className="absolute inset-x-0 bottom-0 h-[62%]"
        style={{
          background:
            "linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--background) 28%, transparent) 30%, color-mix(in srgb, var(--background) 74%, transparent) 64%, color-mix(in srgb, var(--background) 96%, transparent) 88%, var(--background) 100%)",
        }}
      />
    </div>
  );
}
