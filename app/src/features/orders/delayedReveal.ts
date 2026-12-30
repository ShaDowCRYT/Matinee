export const INCOMPLETE_PAYMENT_DELAY_MS = 15000;

export type DelayedReveal = {
  start: () => void;
  stop: () => void;
  isRevealed: () => boolean;
};

export function createDelayedReveal(options: {
  delayMs?: number;
  onReveal: () => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}): DelayedReveal {
  const delayMs = options.delayMs ?? INCOMPLETE_PAYMENT_DELAY_MS;
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  let revealed = false;
  let active = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function stop(): void {
    active = false;
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  return {
    start(): void {
      if (active || revealed) return;
      active = true;
      timer = setTimer(() => {
        active = false;
        timer = null;
        revealed = true;
        options.onReveal();
      }, delayMs);
    },
    stop,
    isRevealed: () => revealed,
  };
}
