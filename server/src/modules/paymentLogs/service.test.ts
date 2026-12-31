import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "../../lib/logger.js";
import {
  createTestPaymentLogs,
  MemoryPaymentLogRepository,
} from "../../test/paymentLogs.js";

const NOW = new Date("2026-12-31T09:00:00.000Z");
const ORDER_ID = "11111111-1111-4111-8111-111111111111";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("payment log service", () => {
  it("keeps only allow-listed metadata keys and truncates long strings to 200 characters", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const { repository, service } = createTestPaymentLogs({ now: () => NOW });
    const longValue = "x".repeat(350);

    await service.write({
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "VERIFICATION_FAILED",
      actorType: "system",
      metadata: {
        attempt: 2,
        httpStatus: 502,
        providerStatus: "failed",
        providerMessageCode: longValue,
        expectedAmountCents: 1350,
        password: "do-not-store",
        email: "buyer@example.com",
        token: "secret-token",
        nested: { card: "4111111111111111" },
        list: ["a"],
      },
    });

    expect(repository.rows).toHaveLength(1);
    const row = repository.rows[0];
    expect(row?.createdAt).toEqual(NOW);
    expect(row?.metadata).toEqual({
      attempt: 2,
      httpStatus: 502,
      providerStatus: "failed",
      providerMessageCode: "x".repeat(200),
      expectedAmountCents: 1350,
    });
    const stored = JSON.stringify(row);
    expect(stored).not.toContain("do-not-store");
    expect(stored).not.toContain("buyer@example.com");
    expect(stored).not.toContain("secret-token");
    expect(stored).not.toContain("4111111111111111");
    expect(warnSpy).toHaveBeenCalledWith("payment log metadata keys dropped", {
      event: "VERIFICATION_FAILED",
      droppedCount: 5,
    });

    const timeline = await service.getTimeline(ORDER_ID);
    expect(timeline).toHaveLength(1);
    expect(timeline[0]?.metadata).toEqual(row?.metadata);
    expect(timeline[0]?.createdAt).toBe(NOW.toISOString());
  });

  it("sanitizes metadata read back from the database in the timeline", async () => {
    const repository = new MemoryPaymentLogRepository();
    repository.rows.push({
      id: "row-1",
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      provider: "flutterwave",
      providerTxId: null,
      event: "WEBHOOK_RECEIVED",
      fromStatus: null,
      toStatus: null,
      amountCents: null,
      currency: null,
      reasonCode: null,
      actorType: "provider",
      actorId: null,
      requestId: null,
      dedupeKey: null,
      metadata: {
        httpStatus: 200,
        email: "leak@example.com",
      },
      createdAt: NOW,
    });
    const { service } = createTestPaymentLogs({ repository });

    const timeline = await service.getTimeline(ORDER_ID);

    expect(timeline[0]?.metadata).toEqual({ httpStatus: 200 });
    expect(JSON.stringify(timeline)).not.toContain("leak@example.com");
  });

  it("blocks a repeated dedupe key", async () => {
    const { repository, service } = createTestPaymentLogs();
    const input = {
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "REFUND_ACCEPTED" as const,
      actorType: "system" as const,
      dedupeKey: `refund-accepted:${ORDER_ID}`,
    };

    const first = await service.write(input);
    const second = await service.write(input);

    expect(first).toBe("inserted");
    expect(second).toBe("duplicate");
    expect(repository.rows).toHaveLength(1);
  });

  it("treats the real Postgres dedupe unique violation shape as a duplicate", async () => {
    const repository = new MemoryPaymentLogRepository();
    repository.throwRealShapeDedupe = true;
    const { service } = createTestPaymentLogs({ repository });
    const input = {
      orderId: ORDER_ID,
      txRef: ORDER_ID,
      event: "REFUND_ACCEPTED" as const,
      actorType: "system" as const,
      dedupeKey: `refund-accepted:${ORDER_ID}`,
    };

    await service.write(input);
    const second = await service.write(input);

    expect(second).toBe("duplicate");
    expect(repository.rows).toHaveLength(1);
  });

  it("writeBestEffort logs a failed write and never throws", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const repository = new MemoryPaymentLogRepository();
    repository.failError = new Error("database unavailable");
    const { service } = createTestPaymentLogs({ repository });

    await expect(
      service.writeBestEffort({
        orderId: ORDER_ID,
        event: "ORDER_EXPIRED",
        actorType: "system",
      }),
    ).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledWith("payment log write failed", {
      event: "ORDER_EXPIRED",
      orderId: ORDER_ID,
      error: "database unavailable",
    });
  });

  it("migration defines an append-only trigger that blocks UPDATE and DELETE", () => {
    const sql = readFileSync(
      new URL("../../../drizzle/0004_payment_logs.sql", import.meta.url),
      "utf8",
    );

    expect(sql).toContain("Copied from server/drizzle/0003_phase_5a_orders.sql");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION prevent_payment_logs_mutation()");
    expect(sql).toContain("RAISE EXCEPTION 'payment_logs is append-only'");
    expect(sql).toContain("CREATE TRIGGER payment_logs_append_only");
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON "payment_logs"');
    expect(sql).toContain("CREATE UNIQUE INDEX \"payment_logs_dedupe_key_unique\"");
    expect(sql).toContain('WHERE "payment_logs"."dedupe_key" is not null');
    expect(sql).toContain('CREATE INDEX "payment_logs_order_id_created_at_idx"');
    expect(sql).toContain('CREATE INDEX "payment_logs_provider_tx_id_idx"');
    expect(sql).toContain('CREATE INDEX "payment_logs_created_at_idx"');
  });
});
