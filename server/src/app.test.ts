// Copied from rota: server/src/app.test.ts (9eb0544). Changes: single /health route that checks both dependencies; added unknown-route 404 with the error shape.
import type { Server } from "node:http";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp, type DatabaseCheck, type RedisCheck } from "./app.js";

const databaseFailureMessage = "database password is wrong";
const redisFailureMessage = "redis connection refused";

const databaseOk: DatabaseCheck = () => Promise.resolve();
const databaseDown: DatabaseCheck = () =>
  Promise.reject(new Error(databaseFailureMessage));

const redisOk: RedisCheck = () => Promise.resolve(true);
const redisDown: RedisCheck = () => Promise.resolve(false);
const redisThrows: RedisCheck = () =>
  Promise.reject(new Error(redisFailureMessage));

function appWith(database: DatabaseCheck, redis: RedisCheck) {
  return createApp({
    checkDatabase: database,
    checkRedis: redis,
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

function expectNoErrorText(body: unknown): void {
  const text = JSON.stringify(body);
  expect(text).not.toContain(databaseFailureMessage);
  expect(text).not.toContain(redisFailureMessage);
}

describe("health route", () => {
  let server: Server | undefined;

  afterEach(async () => {
    const running = server;
    server = undefined;
    if (running === undefined) return;
    await new Promise<void>((resolve, reject) => {
      running.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("GET /health returns 200 when both checks succeed", async () => {
    const started = await startServer(appWith(databaseOk, redisOk));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      database: "ok",
      redis: "ok",
    });
  });

  it("GET /health does not expose the x-powered-by header", async () => {
    const started = await startServer(appWith(databaseOk, redisOk));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`);

    expect(response.headers.get("x-powered-by")).toBeNull();
  });

  it("GET /health returns 503 without leaking the error when the database fails", async () => {
    const started = await startServer(appWith(databaseDown, redisOk));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      status: "error",
      database: "unavailable",
      redis: "ok",
    });
    expectNoErrorText(body);
  });

  it("GET /health returns 503 without leaking the error when redis fails", async () => {
    const started = await startServer(appWith(databaseOk, redisDown));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      status: "error",
      database: "ok",
      redis: "unavailable",
    });
    expectNoErrorText(body);
  });

  it("GET /health returns 503 without leaking the error when the redis check throws", async () => {
    const started = await startServer(appWith(databaseOk, redisThrows));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      status: "error",
      database: "ok",
      redis: "unavailable",
    });
    expectNoErrorText(body);
  });

  it("GET /health returns 503 when both checks fail", async () => {
    const started = await startServer(appWith(databaseDown, redisDown));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/health`);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      status: "error",
      database: "unavailable",
      redis: "unavailable",
    });
    expectNoErrorText(body);
  });
});

describe("unknown route", () => {
  let server: Server | undefined;

  afterEach(async () => {
    const running = server;
    server = undefined;
    if (running === undefined) return;
    await new Promise<void>((resolve, reject) => {
      running.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("returns 404 with the error shape", async () => {
    const started = await startServer(appWith(databaseOk, redisOk));
    server = started.server;

    const response = await fetch(`${started.baseUrl}/does-not-exist`);
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({ error: "Not found", code: "NOT_FOUND" });
  });
});
