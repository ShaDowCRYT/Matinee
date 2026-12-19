import { Queue, Worker, type JobsOptions, type Processor } from "bullmq";
import { Redis } from "ioredis";

import { getErrorMessage } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export const ORDER_EXPIRY_QUEUE = "order-expiry";

export type OrderExpiryJobData =
  | { kind: "expire-order"; orderId: string }
  | { kind: "expiry-sweep" };

export interface OrdersQueueRuntime {
  queue: Queue<OrderExpiryJobData>;
  connection: Redis;
  close: () => Promise<void>;
}

export interface OrdersWorkerRuntime {
  worker: Worker<OrderExpiryJobData>;
  connection: Redis;
  close: () => Promise<void>;
}

export interface OrdersQueueSettings {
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

export function createLoggedOrdersProcessor(
  processor: Processor<OrderExpiryJobData>,
): Processor<OrderExpiryJobData> {
  return async (job) => {
    const attempt = job.attemptsMade + 1;
    const fields = {
      jobId: job.id ?? null,
      kind: job.data.kind,
      orderId: job.data.kind === "expire-order" ? job.data.orderId : null,
      attempt,
    };
    logger.info("order expiry job started", fields);
    try {
      const result = await processor(job);
      logger.info("order expiry job completed", fields);
      return result;
    } catch (error) {
      logger.warn("order expiry job attempt failed", {
        ...fields,
        error: getErrorMessage(error),
      });
      throw error;
    }
  };
}

export function createOrdersQueue(settings: OrdersQueueSettings): OrdersQueueRuntime {
  const connection = createBullConnection(settings.redisUrl);
  const queue = new Queue<OrderExpiryJobData>(ORDER_EXPIRY_QUEUE, {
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

export function createOrdersWorker(
  settings: OrdersQueueSettings,
  processor: Processor<OrderExpiryJobData>,
): OrdersWorkerRuntime {
  const connection = createBullConnection(settings.redisUrl);
  const worker = new Worker<OrderExpiryJobData>(
    ORDER_EXPIRY_QUEUE,
    createLoggedOrdersProcessor(processor),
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
    logger.warn("order expiry job failed", { error: getErrorMessage(error) });
  });
  worker.on("error", (error) => {
    logger.error("order expiry worker error", { error: getErrorMessage(error) });
  });

  return { worker, connection, close: async () => { await worker.close(); connection.disconnect(); } };
}
