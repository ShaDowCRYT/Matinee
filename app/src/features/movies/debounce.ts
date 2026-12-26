import { useEffect, useState } from "react";

export function createDebouncer<T>(
  delayMs: number,
  onEmit: (value: T) => void,
): { schedule: (value: T) => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    schedule(value: T) {
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        onEmit(value);
      }, delayMs);
    },
    cancel() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const debouncer = createDebouncer<T>(delayMs, setDebounced);
    debouncer.schedule(value);
    return () => debouncer.cancel();
  }, [value, delayMs]);

  return debounced;
}
