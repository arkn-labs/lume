// Route handlers that read the office session call next/headers. Import this module before any
// route, then import the route dynamically: its next/headers resolves to request-headers.ts, which
// serves the headers that `requestHeaders.run` scopes.
import { registerHooks } from 'node:module';
import { after } from 'node:test';

const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'next/headers' ? { url: new URL('./request-headers.ts', import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());
