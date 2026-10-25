/**
 * Regenerate the install icons, the favicon and the SVG icon from the logo (Lady Justice with the
 * spark, public/brand/lume-logo-escuro.png). The whole drawing is scaled down to fit the square,
 * never cropped, in ink on a transparent ground. Only the maskable and Apple icons, which the
 * platforms fill and cut to their own shape, sit on the landing's paper so the ink still shows.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const INK = "#121A26";
const PAPER = "#FCFDFE";
const source = await readFile(new URL("../public/brand/lume-logo-escuro.png", import.meta.url));
const logo = await loadImage(source);

/** The logo in ink, as wide as `scale` of the square and centred in it. */
const iconAt = (size: number, scale: number, ground?: string) => {
  const canvas = createCanvas(size, size);
  const context = canvas.getContext("2d");
  if (ground) {
    context.fillStyle = ground;
    context.fillRect(0, 0, size, size);
  }
  const width = size * scale;
  const height = width * logo.height / logo.width;
  const ink = createCanvas(size, size);
  const inkContext = ink.getContext("2d");
  inkContext.drawImage(logo, (size - width) / 2, (size - height) / 2, width, height);
  inkContext.globalCompositeOperation = "source-in";
  inkContext.fillStyle = INK;
  inkContext.fillRect(0, 0, size, size);
  context.drawImage(ink, 0, 0);
  return canvas;
};

const output = new URL("../public/icons/", import.meta.url);
await mkdir(output, { recursive: true });
for (const [name, size, scale, ground] of [
  ["icon-192.png", 192, 0.92, undefined],
  ["icon-512.png", 512, 0.92, undefined],
  // The maskable safe zone is the centred circle of 80%: the logo's corners stay inside it.
  ["maskable-512.png", 512, 0.62, PAPER],
  ["apple-touch-icon.png", 180, 0.78, PAPER],
] as const) {
  await writeFile(new URL(name, output), iconAt(size, scale, ground).toBuffer("image/png"));
}

// ICO accepts an embedded PNG image. Keeping this generated from the logo prevents an old
// favicon from surviving a brand update because browsers prefer /favicon.ico aggressively.
const png = iconAt(64, 1).toBuffer("image/png");
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // icon
header.writeUInt16LE(1, 4); // one image
header.writeUInt8(64, 6);
header.writeUInt8(64, 7);
header.writeUInt8(0, 8);
header.writeUInt8(0, 9);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(header.length, 18);
await writeFile(new URL("../src/app/favicon.ico", import.meta.url), Buffer.concat([header, png]));

// The SVG icon draws the logo through its alpha, in ink, and in white where the browser is dark.
const small = createCanvas(256, Math.round(256 * logo.height / logo.width));
small.getContext("2d").drawImage(logo, 0, 0, small.width, small.height);
const height = 64 * logo.height / logo.width;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>rect{fill:${INK}}@media (prefers-color-scheme:dark){rect{fill:#fff}}</style>`
  + `<mask id="lume" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64" style="mask-type:alpha">`
  + `<image href="data:image/png;base64,${small.toBuffer("image/png").toString("base64")}" x="0" y="${((64 - height) / 2).toFixed(2)}" width="64" height="${height.toFixed(2)}"/></mask>`
  + `<rect width="64" height="64" mask="url(#lume)"/></svg>\n`;
await writeFile(new URL("../src/app/icon.svg", import.meta.url), svg);
