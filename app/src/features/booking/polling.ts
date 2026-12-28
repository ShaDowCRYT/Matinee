export type PollStatus = "idle" | "active" | "paused";

export type PollController = {
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  status: () => PollStatus;
  tickCount: () => number;
};

export function createPollController(input: {
  tick: () => void | Promise<void>;
  getIntervalMs: () => number;
  setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (id: ReturnType<typeof setTimeout>) => void;
}): PollController {
  let status: PollStatus = "idle";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ticks = 0;

  function clear() {
    if (timer !== null) {
      input.clearTimer(timer);
      timer = null;
    }
  }

  function schedule() {
    clear();
    if (status !== "active") return;
    timer = input.setTimer(() => {
      if (status !== "active") return;
      ticks += 1;
      void input.tick();
      schedule();
    }, input.getIntervalMs());
  }

  return {
    start() {
      if (status === "active") return;
      status = "active";
      schedule();
    },
    pause() {
      if (status !== "active") return;
      status = "paused";
      clear();
    },
    resume() {
      if (status !== "paused") return;
      status = "active";
      void input.tick();
      ticks += 1;
      schedule();
    },
    stop() {
      status = "idle";
      clear();
    },
    status() {
      return status;
    },
    tickCount() {
      return ticks;
    },
  };
}
