// Copied from rota: server/src/trustProxy.test.ts (9eb0544). Changes: asserts the configured hop count on createApp (the app owns its 404 handler, so tests read the Express setting instead of adding a route).
import { describe, expect, it } from "vitest";

import { createApp } from "./app.js";

function makeApp(trustProxyHops: number) {
  return createApp({
    checkDatabase: async () => {},
    checkRedis: async () => true,
    trustProxyHops,
  });
}

describe("trust proxy", () => {
  it("does not trust forwarded headers when hops is 0", () => {
    expect(makeApp(0).get("trust proxy")).toBeFalsy();
  });

  it("applies the configured number of hops", () => {
    expect(makeApp(1).get("trust proxy")).toBe(1);
    expect(makeApp(2).get("trust proxy")).toBe(2);
  });
});
