import type { RefundJobData, RefundQueueRuntime } from "./refundsQueue.js";

export type { RefundJobData } from "./refundsQueue.js";

export interface RefundQueue {
  enqueueRefund(data: RefundJobData): Promise<void>;
  close(): Promise<void>;
}

export function refundJobId(orderId: string): string {
  return `refund-${orderId}`;
}

export function createRefundQueueAdapter(runtime: RefundQueueRuntime): RefundQueue {
  return {
    async enqueueRefund(data) {
      await runtime.queue.add("refund-order", data, { jobId: refundJobId(data.orderId) });
    },
    async close() {
      await runtime.close();
    },
  };
}

export function createFakeRefundQueue(): RefundQueue & { jobs: RefundJobData[]; jobIds: string[] } {
  const jobs: RefundJobData[] = [];
  const jobIds: string[] = [];
  return {
    jobs,
    jobIds,
    async enqueueRefund(data) {
      const jobId = refundJobId(data.orderId);
      jobIds.push(jobId);
      const index = jobs.findIndex((job) => job.orderId === data.orderId);
      if (index === -1) {
        jobs.push(data);
        return;
      }
      jobs[index] = data;
    },
    async close() {},
  };
}
