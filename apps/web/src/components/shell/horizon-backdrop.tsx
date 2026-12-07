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
        compact ? "h-[200px] md:h-[240px]" : "h-[410px] md:h-[480px]",
        className,
      )}
    >
      {/* Base zenith-to-canvas tone: vivid azure sky in light mode, deep nocturnal indigo in dark mode */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#165AA8] via-[#4D8FD6] via-58% to-[var(--background)] dark:from-[#0B1730] dark:via-[#122244] dark:via-56% dark:to-[var(--background)]" />

      {/* Justisia sky cloud photography, richly visible in both themes */}
      <div
        className="absolute inset-0 bg-cover bg-no-repeat opacity-[0.86] brightness-[1.02] contrast-[1.12] saturate-[1.24] dark:opacity-[0.48] dark:brightness-[0.38] dark:contrast-[1.35] dark:saturate-[1.38] dark:hue-rotate-[-8deg]"
        style={{
          backgroundImage: "url('/media/nuvens-dia.webp')",
          backgroundPosition: "center 30%",
        }}
      />

      {/* Light mode: crisp sunlit sky depth & horizon contrast without washing out the clouds */}
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          background:
            "radial-gradient(62% 52% at 24% 26%, rgb(255 255 255 / 0.24) 0%, transparent 68%), radial-gradient(50% 42% at 78% 16%, rgb(18 76 156 / 0.26) 0%, transparent 72%), linear-gradient(180deg, rgb(14 54 114 / 0.24) 0%, rgb(24 78 150 / 0.14) 48%, rgb(12 36 74 / 0.18) 68%, transparent 100%)",
        }}
      />

      {/* Dark mode: nocturnal indigo/cobalt sky over dark water horizon */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(75% 65% at 50% 0%, rgb(36 86 178 / 0.36) 0%, rgb(16 32 68 / 0.28) 54%, transparent 84%), linear-gradient(180deg, rgb(9 18 38 / 0.28) 0%, rgb(15 31 64 / 0.20) 48%, rgb(10 14 24 / 0.56) 72%, rgb(19 20 23 / 0.90) 88%, var(--background) 100%)",
        }}
      />

      {/* Warm horizon beacon glow on the left-third (stronger in dark, subtle sunlit horizon in light) */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(28% 34% at 20% 56%, rgb(232 174 69 / 0.24) 0%, rgb(212 142 54 / 0.08) 44%, transparent 76%), radial-gradient(4% 6% at 20% 54%, rgb(255 232 184 / 0.40) 0%, transparent 100%), radial-gradient(45% 40% at 78% 28%, rgb(79 143 247 / 0.18) 0%, transparent 72%)",
        }}
      />
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          background:
            "radial-gradient(30% 34% at 20% 56%, rgb(255 224 166 / 0.26) 0%, transparent 72%)",
        }}
      />

      {/* Halftone dot-matrix texture matching the reference aesthetic in both themes */}
      <div
        className="horizon-dither absolute inset-0 text-[#0A2540]/[0.15] dark:text-[#C8DCFF]/[0.12]"
        style={{
          maskImage:
            "linear-gradient(180deg, rgb(0 0 0 / 0.90) 0%, rgb(0 0 0 / 0.72) 56%, transparent 94%)",
          WebkitMaskImage:
            "linear-gradient(180deg, rgb(0 0 0 / 0.90) 0%, rgb(0 0 0 / 0.72) 56%, transparent 94%)",
        }}
      />

      {/* Seamless multi-stop bottom dissolve into var(--background) starting lower so more sky stays visible */}
      <div
        className="absolute inset-x-0 bottom-0 h-[44%]"
        style={{
          background:
            "linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--background) 22%, transparent) 26%, color-mix(in srgb, var(--background) 68%, transparent) 60%, color-mix(in srgb, var(--background) 95%, transparent) 86%, var(--background) 100%)",
        }}
      />
    </div>
  );
}
