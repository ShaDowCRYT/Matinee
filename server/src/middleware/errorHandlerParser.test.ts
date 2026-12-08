// Copied from rota: server/src/middleware/errorHandlerParser.test.ts (9eb0544). Changes: builds the app through Matinee's createApp; expects the coded error body.
import type { Server } from "node:http";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";

function makeApp(): Express {
  return createApp({
    checkDatabase: () => Promise.resolve(),
    checkRedis: () => Promise.resolve(true),
    trustProxyHops: 0,
  });
}

function startServer(
  app: Express,
): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("Expected the server to bind to a TCP port"));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

describe("malformed JSON", () => {
  let server: Server | undefined;

  afterEach(async () => {
    const running = server;
    server = undefined;
    if (running === undefined) return;
    await new Promise<void>((resolve, reject) => {
      running.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("returns 400 without exposing parser details", async () => {
    const started = await startServer(makeApp());
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: "Invalid request", code: "INVALID_REQUEST" });
  });
});
