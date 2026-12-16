import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { createLoggedPaymentProcessor, type PaymentWebhookJobData } from "./paymentsQueue.js";
import {
  createFakePaymentQueue,
  createPaymentQueueAdapter,
  type PaymentQueue,
} from "./paymentsQueueAdapter.js";

function jobData(): PaymentWebhookJobData {
  return {
    eventKey: `charge.completed:${randomUUID()}:successful`,
    orderId: randomUUID(),
    txRef: randomUUID(),
  };
}

describe("payment queue adapter", () => {
  it("uses the event key as the BullMQ job id", async () => {
    const data = jobData();
    const add = vi.fn(async () => undefined);
    const close = vi.fn(async () => undefined);
    const adapter = createPaymentQueueAdapter({
      queue: { add } as never,
      connection: {} as never,
      close,
    });

    await adapter.enqueueWebhook(data);

    expect(add).toHaveBeenCalledWith("payment-webhook", data, { jobId: data.eventKey });
    await adapter.close();
    expect(close).toHaveBeenCalledOnce();
  });

  it("records jobs in the fake queue", async () => {
    const queue: PaymentQueue & { jobs: PaymentWebhookJobData[] } = createFakePaymentQueue();
    const data = jobData();
    await queue.enqueueWebhook(data);
    expect(queue.jobs).toEqual([data]);
  });
});

describe("logged payment processor", () => {
  it("runs and returns the processor result", async () => {
    const data = jobData();
    const processor = vi.fn(async () => "done");
    const result = await createLoggedPaymentProcessor(processor)({
      id: "1",
      attemptsMade: 0,
      data,
    } as never);
    expect(result).toBe("done");
    expect(processor).toHaveBeenCalledOnce();
  });

  it("rethrows processor failures for BullMQ retries", async () => {
    const failure = new Error("verify failed");
    const processor = vi.fn(async () => {
      throw failure;
    });
    await expect(
      createLoggedPaymentProcessor(processor)({
        id: "1",
        attemptsMade: 1,
        data: jobData(),
      } as never),
    ).rejects.toBe(failure);
  });
});
