import { cn } from "@/lib/utils";

type Star = {
  x: number;
  y: number;
  r: number;
  opacity: number;
  fill: string;
  halo: boolean;
  twinkle?: { duration: number; delay: number };
};

const STAR_TINTS = ["#F8FBFF", "#DCEBFF", "#C4DCFF", "#FFF3DF", "#E9F1FF"] as const;

function buildNightStars(): readonly Star[] {
  // Deterministic PRNG so SSR and client render identical star coordinates with zero hydration drift.
  let seed = 0x51a7c0de;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const stars: Star[] = [];

  // 1. Fine distant starfield across the upper sky, tapering naturally toward the cloudy horizon.
  for (let i = 0; i < 125; i++) {
    const x = Math.round(next() * 16000) / 10;
    // Skew vertical distribution gently toward the upper zenith where the sky is clearest.
    const u = next();
    const y = Math.round((6 + Math.pow(u, 1.25) * 305) * 10) / 10;
    const horizonFade = Math.max(0.22, 1 - Math.max(0, (y - 190) / 150));
    const r = Math.round((0.5 + next() * 0.45) * 100) / 100;
    const opacity = Math.round((0.26 + next() * 0.42) * horizonFade * 100) / 100;
    const fill = STAR_TINTS[Math.floor(next() * STAR_TINTS.length)]!;
    stars.push({ x, y, r, opacity, fill, halo: false });
  }

  // 2. Crisp mid-brightness stars with natural blue-white and warm-white stellar temperatures.
  for (let i = 0; i < 42; i++) {
    const x = Math.round((14 + next() * 1572) * 10) / 10;
    const y = Math.round((10 + Math.pow(next(), 1.2) * 255) * 10) / 10;
    const horizonFade = Math.max(0.35, 1 - Math.max(0, (y - 175) / 135));
    const r = Math.round((0.9 + next() * 0.45) * 100) / 100;
    const opacity = Math.round((0.55 + next() * 0.34) * horizonFade * 100) / 100;
    const fill = STAR_TINTS[Math.floor(next() * STAR_TINTS.length)]!;
    const twinkle = i % 3 === 0
      ? { duration: Math.round((5.2 + next() * 4.4) * 10) / 10, delay: Math.round(next() * 60) / 10 }
      : undefined;
    stars.push({ x, y, r, opacity, fill, halo: false, twinkle });
  }

  // 3. Hand-placed focal stars (framed around the top/sides so centered white headline stays uncluttered).
  const keyCoords: ReadonlyArray<readonly [number, number, number, string]> = [
    [138, 48, 1.55, "#F5F9FF"],
    [292, 92, 1.4, "#FFEED6"],
    [446, 36, 1.5, "#CFE2FF"],
    [612, 62, 1.35, "#F8FBFF"],
    [986, 42, 1.55, "#DCEBFF"],
    [1148, 86, 1.65, "#FFF4E2"],
    [1284, 38, 1.45, "#CFE2FF"],
    [1442, 74, 1.55, "#F8FBFF"],
    [214, 152, 1.35, "#DCEBFF"],
    [1364, 144, 1.4, "#F5F9FF"],
  ];
  keyCoords.forEach(([x, y, r, fill], index) => {
    stars.push({
      x,
      y,
      r,
      opacity: 0.92,
      fill,
      halo: true,
      twinkle: { duration: 6 + (index % 4) * 1.3, delay: index * 0.7 },
    });
  });

  return stars;
}

const NIGHT_STARS = buildNightStars();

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
      {/* Base zenith-to-canvas tone: vivid azure sky in light mode, deep midnight starry sky in dark mode */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#165AA8] via-[#4D8FD6] via-58% to-[var(--background)] dark:from-[#040814] dark:via-[#0B1730] dark:via-56% dark:to-[var(--background)]" />

      {/* Dark mode: subtle deep-space celestial depth and crisp multi-plane starfield behind the clouds */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(70% 56% at 50% 0%, rgb(24 54 118 / 0.34) 0%, rgb(11 22 48 / 0.22) 52%, transparent 82%), radial-gradient(46% 36% at 80% 18%, rgb(72 126 218 / 0.14) 0%, transparent 72%), radial-gradient(38% 32% at 18% 22%, rgb(118 160 236 / 0.10) 0%, transparent 72%)",
        }}
      />
      <svg
        viewBox="0 0 1600 480"
        preserveAspectRatio="xMidYMin slice"
        className="absolute inset-0 hidden h-full w-full dark:block"
      >
        <defs>
          <radialGradient id="horizon-star-halo">
            <stop offset="0%" stopColor="#DCEBFF" stopOpacity="0.48" />
            <stop offset="45%" stopColor="#9EC4FF" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#9EC4FF" stopOpacity="0" />
          </radialGradient>
        </defs>
        {NIGHT_STARS.map((star, index) => (
          <g
            key={index}
            className={star.twinkle ? "horizon-star-twinkle" : undefined}
            style={
              star.twinkle
                ? {
                    animationDuration: `${star.twinkle.duration}s`,
                    animationDelay: `${star.twinkle.delay}s`,
                  }
                : undefined
            }
          >
            {star.halo && (
              <circle cx={star.x} cy={star.y} r={star.r * 5.2} fill="url(#horizon-star-halo)" />
            )}
            <circle cx={star.x} cy={star.y} r={star.r} fill={star.fill} fillOpacity={star.opacity} />
          </g>
        ))}
      </svg>

      {/* Justisia sky cloud photography: bright sunlit cumulus in light mode, silver-moonlit clouds occluding the stars in dark mode */}
      <div
        className="absolute inset-0 bg-cover bg-no-repeat opacity-[0.86] brightness-[1.02] contrast-[1.12] saturate-[1.24] dark:opacity-[0.54] dark:brightness-[0.34] dark:contrast-[1.42] dark:saturate-[0.85] dark:hue-rotate-[-10deg]"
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
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          background:
            "radial-gradient(30% 34% at 20% 56%, rgb(255 224 166 / 0.26) 0%, transparent 72%)",
        }}
      />

      {/* Dark mode: gentle silver-indigo moonlit horizon haze grounding the clouds into the obsidian workspace */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(65% 36% at 50% 58%, rgb(132 174 244 / 0.11) 0%, rgb(38 72 138 / 0.08) 46%, transparent 78%), linear-gradient(180deg, rgb(4 8 20 / 0.14) 0%, transparent 38%, rgb(12 16 26 / 0.42) 70%, rgb(19 20 23 / 0.88) 88%, var(--background) 100%)",
        }}
      />

      {/* Halftone dot-matrix texture matching the reference aesthetic (subtle in dark so crisp stars stay clear) */}
      <div
        className="horizon-dither absolute inset-0 text-[#0A2540]/[0.15] dark:text-[#C8DCFF]/[0.055]"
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
