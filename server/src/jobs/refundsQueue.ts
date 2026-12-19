import { Queue, Worker, type JobsOptions, type Processor } from "bullmq";
import { Redis } from "ioredis";

import { getErrorMessage } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export const REFUND_QUEUE = "refunds";

export interface RefundJobData {
  kind: "refund-order";
  orderId: string;
  providerTxId: string;
  amountCents: number;
  currency: string;
  reason: "late_webhook_seat_taken" | "showtime_cancelled";
}

export interface RefundQueueRuntime {
  queue: Queue<RefundJobData>;
  connection: Redis;
  close: () => Promise<void>;
}

export interface RefundWorkerRuntime {
  worker: Worker<RefundJobData>;
  connection: Redis;
  close: () => Promise<void>;
}

export interface RefundQueueSettings {
  redisUrl: string;
  prefix?: string;
}

export const REFUND_MAX_ATTEMPTS = 8;

const defaultJobOptions: JobsOptions = {
  attempts: REFUND_MAX_ATTEMPTS,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: 100,
  removeOnFail: false,
};

function createBullConnection(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
}

export function createLoggedRefundProcessor(
  processor: Processor<RefundJobData>,
): Processor<RefundJobData> {
  return async (job) => {
    const attempt = job.attemptsMade + 1;
    const fields = {
      jobId: job.id ?? null,
      kind: job.data.kind,
      orderId: job.data.orderId,
      attempt,
    };
    logger.info("refund job started", fields);
    try {
      const result = await processor(job);
      logger.info("refund job completed", fields);
      return result;
    } catch (error) {
      logger.warn("refund job attempt failed", {
        ...fields,
        error: getErrorMessage(error),
      });
      throw error;
    }
  };
}

export function createRefundQueue(settings: RefundQueueSettings): RefundQueueRuntime {
  const connection = createBullConnection(settings.redisUrl);
  const queue = new Queue<RefundJobData>(REFUND_QUEUE, {
    connection,
    defaultJobOptions,
    ...(settings.prefix === undefined ? {} : { prefix: settings.prefix }),
  });
  return {
    queue,
    connection,
    close: async () => {
      await queue.close();
      connection.disconnect();
    },
  };
}

export function createRefundWorker(
  settings: RefundQueueSettings,
  processor: Processor<RefundJobData>,
): RefundWorkerRuntime {
  const connection = createBullConnection(settings.redisUrl);
  const worker = new Worker<RefundJobData>(
    REFUND_QUEUE,
    createLoggedRefundProcessor(processor),
    {
      connection,
      concurrency: 2,
      lockDuration: 60_000,
      drainDelay: 30_000,
      stalledInterval: 60_000,
      maxStalledCount: 1,
      ...(settings.prefix === undefined ? {} : { prefix: settings.prefix }),
    },
  );

  worker.on("failed", (_job, error) => {
    logger.warn("refund job failed", { error: getErrorMessage(error) });
  });
  worker.on("error", (error) => {
    logger.error("refund worker error", { error: getErrorMessage(error) });
  });

  return {
    worker,
    connection,
    close: async () => {
      await worker.close();
      connection.disconnect();
    },
  };
}
