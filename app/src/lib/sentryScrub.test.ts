import { describe, expect, it } from "vitest";

import { scrubSentryPayload } from "./sentryScrub";

describe("sentry payload scrub", () => {
  it("redacts emails, tokens and sensitive keys", () => {
    const scrubbed = scrubSentryPayload({
      message: "Failed for ada@example.com with Bearer secret-token-value",
      email: "ada@example.com",
      accessToken: "token-123",
      password: "hunter2",
      headers: { authorization: "Bearer abc" },
      nested: {
        body: { card: "4111" },
        note: "refreshToken=abc123 more text",
      },
    });

    expect(scrubbed).toEqual({
      message: "Failed for [email] with Bearer [redacted]",
      email: "[redacted]",
      accessToken: "[redacted]",
      password: "[redacted]",
      headers: "[redacted]",
      nested: {
        body: "[redacted]",
        note: "[redacted] more text",
      },
    });
    expect(JSON.stringify(scrubbed)).not.toContain("ada@example.com");
    expect(JSON.stringify(scrubbed)).not.toContain("secret-token-value");
  });

  it("truncates very deep structures", () => {
    let value: unknown = "leaf";
    for (let index = 0; index < 10; index += 1) {
      value = { next: value };
    }
    expect(JSON.stringify(scrubSentryPayload(value))).toContain("[truncated]");
  });
});
