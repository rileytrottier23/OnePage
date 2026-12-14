import { afterEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";
import { initSentry, scrubEvent } from "./sentry";

vi.mock("@sentry/node", () => ({ init: vi.fn(), captureException: vi.fn() }));

const taskText = "Plan the surprise party for Sam";

function eventWithTaskText(): ErrorEvent {
  return {
    type: undefined,
    event_id: "abc",
    level: "error",
    environment: "production",
    message: taskText,
    logentry: { message: taskText },
    tags: { note: taskText },
    contexts: { app: { note: taskText } },
    server_name: "host-1",
    request: {
      method: "POST",
      url: "https://onepage.example/api/tasks?q=surprise",
      data: { content: taskText },
      cookies: { session: "secret" },
      headers: { authorization: "Bearer token" },
      query_string: "q=surprise",
    },
    user: { id: "user-1", email: "someone@example.com" },
    breadcrumbs: [{ message: taskText }],
    extra: { body: taskText },
    exception: {
      values: [{
        type: "DatabaseError",
        value: `Failing row contains (${taskText})`,
        stacktrace: {
          frames: [{
            function: "createTask",
            filename: "server/storage.ts",
            lineno: 42,
            vars: { content: taskText },
          }],
        },
      }],
    },
  };
}

describe("scrubEvent", () => {
  it("removes task text and user details from error reports", () => {
    const sent = JSON.stringify(scrubEvent(eventWithTaskText()));
    expect(sent).not.toContain(taskText);
    expect(sent).not.toContain("q=surprise");
    expect(sent).not.toContain("secret");
    expect(sent).not.toContain("Bearer");
    expect(sent).not.toContain("someone@example.com");
    expect(sent).not.toContain("host-1");
  });

  it("keeps the error type, code location and request path", () => {
    const scrubbed = scrubEvent(eventWithTaskText());
    expect(scrubbed.request).toEqual({
      method: "POST",
      url: "https://onepage.example/api/tasks",
    });
    const exception = scrubbed.exception?.values?.[0];
    expect(exception?.type).toBe("DatabaseError");
    expect(exception?.stacktrace?.frames?.[0]).toMatchObject({
      function: "createTask",
      filename: "server/storage.ts",
      lineno: 42,
    });
    expect(scrubbed.environment).toBe("production");
  });
});

describe("initSentry", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(Sentry.init).mockClear();
  });

  it("does nothing without SENTRY_DSN", () => {
    vi.stubEnv("SENTRY_DSN", "");
    expect(initSentry()).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("turns off data collection and scrubs every event", () => {
    vi.stubEnv("SENTRY_DSN", "https://key@o0.ingest.sentry.io/0");
    expect(initSentry()).toBe(true);
    const options = vi.mocked(Sentry.init).mock.calls[0][0]!;
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      httpBodies: [],
      genAI: { inputs: false, outputs: false },
      stackFrameVariables: false,
    });
    expect(options.tracesSampleRate).toBe(0);
    const sent = options.beforeSend!(eventWithTaskText(), {});
    expect(JSON.stringify(sent)).not.toContain(taskText);
  });
});
