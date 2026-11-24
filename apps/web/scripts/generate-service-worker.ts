import { randomUUID } from "node:crypto";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

// Changing the worker on every build makes updates discoverable even when only
// application code changed. The previous worker stays active until accepted.
const template = await readFile(new URL("./service-worker.js", import.meta.url), "utf8");
const pushClient = await readFile(new URL("../src/lib/notifications/push-client.js", import.meta.url), "utf8");
await writeFile(new URL("../public/sw.js", import.meta.url),
  `${pushClient.replace(/^export /gm, "")}\n${template.replace("__K5_BUILD__", randomUUID())}`);

// pdf.js renders signature PDFs in the browser; copy its worker into public/ so Vite/Cloudflare
// Assets serves it at /pdf.worker.min.mjs without bundling a bare package URL.
const require = createRequire(import.meta.url);
await copyFile(
  require.resolve("pdfjs-dist/legacy/build/pdf.worker.min.mjs"),
  new URL("../public/pdf.worker.min.mjs", import.meta.url),
);
