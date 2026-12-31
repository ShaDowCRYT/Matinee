import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { closePool, getDatabase } from "../src/db/pool.js";
import { createPaymentLogRepository } from "../src/modules/paymentLogs/repository.js";
import { createPaymentLogService } from "../src/modules/paymentLogs/service.js";
import type { PaymentLogTimelineEntry } from "../src/modules/paymentLogs/types.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../.env"), quiet: true });

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

export function shortId(value: string | null | undefined): string {
  if (value === null || value === undefined || value.length === 0) return "-";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function safeCell(value: string, maxLength = 80): string {
  const cleaned = value.replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7e]/g, "?").trim();
  return (cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 3)}...` : cleaned) || "-";
}

function metadataCell(metadata: Record<string, unknown>): string {
  const parts = Object.entries(metadata).map(([key, value]) => {
    if (typeof value === "string") {
      return `${key}=${shortId(value)}`;
    }
    return `${key}=${String(value)}`;
  });
  return parts.length === 0 ? "-" : parts.join(",");
}

export function renderTimelineTable(entries: readonly PaymentLogTimelineEntry[]): string {
  const headers = [
    "createdAt",
    "event",
    "from",
    "to",
    "amountCents",
    "reasonCode",
    "actorType",
    "metadata",
  ];
  const rows = entries.map((entry) => [
    entry.createdAt,
    entry.event,
    entry.from ?? "-",
    entry.to ?? "-",
    entry.amountCents === null ? "-" : String(entry.amountCents),
    entry.reasonCode ?? "-",
    entry.actorType,
    metadataCell(entry.metadata),
  ]);
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? "").length)),
  );
  const formatRow = (row: readonly string[]) =>
    row
      .map((cell, index) => safeCell(cell, 200).padEnd(widths[index] ?? 0))
      .join(" | ")
      .trimEnd();
  const separator = widths.map((width) => "-".repeat(width)).join("-+-");
  return [formatRow(headers), separator, ...rows.map(formatRow)].join("\n");
}

export async function printPaymentLogTimeline(orderId: string): Promise<void> {
  const service = createPaymentLogService({
    repository: createPaymentLogRepository(getDatabase()),
  });
  const entries = await service.getTimeline(orderId);
  process.stdout.write(`orderId=${shortId(orderId)} events=${entries.length}\n`);
  process.stdout.write(`${renderTimelineTable(entries)}\n`);
}

async function main(): Promise<void> {
  const orderId = argValue("--order");
  if (orderId === undefined || orderId.length === 0) {
    throw new Error("Usage: npm run payment-log -- --order <orderId>");
  }
  await printPaymentLogTimeline(orderId);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  main()
    .catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool().catch(() => undefined);
    });
}
