import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";

// Error monitoring for server errors only. Task text must never reach
// Sentry, so each event is rebuilt from an allowlist: the error type, its
// stack trace (code locations only) and the request method and path. Error
// messages are dropped because database and parse errors can quote user
// input. Without SENTRY_DSN this does nothing.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    level: event.level,
    platform: event.platform,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
  };
  if (event.exception?.values) {
    scrubbed.exception = {
      values: event.exception.values.map((exception) => ({
        type: exception.type,
        mechanism: exception.mechanism,
        stacktrace: exception.stacktrace && {
          frames: exception.stacktrace.frames?.map((frame) => ({
            filename: frame.filename,
            module: frame.module,
            function: frame.function,
            lineno: frame.lineno,
            colno: frame.colno,
            in_app: frame.in_app,
          })),
        },
      })),
    };
  }
  if (event.request) {
    scrubbed.request = {
      method: event.request.method,
      // Path only: query strings can carry search terms.
      url: event.request.url?.split("?")[0],
    };
  }
  return scrubbed;
}

export function initSentry(): boolean {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    // Collect nothing beyond the error itself. The defaults would attach
    // request bodies, AI prompts and stack-frame variables, any of which can
    // hold task text.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    // Errors only: no performance tracing.
    tracesSampleRate: 0,
    beforeBreadcrumb: () => null,
    beforeSend: (event) => scrubEvent(event),
  });
  return true;
}

export function captureServerError(err: unknown): void {
  Sentry.captureException(err);
}
