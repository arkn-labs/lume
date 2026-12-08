// What leaves the process as telemetry: Sentry envelopes sent by a client bound with the
// production options, and console lines. Neither needs the database.
/** Every Sentry envelope the app sends while a real client with the production options is bound. */
export async function recordTelemetry() {
  const { ServerRuntimeClient, createStackParser, createTransport, nodeStackLineParser, setCurrentClient } = await import('@sentry/core');
  const { serverOptions } = await import('../../src/lib/observability/options');
  const sent: string[] = [];
  const options = serverOptions('web', {
    SENTRY_DSN: 'https://public@o0.ingest.sentry.io/0',
    SENTRY_ENABLED: 'true',
    SENTRY_ENVIRONMENT: 'test',
    SENTRY_TRACES_SAMPLE_RATE: '1',
  });
  const client = new ServerRuntimeClient({
    ...options, integrations: [], stackParser: createStackParser(nodeStackLineParser()),
    transport: transportOptions => createTransport(transportOptions, async request => {
      sent.push(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body));
      return { statusCode: 200 };
    }),
  } as ConstructorParameters<typeof ServerRuntimeClient>[0]);
  setCurrentClient(client);
  client.init();
  return { sent, flush: () => client.flush(10_000) };
}

const consoleMethods = ['log', 'info', 'warn', 'error', 'debug'] as const;
/** Copies every console line into `lines` while still printing it. */
export function recordConsole() {
  const lines: string[] = [];
  const originals = Object.fromEntries(consoleMethods.map(name => [name, console[name]])) as Record<(typeof consoleMethods)[number], (...args: unknown[]) => void>;
  for (const name of consoleMethods) {
    console[name] = (...args: unknown[]) => {
      lines.push(args.map(arg => typeof arg === 'string' ? arg : (() => { try { return JSON.stringify(arg); } catch { return String(arg); } })()).join(' '));
      originals[name].apply(console, args);
    };
  }
  return { lines, restore: () => { for (const name of consoleMethods) console[name] = originals[name]; } };
}
