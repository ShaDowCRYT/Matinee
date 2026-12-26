import { createHash } from "node:crypto";

export function proofPassword(seed: string): string {
  const suffix = createHash("sha256").update(seed).digest("hex").slice(0, 12);
  return `amber-cobalt-harbour-${seed}-${suffix}`;
}
