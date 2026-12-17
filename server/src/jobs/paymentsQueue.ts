// Copied from rota: server/src/jobs/billingQueue.ts (9eb0544). Changes: one Matinee payment webhook queue; Rota maintenance queue removed; job data uses orderId; every job attempt is logged.
import { Queue, Worker, type JobsOptions, type Processor } from "bullmq";
import { Redis } from "ioredis";

import { getErrorMessage } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export const PAYMENT_WEBHOOK_QUEUE = "payment-webhooks";

export interface PaymentWebhookJobData {
  eventKey: string;
  orderId: string;
  txRef: string;
}

export interface PaymentQueueRuntime {
  queue: Queue<PaymentWebhookJobData>;
  connection: Redis;
  close: () => Promise<void>;
}

export interface PaymentWorkerRuntime {
  worker: Worker<PaymentWebhookJobData>;
  connection: Redis;
  close: () => Promise<void>;
}

export interface PaymentQueueSettings {
  redisUrl: string;
}

const defaultJobOptions: JobsOptions = {
  attempts: 8,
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

export function createLoggedPaymentProcessor(
  processor: Processor<PaymentWebhookJobData>,
): Processor<PaymentWebhookJobData> {
  return async (job) => {
    const attempt = job.attemptsMade + 1;
    const fields = {
      jobId: job.id ?? null,
      eventKey: job.data.eventKey,
      orderId: job.data.orderId,
      attempt,
    };
    logger.info("payment webhook job started", fields);
    try {
      const result = await processor(job);
      logger.info("payment webhook job completed", fields);
      return result;
    } catch (error) {
      logger.warn("payment webhook job attempt failed", {
        ...fields,
        error: getErrorMessage(error),
      });
      throw error;
    }
  };
}

export function createPaymentQueue(settings: PaymentQueueSettings): PaymentQueueRuntime {
  const connection = createBullConnection(settings.redisUrl);
  const queue = new Queue<PaymentWebhookJobData>(PAYMENT_WEBHOOK_QUEUE, {
    connection,
    defaultJobOptions,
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

export function createPaymentWorker(
  settings: PaymentQueueSettings,
  processor: Processor<PaymentWebhookJobData>,
): PaymentWorkerRuntime {
  const connection = createBullConnection(settings.redisUrl);
  const worker = new Worker<PaymentWebhookJobData>(
    PAYMENT_WEBHOOK_QUEUE,
    createLoggedPaymentProcessor(processor),
    {
      connection,
      concurrency: 2,
      lockDuration: 60_000,
      drainDelay: 30_000,
      stalledInterval: 60_000,
      maxStalledCount: 1,
    },
  );

  worker.on("failed", (_job, error) => {
    logger.warn("payment webhook job failed", {
      error: getErrorMessage(error),
    });
  });
  worker.on("error", (error) => {
    logger.error("payment worker error", { error: getErrorMessage(error) });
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
