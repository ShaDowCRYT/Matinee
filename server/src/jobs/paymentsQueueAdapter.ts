// Copied from rota: server/src/jobs/billingQueueAdapter.ts (9eb0544). Changes: Matinee payment webhook queue only; Rota makeTxRef and maintenance queue removed.
import type { PaymentQueueRuntime, PaymentWebhookJobData } from "./paymentsQueue.js";

export interface PaymentQueue {
  enqueueWebhook(data: PaymentWebhookJobData): Promise<void>;
  close(): Promise<void>;
}

export function createPaymentQueueAdapter(runtime: PaymentQueueRuntime): PaymentQueue {
  return {
    async enqueueWebhook(data) {
      await runtime.queue.add("payment-webhook", data, { jobId: data.eventKey });
    },
    async close() {
      await runtime.close();
    },
  };
}

export function createFakePaymentQueue(): PaymentQueue & { jobs: PaymentWebhookJobData[] } {
  const jobs: PaymentWebhookJobData[] = [];
  return {
    jobs,
    async enqueueWebhook(data) {
      jobs.push(data);
    },
    async close() {},
  };
}
