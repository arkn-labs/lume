/**
 * The Lume Labs scene: a low sun behind a grassy hill and a walker on its crest, drawn as vector
 * with grain, so it stays sharp at any width and costs no image request.
 * The haze fades out inside the viewBox, so the scene sits on the page background without an edge.
 * Deterministic: the hill and the grass come from a seeded generator, so server and client agree.
 */

const WIDTH = 1600;
const HEIGHT = 1000;
const SUN = { x: 800, y: 790, r: 380 };

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The crest sits at the centre and falls to the bottom corners. */
const ground = (x: number) => 800 + 200 * ((x - 800) / 800) ** 2;

const round = (value: number) => Math.round(value * 10) / 10;

function hillPath() {
  const random = seeded(7);
  let path = `M-20 ${HEIGHT}`;
  for (let x = -20; x <= WIDTH + 20; x += 8) path += ` L${x} ${round(ground(x) + (random() - 0.5) * 2.4)}`;
  return `${path} L${WIDTH + 20} ${HEIGHT} Z`;
}

function grassPath() {
  const random = seeded(19);
  let path = "";
  const blade = (x: number, height: number, lean: number, width: number) => {
    const y = ground(x) + 2;
    path += `M${round(x - width)} ${round(y)} Q${round(x + lean * 0.4)} ${round(y - height * 0.6)} ${round(x + lean)} ${round(y - height)} Q${round(x + lean * 0.4 + width * 0.6)} ${round(y - height * 0.5)} ${round(x + width)} ${round(y)}Z`;
  };
  for (let i = 0; i < 520; i++) {
    const x = random() * WIDTH;
    blade(x, 3 + random() ** 3 * 22, (random() - 0.5) * 12, 0.9 + random() * 0.9);
  }
  // A few tall stalks catch the light, as grass does against a low sun.
  for (const [x, height, lean] of [[452, 34, -9], [470, 22, 6], [640, 30, 4], [712, 44, -3], [726, 26, 8], [905, 38, 10], [1010, 24, -6], [1132, 36, -8], [1150, 20, 5]]) blade(x, height, lean, 1.1);
  return path;
}

const hill = hillPath();
const grass = grassPath();

/** A walker heading right, carrying a pack. Strokes with round caps read as a silhouette. */
function Walker() {
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" transform="translate(800 801) scale(1.05) translate(-800 -801)">
      <circle cx="805" cy="711" r="9.5" fill="currentColor" stroke="none" />
      <path d="M803 724 L801 728" strokeWidth="7" />
      <path d="M801.5 733 L798.5 756" strokeWidth="17" />
      <rect x="778" y="726" width="15" height="29" rx="5" fill="currentColor" stroke="none" transform="rotate(-6 785 740)" />
      <path d="M796 757 L788 776 L777 792 L771 797" strokeWidth="9.5" />
      <path d="M800 757 L809 777 L812 798 L822 800" strokeWidth="9.5" />
      <path d="M803 731 L812 746 L819 755" strokeWidth="6.5" />
      <path d="M797 732 L792 747 L787 755" strokeWidth="6" />
    </g>
  );
}

export function LabsSunset({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" focusable="false" className={className}>
      <defs>
        <radialGradient id="labs-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fffef7" />
          <stop offset=".62" stopColor="#fff8e1" />
          <stop offset=".84" stopColor="#feebbc" />
          <stop offset=".95" stopColor="#fbc072" />
          <stop offset="1" stopColor="#f07a34" />
        </radialGradient>
        <radialGradient id="labs-corona" cx="50%" cy="50%" r="50%">
          <stop offset=".86" stopColor="#ff7a2a" stopOpacity=".85" />
          <stop offset=".92" stopColor="#e4521b" stopOpacity=".35" />
          <stop offset="1" stopColor="#c23c12" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="labs-haze" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#6b2f0e" stopOpacity=".5" />
          <stop offset=".6" stopColor="#3a1a08" stopOpacity=".25" />
          <stop offset="1" stopColor="#1a0d05" stopOpacity="0" />
        </radialGradient>
        {/* Breaks the sun's rim into a dithered, slightly ragged edge. */}
        <filter id="labs-rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="7" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <clipPath id="labs-sun-area"><circle cx={SUN.x} cy={SUN.y} r={SUN.r} /></clipPath>
        <filter id="labs-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="11" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <circle cx={SUN.x} cy={SUN.y} r={SUN.r * 1.9} fill="url(#labs-haze)" />
      <circle cx={SUN.x} cy={SUN.y} r={SUN.r * 1.1} fill="url(#labs-corona)" filter="url(#labs-rough)" />
      <circle cx={SUN.x} cy={SUN.y} r={SUN.r} fill="url(#labs-sun)" filter="url(#labs-rough)" />
      {/* Grain only where there is light, so the scene's box never shows against the page. */}
      <rect width={WIDTH} height={HEIGHT} filter="url(#labs-grain)" clipPath="url(#labs-sun-area)" opacity=".16" style={{ mixBlendMode: "overlay" }} />
      <g className="text-[#0b0805]">
        <path d={hill} fill="currentColor" />
        <path d={grass} fill="currentColor" />
        <Walker />
      </g>
    </svg>
  );
}
