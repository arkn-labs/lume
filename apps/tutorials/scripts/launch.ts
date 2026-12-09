// Renders the launch film (JustisiaLaunch): `tsx scripts/launch.ts stills 50,180` or `tsx scripts/launch.ts video`.
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const [mode = 'video', list = ''] = process.argv.slice(2);
const output = resolve('../../output/launch-film');
mkdirSync(output, { recursive: true });
const serveUrl = await bundle({ entryPoint: resolve('src/index.tsx'), publicDir: resolve('public') });
const composition = await selectComposition({ serveUrl, id: 'JustisiaLaunch', inputProps: {} });
if (mode === 'stills') {
  for (const frame of list.split(',').map(Number)) {
    await renderStill({ composition, serveUrl, frame, output: resolve(output, `frame-${String(frame).padStart(3, '0')}.jpg`), imageFormat: 'jpeg', jpegQuality: 88, inputProps: {} });
    console.log('still', frame);
  }
} else {
  await renderMedia({
    composition, serveUrl, codec: 'h264', outputLocation: resolve(output, 'justisia-lancamento.mp4'), inputProps: {},
    crf: 17, pixelFormat: 'yuv420p', audioBitrate: '192k', concurrency: 2, imageFormat: 'jpeg', jpegQuality: 95,
    onProgress: ({ progress }) => { if (Math.round(progress * 100) % 10 === 0) process.stdout.write(`\r${Math.round(progress * 100)}%`); },
  });
  console.log('\nvideo written');
}
