import type { OrdersQueueRuntime } from "./ordersQueue.js";

export interface OrdersQueue {
  enqueueExpireOrder(
    data: { orderId: string },
    options?: { delayMs?: number },
  ): Promise<void>;
  scheduleExpirySweep(): Promise<void>;
  close(): Promise<void>;
}

export function expireOrderJobId(orderId: string): string {
  return `expire-order:${orderId}`;
}

export function createOrdersQueueAdapter(runtime: OrdersQueueRuntime): OrdersQueue {
  return {
    async enqueueExpireOrder(data, options) {
      const delay = Math.max(0, options?.delayMs ?? 0);
      await runtime.queue.add(
        "expire-order",
        { kind: "expire-order", orderId: data.orderId },
        { jobId: expireOrderJobId(data.orderId), delay },
      );
    },
    async scheduleExpirySweep() {
      await runtime.queue.upsertJobScheduler(
        "expiry-sweep",
        { every: 60_000 },
        {
          name: "expiry-sweep",
          data: { kind: "expiry-sweep" },
        },
      );
    },
    async close() {
      await runtime.close();
    },
  };
}

export function createFakeOrdersQueue(): OrdersQueue & {
  expireJobs: Array<{ orderId: string; delayMs: number }>;
  sweeps: number;
} {
  const expireJobs: Array<{ orderId: string; delayMs: number }> = [];
  let sweeps = 0;
  return {
    expireJobs,
    get sweeps() {
      return sweeps;
    },
    async enqueueExpireOrder(data, options) {
      expireJobs.push({ orderId: data.orderId, delayMs: options?.delayMs ?? 0 });
    },
    async scheduleExpirySweep() {
      sweeps += 1;
    },
    async close() {},
  };
}
