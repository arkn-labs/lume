import type { PlaybookForm } from '@/lib/playbooks/catalog';

const OK = 'var(--success)', WARN = 'var(--warning)', BAD = 'var(--destructive)', LUME = 'var(--brand)', LINE = 'var(--border-strong)', INK = 'var(--foreground)';

function Semaphore() {
  const dots = [OK, OK, OK, WARN, OK, OK, OK, OK, BAD, OK, WARN, OK, OK];
  return dots.map((fill, index) => {
    const second = index >= 7;
    return <circle key={index} cx={(second ? 45 : 34) + (second ? index - 7 : index) * 22} cy={second ? 72 : 48} r="8" fill={fill} />;
  });
}

function Deadlines() {
  return <>
    <rect x="24" y="68" width="152" height="4" rx="2" fill={LINE} />
    <rect x="24" y="68" width="64" height="4" rx="2" fill={LUME} />
    <circle cx="88" cy="70" r="12" fill={LUME} opacity=".14" />
    <circle cx="88" cy="70" r="7" fill={LUME} />
    <path d="M150 70V44" stroke={WARN} strokeWidth="3" strokeLinecap="round" />
    <path d="M150 44h18l-5 6 5 6h-18z" fill={WARN} />
    <circle cx="150" cy="70" r="6" fill={WARN} />
  </>;
}

function Renewal() {
  return <>
    <rect x="24" y="68" width="152" height="4" rx="2" fill={LINE} />
    <rect x="24" y="68" width="44" height="4" rx="2" fill={LUME} />
    <circle cx="68" cy="70" r="7" fill={LUME} />
    <circle cx="102" cy="70" r="6" fill={WARN} />
    <circle cx="132" cy="70" r="6" fill={LINE} />
    <circle cx="160" cy="70" r="6" fill={LINE} />
    <path d="M90 50a14 14 0 0 1 24 0" fill="none" stroke={WARN} strokeWidth="3" strokeLinecap="round" />
    <path d="M114 50l1-8m-1 8l-8-1" stroke={WARN} strokeWidth="3" strokeLinecap="round" />
  </>;
}

function Adjustments() {
  const bar = (y: number, width: number, fill: string, opacity?: number) => <rect x="36" y={y} width={width} height="7" rx="3.5" fill={fill} opacity={opacity} />;
  return <>
    {bar(28, 128, LINE)}
    {bar(44, 106, BAD, .32)}
    <path d="M36 47.5h106" stroke={BAD} strokeWidth="2" />
    {bar(60, 118, OK)}
    {bar(76, 128, LINE)}
    {bar(92, 74, LINE)}
  </>;
}

function Matrix() {
  const grid = [[1, 1, 1, 1, 1], [1, 2, 0, 2, 0], [1, 1, 0, 1, 1], [2, 0, 0, 2, 0]];
  return grid.flatMap((row, y) => row.map((value, x) => {
    const cx = 44 + x * 28, cy = 27 + y * 22;
    return value === 0
      ? <circle key={`${x}-${y}`} cx={cx} cy={cy} r="6.5" fill="none" stroke={LINE} strokeWidth="2" />
      : <circle key={`${x}-${y}`} cx={cx} cy={cy} r="7.5" fill={value === 1 ? OK : WARN} />;
  }));
}

function Risk() {
  const arc = (from: number, to: number, stroke: string) => {
    const at = (degrees: number) => [100 + 58 * Math.cos(degrees * Math.PI / 180), 92 - 58 * Math.sin(degrees * Math.PI / 180)];
    const [x1, y1] = at(from), [x2, y2] = at(to);
    return <path d={`M${x1!.toFixed(2)} ${y1!.toFixed(2)}A58 58 0 0 1 ${x2!.toFixed(2)} ${y2!.toFixed(2)}`} fill="none" stroke={stroke} strokeWidth="13" />;
  };
  return <>
    {arc(180, 123, OK)}
    {arc(119, 63, WARN)}
    {arc(59, 0, BAD)}
    <path d="M100 92L128 58" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
    <circle cx="100" cy="92" r="6" fill={INK} />
  </>;
}

function Checklist() {
  const row = (y: number, width: number, attention = false) => <g key={y}>
    <circle cx="50" cy={y} r="8" fill={attention ? WARN : OK} />
    {attention
      ? <path d={`M50 ${y - 4}v4.5m0 3v.2`} stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      : <path d={`M46 ${y}l3 3 5-6`} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    <rect x="68" y={y - 3.5} width={width} height="7" rx="3.5" fill={LINE} />
  </g>;
  return <>{row(30, 90)}{row(52, 70)}{row(74, 86, true)}{row(96, 62)}</>;
}

const FORMS: Record<PlaybookForm, () => React.ReactNode> = {
  semaforo: Semaphore, prazos: Deadlines, renovacao: Renewal, ajustes: Adjustments, matriz: Matrix, risco: Risk, checklist: Checklist,
};

/** The shape of what the Lume delivers, drawn in the state colors: a traffic light, a line in time, a table of dots. */
export function PlaybookThumbnail({ form }: { form: PlaybookForm }) {
  const Form = FORMS[form];
  return <svg viewBox="0 0 200 120" aria-hidden="true" className="block size-full"><Form /></svg>;
}
