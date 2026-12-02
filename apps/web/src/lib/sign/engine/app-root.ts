import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

// Justisia: the engine finds its fonts and packages from apps/web, the working
// directory of `next dev`, the tests and the LumeProcessor container, or from
// the repository root. Not from import.meta.url: Next.js rewrites it to the
// chunk, and Turbopack fails the build on `new URL("<folder>/", import.meta.url)`,
// which it reads as an asset import.

/** apps/web, found from the working directory. */
export function signAppRoot(cwd = process.cwd()): string {
  const nested = join(cwd, "apps", "web");
  return existsSync(join(nested, "assets", "sign-fonts")) ? nested : cwd;
}

/** `require.resolve` from apps/web's dependencies. */
export function resolveSignPackage(specifier: string): string {
  return createRequire(join(signAppRoot(), "package.json")).resolve(specifier);
}
