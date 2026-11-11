import type { Breadcrumb, ErrorEvent } from '@sentry/core';

/**
 * What an error report from the native app may carry. The app shows legal documents, client records and
 * conversations, so everything is dropped unless listed here: the same rule as the server's
 * observability/privacy.ts. It lives here, apart from the app, so the site's test suite covers it.
 */
const CONTEXT_FIELDS: Record<string, readonly string[]> = {
  os: ['name', 'version'],
  device: ['family', 'model', 'manufacturer', 'brand', 'arch', 'simulator'],
  app: ['app_version', 'app_build', 'app_identifier', 'in_foreground'],
  react_native_context: ['js_engine', 'hermes_version', 'hermes_debug_info', 'react_native_version', 'expo', 'expo_sdk_version', 'turbo_module', 'fabric', 'component_stack'],
  trace: ['trace_id', 'span_id', 'parent_span_id'],
};

const REQUEST_BREADCRUMBS = ['xhr', 'fetch', 'http'];
const BREADCRUMB_CATEGORIES = [...REQUEST_BREADCRUMBS, 'app.lifecycle'];

/** Stands in for the text of an error whose message the server wrote, which may name a client or a case. */
export const SERVER_TEXT = '[texto do servidor]';

/** Route names are lowercase words; any other path segment (an id, a number, an e-mail) names a record. */
const ROUTE_WORD = /^[a-z][a-z-]*$/;

/** A URL without its query and with every record id replaced, so it says which route and not whose data. */
export function telemetryUrl(value: string): string {
  const [location] = value.split(/[?#]/);
  const match = /^([a-z][a-z0-9+.-]*:\/\/[^/]*)?(\/.*)?$/i.exec(location);
  if (!match || match[1]?.includes('@')) return '[url]';
  const path = (match[2] ?? '').split('/').map(segment => (!segment || ROUTE_WORD.test(segment) ? segment : '[id]')).join('/');
  return `${match[1] ?? ''}${path}`;
}

function pick(source: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(fields.filter(field => source[field] !== undefined).map(field => [field, source[field]]));
}

/** Requests keep their route, method and status; app lifecycle keeps its state. Console lines, touches and the rest go. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (!breadcrumb.category || !BREADCRUMB_CATEGORIES.includes(breadcrumb.category)) return null;
  const data = breadcrumb.data ?? {};
  const request = REQUEST_BREADCRUMBS.includes(breadcrumb.category);
  return {
    timestamp: breadcrumb.timestamp,
    category: breadcrumb.category,
    type: breadcrumb.type,
    level: breadcrumb.level,
    data: request
      ? {
          ...(typeof data.url === 'string' ? { url: telemetryUrl(data.url) } : {}),
          ...(typeof data.method === 'string' ? { method: data.method } : {}),
          ...(typeof data.status_code === 'number' ? { status_code: data.status_code } : {}),
        }
      : pick(data, ['state']),
  };
}

/**
 * The report as it leaves the phone: no person, no IP address, no request, no free-form payload.
 * `serverText` says the error's message came from the server and is replaced.
 */
export function scrubEvent(event: ErrorEvent, { serverText }: { serverText: boolean }): ErrorEvent {
  const { user: _user, extra: _extra, server_name: _serverName, request: _request, ...rest } = event;
  return {
    ...rest,
    // Without this the ingestion service infers a person's IP address from the connection.
    sdk: { ...event.sdk, settings: { ...event.sdk?.settings, infer_ip: 'never' } },
    ...(event.message !== undefined ? { message: serverText ? SERVER_TEXT : event.message } : {}),
    ...(event.transaction !== undefined ? { transaction: telemetryUrl(event.transaction) } : {}),
    breadcrumbs: (event.breadcrumbs ?? []).flatMap(breadcrumb => scrubBreadcrumb(breadcrumb) ?? []),
    contexts: Object.fromEntries(Object.entries(event.contexts ?? {}).flatMap(([name, context]) =>
      CONTEXT_FIELDS[name] && context ? [[name, pick(context, CONTEXT_FIELDS[name])]] : [])),
    ...(event.exception ? {
      exception: {
        ...event.exception,
        values: event.exception.values?.map(exception => ({
          ...exception,
          ...(serverText ? { value: SERVER_TEXT } : {}),
          ...(exception.stacktrace ? {
            stacktrace: {
              ...exception.stacktrace,
              frames: exception.stacktrace.frames?.map(({ vars: _vars, pre_context: _before, context_line: _line, post_context: _after, ...frame }) => frame),
            },
          } : {}),
        })),
      },
    } : {}),
  };
}
