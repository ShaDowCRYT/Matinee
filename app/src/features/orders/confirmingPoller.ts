import type { OrderStatus } from "../../api/types";

export type ConfirmingOrder = { status: OrderStatus };

export type ConfirmingPollerOptions = {
  fetchOrder: () => Promise<ConfirmingOrder>;
  onOrder: (order: ConfirmingOrder) => void;
  onFinal: (order: ConfirmingOrder) => void;
  onTimeout: () => void;
  onError: (error: unknown) => void;
  now?: () => number;
  intervalMs?: number;
  timeoutMs?: number;
  maxConsecutiveFailures?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
};

export type ConfirmingPoller = {
  start: () => void;
  stop: () => void;
  isActive: () => boolean;
};

export const CONFIRMING_INTERVAL_MS = 2000;
export const CONFIRMING_TIMEOUT_MS = 60000;

export function isFinalOrderStatus(status: OrderStatus): boolean {
  return status !== "pending_payment";
}

export function createConfirmingPoller(options: ConfirmingPollerOptions): ConfirmingPoller {
  const intervalMs = options.intervalMs ?? CONFIRMING_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? CONFIRMING_TIMEOUT_MS;
  const maxFailures = options.maxConsecutiveFailures ?? 2;
  const now = options.now ?? (() => Date.now());
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id: ReturnType<typeof setTimeout>) => clearTimeout(id));

  let active = false;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;

  function clear(): void {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function stop(): void {
    active = false;
    clear();
  }

  function schedule(): void {
    clear();
    if (!active) return;
    timer = setTimer(() => {
      timer = null;
      void tick();
    }, intervalMs);
  }

  async function tick(): Promise<void> {
    if (!active) return;
    if (now() - startedAt >= timeoutMs) {
      stop();
      options.onTimeout();
      return;
    }
    try {
      const order = await options.fetchOrder();
      if (!active) return;
      failures = 0;
      options.onOrder(order);
      if (isFinalOrderStatus(order.status)) {
        stop();
        options.onFinal(order);
        return;
      }
    } catch (error) {
      if (!active) return;
      failures += 1;
      if (failures >= maxFailures) {
        stop();
        options.onError(error);
        return;
      }
    }
    schedule();
  }

  return {
    start(): void {
      if (active) return;
      active = true;
      startedAt = now();
      failures = 0;
      void tick();
    },
    stop,
    isActive: () => active,
  };
}
