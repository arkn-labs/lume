import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Easing, Html5Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from 'remotion';

/**
 * The launch film: thirty seconds of the real product, on its own day sky. Every screen is a
 * capture of the workspace (public/launch/shots, 3840 by 2160 for a 1920 by 1080 page) of a
 * fictional office; nothing on a screen is drawn here. The film adds only the camera, the captions
 * and a ring that points at what a caption names.
 */
export const LAUNCH_FPS = 30;
export const LAUNCH_FRAMES = 900;

const FONT = '"DM Sans Film", "DM Sans", system-ui, sans-serif';
if (typeof window !== 'undefined' && typeof FontFace !== 'undefined') {
  const handle = delayRender('DM Sans');
  const face = new FontFace('DM Sans Film', `url(${staticFile('launch/dm-sans.woff2')})`, { weight: '400 600' });
  face.load().then(loaded => { document.fonts.add(loaded); continueRender(handle); }, () => continueRender(handle));
}

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const soft = Easing.bezier(0.45, 0, 0.2, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const at = (frame: number, range: [number, number], out: [number, number], easing = ease) => interpolate(frame, range, out, { ...clamp, easing });
/** Opacity of a scene: in over its first frames, out over its last. */
const presence = (frame: number, length: number, fadeIn = 12, fadeOut = 10) =>
  Math.min(at(frame, [0, fadeIn], [0, 1], soft), at(frame, [length - fadeOut, length], [1, 0], soft));

const shot = (name: string) => staticFile(`launch/shots/${name}.png`);
const PAGE = { w: 1920, h: 1080 };

/** The sky every scene floats on: a photograph, drifting slowly, a touch deeper at the top for the captions. */
function Sky({ frame, plate = 'sky-a' }: { frame: number; plate?: string }) {
  const scale = interpolate(frame, [0, LAUNCH_FRAMES], [1.12, 1.02]);
  const y = interpolate(frame, [0, LAUNCH_FRAMES], [-18, 0]);
  return (
    <AbsoluteFill style={{ backgroundColor: '#1B5FAE' }}>
      <Img src={staticFile(`launch/${plate}.jpg`)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: `translate3d(0, ${y}px, 0) scale(${scale})` }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(12, 58, 122, 0.55) 0%, rgba(12, 58, 122, 0.18) 42%, rgba(255, 255, 255, 0) 70%)' }} />
    </AbsoluteFill>
  );
}

/**
 * A window of the workspace: the capture of a whole page inside rounded corners. `focus` is the
 * camera inside the window: the page point held at the window's center, and the zoom.
 */
function ScreenWindow({ src, x, y, width, height, focus = { cx: PAGE.w / 2, cy: PAGE.h / 2, zoom: 1 }, opacity = 1, children, style }: {
  src: string; x: number; y: number; width: number; height?: number; focus?: { cx: number; cy: number; zoom: number }; opacity?: number; children?: ReactNode; style?: CSSProperties;
}) {
  const h = height ?? width * PAGE.h / PAGE.w;
  const k = width / PAGE.w * focus.zoom;
  // Keep the page covering the window: the camera never shows what is outside the capture.
  const left = Math.min(0, Math.max(width - PAGE.w * k, width / 2 - focus.cx * k));
  const top = Math.min(0, Math.max(h - PAGE.h * k, h / 2 - focus.cy * k));
  return (
    <div style={{ position: 'absolute', left: x, top: y, width, height: h, borderRadius: 18, overflow: 'hidden', opacity,
      boxShadow: '0 2px 6px rgba(10, 37, 64, 0.18), 0 40px 90px rgba(10, 37, 64, 0.38)', background: '#F6F7FA', ...style }}>
      <div style={{ position: 'absolute', left, top, width: PAGE.w, height: PAGE.h, transform: `scale(${k})`, transformOrigin: '0 0' }}>
        <Img src={src} style={{ position: 'absolute', inset: 0, width: PAGE.w, height: PAGE.h }} />
        {children}
      </div>
    </div>
  );
}

/** A caption: what the product is doing, in the workspace's own face. */
function Caption({ children, x, y, size = 72, width = 900, opacity = 1, shift = 0, align = 'left' }: {
  children: ReactNode; x: number; y: number; size?: number; width?: number; opacity?: number; shift?: number; align?: 'left' | 'center';
}) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, width, opacity, transform: `translate3d(0, ${shift}px, 0)`, textAlign: align,
      fontFamily: FONT, fontSize: size, fontWeight: 500, lineHeight: 1.06, letterSpacing: '-0.035em', color: '#FFFFFF',
      textShadow: '0 2px 30px rgba(10, 37, 64, 0.35)' }}>
      {children}
    </div>
  );
}

/** A ring around something on a page, in the brand's blue. Lives inside a window, in page pixels. */
function Ring({ rect, opacity }: { rect: { x: number; y: number; w: number; h: number }; opacity: number }) {
  return <div style={{ position: 'absolute', left: rect.x - 8, top: rect.y - 8, width: rect.w + 16, height: rect.h + 16, borderRadius: 16,
    border: '3px solid #1764D2', boxShadow: '0 0 0 6px rgba(23, 100, 210, 0.16)', opacity }} />;
}

// ---------------------------------------------------------------- 1. The request (0.0 to 3.4 s)

const TYPE_LINES = [
  { y: 234.9, end: 1226 },
  { y: 258.9, end: 1240 },
  { y: 282.9, end: 994 },
];
const TYPE_START = 632;

function SceneAsk({ length }: { length: number }) {
  const frame = useCurrentFrame();
  const zoom = at(frame, [0, length], [1.1, 1.62], soft);
  const cy = at(frame, [0, length], [500, 292], soft);
  // The text is typed line by line: a white cover over each line of the capture draws back.
  const total = TYPE_LINES.reduce((sum, line) => sum + (line.end - TYPE_START), 0);
  const typed = at(frame, [10, 74], [0, total], Easing.linear);
  let remaining = typed;
  const press = at(frame, [80, 86], [0, 1], soft) * at(frame, [86, 96], [1, 0], soft);
  return (
    <AbsoluteFill style={{ opacity: at(frame, [length - 10, length], [1, 0], soft) }}>
      <ScreenWindow src={shot('inicio-typed')} x={0} y={0} width={1920} focus={{ cx: 960, cy, zoom }} style={{ borderRadius: 0, boxShadow: 'none' }}>
        {TYPE_LINES.map((line, index) => {
          const width = line.end - TYPE_START;
          const done = Math.max(0, Math.min(width, remaining));
          remaining -= width;
          return <div key={index} style={{ position: 'absolute', left: TYPE_START + done, top: line.y - 1, width: 1282 - TYPE_START - done, height: 26, background: '#FFFFFF' }}>
            {done > 0 && done < width && <div style={{ position: 'absolute', left: 1, top: 3, width: 2, height: 20, background: '#121A26' }} />}
          </div>;
        })}
        {/* The send button answers the press. */}
        <div style={{ position: 'absolute', left: 1262 - 22, top: 332.5 - 22, width: 44, height: 44, borderRadius: 22, border: '2px solid rgba(23, 100, 210, 0.9)', opacity: press, transform: `scale(${1 + press * 0.5})` }} />
      </ScreenWindow>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 2. The plan (3.2 to 9.2 s)

const PANEL = { x: 1482, y: 48, w: 438, h: 1032 };

function PanelCard({ frame, length }: { frame: number; length: number }) {
  const width = 640, height = 900;
  const k = width / PANEL.w;
  const drift = at(frame, [0, length], [0, -64], Easing.linear);
  const second = at(frame, [34, 48], [0, 1], soft);
  const third = at(frame, [92, 108], [0, 1], soft);
  const layer = (name: string, opacity: number) => (
    <Img src={shot(name)} style={{ position: 'absolute', left: -PANEL.x * k, top: -PANEL.y * k + drift, width: PAGE.w * k, height: PAGE.h * k, opacity }} />
  );
  const rise = at(frame, [0, 26], [70, 0]);
  return (
    <div style={{ position: 'absolute', left: 1130, top: 96, width, height, borderRadius: 22, overflow: 'hidden', background: '#F0F2F6', transform: `translate3d(0, ${rise}px, 0)`,
      boxShadow: '0 2px 6px rgba(10, 37, 64, 0.18), 0 40px 90px rgba(10, 37, 64, 0.38)' }}>
      {layer('plan-1', 1)}
      {layer('plan-2', second)}
      {layer('plan-3', third)}
    </div>
  );
}

function ScenePlan({ length }: { length: number }) {
  const frame = useCurrentFrame();
  const lines = ['Lê os autos.', 'Consulta a lei.', 'Pesquisa julgados.'];
  const starts = [8, 48, 100];
  return (
    <AbsoluteFill style={{ opacity: presence(frame, length) }}>
      <div style={{ position: 'absolute', left: 150, top: 330 }}>
        {lines.map((line, index) => (
          <Caption key={line} x={0} y={index * 104} size={84} width={900} opacity={at(frame, [starts[index], starts[index] + 16], [0, 1], soft)} shift={at(frame, [starts[index], starts[index] + 22], [26, 0])}>{line}</Caption>
        ))}
      </div>
      <PanelCard frame={frame} length={length} />
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 3 and 4. The document and its check (9.0 to 21.2 s)

const CITATIONS = { x: 1151, y: 196, w: 299, h: 76 };
const COMMENT_A = { x: 1151, y: 328, w: 299, h: 104 };
const COMMENT_B = { x: 1151, y: 442, w: 299, h: 318 };

function SceneDocument({ length }: { length: number }) {
  const frame = useCurrentFrame();
  const turn = 170; // where the camera leaves the text for the check
  const zoom = frame < turn ? at(frame, [0, turn], [1.08, 1.42], soft) : at(frame, [turn, turn + 46], [1.42, 2.25]);
  const cx = frame < turn ? at(frame, [0, turn], [900, 700], soft) : at(frame, [turn, turn + 46], [700, 1352]);
  const cy = frame < turn ? at(frame, [0, turn], [500, 400], soft) : at(frame, [turn, turn + 46], [400, 330]) + at(frame, [turn + 60, length], [0, 250], soft);
  const rise = at(frame, [0, 30], [120, 0]);
  const first = Math.min(at(frame, [14, 30], [0, 1], soft), at(frame, [turn - 14, turn], [1, 0], soft));
  const second = at(frame, [turn + 30, turn + 46], [0, 1], soft);
  const ring = (start: number, end: number) => Math.min(at(frame, [start, start + 10], [0, 1], soft), at(frame, [end - 10, end], [1, 0], soft));
  return (
    <AbsoluteFill style={{ opacity: presence(frame, length, 14, 12) }}>
      <Caption x={150} y={64} size={60} width={1500} opacity={first} shift={at(frame, [14, 36], [20, 0])}>Redige a peça com os fatos do caso.</Caption>
      <Caption x={150} y={64} size={60} width={1600} opacity={second} shift={at(frame, [turn + 30, turn + 52], [20, 0])}>Marca cada citação e o que conferir antes do protocolo.</Caption>
      <ScreenWindow src={shot('doc')} x={150} y={176 + rise} width={1620} height={960} focus={{ cx, cy, zoom }}>
        <Ring rect={CITATIONS} opacity={ring(turn + 44, turn + 96)} />
        <Ring rect={COMMENT_A} opacity={ring(turn + 96, turn + 140)} />
        <Ring rect={COMMENT_B} opacity={ring(turn + 140, length - 8)} />
      </ScreenWindow>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 5. The office (21.0 to 25.6 s)

function SceneOffice({ length }: { length: number }) {
  const frame = useCurrentFrame();
  const slide = at(frame, [0, length], [0, 1], Easing.linear);
  const enterA = at(frame, [0, 30], [90, 0]);
  const enterB = at(frame, [8, 40], [110, 0]);
  return (
    <AbsoluteFill style={{ opacity: presence(frame, length, 14, 12) }}>
      <Caption x={150} y={64} size={60} width={1600} opacity={at(frame, [12, 28], [0, 1], soft)} shift={at(frame, [12, 34], [20, 0])}>Prazos, casos e clientes no mesmo lugar.</Caption>
      <ScreenWindow src={shot('caso')} x={830 + slide * 30} y={186 + enterB} width={1300} focus={{ cx: 620, cy: 330, zoom: 1.3 }} opacity={at(frame, [8, 26], [0, 1], soft)} />
      <ScreenWindow src={shot('agenda')} x={96 - slide * 30} y={290 + enterA} width={1320} focus={{ cx: 960, cy: 500, zoom: 1.2 }} />
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 6. The name (25.4 to 30.0 s)

function SceneName() {
  const frame = useCurrentFrame();
  const mark = at(frame, [6, 34], [0, 1], soft);
  const word = at(frame, [16, 44], [0, 1], soft);
  const line = at(frame, [40, 66], [0, 1], soft);
  const address = at(frame, [58, 82], [0, 1], soft);
  return (
    <AbsoluteFill style={{ opacity: at(frame, [0, 14], [0, 1], soft), alignItems: 'center', fontFamily: FONT, color: '#FFFFFF', textShadow: '0 2px 30px rgba(10, 37, 64, 0.35)' }}>
      <div style={{ position: 'absolute', top: 300, display: 'flex', alignItems: 'center', gap: 30 }}>
        <Img src={staticFile('launch/lume-logo-claro.png')} style={{ height: 150, opacity: mark, transform: `translate3d(0, ${at(frame, [6, 40], [18, 0])}px, 0)`, filter: 'drop-shadow(0 2px 24px rgba(10, 37, 64, 0.3))' }} />
        <div style={{ fontSize: 132, fontWeight: 500, letterSpacing: '-0.045em', lineHeight: 1, opacity: word, transform: `translate3d(0, ${at(frame, [16, 50], [18, 0])}px, 0)` }}>Justisia</div>
      </div>
      <div style={{ position: 'absolute', top: 520, fontSize: 46, fontWeight: 500, letterSpacing: '-0.025em', opacity: line, transform: `translate3d(0, ${at(frame, [40, 72], [16, 0])}px, 0)` }}>
        Peticione sem medo de citação inventada.
      </div>
      <div style={{ position: 'absolute', top: 612, fontSize: 28, fontWeight: 400, letterSpacing: '-0.01em', opacity: address * 0.92 }}>justisia.com.br</div>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- The film

const CUTS = { ask: [0, 102], plan: [96, 276], document: [270, 636], office: [630, 768], name: [762, 900] } as const;

export function LaunchFilm() {
  const frame = useCurrentFrame();
  const span = (cut: readonly [number, number]) => cut[1] - cut[0];
  const whoosh = (from: number) => <Sequence from={from} durationInFrames={40}><Html5Audio src={staticFile('launch/whoosh.mp3')} volume={0.22} /></Sequence>;
  return (
    <AbsoluteFill style={{ backgroundColor: '#1B5FAE', fontFamily: FONT }}>
      <Sky frame={frame} />
      <Sequence from={CUTS.plan[0]} durationInFrames={span(CUTS.plan)}><ScenePlan length={span(CUTS.plan)} /></Sequence>
      <Sequence from={CUTS.document[0]} durationInFrames={span(CUTS.document)}><SceneDocument length={span(CUTS.document)} /></Sequence>
      <Sequence from={CUTS.office[0]} durationInFrames={span(CUTS.office)}><SceneOffice length={span(CUTS.office)} /></Sequence>
      <Sequence from={CUTS.name[0]} durationInFrames={span(CUTS.name)}><SceneName /></Sequence>
      <Sequence from={CUTS.ask[0]} durationInFrames={span(CUTS.ask)}><SceneAsk length={span(CUTS.ask)} /></Sequence>

      <Html5Audio src={staticFile('launch/music.mp3')} volume={1} />
      <Sequence from={8} durationInFrames={70}><Html5Audio src={staticFile('launch/typing.mp3')} volume={0.32} /></Sequence>
      {whoosh(CUTS.plan[0] - 4)}
      {whoosh(CUTS.document[0] - 4)}
      {whoosh(CUTS.office[0] - 4)}
      <Sequence from={CUTS.name[0] + 6} durationInFrames={50}><Html5Audio src={staticFile('launch/chime.mp3')} volume={0.26} /></Sequence>
    </AbsoluteFill>
  );
}
