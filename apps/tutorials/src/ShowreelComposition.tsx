import { AbsoluteFill, Easing, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = '"DM Sans", "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function ChapterPill({ index, label }: { index: string; label: string }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const y = interpolate(frame, [0, 14], [10, 0], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <div
      style={{
        position: 'absolute',
        top: 34,
        left: 56,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '7px 14px',
        borderRadius: 7,
        background: 'rgba(19, 20, 23, 0.78)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        backdropFilter: 'blur(12px)',
        fontFamily: FONT,
        fontSize: 15,
        fontWeight: 500,
        color: '#F2F3F5',
        letterSpacing: '-0.01em',
        opacity,
        transform: `translate3d(0, ${y}px, 0)`,
        zIndex: 20,
      }}
    >
      <span style={{ color: '#7EB2FF', fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>{index}</span>
      <span style={{ color: 'rgba(255,255,255,0.28)' }}>·</span>
      <span>{label}</span>
    </div>
  );
}

function ScreenFrame({
  src,
  scale = 1,
  x = 0,
  y = 0,
  opacity = 1,
  maxWidth = 1720,
}: {
  src: string;
  scale?: number;
  x?: number;
  y?: number;
  opacity?: number;
  maxWidth?: number;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '76px 56px 44px',
        opacity,
        transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
        transformOrigin: 'center center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth,
          borderRadius: 14,
          overflow: 'hidden',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          boxShadow: '0 28px 80px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.05)',
          background: '#131417',
        }}
      >
        <Img src={staticFile(src)} style={{ display: 'block', width: '100%', height: 'auto' }} />
      </div>
    </div>
  );
}

function AnimatedCursor({
  x,
  y,
  clickProgress = 0,
  opacity = 1,
}: {
  x: number;
  y: number;
  clickProgress?: number;
  opacity?: number;
}) {
  const rippleScale = interpolate(clickProgress, [0, 1], [0.4, 2.2], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const rippleOpacity = interpolate(clickProgress, [0, 0.2, 1], [0, 0.75, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const pressScale = clickProgress > 0 && clickProgress < 0.35 ? 0.88 : 1;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        opacity,
        transform: `translate3d(-4px, -4px, 0) scale(${pressScale})`,
        pointerEvents: 'none',
        zIndex: 30,
      }}
    >
      {rippleOpacity > 0.01 && (
        <div
          style={{
            position: 'absolute',
            left: -14,
            top: -14,
            width: 34,
            height: 34,
            borderRadius: 999,
            border: '2px solid #4F8FF7',
            background: 'rgba(79, 143, 247, 0.22)',
            opacity: rippleOpacity,
            transform: `scale(${rippleScale})`,
          }}
        />
      )}
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" style={{ filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.55))' }}>
        <path
          d="M5 3.5L22.5 14.5L14.2 16.4L10.3 24L5 3.5Z"
          fill="#FFFFFF"
          stroke="#131417"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** 0–2.5s (75 frames): Clean nocturnal Horizon opening beat. */
function SceneOpening() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 26 });
  const fadeOut = interpolate(frame, [56, 75], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const y = interpolate(enter, [0, 1], [22, 0]);
  return (
    <AbsoluteFill
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: FONT,
        opacity: enter * fadeOut,
        transform: `translate3d(0, ${y}px, 0)`,
      }}
    >
      <div style={{ textAlign: 'center', maxWidth: 1120, padding: '0 64px' }}>
        <p
          style={{
            margin: 0,
            fontSize: 66,
            lineHeight: 1.08,
            fontWeight: 500,
            letterSpacing: '-0.035em',
            color: '#FFFFFF',
            textShadow: '0 8px 36px rgba(0, 0, 0, 0.45)',
          }}
        >
          Seu escritório jurídico, integrado.
        </p>
      </div>
    </AbsoluteFill>
  );
}

/** 2.5–8.5s (180 frames): Real Início Horizon -> typed command -> Bento grid focus. */
function SceneInicio() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 180 }, durationInFrames: 24 });
  const exit = interpolate(frame, [164, 180], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const typedMix = interpolate(frame, [52, 66], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const bentoMix = interpolate(frame, [112, 128], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const zoom = interpolate(frame, [0, 50, 112, 180], [0.96, 1.01, 1.04, 1.02], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const panY = interpolate(enter, [0, 1], [28, 0]);

  const cursorX = interpolate(frame, [18, 46, 110, 145], [520, 860, 860, 1160], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const cursorY = interpolate(frame, [18, 46, 110, 145], [700, 425, 425, 670], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const click = interpolate(frame, [46, 62], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ opacity: exit }}>
      <ChapterPill index="01" label="Início e painel do escritório" />
      <ScreenFrame src="showreel/01-inicio.png" scale={zoom} y={panY} opacity={enter} />
      {typedMix > 0.01 && <ScreenFrame src="showreel/02-inicio-typed.png" scale={zoom} y={panY} opacity={typedMix * (1 - bentoMix)} />}
      {bentoMix > 0.01 && <ScreenFrame src="showreel/01b-bento.png" scale={zoom} y={panY} opacity={bentoMix} />}
      <AnimatedCursor x={cursorX} y={cursorY} clickProgress={click} opacity={interpolate(frame, [14, 24, 160, 175], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    </AbsoluteFill>
  );
}

/** 8.5–14.0s (165 frames): Clicking Justisia button -> real right-side floating drawer glides in. */
function SceneDrawer() {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 16], [0, 1], { extrapolateRight: 'clamp' });
  const exit = interpolate(frame, [148, 165], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const drawerMix = interpolate(frame, [38, 54], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const focusScale = interpolate(frame, [50, 140], [1.0, 1.07], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const focusX = interpolate(frame, [50, 140], [0, -56], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });

  const cursorX = interpolate(frame, [8, 34, 86, 128], [1080, 1626, 1480, 1460], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const cursorY = interpolate(frame, [8, 34, 86, 128], [460, 114, 520, 620], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const click = interpolate(frame, [34, 50], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ opacity: enter * exit }}>
      <ChapterPill index="02" label="A Justisia flutuante ao lado de qualquer tela" />
      <ScreenFrame src="showreel/01-inicio.png" scale={focusScale} x={focusX} opacity={1 - drawerMix * 0.9} />
      {drawerMix > 0.01 && <ScreenFrame src="showreel/03-drawer-right.png" scale={focusScale} x={focusX} opacity={drawerMix} />}
      <AnimatedCursor x={cursorX} y={cursorY} clickProgress={click} opacity={interpolate(frame, [6, 14, 145, 160], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    </AbsoluteFill>
  );
}

/** 14.0–18.5s (135 frames): Real Search ⌘K + Pinned tabs + Caso no Cofre. */
function SceneSearchAndCase() {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const exit = interpolate(frame, [118, 135], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const caseMix = interpolate(frame, [60, 74], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const zoom = interpolate(frame, [0, 135], [1.0, 1.04], { extrapolateRight: 'clamp' });

  const cursorX = interpolate(frame, [10, 48, 86, 116], [960, 720, 420, 310], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const cursorY = interpolate(frame, [10, 48, 86, 116], [280, 410, 116, 116], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const click = interpolate(frame, [48, 62], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ opacity: enter * exit }}>
      <ChapterPill index="03" label="Busca instantânea, abas fixadas e casos no Cofre" />
      <ScreenFrame src="showreel/04-search-cmdk.png" scale={zoom} opacity={1 - caseMix} />
      {caseMix > 0.01 && <ScreenFrame src="showreel/05-caso-cofre.png" scale={zoom} opacity={caseMix} />}
      <AnimatedCursor x={cursorX} y={cursorY} clickProgress={click} opacity={interpolate(frame, [8, 16, 116, 130], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    </AbsoluteFill>
  );
}

/** 18.5–23.5s (150 frames): Real Conferência de Citações na Fonte component. */
function SceneCitations() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 180 }, durationInFrames: 22 });
  const exit = interpolate(frame, [132, 150], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const scale = interpolate(frame, [0, 150], [0.98, 1.05], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });

  const cursorX = interpolate(frame, [18, 60, 108], [620, 1360, 1360], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const cursorY = interpolate(frame, [18, 60, 108], [575, 420, 745], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const click = interpolate(frame, [58, 72], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ opacity: enter * exit }}>
      <ChapterPill index="04" label="Conferência de cada citação na fonte" />
      <ScreenFrame src="showreel/06-citacoes.png" scale={scale} maxWidth={1680} />
      <AnimatedCursor x={cursorX} y={cursorY} clickProgress={click} opacity={interpolate(frame, [14, 24, 130, 145], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    </AbsoluteFill>
  );
}

/** 23.5–28.0s (135 frames): Clean nocturnal Google Flow end card (emblem + Justisia ONLY, no subtitle). */
function SceneEnd() {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 26], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const scale = interpolate(frame, [0, 135], [1.04, 1.0], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Img
        src={staticFile('showreel/end-justisia.jpg')}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
}

export const SHOWREEL_FPS = 30;
export const SHOWREEL_FRAMES = 840; // 28.0 seconds at 30fps

export function JustisiaShowreel() {
  const frame = useCurrentFrame();
  const bgScale = interpolate(frame, [0, SHOWREEL_FRAMES], [1.0, 1.07], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: '#131417', fontFamily: FONT }}>
      {/* Nocturnal Horizon sky backdrop from Google Flow */}
      <Img
        src={staticFile('showreel/bg-horizon.jpg')}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${bgScale})`,
        }}
      />
      {/* Subtle vignette so the real obsidian screens pop cleanly */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(85% 85% at 50% 45%, rgba(11, 23, 48, 0.14) 0%, rgba(19, 20, 23, 0.52) 100%)',
        }}
      />

      <Sequence from={0} durationInFrames={75}>
        <SceneOpening />
      </Sequence>
      <Sequence from={75} durationInFrames={180}>
        <SceneInicio />
      </Sequence>
      <Sequence from={255} durationInFrames={165}>
        <SceneDrawer />
      </Sequence>
      <Sequence from={420} durationInFrames={135}>
        <SceneSearchAndCase />
      </Sequence>
      <Sequence from={555} durationInFrames={150}>
        <SceneCitations />
      </Sequence>
      <Sequence from={705} durationInFrames={135}>
        <SceneEnd />
      </Sequence>
    </AbsoluteFill>
  );
}
