import { createHash, randomInt } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import {
  createPwnedBreachChecker,
  validatePassword,
  type PasswordPolicyResult,
  type PasswordWeakReason,
  type PwnedRangeFetcher,
} from "../src/modules/auth/passwordPolicy.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });
process.env.PASSWORD_BREACH_CHECK = "on";

const EMAIL = "policy-proof@example.com";
const BREACHED_CASE = "correcthorsebatterystaple";
const MATINEE_CASE = "matinee-secret-2026";
const WORDS = [
  "amber", "anchor", "bamboo", "beacon", "birch", "cactus", "canyon", "cedar",
  "cobalt", "copper", "crane", "dahlia", "delta", "ember", "falcon", "fern",
  "flint", "glacier", "harbour", "ivory", "jasper", "juniper", "kestrel", "lantern",
  "linden", "marble", "meadow", "mica", "nimbus", "ochre", "olive", "opal",
  "pebble", "quartz", "raven", "ribbon", "saffron", "slate", "thistle", "velvet",
] as const;

type Warning = { message: string; meta: Record<string, unknown> };

type Case = {
  label: string;
  password: string;
  expected: "ok" | readonly PasswordWeakReason[];
};

function randomPassphrase(): string {
  const word = (): string => WORDS[randomInt(WORDS.length)] ?? "amber";
  return `${word()} ${word()} ${word()} ${word()} ${randomInt(10, 99)}`;
}

function sha1Hex(value: string): string {
  return createHash("sha1").update(value, "utf8").digest("hex").toUpperCase();
}

function report(label: string, result: PasswordPolicyResult, expected: Case["expected"]): boolean {
  const reasons = result.ok ? [] : result.reasons;
  const pass =
    expected === "ok"
      ? result.ok
      : !result.ok &&
        reasons.length === expected.length &&
        reasons.every((reason, index) => reason === expected[index]);
  process.stdout.write(`${label}: ok=${result.ok} reasons=${JSON.stringify(reasons)} pass=${pass}\n`);
  return pass;
}

async function main(): Promise<void> {
  const unreachable = process.argv.includes("--unreachable");
  const warnings: Warning[] = [];
  const logger = {
    warn: (message: string, meta?: Record<string, unknown>) => {
      warnings.push({ message, meta: meta ?? {} });
    },
  };

  let fetcher: PwnedRangeFetcher | undefined;
  if (unreachable) {
    fetcher = (url, init) => {
      const pathname = new URL(url).pathname;
      return globalThis.fetch(`http://127.0.0.1:9${pathname}`, {
        headers: init.headers,
        signal: init.signal,
      });
    };
  }

  const breachCheck = createPwnedBreachChecker({
    enabled: process.env.PASSWORD_BREACH_CHECK === "on",
    fetcher,
    logger,
  });

  const cases: Case[] = unreachable
    ? [{ label: "breached_case_fail_open", password: BREACHED_CASE, expected: "ok" }]
    : [
        { label: "breached_case", password: BREACHED_CASE, expected: ["BREACHED"] },
        { label: "random_passphrase_case", password: randomPassphrase(), expected: "ok" },
        { label: "matinee_case", password: MATINEE_CASE, expected: ["CONTAINS_EMAIL"] },
      ];

  process.stdout.write(`mode=${unreachable ? "unreachable" : "live"} breach_check=${process.env.PASSWORD_BREACH_CHECK}\n`);
  let allPass = true;
  const sensitive: string[] = [];
  for (const item of cases) {
    allPass = report(item.label, await validatePassword(item.password, EMAIL, { breachCheck }), item.expected) && allPass;
    const hex = sha1Hex(item.password);
    sensitive.push(item.password, hex, hex.slice(0, 5), hex.slice(5));
  }

  const serializedWarnings = JSON.stringify(warnings);
  const warningLeakedSecret = sensitive.some((value) => serializedWarnings.includes(value));
  process.stdout.write(`warning_count=${warnings.length} warning_leaked_secret=${warningLeakedSecret} all_pass=${allPass}\n`);

  if (!allPass || warningLeakedSecret || (unreachable && warnings.length !== 1) || (!unreachable && warnings.length !== 0)) {
    process.exitCode = 1;
  }
}

await main();
