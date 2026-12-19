// Copied from rota: server/src/modules/billing/webhook.test.ts (9eb0544). Changes: Matinee order UUID tx_refs, service/repository, 503 codes, Zod validation, no Rota teams or shards.
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";

import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HttpError, isUniqueViolation } from "../../lib/errors.js";
import type { RateLimiter } from "../../middleware/rateLimit.js";
import type { PaymentWebhookJobData } from "../../jobs/paymentsQueue.js";
import type { PaymentQueue } from "../../jobs/paymentsQueueAdapter.js";
import { createFlutterwaveProvider } from "../../providers/payments/flutterwave.js";
import { startServer } from "../../test/helpers.js";
import { createPaymentsService } from "./service.js";
import type {
  PaymentApplyOutcome,
  PaymentOrder,
  PaymentRepository,
  RefundOutcome,
  WebhookEventRow,
} from "./types.js";
import { createPaymentsWebhookRouter } from "./webhook.js";

const webhookHash = "test-hash";

function fakeProviderTxId(): string {
  return BigInt(`0x${randomUUID().replace(/-/g, "")}`).toString();
}

function uniqueViolation(): Error {
  return Object.assign(new Error("duplicate event"), { cause: { code: "23505" } });
}

class FakePaymentRepository implements PaymentRepository {
  readonly events = new Map<string, WebhookEventRow>();
  readonly inserted: unknown[] = [];
  insertError?: Error;
  findError?: Error;

  constructor(existing: WebhookEventRow[] = []) {
    for (const event of existing) {
      this.events.set(event.eventId, event);
    }
  }

  async insertEvent(input: { eventId: string; payload: unknown }) {
    if (this.insertError !== undefined) {
      if (isUniqueViolation(this.insertError)) return "duplicate" as const;
      throw this.insertError;
    }
    if (this.events.has(input.eventId)) return "duplicate" as const;
    this.events.set(input.eventId, {
      eventId: input.eventId,
      provider: "flutterwave",
      payload: input.payload,
      receivedAt: new Date("2026-01-01T00:00:00.000Z"),
      processedAt: null,
    });
    this.inserted.push(input.payload);
    return "inserted" as const;
  }

  async findEvent(eventId: string) {
    if (this.findError !== undefined) throw this.findError;
    return this.events.get(eventId);
  }

  async markEventProcessed(eventId: string) {
    const event = this.events.get(eventId);
    if (event !== undefined) event.processedAt = new Date("2026-01-01T00:00:01.000Z");
  }

  async findOrderById(): Promise<PaymentOrder | undefined> {
    return undefined;
  }

  async listOrderSeatIds(): Promise<string[]> {
    return [];
  }

  async applyPaidOrder(): Promise<PaymentApplyOutcome> {
    return { status: "applied", seatIds: [] };
  }

  async markOrderFailed(): Promise<PaymentOrder | undefined> {
    return undefined;
  }

  async listBookedSeatIds(): Promise<string[]> {
    return [];
  }

  async markOrderRefundPending(): Promise<PaymentApplyOutcome> {
    return { status: "late_refunded", seatIds: [] };
  }

  async markOrderRefunded(): Promise<RefundOutcome> {
    return { status: "missing" };
  }
}

interface HarnessOptions {
  existing?: WebhookEventRow[];
  insertError?: Error;
  findError?: Error;
  enqueueError?: Error;
  limiter?: RateLimiter;
}

function harness(options: HarnessOptions = {}) {
  const repository = new FakePaymentRepository(options.existing);
  repository.insertError = options.insertError;
  repository.findError = options.findError;
  const jobs: PaymentWebhookJobData[] = [];
  const queuedEventKeys = new Set<string>();
  const queue: PaymentQueue = {
    async enqueueWebhook(data) {
      if (options.enqueueError !== undefined) throw options.enqueueError;
      if (queuedEventKeys.has(data.eventKey)) return;
      queuedEventKeys.add(data.eventKey);
      jobs.push(data);
    },
    async close() {},
  };
  const service = createPaymentsService({
    provider: createFlutterwaveProvider({
      secretKey: "unused",
      secretHash: webhookHash,
    }),
    queue,
    repository,
  });
  const app = express();
  app.use(
    "/webhooks/flutterwave",
    createPaymentsWebhookRouter({
      service,
      limiter: options.limiter ?? { async consume() {} },
    }),
  );

  return { app, jobs, inserted: repository.inserted, events: repository.events };
}

function webhookBody(overrides: Record<string, unknown> = {}) {
  const orderId = randomUUID();
  const providerTxId = fakeProviderTxId();
  return {
    orderId,
    providerTxId,
    eventKey: `charge.completed:${providerTxId}:successful`,
    body: JSON.stringify({
      event: "charge.completed",
      data: {
        id: providerTxId,
        tx_ref: orderId,
        status: "successful",
        amount: "20.00",
        currency: "USD",
        ...overrides,
      },
    }),
  };
}

function legacyWebhookBody(overrides: Record<string, unknown> = {}) {
  const orderId = randomUUID();
  const providerTxId = fakeProviderTxId();
  return {
    orderId,
    providerTxId,
    eventKey: `CARD_TRANSACTION:${providerTxId}:successful`,
    body: JSON.stringify({
      IP: "203.0.113.10",
      amount: "20.00",
      customer: { email: "buyer@proof.invalid" },
      currency: "USD",
      entity: { id: providerTxId },
      "event.type": "CARD_TRANSACTION",
      id: providerTxId,
      orderRef: orderId,
      status: "successful",
      txRef: orderId,
      ...overrides,
    }),
  };
}

function processedEvent(message: ReturnType<typeof webhookBody>): WebhookEventRow {
  return {
    eventId: message.eventKey,
    provider: "flutterwave",
    payload: {},
    receivedAt: new Date("2026-01-01T00:00:00.000Z"),
    processedAt: new Date("2026-01-01T00:00:01.000Z"),
  };
}

async function postWebhook(baseUrl: string, body: string, hash = webhookHash) {
  return fetch(`${baseUrl}/webhooks/flutterwave`, {
    method: "POST",
    headers: { "content-type": "application/json", "verif-hash": hash },
    body,
  });
}

describe("payment webhook route", () => {
  let server: Server | undefined;

  async function start(options: HarnessOptions = {}) {
    const created = harness(options);
    const started = await startServer(created.app);
    server = started.server;
    return { ...created, ...started };
  }

  afterEach(async () => {
    vi.restoreAllMocks();
    const running = server;
    server = undefined;
    if (running === undefined) return;
    await new Promise<void>((resolve, reject) => {
      running.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("rejects a bad hash before storing or queueing", async () => {
    const started = await start();
    const response = await postWebhook(started.baseUrl, webhookBody().body, "wrong-hash");
    expect(response.status).toBe(401);
    expect(started.inserted).toHaveLength(0);
    expect(started.jobs).toHaveLength(0);
  });

  it("rejects invalid JSON after auth", async () => {
    const started = await start();
    const response = await postWebhook(started.baseUrl, "{not-json");
    expect(response.status).toBe(400);
    expect(started.inserted).toHaveLength(0);
    expect(started.jobs).toHaveLength(0);
  });

  it("ignores an unrelated event", async () => {
    const started = await start();
    const payload = JSON.parse(webhookBody().body) as { event: string };
    payload.event = "transfer.completed";
    const response = await postWebhook(started.baseUrl, JSON.stringify(payload));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ignored" });
    expect(started.inserted).toHaveLength(0);
    expect(started.jobs).toHaveLength(0);
  });

  it("logs only field names for an ignored event", async () => {
    const started = await start();
    const marker = "do-not-log-this-value";
    const writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const response = await postWebhook(
      started.baseUrl,
      JSON.stringify({
        event: "transfer.completed",
        data: { note: marker, id: "provider-id-value", tx_ref: "txref-value" },
      }),
    );
    expect(response.status).toBe(200);
    const logged = writeSpy.mock.calls.map((call) => String(call[0])).join("");
    expect(logged).toContain("payment webhook ignored");
    expect(logged).toContain("note");
    expect(logged).not.toContain(marker);
    expect(logged).not.toContain("provider-id-value");
    expect(logged).not.toContain("txref-value");
    expect(logged).not.toContain(webhookHash);
  });

  it("stores and queues a modern charge event", async () => {
    const started = await start();
    const message = webhookBody();
    const response = await postWebhook(started.baseUrl, message.body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "queued" });
    expect(started.inserted).toHaveLength(1);
    expect(started.jobs).toEqual([
      { eventKey: message.eventKey, orderId: message.orderId, txRef: message.orderId },
    ]);
  });

  it("stores and queues the real legacy flat shape", async () => {
    const started = await start();
    const message = legacyWebhookBody();
    const response = await postWebhook(started.baseUrl, message.body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "queued" });
    expect(started.jobs).toEqual([
      { eventKey: message.eventKey, orderId: message.orderId, txRef: message.orderId },
    ]);
  });

  it("creates one job when the same event is delivered three times", async () => {
    const started = await start();
    const message = webhookBody();
    const responses = await Promise.all([
      postWebhook(started.baseUrl, message.body),
      postWebhook(started.baseUrl, message.body),
      postWebhook(started.baseUrl, message.body),
    ]);
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(started.inserted).toHaveLength(1);
    expect(started.jobs).toHaveLength(1);
  });

  it("re-enqueues an unprocessed duplicate", async () => {
    const message = webhookBody();
    const existing: WebhookEventRow = {
      ...processedEvent(message),
      processedAt: null,
    };
    const started = await start({ existing: [existing], insertError: uniqueViolation() });
    const response = await postWebhook(started.baseUrl, message.body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "duplicate" });
    expect(started.jobs).toHaveLength(1);
  });

  it("does not re-enqueue a processed duplicate", async () => {
    const message = webhookBody();
    const started = await start({
      existing: [processedEvent(message)],
      insertError: uniqueViolation(),
    });
    const response = await postWebhook(started.baseUrl, message.body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "duplicate" });
    expect(started.jobs).toHaveLength(0);
  });

  it("returns 503 when the event cannot be stored", async () => {
    const started = await start({ insertError: new Error("store unavailable") });
    const response = await postWebhook(started.baseUrl, webhookBody().body);
    expect(response.status).toBe(503);
    expect(started.jobs).toHaveLength(0);
  });

  it("returns 503 when the queue cannot accept the job", async () => {
    const started = await start({ enqueueError: new Error("queue unavailable") });
    const response = await postWebhook(started.baseUrl, webhookBody().body);
    expect(response.status).toBe(503);
    expect(started.inserted).toHaveLength(1);
  });

  it("fails closed when the Redis rate limiter is unavailable", async () => {
    const limiter: RateLimiter = {
      async consume() {
        throw new HttpError(503, "Service unavailable", "RATE_LIMIT_UNAVAILABLE");
      },
    };
    const started = await start({ limiter });
    const response = await postWebhook(started.baseUrl, webhookBody().body);
    expect(response.status).toBe(503);
    expect(started.jobs).toHaveLength(0);
  });

  it("returns 429 when the webhook rate limit is exceeded", async () => {
    const limiter: RateLimiter = {
      async consume() {
        throw new HttpError(429, "Too many requests", "RATE_LIMITED", {
          "Retry-After": "900",
        });
      },
    };
    const started = await start({ limiter });
    const response = await postWebhook(started.baseUrl, webhookBody().body);
    expect(response.status).toBe(429);
    expect(started.jobs).toHaveLength(0);
  });
});
