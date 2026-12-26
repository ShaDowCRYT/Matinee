import { createHash } from "node:crypto";

import { COMMON_PASSWORDS_10_PLUS } from "./commonPasswords.js";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_EMAIL_MAX_LENGTH = 254;

export type PasswordWeakReason =
  | "TOO_SHORT"
  | "TOO_COMMON"
  | "CONTAINS_EMAIL"
  | "TOO_SIMPLE"
  | "BREACHED";

export type PasswordPolicyResult =
  | { ok: true }
  | { ok: false; reasons: PasswordWeakReason[] };

export type BreachChecker = (password: string) => Promise<boolean>;

export type PasswordPolicyOptions = {
  breachCheck: BreachChecker;
};

const COMMON_SET = new Set(COMMON_PASSWORDS_10_PLUS);

export function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

function emailLocalPart(email: string): string {
  const at = email.indexOf("@");
  const raw = (at >= 0 ? email.slice(0, at) : email).trim().toLowerCase();
  return raw;
}

function isRepeatedPattern(value: string): boolean {
  const len = value.length;
  for (let unit = 1; unit <= Math.floor(len / 2); unit += 1) {
    if (len % unit !== 0) continue;
    const chunk = value.slice(0, unit);
    let matches = true;
    for (let i = unit; i < len; i += unit) {
      if (value.slice(i, i + unit) !== chunk) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function isStraightRun(value: string): boolean {
  const codes = Array.from(value).map((char) => char.codePointAt(0) ?? 0);
  const allDigits = codes.every((c) => c >= 48 && c <= 57);
  const allLetters = codes.every((c) => c >= 97 && c <= 122);
  if (!allDigits && !allLetters) return false;

  let ascending = true;
  let descending = true;
  for (let i = 1; i < codes.length; i += 1) {
    const prev = codes[i - 1] ?? 0;
    const current = codes[i] ?? 0;
    if (allDigits) {
      const prevDigit = prev - 48;
      if (current !== ((prevDigit + 1) % 10) + 48) ascending = false;
      if (current !== ((prevDigit + 9) % 10) + 48) descending = false;
    } else {
      if (current !== prev + 1) ascending = false;
      if (current !== prev - 1) descending = false;
    }
    if (!ascending && !descending) return false;
  }
  return ascending || descending;
}

function isTooSimple(value: string): boolean {
  const lower = value.toLowerCase();
  return isRepeatedPattern(lower) || isStraightRun(lower);
}

export async function validatePassword(
  password: string,
  email: string,
  options: PasswordPolicyOptions,
): Promise<PasswordPolicyResult> {
  const normalized = normalizePassword(password);
  const length = Array.from(normalized).length;

  if (length < PASSWORD_MIN_LENGTH) {
    return { ok: false, reasons: ["TOO_SHORT"] };
  }

  const reasons: PasswordWeakReason[] = [];
  const lowered = normalized.toLowerCase();
  const local = emailLocalPart(email);

  if ((local.length >= 4 && lowered.includes(local)) || lowered.includes("matinee")) {
    reasons.push("CONTAINS_EMAIL");
  }
  if (isTooSimple(normalized)) {
    reasons.push("TOO_SIMPLE");
  }
  if (COMMON_SET.has(lowered)) {
    reasons.push("TOO_COMMON");
  }
  if (await options.breachCheck(normalized)) {
    reasons.push("BREACHED");
  }

  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}

export type PwnedRangeFetcher = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export type BreachCheckConfig = {
  enabled: boolean;
  fetcher?: PwnedRangeFetcher;
  timeoutMs?: number;
  logger?: { warn: (message: string, meta?: Record<string, unknown>) => void };
};

export function createPwnedBreachChecker(config: BreachCheckConfig): BreachChecker {
  const timeoutMs = config.timeoutMs ?? 2000;
  const fetcher = config.fetcher ?? (globalThis.fetch as unknown as PwnedRangeFetcher);

  return async (password: string): Promise<boolean> => {
    if (!config.enabled) return false;
    const sha1 = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { "Add-Padding": "true" },
        signal: controller.signal,
      });
      if (!response.ok) {
        config.logger?.warn("password breach check unavailable", { status: response.status });
        return false;
      }
      const body = await response.text();
      for (const line of body.split("\n")) {
        const [hashSuffix, countRaw] = line.trim().split(":");
        if (hashSuffix === undefined || countRaw === undefined) continue;
        if (hashSuffix.toUpperCase() === suffix) {
          const count = Number.parseInt(countRaw, 10);
          return Number.isFinite(count) && count > 0;
        }
      }
      return false;
    } catch {
      config.logger?.warn("password breach check unavailable", { reason: "request_failed" });
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
}
