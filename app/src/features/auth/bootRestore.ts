import type { useSessionStore } from "./session";

export const BOOT_TIMEOUT_MS = 5000;

export type BootGuardDeps = {
  store: typeof useSessionStore;
  restore: (isActive: () => boolean) => Promise<void>;
  onTimedOut: () => void;
  onError: () => void;
};

export function startBootGuard(deps: BootGuardDeps): () => void {
  let active = true;
  let restoreSettled = false;

  const timer = setTimeout(() => {
    if (!active) return;
    deps.onTimedOut();
    const state = deps.store.getState();
    if (!state.hydrated && !restoreSettled) {
      state.setGuest();
      state.setHydrated(true);
    }
  }, BOOT_TIMEOUT_MS);

  void (async () => {
    try {
      await deps.restore(() => active);
    } catch {
      clearTimeout(timer);
      if (active) {
        deps.store.getState().setGuest();
        deps.onError();
      }
    } finally {
      restoreSettled = true;
      if (active) {
        deps.store.getState().setHydrated(true);
      }
    }
  })();

  return () => {
    active = false;
    clearTimeout(timer);
  };
}
