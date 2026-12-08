import { createHash } from "node:crypto";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

// Stamp VERSION from the service worker's own content hash so browsers only
// reinstall /sw.js when offline/push behavior actually changes, not on every deploy.
const template = await readFile(new URL("./service-worker.js", import.meta.url), "utf8");
const pushClient = await readFile(new URL("../src/lib/notifications/push-client.js", import.meta.url), "utf8");
const body = `${pushClient.replace(/^export /gm, "")}\n${template}`;
const version = createHash("sha256").update(body).digest("hex").slice(0, 16);
await writeFile(new URL("../public/sw.js", import.meta.url), body.replace("__K5_BUILD__", version));

// pdf.js renders signature PDFs in the browser; copy its worker into public/ so Vite/Cloudflare
// Assets serves it at /pdf.worker.min.mjs without bundling a bare package URL.
const require = createRequire(import.meta.url);
await copyFile(
  require.resolve("pdfjs-dist/legacy/build/pdf.worker.min.mjs"),
  new URL("../public/pdf.worker.min.mjs", import.meta.url),
);
