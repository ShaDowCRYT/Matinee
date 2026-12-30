export function createIdempotencyKey(random: () => number = Math.random): string {
  const hex = (length: number): string => {
    let out = "";
    for (let i = 0; i < length; i += 1) {
      out += Math.floor(random() * 16).toString(16);
    }
    return out;
  };
  const variant = (8 + Math.floor(random() * 4)).toString(16);
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}

export type IdempotencyStore = {
  keyFor: (signature: string) => string;
  reset: () => void;
};

export function createIdempotencyStore(
  makeKey: () => string = createIdempotencyKey,
): IdempotencyStore {
  let current: { signature: string; key: string } | null = null;
  return {
    keyFor(signature: string): string {
      if (current !== null && current.signature === signature) {
        return current.key;
      }
      current = { signature, key: makeKey() };
      return current.key;
    },
    reset(): void {
      current = null;
    },
  };
}
