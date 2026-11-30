import { defineConfig, loadEnv, type Plugin } from "vite";
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { sentryBuildOptions } from './scripts/sentry-build';
import { phosphorWeights } from './scripts/phosphor-weights';
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import { fileURLToPath } from 'node:url';
// import.meta.dirname rather than __dirname: this package is ESM ("type": "module").
const localDatabase = loadEnv('development',process.cwd(),'DATABASE_URL').DATABASE_URL;
if (localDatabase) process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??= localDatabase;
const emptyStub = fileURLToPath(new URL('./empty-stub.js', import.meta.url));

// pdfjs-dist cannot run in workerd (rsc/ssr), but the browser (client) uses it to render PDFs
// for signature envelopes and client-portal acceptance. Stub it only outside the client bundle.
function workerdOnlyPdfjsStub(): Plugin {
  return {
    name: 'workerd-only-pdfjs-stub',
    enforce: 'pre',
    resolveId(source) {
      if (this.environment?.name === 'client') return null;
      if (/^pdfjs-dist(\/.*)?$/.test(source)) return emptyStub;
      return null;
    },
  };
}

export default defineConfig(({ mode }) => ({
  define: {
    'process.env.K5_RUNTIME': JSON.stringify('cloudflare'),
    'process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT': JSON.stringify(loadEnv(mode, process.cwd(), 'NEXT_PUBLIC_').NEXT_PUBLIC_SENTRY_ENVIRONMENT || (mode === 'production' ? 'production' : 'development')),
  },
  build: { sourcemap: sentryBuildOptions.authToken ? 'hidden' : false },
  plugins: [
    workerdOnlyPdfjsStub(),
    // The icon weights the office draws; AppIcon (src/components/ui/icons.ts) allows the same two.
    phosphorWeights(['regular', 'fill']),
    vinext(),
    cloudflare({
      ...(process.env.K5_PREVIEW_CONFIG ? { configPath: process.env.K5_PREVIEW_CONFIG } : {}),
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
    sentryVitePlugin({
      ...sentryBuildOptions,
      sourcemaps: {
        disable: !sentryBuildOptions.authToken,
        assets: ['./dist/**'],
        filesToDeleteAfterUpload: ['./dist/client/**/*.map'],
      },
    }),
  ],
  resolve: {
    // Regular expressions, not bare strings: a string alias matches by prefix, so
    // "pdfjs-dist/legacy/build/pdf.mjs" would resolve to "empty-stub.js/legacy/build/pdf.mjs".
    // The optional (/.*)? group sends the package and every subpath to the same stub.
    //
    // These three cannot run in workerd: @napi-rs/canvas is a native addon, and pdfjs-dist and
    // tesseract.js depend on it to rasterise and recognise. Extraction and OCR stay in the Node
    // worker. Stubbing beats externalising because an external import would resolve at build time
    // and then fail at runtime, in production, on a document a person just uploaded.
    alias: [
      // Signing parses and renders PDFs in Node. Exclude the local adapter even if its branch is retained.
      { find: /^\.\/processor-node$/, replacement: emptyStub },
      { find: /^@napi-rs\/canvas(\/.*)?$/, replacement: emptyStub },
      { find: /^tesseract\.js(\/.*)?$/, replacement: emptyStub },
      // pkce-challenge declares no "workerd" export condition, so resolution fails outright. It
      // arrives only transitively, through @ai-sdk/mcp and shadcn's MCP SDK; nothing in src/ builds
      // an MCP client, and Lume's WebMCP runs in the browser. The stub throws if that ever changes.
      { find: /^pkce-challenge(\/.*)?$/, replacement: emptyStub },
    ],
  },
}));
