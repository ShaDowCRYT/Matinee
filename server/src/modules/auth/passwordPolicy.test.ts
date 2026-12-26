import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  createPwnedBreachChecker,
  normalizePassword,
  validatePassword,
  type BreachChecker,
  type PwnedRangeFetcher,
} from "./passwordPolicy.js";
import { signupSchema } from "./schema.js";

const EMAIL = "quietviewer@example.com";
const STRONG = "violet lantern harbour quietly";
const noBreach: BreachChecker = async () => false;
const breached: BreachChecker = async () => true;

function sha1Suffix(password: string): { prefix: string; suffix: string } {
  const hex = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  return { prefix: hex.slice(0, 5), suffix: hex.slice(5) };
}

function fakeFetcher(reply: (prefix: string) => string | Promise<string>): {
  fetcher: PwnedRangeFetcher;
  seenUrls: string[];
  seenHeaders: Record<string, string>[];
} {
  const seenUrls: string[] = [];
  const seenHeaders: Record<string, string>[] = [];
  const fetcher: PwnedRangeFetcher = async (url, init) => {
    seenUrls.push(url);
    seenHeaders.push(init.headers);
    const prefix = url.slice(url.lastIndexOf("/") + 1);
    const body = await reply(prefix);
    return { ok: true, status: 200, text: async () => body };
  };
  return { fetcher, seenUrls, seenHeaders };
}

describe("validatePassword", () => {
  it("accepts a strong password with spaces", async () => {
    expect(await validatePassword(STRONG, EMAIL, { breachCheck: noBreach })).toEqual({ ok: true });
  });

  it("returns TOO_SHORT alone for 9 characters", async () => {
    expect(await validatePassword("amber sky", EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_SHORT"],
    });
  });

  it("accepts exactly 10 characters and rejects 129 at the schema boundary", async () => {
    expect(await validatePassword("amber silk", EMAIL, { breachCheck: noBreach })).toEqual({ ok: true });
    expect(signupSchema.safeParse({ email: EMAIL, password: "a".repeat(128) }).success).toBe(true);
    expect(signupSchema.safeParse({ email: EMAIL, password: "a".repeat(129) }).success).toBe(false);
  });

  it("accepts exactly 128 characters", async () => {
    const long = `${STRONG} ${"z".repeat(128 - STRONG.length - 1)}`;
    expect(long.length).toBe(128);
    expect(await validatePassword(long, EMAIL, { breachCheck: noBreach })).toEqual({ ok: true });
  });

  it("returns TOO_COMMON alone", async () => {
    expect(await validatePassword("password123", EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_COMMON"],
    });
  });

  it("returns CONTAINS_EMAIL for the local part when it is 4 or more characters", async () => {
    expect(
      await validatePassword("quietviewer violet lantern", EMAIL, { breachCheck: noBreach }),
    ).toEqual({ ok: false, reasons: ["CONTAINS_EMAIL"] });
  });

  it("ignores a local part shorter than 4 characters", async () => {
    expect(
      await validatePassword("abc violet lantern", "abc@example.com", { breachCheck: noBreach }),
    ).toEqual({ ok: true });
  });

  it("returns CONTAINS_EMAIL for the word matinee", async () => {
    expect(
      await validatePassword("quiet matinee lantern", EMAIL, { breachCheck: noBreach }),
    ).toEqual({ ok: false, reasons: ["CONTAINS_EMAIL"] });
  });

  it("returns TOO_SIMPLE for a single repeated character", async () => {
    expect(await validatePassword("m".repeat(12), EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_SIMPLE"],
    });
  });

  it("returns TOO_SIMPLE for a repeated short pattern", async () => {
    expect(await validatePassword("abababababab", EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_SIMPLE"],
    });
  });

  it("returns TOO_SIMPLE for straight ascending and descending runs", async () => {
    expect(await validatePassword("1234567890", EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_SIMPLE", "TOO_COMMON"],
    });
    expect(await validatePassword("abcdefghijkl", EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_SIMPLE"],
    });
  });

  it("returns BREACHED alone", async () => {
    expect(await validatePassword(STRONG, EMAIL, { breachCheck: breached })).toEqual({
      ok: false,
      reasons: ["BREACHED"],
    });
  });

  it("returns every non-length reason combined", async () => {
    const result = await validatePassword("password123", "pass@example.com", {
      breachCheck: breached,
    });
    expect(result).toEqual({
      ok: false,
      reasons: ["CONTAINS_EMAIL", "TOO_COMMON", "BREACHED"],
    });
  });

  it("returns only TOO_SHORT for a short breached password", async () => {
    expect(await validatePassword("short", EMAIL, { breachCheck: breached })).toEqual({
      ok: false,
      reasons: ["TOO_SHORT"],
    });
  });

  it("counts a composed and a decomposed accent the same after NFKC", async () => {
    const composed = "café violet";
    const decomposed = "cafe\u0301 violet";
    expect(normalizePassword(composed)).toBe(normalizePassword(decomposed));
    expect(await validatePassword(composed, EMAIL, { breachCheck: noBreach })).toEqual({ ok: true });
    expect(await validatePassword(decomposed, EMAIL, { breachCheck: noBreach })).toEqual({ ok: true });
    expect(await validatePassword(`${"a".repeat(8)}e\u0301`, EMAIL, { breachCheck: noBreach })).toEqual({
      ok: false,
      reasons: ["TOO_SHORT"],
    });
  });
});

describe("createPwnedBreachChecker", () => {
  it("sends only the SHA-1 prefix with Add-Padding and finds a positive suffix count", async () => {
    const { prefix, suffix } = sha1Suffix(STRONG);
    expect(prefix).toHaveLength(5);
    const { fetcher, seenUrls, seenHeaders } = fakeFetcher(
      () => `00000000000000000000000000000000000:0\r\n${suffix}:3\r\nFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0`,
    );
    const checker = createPwnedBreachChecker({ enabled: true, fetcher });
    expect(await checker(STRONG)).toBe(true);
    expect(seenUrls).toEqual([`https://api.pwnedpasswords.com/range/${prefix}`]);
    expect(seenHeaders).toEqual([{ "Add-Padding": "true" }]);
  });

  it("returns false when the suffix is absent or only padded with count 0", async () => {
    const { suffix } = sha1Suffix(STRONG);
    const padding = `${suffix}:0\n00000000000000000000000000000000000:0`;
    const { fetcher } = fakeFetcher(() => padding);
    expect(await createPwnedBreachChecker({ enabled: true, fetcher })(STRONG)).toBe(false);
  });

  it("fails open on timeout and logs one warning with no password or hash data", async () => {
    const warn = vi.fn();
    const fetcher: PwnedRangeFetcher = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const checker = createPwnedBreachChecker({
      enabled: true,
      fetcher,
      timeoutMs: 10,
      logger: { warn },
    });
    expect(await checker(STRONG)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(STRONG);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(sha1Suffix(STRONG).prefix);
  });

  it("fails open on HTTP 500 and logs one warning without hash data", async () => {
    const warn = vi.fn();
    const fetcher = (async () => ({ ok: false, status: 500, text: async () => "" })) as unknown as PwnedRangeFetcher;
    const checker = createPwnedBreachChecker({ enabled: true, fetcher, logger: { warn } });
    expect(await checker(STRONG)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(sha1Suffix(STRONG).prefix);
  });

  it("does not call fetch when disabled", async () => {
    const { fetcher, seenUrls } = fakeFetcher(() => "");
    expect(await createPwnedBreachChecker({ enabled: false, fetcher })(STRONG)).toBe(false);
    expect(seenUrls).toEqual([]);
  });
});
